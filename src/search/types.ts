export interface Hit {
  offsetMs: number;
  score: number;
}

export interface SearchResult {
  id: string;
  candidates: Candidate[];
}

export interface SearchQuery {
  vector?: number[];
  tokens?: LyricsTokens;
}

export interface Candidate {
  filePath: string;
  hits: Hit[];
}

export interface AudioSegment {
  filePath: string;
  offsetMs: number;
  durationMs: number;
}

export interface Document extends AudioSegment {
  fields: DataFields;
}

export interface DataFields {
  vector: number[];
  lyricsTokens?: LyricsTokens;
}

export interface LyricsTokens {
  graphemes: string[];
  phonemes: string[];
  phonemeNGrams: string[];
}

export interface RankedHit {
  id: string;
  score: number;
}

export interface Index {
  notify: (id: string, doc: Document) => void | Promise<void>;
  search: (query: SearchQuery, k: number) => RankedHit[] | Promise<RankedHit[]>;
  check: (fields: DataFields) => boolean;
}
