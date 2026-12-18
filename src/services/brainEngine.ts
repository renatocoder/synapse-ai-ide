import type {
  AIModel,
  BrainCategory,
  BrainConfig,
  BrainFileSnippet,
  BrainMemoryItem,
  BrainRetrievalResult,
  BrainVaultSnippet,
  IDEFile,
  ProviderConfig,
  VaultNote,
} from '../types/ide';

export interface AutoRouteResult {
  modelId: string;
  tier: 'eco' | 'balanced' | 'frontier';
  reason: string;
  estimatedSavingsPct: number;
}

export interface ChatTurnMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface TrimHistoryResult {
  trimmedMessages: ChatTurnMessage[];
  savedTokens: number;
  droppedCount: number;
  summaryApplied: boolean;
}

export type BrainMemoryCandidate = Omit<
  BrainMemoryItem,
  'id' | 'usageCount' | 'createdAt' | 'updatedAt'
>;

const STOP_WORDS = new Set([
  // Portuguese
  'a', 'ao', 'aos', 'as', 'ate', 'com', 'como', 'da', 'das', 'de', 'dela', 'dele',
  'depois', 'do', 'dos', 'e', 'ela', 'ele', 'em', 'entre', 'era', 'essa', 'esse',
  'esta', 'este', 'estou', 'eu', 'foi', 'ha', 'isso', 'isto', 'ja', 'la', 'mais',
  'mas', 'me', 'mesmo', 'meu', 'minha', 'muito', 'na', 'nao', 'nas', 'nem', 'no',
  'nos', 'nossa', 'nosso', 'num', 'numa', 'o', 'os', 'ou', 'para', 'pela', 'pelo',
  'pode', 'por', 'porque', 'qual', 'quais', 'quando', 'que', 'quem', 'se', 'sem',
  'ser', 'seu', 'sua', 'sim', 'so', 'sobre', 'sao', 'tambem', 'tem', 'ter', 'um',
  'uma', 'umas', 'uns', 'vai', 'voce', 'voces',
  // English
  'about', 'all', 'an', 'and', 'any', 'are', 'as', 'at', 'be', 'been', 'but', 'by',
  'can', 'do', 'does', 'for', 'from', 'had', 'has', 'have', 'he', 'her', 'here',
  'his', 'how', 'if', 'in', 'into', 'is', 'it', 'its', 'just', 'me', 'more', 'my',
  'no', 'not', 'of', 'on', 'or', 'our', 'out', 'she', 'should', 'so', 'some', 'than',
  'that', 'the', 'their', 'them', 'then', 'there', 'these', 'they', 'this', 'to',
  'up', 'us', 'was', 'we', 'were', 'what', 'when', 'where', 'which', 'who', 'why',
  'will', 'with', 'would', 'you', 'your',
]);

function estimateTextTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function tokenize(text: string): string[] {
  const normalized = normalizeText(text);
  const rawTokens = normalized.match(/[a-z0-9_]+/g) || [];
  const result: string[] = [];
  for (const tok of rawTokens) {
    if (tok.length < 2) continue;
    if (STOP_WORDS.has(tok)) continue;
    result.push(tok);
  }
  return result;
}

function buildTermFreq(tokens: string[]): Map<string, number> {
  const tf = new Map<string, number>();
  for (const t of tokens) {
    tf.set(t, (tf.get(t) || 0) + 1);
  }
  return tf;
}

function truncateToTokenBudget(text: string, maxTokens: number): string {
  if (maxTokens <= 0) return '';
  const maxChars = maxTokens * 4;
  if (text.length <= maxChars) return text;
  if (maxChars <= 4) return text.slice(0, maxChars);
  return `${text.slice(0, maxChars - 1).trimEnd()}…`;
}

interface FileChunk {
  fileId: string;
  filePath: string;
  snippet: string;
  tokens: string[];
  pathTokens: string[];
}

