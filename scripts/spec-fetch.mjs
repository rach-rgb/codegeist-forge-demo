/**
 * Fetches every source in data/spec/sources.json, checks that each excerpt in data/spec/claims.json
 * appears verbatim in the fetched text, and writes data/spec/lock.json (retrieval time and SHA-256 of
 * each page text, verified flag of each claim). Run it by hand: `npm run spec:fetch`.
 * Exits with 1 if any excerpt is not found. Page text is not stored because most sources are copyrighted.
 */
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SPEC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'spec');
const USER_AGENT =
  'codegeist-forge-demo spec verifier (+https://github.com/rach-rgb/codegeist-forge-demo)';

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
    .replace(/\[\s*(?:\d+|[a-z])\s*\]/g, ' ') // citation markers such as [ 110 ]
    .replace(/&nbsp;/g, ' ') // double-encoded in some Wikipedia infobox data
    .replace(/\s+/g, ' ')
    .replace(/(?: >)+(?= )/g, '') // mail quote markers between wrapped lines
    .replace(/ ([.,;:])/g, '$1')
    .trim();
}

/** Prints the page text around the longest prefix of a missing excerpt, to help fix the quote. */
function hintFor(text, excerpt) {
  const words = normalize(excerpt).split(' ');
  for (let n = words.length - 1; n >= 2; n -= 1) {
    const at = text.indexOf(words.slice(0, n).join(' '));
    if (at >= 0) return text.slice(Math.max(0, at - 40), at + excerpt.length + 80);
  }
  // Fall back to the longest word of the excerpt.
  const longest = words.reduce((a, b) => (b.length > a.length ? b : a), '');
  const at = text.indexOf(longest);
  return at >= 0 ? text.slice(Math.max(0, at - 100), at + 160) : null;
}

const RETRIES = 3;

async function fetchWithRetry(url) {
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(url, {
      headers: { 'user-agent': USER_AGENT },
      redirect: 'follow',
      signal: AbortSignal.timeout(30000),
    });
    if (response.status < 500 || attempt === RETRIES) return response;
  }
}

/** Gitiles serves raw file text only as base64 when asked with ?format=TEXT. */
const GITILES_HOST = 'android.googlesource.com';

async function fetchText(url) {
  const isGitiles = new URL(url).host === GITILES_HOST;
  const response = await fetchWithRetry(isGitiles ? `${url}?format=TEXT` : url);
  const raw = await response.text();
  const body = isGitiles ? Buffer.from(raw, 'base64').toString('utf8') : raw;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return normalize(toText(body));
}

async function main() {
  const sources = JSON.parse(await readFile(path.join(SPEC_DIR, 'sources.json'), 'utf8'));
  const claims = JSON.parse(await readFile(path.join(SPEC_DIR, 'claims.json'), 'utf8'));
  const lock = { sources: {}, claims: {} };
  const texts = {};

  for (const source of sources) {
    try {
      const text = await fetchText(source.url);
      texts[source.id] = text;
      lock.sources[source.id] = {
        retrievedAt: new Date().toISOString(),
        sha256: createHash('sha256').update(text).digest('hex'),
      };
      console.log(`${source.id}: ok`);
    } catch (error) {
      console.error(`${source.id}: ${error.message}`);
    }
  }

  let failed = 0;
  for (const claim of claims.filter((c) => c.sourceId)) {
    const text = texts[claim.sourceId];
    const missing = text
      ? claim.excerpts.filter((excerpt) => !text.includes(normalize(excerpt)))
      : claim.excerpts;
    lock.claims[claim.id] = missing.length === 0;
    if (missing.length > 0) {
      failed += 1;
      console.error(`NOT FOUND ${claim.id} (${claim.sourceId}): ${JSON.stringify(missing)}`);
      for (const excerpt of missing) {
        const hint = text && hintFor(text, excerpt);
        if (hint) console.error(`  nearest text: ${JSON.stringify(hint)}`);
      }
    }
  }

  await writeFile(path.join(SPEC_DIR, 'lock.json'), `${JSON.stringify(lock, null, 2)}\n`);
  console.log(`${Object.keys(lock.claims).length - failed} verified, ${failed} not verified`);
  if (failed > 0) process.exitCode = 1;
}

main();
