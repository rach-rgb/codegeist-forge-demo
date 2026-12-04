import { useCallback, useMemo } from 'react';
import { useProductContext } from '@forge/react';
import { invoke } from '@forge/bridge';
import { resolveLocale, translator } from '../i18n/catalog';

/**
 * 화면 문구와 리졸버 호출을 사용자 언어로 맞춥니다.
 * - t(key, params): 카탈로그 번역 (서버와 같은 src/i18n/catalog)
 * - call(name, payload): invoke 에 locale 을 붙여 서버 문구(오류·추천 사유·티켓 본문)도 같은 언어로
 * - ready: Forge context(로케일)를 읽기 전에는 false. 그 전에 서버를 부르면 영어로 답이 옵니다.
 */
export function useI18n() {
  const context = useProductContext();
  const locale = resolveLocale(context?.locale);
  const t = useMemo(() => translator(locale), [locale]);
  const call = useCallback((name, payload = {}) => invoke(name, { ...payload, locale }), [locale]);
  return { t, locale, call, ready: Boolean(context) };
}
