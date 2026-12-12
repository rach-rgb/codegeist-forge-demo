import { analyzeAndValidate } from '../core/analysis';
import { evaluateEdidModes } from '../core/analysis/bandwidthMatrix';
import { edidOnlyHex, parseEdidHex } from '../core/analysis/edid';
import { buildInjectedBadClaim, validateReport } from '../core/analysis/causalValidator';
import { generateSeededLog, SCENARIO_CATALOG } from '../core/analysis/logGenerator';
import { buildOutcomeComment, buildTicketDraft } from '../core/analysis/ticket';
import { CAUSE_CATEGORY_LABELS } from '../core/constant/knowledge';
import { MAX_EDID_HEX_CHARS } from '../core/constant/limits';
import { OUTCOME_KEYS, OUTCOME_LABELS } from '../core/constant/outcomes';
import { PRIORITY_ORDER } from '../core/constant/rules';
import { VERDICT_PROPERTY } from '../core/constant/storage';
import { isTeamMember } from '../core/gate/history';
import { appendOutcome, gateRecordOf } from '../core/gate/verdict';
import {
  confirmRootCause as runConfirmRootCause,
  listKnownCauses,
  readKnowledge,
} from '../flows/knowledge';
import { findIssueLog } from '../flows/issueLog';
import { readVerdict } from '../flows/record';
import { confirmGate, runGate } from '../flows/runGate';
import {
  addEvidenceToIssue,
  analyzeChecked,
  createTicketFromLog,
  projectIssueKey,
  toStoredAnalysis,
  wrongIssueKey,
} from '../flows/tickets';
import { DEFAULT_SAMPLE_ID, sampleById, SAMPLES } from '../data/samples';
import { loadDemoHistory as runLoadDemoHistory } from '../demo/loader';
import {
  countDemoTickets as runCountDemoTickets,
  deleteDemoTickets as runDeleteDemoTickets,
} from '../demo/reset';
import { addComment, getIssueDone, getIssueProperty, setIssueProperty } from '../services/jira';

/** validateClaim 이 검사하는 주장 길이 한도 */
const CLAIM_MAX_CHARS = 2000;
const DEFAULT_SEED = 42;
const SEED_MAX_CHARS = 40;

const fail = (error) => ({ error });
const NO_PROJECT = 'Could not find the project. Run this from the project page.';
const UNCHECKED_ASSIGNEE =
  'The chosen assignee is not on a team of this project, so the ticket was left unassigned.';
const NO_LOG = 'Paste a log or pick a sample.';
const NO_ISSUE = 'Could not find the issue context.';
/** 프로젝트 페이지 context 의 프로젝트 ({ key, id }), 없으면 null */
const projectOf = (context) =>
  context?.extension?.project?.key ? context.extension.project : null;
const issueKeyOf = (context) => context?.extension?.issue?.key ?? null;
/** 이슈 패널의 프로젝트 키 (context 에 없으면 이슈 키 앞부분) */
const issueProjectKeyOf = (context) =>
  context?.extension?.project?.key ?? issueKeyOf(context)?.split('-')[0] ?? null;

/** 내장 샘플 (없으면 기본 샘플). 모르는 id 면 null */
const findSample = (sampleId) => sampleById(sampleId ?? DEFAULT_SAMPLE_ID);

/** invoke('getSamples'): 내장 샘플 로그 목록 */
export async function getSamples() {
  return { samples: SAMPLES };
}

/**
 * invoke('analyzeLog', { text }): 저장 없이 분석 결과와 티켓 초안만 돌려줍니다.
 * 로그 없이 EDID 만 넣었으면 { edidOnly: { edid, sinkSpec, modes } } (디스플레이 정보와 모드별 가능 여부)를 돌려줍니다.
 */
export async function analyzeLog({ payload }) {
  const text = payload?.text ?? '';
  if (!text.trim()) return fail(NO_LOG);
  const edidHex = edidOnlyHex(text);
  if (edidHex) {
    if (edidHex.length > MAX_EDID_HEX_CHARS)
      return fail('This EDID is too long. Paste the EDID of one display only.');
    const edid = parseEdidHex(edidHex);
    if (!edid) return fail('This is not an EDID. Paste at least 128 bytes of the display EDID.');
    return { edidOnly: { edid, ...evaluateEdidModes(edid) } };
  }
  const analysis = analyzeAndValidate(text);
  return { analysis, draft: buildTicketDraft(analysis, text), priorities: PRIORITY_ORDER };
}

/**
 * invoke('getDecision', { text }): 판정 게이트. 흐름은 flows/runGate 에 있고 여기서는 context 만 읽습니다.
 */
