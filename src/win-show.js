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

function yakuValue(yaku) {
  if (yaku.yakuman) return (yaku.yakuman > 1 ? (inkDigits[yaku.yakuman] || yaku.yakuman) + '倍' : '') + '役満';
  return yaku.han + ' 翻';
}

function handRow(tiles, melds, id, win = false) {
  const faces = tiles.map((v, i) => tile(v, {
    size: 'mini', classes: win && i === tiles.length - 1 ? 'winning-tile' : '',
  }));
  return `<div class="win-hand">${faces.join('')}${melds.map((m) => meldHTML(m, id)).join('')}</div>`;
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
    if (honba > 0) extras.push('本場 ' + format(honba) + '点');
    if (deposits > 0) extras.push('供託 ' + format(deposits) + '点');
  }
  return `<section class="score-pay"><div class="score-pay-title"><h4>点棒移動</h4>${extras.length ? '<span>' + extras.join('　') + '</span>' : ''}</div><div class="deltas">${s.players.map((p) => {
    const d = s.result.deltas[p.id];
    return `<div class="delta"><span>${escape(p.wind)} · ${escape(p.name)}</span><strong class="${d > 0 ? 'gain' : d < 0 ? 'loss' : ''}">${signed(d)}</strong><small>${format(p.score + d)} 点</small></div>`;
  }).join('')}</div></section>`;
}

function roundLabel(s) {
  return `<span class="score-round">${roundName(s)}<i></i>${s.honba} 本場</span>`;
}

function winScene(s, rules) {
  const r = s.result;
  const winner = s.players[r.winner];
  const limit = limitName(r, rules);
  const stamp = r.kind === 'ron' ? 'ロン' : 'ツモ';
  const seat = winner.wind === '東' ? '親' : '子';
  const tileRow = handRow(r.hand, r.melds, r.winner, true);
  return `<div class="score-scroll">
    <div class="score-hero${r.yakuman || r.han >= 13 ? ' is-yakuman' : ''}">
      ${duelArt(r.winner, 'score-art')}<span class="score-aureole" aria-hidden="true"></span>
      <div class="score-nameplate"><b>${escape(winner.name)}</b><span>${escape(winner.wind)}家 · ${seat}</span></div>
      ${roundLabel(s)}
      <div class="score-inscription"><span class="score-inkwash" aria-hidden="true"></span>
        <div class="score-performance" aria-live="polite" aria-atomic="true"><span class="score-ordinal"></span><strong class="score-brush" data-ink></strong><span class="score-value" data-ink-value></span></div>
        <div class="score-verdict total"><div class="score-call"><span>${stamp}</span> ${limit ? escape(limit) : '和了'}</div><strong>${format(r.points)}<small>点</small></strong>
          <span class="score-fu">${r.yakuman ? '役満和了' : `${r.fu ? r.fu + ' 符　' : ''}${r.han} 翻`}${r.kind === 'ron' ? '　／　放銃 ' + escape(s.players[r.loser].name) : '　／　ツモ和了'}</span>
        </div>
      </div>
    </div>
    <div class="score-details">
      <section class="score-hand-section"><div class="score-section-head"><h4>和了形</h4>
        <div class="score-dora">${indicators('ドラ表示', s.dora)}${indicators('裏ドラ表示', r.uraDora)}</div></div>${tileRow}</section>
      <div class="score-reading-track" aria-hidden="true">${r.yaku.map(() => '<i></i>').join('')}</div>
      <div class="score-review"><section><h4>成立役</h4>
        <dl class="yaku-lines">${r.yaku.map((y) => `<div><dt>${escape(y.name)}</dt><dd>${yakuValue(y)}</dd></div>`).join('')}</dl>
      </section>${payments(s)}</div>
    </div></div>`;
}

function drawScene(s) {
  const r = s.result;
  const exhaustive = r.title === '流局';
  const detail = exhaustive ? (r.revealed.length ? '聴牌 ' + r.revealed.length + ' 家' : '全員ノーテン')
    : r.title === '流し満貫' ? '流し満貫成立' : '途中流局';
  return `<div class="score-scroll"><div class="score-hero score-draw-hero">
    <img class="score-art" src="${import.meta.env.BASE_URL}art/moon-lake.webp" alt="">${roundLabel(s)}
    <div class="score-draw-title"><h3 class="score-brush" data-long="${r.title.length > 3}">${escape(r.title)}</h3><p>${detail}</p></div>
    </div><div class="score-details"><div class="score-reveals">${r.revealed.map((p) =>
      `<section><h4>${escape(s.players[p.id].wind)}家　${escape(s.players[p.id].name)}${exhaustive ? '　聴牌' : ''}</h4>${handRow(p.hand, p.melds, p.id)}</section>`
    ).join('')}</div>${payments(s)}</div></div>`;
}

