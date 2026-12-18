import type { AIProviderId, IDEFile } from '../types/ide';

export type BridgeProviderId =
  | AIProviderId
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'ollama'
  | 'claude-code'
  | 'codex-cli'
  | 'gemini-cli'
  | 'deepseek'
  | 'groq'
  | 'openrouter'
  | 'xai'
  | 'custom';

export interface AIChatProxyRequest {
  providerId: BridgeProviderId;
  apiKey: string;
  baseUrl?: string;
  model: string;
  messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
  systemPrompt?: string;
  temperature?: number;
  claudeSessionId?: string;
  cwd?: string;
}

export interface AIChatStreamRequest extends AIChatProxyRequest {
  requestId?: string;
}

export interface AIStreamEvent {
  requestId?: string;
  type: 'chunk' | 'done' | 'error';
  delta?: string;
  content?: string;
  inputTokens?: number;
  outputTokens?: number;
  latencyMs?: number;
  sessionId?: string;
  error?: string;
}

export interface AIChatProxyResponse {
  ok: boolean;
  content?: string;
  inputTokens?: number;
  outputTokens?: number;
  latencyMs: number;
  sessionId?: string;
  error?: string;
}

export interface AITestProviderRequest {
  providerId: BridgeProviderId;
  apiKey: string;
  baseUrl?: string;
}

export interface AITestProviderResponse {
  ok: boolean;
  latencyMs: number;
  message: string;
}

export interface HttpToolRequest {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}

export interface HttpToolResponse {
  ok: boolean;
  status: number;
  statusText: string;
  body: string;
  latencyMs: number;
  error?: string;
}

export interface ShellToolRequest {
  command: string;
  cwd?: string;
  timeoutMs?: number;
}

export interface ShellToolResponse {
  ok: boolean;
  stdout: string;
  stderr: string;
  exitCode: number;
  latencyMs: number;
  error?: string;
}

export interface ReadFileToolRequest {
  filePath: string;
}

export interface ReadFileToolResponse {
  ok: boolean;
  content: string;
  bytes: number;
  error?: string;
}

export interface ClaudeSessionInfo {
  sessionId: string;
  project: string;
  summary: string;
  updatedAt: string;
  filePath: string;
}

export interface ClaudeCodeStatus {
  available: boolean;
  binaryPath?: string;
  version?: string;
  loggedIn?: boolean;
  subscriptionType?: string;
  sessions: ClaudeSessionInfo[];
}

export interface ClaudeSendToSessionRequest {
  prompt: string;
  sessionId?: string;
  sessionName?: string;
  cwd?: string;
  background?: boolean;
  brainMarkdown?: string;
}

export interface ClaudeSendToSessionResponse {
  ok: boolean;
  sessionId?: string;
  output?: string;
  command?: string;
  error?: string;
}

export interface SyncBrainClaudeMdRequest {
  markdown: string;
  cwd?: string;
}

export interface SyncBrainClaudeMdResponse {
  ok: boolean;
  filePath?: string;
  error?: string;
}

export interface BridgeDetectionReport {
  claude: {
    available: boolean;
    binaryPath?: string;
    version?: string;
    sessionsCount?: number;
  };
  codex: {
    available: boolean;
    binaryPath?: string;
    version?: string;
  };
  geminiCli: {
    available: boolean;
    binaryPath?: string;
    version?: string;
  };
  ollama: {
    available: boolean;
    models: string[];
  };
}

export interface SyncBrainAllRequest {
  markdown: string;
  cwd?: string;
}

export interface SyncBrainAllFileResult {
  name: string;
  filePath: string;
  ok: boolean;
  error?: string;
}

export interface SyncBrainAllResponse {
  ok: boolean;
  files: SyncBrainAllFileResult[];
  error?: string;
}

export interface VaultDiskNote {
  id: string;
  title: string;
  folder: string;
  path: string;
  content: string;
  diskPath: string;
  updatedAt: string;
}

export interface OpenVaultFolderResponse {
  canceled: boolean;
  folderPath: string | null;
  notes: VaultDiskNote[];
}

export interface SaveVaultNoteRequest {
  folderPath?: string | null;
  relativePath: string;
  content: string;
}

export interface SaveVaultNoteResponse {
  ok: boolean;
  diskPath?: string;
  relativePath?: string;
  error?: string;
}

