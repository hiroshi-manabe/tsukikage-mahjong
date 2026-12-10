// A legal dealer hand that can call all four concealed kans in one turn.
import assert from 'node:assert/strict';
import Majiang from '@kobalab/majiang-core';
import { DEFAULT_RULES } from '../src/engine/rules.js';

const indicators = ['m4', 'm4', 'z7', 's9', 'p4'];
const bonuses = ['m5', 'm5', 'z5', 's1', 'p5'];
function checkpoint() {
  const pool = new Majiang.Shan(Majiang.rule())._pai.sort();
  const take = code => {
    const index = pool.indexOf(code);
    assert.notEqual(index, -1, 'Too many copies of ' + code);
    return pool.splice(index, 1)[0];
  };
  const hand = 'm1 m1 m1 m1 p1 p1 p1 s1 s1 s1 z1 z1 z1'.split(' ').map(take);
  const firstDraw = take('z1');
  const deadWall = ['s1', 'p1', 'm6', 'm6', ...indicators].map(take);
  const otherHands = pool.splice(0, 39);
  return {
    version: 1, firstDealer: 0, rules: { ...DEFAULT_RULES, length: 'single' },
    names: ['あなた', '紅狐', '白鶴', '夜梟'], decisions: [],
    round: {
      wall: [...deadWall, ...pool, firstDraw, ...otherHands.reverse(), ...hand.reverse()],
      zhuangfeng: 0, jushu: 0, changbang: 0, lizhibang: 0, maxHand: 0, defen: [25000, 25000, 25000, 25000],
    },
  };
}

export async function fourKans(page, url) {
  await page.addInitScript(save => {
    localStorage.setItem('tsukikage.v1.checkpoint', JSON.stringify(save));
    localStorage.setItem('tsukikage.v1.prefs', JSON.stringify({ speed: 2, muted: true, confirm: false }));
  }, checkpoint());
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('button[data-cmd="resume"]:visible').click();

  const faces = locator => locator.evaluateAll(tiles => tiles.map(el => el.dataset.face));
  const kans = ['m1', 'z1', 's1', 'p1'];
  for (let count = 0; count <= 4; count++) {
    const shown = page.locator('.dora-line [data-face]');
    await shown.nth(count).waitFor();
    assert.deepEqual(await faces(shown), bonuses.slice(0, count + 1));
    await page.locator('.dora-inspect').click();
    const rows = page.locator('.dora-guide tbody tr');
    assert.equal(await rows.count(), count + 1);
    for (let i = 0; i <= count; i++) {
      assert.equal(await rows.nth(i).locator('th').innerText(), i ? '槓ドラ ' + i : '表ドラ');
      assert.deepEqual(await faces(rows.nth(i).locator('[data-face]')), [indicators[i], bonuses[i]]);
    }
    await page.locator('dialog [data-cmd="close"]').click();
    if (count === 4) break;
    const buttons = page.locator('.call-btn[data-action]').filter({ hasText: 'カン' });
    await buttons.first().waitFor();
    const kan = await buttons.count() === 1 ? buttons : buttons.filter({ has: page.locator('[data-face="' + kans[count] + '"]') });
    await kan.click();
  }
  await page.locator('.call-btn').filter({ hasText: 'ツモ' }).click();
  const scored = page.locator('.score-dora .score-indicators');
  await scored.first().waitFor();
  assert.deepEqual(await faces(scored.locator('[data-face]')), indicators);
}
