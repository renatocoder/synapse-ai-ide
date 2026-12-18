import { create } from 'zustand';
import {
  applyEdgeChanges,
  applyNodeChanges,
  type EdgeChange,
  type NodeChange,
  type Connection,
  addEdge,
} from '@xyflow/react';
import type {
  ActiveView,
  AIModel,
  AIProviderId,
  ArenaComparisonItem,
  BrainCategory,
  BrainConfig,
  BrainMemoryItem,
  BridgeDetectionReport,
  ChatMessage,
  ClaudeCodeStatus,
  IDEFile,
  ProviderConfig,
  UsageRecord,
  WorkflowDefinition,
  WorkflowNode,
  WorkflowNodeData,
  WorkflowNodeKind,
  WorkflowRunStep,
} from '../types/ide';
import {
  buildSeedUsage,
  DEFAULT_BRAIN_CONFIG,
  SEED_BRAIN_MEMORIES,
  SEED_CHAT_MESSAGES,
  SEED_FILES,
  SEED_MODELS,
  SEED_PROVIDERS,
  SEED_WORKFLOWS,
} from '../data/seedData';
import {
  calculateCostUsd,
  runAICompletionStream,
  runArenaComparison,
} from '../services/aiClient';
import {
  autoRouteModel,
  extractLearningsFromTurn,
  formatBrainForClaudeMd,
  retrieveBrainContext,
  trimConversationHistory,
} from '../services/brainEngine';
import {
  desktopBridge,
  type ClaudeSendToSessionResponse,
  type SyncBrainAllResponse,
  type SyncBrainClaudeMdResponse,
} from '../services/desktopBridge';
import { formatVaultSummaryForAgents } from '../services/vaultEngine';
import { toast } from './useToastStore';
import { useVaultStore } from './useVaultStore';
import {
  clearResponseCache as clearLocalResponseCache,
  exportEntries,
  getResponseCacheSize,
  importEntries,
  type ResponseCacheEntry,
} from '../services/responseCache';
import { executeWorkflowGraph } from '../services/workflowRunner';

interface PersistedSlice {
  providers: ProviderConfig[];
  models: AIModel[];
  workflows: WorkflowDefinition[];
  usageRecords: UsageRecord[];
  files: IDEFile[];
  selectedModelId: string;
  activeWorkflowId: string;
  monthlyBudgetUsd: number;
  chatMessages: ChatMessage[];
  brainMemories: BrainMemoryItem[];
  brainConfig: BrainConfig;
  responseCacheEntries: ResponseCacheEntry[];
  arenaModelIds: string[];
  selectedClaudeSessionId: string;
}

export interface AddBrainMemoryInput {
  category: BrainCategory;
  title: string;
  content: string;
  tags: string[];
  pinned: boolean;
}

export interface SendToClaudeSessionParams {
  prompt: string;
  sessionId?: string;
  sessionName?: string;
  background?: boolean;
  includeBrain?: boolean;
}

export interface IDEState {
  // Layout & navigation
  activeView: ActiveView;
  sidebarOpen: boolean;
  dockedChatOpen: boolean;
  commandPaletteOpen: boolean;
  workspaceName: string;
  hydrated: boolean;

  // Providers & Models
  providers: ProviderConfig[];
  models: AIModel[];
  selectedModelId: string;

  // Brain ("Cérebro") & Response Cache
  brainMemories: BrainMemoryItem[];
  brainConfig: BrainConfig;
  cacheEntryCount: number;

  // Claude Code & Universal Bridges
  claudeStatus: ClaudeCodeStatus;
  bridgeReport: BridgeDetectionReport | null;
  selectedClaudeSessionId: string;
  claudeModalOpen: boolean;
  claudeHandoffDraft: string;

  // Arena Multi-AI
  arenaMode: boolean;
  arenaModelIds: string[];

  // Workflows
  workflows: WorkflowDefinition[];
  activeWorkflowId: string;
  selectedNodeId: string | null;
  runningWorkflowId: string | null;
  workflowRunSteps: WorkflowRunStep[];
  lastWorkflowOutput: string;

  // Central Chatbar
  chatMessages: ChatMessage[];
  chatLoading: boolean;
  attachedFileIds: string[];

  // Usage & Analytics
  usageRecords: UsageRecord[];
  monthlyBudgetUsd: number;

  // Files & Editor
  files: IDEFile[];
  openTabIds: string[];
  activeFileId: string;

