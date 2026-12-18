import { beforeEach, describe, expect, it } from 'vitest';
import {
  CACHE_MAX_ENTRIES,
  CACHE_TTL_MS,
  clearResponseCache,
  exportEntries,
  getCachedResponse,
  getResponseCacheSize,
  importEntries,
  makeCacheKey,
  setCachedResponse,
  type SetCachePayload,
} from '../responseCache';

function makePayload(overrides: Partial<SetCachePayload> = {}): SetCachePayload {
  return {
    modelId: 'gpt-4o',
    content: 'Resposta determinística do cache',
    inputTokens: 120,
    outputTokens: 80,
    originalCostUsd: 0.0011,
    mode: 'demo',
    ...overrides,
  };
}

describe('responseCache — normalized keys & collision resistance', () => {
  beforeEach(() => {
    clearResponseCache();
  });

  it('normalizes model casing, CRLF line endings, and trailing line whitespace to identical keys', () => {
    const k1 = makeCacheKey('GPT-4O', '  Sistema\r\nRegra 1   \r\n', '  Prompt\t \r\nLinha 2  ');
    const k2 = makeCacheKey('gpt-4o', 'Sistema\nRegra 1', 'Prompt\nLinha 2');

    expect(k1).toBe(k2);
    expect(k1).toMatch(/^gpt-4o:[0-9a-f]{16}$/);
  });

  it('prevents collisions across distinct models, prompts, and system/user boundaries', () => {
    const base = makeCacheKey('gpt-4o', 'sys', 'user');
    const diffModel = makeCacheKey('claude-3-7-sonnet', 'sys', 'user');
    const diffSys = makeCacheKey('gpt-4o', 'sys2', 'user');
    const diffUser = makeCacheKey('gpt-4o', 'sys', 'user2');

    // Boundary separation check: "a" + "bc" must not collide with "ab" + "c"
    const boundaryA = makeCacheKey('gpt-4o', 'a', 'bc');
    const boundaryB = makeCacheKey('gpt-4o', 'ab', 'c');

    expect(new Set([base, diffModel, diffSys, diffUser]).size).toBe(4);
    expect(boundaryA).not.toBe(boundaryB);
  });

  it('tracks hits, clamps negative metrics, and returns defensive clones', () => {
    const t0 = 1_750_000_000_000;
    const key = makeCacheKey('gpt-4o', 'sys', 'hello');

    const stored = setCachedResponse(
      key,
      makePayload({ inputTokens: -10, outputTokens: -5, originalCostUsd: -0.5 }),
      t0
    );
    expect(stored.inputTokens).toBe(0);
    expect(stored.outputTokens).toBe(0);
    expect(stored.originalCostUsd).toBe(0);
    expect(stored.hits).toBe(0);

    const firstHit = getCachedResponse(key, t0 + 1_000);
    expect(firstHit?.hits).toBe(1);
    expect(firstHit?.lastAccessedAt).toBe(t0 + 1_000);

    // Mutating returned clone must not alter internal cache entry
    if (firstHit) {
      firstHit.content = 'mutated';
      firstHit.hits = 999;
    }

    const secondHit = getCachedResponse(key, t0 + 2_000);
    expect(secondHit?.content).toBe('Resposta determinística do cache');
    expect(secondHit?.hits).toBe(2);
    expect(secondHit?.lastAccessedAt).toBe(t0 + 2_000);
  });
});