function chunkWorkspaceFiles(files: IDEFile[]): FileChunk[] {
  const chunks: FileChunk[] = [];
  const MAX_CHUNK_CHARS = 460;

  for (const file of files) {
    const content = file.content.trim();
    if (!content) continue;
    const pathTokens = tokenize(`${file.name} ${file.path}`);

    // Split by markdown headings or blank-line paragraphs first
    const rawBlocks = content
      .split(/\n{2,}|(?=^#{1,3}\s)/m)
      .map((b) => b.trim())
      .filter(Boolean);

    let buffer = '';
    const flush = () => {
      const clean = buffer.trim();
      if (!clean) return;
      const snippet =
        clean.length > MAX_CHUNK_CHARS
          ? `${clean.slice(0, MAX_CHUNK_CHARS - 1).trimEnd()}…`
          : clean;
      chunks.push({
        fileId: file.id,
        filePath: file.path,
        snippet,
        tokens: tokenize(snippet),
        pathTokens,
      });
      buffer = '';
    };

    for (const block of rawBlocks) {
      if (!buffer) {
        buffer = block;
      } else if (buffer.length + 2 + block.length <= MAX_CHUNK_CHARS) {
        buffer = `${buffer}\n\n${block}`;
      } else {
        flush();
        buffer = block;
      }
      if (buffer.length >= MAX_CHUNK_CHARS) {
        flush();
      }
    }
    flush();
  }

  return chunks;
}

function computeTfIdfOverlapScore(
  queryTerms: string[],
  docTf: Map<string, number>,
  docLength: number,
  idf: Map<string, number>,
  boostTokens: string[] = []
): number {
  if (queryTerms.length === 0 || docLength === 0) return 0;

  const uniqueQuery = Array.from(new Set(queryTerms));
  const boostSet = new Set(boostTokens);

  let weightedHit = 0;
  let totalQueryWeight = 0;
  let matchedCount = 0;
  let boostBonus = 0;

  for (const term of uniqueQuery) {
    const termIdf = idf.get(term) ?? 1.2;
    totalQueryWeight += termIdf;

    const count = docTf.get(term) || 0;
    if (count > 0) {
      matchedCount += 1;
      // Sublinear TF damping normalized by document length
      const tfWeight = (1 + Math.log(count)) / Math.sqrt(Math.max(4, docLength));
      weightedHit += termIdf * Math.min(1.5, tfWeight * 3.2);
    } else {
      // Partial prefix match for longer technical terms (e.g. "segur" -> "seguranca")
      if (term.length >= 4) {
        for (const docTerm of docTf.keys()) {
          if (docTerm.startsWith(term) || term.startsWith(docTerm)) {
            if (Math.min(docTerm.length, term.length) >= 4) {
              matchedCount += 0.5;
              weightedHit += termIdf * 0.45;
              break;
            }
          }
        }
      }
    }

    if (boostSet.has(term)) {
      boostBonus += 0.22;
    }
  }

  if (matchedCount === 0 && boostBonus === 0) return 0;

  const coverage = matchedCount / uniqueQuery.length;
  const tfidfPart = totalQueryWeight > 0 ? weightedHit / totalQueryWeight : 0;
  const raw = tfidfPart * 0.65 + coverage * 0.35 + Math.min(0.45, boostBonus);
  return Number(Math.min(1, raw).toFixed(3));
}

interface VaultChunk {
  noteId: string;
  title: string;
  path: string;
  pinned: boolean;
  snippet: string;
  tokens: string[];
  boostTokens: string[];
}

function chunkVaultNotes(vaultNotes: VaultNote[]): VaultChunk[] {
  const chunks: VaultChunk[] = [];
  const MAX_CHUNK_CHARS = 420;

  for (const note of vaultNotes) {
    const content = note.content.trim();
    if (!content) continue;
    const boostTokens = tokenize(
      `${note.title} ${note.folder} ${(note.tags || []).join(' ')} ${(note.links || []).join(' ')}`
    );

    const rawBlocks = content
      .split(/\n{2,}|(?=^#{1,3}\s)/m)
      .map((b) => b.trim())
      .filter(Boolean);

    let buffer = '';
    const flush = () => {
      const clean = buffer.trim();
      if (!clean) return;
      const snippet =
        clean.length > MAX_CHUNK_CHARS
          ? `${clean.slice(0, MAX_CHUNK_CHARS - 1).trimEnd()}…`
          : clean;
      chunks.push({
        noteId: note.id,
        title: note.title,
        path: note.path,
        pinned: Boolean(note.pinned),
        snippet,
        tokens: tokenize(snippet),
        boostTokens,
      });
      buffer = '';
    };

    for (const block of rawBlocks) {
      if (!buffer) {
        buffer = block;
      } else if (buffer.length + 2 + block.length <= MAX_CHUNK_CHARS) {
        buffer = `${buffer}\n\n${block}`;
      } else {
        flush();
        buffer = block;
      }
      if (buffer.length >= MAX_CHUNK_CHARS) {
        flush();
      }
    }
    flush();
  }

  return chunks;
}

function formatBrainPrompt(
  memories: Array<{ item: BrainMemoryItem; renderedLine: string }>,
  snippets: BrainFileSnippet[],
  vaultSnippets: BrainVaultSnippet[] = []
): string {
  if (memories.length === 0 && snippets.length === 0 && vaultSnippets.length === 0) return '';

  const sections: string[] = ['[SYNAPSE BRAIN — Memória & Contexto Relevante]'];

  if (memories.length > 0) {
    sections.push('### Memórias');
    for (const m of memories) {
      sections.push(m.renderedLine);
    }
  }

  if (vaultSnippets.length > 0) {
    sections.push('### Notas do Vault (Obsidian)');
    for (const v of vaultSnippets) {
      sections.push(`- [[${v.title}]] (${v.path}, score ${v.score.toFixed(2)}):\n${v.snippet}`);
    }
  }

  if (snippets.length > 0) {
    sections.push('### Trechos do Workspace');
    for (const s of snippets) {
      sections.push(`- ${s.filePath} (score ${s.score.toFixed(2)}):\n${s.snippet}`);
    }
  }

  return sections.join('\n');
}

/**
 * Active Brain RAG retrieval:
 * - Always prioritizes pinned memories first (within budget)
 * - Scores remaining memories, chunked workspace files, and optional Obsidian Vault notes
 *   via normalized TF-IDF + keyword/tag boost
 * - Strictly enforces config.maxInjectedTokens to prevent token bloat
 */
export function retrieveBrainContext(
  query: string,
  memories: BrainMemoryItem[],
  files: IDEFile[],
  config: BrainConfig,
  vaultNotes: VaultNote[] = []
): BrainRetrievalResult {
  if (!config.enabled) {
    return {
      memories: [],
      fileSnippets: [],
      vaultSnippets: [],
      injectedPrompt: '',
      estimatedTokens: 0,
    };
  }

  const maxTokens = Math.max(40, config.maxInjectedTokens || 600);
  const topK = Math.max(1, config.topK || 5);
  const queryTerms = tokenize(query);

  const fileChunks = queryTerms.length > 0 ? chunkWorkspaceFiles(files) : [];
  const vaultChunks = queryTerms.length > 0 && vaultNotes.length > 0 ? chunkVaultNotes(vaultNotes) : [];

  // Build corpus DF for IDF weighting across memories + file chunks + vault chunks
  const df = new Map<string, number>();
  const memoryDocs = memories.map((mem) => {
    const titleTokens = tokenize(mem.title);
    const contentTokens = tokenize(mem.content);
    const tagTokens = mem.tags.flatMap((t) => tokenize(t));
    // Title & tags repeated lightly to elevate signal in TF
    const combined = [...titleTokens, ...titleTokens, ...tagTokens, ...tagTokens, ...contentTokens];
    const unique = new Set(combined);
    for (const tok of unique) {
      df.set(tok, (df.get(tok) || 0) + 1);
    }
    return {
      mem,
      tf: buildTermFreq(combined),
      length: combined.length,
      boostTokens: [...titleTokens, ...tagTokens],
    };
  });

  for (const chunk of fileChunks) {
    const unique = new Set([...chunk.tokens, ...chunk.pathTokens]);
    for (const tok of unique) {
      df.set(tok, (df.get(tok) || 0) + 1);
    }
  }

  for (const chunk of vaultChunks) {
    const unique = new Set([...chunk.tokens, ...chunk.boostTokens]);
    for (const tok of unique) {
      df.set(tok, (df.get(tok) || 0) + 1);
    }
  }

  const corpusSize = Math.max(1, memories.length + fileChunks.length + vaultChunks.length);
  const idf = new Map<string, number>();
  for (const [term, count] of df.entries()) {
    idf.set(term, Math.log((corpusSize + 1) / (count + 1)) + 1);
  }

  // Score memories
  const scoredMemories = memoryDocs.map((doc) => {
    const baseScore =
      queryTerms.length > 0
        ? computeTfIdfOverlapScore(queryTerms, doc.tf, doc.length, idf, doc.boostTokens)
        : 0.1;
    const usageBonus = Math.min(0.06, (doc.mem.usageCount || 0) * 0.008);
    const score = Number(Math.min(1, baseScore + (baseScore > 0 ? usageBonus : 0)).toFixed(3));
    return { mem: doc.mem, score };
  });

  // Partition pinned vs unpinned
  const pinnedMemories = scoredMemories
    .filter((entry) => entry.mem.pinned)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.mem.usageCount !== a.mem.usageCount) return b.mem.usageCount - a.mem.usageCount;
      return b.mem.updatedAt.localeCompare(a.mem.updatedAt);
    });

  const unpinnedMemories = scoredMemories
    .filter((entry) => !entry.mem.pinned && (queryTerms.length === 0 || entry.score > 0))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.mem.usageCount !== a.mem.usageCount) return b.mem.usageCount - a.mem.usageCount;
      return b.mem.updatedAt.localeCompare(a.mem.updatedAt);
    });

  const selectedMemories: Array<{ item: BrainMemoryItem; renderedLine: string }> = [];
  const selectedSnippets: BrainFileSnippet[] = [];
  const selectedVaultSnippets: BrainVaultSnippet[] = [];

  const renderMemoryLine = (m: BrainMemoryItem, maxLineTokens?: number): string => {
    const prefix = `- [${m.category.toUpperCase()}] ${m.title}: `;
    const full = `${prefix}${m.content.trim()}`;
    if (maxLineTokens !== undefined && estimateTextTokens(full) > maxLineTokens) {
      const avail = maxLineTokens - estimateTextTokens(prefix);
      if (avail < 6) return '';
      return `${prefix}${truncateToTokenBudget(m.content.trim(), avail)}`;
    }
    return full;
  };

  // 1. Add pinned memories first, strictly respecting maxTokens
  for (const { mem } of pinnedMemories) {
    const line = renderMemoryLine(mem);
    const candidatePrompt = formatBrainPrompt(
      [...selectedMemories, { item: mem, renderedLine: line }],
      selectedSnippets,
      selectedVaultSnippets
    );
    if (estimateTextTokens(candidatePrompt) <= maxTokens) {
      selectedMemories.push({ item: mem, renderedLine: line });
    } else {
      const currentTokens = estimateTextTokens(
        formatBrainPrompt(selectedMemories, selectedSnippets, selectedVaultSnippets)
      );
      const headerAllowance = selectedMemories.length === 0 ? 18 : 2;
      const remainingTokens = maxTokens - currentTokens - headerAllowance;
      if (remainingTokens >= 14) {
        const clipped = renderMemoryLine(mem, remainingTokens);
        if (clipped) {
          const checkPrompt = formatBrainPrompt(
            [...selectedMemories, { item: mem, renderedLine: clipped }],
            selectedSnippets,
            selectedVaultSnippets
          );
          if (estimateTextTokens(checkPrompt) <= maxTokens) {
            selectedMemories.push({ item: mem, renderedLine: clipped });
          }
        }
      }
    }
  }

  // 2. Add top-scoring non-pinned memories up to topK total
  for (const { mem } of unpinnedMemories) {
    if (selectedMemories.length >= topK) break;

    const line = renderMemoryLine(mem);
    const candidatePrompt = formatBrainPrompt(
      [...selectedMemories, { item: mem, renderedLine: line }],
      selectedSnippets,
      selectedVaultSnippets
    );
    if (estimateTextTokens(candidatePrompt) <= maxTokens) {
      selectedMemories.push({ item: mem, renderedLine: line });
    } else {
      const currentTokens = estimateTextTokens(
        formatBrainPrompt(selectedMemories, selectedSnippets, selectedVaultSnippets)
      );
      const headerAllowance = selectedMemories.length === 0 ? 18 : 2;
      const remainingTokens = maxTokens - currentTokens - headerAllowance;
      if (remainingTokens >= 18) {
        const clipped = renderMemoryLine(mem, remainingTokens);
        if (clipped) {
          const checkPrompt = formatBrainPrompt(
            [...selectedMemories, { item: mem, renderedLine: clipped }],
            selectedSnippets,
            selectedVaultSnippets
          );
          if (estimateTextTokens(checkPrompt) <= maxTokens) {
            selectedMemories.push({ item: mem, renderedLine: clipped });
          }
        }
      }
    }
  }

  // 3. Score and add relevant Obsidian Vault notes & Workspace file chunks ranked jointly by score
  if (queryTerms.length > 0 && (vaultChunks.length > 0 || fileChunks.length > 0)) {
    type RankedCandidate =
      | { kind: 'vault'; chunk: VaultChunk; score: number }
      | { kind: 'file'; chunk: FileChunk; score: number };

    const candidates: RankedCandidate[] = [];

    for (const chunk of vaultChunks) {
      const combined = [...chunk.tokens, ...chunk.boostTokens];
      const tf = buildTermFreq(combined);
      const rawScore = computeTfIdfOverlapScore(
        queryTerms,
        tf,
        combined.length,
        idf,
        chunk.boostTokens
      );
      if (rawScore >= 0.1) {
        const score = Number(Math.min(1, rawScore + (chunk.pinned ? 0.05 : 0)).toFixed(3));
        candidates.push({ kind: 'vault', chunk, score });
      }
    }

    for (const chunk of fileChunks) {
      const combined = [...chunk.tokens, ...chunk.pathTokens];
      const tf = buildTermFreq(combined);
      const score = computeTfIdfOverlapScore(
        queryTerms,
        tf,
        combined.length,
        idf,
        chunk.pathTokens
      );
      if (score >= 0.1) {
        candidates.push({ kind: 'file', chunk, score });
      }
    }

    candidates.sort((a, b) => b.score - a.score);

    const perFileCount = new Map<string, number>();
    const perNoteCount = new Map<string, number>();
    const MAX_FILE_SNIPPETS = 3;
    const MAX_VAULT_SNIPPETS = 3;

    for (const entry of candidates) {
      if (entry.kind === 'vault') {
        if (selectedVaultSnippets.length >= MAX_VAULT_SNIPPETS) continue;
        const countForNote = perNoteCount.get(entry.chunk.noteId) || 0;
        if (countForNote >= 2) continue;

        const candidateVault: BrainVaultSnippet = {
          noteId: entry.chunk.noteId,
          title: entry.chunk.title,
          path: entry.chunk.path,
          snippet: entry.chunk.snippet,
          score: entry.score,
        };
        const candidatePrompt = formatBrainPrompt(selectedMemories, selectedSnippets, [
          ...selectedVaultSnippets,
          candidateVault,
        ]);

        if (estimateTextTokens(candidatePrompt) <= maxTokens) {
          selectedVaultSnippets.push(candidateVault);
          perNoteCount.set(entry.chunk.noteId, countForNote + 1);
        } else {
          const currentTokens = estimateTextTokens(
            formatBrainPrompt(selectedMemories, selectedSnippets, selectedVaultSnippets)
          );
          const overhead =
            (selectedVaultSnippets.length === 0 ? 12 : 0) +
            estimateTextTokens(`- [[${entry.chunk.title}]] (${entry.chunk.path}, score 0.00):\n`) +
            2;
          const remainingTokens = maxTokens - currentTokens - overhead;
          if (remainingTokens >= 20) {
            const clippedVault: BrainVaultSnippet = {
              ...candidateVault,
              snippet: truncateToTokenBudget(entry.chunk.snippet, remainingTokens),
            };
            const checkPrompt = formatBrainPrompt(selectedMemories, selectedSnippets, [
              ...selectedVaultSnippets,
              clippedVault,
            ]);
            if (estimateTextTokens(checkPrompt) <= maxTokens) {
              selectedVaultSnippets.push(clippedVault);
              perNoteCount.set(entry.chunk.noteId, countForNote + 1);
            }
          }
        }
      } else {
        if (selectedSnippets.length >= MAX_FILE_SNIPPETS) continue;
        const countForFile = perFileCount.get(entry.chunk.fileId) || 0;
        if (countForFile >= 2) continue;

        const candidateSnippet: BrainFileSnippet = {
          fileId: entry.chunk.fileId,
          filePath: entry.chunk.filePath,
          snippet: entry.chunk.snippet,
          score: entry.score,
        };
        const candidatePrompt = formatBrainPrompt(
          selectedMemories,
          [...selectedSnippets, candidateSnippet],
          selectedVaultSnippets
        );

        if (estimateTextTokens(candidatePrompt) <= maxTokens) {
          selectedSnippets.push(candidateSnippet);
          perFileCount.set(entry.chunk.fileId, countForFile + 1);
        } else {
          const currentTokens = estimateTextTokens(
            formatBrainPrompt(selectedMemories, selectedSnippets, selectedVaultSnippets)
          );
          const overhead =
            (selectedSnippets.length === 0 ? 10 : 0) +
            estimateTextTokens(`- ${entry.chunk.filePath} (score 0.00):\n`) +
            2;
          const remainingTokens = maxTokens - currentTokens - overhead;
          if (remainingTokens >= 20) {
            const clippedSnippet: BrainFileSnippet = {
              ...candidateSnippet,
              snippet: truncateToTokenBudget(entry.chunk.snippet, remainingTokens),
            };
            const checkPrompt = formatBrainPrompt(
              selectedMemories,
              [...selectedSnippets, clippedSnippet],
              selectedVaultSnippets
            );
            if (estimateTextTokens(checkPrompt) <= maxTokens) {
              selectedSnippets.push(clippedSnippet);
              perFileCount.set(entry.chunk.fileId, countForFile + 1);
            }
          }
        }
      }
    }
  }

  let injectedPrompt = formatBrainPrompt(
    selectedMemories,
    selectedSnippets,
    selectedVaultSnippets
  );
  if (estimateTextTokens(injectedPrompt) > maxTokens) {
    injectedPrompt = truncateToTokenBudget(injectedPrompt, maxTokens);
  }

  return {
    memories: selectedMemories.map((m) => m.item),
    fileSnippets: selectedSnippets,
    vaultSnippets: selectedVaultSnippets,
    injectedPrompt,
    estimatedTokens: estimateTextTokens(injectedPrompt),
  };
}

