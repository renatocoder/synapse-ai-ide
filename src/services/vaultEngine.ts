import type {
  BrainMemoryItem,
  VaultBacklink,
  VaultGraphData,
  VaultGraphEdge,
  VaultGraphNode,
  VaultNote,
} from '../types/ide';
import { formatBrainForClaudeMd } from './brainEngine';

function stripCodeBlocks(markdown: string): string {
  if (!markdown) return '';
  // Remove fenced code blocks (``` or ~~~) first, then inline backtick code spans
  return markdown
    .replace(/```[\s\S]*?```/g, '\n')
    .replace(/~~~[\s\S]*?~~~/g, '\n')
    .replace(/`[^`\n]+`/g, ' ');
}

/**
 * Normalizes a note title or path basename for case- and accent-insensitive
 * wikilink matching.
 */
export function normalizeNoteTitle(title: string): string {
  return title
    .trim()
    .replace(/\.md$/i, '')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Extracts unique wikilink targets from `[[Target]]`, `[[Target|Alias]]`,
 * and `[[Target#Heading|Alias]]` syntax, ignoring fenced/inline code blocks.
 */
export function parseWikilinks(markdown: string): string[] {
  const cleaned = stripCodeBlocks(markdown);
  if (!cleaned) return [];

  const regex = /\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\]/g;
  const links: string[] = [];
  const seen = new Set<string>();

  let match: RegExpExecArray | null = regex.exec(cleaned);
  while (match !== null) {
    const rawTarget = (match[1] || '').trim();
    if (rawTarget) {
      const key = normalizeNoteTitle(rawTarget);
      if (key && !seen.has(key)) {
        seen.add(key);
        links.push(rawTarget);
      }
    }
    match = regex.exec(cleaned);
  }

  return links;
}

/**
 * Extracts unique `#tag` tokens (supporting hyphens, underscores, slashes, and
 * accented characters), while ignoring Markdown headings (`# Title`), hex colors,
 * URL fragments, and fenced/inline code blocks.
 */
export function parseTags(markdown: string): string[] {
  const cleaned = stripCodeBlocks(markdown);
  if (!cleaned) return [];

  // Strip Markdown ATX heading markers at line starts so `# Heading` is never confused
  const withoutHeadings = cleaned.replace(/^[ \t]*#{1,6}[ \t]+/gm, '');

  // Match `#tag` preceded by start-of-string, whitespace, or opening punctuation
  const regex = /(?:^|[\s(\[{,;])#([A-Za-z0-9\u00C0-\u024F][A-Za-z0-9\u00C0-\u024F_/-]*)/g;
  const tags: string[] = [];
  const seen = new Set<string>();

  let match: RegExpExecArray | null = regex.exec(withoutHeadings);
  while (match !== null) {
    const raw = (match[1] || '').replace(/[/-]+$/, '');
    if (raw) {
      const lower = raw.toLowerCase();
      const hasLetter = /[a-z\u00C0-\u024F]/i.test(lower);
      const isHexColor = /^[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(lower);
      if (hasLetter && !isHexColor && !seen.has(lower)) {
        seen.add(lower);
        tags.push(lower);
      }
    }
    match = regex.exec(withoutHeadings);
  }

  return tags;
}

/**
 * Refreshes `.links` and `.tags` on a VaultNote directly from its Markdown content.
 */
export function enrichVaultNote(note: VaultNote): VaultNote {
  return {
    ...note,
    links: parseWikilinks(note.content),
    tags: parseTags(note.content),
  };
}

function buildNoteLookup(notes: VaultNote[]): Map<string, VaultNote> {
  const lookup = new Map<string, VaultNote>();
  for (const note of notes) {
    const byTitle = normalizeNoteTitle(note.title);
    if (byTitle && !lookup.has(byTitle)) {
      lookup.set(byTitle, note);
    }

    const baseName = note.path.split(/[\\/]/).pop() || note.path;
    const byFile = normalizeNoteTitle(baseName);
    if (byFile && !lookup.has(byFile)) {
      lookup.set(byFile, note);
    }

    const byFullPath = normalizeNoteTitle(note.path.replace(/\\/g, '/'));
    if (byFullPath && !lookup.has(byFullPath)) {
      lookup.set(byFullPath, note);
    }
  }
  return lookup;
}

function extractBacklinkSnippet(content: string, targetNorm: string): string {
  const lines = content.split(/\r?\n/);
  const linkPattern = /\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\]/g;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || !trimmed.includes('[[')) continue;
    linkPattern.lastIndex = 0;
    let m: RegExpExecArray | null = linkPattern.exec(trimmed);
    while (m !== null) {
      if (normalizeNoteTitle(m[1] || '') === targetNorm) {
        const clean = trimmed.replace(/^[-*•>\s]+/, '').replace(/\s+/g, ' ');
        return clean.length > 160 ? `${clean.slice(0, 157).trimEnd()}…` : clean;
      }
      m = linkPattern.exec(trimmed);
    }
  }

  const fallback = content.replace(/\s+/g, ' ').trim();
  return fallback.length > 140 ? `${fallback.slice(0, 137).trimEnd()}…` : fallback;
}

/**
 * Computes backlinks for every note in the Vault: maps each target note `id`
 * to all other notes referencing it via `[[wikilinks]]`, with a context snippet.
 */
export function computeBacklinks(notes: VaultNote[]): Record<string, VaultBacklink[]> {
  const result: Record<string, VaultBacklink[]> = {};
  for (const note of notes) {
    result[note.id] = [];
  }

  const lookup = buildNoteLookup(notes);

  for (const source of notes) {
    const outgoing = parseWikilinks(source.content);
    const linkedTargetIds = new Set<string>();

    for (const rawTarget of outgoing) {
      const targetNorm = normalizeNoteTitle(rawTarget);
      const targetNote = lookup.get(targetNorm);
      if (!targetNote || targetNote.id === source.id) continue;
      if (linkedTargetIds.has(targetNote.id)) continue;
      linkedTargetIds.add(targetNote.id);

      result[targetNote.id].push({
        sourceId: source.id,
        sourceTitle: source.title,
        sourcePath: source.path,
        snippet: extractBacklinkSnippet(source.content, targetNorm),
      });
    }
  }

  return result;
}

const PREFERRED_FOLDER_ORDER = ['arquitetura', 'conceitos', 'ia', 'regras', 'daily'];

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Builds deterministic radial/clustered Knowledge Graph data in canvas space
 * `0..900 x 0..600`, grouped by folder, with wikilink edges, optional tag edges,
 * node degree, and orphan detection.
 */
export function buildKnowledgeGraph(
  notes: VaultNote[],
  includeTagEdges = false
): VaultGraphData {
  if (notes.length === 0) {
    return { nodes: [], edges: [] };
  }

  const lookup = buildNoteLookup(notes);
  const edges: VaultGraphEdge[] = [];
  const degreeMap = new Map<string, number>();
  for (const n of notes) {
    degreeMap.set(n.id, 0);
  }

  const seenWikilinkPairs = new Set<string>();
  const noteTagsMap = new Map<string, string[]>();

  for (const note of notes) {
    const tags = note.tags.length > 0 ? note.tags : parseTags(note.content);
    noteTagsMap.set(note.id, tags);

    const links = parseWikilinks(note.content);
    for (const rawTarget of links) {
      const targetNote = lookup.get(normalizeNoteTitle(rawTarget));
      if (!targetNote || targetNote.id === note.id) continue;

      const pairKey = `${note.id}->${targetNote.id}`;
      if (seenWikilinkPairs.has(pairKey)) continue;
      seenWikilinkPairs.add(pairKey);

      edges.push({
        id: `wl-${note.id}-${targetNote.id}`,
        source: note.id,
        target: targetNote.id,
        kind: 'wikilink',
      });
      degreeMap.set(note.id, (degreeMap.get(note.id) || 0) + 1);
      degreeMap.set(targetNote.id, (degreeMap.get(targetNote.id) || 0) + 1);
    }
  }

  if (includeTagEdges) {
    for (let i = 0; i < notes.length; i += 1) {
      const a = notes[i];
      const aTags = new Set(noteTagsMap.get(a.id) || []);
      if (aTags.size === 0) continue;

      for (let j = i + 1; j < notes.length; j += 1) {
        const b = notes[j];
        const bTags = noteTagsMap.get(b.id) || [];
        const shared = bTags.find((t) => aTags.has(t));
        if (!shared) continue;

        edges.push({
          id: `tag-${a.id}-${b.id}-${shared}`,
          source: a.id,
          target: b.id,
          kind: 'tag',
        });
        degreeMap.set(a.id, (degreeMap.get(a.id) || 0) + 1);
        degreeMap.set(b.id, (degreeMap.get(b.id) || 0) + 1);
      }
    }
  }

  // Group notes by folder deterministically
  const folderGroups = new Map<string, VaultNote[]>();
  for (const note of notes) {
    const folder = (note.folder || 'geral').trim().toLowerCase() || 'geral';
    if (!folderGroups.has(folder)) {
      folderGroups.set(folder, []);
    }
    folderGroups.get(folder)!.push(note);
  }

  const sortedFolders = Array.from(folderGroups.keys()).sort((a, b) => {
    const ia = PREFERRED_FOLDER_ORDER.indexOf(a);
    const ib = PREFERRED_FOLDER_ORDER.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });

  const CANVAS_CX = 450;
  const CANVAS_CY = 300;
  const CLUSTER_RX = sortedFolders.length <= 2 ? 220 : 270;
  const CLUSTER_RY = sortedFolders.length <= 2 ? 120 : 175;

  const graphNodes: VaultGraphNode[] = [];

  sortedFolders.forEach((folder, folderIdx) => {
    const group = [...(folderGroups.get(folder) || [])].sort((a, b) =>
      a.title.localeCompare(b.title)
    );

    const clusterAngle =
      sortedFolders.length === 1
        ? 0
        : -Math.PI / 2 + (folderIdx / sortedFolders.length) * Math.PI * 2;

    const clusterCx =
      sortedFolders.length === 1
        ? CANVAS_CX
        : CANVAS_CX + Math.cos(clusterAngle) * CLUSTER_RX;
    const clusterCy =
      sortedFolders.length === 1
        ? CANVAS_CY
        : CANVAS_CY + Math.sin(clusterAngle) * CLUSTER_RY;

    group.forEach((note, idx) => {
      let x = clusterCx;
      let y = clusterCy;

      if (group.length > 1) {
        const localRadius =
          sortedFolders.length === 1
            ? Math.min(210, 90 + group.length * 14)
            : Math.min(105, 52 + group.length * 11);
        const angle = clusterAngle + (idx / group.length) * Math.PI * 2 + 0.35;
        x = clusterCx + Math.cos(angle) * localRadius;
        y = clusterCy + Math.sin(angle) * localRadius;
      }

      const degree = degreeMap.get(note.id) || 0;
      graphNodes.push({
        id: note.id,
        title: note.title,
        folder: note.folder,
        tags: noteTagsMap.get(note.id) || [],
        degree,
        x: Math.round(clamp(x, 65, 835)),
        y: Math.round(clamp(y, 55, 545)),
        isOrphan: degree === 0,
      });
    });
  });

  return {
    nodes: graphNodes,
    edges,
  };
}

function formatLocalDateIso(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Creates a Portuguese Obsidian-style daily note (`daily/YYYY-MM-DD.md`)
 * linked to `[[Arquitetura Synapse]]` with `#daily` tag.
 */
export function createDailyNote(date: Date = new Date()): VaultNote {
  const dateStr = formatLocalDateIso(date);
  const nowIso = date.toISOString();

  const content = [
    `# Nota Diária — ${dateStr}`,
    '',
    '#daily #synapse',
    '',
    '> [!TIP] Conecte esta nota usando `[[wikilinks]]` para expandir o Grafo de Conhecimento.',
    '',
    '## Foco do Dia',
    '- [ ] Revisar prioridades de [[Arquitetura Synapse]]',
    '- [ ] Validar economia de tokens em [[Economia de Tokens & Cache]]',
    '- [ ] Conferir execuções de [[Workflows Multi-Agente]]',
    '',
    '## Decisões & Aprendizados',
    '- ',
    '',
    '## Notas Rápidas',
    '- ',
    '',
  ].join('\n');

  return enrichVaultNote({
    id: `vault-daily-${dateStr}`,
    title: dateStr,
    folder: 'daily',
    path: `daily/${dateStr}.md`,
    content,
    tags: [],
    links: [],
    pinned: false,
    updatedAt: nowIso,
  });
}

function summarizeNoteExcerpt(content: string): string {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && !l.startsWith('> [!'));
  const first = lines[0] || '';
  const clean = first.replace(/^[-*•]\s*(\[[ xX]\]\s*)?/, '').trim();
  if (!clean) return 'Nota estruturada no Knowledge Vault.';
  return clean.length > 130 ? `${clean.slice(0, 127).trimEnd()}…` : clean;
}

/**
 * Produces a concise Markdown digest combining Synapse Brain memories and
 * pinned/key Obsidian Vault notes for syncing to `CLAUDE.md`, `AGENTS.md`,
 * and `GEMINI.md`.
 */
export function formatVaultSummaryForAgents(
  notes: VaultNote[],
  memories: BrainMemoryItem[]
): string {
  const brainSection = formatBrainForClaudeMd(memories);

  if (!notes || notes.length === 0) {
    return brainSection;
  }

  const prioritized = [...notes]
    .sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      const degDiff = (b.links?.length || 0) - (a.links?.length || 0);
      if (degDiff !== 0) return degDiff;
      return b.updatedAt.localeCompare(a.updatedAt);
    })
    .slice(0, 10);

  const vaultLines: string[] = [
    '## Obsidian Knowledge Vault — Índice de Notas-Chave',
    '',
    `_Total de ${notes.length} notas conectadas no Vault local (${prioritized.length} destaques abaixo)._`,
    '',
  ];

  for (const note of prioritized) {
    const pinMarker = note.pinned ? '[PINNED] ' : '';
    const tags = note.tags.length > 0 ? note.tags : parseTags(note.content);
    const links = note.links.length > 0 ? note.links : parseWikilinks(note.content);
    const tagPart = tags.length > 0 ? ` · tags: ${tags.map((t) => `\`#${t}\``).join(', ')}` : '';
    const linkPart =
      links.length > 0 ? ` · links: ${links.slice(0, 4).map((l) => `[[${l}]]`).join(', ')}` : '';
    const excerpt = summarizeNoteExcerpt(note.content);

    vaultLines.push(
      `- **${pinMarker}[[${note.title}]]** (\`${note.path}\`${tagPart}${linkPart}): ${excerpt}`
    );
  }

  return `${brainSection}\n\n${vaultLines.join('\n')}`;
}
