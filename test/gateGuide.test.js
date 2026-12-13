import { analyzeAndValidate } from '../src/core/analysis';
import { GUIDE_KIND } from '../src/core/constant/gateGuide';
import { buildGateFlow, buildGateFlowSvg } from '../src/core/gate/gateFlow';
import { buildGateGuide } from '../src/core/gate/guide';
import { sampleById } from '../src/data/samples';

const analysis = analyzeAndValidate(sampleById('frl-fallback').text);
const normal = analyzeAndValidate(sampleById('normal').text);

const cause = (over = {}) => ({
  title: 'Sink firmware below 1.09',
  countermeasure: 'Update the sink firmware to 1.09',
  verified: 4,
  cases: 5,
  sameFirmware: true,
  fixedBy: [{ name: 'Kim', count: 4 }],
  ...over,
});
const gate = (over = {}) => ({
  recommendation: {
    decision: 'add',
    teamId: 't1',
    duplicateKey: 'NQ-12',
    assignee: { name: 'Kim' },
  },
  duplicates: {
    source: 'twg',
    items: [
      { key: 'NQ-12', url: 'https://x/NQ-12', summary: 'Link fail', status: 'In Progress' },
      { key: 'NQ-15' },
    ],
  },
  history: {
    total: 7,
    items: [
      { key: 'NQ-3', url: 'https://x/NQ-3', assignee: { name: 'Kim' }, note: 'Updated firmware' },
    ],
    resolvers: [
      { name: 'Kim', count: 4 },
      { name: 'Lee', count: 2 },
    ],
  },
  knownCauses: {
    causes: 1,
    cases: 5,
    items: [
      cause({
        causeKey: 'NQ-30',
        causeUrl: 'https://x/NQ-30',
        caseLinks: [{ key: 'NQ-3', url: 'https://x/NQ-3' }],
      }),
    ],
  },
  teams: [{ id: 't1', name: 'Display Firmware Team' }],
  holdHints: ['Add a symptom.'],
  rule: { reasons: ['An open ticket exists.'] },
  ...over,
});

describe('buildGateGuide', () => {
  it('shows a verified fix first, with who fixed it and the route', () => {
    const guide = buildGateGuide(analysis, gate());
    expect(guide).toMatchObject({
      kind: GUIDE_KIND.PROVEN,
      fix: 'Update the sink firmware to 1.09',
      fixedCount: 4,
      sameFirmware: true,
      fixedBy: 'Kim',
      fixTickets: [{ key: 'NQ-3', url: 'https://x/NQ-3' }],
      route: {
        decision: 'add',
        teamName: 'Display Firmware Team',
        assigneeName: 'Kim',
        duplicateKey: 'NQ-12',
        duplicateUrl: 'https://x/NQ-12',
        duplicateStatus: 'In Progress',
        otherOpenCount: 1,
      },
    });
  });

  it('marks a recorded but unverified fix as such', () => {
    const guide = buildGateGuide(
      analysis,
      gate({ knownCauses: { causes: 1, cases: 2, items: [cause({ verified: 0, cases: 2 })] } }),
    );
    expect(guide).toMatchObject({ kind: GUIDE_KIND.FIXED, fixedCount: 2 });
  });

  it('falls back to quick checks from the rule when no cause is known', () => {
    const guide = buildGateGuide(analysis, gate({ knownCauses: { items: [], causes: 0 } }));
    expect(guide.kind).toBe(GUIDE_KIND.CHECKS);
    expect(guide.checks.length).toBeGreaterThan(0);
    expect(guide.checks.length).toBeLessThanOrEqual(3);
  });

  it('asks for more information on hold and shows nothing to do for a normal log', () => {
    const hold = buildGateGuide(analysis, gate({ recommendation: { decision: 'hold' } }));
    expect(hold).toMatchObject({ kind: GUIDE_KIND.NEED_INFO, hints: ['Add a symptom.'] });
    const ok = buildGateGuide(normal, gate({ recommendation: { decision: 'normal' } }));
    expect(ok).toMatchObject({ kind: GUIDE_KIND.NORMAL, checks: [] });
  });

  it('routes to no team when none is linked', () => {
    const guide = buildGateGuide(
      analysis,
      gate({ teams: [], recommendation: { decision: 'new' } }),
    );
    expect(guide.route).toMatchObject({ teamName: null, assigneeName: null, duplicateKey: null });
  });
});

