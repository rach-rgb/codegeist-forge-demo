/**
 * 앱에 내장한 샘플 로그. 모두 합성(Simulated) 데이터입니다.
 * 형식은 src/core/analysis/parser.js 주석을 참고하세요.
 */

const frlFallback = `# source=Laptop-X14 gpu=iGPU fw=31.0.101
# sink=Monitor-M27Q fw=1.08 port=HDMI1
# cable="HDMI 2.1 (unverified)" symptom="Screen flickers after waking from sleep, then drops to 1080p"
09:14:01.800 SRC RESUME
09:14:02.120 SNK HPD state=HIGH
09:14:02.340 SNK EDID_READ result=OK blocks=2 max_frl=12G
09:14:02.610 SRC MODE_REQUEST mode=3840x2160@120 link=FRL
09:14:02.900 SNK FRL_TRAIN rate=12G lanes=4 result=FAIL reason=LTS3_TIMEOUT
09:14:03.050 SNK FRL_TRAIN rate=6G lanes=3 result=FAIL reason=LTS3_TIMEOUT
09:14:03.210 SNK TMDS_FALLBACK
09:14:03.480 SNK HDCP_AUTH version=2.3 result=OK
09:14:03.700 SNK VIDEO state=ON mode=1920x1080@60`;

const frlBlack = `# source=Console-G5 fw=24.10
# sink=TV-OLED65 fw=03.21.15 port=HDMI3
# cable="HDMI 2.0 (bundled)" symptom="No picture after setting 4K120"
21:02:10.010 SNK HPD state=HIGH
21:02:10.200 SNK EDID_READ result=OK blocks=2 max_frl=48G
21:02:10.420 SRC MODE_REQUEST mode=3840x2160@120 link=FRL
21:02:10.900 SNK FRL_TRAIN rate=40G lanes=4 result=FAIL reason=LTS3_TIMEOUT
21:02:11.300 SNK FRL_TRAIN rate=32G lanes=4 result=FAIL reason=LTS3_TIMEOUT
21:02:11.700 SNK FRL_TRAIN rate=24G lanes=4 result=FAIL reason=LTS3_TIMEOUT
21:02:12.000 SNK ERROR code=NO_SIGNAL
21:02:15.000 SNK VIDEO state=OFF`;

const edidFail = `# source=Desktop-RTX gpu=dGPU fw=566.14
# sink=Monitor-B24 fw=2.01 port=HDMI2
# cable="HDMI 1.4 (3m)" symptom="Monitor shows up as Generic PnP Monitor with few resolution options"
10:30:00.000 SNK HPD state=HIGH
10:30:00.180 SNK EDID_READ result=CRC_FAIL block=0
10:30:00.420 SNK EDID_READ result=CRC_FAIL block=0
10:30:00.700 SNK EDID_READ result=TIMEOUT block=0
10:30:01.100 SRC MODE_REQUEST mode=1024x768@60 link=TMDS
10:30:01.400 SNK VIDEO state=ON mode=1024x768@60`;

const hpdStorm = `# source=Mini-PC-N100 fw=1.2.0
# sink=Monitor-P32 fw=1.15 port=HDMI1
# cable="HDMI 2.0 (5m)" symptom="Screen turns off and on every second"
14:05:00.000 SNK HPD state=HIGH
14:05:00.150 SNK HPD state=LOW
14:05:00.400 SNK HPD state=HIGH
14:05:00.520 SNK HPD state=LOW
14:05:00.810 SNK HPD state=HIGH
14:05:01.020 SNK HPD state=LOW
14:05:01.300 SNK HPD state=HIGH
14:05:01.450 SNK EDID_READ result=OK blocks=1
14:05:01.600 SNK HPD state=LOW
14:05:02.100 SNK HPD state=HIGH`;

const normal = `# source=Laptop-X14 gpu=iGPU fw=31.0.101
# sink=Monitor-M27Q fw=1.09 port=HDMI1
# cable="HDMI 2.1 Ultra High Speed (certified)" symptom="Check after the firmware 1.09 update"
09:20:01.800 SRC RESUME
09:20:02.110 SNK HPD state=HIGH
09:20:02.330 SNK EDID_READ result=OK blocks=2 max_frl=12G
09:20:02.600 SRC MODE_REQUEST mode=3840x2160@120 link=FRL
09:20:02.880 SNK FRL_TRAIN rate=12G lanes=4 result=OK
09:20:03.100 SNK HDCP_AUTH version=2.3 result=OK
09:20:03.300 SNK VIDEO state=ON mode=3840x2160@120`;

/** 샘플 목록 [{ id, title, kind, text }] */
export const SAMPLES = [
  { id: 'frl-fallback', title: 'TMDS fallback after FRL failure (main demo)', text: frlFallback },
  { id: 'frl-black', title: 'Black screen after FRL failure', text: frlBlack },
  { id: 'edid-fail', title: 'EDID read error', text: edidFail },
  { id: 'hpd-storm', title: 'HPD storm (screen flicker)', text: hpdStorm },
  { id: 'normal', title: 'Normal wake (control)', text: normal },
].map((sample) => ({ ...sample, kind: 'Simulated' }));

/** 샘플 로그 하나 */
export const sampleText = (id) => SAMPLES.find((s) => s.id === id)?.text ?? null;
