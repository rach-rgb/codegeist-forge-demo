import { HOST_EXONERATION_PATTERN, OVERCLAIM_PATTERNS } from './causalValidator';
import { deriveEnrichedAnalysis } from './enriched';
import { parseLog } from './parser';
import { isPcWindowsCapture, isVideoOn, stageLabel } from './stages';
import { CAPTURE_HINTS } from '../constant/stages';
import { VERDICT } from '../constant/verdict';
import { holdHints } from '../gate/recommend';
import { EVENT } from '../constant/events';

/**
 * Rovo action / MCP 도구 응답 만들기 (순수 함수).
 * 외부 에이전트(Rovo, Claude, Cursor)가 받은 결과를 그대로 말로 옮겨도 틀리지 않도록
 * 진단·근거 줄·금지 표현·다음 도구를 구조화해서 돌려줍니다. 판정은 규칙(LLM 없음)이 하고,
 * 에이전트는 이 결과를 설명만 합니다.
 */

export const ACTION_KEYS = {
  analyze: 'analyze-hdmi-log',
  context: 'find-related-context',
  write: 'create-or-add-evidence',
};

const EDID_ONLY_INSTRUCTIONS = [
  'This checks what the display advertises in its EDID. It cannot tell why a connection failed or which stage broke; do not present it as a diagnosis.',
  'Bandwidth figures are estimates from standard timings. A mode that fits can still fail on a weak cable, adapter or source port.',
];

const VERDICT_MEANING = {
  issue: 'At least one rule matched with evidence lines that exist in the log.',
  normal: 'No rule matched and the connection reached VIDEO ON. No ticket is needed.',
  unknown: 'No rule matched, but VIDEO ON is missing too. The log is not complete enough to judge.',
  empty: 'No recognizable events. The log format is wrong or the text is not an HDMI log.',
};

/** 판정 설명. Windows PC 리포트는 화면 켜짐·꺼짐을 기록하지 않으므로 "화면 켜짐 없음"을 누락처럼 말하지 않습니다. */
const PC_REPORT_UNKNOWN =
  'No rule matched. A Windows PC report records only sleep resumes and display driver recoveries, so it cannot show whether video came on.';
const verdictMeaning = (analysis) =>
  analysis.verdict === VERDICT.UNKNOWN && isPcWindowsCapture(analysis.header?.capture)
    ? PC_REPORT_UNKNOWN
    : VERDICT_MEANING[analysis.verdict];

const CITATION_POLICY =
  'Cite only the line numbers in verifiedEvidenceLines, quoting the raw text exactly. Never invent, renumber or paraphrase log lines.';

const ruleView = (hit) => ({
  id: hit.id,
  title: hit.title,
  stage: hit.stage,
  stageLabel: stageLabel(hit.stage),
  priority: hit.priority,
  condition: hit.condition,
  candidateCauses: hit.causes,
});

function headline(analysis) {
  const primary = analysis.hits[0];
  if (primary) {
    const stage = analysis.stages.find((s) => s.id === primary.stage);
    return `${primary.id} ${primary.title} at the ${stageLabel(primary.stage)} stage (${stage?.status ?? 'unknown'}), suggested priority ${primary.priority}.`;
  }
  if (analysis.verdict === VERDICT.NORMAL)
    return 'Normal connection: reached VIDEO ON with no rule matched.';
  return verdictMeaning(analysis) ?? 'No diagnosis.';
}

/** 마지막 VIDEO 줄로 화면이 어떻게 끝났는지 한 문장 */
function outcomeSentence(events, requestedMode) {
  const video = events.filter((e) => e.type === EVENT.VIDEO).at(-1);
  if (!video) return 'The log does not show whether video came on.';
  if (!isVideoOn(video)) return `Video was off at the end of the log (line ${video.line}).`;
  const shown = video.attrs.mode;
  if (!shown) return `Video came on (line ${video.line}).`;
  // "1920x1080@60Hz" 와 "1920x1080@60" 은 같은 모드로 봅니다.
  const sameMode = (mode) => String(mode).toLowerCase().replace(/hz$/, '');
  const lower =
    requestedMode && sameMode(requestedMode) !== sameMode(shown)
      ? ` instead of the requested ${requestedMode}`
      : '';
  return `Video came on at ${shown}${lower} (line ${video.line}).`;
}

/**
 * 채팅에서 먼저 들려줄 상황 설명: 증상 → 계기 → 첫 실패 → 화면 결과 순서의 짧은 문장, 근거 줄, 이 로그로 볼 수 없는 것,
 * 사람에게 더 물어볼 것. 규칙 결과와 로그 줄만으로 만듭니다 (추측 없음).
 */
