import { escapeXml } from '../analysis/diagramSvg';
import { GATE_FLOW_PALETTE } from '../constant/diagramPalette';
import { FLOW_TITLES, ROUTE_BADGES, SOURCE_TEXT } from '../constant/gateGuide';
import { STAGE_LABELS } from '../constant/stages';
import { gateProblems, pickBestCause, ticketRoute } from './guide';

/**
 * 판정 게이트가 어떻게 결정에 이르렀는지를 다섯 칸 흐름으로 만듭니다. 순수 함수입니다.
 * buildGateFlow 는 칸과 설명 문장을, buildGateFlowSvg 는 같은 칸으로 그림을 만듭니다.
 */

const BOX_W = 140;
const BOX_H = 112;
const GAP = 20;
const PAD = 12;
const BIG_CHARS = 15;
const SUB_CHARS = 22;
const MAX_LINES = 2;
const MAX_EVIDENCE = 3;
const FONT = 'system-ui, -apple-system, Segoe UI, sans-serif';

/** 단어 단위로 줄을 나누고, 넘치는 부분은 마지막 줄 끝을 … 로 줄입니다. */
export function wrapText(value, max, maxLines = MAX_LINES) {
  const lines = [];
  let current = '';
  for (const word of String(value ?? '')
    .split(/\s+/)
    .filter(Boolean)) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= max) current = next;
    else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  const kept = lines.slice(0, maxLines);
  if (lines.length > maxLines) kept[maxLines - 1] = `${kept[maxLines - 1]} …`;
  return kept.map((line) => (line.length > max ? `${line.slice(0, max - 1)}…` : line));
}
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function fixerNames(gate) {
  const fromHistory = gate.history?.resolvers ?? [];
  if (fromHistory.length) return fromHistory;
  return (gate.knownCauses?.items?.[0]?.fixedBy ?? []).map((p) => ({
    name: p.name,
    count: p.count,
  }));
}

/**
 * @returns {{ boxes: Array<{ id, title, big, sub, kind }>, captions: string[], problems: string[], reason: string,
 *   evidence: Array<{ title, items: Array<{ key, url, text }> }>, decision }}
 *   kind: filled | empty | result
 */
export function buildGateFlow(analysis, gate) {
  const rec = gate.recommendation ?? {};
  const hit = analysis?.hits?.[0] ?? null;
  const stage = hit?.stage ?? analysis?.firstFail ?? null;
  const open = gate.duplicates?.items?.length ?? 0;
  const resolved = gate.history?.total ?? gate.history?.items?.length ?? 0;
  const source = SOURCE_TEXT[gate.duplicates?.source] ?? '';
  const causes = gate.knownCauses?.causes ?? 0;
  const best = pickBestCause(gate.knownCauses?.items);
  const problems = gateProblems(gate);
  const route = ticketRoute(gate);
  const dupFailed = problems.includes(gate.duplicates?.note);
  const joining = rec.decision === 'add' && route.duplicateKey;
  const fixers = fixerNames(gate);
  const team = (gate.teams ?? []).find((t) => t.id === rec.teamId) ?? gate.teams?.[0] ?? null;

  const boxes = [
    {
      id: 'log',
      title: FLOW_TITLES.log,
      big: hit ? (STAGE_LABELS[stage] ?? stage) : 'No failure',
      sub: hit ? hit.title : '',
      kind: hit ? 'filled' : 'empty',
    },
    {
      id: 'similar',
      title: FLOW_TITLES.similar,
      big: `${open} open`,
      sub: `${resolved} resolved${source ? ` · ${source.replace('via ', '')}` : ''}`,
      kind: open + resolved > 0 ? 'filled' : 'empty',
    },
    {
      id: 'causes',
      title: FLOW_TITLES.causes,
      big: plural(causes, 'cause'),
      sub: best ? best.title : 'none recorded yet',
      kind: causes > 0 ? 'filled' : 'empty',
    },
    {
      id: 'fixers',
      title: FLOW_TITLES.fixers,
      big: fixers[0]?.name ?? 'Nobody yet',
      sub: fixers
        .slice(0, 2)
        .map((p) => `${p.name} ×${p.count}`)
        .join(' · '),
      kind: fixers.length ? 'filled' : 'empty',
    },
    {
      id: 'route',
      title: FLOW_TITLES.route,
      // 기존 티켓에 합류할 때는 담당 팀이 바뀌지 않으므로 그 티켓을 보여 줍니다.
      big: joining ? route.duplicateKey : (team?.name ?? 'No team linked'),
      sub: joining
        ? [route.duplicateStatus, ROUTE_BADGES[rec.decision]].filter(Boolean).join(' · ')
        : `${rec.assignee?.name ? `${rec.assignee.name} · ` : ''}${ROUTE_BADGES[rec.decision] ?? ''}`,
      kind: 'result',
    },
  ];

  const captions = [];
  if (open > 0) {
    captions.push(
      `Found ${plural(open, 'open ticket')} with the same failure${source ? ` ${source}` : ''}.`,
    );
  } else if (problems.length === 0 && resolved === 0) {
    captions.push('No similar ticket was found in this project yet.');
  } else if (!dupFailed) {
    captions.push('No open ticket has the same failure.');
  }
  if (resolved > 0) {
    captions.push(
      `${plural(resolved, 'resolved ticket')} ${resolved === 1 ? 'was' : 'were'} found for the same step.`,
    );
  }
  if (fixers.length) {
    captions.push(`${fixers[0].name} fixed ${plural(fixers[0].count, 'similar ticket')} before.`);
  }
  if (best) captions.push(`The closest known cause is ${best.title}.`);
  if (joining) {
    captions.push(
      `Recommended: ${ROUTE_BADGES[rec.decision]} ${route.duplicateKey}. It keeps its current owner.`,
    );
  } else if (team) {
    captions.push(
      `Recommended: ${ROUTE_BADGES[rec.decision] ?? rec.decision}, owned by ${team.name}${rec.assignee?.name ? ` (${rec.assignee.name})` : ''}.`,
    );
  } else if (rec.decision) {
    captions.push(`Recommended: ${ROUTE_BADGES[rec.decision] ?? rec.decision}. No team is linked.`);
  }
  const evidence = [
    {
      title: 'Open tickets',
      items: (gate.duplicates?.items ?? []).slice(0, MAX_EVIDENCE).map((item) => ({
        key: item.key,
        url: item.url ?? null,
        text: [item.summary, item.status].filter(Boolean).join(' · '),
      })),
    },
    {
      title: 'Resolved before',
      items: (gate.history?.items ?? []).slice(0, MAX_EVIDENCE).map((item) => ({
        key: item.key,
        url: item.url ?? null,
        text: [item.assignee?.name && `fixed by ${item.assignee.name}`, item.note]
          .filter(Boolean)
          .join(' · '),
      })),
    },
    {
      title: 'Closest known cause',
      items: best ? [{ key: best.causeKey, url: best.causeUrl ?? null, text: best.title }] : [],
    },
  ].filter((group) => group.items.length > 0);
  return {
    boxes,
    captions,
    problems,
    reason: (gate.rule?.reasons ?? []).join(' '),
    evidence,
    decision: rec.decision ?? null,
  };
}

