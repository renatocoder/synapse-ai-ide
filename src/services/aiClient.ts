import type { AIModel, ArenaComparisonItem, ProviderConfig } from '../types/ide';
import { desktopBridge } from './desktopBridge';
import {
  getCachedResponse,
  makeCacheKey,
  setCachedResponse,
} from './responseCache';

export interface CompletionParams {
  model: AIModel;
  provider: ProviderConfig;
  messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
  systemPrompt?: string;
  temperature?: number;
  contextHint?: string;
  cacheEnabled?: boolean;
  claudeSessionId?: string;
  cwd?: string;
  demoTickMs?: number;
}

export interface CompletionResult {
  content: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
  mode: 'live' | 'demo';
  cached?: boolean;
  savedTokens?: number;
  savedCostUsd?: number;
  sessionId?: string;
  error?: string;
}

export interface PreSendCostParams {
  model: Pick<AIModel, 'inputPricePer1M' | 'outputPricePer1M'>;
  prompt: string;
  systemPrompt?: string;
  historyMessages?: Array<{ role: string; content: string }>;
  attachedFilesText?: string;
  brainTokens?: number;
}

export interface PreSendCostEstimate {
  inputTokens: number;
  estimatedOutputTokens: number;
  estimatedCostUsd: number;
}

export interface ArenaComparisonParams {
  prompt: string;
  models: AIModel[];
  providers: ProviderConfig[];
  systemPrompt?: string;
  temperature?: number;
  cacheEnabled?: boolean;
  messages?: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
  onModelDelta?: (modelId: string, delta: string) => void;
}