function buildSituation(analysis, events, errorLocation) {
  const symptom = analysis.header?.symptom;
  const sentences = symptom ? [`Reported symptom: "${symptom}".`] : [];
  const primary = analysis.hits[0];
  if (primary && errorLocation) {
    const failure = `first failure is on line ${errorLocation.line} at the ${errorLocation.stageLabel} stage, matching ${primary.id} ${primary.title}.`;
    const { trigger } = errorLocation;
    sentences.push(
      trigger
        ? `${trigger.seconds} s after the ${trigger.label} (line ${trigger.line}), the ${failure}`
        : `The ${failure}`,
    );
  } else if (analysis.verdict === VERDICT.NORMAL) {
    sentences.push('No rule matched.');
  } else {
    sentences.push(verdictMeaning(analysis) ?? 'No diagnosis.');
  }
  if (events.length) sentences.push(outcomeSentence(events, analysis.requestedMode));

  const cited = new Set([
    ...(errorLocation?.trigger ? [errorLocation.trigger.line] : []),
    ...(errorLocation ? [errorLocation.line] : []),
    ...events
      .filter((e) => e.type === EVENT.VIDEO)
      .slice(-1)
      .map((e) => e.line),
  ]);
  return {
    summary: sentences.join(' '),
    keyLines: events
      .filter((e) => cited.has(e.line))
      .map((e) => ({ line: e.line, time: e.time, raw: e.raw })),
    cannotSee: CAPTURE_HINTS[String(analysis.header?.capture ?? '').toLowerCase()] ?? null,
    askFor: analysis.verdict === VERDICT.NORMAL ? [] : holdHints(analysis),
  };
}

/** EDID 바이트 해석 요약. 로그에 edid=<hex> 가 없으면 null */
export function edidSummary(edid) {
  if (!edid) return null;
  // extensions·missingExtensionBlocks 가 없는 이전 형식의 저장된 분석도 받습니다.
  const extensions = edid.extensions ?? [];
  const missing = edid.missingExtensionBlocks ?? 0;
  const badBlocks = extensions.filter((e) => !e.checksumOk);
  const problems = [];
  if (!edid.validHeader) problems.push('EDID header bytes are wrong');
  if (!edid.baseChecksumOk) problems.push('base block checksum does not match');
  badBlocks.forEach((e) =>
    problems.push(`extension block ${e.index} (${e.kind}) checksum does not match`),
  );
  if (missing)
    problems.push(
      `${missing} extension block(s) announced by the base block are missing from the dump`,
    );
  if (edid.extensionChecksumOk === false && !badBlocks.length && !missing)
    problems.push('extension block checksum does not match');
  return {
    validHeader: edid.validHeader,
    checksumOk: edid.checksumOk,
    manufacturerId: edid.manufacturer,
    productCode: edid.productCode,
    modelName: edid.modelName ?? null,
    edidVersion: edid.edidVersion,
    extensionCount: edid.extensionCount ?? null,
    extensionBlocks: extensions.map((e) => ({
      index: e.index,
      kind: e.kind,
      checksumOk: e.checksumOk,
    })),
    missingExtensionBlocks: missing,
    preferredTiming: edid.preferredTiming ?? null,
    maxFrl: edid.maxFrl ?? null,
    maxTmdsClockMhz: edid.maxTmdsClockMhz ?? null,
    hfVsdbPresent: edid.hfVsdbPresent,
    hdr: { hdr10: Boolean(edid.hdr?.hdr10), hlg: Boolean(edid.hdr?.hlg) },
    vrr: edid.vrr ?? null,
    dsc1p2: Boolean(edid.dsc1p2),
    cecPhysicalAddress: edid.cecPhysicalAddress ?? null,
    rawBytes: edid.rawBytes,
    interpretation: problems.length
      ? `EDID bytes are not trustworthy: ${problems.join('; ')}.`
      : `EDID bytes are consistent${edid.maxFrl ? `; the sink advertises Max_FRL_Rate ${edid.maxFrl} in HF-VSDB` : ''}.`,
  };
}

