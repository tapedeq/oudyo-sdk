## ADDED Requirements

### Requirement: N-ary fusion of ranked lists

`fuse()` SHALL combine an arbitrary number of ranked hit lists into one ranked list in a single pass, without requiring pairwise/staged composition.

#### Scenario: Fusing three lists

- **WHEN** `fuse([listA, listB, listC])` is called
- **THEN** a single combined ranked list is returned reflecting all three inputs
- **THEN** no intermediate re-ranked list is computed or exposed

#### Scenario: Fusing a single list

- **WHEN** `fuse([listA])` is called
- **THEN** the result preserves `listA`'s relative order (fusing one list is a no-op on ordering)

#### Scenario: Fusing zero lists

- **WHEN** `fuse([])` is called
- **THEN** an empty array is returned

### Requirement: Rank-based fusion, not raw score comparison

`fuse()` SHALL derive each document's contribution from its position (rank) within each input list, not from comparing raw score magnitudes across lists.

#### Scenario: Position determines rank

- **WHEN** a list is passed to `fuse()`
- **THEN** the first element is treated as rank 1 (best), the second as rank 2, and so on
- **THEN** the numeric `score` values within an input list are not read or compared by `fuse()` beyond their existence

#### Scenario: Inputs must already be sorted best-first

- **WHEN** `fuse()` processes a list
- **THEN** it assumes the list is already sorted best-first; `fuse()` does not re-sort input lists before computing rank

#### Scenario: Standard RRF formula

- **WHEN** computing a document's fused score
- **THEN** the score is `Σ weight_i / (k + rank_i(d))` summed over every list `i` containing document `d`
- **THEN** `k` defaults to `60` when not specified

### Requirement: Absent documents contribute zero

A document that does not appear in a given input list SHALL contribute nothing to that list's term in the fused score — no null-handling or placeholder score is required from the caller.

#### Scenario: Document present in only one of several lists

- **WHEN** a document appears in `listA` but not `listB` or `listC`
- **THEN** its fused score equals only `listA`'s contribution
- **THEN** no error, warning, or special-cased zero-score entry is required for the missing lists

### Requirement: Optional per-list weights

`fuse()` SHALL accept an optional `weights` array, one entry per input list, applied as a multiplier to that list's contribution to the fused score.

#### Scenario: Default weights

- **WHEN** `fuse(lists)` is called without `weights`
- **THEN** every list is weighted equally (weight `1`)

#### Scenario: Explicit weights

- **WHEN** `fuse(lists, { weights })` is called with a `weights` array
- **THEN** `weights[i]` scales list `i`'s contribution to every document's fused score

#### Scenario: Weight of zero is equivalent to omitting the list

- **WHEN** a list is included with weight `0` versus not included in `lists` at all
- **THEN** the resulting fused scores are identical
- **THEN** this equivalence is documented so callers understand omitting a list (to skip running that search entirely) is the preferred way to disable a signal, not weighting it to zero after running it

### Requirement: Source-agnostic — no dependency on index implementations

`rrf.ts` SHALL NOT import from or depend on `bm25.ts`, `store.ts`, or any specific index implementation. It SHALL operate only on the generic `RankedHit` shape (`{ id: string, score: number }`).

#### Scenario: Fusing lists from different sources

- **WHEN** one input list originates from a `BM25Index.search()` call and another from an adapted `IndexStore.search()` result
- **THEN** `fuse()` combines them identically to fusing two lists from the same source, with no source-specific branching
</content>
