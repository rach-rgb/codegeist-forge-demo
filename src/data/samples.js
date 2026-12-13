import { synthesizeEdidHex } from '../core/analysis/edid';
import { applyHardwareContextOverrides } from '../core/analysis/signalTelemetry';

/**
 * Sample logs built into the app. All of them are synthetic (Simulated) data.
 * Device names and PNP manufacturer IDs are fictional; FRL rates are written per lane
 * with a lane count (rate=10G lanes=4), matching HDMI 2.1 HF-VSDB encoding.
 * They are written as a display-side or protocol-analyzer capture would report them: +5V and hot-plug
 * states, SCDC lane lock (LOCK/UNLOCK) and character error counts,
 * CEC / adapter indicators, and synthesized 128B/256B EDID hex payloads.
 */

const kite27Edid = synthesizeEdidHex({
  manufacturer: 'ZZK',
  productCode: 0x2710,
  modelName: 'Kite27-UHD120',
  year: 2026,
  week: 8,
  width: 3840,
  height: 2160,
  pixelClockMhz: 594,
  maxFrl: '12G×4',
  hdmiMaxTmdsMhz: 600,
  hdr10: true,
  vrrRange: { minHz: 48, maxHz: 120 },
  dsc1p2: true,
  cecAddress: '1.0.0.0',
  basicAudio: false,
});

const heron65Edid = synthesizeEdidHex({
  manufacturer: 'ZZH',
  productCode: 0x6510,
  modelName: 'Heron65-OLED',
  year: 2026,
  week: 11,
  width: 3840,
  height: 2160,
  pixelClockMhz: 594,
  maxFrl: '12G×4',
  hdmiMaxTmdsMhz: 600,
  hdr10: true,
  hlg: true,
  vrrRange: { minHz: 40, maxHz: 120 },
  cecAddress: '1.1.0.0',
  basicAudio: true,
});

const robin24BadEdid = synthesizeEdidHex({
  manufacturer: 'ZZR',
  productCode: 0x2410,
  modelName: 'Robin24-FHD',
  year: 2025,
  week: 40,
  width: 1920,
  height: 1080,
  pixelClockMhz: 148.5,
  maxFrl: null,
  corruptBaseChecksum: true,
});

const plover32Edid = synthesizeEdidHex({
  manufacturer: 'ZZP',
  productCode: 0x3210,
  modelName: 'Plover32-QHD',
  year: 2025,
  week: 50,
  width: 2560,
  height: 1440,
  pixelClockMhz: 241.5,
  maxFrl: null,
});

const frlFallback = `# source=Laptop-Wren14 gpu=iGPU fw=31.0.101 pcon=USB-C_DP_TO_HDMI
# sink=Monitor-Kite27 fw=1.08 port=HDMI1
# cable="HDMI 2.1 (unverified)"
09:14:01.800 SRC RESUME
09:14:02.120 SNK HPD state=HIGH pwr_5v=HIGH
09:14:02.340 SNK EDID_READ result=OK blocks=2 max_frl=12G edid=${kite27Edid}
09:14:02.610 SRC MODE_REQUEST mode=3840x2160@120 link=FRL
09:14:02.900 SNK FRL_TRAIN rate=12G lanes=4 result=FAIL reason=LTS3_TIMEOUT lane_lock=L0:LOCK,L1:LOCK,L2:LOCK,L3:UNLOCK ced_err=384
09:14:03.050 SNK FRL_TRAIN rate=6G lanes=3 result=FAIL reason=LTS3_TIMEOUT lane_lock=L0:LOCK,L1:LOCK,L2:UNLOCK ced_err=192
09:14:03.210 SRC TMDS_FALLBACK
09:14:03.480 SNK HDCP_AUTH version=2.3 result=OK
09:14:03.700 SNK VIDEO state=ON mode=1920x1080@60 clk_det=HIGH`;

const frlBlack = `# source=Console-Tern fw=24.10
# sink=TV-Heron65 fw=03.21.15 port=HDMI3
# cable="HDMI 2.0 (bundled)"
21:02:10.010 SNK HPD state=HIGH pwr_5v=HIGH cec=IDLE
21:02:10.200 SNK EDID_READ result=OK blocks=2 max_frl=12G repeater=YES edid=${heron65Edid}
21:02:10.420 SRC MODE_REQUEST mode=3840x2160@120 link=FRL
21:02:10.900 SNK FRL_TRAIN rate=10G lanes=4 result=FAIL reason=LTS3_TIMEOUT lane_lock=L0:LOCK,L1:UNLOCK,L2:UNLOCK,L3:UNLOCK ced_err=920
21:02:11.300 SNK FRL_TRAIN rate=8G lanes=4 result=FAIL reason=LTS3_TIMEOUT lane_lock=L0:LOCK,L1:LOCK,L2:UNLOCK,L3:UNLOCK ced_err=610
21:02:11.700 SNK FRL_TRAIN rate=6G lanes=4 result=FAIL reason=LTS3_TIMEOUT lane_lock=L0:LOCK,L1:LOCK,L2:UNLOCK,L3:UNLOCK ced_err=445
21:02:12.000 SNK ERROR code=NO_SIGNAL clk_det=LOW
21:02:15.000 SNK VIDEO state=OFF`;

