import { DEFAULT_CEC_ADDRESS } from '../constant/hdmi';
import { EDID_WAIT_MS, RULE_ID } from '../constant/rules';
import { analyzeLog } from './index';
import { synthesizeEdidHex } from './edid';

/**
 * Deterministic PRNG-based HDMI scenario generator & noise-tolerance benchmark.
 *
 * Contract rules:
 * - Pure deterministic PRNG (mulberry32): identical seed + options => identical log text.
 * - Fictional device names only (no real trademarks/models).
 * - Per-lane FRL notation (`rate=12G lanes=4`, `max_frl=12G`), `CHECKSUM_FAIL`, `SRC TMDS_FALLBACK`.
 * - Benchmark injects realistic capture noise (unrecognized lines, dropped optional events,
 *   timestamp jitter, and protocol window boundary probes) and reports exact counts without
 *   claiming "100% accuracy".
 */

const SOURCES = [
  { name: 'Laptop-V14', gpu: 'iGPU', fw: '31.0.104', pcon: 'USB-C_DP_TO_HDMI' },
  { name: 'Workstation-GX', gpu: 'dGPU', fw: '4.8.2', pcon: null },
  { name: 'Console-K5', gpu: 'APU', fw: '24.12', pcon: null },
  { name: 'Mini-PC-Q1', gpu: 'iGPU', fw: '1.4.2', pcon: 'HDMI_TO_DP_CONVERTER' },
];

const SINKS = [
  {
    name: 'Monitor-A27X',
    fw: '1.08',
    pnp: 'ZZX',
    productCode: 0xa270,
    cec: DEFAULT_CEC_ADDRESS,
    audio: false,
  },
  { name: 'TV-Heron65', fw: '04.10', pnp: 'ZZV', productCode: 0xd650, cec: '1.1.0.0', audio: true },
  {
    name: 'Projector-Lumen4K',
    fw: '2.14',
    pnp: 'QQA',
    productCode: 0xb320,
    cec: DEFAULT_CEC_ADDRESS,
    audio: true,
  },
  {
    name: 'CaptureBox-Stream4K',
    fw: '1.03',
    pnp: 'XXV',
    productCode: 0xc240,
    cec: '2.1.0.0',
    audio: true,
  },
];

const PORTS = ['HDMI1', 'HDMI2', 'HDMI3'];
const HIGH_MODES = ['3840x2160@120', '3840x2160@144', '2560x1440@240'];

export const SCENARIO_CATALOG = [
  {
    id: 'frl-fallback',
    expectedRule: RULE_ID.TMDS_FALLBACK,
    expectedVerdict: 'issue',
    label: 'FRL Failure to TMDS Fallback',
  },
  {
    id: 'frl-black',
    expectedRule: RULE_ID.NO_VIDEO_AFTER_FRL,
    expectedVerdict: 'issue',
    label: 'FRL Failure to Black Screen',
  },
  {
    id: 'edid-fail',
    expectedRule: RULE_ID.EDID_FAIL,
    expectedVerdict: 'issue',
    label: 'EDID Checksum / Read Failure',
  },
  {
    id: 'hpd-storm',
    expectedRule: RULE_ID.HPD_STORM,
    expectedVerdict: 'issue',
    label: 'HPD Hot-Plug Storm',
  },
  {
    id: 'hdcp-fail',
    expectedRule: RULE_ID.HDCP_FAIL,
    expectedVerdict: 'issue',
    label: 'HDCP Authentication Failure',
  },
  {
    id: 'no-edid',
    expectedRule: RULE_ID.NO_EDID_AFTER_HPD,
    expectedVerdict: 'issue',
    label: 'No EDID Read After HPD',
  },
  {
    id: 'normal',
    expectedRule: null,
    expectedVerdict: 'normal',
    label: 'Normal Link Bring-Up (Control)',
  },
];

/** Deterministic 32-bit string/number seed normalizer */
export function normalizeSeed(seed = 42) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return Math.trunc(seed) >>> 0 || 1;
  }
  const str = String(seed ?? '42');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