export async function getDecision({ payload, context }) {
  const project = projectOf(context);
  if (!project) return fail(NO_PROJECT);
  const text = payload?.text ?? '';
  if (!text.trim()) return fail(NO_LOG);
  const { gate } = await runGate({
    text,
    projectKey: project.key,
    projectId: project.id,
    cloudId: context?.cloudId,
  });
  return { gate };
}

/**
 * 쓰기 직전 서버 판정 게이트. 화면이 고른 결정이 서버 권고와 다르면 override 가 있어야 합니다.
 * @returns {Promise<{ gate } | { error, gate? }>}
 */
async function serverGate({ payload, context, project, chosen }) {
  const text = payload?.text ?? '';
  if (!text.trim()) return fail(NO_LOG);
  return confirmGate({
    text,
    projectKey: project.key,
    projectId: project.id,
    cloudId: context?.cloudId,
    chosen,
    override: payload?.override === true,
  });
}

/**
 * invoke('createTicket', { text, summary?, priority?, assigneeId?, override? }):
 * 서버에서 판정 게이트를 다시 돌리고(권고가 new 가 아니면 override 필요) 이슈를 만듭니다.
 * 분석 결과와 판정 기록(서버 권고 기준)을 이슈 속성에 저장합니다.
 */
export async function createTicket({ payload, context }) {
  const project = projectOf(context);
  if (!project) return fail(NO_PROJECT);
  const checked = await serverGate({ payload, context, project, chosen: 'new' });
  if (checked.error) return checked;
  // 화면이 고른 담당자는 서버 판정 게이트가 읽은 팀의 팀원일 때만 받습니다.
  const wanted = String(payload?.assigneeId ?? '').trim() || null;
  const assigneeId = isTeamMember(checked.gate.teams, wanted) ? wanted : null;
  const created = await createTicketFromLog({
    projectKey: project.key,
    text: payload.text,
    summary: payload?.summary,
    priority: payload?.priority,
    assigneeId,
    gate: gateRecordOf(checked.gate),
    accountId: context?.accountId,
  });
  if (wanted && !assigneeId && !created.error) {
    console.warn(`[createTicket] assignee ${wanted} is not a member of the project teams`);
    created.warnings = [...(created.warnings ?? []), UNCHECKED_ASSIGNEE];
  }
  return created;
}

/**
 * invoke('addEvidence', { text, issueKey, override? }): "기존 티켓에 근거 추가".
 * 서버에서 판정 게이트를 다시 돌리고(권고가 add 가 아니면 override 필요),
 * 같은 프로젝트의 이슈에만 코멘트를 달고 판정 기록을 덧붙입니다.
 */
export async function addEvidence({ payload, context }) {
  const project = projectOf(context);
  if (!project) return fail(NO_PROJECT);
  // 판정 게이트(외부 호출)를 돌리기 전에 대상 키부터 확인합니다.
  if (!projectIssueKey(payload?.issueKey, project.key)) return fail(wrongIssueKey(project.key));
  const checked = await serverGate({ payload, context, project, chosen: 'add' });
  if (checked.error) return checked;
  return addEvidenceToIssue({
    projectKey: project.key,
    issueKey: payload?.issueKey,
    text: payload.text,
    gate: gateRecordOf(checked.gate),
    accountId: context?.accountId,
  });
}

/** 분석 없는 이슈 패널에 보여 줄, 이슈 글에서 찾은 것의 요약 (본문은 보내지 않습니다). 못 찾거나 못 읽으면 null */
async function issueLogSummary(issueKey) {
  const result = await findIssueLog(issueKey);
  if (result.error) {
    console.warn(`[getIssueAnalysis] could not read the issue text: ${result.error}`);
    return null;
  }
  const { found } = result;
  if (!found) return null;
  return found.text
    ? { where: found.where, events: found.events }
    : { where: found.where, edid: true };
}

/** 이슈가 완료됐는지. 못 읽으면 false (원인 기록 안내만 빠집니다) */
async function isIssueDone(issueKey) {
  const status = await getIssueDone(issueKey);
  if (status.error) console.warn(`[getIssueAnalysis] ${status.error}`);
  return status.done === true;
}

/**
 * invoke('getIssueAnalysis'): 이슈 패널용. 저장된 분석 결과와 판정 기록 (없으면 null), 이슈 완료 여부(done).
 * 분석이 없으면 이슈 설명·코멘트에서 찾은 로그나 EDID 의 요약(found)도 돌려줍니다.
 */
