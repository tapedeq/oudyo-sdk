import { LyricsSearchContext, SearchContext, type SearchOptions } from "./searchContext";
import type { OudyoClient, SearchResponse, TokenChunk } from "../client";
import type { Candidate, Hit, LyricsTokens, SearchResult } from "./types";
import type { EmbeddingModel } from "../client";
import type { PersistenceAdapter } from "../indexing";
import { spaceId } from "./spaceId";
import { flattenNGrams } from "./flattenNGrams";

export class OudyoSearchClient {
  protected registries: Map<string, SearchContext> = new Map<string, SearchContext>();

  constructor(readonly apiClient: OudyoClient) {}

  initialize(models: EmbeddingModel[]) {
    for (const model of models) {
      const key = spaceId(model);
      const context = this.registries.get(key);
      if (!context) {
        this.registries.set(
          key, 
          (
            model.mode == "search_by_lyrics"
            ? new LyricsSearchContext({version: model.version})
            : new SearchContext({version: model.version})
          )
        )
      }
    }
  }

  async indexFile(blob: Blob, path: string, models: EmbeddingModel[], onComplete: (path: string, numChunks: number, skipped: boolean) => void) {
    const missingModels = this.missingModels(path, models);
    let skipped = false;
    if (missingModels.length === 0) {
      onComplete(path, 0, true);
    } else if (missingModels.length < models.length) {
      skipped = true;
    }
    const indexResponse = await this.apiClient.indexAudio(blob, missingModels);
    const embeddingResponse = await this.apiClient.waitForJob(indexResponse.id);

    let numChunks = 0;
    for (const embedding of embeddingResponse.embeddings) {
      const key = spaceId(embedding.model);
      const context = this.registries.get(key);
      if (!context) {
        continue
      }

      for (const chunk of embedding.chunks) {
        await context.registry.create(
          path,
          1000*chunk.start,
          1000*embeddingResponse.chunkDuration,
          {
            vector: chunk.vector,
            lyricsTokens: this.unifyTokens(chunk.tokens),
          }
        )
      }
      numChunks += embedding.chunks.length;
    }
    onComplete(path, numChunks, skipped);
  }

  listFiles(model: EmbeddingModel) : string[] {
    const context = this.registries.get(spaceId(model));
    if (!context)
      throw new Error(`No indexing for ${spaceId(model)}.`)
    return context.registry.listFiles();
  }

  async search(model: EmbeddingModel, query: string | Blob, options: SearchOptions) : Promise<SearchResult> {
    const context = this.registries.get(spaceId(model));
    if (!context)
      throw new Error(`No indexing for ${spaceId(model)}.`)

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
    }
    const hits = await context.search(searchQuery, options);

    const aggregator = new Map<string, Candidate>();
    for (const hit of hits) {
      const doc = context.registry.get(hit.id);
      if (doc === undefined) continue
      const record = aggregator.get(doc.filePath)
      if (record === undefined) {
        aggregator.set(
          doc.filePath,
          {
            filePath: doc.filePath,
            hits: [
              {offsetMs: doc.offsetMs, score: hit.score}
            ]
          }
        )
      } else {
        record.hits.push({offsetMs: doc.offsetMs, score: hit.score});
        aggregator.set(doc.filePath, record);
      }
    }
    const maxScore = (candidate: Candidate) => -Math.max(...candidate.hits.map((hit: Hit) => hit.score));
    const candidates =  Array.from(aggregator.values()).sort(
      (a, b) => maxScore(b) - maxScore(a)
    );
    return { id: queryResponse.id, candidates }
  }

  save(persistenceAdapter: PersistenceAdapter) {
    // TODO: Implement save
  }
  load(persistenceAdapter: PersistenceAdapter) {
    // TODO: implement load
  }

  private unifyTokens(tokens: TokenChunk | undefined | null) : LyricsTokens | undefined {
    if (tokens) {
      return {
        graphemes: tokens.graphemes,
        phonemes: tokens.phonemes,
        phonemeNGrams: flattenNGrams(tokens.phonemeNGrams),
      };
    }
    return undefined;
  }

  private missingModels(filePath: string, models: EmbeddingModel[]): EmbeddingModel[] {
    return models.filter(
      (model) => {
        const context = this.registries.get(spaceId(model));
        return !context || !context.registry.hasFile(filePath);
      }
    )
  }
}