/** Deterministic Mulberry32 PRNG returning floats in [0, 1) */
export function createPrng(seed = 42) {
  let state = normalizeSeed(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function formatTimeMs(totalMs) {
  const clamped = Math.max(0, Math.round(totalMs));
  const hours = Math.floor(clamped / 3600000) % 24;
  const minutes = Math.floor((clamped % 3600000) / 60000);
  const seconds = Math.floor((clamped % 60000) / 1000);
  const ms = clamped % 1000;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

/**
 * Generates a deterministic synthetic HDMI log from a scenario ID and seed.
 * @param {object} options
 * @param {string} [options.scenarioId='frl-fallback']
 * @param {number|string} [options.seed=42]
 * @param {number} [options.jitterMs=40]
 * @param {boolean} [options.includeEdidHex=true]
 * @param {'none'|'light'|'heavy'} [options.noise='none']
 */
export function generateSeededLog({
  scenarioId = 'frl-fallback',
  seed = 42,
  jitterMs = 40,
  includeEdidHex = true,
  noise = 'none',
} = {}) {
  const rng = createPrng(`${scenarioId}:${seed}`);
  const src = pick(rng, SOURCES);
  const snk = pick(rng, SINKS);
  const port = pick(rng, PORTS);
  const mode = pick(rng, HIGH_MODES);
  const jitter = Math.max(0, Math.min(300, Number(jitterMs) || 0));

  let clock = (randInt(rng, 8, 20) * 3600 + randInt(rng, 0, 55) * 60 + randInt(rng, 1, 45)) * 1000;
  const step = (baseMs) => {
    const delta = Math.max(15, baseMs + randInt(rng, -jitter, jitter));
    clock += delta;
    return formatTimeMs(clock);
  };

  const validEdid = includeEdidHex
    ? synthesizeEdidHex({
        manufacturer: snk.pnp,
        productCode: snk.productCode,
        modelName: snk.name.slice(0, 13),
        maxFrl: '12G×4',
        hdmiMaxTmdsMhz: 600,
        hdr10: true,
        vrrRange: { minHz: 48, maxHz: 120 },
        cecAddress: snk.cec,
        basicAudio: snk.audio,
      })
    : null;
  const badEdid = includeEdidHex
    ? synthesizeEdidHex({
        manufacturer: snk.pnp,
        productCode: snk.productCode,
        maxFrl: null,
        corruptBaseChecksum: true,
      })
    : null;

  const edidAttr = validEdid ? ` edid=${validEdid}` : '';
  const badEdidAttr = badEdid ? ` edid=${badEdid}` : '';

  const symptoms = {
    'frl-fallback': `Screen flashes after sleep resume and drops from ${mode} to 1080p60`,
    'frl-black': `No signal / black screen when switching output to ${mode}`,
    'edid-fail': 'Display detected as Generic Monitor with limited resolution list',
    'hpd-storm': 'Display blanks out repeatedly every second',
    'hdcp-fail': 'Protected playback fails with black screen after mode set',
    'no-edid': 'Monitor wakes on hot-plug but PC never enumerates display',
    normal: `Post-firmware verification run at ${mode}`,
  };

  const cables = {
    'frl-fallback': 'HDMI 2.1 (unverified)',
    'frl-black': 'HDMI 2.0 (bundled)',
    'edid-fail': 'HDMI 1.4 (3m)',
    'hpd-storm': 'HDMI 2.0 (5m)',
    'hdcp-fail': 'HDMI 2.1 via 1x2 Splitter',
    'no-edid': 'HDMI 2.1 (2m)',
    normal: 'HDMI 2.1 Ultra High Speed (certified)',
  };

  const pconTag = src.pcon ? ` pcon=${src.pcon}` : '';
  const headerLines = [
    `# source=${src.name} gpu=${src.gpu} fw=${src.fw}${pconTag}`,
    `# sink=${snk.name} fw=${snk.fw} port=${port} seed=${seed}`,
    `# cable="${cables[scenarioId] ?? cables.normal}" symptom="${symptoms[scenarioId] ?? symptoms.normal}"`,
  ];

  const events = [];
  const dropOptional = noise === 'heavy' && rng() < 0.45;

  if (scenarioId === 'frl-fallback') {
    if (!dropOptional) events.push(`${step(100)} SRC RESUME`);
    events.push(`${step(260)} SNK HPD state=HIGH pwr_5v=HIGH`);
    events.push(`${step(210)} SNK EDID_READ result=OK blocks=2 max_frl=12G${edidAttr}`);
    events.push(`${step(240)} SRC MODE_REQUEST mode=${mode} link=FRL`);
    events.push(
      `${step(280)} SNK FRL_TRAIN rate=12G lanes=4 result=FAIL reason=LTS3_TIMEOUT lane_lock=L0:HIGH,L1:HIGH,L2:HIGH,L3:LOW ced_err=${randInt(rng, 180, 620)}`,
    );
    if (rng() < 0.7) {
      events.push(
        `${step(180)} SNK FRL_TRAIN rate=6G lanes=3 result=FAIL reason=LTS3_TIMEOUT lane_lock=L0:HIGH,L1:HIGH,L2:LOW ced_err=${randInt(rng, 90, 260)}`,
      );
    }
    events.push(`${step(170)} SRC TMDS_FALLBACK`);
    if (!dropOptional) events.push(`${step(220)} SNK HDCP_AUTH version=2.3 result=OK`);
    events.push(`${step(210)} SNK VIDEO state=ON mode=1920x1080@60 clk_det=HIGH`);
  } else if (scenarioId === 'frl-black') {
    events.push(`${step(100)} SNK HPD state=HIGH pwr_5v=HIGH cec=IDLE`);
    events.push(`${step(190)} SNK EDID_READ result=OK blocks=2 max_frl=12G${edidAttr}`);
    events.push(`${step(220)} SRC MODE_REQUEST mode=${mode} link=FRL`);
    events.push(
      `${step(350)} SNK FRL_TRAIN rate=10G lanes=4 result=FAIL reason=LTS3_TIMEOUT lane_lock=L0:HIGH,L1:LOW,L2:LOW,L3:LOW ced_err=${randInt(rng, 400, 950)}`,
    );
    events.push(
      `${step(340)} SNK FRL_TRAIN rate=8G lanes=4 result=FAIL reason=LTS3_TIMEOUT lane_lock=L0:HIGH,L1:HIGH,L2:LOW,L3:LOW ced_err=${randInt(rng, 250, 600)}`,
    );
    events.push(
      `${step(330)} SNK FRL_TRAIN rate=6G lanes=4 result=FAIL reason=LTS3_TIMEOUT lane_lock=L0:HIGH,L1:HIGH,L2:LOW,L3:LOW ced_err=${randInt(rng, 150, 420)}`,
    );
    events.push(`${step(280)} SNK ERROR code=NO_SIGNAL clk_det=LOW`);
    if (!dropOptional) events.push(`${step(900)} SNK VIDEO state=OFF`);
  } else if (scenarioId === 'edid-fail') {
    events.push(`${step(100)} SNK HPD state=HIGH pwr_5v=HIGH`);
    events.push(`${step(180)} SNK EDID_READ result=CHECKSUM_FAIL block=0${badEdidAttr}`);
    events.push(`${step(230)} SNK EDID_READ result=CHECKSUM_FAIL block=0`);
    events.push(`${step(260)} SNK EDID_READ result=TIMEOUT block=0`);
    events.push(`${step(320)} SRC MODE_REQUEST mode=1024x768@60 link=TMDS`);
    events.push(`${step(250)} SNK VIDEO state=ON mode=1024x768@60 clk_det=HIGH`);
  } else if (scenarioId === 'hpd-storm') {
    const toggleCount = noise === 'heavy' && rng() < 0.25 ? 5 : randInt(rng, 6, 8);
    for (let i = 0; i < toggleCount; i += 1) {
      const state = i % 2 === 0 ? 'HIGH' : 'LOW';
      const pwr = state === 'LOW' ? 'LOW' : 'HIGH';
      const baseStep = Math.min(230, Math.floor(1550 / toggleCount));
      const dt = Math.max(40, baseStep + randInt(rng, -25, 25));
      clock += dt;
      events.push(`${formatTimeMs(clock)} SNK HPD state=${state} pwr_5v=${pwr}`);
    }
    events.push(`${step(250)} SNK ERROR code=UNSTABLE_HPD cec=BLOCKED`);
  } else if (scenarioId === 'hdcp-fail') {
    events.push(`${step(100)} SNK HPD state=HIGH pwr_5v=HIGH`);
    events.push(
      `${step(200)} SNK EDID_READ result=OK blocks=2 max_frl=12G repeater=YES${edidAttr}`,
    );
    events.push(`${step(220)} SRC MODE_REQUEST mode=${mode} link=FRL`);
    events.push(
      `${step(260)} SNK FRL_TRAIN rate=12G lanes=4 result=OK lane_lock=L0:HIGH,L1:HIGH,L2:HIGH,L3:HIGH`,
    );
    events.push(
      `${step(290)} SNK HDCP_AUTH version=2.3 repeater=YES result=FAIL reason=RI_MISMATCH`,
    );
    events.push(
      `${step(260)} SNK HDCP_AUTH version=2.3 repeater=YES result=FAIL reason=REAUTH_TIMEOUT`,
    );
    events.push(`${step(220)} SNK VIDEO state=OFF`);
  } else if (scenarioId === 'no-edid') {
    events.push(`${step(100)} SRC RESUME`);
    events.push(`${step(200)} SNK HPD state=HIGH pwr_5v=HIGH cec=STANDBY`);
    const waitMs = noise === 'heavy' && rng() < 0.2 ? 1750 : 2800;
    clock += waitMs;
    if (waitMs < EDID_WAIT_MS) {
      events.push(`${formatTimeMs(clock)} SNK EDID_READ result=OK blocks=2 max_frl=12G`);
      events.push(`${step(250)} SNK VIDEO state=ON mode=3840x2160@60 clk_det=HIGH`);
    } else {
      events.push(`${formatTimeMs(clock)} SNK ERROR code=NO_SOURCE_DDC`);
    }
  } else {
    events.push(`${step(100)} SRC RESUME`);
    events.push(`${step(220)} SNK HPD state=HIGH pwr_5v=HIGH`);
    events.push(`${step(200)} SNK EDID_READ result=OK blocks=2 max_frl=12G${edidAttr}`);
    events.push(`${step(230)} SRC MODE_REQUEST mode=${mode} link=FRL`);
    events.push(
      `${step(260)} SNK FRL_TRAIN rate=12G lanes=4 result=OK lane_lock=L0:HIGH,L1:HIGH,L2:HIGH,L3:HIGH ced_err=0`,
    );
    if (!dropOptional) events.push(`${step(210)} SNK HDCP_AUTH version=2.3 result=OK`);
    events.push(`${step(200)} SNK VIDEO state=ON mode=${mode} clk_det=HIGH`);
  }

  if (noise !== 'none' && events.length >= 2) {
    const insertAt = randInt(rng, 1, events.length - 1);
    events.splice(
      insertAt,
      0,
      `${formatTimeMs(clock)} SNK VENDOR_HEARTBEAT seq=${randInt(rng, 10, 99)}`,
    );
  }

  return [...headerLines, ...events].join('\n');
}

function runBoundaryProbes() {
  const probes = [
    {
      id: 'hpd-5-toggles-within-2s',
      log: [
        '10:00:00.000 SNK HPD state=HIGH',
        '10:00:00.300 SNK HPD state=LOW',
        '10:00:00.600 SNK HPD state=HIGH',
        '10:00:00.900 SNK HPD state=LOW',
        '10:00:01.200 SNK HPD state=HIGH',
        '10:00:01.400 SNK EDID_READ result=OK blocks=1',
        '10:00:01.800 SNK VIDEO state=ON mode=1920x1080@60',
      ].join('\n'),
      check: (a) => !a.hits.some((h) => h.id === RULE_ID.HPD_STORM),
    },
    {
      id: 'hpd-6-toggles-at-1950ms',
      log: [
        '10:00:00.000 SNK HPD state=HIGH',
        '10:00:00.390 SNK HPD state=LOW',
        '10:00:00.780 SNK HPD state=HIGH',
        '10:00:01.170 SNK HPD state=LOW',
        '10:00:01.560 SNK HPD state=HIGH',
        '10:00:01.950 SNK HPD state=LOW',
      ].join('\n'),
      check: (a) => a.hits.some((h) => h.id === RULE_ID.HPD_STORM),
    },
    {
      id: 'edid-at-1900ms-within-threshold',
      log: [
        '10:00:00.000 SNK HPD state=HIGH',
        '10:00:01.900 SNK EDID_READ result=OK blocks=1',
        '10:00:02.300 SNK VIDEO state=ON mode=1920x1080@60',
      ].join('\n'),
      check: (a) =>
        !a.hits.some((h) => h.id === RULE_ID.NO_EDID_AFTER_HPD) && a.verdict === 'normal',
    },
    {
      id: 'edid-at-2100ms-exceeds-threshold',
      log: [
        '10:00:00.000 SNK HPD state=HIGH',
        '10:00:02.100 SNK EDID_READ result=OK blocks=1',
      ].join('\n'),
      check: (a) => a.hits.some((h) => h.id === RULE_ID.NO_EDID_AFTER_HPD),
    },
  ];

  const results = probes.map((probe) => {
    const analysis = analyzeLog(probe.log);
    return { id: probe.id, passed: Boolean(probe.check(analysis)) };
  });

  return {
    total: results.length,
    passed: results.filter((r) => r.passed).length,
    results,
  };
}

/**
 * Evaluates determinism, noise tolerance, normal-control false-positive rate, and protocol
 * window boundary probes across `count` seeds.
 */
export const BENCHMARK_COUNT = 50;

export function runSeedBenchmark({ count = BENCHMARK_COUNT, startSeed = 1, noise = 'heavy' } = {}) {
  const total = Math.max(1, Math.min(500, Number(count) || 50));
  let deterministicMatches = 0;
  let matchedExpectedRule = 0;
  let normalRuns = 0;
  let falsePositivesOnNormal = 0;

  for (let i = 0; i < total; i += 1) {
    const spec = SCENARIO_CATALOG[i % SCENARIO_CATALOG.length];
    const seed = startSeed + i;
    const opts = { scenarioId: spec.id, seed, jitterMs: 55, includeEdidHex: true, noise };

    const logA = generateSeededLog(opts);
    const logB = generateSeededLog(opts);
    if (logA === logB) deterministicMatches += 1;

    const analysis = analyzeLog(logA);
    if (spec.expectedRule === null) {
      normalRuns += 1;
      if (analysis.hits.length > 0) {
        falsePositivesOnNormal += 1;
      } else if (analysis.verdict === 'normal') {
        matchedExpectedRule += 1;
      }
    } else if (analysis.hits[0]?.id === spec.expectedRule) {
      matchedExpectedRule += 1;
    }
  }

  const boundary = runBoundaryProbes();
  const summary = `${total} seeded runs · same seed → same log (${deterministicMatches}/${total}) · noise-injected (${noise}): ${matchedExpectedRule}/${total} matched expected rule · normal control false positives: ${falsePositivesOnNormal}/${normalRuns} · boundary probes: ${boundary.passed}/${boundary.total}`;

  return {
    total,
    noise,
    deterministicMatches,
    matchedExpectedRule,
    normalRuns,
    falsePositivesOnNormal,
    boundary,
    summary,
  };
}
