# Oudyo SDK

[![npm version](https://img.shields.io/npm/v/@oudyo/sdk)](https://www.npmjs.com/package/@oudyo/sdk)
[![License: MIT](https://img.shields.io/npm/l/@oudyo/sdk)](LICENSE)
[![Release](https://github.com/tapedeq/oudyo-sdk/actions/workflows/release.yml/badge.svg)](https://github.com/tapedeq/oudyo-sdk/actions/workflows/release.yml)

TypeScript SDK for [Oudyo](https://www.oudyo.com/)'s audio understanding API. Provides a thin
HTTP client for the API and a local hybrid search client built on top of it.

> **Note:** The Oudyo API is currently in _closed_ beta. You need an API key to use this SDK
> against the API. Sign up for the [Oudyo waitlist](https://www.oudyo.com/) to get early access,
> and see the [authentication guide](guides/getting-started-authentication.md) once you have a key.

## Installation

```bash
npm install @oudyo/sdk
# or
pnpm add @oudyo/sdk
```

The package is ESM-only and ships TypeScript declarations. It requires Node.js 24 or newer (the
test suite runs on Node 24 and 26).

## Entry points

| Import path         | Contents                                                                                                                   |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `@oudyo/sdk`        | Re-exports everything from `/client` and `/search`                                                                         |
| `@oudyo/sdk/client` | `OudyoClient`, `OudyoApiError`, and the API request/response types                                                         |
| `@oudyo/sdk/search` | `OudyoSearchClient`, `NodeFsPersistence`, the `PersistenceAdapter` interface, search result types, and the logging helpers |

## Quick Start

### API client

```typescript
import { OudyoClient } from "@oudyo/sdk/client";

const client = new OudyoClient({
  apiKey: "your-api-key",
  baseUrl: "https://api.oudyo.com/v1",
});

// List the embedding models available to your account
const models = await client.getEmbeddingModels();

// Index an audio file (billed by indexed minute)
const audioFile = new Blob([audioData]);
const job = await client.indexAudio(audioFile, models);

// Poll until the job finishes
const result = await client.waitForJob(job.id);

// Create a search embedding from text or audio
const query = await client.searchByText("funky bassline with drums", {
  mode: "search_by_description",
  version: "0.0.1",
});
console.log(query.embedding.vector);
```

`OudyoClient` provides:

- `getEmbeddingModels()` — list available `{ mode, version }` embedding models.
- `getUsageLimit()` — return the current usage limit and reset date.
- `indexAudio(audioFile, embeddingModels)` — submit an audio file for chunk-wise embedding
  indexing; returns a compute job.
- `getJobResult(jobId)` — fetch the status and chunk embeddings for a job.
- `waitForJob(jobId, options?)` — poll a job until it succeeds, fails, or times out.
- `searchByAudio(audioFile, embeddingModel)` — derive a search embedding from an audio query.
- `searchByText(text, embeddingModel)` — derive a search embedding from a text query.
- `recordSelection(searchId, selectedFile)` — optionally report a selected result to improve the
  models. Errors are silenced because this is a side effect.

For `search_by_lyrics` embeddings, `searchByText`, `searchByAudio`, and each indexed chunk include
a `tokens` object (`graphemes`, `phonemes`, `phonemeNGrams`) alongside the vector; it is `null` for
other modes.

### Local search client

`OudyoSearchClient` builds and queries a local index of the chunk embeddings returned by the API.
It combines a vector index with a token index for lyrics search and fuses the results.

```typescript
import { OudyoClient, type EmbeddingModel } from "@oudyo/sdk/client";
import { OudyoSearchClient, NodeFsPersistence } from "@oudyo/sdk/search";

const apiClient = new OudyoClient({
  apiKey: "your-api-key",
  baseUrl: "https://api.oudyo.com/v1",
});

const models: EmbeddingModel[] = [
  { mode: "search_by_description", version: "0.0.1" },
  { mode: "search_by_lyrics", version: "0.0.1" },
];

const searchClient = new OudyoSearchClient(apiClient);

// Allocate local indexes for the models you intend to use
searchClient.initialize(models);

// Submit to the API, wait for the job, and store the chunk embeddings locally.
// Files already indexed for a model are skipped, so re-running is safe.
await searchClient.indexFile(audioBlob, "songs/example.mp3", models);

console.log(searchClient.listFiles(models[0]));
console.log(searchClient.countChunks(models[0]));

// Search by text (or by `Blob` for `search_by_example`)
const result = await searchClient.search(models[0], "funky bassline with drums", {
  numCandidates: 25,
});

for (const candidate of result.candidates) {
  console.log(candidate.filePath, candidate.hits);
}

// Persist the index and restore it in another process
const persistence = new NodeFsPersistence("./my-index");
await searchClient.save(persistence);

const restored = new OudyoSearchClient(apiClient);
await restored.load(persistence);
```

`NodeFsPersistence` stores the index on disk using Node's `fs` module. For other environments
(browsers, databases, object storage, platform filesystem APIs), implement the `PersistenceAdapter`
interface.

Other exports from `@oudyo/sdk/search`:

- Types: `Hit`, `Candidate`, `SearchResult`, `SearchOptions`, `PersistenceAdapter`, `Logger`.
- `setLogger` / `resetLogger` — configure or restore the SDK logger.

The helpers in `@oudyo/sdk` re-export both modules, so you can also write:

```typescript
import { OudyoClient, OudyoSearchClient, NodeFsPersistence } from "@oudyo/sdk";
```

## Guides

- [Getting started](guides/landing.md)
- [Authentication](guides/getting-started-authentication.md)
- [Using the client](guides/getting-started-using-the-client.md)
- [Embedding patterns](guides/getting-started-embedding-patterns.md)
- [Using search](guides/getting-started-using-search.md)
- [Telemetry](guides/telemetry.md)

API reference documentation can be generated with `pnpm run typedoc`.

## Development

```bash
pnpm install          # Install dependencies
pnpm run test         # Run tests in watch mode (pnpm run test:ci for CI)
pnpm run typecheck    # Type-check with tsc
pnpm run check        # Check formatting and linting
pnpm run build        # Build with tsdown
```

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) first. The tests run
offline, so you don't need an API key to contribute.

## License

[MIT](LICENSE)
