// npm ci && npx playwright install chromium firefox webkit && npm run test:browser
// BROWSERS=webkit limits the test to one engine. SMOKE_URL can point at a deployed copy.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium, devices, firefox, webkit } from 'playwright';
import { preview } from 'vite';

const engines = { chromium, firefox, webkit };
const names = (process.env.BROWSERS || 'chromium,firefox,webkit').split(',');
const handButton = '.hand-tile[data-action]:enabled';
const resultDialog = 'dialog[open]';

async function checkLayout(page) {
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: width < 800 ? 844 : 820 });
    // Chromium applies viewport emulation and container units on separate frames.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const overflow = await page.evaluate(() => {
      const viewport = document.documentElement.clientWidth;
      const outside = selector => [...document.querySelectorAll(selector)].filter(el => {
        const rect = el.getBoundingClientRect();
        return rect.width && (rect.left < -1 || rect.right > viewport + 1);
      }).map(el => el.className);
      return {
        page: Math.max(0, document.documentElement.scrollWidth - viewport),
        pieces: outside('.hand-tile, #header button, button.new-match'),
      };
    });
    assert(overflow.page <= 1 && !overflow.pieces.length,
      `Layout overflows at ${width}px: ${JSON.stringify(overflow)}`);
  }
}

async function setSwitch(page, label) {
  const control = page.getByRole('switch', { name: label, exact: true });
  const previous = await control.getAttribute('aria-checked');
  await control.click();
  assert.notEqual(await control.getAttribute('aria-checked'), previous);
  if (await control.getAttribute('aria-checked') !== 'true') await control.click();
}

async function discard(page) {
  const button = page.locator(handButton).last();
  const action = await button.getAttribute('data-action');
  await button.click();
  const selected = page.locator(`.hand-tile.selected[data-action="${action}"]`);
  if (await selected.count()) await selected.click();
  await page.locator(`[data-action="${action}"]`).waitFor({ state: 'detached' });
}

async function visibleState(page) {
  return page.evaluate(() => {
    const labels = selector => [...document.querySelectorAll(selector)].map(el => el.getAttribute('aria-label'));
    return {
      round: document.querySelector('.round-display').innerText,
      hand: labels('.hand .mj-tile'),
      rivers: [...document.querySelectorAll('.river')].map(el => [...el.querySelectorAll('.mj-tile')].map(t => t.ariaLabel)),
      indicators: labels('.dora-line .mj-tile'),
      scores: [...document.querySelectorAll('.player strong')].map(el => el.innerText),
      choices: [...document.querySelectorAll('.hand-tile[data-action]')].map(el => el.dataset.action),
    };
  });
}

async function waitForTurnOrResult(page) {
  await page.locator(`${handButton}, ${resultDialog}`).first().waitFor();
  return Boolean(await page.locator(resultDialog).count());
}

async function playPracticeHand(page) {
  await page.locator('.new-match').click();
  await page.getByLabel('一局戦', { exact: true }).check();
  await page.locator('input[name="redFives"]').uncheck();
  await page.getByRole('button', { name: 'このルールで開始' }).click();
  await page.locator(resultDialog).waitFor({ state: 'hidden' });
  await page.locator('.table-type').filter({ hasText: '一局戦' }).waitFor();
  await page.locator('[data-cmd="rules"]').click();
  const rules = page.locator('dialog .rule-table div');
  assert.match(await rules.filter({ has: page.getByText('赤ドラ', { exact: true }) }).innerText(), /なし/);
  assert.match(await rules.filter({ has: page.getByText('食い替え', { exact: true }) }).innerText(), /禁止/);
  await page.keyboard.press('Escape');

  // A player decision freezes the table, so all public tiles and the legal choices
  // can be compared after a real page reload, even when the human is not dealer.
  await page.locator(handButton).first().waitFor();
  const expected = await visibleState(page);
  await page.reload();
  await page.locator(handButton).first().waitFor();
  assert.deepEqual(await visibleState(page), expected, 'Reload changed the hand or legal actions');
  assert.equal(await page.getByRole('switch', { name: '鳴きなし' }).getAttribute('aria-checked'), 'true');
  await discard(page);

  // A double ron has one score sheet per winner.
  let discards = 1;
  while (!await waitForTurnOrResult(page)) {
    assert(discards < 35, 'Unexpectedly long single hand');
    await discard(page);
    discards++;
  }
  let sheets = 0;
  while (!await page.locator('dialog .standings').count()) {
    const next = page.getByRole('button', { name: '次へ', exact: true });
    await next.waitFor();
    assert.equal(await page.locator('dialog .delta').count(), 4);
    if (await page.locator('dialog .win-hand').count() && await page.locator('dialog .total').count()) {
      assert(await page.locator('dialog .yaku-lines dt').count(), 'Missing yaku for winning hand');
    }
    const action = await next.getAttribute('data-action');
    await next.click();
    await page.locator(`dialog [data-action="${action}"]`).waitFor({ state: 'detached' });
    await page.locator(`dialog .standings, dialog button[data-action]:not([data-action="${action}"])`).first().waitFor();
    assert(++sheets <= 2, 'Unexpected third score sheet');
  }
  const standings = page.locator('dialog .standing');
  assert.equal(await standings.count(), 4);
  const ranks = await standings.allInnerTexts();
  await page.reload();
  await standings.first().waitFor();
  assert.deepEqual(await standings.allInnerTexts(), ranks, 'Completed match changed after reload');
}

