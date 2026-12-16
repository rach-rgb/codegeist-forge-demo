<#
.SYNOPSIS
  Collects the HDMI-related evidence that Windows actually exposes, as raw files plus a manifest.

.DESCRIPTION
  Collected (when present on this PC):
    - Monitor EDID (registry Enum\DISPLAY\...\Device Parameters\EDID), as .bin and .hex
    - Connection type per monitor (WMI WmiMonitorConnectionParams)
    - Current video mode and driver (Win32_VideoController)
    - Sleep/resume events (Kernel-Power 42, 107), monitor arrival/removal (Kernel-PnP),
      display driver recovery (Display 4101)

  NOT collectable on Windows: exact HPD timing, EDID read failures, HDCP state,
  FRL training, SCDC/CED counters, 5V/clock detect. See README.md.

  Personal data is scrubbed by default: EDID serial number (bytes 12-15 and the
  serial-number descriptor), host name and user name in event text. Use
  -IncludeSerial / -KeepHostInfo only for data that stays on your own PC.

  Works on Windows PowerShell 5.1 and PowerShell 7. Read-only; nothing is installed.
  Reading the Kernel-PnP log may need an elevated (administrator) prompt.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\Collect-HdmiLogs.ps1 -Days 14
#>
[CmdletBinding()]
param(
  [string]$OutDir = (Join-Path (Get-Location) 'hdmi-capture'),
  [int]$Days = 7,
  [int]$MaxEventsPerSource = 500,
  [switch]$IncludeSerial,
  [switch]$KeepHostInfo
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$ToolVersion = '1.0.0'
$SchemaVersion = 1
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

# Display output technology values of WmiMonitorConnectionParams (D3DKMDT_VIDEO_OUTPUT_TECHNOLOGY).
$OutputTechnology = @{
  '-2' = 'Uninitialized'; '-1' = 'Other'; '0' = 'VGA (HD15)'; '1' = 'S-Video'; '2' = 'Composite'
  '3' = 'Component'; '4' = 'DVI'; '5' = 'HDMI'; '6' = 'LVDS'; '8' = 'D-JPN'; '9' = 'SDI'
  '10' = 'DisplayPort (external)'; '11' = 'DisplayPort (embedded)'; '12' = 'UDI (external)'
  '13' = 'UDI (embedded)'; '14' = 'SDTV dongle'; '15' = 'Miracast'; '16' = 'Indirect wired'
  '2147483648' = 'Internal'
}

# Event sources. Each one is read separately so a missing log does not stop the others.
$EventSources = @(
  @{ Name = 'power'; Log = 'System'; Provider = 'Microsoft-Windows-Kernel-Power'; Ids = @(42, 107)
     Meaning = 'Sleep entered (42) and system resumed (107)'; MatchText = $null },
  @{ Name = 'pnp'; Log = 'Microsoft-Windows-Kernel-PnP/*Configuration'; Provider = 'Microsoft-Windows-Kernel-PnP'; Ids = @()
     Meaning = 'Device start/removal; only entries that mention a DISPLAY device are kept'; MatchText = 'DISPLAY\' },
  @{ Name = 'display-driver'; Log = 'System'; Provider = 'Display'; Ids = @(4101)
     Meaning = 'Display driver stopped responding and recovered'; MatchText = $null }
)

$StartedAt = (Get-Date).ToUniversalTime()
$StampDir = Join-Path $OutDir ($StartedAt.ToString('yyyyMMdd-HHmmss') + 'Z')
New-Item -ItemType Directory -Path $StampDir -Force | Out-Null

$Items = New-Object System.Collections.ArrayList

function Write-TextFile([string]$Name, [string]$Text) {
  [System.IO.File]::WriteAllText((Join-Path $StampDir $Name), $Text, $Utf8NoBom)
}

function Write-BinFile([string]$Name, [byte[]]$Bytes) {
  [System.IO.File]::WriteAllBytes((Join-Path $StampDir $Name), $Bytes)
}

function Get-Sha256([string]$Path) {
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    $stream = [System.IO.File]::OpenRead($Path)
    try { return (($sha.ComputeHash($stream) | ForEach-Object { $_.ToString('x2') }) -join '') }
    finally { $stream.Dispose() }
  } finally { $sha.Dispose() }
}

function Get-ShortHash([string]$Text) {
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    $bytes = $sha.ComputeHash($Utf8NoBom.GetBytes($Text))
    return (($bytes | Select-Object -First 3 | ForEach-Object { $_.ToString('x2') }) -join '')
  } finally { $sha.Dispose() }
}

