import React from 'react';
import { Inline, Label, Text, Toggle } from '@forge/react';

/** Switch between the plain user view and the judge view that also shows how the log was read. */
export const JudgeToggle = ({ isChecked, onChange }) => (
  <Inline space="space.100" alignBlock="center" shouldWrap>
    <Toggle id="judge-view" isChecked={isChecked} onChange={(e) => onChange(e.target.checked)} />
    <Label labelFor="judge-view">Judge view</Label>
    <Text size="small">Also shows how the log was read and what was detected.</Text>
  </Inline>
);
