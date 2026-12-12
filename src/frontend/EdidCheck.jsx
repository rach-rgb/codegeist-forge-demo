import React from 'react';
import { Heading, Inline, Lozenge, Stack, Text } from '@forge/react';
import { headerLabel, headerValue } from '../core/analysis/ticket';
import { CAPTURE } from '../core/constant/stages';

/**
 * EDID display information, shared by the analysis view and the EDID-only check on the project page.
 * The EDID-only check also lists which common video modes the display's advertised limits allow.
 */

/** fits value (true / false / null when the EDID does not say) → badge */
const FIT_BADGE = {
  true: { appearance: 'success', text: 'Fits' },
  false: { appearance: 'removed', text: 'Over the limit' },
  null: { appearance: 'default', text: 'Unknown' },
};
const fitBadge = (fits) => FIT_BADGE[String(fits ?? null)];

export const EdidSection = ({ edid }) => {
  if (!edid) return null;
  const timing = edid.preferredTiming
    ? `${edid.preferredTiming.width}×${edid.preferredTiming.height} @ ${edid.preferredTiming.pixelClockMhz} MHz`
    : 'Not listed';
  const hdrLabels = [edid.hdr?.hdr10 ? 'HDR10' : null, edid.hdr?.hlg ? 'HLG' : null].filter(
    Boolean,
  );
  const badBlocks = (edid.extensions ?? []).filter((e) => !e.checksumOk).length;
  const blockNotes = [
    badBlocks ? `${badBlocks} failed the data check` : null,
    edid.missingExtensionBlocks ? `${edid.missingExtensionBlocks} missing from the dump` : null,
  ].filter(Boolean);

  return (
    <Stack space="space.050">
      <Heading as="h5">Display information</Heading>
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Lozenge appearance={edid.checksumOk ? 'success' : 'removed'} isBold={!edid.checksumOk}>
          {edid.checksumOk ? 'Data check passed' : 'Data check failed'}
        </Lozenge>
        {!edid.validHeader && <Lozenge appearance="removed">Invalid header</Lozenge>}
        {edid.modelName && <Lozenge appearance="default">{edid.modelName}</Lozenge>}
        {hdrLabels.length > 0 && <Lozenge appearance="default">{hdrLabels.join(' / ')}</Lozenge>}
        {edid.vrr && (
          <Lozenge appearance="default">{`VRR ${edid.vrr.minHz}–${edid.vrr.maxHz} Hz`}</Lozenge>
        )}
        {edid.dsc1p2 && <Lozenge appearance="default">DSC</Lozenge>}
      </Inline>
      <Text>
        Manufacturer: {edid.manufacturer} · Product: {edid.productCode} · Preferred mode: {timing}
        {edid.maxTmdsClockMhz ? ` · Max pixel rate: ${edid.maxTmdsClockMhz} MHz` : ''}
        {` · Max link speed: ${edid.maxFrl ?? 'not listed'}`}
      </Text>
      {blockNotes.length > 0 && <Text>Extra data blocks: {blockNotes.join(', ')}</Text>}
    </Stack>
  );
};

/** Result when only an EDID was given (project page or issue panel): display information and video mode fit. */
export const EdidOnlyResult = ({ edidOnly, title = '2. Display check' }) => {
  const specs = Object.entries(edidOnly.specs ?? {});
  const pcReport = String(edidOnly.specs?.capture ?? '').toLowerCase() === CAPTURE.PC_WINDOWS;
  return (
    <Stack space="space.150">
      <Heading as="h3">{title}</Heading>
      <Text>
        {pcReport
          ? 'No display events were recorded on this PC in the last day, so this checks what the display advertises. It is not a failure diagnosis.'
          : 'Only an EDID was given, so this checks what the display advertises. It is not a failure diagnosis; a connection log is needed to diagnose a problem.'}
      </Text>
      {specs.length > 0 && (
        <Stack space="space.025">
          {specs.map(([key, value]) => (
            <Text key={key}>
              {headerLabel(key)}: {headerValue(key, value)}
            </Text>
          ))}
        </Stack>
      )}
      <EdidSection edid={edidOnly.edid} />
      <Stack space="space.050">
        <Heading as="h5">Video modes the display allows</Heading>
        <Text>{`Port limit from the EDID: ${edidOnly.sinkSpec.label}`}</Text>
        {edidOnly.modes.map((m) => (
          <Inline key={m.mode} space="space.100" alignBlock="center" shouldWrap>
            <Text weight="bold">{m.mode}</Text>
            <Lozenge appearance={fitBadge(m.fits8bpc).appearance}>
              {`8-bit: ${fitBadge(m.fits8bpc).text}`}
            </Lozenge>
            <Lozenge appearance={fitBadge(m.fits10bpc).appearance}>
              {`10-bit: ${fitBadge(m.fits10bpc).text}`}
            </Lozenge>
            {m.needsDsc && <Lozenge appearance="moved">Needs compression (DSC)</Lozenge>}
          </Inline>
        ))}
      </Stack>
    </Stack>
  );
};
