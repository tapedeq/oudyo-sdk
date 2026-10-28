## Why

The Oudyo API's `search_by_lyrics` mode now returns per-chunk token data (graphemes, phonemes, phoneme n-grams — see `client-token-output`) alongside embedding vectors, but the SDK's indexing module (`src/indexing/`) only supports vector search via `IndexStore`/HNSW. Lyric content needs exact/near-exact keyword matching (the literal line a user half-remembers) as well as semantic vector search (discovery — "something about summer"), and there's currently no way to build or query a keyword index locally, nor to combine keyword and vector results into one ranked list.

## What Changes

- Add `src/indexing/bm25.ts`: a `BM25Index` class (pure, no-tokenizer, exact-term BM25 over pre-tokenized `string[]` input, with add/remove/search and JSON persistence), used as three independent per-space indices (grapheme, phoneme, phoneme-n-gram) — no merged/blended wrapper class. Documents are keyed by the same `segmentId` `IndexStore` already mints; there is no separate chunk-id scheme.
- Add `src/indexing/rrf.ts`: a small, pure Reciprocal Rank Fusion utility, `fuse(lists, options?)`, that combines any number of independently-ranked hit lists (e.g. the three BM25 spaces, and/or a vector-search list) into one ranked list, with optional per-list weights and no knowledge of where any list came from.
- Modify `IndexStore.addEmbeddings()` (`src/indexing/store.ts`) to accept an optional `onSegment` callback, invoked once per newly-created segment with that segment's record, its `tokens` (`TokenChunk | null`), and the `model` it was embedded under. This lets external indices (BM25) observe the exact `segmentId` at creation time without `IndexStore` depending on BM25, or BM25 needing its own id scheme. No existing behavior or return type changes.
- Pass `onSegment` through `IndexingPipeline`'s `IndexingOptions` so callers driving indexing through the pipeline (the common path) can hook a BM25 index without reaching into `IndexStore` directly.
- Export the new public types/classes from `src/indexing/index.ts`.

**Out of scope for this change** (explicitly deferred, needs further product decisions):

- Any "search lyrics" convenience method, discovery-mode toggling, or default weighting between vector and keyword results — these are caller/application-level decisions built on top of `fuse()`, not SDK primitives.
- Query-time tokenization (phonemizing a raw search string into graphemes/phonemes/n-grams) — unresolved whether that happens server-side or in the SDK.
- Any change to `IndexStore.search()`'s existing return shape (`{ segment, distance }`) — its results are already sorted best-first, which is all `fuse()` requires; adapting an HNSW hit to `{ id, score }` for fusion is a caller-side concern, not an `IndexStore` responsibility.

## Capabilities

### New Capabilities

- `index-bm25`: pure, no-tokenizer BM25 inverted index (per-term-space) for exact-match search over pre-tokenized lyric content, keyed by `IndexStore` segment ids, with its own JSON persistence via `PersistenceAdapter`.
- `index-rrf`: Reciprocal Rank Fusion utility for combining any number of independently-produced ranked hit lists into one ranked list.

### Modified Capabilities

- `index-storage`: `IndexStore.addEmbeddings()` gains an optional `onSegment` callback fired per created segment (with its tokens and model), so other indices can be populated in lockstep with vector indexing without `IndexStore` acquiring a dependency on them.

## Impact

- New files: `src/indexing/bm25.ts`, `src/indexing/rrf.ts`, plus corresponding test files.
- Modified files: `src/indexing/store.ts` (`addEmbeddings` signature), `src/indexing/pipeline.ts` (`IndexingOptions`), `src/indexing/index.ts` (exports).
- No breaking changes: the new callback parameter is optional and additive; existing `IndexStore`/`IndexingPipeline` callers are unaffected.
- Dependencies: none added — BM25 and RRF are pure TypeScript, no new runtime dependency (unlike HNSW's `hnsw` package).
</content>
