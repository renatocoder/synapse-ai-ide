import type {
  AIModel,
  BrainConfig,
  BrainMemoryItem,
  IDEFile,
  ProviderConfig,
  UsageRecord,
  WorkflowConditionOperator,
  WorkflowDefinition,
  WorkflowEdge,
  WorkflowNode,
  WorkflowRunStep,
} from '../types/ide';
import { runAICompletion } from './aiClient';
import { retrieveBrainContext } from './brainEngine';
import { desktopBridge } from './desktopBridge';

export interface WorkflowExecutionDeps {
  models: AIModel[];
  providers: ProviderConfig[];
  brainMemories?: BrainMemoryItem[];
  files?: IDEFile[];
  brainConfig?: BrainConfig;
  cacheEnabled?: boolean;
  onNodeStart?: (nodeId: string) => void;
  onNodeComplete?: (step: WorkflowRunStep) => void;
  onUsageRecord?: (record: UsageRecord) => void;
}

export interface WorkflowExecutionResult {
  workflowId: string;
  workflowName: string;
  steps: WorkflowRunStep[];
  finalOutput: string;
  totalTokens: number;
  totalCostUsd: number;
  totalLatencyMs: number;
  totalSavedTokens: number;
  totalSavedCostUsd: number;
  layerCount: number;
}

const FALLBACK_BRAIN_CONFIG: BrainConfig = {
  enabled: true,
  autoLearn: false,
  maxInjectedTokens: 600,
  topK: 5,
  autoRouteCost: false,
  economicHistoryLimit: 6,
  cacheEnabled: true,
};

/**
 * Computes topological execution layers (Kahn's algorithm grouped by depth).
 * Independent sibling nodes land in the same layer so they execute truly in parallel.
 * Handles self-loops, duplicate edges, and cycles safely without hanging.
 */
export function getTopologicalLayers(workflow: WorkflowDefinition): WorkflowNode[][] {
  const nodeMap = new Map<string, WorkflowNode>();
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, Set<string>>();

  for (const node of workflow.nodes) {
    nodeMap.set(node.id, node);
    inDegree.set(node.id, 0);
    adjacency.set(node.id, new Set<string>());
  }

  for (const edge of workflow.edges) {
    if (edge.source === edge.target) continue; // ignore self-loop
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) continue;
    const neighbors = adjacency.get(edge.source)!;
    if (!neighbors.has(edge.target)) {
      neighbors.add(edge.target);
      inDegree.set(edge.target, (inDegree.get(edge.target) || 0) + 1);
    }
  }

  let currentIds: string[] = [];
  for (const node of workflow.nodes) {
    if ((inDegree.get(node.id) || 0) === 0) {
      currentIds.push(node.id);
    }
  }

  // Prioritize trigger nodes first in the entry layer
  currentIds.sort((a, b) => {
    const ka = nodeMap.get(a)?.data.kind === 'trigger' ? 0 : 1;
    const kb = nodeMap.get(b)?.data.kind === 'trigger' ? 0 : 1;
    return ka - kb;
  });

  const layers: WorkflowNode[][] = [];
  const visited = new Set<string>();

  while (currentIds.length > 0) {
    const layerNodes: WorkflowNode[] = [];
    const nextSet = new Set<string>();

    for (const id of currentIds) {
      if (visited.has(id)) continue;
      visited.add(id);
      const node = nodeMap.get(id);
      if (node) layerNodes.push(node);
    }

    if (layerNodes.length > 0) {
      layers.push(layerNodes);
    }

    for (const node of layerNodes) {
      for (const neighbor of adjacency.get(node.id) || []) {
        const nextDeg = (inDegree.get(neighbor) || 1) - 1;
        inDegree.set(neighbor, nextDeg);
        if (nextDeg <= 0 && !visited.has(neighbor)) {
          nextSet.add(neighbor);
        }
      }
    }

    currentIds = Array.from(nextSet);
  }

  // Cycle / disconnected component safety fallback: append remaining nodes deterministically
  const remaining = workflow.nodes.filter((n) => !visited.has(n.id));
  if (remaining.length > 0) {
    layers.push(remaining);
  }

  return layers;
}

/**
 * Returns flattened topological order (compatible with callers expecting a flat node list).
 */