/** 에이전트가 넘지 말아야 할 선: 인용 가능한 줄, 금지 표현, PC 블라인드 스팟 */
export function guardrails(analysis) {
  const causal = analysis.causalValidation ?? {};
  const pc = (analysis.hypotheses ?? []).find((h) => h.kind === 'pc-blindspot');
  const hasSourceBlindSpot = Boolean(causal.hasSourceBlindSpot);
  const forbiddenOverclaims = OVERCLAIM_PATTERNS.map((p) => p.label);
  if (!pc?.canRuleOut) forbiddenOverclaims.push('rules out all PC / the PC side is innocent');
  const instructions = [CITATION_POLICY];
  if (hasSourceBlindSpot)
    instructions.push(
      'Source (PC/GPU) events are missing: say the PC side is unverified and ask for source-side logs. Do not blame the sink or cable as the only cause.',
    );
  if (causal.uncertainContext)
    instructions.push(
      'Evidence is thin or incomplete: present causes as candidates, not as a confirmed root cause.',
    );
  return {
    hasSourceBlindSpot,
    canRuleOutSource: Boolean(pc?.canRuleOut),
    uncertainContext: Boolean(causal.uncertainContext),
    verifiedEvidenceLines: analysis.hits.flatMap((hit) =>
      hit.evidence.map((e) => ({ line: e.line, raw: e.raw, rule: hit.id })),
    ),
    droppedEvidenceLines: analysis.validation?.dropped?.length ?? 0,
    forbiddenOverclaims,
    hostExonerationBlocked: !pc?.canRuleOut,
    hostExonerationPattern: HOST_EXONERATION_PATTERN.source,
    instructions,
  };
}

/**
 * 링크 진단: 대역폭·픽셀 클럭, 싱크 포트 한도, 케이블 vs 포트 판정, 5경로 대안, 연결 구성, 핀·SCDC 점검.
 * 화면의 같은 절과 같은 계산(deriveEnrichedAnalysis)입니다.
 */
export function linkDiagnosis({ bandwidth, topology, pinChecks }) {
  const mode = (m) =>
    m
      ? {
          mode: m.mode,
          bpc: m.bpc,
          pixelClockMhz: m.pixelClockMhz,
          tmdsGbps: m.tmdsGbps,
          requiredSpec: m.requiredSpec,
        }
      : null;
  return {
    requestedMode: mode(bandwidth?.requested),
    requestedMode10bpc: mode(bandwidth?.requested10bpc),
    sinkCapability: bandwidth?.sinkSpec
      ? {
          label: bandwidth.sinkSpec.label,
          maxClockMhz: bandwidth.sinkSpec.maxClockMhz,
          maxGbps: bandwidth.sinkSpec.maxGbps,
          fromEdid: bandwidth.sinkSpec.fromEdid,
        }
      : null,
    verdict: bandwidth?.verdictHeadline ?? null,
    recommendation: bandwidth?.actionAdvice ?? null,
    deepColorSettingSuspect: Boolean(bandwidth?.deepColorOffSuspect),
    topology: topology
      ? {
          source: topology.source,
          sink: topology.sink,
          connectionPath: topology.connectionPath,
          hasAdapterOrRepeater: topology.hasAdapterOrRepeater,
          cable: {
            status: topology.cable.status,
            badge: topology.cable.badge,
            summary: topology.cable.summary,
          },
        }
      : null,
    pinChecks: (pinChecks ?? []).map((p) => ({
      pin: p.pin,
      level: p.level,
      status: p.status,
      basis: p.basis,
      detail: p.detail,
    })),
  };
}

const reproSteps = (analysis) => [...new Set(analysis.hits.flatMap((hit) => hit.repro ?? []))];

/** 해결 이력(판정 게이트 history.items)을 플레이북용으로 줄입니다. */
const pastResolutions = (history) =>
  (history?.items ?? []).map((item) => ({
    key: item.key,
    summary: item.summary,
    url: item.url ?? null,
    resolvedAt: item.resolvedAt ?? null,
    resolvedBy: item.assignee?.name ?? null,
    sameRule: item.sameRule ?? null,
    lastComment: item.note ?? null,
  }));

/**
 * 공통 응답 뼈대.
 * @param analysis analyzeAndValidate 결과
 * @param {{ source, logText, history?, nextRecommendedAction }} extra logText 는 분석한 원본 로그
 */
export function buildSolution(
  analysis,
  { source, logText = '', history = null, nextRecommendedAction },
) {
  const enriched = deriveEnrichedAnalysis(analysis, logText);
  const { events } = parseLog(logText);
  return {
    source,
    diagnosis: {
      situation: buildSituation(analysis, events, enriched.errorLocation),
      verdict: analysis.verdict,
      verdictMeaning: verdictMeaning(analysis),
      headline: headline(analysis),
      primaryRule: analysis.hits[0] ? ruleView(analysis.hits[0]) : null,
      otherRules: analysis.hits.slice(1).map((h) => ({ id: h.id, title: h.title })),
      stages: analysis.stages.map((s) => ({ id: s.id, label: s.label, status: s.status })),
      lastOk: analysis.lastOk,
      firstFail: analysis.firstFail,
      errorLocation: enriched.errorLocation,
      requestedMode: analysis.requestedMode,
      devices: analysis.header,
      hypotheses: (analysis.hypotheses ?? []).map((h) => ({
        id: h.id,
        kind: h.kind,
        title: h.title,
        summary: h.summary,
        canRuleOut: h.canRuleOut,
        evidenceLines: h.evidenceLines ?? [],
      })),
    },
    edidSummary: edidSummary(analysis.edid),
    linkDiagnosis: linkDiagnosis(enriched),
    guardrails: guardrails(analysis),
    playbook: {
      suggestedReproSteps: reproSteps(analysis),
      labReproRecipe: enriched.reproRecipe?.lines ?? [],
      pastResolutions: pastResolutions(history),
    },
    nextRecommendedAction,
  };
}

