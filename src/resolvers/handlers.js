import { analyzeLog as runAnalysis } from '../analysis';
import { buildEvidenceComment, buildOutcomeComment, buildTicketDraft, PRIORITY_ORDER } from '../analysis/ticket';
import { validateEvidence } from '../analysis/validator';
import { DECISIONS, holdHints, matchDuplicates, mergeJudgement, ruleRecommendation } from '../gate/recommend';
import { countResolvers, HISTORY_SHOWN, HISTORY_WITH_NOTES, historyLabels, rankHistory, rankTeamsByHistory, shortNote } from '../gate/history';
import { appendOutcome, appendRecord, buildRecord, OUTCOMES, reproCount } from '../gate/verdict';
import { SAMPLES } from '../samples';
import { loadDemoHistory as runLoadDemoHistory } from '../demo/loader';
import {
  addComment,
  createIssue,
  getIssueProperty,
  getLastCommentText,
  getSiteUrl,
  issueUrl,
  searchOpenIssuesByLabels,
  searchResolvedIssuesByLabels,
  setIssueProperty,
  VERDICT_PROPERTY,
} from '../services/jira';
import { judge } from '../services/judge';
import { getTeamContext, PAGE_SIZE } from '../services/teamworkGraph';

/** The raw log is stored up to this length so the issue property stays within its size limit (32KB). */
export const STORED_LOG_CHARS = 12000;
const SUMMARY_MAX = 255;
const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;
/** Includes localized status names, because Jira returns status names in the site language (e.g. Korean sites). */
const CLOSED_STATUS = /done|closed|resolved|완료|닫힘|해결/i;

const NO_PROJECT = 'Could not find the project. Run this from the project page.';
const NO_ISSUE = 'Could not find the issue context.';
const NO_LOG = 'Paste a log or pick a sample.';

const fail = (error) => ({ error });

/**
 * invoke('getSamples'): built-in sample logs.
 * spikeImage: TEMPORARY. true only when the Forge variable SPIKE_IMAGE is 1, to show the SVG image check on the project page.
 */
export async function getSamples(_request, env = process.env) {
  return { samples: SAMPLES, spikeImage: env.SPIKE_IMAGE === '1' };
}

/** invoke('analyzeLog', { text }): returns the analysis and the ticket draft without storing anything. */
export async function analyzeLog({ payload }) {
  const text = payload?.text ?? '';
  if (!text.trim()) return fail(NO_LOG);
  const analysis = runAnalysis(text);
  return { analysis, draft: buildTicketDraft(analysis), priorities: PRIORITY_ORDER };
}

/** Sample used by the one-click demos when none is given */
export const DEFAULT_SAMPLE_ID = 'frl-fallback';
/** Label on issues created by the one-click demo, so they are easy to find and clean up */
export const DEMO_ISSUE_LABEL = 'hdmi-demo-sample';

/** Built-in sample by id (the default sample when none is given). null for an unknown id. */
const findSample = (sampleId) => SAMPLES.find((s) => s.id === (sampleId ?? DEFAULT_SAMPLE_ID)) ?? null;

/** Marks stored analyses that came from a built-in sample, so the panel can show they are simulated. */
const sampleInfo = (sample) => ({ id: sample.id, title: sample.title, kind: sample.kind });

/** Just enough of the analysis for the panel to redraw it (stored in an issue property) */
export function toStoredAnalysis(analysis, text, { sample = null } = {}) {
  return {
    ...(sample ? { sample: sampleInfo(sample) } : {}),
    version: 1,
    analyzedAt: new Date().toISOString(),
    verdict: analysis.verdict,
    header: analysis.header,
    requestedMode: analysis.requestedMode,
    eventCount: analysis.eventCount,
    stages: analysis.stages,
    lastOk: analysis.lastOk,
    firstFail: analysis.firstFail,
    hits: analysis.hits.map(({ id, title, stage, priority, condition, causes, evidence }) => ({
      id,
      title,
      stage,
      priority,
      condition,
      causes,
      evidence,
    })),
    log: text.slice(0, STORED_LOG_CHARS),
    logTruncated: text.length > STORED_LOG_CHARS,
  };
}

/** Re-analyzes on the server and checks the evidence lines with the Validator. */
function analyzeAndValidate(text) {
  const analysis = runAnalysis(text);
  const { hits, dropped } = validateEvidence(analysis.hits, text);
  return { analysis: { ...analysis, hits }, dropped };
}

