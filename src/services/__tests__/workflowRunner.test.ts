import { beforeEach, describe, expect, it } from 'vitest';
import { calculateCostUsd } from '../aiClient';
import { clearResponseCache } from '../responseCache';
import {
  evaluateCondition,
  executeWorkflowGraph,
  getTopologicalLayers,
  getTopologicalOrder,
} from '../workflowRunner';
import {
  DEFAULT_BRAIN_CONFIG,
  SEED_BRAIN_MEMORIES,
  SEED_FILES,
  SEED_MODELS,
  SEED_PROVIDERS,
} from '../../data/seedData';
import type { UsageRecord, WorkflowDefinition } from '../../types/ide';

describe('calculateCostUsd', () => {
  it('computes accurate USD cost for paid models', () => {
    const gpt4o = SEED_MODELS.find((m) => m.id === 'gpt-4o')!;
    // 1M input ($2.5) + 500k output ($5.0) = $7.5
    expect(calculateCostUsd(gpt4o, 1_000_000, 500_000)).toBe(7.5);
  });

  it('computes $0 for local Ollama and Claude Code subscription models', () => {
    const llama = SEED_MODELS.find((m) => m.id === 'llama-3-3-70b')!;
    const claudeCode = SEED_MODELS.find((m) => m.id === 'claude-code-session')!;
    expect(calculateCostUsd(llama, 50_000, 12_000)).toBe(0);
    expect(calculateCostUsd(claudeCode, 100_000, 25_000)).toBe(0);
  });
});

describe('evaluateCondition', () => {
  it('evaluates non_empty, contains, not_contains, regex, and length_gt', () => {
    expect(evaluateCondition('hello', 'non_empty')).toBe(true);
    expect(evaluateCondition('   ', 'non_empty')).toBe(false);

    expect(evaluateCondition('Critical OWASP finding', 'contains', 'owasp')).toBe(true);
    expect(evaluateCondition('All clear', 'contains', 'owasp')).toBe(false);

    expect(evaluateCondition('All clear', 'not_contains', 'error')).toBe(true);
    expect(evaluateCondition('Fatal Error 500', 'not_contains', 'error')).toBe(false);

    expect(evaluateCondition('SEV-1 outage in auth', 'regex', 'SEV-[12]')).toBe(true);
    expect(evaluateCondition('SEV-4 cosmetic', 'regex', 'SEV-[12]')).toBe(false);
    // Invalid regex must not throw
    expect(evaluateCondition('anything', 'regex', '[unclosed(')).toBe(false);

    expect(evaluateCondition('1234567890', 'length_gt', '5')).toBe(true);
    expect(evaluateCondition('123', 'length_gt', '5')).toBe(false);
  });
});

