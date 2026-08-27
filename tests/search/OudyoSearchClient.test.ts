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
      const embeddingResponse = embeddingResponseFactory.build({}, {
        transient: { mode: "search_by_description" }
      })
      mockClient.indexAudio.mockResolvedValue({id: "job-1", status: "processing"});
      mockClient.waitForJob.mockResolvedValue(embeddingResponse);

      // Act
      const onComplete = vi.fn();
      await client.indexFile(new Blob(["audio"]), "song.wav", [descModel], onComplete)

      expect(client.countChunks(descModel)).toEqual(5);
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