const FRONTIER_PATTERNS = [
  /\b(arquitetura|architecture|microservic\w*|system design|distribu[ií]d\w*)\b/i,
  /\b(seguran[cç]a|security|owasp|vulnerabilid\w*|auditoria|audit|xss|sql injection|pentest)\b/i,
  /\b(debug\w*|depur\w*|stack\s*trace|race condition|deadlock|memory leak|causa raiz|root cause)\b/i,
  /\b(refator\w*|refactor\w*|migra[cç][aã]o|migration|algoritm\w*|complexidade|n\+1|code review|revis[aã]o de c[oó]digo)\b/i,
  /\b(multi-?agent\w*|orquestra\w*|produc[aã]o|production|incident\w*|rollback)\b/i,
];

const ECO_PATTERNS = [
  /\b(tradu[zç]\w*|translate|translation)\b/i,
  /\b(resum[aoe]\w*|summarize|summary|tl;?dr)\b/i,
  /\b(format[ae]\w*|prettify|lint|ortografia|gram[aá]tica|corrige|corrija)\b/i,
  /\b(o que [eé]|what is|defina|define|explique brevemente|briefly explain)\b/i,
  /\b(converta|convert|mensagem de commit|commit message|renomeie|rename|ol[aá]|oi|hello|hi)\b/i,
];

