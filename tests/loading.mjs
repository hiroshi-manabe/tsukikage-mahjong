// Exercise the published assets. Holding the server response also stalls real module workers.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox, webkit } from 'playwright';
import { preview } from 'vite';

const fixture = JSON.parse(await readFile(new URL('./fixtures/v1-hand.json', import.meta.url)));
const builtPage = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
const browsers = { chromium, firefox, webkit };
const names = (process.env.BROWSERS || 'chromium,firefox,webkit').split(',').map(name => name.trim());
let held;
const server = await preview({
  base: '/mahjong/',
  logLevel: 'error',
  preview: { host: '127.0.0.1', port: 0 },
  plugins: [{
    name: 'hold-loading-assets',
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!held?.pattern.test(req.url)) return next();
        const gate = held;
        if (gate.streamPage) {
          const cut = builtPage.indexOf('<symbol id="p6"');
          assert(cut > builtPage.indexOf('id="tile-atlas"') && cut > 0);
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          res.write(builtPage.slice(0, cut));
          gate.seen.resolve(true);
          gate.response.promise.then(() => { if (!res.destroyed) res.end(builtPage.slice(cut)); });
          return;
        }
        gate.seen.resolve(true);
        gate.response.promise.then(code => {
          if (res.destroyed) return;
          if (code === 200) return next();
          res.writeHead(code, { 'Cache-Control': 'no-store' });
          res.end();
        });
      });
    },
  }],
});
const url = server.resolvedUrls.local[0];
const asset = {
  entry: /\/assets\/index-[^/]+\.js$/,
  style: /\/assets\/main-[^/]+\.css$/,
  worker: /\/assets\/worker-[^/]+\.js$/,
};
function hold(pattern, streamPage = false) {
  const gate = { pattern, streamPage, seen: Promise.withResolvers(), response: Promise.withResolvers() };
  held = gate;
  return {
    async waitForRequest() {
      assert(await Promise.race([gate.seen.promise, delay(6000, false, { ref: false })]), `No request matched ${pattern}`);
    },
    release(code = 200) { held = null; gate.response.resolve(code); },
  };
}
async function ensurePaint(page, name) {
  const splash = page.locator('#boot-screen');
  await splash.waitFor();
  assert(await page.locator('#boot-default').isVisible());
  assert.equal(await page.locator('#foyer').isVisible(), false);
  assert.equal(await splash.locator('.loading-track').evaluate(el => getComputedStyle(el, '::after').animationName), 'none');
  if (name === 'chromium') {
    await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length);
  }
}
async function withoutJavaScript(browser) {
  const page = await browser.newPage({ javaScriptEnabled: false });
  try {
    await page.goto(url);
    assert(await page.getByRole('heading', { name: '月影麻雀' }).isVisible());
    assert(await page.getByText('月影麻雀を遊ぶにはブラウザのJavaScriptを有効にしてください。').isVisible());
    assert.equal(await page.locator('#boot-status').isVisible(), false);
    assert.equal(await page.locator('#boot-screen .loading-track').isVisible(), false);
  } finally { await page.close(); }
}
async function boot(browser, name, file, fail) {
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(6000);
  const gate = hold(asset[file]);
  try {
    await page.goto(url, { waitUntil: 'commit' });
    await ensurePaint(page, name);
    await gate.waitForRequest();
    if (fail) {
      gate.release(503);
      await page.locator('#boot-error').waitFor();
      await page.keyboard.press('Tab');
      assert(await page.locator('#boot-retry').evaluate(el => el === document.activeElement));
      await page.keyboard.press('Enter');
    } else {
      await page.locator('#boot-slow').waitFor({ timeout: 12000 });
      assert(await page.locator('#boot-retry').isVisible());
      gate.release();
    }
    await page.locator('#foyer [data-cmd="choose"]').waitFor();
    await page.locator('#boot-screen').waitFor({ state: 'detached' });
  } finally {
    gate.release();
    await page.close();
  }
}

async function delayedTileArt(browser) {
  const gate = hold(/^\/mahjong\/\?slow-art$/, true);
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  let externalFaces = 0;
  try {
    await page.route('**/tiles/faces.svg*', route => { externalFaces++; return route.abort(); });
    await page.addInitScript(save => {
      localStorage.setItem('tsukikage.v1.checkpoint', JSON.stringify(save));
      // An inline image can have a non-empty bounding box before its pixels exist.
      const decode = SVGImageElement.prototype.decode;
      SVGImageElement.prototype.decode = async function () {
        await decode.call(this);
        if (this.id === 'marks-6p') await new Promise(resolve => { window.finishFace = resolve; });
      };
      new MutationObserver((_, observer) => {
        if (!document.querySelector('.hand-tile[data-action]')) return;
        observer.disconnect();
        requestAnimationFrame(() => {
          const ink = [...document.querySelectorAll('.hand-tile [data-face]:not([data-face="z5"]) use')];
          window.firstHandPainted = ink.length > 0 && ink.every(el => el.getBBox().width > 0);
        });
      }).observe(document, { subtree: true, childList: true });
    }, fixture.storage.checkpoint);
    await page.goto(url + '?slow-art', { waitUntil: 'commit' });
    await gate.waitForRequest();
    await page.locator('#boot-default').waitFor();
    assert.equal(await page.locator('button[data-cmd="resume"], .hand-tile').count(), 0);
    gate.release();
    await page.waitForFunction(() => !!window.finishFace);
    assert(await page.locator('#boot-screen').isVisible());
    assert.equal(await page.locator('button[data-cmd="resume"], .hand-tile').count(), 0);
    await page.evaluate(() => window.finishFace());
    await page.locator('button[data-cmd="resume"]:visible').click();
    await page.waitForFunction(() => window.firstHandPainted !== undefined);
    assert.equal(await page.evaluate(() => window.firstHandPainted), true, 'Tile ink missing on the first playable frame');
    assert.equal(externalFaces, 0, 'The table still requested an external tile sprite');
  } finally {
    gate.release();
    await page.close();
  }
}

