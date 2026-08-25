import type {Document, Index, RankedHit, SearchQuery} from './types.ts';

export class VectorIndex implements Index {
  notify(doc: Document) {
    if (doc.fields?.vector) {
      // TODO: store doc.fields.vector
    }
  }

  search(query: SearchQuery, k: number) : RankedHit[] {
    // TODO: implement the hnsw mechanics here
  }
}
