import { describe, expect, test, vi } from 'vitest';
import { EmbeddingRegistry } from '../../src/search/embeddingRegistry';
import type { Index } from '../../src/search/types';

function makeIndex(): Index {
  return {
    notify: vi.fn(),
    search: vi.fn(() => []),
    check: vi.fn(() => true),
  };
}

async function makeRegistryWithFiles(filePaths: string[]): Promise<EmbeddingRegistry> {
  const registry = new EmbeddingRegistry();
  registry.register(makeIndex());
  for (const filePath of filePaths) {
    await registry.create(filePath, 0, 1000, { vector: [1, 2, 3] });
  }
  return registry;
}

describe('EmbeddingRegistry.removeByPathPrefix', () => {
  test('removes docs under the prefix and returns removed paths', async () => {
    const registry = await makeRegistryWithFiles(['/music/a.mp3', '/music/b.mp3', '/other/c.mp3']);

    const removed = registry.removeByPathPrefix('/music', []);

    expect(removed).toEqual(['/music/a.mp3', '/music/b.mp3']);
    expect(registry.listFiles()).toEqual(['/other/c.mp3']);
    expect(registry.list().map((s) => s.filePath)).toEqual(['/other/c.mp3']);
  });

  test('does not match sibling paths sharing a name prefix', async () => {
    const registry = await makeRegistryWithFiles(['/a/b/song.mp3', '/a/ba/song.mp3']);

    const removed = registry.removeByPathPrefix('/a/b', []);

    expect(removed).toEqual(['/a/b/song.mp3']);
    expect(registry.listFiles()).toEqual(['/a/ba/song.mp3']);
  });

  test('supports backslash path separators', async () => {
    const registry = await makeRegistryWithFiles(['C:\\music\\a.mp3', 'C:\\musicXtra\\b.mp3']);

    const removed = registry.removeByPathPrefix('C:\\music', []);

    expect(removed).toEqual(['C:\\music\\a.mp3']);
    expect(registry.listFiles()).toEqual(['C:\\musicXtra\\b.mp3']);
  });

  test('keeps docs under any keepPrefixes entry', async () => {
    const registry = await makeRegistryWithFiles([
      '/music/keep/a.mp3',
      '/music/also-keep/b.mp3',
      '/music/drop/c.mp3',
      '/other/d.mp3',
    ]);

    const removed = registry.removeByPathPrefix('/music', ['/music/keep', '/music/also-kept']);

    expect(removed).toEqual(['/music/also-keep/b.mp3', '/music/drop/c.mp3']);
    expect(registry.listFiles().sort()).toEqual(['/music/keep/a.mp3', '/other/d.mp3']);
  });

  test('keepPrefixes is separator-aware too', async () => {
    const registry = await makeRegistryWithFiles(['/music/keepX/a.mp3']);

    const removed = registry.removeByPathPrefix('/music', ['/music/keep']);

    expect(removed).toEqual(['/music/keepX/a.mp3']);
  });

  test('returns nothing when no docs match', async () => {
    const registry = await makeRegistryWithFiles(['/other/c.mp3']);

    expect(registry.removeByPathPrefix('/music', [])).toEqual([]);
    expect(registry.listFiles()).toEqual(['/other/c.mp3']);
  });

  test('dedupes removed paths across multiple chunks of the same file', async () => {
    const registry = new EmbeddingRegistry();
    registry.register(makeIndex());
    await registry.create('/music/a.mp3', 0, 1000, { vector: [1, 2, 3] });
    await registry.create('/music/a.mp3', 1000, 1000, { vector: [1, 2, 3] });

    const removed = registry.removeByPathPrefix('/music', []);

    expect(removed).toEqual(['/music/a.mp3']);
    expect(registry.hasFile('/music/a.mp3')).toBe(false);
  });

  test('rebuilds filePaths when a file still has remaining docs', async () => {
    const registry = new EmbeddingRegistry();
    registry.register(makeIndex());
    await registry.create('/music/a.mp3', 0, 1000, { vector: [1, 2, 3] });
    await registry.create('/music/keep/a.mp3', 0, 1000, { vector: [1, 2, 3] });

    registry.removeByPathPrefix('/music', ['/music/keep']);

    expect(registry.hasFile('/music/a.mp3')).toBe(false);
    expect(registry.hasFile('/music/keep/a.mp3')).toBe(true);
  });
});

describe('EmbeddingRegistry.reindexAll', () => {
  test('re-notifies listeners for all documents', async () => {
    const registry = await makeRegistryWithFiles(['/a.mp3', '/b.mp3']);
    const index = makeIndex();
    const notify = index.notify as ReturnType<typeof vi.fn>;
    registry.register(index);

    await registry.reindexAll();

    expect(notify).toHaveBeenCalledTimes(2);
    const notifiedPaths = notify.mock.calls.map(([, doc]) => doc.filePath);
    expect(notifiedPaths).toEqual(['/a.mp3', '/b.mp3']);
  });

  test('does not notify after clearListeners', async () => {
    const registry = await makeRegistryWithFiles(['/a.mp3']);
    const index = makeIndex();
    const notify = index.notify as ReturnType<typeof vi.fn>;
    registry.register(index);

    registry.clearListeners();
    await registry.reindexAll();

    expect(notify).not.toHaveBeenCalled();
  });
});
