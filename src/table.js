import { prepareRivers } from './river-layout.js';
import { tile, tileName } from './tiles.js';
import { bonusTile, bonusCount } from './dora.js';
import { icon } from './icons.js';
import { artIndex, characterName, duelArt } from './duel-art.js';
import './melds.css';

const kanji = '〇一二三四五六七八九';
export const names = ['あなた', '旅人', '白鶴', '夜梟'];
export const lengths = { single: '一局戦', east: '東風戦', south: '半荘戦' };
export const format = (value) => Number(value).toLocaleString('ja-JP');
export const roundName = (state) => state.roundWind + kanji[state.handNumber] + '局';
export const openingTitle = (s) => s.honba ? roundName(s) + '　' + (kanji[s.honba] ?? s.honba) + '本場' : roundName(s);
export const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );
export const portrait = (players, id) =>
  `<img class="portrait" src="${import.meta.env.BASE_URL}art/player-${artIndex(players, id)}.webp" width="44" height="44" alt="">`;
const windBadge = (player) =>
  `<span class="wind ${player.wind === '東' ? 'dealer' : ''}">${player.wind}</span>`;

export function openingHTML(s) {
  const lineup = [...'東南西北'].map((wind) => {
    const p = s.players.find(player => player.wind === wind);
    const name = p.id === 0 ? characterName(s.players, p.id) : p.name;
    return `<div class="opening-seat${p.id === 0 ? ' self' : ''}">
      ${duelArt(s.players, p.id, 'opening-art')}
      ${p.id === 0 ? '<span class="opening-ribbon">あなた</span>' : ''}
      <div class="opening-player"><span>${wind}</span>${escape(name)}<strong>${format(p.score)}</strong></div>
    </div>`;
  }).join('');
  const [round, honba] = openingTitle(s).split('　');
  return `<div class="opening-lineup">${lineup}</div>
    <div class="opening-title"><span>${lengths[s.rules.length]}</span>${round}${honba ? `<span>${honba}</span>` : ''}</div>`;
}

function tilePiece(code, size, sideways = false, solid = true) {
  const face = tile(code, { size, sideways });
  if (!solid) return face;
  return `<span class="meld-piece${sideways ? ' sideways' : ''}${code === '_' ? ' face-down' : ''}">${face}<i class="meld-edge near" aria-hidden="true"></i><i class="meld-edge far" aria-hidden="true"></i><i class="meld-end left" aria-hidden="true"></i><i class="meld-end right" aria-hidden="true"></i></span>`;
}

export function meldHTML(meld, owner, size = 'mini', onTable = false) {
  const { tiles, calledIndex, concealed, added, from } = meld;
  const piece = (code, sideways = false) => tilePiece(code, size, sideways, onTable);
  if (concealed)
    return `<span class="meld" role="group" aria-label="暗槓">${tiles.map((v, i) => piece(i === 0 || i === 3 ? '_' : v)).join('')}</span>`;
  const called = tiles[calledIndex];
  const upright = tiles.filter((_, index) => index !== calledIndex && (!added || index !== tiles.length - 1));
  const relative = (from - owner + 4) % 4;
  const position = relative === 3 ? 0 : relative === 2 ? 1 : upright.length;
  const pieces = upright.map((v) => piece(v));
  const side = piece(called, true);
  pieces.splice(
    position,
    0,
    added ? `<span class="stacked-kan">${side}${piece(tiles.at(-1), true)}</span>` : side,
  );
  const source = ['', '下家', '対面', '上家'][relative];
  const label = added ? '加槓' : ({ chi: 'チー', pon: 'ポン', kan: '大明槓' })[meld.kind] || '副露';
  return `<span class="meld" role="group" aria-label="${source}からの${label}">${pieces.join('')}</span>`;
}

function tableMelds(player) {
  // The first exposed set occupies the caller's outside right. Later calls
  // extend the row towards the concealed tiles.
  return player.melds.slice().reverse().map(meld => meldHTML(meld, player.id, 'mini', true)).join('');
}