const droppedWarning = (dropped) => `The Validator removed ${dropped} evidence line(s) that are not in the log.`;

const duplicateLabels = (analysis) => {
  const primary = analysis.hits[0];
  return primary ? [`stage-${primary.stage}`, `rule-${primary.id.toLowerCase()}`] : [];
};

/**
 * Duplicate candidates: Teamwork Graph (same summary prefix among the project's 25 most recent work items) → if that fails or is empty, JQL (open issues with the same labels).
 */
async function findDuplicates(analysis, projectKey, twg) {
  if (twg.items?.length) {
    const items = matchDuplicates(analysis, twg.items).filter((i) => !CLOSED_STATUS.test(i.status ?? ''));
    return { source: 'twg', items, note: `Teamwork Graph · among the ${PAGE_SIZE} most recently updated items in this project` };
  }
  const reason = twg.error ? `Teamwork Graph is unavailable (${twg.error}),` : 'Teamwork Graph returned nothing,';
  const jql = await searchOpenIssuesByLabels(projectKey, duplicateLabels(analysis));
  if (jql.error) {
    console.warn(`[getDecision] JQL fallback failed: ${jql.error}`);
    return { source: null, items: [], note: `${reason} and the JQL fallback also failed: ${jql.error}` };
  }
  return { source: 'jql', items: jql.items, note: `${reason} so JQL was used (open issues with the same stage and rule labels)` };
}

/**
 * Resolution history: done tickets of the same stage (same rule first) and who resolved them; the first few also include the last comment (the action taken).
 * The decision gate continues even if this fails.
 */
async function findHistory(analysis, projectKey) {
  const labels = historyLabels(analysis);
  if (!labels.length) return { items: [], resolvers: [], note: null };
  const found = await searchResolvedIssuesByLabels(projectKey, labels);
  if (found.error) {
    console.warn(`[getDecision] resolution history search failed: ${found.error}`);
    return { items: [], resolvers: [], note: found.error };
  }
  const ranked = rankHistory(analysis, found.items);
  const shown = ranked.slice(0, HISTORY_SHOWN);
  const [siteUrl, notes] = await Promise.all([
    getSiteUrl(),
    Promise.all(shown.slice(0, HISTORY_WITH_NOTES).map((item) => getLastCommentText(item.key))),
  ]);
  return {
    items: shown.map((item, i) => ({ ...item, url: issueUrl(siteUrl, item.key), note: shortNote(notes[i]) })),
    resolvers: countResolvers(ranked),
    total: ranked.length,
    note: `Done tickets of the same stage (${labels.join(', ')}), same rule first`,
  };
}

/**
 * invoke('getDecision', { text }): decision gate.
 * Combines the rule recommendation, Teamwork Graph context and (if configured) Jev into a recommended decision. Does not write to Jira.
 */
export async function getDecision({ payload, context }) {
  const project = context?.extension?.project;
  if (!project?.key) return fail(NO_PROJECT);
  const text = payload?.text ?? '';
  if (!text.trim()) return fail(NO_LOG);

  const analysis = runAnalysis(text);
  if (analysis.verdict === 'normal') {
    const rule = ruleRecommendation(analysis);
    return {
      gate: {
        recommendation: mergeJudgement(rule, null),
        rule,
        judge: { provider: 'skipped' },
        duplicates: { source: null, items: [], note: null },
        history: { items: [], resolvers: [], note: null },
        teams: [],
        holdHints: [],
      },
    };
  }

  const [twg, history] = await Promise.all([
    getTeamContext({ cloudId: context?.cloudId, projectId: project.id }),
    findHistory(analysis, project.key),
  ]);
  const duplicates = await findDuplicates(analysis, project.key, twg);
  // Teams whose members have actually resolved this stage come first (teams[0] is the recommended owner team)
  const teams = rankTeamsByHistory(twg.teams ?? [], history.resolvers);
  const rule = ruleRecommendation(analysis, duplicates.items);
  const judgement = await judge(analysis, { duplicates: duplicates.items, teams });
  const recommendation = mergeJudgement(rule, judgement, {
    threshold: judgement.threshold,
    duplicates: duplicates.items,
    teams,
  });

  return {
    gate: {
      recommendation,
      rule,
      judge: {
        provider: judgement.provider,
        status: judgement.provider === 'none' ? 'off' : judgement.error ? 'error' : 'ok',
        error: judgement.error ?? null,
        model: judgement.model ?? null,
        threshold: judgement.threshold,
        answers: judgement.answers ?? null,
      },
      duplicates,
      history,
      teams,
      teamworkGraphError: twg.error ?? null,
      holdHints: holdHints(analysis),
      decisions: DECISIONS,
    },
  };
}

