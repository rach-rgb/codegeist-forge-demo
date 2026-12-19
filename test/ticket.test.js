import { analyzeLog } from '../src/core/analysis';
import { deriveEnrichedAnalysis } from '../src/core/analysis/enriched';
import {
  buildTicketDraft,
  descriptionSections,
  environmentLines,
} from '../src/core/analysis/ticket';
import { sampleById } from '../src/data/samples';

const sample = (id) => sampleById(id).text;

describe('buildTicketDraft', () => {
  it('기본 데모 샘플로 요약·우선순위·라벨을 만든다', () => {
    const draft = buildTicketDraft(analyzeLog(sample('frl-fallback')));
    expect(draft.summary).toBe(
      '[HDMI R4] Link (FRL/TMDS): TMDS Fallback After FRL Failure (HDMI1, 4K120)',
    );
    expect(draft.priority).toBe('Medium');
    expect(draft.labels).toEqual(['hdmi', 'display-evidence', 'stage-link', 'rule-r4']);
  });

  it('소수 주사율은 잘라내지 않고 요약에 그대로 쓴다', () => {
    const text = sample('frl-fallback').replaceAll('3840x2160@120', '3840x2160@119.88');
    expect(buildTicketDraft(analyzeLog(text), text).summary).toMatch('4K119.88');
  });

  it('설명 ADF 에 절 제목과 근거 줄이 들어간다', () => {
    const text = sample('frl-fallback');
    const { description } = buildTicketDraft(analyzeLog(text), text);
    expect(description).toMatchObject({ type: 'doc', version: 1 });
    const headings = description.content
      .filter((n) => n.type === 'heading')
      .map((n) => n.content[0].text);
    expect(headings).toEqual([
      'Symptom',
      'Stage progress',
      'Candidate causes',
      'Bandwidth and cable assessment',
      'Environment',
      'Suggested reproduction',
      'Lab reproduction recipe',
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

  it('설명에 화면과 같은 대역폭 판정과 5줄 재현 레시피가 들어간다', () => {
    const text = sample('frl-fallback');
    const analysis = analyzeLog(text);
    const { bandwidth, reproRecipe } = deriveEnrichedAnalysis(analysis, text);
    const { description } = buildTicketDraft(analysis, text);
    const after = (title) =>
      description.content[
        description.content.findIndex((n) => n.type === 'heading' && n.content[0].text === title) +
          1
      ];

    const link = JSON.stringify(after('Bandwidth and cable assessment'));
    expect(link).toContain(bandwidth.verdictHeadline);
    expect(link).toContain(`Recommendation: ${bandwidth.actionAdvice}`);
    expect(link).toContain('Cable: ');

    const recipe = after('Lab reproduction recipe');
    expect(recipe.type).toBe('codeBlock');
    expect(recipe.content[0].text).toBe(reproRecipe.lines.join('\n'));
    expect(reproRecipe.lines).toHaveLength(5);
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

describe('descriptionSections', () => {
  it('lists the section names of the ticket description in order', () => {
    const text = sample('frl-fallback');
    const draft = buildTicketDraft(analyzeLog(text), text);
    const sections = descriptionSections(draft);
    expect(sections.slice(0, 3)).toEqual(['Symptom', 'Stage progress', 'Candidate causes']);
    expect(sections).toContain('Suggested reproduction');
  });

  it('returns an empty list without a draft', () => {
    expect(descriptionSections(null)).toEqual([]);
  });
});
