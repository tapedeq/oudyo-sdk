import { describe, expect, test, vi, beforeEach, afterEach } from "vitest";
import { NodeFsPersistence } from "../../src/indexing/persistence";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

describe("NodeFsPersistence", () => {
  let tempDir: string;
  let persistence: NodeFsPersistence;

  beforeEach(async () => {
    // Create a real temp directory for each test
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "oudyo-test-"));
    persistence = new NodeFsPersistence(tempDir);
  });

  afterEach(async () => {
    // Clean up temp directory
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  test("read returns null for non-existent file", async () => {
    const result = await persistence.read("does-not-exist.json");
    expect(result).toBeNull();
  });

  test("read returns Uint8Array for valid file", async () => {
    const content = new Uint8Array([1, 2, 3, 4]);
    await fs.writeFile(path.join(tempDir, "test.bin"), content);

    const result = await persistence.read("test.bin");
    expect(result).toBeInstanceOf(Uint8Array);
    expect(result).toEqual(content);
  });

  test("write creates parent directories", async () => {
    const data = new Uint8Array([10, 20, 30]);
    await persistence.write("nested/deep/file.bin", data);

    const exists = await fs
      .access(path.join(tempDir, "nested/deep/file.bin"))
      .then(() => true)
      .catch(() => false);
    expect(exists).toBe(true);
  });

  test("write and read roundtrip preserves data", async () => {
    const originalData = new Uint8Array([42, 43, 44, 45]);
    await persistence.write("roundtrip.bin", originalData);

    const readData = await persistence.read("roundtrip.bin");
    expect(readData).toEqual(originalData);
  });

  test("exists returns true for existing file", async () => {
    await fs.writeFile(path.join(tempDir, "exists.txt"), "hello");
    const result = await persistence.exists("exists.txt");
    expect(result).toBe(true);
  });

  test("exists returns false for non-existent file", async () => {
    const result = await persistence.exists("does-not-exist.txt");
    expect(result).toBe(false);
  });

  test("join builds paths correctly", () => {
    const result = persistence.join("foo", "bar", "baz.txt");
    expect(result).toBe(path.join("foo", "bar", "baz.txt"));
  });

  test("join handles single segment", () => {
    const result = persistence.join("single.txt");
    expect(result).toBe("single.txt");
  });
});
