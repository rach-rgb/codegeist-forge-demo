import { analyzeAndValidate, analyzeLog } from '../src/core/analysis';
import { parseEdidHex, synthesizeEdidHex } from '../src/core/analysis/edid';
import { deriveEnrichedAnalysis } from '../src/core/analysis/enriched';
import { MAX_EDID_HEX_CHARS } from '../src/core/constant/limits';
import { parseLog, parseAttrs } from '../src/core/analysis/parser';
import { sampleById, SAMPLES } from '../src/data/samples';
import HISTORY from '../src/demo/history.json';

const sample = (id) => sampleById(id).text;
const statusOf = (analysis) => Object.fromEntries(analysis.stages.map((s) => [s.id, s.status]));
const hitIds = (analysis) => analysis.hits.map((h) => h.id);

describe('parseAttrs', () => {
  it('따옴표 값과 일반 값을 읽는다', () => {
    expect(parseAttrs('a=1 Cable="HDMI 2.1 (x)" b=OK')).toEqual({
      a: '1',
      cable: 'HDMI 2.1 (x)',
      b: 'OK',
    });
  });
});

describe('parseLog', () => {
  it('머리줄, 이벤트, 인식 못 한 줄을 나눈다', () => {
    const { header, events, unknownLines } = parseLog(
      '# sink=M port=HDMI1\n\n09:00:00.5 SNK HPD state=HIGH\nhello\n09:00:01 SNK FOO x=1',
    );
    expect(header).toEqual({ sink: 'M', port: 'HDMI1' });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ line: 3, timeMs: 32400500, source: 'SNK', type: 'HPD' });
    expect(unknownLines).toEqual([4, 5]);
  });

  it('자정을 넘긴 시각은 하루를 더해 시간이 계속 늘게 한다', () => {
    const { events } = parseLog(
      [
        '23:59:59.900 SNK HPD state=HIGH',
        '00:00:00.300 SNK EDID_READ result=OK',
        '00:00:00.200 SNK VIDEO state=ON',
      ].join('\n'),
    );
    expect(events[1].timeMs - events[0].timeMs).toBe(400);
    // 반나절보다 작게 거꾸로 가는 시각(줄 순서가 조금 섞인 로그)은 그대로 둔다
    expect(events[2].timeMs - events[1].timeMs).toBe(-100);
  });

  it('자정을 넘겨도 HPD 뒤 EDID 읽기를 놓치지 않는다', () => {
    const analysis = analyzeLog(
      ['23:59:59.900 SNK HPD state=HIGH', '00:00:00.300 SNK EDID_READ result=OK'].join('\n'),
    );
    expect(analysis.hits.map((h) => h.id)).not.toContain('R6');
  });
});

