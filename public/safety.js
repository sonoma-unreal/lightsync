export const MAX_FLASHES_PER_SECOND = 3;
export const ENHANCED_MAX_FLASHES_PER_SECOND = 1.5;
export const MIN_TORCH_EDGE_GAP_MS = 1000 / MAX_FLASHES_PER_SECOND;
export const MAX_SHOW_CUES = 24;
export const MAX_SHOW_DURATION_MS = 10 * 60 * 1000;
export const MAX_SHOW_ANCHOR_MS = 12 * 60 * 60 * 1000;
export const BEAT_MAP_QUANTUM_MS = 20;
export const MAX_BEAT_EVENTS = 1_800;
export const MAX_BEAT_MAP_LENGTH = MAX_BEAT_EVENTS * 2;
export const MAX_BEAT_STYLES = 32;
export const BEAT_PULSE_MS = 110;
export const BEAT_EVENT_WINDOW_MS = 280;
const BEAT_MAP_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export const TORCH_EFFECTS = Object.freeze({
  pulse:      { label: 'Pulse',        description: 'A soft, even beacon pulse.', pulses: 1, minGapFraction: 1, kind: 'pulse' },
  doubleBeat: { label: 'Double beat', description: 'Two short pulses, then a breath.', pulses: 2, minGapFraction: 0.32, kind: 'double' },
  heartbeat:  { label: 'Heartbeat',    description: 'A paired heartbeat rhythm.', pulses: 2, minGapFraction: 0.18, kind: 'heartbeat' },
  beacon:     { label: 'Beacon',       description: 'A clear signal with a long dark interval.', pulses: 1, minGapFraction: 1, kind: 'beacon' },
  siren:      { label: 'Siren sweep',  description: 'Alternating long and short torch bursts.', pulses: 2, minGapFraction: 0.5, kind: 'siren' },
  wave:       { label: 'Stadium wave', description: 'An audience-wide pulse staggered by randomized device timing.', pulses: 1, minGapFraction: 1, kind: 'wave' },
  ripple:     { label: 'Ripple',       description: 'Paired pulses stagger across devices without needing a seating map.', pulses: 2, minGapFraction: 0.4, kind: 'ripple' },
  sparkle:    { label: 'Sparkle',      description: 'Each phone twinkles at a different point in the shared cycle.', pulses: 1, minGapFraction: 0.28, kind: 'sparkle' },
  twinkle:    { label: 'Twinkle',      description: 'A scattered, randomized constellation of brief pulses.', pulses: 1, minGapFraction: 0.84, kind: 'twinkle' },
  comet:      { label: 'Comet',        description: 'Brief scattered lights that work without a seating map.', pulses: 1, minGapFraction: 1, kind: 'comet' },
  morse:      { label: 'Morse',        description: 'A three-tap signal pattern with a long rest.', pulses: 3, minGapFraction: 0.18, kind: 'morse' },
  chase:      { label: 'Chase',        description: 'A longer staggered pulse sequence independent of seat assignments.', pulses: 1, minGapFraction: 1, kind: 'chase' },
  march:      { label: 'March',        description: 'A steady double-step for a team entrance.', pulses: 2, minGapFraction: 0.25, kind: 'march' },
  stutter:    { label: 'Stutter',      description: 'Three measured taps; the fixed rate governor still applies.', pulses: 3, minGapFraction: 0.18, kind: 'stutter' },
  crescendo:  { label: 'Crescendo',    description: 'A long torch hold followed by a measured release.', pulses: 1, minGapFraction: 1, kind: 'crescendo' },
  solid:      { label: 'Solid light', description: 'Hold the selected screen color; torches stay on while the cue runs.', pulses: 0, kind: 'solid' },
  rapidSparkle:{ label:'Rapid sparkles',description:'A scattered crowd shimmer; each phone stays under the set flash cap.',pulses:1,minGapFraction:0.22,kind:'rapidSparkle' },
});

export function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

