import { analyzeAndValidate } from '../core/analysis';
import { evaluateEdidModes } from '../core/analysis/bandwidthMatrix';
import { edidOnlyHex, headerSpecs, parseEdidHex } from '../core/analysis/edid';
import { restoreLineBreaks } from '../core/analysis/parser';
import {
  ACTION_KEYS,
  buildEdidSolution,
  buildSolution,
  CHAT_WRITE_OFF,
  nextAfterAnalyze,
  nextAfterContext,
} from '../core/analysis/solution';
import { MAX_EDID_HEX_CHARS, MAX_LOG_CHARS } from '../core/constant/limits';
import { gateRecordOf } from '../core/gate/verdict';
import { sampleById, SAMPLE_IDS } from '../data/samples';
import { findIssueLog } from '../flows/issueLog';
import { runGate } from '../flows/runGate';
import { addEvidenceToIssue, createTicketFromLog, projectIssueKey } from '../flows/tickets';
import { getIssueProperty, getProjectId, getSiteUrl, issueUrl } from '../services/jira';
import { ISSUE_KEY, PROJECT_KEY } from '../core/constant/jira';
import { DECISION } from '../core/constant/gate';

/**
 * Rovo action 진입점 (manifest.yml 의 action 모듈). Forge 리졸버가 아니라 action 함수로 불립니다.
 * - payload: action inputs (logText, sampleId, issueKey, edidHex, projectKey, targetIssueKey) + payload.context
 *   (Jira 안에서 부르면 payload.context.jira 에 issueKey·projectKey·projectId, 그리고 cloudId)
 * - 입력은 LLM 이 채우므로 형식을 검사하고, 권한은 api.asUser() 로 Jira 가 다시 확인합니다.
 * 판정은 규칙이 하고, 응답은 core/analysis/solution.js 의 구조(diagnosis·guardrails·playbook·nextRecommendedAction)로 돌려줍니다.
 */

/** 쓰기 action 을 켜는 Forge 변수. 값이 정확히 'true' 일 때만 쓰고, 기본은 꺼짐입니다. */
export const WRITE_SWITCH = 'ROVO_WRITE_ENABLED';
const writeEnabled = (env) => env[WRITE_SWITCH] === 'true';
/** 로그를 고르는 입력 (edidHex 와 함께 받지 않습니다) */
const LOG_INPUTS = ['logText', 'sampleId', 'issueKey'];
/** 다음 도구 입력에서 로그 원문 자리를 대신하는 말 (응답에 로그를 다시 싣지 않습니다) */
const SAME_LOG_PLACEHOLDER = '<the same log text>';

/** 에이전트가 고쳐서 다시 부를 수 있게 붙이는 입력 예시 */
const INPUT_EXAMPLES = {
  sampleId: { sampleId: 'frl-fallback' },
  logText: {
    logText:
      '# source=Laptop-Wren14 sink=Monitor-Kite27 port=HDMI1\n09:14:02.120 SNK HPD state=HIGH\n09:14:02.340 SNK EDID_READ result=OK blocks=2 max_frl=12G',
  },
  issueKey: { issueKey: 'PROJ-123' },
  projectKey: { projectKey: 'PROJ' },
  edidHex: { edidHex: '<EDID bytes as hex, at least 256 hex characters (128 bytes)>' },
};

/**
 * 입력을 고쳐 다시 부르라는 오류. 에이전트가 스스로 재시도할 수 있게 고를 수 있는 값과 예시를 붙입니다.
 * @param {string} message 무엇이 틀렸는지
 * @param {string[]} accepts 받을 수 있는 입력 이름 (INPUT_EXAMPLES 의 키)
 */
function retryError(message, accepts = ['logText', 'sampleId', 'issueKey']) {
  return {
    error: message,
    howToFix: {
      validSampleIds: SAMPLE_IDS,
      issueKeyFormat: 'Jira issue key such as PROJ-123 (project key, dash, number)',
      projectKeyFormat: 'Jira project key in capitals, such as PROJ',
      logFormat:
        'One event per line: "HH:MM:SS.mmm SRC|SNK EVENT key=value". Optional device header lines: "# key=value".',
      examples: accepts.filter((k) => INPUT_EXAMPLES[k]).map((k) => INPUT_EXAMPLES[k]),
    },
  };
}

