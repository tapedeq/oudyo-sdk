import { describe, expect, test } from "vitest";
import { BM25Index, flattenNGrams } from "../../src/indexing/bm25";

describe("BM25Index", () => {
  describe("addDocument / removeDocument", () => {
    test("adds a document and makes it searchable", () => {
      const index = new BM25Index();
      index.addDocument("doc1", ["hello", "world"]);

      expect(index.has("doc1")).toBe(true);
      expect(index.size).toBe(1);

      const hits = index.search(["hello"]);
      expect(hits).toHaveLength(1);
      expect(hits[0].id).toBe("doc1");
    });

    test("re-adding the same id replaces rather than merges", () => {
      const index = new BM25Index();
      index.addDocument("doc1", ["alpha", "beta"]);
      index.addDocument("doc1", ["gamma"]);

      expect(index.size).toBe(1);
      expect(index.search(["alpha", "beta"])).toHaveLength(0);
      expect(index.search(["gamma"])).toHaveLength(1);
    });

    test("removeDocument returns true and removes an existing document", () => {
      const index = new BM25Index();
      index.addDocument("doc1", ["hello"]);

      expect(index.removeDocument("doc1")).toBe(true);
      expect(index.has("doc1")).toBe(false);
      expect(index.size).toBe(0);
      expect(index.search(["hello"])).toHaveLength(0);
    });

    test("removeDocument returns false for a non-existent id", () => {
      const index = new BM25Index();
      index.addDocument("doc1", ["hello"]);

      expect(index.removeDocument("missing")).toBe(false);
      expect(index.size).toBe(1);
      expect(index.has("doc1")).toBe(true);
    });
  });

  describe("no implicit normalization", () => {
    test("tokens are indexed as opaque, unmodified strings", () => {
      const index = new BM25Index();
      index.addDocument("doc1", ["Hello", "WORLD"]);

      // Case-sensitive: lowercase query should not match
      expect(index.search(["hello"])).toHaveLength(0);
      expect(index.search(["Hello"])).toHaveLength(1);
    });
  });

  describe("scoring", () => {
    test("defaults k1 to 1.2 and b to 0.75", () => {
      // Indirect check: construct with explicit defaults and compare scores
      const withDefaults = new BM25Index();
      const explicit = new BM25Index({ k1: 1.2, b: 0.75 });

      withDefaults.addDocument("doc1", ["a", "b", "c"]);
      explicit.addDocument("doc1", ["a", "b", "c"]);
      withDefaults.addDocument("doc2", ["a"]);
      explicit.addDocument("doc2", ["a"]);

      expect(withDefaults.search(["a"])).toEqual(explicit.search(["a"]));
    });

    test("higher term frequency scores higher (all else equal)", () => {
      const index = new BM25Index();
      index.addDocument("lowTf", ["cat", "dog", "bird", "fish"]);
      index.addDocument("highTf", ["cat", "cat", "cat", "fish"]);

      const hits = index.search(["cat"]);
      expect(hits[0].id).toBe("highTf");
      expect(hits[0].score).toBeGreaterThan(hits[1].score);
    });

    test("lower document frequency (rarer term) scores higher", () => {
      const index = new BM25Index();
      // "common" appears in every doc; "rare" appears in only one
      index.addDocument("doc1", ["common", "rare"]);
      index.addDocument("doc2", ["common"]);
      index.addDocument("doc3", ["common"]);

      const commonHits = index.search(["common"]);
      const rareHits = index.search(["rare"]);

      // The rare term should give doc1 a higher score for "rare" than
      // "common" gives it for "common" (rare term has higher IDF).
      const doc1CommonScore = commonHits.find((h) => h.id === "doc1")!.score;
      const doc1RareScore = rareHits.find((h) => h.id === "doc1")!.score;
      expect(doc1RareScore).toBeGreaterThan(doc1CommonScore);
    });

    test("a term present in every document still scores (IDF-with-smoothing floor)", () => {
      // With the spec's `log(1 + (N - n + 0.5) / (n + 0.5))` smoothing, IDF
      // never goes non-positive even when n == N; this exercises that a
      // term common to the whole corpus still contributes a (small)
      // positive score, and documents differ only via term frequency /
      // length normalization from there.
      const index = new BM25Index();
      index.addDocument("doc1", ["everywhere"]);
      index.addDocument("doc2", ["everywhere"]);

      const hits = index.search(["everywhere"]);
      expect(hits).toHaveLength(2);
      for (const hit of hits) {
        expect(hit.score).toBeGreaterThan(0);
      }
    });
  });

  describe("search results", () => {
    test("returns hits sorted by descending score", () => {
      const index = new BM25Index();
      // Equal document lengths isolate term-frequency's effect on score
      // (holding length normalization constant), so higher tf sorts first.
      index.addDocument("low", ["x", "y", "z"]);
      index.addDocument("high", ["x", "x", "x"]);
      index.addDocument("mid", ["x", "x", "y"]);

      const hits = index.search(["x"]);
      expect(hits.map((h) => h.id)).toEqual(["high", "mid", "low"]);
      for (let i = 1; i < hits.length; i++) {
        expect(hits[i - 1].score).toBeGreaterThanOrEqual(hits[i].score);
      }
    });

    test("respects the limit option", () => {
      const index = new BM25Index();
      index.addDocument("doc1", ["a"]);
      index.addDocument("doc2", ["a"]);
      index.addDocument("doc3", ["a"]);

      const hits = index.search(["a"], { limit: 2 });
      expect(hits).toHaveLength(2);
    });

    test("returns an empty array for an empty index", () => {
      const index = new BM25Index();
      expect(index.search(["anything"])).toEqual([]);
    });

    test("returns an empty array for an empty query", () => {
      const index = new BM25Index();
      index.addDocument("doc1", ["a", "b"]);
      expect(index.search([])).toEqual([]);
    });
  });

  describe("JSON persistence", () => {
    test("round-trips documents, term frequencies, and search results", () => {
      const index = new BM25Index({ k1: 1.5, b: 0.6 });
      index.addDocument("doc1", ["alpha", "beta", "alpha"]);
      index.addDocument("doc2", ["beta", "gamma"]);

      const json = index.toJSON();
      const restored = BM25Index.fromJSON(json);

      expect(restored.size).toBe(index.size);
      expect(restored.has("doc1")).toBe(true);
      expect(restored.has("doc2")).toBe(true);
      expect(restored.search(["alpha", "beta"])).toEqual(index.search(["alpha", "beta"]));
    });

    test("compactly renumbers doc indices after removal (no gaps)", () => {
      const index = new BM25Index();
      index.addDocument("doc1", ["a"]);
      index.addDocument("doc2", ["b"]);
      index.addDocument("doc3", ["c"]);
      index.removeDocument("doc2");

      const json = index.toJSON();
      expect(json.docIds).toEqual(["doc1", "doc3"]);
      expect(json.docLengths).toEqual([1, 1]);

      // Every posting doc index must fall within the compact range.
      for (const [, entries] of json.postings) {
        for (const [docIndex] of entries) {
          expect(docIndex).toBeGreaterThanOrEqual(0);
          expect(docIndex).toBeLessThan(json.docIds.length);
        }
      }

      const restored = BM25Index.fromJSON(json);
      expect(restored.has("doc2")).toBe(false);
      expect(restored.search(["a"])[0].id).toBe("doc1");
      expect(restored.search(["c"])[0].id).toBe("doc3");
    });
  });

  describe("independent spaces", () => {
    test("two separate BM25Index instances have independent vocabularies and statistics", () => {
      const spaceA = new BM25Index();
      const spaceB = new BM25Index();

      // "shared" term is common in space A (low IDF there) but rare in space B.
      spaceA.addDocument("doc1", ["shared", "x"]);
      spaceA.addDocument("doc2", ["shared", "y"]);
      spaceA.addDocument("doc3", ["shared", "z"]);

      spaceB.addDocument("doc1", ["shared", "x"]);
      spaceB.addDocument("doc2", ["other", "y"]);
      spaceB.addDocument("doc3", ["other", "z"]);

      const scoreInA = spaceA.search(["shared"]).find((h) => h.id === "doc1")!.score;
      const scoreInB = spaceB.search(["shared"]).find((h) => h.id === "doc1")!.score;

      // "shared" is rarer in space B (1/3 docs) than space A (3/3 docs),
      // so it should score higher there - proving no shared statistics.
      expect(scoreInB).toBeGreaterThan(scoreInA);
    });
  });

  describe("flattenNGrams", () => {
    test("flattens each n-gram into a single opaque token", () => {
      const ngrams = [
        ["p1", "p2"],
        ["p3", "p4", "p5"],
      ];
      const tokens = flattenNGrams(ngrams);

      expect(tokens).toHaveLength(2);
      expect(tokens[0]).not.toBe(tokens[1]);
      // Each token should contain its constituent phonemes.
      expect(tokens[0]).toContain("p1");
      expect(tokens[0]).toContain("p2");
    });

    test("flattened tokens are usable as opaque BM25 tokens", () => {
      const index = new BM25Index();
      const ngramsA = flattenNGrams([["p1", "p2"]]);
      const ngramsB = flattenNGrams([["p3", "p4"]]);

      index.addDocument("doc1", ngramsA);
      index.addDocument("doc2", ngramsB);

      expect(index.search(ngramsA)[0].id).toBe("doc1");
      expect(index.search(ngramsB)[0].id).toBe("doc2");
    });
  });
});
