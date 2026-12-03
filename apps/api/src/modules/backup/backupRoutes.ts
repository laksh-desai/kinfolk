import type { FastifyInstance, FastifyRequest } from 'fastify';
import { safeEqual } from '../../lib/crypto';
import type { AppDeps } from '../../lib/deps';
import { NotFoundError } from '../../lib/errors';
import { FsStorage } from '../../lib/storage/fsStorage';

/** A whole backup is one list and then one request per file; the global limit would cut it short. */
const BACKUP_RATE_LIMIT = { max: 6000, timeWindow: '1 minute' };

/**
 * What the off-site backup reads (ADR 045): the list of every file on the upload disk, and each
 * file as it lies there. These routes hand out every client's photos and records, so they exist
 * only when BACKUP_TOKEN is set, answer only to that token, and tell everyone else "not found" —
 * a session, however privileged, is not a key to them.
 */
export async function backupRoutes(app: FastifyInstance, opts: { deps: AppDeps }) {
  const { env, storage } = opts.deps;

  function requireBackupToken(request: FastifyRequest): FsStorage {
    const token = env.BACKUP_TOKEN;
    const sent = request.headers.authorization;
    if (!token || !(storage instanceof FsStorage)) throw new NotFoundError();
    if (typeof sent !== 'string' || !safeEqual(sent, `Bearer ${token}`)) throw new NotFoundError();
    return storage;
  }

  app.get('/api/backup/files', { config: { rateLimit: BACKUP_RATE_LIMIT } }, async (request, reply) => {
    const files = await requireBackupToken(request).listFiles();
    return reply
      .header('cache-control', 'no-store')
      .send({ files, totalBytes: files.reduce((sum, file) => sum + file.bytes, 0) });
  });

  app.get('/api/backup/files/*', { config: { rateLimit: BACKUP_RATE_LIMIT } }, async (request, reply) => {
    const disk = requireBackupToken(request);
    const body = await disk.readStoredFile((request.params as { '*': string })['*']);
    if (!body) throw new NotFoundError();
    return reply
      .type('application/octet-stream')
      .header('cache-control', 'no-store')
      .header('x-content-type-options', 'nosniff')
      .send(body);
  });
}
