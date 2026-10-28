import { describe, expect, test } from "vitest";
import { fuse } from "../../src/indexing/rrf";
import type { RankedHit } from "../../src/indexing/rrf";

describe("fuse", () => {
  test("fuses three lists into a single combined ranked list", () => {
    const listA: RankedHit[] = [
      { id: "a", score: 10 },
      { id: "b", score: 5 },
    ];
    const listB: RankedHit[] = [
      { id: "b", score: 3 },
      { id: "c", score: 1 },
    ];
    const listC: RankedHit[] = [
      { id: "c", score: 2 },
      { id: "a", score: 1 },
    ];

    const fused = fuse([listA, listB, listC]);

    const ids = fused.map((h) => h.id).sort();
    expect(ids).toEqual(["a", "b", "c"]);
    expect(fused).toHaveLength(3);
  });

  test("fusing a single list preserves relative order", () => {
    const list: RankedHit[] = [
      { id: "a", score: 99 },
      { id: "b", score: 42 },
      { id: "c", score: 1 },
    ];

    const fused = fuse([list]);
    expect(fused.map((h) => h.id)).toEqual(["a", "b", "c"]);
  });

  test("fusing zero lists returns an empty array", () => {
    expect(fuse([])).toEqual([]);
  });

  test("rank (array position), not raw score, determines contribution", () => {
    // listA's raw scores are tiny; listB's are huge - but rank order is
    // what should matter, not magnitude.
    const listA: RankedHit[] = [
      { id: "a", score: 0.001 },
      { id: "b", score: 0.0001 },
    ];
    const listB: RankedHit[] = [
      { id: "b", score: 1_000_000 },
      { id: "a", score: 1 },
    ];

    const fused = fuse([listA, listB]);

    // a: rank1 in A (1/61) + rank2 in B (1/62); b: rank2 in A (1/62) + rank1 in B (1/61)
    // -> symmetric, so both should tie.
    expect(fused[0].score).toBeCloseTo(fused[1].score, 10);
  });

  test("a document present in only one list contributes only from that list", () => {
    const listA: RankedHit[] = [
      { id: "a", score: 1 },
      { id: "only-in-a", score: 1 },
    ];
    const listB: RankedHit[] = [
      { id: "a", score: 1 },
      { id: "only-in-b", score: 1 },
    ];

    const fused = fuse([listA, listB]);
    const onlyA = fused.find((h) => h.id === "only-in-a")!;
    const both = fused.find((h) => h.id === "a")!;

    // "only-in-a" is rank 2 in listA only -> contributes exactly 1/(60+2),
    // with no contribution from listB (it's absent there).
    expect(onlyA.score).toBeCloseTo(1 / 62, 10);
    // "a" is rank 1 in both lists -> contributes 1/(60+1) from each.
    expect(both.score).toBeCloseTo(2 / 61, 10);
  });

  test("weight 0 is equivalent to omitting the list", () => {
    const listA: RankedHit[] = [
      { id: "a", score: 1 },
      { id: "b", score: 1 },
    ];
    const listB: RankedHit[] = [
      { id: "b", score: 1 },
      { id: "c", score: 1 },
    ];

    const withZeroWeight = fuse([listA, listB], { weights: [1, 0] });
    const omitted = fuse([listA]);

    expect(withZeroWeight).toEqual(omitted);
  });

  test("default weights treat every list equally", () => {
    const listA: RankedHit[] = [{ id: "a", score: 1 }];
    const listB: RankedHit[] = [{ id: "a", score: 1 }];

    const withDefaults = fuse([listA, listB]);
    const withExplicitEqualWeights = fuse([listA, listB], { weights: [1, 1] });

    expect(withDefaults).toEqual(withExplicitEqualWeights);
  });

  test("explicit weights scale each list's contribution", () => {
    const listA: RankedHit[] = [{ id: "a", score: 1 }];
    const listB: RankedHit[] = [{ id: "b", score: 1 }];

    const fused = fuse([listA, listB], { weights: [1, 0.3] });
    const a = fused.find((h) => h.id === "a")!;
    const b = fused.find((h) => h.id === "b")!;

    // Both rank 1 in their respective lists, so ratio should equal weight ratio.
    expect(a.score / b.score).toBeCloseTo(1 / 0.3, 5);
  });

  test("custom k changes ranking contribution / magnitude", () => {
    const list: RankedHit[] = [{ id: "a", score: 1 }];

    const withDefaultK = fuse([list])[0].score; // 1 / (60 + 1)
    const withCustomK = fuse([list], { k: 0 })[0].score; // 1 / (0 + 1)

    expect(withCustomK).toBeCloseTo(1, 10);
    expect(withDefaultK).toBeCloseTo(1 / 61, 10);
    expect(withCustomK).not.toBeCloseTo(withDefaultK, 5);
  });

  test("fuses lists from different sources identically (source-agnostic)", () => {
    // Simulate a BM25Index.search() hit list and an adapted IndexStore
    // search hit list - fuse() must not care about provenance.
    const bm25Hits: RankedHit[] = [
      { id: "seg-1", score: 4.2 },
      { id: "seg-2", score: 1.1 },
    ];
    const vectorHitsAdapted: RankedHit[] = [
      { id: "seg-2", score: 1 - 0.05 }, // adapted from { segment, distance: 0.05 }
      { id: "seg-3", score: 1 - 0.2 },
    ];

    const fused = fuse([bm25Hits, vectorHitsAdapted]);
    expect(fused.map((h) => h.id).sort()).toEqual(["seg-1", "seg-2", "seg-3"]);
  });
});
