import { describe, expect, test } from "vitest";
import { TokenIndex } from "../../src/search/tokenIndex";
import type { Document, LyricsTokens } from "../../src/search/types";

function makeDoc(graphemes: string[], filePath = "/test.mp3"): Document {
  return {
    filePath,
    offsetMs: 0,
    durationMs: 1000,
    fields: {
      vector: [],
      lyricsTokens: { graphemes, phonemes: [], phonemeNGrams: [] },
    },
  };
}

function tokenQuery(graphemes: string[]): { tokens: LyricsTokens } {
  return { tokens: { graphemes, phonemes: [], phonemeNGrams: [] } };
}

describe("TokenIndex", () => {
  describe("notify / search (BM25 scoring)", () => {
    test("indexes a document and makes it searchable", async () => {
      const index = new TokenIndex("graphemes");
      await index.notify("doc1", makeDoc(["hello", "world"]));

      const hits = index.search(tokenQuery(["hello"]), 5);
      expect(hits).toHaveLength(1);
      expect(hits[0].id).toBe("doc1");
    });

    test("re-notifying the same id replaces rather than merges its tokens", async () => {
      const index = new TokenIndex("graphemes");
      await index.notify("doc1", makeDoc(["alpha", "beta"]));
      await index.notify("doc1", makeDoc(["gamma"]));

      expect(index.search(tokenQuery(["alpha", "beta"]), 5)).toHaveLength(0);
      expect(index.search(tokenQuery(["gamma"]), 5)).toHaveLength(1);
    });

    test("indexes tokens for its own key only", async () => {
      const index = new TokenIndex("graphemes");
      const doc: Document = {
        filePath: "/test.mp3",
        offsetMs: 0,
        durationMs: 1000,
        fields: {
          vector: [],
          lyricsTokens: { graphemes: ["hello"], phonemes: ["ignored"], phonemeNGrams: [] },
        },
      };

      await index.notify("id-1", doc);

      expect(index.search(tokenQuery(["hello"]), 5)).toEqual([
        { id: "id-1", score: expect.any(Number) },
      ]);
      expect(
        index.search({ tokens: { graphemes: [], phonemes: ["ignored"], phonemeNGrams: [] } }, 5),
      ).toEqual([]);
    });

    test("ignores documents without tokens for its key", async () => {
      const index = new TokenIndex("graphemes");
      const doc: Document = {
        filePath: "/test.mp3",
        offsetMs: 0,
        durationMs: 1000,
        fields: { vector: [] },
      };

      await index.notify("id-1", doc);

      expect(index.search(tokenQuery(["anything"]), 5)).toEqual([]);
    });

    test("tokens are indexed as opaque, unmodified strings (no case normalization)", async () => {
      const index = new TokenIndex("graphemes");
      await index.notify("doc1", makeDoc(["Hello", "WORLD"]));

      expect(index.search(tokenQuery(["hello"]), 5)).toHaveLength(0);
      expect(index.search(tokenQuery(["Hello"]), 5)).toHaveLength(1);
    });

    test("defaults k1 to 1.2 and b to 0.75", async () => {
      const withDefaults = new TokenIndex("graphemes");
      const explicit = new TokenIndex("graphemes", { k1: 1.2, b: 0.75 });

      await withDefaults.notify("doc1", makeDoc(["a", "b", "c"]));
      await explicit.notify("doc1", makeDoc(["a", "b", "c"]));
      await withDefaults.notify("doc2", makeDoc(["a"]));
      await explicit.notify("doc2", makeDoc(["a"]));

      expect(withDefaults.search(tokenQuery(["a"]), 5)).toEqual(
        explicit.search(tokenQuery(["a"]), 5),
      );
    });

    test("higher term frequency scores higher (all else equal)", async () => {
      const index = new TokenIndex("graphemes");
      await index.notify("lowTf", makeDoc(["cat", "dog", "bird", "fish"]));
      await index.notify("highTf", makeDoc(["cat", "cat", "cat", "fish"]));

      const hits = index.search(tokenQuery(["cat"]), 5);
      expect(hits[0].id).toBe("highTf");
      expect(hits[0].score).toBeGreaterThan(hits[1].score);
    });

    test("lower document frequency (rarer term) scores higher", async () => {
      const index = new TokenIndex("graphemes");
      // "common" appears in every doc; "rare" appears in only one
      await index.notify("doc1", makeDoc(["common", "rare"]));
      await index.notify("doc2", makeDoc(["common"]));
      await index.notify("doc3", makeDoc(["common"]));

      const commonHits = index.search(tokenQuery(["common"]), 5);
      const rareHits = index.search(tokenQuery(["rare"]), 5);

      // The rare term should give doc1 a higher score for "rare" than
      // "common" gives it for "common" (rare term has higher IDF).
      const doc1CommonScore = commonHits.find((h) => h.id === "doc1")!.score;
      const doc1RareScore = rareHits.find((h) => h.id === "doc1")!.score;
      expect(doc1RareScore).toBeGreaterThan(doc1CommonScore);
    });

    test("returns hits sorted by descending BM25 score", async () => {
      const index = new TokenIndex("graphemes");
      // Equal document lengths isolate term-frequency's effect on score
      // (holding length normalization constant), so higher tf sorts first.
      await index.notify("low", makeDoc(["x", "y", "z"]));
      await index.notify("high", makeDoc(["x", "x", "x"]));
      await index.notify("mid", makeDoc(["x", "x", "y"]));

      const hits = index.search(tokenQuery(["x"]), 5);
      expect(hits.map((h) => h.id)).toEqual(["high", "mid", "low"]);
      for (let i = 1; i < hits.length; i++) {
        expect(hits[i - 1].score).toBeGreaterThanOrEqual(hits[i].score);
      }
    });

    test("two separate TokenIndex instances have independent vocabularies and statistics", async () => {
      const spaceA = new TokenIndex("graphemes");
      const spaceB = new TokenIndex("graphemes");

      // "shared" term is common in space A (low IDF there) but rare in space B.
      await spaceA.notify("doc1", makeDoc(["shared", "x"]));
      await spaceA.notify("doc2", makeDoc(["shared", "y"]));
      await spaceA.notify("doc3", makeDoc(["shared", "z"]));

      await spaceB.notify("doc1", makeDoc(["shared", "x"]));
      await spaceB.notify("doc2", makeDoc(["other", "y"]));
      await spaceB.notify("doc3", makeDoc(["other", "z"]));

      const scoreInA = spaceA.search(tokenQuery(["shared"]), 5).find((h) => h.id === "doc1")!.score;
      const scoreInB = spaceB.search(tokenQuery(["shared"]), 5).find((h) => h.id === "doc1")!.score;

      // "shared" is rarer in space B (1/3 docs) than space A (3/3 docs),
      // so it should score higher there - proving no shared statistics.
      expect(scoreInB).toBeGreaterThan(scoreInA);
    });
  });

  describe("search", () => {
    test("returns an empty array when the query has no tokens for its key", async () => {
      const index = new TokenIndex("graphemes");
      await index.notify("id-1", makeDoc(["hello"]));

      expect(index.search({}, 5)).toEqual([]);
    });

    test("respects the k parameter", async () => {
      const index = new TokenIndex("graphemes");
      await index.notify("id-1", makeDoc(["a"]));
      await index.notify("id-2", makeDoc(["a"]));
      await index.notify("id-3", makeDoc(["a"]));

      const hits = index.search(tokenQuery(["a"]), 2);
      expect(hits).toHaveLength(2);
    });

    test("returns an empty array before anything has been indexed", () => {
      const index = new TokenIndex("graphemes");
      expect(index.search(tokenQuery(["anything"]), 5)).toEqual([]);
    });
  });
});