/**
 * invoke('createTicket', { text, summary?, priority?, gate? }):
 * Re-analyzes the log on the server, creates the issue, and stores the analysis and the decision record in issue properties.
 * From the UI it only takes the summary, priority and gate info (for the record).
 */
export async function createTicket({ payload, context }) {
  const projectKey = context?.extension?.project?.key;
  if (!projectKey) return fail(NO_PROJECT);
  return createTicketFromLog({
    projectKey,
    text: payload?.text ?? '',
    summary: payload?.summary,
    priority: payload?.priority,
    gate: payload?.gate,
    accountId: context?.accountId,
  });
}

/** Shared by createTicket and createDemoIssue: analyze, validate, create the issue, store the analysis and the decision record. */
async function createTicketFromLog({ projectKey, text, summary: wanted, priority: wantedPriority, gate, accountId, sample = null }) {
  const { analysis, dropped } = analyzeAndValidate(text);
  const draft = buildTicketDraft(analysis);
  if (!draft) return fail('No problem was found in this log, so no ticket was created.');

  const summary = String(wanted ?? '').trim().slice(0, SUMMARY_MAX) || draft.summary;
  const priority = PRIORITY_ORDER.includes(wantedPriority) ? wantedPriority : draft.priority;
  const description = sample
    ? {
        ...draft.description,
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: `Demo issue from the built-in sample "${sample.title}" (${sample.kind}). The log is synthetic and the devices are fictional.`,
                marks: [{ type: 'em' }],
              },
            ],
          },
          ...draft.description.content,
        ],
      }
    : draft.description;

  const created = await createIssue({
    projectKey,
    summary,
    priority,
    labels: sample ? [...draft.labels, DEMO_ISSUE_LABEL] : draft.labels,
    description,
  });
  if (created.error) return created;

  const warnings = [...created.warnings];
  if (dropped) warnings.push(droppedWarning(dropped));

  const saved = await setIssueProperty(created.key, toStoredAnalysis(analysis, text, { sample }));
  if (saved.error) warnings.push(`${saved.error}. The panel will not show the analysis.`);

  const record = buildRecord({
    decision: 'new',
    gate,
    ruleDecision: ruleRecommendation(analysis).decision,
    analysis,
    accountId,
  });
  const verdictSaved = await setIssueProperty(created.key, appendRecord(null, record), VERDICT_PROPERTY);
  if (verdictSaved.error) warnings.push(`Could not save the decision record (${verdictSaved.error}).`);

  return { ...created, warnings };
}

/**
 * invoke('createDemoIssue', { sampleId? }): one-click demo on the project page.
 * Creates a ticket from a built-in sample (default: the FRL fallback sample) with the same flow as createTicket,
 * skipping the decision gate. The sample is picked on the server; the UI sends only its id.
 */
export async function createDemoIssue({ payload, context }) {
  const projectKey = context?.extension?.project?.key;
  if (!projectKey) return fail(NO_PROJECT);
  const sample = findSample(payload?.sampleId);
  if (!sample) return fail('Unknown sample.');
  const created = await createTicketFromLog({ projectKey, text: sample.text, accountId: context?.accountId, sample });
  return created.error ? created : { ...created, sample: sampleInfo(sample) };
}

/**
 * invoke('addEvidence', { text, issueKey, gate? }): "add evidence to an existing ticket".
 * Comments only on issues of the same project and appends to the decision record.
 */
