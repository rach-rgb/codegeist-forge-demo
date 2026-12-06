import React from 'react';
import { Inline, Label, Select, Stack, Text, Textfield } from '@forge/react';
import { ADAPTER_KINDS } from '../core/constant/adapters';
import {
  AUTO,
  CABLE_OPTIONS,
  CUSTOMER_MAX_CHARS,
  FREQUENCY_OPTIONS,
} from '../core/constant/hardware';

/** Optional cable / adapter / frequency / customer picks written into the log header before a ticket is filed. */

const ADAPTER_OPTIONS = [
  { value: AUTO, label: 'Auto-detect from log / EDID topology' },
  ...ADAPTER_KINDS.map((kind) => ({ value: kind.id, label: kind.label })),
];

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
 * @param {{ picks: { cable, adapter, frequency, customer }, onChange: (picks) => void }} props
 *   adapter is an ADAPTER_KINDS id; cable and frequency are header text values; customer is free text.
 */
export const HardwareContextPicker = ({ picks, onChange }) => (
  <Stack space="space.075">
    <Text weight="bold">
      Optional cable, adapter, frequency &amp; customer (defaults to auto-detected—no typing needed)
    </Text>
    <Text>
      Passive copper HDMI cables have no electronic chip to report certification. Leave on
      Auto-detect to submit immediately, or pick a known cable/adapter/frequency in one click so
      Jira records exact reproduction conditions on the ticket and Case Confirmation. The customer
      groups tickets by company in the known causes.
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
      <Stack space="space.025">
        <Label labelFor="hw-customer">Customer</Label>
        <Textfield
          id="hw-customer"
          value={picks.customer ?? ''}
          maxLength={CUSTOMER_MAX_CHARS}
          placeholder="Optional"
          onChange={(e) => onChange({ ...picks, customer: e.target.value })}
        />
      </Stack>
    </Inline>
  </Stack>
);
