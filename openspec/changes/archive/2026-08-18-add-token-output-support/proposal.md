## Why

The Oudyo API's search-by-lyrics mode returns per-chunk token data (graphemes, phonemes, and phoneme n-grams) alongside embedding vectors. This isn't a lyric-alignment/visualization feature — it lets downstream clients reliably search their recordings using lyrics queries. The SDK's TypeScript types don't yet expose this data, so consumers can't use it without bypassing the SDK's types.

## What Changes

- Add a `TokenChunk` interface (`graphemes: string[]`, `phonemes: string[]`, `phonemeNGrams: string[][]`) to `src/client/index.ts`, and map it from the API's `tokens`/`phoneme_ngrams` wire fields at response time.
- Add a `tokens: TokenChunk | null` field to `SearchEmbedding`.
- Add a `tokens: TokenChunk | null` field to `ChunkEmbedding`.
- Note: `tokens` stays optional/nullable at the type level for _all_ embedding modes, even though search-by-lyrics responses always populate it. The SDK's flat type design doesn't currently model per-mode guarantees (that would need a discriminated union keyed on `model.mode`), so callers should treat `tokens` as effectively required when `model.mode === 'search_by_lyrics'`.
- Update tests to cover presence and absence of `tokens` in search and job-result responses.

## Capabilities

### New Capabilities

- `client-token-output`: SDK support for exposing per-chunk token data (graphemes, phonemes, phoneme n-grams) returned by search-by-lyrics embeddings.

### Modified Capabilities

- None (no existing capability covers embedding/search response shapes yet).

## Impact

- Affected code: `src/client/index.ts` (types `SearchEmbedding`, `ChunkEmbedding`, new `TokenChunk`; a small mapping helper to translate `phoneme_ngrams` → `phonemeNGrams`, see design.md).
- Affected tests: `tests/index.test.ts`.
- No breaking changes: `tokens` is nullable and additive.
