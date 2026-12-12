// Run manually with the faces/ directory of a mahjong-tiles checkout.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const source = process.argv[2];
assert(source, 'Usage: node scripts/import-tiles.mjs /path/to/mahjong-tiles/faces');
const atlas = [
  '<svg xmlns="http://www.w3.org/2000/svg">',
  '<!-- hiroshi-manabe/mahjong-tiles, see third_party/tiles.md. -->',
];

for (const suit of 'mpsz') {
  for (const rank of suit === 'z' ? '1234567' : '0123456789') {
    // The SVG filenames put the rank first. The rules engine puts the suit first.
    const file = join(source, rank + suit + '.svg');
    const svg = readFileSync(file, 'utf8');
    assert.match(svg, /viewBox="0 0 120 160"/, file);
    const face = svg.match(/<g data-layer="face"[\s\S]*<\/g>/)?.[0].replace(/[ \t]+$/gm, '');
    assert(face?.includes(`id="marks-${rank}${suit}"`), file);
    assert.equal(/<(path|circle)\b/.test(face), suit + rank !== 'z5', file);
    atlas.push(`<symbol id="${suit}${rank}" viewBox="0 0 120 160">`, face, '</symbol>');
  }
}
atlas.push('</svg>', '');
writeFileSync(new URL('../public/tiles/faces.svg', import.meta.url), atlas.join('\n'));
