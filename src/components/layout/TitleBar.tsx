import { useEffect, useState } from 'react';
import {
  BookOpen,
  Brain,
  Copy,
  Cpu,
  Minus,
  Search,
  Sparkles,
  Square,
  Terminal,
  X,
} from 'lucide-react';
import { desktopBridge } from '../../services/desktopBridge';
import { useIDEStore } from '../../store/useIDEStore';
import type { ProviderConfig } from '../../types/ide';

function isProviderLive(provider?: ProviderConfig): boolean {
  if (!provider || !provider.enabled) return false;
  if (
    provider.id === 'ollama' ||
    provider.id === 'claude-code' ||
    provider.id === 'codex-cli' ||
    provider.id === 'gemini-cli'
  ) {
    return provider.status === 'connected';
  }
  if (provider.id === 'custom') {
    return Boolean(provider.apiKey.trim() || provider.baseUrl.trim());
  }
  return Boolean(provider.apiKey.trim());
}

export function TitleBar() {
  const models = useIDEStore((s) => s.models);
  const providers = useIDEStore((s) => s.providers);
  const selectedModelId = useIDEStore((s) => s.selectedModelId);
  const usageRecords = useIDEStore((s) => s.usageRecords);
  const brainConfig = useIDEStore((s) => s.brainConfig);
  const brainMemories = useIDEStore((s) => s.brainMemories);
  const claudeStatus = useIDEStore((s) => s.claudeStatus);
  const setCommandPaletteOpen = useIDEStore((s) => s.setCommandPaletteOpen);
  const setActiveView = useIDEStore((s) => s.setActiveView);
  const setClaudeModalOpen = useIDEStore((s) => s.setClaudeModalOpen);

  const [isMaximized, setIsMaximized] = useState(false);
  const activeModel = models.find((m) => m.id === selectedModelId) || models[0];
  const activeProvider = providers.find((p) => p.id === activeModel?.providerId);

  const totalCost = usageRecords.reduce((acc, r) => acc + r.costUsd, 0);
  const totalTokens = usageRecords.reduce(
    (acc, r) => acc + r.inputTokens + r.outputTokens,
    0
  );

  const isLive = isProviderLive(activeProvider);

  useEffect(() => {
    if (desktopBridge.isElectron) {
      desktopBridge.isMaximized().then(setIsMaximized).catch(() => {});
    }
  }, []);

  const handleToggleMaximize = async () => {
    const next = await desktopBridge.toggleMaximizeWindow();
    setIsMaximized(next);
  };

  return (
    <header className="h-10 bg-[#0D1119] border-b border-[#232C3F] flex items-center justify-between px-3 select-none app-drag shrink-0 gap-2">
      {/* Left: Brand */}
      <div className="flex items-center gap-2 app-no-drag shrink-0">
        <div className="w-6 h-6 rounded-md bg-gradient-to-br from-indigo-500 to-cyan-400 flex items-center justify-center shadow-sm shadow-indigo-500/30">
          <Sparkles className="w-3.5 h-3.5 text-white" />
        </div>
        <span className="text-xs font-semibold tracking-wide text-slate-100">
          Synapse AI IDE
        </span>
        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800/90 text-slate-400 border border-slate-700/70 font-mono">
          {desktopBridge.isElectron ? 'DESKTOP' : 'WEB'}
        </span>
      </div>

      {/* Center: Quick Command Search */}
      <button
        type="button"
        onClick={() => setCommandPaletteOpen(true)}
        className="app-no-drag flex items-center gap-2 px-3 py-1 rounded-lg bg-[#141A26] hover:bg-[#1A2233] border border-[#232C3F] text-xs text-slate-400 hover:text-slate-200 transition-colors w-64 max-w-[30vw] justify-between"
      >
        <span className="flex items-center gap-2 truncate">
          <Search className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span className="truncate">Ir para workflow, nota, IA ou comando...</span>
        </span>
        <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#0B0E14] text-slate-400 border border-[#232C3F]">
          Ctrl+K
        </kbd>
      </button>

      {/* Right: Brain, Vault, Claude Code, Telemetry & Window Controls */}
      <div className="flex items-center gap-1.5 app-no-drag">
        <button
          type="button"
          onClick={() => setActiveView('brain')}
          className={`hidden lg:flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] transition-colors ${
            brainConfig.enabled
              ? 'bg-purple-500/15 hover:bg-purple-500/25 border-purple-500/40 text-purple-200'
              : 'bg-[#141A26] hover:bg-[#1B2333] border-[#232C3F] text-slate-400'
          }`}
          title="Abrir Cérebro Synapse (Ctrl+6)"
        >
          <Brain className="w-3 h-3 text-purple-400" />
          <span>Cérebro</span>
          <span className="text-[9px] font-mono opacity-80">{brainMemories.length}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('vault')}
          className="hidden xl:flex items-center gap-1.5 px-2 py-1 rounded-md bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/35 text-[11px] text-cyan-200 transition-colors"
          title="Abrir Obsidian Vault & Grafo de Conhecimento (Ctrl+7)"
        >
          <BookOpen className="w-3 h-3 text-cyan-400" />
          <span>Vault</span>
        </button>

        <button
          type="button"
          onClick={() => setClaudeModalOpen(true)}
          className="hidden sm:flex items-center gap-1.5 px-2 py-1 rounded-md bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/35 text-[11px] text-amber-200 transition-colors"
          title="Enviar contexto ou prompt para sessão do Claude Code"
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              claudeStatus.available ? 'bg-emerald-400' : 'bg-amber-400'
            }`}
          />
          <Terminal className="w-3 h-3 text-amber-300" />
          <span>Claude Code</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('models')}
          className="hidden md:flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#141A26] hover:bg-[#1B2333] border border-[#232C3F] text-[11px] text-slate-200 transition-colors"
          title="Modelo ativo na Chatbar"
        >
          <Cpu className="w-3 h-3 text-indigo-400" />
          <span className="font-medium max-w-[120px] truncate">{activeModel?.name}</span>
          <span
            className={`ml-0.5 px-1 py-0.2 rounded text-[9px] font-semibold uppercase ${
              isLive
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
            }`}
          >
            {isLive ? 'Live' : 'Demo'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('usage')}
          className="hidden lg:flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#141A26] hover:bg-[#1B2333] border border-[#232C3F] text-[11px] font-mono text-slate-300 transition-colors"
          title="Ver painel de Consumo"
        >
          <span className="text-cyan-300">{totalTokens.toLocaleString()} tok</span>
          <span className="text-slate-600">·</span>
          <span className="text-emerald-300">${totalCost.toFixed(4)}</span>
        </button>

        {desktopBridge.isElectron && (
          <div className="flex items-center ml-1 border-l border-[#232C3F] pl-2 gap-0.5">
            <button
              type="button"
              onClick={() => void desktopBridge.minimizeWindow()}
              className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100 transition-colors"
              aria-label="Minimizar"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void handleToggleMaximize()}
              className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100 transition-colors"
              aria-label="Maximizar"
            >
              {isMaximized ? (
                <Copy className="w-3 h-3" />
              ) : (
                <Square className="w-3 h-3" />
              )}
            </button>
            <button
              type="button"
              onClick={() => void desktopBridge.closeWindow()}
              className="p-1.5 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 transition-colors"
              aria-label="Fechar"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
