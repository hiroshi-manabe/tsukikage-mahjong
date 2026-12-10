import './table-effects.css';
import { duelArt } from './duel-art.js';
import { escape } from './table.js';

const calls = { chi: ['吃', 'チー'], pon: ['碰', 'ポン'], kan: ['槓', 'カン'], riichi: ['立直', 'リーチ'] };
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
let endTimer;

export function clearEffects() {
  clearTimeout(endTimer);
  document.getElementById('table-fx').replaceChildren();
}

function placeTile(state) {
  if (reduce.matches) return;
  const { type, player } = state.event;
  const dropped = type === 'discard' || type === 'riichi';
  const selector = dropped
    ? `.river-anchor.seat-${player} .latest-tile`
    : player === 0
      ? '.hand .drawn .mj-tile'
      : `.rack-anchor.seat-${player} .concealed .mj-tile:last-child`;
  const target = document.querySelector(selector);
  if (!target) return;
  // Individual translate leaves the seat's camera and tile orientation intact.
  target.animate(
    dropped
      ? [
          { translate: '6px 25px', opacity: 0.6 },
          { translate: '0 -2px', offset: 0.76 },
          { translate: '0 0', opacity: 1 },
        ]
      : [
          { translate: '9px -7px', opacity: 0.25 },
          { translate: '0 0', opacity: 1 },
        ],
    { duration: dropped ? 170 : 150, easing: 'ease-out' },
  );
}

export function playTableEvent(state) {
  const { type, player } = state.event;
  if (type === 'deal' || state.phase !== 'playing') clearEffects();
  if (['draw', 'discard', 'riichi'].includes(type)) placeTile(state);
  if (!calls[type] || document.hidden) return;
  clearEffects();
  const fx = document.getElementById('table-fx');
  const actor = state.players[player];
  const [brush, kana] = calls[type];
  if (type === 'riichi') {
    fx.innerHTML = `<div class="riichi-sweep actor-${player}"><div class="riichi-print">
      ${duelArt(player, 'riichi-art')}<div class="riichi-sumi"></div>
      <div class="riichi-writing"><small>${escape(actor.wind)}家　${escape(actor.name)}</small><strong>立直</strong><span>リーチ</span></div>
      <i class="riichi-stick"></i></div></div>`;
  } else {
    fx.innerHTML = `<div class="call-seal actor-${player}" data-seat="${player}"><small>${escape(actor.name)}</small><b>${brush}</b><span>${kana}</span></div>`;
  }
  document.getElementById('announce').textContent = `${actor.name}、${kana}`;
  endTimer = setTimeout(clearEffects, type === 'riichi' ? 1370 : 820);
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
