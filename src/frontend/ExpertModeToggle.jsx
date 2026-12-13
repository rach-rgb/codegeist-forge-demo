import React from 'react';
import { Inline, Label, Stack, Text, Toggle } from '@forge/react';

/** Switch between the expert view, which also shows how the log was read, and the plain view. */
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
      <Text size="small">Shows how the log was read and what was detected.</Text>
    </Stack>
  </Inline>
);
