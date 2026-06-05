import { Index, MetricKind } from 'usearch';
import type { PersistenceAdapter } from './persistence';
import type { AudioSegment, IndexManifest } from './types';
import type { EmbeddingModel, EmbeddingsWithModel } from '../client';


export const spaceId = (model: EmbeddingModel) : string => `${model.mode}__${model.version}`;

export class IndexStore {
  private segments: AudioSegment[] = [];
  private indexes = new Map<string, Index>();
  private manifest!: IndexManifest;

  private constructor(
    private readonly persistence: PersistenceAdapter,
  ) {}

  static create(persistence: PersistenceAdapter) : IndexStore {
    const store = new IndexStore(persistence);
    store.manifest = {
      version: '1',
      chunkDurationSec: 0,  // Will be filled on the first addEmbeddings call
      spaces: [],
      segmentsFile: 'segments.json',
      indexFiles: {},
    };
    return store;
  }

  static async load(persistence: PersistenceAdapter) : Promise<IndexStore> {
    const store = new IndexStore(persistence);
    const raw = await persistence.read('manifest.json');
    if (!raw) throw new Error('No manifest found. Use IndexStore.create() for a new index.')
    store.manifest = JSON.parse(new TextDecoder().decode(raw));

    const segRaw = await persistence.read(store.manifest.segmentsFile);
    store.segments = segRaw ? JSON.parse(new TextDecoder().decode(segRaw)) : [];

    for (const [id, indexFile] of Object.entries(store.manifest.indexFiles)) {
      const exists = await persistence.exists(indexFile);
      if (exists) {
        // Create a minimal index that will be populated by load()
        // Dimensions don't matter here as load() will override the index state
        const index = new Index(1);
        // usearch requires actual file paths, so we use persistence.resolve to get the full path
        index.load(persistence.resolve(indexFile));
        store.indexes.set(id, index);
      }
    }
    return store;
  }

  /**
   * Add all embeddings for one file, as returned by the API.
   * Called by IndexingPipeline, but could also be called directly.
   */
  addEmbeddings(filePath: string, response: {chunkDurationSec: number, embeddings: EmbeddingsWithModel[] }) : void {
    if (this.manifest.chunkDurationSec === 0) {
      this.manifest.chunkDurationSec = response.chunkDurationSec;
    }

    for (const {model, chunks } of response.embeddings) {
      const id = spaceId(model);
      if (!this.indexes.has(id)) {
        const dim = chunks[0].vector.length;
        this.indexes.set(id, new Index(dim, MetricKind.Cos));
        this.manifest.spaces.push({ mode: model.mode, version: model.version });
        this.manifest.indexFiles[id] = `usearch_${id}.index`;
      }

      const index = this.indexes.get(id)!;
      for (const chunk of chunks) {
        const vectorIndex = this.segments.length;  // monotonically increasing label
        index.add(BigInt(vectorIndex), new Float32Array(chunk.vector));
        this.segments.push({
          segmentId: crypto.randomUUID(),
          filePath,
          offsetSec: chunk.start,
          durationSec: this.manifest.chunkDurationSec,
          model,
          vectorIndex,
        });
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

    const results = index.search(new Float32Array(queryVector), k, 0);
    return Array.from(results.keys).map((label: bigint, i: number) => ({
      segment: this.segments[Number(label)],
      distance: results.distances[i],
    }));
  }

  async save(): Promise<void> {
    const enc = new TextEncoder();
    await this.persistence.write('manifest.json', enc.encode(JSON.stringify(this.manifest, null, 2)));
    await this.persistence.write(this.manifest.segmentsFile, enc.encode(JSON.stringify(this.segments, null, 2)));

    for (const [id, index] of this.indexes) {
      // usearch requires actual file paths, so we use persistence.resolve to get the full path
      index.save(this.persistence.resolve(this.manifest.indexFiles[id]));
    }
  }
}
