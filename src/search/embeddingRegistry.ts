import type { AudioSegment, DataFields, Document, Index } from "./types";

import { sleep } from "./utils";
import type { PersistenceAdapter } from "./persistenceAdapter";
import { getLogger } from "./logger";

export class EmbeddingRegistry {
  private documents: Map<string, Document> = new Map<string, Document>();
  private filePaths: Set<string> = new Set<string>();
  private listeners: Index[] = [];

  async create(filePath: string, offsetMs: number, durationMs: number, fields: DataFields) {
    const allOk = this.listeners.map((l) => l.check(fields)).reduce((a, b) => a && b);
    if (!allOk) {
      // Early return: Not all listeners accept this document
      return;
    }

    const id = crypto.randomUUID();
    const doc = { filePath, offsetMs, durationMs, fields };
    this.documents.set(id, doc);
    this.filePaths.add(filePath);
    await Promise.all(this.listeners.map((l) => Promise.resolve(l.notify(id, doc))));
  }

  get(id: string): Document | undefined {
    return this.documents.get(id);
  }

  list(): AudioSegment[] {
    return Array.from(this.documents.values()).map((doc: Document) => ({
      filePath: doc.filePath,
      offsetMs: doc.offsetMs,
      durationMs: doc.durationMs,
    }));
  }

  listFiles(): string[] {
    return [...this.filePaths];
  }

  hasFile(filePath: string): boolean {
    return this.filePaths.has(filePath);
  }

  register(index: Index) {
    this.listeners.push(index);
  }

  clearListeners() {
    this.listeners = [];
  }

  removeByPathPrefix(prefix: string, keepPrefixes: string[]): string[] {
    const removed: string[] = [];
    for (const [id, doc] of this.documents.entries()) {
      if (
        isUnderPath(doc.filePath, prefix) &&
        !keepPrefixes.some((keep) => isUnderPath(doc.filePath, keep))
      ) {
        this.documents.delete(id);
        removed.push(doc.filePath);
      }
    }
    this.filePaths = new Set(Array.from(this.documents.values(), (doc) => doc.filePath));
    return [...new Set(removed)];
  }

  async reindexAll() {
    for (const entry of this.documents.entries()) {
      for (const idx of this.listeners) {
        await idx.notify(...entry);
        await sleep(0); // To allow other processes
      }
    }
  }

  async save(persistanceAdapter: PersistenceAdapter) {
    const entries = Array.from(this.documents.entries());
    const json = JSON.stringify(entries);
    const data = new TextEncoder().encode(json);
    await persistanceAdapter.write("documents.json", data);
  }

  async load(persistanceAdapter: PersistenceAdapter) {
    const bytes = await persistanceAdapter.read("documents.json");
    if (bytes === null) {
      getLogger().error("Attempting to load non-existent index");
      return;
    }
    const json = new TextDecoder().decode(bytes);
    const entries: [string, Document][] = await JSON.parse(json);
    this.documents = new Map(entries);
    this.filePaths = new Set(entries.map(([, d]) => d.filePath));

    await this.reindexAll();
  }
}

function isUnderPath(filePath: string, prefix: string): boolean {
  if (!filePath.startsWith(prefix)) return false;
  const next = filePath[prefix.length];
  return next === "/" || next === "\\";
}
