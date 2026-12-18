---
title: Authentication
---

For many parts of the SDK, you will need to be authenticated with your Oudyo account.
Authentication is _always_ via an API key.
You can get an API key from the [Oudyo Account Page](https://app.oudyo.com/).

> **NOTE:** The Oudyo API is currently in _closed_ beta testing mode. Sign up for the [Oudyo Waitlist](https://www.oudyo.com/) if you want to get early access to the API.

Once you have an API key, you can create a client like this:

```ts
import { OudyoClient } from "@oudyo/sdk";

const client = new OudyoClient({
  baseUrl: "https://api.oudyo.com/v1",
  apiKey: "your-api-key-goes-here",
});
```

Indexing audio using the Oudyo API counts against your API usage limits.
You can check your remaining usage limits on the [Oudyo Account Page](https://app.oudyo.com) or directly via the SDK:

```ts
const { current, limit, nextReset } = await client.getUsageLimit();
```

<button><a href="./landing.md">Previous</a></button>
<button><a href="./getting-started-using-the-client.md">Next</a></button>
