import type { PersistenceAdapter } from './persistence';

/**
 * Configurable BM25 parameters. Defaults match common Lucene/Elasticsearch
 * defaults (k1 = 1.2, b = 0.75).
 */
export interface BM25Params {
  /** Term-frequency saturation. Default 1.2. */
  k1?: number;
  /** Length normalization. Default 0.75. */
  b?: number;
}

/** A single ranked search result. */
export interface BM25Hit {
  id: string;
  score: number;
}

/**
 * JSON serialization shape for a `BM25Index`. `docIds`/`docLengths`/posting
 * doc indices are always a compact `0..n-1` range with no gaps, even if the
 * source index has had documents removed.
 */
export interface BM25IndexJSON {
  k1: number;
  b: number;
  /** docIndex -> original document id */
  docIds: string[];
  /** docIndex -> token count for that document */
  docLengths: number[];
  /** term -> list of [docIndex, termFrequency] postings for that term */
  postings: Array<[string, Array<[number, number]>]>;
}

/**
 * Pure, no-tokenizer BM25 inverted index over pre-tokenized `string[]`
 * input. Tokens are indexed as opaque atomic strings — no lowercasing,
 * stemming, splitting, or other normalization is performed by the index
 * itself. Scoring uses the standard Robertson–Sparck-Jones BM25
 * formulation.
 */
export class BM25Index {
  private readonly k1: number;
  private readonly b: number;

  // doc id -> (term -> term frequency in that doc)
  private docTermFreqs = new Map<string, Map<string, number>>();
  // doc id -> token count
  private docLengths = new Map<string, number>();
  // term -> (doc id -> term frequency)
  private postings = new Map<string, Map<string, number>>();
  private totalDocLength = 0;

  constructor(params: BM25Params = {}) {
    this.k1 = params.k1 ?? 1.2;
    this.b = params.b ?? 0.75;
  }

  /** Number of documents currently in the index. */
  get size(): number {
    return this.docTermFreqs.size;
  }

  /** Whether a document with this id is currently in the index. */
  has(id: string): boolean {
    return this.docTermFreqs.has(id);
  }

  /**
   * Add (or replace) a document. Tokens are indexed as opaque atomic
   * strings, unmodified. Calling `addDocument` again with the same `id`
   * replaces the previous document's tokens rather than merging them.
   */
  addDocument(id: string, tokens: string[]): void {
    if (this.docTermFreqs.has(id)) {
      this.removeDocument(id);
    }

    const termFreqs = new Map<string, number>();
    for (const token of tokens) {
      termFreqs.set(token, (termFreqs.get(token) ?? 0) + 1);
    }

    this.docTermFreqs.set(id, termFreqs);
    this.docLengths.set(id, tokens.length);
    this.totalDocLength += tokens.length;

    for (const [term, tf] of termFreqs) {
      let postingList = this.postings.get(term);
      if (!postingList) {
        postingList = new Map();
        this.postings.set(term, postingList);
      }
      postingList.set(id, tf);
    }
  }

  /**
   * Remove a previously-added document by id, without rebuilding the
   * index. Returns `true` if a document was removed, `false` if no
   * document with that id was present.
   */
  removeDocument(id: string): boolean {
    const termFreqs = this.docTermFreqs.get(id);
    if (!termFreqs) return false;

    for (const term of termFreqs.keys()) {
      const postingList = this.postings.get(term);
      if (postingList) {
        postingList.delete(id);
        if (postingList.size === 0) {
          this.postings.delete(term);
        }
      }
    }

    this.totalDocLength -= this.docLengths.get(id)!;
    this.docTermFreqs.delete(id);
    this.docLengths.delete(id);
    return true;
  }

  /**
   * Score documents against a query of pre-tokenized terms, using
   * Robertson–Sparck-Jones BM25 with IDF smoothing. Returns hits sorted by
   * descending score (best match first). Terms with non-positive IDF
   * contribute nothing to any document's score.
   */
  search(queryTokens: string[], options?: { limit?: number }): BM25Hit[] {
    const N = this.size;
    if (N === 0 || queryTokens.length === 0) return [];

    const avgdl = this.totalDocLength / N;
    const scores = new Map<string, number>();
    const uniqueTerms = new Set(queryTokens);

    for (const term of uniqueTerms) {
      const postingList = this.postings.get(term);
      if (!postingList) continue;

      const n = postingList.size;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      if (idf <= 0) continue;

      for (const [docId, tf] of postingList) {
        const docLength = this.docLengths.get(docId)!;
        const numerator = tf * (this.k1 + 1);
        const denominator = tf + this.k1 * (1 - this.b + (this.b * docLength) / avgdl);
        const score = idf * (numerator / denominator);
        scores.set(docId, (scores.get(docId) ?? 0) + score);
      }
    }

    const hits = Array.from(scores.entries(), ([id, score]) => ({ id, score }));
    hits.sort((a, b) => b.score - a.score);

    return options?.limit !== undefined ? hits.slice(0, options.limit) : hits;
  }

