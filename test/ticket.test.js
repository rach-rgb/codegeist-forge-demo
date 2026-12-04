import { analyzeLog } from '../src/analysis';
import { buildTicketDraft, environmentLines } from '../src/analysis/ticket';
import { SAMPLES } from '../src/samples';

const sample = (id) => SAMPLES.find((s) => s.id === id).text;

describe('buildTicketDraft', () => {
  it('builds the summary, priority and labels from the default demo sample', () => {
    const draft = buildTicketDraft(analyzeLog(sample('frl-fallback')));
    expect(draft.summary).toBe('[HDMI] Link (FRL/TMDS): TMDS Fallback After FRL Failure (HDMI1, 4K120)');
    expect(draft.priority).toBe('Medium');
    expect(draft.labels).toEqual(['hdmi', 'display-evidence', 'stage-link', 'rule-r4']);
  });

  it('puts section headings and evidence lines into the ADF description', () => {
    const { description } = buildTicketDraft(analyzeLog(sample('frl-fallback')));
    expect(description).toMatchObject({ type: 'doc', version: 1 });
    const headings = description.content
      .filter((n) => n.type === 'heading')
      .map((n) => n.content[0].text);
    expect(headings).toEqual(['Symptom', 'Stage progress', 'Candidate causes', 'Environment', 'Suggested reproduction']);
    const code = description.content.find((n) => n.type === 'codeBlock').content[0].text;
    expect(code).toContain('L8  09:14:02.900 SNK FRL_TRAIN');
    const env = JSON.stringify(description.content[description.content.findIndex((n) => n.type === 'heading' && n.content[0].text === 'Environment') + 1]);
    expect(env).toContain('Source firmware: 31.0.101');
    expect(env).toContain('Sink firmware: 1.08');
  });

  it('builds no draft for a normal log', () => {
    expect(buildTicketDraft(analyzeLog(sample('normal')))).toBeNull();
  });

  it('has no empty ADF text nodes', () => {
    const { description } = buildTicketDraft(analyzeLog(sample('hpd-storm')));
    const texts = JSON.stringify(description).match(/"text":"[^"]*"/g);
    expect(texts.every((t) => t !== '"text":""')).toBe(true);
  });
});

describe('environmentLines', () => {
  it('leaves out symptom and uses readable names', () => {
    expect(environmentLines({ sink: 'M', symptom: 'x', foo: 'bar' })).toEqual(['Sink: M', 'foo: bar']);
  });
});
