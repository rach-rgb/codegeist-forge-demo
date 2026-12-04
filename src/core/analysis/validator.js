/**
 * Validator: 근거 줄이 실제 로그에 있는지 확인합니다 (순수 함수).
 * 줄 번호가 로그 범위를 벗어나거나 그 줄의 내용이 다르면 그 근거를 빼고, 근거가 모두 빠진 규칙도 뺍니다.
 * 남은 근거에는 verified: true 를 붙이고, 결과 요약(validation)을 화면·저장용으로 돌려줍니다.
 *
 * @returns {{ hits, dropped: number, validation: { checked: number, verified: number, dropped: Array<{ rule, line }>, droppedRules: string[] } }}
 */
export function validateEvidence(hits = [], text = '') {
  const lines = String(text).split(/\r?\n/);
  const dropped = [];
  let checked = 0;
  const checkedHits = hits.map((hit) => {
    const evidence = [];
    for (const e of hit.evidence) {
      checked += 1;
      if (Number.isInteger(e.line) && lines[e.line - 1]?.trim() === String(e.raw).trim()) {
        evidence.push({ ...e, verified: true });
      } else {
        dropped.push({ rule: hit.id, line: e.line ?? null });
      }
    }
    return { ...hit, evidence };
  });
  const kept = checkedHits.filter((hit) => hit.evidence.length > 0);
  return {
    hits: kept,
    dropped: dropped.length,
    validation: {
      checked,
      verified: checked - dropped.length,
      dropped,
      droppedRules: checkedHits.filter((hit) => hit.evidence.length === 0).map((hit) => hit.id),
    },
  };
}