export interface StreamBridgeEvent {
  type: 'chunk' | 'done' | 'error';
  delta?: string;
  content?: string;
  inputTokens?: number;
  outputTokens?: number;
  latencyMs?: number;
  sessionId?: string;
  error?: string;
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function calculateCostUsd(
  model: Pick<AIModel, 'inputPricePer1M' | 'outputPricePer1M'>,
  inputTokens: number,
  outputTokens: number
): number {
  const inputCost = (Math.max(0, inputTokens) / 1_000_000) * model.inputPricePer1M;
  const outputCost = (Math.max(0, outputTokens) / 1_000_000) * model.outputPricePer1M;
  return Number((inputCost + outputCost).toFixed(6));
}

/**
 * Estimates tokens and USD cost BEFORE sending a prompt to the model,
 * factoring in system prompt, conversation history, attached files, and Brain RAG tokens.
 */
export function estimatePreSendCost(params: PreSendCostParams): PreSendCostEstimate {
  const {
    model,
    prompt,
    systemPrompt = '',
    historyMessages = [],
    attachedFilesText = '',
    brainTokens = 0,
  } = params;

  const historyTokens = historyMessages.reduce(
    (sum, m) => sum + estimateTokens(m.content || ''),
    0
  );
  const promptTokens = estimateTokens(prompt);
  const systemTokens = estimateTokens(systemPrompt);
  const filesTokens = estimateTokens(attachedFilesText);
  const safeBrainTokens = Math.max(0, Math.round(brainTokens));

  const inputTokens =
    promptTokens + systemTokens + historyTokens + filesTokens + safeBrainTokens;

  const estimatedOutputTokens =
    prompt.trim().length === 0
      ? 0
      : Math.min(2048, Math.max(180, Math.round(promptTokens * 2.2 + 120)));

  const estimatedCostUsd = calculateCostUsd(model, inputTokens, estimatedOutputTokens);

  return {
    inputTokens,
    estimatedOutputTokens,
    estimatedCostUsd,
  };
}

function serializeMessagesForCache(
  messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>
): string {
  if (messages.length === 1) {
    return messages[0].content;
  }
  return messages.map((m) => `${m.role}:${m.content}`).join('\n---\n');
}

const LOCAL_CLI_PROVIDERS = new Set([
  'ollama',
  'claude-code',
  'codex-cli',
  'gemini-cli',
]);

function isLiveProviderReady(provider: ProviderConfig): boolean {
  if (!provider.enabled) return false;
  if (LOCAL_CLI_PROVIDERS.has(provider.id)) {
    return provider.status === 'connected';
  }
  if (provider.id === 'custom') {
    return Boolean(provider.apiKey.trim() || provider.baseUrl.trim());
  }
  return Boolean(provider.apiKey.trim());
}

function buildDemoReply(params: CompletionParams): string {
  const lastUser =
    [...params.messages].reverse().find((m) => m.role === 'user')?.content || '';
  const preview = lastUser.trim().slice(0, 140).replace(/\s+/g, ' ');
  const isWorkflowNode = Boolean(params.systemPrompt && params.systemPrompt.includes('Workflow'));
  const hasBrainContext = Boolean(
    params.systemPrompt && params.systemPrompt.includes('SYNAPSE BRAIN')
  );

  if (isWorkflowNode) {
    return [
      `### Saída de [${params.model.name}] (Modo Demo)`,
      `- **Contexto recebido**: \`${preview || 'entrada padrão'}\``,
      hasBrainContext
        ? `- **Cérebro Synapse**: Memórias e trechos relevantes do workspace aplicados com orçamento enxuto de tokens.`
        : `- **Diagnóstico técnico**: Estrutura validada com foco em confiabilidade, baixa latência e rastreabilidade de tokens.`,
      `- **Recomendações**:`,
      `  1. Garantir validação estrita de entradas antes de persistir estado.`,
      `  2. Isolar chamadas externas com timeout e fallback determinístico.`,
      `  3. Monitorar economia de tokens e cache no painel de Consumo.`,
    ].join('\n');
  }

  const providerTip =
    params.provider.id === 'claude-code'
      ? `_(Modo Demo — clique em **Testar Conexão** em **IAs & Modelos** para conectar sua assinatura local do Claude Code sem custo extra de API)_`
      : params.provider.id === 'codex-cli'
      ? `_(Modo Demo — clique em **Detectar CLIs Locais** em **IAs & Modelos** para usar o OpenAI Codex CLI local)_`
      : params.provider.id === 'gemini-cli'
      ? `_(Modo Demo — clique em **Detectar CLIs Locais** em **IAs & Modelos** para usar o Gemini CLI local)_`
      : params.provider.id === 'custom'
      ? `_(Modo Demo — configure a Base URL do seu servidor OpenAI-compatível como LM Studio ou vLLM em **IAs & Modelos**)_`
      : `_(Modo Demo — configure sua API Key em **IAs & Modelos** para respostas reais)_`;

  return [
    `**Resposta via ${params.model.name}** ${providerTip}`,
    '',
    `Analisei sua solicitação: \`${preview || 'Prompt vazio'}\``,
    '',
    `### Pontos Principais`,
    `- **Arquitetura & Fluxo**: Você pode encadear este prompt em um nó \`LLM\` no canvas de **Workflows** com execução paralela e ferramentas reais (\`HTTP\`, \`Shell\`, \`File\`, \`Brain RAG\`).`,
    `- **Eficiência de Custo**: Com **${params.model.name}** (\`$${params.model.inputPricePer1M}/1M in · $${params.model.outputPricePer1M}/1M out\`), o Synapse otimiza tokens via Cérebro, Auto-Router e Cache Local.`,
    hasBrainContext
      ? `- **Memória Ativa**: Contexto recuperado automaticamente pelo **Cérebro Synapse**.`
      : params.contextHint
      ? `- **Arquivos anexados**: ${params.contextHint}`
      : `- **Dica**: Use \`@\` na Chatbar para anexar arquivos, ative a **Arena Multi-IA** para comparar modelos em paralelo ou envie para o **Claude Code**.`,
  ].join('\n');
}

function splitIntoStreamChunks(text: string): string[] {
  const words = text.match(/\S+\s*/g);
  if (!words || words.length === 0) return text ? [text] : [];
  const chunks: string[] = [];
  const wordsPerChunk = Math.max(3, Math.ceil(words.length / 18));
  for (let i = 0; i < words.length; i += wordsPerChunk) {
    chunks.push(words.slice(i, i + wordsPerChunk).join(''));
  }
  return chunks;
}

export async function runAICompletion(params: CompletionParams): Promise<CompletionResult> {
  const {
    model,
    provider,
    messages,
    systemPrompt,
    temperature = 0.4,
    cacheEnabled = false,
  } = params;

  const cacheKey = cacheEnabled
    ? makeCacheKey(model.id, systemPrompt || '', serializeMessagesForCache(messages))
    : '';

  if (cacheEnabled) {
    const cached = getCachedResponse(cacheKey);
    if (cached) {
      return {
        content: cached.content,
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        latencyMs: 4,
        mode: cached.mode,
        cached: true,
        savedTokens: cached.inputTokens + cached.outputTokens,
        savedCostUsd: cached.originalCostUsd,
      };
    }
  }

  const canUseLive = isLiveProviderReady(provider);

  if (canUseLive) {
    const res = await desktopBridge.aiChat({
      providerId: provider.id,
      apiKey: provider.apiKey.trim(),
      baseUrl: provider.baseUrl,
      model: model.apiModelId,
      messages,
      systemPrompt,
      temperature,
      claudeSessionId: params.claudeSessionId,
      cwd: params.cwd,
    });

    if (res.ok && res.content !== undefined) {
      const promptText = [systemPrompt || '', ...messages.map((m) => m.content)].join('\n');
      const inputTokens = res.inputTokens || estimateTokens(promptText);
      const outputTokens = res.outputTokens || estimateTokens(res.content);
      const costUsd = calculateCostUsd(model, inputTokens, outputTokens);

      if (cacheEnabled && res.content.trim()) {
        setCachedResponse(cacheKey, {
          modelId: model.id,
          content: res.content,
          inputTokens,
          outputTokens,
          originalCostUsd: costUsd,
          mode: 'live',
        });
      }

      return {
        content: res.content,
        inputTokens,
        outputTokens,
        costUsd,
        latencyMs: res.latencyMs,
        mode: 'live',
        sessionId: res.sessionId,
      };
    }

    const fallbackContent = `⚠️ **Falha na API (${provider.name})**: ${
      res.error || 'Erro desconhecido'
    }\n\nVerifique sua chave/URL em **IAs & Modelos**.`;
    const inputTokens = estimateTokens(messages.map((m) => m.content).join('\n'));
    const outputTokens = estimateTokens(fallbackContent);
    return {
      content: fallbackContent,
      inputTokens,
      outputTokens,
      costUsd: 0,
      latencyMs: res.latencyMs,
      mode: 'live',
      error: res.error,
    };
  }

  // Smart Demo Mode with realistic simulated latency
  const latencyMs = params.demoTickMs !== undefined ? Math.max(20, params.demoTickMs * 4) : 260 + Math.floor(Math.random() * 240);
  await new Promise((resolve) => setTimeout(resolve, latencyMs));

  const content = buildDemoReply(params);
  const promptText = [systemPrompt || '', ...messages.map((m) => m.content)].join('\n');
  const inputTokens = estimateTokens(promptText);
  const outputTokens = estimateTokens(content);
  const costUsd = calculateCostUsd(model, inputTokens, outputTokens);

  if (cacheEnabled && content.trim()) {
    setCachedResponse(cacheKey, {
      modelId: model.id,
      content,
      inputTokens,
      outputTokens,
      originalCostUsd: costUsd,
      mode: 'demo',
    });
  }

  return {
    content,
    inputTokens,
    outputTokens,
    costUsd,
    latencyMs,
    mode: 'demo',
  };
}

/**
 * Streaming AI completion with:
 * - Immediate deterministic local cache hit ($0, 4ms latency) when `cacheEnabled`
 * - Real SSE / NDJSON / Claude Code stream-json streaming via `desktopBridge.aiChatStream`
 *   with automatic graceful fallback to `desktopBridge.aiChat`
 * - Smooth ~18ms chunked streaming in Demo Mode
 */
export async function runAICompletionStream(
  params: CompletionParams,
  onDelta?: (delta: string) => void
): Promise<CompletionResult> {
  const {
    model,
    provider,
    messages,
    systemPrompt,
    temperature = 0.4,
    cacheEnabled = false,
  } = params;

  const cacheKey = cacheEnabled
    ? makeCacheKey(model.id, systemPrompt || '', serializeMessagesForCache(messages))
    : '';

  if (cacheEnabled) {
    const cached = getCachedResponse(cacheKey);
    if (cached) {
      onDelta?.(cached.content);
      return {
        content: cached.content,
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        latencyMs: 4,
        mode: cached.mode,
        cached: true,
        savedTokens: cached.inputTokens + cached.outputTokens,
        savedCostUsd: cached.originalCostUsd,
      };
    }
  }

  const canUseLive = isLiveProviderReady(provider);
  const promptText = [systemPrompt || '', ...messages.map((m) => m.content)].join('\n');

  if (canUseLive) {
    const streamFn = desktopBridge.aiChatStream;

    if (typeof streamFn === 'function') {
      const started = Date.now();
      let accumulated = '';
      let streamDoneEvent: StreamBridgeEvent | null = null;
      let streamErrorEvent: StreamBridgeEvent | null = null;

      try {
        const bridgeRes = await streamFn(
          {
            providerId: provider.id,
            apiKey: provider.apiKey.trim(),
            baseUrl: provider.baseUrl,
            model: model.apiModelId,
            messages,
            systemPrompt,
            temperature,
            claudeSessionId: params.claudeSessionId,
            cwd: params.cwd,
          },
          (event: StreamBridgeEvent) => {
            if (event.type === 'chunk' && event.delta) {
              accumulated += event.delta;
              onDelta?.(event.delta);
            } else if (event.type === 'done') {
              streamDoneEvent = event;
              if (!accumulated && event.content) {
                accumulated = event.content;
                onDelta?.(event.content);
              }
            } else if (event.type === 'error') {
              streamErrorEvent = event;
            }
          }
        );

        const doneEv = streamDoneEvent as StreamBridgeEvent | null;
        const errEv = streamErrorEvent as StreamBridgeEvent | null;
        const streamErrMsg =
          errEv?.error ||
          (bridgeRes && !bridgeRes.ok
            ? bridgeRes.error || 'Erro desconhecido no stream'
            : undefined);

        if (!streamErrMsg && (doneEv || accumulated || bridgeRes?.ok)) {
          const finalContent = doneEv?.content || accumulated || bridgeRes?.content || '';
          if (!accumulated && finalContent) {
            onDelta?.(finalContent);
          }
          const inputTokens =
            doneEv?.inputTokens || bridgeRes?.inputTokens || estimateTokens(promptText);
          const outputTokens =
            doneEv?.outputTokens || bridgeRes?.outputTokens || estimateTokens(finalContent);
          const costUsd = calculateCostUsd(model, inputTokens, outputTokens);
          const latencyMs = doneEv?.latencyMs ?? bridgeRes?.latencyMs ?? Date.now() - started;

          if (cacheEnabled && finalContent.trim()) {
            setCachedResponse(cacheKey, {
              modelId: model.id,
              content: finalContent,
              inputTokens,
              outputTokens,
              originalCostUsd: costUsd,
              mode: 'live',
            });
          }

          return {
            content: finalContent,
            inputTokens,
            outputTokens,
            costUsd,
            latencyMs,
            mode: 'live',
            sessionId: doneEv?.sessionId || bridgeRes?.sessionId,
          };
        }

        // If stream failed before producing any tokens, try non-streaming fallback once
        if (!accumulated && streamErrMsg) {
          const fallbackRes = await desktopBridge.aiChat({
            providerId: provider.id,
            apiKey: provider.apiKey.trim(),
            baseUrl: provider.baseUrl,
            model: model.apiModelId,
            messages,
            systemPrompt,
            temperature,
            claudeSessionId: params.claudeSessionId,
            cwd: params.cwd,
          });
          if (fallbackRes.ok && fallbackRes.content !== undefined) {
            onDelta?.(fallbackRes.content);
            const inputTokens = fallbackRes.inputTokens || estimateTokens(promptText);
            const outputTokens = fallbackRes.outputTokens || estimateTokens(fallbackRes.content);
            const costUsd = calculateCostUsd(model, inputTokens, outputTokens);
            if (cacheEnabled && fallbackRes.content.trim()) {
              setCachedResponse(cacheKey, {
                modelId: model.id,
                content: fallbackRes.content,
                inputTokens,
                outputTokens,
                originalCostUsd: costUsd,
                mode: 'live',
              });
            }
            return {
              content: fallbackRes.content,
              inputTokens,
              outputTokens,
              costUsd,
              latencyMs: fallbackRes.latencyMs,
              mode: 'live',
              sessionId: fallbackRes.sessionId,
            };
          }

          const errorMessage = streamErrMsg || fallbackRes.error || 'Erro desconhecido no stream';
          const fallbackContent = `⚠️ **Falha na API (${provider.name})**: ${errorMessage}\n\nVerifique sua chave/URL ou conexão em **IAs & Modelos**.`;
          onDelta?.(fallbackContent);
          return {
            content: fallbackContent,
            inputTokens: estimateTokens(promptText),
            outputTokens: estimateTokens(fallbackContent),
            costUsd: 0,
            latencyMs: errEv?.latencyMs ?? bridgeRes?.latencyMs ?? Date.now() - started,
            mode: 'live',
            error: errorMessage,
          };
        }

        // Partial content received before error
        const errMessage = streamErrMsg || 'Stream interrompido';
        const suffix = `\n\n⚠️ _Stream interrompido (${errMessage})_`;
        onDelta?.(suffix);
        const partialContent = `${accumulated}${suffix}`;
        return {
          content: partialContent,
          inputTokens: estimateTokens(promptText),
          outputTokens: estimateTokens(partialContent),
          costUsd: 0,
          latencyMs: Date.now() - started,
          mode: 'live',
          error: errMessage,
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const fallbackContent = `⚠️ **Falha no streaming (${provider.name})**: ${message}`;
        onDelta?.(fallbackContent);
        return {
          content: fallbackContent,
          inputTokens: estimateTokens(promptText),
          outputTokens: estimateTokens(fallbackContent),
          costUsd: 0,
          latencyMs: Date.now() - started,
          mode: 'live',
          error: message,
        };
      }
    }

    // Graceful fallback when aiChatStream is unavailable
    const nonStream = await runAICompletion(params);
    onDelta?.(nonStream.content);
    return nonStream;
  }

  // Smooth Demo Mode streaming (~18ms ticks)
  const started = Date.now();
  const content = buildDemoReply(params);
  const chunks = splitIntoStreamChunks(content);
  const tickMs = params.demoTickMs ?? 18;

  for (const chunk of chunks) {
    if (tickMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, tickMs));
    }
    onDelta?.(chunk);
  }

