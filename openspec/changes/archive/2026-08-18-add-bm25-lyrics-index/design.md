## Context

`src/indexing/` currently provides one search mechanism: `IndexStore`, an HNSW-backed approximate vector index (`store.ts`), fed via `IndexStore.addEmbeddings()` and orchestrated per-file by `IndexingPipeline` (`pipeline.ts`). Segment identity is minted inside `addEmbeddings()` (`segmentId: crypto.randomUUID()`, `store.ts:104`) and never exposed beyond the pushed `AudioSegment` record in `segments.json`.

The `client-token-output` change (already shipped) added `tokens: TokenChunk | null` to `ChunkEmbedding`, populated only when `model.mode === 'search_by_lyrics'`. In practice: **every chunk is always embedded; only `search_by_lyrics` chunks additionally get tokens.** HNSW coverage is therefore always a superset of BM25 coverage — there is no case where a chunk needs a BM25 document but has no corresponding vector/segment.

For `search_by_lyrics`, the two available signals answer genuinely different questions, not redundant ones:

- **Vector (sentence-transformer embedding of the transcribed text)** — semantic/discovery: "something about summer," paraphrase-tolerant, not exact-match.
- **Tokens (graphemes/phonemes/phoneme-n-grams)** — exact/near-exact: the literal half-remembered line.

This is the standard dense+sparse hybrid-retrieval split; Reciprocal Rank Fusion (RRF) is the standard way to combine such lists without needing comparable score scales.

A reference BM25 implementation (three-space `MultiSpaceBM25` wrapping per-space `BM25Index` instances, with its own path-encoded chunk-id scheme and a min-max-normalized `searchBlended()`) exists outside the package and is the starting point, adapted per the decisions below.

## Goals / Non-Goals

**Goals:**

- Add a standalone, pure-TypeScript BM25 index (`bm25.ts`) usable as three independent term-space indices (grapheme, phoneme, phoneme-n-gram), keyed by the same `segmentId` `IndexStore` already mints.
- Add a standalone, pure RRF utility (`rrf.ts`) that combines any number of ranked hit lists — usable both for fusing the three BM25 spaces together and for fusing BM25 with vector search, via the same code path.
- Let BM25 (or any future index) observe newly-created segment ids and their tokens without `IndexStore` taking on a dependency on BM25.
- Keep `bm25.ts` and `rrf.ts` mutually ignorant of `store.ts` and of each other beyond the shared `RankedHit` shape — "shared interface, no shared implementation."

**Non-Goals:**

- A "search lyrics" convenience API, a discovery-mode toggle, or default vector/keyword weighting. These are application-level decisions layered on `fuse()`; the SDK primitives stay unopinionated about them (a caller decides which lists to pass to `fuse()` and what weights to use).
- Query-time tokenization of a raw search string into graphemes/phonemes/n-grams (unresolved whether this is a server-side or SDK concern — see Open Questions).
- Changing `IndexStore.search()`'s existing `{ segment, distance }` return shape. Its results are already emitted best-first (see Decisions, "sort contract"); that is all `fuse()` needs.
- Removal/capacity-limit parity between `IndexStore` (append-only, no removal) and `BM25Index` (removal-capable, from the reference implementation). `BM25Index` keeps its existing `removeDocument`, but nothing in this change adds symmetric removal to `IndexStore`.

## Decisions

### Segment identity: reuse `segmentId`, no registry extraction

Considered extracting a neutral "segment registry" that both `IndexStore` (HNSW) and BM25 would sit downstream of, so neither is a privileged id authority. Rejected: since HNSW coverage is always a superset of BM25 coverage (every chunk embeds; only some get tokens), there is no scenario where BM25 needs an id `IndexStore` hasn't already minted. `IndexStore` keeps owning `segments.json` because that's simply where the complete ledger already lives — not by architectural privilege, but by domain fact. Extracting a registry would add a layer solving a problem that doesn't occur in practice.

### Wiring: optional callback on `addEmbeddings`, not a return value

Considered changing `IndexStore.addEmbeddings()`'s return type from `Promise<void>` to `Promise<AudioSegment[]>`, letting the caller zip the result against the original `response.embeddings[...].chunks[...].tokens` to feed a sibling BM25 index. Rejected: this is fragile — if `addEmbeddings` throws partway through a batch (it already does, on capacity, `store.ts:94-96`), the returned array is shorter than the input and a positional zip silently misaligns. It also commits `IndexStore` to a wider, more permanent public contract (ordering guarantees) for a need that only one caller has.

