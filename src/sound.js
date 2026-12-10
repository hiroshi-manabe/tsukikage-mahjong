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

// Frequency, onset and ringing time. The entry phrase uses D, G and A.
const menuPhrases = {
  select: [[440, 0, 0.26]],
  back: [[293.66, 0, 0.22]],
  enter: [[293.66, 0, 0.47], [392, 0.17, 0.42], [440, 0.37, 0.66]],
};

function makeMenuPhrase(notes) {
  const rate = context.sampleRate;
  const length = Math.max(...notes.map(([, start, duration]) => start + duration));
  const buffer = context.createBuffer(1, Math.ceil(rate * length), rate);
  const samples = buffer.getChannelData(0);
  for (const [frequency, start, duration] of notes) {
    const offset = Math.round(start * rate);
    const count = Math.min(Math.round(duration * rate), samples.length - offset);
    for (let i = 0; i < count; i++) {
      const t = i / rate;
      // The picked string starts slightly sharp. Upper partials fade faster than its body.
      const phase = 2 * Math.PI * frequency * (t + 0.00025 * (1 - Math.exp(-t / 0.018)));
      const body = 0.48 * Math.sin(phase) + 0.12 * Math.sin(phase * 2.002);
      const bright = 0.24 * Math.sin(phase * 3.006) + 0.11 * Math.sin(phase * 5.018);
      const attack = Math.min(1, t / 0.002);
      const release = Math.min(1, (count - 1 - i) / (rate * 0.012));
      samples[offset + i] += attack * release * Math.exp(-4.8 * t / duration)
        * (body + bright * Math.exp(-t / 0.043));
    }
  }
  return buffer;
}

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
const menuBuffers = new Map();
const live = new Set();
let context;
let master;
let resuming;
let menuRequest = 0;
let lastSelect = -Infinity;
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
  if (!options.effects) {
    menuRequest++;
    stopSources('effect');
    stopSources('menu');
  }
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
  if (context.state !== 'running' && !resuming) {
    resuming = context.resume().catch(() => {}).finally(() => { resuming = null; });
  }
  if (options.voice && !options.muted) {
    seatPans.forEach((_, seat) => loadRecording(seat));
  }
  return resuming;
}

function stopSources(group) {
  for (const source of live) {
    if (!group || source.group === group) source.stop();
  }
}

function clear() {
  generation++;
  menuRequest++;
  lastSelect = -Infinity;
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

async function menu(kind) {
  if (!Object.hasOwn(menuPhrases, kind) || !options.effects || options.muted ||
      !options.volume || document.hidden) return;
  const now = performance.now();
  if (kind === 'select' && now - lastSelect < 100) return;
  if (kind === 'select') lastSelect = now;
  const request = ++menuRequest;
  // resume() can still be pending between pointerup and the first click on WebKit.
  await unlock();
  if (context?.state !== 'running' || request !== menuRequest || document.hidden ||
      performance.now() - now > 1000) return;
  if (!menuBuffers.has(kind)) menuBuffers.set(kind, makeMenuPhrase(menuPhrases[kind]));
  play(menuBuffers.get(kind), { group: 'menu', seat: 0, gain: 0.36, time: context.currentTime });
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

export const sound = { unlock, declare, effect, menu, configure, clear };
