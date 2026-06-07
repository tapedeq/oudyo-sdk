import type { EmbeddingModel } from '../client';

export interface AudioSegment {
  segmentId: string;    // uuid, stable forever
  filePath: string;     // as supplied by the caller; SDK does not touch this
  offsetSec: number;    // start of the embedded chunk in the file
  durationSec: number;  // duration of the embedded chunk
  model: EmbeddingModel;
  vectorIndex: number;
}

export interface IndexStoreConfig {
  maxElements?: number;      // default: 100000
  M?: number;                // default: 16
  efConstruction?: number;   // default: 200
  efSearch?: number;         // default: 50
}

export interface IndexManifest {
  version: '1';
  chunkDurationSec: number;
  spaces: EmbeddingModel[];    // one entry per (mode, version) pair
  segmentsFile: string;     // relative path `segments.json`
  indexFiles: Record<string, string>  // spaceId(model) -> hnsw index file
  maxElements: number;
  M: number;
  efConstruction: number;
  efSearch: number;
}

export interface IndexingResult {
  filePath: string;
  segmentsAdded: number;
  skipped: boolean;
}

