import assert from 'node:assert/strict';
import { SaxesParser } from 'saxes';

// Only the upstream classic engraved format is eligible for unattended imports.
// Paths, colours, transforms and the depth of the carving can change freely.
const attributes = {
  svg: 'xmlns xmlns:xlink viewBox role',
  title: '', defs: '',
  linearGradient: 'id x1 y1 x2 y2',
  stop: 'offset stop-color',
  rect: 'x y width height rx fill stroke stroke-width',
  filter: 'id filterUnits x y width height color-interpolation-filters',
  feGaussianBlur: 'in stdDeviation result',
  feFlood: 'flood-color flood-opacity',
  feComposite: 'in2 operator',
  use: 'xlink:href filter',
  g: 'id data-layer data-part data-master data-pip data-character opacity transform fill fill-rule',
  path: 'd data-part data-stroke transform fill fill-rule opacity stroke stroke-width',
  circle: 'cx cy r fill data-part',
};
const svgNS = 'http://www.w3.org/2000/svg';
const xlinkNS = 'http://www.w3.org/1999/xlink';
const viewBox = '0 0 120 160';
const tags = node => node.children.map(child => child.name).join(' ');

export function extractFace(svg, code) {
  const check = (ok, reason) => assert(ok, `${code}.svg: ${reason}`);
  check(/^(?:[0-9][mps]|[1-7]z)$/.test(code), 'unknown tile');
  const white = code === '5z';
  const parser = new SaxesParser({ fileName: code + '.svg' });
  const document = { children: [] };
  const stack = [document];
  const ids = new Set();
  for (const event of ['doctype', 'processinginstruction', 'cdata']) {
    parser.on(event, () => check(false, `unsupported XML ${event}`));
  }
  parser.on('opentag', ({ name, attributes: attrs }) => {
    check(Object.hasOwn(attributes, name), `unexpected <${name}>`);
    if (name === 'svg') check(stack.length === 1, 'nested SVG');
    if (name === 'use') check(stack.length === 2, 'unexpected nested reference');
    const allowed = attributes[name].split(' ');
    for (const [key, value] of Object.entries(attrs)) {
      check(allowed.includes(key), `unexpected ${name} attribute ${key}`);
      if (['fill', 'stroke', 'stop-color', 'flood-color'].includes(key)) {
        check(/^(none|#[\da-f]{6})$/i.test(value) || (name === 'rect' && value === `url(#ivory-${code})`),
          'unsupported paint or external reference');
      }
    }
    if (attrs.id !== undefined) {
      check(!ids.has(attrs.id), 'duplicate ID');
      ids.add(attrs.id);
    }
    check(attrs['data-part'] !== 'red-dot', 'expected an undotted red five');
    const node = { name, attrs, children: [], text: '' };
    stack.at(-1).children.push(node);
    stack.push(node);
  });
  parser.on('text', text => {
    if (!text.trim()) return;
    check(stack.at(-1).name === 'title', 'unexpected text');
    stack.at(-1).text += text;
  });
  parser.on('closetag', () => { stack.pop().end = parser.position; });
  parser.write(svg).close();

  const [root] = document.children;
  check(root.name === 'svg' && root.attrs.xmlns === svgNS && root.attrs.viewBox === viewBox, 'expected a 120 × 160 SVG');
  check(tags(root) === (white ? 'title defs g g' : 'title defs g defs use g g'), 'unexpected tile structure');
  const [title, ivory, body] = root.children;
  const label = code[1] === 'z' ? ' 東南西北白發中'[code[0]] :
    (code[0] === '0' ? '赤五' : ' 一二三四五六七八九'[code[0]]) + { m: '萬', p: '筒', s: '索' }[code[1]];
  check(title.text === label && !title.children.length, 'incorrect tile title');
  check(tags(ivory) === 'linearGradient' && ivory.children[0].attrs.id === 'ivory-' + code &&
    body.attrs['data-layer'] === 'body' && tags(body) === 'rect rect rect path', 'unexpected ivory body');
  const face = root.children[white ? 3 : 5];
  check(face.attrs['data-layer'] === 'face' && face.attrs.id === 'marks-' + code, 'missing face or mismatched ID');
  if (white) {
    check(!face.children.length, '白 must be blank');
    return '';
  }
  const [defs, use, , relief] = root.children.slice(3);
  const [filter] = defs.children;
  check(tags(defs) === 'filter' && ids.size === 3 && filter.attrs.id === 'ivory-depth-' + code &&
    filter.attrs.width === '120' && filter.attrs.height === '160' &&
    tags(filter) === 'feGaussianBlur feFlood feComposite' && filter.children.every(el => !el.children.length) &&
    root.attrs['xmlns:xlink'] === xlinkNS && use.attrs['xlink:href'] === '#marks-' + code &&
    use.attrs.filter === `url(#ivory-depth-${code})` && !use.children.length, 'unexpected depth filter or reference');
  check(tags(relief) === 'g' && relief.children[0].attrs['data-layer'] === 'engraving', 'missing engraving');
  function checkInk(node) {
    if (node.name === 'g') {
      check(node.children.length, 'empty face or engraving');
      node.children.forEach(checkInk);
    } else {
      check(!node.children.length && ((node.name === 'path' && /^[Mm]/.test(node.attrs.d)) ||
        (node.name === 'circle' && Number(node.attrs.r) > 0)), 'unexpected face geometry');
    }
  }
  checkInk(face);
  checkInk(relief);
  // Keep the original, validated filter, face and engraving, without the body.
  const art = svg.slice(body.end, relief.end);
  return `<svg xmlns="${svgNS}" xmlns:xlink="${xlinkNS}" viewBox="${viewBox}">${art}</svg>`;
}
