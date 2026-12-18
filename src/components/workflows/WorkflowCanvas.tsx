import { useState } from 'react';
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  BookOpen,
  Bot,
  Brain,
  ChevronDown,
  ChevronUp,
  Flag,
  GitFork,
  Loader2,
  Play,
  Plus,
  SkipForward,
  Terminal,
  Trash2,
  Wrench,
  Zap,
} from 'lucide-react';
import { useIDEStore } from '../../store/useIDEStore';
import { toast } from '../../store/useToastStore';
import { useVaultStore } from '../../store/useVaultStore';
import type { WorkflowConditionOperator, WorkflowToolType } from '../../types/ide';
import { CustomWorkflowNode } from './CustomWorkflowNode';

const nodeTypes = {
  workflowNode: CustomWorkflowNode,
};

function WorkflowCanvasInner() {
  const workflows = useIDEStore((s) => s.workflows);
  const activeWorkflowId = useIDEStore((s) => s.activeWorkflowId);
  const selectedNodeId = useIDEStore((s) => s.selectedNodeId);
  const runningWorkflowId = useIDEStore((s) => s.runningWorkflowId);
  const workflowRunSteps = useIDEStore((s) => s.workflowRunSteps);
  const lastWorkflowOutput = useIDEStore((s) => s.lastWorkflowOutput);
  const models = useIDEStore((s) => s.models);

  const selectWorkflow = useIDEStore((s) => s.selectWorkflow);
  const addWorkflow = useIDEStore((s) => s.addWorkflow);
  const setSelectedNodeId = useIDEStore((s) => s.setSelectedNodeId);
  const onWorkflowNodesChange = useIDEStore((s) => s.onWorkflowNodesChange);
  const onWorkflowEdgesChange = useIDEStore((s) => s.onWorkflowEdgesChange);
  const onWorkflowConnect = useIDEStore((s) => s.onWorkflowConnect);
  const updateNodeData = useIDEStore((s) => s.updateNodeData);
  const addNodeToActiveWorkflow = useIDEStore((s) => s.addNodeToActiveWorkflow);
  const deleteNode = useIDEStore((s) => s.deleteNode);
  const runWorkflow = useIDEStore((s) => s.runWorkflow);
  const setClaudeModalOpen = useIDEStore((s) => s.setClaudeModalOpen);

  const [runInput, setRunInput] = useState(
    'Analise o módulo de autenticação JWT e sugira melhorias de segurança e custo.'
  );
  const [consoleOpen, setConsoleOpen] = useState(true);

  const activeWf =
    workflows.find((w) => w.id === activeWorkflowId) || workflows[0];
  const selectedNode = activeWf?.nodes.find((n) => n.id === selectedNodeId);
  const isRunning = runningWorkflowId === activeWf?.id;

  const handleSendResultToClaude = () => {
    const latestOutput =
      lastWorkflowOutput ||
      [...workflowRunSteps].reverse().find((s) => s.status !== 'skipped')?.output ||
      '';
    const draft = latestOutput
      ? `Resultado do workflow "${activeWf?.name || 'Synapse'}":\n\n${latestOutput}\n\nAnalise este resultado e aplique os próximos passos recomendados no projeto.`
      : `Revise e aprimore o workflow "${activeWf?.name || 'Synapse'}" no Synapse AI IDE.`;
    setClaudeModalOpen(true, draft);
  };

  const handleSaveWorkflowResultToVault = () => {
    const latestOutput =
      lastWorkflowOutput ||
      [...workflowRunSteps].reverse().find((s) => s.status !== 'skipped')?.output ||
      activeWf?.description ||
      '';
    if (!latestOutput.trim()) return;
    const note = useVaultStore.getState().saveAISnippetAsNote({
      title: `Workflow — ${activeWf?.name || 'Pipeline'}`,
      content: latestOutput,
      tags: ['workflow', 'pipeline'],
      source: `Workflow "${activeWf?.name || 'Synapse'}"`,
    });
    toast({
      title: 'Resultado salvo no Obsidian Vault',
      description: `Nota "${note.title}" criada em ${note.path}.`,
      variant: 'success',
    });
  };

  return (
    <div className="h-full flex flex-col bg-[#0B0E14] overflow-hidden pb-16">
      {/* Top Toolbar */}
      <div className="px-4 py-2.5 bg-[#111620] border-b border-[#232C3F] flex items-center justify-between gap-3 flex-wrap shrink-0">
        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={activeWf?.id || ''}
            onChange={(e) => selectWorkflow(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-[#161C29] border border-[#2B364D] text-xs font-medium text-slate-100 focus:outline-none"
          >
            {workflows.map((wf) => (
              <option key={wf.id} value={wf.id}>
                {wf.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => addWorkflow(`Pipeline ${workflows.length + 1}`)}
            className="px-2.5 py-1.5 rounded-lg bg-[#161C29] hover:bg-[#1D2537] border border-[#232C3F] text-xs text-slate-200 flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5 text-cyan-400" />
            <span>Novo</span>
          </button>

          <div className="h-4 w-px bg-[#232C3F] mx-1" />

          <button
            type="button"
            onClick={() => addNodeToActiveWorkflow('llm')}
            className="px-2.5 py-1.5 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/30 text-xs text-indigo-200 flex items-center gap-1"
          >
            <Bot className="w-3.5 h-3.5" />
            <span>+ LLM</span>
          </button>
          <button
            type="button"
            onClick={() => addNodeToActiveWorkflow('tool')}
            className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-xs text-amber-200 flex items-center gap-1"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>+ Tool</span>
          </button>
          <button
            type="button"
            onClick={() => addNodeToActiveWorkflow('condition')}
            className="px-2.5 py-1.5 rounded-lg bg-purple-500/10 hover:bg-purple-500/20 border border-purple-500/30 text-xs text-purple-200 flex items-center gap-1"
          >
            <GitFork className="w-3.5 h-3.5" />
            <span>+ Condição</span>
          </button>
          <button
            type="button"
            onClick={() => addNodeToActiveWorkflow('output')}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-xs text-emerald-200 flex items-center gap-1"
          >
            <Flag className="w-3.5 h-3.5" />
            <span>+ Saída</span>
          </button>
        </div>

        {/* Run Input + Execute + Claude Handoff */}
        <div className="flex items-center gap-2 flex-wrap">
          <input
            value={runInput}
            onChange={(e) => setRunInput(e.target.value)}
            placeholder="Input de teste para o workflow..."
            className="hidden 2xl:block w-64 px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500/50"
          />
          <button
            type="button"
            onClick={handleSaveWorkflowResultToVault}
            className="px-2.5 py-1.5 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/35 text-xs font-medium text-cyan-200 flex items-center gap-1.5 transition-colors"
            title="Salvar resultado do workflow como nota no Obsidian Vault"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Salvar no Vault</span>
          </button>

          <button
            type="button"
            onClick={handleSendResultToClaude}
            className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/35 text-xs font-medium text-amber-200 flex items-center gap-1.5 transition-colors"
            title="Enviar resultado do workflow para o Claude Code"
          >
            <Terminal className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Enviar Resultado p/ Claude Code</span>
            <span className="md:hidden">Claude Code</span>
          </button>

          <button
            type="button"
            disabled={Boolean(runningWorkflowId)}
            onClick={() => activeWf && void runWorkflow(activeWf.id, runInput)}
            className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 disabled:opacity-50 text-xs font-semibold text-white flex items-center gap-1.5 shadow-md shadow-indigo-500/20 transition-all"
          >
            {isRunning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" />
            )}
            <span>{isRunning ? 'Executando...' : 'Executar Workflow'}</span>
          </button>
        </div>
      </div>

      {/* Main Canvas + Inspector */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 relative min-w-0">
          <ReactFlow
            nodes={activeWf?.nodes || []}
            edges={activeWf?.edges || []}
            nodeTypes={nodeTypes}
            onNodesChange={onWorkflowNodesChange}
            onEdgesChange={onWorkflowEdgesChange}
            onConnect={onWorkflowConnect}
            onNodeClick={(_e, node) => setSelectedNodeId(node.id)}
            onPaneClick={() => setSelectedNodeId(null)}
            fitView
            colorMode="dark"
          >
            <Background color="#232C3F" gap={20} size={1.2} />
            <Controls />
            <MiniMap
              nodeColor={(n) => {
                const kind = n.data?.kind;
                if (kind === 'trigger') return '#22D3EE';
                if (kind === 'llm') return '#6366F1';
                if (kind === 'tool') return '#F59E0B';
                if (kind === 'condition') return '#A855F7';
                return '#10B981';
              }}
              maskColor="rgba(11, 14, 20, 0.78)"
            />
          </ReactFlow>
        </div>

        {/* Right Node Inspector */}
        {selectedNode && (
          <aside className="w-80 bg-[#111620] border-l border-[#232C3F] p-4 overflow-y-auto space-y-4 shrink-0">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-cyan-400 font-semibold">
                  Inspetor de Nó
                </div>
                <h3 className="text-sm font-semibold text-slate-100">
                  {selectedNode.data.label}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => deleteNode(selectedNode.id)}
                title="Remover nó"
                className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Nome do Nó</label>
                <input
                  value={selectedNode.data.label}
                  onChange={(e) =>
                    updateNodeData(selectedNode.id, { label: e.target.value })
                  }
                  className="w-full px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* LLM Node Controls */}
              {selectedNode.data.kind === 'llm' && (
                <>
                  <div>
                    <label className="block text-slate-400 mb-1">Modelo de IA</label>
                    <select
                      value={selectedNode.data.modelId || ''}
                      onChange={(e) =>
                        updateNodeData(selectedNode.id, { modelId: e.target.value })
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-slate-100 focus:outline-none"
                    >
                      {models
                        .filter((m) => m.enabled)
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.providerId})
                          </option>
                        ))}
                    </select>
                  </div>

                  {/* Use Brain Toggle */}
                  <button
                    type="button"
                    onClick={() =>
                      updateNodeData(selectedNode.id, {
                        useBrain: !selectedNode.data.useBrain,
                      })
                    }
                    className={`w-full p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                      selectedNode.data.useBrain
                        ? 'bg-purple-500/15 border-purple-500/45 text-purple-200'
                        : 'bg-[#0B0E14] border-[#232C3F] text-slate-400'
                    }`}
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <Brain className="w-4 h-4 text-purple-400 shrink-0" />
                      <span>Usar Cérebro (Memória + RAG)</span>
                    </span>
                    <span className="text-[10px] font-mono uppercase">
                      {selectedNode.data.useBrain ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-slate-400">Temperatura</label>
                      <span className="font-mono text-cyan-300">
                        {selectedNode.data.temperature ?? 0.3}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.1}
                      value={selectedNode.data.temperature ?? 0.3}
                      onChange={(e) =>
                        updateNodeData(selectedNode.id, {
                          temperature: Number(e.target.value),
                        })
                      }
                      className="w-full accent-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">
                      Prompt Template (use {'{{input}}'})
                    </label>
                    <textarea
                      rows={5}
                      value={selectedNode.data.prompt || ''}
                      onChange={(e) =>
                        updateNodeData(selectedNode.id, { prompt: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-slate-100 font-mono text-[11px] focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </>
              )}

              {/* Tool Node Controls */}
              {selectedNode.data.kind === 'tool' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-slate-400 mb-1">Tipo da Ferramenta</label>
                    <select
                      value={selectedNode.data.toolType || 'vector'}
                      onChange={(e) =>
                        updateNodeData(selectedNode.id, {
                          toolType: e.target.value as WorkflowToolType,
                        })
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-amber-300 font-medium focus:outline-none"
                    >
                      <option value="vector">Brain RAG (Busca Local Semântica)</option>
                      <option value="http">HTTP Request (Fetch Real)</option>
                      <option value="shell">Shell Command (Terminal Local)</option>
                      <option value="readFile">Ler Arquivo (Workspace / Disco)</option>
                    </select>
                  </div>

                  {(selectedNode.data.toolType || 'vector') === 'http' && (
                    <>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-slate-400 mb-1">Método</label>
                          <select
                            value={selectedNode.data.httpMethod || 'GET'}
                            onChange={(e) =>
                              updateNodeData(selectedNode.id, {
                                httpMethod: e.target.value as 'GET' | 'POST' | 'PUT',
                              })
                            }
                            className="w-full px-2 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-cyan-300 font-mono focus:outline-none"
                          >
                            <option value="GET">GET</option>
                            <option value="POST">POST</option>
                            <option value="PUT">PUT</option>
                          </select>
                        </div>
                        <div className="col-span-2">
                          <label className="block text-slate-400 mb-1">URL</label>
                          <input
                            value={selectedNode.data.httpUrl || ''}
                            onChange={(e) =>
                              updateNodeData(selectedNode.id, { httpUrl: e.target.value })
                            }
                            placeholder="https://api.exemplo.com/..."
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-slate-100 font-mono text-[11px] focus:outline-none"
                          />
                        </div>
                      </div>
                      {(selectedNode.data.httpMethod === 'POST' ||
                        selectedNode.data.httpMethod === 'PUT') && (
                        <div>
                          <label className="block text-slate-400 mb-1">
                            Body JSON (aceita {'{{input}}'})
                          </label>
                          <textarea
                            rows={3}
                            value={selectedNode.data.httpBody || ''}
                            onChange={(e) =>
                              updateNodeData(selectedNode.id, { httpBody: e.target.value })
                            }
                            placeholder='{"query": "{{input}}"}'
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-slate-100 font-mono text-[11px] focus:outline-none"
                          />
                        </div>
                      )}
                    </>
                  )}

                  {selectedNode.data.toolType === 'shell' && (
                    <div>
                      <label className="block text-slate-400 mb-1">
                        Comando Shell (Electron IPC)
                      </label>
                      <input
                        value={selectedNode.data.shellCommand || ''}
                        onChange={(e) =>
                          updateNodeData(selectedNode.id, {
                            shellCommand: e.target.value,
                            toolName: e.target.value,
                          })
                        }
                        placeholder="git status --short"
                        className="w-full px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-amber-300 font-mono focus:outline-none"
                      />
                    </div>
                  )}

                  {selectedNode.data.toolType === 'readFile' && (
                    <div>
                      <label className="block text-slate-400 mb-1">
                        Caminho do Arquivo
                      </label>
                      <input
                        value={selectedNode.data.filePath || ''}
                        onChange={(e) =>
                          updateNodeData(selectedNode.id, {
                            filePath: e.target.value,
                            toolName: `readFile("${e.target.value}")`,
                          })
                        }
                        placeholder="CLAUDE.md ou prompts/code-reviewer.prompt.md"
                        className="w-full px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-indigo-300 font-mono focus:outline-none"
                      />
                    </div>
                  )}

                  {(selectedNode.data.toolType || 'vector') === 'vector' && (
                    <div className="p-2.5 rounded-lg bg-purple-500/10 border border-purple-500/30 text-[11px] text-purple-200">
                      Executa busca semântica local TF-IDF nas memórias do{' '}
                      <strong>Cérebro Synapse</strong> e nos arquivos do workspace usando o input recebido.
                    </div>
                  )}
                </div>
              )}

              {/* Condition Node Controls */}
              {selectedNode.data.kind === 'condition' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-slate-400 mb-1">Operador Condicional</label>
                    <select
                      value={selectedNode.data.conditionOperator || 'non_empty'}
                      onChange={(e) => {
                        const op = e.target.value as WorkflowConditionOperator;
                        updateNodeData(selectedNode.id, {
                          conditionOperator: op,
                          conditionExpr:
                            op === 'non_empty'
                              ? 'non_empty'
                              : `${op}("${selectedNode.data.conditionValue || ''}")`,
                        });
                      }}
                      className="w-full px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-purple-300 font-mono focus:outline-none"
                    >
                      <option value="non_empty">non_empty (texto não vazio)</option>
                      <option value="contains">contains (contém texto)</option>
                      <option value="not_contains">not_contains (não contém)</option>
                      <option value="regex">regex (expressão regular)</option>
                      <option value="length_gt">length_gt (tamanho &gt; N chars)</option>
                    </select>
                  </div>

                  {(selectedNode.data.conditionOperator || 'non_empty') !== 'non_empty' && (
                    <div>
                      <label className="block text-slate-400 mb-1">Valor da Condição</label>
                      <input
                        value={selectedNode.data.conditionValue || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          const op = selectedNode.data.conditionOperator || 'contains';
                          updateNodeData(selectedNode.id, {
                            conditionValue: val,
                            conditionExpr: `${op}("${val}")`,
                          });
                        }}
                        placeholder={
                          selectedNode.data.conditionOperator === 'length_gt'
                            ? 'Ex.: 50'
                            : 'Ex.: SYNAPSE BRAIN'
                        }
                        className="w-full px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-purple-300 font-mono focus:outline-none"
                      />
                    </div>
                  )}

                  <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-[11px] text-slate-400 space-y-1">
                    <div>
                      <span className="text-emerald-400 font-mono font-semibold">Handle T (verde)</span>: dispara se condição for <strong>TRUE</strong>.
                    </div>
                    <div>
                      <span className="text-rose-400 font-mono font-semibold">Handle F (rosa)</span>: dispara se condição for <strong>FALSE</strong>; ramos inativos viram <code className="text-slate-300">SKIPPED</code>.
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-slate-400 mb-1">Descrição</label>
                <textarea
                  rows={2}
                  value={selectedNode.data.description || ''}
                  onChange={(e) =>
                    updateNodeData(selectedNode.id, { description: e.target.value })
                  }
                  className="w-full px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-slate-200 focus:outline-none"
                />
              </div>

              {selectedNode.data.lastOutput && (
                <div>
                  <label className="block text-emerald-300 mb-1">
                    Última Saída do Nó
                  </label>
                  <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-[11px] text-slate-300 whitespace-pre-wrap max-h-48 overflow-y-auto">
                    {selectedNode.data.lastOutput}
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Bottom Execution Console */}
      <div className="bg-[#111620] border-t border-[#232C3F] shrink-0">
        <button
          type="button"
          onClick={() => setConsoleOpen((v) => !v)}
          className="w-full px-4 py-1.5 flex items-center justify-between text-xs text-slate-300 hover:bg-[#161C29]"
        >
          <span className="flex items-center gap-2 font-medium">
            <Terminal className="w-3.5 h-3.5 text-cyan-400" />
            Console de Execução ({workflowRunSteps.length} etapas registradas)
          </span>
          {consoleOpen ? (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {consoleOpen && (
          <div className="h-36 overflow-y-auto px-4 pb-3 space-y-1.5 border-t border-[#232C3F]/70 pt-2">
            {workflowRunSteps.length === 0 ? (
              <div className="text-xs text-slate-500">
                Clique em <strong>Executar Workflow</strong> para visualizar nós paralelos, ferramentas reais e ramificações condicionais rodando em tempo real.
              </div>
            ) : (
              workflowRunSteps.map((step, i) => (
                <div
                  key={`${step.nodeId}-${i}`}
                  className={`p-2 rounded-lg bg-[#0B0E14] border text-xs flex items-start justify-between gap-4 ${
                    step.status === 'skipped'
                      ? 'border-dashed border-slate-700 opacity-65'
                      : step.status === 'error'
                      ? 'border-rose-500/40'
                      : 'border-[#232C3F]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-slate-100">
                        {step.nodeLabel}
                      </span>
                      <span className="text-[10px] font-mono uppercase text-indigo-300">
                        {step.kind}
                      </span>
                      {step.modelId && (
                        <span className="text-[10px] font-mono text-cyan-300">
                          [{step.modelId}]
                        </span>
                      )}
                      {step.status === 'skipped' && (
                        <span className="inline-flex items-center gap-0.5 text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-600">
                          <SkipForward className="w-2.5 h-2.5" />
                          SKIPPED
                        </span>
                      )}
                      {step.branchResult !== undefined && (
                        <span
                          className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded border ${
                            step.branchResult
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                              : 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                          }`}
                        >
                          {step.branchResult ? 'TRUE' : 'FALSE'}
                        </span>
                      )}
                      {step.cached && (
                        <span className="inline-flex items-center gap-0.5 text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                          <Zap className="w-2.5 h-2.5" />
                          CACHE HIT
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 line-clamp-2 mt-0.5">
                      {step.output}
                    </div>
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 shrink-0 text-right">
                    <div>{step.latencyMs}ms</div>
                    {step.costUsd > 0 && (
                      <div className="text-emerald-300">${step.costUsd.toFixed(5)}</div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function WorkflowCanvas() {
  return (
    <ReactFlowProvider>
      <WorkflowCanvasInner />
    </ReactFlowProvider>
  );
}
