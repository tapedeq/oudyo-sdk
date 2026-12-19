---
title: Telemetry
---

Oudyo is designed to keep your data&mdash;and your users' data&mdash;with you as much as possible. Audio files and search queries are processed to produce embeddings and are not retained for any purpose beyond serving that request (see [Embedding Patterns](./getting-started-embedding-patterns.md) for details on what is and isn't cached). The one exception is the selection telemetry described on this page, and that data is used exclusively to improve the quality of Oudyo's search results.

## What gets recorded

After a user performs a search and picks a result, you can let Oudyo know which file was selected by calling `client.recordSelection`:

```ts
await client.recordSelection(response.id, selectedFile);
```

This call does not upload the selected file itself. Instead, the client hashes it locally and sends only that hash together with the `id` of the original search response:

```ts
const selectedFileHash = await hashBlob(selectedFile); // SHA-256, computed on your side
```

This is enough for Oudyo to learn which of the candidates returned for a given search was the one a user actually wanted, without ever seeing the file's contents, its name, or its path.

Calling `recordSelection` is entirely optional. If you never call it, no selection data is sent, and search and indexing work exactly the same way.

## Opting out

If you are building an application that other people will use, make sure those users can opt out of this telemetry at any time. In practice, this means gating the call behind a setting of your own rather than calling it unconditionally:

```ts
if (userHasOptedIntoTelemetry) {
  await client.recordSelection(response.id, selectedFile);
}
```

Because `recordSelection` is a single, explicit call rather than something that happens automatically in the background, this is usually just a matter of checking a flag before you make it.
