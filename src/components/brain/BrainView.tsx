import { useMemo, useState } from 'react';
import {
  Brain,
  Check,
  Coins,
  Database,
  Edit3,
  FileCode2,
  FileText,
  Flame,
  Loader2,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { retrieveBrainContext } from '../../services/brainEngine';
import { useIDEStore } from '../../store/useIDEStore';
import { useVaultStore } from '../../store/useVaultStore';
import type { BrainCategory, BrainMemoryItem } from '../../types/ide';

const CATEGORY_META: Record<
  BrainCategory,
  { label: string; badge: string }
> = {
  rule: {
    label: 'Regra',
    badge: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  },
  architecture: {
    label: 'Arquitetura',
    badge: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  },
  fact: {
    label: 'Fato',
    badge: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  },
  preference: {
    label: 'Preferência',
    badge: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  },
  learning: {
    label: 'Aprendizado',
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
};

const ALL_CATEGORIES: BrainCategory[] = [
  'rule',
  'architecture',
  'fact',
  'preference',
  'learning',
];

export function BrainView() {
  const brainMemories = useIDEStore((s) => s.brainMemories);
  const brainConfig = useIDEStore((s) => s.brainConfig);
  const cacheEntryCount = useIDEStore((s) => s.cacheEntryCount);
  const files = useIDEStore((s) => s.files);
  const usageRecords = useIDEStore((s) => s.usageRecords);

  const addBrainMemory = useIDEStore((s) => s.addBrainMemory);
  const updateBrainMemory = useIDEStore((s) => s.updateBrainMemory);
  const deleteBrainMemory = useIDEStore((s) => s.deleteBrainMemory);
  const togglePinBrainMemory = useIDEStore((s) => s.togglePinBrainMemory);
  const updateBrainConfig = useIDEStore((s) => s.updateBrainConfig);
  const clearResponseCache = useIDEStore((s) => s.clearResponseCache);
  const syncBrainAllAIs = useIDEStore((s) => s.syncBrainAllAIs);
  const vaultNotes = useVaultStore((s) => s.notes);

  // Sync / Cache feedback banner
  const [syncingMd, setSyncingMd] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(
    null
  );

  // Live Recall Preview
  const [recallQuery, setRecallQuery] = useState(
    'segurança arquitetura workflows economia tokens'
  );
  const [showRawPrompt, setShowRawPrompt] = useState(false);

  // Memory filtering & CRUD
  const [categoryFilter, setCategoryFilter] = useState<'all' | BrainCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showNewForm, setShowNewForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<BrainCategory>('rule');
  const [newContent, setNewContent] = useState('');
  const [newTags, setNewTags] = useState('');
  const [newPinned, setNewPinned] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState<BrainCategory>('rule');
  const [editContent, setEditContent] = useState('');
  const [editTags, setEditTags] = useState('');

  const stats = useMemo(() => {
    const pinnedCount = brainMemories.filter((m) => m.pinned).length;
    let savedTokens = 0;
    let savedCostUsd = 0;
    let cacheHits = 0;
    for (const r of usageRecords) {
      savedTokens += r.savedTokens || 0;
      savedCostUsd += r.savedCostUsd || 0;
      if (r.cached) cacheHits += 1;
    }
    return {
      totalMemories: brainMemories.length,
      pinnedCount,
      savedTokens,
      savedCostUsd,
      cacheHits,
    };
  }, [brainMemories, usageRecords]);

  const recallResult = useMemo(() => {
    return retrieveBrainContext(
      recallQuery,
      brainMemories,
      files,
      {
        ...brainConfig,
        enabled: true,
      },
      vaultNotes
    );
  }, [recallQuery, brainMemories, files, brainConfig, vaultNotes]);

  const filteredMemories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...brainMemories]
      .filter((m) => {
        if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
        if (!q) return true;
        return (
          m.title.toLowerCase().includes(q) ||
          m.content.toLowerCase().includes(q) ||
          m.tags.some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [brainMemories, categoryFilter, searchQuery]);

  const showTempFeedback = (type: 'ok' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  };

  const handleSyncClaudeMd = async () => {
    setSyncingMd(true);
    const res = await syncBrainAllAIs();
    setSyncingMd(false);
    if (res.ok) {
      const syncedNames = res.files
        .filter((f) => f.ok)
        .map((f) => f.name)
        .join(', ');
      showTempFeedback(
        'ok',
        `Cérebro & Vault sincronizados em ${syncedNames || 'CLAUDE.md, AGENTS.md, GEMINI.md'} (${brainMemories.length} memórias · ${vaultNotes.length} notas).`
      );
    } else {
      showTempFeedback(
        'error',
        res.error || 'Não foi possível sincronizar CLAUDE.md / AGENTS.md / GEMINI.md.'
      );
    }
  };

  const handleClearCache = () => {
    clearResponseCache();
    showTempFeedback('ok', 'Cache local de respostas limpo com sucesso.');
  };

  const handleCreateMemory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim()) return;
    addBrainMemory({
      title: newTitle,
      category: newCategory,
      content: newContent,
      tags: newTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      pinned: newPinned,
    });
    setNewTitle('');
    setNewContent('');
    setNewTags('');
    setNewPinned(false);
    setShowNewForm(false);
    showTempFeedback('ok', 'Nova memória adicionada ao Cérebro Synapse.');
  };

  const startEditing = (mem: BrainMemoryItem) => {
    setEditingId(mem.id);
    setEditTitle(mem.title);
    setEditCategory(mem.category);
    setEditContent(mem.content);
    setEditTags(mem.tags.join(', '));
  };

  const saveEdit = (id: string) => {
    if (!editTitle.trim() || !editContent.trim()) return;
    updateBrainMemory(id, {
      title: editTitle.trim(),
      category: editCategory,
      content: editContent.trim(),
      tags: editTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    });
    setEditingId(null);
  };

  const recallBudgetPct = Math.min(
    100,
    Math.round((recallResult.estimatedTokens / Math.max(1, brainConfig.maxInjectedTokens)) * 100)
  );

  return (
    <div className="h-full overflow-y-auto bg-[#0B0E14] px-6 py-6 pb-28">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between flex-wrap gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-purple-500/25 to-indigo-500/25 border border-purple-500/40 flex items-center justify-center shrink-0">
              <Brain className="w-5 h-5 text-purple-300" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl font-semibold text-slate-100">
                  Cérebro Synapse
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                    brainConfig.enabled
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      brainConfig.enabled ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
                    }`}
                  />
                  {brainConfig.enabled ? 'ATIVO · RAG + ECONOMIA' : 'PAUSADO'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Memória persistente com orçamento estrito de tokens, Auto-Router econômico, Cache Local ($0 em hits) e sincronização com <code className="text-cyan-300 font-mono">CLAUDE.md</code>.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={syncingMd}
              onClick={() => void handleSyncClaudeMd()}
              className="px-3 py-1.5 rounded-lg bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/40 text-xs font-medium text-purple-200 flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              {syncingMd ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>Sincronizar CLAUDE.md / AGENTS.md / GEMINI.md</span>
            </button>

            <button
              type="button"
              onClick={handleClearCache}
              className="px-3 py-1.5 rounded-lg bg-[#161C29] hover:bg-rose-500/15 border border-[#232C3F] hover:border-rose-500/40 text-xs text-slate-300 hover:text-rose-200 flex items-center gap-1.5 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Limpar Cache ({cacheEntryCount})</span>
            </button>
          </div>
        </div>

        {/* Feedback Toast */}
        {feedback && (
          <div
            className={`px-4 py-2.5 rounded-xl border text-xs flex items-center justify-between ${
              feedback.type === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="opacity-70 hover:opacity-100 ml-3"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Live Brain Stats Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-2xl bg-[#111620] border border-[#232C3F]">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Memórias Ativas</span>
              <Brain className="w-4 h-4 text-purple-400" />
            </div>
            <div className="mt-2 text-2xl font-semibold font-mono text-slate-100">
              {stats.totalMemories}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Injetadas sob demanda via TF-IDF
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#111620] border border-[#232C3F]">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Fixadas (Pinned)</span>
              <Pin className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="mt-2 text-2xl font-semibold font-mono text-cyan-300">
              {stats.pinnedCount}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Prioridade máxima no orçamento
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#111620] border border-[#232C3F]">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Tokens Economizados</span>
              <Zap className="w-4 h-4 text-amber-400" />
            </div>
            <div className="mt-2 text-2xl font-semibold font-mono text-amber-300">
              {stats.savedTokens.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Cache ({stats.cacheHits} hits) + Trim histórico
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#111620] border border-[#232C3F]">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Dinheiro Poupado</span>
              <Coins className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="mt-2 text-2xl font-semibold font-mono text-emerald-300">
              ${stats.savedCostUsd.toFixed(4)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Economia acumulada (USD)
            </div>
          </div>
        </div>

        {/* Painel de Controle Cognitivo & Economia de Tokens */}
        <div className="p-5 rounded-2xl bg-[#111620] border border-[#232C3F] space-y-5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-400" />
              Painel de Controle Cognitivo & Economia de Tokens
            </h2>
            <span className="text-[11px] font-mono text-slate-400">
              Cache em memória: {cacheEntryCount}/100 entradas (TTL 24h)
            </span>
          </div>

          {/* 4 Toggles */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[
              {
                key: 'enabled' as const,
                title: 'Cérebro Ativo (Injeção RAG)',
                desc: 'Recupera apenas memórias e trechos relevantes dentro do orçamento de tokens.',
                accent: 'purple',
              },
              {
                key: 'autoLearn' as const,
                title: 'Auto-Aprender (extrair regras do chat)',
                desc: 'Detecta diretivas ("sempre", "nunca", "regra:", "decisão:", "stack:") automaticamente.',
                accent: 'indigo',
              },
              {
                key: 'autoRouteCost' as const,
                title: 'Auto-Router Econômico',
                desc: 'Escolhe modelo barato/local (Ollama/Flash) para tarefas simples e frontier para complexas.',
                accent: 'cyan',
              },
              {
                key: 'cacheEnabled' as const,
                title: 'Cache Local de Respostas ($0 em hits)',
                desc: 'Retorna respostas determinísticas em ~4ms com custo $0 para prompts repetidos.',
                accent: 'emerald',
              },
            ].map((item) => {
              const checked = brainConfig[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => updateBrainConfig({ [item.key]: !checked })}
                  className={`p-3.5 rounded-xl border text-left flex items-start justify-between gap-3 transition-all ${
                    checked
                      ? 'bg-[#161C29] border-indigo-500/45'
                      : 'bg-[#0D1119] border-[#232C3F] opacity-80 hover:opacity-100'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-100">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                      {item.desc}
                    </div>
                  </div>
                  <div
                    className={`w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 mt-0.5 ${
                      checked ? 'bg-indigo-500' : 'bg-slate-700'
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                        checked ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* 3 Sliders */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-[#232C3F]/80">
            <div className="p-3 rounded-xl bg-[#0D1119] border border-[#232C3F] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300 font-medium">
                  Orçamento de Tokens do Cérebro
                </span>
                <span className="font-mono text-purple-300 font-semibold">
                  {brainConfig.maxInjectedTokens} tok
                </span>
              </div>
              <input
                type="range"
                min={150}
                max={2000}
                step={50}
                value={brainConfig.maxInjectedTokens}
                onChange={(e) =>
                  updateBrainConfig({ maxInjectedTokens: Number(e.target.value) })
                }
                className="w-full accent-purple-500"
              />
              <div className="flex justify-between text-[10px] font-mono text-slate-500">
                <span>150 (ultra enxuto)</span>
                <span>2000 (rico)</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#0D1119] border border-[#232C3F] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300 font-medium">Top-K Memórias</span>
                <span className="font-mono text-cyan-300 font-semibold">
                  {brainConfig.topK} itens
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={12}
                step={1}
                value={brainConfig.topK}
                onChange={(e) =>
                  updateBrainConfig({ topK: Number(e.target.value) })
                }
                className="w-full accent-cyan-500"
              />
              <div className="flex justify-between text-[10px] font-mono text-slate-500">
                <span>1 memória</span>
                <span>12 memórias</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#0D1119] border border-[#232C3F] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300 font-medium">
                  Janela Econômica de Histórico
                </span>
                <span className="font-mono text-emerald-300 font-semibold">
                  {brainConfig.economicHistoryLimit} msgs
                </span>
              </div>
              <input
                type="range"
                min={2}
                max={16}
                step={1}
                value={brainConfig.economicHistoryLimit}
                onChange={(e) =>
                  updateBrainConfig({
                    economicHistoryLimit: Number(e.target.value),
                  })
                }
                className="w-full accent-emerald-500"
              />
              <div className="flex justify-between text-[10px] font-mono text-slate-500">
                <span>2 (máx. economia)</span>
                <span>16 turnos</span>
              </div>
            </div>
          </div>
        </div>

        {/* Live Recall Preview */}
        <div className="p-5 rounded-2xl bg-[#111620] border border-[#232C3F] space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <Database className="w-4 h-4 text-cyan-400" />
                Testador de Recuperação do Cérebro (Live Recall Preview)
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Digite qualquer consulta para inspecionar exatamente quais memórias e trechos de arquivos serão injetados no prompt.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-[11px] font-mono text-cyan-300">
                ~{recallResult.estimatedTokens} / {brainConfig.maxInjectedTokens} tok ({recallBudgetPct}%)
              </span>
              <button
                type="button"
                onClick={() => setShowRawPrompt((v) => !v)}
                className="px-2.5 py-1 rounded-lg bg-[#161C29] hover:bg-[#1E2738] border border-[#232C3F] text-[11px] text-slate-300"
              >
                {showRawPrompt ? 'Ocultar Prompt' : 'Ver Prompt Injetado'}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={recallQuery}
                onChange={(e) => setRecallQuery(e.target.value)}
                placeholder="Ex.: como otimizar custos RAG com Claude Code e segurança OWASP?"
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0B0E14] border border-[#232C3F] focus:border-cyan-500/60 text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
              />
            </div>
            {['segurança OWASP', 'CLAUDE.md', 'router economia', 'RAG score'].map(
              (preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setRecallQuery(preset)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#161C29] hover:bg-[#1E2738] border border-[#232C3F] text-[11px] text-slate-300"
                >
                  {preset}
                </button>
              )
            )}
          </div>

          {/* Budget progress bar */}
          <div className="h-1.5 w-full rounded-full bg-[#0B0E14] overflow-hidden border border-[#232C3F]">
            <div
              className="h-full bg-gradient-to-r from-purple-500 to-cyan-400 transition-all"
              style={{ width: `${Math.max(2, recallBudgetPct)}%` }}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {/* Retrieved Memories */}
            <div className="p-3 rounded-xl bg-[#0B0E14] border border-[#232C3F] space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-purple-300 flex items-center justify-between">
                <span>Memórias Selecionadas ({recallResult.memories.length})</span>
                <Brain className="w-3.5 h-3.5" />
              </div>
              {recallResult.memories.length === 0 ? (
                <div className="text-xs text-slate-500 py-2">
                  Nenhuma memória correspondente à consulta.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {recallResult.memories.map((m) => (
                    <div
                      key={m.id}
                      className="p-2 rounded-lg bg-[#111620] border border-[#232C3F] text-xs"
                    >
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {m.pinned && <Pin className="w-3 h-3 text-cyan-400 shrink-0" />}
                        <span className="font-medium text-slate-100">{m.title}</span>
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded border font-semibold uppercase ${CATEGORY_META[m.category].badge}`}
                        >
                          {CATEGORY_META[m.category].label}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                        {m.content}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Retrieved File & Vault Snippets */}
            <div className="p-3 rounded-xl bg-[#0B0E14] border border-[#232C3F] space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300 flex items-center justify-between">
                <span>
                  Workspace & Obsidian Vault (
                  {recallResult.fileSnippets.length +
                    (recallResult.vaultSnippets?.length || 0)}
                  )
                </span>
                <FileCode2 className="w-3.5 h-3.5" />
              </div>
              {recallResult.fileSnippets.length === 0 &&
              (!recallResult.vaultSnippets || recallResult.vaultSnippets.length === 0) ? (
                <div className="text-xs text-slate-500 py-2">
                  Nenhum trecho de arquivo ou nota do Vault atingiu relevância mínima para esta consulta.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {recallResult.vaultSnippets?.map((vSnip, idx) => (
                    <div
                      key={`vault-${vSnip.noteId}-${idx}`}
                      className="p-2 rounded-lg bg-[#111620] border border-purple-500/30 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-purple-300 truncate flex items-center gap-1.5">
                          <FileText className="w-3 h-3 shrink-0" />
                          Vault: [[{vSnip.title}]]
                        </span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-200 border border-purple-500/30 shrink-0">
                          score {vSnip.score.toFixed(2)}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 line-clamp-3 font-mono whitespace-pre-wrap">
                        {vSnip.snippet}
                      </p>
                    </div>
                  ))}
                  {recallResult.fileSnippets.map((snip, idx) => (
                    <div
                      key={`${snip.fileId}-${idx}`}
                      className="p-2 rounded-lg bg-[#111620] border border-[#232C3F] text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-cyan-300 truncate flex items-center gap-1.5">
                          <FileText className="w-3 h-3 shrink-0" />
                          {snip.filePath}
                        </span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-200 border border-cyan-500/30 shrink-0">
                          score {snip.score.toFixed(2)}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 line-clamp-3 font-mono whitespace-pre-wrap">
                        {snip.snippet}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {showRawPrompt && (
            <div className="p-3 rounded-xl bg-[#0B0E14] border border-purple-500/30">
              <div className="text-[10px] font-mono uppercase text-purple-300 mb-1.5">
                Bloco exato injetado no System Prompt (~{recallResult.estimatedTokens} tokens)
              </div>
              <pre className="text-[11px] font-mono text-slate-300 whitespace-pre-wrap max-h-56 overflow-y-auto">
                {recallResult.injectedPrompt || '(vazio)'}
              </pre>
            </div>
          )}
        </div>

        {/* Gestão de Memórias */}
        <div className="rounded-2xl bg-[#111620] border border-[#232C3F] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#232C3F] flex items-center justify-between flex-wrap gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Gestão de Memórias ({filteredMemories.length})
              </h2>
              <p className="text-[11px] text-slate-400">
                Fixe regras críticas para injeção prioritária ou edite conhecimentos capturados automaticamente.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowNewForm((v) => !v)}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nova Memória</span>
            </button>
          </div>

          {/* New Memory Form */}
          {showNewForm && (
            <form
              onSubmit={handleCreateMemory}
              className="p-4 bg-[#0D1119] border-b border-[#232C3F] space-y-3"
            >
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-2">
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Título
                  </label>
                  <input
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Ex.: Padrão de API REST e validação Zod"
                    className="w-full px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Categoria
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as BrainCategory)}
                    className="w-full px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-xs text-slate-100 focus:outline-none"
                  >
                    {ALL_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_META[cat].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Conteúdo da Memória
                </label>
                <textarea
                  required
                  rows={3}
                  value={newContent}
                  onChange={(e) => setNewContent(e.target.value)}
                  placeholder="Descreva a regra, decisão arquitetural, fato do projeto ou preferência..."
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-3 flex-1 min-w-[220px]">
                  <input
                    value={newTags}
                    onChange={(e) => setNewTags(e.target.value)}
                    placeholder="Tags separadas por vírgula (ex.: typescript, seguranca, api)"
                    className="flex-1 px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-xs text-slate-100 focus:outline-none"
                  />
                  <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={newPinned}
                      onChange={(e) => setNewPinned(e.target.checked)}
                      className="accent-cyan-500 rounded"
                    />
                    <span>Fixar (Pinned)</span>
                  </label>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewForm(false)}
                    className="px-3 py-1.5 rounded-lg bg-[#161C29] text-xs text-slate-300 hover:text-white border border-[#232C3F]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Salvar Memória</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Filter & Search Bar */}
          <div className="px-5 py-3 border-b border-[#232C3F] bg-[#0D1119]/60 flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                  categoryFilter === 'all'
                    ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/40'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-[#161C29]'
                }`}
              >
                Todas ({brainMemories.length})
              </button>
              {ALL_CATEGORIES.map((cat) => {
                const count = brainMemories.filter((m) => m.category === cat).length;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                      categoryFilter === cat
                        ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/40'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-[#161C29]'
                    }`}
                  >
                    {CATEGORY_META[cat].label} ({count})
                  </button>
                );
              })}
            </div>

            <div className="relative w-64 max-w-full">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filtrar memórias ou tags..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500/60"
              />
            </div>
          </div>

          {/* Memory Cards */}
          <div className="p-4 space-y-2.5">
            {filteredMemories.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Nenhuma memória encontrada para o filtro atual.
              </div>
            ) : (
              filteredMemories.map((mem) => {
                const isEditing = editingId === mem.id;
                const catStyle = CATEGORY_META[mem.category];
                return (
                  <div
                    key={mem.id}
                    className={`p-3.5 rounded-xl border transition-colors ${
                      mem.pinned
                        ? 'bg-[#141A26] border-cyan-500/35'
                        : 'bg-[#0D1119] border-[#232C3F] hover:border-[#33415C]'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                          <input
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            className="md:col-span-2 px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2B364D] text-xs text-slate-100 focus:outline-none"
                          />
                          <select
                            value={editCategory}
                            onChange={(e) =>
                              setEditCategory(e.target.value as BrainCategory)
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2B364D] text-xs text-slate-100 focus:outline-none"
                          >
                            {ALL_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {CATEGORY_META[cat].label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <textarea
                          rows={3}
                          value={editContent}
                          onChange={(e) => setEditContent(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-[#2B364D] text-xs text-slate-100 focus:outline-none"
                        />
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <input
                            value={editTags}
                            onChange={(e) => setEditTags(e.target.value)}
                            placeholder="tags separadas por vírgula"
                            className="flex-1 min-w-[180px] px-2.5 py-1 rounded-lg bg-[#0B0E14] border border-[#2B364D] text-xs text-slate-200 focus:outline-none"
                          />
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-2.5 py-1 rounded-lg bg-[#161C29] text-xs text-slate-300 border border-[#232C3F]"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={() => saveEdit(mem.id)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs text-white flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Salvar
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${catStyle.badge}`}
                            >
                              {catStyle.label}
                            </span>
                            <h3 className="text-xs font-semibold text-slate-100">
                              {mem.title}
                            </h3>
                            {mem.pinned && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                                <Pin className="w-2.5 h-2.5" />
                                FIXADA
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-500">
                              <Flame className="w-3 h-3 text-amber-400/80" />
                              {mem.usageCount}x usada
                            </span>
                          </div>

                          <p className="text-xs text-slate-300 leading-relaxed">
                            {mem.content}
                          </p>

                          {mem.tags.length > 0 && (
                            <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                              {mem.tags.map((tag) => (
                                <span
                                  key={tag}
                                  className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#0B0E14] border border-[#232C3F] text-slate-400"
                                >
                                  #{tag}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => togglePinBrainMemory(mem.id)}
                            title={mem.pinned ? 'Desafixar' : 'Fixar prioridade'}
                            className={`p-1.5 rounded-lg border transition-colors ${
                              mem.pinned
                                ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/25'
                                : 'bg-[#161C29] border-[#232C3F] text-slate-400 hover:text-slate-100'
                            }`}
                          >
                            {mem.pinned ? (
                              <PinOff className="w-3.5 h-3.5" />
                            ) : (
                              <Pin className="w-3.5 h-3.5" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => startEditing(mem)}
                            title="Editar memória"
                            className="p-1.5 rounded-lg bg-[#161C29] hover:bg-[#1E2738] border border-[#232C3F] text-slate-400 hover:text-slate-100 transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => deleteBrainMemory(mem.id)}
                            title="Remover memória"
                            className="p-1.5 rounded-lg bg-[#161C29] hover:bg-rose-500/20 border border-[#232C3F] hover:border-rose-500/40 text-slate-400 hover:text-rose-300 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
