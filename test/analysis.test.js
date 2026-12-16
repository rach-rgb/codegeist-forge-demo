import { analyzeAndValidate, analyzeLog } from '../src/core/analysis';
import { buildHypotheses } from '../src/core/analysis/hypotheses';
import { holdHints, ruleRecommendation } from '../src/core/gate/recommend';
import { parseEdidHex, synthesizeEdidHex } from '../src/core/analysis/edid';
import { deriveEnrichedAnalysis, nextStepFor } from '../src/core/analysis/enriched';
import { MAX_EDID_HEX_CHARS } from '../src/core/constant/limits';
import { parseLog, parseAttrs } from '../src/core/analysis/parser';
import { sampleById, SAMPLES } from '../src/data/samples';
import HISTORY from '../src/demo/history.json';
import { isPcWindowsCapture } from '../src/core/analysis/stages';
import { pcReport } from './fixtures/pcReport';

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

const log = (...lines) => lines.join('\n');

describe('로그 출처(# capture=): 볼 수 없는 단계는 실패로 세지 않는다', () => {
  it('Windows PC 리포트 출처는 대소문자와 앞뒤 공백 없이 pc-windows 만 인정한다', () => {
    expect(isPcWindowsCapture('pc-windows')).toBe(true);
    expect(isPcWindowsCapture('PC-Windows')).toBe(true);
    expect(isPcWindowsCapture('pc-linux')).toBe(false);
    expect(isPcWindowsCapture(undefined)).toBe(false);
  });

  it('Windows PC 리포트는 모든 단계를 보이지 않음으로 두고, 기록된 이벤트로만 판정한다', () => {
    const a = analyzeLog(
      pcReport(
        '21:25:00.000 SRC RESUME',
        '21:28:00.000 SRC ERROR code=DISPLAY_DRIVER_RESET',
        '21:29:10.000 SRC ERROR code=DISPLAY_DRIVER_RESET',
      ),
    );
    expect(Object.values(statusOf(a))).toEqual(Array(5).fill('unobserved'));
    expect(a.firstFail).toBeNull();
    expect(hitIds(a)).toEqual(['R9']);
    expect(a.header).toMatchObject({
      sink: 'LG HDR 4K',
      mode: '3840x2160@60',
      driver: '32.0.15.6109',
    });
    expect(a.edid?.validHeader).toBe(true);
  });

  it('Windows PC 리포트에서 화면 켜짐·꺼짐 줄은 판정에 쓰지 않는다 (Windows 가 기록하지 않음)', () => {
    const a = analyzeLog(pcReport('21:25:00.000 SRC RESUME', '21:25:02.000 SRC VIDEO state=OFF'));
    expect(hitIds(a)).toEqual([]);
    expect(a.verdict).toBe('unknown');
  });

  it('드라이버 복구가 한 번뿐이면 판정하지 않고 로그가 부족하다고 본다', () => {
    const a = analyzeAndValidate(
      pcReport('21:25:00.000 SRC RESUME', '21:28:00.000 SRC ERROR code=DISPLAY_DRIVER_RESET'),
    );
    expect(hitIds(a)).toEqual([]);
    expect(a.verdict).toBe('unknown');
  });

  it('EDID 읽기를 볼 수 없는 출처에서는 "HPD 뒤 EDID 없음"(R6)을 판정하지 않는다', () => {
    const body = '09:00:00.000 SNK HPD state=HIGH';
    expect(hitIds(analyzeLog(body))).toEqual(['R6']);
    expect(hitIds(analyzeLog(log('# capture=pc-windows', body)))).toEqual([]);
    expect(hitIds(analyzeLog(log('# capture=pc-linux', body)))).toEqual(['R6']);
  });

  it('보류 안내에 출처의 한계를 넣는다', () => {
    const a = analyzeLog(log('# capture=pc-windows', '09:00:00.000 SRC RESUME'));
    expect(ruleRecommendation(a).decision).toBe('hold');
    expect(holdHints(a).join(' ')).toMatch('A Windows PC log cannot show hot-plug');
    // Windows 가 기록하지 않는 요청 모드는 달라고 하지 않는다
    expect(holdHints(a).join(' ')).not.toMatch('MODE_REQUEST');
  });
});