describe('responseCache — LRU eviction (>100 entries)', () => {
  beforeEach(() => {
    clearResponseCache();
  });

  it('evicts oldest entries when exceeding CACHE_MAX_ENTRIES (100)', () => {
    const baseTime = 1_750_000_000_000;
    const totalInserted = CACHE_MAX_ENTRIES + 25;

    for (let i = 0; i < totalInserted; i += 1) {
      setCachedResponse(
        makeCacheKey('gpt-4o', '', `prompt-${i}`),
        makePayload({ content: `reply-${i}` }),
        baseTime + i
      );
    }

    expect(getResponseCacheSize(baseTime + totalInserted)).toBe(CACHE_MAX_ENTRIES);

    // Oldest 25 entries (0..24) must have been evicted
    for (let i = 0; i < 25; i += 1) {
      expect(getCachedResponse(makeCacheKey('gpt-4o', '', `prompt-${i}`), baseTime + 500)).toBeNull();
    }
    // Newest 100 entries (25..124) must survive
    expect(
      getCachedResponse(makeCacheKey('gpt-4o', '', 'prompt-25'), baseTime + 500)?.content
    ).toBe('reply-25');
    expect(
      getCachedResponse(makeCacheKey('gpt-4o', '', `prompt-${totalInserted - 1}`), baseTime + 500)
        ?.content
    ).toBe(`reply-${totalInserted - 1}`);
  });

  it('refreshes LRU recency on cache hit so accessed entries survive eviction', () => {
    const baseTime = 1_750_000_000_000;
    const keys: string[] = [];

    for (let i = 0; i < CACHE_MAX_ENTRIES; i += 1) {
      const k = makeCacheKey('gpt-4o', '', `lru-${i}`);
      keys.push(k);
      setCachedResponse(k, makePayload({ content: `val-${i}` }), baseTime + i);
    }

    // Touch key[0] so it moves to the MRU tail; key[1] becomes the least recently used
    const touched = getCachedResponse(keys[0], baseTime + 500);
    expect(touched?.content).toBe('val-0');

    // Insert 101st entry -> should evict keys[1], NOT keys[0]
    const overflowKey = makeCacheKey('gpt-4o', '', 'lru-overflow');
    setCachedResponse(overflowKey, makePayload({ content: 'val-overflow' }), baseTime + 501);

    expect(getResponseCacheSize(baseTime + 502)).toBe(CACHE_MAX_ENTRIES);
    expect(getCachedResponse(keys[0], baseTime + 502)?.content).toBe('val-0');
    expect(getCachedResponse(keys[1], baseTime + 502)).toBeNull();
    expect(getCachedResponse(overflowKey, baseTime + 502)?.content).toBe('val-overflow');
  });
});

describe('responseCache — TTL expiry', () => {
  beforeEach(() => {
    clearResponseCache();
  });

  it('keeps entry valid up to exact CACHE_TTL_MS boundary and expires 1ms later', () => {
    const createdAt = 1_750_000_000_000;
    const key = makeCacheKey('gemini-2-5-flash', 'sys', 'ttl-check');

    setCachedResponse(key, makePayload({ modelId: 'gemini-2-5-flash', content: 'fresh' }), createdAt);

    expect(getCachedResponse(key, createdAt + CACHE_TTL_MS)?.content).toBe('fresh');
    expect(getCachedResponse(key, createdAt + CACHE_TTL_MS + 1)).toBeNull();
    expect(getResponseCacheSize(createdAt + CACHE_TTL_MS + 1)).toBe(0);
  });

  it('prunes expired entries automatically during setCachedResponse and exportEntries', () => {
    const t0 = 1_750_000_000_000;
    const oldKey = makeCacheKey('gpt-4o', '', 'old-entry');
    const freshKey = makeCacheKey('gpt-4o', '', 'fresh-entry');

    setCachedResponse(oldKey, makePayload({ content: 'old' }), t0);

    const afterExpiry = t0 + CACHE_TTL_MS + 10_000;
    setCachedResponse(freshKey, makePayload({ content: 'fresh' }), afterExpiry);

    const exported = exportEntries(afterExpiry);
    expect(exported).toHaveLength(1);
    expect(exported[0].key).toBe(freshKey);
  });
});

