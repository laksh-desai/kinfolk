// Copies every uploaded file off the server, for the nightly backup (ADR 045) and for anyone
// taking a copy by hand:
//
//   SITE_URL=https://ats.myloving.family BACKUP_TOKEN=... node scripts/backup/fetchUploads.mjs <folder>
//
// It asks the server for the list, fetches each file, and checks every size against the list.
// Anything missing or short fails the run: a backup that is quietly incomplete is worse than
// none, because nobody finds out until the day it is needed.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [target] = process.argv.slice(2);
const site = (process.env.SITE_URL ?? '').replace(/\/+$/, '');
const token = process.env.BACKUP_TOKEN ?? '';

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

if (!target) fail('Usage: node scripts/backup/fetchUploads.mjs <folder>');
if (!site || !token) fail('Set SITE_URL and BACKUP_TOKEN.');

const headers = { authorization: `Bearer ${token}` };
const ATTEMPTS = 4;

/** A deploy takes the server away for half a minute; a backup that lands on one waits it out. */
async function get(url) {
  let lastError = new Error('not attempted');
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(120_000) });
      if (response.ok) return response;
      lastError = new Error(`${response.status} from ${new URL(url).pathname}`);
      // 404 is an answer, not an outage: the token is wrong, or the file has gone.
      if (response.status === 404) break;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
    }
    if (attempt < ATTEMPTS) await new Promise((resolve) => setTimeout(resolve, attempt * 15_000));
  }
  throw lastError;
}

function isSafe(relative) {
  return /^[a-z0-9][a-z0-9/_.-]*$/i.test(relative) && !relative.includes('..') && !relative.includes('//');
}

let listing;
try {
  listing = await (await get(`${site}/api/backup/files`)).json();
} catch (error) {
  fail(`Could not list the uploads: ${error.message}. A 404 means BACKUP_TOKEN is wrong or not set on the server.`);
}
if (!Array.isArray(listing?.files)) fail('The server did not send a file list.');

let bytes = 0;
const problems = [];
for (const file of listing.files) {
  if (typeof file?.path !== 'string' || !isSafe(file.path)) {
    problems.push(`refused an unsafe path: ${JSON.stringify(file?.path)}`);
    continue;
  }
  try {
    const body = Buffer.from(await (await get(`${site}/api/backup/files/${file.path}`)).arrayBuffer());
    if (body.length !== file.bytes) {
      problems.push(`${file.path}: expected ${file.bytes} bytes, received ${body.length}`);
      continue;
    }
    const destination = path.join(target, ...file.path.split('/'));
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, body);
    bytes += body.length;
  } catch (error) {
    problems.push(`${file.path}: ${error.message}`);
  }
}

await mkdir(target, { recursive: true });
if (problems.length > 0) {
  fail(`The copy is incomplete (${problems.length} of ${listing.files.length} files):\n  ${problems.join('\n  ')}`);
}
process.stdout.write(`Copied ${listing.files.length} files, ${bytes} bytes.\n`);
