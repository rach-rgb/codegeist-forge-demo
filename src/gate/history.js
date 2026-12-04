/**
 * Resolution history (pure functions).
 * Orders done tickets of the same stage with the same rule first, and counts who resolved them to recommend an owner team.
 */

export const HISTORY_SHOWN = 5;
/** How many history items also load their action note (last comment) */
export const HISTORY_WITH_NOTES = 3;
const NOTE_MAX = 240;

const primaryOf = (analysis) => analysis?.hits?.[0] ?? null;

/** Labels for the history search: the stage of the top rule (other rules of the same stage are useful too, so the rule is only used for ordering). */
export function historyLabels(analysis) {
  const primary = primaryOf(analysis);
  return primary ? [`stage-${primary.stage}`] : [];
}

/** Puts history with the same rule label first (within a group, the original order = most recently resolved). */
export function rankHistory(analysis, items = []) {
  const primary = primaryOf(analysis);
  const ruleLabel = primary ? `rule-${primary.id.toLowerCase()}` : null;
  // Array.prototype.sort is stable, so the original order is kept inside each group.
  return items
    .map((item) => ({ ...item, sameRule: Boolean(ruleLabel && item.labels?.includes(ruleLabel)) }))
    .sort((a, b) => Number(b.sameRule) - Number(a.sameRule));
}

/** Count per resolver, most first. History without an assignee is not counted. */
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
 * Adds each member's same-stage resolved count (solved) and puts teams with the highest total first (ties keep the original order).
 * The decision gate recommends teams[0], so with history the team that has actually fixed this kind of failure is recommended.
 */
export function rankTeamsByHistory(teams = [], resolvers = []) {
  const solvedBy = new Map(resolvers.map((r) => [r.accountId, r.count]));
  return teams
    .map((team) => {
      const members = (team.members ?? []).map((m) => ({ ...m, solved: solvedBy.get(m.accountId) ?? 0 }));
      return { ...team, members, solved: members.reduce((sum, m) => sum + m.solved, 0) };
    })
    .sort((a, b) => b.solved - a.solved);
}

/** Shortens the last comment into one paragraph for display. */
export function shortNote(note) {
  if (!note) return null;
  const flat = String(note).replace(/\s*\n\s*/g, ' · ').trim();
  return flat.length > NOTE_MAX ? `${flat.slice(0, NOTE_MAX - 1)}…` : flat;
}
