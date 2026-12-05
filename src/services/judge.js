import { buildJevQuestions, buildJevState, callJev, DEFAULT_MODEL } from './jev';
import { DEFAULT_THRESHOLD } from '../core/gate/recommend';

/**
 * 판정 게이트의 판단 제공자 연결 지점.
 *
 * - 기본: "판단 없음"(provider 'none'). Jev 단계를 건너뛰고 규칙 기반 추천만 씁니다.
 * - Forge 변수 TYPESAFE_API_KEY 가 있으면 Jev 를 부릅니다. 매니페스트에 egress 가 없으면 호출이 실패해
 *   "Jev 응답 없음" 으로 표시되고 역시 규칙 기반 추천으로 진행합니다.
 *
 * 선택 변수: JEV_MODEL (기본 jev-latest), JEV_THRESHOLD (기본 0.8), JEV_TIMEOUT_MS (기본 3000)
 */

export function judgeConfig(env = process.env) {
  const apiKey = env.TYPESAFE_API_KEY?.trim();
  const threshold = Number(env.JEV_THRESHOLD);
  const timeoutMs = Number(env.JEV_TIMEOUT_MS);
  return {
    provider: apiKey ? 'jev' : 'none',
    apiKey: apiKey || null,
    model: env.JEV_MODEL?.trim() || DEFAULT_MODEL,
    threshold: threshold > 0 && threshold <= 1 ? threshold : DEFAULT_THRESHOLD,
    timeoutMs: timeoutMs > 0 ? timeoutMs : undefined,
  };
}

/**
 * @returns {Promise<{ provider: 'none', threshold } | { provider: 'jev', model, threshold, answers } | { provider: 'jev', threshold, error }>}
 */
export async function judge(analysis, context = {}, { env = process.env, call = callJev } = {}) {
  const config = judgeConfig(env);
  if (config.provider === 'none') return { provider: 'none', threshold: config.threshold };

  const questions = buildJevQuestions(context);
  const result = await call({
    state: buildJevState(analysis, context),
    questions,
    apiKey: config.apiKey,
    model: config.model,
    timeoutMs: config.timeoutMs,
  });
  if (result.error) {
    console.warn(`[judge] Jev skipped: ${result.error}`);
    return { provider: 'jev', threshold: config.threshold, error: result.error };
  }
  return {
    provider: 'jev',
    model: result.model,
    threshold: config.threshold,
    answers: result.answers,
  };
}
