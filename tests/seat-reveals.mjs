import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const checkpoint = JSON.parse(await readFile(new URL('./fixtures/exhaustive-draw.json', import.meta.url)));

// Resume one decision before the end so the real declaration sequence plays.
// West (the human) discards the drawn tile, then waits for East and South.
export async function humanDeclaration(page, url, tenpai) {
  const save = structuredClone(checkpoint);
  if (tenpai) {
    // Exchange three tiles in the same wall to deal West p55777s12356789.
    const wall = save.round.wall;
    for (const [a, b] of [[105, 37], [107, 24], [106, 2]]) [wall[a], wall[b]] = [wall[b], wall[a]];
    save.decisions = [10, 10, 10, 10, 10, 10, 1, 10, 10, 10, 1, 10, 3, 10, 1, 10, 1, 10, 1, 10, 10, 10, 10];
  }
  save.decisions.pop();
  await page.addInitScript(save => {
    localStorage.setItem('tsukikage.v1.checkpoint', JSON.stringify(save));
    localStorage.setItem('tsukikage.v1.prefs', JSON.stringify({ voice: false, music: false, confirm: false }));
  }, save);
  await page.goto(url);
  await page.locator('[data-cmd="resume"]:visible').click();
  const last = page.locator('.hand-tile.drawn:enabled');
  await last.waitFor();
  const original = await page.evaluate(() => {
    const rack = document.getElementById('rack');
    const faces = () => [...rack.querySelectorAll('.hand [data-face]')].filter(el => !el.closest('.drawn')).map(el => el.dataset.face);
    // Sample on redraw, independent of voice duration and test runner speed.
    window.declarations = [];
    const observer = new MutationObserver(() => {
      const seats = document.querySelectorAll('.seat-declaration').length;
      if (!seats) return;
      const hand = rack.querySelector('.hand');
      window.declarations.push({
        seats, faces: faces(), laid: hand.classList.contains('laid-hand'),
        moving: hand.getAnimations().length > 0,
      });
      if (seats === 4) observer.disconnect();
    });
    observer.observe(rack, { childList: true });
    return faces();
  });
  assert.equal(original.length, 13);
  await last.click();
  await page.locator('#dialog[data-board-draw] [data-show="settled"]').waitFor();
  assert.deepEqual(await page.evaluate(() => window.declarations), [
    { seats: 1, faces: original, laid: false, moving: false },
    { seats: 2, faces: original, laid: false, moving: false },
    { seats: 3, faces: tenpai ? original : [], laid: true, moving: true },
    { seats: 4, faces: tenpai ? original : [], laid: true, moving: false },
  ]);
  const hand = page.locator('#rack .laid-hand');
  assert.equal(await hand.locator('.face-down').count(), tenpai ? 0 : original.length);
}

// Replay a full legal wall to an exhaustive draw. The player across and the
// player on the right finish tenpai. The player on the left and the human do not.
export async function seatReveals(page, url) {
  await page.addInitScript(save => {
    localStorage.setItem('tsukikage.v1.checkpoint', JSON.stringify(save));
    localStorage.setItem('tsukikage.v1.prefs', JSON.stringify({ voice: false, music: false }));
  }, checkpoint);
  await page.goto(url);
  await page.locator('[data-cmd="resume"]:visible').click();
  await page.locator('#dialog[data-board-draw] [data-show="settled"]').waitFor();
  for (const seat of [1, 2]) {
    assert(await page.locator(`.opponent-hand.seat-${seat} .concealed [data-face]`).count() > 0);
  }
  assert.equal(await page.locator('.opponent-hand.seat-3 .concealed [data-face], #rack .hand [data-face]').count(), 0);
  for (const selector of ['.opponent-hand.seat-3 .concealed', '#rack .hand']) {
    const laid = page.locator(selector + '.laid-hand');
    assert(await laid.locator('.meld-piece.face-down').count() > 0);
    assert.equal(await laid.locator('.tile-crown, [data-face]').count(), 0);
  }
  assert.equal(await page.locator('.opponent-hand.seat-3 > .meld .meld-piece.face-down').count(), 0);
  assert.equal(await page.locator('.seat-declaration').count(), 4);
  await page.locator('.draw-details-button').click();
  assert(await page.locator('.score-pay').isVisible());
  await page.locator('.draw-details-button').click();
  // The compact result dialog overlays the table. A tap on a declared hand
  // behind it still belongs to that player's seat.
  const hand = page.locator('.opponent-hand.seat-1 .concealed [data-face]');
  const count = await hand.count();
  const rect = await hand.first().boundingBox();
  await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.locator('.record-hand').waitFor();
  assert.equal(await page.locator('.record-hand [data-face]').count(), count);
  await page.locator('.river-tabs [data-seat="3"]').click();
  assert.equal(await page.locator('.record-hand').count(), 0);
  assert(await page.locator('.river-view').getByText('ノーテン', { exact: true }).isVisible());
}
