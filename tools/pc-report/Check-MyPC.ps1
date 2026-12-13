# Check-MyPC.ps1 - PC report for HDMI Log Analyzer ("Check my PC").
# Reads PC and display specs, the display EDID (serial number removed) and recent sleep and
# display driver events, copies a report in the app's log format to the clipboard and saves it
# as hdmi-report.txt next to this file. It changes no settings, needs no administrator rights
# and sends nothing over the network.
#
# Run it from a PowerShell window:
#   powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\Downloads\Check-MyPC.ps1"

if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') {
    Write-Host 'PowerShell is restricted by a security policy on this PC, so the report cannot be made.'
    Read-Host 'Press Enter to close'
    return
}

$ErrorActionPreference = 'SilentlyContinue'
$EventWindowHours = 24
$MaxEvents = 50
$EdidBlock = 128

function Get-HeaderValue([string]$v) {
    if (-not $v) { return '' }
    $v = ($v -replace '["#=]', '')
    $v = (($v -split '\s+' | Where-Object { $_ }) -join ' ')
    if ($v.Contains(' ')) { return '"' + $v + '"' }
    return $v
}

function Get-EdidName([byte[]]$e) {
    if ($e.Length -lt $EdidBlock) { return '' }
    foreach ($s in 54, 72, 90, 108) {
        if ($e[$s] -eq 0 -and $e[$s + 1] -eq 0 -and $e[$s + 2] -eq 0 -and $e[$s + 3] -eq 0xFC) {
            $text = ''
            foreach ($b in $e[($s + 5)..($s + 17)]) {
                if ($b -eq 0x0A) { break }
                $text += [char]$b
            }
            return $text.Trim()
        }
    }
    return ''
}

function Get-EdidProductId([byte[]]$e) {
    if ($e.Length -lt $EdidBlock) { return '' }
    $id = ($e[8] -shl 8) -bor $e[9]
    $maker = ([char](64 + (($id -shr 10) -band 31))).ToString() + ([char](64 + (($id -shr 5) -band 31))).ToString() + ([char](64 + ($id -band 31))).ToString()
    $code = ($e[11] -shl 8) -bor $e[10]
    return $maker + $code.ToString('X4')
}

function Get-ScrubbedEdid([byte[]]$edid) {
    $out = [byte[]]$edid.Clone()
    if ($out.Length -lt $EdidBlock) { return $out }
    foreach ($i in 12..15) { $out[$i] = 0 }
    $scrub = [System.Text.Encoding]::ASCII.GetBytes("SCRUBBED`n    ")
    # The serial number text (descriptor tag 0xFF) can sit in the base block or, as on many monitors,
    # in the detailed timing area of a CTA-861 extension block, so every 18-byte descriptor slot of
    # every block is checked.
    $slots = @()
    foreach ($s in 54, 72, 90, 108) { $slots += $s }
    for ($blk = $EdidBlock; $blk + $EdidBlock -le $out.Length; $blk += $EdidBlock) {
        if ($out[$blk] -ne 0x02) { continue }
        $d = [int]$out[$blk + 2]
        if ($d -lt 4) { continue }
        for ($p = $blk + $d; $p + 18 -le $blk + $EdidBlock - 1; $p += 18) { $slots += $p }
    }
    foreach ($s in $slots) {
        if ($out[$s] -eq 0 -and $out[$s + 1] -eq 0 -and $out[$s + 2] -eq 0 -and $out[$s + 3] -eq 0xFF) {
            for ($k = 0; $k -lt 13; $k++) { $out[$s + 5 + $k] = $scrub[$k] }
        }
    }
    # Fix the checksum byte of every 128-byte block.
    for ($blk = 0; $blk + $EdidBlock -le $out.Length; $blk += $EdidBlock) {
        $sum = 0
        for ($i = 0; $i -lt $EdidBlock - 1; $i++) { $sum += $out[$blk + $i] }
        $out[$blk + $EdidBlock - 1] = [byte]((256 - ($sum % 256)) % 256)
    }
    return $out
}

$portNames = @{ 4 = 'DVI'; 5 = 'HDMI'; 10 = 'DisplayPort' }