interface SynapseElectronAPI {
  isElectron: boolean;
  platform: string;
  window: {
    minimize: () => Promise<void>;
    maximize: () => Promise<boolean>;
    close: () => Promise<void>;
    isMaximized: () => Promise<boolean>;
  };
  storage: {
    load: () => Promise<Record<string, unknown> | null>;
    save: (payload: Record<string, unknown>) => Promise<{ ok: boolean; error?: string }>;
  };
  fs: {
    openFolder: () => Promise<{
      canceled: boolean;
      folderPath: string | null;
      files: IDEFile[];
    }>;
    saveFile: (args: {
      diskPath: string;
      content: string;
    }) => Promise<{ ok: boolean; error?: string }>;
  };
  ai: {
    chat: (req: AIChatProxyRequest) => Promise<AIChatProxyResponse>;
    chatStream: (
      req: AIChatStreamRequest & { requestId: string }
    ) => Promise<AIChatProxyResponse>;
    onStreamEvent: (callback: (event: AIStreamEvent) => void) => () => void;
    testProvider: (req: AITestProviderRequest) => Promise<AITestProviderResponse>;
    syncBrainAll: (req: SyncBrainAllRequest) => Promise<SyncBrainAllResponse>;
  };
  bridges: {
    detectAll: () => Promise<BridgeDetectionReport>;
  };
  tools: {
    http: (req: HttpToolRequest) => Promise<HttpToolResponse>;
    shell: (req: ShellToolRequest) => Promise<ShellToolResponse>;
    readFile: (req: ReadFileToolRequest) => Promise<ReadFileToolResponse>;
  };
  claude: {
    status: () => Promise<ClaudeCodeStatus>;
    sendToSession: (req: ClaudeSendToSessionRequest) => Promise<ClaudeSendToSessionResponse>;
    syncBrainMd: (req: SyncBrainClaudeMdRequest) => Promise<SyncBrainClaudeMdResponse>;
  };
  vault: {
    openFolder: () => Promise<OpenVaultFolderResponse>;
    saveNote: (req: SaveVaultNoteRequest) => Promise<SaveVaultNoteResponse>;
  };
}

declare global {
  interface Window {
    synapseAPI?: SynapseElectronAPI;
  }
}

const LOCAL_STORAGE_KEY = 'synapse_ai_ide_state_v1';
const MAX_WEB_HTTP_BODY_CHARS = 64 * 1024;

const LOCAL_CLI_PROVIDERS = new Set<BridgeProviderId>(['claude-code', 'codex-cli', 'gemini-cli']);

const hasElectron = (): boolean =>
  typeof window !== 'undefined' && Boolean(window.synapseAPI?.isElectron);