export async function addEvidence({ payload, context }) {
  const projectKey = context?.extension?.project?.key;
  if (!projectKey) return fail(NO_PROJECT);
  const issueKey = String(payload?.issueKey ?? '').trim().toUpperCase();
  if (!ISSUE_KEY.test(issueKey) || !issueKey.startsWith(`${projectKey}-`)) {
    return fail(`Pick an issue key from this project (${projectKey}).`);
  }

  const { analysis, dropped } = analyzeAndValidate(payload?.text ?? '');
  if (analysis.verdict !== 'issue') return fail('No problem was found in this log, so no evidence was added.');

  const existing = await getIssueProperty(issueKey, VERDICT_PROPERTY);
  if (existing.error) return existing;
  const count = reproCount(existing.value) + 1;

  const comment = await addComment(issueKey, buildEvidenceComment(analysis, { reproCount: count }));
  if (comment.error) return comment;

  const warnings = [];
  if (dropped) warnings.push(droppedWarning(dropped));
  const record = buildRecord({
    decision: 'add',
    gate: payload?.gate,
    ruleDecision: ruleRecommendation(analysis).decision,
    analysis,
    accountId: context?.accountId,
  });
  const saved = await setIssueProperty(issueKey, appendRecord(existing.value, record), VERDICT_PROPERTY);
  if (saved.error) warnings.push(`Could not save the decision record (${saved.error}).`);

  const siteUrl = await getSiteUrl();
  return { key: issueKey, url: issueUrl(siteUrl, issueKey), reproCount: count, warnings };
}

/** invoke('getIssueAnalysis'): for the issue panel. The stored analysis and decision record (null if none) */
export async function getIssueAnalysis({ context }) {
  const issueKey = context?.extension?.issue?.key;
  if (!issueKey) return fail(NO_ISSUE);
  const [analysis, verdict] = await Promise.all([
    getIssueProperty(issueKey),
    getIssueProperty(issueKey, VERDICT_PROPERTY),
  ]);
  if (analysis.error) return analysis;
  return { issueKey, analysis: analysis.value, verdict: verdict.error ? null : verdict.value, outcomes: OUTCOMES };
}

/**
 * invoke('loadSampleAnalysis', { sampleId? }): one-click demo in an empty issue panel.
 * Stores the analysis of a built-in sample on the current issue, marked as simulated. Never overwrites an existing analysis,
 * and writes nothing else (no comment, no decision record). Returns the same shape as getIssueAnalysis.
 */
export async function loadSampleAnalysis({ payload, context }) {
  const issueKey = context?.extension?.issue?.key;
  if (!issueKey) return fail(NO_ISSUE);
  const sample = findSample(payload?.sampleId);
  if (!sample) return fail('Unknown sample.');

  const [existing, verdict] = await Promise.all([
    getIssueProperty(issueKey),
    getIssueProperty(issueKey, VERDICT_PROPERTY),
  ]);
  if (existing.error) return existing;
  if (existing.value) return fail('This issue already has an analysis, so the sample was not loaded.');

  const stored = toStoredAnalysis(runAnalysis(sample.text), sample.text, { sample });
  const saved = await setIssueProperty(issueKey, stored);
  if (saved.error) return saved;
  return { issueKey, analysis: stored, verdict: verdict.error ? null : verdict.value, outcomes: OUTCOMES };
}

/** invoke('recordOutcome', { outcome }): records a reproduction outcome (verdict) from the issue panel. */
export async function recordOutcome({ payload, context }) {
  const issueKey = context?.extension?.issue?.key;
  if (!issueKey) return fail(NO_ISSUE);
  const outcome = payload?.outcome;
  if (!OUTCOMES[outcome]) return fail('Pick a reproduction outcome.');

  const existing = await getIssueProperty(issueKey, VERDICT_PROPERTY);
  if (existing.error) return existing;
  const verdict = appendOutcome(existing.value, {
    at: new Date().toISOString(),
    outcome,
    actor: context?.accountId ?? null,
  });
  const saved = await setIssueProperty(issueKey, verdict, VERDICT_PROPERTY);
  if (saved.error) return saved;

  const comment = await addComment(issueKey, buildOutcomeComment(OUTCOMES[outcome]));
  return { verdict, warnings: comment.error ? [comment.error] : [] };
}

/**
 * invoke('loadDemoHistory'): "Load demo history" on the project page.
 * Creates simulated past tickets (skipping ones that exist) and moves resolved ones to done with a cause/action comment.
 */
export async function loadDemoHistory({ context }) {
  const project = context?.extension?.project;
  if (!project?.key) return fail(NO_PROJECT);
  return runLoadDemoHistory({
    projectKey: project.key,
    cloudId: context?.cloudId,
    projectId: project.id,
    accountId: context?.accountId,
  });
}
