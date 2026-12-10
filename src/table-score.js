// 「水面の月」 / Moon on the Water. One bar contains six eighth notes.
// Each melody note gives its onset in the bar, MIDI pitch, and length in eighths.
const eighth = 0.375;
const theme = [
  [[1, 69, 1.8], [3, 72, 0.85], [4, 74, 1.7]],
  [[0.5, 76, 2.3], [3.5, 74, 1], [5, 69, 0.85]],
  [[1, 67, 1.5], [2.75, 69, 0.7], [4, 72, 2]],
  [[0, 69, 3.2]],
  [[0.75, 74, 2], [3.5, 76, 0.8], [4.5, 79, 1.25]],
  [[0, 76, 2.6], [3.5, 72, 1.6]],
  [[0.5, 69, 1.4], [2.5, 67, 1], [4, 64, 1.7]],
  [[0.5, 62, 3.4]],
];

const bridge = [
  [[0.75, 67, 3], [4.5, 69, 1.2]],
  [[0, 72, 3.5], [4.25, 74, 1.3]],
  [[0, 76, 2.6], [3.25, 79, 1.5]],
  [[0.5, 76, 3.8]],
  [[0, 74, 2.4], [3.5, 72, 1.8]],
  [[1, 69, 3.3]],
  [[0.5, 67, 2], [3.5, 64, 1.75]],
  [[0, 69, 3.4]],
];
const answers = [
  [], [[1, 67, 3.4]], [], [[1, 64, 2], [3.5, 67, 1.6]],
  [], [[1.5, 69, 3]], [], [[1, 67, 1.9], [3.25, 64, 2.2]],
];

// The second string's open voicings shift beneath each return of the melody.
const openStrings = [
  [[50,57,64], [48,55,64], [43,55,62], [45,57,64], [47,54,62], [48,55,64], [43,55,62], [45,57,64]],
  [[50,57,64], [52,59,67], [48,55,64], [43,55,62], [47,54,62], [48,55,64], [45,55,64], [50,57,62]],
  [[43,55,62], [48,55,64], [52,59,67], [47,54,62], [48,55,64], [43,55,62], [52,59,67], [45,55,64]],
  [[50,57,64], [48,55,64], [43,55,62], [45,57,64], [47,54,62], [48,55,64], [45,55,64], [50,57,64]],
];

function score(visit) {
  for (let section = 0; section < openStrings.length; section++) {
    openStrings[section].forEach(([root, fifth, color], bar) => {
      const start = (section * 8 + bar) * 6;
      const play = (instrument, onset, pitch, length, strength) =>
        visit(instrument, (start + onset) * eighth, pitch, length * eighth, strength);

      play('bass', 0, root, 4.3, 0.58);
      const upbeat = bar % 2 === 0 ? 2.1 : 1.55;
      play('string', upbeat, fifth, 2.6, 0.29);
      play('string', bar % 2 === 0 ? 4.45 : 3.65, color, 2.8, 0.3);
      const lead = section === 2 ? 'flute' : 'string';
      let line = section === 2 ? bridge[bar] : theme[bar];
      if (section === 3 && bar === 6) line = [[0.5, 72, 1.5], [2.5, 69, 1.1], [4, 64, 1.8]];
      if (section === 3 && bar === 7) line = [[0.5, 62, 4.6]];
      line.forEach(([onset, pitch, length], i) => {
        play(lead, onset, pitch, length, i === 0 ? 0.78 : 0.66);
      });

      if (section === 1 || section === 3 && bar < 6) {
        for (const [onset, pitch, length] of answers[bar]) play('flute', onset, pitch, length, 0.43);
      }
      if (section === 2 && bar % 2 === 1) play('string', 5.05, color + 12, 1.7, 0.38);
    });
  }
}

// Shape upper string partials separately so the pick attack opens into a softer body.
function synthesize(instrument, pitch, duration, rate) {
  const flute = instrument === 'flute';
  const bass = instrument === 'bass';
  const frequency = 440 * 2 ** ((pitch - 69) / 12);
  const length = duration + (flute ? 0.16 : 0.42);
  const samples = new Float32Array(Math.ceil(length * rate));
  let noiseSeed = pitch;
  let air = 0;
  let phase = 0;
  const turn = 2 * Math.PI;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    if (flute) {
      noiseSeed = (Math.imul(noiseSeed, 1664525) + 1013904223) | 0;
      air += (noiseSeed / 0x80000000 - air) * 0.17;
      const vibrato = 0.0028 * Math.min(1, t / 0.48) * Math.sin(turn * 4.65 * t);
      phase += turn * frequency / rate * (1 + vibrato - 0.0045 * Math.exp(-t / 0.075));
      const attack = 1 - Math.exp(-t / 0.104);
      const release = Math.min(1, (length - t) / 0.22);
      samples[i] = attack * release ** 2 * (0.27 * Math.sin(phase) + 0.055 * Math.sin(2 * phase)
        + 0.041 * Math.sin(3 * phase) + 0.036 * air) * (0.95 + 0.05 * Math.sin(turn * 1.1 * t));
    } else {
      phase = turn * frequency * (t + 0.00019 * (1 - Math.exp(-t / 0.032)));
      const warmth = Math.exp(-t / (bass ? 0.76 : 0.66));
      const attack = 1 - Math.exp(-t / (bass ? 0.015 : 0.004));
      const damp = Math.exp(-Math.max(0, t - duration) / 0.075);
      const body = 0.54 * Math.sin(phase) + 0.22 * Math.sin(phase * 2.0007) * Math.exp(-t / 0.52);
      const pick = 0.17 * Math.sin(phase * 3.003) + 0.09 * Math.sin(phase * 5.012);
      samples[i] = attack * damp * warmth * (body + pick * Math.exp(-t / (bass ? 0.061 : 0.19)));
    }
  }
  return samples;
}

// Mix through the loop boundary, including each string's decay and room reflections.
export function renderTableScore(rate = 24000) {
  const frames = Math.round(32 * 6 * eighth * rate);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  const cache = new Map();
  function mix(samples, time, leftLevel, rightLevel) {
    let frame = Math.round(time * rate) % frames;
    for (const sample of samples) {
      left[frame] += sample * leftLevel;
      right[frame] += sample * rightLevel;
      if (++frame === frames) frame = 0;
    }
  }
  score((instrument, time, pitch, duration, velocity) => {
    const key = instrument + '/' + pitch + '/' + duration;
    if (!cache.has(key)) cache.set(key, synthesize(instrument, pitch, duration, rate));
    const samples = cache.get(key);
    const pan = instrument === 'flute' ? 0.28 : instrument === 'string' ? -0.17 : 0;
    mix(samples, time, velocity * (1 - pan) * 0.73, velocity * (1 + pan) * 0.73);
    mix(samples, time + 0.051, velocity * 0.052, velocity * 0.11);
    mix(samples, time + 0.139, velocity * 0.071, velocity * 0.034);
    mix(samples, time + 0.253, velocity * 0.02, velocity * 0.04);
  });
  return [left, right];
}