# Connected external displays: active monitors whose connector is HDMI, DisplayPort or DVI.
$displays = @()
foreach ($c in (Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorConnectionParams)) {
    if (-not $c.Active) { continue }
    $port = $portNames[[int]$c.VideoOutputTechnology]
    if (-not $port) { continue }
    $enumKey = ($c.InstanceName -replace '_\d+$', '')
    $edid = $null
    $reg = Get-ItemProperty -Path ("HKLM:\SYSTEM\CurrentControlSet\Enum\" + $enumKey + "\Device Parameters")
    if ($reg -and $reg.EDID) { $edid = [byte[]]$reg.EDID }
    $winName = ''
    $dev = Get-ItemProperty -Path ("HKLM:\SYSTEM\CurrentControlSet\Enum\" + $enumKey)
    if ($dev -and $dev.DeviceDesc) { $winName = (($dev.DeviceDesc -split ';')[-1]).Trim() }
    $displays += [pscustomobject]@{ Port = $port; EDID = $edid; WinName = $winName }
}

if ($displays.Count -eq 0) {
    Write-Host 'No connected HDMI, DisplayPort or DVI display was found.'
    Write-Host 'Connect the display, turn it on, and run this again.'
    Read-Host 'Press Enter to close'
    return
}

$pick = $displays[0]
if ($displays.Count -gt 1) {
    Write-Host 'Several displays are connected:'
    for ($i = 0; $i -lt $displays.Count; $i++) {
        $d = $displays[$i]
        $n = if ($d.EDID) { Get-EdidName $d.EDID } else { '' }
        if (-not $n) { $n = $d.WinName }
        Write-Host ("  {0}) {1} ({2})" -f ($i + 1), $n, $d.Port)
    }
    $answer = Read-Host 'Number of the display to check'
    $idx = 0
    if ([int]::TryParse($answer, [ref]$idx) -and $idx -ge 1 -and $idx -le $displays.Count) { $pick = $displays[$idx - 1] }
}

# Display fields.
$edidClean = $null
if ($pick.EDID -and $pick.EDID.Length -ge $EdidBlock) { $edidClean = Get-ScrubbedEdid $pick.EDID }
$name = ''
if ($edidClean) { $name = Get-EdidName $edidClean }
if (-not $name) { $name = $pick.WinName }
if (-not $name -and $edidClean) { $name = Get-EdidProductId $edidClean }

# PC fields.
$cs = Get-CimInstance Win32_ComputerSystem
$model = (($cs.Manufacturer, $cs.Model) -join ' ').Trim()
$cv = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
$osName = [string]$cv.ProductName
if ([int]$cv.CurrentBuild -ge 22000) { $osName = $osName -replace 'Windows 10', 'Windows 11' }
if ($cv.DisplayVersion) { $osName += ' ' + $cv.DisplayVersion }
if ($cv.CurrentBuild) { $osName += ' (build ' + $cv.CurrentBuild + ')' }
$gpu = Get-CimInstance Win32_VideoController | Where-Object { $_.CurrentHorizontalResolution -gt 0 } | Select-Object -First 1
$mode = ''
if ($gpu) {
    $mode = '{0}x{1}' -f $gpu.CurrentHorizontalResolution, $gpu.CurrentVerticalResolution
    if ($gpu.CurrentRefreshRate -gt 0) { $mode += '@' + $gpu.CurrentRefreshRate }
}

# Events: sleep resume (Kernel-Power 107) and display driver recovery (Display 4101), last day.
$now = Get-Date
$start = $now.AddHours(-$EventWindowHours)
$events = @()
foreach ($q in @(
        @{ Provider = 'Microsoft-Windows-Kernel-Power'; Id = 107; Line = 'SRC RESUME' },
        @{ Provider = 'Display'; Id = 4101; Line = 'SRC ERROR code=DISPLAY_DRIVER_RESET' })) {
    foreach ($e in (Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = $q.Provider; Id = $q.Id; StartTime = $start })) {
        if ($e.TimeCreated -le $now) { $events += [pscustomobject]@{ Time = $e.TimeCreated; Line = $q.Line } }
    }
}
$events = @($events | Sort-Object Time | Select-Object -Last $MaxEvents)

if (-not $edidClean -and $events.Count -eq 0) {
    Write-Host 'There is nothing to read for this display: no display details and no recent events.'
    Write-Host 'Make sure the display is on and connected, then run this again.'
    Read-Host 'Press Enter to close'
    return
}

# Build the report in the app's log format: one header line for the PC (source) and one for the
# display (sink), like the sample logs, then the EDID and the events.
function Get-HeaderLine([string]$first, $pairs) {
    $line = $first
    foreach ($kv in $pairs) {
        $v = Get-HeaderValue ([string]$kv[1])
        if ($v) { $line += ' ' + $kv[0] + '=' + $v }
    }
    return $line
}
$lines = @('# capture=pc-windows')
$sourceLine = Get-HeaderLine '#' @(@('source', $model), @('os', $osName), @('gpu', $gpu.Name), @('driver', $gpu.DriverVersion))
if ($sourceLine -ne '#') { $lines += $sourceLine }
$sinkLine = Get-HeaderLine '#' @(@('sink', $name), @('port', $pick.Port), @('mode', $mode))
if ($sinkLine -ne '#') { $lines += $sinkLine }
if ($edidClean) { $lines += '# edid=' + (($edidClean | ForEach-Object { $_.ToString('x2') }) -join '') }
foreach ($e in $events) { $lines += $e.Time.ToString('HH:mm:ss.fff') + ' ' + $e.Line }
$report = ($lines -join "`n") + "`n"

Write-Host $report
$copied = $false
try { Set-Clipboard -Value $report; $copied = $true } catch { }
$savedTo = ''
try {
    $dir = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }
    $savedTo = Join-Path $dir 'hdmi-report.txt'
    [System.IO.File]::WriteAllText($savedTo, $report, (New-Object System.Text.UTF8Encoding($false)))
} catch { $savedTo = '' }

if ($copied) { Write-Host 'The report is copied. Paste it into the app (Check my PC) and select Analyze.' }
else { Write-Host 'Could not copy automatically. Copy the text above.' }
if ($savedTo) { Write-Host ('The same text is saved at ' + $savedTo) }
Read-Host 'Press Enter to close'
