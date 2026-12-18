import { create } from 'zustand';
import type { BrainMemoryItem, VaultNote } from '../types/ide';
import { SEED_VAULT_NOTES } from '../data/seedData';
import {
  createDailyNote,
  enrichVaultNote,
  formatVaultSummaryForAgents,
  normalizeNoteTitle,
} from '../services/vaultEngine';
import {
  desktopBridge,
  type OpenVaultFolderResponse,
  type SaveVaultNoteResponse,
  type SyncBrainAllResponse,
} from '../services/desktopBridge';

export type VaultViewMode = 'split' | 'edit' | 'preview' | 'graph';

export interface SaveAISnippetInput {
  title: string;
  content: string;
  tags?: string[];
  folder?: string;
  source?: string;
}

export interface VaultState {
  notes: VaultNote[];
  activeNoteId: string;
  vaultFolderPath: string | null;
  searchQuery: string;
  selectedTag: string | null;
  viewMode: VaultViewMode;
  showTagEdges: boolean;

  selectNote: (id: string) => void;
  setSearchQuery: (query: string) => void;
  setSelectedTag: (tag: string | null) => void;
  setViewMode: (mode: VaultViewMode) => void;
  toggleShowTagEdges: () => void;
  setShowTagEdges: (show: boolean) => void;

  openOrCreateByTitle: (title: string) => VaultNote;
  createNote: (title: string, folder?: string, initialContent?: string) => VaultNote;
  openTodayDailyNote: () => VaultNote;
  updateNoteContent: (id: string, content: string) => void;
  updateNoteTitle: (id: string, title: string) => void;
  updateNoteFolder: (id: string, folder: string) => void;
  togglePinNote: (id: string) => void;
  deleteNote: (id: string) => void;

  saveActiveNoteToDisk: () => Promise<SaveVaultNoteResponse>;
  openLocalVaultFolder: () => Promise<OpenVaultFolderResponse>;
  saveAISnippetAsNote: (input: SaveAISnippetInput) => VaultNote;
  syncVaultAndBrainToAllAIs: (memories: BrainMemoryItem[]) => Promise<SyncBrainAllResponse>;
  resetToSeedNotes: () => void;
}

const VAULT_STORAGE_KEY = 'synapse_obsidian_vault_v1';

interface PersistedVaultPayload {
  notes: VaultNote[];
  activeNoteId?: string;
  vaultFolderPath?: string | null;
  showTagEdges?: boolean;
}

function sanitizeFileSegment(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\.+$/, '')
    .trim();
  return cleaned || fallback;
}

function sanitizeFolder(folder?: string): string {
  const raw = (folder || 'conceitos').trim().toLowerCase();
  const segments = raw
    .split(/[\\/]+/)
    .map((seg) => sanitizeFileSegment(seg, ''))
    .filter(Boolean);
  return segments.length > 0 ? segments.join('/') : 'conceitos';
}

function buildRelativePath(folder: string, title: string): string {
  const safeFolder = sanitizeFolder(folder);
  const safeTitle = sanitizeFileSegment(title, 'Nova Nota').replace(/\.md$/i, '');
  return `${safeFolder}/${safeTitle}.md`;
}

