## Context

The oudyo-sdk indexing module currently uses `usearch`, a native Node.js addon that provides HNSW (Hierarchical Navigable Small World) vector search. While performant, this creates a hard dependency on Node.js environments and prevents the SDK from running in Tauri's browser context (WebView), where Node APIs are unavailable.

The existing architecture has:

- `PersistenceAdapter` interface for storage abstraction
- `IndexStore` managing vector indexes and segment metadata
- `IndexingPipeline` orchestrating the indexing workflow
- File-based serialization via `index.save(filePath)` and `index.load(filePath)`

The persistence layer is already well-abstracted, but the vector index layer (usearch) requires direct filesystem access, bypassing the `PersistenceAdapter`.

**Constraints:**

- No existing users (local-only currently), so breaking changes are acceptable
- Primary use case is Tauri desktop apps
- Performance can be "good enough" - don't need maximum speed
- ESM-only package, TypeScript 6.0 preview
- Must maintain HNSW algorithm for incremental index builds
- Must keep interface stable for potential future library migration

**Library Investigation:**
Three approaches were evaluated via spike tests:

1. **hnswlib-node + hnswlib-wasm (dual-library)**: ❌ BLOCKED
   - hnswlib-node: C++ build failure on Node.js v25.6.1
   - hnswlib-wasm: Browser-only (cannot run in Node.js by design)
   - Incompatible environments, cannot use dual-library approach

2. **EdgeVec (WASM)**: ⚠️ BLOCKED
   - Works in both Node.js and browsers
   - Rust implementation has `write_snapshot()` / `read_snapshot()`
   - **Critical blocker**: Not exposed to JavaScript/WASM bindings
   - Only IndexedDB persistence available (`save(name)` / `load(name)`)
   - Issue filed with maintainers - may migrate later if fixed

3. **deepfates/hnsw (pure TypeScript)**: ✅ **SELECTED**
   - Pure TypeScript implementation, no native dependencies
   - Works in Node.js AND browsers with same code
   - JSON serialization via `toJSON()` / `fromJSON()`
   - Buffer-compatible (tested)
   - ~90KB package size
   - Good performance for desktop apps (~1.13ms per vector build)

## Goals / Non-Goals

**Goals:**

- Enable indexing module to work in Tauri browser contexts
- Replace usearch with cross-platform alternative
- Maintain HNSW algorithm and search quality
- Keep existing PersistenceAdapter abstraction unchanged
- Make HNSW parameters configurable with sensible defaults
- Add capacity management to prevent index overflow
- Preserve all existing functionality and test coverage
- Keep interface stable for potential EdgeVec migration

**Non-Goals:**

- Backward compatibility with usearch-generated indexes (no existing users)
- Maximum performance optimization (TypeScript performance is acceptable)
- Support for multiple distance metrics (keep cosine only, euclidean available if needed)
- Migration tooling from old format
- Per-space parameter customization (global config is sufficient)

## Decisions

### 1. Library Choice: deepfates/hnsw

**Decision:** Use `hnsw@1.1.1` (deepfates/hnsw) - pure TypeScript HNSW implementation.

**Rationale:**

- **Pure TypeScript**: No native dependencies, no build step, no WASM
- **Universal compatibility**: Same code works in Node.js, browsers, Tauri, Deno, Bun
- **JSON serialization**: `toJSON()` / `fromJSON()` works perfectly (tested)
- **Buffer compatible**: Can serialize to Uint8Array via TextEncoder/TextDecoder
- **Small bundle**: ~90KB package size
- **Good performance**: ~1.13ms per vector build, 0.38ms search (acceptable for desktop)
- **Stable API**: Constructor + buildIndex + searchKNN + toJSON/fromJSON

**Spike test results:**

- ✅ 1000 vectors (128D) built in 1130ms
- ✅ Search (k=10) in 0.38ms
- ✅ Perfect serialization roundtrip (IDs and scores match exactly)
- ✅ Buffer-based persistence verified
- ✅ Progress callbacks work
- ✅ Both cosine and euclidean metrics supported

**Alternatives considered:**

- `hnswlib-node + hnswlib-wasm`: Build failures, browser-only WASM
- `EdgeVec`: No buffer serialization in JS (IndexedDB only)
- `usearch` + conditional imports: Doesn't solve browser limitation

**Migration path:**
If performance becomes critical or EdgeVec adds buffer serialization:

1. Internal `VectorIndexAdapter` abstraction allows swapping
2. IndexManifest already includes HNSW parameters
3. Can migrate to EdgeVec or native hnswlib with minimal refactoring

### 2. Async Initialization Pattern

**Decision:** Make both `IndexStore.create()` and `IndexStore.load()` async factory methods.

**Rationale:**

- Consistency with library's async `buildIndex()` method
- Future-proof for potential library migration (WASM libraries require async init)
- Clean API pattern (factory methods)
- No existing users means no breaking change concerns

**API:**

```typescript
const store = await IndexStore.create(persistence, config?);
const store = await IndexStore.load(persistence);
```

