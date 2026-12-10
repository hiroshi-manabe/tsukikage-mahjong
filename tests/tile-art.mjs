// Inspect a browser screenshot so a valid SVG reference with missing paint fails too.
import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';
import { createServer } from 'vite';

async function mountTiles() {
  const { tile } = await import('/src/tiles.js');
  const sheet = document.createElement('div');
  sheet.id = 'tile-art-sheet';
  sheet.style.cssText = 'width:700px;padding:8px;background:#18483d;display:grid;gap:4px';
  document.body.replaceChildren(document.getElementById('tile-atlas'), sheet);
  const codes = [...'mpsz'].flatMap(suit =>
    [...(suit === 'z' ? '1234567' : '1234567890')].map(rank => suit + rank));

  for (const [size, width] of [['hand', 52], ['river', 18], ['indicator', 16], ['mini', 14]]) {
    const group = document.createElement('div');
    if (size === 'hand') group.className = 'hand';
    group.dataset.size = size;
    const columns = size === 'hand' ? 12 : 24;
    group.style.cssText = `--tile-w:${width}px;display:grid;gap:2px;grid-template-columns:repeat(${columns},max-content)`;
    group.innerHTML = codes.map(code => tile(code, { size })).join('');
    sheet.append(group);
  }
  const whiteCases = [...sheet.querySelectorAll('[data-face="z5"]')];
  return whiteCases.length === 4 && whiteCases.every(n => n.getAttribute('aria-label') === '白' && !n.querySelector('svg'));
}

async function readPixels(base64) {
  const image = new Image();
  image.src = 'data:image/png;base64,' + base64;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  const sheet = document.querySelector('#tile-art-sheet');
  const origin = sheet.getBoundingClientRect();
  const results = [];
  for (const tile of sheet.querySelectorAll('[data-face]')) {
    const rect = tile.querySelector('.mj-tile__face').getBoundingClientRect();
    // The ivory bevel curves around the outermost pixels.
    const inset = Math.max(2, rect.width * .08);
    const left = Math.ceil(rect.left - origin.left + inset);
    const top = Math.ceil(rect.top - origin.top + inset);
    const right = Math.floor(rect.right - origin.left - inset);
    const bottom = Math.floor(rect.bottom - origin.top - inset);
    let ink = 0;
    let red = 0;
    let upperBlue = 0;
    let upperRed = 0;
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const offset = 4 * (y * canvas.width + x);
        const [r, g, b] = pixels.subarray(offset, offset + 3);
        if (Math.min(r, g, b) >= 155) continue;
        ink++;
        const isRed = r - g > 30 && r - b > 20;
        if (isRed) red++;
        if ((y - rect.top + origin.top) / rect.height < .38) {
          if (isRed) upperRed++;
          if (b - r > 25 && b - g > 10) upperBlue++;
        }
      }
    }
    results.push({ code: tile.dataset.face, size: tile.parentElement.dataset.size, ink, red, upperRed, upperBlue });
  }
  return results;
}

const engines = { chromium, firefox, webkit };
const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
try {
  await server.listen();
  for (const name of (process.env.BROWSERS || 'chromium,firefox,webkit').split(',')) {
    const browser = await engines[name.trim()].launch();
    try {
      const page = await browser.newPage({ viewport: { width: 760, height: 800 } });
      await page.goto(server.resolvedUrls.local[0]);
      await page.locator('body[data-screen="title"] #foyer button').first().waitFor();
      assert.ok(await page.evaluate(mountTiles), 'unprinted Japanese white dragon in all four sizes');
      await page.waitForFunction(() => document.querySelector('[data-face="p1"] use')?.getBBox().width > 0);
      const capture = await page.locator('#tile-art-sheet').screenshot({ scale: 'css' });
      const faces = await page.evaluate(readPixels, capture.toString('base64'));
      assert.equal(faces.length, 37 * 4);
      for (const { code, size, ink, red, upperRed, upperBlue } of faces) {
        const label = name + ' ' + size + ' ' + code;
        if (code === 'z5') assert.equal(ink, 0, label + ' blank surface');
        else assert.ok(ink >= 4, label + ' visible inscription');
        if (code === 'p6' || code === 'p8') {
          assert.ok(upperBlue >= 2, label + ' indigo upper pair');
          assert.equal(upperRed, 0, label + ' upper pair has no vermilion');
          if (code === 'p6') assert.ok(red >= ink * .4, label + ' vermilion lower group');
          if (code === 'p8') assert.equal(red, 0, label + ' all four rows are indigo');
        }
        if (code.endsWith('0')) assert.ok(red >= 4 && red >= ink * .8, label + ' red five');
      }
      console.log(name + ' painted all 37 tile faces at hand, river, indicator and miniature sizes');
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
