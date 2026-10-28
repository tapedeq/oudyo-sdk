import { afterEach, expect, test, vi } from "vitest";
import { OudyoClient } from "../src";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function testClient(): OudyoClient {
  return new OudyoClient({ baseUrl: "https://api.example.com", apiKey: "test-key" });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test("exports OudyoClient", () => {
  expect(OudyoClient).toBeDefined();
});

test("searchByText maps phoneme_ngrams to tokens.phonemeNGrams when present", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      jsonResponse({
        id: "search-1",
        embedding: {
          vector: [0.1, 0.2],
          model: { mode: "search_by_lyrics", version: "1" },
          tokens: {
            graphemes: ["h", "i"],
            phonemes: ["HH", "AY"],
            phoneme_ngrams: [["HH", "AY"]],
          },
        },
      }),
    ),
  );

  const result = await testClient().searchByText("hi", { mode: "search_by_lyrics", version: "1" });

  expect(result.embedding.tokens).toEqual({
    graphemes: ["h", "i"],
    phonemes: ["HH", "AY"],
    phonemeNGrams: [["HH", "AY"]],
  });
});

test("searchByAudio maps phoneme_ngrams to tokens.phonemeNGrams when present", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      jsonResponse({
        id: "search-2",
        embedding: {
          vector: [0.3],
          model: { mode: "search_by_lyrics", version: "1" },
          tokens: {
            graphemes: ["a"],
            phonemes: ["AH"],
            phoneme_ngrams: [["AH"]],
          },
        },
      }),
    ),
  );

  const audioFile = new Blob(["audio-bytes"], { type: "audio/wav" });
  const result = await testClient().searchByAudio(audioFile, {
    mode: "search_by_lyrics",
    version: "1",
  });

  expect(result.embedding.tokens?.phonemeNGrams).toEqual([["AH"]]);
});

test("search responses expose tokens as null when omitted or null", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      jsonResponse({
        id: "search-3",
        embedding: {
          vector: [0.5],
          model: { mode: "search_by_example", version: "1" },
          tokens: null,
        },
      }),
    ),
  );

  const result = await testClient().searchByText("hi", { mode: "search_by_example", version: "1" });

  expect(result.embedding.tokens).toBeNull();
});

test("getJobResult and waitForJob expose mapped per-chunk tokens", async () => {
  const jobBody = {
    status: "success",
    totalMinutes: 3,
    chunkDuration: 10,
    embeddings: [
      {
        model: { mode: "search_by_lyrics", version: "1" },
        chunks: [
          {
            start: 0,
            vector: [0.1],
            tokens: {
              graphemes: ["h"],
              phonemes: ["HH"],
              phoneme_ngrams: [["HH"]],
            },
          },
          {
            start: 10,
            vector: [0.2],
            tokens: null,
          },
        ],
      },
    ],
  };
  // Each call must get a fresh Response, since a body can only be read once.
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(() => Promise.resolve(jsonResponse(jobBody))),
  );

  const client = testClient();

  const jobResult = await client.getJobResult("job-1");
  expect(jobResult.embeddings[0].chunks[0].tokens).toEqual({
    graphemes: ["h"],
    phonemes: ["HH"],
    phonemeNGrams: [["HH"]],
  });
  expect(jobResult.embeddings[0].chunks[1].tokens).toBeNull();

  const waited = await client.waitForJob("job-1");
  expect(waited.embeddings[0].chunks[0].tokens?.phonemeNGrams).toEqual([["HH"]]);
});