function Add-Item($Source, $Method, $Status, $Detail, $Files, $Count) {
  $fileEntries = @()
  foreach ($f in $Files) {
    $fileEntries += [ordered]@{ name = $f; sha256 = (Get-Sha256 (Join-Path $StampDir $f)) }
  }
  [void]$Items.Add([ordered]@{
      source = $Source; how_captured = $Method; status = $Status; detail = $Detail
      count = $Count; files = $fileEntries
    })
}

function ConvertTo-IsoUtc($Time) {
  return ([DateTime]$Time).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
}

# Replaces host and user names in text. Names shorter than 3 characters are skipped to avoid mangling text.
function Protect-Text([string]$Text) {
  if ($KeepHostInfo -or [string]::IsNullOrEmpty($Text)) { return $Text }
  $result = $Text
  foreach ($pair in @(@($env:COMPUTERNAME, '<host>'), @($env:USERNAME, '<user>'))) {
    $name = $pair[0]
    if ($name -and $name.Length -ge 3) {
      $result = [regex]::Replace($result, [regex]::Escape($name), $pair[1], 'IgnoreCase')
    }
  }
  return $result
}

# Zeroes the serial number and the serial-number text descriptor, then fixes every 128-byte block checksum.
function Protect-Edid([byte[]]$Edid) {
  $bytes = [byte[]]$Edid.Clone()
  if ($bytes.Length -lt 128) { return $bytes }
  for ($i = 12; $i -le 15; $i++) { $bytes[$i] = 0 }
  # The serial number text (descriptor tag 0xFF) can sit in the base block or, as on many monitors,
  # in the detailed timing area of a CTA-861 extension block, so every 18-byte descriptor slot of
  # every block is checked.
  $slots = @(54, 72, 90, 108)
  for ($blk = 128; $blk + 128 -le $bytes.Length; $blk += 128) {
    if ($bytes[$blk] -ne 0x02) { continue }
    $d = [int]$bytes[$blk + 2]
    if ($d -lt 4) { continue }
    for ($p = $blk + $d; $p + 18 -le $blk + 127; $p += 18) { $slots += $p }
  }
  foreach ($start in $slots) {
    if ($bytes[$start] -eq 0 -and $bytes[$start + 1] -eq 0 -and $bytes[$start + 2] -eq 0 -and $bytes[$start + 3] -eq 0xFF) {
      $text = $Utf8NoBom.GetBytes('SCRUBBED')
      for ($i = 0; $i -lt 13; $i++) {
        if ($i -lt $text.Length) { $bytes[$start + 5 + $i] = $text[$i] }
        elseif ($i -eq $text.Length) { $bytes[$start + 5 + $i] = 0x0A }
        else { $bytes[$start + 5 + $i] = 0x20 }
      }
    }
  }
  for ($block = 0; $block -lt [int]($bytes.Length / 128); $block++) {
    $sum = 0
    for ($i = 0; $i -lt 127; $i++) { $sum += $bytes[$block * 128 + $i] }
    $bytes[$block * 128 + 127] = [byte]((256 - ($sum % 256)) % 256)
  }
  return $bytes
}

function Get-EdidSummary([byte[]]$Edid) {
  if ($Edid.Length -lt 128) { return $null }
  $id = ([int]$Edid[8] -shl 8) -bor $Edid[9]
  $maker = -join (@(10, 5, 0) | ForEach-Object { [char](64 + (($id -shr $_) -band 31)) })
  return [ordered]@{
    manufacturer = $maker
    product_code = ('{0:X4}' -f (([int]$Edid[11] -shl 8) -bor $Edid[10]))
    manufacture_year = (1990 + $Edid[17])
    edid_version = ('{0}.{1}' -f $Edid[18], $Edid[19])
    extension_blocks = [int]$Edid[126]
    length_bytes = $Edid.Length
  }
}

