import './table-effects.css';
import { duelArt } from './duel-art.js';
import { escape } from './table.js';

const calls = { chi: 'チー', pon: 'ポン', kan: 'カン', riichi: 'リーチ' };
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let endTimer;

export function clearEffects() {
  clearTimeout(endTimer);
  document.getElementById('table-fx').replaceChildren();
}

function animateDraw(player) {
  if (reducedMotion()) return;
  const selector = player === 0
    ? '.hand .drawn .mj-tile'
    : `.rack-anchor.seat-${player} .concealed .mj-tile:last-child`;
  document.querySelector(selector)?.animate(
    [{ translate: '9px -7px', opacity: 0.25 }, { translate: '0 0', opacity: 1 }],
    { duration: 150, easing: 'ease-out' },
  );
}

// The rack is replaced on each announcement. Only the transition from standing
// to laid tiles belongs to our seat. Skip and restore already show the final pose.
export function layDownHand(standing, laid) {
  if (!laid || reducedMotion() || document.hidden) return;
  const down = laid.firstElementChild?.classList.contains('face-down');
  const fronts = standing.querySelectorAll('.mj-tile__face');
  if (down) {
    // For noten the old faces form the underside of the turning hand.
    fronts.forEach((front, i) => {
      front.setAttribute('aria-hidden', 'true');
      laid.children[i].append(front);
    });
  }
  // The upright hand shows 15° of edge. Compensate for its foreshortening.
  const turn = laid.animate([
    { '--hand-pitch': down ? '195deg' : '15deg', transform: 'scaleY(1.035)' },
    { '--hand-pitch': '38deg', transform: 'scaleY(1)' },
  ], { duration: down ? 340 : 260, easing: 'cubic-bezier(.32,.05,.38,1)' });
  if (down) turn.onfinish = turn.oncancel = () => fronts.forEach(front => front.remove());
}

// Read the rack before the draw disappears. Only the public discard flag is
// needed: a hand discard always starts at the same part of the concealed rack.
export function discardOrigin({ event, players }) {
  if (!['discard', 'riichi'].includes(event.type) || reducedMotion() || document.hidden) return null;
  const id = event.player;
  const drawn = players[id].discards.at(-1)?.tsumogiri;
  const rack = document.querySelector(id === 0 ? '.rack .hand' : `.rack-anchor.seat-${id} .concealed`);
  const piece = drawn && rack?.querySelector(id === 0 ? '.drawn .mj-tile' : '.mj-tile:last-child .tile-crown');
  const rect = (piece || rack)?.getBoundingClientRect();
  return rect?.width ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null;
}

function animateDiscard(id, origin, dwell) {
  if (!origin || reducedMotion() || document.hidden) return;
  const anchor = document.querySelector(`.river-anchor.seat-${id}`);
  const target = anchor?.querySelector('.latest-tile');
  if (!target) return;
  const rect = target.getBoundingClientRect();
  const delta = new DOMPoint(origin.x - rect.left - rect.width / 2, origin.y - rect.top - rect.height / 2, 0, 0);
  // The river turns with the seat and the ground may compress vertically.
  // Transform a direction (w = 0) so a table translation cannot offset it.
  const matrixOf = el => {
    const css = getComputedStyle(el).transform;
    return new DOMMatrix(css === 'none' ? undefined : css);
  };
  const projection = matrixOf(anchor.closest('.ground'))
    .multiply(matrixOf(anchor))
    .multiply(matrixOf(target.closest('.river')));
  const { x, y } = projection.inverse().transformPoint(delta);
  target.animate([
    { translate: `${x}px ${y}px`, opacity: .65 },
    { translate: '0px 0px', opacity: 1 },
  ], { duration: Math.min(165, dwell), easing: 'cubic-bezier(.20,.65,.25,1)' });
}

export function playTableEvent(state, origin, dwell = 165) {
  const { type, player } = state.event;
  if (type === 'deal' || state.phase !== 'playing') clearEffects();
  if (type === 'draw') animateDraw(player);
  if (type === 'discard' || type === 'riichi') animateDiscard(player, origin, dwell);
  if (!calls[type] || document.hidden) return;
  clearEffects();
  const fx = document.getElementById('table-fx');
  const actor = state.players[player];
  const kana = calls[type];
  const riichi = type === 'riichi';
  const duration = riichi ? 1350 : 690;
  fx.innerHTML = `<div class="call-scene ${riichi ? 'riichi-sweep' : 'call-seal'} actor-${player}" data-seat="${player}" style="--call-duration:${duration}ms">
    <div class="call-band">
      ${riichi ? duelArt(state.players, player, 'riichi-art', 'riichi') : duelArt(state.players, player, 'call-art')}
      <strong class="call-stroke">${riichi ? '立直' : kana}</strong>
      <small class="call-label">${escape(actor.wind)}家　${escape(actor.name)}${riichi ? '<b>1,000 点</b>' : ''}</small>
    </div>
  </div>`;
  document.getElementById('announce').textContent = `${actor.name}、${kana}`;
  endTimer = setTimeout(clearEffects, duration);
}

export function installInspection(table) {
  let marked = [];
  function highlight(element) {
    const face =
      element instanceof Element &&
      (element.closest('[data-face]') || element.closest('.hand-tile')?.querySelector('[data-face]'));
    for (const el of marked) el.classList.remove('tile-match');
    marked = [];
    if (!face) return;
    const code = face.dataset.face;
    const selector = /^[mps][05]$/.test(code)
      ? `[data-face="${code[0]}5"],[data-face="${code[0]}0"]`
      : `[data-face="${code}"]`;
    marked = [...table.querySelectorAll(selector)];
    for (const el of marked) el.classList.add('tile-match');
  }
  for (const [event, leave] of [
    ['pointerover', false],
    ['pointerout', true],
    ['focusin', false],
    ['focusout', true],
  ]) {
    table.addEventListener(event, (e) => {
      if (e.pointerType === 'touch') return;
      highlight(leave ? e.relatedTarget : e.target);
    });
  }
}
