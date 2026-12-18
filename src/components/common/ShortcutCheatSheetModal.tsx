import { useEffect } from 'react';
import {
  AtSign,
  Database,
  Keyboard,
  Play,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';

export interface ShortcutCheatSheetModalProps {
  open: boolean;
  onClose: () => void;
}

interface ShortcutEntry {
  keys: string[];
  label: string;
  detail: string;
}

interface PowerTip {
  id: string;
  badge: string;
  title: string;
  description: string;
  icon: typeof Sparkles;
  accentClass: string;
  badgeClass: string;
  spanFull?: boolean;
}

const NAVIGATION_SHORTCUTS: ShortcutEntry[] = [
  { keys: ['Ctrl', '1'], label: 'Studio', detail: 'Chatbar Central' },
  { keys: ['Ctrl', '2'], label: 'Workflows', detail: 'Canvas Visual' },
  { keys: ['Ctrl', '3'], label: 'IAs & Modelos', detail: 'Catálogo e APIs' },
  { keys: ['Ctrl', '4'], label: 'Consumo', detail: 'Tokens e Custos' },
  { keys: ['Ctrl', '5'], label: 'Editor', detail: 'Prompts e Código' },
  { keys: ['Ctrl', '6'], label: 'Cérebro', detail: 'Memória e Contexto' },
];

const WORKSPACE_SHORTCUTS: ShortcutEntry[] = [
  { keys: ['Ctrl', 'K'], label: 'Command Palette', detail: 'Busca rápida global' },
  { keys: ['Ctrl', 'B'], label: 'Sidebar', detail: 'Mostrar / ocultar painel' },
  { keys: ['Ctrl', 'L'], label: 'Chatbar Acoplada', detail: 'Alternar chat lateral' },
  { keys: ['Ctrl', 'S'], label: 'Salvar Arquivo', detail: 'Gravar edição atual' },
  { keys: ['Ctrl', '/'], label: 'Atalhos & Dicas', detail: 'Abrir este guia' },
  { keys: ['Esc'], label: 'Fechar Sobreposição', detail: 'Modais e palettes' },
];

const POWER_TIPS: PowerTip[] = [
  {
    id: 'slash-run',
    badge: '/run',
    title: 'Execução via Chat',
    description:
      'Digite /run <nome> na Chatbar Central para disparar workflows visuais sem sair da conversa.',
    icon: Play,
    accentClass: 'text-indigo-400',
    badgeClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  },
  {
    id: 'at-file',
    badge: '@arquivo',
    title: 'Menção de Arquivos',
    description:
      'Use @caminho/arquivo no prompt para injetar código e especificações do workspace automaticamente.',
    icon: AtSign,
    accentClass: 'text-cyan-400',
    badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  },
  {
    id: 'auto-router',
    badge: 'Auto-Router',
    title: 'Roteamento Inteligente',
    description:
      'Seleciona automaticamente o modelo ideal (velocidade, raciocínio ou código) conforme a intenção do prompt.',
    icon: Sparkles,
    accentClass: 'text-emerald-400',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  {
    id: 'zero-cache',
    badge: 'Cache $0',
    title: 'Respostas Instantâneas',
    description:
      'Consultas idênticas são atendidas direto do cache local com latência mínima e custo $0,00.',
    icon: Database,
    accentClass: 'text-amber-400',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  {
    id: 'claude-handoff',
    badge: 'Claude Code Handoff',
    title: 'Continuidade no Terminal',
    description:
      'Exporte contexto do Cérebro, prompts refinados e decisões do workspace direto para o Claude Code (CLAUDE.md / CLI) e continue implementações autônomas sem retrabalho.',
    icon: Terminal,
    accentClass: 'text-indigo-300',
    badgeClass: 'bg-indigo-500/15 text-cyan-300 border-cyan-500/30',
    spanFull: true,
  },
];

function KeyCap({ label }: { label: string }) {
  return (
    <kbd className="inline-flex min-w-[24px] items-center justify-center rounded-md bg-[#0B0E14] px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-200 border border-[#232C3F] shadow-[inset_0_-1px_0_rgba(255,255,255,0.06)]">
      {label}
    </kbd>
  );
}

function ShortcutList({ title, items }: { title: string; items: ShortcutEntry[] }) {
  return (
    <div className="rounded-xl bg-[#161C29] border border-[#232C3F] p-4">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-3">
        {title}
      </h3>
      <ul className="space-y-2">
        {items.map((item) => (
          <li
            key={`${item.keys.join('+')}-${item.label}`}
            className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 hover:bg-[#1B2333]/70 transition-colors"
          >
            <div className="min-w-0">
              <span className="text-xs font-medium text-slate-100">{item.label}</span>
              <span className="ml-2 text-[11px] text-slate-500">{item.detail}</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {item.keys.map((key, idx) => (
                <span key={`${key}-${idx}`} className="flex items-center gap-1">
                  {idx > 0 ? <span className="text-[10px] text-slate-600">+</span> : null}
                  <KeyCap label={key} />
                </span>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ShortcutCheatSheetModal({ open, onClose }: ShortcutCheatSheetModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="synapse-shortcuts-title"
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl bg-[#111620] border border-[#232C3F] shadow-[0_24px_64px_-12px_rgba(0,0,0,0.85),0_0_32px_-10px_rgba(99,102,241,0.28)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#232C3F] bg-[#111620]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400">
              <Keyboard className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="synapse-shortcuts-title"
                className="text-sm font-semibold text-slate-100 truncate"
              >
                Atalhos &amp; Dicas Rápidas — Synapse AI IDE
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Navegue entre telas, workflows e recursos avançados direto pelo teclado
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <KeyCap label="ESC" />
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar modal de atalhos"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-[#161C29] hover:text-slate-100 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-5 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <ShortcutList title="Navegação (Ctrl+1..6)" items={NAVIGATION_SHORTCUTS} />
            <ShortcutList title="Comandos & Interface" items={WORKSPACE_SHORTCUTS} />
          </div>

          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Dicas Rápidas de Produtividade
              </h3>
              <span className="text-[10px] font-mono text-cyan-400/90">
                Power-User Toolkit
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {POWER_TIPS.map((tip) => {
                const Icon = tip.icon;
                return (
                  <div
                    key={tip.id}
                    className={`rounded-xl bg-[#161C29] border border-[#232C3F] hover:border-indigo-500/35 p-3.5 transition-colors ${
                      tip.spanFull ? 'md:col-span-2' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1.5">
                      <Icon className={`h-3.5 w-3.5 shrink-0 ${tip.accentClass}`} />
                      <span
                        className={`inline-flex items-center rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-medium ${tip.badgeClass}`}
                      >
                        {tip.badge}
                      </span>
                      <span className="text-xs font-semibold text-slate-100 truncate">
                        {tip.title}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      {tip.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 px-5 py-3 bg-[#0B0E14] border-t border-[#232C3F]">
          <p className="text-[11px] text-slate-500">
            Dica: pressione <span className="font-mono text-slate-300">Ctrl+/</span> a qualquer momento para reabrir este painel. No macOS, use <span className="font-mono text-slate-300">⌘</span>.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg bg-[#161C29] hover:bg-[#1B2333] border border-[#232C3F] px-3.5 py-1.5 text-xs font-medium text-slate-200 transition-colors"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
