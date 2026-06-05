import fs from  'node:fs/promises';
import nodePath from 'node:path';

export interface PersistenceAdapter {
  read(path: string): Promise<Uint8Array | null>;  // null if file does not exist
  write(path: string, data: Uint8Array): Promise<void>;
  exists(path: string): Promise<boolean>;
  join(...segments: string[]): string;
  /** Resolve a relative path to an absolute path for direct file operations (e.g., usearch index files) */
  resolve(path: string): string;
}

export class NodeFsPersistence implements PersistenceAdapter {
  constructor(private readonly baseDir: string) {}

  async read(path: string) : Promise<Uint8Array | null>{
    const full = this.join(this.baseDir, path);
    try {
      return new Uint8Array(await fs.readFile(full));
    } catch (e: any) {
      if (e.code === 'ENOENT') return null;
      throw e;
    }
  }

  async write(path: string, data: Uint8Array): Promise<void> {
    const full = this.join(this.baseDir, path);
    await fs.mkdir(nodePath.dirname(full), { recursive: true });
    await fs.writeFile(full, data);
  }

  async exists(path: string): Promise<boolean> {
    return fs.access(this.join(this.baseDir, path))
      .then(() => true)
      .catch(() => false);
  }

  join(...segments: string[]) : string {
    return nodePath.join(...segments);
  }

  resolve(path: string): string {
    return this.join(this.baseDir, path);
  }
}
