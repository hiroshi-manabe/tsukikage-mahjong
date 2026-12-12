import './win-show.css';
import { duelArt } from './duel-art.js';
import { icon } from './icons.js';
import { sound } from './sound.js';
import { escape, format, meldHTML, portrait, roundName } from './table.js';
import { tile } from './tiles.js';

const inkDigits = '〇一二三四五六七八九';
const signed = (n) => (n > 0 ? '+' : '') + format(n);

function limitName(r, rules) {
  if (r.yakuman) return r.yakuman === 1 ? '役満' : (inkDigits[r.yakuman] || r.yakuman) + '倍役満';
  if (r.han >= 13) return '数え役満';
  if (r.han >= 11) return '三倍満';
  if (r.han >= 8) return '倍満';
  if (r.han >= 6) return '跳満';
  if (r.han >= 5 || r.fu * 2 ** (r.han + 2) >= (rules.kiriage ? 1920 : 2000)) return '満貫';
  return '';
}

export function yakuCues(yaku) {
  const paired = new Set();
  return yaku.flatMap((item, index) => {
    if (paired.has(index)) return [];
    const wind = /^(場風|自風) ([東南西北])$/.exec(item.name);
    if (wind) {
      const counterpart = (wind[1] === '場風' ? '自風' : '場風') + ' ' + wind[2];
      const other = yaku.findIndex(candidate => candidate.name === counterpart);
      if (other > index) {
        paired.add(other);
        return [{ name: 'ダブ' + wind[2], han: item.han + yaku[other].han,
          label: item.name + '・' + counterpart, rows: [index, other] }];
      }
    }
    return [{ ...item, label: item.name, rows: [index] }];
  });
}

function yakuValue(yaku) {
  if (yaku.yakuman) return (yaku.yakuman > 1 ? (inkDigits[yaku.yakuman] || yaku.yakuman) + '倍' : '') + '役満';
  return yaku.han + ' 翻';
}

function handRow(tiles, melds, id, win = false) {
  // Reserve space for turned tiles and gaps, but count a stacked kan only once.
  const slots = melds.reduce((sum, m) =>
    sum + m.tiles.length - Number(!!m.added) + (m.concealed ? .15 : .49), tiles.length);
  const faces = tiles.map((v, i) => tile(v, {
    size: win ? 'hand' : 'mini', classes: win && i === tiles.length - 1 ? 'winning-tile' : '',
  }));
  return `<div class="win-hand" style="--slots:${slots}">${faces.join('')}${melds.map((m) => meldHTML(m, id, win ? 'hand' : 'mini')).join('')}</div>`;
}

function indicators(label, tiles) {
  if (!tiles?.length) return '';
  return `<span class="score-indicators"><span>${label}</span>${tiles.map((v) => tile(v, { size: 'mini' })).join('')}</span>`;
}

function payments(s) {
  const r = s.result;
  const extras = [];
  if (r.kind !== 'draw') {
    const deposits = r.deltas.reduce((sum, d) => sum + d, 0);
    const honba = r.deltas[r.winner] - r.points - deposits;
    if (r.kind === 'ron') extras.push('放銃 ' + escape(s.players[r.loser].name));
    if (honba > 0) extras.push('本場 ' + format(honba) + '点');
    if (deposits > 0) extras.push('供託 ' + format(deposits) + '点');
  }
  return `<section class="score-pay" aria-label="点棒移動"><div class="deltas">${s.players.map((p) => {
    const d = r.deltas[p.id];
    return `<div class="delta${r.kind !== 'draw' && r.winner === p.id ? ' winner' : ''}" data-seat="${p.id}">
      ${portrait(s.players, p.id)}<span><span class="score-unit">${escape(p.wind)}家 </span>${escape(p.name)}</span>
      <small>${format(p.score + d)}<span class="score-unit"> 点</span></small>
      <strong class="${d > 0 ? 'gain' : d < 0 ? 'loss' : 'even'}">${signed(d)}</strong></div>`;
  }).join('')}</div>${extras.length ? '<div class="score-pay-title">' + extras.join('　') + '</div>' : ''}</section>`;
}

