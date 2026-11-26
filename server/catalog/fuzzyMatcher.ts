/**
 * Fuzzy matcher and Vietnamese string normalizer
 * Handles accents, đ/Đ -> d/D, case sensitivity, and Levenshtein similarity
 */

export function normalizeVietnamese(input: string): string {
  if (!input) return "";
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function cleanQuery(str: string): string {
  if (!str) return "";
  return str.trim().replace(/^["']|["']$/g, "");
}

/**
 * Calculates Levenshtein distance between two strings
 */
export function levenshteinDistance(a: string, b: string): number {
  const an = a.length;
  const bn = b.length;
  if (an === 0) return bn;
  if (bn === 0) return an;

  const matrix = Array.from({ length: bn + 1 }, (_, i) => [i]);
  for (let j = 0; j <= an; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= bn; i++) {
    for (let j = 1; j <= an; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1,     // insertion
          matrix[i - 1][j] + 1      // deletion
        );
      }
    }
  }

  return matrix[bn][an];
}

/**
 * Returns a score from 0 (no match) to 100 (exact match)
 */
export function scoreMatch(query: string, target: string): number {
  if (!query || !target) return 0;
  const qNorm = normalizeVietnamese(query);
  const tNorm = normalizeVietnamese(target);

  if (qNorm === tNorm) return 100;
  if (tNorm.startsWith(qNorm)) return 90;
  if (tNorm.includes(qNorm)) return 80;

  // Word token overlap
  const qWords = qNorm.split(/\s+/).filter(Boolean);
  const tWords = tNorm.split(/\s+/).filter(Boolean);

  if (qWords.length > 0 && qWords.every((w) => tNorm.includes(w))) {
    return 75;
  }

  // Levenshtein similarity for short queries
  if (qNorm.length >= 4 && tNorm.length >= 4) {
    const dist = levenshteinDistance(qNorm, tNorm.slice(0, Math.max(qNorm.length, tNorm.length)));
    const maxLen = Math.max(qNorm.length, tNorm.length);
    const sim = 1 - dist / maxLen;
    if (sim >= 0.75) {
      return Math.round(sim * 70);
    }
  }

  return 0;
}
