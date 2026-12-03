/**
 * 앱에 내장한 샘플 로그. 모두 합성(Simulated) 데이터입니다.
 * 형식은 src/analysis/parser.js 주석을 참고하세요.
 */

const frlFallback = `# source=Laptop-X14 gpu=iGPU fw=31.0.101
# sink=Monitor-M27Q fw=1.08 port=HDMI1
# cable="HDMI 2.1 (unverified)" symptom="절전 복귀 후 화면 깜빡임 뒤 1080p로 떨어짐"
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
# cable="HDMI 2.0 (bundled)" symptom="4K120 설정 후 화면이 나오지 않음"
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
# cable="HDMI 1.4 (3m)" symptom="모니터가 Generic PnP Monitor 로 잡히고 해상도 선택지가 적음"
10:30:00.000 SNK HPD state=HIGH
10:30:00.180 SNK EDID_READ result=CRC_FAIL block=0
10:30:00.420 SNK EDID_READ result=CRC_FAIL block=0
10:30:00.700 SNK EDID_READ result=TIMEOUT block=0
10:30:01.100 SRC MODE_REQUEST mode=1024x768@60 link=TMDS
10:30:01.400 SNK VIDEO state=ON mode=1024x768@60`;

const hpdStorm = `# source=Mini-PC-N100 fw=1.2.0
# sink=Monitor-P32 fw=1.15 port=HDMI1
# cable="HDMI 2.0 (5m)" symptom="화면이 1초 간격으로 꺼졌다 켜짐"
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
# cable="HDMI 2.1 Ultra High Speed (certified)" symptom="펌웨어 1.09 업데이트 후 확인용"
09:20:01.800 SRC RESUME
09:20:02.110 SNK HPD state=HIGH
09:20:02.330 SNK EDID_READ result=OK blocks=2 max_frl=12G
09:20:02.600 SRC MODE_REQUEST mode=3840x2160@120 link=FRL
09:20:02.880 SNK FRL_TRAIN rate=12G lanes=4 result=OK
09:20:03.100 SNK HDCP_AUTH version=2.3 result=OK
09:20:03.300 SNK VIDEO state=ON mode=3840x2160@120`;

export const SAMPLES = [
  { id: 'frl-fallback', title: 'FRL 실패 후 TMDS 폴백 (기본 데모)', text: frlFallback },
  { id: 'frl-black', title: 'FRL 실패 후 블랙스크린', text: frlBlack },
  { id: 'edid-fail', title: 'EDID 읽기 오류', text: edidFail },
  { id: 'hpd-storm', title: 'HPD 스톰 (화면 깜빡임)', text: hpdStorm },
  { id: 'normal', title: '정상 복귀 (대조군)', text: normal },
].map((sample) => ({ ...sample, kind: 'Simulated' }));
