import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from './testApp';

const TOKEN = 'backup-token-that-is-at-least-32-chars-long';
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

/**
 * The off-site backup (ADR 045) reads every stored upload through these two routes. They hand
 * out every client's files, so the only key is a long secret, and without one they do not exist.
 */
describe('backup routes', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext({ envOverrides: { BACKUP_TOKEN: TOKEN } });
    await ctx.storage.put('trees/t1/people/p1/photo.webp', Buffer.from('a picture'), 'image/webp');
    await ctx.storage.put('trees/t1/records/p1/birth.pdf', Buffer.from([0, 1, 2, 250, 255]), 'application/pdf');
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('lists every stored file with its size, descriptions included', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/api/backup/files', headers: bearer(TOKEN) });
    expect(response.statusCode).toBe(200);
    const body = response.json() as { files: Array<{ path: string; bytes: number }>; totalBytes: number };
    expect(body.files).toEqual([
      { path: 'trees/t1/people/p1/photo.webp', bytes: 9 },
      { path: 'trees/t1/people/p1/photo.webp.meta.json', bytes: 28 },
      { path: 'trees/t1/records/p1/birth.pdf', bytes: 5 },
      { path: 'trees/t1/records/p1/birth.pdf.meta.json', bytes: 33 },
    ]);
    expect(body.totalBytes).toBe(75);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('hands back a file byte for byte', async () => {
    const response = await ctx.app.inject({
      method: 'GET',
      url: '/api/backup/files/trees/t1/records/p1/birth.pdf',
      headers: bearer(TOKEN),
    });
    expect(response.statusCode).toBe(200);
    expect([...response.rawPayload]).toEqual([0, 1, 2, 250, 255]);
    expect(response.headers['content-type']).toBe('application/octet-stream');
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('leaves out a write that is still in progress', async () => {
    const dir = path.join(ctx.storageRoot, 'trees', 't1', 'people', 'p1');
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'photo.webp.0b0b.tmp'), 'half');
    const response = await ctx.app.inject({ method: 'GET', url: '/api/backup/files', headers: bearer(TOKEN) });
    const paths = (response.json() as { files: Array<{ path: string }> }).files.map((file) => file.path);
    expect(paths.some((name) => name.endsWith('.tmp'))).toBe(false);
    expect(paths).toHaveLength(4);
  });

  it('does not exist for anyone without the token, signed in or not', async () => {
    for (const url of ['/api/backup/files', '/api/backup/files/trees/t1/records/p1/birth.pdf']) {
      for (const headers of [{}, bearer('wrong'), bearer(`${TOKEN}x`), { authorization: TOKEN }]) {
        const response = await ctx.app.inject({ method: 'GET', url, headers });
        expect(response.statusCode, `${url} ${JSON.stringify(headers)}`).toBe(404);
        expect(response.json().error.code).toBe('not_found');
      }
    }
    const client = ctx.client();
    const signedUp = await client.post('/api/auth/signup', {
      firstName: 'Some',
      lastName: 'One',
      email: 'backup-stranger@example.com',
      password: 'long enough password',
    });
    expect(signedUp.statusCode).toBeLessThan(300);
    expect((await client.get('/api/trees')).statusCode).toBe(200);
    expect((await client.get('/api/backup/files')).statusCode).toBe(404);
  });

  it('answers 404 for a file that is not there and for any path that tries to leave the folder', async () => {
    for (const url of [
      '/api/backup/files/trees/t1/nope.webp',
      '/api/backup/files/../../etc/passwd',
      '/api/backup/files/trees/..%2F..%2Fsecret',
      '/api/backup/files/%2Fetc%2Fpasswd',
      '/api/backup/files/trees/t1',
    ]) {
      const response = await ctx.app.inject({ method: 'GET', url, headers: bearer(TOKEN) });
      expect(response.statusCode, url).toBe(404);
    }
  });
});

describe('backup routes without a token configured', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('do not exist, whatever is sent', async () => {
    for (const headers of [{}, bearer(''), bearer('undefined'), bearer(TOKEN)]) {
      const response = await ctx.app.inject({ method: 'GET', url: '/api/backup/files', headers });
      expect(response.statusCode).toBe(404);
    }
  });
});
