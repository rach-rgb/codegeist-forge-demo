import { analyzeAndValidate, analyzeLog } from '../src/core/analysis';
import { buildTimeline, trimTimeline } from '../src/core/analysis/timeline';
import { parseLog } from '../src/core/analysis/parser';
import { sampleById } from '../src/data/samples';

describe('타임라인', () => {
  const analysis = analyzeLog(sampleById('frl-fallback').text);

  it('이벤트마다 시작 기준 시간·단계·상태·근거 규칙을 담는다', () => {
    const { startTime, events, truncated } = analysis.timeline;
    expect(startTime).toBe('09:14:01.800');
    expect(truncated).toBe(false);
    expect(events).toHaveLength(analysis.eventCount);
    expect(events[0]).toMatchObject({ offsetMs: 0, type: 'RESUME', stage: null, status: null });
    const fail = events.find((e) => e.type === 'FRL_TRAIN');
    expect(fail).toMatchObject({
      offsetMs: 1100,
      source: 'SNK',
      stage: 'link',
      status: 'FAIL',
      rules: ['R4'],
    });
    expect(fail.detail).toContain('rate=12G lanes=4 reason=LTS3_TIMEOUT');
    expect(events.find((e) => e.type === 'VIDEO')).toMatchObject({ stage: 'video', status: 'ON' });
  });

  it('한도를 넘으면 앞부분만 남기고 truncated', () => {
    const { events } = parseLog(sampleById('hpd-storm').text);
    expect(buildTimeline(events, [], 3)).toMatchObject({ truncated: true, events: { length: 3 } });
    expect(trimTimeline(analysis.timeline, 2)).toMatchObject({
      truncated: true,
      events: { length: 2 },
    });
  });

  it('빈 로그도 빈 타임라인', () => {
    expect(analyzeLog('nothing').timeline).toEqual({
      startTime: null,
      truncated: false,
      events: [],
    });
  });
});

describe('analyzeAndValidate', () => {
  it('근거 확인 결과를 분석 결과에 담는다', () => {
    const checked = analyzeAndValidate(sampleById('frl-fallback').text);
    expect(checked.validation.verified).toBe(checked.validation.checked);
    expect(checked.hits[0].evidence.every((e) => e.verified)).toBe(true);
  });
});