function makeStreamRequestId(): string {
  return `stream-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

async function consumeWebLineStream(
  body: ReadableStream<Uint8Array> | null,
  onLine: (line: string) => void
): Promise<void> {
  if (!body) return;
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (const line of lines) {
        onLine(line);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const line of buffer.split(/\r?\n/)) {
        if (line.trim()) onLine(line);
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore
    }
  }
}

export const desktopBridge = {
  get isElectron(): boolean {
    return hasElectron();
  },

  async minimizeWindow(): Promise<void> {
    if (hasElectron()) await window.synapseAPI!.window.minimize();
  },

  async toggleMaximizeWindow(): Promise<boolean> {
    if (hasElectron()) return window.synapseAPI!.window.maximize();
    return false;
  },

  async closeWindow(): Promise<void> {
    if (hasElectron()) await window.synapseAPI!.window.close();
  },

  async isMaximized(): Promise<boolean> {
    if (hasElectron()) return window.synapseAPI!.window.isMaximized();
    return false;
  },

  async loadState(): Promise<Record<string, unknown> | null> {
    if (hasElectron()) {
      return window.synapseAPI!.storage.load();
    }
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  },

  async saveState(payload: Record<string, unknown>): Promise<void> {
    if (hasElectron()) {
      await window.synapseAPI!.storage.save(payload);
      return;
    }
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors in web fallback
    }
  },

  async openFolder(): Promise<{
    canceled: boolean;
    folderPath: string | null;
    files: IDEFile[];
  }> {
    if (hasElectron()) {
      return window.synapseAPI!.fs.openFolder();
    }
    return { canceled: true, folderPath: null, files: [] };
  },

  async saveFile(diskPath: string, content: string): Promise<{ ok: boolean; error?: string }> {
    if (hasElectron()) {
      return window.synapseAPI!.fs.saveFile({ diskPath, content });
    }
    return { ok: true };
  },

  async aiChat(req: AIChatProxyRequest): Promise<AIChatProxyResponse> {
    if (hasElectron()) {
      return window.synapseAPI!.ai.chat(req);
    }

    const started = Date.now();
    try {
      if (req.providerId === 'ollama') {
        const url = `${(req.baseUrl || 'http://localhost:11434').replace(/\/$/, '')}/api/chat`;
        const payloadMessages = req.systemPrompt
          ? [{ role: 'system', content: req.systemPrompt }, ...req.messages]
          : req.messages;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: req.model,
            messages: payloadMessages,
            stream: false,
            options: { temperature: req.temperature ?? 0.4 },
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          return {
            ok: false,
            latencyMs: Date.now() - started,
            error: data?.error || `Ollama HTTP ${res.status}`,
          };
        }
        return {
          ok: true,
          content: data?.message?.content || '',
          inputTokens: data?.prompt_eval_count || 0,
          outputTokens: data?.eval_count || 0,
          latencyMs: Date.now() - started,
        };
      }

      if (req.providerId === 'gemini') {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          req.model
        )}:generateContent?key=${encodeURIComponent(req.apiKey)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: req.messages.map((m) => ({
              role: m.role === 'assistant' ? 'model' : 'user',
              parts: [{ text: m.content }],
            })),
            generationConfig: { temperature: req.temperature ?? 0.4 },
            ...(req.systemPrompt
              ? { systemInstruction: { parts: [{ text: req.systemPrompt }] } }
              : {}),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          return {
            ok: false,
            latencyMs: Date.now() - started,
            error: data?.error?.message || `Gemini HTTP ${res.status}`,
          };
        }
        const text =
          data?.candidates?.[0]?.content?.parts
            ?.map((p: { text?: string }) => p.text || '')
            .join('') || '';
        return {
          ok: true,
          content: text,
          inputTokens: data?.usageMetadata?.promptTokenCount || 0,
          outputTokens: data?.usageMetadata?.candidatesTokenCount || 0,
          latencyMs: Date.now() - started,
        };
      }

      if (LOCAL_CLI_PROVIDERS.has(req.providerId)) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          error:
            'Provedores CLI locais (Claude Code, Codex CLI e Gemini CLI) exigem o Desktop App Electron. Execute "npm run dev" ou abra via Launch-Synapse-IDE.bat.',
        };
      }

      return {
        ok: false,
        latencyMs: Date.now() - started,
        error:
          'Este provedor exige o Desktop App Electron para chamadas diretas sem CORS. Execute "npm run dev" ou abra via Launch-Synapse-IDE.bat.',
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  },

  async aiChatStream(
    req: AIChatStreamRequest,
    onEvent?: (event: AIStreamEvent) => void
  ): Promise<AIChatProxyResponse> {
    const requestId = req.requestId || makeStreamRequestId();
    const started = Date.now();

    if (hasElectron() && window.synapseAPI?.ai?.chatStream && window.synapseAPI?.ai?.onStreamEvent) {
      let sawTerminalEvent = false;
      const unsubscribe = window.synapseAPI.ai.onStreamEvent((ev) => {
        if (ev.requestId && ev.requestId !== requestId) return;
        if (ev.type === 'done' || ev.type === 'error') {
          sawTerminalEvent = true;
        }
        onEvent?.(ev);
      });

      try {
        const finalRes = await window.synapseAPI.ai.chatStream({
          ...req,
          requestId,
        });
        if (!sawTerminalEvent) {
          if (finalRes.ok) {
            onEvent?.({
              requestId,
              type: 'done',
              content: finalRes.content || '',
              inputTokens: finalRes.inputTokens,
              outputTokens: finalRes.outputTokens,
              latencyMs: finalRes.latencyMs,
              sessionId: finalRes.sessionId,
            });
          } else {
            onEvent?.({
              requestId,
              type: 'error',
              error: finalRes.error || 'Erro desconhecido no streaming.',
              latencyMs: finalRes.latencyMs,
            });
          }
        }
        return finalRes;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const latencyMs = Date.now() - started;
        if (!sawTerminalEvent) {
          onEvent?.({ requestId, type: 'error', error: msg, latencyMs });
        }
        return { ok: false, latencyMs, error: msg };
      } finally {
        unsubscribe();
      }
    }

    // Web-mode fallbacks: real browser streaming for Gemini and Ollama
    let fullContent = '';
    let inputTokens = 0;
    let outputTokens = 0;

    const emitChunk = (delta: string) => {
      if (!delta) return;
      fullContent += delta;
      onEvent?.({ requestId, type: 'chunk', delta });
    };

    try {
      if (req.providerId === 'gemini') {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          req.model
        )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(req.apiKey)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: req.messages.map((m) => ({
              role: m.role === 'assistant' ? 'model' : 'user',
              parts: [{ text: m.content }],
            })),
            generationConfig: { temperature: req.temperature ?? 0.4 },
            ...(req.systemPrompt
              ? { systemInstruction: { parts: [{ text: req.systemPrompt }] } }
              : {}),
          }),
        });

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          let message = `Gemini HTTP ${res.status}`;
          try {
            const parsed = JSON.parse(errText) as { error?: { message?: string } };
            if (parsed?.error?.message) message = parsed.error.message;
          } catch {
            // Keep default HTTP message
          }
          const latencyMs = Date.now() - started;
          onEvent?.({ requestId, type: 'error', error: message, latencyMs });
          return { ok: false, latencyMs, error: message };
        }

        await consumeWebLineStream(res.body, (rawLine) => {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) return;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') return;
          try {
            const parsed = JSON.parse(payload) as {
              candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
              usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
            };
            const parts = parsed?.candidates?.[0]?.content?.parts;
            if (Array.isArray(parts)) {
              const delta = parts.map((p) => p?.text || '').join('');
              if (delta) emitChunk(delta);
            }
            if (parsed?.usageMetadata) {
              if (typeof parsed.usageMetadata.promptTokenCount === 'number') {
                inputTokens = parsed.usageMetadata.promptTokenCount;
              }
              if (typeof parsed.usageMetadata.candidatesTokenCount === 'number') {
                outputTokens = parsed.usageMetadata.candidatesTokenCount;
              }
            }
          } catch {
            // Ignore malformed SSE chunk
          }
        });

        const latencyMs = Date.now() - started;
        onEvent?.({
          requestId,
          type: 'done',
          content: fullContent,
          inputTokens,
          outputTokens,
          latencyMs,
        });
        return {
          ok: true,
          content: fullContent,
          inputTokens,
          outputTokens,
          latencyMs,
        };
      }

      if (req.providerId === 'ollama') {
        const url = `${(req.baseUrl || 'http://localhost:11434').replace(/\/$/, '')}/api/chat`;
        const payloadMessages = req.systemPrompt
          ? [{ role: 'system', content: req.systemPrompt }, ...req.messages]
          : req.messages;

        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: req.model,
            messages: payloadMessages,
            stream: true,
            options: { temperature: req.temperature ?? 0.4 },
          }),
        });

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          let message = `Ollama HTTP ${res.status}`;
          try {
            const parsed = JSON.parse(errText) as { error?: string };
            if (parsed?.error) message = parsed.error;
          } catch {
            // Keep default HTTP message
          }
          const latencyMs = Date.now() - started;
          onEvent?.({ requestId, type: 'error', error: message, latencyMs });
          return { ok: false, latencyMs, error: message };
        }

        let streamErr: string | null = null;
        await consumeWebLineStream(res.body, (rawLine) => {
          const line = rawLine.trim();
          if (!line) return;
          try {
            const parsed = JSON.parse(line) as {
              error?: string;
              done?: boolean;
              message?: { content?: string };
              prompt_eval_count?: number;
              eval_count?: number;
            };
            if (parsed.error) {
              streamErr = parsed.error;
              return;
            }
            if (parsed?.message?.content) {
              emitChunk(parsed.message.content);
            }
            if (parsed.done) {
              if (typeof parsed.prompt_eval_count === 'number') {
                inputTokens = parsed.prompt_eval_count;
              }
              if (typeof parsed.eval_count === 'number') {
                outputTokens = parsed.eval_count;
              }
            }
          } catch {
            // Ignore malformed NDJSON chunk
          }
        });

        const latencyMs = Date.now() - started;
        if (streamErr) {
          onEvent?.({ requestId, type: 'error', error: streamErr, latencyMs });
          return { ok: false, content: fullContent || undefined, latencyMs, error: streamErr };
        }

        onEvent?.({
          requestId,
          type: 'done',
          content: fullContent,
          inputTokens,
          outputTokens,
          latencyMs,
        });
        return {
          ok: true,
          content: fullContent,
          inputTokens,
          outputTokens,
          latencyMs,
        };
      }

      const latencyMs = Date.now() - started;
      const error = LOCAL_CLI_PROVIDERS.has(req.providerId)
        ? 'Streaming via CLI local (Claude Code, Codex CLI ou Gemini CLI) requer o Desktop App Electron. Execute "npm run dev".'
        : 'Streaming direto sem CORS para este provedor exige o Desktop App Electron. Execute "npm run dev".';
      onEvent?.({ requestId, type: 'error', error, latencyMs });
      return { ok: false, latencyMs, error };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const latencyMs = Date.now() - started;
      onEvent?.({ requestId, type: 'error', error: msg, latencyMs });
      return { ok: false, content: fullContent || undefined, latencyMs, error: msg };
    }
  },

  async testProvider(req: AITestProviderRequest): Promise<AITestProviderResponse> {
    if (hasElectron()) {
      return window.synapseAPI!.ai.testProvider(req);
    }

    const started = Date.now();
    try {
      if (LOCAL_CLI_PROVIDERS.has(req.providerId)) {
        return {
          ok: false,
          latencyMs: 0,
          message:
            'Provedores CLI locais (Claude Code, Codex CLI e Gemini CLI) requerem o Desktop App Electron.',
        };
      }

      if (req.providerId === 'ollama') {
        const url = `${(req.baseUrl || 'http://localhost:11434').replace(/\/$/, '')}/api/tags`;
        const res = await fetch(url);
        if (!res.ok) {
          return {
            ok: false,
            latencyMs: Date.now() - started,
            message: `Ollama HTTP ${res.status}`,
          };
        }
        const data = await res.json();
        const count = Array.isArray(data?.models) ? data.models.length : 0;
        return {
          ok: true,
          latencyMs: Date.now() - started,
          message: `Ollama local ativo (${count} modelo(s)).`,
        };
      }

      if (req.providerId === 'gemini') {
        if (!req.apiKey) return { ok: false, latencyMs: 0, message: 'API Key não informada.' };
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
            req.apiKey
          )}`
        );
        return {
          ok: res.ok,
          latencyMs: Date.now() - started,
          message: res.ok ? 'Conexão Gemini verificada.' : `Erro HTTP ${res.status}`,
        };
      }

      if (req.providerId !== 'custom' && !req.apiKey) {
        return { ok: false, latencyMs: 0, message: 'API Key não informada.' };
      }

      return {
        ok: false,
        latencyMs: 0,
        message: 'Teste direto deste provedor requer o Desktop App Electron (sem CORS).',
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        message: err instanceof Error ? err.message : String(err),
      };
    }
  },

  async detectAllBridges(): Promise<BridgeDetectionReport> {
    if (hasElectron() && window.synapseAPI?.bridges?.detectAll) {
      return window.synapseAPI.bridges.detectAll();
    }

    // Best-effort Ollama detection in web mode; local CLIs require Electron
    let ollama: BridgeDetectionReport['ollama'] = { available: false, models: [] };
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      try {
        const res = await fetch('http://localhost:11434/api/tags', { signal: controller.signal });
        if (res.ok) {
          const data = (await res.json()) as { models?: Array<{ name?: string; model?: string }> };
          const models = Array.isArray(data?.models)
            ? data.models.map((m) => String(m?.name || m?.model || '')).filter(Boolean)
            : [];
          ollama = { available: true, models };
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // Ollama not reachable from browser
    }

    return {
      claude: { available: false, sessionsCount: 0 },
      codex: { available: false },
      geminiCli: { available: false },
      ollama,
    };
  },

  async syncBrainAll(req: SyncBrainAllRequest): Promise<SyncBrainAllResponse> {
    if (hasElectron() && window.synapseAPI?.ai?.syncBrainAll) {
      return window.synapseAPI.ai.syncBrainAll(req);
    }
    return {
      ok: false,
      files: [],
      error:
        'Sincronizar o Cérebro em CLAUDE.md, AGENTS.md e GEMINI.md requer o Desktop App Electron.',
    };
  },

  async openVaultFolder(): Promise<OpenVaultFolderResponse> {
    if (hasElectron() && window.synapseAPI?.vault?.openFolder) {
      return window.synapseAPI.vault.openFolder();
    }
    return {
      canceled: true,
      folderPath: null,
      notes: [],
    };
  },

  async saveVaultNote(req: SaveVaultNoteRequest): Promise<SaveVaultNoteResponse> {
    if (hasElectron() && window.synapseAPI?.vault?.saveNote) {
      return window.synapseAPI.vault.saveNote(req);
    }
    return {
      ok: false,
      error:
        'Salvar notas .md diretamente no Vault em disco requer o Desktop App Electron (suas edições continuam salvas no navegador).',
    };
  },

  async runHttpTool(req: HttpToolRequest): Promise<HttpToolResponse> {
    if (hasElectron() && window.synapseAPI?.tools?.http) {
      return window.synapseAPI.tools.http(req);
    }

    const started = Date.now();
    if (!req?.url || !/^https?:\/\//i.test(req.url.trim())) {
      return {
        ok: false,
        status: 0,
        statusText: '',
        body: '',
        latencyMs: Date.now() - started,
        error: 'URL inválida. Utilize http:// ou https://.',
      };
    }

    const timeoutMs = Math.min(Math.max(Number(req.timeoutMs) || 15000, 1000), 60000);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const method = (req.method || 'GET').toUpperCase();
      const headers: Record<string, string> = { ...(req.headers || {}) };
      const canHaveBody = !['GET', 'HEAD'].includes(method);
      const hasBody = canHaveBody && req.body !== undefined && req.body !== '';

      if (hasBody) {
        const hasContentType = Object.keys(headers).some(
          (k) => k.toLowerCase() === 'content-type'
        );
        if (!hasContentType && (req.body!.trim().startsWith('{') || req.body!.trim().startsWith('['))) {
          headers['Content-Type'] = 'application/json';
        }
      }

      const res = await fetch(req.url.trim(), {
        method,
        headers,
        ...(hasBody ? { body: req.body } : {}),
        signal: controller.signal,
      });

      const rawText = await res.text();
      const body =
        rawText.length > MAX_WEB_HTTP_BODY_CHARS
          ? `${rawText.slice(0, MAX_WEB_HTTP_BODY_CHARS)}\n... [truncado]`
          : rawText;

      return {
        ok: res.ok,
        status: res.status,
        statusText: res.statusText || '',
        body,
        latencyMs: Date.now() - started,
        ...(res.ok ? {} : { error: `HTTP ${res.status} ${res.statusText || ''}`.trim() }),
      };
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return {
        ok: false,
        status: 0,
        statusText: '',
        body: '',
        latencyMs: Date.now() - started,
        error: isAbort
          ? `Requisição HTTP excedeu o tempo limite (${Math.round(timeoutMs / 1000)}s).`
          : err instanceof Error
          ? err.message
          : String(err),
      };
    } finally {
      clearTimeout(timer);
    }
  },

  async runShellTool(req: ShellToolRequest): Promise<ShellToolResponse> {
    if (hasElectron() && window.synapseAPI?.tools?.shell) {
      return window.synapseAPI.tools.shell(req);
    }
    return {
      ok: false,
      stdout: '',
      stderr: '',
      exitCode: -1,
      latencyMs: 0,
      error:
        'Execução de comandos Shell locais requer o Desktop App Electron. Execute "npm run dev" para habilitar ferramentas de terminal.',
    };
  },

  async readFileTool(req: ReadFileToolRequest): Promise<ReadFileToolResponse> {
    if (hasElectron() && window.synapseAPI?.tools?.readFile) {
      return window.synapseAPI.tools.readFile(req);
    }
    return {
      ok: false,
      content: '',
      bytes: 0,
      error:
        'Leitura direta de arquivos do disco requer o Desktop App Electron. Execute "npm run dev" para acessar o sistema de arquivos.',
    };
  },

  async getClaudeStatus(): Promise<ClaudeCodeStatus> {
    if (hasElectron() && window.synapseAPI?.claude?.status) {
      return window.synapseAPI.claude.status();
    }
    return {
      available: false,
      sessions: [],
    };
  },

  async sendToClaudeSession(req: ClaudeSendToSessionRequest): Promise<ClaudeSendToSessionResponse> {
    if (hasElectron() && window.synapseAPI?.claude?.sendToSession) {
      return window.synapseAPI.claude.sendToSession(req);
    }
    return {
      ok: false,
      error:
        'A ponte com sessões do Claude Code CLI requer o Desktop App Electron. Execute "npm run dev".',
    };
  },

  async syncBrainToClaudeMd(req: SyncBrainClaudeMdRequest): Promise<SyncBrainClaudeMdResponse> {
    if (hasElectron() && window.synapseAPI?.claude?.syncBrainMd) {
      return window.synapseAPI.claude.syncBrainMd(req);
    }
    return {
      ok: false,
      error:
        'Sincronizar o Cérebro com o arquivo CLAUDE.md no disco requer o Desktop App Electron.',
    };
  },
};
