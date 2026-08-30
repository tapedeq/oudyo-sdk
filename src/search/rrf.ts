/**
 * A single ranked search result, generic across index implementations.
 * `rrf.ts` operates only on this shape and imports nothing from `bm25.ts`
 * or `store.ts`.
 */
export interface RankedHit {
  id: string;
  score: number;
}

/**
 * Combine any number of independently-ranked hit lists into one ranked
 * list using Reciprocal Rank Fusion (RRF), in a single N-ary pass (not
 * pairwise/staged composition).
 *
 * Each input list is assumed to already be sorted best-first; `fuse()`
 * does not re-sort input lists, and never compares raw `score` magnitudes
 * across lists — only each hit's array position (rank) is used. A document
 * absent from a given list simply contributes nothing to that list's term.
 *
 * A weight of `0` for a list is mathematically identical to omitting that
 * list from `lists` entirely — but omitting the list is preferred, since it
 * also means the caller never executes that search in the first place.
 */
export function fuse(
  lists: RankedHit[][],
  options?: { weights?: number[]; k?: number },
): RankedHit[] {
  const k = options?.k ?? 60;
  const scores = new Map<string, number>();

  lists.forEach((list, listIndex) => {
    const weight = options?.weights?.[listIndex] ?? 1;
    // A weight of 0 must be identical to omitting the list entirely -
    // including not introducing zero-score entries for documents that
    // appear only in this list.
    if (weight === 0) return;
    list.forEach((hit, index) => {
      const rank = index + 1; // rank 1 = best (first element)
      const contribution = weight / (k + rank);
      scores.set(hit.id, (scores.get(hit.id) ?? 0) + contribution);
    });
  });

  const fused = Array.from(scores.entries(), ([id, score]) => ({ id, score }));
  fused.sort((a, b) => b.score - a.score);
  return fused;
}
