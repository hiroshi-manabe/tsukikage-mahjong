// Build first, or set SMOKE_URL to a running table. CAPTURES saves riichi.png and win.png.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium, devices, firefox, webkit } from 'playwright';
import { preview } from 'vite';
import { yakuClip } from '../src/yaku-voice.js';
import { presentationCheckpoint } from './fixtures/presentation.mjs';

const engines = { chromium, firefox, webkit };
const names = (process.env.BROWSERS || 'chromium,firefox,webkit').split(',').map(s => s.trim());
const captureEngine = names.includes('chromium') ? 'chromium' : names[0];
const yaku = [
  ['立直', 1], ['一発', 1], ['門前清自摸和', 1], ['平和', 1], ['一気通貫', 2], ['ドラ', 1], ['裏ドラ', 2],
];
const scene = 'dialog[open] .score-scene';
const prefix = 'tsukikage.v1.';

function storage(url, opponent) {
  const values = {
    checkpoint: presentationCheckpoint(opponent),
    prefs: { voice: !opponent, effects: true, noCalls: true, autoWin: false, speed: 1 },
  };
  return { cookies: [], origins: [{ origin: new URL(url).origin, localStorage:
    Object.entries(values).map(([key, value]) => ({ name: prefix + key, value: JSON.stringify(value) })) }] };
}

// Observe the real decoded buffers at the browser's audio output, including scheduled stops.
// The observer also records each visible inscription without taking control of animation timing.
function watchPerformance() {
  const played = [], readings = [], accents = [], decoded = [], tiles = [], music = [];
  window.performanceLog = { played, readings, accents, decoded, tiles, music };
  const files = new WeakMap();
  const read = Response.prototype.arrayBuffer;
  Response.prototype.arrayBuffer = async function() {
    const bytes = await read.call(this);
    if (this.url.includes('/audio/')) files.set(bytes, this.url.split('/audio/').pop());
    if (this.url.startsWith('data:audio/') || this.url.endsWith('/table-tiles.wav')) files.set(bytes, 'table-tiles.wav');
    return bytes;
  };
  const decode = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = async function(bytes, ...args) {
    const buffer = await decode.call(this, bytes, ...args);
    files.set(buffer, files.get(bytes));
    decoded.push(files.get(bytes));
    return buffer;
  };
  const original = AudioBufferSourceNode.prototype.start;
  const attachMedia = AudioContext.prototype.createMediaElementSource;
  AudioContext.prototype.createMediaElementSource = function(media) {
    window.tableRecording = media;
    media.addEventListener('playing', () => {
      music.push({ file: media.currentSrc, loop: media.loop });
    });
    return attachMedia.call(this, media);
  };
  AudioBufferSourceNode.prototype.start = function(time, offset, duration) {
    if (this.group === 'effect' && files.get(this.buffer) === 'table-tiles.wav') {
      tiles.push(Math.round(offset / duration));
    }
    if (this.group === 'effect' && this.buffer?.duration > 1) accents.push(this.buffer.duration);
    if (this.group === 'voice') {
      const file = files.get(this.buffer);
      const cue = { time, offset, duration, file, narrator: file?.startsWith('yaku'), ended: false, stopped: false };
      played.push(cue);
      const stop = this.stop.bind(this);
      this.stop = (...args) => { cue.stopped = true; return stop(...args); };
      this.addEventListener('ended', () => { cue.ended = true; }, { once: true });
      if (cue.narrator) queueMicrotask(() => window.dispatchEvent(new Event('test-narration-start')));
    }
    return original.apply(this, arguments);
  };
  // A short cut-in can finish before Playwright regains control after the discard.
  // Capture it at render time, including its actual geometry and motion setting.
  const observer = new MutationObserver(() => {
    const cutIn = document.querySelector('#table-fx .riichi-sweep');
    if (cutIn && !window.performanceLog.riichi) {
      const rect = cutIn.getBoundingClientRect();
      window.performanceLog.riichi = {
        seat: cutIn.dataset.seat, text: cutIn.innerText,
        art: cutIn.querySelector('img').getAttribute('src'),
        visible: rect.width > 0 && rect.height > 0 && getComputedStyle(cutIn).visibility === 'visible',
        animation: getComputedStyle(cutIn).animationName,
      };
    }
    const ink = document.querySelector('dialog[open] [data-show="reading"] [data-ink]')?.textContent;
    if (ink && readings.at(-1) !== ink) readings.push(ink);
  });
  observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-show'] });
}