const edidFail = `# source=Desktop-Finch gpu=dGPU fw=4.2.7 pcon=DP_TO_HDMI_PASSIVE
# sink=Monitor-Robin24 fw=2.01 port=HDMI2
# cable="HDMI 1.4 (3m)"
10:30:00.000 SNK HPD state=HIGH pwr_5v=HIGH
10:30:00.180 SNK EDID_READ result=CHECKSUM_FAIL block=0 edid=${robin24BadEdid}
10:30:00.420 SNK EDID_READ result=CHECKSUM_FAIL block=0
10:30:00.700 SNK EDID_READ result=TIMEOUT block=0
10:30:01.100 SRC MODE_REQUEST mode=1024x768@60 link=TMDS
10:30:01.400 SNK VIDEO state=ON mode=1024x768@60 clk_det=HIGH`;

const hpdStorm = `# source=MiniPC-Quail fw=1.2.0
# sink=Monitor-Plover32 fw=1.15 port=HDMI1 cec=BLOCKED
# cable="HDMI 2.0 (5m)"
14:05:00.000 SNK HPD state=HIGH pwr_5v=LOW
14:05:00.150 SNK HPD state=LOW pwr_5v=LOW
14:05:00.400 SNK HPD state=HIGH pwr_5v=HIGH
14:05:00.520 SNK HPD state=LOW pwr_5v=LOW
14:05:00.810 SNK HPD state=HIGH pwr_5v=HIGH
14:05:01.020 SNK HPD state=LOW pwr_5v=LOW
14:05:01.300 SNK HPD state=HIGH pwr_5v=HIGH
14:05:01.450 SNK EDID_READ result=OK blocks=1 edid=${plover32Edid}
14:05:01.600 SNK HPD state=LOW pwr_5v=LOW
14:05:02.100 SNK HPD state=HIGH pwr_5v=HIGH`;

const normal = `# source=Laptop-Wren14 gpu=iGPU fw=31.0.101
# sink=Monitor-Kite27 fw=1.09 port=HDMI1
# cable="HDMI 2.1 Ultra High Speed (certified)"
09:20:01.800 SRC RESUME
09:20:02.110 SNK HPD state=HIGH pwr_5v=HIGH
09:20:02.330 SNK EDID_READ result=OK blocks=2 max_frl=12G edid=${kite27Edid}
09:20:02.600 SRC MODE_REQUEST mode=3840x2160@120 link=FRL
09:20:02.880 SNK FRL_TRAIN rate=12G lanes=4 result=OK lane_lock=L0:LOCK,L1:LOCK,L2:LOCK,L3:LOCK ced_err=0
09:20:03.100 SNK HDCP_AUTH version=2.3 result=OK
09:20:03.300 SNK VIDEO state=ON mode=3840x2160@120 clk_det=HIGH`;

const wren14Edid = synthesizeEdidHex({
  manufacturer: 'ZZK',
  productCode: 0x2711,
  modelName: 'Kite27-UHD60',
  year: 2026,
  week: 8,
  width: 3840,
  height: 2160,
  pixelClockMhz: 594,
  maxFrl: null,
  hdmiMaxTmdsMhz: 600,
});

/** Windows PC report: only what Windows records (sleep resume, display driver reset) plus specs and EDID */
const pcDriverReset = `# capture=pc-windows
# source="Laptop-Wren14" os="Windows 11 Home (build 26100)" gpu="Fictional GPU 4060" driver=32.0.15.6000
# sink="Kite27-UHD60" port=HDMI mode=3840x2160@60
# edid=${wren14Edid}
23:58:10.420 SRC RESUME
23:58:12.910 SRC ERROR code=DISPLAY_DRIVER_RESET
23:58:41.300 SRC RESUME
23:58:43.870 SRC ERROR code=DISPLAY_DRIVER_RESET`;

/**
 * 샘플 목록 [{ id, title, symptom, kind, log, text }].
 * log 는 화면에 보이는 로그(증상 없음), symptom 은 목록에 보이는 증상 문장입니다.
 * text 는 log 머리줄에 증상을 붙인 것으로, 서버가 분석하고 저장하는 글입니다. title 은 symptom 과 같습니다.
 */
export const SAMPLES = [
  {
    id: 'frl-fallback',
    symptom: 'After resuming from sleep the screen flickers, then drops to 1080p',
    log: frlFallback,
  },
  {
    id: 'frl-black',
    symptom: 'No picture on TV via soundbar after switching to 4K120',
    log: frlBlack,
  },
  {
    id: 'edid-fail',
    symptom: 'The monitor shows up as Generic PnP Monitor with only a few resolutions to pick',
    log: edidFail,
  },
  { id: 'hpd-storm', symptom: 'The screen turns off and on about once a second', log: hpdStorm },
  { id: 'normal', symptom: 'Check after updating to firmware 1.09', log: normal },
  {
    id: 'pc-driver-reset',
    symptom: 'No picture after waking the Windows PC from sleep',
    log: pcDriverReset,
  },
].map((sample) => ({
  ...sample,
  title: sample.symptom,
  text: applyHardwareContextOverrides(sample.log, { symptom: sample.symptom }),
  kind: 'Simulated',
}));

export const SAMPLE_IDS = SAMPLES.map((s) => s.id);
/** 원클릭 데모가 쓰는 기본 샘플 */
export const DEFAULT_SAMPLE_ID = 'frl-fallback';

/** 샘플 하나 (모르는 id 면 null) */
export const sampleById = (id) => SAMPLES.find((s) => s.id === id) ?? null;
