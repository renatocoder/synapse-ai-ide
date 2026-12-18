import { useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Calendar,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Code2,
  Columns2,
  Cpu,
  Eye,
  FilePlus2,
  FileText,
  FolderOpen,
  HardDrive,
  Hash,
  Link2,
  Loader2,
  MessageSquareQuote,
  Network,
  PenLine,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { VaultNote } from '../../types/ide';
import { desktopBridge } from '../../services/desktopBridge';
import {
  computeBacklinks,
  normalizeNoteTitle,
} from '../../services/vaultEngine';
import { useIDEStore } from '../../store/useIDEStore';
import { toast } from '../../store/useToastStore';
import { useVaultStore, type VaultViewMode } from '../../store/useVaultStore';
import {
  getFolderAccent,
  KnowledgeGraphPanel,
} from './KnowledgeGraphPanel';
import { VaultMarkdownPreview } from './VaultMarkdownPreview';

const DEFAULT_FOLDERS = ['arquitetura', 'conceitos', 'ia', 'regras', 'daily'];

function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function formatUpdatedAt(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'agora';
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'agora';
  }
}

export function ObsidianVaultView() {
  const notes = useVaultStore((s) => s.notes);
  const activeNoteId = useVaultStore((s) => s.activeNoteId);
  const vaultFolderPath = useVaultStore((s) => s.vaultFolderPath);
  const searchQuery = useVaultStore((s) => s.searchQuery);
  const selectedTag = useVaultStore((s) => s.selectedTag);
  const viewMode = useVaultStore((s) => s.viewMode);
  const showTagEdges = useVaultStore((s) => s.showTagEdges);

  const selectNote = useVaultStore((s) => s.selectNote);
  const setSearchQuery = useVaultStore((s) => s.setSearchQuery);
  const setSelectedTag = useVaultStore((s) => s.setSelectedTag);
  const setViewMode = useVaultStore((s) => s.setViewMode);
  const toggleShowTagEdges = useVaultStore((s) => s.toggleShowTagEdges);
  const openOrCreateByTitle = useVaultStore((s) => s.openOrCreateByTitle);
  const createNote = useVaultStore((s) => s.createNote);
  const openTodayDailyNote = useVaultStore((s) => s.openTodayDailyNote);
  const updateNoteContent = useVaultStore((s) => s.updateNoteContent);
  const updateNoteTitle = useVaultStore((s) => s.updateNoteTitle);
  const updateNoteFolder = useVaultStore((s) => s.updateNoteFolder);
  const togglePinNote = useVaultStore((s) => s.togglePinNote);
  const deleteNote = useVaultStore((s) => s.deleteNote);
  const saveActiveNoteToDisk = useVaultStore((s) => s.saveActiveNoteToDisk);
  const openLocalVaultFolder = useVaultStore((s) => s.openLocalVaultFolder);
  const syncVaultAndBrainToAllAIs = useVaultStore((s) => s.syncVaultAndBrainToAllAIs);
  const resetToSeedNotes = useVaultStore((s) => s.resetToSeedNotes);

  const brainMemories = useIDEStore((s) => s.brainMemories);

  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [showNewNoteForm, setShowNewNoteForm] = useState(false);
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteFolder, setNewNoteFolder] = useState('conceitos');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [savingDisk, setSavingDisk] = useState(false);
  const [syncingAllAIs, setSyncingAllAIs] = useState(false);
  const [openingFolder, setOpeningFolder] = useState(false);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) || notes[0] || null,
    [notes, activeNoteId]
  );

  // Set of normalized titles/paths for checking if outgoing [[wikilinks]] exist
  const existingNoteLookup = useMemo(() => {
    const map = new Map<string, VaultNote>();
    for (const note of notes) {
      const byTitle = normalizeNoteTitle(note.title);
      if (byTitle && !map.has(byTitle)) map.set(byTitle, note);
      const base = note.path.split(/[\\/]/).pop() || note.path;
      const byFile = normalizeNoteTitle(base);
      if (byFile && !map.has(byFile)) map.set(byFile, note);
    }
    return map;
  }, [notes]);

  // Aggregate all tags across the vault with frequency count
  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const note of notes) {
      for (const tag of note.tags) {
        const clean = tag.toLowerCase();
        counts.set(clean, (counts.get(clean) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 18);
  }, [notes]);

  // Backlinks map for the entire vault
  const backlinksByNoteId = useMemo(() => computeBacklinks(notes), [notes]);
  const activeBacklinks = activeNote ? backlinksByNoteId[activeNote.id] || [] : [];

  // Filtered notes grouped by folder
  const groupedNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = notes.filter((note) => {
      if (selectedTag && !note.tags.includes(selectedTag)) return false;
      if (!q) return true;
      return (
        note.title.toLowerCase().includes(q) ||
        note.folder.toLowerCase().includes(q) ||
        note.content.toLowerCase().includes(q) ||
        note.tags.some((t) => t.toLowerCase().includes(q)) ||
        note.links.some((l) => l.toLowerCase().includes(q))
      );
    });

    const folderMap = new Map<string, VaultNote[]>();
    for (const note of filtered) {
      const folder = (note.folder || 'geral').toLowerCase();
      if (!folderMap.has(folder)) folderMap.set(folder, []);
      folderMap.get(folder)!.push(note);
    }

    const sortedFolderKeys = Array.from(folderMap.keys()).sort((a, b) => {
      const ia = DEFAULT_FOLDERS.indexOf(a);
      const ib = DEFAULT_FOLDERS.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });

    return sortedFolderKeys.map((folder) => ({
      folder,
      notes: (folderMap.get(folder) || []).sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return a.title.localeCompare(b.title);
      }),
    }));
  }, [notes, searchQuery, selectedTag]);

  const availableFolderOptions = useMemo(() => {
    const set = new Set<string>(DEFAULT_FOLDERS);
    for (const note of notes) {
      if (note.folder) set.add(note.folder.toLowerCase());
    }
    return Array.from(set);
  }, [notes]);

  const toggleFolderCollapsed = (folder: string) => {
    setCollapsedFolders((prev) => ({ ...prev, [folder]: !prev[folder] }));
  };

  const handleCreateNewNote = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newNoteTitle.trim();
    if (!trimmed) return;
    const created = createNote(trimmed, newNoteFolder);
    setNewNoteTitle('');
    setShowNewNoteForm(false);
    if (viewMode === 'graph') setViewMode('split');
    toast({
      variant: 'success',
      title: 'Nota criada no Vault',
      description: `${created.path}`,
    });
  };

  const handleOpenDailyNote = () => {
    const daily = openTodayDailyNote();
    if (viewMode === 'graph') setViewMode('split');
    toast({
      variant: 'info',
      title: 'Nota Diária aberta',
      description: daily.path,
    });
  };

  const handleOpenLocalFolder = async () => {
    setOpeningFolder(true);
    try {
      const res = await openLocalVaultFolder();
      if (res.canceled) {
        if (!desktopBridge.isElectron) {
          toast({
            variant: 'info',
            title: 'Abrir Pasta Obsidian',
            description:
              'Abrir uma pasta de Vault .md do disco requer o app Electron (npm run dev ou Launch-Synapse-IDE.bat).',
          });
        }
        return;
      }
      toast({
        variant: 'success',
        title: 'Pasta Obsidian conectada',
        description:
          res.notes.length > 0
            ? `${res.notes.length} nota(s) .md carregadas de ${res.folderPath}`
            : `Pasta vazia vinculada (${res.folderPath}). Salve notas para gravar .md nela.`,
      });
    } finally {
      setOpeningFolder(false);
    }
  };

  const handleSaveToDisk = async () => {
    if (!activeNote) return;
    setSavingDisk(true);
    try {
      const res = await saveActiveNoteToDisk();
      if (res.ok) {
        toast({
          variant: 'success',
          title: 'Nota salva no disco',
          description: res.diskPath || activeNote.path,
        });
      } else {
        toast({
          variant: 'warning',
          title: 'Salvo no navegador (LocalStorage)',
          description: res.error || 'Disponível em disco no app Electron.',
        });
      }
    } finally {
      setSavingDisk(false);
    }
  };

  const handleSyncAllAIs = async () => {
    setSyncingAllAIs(true);
    try {
      const res = await syncVaultAndBrainToAllAIs(brainMemories);
      if (res.ok) {
        const syncedNames = res.files
          .filter((f) => f.ok)
          .map((f) => f.name)
          .join(', ');
        toast({
          variant: 'success',
          title: 'Sincronizado para Todas as IAs',
          description: syncedNames
            ? `Atualizados: ${syncedNames} (${notes.length} notas + ${brainMemories.length} memórias).`
            : 'CLAUDE.md, AGENTS.md e GEMINI.md atualizados com sucesso.',
        });
      } else {
        toast({
          variant: 'error',
          title: 'Falha ao sincronizar arquivos de IA',
          description:
            res.error || 'Não foi possível gravar CLAUDE.md, AGENTS.md e GEMINI.md.',
        });
      }
    } finally {
      setSyncingAllAIs(false);
    }
  };

  const handleWikilinkClick = (targetTitle: string) => {
    const existed = existingNoteLookup.has(normalizeNoteTitle(targetTitle));
    const opened = openOrCreateByTitle(targetTitle);
    if (viewMode === 'graph') setViewMode('split');
    if (!existed) {
      toast({
        variant: 'success',
        title: `Nota [[${opened.title}]] criada`,
        description: `Vinculada automaticamente em ${opened.path}`,
      });
    }
  };

  const handleTagFilterClick = (tag: string) => {
    setSelectedTag(selectedTag === tag ? null : tag);
  };

  const handleToggleChecklistLine = (lineIndex: number) => {
    if (!activeNote) return;
    const lines = activeNote.content.replace(/\r\n/g, '\n').split('\n');
    const target = lines[lineIndex];
    if (target === undefined) return;
    if (/^\s*[-*]\s+\[ \]/.test(target)) {
      lines[lineIndex] = target.replace(/^(\s*[-*]\s+)\[ \]/, '$1[x]');
    } else if (/^\s*[-*]\s+\[[xX]\]/.test(target)) {
      lines[lineIndex] = target.replace(/^(\s*[-*]\s+)\[[xX]\]/, '$1[ ]');
    } else {
      return;
    }
    updateNoteContent(activeNote.id, lines.join('\n'));
  };

  const insertEditorSnippet = (snippet: string) => {
    if (!activeNote) return;
    const el = editorRef.current;
    if (!el) {
      updateNoteContent(activeNote.id, `${activeNote.content}\n${snippet}`);
      return;
    }
    const start = el.selectionStart ?? activeNote.content.length;
    const end = el.selectionEnd ?? activeNote.content.length;
    const next =
      activeNote.content.slice(0, start) + snippet + activeNote.content.slice(end);
    updateNoteContent(activeNote.id, next);
    requestAnimationFrame(() => {
      el.focus();
      const cursorPos = start + snippet.length;
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const handleDeleteNote = (id: string, title: string) => {
    deleteNote(id);
    setConfirmDeleteId(null);
    toast({
      variant: 'info',
      title: 'Nota removida',
      description: `"${title}" foi removida do Vault.`,
    });
  };

  const activeTokens = activeNote ? estimateTokens(activeNote.content) : 0;
  const activeWords = activeNote ? countWords(activeNote.content) : 0;
  const activeAccent = activeNote ? getFolderAccent(activeNote.folder) : null;

  const modeButtons: Array<{ id: VaultViewMode; label: string; icon: typeof Columns2 }> = [
    { id: 'edit', label: 'Editor', icon: PenLine },
    { id: 'split', label: 'Split', icon: Columns2 },
    { id: 'preview', label: 'Preview', icon: Eye },
    { id: 'graph', label: 'Grafo', icon: Network },
  ];

  return (
    <div className="h-full w-full bg-[#0B0E14] text-slate-200 flex overflow-hidden">
      {/* LEFT PANE: Vault Explorer (w-60) */}
      <aside className="w-60 shrink-0 bg-[#111620] border-r border-[#232C3F] flex flex-col overflow-hidden">
        {/* Vault Header */}
        <div className="px-3.5 pt-3.5 pb-2.5 border-b border-[#232C3F] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-500/30 to-purple-500/30 border border-indigo-500/40 flex items-center justify-center shrink-0">
                <BookOpen className="w-3.5 h-3.5 text-indigo-300" />
              </div>
              <div className="min-w-0">
                <h2 className="text-xs font-semibold text-slate-100 truncate">
                  Obsidian Vault
                </h2>
                <p
                  className="text-[10px] text-slate-500 truncate font-mono"
                  title={vaultFolderPath || 'Persistência local (LocalStorage)'}
                >
                  {vaultFolderPath
                    ? vaultFolderPath.split(/[\\/]/).pop() || vaultFolderPath
                    : `${notes.length} notas · local`}
                </p>
              </div>
            </div>
            <span className="px-1.5 py-0.5 rounded-md bg-[#161C29] border border-[#232C3F] text-[10px] font-mono text-indigo-300 shrink-0">
              {notes.length}
            </span>
          </div>

          {/* Search Input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar notas ou #tags..."
              className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-[#0B0E14] border border-[#232C3F] focus:border-indigo-500/60 text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                aria-label="Limpar busca"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setShowNewNoteForm((v) => !v)}
              className="px-2 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-[11px] font-medium text-white flex items-center justify-center gap-1 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nova Nota</span>
            </button>
            <button
              type="button"
              onClick={handleOpenDailyNote}
              title="Abrir ou criar Nota Diária de hoje"
              className="px-2 py-1.5 rounded-lg bg-[#161C29] hover:bg-amber-500/15 border border-[#232C3F] hover:border-amber-500/40 text-[11px] font-medium text-amber-200 flex items-center justify-center gap-1 transition-colors"
            >
              <Calendar className="w-3.5 h-3.5 text-amber-400" />
              <span>Nota Diária</span>
            </button>
          </div>

          <button
            type="button"
            disabled={openingFolder}
            onClick={() => void handleOpenLocalFolder()}
            title={
              vaultFolderPath
                ? `Pasta atual: ${vaultFolderPath}`
                : 'Abrir uma pasta de Vault Obsidian (.md) no disco via Electron'
            }
            className="w-full px-2.5 py-1.5 rounded-lg bg-[#161C29] hover:bg-[#1E2738] border border-[#232C3F] text-[11px] text-slate-300 hover:text-white flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
          >
            {openingFolder ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
            ) : (
              <FolderOpen className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            )}
            <span className="truncate">Abrir Pasta Obsidian</span>
          </button>

          {/* Inline New Note Form */}
          {showNewNoteForm && (
            <form
              onSubmit={handleCreateNewNote}
              className="p-2.5 rounded-xl bg-[#0B0E14] border border-indigo-500/40 space-y-2"
            >
              <input
                autoFocus
                required
                value={newNoteTitle}
                onChange={(e) => setNewNoteTitle(e.target.value)}
                placeholder="Título da nota..."
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#111620] border border-[#232C3F] focus:border-indigo-500 text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
              />
              <div className="flex items-center gap-1.5">
                <select
                  value={newNoteFolder}
                  onChange={(e) => setNewNoteFolder(e.target.value)}
                  className="flex-1 px-2 py-1 rounded-lg bg-[#111620] border border-[#232C3F] text-[11px] text-slate-200 focus:outline-none"
                >
                  {availableFolderOptions.map((f) => (
                    <option key={f} value={f}>
                      {f}/
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-[11px] font-medium text-white"
                >
                  Criar
                </button>
              </div>
            </form>
          )}
        </div>

        {/* #Tags Filter Strip */}
        {allTags.length > 0 && (
          <div className="px-3 py-2 border-b border-[#232C3F] bg-[#0D1119]/60">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                <Hash className="w-3 h-3 text-purple-400" />
                Tags do Vault
              </span>
              {selectedTag && (
                <button
                  type="button"
                  onClick={() => setSelectedTag(null)}
                  className="text-[10px] text-purple-300 hover:text-purple-100"
                >
                  Limpar
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto pr-0.5">
              {allTags.map(([tag, count]) => {
                const active = selectedTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => handleTagFilterClick(tag)}
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-medium border transition-colors ${
                      active
                        ? 'bg-purple-500/25 text-purple-100 border-purple-400/60'
                        : 'bg-[#161C29] text-slate-400 border-[#232C3F] hover:text-purple-200 hover:border-purple-500/40'
                    }`}
                  >
                    #{tag} <span className="opacity-60">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Folder-Grouped Notes Tree */}
        <div className="flex-1 overflow-y-auto px-2 py-2.5 space-y-2">
          {groupedNotes.length === 0 ? (
            <div className="px-2.5 py-6 text-center space-y-2.5">
              <p className="text-xs text-slate-500">
                Nenhuma nota encontrada para o filtro atual.
              </p>
              {searchQuery.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    const created = openOrCreateByTitle(searchQuery.trim());
                    setSearchQuery('');
                    toast({
                      variant: 'success',
                      title: 'Nota criada',
                      description: created.path,
                    });
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/40 text-xs text-indigo-200 flex items-center justify-center gap-1.5"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span className="truncate">Criar "{searchQuery.trim()}"</span>
                </button>
              )}
            </div>
          ) : (
            groupedNotes.map(({ folder, notes: folderNotes }) => {
              const collapsed = Boolean(collapsedFolders[folder]);
              const accent = getFolderAccent(folder);
              return (
                <div key={folder} className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => toggleFolderCollapsed(folder)}
                    className="w-full px-1.5 py-1 rounded-md hover:bg-[#161C29] flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400 transition-colors"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      {collapsed ? (
                        <ChevronRight className="w-3 h-3 shrink-0 text-slate-500" />
                      ) : (
                        <ChevronDown className="w-3 h-3 shrink-0 text-slate-500" />
                      )}
                      <span className={`w-2 h-2 rounded-full shrink-0 ${accent.dotClass}`} />
                      <span className="truncate">{folder}</span>
                    </span>
                    <span className="text-[10px] font-mono text-slate-500">
                      {folderNotes.length}
                    </span>
                  </button>

                  {!collapsed && (
                    <div className="pl-2 space-y-0.5">
                      {folderNotes.map((note) => {
                        const isActive = activeNote?.id === note.id;
                        return (
                          <button
                            key={note.id}
                            type="button"
                            onClick={() => {
                              selectNote(note.id);
                              setConfirmDeleteId(null);
                            }}
                            className={`w-full px-2 py-1.5 rounded-lg border text-left flex items-center justify-between gap-1.5 transition-all group ${
                              isActive
                                ? 'bg-indigo-500/15 border-indigo-500/45 text-white'
                                : 'bg-transparent border-transparent text-slate-300 hover:bg-[#161C29] hover:text-slate-100'
                            }`}
                          >
                            <span className="flex items-center gap-1.5 min-w-0">
                              {note.pinned ? (
                                <Pin className="w-3 h-3 text-cyan-400 shrink-0" />
                              ) : (
                                <FileText
                                  className={`w-3 h-3 shrink-0 ${
                                    isActive ? 'text-indigo-300' : 'text-slate-500'
                                  }`}
                                />
                              )}
                              <span className="text-xs truncate">{note.title || 'Sem Título'}</span>
                            </span>
                            {note.links.length > 0 && (
                              <span
                                title={`${note.links.length} wikilinks de saída`}
                                className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono shrink-0 ${
                                  isActive
                                    ? 'bg-indigo-500/25 text-cyan-200'
                                    : 'bg-[#0B0E14]/80 text-slate-500 group-hover:text-slate-300'
                                }`}
                              >
                                {note.links.length}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* CENTER STAGE */}
      <main className="flex-1 min-w-0 flex flex-col overflow-hidden bg-[#0B0E14]">
        {!activeNote ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-indigo-500/15 border border-indigo-500/35 flex items-center justify-center">
              <BookOpen className="w-7 h-7 text-indigo-300" />
            </div>
            <div className="space-y-1 max-w-sm">
              <h3 className="text-base font-semibold text-slate-100">
                Seu Obsidian Knowledge Vault está vazio
              </h3>
              <p className="text-xs text-slate-400">
                Crie uma nova nota Markdown com <code className="text-cyan-300">[[wikilinks]]</code>, abra uma Nota Diária ou restaure as notas interconectadas do Synapse.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap justify-center">
              <button
                type="button"
                onClick={() => createNote('Nova Ideia', 'conceitos')}
                className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Criar Primeira Nota</span>
              </button>
              <button
                type="button"
                onClick={handleOpenDailyNote}
                className="px-3.5 py-2 rounded-lg bg-[#161C29] hover:bg-[#1E2738] border border-[#232C3F] text-xs text-amber-200 flex items-center gap-1.5"
              >
                <Calendar className="w-3.5 h-3.5 text-amber-400" />
                <span>Nota Diária</span>
              </button>
              <button
                type="button"
                onClick={resetToSeedNotes}
                className="px-3.5 py-2 rounded-lg bg-[#161C29] hover:bg-[#1E2738] border border-[#232C3F] text-xs text-slate-300 flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restaurar Notas Exemplo</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Note Header & Toolbar */}
            <header className="px-4 py-2.5 bg-[#111620] border-b border-[#232C3F] space-y-2 shrink-0">
              {/* Top Row: Editable Title, Folder Pill, Pin, Delete */}
              <div className="flex items-center justify-between gap-2.5 flex-wrap">
                <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                  <input
                    value={activeNote.title}
                    onChange={(e) => updateNoteTitle(activeNote.id, e.target.value)}
                    placeholder="Título da nota..."
                    className="flex-1 min-w-0 bg-transparent text-base font-semibold text-slate-50 placeholder-slate-500 focus:outline-none border-b border-transparent focus:border-indigo-500/60 py-0.5 transition-colors"
                  />

                  <select
                    value={activeNote.folder}
                    onChange={(e) => updateNoteFolder(activeNote.id, e.target.value)}
                    title="Pasta da nota no Vault"
                    className={`px-2 py-0.5 rounded-full text-[11px] font-medium border cursor-pointer focus:outline-none ${
                      activeAccent?.badgeClass ||
                      'bg-slate-500/15 text-slate-300 border-slate-500/35'
                    }`}
                  >
                    {availableFolderOptions.map((f) => (
                      <option
                        key={f}
                        value={f}
                        className="bg-[#111620] text-slate-100"
                      >
                        {f}/
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => togglePinNote(activeNote.id)}
                    title={
                      activeNote.pinned
                        ? 'Desafixar nota (remover prioridade no Cérebro)'
                        : 'Fixar nota (prioridade no Cérebro e no índice de IAs)'
                    }
                    className={`p-1.5 rounded-lg border transition-colors ${
                      activeNote.pinned
                        ? 'bg-cyan-500/15 border-cyan-500/45 text-cyan-300'
                        : 'bg-[#161C29] border-[#232C3F] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {activeNote.pinned ? (
                      <Pin className="w-3.5 h-3.5" />
                    ) : (
                      <PinOff className="w-3.5 h-3.5" />
                    )}
                  </button>

                  {confirmDeleteId === activeNote.id ? (
                    <div className="flex items-center gap-1 bg-rose-500/15 border border-rose-500/40 rounded-lg px-2 py-1">
                      <span className="text-[11px] text-rose-200">Excluir?</span>
                      <button
                        type="button"
                        onClick={() => handleDeleteNote(activeNote.id, activeNote.title)}
                        className="px-1.5 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-[10px] font-semibold text-white"
                      >
                        Sim
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-1 py-0.5 text-[10px] text-slate-300 hover:text-white"
                      >
                        Não
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(activeNote.id)}
                      title="Excluir nota"
                      className="p-1.5 rounded-lg bg-[#161C29] hover:bg-rose-500/15 border border-[#232C3F] hover:border-rose-500/40 text-slate-400 hover:text-rose-300 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Second Row: View Switcher + Markdown Shortcuts + Disk/AI Sync */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  {/* Mode Switcher */}
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-[#0B0E14] border border-[#232C3F]">
                    {modeButtons.map((btn) => {
                      const Icon = btn.icon;
                      const active = viewMode === btn.id;
                      return (
                        <button
                          key={btn.id}
                          type="button"
                          onClick={() => setViewMode(btn.id)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1.5 transition-colors ${
                            active
                              ? 'bg-indigo-600/25 text-indigo-200 border border-indigo-500/40'
                              : 'text-slate-400 hover:text-slate-200 border border-transparent'
                          }`}
                        >
                          <Icon className="w-3 h-3" />
                          <span>{btn.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Quick Obsidian Markdown Snippets */}
                  {(viewMode === 'edit' || viewMode === 'split') && (
                    <div className="hidden xl:flex items-center gap-1 pl-1 border-l border-[#232C3F]">
                      <button
                        type="button"
                        onClick={() => insertEditorSnippet('[[Nova Nota]]')}
                        title="Inserir wikilink [[...]]"
                        className="px-2 py-1 rounded-md bg-[#161C29] hover:bg-[#1E2738] border border-[#232C3F] text-[10.5px] font-mono text-cyan-300 flex items-center gap-1"
                      >
                        <Link2 className="w-3 h-3" />
                        <span>[[Link]]</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => insertEditorSnippet('- [ ] ')}
                        title="Inserir item de checklist"
                        className="px-2 py-1 rounded-md bg-[#161C29] hover:bg-[#1E2738] border border-[#232C3F] text-[10.5px] text-emerald-300 flex items-center gap-1"
                      >
                        <CheckSquare className="w-3 h-3" />
                        <span>Tarefa</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => insertEditorSnippet('\n> [!NOTE] ')}
                        title="Inserir callout Obsidian"
                        className="px-2 py-1 rounded-md bg-[#161C29] hover:bg-[#1E2738] border border-[#232C3F] text-[10.5px] text-indigo-300 flex items-center gap-1"
                      >
                        <MessageSquareQuote className="w-3 h-3" />
                        <span>Callout</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => insertEditorSnippet('\n```ts\n\n```\n')}
                        title="Inserir bloco de código"
                        className="px-2 py-1 rounded-md bg-[#161C29] hover:bg-[#1E2738] border border-[#232C3F] text-[10.5px] text-slate-300 flex items-center gap-1"
                      >
                        <Code2 className="w-3 h-3" />
                        <span>Código</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Save to Disk & Sync All AIs */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    disabled={savingDisk}
                    onClick={() => void handleSaveToDisk()}
                    title="Gravar esta nota .md no disco via Electron"
                    className="px-2.5 py-1.5 rounded-lg bg-[#161C29] hover:bg-emerald-500/15 border border-[#232C3F] hover:border-emerald-500/45 text-[11px] font-medium text-emerald-200 flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    {savingDisk ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                    <span>Salvar no Disco</span>
                  </button>

                  <button
                    type="button"
                    disabled={syncingAllAIs}
                    onClick={() => void handleSyncAllAIs()}
                    title="Sincronizar Cérebro + Obsidian Vault em CLAUDE.md, AGENTS.md e GEMINI.md"
                    className="px-2.5 py-1.5 rounded-lg bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/45 text-[11px] font-medium text-purple-200 flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    {syncingAllAIs ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5 text-purple-300" />
                    )}
                    <span>Sincronizar p/ Todas as IAs</span>
                  </button>
                </div>
              </div>
            </header>

            {/* Center Body: Editor / Split / Preview / Graph */}
            <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
              {viewMode === 'graph' ? (
                <KnowledgeGraphPanel
                  notes={notes}
                  activeNoteId={activeNote.id}
                  showTagEdges={showTagEdges}
                  onToggleTagEdges={toggleShowTagEdges}
                  onSelectNote={(noteId) => {
                    selectNote(noteId);
                    setViewMode('split');
                  }}
                />
              ) : viewMode === 'preview' ? (
                <div className="flex-1 overflow-y-auto px-6 py-6">
                  <div className="max-w-3xl mx-auto">
                    <VaultMarkdownPreview
                      content={activeNote.content}
                      existingNotes={notes}
                      onWikilinkClick={handleWikilinkClick}
                      onTagClick={handleTagFilterClick}
                      onToggleChecklistLine={handleToggleChecklistLine}
                    />
                  </div>
                </div>
              ) : viewMode === 'edit' ? (
                <div className="flex-1 min-h-0 flex flex-col">
                  <textarea
                    ref={editorRef}
                    value={activeNote.content}
                    onChange={(e) => updateNoteContent(activeNote.id, e.target.value)}
                    spellCheck={false}
                    placeholder="Escreva em Markdown Obsidian... Use [[wikilinks]], #tags, - [ ] tarefas e > [!NOTE] callouts."
                    className="flex-1 w-full resize-none bg-[#0B0E14] text-slate-100 font-mono text-[13px] leading-relaxed p-5 focus:outline-none"
                  />
                </div>
              ) : (
                /* SPLIT MODE (Obsidian Editor + Live Preview) */
                <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#232C3F]">
                  <div className="min-h-0 flex flex-col bg-[#0B0E14]">
                    <div className="px-4 py-1.5 bg-[#0D1119] border-b border-[#232C3F]/80 flex items-center justify-between text-[10.5px] font-mono text-slate-500">
                      <span>MARKDOWN · {activeNote.path}</span>
                      <span>{activeWords} palavras</span>
                    </div>
                    <textarea
                      ref={editorRef}
                      value={activeNote.content}
                      onChange={(e) => updateNoteContent(activeNote.id, e.target.value)}
                      spellCheck={false}
                      placeholder="Escreva em Markdown Obsidian... Use [[wikilinks]], #tags e > [!NOTE]."
                      className="flex-1 w-full resize-none bg-[#0B0E14] text-slate-100 font-mono text-[12.5px] leading-relaxed p-4 focus:outline-none"
                    />
                  </div>

                  <div className="min-h-0 flex flex-col bg-[#0D1119]/40">
                    <div className="px-4 py-1.5 bg-[#0D1119] border-b border-[#232C3F]/80 flex items-center justify-between text-[10.5px] font-mono text-slate-500">
                      <span className="flex items-center gap-1.5 text-indigo-300">
                        <Sparkles className="w-3 h-3" />
                        PREVIEW AO VIVO
                      </span>
                      <span>Clique em [[wikilinks]] ou #tags</span>
                    </div>
                    <div className="flex-1 overflow-y-auto p-5">
                      <VaultMarkdownPreview
                        content={activeNote.content}
                        existingNotes={notes}
                        onWikilinkClick={handleWikilinkClick}
                        onTagClick={handleTagFilterClick}
                        onToggleChecklistLine={handleToggleChecklistLine}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Subtle Bottom Editor Status Strip */}
              <div className="px-4 py-1 bg-[#111620] border-t border-[#232C3F] flex items-center justify-between text-[10.5px] font-mono text-slate-500 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="truncate text-slate-400">{activeNote.path}</span>
                  {activeNote.diskPath && (
                    <span
                      className="inline-flex items-center gap-1 text-emerald-400 shrink-0"
                      title={activeNote.diskPath}
                    >
                      <HardDrive className="w-3 h-3" />
                      Disco
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span>{activeNote.links.length} links</span>
                  <span>{activeBacklinks.length} backlinks</span>
                  <span className="text-cyan-300">~{activeTokens} tok RAG</span>
                </div>
              </div>
            </div>
          </>
        )}
      </main>

      {/* RIGHT INSPECTOR (w-64) */}
      <aside className="w-64 shrink-0 bg-[#111620] border-l border-[#232C3F] flex flex-col overflow-y-auto p-3.5 space-y-4">
        {/* 1. Mini Grafo Local */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <Network className="w-3.5 h-3.5 text-cyan-400" />
              <span>Grafo Local</span>
            </h3>
            <button
              type="button"
              onClick={() => setViewMode(viewMode === 'graph' ? 'split' : 'graph')}
              className="text-[10.5px] text-indigo-300 hover:text-indigo-200 transition-colors"
            >
              {viewMode === 'graph' ? 'Voltar ao Editor' : 'Expandir Grafo'}
            </button>
          </div>

          <KnowledgeGraphPanel
            notes={notes}
            activeNoteId={activeNote?.id || ''}
            showTagEdges={false}
            onSelectNote={(noteId) => {
              selectNote(noteId);
            }}
            compact
            onExpandFullGraph={() => setViewMode('graph')}
          />
        </section>

        {/* 2. Links de Saída ([[...]]) */}
        <section className="space-y-2 pt-3 border-t border-[#232C3F]/80">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <ArrowUpRight className="w-3.5 h-3.5 text-indigo-400" />
              <span>Links de Saída</span>
            </h3>
            <span className="text-[10px] font-mono text-slate-500">
              {activeNote?.links.length || 0}
            </span>
          </div>

          {!activeNote || activeNote.links.length === 0 ? (
            <p className="text-[11px] text-slate-500 leading-snug">
              Nenhum <code className="text-cyan-300">[[wikilink]]</code> nesta nota ainda.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {activeNote.links.map((link) => {
                const exists = existingNoteLookup.has(normalizeNoteTitle(link));
                return (
                  <button
                    key={link}
                    type="button"
                    onClick={() => handleWikilinkClick(link)}
                    title={
                      exists
                        ? `Abrir nota [[${link}]]`
                        : `Criar nova nota [[${link}]]`
                    }
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border transition-colors max-w-full ${
                      exists
                        ? 'bg-indigo-500/15 text-cyan-300 border-indigo-500/35 hover:bg-indigo-500/25'
                        : 'bg-amber-500/10 text-amber-300 border-dashed border-amber-500/50 hover:bg-amber-500/20'
                    }`}
                  >
                    {exists ? (
                      <Link2 className="w-3 h-3 shrink-0" />
                    ) : (
                      <Plus className="w-3 h-3 shrink-0" />
                    )}
                    <span className="truncate">{link}</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 3. Backlinks */}
        <section className="space-y-2 pt-3 border-t border-[#232C3F]/80">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>Backlinks</span>
            </h3>
            <span className="text-[10px] font-mono text-emerald-300">
              {activeBacklinks.length}
            </span>
          </div>

          {activeBacklinks.length === 0 ? (
            <p className="text-[11px] text-slate-500 leading-snug">
              Nenhuma outra nota aponta para esta ainda. Cite{' '}
              <code className="text-cyan-300">
                [[{activeNote?.title || 'Nota'}]]
              </code>{' '}
              em outras notas.
            </p>
          ) : (
            <div className="space-y-1.5">
              {activeBacklinks.map((bl) => (
                <button
                  key={bl.sourceId}
                  type="button"
                  onClick={() => {
                    selectNote(bl.sourceId);
                    if (viewMode === 'graph') setViewMode('split');
                  }}
                  className="w-full p-2.5 rounded-xl bg-[#0B0E14] hover:bg-[#161C29] border border-[#232C3F] hover:border-emerald-500/40 text-left space-y-1 transition-colors group"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-medium text-slate-100 group-hover:text-emerald-200 truncate">
                      {bl.sourceTitle}
                    </span>
                    <ArrowUpRight className="w-3 h-3 text-slate-500 group-hover:text-emerald-300 shrink-0" />
                  </div>
                  <p className="text-[11px] text-slate-400 line-clamp-2 leading-snug">
                    {bl.snippet}
                  </p>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* 4. Tags & Métricas RAG */}
        <section className="space-y-2.5 pt-3 border-t border-[#232C3F]/80">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-purple-400" />
            <span>Tags & Métricas RAG</span>
          </h3>

          {activeNote && activeNote.tags.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {activeNote.tags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => handleTagFilterClick(tag)}
                  className={`px-2 py-0.5 rounded-full text-[10.5px] font-medium border transition-colors ${
                    selectedTag === tag
                      ? 'bg-purple-500/30 text-purple-100 border-purple-400/60'
                      : 'bg-purple-500/15 text-purple-300 border-purple-500/30 hover:bg-purple-500/25'
                  }`}
                >
                  #{tag}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-slate-500">
              Sem <code className="text-purple-300">#tags</code> nesta nota.
            </p>
          )}

          {activeNote && (
            <div className="p-3 rounded-xl bg-[#0B0E14] border border-[#232C3F] space-y-2 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Estimativa RAG</span>
                <span className="font-mono font-semibold text-cyan-300">
                  ~{activeTokens.toLocaleString()} tokens
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Palavras / Caract.</span>
                <span className="font-mono text-slate-200">
                  {activeWords} / {activeNote.content.length}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Grau no Grafo</span>
                <span className="font-mono text-indigo-300">
                  {activeNote.links.length + activeBacklinks.length} conexões
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Atualizada em</span>
                <span className="font-mono text-slate-300">
                  {formatUpdatedAt(activeNote.updatedAt)}
                </span>
              </div>
              <div className="pt-1.5 border-t border-[#232C3F] flex items-center justify-between text-[10px]">
                <span className="text-emerald-300 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  Indexada no Cérebro RAG
                </span>
                <span className="font-mono text-slate-500">
                  {activeNote.pinned ? 'PINNED' : 'AUTO'}
                </span>
              </div>
            </div>
          )}
        </section>
      </aside>
    </div>
  );
}