async function discardDraw(page, touch = false) {
  const tile = page.locator('.hand-tile.drawn[data-action]:enabled');
  const action = await tile.getAttribute('data-action');
  if (touch) await tile.tap();
  else await tile.click();
  const confirm = page.locator(`.hand-tile.selected[data-action="${action}"]`);
  if (await confirm.count()) {
    if (touch) await confirm.tap();
    else await confirm.click();
  }
}

async function capture(page, directory, filename) {
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: path.join(directory, filename) });
}

async function resume(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-cmd="resume"]:visible').click();
  await page.locator('body[data-screen="table"]').waitFor();
}

async function interruptReplay(page, selector) {
  // A short yaku can finish between two Playwright calls on a loaded CI runner.
  // Press the real dialog control on the first audio frame of the new reading.
  await page.evaluate(selector => {
    window.addEventListener('test-narration-start', () => document.querySelector(selector).click(), { once: true });
  }, selector);
  await page.locator('[data-score="replay"]:visible').click();
}

async function delayFirstReading(page) {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const pattern = /\/audio\/(?:yaku-ja|yaku\/riichi)\.mp3$/;
  await page.route(pattern, async route => { await gate; await route.continue(); });
  return async () => {
    const replay = page.locator('[data-score="replay"]:visible');
    const skip = page.locator('[data-score="skip"]:visible');
    const fetching = page.waitForRequest(request => request.url().endsWith('/yaku/riichi.mp3'));
    try {
      await replay.click();
      await fetching;
      await page.getByText('役の音声を読み込み中…', { exact: true }).waitFor();
      await page.waitForTimeout(3200);
      assert.equal(await page.locator('[data-ink]').innerText(), '立直', 'A pending replay advanced without its first recording');
      await skip.click();
      await page.locator(scene + '[data-show="settled"]').waitFor({ timeout: 1500 });
      release();
      await page.waitForFunction(() => ['yaku-ja.mp3', 'yaku/riichi.mp3'].every(f => window.performanceLog.decoded.includes(f)));
      assert.equal(await page.evaluate(() => window.performanceLog.played.filter(c => c.narrator).length), 0,
        'A cancelled replay spoke after its recording arrived');
    } finally {
      release();
      await page.unroute(pattern);
    }
  };
}

async function skipColdOpening(page, url) {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const pattern = /\/audio\/(?:yaku-ja|yaku\/[^/]+)\.mp3$/;
  await page.route(pattern, async route => { await gate; await route.continue(); });
  try {
    await page.evaluate(([key, value]) => localStorage.setItem(key, JSON.stringify(value)),
      [prefix + 'checkpoint', presentationCheckpoint()]);
    await resume(page, url);
    await page.locator('[data-cmd="riichi"]').click();
    await discardDraw(page);
    await page.getByRole('button', { name: 'ツモ', exact: true }).click();
    await page.locator('[data-opening] [data-ink]').filter({ hasText: 'ツモ' }).waitFor();
    await page.getByText('役の音声を読み込み中…', { exact: true }).waitFor();
    await page.locator('[data-score="skip"]:visible').click();
    await page.locator(scene + '[data-show="settled"]').waitFor({ timeout: 1500 });
    release();
    await page.waitForFunction(() => window.performanceLog.decoded.includes('yaku/riichi.mp3'));
    assert.deepEqual(await page.evaluate(() => window.performanceLog.readings), ['ツモ']);
    assert.equal(await page.evaluate(() => window.performanceLog.played.filter(c => c.narrator).length), 0);
  } finally {
    release();
    await page.unroute(pattern);
  }
}