function winScene(s, rules) {
  const r = s.result;
  const winner = s.players[r.winner];
  const limit = limitName(r, rules) || '和了';
  const stamp = r.kind === 'ron' ? 'ロン' : 'ツモ';
  const points = format(r.points);
  const breakdown = r.yakuman ? limit : `${r.fu ? r.fu + ' 符　' : ''}${r.han} 翻`;
  return `<div class="score-hero">
      ${duelArt(s.players, r.winner, 'score-art')}
      <div class="score-performance" aria-live="polite" aria-atomic="true">
        <span class="score-ordinal"></span><strong class="score-brush" data-ink></strong><span class="score-value" data-ink-value></span>
      </div>
      <div class="score-player">${escape(winner.wind)}家　${escape(winner.name)}</div>
      <div class="score-reading-track" aria-hidden="true">${r.yaku.map(() => '<i></i>').join('')}</div>
    </div>
    <div class="score-scroll">
      <div class="score-verdict total">${portrait(s.players, r.winner)}
        <div class="score-nameplate">${roundName(s)} ${escape(winner.wind)}家${s.honba ? ` <span>${s.honba}本場</span>` : ''}<br>${escape(winner.name)}　${stamp}</div>
        <div class="score-award" style="--figures:${limit.length + points.length * .7}">${limit} <strong>${points}</strong> <span>点</span></div>
      </div>
      ${handRow(r.hand, r.melds, r.winner, true)}
      <div class="score-review">
        <section class="score-yaku" aria-label="成立役">
          <dl class="yaku-lines">${r.yaku.map((y) => `<div><dt>${escape(y.name)}</dt><dd>${yakuValue(y)}</dd></div>`).join('')}</dl>
          <div class="score-total"><span>合計</span><span>${breakdown}</span></div>
        </section>${payments(s)}
      </div>
    </div>`;
}

function drawSeats(s) {
  return [...'東南西北'].map(wind => s.players.find(p => p.wind === wind));
}

function drawSummary(s) {
  return s.result.revealed.length ? '聴牌 ' + s.result.revealed.length + ' 家' : '全員ノーテン';
}

function declarationRow(s, p, announced, active = false) {
  const open = announced && s.result.revealed.find(hand => hand.id === p.id);
  const melds = p.melds || [];
  const rack = open ? handRow(open.hand, open.melds, p.id)
    : handRow(Array(13 - melds.length * 3).fill('_'), melds, p.id);
  const state = announced ? (open ? 'テンパイ' : 'ノーテン') : '';
  return `<section class="draw-player"${active ? ' data-active' : ''}><div class="draw-player-head"><h4><span>${p.wind}家</span>${escape(p.name)}</h4><strong class="${open ? 'ready' : ''}">${state}</strong></div>${rack}</section>`;
}

function drawScene(s) {
  const r = s.result;
  const exhaustive = r.title === '流局';
  const detail = exhaustive ? '聴牌宣言' : r.title === '流し満貫' ? '流し満貫成立' : '途中流局';
  const hands = exhaustive
    ? `<div class="score-declarations">${drawSeats(s).map(p => declarationRow(s, p, false)).join('')}</div>`
    : `<div class="score-reveals">${r.revealed.map(p =>
        `<section><h4>${escape(s.players[p.id].wind)}家　${escape(s.players[p.id].name)}</h4>${handRow(p.hand, p.melds, p.id)}</section>`
      ).join('')}</div>`;
  return `<img class="score-art" src="${import.meta.env.BASE_URL}art/moon-lake.webp" alt="">
    <div class="score-scroll"><div class="score-draw-hero">
    <span class="score-round">${roundName(s)}　${s.honba} 本場</span>
    <div class="score-draw-title"><h3 class="score-brush" data-long="${r.title.length > 3}">${escape(r.title)}</h3><p aria-live="polite" aria-atomic="true">${detail}</p></div>
    </div><div class="score-details">${hands}${payments(s)}</div></div>`;
}

function nextButton(s) {
  const next = s.actions.find((a) => a.type === 'next');
  return next ? `<button type="button" class="score-primary" data-action="${escape(next.id)}">次へ${icon('chevron-right')}</button>` : '';
}

export function resultHTML(s, rules) {
  if (!s.result) return '';
  const win = s.result.kind !== 'draw';
  const replay = win ? '役をもう一度' : s.result.title === '流局' ? '宣言をもう一度' : '';
  return `<article class="score-scene ${win ? 'score-win' : 'score-draw'}" data-show="settled">${win ? winScene(s, rules) : drawScene(s)}
    <div class="score-controls">
      ${replay ? `<button type="button" data-score="replay" aria-label="${replay}">もう一度</button><button type="button" data-score="skip">結果へ${icon('chevron-right')}</button>` : ''}
      ${win ? `<div class="score-dora">${indicators('ドラ表示', s.dora)}${indicators('裏ドラ表示', s.result.uraDora)}</div>` : ''}
      ${nextButton(s)}
    </div></article>`;
}

