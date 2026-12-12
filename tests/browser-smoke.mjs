// npm ci && npx playwright install chromium firefox webkit && npm run test:browser
// Set BROWSERS=webkit to select one engine, or SMOKE_URL for a deployed copy.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium, devices, firefox, webkit } from 'playwright';
import { preview } from 'vite';
import { humanDeclaration, seatReveals } from './seat-reveals.mjs';
import { fourKans } from './kan-dora.mjs';

const engines = { chromium, firefox, webkit };
const names = (process.env.BROWSERS || 'chromium,firefox,webkit').split(',').map(name => name.trim());
const handButton = '.hand-tile[data-action]:enabled';
const v1 = JSON.parse(await readFile(new URL('./fixtures/v1-hand.json', import.meta.url), 'utf8'));
const prefix = 'tsukikage.v1.';
const viewports = [
  { width: 320, height: 568 }, { width: 390, height: 844 }, { width: 844, height: 390 },
  { width: 768, height: 1024 }, { width: 1280, height: 820 },
];

function command(page, name) {
  return page.locator(`[data-cmd="${name}"]:visible`);
}

async function screen(page, name) {
  await page.locator(`body[data-screen="${name}"]`).waitFor();
  if (name === 'table') await page.locator('.table-score').first().waitFor();
}

async function saved(page, key) {
  return page.evaluate(k => JSON.parse(localStorage.getItem(k)), prefix + key);
}

async function tabTo(page, control) {
  // Use real focus traversal, including native radio-group navigation.
  await page.bringToFront();
  const visited = [];
  for (let i = 0; i < 20; i++) {
    if (await control.evaluate(el => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
    visited.push(await page.evaluate(() => document.activeElement.dataset.cmd || document.activeElement.tagName));
  }
  assert.fail(`Keyboard could not reach ${await control.getAttribute('data-cmd')}. Focus sequence: ${visited.join(', ')}`);
}

async function checkLayout(page, scene) {
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    // Resizing can deliver media-query and container-query updates on different frames.
    const overflow = await page.evaluate(async () => {
      let report;
      const deadline = performance.now() + 1800;
      do {
        await new Promise(resolve => requestAnimationFrame(resolve));
        const width = document.documentElement.clientWidth;
        const outside = [...document.querySelectorAll('button, .hand-tile, label:has(input[name="length"])')]
          .filter(el => {
            const r = el.getBoundingClientRect();
            return r.width && (r.left < -1 || r.right > width + 1);
          })
          .map(el => [el.dataset.cmd || el.className, Math.round(el.getBoundingClientRect().left), Math.round(el.getBoundingClientRect().right)]);
        report = { page: document.documentElement.scrollWidth - width, outside };
      } while ((report.page > 1 || report.outside.length) && performance.now() < deadline);
      return report;
    });
    assert(overflow.page <= 1 && !overflow.outside.length,
      `${scene} overflows at ${viewport.width}×${viewport.height}: ${JSON.stringify(overflow)}`);
    if (scene !== 'table') {
      const primary = command(page, scene === 'title' ? 'choose' : 'sit');
      await primary.click({ trial: true });
      const lines = await primary.locator('span').evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return new Set([...range.getClientRects()].map(rect => Math.round(rect.y))).size;
      });
      assert.equal(lines, 1, `Primary action wraps at ${viewport.width}×${viewport.height}`);
    }
  }
}

async function checkRoomArt(page) {
  // Vite's SPA fallback can return 200 with HTML for a broken CSS image URL.
  const art = await page.locator('.room-art').evaluateAll(async rooms => Promise.all(rooms.map(async room => {
    const image = room.querySelector('img') || new Image();
    if (!image.src) {
      const match = getComputedStyle(room).backgroundImage.match(/url\(['"]?([^)'"]+)['"]?\)/);
      if (!match) throw new Error('Missing room illustration');
      image.src = match[1];
    }
    try { await image.decode(); }
    catch { throw new Error('Room illustration could not be decoded: ' + image.src); }
    return image.currentSrc || image.src;
  })));
  assert.equal(new Set(art).size, 3, 'Each format should have its own visible illustration');
}

async function selectLength(page, key) {
  const input = page.locator(`input[name="length"][value="${key}"]`);
  // Click the card a player sees, including when its native input is visually hidden.
  const label = page.locator('label').filter({ has: input });
  if (await label.count()) await label.click();
  else await input.check();
  assert(await input.isChecked(), `Could not select ${key}`);
}