/**
 * edidHex 만 받았을 때의 응답: EDID 해석과 대표 모드별 가능 여부. 로그 진단은 없습니다.
 * @param edid parseEdidHex 결과
 * @param capability evaluateEdidModes 결과
 * @param specs 로그 머리줄의 기기 정보 (headerSpecs). 없으면 devices 를 넣지 않습니다.
 */
export function buildEdidSolution(edid, { sinkSpec, modes }, specs = {}) {
  return {
    source: { kind: 'edidHex', bytes: edid.rawBytes },
    ...(Object.keys(specs).length && { devices: specs }),
    edidSummary: edidSummary(edid),
    capability: {
      sinkCapability: {
        label: sinkSpec.label,
        maxClockMhz: sinkSpec.maxClockMhz,
        maxGbps: sinkSpec.maxGbps,
      },
      modes,
    },
    guardrails: { instructions: EDID_ONLY_INSTRUCTIONS },
    nextRecommendedAction: {
      tool: null,
      reason: `To diagnose a failure, ask for the connection log and call ${ACTION_KEYS.analyze} again with logText. Add the EDID as a header line "# edid=<hex>" at the top of that log.`,
    },
  };
}

/** analyze-hdmi-log 다음 단계 */
export function nextAfterAnalyze(analysis, logInput) {
  if (analysis.verdict === VERDICT.ISSUE)
    return {
      tool: ACTION_KEYS.context,
      reason:
        'Before writing to Jira, check open duplicates, resolution history and the owner team for this stage.',
      inputs: { ...logInput, projectKey: '<Jira project key, e.g. PROJ>' },
    };
  if (analysis.verdict === VERDICT.NORMAL)
    return { tool: null, reason: 'The connection is normal. Do not create a ticket.' };
  return {
    tool: null,
    reason:
      'The log is not enough to decide. Ask the user for a fuller log covering HPD → EDID → link → HDCP → VIDEO, then call analyze-hdmi-log again.',
  };
}

/** 채팅 쓰기가 꺼져 있을 때의 안내 */
export const CHAT_WRITE_OFF = 'Writing from chat is turned off for this app.';

/**
 * find-related-context 다음 단계: 판정 게이트 추천을 그대로 따릅니다.
 * 채팅 쓰기가 꺼져 있으면 쓰기 도구를 권하지 않고 프로젝트 페이지를 안내합니다.
 * @param gate runGate 의 gate
 */
export function nextAfterContext(gate, { logInput, projectKey, gateUrl, writeEnabled = false }) {
  const { decision, duplicateKey, reasons = [] } = gate.recommendation;
  const review = `A person can also review this in the Next step section of the project page (${gateUrl}).`;
  if (!writeEnabled && (decision === 'new' || decision === 'add'))
    return {
      tool: null,
      reason:
        `${reasons.join(' ')} ${CHAT_WRITE_OFF} Do not offer to write; a person can do it in the Next step section of the project page (${gateUrl}).`.trim(),
    };
  if (decision === 'new')
    return {
      tool: ACTION_KEYS.write,
      reason: `${reasons.join(' ')} Create a new ticket after the user agrees. ${review}`.trim(),
      inputs: { ...logInput, projectKey },
    };
  if (decision === 'add')
    return {
      tool: ACTION_KEYS.write,
      reason:
        `${reasons.join(' ')} Add this log as evidence to ${duplicateKey} instead of opening a duplicate. ${review}`.trim(),
      inputs: { ...logInput, projectKey, targetIssueKey: duplicateKey },
    };
  if (decision === 'normal')
    return { tool: null, reason: 'The connection is normal. Do not create a ticket.' };
  return {
    tool: null,
    reason:
      `Hold: do not write to Jira yet. ${reasons.join(' ')} Do not offer to write or call ${ACTION_KEYS.write}, even if the user asks; ask for the missing logs instead.`.trim(),
    collectBeforeRetry: gate.holdHints ?? [],
  };
}
