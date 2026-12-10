import { icon } from './icons.js';
import { escape, meldHTML, scoresHTML, switchRow } from './table.js';
import { tile, tileName } from './tiles.js';
import { bonusTile } from './dora.js';

export const menuTitles = { 'table-menu': '卓上メニュー', rivers: '捨て牌', dora: 'ドラと表示牌', journal: '対局記録' };
function tool(cmd, glyph, label, cls = '') {
  return `<button class="rail-tool ${cls}" data-cmd="${cmd}" aria-label="${label}" title="${label}">${icon(glyph)}<span>${label}</span></button>`;
}
export function railHTML() {
  return `<div class="rail-name"><img src="${import.meta.env.BASE_URL}moon.svg" alt=""><h1>月影麻雀</h1></div>
    <div class="table-type"></div><div class="rail-prefs" role="group" aria-label="対局アシスト">
      <button role="switch" data-pref="noCalls" aria-checked="false"><i></i><span>鳴有</span></button>
      <button role="switch" data-pref="autoWin" aria-checked="false" aria-label="自動和了" title="ロン・ツモを自動で宣言"><span>自動和了</span><small aria-hidden="true">切</small></button></div>
    <div class="rail-tools">${tool('rivers', 'layers', '捨て牌')}${tool('rules', 'scroll-text', '卓のルール', 'wide-tool')}${tool('yaku', 'book-open', '役一覧', 'wide-tool')}${tool('expand', 'maximize', '卓を拡大', 'symbol-tool')}${tool('table-menu', 'sliders-horizontal', '卓上メニュー', 'symbol-tool')}</div>`;
}
export function updateRail(prefs) {
  const calls = document.querySelector('.rail-prefs [data-pref="noCalls"]');
  const label = prefs.noCalls ? '鳴無' : prefs.valueCallsOnly ? '役鳴' : '鳴有';
  const description = prefs.noCalls ? 'チー・ポン・大明槓を見送ります'
    : prefs.valueCallsOnly ? '役牌のポン・大明槓を確認します' : 'チー・ポン・大明槓を確認します';
  calls.querySelector('span').textContent = label;
  calls.setAttribute('aria-label', '鳴きなし（鳴有・役鳴・鳴無）');
  calls.setAttribute('aria-checked', String(prefs.noCalls));
  calls.setAttribute('aria-description', `現在は${label}。${description}。`);
  calls.title = label + ' · ' + description;
  const win = document.querySelector('.rail-prefs [data-pref="autoWin"]');
  win.querySelector('small').textContent = prefs.autoWin ? '入' : '切';
  win.setAttribute('aria-checked', String(prefs.autoWin));
}
export function menuHTML(name, state, prefs, log, tab, seat, announced = 0) {
  if (name === 'journal') return scoresHTML(state, log, tab);
  if (name === 'dora') {
    const rows = state.dora.map((indicator, index) => {
      const bonus = bonusTile(indicator);
      return `<tr><th scope="row">${index ? '槓ドラ ' + index : '表ドラ'}</th><td>${tile(indicator)}<span>${tileName(indicator)}</span></td><td aria-hidden="true">→</td><td>${tile(bonus)}<strong>${tileName(bonus)}</strong></td></tr>`;
    }).join('');
    return `<table class="dora-guide"><thead><tr><td></td><th scope="col">表示牌</th><td></td><th scope="col">ドラ</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="dora-note">手牌の金色の印は赤ドラを含むドラです。表示牌の次の牌は1枚につき1翻。同じ表示牌が2枚なら、そのドラは1枚で2翻になります。和了には別に役が必要です。</p>`;
  }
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
    const melds = player.melds.map(m => meldHTML(m, seat, 'hand')).join('');
    const declared = state.result?.title === '流局' && '東南西北'.indexOf(player.wind) < announced;
    const hand = declared && state.result.revealed.find(h => h.id === seat);
    return `<div class="river-view"><div class="river-tabs">${tabs}</div>
      ${declared ? `<h3>${hand ? 'テンパイ' : 'ノーテン'}</h3>${hand ? `<div class="record-hand">${hand.hand.map(code => tile(code)).join('')}</div>` : ''}` : ''}
      ${melds ? `<h3>鳴き・槓</h3><div class="record-melds">${melds}</div>` : ''}
      <div class="river-view-head"><h3>${escape(player.name)}の捨て牌</h3><span>${player.discards.length} 打</span></div>
      <div class="record-river">${discards || '<p>まだ捨て牌はありません。</p>'}</div></div>`;
  }
  return `<div class="salon-menu"><div class="menu-grid">${tool('rivers', 'layers', '捨て牌')}${tool('journal', 'history', '対局記録')}${tool('rules', 'scroll-text', '卓のルール')}${tool('yaku', 'book-open', '役一覧')}${tool('help', 'circle-help', '遊び方')}${tool('settings', 'settings', '環境設定')}</div>
  <div class="speed-label"><span>${icon('fast-forward')}対局速度</span><div class="segments">${['ゆっくり', '標準', '速い'].map((v, i) => `<button data-speed="${i}" aria-pressed="${prefs.speed === i}">${v}</button>`).join('')}</div></div>
  ${switchRow('valueCallsOnly', '鳴有を役牌だけにする', prefs.valueCallsOnly, '役鳴では、白・發・中と場風・自風のポン、大明槓を確認します。鳴無の間はすべて見送ります。')}
  ${switchRow('muted', '消音', prefs.muted)}
  <button class="table-exit" data-cmd="title">${icon('door-open')}保存してタイトルへ</button></div>`;
}
