import { beforeEach, describe, expect, it } from 'vitest';
import {
  autoRouteModel,
  extractLearningsFromTurn,
  formatBrainForClaudeMd,
  retrieveBrainContext,
  trimConversationHistory,
} from '../brainEngine';
import {
  estimatePreSendCost,
  runAICompletionStream,
  runArenaComparison,
} from '../aiClient';
import {
  CACHE_MAX_ENTRIES,
  CACHE_TTL_MS,
  clearResponseCache,
  exportEntries,
  getCachedResponse,
  importEntries,
  makeCacheKey,
  setCachedResponse,
} from '../responseCache';
import {
  DEFAULT_BRAIN_CONFIG,
  SEED_BRAIN_MEMORIES,
  SEED_FILES,
  SEED_MODELS,
  SEED_PROVIDERS,
} from '../../data/seedData';
import type { BrainMemoryItem, ProviderConfig } from '../../types/ide';

describe('brainEngine — retrieveBrainContext', () => {
  it('strictly enforces maxInjectedTokens and prioritizes pinned memories', () => {
    const pinnedRule: BrainMemoryItem = {
      id: 'pin-critical',
      category: 'rule',
      title: 'Regra Fixada Crítica',
      content: 'Sempre validar payload JSON antes de gravar no disco.',
      tags: ['seguranca', 'validacao'],
      pinned: true,
      usageCount: 20,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    const bulkyUnpinned: BrainMemoryItem[] = Array.from({ length: 12 }, (_, idx) => ({
      id: `bulk-${idx}`,
      category: 'fact',
      title: `Memória Técnica #${idx} sobre segurança e arquitetura`,
      content:
        'Detalhes extensos sobre segurança, arquitetura, validação, performance e cache '.repeat(10),
      tags: ['seguranca', 'arquitetura'],
      pinned: false,
      usageCount: idx,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }));

    const tightBudget = 160;
    const result = retrieveBrainContext(
      'segurança arquitetura validação',
      [...bulkyUnpinned, pinnedRule],
      SEED_FILES,
      {
        ...DEFAULT_BRAIN_CONFIG,
        maxInjectedTokens: tightBudget,
        topK: 8,
      }
    );

    expect(result.estimatedTokens).toBeLessThanOrEqual(tightBudget);
    expect(result.memories.length).toBeGreaterThan(0);
    expect(result.memories[0].id).toBe('pin-critical');
    expect(result.injectedPrompt).toContain('Regra Fixada Crítica');
  });

  it('retrieves relevant workspace file snippets and returns empty when disabled', () => {
    const active = retrieveBrainContext(
      'injeção SQL XSS OWASP severidade P0',
      SEED_BRAIN_MEMORIES,
      SEED_FILES,
      { ...DEFAULT_BRAIN_CONFIG, maxInjectedTokens: 700 }
    );
    expect(active.fileSnippets.length).toBeGreaterThan(0);
    expect(active.fileSnippets[0].filePath).toBe('prompts/code-reviewer.prompt.md');

    const disabled = retrieveBrainContext(
      'OWASP',
      SEED_BRAIN_MEMORIES,
      SEED_FILES,
      { ...DEFAULT_BRAIN_CONFIG, enabled: false }
    );
    expect(disabled.memories).toHaveLength(0);
    expect(disabled.fileSnippets).toHaveLength(0);
    expect(disabled.estimatedTokens).toBe(0);
    expect(disabled.injectedPrompt).toBe('');
  });
});

describe('brainEngine — autoRouteModel', () => {
  it('routes simple prompts to eco/fast model and local Ollama when connected', () => {
    const ecoDefault = autoRouteModel(
      'Traduza "Hello world" para português',
      SEED_MODELS,
      SEED_PROVIDERS
    );
    expect(ecoDefault.tier).toBe('eco');
    expect(ecoDefault.modelId).toBe('gemini-2-5-flash');
    expect(ecoDefault.estimatedSavingsPct).toBeGreaterThanOrEqual(80);

    const providersWithOllama: ProviderConfig[] = SEED_PROVIDERS.map((p) =>
      p.id === 'ollama' ? { ...p, status: 'connected' } : p
    );
    const ecoLocal = autoRouteModel(
      'Resuma este parágrafo em 2 linhas',
      SEED_MODELS,
      providersWithOllama
    );
    expect(ecoLocal.tier).toBe('eco');
    expect(['llama-3-3-70b', 'qwen-2-5-coder-14b']).toContain(ecoLocal.modelId);
    expect(ecoLocal.estimatedSavingsPct).toBe(100);
  });

  it('routes architecture and security prompts to frontier models (or Claude Code if connected)', () => {
    const frontierDefault = autoRouteModel(
      'Faça uma auditoria de segurança OWASP e redesenhe a arquitetura de microserviços',
      SEED_MODELS,
      SEED_PROVIDERS
    );
    expect(frontierDefault.tier).toBe('frontier');
    expect(frontierDefault.modelId).toBe('claude-3-7-sonnet');

    const providersWithClaudeCode: ProviderConfig[] = SEED_PROVIDERS.map((p) =>
      p.id === 'claude-code' ? { ...p, status: 'connected' } : p
    );
    const frontierClaudeCode = autoRouteModel(
      'Investigue a causa raiz de deadlock e audite segurança OWASP na arquitetura',
      SEED_MODELS,
      providersWithClaudeCode
    );
    expect(frontierClaudeCode.tier).toBe('frontier');
    expect(frontierClaudeCode.modelId).toBe('claude-code-session');
    expect(frontierClaudeCode.estimatedSavingsPct).toBe(100);
  });
});

describe('brainEngine — trimConversationHistory, extractLearningsFromTurn & formatBrainForClaudeMd', () => {
  it('trims older conversation turns into a compact summary and reports savedTokens > 0', () => {
    const longHistory = Array.from({ length: 14 }, (_, i) => ({
      role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      content: `Mensagem #${i} com contexto detalhado sobre o módulo de autenticação e tokens `.repeat(
        8
      ),
    }));

    const result = trimConversationHistory(longHistory, 4, 800);
    expect(result.savedTokens).toBeGreaterThan(0);
    expect(result.droppedCount).toBeGreaterThanOrEqual(10);
    expect(result.trimmedMessages.length).toBeLessThanOrEqual(5); // 1 summary + 4 recent
    expect(result.trimmedMessages[result.trimmedMessages.length - 1].content).toBe(
      longHistory[longHistory.length - 1].content
    );
  });

  it('extracts durable rules/preferences/decisions and ignores plain questions', () => {
    const extracted = extractLearningsFromTurn(
      'Regra: nunca exponha tokens em logs de produção. Prefiro testes unitários rápidos com Vitest. Qual a versão do Node?',
      'Entendido!'
    );
    expect(extracted.length).toBe(2);
    expect(extracted[0].category).toBe('rule');
    expect(extracted[0].pinned).toBe(true);
    expect(extracted[1].category).toBe('preference');

    const questionOnly = extractLearningsFromTurn('Como funciona o React Flow?', '');
    expect(questionOnly).toHaveLength(0);
  });

  it('renders clean grouped Markdown for CLAUDE.md synchronization', () => {
    const md = formatBrainForClaudeMd(SEED_BRAIN_MEMORIES);
    expect(md).toContain('## Synapse Brain');
    expect(md).toContain('### Regras Obrigatórias');
    expect(md).toContain('[PINNED]');
    expect(md).toContain('### Arquitetura & Stack');
  });
});

describe('responseCache, aiClient streaming & Arena', () => {
  beforeEach(() => {
    clearResponseCache();
  });

  it('returns cached: true, $0 cost, and positive savedTokens on repeated streaming calls', async () => {
    const model = SEED_MODELS.find((m) => m.id === 'gpt-4o')!;
    const provider = SEED_PROVIDERS.find((p) => p.id === 'openai')!;
    const deltasFirst: string[] = [];
    const deltasSecond: string[] = [];

    const first = await runAICompletionStream(
      {
        model,
        provider,
        messages: [{ role: 'user', content: 'Explique o padrão DAG paralelo' }],
        systemPrompt: 'Responda em PT-BR',
        cacheEnabled: true,
        demoTickMs: 1,
      },
      (d) => deltasFirst.push(d)
    );

    expect(first.cached).toBeUndefined();
    expect(first.costUsd).toBeGreaterThan(0);
    expect(deltasFirst.join('')).toBe(first.content);

    const second = await runAICompletionStream(
      {
        model,
        provider,
        messages: [{ role: 'user', content: 'Explique o padrão DAG paralelo' }],
        systemPrompt: 'Responda em PT-BR',
        cacheEnabled: true,
        demoTickMs: 1,
      },
      (d) => deltasSecond.push(d)
    );

    expect(second.cached).toBe(true);
    expect(second.costUsd).toBe(0);
    expect(second.latencyMs).toBe(4);
    expect(second.savedTokens).toBeGreaterThan(0);
    expect(second.savedCostUsd).toBeGreaterThan(0);
    expect(deltasSecond.join('')).toBe(first.content);
  });

  it('enforces TTL, LRU cap, and serializable export/import', () => {
    const baseTime = 1_700_000_000_000;
    const key = makeCacheKey('gpt-4o', 'sys', 'hello');
    setCachedResponse(
      key,
      {
        modelId: 'gpt-4o',
        content: 'world',
        inputTokens: 10,
        outputTokens: 20,
        originalCostUsd: 0.001,
        mode: 'demo',
      },
      baseTime
    );

    expect(getCachedResponse(key, baseTime + 1000)?.content).toBe('world');
    expect(getCachedResponse(key, baseTime + CACHE_TTL_MS + 1)).toBeNull();

    // Verify LRU cap of 100 entries and export/import round-trip
    for (let i = 0; i < CACHE_MAX_ENTRIES + 15; i += 1) {
      setCachedResponse(
        makeCacheKey('gpt-4o', '', `prompt-${i}`),
        {
          modelId: 'gpt-4o',
          content: `reply-${i}`,
          inputTokens: 5,
          outputTokens: 5,
          originalCostUsd: 0.0001,
          mode: 'demo',
        },
        baseTime + i
      );
    }
    const exported = exportEntries(baseTime + 200);
    expect(exported).toHaveLength(CACHE_MAX_ENTRIES);

    clearResponseCache();
    const importedCount = importEntries(exported, baseTime + 200);
    expect(importedCount).toBe(CACHE_MAX_ENTRIES);
  });

  it('estimates pre-send cost and executes Arena comparison in parallel', async () => {
    const gpt4o = SEED_MODELS.find((m) => m.id === 'gpt-4o')!;
    const flash = SEED_MODELS.find((m) => m.id === 'gemini-2-5-flash')!;

    const preSend = estimatePreSendCost({
      model: gpt4o,
      prompt: 'Compare estratégias de cache local',
      systemPrompt: 'Assistente Synapse',
      historyMessages: [{ role: 'user', content: 'Oi' }],
      attachedFilesText: 'const x = 1;',
      brainTokens: 250,
    });
    expect(preSend.inputTokens).toBeGreaterThan(250);
    expect(preSend.estimatedOutputTokens).toBeGreaterThan(0);
    expect(preSend.estimatedCostUsd).toBeGreaterThan(0);

    const seenModels = new Set<string>();
    const arenaResults = await runArenaComparison({
      prompt: 'Resuma vantagens de RAG local',
      models: [gpt4o, flash],
      providers: SEED_PROVIDERS,
      onModelDelta: (modelId) => seenModels.add(modelId),
    });

    expect(arenaResults).toHaveLength(2);
    expect(seenModels.has('gpt-4o')).toBe(true);
    expect(seenModels.has('gemini-2-5-flash')).toBe(true);
  });
});
