// node tests/win-show.mjs (set BROWSERS or SCORE_SHOTS to select engines or save screenshots).
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium, firefox, webkit } from 'playwright';
import { createServer } from 'vite';

const engines = { chromium, firefox, webkit };
const server = await createServer({ logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } });
await server.listen();
const output = process.env.SCORE_SHOTS;
if (output) await mkdir(output, { recursive: true });

async function checkColdPortraits(page) {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const pattern = '**/art/duel-*.webp';
  await page.route(pattern, async route => { await gate; await route.continue(); });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  async function checkPreview(selector, seat) {
    const art = page.locator(selector);
    const image = await art.evaluate(async el => {
      const full = el.querySelector('img');
      const background = getComputedStyle(el).backgroundImage;
      const url = background.match(/url\(["']?(data:image\/webp;base64,[a-zA-Z0-9+/=]+)["']?\)/)?.[1];
      if (!url) throw new Error('The scene has no bundled WebP preview');
      const preview = new Image();
      preview.src = url;
      await preview.decode();
      return { full: full.getAttribute('src'), loaded: full.complete, width: preview.naturalWidth,
        height: preview.naturalHeight, visible: el.getBoundingClientRect().height > 0, url };
    });
    assert(image.full.endsWith('/duel-' + seat + '.webp'));
    assert(!image.loaded && image.visible && image.width === 162 && image.height === 108);
    return image.url;
  }
  try {
    await page.evaluate(async () => {
      const { playTableEvent } = await import('/src/table-effects.js');
      document.getElementById('match-screen').hidden = false;
      document.getElementById('foyer').hidden = true;
      document.body.dataset.screen = 'table';
      playTableEvent({ phase: 'playing', event: { type: 'riichi', player: 2 },
        players: [null, null, { name: '白鶴', wind: '西' }] });
    });
    const crane = await checkPreview('.riichi-art', 2);
    await page.evaluate(() => window.present('result', false, { winner: 0 }));
    const traveler = await checkPreview('.score-art', 0);
    await page.evaluate(() => window.present('result', false, { winner: 3 }));
    const owl = await checkPreview('.score-art', 3);
    await page.evaluate(() => window.present('final'));
    const fox = await checkPreview('.score-art', 1);
    assert.equal(new Set([traveler, fox, crane, owl]).size, 4, 'Each seat needs its own portrait');
    const art = page.locator('.score-art');
    const shown = await art.screenshot();
    await art.evaluate(el => el.style.backgroundImage = 'none');
    assert(!shown.equals(await art.screenshot()), 'Preview made no visible difference with the full portrait stalled');
  } finally { release(); }
  await page.locator('.score-art img').evaluate(img => img.decode());
  assert.equal(await page.locator('.score-art img').evaluate(img => img.naturalWidth), 768);
  await page.unroute(pattern);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => {
    document.getElementById('match-screen').hidden = true;
    document.getElementById('foyer').hidden = false;
    document.body.dataset.screen = 'title';
  });
}

async function verify(browser, engine) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(server.resolvedUrls.local[0]);
  await page.locator('body[data-screen="title"] #foyer button').first().waitFor();
  await page.evaluate(async () => {
    const { dialogBody, dialogTitles } = await import('/src/dialogs.js');
    const { mountScoreShow } = await import('/src/win-show.js');
    const { sound } = await import('/src/sound.js');
    const players = ['あなた', '紅狐', '白鶴', '夜梟'].map((name, id) => ({ name, id, wind: [...'東南西北'][id], score: id === 1 ? 24000 : 25000 }));
    const state = { players, roundWind: '東', handNumber: 2, honba: 1, dora: ['s4'],
      actions: [{ type: 'next', id: 'fixture-next' }], standings: players.map(p => ({
        id: p.id, rank: [2, 1, 4, 3][p.id], score: [25000, 33000, 19000, 23000][p.id], points: [0, 33, -31, -2][p.id],
      })).sort((a, b) => a.rank - b.rank),
    };
    const win = { kind: 'ron', winner: 1, loser: 2, title: 'ロン', hand: 'm1 m2 m3 p3 p4 p5 s2 s3 s4 s6 s6 s4 s5 s6'.split(' '),
      melds: [], uraDora: ['s4'], points: 7700, han: 4, fu: 30, yakuman: 0, deltas: [0, 9000, -8000, 0],
      yaku: [{ name: '立直', han: 1 }, { name: '平和', han: 1 }, { name: 'ドラ', han: 1 }, { name: '裏ドラ', han: 1 }] };
    window.voices = [];
    // A long virtual recording verifies that one yaku cannot speak over the next.
    sound.narrateYaku = async (y, { signal, onReady }) => {
      onReady?.();
      const v = { name: y.name, ended: false, aborted: false };
      window.voices.push(v);
      await new Promise(resolve => {
        window.endVoice = resolve;
        signal.addEventListener('abort', () => { v.aborted = true; resolve(); }, { once: true });
      });
      v.ended = true;
    };
    window.present = (name = 'result', autoplay = true, result = win, winds = '東南西北') => {
      for (const p of players) p.wind = winds[p.id];
      const dialog = document.querySelector('#dialog');
      state.result = { ...win, ...result };
      dialog.querySelector('.dialog-title').innerHTML = '<h2>' + dialogTitles[name] + '</h2><button aria-label="閉じる" data-cmd="close">×</button>';
      dialog.querySelector('.dialog-body').innerHTML = dialogBody(name, { state, rules: {} });
      if (!dialog.open) dialog.showModal();
      mountScoreShow(dialog, name, state, { autoplay });
    };
  });
  await page.evaluate(async () => {
    const { sound } = await import('/src/sound.js');
    window.drawCalls = [];
    sound.drawDeclaration = async (seat, tenpai, signal) => {
      const cue = { seat, tenpai, stopped: false };
      window.drawCalls.push(cue);
      await new Promise(resolve => {
        window.finishCall = resolve;
        signal.addEventListener('abort', () => { cue.stopped = true; resolve(); }, { once: true });
      });
    };
  });
  await checkColdPortraits(page);
  await page.evaluate(() => window.present());
  const expected = (selector, value) => page.waitForFunction(([s, v]) =>
    document.querySelector(s)?.textContent === v, [selector, value]);
  const snapshot = async label => {
    if (!output) return;
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: output + '/' + engine + '-' + label + '.png', animations: 'disabled' });
  };
  const skip = page.locator('[data-score="skip"]');
  const replay = page.locator('[data-score="replay"]');
  const take = page.locator('[data-ink]');
  await expected('[data-ink]', 'ロン');
  assert(await page.locator('[data-ink]').isVisible());
  await expected('[data-ink]', '立直');
  await snapshot('reading');
  assert((await page.locator('#dialog').boundingBox()).width >= 940);
  await page.waitForTimeout(1040);
  assert.equal(await take.textContent(), '立直');
  assert.equal(await page.locator('.score-ordinal').textContent(), '成立役　1 ／ 4');
  await page.evaluate(() => window.endVoice());
  await expected('[data-ink]', '平和');
  await skip.click();
  assert(await page.locator('.score-verdict').isVisible());
  assert((await page.evaluate(() => window.voices.at(-1))).aborted);
  await snapshot('settled');
  assert.match(await page.locator('.score-pay-title').innerText(), /本場 300点.*供託 1,000点/);
  assert.equal(await page.locator('.win-hand .mj-tile').count(), 14);
  assert.equal(await page.locator('.yaku-lines dt').count(), 4);
  const deltas = page.locator('.delta');
  assert.deepEqual(await deltas.locator('strong').allTextContents(), ['0', '+9,000', '-8,000', '0']);
  assert.deepEqual(await deltas.locator('small').allTextContents(), ['25,000 点', '33,000 点', '17,000 点', '25,000 点']);
  const positions = await deltas.evaluateAll(rows => rows.map(row => {
    const rect = row.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }));
  const [self, right, across, left] = positions;
  assert(right.y < self.y && self.y < across.y && across.y < left.y);
  assert(positions.every(row => row.x === self.x));
  await replay.click();
  await expected('[data-ink]', '立直');
  // Consecutive rons replace content in the same open dialog, cancelling the previous voice.
  await page.evaluate(() => window.present('result', true, { winner: 3, han: 0, fu: 0, yakuman: 2,
    yaku: [{ name: '国士無双十三面', han: 0, yakuman: 2 }], points: 64000 }));
  assert((await page.evaluate(() => window.voices.at(-1))).aborted);
  await expected('[data-ink]', '国士無双十三面');
  const next = page.getByRole('button', { name: '次へ', exact: true });
  await next.click();
  assert((await page.evaluate(() => window.voices.at(-1))).aborted);
  await page.evaluate(() => window.present('result', false, { kind: 'tsumo', yaku: [{ name: '門前清自摸和', han: 1 }] }));
  await replay.click();
  await expected('[data-ink]', '門前清自摸和');
  await page.evaluate(() => window.endVoice());
  await replay.waitFor(); // Natural completion shows the score, even if narration returns instantly.
  await page.evaluate(() => window.present('result', false));
  assert(await replay.isVisible(), 'Restored score should immediately show the settlement');
  for (const wind of '東南西北') {
    await page.evaluate(wind => {
      window.voices.length = 0;
      window.present('result', true, {
        yaku: [{ name: '場風 ' + wind, han: 1 }, { name: '自風 ' + wind, han: 1 }, { name: '役牌 白', han: 1 }],
      });
    }, wind);
    await expected('[data-ink]', '場風 ' + wind + '・自風 ' + wind);
    const highlighted = page.locator('.reading-yaku:visible');
    assert.deepEqual(await highlighted.locator('dt').allTextContents(), ['場風 ' + wind, '自風 ' + wind]);
    assert.equal(await page.locator('.score-reading-track i.lit').count(), 2);
    assert.deepEqual(await page.evaluate(() => window.voices.map(v => v.name)), ['ダブ' + wind]);
    await page.evaluate(() => window.endVoice());
    await expected('[data-ink]', '役牌 白');
    assert.deepEqual(await page.evaluate(() => window.voices.map(v => v.name)), ['ダブ' + wind, '役牌 白']);
    await page.locator('[data-score="skip"]').click();
    assert.equal(await page.locator('.reading-yaku').count(), 0);
    assert.deepEqual(await page.locator('.yaku-lines dt').allTextContents(), ['場風 ' + wind, '自風 ' + wind, '役牌 白']);
  }
  // A correct CSS font stack can still fall back if the bundled subset lacks a glyph.
  if (engine === 'chromium') {
    const kana = 'KaiseiTokumin-ExtraBold', kanji = 'YujiBoku-Regular';
    const lettering = {
      'ダブル立直': { [kana]: 3, [kanji]: 2 },
      'ドラ': { [kana]: 2 },
      '赤ドラ': { [kanji]: 1, [kana]: 2 },
      '裏ドラ': { [kanji]: 1, [kana]: 2 },
    };
    const yaku = Object.keys(lettering).map(name => ({ name, han: name === 'ダブル立直' ? 2 : 1 }));
    await page.evaluate(yaku => window.present('result', false, { yaku, han: 5, points: 8000 }), yaku);
    await replay.click();
    const client = await page.context().newCDPSession(page);
    await client.send('DOM.enable');
    await client.send('CSS.enable');
    const { root } = await client.send('DOM.getDocument', { depth: 0 });
    const { nodeId } = await client.send('DOM.querySelector', { nodeId: root.nodeId, selector: '[data-ink]' });
    for (const [name, counts] of Object.entries(lettering)) {
      await expected('[data-ink]', name);
      await page.evaluate(() => document.fonts.ready);
      const { fonts } = await client.send('CSS.getPlatformFontsForNode', { nodeId });
      assert.deepEqual(Object.fromEntries(fonts.map(f => [f.postScriptName, f.glyphCount])), counts, name);
      await snapshot(name);
      await page.evaluate(() => window.endVoice());
    }
    await client.detach();
    await replay.waitFor();
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => window.present());
  assert(await replay.isVisible(), 'Reduced motion should initially open the settlement');
  await replay.click();
  await expected('[data-ink]', '立直');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#dialog').open && window.voices.at(-1).aborted);
  await page.evaluate(() => window.present('result', false));

  for (const [width, height] of [[320, 568], [390, 844], [844, 390]]) {
    await page.setViewportSize({ width, height });
    // Chromium can update native dialog centering a few frames after a simulated rotation.
    // Check the settled controls against the requested viewport, including the short landscape case.
    await page.waitForFunction(({ width, height }) => {
      const sheet = document.querySelector('.score-scroll');
      const controls = document.querySelector('.score-controls').getBoundingClientRect();
      return innerWidth === width && innerHeight === height &&
        sheet.scrollWidth <= sheet.clientWidth + 1 && controls.top >= 0 && controls.bottom <= height;
    }, { width, height }, { timeout: 3500 });
    await next.click({ trial: true });
    if (width !== 844) await snapshot('settled-' + width);
  }
  await page.evaluate(() => window.present('result', false, {
    kind: 'tsumo', title: 'ツモ', winner: 0, points: 24000, han: 9, fu: 20,
    deltas: [25300, -8100, -8100, -8100],
    yaku: ['立直', '一発', '門前清自摸和', '平和', '一気通貫', 'ドラ', '裏ドラ']
      .map((name, i) => ({ name, han: i === 4 || i === 6 ? 2 : 1 })),
  }));
  for (const size of [{ width: 375, height: 515 }, { width: 320, height: 480 }]) {
    await page.setViewportSize(size);
    await page.waitForFunction(({ width, height }) => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const award = box('.score-award');
      const close = box('.dialog-title button');
      return innerWidth === width && innerHeight === height &&
        (award.right < close.left || award.top > close.bottom) &&
        box('.score-pay-title').bottom <= box('.score-controls').top + 1;
    }, size, { timeout: 3500 });
    await snapshot('payments-' + size.width);
  }
  await page.setViewportSize({ width: 820, height: 820 });
  await page.evaluate(() => window.present('result', false, { kind: 'draw', title: '流局', revealed: [], deltas: [0, 0, 0, 0] }));
  assert(await page.getByText('全員ノーテン').isVisible());
  assert.equal(await page.locator('.delta').count(), 4);
  await snapshot('draw');
  const exhaustive = { kind: 'draw', title: '流局', revealed: [
    { id: 2, hand: 'm1 m1 m3 m3 p3 p3 p0 p7 p7 s1 s1 s8 s8'.split(' '), melds: [] },
    { id: 0, hand: 'm1 m2 m3 m4 m5 m6 p3 p3 p4 p0 s7 s8 s9'.split(' '), melds: [] },
  ], deltas: [1500, -1500, 1500, -1500] };
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(r => window.present('result', true, r, '西北東南'), exhaustive);
  const seats = page.locator('.draw-player');
  const statuses = seats.locator('.draw-player-head strong');
  assert.deepEqual(await statuses.allTextContents(), ['テンパイ', '', '', '']);
  assert.equal(await seats.nth(0).locator('[data-face]').count(), 13);
  assert.equal(await seats.nth(2).locator('[data-face]').count(), 0);
  assert(!await page.locator('.score-pay').isVisible());
  for (const [i, seat] of [2, 3, 0, 1].entries()) {
    await page.waitForFunction(n => window.drawCalls.length === n, i + 1);
    const calls = await page.evaluate(() => window.drawCalls.map(v => [v.seat, v.tenpai]));
    assert.deepEqual(calls.at(-1), [seat, seat === 2 || seat === 0]);
    await page.evaluate(() => window.finishCall());
  }
  await replay.waitFor();
  assert.deepEqual(await statuses.allTextContents(), ['テンパイ', 'ノーテン', 'テンパイ', 'ノーテン']);
  assert.equal(await seats.nth(1).locator('[data-face]').count(), 0);
  assert.equal(await seats.nth(2).locator('[data-face]').count(), 13);
  assert(await page.locator('.score-pay').isVisible());
  await snapshot('draw-tenpai');
  for (const viewport of [{width: 390, height: 844}, {width: 320, height: 568}, {width: 844, height: 390}]) {
    await page.setViewportSize(viewport);
    await page.waitForFunction(() => [...document.querySelectorAll('.draw-player')].every(panel => {
      const faces = panel.querySelectorAll('.mj-tile');
      const p = panel.getBoundingClientRect();
      return faces.length && [...faces].every(face => {
        const r = face.getBoundingClientRect(); return r.left >= p.left - 1 && r.right <= p.right + 1;
      });
    }));
  }
  await replay.click();
  for (const [i, viewport] of [{width: 390, height: 844}, {width: 320, height: 568},
    {width: 844, height: 390}, {width: 568, height: 320}].entries()) {
    await page.setViewportSize(viewport);
    await page.waitForFunction(index => {
      const active = document.querySelector('.draw-player[data-active]');
      if (!active || [...active.parentElement.children].indexOf(active) !== index) return false;
      const hand = active.querySelector('.win-hand').getBoundingClientRect();
      const scroll = document.querySelector('.score-scroll').getBoundingClientRect();
      const bar = document.querySelector('.score-controls').getBoundingClientRect();
      return hand.height > 0 && hand.top >= scroll.top - 1 && hand.bottom <= scroll.bottom + 1
        && bar.bottom <= innerHeight && bar.top >= 0;
    }, i, {timeout: 3500});
    if (i < 3) await page.evaluate(() => window.finishCall());
  }
  await skip.click();
  assert((await page.evaluate(() => window.drawCalls.at(-1))).stopped);
  assert.deepEqual(await statuses.allTextContents(), ['テンパイ', 'ノーテン', 'テンパイ', 'ノーテン']);
  const count = await page.evaluate(() => window.drawCalls.length);
  await page.evaluate(r => window.present('result', false, r, '西北東南'), exhaustive);
  assert(await replay.isVisible());
  assert.equal(await page.evaluate(() => window.drawCalls.length), count, 'A restored draw spoke again');
  await page.evaluate(() => window.present('result', true, {kind: 'draw', title: '四風連打', revealed: [], deltas: [0,0,0,0]}));
  assert.equal(await seats.count(), 0);
  assert.equal(await replay.count(), 0);
  await page.evaluate(() => window.present('final'));
  assert.equal(await page.locator('.standing').count(), 4);
  await snapshot('final');
  assert.deepEqual(errors, []);
  await page.close();
}

try {
  for (const name of (process.env.BROWSERS || 'chromium,firefox,webkit').split(',')) {
    const browser = await engines[name].launch();
    try { await verify(browser, name); console.log(name + ' score presentation passed'); }
    finally { await browser.close(); }
  }
} finally { await server.close(); }
