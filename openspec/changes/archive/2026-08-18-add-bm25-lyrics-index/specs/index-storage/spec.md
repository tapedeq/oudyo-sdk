## ADDED Requirements

### Requirement: Optional per-segment observation callback on addEmbeddings

`IndexStore.addEmbeddings()` SHALL accept an optional `onSegment` callback, invoked once per newly-created segment, so external indices can observe a segment's id, tokens, and model at the exact point it is created — without `IndexStore` acquiring a dependency on those external indices.

#### Scenario: Callback invoked per segment

- **WHEN** `addEmbeddings(filePath, response, onSegment)` is called and segments are created
- **THEN** `onSegment(segment, tokens, model)` is called once for each newly-created `AudioSegment`
- **THEN** `segment` is the exact record just pushed to `IndexStore`'s internal segment list (including its final `segmentId`)
- **THEN** `tokens` is the corresponding chunk's `TokenChunk | null` value from the response
- **THEN** `model` is the `EmbeddingModel` that chunk was embedded under

#### Scenario: Callback fires synchronously during the existing insertion loop

- **WHEN** `onSegment` is provided
- **THEN** it is called synchronously immediately after each segment is created and inserted into the vector index, before the next chunk is processed
- **THEN** no batching, deferral, or reordering of callback invocations occurs

#### Scenario: Callback omitted (default)

- **WHEN** `addEmbeddings(filePath, response)` is called without `onSegment`
- **THEN** behavior is identical to `addEmbeddings` before this change
- **THEN** no callback-related overhead beyond an optional-parameter check occurs

#### Scenario: Segment without tokens

- **WHEN** a chunk's `tokens` field is `null` (non-`search_by_lyrics` model, or no detected lyrics)
- **THEN** `onSegment` is still called for that segment, with `tokens` as `null`
- **THEN** this is treated as a normal case, not an error or warning condition

#### Scenario: Return type unchanged

- **WHEN** `addEmbeddings()` is called, with or without `onSegment`
- **THEN** it still returns `Promise<void>`
- **THEN** no segment data is returned from the call itself

### Requirement: IndexingPipeline forwards the segment callback

`IndexingPipeline`'s `IndexingOptions` SHALL accept an optional `onSegment` field, forwarded to the underlying `IndexStore.addEmbeddings()` call, so callers using the pipeline (the common indexing path) do not need to call `IndexStore` directly to observe segments.

#### Scenario: Callback forwarded during pipeline indexing

- **WHEN** `IndexingPipeline.indexFile(audioBlob, filePath, { onSegment })` is called and the file is not skipped
- **THEN** the same `onSegment` function is passed through to `IndexStore.addEmbeddings()`

#### Scenario: Callback omitted (default)

- **WHEN** `IndexingOptions` does not include `onSegment`
- **THEN** `IndexingPipeline` behavior is unchanged from before this change
</content>