describe('analyzeLog: 머리줄 EDID', () => {
  const edidHex = synthesizeEdidHex({ manufacturer: 'ZZF', modelName: 'Forge-27' });
  const log = `# sink=M edid=${edidHex}\n09:00:00.000 SNK HPD state=HIGH`;

  it('로그에 EDID 덤프가 없으면 "# edid=" 머리줄을 해석한다', () => {
    expect(analyzeLog(log).edid).toMatchObject({ manufacturer: 'ZZF' });
  });

  it('EDID hex 는 기기 정보(header)에 넣지 않는다', () => {
    expect(analyzeLog(log).header).toEqual({ sink: 'M' });
  });

  it('사용자가 붙인 머리줄이 로그 안의 EDID 덤프보다 먼저다', () => {
    const own = synthesizeEdidHex({ manufacturer: 'ZZO' });
    const analysis = analyzeLog(`${log}\n09:00:00.200 SNK EDID_READ result=OK edid=${own}`);
    expect(analysis.edid).toMatchObject({ manufacturer: 'ZZF' });
  });

  it('내장 샘플 위에 붙인 머리줄도 샘플의 EDID 대신 쓴다', () => {
    const analysis = analyzeLog(`# edid=${edidHex}\n${sample('frl-fallback')}`);
    expect(analysis.edid).toMatchObject({ manufacturer: 'ZZF', modelName: 'Forge-27' });
  });

  it('해석할 수 없는 머리줄이면 로그 안의 EDID 덤프를 쓴다', () => {
    const own = synthesizeEdidHex({ manufacturer: 'ZZO' });
    const analysis = analyzeLog(`# edid=zz\n09:00:00.200 SNK EDID_READ result=OK edid=${own}`);
    expect(analysis.edid).toMatchObject({ manufacturer: 'ZZO' });
  });

  it('이벤트 없이 머리줄만 있어도 EDID 를 해석한다', () => {
    const analysis = analyzeLog(`# edid=${edidHex}`);
    expect(analysis.verdict).toBe('empty');
    expect(analysis.eventCount).toBe(0);
    expect(analysis.edid).toMatchObject({ manufacturer: 'ZZF' });
  });

  it('EDID 만 넣어도 화면용 진단(모드 점검)이 만들어진다', () => {
    const text = `# edid=${edidHex}`;
    const enriched = deriveEnrichedAnalysis(analyzeAndValidate(text), text);
    expect(enriched.edid).toMatchObject({ manufacturer: 'ZZF' });
    expect(enriched.bandwidth).toBeTruthy();
  });

  it('한도를 넘는 EDID hex 는 해석하지 않는다', () => {
    expect(parseEdidHex('0'.repeat(MAX_EDID_HEX_CHARS + 2))).toBeNull();
  });
});

describe('parseLog 머리줄', () => {
  it('소스·싱크 펌웨어를 따로 저장한다', () => {
    const { header } = parseLog(sampleById('frl-fallback').text);
    expect(header).toMatchObject({
      source: 'Laptop-Wren14',
      source_fw: '31.0.101',
      sink: 'Monitor-Kite27',
      sink_fw: '1.08',
      port: 'HDMI1',
    });
    expect(header.fw).toBeUndefined();
  });

  it('역할 없는 머리줄의 fw 는 그대로 둔다', () => {
    expect(parseLog('# fw=1.0').header).toEqual({ fw: '1.0' });
  });
});

describe('analyzeLog: 내장 샘플', () => {
  it('FRL 실패 후 폴백 → R4, 링크 품질 저하', () => {
    const a = analyzeLog(sample('frl-fallback'));
    expect(a.verdict).toBe('issue');
    expect(hitIds(a)).toEqual(['R4']);
    expect(statusOf(a)).toEqual({
      hpd: 'ok',
      edid: 'ok',
      link: 'degraded',
      hdcp: 'ok',
      video: 'ok',
    });
    expect(a.hits[0].evidence.map((e) => e.line)).toEqual([7, 8, 9, 10, 12]);
    expect(a.requestedMode).toBe('3840x2160@120');
  });

  it('FRL 실패 후 화면 없음 → R3, 링크 실패', () => {
    const a = analyzeLog(sample('frl-black'));
    expect(hitIds(a)).toEqual(['R3']);
    expect(a.hits[0].priority).toBe('Highest');
    expect(a.lastOk).toBe('edid');
    expect(a.firstFail).toBe('link');
  });

  it('EDID 오류 → R2', () => {
    const a = analyzeLog(sample('edid-fail'));
    expect(hitIds(a)).toEqual(['R2']);
    expect(a.firstFail).toBe('edid');
    expect(a.hits[0].evidence).toHaveLength(3);
  });

  it('HPD 스톰 → R1 (R6 은 같이 걸리지 않음)', () => {
    const a = analyzeLog(sample('hpd-storm'));
    expect(hitIds(a)).toEqual(['R1']);
    expect(a.firstFail).toBe('hpd');
    expect(a.hits[0].evidence.length).toBeGreaterThanOrEqual(6);
  });

  it('정상 복귀 → 규칙 없음, normal', () => {
    const a = analyzeLog(sample('normal'));
    expect(a.verdict).toBe('normal');
    expect(a.hits).toEqual([]);
    expect(a.lastOk).toBe('video');
    expect(a.firstFail).toBeNull();
  });
});

