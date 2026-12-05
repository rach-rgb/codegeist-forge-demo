import React, { useState } from 'react';
import { Button, CodeBlock, Inline, Stack, Text } from '@forge/react';

/**
 * Read-only one-liners that print the EDID of the external display that is connected right now.
 * Windows: only active monitors on an HDMI (5) or external DisplayPort (10) output, which covers
 * USB-C / DP-to-HDMI adapters; the laptop's built-in panel and monitors no longer connected are skipped.
 */
const EDID_SNIPPETS = {
  windowsPowerShell:
    "Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorConnectionParams | Where-Object { $_.Active -and $_.VideoOutputTechnology -in 5, 10 } | ForEach-Object { $e = (Get-ItemProperty ('HKLM:\\SYSTEM\\CurrentControlSet\\Enum\\' + ($_.InstanceName -replace '_\\d+$', '') + '\\Device Parameters') -Name EDID -ErrorAction SilentlyContinue).EDID; if ($e) { ($e | ForEach-Object { $_.ToString('x2') }) -join '' } }",
  linuxShell:
    'for d in /sys/class/drm/card*-HDMI-*; do [ "$(cat "$d/status")" = connected ] && xxd -p -c 256 "$d/edid"; done',
};

export const RealDeviceHelper = () => {
  const [open, setOpen] = useState(false);
  return (
    <Stack space="space.050">
      <Inline>
        <Button appearance="subtle" onClick={() => setOpen((v) => !v)}>
          {open
            ? 'Hide real HDMI device EDID extraction commands'
            : 'Test with your own connected HDMI monitor / TV / projector (1-line command)'}
        </Button>
      </Inline>
      {open && (
        <Stack space="space.050">
          <Text>
            Run either read-only one-liner on your PC to read the live 128B/256B EDID hex from the
            connected HDMI sink (monitor, TV, projector, AVR) and paste it onto an{' '}
            {'"EDID_READ result=OK edid=<hex>"'} line:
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