const jiraContext = (payload) => payload?.context?.jira ?? {};
const accountIdOf = (payload, context) =>
  context?.principal?.accountId ?? context?.accountId ?? payload?.context?.accountId ?? null;
const cloudIdFromAri = (ari) =>
  String(ari ?? '').match(/^ari:cloud:[^:]+::?([0-9a-f-]{8,})(?::|$)/i)?.[1] ?? null;
const cloudIdOf = (payload, context) =>
  context?.cloudId ??
  payload?.context?.cloudId ??
  cloudIdFromAri(context?.installContext ?? payload?.context?.installContext);
const clean = (value) =>
  String(value ?? '')
    .trim()
    .toUpperCase();

/**
 * 저장된 분석이 없는 이슈: 설명·최근 코멘트에 붙여 넣은 로그를 씁니다. EDID 만 있으면 { edidHex } 를 돌려줍니다.
 * @returns {Promise<{ text, source, logInput, sample } | { edidHex, source, logInput } | { error, howToFix }>}
 */
async function logFromIssueText(issueKey) {
  const result = await findIssueLog(issueKey);
  const found = result.error ? null : result.found;
  if (!found)
    return retryError(
      `Issue ${issueKey} has no stored HDMI analysis and no HDMI log in its description or recent comments. Pass the log as logText, or a built-in sampleId.`,
      ['logText', 'sampleId'],
    );
  const source = { kind: 'issue', issueKey, foundIn: found.where, simulated: false };
  if (!found.text)
    return { edidHex: found.edidHex, specs: found.specs, source, logInput: { issueKey } };
  return {
    text: found.text,
    source: { ...source, lines: found.text.split('\n').length },
    logInput: { issueKey },
    sample: null,
  };
}

/** EDID 만 있는 이슈로 판정 게이트를 부르면: 연결 로그가 필요하다고 돌려줍니다. */
const edidOnlyIssueError = (issueKey) =>
  retryError(
    `Issue ${issueKey} holds only display EDID data, not a connection log. Ask for the HDMI log and pass it as logText.`,
    ['logText', 'sampleId'],
  );

/** 이슈에 저장된 로그가 잘려 있을 때 분석 결과에 붙이는 안내 */
const TRUNCATED_ISSUE_LOG_NOTE =
  'The issue stores only the first part of the log, so this analysis covers that part. Pass the full log as logText for a complete result.';

/**
 * 분석할 로그를 고릅니다: logText → sampleId → issueKey(저장된 분석의 원본 로그, 없으면 이슈 설명·코멘트의 로그) → 지금 보고 있는 이슈.
 * @returns {Promise<{ text, source, logInput, sample } | { edidHex, source, logInput } | { error, howToFix }>}
 */
export async function resolveLog(payload) {
  // 줄바꿈 복원과 줄 세기 전에 자릅니다. 넘는 부분은 파서도 읽지 않습니다.
  const rawLog = String(payload?.logText ?? '');
  const logText = restoreLineBreaks(rawLog.slice(0, MAX_LOG_CHARS)).trim();
  if (logText === SAME_LOG_PLACEHOLDER)
    return retryError(
      'logText holds the placeholder, not the log. Pass the original log text again, unchanged.',
      ['logText'],
    );
  if (logText) {
    const truncated = rawLog.length > MAX_LOG_CHARS;
    return {
      text: logText,
      source: {
        kind: 'logText',
        lines: logText.split('\n').length,
        ...(truncated && { truncated: true, maxChars: MAX_LOG_CHARS }),
      },
      logInput: { logText: SAME_LOG_PLACEHOLDER },
      sample: null,
    };
  }

  const sampleId = String(payload?.sampleId ?? '').trim();
  if (sampleId) {
    const sample = sampleById(sampleId.toLowerCase());
    if (!sample)
      return retryError(`Unknown sampleId "${sampleId}". Use one of: ${SAMPLE_IDS.join(', ')}.`, [
        'sampleId',
      ]);
    return {
      text: sample.text,
      source: { kind: 'sample', sampleId: sample.id, title: sample.title, simulated: true },
      logInput: { sampleId: sample.id },
      sample,
    };
  }

  const issueKey = clean(payload?.issueKey) || clean(jiraContext(payload).issueKey);
  if (issueKey) {
    if (!ISSUE_KEY.test(issueKey))
      return retryError(`"${issueKey}" is not a Jira issue key. Use the form PROJ-123.`, [
        'issueKey',
      ]);
    const stored = await getIssueProperty(issueKey);
    if (stored.error)
      return retryError(
        `Could not read issue ${issueKey} (${stored.error}). Check the key and that you can see the issue.`,
        ['issueKey', 'logText'],
      );
    if (!stored.value?.log) return logFromIssueText(issueKey);
    return {
      text: stored.value.log,
      source: {
        kind: 'issue',
        issueKey,
        logTruncated: Boolean(stored.value.logTruncated),
        ...(stored.value.logTruncated && { note: TRUNCATED_ISSUE_LOG_NOTE }),
        simulated: Boolean(stored.value.sample),
      },
      logInput: { issueKey },
      sample: null,
    };
  }

  return retryError('No log given. Pass logText, a built-in sampleId, or an issueKey.');
}