Instead, `addEmbeddings` takes an optional callback:

```ts
onSegment?: (segment: AudioSegment, tokens: TokenChunk | null, model: EmbeddingModel) => void
```

invoked synchronously once per segment at the exact point it's created (`store.ts`, inside the existing chunk loop), pairing `(segment, tokens, model)` atomically — no reconstruction, no ordering assumption, no zip. `IndexStore`'s return type and existing behavior are unchanged; the parameter is optional and additive. `model` is included so a caller can route tokens to a per-`spaceId`-partitioned BM25 index if a `search_by_lyrics` model is ever versioned (mirroring how `IndexStore` already partitions HNSW spaces by `spaceId(model) = mode__version` — incompatible model versions should never share a BM25 vocabulary, same reasoning the reference implementation already applied to keeping grapheme/phoneme/n-gram vocabularies separate).

`IndexingPipeline.indexFile()`/`indexFiles()` (`pipeline.ts`) forward an equivalent `onSegment` through `IndexingOptions`, since that's the path most callers actually use.

### BM25 index: adapt `BM25Index`, drop `MultiSpaceBM25`

Keep the reference `BM25Index` class close to as-is — its `search()` already returns `{ id, score }[]` sorted descending by score (best-first), and it's already agnostic to what `id` means (it never encoded anything itself; that was `MultiSpaceBM25`'s doing). Concretely:

- **Keep**: `BM25Index`, `BM25Params`, `BM25IndexJSON`, `BM25Hit`, `addDocument`/`removeDocument`/`search`/`toJSON`/`fromJSON`, the exact-term BM25 scoring (k1/b, Robertson–Sparck-Jones IDF).
- **Keep, as a plain helper (not a class)**: `flattenNGrams` — still needed to turn `phonemeNGrams: string[][]` into opaque `string[]` tokens for the n-gram space's `BM25Index`.
- **Drop entirely**: `MultiSpaceBM25` class, `makeChunkId`/`parseChunkId`/`CHUNK_ID_SEPARATOR`/`OFFSET_PAD_WIDTH`/`chunksByPath`/`getChunkIdsForFile`, and `searchBlended()`. All of this existed to solve identity and blending — identity is now `segmentId` (no encoding needed) and blending is now RRF (`rrf.ts`), a generic capability neither BM25 space needs to own.
- Doc ids across all three spaces are `AudioSegment.segmentId`. A segment with `tokens === null` (no lyrics) is simply never added to any BM25 space — `BM25Index.has(id)` already models sparse coverage correctly with no special-casing.
- Grouping the three spaces (grapheme/phoneme/n-gram) together is a low-stakes implementation detail — a plain `Record<LyricSpace, BM25Index>` (or three separate fields/variables) both satisfy "they travel together"; this design doesn't mandate a container class, since the thing being rejected is _behavior_ (blending, id encoding) bolted onto the grouping, not the grouping itself.
- Persistence: each `BM25Index` keeps its own `toJSON()`/`fromJSON()` (sync, self-contained). A thin `save(persistence)`/`load(persistence)` pair (mirroring `IndexStore.save()`'s pattern of looping and writing one file per index) handles the async `PersistenceAdapter` I/O for the three spaces. This is deliberately _not_ the same interface as `IndexStore.save()`/`load()` — BM25 doesn't need a manifest carrying HNSW-specific config (`M`, `efConstruction`, `maxElements`), and forcing shared persistence machinery would either bloat BM25's format or strip metadata HNSW needs. Both consume the same `PersistenceAdapter`; neither shares a base class or manifest shape.

### RRF: pure, N-ary, weighted, no persistence, no config coupling

```ts
interface RankedHit {
  id: string;
  score: number;
}
function fuse(lists: RankedHit[][], options?: { weights?: number[]; k?: number }): RankedHit[];
```

- **N-ary, not pairwise.** RRF's `score(d) = Σ w_i / (k + rank_i(d))` sums independent per-list terms; computing it in one pass over all lists is not equivalent to staged pairwise fusion unless the intermediate stage re-derives fresh integer ranks from a fused score (a different, iterative technique) — one-shot N-ary avoids that ambiguity and directly supports the "three BM25 spaces + optional vector list" case (up to 4 lists) without nesting calls.
- **Rank, not score, is what matters** — `fuse()` never compares raw magnitudes across lists (which would require unifying HNSW's ascending "lower distance is better" against BM25's descending "higher score is better"; deliberately not attempted). Each input list only needs to already be sorted best-first; `fuse()` uses array position as `rank_i(d)`. A document absent from a list simply contributes 0 to the sum for that list — no null-handling, no artificial floor score, which is the concrete advantage over the reference's min-max-normalized `searchBlended()`.
- **Weighting subsumes "discovery mode" as a pure call-site decision.** A weight of `0` and omitting a list from `lists` are mathematically identical in the RRF sum, but not equivalent operationally — omitting a list also means the caller never executes that search (e.g., skips the HNSW query entirely when discovery is off), which is the actually-desired behavior. `fuse()` therefore doesn't encode "discovery" as a concept at all; a caller decides which lists to build and pass, optionally with `weights` for partial blending (e.g. `[1, 0.3]` to nudge with vector similarity without letting it dominate exact matches).
- `rrf.ts` imports nothing from `bm25.ts` or `store.ts`. Adapting an `IndexStore.search()` hit (`{ segment, distance }`) into a `RankedHit` (`{ id: segment.segmentId, score }`) is the caller's job, not `IndexStore`'s or `fuse()`'s — this keeps the "shared interface, no shared implementation" boundary intact even for the adapter glue.

### Shared interface: a thin, documentation-level `SearchIndex` shape, not a runtime contract

```ts
interface SearchIndex<TQuery, THit> {
  readonly size: number;
  search(query: TQuery, options?: { limit?: number }): THit[];
}
```

`BM25Index` already satisfies this shape as-is. `IndexStore` is **not** changed to implement it in this change (its `search(model, vector, k)` signature and `{ segment, distance }` result stay as-is) — the value of the interface here is documentation/consistency (both indexes are "query in, ranked hits out, with a limit knob"), not polymorphic dispatch, since callers always know which concrete index they're holding. No shared persistence interface is introduced (see BM25 persistence decision above); `PersistenceAdapter` is already the real shared surface, and each index decides its own file layout under it.

## Risks / Trade-offs

- **[Risk] Three independent BM25 spaces per lyrics chunk means three separate `search()` calls (plus tokenizing the query three ways) for any lyric query, before fusion even happens.** → Mitigation: none needed at this layer — this is a query-time/application concern (see Open Questions on query-time tokenization); `bm25.ts`/`rrf.ts` stay agnostic to how many lists a caller chooses to fuse.
- **[Risk] `BM25Index` supports removal; `IndexStore` doesn't.** A re-transcribed file can have its BM25 documents cleanly removed (`removeDocument` per stale `segmentId`, discoverable via `IndexStore.segments.filter(s => s.filePath === path)`) but its stale HNSW vectors persist forever (append-only). → Mitigation: explicitly out of scope (see Non-Goals); flagged so it isn't mistaken for parity that already exists.
- **[Risk] `onSegment` fires synchronously inside `addEmbeddings`'s per-chunk loop; a slow or throwing callback could stall or abort indexing for unrelated (vector-only) chunks.** → Mitigation: document that `onSegment` must be fast and non-throwing (mirrors the existing synchronous-callback pattern of `IndexingOptions.onFileComplete`, which has the same implicit contract); the callback receiving `tokens: null` for non-lyrics chunks is normal and expected, not an error condition.

## Migration Plan

Purely additive — no existing persisted `IndexStore` data, manifest shape, or public method signature changes. Existing callers of `IndexStore.addEmbeddings()` and `IndexingPipeline` are unaffected by the new optional parameters. No rollback concerns beyond reverting the new files/parameters.

## Open Questions

- **Query-time tokenization**: does turning a raw lyric search string into graphemes/phonemes/phoneme-n-grams happen server-side (a new API surface, out of this SDK's control) or does the SDK need a local phonemizer? This blocks any future "search lyrics" convenience method but not this change, which only concerns indexing-time primitives.
- **BM25 grouping shape**: plain `Record<LyricSpace, BM25Index>`, three separate fields, or something else — left to implementation (tasks.md), not treated as a spec-level decision.
- **RRF default weights/`k`**: this change ships `fuse()` with sensible defaults (equal weights, standard `k=60` per common RRF usage) but does not prescribe what a future lyrics-search feature should default to for vector-vs-keyword weighting — that's a product decision for whoever builds that layer.
</content>