function river(player, last) {
  let carryRiichi = false;
  const visible = [];
  for (const [index, d] of player.discards.entries()) {
    if (d.called) {
      carryRiichi ||= d.riichi;
      continue;
    }
    const sideways = d.riichi || carryRiichi;
    carryRiichi = false;
    const active = last?.player === player.id && index === player.discards.length - 1;
    visible.push(
      tile(d.tile, {
        size: 'river',
        sideways,
        classes: [active ? 'latest-tile' : '', d.tsumogiri ? 'tsumogiri' : ''].join(' '),
      }),
    );
  }
  const rows = [];
  for (let i = 0; i < visible.length; i += 6)
    rows.push(`<div class="river-row">${visible.slice(i, i + 6).join('')}</div>`);
  return `<div class="river-anchor seat-${player.id}"><div class="river" data-inspect-seat="${player.id}" aria-label="${escape(player.name)}の捨て牌">${rows.join('')}</div></div>`;
}

function seatBadge(players, p, current, declaration = '') {
  return `<button type="button" class="nameplate seat-${p.id} ${current ? 'current' : ''}" data-river-owner="${p.id}" aria-label="${escape(p.name)}の捨て牌を見る、${format(p.score)}点${p.riichi ? '、立直' : ''}">
    ${declaration ? `<strong class="seat-declaration">${declaration}</strong>` : ''}${portrait(players, p.id)}<div class="seat-text"><div class="seat-name">${windBadge(p)}<span>${escape(p.name)}</span></div>
    </div>${p.riichi && !declaration ? '<span class="riichi-pin" aria-hidden="true">立直</span>' : ''}</button>`;
}

function opponent(players, p, current, declaration, revealed) {
  const backs = Array.from({ length: Math.max(0, Math.min(14, p.concealedCount)) }, () =>
    tile('_', { size: 'back' }),
  ).join('');
  const lowered = Boolean(declaration);
  const laid = lowered
    ? (revealed?.hand ?? Array(p.concealedCount).fill('_')).map(code => tilePiece(code, 'river')).join('')
    : backs;
  const melding = tableMelds(p);
  const meldGap = p.melds.length && p.concealedCount ? .5 : 0;
  const slots = p.melds.reduce((total, m) => total + .2 +
    .91 * ((m.added ? 3 : m.tiles.length) + (m.concealed ? 0 : .34)), p.concealedCount + meldGap);
  const scale = Math.min(1, 13 / Math.max(1, slots));
  return `<div class="rack-anchor seat-${p.id}" style="--rack-scale:${scale.toFixed(4)}"><div class="opponent-hand seat-${p.id}" data-inspect-seat="${p.id}" aria-label="${escape(p.name)}の手牌"><div class="concealed${lowered ? ' laid-hand' : ''}">${laid}</div>${melding}</div></div>${seatBadge(players, p, current, declaration)}`;
}

function drawSeat(s, p, announced, settled) {
  if (s.result?.title !== '流局' || '東南西北'.indexOf(p.wind) >= announced) return {}
  const revealed = s.result.revealed.find(h => h.id === p.id)
  const delta = s.result.deltas[p.id]
  const transfer = settled && delta ? ' ' + (delta > 0 ? '+' : '') + format(delta) : ''
  return { revealed, declaration: (revealed ? 'テンパイ' : 'ノーテン') + transfer }
}

