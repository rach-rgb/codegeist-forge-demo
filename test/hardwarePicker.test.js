import React from 'react';
import TestRenderer from 'react-test-renderer';
import { NO_HARDWARE_PICKS } from '../src/core/constant/hardware';
import { HardwareContextPicker } from '../src/frontend/HardwareContextPicker';

jest.mock('@forge/react', () => {
  const React = require('react');
  const box = ({ children }) => React.createElement('div', null, children);
  return new Proxy(
    { __esModule: true, xcss: (s) => s },
    { get: (target, name) => target[name] ?? box },
  );
});

const shown = (text) =>
  JSON.stringify(
    TestRenderer.create(
      React.createElement(HardwareContextPicker, {
        picks: NO_HARDWARE_PICKS,
        text,
        onChange: () => {},
      }),
    ).toJSON(),
  );

describe('HardwareContextPicker', () => {
  it('asks for the company name in its own section', () => {
    expect(shown('')).toContain('Customer details (optional)');
    expect(shown('')).toContain('Company name');
  });
});
