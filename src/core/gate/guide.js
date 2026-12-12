import { GUIDE_KIND, ROUTE_TEXT } from '../constant/gateGuide';

/**
 * 판정 게이트 결과(gate)와 분석(analysis)에서 일반 사용자에게 보여 줄 안내를 만듭니다. 순수 함수입니다.
 * 해결책이 있으면 그것을, 없으면 가벼운 점검을, 그리고 올리고 나면 어디로 가는지를 알려 줍니다.
 */

const MAX_CHECKS = 3;
const MAX_FIX_TICKETS = 3;

/** 규칙이 제안하는 간단한 점검 (중복 없이 앞에서 MAX_CHECKS 개) */
export function quickChecks(analysis) {
  return [...new Set((analysis?.hits ?? []).flatMap((hit) => hit.repro ?? []))].slice(
    0,
    MAX_CHECKS,
  );
}

/** 티켓이 가게 될 곳: 팀·담당자·붙을 기존 티켓 */
export function ticketRoute(gate) {
  const rec = gate.recommendation ?? {};
  const team = (gate.teams ?? []).find((t) => t.id === rec.teamId) ?? gate.teams?.[0] ?? null;
  return {
    decision: rec.decision,
    text: ROUTE_TEXT[rec.decision] ?? '',
    teamName: team?.name ?? null,
    assigneeName: rec.assignee?.name ?? null,
    duplicateKey: rec.duplicateKey ?? null,
    duplicateUrl:
      (gate.duplicates?.items ?? []).find((item) => item.key === rec.duplicateKey)?.url ?? null,
    duplicateCount: gate.duplicates?.items?.length ?? 0,
  };
}

/**
 * @returns {{ kind, fix: string|null, fixedCount: number, sameFirmware: boolean,
 *   fixedBy: string|null, fixTickets: Array<{ key, url }>, checks: string[], hints: string[], route }}
 */
export function buildGateGuide(analysis, gate) {
  const decision = gate.recommendation?.decision;
  const best = gate.knownCauses?.items?.[0] ?? null;
  const base = {
    fix: null,
    fixedCount: 0,
    sameFirmware: false,
    fixedBy: null,
    fixTickets: [],
    checks: quickChecks(analysis),
    hints: [],
    route: ticketRoute(gate),
  };
  if (decision === 'normal') return { ...base, kind: GUIDE_KIND.NORMAL, checks: [] };
  if (decision === 'hold') {
    return { ...base, kind: GUIDE_KIND.NEED_INFO, hints: gate.holdHints ?? [] };
  }
  if (!best) return { ...base, kind: GUIDE_KIND.CHECKS };
  return {
    ...base,
    kind: best.verified > 0 ? GUIDE_KIND.PROVEN : GUIDE_KIND.FIXED,
    fix: best.countermeasure,
    fixedCount: best.verified > 0 ? best.verified : best.cases,
    sameFirmware: Boolean(best.sameFirmware),
    fixedBy: best.fixedBy?.[0]?.name ?? null,
    fixTickets: (best.caseLinks ?? []).slice(0, MAX_FIX_TICKETS),
  };
}
