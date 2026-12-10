// Each recording holds six one-second slots in this order.
const calls = ['chi', 'pon', 'kan', 'riichi', 'ron', 'tsumo'];
const seatPans = [0, 0.38, 0, -0.38];

const impacts = {
  // Pairs of tiles have a brighter, longer ring than a tile landing on felt.
  discard: { modes: [510, 1450, 3280], decay: 0.016, gain: 0.46, noise: 0.28 },
  draw:    { modes: [730, 2060, 4260], decay: 0.010, gain: 0.20, noise: 0.42 },
  stick:   { modes: [850, 2370, 3860], decay: 0.030, gain: 0.33, noise: 0.16 },
  meld:    { modes: [625, 1610, 3690], decay: 0.020, gain: 0.37, noise: 0.27 },
};

function makeImpact(context, profile) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(rate * 0.18), rate);
  const data = buffer.getChannelData(0);
  const tuning = 0.94 + Math.random() * 0.12;
  const modes = profile.modes.map(frequency => 2 * Math.PI * frequency * tuning);
  let previousNoise = 0;

  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    const noise = Math.random() - 0.5;
    const tap = (noise - previousNoise) * Math.exp(-t / 0.003) * profile.noise;
    previousNoise = noise;
    const body = 0.48 * Math.sin(t * modes[0]) * Math.exp(-t / profile.decay);
    const edge = 0.31 * Math.sin(t * modes[1]) * Math.exp(-t / (profile.decay * 0.62));
    const ring = 0.23 * Math.sin(t * modes[2]) * Math.exp(-t / (profile.decay * 0.34));
    data[i] = (tap + body + edge + ring) * Math.min(1, t / 0.0007);
  }
  return buffer;
}

const options = { muted: false, volume: 0.68, voice: true, effects: true };
const recordings = new Map();
const impactBuffers = new Map();
const live = new Set();
let context;
let master;
let lastDeclaration = -1;
let generation = 0;
let voiceGeneration = 0;

function configure(next = {}) {
  for (const key of ['muted', 'voice', 'effects']) {
    if (typeof next[key] === 'boolean') options[key] = next[key];
  }
  if (Number.isFinite(next.volume)) options.volume = Math.max(0, Math.min(1, next.volume));
  if (master) {
    master.gain.setTargetAtTime(options.muted ? 0 : options.volume, context.currentTime, 0.008);
  }
  if (options.muted || !options.volume) clear();
  else if (!options.voice) {
    voiceGeneration++;
    lastDeclaration = -1;
    stopSources('voice');
  }
  if (!options.effects) stopSources('effect');
}

function loadRecording(seat) {
  if (!recordings.has(seat)) {
    const url = new URL(`audio/seat-${seat}.mp3`, document.baseURI);
    const pending = fetch(url).then(response => {
      if (!response.ok) throw new Error(`Voice file unavailable (${response.status})`);
      return response.arrayBuffer();
    }).then(data => context.decodeAudioData(data)).catch(() => {
      recordings.delete(seat);
      return null;
    });
    recordings.set(seat, pending);
  }
  return recordings.get(seat);
}

// Call directly from a user gesture. Later gestures also resume interrupted iOS sessions.
function unlock() {
  const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Audio) return;
  if (!context) {
    context = new Audio({ latencyHint: 'interactive' });
    master = context.createGain();
    master.gain.value = options.muted ? 0 : options.volume;
    master.connect(context.destination);
  }
  if (context.state !== 'running') context.resume().catch(() => {});
  if (options.voice && !options.muted) {
    seatPans.forEach((_, seat) => loadRecording(seat));
  }
}

function stopSources(group) {
  for (const source of live) {
    if (!group || source.group === group) source.stop();
  }
}

function clear() {
  generation++;
  lastDeclaration = -1;
  stopSources();
}

function play(buffer, { group, seat, gain, time, offset = 0, duration, rate = 1 }) {
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  source.group = group;
  const level = context.createGain();
  level.gain.value = gain;
  source.connect(level);
  const pan = context.createStereoPanner?.();
  if (pan) {
    pan.pan.value = seatPans[seat] || 0;
    level.connect(pan).connect(master);
  } else {
    level.connect(master);
  }
  live.add(source);
  source.onended = () => {
    live.delete(source);
    source.disconnect();
    level.disconnect();
    pan?.disconnect();
  };
  source.start(time, offset, duration ?? buffer.duration - offset);
}

async function declare(call, seat = 0) {
  const slot = calls.indexOf(call);
  if (slot < 0 || !options.voice || options.muted || !options.volume || !context || document.hidden) return;
  const speaker = seatPans[seat] !== undefined ? seat : 0;
  const request = generation;
  const currentVoices = voiceGeneration;
  const buffer = await loadRecording(speaker);
  if (!buffer || context.state !== 'running' || request !== generation ||
      currentVoices !== voiceGeneration || document.hidden) return;
  // Two players can win on the same discard. Leave room to hear both announcements.
  lastDeclaration = Math.max(context.currentTime, lastDeclaration + 0.4);
  play(buffer, { group: 'voice', seat: speaker, gain: 0.94, time: lastDeclaration, offset: slot, duration: 1 });
}

function tap(kind, seat, delay, scale = 1) {
  const profile = impacts[kind];
  if (!impactBuffers.has(kind)) {
    impactBuffers.set(kind, Array.from({ length: 3 }, () => makeImpact(context, profile)));
  }
  const variants = impactBuffers.get(kind);
  const buffer = variants[Math.floor(Math.random() * variants.length)];
  play(buffer, {
    group: 'effect', seat, gain: scale * profile.gain, time: context.currentTime + delay,
    rate: 0.96 + Math.random() * 0.08,
  });
}

function effect(kind, seat = 0) {
  if (!context || context.state !== 'running' || !options.effects || options.muted ||
      !options.volume || document.hidden) return;
  if (kind === 'deal') {
    [0, 0.046, 0.095, 0.18, 0.222, 0.27].forEach((t, i) => tap('draw', i % 4, t, 0.9));
  } else if (kind === 'result') {
    [0, 0.056, 0.083, 0.118].forEach((t, i) => tap('meld', seat, t, 1 - i * 0.12));
  } else if (Object.hasOwn(impacts, kind)) {
    tap(kind, seat, 0);
    if (kind === 'meld') tap('meld', seat, 0.055, 0.70);
  }
}

export const sound = { unlock, declare, effect, configure, clear };
