## Why

The indexing module currently uses `usearch`, a Node.js native addon that requires `node-gyp-build` and native filesystem access. This prevents the SDK from working in Tauri browser contexts, where Node.js APIs are unavailable. Users need to implement indexing functionality in the Rust backend instead of TypeScript, defeating the purpose of a TypeScript SDK. Migrating to `deepfates/hnsw`, a pure TypeScript HNSW implementation, enables the indexing module to work universally across Node.js, browsers, Tauri, Deno, and Bun with zero native dependencies.

## What Changes

- Replace `usearch` dependency with `hnsw` (deepfates/hnsw - pure TypeScript HNSW implementation)
- **BREAKING**: Make `IndexStore.create()` async (was previously synchronous)
- Add configuration parameters for HNSW tuning (`M`, `efConstruction`, `efSearch`) with sensible defaults
- Use JSON-based serialization via `toJSON()` / `fromJSON()` (compatible with PersistenceAdapter)
- Update `IndexManifest` schema to include HNSW parameters
- Add capacity management (warn at 90%, error at 100%)
- Port all existing tests to work with async initialization
- Update documentation to reflect cross-platform support and new async API
- Keep interface stable for potential future migration to EdgeVec or native hnswlib

## Capabilities

### New Capabilities

- `index-wasm-persistence`: Buffer-based index serialization and deserialization that works across all JavaScript runtimes

### Modified Capabilities

- `index-storage`: REQUIREMENTS CHANGE - IndexStore construction becomes async; capacity limits enforced; HNSW parameters become configurable

## Impact

**Affected Code:**

- `src/indexing/store.ts` - Complete rewrite for WASM API
- `src/indexing/types.ts` - Add config interfaces, update manifest schema
- `tests/indexing/store.test.ts` - Update for async initialization
- `tests/indexing/pipeline.test.ts` - Update for async store creation

**API Changes:**

- `IndexStore.create()` becomes async - users must add `await`
- New optional configuration parameter for HNSW tuning

**Dependencies:**

- Remove: `usearch` (Node.js native addon)
- Add: `hnsw@1.1.1` (~90KB, pure TypeScript)
- Works in Node.js, browsers, Tauri, Deno, Bun - zero native dependencies

**Systems:**

- Enables indexing in Tauri browser contexts (primary motivation)
- Works in all JavaScript runtimes: Node.js, browsers, Deno, Bun, Cloudflare Workers

**Breaking Changes:**

- Existing code must add `await` before `IndexStore.create()` calls
- Indexes created with usearch are incompatible with hnsw (no migration path needed - no existing users)
- JSON serialization format may evolve (package is 3 months old, but stable API)
