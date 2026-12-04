import fs from 'fs';
import path from 'path';
import { MESSAGES, resolveLocale, translate } from '../src/i18n/catalog';
import { currentLocale, t, withLocale } from '../src/i18n';
import { analyzeLog } from '../src/core/analysis';
import { buildSummary } from '../src/core/analysis/ticket';
import { sampleText } from '../src/data/samples';

/** src 에서 t('키') / fail('키') 로 쓰는 고정 키 */
function usedKeys() {
  const keys = new Set();
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.jsx?$/.test(entry.name)) {
        const source = fs.readFileSync(full, 'utf8');
        for (const m of source.matchAll(/\b(?:t|fail)\('([\w.-]+)'/g)) keys.add(m[1]);
      }
    }
  };
  walk(path.join(__dirname, '../src'));
  return [...keys];
}

describe('카탈로그', () => {
  it('en 과 ko 의 키가 같음', () => {
    expect(Object.keys(MESSAGES.ko).sort()).toEqual(Object.keys(MESSAGES.en).sort());
  });

  it('코드가 쓰는 고정 키가 모두 있음', () => {
    const missing = usedKeys().filter((key) => !(key in MESSAGES.en));
    expect(missing).toEqual([]);
  });

  it('{자리} 이름이 두 언어에서 같음', () => {
    const names = (v) => [...String(v).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const key of Object.keys(MESSAGES.en))
      expect([key, names(MESSAGES.ko[key])]).toEqual([key, names(MESSAGES.en[key])]);
  });

  it('로케일 정규화와 영어 기본값', () => {
    expect(resolveLocale('ko-KR')).toBe('ko');
    expect(resolveLocale('en_US')).toBe('en');
    expect(resolveLocale('fr-FR')).toBe('en');
    expect(resolveLocale(undefined)).toBe('en');
    expect(translate('fr', 'ui.input.analyze')).toBe('Analyze');
    expect(translate('ko', 'no.such.key')).toBe('no.such.key');
  });
});

describe('요청별 언어 (withLocale)', () => {
  it('withLocale 안에서는 그 언어, 밖에서는 기본값', async () => {
    expect(currentLocale()).toBe('ko'); // test/setupLocale.js
    await withLocale('en-US', async () => {
      await Promise.resolve();
      expect(t('ui.input.analyze')).toBe('Analyze');
    });
    expect(t('ui.input.analyze')).toBe('분석');
  });

  it('분석 결과·요약이 요청 언어를 따르고 요약 표식은 같음', () => {
    const en = withLocale('en', () => {
      const analysis = analyzeLog(sampleText('frl-fallback'));
      return { analysis, summary: buildSummary(analysis) };
    });
    const ko = analyzeLog(sampleText('frl-fallback'));
    expect(en.summary).toBe(
      '[HDMI R4] Link (FRL/TMDS): TMDS fallback after FRL training failure (HDMI1, 4K120)',
    );
    expect(buildSummary(ko)).toBe(
      '[HDMI R4] 링크 (FRL/TMDS): FRL 학습 실패 후 TMDS 폴백 (HDMI1, 4K120)',
    );
    expect(en.analysis.header.symptom).toMatch(/drops to 1080p/);
    expect(en.analysis.hits.map((h) => h.id)).toEqual(ko.hits.map((h) => h.id));
  });
});

describe('영어 요청', () => {
  it('리졸버 오류와 데모 이력이 영어로 나옴', async () => {
    const { analyzeLog: analyzeHandler } = require('../src/resolvers/handlers');
    const { seedIssues } = require('../src/demo/seed');
    const result = await withLocale('en', () => analyzeHandler({ payload: { text: ' ' } }));
    expect(result.error).toBe('Paste a log or pick a sample.');
    const seed = withLocale('en', () => seedIssues().find((i) => i.id === 'seed-01'));
    expect(seed.summary).toBe(
      '[HDMI R4] Link (FRL/TMDS): TMDS fallback after FRL training failure (HDMI1, 4K120)',
    );
    expect(JSON.stringify(seed.resolutionComment)).toMatch('Shipped firmware 1.09');
  });
});