describe('workflowRunner', () => {
  beforeEach(() => {
    clearResponseCache();
  });

  const sampleWorkflow: WorkflowDefinition = {
    id: 'wf-test',
    name: 'Test Pipeline',
    description: 'Branching parallel test pipeline',
    updatedAt: new Date().toISOString(),
    nodes: [
      {
        id: 'n-out',
        type: 'workflowNode',
        position: { x: 600, y: 0 },
        data: { label: 'Final', kind: 'output' },
      },
      {
        id: 'n-llm-b',
        type: 'workflowNode',
        position: { x: 300, y: 120 },
        data: {
          label: 'Branch B',
          kind: 'llm',
          modelId: 'gemini-2-5-flash',
          prompt: 'Analyze B: {{input}}',
          useBrain: true,
        },
      },
      {
        id: 'n-llm-a',
        type: 'workflowNode',
        position: { x: 300, y: 0 },
        data: {
          label: 'Branch A',
          kind: 'llm',
          modelId: 'gpt-4o',
          prompt: 'Analyze A: {{input}}',
        },
      },
      {
        id: 'n-trigger',
        type: 'workflowNode',
        position: { x: 0, y: 60 },
        data: { label: 'Start', kind: 'trigger' },
      },
    ],
    edges: [
      { id: 'e1', source: 'n-trigger', target: 'n-llm-a' },
      { id: 'e2', source: 'n-trigger', target: 'n-llm-b' },
      { id: 'e3', source: 'n-llm-a', target: 'n-out' },
      { id: 'e4', source: 'n-llm-b', target: 'n-out' },
    ],
  };

  it('groups independent sibling branches in the same topological layer', () => {
    const layers = getTopologicalLayers(sampleWorkflow);
    expect(layers).toHaveLength(3);
    expect(layers[0].map((n) => n.id)).toEqual(['n-trigger']);
    expect(new Set(layers[1].map((n) => n.id))).toEqual(new Set(['n-llm-a', 'n-llm-b']));
    expect(layers[2].map((n) => n.id)).toEqual(['n-out']);

    const ordered = getTopologicalOrder(sampleWorkflow);
    expect(ordered[0].id).toBe('n-trigger');
    expect(ordered[ordered.length - 1].id).toBe('n-out');
  });

  it('handles cyclic workflows safely without infinite loops', () => {
    const cyclic: WorkflowDefinition = {
      id: 'wf-cycle',
      name: 'Cycle Safety',
      description: 'Contains a cycle',
      updatedAt: new Date().toISOString(),
      nodes: [
        { id: 'a', type: 'workflowNode', position: { x: 0, y: 0 }, data: { label: 'A', kind: 'trigger' } },
        { id: 'b', type: 'workflowNode', position: { x: 100, y: 0 }, data: { label: 'B', kind: 'condition' } },
        { id: 'c', type: 'workflowNode', position: { x: 200, y: 0 }, data: { label: 'C', kind: 'output' } },
      ],
      edges: [
        { id: 'e1', source: 'a', target: 'b' },
        { id: 'e2', source: 'b', target: 'c' },
        { id: 'e3', source: 'c', target: 'b' },
      ],
    };

    const layers = getTopologicalLayers(cyclic);
    const flatIds = layers.flat().map((n) => n.id);
    expect(new Set(flatIds)).toEqual(new Set(['a', 'b', 'c']));
  });

  it('executes sibling branches concurrently, passes upstream context, and records usage', async () => {
    const recordedUsage: UsageRecord[] = [];
    const timeline: string[] = [];

    const result = await executeWorkflowGraph(
      sampleWorkflow,
      'Validar endpoint /api/login',
      {
        models: SEED_MODELS,
        providers: SEED_PROVIDERS,
        brainMemories: SEED_BRAIN_MEMORIES,
        files: SEED_FILES,
        brainConfig: DEFAULT_BRAIN_CONFIG,
        cacheEnabled: true,
        onNodeStart: (id) => timeline.push(`start:${id}`),
        onNodeComplete: (step) => timeline.push(`done:${step.nodeId}`),
        onUsageRecord: (rec) => recordedUsage.push(rec),
      }
    );

    expect(timeline[0]).toBe('start:n-trigger');
    expect(timeline[timeline.length - 1]).toBe('done:n-out');

    // Both sibling nodes must start before either finishes (true Promise.all concurrency)
    const startA = timeline.indexOf('start:n-llm-a');
    const startB = timeline.indexOf('start:n-llm-b');
    const doneA = timeline.indexOf('done:n-llm-a');
    const doneB = timeline.indexOf('done:n-llm-b');
    expect(startA).toBeLessThan(doneB);
    expect(startB).toBeLessThan(doneA);

    expect(result.steps).toHaveLength(4);
    expect(recordedUsage).toHaveLength(2);
    expect(result.totalTokens).toBeGreaterThan(0);
    expect(result.totalCostUsd).toBeGreaterThan(0);
    expect(result.layerCount).toBe(3);
    expect(result.finalOutput).toContain('[Branch A]');
    expect(result.finalOutput).toContain('[Branch B]');

    // Second run with cacheEnabled hits local cache ($0 cost, positive savedTokens)
    const cachedResult = await executeWorkflowGraph(
      sampleWorkflow,
      'Validar endpoint /api/login',
      {
        models: SEED_MODELS,
        providers: SEED_PROVIDERS,
        brainMemories: SEED_BRAIN_MEMORIES,
        files: SEED_FILES,
        brainConfig: DEFAULT_BRAIN_CONFIG,
        cacheEnabled: true,
      }
    );

    const llmSteps = cachedResult.steps.filter((s) => s.kind === 'llm');
    expect(llmSteps.every((s) => s.cached === true)).toBe(true);
    expect(cachedResult.totalCostUsd).toBe(0);
    expect(cachedResult.totalSavedTokens).toBeGreaterThan(0);
  });

  it('evaluates real conditions and marks unreachable downstream branches as skipped', async () => {
    const branchingWorkflow: WorkflowDefinition = {
      id: 'wf-branch',
      name: 'Conditional Router',
      description: 'Routes true/false handles',
      updatedAt: new Date().toISOString(),
      nodes: [
        {
          id: 't1',
          type: 'workflowNode',
          position: { x: 0, y: 100 },
          data: { label: 'Input', kind: 'trigger' },
        },
        {
          id: 'cond',
          type: 'workflowNode',
          position: { x: 240, y: 100 },
          data: {
            label: 'Is Critical?',
            kind: 'condition',
            conditionOperator: 'contains',
            conditionValue: 'CRITICAL',
          },
        },
        {
          id: 'true-branch',
          type: 'workflowNode',
          position: { x: 500, y: 20 },
          data: {
            label: 'Escalate Alert',
            kind: 'llm',
            modelId: 'claude-3-7-sonnet',
            prompt: 'Escalate: {{input}}',
          },
        },
        {
          id: 'true-followup',
          type: 'workflowNode',
          position: { x: 740, y: 20 },
          data: {
            label: 'Escalation Report',
            kind: 'output',
          },
        },
        {
          id: 'false-branch',
          type: 'workflowNode',
          position: { x: 500, y: 180 },
          data: {
            label: 'Routine Summary',
            kind: 'llm',
            modelId: 'gemini-2-5-flash',
            prompt: 'Log routine: {{input}}',
          },
        },
        {
          id: 'false-out',
          type: 'workflowNode',
          position: { x: 740, y: 180 },
          data: {
            label: 'Routine Output',
            kind: 'output',
          },
        },
      ],
      edges: [
        { id: 'e1', source: 't1', target: 'cond' },
        { id: 'e2', source: 'cond', sourceHandle: 'true', target: 'true-branch' },
        { id: 'e3', source: 'true-branch', target: 'true-followup' },
        { id: 'e4', source: 'cond', sourceHandle: 'false', target: 'false-branch' },
        { id: 'e5', source: 'false-branch', target: 'false-out' },
      ],
    };

    const usageFalse: UsageRecord[] = [];
    const resFalse = await executeWorkflowGraph(branchingWorkflow, 'Routine info log', {
      models: SEED_MODELS,
      providers: SEED_PROVIDERS,
      onUsageRecord: (r) => usageFalse.push(r),
    });

    const stepMap = new Map(resFalse.steps.map((s) => [s.nodeId, s]));
    expect(stepMap.get('cond')?.branchResult).toBe(false);
    expect(stepMap.get('true-branch')?.status).toBe('skipped');
    expect(stepMap.get('true-followup')?.status).toBe('skipped');
    expect(stepMap.get('false-branch')?.status).toBe('success');
    expect(stepMap.get('false-out')?.status).toBe('success');
    expect(usageFalse).toHaveLength(1);
    expect(usageFalse[0].modelId).toBe('gemini-2-5-flash');
  });

  it('executes real Brain vector RAG tool and isolates misconfigured tool errors', async () => {
    const toolsWorkflow: WorkflowDefinition = {
      id: 'wf-tools',
      name: 'Tools & Isolation',
      description: 'Tests real vector search and error isolation',
      updatedAt: new Date().toISOString(),
      nodes: [
        { id: 't', type: 'workflowNode', position: { x: 0, y: 0 }, data: { label: 'Trigger', kind: 'trigger' } },
        {
          id: 'vec',
          type: 'workflowNode',
          position: { x: 250, y: 0 },
          data: { label: 'Brain Search', kind: 'tool', toolType: 'vector' },
        },
        {
          id: 'bad-http',
          type: 'workflowNode',
          position: { x: 250, y: 150 },
          data: { label: 'Missing URL', kind: 'tool', toolType: 'http', httpUrl: '' },
        },
        { id: 'out', type: 'workflowNode', position: { x: 500, y: 75 }, data: { label: 'Out', kind: 'output' } },
      ],
      edges: [
        { id: 'e1', source: 't', target: 'vec' },
        { id: 'e2', source: 't', target: 'bad-http' },
        { id: 'e3', source: 'vec', target: 'out' },
        { id: 'e4', source: 'bad-http', target: 'out' },
      ],
    };

    const res = await executeWorkflowGraph(toolsWorkflow, 'segurança OWASP e arquitetura Electron', {
      models: SEED_MODELS,
      providers: SEED_PROVIDERS,
      brainMemories: SEED_BRAIN_MEMORIES,
      files: SEED_FILES,
      brainConfig: DEFAULT_BRAIN_CONFIG,
    });

    const vecStep = res.steps.find((s) => s.nodeId === 'vec');
    const badHttpStep = res.steps.find((s) => s.nodeId === 'bad-http');
    expect(vecStep?.status).toBe('success');
    expect(vecStep?.output).toContain('SYNAPSE BRAIN');
    expect(badHttpStep?.status).toBe('error');
    expect(res.finalOutput).toContain('SYNAPSE BRAIN');
  });
});
