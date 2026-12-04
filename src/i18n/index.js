import { AsyncLocalStorage } from 'node:async_hooks';
import { DEFAULT_LOCALE, resolveLocale, translate } from './catalog';

/**
 * 서버 쪽 요청별 언어. 리졸버 진입점(resolvers/index.js)이 withLocale 로 감싸면
 * 그 안에서 부르는 분석·판정·Jira 문구가 모두 요청한 사람의 언어로 나옵니다.
 * 감싸지 않은 호출(테스트 등)은 fallback 언어를 씁니다.
 */

const storage = new AsyncLocalStorage();
let fallbackLocale = DEFAULT_LOCALE;

/** 테스트 설정용: withLocale 밖에서 쓸 언어 */
export const setFallbackLocale = (locale) => {
  fallbackLocale = resolveLocale(locale);
};

export const currentLocale = () => storage.getStore() ?? fallbackLocale;

export const withLocale = (locale, fn) => storage.run(resolveLocale(locale), fn);

/** 현재 요청 언어로 번역 */
export const t = (key, params) => translate(currentLocale(), key, params);

export { resolveLocale, translate, translator, LOCALES } from './catalog';
