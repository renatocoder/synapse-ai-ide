import {
  Activity,
  BookOpen,
  Bot,
  Brain,
  FileCode2,
  GitBranch,
  MessageSquare,
  PanelLeft,
} from 'lucide-react';
import { useIDEStore } from '../../store/useIDEStore';
import type { ActiveView } from '../../types/ide';

const NAV_ITEMS: Array<{
  id: ActiveView;
  label: string;
  shortcut: string;
  icon: typeof MessageSquare;
}> = [
  { id: 'studio', label: 'Studio & Chatbar', shortcut: 'Ctrl+1', icon: MessageSquare },
  { id: 'workflows', label: 'Workflows', shortcut: 'Ctrl+2', icon: GitBranch },
  { id: 'models', label: 'IAs & Modelos', shortcut: 'Ctrl+3', icon: Bot },
  { id: 'usage', label: 'Consumo', shortcut: 'Ctrl+4', icon: Activity },
  { id: 'editor', label: 'Editor & Prompts', shortcut: 'Ctrl+5', icon: FileCode2 },
  { id: 'brain', label: 'Cérebro Synapse', shortcut: 'Ctrl+6', icon: Brain },
  { id: 'vault', label: 'Obsidian Vault', shortcut: 'Ctrl+7', icon: BookOpen },
];

export function ActivityBar() {
  const activeView = useIDEStore((s) => s.activeView);
  const sidebarOpen = useIDEStore((s) => s.sidebarOpen);
  const runningWorkflowId = useIDEStore((s) => s.runningWorkflowId);
  const brainEnabled = useIDEStore((s) => s.brainConfig.enabled);
  const setActiveView = useIDEStore((s) => s.setActiveView);
  const toggleSidebar = useIDEStore((s) => s.toggleSidebar);

  return (
    <aside className="w-13 bg-[#0D1119] border-r border-[#232C3F] flex flex-col items-center justify-between py-2.5 px-1.5 shrink-0 select-none">
      <div className="flex flex-col items-center gap-1.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              title={`${item.label} (${item.shortcut})`}
              className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition-all ${
                active
                  ? item.id === 'brain'
                    ? 'bg-purple-500/20 text-purple-300 border border-purple-500/45 shadow-sm shadow-purple-500/20'
                    : item.id === 'vault'
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/45 shadow-sm shadow-cyan-500/20'
                    : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 shadow-sm shadow-indigo-500/20'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-[#161C29] border border-transparent'
              }`}
            >
              <Icon className="w-[18px] h-[18px]" />
              {item.id === 'workflows' && runningWorkflowId && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
              )}
              {item.id === 'brain' && brainEnabled && (
                <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-purple-400" />
              )}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={toggleSidebar}
        title="Alternar Explorer (Ctrl+B)"
        className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
          sidebarOpen
            ? 'text-slate-200 bg-[#161C29] border border-[#232C3F]'
            : 'text-slate-500 hover:text-slate-200 hover:bg-[#161C29]'
        }`}
      >
        <PanelLeft className="w-[18px] h-[18px]" />
      </button>
    </aside>
  );
}
