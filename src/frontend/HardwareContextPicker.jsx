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

/**
 * The unpicked option; shows what the log already says. emptyLabel is for a log that says nothing:
 * only the adapter is worked out from the log events, so cable and frequency stay unspecified.
 */
const autoOption = (detected, emptyLabel = 'Not specified') => ({
  value: AUTO,
  label: detected ? `Auto (from log: ${detected})` : emptyLabel,
});

const PickerSelect = ({ id, label, options, value, onChange, isDisabled }) => (
  <Stack space="space.025">
    <Label labelFor={id}>{label}</Label>
    <Select
      inputId={id}
      isDisabled={isDisabled}
      options={options}
      value={options.find((o) => o.value === value) ?? options[0]}
      onChange={(opt) => opt && onChange(opt.value)}
    />
  </Stack>
);

/**
 * @param {{ picks: { cable, adapter, frequency, customer }, text: string, onChange: (picks) => void, isDisabled?: boolean }} props
 *   adapter is an ADAPTER_KINDS id; cable and frequency are header text values; customer is free text.
 *   text is the log as typed, used only to show the values the log already holds.
 */
export const HardwareContextPicker = ({ picks, text, onChange, isDisabled = false }) => {
  const header = useMemo(() => parseLog(text).header ?? {}, [text]);
  const cableOptions = [autoOption(header.cable), ...CABLE_OPTIONS];
  // Raw log hints (for example a pcon code) are not shown; only a known adapter name or a plain note.
  const loggedAdapter = header.adapter ?? header.pcon;
  const adapterOptions = [
    autoOption(
      loggedAdapter ? (adapterKindOf(loggedAdapter)?.label ?? 'an adapter') : null,
      'Auto-detect',
    ),
    ...ADAPTER_CHOICES,
  ];
  const frequencyOptions = [autoOption(header.frequency), ...FREQUENCY_OPTIONS];
  return (
    <Stack space="space.075">
      <Heading as="h4">Your setup (optional)</Heading>
      <Text size="small">
        Anything you do not pick comes from the log. Picking a value replaces it for this report.
      </Text>
      <Inline space="space.150" alignBlock="end" shouldWrap>
        <PickerSelect
          id="hw-cable-select"
          isDisabled={isDisabled}
          label="HDMI cable type"
          options={cableOptions}
          value={picks.cable}
          onChange={(cable) => onChange({ ...picks, cable })}
        />
        <PickerSelect
          id="hw-adapter-select"
          isDisabled={isDisabled}
          label="Adapter / gender / repeater"
          options={adapterOptions}
          value={picks.adapter}
          onChange={(adapter) => onChange({ ...picks, adapter })}
        />
        <PickerSelect
          id="hw-freq-select"
          isDisabled={isDisabled}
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
          isDisabled={isDisabled}
          value={picks.customer ?? ''}
          maxLength={CUSTOMER_MAX_CHARS}
          onChange={(e) => onChange({ ...picks, customer: e.target.value })}
        />
      </Stack>
    </Stack>
  );
};
