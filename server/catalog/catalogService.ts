import { UnifiedCatalogItem, CatalogSearchResponse } from "./types";
import { searchLocalCatalog, getLocalCatalogItems } from "./providers/localCatalogProvider";
import { searchGoogleBooks } from "./providers/googleBooksProvider";
import { searchGutendex } from "./providers/gutendexProvider";
import { normalizeVietnamese, levenshteinDistance } from "./fuzzyMatcher";

interface CacheEntry {
  timestamp: number;
  data: CatalogSearchResponse;
}

const SEARCH_CACHE = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

export const KNOWN_TEST_QUERIES = [
  "Chí Phèo",
  "Số đỏ",
  "Vợ chồng A Phủ",
  "Truyện Kiều",
  "Dế Mèn phiêu lưu ký",
  "Sherlock Holmes",
  "Dracula",
  "Frankenstein",
  "Tắt Đèn",
  "Lão Hạc",
];

export async function computeSuggestions(query: string): Promise<string[]> {
  const qNorm = normalizeVietnamese(query);
  if (!qNorm || qNorm.length < 2) return [];

  const candidates: { text: string; dist: number }[] = [];

  // Match against known standard titles and local catalog
  const allKnown = [...KNOWN_TEST_QUERIES, ...(await getLocalCatalogItems()).map((i) => i.title)];
  const seen = new Set<string>();

  for (const title of allKnown) {
    if (seen.has(title)) continue;
    seen.add(title);

    const tNorm = normalizeVietnamese(title);
    if (tNorm === qNorm) continue; // exact match already

    if (tNorm.includes(qNorm) || qNorm.includes(tNorm)) {
      candidates.push({ text: title, dist: 1 });
    } else {
      const dist = levenshteinDistance(qNorm, tNorm.slice(0, Math.max(qNorm.length, tNorm.length)));
      if (dist <= 3) {
        candidates.push({ text: title, dist });
      }
    }
  }

  candidates.sort((a, b) => a.dist - b.dist);
  return candidates.slice(0, 3).map((c) => c.text);
}

export async function unifiedBookSearch(query: string, options?: { maxExternal?: number }): Promise<CatalogSearchResponse> {
  const cleanQ = (query || "").trim();
  const qNorm = normalizeVietnamese(cleanQ);
  const cacheKey = `${qNorm}_${options?.maxExternal || 8}`;

  // Check in-memory cache
  const cached = SEARCH_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.data;
  }

  const sourcesSearched: string[] = ["local_catalog"];
  const errors: string[] = [];
  const mergedResults: UnifiedCatalogItem[] = [];
  const seenKeys = new Set<string>();

  // 1. Search Local Catalog First (Verified internal works)
  const localRes = (await searchLocalCatalog(cleanQ));
  for (const item of localRes.items) {
    const key = `${item.provider}_${item.id}_${item.language}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      mergedResults.push(item);
    }
  }

  // 2. Query External Providers Concurrently (Google Books + Gutendex)
  // One provider failing must NEVER break the other
  sourcesSearched.push("google_books", "gutendex");

  const [gbResult, gutenResult] = await Promise.allSettled([
    searchGoogleBooks(cleanQ, options?.maxExternal || 6),
    searchGutendex(cleanQ, options?.maxExternal || 6),
  ]);

  if (gbResult.status === "fulfilled") {
    if (gbResult.value.error) errors.push(gbResult.value.error);
    for (const item of gbResult.value.items) {
      // Keep English and Vietnamese separate! Do not falsely merge translations
      const key = `${item.provider}_${item.providerId}_${item.language}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        mergedResults.push(item);
      }
    }
  } else {
    errors.push(`Google Books failure: ${gbResult.reason?.message || "Unknown error"}`);
  }

  if (gutenResult.status === "fulfilled") {
    if (gutenResult.value.error) errors.push(gutenResult.value.error);
    for (const item of gutenResult.value.items) {
      const key = `${item.provider}_${item.providerId}_${item.language}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        mergedResults.push(item);
      }
    }
  } else {
    errors.push(`Gutendex failure: ${gutenResult.reason?.message || "Unknown error"}`);
  }

  // Generate suggestions if results are few or empty
  const suggestions = mergedResults.length <= 1 ? (await computeSuggestions(cleanQ)) : [];

  const response: CatalogSearchResponse = {
    query: cleanQ,
    normalizedQuery: qNorm,
    total: mergedResults.length,
    results: mergedResults,
    suggestions,
    sourcesSearched,
    errors,
  };

  // Cache response
  SEARCH_CACHE.set(cacheKey, { timestamp: Date.now(), data: response });

  return response;
}
