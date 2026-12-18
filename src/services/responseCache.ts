export interface ResponseCacheEntry {
  key: string;
  modelId: string;
  content: string;
  inputTokens: number;
  outputTokens: number;
  originalCostUsd: number;
  mode: 'live' | 'demo';
  createdAt: number;
  lastAccessedAt: number;
  hits: number;
}

export interface SetCachePayload {
  modelId: string;
  content: string;
  inputTokens: number;
  outputTokens: number;
  originalCostUsd: number;
  mode: 'live' | 'demo';
}

export const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const CACHE_MAX_ENTRIES = 100;

const cacheStore = new Map<string, ResponseCacheEntry>();

function normalizeForKey(value: string): string {
  return value.replace(/\r\n/g, '\n').trim().replace(/[ \t]+\n/g, '\n');
}

/**
 * Deterministic 64-bit-equivalent dual FNV-1a hex hash (no WebCrypto dependency,
 * works identically in browser, Electron renderer, and Node/Vitest).
 */
function deterministicHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + ((i & 0xff) << 1);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${hex1}${hex2}`;
}

export function makeCacheKey(
  modelId: string,
  systemPrompt = '',
  userPrompt = ''
): string {
  const normModel = modelId.trim().toLowerCase();
  const normSys = normalizeForKey(systemPrompt);
  const normUser = normalizeForKey(userPrompt);
  const digest = deterministicHash(`${normModel}\u0000${normSys}\u0000${normUser}`);
  return `${normModel}:${digest}`;
}

function pruneExpired(now: number): void {
  for (const [key, entry] of cacheStore.entries()) {
    if (now - entry.createdAt > CACHE_TTL_MS) {
      cacheStore.delete(key);
    }
  }
}

function enforceLruCap(): void {
  while (cacheStore.size > CACHE_MAX_ENTRIES) {
    const oldestKey = cacheStore.keys().next().value;
    if (oldestKey === undefined) break;
    cacheStore.delete(oldestKey);
  }
}

export function getCachedResponse(
  key: string,
  now: number = Date.now()
): ResponseCacheEntry | null {
  const entry = cacheStore.get(key);
  if (!entry) return null;

  if (now - entry.createdAt > CACHE_TTL_MS) {
    cacheStore.delete(key);
    return null;
  }

  // Refresh LRU recency by re-inserting at the tail of the Map
  const updated: ResponseCacheEntry = {
    ...entry,
    lastAccessedAt: now,
    hits: entry.hits + 1,
  };
  cacheStore.delete(key);
  cacheStore.set(key, updated);
  return { ...updated };
}

export function setCachedResponse(
  key: string,
  payload: SetCachePayload,
  now: number = Date.now()
): ResponseCacheEntry {
  pruneExpired(now);

  const entry: ResponseCacheEntry = {
    key,
    modelId: payload.modelId,
    content: payload.content,
    inputTokens: Math.max(0, payload.inputTokens),
    outputTokens: Math.max(0, payload.outputTokens),
    originalCostUsd: Math.max(0, payload.originalCostUsd),
    mode: payload.mode,
    createdAt: now,
    lastAccessedAt: now,
    hits: 0,
  };

  if (cacheStore.has(key)) {
    cacheStore.delete(key);
  }
  cacheStore.set(key, entry);
  enforceLruCap();

  return { ...entry };
}

export function clearResponseCache(): void {
  cacheStore.clear();
}

export function getResponseCacheSize(now: number = Date.now()): number {
  pruneExpired(now);
  return cacheStore.size;
}

export function exportEntries(now: number = Date.now()): ResponseCacheEntry[] {
  pruneExpired(now);
  return Array.from(cacheStore.values()).map((entry) => ({ ...entry }));
}

export function importEntries(entries: unknown, now: number = Date.now()): number {
  if (!Array.isArray(entries)) return 0;

  const valid: ResponseCacheEntry[] = [];
  for (const raw of entries) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<ResponseCacheEntry>;
    if (
      typeof item.key !== 'string' ||
      !item.key ||
      typeof item.modelId !== 'string' ||
      typeof item.content !== 'string' ||
      !item.content ||
      typeof item.createdAt !== 'number'
    ) {
      continue;
    }
    if (now - item.createdAt > CACHE_TTL_MS) continue;

    valid.push({
      key: item.key,
      modelId: item.modelId,
      content: item.content,
      inputTokens: typeof item.inputTokens === 'number' ? Math.max(0, item.inputTokens) : 0,
      outputTokens: typeof item.outputTokens === 'number' ? Math.max(0, item.outputTokens) : 0,
      originalCostUsd:
        typeof item.originalCostUsd === 'number' ? Math.max(0, item.originalCostUsd) : 0,
      mode: item.mode === 'live' ? 'live' : 'demo',
      createdAt: item.createdAt,
      lastAccessedAt:
        typeof item.lastAccessedAt === 'number' ? item.lastAccessedAt : item.createdAt,
      hits: typeof item.hits === 'number' ? Math.max(0, item.hits) : 0,
    });
  }

  // Sort oldest-accessed first so newest entries survive the LRU cap
  valid.sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);

  for (const entry of valid) {
    if (cacheStore.has(entry.key)) {
      cacheStore.delete(entry.key);
    }
    cacheStore.set(entry.key, entry);
  }
  enforceLruCap();

  return Math.min(valid.length, CACHE_MAX_ENTRIES);
}