export function maxRateForEffect(effect, enhancedProtection = true) {
  const spec = TORCH_EFFECTS[effect];
  if (!spec || spec.pulses === 0) return 0;
  const overallLimit = enhancedProtection ? ENHANCED_MAX_FLASHES_PER_SECOND : MAX_FLASHES_PER_SECOND;
  const minimumGap = 1000 / overallLimit;
  // The device governor limits the gap between rising edges, not just the
  // average pulse count. Include each pattern's closest intra-cycle spacing so
  // the advertised timing does not request edges that the governor must drop.
  const spacingLimit = (spec.minGapFraction || 1) * 1000 / (minimumGap * 1.05);
  return Math.min(overallLimit / spec.pulses, spacingLimit);
}

export function normalizeTorchSettings(effect, rate, enhancedProtection = true) {
  const spec = TORCH_EFFECTS[effect] ? effect : 'pulse';
  const cap = maxRateForEffect(spec, enhancedProtection);
  return { effect: spec, rate: cap ? clamp(rate, Math.min(0.25, cap), cap) : 0, maxRate: cap };
}

// Beat times are quantized to 20 ms and delta-encoded into a two-digit
// base64url alphabet for compact, bounded WebSocket delivery.
export function decodeBeatMap(encoded, durationMs = MAX_SHOW_DURATION_MS) {
  if (typeof encoded !== 'string' || encoded.length === 0 || encoded.length > MAX_BEAT_MAP_LENGTH || !Number.isSafeInteger(durationMs)) return null;
  const times = [];
  let elapsedUnits = 0, pending = null;
  for (const character of encoded) {
    const digit = BEAT_MAP_ALPHABET.indexOf(character);
    if (digit < 0) return null;
    const data = digit & 31, continuation = (digit & 32) !== 0;
    let deltaUnits;
    if (pending === null) {
      if (continuation) { pending = data; continue; }
      deltaUnits = data;
    } else {
      if (continuation) return null;
      deltaUnits = pending + data * 32;
      pending = null;
      if (deltaUnits < 32) return null;
    }
    if (times.length > 0 && deltaUnits * BEAT_MAP_QUANTUM_MS < 250) return null;
    elapsedUnits += deltaUnits;
    const at = elapsedUnits * BEAT_MAP_QUANTUM_MS;
    if (at >= durationMs || times.length >= MAX_BEAT_EVENTS) return null;
    times.push(at);
  }
  return pending === null && times.length > 0 ? times : null;
}

export function decodeBeatStyles(encoded, beatCount, styleTable) {
  if (typeof encoded !== 'string' || !Number.isSafeInteger(beatCount) || beatCount < 1 || beatCount > MAX_BEAT_EVENTS || encoded.length !== beatCount || !Array.isArray(styleTable) || styleTable.length < 1 || styleTable.length > MAX_BEAT_STYLES) return null;
  const styles = [];
  for (const character of encoded) {
    const index = BEAT_MAP_ALPHABET.indexOf(character);
    if (index < 0 || index >= styleTable.length) return null;
    styles.push(index);
  }
  return styles;
}

const beatMapCache = new WeakMap();
function getBeatTimes(plan) {
  if (!plan?.beatMap) return null;
  let times = beatMapCache.get(plan);
  if (!times) { times = decodeBeatMap(plan.beatMap, plan.durationMs); if (!times) return null; beatMapCache.set(plan, times); }
  return times;
}

