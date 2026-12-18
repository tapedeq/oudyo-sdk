---
title: Using search
---

In principle, the client methods discussed in the [previous section](./getting-started-using-the-client.md) all that's needed to build your own search client for the Oudyo API. However, there is some infrastructure that most clients would need to re-build. That's why we assembled a higher level set of convenience functions for building audio based search clients in the `@oudyo/sdk/search` module. Use this module, if you

- Have large amounts of audio that you want to search through&mdash;the search module contains optimized data structures for searching large numbers of embedding vectors and token results.
- Need to store the index embeddings of your audio between different program invocations.

## Creating a search client

```ts
import { OudyoClient } from "@oudyo/sdk";
import { OudyoSearchClient } from "@oudyo/sdk/search";

const apiClient = new OudyoClient({
  baseUrl: "https://api.oudyo.com/v1",
  apiKey: "your-api-key-goes-here",
});
const searchClient = new OudyoSearchClient(apiClient);
```

## Indexing an audio file

Before indexing or searching, tell the search client which `{mode, version}` combinations you intend to use. This allocates the internal data structures (a vector index and, for `search_by_lyrics`, a token index) for each model.

```ts
searchClient.initialize([
  { mode: "search_by_description", version: "0.0.1" },
  { mode: "search_by_lyrics", version: "0.0.1" },
]);
```

Once initialized, you can index an audio file by path. The search client calls `indexAudio` on your behalf, waits for the resulting job to complete, and stores the returned chunk embeddings for later retrieval.

```ts
await searchClient.indexFile(
  audioFile, // blob
  "songs/example.mp3",
  [
    { mode: "search_by_description", version: "0.0.1" },
    { mode: "search_by_lyrics", version: "0.0.1" },
  ],
);
```

Indexing the same file path again for a model it has already been indexed for is a no-op&mdash;this makes it safe to re-run indexing over a directory without paying for duplicate API calls. You can check how many files and chunks are currently indexed for a given model with `searchClient.listFiles(model)` and `searchClient.countChunks(model)`.

## Searching your indexed files

Once some files are indexed, you can search them using the same `{mode, version}` model that was used to index them. Depending on the mode, the query is either a text string or an audio `Blob`, following the same rules as `searchByText` and `searchByAudio` on the underlying client (see [Using the client](./getting-started-using-the-client.md)).

```ts
const result = await searchClient.search(
  { mode: "search_by_description", version: "0.0.1" },
  "funky bassline with drums",
);
```

The result contains a list of `candidates`, one per matching file, sorted by their best matching score. Each candidate lists the individual `hits`&mdash;offset and score&mdash;within that file that matched the query:

```ts
for (const candidate of result.candidates) {
  console.log(candidate.filePath, candidate.hits);
}
```

You can limit how many hits are considered by passing `{numCandidates}` as a third argument.

## Serialization

Indexing audio is comparatively expensive, so you'll typically want to persist the resulting index between program invocations rather than rebuilding it from scratch every time. The search module ships with a `NodeFsPersistence` adapter that stores the index as files on disk using Node's `fs` module. This means it only works in environments that expose Node's filesystem APIs, which rules out browsers and similar platforms. For those, implement the `PersistenceAdapter` interface yourself against whatever storage is available&mdash;a database, object storage, or a platform-specific filesystem API (as exposed by, for example, a Tauri app).

```ts
import { NodeFsPersistence } from "@oudyo/sdk/search";

const persistenceAdapter = new NodeFsPersistence("./my-index");
await searchClient.save(persistenceAdapter);
```

To restore a previously saved index, create a new search client, `initialize` it with the same models, and call `load`:

```ts
const restoredClient = new OudyoSearchClient(apiClient);
restoredClient.initialize([
  { mode: "search_by_description", version: "0.0.1" },
  { mode: "search_by_lyrics", version: "0.0.1" },
]);
await restoredClient.load(persistenceAdapter);
```

<button><a href="./getting-started-using-the-client.md">Previous</a></button>
<button><a href="./getting-started-embedding-patterns.md">Next</a></button>
