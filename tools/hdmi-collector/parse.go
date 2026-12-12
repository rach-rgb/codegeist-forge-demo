package main

import (
	"encoding/xml"
	"strconv"
	"strings"
	"time"
)

// Event sources read with wevtutil. Both live in the System log, which a standard user can read.
const (
	providerKernelPower = "Microsoft-Windows-Kernel-Power"
	providerDisplay     = "Display"
	eventIDResume       = 107
	eventIDDriverReset  = 4101
)

// EventQuery is the XPath filter for the events the report uses, limited to the last day.
func EventQuery() string {
	return "*[System[((Provider[@Name='" + providerKernelPower + "'] and EventID=" + strconv.Itoa(eventIDResume) +
		") or (Provider[@Name='" + providerDisplay + "'] and EventID=" + strconv.Itoa(eventIDDriverReset) +
		")) and TimeCreated[timediff(@SystemTime) <= " + strconv.FormatInt(eventWindow.Milliseconds(), 10) + "]]]"
}

type xmlEvent struct {
	System struct {
		Provider struct {
			Name string `xml:"Name,attr"`
		} `xml:"Provider"`
		EventID     string `xml:"EventID"`
		TimeCreated struct {
			SystemTime string `xml:"SystemTime,attr"`
		} `xml:"TimeCreated"`
	} `xml:"System"`
}

// ParseEvents reads the "wevtutil qe ... /f:xml" output: <Event> elements one after another with
// no root element. Events from other providers or with unreadable times are skipped.
func ParseEvents(out string) []Event {
	var doc struct {
		Events []xmlEvent `xml:"Event"`
	}
	// Localized event text can arrive in the console code page; only the ASCII fields are used.
	clean := strings.TrimSpace(strings.ToValidUTF8(out, "?"))
	if strings.HasPrefix(clean, "<?xml") {
		if i := strings.Index(clean, "?>"); i >= 0 {
			clean = clean[i+2:]
		}
	}
	if err := xml.Unmarshal([]byte("<Events>"+clean+"</Events>"), &doc); err != nil {
		return nil
	}
	var events []Event
	for _, e := range doc.Events {
		id, _ := strconv.Atoi(strings.TrimSpace(e.System.EventID))
		var kind EventKind
		switch {
		case e.System.Provider.Name == providerKernelPower && id == eventIDResume:
			kind = EventResume
		case e.System.Provider.Name == providerDisplay && id == eventIDDriverReset:
			kind = EventDriverReset
		default:
			continue
		}
		t, err := time.Parse(time.RFC3339Nano, e.System.TimeCreated.SystemTime)
		if err != nil {
			continue
		}
		events = append(events, Event{Time: t, Kind: kind})
	}
	return events
}

// EnumKeyOf turns a device interface path such as
// `\\?\DISPLAY#GSM5B09#5&2b0d8e5&0&UID4353#{e6f07b5f-ee97-4a90-b076-33f57bf4eaa7}`
// into its key under HKLM\SYSTEM\CurrentControlSet\Enum, `DISPLAY\GSM5B09\5&2b0d8e5&0&UID4353`.
func EnumKeyOf(devicePath string) string {
	p := strings.TrimPrefix(devicePath, `\\?\`)
	if i := strings.LastIndex(p, "#{"); i >= 0 {
		p = p[:i]
	}
	if strings.Count(p, "#") != 2 {
		return ""
	}
	return strings.ReplaceAll(p, "#", `\`)
}

// DriverDescription takes the readable part of a DeviceDesc value such as
// "@oem12.inf,%nvidia_dev.2684%;NVIDIA GeForce RTX 4090".
func DriverDescription(value string) string {
	if i := strings.LastIndex(value, ";"); i >= 0 {
		value = value[i+1:]
	}
	return strings.TrimSpace(value)
}

// Connector types of DISPLAYCONFIG_VIDEO_OUTPUT_TECHNOLOGY that mean an external display.
var externalPorts = map[uint32]string{
	4:  "DVI",
	5:  "HDMI",
	10: "DisplayPort",
}

// PortName is the connector name for an external display, or "" for built-in panels and others.
func PortName(outputTechnology uint32) string {
	return externalPorts[outputTechnology]
}

// firstWindows11Build is the first Windows 11 build. Windows 11 still reports "Windows 10" as its
// ProductName in the registry, so the build number decides.
const firstWindows11Build = 22000

// OSName builds a name such as "Windows 11 Pro 23H2 (build 22631)" from the registry values under
// SOFTWARE\Microsoft\Windows NT\CurrentVersion.
func OSName(productName, displayVersion, currentBuild string) string {
	name := strings.TrimSpace(productName)
	if build, err := strconv.Atoi(currentBuild); err == nil && build >= firstWindows11Build {
		name = strings.Replace(name, "Windows 10", "Windows 11", 1)
	}
	if displayVersion != "" {
		name += " " + displayVersion
	}
	if currentBuild != "" {
		name += " (build " + currentBuild + ")"
	}
	return strings.TrimSpace(name)
}
