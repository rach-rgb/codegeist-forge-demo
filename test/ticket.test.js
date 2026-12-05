import { analyzeLog } from '../src/core/analysis';
import { buildTicketDraft, environmentLines } from '../src/core/analysis/ticket';
import { sampleText } from '../src/data/samples';

const sample = (id) => sampleText(id);

describe('buildTicketDraft', () => {
  it('기본 데모 샘플로 요약·우선순위·라벨을 만든다', () => {
    const draft = buildTicketDraft(analyzeLog(sample('frl-fallback')));
    expect(draft.summary).toBe(
      '[HDMI R4] Link (FRL/TMDS): TMDS Fallback After FRL Failure (HDMI1, 4K120)',
    );
    expect(draft.priority).toBe('Medium');
    expect(draft.labels).toEqual(['hdmi', 'display-evidence', 'stage-link', 'rule-r4']);
  });

  it('설명 ADF 에 절 제목과 근거 줄이 들어간다', () => {
    const { description } = buildTicketDraft(analyzeLog(sample('frl-fallback')));
    expect(description).toMatchObject({ type: 'doc', version: 1 });
    const headings = description.content
      .filter((n) => n.type === 'heading')
      .map((n) => n.content[0].text);
    expect(headings).toEqual([
      'Symptom',
      'Stage progress',
      'Candidate causes',
      'Environment',
      'Suggested reproduction',
    ]);
    const code = description.content.find((n) => n.type === 'codeBlock').content[0].text;
    expect(code).toContain('L8  09:14:02.900 SNK FRL_TRAIN');
    const env = JSON.stringify(
      description.content[
        description.content.findIndex(
          (n) => n.type === 'heading' && n.content[0].text === 'Environment',
        ) + 1
      ],
    );
    expect(env).toContain('Source firmware: 31.0.101');
    expect(env).toContain('Sink firmware: 1.08');
  });

  it('정상 로그는 초안을 만들지 않는다', () => {
    expect(buildTicketDraft(analyzeLog(sample('normal')))).toBeNull();
  });

  it('ADF 텍스트 노드는 빈 문자열이 없다', () => {
    const { description } = buildTicketDraft(analyzeLog(sample('hpd-storm')));
    const texts = JSON.stringify(description).match(/"text":"[^"]*"/g);
    expect(texts.every((t) => t !== '"text":""')).toBe(true);
  });
});

describe('environmentLines', () => {
  it('symptom 을 빼고 한국어 이름으로 바꾼다', () => {
    expect(environmentLines({ sink: 'M', symptom: 'x', foo: 'bar' })).toEqual([
      'Sink: M',
      'foo: bar',
    ]);
  });
});
