import type { OudyoClient, EmbeddingModel } from '../client';
import type { IndexStore } from './store';
import type { IndexingResult, OnSegmentCallback } from './types';

export interface IndexingOptions {
  /** If true, skip files already present in the index for all requested models */
  skipIndexed?: boolean;
  /** Call after each file completes - e.g. for progress */
  onFileComplete?: (result: IndexingResult) => void;
  /**
   * Forwarded to `IndexStore.addEmbeddings()` - called once per newly-created
   * segment, so callers driving indexing through the pipeline can hook a
   * BM25 index (or similar) without reaching into IndexStore directly.
   */
  onSegment?: OnSegmentCallback;
  /** Polling interval for waitForJob */
  pollIntervalMs?: number;
}

export class IndexingPipeline {
  constructor(
    private readonly store: IndexStore,
    private readonly client: OudyoClient,
    /** Models to index - caller can get options from client.getEmbeddingModels(). */
    private readonly models: EmbeddingModel[],
  ) {}

  async indexFile(audioBlob: Blob, filePath: string, opts: IndexingOptions = {}) : Promise<IndexingResult> {
    if (opts.skipIndexed !== false && this.store.isIndexed(filePath, this.models)) {
      const result = { filePath, segmentsAdded: 0, skipped: true};
      opts.onFileComplete?.(result);
      return result;
    }

    const job = await this.client.indexAudio(audioBlob, this.models);
    const response = await this.client.waitForJob(job.id, {
      intervalMs: opts.pollIntervalMs,
    });

    await this.store.addEmbeddings(filePath, {
      chunkDurationSec: response.chunkDuration,
      embeddings: response.embeddings,
    }, opts.onSegment);

    const segmentsAdded = response.embeddings.reduce((n, e) => n + e.chunks.length, 0);
    const result = { filePath, segmentsAdded, skipped: false };
    opts.onFileComplete?.(result);
    return result;
  }

  async indexFiles(
    files: Array<{ blob: Blob; path: string }>,
    opts: IndexingOptions = {},
  ) : Promise<IndexingResult[]> {
    const results: IndexingResult[] = [];
    for (const {blob, path} of files) {
      results.push(await this.indexFile(blob, path, opts));
    }
    return results;
  }
}
