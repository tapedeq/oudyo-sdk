## 1. BM25 index (`src/indexing/bm25.ts`)

- [x] 1.1 Port `BM25Index` class from the reference implementation: `BM25Params`, `BM25IndexJSON`, `BM25Hit`, `addDocument`, `removeDocument`, `search`, `toJSON`, `fromJSON`, `has`, `size` — unchanged scoring logic (k1/b, Robertson–Sparck-Jones IDF)
- [x] 1.2 Port `flattenNGrams` as a standalone helper (not part of a wrapper class)
- [x] 1.3 Drop `MultiSpaceBM25`, `makeChunkId`/`parseChunkId`/`CHUNK_ID_SEPARATOR`/`OFFSET_PAD_WIDTH`/`chunksByPath`/`getChunkIdsForFile`/`searchBlended` — none are ported
- [x] 1.4 Add a `LyricSpace` type (`'grapheme' | 'phoneme' | 'phonemeNGram'`) and a grouping shape for the three per-space indices (e.g. `Record<LyricSpace, BM25Index>`)
- [x] 1.5 Add `save(persistence: PersistenceAdapter)` / `load(persistence: PersistenceAdapter)` for the three-space group, writing/reading one JSON blob per space (mirroring `IndexStore.save()`'s per-index file loop), with no HNSW-style manifest

## 2. RRF (`src/indexing/rrf.ts`)

- [x] 2.1 Add `RankedHit` type (`{ id: string; score: number }`)
- [x] 2.2 Implement `fuse(lists: RankedHit[][], options?: { weights?: number[]; k?: number }): RankedHit[]` — N-ary, rank-based (array position, not raw score comparison), default `k = 60`, default weight `1` per list
- [x] 2.3 Verify `rrf.ts` has zero imports from `bm25.ts` or `store.ts`

## 3. IndexStore wiring (`src/indexing/store.ts`)

- [x] 3.1 Add optional `onSegment?: (segment: AudioSegment, tokens: TokenChunk | null, model: EmbeddingModel) => void` parameter to `addEmbeddings()`
- [x] 3.2 Invoke `onSegment` synchronously immediately after each segment is created/pushed inside the existing per-chunk loop, passing the segment, that chunk's `tokens` (or `null`), and the model
- [x] 3.3 Confirm `addEmbeddings()`'s return type and existing behavior are unchanged when `onSegment` is omitted

## 4. IndexingPipeline wiring (`src/indexing/pipeline.ts`)

- [x] 4.1 Add optional `onSegment` field to `IndexingOptions`, matching the signature from 3.1
- [x] 4.2 Forward `opts.onSegment` through to `this.store.addEmbeddings()` in `indexFile()`

## 5. Exports (`src/indexing/index.ts`)

- [x] 5.1 Export `BM25Index`, `BM25Params`, `BM25Hit`, `BM25IndexJSON`, `LyricSpace`, and the three-space grouping type/save/load helpers from `bm25.ts`
- [x] 5.2 Export `RankedHit` and `fuse` from `rrf.ts`

## 6. Tests

- [x] 6.1 `tests/indexing/bm25.test.ts`: add/replace/remove document behavior, exact-match scoring sanity (higher tf/lower df scores higher), `has`/`size`, empty-index and empty-query search, `limit` option, JSON round-trip (including compact renumbering after removal)
- [x] 6.2 `tests/indexing/bm25.test.ts`: three independent spaces don't share vocabulary/statistics (e.g. a term present in one space's corpus doesn't affect another space's IDF)
- [x] 6.3 `tests/indexing/rrf.test.ts`: N-ary fusion of 2+ lists, single-list no-op, empty-lists input, documents present in only a subset of lists contribute only from those lists, weight `0` vs. omitted list produce identical results, custom `k` changes ranking
- [x] 6.4 `tests/indexing/store.test.ts`: `onSegment` fires once per created segment with correct `(segment, tokens, model)`, including a `tokens: null` case; omitting `onSegment` preserves prior `addEmbeddings` behavior exactly
- [x] 6.5 `tests/indexing/pipeline.test.ts` (or existing pipeline test file): `onSegment` passed via `IndexingOptions` reaches `IndexStore.addEmbeddings()`

## 7. Verification

- [x] 7.1 Run `pnpm run typecheck`
- [x] 7.2 Run `pnpm run test -- --run`
- [x] 7.3 Run `pnpm run build`
- [x] 7.4 Review `bm25.ts`, `rrf.ts`, and the `onSegment` wiring in `store.ts`/`pipeline.ts` for opportunities to reduce duplication once tests pass
</content>
