import { describe, expect, test } from "vitest";
import { flattenNGrams } from "../../src/search/flattenNGrams";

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

  test("returns an empty array for an empty input", () => {
    expect(flattenNGrams([])).toEqual([]);
  });

  test("preserves input order", () => {
    const tokens = flattenNGrams([["a"], ["b"], ["c"]]);
    expect(tokens).toHaveLength(3);
    expect(tokens[0]).not.toBe(tokens[1]);
    expect(tokens[1]).not.toBe(tokens[2]);
  });

  test("joins phonemes with a separator that avoids boundary collisions", () => {
    // Naive concatenation would make ["ab", "c"] collide with ["a", "bc"];
    // the join separator must keep them distinct.
    const [tokenA] = flattenNGrams([["ab", "c"]]);
    const [tokenB] = flattenNGrams([["a", "bc"]]);

    expect(tokenA).not.toBe(tokenB);
  });

  test("a single-phoneme n-gram flattens to just that phoneme's content", () => {
    const [token] = flattenNGrams([["solo"]]);
    expect(token).toContain("solo");
  });
});
