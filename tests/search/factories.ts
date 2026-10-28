import { Factory } from "fishery";
import {
  type SearchEmbedding,
  type ChunkEmbedding,
  type EmbeddingMode,
  type EmbeddingResponse,
  type EmbeddingsWithModel,
  type SearchResponse,
} from "../../src/client";

export const embeddingResponseFactory = Factory.define<
  EmbeddingResponse,
  { mode?: EmbeddingMode; hasTokens?: boolean }
>(({ params, transientParams }) => {
  return {
    status: params.status || "success",
    totalMinutes: 2,
    chunkDuration: 10,
    embeddings: [
      embeddingsWithModelFactory.build(
        {},
        {
          transient: {
            mode: transientParams?.mode || "search_by_description",
            hasTokens: transientParams?.hasTokens,
          },
        },
      ),
    ],
  };
});

export const searchResponseFactory = Factory.define<
  SearchResponse,
  { mode?: EmbeddingMode; idx?: number }
>(({ sequence, transientParams }) => {
  return {
    id: `${sequence}`,
    embedding: searchEmbeddingFactory.build({}, { transient: transientParams }),
  };
});

export const searchEmbeddingFactory = Factory.define<
  SearchEmbedding,
  { mode?: EmbeddingMode; idx?: number; hasTokens?: boolean }
>(({ transientParams }) => {
  const vector = makeVector(transientParams?.idx || 0);
  return {
    vector,
    model: { mode: transientParams?.mode || "search_by_description", version: "1" },
    tokens: transientParams?.hasTokens ? makeTokens(transientParams?.idx || 0) : null,
  };
});

export const embeddingsWithModelFactory = Factory.define<
  EmbeddingsWithModel,
  { mode?: EmbeddingMode; hasTokens?: boolean }
>(({ transientParams }) => ({
  model: { mode: transientParams?.mode || "search_by_description", version: "1" },
  chunks: chunkEmbeddingFactory.buildList(
    5,
    {},
    { transient: { hasTokens: transientParams?.hasTokens } },
  ),
}));

export const chunkEmbeddingFactory = Factory.define<ChunkEmbedding, { hasTokens?: boolean }>(
  ({ sequence, transientParams }) => {
    return {
      start: sequence * 5,
      vector: makeVector(sequence),
      tokens: transientParams?.hasTokens ? makeTokens(sequence) : null,
    };
  },
);

export const makeVector = (idx: number) => [
  Math.cos(idx),
  Math.sin(idx),
  -Math.cos(idx),
  -Math.sin(idx),
];
export const makeTokens = (idx: number) => {
  const alphabet = "abcdefghijklmnopqrstuvwxyz";
  const n = alphabet.length;

  return {
    graphemes: [
      alphabet[idx % n],
      alphabet[(idx + 1) % n],
      alphabet[(idx + 2) % n],
      alphabet[(idx + 3) % n],
    ],
    phonemes: [
      alphabet[idx % n],
      alphabet[(idx + 1) % n],
      alphabet[(idx + 2) % n],
      alphabet[(idx + 3) % n],
    ],
    phonemeNGrams: [
      [alphabet[idx % n], alphabet[(idx + 1) % n], alphabet[(idx + 2) % n]],
      [alphabet[(idx + 1) % n], alphabet[(idx + 2) % n], alphabet[(idx + 3) % n]],
    ],
  };
};
