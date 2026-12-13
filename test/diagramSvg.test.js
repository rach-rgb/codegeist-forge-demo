import React from 'react';

jest.mock('@forge/react', () => {
  const ReactActual = require('react');
  const stub = (name) => {
    const Component = ({ children, ...props }) => ReactActual.createElement(name, props, children);
    Component.displayName = name;
    return Component;
  };
  return {
    __esModule: true,
    Box: stub('Box'),
    Image: stub('Image'),
    Inline: stub('Inline'),
    Lozenge: stub('Lozenge'),
    Stack: stub('Stack'),
    Text: stub('Text'),
    xcss: (style) => style,
  };
});

import { buildStageDiagramSvg, toSvgDataUri } from '../src/core/analysis/diagramSvg';
import { STAGE_PLAIN_LABELS, STAGE_STATUS, STATUS_TEXT } from '../src/core/constant/stages';
import { StageDiagram } from '../src/frontend/StageDiagram';

const sampleStages = [
  { id: 'hpd', status: 'ok' },
  { id: 'edid', status: 'ok' },
  { id: 'link', status: 'fail' },
  { id: 'hdcp', status: 'missing' },
  { id: 'video', status: 'missing' },
];

describe('buildStageDiagramSvg & toSvgDataUri', () => {
  it('uses the given step names instead of the technical ones', () => {
    const svg = buildStageDiagramSvg(sampleStages, { labels: STAGE_PLAIN_LABELS });
    expect(svg).toContain('Display information');
    expect(svg).not.toContain('>EDID<');
  });

  it('renders valid SVG containing all 5 stages and status badges', () => {
    const svg = buildStageDiagramSvg(sampleStages, { firstFail: 'link' });
    expect(svg.startsWith('<svg ')).toBe(true);
    expect(svg.endsWith('</svg>')).toBe(true);
    expect(svg).toContain('Link (FRL/TMDS)');
    expect(svg).toContain(STATUS_TEXT[STAGE_STATUS.FAIL]);
    expect(svg).toContain('stroke-width="2.5"');
  });

  it('encodes SVG into a utf8 data URI that decodes back to the same SVG', () => {
    const svg = buildStageDiagramSvg(sampleStages);
    const uri = toSvgDataUri(svg);

    expect(uri.startsWith('data:image/svg+xml;utf8,')).toBe(true);
    expect(decodeURIComponent(uri.replace('data:image/svg+xml;utf8,', ''))).toBe(svg);
  });
});

describe('StageDiagram component', () => {
  it('renders the svg image and returns null on empty stages', () => {
    expect(StageDiagram({ stages: [] })).toBeNull();

    const defaultSvgTree = StageDiagram({
      stages: sampleStages,
      lastOk: 'edid',
      firstFail: 'link',
    });
    expect(React.isValidElement(defaultSvgTree)).toBe(true);
    const [imageEl] = React.Children.toArray(defaultSvgTree.props.children);
    expect(imageEl.props.src.startsWith('data:image/svg+xml;utf8,')).toBe(true);
  });
});
