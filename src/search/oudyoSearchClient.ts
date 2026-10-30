import { LyricsSearchContext, SearchContext, type SearchOptions } from "./searchContext";
import type { OudyoClient, SearchResponse, TokenChunk } from "../client";
import type { Candidate, Hit, LyricsTokens, SearchResult } from "./types";
import type { EmbeddingModel } from "../client";
import { parseSpaceId, spaceId } from "./spaceId";
import { flattenNGrams } from "./flattenNGrams";
import type { PersistenceAdapter } from "./persistenceAdapter";
import { ScopedPersistenceAdapter } from "./persistenceAdapter";
import { getLogger } from "./logger";

export class OudyoSearchClient {
  private registries: Map<string, SearchContext> = new Map<string, SearchContext>();

  constructor(private apiClient: OudyoClient) {}

  initialize(models: EmbeddingModel[]) {
    for (const model of models) {
      const key = spaceId(model);
      const context = this.registries.get(key);
      if (!context) {
        this.registries.set(
          key,
          model.mode === "search_by_lyrics"
            ? new LyricsSearchContext({ version: model.version })
            : new SearchContext({ version: model.version }),
        );
      }
    }
  }

  setApiClient(apiClient: OudyoClient) {
    this.apiClient = apiClient;
  }

  async indexFile(
    blob: Blob,
    path: string,
    models: EmbeddingModel[],
    onComplete?: (path: string, numChunks: number, skipped: boolean) => void,
    jobOptions?: { intervalMs?: number; timeoutMs?: number; maxIntervalMs?: number },
  ) {
    const missingModels = this.missingModels(path, models);
    let skipped = false;
    if (missingModels.length === 0) {
      onComplete?.(path, 0, true);
      return;
    } else if (missingModels.length < models.length) {
      skipped = true;
    }
    const indexResponse = await this.apiClient.indexAudio(blob, missingModels);
    const embeddingResponse = await this.apiClient.waitForJob(indexResponse.id, {
      intervalMs: jobOptions?.intervalMs ?? 3000,
      // 5 minutes by default: cold-starting a compute worker (e.g. a Runpod
      // instance) can take significantly longer than a warm job, and this
      // default is independent from OudyoClient's own jobTimeoutMs so that
      // indexing always gets a generous budget regardless of client config.
      timeoutMs: jobOptions?.timeoutMs ?? 300_000,
      maxIntervalMs: jobOptions?.maxIntervalMs ?? 10000,
    });

    let numChunks = 0;
    for (const embedding of embeddingResponse.embeddings) {
      const key = spaceId(embedding.model);
      const context = this.registries.get(key);
      if (!context) {
        continue;
      }

      for (const chunk of embedding.chunks) {
        await context.registry.create(
          path,
          1000 * chunk.start,
          1000 * embeddingResponse.chunkDuration,
          {
            vector: chunk.vector,
            lyricsTokens: this.unifyTokens(chunk.tokens),
          },
        );
      }
      numChunks += embedding.chunks.length;
    }
    onComplete?.(path, numChunks, skipped);
  }

  listFiles(model: EmbeddingModel): string[] {
    const context = this.registries.get(spaceId(model));
    if (!context) throw new Error(`No indexing for ${spaceId(model)}.`);
    return context.registry.listFiles();
  }

  countChunks(model: EmbeddingModel): number {
    const context = this.registries.get(spaceId(model));
    if (!context) throw new Error(`No indexing for ${spaceId(model)}.`);
    return context.registry.list().length;
  }

