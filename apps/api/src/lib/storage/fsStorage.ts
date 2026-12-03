import { randomUUID } from 'node:crypto';
import { mkdir, open, readdir, readFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { deriveKey, signToken, verifyToken } from '../crypto';
import { assertSafeKey, type ObjectStorage, type StoredObject, type UploadTarget } from './storage';

export interface FsUploadGrant {
  key: string;
  contentType: string;
  maxBytes: number;
  exp: number;
}

/** The storage folder itself cannot be used: wrong path, read-only, or a disk that is not there. */
export class StorageUnavailableError extends Error {
  constructor(root: string, cause: unknown) {
    super(
      `The upload folder ${root} cannot be written to: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
    this.name = 'StorageUnavailableError';
  }
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && (error as NodeJS.ErrnoException).code === 'ENOENT';
}

/**
 * Writes the whole file or none of it: the bytes go to a temporary name, are flushed to the
 * disk, and only then take the real name. A crash or a full disk part-way leaves the previous
 * file (or no file) in place, never a truncated one.
 */
async function writeWhole(file: string, data: Buffer | string): Promise<void> {
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    const handle = await open(temporary, 'w');
    try {
      await handle.writeFile(data);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temporary, file);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

/**
 * Filesystem storage: development, and production on a persistent disk (ADR 044). Uploads go to
 * an API route authorised by a signed, expiring grant — the same shape as an S3 presigned PUT,
 * so the client code path is identical.
 */
export class FsStorage implements ObjectStorage {
  readonly kind = 'fs' as const;
  private readonly grantKey: Buffer;

  constructor(
    private readonly root: string,
    sessionSecret: string,
  ) {
    this.grantKey = deriveKey(sessionSecret, 'fs-upload');
  }

  private filePath(key: string): string {
    assertSafeKey(key);
    return path.join(this.root, ...key.split('/'));
  }

  /**
   * Proves the folder takes a write, so a deployment whose disk is missing or read-only stops
   * at boot with the reason rather than at somebody's first upload.
   */
  async assertWritable(): Promise<void> {
    const probe = path.join(this.root, `.write-check-${randomUUID()}`);
    try {
      await mkdir(this.root, { recursive: true });
      await writeWhole(probe, 'ok');
      await rm(probe, { force: true });
    } catch (error) {
      throw new StorageUnavailableError(this.root, error);
    }
  }

  async createUploadTarget(key: string, contentType: string, maxBytes: number): Promise<UploadTarget> {
    assertSafeKey(key);
    const grant = signToken<FsUploadGrant>(this.grantKey, {
      key,
      contentType,
      maxBytes,
      exp: Date.now() + 10 * 60_000,
    });
    return { key, url: `/api/uploads/${grant}`, method: 'PUT', headers: { 'content-type': contentType } };
  }

  verifyGrant(token: string): FsUploadGrant | null {
    return verifyToken<FsUploadGrant>(this.grantKey, token);
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    const file = this.filePath(key);
    await mkdir(path.dirname(file), { recursive: true });
    // The description first: a body is then never on disk without it, and a description whose
    // body never arrived reads as "no such object".
    await writeWhole(`${file}.meta.json`, JSON.stringify({ contentType }));
    await writeWhole(file, body);
  }

  /** Null only when the object is not there. A disk that cannot be read is an error, not a 404. */
  async get(key: string): Promise<StoredObject | null> {
    const file = this.filePath(key);
    let body: Buffer;
    let meta: string;
    try {
      [body, meta] = await Promise.all([readFile(file), readFile(`${file}.meta.json`, 'utf8')]);
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
    const contentType = (JSON.parse(meta) as { contentType?: unknown }).contentType;
    if (typeof contentType !== 'string') throw new Error(`Stored object ${key} has no content type.`);
    return { body, contentType };
  }

  /**
   * Every finished file under the root, as `/`-separated paths in a stable order, for the
   * backup. A write still in progress (its temporary name) is not a file yet.
   */
  async listFiles(): Promise<Array<{ path: string; bytes: number }>> {
    let entries;
    try {
      entries = await readdir(this.root, { recursive: true, withFileTypes: true });
    } catch (error) {
      if (isMissing(error)) return [];
      throw error;
    }
    const files: Array<{ path: string; bytes: number }> = [];
    for (const entry of entries) {
      if (!entry.isFile() || entry.name.endsWith('.tmp') || entry.name.startsWith('.write-check-')) continue;
      const absolute = path.join(entry.parentPath, entry.name);
      try {
        const { size } = await stat(absolute);
        files.push({ path: path.relative(this.root, absolute).split(path.sep).join('/'), bytes: size });
      } catch (error) {
        // Removed between the listing and the look: not there, so not listed.
        if (!isMissing(error)) throw error;
      }
    }
    return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  }

  /** One file exactly as it lies on disk, body or description, for the backup. Null if absent. */
  async readStoredFile(relativePath: string): Promise<Buffer | null> {
    let file: string;
    try {
      file = this.filePath(relativePath);
    } catch {
      return null;
    }
    try {
      return await readFile(file);
    } catch (error) {
      const code = error instanceof Error ? (error as NodeJS.ErrnoException).code : undefined;
      if (code === 'ENOENT' || code === 'EISDIR' || code === 'ENOTDIR') return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    const file = this.filePath(key);
    await rm(file, { force: true });
    await rm(`${file}.meta.json`, { force: true });
  }
}