function nextButton(s) {
  const next = s.actions.find((a) => a.type === 'next');
  return next ? `<button type="button" class="score-primary" data-action="${escape(next.id)}">次へ${icon('chevron-right')}</button>` : '';
}

export function resultHTML(s, rules) {
  if (!s.result) return '';
  const win = s.result.kind !== 'draw';
  return `<article class="score-scene" data-show="settled">${win ? winScene(s, rules) : drawScene(s)}
    <div class="score-controls">${win ? `<button type="button" data-score="replay">${icon('circle-play')}役をもう一度</button><button type="button" data-score="skip">${icon('fast-forward')}結果を表示</button>` : ''}${nextButton(s)}</div></article>`;
}

export function finalHTML(s) {
  const champion = s.standings.find((p) => p.rank === 1);
  const self = s.standings.find((p) => p.id === 0);
  return `<article class="score-scene"><div class="score-scroll"><div class="score-hero score-final-hero">
    ${duelArt(champion.id, 'score-art')}<span class="score-aureole" aria-hidden="true"></span>
    <div class="score-nameplate"><b>${escape(s.players[champion.id].name)}</b><span>首位</span></div>
    <div class="score-final-title"><span>あなたの順位</span><h3 class="score-brush">${inkDigits[self.rank]}位</h3></div>
    </div><div class="score-details standings"><div class="score-standing-label"><h4>最終順位</h4><span>持ち点 ／ 成績</span></div>
      ${s.standings.map((p) => `<div class="standing ${p.id === 0 ? 'self' : ''}"><b>${p.rank}<small>位</small></b>${portrait(p.id)}<span>${escape(s.players[p.id].name)}</span><span class="standing-score">${format(p.score)}<small> 点</small></span><strong>${p.points > 0 ? '+' : ''}${p.points.toFixed(1)}</strong></div>`).join('')}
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

export function mountScoreShow(dialog, name, s, { autoplay = true } = {}) {
  stopScoreShow();
  delete dialog.dataset.scoreView;
  if (name !== 'result' && name !== 'final') return;
  dialog.dataset.scoreView = name === 'final' ? 'final' : s.result.kind === 'draw' ? 'draw' : 'win';
  if (dialog.dataset.scoreView !== 'win') return;

  const scene = dialog.querySelector('.score-scene');
  const stage = scene.querySelector('.score-performance');
  const ink = stage.querySelector('[data-ink]');
  const value = stage.querySelector('[data-ink-value]');
  const ordinal = stage.querySelector('.score-ordinal');
  const track = [...scene.querySelectorAll('.score-reading-track i')];
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const lifetime = new AbortController();
  let sequence;
  mounted = lifetime;
  lifetime.signal.addEventListener('abort', () => sequence?.abort(), { once: true });

  function settle() {
    sequence?.abort();
    const skipFocused = scene.querySelector('[data-score="skip"]') === document.activeElement;
    scene.dataset.show = 'settled';
    if (skipFocused) (scene.querySelector('[data-action]') || scene.querySelector('[data-score="replay"]')).focus({ preventScroll: true });
  }

  function showInk(text, amount, label) {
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
    track.forEach((dot) => dot.classList.remove('lit'));
    sound.prepareYaku(s.result.yaku);
    if (intro) {
      const ron = s.result.kind === 'ron';
      showInk(ron ? '栄和' : '自摸', ron ? 'ロン' : 'ツモ', '和了');
      await Promise.all([dwell(1150, signal), withLoadingCaption(() => sound.waitForOpeningYaku(s.result.yaku[0], signal))]);
    }
    for (const [i, yaku] of s.result.yaku.entries()) {
      if (signal.aborted) return;
      sound.prepareYaku(s.result.yaku.slice(i, i + 2));
      showInk(yaku.name, yakuValue(yaku), `成立役　${i + 1} ／ ${track.length}`);
      track[i].classList.add('lit');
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
}