  const latencyMs = Math.max(tickMs * chunks.length, Date.now() - started);
  const inputTokens = estimateTokens(promptText);
  const outputTokens = estimateTokens(content);
  const costUsd = calculateCostUsd(model, inputTokens, outputTokens);

  if (cacheEnabled && content.trim()) {
    setCachedResponse(cacheKey, {
      modelId: model.id,
      content,
      inputTokens,
      outputTokens,
      originalCostUsd: costUsd,
      mode: 'demo',
    });
  }

  return {
    content,
    inputTokens,
    outputTokens,
    costUsd,
    latencyMs,
    mode: 'demo',
  };
}

/**
 * Executes 2–3 models truly in parallel (`Promise.all`) for side-by-side
 * Arena comparison of quality, latency, and cost.
 */
export async function runArenaComparison(
  params: ArenaComparisonParams
): Promise<ArenaComparisonItem[]> {
  const {
    prompt,
    models,
    providers,
    systemPrompt,
    temperature = 0.4,
    cacheEnabled = false,
    messages,
    onModelDelta,
  } = params;

  const targetModels = models.slice(0, 3);
  const conversationMessages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }> =
    messages && messages.length > 0 ? messages : [{ role: 'user', content: prompt }];

  const tasks = targetModels.map(async (model): Promise<ArenaComparisonItem> => {
    const provider =
      providers.find((p) => p.id === model.providerId) || providers[0];

    try {
      const res = await runAICompletionStream(
        {
          model,
          provider,
          messages: conversationMessages,
          systemPrompt,
          temperature,
          cacheEnabled,
        },
        (delta) => onModelDelta?.(model.id, delta)
      );

      return {
        modelId: model.id,
        providerId: model.providerId,
        content: res.content,
        inputTokens: res.inputTokens,
        outputTokens: res.outputTokens,
        costUsd: res.costUsd,
        latencyMs: res.latencyMs,
        mode: res.mode,
        cached: res.cached,
        error: res.error,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        modelId: model.id,
        providerId: model.providerId,
        content: `⚠️ Erro ao executar ${model.name}: ${message}`,
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        latencyMs: 0,
        mode: 'demo',
        error: message,
      };
    }
  });

  return Promise.all(tasks);
}