# ---------------------------------------------------------------- 1. EDID
$edidFiles = @()
$edidIndex = @()
try {
  $displayRoot = 'HKLM:\SYSTEM\CurrentControlSet\Enum\DISPLAY'
  $keys = @()
  if (Test-Path $displayRoot) {
    $keys = Get-ChildItem $displayRoot | ForEach-Object { Get-ChildItem $_.PSPath }
  }
  foreach ($key in $keys) {
    $paramPath = Join-Path $key.PSPath 'Device Parameters'
    if (-not (Test-Path $paramPath)) { continue }
    $props = Get-ItemProperty -Path $paramPath
    if (-not ($props.PSObject.Properties.Name -contains 'EDID')) { continue }
    $raw = [byte[]]$props.EDID
    $summary = Get-EdidSummary $raw
    if ($null -eq $summary) { continue }
    $instance = $key.Name -replace '^HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Enum\\', ''
    $base = 'edid-{0}{1}-{2}' -f $summary.manufacturer, $summary.product_code, (Get-ShortHash $instance)
    $data = if ($IncludeSerial) { $raw } else { Protect-Edid $raw }
    Write-BinFile ($base + '.bin') $data
    $hexLines = for ($i = 0; $i -lt $data.Length; $i += 16) {
      $chunk = $data[$i..([Math]::Min($i + 15, $data.Length - 1))]
      ('{0:x4}: {1}' -f $i, (($chunk | ForEach-Object { $_.ToString('x2') }) -join ' '))
    }
    Write-TextFile ($base + '.hex.txt') (($hexLines -join "`n") + "`n")
    $edidFiles += ($base + '.bin'), ($base + '.hex.txt')
    $edidIndex += [ordered]@{
      file = ($base + '.bin'); device_id = ($instance -replace '\\[^\\]+$', '') + '\<instance:' + (Get-ShortHash $instance) + '>'
      serial_scrubbed = (-not $IncludeSerial); summary = $summary
    }
  }
  if ($edidIndex.Count -gt 0) {
    Write-TextFile 'edid-index.json' ((ConvertTo-Json $edidIndex -Depth 6) + "`n")
    $edidFiles += 'edid-index.json'
    Add-Item 'monitor EDID' 'Registry Enum\DISPLAY\*\*\Device Parameters\EDID (cached copy kept by Windows)' 'ok' `
      ('Serial scrubbed: {0}' -f (-not $IncludeSerial)) $edidFiles $edidIndex.Count
  } else {
    Add-Item 'monitor EDID' 'Registry Enum\DISPLAY' 'empty' 'No EDID found in the registry' @() 0
  }
} catch {
  Add-Item 'monitor EDID' 'Registry Enum\DISPLAY' 'error' $_.Exception.Message @() 0
}

# ---------------------------------------------------------------- 2. Connection type
try {
  $conn = @(Get-CimInstance -Namespace 'root\wmi' -ClassName WmiMonitorConnectionParams)
  $rows = foreach ($c in $conn) {
    $tech = [string][int64]$c.VideoOutputTechnology
    if ($c.VideoOutputTechnology -eq 2147483648 -or $tech -eq '-2147483648') { $tech = '2147483648' }
    $name = $OutputTechnology[$tech]
    if (-not $name) { $name = 'Unknown' }
    [ordered]@{
      monitor = ($c.InstanceName -replace '_\d+$', '' -replace '\\[^\\]+$', '') + '\<instance:' + (Get-ShortHash $c.InstanceName) + '>'
      active = [bool]$c.Active
      video_output_technology = [int64]$c.VideoOutputTechnology
      connection_type = $name
    }
  }
  Write-TextFile 'connection.json' ((ConvertTo-Json @($rows) -Depth 4) + "`n")
  Add-Item 'connection type' 'WMI root\wmi WmiMonitorConnectionParams' $(if ($conn.Count -gt 0) { 'ok' } else { 'empty' }) `
    'Reports the physical connector family only, not HDMI version or link rate' @('connection.json') $conn.Count
} catch {
  Add-Item 'connection type' 'WMI root\wmi WmiMonitorConnectionParams' 'error' $_.Exception.Message @() 0
}

# ---------------------------------------------------------------- 3. Video mode
try {
  $vc = @(Get-CimInstance -ClassName Win32_VideoController)
  $rows = foreach ($v in $vc) {
    [ordered]@{
      adapter = $v.Name
      width = $v.CurrentHorizontalResolution
      height = $v.CurrentVerticalResolution
      refresh_hz = $v.CurrentRefreshRate
      bits_per_pixel = $v.CurrentBitsPerPixel
      driver_version = $v.DriverVersion
      driver_date = if ($v.DriverDate) { ConvertTo-IsoUtc $v.DriverDate } else { $null }
      status = $v.Status
    }
  }
  Write-TextFile 'video-mode.json' ((ConvertTo-Json @($rows) -Depth 4) + "`n")
  Add-Item 'current video mode' 'CIM Win32_VideoController' $(if ($vc.Count -gt 0) { 'ok' } else { 'empty' }) `
    'Snapshot at capture time only; mode change history is not recorded by Windows' @('video-mode.json') $vc.Count
} catch {
  Add-Item 'current video mode' 'CIM Win32_VideoController' 'error' $_.Exception.Message @() 0
}

# ---------------------------------------------------------------- 4. Events
$since = $StartedAt.AddDays(-$Days)
foreach ($src in $EventSources) {
  $label = 'events: ' + $src.Name
  $method = 'Get-WinEvent log "{0}", provider {1}, last {2} days' -f $src.Log, $src.Provider, $Days
  try {
    $logName = $src.Log
    if ($logName.Contains('*')) {
      # The channel name differs between Windows builds, so resolve it from the installed logs.
      $logName = @(Get-WinEvent -ListLog $logName -ErrorAction Stop | ForEach-Object { $_.LogName })
    }
    $filter = @{ LogName = $logName; ProviderName = $src.Provider; StartTime = $since.ToLocalTime() }
    if ($src.Ids.Count -gt 0) { $filter.Id = $src.Ids }
    $found = @(Get-WinEvent -FilterHashtable $filter -ErrorAction Stop)
  } catch {
    if ($_.FullyQualifiedErrorId -like 'NoMatchingEventsFound*') { $found = @() }
    else {
      Add-Item $label $method 'unavailable' ($_.Exception.Message + ' (try an administrator prompt, or the log is disabled)') @() 0
      continue
    }
  }
  $rows = New-Object System.Collections.ArrayList
  foreach ($e in $found) {
    $message = Protect-Text ([string]$e.Message)
    if ($src.MatchText -and $message -notlike ('*' + $src.MatchText + '*')) { continue }
    [void]$rows.Add([ordered]@{
        time_utc = ConvertTo-IsoUtc $e.TimeCreated
        log = $e.LogName; provider = $e.ProviderName; event_id = $e.Id; level = $e.LevelDisplayName
        message = $message
      })
  }
  $ordered = @($rows | Sort-Object { $_.time_utc } | Select-Object -First $MaxEventsPerSource)
  $file = 'events-' + $src.Name + '.json'
  Write-TextFile $file ((ConvertTo-Json $ordered -Depth 4) + "`n")
  $detail = $src.Meaning
  if ($rows.Count -gt $MaxEventsPerSource) { $detail += ('; truncated to the oldest {0} of {1}' -f $MaxEventsPerSource, $rows.Count) }
  Add-Item $label $method $(if ($ordered.Count -gt 0) { 'ok' } else { 'empty' }) $detail @($file) $ordered.Count
}

# ---------------------------------------------------------------- Manifest
$os = $null
try { $os = Get-CimInstance -ClassName Win32_OperatingSystem } catch { }
$elevated = $false
try {
  $principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
  $elevated = $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
} catch { }

$manifest = [ordered]@{
  schema_version = $SchemaVersion
  tool = 'Collect-HdmiLogs.ps1'
  tool_version = $ToolVersion
  data_origin = 'Real (captured on a Windows PC)'
  captured_at_utc = ConvertTo-IsoUtc $StartedAt
  event_window_days = $Days
  host = [ordered]@{
    os = if ($os) { $os.Caption } else { $null }
    os_build = if ($os) { $os.BuildNumber } else { $null }
    powershell = $PSVersionTable.PSVersion.ToString()
    elevated = $elevated
    time_zone_offset_minutes = [int][System.TimeZoneInfo]::Local.GetUtcOffset($StartedAt).TotalMinutes
  }
  scrubbing = [ordered]@{
    edid_serial_removed = (-not $IncludeSerial)
    host_and_user_names_removed = (-not $KeepHostInfo)
  }
  items = $Items
  not_collectable = @(
    'HPD timing (only device arrival/removal events as an approximation)',
    'EDID read failures',
    'HDCP state',
    'FRL training result, SCDC lane lock, CED counters',
    '5V power and clock detect',
    'Sink firmware, cable certification, symptoms (user input)'
  )
}
Write-TextFile 'manifest.json' ((ConvertTo-Json $manifest -Depth 8) + "`n")

Write-Host ('Saved to {0}' -f $StampDir)
foreach ($item in $Items) {
  Write-Host ('  [{0}] {1} ({2})' -f $item.status, $item.source, $item.count)
}
