import React from 'react';
import { Heading, Inline, List, ListItem, Lozenge, Stack, Text } from '@forge/react';
import { headerLabel, headerValue } from '../core/analysis/ticket';
import { isPcWindowsCapture } from '../core/analysis/stages';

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
    : null;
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
      {(!edid.checksumOk || !edid.validHeader) && (
        <Inline space="space.100" alignBlock="center" shouldWrap>
          {!edid.checksumOk && (
            <Lozenge appearance="removed" isBold>
              Data check failed
            </Lozenge>
          )}
          {!edid.validHeader && <Lozenge appearance="removed">Invalid header</Lozenge>}
        </Inline>
      )}
      <List type="unordered">
        {[
          edid.modelName ? `Model: ${edid.modelName}` : null,
          `Manufacturer: ${edid.manufacturer}`,
          `Product code: ${edid.productCode}`,
          timing ? `Preferred mode: ${timing}` : null,
          edid.maxTmdsClockMhz ? `Max pixel rate: ${edid.maxTmdsClockMhz} MHz` : null,
          edid.maxFrl ? `Max link speed: ${edid.maxFrl}` : null,
          hdrLabels.length ? `HDR: ${hdrLabels.join(', ')}` : null,
          edid.vrr ? `VRR: ${edid.vrr.minHz}–${edid.vrr.maxHz} Hz` : null,
          edid.dsc1p2 ? 'Compression (DSC): supported' : null,
          blockNotes.length ? `Extra data blocks: ${blockNotes.join(', ')}` : null,
        ]
          .filter(Boolean)
          .map((line) => (
            <ListItem key={line}>
              <Text>{line}</Text>
            </ListItem>
          ))}
      </List>
    </Stack>
  );
};

/** Result when only an EDID was given (project page or issue panel): display information and video mode fit. */
export const EdidOnlyResult = ({ edidOnly, title = '2. Display check' }) => {
  const specs = Object.entries(edidOnly.specs ?? {});
  const pcReport = isPcWindowsCapture(edidOnly.specs?.capture);
  return (
    <Stack space="space.150">
      <Heading as="h3">{title}</Heading>
      <Text>
        {pcReport
          ? 'The PC report has no display events, so this checks what the display advertises. It is not a failure diagnosis.'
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
