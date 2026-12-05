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
import { StageDiagram } from '../src/frontend/StageDiagram';

const sampleStages = [
  { id: 'hpd', status: 'ok' },
  { id: 'edid', status: 'ok' },
  { id: 'link', status: 'fail' },
  { id: 'hdcp', status: 'missing' },
  { id: 'video', status: 'missing' },
];

describe('buildStageDiagramSvg & toSvgDataUri', () => {
  it('renders valid SVG containing all 5 stages and status badges', () => {
    const svg = buildStageDiagramSvg(sampleStages, { firstFail: 'link' });
    expect(svg.startsWith('<svg ')).toBe(true);
    expect(svg.endsWith('</svg>')).toBe(true);
    expect(svg).toContain('Link (FRL/TMDS)');
    expect(svg).toContain('FAIL');
    expect(svg).toContain('stroke-width="2.5"');
  });

  it('encodes SVG into utf8 and base64 data URIs', () => {
    const svg = buildStageDiagramSvg(sampleStages);
    const utf8 = toSvgDataUri(svg, 'utf8');
    const b64 = toSvgDataUri(svg, 'base64');

    expect(utf8.startsWith('data:image/svg+xml;utf8,')).toBe(true);
    expect(b64.startsWith('data:image/svg+xml;base64,')).toBe(true);
    const decoded = Buffer.from(b64.replace('data:image/svg+xml;base64,', ''), 'base64').toString(
      'utf8',
    );
    expect(decoded).toBe(svg);
  });
});

describe('StageDiagram component', () => {
  it('defaults to svg mode (verified via platform spike) and returns null on empty stages', () => {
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

  it('supports boxes fallback mode and base64 svg encoding', () => {
    const boxesTree = StageDiagram({
      stages: sampleStages,
      lastOk: 'edid',
      firstFail: 'link',
      mode: 'boxes',
    });
    expect(React.isValidElement(boxesTree)).toBe(true);
    const [inlineRow] = React.Children.toArray(boxesTree.props.children);
    expect(React.Children.count(inlineRow.props.children)).toBe(5);

    const svgTree = StageDiagram({
      stages: sampleStages,
      lastOk: 'edid',
      firstFail: 'link',
      mode: 'svg',
      svgEncoding: 'base64',
    });
    expect(React.isValidElement(svgTree)).toBe(true);
    const [imageEl] = React.Children.toArray(svgTree.props.children);
    expect(imageEl.props.src.startsWith('data:image/svg+xml;base64,')).toBe(true);
  });
});
