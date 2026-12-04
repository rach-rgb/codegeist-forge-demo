import { analyzeLog } from '../src/analysis';
import { validateEvidence } from '../src/analysis/validator';
import {
  duplicatePrefix,
  holdHints,
  matchDuplicates,
  mergeJudgement,
  ruleRecommendation,
} from '../src/gate/recommend';
import { appendOutcome, appendRecord, buildRecord, MAX_ENTRIES, reproCount, sanitizeGateInput } from '../src/gate/verdict';
import { SAMPLES } from '../src/samples';

const sample = (id) => SAMPLES.find((s) => s.id === id).text;
const demo = analyzeLog(sample('frl-fallback'));
const prefix = '[HDMI] Link (FRL/TMDS): TMDS Fallback After FRL Failure';

describe('duplicatePrefix / matchDuplicates', () => {
  it('builds the same prefix as the ticket summary', () => {
    expect(duplicatePrefix(demo)).toBe(prefix);
    expect(duplicatePrefix(analyzeLog(sample('normal')))).toBeNull();
  });

  it('keeps only summaries of the same stage and rule, once per key', () => {
    const items = [
      { key: 'NQ-1', summary: `${prefix} (HDMI1, 4K120)` },
      { key: 'NQ-1', summary: `${prefix} (HDMI1, 4K120)` },
      { key: 'NQ-2', summary: '[HDMI] EDID: EDID Read Failure' },
      { key: null, summary: prefix },
    ];
    expect(matchDuplicates(demo, items).map((i) => i.key)).toEqual(['NQ-1']);
  });

  it('puts tickets that also match port and mode first (the rest keep their order)', () => {
    const items = [
      { key: 'NQ-5', summary: `${prefix} (HDMI2, 4K144)` },
      { key: 'NQ-6', summary: prefix },
      { key: 'NQ-9', summary: `${prefix} (HDMI1, 4K120)` },
    ];
    expect(matchDuplicates(demo, items).map((i) => i.key)).toEqual(['NQ-9', 'NQ-5', 'NQ-6']);
  });
});

describe('ruleRecommendation', () => {
  it('new ticket when there is no duplicate', () => {
    expect(ruleRecommendation(demo, [])).toMatchObject({ decision: 'new', priority: 'Medium', duplicateKey: null });
  });

  it('add evidence when there is a duplicate', () => {
    expect(ruleRecommendation(demo, [{ key: 'NQ-7', summary: prefix }])).toMatchObject({
      decision: 'add',
      duplicateKey: 'NQ-7',
    });
  });

  it('normal for a normal log, hold when there is no rule and no VIDEO', () => {
    expect(ruleRecommendation(analyzeLog(sample('normal'))).decision).toBe('normal');
    expect(ruleRecommendation(analyzeLog('09:00:00 SNK HPD state=HIGH\n09:00:00.100 SNK EDID_READ result=OK')).decision).toBe('hold');
  });

  it('hold when there are fewer evidence lines than the minimum', () => {
    const thin = { ...demo, hits: [{ ...demo.hits[0], evidence: demo.hits[0].evidence.slice(0, 2) }] };
    expect(ruleRecommendation(thin).decision).toBe('hold');
  });

  it('hold hints are never empty', () => {
    expect(holdHints(demo).length).toBeGreaterThan(0);
    expect(holdHints(analyzeLog('09:00:00 SNK HPD state=HIGH')).join(' ')).toMatch('Stages not in the log');
  });
});