function makeNoteId(prefix: string): string {
  return `vault-${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function getInitialSeedNotes(): VaultNote[] {
  return SEED_VAULT_NOTES.map((note) => enrichVaultNote({ ...note }));
}

function loadPersistedVault(): {
  notes: VaultNote[];
  activeNoteId: string;
  vaultFolderPath: string | null;
  showTagEdges: boolean;
} {
  const fallbackNotes = getInitialSeedNotes();
  const fallback = {
    notes: fallbackNotes,
    activeNoteId: fallbackNotes[0]?.id || '',
    vaultFolderPath: null,
    showTagEdges: false,
  };

  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return fallback;
  }

  try {
    const raw = window.localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return fallback;

    const parsed = JSON.parse(raw) as PersistedVaultPayload | VaultNote[];
    const loadedArray = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.notes)
      ? parsed.notes
      : [];

    if (loadedArray.length === 0) return fallback;

    const hydratedNotes = loadedArray
      .filter(
        (item): item is VaultNote =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.title === 'string' &&
          typeof item.content === 'string'
      )
      .map((item) =>
        enrichVaultNote({
          ...item,
          folder: item.folder || 'conceitos',
          path: item.path || buildRelativePath(item.folder || 'conceitos', item.title),
          tags: Array.isArray(item.tags) ? item.tags : [],
          links: Array.isArray(item.links) ? item.links : [],
          updatedAt: item.updatedAt || new Date().toISOString(),
        })
      );

    if (hydratedNotes.length === 0) return fallback;

    const savedActive = !Array.isArray(parsed) ? parsed.activeNoteId : undefined;
    const activeNoteId =
      savedActive && hydratedNotes.some((n) => n.id === savedActive)
        ? savedActive
        : hydratedNotes[0].id;

    return {
      notes: hydratedNotes,
      activeNoteId,
      vaultFolderPath:
        !Array.isArray(parsed) && typeof parsed.vaultFolderPath === 'string'
          ? parsed.vaultFolderPath
          : null,
      showTagEdges: !Array.isArray(parsed) ? Boolean(parsed.showTagEdges) : false,
    };
  } catch {
    return fallback;
  }
}

function persistVault(state: {
  notes: VaultNote[];
  activeNoteId: string;
  vaultFolderPath: string | null;
  showTagEdges: boolean;
}): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return;
  }
  try {
    const payload: PersistedVaultPayload = {
      notes: state.notes,
      activeNoteId: state.activeNoteId,
      vaultFolderPath: state.vaultFolderPath,
      showTagEdges: state.showTagEdges,
    };
    window.localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignora falhas de cota do localStorage
  }
}

function findNoteByTitleOrPath(notes: VaultNote[], rawTarget: string): VaultNote | undefined {
  const targetNorm = normalizeNoteTitle(rawTarget);
  if (!targetNorm) return undefined;

  return notes.find((note) => {
    if (normalizeNoteTitle(note.title) === targetNorm) return true;
    const baseName = note.path.split(/[\\/]/).pop() || note.path;
    if (normalizeNoteTitle(baseName) === targetNorm) return true;
    if (normalizeNoteTitle(note.path.replace(/\\/g, '/')) === targetNorm) return true;
    return false;
  });
}

function formatShortTimestamp(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

const initialState = loadPersistedVault();

export const useVaultStore = create<VaultState>((set, get) => ({
  notes: initialState.notes,
  activeNoteId: initialState.activeNoteId,
  vaultFolderPath: initialState.vaultFolderPath,
  searchQuery: '',
  selectedTag: null,
  viewMode: 'split',
  showTagEdges: initialState.showTagEdges,

  selectNote: (id) => {
    const exists = get().notes.some((n) => n.id === id);
    if (!exists) return;
    set((state) => {
      const next = { ...state, activeNoteId: id };
      persistVault(next);
      return { activeNoteId: id };
    });
  },

  setSearchQuery: (query) => set({ searchQuery: query }),

  setSelectedTag: (tag) => set({ selectedTag: tag }),

  setViewMode: (mode) => set({ viewMode: mode }),

  toggleShowTagEdges: () => {
    set((state) => {
      const showTagEdges = !state.showTagEdges;
      persistVault({ ...state, showTagEdges });
      return { showTagEdges };
    });
  },

  setShowTagEdges: (show) => {
    set((state) => {
      persistVault({ ...state, showTagEdges: show });
      return { showTagEdges: show };
    });
  },

  openOrCreateByTitle: (rawTitle) => {
    const cleanTitle = rawTitle.trim().replace(/\.md$/i, '');
    const existing = findNoteByTitleOrPath(get().notes, cleanTitle);
    if (existing) {
      get().selectNote(existing.id);
      return existing;
    }

    const activeNote = get().notes.find((n) => n.id === get().activeNoteId);
    const backRef = activeNote ? `\n- Relacionado com [[${activeNote.title}]]` : '';
    const starterContent = [
      `# ${cleanTitle || 'Nova Nota'}`,
      '',
      '#conceitos #synapse',
      '',
      '> [!NOTE] Nota criada automaticamente a partir de um `[[wikilink]]` no Obsidian Vault.',
      '',
      '## Resumo',
      `- Descreva os principais pontos de **${cleanTitle || 'Nova Nota'}**.${backRef}`,
      '',
      '## Checklist',
      '- [ ] Detalhar arquitetura e decisões',
      '- [ ] Conectar com [[Arquitetura Synapse]]',
      '',
    ].join('\n');

    return get().createNote(cleanTitle || 'Nova Nota', 'conceitos', starterContent);
  },

  createNote: (rawTitle, folder = 'conceitos', initialContent) => {
    const title = rawTitle.trim() || 'Nova Nota';
    const safeFolder = sanitizeFolder(folder);
    const nowIso = new Date().toISOString();

    const defaultContent = [
      `# ${title}`,
      '',
      `#${safeFolder.split('/')[0] || 'nota'} #synapse`,
      '',
      '> [!TIP] Use `[[wikilinks]]` para conectar esta nota ao Grafo de Conhecimento.',
      '',
      '## Notas',
      '- ',
      '',
    ].join('\n');

    const newNote = enrichVaultNote({
      id: makeNoteId('note'),
      title,
      folder: safeFolder,
      path: buildRelativePath(safeFolder, title),
      content: initialContent !== undefined ? initialContent : defaultContent,
      tags: [],
      links: [],
      pinned: false,
      updatedAt: nowIso,
    });

    set((state) => {
      const notes = [newNote, ...state.notes];
      const activeNoteId = newNote.id;
      persistVault({ ...state, notes, activeNoteId });
      return { notes, activeNoteId };
    });

    return newNote;
  },

  openTodayDailyNote: () => {
    const template = createDailyNote(new Date());
    const existing =
      get().notes.find((n) => n.id === template.id) ||
      findNoteByTitleOrPath(get().notes, template.title);

    if (existing) {
      get().selectNote(existing.id);
      return existing;
    }

    set((state) => {
      const notes = [template, ...state.notes];
      const activeNoteId = template.id;
      persistVault({ ...state, notes, activeNoteId });
      return { notes, activeNoteId };
    });

    return template;
  },

  updateNoteContent: (id, content) => {
    const nowIso = new Date().toISOString();
    set((state) => {
      const notes = state.notes.map((note) =>
        note.id === id
          ? enrichVaultNote({
              ...note,
              content,
              updatedAt: nowIso,
            })
          : note
      );
      persistVault({ ...state, notes });
      return { notes };
    });
  },

  updateNoteTitle: (id, rawTitle) => {
    const nextTitle = rawTitle;
    const nowIso = new Date().toISOString();
    set((state) => {
      const notes = state.notes.map((note) => {
        if (note.id !== id) return note;
        const safeName = nextTitle.trim() || 'Sem Título';
        return {
          ...note,
          title: nextTitle,
          path: buildRelativePath(note.folder, safeName),
          updatedAt: nowIso,
        };
      });
      persistVault({ ...state, notes });
      return { notes };
    });
  },

  updateNoteFolder: (id, folder) => {
    const safeFolder = sanitizeFolder(folder);
    const nowIso = new Date().toISOString();
    set((state) => {
      const notes = state.notes.map((note) => {
        if (note.id !== id) return note;
        return {
          ...note,
          folder: safeFolder,
          path: buildRelativePath(safeFolder, note.title || 'Sem Título'),
          updatedAt: nowIso,
        };
      });
      persistVault({ ...state, notes });
      return { notes };
    });
  },

  togglePinNote: (id) => {
    const nowIso = new Date().toISOString();
    set((state) => {
      const notes = state.notes.map((note) =>
        note.id === id
          ? {
              ...note,
              pinned: !note.pinned,
              updatedAt: nowIso,
            }
          : note
      );
      persistVault({ ...state, notes });
      return { notes };
    });
  },

  deleteNote: (id) => {
    set((state) => {
      const notes = state.notes.filter((n) => n.id !== id);
      const activeNoteId =
        state.activeNoteId === id ? notes[0]?.id || '' : state.activeNoteId;
      persistVault({ ...state, notes, activeNoteId });
      return { notes, activeNoteId };
    });
  },

  saveActiveNoteToDisk: async () => {
    const { notes, activeNoteId, vaultFolderPath } = get();
    const active = notes.find((n) => n.id === activeNoteId);
    if (!active) {
      return { ok: false, error: 'Nenhuma nota ativa selecionada para salvar.' };
    }

    const relativePath =
      active.path?.trim() || buildRelativePath(active.folder, active.title || 'Sem Título');

    const res = await desktopBridge.saveVaultNote({
      folderPath: vaultFolderPath,
      relativePath,
      content: active.content,
    });

    if (res.ok && res.diskPath) {
      set((state) => {
        const updatedNotes = state.notes.map((n) =>
          n.id === active.id
            ? {
                ...n,
                diskPath: res.diskPath,
                path: res.relativePath || n.path,
                updatedAt: new Date().toISOString(),
              }
            : n
        );
        persistVault({ ...state, notes: updatedNotes });
        return { notes: updatedNotes };
      });
    }

    return res;
  },

  openLocalVaultFolder: async () => {
    const res = await desktopBridge.openVaultFolder();
    if (res.canceled || !res.folderPath) {
      return res;
    }

    const diskNotes: VaultNote[] = (res.notes || []).map((diskNote) =>
      enrichVaultNote({
        id: diskNote.id || makeNoteId('disk'),
        title: diskNote.title || 'Sem Título',
        folder: (diskNote.folder || 'geral').toLowerCase(),
        path: diskNote.path || `${diskNote.title || 'nota'}.md`,
        content: diskNote.content || '',
        tags: [],
        links: [],
        pinned: false,
        diskPath: diskNote.diskPath,
        updatedAt: diskNote.updatedAt || new Date().toISOString(),
      })
    );

    set((state) => {
      const nextNotes = diskNotes.length > 0 ? diskNotes : state.notes;
      const nextActiveId =
        diskNotes.length > 0 ? diskNotes[0].id : state.activeNoteId || nextNotes[0]?.id || '';
      const nextState = {
        ...state,
        vaultFolderPath: res.folderPath,
        notes: nextNotes,
        activeNoteId: nextActiveId,
        selectedTag: null,
        searchQuery: '',
      };
      persistVault(nextState);
      return {
        vaultFolderPath: res.folderPath,
        notes: nextNotes,
        activeNoteId: nextActiveId,
        selectedTag: null,
        searchQuery: '',
      };
    });

    return res;
  },

  saveAISnippetAsNote: ({ title, content, tags = [], folder = 'ia', source }) => {
    const now = new Date();
    const cleanTitle = title.trim() || `Insight IA — ${formatShortTimestamp(now)}`;
    const normalizedTags = Array.from(
      new Set(
        ['ia', 'synapse', ...tags]
          .map((t) => t.trim().replace(/^#+/, '').toLowerCase())
          .filter(Boolean)
      )
    );

    const tagLine = normalizedTags.map((t) => `#${t}`).join(' ');
    const sourceBlock = source
      ? `> [!NOTE] Capturado de **${source}** em ${formatShortTimestamp(now)} · Relacionado a [[Arquitetura Synapse]]`
      : `> [!NOTE] Capturado da IA do Synapse em ${formatShortTimestamp(now)} · Relacionado a [[Arquitetura Synapse]]`;

    const body = content.trim();
    const markdown = [
      `# ${cleanTitle}`,
      '',
      tagLine,
      '',
      sourceBlock,
      '',
      body,
      '',
    ].join('\n');

    return get().createNote(cleanTitle, folder, markdown);
  },

  syncVaultAndBrainToAllAIs: async (memories) => {
    const { notes } = get();
    const markdown = formatVaultSummaryForAgents(notes, memories);
    return desktopBridge.syncBrainAll({ markdown });
  },

  resetToSeedNotes: () => {
    const seeded = getInitialSeedNotes();
    const activeNoteId = seeded[0]?.id || '';
    set((state) => {
      const next = {
        ...state,
        notes: seeded,
        activeNoteId,
        vaultFolderPath: null,
        selectedTag: null,
        searchQuery: '',
      };
      persistVault(next);
      return {
        notes: seeded,
        activeNoteId,
        vaultFolderPath: null,
        selectedTag: null,
        searchQuery: '',
      };
    });
  },
}));
