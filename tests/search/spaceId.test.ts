import { describe, expect, test } from "vitest";
import { parseSpaceId, spaceId } from "../../src/search/spaceId";
import type { EmbeddingModel } from "../../src/client";

describe("spaceId", () => {
  test("generates consistent IDs for same model", () => {
    const model: EmbeddingModel = { mode: "search_by_example", version: "v1" };
    const id1 = spaceId(model);
    const id2 = spaceId(model);
    expect(id1).toBe(id2);
  });

  test("different modes produce different IDs", () => {
    const model1: EmbeddingModel = { mode: "search_by_example", version: "v1" };
    const model2: EmbeddingModel = { mode: "search_by_lyrics", version: "v1" };
    expect(spaceId(model1)).not.toBe(spaceId(model2));
  });

  test("different versions produce different IDs", () => {
    const model1: EmbeddingModel = { mode: "search_by_example", version: "v1" };
    const model2: EmbeddingModel = { mode: "search_by_example", version: "v2" };
    expect(spaceId(model1)).not.toBe(spaceId(model2));
  });

  test("format matches expected pattern mode__version", () => {
    const model: EmbeddingModel = { mode: "search_by_description", version: "v3" };
    expect(spaceId(model)).toBe("search_by_description__v3");
  });

  test("adds a 'v' prefix when the version doesn't already have one", () => {
    const model: EmbeddingModel = { mode: "search_by_description", version: "3" };
    expect(spaceId(model)).toBe("search_by_description__v3");
  });
});

describe("parseSpaceId", () => {
  test("round-trips a spaceId produced by spaceId() (version without 'v' prefix)", () => {
    // parseSpaceId strips the "v" prefix spaceId() adds, so the version
    // that round-trips is the bare numeric form.
    const model: EmbeddingModel = { mode: "search_by_lyrics", version: "1" };
    expect(parseSpaceId(spaceId(model))).toEqual(model);
  });

  test("throws for an id with an unrecognized mode", () => {
    expect(() => parseSpaceId("search_by_unknown__v1")).toThrow();
  });

  test("throws for a malformed id", () => {
    expect(() => parseSpaceId("not-a-space-id")).toThrow();
  });
});