describe('mergeJudgement', () => {
  const dup = [{ key: 'NQ-7', summary: prefix }];
  const teams = [
    { id: 'team-a', name: 'Display' },
    { id: 'team-b', name: 'Firmware' },
  ];

  it('keeps the rule values without a judgement', () => {
    const merged = mergeJudgement(ruleRecommendation(demo, dup), { provider: 'none' }, { duplicates: dup, teams });
    expect(merged).toMatchObject({ decision: 'add', duplicateKey: 'NQ-7', teamId: 'team-a', lowConfidence: [] });
    expect(merged.source.decision).toBe('rule');
  });

  it('only overrides with answers at or above the threshold', () => {
    const merged = mergeJudgement(
      ruleRecommendation(demo, dup),
      {
        provider: 'jev',
        answers: {
          decision: { value: 'add', confidence: 0.92 },
          duplicate_of: { value: 'NQ-7', confidence: 0.9 },
          severity: { value: 'High', confidence: 0.55 },
          owner_team: { value: 'team-b', confidence: 0.85 },
        },
      },
      { threshold: 0.8, duplicates: dup, teams }
    );
    expect(merged).toMatchObject({ decision: 'add', duplicateKey: 'NQ-7', priority: 'Medium', teamId: 'team-b' });
    expect(merged.source).toMatchObject({ decision: 'jev', priority: 'rule', teamId: 'jev' });
    expect(merged.lowConfidence).toEqual(['severity']);
  });

  it('rejects values that are not in the candidate lists', () => {
    const merged = mergeJudgement(
      ruleRecommendation(demo, dup),
      { provider: 'jev', answers: { duplicate_of: { value: 'XX-1', confidence: 0.99 }, owner_team: { value: 'nope', confidence: 0.99 } } },
      { duplicates: dup, teams }
    );
    expect(merged.duplicateKey).toBe('NQ-7');
    expect(merged.teamId).toBe('team-a');
    expect(merged.lowConfidence).toEqual(['duplicate_of', 'owner_team']);
  });

  it('falls back to a new ticket when add evidence has no target', () => {
    const merged = mergeJudgement(ruleRecommendation(demo, []), {
      provider: 'jev',
      answers: { decision: { value: 'add', confidence: 0.95 } },
    });
    expect(merged.decision).toBe('new');
  });

  it('flags the null hypothesis when Jev is confident the evidence is insufficient', () => {
    const merged = mergeJudgement(ruleRecommendation(demo, []), {
      provider: 'jev',
      answers: { evidence_sufficient: { value: false, confidence: 0.9 } },
    });
    expect(merged.nullHypothesis).toBe(true);
  });
});

describe('validateEvidence', () => {
  const text = sample('frl-fallback');

  it('keeps evidence that is in the log', () => {
    expect(validateEvidence(demo.hits, text)).toEqual({ hits: demo.hits, dropped: 0 });
  });

  it('drops evidence on missing lines or with different text', () => {
    const forged = [{ ...demo.hits[0], evidence: [...demo.hits[0].evidence, { line: 999, raw: 'x' }, { line: 1, raw: 'fake' }] }];
    const result = validateEvidence(forged, text);
    expect(result.dropped).toBe(2);
    expect(result.hits[0].evidence).toEqual(demo.hits[0].evidence);
  });

  it('drops rules whose evidence was all removed', () => {
    const forged = [{ ...demo.hits[0], evidence: [{ line: 2, raw: 'nope' }] }];
    expect(validateEvidence(forged, text).hits).toEqual([]);
  });
});

describe('verdict record', () => {
  it('builds a record from cleaned UI values', () => {
    const record = buildRecord({
      decision: 'add',
      gate: { recommended: 'new', provider: 'jev', jevModel: 'jev-1.13.0', jevAnswers: { decision: { value: 'new', confidence: 0.912345 } } },
      ruleDecision: 'add',
      analysis: demo,
      accountId: 'acc-1',
      at: '2026-12-03T00:00:00.000Z',
    });
    expect(record).toMatchObject({
      decision: 'add',
      recommended: 'new',
      followedRecommendation: false,
      provider: 'jev',
      jevAnswers: { decision: { value: 'new', confidence: 0.912 } },
      rules: ['R4'],
      actor: 'acc-1',
    });
  });

  it('drops unknown values', () => {
    expect(sanitizeGateInput({ recommended: 'delete-all', provider: 'gpt' })).toMatchObject({
      recommended: null,
      provider: 'none',
      jevAnswers: null,
    });
  });

  it('appends records and keeps only the latest entries', () => {
    let value = null;
    for (let i = 0; i < MAX_ENTRIES + 5; i += 1) value = appendRecord(value, { at: String(i), decision: i ? 'add' : 'new' });
    expect(value.records).toHaveLength(MAX_ENTRIES);
    expect(value.records[0].at).toBe('5');
    expect(reproCount(value)).toBe(MAX_ENTRIES);
    expect(appendOutcome(value, { outcome: 'confirmed' }).outcomes).toHaveLength(1);
    expect(reproCount({ broken: true })).toBe(0);
  });
});
