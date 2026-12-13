import React from 'react';
import { DynamicTable, Heading, Lozenge, Stack, Text } from '@forge/react';
import { SIGNAL_BASIS, SIGNAL_NAMES, STAGE_STATUS } from '../core/constant/stages';
import { STATUS_APPEARANCE } from './constant/appearance';

/** The HDMI signal lines as one table: the lines with a problem first, then the rest. */

/** Order in the table; lines the log says nothing about go last. */
const rank = ({ basis, status }) => {
  if (basis === SIGNAL_BASIS.NOT_OBSERVED) return 3;
  if (status === STAGE_STATUS.FAIL) return 0;
  return status === STAGE_STATUS.DEGRADED ? 1 : 2;
};

const HEAD = {
  cells: [
    { key: 'signal', content: 'Signal' },
    { key: 'state', content: 'State' },
    { key: 'note', content: 'Note' },
  ],
};

export const SignalTable = ({ pinChecks = [], expert = false }) => {
  if (!pinChecks.length) return null;
  const sorted = [...pinChecks].sort((a, b) => rank(a) - rank(b));
  const rows = sorted.map((item) => {
    const { state, note } = expert ? item.shown.expert : item.shown.plain;
    // A value only deduced is not shown as a passing check.
    const appearance =
      item.basis === SIGNAL_BASIS.INFERRED
        ? 'default'
        : (STATUS_APPEARANCE[item.status] ?? 'default');
    return {
      key: item.id,
      cells: [
        { key: 'signal', content: <Text weight="bold">{SIGNAL_NAMES[item.id]}</Text> },
        { key: 'state', content: <Lozenge appearance={appearance}>{state}</Lozenge> },
        { key: 'note', content: <Text>{note}</Text> },
      ],
    };
  });

  return (
    <Stack space="space.075">
      <Heading as="h5">Signals</Heading>
      <Text>From the log, not measured.</Text>
      <DynamicTable
        label="Signals"
        head={HEAD}
        rows={rows}
        highlightedRowIndex={sorted.flatMap((item, i) => (rank(item) < 2 ? [i] : []))}
      />
    </Stack>
  );
};
