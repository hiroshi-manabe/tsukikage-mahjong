import './tiles.css';

const numbers = '〇一二三四五六七八九';
const suits = { m: '萬', p: '筒', s: '索' };
const honors = ['東', '南', '西', '北', '白', '發', '中'];
const sizes = new Set(['hand', 'river', 'indicator', 'mini', 'back']);
const validCode = /^(?:[mps][0-9]|z[1-7])$/;
const faces = `${import.meta.env.BASE_URL}tiles/faces.svg?edition=2`;

/** Get a Japanese label for a Majiang tile, including a red five or a concealed tile. */
export function tileName(code) {
  const value = String(code ?? '').slice(0, 2);
  if (!validCode.test(value)) return '伏せ牌';
  const [suit, rank] = value;
  if (suit === 'z') return honors[Number(rank) - 1];
  return `${rank === '0' ? '赤五' : numbers[Number(rank)]}${suits[suit]}`;
}

/** Return an inert tile. Place the tile inside a button when it is actionable. */
export function tile(code, { size = 'hand', sideways = false, classes = '' } = {}) {
  if (size === 'back') {
    // A standing tile has a narrow ivory crown and a bamboo back facing the
    // centre of the table. Its player's face is never sent to this renderer.
    return '<span class="mj-tile mj-tile--back" role="img" aria-label="伏せ牌"><i class="tile-crown"></i><i class="tile-bamboo"></i><i class="tile-front"></i><i class="tile-end left"></i><i class="tile-end right"></i></span>';
  }
  const value = String(code ?? '').slice(0, 2);
  const back = !validCode.test(value);
  const classNames = ['mj-tile', `mj-tile--${sizes.has(size) ? size : 'hand'}`];
  if (sideways) classNames.push('mj-tile--sideways');
  if (back) classNames.push('mj-tile--hidden');
  for (const name of String(classes).split(/\s+/)) {
    if (/^[a-zA-Z0-9_-]+$/.test(name)) classNames.push(name);
  }
  // Fewer engraved lines keep the closely spaced pips and stalks distinct in rivers.
  const compact = ['river', 'indicator', 'mini'].includes(size) && /^(?:p[0-9]|s[02-9])$/.test(value);
  const symbol = compact ? `${value}-small` : value;
  const face = (back || value === 'z5') ? '' : `<svg class="mj-tile__ink" viewBox="0 0 72 96" aria-hidden="true" focusable="false"><use href="${faces}#${symbol}"></use></svg>`;
  return `<span class="${classNames.join(' ')}" role="img" aria-label="${tileName(value)}"${back ? '' : ` data-face="${value}"`}><span class="mj-tile__face">${face}</span></span>`;
}
