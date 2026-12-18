import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AtSign,
  BookOpen,
  Bot,
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  Cpu,
  GitBranch,
  Loader2,
  Paperclip,
  Route,
  Scale,
  Send,
  Slash,
  Sparkles,
  Terminal,
  Trash2,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { estimatePreSendCost } from '../../services/aiClient';
import { autoRouteModel, retrieveBrainContext } from '../../services/brainEngine';
import { useIDEStore } from '../../store/useIDEStore';
import { toast } from '../../store/useToastStore';
import { useVaultStore } from '../../store/useVaultStore';
import type { AIProviderId, ArenaComparisonItem } from '../../types/ide';
import { FormattedContent } from '../common/FormattedContent';

interface CentralChatBarProps {
  mode: 'center-stage' | 'docked';
}

const PROVIDER_ORDER: AIProviderId[] = [
  'claude-code',
  'codex-cli',
  'gemini-cli',
  'openai',
  'anthropic',
  'gemini',
  'deepseek',
  'groq',
  'openrouter',
  'xai',
  'ollama',
  'custom',
];

export function CentralChatBar({ mode }: CentralChatBarProps) {
  const chatMessages = useIDEStore((s) => s.chatMessages);
  const chatLoading = useIDEStore((s) => s.chatLoading);
  const models = useIDEStore((s) => s.models);
  const providers = useIDEStore((s) => s.providers);
  const selectedModelId = useIDEStore((s) => s.selectedModelId);
  const files = useIDEStore((s) => s.files);
  const attachedFileIds = useIDEStore((s) => s.attachedFileIds);
  const workflows = useIDEStore((s) => s.workflows);
  const usageRecords = useIDEStore((s) => s.usageRecords);
  const dockedChatOpen = useIDEStore((s) => s.dockedChatOpen);
  const brainMemories = useIDEStore((s) => s.brainMemories);
  const brainConfig = useIDEStore((s) => s.brainConfig);
  const arenaMode = useIDEStore((s) => s.arenaMode);
  const arenaModelIds = useIDEStore((s) => s.arenaModelIds);
  const claudeStatus = useIDEStore((s) => s.claudeStatus);
  const vaultNotes = useVaultStore((s) => s.notes);

  const selectModel = useIDEStore((s) => s.selectModel);
  const sendChatMessage = useIDEStore((s) => s.sendChatMessage);
  const toggleAttachFile = useIDEStore((s) => s.toggleAttachFile);
  const clearChat = useIDEStore((s) => s.clearChat);
  const setActiveView = useIDEStore((s) => s.setActiveView);
  const setDockedChatOpen = useIDEStore((s) => s.setDockedChatOpen);
  const runWorkflow = useIDEStore((s) => s.runWorkflow);
  const updateBrainConfig = useIDEStore((s) => s.updateBrainConfig);
  const toggleArenaMode = useIDEStore((s) => s.toggleArenaMode);
  const toggleArenaModel = useIDEStore((s) => s.toggleArenaModel);
  const setClaudeModalOpen = useIDEStore((s) => s.setClaudeModalOpen);

  const [input, setInput] = useState('');
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showSlashMenu, setShowSlashMenu] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const enabledModels = useMemo(() => models.filter((m) => m.enabled), [models]);
  const activeModel =
    enabledModels.find((m) => m.id === selectedModelId) || enabledModels[0];
  const activeProvider = providers.find((p) => p.id === activeModel?.providerId);

  const totalCost = useMemo(
    () => usageRecords.reduce((acc, r) => acc + r.costUsd, 0),
    [usageRecords]
  );
  const totalSavedTokens = useMemo(
    () => usageRecords.reduce((acc, r) => acc + (r.savedTokens || 0), 0),
    [usageRecords]
  );

  const attachedFiles = useMemo(
    () => files.filter((f) => attachedFileIds.includes(f.id)),
    [files, attachedFileIds]
  );

  // Pre-send Token & Cost Estimator (updates live as user types / attaches files)
  const preSendEstimate = useMemo(() => {
    const trimmed = input.trim();
    const attachedFilesText = attachedFiles.map((f) => f.content).join('\n');

    let targetModel = activeModel;
    if (brainConfig.autoRouteCost && trimmed.length > 0 && !arenaMode) {
      const route = autoRouteModel(trimmed, models, providers);
      const found = models.find((m) => m.id === route.modelId);
      if (found) targetModel = found;
    }

    const brainTokens =
      brainConfig.enabled && trimmed.length > 0
        ? retrieveBrainContext(trimmed, brainMemories, files, brainConfig, vaultNotes)
            .estimatedTokens
        : 0;

    const historySlice = chatMessages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .slice(-Math.max(2, brainConfig.economicHistoryLimit || 6));

    const fallbackModel = targetModel || {
      inputPricePer1M: 0,
      outputPricePer1M: 0,
    };

    const est = estimatePreSendCost({
      model: fallbackModel,
      prompt: trimmed,
      systemPrompt:
        'Você é o assistente central do Synapse AI IDE. Responda em português (PT-BR).',
      historyMessages: historySlice,
      attachedFilesText,
      brainTokens,
    });

    return {
      ...est,
      totalEstimatedTokens: est.inputTokens + est.estimatedOutputTokens,
      routedModelName:
        brainConfig.autoRouteCost && trimmed.length > 0 && !arenaMode
          ? targetModel?.name
          : undefined,
    };
  }, [
    input,
    attachedFiles,
    activeModel,
    brainConfig,
    arenaMode,
    models,
    providers,
    brainMemories,
    files,
    vaultNotes,
    chatMessages,
  ]);

  const hasStreamingMsg = useMemo(
    () => chatMessages.some((m) => m.streaming),
    [chatMessages]
  );

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages.length, chatLoading]);

  const handleSubmit = async () => {
    if (!input.trim() || chatLoading) return;
    const text = input;
    setInput('');
    setShowSlashMenu(false);
    setShowAttachMenu(false);
    await sendChatMessage(text);
  };

  const handleInputChange = (val: string) => {
    setInput(val);
    setShowSlashMenu(val.startsWith('/'));
  };

  const handleOpenClaudeHandoff = () => {
    if (input.trim()) {
      setClaudeModalOpen(true, input.trim());
      return;
    }
    const lastUserMsg = [...chatMessages].reverse().find((m) => m.role === 'user');
    setClaudeModalOpen(
      true,
      lastUserMsg?.content ||
        'Continue a partir do contexto atual do Synapse AI IDE e do CLAUDE.md.'
    );
  };

  const isActiveProviderLive = Boolean(
    activeProvider?.enabled &&
      (activeProvider.id === 'ollama' ||
      activeProvider.id === 'claude-code' ||
      activeProvider.id === 'codex-cli' ||
      activeProvider.id === 'gemini-cli'
        ? activeProvider.status === 'connected'
        : activeProvider.id === 'custom'
        ? Boolean(activeProvider.apiKey.trim() || activeProvider.baseUrl.trim())
        : activeProvider.apiKey.trim())
  );

  const handleSaveToVault = (title: string, content: string, modelLabel?: string) => {
    const cleanTitle = title.replace(/[#*`\n]/g, ' ').trim().slice(0, 64) || 'Nota da Chatbar';
    const note = useVaultStore.getState().saveAISnippetAsNote({
      title: cleanTitle,
      content,
      tags: ['chatbar', ...(modelLabel ? [modelLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')] : [])],
      source: modelLabel ? `Chatbar Central (${modelLabel})` : 'Chatbar Central',
    });
    toast({
      title: 'Salvo no Obsidian Vault',
      description: `Nota "${note.title}" criada em ${note.path}.`,
      variant: 'success',
    });
  };

  const renderArenaComparison = (items: ArenaComparisonItem[], streaming?: boolean) => {
    const completedItems = items.filter((it) => !it.error && it.latencyMs > 0);
    const minLatency = completedItems.length
      ? Math.min(...completedItems.map((it) => it.latencyMs))
      : null;
    const minCost = completedItems.length
      ? Math.min(...completedItems.map((it) => it.costUsd))
      : null;

    return (
      <div
        className={`mt-2 grid gap-3 ${
          items.length >= 3 ? 'grid-cols-1 xl:grid-cols-3' : 'grid-cols-1 md:grid-cols-2'
        }`}
      >
        {items.map((item) => {
          const mObj = models.find((m) => m.id === item.modelId);
          const isFastest =
            !streaming && minLatency !== null && item.latencyMs === minLatency && !item.error;
          const isCheapest =
            !streaming && minCost !== null && item.costUsd === minCost && !item.error;
          return (
            <div
              key={item.modelId}
              className={`rounded-xl p-3 bg-[#0D1119] border flex flex-col justify-between ${
                isFastest || isCheapest
                  ? 'border-emerald-500/45 shadow-sm shadow-emerald-500/10'
                  : 'border-[#232C3F]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-[#232C3F]">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 truncate">
                      {mObj?.name || item.modelId}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 uppercase">
                      {item.providerId}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 flex-wrap justify-end">
                    {item.cached && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                        CACHE HIT
                      </span>
                    )}
                    {isFastest && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-500/35">
                        <Zap className="w-2.5 h-2.5" />
                        Mais Rápido
                      </span>
                    )}
                    {isCheapest && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                        <Trophy className="w-2.5 h-2.5" />
                        Menor Custo
                      </span>
                    )}
                  </div>
                </div>

                <div className="text-xs max-h-72 overflow-y-auto pr-1">
                  {item.content ? (
                    <FormattedContent content={item.content} />
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-slate-500 text-xs">
                      <Loader2 className="w-3 h-3 animate-spin text-cyan-400" />
                      Gerando resposta...
                    </span>
                  )}
                  {streaming && (
                    <span className="inline-block w-1.5 h-3.5 ml-1 bg-cyan-400 animate-pulse align-middle rounded-sm" />
                  )}
                </div>
              </div>

              <div className="mt-2.5 pt-2 border-t border-[#232C3F]/80 flex items-center justify-between text-[10px] font-mono text-slate-400">
                <span>{item.latencyMs}ms</span>
                <span>{(item.inputTokens + item.outputTokens).toLocaleString()} tok</span>
                <span className="text-emerald-300">${item.costUsd.toFixed(5)}</span>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const composer = (
    <div className="relative w-full bg-[#141A26] border border-[#2B364D] focus-within:border-indigo-500/70 rounded-2xl shadow-xl shadow-black/40 transition-colors">
      {/* Smart Pills Bar */}
      <div className="px-3 pt-2.5 pb-1.5 border-b border-[#232C3F]/70 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => updateBrainConfig({ enabled: !brainConfig.enabled })}
            className={`px-2 py-0.5 rounded-full text-[11px] font-medium flex items-center gap-1 border transition-colors ${
              brainConfig.enabled
                ? 'bg-purple-500/20 border-purple-500/45 text-purple-200'
                : 'bg-[#0D1119] border-[#232C3F] text-slate-400 hover:text-slate-200'
            }`}
            title="Ativar/desativar injeção inteligente do Cérebro Synapse"
          >
            <Brain className="w-3 h-3" />
            <span>Cérebro {brainConfig.enabled ? 'ON' : 'OFF'}</span>
            {brainConfig.enabled && (
              <span className="text-[9px] font-mono opacity-80">({brainMemories.length})</span>
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              updateBrainConfig({ autoRouteCost: !brainConfig.autoRouteCost })
            }
            className={`px-2 py-0.5 rounded-full text-[11px] font-medium flex items-center gap-1 border transition-colors ${
              brainConfig.autoRouteCost
                ? 'bg-cyan-500/15 border-cyan-500/45 text-cyan-200'
                : 'bg-[#0D1119] border-[#232C3F] text-slate-400 hover:text-slate-200'
            }`}
            title="Auto-Router Econômico escolhe modelo barato/local para tarefas simples"
          >
            <Route className="w-3 h-3" />
            <span>Auto-Router {brainConfig.autoRouteCost ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={toggleArenaMode}
            className={`px-2 py-0.5 rounded-full text-[11px] font-medium flex items-center gap-1 border transition-colors ${
              arenaMode
                ? 'bg-amber-500/20 border-amber-500/45 text-amber-200'
                : 'bg-[#0D1119] border-[#232C3F] text-slate-400 hover:text-slate-200'
            }`}
            title="Comparar 2–3 modelos em paralelo lado a lado"
          >
            <Scale className="w-3 h-3" />
            <span>Arena Multi-IA</span>
            {arenaMode && (
              <span className="text-[9px] font-mono">({arenaModelIds.length})</span>
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={handleOpenClaudeHandoff}
          className="px-2.5 py-0.5 rounded-full text-[11px] font-medium flex items-center gap-1.5 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/35 text-amber-200 transition-colors"
          title="Enviar prompt ou contexto para uma sessão local do Claude Code"
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              claudeStatus.available ? 'bg-emerald-400' : 'bg-amber-400'
            }`}
          />
          <Terminal className="w-3 h-3" />
          <span>Enviar p/ Claude Code</span>
        </button>
      </div>

      {/* Arena Model Picker Strip */}
      {arenaMode && (
        <div className="px-3 py-2 bg-[#0D1119]/90 border-b border-[#232C3F] flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-300 mr-1">
            Arena (2–3 modelos):
          </span>
          {enabledModels.map((m) => {
            const selected = arenaModelIds.includes(m.id);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => toggleArenaModel(m.id)}
                className={`px-2 py-0.5 rounded-md text-[10px] font-medium flex items-center gap-1 border transition-colors ${
                  selected
                    ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                    : 'bg-[#141A26] border-[#232C3F] text-slate-400 hover:text-slate-200'
                }`}
              >
                {selected && <Check className="w-2.5 h-2.5" />}
                <span>{m.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Slash command popup */}
      {showSlashMenu && (
        <div className="absolute bottom-full left-0 mb-2 w-80 bg-[#161C29] border border-[#2B364D] rounded-xl shadow-2xl overflow-hidden z-30">
          <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 border-b border-[#232C3F]">
            Comandos Rápidos
          </div>
          {workflows.map((wf) => (
            <button
              key={wf.id}
              type="button"
              onClick={() => {
                setShowSlashMenu(false);
                setInput('');
                void runWorkflow(wf.id);
              }}
              className="w-full px-3 py-2 text-left text-xs hover:bg-[#1E2738] flex items-center justify-between text-slate-200"
            >
              <span className="flex items-center gap-2">
                <GitBranch className="w-3.5 h-3.5 text-cyan-400" />
                <span>/run {wf.name}</span>
              </span>
              <span className="text-[10px] text-slate-500">Executar</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setShowSlashMenu(false);
              setInput('');
              clearChat();
            }}
            className="w-full px-3 py-2 text-left text-xs hover:bg-[#1E2738] flex items-center gap-2 text-slate-300 border-t border-[#232C3F]"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-400" />
            <span>/clear — Limpar conversa</span>
          </button>
        </div>
      )}

      {/* Attach files popup */}
      {showAttachMenu && (
        <div className="absolute bottom-full left-3 mb-2 w-72 bg-[#161C29] border border-[#2B364D] rounded-xl shadow-2xl overflow-hidden z-30">
          <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 border-b border-[#232C3F]">
            Anexar arquivo ao contexto
          </div>
          <div className="max-h-48 overflow-y-auto py-1">
            {files.map((f) => {
              const selected = attachedFileIds.includes(f.id);
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => toggleAttachFile(f.id)}
                  className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between hover:bg-[#1E2738] ${
                    selected ? 'text-cyan-300 bg-cyan-500/10' : 'text-slate-300'
                  }`}
                >
                  <span className="truncate">{f.path}</span>
                  <span className="text-[10px] font-mono">
                    {selected ? 'Anexado' : f.language}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Attached file chips */}
      {attachedFiles.length > 0 && (
        <div className="px-3 pt-2 flex flex-wrap gap-1.5">
          {attachedFiles.map((f) => (
            <span
              key={f.id}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-500/30 text-[11px] text-indigo-200"
            >
              <Paperclip className="w-3 h-3" />
              {f.name}
              <button
                type="button"
                onClick={() => toggleAttachFile(f.id)}
                className="hover:text-white"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Textarea */}
      <textarea
        rows={mode === 'center-stage' ? 2 : 1}
        value={input}
        onChange={(e) => handleInputChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void handleSubmit();
          }
        }}
        placeholder={
          arenaMode
            ? `Pergunte para ${arenaModelIds.length} modelos simultaneamente na Arena Multi-IA...`
            : 'Pergunte à IA, peça um código, use @ para anexar arquivos ou /run para disparar um workflow...'
        }
        className="w-full bg-transparent px-4 pt-2.5 pb-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none resize-none max-h-40"
      />

      {/* Bottom Controls Row */}
      <div className="px-3 pb-2.5 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          {/* Model selector */}
          <div className="relative flex items-center">
            <Cpu className="w-3.5 h-3.5 text-indigo-400 absolute left-2.5 pointer-events-none" />
            <select
              value={activeModel?.id || ''}
              onChange={(e) => selectModel(e.target.value)}
              disabled={arenaMode}
              className="pl-7 pr-6 py-1 rounded-lg bg-[#0D1119] border border-[#232C3F] hover:border-indigo-500/40 disabled:opacity-50 text-xs text-slate-200 focus:outline-none cursor-pointer appearance-none"
            >
              {PROVIDER_ORDER.map((pid) => {
                const group = enabledModels.filter((m) => m.providerId === pid);
                if (!group.length) return null;
                const pName = providers.find((p) => p.id === pid)?.name || pid;
                return (
                  <optgroup key={pid} label={pName}>
                    {group.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} (${m.inputPricePer1M}/1M)
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
            <ChevronDown className="w-3 h-3 text-slate-500 absolute right-2 pointer-events-none" />
          </div>

          <button
            type="button"
            onClick={() => {
              setShowAttachMenu((v) => !v);
              setShowSlashMenu(false);
            }}
            className={`px-2 py-1 rounded-lg text-xs flex items-center gap-1 border transition-colors ${
              attachedFiles.length > 0
                ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-200'
                : 'bg-[#0D1119] border-[#232C3F] text-slate-400 hover:text-slate-200'
            }`}
            title="Anexar arquivo de prompt/código"
          >
            <AtSign className="w-3.5 h-3.5" />
            <span>Anexar</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowSlashMenu((v) => !v);
              setShowAttachMenu(false);
            }}
            className="px-2 py-1 rounded-lg text-xs flex items-center gap-1 bg-[#0D1119] border border-[#232C3F] text-slate-400 hover:text-slate-200 transition-colors"
            title="Comandos /run e /clear"
          >
            <Slash className="w-3.5 h-3.5" />
            <span>Comandos</span>
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Live Pre-send Token & Cost Estimator Pill */}
          <span
            className="px-2 py-0.5 rounded-md bg-[#0B0E14] border border-[#232C3F] text-[10px] font-mono text-slate-300 flex items-center gap-1.5"
            title={
              preSendEstimate.routedModelName
                ? `Estimativa pré-envio via Auto-Router (${preSendEstimate.routedModelName}): ${preSendEstimate.inputTokens} in + ~${preSendEstimate.estimatedOutputTokens} out`
                : `Estimativa pré-envio: ${preSendEstimate.inputTokens} in + ~${preSendEstimate.estimatedOutputTokens} out`
            }
          >
            <span className="text-cyan-300">
              ~{preSendEstimate.totalEstimatedTokens.toLocaleString()} tok
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-emerald-300">
              ~${preSendEstimate.estimatedCostUsd.toFixed(4)}
            </span>
          </span>

          <span className="hidden sm:inline text-[10px] font-mono text-slate-500">
            {arenaMode
              ? 'Arena'
              : isActiveProviderLive
              ? 'API Live'
              : 'Modo Demo'}
          </span>

          <button
            type="button"
            disabled={!input.trim() || chatLoading}
            onClick={() => void handleSubmit()}
            className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-medium flex items-center gap-1.5 transition-colors shadow-sm shadow-indigo-500/30"
          >
            {chatLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>{arenaMode ? 'Comparar' : 'Enviar'}</span>
          </button>
        </div>
      </div>
    </div>
  );

  if (mode === 'docked') {
    return (
      <div className="pointer-events-none fixed bottom-9 left-1/2 -translate-x-1/2 z-30 w-[min(820px,calc(100vw-110px))]">
        <div className="pointer-events-auto flex flex-col gap-2">
          {dockedChatOpen && (
            <div className="bg-[#111620]/95 backdrop-blur-md border border-[#2B364D] rounded-2xl shadow-2xl max-h-72 flex flex-col overflow-hidden">
              <div className="px-3.5 py-2 border-b border-[#232C3F] flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 font-medium text-slate-200">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                  Chatbar Central ({chatMessages.length} mensagens)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveView('studio')}
                    className="text-[11px] text-cyan-300 hover:underline"
                  >
                    Expandir Studio
                  </button>
                  <button
                    type="button"
                    onClick={() => setDockedChatOpen(false)}
                    className="text-slate-400 hover:text-slate-200"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                {chatMessages.slice(-6).map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-xl px-3 py-2 text-xs ${
                      msg.role === 'user'
                        ? 'bg-indigo-500/15 border border-indigo-500/30 ml-10 text-slate-100'
                        : 'bg-[#161C29] border border-[#232C3F] mr-6'
                    }`}
                  >
                    <FormattedContent content={msg.content} />
                    {msg.streaming && (
                      <span className="inline-block w-1.5 h-3.5 ml-1 bg-cyan-400 animate-pulse align-middle rounded-sm" />
                    )}
                  </div>
                ))}
                <div ref={bottomRef} />
              </div>
            </div>
          )}

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => setDockedChatOpen(!dockedChatOpen)}
              title="Mostrar/ocultar histórico (Ctrl+L)"
              className="mb-2.5 p-2.5 rounded-xl bg-[#141A26] border border-[#2B364D] text-slate-300 hover:text-white hover:border-indigo-500/50 shadow-lg shrink-0"
            >
              {dockedChatOpen ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </button>
            <div className="flex-1">{composer}</div>
          </div>
        </div>
      </div>
    );
  }

  // Center-stage Studio View
  return (
    <div className="h-full flex flex-col bg-[#0B0E14] overflow-hidden">
      {/* Top 4-card quick telemetry strip */}
      <div className="px-6 pt-4 pb-3 border-b border-[#232C3F]/80 bg-[#0D1119]/60 shrink-0">
        <div className="max-w-4xl mx-auto grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={() => setActiveView('workflows')}
            className="text-left p-3 rounded-xl bg-[#111620] hover:bg-[#161C29] border border-[#232C3F] hover:border-indigo-500/40 transition-all"
          >
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Workflows Paralelos</span>
              <GitBranch className="w-3.5 h-3.5 text-cyan-400" />
            </div>
            <div className="mt-1 text-lg font-semibold text-slate-100">
              {workflows.length} pipelines
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('brain')}
            className="text-left p-3 rounded-xl bg-[#111620] hover:bg-[#161C29] border border-[#232C3F] hover:border-purple-500/40 transition-all"
          >
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Cérebro Synapse</span>
              <Brain className="w-3.5 h-3.5 text-purple-400" />
            </div>
            <div className="mt-1 text-lg font-semibold text-purple-200">
              {brainMemories.length} memórias
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('models')}
            className="text-left p-3 rounded-xl bg-[#111620] hover:bg-[#161C29] border border-[#232C3F] hover:border-indigo-500/40 transition-all"
          >
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>IAs Habilitadas</span>
              <Bot className="w-3.5 h-3.5 text-indigo-400" />
            </div>
            <div className="mt-1 text-lg font-semibold text-slate-100">
              {enabledModels.length} modelos
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('usage')}
            className="text-left p-3 rounded-xl bg-[#111620] hover:bg-[#161C29] border border-[#232C3F] hover:border-emerald-500/40 transition-all"
          >
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Consumo & Economia</span>
              <Activity className="w-3.5 h-3.5 text-emerald-400" />
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-lg font-semibold font-mono text-emerald-300">
                ${totalCost.toFixed(4)}
              </span>
              {totalSavedTokens > 0 && (
                <span className="text-[10px] font-mono text-amber-300">
                  -{totalSavedTokens.toLocaleString()} tok
                </span>
              )}
            </div>
          </button>
        </div>
      </div>

      {/* Conversation Stream */}
      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="max-w-4xl mx-auto space-y-4">
          {chatMessages.map((msg) => {
            const isUser = msg.role === 'user';
            const modelObj = models.find((m) => m.id === msg.modelId);
            const hasArena = Boolean(msg.arenaResults && msg.arenaResults.length > 0);

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`${
                    hasArena ? 'w-full' : 'max-w-[88%]'
                  } rounded-2xl px-4 py-3 ${
                    isUser
                      ? 'bg-indigo-600/20 border border-indigo-500/40 text-slate-100'
                      : 'bg-[#111620] border border-[#232C3F] text-slate-200'
                  }`}
                >
                  {/* Header metadata & Smart Badges */}
                  <div className="flex items-center gap-2 mb-1.5 text-[11px] text-slate-400 flex-wrap">
                    <span className="font-semibold text-slate-200">
                      {isUser
                        ? 'Você'
                        : hasArena
                        ? 'Arena Multi-IA'
                        : modelObj?.name || 'Synapse Assistant'}
                    </span>

                    {!isUser && msg.mode && !hasArena && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase ${
                          msg.mode === 'live'
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                        }`}
                      >
                        {msg.mode}
                      </span>
                    )}

                    {!isUser && msg.cached && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                        <Zap className="w-2.5 h-2.5" />
                        CACHE HIT (0 tok · $0)
                      </span>
                    )}

                    {!isUser && msg.brainContextCount && msg.brainContextCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-purple-500/15 text-purple-300 border border-purple-500/35">
                        <Brain className="w-2.5 h-2.5" />
                        Cérebro ({msg.brainContextCount}{' '}
                        {msg.brainContextCount === 1 ? 'memória' : 'memórias'})
                      </span>
                    )}

                    {!isUser && msg.routedReason && (
                      <span
                        title={msg.routedReason}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-500/35 cursor-help"
                      >
                        <Route className="w-2.5 h-2.5" />
                        Auto-Routed
                      </span>
                    )}

                    {!isUser && msg.claudeSessionId && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-amber-500/15 text-amber-300 border border-amber-500/35">
                        Claude Session: {msg.claudeSessionId.slice(0, 8)}
                      </span>
                    )}

                    {msg.attachedFiles?.map((fname) => (
                      <span
                        key={fname}
                        className="px-1.5 py-0.5 rounded bg-[#0B0E14] border border-[#232C3F] text-[10px] font-mono text-cyan-300"
                      >
                        @{fname}
                      </span>
                    ))}
                  </div>

                  {/* Auto-router explanation subtitle */}
                  {!isUser && msg.routedReason && (
                    <div className="mb-2 text-[10px] text-cyan-300/80 bg-cyan-500/5 border border-cyan-500/20 rounded-lg px-2.5 py-1">
                      {msg.routedReason}
                    </div>
                  )}

                  {/* Body: Arena cards OR standard streaming markdown */}
                  {hasArena && msg.arenaResults ? (
                    renderArenaComparison(msg.arenaResults, msg.streaming)
                  ) : (
                    <div>
                      {msg.content ? (
                        <FormattedContent content={msg.content} />
                      ) : msg.streaming ? (
                        <span className="inline-flex items-center gap-2 text-xs text-cyan-300">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Recebendo stream de {modelObj?.name || 'IA'}...
                        </span>
                      ) : null}
                      {msg.streaming && msg.content && (
                        <span className="inline-block w-2 h-4 ml-1 bg-cyan-400 animate-pulse align-middle rounded-sm" />
                      )}
                    </div>
                  )}

                  {/* Telemetry footer */}
                  {!isUser &&
                    !msg.streaming &&
                    (msg.latencyMs !== undefined || msg.costUsd !== undefined) && (
                      <div className="mt-2.5 pt-2 border-t border-[#232C3F]/80 flex items-center justify-between gap-3 flex-wrap text-[10px] font-mono text-slate-400">
                        <div className="flex items-center gap-3 flex-wrap">
                          {msg.latencyMs !== undefined && <span>{msg.latencyMs}ms</span>}
                          {msg.inputTokens !== undefined && (
                            <span>
                              {(msg.inputTokens + (msg.outputTokens || 0)).toLocaleString()} tokens
                            </span>
                          )}
                          {msg.costUsd !== undefined && (
                            <span className="text-emerald-300">${msg.costUsd.toFixed(5)}</span>
                          )}
                          {msg.savedTokens && msg.savedTokens > 0 && (
                            <span className="text-amber-300">
                              ⚡ {msg.savedTokens.toLocaleString()} tok poupados
                              {msg.savedCostUsd && msg.savedCostUsd > 0
                                ? ` ($${msg.savedCostUsd.toFixed(5)})`
                                : ''}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              handleSaveToVault(
                                `Resposta ${modelObj?.name || 'Synapse'}`,
                                hasArena && msg.arenaResults
                                  ? msg.arenaResults
                                      .map(
                                        (r) =>
                                          `## ${
                                            models.find((m) => m.id === r.modelId)?.name ||
                                            r.modelId
                                          }\n\n${r.content}`
                                      )
                                      .join('\n\n---\n\n')
                                  : msg.content,
                                hasArena ? 'arena-multi-ia' : modelObj?.name
                              )
                            }
                            className="text-[10px] text-cyan-300/85 hover:text-cyan-200 flex items-center gap-1"
                            title="Salvar resposta como nota Markdown no Obsidian Vault"
                          >
                            <BookOpen className="w-3 h-3" />
                            <span>Salvar no Vault</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setClaudeModalOpen(
                                true,
                                `Continue a partir desta análise do Synapse:\n\n${msg.content.slice(
                                  0,
                                  1200
                                )}`
                              )
                            }
                            className="text-[10px] text-amber-300/80 hover:text-amber-200 flex items-center gap-1"
                          >
                            <Terminal className="w-3 h-3" />
                            <span>Claude Code</span>
                          </button>
                        </div>
                      </div>
                    )}
                </div>
              </div>
            );
          })}

          {chatLoading && !hasStreamingMsg && (
            <div className="flex items-center gap-2 text-xs text-cyan-300 bg-[#111620] border border-[#232C3F] rounded-xl px-4 py-3 w-fit">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Processando resposta com {activeModel?.name}...</span>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Central Chatbar Footer */}
      <div className="px-6 pb-5 pt-2 bg-gradient-to-t from-[#0B0E14] via-[#0B0E14] to-transparent shrink-0">
        <div className="max-w-4xl mx-auto space-y-2">
          {/* Quick prompt chips */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() =>
                setInput(
                  'Regra: sempre validar payloads com Zod e nunca logar tokens JWT. Revise a arquitetura do meu workflow.'
                )
              }
              className="text-[11px] px-2.5 py-1 rounded-full bg-[#111620] hover:bg-[#161C29] border border-[#232C3F] text-purple-300 transition-colors"
            >
              Testar Auto-Aprender (Cérebro)
            </button>
            <button
              type="button"
              onClick={() => setInput('/run Git Diff Local Review')}
              className="text-[11px] px-2.5 py-1 rounded-full bg-[#111620] hover:bg-[#161C29] border border-[#232C3F] text-cyan-300 transition-colors"
            >
              /run Git Diff Local Review
            </button>
            <button
              type="button"
              onClick={() => setInput('Resuma os benefícios do cache local em 3 tópicos.')}
              className="text-[11px] px-2.5 py-1 rounded-full bg-[#111620] hover:bg-[#161C29] border border-[#232C3F] text-slate-300 transition-colors"
            >
              Testar Auto-Router Econômico
            </button>
          </div>

          {composer}
        </div>
      </div>
    </div>
  );
}
