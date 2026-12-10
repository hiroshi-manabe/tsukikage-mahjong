import assert from 'node:assert/strict';
import test from 'node:test';
import Majiang from '@kobalab/majiang-core';
import { bonusTile, bonusCount } from '../src/dora.js';

test('displayed dora agrees with the scoring engine for every legal indicator', () => {
  for (const suit of 'mpsz') {
    for (const rank of suit === 'z' ? '1234567' : '0123456789') {
      const indicator = suit + rank;
      assert.equal(bonusTile(indicator), Majiang.Shan.zhenbaopai(indicator), indicator);
    }
  }
});

test('a red five keeps its own bonus and counts each matching revealed indicator', () => {
  const bonuses = ['s4', 'z7', 's4', 'z4', 'm9'].map(bonusTile);
  assert.equal(bonusCount('s0', bonuses), 3);
  assert.equal(bonusCount('s5', bonuses), 2);
  assert.equal(bonusCount('m0', bonuses), 1);
  assert.equal(bonusCount('z5', bonuses), 1);
  assert.equal(bonusCount('z1', bonuses), 1);
  assert.equal(bonusCount('m1', bonuses), 1);
  assert.equal(bonusCount('p5', bonuses), 0);
});
