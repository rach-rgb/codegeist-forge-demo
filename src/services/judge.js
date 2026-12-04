import { buildJevQuestions, buildJevState, callJev, DEFAULT_MODEL } from './jev';
import { DEFAULT_THRESHOLD } from '../gate/recommend';

/**
 * Connection point for the decision gate's judgement provider.
 *
 * - Default: "no judgement" (provider 'none'). The Jev step is skipped and only the rule-based recommendation is used.
 * - If the Forge variable TYPESAFE_API_KEY is set, Jev is called. Without egress in the manifest the call fails,
 *   is shown as "No response from Jev", and the gate again continues with the rule-based recommendation.
 *
 * Optional variables: JEV_MODEL (default jev-latest), JEV_THRESHOLD (default 0.8), JEV_TIMEOUT_MS (default 3000)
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
  return { provider: 'jev', model: result.model, threshold: config.threshold, answers: result.answers };
}
