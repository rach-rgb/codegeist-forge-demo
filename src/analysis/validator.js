/**
 * Validator: right before writing to Jira, checks that every evidence line really exists in the log (pure function).
 * Evidence whose line number is out of range, or whose text differs from that line, is dropped.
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
