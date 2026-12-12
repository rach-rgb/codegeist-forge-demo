<#
.SYNOPSIS
  Turns a capture folder of Collect-HdmiLogs.ps1 into the log format the app reads.

.DESCRIPTION
  Writes jira-log.txt into the capture folder and copies it to the clipboard, ready to paste
  into a Jira issue. Only fixed event names are written; Windows event messages are not copied.
  Works on Windows PowerShell 5.1 and PowerShell 7.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\ConvertTo-AppLog.ps1 -CaptureDir .\hdmi-capture\20260101-000000Z
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$CaptureDir,
  [int]$Minutes = 30,
  [string]$Symptom = ''
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$HdmiConnector = 5
$ExternalConnectors = @(5, 10)   # HDMI, external DisplayPort (also USB-C to HDMI adapters)
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$Invariant = [System.Globalization.CultureInfo]::InvariantCulture

function Read-CaptureJson([string]$Name) {
  $path = Join-Path $CaptureDir $Name
  if (-not (Test-Path $path)) { return @() }
  # Windows PowerShell 5.1 returns a JSON array as one object, so unroll it.
  return @(Get-Content $path -Raw -Encoding UTF8 | ConvertFrom-Json | ForEach-Object { $_ })
}

# PowerShell 7 already turns ISO strings into DateTime values.
function ConvertTo-Utc($Value) {
  if ($Value -is [DateTime]) { return $Value.ToUniversalTime() }
  return [DateTimeOffset]::Parse([string]$Value, $Invariant).UtcDateTime
}

function Get-MonitorCode([string]$DeviceId) {
  if ($DeviceId -match '^DISPLAY\\([^\\]+)\\') { return $Matches[1] }
  return $null
}

$manifest = Read-CaptureJson 'manifest.json' | Select-Object -First 1
if (-not $manifest) { throw "No manifest.json in $CaptureDir" }
$capturedAt = ConvertTo-Utc $manifest.captured_at_utc
$since = $capturedAt.AddMinutes(-$Minutes)

$active = @(Read-CaptureJson 'connection.json' | Where-Object { $_.active })
$external = @($active | Where-Object { $ExternalConnectors -contains [long]$_.video_output_technology })

# ---------------------------------------------------------------- Header lines
$header = '# capture=pc-windows'
if (@($external | Where-Object { [long]$_.video_output_technology -eq $HdmiConnector }).Count -gt 0) {
  $header += ' port=HDMI'
}
$cleanSymptom = ($Symptom -replace '["\r\n]', ' ').Trim()
if ($cleanSymptom) { $header += ' symptom="' + $cleanSymptom + '"' }
$lines = New-Object System.Collections.ArrayList
[void]$lines.Add($header)

if ($external.Count -gt 0) {
  $code = Get-MonitorCode ([string]$external[0].monitor)
  $edid = Read-CaptureJson 'edid-index.json' |
    Where-Object { (Get-MonitorCode ([string]$_.device_id)) -eq $code } |
    Sort-Object { $_.summary.length_bytes } -Descending |
    Select-Object -First 1
  if ($edid) {
    $bytes = [System.IO.File]::ReadAllBytes((Join-Path $CaptureDir $edid.file))
    [void]$lines.Add('# edid=' + (($bytes | ForEach-Object { $_.ToString('x2') }) -join ''))
  }
}

# ---------------------------------------------------------------- Event lines
$events = New-Object System.Collections.ArrayList
function Add-AppEvent([DateTime]$TimeUtc, [string]$Text) {
  if ($TimeUtc -lt $since -or $TimeUtc -gt $capturedAt) { return }
  [void]$events.Add([pscustomobject]@{ time = $TimeUtc; text = $Text })
}

foreach ($e in Read-CaptureJson 'events-power.json') {
  if ($e.event_id -eq 107) { Add-AppEvent (ConvertTo-Utc $e.time_utc) 'SRC RESUME' }
}
foreach ($e in Read-CaptureJson 'events-pnp.json') {
  # Monitor devices only: "Device DISPLAY\<code>\...", not adapters such as ROOT\BasicDisplay.
  if ([string]$e.message -notmatch '^Device DISPLAY\\') { continue }
  if ($e.event_id -eq 410) { Add-AppEvent (ConvertTo-Utc $e.time_utc) 'SNK HPD state=HIGH' }
  if ($e.event_id -eq 420) { Add-AppEvent (ConvertTo-Utc $e.time_utc) 'SNK HPD state=LOW' }
}
foreach ($e in Read-CaptureJson 'events-display-driver.json') {
  if ($e.event_id -eq 4101) { Add-AppEvent (ConvertTo-Utc $e.time_utc) 'SRC ERROR code=DISPLAY_DRIVER_RESET' }
}

# The video mode is a snapshot per graphics adapter, so it names a mode only when the
# external monitor is the one active display.
if ($external.Count -gt 0) {
  $video = 'SRC VIDEO state=ON'
  $mode = Read-CaptureJson 'video-mode.json' | Where-Object { $_.width -and $_.height -and $_.refresh_hz } |
    Select-Object -First 1
  if ($active.Count -eq 1 -and $mode) {
    $video += ' mode={0}x{1}@{2}' -f $mode.width, $mode.height, $mode.refresh_hz
  }
  Add-AppEvent $capturedAt $video
}

foreach ($event in @($events | Sort-Object time)) {
  [void]$lines.Add($event.time.ToLocalTime().ToString('HH:mm:ss.fff', $Invariant) + ' ' + $event.text)
}

$text = ($lines -join "`n") + "`n"
$outFile = Join-Path $CaptureDir 'jira-log.txt'
[System.IO.File]::WriteAllText($outFile, $text, $Utf8NoBom)

$copied = $true
try { Set-Clipboard -Value $text } catch { $copied = $false }

if ($external.Count -eq 0) {
  Write-Warning 'No external HDMI or DisplayPort monitor is active, so the log has no display information.'
}
Write-Host ('{0} event(s) from the last {1} minutes written to {2}' -f $events.Count, $Minutes, $outFile)
if ($copied) { Write-Host 'Copied to the clipboard. Paste it into the Jira issue description.' }