describe('buildGateFlow', () => {
  it('builds five boxes and plain captions from the gate', () => {
    const flow = buildGateFlow(analysis, gate());
    expect(flow.boxes.map((b) => b.id)).toEqual(['log', 'similar', 'causes', 'fixers', 'route']);
    expect(flow.boxes[1]).toMatchObject({ big: '2 open', kind: 'filled' });
    expect(flow.boxes[3]).toMatchObject({ big: 'Kim', sub: 'Kim ×4 · Lee ×2' });
    expect(flow.boxes[4]).toMatchObject({
      big: 'NQ-12',
      sub: 'In Progress · Join ticket',
      kind: 'result',
    });
    expect(flow.captions[0]).toContain('2 open tickets');
    expect(flow.captions[0]).toContain('via Teamwork Graph');
    expect(flow.captions).toContain('7 resolved tickets were found for the same step.');
    expect(flow.captions).toContain('Kim fixed 4 similar tickets before.');
    expect(flow.captions).toContain('The closest known cause is Sink firmware below 1.09.');
    expect(flow.captions.at(-1)).toBe(
      'Recommended: Join ticket NQ-12. It keeps its current owner.',
    );
    expect(flow.reason).toBe('An open ticket exists.');
    expect(flow.evidence.map((g) => g.title)).toEqual([
      'Open tickets',
      'Resolved before',
      'Closest known cause',
    ]);
    expect(flow.evidence[0].items[0]).toEqual({
      key: 'NQ-12',
      url: 'https://x/NQ-12',
      text: 'Link fail · In Progress',
    });
    expect(flow.evidence[1].items[0].text).toBe('fixed by Kim · Updated firmware');
  });

  it('greys out boxes for an empty project', () => {
    const flow = buildGateFlow(
      analysis,
      gate({
        duplicates: { source: 'jql', items: [] },
        history: { items: [], resolvers: [] },
        knownCauses: { items: [], causes: 0 },
        teams: [],
        recommendation: { decision: 'new' },
      }),
    );
    expect(flow.boxes.slice(1, 4).every((b) => b.kind === 'empty')).toBe(true);
    expect(flow.boxes[4].big).toBe('No team linked');
    expect(flow.captions[0]).toContain('No similar ticket');
    expect(flow.evidence).toEqual([]);
  });

  it('escapes names in the SVG', () => {
    const flow = buildGateFlow(
      analysis,
      gate({
        recommendation: { decision: 'new', teamId: 't1' },
        teams: [{ id: 't1', name: '<b>"Team" & co</b>' }],
      }),
    );
    const svg = buildGateFlowSvg(flow);
    expect(svg).toContain('&lt;b&gt;');
    expect(svg).not.toContain('<b>');
    expect(svg.startsWith('<svg')).toBe(true);
  });
});

describe('failed searches and cause choice', () => {
  const failed = gate({
    duplicates: {
      source: null,
      items: [],
      note: 'Could not check this project for open duplicates.',
    },
    history: { items: [], resolvers: [], note: 'Could not load the resolution history.' },
    knownCauses: { items: [], causes: 0, cases: 0, note: 'Could not load the known causes.' },
  });

  it('reports failed searches in both tabs instead of showing them as nothing found', () => {
    const guide = buildGateGuide(analysis, failed);
    const flow = buildGateFlow(analysis, failed);
    expect(guide.problems).toHaveLength(3);
    expect(flow.problems).toEqual(guide.problems);
    expect(flow.captions.join(' ')).not.toContain('No similar ticket');
  });

  it('does not report an empty but successful search', () => {
    const none = gate({
      duplicates: { source: 'jql', items: [], note: 'Checked open issues' },
      history: { items: [], resolvers: [], note: null },
      knownCauses: { items: [], causes: 0, note: null },
    });
    expect(buildGateGuide(analysis, none).problems).toEqual([]);
  });

  it('counts the other open tickets without the one being joined', () => {
    expect(buildGateGuide(analysis, gate()).route.otherOpenCount).toBe(1);
    const single = gate({ duplicates: { source: 'twg', items: [{ key: 'NQ-12' }] } });
    expect(buildGateGuide(analysis, single).route.otherOpenCount).toBe(0);
  });

  it('prefers a verified cause on the same firmware over the first one', () => {
    const items = [
      cause({ causeKey: 'A', title: 'First', verified: 0, sameFirmware: false }),
      cause({ causeKey: 'B', title: 'Verified', verified: 2, sameFirmware: false }),
      cause({ causeKey: 'C', title: 'Same firmware', verified: 1, sameFirmware: true }),
    ];
    const guide = buildGateGuide(analysis, gate({ knownCauses: { causes: 3, cases: 3, items } }));
    expect(guide).toMatchObject({ kind: GUIDE_KIND.PROVEN, sameFirmware: true, fixedCount: 1 });
    expect(buildGateFlow(analysis, gate({ knownCauses: { causes: 3, items } })).captions).toContain(
      'The closest known cause is Same firmware.',
    );
  });
});
