import { buildLabReproRecipe, evaluateBandwidthAndCompatibility } from './bandwidthMatrix';
import { validateReport } from './causalValidator';
import { extractEdidFromEvents } from './edid';
import { assessSourceCoverage, buildHypotheses } from './hypotheses';
import { parseLog } from './parser';
import { derivePinAndSignalCheck, deriveTopologyAndCable } from './signalTelemetry';

/**
 * 분석 결과에 연결 구성·핀 점검·대역폭 판정·재현 레시피를 덧붙입니다. 순수 함수입니다.
 * 화면(AnalysisView), Jira 티켓 본문(ticket.js), Rovo/MCP 응답(rovo/solution.js)이 같은 값을 씁니다.
 * @param analysis analyzeAndValidate 결과 (저장된 이전 버전 분석도 받습니다)
 * @param {string} rawText 원본 로그. 없으면 analysis.log 를 씁니다.
 */
export function deriveEnrichedAnalysis(analysis = {}, rawText = '') {
  const effectiveLog = rawText || analysis.log || '';
  const parsed = effectiveLog
    ? parseLog(effectiveLog)
    : { header: analysis.header ?? {}, events: [] };
  const mergedHeader = Object.keys(parsed.header ?? {}).length
    ? parsed.header
    : (analysis.header ?? {});
  const coverage = assessSourceCoverage(parsed.events, analysis);

  const edid = analysis.edid !== undefined ? analysis.edid : extractEdidFromEvents(parsed.events);
  const topology = deriveTopologyAndCable(mergedHeader, parsed.events, edid, analysis);
  const pinChecks = derivePinAndSignalCheck(mergedHeader, parsed.events, edid);
  const bandwidth = evaluateBandwidthAndCompatibility({
    analysis,
    events: parsed.events,
    edid,
    topology,
  });
  const reproRecipe = buildLabReproRecipe({
    analysis,
    header: mergedHeader,
    events: parsed.events,
    topology,
    bandwidth,
    edid,
  });
  const hypotheses =
    Array.isArray(analysis.hypotheses) && analysis.hypotheses.length > 0
      ? analysis.hypotheses
      : buildHypotheses(analysis, parsed.events);
  // Analyses stored as v2 or earlier (still on sites) have no causalValidation, so compute it here.
  const validation =
    analysis.causalValidation ??
    validateReport({
      hits: analysis.hits ?? [],
      claims: [],
      text: effectiveLog,
      hasSourceBlindSpot: coverage.hasSourceBlindSpot,
    });

  return {
    effectiveLog,
    edid,
    topology,
    pinChecks,
    bandwidth,
    reproRecipe,
    hypotheses,
    validation,
  };
}
