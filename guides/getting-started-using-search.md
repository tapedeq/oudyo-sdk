---
title: Using search
---

In principle, the client methods discussed in the [previous section](./getting-started-using-the-client.md) all that's needed to build your own search client for the Oudyo API. However, there is some infrastructure that most clients would need to re-build. That's why we assembled a higher level set of convenience functions for building audio based search clients in the `oudyo-sdk/search` module. Use this module, if you
- Have large amounts of audio that you want to search through&mdash;the search module contains optimized data structures for searching large numbers of embedding vectors and token results.
- Need to store the index embeddings of your audio between different program invocations.

## Creating a search client

```ts
import { OudyoClient } from "oudyo-sdk";
import { OudyoSearchClient } from "oudyo-sdk/search";


const apiClient = new OudyoClient({
  baseUrl: "https://api.oudyo.com/v1",
  apiKey: "your-api-key-goes-here"
});
const searchClient = new OudyoSearchClient(apiClient);
```

## Indexing an audio file

## Searching your indexed files

## Serialization


<button><a href="./getting-started-using-the-client.md">Previous</a></button>
<button><a href="./getting-started-embedding-patterns.md">Next</a></button>
