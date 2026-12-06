import { analyzeLog } from '../src/core/analysis';
import {
  buildJevQuestions,
  buildJevState,
  callJev,
  JEV_URL,
  readAnswers,
  readChoice,
  readNoul,
  readScore,
} from '../src/services/jev';
import { judge, judgeConfig } from '../src/services/judge';
import { sampleById } from '../src/data/samples';

jest.mock('@forge/api', () => require('./forgeApiMock'));

const demo = analyzeLog(sampleById('frl-fallback').text);
const dup = [
  { key: 'NQ-7', summary: '[HDMI R4] Link (FRL/TMDS): TMDS Fallback After FRL Failure' },
];
const teams = [
  { id: 'ari:team/a', name: 'Display' },
  { id: 'ari:team/b', name: 'Firmware' },
];

describe('질문과 state', () => {
  it('후보가 없으면 duplicate_of·owner_team 을 묻지 않는다', () => {
    expect(Object.keys(buildJevQuestions())).toEqual([
      'decision',
      'evidence_sufficient',
      'severity',
    ]);
  });

  it('중복 후보와 팀 2개 이상이면 보기로 넣는다', () => {
    const q = buildJevQuestions({ duplicates: dup, teams });
    expect(Object.keys(q.duplicate_of.criteria)).toEqual(['none', 'NQ-7']);
    expect(Object.keys(q.owner_team.criteria)).toEqual(['ari:team/a', 'ari:team/b']);
    expect(q.severity.criteria).toEqual(['Lowest', 'Low', 'Medium', 'High', 'Highest']);
  });

  it('state 에 원본 로그·사람 정보 없이 분석 요약과 미리 센 수치를 넣는다', () => {
    const state = buildJevState(demo, { duplicates: dup, teams });
    expect(state.rule_hits[0]).toMatchObject({
      rule: 'R4 TMDS Fallback After FRL Failure',
      evidence_line_count: 5,
    });
    expect(state.candidate_teams).toEqual(['Display', 'Firmware']);
    expect(JSON.stringify(state)).not.toMatch('accountId');
  });
});

describe('답 읽기', () => {
  it('noul', () => {
    expect(readNoul({ type: 'noul', noul: 0.98 })).toMatchObject({ value: true, confidence: 0.98 });
    expect(readNoul({ noul: 0.1 })).toMatchObject({ value: false, confidence: 0.9 });
    expect(readNoul({})).toBeNull();
  });

  it('choice: 확률 맵이나 선택값 + 확신도', () => {
    expect(
      readChoice({ probabilities: { new: 0.2, add: 0.7, hold: 0.1 }, confidence: 0.81 }),
    ).toMatchObject({ value: 'add', confidence: 0.81 });
    expect(readChoice({ choice: { new: 0.9, add: 0.1 } })).toMatchObject({
      value: 'new',
      confidence: 0.9,
    });
    expect(readChoice({ choice: 'hold', confidence: 0.6 })).toMatchObject({
      value: 'hold',
      confidence: 0.6,
    });
    expect(readChoice(null)).toBeNull();
  });

  it('score: 단계 이름이나 연속값', () => {
    expect(readScore({ probabilities: { Low: 0.1, High: 0.8 }, confidence: 0.7 })).toEqual({
      value: 'High',
      confidence: 0.7,
    });
    expect(readScore({ score: 0.5, confidence: 0.9 })).toEqual({
      value: 'Medium',
      confidence: 0.9,
    });
    expect(readScore({ score: 4, confidence: 0.9 }).value).toBe('Highest');
  });

  it('읽지 못한 답은 뺀다', () => {
    const q = buildJevQuestions();
    expect(
      Object.keys(
        readAnswers({ answers: { decision: { choice: 'new', confidence: 0.9 }, severity: {} } }, q),
      ),
    ).toEqual(['decision']);
  });
});

describe('callJev', () => {
  it('POST 로 model·state·questions 를 보내고 답을 읽는다', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        model: 'jev-1.13.0',
        answers: { evidence_sufficient: { type: 'noul', noul: 0.95 } },
      }),
    });
    const questions = buildJevQuestions();
    const result = await callJev({ state: { a: 1 }, questions, apiKey: 'k', fetchImpl });
    expect(result).toEqual({
      model: 'jev-1.13.0',
      answers: { evidence_sufficient: { value: true, confidence: 0.95, probability: 0.95 } },
    });
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toBe(JEV_URL);
    expect(options.headers.Authorization).toBe('Bearer k');
    expect(JSON.parse(options.body)).toMatchObject({ model: 'jev-latest', state: { a: 1 } });
  });

  it('HTTP 오류·예외·시간 초과는 { error } 로 돌려준다', async () => {
    const q = buildJevQuestions();
    await expect(
      callJev({
        state: {},
        questions: q,
        apiKey: 'k',
        fetchImpl: async () => ({ ok: false, status: 401 }),
      }),
    ).resolves.toEqual({ error: 'Jev error (HTTP 401)' });
    await expect(
      callJev({
        state: {},
        questions: q,
        apiKey: 'k',
        fetchImpl: async () => {
          throw new Error('egress denied');
        },
      }),
    ).resolves.toEqual({ error: 'Jev call failed (egress denied)' });
    const slow = () => new Promise(() => {});
    await expect(
      callJev({ state: {}, questions: q, apiKey: 'k', timeoutMs: 10, fetchImpl: slow }),
    ).resolves.toEqual({ error: 'Jev response timed out (10ms)' });
  });
});

describe('judge (연결 지점)', () => {
  it('키가 없으면 판단 없음으로 건너뛰고 Jev 를 부르지 않는다', async () => {
    const call = jest.fn();
    await expect(judge(demo, {}, { env: {}, call })).resolves.toEqual({
      provider: 'none',
      threshold: 0.8,
    });
    expect(call).not.toHaveBeenCalled();
  });

  it('키가 있으면 Jev 를 부른다', async () => {
    const call = jest.fn().mockResolvedValue({
      model: 'jev-1.13.0',
      answers: { decision: { value: 'new', confidence: 0.9 } },
    });
    const result = await judge(
      demo,
      { duplicates: dup },
      { env: { TYPESAFE_API_KEY: ' k ', JEV_THRESHOLD: '0.7' }, call },
    );
    expect(result).toMatchObject({ provider: 'jev', model: 'jev-1.13.0', threshold: 0.7 });
    expect(call.mock.calls[0][0]).toMatchObject({ apiKey: 'k', model: 'jev-latest' });
    expect(call.mock.calls[0][0].questions.duplicate_of).toBeDefined();
  });

  it('Jev 오류는 error 로 남긴다', async () => {
    const call = jest.fn().mockResolvedValue({ error: 'Jev error (HTTP 500)' });
    await expect(judge(demo, {}, { env: { TYPESAFE_API_KEY: 'k' }, call })).resolves.toMatchObject({
      provider: 'jev',
      error: 'Jev error (HTTP 500)',
    });
  });

  it('설정값 검사', () => {
    expect(judgeConfig({ JEV_THRESHOLD: '3', JEV_MODEL: 'jev-1.13.0' })).toMatchObject({
      provider: 'none',
      threshold: 0.8,
      model: 'jev-1.13.0',
    });
  });
});
