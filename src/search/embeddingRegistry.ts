import type { PersistenceAdapter } from "../indexing";
import type { AudioSegment, DataFields, Document, Index } from "./types";


export class EmbeddingRegistry {
  private documents: Map<string, Document> = new Map<string, Document>();
  private listeners: Index[] = [];

  async create(filePath: string, offsetMs: number, durationMs: number, fields: DataFields) {
    const id = crypto.randomUUID();
    const doc = {filePath, offsetMs, durationMs, fields};
    this.documents.set(id, doc);
    await Promise.all(this.listeners.map((l) => l.notify(id, doc)));
  };

  get(id: string) : Document | undefined {
    return this.documents.get(id);
  }

  list() : AudioSegment[] {
    return Array.from(this.documents.values()).map(
      (doc: Document) => ({
        filePath: doc.filePath,
        offsetMs: doc.offsetMs,
        durationMs: doc.durationMs,
      })
    )
  }

  listFiles() : string[] {
    const values = Array.from(this.documents.values()).map(
      (doc: Document) => doc.filePath
    );
    return [...new Set(values)];
  }

  hasFile(filePath: string) : boolean {
    return this.listFiles().includes(filePath);
  }

  register(index: Index) {
    this.listeners.push(index);
  }

  save(persistanceAdapter: PersistenceAdapter) {
    // TODO: implement save
  }

  load(persistanceAdapter: PersistenceAdapter) {
    // TODO: implement load
  }
}
