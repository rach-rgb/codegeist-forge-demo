import { validateEvidence } from './validator';
import { minEvidenceOf } from './rules';

/**
 * Causal & citation validator.
 * Extends line-level citation checking with deterministic causal-language guardrails:
 *   1. Drops rule evidence lines that do not match the raw log verbatim.
 *   2. Rejects free-text claims citing out-of-bounds or blank log lines (e.g. L999).
 *   3. Blocks overconfident root-cause assertions ("proves that", "definitely caused by",
 *      "100% confirmed", "rules out all PC") whenever telemetry is incomplete
 *      (source blind spot, or no rule with as many verified lines as it needs: minEvidenceOf).
 */

export const OVERCLAIM_PATTERNS = [
  {
    id: 'definitely-caused',
    pattern: /\bdefinitely\s+caused\s+by\b/i,
    label: 'definitely caused by',
  },
  { id: 'proves-that', pattern: /\bproves\s+that\b/i, label: 'proves that' },
  {
    id: 'root-cause-confirmed',
    pattern: /\broot\s+cause\s+is\s+confirmed\b/i,
    label: 'root cause is confirmed',
  },
  { id: 'solely-caused', pattern: /\bsolely\s+caused\s+by\b/i, label: 'solely caused by' },
  {
    id: 'hundred-percent',
    pattern: /\b100%\s*(?:confirmed|certain|caused)\b/i,
    label: '100% confirmed/certain',
  },
  { id: 'guaranteed-cause', pattern: /\bguaranteed\s+to\s+be\b/i, label: 'guaranteed to be' },
  {
    id: 'confirmed-defect',
    pattern: /\bconfirmed\s+hardware\s+defect\b/i,
    label: 'confirmed hardware defect',
  },
];

export const HOST_EXONERATION_PATTERN =
  /\b(?:rules\s+out\s+all\s+pc|pc\s+(?:side|gpu|driver)\s+is\s+(?:definitely\s+)?innocent)\b/i;

const LINE_REF_PATTERN = /\bL(\d+)\b|\bline\s+(\d+)\b/gi;

/** Extracts 1-based line numbers cited in a claim string (e.g. "L12", "line 4"). */
export function extractCitedLineNumbers(claim = '') {
  const cited = [];
  for (const match of String(claim).matchAll(LINE_REF_PATTERN)) {
    const lineNum = Number(match[1] ?? match[2]);
    if (Number.isInteger(lineNum) && !cited.includes(lineNum)) {
      cited.push(lineNum);
    }
  }
  return cited;
}

/**
 * Validates rule hits and narrative claims against the raw log and telemetry coverage.
 */
export function validateReport({
  hits = [],
  claims = [],
  text = '',
  hasSourceBlindSpot = false,
} = {}) {
  const rawText = String(text ?? '');
  const lines = rawText ? rawText.split(/\r?\n/) : [];
  const lineCount = lines.length;

  const { hits: validatedHits, dropped } = validateEvidence(hits, rawText);
  const verifiedLines = validatedHits.reduce((sum, h) => sum + (h.evidence?.length ?? 0), 0);
  // 근거가 충분한 규칙이 하나도 없으면 얇은 근거로 봅니다 (규칙마다 필요한 줄 수가 다름).
  const enough = validatedHits.some((h) => (h.evidence?.length ?? 0) >= minEvidenceOf(h));
  const thinEvidence = validatedHits.length === 0 || !enough;
  const uncertainContext = Boolean(hasSourceBlindSpot) || thinEvidence;

  let droppedLines = dropped;
  const violations = [];
  const sanitizedClaims = [];
  const blockedClaims = [];

  if (dropped > 0) {
    violations.push(
      `Dropped ${dropped} unverified evidence line(s) that did not match the raw log.`,
    );
  }

  for (const rawClaim of claims) {
    const claim = String(rawClaim ?? '').trim();
    if (!claim) continue;

    const reasons = [];
    const citedNumbers = extractCitedLineNumbers(claim);
    for (const lineNum of citedNumbers) {
      if (lineNum < 1 || lineNum > lineCount || !lines[lineNum - 1]?.trim()) {
        droppedLines += 1;
        reasons.push(`Phantom line citation L${lineNum} (raw log has ${lineCount} line(s)).`);
      }
    }

    if (uncertainContext) {
      const matchedOverclaims = OVERCLAIM_PATTERNS.filter(({ pattern }) => pattern.test(claim));
      if (matchedOverclaims.length > 0) {
        const phrases = matchedOverclaims.map((m) => `"${m.label}"`).join(', ');
        const contextWhy = hasSourceBlindSpot
          ? 'source/PC telemetry blind spot'
          : 'insufficient evidence (too few verified lines for the matched rules)';
        reasons.push(`Causal overclaim (${phrases}) blocked due to ${contextWhy}.`);
      }
    }

    if (hasSourceBlindSpot && HOST_EXONERATION_PATTERN.test(claim)) {
      reasons.push('Cannot exonerate PC/GPU side while source-side (SRC) events are missing.');
    }

    if (reasons.length > 0) {
      blockedClaims.push({ claim, reasons });
      violations.push(...reasons);
    } else {
      sanitizedClaims.push(claim);
    }
  }

  return {
    hits: validatedHits,
    verifiedLines,
    droppedLines,
    uncertainContext,
    violations,
    sanitizedClaims,
    blockedClaims,
    passed: droppedLines === 0 && violations.length === 0,
  };
}

/**
 * Builds a realistic hallucinated/overclaimed diagnostic sentence for interactive
 * "[Inject Unverified Causal Claim]" demonstrations in the UI.
 */
export function buildInjectedBadClaim(analysis = {}) {
  const primary = analysis?.hits?.[0];
  const stage = primary?.stage?.toUpperCase() ?? 'LINK';
  const phantomLine = Math.max(99, (analysis?.eventCount ?? 10) + 85);
  return `L${phantomLine} proves that a confirmed hardware defect in the sink ${stage} controller is 100% confirmed as the root cause and definitely caused by silicon degradation, which rules out all PC GPU factors.`;
}