async function unavailableReading(page, url, expectedFailures) {
  const pattern = /\/audio\/(?:yaku-ja|yaku\/menzen-tsumo)\.mp3$/;
  await page.route(pattern, route => {
    expectedFailures.add(route.request().url());
    return route.fulfill({ status: 503, contentType: 'audio/mpeg', body: '' });
  });
  try {
    await resume(page, url);
    await page.locator('[data-score="replay"]:visible').click();
    const sheet = page.locator(scene + '[data-show="settled"]');
    await sheet.waitFor();
    const log = await page.evaluate(() => window.performanceLog);
    assert.deepEqual(log.readings, yaku.map(([name]) => name));
    const available = yaku.filter(([name]) => name !== '門前清自摸和');
    assert.deepEqual(log.played.filter(cue => cue.narrator).map(cue => cue.file),
      available.map(([name, han]) => `yaku/${yakuClip({ name, han })[2]}.mp3`));
    assert.equal(expectedFailures.size, 2);
  } finally { await page.unroute(pattern); }
}

async function desktop(page, url, directory, delayedSprite, expectedFailures) {
  const requests = new Set();
  page.on('request', request => requests.add(new URL(request.url()).pathname.split('/').pop()));
  let spriteStarts = 0, releaseSprite, startedAt;
  if (delayedSprite) {
    const gate = new Promise(resolve => { releaseSprite = resolve; });
    // Simulate the initial award requests queued behind art on a 32 KiB/s cold connection.
    await page.route('**/audio/yaku/*.mp3', async route => {
      const response = await route.fetch();
      const bytes = await response.body();
      const filename = route.request().url().split('/').pop();
      const initialQueue = { 'riichi.mp3': 13000, 'ippatsu.mp3': 13000, 'menzen-tsumo.mp3': 21000 }[filename] || 0;
      await new Promise(resolve => setTimeout(resolve, initialQueue + 200 + bytes.length / 32.768));
      await route.fulfill({ response, body: bytes });
    });
    await page.route('**/audio/yaku-ja.mp3', async route => {
      spriteStarts++;
      startedAt ??= Date.now();
      await gate;
      await route.continue();
    });
  }
  await resume(page, url);
  const discard = page.locator('.drawn[data-preview]');
  await discard.hover();
  const preview = page.locator('.wait-preview');
  await preview.waitFor();
  assert.deepEqual(await preview.locator('[data-face]').evaluateAll(nodes => nodes.map(n => n.dataset.face)), ['p2','p5']);

  const riichi = page.locator('[data-cmd="riichi"]');
  await riichi.waitFor();
  if (delayedSprite) assert.equal(spriteStarts, 1, 'A cold resumed hand must preload its narrator on entry');
  assert.equal(await page.locator('.river .mj-tile').count(), 20);
  await riichi.click();
  assert.equal(await page.locator('.hand-tile.drawn[data-action] [data-face]').getAttribute('data-face'), 'z1');
  await discardDraw(page);
  const effect = await (await page.waitForFunction(() => window.performanceLog.riichi)).jsonValue();
  assert.equal(effect.seat, '0');
  assert(effect.visible);
  assert.notEqual(effect.animation, 'none');
  assert.match(effect.text, /東家.*あなた/);
  assert.match(effect.art, /fox-riichi\.webp$/);
  if (directory) {
    const cutIn = page.locator('#table-fx .riichi-sweep.actor-0');
    await cutIn.locator('img').evaluate(img => img.decode());
    await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('.riichi-sweep')).opacity) > 0.98);
    await capture(page, directory, 'riichi.png');
  }

  const tsumo = page.getByRole('button', { name: 'ツモ', exact: true });
  await tsumo.waitFor();
  assert.equal(await page.locator('.hand-tile.drawn [data-face]').getAttribute('data-face'), 'p2');
  const stick = page.locator('.bet-anchor.seat-0 .bet');
  assert(await stick.isVisible());
  assert((await stick.boundingBox()).height >= 5);
  assert.equal(await page.locator('#rack .riichi-pin').innerText(), '立直');
  await tsumo.click();
  const reading = page.locator(scene + '[data-show="reading"]');
  await reading.waitFor();
  assert(await page.evaluate(() => window.tableRecording?.paused), 'Table music continued into the winning hand');
  assert.match(await reading.locator('[data-ink]').innerText(), /ツモ/);
  // Check the animated hand in the production bundle, before the sheet
  // replaces the perspective transform with the flat review layout.
  const faces = await reading.locator('.win-hand .mj-tile').evaluateAll(tiles =>
    tiles.map(tile => {
      const r = tile.getBoundingClientRect();
      return r.width > 0 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
    }));
  assert.equal(faces.length, 14);
  assert(faces.every(Boolean), 'The win animation clipped a tile');
  if (delayedSprite) {
    const waiting = reading.locator('.score-ordinal[data-loading]');
    await waiting.waitFor();
    assert.equal(await reading.locator('[data-ink]').innerText(), 'ツモ');
    await reading.locator('[data-ink]').filter({ hasText: '門前清自摸和' }).waitFor({ timeout: 35000 });
    await waiting.waitFor();
    assert.equal(await reading.locator('[data-ink]').innerText(), '門前清自摸和');
  }
  if (directory) {
    await reading.locator('[data-ink]').filter({ hasText: '一気通貫' }).waitFor();
    await reading.locator('.score-performance').evaluate(async el => {
      await Promise.all(el.getAnimations().map(a => a.finished.catch(() => {})));
    });
    await capture(page, directory, 'win.png');
  }
  const sheet = page.locator(scene + '[data-show="settled"]');
  await sheet.waitFor();
  assert.deepEqual(await sheet.locator('.yaku-lines dt').allTextContents(), yaku.map(([name]) => name));
  assert.equal(await sheet.locator('.delta').count(), 4);
  assert.equal(await sheet.locator('.win-hand .mj-tile').count(), 14);
  const log = await page.evaluate(() => window.performanceLog);
  assert.deepEqual(log.readings, ['ツモ', ...yaku.map(([name]) => name)]);
  const clips = log.played.filter(cue => cue.narrator);
  assert.equal(clips.length, yaku.length);
  for (const [index, [name, han]] of yaku.entries()) {
    const [start, , file] = yakuClip({ name, han });
    const clip = clips[index];
    if (clip.file === 'yaku-ja.mp3') assert.equal(Math.round(clip.offset * 1000), start);
    else assert.equal(clip.file, `yaku/${file}.mp3`);
  }
  if (delayedSprite) {
    assert(clips.every(cue => cue.file.startsWith('yaku/')));
    assert(Date.now() - startedAt > 21000);
    assert.equal(spriteStarts, 1, 'A pending sprite must be shared across the seven readings');
    const completed = page.waitForResponse(response => response.url().endsWith('/audio/yaku-ja.mp3') && response.ok());
    releaseSprite();
    await completed;
    await page.unroute('**/audio/yaku/*.mp3');
    await page.unroute('**/audio/yaku-ja.mp3');
  }
  assert(clips.every(cue => cue.ended && !cue.stopped));
  assert(log.accents.some(duration => duration >= 1.25 && duration <= 1.37));
  const strikes = log.tiles.filter(slot => slot < 3);
  assert(strikes.length >= 2 && strikes.slice(1).every((slot, i) => slot !== strikes[i]),
    'Discards and the riichi declaration should use distinct recorded tile strikes');
  assert(log.tiles.includes(3), 'Drawing a tile should use the softer contact');
  await page.waitForFunction(() => window.performanceLog.music.some(cue =>
    cue.loop && cue.file.startsWith('blob:')));
  for (const slot of [3, 5]) assert(log.played.some(cue => !cue.narrator && cue.offset === slot));
  for (const file of ['seat-0.mp3', 'yaku-ja.mp3', 'table.mp3']) assert(requests.has(file), 'Missing audio response: ' + file);

  await interruptReplay(page, 'dialog[open] [data-score="skip"]');
  await page.waitForFunction(count => window.performanceLog.played.filter(c => c.narrator).length > count, clips.length);
  await sheet.waitFor();
  assert(await page.evaluate(() => window.performanceLog.played.filter(c => c.narrator).at(-1).stopped));

  // A reopened result is a static score sheet. An explicit replay remains available.
  const checkColdReplay = delayedSprite ? await delayFirstReading(page) : null;
  await resume(page, url);
  await sheet.waitFor();
  await page.waitForFunction(() => performance.now() > 1400);
  assert.deepEqual(await page.evaluate(() => window.performanceLog.readings), []);
  assert.equal(await page.evaluate(() => window.performanceLog.played.filter(c => c.narrator).length), 0);
  if (checkColdReplay) await checkColdReplay();
  if (delayedSprite) await unavailableReading(page, url, expectedFailures);
  await interruptReplay(page, 'dialog[open] .score-controls [data-action]');
  await page.locator('dialog[open] .standings').waitFor();
  assert(await page.evaluate(() => window.performanceLog.played.filter(c => c.narrator).at(-1).stopped));
  if (delayedSprite) await skipColdOpening(page, url);
}

