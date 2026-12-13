import React, { useMemo } from 'react';
import { Heading, HelperMessage, Label, Select, Stack, Text, Textfield } from '@forge/react';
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
    // One field per row, so each list is as wide as the log field and its options are not cut off.
    <Stack space="space.150">
      <Stack space="space.050">
        <Heading as="h4">Connection details (optional)</Heading>
        <Text size="small">
          Add what the log can’t tell us. Anything you don’t pick comes from the log.
        </Text>
      </Stack>
      <PickerSelect
        id="hw-cable-select"
        label="HDMI cable type"
        options={cableOptions}
        value={picks.cable}
        isDisabled={isDisabled}
        onChange={(cable) => onChange({ ...picks, cable })}
      />
      <PickerSelect
        id="hw-adapter-select"
        label="Adapter or repeater"
        options={adapterOptions}
        value={picks.adapter}
        isDisabled={isDisabled}
        onChange={(adapter) => onChange({ ...picks, adapter })}
      />
      <PickerSelect
        id="hw-freq-select"
        label="How often it happens"
        options={frequencyOptions}
        value={picks.frequency}
        isDisabled={isDisabled}
        onChange={(frequency) => onChange({ ...picks, frequency })}
      />
      <Stack space="space.025">
        <Label labelFor="hw-customer">Customer company</Label>
        <Textfield
          id="hw-customer"
          value={picks.customer ?? ''}
          placeholder="Company name"
          maxLength={CUSTOMER_MAX_CHARS}
          isDisabled={isDisabled}
          onChange={(e) => onChange({ ...picks, customer: e.target.value })}
        />
        <HelperMessage>
          The company that has this problem. We use it to find past cases from the same company.
        </HelperMessage>
      </Stack>
    </Stack>
  );
};
