const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
const sources = read('data/spec/sources.json');
const claims = read('data/spec/claims.json');
const lockPath = path.join(ROOT, 'data/spec/lock.json');

describe('data/spec', () => {
  const sourceIds = new Set(sources.map((s) => s.id));

  test('ids are unique', () => {
    expect(sourceIds.size).toBe(sources.length);
    expect(new Set(claims.map((c) => c.id)).size).toBe(claims.length);
  });

  test('every source has a url, title, tier and license', () => {
    for (const s of sources) {
      expect(s.url).toMatch(/^https:\/\//);
      expect(s.title).toBeTruthy();
      expect(s.tier).toBeTruthy();
      expect(s.license).toBeTruthy();
    }
  });

  test('sourced claims cite a known source with excerpts, policy claims explain themselves', () => {
    for (const c of claims) {
      if (c.sourceId) {
        expect(sourceIds.has(c.sourceId)).toBe(true);
        expect(c.excerpts.length).toBeGreaterThan(0);
        c.excerpts.forEach((e) => expect(e.length).toBeGreaterThanOrEqual(8));
        expect(c.note).toBeUndefined();
      } else {
        expect(c.note.length).toBeGreaterThan(20);
        expect(c.excerpts).toBeUndefined();
      }
    }
  });

  test('every claim points at real code (the file declares the named constant or function)', () => {
    for (const c of claims) {
      expect(c.appliesTo.length).toBeGreaterThan(0);
      for (const { file, symbol } of c.appliesTo) {
        const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
        const declaration = new RegExp(`(?:function|const|let)\\s+${symbol}\\b`);
        expect({ claim: c.id, file, symbol, declared: declaration.test(text) }).toEqual({
          claim: c.id,
          file,
          symbol,
          declared: true,
        });
      }
    }
  });

  // lock.json is written by `npm run spec:fetch`.
  (fs.existsSync(lockPath) ? test : test.skip)(
    'every sourced claim is verified in lock.json',
    () => {
      const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
      for (const c of claims.filter((x) => x.basis === 'sourced')) {
        expect({ claim: c.id, verified: lock.claims[c.id]?.verified }).toEqual({
          claim: c.id,
          verified: true,
        });
      }
    },
  );
});
