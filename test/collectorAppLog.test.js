import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { analyzeAndValidate } from '../src/core/analysis';
import { synthesizeEdidHex } from '../src/core/analysis/edid';
import { findLogInText } from '../src/core/analysis/issueLog';

const SCRIPT = path.join(__dirname, '../tools/collect-windows/ConvertTo-AppLog.ps1');
/** Windows PowerShell 5.1 이 있으면 그것, 없으면 PowerShell 7 (CI 의 Linux). 둘 다 없으면 건너뜀 */
const shell = ['powershell', 'pwsh'].find((name) => {
  try {
    execFileSync(name, ['-NoProfile', '-Command', 'exit 0'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
});

const HDMI = 5;
const INTERNAL = 2147483648;
const at = (minutesAgo) =>
  new Date(Date.UTC(2026, 0, 1, 12, 0, 0) - minutesAgo * 60000).toISOString();

/** 가상의 수집 폴더를 만들어 변환하고 jira-log.txt 를 돌려줍니다 */
function convert(connector) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-'));
  const write = (name, value) => fs.writeFileSync(path.join(dir, name), JSON.stringify(value));
  const monitor = 'DISPLAY\\ZZK2710\\<instance:abc123>';
  fs.writeFileSync(path.join(dir, 'edid.bin'), Buffer.from(synthesizeEdidHex(), 'hex'));
  write('manifest.json', { captured_at_utc: at(0) });
  write('connection.json', [{ monitor, active: true, video_output_technology: connector }]);
  write('edid-index.json', [
    { file: 'edid.bin', device_id: monitor, summary: { length_bytes: 256 } },
  ]);
  write('video-mode.json', [{ width: 1920, height: 1080, refresh_hz: 60 }]);
  write('events-power.json', [
    { time_utc: at(600), event_id: 107 },
    { time_utc: at(5), event_id: 107 },
  ]);
  write('events-pnp.json', [
    { time_utc: at(4), event_id: 410, message: 'Device ROOT\\BasicDisplay\\0000 was started.' },
    { time_utc: at(3), event_id: 420, message: 'Device DISPLAY\\ZZK2710\\1 was deleted.' },
  ]);
  write('events-display-driver.json', [{ time_utc: at(2), event_id: 4101 }]);
  execFileSync(
    shell,
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      SCRIPT,
      '-CaptureDir',
      dir,
      '-Symptom',
      'Black "screen"',
    ],
    { stdio: 'ignore' },
  );
  const log = fs.readFileSync(path.join(dir, 'jira-log.txt'), 'utf8');
  fs.rmSync(dir, { recursive: true, force: true });
  return log;
}

(shell ? describe : describe.skip)('ConvertTo-AppLog.ps1', () => {
  jest.setTimeout(60000);

  it('최근 30분의 절전 복귀·모니터 장치·드라이버 복구를 앱 로그로 바꾸고 앱이 읽는다', () => {
    const log = convert(HDMI);
    const events = log.split('\n').filter((l) => /^\d/.test(l));
    expect(events.map((l) => l.replace(/^\S+ /, ''))).toEqual([
      'SRC RESUME',
      'SNK HPD state=LOW',
      'SRC ERROR code=DISPLAY_DRIVER_RESET',
      'SRC VIDEO state=ON mode=1920x1080@60',
    ]);
    const analysis = analyzeAndValidate(findLogInText(log).text);
    expect(analysis.header).toMatchObject({
      capture: 'pc-windows',
      port: 'HDMI',
      symptom: 'Black  screen',
    });
    expect(analysis.edid.validHeader).toBe(true);
    expect(analysis.unknownLines).toEqual([]);
  });

  it('외부 모니터가 없으면 디스플레이 정보와 화면 줄을 넣지 않는다', () => {
    const log = convert(INTERNAL);
    expect(log).not.toContain('edid=');
    expect(log).not.toContain('VIDEO');
    expect(log).not.toContain('port=HDMI');
  });
});
