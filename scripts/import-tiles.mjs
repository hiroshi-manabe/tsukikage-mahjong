// Run manually with the engraved/ directory of a mahjong-tiles checkout.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const source = process.argv[2];
assert(source, 'Usage: node scripts/import-tiles.mjs /path/to/mahjong-tiles/engraved');
const { Resvg } = createRequire(resolve(source, '../package.json'))('@resvg/resvg-js');
const atlas = [
  '<svg xmlns="http://www.w3.org/2000/svg">',
  '<!-- hiroshi-manabe/mahjong-tiles engraved, see third_party/tiles.md. -->',
];

function engravedFace(file, code) {
  const svg = readFileSync(file, 'utf8');
  assert.match(svg, /viewBox="0 0 120 160"/, file);
  // Keep everything after the ivory body, including the ambient filter, grooves
  // and reflections. The game supplies its own bevel and three-dimensional backs.
  const art = svg.match(/<g data-layer="body">[\s\S]*?<\/g>([\s\S]*)<\/svg>/)?.[1];
  assert(art?.includes(`id="marks-${code}"`), file);
  if (code === '5z') {
    assert.doesNotMatch(art, /<(path|circle)\b/);
    return '';
  }
  assert(art.includes('data-layer="engraving"') && art.includes(`filter="url(#ivory-depth-${code})"`), file);
  const face = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 120 160">${art}</svg>`;
  // 192 × 256 covers the largest 91 CSS px hand at 2x display density.
  const png = new Resvg(face, { fitTo: { mode: 'width', value: 192 } }).render().asPng();
  const webp = execFileSync('cwebp', ['-quiet', '-lossless', '-m', '6', '-o', '-', '--', '-'], { input: png });
  return `<image id="marks-${code}" width="120" height="160" href="data:image/webp;base64,${webp.toString('base64')}"/>`;
}

for (const suit of 'mpsz') {
  for (const rank of suit === 'z' ? '1234567' : '0123456789') {
    // The SVG filenames put the rank first. The rules engine puts the suit first.
    const file = join(source, rank + suit + '.svg');
    const face = engravedFace(file, rank + suit);
    atlas.push(`<symbol id="${suit}${rank}" viewBox="0 0 120 160">`, face, '</symbol>');
  }
}
atlas.push('</svg>', '');
writeFileSync(new URL('../public/tiles/faces.svg', import.meta.url), atlas.join('\n'));
