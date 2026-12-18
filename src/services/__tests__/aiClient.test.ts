import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  calculateCostUsd,
  estimatePreSendCost,
  estimateTokens,
  runAICompletionStream,
  runArenaComparison,
} from '../aiClient';
import { desktopBridge } from '../desktopBridge';
import { clearResponseCache } from '../responseCache';
import type { AIModel, ProviderConfig } from '../../types/ide';

const DEMO_PROVIDERS: ProviderConfig[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    apiKey: '',
    baseUrl: 'https://api.openai.com',
    enabled: true,
    status: 'demo',
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    apiKey: '',
    baseUrl: 'https://api.anthropic.com',
    enabled: true,
    status: 'demo',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    apiKey: '',
    baseUrl: 'https://generativelanguage.googleapis.com',
    enabled: true,
    status: 'demo',
  },
  {
    id: 'ollama',
    name: 'Ollama Local',
    apiKey: '',
    baseUrl: 'http://localhost:11434',
    enabled: true,
    status: 'demo',
  },
];

const GPT4O_MODEL: AIModel = {
  id: 'gpt-4o',
  providerId: 'openai',
  name: 'GPT-4o',
  apiModelId: 'gpt-4o',
  contextWindow: '128k',
  inputPricePer1M: 2.5,
  outputPricePer1M: 10.0,
  enabled: true,
  description: 'Modelo multimodal frontier',
  tags: ['frontier'],
};

const SONNET_MODEL: AIModel = {
  id: 'claude-3-7-sonnet',
  providerId: 'anthropic',
  name: 'Claude 3.7 Sonnet',
  apiModelId: 'claude-3-7-sonnet-20250219',
  contextWindow: '200k',
  inputPricePer1M: 3.0,
  outputPricePer1M: 15.0,
  enabled: true,
  description: 'Raciocínio e código avançado',
  tags: ['frontier', 'code'],
};

const FLASH_MODEL: AIModel = {
  id: 'gemini-2-5-flash',
  providerId: 'gemini',
  name: 'Gemini 2.5 Flash',
  apiModelId: 'gemini-2.5-flash',
  contextWindow: '1M',
  inputPricePer1M: 0.15,
  outputPricePer1M: 0.6,
  enabled: true,
  description: 'Baixa latência e custo reduzido',
  tags: ['eco', 'fast'],
};

const LOCAL_MODEL: AIModel = {
  id: 'llama-3-3-70b',
  providerId: 'ollama',
  name: 'Llama 3.3 70B',
  apiModelId: 'llama3.3',
  contextWindow: '128k',
  inputPricePer1M: 0,
  outputPricePer1M: 0,
  enabled: true,
  description: 'Execução local gratuita',
  tags: ['local'],
};

describe('aiClient — estimateTokens, calculateCostUsd & estimatePreSendCost', () => {
  it('estimates tokens and computes exact USD costs including $0 local models', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('hi')).toBe(1);
    expect(estimateTokens('a'.repeat(400))).toBe(100);

    // 100k input ($0.25) + 50k output ($0.50) = $0.75
    expect(calculateCostUsd(GPT4O_MODEL, 100_000, 50_000)).toBe(0.75);
    expect(calculateCostUsd(LOCAL_MODEL, 200_000, 100_000)).toBe(0);
    expect(calculateCostUsd(GPT4O_MODEL, -100, -50)).toBe(0);
  });

  it('estimates pre-send cost summing prompt, systemPrompt, history, attachedFiles, and brainTokens', () => {
    const prompt = 'Analise a arquitetura de cache LRU e estime economia de tokens.';
    const systemPrompt = 'Você é o assistente do Synapse AI IDE.';
    const historyMessages = [
      { role: 'user', content: 'Oi, quero otimizar custos.' },
      { role: 'assistant', content: 'Podemos ativar cache local e auto-router.' },
    ];
    const attachedFilesText = 'export const CACHE_MAX_ENTRIES = 100;';
    const brainTokens = 320;

    const est = estimatePreSendCost({
      model: GPT4O_MODEL,
      prompt,
      systemPrompt,
      historyMessages,
      attachedFilesText,
      brainTokens,
    });

    const expectedInput =
      estimateTokens(prompt) +
      estimateTokens(systemPrompt) +
      historyMessages.reduce((sum, m) => sum + estimateTokens(m.content), 0) +
      estimateTokens(attachedFilesText) +
      brainTokens;

    expect(est.inputTokens).toBe(expectedInput);
    expect(est.estimatedOutputTokens).toBeGreaterThanOrEqual(180);
    expect(est.estimatedOutputTokens).toBeLessThanOrEqual(2048);
    expect(est.estimatedCostUsd).toBe(
      calculateCostUsd(GPT4O_MODEL, est.inputTokens, est.estimatedOutputTokens)
    );
    expect(est.estimatedCostUsd).toBeGreaterThan(0);
  });

  it('returns 0 estimatedOutputTokens on blank prompt, clamps negative brainTokens, and caps output at 2048', () => {
    const blank = estimatePreSendCost({
      model: GPT4O_MODEL,
      prompt: '   ',
      systemPrompt: 'Sistema',
      brainTokens: -50,
    });
    expect(blank.estimatedOutputTokens).toBe(0);
    expect(blank.inputTokens).toBe(estimateTokens('   ') + estimateTokens('Sistema'));

    const huge = estimatePreSendCost({
      model: FLASH_MODEL,
      prompt: 'palavra '.repeat(2500),
    });
    expect(huge.estimatedOutputTokens).toBe(2048);
    expect(huge.estimatedCostUsd).toBeGreaterThan(0);

    const free = estimatePreSendCost({
      model: LOCAL_MODEL,
      prompt: 'Explique o protocolo SSE',
      brainTokens: 200,
    });
    expect(free.estimatedCostUsd).toBe(0);
  });
});

