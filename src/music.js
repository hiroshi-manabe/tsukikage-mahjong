export function createTableMusic(context, master) {
  const mix = context.createGain();
  mix.gain.value = 0;
  mix.connect(master);
  let enabled = false;
  let volume = 0;
  let ducked = false;
  let worker;
  let buffer;
  let source;
  let gate;
  let start;
  let offset = 0;

  function play() {
    source = context.createBufferSource();
    source.group = 'music';
    source.buffer = buffer;
    source.loop = true;
    gate = context.createGain();
    start = context.currentTime;
    gate.gain.setValueAtTime(0, start);
    gate.gain.linearRampToValueAtTime(1, start + 0.09);
    source.connect(gate).connect(mix);
    source.start(start, offset);
  }

  function prepare() {
    try {
      worker = new Worker(new URL('./music-render.worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => {
        buffer = context.createBuffer(2, data.channels[0].length, data.rate);
        data.channels.forEach((channel, index) => buffer.copyToChannel(channel, index));
        worker = null;
        if (enabled && context.state === 'running') play();
      };
      worker.onerror = () => {
        worker?.terminate();
        worker = null;
      };
    } catch {
      // A match can continue even if the browser cannot start an audio-render worker.
      worker = null;
    }
  }

  function pause() {
    if (worker) {
      worker.onmessage = worker.onerror = null;
      worker.terminate();
      worker = null;
    }
    if (!source) return;
    const now = context.currentTime;
    offset = (offset + now - start) % buffer.duration;
    const ending = source;
    const fade = gate;
    // A suspended context can only run its stop event after the next resume.
    const duration = context.state === 'running' ? 0.065 : 0;
    fade.gain.cancelScheduledValues(now);
    fade.gain.setValueAtTime(Math.min(1, (now - start) / 0.09), now);
    fade.gain.linearRampToValueAtTime(0, now + duration);
    ending.onended = () => {
      ending.disconnect();
      fade.disconnect();
    };
    ending.stop(now + duration);
    source = gate = null;
  }

  function adjustLevel() {
    const now = context.currentTime;
    mix.gain.cancelScheduledValues(now);
    mix.gain.setTargetAtTime(volume * (ducked ? 0.32 : 1), now, ducked ? 0.025 : 0.12);
  }

  return {
    update(active, nextVolume, atTable) {
      if (volume !== nextVolume) {
        volume = nextVolume;
        adjustLevel();
      }
      if (active !== enabled) {
        enabled = active;
        if (!active) pause();
        else if (buffer) play();
        else prepare();
      }
      if (!atTable) offset = 0;
    },
    duck(value) {
      if (value === ducked) return;
      ducked = value;
      adjustLevel();
    },
  };
}
