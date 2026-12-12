// node scripts/compare-tiles.mjs previous-faces.svg comparison.png
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const [previous, output] = process.argv.slice(2);
assert(previous && output, 'Usage: node scripts/compare-tiles.mjs <previous faces.svg> <output.png>');
const oldAtlas = await readFile(previous, 'utf8');

async function compare(svg) {
  const { tile, tileName } = await import('/src/tiles.js');
  const current = document.getElementById('tile-atlas');
  const prior = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const codes = [...'mpsz'].flatMap(suit =>
    [...(suit === 'z' ? '1234567' : '1234567890')].map(rank => suit + rank));
  const changed = [];
  for (const atlas of [prior, current]) {
    if (atlas.querySelectorAll('symbol').length !== codes.length) throw new Error('Expected 37 tiles');
  }

  // Give the previous images separate IDs. Only copy their raster data into the game.
  for (const code of codes) {
    const symbol = current.querySelector('#' + code);
    const old = prior.querySelector('#' + code);
    if (!symbol || !old) throw new Error('Missing tile ' + code);
    if (code === 'z5') {
      if (symbol.childElementCount || old.childElementCount) throw new Error('White dragon must be blank');
      continue;
    }
    const copy = symbol.cloneNode(true);
    copy.id = 'old-' + code;
    const image = copy.querySelector('image');
    const href = old.querySelector('image')?.getAttribute('href');
    if (!image || !href?.startsWith('data:image/webp;base64,')) throw new Error('Missing artwork for ' + code);
    if (image.getAttribute('href') !== href) changed.push(code);
    image.id = 'old-' + image.id;
    image.setAttribute('href', href);
    current.append(copy);
  }

  const sheet = document.createElement('main');
  sheet.id = 'comparison';
  document.body.replaceChildren(current, sheet);
  const shown = changed.length ? changed : codes;
  const columns = Math.min(3, Math.ceil(shown.length / 8));
  const rows = Math.ceil(shown.length / columns);
  for (let start = 0; start < shown.length; start += rows) {
    const section = document.createElement('section');
    section.innerHTML = '<header><span>Tile</span><span>Before</span><span>After</span></header>';
    for (const code of shown.slice(start, start + rows)) {
      const pair = `<div class="pair"><span class="hand">${tile(code)}</span><span class="river-anchor seat-0">
        <span class="river">${tile(code, { size: 'river' })}</span></span></div>`;
      const before = pair.replaceAll(`href="#${code}"`, `href="#old-${code}"`);
      section.insertAdjacentHTML('beforeend', `<div class="row">
        <span>${tileName(code)}<small>${code[1] + code[0]}</small></span>${before}${pair}</div>`);
    }
    sheet.append(section);
  }
  // A valid reference can have a nonzero bounding box even if it is fully transparent.
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  for (const image of current.querySelectorAll('image')) {
    await image.decode().catch(() => { throw new Error('Cannot decode ' + image.id); });
    ctx.clearRect(0, 0, 24, 32);
    ctx.drawImage(image, 0, 0, 24, 32);
    const pixels = ctx.getImageData(0, 0, 24, 32).data;
    if (!pixels.some((v, i) => i % 4 === 3 && v > 96)) throw new Error('Invisible markings on ' + image.id);
  }
  await document.fonts.ready;
  for (const use of sheet.querySelectorAll('use')) {
    if (!use.getBBox().width) throw new Error('Missing paint for ' + use.getAttribute('href'));
  }
  return changed;
}

const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
try {
  await server.listen();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1600, height: 900 } });
    await page.goto(server.resolvedUrls.local[0]);
    await page.locator('body[data-screen="title"] #foyer button').first().waitFor();
    await page.addStyleTag({ content: `
      #comparison { display:flex; width:max-content; gap:24px; padding:18px 26px 6px;
        color:#fff1ca; background:radial-gradient(ellipse at 50% 0%,#154841,#071c21); }
      #comparison section + section { border-left:1px solid #d9bd7740; padding-left:24px; }
      #comparison :is(header,.row) { display:grid; grid-template-columns:88px 166px 166px;
        align-items:center; text-align:center; }
      #comparison header { color:#edce88; font:600 12px var(--sans); text-transform:uppercase;
        letter-spacing:2px; padding-bottom:14px; border-bottom:1px solid #dfbf7b99; }
      #comparison .row { padding:15px 0; font:600 19px var(--serif); }
      #comparison .row + .row { border-top:1px solid #f1deb533; }
      #comparison small { display:block; color:#adcac6; margin-top:5px; font:14px monospace; }
      #comparison .pair { display:flex; justify-content:center; align-items:end; gap:12px; }
      #comparison .hand { --tile-w:76px; }
      #comparison .river-anchor { position:static; width:auto; height:auto; --tile-w:28px; }
    ` });
    const changed = await page.evaluate(compare, oldAtlas);
    await page.locator('#comparison').screenshot({ path: output, type: 'png' });
    console.log(changed.length ? 'Compared ' + changed.join(', ') : 'No changed tiles. Showing all 37.');
  } finally { await browser.close(); }
} finally { await server.close(); }
