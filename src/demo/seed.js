import HISTORY from './history.json';
import { RULES } from '../analysis/rules';
import { STAGES } from '../analysis/stages';
import { BASE_LABELS } from '../analysis/ticket';

/**
 * Pure functions that turn the demo history (simulated past tickets) into Jira issue fields.
 * Summaries and labels use the same format as tickets the app creates, so the decision gate's duplicate and history lookups find them.
 */

/**
 * Label shared by all demo history issues. Already created items are recognized by their seed-XX label (pressing twice creates no duplicates).
 * v2: the English demo history. Sites that loaded the earlier (Korean) history get a fresh English set, because the old
 * summaries no longer match the English summary prefix used for duplicate matching. Remove the old issues by hand.
 */
export const SEED_LABEL = 'hdmi-demo-seed-v2';
export const SEED_TEAMS = HISTORY.teams;

const ruleById = Object.fromEntries(RULES.map((rule) => [rule.id, rule]));
const stageLabel = (stageId) => STAGES.find((s) => s.id === stageId)?.label ?? stageId;

/** Key of the team that covers a stage (link / firmware). The source team covers no stage; items opt in with "team". */
export const teamKeyForStage = (stageId) =>
  Object.entries(SEED_TEAMS).find(([, team]) => team.covers.includes(stageId))?.[0] ?? null;

/** An item's own team (e.g. a source-side cause found through an EDID-stage rule), otherwise the team covering the rule's stage. */
const teamKeyForItem = (item, rule) => (item.team && SEED_TEAMS[item.team] ? item.team : teamKeyForStage(rule.stage));

const text = (value, marks) => ({ type: 'text', text: String(value), ...(marks ? { marks } : {}) });
const paragraph = (...content) => ({ type: 'paragraph', content });
const heading = (value) => ({ type: 'heading', attrs: { level: 3 }, content: [text(value)] });

/** Turns one history.json item into an issue definition. */
export function toSeedIssue(item) {
  const rule = ruleById[item.rule];
  if (!rule) throw new Error(`Demo history ${item.id}: unknown rule ${item.rule}`);
  const suffix = item.suffix ? ` (${item.suffix})` : '';
  return {
    id: item.id,
    stage: rule.stage,
    ruleId: rule.id,
    team: teamKeyForItem(item, rule),
    resolved: Boolean(item.resolved),
    relates: item.relates ?? [],
    summary: `[HDMI] ${stageLabel(rule.stage)}: ${rule.title}${suffix}`,
    priority: rule.priority,
    labels: [...BASE_LABELS, `stage-${rule.stage}`, `rule-${rule.id.toLowerCase()}`, SEED_LABEL, item.id],
    description: {
      type: 'doc',
      version: 1,
      content: [
        paragraph(text('Demo history (Simulated): a fictional past ticket created by "Load demo history" in HDMI Log Analyzer.', [{ type: 'em' }])),
        heading('Symptom'),
        paragraph(text(item.symptom)),
        heading('Cause'),
        paragraph(text(item.cause)),
      ],
    },
    /** Resolution comment. Shown as the "action" in the decision gate's resolution history. */
    resolutionComment: {
      type: 'doc',
      version: 1,
      content: [
        paragraph(text('Cause: ', [{ type: 'strong' }]), text(item.cause)),
        paragraph(text('Action: ', [{ type: 'strong' }]), text(item.fix)),
      ],
    },
  };
}

export const SEED_ISSUES = HISTORY.items.map(toSeedIssue);

/** Picks the team whose name matches each history.json match pattern; the rest are assigned in order. */
export function matchSeedTeams(teams = []) {
  const keys = Object.keys(SEED_TEAMS);
  const result = {};
  const used = new Set();
  for (const key of keys) {
    const pattern = new RegExp(SEED_TEAMS[key].match, 'i');
    const found = teams.find((t) => !used.has(t.id) && pattern.test(t.name ?? ''));
    if (found) {
      result[key] = found;
      used.add(found.id);
    }
  }
  const rest = teams.filter((t) => !used.has(t.id));
  for (const key of keys) {
    if (!result[key]) result[key] = rest.shift() ?? teams[0] ?? null;
  }
  return result;
}

/**
 * Picks an assignee per issue: members of the team covering the stage in turn, or fallbackAccountId (the person who clicked) if there are none.
 * @returns {Object<string, string|null>} seed id → accountId
 */
export function planAssignees(issues, teams, fallbackAccountId = null) {
  const byKey = matchSeedTeams(teams);
  const cursor = {};
  const plan = {};
  for (const issue of issues) {
    const members = (byKey[issue.team]?.members ?? []).filter((m) => m.accountId);
    if (members.length) {
      const i = cursor[issue.team] ?? 0;
      plan[issue.id] = members[i % members.length].accountId;
      cursor[issue.team] = i + 1;
    } else {
      plan[issue.id] = fallbackAccountId;
    }
  }
  return plan;
}