describe('aiClient — runAICompletionStream (demo streaming, cache hit & live fallback)', () => {
  beforeEach(() => {
    clearResponseCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('streams multiple deltas in demo mode and hits local cache on identical second call ($0, savedTokens > 0)', async () => {
    const firstDeltas: string[] = [];
    const secondDeltas: string[] = [];

    const request = {
      model: GPT4O_MODEL,
      provider: DEMO_PROVIDERS[0],
      messages: [{ role: 'user' as const, content: 'Como implementar streaming SSE seguro?' }],
      systemPrompt: 'Responda de forma concisa em PT-BR',
      cacheEnabled: true,
      demoTickMs: 1,
    };

    const first = await runAICompletionStream(request, (delta) => firstDeltas.push(delta));

    expect(first.mode).toBe('demo');
    expect(first.cached).toBeUndefined();
    expect(firstDeltas.length).toBeGreaterThan(1);
    expect(firstDeltas.join('')).toBe(first.content);
    expect(first.inputTokens).toBeGreaterThan(0);
    expect(first.outputTokens).toBeGreaterThan(0);
    expect(first.costUsd).toBeGreaterThan(0);

    // Second identical call (including whitespace/CRLF normalization check)
    const second = await runAICompletionStream(
      {
        ...request,
        messages: [{ role: 'user', content: '  Como implementar streaming SSE seguro?  \r\n' }],
      },
      (delta) => secondDeltas.push(delta)
    );

    expect(second.cached).toBe(true);
    expect(second.costUsd).toBe(0);
    expect(second.inputTokens).toBe(0);
    expect(second.outputTokens).toBe(0);
    expect(second.latencyMs).toBe(4);
    expect(second.savedTokens).toBe(first.inputTokens + first.outputTokens);
    expect(second.savedCostUsd).toBe(first.costUsd);
    expect(second.content).toBe(first.content);
    expect(secondDeltas.join('')).toBe(first.content);
  });

  it('does not hit cache when cacheEnabled is false or model differs', async () => {
    const msg = [{ role: 'user' as const, content: 'Teste de isolamento de cache' }];

    const r1 = await runAICompletionStream({
      model: GPT4O_MODEL,
      provider: DEMO_PROVIDERS[0],
      messages: msg,
      cacheEnabled: true,
      demoTickMs: 0,
    });
    expect(r1.cached).toBeUndefined();

    const rDisabled = await runAICompletionStream({
      model: GPT4O_MODEL,
      provider: DEMO_PROVIDERS[0],
      messages: msg,
      cacheEnabled: false,
      demoTickMs: 0,
    });
    expect(rDisabled.cached).toBeUndefined();

    const rOtherModel = await runAICompletionStream({
      model: FLASH_MODEL,
      provider: DEMO_PROVIDERS[2],
      messages: msg,
      cacheEnabled: true,
      demoTickMs: 0,
    });
    expect(rOtherModel.cached).toBeUndefined();
  });

  it('streams via desktopBridge.aiChatStream when live provider is ready and falls back cleanly on initial stream error', async () => {
    const liveProvider: ProviderConfig = {
      ...DEMO_PROVIDERS[0],
      apiKey: 'sk-test-live-key',
      status: 'connected',
    };

    // 1. Live streaming success + caching
    const streamSpy = vi
      .spyOn(desktopBridge, 'aiChatStream')
      .mockImplementation(async (_req, onEvent) => {
        onEvent?.({ type: 'chunk', delta: 'Olá ' });
        onEvent?.({ type: 'chunk', delta: 'Synapse!' });
        onEvent?.({
          type: 'done',
          content: 'Olá Synapse!',
          inputTokens: 42,
          outputTokens: 18,
          latencyMs: 120,
          sessionId: 'sess-123',
        });
        return {
          ok: true,
          content: 'Olá Synapse!',
          inputTokens: 42,
          outputTokens: 18,
          latencyMs: 120,
          sessionId: 'sess-123',
        };
      });

    const received: string[] = [];
    const liveRes = await runAICompletionStream(
      {
        model: GPT4O_MODEL,
        provider: liveProvider,
        messages: [{ role: 'user', content: 'Saudação live' }],
        cacheEnabled: true,
      },
      (d) => received.push(d)
    );

    expect(streamSpy).toHaveBeenCalledTimes(1);
    expect(received).toEqual(['Olá ', 'Synapse!']);
    expect(liveRes.mode).toBe('live');
    expect(liveRes.content).toBe('Olá Synapse!');
    expect(liveRes.inputTokens).toBe(42);
    expect(liveRes.outputTokens).toBe(18);
    expect(liveRes.sessionId).toBe('sess-123');
    expect(liveRes.costUsd).toBe(calculateCostUsd(GPT4O_MODEL, 42, 18));

    // Cached repeat must not hit bridge again
    const cachedLive = await runAICompletionStream({
      model: GPT4O_MODEL,
      provider: liveProvider,
      messages: [{ role: 'user', content: 'Saudação live' }],
      cacheEnabled: true,
    });
    expect(streamSpy).toHaveBeenCalledTimes(1);
    expect(cachedLive.cached).toBe(true);
    expect(cachedLive.costUsd).toBe(0);
    expect(cachedLive.savedTokens).toBe(60);

    // 2. Initial stream error triggers single non-streaming fallback via aiChat
    streamSpy.mockImplementationOnce(async (_req, onEvent) => {
      onEvent?.({ type: 'error', error: 'SSE reset', latencyMs: 30 });
      return { ok: false, latencyMs: 30, error: 'SSE reset' };
    });
    const chatSpy = vi.spyOn(desktopBridge, 'aiChat').mockResolvedValueOnce({
      ok: true,
      content: 'Resposta via fallback HTTP',
      inputTokens: 30,
      outputTokens: 15,
      latencyMs: 95,
    });

    const fallbackDeltas: string[] = [];
    const fallbackRes = await runAICompletionStream(
      {
        model: GPT4O_MODEL,
        provider: liveProvider,
        messages: [{ role: 'user', content: 'Teste fallback' }],
        cacheEnabled: false,
      },
      (d) => fallbackDeltas.push(d)
    );

    expect(chatSpy).toHaveBeenCalledTimes(1);
    expect(fallbackRes.content).toBe('Resposta via fallback HTTP');
    expect(fallbackRes.error).toBeUndefined();
    expect(fallbackDeltas).toEqual(['Resposta via fallback HTTP']);
  });

  it('does not cache failed live requests when both stream and fallback fail', async () => {
    const liveProvider: ProviderConfig = {
      ...DEMO_PROVIDERS[0],
      apiKey: 'sk-invalid',
      status: 'connected',
    };

    vi.spyOn(desktopBridge, 'aiChatStream').mockImplementation(async (_req, onEvent) => {
      onEvent?.({ type: 'error', error: '401 Unauthorized', latencyMs: 20 });
      return { ok: false, latencyMs: 20, error: '401 Unauthorized' };
    });
    vi.spyOn(desktopBridge, 'aiChat').mockResolvedValue({
      ok: false,
      latencyMs: 25,
      error: '401 Unauthorized',
    });

    const failed = await runAICompletionStream({
      model: GPT4O_MODEL,
      provider: liveProvider,
      messages: [{ role: 'user', content: 'Falha 401' }],
      cacheEnabled: true,
    });

    expect(failed.error).toBe('401 Unauthorized');
    expect(failed.costUsd).toBe(0);

    // Second call must NOT return a cached error
    const retry = await runAICompletionStream({
      model: GPT4O_MODEL,
      provider: liveProvider,
      messages: [{ role: 'user', content: 'Falha 401' }],
      cacheEnabled: true,
    });
    expect(retry.cached).toBeUndefined();
    expect(retry.error).toBe('401 Unauthorized');
  });
});

describe('aiClient — runArenaComparison (concurrent multi-model execution)', () => {
  beforeEach(() => {
    clearResponseCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('executes up to 3 models concurrently and returns structured ArenaComparisonItem results', async () => {
    const deltasByModel = new Map<string, string[]>();
    const models = [GPT4O_MODEL, SONNET_MODEL, FLASH_MODEL, LOCAL_MODEL];

    const results = await runArenaComparison({
      prompt: 'Compare estratégias de paralelismo em workflows de IA',
      models,
      providers: DEMO_PROVIDERS,
      systemPrompt: 'Responda em português',
      cacheEnabled: true,
      onModelDelta: (modelId, delta) => {
        const list = deltasByModel.get(modelId) || [];
        list.push(delta);
        deltasByModel.set(modelId, list);
      },
    });

    // Arena strictly caps at 3 models
    expect(results).toHaveLength(3);
    expect(results.map((r) => r.modelId)).toEqual([
      GPT4O_MODEL.id,
      SONNET_MODEL.id,
      FLASH_MODEL.id,
    ]);

    for (const item of results) {
      expect(item.error).toBeUndefined();
      expect(item.mode).toBe('demo');
      expect(item.content.length).toBeGreaterThan(20);
      expect(item.inputTokens).toBeGreaterThan(0);
      expect(item.outputTokens).toBeGreaterThan(0);
      expect(item.costUsd).toBeGreaterThan(0);
      expect(item.latencyMs).toBeGreaterThan(0);

      const streamed = deltasByModel.get(item.modelId) || [];
      expect(streamed.length).toBeGreaterThan(1);
      expect(streamed.join('')).toBe(item.content);
    }

    // Second Arena run with identical prompt + cacheEnabled hits cache for all 3 models
    const cachedResults = await runArenaComparison({
      prompt: 'Compare estratégias de paralelismo em workflows de IA',
      models: [GPT4O_MODEL, SONNET_MODEL, FLASH_MODEL],
      providers: DEMO_PROVIDERS,
      systemPrompt: 'Responda em português',
      cacheEnabled: true,
    });
    expect(cachedResults).toHaveLength(3);
    for (const item of cachedResults) {
      expect(item.cached).toBe(true);
      expect(item.costUsd).toBe(0);
    }
  });

  it('runs models genuinely in parallel rather than sequentially', async () => {
    const liveProviders: ProviderConfig[] = [
      { ...DEMO_PROVIDERS[0], apiKey: 'sk-1', status: 'connected' },
      { ...DEMO_PROVIDERS[1], apiKey: 'sk-2', status: 'connected' },
      { ...DEMO_PROVIDERS[2], apiKey: 'sk-3', status: 'connected' },
    ];

    let inFlight = 0;
    let maxConcurrency = 0;

    vi.spyOn(desktopBridge, 'aiChatStream').mockImplementation(async (req, onEvent) => {
      inFlight += 1;
      maxConcurrency = Math.max(maxConcurrency, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 40));
      inFlight -= 1;

      const text = `Resposta paralela de ${req.model}`;
      onEvent?.({ type: 'chunk', delta: text });
      onEvent?.({ type: 'done', content: text, inputTokens: 10, outputTokens: 10, latencyMs: 40 });
      return { ok: true, content: text, inputTokens: 10, outputTokens: 10, latencyMs: 40 };
    });

    const results = await runArenaComparison({
      prompt: 'Teste de paralelismo real',
      models: [GPT4O_MODEL, SONNET_MODEL, FLASH_MODEL],
      providers: liveProviders,
    });

    expect(results).toHaveLength(3);
    expect(maxConcurrency).toBe(3);
    expect(results.every((r) => r.mode === 'live' && r.content.includes('Resposta paralela'))).toBe(
      true
    );
  });
});
