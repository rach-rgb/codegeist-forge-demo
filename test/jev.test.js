import { analyzeLog } from '../src/analysis';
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
import { SAMPLES } from '../src/samples';

jest.mock('@forge/api', () => require('./forgeApiMock'));

const demo = analyzeLog(SAMPLES.find((s) => s.id === 'frl-fallback').text);
const dup = [{ key: 'NQ-7', summary: '[HDMI] Link (FRL/TMDS): TMDS Fallback After FRL Failure' }];
const teams = [
  { id: 'ari:team/a', name: 'Display' },
  { id: 'ari:team/b', name: 'Firmware' },
];

describe('questions and state', () => {
  it('does not ask duplicate_of or owner_team without candidates', () => {
    expect(Object.keys(buildJevQuestions())).toEqual(['decision', 'evidence_sufficient', 'severity']);
  });

  it('adds duplicate candidates and 2+ teams as options', () => {
    const q = buildJevQuestions({ duplicates: dup, teams });
    expect(Object.keys(q.duplicate_of.criteria)).toEqual(['none', 'NQ-7']);
    expect(Object.keys(q.owner_team.criteria)).toEqual(['ari:team/a', 'ari:team/b']);
    expect(q.severity.criteria).toEqual(['Lowest', 'Low', 'Medium', 'High', 'Highest']);
  });

  it('puts the analysis summary and precomputed counts in the state, without the raw log or people', () => {
    const state = buildJevState(demo, { duplicates: dup, teams });
    expect(state.rule_hits[0]).toMatchObject({ rule: 'R4 TMDS Fallback After FRL Failure', evidence_line_count: 5 });
    expect(state.candidate_teams).toEqual(['Display', 'Firmware']);
    expect(JSON.stringify(state)).not.toMatch('accountId');
  });
});

describe('reading answers', () => {
  it('noul', () => {
    expect(readNoul({ type: 'noul', noul: 0.98 })).toMatchObject({ value: true, confidence: 0.98 });
    expect(readNoul({ noul: 0.1 })).toMatchObject({ value: false, confidence: 0.9 });
    expect(readNoul({})).toBeNull();
  });

  it('choice: probability map or choice + confidence', () => {
    expect(readChoice({ probabilities: { new: 0.2, add: 0.7, hold: 0.1 }, confidence: 0.81 })).toMatchObject({ value: 'add', confidence: 0.81 });
    expect(readChoice({ choice: { new: 0.9, add: 0.1 } })).toMatchObject({ value: 'new', confidence: 0.9 });
    expect(readChoice({ choice: 'hold', confidence: 0.6 })).toMatchObject({ value: 'hold', confidence: 0.6 });
    expect(readChoice(null)).toBeNull();
  });

  it('score: level name or continuous value', () => {
    expect(readScore({ probabilities: { Low: 0.1, High: 0.8 }, confidence: 0.7 })).toEqual({ value: 'High', confidence: 0.7 });
    expect(readScore({ score: 0.5, confidence: 0.9 })).toEqual({ value: 'Medium', confidence: 0.9 });
    expect(readScore({ score: 4, confidence: 0.9 }).value).toBe('Highest');
  });

  it('leaves out unreadable answers', () => {
    const q = buildJevQuestions();
    expect(Object.keys(readAnswers({ answers: { decision: { choice: 'new', confidence: 0.9 }, severity: {} } }, q))).toEqual(['decision']);
  });
});

describe('callJev', () => {
  it('POSTs model, state and questions and reads the answers', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ model: 'jev-1.13.0', answers: { evidence_sufficient: { type: 'noul', noul: 0.95 } } }),
    });
    const questions = buildJevQuestions();
    const result = await callJev({ state: { a: 1 }, questions, apiKey: 'k', fetchImpl });
    expect(result).toEqual({ model: 'jev-1.13.0', answers: { evidence_sufficient: { value: true, confidence: 0.95, probability: 0.95 } } });
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toBe(JEV_URL);
    expect(options.headers.Authorization).toBe('Bearer k');
    expect(JSON.parse(options.body)).toMatchObject({ model: 'jev-latest', state: { a: 1 } });
  });

  it('returns HTTP errors, exceptions and timeouts as { error }', async () => {
    const q = buildJevQuestions();
    await expect(callJev({ state: {}, questions: q, apiKey: 'k', fetchImpl: async () => ({ ok: false, status: 401 }) })).resolves.toEqual({ error: 'Jev error (HTTP 401)' });
    await expect(callJev({ state: {}, questions: q, apiKey: 'k', fetchImpl: async () => { throw new Error('egress denied'); } })).resolves.toEqual({ error: 'Jev call failed (egress denied)' });
    const slow = () => new Promise(() => {});
    await expect(callJev({ state: {}, questions: q, apiKey: 'k', timeoutMs: 10, fetchImpl: slow })).resolves.toEqual({ error: 'Jev response timed out (10ms)' });
  });
});

describe('judge (connection point)', () => {
  it('skips with no judgement and does not call Jev without a key', async () => {
    const call = jest.fn();
    await expect(judge(demo, {}, { env: {}, call })).resolves.toEqual({ provider: 'none', threshold: 0.8 });
    expect(call).not.toHaveBeenCalled();
  });

  it('calls Jev when there is a key', async () => {
    const call = jest.fn().mockResolvedValue({ model: 'jev-1.13.0', answers: { decision: { value: 'new', confidence: 0.9 } } });
    const result = await judge(demo, { duplicates: dup }, { env: { TYPESAFE_API_KEY: ' k ', JEV_THRESHOLD: '0.7' }, call });
    expect(result).toMatchObject({ provider: 'jev', model: 'jev-1.13.0', threshold: 0.7 });
    expect(call.mock.calls[0][0]).toMatchObject({ apiKey: 'k', model: 'jev-latest' });
    expect(call.mock.calls[0][0].questions.duplicate_of).toBeDefined();
  });

  it('keeps Jev errors as error', async () => {
    const call = jest.fn().mockResolvedValue({ error: 'Jev error (HTTP 500)' });
    await expect(judge(demo, {}, { env: { TYPESAFE_API_KEY: 'k' }, call })).resolves.toMatchObject({ provider: 'jev', error: 'Jev error (HTTP 500)' });
  });

  it('validates settings', () => {
    expect(judgeConfig({ JEV_THRESHOLD: '3', JEV_MODEL: 'jev-1.13.0' })).toMatchObject({ provider: 'none', threshold: 0.8, model: 'jev-1.13.0' });
  });
});
