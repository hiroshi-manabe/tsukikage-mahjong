import { icon } from './icons.js';
import { escape, scoresHTML, switchRow } from './table.js';
import { tile } from './tiles.js';

export const menuTitles = { 'table-menu': '卓上メニュー', rivers: '捨て牌', journal: '対局記録' };
function tool(cmd, glyph, label, cls = '') {
  return `<button class="rail-tool ${cls}" data-cmd="${cmd}" aria-label="${label}" title="${label}">${icon(glyph)}<span>${label}</span></button>`;
}
export function railHTML() {
  return `<div class="rail-name"><img src="${import.meta.env.BASE_URL}moon.svg" alt=""><h1>月影麻雀</h1></div>
    <div class="table-type"></div><div class="rail-prefs">${['自動和了', '鳴きなし'].map((name, i) => `<button role="switch" data-pref="${['autoWin', 'noCalls'][i]}" aria-checked="false"><i></i>${name}</button>`).join('')}</div>
    <div class="rail-tools">${tool('rivers', 'layers', '捨て牌')}${tool('rules', 'scroll-text', '卓のルール', 'wide-tool')}${tool('yaku', 'book-open', '役一覧', 'wide-tool')}${tool('expand', 'maximize', '卓を拡大', 'symbol-tool')}${tool('table-menu', 'sliders-horizontal', '卓上メニュー', 'symbol-tool')}</div>`;
}
export function updateRail(prefs) {
  for (const control of document.querySelectorAll('.rail-prefs button')) {
    control.setAttribute('aria-checked', String(prefs[control.dataset.pref]));
  }
}
export function menuHTML(name, state, prefs, log, tab, seat) {
  if (name === 'journal') return scoresHTML(state, log, tab);
  if (name === 'rivers') {
    const player = state.players[seat];
    const tabs = state.players
      .map(
        (p) =>
          `<button data-seat="${p.id}" aria-pressed="${p.id === seat}">${escape(p.wind)} · ${escape(p.name)}</button>`,
      )
      .join('');
    const discards = player.discards
      .map(
        (d, i) =>
          `<span class="record-tile${d.called ? ' was-called' : ''}" title="${i + 1} 打目${d.riichi ? ' · 立直' : ''}${d.called ? ' · 鳴かれた牌' : ''}">${tile(d.tile, { size: 'river', sideways: d.riichi })}${d.called ? '<small>鳴</small>' : ''}</span>`,
      )
      .join('');
    return `<div class="river-view"><div class="river-tabs">${tabs}</div><div class="river-view-head"><h3>${escape(player.name)}の捨て牌</h3><span>${player.discards.length} 打</span></div><div class="record-river">${discards || '<p>まだ捨て牌はありません。</p>'}</div></div>`;
  }
  return `<div class="salon-menu"><div class="menu-grid">${tool('rivers', 'layers', '捨て牌')}${tool('journal', 'history', '対局記録')}${tool('rules', 'scroll-text', '卓のルール')}${tool('yaku', 'book-open', '役一覧')}${tool('help', 'circle-help', '遊び方')}${tool('settings', 'settings', '環境設定')}</div>
  <div class="speed-label"><span>${icon('fast-forward')}対局速度</span><div class="segments">${['ゆっくり', '標準', '速い'].map((v, i) => `<button data-speed="${i}" aria-pressed="${prefs.speed === i}">${v}</button>`).join('')}</div></div>
  ${switchRow('muted', '消音', prefs.muted)}
  <button class="table-exit" data-cmd="title">${icon('door-open')}保存してタイトルへ</button></div>`;
}