async function checkOpening(page, length) {
  const intro = page.locator('#round-intro');
  await intro.waitFor();
  assert.deepEqual(await intro.locator('.opening-player span:visible').allInnerTexts(), [...'東南西北']);
  assert.deepEqual(await intro.locator('.opening-seat.self .opening-ribbon:visible').allInnerTexts(), ['あなた']);
  const portraits = await intro.locator('.opening-art:visible').evaluateAll(art => art.map(el => el.dataset.portrait).sort());
  assert.deepEqual(portraits, ['0', '1', '2', '3']);
  assert.equal(await intro.locator('.opening-title').textContent(), length + '東一局');

  // The first draw can enable a discard immediately if the player is East.
  await page.locator(`#round-intro[hidden], ${handButton}`).first().waitFor({ state: 'attached' });
  assert(await intro.isHidden(), 'A discard became playable while the opening was on screen');
}

async function setSwitch(page, name, enabled) {
  const control = page.getByRole('switch', { name, exact: true });
  if ((await control.getAttribute('aria-checked') === 'true') !== enabled) await control.click();
  assert.equal(await control.getAttribute('aria-checked'), String(enabled));
}

async function visibleState(page) {
  return page.evaluate(() => {
    const labels = selector => [...document.querySelectorAll(selector)].map(el => el.getAttribute('aria-label'));
    return {
      round: document.querySelector('.round-display b').innerText,
      remaining: document.querySelector('.round-display strong').innerText,
      hand: labels('.hand .mj-tile'),
      rivers: [...document.querySelectorAll('.river')].map(el => [...el.querySelectorAll('.mj-tile')].map(t => t.ariaLabel)),
      indicators: labels('.dora-line [data-face]'),
      scores: [0, 1, 2, 3].map(id => document.querySelector(`.compass .center-seat.seat-${id} .table-score`).innerText),
      choices: [...document.querySelectorAll('.hand-tile[data-action]')].map(el => el.dataset.action),
    };
  });
}

async function discard(page) {
  const button = page.locator(handButton).last();
  const action = await button.getAttribute('data-action');
  await button.click();
  const selected = page.locator(`.hand-tile.selected[data-action="${action}"]`);
  if (await selected.count()) await selected.click();
  await page.locator(`[data-action="${action}"]`).waitFor({ state: 'detached' });
}