  // Actions — Layout
  hydrate: () => Promise<void>;
  setActiveView: (view: ActiveView) => void;
  toggleSidebar: () => void;
  setDockedChatOpen: (open: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;

  // Actions — Providers & Models
  selectModel: (modelId: string) => void;
  toggleModelEnabled: (modelId: string) => void;
  updateProvider: (
    providerId: AIProviderId,
    patch: Partial<Pick<ProviderConfig, 'apiKey' | 'baseUrl' | 'enabled'>>
  ) => void;
  testProvider: (providerId: AIProviderId) => Promise<void>;

  // Actions — Brain & Cache
  addBrainMemory: (input: AddBrainMemoryInput) => string;
  updateBrainMemory: (
    id: string,
    patch: Partial<Pick<BrainMemoryItem, 'category' | 'title' | 'content' | 'tags' | 'pinned'>>
  ) => void;
  deleteBrainMemory: (id: string) => void;
  togglePinBrainMemory: (id: string) => void;
  updateBrainConfig: (patch: Partial<BrainConfig>) => void;
  clearResponseCache: () => void;

  // Actions — Claude Code & Universal Bridges
  refreshClaudeStatus: () => Promise<ClaudeCodeStatus>;
  detectAllBridges: () => Promise<BridgeDetectionReport>;
  setSelectedClaudeSessionId: (sessionId: string) => void;
  setClaudeModalOpen: (open: boolean, prefillPrompt?: string) => void;
  sendToClaudeCodeSession: (
    params: SendToClaudeSessionParams
  ) => Promise<ClaudeSendToSessionResponse>;
  syncBrainToClaudeMd: () => Promise<SyncBrainClaudeMdResponse>;
  syncBrainAllAIs: () => Promise<SyncBrainAllResponse>;

  // Actions — Arena Multi-AI
  toggleArenaMode: () => void;
  toggleArenaModel: (modelId: string) => void;

  // Actions — Chat
  toggleAttachFile: (fileId: string) => void;
  clearChat: () => void;
  sendChatMessage: (text: string) => Promise<void>;

  // Actions — Workflows
  selectWorkflow: (workflowId: string) => void;
  setSelectedNodeId: (nodeId: string | null) => void;
  addWorkflow: (name: string, description?: string) => string;
  onWorkflowNodesChange: (changes: NodeChange<WorkflowNode>[]) => void;
  onWorkflowEdgesChange: (changes: EdgeChange[]) => void;
  onWorkflowConnect: (connection: Connection) => void;
  updateNodeData: (nodeId: string, patch: Partial<WorkflowNodeData>) => void;
  addNodeToActiveWorkflow: (kind: WorkflowNodeKind) => void;
  deleteNode: (nodeId: string) => void;
  runWorkflow: (workflowId: string, inputPrompt?: string) => Promise<void>;

  // Actions — Usage
  clearSeedUsage: () => void;
  setMonthlyBudget: (usd: number) => void;

  // Actions — Files
  openFile: (fileId: string) => void;
  closeTab: (fileId: string) => void;
  updateFileContent: (fileId: string, content: string) => void;
  saveFile: (fileId: string) => Promise<void>;
  createFile: (name: string) => void;
  openLocalFolder: () => Promise<void>;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

function mergeProviders(saved: ProviderConfig[] | undefined): ProviderConfig[] {
  if (!Array.isArray(saved) || saved.length === 0) return SEED_PROVIDERS;
  const savedIds = new Set(saved.map((p) => p.id));
  const missing = SEED_PROVIDERS.filter((seed) => !savedIds.has(seed.id));
  return [...missing, ...saved];
}

function mergeModels(saved: AIModel[] | undefined): AIModel[] {
  if (!Array.isArray(saved) || saved.length === 0) return SEED_MODELS;
  const savedIds = new Set(saved.map((m) => m.id));
  const missing = SEED_MODELS.filter((seed) => !savedIds.has(seed.id));
  return [...missing, ...saved];
}

function normalizeMemoryKey(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function schedulePersist(state: IDEState) {
  if (!state.hydrated) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const slice: PersistedSlice = {
      providers: state.providers,
      models: state.models,
      workflows: state.workflows.map((w) => ({
        ...w,
        nodes: w.nodes.map((n) => ({
          ...n,
          data: { ...n.data, status: 'idle' },
        })),
      })),
      usageRecords: state.usageRecords,
      files: state.files,
      selectedModelId: state.selectedModelId,
      activeWorkflowId: state.activeWorkflowId,
      monthlyBudgetUsd: state.monthlyBudgetUsd,
      chatMessages: state.chatMessages.slice(-60).map((m) => ({ ...m, streaming: false })),
      brainMemories: state.brainMemories,
      brainConfig: state.brainConfig,
      responseCacheEntries: exportEntries(),
      arenaModelIds: state.arenaModelIds,
      selectedClaudeSessionId: state.selectedClaudeSessionId,
    };
    void desktopBridge.saveState(slice as unknown as Record<string, unknown>);
  }, 400);
}

const BASE_SYSTEM_PROMPT =
  'Você é o assistente central do Synapse AI IDE. Responda em português (PT-BR) de forma clara, técnica e objetiva com Markdown.';

export const useIDEStore = create<IDEState>((set, get) => ({
  activeView: 'studio',
  sidebarOpen: true,
  dockedChatOpen: false,
  commandPaletteOpen: false,
  workspaceName: 'synapse-workspace',
  hydrated: false,

  providers: SEED_PROVIDERS,
  models: SEED_MODELS,
  selectedModelId: 'claude-3-7-sonnet',

  brainMemories: SEED_BRAIN_MEMORIES,
  brainConfig: DEFAULT_BRAIN_CONFIG,
  cacheEntryCount: 0,

  claudeStatus: {
    available: false,
    sessions: [],
  },
  bridgeReport: null,
  selectedClaudeSessionId: '',
  claudeModalOpen: false,
  claudeHandoffDraft: '',

  arenaMode: false,
  arenaModelIds: ['claude-3-7-sonnet', 'gemini-2-5-flash'],

  workflows: SEED_WORKFLOWS,
  activeWorkflowId: SEED_WORKFLOWS[0].id,
  selectedNodeId: null,
  runningWorkflowId: null,
  workflowRunSteps: [],
  lastWorkflowOutput: '',

  chatMessages: SEED_CHAT_MESSAGES,
  chatLoading: false,
  attachedFileIds: [],

  usageRecords: buildSeedUsage(),
  monthlyBudgetUsd: 25,

  files: SEED_FILES,
  openTabIds: [SEED_FILES[0].id, SEED_FILES[2].id],
  activeFileId: SEED_FILES[0].id,

  hydrate: async () => {
    const saved = (await desktopBridge.loadState()) as Partial<PersistedSlice> | null;
    if (saved) {
      if (Array.isArray(saved.responseCacheEntries)) {
        importEntries(saved.responseCacheEntries);
      }

      set((state) => ({
        hydrated: true,
        providers: mergeProviders(saved.providers),
        models: mergeModels(saved.models),
        workflows:
          Array.isArray(saved.workflows) && saved.workflows.length
            ? saved.workflows
            : state.workflows,
        usageRecords: Array.isArray(saved.usageRecords)
          ? saved.usageRecords
          : state.usageRecords,
        files: Array.isArray(saved.files) && saved.files.length ? saved.files : state.files,
        selectedModelId: saved.selectedModelId || state.selectedModelId,
        activeWorkflowId: saved.activeWorkflowId || state.activeWorkflowId,
        monthlyBudgetUsd:
          typeof saved.monthlyBudgetUsd === 'number'
            ? saved.monthlyBudgetUsd
            : state.monthlyBudgetUsd,
        chatMessages:
          Array.isArray(saved.chatMessages) && saved.chatMessages.length
            ? saved.chatMessages.map((m) => ({ ...m, streaming: false }))
            : state.chatMessages,
        brainMemories:
          Array.isArray(saved.brainMemories) && saved.brainMemories.length
            ? saved.brainMemories
            : state.brainMemories,
        brainConfig: saved.brainConfig
          ? { ...DEFAULT_BRAIN_CONFIG, ...saved.brainConfig }
          : state.brainConfig,
        arenaModelIds:
          Array.isArray(saved.arenaModelIds) && saved.arenaModelIds.length >= 2
            ? saved.arenaModelIds.slice(0, 3)
            : state.arenaModelIds,
        selectedClaudeSessionId: saved.selectedClaudeSessionId || state.selectedClaudeSessionId,
        cacheEntryCount: getResponseCacheSize(),
      }));
    } else {
      set({ hydrated: true, cacheEntryCount: getResponseCacheSize() });
    }

    // Auto-detect local Claude Code CLI & all Universal AI Bridges on startup
    void get().refreshClaudeStatus();
    void get().detectAllBridges();
  },

  setActiveView: (view) => set({ activeView: view }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  setDockedChatOpen: (open) => set({ dockedChatOpen: open }),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),

  selectModel: (modelId) => {
    set({ selectedModelId: modelId });
    schedulePersist(get());
  },

  toggleModelEnabled: (modelId) => {
    set((s) => ({
      models: s.models.map((m) => (m.id === modelId ? { ...m, enabled: !m.enabled } : m)),
    }));
    schedulePersist(get());
  },

  updateProvider: (providerId, patch) => {
    set((s) => ({
      providers: s.providers.map((p) => {
        if (p.id !== providerId) return p;
        const next = { ...p, ...patch };
        if (
          patch.apiKey !== undefined &&
          providerId !== 'ollama' &&
          providerId !== 'claude-code' &&
          providerId !== 'codex-cli' &&
          providerId !== 'gemini-cli'
        ) {
          next.status = patch.apiKey.trim()
            ? 'connected'
            : providerId === 'custom' && next.baseUrl.trim()
            ? 'connected'
            : 'demo';
          next.statusMessage = patch.apiKey.trim()
            ? 'API Key configurada — clique em Testar Conexão para validar.'
            : 'Modo Demo ativo — insira sua API Key para chamadas reais.';
        }
        return next;
      }),
    }));
    schedulePersist(get());
  },

  testProvider: async (providerId) => {
    const provider = get().providers.find((p) => p.id === providerId);
    if (!provider) return;

    const res = await desktopBridge.testProvider({
      providerId,
      apiKey: provider.apiKey.trim(),
      baseUrl: provider.baseUrl,
    });

    set((s) => ({
      providers: s.providers.map((p) =>
        p.id === providerId
          ? {
              ...p,
              status: res.ok ? 'connected' : 'error',
              lastLatencyMs: res.latencyMs,
              statusMessage: res.message,
            }
          : p
      ),
    }));

    if (providerId === 'claude-code') {
      await get().refreshClaudeStatus();
    } else {
      schedulePersist(get());
    }
  },

  // --- Brain & Cache Actions ---
  addBrainMemory: (input) => {
    const now = new Date().toISOString();
    const id = `brain-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const cleanTags = Array.from(
      new Set(input.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))
    );
    const item: BrainMemoryItem = {
      id,
      category: input.category,
      title: input.title.trim() || 'Nova Memória',
      content: input.content.trim(),
      tags: cleanTags,
      pinned: Boolean(input.pinned),
      usageCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    set((s) => ({
      brainMemories: [item, ...s.brainMemories],
    }));
    schedulePersist(get());
    return id;
  },

  updateBrainMemory: (id, patch) => {
    const now = new Date().toISOString();
    set((s) => ({
      brainMemories: s.brainMemories.map((m) =>
        m.id === id
          ? {
              ...m,
              ...patch,
              tags: patch.tags
                ? Array.from(new Set(patch.tags.map((t) => t.trim().toLowerCase()).filter(Boolean)))
                : m.tags,
              updatedAt: now,
            }
          : m
      ),
    }));
    schedulePersist(get());
  },

  deleteBrainMemory: (id) => {
    set((s) => ({
      brainMemories: s.brainMemories.filter((m) => m.id !== id),
    }));
    schedulePersist(get());
  },

  togglePinBrainMemory: (id) => {
    const now = new Date().toISOString();
    set((s) => ({
      brainMemories: s.brainMemories.map((m) =>
        m.id === id ? { ...m, pinned: !m.pinned, updatedAt: now } : m
      ),
    }));
    schedulePersist(get());
  },

  updateBrainConfig: (patch) => {
    set((s) => ({
      brainConfig: { ...s.brainConfig, ...patch },
    }));
    schedulePersist(get());
  },

  clearResponseCache: () => {
    clearLocalResponseCache();
    set({ cacheEntryCount: 0 });
    schedulePersist(get());
  },

  // --- Claude Code Bridge Actions ---
  refreshClaudeStatus: async () => {
    try {
      const status = await desktopBridge.getClaudeStatus();
      set((s) => {
        const isReady = status.available && status.loggedIn !== false;
        const versionStr = status.version ? `v${status.version}` : 'CLI local';
        const subStr = status.subscriptionType ? ` · ${status.subscriptionType}` : '';
        const sessionLabel = `${status.sessions.length} ${
          status.sessions.length === 1 ? 'sessão' : 'sessões'
        }`;

        const nextProviders = s.providers.map((p) => {
          if (p.id !== 'claude-code') return p;
          if (isReady) {
            return {
              ...p,
              status: 'connected' as const,
              statusMessage: `Claude Code ${versionStr}${subStr} conectado (${sessionLabel} detectadas · $0 API extra).`,
            };
          }
          if (status.available && status.loggedIn === false) {
            return {
              ...p,
              status: 'error' as const,
              statusMessage: `Claude Code ${versionStr} detectado, mas sem login ativo. Execute "claude login".`,
            };
          }
          return {
            ...p,
            status: 'demo' as const,
            statusMessage: desktopBridge.isElectron
              ? 'Claude Code CLI não encontrado localmente — operando em Modo Demo.'
              : 'Abra no Desktop App Electron (npm run dev) para usar Claude Code CLI local.',
          };
        });

        const nextSessionId =
          s.selectedClaudeSessionId || status.sessions[0]?.sessionId || '';

        return {
          claudeStatus: status,
          providers: nextProviders,
          selectedClaudeSessionId: nextSessionId,
        };
      });
      schedulePersist(get());
      return status;
    } catch {
      const fallback: ClaudeCodeStatus = { available: false, sessions: [] };
      set({ claudeStatus: fallback });
      return fallback;
    }
  },

  setSelectedClaudeSessionId: (sessionId) => {
    set({ selectedClaudeSessionId: sessionId });
    schedulePersist(get());
  },

  setClaudeModalOpen: (open, prefillPrompt) => {
    set((s) => ({
      claudeModalOpen: open,
      claudeHandoffDraft:
        prefillPrompt !== undefined ? prefillPrompt : open ? s.claudeHandoffDraft : '',
    }));
    if (open) {
      void get().refreshClaudeStatus();
    }
  },

  sendToClaudeCodeSession: async ({
    prompt,
    sessionId,
    sessionName,
    background,
    includeBrain = true,
  }) => {
    const brainMarkdown = includeBrain
      ? formatBrainForClaudeMd(get().brainMemories)
      : undefined;

    const res = await desktopBridge.sendToClaudeSession({
      prompt,
      sessionId: sessionId?.trim() || undefined,
      sessionName: sessionName?.trim() || undefined,
      background: Boolean(background),
      brainMarkdown,
    });

    if (res.ok) {
      if (res.sessionId) {
        set({ selectedClaudeSessionId: res.sessionId });
      }
      void get().refreshClaudeStatus();
    }

    return res;
  },

  syncBrainToClaudeMd: async () => {
    const markdown = formatBrainForClaudeMd(get().brainMemories);
    return desktopBridge.syncBrainToClaudeMd({ markdown });
  },

  detectAllBridges: async () => {
    try {
      const report = await desktopBridge.detectAllBridges();
      set((s) => ({
        bridgeReport: report,
        providers: s.providers.map((p) => {
          if (p.id === 'claude-code' && report.claude.available) {
            const ver = report.claude.version ? `v${report.claude.version}` : 'CLI';
            const cnt = report.claude.sessionsCount ?? s.claudeStatus.sessions.length;
            return {
              ...p,
              status: 'connected' as const,
              statusMessage: `Claude Code ${ver} detectado (${cnt} sessões locais · $0 API extra).`,
            };
          }
          if (p.id === 'codex-cli') {
            if (report.codex.available) {
              return {
                ...p,
                status: 'connected' as const,
                statusMessage: `OpenAI Codex CLI ${
                  report.codex.version ? `v${report.codex.version}` : ''
                } detectado localmente.`,
              };
            }
            return p;
          }
          if (p.id === 'gemini-cli') {
            if (report.geminiCli.available) {
              return {
                ...p,
                status: 'connected' as const,
                statusMessage: `Gemini CLI ${
                  report.geminiCli.version ? `v${report.geminiCli.version}` : ''
                } detectado localmente.`,
              };
            }
            return p;
          }
          if (p.id === 'ollama' && report.ollama.available) {
            return {
              ...p,
              status: 'connected' as const,
              statusMessage: `Ollama local ativo (${report.ollama.models.length} modelo(s) instalado(s)).`,
            };
          }
          return p;
        }),
      }));
      schedulePersist(get());
      return report;
    } catch {
      const empty: BridgeDetectionReport = {
        claude: { available: false },
        codex: { available: false },
        geminiCli: { available: false },
        ollama: { available: false, models: [] },
      };
      set({ bridgeReport: empty });
      return empty;
    }
  },

  syncBrainAllAIs: async () => {
    const vaultNotes = useVaultStore.getState().notes;
    const markdown = formatVaultSummaryForAgents(vaultNotes, get().brainMemories);
    const res = await desktopBridge.syncBrainAll({ markdown });
    if (res.ok) {
      const names = res.files
        .filter((f) => f.ok)
        .map((f) => f.name)
        .join(', ');
      toast({
        title: 'Cérebro & Vault sincronizados',
        description: names
          ? `Atualizado em: ${names}`
          : 'CLAUDE.md, AGENTS.md e GEMINI.md atualizados.',
        variant: 'success',
      });
    } else {
      toast({
        title: 'Falha ao sincronizar Cérebro',
        description: res.error || 'Disponível no Desktop App Electron.',
        variant: 'warning',
      });
    }
    return res;
  },

  // --- Arena Multi-AI Actions ---
  toggleArenaMode: () => {
    set((s) => {
      const next = !s.arenaMode;
      let ids = s.arenaModelIds.filter((id) => s.models.some((m) => m.id === id && m.enabled));
      if (next && ids.length < 2) {
        const enabledIds = s.models.filter((m) => m.enabled).map((m) => m.id);
        ids = Array.from(new Set([...ids, ...enabledIds])).slice(0, 2);
      }
      return { arenaMode: next, arenaModelIds: ids };
    });
  },

  toggleArenaModel: (modelId) => {
    set((s) => {
      const exists = s.arenaModelIds.includes(modelId);
      let nextIds: string[];
      if (exists) {
        if (s.arenaModelIds.length <= 2) {
          return s; // keep at least 2 models in Arena
        }
        nextIds = s.arenaModelIds.filter((id) => id !== modelId);
      } else if (s.arenaModelIds.length >= 3) {
        nextIds = [...s.arenaModelIds.slice(1), modelId];
      } else {
        nextIds = [...s.arenaModelIds, modelId];
      }
      return { arenaModelIds: nextIds };
    });
    schedulePersist(get());
  },

  toggleAttachFile: (fileId) => {
    set((s) => ({
      attachedFileIds: s.attachedFileIds.includes(fileId)
        ? s.attachedFileIds.filter((id) => id !== fileId)
        : [...s.attachedFileIds, fileId],
    }));
  },

  clearChat: () => {
    set({ chatMessages: SEED_CHAT_MESSAGES });
    schedulePersist(get());
  },

  sendChatMessage: async (text) => {
    const trimmed = text.trim();
    if (!trimmed || get().chatLoading) return;

    if (trimmed === '/clear') {
      get().clearChat();
      return;
    }

    // Support "/run <workflow name>" directly from Central Chatbar
    if (trimmed.toLowerCase().startsWith('/run ')) {
      const target = trimmed.slice(5).trim().toLowerCase();
      const wf =
        get().workflows.find((w) => w.name.toLowerCase().includes(target)) ||
        get().workflows[0];
      if (wf) {
        const userMsg: ChatMessage = {
          id: `msg-${Date.now()}`,
          role: 'user',
          content: trimmed,
          timestamp: new Date().toISOString(),
        };
        set((s) => ({ chatMessages: [...s.chatMessages, userMsg] }));
        await get().runWorkflow(wf.id, `Disparado via Chatbar: ${trimmed}`);
        return;
      }
    }

    const stateSnapshot = get();
    const {
      selectedModelId,
      models,
      providers,
      attachedFileIds,
      files,
      chatMessages,
      brainMemories,
      brainConfig,
      arenaMode,
      arenaModelIds,
      selectedClaudeSessionId,
    } = stateSnapshot;

    const attached = files.filter((f) => attachedFileIds.includes(f.id));
    const attachedNames = attached.map((f) => f.path);

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      role: 'user',
      content: trimmed,
      attachedFiles: attachedNames.length ? attachedNames : undefined,
      timestamp: new Date().toISOString(),
    };

    const fileContextBlock = attached.length
      ? `\n\n--- Arquivos Anexados ---\n${attached
          .map((f) => `### ${f.path}\n\`\`\`${f.language}\n${f.content}\n\`\`\``)
          .join('\n\n')}`
      : '';

    // 1. Brain + Obsidian Vault Context Retrieval
    const vaultNotes = useVaultStore.getState().notes;
    const brainRetrieval = brainConfig.enabled
      ? retrieveBrainContext(trimmed, brainMemories, files, brainConfig, vaultNotes)
      : { memories: [], fileSnippets: [], vaultSnippets: [], injectedPrompt: '', estimatedTokens: 0 };

    const brainContextCount =
      brainRetrieval.memories.length +
      brainRetrieval.fileSnippets.length +
      (brainRetrieval.vaultSnippets?.length || 0);
    const retrievedMemoryIds = new Set(brainRetrieval.memories.map((m) => m.id));

    const systemPrompt = brainRetrieval.injectedPrompt
      ? `${BASE_SYSTEM_PROMPT}\n\n${brainRetrieval.injectedPrompt}`
      : BASE_SYSTEM_PROMPT;

    // 2. Economic Conversation History Trimming
    const rawHistory = [...chatMessages, userMsg]
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m, idx, arr) => ({
        role: m.role as 'user' | 'assistant',
        content:
          idx === arr.length - 1 && fileContextBlock
            ? `${m.content}${fileContextBlock}`
            : m.content,
      }));

    const trimResult = trimConversationHistory(
      rawHistory,
      Math.max(2, brainConfig.economicHistoryLimit || 6)
    );
    const historyForApi = trimResult.trimmedMessages;

    // Helper: Auto-learn novel memories when enabled
    const applyAutoLearnAndBrainUsage = (assistantReplyText: string) => {
      const candidates = brainConfig.autoLearn
        ? extractLearningsFromTurn(trimmed, assistantReplyText)
        : [];

      set((s) => {
        const existingKeys = new Set(
          s.brainMemories.map((m) => normalizeMemoryKey(m.content))
        );
        const now = new Date().toISOString();
        const additions: BrainMemoryItem[] = [];
        for (const cand of candidates) {
          const key = normalizeMemoryKey(cand.content);
          if (!key || existingKeys.has(key)) continue;
          existingKeys.add(key);
          additions.push({
            id: `brain-auto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            category: cand.category,
            title: cand.title,
            content: cand.content,
            tags: cand.tags,
            pinned: cand.pinned,
            usageCount: 0,
            createdAt: now,
            updatedAt: now,
          });
        }

        const updatedMemories = s.brainMemories.map((m) =>
          retrievedMemoryIds.has(m.id)
            ? { ...m, usageCount: (m.usageCount || 0) + 1 }
            : m
        );

        if (additions.length > 0) {
          toast({
            title: `Cérebro aprendeu ${additions.length} ${
              additions.length === 1 ? 'memória' : 'memórias'
            }`,
            description: additions[0].title,
            variant: 'info',
          });
        }

        return {
          brainMemories: additions.length
            ? [...additions, ...updatedMemories]
            : updatedMemories,
          cacheEntryCount: getResponseCacheSize(),
        };
      });
    };

    const assistantMsgId = `msg-${Date.now() + 1}`;

    // === ARENA MULTI-AI MODE ===
    if (arenaMode) {
      const enabledModels = models.filter((m) => m.enabled);
      const pickedModels = arenaModelIds
        .map((id) => enabledModels.find((m) => m.id === id))
        .filter((m): m is AIModel => Boolean(m));
      const targetModels =
        pickedModels.length >= 2 ? pickedModels.slice(0, 3) : enabledModels.slice(0, 2);

      const initialArenaItems: ArenaComparisonItem[] = targetModels.map((m) => ({
        modelId: m.id,
        providerId: m.providerId,
        content: '',
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        latencyMs: 0,
        mode: 'demo',
      }));

      const placeholderMsg: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: `Comparação paralela Arena Multi-IA (${targetModels.map((m) => m.name).join(' vs ')})`,
        timestamp: new Date().toISOString(),
        streaming: true,
        brainContextCount: brainContextCount > 0 ? brainContextCount : undefined,
        arenaResults: initialArenaItems,
      };

      set((s) => ({
        chatMessages: [...s.chatMessages, userMsg, placeholderMsg],
        chatLoading: true,
        attachedFileIds: [],
      }));

      try {
        const results = await runArenaComparison({
          prompt: trimmed,
          models: targetModels,
          providers,
          systemPrompt,
          cacheEnabled: brainConfig.cacheEnabled,
          messages: historyForApi,
          onModelDelta: (modelId, delta) => {
            set((s) => ({
              chatMessages: s.chatMessages.map((msg) =>
                msg.id === assistantMsgId && msg.arenaResults
                  ? {
                      ...msg,
                      arenaResults: msg.arenaResults.map((item) =>
                        item.modelId === modelId
                          ? { ...item, content: `${item.content}${delta}` }
                          : item
                      ),
                    }
                  : msg
              ),
            }));
          },
        });

        const totalIn = results.reduce((acc, r) => acc + r.inputTokens, 0);
        const totalOut = results.reduce((acc, r) => acc + r.outputTokens, 0);
        const totalCost = results.reduce((acc, r) => acc + r.costUsd, 0);
        const maxLatency = results.reduce((acc, r) => Math.max(acc, r.latencyMs), 0);

        const newUsage: UsageRecord[] = results.map((item, idx) => ({
          id: `arena-${Date.now()}-${idx}`,
          timestamp: new Date().toISOString(),
          providerId: item.providerId,
          modelId: item.modelId,
          source: 'chat',
          sourceLabel: 'Arena Multi-IA',
          inputTokens: item.inputTokens,
          outputTokens: item.outputTokens,
          costUsd: item.costUsd,
          latencyMs: item.latencyMs,
          mode: item.mode,
          cached: item.cached,
          savedTokens: idx === 0 && trimResult.savedTokens > 0 ? trimResult.savedTokens : undefined,
        }));

        set((s) => ({
          chatMessages: s.chatMessages.map((msg) =>
            msg.id === assistantMsgId
              ? {
                  ...msg,
                  arenaResults: results,
                  inputTokens: totalIn,
                  outputTokens: totalOut,
                  costUsd: totalCost,
                  latencyMs: maxLatency,
                  savedTokens: trimResult.savedTokens > 0 ? trimResult.savedTokens : undefined,
                  streaming: false,
                }
              : msg
          ),
          chatLoading: false,
          usageRecords: [...newUsage, ...s.usageRecords],
        }));

        applyAutoLearnAndBrainUsage(results[0]?.content || '');
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        set((s) => ({
          chatMessages: s.chatMessages.map((msg) =>
            msg.id === assistantMsgId
              ? {
                  ...msg,
                  content: `⚠️ Erro na Arena Multi-IA: ${message}`,
                  streaming: false,
                }
              : msg
          ),
          chatLoading: false,
        }));
      }

      schedulePersist(get());
      return;
    }

    // === STANDARD STREAMING MODE (WITH AUTO-ROUTER + BRAIN + CACHE) ===
    let effectiveModel = models.find((m) => m.id === selectedModelId) || models[0];
    let routedReason: string | undefined;

    if (brainConfig.autoRouteCost) {
      const route = autoRouteModel(trimmed, models, providers);
      const routedModel = models.find((m) => m.id === route.modelId);
      if (routedModel) {
        effectiveModel = routedModel;
        routedReason = route.reason;
      }
    }

    const effectiveProvider =
      providers.find((p) => p.id === effectiveModel.providerId) || providers[0];

    const streamingPlaceholder: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      modelId: effectiveModel.id,
      providerId: effectiveProvider.id,
      timestamp: new Date().toISOString(),
      streaming: true,
      routedReason,
      brainContextCount: brainContextCount > 0 ? brainContextCount : undefined,
    };

    set((s) => ({
      chatMessages: [...s.chatMessages, userMsg, streamingPlaceholder],
      chatLoading: true,
      attachedFileIds: [],
    }));

    try {
      const result = await runAICompletionStream(
        {
          model: effectiveModel,
          provider: effectiveProvider,
          messages: historyForApi,
          systemPrompt,
          contextHint: attachedNames.join(', '),
          cacheEnabled: brainConfig.cacheEnabled,
          claudeSessionId:
            effectiveProvider.id === 'claude-code'
              ? selectedClaudeSessionId || undefined
              : undefined,
        },
        (delta) => {
          if (!delta) return;
          set((s) => ({
            chatMessages: s.chatMessages.map((msg) =>
              msg.id === assistantMsgId
                ? { ...msg, content: `${msg.content}${delta}` }
                : msg
            ),
          }));
        }
      );

      const trimSavedTokens = trimResult.savedTokens;
      const trimSavedCost =
        trimSavedTokens > 0 ? calculateCostUsd(effectiveModel, trimSavedTokens, 0) : 0;
      const combinedSavedTokens = (result.savedTokens || 0) + trimSavedTokens;
      const combinedSavedCostUsd = Number(
        ((result.savedCostUsd || 0) + trimSavedCost).toFixed(6)
      );

      const usageEntry: UsageRecord = {
        id: `chat-${Date.now()}`,
        timestamp: new Date().toISOString(),
        providerId: effectiveProvider.id,
        modelId: effectiveModel.id,
        source: 'chat',
        sourceLabel: routedReason ? 'Chatbar (Auto-Router)' : 'Chatbar Central',
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        costUsd: result.costUsd,
        latencyMs: result.latencyMs,
        mode: result.mode,
        cached: result.cached,
        savedTokens: combinedSavedTokens > 0 ? combinedSavedTokens : undefined,
        savedCostUsd: combinedSavedCostUsd > 0 ? combinedSavedCostUsd : undefined,
      };

      set((s) => ({
        chatMessages: s.chatMessages.map((msg) =>
          msg.id === assistantMsgId
            ? {
                ...msg,
                content: result.content || msg.content,
                inputTokens: result.inputTokens,
                outputTokens: result.outputTokens,
                costUsd: result.costUsd,
                latencyMs: result.latencyMs,
                mode: result.mode,
                cached: result.cached,
                savedTokens: combinedSavedTokens > 0 ? combinedSavedTokens : undefined,
                savedCostUsd: combinedSavedCostUsd > 0 ? combinedSavedCostUsd : undefined,
                claudeSessionId: result.sessionId,
                streaming: false,
              }
            : msg
        ),
        selectedClaudeSessionId: result.sessionId || s.selectedClaudeSessionId,
        chatLoading: false,
        usageRecords: [usageEntry, ...s.usageRecords],
      }));

      applyAutoLearnAndBrainUsage(result.content);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      set((s) => ({
        chatMessages: s.chatMessages.map((msg) =>
          msg.id === assistantMsgId
            ? {
                ...msg,
                content: `⚠️ **Erro ao gerar resposta**: ${message}`,
                streaming: false,
              }
            : msg
        ),
        chatLoading: false,
      }));
    }

    schedulePersist(get());
  },

  selectWorkflow: (workflowId) => {
    set({ activeWorkflowId: workflowId, selectedNodeId: null });
    schedulePersist(get());
  },

  setSelectedNodeId: (nodeId) => set({ selectedNodeId: nodeId }),

  addWorkflow: (name, description = 'Novo pipeline visual de agentes de IA.') => {
    const id = `wf-${Date.now()}`;
    const newWf: WorkflowDefinition = {
      id,
      name: name.trim() || 'Novo Workflow',
      description,
      updatedAt: new Date().toISOString(),
      nodes: [
        {
          id: `${id}-trigger`,
          type: 'workflowNode',
          position: { x: 80, y: 180 },
          data: {
            label: 'Entrada',
            kind: 'trigger',
            description: 'Gatilho inicial do fluxo.',
            status: 'idle',
          },
        },
        {
          id: `${id}-llm`,
          type: 'workflowNode',
          position: { x: 390, y: 180 },
          data: {
            label: 'Agente LLM',
            kind: 'llm',
            modelId: get().selectedModelId,
            temperature: 0.3,
            useBrain: true,
            prompt: 'Analise a entrada a seguir e gere um resumo estruturado:\n\n{{input}}',
            status: 'idle',
          },
        },
        {
          id: `${id}-out`,
          type: 'workflowNode',
          position: { x: 710, y: 180 },
          data: {
            label: 'Saída Final',
            kind: 'output',
            description: 'Resultado consolidado.',
            status: 'idle',
          },
        },
      ],
      edges: [
        { id: `${id}-e1`, source: `${id}-trigger`, target: `${id}-llm`, animated: true },
        { id: `${id}-e2`, source: `${id}-llm`, target: `${id}-out` },
      ],
    };

    set((s) => ({
      workflows: [...s.workflows, newWf],
      activeWorkflowId: id,
      selectedNodeId: null,
    }));
    schedulePersist(get());
    return id;
  },

  onWorkflowNodesChange: (changes) => {
    const wfId = get().activeWorkflowId;
    set((s) => ({
      workflows: s.workflows.map((wf) =>
        wf.id === wfId
          ? {
              ...wf,
              nodes: applyNodeChanges(changes, wf.nodes),
              updatedAt: new Date().toISOString(),
            }
          : wf
      ),
    }));
    schedulePersist(get());
  },

  onWorkflowEdgesChange: (changes) => {
    const wfId = get().activeWorkflowId;
    set((s) => ({
      workflows: s.workflows.map((wf) =>
        wf.id === wfId
          ? {
              ...wf,
              edges: applyEdgeChanges(changes, wf.edges),
              updatedAt: new Date().toISOString(),
            }
          : wf
      ),
    }));
    schedulePersist(get());
  },

  onWorkflowConnect: (connection) => {
    const wfId = get().activeWorkflowId;
    set((s) => ({
      workflows: s.workflows.map((wf) =>
        wf.id === wfId
          ? {
              ...wf,
              edges: addEdge({ ...connection, animated: true }, wf.edges),
              updatedAt: new Date().toISOString(),
            }
          : wf
      ),
    }));
    schedulePersist(get());
  },

  updateNodeData: (nodeId, patch) => {
    const wfId = get().activeWorkflowId;
    set((s) => ({
      workflows: s.workflows.map((wf) =>
        wf.id === wfId
          ? {
              ...wf,
              nodes: wf.nodes.map((n) =>
                n.id === nodeId ? { ...n, data: { ...n.data, ...patch } } : n
              ),
              updatedAt: new Date().toISOString(),
            }
          : wf
      ),
    }));
    schedulePersist(get());
  },

  addNodeToActiveWorkflow: (kind: WorkflowNodeKind) => {
    const wf = get().workflows.find((w) => w.id === get().activeWorkflowId);
    if (!wf) return;

    const count = wf.nodes.length;
    const id = `node-${Date.now()}`;
    const labels: Record<WorkflowNodeKind, string> = {
      trigger: 'Novo Gatilho',
      llm: 'Agente LLM',
      tool: 'Ferramenta',
      condition: 'Condição',
      output: 'Saída',
    };

    const newNode: WorkflowNode = {
      id,
      type: 'workflowNode',
      position: { x: 180 + (count % 4) * 260, y: 120 + Math.floor(count / 4) * 170 },
      data: {
        label: labels[kind],
        kind,
        modelId: kind === 'llm' ? get().selectedModelId : undefined,
        temperature: kind === 'llm' ? 0.3 : undefined,
        useBrain: kind === 'llm' ? true : undefined,
        prompt: kind === 'llm' ? 'Processe o contexto:\n\n{{input}}' : undefined,
        toolType: kind === 'tool' ? 'vector' : undefined,
        toolName: kind === 'tool' ? 'synapse.brain_rag(top_k=5)' : undefined,
        conditionOperator: kind === 'condition' ? 'non_empty' : undefined,
        conditionValue: kind === 'condition' ? '' : undefined,
        conditionExpr: kind === 'condition' ? 'non_empty' : undefined,
        status: 'idle',
      },
    };

    set((s) => ({
      workflows: s.workflows.map((w) =>
        w.id === wf.id
          ? { ...w, nodes: [...w.nodes, newNode], updatedAt: new Date().toISOString() }
          : w
      ),
      selectedNodeId: id,
    }));
    schedulePersist(get());
  },

  deleteNode: (nodeId) => {
    const wfId = get().activeWorkflowId;
    set((s) => ({
      workflows: s.workflows.map((wf) =>
        wf.id === wfId
          ? {
              ...wf,
              nodes: wf.nodes.filter((n) => n.id !== nodeId),
              edges: wf.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
              updatedAt: new Date().toISOString(),
            }
          : wf
      ),
      selectedNodeId: s.selectedNodeId === nodeId ? null : s.selectedNodeId,
    }));
    schedulePersist(get());
  },

  runWorkflow: async (workflowId, inputPrompt) => {
    if (get().runningWorkflowId) return;
    const wf = get().workflows.find((w) => w.id === workflowId);
    if (!wf) return;

    const effectiveInput =
      inputPrompt?.trim() ||
      `Execução manual do workflow "${wf.name}" — analise arquitetura, segurança e custo de tokens.`;

    // Reset node statuses
    set((s) => ({
      runningWorkflowId: workflowId,
      workflowRunSteps: [],
      workflows: s.workflows.map((w) =>
        w.id === workflowId
          ? {
              ...w,
              nodes: w.nodes.map((n) => ({
                ...n,
                data: {
                  ...n.data,
                  status: 'idle',
                  lastOutput: undefined,
                  lastLatencyMs: undefined,
                  lastCostUsd: undefined,
                },
              })),
            }
          : w
      ),
    }));

    const result = await executeWorkflowGraph(wf, effectiveInput, {
      models: get().models,
      providers: get().providers,
      brainMemories: get().brainMemories,
      files: get().files,
      brainConfig: get().brainConfig,
      cacheEnabled: get().brainConfig.cacheEnabled,
      onNodeStart: (nodeId) => {
        set((s) => ({
          workflows: s.workflows.map((w) =>
            w.id === workflowId
              ? {
                  ...w,
                  nodes: w.nodes.map((n) =>
                    n.id === nodeId ? { ...n, data: { ...n.data, status: 'running' } } : n
                  ),
                }
              : w
          ),
        }));
      },
      onNodeComplete: (step) => {
        set((s) => ({
          workflowRunSteps: [...s.workflowRunSteps, step],
          workflows: s.workflows.map((w) =>
            w.id === workflowId
              ? {
                  ...w,
                  nodes: w.nodes.map((n) =>
                    n.id === step.nodeId
                      ? {
                          ...n,
                          data: {
                            ...n.data,
                            status: step.status,
                            lastOutput: step.output,
                            lastLatencyMs: step.latencyMs,
                            lastCostUsd: step.costUsd,
                          },
                        }
                      : n
                  ),
                }
              : w
          ),
        }));
      },
      onUsageRecord: (record) => {
        set((s) => ({
          usageRecords: [record, ...s.usageRecords],
        }));
      },
    });

    const executedCount = result.steps.filter((st) => st.status !== 'skipped').length;
    const skippedCount = result.steps.length - executedCount;
    const savingsText =
      result.totalSavedTokens > 0
        ? ` · economizou ${result.totalSavedTokens.toLocaleString()} tok`
        : '';

    const summaryMsg: ChatMessage = {
      id: `msg-wf-${Date.now()}`,
      role: 'assistant',
      content: `✅ **Workflow "${result.workflowName}" concluído** (${executedCount} executadas${
        skippedCount > 0 ? `, ${skippedCount} ignoradas` : ''
      } · ${result.layerCount} camadas paralelas · ${result.totalTokens.toLocaleString()} tokens · $${result.totalCostUsd.toFixed(
        4
      )} · ${result.totalLatencyMs}ms${savingsText})\n\n${result.finalOutput}`,
      workflowRunId: result.workflowId,
      inputTokens: result.totalTokens,
      costUsd: result.totalCostUsd,
      latencyMs: result.totalLatencyMs,
      savedTokens: result.totalSavedTokens > 0 ? result.totalSavedTokens : undefined,
      savedCostUsd: result.totalSavedCostUsd > 0 ? result.totalSavedCostUsd : undefined,
      timestamp: new Date().toISOString(),
    };

    set((s) => ({
      runningWorkflowId: null,
      lastWorkflowOutput: result.finalOutput,
      cacheEntryCount: getResponseCacheSize(),
      workflows: s.workflows.map((w) =>
        w.id === workflowId ? { ...w, lastRunAt: new Date().toISOString() } : w
      ),
      chatMessages: [...s.chatMessages, summaryMsg],
    }));
    schedulePersist(get());
  },

  clearSeedUsage: () => {
    set((s) => ({
      usageRecords: s.usageRecords.filter((r) => !r.isSeed),
    }));
    schedulePersist(get());
  },

  setMonthlyBudget: (usd) => {
    set({ monthlyBudgetUsd: Math.max(1, usd) });
    schedulePersist(get());
  },

  openFile: (fileId) => {
    set((s) => ({
      activeFileId: fileId,
      openTabIds: s.openTabIds.includes(fileId) ? s.openTabIds : [...s.openTabIds, fileId],
      activeView: 'editor',
    }));
  },

  closeTab: (fileId) => {
    set((s) => {
      const remaining = s.openTabIds.filter((id) => id !== fileId);
      const nextActive =
        s.activeFileId === fileId ? remaining[remaining.length - 1] || '' : s.activeFileId;
      return { openTabIds: remaining, activeFileId: nextActive };
    });
  },

  updateFileContent: (fileId, content) => {
    set((s) => ({
      files: s.files.map((f) => (f.id === fileId ? { ...f, content, dirty: true } : f)),
    }));
  },

  saveFile: async (fileId) => {
    const file = get().files.find((f) => f.id === fileId);
    if (!file) return;
    if (file.diskPath) {
      await desktopBridge.saveFile(file.diskPath, file.content);
    }
    set((s) => ({
      files: s.files.map((f) => (f.id === fileId ? { ...f, dirty: false } : f)),
    }));
    schedulePersist(get());
  },

  createFile: (name) => {
    const clean = name.trim() || `prompt-${Date.now()}.md`;
    const id = `file-${Date.now()}`;
    const ext = clean.split('.').pop()?.toLowerCase();
    const language: IDEFile['language'] =
      ext === 'json'
        ? 'json'
        : ext === 'ts' || ext === 'tsx'
        ? 'typescript'
        : ext === 'py'
        ? 'python'
        : 'markdown';
    const newFile: IDEFile = {
      id,
      name: clean,
      path: `prompts/${clean}`,
      language,
      content: `# ${clean}\n\nEscreva seu prompt ou configuração aqui.\n`,
      dirty: false,
    };
    set((s) => ({
      files: [...s.files, newFile],
      openTabIds: [...s.openTabIds, id],
      activeFileId: id,
      activeView: 'editor',
    }));
    schedulePersist(get());
  },

  openLocalFolder: async () => {
    const res = await desktopBridge.openFolder();
    if (res.canceled || !res.folderPath) return;
    const folderLabel = res.folderPath.split(/[\\/]/).pop() || res.folderPath;
    set((s) => ({
      workspaceName: folderLabel,
      files: res.files.length ? res.files : s.files,
      openTabIds: res.files.length ? [res.files[0].id] : s.openTabIds,
      activeFileId: res.files.length ? res.files[0].id : s.activeFileId,
      activeView: 'editor',
    }));
  },
}));
