// For a full local rebuild, pass the engraved/ directory of a tile checkout.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { extractFace } from './tile-source.mjs';

export function checkPaint({ width, height, pixels }, code) {
  assert(width === 192 && height === 256, code + ': unexpected render dimensions');
  let clear = 0, ink = 0, red = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], alpha = pixels[i + 3];
    if (alpha === 0) clear++;
    if (alpha < 160 || Math.min(r, g, b) >= 155) continue;
    ink++;
    if (r - g > 30 && r - b > 20) red++;
  }
  assert(clear > width * height * .05, code + ': expected transparent background');
  assert(ink > width * height * .01, code + ': missing or faint markings');
  if (code.startsWith('0')) assert(red >= ink * .45, code + ': expected a red five');
}

function render(code, face) {
  if (!face) return ''; // Japanese white dragon
  const image = new Resvg(face, { fitTo: { mode: 'width', value: 192 }, font: { loadSystemFonts: false } }).render();
  checkPaint(image, code);
  const webp = execFileSync('cwebp', ['-quiet', '-lossless', '-m', '6', '-o', '-', '--', '-'],
    { input: image.asPng() });
  return `<image id="marks-${code}" width="120" height="160" href="data:image/webp;base64,${webp.toString('base64')}"/>`;
}

// Validate the entire set first. Reuse untouched images byte for byte so a
// different WebP encoder on the runner cannot produce unrelated changes.
export function buildAtlas(readSource, { previous, changed } = {}) {
  const tiles = [];
  for (const suit of 'mpsz') {
    for (const rank of suit === 'z' ? '1234567' : '0123456789') {
      const code = rank + suit;
      tiles.push({ code, id: suit + rank, face: extractFace(readSource(code), code) });
    }
  }
  const atlas = [
    '<svg xmlns="http://www.w3.org/2000/svg">',
    '<!-- hiroshi-manabe/mahjong-tiles engraved, see third_party/tiles.md. -->',
  ];
  for (const { code, id, face } of tiles) {
    let image = '';
    if (face && changed && !changed.has(code)) {
      const match = previous.match(new RegExp(`<symbol id="${id}" viewBox="0 0 120 160">\\n(<image id="marks-${code}" width="120" height="160" href="data:image/webp;base64,[A-Za-z0-9+/=]+"/>)\\n</symbol>`));
      assert(match, 'Invalid previous atlas entry for ' + code);
      image = match[1];
    } else image = render(code, face);
    atlas.push(`<symbol id="${id}" viewBox="0 0 120 160">`, image, '</symbol>');
  }
  return [...atlas, '</svg>', ''].join('\n');
}

if (import.meta.main) {
  const source = process.argv[2];
  assert(source, 'Usage: node scripts/import-tiles.mjs /path/to/mahjong-tiles/engraved');
  const atlas = buildAtlas(code => {
    const file = join(source, code + '.svg');
    assert(lstatSync(file).isFile(), 'Expected a regular file: ' + file);
    return readFileSync(file, 'utf8');
  });
  writeFileSync(new URL('../public/tiles/faces.svg', import.meta.url), atlas);
}
