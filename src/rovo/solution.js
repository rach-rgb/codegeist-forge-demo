import { HOST_EXONERATION_PATTERN, OVERCLAIM_PATTERNS } from '../core/analysis/causalValidator';
import { deriveEnrichedAnalysis } from '../core/analysis/enriched';
import { stageLabel } from '../core/analysis/stages';
import { SAMPLES } from '../data/samples';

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

export const SAMPLE_IDS = SAMPLES.map((s) => s.id);

/** 에이전트가 고쳐서 다시 부를 수 있게 붙이는 입력 예시 */
export const INPUT_EXAMPLES = {
  sampleId: { sampleId: 'frl-fallback' },
  logText: {
    logText:
      '# source=Laptop-Wren14 sink=Monitor-Kite27 port=HDMI1\n09:14:02.120 SNK HPD state=HIGH\n09:14:02.340 SNK EDID_READ result=OK blocks=2 max_frl=12G',
  },
  issueKey: { issueKey: 'PROJ-123' },
  projectKey: { projectKey: 'PROJ' },
  edidHex: { edidHex: '<EDID bytes as hex, at least 256 hex characters (128 bytes)>' },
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

const CITATION_POLICY =
  'Cite only the line numbers in verifiedEvidenceLines, quoting the raw text exactly. Never invent, renumber or paraphrase log lines.';

/**
 * 입력을 고쳐 다시 부르라는 오류. 에이전트가 스스로 재시도할 수 있게 고를 수 있는 값과 예시를 붙입니다.
 * @param {string} message 무엇이 틀렸는지
 * @param {string[]} accepts 받을 수 있는 입력 이름 (INPUT_EXAMPLES 의 키)
 */
export function retryError(message, accepts = ['logText', 'sampleId', 'issueKey']) {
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
  if (analysis.verdict === 'normal')
    return 'Normal connection: reached VIDEO ON with no rule matched.';
  return VERDICT_MEANING[analysis.verdict] ?? 'No diagnosis.';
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
    alternativePaths: (bandwidth?.matrix ?? []).map((row) => ({
      path: row.path,
      status: row.status,
      badge: row.badge,
      impact: row.impact,
    })),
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
      voltageBand: p.voltageBand,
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
  return {
    source,
    diagnosis: {
      verdict: analysis.verdict,
      verdictMeaning: VERDICT_MEANING[analysis.verdict],
      headline: headline(analysis),
      primaryRule: analysis.hits[0] ? ruleView(analysis.hits[0]) : null,
      otherRules: analysis.hits.slice(1).map((h) => ({ id: h.id, title: h.title })),
      stages: analysis.stages.map((s) => ({ id: s.id, label: s.label, status: s.status })),
      lastOk: analysis.lastOk,
      firstFail: analysis.firstFail,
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
 */
export function buildEdidSolution(edid, { sinkSpec, modes }) {
  return {
    source: { kind: 'edidHex', bytes: edid.rawBytes },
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
      reason: `To diagnose a failure, ask for the connection log and call ${ACTION_KEYS.analyze} again with logText. Put the EDID in that log as an EDID_READ line with edid=<hex>.`,
    },
  };
}

/** analyze-hdmi-log 다음 단계 */
export function nextAfterAnalyze(analysis, logInput) {
  if (analysis.verdict === 'issue')
    return {
      tool: ACTION_KEYS.context,
      reason:
        'Before writing to Jira, check open duplicates, resolution history and the owner team for this stage.',
      inputs: { ...logInput, projectKey: '<Jira project key, e.g. PROJ>' },
    };
  if (analysis.verdict === 'normal')
    return { tool: null, reason: 'The connection is normal. Do not create a ticket.' };
  return {
    tool: null,
    reason:
      'The log is not enough to decide. Ask the user for a fuller log covering HPD → EDID → link → HDCP → VIDEO, then call analyze-hdmi-log again.',
  };
}

/**
 * find-related-context 다음 단계: 판정 게이트 추천을 그대로 따릅니다.
 * @param gate runGate 의 gate
 */
export function nextAfterContext(gate, { logInput, projectKey, gateUrl }) {
  const { decision, duplicateKey, reasons = [] } = gate.recommendation;
  const review = `A person can also review this in the decision gate on the project page (${gateUrl}).`;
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
    reason: `Hold: do not write to Jira yet. ${reasons.join(' ')}`.trim(),
    collectBeforeRetry: gate.holdHints ?? [],
  };
}
