import { describe, expect, test, vi, beforeEach, afterEach } from "vitest";
import { IndexStore, spaceId } from "../../src/indexing/store";
import { NodeFsPersistence } from "../../src/indexing/persistence";
import type { PersistenceAdapter } from "../../src/indexing/persistence";
import type { EmbeddingModel, EmbeddingsWithModel, TokenChunk } from "../../src/client";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

describe("IndexStore", () => {
  let mockPersistence: PersistenceAdapter;
  let fileStore: Map<string, Uint8Array>;
  let tempDir: string;

  beforeEach(async () => {
    // Create a real temp directory for tests that need actual file operations
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "oudyo-store-test-"));

    // Reset file store for each test
    fileStore = new Map();

    // Create mock persistence adapter
    mockPersistence = {
      read: vi.fn(async (path: string) => fileStore.get(path) || null),
      write: vi.fn(async (path: string, data: Uint8Array) => {
        fileStore.set(path, data);
      }),
      exists: vi.fn(async (path: string) => fileStore.has(path)),
      join: vi.fn((...segments: string[]) => segments.join("/")),
      resolve: vi.fn((path: string) => path.join(tempDir, path)),
    };
  });

  afterEach(async () => {
    // Clean up temp directory
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  describe("create", () => {
    test("initializes empty store with default manifest", async () => {
      const store = await IndexStore.create(mockPersistence);
      expect(store).toBeInstanceOf(IndexStore);
    });

    test("accepts custom config values", async () => {
      const store = await IndexStore.create(mockPersistence, {
        maxElements: 50000,
        M: 32,
        efConstruction: 400,
        efSearch: 100,
      });
      expect(store).toBeInstanceOf(IndexStore);
    });
  });

  describe("load", () => {
    test("throws when manifest is missing", async () => {
      await expect(IndexStore.load(mockPersistence)).rejects.toThrow("No manifest found");
    });

    test("reconstructs state from disk", async () => {
      const manifest = {
        version: "1" as const,
        chunkDurationSec: 10,
        spaces: [{ mode: "search_by_example" as const, version: "v1" }],
        segmentsFile: "segments.json",
        indexFiles: { search_by_example__v1: "hnsw_search_by_example__v1.json" },
        maxElements: 100000,
        M: 16,
        efConstruction: 200,
        efSearch: 50,
      };

      const segments = [
        {
          segmentId: "test-uuid",
          filePath: "/test.mp3",
          offsetSec: 0,
          durationSec: 10,
          model: { mode: "search_by_example" as const, version: "v1" },
          vectorIndex: 0,
        },
      ];

      // Simulate saved state
      fileStore.set("manifest.json", new TextEncoder().encode(JSON.stringify(manifest)));
      fileStore.set("segments.json", new TextEncoder().encode(JSON.stringify(segments)));

      const store = await IndexStore.load(mockPersistence);
      expect(store).toBeInstanceOf(IndexStore);
    });
  });

  describe("addEmbeddings", () => {
    test("sets chunkDurationSec on first call", async () => {
      const store = await IndexStore.create(mockPersistence);
      const model: EmbeddingModel = { mode: "search_by_example", version: "v1" };

      const response = {
        chunkDurationSec: 10,
        embeddings: [
          {
            model,
            chunks: [{ start: 0, vector: [1, 2, 3] }],
          },
        ] as EmbeddingsWithModel[],
      };

      await store.addEmbeddings("/test.mp3", response);

      // Check via search - if it doesn't throw, embeddings were added
      const results = store.search(model, [1, 2, 3], 1);
      expect(results).toHaveLength(1);
    });

    test("creates new hnsw index for new spaceId", async () => {
      const store = await IndexStore.create(mockPersistence);
      const model: EmbeddingModel = { mode: "search_by_lyrics", version: "v1" };

      const response = {
        chunkDurationSec: 10,
        embeddings: [
          {
            model,
            chunks: [{ start: 0, vector: [1, 2, 3] }],
          },
        ] as EmbeddingsWithModel[],
      };

      await store.addEmbeddings("/test.mp3", response);

      // Should be able to search in the new space
      expect(() => store.search(model, [1, 2, 3], 1)).not.toThrow();
    });

    test("assigns monotonic vectorIndex", async () => {
      const store = await IndexStore.create(mockPersistence);
      const model: EmbeddingModel = { mode: "search_by_example", version: "v1" };

      const response = {
        chunkDurationSec: 10,
        embeddings: [
          {
            model,
            chunks: [
              { start: 0, vector: [1, 2, 3] },
              { start: 10, vector: [4, 5, 6] },
              { start: 20, vector: [7, 8, 9] },
            ],
          },
        ] as EmbeddingsWithModel[],
      };

      await store.addEmbeddings("/test.mp3", response);

      const results = store.search(model, [1, 2, 3], 3);
      expect(results).toHaveLength(3);
      expect(results[0].segment.vectorIndex).toBe(0);
      expect(results[1].segment.vectorIndex).toBe(1);
      expect(results[2].segment.vectorIndex).toBe(2);
    });

    test("stores correct segment metadata", async () => {
      const store = await IndexStore.create(mockPersistence);
      const model: EmbeddingModel = { mode: "search_by_description", version: "v2" };

      const response = {
        chunkDurationSec: 15,
        embeddings: [
          {
            model,
            chunks: [{ start: 30, vector: [1, 2, 3] }],
          },
        ] as EmbeddingsWithModel[],
      };

      await store.addEmbeddings("/my/audio.wav", response);

      const results = store.search(model, [1, 2, 3], 1);
      expect(results[0].segment.filePath).toBe("/my/audio.wav");
      expect(results[0].segment.offsetSec).toBe(30);
      expect(results[0].segment.durationSec).toBe(15);
      expect(results[0].segment.model).toEqual(model);
      expect(results[0].segment.segmentId).toMatch(/^[0-9a-f-]{36}$/); // UUID format
    });

    test("multiple model versions create separate indexes", async () => {
      const store = await IndexStore.create(mockPersistence);
      const modelV1: EmbeddingModel = { mode: "search_by_example", version: "v1" };
      const modelV2: EmbeddingModel = { mode: "search_by_example", version: "v2" };

      await store.addEmbeddings("/test.mp3", {
        chunkDurationSec: 10,
        embeddings: [
          { model: modelV1, chunks: [{ start: 0, vector: [1, 2, 3] }] },
        ] as EmbeddingsWithModel[],
      });

      await store.addEmbeddings("/test.mp3", {
        chunkDurationSec: 10,
        embeddings: [
          { model: modelV2, chunks: [{ start: 0, vector: [4, 5, 6] }] },
        ] as EmbeddingsWithModel[],
      });

      // Both versions should be searchable independently
      const resultsV1 = store.search(modelV1, [1, 2, 3], 1);
      const resultsV2 = store.search(modelV2, [4, 5, 6], 1);

      expect(resultsV1).toHaveLength(1);
      expect(resultsV2).toHaveLength(1);
      expect(resultsV1[0].segment.model.version).toBe("v1");
      expect(resultsV2[0].segment.model.version).toBe("v2");
    });
  });

  describe("onSegment callback", () => {
    test("fires once per created segment with correct (segment, tokens, model)", async () => {
      const store = await IndexStore.create(mockPersistence);
      const model: EmbeddingModel = { mode: "search_by_lyrics", version: "v1" };
      const tokensA: TokenChunk = {
        graphemes: ["h", "i"],
        phonemes: ["h", "i"],
        phonemeNGrams: [],
      };
      const tokensB: TokenChunk = {
        graphemes: ["b", "y", "e"],
        phonemes: ["b", "y"],
        phonemeNGrams: [],
      };

      const response = {
        chunkDurationSec: 10,
        embeddings: [
          {
            model,
            chunks: [
              { start: 0, vector: [1, 2, 3], tokens: tokensA },
              { start: 10, vector: [4, 5, 6], tokens: tokensB },
            ],
          },
        ] as EmbeddingsWithModel[],
      };

      const onSegment = vi.fn();
      await store.addEmbeddings("/test.mp3", response, onSegment);

      expect(onSegment).toHaveBeenCalledTimes(2);

      const results = store.search(model, [1, 2, 3], 2);
      const segmentByOffset = (offset: number) =>
        results.find((r) => r.segment.offsetSec === offset)!.segment;

      expect(onSegment).toHaveBeenNthCalledWith(1, segmentByOffset(0), tokensA, model);
      expect(onSegment).toHaveBeenNthCalledWith(2, segmentByOffset(10), tokensB, model);
    });

    test("is called with tokens: null when a chunk has no tokens", async () => {
      const store = await IndexStore.create(mockPersistence);
      const model: EmbeddingModel = { mode: "search_by_example", version: "v1" };

      const response = {
        chunkDurationSec: 10,
        embeddings: [
          {
            model,
            chunks: [{ start: 0, vector: [1, 2, 3], tokens: null }],
          },
        ] as EmbeddingsWithModel[],
      };

      const onSegment = vi.fn();
      await store.addEmbeddings("/test.mp3", response, onSegment);

      expect(onSegment).toHaveBeenCalledTimes(1);
      expect(onSegment).toHaveBeenCalledWith(expect.any(Object), null, model);
    });

    test("omitting onSegment preserves prior addEmbeddings behavior exactly", async () => {
      const store = await IndexStore.create(mockPersistence);
      const model: EmbeddingModel = { mode: "search_by_example", version: "v1" };

      const response = {
        chunkDurationSec: 10,
        embeddings: [
          {
            model,
            chunks: [{ start: 0, vector: [1, 2, 3] }],
          },
        ] as EmbeddingsWithModel[],
      };

      await expect(store.addEmbeddings("/test.mp3", response)).resolves.toBeUndefined();

      const results = store.search(model, [1, 2, 3], 1);
      expect(results).toHaveLength(1);
      expect(results[0].segment.filePath).toBe("/test.mp3");
    });
  });

  describe("isIndexed", () => {
    test("returns false for new files", async () => {
      const store = await IndexStore.create(mockPersistence);
      const models: EmbeddingModel[] = [{ mode: "search_by_example", version: "v1" }];

      expect(store.isIndexed("/never-seen.mp3", models)).toBe(false);
    });

    test("returns true only when ALL models present", async () => {
      const store = await IndexStore.create(mockPersistence);
      const model1: EmbeddingModel = { mode: "search_by_example", version: "v1" };
      const model2: EmbeddingModel = { mode: "search_by_lyrics", version: "v1" };

      await store.addEmbeddings("/test.mp3", {
        chunkDurationSec: 10,
        embeddings: [
          { model: model1, chunks: [{ start: 0, vector: [1, 2, 3] }] },
        ] as EmbeddingsWithModel[],
      });

      // Only model1 indexed, asking for both should return false
      expect(store.isIndexed("/test.mp3", [model1, model2])).toBe(false);

      // Only model1 indexed, asking for just model1 should return true
      expect(store.isIndexed("/test.mp3", [model1])).toBe(true);

      // Add model2
      await store.addEmbeddings("/test.mp3", {
        chunkDurationSec: 10,
        embeddings: [
          { model: model2, chunks: [{ start: 0, vector: [4, 5, 6] }] },
        ] as EmbeddingsWithModel[],
      });

      // Now both should return true
      expect(store.isIndexed("/test.mp3", [model1, model2])).toBe(true);
    });

    test("respects model version", async () => {
      const store = await IndexStore.create(mockPersistence);
      const modelV1: EmbeddingModel = { mode: "search_by_example", version: "v1" };
      const modelV2: EmbeddingModel = { mode: "search_by_example", version: "v2" };

      await store.addEmbeddings("/test.mp3", {
        chunkDurationSec: 10,
        embeddings: [
          { model: modelV1, chunks: [{ start: 0, vector: [1, 2, 3] }] },
        ] as EmbeddingsWithModel[],
      });

      expect(store.isIndexed("/test.mp3", [modelV1])).toBe(true);
      expect(store.isIndexed("/test.mp3", [modelV2])).toBe(false);
    });
  });

  describe("search", () => {
    test("throws for non-existent space", async () => {
      const store = await IndexStore.create(mockPersistence);
      const model: EmbeddingModel = { mode: "search_by_example", version: "v1" };

      expect(() => store.search(model, [1, 2, 3], 1)).toThrow("No index for model");
    });

    test("returns results sorted by distance", async () => {
      const store = await IndexStore.create(mockPersistence);
      const model: EmbeddingModel = { mode: "search_by_example", version: "v1" };

      await store.addEmbeddings("/test.mp3", {
        chunkDurationSec: 10,
        embeddings: [
          {
            model,
            chunks: [
              { start: 0, vector: [1, 0, 0] }, // Closest to query
              { start: 10, vector: [0.5, 0.5, 0] }, // Medium distance
              { start: 20, vector: [0, 1, 0] }, // Farthest from query
            ],
          },
        ] as EmbeddingsWithModel[],
      });

      // Search for vector closest to [1, 0, 0]
      const results = store.search(model, [1, 0, 0], 3);

      expect(results).toHaveLength(3);
      // First result should be closest (smallest distance)
      expect(results[0].segment.offsetSec).toBe(0);
      expect(results[0].distance).toBeLessThan(results[1].distance);
      expect(results[1].distance).toBeLessThan(results[2].distance);
    });

    test("respects k parameter", async () => {
      const store = await IndexStore.create(mockPersistence);
      const model: EmbeddingModel = { mode: "search_by_example", version: "v1" };

      await store.addEmbeddings("/test.mp3", {
        chunkDurationSec: 10,
        embeddings: [
          {
            model,
            chunks: [
              { start: 0, vector: [1, 2, 3] },
              { start: 10, vector: [4, 5, 6] },
              { start: 20, vector: [7, 8, 9] },
              { start: 30, vector: [10, 11, 12] },
            ],
          },
        ] as EmbeddingsWithModel[],
      });

      const results = store.search(model, [1, 2, 3], 2);
      expect(results).toHaveLength(2);
    });
  });

  describe("save and load roundtrip", () => {
    test("preserves all data through save/load cycle", async () => {
      // Use real persistence for this test
      const realPersistence = new NodeFsPersistence(tempDir);
      const store = await IndexStore.create(realPersistence);
      const model: EmbeddingModel = { mode: "search_by_example", version: "v1" };

      await store.addEmbeddings("/test.mp3", {
        chunkDurationSec: 10,
        embeddings: [
          {
            model,
            chunks: [
              { start: 0, vector: [1, 2, 3] },
              { start: 10, vector: [4, 5, 6] },
            ],
          },
        ] as EmbeddingsWithModel[],
      });

      await store.save();

      // Load into new store
      const loadedStore = await IndexStore.load(realPersistence);

      // Should be able to search with same results
      const results = loadedStore.search(model, [1, 2, 3], 2);
      expect(results).toHaveLength(2);
      expect(results[0].segment.filePath).toBe("/test.mp3");
      expect(results[0].segment.offsetSec).toBe(0);
    });
  });
});
