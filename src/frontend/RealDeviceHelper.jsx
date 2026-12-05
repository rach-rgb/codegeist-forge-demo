import React, { useState } from 'react';
import { Button, CodeBlock, Inline, Stack, Text } from '@forge/react';

/**
 * Read-only one-liners that print the EDID of the external display that is connected right now,
 * as one hex line per display (384B / 512B EDIDs too).
 * Windows: only active monitors on an HDMI (5) or external DisplayPort (10) output, which covers
 * USB-C / DP-to-HDMI adapters; the laptop's built-in panel and monitors no longer connected are skipped.
 */
const EDID_SNIPPETS = {
  windowsPowerShell:
    "Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorConnectionParams | Where-Object { $_.Active -and $_.VideoOutputTechnology -in 5, 10 } | ForEach-Object { $e = (Get-ItemProperty ('HKLM:\\SYSTEM\\CurrentControlSet\\Enum\\' + ($_.InstanceName -replace '_\\d+$', '') + '\\Device Parameters') -Name EDID -ErrorAction SilentlyContinue).EDID; if ($e) { ($e | ForEach-Object { $_.ToString('x2') }) -join '' } }",
  linuxShell:
    'for d in /sys/class/drm/card*-HDMI-*; do [ "$(cat "$d/status")" = connected ] && xxd -p "$d/edid" | tr -d \'\\n\' && echo; done',
};

export const RealDeviceHelper = () => {
  const [open, setOpen] = useState(false);
  return (
    <Stack space="space.050">
      <Inline>
        <Button appearance="subtle" onClick={() => setOpen((v) => !v)}>
          {open ? 'Hide display EDID commands' : 'Read the EDID of a connected display'}
        </Button>
      </Inline>
      {open && (
        <Stack space="space.050">
          <Text>
            Run the command for your system on the PC connected to the display. Add the result to
            the log as a line right after HPD, with a time just after it, for example{' '}
            {'"09:14:02.340 SNK EDID_READ result=OK edid=<hex>"'}. Lines without a time and SNK are
            not recognized.
          </Text>
          <Text weight="bold">Windows PowerShell:</Text>
          <CodeBlock
            language="powershell"
            showLineNumbers={false}
            text={EDID_SNIPPETS.windowsPowerShell}
          />
          <Text weight="bold">Linux (DRM):</Text>
          <CodeBlock language="bash" showLineNumbers={false} text={EDID_SNIPPETS.linuxShell} />
        </Stack>
      )}
    </Stack>
  );
};