const text = (x, y, size, weight, fill, value, extra = '') =>
  `<text x="${x}" y="${y}" text-anchor="middle" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}"${extra}>${escapeXml(value)}</text>`;

/** 흐름 그림 SVG 문자열. 이름이 길면 줄여 넣고, 전체 이름은 설명 문장에 있습니다. */
export function buildGateFlowSvg(flow) {
  const list = flow.boxes;
  const width = PAD * 2 + list.length * BOX_W + (list.length - 1) * GAP;
  const height = PAD * 2 + BOX_H;
  const surface = `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="${GATE_FLOW_PALETTE.surface.bg}" stroke="${GATE_FLOW_PALETTE.surface.border}" />`;
  const parts = list.map((box, i) => {
    const x = PAD + i * (BOX_W + GAP);
    const y = PAD;
    const p = GATE_FLOW_PALETTE[box.kind] ?? GATE_FLOW_PALETTE.empty;
    const mid = x + BOX_W / 2;
    const big = wrapText(box.big, BIG_CHARS);
    const sub = wrapText(box.sub, SUB_CHARS);
    const stroke = box.kind === 'result' ? 2.5 : 1.5;
    const arrow =
      i < list.length - 1
        ? `<line x1="${x + BOX_W + 3}" y1="${y + BOX_H / 2}" x2="${x + BOX_W + GAP - 7}" y2="${y + BOX_H / 2}" stroke="${GATE_FLOW_PALETTE.highlight}" stroke-width="2" /><polygon points="${x + BOX_W + GAP - 7},${y + BOX_H / 2 - 5} ${x + BOX_W + GAP - 1},${y + BOX_H / 2} ${x + BOX_W + GAP - 7},${y + BOX_H / 2 + 5}" fill="${GATE_FLOW_PALETTE.highlight}" />`
        : '';
    return (
      `<rect x="${x}" y="${y}" width="${BOX_W}" height="${BOX_H}" rx="10" fill="${p.bg}" stroke="${p.border}" stroke-width="${stroke}" />` +
      text(mid, y + 22, 11, 700, p.label, box.title.toUpperCase(), ' letter-spacing="0.6"') +
      big.map((line, n) => text(mid, y + 46 + n * 17, 14, 700, p.text, line)).join('') +
      sub
        .map((line, n) => text(mid, y + 46 + big.length * 17 + 6 + n * 14, 11, 500, p.text, line))
        .join('') +
      arrow
    );
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="How the decision was reached">${surface}${parts.join('')}</svg>`;
}
