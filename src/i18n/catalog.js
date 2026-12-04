import en from './messages/en';
import ko from './messages/ko';

/**
 * 문구 카탈로그 (순수 모듈). 서버와 화면(UI Kit)이 같이 씁니다.
 * 화면 번들에도 들어가므로 Node 전용 모듈을 import 하지 않습니다. 서버의 요청별 언어는 ./index.js 가 정합니다.
 *
 * 값은 문자열 또는 문자열 배열이고, 문자열 안의 {name} 은 params.name 으로 바뀝니다.
 * 키가 해당 언어에 없으면 영어, 영어에도 없으면 키 자체를 돌려줍니다.
 */

export const MESSAGES = { en, ko };
export const LOCALES = Object.keys(MESSAGES);
export const DEFAULT_LOCALE = 'en';

/** Atlassian 로케일(ko-KR, en_US 등)을 지원하는 언어로 바꿉니다. 모르면 영어. */
export function resolveLocale(raw) {
  const lang = String(raw ?? '')
    .toLowerCase()
    .split(/[-_]/)[0];
  return LOCALES.includes(lang) ? lang : DEFAULT_LOCALE;
}

const fill = (value, params) =>
  typeof value === 'string'
    ? value.replace(/\{(\w+)\}/g, (m, name) => (name in params ? String(params[name]) : m))
    : value;

export function translate(locale, key, params = {}) {
  const value = MESSAGES[resolveLocale(locale)][key] ?? MESSAGES[DEFAULT_LOCALE][key];
  if (value === undefined) return key;
  return Array.isArray(value) ? value.map((v) => fill(v, params)) : fill(value, params);
}

/** 언어가 고정된 번역 함수 */
export const translator = (locale) => (key, params) => translate(locale, key, params);
