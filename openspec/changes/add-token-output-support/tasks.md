## 1. Types

- [x] 1.1 Add `TokenChunk` interface to `src/client/index.ts` with `graphemes: string[]`, `phonemes: string[]`, `phonemeNGrams: string[][]`
- [x] 1.2 Add `tokens: TokenChunk | null` field to `SearchEmbedding`, with a JSDoc note that it's always populated when `model.mode === 'search_by_lyrics'` and always `null` otherwise
- [x] 1.3 Add `tokens: TokenChunk | null` field to `ChunkEmbedding`

## 2. Response mapping

- [x] 2.1 Add a shared helper (e.g. `mapTokenChunk`) that converts a raw API `tokens` object (`{ graphemes, phonemes, phoneme_ngrams }` or `null`) into a `TokenChunk | null`, renaming `phoneme_ngrams` to `phonemeNGrams`
- [x] 2.2 Apply the helper to the embedding in `searchByAudio` and `searchByText` responses before returning
- [x] 2.3 Apply the helper to each chunk in `getJobResult` responses before returning

## 3. Tests

- [x] 3.1 Add a test asserting `searchByText`/`searchByAudio` responses expose `tokens.phonemeNGrams` (mapped from a mocked `phoneme_ngrams` wire field) when present
- [x] 3.2 Add a test asserting `tokens` is `null` without error when omitted/null in the mocked API response
- [x] 3.3 Add a test asserting `getJobResult`/`waitForJob` exposes mapped per-chunk `tokens` on `EmbeddingsWithModel.chunks[]`

## 4. Verification

- [x] 4.1 Run `pnpm run typecheck`
- [x] 4.2 Run `pnpm run test -- --run`
- [x] 4.3 Run `pnpm run build`
- [x] 4.4 Review the response-mapping call sites (2.2, 2.3) and `TokenChunk` mapping helper for opportunities to reduce duplication once tests pass
