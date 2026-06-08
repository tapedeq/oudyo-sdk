## 1. Dependency Migration

- [x] 1.1 Remove `usearch` from package.json dependencies
- [x] 1.2 Add `hnsw@1.1.1` to package.json dependencies  
- [x] 1.3 Run `pnpm install` to update lockfile

## 2. Type Definitions

- [x] 2.1 Add `IndexStoreConfig` interface to `src/indexing/types.ts`:
  - [x] 2.1.1 Add `maxElements?: number` (default: 100000)
  - [x] 2.1.2 Add `M?: number` (default: 16)
  - [x] 2.1.3 Add `efConstruction?: number` (default: 200)
  - [x] 2.1.4 Add `efSearch?: number` (default: 50)
- [x] 2.2 Update `IndexManifest` interface to include:
  - [x] 2.2.1 `maxElements: number`
  - [x] 2.2.2 `M: number`
  - [x] 2.2.3 `efConstruction: number`
  - [x] 2.2.4 `efSearch: number`

## 3. IndexStore.create() Migration

- [x] 3.1 Make `IndexStore.create()` async (add `async` keyword, return `Promise<IndexStore>`)
- [x] 3.2 Add optional `config` parameter of type `IndexStoreConfig`
- [x] 3.3 Set default config values:
  - [x] 3.3.1 `maxElements: config?.maxElements ?? 100_000`
  - [x] 3.3.2 `M: config?.M ?? 16`
  - [x] 3.3.3 `efConstruction: config?.efConstruction ?? 200`
  - [x] 3.3.4 `efSearch: config?.efSearch ?? 50`
- [x] 3.4 Store config values in manifest during initialization

## 4. IndexStore.load() Migration

- [x] 4.1 Keep `IndexStore.load()` async (already async)
- [x] 4.2 Read HNSW config from manifest.json:
  - [x] 4.2.1 Extract `maxElements` (default: 100000)
  - [x] 4.2.2 Extract `M` (default: 16)
  - [x] 4.2.3 Extract `efConstruction` (default: 200)
  - [x] 4.2.4 Extract `efSearch` (default: 50)
- [x] 4.3 Replace usearch loading with hnsw loading:
  - [x] 4.3.1 Read index file as Uint8Array via `persistence.read()`
  - [x] 4.3.2 Decode to string: `new TextDecoder().decode(buffer)`
  - [x] 4.3.3 Parse JSON: `JSON.parse(jsonString)`
  - [x] 4.3.4 Restore index: `HNSW.fromJSON(json)`
