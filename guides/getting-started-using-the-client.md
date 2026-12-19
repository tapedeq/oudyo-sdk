---
title: Using the client
---

We already saw how we can [create an authenticated client for the Oudyo API](./getting-started-authentication.md). We'll now look at how to use it.

We will first look at an example for using the `search_by_description` embeddings.

```ts
import { OudyoClient } from "@oudyo/sdk";

const client = new OudyoClient({
  baseUrl: "https://api.oudyo.com/v1",
  apiKey: "your-api-key-goes-here",
});

const response = await client.searchByText("drum break", {
  mode: "search_by_description",
  version: "0.0.1",
});
```

This response has a few properties worth noting:

1. `response.embedding.vector` contains the actual embedding vector as an array of floats.
2. `response.embedding.model` writes back the same `{mode, version}` object that was passed in during the original call. Note that only embeddings from the same `{mode, version}` combination are meaningfully comparable.
3. `response.id` is a unique identifier for this particular search request. If you are just interested in getting a working client, you can ignore this. However, if you want to help the Oudyo models improve form your or your users selections, we ask you to send back a selected file after a user has performed a search via `client.recordSelection(response.id, selectedFile)`. See our [telemetry](./telemetry.md) page for detail.

## Lyrics embeddings

Embedding vectors are somewhat the state of the art for representing the _meaning_ of a recording&mdash;with meaning capturing properties such as instrumentation, sonic profile, amount of compression, room sound, chord progression, ... When searching for lyrics, we may not be interested in this meaning: After all "You should be dancing." may be a similar _meaning_ as "You should move along to the music." but it's _very different lyrics_. The metric structure, the rhyming patterns, the implied melodies&mdash;all that differs considerably. The Oudyo API therefore provides two different representations when working with lyrics:

```ts
const response = await client.searchByText("you should be dancing", {
  mode: "search_by_lyrics",
  version: "0.0.1",
});
```

1. `response.embedding.vector` is an embedding of the meaning of the lyrics. For this example, it should be quite similar to the corresponding vector for "you should move along to the music".
2. `response.embedding.tokenChunk` contains a representation of the exact words that were sung. So these representations would be similar between "You should be dancing" and "You should be glancing" but not so similar to "You should move along to the music".

## Indexing

In many cases, we want to use the embeddings to quickly search for musical content in large collections of audio files. This typically means that we want to collect embeddings from a large collection of actual audio and later search for audio files that have embeddings that are similar to the embedding of our query (text or audio). For this, we need "index-embeddings": Embeddings that allow constructing a precise table of contents structure for a collection of audio files.

> **IMPORTANT:** The Oudyo API charges for index-embeddings. Blindly indexing large numbers of files may easily push you beyond your monthly indexing limits.

Indexing an audio file can take a while. That's why the typical indexing flow has two parts.

```ts
const {id, status} = await client.indexAudio(
  audioFile,  // blob
  [
    {mode: "search_by_description", version: "0.0.1"},
    {mode: "search_by_example", version: "0.0.1"}
    {mode: "search_by_lyrics", version: "0.0.1"}
  ]
);
```

Note how this call uses multiple `{mode, version}` objects. This way, it's possible to prepare indexed files for a range of different search modes in parallel.

Initially, the `status` is likely "pending" or similar. However, if you check back a little later (typically indexing takes about 70% of the duration of the audio file), you will see that the status changes and eventually is either "error" or "success":

```ts
const response = await client.getJobResult(id);
if (response.status == "success") {
  const { totalMinutes, chunkDuration, embeddings } = response;
}
```

Now embeddings is an array of objects that each contain the embeddings for one mode/version combination.
When calling `indexAudio` the audio is split into overlapping chunks and the response contains data for each chunk separately.

The precise structure of the involved data structures is given in the [API reference](TBD).

<button><a href="./landing.md">Previous</a></button>
<button><a href="./getting-started-using-search.md">Next</a></button>
