## ADDED Requirements

### Requirement: Pure, no-tokenizer BM25 indexing

`BM25Index` SHALL index pre-tokenized `string[]` input with exact-term matching only — no tokenizer, stemmer, fuzzy matching, or normalization performed by the index itself.

#### Scenario: Adding a document

- **WHEN** `addDocument(id, tokens)` is called with a `string[]` of tokens
- **THEN** the tokens are indexed as opaque atomic strings, unmodified
- **THEN** calling `addDocument` again with the same `id` replaces the previous document's tokens rather than merging them

#### Scenario: No implicit normalization

- **WHEN** tokens are added or queried
- **THEN** the index never lowercases, stems, splits, or otherwise transforms a token string

### Requirement: BM25 scoring

`BM25Index.search()` SHALL score documents using the standard Robertson–Sparck-Jones BM25 formulation with configurable `k1` (term-frequency saturation) and `b` (length normalization), matching common Lucene/Elasticsearch defaults.

#### Scenario: Default parameters

- **WHEN** a `BM25Index` is constructed without params
- **THEN** `k1` defaults to `1.2` and `b` defaults to `0.75`

#### Scenario: Scoring uses IDF with smoothing

- **WHEN** `search()` scores a query term against the corpus
- **THEN** IDF is computed as `log(1 + (N - n + 0.5) / (n + 0.5))` where `N` is corpus size and `n` is the number of documents containing the term
- **THEN** terms with non-positive IDF contribute nothing to any document's score

### Requirement: Results sorted best-first as ranked hits

`BM25Index.search()` SHALL return `{ id, score }` hits sorted by descending score (best match first).

#### Scenario: Sorted output

- **WHEN** `search(queryTokens)` is called
- **THEN** the returned array is sorted so that the highest-scoring hit is first
- **THEN** each hit has the shape `{ id: string, score: number }`

#### Scenario: Optional limit

- **WHEN** `search(queryTokens, { limit })` is called
- **THEN** at most `limit` hits are returned, taken from the head of the sorted results

#### Scenario: Empty index or empty query

- **WHEN** `search()` is called on an index with no documents, or with an empty query token array
- **THEN** an empty array is returned

### Requirement: Document removal

`BM25Index` SHALL support removing a previously-added document by id without rebuilding the index.

#### Scenario: Removing an existing document

- **WHEN** `removeDocument(id)` is called for an id that was previously added
- **THEN** the document's terms are removed from all posting lists
- **THEN** the document no longer appears in subsequent `search()` results
- **THEN** `removeDocument` returns `true`

#### Scenario: Removing a non-existent document

- **WHEN** `removeDocument(id)` is called for an id that was never added (or already removed)
- **THEN** the index is unchanged
- **THEN** `removeDocument` returns `false`

### Requirement: Independent per-space indices, no cross-space blending

Grapheme, phoneme, and phoneme-n-gram content SHALL be indexed as three independent `BM25Index` instances, each with its own vocabulary, IDF, and average-document-length statistics. Combining results across spaces SHALL NOT be a responsibility of `bm25.ts`.

#### Scenario: Separate statistics per space

- **WHEN** grapheme, phoneme, and phoneme-n-gram tokens for the same segment are indexed
- **THEN** each token set is added to a separate `BM25Index` instance
- **THEN** no single `BM25Index` instance mixes tokens from more than one space

#### Scenario: Phoneme n-grams flattened to opaque tokens

- **WHEN** phoneme n-gram data (`string[][]`, one inner array per n-gram) is indexed
- **THEN** each n-gram is flattened into a single opaque token (joining its constituent phonemes with a control character not expected in phoneme strings) before being added to the phoneme-n-gram `BM25Index`

### Requirement: Documents identified by IndexStore segment id

BM25 documents SHALL be keyed by the same `segmentId` `IndexStore` assigns to the corresponding audio segment — no independently-encoded chunk-id scheme.

#### Scenario: Same id across vector and lyric indices

- **WHEN** a segment with non-null tokens is indexed
- **THEN** the id used for `BM25Index.addDocument()` equals that segment's `segmentId` in `IndexStore`
- **THEN** no separate id-encoding or id-parsing logic exists in `bm25.ts`

### Requirement: Sparse coverage for segments without lyrics

A segment whose `tokens` is `null` SHALL simply not be added to any BM25 space — no placeholder or empty-score entry is created.

#### Scenario: Segment without tokens

- **WHEN** a segment is created with `tokens === null` (e.g. a non-`search_by_lyrics` model, or a `search_by_lyrics` chunk with no detected lyrics)
- **THEN** no `BM25Index.addDocument()` call is made for that segment in any space
- **THEN** `BM25Index.has(segmentId)` returns `false` for that segment across all three spaces

### Requirement: JSON persistence via PersistenceAdapter

Each `BM25Index` SHALL support synchronous, self-contained JSON serialization (`toJSON()`/`fromJSON()`), and the module SHALL provide a way to persist/restore the set of BM25 spaces through the existing `PersistenceAdapter` abstraction.

#### Scenario: Round-trip serialization of one index

- **WHEN** `toJSON()` is called on a `BM25Index` and the result passed to `BM25Index.fromJSON()`
- **THEN** the reconstructed index has the same documents, term frequencies, and search results as the original

#### Scenario: Compact renumbering on serialize

- **WHEN** `toJSON()` is called on an index that has had documents removed
- **THEN** the serialized `docIds`/`docLengths`/posting indices use a compact `0..n-1` range with no gaps from removed documents

#### Scenario: Persisting via PersistenceAdapter

- **WHEN** BM25 spaces are saved
- **THEN** each space's JSON is written via `PersistenceAdapter.write()`, and loading reads it back via `PersistenceAdapter.read()`
- **THEN** no direct filesystem access occurs outside `PersistenceAdapter`
- **THEN** BM25 persistence does not require or produce an HNSW-style manifest (no `M`, `efConstruction`, `maxElements`, or similar HNSW-specific fields)
</content>
