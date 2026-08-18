// Public types
export type { AudioSegment, IndexManifest, IndexingResult, OnSegmentCallback } from './types';

// Persistence layer
export type { PersistenceAdapter } from './persistence';
export { NodeFsPersistence } from './persistence';

// Core classes
export { IndexStore, spaceId } from './store';
export { IndexingPipeline } from './pipeline';
export type { IndexingOptions } from './pipeline';

// BM25 lyric indexing
export type { BM25Params, BM25Hit, BM25IndexJSON, LyricSpace, LyricIndices } from './bm25';
export { BM25Index, flattenNGrams, createLyricIndices, saveLyricIndices, loadLyricIndices } from './bm25';

// Reciprocal Rank Fusion
export type { RankedHit } from './rrf';
export { fuse } from './rrf';