  async search(
    model: EmbeddingModel,
    query: string | Blob,
    options?: SearchOptions,
  ): Promise<SearchResult> {
    const context = this.registries.get(spaceId(model));
    if (!context) throw new Error(`No indexing for ${spaceId(model)}.`);

    let queryResponse: SearchResponse;
    if (model.mode === "search_by_example") {
      if (!(query instanceof Blob)) {
        throw new Error("Mode search_by_example should come with a Blob query");
      }
      queryResponse = await this.apiClient.searchByAudio(query, model);
    } else {
      if (typeof query !== "string") {
        throw new Error(`Mode ${model.mode} should come with a string query`);
      }
      queryResponse = await this.apiClient.searchByText(query, model);
    }

    const searchQuery = {
      vector: queryResponse.embedding.vector,
      tokens: this.unifyTokens(queryResponse.embedding.tokens),
    };
    const hits = await context.search(searchQuery, { numCandidates: options?.numCandidates || 25 });

    const aggregator = new Map<string, Candidate>();
    for (const hit of hits) {
      const doc = context.registry.get(hit.id);
      if (doc === undefined) continue;
      const record = aggregator.get(doc.filePath);
      if (record === undefined) {
        aggregator.set(doc.filePath, {
          filePath: doc.filePath,
          hits: [{ offsetMs: doc.offsetMs, score: hit.score }],
        });
      } else {
        record.hits.push({ offsetMs: doc.offsetMs, score: hit.score });
        aggregator.set(doc.filePath, record);
      }
    }
    const maxScore = (candidate: Candidate) =>
      Math.max(...candidate.hits.map((hit: Hit) => hit.score));
    const candidates = Array.from(aggregator.values()).sort((a, b) => maxScore(b) - maxScore(a));
    return { id: queryResponse.id, candidates };
  }

  async removeDirectory(dir: string, remainingWatchedDirs: string[]): Promise<string[]> {
    const removed = new Set<string>();
    for (const context of this.registries.values()) {
      const removedPaths = context.registry.removeByPathPrefix(dir, remainingWatchedDirs);
      if (removedPaths.length > 0) {
        removedPaths.forEach((path) => removed.add(path));
        await context.rebuildIndexes();
      }
    }
    return [...removed];
  }

  async save(persistenceAdapter: PersistenceAdapter) {
    for (const [key, context] of this.registries.entries()) {
      const scopedPersistenceAdapter = new ScopedPersistenceAdapter(persistenceAdapter, key);
      await context.registry.save(scopedPersistenceAdapter);
    }

    const manifest = {
      formatVersion: "1",
      spaceIds: Array.from(this.registries.keys()),
    };
    const json = JSON.stringify(manifest);
    const data = new TextEncoder().encode(json);
    await persistenceAdapter.write("manifest.json", data);
  }

  async load(persistenceAdapter: PersistenceAdapter) {
    const data = await persistenceAdapter.read("manifest.json");
    if (!data) {
      getLogger().error("Could not find manifest.json");
      return;
    }
    const json = new TextDecoder().decode(data);
    const manifest = JSON.parse(json);
    if (manifest.formatVersion !== "1") {
      throw new Error("Invalid manifest format");
    }

    for (const key of manifest.spaceIds) {
      const scopedPersistenceAdapter = new ScopedPersistenceAdapter(persistenceAdapter, key);
      const model = parseSpaceId(key);

      if (!this.registries.has(key)) {
        if (model.mode === "search_by_lyrics") {
          this.registries.set(key, new LyricsSearchContext({ version: model.version }));
        } else {
          this.registries.set(key, new SearchContext({ version: model.version }));
        }
      }

      const context = this.registries.get(key);
      if (!context) {
        throw new Error(`Context for ${key} does not exist although it was created.`);
      }
      await context.registry.load(scopedPersistenceAdapter);
    }
  }

  private unifyTokens(tokens: TokenChunk | undefined | null): LyricsTokens | undefined {
    if (tokens) {
      return {
        graphemes: tokens.graphemes,
        phonemes: tokens.phonemes,
        phonemeNGrams: flattenNGrams(tokens.phonemeNGrams),
      };
    }
    return undefined;
  }

  missingModels(filePath: string, models: EmbeddingModel[]): EmbeddingModel[] {
    return models.filter((model) => {
      const context = this.registries.get(spaceId(model));
      return !context || !context.registry.hasFile(filePath);
    });
  }
}