/**
 * 판정 게이트에 쓸 프로젝트: projectKey 입력 → 지금 보고 있는 프로젝트 → issueKey 의 앞부분.
 * @returns {Promise<{ projectKey, projectId } | { error, howToFix }>}
 */
export async function resolveProject(payload) {
  const ctx = jiraContext(payload);
  const projectKey =
    clean(payload?.projectKey) ||
    clean(ctx.projectKey) ||
    clean(payload?.issueKey).split('-')[0] ||
    clean(payload?.targetIssueKey).split('-')[0] ||
    clean(ctx.issueKey).split('-')[0];
  if (!projectKey)
    return retryError('No Jira project given. Pass projectKey (for example PROJ).', ['projectKey']);
  if (!PROJECT_KEY.test(projectKey))
    return retryError(`"${projectKey}" is not a Jira project key. Use capitals, such as PROJ.`, [
      'projectKey',
    ]);
  if (ctx.projectId && clean(ctx.projectKey) === projectKey)
    return { projectKey, projectId: String(ctx.projectId) };
  const found = await getProjectId(projectKey);
  if (found.error)
    return retryError(`${found.error}. Check the project key and your access.`, ['projectKey']);
  return { projectKey, projectId: found.id };
}

/** 사람이 확인하는 판정 게이트 (프로젝트 페이지) 안내 링크 */
async function gateLink(projectKey) {
  const siteUrl = await getSiteUrl();
  return issueUrl(siteUrl, projectKey);
}

const gateHint = (url) =>
  `Open ${url}, then the "HDMI Log Analyzer" tab of the project, paste the same log and follow the next step.`;

/** 판정 게이트 action 에 로그 대신 EDID 만 왔으면 고쳐 부르라는 오류, 아니면 null */
function edidInsteadOfLog(payload) {
  const logText = restoreLineBreaks(String(payload?.logText ?? '').slice(0, MAX_LOG_CHARS));
  const onlyEdid = String(payload?.edidHex ?? '').trim() || edidOnlyHex(logText);
  return onlyEdid
    ? retryError(
        'Only display EDID data was given. This needs a connection log: ask for the HDMI log and pass it as logText.',
        ['logText', 'sampleId'],
      )
    : null;
}

/**
 * edidHex 만 받았을 때: EDID 해석과 대표 모드 가능 여부. 로그 입력과 같이 오면 고쳐 부르라고 돌려줍니다.
 * @returns {object | null} edidHex 가 없으면 null
 */
function analyzeEdidOnly(payload) {
  const given = String(payload?.edidHex ?? '').trim();
  const logText = restoreLineBreaks(String(payload?.logText ?? '').slice(0, MAX_LOG_CHARS));
  // 에이전트가 EDID 만 logText 로 넘긴 경우도 EDID 점검으로 봅니다.
  const edidHex = given || edidOnlyHex(logText) || '';
  if (!edidHex) return null;
  if (given && LOG_INPUTS.some((k) => String(payload?.[k] ?? '').trim()))
    return retryError(
      'Give either edidHex or a log input (logText, sampleId or issueKey), not both. To analyze a log together with the EDID, add a header line "# edid=<hex>" at the top of logText.',
      ['edidHex', 'logText'],
    );
  if (edidHex.length > MAX_EDID_HEX_CHARS)
    return retryError(
      `edidHex is too long (${edidHex.length} characters, at most ${MAX_EDID_HEX_CHARS}). Pass only the EDID bytes of one display.`,
      ['edidHex'],
    );
  const edid = parseEdidHex(edidHex);
  if (!edid)
    return retryError(
      'edidHex is not an EDID. Pass only the hex bytes, at least 128 bytes (256 hex characters); spaces, line breaks and 0x prefixes are fine.',
      ['edidHex'],
    );
  return buildEdidSolution(edid, evaluateEdidModes(edid), headerSpecs(logText));
}