export function finalHTML(s) {
  const champion = s.standings.find((p) => p.rank === 1);
  const self = s.standings.find((p) => p.id === 0);
  return `<article class="score-scene score-final">${duelArt(s.players, champion.id, 'score-art')}
    <div class="score-scroll"><div class="score-final-hero">
    <div class="score-player">首位　${escape(s.players[champion.id].name)}</div>
    <div class="score-final-title"><span>あなたの順位</span><h3 class="score-brush">${inkDigits[self.rank]}位</h3></div>
    </div><div class="score-details standings"><div class="score-standing-label"><h4>最終順位</h4><span>持ち点 ／ 成績</span></div>
      ${s.standings.map((p) => `<div class="standing ${p.id === 0 ? 'self' : ''}"><b>${p.rank}<small>位</small></b>${portrait(s.players, p.id)}<span>${escape(s.players[p.id].name)}</span><span class="standing-score">${format(p.score)}<small> 点</small></span><strong>${p.points > 0 ? '+' : ''}${p.points.toFixed(1)}</strong></div>`).join('')}
    </div></div><div class="score-controls"><button data-cmd="title">${icon('door-open')}タイトルへ</button><button data-cmd="choose" class="score-primary">次の対局を選ぶ${icon('chevron-right')}</button></div></article>`;
}

// The active result owns its narration, timers and event handlers. A second ron or a restored
// result can replace the first in the same native dialog without a close event.
let mounted;

export function stopScoreShow() {
  if (!mounted) return;
  mounted.abort();
  mounted = null;
}

function dwell(ms, signal) {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    function finish() {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    }
    const timer = setTimeout(finish, ms);
    signal.addEventListener('abort', finish, { once: true });
  });
}