  /**
   * Serialize to a compact, self-contained JSON shape. Document indices are
   * renumbered to a gapless `0..n-1` range, discarding any gaps left by
   * removed documents.
   */
  toJSON(): BM25IndexJSON {
    const docIds = Array.from(this.docTermFreqs.keys());
    const idToIndex = new Map(docIds.map((id, index) => [id, index]));
    const docLengths = docIds.map(id => this.docLengths.get(id)!);

    const postings: Array<[string, Array<[number, number]>]> = [];
    for (const [term, postingList] of this.postings) {
      const entries: Array<[number, number]> = [];
      for (const [id, tf] of postingList) {
        entries.push([idToIndex.get(id)!, tf]);
      }
      postings.push([term, entries]);
    }

    return { k1: this.k1, b: this.b, docIds, docLengths, postings };
  }

  /** Reconstruct a `BM25Index` from `toJSON()` output. */
  static fromJSON(json: BM25IndexJSON): BM25Index {
    const index = new BM25Index({ k1: json.k1, b: json.b });

    for (let i = 0; i < json.docIds.length; i++) {
      const id = json.docIds[i];
      const length = json.docLengths[i];
      index.docTermFreqs.set(id, new Map());
      index.docLengths.set(id, length);
      index.totalDocLength += length;
    }

    for (const [term, entries] of json.postings) {
      const postingList = new Map<string, number>();
      for (const [docIndex, tf] of entries) {
        const id = json.docIds[docIndex];
        postingList.set(id, tf);
        index.docTermFreqs.get(id)!.set(term, tf);
      }
      index.postings.set(term, postingList);
    }

    return index;
  }
}

/**
 * Control character used to join a phoneme n-gram's constituent phonemes
 * into a single opaque token. Not expected to occur inside phoneme
 * strings.
 */
const NGRAM_JOIN_CHAR = '\u0000';

/**
 * Flatten phoneme n-gram data (`string[][]`, one inner array per n-gram)
 * into opaque `string[]` tokens suitable for `BM25Index.addDocument()`.
 * Each n-gram's constituent phonemes are joined with a control character.
 */
export function flattenNGrams(ngrams: string[][]): string[] {
  return ngrams.map(ngram => ngram.join(NGRAM_JOIN_CHAR));
}

/** The three independent lyric term-spaces indexed by BM25. */
export type LyricSpace = 'grapheme' | 'phoneme' | 'phonemeNGram';

const LYRIC_SPACES: LyricSpace[] = ['grapheme', 'phoneme', 'phonemeNGram'];

/** Grouping of the three independent per-space BM25 indices. */
export type LyricIndices = Record<LyricSpace, BM25Index>;

/** Create a fresh, empty set of the three per-space lyric indices. */
export function createLyricIndices(params?: BM25Params): LyricIndices {
  return {
    grapheme: new BM25Index(params),
    phoneme: new BM25Index(params),
    phonemeNGram: new BM25Index(params),
  };
}

function lyricIndexFileName(space: LyricSpace): string {
  return `bm25_${space}.json`;
}

/**
 * Persist all three lyric spaces via `PersistenceAdapter`, one JSON blob
 * per space. No HNSW-style manifest is written or required.
 */
export async function saveLyricIndices(
  indices: LyricIndices,
  persistence: PersistenceAdapter,
): Promise<void> {
  const enc = new TextEncoder();
  for (const space of LYRIC_SPACES) {
    const json = indices[space].toJSON();
    await persistence.write(lyricIndexFileName(space), enc.encode(JSON.stringify(json)));
  }
}

/**
 * Restore the three lyric spaces via `PersistenceAdapter`. A space with no
 * persisted file yet is returned as a fresh, empty `BM25Index`.
 */
export async function loadLyricIndices(
  persistence: PersistenceAdapter,
  params?: BM25Params,
): Promise<LyricIndices> {
  const indices = createLyricIndices(params);
  for (const space of LYRIC_SPACES) {
    const buffer = await persistence.read(lyricIndexFileName(space));
    if (buffer) {
      const json = JSON.parse(new TextDecoder().decode(buffer)) as BM25IndexJSON;
      indices[space] = BM25Index.fromJSON(json);
    }
  }
  return indices;
}
