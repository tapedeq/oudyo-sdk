import { EmbeddingRegistry } from "./embeddingRegistry";
import { TokenIndex } from "./tokenIndex";
import type { Index, LyricsTokens, RankedHit, SearchQuery } from "./types";
import { VectorIndex } from "./vectorIndex";
import { fuse } from "./rrf";

interface SearchContextOptions {
  weights?: number[];
  version: string;
}

export interface SearchOptions {
  numCandidates?: number;
}

export class SearchContext {
  public registry: EmbeddingRegistry = new EmbeddingRegistry();
  protected indexes: Index[] = [];

  constructor(readonly options: SearchContextOptions) {
    this.initializeIndices();
  }

  /*
   * Need special index logic (e.g. lyrics search)?
   * Override this method
   */
  initializeIndices() {
    const index = new VectorIndex();
    this.registry.register(index);
    this.indexes.push(index);
  }

  async rebuildIndexes() {
    this.registry.clearListeners();
    this.indexes = [];
    this.initializeIndices();
    await this.registry.reindexAll();
  }

  async search(query: SearchQuery, options: SearchOptions): Promise<RankedHit[]> {
    const results = await Promise.all(
      this.indexes.map((idx: Index) =>
        Promise.resolve(idx.search(query, options.numCandidates || 25)),
      ),
    );
    return fuse(results, { weights: this.options.weights, k: 60 }).slice(
      0,
      options.numCandidates || 25,
    );
  }
}

export class LyricsSearchContext extends SearchContext {
  initializeIndices(): void {
    const keys: (keyof LyricsTokens)[] = ["graphemes", "phonemes", "phonemeNGrams"];
    for (const key of keys) {
      const index = new TokenIndex(key);
      this.registry.register(index);
      this.indexes.push(index);
    }
    const index = new VectorIndex();
    this.registry.register(index);
    this.indexes.push(index);

    this.options.weights = [1, 1, 1, 0.4];
  }
}
