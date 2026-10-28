import { HNSW } from "hnsw";
import type { DataFields, Document, Index, RankedHit, SearchQuery } from "./types.ts";
import { getLogger } from "./logger";

export interface VectorIndexConfig {
  maxElements?: number;
  M?: number;
  efConstruction?: number;
  efSearch?: number;
}

const DEFAULT_MAX_ELEMENTS = 100_000;
const DEFAULT_M = 16;
const DEFAULT_EF_CONSTRUCTION = 200;
const DEFAULT_EF_SEARCH = 50;

export class VectorIndex implements Index {
  private hnsw: HNSW | null = null;
  // HNSW point labels are numeric and monotonically assigned; this array
  // maps a label (its index) back to the document id it was inserted for.
  private ids: string[] = [];
  private readonly config: Required<VectorIndexConfig>;

  constructor(config?: VectorIndexConfig) {
    this.config = {
      maxElements: config?.maxElements ?? DEFAULT_MAX_ELEMENTS,
      M: config?.M ?? DEFAULT_M,
      efConstruction: config?.efConstruction ?? DEFAULT_EF_CONSTRUCTION,
      efSearch: config?.efSearch ?? DEFAULT_EF_SEARCH,
    };
  }

  check(_fields: DataFields): boolean {
    return true;
  }

  async notify(id: string, doc: Document): Promise<void> {
    const vector = doc.fields?.vector;
    if (!vector) return;

    const currentSize = this.ids.length;
    if (currentSize >= this.config.maxElements) {
      throw new Error(
        `Index full: ${currentSize}/${this.config.maxElements}. Cannot add more vectors.`,
      );
    }
    if (currentSize / this.config.maxElements >= 0.9) {
      getLogger().warn(
        `Index approaching capacity: ${currentSize}/${this.config.maxElements} (${Math.round((currentSize / this.config.maxElements) * 100)}%)`,
      );
    }

    if (!this.hnsw) {
      this.hnsw = new HNSW(
        this.config.M,
        this.config.efConstruction,
        vector.length,
        "cosine",
        this.config.efSearch,
      );
    }

    const label = this.ids.length; // monotonically increasing point label
    this.ids.push(id);
    await this.hnsw.addPoint(label, new Float32Array(vector));
  }

  search(query: SearchQuery, k: number): RankedHit[] {
    if (!this.hnsw || !query.vector) return [];

    const results = this.hnsw.searchKNN(new Float32Array(query.vector), k);
    // HNSW's searchKNN already returns results best-first (highest
    // similarity first); pass id/score through unchanged since fuse()
    // only relies on list order, never raw score magnitude.
    return results.map(({ id, score }) => ({
      id: this.ids[id],
      score,
    }));
  }
}
