---
title: Embedding Patterns
---

This page walks you through some typical usage patterns for the Oudyo API. For an illustration of how to retrieve them from the `OudyoClient, see the respective [client guide](./getting-started-using-the-client.md). For an illustration of a full search application take a look at [Using search](./getting-started-using-search.md).

The client essentially provides three conceptually different representations:

- `indexAudio` converts an audio file into a series of _chunk_ embeddings. Each chunk corresponds to a small part of a potentially large audio file. In a search pipeline, your audio collection would be represented by such chunk embeddings that refer to a short part of an audio file.
- `searchByAudio` converts a short audio file (think single chunk) into its corresponding embedding. By searching for a chunk that is similar to this embedding, you can find a part of a file that is musically similar to the input audio.
- `searchByText` takes some text (a short description or a lyrics fragment) and converts it into an embedding. By searching for a chunk that is similar to this embedding, you can find a part of a file that fits with the text.

We will go into a little more detail about these three main methods in the context of the [client guide](./getting-started-using-the-client.md). The Oudyo API does not store these embeddings for you (it may cache them for later, but they aren't searchable). The section about [Using search](./getting-started-using-search.md) explains how these embeddings can be combined in an application to provide music and lyrics aware search functionality.

Another aspect is that the Oudyo API provides different modes for different search intents. Specifically, these are

- `search_by_example` generates embeddings that make it easy to find similar audio fragments. This is useful if you want to find another take of the same song or the same chord progression. This mode is incompatible with `searchByText`.
- `search_by_description` generates embeddings of audio and corresponding textual descriptions. For example the chunk embedding of a recording with a funky bassline with drums would typically be similar to the `searchByText` embedding of the text "funky break". In most cases, `search_by_description` will not give meaningful results when used with `searchByAudio`.
- `search_by_lyrics:v1` is the most complex embedding. It provides both an embedding vector _and_ phoneme tokens of the actual lyrics in the recording. The embedding vector represents the _content_ of the lyrics, so this is not about how things sound. The phoneme tokens represent the sound of the syllables of the lyrics. This means that `search_by_lyrics:v1` strips any information about key, tempo or melody and really only contains the lyrical content of a recording. When used with `searchByText`, the search text is assumed to be the lyrics, when used with `indexAudio` or `searchByAudio`, the API attempts to first extract text from the audio recording.

Each search mode is available in different versions and a typical request would call the API with a full model specification of the form `{ mode, version }`. Currently, the following versions are available:

| mode                  | version |
| --------------------- | ------- |
| search_by_example     | 0.0.1   |
| search_by_description | 0.0.1   |
| search_by_lyrics      | 0.0.1   |

<button><a href="./getting-started-using-search.md">Previous</a></button>
<button><a href="./landing.md">Main Docs</a></button>