/** action: analyze-hdmi-log (GET). 저장하지 않습니다. */
export async function analyzeHdmiLog(payload) {
  const edidOnly = analyzeEdidOnly(payload);
  if (edidOnly) return edidOnly;
  const log = await resolveLog(payload);
  if (log.error) return log;
  if (log.edidHex) {
    const edid = parseEdidHex(log.edidHex);
    const solution = buildEdidSolution(edid, evaluateEdidModes(edid), log.specs);
    return { ...solution, source: { ...log.source, bytes: solution.source.bytes } };
  }
  const analysis = analyzeAndValidate(log.text);
  return buildSolution(analysis, {
    source: log.source,
    logText: log.text,
    nextRecommendedAction: nextAfterAnalyze(analysis, log.logInput),
  });
}

/** 판정 게이트의 알려진 원인을 채팅 응답용으로 (과거 사례의 확정 원인이지 이 로그의 증명은 아님) */
const knownCausesForChat = (known) =>
  (known?.items ?? []).map((item) => ({
    causeKey: item.causeKey,
    cause: item.title,
    category: item.categoryLabel,
    tickets: item.cases,
    verifiedFixes: item.verified,
    fix: item.countermeasure,
    sameRule: item.sameRule,
    matchesThisLog: item.matches,
    models: item.models,
    customers: item.customers,
    firmwareConcentration: item.firmware
      ? `${item.firmware.count} of ${item.firmware.of} tickets on sink firmware ${item.firmware.value}`
      : null,
    sameModelAndFirmware: item.sameFirmware,
    fixedBy: item.fixedBy.map((p) => p.name),
    ticketKeys: item.caseLinks.map((c) => c.key),
  }));

/** action: find-related-context (GET). 판정 게이트를 돌려 중복·해결 이력·담당 팀·추천을 돌려줍니다. 쓰지 않습니다. */
export async function findRelatedContext(payload, context, env = process.env) {
  const edidOnly = edidInsteadOfLog(payload);
  if (edidOnly) return edidOnly;
  const log = await resolveLog(payload);
  if (log.error) return log;
  if (log.edidHex) return edidOnlyIssueError(log.source.issueKey);
  const project = await resolveProject(payload);
  if (project.error) return project;

  const { analysis, gate } = await runGate({
    text: log.text,
    projectKey: project.projectKey,
    projectId: project.projectId,
    cloudId: cloudIdOf(payload, context),
  });
  const gateUrl = await gateLink(project.projectKey);
  return {
    ...buildSolution(analysis, {
      source: log.source,
      logText: log.text,
      history: gate.history,
      nextRecommendedAction: nextAfterContext(gate, {
        logInput: log.logInput,
        projectKey: project.projectKey,
        gateUrl,
        writeEnabled: writeEnabled(env),
      }),
    }),
    relatedContext: {
      projectKey: project.projectKey,
      recommendation: {
        decision: gate.recommendation.decision,
        reasons: gate.recommendation.reasons ?? [],
        duplicateKey: gate.recommendation.duplicateKey ?? null,
        priority: gate.recommendation.priority ?? null,
      },
      openDuplicates: gate.duplicates.items.map((d) => ({
        key: d.key,
        summary: d.summary,
        status: d.status ?? null,
        url: d.url ?? null,
      })),
      duplicateSearch: gate.duplicates.note,
      ownerTeams: gate.teams.slice(0, 3).map((t) => ({
        name: t.name,
        solvedSameStage: t.solved ?? 0,
        members: (t.members ?? []).length,
      })),
      recommendedAssignee: gate.recommendation.assignee ?? null,
      historyNote: gate.history.note,
      knownCauses: knownCausesForChat(gate.knownCauses),
      teamworkGraphError: gate.teamworkGraphError ?? null,
      gateUrl,
    },
  };
}