// The controller compiles audio locally into a small, bounded cue sheet. Only
// effect parameters and cue timing cross the network; audio and track metadata
// stay in the controller's browser.
export function normalizeShowPlan(plan, enhancedProtection = true) {
  if (plan === null) return { ok: true, plan: null };
  if (!plan || Object.getPrototypeOf(plan) !== Object.prototype || Object.keys(plan).some((key) => !['durationMs', 'cues', 'beatMap', 'beatMode', 'beatStyles', 'beatStyleTable', 'anchorMs'].includes(key))) {
    return { ok: false, error: 'Show plan has an invalid structure' };
  }
  if (!Number.isSafeInteger(plan.durationMs) || plan.durationMs < 1_000 || plan.durationMs > MAX_SHOW_DURATION_MS) {
    return { ok: false, error: 'Show duration must be between 1 second and 10 minutes' };
  }
  if (plan.anchorMs !== undefined && (!Number.isSafeInteger(plan.anchorMs) || plan.anchorMs < -(plan.durationMs - 1_000) || plan.anchorMs > MAX_SHOW_ANCHOR_MS)) return { ok: false, error: 'Show score start offset is invalid' };
  if (plan.beatMap !== undefined && !decodeBeatMap(plan.beatMap, plan.durationMs)) return { ok: false, error: 'Beat keyframes have an invalid structure or timing' };
  if (plan.beatMode !== undefined && (!['detected', 'tempo-grid', 'beat-this'].includes(plan.beatMode) || plan.beatMap === undefined)) return { ok: false, error: 'Beat keyframe mode is unsupported' };
  if (plan.beatStyles !== undefined && plan.beatMap === undefined) return { ok: false, error: 'Beat styles require a beat timeline' };
  if ((plan.beatStyles === undefined) !== (plan.beatStyleTable === undefined)) return { ok: false, error: 'Beat keyframe styles are incomplete' };
  let beatStyles = null, beatStyleTable = null;
  if (plan.beatMap !== undefined && plan.beatStyles !== undefined) {
    const beatTimes = decodeBeatMap(plan.beatMap, plan.durationMs);
    if (!Array.isArray(plan.beatStyleTable) || plan.beatStyleTable.length < 1 || plan.beatStyleTable.length > MAX_BEAT_STYLES) return { ok: false, error: 'Beat style table exceeds the supported size' };
    beatStyles = decodeBeatStyles(plan.beatStyles, beatTimes.length, plan.beatStyleTable);
    if (!beatStyles) return { ok: false, error: 'Beat style keyframes have an invalid structure' };
    beatStyleTable = [];
    for (const style of plan.beatStyleTable) {
      if (!style || Object.getPrototypeOf(style) !== Object.prototype || Object.keys(style).some((key) => !['effect', 'screenColor'].includes(key)) || typeof style.effect !== 'string' || !Object.hasOwn(TORCH_EFFECTS, style.effect) || TORCH_EFFECTS[style.effect].pulses === 0 || typeof style.screenColor !== 'string' || !/^#[\da-f]{6}$/i.test(style.screenColor)) return { ok: false, error: 'A beat style contains an unsupported effect or color' };
      beatStyleTable.push({ effect: style.effect, screenColor: style.screenColor.toLowerCase() });
    }
  }
  if (!Array.isArray(plan.cues) || plan.cues.length < 1 || plan.cues.length > MAX_SHOW_CUES) {
    return { ok: false, error: `A show must contain between 1 and ${MAX_SHOW_CUES} cues` };
  }
  const cues = [];
  let previousAt = -1_000;
  for (const cue of plan.cues) {
    if (!cue || Object.getPrototypeOf(cue) !== Object.prototype || Object.keys(cue).some((key) => !['at', 'effect', 'rate', 'screenColor', 'accentColor', 'group'].includes(key))) {
      return { ok: false, error: 'A show cue has an invalid structure' };
    }
    if (!Number.isSafeInteger(cue.at) || cue.at < 0 || cue.at >= plan.durationMs || cue.at - previousAt < 1_000 ||
        typeof cue.effect !== 'string' || !Object.hasOwn(TORCH_EFFECTS, cue.effect) ||
        typeof cue.rate !== 'number' || !Number.isFinite(cue.rate) || cue.rate < 0 || cue.rate > 3 ||
        typeof cue.screenColor !== 'string' || !/^#[\da-f]{6}$/i.test(cue.screenColor) ||
        typeof cue.accentColor !== 'string' || !/^#[\da-f]{6}$/i.test(cue.accentColor) ||
        (cue.group !== undefined && cue.group !== null && (!Number.isSafeInteger(cue.group) || cue.group < 0 || cue.group >= 6))) {
      return { ok: false, error: 'A show cue contains an unsupported effect or value' };
    }
    if (cues.length === 0 && cue.at !== 0) return { ok: false, error: 'The first show cue must begin at zero' };
    const normalized = normalizeTorchSettings(cue.effect, cue.rate, enhancedProtection);
    cues.push({ at: cue.at, effect: normalized.effect, rate: normalized.rate, screenColor: cue.screenColor.toLowerCase(), accentColor: cue.accentColor.toLowerCase(), group: cue.group ?? null });
    previousAt = cue.at;
  }
  return { ok: true, plan: { durationMs: plan.durationMs, cues, ...(plan.anchorMs === undefined ? {} : { anchorMs: plan.anchorMs }), ...(plan.beatMap === undefined ? {} : { beatMap: plan.beatMap }), ...(plan.beatMode === undefined ? {} : { beatMode: plan.beatMode }), ...(beatStyles ? { beatStyles: plan.beatStyles, beatStyleTable } : {}) } };
}

export function showCueAt(plan, elapsedMs) {
  if (!plan || !Array.isArray(plan.cues) || !Number.isFinite(elapsedMs) || elapsedMs < 0 || elapsedMs >= plan.durationMs) return null;
  let low = 0;
  let high = plan.cues.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (plan.cues[middle].at <= elapsedMs) low = middle + 1;
    else high = middle - 1;
  }
  return high >= 0 ? plan.cues[high] : null;
}

