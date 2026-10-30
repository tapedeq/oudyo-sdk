import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Mocked } from "vitest";

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { EmbeddingMode, EmbeddingModel, OudyoClient } from "../../src/client";

import {
  chunkEmbeddingFactory,
  embeddingResponseFactory,
  embeddingsWithModelFactory,
  searchResponseFactory,
} from "./factories";
import { NodeFsPersistence, OudyoSearchClient } from "../../src";

describe("OudyoSearchClient", () => {
  let dir: string;
  let mockClient: Mocked<OudyoClient>;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "oudyo-sdk-"));

    // Mock OudyoClient
    mockClient = {
      indexAudio: vi.fn(),
      waitForJob: vi.fn(),
      getJobResult: vi.fn(),
      searchByAudio: vi.fn(),
      searchByText: vi.fn(),
      getEmbeddingModels: vi.fn(),
      recordSelection: vi.fn(),
    } as unknown as Mocked<OudyoClient>;

    embeddingResponseFactory.rewindSequence();
    embeddingsWithModelFactory.rewindSequence();
    chunkEmbeddingFactory.rewindSequence();
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const indexSome = async (
    client: OudyoSearchClient,
    mode: EmbeddingMode,
    count: number,
    maskTokens?: number[][],
  ) => {
    const embeddingResponses = embeddingResponseFactory.buildList(
      count,
      {},
      { transient: { mode, hasTokens: mode === "search_by_lyrics" } },
    );

    if (maskTokens) {
      for (let i = 0; i < maskTokens.length; i++) {
        for (let k of maskTokens[i]) {
          embeddingResponses[i].embeddings[0].chunks[k].tokens = null;
        }
      }
    }

    let idx = 1;
    let indexAudio = mockClient.indexAudio;
    let waitForJob = mockClient.waitForJob;
    for (const resp of embeddingResponses) {
      indexAudio = indexAudio.mockResolvedValueOnce({ id: `job-${idx}`, status: "processing" });
      waitForJob = waitForJob.mockResolvedValueOnce(resp);
      idx += 1;
    }

    for (let i = 1; i <= count; i++) {
      await client.indexFile(new Blob([`audio${i}`]), `song-${i}.wav`, [
        { mode: mode, version: "1" },
      ]);
    }
  };

  describe("search by description", () => {
    const descModel: EmbeddingModel = { mode: "search_by_description", version: "1" };

    it("returns the best match for a text query", async () => {
      // Arrange
      const client = new OudyoSearchClient(mockClient);
      client.initialize([descModel]);
      await indexSome(client, "search_by_description", 2);
      const searchResponse = searchResponseFactory.build(
        {},
        { transient: { mode: "search_by_description", idx: 3 } },
      );
      mockClient.searchByText.mockResolvedValue(searchResponse);

      // Act
      const result = await client.search(descModel, "some text");

      // Assert
      expect(result.candidates[0].filePath).toBe("song-1.wav");
      expect(result.candidates[0].hits[0].offsetMs).toEqual(15000);
    });

    it("rejects a blob query", async () => {
      const client = new OudyoSearchClient(mockClient);
      client.initialize([descModel]);

      await expect(client.search(descModel, new Blob(["audio"]))).rejects.toThrow();
    });

    it("indexes all chunks", async () => {
      // Arrange
      const client = new OudyoSearchClient(mockClient);
      client.initialize([descModel]);

      // Act
      await indexSome(client, descModel.mode, 2);

      // Assert
      expect(client.countChunks(descModel)).toEqual(10);
    });

    it("returns no more matches than were requested", async () => {
      // Arrange
      const client = new OudyoSearchClient(mockClient);
      client.initialize([descModel]);
      await indexSome(client, "search_by_description", 2);

      const searchResponse = searchResponseFactory.build(
        {},
        { transient: { mode: "search_by_description", idx: 3 } },
      );
      mockClient.searchByText.mockResolvedValue(searchResponse);

      // Act
      const NUM_CANDIDATES = 5;
      const result = await client.search(descModel, "some text", { numCandidates: NUM_CANDIDATES });

      // Assert
      const allMatches = result.candidates.map((c) => c.hits.length).reduce((a, b) => a + b);
      expect(allMatches).toEqual(NUM_CANDIDATES);
    });

    it("returns no more matches than were actually indexed", async () => {
      // Arrange
      const client = new OudyoSearchClient(mockClient);
      client.initialize([descModel]);
      await indexSome(client, "search_by_description", 2);

      const searchResponse = searchResponseFactory.build(
        {},
        { transient: { mode: "search_by_description", idx: 3 } },
      );
      mockClient.searchByText.mockResolvedValue(searchResponse);

      // Act
      const NUM_CANDIDATES = 50;
      const result = await client.search(descModel, "some text", { numCandidates: NUM_CANDIDATES });

      // Assert
      const allMatches = result.candidates.map((c) => c.hits.length).reduce((a, b) => a + b);
      expect(allMatches).toEqual(client.countChunks(descModel));
    });
  });

  describe("search by example", () => {
    const exModel: EmbeddingModel = { mode: "search_by_example", version: "1" };

    it("returns the best match for a blob query", async () => {
      // Arrange
      const client = new OudyoSearchClient(mockClient);
      client.initialize([exModel]);
      await indexSome(client, "search_by_example", 2);
      const searchResponse = searchResponseFactory.build(
        {},
        { transient: { mode: "search_by_example", idx: 3 } },
      );
      mockClient.searchByAudio.mockResolvedValue(searchResponse);

      // Act
      const result = await client.search(exModel, new Blob(["audio"]));

      // Assert
      expect(result.candidates[0].filePath).toBe("song-1.wav");
      expect(result.candidates[0].hits[0].offsetMs).toEqual(15000);
    });

    it("rejects a text query", async () => {
      const client = new OudyoSearchClient(mockClient);
      client.initialize([exModel]);

      await expect(client.search(exModel, "some text")).rejects.toThrow();
    });

    it("indexes all chunks", async () => {
      // Arrange
      const client = new OudyoSearchClient(mockClient);
      client.initialize([exModel]);

      // Act
      await indexSome(client, exModel.mode, 2);

      // Assert
      expect(client.countChunks(exModel)).toEqual(10);
    });

    it("returns no more matches than were requested", async () => {
      // Arrange
      const client = new OudyoSearchClient(mockClient);
      client.initialize([exModel]);
      await indexSome(client, exModel.mode, 2);

      const searchResponse = searchResponseFactory.build(
        {},
        { transient: { mode: exModel.mode, idx: 3 } },
      );
      mockClient.searchByAudio.mockResolvedValue(searchResponse);

      // Act
      const NUM_CANDIDATES = 5;
      const result = await client.search(exModel, new Blob(["audio"]), {
        numCandidates: NUM_CANDIDATES,
      });

      // Assert
      const allMatches = result.candidates.map((c) => c.hits.length).reduce((a, b) => a + b);
      expect(allMatches).toEqual(NUM_CANDIDATES);
    });

    it("returns no more matches than were actually indexed", async () => {
      // Arrange
      const client = new OudyoSearchClient(mockClient);
      client.initialize([exModel]);
      await indexSome(client, exModel.mode, 2);

      const searchResponse = searchResponseFactory.build(
        {},
        { transient: { mode: exModel.mode, idx: 3 } },
      );
      mockClient.searchByAudio.mockResolvedValue(searchResponse);

      // Act
      const NUM_CANDIDATES = 50;
      const result = await client.search(exModel, new Blob(["audio"]), {
        numCandidates: NUM_CANDIDATES,
      });

      // Assert
      const allMatches = result.candidates.map((c) => c.hits.length).reduce((a, b) => a + b);
      expect(allMatches).toEqual(client.countChunks(exModel));
    });
  });

  describe("search by lyrics", () => {
    const lyrModel: EmbeddingModel = { mode: "search_by_lyrics", version: "1" };

    it("returns the best match for a text query", async () => {
      // Arrange
      const client = new OudyoSearchClient(mockClient);
      client.initialize([lyrModel]);
      await indexSome(client, lyrModel.mode, 2);

      const searchResponse = searchResponseFactory.build(
        {},
        { transient: { mode: "search_by_lyrics", idx: 3 } },
      );
      mockClient.searchByText.mockResolvedValue(searchResponse);

      // Act
      const result = await client.search(lyrModel, "some text");

      // Assert
      expect(result.candidates[0].filePath).toBe("song-1.wav");
      expect(result.candidates[0].hits[0].offsetMs).toEqual(15000);
    });

    it("rejects a blob query", async () => {
      const client = new OudyoSearchClient(mockClient);
      client.initialize([lyrModel]);

      await expect(client.search(lyrModel, new Blob(["audio"]))).rejects.toThrow();
    });

    it("indexes only chunks that actually have tokens", async () => {
      // Arrange
      const client = new OudyoSearchClient(mockClient);
      client.initialize([lyrModel]);
      await indexSome(client, lyrModel.mode, 2, [[1], [0]]);

      expect(client.countChunks(lyrModel)).toEqual(8);
    });

    it("returns no more matches than were requested", async () => {
      // Arrange
      const client = new OudyoSearchClient(mockClient);
      client.initialize([lyrModel]);
      await indexSome(client, lyrModel.mode, 2);

      const searchResponse = searchResponseFactory.build(
        {},
        { transient: { mode: lyrModel.mode, idx: 3 } },
      );
      mockClient.searchByText.mockResolvedValue(searchResponse);

      // Act
      const NUM_CANDIDATES = 5;
      const result = await client.search(lyrModel, "Walking on sunshine", {
        numCandidates: NUM_CANDIDATES,
      });

      // Assert
      const allMatches = result.candidates.map((c) => c.hits.length).reduce((a, b) => a + b);
      expect(allMatches).toEqual(NUM_CANDIDATES);
    });

    it("returns no more matches than were actually indexed", async () => {
      // Arrange
      const client = new OudyoSearchClient(mockClient);
      client.initialize([lyrModel]);
      await indexSome(client, lyrModel.mode, 2, [[1], [0]]);

      const searchResponse = searchResponseFactory.build(
        {},
        { transient: { mode: "search_by_description", idx: 3 } },
      );
      mockClient.searchByText.mockResolvedValue(searchResponse);

      // Act
      const NUM_CANDIDATES = 50;
      const result = await client.search(lyrModel, "some text", { numCandidates: NUM_CANDIDATES });

      // Assert
      const allMatches = result.candidates.map((c) => c.hits.length).reduce((a, b) => a + b);
      expect(allMatches).toEqual(client.countChunks(lyrModel));
    });
  });

  describe("serialization", () => {
    const descModel: EmbeddingModel = { mode: "search_by_description", version: "1" };
    it("gives the same search results before and after a save-load cycle", async () => {
      // Arrange
      const client = new OudyoSearchClient(mockClient);
      client.initialize([descModel]);
      await indexSome(client, "search_by_description", 2);
      const searchResponse = searchResponseFactory.build(
        {},
        { transient: { mode: "search_by_description", idx: 3 } },
      );
      mockClient.searchByText.mockResolvedValue(searchResponse);

      // First search
      const result = await client.search(descModel, "some text");
      expect(result.candidates[0].filePath).toBe("song-1.wav");
      expect(result.candidates[0].hits[0].offsetMs).toEqual(15000);

      // Act
      const persistenceAdapter = new NodeFsPersistence(dir);
      await client.save(persistenceAdapter);

      const newClient = new OudyoSearchClient(mockClient);
      newClient.initialize([descModel]);

      mockClient.waitForJob.mockReset(); // Make sure there is no new api call
      await newClient.load(persistenceAdapter);

      // Assert
      const newResult = await newClient.search(descModel, "some text");
      expect(newResult.candidates[0].filePath).toBe("song-1.wav");
      expect(newResult.candidates[0].hits[0].offsetMs).toEqual(15000);
    });
  });

  describe("indexing", () => {
    it("won't index the same file twice", async () => {
      const model: EmbeddingModel = { mode: "search_by_description", version: "1" };
      // Arrange
      const client = new OudyoSearchClient(mockClient);
      client.initialize([model]);
      await indexSome(client, model.mode, 2);

      const numChunks = client.countChunks(model);

      // Make indexing API calls fail
      mockClient.waitForJob.mockReset();
      mockClient.indexAudio.mockReset();

      // This should not hit the API nor index the file again
      await client.indexFile(new Blob(["audio1"]), "song-1.wav", [
        { mode: model.mode, version: "1" },
      ]);

      expect(client.countChunks(model)).toBe(numChunks);
    });

    it("waits up to 5 minutes for a job by default, independent of client config", async () => {
      const model: EmbeddingModel = { mode: "search_by_description", version: "1" };
      const client = new OudyoSearchClient(mockClient);
      client.initialize([model]);

      mockClient.indexAudio.mockResolvedValueOnce({ id: "job-1", status: "processing" });
      mockClient.waitForJob.mockResolvedValueOnce(
        embeddingResponseFactory.build({}, { transient: { mode: model.mode, hasTokens: false } }),
      );

      await client.indexFile(new Blob(["audio1"]), "song-1.wav", [model]);

      expect(mockClient.waitForJob).toHaveBeenCalledWith(
        "job-1",
        expect.objectContaining({ timeoutMs: 300_000 }),
      );
    });

    it("lets callers override the job polling options", async () => {
      const model: EmbeddingModel = { mode: "search_by_description", version: "1" };
      const client = new OudyoSearchClient(mockClient);
      client.initialize([model]);

      mockClient.indexAudio.mockResolvedValueOnce({ id: "job-1", status: "processing" });
      mockClient.waitForJob.mockResolvedValueOnce(
        embeddingResponseFactory.build({}, { transient: { mode: model.mode, hasTokens: false } }),
      );

      await client.indexFile(new Blob(["audio1"]), "song-1.wav", [model], undefined, {
        timeoutMs: 1000,
        intervalMs: 500,
        maxIntervalMs: 2000,
      });

      expect(mockClient.waitForJob).toHaveBeenCalledWith(
        "job-1",
        expect.objectContaining({ timeoutMs: 1000, intervalMs: 500, maxIntervalMs: 2000 }),
      );
    });
  });
});