describe('R9 소스 드라이버 리셋', () => {
  const errorThenOff = log(
    '09:00:00.000 SRC ERROR code=DISPLAY_DRIVER_RESET',
    '09:00:00.400 SRC VIDEO state=OFF',
  );

  it('소스 오류 뒤 곧 화면이 꺼지면 걸리고, 근거 2줄로 새 티켓을 권한다', () => {
    const a = analyzeAndValidate(errorThenOff);
    expect(hitIds(a)).toEqual(['R9']);
    expect(a.hits[0].evidence.map((e) => e.line)).toEqual([1, 2]);
    expect(ruleRecommendation(a).decision).toBe('new');
    // 인과 주장 검사와 가설 카드도 같은 최소 근거(2줄)를 쓴다
    expect(a.causalValidation.uncertainContext).toBe(false);
    const nullCheck = buildHypotheses(a, parseLog(errorThenOff).events).find(
      (h) => h.kind === 'null-check',
    );
    expect(nullCheck.summary).not.toMatch('minimum');
  });

  it('같은 소스 오류가 두 번이면 걸린다', () => {
    const twice = log(
      '09:00:00.000 SRC ERROR code=DISPLAY_DRIVER_RESET',
      '09:01:00.000 SRC ERROR code=DISPLAY_DRIVER_RESET',
    );
    expect(hitIds(analyzeLog(twice))).toEqual(['R9']);
  });

  it('소스 오류 한 줄만, 또는 디스플레이(SNK) 오류는 걸리지 않는다', () => {
    expect(hitIds(analyzeLog('09:00:00.000 SRC ERROR code=DISPLAY_DRIVER_RESET'))).toEqual([]);
    expect(
      hitIds(
        analyzeLog(
          log('09:00:00.000 SNK ERROR code=NO_SIGNAL', '09:00:00.400 SNK VIDEO state=OFF'),
        ),
      ),
    ).toEqual([]);
  });
});

describe('R7 절전 복귀 뒤 화면 없음', () => {
  it('복귀 뒤 화면이 꺼지고 다시 켜지지 않으면 걸린다', () => {
    const a = analyzeLog(log('09:00:00.000 SRC RESUME', '09:00:02.000 SNK VIDEO state=OFF'));
    expect(hitIds(a)).toEqual(['R7']);
    expect(ruleRecommendation(a).decision).toBe('new');
  });

  it('RESUME 한 줄만 있거나, 화면이 다시 켜지면 걸리지 않는다', () => {
    expect(hitIds(analyzeLog('09:00:00.000 SRC RESUME'))).toEqual([]);
    const recovered = log(
      '09:00:00.000 SRC RESUME',
      '09:00:02.000 SNK VIDEO state=OFF',
      '09:00:04.000 SNK VIDEO state=ON mode=1920x1080@60',
    );
    expect(hitIds(analyzeLog(recovered))).toEqual([]);
  });

  it('더 구체적인 원인(드라이버 리셋)이 있으면 그 규칙만 걸린다', () => {
    const a = analyzeLog(
      log(
        '23:58:10.420 SRC RESUME',
        '23:58:12.910 SRC ERROR code=DISPLAY_DRIVER_RESET',
        '23:58:13.050 SRC VIDEO state=OFF',
      ),
    );
    expect(hitIds(a)).toEqual(['R9']);
  });
});

describe('R8 요청보다 낮은 모드', () => {
  it('FRL 없이 요청보다 낮은 모드로 켜지면 걸린다 (이벤트 줄만 근거)', () => {
    const a = analyzeLog(
      log(
        '09:00:00.000 SRC MODE_REQUEST mode=3840x2160@60',
        '09:00:01.000 SNK VIDEO state=ON mode=1920x1080@60',
      ),
    );
    expect(hitIds(a)).toEqual(['R8']);
    expect(a.hits[0].evidence.map((e) => e.line)).toEqual([1, 2]);
  });

  it('요청한 모드가 디스플레이 포트 한도를 넘고 화면이 꺼져 있으면 걸린다', () => {
    const hdmi14 = synthesizeEdidHex({
      width: 1920,
      height: 1080,
      pixelClockMhz: 148.5,
      hdmiMaxTmdsMhz: 300,
      maxFrl: null,
    });
    const a = analyzeLog(
      log(
        `# edid=${hdmi14}`,
        '09:00:00.000 SRC MODE_REQUEST mode=3840x2160@60',
        '09:00:01.000 SNK VIDEO state=OFF',
      ),
    );
    expect(hitIds(a)).toEqual(['R8']);
    expect(a.hits[0].evidence.map((e) => e.line)).toEqual([2, 3]);
  });

  it('같은 모드로 켜졌거나 FRL 기록이 있으면(R3/R4 가 맡음) 걸리지 않는다', () => {
    expect(hitIds(analyzeLog(sample('edid-fail')))).not.toContain('R8');
    expect(hitIds(analyzeLog(sample('frl-fallback')))).toEqual(['R4']);
  });
});

