import assert from 'node:assert/strict';
import test from 'node:test';
import { renderTableScore } from '../src/table-score.js';

test('the complete stereo score fits the mix and carries its release across the loop', () => {
  const rate = 24000;
  const [left, right] = renderTableScore(rate);
  assert.equal(left.length, 72 * rate);
  assert.equal(right.length, left.length);
  let stereoDifference = 0;
  let peak = 0;
  // Every phrase must have audible energy, including the quieter final cadence.
  for (let start = 0; start < left.length; start += rate) {
    let energy = 0;
    for (let i = start; i < start + rate; i++) {
      energy += left[i] ** 2 + right[i] ** 2;
      peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
      stereoDifference += (left[i] - right[i]) ** 2;
    }
    assert(energy / (2 * rate) > 0.0001);
  }
  assert(peak < 0.9 && peak > 0.3);
  assert(stereoDifference / left.length > 0.0001);
  for (const channel of [left, right]) {
    assert(Math.abs(channel[0] - channel.at(-1)) < 0.015);
  }
});
