/**
 * Fetches every source in data/spec/sources.json, checks that each excerpt in data/spec/claims.json
 * appears verbatim in the fetched text, and writes data/spec/lock.json (retrieval time, SHA-256, result).
 *
 *   npm run spec:fetch            fetch + verify, exit 1 if any sourced claim is not found
 *   npm run spec:fetch -- --keep  also keep the plain-text snapshots in data/spec/snapshots/ (git-ignored)
 *
 * Snapshots are not committed because most sources are copyrighted; the lock file records their hash.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SPEC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'spec');
const USER_AGENT =
  'codegeist-forge-demo spec verifier (+https://github.com/rach-rgb/codegeist-forge-demo)';
const keepSnapshots = process.argv.includes('--keep');

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** HTML (or plain text) to plain text. */
function toText(body) {
  return body
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match);
}

/** Applied to both the page text and the excerpt so quotes, dashes and whitespace do not matter. */
export function normalize(text) {
  return text
    .normalize('NFKC')
    .replace(/[‘’′]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐-―−]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchSource(source) {
  const response = await fetch(source.fetchUrl ?? source.url, {
    headers: { 'user-agent': USER_AGENT },
    redirect: 'follow',
    signal: AbortSignal.timeout(30000),
  });
  const raw = await response.text();
  const body = source.encoding === 'base64' ? Buffer.from(raw, 'base64').toString('utf8') : raw;
  return { status: response.status, text: normalize(toText(body)), bytes: Buffer.byteLength(raw) };
}

async function main() {
  const sources = JSON.parse(await readFile(path.join(SPEC_DIR, 'sources.json'), 'utf8'));
  const claims = JSON.parse(await readFile(path.join(SPEC_DIR, 'claims.json'), 'utf8'));
  const lock = { generatedAt: new Date().toISOString(), sources: {}, claims: {} };
  const texts = {};

  if (keepSnapshots) await mkdir(path.join(SPEC_DIR, 'snapshots'), { recursive: true });

  for (const source of sources) {
    try {
      const { status, text, bytes } = await fetchSource(source);
      texts[source.id] = text;
      lock.sources[source.id] = {
        url: source.url,
        httpStatus: status,
        retrievedAt: new Date().toISOString(),
        bytes,
        sha256: createHash('sha256').update(text).digest('hex'),
      };
      if (keepSnapshots) {
        await writeFile(path.join(SPEC_DIR, 'snapshots', `${source.id}.txt`), text);
      }
    } catch (error) {
      lock.sources[source.id] = { url: source.url, error: String(error.message ?? error) };
    }
    console.log(`${source.id}: ${JSON.stringify(lock.sources[source.id])}`);
  }

  let failed = 0;
  for (const claim of claims.filter((c) => c.basis === 'sourced')) {
    const text = texts[claim.sourceId];
    const missing = text
      ? claim.excerpts.filter((excerpt) => !text.includes(normalize(excerpt)))
      : claim.excerpts;
    lock.claims[claim.id] = { sourceId: claim.sourceId, verified: missing.length === 0, missing };
    if (missing.length > 0) {
      failed += 1;
      console.error(`NOT FOUND ${claim.id} (${claim.sourceId}): ${JSON.stringify(missing)}`);
    }
  }

  await writeFile(path.join(SPEC_DIR, 'lock.json'), `${JSON.stringify(lock, null, 2)}\n`);
  console.log(`${Object.keys(lock.claims).length - failed} verified, ${failed} not verified`);
  if (failed > 0) process.exitCode = 1;
}

main();
