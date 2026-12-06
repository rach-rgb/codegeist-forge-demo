#!/usr/bin/env bash
# Collects the HDMI-related evidence that Linux (DRM/KMS) actually exposes, as raw files plus a manifest.
#
# Collected (when present on this machine):
#   - Connector state and EDID from /sys/class/drm/*: status, enabled, dpms, modes, EDID (.bin and .hex)
#   - Kernel log lines about HPD, hotplug, EDID and display drivers (dmesg, journalctl -k)
#   - drm.debug setting (needed for detailed HPD/EDID lines)
#   - HDCP "Content Protection" property (only if modetest or drm_info is installed)
#   - DMI model, GPU, kernel and driver versions, uptime and approximate boot time
#   - Optional guided mode (--watch SECONDS): records connector changes while you plug/unplug HDMI
#
# NOT collectable this way: FRL training result, SCDC lane lock, CED counters, 5V power and
# clock detect, sink firmware, cable certification, symptoms (user input). See README.md.
#
# Personal data is scrubbed by default: EDID serial number (bytes 12-15 and the serial-number
# descriptor), host name, user name, MAC-like strings and "serial ..." values in log text.
#
# Read-only: nothing is installed or changed. Root is not required, but dmesg may be restricted
# (kernel.dmesg_restrict=1); the script then falls back to journalctl -k, which needs the
# systemd-journal group or root.
#
# Usage: collect-hdmi-logs.sh [--out DIR] [--days N] [--watch SECONDS]
#                             [--include-serial] [--keep-host-info] [--drm-dir DIR] [-h]

set -u
export LC_ALL=C

TOOL_NAME='collect-hdmi-logs.sh'
TOOL_VERSION='1.0.0'
SCHEMA_VERSION=1
MAX_LOG_LINES=2000
MAX_MODES=64
DRM_DEBUG_KMS_BIT=4
KERNEL_LOG_PATTERN='drm|hdmi|hpd|edid|i915|amdgpu|nouveau|nvidia|radeon|displayport|hdcp|link training|connector'

OUT_DIR="$PWD/hdmi-capture"
DAYS=7
WATCH_SECONDS=0
INCLUDE_SERIAL=0
KEEP_HOST_INFO=0
DRM_DIR=/sys/class/drm

usage() {
  sed -n '/^# Usage:/,/^$/p' "$0" | sed 's/^# \{0,1\}//'
}

while [ $# -gt 0 ]; do
  case $1 in
    --out) OUT_DIR=${2:?--out needs a directory}; shift 2 ;;
    --days) DAYS=${2:?--days needs a number}; shift 2 ;;
    --watch) WATCH_SECONDS=${2:?--watch needs seconds}; shift 2 ;;
    --include-serial) INCLUDE_SERIAL=1; shift ;;
    --keep-host-info) KEEP_HOST_INFO=1; shift ;;
    --drm-dir) DRM_DIR=${2:?--drm-dir needs a directory}; shift 2 ;;
    -h | --help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

case $DAYS$WATCH_SECONDS in
  *[!0-9]*) echo '--days and --watch must be whole numbers' >&2; exit 2 ;;
esac

now_utc_ms() { date -u +%Y-%m-%dT%H:%M:%S.%3NZ; }

STARTED_EPOCH=$(date -u +%s)
STAMP=$(date -u -d "@$STARTED_EPOCH" +%Y%m%d-%H%M%S)Z
STAMP_DIR="$OUT_DIR/$STAMP"
mkdir -p "$STAMP_DIR" || { echo "Cannot create $STAMP_DIR" >&2; exit 1; }

ITEMS=''
ITEM_COUNT=0

# ---------------------------------------------------------------- helpers

# JSON-encodes one single-line value.
jstr() {
  printf '%s' "$1" | tr -d '\r\n' | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' -e 's/\t/\\t/g' -e 's/[[:cntrl:]]//g' |
    { printf '"'; cat; printf '"'; }
}