async function newPlayer(page, url) {
  const tracks = new Set();
  page.on('request', request => {
    if (request.url().includes('/audio/music/')) tracks.add(new URL(request.url()).pathname.split('/').pop());
  });
  await page.addInitScript(() => {
    const attach = AudioContext.prototype.createMediaElementSource;
    AudioContext.prototype.createMediaElementSource = function(media) {
      window.tableRecording = media;
      return attach.call(this, media);
    };
  });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await screen(page, 'title');
  assert.equal(page.workers().length, 0, 'The title began a match before a player chose to play');
  assert.equal(await command(page, 'resume').count(), 0, 'A fresh installation offered a saved hand');
  await page.keyboard.press('Enter');
  await screen(page, 'select');
  await page.keyboard.press('Escape');
  await screen(page, 'title');
  await checkLayout(page, 'title');
  await command(page, 'help').click();
  await page.locator('dialog[open] .guide-entry').first().waitFor();
  await page.keyboard.press('Escape');
  await command(page, 'settings').click();
  await page.getByRole('switch', { name: /日本語の発声/ }).click();
  const music = page.getByRole('switch', { name: /対局BGM/ });
  const track = page.locator('[data-music-track]');
  await track.selectOption('lounge');
  await music.click();
  await page.getByRole('button', { name: '閉じる', exact: true }).click();
  assert.equal((await saved(page, 'prefs')).voice, false);
  assert.equal((await saved(page, 'prefs')).musicTrack, 'lounge');
  await tabTo(page, command(page, 'choose'));
  await page.keyboard.press('Enter');
  await screen(page, 'select');
  for (const length of ['一局戦', '東風戦', '半荘戦']) {
    assert.equal(await page.getByRole('radio', { name: length, exact: true }).count(), 1);
  }
  await checkLayout(page, 'select');
  await checkRoomArt(page);
  await selectLength(page, 'south');
  await command(page, 'title').click();
  await screen(page, 'title');
  assert.equal(await saved(page, 'checkpoint'), null, 'Browsing formats dealt a hand');
  await command(page, 'choose').click();
  await screen(page, 'select');
  await selectLength(page, 'single');
  await command(page, 'custom-rules').click();
  const red = page.locator('dialog[open] input[name="redFives"]');
  await red.uncheck();
  await page.keyboard.press('Escape');
  await command(page, 'custom-rules').click();
  assert(await red.isChecked(), 'Dismissing custom rules applied unconfirmed edits');
  await red.uncheck();
  await command(page, 'apply-rules').click();
  assert.match(await page.locator('#rule-summary').innerText(), /赤なし/);
  await command(page, 'sit').click();
  await screen(page, 'table');
  await checkOpening(page, '一局戦');
  assert.equal(tracks.size, 0, 'Browsing tracks or joining with BGM disabled downloaded music');
  await command(page, 'table-menu').click();
  await command(page, 'settings').click();
  await music.click();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.tableRecording?.currentSrc.startsWith('blob:')
    && window.tableRecording.currentTime > 1.2);
  assert.deepEqual([...tracks], ['lounge.mp3']);
  const firstRecording = await page.evaluate(() => window.tableRecording.currentSrc);
  await command(page, 'table-menu').click();
  await page.waitForFunction(() => window.tableRecording.paused);
  const beforePause = await page.evaluate(() => window.tableRecording.currentTime);
  await page.keyboard.press('Escape');
  await page.waitForFunction(position => window.tableRecording.currentTime > position + 0.1, beforePause);
  await command(page, 'table-menu').click();
  await command(page, 'settings').click();
  await track.selectOption('japanese');
  await page.keyboard.press('Escape');
  await page.waitForFunction(previous => window.tableRecording.currentSrc.startsWith('blob:')
    && window.tableRecording.currentSrc !== previous && window.tableRecording.currentTime > 0.1, firstRecording);
  assert.deepEqual([...tracks], ['lounge.mp3', 'table.mp3']);
  await page.locator('.table-type').filter({ hasText: '一局戦' }).waitFor();
  await checkLayout(page, 'table');
  await page.locator('[data-cmd="rules"]:visible').click();
  const ruleRows = page.locator('dialog[open] .rule-table div');
  assert.match(await ruleRows.filter({ has: page.getByText('赤ドラ', { exact: true }) }).innerText(), /なし/);
  assert.match(await ruleRows.filter({ has: page.getByText('食い替え', { exact: true }) }).innerText(), /禁止/);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '役一覧', exact: true }).click();
  await page.locator('dialog[open] .guide-entry').first().waitFor();
  await page.getByRole('button', { name: '閉じる' }).click();
}

async function leaveGame(page) {
  await command(page, 'table-menu').click();
  await command(page, 'title').click();
}

async function replacement(page) {
  const original = await saved(page, 'checkpoint');
  await Promise.all([
    ...page.workers().map(worker => worker.waitForEvent('close', { timeout: 20000 })),
    leaveGame(page),
  ]);
  await screen(page, 'title');
  assert.equal(page.workers().length, 0, 'A match kept running behind the title');
  await command(page, 'choose').click();
  await screen(page, 'select');
  await selectLength(page, 'south');
  await command(page, 'sit').click();
  await command(page, 'replace').waitFor();
  await page.getByRole('button', { name: '卓選びに戻る', exact: true }).click();
  await screen(page, 'select');
  assert.deepEqual(await saved(page, 'checkpoint'), original, 'Cancelling replacement lost or changed the save');
  await command(page, 'title').click();
  await command(page, 'resume').click();
  await screen(page, 'table');
  await page.locator('.table-type').filter({ hasText: '一局戦' }).waitFor();
  await leaveGame(page);
  await command(page, 'choose').click();
  await selectLength(page, 'south');
  await command(page, 'sit').click();
  await command(page, 'replace').click();
  await screen(page, 'table');
  await checkOpening(page, '半荘戦');
  await page.locator('.table-type').filter({ hasText: '半荘戦' }).waitFor();
  assert.notDeepEqual((await saved(page, 'checkpoint')).round.wall, original.round.wall);
  assert.equal((await saved(page, 'checkpoint')).rules.length, 'south');
}