async function reducedMotion(page, url, touch) {
  await resume(page, url);
  await discardDraw(page, touch);
  const cutIn = await (await page.waitForFunction(() => window.performanceLog.riichi)).jsonValue();
  assert.equal(cutIn.seat, '1');
  assert(cutIn.visible);
  assert.match(cutIn.text, /南家.*旅人/);
  assert.match(cutIn.art, /duel-0\.webp$/);
  assert.equal(cutIn.animation, 'none');
  await page.locator('.bet-anchor.seat-1 .bet').waitFor();
  assert.equal(await page.locator('.nameplate.seat-1 .riichi-pin').innerText(), '立直');
  await discardDraw(page, touch);
  const sheet = page.locator(scene + '[data-show="settled"]');
  await sheet.waitFor();
  assert.match(await sheet.locator('.score-nameplate').innerText(), /旅人/);
  assert.match(await sheet.locator('.yaku-lines').innerText(), /ダブル立直/);
  const next = page.getByRole('button', { name: '次へ', exact: true });
  await next.click({ trial: true });
  assert(await next.evaluate(el => {
    const r = el.getBoundingClientRect();
    return r.x >= 0 && r.y >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
  }), 'Score navigation outside viewport');
  const log = await page.evaluate(() => window.performanceLog);
  assert.deepEqual(log.readings, []);
  assert.equal(log.played.filter(c => c.narrator).length, 0);
  assert.equal(log.played.length, 0, 'The voice preference must silence declarations and narration');
  assert(log.accents.some(duration => duration >= 1.25 && duration <= 1.37), 'The riichi cue survives a muted voice');
}

