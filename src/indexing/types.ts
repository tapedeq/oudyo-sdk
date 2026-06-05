import type { EmbeddingModel } from '../client';

export interface AudioSegment {
  segmentId: string;    // uuid, stable forever
  filePath: string;     // as supplied by the called; SDK does not touch this
  offsetSec: number;    // start of te embedded chunk in the file
  durationSec: number;  // duratin of the embedded chunk
  model: EmbeddingModel;
  vectorIndex: number;
}

export interface IndexManifest {
  version: '1';
  chunkDurationSec: number;
  spaces: EmbeddingModel[];    // one entry per (mode, version) pair
  segmentsFile: string;     // reletive path `segments.json`
  indexFiles: Record<string, string>  // spaceId(model) -> usearch <spaceId>
}

export interface IndexingResult {
  filePath: string;
  segmentsAdded: number;
  skipped: boolean;
}

