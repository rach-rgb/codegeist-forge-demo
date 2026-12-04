import React from 'react';
import { Heading, Image, SectionMessage, Stack, Text } from '@forge/react';

/**
 * TEMPORARY platform spike: does the UI Kit <Image> render an SVG data URI?
 * Shown at the bottom of the project page only when the Forge variable SPIKE_IMAGE is 1 (see getSamples).
 * Decides StageDiagram's default mode (svg vs boxes). Remove this file and its use in page.jsx after the spike.
 *
 * How to check: forge variables set SPIKE_IMAGE 1 → forge deploy → open the project page,
 * then note which of the three images render and whether the browser console shows CSP errors (img-src).
 */

const STAGES = [
  ['HPD', '#22A06B'],
  ['EDID', '#22A06B'],
  ['LINK', '#E2B203'],
  ['HDCP', '#22A06B'],
  ['VIDEO', '#22A06B'],
];

/** Small ASCII-only SVG that looks like the planned stage diagram (5 boxes with arrows). */
export function spikeSvg() {
  const box = 96;
  const gap = 28;
  const parts = STAGES.map(([label, color], i) => {
    const x = 8 + i * (box + gap);
    const arrow =
      i < STAGES.length - 1
        ? `<path d="M${x + box + 4} 40 h${gap - 10}" stroke="#44546F" stroke-width="2" marker-end="url(#a)"/>`
        : '';
    return (
      `<rect x="${x}" y="16" width="${box}" height="48" rx="8" fill="${color}"/>` +
      `<text x="${x + box / 2}" y="45" font-family="sans-serif" font-size="14" fill="#FFFFFF" text-anchor="middle">${label}</text>` +
      arrow
    );
  });
  const width = 16 + STAGES.length * box + (STAGES.length - 1) * gap;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="80" viewBox="0 0 ${width} 80">` +
    '<defs><marker id="a" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8 z" fill="#44546F"/></marker></defs>' +
    `${parts.join('')}</svg>`
  );
}

const svg = spikeSvg();
const VARIANTS = [
  { id: 'utf8', title: 'A. data URI, utf8 (URL-encoded)', src: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}` },
  {
    id: 'base64',
    title: 'B. data URI, base64',
    src: typeof btoa === 'function' ? `data:image/svg+xml;base64,${btoa(svg)}` : '',
  },
  {
    id: 'https',
    title: 'C. control: HTTPS image (same icon as the manifest)',
    src: 'https://developer.atlassian.com/platform/forge/images/icons/issue-panel-icon.svg',
  },
];

export const ImageSpike = () => (
  <Stack space="space.150">
    <Heading as="h3">Platform check: SVG images (temporary)</Heading>
    <SectionMessage appearance="warning">
      <Text>
        Shown because the Forge variable SPIKE_IMAGE is 1. Note which images render (A, B, C) and any CSP errors in the browser
        console, then unset the variable.
      </Text>
    </SectionMessage>
    {VARIANTS.map((v) => (
      <Stack key={v.id} space="space.050">
        <Text weight="bold">{v.title}</Text>
        {v.src ? <Image src={v.src} alt={`Stage diagram test ${v.id}`} size="large" /> : <Text>btoa is not available here.</Text>}
      </Stack>
    ))}
  </Stack>
);
