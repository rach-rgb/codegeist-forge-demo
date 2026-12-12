//go:build windows

package main

import (
	"bufio"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const (
	reportFile = "hdmi-report.txt"
	// maxEventQuery caps how many events wevtutil returns (newest first) before the one-day filter.
	maxEventQuery = 200

	qdcOnlyActivePaths       = 0x2
	errInsufficientBuffer    = 122
	modeInfoTypeSource       = 1
	modeInfoTypeTarget       = 2
	deviceInfoGetTargetName  = 2
	deviceInfoGetAdapterName = 4
	invalidModeIndex         = 0xffffffff

	gmemMoveable    = 0x0002
	cfUnicodeText   = 13
	createNoWindow  = 0x08000000
	clipboardTries  = 10
	clipboardWaitMs = 50
)

var (
	user32                          = windows.NewLazySystemDLL("user32.dll")
	kernel32                        = windows.NewLazySystemDLL("kernel32.dll")
	procGetDisplayConfigBufferSizes = user32.NewProc("GetDisplayConfigBufferSizes")
	procQueryDisplayConfig          = user32.NewProc("QueryDisplayConfig")
	procDisplayConfigGetDeviceInfo  = user32.NewProc("DisplayConfigGetDeviceInfo")
	procOpenClipboard               = user32.NewProc("OpenClipboard")
	procEmptyClipboard              = user32.NewProc("EmptyClipboard")
	procSetClipboardData            = user32.NewProc("SetClipboardData")
	procCloseClipboard              = user32.NewProc("CloseClipboard")
	procGlobalAlloc                 = kernel32.NewProc("GlobalAlloc")
	procGlobalLock                  = kernel32.NewProc("GlobalLock")
	procGlobalUnlock                = kernel32.NewProc("GlobalUnlock")
	procGlobalFree                  = kernel32.NewProc("GlobalFree")
)

// Win32 display configuration structures (wingdi.h), laid out byte for byte.
type luid struct {
	Low  uint32
	High int32
}

type rational struct{ Num, Den uint32 }

type pathInfo struct {
	SourceAdapter    luid
	SourceID         uint32
	SourceModeIdx    uint32
	SourceStatus     uint32
	TargetAdapter    luid
	TargetID         uint32
	TargetModeIdx    uint32
	OutputTechnology uint32
	Rotation         uint32
	Scaling          uint32
	RefreshRate      rational
	ScanLineOrdering uint32
	TargetAvailable  int32
	TargetStatus     uint32
	Flags            uint32
}

type modeInfo struct {
	InfoType uint32
	ID       uint32
	Adapter  luid
	Data     [48]byte
}

type deviceInfoHeader struct {
	Type    uint32
	Size    uint32
	Adapter luid
	ID      uint32
}

type targetDeviceName struct {
	Header            deviceInfoHeader
	Flags             uint32
	OutputTechnology  uint32
	EdidManufactureID uint16
	EdidProductCodeID uint16
	ConnectorInstance uint32
	FriendlyName      [64]uint16
	DevicePath        [128]uint16
}

type adapterName struct {
	Header     deviceInfoHeader
	DevicePath [128]uint16
}

// Compile-time size checks against the Windows SDK sizes.
var (
	_ = [1]struct{}{}[unsafe.Sizeof(pathInfo{})-72]
	_ = [1]struct{}{}[unsafe.Sizeof(modeInfo{})-64]
	_ = [1]struct{}{}[unsafe.Sizeof(targetDeviceName{})-420]
	_ = [1]struct{}{}[unsafe.Sizeof(adapterName{})-276]
)

// version is set at build time by the release workflow.
var version = "dev"

type candidate struct {
	Display
	adapter luid
}

func main() {
	fmt.Println("HDMI Log Analyzer - PC report tool " + version)
	fmt.Println("Reads this PC model, Windows version, graphics card and driver, the display details and recent sleep and display driver events.")
	fmt.Println("It copies a report to the clipboard and saves the same text as " + reportFile + " next to this tool. It installs and changes nothing else.")
	fmt.Println()
	code := run()
	fmt.Println()
	fmt.Print("Press Enter to close.")
	_, _ = bufio.NewReader(os.Stdin).ReadString('\n')
	os.Exit(code)
}

func run() int {
	displays, err := externalDisplays()
	if err != nil {
		fmt.Println("Could not read the display configuration:", err)
		return 1
	}
	if len(displays) == 0 {
		fmt.Println("No external display is connected. There is nothing to read, so nothing was copied. Connect the HDMI display, turn it on and run this again.")
		return 1
	}
	d := pickDisplay(displays)

	events, err := readEvents()
	if err != nil {
		fmt.Println("Could not read Windows events, so the report has the PC and display details only:", err)
	}
	now := time.Now()
	if !HasEvidence(d.Display, events, now) {
		fmt.Println("There is nothing to read for this display: Windows has no display details (EDID) for it and no sleep resume or display driver recovery from the last day.")
		fmt.Println("No report was made and nothing was copied. Reconnect the HDMI cable, turn the display on and run this again.")
		return 1
	}
	report := BuildReport(systemInfo(d.adapter), d.Display, events, now)

	fmt.Println(report)
	if path, err := saveReport(report); err == nil {
		fmt.Println("Saved to", path)
	}
	if err := copyToClipboard(report); err != nil {
		fmt.Println("Could not copy to the clipboard:", err)
		fmt.Println("Open", reportFile, "and copy its text instead.")
		return 1
	}
	fmt.Println("Copied to the clipboard.")
	fmt.Println("In Jira, open HDMI Log Analyzer, select \"Check my PC\" under Log input, paste (Ctrl+V) and select Analyze.")
	return 0
}

func pickDisplay(displays []candidate) candidate {
	if len(displays) == 1 {
		return displays[0]
	}
	fmt.Println("More than one external display is connected:")
	for i, d := range displays {
		fmt.Printf("  %d) %s (%s, %s)\n", i+1, displayName(d.Display), d.Port, modeText(d.Display))
	}
	fmt.Print("Type the number of the display with the problem and press Enter [1]: ")
	line, _ := bufio.NewReader(os.Stdin).ReadString('\n')
	fmt.Println()
	if n, err := strconv.Atoi(strings.TrimSpace(line)); err == nil && n >= 1 && n <= len(displays) {
		return displays[n-1]
	}
	return displays[0]
}

func queryPaths() ([]pathInfo, []modeInfo, error) {
	for try := 0; try < 3; try++ {
		var numPaths, numModes uint32
		r, _, _ := procGetDisplayConfigBufferSizes.Call(qdcOnlyActivePaths,
			uintptr(unsafe.Pointer(&numPaths)), uintptr(unsafe.Pointer(&numModes)))
		if r != 0 {
			return nil, nil, fmt.Errorf("GetDisplayConfigBufferSizes returned %d", r)
		}
		if numPaths == 0 {
			return nil, nil, nil
		}
		paths := make([]pathInfo, numPaths)
		modes := make([]modeInfo, numModes+1)
		r, _, _ = procQueryDisplayConfig.Call(qdcOnlyActivePaths,
			uintptr(unsafe.Pointer(&numPaths)), uintptr(unsafe.Pointer(&paths[0])),
			uintptr(unsafe.Pointer(&numModes)), uintptr(unsafe.Pointer(&modes[0])), 0)
		if r == errInsufficientBuffer {
			continue
		}
		if r != 0 {
			return nil, nil, fmt.Errorf("QueryDisplayConfig returned %d", r)
		}
		return paths[:numPaths], modes[:numModes], nil
	}
	return nil, nil, errors.New("the display configuration kept changing")
}

func externalDisplays() ([]candidate, error) {
	paths, modes, err := queryPaths()
	if err != nil {
		return nil, err
	}
	var found []candidate
	for _, p := range paths {
		port := PortName(p.OutputTechnology)
		if port == "" {
			continue
		}
		var name targetDeviceName
		name.Header = deviceInfoHeader{Type: deviceInfoGetTargetName, Size: uint32(unsafe.Sizeof(name)),
			Adapter: p.TargetAdapter, ID: p.TargetID}
		var d Display
		d.Port = port
		if r, _, _ := procDisplayConfigGetDeviceInfo.Call(uintptr(unsafe.Pointer(&name))); r == 0 {
			d.Name = windows.UTF16ToString(name.FriendlyName[:])
			if edid := readEdid(EnumKeyOf(windows.UTF16ToString(name.DevicePath[:]))); edid != nil {
				d.EDID = ScrubEdid(edid)
			}
		}
		d.Width, d.Height, d.RefreshHz = modeOf(p, modes)
		found = append(found, candidate{Display: d, adapter: p.TargetAdapter})
	}
	// HDMI first: that is what the app analyzes.
	for i := range found {
		if found[i].Port == "HDMI" && i > 0 {
			found[0], found[i] = found[i], found[0]
			break
		}
	}
	return found, nil
}

func ratio(r rational) float64 {
	if r.Den == 0 {
		return 0
	}
	return float64(r.Num) / float64(r.Den)
}

func u32(b []byte) uint32 {
	return uint32(b[0]) | uint32(b[1])<<8 | uint32(b[2])<<16 | uint32(b[3])<<24
}

// modeOf reads the signal sent to the display (the target mode), else the desktop size and the
// path refresh rate.
func modeOf(p pathInfo, modes []modeInfo) (width, height int, hz float64) {
	if p.TargetModeIdx != invalidModeIndex && int(p.TargetModeIdx) < len(modes) {
		m := modes[p.TargetModeIdx]
		if m.InfoType == modeInfoTypeTarget {
			vsync := rational{u32(m.Data[16:20]), u32(m.Data[20:24])}
			return int(u32(m.Data[24:28])), int(u32(m.Data[28:32])), ratio(vsync)
		}
	}
	if p.SourceModeIdx != invalidModeIndex && int(p.SourceModeIdx) < len(modes) {
		m := modes[p.SourceModeIdx]
		if m.InfoType == modeInfoTypeSource {
			return int(u32(m.Data[0:4])), int(u32(m.Data[4:8])), ratio(p.RefreshRate)
		}
	}
	return 0, 0, ratio(p.RefreshRate)
}

func readEdid(enumKey string) []byte {
	if enumKey == "" {
		return nil
	}
	k, err := registry.OpenKey(registry.LOCAL_MACHINE,
		`SYSTEM\CurrentControlSet\Enum\`+enumKey+`\Device Parameters`, registry.QUERY_VALUE)
	if err != nil {
		return nil
	}
	defer k.Close()
	edid, _, err := k.GetBinaryValue("EDID")
	if err != nil || len(edid) < edidBlock {
		return nil
	}
	return edid
}

func readString(root registry.Key, path, name string) string {
	k, err := registry.OpenKey(root, path, registry.QUERY_VALUE)
	if err != nil {
		return ""
	}
	defer k.Close()
	v, _, err := k.GetStringValue(name)
	if err != nil {
		return ""
	}
	return strings.TrimSpace(v)
}

func systemInfo(adapter luid) System {
	const bios = `HARDWARE\DESCRIPTION\System\BIOS`
	const nt = `SOFTWARE\Microsoft\Windows NT\CurrentVersion`
	hk := registry.LOCAL_MACHINE
	sys := System{
		Model: strings.TrimSpace(readString(hk, bios, "SystemManufacturer") + " " + readString(hk, bios, "SystemProductName")),
		OS:    OSName(readString(hk, nt, "ProductName"), readString(hk, nt, "DisplayVersion"), readString(hk, nt, "CurrentBuild")),
	}
	var name adapterName
	name.Header = deviceInfoHeader{Type: deviceInfoGetAdapterName, Size: uint32(unsafe.Sizeof(name)), Adapter: adapter}
	if r, _, _ := procDisplayConfigGetDeviceInfo.Call(uintptr(unsafe.Pointer(&name))); r != 0 {
		return sys
	}
	key := EnumKeyOf(windows.UTF16ToString(name.DevicePath[:]))
	if key == "" {
		return sys
	}
	enum := `SYSTEM\CurrentControlSet\Enum\` + key
	sys.GPU = DriverDescription(readString(hk, enum, "DeviceDesc"))
	if driver := readString(hk, enum, "Driver"); driver != "" {
		sys.Driver = readString(hk, `SYSTEM\CurrentControlSet\Control\Class\`+driver, "DriverVersion")
	}
	return sys
}

func readEvents() ([]Event, error) {
	exe, err := exec.LookPath("wevtutil.exe")
	if err != nil {
		return nil, err
	}
	cmd := exec.Command(exe)
	cmd.SysProcAttr = &syscall.SysProcAttr{
		CmdLine:       fmt.Sprintf(`wevtutil.exe qe System /q:"%s" /f:xml /rd:true /c:%d`, EventQuery(), maxEventQuery),
		HideWindow:    true,
		CreationFlags: createNoWindow,
	}
	out, err := cmd.Output()
	if err != nil {
		return nil, err
	}
	return ParseEvents(string(out)), nil
}

func saveReport(report string) (string, error) {
	dir := os.TempDir()
	if exe, err := os.Executable(); err == nil {
		dir = filepath.Dir(exe)
	}
	path := filepath.Join(dir, reportFile)
	if err := os.WriteFile(path, []byte(strings.ReplaceAll(report, "\n", "\r\n")), 0o644); err != nil {
		path = filepath.Join(os.TempDir(), reportFile)
		if err := os.WriteFile(path, []byte(strings.ReplaceAll(report, "\n", "\r\n")), 0o644); err != nil {
			return "", err
		}
	}
	return path, nil
}

func copyToClipboard(text string) error {
	u, err := windows.UTF16FromString(strings.ReplaceAll(text, "\n", "\r\n"))
	if err != nil {
		return err
	}
	h, _, _ := procGlobalAlloc.Call(gmemMoveable, uintptr(len(u)*2))
	if h == 0 {
		return errors.New("out of memory")
	}
	p, _, _ := procGlobalLock.Call(h)
	if p == 0 {
		procGlobalFree.Call(h)
		return errors.New("could not lock memory")
	}
	dst := unsafe.Slice((*uint16)(*(*unsafe.Pointer)(unsafe.Pointer(&p))), len(u))
	copy(dst, u)
	procGlobalUnlock.Call(h)

	opened := false
	for try := 0; try < clipboardTries && !opened; try++ {
		if r, _, _ := procOpenClipboard.Call(0); r != 0 {
			opened = true
		} else {
			time.Sleep(clipboardWaitMs * time.Millisecond)
		}
	}
	if !opened {
		procGlobalFree.Call(h)
		return errors.New("the clipboard is in use by another program")
	}
	defer procCloseClipboard.Call()
	procEmptyClipboard.Call()
	if r, _, _ := procSetClipboardData.Call(cfUnicodeText, h); r == 0 {
		procGlobalFree.Call(h)
		return errors.New("SetClipboardData failed")
	}
	return nil
}
