import { analyzeLog } from '../src/core/analysis';
import { validateEvidence } from '../src/core/analysis/validator';
import {
  duplicatePrefix,
  holdHints,
  matchDuplicates,
  mergeJudgement,
  ruleRecommendation,
} from '../src/core/gate/recommend';
import {
  appendOutcome,
  appendRecord,
  buildRecord,
  MAX_ENTRIES,
  reproCount,
  sanitizeGateInput,
} from '../src/core/gate/verdict';
import { sampleById } from '../src/data/samples';

const sample = (id) => sampleById(id).text;
const demo = analyzeLog(sample('frl-fallback'));
const prefix = '[HDMI R4] Link (FRL/TMDS): TMDS Fallback After FRL Failure';

describe('duplicatePrefix / matchDuplicates', () => {
  it('규칙 ID 표식을 접두어로 쓴다', () => {
    expect(duplicatePrefix(demo)).toBe('[HDMI R4]');
    expect(duplicatePrefix(analyzeLog(sample('normal')))).toBeNull();
  });

  it('제목 문구가 달라도 같은 규칙 ID 표식이면 찾고, 표식 없는 이전 형식은 찾지 않는다', () => {
    const items = [
      {
        key: 'NQ-1',
        summary:
          '[HDMI R4] Link (FRL/TMDS): TMDS fallback after FRL training failure (HDMI2, 4K144)',
      },
      { key: 'NQ-2', summary: `${prefix} (HDMI2, 4K144)` },
      {
        key: 'NQ-3',
        summary: '[HDMI R4] 링크 (FRL/TMDS): FRL 학습 실패 후 TMDS 폴백 (HDMI1, 4K120)',
      },
      { key: 'NQ-5', summary: '[HDMI] Link (FRL/TMDS): TMDS Fallback After FRL Failure' },
      { key: 'NQ-4', summary: '[HDMI R3] Link (FRL/TMDS): No picture after FRL training failure' },
    ];
    expect(matchDuplicates(demo, items).map((i) => i.key)).toEqual(['NQ-3', 'NQ-1', 'NQ-2']);
  });

  it('같은 단계·규칙 요약만 키 기준으로 한 번씩 남긴다', () => {
    const items = [
      { key: 'NQ-1', summary: `${prefix} (HDMI1, 4K120)` },
      { key: 'NQ-1', summary: `${prefix} (HDMI1, 4K120)` },
      { key: 'NQ-2', summary: '[HDMI] EDID: EDID 읽기 실패' },
      { key: null, summary: prefix },
    ];
    expect(matchDuplicates(demo, items).map((i) => i.key)).toEqual(['NQ-1']);
  });

  it('포트·모드까지 같은 티켓을 앞에 둔다 (나머지는 원래 순서)', () => {
    const items = [
      { key: 'NQ-5', summary: `${prefix} (HDMI2, 4K144)` },
      { key: 'NQ-6', summary: prefix },
      { key: 'NQ-9', summary: `${prefix} (HDMI1, 4K120)` },
    ];
    expect(matchDuplicates(demo, items).map((i) => i.key)).toEqual(['NQ-9', 'NQ-5', 'NQ-6']);
  });
});

describe('ruleRecommendation', () => {
  it('중복이 없으면 새 티켓', () => {
    expect(ruleRecommendation(demo, [])).toMatchObject({
      decision: 'new',
      priority: 'Medium',
      duplicateKey: null,
    });
  });

  it('중복이 있으면 근거 추가', () => {
    expect(ruleRecommendation(demo, [{ key: 'NQ-7', summary: prefix }])).toMatchObject({
      decision: 'add',
      duplicateKey: 'NQ-7',
    });
  });

  it('정상 로그는 normal, 규칙 없고 VIDEO 도 없으면 hold', () => {
    expect(ruleRecommendation(analyzeLog(sample('normal'))).decision).toBe('normal');
    expect(
      ruleRecommendation(
        analyzeLog('09:00:00 SNK HPD state=HIGH\n09:00:00.100 SNK EDID_READ result=OK'),
      ).decision,
    ).toBe('hold');
  });

  it('근거 줄이 기준보다 적으면 hold', () => {
    const thin = {
      ...demo,
      hits: [{ ...demo.hits[0], evidence: demo.hits[0].evidence.slice(0, 2) }],
    };
    expect(ruleRecommendation(thin).decision).toBe('hold');
  });

  it('보류 안내는 빈 목록이 아니다', () => {
    expect(holdHints(demo).length).toBeGreaterThan(0);
    expect(holdHints(analyzeLog('09:00:00 SNK HPD state=HIGH')).join(' ')).toMatch(
      'Stages not in the log',
    );
  });
});

