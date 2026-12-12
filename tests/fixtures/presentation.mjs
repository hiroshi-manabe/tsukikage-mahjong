import assert from 'node:assert/strict';
import Majiang from '@kobalab/majiang-core';
import { DEFAULT_RULES } from '../../src/engine/rules.js';

export function presentationCheckpoint(opponent = false) {
  // The core deals thirteen consecutive tiles to each seat, from the end of the wall.
  const hands = ['m123456789p34s22', 'm123p4678s34679z2', 'm24568p2679s468z3', 'm13479p467s1358z4'];
  if (opponent) [hands[0], hands[1]] = [hands[1], hands[0]];
  const draws = opponent ? 'z5 z1 z6 z7 p1 p2'
    : 's9 z5 z6 z7 z7 z6 z5 z7 m1 z3 z4 z6 s1 z2 p9 z4 p7 z3 z2 z3 z1 z5 z6 z7 p2';
  const planned = hands.flatMap(hand => Array.from(hand.matchAll(/([mpsz])(\d+)/g))
    .flatMap(([, suit, digits]) => Array.from(digits, digit => suit + digit))).concat(draws.split(' '));
  const rest = new Majiang.Shan(Majiang.rule())._pai.sort();
  function take(code) {
    const index = rest.indexOf(code);
    assert.notEqual(index, -1, 'Fixture exceeds the supply of ' + code);
    return rest.splice(index, 1)[0];
  }
  planned.forEach(take);
  const dora = take('m8'), ura = take('s1');
  const wall = [...rest, ...planned.reverse()];
  wall.splice(4, 0, dora);
  wall.splice(9, 0, ura);
  return {
    version: 1, rules: { ...DEFAULT_RULES, length: 'single' },
    names: ['あなた', '旅人', '白鶴', '夜梟'], firstDealer: 0,
    round: { wall, zhuangfeng: 0, jushu: 0, changbang: 0, lizhibang: 0, maxHand: 0,
      defen: [25000, 25000, 25000, 25000] },
    // Five drawn-tile discards and a declined chi leave five discards in each river.
    decisions: opponent ? [] : [12, 12, 12, 12, 1, 12],
  };
}