- [x] 4.4 Handle missing index files gracefully (skip, don't throw)

## 5. addEmbeddings() Migration

- [x] 5.1 Import HNSW from 'hnsw' package
- [x] 5.2 Replace usearch index creation with hnsw:
  - [x] 5.2.1 Remove `new Index(dimensions, MetricKind.Cos)`
  - [x] 5.2.2 Add `new HNSW(M, efConstruction, dimensions, 'cosine', efSearch)`
  - [x] 5.2.3 No separate initIndex call needed
- [x] 5.3 Replace vector addition:
  - [x] 5.3.1 Remove `index.add(BigInt(label), vector)`
  - [x] 5.3.2 Add `await index.addPoint(vectorIndex, vector)` for single additions
  - [x] 5.3.3 Or use `await index.buildIndex(data, { onProgress })` for bulk operations
- [x] 5.4 Add capacity management:
  - [x] 5.4.1 Count current vectors: `this.segments.length`
  - [x] 5.4.2 Check against `this.manifest.maxElements`
  - [x] 5.4.3 Throw error if `currentSize >= maxElements`
  - [x] 5.4.4 Log warning if `currentSize / maxElements >= 0.9`
- [x] 5.5 Update manifest.spaces and indexFiles when creating new index

## 6. search() Migration

- [x] 6.1 Replace `index.search(query, k, 0)` with `index.searchKNN(query, k)`
- [x] 6.2 Optional: support per-query efSearch override: `index.searchKNN(query, k, { efSearch })`
- [x] 6.3 Update result mapping:
  - [x] 6.3.1 hnsw returns `Array<{ id: number, score: number }>`
  - [x] 6.3.2 For each result, `id` IS the vectorIndex directly
  - [x] 6.3.3 Retrieve segment using `this.segments[id]`
  - [x] 6.3.4 Return `{ segment, distance: 1 - score }` or `{ segment, score }`
- [x] 6.4 Ensure results include segment metadata
- [x] 6.5 Results are already sorted by score (highest first = most similar)

## 7. save() Migration

- [x] 7.1 Update manifest serialization:
  - [x] 7.1.1 Include `maxElements` field
  - [x] 7.1.2 Include `M` field
  - [x] 7.1.3 Include `efConstruction` field
  - [x] 7.1.4 Include `efSearch` field
- [x] 7.2 Replace usearch saving with hnsw JSON serialization:
  - [x] 7.2.1 Call `index.toJSON()` to get JSON object
  - [x] 7.2.2 Stringify: `JSON.stringify(json)`
  - [x] 7.2.3 Encode to buffer: `new TextEncoder().encode(jsonString)`
  - [x] 7.2.4 Call `persistence.write(filename, buffer)` to persist
- [x] 7.3 Remove any direct filesystem path usage

## 8. Test Migration - store.test.ts

- [x] 8.1 Add `await` before all `IndexStore.create()` calls
- [x] 8.2 Add test for async initialization
- [x] 8.3 Add test for default config values:
  - [x] 8.3.1 Verify `maxElements: 100000`
  - [x] 8.3.2 Verify `M: 16`
  - [x] 8.3.3 Verify `efConstruction: 200`
  - [x] 8.3.4 Verify `efSearch: 50`
- [x] 8.4 Add test for custom config values
- [ ] 8.5 Add capacity management tests:
  - [ ] 8.5.1 Test warning at 90% capacity
  - [ ] 8.5.2 Test error at 100% capacity
  - [ ] 8.5.3 Test normal operation below 90%
- [x] 8.6 Add JSON serialization roundtrip test:
  - [x] 8.6.1 Create index, add vectors
  - [x] 8.6.2 Save to persistence
  - [x] 8.6.3 Load from persistence
  - [x] 8.6.4 Verify search results match exactly
- [x] 8.7 Verify all existing tests pass with new implementation

## 9. Test Migration - pipeline.test.ts

- [x] 9.1 Add `await` before any `IndexStore.create()` calls (if any)
- [x] 9.2 Verify pipeline tests pass with async store

## 10. Test Migration - Other Test Files

- [x] 10.1 Update `tests/indexing/persistence.test.ts` if needed
- [x] 10.2 Update `tests/indexing/spaceId.test.ts` (should need no changes)

## 11. Verification

- [x] 11.1 Run `pnpm run typecheck` - verify no TypeScript errors
- [x] 11.2 Run `pnpm test` - verify all tests pass
- [x] 11.3 Run `pnpm run build` - verify build succeeds
- [x] 11.4 Manual smoke test in Node.js:
  - [x] 11.4.1 Create index with custom config
  - [x] 11.4.2 Add embeddings
  - [x] 11.4.3 Search and verify results
  - [x] 11.4.4 Save to persistence
  - [x] 11.4.5 Load from persistence
  - [x] 11.4.6 Verify search still works
- [x] 11.5 Verify search quality matches expectations with known vectors
- [ ] 11.6 Test capacity warnings and errors

## 12. Documentation Updates

- [x] 12.1 Update `AGENTS.md`:
  - [x] 12.1.1 Note in "Constraints & Gotchas" that indexing works in browser AND Node.js
  - [x] 12.1.2 Update "Planned modules" to reflect cross-platform indexing support
  - [x] 12.1.3 Add note about pure TypeScript approach (deepfates/hnsw)
  - [x] 12.1.4 Note potential EdgeVec migration path if buffer serialization added
- [x] 12.2 Update `oudyo-sdk-indexing-design.md` (if exists):
  - [x] 12.2.1 Update "IndexStore" section with async factory methods
  - [x] 12.2.2 Update code examples to show `await IndexStore.create()`
  - [x] 12.2.3 Document new HNSW configuration parameters (maxElements, M, efConstruction, efSearch)
  - [x] 12.2.4 Update manifest schema documentation
  - [x] 12.2.5 Add note about pure TypeScript implementation and cross-platform support
  - [x] 12.2.6 Update "Typical usage" examples with hnsw API
  - [x] 12.2.7 Document capacity management (90% warn, 100% error)
  - [x] 12.2.8 Add note about EdgeVec as future migration option
- [x] 12.3 Update README.md if it contains indexing examples

## 13. Code Quality

- [x] 13.1 Review for code duplication and refactor if needed
- [x] 13.2 Add JSDoc comments for public API methods if missing
- [x] 13.3 Verify error messages are clear and actionable
- [x] 13.4 Remove any temp file cleanup code (no longer needed)
- [ ] 13.5 Add internal abstraction for VectorIndexAdapter (for future migration):
  - [ ] 13.5.1 Define internal interface (not exported)
  - [ ] 13.5.2 Implement HnswAdapter wrapping HNSW class
  - [ ] 13.5.3 Document in code comments that EdgeVec can be swapped in later

## 14. Performance Optimization (Optional)

- [ ] 14.1 Consider using `buildIndex()` for bulk operations instead of individual `addPoint()` calls
- [ ] 14.2 Add progress callbacks for bulk operations
- [ ] 14.3 Profile memory usage with large datasets
- [ ] 14.4 Consider compression for JSON serialization if size is an issue

## 15. Edge Cases

- [x] 15.1 Test with empty index (0 vectors)
- [x] 15.2 Test with single vector
- [x] 15.3 Test with duplicate vectors
- [x] 15.4 Test with very small dimensions (e.g., 2D)
- [x] 15.5 Test with large dimensions (e.g., 1536D for OpenAI embeddings)
- [x] 15.6 Test manifest migration (old format without HNSW params)

## 16. Future Migration Preparation

- [x] 16.1 Document migration path to EdgeVec in code comments
- [x] 16.2 Keep internal abstraction minimal to reduce future refactoring
- [x] 16.3 Note in docs that interface is stable for potential library swap