export function feltHTML(s, last, announced = 0, drawSettled = false) {
  prepareRivers(() => [1, 3].map(id => seatBadge(s.players, { ...s.players[id], riichi: true })).join(''));
  const { players } = s;
  const compass = players.map((p) =>
    `<button type="button" class="center-seat seat-${p.id}${s.turn === p.id ? ' current' : ''}" data-river-owner="${p.id}" aria-label="${escape(p.name)}、${p.wind}家、${format(p.score)}点、捨て牌を見る">
      ${windBadge(p)}<strong class="table-score">${format(p.score)}</strong></button>`
  )
    .join('');
  const doraTiles = s.dora.map(code => tile(code, { size: 'indicator' })).join('');
  const closedSlots = '<span class="dora-slot" aria-hidden="true"></span>'.repeat(Math.max(0, 5 - s.dora.length));
  const rivers = players.map((p) => river(p, last));
  return `<div class="inner-frame" aria-hidden="true"></div>
    <div class="dora"><button type="button" class="board-label dora-inspect" data-cmd="dora" aria-haspopup="dialog" aria-label="ドラ表示牌 ${s.dora.map(tileName).join('・')}。ドラを確認">ドラ表示牌${icon('chevron-right')}</button><div class="dora-line">${doraTiles}${closedSlots}</div>
    <div class="table-counters"><span title="本場" aria-label="${s.honba}本場"><i class="stick honba"></i>${s.honba}</span><span title="供託" aria-label="供託 ${s.riichiSticks}本"><i class="stick bet" aria-hidden="true"></i>${s.riichiSticks}</span></div></div>
    ${players
      .slice(1)
      .map((p) => {
        const { declaration, revealed } = drawSeat(s, p, announced, drawSettled);
        return opponent(players, p, s.turn === p.id, declaration, revealed);
      })
      .join('')}
    <div class="ground"><div class="compass" aria-label="持ち点・局・残り枚数"><div class="compass-ring">${compass}<div class="round-display"><b>${roundName(s)}</b><div aria-label="残り ${s.remaining} 枚"><strong>${s.remaining}</strong></div></div></div></div>
    ${rivers.join('')}
    ${players.filter((p) => p.riichi).map((p) => `<div class="bet-anchor seat-${p.id}"><i class="stick bet" aria-hidden="true"></i></div>`).join('')}</div>`;
}

// Keep all legal alternatives reachable on narrow screens. Most decisions take
// a single tap; only a call with more than one tile combination opens a picker.
function callButtons(actions, riichi, picker) {
  if (riichi) return '<button class="call-btn" data-cmd="cancel-riichi">取消</button>';
  const calls = actions.filter(a => !['discard', 'riichi', 'next'].includes(a.type));
  const variants = picker && calls.filter(a => a.type === picker);
  if (variants?.length > 1) {
    const choices = variants.map(a => {
      const label = a.label + ' ' + a.tiles.map(tileName).join('・');
      return `<button class="call-btn variant" data-action="${escape(a.id)}" aria-label="${escape(label)}"><span class="call-tiles">${a.tiles.map(v => tile(v, { size: 'mini' })).join('')}</span></button>`;
    });
    return choices.join('') + '<button class="call-btn" data-call-picker="">戻る</button>';
  }
  const buttons = [];
  for (const type of ['ron', 'tsumo', 'riichi', 'kan', 'pon', 'chi', 'abort', 'pass']) {
    const group = actions.filter(a => a.type === type);
    if (!group.length) continue;
    if (type === 'riichi') {
      buttons.push('<button class="call-btn primary" data-cmd="riichi">リーチ</button>');
      continue;
    }
    const choice = group[0];
    const style = type === 'ron' || type === 'tsumo' ? 'win' : type === 'pass' ? 'pass' : 'primary';
    const target = group.length > 1 ? `data-call-picker="${type}"` : `data-action="${escape(choice.id)}"`;
    buttons.push(`<button class="call-btn ${style}" ${target}>${escape(choice.label)}</button>`);
  }
  return buttons.join('');
}