describe('analyzeLog: 그 밖의 규칙과 판정', () => {
  it('HDCP 실패 → R5', () => {
    const a = analyzeLog(
      [
        '10:00:00.000 SNK HPD state=HIGH',
        '10:00:00.200 SNK EDID_READ result=OK',
        '10:00:00.900 SNK HDCP_AUTH version=2.2 result=FAIL reason=RI_MISMATCH',
        '10:00:01.200 SNK VIDEO state=OFF',
      ].join('\n'),
    );
    expect(hitIds(a)).toEqual(['R5']);
    expect(statusOf(a)).toMatchObject({ link: 'ok', hdcp: 'fail', video: 'missing' });
  });

  it('HPD 뒤 EDID 없음 → R6', () => {
    const a = analyzeLog('10:00:00.000 SNK HPD state=HIGH\n10:00:05.000 SNK ERROR code=NO_SIGNAL');
    expect(hitIds(a)).toEqual(['R6']);
  });

  it('여러 규칙이 걸리면 우선순위 높은 순서', () => {
    const a = analyzeLog(
      [
        '10:00:00.000 SNK HPD state=HIGH',
        '10:00:00.200 SNK EDID_READ result=OK',
        '10:00:00.500 SNK FRL_TRAIN rate=12G result=FAIL',
        '10:00:00.900 SNK HDCP_AUTH result=FAIL',
      ].join('\n'),
    );
    expect(hitIds(a)).toEqual(['R3', 'R5']);
  });

  it('규칙도 VIDEO ON 도 없으면 unknown', () => {
    expect(
      analyzeLog('10:00:00.000 SNK HPD state=HIGH\n10:00:00.100 SNK EDID_READ result=OK').verdict,
    ).toBe('unknown');
  });

  it('이벤트가 없으면 empty', () => {
    const a = analyzeLog('그냥 텍스트');
    expect(a.verdict).toBe('empty');
    expect(a.unknownLines).toEqual([1]);
  });
});

/** 공유 데이터 규칙: 샘플 로그와 데모 이력이 따릅니다. */
describe('데이터 규칙: 샘플과 데모 이력', () => {
  const sampleEvents = SAMPLES.flatMap((s) => parseLog(s.text).events);
  const historyText = JSON.stringify(HISTORY.items);
  // HDMI 2.1 FRL 레이트: 레인당 레이트 x 레인 수
  const VALID_FRL = ['3G/3', '6G/3', '6G/4', '8G/4', '10G/4', '12G/4'];
  const VALID_MAX_FRL = ['3G', '6G', '8G', '10G', '12G'];

  it('FRL 레이트는 레인당 값과 레인 수로 쓴다', () => {
    const trains = sampleEvents.filter((e) => e.type === 'FRL_TRAIN');
    expect(trains.length).toBeGreaterThan(0);
    trains.forEach((e) => expect(VALID_FRL).toContain(`${e.attrs.rate}/${e.attrs.lanes}`));
    sampleEvents
      .filter((e) => e.attrs.max_frl)
      .forEach((e) => expect(VALID_MAX_FRL).toContain(e.attrs.max_frl));
    // 데모 이력에도 24G, 40G, 48G 같은 합산 레이트가 없다
    expect(historyText).not.toMatch(/\b(1[3-9]|[2-9]\d)G\b/);
  });

  it('EDID 오류는 CHECKSUM_FAIL, TMDS 폴백은 소스가 정한다', () => {
    expect(SAMPLES.map((s) => s.text).join('\n')).not.toMatch('CRC');
    sampleEvents
      .filter((e) => e.type === 'TMDS_FALLBACK')
      .forEach((e) => expect(e.source).toBe('SRC'));
  });

  it('가상 기기 이름만 쓴다', () => {
    const all = `${SAMPLES.map((s) => s.text).join('\n')}\n${historyText}`;
    ['M27Q', 'RTX', 'N100', 'OLED65', 'X14', 'G5', 'B24', 'P32', '566.14'].forEach((name) =>
      expect(all).not.toContain(name),
    );
  });
});
