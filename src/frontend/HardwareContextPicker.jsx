import React from 'react';
import { Inline, Label, Select, Stack, Text } from '@forge/react';
import { ADAPTER_KINDS } from '../core/analysis/signalTelemetry';

/** Optional cable / adapter / frequency picks written into the log header before a ticket is filed. */

const AUTO = 'auto';

const CABLE_OPTIONS = [
  { value: AUTO, label: 'Auto-detect / Unknown (no manual input needed)' },
  { value: 'HDMI 2.1 Ultra High Speed (Certified)', label: 'Certified Ultra High Speed HDMI 2.1' },
  {
    value: 'Standard / Bundled HDMI (Uncertified)',
    label: 'Standard / Bundled HDMI (Uncertified)',
  },
  { value: 'Long Copper HDMI (>= 3m)', label: 'Long Copper HDMI Cable (≥ 3m)' },
  { value: 'Active Optical / Retimer HDMI (AOC)', label: 'Active Optical / Retimer HDMI Cable' },
];

const ADAPTER_OPTIONS = [
  { value: AUTO, label: 'Auto-detect from log / EDID topology' },
  ...ADAPTER_KINDS.map((kind) => ({ value: kind.id, label: kind.label })),
];

const FREQUENCY_OPTIONS = [
  { value: AUTO, label: 'Auto / Unknown (no manual input needed)' },
  { value: 'Every time (100% reproducible)', label: 'Every time (100% reproducible)' },
  { value: 'Intermittent (1 in 5–10 attempts)', label: 'Intermittent (1 in 5–10 attempts)' },
  { value: 'Only after Sleep / Standby resume', label: 'Only after Sleep / Standby resume' },
  { value: 'Only after thermal warm-up (>15 min)', label: 'Only after thermal warm-up (>15 min)' },
];

export const NO_HARDWARE_PICKS = { cable: AUTO, adapter: AUTO, frequency: AUTO };

const PickerSelect = ({ id, label, options, value, onChange }) => (
  <Stack space="space.025">
    <Label labelFor={id}>{label}</Label>
    <Select
      inputId={id}
      options={options}
      value={options.find((o) => o.value === value) ?? options[0]}
      onChange={(opt) => opt && onChange(opt.value)}
    />
  </Stack>
);

/**
 * @param {{ picks: { cable, adapter, frequency }, onChange: (picks) => void }} props
 *   adapter is an ADAPTER_KINDS id; cable and frequency are header text values.
 */
export const HardwareContextPicker = ({ picks, onChange }) => (
  <Stack space="space.075">
    <Text weight="bold">
      Optional cable, adapter &amp; frequency (defaults to auto-detected—no typing needed)
    </Text>
    <Text>
      Passive copper HDMI cables have no electronic chip to report certification. Leave on
      Auto-detect to submit immediately, or pick a known cable/adapter/frequency in one click so
      Jira records exact reproduction conditions on the ticket and Case Confirmation.
    </Text>
    <Inline space="space.150" alignBlock="end" shouldWrap>
      <PickerSelect
        id="hw-cable-select"
        label="HDMI cable type"
        options={CABLE_OPTIONS}
        value={picks.cable}
        onChange={(cable) => onChange({ ...picks, cable })}
      />
      <PickerSelect
        id="hw-adapter-select"
        label="Adapter / gender / repeater"
        options={ADAPTER_OPTIONS}
        value={picks.adapter}
        onChange={(adapter) => onChange({ ...picks, adapter })}
      />
      <PickerSelect
        id="hw-freq-select"
        label="Occurrence frequency"
        options={FREQUENCY_OPTIONS}
        value={picks.frequency}
        onChange={(frequency) => onChange({ ...picks, frequency })}
      />
    </Inline>
  </Stack>
);
