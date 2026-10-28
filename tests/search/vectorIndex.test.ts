import { describe, expect, test, vi } from "vitest";
import { VectorIndex } from "../../src/search/vectorIndex";
import type { Document } from "../../src/search/types";

function makeDoc(vector: number[], filePath = "/test.mp3"): Document {
  return {
    filePath,
    offsetMs: 0,
    durationMs: 1000,
    fields: { vector },
  };
}

describe("VectorIndex", () => {
  describe("construction", () => {
    test("constructs with default config", () => {
      const index = new VectorIndex();
      expect(index).toBeInstanceOf(VectorIndex);
    });

    test("constructs with custom config", () => {
      const index = new VectorIndex({ maxElements: 10, M: 32, efConstruction: 400, efSearch: 100 });
      expect(index).toBeInstanceOf(VectorIndex);
    });
  });

  describe("notify", () => {
    test("ignores documents without a vector", async () => {
      const index = new VectorIndex();
      const doc: Document = {
        filePath: "/test.mp3",
        offsetMs: 0,
        durationMs: 1000,
        fields: { vector: undefined as unknown as number[] },
      };
      await index.notify("id-1", doc);
      expect(index.search({ vector: [1, 2, 3] }, 5)).toHaveLength(0);
    });

    test("lazily initializes the HNSW index on first vector", async () => {
      const index = new VectorIndex();
      expect(index.search({ vector: [1, 2, 3] }, 5)).toHaveLength(0);

      await index.notify("id-1", makeDoc([1, 2, 3]));
      const results = index.search({ vector: [1, 2, 3] }, 5);
      expect(results).toHaveLength(1);
      expect(results[0].id).toBe("id-1");
    });

    test("throws when capacity is exceeded", async () => {
      const index = new VectorIndex({ maxElements: 2 });
      await index.notify("id-1", makeDoc([1, 0, 0]));
      await index.notify("id-2", makeDoc([0, 1, 0]));

      await expect(index.notify("id-3", makeDoc([0, 0, 1]))).rejects.toThrow("Index full: 2/2");
    });

    test("warns when approaching capacity (>=90%)", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const index = new VectorIndex({ maxElements: 10 });

      for (let i = 0; i < 10; i++) {
        await index.notify(`id-${i}`, makeDoc([i, i + 1, i + 2]));
      }

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining("Index approaching capacity: 9/10"),
      );
      warnSpy.mockRestore();
    });

    test("propagates dimension-mismatch errors from the underlying HNSW index", async () => {
      const index = new VectorIndex();
      await index.notify("id-1", makeDoc([1, 2, 3]));
      await expect(index.notify("id-2", makeDoc([1, 2]))).rejects.toThrow(
        "All vectors must be of the same dimension",
      );
    });
  });

  describe("search", () => {
    test("returns empty results before anything has been indexed", () => {
      const index = new VectorIndex();
      expect(index.search({ vector: [1, 2, 3] }, 5)).toHaveLength(0);
    });

    test("returns empty results when the query has no vector", async () => {
      const index = new VectorIndex();
      await index.notify("id-1", makeDoc([1, 2, 3]));
      expect(index.search({}, 5)).toHaveLength(0);
    });

    test("returns results best-first by similarity", async () => {
      const index = new VectorIndex();
      await index.notify("closest", makeDoc([1, 0, 0]));
      await index.notify("medium", makeDoc([0.5, 0.5, 0]));
      await index.notify("farthest", makeDoc([0, 1, 0]));

      const results = index.search({ vector: [1, 0, 0] }, 3);
      expect(results).toHaveLength(3);
      expect(results[0].id).toBe("closest");
      expect(results[2].id).toBe("farthest");
      // Best-first means descending similarity score.
      expect(results[0].score).toBeGreaterThan(results[1].score);
      expect(results[1].score).toBeGreaterThan(results[2].score);
    });

    test("respects the k parameter", async () => {
      const index = new VectorIndex();
      await index.notify("id-0", makeDoc([1, 2, 3]));
      await index.notify("id-1", makeDoc([4, 5, 6]));
      await index.notify("id-2", makeDoc([7, 8, 9]));
      await index.notify("id-3", makeDoc([10, 11, 12]));

      const results = index.search({ vector: [1, 2, 3] }, 2);
      expect(results).toHaveLength(2);
    });

    test("maps HNSW point labels back to the correct document ids across multiple inserts", async () => {
      const index = new VectorIndex();
      await index.notify("a", makeDoc([1, 0, 0]));
      await index.notify("b", makeDoc([0, 1, 0]));
      await index.notify("c", makeDoc([0, 0, 1]));

      const results = index.search({ vector: [0, 1, 0] }, 1);
      expect(results[0].id).toBe("b");
    });
  });
});
