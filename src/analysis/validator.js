/**
 * Validator: Jira 에 쓰기 직전에 근거 줄이 실제 로그에 있는지 확인합니다 (순수 함수).
 * 줄 번호가 로그 범위를 벗어나거나 그 줄의 내용이 다르면 그 근거를 뺍니다.
 * @returns {{ hits, dropped: number }}
 */
export function validateEvidence(hits = [], text = '') {
  const lines = String(text).split(/\r?\n/);
  let dropped = 0;
  const checked = hits.map((hit) => {
    const evidence = hit.evidence.filter((e) => {
      const ok = Number.isInteger(e.line) && lines[e.line - 1]?.trim() === String(e.raw).trim();
      if (!ok) dropped += 1;
      return ok;
    });
    return { ...hit, evidence };
  });
  return { hits: checked.filter((hit) => hit.evidence.length > 0), dropped };
}
