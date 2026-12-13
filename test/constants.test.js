import { RULES } from '../src/core/analysis/rules';
import { EVENT_STAGE } from '../src/core/analysis/timeline';
import { ADAPTER_ID, ADAPTER_KINDS } from '../src/core/constant/adapters';
import { CABLE_OPTIONS, CABLE_STATUS, FREQUENCY_OPTIONS } from '../src/core/constant/hardware';
import { HEADER_LABELS } from '../src/core/constant/headers';
import { CODE_BY_FRL_RATE, FRL_GBPS, FRL_RATE_BY_CODE, FRL_RATES } from '../src/core/constant/hdmi';
import { OUTCOME, OUTCOME_KEYS, OUTCOME_LABELS } from '../src/core/constant/outcomes';
import { RULE_ID } from '../src/core/constant/rules';
import {
  STAGE,
  STAGE_IDS,
  STAGE_LABELS,
  STAGE_PLAIN_LABELS,
  STAGE_STATUS,
  STATUS_TEXT,
} from '../src/core/constant/stages';
import { CABLE_APPEARANCE, STATUS_APPEARANCE } from '../src/frontend/constant/appearance';

describe('shared constants', () => {
  it('keeps the stage ids, labels and event mapping in step', () => {
    expect(STAGE_IDS).toEqual(Object.values(STAGE));
    expect(Object.keys(STAGE_LABELS)).toEqual(Object.values(STAGE));
    expect(Object.keys(STAGE_PLAIN_LABELS)).toEqual(Object.values(STAGE));
    for (const stage of Object.values(EVENT_STAGE)) expect(STAGE_IDS).toContain(stage);
  });

  it('has text and a color for every stage status', () => {
    for (const status of Object.values(STAGE_STATUS)) {
      expect(STATUS_TEXT[status]).toBeTruthy();
      expect(STATUS_APPEARANCE[status]).toBeTruthy();
    }
    for (const status of Object.values(CABLE_STATUS)) expect(CABLE_APPEARANCE[status]).toBeTruthy();
  });

  it('defines every rule id once and every rule uses one of them', () => {
    expect(new Set(Object.values(RULE_ID)).size).toBe(Object.values(RULE_ID).length);
    expect(RULES.map((r) => r.id).sort()).toEqual(Object.values(RULE_ID).sort());
  });

  it('gives every rule plain wording for the user view', () => {
    for (const rule of RULES) {
      expect(rule.userText?.headline).toBeTruthy();
      expect(rule.userText?.explanation).toBeTruthy();
      expect(rule.userText?.tryFirst).toBeTruthy();
    }
  });

  it('derives the FRL tables from one list', () => {
    for (const { code, label, gbps } of FRL_RATES) {
      expect(FRL_RATE_BY_CODE[code]).toBe(label);
      expect(CODE_BY_FRL_RATE[label]).toBe(code);
      expect(FRL_GBPS[label]).toBe(gbps);
    }
  });

  it('keeps outcome keys, adapter ids and header labels consistent', () => {
    expect(OUTCOME_KEYS).toEqual(Object.values(OUTCOME));
    expect(Object.keys(OUTCOME_LABELS)).toEqual(Object.values(OUTCOME));
    expect(ADAPTER_KINDS.map((k) => k.id)).toEqual(Object.values(ADAPTER_ID));
    // keys the hardware picker writes into the log header must have a label
    for (const key of ['cable', 'adapter', 'frequency', 'timing'])
      expect(HEADER_LABELS[key]).toBeTruthy();
    expect(CABLE_OPTIONS.length).toBeGreaterThan(1);
    expect(FREQUENCY_OPTIONS.length).toBeGreaterThan(1);
  });
});
