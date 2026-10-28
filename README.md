# Oudyo SDK

TypeScript SDK for Oudyo's audio understanding API. Provides audio indexing, semantic search, and vector index management.

## Installation

```bash
npm install @oudyo/sdk
# or
pnpm add @oudyo/sdk
```

## Quick Start

```typescript
import { OudyoClient } from "@oudyo/sdk";

const client = new OudyoClient({
  apiKey: "your-api-key",
  baseUrl: "https://api.oudyo.com",
});

// Get available embedding models
const models = await client.getEmbeddingModels();

// Index an audio file
const audioFile = new Blob([audioData]);
const job = await client.indexAudio(audioFile, models);

// Wait for the job to complete
const result = await client.waitForJob(job.id);
```

## Indexing Module

The indexing module provides high-level tools for building and managing local vector indexes.

### Basic Usage

```typescript
import { OudyoClient } from "@oudyo/sdk";
import { IndexStore, IndexingPipeline, NodeFsPersistence } from "@oudyo/sdk/indexing";

// Initialize client
const client = new OudyoClient({
  apiKey: "your-api-key",
  baseUrl: "https://api.oudyo.com",
});

// Create or load an index store
const persistence = new NodeFsPersistence("./my-index");
const store = await IndexStore.load(persistence).catch(() => IndexStore.create(persistence));

// Get embedding models
const models = await client.getEmbeddingModels();

// Create indexing pipeline
const pipeline = new IndexingPipeline(store, client, models);

// Index files (sequential, one at a time)
const files = [
  { blob: audioBlob1, path: "song1.mp3" },
  { blob: audioBlob2, path: "song2.mp3" },
];

const results = await pipeline.indexFiles(files, {
  skipIndexed: true, // Skip files already in the index
  onFileComplete: (result) => {
    console.log(`Indexed ${result.filePath}: ${result.segmentsAdded} segments`);
  },
});

// Save the index to disk
await store.save();

// Search the index
const queryEmbedding = await client.searchByText("upbeat rock", models[0]);
const searchResults = store.search(
  queryEmbedding.embedding.model,
  queryEmbedding.embedding.vector,
  10, // top 10 results
);

// Results include file path, timestamp, and similarity score
searchResults.forEach(({ segment, distance }) => {
  console.log(`${segment.filePath} at ${segment.offsetSec}s (distance: ${distance})`);
});
```

### Batch Indexing Large Collections

For large collections (e.g., hundreds of multi-hour recordings), you may want to submit all files to the API first, then poll for results. This allows the API to process multiple files in parallel while avoiding memory issues from uploading all files simultaneously.

The SDK provides the primitives to implement this pattern:

```typescript
import fs from "node:fs/promises";

// Phase 1: Submit all files sequentially
console.log("Submitting files to API...");
const jobs = [];

for (const file of files) {
  // Skip if already indexed
  if (store.isIndexed(file.path, models)) {
    console.log(`Skipping ${file.path} (already indexed)`);
    continue;
  }

  const job = await client.indexAudio(file.blob, models);
  jobs.push({ path: file.path, jobId: job.id });
  console.log(`Submitted ${file.path} → job ${job.id}`);
}

// Persist job IDs (allows resuming later, even after restarting)
await fs.writeFile("pending-jobs.json", JSON.stringify(jobs, null, 2));
console.log(`${jobs.length} jobs submitted. You can now close this process.`);

// Phase 2: Wait for all jobs (can run separately, even days later)
const pendingJobs = JSON.parse(await fs.readFile("pending-jobs.json", "utf-8"));
console.log(`Waiting for ${pendingJobs.length} jobs...`);

// Poll all jobs in parallel
const responses = await Promise.all(
  pendingJobs.map(({ jobId }, i) => {
    console.log(`Polling job ${i + 1}/${pendingJobs.length}...`);
    return client.waitForJob(jobId, {
      intervalMs: 2000,
      timeoutMs: 3600000, // 1 hour timeout per job
    });
  }),
);

// Phase 3: Add all results to the index
for (let i = 0; i < pendingJobs.length; i++) {
  const { path } = pendingJobs[i];
  const response = responses[i];

  store.addEmbeddings(path, {
    chunkDurationSec: response.chunkDuration,
    embeddings: response.embeddings,
  });

  console.log(
    `Indexed ${path}: ${response.embeddings.reduce((n, e) => n + e.chunks.length, 0)} segments`,
  );
}

// Save and clean up
await store.save();
await fs.unlink("pending-jobs.json");
console.log("Batch indexing complete!");
```

**Why this pattern?**

- **Parallel processing**: The API processes multiple files simultaneously while you submit sequentially (avoiding memory issues from loading all files at once)
- **Resumable**: Save job IDs and resume later—even after restarting your computer
- **Efficient**: For 30 two-hour recordings, this takes ~40 minutes instead of 18 hours
- **Flexible**: Separate submit and polling phases; poll whenever convenient

**Example timeline for 30 two-hour files:**

- Submit phase: ~1 minute (sequential uploads)
- Processing phase: ~36 minutes (API processes in parallel)
- Polling phase: ~1 minute (fetch all results)
- **Total: ~38 minutes** vs. 18 hours with sequential submit-wait-submit-wait

## API Reference

### OudyoClient

#### `indexAudio(audioFile, embeddingModels)`

Submit an audio file for indexing. Returns immediately with a job ID.

#### `searchByAudio(audioFile, embeddingModel)`

Generate a search embedding from an audio query.

#### `searchByText(text, embeddingModel)`

Generate a search embedding from a text query.

#### `getJobResult(jobId)`

Fetch the result of a completed indexing job.

#### `waitForJob(jobId, options)`

Poll an indexing job until completion. Throws if the job fails or times out.

### IndexingPipeline

#### `indexFile(audioBlob, filePath, options)`

Index a single file: submit to API, wait for completion, add to store.

#### `indexFiles(files, options)`

Index multiple files sequentially. Each file is submitted, waited for, and added to the store before the next file begins.

**Options:**

- `skipIndexed`: Skip files already in the index (default: true)
- `onFileComplete`: Callback fired after each file completes
- `pollIntervalMs`: Polling interval for job status checks

### IndexStore

#### `addEmbeddings(filePath, response)`

Add embeddings from an API response to the local index.

#### `search(model, queryVector, k)`

Search for the k nearest neighbors. Returns segments with similarity scores.

#### `isIndexed(filePath, models)`

Check if a file has been indexed for all specified models.

#### `save()`

Persist the index to disk (via the configured `PersistenceAdapter`).

#### `static load(persistence)`

Load an existing index from disk.

#### `static create(persistence)`

Create a new empty index.

## Development

- Install dependencies:

```bash
pnpm install
```

- Run the unit tests:

```bash
pnpm run test
```

- Build the library:

```bash
pnpm run build
```
