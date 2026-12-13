import { ruleTicketLabel, stageTicketLabel } from '../constant/labels';
/**
 * 해결 이력 (순수 함수).
 * 같은 단계의 완료된 티켓을 같은 규칙 먼저 정렬하고, 누가 해결했는지 세어 담당 팀 추천에 씁니다.
 */

const NOTE_MAX = 240;

const primaryOf = (analysis) => analysis?.hits?.[0] ?? null;

/** 해결 이력 검색 라벨: 1순위 규칙의 단계 (같은 단계의 다른 규칙도 참고가 되므로 규칙은 정렬에만 씁니다). */
export function historyLabels(analysis) {
  const primary = primaryOf(analysis);
  return primary ? [stageTicketLabel(primary.stage)] : [];
}

/** 같은 규칙 라벨이 있는 이력을 앞으로 (그 안에서는 원래 순서 = 최근 해결 순). */
export function rankHistory(analysis, items = []) {
  const primary = primaryOf(analysis);
  const ruleLabel = primary ? ruleTicketLabel(primary.id) : null;
  // Array.prototype.sort 는 안정 정렬이라 같은 그룹 안에서는 원래 순서가 유지됩니다.
  return items
    .map((item) => ({ ...item, sameRule: Boolean(ruleLabel && item.labels?.includes(ruleLabel)) }))
    .sort((a, b) => Number(b.sameRule) - Number(a.sameRule));
}

/** 해결자별 건수, 많은 순. 담당자 없는 이력은 세지 않습니다. */
export function countResolvers(items = []) {
  const byId = new Map();
  for (const item of items) {
    const id = item.assignee?.accountId;
    if (!id) continue;
    const entry = byId.get(id) ?? { accountId: id, name: item.assignee.name, count: 0 };
    entry.count += 1;
    byId.set(id, entry);
  }
  return [...byId.values()].sort((a, b) => b.count - a.count);
}

/**
 * 팀원마다 같은 단계 해결 건수(solved)를 붙이고, 팀 합계가 많은 팀을 앞으로 둡니다 (같으면 원래 순서).
 * 판정 게이트는 teams[0] 을 담당 팀으로 추천하므로, 이력이 있으면 "실제로 고쳐 본 팀" 이 추천됩니다.
 */
export function rankTeamsByHistory(teams = [], resolvers = []) {
  const solvedBy = new Map(resolvers.map((r) => [r.accountId, r.count]));
  return teams
    .map((team) => {
      const members = (team.members ?? []).map((m) => ({
        ...m,
        solved: solvedBy.get(m.accountId) ?? 0,
      }));
      return { ...team, members, solved: members.reduce((sum, m) => sum + m.solved, 0) };
    })
    .sort((a, b) => b.solved - a.solved);
}

/**
 * 팀원 중 가장 적합한 담당자 1명을 고릅니다.
 * 추천 팀(teams[0])에서 accountId 가 있는 팀원을 우선 보며,
 * 1) 같은 단계 해결 건수(solved)가 많은 사람, 2) 같으면 현재 HDMI 담당 수(hdmiLoad)가 적은 사람을 고릅니다.
 */
export function recommendAssignee(teams = []) {
  for (const team of teams) {
    const candidates = (team.members ?? []).filter((m) => m?.accountId);
    if (!candidates.length) continue;
    const loadOf = (m) => (typeof m.hdmiLoad === 'number' ? m.hdmiLoad : Number.MAX_SAFE_INTEGER);
    const [best] = [...candidates].sort(
      (a, b) => (b.solved ?? 0) - (a.solved ?? 0) || loadOf(a) - loadOf(b),
    );
    return {
      accountId: best.accountId,
      name: best.name,
      teamId: team.id ?? null,
      teamName: team.name ?? null,
      solved: best.solved ?? 0,
      hdmiLoad: typeof best.hdmiLoad === 'number' ? best.hdmiLoad : null,
    };
  }
  return null;
}

/** 이 accountId 가 판정 게이트가 읽은 팀의 팀원인지 (화면이 보낸 담당자를 서버에서 확인할 때 씁니다). */
export const isTeamMember = (teams = [], accountId) =>
  Boolean(accountId) &&
  teams.some((team) => (team.members ?? []).some((member) => member.accountId === accountId));

/** 마지막 코멘트를 화면용 한 단락으로 줄입니다. */
export function shortNote(note) {
  if (!note) return null;
  const flat = String(note)
    .replace(/\s*\n\s*/g, ' · ')
    .trim();
  return flat.length > NOTE_MAX ? `${flat.slice(0, NOTE_MAX - 1)}…` : flat;
}