export function mountScoreShow(dialog, name, s, { autoplay = true, onSeats } = {}) {
  stopScoreShow();
  delete dialog.dataset.scoreView;
  delete dialog.dataset.boardDraw;
  delete dialog.dataset.drawDetails;
  if (name !== 'result' && name !== 'final') return;
  dialog.dataset.scoreView = name === 'final' ? 'final' : s.result.kind === 'draw' ? 'draw' : 'win';
  const exhaustive = name === 'result' && s.result.kind === 'draw' && s.result.title === '流局';
  if (dialog.dataset.scoreView !== 'win' && !exhaustive) return;

  const scene = dialog.querySelector('.score-scene');
  const stage = scene.querySelector('.score-performance');
  const ink = stage?.querySelector('[data-ink]');
  const value = stage?.querySelector('[data-ink-value]');
  const ordinal = stage?.querySelector('.score-ordinal');
  const boardDraw = exhaustive && onSeats;
  dialog.toggleAttribute('data-board-draw', !!boardDraw);
  if (boardDraw) {
    const details = document.createElement('button');
    details.type = 'button';
    details.className = 'draw-details-button';
    details.textContent = '手牌・精算';
    details.onclick = () => {
      const expanded = dialog.toggleAttribute('data-draw-details');
      details.textContent = expanded ? '卓を見る' : '手牌・精算';
    };
    scene.querySelector('.score-controls').prepend(details);
  }
  const declarations = scene.querySelector('.score-declarations');
  const caption = scene.querySelector('.score-draw-title p');
  const track = [...scene.querySelectorAll('.score-reading-track i')];
  const yakuRows = [...scene.querySelectorAll('.yaku-lines > div')];
  const cues = declarations || !stage ? [] : yakuCues(s.result.yaku);

  function highlightRows(indices) {
    scene.toggleAttribute('data-double-wind', indices.length === 2);
    yakuRows.forEach((row, index) => row.classList.toggle('reading-yaku', indices.includes(index)));
  }
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const lifetime = new AbortController();
  let sequence;
  mounted = lifetime;
  lifetime.signal.addEventListener('abort', () => sequence?.abort(), { once: true });

  function settle() {
    sequence?.abort();
    const skipFocused = scene.querySelector('[data-score="skip"]') === document.activeElement;
    scene.dataset.show = 'settled';
    highlightRows([]);
    if (exhaustive) {
      declarations.innerHTML = drawSeats(s).map(p => declarationRow(s, p, true)).join('');
      caption.textContent = drawSummary(s);
      if (boardDraw) onSeats(4, true);
    }
    if (skipFocused) (scene.querySelector('[data-action]') || scene.querySelector('[data-score="replay"]')).focus({ preventScroll: true });
  }

  function showInk(text, amount, label, opening = false) {
    scene.toggleAttribute('data-opening', opening);
    ink.textContent = text;
    ink.style.setProperty('--glyphs', [...text].length);
    value.textContent = amount;
    ordinal.textContent = label;
    delete ordinal.dataset.loading;
    if (!media.matches) {
      stage.getAnimations().forEach((a) => a.cancel());
      stage.animate([{ opacity: 0.18, transform: 'translate(8px, 2px) scale(1.045)' },
        { opacity: 1, transform: 'translate(0) scale(1)' }], { duration: 320, easing: 'cubic-bezier(.15,.75,.25,1)' });
    }
  }

  async function play(intro) {
    sequence?.abort();
    sequence = new AbortController();
    const { signal } = sequence;
    // Keep the caption quiet during normal playback. Show it only while a cue is waiting for audio.
    async function withLoadingCaption(start) {
      const original = ordinal.textContent;
      const timer = setTimeout(() => {
        if (signal.aborted) return;
        ordinal.dataset.loading = '';
        ordinal.textContent = '役の音声を読み込み中…';
      }, 1000);
      function ready() {
        clearTimeout(timer);
        if (signal.aborted || !ordinal.hasAttribute('data-loading')) return;
        delete ordinal.dataset.loading;
        ordinal.textContent = original;
      }
      try { await start(ready); } finally { ready(); }
    }
    const replayFocused = scene.querySelector('[data-score="replay"]') === document.activeElement;
    scene.dataset.show = 'reading';
    scene.querySelector('.score-scroll').scrollTop = 0;
    if (replayFocused) {
      scene.querySelector('[data-score="skip"]').focus({ preventScroll: true });
    }
    if (exhaustive) {
      if (boardDraw) {
        delete dialog.dataset.drawDetails;
        scene.querySelector('.draw-details-button').textContent = '手牌・精算';
        onSeats(0);
      }
      const seats = drawSeats(s);
      declarations.innerHTML = seats.map(p => declarationRow(s, p, false)).join('');
      for (const [index, player] of seats.entries()) {
        if (signal.aborted) return;
        const tenpai = s.result.revealed.some(p => p.id === player.id);
        caption.textContent = `${player.wind}家　${player.name}　${tenpai ? 'テンパイ' : 'ノーテン'}`;
        if (index) declarations.children[index - 1].removeAttribute('data-active');
        declarations.children[index].outerHTML = declarationRow(s, player, true, true);
        if (boardDraw) onSeats(index + 1);
        await Promise.all([dwell(950, signal), sound.drawDeclaration(player.id, tenpai, signal).catch(() => {})]);
      }
      if (!signal.aborted) settle();
      return;
    }
    track.forEach((dot) => dot.classList.remove('lit'));
    highlightRows([]);
    sound.prepareYaku(cues, signal);
    if (intro) {
      const ron = s.result.kind === 'ron';
      showInk(ron ? 'ロン' : 'ツモ', '', '和了', true);
      await Promise.all([dwell(1150, signal), withLoadingCaption(() => sound.waitForOpeningYaku(cues[0], signal))]);
    }
    for (const [i, yaku] of cues.entries()) {
      if (signal.aborted) return;
      showInk(yaku.label, yakuValue(yaku), `成立役　${i + 1} ／ ${cues.length}`);
      yaku.rows.forEach(index => track[index].classList.add('lit'));
      highlightRows(yaku.rows);
      await Promise.all([dwell(900, signal), withLoadingCaption(onReady => sound.narrateYaku(yaku, { signal, onReady }).catch(() => {}))]);
    }
    if (!signal.aborted) settle();
  }

  scene.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (button?.dataset.score === 'skip') settle();
    if (button?.dataset.score === 'replay') void play(false);
    if (button?.hasAttribute('data-action')) settle();
  }, { signal: lifetime.signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) settle(); }, { signal: lifetime.signal });
  media.addEventListener('change', () => { if (media.matches) settle(); }, { signal: lifetime.signal });
  if (autoplay && !media.matches && !document.hidden) void play(true);
  else if (exhaustive) settle();
}
