## Context

`OudyoClient` methods (`searchByAudio`, `searchByText`, `getJobResult`) return `response.json()` directly, cast to a TypeScript interface — there is no runtime key transformation. Some existing types (`EmbeddingResponse.totalMinutes`, `.chunkDuration`) declare camelCase names that don't actually match the API's snake_case wire fields (`total_minutes`, `chunk_duration_s`). This was accidental and is expected to be fixed in a near-term release; it's out of scope for this change, but new fields should not repeat the mistake.

This change adds a new `TokenChunk` type carrying per-chunk token data (graphemes, phonemes, phoneme n-grams) for the search-by-lyrics mode, surfaced on both `SearchEmbedding.tokens` and `ChunkEmbedding.tokens`. Search-by-lyrics responses always include token data; other modes never do. The SDK's flat (non-discriminated) types don't currently express that per-mode guarantee.

## Goals / Non-Goals

**Goals:**

- Expose the new `tokens` field on `SearchEmbedding` and `ChunkEmbedding` with correct, working, idiomatically-named TypeScript types.
- Actually populate camelCase fields correctly at runtime (not just at the type level), rather than replicating the existing `totalMinutes`/`total_minutes`-style mismatch.

**Non-Goals:**

- Fixing the pre-existing `totalMinutes`/`chunkDuration` naming mismatch (tracked separately for a near-term release).
- Introducing a general request/response (de)serialization layer for camelCase mapping across the whole SDK.
- Modeling per-mode field guarantees (e.g. "tokens is non-null when mode is search_by_lyrics") via discriminated unions — the current flat type design doesn't support this without a broader refactor.

## Decisions

- **Use idiomatic camelCase (`phonemeNGrams`) in `TokenChunk`, and explicitly map the API's `phoneme_ngrams` field onto it.** Simply mirroring the wire format (`phoneme_ngrams`) would avoid the runtime-mismatch bug but would permanently bake inconsistent casing into a brand-new type — the wrong lesson to take from the existing `totalMinutes` accident. Instead, add a small mapping step so `TokenChunk` is both idiomatic and correctly populated. `graphemes`/`phonemes` are unchanged since they already match.
- **Where to map**: since `searchByAudio`, `searchByText`, and `getJobResult` each parse a JSON response independently, add a single shared helper (e.g. `mapTokenChunk(raw: unknown): TokenChunk | null`) used by all three, rather than duplicating the field-rename logic three times.
- **`tokens` is typed `TokenChunk | null`**, matching the API's `anyOf: [TokenChunk, null]` schema.

## Risks / Trade-offs

- [This introduces the first instance of manual response mapping in the SDK, which could be seen as inconsistent with other fields that are cast without transformation] → Mitigation: scope the mapping helper narrowly to `TokenChunk` only; don't attempt to fix other fields in this change. Note in code comments that other fields' casing mismatch is a known, separately-tracked issue.
- [Callers may not realize `tokens` can be `null` for non-lyrics modes, or may assume it's always present for search-by-lyrics despite the type saying otherwise] → Mitigation: document the mode-dependent guarantee in JSDoc on `tokens` and in the relevant SDK methods.
