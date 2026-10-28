import { describe, expect, test, vi, beforeEach } from "vitest";
import { IndexingPipeline } from "../../src/indexing/pipeline";
import type {
  OudyoClient,
  EmbeddingModel,
  ComputeJobResponse,
  EmbeddingResponse,
} from "../../src/client";
import type { IndexStore } from "../../src/indexing/store";

describe("IndexingPipeline", () => {
  let mockClient: OudyoClient;
  let mockStore: IndexStore;
  let pipeline: IndexingPipeline;
  let models: EmbeddingModel[];

  beforeEach(() => {
    models = [
      { mode: "search_by_example", version: "v1" },
      { mode: "search_by_lyrics", version: "v1" },
    ];

    // Mock OudyoClient
    mockClient = {
      indexAudio: vi.fn(),
      waitForJob: vi.fn(),
      getJobResult: vi.fn(),
      searchByAudio: vi.fn(),
      searchByText: vi.fn(),
      getEmbeddingModels: vi.fn(),
      recordSelection: vi.fn(),
    } as unknown as OudyoClient;

    // Mock IndexStore
    mockStore = {
      addEmbeddings: vi.fn(),
      isIndexed: vi.fn(),
      search: vi.fn(),
      save: vi.fn(),
    } as unknown as IndexStore;

    pipeline = new IndexingPipeline(mockStore, mockClient, models);
  });

  describe("indexFile", () => {
    test("calls client.indexAudio with correct arguments", async () => {
      const blob = new Blob(["fake audio"]);
      const jobResponse: ComputeJobResponse = { id: "job-123", status: "pending" };
      const embeddingResponse: EmbeddingResponse = {
        status: "success",
        totalMinutes: 1.5,
        chunkDuration: 10,
        embeddings: [
          {
            model: models[0],
            chunks: [{ start: 0, vector: [1, 2, 3] }],
          },
        ],
      };

      vi.mocked(mockStore.isIndexed).mockReturnValue(false);
      vi.mocked(mockClient.indexAudio).mockResolvedValue(jobResponse);
      vi.mocked(mockClient.waitForJob).mockResolvedValue(embeddingResponse);

      await pipeline.indexFile(blob, "/test.mp3");

      expect(mockClient.indexAudio).toHaveBeenCalledWith(blob, models);
    });

    test("calls client.waitForJob with job ID", async () => {
      const blob = new Blob(["fake audio"]);
      const jobResponse: ComputeJobResponse = { id: "job-456", status: "pending" };
      const embeddingResponse: EmbeddingResponse = {
        status: "success",
        totalMinutes: 1.5,
        chunkDuration: 10,
        embeddings: [
          {
            model: models[0],
            chunks: [{ start: 0, vector: [1, 2, 3] }],
          },
        ],
      };

      vi.mocked(mockStore.isIndexed).mockReturnValue(false);
      vi.mocked(mockClient.indexAudio).mockResolvedValue(jobResponse);
      vi.mocked(mockClient.waitForJob).mockResolvedValue(embeddingResponse);

      await pipeline.indexFile(blob, "/test.mp3");

      expect(mockClient.waitForJob).toHaveBeenCalledWith("job-456", {
        intervalMs: undefined,
      });
    });

    test("calls store.addEmbeddings with response", async () => {
      const blob = new Blob(["fake audio"]);
      const jobResponse: ComputeJobResponse = { id: "job-789", status: "pending" };
      const embeddingResponse: EmbeddingResponse = {
        status: "success",
        totalMinutes: 2.0,
        chunkDuration: 15,
        embeddings: [
          {
            model: models[0],
            chunks: [{ start: 0, vector: [1, 2, 3] }],
          },
          {
            model: models[1],
            chunks: [{ start: 0, vector: [4, 5, 6] }],
          },
        ],
      };

      vi.mocked(mockStore.isIndexed).mockReturnValue(false);
      vi.mocked(mockClient.indexAudio).mockResolvedValue(jobResponse);
      vi.mocked(mockClient.waitForJob).mockResolvedValue(embeddingResponse);

      await pipeline.indexFile(blob, "/audio.wav");

      expect(mockStore.addEmbeddings).toHaveBeenCalledWith(
        "/audio.wav",
        {
          chunkDurationSec: 15,
          embeddings: embeddingResponse.embeddings,
        },
        undefined,
      );
    });

    test("returns correct IndexingResult on success", async () => {
      const blob = new Blob(["fake audio"]);
      const jobResponse: ComputeJobResponse = { id: "job-999", status: "pending" };
      const embeddingResponse: EmbeddingResponse = {
        status: "success",
        totalMinutes: 1.0,
        chunkDuration: 10,
        embeddings: [
          {
            model: models[0],
            chunks: [
              { start: 0, vector: [1, 2, 3] },
              { start: 10, vector: [4, 5, 6] },
            ],
          },
          {
            model: models[1],
            chunks: [{ start: 0, vector: [7, 8, 9] }],
          },
        ],
      };

      vi.mocked(mockStore.isIndexed).mockReturnValue(false);
      vi.mocked(mockClient.indexAudio).mockResolvedValue(jobResponse);
      vi.mocked(mockClient.waitForJob).mockResolvedValue(embeddingResponse);

      const result = await pipeline.indexFile(blob, "/test.mp3");

      expect(result).toEqual({
        filePath: "/test.mp3",
        segmentsAdded: 3, // 2 chunks from model[0] + 1 chunk from model[1]
        skipped: false,
      });
    });

    test("skips when skipIndexed=true and file already indexed", async () => {
      const blob = new Blob(["fake audio"]);

      vi.mocked(mockStore.isIndexed).mockReturnValue(true);

      const result = await pipeline.indexFile(blob, "/already-indexed.mp3", {
        skipIndexed: true,
      });

      expect(result).toEqual({
        filePath: "/already-indexed.mp3",
        segmentsAdded: 0,
        skipped: true,
      });

      expect(mockClient.indexAudio).not.toHaveBeenCalled();
      expect(mockStore.addEmbeddings).not.toHaveBeenCalled();
    });

    test("re-indexes when skipIndexed=false even if file exists", async () => {
      const blob = new Blob(["fake audio"]);
      const jobResponse: ComputeJobResponse = { id: "job-reindex", status: "pending" };
      const embeddingResponse: EmbeddingResponse = {
        status: "success",
        totalMinutes: 1.0,
        chunkDuration: 10,
        embeddings: [
          {
            model: models[0],
            chunks: [{ start: 0, vector: [1, 2, 3] }],
          },
        ],
      };

      vi.mocked(mockStore.isIndexed).mockReturnValue(true);
      vi.mocked(mockClient.indexAudio).mockResolvedValue(jobResponse);
      vi.mocked(mockClient.waitForJob).mockResolvedValue(embeddingResponse);

      const result = await pipeline.indexFile(blob, "/already-indexed.mp3", {
        skipIndexed: false,
      });

      expect(result.skipped).toBe(false);
      expect(mockClient.indexAudio).toHaveBeenCalled();
    });

    test("calls onFileComplete callback on success", async () => {
      const blob = new Blob(["fake audio"]);
      const jobResponse: ComputeJobResponse = { id: "job-callback", status: "pending" };
      const embeddingResponse: EmbeddingResponse = {
        status: "success",
        totalMinutes: 1.0,
        chunkDuration: 10,
        embeddings: [
          {
            model: models[0],
            chunks: [{ start: 0, vector: [1, 2, 3] }],
          },
        ],
      };

      const onFileComplete = vi.fn();

      vi.mocked(mockStore.isIndexed).mockReturnValue(false);
      vi.mocked(mockClient.indexAudio).mockResolvedValue(jobResponse);
      vi.mocked(mockClient.waitForJob).mockResolvedValue(embeddingResponse);

      await pipeline.indexFile(blob, "/test.mp3", { onFileComplete });

      expect(onFileComplete).toHaveBeenCalledWith({
        filePath: "/test.mp3",
        segmentsAdded: 1,
        skipped: false,
      });
    });

    test("calls onFileComplete callback when skipped", async () => {
      const blob = new Blob(["fake audio"]);
      const onFileComplete = vi.fn();

      vi.mocked(mockStore.isIndexed).mockReturnValue(true);

      await pipeline.indexFile(blob, "/test.mp3", { onFileComplete, skipIndexed: true });

      expect(onFileComplete).toHaveBeenCalledWith({
        filePath: "/test.mp3",
        segmentsAdded: 0,
        skipped: true,
      });
    });

    test("passes pollIntervalMs to waitForJob", async () => {
      const blob = new Blob(["fake audio"]);
      const jobResponse: ComputeJobResponse = { id: "job-poll", status: "pending" };
      const embeddingResponse: EmbeddingResponse = {
        status: "success",
        totalMinutes: 1.0,
        chunkDuration: 10,
        embeddings: [
          {
            model: models[0],
            chunks: [{ start: 0, vector: [1, 2, 3] }],
          },
        ],
      };

      vi.mocked(mockStore.isIndexed).mockReturnValue(false);
      vi.mocked(mockClient.indexAudio).mockResolvedValue(jobResponse);
      vi.mocked(mockClient.waitForJob).mockResolvedValue(embeddingResponse);

      await pipeline.indexFile(blob, "/test.mp3", { pollIntervalMs: 2000 });

      expect(mockClient.waitForJob).toHaveBeenCalledWith("job-poll", {
        intervalMs: 2000,
      });
    });

    test("forwards onSegment to store.addEmbeddings", async () => {
      const blob = new Blob(["fake audio"]);
      const jobResponse: ComputeJobResponse = { id: "job-onsegment", status: "pending" };
      const embeddingResponse: EmbeddingResponse = {
        status: "success",
        totalMinutes: 1.0,
        chunkDuration: 10,
        embeddings: [
          {
            model: models[0],
            chunks: [{ start: 0, vector: [1, 2, 3] }],
          },
        ],
      };

      const onSegment = vi.fn();

      vi.mocked(mockStore.isIndexed).mockReturnValue(false);
      vi.mocked(mockClient.indexAudio).mockResolvedValue(jobResponse);
      vi.mocked(mockClient.waitForJob).mockResolvedValue(embeddingResponse);

      await pipeline.indexFile(blob, "/test.mp3", { onSegment });

      expect(mockStore.addEmbeddings).toHaveBeenCalledWith(
        "/test.mp3",
        {
          chunkDurationSec: 10,
          embeddings: embeddingResponse.embeddings,
        },
        onSegment,
      );
    });

    test("does not call store.save()", async () => {
      const blob = new Blob(["fake audio"]);
      const jobResponse: ComputeJobResponse = { id: "job-no-save", status: "pending" };
      const embeddingResponse: EmbeddingResponse = {
        status: "success",
        totalMinutes: 1.0,
        chunkDuration: 10,
        embeddings: [
          {
            model: models[0],
            chunks: [{ start: 0, vector: [1, 2, 3] }],
          },
        ],
      };

      vi.mocked(mockStore.isIndexed).mockReturnValue(false);
      vi.mocked(mockClient.indexAudio).mockResolvedValue(jobResponse);
      vi.mocked(mockClient.waitForJob).mockResolvedValue(embeddingResponse);

      await pipeline.indexFile(blob, "/test.mp3");

      expect(mockStore.save).not.toHaveBeenCalled();
    });
  });

  describe("indexFiles", () => {
    test("processes files sequentially", async () => {
      const files = [
        { blob: new Blob(["audio1"]), path: "/file1.mp3" },
        { blob: new Blob(["audio2"]), path: "/file2.mp3" },
        { blob: new Blob(["audio3"]), path: "/file3.mp3" },
      ];

      const jobResponse: ComputeJobResponse = { id: "job-seq", status: "pending" };
      const embeddingResponse: EmbeddingResponse = {
        status: "success",
        totalMinutes: 1.0,
        chunkDuration: 10,
        embeddings: [
          {
            model: models[0],
            chunks: [{ start: 0, vector: [1, 2, 3] }],
          },
        ],
      };

      const callOrder: string[] = [];

      vi.mocked(mockStore.isIndexed).mockReturnValue(false);
      vi.mocked(mockClient.indexAudio).mockImplementation(async (_blob, _models) => {
        callOrder.push("indexAudio");
        return jobResponse;
      });
      vi.mocked(mockClient.waitForJob).mockImplementation(async (_id, _opts) => {
        callOrder.push("waitForJob");
        return embeddingResponse;
      });

      await pipeline.indexFiles(files);

      // Should have called indexAudio, waitForJob, indexAudio, waitForJob, etc. (sequential)
      expect(callOrder).toEqual([
        "indexAudio",
        "waitForJob",
        "indexAudio",
        "waitForJob",
        "indexAudio",
        "waitForJob",
      ]);
    });

    test("returns array of results in correct order", async () => {
      const files = [
        { blob: new Blob(["audio1"]), path: "/first.mp3" },
        { blob: new Blob(["audio2"]), path: "/second.mp3" },
      ];

      const jobResponse: ComputeJobResponse = { id: "job-order", status: "pending" };
      const embeddingResponse: EmbeddingResponse = {
        status: "success",
        totalMinutes: 1.0,
        chunkDuration: 10,
        embeddings: [
          {
            model: models[0],
            chunks: [{ start: 0, vector: [1, 2, 3] }],
          },
        ],
      };

      vi.mocked(mockStore.isIndexed).mockReturnValue(false);
      vi.mocked(mockClient.indexAudio).mockResolvedValue(jobResponse);
      vi.mocked(mockClient.waitForJob).mockResolvedValue(embeddingResponse);

      const results = await pipeline.indexFiles(files);

      expect(results).toHaveLength(2);
      expect(results[0].filePath).toBe("/first.mp3");
      expect(results[1].filePath).toBe("/second.mp3");
    });

    test("passes options to each file", async () => {
      const files = [
        { blob: new Blob(["audio1"]), path: "/file1.mp3" },
        { blob: new Blob(["audio2"]), path: "/file2.mp3" },
      ];

      const onFileComplete = vi.fn();

      vi.mocked(mockStore.isIndexed).mockReturnValue(true);

      await pipeline.indexFiles(files, { skipIndexed: true, onFileComplete });

      expect(onFileComplete).toHaveBeenCalledTimes(2);
    });
  });
});
