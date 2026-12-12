package main

import (
	"encoding/hex"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"
)

// The report is plain text in the app's log format: "# key=value" header lines for the PC and
// display specs, then one "HH:MM:SS.mmm SRC EVENT" line per event Windows actually recorded.
// Nothing Windows cannot see (hot-plug, EDID reads, link training, HDCP, video on/off) is written,
// so the app leaves those steps out of the analysis instead of reading made-up lines.

const (
	captureValue = "pc-windows"
	// eventWindow keeps only recent events: the app's log lines carry a time of day without a date,
	// so events further apart than one day could not be ordered correctly.
	eventWindow = 24 * time.Hour
	// maxEvents caps the event lines so the report stays short enough to paste.
	maxEvents = 50
	edidBlock = 128
)

// System is the PC side of the connection.
type System struct {
	Model  string // manufacturer and product name from the BIOS
	OS     string // Windows product name and build
	GPU    string // graphics adapter driving the display
	Driver string // graphics driver version
}

// Display is one connected external display.
type Display struct {
	Name      string // monitor name as Windows reports it
	Port      string // connector type at the PC: HDMI, DisplayPort, DVI
	EDID      []byte // EDID cached by Windows, serial number removed
	Width     int    // current video mode
	Height    int
	RefreshHz float64
}

// EventKind is a Windows event the app can read.
type EventKind int

const (
	// EventResume is Kernel-Power 107: the system resumed from sleep.
	EventResume EventKind = iota + 1
	// EventDriverReset is Display 4101: the display driver stopped responding and recovered.
	EventDriverReset
)

var eventLines = map[EventKind]string{
	EventResume:      "SRC RESUME",
	EventDriverReset: "SRC ERROR code=DISPLAY_DRIVER_RESET",
}

// Event is one Windows event with the time it was recorded.
type Event struct {
	Time time.Time
	Kind EventKind
}

// BuildReport writes the report for one display. Event times are shown in now's time zone.
func BuildReport(sys System, d Display, events []Event, now time.Time) string {
	var b strings.Builder
	b.WriteString("# capture=" + captureValue)
	for _, kv := range [][2]string{
		{"source", sys.Model},
		{"os", sys.OS},
		{"gpu", sys.GPU},
		{"driver", sys.Driver},
		{"sink", displayName(d)},
		{"port", d.Port},
		{"mode", modeText(d)},
	} {
		if v := headerValue(kv[1]); v != "" {
			b.WriteString(" " + kv[0] + "=" + v)
		}
	}
	b.WriteString("\n")
	if len(d.EDID) >= edidBlock {
		b.WriteString("# edid=" + hex.EncodeToString(d.EDID) + "\n")
	}
	for _, e := range RecentEvents(events, now) {
		b.WriteString(e.Time.In(now.Location()).Format("15:04:05.000") + " " + eventLines[e.Kind] + "\n")
	}
	return b.String()
}

// HasEvidence tells whether the report would hold anything the app can analyze: the display's
// EDID or a recent event. With neither, the report is only header lines.
func HasEvidence(d Display, events []Event, now time.Time) bool {
	return len(d.EDID) >= edidBlock || len(RecentEvents(events, now)) > 0
}

// RecentEvents keeps known events from the last day before now, oldest first, at most maxEvents
// (the most recent ones).
func RecentEvents(events []Event, now time.Time) []Event {
	kept := make([]Event, 0, len(events))
	for _, e := range events {
		if _, known := eventLines[e.Kind]; !known {
			continue
		}
		if e.Time.After(now) || now.Sub(e.Time) > eventWindow {
			continue
		}
		kept = append(kept, e)
	}
	sort.SliceStable(kept, func(i, j int) bool { return kept[i].Time.Before(kept[j].Time) })
	if len(kept) > maxEvents {
		kept = kept[len(kept)-maxEvents:]
	}
	return kept
}

// headerValue removes characters that would break a "key=value" header and quotes values with spaces.
func headerValue(v string) string {
	v = strings.Join(strings.Fields(strings.NewReplacer(`"`, "", "#", "", "=", "").Replace(v)), " ")
	if strings.Contains(v, " ") {
		return `"` + v + `"`
	}
	return v
}

func modeText(d Display) string {
	if d.Width <= 0 || d.Height <= 0 {
		return ""
	}
	mode := fmt.Sprintf("%dx%d", d.Width, d.Height)
	if d.RefreshHz > 0 {
		mode += "@" + strconv.FormatFloat(float64(int(d.RefreshHz*100+0.5))/100, 'f', -1, 64)
	}
	return mode
}

// displayName is the monitor name in the EDID, else the name Windows reported, else the
// manufacturer and product code from the EDID. Windows shows "Generic PnP Monitor" for displays
// it has no specific driver for, so the EDID name is the more accurate one.
func displayName(d Display) string {
	if name := EdidName(d.EDID); name != "" {
		return name
	}
	if strings.TrimSpace(d.Name) != "" {
		return d.Name
	}
	return EdidProductID(d.EDID)
}

// descriptorStarts are the four 18-byte display descriptors in the EDID base block.
var descriptorStarts = []int{54, 72, 90, 108}

func isTextDescriptor(edid []byte, start int, tag byte) bool {
	return edid[start] == 0 && edid[start+1] == 0 && edid[start+2] == 0 && edid[start+3] == tag
}

// EdidName is the monitor name descriptor (tag 0xFC) of the EDID, or "".
func EdidName(edid []byte) string {
	if len(edid) < edidBlock {
		return ""
	}
	for _, start := range descriptorStarts {
		if isTextDescriptor(edid, start, 0xFC) {
			text := edid[start+5 : start+18]
			if i := strings.IndexByte(string(text), 0x0A); i >= 0 {
				text = text[:i]
			}
			return strings.TrimSpace(string(text))
		}
	}
	return ""
}

// EdidProductID is the three-letter manufacturer id and product code, such as "GSM5B09", or "".
func EdidProductID(edid []byte) string {
	if len(edid) < edidBlock {
		return ""
	}
	id := int(edid[8])<<8 | int(edid[9])
	maker := string([]byte{byte(64 + (id>>10)&31), byte(64 + (id>>5)&31), byte(64 + id&31)})
	return fmt.Sprintf("%s%04X", maker, int(edid[11])<<8|int(edid[10]))
}

// ScrubEdid returns a copy with the serial number (bytes 12-15) zeroed and the serial number text
// descriptor (tag 0xFF) replaced, with every 128-byte block checksum fixed.
func ScrubEdid(edid []byte) []byte {
	out := append([]byte(nil), edid...)
	if len(out) < edidBlock {
		return out
	}
	for i := 12; i <= 15; i++ {
		out[i] = 0
	}
	for _, start := range descriptorStarts {
		if isTextDescriptor(out, start, 0xFF) {
			text := []byte("SCRUBBED\n    ")
			copy(out[start+5:start+18], text)
		}
	}
	for block := 0; block+edidBlock <= len(out); block += edidBlock {
		sum := 0
		for i := block; i < block+edidBlock-1; i++ {
			sum += int(out[i])
		}
		out[block+edidBlock-1] = byte((256 - sum%256) % 256)
	}
	return out
}
