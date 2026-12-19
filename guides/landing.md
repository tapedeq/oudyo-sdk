---
title: Getting started
children:
  - ./getting-started-authentication.md
  - ./getting-started-using-the-client.md
  - ./getting-started-using-search.md
  - ./getting-started-embedding-patterns.md
---

Using the Oudyo SDK, you can build your own applications on top of Oudyo's music embeddings API.
The SDK provides two submodules:

- `@oudyo/sdk/client` provides a client to interact with the Oudyo API and receive embeddings and phoneme tokens for music and lyrics.
- `@oudyo/sdk/search` provides functionality for constructing a search system on top of the embedding client. These are ultimately convenience functions to index and retrieve audio in your own app.

You can install the SDK using a number of tools
<details><summary>npm</summary>
<code>
npm install @oudyo/sdk
</code>
</details>
<details><summary>pnpm</summary>
<code>
pnpm add @oudyo/sdk
</code>
</details>
<details><summary>yarn</summary>
<code>
yarn add @oudyo/sdk
</code>
</details>
<details><summary>bun</summary>
<code>
bun add @oudyo/sdk
</code>
</details>
