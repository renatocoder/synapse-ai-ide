import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BookOpen,
  Bot,
  Brain,
  Calendar,
  FileCode2,
  GitBranch,
  Keyboard,
  MessageSquare,
  Play,
  Radar,
  RefreshCw,
  Search,
  Terminal,
} from 'lucide-react';
import { useIDEStore } from '../../store/useIDEStore';
import { useVaultStore } from '../../store/useVaultStore';
import type { ActiveView } from '../../types/ide';

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  hint: string;
  icon: typeof Search;
  action: () => void;
}

interface CommandPaletteProps {
  onOpenShortcuts?: () => void;
}

export function CommandPalette({ onOpenShortcuts }: CommandPaletteProps) {
  const open = useIDEStore((s) => s.commandPaletteOpen);
  const setOpen = useIDEStore((s) => s.setCommandPaletteOpen);
  const setActiveView = useIDEStore((s) => s.setActiveView);
  const workflows = useIDEStore((s) => s.workflows);
  const selectWorkflow = useIDEStore((s) => s.selectWorkflow);
  const runWorkflow = useIDEStore((s) => s.runWorkflow);
  const models = useIDEStore((s) => s.models);
  const selectModel = useIDEStore((s) => s.selectModel);
  const files = useIDEStore((s) => s.files);
  const openFile = useIDEStore((s) => s.openFile);
  const setClaudeModalOpen = useIDEStore((s) => s.setClaudeModalOpen);
  const syncBrainAllAIs = useIDEStore((s) => s.syncBrainAllAIs);
  const detectAllBridges = useIDEStore((s) => s.detectAllBridges);

  const vaultNotes = useVaultStore((s) => s.notes);
  const selectVaultNote = useVaultStore((s) => s.selectNote);
  const openTodayDailyNote = useVaultStore((s) => s.openTodayDailyNote);

  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const viewItems: Array<{
      id: ActiveView;
      label: string;
      hint: string;
      icon: typeof Search;
    }> = [
      {
        id: 'studio',
        label: 'Ir para Studio & Chatbar Central',
        hint: 'Ctrl+1',
        icon: MessageSquare,
      },
      {
        id: 'workflows',
        label: 'Ir para Canvas de Workflows',
        hint: 'Ctrl+2',
        icon: GitBranch,
      },
      {
        id: 'models',
        label: 'Ir para Ponte Universal de IAs & Modelos',
        hint: 'Ctrl+3',
        icon: Bot,
      },
      {
        id: 'usage',
        label: 'Ir para Dashboard de Consumo & Economia',
        hint: 'Ctrl+4',
        icon: Activity,
      },
      {
        id: 'editor',
        label: 'Ir para Editor de Prompts & Código',
        hint: 'Ctrl+5',
        icon: FileCode2,
      },
      {
        id: 'brain',
        label: 'Ir para Cérebro Synapse (Memória & RAG)',
        hint: 'Ctrl+6',
        icon: Brain,
      },
      {
        id: 'vault',
        label: 'Ir para Obsidian Vault & Grafo de Conhecimento',
        hint: 'Ctrl+7',
        icon: BookOpen,
      },
    ];

    const quickActions: PaletteItem[] = [
      {
        id: 'action-claude-handoff',
        group: 'Ações Rápidas',
        label: 'Enviar para Sessão do Claude Code',
        hint: 'CLI Bridge',
        icon: Terminal,
        action: () => setClaudeModalOpen(true),
      },
      {
        id: 'action-sync-brain-all',
        group: 'Ações Rápidas',
        label: 'Sincronizar Cérebro (CLAUDE.md + AGENTS.md + GEMINI.md)',
        hint: 'Multi-AI Sync',
        icon: RefreshCw,
        action: () => {
          void syncBrainAllAIs();
        },
      },
      {
        id: 'action-detect-clis',
        group: 'Ações Rápidas',
        label: 'Detectar CLIs Locais (Claude, Codex, Gemini, Ollama)',
        hint: 'Ponte Local',
        icon: Radar,
        action: () => {
          void detectAllBridges();
          setActiveView('models');
        },
      },
      {
        id: 'action-daily-note',
        group: 'Obsidian Vault',
        label: 'Abrir / Criar Nota Diária de Hoje',
        hint: 'Daily Note',
        icon: Calendar,
        action: () => {
          openTodayDailyNote();
          setActiveView('vault');
        },
      },
      ...(onOpenShortcuts
        ? [
            {
              id: 'action-shortcuts',
              group: 'Ajuda',
              label: 'Ver Atalhos de Teclado & Dicas Rápidas',
              hint: 'Ctrl+/',
              icon: Keyboard,
              action: () => onOpenShortcuts(),
            },
          ]
        : []),
    ];

    return [
      ...viewItems.map((v) => ({
        id: `view-${v.id}`,
        group: 'Navegação',
        label: v.label,
        hint: v.hint,
        icon: v.icon,
        action: () => setActiveView(v.id),
      })),
      ...quickActions,
      ...vaultNotes.map((note) => ({
        id: `vault-${note.id}`,
        group: 'Obsidian Vault',
        label: `Nota: [[${note.title}]]`,
        hint: note.folder,
        icon: BookOpen,
        action: () => {
          selectVaultNote(note.id);
          setActiveView('vault');
        },
      })),
      ...workflows.map((wf) => ({
        id: `wf-run-${wf.id}`,
        group: 'Workflows',
        label: `Executar: ${wf.name}`,
        hint: `${wf.nodes.length} nós`,
        icon: Play,
        action: () => {
          selectWorkflow(wf.id);
          setActiveView('workflows');
          void runWorkflow(wf.id);
        },
      })),
      ...models
        .filter((m) => m.enabled)
        .map((m) => ({
          id: `model-${m.id}`,
          group: 'Selecionar Modelo',
          label: m.name,
          hint: m.providerId.toUpperCase(),
          icon: Bot,
          action: () => selectModel(m.id),
        })),
      ...files.map((f) => ({
        id: `file-${f.id}`,
        group: 'Arquivos',
        label: f.path,
        hint: f.language,
        icon: FileCode2,
        action: () => openFile(f.id),
      })),
    ];
  }, [
    workflows,
    models,
    files,
    vaultNotes,
    setActiveView,
    selectWorkflow,
    runWorkflow,
    selectModel,
    openFile,
    setClaudeModalOpen,
    syncBrainAllAIs,
    detectAllBridges,
    selectVaultNote,
    openTodayDailyNote,
    onOpenShortcuts,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 16);
    return items
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q) ||
          item.hint.toLowerCase().includes(q)
      )
      .slice(0, 16);
  }, [items, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center pt-[12vh] px-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-xl bg-[#111620] border border-[#2B364D] rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[#232C3F]">
          <Search className="w-4 h-4 text-indigo-400 shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setOpen(false);
              if (e.key === 'Enter' && filtered[0]) {
                filtered[0].action();
                setOpen(false);
              }
            }}
            placeholder="Buscar workflows, notas do Vault, modelos de IA, arquivos ou ações..."
            className="w-full bg-transparent text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
          />
          <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#0B0E14] text-slate-400 border border-[#232C3F]">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto py-1.5">
          {filtered.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-slate-500">
              Nenhum comando encontrado.
            </div>
          ) : (
            filtered.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    item.action();
                    setOpen(false);
                  }}
                  className="w-full px-4 py-2 flex items-center justify-between hover:bg-[#1B2333] text-left transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 text-indigo-400 shrink-0" />
                    <span className="text-xs text-slate-100 truncate">{item.label}</span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-500 ml-3 shrink-0">
                    {item.group} · {item.hint}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
