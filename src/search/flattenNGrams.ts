const NGRAM_JOIN_CHAR = "\u0000";

export function flattenNGrams(ngrams: readonly (readonly string[])[]): string[] {
  return ngrams.map((gram) => gram.join(NGRAM_JOIN_CHAR));
}
