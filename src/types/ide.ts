import type { Edge, Node } from '@xyflow/react';

export type AIProviderId =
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

export type ProviderStatus = 'demo' | 'connected' | 'error';

export interface ProviderConfig {
  id: AIProviderId;
  name: string;
  apiKey: string;
  baseUrl: string;
  enabled: boolean;
  status: ProviderStatus;
  lastLatencyMs?: number;
  statusMessage?: string;
}

export interface AIModel {
  id: string;
  providerId: AIProviderId;
  name: string;
  apiModelId: string;
  contextWindow: string;
  inputPricePer1M: number;
  outputPricePer1M: number;
  enabled: boolean;
  description: string;
  tags: string[];
}

export type BrainCategory = 'rule' | 'fact' | 'architecture' | 'preference' | 'learning';

export interface BrainMemoryItem {
  id: string;
  category: BrainCategory;
  title: string;
  content: string;
  tags: string[];
  pinned: boolean;
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface BrainConfig {
  enabled: boolean;
  autoLearn: boolean;
  maxInjectedTokens: number;
  topK: number;
  autoRouteCost: boolean;
  economicHistoryLimit: number;
  cacheEnabled: boolean;
}

export interface BrainFileSnippet {
  fileId: string;
  filePath: string;
  snippet: string;
  score: number;
}

export interface BrainVaultSnippet {
  noteId: string;
  title: string;
  path: string;
  snippet: string;
  score: number;
}

export interface BrainRetrievalResult {
  memories: BrainMemoryItem[];
  fileSnippets: BrainFileSnippet[];
  vaultSnippets?: BrainVaultSnippet[];
  injectedPrompt: string;
  estimatedTokens: number;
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

export interface BridgeDetectionReport {
  claude: { available: boolean; version?: string; sessionsCount?: number };
  codex: { available: boolean; version?: string };
  geminiCli: { available: boolean; version?: string };
  ollama: { available: boolean; models: string[] };
}

export interface VaultNote {
  id: string;
  title: string;
  folder: string;
  path: string;
  content: string;
  tags: string[];
  links: string[];
  pinned?: boolean;
  diskPath?: string;
  updatedAt: string;
}

export interface VaultBacklink {
  sourceId: string;
  sourceTitle: string;
  sourcePath: string;
  snippet: string;
}

export interface VaultGraphNode {
  id: string;
  title: string;
  folder: string;
  tags: string[];
  degree: number;
  x: number;
  y: number;
  isOrphan: boolean;
}

export interface VaultGraphEdge {
  id: string;
  source: string;
  target: string;
  kind: 'wikilink' | 'tag';
}

export interface VaultGraphData {
  nodes: VaultGraphNode[];
  edges: VaultGraphEdge[];
}

export type WorkflowNodeKind = 'trigger' | 'llm' | 'tool' | 'condition' | 'output';

export type NodeRunStatus = 'idle' | 'running' | 'success' | 'error' | 'skipped';

export type WorkflowToolType = 'http' | 'shell' | 'readFile' | 'vector';

export type WorkflowConditionOperator =
  | 'non_empty'
  | 'contains'
  | 'not_contains'
  | 'regex'
  | 'length_gt';

export interface WorkflowNodeData extends Record<string, unknown> {
  label: string;
  kind: WorkflowNodeKind;
  modelId?: string;
  prompt?: string;
  temperature?: number;
  toolName?: string;
  toolType?: WorkflowToolType;
  httpMethod?: 'GET' | 'POST' | 'PUT';
  httpUrl?: string;
  httpBody?: string;
  shellCommand?: string;
  filePath?: string;
  conditionExpr?: string;
  conditionOperator?: WorkflowConditionOperator;
  conditionValue?: string;
  useBrain?: boolean;
  description?: string;
  status?: NodeRunStatus;
  lastOutput?: string;
  lastLatencyMs?: number;
  lastCostUsd?: number;
}

export type WorkflowNode = Node<WorkflowNodeData, 'workflowNode'>;
export type WorkflowEdge = Edge;

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  updatedAt: string;
  lastRunAt?: string;
}

export interface WorkflowRunStep {
  nodeId: string;
  nodeLabel: string;
  kind: WorkflowNodeKind;
  modelId?: string;
  status: 'success' | 'error' | 'skipped';
  output: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
  timestamp: string;
  branchResult?: boolean;
  cached?: boolean;
}

export interface ArenaComparisonItem {
  modelId: string;
  providerId: AIProviderId;
  content: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
  mode: 'live' | 'demo';
  cached?: boolean;
  error?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  modelId?: string;
  providerId?: AIProviderId;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
  latencyMs?: number;
  mode?: 'live' | 'demo';
  attachedFiles?: string[];
  workflowRunId?: string;
  timestamp: string;
  cached?: boolean;
  savedTokens?: number;
  savedCostUsd?: number;
  routedReason?: string;
  brainContextCount?: number;
  arenaResults?: ArenaComparisonItem[];
  streaming?: boolean;
  claudeSessionId?: string;
}

export interface UsageRecord {
  id: string;
  timestamp: string;
  providerId: AIProviderId;
  modelId: string;
  source: 'chat' | 'workflow';
  sourceLabel: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
  mode: 'live' | 'demo';
  isSeed?: boolean;
  cached?: boolean;
  savedTokens?: number;
  savedCostUsd?: number;
}

export interface IDEFile {
  id: string;
  name: string;
  path: string;
  language: 'markdown' | 'json' | 'typescript' | 'javascript' | 'python' | 'yaml';
  content: string;
  diskPath?: string;
  dirty?: boolean;
}

export type ActiveView =
  | 'studio'
  | 'workflows'
  | 'brain'
  | 'vault'
  | 'models'
  | 'usage'
  | 'editor';
