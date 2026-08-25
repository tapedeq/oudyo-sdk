import type { Document, Index, LyricsTokens, RankedHit, SearchQuery } from "./types";


export class TokenIndex implements Index {
  constructor(private key: keyof LyricsTokens) {}

  notify (id: string, doc: Document) {
    if (doc.fields.lyricsTokens?.[this.key]) {
      // TODO: add token to bm25 index
    }
  }

  search(query: SearchQuery, k: number) : RankedHit[] {
    // TODO: implement the actual search
  }
}