async function table(browser) {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  await page.addInitScript(storage => {
    if (localStorage.getItem('tsukikage.v1.checkpoint') === null) {
      localStorage.setItem('tsukikage.v1.checkpoint', JSON.stringify(storage.checkpoint));
    }
  }, fixture.storage);
  let gate;
  try {
    await page.goto(url);
    const stage = page.locator('[data-loading-stage]');
    const panel = page.locator('#table-loading');
    const checkpoint = () => page.evaluate(() => JSON.parse(localStorage.getItem('tsukikage.v1.checkpoint')));
    const cmd = name => page.locator(`[data-cmd="${name}"]:visible`);
    await cmd('resume').waitFor();
    // Record the actual worker-ready messages, even when replay/dealing takes only one frame.
    await stage.evaluate(el => {
      window.stages = [];
      new MutationObserver(() => window.stages.push(el.textContent)).observe(el, { childList: true });
    });
    gate = hold(/audio\/music\/table\.mp3$/);
    await cmd('resume').click();
    await gate.waitForRequest();
    assert.match(await panel.innerText(), /BGM/);
    assert.equal(page.workers().length, 0, 'The match started before the recording finished downloading');
    assert.equal(await page.locator('.hand-tile').count(), 0);
    gate.release(503);
    await panel.locator('[data-loading-retry]').waitFor();
    await panel.getByRole('button', { name: 'タイトルに戻る' }).click();
    assert.deepEqual(await checkpoint(), fixture.storage.checkpoint);

    gate = hold(asset.worker);
    await cmd('resume').click();
    await panel.waitFor();
    assert.equal(await stage.innerText(), '対局を再開します');
    assert.equal(await page.locator('#felt').getAttribute('aria-busy'), 'true');
    await gate.waitForRequest();
    // The worker cannot acknowledge suspend until its blocked script loads.
    const back = panel.getByRole('button', { name: 'タイトルに戻る' });
    await back.waitFor({ timeout: 12000 });
    assert(await back.evaluate(el => el === document.activeElement));
    await page.keyboard.press('Enter');
    await cmd('resume').waitFor();
    assert.deepEqual(await checkpoint(), fixture.storage.checkpoint);
    gate.release();

    gate = hold(asset.worker);
    await cmd('resume').click();
    await gate.waitForRequest();
    gate.release(503);
    const retry = panel.getByRole('button', { name: 'もう一度試す' });
    await retry.waitFor();
    assert(await retry.evaluate(el => el === document.activeElement));
    assert.equal(await page.locator('#felt').getAttribute('aria-busy'), null);
    assert.deepEqual(await checkpoint(), fixture.storage.checkpoint);
    await page.keyboard.press('Enter');
    await page.locator('.table-score').first().waitFor();
    assert.equal(await panel.isVisible(), false);
    assert.equal(await page.locator('#felt').getAttribute('aria-busy'), null);
    assert(await page.evaluate(() => window.stages.includes('保存した局面を復元中…')));

    await page.reload();
    await cmd('choose').click();
    await cmd('sit').click();
    await stage.evaluate(el => {
      window.stages = [];
      new MutationObserver(() => window.stages.push(el.textContent)).observe(el, { childList: true });
    });
    await cmd('replace').click();
    await page.locator('.table-score').first().waitFor();
    assert(await page.evaluate(() => window.stages.includes('卓を準備しています') && window.stages.includes('配牌中…')));
    assert(!await panel.isVisible());
  } finally {
    gate?.release();
    await page.close();
  }
}

try {
  for (const name of names) {
    const browser = await browsers[name].launch();
    try {
      await withoutJavaScript(browser);
      await boot(browser, name, 'entry', false);
      await boot(browser, name, 'entry', true);
      await boot(browser, name, 'style', true);
      await delayedTileArt(browser);
      await table(browser);
      console.log(`${name}: first paint, slow tile art and failed assets, worker cancellation, retry, resume and deal passed`);
    } finally { await browser.close(); }
  }
} finally { await server.close(); }
