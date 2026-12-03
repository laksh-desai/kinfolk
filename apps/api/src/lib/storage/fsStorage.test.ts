import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FsStorage } from './fsStorage';

const SECRET = 'x'.repeat(32);

async function filesUnder(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries.filter((entry) => entry.isFile()).map((entry) => entry.name);
}

describe('FsStorage', () => {
  let root: string;
  let storage: FsStorage;

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'kinfolk-fs-'));
    storage = new FsStorage(root, SECRET);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('returns what was put, with its content type', async () => {
    await storage.put('trees/t1/people/p1/a.webp', Buffer.from('picture'), 'image/webp');
    const object = await storage.get('trees/t1/people/p1/a.webp');
    expect(object?.body.toString()).toBe('picture');
    expect(object?.contentType).toBe('image/webp');
  });

  it('answers null for a key that was never written', async () => {
    expect(await storage.get('trees/t1/missing.webp')).toBeNull();
  });

  it('leaves no temporary files behind after a write', async () => {
    await storage.put('trees/t1/a.pdf', Buffer.from('one'), 'application/pdf');
    expect((await filesUnder(root)).sort()).toEqual(['a.pdf', 'a.pdf.meta.json']);
  });

  it('replaces an object whole: the old body is readable until the new one is complete', async () => {
    await storage.put('trees/t1/a.pdf', Buffer.from('old'), 'application/pdf');
    await storage.put('trees/t1/a.pdf', Buffer.from('new and longer'), 'application/pdf');
    expect((await storage.get('trees/t1/a.pdf'))?.body.toString()).toBe('new and longer');
    expect((await filesUnder(root)).some((name) => name.endsWith('.tmp'))).toBe(false);
  });

  it('treats a body whose write never finished as absent, not as a file', async () => {
    // What a crash between the two renames leaves: the description without the body.
    await mkdir(path.join(root, 'trees', 't1'), { recursive: true });
    await writeFile(path.join(root, 'trees', 't1', 'b.pdf.meta.json'), '{"contentType":"application/pdf"}');
    expect(await storage.get('trees/t1/b.pdf')).toBeNull();
  });

  it('does not report a failing disk as a missing file', async () => {
    // A directory where the file should be reads as EISDIR: a real fault, not "not found".
    await mkdir(path.join(root, 'trees', 't1', 'c.pdf'), { recursive: true });
    await writeFile(path.join(root, 'trees', 't1', 'c.pdf.meta.json'), '{"contentType":"application/pdf"}');
    await expect(storage.get('trees/t1/c.pdf')).rejects.toThrow();
  });

  it('does not report an unreadable description as a missing file', async () => {
    await storage.put('trees/t1/d.pdf', Buffer.from('body'), 'application/pdf');
    await writeFile(path.join(root, 'trees', 't1', 'd.pdf.meta.json'), 'not json');
    await expect(storage.get('trees/t1/d.pdf')).rejects.toThrow();
  });

  it('deletes both files, and deleting again is not an error', async () => {
    await storage.put('trees/t1/e.webp', Buffer.from('x'), 'image/webp');
    await storage.delete('trees/t1/e.webp');
    await storage.delete('trees/t1/e.webp');
    expect(await storage.get('trees/t1/e.webp')).toBeNull();
    expect(await filesUnder(root)).toEqual([]);
  });

  describe('assertWritable', () => {
    it('passes on a folder it can write to, creating it if need be, and leaves nothing behind', async () => {
      const fresh = new FsStorage(path.join(root, 'not', 'yet'), SECRET);
      await fresh.assertWritable();
      expect(await filesUnder(root)).toEqual([]);
    });

    it('names the folder when it cannot be written to', async () => {
      // A file where the folder should be: nothing can be created beneath it.
      const blocked = path.join(root, 'blocked');
      await writeFile(blocked, 'in the way');
      const broken = new FsStorage(path.join(blocked, 'storage'), SECRET);
      await expect(broken.assertWritable()).rejects.toThrow(/blocked/);
      expect(await readFile(blocked, 'utf8')).toBe('in the way');
    });
  });
});