describe('인증 케이블(Ultra High Speed)이면 케이블 교체 대신 다른 점검을 권한다', () => {
  const withCable = (id, cable) => sample(id).replace(/cable="[^"]*"/, `cable="${cable}"`);

  it('R3: 원인과 재현 단계가 두 번째 인증 케이블·포트로 바뀐다', () => {
    const plain = analyzeLog(withCable('frl-black', 'High Speed'));
    const certified = analyzeLog(withCable('frl-black', 'Ultra High Speed'));
    expect(plain.hits[0].repro[0]).toBe('Retry with a certified Ultra High Speed HDMI cable');
    expect(certified.hits[0].repro[0]).toBe(
      'Retry with a second certified Ultra High Speed HDMI cable',
    );
    expect(certified.hits[0].causes).toContain('Faulty cable, port or adapter');
  });

  it('영상 모드 조언이 케이블 등급에 맞춰 달라진다', () => {
    const advice = (cable) => {
      const text = withCable('frl-black', cable);
      return deriveEnrichedAnalysis(analyzeLog(text), text).bandwidth.actionAdvice;
    };
    expect(advice('Ultra High Speed')).toMatch('labeled Ultra High Speed');
    expect(advice('High Speed')).toMatch('High Speed, which is not rated');
    expect(advice('No label or not sure')).toMatch('Try a certified Ultra High Speed');
  });

  it('링크 실패가 주된 결과면 화면에는 같은 케이블 조언을 한 번만 보인다', () => {
    const text = withCable('frl-black', 'Ultra High Speed');
    const analysis = analyzeLog(text);
    const { bandwidth } = deriveEnrichedAnalysis(analysis, text);
    expect(bandwidth.actionAdvice).toMatch('labeled Ultra High Speed');
    expect(bandwidth.actionAdviceShown).toBeNull();
    expect(nextStepFor(analysis)).toMatch('second certified cable');
  });
});

describe('마지막 링크 훈련과 기준 MODE_REQUEST', () => {
  const at = (lines) => analyzeLog(lines.map((line, i) => `09:00:0${i}.000 ${line}`).join('\n'));
  const ids = (analysis) => analysis.hits.map((h) => h.id);
  const linkOf = (analysis) => analysis.stages.find((s) => s.id === 'link').status;
  const fail = 'SRC FRL_TRAIN rate=12G result=FAIL';
  const pass = 'SRC FRL_TRAIN rate=10G result=OK';
  const ask = (mode) => `SRC MODE_REQUEST mode=${mode}`;
  const show = (mode) => `SNK VIDEO state=ON mode=${mode}`;

  it('재시도에 성공하면 뒤 단계가 실패해도 R3 로 보지 않는다', () => {
    const a = at([fail, pass, 'SRC HDCP_AUTH result=FAIL']);
    expect(ids(a)).toEqual(['R5']);
    expect(linkOf(a)).toBe('ok');
  });

  it('성공 뒤에 다시 실패하면 링크도 실패로 본다', () => {
    const a = at([pass, fail]);
    expect(ids(a)).toEqual(['R3']);
    expect(linkOf(a)).toBe('fail');
  });

  it('폴백 뒤 링크 훈련이 다시 성공하면 R4 로 보지 않는다', () => {
    const a = at([fail, 'SRC TMDS_FALLBACK', show('3840x2160@60'), pass]);
    expect(ids(a)).not.toContain('R4');
  });

  it.each([
    ['낮게 켜진 뒤 높은 모드를 요청', ['1920x1080@60', '3840x2160@120'], '3840x2160@120'],
    ['낮은 모드로 다시 요청', ['3840x2160@60', '1920x1080@60'], '3840x2160@60'],
  ])('%s: 채워지지 않은 요청으로 R8', (_, [first, second], expected) => {
    const lines =
      first === '1920x1080@60'
        ? [ask(first), show(first), ask(second), show(first)]
        : [ask(first), ask(second), show(second)];
    const a = at(lines);
    expect(ids(a)).toEqual(['R8']);
    expect(a.requestedMode).toBe(expected);
  });

  it('요청이 모두 채워졌으면 마지막 요청이 기준이고 정상', () => {
    const a = at([
      ask('3840x2160@60'),
      show('3840x2160@60'),
      ask('1920x1080@60'),
      show('1920x1080@60'),
    ]);
    expect(a.verdict).toBe('normal');
    expect(a.requestedMode).toBe('1920x1080@60');
  });
});
