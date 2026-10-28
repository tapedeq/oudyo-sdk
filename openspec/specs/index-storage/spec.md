## Requirements

### Requirement: Async IndexStore creation

The IndexStore.create() factory method SHALL be async for consistency with async operations.

#### Scenario: Successful async creation

- **WHEN** IndexStore.create(persistence) is called
- **THEN** a Promise resolving to IndexStore instance is returned
- **THEN** the instance is ready for immediate use
- **THEN** no library initialization is needed (pure TypeScript)

#### Scenario: Multiple creations

- **WHEN** IndexStore.create() is called multiple times
- **THEN** each returns a new independent instance
- **THEN** no global state or singleton pattern needed

### Requirement: HNSW parameter configuration

The IndexStore SHALL accept optional HNSW configuration parameters with sensible defaults.

#### Scenario: Default configuration

- **WHEN** IndexStore.create(persistence) is called without config
- **THEN** maxElements defaults to 100,000
- **THEN** M defaults to 16
- **THEN** efConstruction defaults to 200
- **THEN** efSearch defaults to 50

#### Scenario: Custom configuration

- **WHEN** IndexStore.create(persistence, config) is called with custom values
- **THEN** provided values override defaults
- **THEN** unprovided values use defaults

#### Scenario: Configuration persisted in manifest

- **WHEN** IndexStore.save() is called
- **THEN** maxElements, M, efConstruction, and efSearch are written to manifest.json
- **THEN** subsequent load() uses persisted values

### Requirement: Index capacity management

The IndexStore SHALL monitor index capacity and warn/error based on maxElements configuration.

#### Scenario: Warning at 90% capacity

- **WHEN** addEmbeddings() detects current size >= 90% of maxElements
- **THEN** a warning is logged to console with usage percentage
- **THEN** embeddings are added successfully
- **THEN** subsequent additions continue to work

#### Scenario: Error at 100% capacity

- **WHEN** addEmbeddings() detects current size >= maxElements
- **THEN** an error is thrown with clear message
- **THEN** no embeddings are added
- **THEN** error message includes current/max capacity

#### Scenario: Normal capacity allows insertion

- **WHEN** addEmbeddings() detects current size < 90% of maxElements
- **THEN** no warning is logged
- **THEN** embeddings are added successfully

### Requirement: HNSW-based vector search

The IndexStore SHALL use deepfates/hnsw's HNSW implementation for vector indexing and search.

#### Scenario: Index creation with HNSW parameters

- **WHEN** first embeddings are added for a model version
- **THEN** a new HNSW index is created with M, efConstruction, dimensions, 'cosine', efSearch
- **THEN** cosine similarity is used as distance metric
- **THEN** no separate initialization call needed

#### Scenario: Vector addition uses HNSW

- **WHEN** addEmbeddings() is called
- **THEN** vectors are added via await index.addPoint(id, vector)
- **THEN** id is the segment's vectorIndex
- **THEN** vectors are Float32Array or number[]
- **THEN** addPoint returns a Promise

#### Scenario: Bulk vector addition

- **WHEN** many vectors need to be added at once
- **THEN** await index.buildIndex(data, { onProgress }) can be used
- **THEN** data is array of { id, vector }
- **THEN** onProgress callback receives (current, total)

#### Scenario: Search uses HNSW

- **WHEN** search() is called
- **THEN** query is executed via index.searchKNN(query, k, { efSearch? })
- **THEN** results include { id, score } (higher score = more similar)
- **THEN** segment metadata is retrieved using id (vectorIndex)
- **THEN** results are sorted by score (highest first)

### Requirement: Cosine similarity metric

The IndexStore SHALL use cosine similarity as the distance metric for all vector spaces.

#### Scenario: Index created with cosine metric

- **WHEN** new HierarchicalNSW index is created
- **THEN** metric is set to 'cosine' (string parameter)
- **THEN** metric is not configurable (hardcoded)

#### Scenario: Search results use cosine distances

- **WHEN** search() returns results
- **THEN** distance values represent cosine distance
- **THEN** smaller distances indicate higher similarity

### Requirement: ID-based vectorIndex mapping

The IndexStore SHALL use segment vectorIndex as hnsw point IDs for direct lookup.

#### Scenario: ID assignment on insert

- **WHEN** addEmbeddings() inserts a vector via hnsw
- **THEN** segment vectorIndex is used as the id parameter
- **THEN** no separate ID mapping is needed

#### Scenario: ID retrieval on search

- **WHEN** search() returns hnsw results with IDs
- **THEN** each id IS the vectorIndex
- **THEN** segment metadata is retrieved directly using vectorIndex
- **THEN** results include correct segment information

#### Scenario: ID restoration on load

- **WHEN** IndexStore.load() restores an index from JSON
- **THEN** hnsw preserves all id→vector mappings
- **THEN** no reconstruction needed (persisted in JSON)

### Requirement: IndexStore construction patterns

The IndexStore SHALL provide async factory methods for creation and loading.

#### Scenario: Creating new store is async

- **WHEN** creating a new IndexStore
- **THEN** IndexStore.create(persistence, config?) returns Promise<IndexStore>
- **THEN** caller MUST await the result
- **THEN** sync construction is not available (no direct constructor)

#### Scenario: Loading existing store is async

- **WHEN** loading an existing IndexStore
- **THEN** IndexStore.load(persistence) returns Promise<IndexStore>
- **THEN** caller MUST await the result
- **THEN** throws error if manifest.json does not exist

### Requirement: Manifest schema versioning

The IndexStore manifest SHALL include version and HNSW configuration.

#### Scenario: Manifest contains HNSW parameters

- **WHEN** manifest.json is written
- **THEN** it includes maxElements field
- **THEN** it includes M field
- **THEN** it includes efConstruction field
- **THEN** it includes efSearch field
- **THEN** version field remains '1'

#### Scenario: Loading manifest with HNSW parameters

- **WHEN** IndexStore.load() reads manifest.json
- **THEN** HNSW parameters (maxElements, M, efConstruction, efSearch) are extracted
- **THEN** indexes are loaded from JSON via HNSW.fromJSON()
- **THEN** missing parameters default to standard values (maxElements: 100000, M: 16, efConstruction: 200, efSearch: 50)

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
