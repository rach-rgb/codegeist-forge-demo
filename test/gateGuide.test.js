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
  duplicates: { source: 'twg', items: [{ key: 'NQ-12' }, { key: 'NQ-15' }] },
  history: {
    total: 7,
    items: [],
    resolvers: [
      { name: 'Kim', count: 4 },
      { name: 'Lee', count: 2 },
    ],
  },
  knownCauses: { causes: 1, cases: 5, items: [cause()] },
  teams: [{ id: 't1', name: 'Display Firmware Team' }],
  holdHints: ['Add a symptom.'],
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
      route: {
        decision: 'add',
        teamName: 'Display Firmware Team',
        assigneeName: 'Kim',
        duplicateKey: 'NQ-12',
        duplicateCount: 2,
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
    expect(flow.boxes[4]).toMatchObject({ big: 'Display Firmware Team', kind: 'result' });
    expect(flow.captions[0]).toContain('2 open tickets');
    expect(flow.captions[0]).toContain('via Teamwork Graph');
    expect(flow.captions.at(-1)).toContain('Add evidence');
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
  });

  it('escapes names in the SVG', () => {
    const flow = buildGateFlow(
      analysis,
      gate({ teams: [{ id: 't1', name: '<b>"Team" & co</b>' }] }),
    );
    const svg = buildGateFlowSvg(flow);
    expect(svg).toContain('&lt;b&gt;');
    expect(svg).not.toContain('<b>');
    expect(svg.startsWith('<svg')).toBe(true);
  });
});