describe('mergeJudgement', () => {
  const dup = [{ key: 'NQ-7', summary: prefix }];
  const teams = [
    { id: 'team-a', name: 'Display' },
    { id: 'team-b', name: 'Firmware' },
  ];

  it('판단이 없으면 규칙 값 그대로', () => {
    const merged = mergeJudgement(
      ruleRecommendation(demo, dup),
      { provider: 'none' },
      { duplicates: dup, teams },
    );
    expect(merged).toMatchObject({
      decision: 'add',
      duplicateKey: 'NQ-7',
      teamId: 'team-a',
      lowConfidence: [],
    });
    expect(merged.source.decision).toBe('rule');
  });

  it('확신도가 기준 이상인 답만 덮어쓴다', () => {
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
      { threshold: 0.8, duplicates: dup, teams },
    );
    expect(merged).toMatchObject({
      decision: 'add',
      duplicateKey: 'NQ-7',
      priority: 'Medium',
      teamId: 'team-b',
    });
    expect(merged.source).toMatchObject({ decision: 'jev', priority: 'rule', teamId: 'jev' });
    expect(merged.lowConfidence).toEqual(['severity']);
  });

  it('목록에 없는 값은 받지 않는다', () => {
    const merged = mergeJudgement(
      ruleRecommendation(demo, dup),
      {
        provider: 'jev',
        answers: {
          duplicate_of: { value: 'XX-1', confidence: 0.99 },
          owner_team: { value: 'nope', confidence: 0.99 },
        },
      },
      { duplicates: dup, teams },
    );
    expect(merged.duplicateKey).toBe('NQ-7');
    expect(merged.teamId).toBe('team-a');
    expect(merged.lowConfidence).toEqual(['duplicate_of', 'owner_team']);
  });

  it('근거 추가인데 대상이 없으면 새 티켓으로 되돌린다', () => {
    const merged = mergeJudgement(ruleRecommendation(demo, []), {
      provider: 'jev',
      answers: { decision: { value: 'add', confidence: 0.95 } },
    });
    expect(merged.decision).toBe('new');
  });

  it('Jev 가 근거 부족이라고 확신하면 Null 가설을 표시한다', () => {
    const merged = mergeJudgement(ruleRecommendation(demo, []), {
      provider: 'jev',
      answers: { evidence_sufficient: { value: false, confidence: 0.9 } },
    });
    expect(merged.nullHypothesis).toBe(true);
  });
});

describe('validateEvidence', () => {
  const text = sample('frl-fallback');

  const verified = (hit) => ({
    ...hit,
    evidence: hit.evidence.map((e) => ({ ...e, verified: true })),
  });

  it('로그에 있는 근거는 그대로 두고 verified 를 붙인다', () => {
    const result = validateEvidence(demo.hits, text);
    expect(result.hits).toEqual(demo.hits.map(verified));
    expect(result.dropped).toBe(0);
    const total = demo.hits.reduce((n, h) => n + h.evidence.length, 0);
    expect(result.validation).toEqual({
      checked: total,
      verified: total,
      dropped: [],
      droppedRules: [],
    });
  });

  it('없는 줄이나 내용이 다른 근거는 빼고 어느 줄인지 남긴다', () => {
    const forged = [
      {
        ...demo.hits[0],
        evidence: [...demo.hits[0].evidence, { line: 999, raw: 'x' }, { line: 1, raw: 'fake' }],
      },
    ];
    const result = validateEvidence(forged, text);
    expect(result.dropped).toBe(2);
    expect(result.hits[0]).toEqual(verified(demo.hits[0]));
    expect(result.validation.dropped).toEqual([
      { rule: 'R4', line: 999 },
      { rule: 'R4', line: 1 },
    ]);
  });

  it('근거가 모두 빠진 규칙은 목록에서 뺀다', () => {
    const forged = [{ ...demo.hits[0], evidence: [{ line: 2, raw: 'nope' }] }];
    const result = validateEvidence(forged, text);
    expect(result.hits).toEqual([]);
    expect(result.validation.droppedRules).toEqual(['R4']);
  });
});

describe('verdict 기록', () => {
  it('화면 값을 정리해 기록을 만든다', () => {
    const record = buildRecord({
      decision: 'add',
      gate: {
        recommended: 'new',
        provider: 'jev',
        jevModel: 'jev-1.13.0',
        jevAnswers: { decision: { value: 'new', confidence: 0.912345 } },
      },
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

  it('모르는 값은 버린다', () => {
    expect(sanitizeGateInput({ recommended: 'delete-all', provider: 'gpt' })).toMatchObject({
      recommended: null,
      provider: 'none',
      jevAnswers: null,
    });
  });

  it('기록을 덧붙이고 최근 항목만 남긴다', () => {
    let value = null;
    for (let i = 0; i < MAX_ENTRIES + 5; i += 1)
      value = appendRecord(value, { at: String(i), decision: i ? 'add' : 'new' });
    expect(value.records).toHaveLength(MAX_ENTRIES);
    expect(value.records[0].at).toBe('5');
    expect(reproCount(value)).toBe(MAX_ENTRIES);
    expect(appendOutcome(value, { outcome: 'confirmed' }).outcomes).toHaveLength(1);
    expect(reproCount({ broken: true })).toBe(0);
  });
});