/** 쓰지 않고 끝낼 때의 응답 (사람이 판정 게이트에서 이어가도록) */
const notWritten = (reason, gateUrl, extra = {}) => ({
  written: false,
  reason,
  fallback: { gateUrl, howTo: gateHint(gateUrl) },
  ...extra,
});

/**
 * action: create-or-add-evidence (CREATE). 사용자가 동의한 뒤에만 부르도록 description 에 적혀 있습니다.
 * 채팅 쓰기가 켜져 있고(WRITE_SWITCH) 서버 판정 게이트가 권하는 것만 씁니다:
 * 'new' 면 targetIssueKey 없이 새 티켓, 'add' 면 targetIssueKey 가 열린 중복 후보일 때만 근거 추가.
 * 'hold'·'normal' 은 어떤 입력으로도 쓰지 않습니다. 사람의 판단(override)은 프로젝트 페이지에만 있습니다.
 */
export async function createOrAddEvidence(payload, context, env = process.env) {
  const edidOnly = edidInsteadOfLog(payload);
  if (edidOnly) return edidOnly;
  const log = await resolveLog(payload);
  if (log.error) return log;
  if (log.edidHex) return edidOnlyIssueError(log.source.issueKey);
  const project = await resolveProject(payload);
  if (project.error) return project;
  const { projectKey } = project;
  const gateUrl = await gateLink(projectKey);

  if (!writeEnabled(env)) return notWritten(CHAT_WRITE_OFF, gateUrl);

  const accountId = accountIdOf(payload, context);
  const { analysis, gate } = await runGate({
    text: log.text,
    projectKey,
    projectId: project.projectId,
    cloudId: cloudIdOf(payload, context),
  });
  const record = gateRecordOf(gate);
  const { decision, duplicateKey, reasons = [] } = gate.recommendation;
  if (decision !== DECISION.NEW && decision !== DECISION.ADD)
    return notWritten(
      `The recommended next step is "${decision}", so nothing was written. ${reasons.join(' ')}`.trim(),
      gateUrl,
      { collectBeforeRetry: gate.holdHints ?? [], verdict: analysis.verdict },
    );

  /** 게이트가 고른 중복 티켓에 더하라고 다시 부를 입력을 안내합니다 */
  const pointToDuplicate = (reason) =>
    notWritten(
      `${reason} Call ${ACTION_KEYS.write} again with targetIssueKey "${duplicateKey}" to add to it, after the user agrees.`,
      gateUrl,
      {
        nextRecommendedAction: {
          inputs: { ...log.logInput, projectKey, targetIssueKey: duplicateKey },
        },
      },
    );

  const target = clean(payload?.targetIssueKey);
  if (target) {
    if (!projectIssueKey(target, projectKey))
      return retryError(
        `targetIssueKey must be an issue in project ${projectKey}, such as ${projectKey}-123.`,
        ['issueKey'],
      );
    if (decision !== DECISION.ADD)
      return notWritten(
        `No open ticket matches this log, so no evidence was added to ${target}.`,
        gateUrl,
      );
    if (!gate.duplicates.items.some((item) => item.key === target))
      return pointToDuplicate(
        `${target} is not an open duplicate for this log, so nothing was written.`,
      );
    const added = await addEvidenceToIssue({
      projectKey,
      issueKey: target,
      text: log.text,
      gate: record,
      accountId,
    });
    if (added.error) return notWritten(added.error, gateUrl);
    return { written: true, action: 'evidence-added', issue: added, gateUrl };
  }

  if (decision === DECISION.ADD)
    return pointToDuplicate(`An open ticket already covers this (${duplicateKey}).`);

  // 판정 게이트가 추천한 담당자에게 배정해 티켓이 미배정으로 남지 않게 합니다 (Jira 가 거절하면 미배정 + 경고).
  const created = await createTicketFromLog({
    projectKey,
    text: log.text,
    assigneeId: gate.recommendation.assignee?.accountId ?? null,
    gate: record,
    accountId,
    sample: log.sample,
  });
  if (created.error) return notWritten(created.error, gateUrl);
  return { written: true, action: 'created', issue: created, gateUrl };
}