async function returningPlayer(page, url) {
  // This fixture was captured through the v1.0.0 UI after three manual discards.
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await screen(page, 'title');
  assert.equal(page.workers().length, 0);
  await tabTo(page, command(page, 'resume'));
  await page.keyboard.press('Enter');
  await screen(page, 'table');
  assert(await page.locator('#round-intro').isHidden(), 'Resuming a checkpoint replayed the opening');
  await page.locator(handButton).first().waitFor();
  assert.deepEqual(await visibleState(page), v1.expected, 'Legacy save lost tiles, choices or scores');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await screen(page, 'title');
  assert.equal(await page.locator('dialog[open]').count(), 0);
  await command(page, 'resume').click();
  await page.locator(handButton).first().waitFor();
  assert.deepEqual(await visibleState(page), v1.expected, 'Reload changed the hand or legal choices');
  const calls = page.getByRole('switch', { name: '鳴きなし' });
  assert.equal(await calls.getAttribute('aria-checked'), 'true');
  assert.equal(await calls.innerText(), '鳴無');
  await calls.click();
  assert.equal(await calls.innerText(), '鳴有');
  await command(page, 'table-menu').click();
  await page.getByRole('switch', { name: '鳴有を役牌だけにする' }).click();
  await command(page, 'close').click();
  assert.equal(await calls.innerText(), '役鳴');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await command(page, 'resume').click();
  await page.locator(handButton).first().waitFor();
  assert.equal(await calls.innerText(), '役鳴');
  await calls.click();
  assert.equal(await calls.innerText(), '鳴無');
  await setSwitch(page, '自動和了', true);
  const inspectDora = command(page, 'dora');
  await inspectDora.click();
  assert.deepEqual(await page.locator('.dora-guide [data-face]').evaluateAll(faces => faces.map(t => t.dataset.face)), ['z5', 'z6']);
  assert.equal(await page.locator('.dora-guide [data-face="z5"] .mj-tile__face').innerHTML(), '');
  await command(page, 'close').click();
  await page.waitForFunction(() => document.activeElement?.dataset.cmd === 'dora');
  await page.locator('.compass .center-seat.seat-3').click();
  assert.equal(await page.locator('dialog [data-seat="3"]').getAttribute('aria-pressed'), 'true');
  await command(page, 'close').click();
  await page.waitForFunction(() => document.activeElement?.matches('.center-seat.seat-3'));
  const matching = page.locator('.hand-tile [data-face="p2"]').first();
  await matching.hover();
  assert.equal(await page.locator('#table [data-face="p2"].tile-match').count(),
    await page.locator('#table [data-face="p2"]').count());
  await page.locator('.river[data-inspect-seat="1"] .mj-tile').first().click();
  assert.equal(await page.locator('dialog [data-seat="1"]').getAttribute('aria-pressed'), 'true');
  for (let seat = 0; seat < 4; seat++) {
    await page.locator(`dialog [data-seat="${seat}"]`).click();
    const faces = await page.locator('.record-river .mj-tile').evaluateAll(ts => ts.map(t => t.ariaLabel));
    assert.deepEqual(faces, v1.expected.rivers[seat], 'Enlarged discard order changed');
  }
  await command(page, 'close').click();
  await command(page, 'table-menu').click();
  assert.equal(await page.locator('[data-speed="2"]').getAttribute('aria-pressed'), 'true');
  await command(page, 'journal').click();
  await page.locator('[data-tab="log"]').click();
  assert(await page.locator('.log-row').count() > 0);
  await command(page, 'close').click();

  // Submit a discard and leave in one task, before the worker can acknowledge the move.
  const count = (await saved(page, 'checkpoint')).decisions.length;
  await page.evaluate(() => {
    const tiles = document.querySelectorAll('.hand-tile[data-action]:enabled');
    tiles[tiles.length - 1].click();
    document.querySelector('[data-cmd="table-menu"]').click();
    document.querySelector('.table-exit').click();
  });
  await screen(page, 'title');
  assert.equal((await saved(page, 'checkpoint')).decisions.length, count + 1, 'Leaving lost an accepted discard');
  await command(page, 'resume').click();
  await screen(page, 'table');

  for (let turn = 0; ; turn++) {
    await page.locator(`${handButton}, dialog[open]`).first().waitFor();
    if (await page.locator('dialog[open]').count()) break;
    assert(turn < 35, 'Unexpectedly long practice hand');
    await discard(page);
  }
  // Double ron presents a score sheet for each winning hand.
  for (let sheet = 0; !await page.locator('dialog .standings').count(); sheet++) {
    assert(sheet < 2, 'Unexpected third score sheet');
    const next = page.getByRole('button', { name: '次へ', exact: true });
    await next.waitFor();
    assert.equal(await page.locator('dialog .delta').count(), 4);
    if (await page.locator('dialog .total').count()) {
      assert(await page.locator('dialog .yaku-lines dt').count(), 'Missing yaku for winning hand');
    }
    const id = await next.getAttribute('data-action');
    await next.click();
    await page.locator(`dialog .standings, dialog button[data-action]:not([data-action="${id}"])`).first().waitFor();
  }
  const standings = page.locator('dialog .standing');
  assert.equal(await standings.count(), 4);
  const ranks = await standings.allInnerTexts();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await screen(page, 'title');
  assert.equal(await command(page, 'resume').count(), 0);
  await command(page, 'last-result').click();
  await standings.first().waitFor();
  assert.deepEqual(await standings.allInnerTexts(), ranks, 'Finished standings changed after reload');
  await page.locator('dialog[open] [data-cmd="title"]').click();
  await screen(page, 'title');
  assert.equal(await saved(page, 'checkpoint'), null, 'Viewing results started another game');
}

