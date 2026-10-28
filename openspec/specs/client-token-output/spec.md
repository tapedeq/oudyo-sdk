## Purpose

Expose phoneme/grapheme token chunk data from the Oudyo API on search and indexing embedding results, using idiomatic camelCase field naming in the SDK's public types.

## Requirements

### Requirement: SDK exposes token chunk data on search embeddings

`SearchEmbedding` SHALL include a `tokens` field typed `TokenChunk | null`, populated from the API's `tokens` field. The API always returns a non-null `tokens` object when the search embedding model's `mode` is `search_by_lyrics`, and never does otherwise; the SDK's flat type does not encode this per-mode guarantee, so `tokens` remains nullable regardless of mode.

#### Scenario: Search-by-lyrics response includes tokens

- **WHEN** `searchByText` or `searchByAudio` is called with an embedding model whose mode is `search_by_lyrics`
- **THEN** the returned `SearchResponse.embedding.tokens` SHALL be a `TokenChunk` with `graphemes`, `phonemes`, and `phonemeNGrams` arrays populated from the response body

#### Scenario: Response omits or nulls tokens

- **WHEN** the API response's `tokens` field is `null` or absent (e.g. for `search_by_example` or `search_by_description` modes)
- **THEN** the returned `SearchResponse.embedding.tokens` SHALL be `null`, and no error SHALL be thrown

### Requirement: SDK exposes token chunk data on indexing chunk embeddings

`ChunkEmbedding` SHALL include a `tokens` field typed `TokenChunk | null`, populated from the API's `tokens` field on each chunk of `EmbeddingResponse.embeddings[].chunks[]`.

#### Scenario: Job result includes per-chunk tokens

- **WHEN** `getJobResult` or `waitForJob` resolves an `EmbeddingResponse` whose chunks include a non-null `tokens` object
- **THEN** each corresponding `ChunkEmbedding.tokens` in the returned `EmbeddingsWithModel.chunks` SHALL be a `TokenChunk` with `graphemes`, `phonemes`, and `phonemeNGrams` arrays populated from the response body

#### Scenario: Chunk response omits or nulls tokens

- **WHEN** a chunk's `tokens` field is `null` or absent in the API response
- **THEN** the corresponding `ChunkEmbedding.tokens` SHALL be `null`, and no error SHALL be thrown

### Requirement: TokenChunk type uses idiomatic camelCase naming

The SDK SHALL define a `TokenChunk` interface with fields `graphemes: string[]`, `phonemes: string[]`, and `phonemeNGrams: string[][]`. The SDK SHALL map the API's `phoneme_ngrams` wire field onto `phonemeNGrams` when parsing responses, rather than exposing the raw snake_case field name.

#### Scenario: Type shape matches mapped, idiomatic naming

- **WHEN** a `TokenChunk` value is read from any SDK response
- **THEN** its `graphemes` and `phonemes` fields SHALL be arrays of strings, and its `phonemeNGrams` field SHALL be an array of string arrays populated from the API's `phoneme_ngrams` field
