import React from 'react';
import { SectionMessage, Text } from '@forge/react';

/** Error box shared by every screen. */
export const ErrorMessage = ({ children }) => (
  <SectionMessage appearance="error">
    <Text>{children}</Text>
  </SectionMessage>
);
