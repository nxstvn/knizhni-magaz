export function normalizeReadingChapter(value, chapterCount) {
  const index =
    typeof value === "number" || typeof value === "string" ? Number(value) : 0;
  // Persisted data can be stale or edited. Fractions and non-finite values
  // cannot index the chapters array and must not reach the reader render.
  if (!Number.isSafeInteger(index)) return 0;
  return Math.min(Math.max(0, index), Math.max(0, chapterCount - 1));
}