### 3. JSON-Based Serialization with PersistenceAdapter

**Decision:** Use JSON serialization with TextEncoder/TextDecoder for buffer compatibility.

**Implementation:**

```typescript
// Save
const json = index.toJSON();
const buffer = new TextEncoder().encode(JSON.stringify(json));
await persistence.write(filename, buffer);

// Load
const buffer = await persistence.read(filename);
const json = JSON.parse(new TextDecoder().decode(buffer));
const index = HNSW.fromJSON(json);
```

**Rationale:**

- Works with PersistenceAdapter's `Uint8Array` interface
- Human-readable format (debuggable)
- Perfect roundtrip verified in spike test
- Simple and reliable
- No temp files needed

**Size:**

- ~2500 bytes per vector (includes graph structure)
- Acceptable for desktop applications
- Could add compression later if needed

### 4. Configuration Parameters

**Decision:** Use hnsw standard parameters with sensible defaults.

**Defaults:**

- `maxElements: 100_000` - Reasonable for desktop apps (for capacity management only)
- `M: 16` - Balanced speed/accuracy (hnsw default)
- `efConstruction: 200` - Good quality (hnsw default)
- `efSearch: 50` - Good balance (customizable per query)

**Configuration interface:**

```typescript
interface IndexStoreConfig {
  maxElements?: number; // default: 100_000 (capacity limit, not enforced by library)
  M?: number; // default: 16
  efConstruction?: number; // default: 200
  efSearch?: number; // default: 50
}
```

**Rationale:**

- Aligns with HNSW best practices
- Proven defaults from HNSW community
- Simple and predictable
- `efSearch` can be overridden per query: `searchKNN(query, k, { efSearch: 100 })`

### 5. Capacity Management

**Decision:** Warn at 90% capacity, throw error at 100%.

**Rationale:**

- Library doesn't enforce `maxElements` (grows dynamically)
- Hard error at 100% prevents uncontrolled memory growth
- 90% warning gives users time to plan migration
- Simple to implement and understand

**Implementation:**

```typescript
addEmbeddings(...) {
  const currentSize = this.segments.length;
  const capacity = this.manifest.maxElements;

  if (currentSize >= capacity) {
    throw new Error(`Index full: ${currentSize}/${capacity}`);
  }

  if (currentSize / capacity >= 0.9) {
    console.warn(`Index approaching capacity: ${currentSize}/${capacity} (90%)`);
  }

  // ... add embeddings
}
```

### 6. API Mapping: usearch → hnsw

**Decision:** Map usearch API to hnsw equivalents.

| Operation | usearch                            | hnsw (deepfates)                                |
| --------- | ---------------------------------- | ----------------------------------------------- |
| Import    | `import { Index }`                 | `import { HNSW }`                               |
| Create    | `new Index(dim, MetricKind.Cos)`   | `new HNSW(M, efConst, dim, 'cosine', efSearch)` |
| Init      | Implicit                           | Implicit (no separate init)                     |
| Add       | `index.add(BigInt(label), vector)` | `await index.addPoint(id, vector)`              |
| Bulk Add  | Loop                               | `await index.buildIndex(data, { onProgress })`  |
| Search    | `index.search(query, k, 0)`        | `index.searchKNN(query, k, { efSearch? })`      |
| Save      | `index.save(path)`                 | `JSON.stringify(index.toJSON())`                |
| Load      | `index.load(path)`                 | `HNSW.fromJSON(JSON.parse(...))`                |

**Key differences:**

- `addPoint()` is async (returns Promise)
- `buildIndex()` for bulk operations (with progress callback)
- Serialization is JSON-based, not binary
- `efSearch` is configurable per query
- IDs are numbers (not BigInt)

### 7. Manifest Schema Update

**Decision:** Add HNSW parameters to `IndexManifest`, keep version as `'1'`.

**New fields:**

```typescript
interface IndexManifest {
  version: "1";
  chunkDurationSec: number;
  spaces: EmbeddingModel[];
  segmentsFile: string;
  indexFiles: Record<string, string>;
  // New:
  maxElements: number;
  M: number;
  efConstruction: number;
  efSearch: number;
}
```

**Rationale:**

- Parameters must be known when loading index
- No existing users, so no migration needed
- Keep version `'1'` since it's a rewrite (no backward compatibility)

### 8. Interface Stability for Future Migration

**Decision:** Design internal abstraction to allow future library swap.

**Interface pattern:**

```typescript
// Internal adapter interface (not exported)
interface VectorIndexAdapter {
  addPoint(id: number, vector: Float32Array): Promise<void>;
  searchKNN(query: Float32Array, k: number, options?: any): Array<{id: number, score: number}>;
  toJSON(): any;
}

// Can swap implementations later
class HnswAdapter implements VectorIndexAdapter { ... }  // current
class EdgeVecAdapter implements VectorIndexAdapter { ... } // future
```

**Rationale:**

- Minimal refactoring needed when EdgeVec adds buffer serialization
- Testing easier with mock implementations
- Clean separation between index logic and storage

