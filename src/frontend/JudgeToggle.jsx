import React from 'react';
import { Inline, Label, Stack, Text, Toggle } from '@forge/react';

/** Switch between the plain user view and the judge view that also shows how the log was read. */
export const JudgeToggle = ({ isChecked, onChange }) => (
  <Inline alignInline="end">
    <Stack space="space.025">
      <Inline space="space.100" alignBlock="center" alignInline="end">
        <Label labelFor="judge-view">Judge view</Label>
        <Toggle
          id="judge-view"
          isChecked={isChecked}
          onChange={(e) => onChange(e.target.checked)}
        />
      </Inline>
      <Text size="small">Also shows how the log was read and what was detected.</Text>
    </Stack>
  </Inline>
);