describe('responseCache — exportEntries / importEntries round-trip', () => {
  beforeEach(() => {
    clearResponseCache();
  });

  it('round-trips entries cleanly preserving metadata, hits, and mode', () => {
    const t0 = 1_750_000_000_000;
    const kLive = makeCacheKey('claude-3-7-sonnet', 'sys', 'arquitetura');
    const kDemo = makeCacheKey('gpt-4o', '', 'resumo');

    setCachedResponse(
      kLive,
      makePayload({
        modelId: 'claude-3-7-sonnet',
        content: 'Resposta live',
        inputTokens: 400,
        outputTokens: 250,
        originalCostUsd: 0.00495,
        mode: 'live',
      }),
      t0
    );
    setCachedResponse(
      kDemo,
      makePayload({
        modelId: 'gpt-4o',
        content: 'Resposta demo',
        inputTokens: 50,
        outputTokens: 60,
        originalCostUsd: 0.000725,
        mode: 'demo',
      }),
      t0 + 100
    );

    // Bump hit counter on kLive before exporting
    getCachedResponse(kLive, t0 + 200);
    getCachedResponse(kLive, t0 + 300);

    const exported = exportEntries(t0 + 400);
    expect(exported).toHaveLength(2);

    clearResponseCache();
    expect(getResponseCacheSize(t0 + 400)).toBe(0);

    const importedCount = importEntries(exported, t0 + 500);
    expect(importedCount).toBe(2);
    expect(getResponseCacheSize(t0 + 500)).toBe(2);

    const restoredLive = getCachedResponse(kLive, t0 + 600);
    expect(restoredLive).not.toBeNull();
    expect(restoredLive?.content).toBe('Resposta live');
    expect(restoredLive?.mode).toBe('live');
    expect(restoredLive?.inputTokens).toBe(400);
    expect(restoredLive?.outputTokens).toBe(250);
    expect(restoredLive?.originalCostUsd).toBe(0.00495);
    expect(restoredLive?.hits).toBe(3); // 2 prior hits + 1 restore get

    const restoredDemo = getCachedResponse(kDemo, t0 + 600);
    expect(restoredDemo?.content).toBe('Resposta demo');
    expect(restoredDemo?.mode).toBe('demo');
  });

  it('ignores malformed/expired records and keeps the 100 most recently accessed on overflow import', () => {
    const now = 1_750_000_000_000;

    expect(importEntries(null, now)).toBe(0);
    expect(importEntries('invalid', now)).toBe(0);
    expect(importEntries({ notAnArray: true }, now)).toBe(0);

    const rawMixed: unknown[] = [
      null,
      42,
      { key: '', modelId: 'gpt-4o', content: 'missing key', createdAt: now },
      { key: 'no-content', modelId: 'gpt-4o', content: '', createdAt: now },
      {
        key: 'expired-entry',
        modelId: 'gpt-4o',
        content: 'too old',
        createdAt: now - CACHE_TTL_MS - 5_000,
      },
      // 115 valid entries with descending timestamps to verify sort-by-lastAccessedAt
      ...Array.from({ length: CACHE_MAX_ENTRIES + 15 }, (_, idx) => ({
        key: `bulk-import:${idx}`,
        modelId: 'gpt-4o',
        content: `content-${idx}`,
        inputTokens: idx,
        outputTokens: idx,
        originalCostUsd: 0.0001,
        mode: idx % 2 === 0 ? 'live' : 'unknown-mode',
        createdAt: now - 10_000,
        lastAccessedAt: now - (CACHE_MAX_ENTRIES + 15 - idx) * 10,
        hits: 1,
      })),
    ];

    const imported = importEntries(rawMixed, now);
    expect(imported).toBe(CACHE_MAX_ENTRIES);
    expect(getResponseCacheSize(now)).toBe(CACHE_MAX_ENTRIES);

    // Expired entry and oldest 15 imported entries (0..14) must be excluded
    expect(getCachedResponse('expired-entry', now)).toBeNull();
    expect(getCachedResponse('bulk-import:0', now)).toBeNull();
    expect(getCachedResponse('bulk-import:14', now)).toBeNull();

    // Entry 15..114 must survive; unknown mode must normalize safely to 'demo'
    const survivingOdd = getCachedResponse('bulk-import:15', now);
    expect(survivingOdd?.content).toBe('content-15');
    expect(survivingOdd?.mode).toBe('demo');

    const newest = getCachedResponse(`bulk-import:${CACHE_MAX_ENTRIES + 14}`, now);
    expect(newest?.content).toBe(`content-${CACHE_MAX_ENTRIES + 14}`);
    expect(newest?.mode).toBe('live');
  });
});