async function touchPlayer(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await screen(page, 'title');
  assert(await page.evaluate(() => matchMedia('(pointer: coarse)').matches));
  await command(page, 'choose').tap();
  await screen(page, 'select');
  await selectLength(page, 'east');
  await command(page, 'sit').tap();
  await screen(page, 'table');
  await checkOpening(page, '東風戦');
  assert.equal(await page.locator('.table-score:visible').count(), 4);
  await page.getByRole('button', { name: '卓を拡大', exact: true }).tap();
  assert.equal(await page.locator('[data-cmd="expand"]').getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: '拡大表示を終了', exact: true }).tap();
  await page.getByRole('switch', { name: '鳴きなし' }).tap();
  const tile = page.locator(handButton).last();
  await tile.waitFor();
  const table = page.locator('#match-screen');
  assert.equal(await table.evaluate(el => getComputedStyle(el).touchAction), 'manipulation');
  const zoom = await page.evaluate(() => visualViewport.scale);
  const before = (await saved(page, 'checkpoint')).decisions.length;
  const action = await tile.getAttribute('data-action');
  await tile.tap();
  const selected = page.locator(`.hand-tile.selected[data-action="${action}"]`);
  await selected.waitFor();
  await selected.tap();
  await page.locator(`[data-action="${action}"]`).waitFor({ state: 'detached' });
  assert.equal((await saved(page, 'checkpoint')).decisions.length, before + 1);
  assert.equal(await page.evaluate(() => visualViewport.scale), zoom);
}

function legacyStorage(url) {
  return {
    cookies: [],
    origins: [{
      origin: new URL(url).origin,
      localStorage: Object.entries(v1.storage).map(([key, value]) => ({ name: prefix + key, value: JSON.stringify(value) })),
    }],
  };
}

async function scenario(browser, name, url, options, play) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, reducedMotion: 'reduce', ...options });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400 && new URL(response.url()).origin === new URL(url).origin) {
      errors.push(`${response.status()} ${response.url()}`);
    }
  });
  page.setDefaultTimeout(process.env.SMOKE_URL ? 60000 : 20000);
  try {
    await play(page, url);
    assert.deepEqual(errors, [], 'Page errors or missing game assets');
  } catch (error) {
    await mkdir('test-results', { recursive: true });
    await page.screenshot({ path: `test-results/${name}-failure.png`, fullPage: true }).catch(() => {});
    throw new Error(`${name}: ${error.message}`, { cause: error });
  } finally {
    await context.close();
  }
}

async function run(name, url) {
  assert(name in engines, `Unknown browser ${name}`);
  const browser = await engines[name].launch();
  try {
    await scenario(browser, name + '-fresh', url, {}, async page => {
      await newPlayer(page, url);
      await replacement(page);
    });
    await scenario(browser, name + '-return', url, { storageState: legacyStorage(url) }, returningPlayer);
    await scenario(browser, name + '-draw', url, { viewport: { width: 390, height: 844 } }, seatReveals);
    for (const tenpai of [false, true]) {
      await scenario(browser, name + (tenpai ? '-tenpai' : '-noten'), url, { reducedMotion: 'no-preference' },
        (page, url) => humanDeclaration(page, url, tenpai));
    }
    await scenario(browser, name + '-kan', url, { viewport: { width: 320, height: 568 } }, fourKans);
    if (name === 'webkit') await scenario(browser, name + '-touch', url, devices['iPhone 13'], touchPlayer);
    console.log(`${name}: title, format selection, replacement, v1 resume, four kan-dora reveals, final standings and layout checks passed`);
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
  const reports = await Promise.allSettled(names.map(name => run(name, url)));
  const failures = reports.filter(r => r.status === 'rejected');
  if (failures.length) throw new AggregateError(failures.map(r => r.reason), 'Browser smoke test failed');
} finally {
  if (server) await server.close();
}
