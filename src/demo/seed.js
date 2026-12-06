import HISTORY from './history.json';
import { ruleById } from '../core/analysis/rules';
import { stageLabel } from '../core/analysis/stages';
import { BASE_LABELS, summaryTag } from '../core/analysis/ticket';
import { SEED_LABEL } from '../core/constant/demo';
import {
  CAUSE_CATEGORY_KEYS,
  CAUSE_CONFIRMED_LABEL,
  CAUSE_LABEL,
} from '../core/constant/knowledge';
import {
  buildCauseDescription,
  buildCauseProperty,
  buildResolution,
  causeSummary,
} from '../core/gate/knowledge';

/**
 * 데모 이력(가상 과거 티켓)을 Jira 이슈 필드로 바꾸는 순수 함수들.
 * 요약·라벨은 앱이 만드는 티켓과 같은 형식이라, 판정 게이트의 중복 후보·해결 이력 조회에 그대로 걸립니다.
 * v3: 원인 노드(알려진 원인)와 해결된 항목의 원인 확정 기록도 만듭니다 (지식 그래프).
 */

const SEED_TEAMS = HISTORY.teams;
const SEED_CAUSES = HISTORY.causes;

/** 단계를 맡는 팀 키 (link / firmware). source 팀은 맡는 단계가 없고, 항목이 "team" 으로 직접 고릅니다. */
const teamKeyForStage = (stageId) =>
  Object.entries(SEED_TEAMS).find(([, team]) => team.covers.includes(stageId))?.[0] ?? null;

/** 항목이 고른 팀 (예: EDID 단계 규칙으로 찾은 소스 측 원인), 없으면 규칙 단계를 맡는 팀 */
const teamKeyForItem = (item, rule) =>
  item.team && SEED_TEAMS[item.team] ? item.team : teamKeyForStage(rule.stage);

const text = (value, marks) => ({ type: 'text', text: String(value), ...(marks ? { marks } : {}) });
const paragraph = (...content) => ({ type: 'paragraph', content });
const heading = (value) => ({ type: 'heading', attrs: { level: 3 }, content: [text(value)] });

/** history.json 항목 하나를 이슈 정의로 바꿉니다. */
function toSeedIssue(item) {
  const rule = ruleById(item.rule);
  if (!rule) throw new Error(`Demo history ${item.id}: unknown rule ${item.rule}`);
  if (item.cause && !SEED_CAUSES[item.cause])
    throw new Error(`Demo history ${item.id}: unknown cause ${item.cause}`);
  const { symptom, causeText, fix } = item;
  const suffix = item.suffix ? ` (${item.suffix})` : '';
  const confirmed = Boolean(item.resolved && item.cause);
  return {
    id: item.id,
    stage: rule.stage,
    ruleId: rule.id,
    team: teamKeyForItem(item, rule),
    resolved: Boolean(item.resolved),
    relates: item.relates ?? [],
    cause: confirmed ? item.cause : null,
    verified: item.verified === true,
    fix,
    devices: item.devices ?? {},
    summary: `${summaryTag(rule.id)} ${stageLabel(rule.stage)}: ${rule.title}${suffix}`,
    priority: rule.priority,
    labels: [
      ...BASE_LABELS,
      `stage-${rule.stage}`,
      `rule-${rule.id.toLowerCase()}`,
      ...(confirmed ? [CAUSE_CONFIRMED_LABEL] : []),
      SEED_LABEL,
      item.id,
    ],
    description: {
      type: 'doc',
      version: 1,
      content: [
        paragraph(
          text(
            'Demo history (Simulated): a fictional past ticket created by "Load demo history" in HDMI Log Analyzer.',
            [{ type: 'em' }],
          ),
        ),
        heading('Symptom'),
        paragraph(text(symptom)),
        heading('Cause'),
        paragraph(text(causeText)),
      ],
    },
    /** 해결 코멘트. 판정 게이트의 해결 이력에 "조치" 로 보입니다. */
    resolutionComment: {
      type: 'doc',
      version: 1,
      content: [
        paragraph(text('Cause: ', [{ type: 'strong' }]), text(causeText)),
        paragraph(text('Action: ', [{ type: 'strong' }]), text(fix)),
      ],
    },
  };
}

/** 데모 이력 이슈 정의 */
export const seedIssues = () => HISTORY.items.map(toSeedIssue);

/**
 * 원인 노드 정의: 해결된 항목이 가리키는 원인만, history.json 순서대로.
 * 설명의 "첫 대책" 은 그 원인을 가리키는 첫 항목의 조치입니다.
 */
export function seedCauses(issues = seedIssues()) {
  return Object.entries(SEED_CAUSES)
    .map(([id, cause]) => {
      if (!CAUSE_CATEGORY_KEYS.includes(cause.category))
        throw new Error(`Demo cause ${id}: unknown category ${cause.category}`);
      const first = issues.find((i) => i.cause === id);
      if (!first) return null;
      return {
        id,
        title: cause.title,
        category: cause.category,
        summary: causeSummary(cause.title),
        labels: [CAUSE_LABEL, SEED_LABEL],
        description: buildCauseDescription({ ...cause, countermeasure: first.fix }),
        property: buildCauseProperty(cause),
      };
    })
    .filter(Boolean);
}

/**
 * 해결된 항목의 원인 확정 기록. 앱이 만드는 것과 같은 모양이 되도록, 항목의 규칙과 기기 정보를
 * 저장된 분석 결과 모양(hits, header)으로 넘겨 buildResolution 을 씁니다.
 * @param cause { key, title, category } Jira 에 만든 원인 노드
 */
export const seedResolution = (issue, cause, at) =>
  buildResolution({
    cause,
    countermeasure: issue.fix,
    verified: issue.verified,
    stored: { hits: [{ id: issue.ruleId, stage: issue.stage }], header: issue.devices },
    at,
  });

/** 팀 이름이 history.json 의 match 패턴과 맞는 팀을 고르고, 없으면 순서대로 씁니다. */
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
 * 이슈마다 담당자를 정합니다: 단계를 맡는 팀의 팀원을 돌아가며, 팀원이 없으면 fallbackAccountId(누른 사람).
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
