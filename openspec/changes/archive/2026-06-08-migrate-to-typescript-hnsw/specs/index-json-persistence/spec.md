## ADDED Requirements

### Requirement: Index serialization to buffer

The IndexStore SHALL serialize HNSW vector indexes to Uint8Array buffers via JSON encoding.

#### Scenario: Successful serialization

- **WHEN** IndexStore.save() is called
- **THEN** each HNSW index is converted to JSON via index.toJSON()
- **THEN** JSON is stringified to string
- **THEN** string is encoded to Uint8Array via TextEncoder
- **THEN** buffer is written via PersistenceAdapter.write()

#### Scenario: Multiple indexes serialized independently

- **WHEN** IndexStore contains multiple model version indexes
- **THEN** each index produces its own JSON object
- **THEN** each JSON is encoded to its own buffer
- **THEN** each buffer is written to its corresponding index file

#### Scenario: Serialization is synchronous

- **WHEN** index.toJSON() is called
- **THEN** operation completes synchronously
- **THEN** no async file operations needed

### Requirement: Index deserialization from buffer

The IndexStore SHALL reconstruct HNSW vector indexes from Uint8Array buffers during load.

#### Scenario: Successful deserialization

- **WHEN** IndexStore.load() is called
- **THEN** manifest.json is read to discover index files
- **THEN** each index file is read as Uint8Array via PersistenceAdapter.read()
- **THEN** buffer is decoded to string via TextDecoder
- **THEN** string is parsed to JSON object
- **THEN** HNSW.fromJSON(json) creates the index
- **THEN** index is ready for immediate use

#### Scenario: Missing index file handled gracefully

- **WHEN** manifest references an index file that doesn't exist
- **THEN** that index is skipped (not created)
- **THEN** no error is thrown (allows partial index recovery)

#### Scenario: Deserialization is synchronous

- **WHEN** HNSW.fromJSON() is called
- **THEN** operation completes synchronously
- **THEN** no async file operations needed

### Requirement: Runtime-agnostic persistence

The JSON buffer-based serialization SHALL work identically across all JavaScript runtimes.

#### Scenario: Node.js environment

- **WHEN** running in Node.js with NodeFsPersistence
- **THEN** JSON buffers are written to filesystem via fs.writeFile()
- **THEN** JSON buffers are read from filesystem via fs.readFile()
- **THEN** same code path as other environments

#### Scenario: Browser environment

- **WHEN** running in browser with custom PersistenceAdapter
- **THEN** JSON buffers are written to IndexedDB/OPFS/etc via adapter
- **THEN** JSON buffers are read from storage via adapter
- **THEN** same code path as other environments

#### Scenario: Tauri browser context

- **WHEN** running in Tauri WebView with Tauri filesystem adapter
- **THEN** JSON buffers are written via Tauri's filesystem plugin
- **THEN** JSON buffers are read via Tauri's filesystem plugin
- **THEN** same code path as other environments

#### Scenario: All runtimes use identical code

- **WHEN** serializing or deserializing
- **THEN** same TextEncoder/TextDecoder is used
- **THEN** same JSON.stringify/parse is used
- **THEN** no runtime-specific branches needed

### Requirement: PersistenceAdapter abstraction preserved

The IndexStore SHALL use PersistenceAdapter for all persistent storage operations.

#### Scenario: Save operation uses PersistenceAdapter

- **WHEN** saving an index
- **THEN** index is serialized to JSON in-memory (no file operations)
- **THEN** JSON buffer is written via PersistenceAdapter.write()
- **THEN** all persistent storage goes through PersistenceAdapter interface
- **THEN** no direct filesystem access

#### Scenario: Load operation uses PersistenceAdapter

- **WHEN** loading an index
- **THEN** JSON buffer is read via PersistenceAdapter.read()
- **THEN** index is deserialized from JSON in-memory (no file operations)
- **THEN** all persistent storage goes through PersistenceAdapter interface
- **THEN** no direct filesystem access

#### Scenario: No temporary files needed

- **WHEN** serializing or deserializing
- **THEN** all operations happen in-memory
- **THEN** no temp file creation or cleanup
- **THEN** simpler and more reliable