export function rackHTML(s, { riichi, picker, selected, confirm, showHints, automatic, announced = 0, drawSettled = false }) {
  const self = s.players[0];
  const { declaration, revealed } = drawSeat(s, self, announced, drawSettled);
  const lowered = Boolean(declaration);
  const conceal = s.result?.title === '流局' && !revealed;
  const bonuses = s.dora.map(bonusTile);
  const standard = s.actions.filter((a) => a.type === (riichi ? 'riichi' : 'discard'));
  const active = standard.length > 0;
  const entries = [
    ...s.hand.map((code) => ({ code, drawn: false })),
    ...(s.drawn ? [{ code: s.drawn, drawn: true }] : []),
  ];
  const tiles = entries
    .map(({ code, drawn }, index) => {
      if (lowered) return tilePiece(conceal ? '_' : code, 'hand');
      const action = standard.find((a) => a.tile === code && !!a.drawn === drawn);
      const count = bonusCount(code, bonuses);
      const bonus = count ? `、ドラ${count}` : '';
      if (conceal) return `<span class="hand-tile">${tile('_')}</span>`;
      const hint = showHints && action && s.previews?.[code];
      return `<button ${hint ? `data-preview="${code}" aria-description="打牌後の待ちを表示"` : ''} class="hand-tile ${count ? 'hand-dora' : ''} ${drawn ? 'drawn' : ''} ${selected === index ? 'selected' : ''}" ${action ? `data-hand="${index}" data-action="${escape(action.id)}"` : 'disabled'} aria-label="${drawn ? 'ツモ牌 ' : ''}${tileName(code)}${action ? 'を打牌' : ''}${bonus}">${tile(code)}</button>`;
    })
    .join('');
  let message = '他家の手番';
  if (s.phase === 'result' || s.phase === 'finished') message = '対局結果';
  else if (automatic?.type === 'ron' || automatic?.type === 'tsumo') message = '和了を宣言中';
  else if (riichi) message = '立直の宣言牌を選択';
  else if (s.actions.some(a => a.type === 'tsumo')) message = 'ツモできます';
  else if (s.actions.some(a => a.type === 'ron')) message = 'ロンできます';
  else if (active)
    message = selected != null ? 'もう一度押して打牌' : confirm ? '打つ牌を選択' : '牌を選んで打牌';
  else if (s.actions.length) message = '鳴くか選択';
  const callBar = s.phase === 'playing' ? callButtons(s.actions, riichi, picker)
    : '<button class="call-btn primary" data-cmd="result">結果を見る</button>';
  return `<div class="rack-header">${seatBadge(s.players, self, s.turn === 0, declaration)}
    <div class="turn-message ${active || s.actions.length ? 'active' : ''}"><i></i>${message}</div></div>
    <div class="rack-pieces"><output class="wait-preview" hidden aria-live="polite"></output><div class="hand${lowered ? ' laid-hand' : ''}">${tiles}</div><div class="own-melds">${tableMelds(self)}</div></div>
    <div class="rack-foot"><div class="hand-state">${icon('layers')}${s.furiten ? `<span class="warning">${escape(s.furitenReason || 'フリテン')}</span>` : ''}${showHints ? `<span>${s.shanten === -1 ? '和了形' : s.shanten === 0 ? '聴牌' : s.shanten + ' 向聴'}</span>${s.waits?.length ? '<span class="waits">待ち ' + s.waits.map((v) => tile(v, { size: 'mini' })).join('') + '</span>' : ''}` : '手牌'}</div>
    <div class="call-actions" role="group" aria-label="鳴き・和了の選択">${callBar}</div></div>`;
}

export function scoresHTML(s, log, tab) {
  const tabs = `<div class="score-tabs" aria-label="卓情報"><button data-tab="scores" aria-pressed="${tab === 'scores'}">${icon('users')}対局者</button><button data-tab="log" aria-pressed="${tab === 'log'}">${icon('history')}対局ログ</button></div>`;
  if (tab === 'log')
    return (
      tabs +
      `<div class="log-list">${
        log
          .slice(-40)
          .reverse()
          .map(
            (e) =>
              `<div class="log-row"><small>${escape(e.round)}</small><span>${escape(e.text)}</span></div>`,
          )
          .join('') || '配牌中…'
      }</div>`
    );
  return (
    tabs +
    `<div class="roster">${s.players
      .map(
        (p) => `<div class="player ${p.id === 0 ? 'self' : ''}">
    ${portrait(s.players, p.id)}<div class="player-info"><div>${windBadge(p)}<b>${escape(p.name)}</b></div><small>${p.id === 0 ? 'PLAYER' : 'CPU'}${p.riichi ? ' · 立直' : ''}</small></div>
    <strong>${format(p.score)}</strong></div>`,
      )
      .join('')}</div>`
  );
}

export function switchRow(key, text, value, description = '') {
  return `<button class="switch-row" data-pref="${key}" role="switch" aria-checked="${!!value}"><span>${text}${description ? `<small>${description}</small>` : ''}</span><i class="toggle"></i></button>`;
}
