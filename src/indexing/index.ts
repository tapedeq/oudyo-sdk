// Public types
export type { AudioSegment, IndexManifest, IndexingResult } from './types';

// Persistence layer
export type { PersistenceAdapter } from './persistence';
export { NodeFsPersistence } from './persistence';

// Core classes
export { IndexStore, spaceId } from './store';
export { IndexingPipeline } from './pipeline';
export type { IndexingOptions } from './pipeline';
