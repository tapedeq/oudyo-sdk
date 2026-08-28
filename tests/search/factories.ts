import { Factory } from "fishery";
import { type SearchEmbedding, type ChunkEmbedding, type EmbeddingMode, type EmbeddingResponse, type EmbeddingsWithModel, type SearchResponse } from "../../src/client";

export const embeddingResponseFactory = Factory.define<EmbeddingResponse, {mode?: EmbeddingMode}>(({ params, transientParams }) => {
  return {
    status: params.status || "success",
    totalMinutes: 2,
    chunkDuration: 10,
    embeddings: [
      embeddingsWithModelFactory.build({
      model: {
          mode: transientParams?.mode || "search_by_description",
          version: "1"
        }
      })
    ]
  }
});

export const searchResponseFactory = Factory.define<SearchResponse,{mode?: EmbeddingMode, idx?: number}>(({ sequence, transientParams }) => {
  return {
    id: `${sequence}`,
    embedding: searchEmbeddingFactory.build({}, { transient: transientParams })
  }
})

export const searchEmbeddingFactory = Factory.define<SearchEmbedding,{mode?: EmbeddingMode, idx?: number}>(( { transientParams }) => {
  const vector = makeVector(transientParams?.idx || 0);
  return {
    vector,
    model: { mode: transientParams?.mode || "search_by_description", version: "1"},
    tokens: null
  }
})

export const embeddingsWithModelFactory = Factory.define<EmbeddingsWithModel>(() => ({
  model: { mode: "search_by_description", version: "1" },
  chunks: chunkEmbeddingFactory.buildList(5)
}))

export const chunkEmbeddingFactory = Factory.define<ChunkEmbedding>(({ sequence }) => {
  return {
    start: sequence * 5,
    vector: makeVector(sequence),
    tokens: null,
  }
})

export const makeVector = (idx: number) => [Math.cos(idx), Math.sin(idx), -Math.cos(idx), -Math.sin(idx)]
export const makeTokens = (idx: number) => {
  const alphabet = "abcdefghijklmnopqrstuvwxyz";
  const n = alphabet.length;

  return {
    graphemes: [alphabet[idx % n], alphabet[(idx+1) % n], alphabet[(idx+2) % n], alphabet[(idx+3) % n]],
    phonemes: [alphabet[idx % n], alphabet[(idx+1) % n], alphabet[(idx+2) % n], alphabet[(idx+3) % n]],
    phonemeNGrams: [
      [alphabet[idx % n], alphabet[(idx+1) % n], alphabet[(idx+2) % n]],
      [alphabet[(idx+1) % n], alphabet[(idx+2) % n], alphabet[(idx+3) % n]]
    ]
  }
}
