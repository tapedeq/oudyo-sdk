import { describe, it, expect, vi, beforeEach, afterEach, Mocked } from "vitest";

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EmbeddingMode, EmbeddingModel, EmbeddingsWithModel, OudyoClient } from "../../src/client";

import { chunkEmbeddingFactory, embeddingResponseFactory, embeddingsWithModelFactory, searchResponseFactory } from "./OudyoSearchClient.factories";
import { OudyoSearchClient } from "../../src";


describe("OudyoSearchClient", () => {
  let dir: string;
  let mockClient: Mocked<OudyoClient>;
  let models: EmbeddingModel[];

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

    models = [
      { mode: 'search_by_example', version: '1' },
      { mode: 'search_by_description', version: '1' },
      { mode: 'search_by_lyrics', version: '1' },
    ];

    embeddingResponseFactory.rewindSequence();
    embeddingsWithModelFactory.rewindSequence();
    chunkEmbeddingFactory.rewindSequence();
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  })

  const indexSome = async (client: OudyoSearchClient, mode: EmbeddingMode, count: number) => {
    const embeddingResponses = embeddingResponseFactory.buildList(count, {}, {transient: { mode }});

    let idx = 1;
    let indexAudio = mockClient.indexAudio;
    let waitForJob = mockClient.waitForJob;
    for (const resp of embeddingResponses) {
      indexAudio = indexAudio.mockResolvedValueOnce({id: `job-${idx}`, status: "processing"});
      waitForJob = waitForJob.mockResolvedValueOnce(resp);
      idx += 1;
    }

    for (let i=1; i<=count; i++) {
      await client.indexFile(new Blob([`audio${i}`]), `song-${i}.wav`, [{mode: mode, version: "1"}]);
    }
  }

  describe("search by description", () => {
    const descModel: EmbeddingModel = {mode: "search_by_description", version: "1"}

    it("returns the best match for a text query", async () => {
      // Arrange 
      const client = new OudyoSearchClient(mockClient);
      client.initialize([descModel]);
      await indexSome(client, "search_by_description", 2);
      const searchResponse = searchResponseFactory.build({}, {transient: {mode: "search_by_description", idx: 3}});
      mockClient.searchByText.mockResolvedValue(searchResponse);

      // Act
      const result = await client.search(descModel, "some text");

      // Assert
      expect(result.candidates[0].filePath).toBe("song-1.wav");
      expect(result.candidates[0].hits[0].offsetMs).toEqual(15000)
    });

    it("rejects a blob query", async () => {
      const client = new OudyoSearchClient(mockClient);
      client.initialize([descModel]);

      expect(client.search(descModel, new Blob(["audio"]))).rejects.toThrow();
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

      const searchResponse = searchResponseFactory.build({}, {transient: {mode: "search_by_description", idx: 3}});
      mockClient.searchByText.mockResolvedValue(searchResponse);

      // Act
      const NUM_CANDIDATES = 5;
      const result = await client.search(descModel, "some text", {numCandidates: NUM_CANDIDATES});

      // Assert
      const allMatches = result.candidates
        .map(
          (c) => c.hits.length
        )
        .reduce((a, b) => a+b)
      expect(allMatches).toEqual(NUM_CANDIDATES);
    });

    it("returns no more matches than were actually indexed", async () => {
      // Arrange
      const client = new OudyoSearchClient(mockClient);
      client.initialize([descModel]);
      await indexSome(client, "search_by_description", 2);

      const searchResponse = searchResponseFactory.build({}, {transient: {mode: "search_by_description", idx: 3}});
      mockClient.searchByText.mockResolvedValue(searchResponse);

      // Act
      const NUM_CANDIDATES = 50;
      const result = await client.search(descModel, "some text", {numCandidates: NUM_CANDIDATES});

      // Assert
      const allMatches = result.candidates
        .map(
          (c) => c.hits.length
        )
        .reduce((a, b) => a+b)
      expect(allMatches).toEqual(client.countChunks(descModel));
    });
  })

  describe("search by example", () => {
    const exModel: EmbeddingModel = {mode: "search_by_example", version: "1"};

    it("returns the best match for a blob query", async () => {
      // Arrange 
      const client = new OudyoSearchClient(mockClient);
      client.initialize([exModel]);
      await indexSome(client, "search_by_example", 2);
      const searchResponse = searchResponseFactory.build({}, {transient: {mode: "search_by_example", idx: 3}});
      mockClient.searchByAudio.mockResolvedValue(searchResponse);

      // Act
      const result = await client.search(exModel, new Blob(["audio"]));

      // Assert
      expect(result.candidates[0].filePath).toBe("song-1.wav");
      expect(result.candidates[0].hits[0].offsetMs).toEqual(15000)
    });

    it("rejects a text query", () => {
      const client = new OudyoSearchClient(mockClient);
      client.initialize([exModel]);

      expect(client.search(exModel, "some text")).rejects.toThrow();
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

      const searchResponse = searchResponseFactory.build({}, {transient: {mode: exModel.mode, idx: 3}});
      mockClient.searchByAudio.mockResolvedValue(searchResponse);

      // Act
      const NUM_CANDIDATES = 5;
      const result = await client.search(exModel, new Blob(["audio"]), {numCandidates: NUM_CANDIDATES});

      // Assert
      const allMatches = result.candidates
        .map(
          (c) => c.hits.length
        )
        .reduce((a, b) => a+b)
      expect(allMatches).toEqual(NUM_CANDIDATES);
    });

    it("returns no more matches than were actually indexed", async () => {
      // Arrange
      const client = new OudyoSearchClient(mockClient);
      client.initialize([exModel]);
      await indexSome(client, exModel.mode, 2);

      const searchResponse = searchResponseFactory.build({}, {transient: {mode: exModel.mode, idx: 3}});
      mockClient.searchByAudio.mockResolvedValue(searchResponse);

      // Act
      const NUM_CANDIDATES = 50;
      const result = await client.search(exModel, new Blob(["audio"]), {numCandidates: NUM_CANDIDATES});

      // Assert
      const allMatches = result.candidates
        .map(
          (c) => c.hits.length
        )
        .reduce((a, b) => a+b)
      expect(allMatches).toEqual(client.countChunks(exModel));
    });
  })

  describe("search by lyrics", () => {
    it("returns the best match for a text query", () => {});
    it("rejects a blob query", () => {});
    it("indexes only chunks that actually have tokens", () => {});
    it("returns no more matches than were requested", () => {});
    it("returns no more matches than were actually indexed", () => {});
  })
  describe("serialization", () => {
    it("gives the same search results before and after a save-load cycle", () => {});
  });
  describe("indexing", () => {
    it("won't index the same file twice", () => {});
  })
});
