import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';
import { roundResult, WINDS } from '../src/engine/presentation.js';
import { yakuClip } from '../src/yaku-voice.js';

test('every scored Japanese label and dora count has a distinct narration cue', () => {
  const scoringSource = new URL('./hule.js', import.meta.resolve('@kobalab/majiang-core'));
  const labels = new Set(Array.from(readFileSync(scoringSource, 'utf8')
    .matchAll(/\bname:\s*'([^']+)'/g), match => match[1]));
  const hupai = [];
  for (const label of labels) {
    if (label === '自風 ' || label === '場風 ') {
      for (const wind of WINDS) hupai.push({ name: label + wind, fanshu: 1 });
    } else if (['ドラ', '赤ドラ', '裏ドラ'].includes(label)) {
      // Five visible indicators (four kans) and four copies of a target tile.
      // The table rules supply at most one red five per suit.
      const maximum = label === '赤ドラ' ? 3 : 20;
      for (let count = 1; count <= maximum; count++) hupai.push({ name: label, fanshu: count });
    } else {
      hupai.push({ name: label, fanshu: 1 });
    }
  }
  const model = { player_id: [0, 1, 2, 3], defen: [25000, 25000, 25000, 25000] };
  const score = { l: 0, shoupai: 'm123456789p123z11', fenpei: [0, 0, 0, 0], hupai };
  const { yaku } = roundResult(model, { hule: score });
  assert.ok(yaku.length >= 94, 'all known labels should be exercised');
  assert.deepEqual(yaku.filter(item => item.name.includes('么')).map(item => item.name).sort(),
    ['断么九', '混全帯么九', '純全帯么九'].sort());
  const cues = yaku.map(item => {
    const cue = yakuClip(item);
    assert.ok(cue, `missing ${item.name} ${item.han}`);
    assert.ok(cue[0] >= 0 && cue[1] > 200, `empty cue for ${item.name}`);
    const individual = new URL(`../public/audio/yaku/${cue[2]}.mp3`, import.meta.url);
    const bytes = statSync(individual).size;
    assert.ok(bytes > 1000 && bytes < 20000, `unexpected recording size for ${item.name}`);
    return cue;
  }).sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < cues.length; i++) {
    assert.ok(cues[i][0] >= cues[i - 1][0] + cues[i - 1][1], 'narration cues must not overlap');
  }
});

test('an unknown yaku or an invalid bonus count can be skipped', () => {
  assert.equal(yakuClip({ name: 'unknown' }), null);
  assert.equal(yakuClip({ name: 'ドラ', han: 0 }), null);
  assert.equal(yakuClip({ name: '赤ドラ', han: 4 }), null);
});
