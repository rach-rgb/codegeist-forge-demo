import React from 'react';
import { Inline, Label, Stack, Text, Toggle } from '@forge/react';

/** How much technical detail the analysis report shows. */
export const ExpertModeToggle = ({ isChecked, onChange }) => (
  <Inline alignInline="end">
    <Stack space="space.025">
      <Inline space="space.100" alignBlock="center" alignInline="end">
        <Label labelFor="expert-mode">Expert mode</Label>
        <Toggle
          id="expert-mode"
          isChecked={isChecked}
          onChange={(e) => onChange(e.target.checked)}
        />
      </Inline>
      <Text size="small">
        Shows technical step names, and log lines and failure codes in the report.
      </Text>
    </Stack>
  </Inline>
);
