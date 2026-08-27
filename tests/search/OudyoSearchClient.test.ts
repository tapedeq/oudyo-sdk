import { describe, it, expect, vi, beforeEach, afterEach, Mocked } from "vitest";

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EmbeddingModel, EmbeddingsWithModel, OudyoClient } from "../../src/client";

import { embeddingResponseFactory } from "./OudyoSearchClient.factories";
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
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  })

  describe("search by description", () => {
    it("returns the best match for a text query", () => {});
    it("rejects a blob query", () => {});

    it("indexes all chunks", async () => {
      // Arrange
      const descModel: EmbeddingModel = {mode: "search_by_description", version: "1"}
      const client = new OudyoSearchClient(mockClient);
      client.initialize([descModel])
      const embeddingResponses = embeddingResponseFactory.buildList(2, {}, {
        transient: { mode: "search_by_description" }
      })
      mockClient.indexAudio
        .mockResolvedValueOnce({id: "job-1", status: "processing"})
        .mockResolvedValueOnce({id: "job-2", status: "processing"});
      mockClient.waitForJob
        .mockResolvedValue(embeddingResponses[0])
        .mockResolvedValue(embeddingResponses[1])

      // Act
      const onComplete = vi.fn();
      await client.indexFile(new Blob(["audio1"]), "song1.wav", [descModel], onComplete)
      await client.indexFile(new Blob(["audio2"]), "song2.wav", [descModel], onComplete)

      expect(client.countChunks(descModel)).toEqual(10);
    });

    it("returns no more matches than were requested", () => {});
    it("returns no more matches than were actually indexed", () => {});
  })
  describe("search by example", () => {
    let chunks: EmbeddingsWithModel[];
    it("returns the best match for a blob query", () => {});
    it("rejects a text query", () => {});
    it("indexes all chunks", () => {});
    it("returns no more matches than were requested", () => {});
    it("returns no more matches than were actually indexed", () => {});
  })
  describe("search by lyrics", () => {
    let chunks: EmbeddingsWithModel[];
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
