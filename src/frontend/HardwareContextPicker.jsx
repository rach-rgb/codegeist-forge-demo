import React, { useMemo } from 'react';
import { Heading, Inline, Label, Select, Stack, Text, Textfield } from '@forge/react';
import { parseLog } from '../core/analysis/parser';
import { adapterKindOf } from '../core/analysis/signalTelemetry';
import { ADAPTER_KINDS } from '../core/constant/adapters';
import {
  AUTO,
  CABLE_OPTIONS,
  CUSTOMER_MAX_CHARS,
  FREQUENCY_OPTIONS,
} from '../core/constant/hardware';

/** Step 1 setup: optional cable / adapter / frequency / customer picks, written into the log header before the log is analyzed. */

const ADAPTER_CHOICES = ADAPTER_KINDS.map((kind) => ({ value: kind.id, label: kind.label }));

/** Auto option text; shows what the log already says so the user can see what Auto means. */
const autoOption = (detected) => ({
  value: AUTO,
  label: detected ? `Auto (from log: ${detected})` : 'Auto-detect',
});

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
 * @param {{ picks: { cable, adapter, frequency, customer }, text: string, onChange: (picks) => void }} props
 *   adapter is an ADAPTER_KINDS id; cable and frequency are header text values; customer is free text.
 *   text is the log as typed, used only to show the values the log already holds.
 */
export const HardwareContextPicker = ({ picks, text, onChange }) => {
  const header = useMemo(() => parseLog(text).header ?? {}, [text]);
  const cableOptions = [autoOption(header.cable), ...CABLE_OPTIONS.slice(1)];
  // Raw log hints (for example a pcon code) are not shown; only a known adapter name or a plain note.
  const loggedAdapter = header.adapter ?? header.pcon;
  const adapterOptions = [
    autoOption(loggedAdapter ? (adapterKindOf(loggedAdapter)?.label ?? 'an adapter') : null),
    ...ADAPTER_CHOICES,
  ];
  const frequencyOptions = [autoOption(header.frequency), ...FREQUENCY_OPTIONS.slice(1)];
  return (
    <Stack space="space.075">
      <Heading as="h4">Your setup (optional)</Heading>
      <Text size="small">
        Leave on Auto to use what the log says. Picking a value replaces it for this report.
      </Text>
      <Inline space="space.150" alignBlock="end" shouldWrap>
        <PickerSelect
          id="hw-cable-select"
          label="HDMI cable type"
          options={cableOptions}
          value={picks.cable}
          onChange={(cable) => onChange({ ...picks, cable })}
        />
        <PickerSelect
          id="hw-adapter-select"
          label="Adapter / gender / repeater"
          options={adapterOptions}
          value={picks.adapter}
          onChange={(adapter) => onChange({ ...picks, adapter })}
        />
        <PickerSelect
          id="hw-freq-select"
          label="How often it happens"
          options={frequencyOptions}
          value={picks.frequency}
          onChange={(frequency) => onChange({ ...picks, frequency })}
        />
      </Inline>
      <Stack space="space.025">
        <Label labelFor="hw-customer">Customer (optional)</Label>
        <Textfield
          id="hw-customer"
          value={picks.customer ?? ''}
          maxLength={CUSTOMER_MAX_CHARS}
          onChange={(e) => onChange({ ...picks, customer: e.target.value })}
        />
      </Stack>
    </Stack>
  );
};
