import { analyzeLog } from '../src/analysis';
import { parseLog, parseAttrs } from '../src/analysis/parser';
import { SAMPLES } from '../src/samples';
import HISTORY from '../src/demo/history.json';

const sample = (id) => SAMPLES.find((s) => s.id === id).text;
const statusOf = (analysis) => Object.fromEntries(analysis.stages.map((s) => [s.id, s.status]));
const hitIds = (analysis) => analysis.hits.map((h) => h.id);

describe('parseAttrs', () => {
  it('reads quoted and plain values', () => {
    expect(parseAttrs('a=1 Cable="HDMI 2.1 (x)" b=OK')).toEqual({
      a: '1',
      cable: 'HDMI 2.1 (x)',
      b: 'OK',
    });
  });
});

describe('parseLog', () => {
  it('splits header lines, events and unrecognized lines', () => {
    const { header, events, unknownLines } = parseLog(
      '# sink=M port=HDMI1\n\n09:00:00.5 SNK HPD state=HIGH\nhello\n09:00:01 SNK FOO x=1'
    );
    expect(header).toEqual({ sink: 'M', port: 'HDMI1' });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ line: 3, timeMs: 32400500, source: 'SNK', type: 'HPD' });
    expect(unknownLines).toEqual([4, 5]);
  });
});

describe('parseLog header', () => {
  it('stores source and sink firmware separately', () => {
    const { header } = parseLog(SAMPLES.find((s) => s.id === 'frl-fallback').text);
    expect(header).toMatchObject({ source: 'Laptop-Wren14', source_fw: '31.0.101', sink: 'Monitor-Kite27', sink_fw: '1.08', port: 'HDMI1' });
    expect(header.fw).toBeUndefined();
  });

  it('keeps fw as is in a header line without a role', () => {
    expect(parseLog('# fw=1.0').header).toEqual({ fw: '1.0' });
  });
});

describe('analyzeLog: built-in samples', () => {
  it('FRL failure then fallback → R4, link degraded', () => {
    const a = analyzeLog(sample('frl-fallback'));
    expect(a.verdict).toBe('issue');
    expect(hitIds(a)).toEqual(['R4']);
    expect(statusOf(a)).toEqual({ hpd: 'ok', edid: 'ok', link: 'degraded', hdcp: 'ok', video: 'ok' });
    expect(a.hits[0].evidence.map((e) => e.line)).toEqual([7, 8, 9, 10, 12]);
    expect(a.requestedMode).toBe('3840x2160@120');
  });

  it('FRL failure with no video → R3, link failed', () => {
    const a = analyzeLog(sample('frl-black'));
    expect(hitIds(a)).toEqual(['R3']);
    expect(a.hits[0].priority).toBe('Highest');
    expect(a.lastOk).toBe('edid');
    expect(a.firstFail).toBe('link');
  });

  it('EDID error → R2', () => {
    const a = analyzeLog(sample('edid-fail'));
    expect(hitIds(a)).toEqual(['R2']);
    expect(a.firstFail).toBe('edid');
    expect(a.hits[0].evidence).toHaveLength(3);
  });

  it('HPD storm → R1 (R6 does not match as well)', () => {
    const a = analyzeLog(sample('hpd-storm'));
    expect(hitIds(a)).toEqual(['R1']);
    expect(a.firstFail).toBe('hpd');
    expect(a.hits[0].evidence.length).toBeGreaterThanOrEqual(6);
  });

  it('normal resume → no rule, normal', () => {
    const a = analyzeLog(sample('normal'));
    expect(a.verdict).toBe('normal');
    expect(a.hits).toEqual([]);
    expect(a.lastOk).toBe('video');
    expect(a.firstFail).toBeNull();
  });
});

describe('analyzeLog: other rules and verdicts', () => {
  it('HDCP failure → R5', () => {
    const a = analyzeLog(
      [
        '10:00:00.000 SNK HPD state=HIGH',
        '10:00:00.200 SNK EDID_READ result=OK',
        '10:00:00.900 SNK HDCP_AUTH version=2.2 result=FAIL reason=RI_MISMATCH',
        '10:00:01.200 SNK VIDEO state=OFF',
      ].join('\n')
    );
    expect(hitIds(a)).toEqual(['R5']);
    expect(statusOf(a)).toMatchObject({ link: 'ok', hdcp: 'fail', video: 'missing' });
  });

  it('no EDID after HPD → R6', () => {
    const a = analyzeLog('10:00:00.000 SNK HPD state=HIGH\n10:00:05.000 SNK ERROR code=NO_SIGNAL');
    expect(hitIds(a)).toEqual(['R6']);
  });

  it('orders multiple matched rules by priority', () => {
    const a = analyzeLog(
      [
        '10:00:00.000 SNK HPD state=HIGH',
        '10:00:00.200 SNK EDID_READ result=OK',
        '10:00:00.500 SNK FRL_TRAIN rate=12G result=FAIL',
        '10:00:00.900 SNK HDCP_AUTH result=FAIL',
      ].join('\n')
    );
    expect(hitIds(a)).toEqual(['R3', 'R5']);
  });

  it('unknown when there is no rule and no VIDEO ON', () => {
    expect(analyzeLog('10:00:00.000 SNK HPD state=HIGH\n10:00:00.100 SNK EDID_READ result=OK').verdict).toBe(
      'unknown'
    );
  });

  it('empty when there are no events', () => {
    const a = analyzeLog('just some text');
    expect(a.verdict).toBe('empty');
    expect(a.unknownLines).toEqual([1]);
  });
});

/** The shared data contract in the plan: sample logs, demo history, EDID parser and log generator all follow it. */
describe('data contract: samples and demo history', () => {
  const sampleEvents = SAMPLES.flatMap((s) => parseLog(s.text).events);
  const historyText = JSON.stringify(HISTORY.items);
  // HDMI 2.1 FRL rates: per-lane rate x lane count
  const VALID_FRL = ['3G/3', '6G/3', '6G/4', '8G/4', '10G/4', '12G/4'];
  const VALID_MAX_FRL = ['3G', '6G', '8G', '10G', '12G'];

  it('writes FRL rates per lane with a lane count', () => {
    const trains = sampleEvents.filter((e) => e.type === 'FRL_TRAIN');
    expect(trains.length).toBeGreaterThan(0);
    trains.forEach((e) => expect(VALID_FRL).toContain(`${e.attrs.rate}/${e.attrs.lanes}`));
    sampleEvents.filter((e) => e.attrs.max_frl).forEach((e) => expect(VALID_MAX_FRL).toContain(e.attrs.max_frl));
    // No aggregate rates such as 24G, 40G or 48G in the demo history either
    expect(historyText).not.toMatch(/\b(1[3-9]|[2-9]\d)G\b/);
  });

  it('uses CHECKSUM_FAIL for EDID and lets the source decide the TMDS fallback', () => {
    expect(SAMPLES.map((s) => s.text).join('\n')).not.toMatch('CRC');
    sampleEvents.filter((e) => e.type === 'TMDS_FALLBACK').forEach((e) => expect(e.source).toBe('SRC'));
  });

  it('uses only fictional device names', () => {
    const all = `${SAMPLES.map((s) => s.text).join('\n')}\n${historyText}`;
    ['M27Q', 'RTX', 'N100', 'OLED65', 'X14', 'G5', 'B24', 'P32', '566.14'].forEach((name) => expect(all).not.toContain(name));
  });
});