function averagePricePer1M(model: AIModel): number {
  return model.inputPricePer1M * 0.7 + model.outputPricePer1M * 0.3;
}

/**
 * Smart Cost-Aware Auto-Router:
 * - Short/simple questions, translations, summaries, formatting -> cheapest fast/local enabled model
 * - Architecture, security audit, complex debugging/refactoring -> frontier model
 * - Balanced tasks -> mid-tier reasoning/fast model
 */
export function autoRouteModel(
  prompt: string,
  models: AIModel[],
  providers: ProviderConfig[]
): AutoRouteResult {
  const providerMap = new Map(providers.map((p) => [p.id, p]));
  const availableModels = models.filter((m) => {
    const prov = providerMap.get(m.providerId);
    return m.enabled && (!prov || prov.enabled);
  });
  const pool = availableModels.length > 0 ? availableModels : models;

  if (pool.length === 0) {
    return {
      modelId: 'gemini-2-5-flash',
      tier: 'eco',
      reason: 'Fallback padrão (nenhum modelo habilitado no catálogo).',
      estimatedSavingsPct: 0,
    };
  }

  // Reference frontier price (Claude 3.7 Sonnet or highest priced enabled model) for savings calculation
  const refFrontier =
    pool.find((m) => m.id === 'claude-3-7-sonnet') ||
    [...pool].sort((a, b) => averagePricePer1M(b) - averagePricePer1M(a))[0];
  const refPrice = Math.max(0.01, averagePricePer1M(refFrontier));

  const calcSavingsPct = (chosen: AIModel): number => {
    const chosenPrice = averagePricePer1M(chosen);
    if (chosenPrice === 0) return 100;
    const pct = Math.round(((refPrice - chosenPrice) / refPrice) * 100);
    return Math.max(0, Math.min(99, pct));
  };

  const trimmed = prompt.trim();
  const hasCodeBlock = /```/.test(trimmed);
  const frontierHits = FRONTIER_PATTERNS.filter((re) => re.test(trimmed)).length;
  const ecoHits = ECO_PATTERNS.filter((re) => re.test(trimmed)).length;
  const isCodePrompt =
    hasCodeBlock || /\b(function|const|class|typescript|python|sql|regex|diff|bug|erro)\b/i.test(trimmed);

  const isFrontier = frontierHits > 0 || trimmed.length > 520 || (hasCodeBlock && trimmed.length > 220);
  const isEco = !isFrontier && (ecoHits > 0 || trimmed.length <= 180);

  const isConnected = (providerId: ProviderConfig['id']): boolean => {
    const p = providerMap.get(providerId);
    return Boolean(p && p.enabled && p.status === 'connected');
  };

  const findById = (id: string): AIModel | undefined => pool.find((m) => m.id === id);

  if (isEco) {
    // 1. Prefer connected local Ollama ($0)
    if (isConnected('ollama')) {
      const ollamaModels = pool.filter((m) => m.providerId === 'ollama');
      const localPick =
        (isCodePrompt
          ? ollamaModels.find((m) => m.id.includes('coder'))
          : ollamaModels.find((m) => m.id.includes('llama'))) || ollamaModels[0];
      if (localPick) {
        return {
          modelId: localPick.id,
          tier: 'eco',
          reason: `Tarefa leve roteada para ${localPick.name} (Ollama local conectado · $0/token).`,
          estimatedSavingsPct: 100,
        };
      }
    }

    // 2. Prefer connected ultra-cheap cloud providers (Gemini Flash, DeepSeek, Groq)
    const connectedEcoCandidates = [
      findById('gemini-2-5-flash'),
      findById('deepseek-chat'),
      findById('groq-llama-3-3-70b'),
      findById('claude-3-5-haiku'),
    ].filter((m): m is AIModel => Boolean(m && isConnected(m.providerId)));

    if (connectedEcoCandidates.length > 0) {
      const cheapestLive = [...connectedEcoCandidates].sort(
        (a, b) => averagePricePer1M(a) - averagePricePer1M(b)
      )[0];
      return {
        modelId: cheapestLive.id,
        tier: 'eco',
        reason: `Prompt simples roteado para ${cheapestLive.name} (provedor ativo de menor custo).`,
        estimatedSavingsPct: calcSavingsPct(cheapestLive),
      };
    }

    // 3. Default eco order (Demo Mode / no eco key connected)
    const flash = findById('gemini-2-5-flash');
    if (flash) {
      return {
        modelId: flash.id,
        tier: 'eco',
        reason: `Prompt simples/curto roteado para ${flash.name} (baixa latência e custo mínimo).`,
        estimatedSavingsPct: calcSavingsPct(flash),
      };
    }

    const deepseekChat = findById('deepseek-chat');
    if (deepseekChat) {
      return {
        modelId: deepseekChat.id,
        tier: 'eco',
        reason: `Prompt leve roteado para ${deepseekChat.name} (ultra econômico).`,
        estimatedSavingsPct: calcSavingsPct(deepseekChat),
      };
    }

    const groqFast = findById('groq-llama-3-3-70b');
    if (groqFast) {
      return {
        modelId: groqFast.id,
        tier: 'eco',
        reason: `Prompt leve roteado para ${groqFast.name} (alta velocidade LPU e baixo custo).`,
        estimatedSavingsPct: calcSavingsPct(groqFast),
      };
    }

    const haiku = findById('claude-3-5-haiku');
    if (haiku) {
      return {
        modelId: haiku.id,
        tier: 'eco',
        reason: `Prompt direto roteado para ${haiku.name} (econômico e rápido).`,
        estimatedSavingsPct: calcSavingsPct(haiku),
      };
    }

    // 4. Cheapest enabled model
    const cheapest = [...pool].sort((a, b) => averagePricePer1M(a) - averagePricePer1M(b))[0];
    return {
      modelId: cheapest.id,
      tier: 'eco',
      reason: `Prompt leve roteado para o modelo mais econômico habilitado (${cheapest.name}).`,
      estimatedSavingsPct: calcSavingsPct(cheapest),
    };
  }

  if (isFrontier) {
    // 1. Connected Claude Code local subscription ($0 additional API)
    if (isConnected('claude-code')) {
      const ccModel =
        findById('claude-code-session') || pool.find((m) => m.providerId === 'claude-code');
      if (ccModel) {
        return {
          modelId: ccModel.id,
          tier: 'frontier',
          reason: `Tarefa complexa roteada para ${ccModel.name} (sessão Claude Code conectada · $0 API extra).`,
          estimatedSavingsPct: 100,
        };
      }
    }

    // 2. Connected OpenAI Codex CLI local subscription ($0 additional API)
    if (isConnected('codex-cli')) {
      const codexModel =
        findById('codex-cli-local') || pool.find((m) => m.providerId === 'codex-cli');
      if (codexModel) {
        return {
          modelId: codexModel.id,
          tier: 'frontier',
          reason: `Tarefa complexa roteada para ${codexModel.name} (Codex CLI conectado · $0 API extra).`,
          estimatedSavingsPct: 100,
        };
      }
    }

    // 3. Frontier paid models (prefer connected frontier provider if available)
    const frontierOrder = [
      findById('claude-3-7-sonnet'),
      findById('gemini-2-5-pro'),
      findById('gpt-4o'),
      findById('deepseek-reasoner'),
      findById('grok-3'),
      findById('openrouter-auto'),
    ].filter((m): m is AIModel => Boolean(m));

    const connectedFrontier = frontierOrder.find((m) => isConnected(m.providerId));
    const preferredFrontier =
      connectedFrontier ||
      frontierOrder[0] ||
      [...pool].sort((a, b) => averagePricePer1M(b) - averagePricePer1M(a))[0];

    return {
      modelId: preferredFrontier.id,
      tier: 'frontier',
      reason: `Alta complexidade (arquitetura/segurança/código) — priorizado ${preferredFrontier.name}.`,
      estimatedSavingsPct: calcSavingsPct(preferredFrontier),
    };
  }

  // Balanced tier
  if (isConnected('claude-code')) {
    const ccModel =
      findById('claude-code-session') || pool.find((m) => m.providerId === 'claude-code');
    if (ccModel) {
      return {
        modelId: ccModel.id,
        tier: 'balanced',
        reason: `Prompt intermediário roteado para ${ccModel.name} (sessão local conectada).`,
        estimatedSavingsPct: 100,
      };
    }
  }

  if (isConnected('codex-cli')) {
    const codexModel =
      findById('codex-cli-local') || pool.find((m) => m.providerId === 'codex-cli');
    if (codexModel) {
      return {
        modelId: codexModel.id,
        tier: 'balanced',
        reason: `Prompt intermediário roteado para ${codexModel.name} (Codex CLI conectado).`,
        estimatedSavingsPct: 100,
      };
    }
  }

  const balancedPick =
    (isCodePrompt ? findById('deepseek-chat') || findById('o3-mini') : undefined) ||
    findById('o3-mini') ||
    findById('claude-3-5-haiku') ||
    findById('deepseek-chat') ||
    findById('gemini-2-5-pro') ||
    findById('gpt-4o') ||
    pool[0];

  return {
    modelId: balancedPick.id,
    tier: 'balanced',
    reason: `Complexidade intermediária balanceada com ${balancedPick.name}.`,
    estimatedSavingsPct: calcSavingsPct(balancedPick),
  };
}

/**
 * Compresses older conversation turns into a compact 1-line summary
 * while preserving the last `maxMessages` turns verbatim within `maxTokens`.
 */
export function trimConversationHistory(
  messages: ChatTurnMessage[],
  maxMessages = 6,
  maxTokens = 2400
): TrimHistoryResult {
  if (messages.length === 0) {
    return {
      trimmedMessages: [],
      savedTokens: 0,
      droppedCount: 0,
      summaryApplied: false,
    };
  }

  const originalTokens = messages.reduce((sum, m) => sum + estimateTextTokens(m.content), 0);
  const keepLimit = Math.max(1, maxMessages);
  const tokenBudget = Math.max(80, maxTokens);

  const splitIndex = Math.max(0, messages.length - keepLimit);
  const older = messages.slice(0, splitIndex);
  let recent = messages.slice(splitIndex).map((m) => ({ ...m }));

  // Build a single compact 1-line summary for older turns (if any)
  let summaryMsg: ChatTurnMessage | null = null;
  if (older.length > 0) {
    const highlights = older
      .filter((m) => m.role === 'user')
      .slice(-3)
      .map((m) => m.content.replace(/\s+/g, ' ').trim().slice(0, 48))
      .filter(Boolean);
    const topicLine =
      highlights.length > 0
        ? highlights.join(' | ')
        : older[older.length - 1].content.replace(/\s+/g, ' ').trim().slice(0, 90);
    const compactText = `[Resumo econômico de ${older.length} mensagens anteriores]: ${topicLine}`;
    summaryMsg = {
      role: 'system',
      content: truncateToTokenBudget(compactText, Math.min(60, Math.floor(tokenBudget * 0.2))),
    };
  }

  const totalTokensOf = (list: ChatTurnMessage[]): number =>
    list.reduce((sum, m) => sum + estimateTextTokens(m.content), 0);

  // Enforce maxTokens while always preserving the latest message
  let droppedExtra = 0;
  while (
    recent.length > 1 &&
    totalTokensOf(summaryMsg ? [summaryMsg, ...recent] : recent) > tokenBudget
  ) {
    recent.shift();
    droppedExtra += 1;
  }

  // If even summary + single latest message exceeds budget, drop summary first
  if (summaryMsg && totalTokensOf([summaryMsg, ...recent]) > tokenBudget) {
    summaryMsg = null;
  }

  // If the single latest message alone still exceeds budget, keep it truncated cleanly
  if (recent.length === 1 && totalTokensOf(recent) > tokenBudget) {
    recent = [{ ...recent[0], content: truncateToTokenBudget(recent[0].content, tokenBudget) }];
  }

  // Only keep summary if it actually leaves us cheaper than the original history
  let resultList = summaryMsg ? [summaryMsg, ...recent] : recent;
  let finalTokens = totalTokensOf(resultList);
  if (summaryMsg && finalTokens >= originalTokens) {
    resultList = recent;
    finalTokens = totalTokensOf(resultList);
    summaryMsg = null;
  }

  return {
    trimmedMessages: resultList,
    savedTokens: Math.max(0, originalTokens - finalTokens),
    droppedCount: older.length + droppedExtra,
    summaryApplied: Boolean(summaryMsg),
  };
}

interface ExtractionRule {
  category: BrainCategory;
  pattern: RegExp;
  pin?: boolean;
}

const EXTRACTION_RULES: ExtractionRule[] = [
  {
    category: 'rule',
    pattern: /^(?:regra\s*:|rule\s*:|sempre\s+|nunca\s+|always\s+|never\s+|proibido\s+|obrigat[oó]rio\s*:?)/i,
    pin: true,
  },
  {
    category: 'rule',
    pattern: /\b(?:sempre\s+(?:use|usar|responda|valide|garanta|mantenha|siga|escreva)|nunca\s+(?:use|exponha|comite|remova|altere|salve|envie))\b/i,
    pin: true,
  },
  {
    category: 'architecture',
    pattern: /^(?:decis[aã]o\s*:|decision\s*:|stack\s*:|arquitetura\s*:|architecture\s*:)/i,
  },
  {
    category: 'architecture',
    pattern: /\b(?:nossa\s+stack\s+[eé]|usamos\s+(?:react|typescript|electron|postgres|prisma|zustand|tailwind|node|python|fastapi|next|vite)|decidimos\s+usar)\b/i,
  },
  {
    category: 'preference',
    pattern: /^(?:prefiro\s+|prefira\s+|prefer\s+|use\s+|responda\s+em\s+|escreva\s+em\s+)/i,
  },
  {
    category: 'fact',
    pattern: /^(?:lembre(?:-se)?\s*(?:que|:)|remember\s+(?:that\s+)?|fato\s*:|nota\s*:|projeto\s*:)/i,
  },
];

function buildTitleFromSentence(sentence: string): string {
  const stripped = sentence
    .replace(
      /^(?:regra|rule|decis[aã]o|decision|stack|arquitetura|architecture|fato|nota|projeto|lembre(?:-se)?(?:\s+que)?|remember(?:\s+that)?)\s*:?\s*/i,
      ''
    )
    .trim();
  const base = stripped || sentence.trim();
  const clean = base.charAt(0).toUpperCase() + base.slice(1);
  if (clean.length <= 54) return clean;
  const cut = clean.slice(0, 51).replace(/\s+\S*$/, '');
  return `${cut || clean.slice(0, 51)}…`;
}

function extractTagsFromText(text: string, category: BrainCategory): string[] {
  const tokens = tokenize(text);
  const unique = Array.from(new Set(tokens)).filter((t) => t.length >= 3);
  const tags = unique.slice(0, 3);
  if (!tags.includes(category)) {
    tags.unshift(category);
  }
  return tags.slice(0, 4);
}

/**
 * Extracts up to 2 clean, deduplicated durable memories from explicit user
 * directives/rules/preferences/decisions in a chat turn.
 */
export function extractLearningsFromTurn(
  userText: string,
  _assistantText = ''
): BrainMemoryCandidate[] {
  if (!userText || !userText.trim()) return [];

  // Split user message into clean clauses/lines while ignoring code fences
  const withoutCode = userText.replace(/```[\s\S]*?```/g, ' ');
  const segments = withoutCode
    .split(/\n+|(?<=[.!?;])\s+/)
    .map((s) => s.replace(/^[-*•]\s*/, '').trim())
    .filter((s) => s.length >= 12 && s.length <= 280);

  const candidates: BrainMemoryCandidate[] = [];
  const seenNormalized = new Set<string>();

  for (const segment of segments) {
    if (candidates.length >= 2) break;

    // Skip pure questions unless prefixed with an explicit directive label
    const isExplicitLabel = /^(?:regra|rule|decis[aã]o|decision|stack|arquitetura|fato|nota)\s*:/i.test(
      segment
    );
    if (segment.endsWith('?') && !isExplicitLabel) continue;

    for (const rule of EXTRACTION_RULES) {
      if (!rule.pattern.test(segment)) continue;

      const norm = normalizeText(segment).replace(/[^a-z0-9 ]/g, '').trim();
      if (!norm || seenNormalized.has(norm)) break;
      seenNormalized.add(norm);

      const content = segment.length > 240 ? `${segment.slice(0, 237).trimEnd()}…` : segment;
      const shouldPin = Boolean(
        rule.pin && /\b(nunca|never|proibido|obrigat[oó]rio|regra|sempre)\b/i.test(segment)
      );

      candidates.push({
        category: rule.category,
        title: buildTitleFromSentence(segment),
        content,
        tags: extractTagsFromText(segment, rule.category),
        pinned: shouldPin,
      });
      break;
    }
  }

  return candidates;
}

const CATEGORY_META: Array<{ key: BrainCategory; heading: string }> = [
  { key: 'rule', heading: 'Regras Obrigatórias' },
  { key: 'architecture', heading: 'Arquitetura & Stack' },
  { key: 'preference', heading: 'Preferências do Time' },
  { key: 'fact', heading: 'Fatos do Projeto' },
  { key: 'learning', heading: 'Aprendizados Recentes' },
];

/**
 * Formats Synapse Brain memories into clean Markdown sections grouped by category
 * for synchronization into CLAUDE.md.
 */
export function formatBrainForClaudeMd(memories: BrainMemoryItem[]): string {
  if (!memories || memories.length === 0) {
    return '_Nenhuma memória registrada no Synapse Brain ainda._';
  }

  const lines: string[] = [
    '## Synapse Brain — Memória Persistente',
    '',
    `_Sincronizado automaticamente (${memories.length} memórias ativas)._`,
  ];

  for (const { key, heading } of CATEGORY_META) {
    const group = memories
      .filter((m) => m.category === key)
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        if (b.usageCount !== a.usageCount) return b.usageCount - a.usageCount;
        return b.updatedAt.localeCompare(a.updatedAt);
      });

    if (group.length === 0) continue;

    lines.push('', `### ${heading}`);
    for (const item of group) {
      const pinPrefix = item.pinned ? '[PINNED] ' : '';
      const tagSuffix =
        item.tags.length > 0 ? ` (${item.tags.map((t) => `\`${t}\``).join(', ')})` : '';
      lines.push(`- **${pinPrefix}${item.title}**${tagSuffix}: ${item.content.trim()}`);
    }
  }

  return lines.join('\n');
}
