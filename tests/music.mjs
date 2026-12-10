// Verify full-file playback with a real incomplete HTTP body, a slow download and an offline loop.
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox, webkit } from 'playwright';
import { createServer } from 'vite';

const songs = Object.fromEntries(await Promise.all(['table.mp3', 'lounge.mp3'].map(async file =>
  [file, await readFile(new URL('../public/audio/music/' + file, import.meta.url))])));
const engines = { chromium, firefox, webkit };
let serveSong;
const server = await createServer({
  server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error',
  plugins: [{
    name: 'interrupt-music-downloads',
    configureServer(vite) {
      vite.middlewares.use((req, res, next) => {
        const { pathname } = new URL(req.url, 'http://test');
        if (pathname === '/music-test.html') {
          res.setHeader('Content-Type', 'text/html');
          res.end('<button>Listen</button>');
        } else if (pathname.startsWith('/audio/music/')) serveSong(pathname.split('/').pop(), res);
        else next();
      });
    },
  }],
});

async function prepare(page, url) {
  await page.goto(url);
  await page.evaluate(async () => {
    const { createTableMusic } = await import('/src/music.js');
    const ctx = new AudioContext();
    const meter = ctx.createAnalyser();
    meter.connect(ctx.destination);
    const attach = ctx.createMediaElementSource.bind(ctx);
    ctx.createMediaElementSource = media => {
      window.song = media;
      const source = attach(media);
      const connect = source.connect.bind(source);
      source.connect = output => { window.mix = output; return connect(output); };
      return source;
    };
    const player = createTableMusic(ctx, meter);
    const samples = new Float32Array(meter.fftSize);
    window.audible = () => {
      meter.getFloatTimeDomainData(samples);
      return samples.some(sample => Math.abs(sample) > 0.0001);
    };
    window.update = (active, selection = 'japanese', volume = 0.36, atTable = true) =>
      player.update(active, volume, atTable, selection);
    window.duck = value => player.duck(value);
    document.querySelector('button').onclick = () => {
      ctx.resume();
      window.update(true);
    };
  });
  await page.getByRole('button', { name: 'Listen' }).click();
}

function response(res, data) {
  res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': data.length, 'Cache-Control': 'no-store' });
  res.end(data);
}

async function check(context, url) {
  const page = await context.newPage();
  const network = [];
  let release;
  const slow = Promise.withResolvers();
  const switched = Promise.withResolvers();
  serveSong = (name, res) => {
    network.push(name);
    if (network.length === 1) return response(res, songs[name].subarray(0, 16000));
    if (network.length === 2 || network.length === 3) {
      res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': songs[name].length, 'Cache-Control': 'no-store' });
      res.write(songs[name].subarray(0, 16000));
      release = () => res.end(songs[name].subarray(16000));
      (network.length === 2 ? slow : switched).resolve();
    } else response(res, songs[name]);
  };
  try {
    await prepare(page, url);
    assert(await Promise.race([slow.promise.then(() => true), delay(15000, false, { ref: false })]),
      'A truncated MP3 was not retried');
    assert.equal(await page.evaluate(() => !!window.song?.currentSrc), false, 'Music started on a partial file');
    await page.evaluate(() => update(false)); // Do not start asynchronously while muted.
    release();
    await page.waitForFunction(async () => !!await (await caches.open('tsukikage-music-v1')).match('/audio/music/table.mp3'));
    assert.equal(await page.evaluate(() => !!window.song?.currentSrc), false);
    await page.evaluate(() => update(true));
    await page.waitForFunction(() => window.song?.currentTime > 0.2 && song.currentSrc.startsWith('blob:'));
    assert.equal(await page.evaluate(() => song.loop), true);
    await page.evaluate(() => { song.currentTime = 12; });
    await page.waitForFunction(() => audible());

    await context.setOffline(true);
    await page.evaluate(() => { song.currentTime = 15; });
    await page.waitForFunction(() => audible());
    const pausedAt = await page.evaluate(() => {
      const position = song.currentTime;
      update(false);
      return position;
    });
    assert.equal(await page.evaluate(() => song.paused), true);
    await page.evaluate(() => update(true));
    await page.waitForFunction(offset => song.currentTime > offset + 0.08, pausedAt);
    await page.evaluate(() => duck(true));
    await page.waitForFunction(() => Math.abs(mix.gain.value - 0.36 * 0.30 * 0.32) < 0.001);
    await page.evaluate(() => { duck(false); update(true, 'japanese', 0.5); });
    await page.waitForFunction(() => Math.abs(mix.gain.value - 0.15) < 0.001);
    await page.evaluate(() => { song.currentTime = song.duration - 0.3; });
    await page.waitForFunction(() => !song.paused && song.currentTime > 0.1 && song.currentTime < 3);
    assert.deepEqual(network, ['table.mp3', 'table.mp3']);

    await context.setOffline(false);
    await page.evaluate(() => update(true, 'lounge'));
    assert(await Promise.race([switched.promise.then(() => true), delay(15000, false, { ref: false })]),
      'Switching to the lounge track did not start its download');
    await page.evaluate(() => update(true, 'japanese'));
    release(); // A slow obsolete choice must never replace the current track.
    await page.waitForFunction(() => !song.paused && song.duration < 150 && song.currentTime > 0.1);
    await page.evaluate(() => update(true, 'lounge'));
    await page.waitForFunction(() => !song.paused && song.duration > 290 && song.currentTime > 0.1);
    await page.evaluate(() => { song.currentTime = 12; });
    await page.waitForFunction(() => audible());
    assert.deepEqual(network, ['table.mp3', 'table.mp3', 'lounge.mp3', 'lounge.mp3']);

    // Open a fresh player in the same browser profile; the server now refuses every music request.
    serveSong = (name, res) => { network.push(name); res.writeHead(503).end(); };
    await prepare(page, url);
    await page.waitForFunction(() => window.song?.currentTime > 0.15);
    await page.evaluate(() => update(true, 'lounge'));
    await page.waitForFunction(() => song.duration > 290 && song.currentTime > 0.15);
    await page.evaluate(() => update(false, 'lounge', 0.36, false));
    await page.waitForFunction(() => song.paused);
    await page.evaluate(() => update(true, 'lounge'));
    await page.waitForFunction(() => !song.paused && song.currentTime > 0 && song.currentTime < 2);
    assert.equal(network.length, 4);
  } catch (error) {
    console.error('Music state', await page.evaluate(() => ({
      clock: window.mix?.context.currentTime, context: window.mix?.context.state,
      gain: window.mix?.gain.value, position: window.song?.currentTime, paused: window.song?.paused,
      seeking: window.song?.seeking, ready: window.song?.readyState, error: window.song?.error?.message,
      online: navigator.onLine,
    })));
    throw error;
  } finally { await page.close(); }
}

await server.listen();
try {
  for (const name of (process.env.BROWSERS || 'chromium,firefox,webkit').split(',')) {
    const profile = await mkdtemp(join(tmpdir(), 'tsukikage-music-'));
    const context = await engines[name].launchPersistentContext(profile);
    try {
      await check(context, new URL('music-test.html', server.resolvedUrls.local[0]).href);
      console.log(name + ' verified complete local music, retry, offline looping, track changes and persistent reuse');
    } finally {
      await context.close();
      await rm(profile, { recursive: true, force: true });
    }
  }
} finally { await server.close(); }
