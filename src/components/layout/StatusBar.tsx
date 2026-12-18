import {
  Activity,
  Brain,
  Cpu,
  GitBranch,
  Keyboard,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';
import { useIDEStore } from '../../store/useIDEStore';

interface StatusBarProps {
  onOpenShortcuts?: () => void;
}

export function StatusBar({ onOpenShortcuts }: StatusBarProps) {
  const models = useIDEStore((s) => s.models);
  const selectedModelId = useIDEStore((s) => s.selectedModelId);
  const usageRecords = useIDEStore((s) => s.usageRecords);
  const monthlyBudgetUsd = useIDEStore((s) => s.monthlyBudgetUsd);
  const runningWorkflowId = useIDEStore((s) => s.runningWorkflowId);
  const workflows = useIDEStore((s) => s.workflows);
  const brainConfig = useIDEStore((s) => s.brainConfig);
  const brainMemories = useIDEStore((s) => s.brainMemories);
  const claudeStatus = useIDEStore((s) => s.claudeStatus);
  const setActiveView = useIDEStore((s) => s.setActiveView);
  const setClaudeModalOpen = useIDEStore((s) => s.setClaudeModalOpen);

  const activeModel = models.find((m) => m.id === selectedModelId) || models[0];
  const runningWf = workflows.find((w) => w.id === runningWorkflowId);

  const totalCost = usageRecords.reduce((acc, r) => acc + r.costUsd, 0);
  const totalTokens = usageRecords.reduce(
    (acc, r) => acc + r.inputTokens + r.outputTokens,
    0
  );
  const savedTokens = usageRecords.reduce((acc, r) => acc + (r.savedTokens || 0), 0);
  const budgetPct = Math.min(100, Math.round((totalCost / monthlyBudgetUsd) * 100));

  return (
    <footer className="h-[26px] bg-[#0D1119] border-t border-[#232C3F] px-3 flex items-center justify-between text-[11px] text-slate-400 select-none shrink-0 gap-2 overflow-hidden">
      <div className="flex items-center gap-3 min-w-0">
        <span className="flex items-center gap-1.5 text-indigo-300 font-medium shrink-0">
          <Sparkles className="w-3 h-3" />
          Synapse Studio
        </span>

        {runningWf ? (
          <span className="flex items-center gap-1.5 text-cyan-300 truncate">
            <GitBranch className="w-3 h-3 animate-spin shrink-0" />
            Executando: {runningWf.name}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setActiveView('workflows')}
            className="hidden sm:inline hover:text-slate-200 transition-colors shrink-0"
          >
            {workflows.length} workflows
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveView('brain')}
          className={`flex items-center gap-1 hover:text-purple-200 transition-colors shrink-0 ${
            brainConfig.enabled ? 'text-purple-300' : 'text-slate-500'
          }`}
          title="Cérebro Synapse (Ctrl+6)"
        >
          <Brain className="w-3 h-3" />
          <span>
            Cérebro {brainConfig.enabled ? `ON (${brainMemories.length})` : 'OFF'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setClaudeModalOpen(true)}
          className="hidden md:flex items-center gap-1 text-amber-300/90 hover:text-amber-200 transition-colors shrink-0"
          title="Ponte Claude Code"
        >
          <Terminal className="w-3 h-3" />
          <span>
            {claudeStatus.available
              ? `Claude v${claudeStatus.version || 'CLI'}`
              : 'Claude Code'}
          </span>
        </button>
      </div>

      <div className="flex items-center gap-3 font-mono shrink-0">
        {savedTokens > 0 && (
          <button
            type="button"
            onClick={() => setActiveView('usage')}
            className="hidden lg:flex items-center gap-1 text-amber-300 hover:text-amber-200"
            title="Tokens economizados via Cache + Auto-Router + Trim"
          >
            <Zap className="w-3 h-3" />
            <span>-{savedTokens.toLocaleString()} tok</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveView('models')}
          className="flex items-center gap-1.5 hover:text-slate-100 transition-colors"
        >
          <Cpu className="w-3 h-3 text-indigo-400" />
          <span className="max-w-[130px] truncate">{activeModel?.name}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('usage')}
          className="hidden sm:flex items-center gap-1.5 hover:text-slate-100 transition-colors"
        >
          <Activity className="w-3 h-3 text-emerald-400" />
          <span>{totalTokens.toLocaleString()} tok</span>
          <span>·</span>
          <span>
            ${totalCost.toFixed(4)} ({budgetPct}%)
          </span>
        </button>

        {onOpenShortcuts && (
          <button
            type="button"
            onClick={onOpenShortcuts}
            className="flex items-center gap-1 text-slate-400 hover:text-cyan-300 transition-colors"
            title="Atalhos & Dicas Rápidas (Ctrl+/)"
          >
            <Keyboard className="w-3 h-3" />
            <span className="hidden md:inline">Ctrl+/</span>
          </button>
        )}
      </div>
    </footer>
  );
}
