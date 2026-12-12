package main

import (
	"strings"
	"testing"
	"time"
)

const wevtutilSample = `<Event xmlns='http://schemas.microsoft.com/win/2004/08/events/event'><System><Provider Name='Microsoft-Windows-Kernel-Power' Guid='{331c3b3a-2005-44c2-ac5e-77220c37d6b4}'/><EventID>107</EventID><Version>0</Version><Level>4</Level><TimeCreated SystemTime='2026-12-12T12:25:00.1234567Z'/><Computer>host</Computer></System><EventData></EventData></Event>
<Event xmlns='http://schemas.microsoft.com/win/2004/08/events/event'><System><Provider Name='Display'/><EventID Qualifiers='0'>4101</EventID><TimeCreated SystemTime='2026-12-12T12:28:00.5Z'/></System><EventData><Data>nvlddmkm</Data><Data>` + "\xb5\xf0" + `</Data></EventData></Event>
<Event xmlns='http://schemas.microsoft.com/win/2004/08/events/event'><System><Provider Name='Microsoft-Windows-Kernel-Power'/><EventID>42</EventID><TimeCreated SystemTime='2026-12-12T12:20:00Z'/></System></Event>`

func TestParseEvents(t *testing.T) {
	events := ParseEvents(wevtutilSample)
	if len(events) != 2 {
		t.Fatalf("got %d events", len(events))
	}
	if events[0].Kind != EventResume || !events[0].Time.Equal(time.Date(2026, 12, 12, 12, 25, 0, 123456700, time.UTC)) {
		t.Fatalf("first event %+v", events[0])
	}
	if events[1].Kind != EventDriverReset {
		t.Fatalf("second event %+v", events[1])
	}
	if ParseEvents("") != nil || ParseEvents("not xml <") != nil {
		t.Fatal("empty or broken output should give no events")
	}
	if len(ParseEvents(`<?xml version="1.0"?>`+wevtutilSample)) != 2 {
		t.Fatal("XML declaration should be ignored")
	}
}

func TestEventQuery(t *testing.T) {
	q := EventQuery()
	for _, part := range []string{"Microsoft-Windows-Kernel-Power", "EventID=107", "'Display'", "EventID=4101", "86400000"} {
		if !strings.Contains(q, part) {
			t.Fatalf("query %q lacks %q", q, part)
		}
	}
	if strings.Contains(q, `"`) {
		t.Fatal("query must not contain double quotes, it is quoted on the command line")
	}
}

func TestEnumKeyOf(t *testing.T) {
	cases := map[string]string{
		`\\?\DISPLAY#GSM5B09#5&2b0d8e5&0&UID4353#{e6f07b5f-ee97-4a90-b076-33f57bf4eaa7}`:                            `DISPLAY\GSM5B09\5&2b0d8e5&0&UID4353`,
		`\\?\PCI#VEN_10DE&DEV_2684&SUBSYS_16F110DE&REV_A1#4&1e3bd1a5&0&0008#{5b45201d-f2f2-4f3b-85bb-30ff1f953599}`: `PCI\VEN_10DE&DEV_2684&SUBSYS_16F110DE&REV_A1\4&1e3bd1a5&0&0008`,
		``:           ``,
		`\\?\BROKEN`: ``,
	}
	for in, want := range cases {
		if got := EnumKeyOf(in); got != want {
			t.Errorf("EnumKeyOf(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestDriverDescriptionAndPort(t *testing.T) {
	if got := DriverDescription("@oem12.inf,%nvidia_dev.2684%;NVIDIA GeForce RTX 4090"); got != "NVIDIA GeForce RTX 4090" {
		t.Fatalf("got %q", got)
	}
	if DriverDescription("Intel(R) Arc(TM) Graphics") != "Intel(R) Arc(TM) Graphics" {
		t.Fatal("plain value changed")
	}
	if PortName(5) != "HDMI" || PortName(10) != "DisplayPort" || PortName(11) != "" || PortName(0x80000000) != "" {
		t.Fatal("port mapping")
	}
}

func TestOSName(t *testing.T) {
	if got := OSName("Windows 10 Pro", "23H2", "22631"); got != "Windows 11 Pro 23H2 (build 22631)" {
		t.Fatalf("got %q", got)
	}
	if got := OSName("Windows 10 Home", "22H2", "19045"); got != "Windows 10 Home 22H2 (build 19045)" {
		t.Fatalf("got %q", got)
	}
}
