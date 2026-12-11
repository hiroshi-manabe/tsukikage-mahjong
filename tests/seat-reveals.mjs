import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const checkpoint = JSON.parse(await readFile(new URL('./fixtures/exhaustive-draw.json', import.meta.url)));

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