export async function getIssueAnalysis({ context }) {
  const issueKey = issueKeyOf(context);
  if (!issueKey) return fail(NO_ISSUE);
  const [analysis, verdict, knowledge, done] = await Promise.all([
    getIssueProperty(issueKey),
    readVerdict(issueKey),
    readKnowledge(issueKey, issueProjectKeyOf(context)),
    isIssueDone(issueKey),
  ]);
  if (analysis.error) return analysis;
  return {
    done,
    issueKey,
    analysis: analysis.value,
    verdict: verdict.error ? null : verdict.value,
    outcomes: OUTCOME_LABELS,
    knowledge,
    causeCategories: CAUSE_CATEGORY_LABELS,
    ...(!analysis.value && { found: await issueLogSummary(issueKey) }),
  };
}

/** invoke('getKnownCauses'): 이슈 패널의 원인 선택 목록 (이 프로젝트의 원인 노드) */
export async function getKnownCauses({ context }) {
  const projectKey = issueProjectKeyOf(context);
  if (!projectKey) return fail(NO_ISSUE);
  return listKnownCauses(projectKey);
}

/**
 * invoke('confirmRootCause', { causeKey? | newCause?: { title, category }, countermeasure, verified }):
 * 이슈 패널에서 이 사례의 원인을 확정합니다. 단계·규칙·기기 정보는 이슈에 저장된 분석에서 서버가 읽습니다.
 */
export async function confirmRootCause({ payload, context }) {
  const issueKey = issueKeyOf(context);
  const projectKey = issueProjectKeyOf(context);
  if (!issueKey || !projectKey) return fail(NO_ISSUE);
  return runConfirmRootCause({
    projectKey,
    issueKey,
    input: payload ?? {},
    accountId: context?.accountId ?? null,
  });
}

/**
 * 분석이 없는 이슈에 로그를 분석해 저장합니다. 이미 분석이 있으면 덮어쓰지 않고, 그 밖에는 아무것도 쓰지 않습니다
 * (코멘트·판정 기록 없음). getIssueAnalysis 와 같은 모양을 돌려줍니다.
 */
async function storeIntoEmptyIssue(issueKey, text, { sample = null, refused }) {
  const [existing, verdict] = await Promise.all([
    getIssueProperty(issueKey),
    readVerdict(issueKey),
  ]);
  if (existing.error) return existing;
  if (existing.value) return fail(refused);

  const { analysis } = analyzeChecked(text);
  const stored = toStoredAnalysis(analysis, text, { sample });
  const saved = await setIssueProperty(issueKey, stored);
  if (saved.error) return saved;
  return {
    issueKey,
    analysis: stored,
    verdict: verdict.error ? null : verdict.value,
    outcomes: OUTCOME_LABELS,
    knowledge: { resolution: null, cause: null },
    causeCategories: CAUSE_CATEGORY_LABELS,
  };
}

/**
 * invoke('loadSampleAnalysis', { sampleId? }): 빈 이슈 패널의 원클릭 데모.
 * 내장 샘플의 분석 결과를 지금 이슈에 Simulated 표시와 함께 저장합니다.
 */
export async function loadSampleAnalysis({ payload, context }) {
  const issueKey = issueKeyOf(context);
  if (!issueKey) return fail(NO_ISSUE);
  const sample = findSample(payload?.sampleId);
  if (!sample) return fail('Unknown sample.');
  return storeIntoEmptyIssue(issueKey, sample.text, {
    sample,
    refused: 'This issue already has an analysis, so the sample was not loaded.',
  });
}

/**
 * invoke('analyzeIssueLog'): 빈 이슈 패널에서 이슈 설명·코멘트에 붙여 넣은 로그를 분석합니다.
 * 화면이 보낸 글을 믿지 않고 서버가 이슈를 다시 읽습니다. 로그는 분석해 이 이슈에 저장하고,
 * EDID 만 있으면 저장하지 않고 { edidOnly } (디스플레이 정보와 모드별 가능 여부)를 돌려줍니다.
 */
export async function analyzeIssueLog({ context }) {
  const issueKey = issueKeyOf(context);
  if (!issueKey) return fail(NO_ISSUE);
  const result = await findIssueLog(issueKey);
  if (result.error) return result;
  const { found } = result;
  if (!found) return fail('No HDMI log or EDID was found in this issue.');
  if (found.text) {
    return storeIntoEmptyIssue(issueKey, found.text, {
      refused: 'This issue already has an analysis, so it was not replaced.',
    });
  }
  const edid = parseEdidHex(found.edidHex);
  return { edidOnly: { edid, ...evaluateEdidModes(edid) } };
}