export function showStateAt(state, serverTimeMs, groupIndex = null) {
  if (!state?.showPlan || state.status !== 'running') return state;
  const sectionLook = groupIndex === null ? null : state.sectionEffects?.[groupIndex];
  const anchorMs = state.showPlan.anchorMs || 0;
  const elapsed = serverTimeMs - state.startedAt - anchorMs;
  const cue = showCueAt(state.showPlan, elapsed);
  if (!cue || (cue.group !== null && cue.group !== groupIndex)) {
    return sectionLook ? { ...state, ...sectionLook } : { ...state, status: 'idle', torchEnabled: false };
  }
  const beatTimes = getBeatTimes(state.showPlan);
  let beatIndex = -1, beatPulseAt = null;
  if (beatTimes) {
    let low = 0, high = beatTimes.length;
    while (low < high) { const middle = (low + high) >> 1; if (beatTimes[middle] <= elapsed) low = middle + 1; else high = middle; }
    beatIndex = low - 1;
    if (beatIndex >= 0 && elapsed - beatTimes[beatIndex] < BEAT_EVENT_WINDOW_MS) beatPulseAt = state.startedAt + anchorMs + beatTimes[beatIndex];
  }
  const styleIndex = beatIndex >= 0 && state.showPlan.beatStyles ? BEAT_MAP_ALPHABET.indexOf(state.showPlan.beatStyles[beatIndex]) : -1;
  const beatStyle = styleIndex >= 0 ? state.showPlan.beatStyleTable?.[styleIndex] : null;
  return { ...state, ...(sectionLook || {}), effect: sectionLook?.effect || beatStyle?.effect || cue.effect, rate: sectionLook?.rate ?? cue.rate, screenColor: sectionLook?.screenColor || beatStyle?.screenColor || cue.screenColor, accentColor: sectionLook?.accentColor || beatStyle?.screenColor || cue.accentColor, startedAt: state.startedAt + anchorMs + cue.at, beatIndex, beatPulseAt };
}