sha256_of() {
  if command -v sha256sum > /dev/null 2>&1; then sha256sum -- "$1" | cut -d' ' -f1
  else shasum -a 256 -- "$1" | cut -d' ' -f1; fi
}

short_hash() { printf '%s' "$1" | sha256_stdin | cut -c1-6; }

sha256_stdin() {
  if command -v sha256sum > /dev/null 2>&1; then sha256sum; else shasum -a 256; fi
}

# add_item SOURCE METHOD STATUS DETAIL COUNT [FILE...]
add_item() {
  local source=$1 method=$2 status=$3 detail=$4 count=$5 files='' f
  shift 5
  for f in "$@"; do
    [ -n "$files" ] && files+=','
    files+="
        {\"name\": $(jstr "$f"), \"sha256\": \"$(sha256_of "$STAMP_DIR/$f")\"}"
  done
  [ "$ITEM_COUNT" -gt 0 ] && ITEMS+=','
  ITEMS+="
    {
      \"source\": $(jstr "$source"),
      \"how_captured\": $(jstr "$method"),
      \"status\": $(jstr "$status"),
      \"detail\": $(jstr "$detail"),
      \"count\": $count,
      \"files\": [$files]
    }"
  ITEM_COUNT=$((ITEM_COUNT + 1))
}

regex_escape() { printf '%s' "$1" | sed 's/[][\.*^$/+?(){}|]/\\&/g'; }

SCRUB_ARGS=(-E -e 's/([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}/<mac>/g'
  -e 's/(serial[A-Za-z_ ]*[=:] *)[^ ,]+/\1<serial>/Ig')
if [ "$KEEP_HOST_INFO" -eq 0 ]; then
  for pair in "$(hostname 2> /dev/null || true)|<host>" "$(id -un 2> /dev/null || true)|<user>" "${SUDO_USER:-}|<user>"; do
    name=${pair%%|*}
    label=${pair#*|}
    # Names shorter than 3 characters, and "root", are skipped to avoid mangling kernel text.
    if [ "${#name}" -ge 3 ] && [ "$name" != root ] && [ "$name" != localhost ]; then
      SCRUB_ARGS+=(-e "s/$(regex_escape "$name")/$label/Ig")
    fi
  done
fi
scrub_text() { sed "${SCRUB_ARGS[@]}"; }

read_line() { head -n 1 "$1" 2> /dev/null | tr -d '\r' || true; }

# ---------------------------------------------------------------- EDID helpers

EDID_BYTES=()

read_bytes() { mapfile -t EDID_BYTES < <(od -An -v -tu1 -w1 -- "$1" | tr -d ' '); }

write_bytes() {
  local out=$1 fmt='' b h
  shift
  for b in "$@"; do printf -v h '\\x%02x' "$b"; fmt+=$h; done
  # shellcheck disable=SC2059
  printf "$fmt" > "$out"
}

write_hex() {
  local out=$1 i j line n
  shift
  local -a arr=("$@")
  n=${#arr[@]}
  : > "$out"
  for ((i = 0; i < n; i += 16)); do
    line=$(printf '%04x:' "$i")
    for ((j = i; j < i + 16 && j < n; j++)); do line+=$(printf ' %02x' "${arr[j]}"); done
    printf '%s\n' "$line" >> "$out"
  done
}

# Zeroes the serial number and the serial-number text descriptor, then fixes every 128-byte block checksum.
protect_edid() {
  local i start sum block text=(83 67 82 85 66 66 69 68)
  [ "${#EDID_BYTES[@]}" -ge 128 ] || return 0
  for i in 12 13 14 15; do EDID_BYTES[i]=0; done
  for start in 54 72 90 108; do
    if [ "${EDID_BYTES[start]}" -eq 0 ] && [ "${EDID_BYTES[start + 1]}" -eq 0 ] &&
      [ "${EDID_BYTES[start + 2]}" -eq 0 ] && [ "${EDID_BYTES[start + 3]}" -eq 255 ]; then
      for ((i = 0; i < 13; i++)); do
        if [ "$i" -lt "${#text[@]}" ]; then EDID_BYTES[start + 5 + i]=${text[i]}
        elif [ "$i" -eq "${#text[@]}" ]; then EDID_BYTES[start + 5 + i]=10
        else EDID_BYTES[start + 5 + i]=32; fi
      done
    fi
  done
  for ((block = 0; block < ${#EDID_BYTES[@]} / 128; block++)); do
    sum=0
    for ((i = 0; i < 127; i++)); do sum=$((sum + EDID_BYTES[block * 128 + i])); done
    EDID_BYTES[block * 128 + 127]=$(((256 - sum % 256) % 256))
  done
}

# shellcheck disable=SC2059
byte_char() { printf "\\x$(printf '%02x' "$1")"; }

# Prints a JSON object describing the EDID held in EDID_BYTES.
edid_summary_json() {
  local id maker='' sh code product year name='' start i c header_ok=false
  local b=("${EDID_BYTES[@]}")
  id=$((b[8] * 256 + b[9]))
  for sh in 10 5 0; do
    code=$(((id >> sh) & 31))
    maker+=$(byte_char $((64 + code)))
  done
  product=$(printf '%04X' $((b[11] * 256 + b[10])))
  year=$((1990 + b[17]))
  for start in 54 72 90 108; do
    if [ "${b[start]}" -eq 0 ] && [ "${b[start + 1]}" -eq 0 ] && [ "${b[start + 2]}" -eq 0 ] && [ "${b[start + 3]}" -eq 252 ]; then
      for ((i = 5; i < 18; i++)); do
        c=${b[start + i]}
        if [ "$c" -eq 10 ] || [ "$c" -lt 32 ]; then break; fi
        name+=$(byte_char "$c")
      done
    fi
  done
  if [ "${b[0]}" -eq 0 ] && [ "${b[1]}" -eq 255 ] && [ "${b[7]}" -eq 0 ]; then header_ok=true; fi
  printf '{"manufacturer": %s, "product_code": "%s", "monitor_name": %s, "manufacture_year": %d, "edid_version": "%d.%d", "extension_blocks": %d, "length_bytes": %d, "header_ok": %s}' \
    "$(jstr "$maker")" "$product" "$(jstr "$name")" "$year" "${b[18]}" "${b[19]}" "${b[126]}" "${#b[@]}" "$header_ok"
}

# ---------------------------------------------------------------- 1. Connectors and EDID
CONNECTORS_JSON=''
EDID_INDEX_JSON=''
EDID_FILES=()
EDID_COUNT=0
CONN_COUNT=0
HDMI_COUNT=0

for dir in "$DRM_DIR"/card*-*; do
  [ -d "$dir" ] || continue
  base=${dir##*/}
  card=${base%%-*}
  name=${base#*-}
  case $name in HDMI*) HDMI_COUNT=$((HDMI_COUNT + 1)) ;; esac
  status=$(read_line "$dir/status")
  enabled=$(read_line "$dir/enabled")
  dpms=$(read_line "$dir/dpms")
  edid_size=0
  [ -r "$dir/edid" ] && edid_size=$(wc -c < "$dir/edid" 2> /dev/null | tr -d ' ')
  modes_json=''
  mode_count=0
  if [ -r "$dir/modes" ]; then
    while IFS= read -r mode; do
      [ -n "$mode" ] || continue
      mode_count=$((mode_count + 1))
      if [ "$mode_count" -le "$MAX_MODES" ]; then
        [ -n "$modes_json" ] && modes_json+=', '
        modes_json+=$(jstr "$mode")
      fi
    done < "$dir/modes"
  fi
  [ "$CONN_COUNT" -gt 0 ] && CONNECTORS_JSON+=','
  CONNECTORS_JSON+="
  {\"connector\": $(jstr "$name"), \"card\": $(jstr "$card"), \"status\": $(jstr "$status"), \"enabled\": $(jstr "$enabled"), \"dpms\": $(jstr "$dpms"), \"edid_bytes\": ${edid_size:-0}, \"mode_count\": $mode_count, \"modes\": [$modes_json]}"
  CONN_COUNT=$((CONN_COUNT + 1))

  if [ "${edid_size:-0}" -ge 128 ]; then
    read_bytes "$dir/edid"
    if [ "${#EDID_BYTES[@]}" -ge 128 ]; then
      if [ "$INCLUDE_SERIAL" -eq 0 ]; then protect_edid; fi
      summary=$(edid_summary_json)
      maker=$(printf '%s' "$summary" | sed -E 's/^\{"manufacturer": "([^"]*)".*/\1/')
      prod=$(printf '%s' "$summary" | sed -E 's/.*"product_code": "([^"]*)".*/\1/')
      stem="edid-${card}-${name}-${maker}${prod}-$(short_hash "$card-$name")"
      write_bytes "$STAMP_DIR/$stem.bin" "${EDID_BYTES[@]}"
      write_hex "$STAMP_DIR/$stem.hex.txt" "${EDID_BYTES[@]}"
      EDID_FILES+=("$stem.bin" "$stem.hex.txt")
      [ "$EDID_COUNT" -gt 0 ] && EDID_INDEX_JSON+=','
      serial_scrubbed=true
      [ "$INCLUDE_SERIAL" -eq 1 ] && serial_scrubbed=false
      EDID_INDEX_JSON+="
  {\"file\": $(jstr "$stem.bin"), \"connector\": $(jstr "$name"), \"serial_scrubbed\": $serial_scrubbed, \"summary\": $summary}"
      EDID_COUNT=$((EDID_COUNT + 1))
    fi
  fi
done

if [ "$CONN_COUNT" -gt 0 ]; then
  printf '[%s\n]\n' "$CONNECTORS_JSON" > "$STAMP_DIR/connectors.json"
  add_item 'connectors' "sysfs $DRM_DIR/card*-*/{status,enabled,dpms,modes}" ok \
    "$HDMI_COUNT HDMI connector(s) among $CONN_COUNT; status is the kernel's current view only" "$CONN_COUNT" connectors.json
else
  add_item 'connectors' "sysfs $DRM_DIR" empty \
    'No DRM connectors found (WSL, a VM or a container has none)' 0
fi

if [ "$EDID_COUNT" -gt 0 ]; then
  printf '[%s\n]\n' "$EDID_INDEX_JSON" > "$STAMP_DIR/edid-index.json"
  EDID_FILES+=(edid-index.json)
  add_item 'monitor EDID' "sysfs $DRM_DIR/card*-*/edid (kernel's cached copy)" ok \
    "Serial scrubbed: $([ "$INCLUDE_SERIAL" -eq 0 ] && echo true || echo false)" "$EDID_COUNT" "${EDID_FILES[@]}"
else
  add_item 'monitor EDID' "sysfs $DRM_DIR/card*-*/edid" empty \
    'No connector currently exposes an EDID (nothing connected, or EDID read failed)' 0
fi

# ---------------------------------------------------------------- 2. drm.debug
DRM_DEBUG_VALUE=''
if [ -r /sys/module/drm/parameters/debug ]; then
  DRM_DEBUG_VALUE=$(read_line /sys/module/drm/parameters/debug)
fi
if [ -n "$DRM_DEBUG_VALUE" ]; then
  kms_on=false
  if [ $((DRM_DEBUG_VALUE & DRM_DEBUG_KMS_BIT)) -ne 0 ] 2> /dev/null; then kms_on=true; fi
  printf '{"drm_debug": %s, "kms_messages_enabled": %s, "cmdline_drm_params": %s}\n' \
    "$(jstr "$DRM_DEBUG_VALUE")" "$kms_on" \
    "$(jstr "$(grep -oE '(^| )(drm[^ ]*|video=[^ ]*|nomodeset|i915[^ ]*|amdgpu[^ ]*)' /proc/cmdline 2> /dev/null | tr '\n' ' ')")" \
    > "$STAMP_DIR/drm-debug.json"
  add_item 'drm.debug setting' '/sys/module/drm/parameters/debug and /proc/cmdline' ok \
    "kms_messages_enabled=$kms_on; HPD/EDID lines in the kernel log are far more detailed when it is true (see README)" 1 drm-debug.json
else
  add_item 'drm.debug setting' '/sys/module/drm/parameters/debug' unavailable 'drm module parameter not readable' 0
fi

# ---------------------------------------------------------------- 3. Kernel log
# Reads a log on stdin, keeps the display-related lines, scrubs them and records the item.
kernel_log_item() {
  local label=$1 method=$2 file=$3 filtered count
  filtered=$(grep -iE "$KERNEL_LOG_PATTERN" | scrub_text | head -n "$MAX_LOG_LINES")
  if [ -z "$filtered" ]; then
    add_item "$label" "$method" empty 'Log readable but no display-related lines' 0
    return
  fi
  printf '%s\n' "$filtered" > "$STAMP_DIR/$file"
  count=$(wc -l < "$STAMP_DIR/$file" | tr -d ' ')
  add_item "$label" "$method" ok "Lines matching the display filter, max $MAX_LOG_LINES" "$count" "$file"
}

DMESG_RAW=$(dmesg 2>&1)
if [ -n "$DMESG_RAW" ] && ! printf '%s' "$DMESG_RAW" | head -n 1 | grep -qiE 'not permitted|denied|cannot|read kernel buffer failed'; then
  kernel_log_item 'kernel log: dmesg' 'dmesg (seconds since boot)' dmesg-hdmi.txt <<< "$DMESG_RAW"
else
  add_item 'kernel log: dmesg' 'dmesg' unavailable \
    'dmesg is restricted (kernel.dmesg_restrict=1); run as root or use the journalctl source' 0
fi

JOURNAL_RAW=''
if command -v journalctl > /dev/null 2>&1; then
  JOURNAL_RAW=$(TZ=UTC journalctl -k --no-pager -o short-iso-precise --since "$DAYS days ago" 2> /dev/null ||
    TZ=UTC journalctl -k --no-pager -o short-iso --since "$DAYS days ago" 2> /dev/null || true)
fi
if [ -n "$JOURNAL_RAW" ] && ! printf '%s' "$JOURNAL_RAW" | head -n 1 | grep -q '^-- No entries'; then
  kernel_log_item 'kernel log: journal' "journalctl -k, last $DAYS days, UTC" journal-kernel-hdmi.txt <<< "$JOURNAL_RAW"
else
  add_item 'kernel log: journal' "journalctl -k, last $DAYS days" unavailable \
    'journalctl missing, empty, or not permitted (needs the systemd-journal group or root)' 0
fi

# ---------------------------------------------------------------- 4. HDCP property
HDCP_DONE=0
hdcp_out=''
if command -v modetest > /dev/null 2>&1; then
  hdcp_out=$(modetest -c 2> /dev/null | awk '
    /^[0-9]+\t[0-9]+\t(connected|disconnected|unknown)/ { conn = $0 }
    /(Content Protection|HDCP Content Type):/ { print conn; print; for (i = 0; i < 3 && (getline line) > 0; i++) print line }
  ' | scrub_text || true)
  hdcp_method='modetest -c (only the Content Protection lines)'
fi
if [ -z "$hdcp_out" ] && command -v drm_info > /dev/null 2>&1; then
  hdcp_out=$(drm_info 2> /dev/null | grep -iE -B2 -A4 'Content Protection|HDCP Content Type' | scrub_text || true)
  hdcp_method='drm_info (only the Content Protection lines)'
fi
if [ -n "$hdcp_out" ]; then
  printf '%s\n' "$hdcp_out" > "$STAMP_DIR/hdcp-property.txt"
  add_item 'HDCP property' "$hdcp_method" ok \
    'Shows whether HDCP is undesired/desired/enabled, not the authentication steps' 1 hdcp-property.txt
  HDCP_DONE=1
fi
if [ "$HDCP_DONE" -eq 0 ]; then
  add_item 'HDCP property' 'modetest / drm_info' unavailable \
    'Neither tool is installed, no connector exposes the property, or the DRM device is not readable' 0
fi

# ---------------------------------------------------------------- 5. System info
uptime_s=$(cut -d. -f1 /proc/uptime 2> /dev/null || echo 0)
boot_epoch=$((STARTED_EPOCH - uptime_s))
dmi() { read_line "/sys/class/dmi/id/$1"; }

gpu_json=''
gpu_count=0
if command -v lspci > /dev/null 2>&1; then
  while IFS= read -r line; do
    [ -n "$line" ] || continue
    [ "$gpu_count" -gt 0 ] && gpu_json+=', '
    gpu_json+=$(jstr "$(printf '%s' "$line" | scrub_text)")
    gpu_count=$((gpu_count + 1))
  done < <(lspci -nn 2> /dev/null | grep -iE 'vga|3d controller|display controller')
fi
drivers_json=''
driver_count=0
for dir in "$DRM_DIR"/card[0-9]*; do
  [ -d "$dir/device" ] || continue
  case ${dir##*/} in *-*) continue ;; esac
  drv=$(basename "$(readlink "$dir/device/driver" 2> /dev/null)" 2> /dev/null)
  [ "$driver_count" -gt 0 ] && drivers_json+=', '
  drivers_json+="{\"card\": $(jstr "${dir##*/}"), \"pci_vendor\": $(jstr "$(read_line "$dir/device/vendor")"), \"pci_device\": $(jstr "$(read_line "$dir/device/device")"), \"driver\": $(jstr "$drv"), \"module_version\": $(jstr "$(read_line "/sys/module/$drv/version")")}"
  driver_count=$((driver_count + 1))
done
os_name=$(. /etc/os-release 2> /dev/null && printf '%s' "${PRETTY_NAME:-}")
cat > "$STAMP_DIR/system.json" << JSON
{
  "dmi": {
    "sys_vendor": $(jstr "$(dmi sys_vendor)"),
    "product_name": $(jstr "$(dmi product_name)"),
    "product_version": $(jstr "$(dmi product_version)"),
    "board_name": $(jstr "$(dmi board_name)"),
    "bios_version": $(jstr "$(dmi bios_version)"),
    "bios_date": $(jstr "$(dmi bios_date)")
  },
  "gpu_lspci": [$gpu_json],
  "drm_cards": [$drivers_json],
  "kernel_release": $(jstr "$(uname -r)"),
  "architecture": $(jstr "$(uname -m)"),
  "os": $(jstr "$os_name"),
  "uptime_seconds": $uptime_s,
  "boot_time_utc_approx": "$(date -u -d "@$boot_epoch" +%Y-%m-%dT%H:%M:%SZ)"
}
JSON
add_item 'system info' 'DMI sysfs (no serial numbers), lspci, sysfs driver links, uname, /proc/uptime' ok \
  'Use boot_time_utc_approx to place dmesg seconds-since-boot on a clock' 1 system.json

# ---------------------------------------------------------------- 6. Guided watch (optional)
if [ "$WATCH_SECONDS" -gt 0 ]; then
  echo "Watching for $WATCH_SECONDS s. Plug or unplug the HDMI cable now." >&2
  watch_files=()
  pids=()
  if [ -n "$(dmesg 2> /dev/null | head -n 1)" ]; then
    if dmesg --help 2>&1 | grep -q -- '--follow-new'; then
      timeout "$WATCH_SECONDS" dmesg -W 2> /dev/null | scrub_text > "$STAMP_DIR/watch-dmesg.txt" &
    else
      initial=$(dmesg | wc -l)
      timeout "$WATCH_SECONDS" dmesg -w 2> /dev/null | tail -n +"$((initial + 1))" | scrub_text > "$STAMP_DIR/watch-dmesg.txt" &
    fi
    pids+=($!)
    watch_files+=(watch-dmesg.txt)
  fi
  if command -v udevadm > /dev/null 2>&1; then
    timeout "$WATCH_SECONDS" udevadm monitor --kernel --subsystem-match=drm --property 2> /dev/null | scrub_text > "$STAMP_DIR/watch-udev.txt" &
    pids+=($!)
    watch_files+=(watch-udev.txt)
  fi
  : > "$STAMP_DIR/watch-status.log"
  declare -A last=()
  deadline=$((SECONDS + WATCH_SECONDS))
  change_count=0
  while [ "$SECONDS" -lt "$deadline" ]; do
    for dir in "$DRM_DIR"/card*-*; do
      [ -d "$dir" ] || continue
      key=${dir##*/}
      cur="$(read_line "$dir/status") $(read_line "$dir/enabled") $(read_line "$dir/modes")"
      if [ "${last[$key]-__unset__}" != "$cur" ]; then
        printf '%s %s status=%s enabled=%s first_mode=%s\n' "$(now_utc_ms)" "${key#*-}" \
          "$(read_line "$dir/status")" "$(read_line "$dir/enabled")" "$(read_line "$dir/modes")" >> "$STAMP_DIR/watch-status.log"
        [ "${last[$key]-__unset__}" != __unset__ ] && change_count=$((change_count + 1))
        last[$key]=$cur
      fi
    done
    sleep 0.2
  done
  if [ "${#pids[@]}" -gt 0 ]; then wait "${pids[@]}" 2> /dev/null; fi
  watch_files+=(watch-status.log)
  add_item 'guided watch' "polling connector status every 0.2 s, plus dmesg and udev monitor, for $WATCH_SECONDS s" ok \
    "First line per connector is the starting state; $change_count change(s) observed. Timestamps in watch-status.log are UTC; watch-dmesg.txt uses seconds since boot" \
    "$change_count" "${watch_files[@]}"
fi

# ---------------------------------------------------------------- Manifest
elevated=false
[ "$(id -u)" -eq 0 ] && elevated=true
scrub_serial=true
[ "$INCLUDE_SERIAL" -eq 1 ] && scrub_serial=false
scrub_host=true
[ "$KEEP_HOST_INFO" -eq 1 ] && scrub_host=false
cat > "$STAMP_DIR/manifest.json" << JSON
{
  "schema_version": $SCHEMA_VERSION,
  "tool": "$TOOL_NAME",
  "tool_version": "$TOOL_VERSION",
  "data_origin": "Real (captured on a Linux machine)",
  "captured_at_utc": "$(date -u -d "@$STARTED_EPOCH" +%Y-%m-%dT%H:%M:%SZ)",
  "event_window_days": $DAYS,
  "host": {
    "os": $(jstr "$os_name"),
    "kernel_release": $(jstr "$(uname -r)"),
    "elevated": $elevated,
    "bash": $(jstr "$BASH_VERSION"),
    "drm_connectors_present": $([ "$CONN_COUNT" -gt 0 ] && echo true || echo false)
  },
  "scrubbing": {
    "edid_serial_removed": $scrub_serial,
    "host_and_user_names_removed": $scrub_host,
    "mac_like_strings_and_serial_values_removed": true
  },
  "items": [$ITEMS
  ],
  "not_collectable": [
    "FRL training result, SCDC lane lock, CED counters",
    "5V power and clock detect",
    "HDCP authentication steps (only the Content Protection property, if exposed)",
    "Exact HPD timing unless drm.debug has KMS messages enabled or --watch was used",
    "Sink firmware, cable certification, symptoms (user input)"
  ]
}
JSON

echo "Saved to $STAMP_DIR"
if [ "$CONN_COUNT" -eq 0 ]; then
  echo '  No DRM connectors found (WSL or a VM?). Only system info and logs were saved.' >&2
fi
exit 0