export function getTopologicalOrder(workflow: WorkflowDefinition): WorkflowNode[] {
  return getTopologicalLayers(workflow).flat();
}

/**
 * Evaluates a real condition node expression against its upstream input.
 */
export function evaluateCondition(
  input: string,
  operator?: WorkflowConditionOperator,
  value?: string,
  legacyExpr?: string
): boolean {
  const safeInput = input ?? '';
  let resolvedOp: WorkflowConditionOperator | undefined = operator;
  let resolvedVal = value ?? '';

  // Backward compatibility if a legacy node only sets conditionExpr
  if (!resolvedOp && legacyExpr) {
    const expr = legacyExpr.trim();
    const containsMatch = expr.match(/^contains\s*[:(]\s*['"]?(.+?)['"]?\s*\)?$/i);
    const lengthMatch = expr.match(/^length\s*>\s*(\d+)$/i);
    if (containsMatch) {
      resolvedOp = 'contains';
      resolvedVal = containsMatch[1];
    } else if (lengthMatch) {
      resolvedOp = 'length_gt';
      resolvedVal = lengthMatch[1];
    } else {
      resolvedOp = 'non_empty';
    }
  }

  const effectiveOp: WorkflowConditionOperator = resolvedOp || 'non_empty';

  switch (effectiveOp) {
    case 'non_empty':
      return safeInput.trim().length > 0;
    case 'contains': {
      const needle = resolvedVal.trim();
      if (!needle) return safeInput.trim().length > 0;
      return safeInput.toLowerCase().includes(needle.toLowerCase());
    }
    case 'not_contains': {
      const needle = resolvedVal.trim();
      if (!needle) return safeInput.trim().length === 0;
      return !safeInput.toLowerCase().includes(needle.toLowerCase());
    }
    case 'regex': {
      if (!resolvedVal) return safeInput.trim().length > 0;
      try {
        const re = new RegExp(resolvedVal, 'i');
        return re.test(safeInput);
      } catch {
        return false;
      }
    }
    case 'length_gt': {
      const threshold = Number(resolvedVal);
      if (Number.isNaN(threshold)) return false;
      return safeInput.trim().length > threshold;
    }
    default:
      return safeInput.trim().length > 0;
  }
}

function interpolateTemplate(template: string, input: string): string {
  if (!template) return '';
  if (template.includes('{{input}}')) {
    return template.replace(/\{\{input\}\}/g, () => input);
  }
  return template;
}

function isIncomingEdgeActive(
  edge: WorkflowEdge,
  nodeMap: Map<string, WorkflowNode>,
  nodeStatuses: Map<string, 'success' | 'error' | 'skipped'>,
  conditionResults: Map<string, boolean>
): boolean {
  const parentStatus = nodeStatuses.get(edge.source);
  if (!parentStatus || parentStatus === 'skipped') {
    return false;
  }

  const parentNode = nodeMap.get(edge.source);
  if (parentNode?.data.kind === 'condition') {
    const branchResult = conditionResults.get(edge.source);
    if (branchResult === undefined) return false;
    const handle = (edge.sourceHandle || 'true').toLowerCase();
    if (handle === 'false' || handle === 'no') {
      return branchResult === false;
    }
    return branchResult === true;
  }

  return true;
}

async function runToolNode(
  node: WorkflowNode,
  effectiveInput: string,
  deps: WorkflowExecutionDeps
): Promise<{ status: 'success' | 'error'; output: string; latencyMs: number }> {
  const started = Date.now();
  const toolType = node.data.toolType || 'vector';

  if (toolType === 'http') {
    const method = node.data.httpMethod || 'GET';
    const url = interpolateTemplate(node.data.httpUrl || '', effectiveInput).trim();
    if (!url) {
      return {
        status: 'error',
        output: '⚠️ Erro na ferramenta HTTP: configure o campo URL no inspetor do nó.',
        latencyMs: Date.now() - started,
      };
    }

    const body = node.data.httpBody
      ? interpolateTemplate(node.data.httpBody, effectiveInput)
      : undefined;

    const res = await desktopBridge.runHttpTool({
      method,
      url,
      body: method === 'GET' ? undefined : body,
      timeoutMs: 15_000,
    });

    if (!res.ok) {
      return {
        status: 'error',
        output: `⚠️ HTTP ${method} ${url} falhou (${res.status || 'ERR'}): ${
          res.error || res.statusText || 'Erro desconhecido'
        }`,
        latencyMs: res.latencyMs ?? Date.now() - started,
      };
    }

    const bodyPreview =
      res.body.length > 6000 ? `${res.body.slice(0, 6000)}\n… [truncado]` : res.body;
    return {
      status: 'success',
      output: `### HTTP ${method} ${url}\n- **Status**: ${res.status} ${res.statusText} (${res.latencyMs}ms)\n\n\`\`\`\n${bodyPreview}\n\`\`\``,
      latencyMs: res.latencyMs ?? Date.now() - started,
    };
  }

  if (toolType === 'shell') {
    const command = interpolateTemplate(node.data.shellCommand || '', effectiveInput).trim();
    if (!command) {
      return {
        status: 'error',
        output: '⚠️ Erro na ferramenta Shell: configure o comando no inspetor do nó.',
        latencyMs: Date.now() - started,
      };
    }

    const res = await desktopBridge.runShellTool({
      command,
      timeoutMs: 20_000,
    });

    const parts: string[] = [
      `### Shell: \`${command}\``,
      `- **Exit code**: ${res.exitCode} (${res.latencyMs}ms)`,
    ];
    if (res.stdout?.trim()) {
      parts.push(`\n**stdout:**\n\`\`\`\n${res.stdout.trim()}\n\`\`\``);
    }
    if (res.stderr?.trim()) {
      parts.push(`\n**stderr:**\n\`\`\`\n${res.stderr.trim()}\n\`\`\``);
    }
    if (!res.stdout?.trim() && !res.stderr?.trim()) {
      parts.push(res.error ? `\n⚠️ ${res.error}` : '\n_(saída vazia — working tree limpo)_');
    }

    return {
      status: res.ok ? 'success' : 'error',
      output: parts.join('\n'),
      latencyMs: res.latencyMs ?? Date.now() - started,
    };
  }

  if (toolType === 'readFile') {
    const filePath = interpolateTemplate(node.data.filePath || '', effectiveInput).trim();
    if (!filePath) {
      return {
        status: 'error',
        output: '⚠️ Erro na ferramenta Ler Arquivo: informe o caminho do arquivo no inspetor.',
        latencyMs: Date.now() - started,
      };
    }

    const res = await desktopBridge.readFileTool({ filePath });
    if (res.ok) {
      return {
        status: 'success',
        output: `### Arquivo: \`${filePath}\` (${res.bytes} bytes)\n\n\`\`\`\n${res.content}\n\`\`\``,
        latencyMs: Date.now() - started,
      };
    }

    // Fallback to in-memory workspace files when running in Web / Test mode
    const normalizedTarget = filePath.replace(/\\/g, '/').toLowerCase();
    const localMatch = (deps.files || []).find(
      (f) =>
        f.path.replace(/\\/g, '/').toLowerCase() === normalizedTarget ||
        f.name.toLowerCase() === normalizedTarget
    );
    if (localMatch) {
      return {
        status: 'success',
        output: `### Arquivo (Workspace): \`${localMatch.path}\` (${localMatch.content.length} chars)\n\n\`\`\`${localMatch.language}\n${localMatch.content}\n\`\`\``,
        latencyMs: Date.now() - started,
      };
    }

    return {
      status: 'error',
      output: `⚠️ Falha ao ler \`${filePath}\`: ${res.error || 'Arquivo não encontrado'}`,
      latencyMs: Date.now() - started,
    };
  }

  // Default: 'vector' — Real local Brain & Workspace TF-IDF semantic search
  const searchConfig: BrainConfig = {
    ...(deps.brainConfig || FALLBACK_BRAIN_CONFIG),
    enabled: true,
  };
  const retrieval = retrieveBrainContext(
    effectiveInput,
    deps.brainMemories || [],
    deps.files || [],
    searchConfig
  );

  const latencyMs = Math.max(8, Date.now() - started);
  const totalHits = retrieval.memories.length + retrieval.fileSnippets.length;
  if (totalHits === 0) {
    return {
      status: 'success',
      output: `Busca semântica local (Synapse Brain): nenhum trecho relevante encontrado para "${effectiveInput.slice(
        0,
        120
      )}".`,
      latencyMs,
    };
  }

  const lines: string[] = [
    `### Synapse Brain RAG (${retrieval.memories.length} memórias · ${retrieval.fileSnippets.length} trechos · ~${retrieval.estimatedTokens} tok)`,
    '',
    retrieval.injectedPrompt,
  ];
  return {
    status: 'success',
    output: lines.join('\n'),
    latencyMs,
  };
}

export async function executeWorkflowGraph(
  workflow: WorkflowDefinition,
  initialInput: string,
  deps: WorkflowExecutionDeps
): Promise<WorkflowExecutionResult> {
  const runStarted = Date.now();
  const layers = getTopologicalLayers(workflow);
  const nodeMap = new Map<string, WorkflowNode>(workflow.nodes.map((n) => [n.id, n]));

  const incomingEdgesMap = new Map<string, WorkflowEdge[]>();
  for (const node of workflow.nodes) {
    incomingEdgesMap.set(node.id, []);
  }
  for (const edge of workflow.edges) {
    if (edge.source === edge.target) continue;
    if (incomingEdgesMap.has(edge.target) && nodeMap.has(edge.source)) {
      incomingEdgesMap.get(edge.target)!.push(edge);
    }
  }

  const nodeOutputs = new Map<string, string>();
  const nodeStatuses = new Map<string, 'success' | 'error' | 'skipped'>();
  const conditionResults = new Map<string, boolean>();

  const steps: WorkflowRunStep[] = [];
  let totalTokens = 0;
  let totalCostUsd = 0;
  let totalSavedTokens = 0;
  let totalSavedCostUsd = 0;

  for (const layer of layers) {
    const layerResults = await Promise.all(
      layer.map(async (node) => {
        const incomingEdges = incomingEdgesMap.get(node.id) || [];

        // Check conditional reachability: if node has incoming edges, at least one must be active
        if (incomingEdges.length > 0) {
          const activeEdges = incomingEdges.filter((edge) =>
            isIncomingEdgeActive(edge, nodeMap, nodeStatuses, conditionResults)
          );

          if (activeEdges.length === 0) {
            const skippedStep: WorkflowRunStep = {
              nodeId: node.id,
              nodeLabel: node.data.label,
              kind: node.data.kind,
              modelId: node.data.modelId,
              status: 'skipped',
              output: 'Etapa ignorada (ramo condicional não satisfeito).',
              inputTokens: 0,
              outputTokens: 0,
              costUsd: 0,
              latencyMs: 0,
              timestamp: new Date().toISOString(),
            };
            deps.onNodeComplete?.(skippedStep);
            return {
              step: skippedStep,
              nodeOutput: undefined as string | undefined,
              branchResult: undefined as boolean | undefined,
              savedTokens: 0,
              savedCostUsd: 0,
              usageRecord: undefined as UsageRecord | undefined,
            };
          }
        }

        deps.onNodeStart?.(node.id);

        try {
          const activeParentIds =
            incomingEdges.length > 0
              ? Array.from(
                  new Set(
                    incomingEdges
                      .filter((edge) =>
                        isIncomingEdgeActive(edge, nodeMap, nodeStatuses, conditionResults)
                      )
                      .map((e) => e.source)
                  )
                )
              : [];

          const upstreamContext =
            activeParentIds.length > 0
              ? activeParentIds
                  .map((pid) => {
                    const parentNode = nodeMap.get(pid);
                    const out = nodeOutputs.get(pid) || '';
                    return activeParentIds.length > 1 && parentNode
                      ? `[${parentNode.data.label}]:\n${out}`
                      : out;
                  })
                  .filter(Boolean)
                  .join('\n\n---\n\n')
              : initialInput;

          const effectiveInput = upstreamContext || initialInput;
          const kind = node.data.kind;

          if (kind === 'trigger') {
            const started = Date.now();
            await new Promise((r) => setTimeout(r, 40));
            const latencyMs = Math.max(40, Date.now() - started);
            const step: WorkflowRunStep = {
              nodeId: node.id,
              nodeLabel: node.data.label,
              kind,
              status: 'success',
              output: initialInput,
              inputTokens: 0,
              outputTokens: 0,
              costUsd: 0,
              latencyMs,
              timestamp: new Date().toISOString(),
            };
            deps.onNodeComplete?.(step);
            return {
              step,
              nodeOutput: initialInput,
              branchResult: undefined,
              savedTokens: 0,
              savedCostUsd: 0,
              usageRecord: undefined,
            };
          }

          if (kind === 'tool') {
            const toolRes = await runToolNode(node, effectiveInput, deps);
            const step: WorkflowRunStep = {
              nodeId: node.id,
              nodeLabel: node.data.label,
              kind,
              status: toolRes.status,
              output: toolRes.output,
              inputTokens: 0,
              outputTokens: 0,
              costUsd: 0,
              latencyMs: toolRes.latencyMs,
              timestamp: new Date().toISOString(),
            };
            deps.onNodeComplete?.(step);
            return {
              step,
              nodeOutput: toolRes.output,
              branchResult: undefined,
              savedTokens: 0,
              savedCostUsd: 0,
              usageRecord: undefined,
            };
          }

          if (kind === 'condition') {
            const started = Date.now();
            const passed = evaluateCondition(
              effectiveInput,
              node.data.conditionOperator,
              node.data.conditionValue,
              node.data.conditionExpr
            );
            const opLabel = node.data.conditionOperator
              ? `${node.data.conditionOperator}${
                  node.data.conditionValue ? `("${node.data.conditionValue}")` : ''
                }`
              : node.data.conditionExpr || 'non_empty';

            const output = `Condição \`${opLabel}\` avaliada como **${
              passed ? 'TRUE' : 'FALSE'
            }**.`;
            const latencyMs = Math.max(4, Date.now() - started);
            const step: WorkflowRunStep = {
              nodeId: node.id,
              nodeLabel: node.data.label,
              kind,
              status: 'success',
              output,
              inputTokens: 0,
              outputTokens: 0,
              costUsd: 0,
              latencyMs,
              timestamp: new Date().toISOString(),
              branchResult: passed,
            };
            deps.onNodeComplete?.(step);
            return {
              step,
              nodeOutput: effectiveInput,
              branchResult: passed,
              savedTokens: 0,
              savedCostUsd: 0,
              usageRecord: undefined,
            };
          }

          if (kind === 'llm') {
            const model =
              deps.models.find((m) => m.id === node.data.modelId) || deps.models[0];
            if (!model) {
              throw new Error('Nenhum modelo de IA disponível para executar o nó LLM.');
            }
            const provider =
              deps.providers.find((p) => p.id === model.providerId) || deps.providers[0];
            if (!provider) {
              throw new Error(`Provedor "${model.providerId}" não encontrado.`);
            }

            const template = node.data.prompt || '{{input}}';
            const resolvedPrompt = template.includes('{{input}}')
              ? template.replace(/\{\{input\}\}/g, () => effectiveInput)
              : `${template}\n\n${effectiveInput}`;

            let systemPrompt = `Workflow: ${workflow.name} | Etapa: ${node.data.label}`;
            if (node.data.useBrain) {
              const brainCfg: BrainConfig = {
                ...(deps.brainConfig || FALLBACK_BRAIN_CONFIG),
                enabled: true,
              };
              const retrieved = retrieveBrainContext(
                resolvedPrompt,
                deps.brainMemories || [],
                deps.files || [],
                brainCfg
              );
              if (retrieved.injectedPrompt) {
                systemPrompt = `${systemPrompt}\n\n${retrieved.injectedPrompt}`;
              }
            }

            const result = await runAICompletion({
              model,
              provider,
              messages: [{ role: 'user', content: resolvedPrompt }],
              systemPrompt,
              temperature: node.data.temperature ?? 0.3,
              cacheEnabled: Boolean(deps.cacheEnabled),
            });

            const stepStatus: 'success' | 'error' = result.error ? 'error' : 'success';
            const step: WorkflowRunStep = {
              nodeId: node.id,
              nodeLabel: node.data.label,
              kind,
              modelId: model.id,
              status: stepStatus,
              output: result.content,
              inputTokens: result.inputTokens,
              outputTokens: result.outputTokens,
              costUsd: result.costUsd,
              latencyMs: result.latencyMs,
              timestamp: new Date().toISOString(),
              cached: result.cached,
            };

            deps.onNodeComplete?.(step);

            const usageRecord: UsageRecord = {
              id: `wf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              timestamp: new Date().toISOString(),
              providerId: provider.id,
              modelId: model.id,
              source: 'workflow',
              sourceLabel: workflow.name,
              inputTokens: result.inputTokens,
              outputTokens: result.outputTokens,
              costUsd: result.costUsd,
              latencyMs: result.latencyMs,
              mode: result.mode,
              cached: result.cached,
              savedTokens: result.savedTokens,
              savedCostUsd: result.savedCostUsd,
            };
            deps.onUsageRecord?.(usageRecord);

            return {
              step,
              nodeOutput: result.content,
              branchResult: undefined,
              savedTokens: result.savedTokens || 0,
              savedCostUsd: result.savedCostUsd || 0,
              usageRecord,
            };
          }

          // Output node
          const started = Date.now();
          await new Promise((r) => setTimeout(r, 30));
          const latencyMs = Math.max(30, Date.now() - started);
          const step: WorkflowRunStep = {
            nodeId: node.id,
            nodeLabel: node.data.label,
            kind,
            status: 'success',
            output: effectiveInput,
            inputTokens: 0,
            outputTokens: 0,
            costUsd: 0,
            latencyMs,
            timestamp: new Date().toISOString(),
          };
          deps.onNodeComplete?.(step);
          return {
            step,
            nodeOutput: effectiveInput,
            branchResult: undefined,
            savedTokens: 0,
            savedCostUsd: 0,
            usageRecord: undefined,
          };
        } catch (err) {
          // Strict per-node error isolation so one failing node never crashes sibling nodes or the app
          const message = err instanceof Error ? err.message : String(err);
          const errorStep: WorkflowRunStep = {
            nodeId: node.id,
            nodeLabel: node.data.label,
            kind: node.data.kind,
            modelId: node.data.modelId,
            status: 'error',
            output: `⚠️ Erro isolado no nó "${node.data.label}": ${message}`,
            inputTokens: 0,
            outputTokens: 0,
            costUsd: 0,
            latencyMs: 0,
            timestamp: new Date().toISOString(),
          };
          deps.onNodeComplete?.(errorStep);
          return {
            step: errorStep,
            nodeOutput: errorStep.output,
            branchResult: undefined,
            savedTokens: 0,
            savedCostUsd: 0,
            usageRecord: undefined,
          };
        }
      })
    );

    // Commit layer results before advancing to the next topological depth
    for (const entry of layerResults) {
      steps.push(entry.step);
      nodeStatuses.set(entry.step.nodeId, entry.step.status);
      if (entry.nodeOutput !== undefined) {
        nodeOutputs.set(entry.step.nodeId, entry.nodeOutput);
      }
      if (entry.branchResult !== undefined) {
        conditionResults.set(entry.step.nodeId, entry.branchResult);
      }
      totalTokens += entry.step.inputTokens + entry.step.outputTokens;
      totalCostUsd += entry.step.costUsd;
      totalSavedTokens += entry.savedTokens;
      totalSavedCostUsd += entry.savedCostUsd;
    }
  }

  const orderedExecuted = steps.filter((s) => s.status !== 'skipped');
  const lastExecutedOutput = [...orderedExecuted]
    .reverse()
    .find((s) => s.kind === 'output');
  const lastExecutedStep = orderedExecuted[orderedExecuted.length - 1];

  const finalOutput =
    (lastExecutedOutput && nodeOutputs.get(lastExecutedOutput.nodeId)) ||
    (lastExecutedStep && nodeOutputs.get(lastExecutedStep.nodeId)) ||
    '';

  const totalLatencyMs = Math.max(1, Date.now() - runStarted);

  return {
    workflowId: workflow.id,
    workflowName: workflow.name,
    steps,
    finalOutput,
    totalTokens,
    totalCostUsd: Number(totalCostUsd.toFixed(6)),
    totalLatencyMs,
    totalSavedTokens,
    totalSavedCostUsd: Number(totalSavedCostUsd.toFixed(6)),
    layerCount: layers.length,
  };
}
