import fs from "node:fs/promises";
import nodePath from "node:path";

export interface PersistenceAdapter {
  read(path: string): Promise<Uint8Array | null>; // null if file doesn't exist
  write(path: string, data: Uint8Array): Promise<void>;
  exists(path: string): Promise<boolean>;
  join(...segments: string[]): string;
  // resolve relative path to absolute path for direct file operations
  resolve(path: string): string;
}

export class ScopedPersistenceAdapter implements PersistenceAdapter {
  constructor(
    private readonly inner: PersistenceAdapter,
    private readonly prefix: string,
  ) {}
  read(path: string): Promise<Uint8Array | null> {
    return this.inner.read(this.inner.join(this.prefix, path));
  }
  write(path: string, data: Uint8Array): Promise<void> {
    return this.inner.write(this.inner.join(this.prefix, path), data);
  }
  exists(path: string): Promise<boolean> {
    return this.inner.exists(this.inner.join(this.prefix, path));
  }
  join(...segments: string[]): string {
    return this.inner.join(...segments);
  }
  resolve(path: string): string {
    return this.inner.resolve(this.inner.join(this.prefix, path));
  }
}

export class NodeFsPersistence implements PersistenceAdapter {
  constructor(private readonly baseDir: string) {}

  async read(path: string): Promise<Uint8Array | null> {
    const full = this.join(this.baseDir, path);
    try {
      return new Uint8Array(await fs.readFile(full));
    } catch (e: unknown) {
      if (e instanceof Error && (e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }

  async write(path: string, data: Uint8Array): Promise<void> {
    const full = this.join(this.baseDir, path);
    await fs.mkdir(nodePath.dirname(full), { recursive: true });
    await fs.writeFile(full, data);
  }

  async exists(path: string): Promise<boolean> {
    return fs
      .access(this.join(this.baseDir, path))
      .then(() => true)
      .catch(() => false);
  }

  join(...segments: string[]): string {
    return nodePath.join(...segments);
  }

  resolve(path: string): string {
    return this.join(this.baseDir, path);
  }
}