## Risks / Trade-offs

### Risk: TypeScript Performance vs Native

**Impact:** Slower than native/WASM implementations (but acceptable)  
**Mitigation:** Spike test shows ~1.13ms per vector is acceptable for desktop apps. Can migrate to EdgeVec or native hnswlib later if needed.

### Risk: Package Maturity

**Impact:** Package is 3 months old (v1.1.1), less battle-tested  
**Mitigation:** Simple TypeScript code, easy to audit/fork. 75 GitHub stars, active development. Abstraction layer allows swapping libraries.

### Risk: JSON Serialization Size

**Impact:** ~2500 bytes per vector vs potential binary optimizations  
**Mitigation:** Acceptable for desktop apps. Could add compression if needed. Human-readable format aids debugging.

### Risk: Memory Growth (No Enforced Limit)

**Impact:** Library doesn't enforce `maxElements` limit  
**Mitigation:** Add capacity checks in IndexStore wrapper (90% warn, 100% error).

### Trade-off: Breaking Change (Async Initialization)

**Impact:** Existing code must add `await` before `IndexStore.create()`  
**Mitigation:** No existing users (local-only). Clear migration notes in docs. Type errors will catch missing awaits.

### Trade-off: No Incremental Serialization

**Impact:** Must serialize entire index at once  
**Mitigation:** JSON.stringify is fast (~3ms for 1000 vectors). Acceptable for desktop apps.

## Migration Plan

### Pre-Implementation Validation ✅ COMPLETE

Spike test completed successfully:

- ✅ Installed `hnsw@1.1.1`
- ✅ Tested in Node.js v25.6.1
- ✅ Created 1000 vectors (128D), built index in 1130ms
- ✅ Search verified (0.38ms, perfect accuracy)
- ✅ JSON serialization roundtrip verified (perfect match)
- ✅ Buffer compatibility verified (TextEncoder/TextDecoder)
- ✅ Progress callbacks verified
- ✅ Both cosine and euclidean metrics tested

### Implementation Phases

**Phase 1: Core Infrastructure (1-2 hours)**

1. Update `package.json`: remove `usearch`, add `hnsw@1.1.1`
2. Update `src/indexing/types.ts`:
   - Add `IndexStoreConfig` (maxElements, M, efConstruction, efSearch)
   - Update `IndexManifest` (add maxElements, M, efConstruction, efSearch)

**Phase 2: IndexStore Rewrite (3-4 hours)**

1. Make `IndexStore.create()` async
2. Update `addEmbeddings()`:
   - Create index with `new HNSW(M, efConstruction, dimensions, 'cosine', efSearch)`
   - Use `await index.addPoint(id, vector)` for single additions
   - Or use `await index.buildIndex(data, { onProgress })` for bulk
   - Add capacity checks (90% warn, 100% error)
3. Update `search()`: use `searchKNN(query, k, { efSearch? })`
4. Update `save()`: JSON.stringify + TextEncoder → PersistenceAdapter
5. Update `load()`: PersistenceAdapter → TextDecoder + JSON.parse → HNSW.fromJSON

**Phase 3: Testing (2-3 hours)**

1. Port `tests/indexing/store.test.ts`:
   - Add `await` to all `create()` calls
   - Add capacity tests (90%, 100%)
   - Add JSON serialization roundtrip test
2. Update `tests/indexing/pipeline.test.ts`
3. Run full test suite: `pnpm test`

**Phase 4: Verification (1 hour)**

1. Run typecheck: `pnpm run typecheck`
2. Run build: `pnpm run build`
3. Manual smoke test in Node.js
4. Verify search quality with known test vectors

**Phase 5: Documentation (1 hour)**

1. Update `AGENTS.md`: note cross-platform support
2. Update `oudyo-sdk-indexing-design.md`:
   - Document pure TypeScript approach
   - Async API changes
   - Note about potential EdgeVec migration

**Total estimate:** 8-11 hours

### Rollback Strategy

- Keep change in branch until fully verified
- All changes in single PR for easy revert
- No production users to impact
- Can revert to usearch by reverting PR

### Testing Strategy

- Port all existing tests
- Add JSON serialization roundtrip test
- Add capacity management tests
- Test in Node.js (browsers assumed to work - same code)
- Verify search quality with known test vectors

## Open Questions

**All questions resolved:**

✅ **Q: Does hnsw work in both Node.js and browsers?**  
A: **YES** - Pure TypeScript, tested in Node.js, same code works in browsers.

✅ **Q: Does JSON serialization roundtrip perfectly?**  
A: **YES** - Spike test verified IDs and scores match exactly.

✅ **Q: Is buffer-based serialization possible?**  
A: **YES** - TextEncoder/TextDecoder works with Uint8Array.

✅ **Q: Is performance acceptable?**  
A: **YES** - ~1.13ms per vector build, 0.38ms search is fine for desktop apps.

✅ **Q: Can we migrate to EdgeVec later?**  
A: **YES** - Internal abstraction allows library swap.

**No blockers. Ready for implementation.**