async function checkTouch(browser, url) {
  const mobile = await browser.newContext({ ...devices['iPhone 13'], reducedMotion: 'reduce' });
  try {
    const page = await mobile.newPage();
    await page.goto(url);
    assert(await page.evaluate(() => matchMedia('(pointer: coarse)').matches));
    await page.locator('.table-score').first().waitFor();
    assert.equal(await page.locator('.table-score:visible').count(), 4, 'All scores are visible on the mobile table');
    await page.getByRole('button', { name: '卓を拡大', exact: true }).tap();
    assert.equal(await page.locator('[data-cmd="expand"]').getAttribute('aria-pressed'), 'true');
    await page.getByRole('button', { name: '拡大表示を終了', exact: true }).tap();
    await page.getByRole('switch', { name: '鳴きなし' }).tap();
    const tile = page.locator(handButton).last();
    await tile.waitFor();
    const action = await tile.getAttribute('data-action');
    await tile.tap();
    const selected = page.locator(`.hand-tile.selected[data-action="${action}"]`);
    await selected.waitFor();
    await selected.tap();
    await page.locator(`[data-action="${action}"]`).waitFor({ state: 'detached' });
  } finally {
    await mobile.close();
  }
}

async function run(name, url) {
  assert(name in engines, `Unknown browser ${name}`);
  const browser = await engines[name].launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400 && response.url().startsWith(new URL(url).origin)) {
      errors.push(`${response.status()} ${response.url()}`);
    }
  });
  page.setDefaultTimeout(20000);
  try {
    await page.goto(url);
    await page.locator('.hand-tile').first().waitFor();
    await checkLayout(page);
    await page.getByRole('button', { name: '役一覧', exact: true }).click();
    await page.locator('dialog .guide-entry').first().waitFor();
    await page.getByRole('button', { name: '閉じる' }).click();
    await setSwitch(page, '自動和了');
    await setSwitch(page, '鳴きなし');
    await page.locator('[data-speed="2"]').click();
    assert.equal(await page.locator('[data-speed="2"]').getAttribute('aria-pressed'), 'true');
    await playPracticeHand(page);
    if (name === 'webkit') await checkTouch(browser, url);
    assert.deepEqual(errors, [], 'Unexpected page errors or missing assets');
    console.log(`${name}: game controls, checkpoint restore, result and viewport checks passed`);
  } catch (error) {
    await mkdir('test-results', { recursive: true });
    await page.screenshot({ path: `test-results/${name}-failure.png`, fullPage: true }).catch(() => {});
    throw new Error(`${name}: ${error.message}`, { cause: error });
  } finally {
    await browser.close();
  }
}

let server;
try {
  let url = process.env.SMOKE_URL;
  if (!url) {
    server = await preview({ base: '/mahjong/', preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
    url = `http://127.0.0.1:${server.httpServer.address().port}/mahjong/`;
  }
  const reports = await Promise.allSettled(names.map(name => run(name.trim(), url)));
  const failures = reports.filter(r => r.status === 'rejected');
  if (failures.length) throw new AggregateError(failures.map(r => r.reason), 'Browser smoke test failed');
} finally {
  if (server) await server.close();
}
