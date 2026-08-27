import { Factory } from "fishery";
import { ChunkEmbedding, EmbeddingResponse, EmbeddingsWithModel } from "../../src/client";
import type { EmbeddingMode } from "../../src/client";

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
