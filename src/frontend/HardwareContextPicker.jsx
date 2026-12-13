import React, { useMemo } from 'react';
import { Box, Heading, HelperMessage, Label, Select, Stack, Textfield } from '@forge/react';
import { parseLog } from '../core/analysis/parser';
import { adapterKindOf } from '../core/analysis/signalTelemetry';
import { ADAPTER_KINDS } from '../core/constant/adapters';
import {
  AUTO,
  CABLE_LENGTH_OPTIONS,
  CABLE_OPTIONS,
  CUSTOMER_EXAMPLES,
  CUSTOMER_MAX_CHARS,
  FREQUENCY_OPTIONS,
  TIMING_OPTIONS,
} from '../core/constant/hardware';

/** Step 1 setup: optional cable / adapter / frequency / timing / customer picks, written into the log header before the log is analyzed. */

const ADAPTER_CHOICES = ADAPTER_KINDS.filter((kind) => kind.offered !== false).map((kind) => ({
  value: kind.id,
  label: kind.label,
}));

/**
 * The unpicked option; shows what the log already says. emptyLabel is for a log that says nothing:
 * only the adapter is worked out from the log events, so the others stay unspecified.
 */
const autoOption = (detected, emptyLabel = 'Not specified') => ({
  value: AUTO,
  label: detected ? `Auto (from log: ${detected})` : emptyLabel,
});

/** The customer list: unpicked is an empty string; TYPE_CUSTOMER opens the text field. */
const TYPE_CUSTOMER = 'type';
const CUSTOMER_CHOICES = [
  ...CUSTOMER_EXAMPLES.map((name) => ({ value: name, label: name })),
  { value: TYPE_CUSTOMER, label: 'Enter another company' },
];

const PickerSelect = ({ id, label, hint, options, value, onChange, isDisabled }) => (
  <Stack space="space.025">
    <Label labelFor={id}>{label}</Label>
    <Select
      inputId={id}
      isDisabled={isDisabled}
      options={options}
      value={options.find((o) => o.value === value) ?? options[0]}
      onChange={(opt) => opt && onChange(opt.value)}
    />
    {hint && <HelperMessage>{hint}</HelperMessage>}
  </Stack>
);

/**
 * @param {{ picks: { cable, cableLength, adapter, frequency, timing, customer, customerTyped }, text: string, onChange: (picks) => void, isDisabled?: boolean, expertMode?: boolean }} props
 *   The customer company is for support teams, so it shows only in expert mode.
 *   adapter is an ADAPTER_KINDS id; cable, cableLength, frequency and timing are header text values; customer is a company name, typed when customerTyped.
 *   text is the log as typed, used only to show the values the log already holds.
 */
export const HardwareContextPicker = ({
  picks,
  text,
  onChange,
  isDisabled = false,
  expertMode = false,
}) => {
  const header = useMemo(() => parseLog(text).header ?? {}, [text]);
  const cableOptions = [autoOption(header.cable), ...CABLE_OPTIONS];
  const lengthOptions = [autoOption(header.cable_length), ...CABLE_LENGTH_OPTIONS];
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
  const customerOptions = [{ ...autoOption(header.customer), value: '' }, ...CUSTOMER_CHOICES];
  const pickCustomer = (choice) => {
    const customerTyped = choice === TYPE_CUSTOMER;
    onChange({ ...picks, customerTyped, customer: customerTyped ? '' : choice });
  };
  const timingOptions = [autoOption(header.timing), ...TIMING_OPTIONS];
  return (
    // One field per row, so each list is as wide as the log field and its options are not cut off.
    <Box paddingBlockStart="space.200">
      <Stack space="space.150">
        <Heading as="h4">Connection details (optional)</Heading>
        <PickerSelect
          id="hw-cable-select"
          label="HDMI cable type"
          hint="Printed on the cable or its box."
          options={cableOptions}
          value={picks.cable}
          isDisabled={isDisabled}
          onChange={(cable) => onChange({ ...picks, cable })}
        />
        <PickerSelect
          id="hw-length-select"
          label="Cable length"
          options={lengthOptions}
          value={picks.cableLength}
          isDisabled={isDisabled}
          onChange={(cableLength) => onChange({ ...picks, cableLength })}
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
        <PickerSelect
          id="hw-timing-select"
          label="When it happens"
          options={timingOptions}
          value={picks.timing}
          isDisabled={isDisabled}
          onChange={(timing) => onChange({ ...picks, timing })}
        />
        {expertMode && (
          <Stack space="space.075">
            <PickerSelect
              id="hw-customer-select"
              label="Customer company"
              options={customerOptions}
              value={picks.customerTyped ? TYPE_CUSTOMER : picks.customer}
              isDisabled={isDisabled}
              onChange={pickCustomer}
            />
            {picks.customerTyped && (
              <Stack space="space.025">
                <Label labelFor="hw-customer">Company name</Label>
                <Textfield
                  id="hw-customer"
                  value={picks.customer}
                  maxLength={CUSTOMER_MAX_CHARS}
                  isDisabled={isDisabled}
                  onChange={(e) => onChange({ ...picks, customer: e.target.value })}
                />
              </Stack>
            )}
            <HelperMessage>
              The company that has this problem. We use it to find past cases from the same company.
            </HelperMessage>
          </Stack>
        )}
      </Stack>
    </Box>
  );
};