/** invoke('recordOutcome', { outcome }): 이슈 패널에서 재현 결과(Verdict)를 남깁니다. */
export async function recordOutcome({ payload, context }) {
  const issueKey = issueKeyOf(context);
  if (!issueKey) return fail(NO_ISSUE);
  const outcome = payload?.outcome;
  if (!OUTCOME_KEYS.includes(outcome)) return fail('Pick a reproduction outcome.');

  const existing = await readVerdict(issueKey);
  if (existing.error) return existing;
  const verdict = appendOutcome(existing.value, {
    at: new Date().toISOString(),
    outcome,
    actor: context?.accountId ?? null,
  });
  const saved = await setIssueProperty(issueKey, verdict, VERDICT_PROPERTY);
  if (saved.error) return saved;

  const comment = await addComment(issueKey, buildOutcomeComment(OUTCOME_LABELS[outcome]));
  return { verdict, warnings: comment.error ? [comment.error] : [] };
}

/** invoke('countDemoTickets'): 데모 값을 채우기 전에 지워질 데모 티켓 수 (확인 문구용, 쓰기 없음). */
export async function countDemoTickets({ context }) {
  const project = projectOf(context);
  if (!project) return fail(NO_PROJECT);
  return runCountDemoTickets(project.key);
}

/**
 * invoke('deleteDemoTickets'): 데모 값을 다시 채우기 전에 이전 데모 티켓을 지웁니다.
 * loadDemoHistory 와 호출을 나눠 각각 리졸버 시간 제한 안에 끝나게 합니다. 화면은 이것이 성공했을 때만 채우기를 부릅니다.
 */
export async function deleteDemoTickets({ context }) {
  const project = projectOf(context);
  if (!project) return fail(NO_PROJECT);
  return runDeleteDemoTickets(project.key);
}

/**
 * invoke('loadDemoHistory'): 프로젝트 페이지의 "데모 이력 불러오기".
 * 가상 과거 티켓을 만들고 해결된 것은 원인·조치 코멘트와 함께 완료 처리합니다.
 * 이전 데모 티켓은 지우지 않으므로 화면이 먼저 deleteDemoTickets 를 부릅니다.
 */
export async function loadDemoHistory({ context }) {
  const project = projectOf(context);
  if (!project) return fail(NO_PROJECT);
  return runLoadDemoHistory({
    projectKey: project.key,
    cloudId: context?.cloudId,
    projectId: project.id,
    accountId: context?.accountId,
  });
}

/**
 * invoke('generateScenarioLog', { scenarioId?, seed? }):
 * 시나리오와 시드로 결정론적 합성 로그를 만듭니다 (같은 시드 → 같은 로그). 저장하지 않습니다.
 */
export async function generateScenarioLog({ payload }) {
  const scenarioId = payload?.scenarioId ?? DEFAULT_SAMPLE_ID;
  if (!SCENARIO_CATALOG.some((s) => s.id === scenarioId)) {
    return fail(`Unknown scenario. Use one of: ${SCENARIO_CATALOG.map((s) => s.id).join(', ')}.`);
  }
  // 숫자 시드는 숫자로, 그 밖(문자열 시드)은 그대로. 같은 값이면 같은 로그입니다.
  const raw = String(payload?.seed ?? DEFAULT_SEED).trim() || String(DEFAULT_SEED);
  const seed = /^\d{1,9}$/.test(raw) ? Number(raw) : raw.slice(0, SEED_MAX_CHARS);
  return {
    text: generateSeededLog({ scenarioId, seed }),
    scenarioId,
    seed,
    scenarios: SCENARIO_CATALOG,
  };
}

/**
 * invoke('validateClaim', { text, claim? }): 인과 주장 하나를 로그와 대조합니다 (오염 차단 시연).
 * claim 이 없으면 일부러 틀린 주장(없는 줄 인용 + 단정 표현)을 서버에서 만들어 넣습니다.
 */
export async function validateClaim({ payload }) {
  const text = payload?.text ?? '';
  if (!text.trim()) return fail(NO_LOG);
  const analysis = analyzeAndValidate(text);
  const given = String(payload?.claim ?? '')
    .trim()
    .slice(0, CLAIM_MAX_CHARS);
  const claim = given || buildInjectedBadClaim(analysis);
  const report = validateReport({
    hits: analysis.hits,
    claims: [claim],
    text,
    hasSourceBlindSpot: analysis.causalValidation.hasSourceBlindSpot,
  });
  // 근거 목록(hits)은 analyzeLog 결과에 이미 있으므로 빼고 판정만 돌려줍니다.
  const validation = { ...report };
  delete validation.hits;
  return { injectedClaim: claim, injected: !given, validation };
}
