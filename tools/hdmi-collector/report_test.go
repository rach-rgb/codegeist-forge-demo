package main

import (
	"strings"
	"testing"
	"time"
)

// testEdid builds a 128-byte EDID base block with a name, a serial number and a serial text descriptor.
func testEdid() []byte {
	e := make([]byte, edidBlock)
	copy(e, []byte{0x00, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x00})
	e[8], e[9] = 0x1e, 0x6d // GSM
	e[10], e[11] = 0x09, 0x5b
	copy(e[12:16], []byte{1, 2, 3, 4})
	copy(e[72:], append([]byte{0, 0, 0, 0xFC, 0}, []byte("LG ULTRAGEAR\n")...))
	copy(e[90:], append([]byte{0, 0, 0, 0xFF, 0}, []byte("ABC123456789\n")...))
	return e
}

func checksumOK(e []byte) bool {
	sum := 0
	for _, b := range e[:edidBlock] {
		sum += int(b)
	}
	return sum%256 == 0
}

func TestEdidNameAndProductID(t *testing.T) {
	e := testEdid()
	if got := EdidName(e); got != "LG ULTRAGEAR" {
		t.Fatalf("EdidName = %q", got)
	}
	if got := EdidProductID(e); got != "GSM5B09" {
		t.Fatalf("EdidProductID = %q", got)
	}
	if EdidName(e[:10]) != "" || EdidProductID(nil) != "" {
		t.Fatal("short EDID should give empty names")
	}
}

func TestScrubEdid(t *testing.T) {
	e := testEdid()
	s := ScrubEdid(e)
	if string(s[12:16]) != "\x00\x00\x00\x00" {
		t.Fatalf("serial not cleared: %v", s[12:16])
	}
	if strings.Contains(string(s), "ABC123") {
		t.Fatal("serial text descriptor kept")
	}
	if !checksumOK(s) {
		t.Fatal("checksum not fixed")
	}
	if e[12] != 1 {
		t.Fatal("input was modified")
	}
	if EdidName(s) != "LG ULTRAGEAR" {
		t.Fatal("name descriptor changed")
	}
}

func TestBuildReport(t *testing.T) {
	loc := time.FixedZone("KST", 9*3600)
	now := time.Date(2026, 12, 12, 21, 30, 0, 0, loc)
	sys := System{Model: "Dell Inc. XPS 15 9530", OS: "Windows 11 Pro 23H2 (build 22631)",
		GPU: `NVIDIA "GeForce" RTX 4060`, Driver: "31.0.15.5222"}
	d := Display{Port: "HDMI", EDID: ScrubEdid(testEdid()), Width: 3840, Height: 2160, RefreshHz: 59.9400599}
	events := []Event{
		{Time: now.Add(-2 * time.Minute), Kind: EventDriverReset},
		{Time: now.Add(-5 * time.Minute), Kind: EventResume},
		{Time: now.Add(-48 * time.Hour), Kind: EventResume},  // older than a day
		{Time: now.Add(time.Minute), Kind: EventDriverReset}, // in the future
	}
	got := BuildReport(sys, d, events, now)
	lines := strings.Split(strings.TrimSuffix(got, "\n"), "\n")
	want0 := `# capture=pc-windows source="Dell Inc. XPS 15 9530" os="Windows 11 Pro 23H2 (build 22631)" ` +
		`gpu="NVIDIA GeForce RTX 4060" driver=31.0.15.5222 sink="LG ULTRAGEAR" port=HDMI mode=3840x2160@59.94`
	if lines[0] != want0 {
		t.Fatalf("header line\n got %s\nwant %s", lines[0], want0)
	}
	if !strings.HasPrefix(lines[1], "# edid=00ffffffffffff001e6d095b00000000") || len(lines[1]) != len("# edid=")+256 {
		t.Fatalf("edid line %q", lines[1])
	}
	if lines[2] != "21:25:00.000 SRC RESUME" || lines[3] != "21:28:00.000 SRC ERROR code=DISPLAY_DRIVER_RESET" {
		t.Fatalf("event lines %q", lines[2:])
	}
	if len(lines) != 4 {
		t.Fatalf("expected 4 lines, got %d", len(lines))
	}
}

func TestDisplayNamePrefersEdidName(t *testing.T) {
	d := Display{Name: "Generic PnP Monitor", EDID: testEdid()}
	if got := displayName(d); got != "LG ULTRAGEAR" {
		t.Fatalf("got %q", got)
	}
	if got := displayName(Display{Name: "Generic PnP Monitor"}); got != "Generic PnP Monitor" {
		t.Fatalf("without EDID got %q", got)
	}
}

func TestBuildReportWithoutEdidOrEvents(t *testing.T) {
	now := time.Date(2026, 12, 12, 12, 0, 0, 0, time.UTC)
	got := BuildReport(System{}, Display{Name: "Projector", Port: "DisplayPort"}, nil, now)
	if got != "# capture=pc-windows sink=Projector port=DisplayPort\n" {
		t.Fatalf("got %q", got)
	}
}

func TestHasEvidence(t *testing.T) {
	now := time.Date(2026, 12, 12, 12, 0, 0, 0, time.UTC)
	bare := Display{Name: "Projector", Port: "HDMI"}
	old := []Event{{Time: now.Add(-48 * time.Hour), Kind: EventResume}}
	if HasEvidence(bare, nil, now) || HasEvidence(bare, old, now) {
		t.Fatal("no EDID and no recent event is nothing to read")
	}
	if !HasEvidence(Display{EDID: testEdid()}, nil, now) {
		t.Fatal("an EDID is something to read")
	}
	if !HasEvidence(bare, []Event{{Time: now, Kind: EventResume}}, now) {
		t.Fatal("a recent event is something to read")
	}
}

func TestRecentEventsKeepsNewest(t *testing.T) {
	now := time.Date(2026, 12, 12, 12, 0, 0, 0, time.UTC)
	var events []Event
	for i := 0; i < maxEvents+10; i++ {
		events = append(events, Event{Time: now.Add(-time.Duration(i) * time.Minute), Kind: EventResume})
	}
	kept := RecentEvents(events, now)
	if len(kept) != maxEvents || !kept[len(kept)-1].Time.Equal(now) {
		t.Fatalf("kept %d, last %v", len(kept), kept[len(kept)-1].Time)
	}
}
