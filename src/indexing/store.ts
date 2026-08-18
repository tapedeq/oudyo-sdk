import { HNSW } from 'hnsw';
import type { PersistenceAdapter } from './persistence';
import type { AudioSegment, IndexManifest, IndexStoreConfig, OnSegmentCallback } from './types';
import type { EmbeddingModel, EmbeddingsWithModel } from '../client';


export const spaceId = (model: EmbeddingModel) : string => `${model.mode}__${model.version}`;

export class IndexStore {
  private segments: AudioSegment[] = [];
  private indexes = new Map<string, HNSW>();
  private manifest!: IndexManifest;

  private constructor(
    private readonly persistence: PersistenceAdapter,
  ) {}

  static async create(persistence: PersistenceAdapter, config?: IndexStoreConfig) : Promise<IndexStore> {
    const store = new IndexStore(persistence);
    store.manifest = {
      version: '1',
      chunkDurationSec: 0,  // Will be filled on the first addEmbeddings call
      spaces: [],
      segmentsFile: 'segments.json',
      indexFiles: {},
      maxElements: config?.maxElements ?? 100_000,
      M: config?.M ?? 16,
      efConstruction: config?.efConstruction ?? 200,
      efSearch: config?.efSearch ?? 50,
    };
    return store;
  }

  static async load(persistence: PersistenceAdapter) : Promise<IndexStore> {
    const store = new IndexStore(persistence);
    const raw = await persistence.read('manifest.json');
    if (!raw) throw new Error('No manifest found. Use IndexStore.create() for a new index.')
    store.manifest = JSON.parse(new TextDecoder().decode(raw));

    // Apply defaults for missing HNSW parameters (backward compatibility)
    store.manifest.maxElements ??= 100_000;
    store.manifest.M ??= 16;
    store.manifest.efConstruction ??= 200;
    store.manifest.efSearch ??= 50;

    const segRaw = await persistence.read(store.manifest.segmentsFile);
    store.segments = segRaw ? JSON.parse(new TextDecoder().decode(segRaw)) : [];

    for (const [id, indexFile] of Object.entries(store.manifest.indexFiles)) {
      const exists = await persistence.exists(indexFile);
      if (exists) {
        // Load HNSW index from JSON
        const buffer = await persistence.read(indexFile);
        if (buffer) {
          const jsonString = new TextDecoder().decode(buffer);
          const json = JSON.parse(jsonString);
          const index = HNSW.fromJSON(json);
          store.indexes.set(id, index);
        }
      }
    }
    return store;
  }

  /**
   * Add all embeddings for one file, as returned by the API.
   * Called by IndexingPipeline, but could also be called directly.
   *
   * @param onSegment - Optional callback invoked synchronously once per
   *   newly-created segment, immediately after it's created and inserted
   *   into the vector index (before the next chunk is processed). Lets
   *   external indices (e.g. BM25) observe a segment's id, tokens, and
   *   model at creation time without IndexStore depending on them. Must be
   *   fast and non-throwing. `tokens` is `null` for non-`search_by_lyrics`
   *   chunks — this is normal, not an error.
   */
  async addEmbeddings(
    filePath: string,
    response: {chunkDurationSec: number, embeddings: EmbeddingsWithModel[] },
    onSegment?: OnSegmentCallback,
  ) : Promise<void> {
    if (this.manifest.chunkDurationSec === 0) {
      this.manifest.chunkDurationSec = response.chunkDurationSec;
    }

    for (const {model, chunks } of response.embeddings) {
      const id = spaceId(model);
      if (!this.indexes.has(id)) {
        const dim = chunks[0].vector.length;
        const index = new HNSW(
          this.manifest.M,
          this.manifest.efConstruction,
          dim,
          'cosine',
          this.manifest.efSearch
        );
        this.indexes.set(id, index);
        this.manifest.spaces.push({ mode: model.mode, version: model.version });
        this.manifest.indexFiles[id] = `hnsw_${id}.json`;
      }

      const index = this.indexes.get(id)!;
      for (const chunk of chunks) {
        // Check capacity before adding
        const currentSize = this.segments.length;
        if (currentSize >= this.manifest.maxElements) {
          throw new Error(`Index full: ${currentSize}/${this.manifest.maxElements}. Cannot add more vectors.`);
        }
        if (currentSize / this.manifest.maxElements >= 0.9) {
          console.warn(`Index approaching capacity: ${currentSize}/${this.manifest.maxElements} (${Math.round(currentSize / this.manifest.maxElements * 100)}%)`);
        }

        const vectorIndex = this.segments.length;  // monotonically increasing label
        await index.addPoint(vectorIndex, new Float32Array(chunk.vector));
        const segment: AudioSegment = {
          segmentId: crypto.randomUUID(),
          filePath,
          offsetSec: chunk.start,
          durationSec: this.manifest.chunkDurationSec,
          model,
          vectorIndex,
        };
        this.segments.push(segment);
        onSegment?.(segment, chunk.tokens, model);
      }
    }
  }

  /**
   * Return true if every requested model version has segments for this file
   * Used by pipeline for idempotency.
   */
  isIndexed(filePath: string, models: EmbeddingModel[]) : boolean {
    const indexed = new Set(
      this.segments
        .filter(s => s.filePath === filePath)
        .map(s => spaceId(s.model))
    );
    return models.every(m => indexed.has(spaceId(m)));
  }

  search(model: EmbeddingModel, queryVector: number[], k: number = 10): Array<{segment: AudioSegment, distance: number }> {
    const index = this.indexes.get(spaceId(model));
    if (!index) throw new Error(`No index for model ${spaceId(model)}. Has anything been indexed yet?`);

    const results = index.searchKNN(new Float32Array(queryVector), k);
    return results.map(({ id, score }) => ({
      segment: this.segments[id],
      distance: 1 - score,  // Convert similarity score to distance
    }));
  }

  async save(): Promise<void> {
    const enc = new TextEncoder();
    await this.persistence.write('manifest.json', enc.encode(JSON.stringify(this.manifest, null, 2)));
    await this.persistence.write(this.manifest.segmentsFile, enc.encode(JSON.stringify(this.segments, null, 2)));

    for (const [id, index] of this.indexes) {
      // Serialize HNSW index to JSON
      const json = index.toJSON();
      const jsonString = JSON.stringify(json);
      const buffer = enc.encode(jsonString);
      await this.persistence.write(this.manifest.indexFiles[id], buffer);
    }
  }
}