async function run(name, url) {
  assert(Object.hasOwn(engines, name), 'Unknown browser ' + name);
  const browser = await engines[name].launch();
  try {
    for (const opponent of [false, true]) {
      const touch = opponent && name !== 'firefox';
      const viewport = opponent ? { width: 390, height: 844 } : { width: 1440, height: 900 };
      const context = await browser.newContext({
        ...(touch ? devices['iPhone 13'] : {}), viewport,
        reducedMotion: opponent ? 'reduce' : 'no-preference', storageState: storage(url, opponent),
      });
      await context.addInitScript(watchPerformance);
      const page = await context.newPage();
      const errors = [];
      const expectedFailures = new Set();
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => {
        if (message.type() !== 'error') return;
        if (expectedFailures.has(message.location().url) && /503/.test(message.text())) return;
        errors.push(message.text());
      });
      page.setDefaultTimeout(process.env.SMOKE_URL ? 60000 : 18000);
      try {
        if (opponent) await reducedMotion(page, url, touch);
        else await desktop(page, url, name === captureEngine ? process.env.CAPTURES : null,
          name === 'chromium' && (!process.env.SMOKE_URL || process.env.SLOW_NARRATOR === '1'), expectedFailures);
        assert.deepEqual(errors, []);
      } catch (error) {
        await mkdir('test-results', { recursive: true });
        await page.screenshot({ path: `test-results/${name}-presentation-${opponent ? 'mobile' : 'desktop'}.png` }).catch(() => {});
        throw new Error(name + ': ' + [error.message, ...errors].join('\n'), { cause: error });
      } finally { await context.close(); }
    }
    console.log(name + ': player and opponent riichi, yaku sequence and audio, replay/skip, restore and reduced motion passed');
  } finally { await browser.close(); }
}

let server;
try {
  let url = process.env.SMOKE_URL;
  if (!url) {
    server = await preview({ base: '/mahjong/', preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
    url = `http://127.0.0.1:${server.httpServer.address().port}/mahjong/`;
  }
  const outcomes = await Promise.allSettled(names.map(name => run(name, url)));
  const failures = outcomes.filter(outcome => outcome.status === 'rejected').map(outcome => outcome.reason);
  if (failures.length) throw new AggregateError(failures, 'Presentation test failed');
} finally { if (server) await server.close(); }