const mod = (n, m) => ((n % m) + m) % m;
function hash01(n) {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

// Pure, time-derived torch program. It returns only an on/off request; physical
// LEDs do not expose brightness ramps consistently across browsers and hardware.
export function sampleTorch(state, serverTimeMs, audienceSeed = 0, audienceIndex = 0, audienceTotal = 1) {
  if (!state || state.status !== 'running' || !state.torchEnabled) return false;
  const spec = TORCH_EFFECTS[state.effect];
  if (!spec) return false;
  if (serverTimeMs < state.startedAt) return false;
  if (state.showPlan?.beatMap) {
    if (!Number.isFinite(state.beatPulseAt) || serverTimeMs < state.beatPulseAt) return false;
    const elapsed = serverTimeMs - state.beatPulseAt;
    switch (state.effect) {
      case 'doubleBeat': case 'heartbeat': case 'ripple': case 'march': case 'siren': return elapsed < 75 || (elapsed >= 180 && elapsed < 255);
      case 'stutter': case 'morse': return elapsed < 55 || (elapsed >= 105 && elapsed < 160) || (elapsed >= 210 && elapsed < 265);
      case 'beacon': case 'crescendo': return elapsed < 160;
      case 'wave': case 'comet': case 'chase': {
        const spread = hash01((audienceSeed | 0) ^ (state.beatIndex | 0)) * 150;
        return elapsed >= spread && elapsed < spread + 65;
      }
      case 'sparkle': case 'rapidSparkle': {
        const spread = hash01((audienceSeed | 0) ^ (state.beatIndex | 0)) * 150;
        return elapsed >= spread && elapsed < spread + 60;
      }
      case 'twinkle': return elapsed < 55 || (elapsed >= 150 && elapsed < 205);
      default: return elapsed < BEAT_PULSE_MS;
    }
  }
  if (spec.kind === 'solid') return true;
  const rate = normalizeTorchSettings(state.effect, state.rate, state.enhancedProtection).rate;
  if (!rate) return false;
  const period = 1000 / rate;
  const t = Math.max(0, serverTimeMs - state.startedAt);
  const basePhase = mod(t, period) / period;
  const split = (windows) => windows.some(([from, to]) => basePhase >= from && basePhase < to);

  switch (spec.kind) {
    case 'pulse': return basePhase < 0.22;
    case 'double': return split([[0.04, 0.16], [0.36, 0.48]]);
    case 'heartbeat': return split([[0.04, 0.13], [0.22, 0.31]]);
    case 'beacon': return basePhase < 0.12;
    case 'siren': return split([[0.02, 0.27], [0.52, 0.62]]);
    case 'wave':
    case 'ripple': {
      const shift = hash01((audienceSeed | 0) ^ 0x51ed270b) * period * 0.8;
      const phase = mod(t - shift, period) / period;
      return spec.kind === 'wave' ? phase < 0.16 : phase < 0.1 || (phase >= 0.4 && phase < 0.5);
    }
    case 'sparkle': {
      const cycle = Math.floor(t / period);
      const offset = 0.1 + hash01((audienceSeed | 0) ^ cycle) * 0.72;
      return basePhase >= offset && basePhase < offset + 0.08;
    }
    case 'rapidSparkle': {
      const cycle = Math.floor(t / period);
      const phase = mod(t, period) / period;
      const lane = mod(audienceIndex, Math.max(1, audienceTotal));
      const offset = 0.04 + hash01((audienceSeed | 0) ^ cycle ^ Math.imul(lane + 1, 0x45d9f3b)) * 0.78;
      const skips = hash01((audienceSeed | 0) ^ cycle ^ Math.imul(lane + 3, 0x27d4eb2d));
      return skips > 0.14 && phase >= offset && phase < offset + 0.09;
    }
    case 'twinkle': {
      const cycle = Math.floor(t / (period * 3));
      const phase = mod(t, period * 3) / (period * 3);
      const pick = hash01((audienceSeed | 0) ^ cycle);
      const at = 0.08 + pick * 0.72;
      return phase >= at && phase < at + 0.035;
    }
    case 'comet':
    case 'chase': {
      const normalized = mod(t / period - hash01((audienceSeed | 0) ^ 0x2c1b3c6d) * 0.8, 1);
      return spec.kind === 'comet' ? normalized < 0.12 : normalized < 0.18;
    }
    case 'morse': return split([[0.02, 0.08], [0.20, 0.26], [0.38, 0.44]]);
    case 'march': return split([[0.03, 0.15], [0.28, 0.40]]);
    case 'stutter': return split([[0.02, 0.09], [0.20, 0.27], [0.38, 0.45]]);
    case 'crescendo': return basePhase < 0.58;
    default: return false;
  }
}

// Device-side backstop: at most three rising edges in any rolling second,
// plus a 333 ms (or 667 ms in enhanced mode) minimum gap. Falling edges always
// pass so Stop is immediate.
export function createTorchGovernor() {
  let isOn = false;
  const risingEdges = [];
  return function governTorch(wanted, nowMs, enhancedProtection = true) {
    if (!wanted) { isOn = false; return false; }
    if (isOn) return true;
    const windowMs = 1000;
    while (risingEdges.length && nowMs - risingEdges[0] >= windowMs) risingEdges.shift();
    const minimumGap = 1000 / (enhancedProtection ? ENHANCED_MAX_FLASHES_PER_SECOND : MAX_FLASHES_PER_SECOND);
    const previous = risingEdges[risingEdges.length - 1] ?? -Infinity;
    if (risingEdges.length >= MAX_FLASHES_PER_SECOND || nowMs - previous < minimumGap) return false;
    risingEdges.push(nowMs); isOn = true;
    return true;
  };
}
