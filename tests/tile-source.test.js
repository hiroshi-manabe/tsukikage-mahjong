import assert from 'node:assert/strict';
import test from 'node:test';
import { extractFace } from '../scripts/tile-source.mjs';

// Small examples of the upstream format let npm test run without a tile checkout.
function tile(code, title, art) {
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 120 160">
    <title>${title}</title>
    <defs><linearGradient id="ivory-${code}"/></defs>
    <g data-layer="body"><rect/><rect/><rect/><path/></g>
    ${art}
  </svg>`;
}

const white = tile('5z', '白', '<g data-layer="face" id="marks-5z"/>');
const red = tile('0p', '赤五筒', `
  <defs><filter id="ivory-depth-0p" width="120" height="160">
    <feGaussianBlur stdDeviation="2.2"/><feFlood/><feComposite/>
  </filter></defs>
  <use xlink:href="#marks-0p" filter="url(#ivory-depth-0p)"/>
  <g data-layer="face" id="marks-0p"><g fill="#B3262E"><circle r="10.35"/></g></g>
  <g opacity="0.69"><g data-layer="engraving"><path d="M10 10H20V20Z"/></g></g>`);

test('import keeps artwork and engraving, excluding the ivory body', () => {
  const changed = red.replace('2.2', '2.75').replace('10.35', '12.5');
  const face = extractFace(changed, '0p');
  assert.match(face, /stdDeviation="2.75"/);
  assert.match(face, /circle r="12.5"/);
  assert.match(face, /data-layer="engraving"/);
  assert.doesNotMatch(face, /linearGradient|<rect|data-layer="body"/);
});

test('Japanese white dragon stays blank and red fives stay undotted', () => {
  assert.equal(extractFace(white, '5z'), '');
  assert.throws(() => extractFace(white.replace('marks-5z"/>', 'marks-5z"><rect/></g>'), '5z'), /blank/);
  assert.throws(() => extractFace(red.replace('<circle', '<circle data-part="red-dot"'), '0p'), /undotted/);
});

test('changed size, wrong identity, missing engraving and malformed XML require review', () => {
  for (const [before, after] of [
    ['120 160', '120 162'], ['赤五筒', '五筒'], ['id="marks-0p"', 'id="marks-5p"'],
    ['ivory-depth-0p', 'other-filter'], ['feComposite', 'feFlood'], ['engraving', 'flat'],
    ['<path d="M10 10H20V20Z"/>', ''], ['</title>', '</g>'],
  ]) assert.throws(() => extractFace(red.replace(before, after), '0p'), /0p\.svg/);
});

test('only internal references in the supported engraved format are allowed', () => {
  for (const invalid of [
    red.replace('#marks-0p', 'https://example.org/other.svg#marks-0p'),
    red.replace('#B3262E', 'url(external.svg#ink)'), red.replace('<g fill', '<g style="display:none" fill'),
    red.replace('<circle', '<image href="elsewhere.png"/><circle'),
    red.replace('<title>', '<script/><title>'), `<!DOCTYPE svg>${red}`,
  ]) assert.throws(() => extractFace(invalid, '0p'), /0p\.svg/);
});
