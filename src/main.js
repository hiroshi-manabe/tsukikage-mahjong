import './base.css';
import './board.css';
import './dialogs.css';
import './foyer.css';
import './match-shell.css';
import './decisions.css';
import './kogyoku.css';
import { mountScoreShow, stopScoreShow, yakuCues } from './win-show.js';
import { clearEffects, discardOrigin, playTableEvent, layDownHand, installInspection } from './table-effects.js';
import { menuTitles, menuHTML, railHTML, updateRail } from './match-menu.js';
import { callChoices } from './call-controls.js';
import { selectionHTML, titleHTML, ruleSummary } from './foyer.js';
import { createMatch, DEFAULT_RULES } from './engine/index.js';
import { showTableLoading, engineReady, tableLoadFailed, hideTableLoading } from './loading.js';
import { prepareTableMusic } from './music.js';
import { sound } from './sound.js';
import { bonusTile } from './dora.js';
import { tile, tileName } from './tiles.js';
import { icon } from './icons.js';
import { feltHTML, lengths, names, openingTitle, openingHTML, rackHTML, roundName } from './table.js';
import { dialogBody, dialogTitles, readRules } from './dialogs.js';

const $ = (selector) => document.querySelector(selector);
const prefix = 'tsukikage.v1.';
const unsaved = new Map();
const store = {
  read(key) {
    if (unsaved.has(key)) return unsaved.get(key);
    try {
      return JSON.parse(localStorage.getItem(prefix + key));
    } catch {
      return null;
    }
  },
  write(key, data) {
    try {
      if (data == null) localStorage.removeItem(prefix + key);
      else localStorage.setItem(prefix + key, JSON.stringify(data));
      unsaved.delete(key);
    } catch {
      unsaved.set(key, data);
    }
  },
};

const prefs = {
  autoWin: false,
  noCalls: false,
  valueCallsOnly: false,
  confirm: matchMedia('(pointer: coarse)').matches,
  showHints: true,
  shadeDiscards: false,
  speed: 1,
  muted: false,
  voice: true,
  effects: true,
  music: true,
  musicTrack: 'japanese',
  musicVolume: 0.36,
  volume: 0.74,
  ...store.read('prefs'),
};
if (prefs.musicTrack !== 'lounge') prefs.musicTrack = 'japanese';
let musicLoad;
function syncMusic() {
  sound.setTableActive(document.body.dataset.screen === 'table', state?.phase === 'playing' && !$('#dialog').open && !leaving);
}
const speedMs = [380, 195, 55];
const declarations = { chi: 'チー', pon: 'ポン', kan: 'カン', riichi: 'リーチ', ron: 'ロン', tsumo: 'ツモ' };
let rules = { ...DEFAULT_RULES, ...store.read('rules') };
let match;
let state;
let journal = store.read('log');
if (!Array.isArray(journal)) journal = [];
let scoreTab = 'scores';
let selected = null;
let announcedSeats = 0;
let drawSettled = false;
let riichi = false;
let callPicker = null;
let lastDiscard = null;
let riverSeat = 0;
const intro = $('#round-intro');
let autoTimer;
let dialogName = '';
let dialogOpener = null;
let pendingSheet = false;
let group;
let restoring = false;
let draftRules = { ...rules };
let leaving = false;

function completedMatch() {
  const final = store.read('final');
  return final?.phase === 'finished' && final.players?.length === 4 && final.standings?.length === 4
    ? final
    : null;
}

function setScreen(screen) {
  document.body.dataset.screen = screen;
  sound.setTableActive(screen === 'table');
  $('#foyer').hidden = screen === 'table';
  $('#match-screen').hidden = screen !== 'table';
  window.scrollTo(0, 0);
}

function showTitle(focus = true) {
  setScreen('title');
  const checkpoint = store.read('checkpoint');
  $('#foyer').setAttribute('aria-label', 'タイトル');
  $('#foyer').innerHTML = titleHTML(checkpoint, Boolean(completedMatch()));
  updateMute();
  if (focus) $('#foyer .salon-gold').focus({ preventScroll: true });
}

function chooseTable() {
  closeDialog();
  draftRules = { ...DEFAULT_RULES, ...store.read('rules') };
  setScreen('select');
  $('#foyer').setAttribute('aria-label', '卓を選ぶ');
  $('#foyer').innerHTML = selectionHTML(draftRules);
  updateMute();
  $('#foyer input:checked')?.focus({ preventScroll: true });
  sound.menu('select');
}

async function leaveTable(destination = 'title') {
  if (leaving) return;
  leaving = true;
  musicLoad?.abort();
  syncMusic();
  pendingSheet = false;
  closeDialog();
  clearTimeout(autoTimer);
  clearEffects();
  if (document.body.classList.contains('table-expanded')) expandTable(false);
  // Flush a just-clicked discard before stopping the worker and reading its save.
  if (state) await match?.suspend();
  match?.dispose();
  hideTableLoading();
  match = null;
  state = null;
  sound.clear();
  leaving = false;
  if (destination === 'select') chooseTable();
  else {
    showTitle();
    sound.menu('back');
  }
}

function sitDown() {
  rules = { ...draftRules };
  closeDialog();
  start(null);
}

function header() {
  $('#game-rail').innerHTML = railHTML();
  updateRail(prefs);
  const expand = $('[data-cmd="expand"]');
  expand.setAttribute('aria-pressed', 'false');
  updateMute();
}

function updateMute() {
  const label = prefs.muted ? 'サウンドをオン' : 'サウンドをミュート';
  for (const b of document.querySelectorAll('[data-cmd="mute"]')) {
    b.innerHTML = icon(prefs.muted ? 'volume-x' : 'volume-2');
    b.title = label;
    b.setAttribute('aria-label', label);
    b.setAttribute('aria-pressed', String(prefs.muted));
  }
  sound.configure(prefs);
}

function renderRack() {
  if (state) {
    const { manual, automatic } = callChoices(state, prefs);
    $('#rack').innerHTML = rackHTML({ ...state, actions: manual }, {
      automatic,
      picker: callPicker,
      riichi,
      selected,
      confirm: prefs.confirm,
      showHints: prefs.showHints, announced: announcedSeats, drawSettled,
    });
  }
}

function renderTable() {
  if (!state) return;
  $('.table-type').textContent = lengths[rules.length];
  $('#felt').classList.toggle('shade-discards', prefs.shadeDiscards);
  $('#felt').innerHTML = feltHTML(state, lastDiscard, announcedSeats, drawSettled);
  if (state.event.type === 'draw' && state.event.player !== 0) {
    $(`.rack-anchor.seat-${state.event.player} .concealed`)?.classList.add('draw-pending');
  }
  renderRack();
  if (['journal', 'rivers', 'dora'].includes(dialogName) && $('#dialog').open) {
    const focused = document.activeElement?.dataset;
    $('.dialog-body').innerHTML = menuHTML(dialogName, state, prefs, journal, scoreTab, riverSeat, announcedSeats);
    if (focused?.seat || focused?.tab) {
      $('#dialog')
        .querySelector(focused.seat ? `[data-seat="${focused.seat}"]` : `[data-tab="${focused.tab}"]`)
        ?.focus({ preventScroll: true });
    }
  }
}

function showDialog(name, selectedGroup, opener, autoplay = !opener) {
  if (!state && ['journal', 'rivers', 'dora'].includes(name)) return;
  if (name === 'result' || name === 'final') pendingSheet = false;
  const dialogState = name === 'final' ? completedMatch() || state : state;
  if ((name === 'result' || name === 'final') && !dialogState) return;
  dialogName = name;
  group = selectedGroup;
  const dialog = $('#dialog');
  if (!dialog.open) dialogOpener = opener || document.activeElement;
  const label = menuTitles[name] || dialogTitles[name];
  stopScoreShow();
  dialog.setAttribute('aria-label', label);
  $('.dialog-title').innerHTML =
    `<h2>${label}</h2><button class="icon-btn" data-cmd="close" aria-label="閉じる">${icon('x')}</button>`;
  $('.dialog-body').innerHTML = menuTitles[name]
    ? menuHTML(name, state, prefs, journal, scoreTab, riverSeat, announcedSeats)
    : dialogBody(name, {
        state: dialogState,
        rules: name === 'custom-rules' ? draftRules : rules,
        prefs,
        group,
      });
  $('.dialog-body').scrollTop = 0;
  if (!dialog.open) dialog.showModal();
  syncMusic();
  mountScoreShow(dialog, name, dialogState, { autoplay, onSeats: (count, settled = false) => {
    const standing = !settled && $('#rack .hand:not(.laid-hand)');
    drawSettled = settled;
    announcedSeats = count;
    renderTable();
    if (standing) layDownHand(standing, $('#rack .laid-hand'));
  } });
  if (group) dialog.querySelector(`[data-group="${CSS.escape(group)}"]`)?.focus({ preventScroll: true });
}

function expandTable(on) {
  document.body.classList.toggle('table-expanded', on);
  const button = $('[data-cmd="expand"]');
  const label = on ? '拡大表示を終了' : '卓を拡大';
  button.innerHTML = icon(on ? 'minimize' : 'maximize');
  button.setAttribute('aria-pressed', String(on));
  button.setAttribute('aria-label', label);
  button.title = label;
  if (on && !document.fullscreenElement && document.body.requestFullscreen)
    document.body.requestFullscreen().catch(() => {});
  if (!on && document.fullscreenElement === document.body) document.exitFullscreen().catch(() => {});
}

function closeDialog() {
  stopScoreShow();
  if ($('#dialog').open) $('#dialog').close();
  dialogName = '';
}

function autoAction() {
  clearTimeout(autoTimer);
  if (
    leaving ||
    document.body.dataset.screen !== 'table' ||
    !state ||
    state.phase !== 'playing' ||
    $('#dialog').open
  )
    return;
  const { automatic: choice } = callChoices(state, prefs);
  if (choice)
    autoTimer = setTimeout(() => {
      if (!$('#dialog').open) match.act(choice.id);
    }, 70);
}

function reportEvent(s, resume) {
  const e = s.event;
  const player = s.players[e.player]?.name;
  let text = '';
  if (e.type === 'deal') {
    text = s.honba + '本場　配牌';
    lastDiscard = null;
    if (!resume) {
      intro.innerHTML = openingHTML(s);
      intro.hidden = false;
      $('#announce').textContent = openingTitle(s);
    }
  } else if (!intro.hidden) {
    intro.hidden = true;
    intro.replaceChildren();
  }
  if (e.type === 'discard' || e.type === 'riichi') {
    lastDiscard = { player: e.player };
    text = player + (e.type === 'riichi' ? '　立直　' : '　打 ') + tileName(e.tile);
  }
  if (declarations[e.type]) {
    if (e.type !== 'riichi') text = player + '　' + declarations[e.type];
    if (!resume) sound.declare(e.type, e.player);
  }
  if (e.type === 'drawGame') text = s.result.title;
  if (e.type === 'dora') text = `槓ドラ　${tileName(bonusTile(e.tile))}（表示牌 ${tileName(e.tile)}）`;
  if (e.type === 'end') text = '対局終了';
  if (text && !resume) {
    journal.push({ round: roundName(s), text });
    journal = journal.slice(-160);
    store.write('log', journal);
  }
  if (!resume) {
    const effect = {
      deal: 'deal',
      draw: 'draw',
      discard: 'discard',
      riichi: 'riichi',
      chi: 'meld',
      pon: 'meld',
      kan: 'meld',
      drawGame: 'result',
      tsumo: 'result',
      ron: 'result',
    }[e.type];
    if (effect) sound.effect(effect, e.player);
  }
}

function receive(next) {
  if (!state) hideTableLoading();
  const fresh = state?.event.seq !== next.event.seq;
  const wasRestored = restoring;
  state = next;
  syncMusic();
  rules = next.rules || rules;
  if (fresh) {
    if (!wasRestored && !leaving && next.phase === 'result' && next.result?.yaku.length) {
      sound.prepareYaku(yakuCues(next.result.yaku));
    }
    selected = null;
    riichi = false;
    callPicker = null;
    announcedSeats = 0;
    drawSettled = false;
    reportEvent(next, restoring);
    restoring = false;
    const { manual } = callChoices(next, prefs);
    if (manual.length)
      $('#announce').textContent = manual.some((a) => a.type === 'discard')
        ? 'あなたの手番です'
        : manual
            .map((a) => a.label)
            .filter((v, i, a) => a.indexOf(v) === i)
            .join('、');
  }
  const liveEvent = fresh && !wasRestored && !leaving;
  const origin = liveEvent ? discardOrigin(next) : null;
  // Accepting an action republishes the same event with an empty action list.
  // Update its controls without interrupting a discard already in flight.
  if (fresh) renderTable();
  else renderRack();
  if (liveEvent) playTableEvent(next, origin, speedMs[prefs.speed]);
  if (fresh && next.phase !== 'playing') {
    if (next.phase === 'finished') store.write('final', next);
    if (!leaving) {
      if ($('#dialog').open && !['result', 'final'].includes(dialogName)) pendingSheet = true;
      else showDialog(next.phase === 'finished' ? 'final' : 'result', undefined, undefined, !wasRestored);
    }
  }
  autoAction();
}

async function start(resume) {
  musicLoad?.abort();
  const request = musicLoad = new AbortController();
  setScreen('table');
  void document.fonts.load("32px 'Tsukikage Ink'", '立直').catch(() => {});
  // Every cut-in includes a tiny local preview. Warm the large artwork
  // without making the first hand wait for five more downloads.
  for (const asset of ['duel-0', 'duel-1', 'duel-2', 'duel-3', 'fox-riichi']) {
    const image = new Image();
    image.fetchPriority = 'low';
    image.src = import.meta.env.BASE_URL + 'art/' + asset + '.webp';
  }
  $('#foyer').replaceChildren();
  match?.dispose();
  clearEffects();
  clearTimeout(autoTimer);
  sound.clear();
  state = null;
  lastDiscard = null;
  riverSeat = 0;
  selected = null;
  riichi = false;
  restoring = !!resume;
  pendingSheet = false;
  // Keep a prior game recoverable until the replacement worker has dealt a hand.
  let awaitingNewDeal = !resume;
  intro.hidden = true;
  intro.replaceChildren();
  $('.table-type').textContent = lengths[(resume?.rules || rules).length];
  $('#felt').replaceChildren();
  showTableLoading(!!resume, () => start(resume));
  $('#rack').innerHTML = '';
  match = createMatch(
    { rules, names, speedMs: speedMs[prefs.speed], dealMs: 1750, resume },
    receive,
    (save) => {
      if (awaitingNewDeal && save) {
        awaitingNewDeal = false;
        journal = [];
        store.write('log', null);
        store.write('rules', save.rules);
      }
      store.write('checkpoint', save);
    },
    () => {
      if (state) showDialog('error');
      else tableLoadFailed();
    },
    () => engineReady(!!resume),
  );
  $('#table').focus({ preventScroll: true });
  try {
    while (prefs.music && !prefs.muted && prefs.volume > 0 && prefs.musicVolume > 0) {
      const selection = prefs.musicTrack;
      const progress = percent => {
        if (!request.signal.aborted) $('#table-loading [data-loading-detail]').textContent = '対局BGMを準備中… ' + percent + '%';
      };
      progress(0);
      await prepareTableMusic(selection, request, progress);
      if (request.signal.aborted) return;
      if (prefs.musicTrack === selection) break;
    }
  } catch {
    if (!request.signal.aborted) tableLoadFailed('対局BGMを読み込めませんでした。');
    return;
  }
  if (request.signal.aborted) return;
  $('#table-loading [data-loading-detail]').textContent = '対局エンジンを読み込み中…';
  match.start();
  sound.menu('enter');
}

function changePref(key) {
  if (!(key in prefs) || typeof prefs[key] !== 'boolean') return;
  prefs[key] = !prefs[key];
  callPicker = null;
  store.write('prefs', prefs);
  selected = null;
  updateMute();
  updateRail(prefs);
  if (dialogName === 'settings' || dialogName === 'table-menu') {
    showDialog(dialogName);
    $('#dialog').querySelector(`[data-pref="${key}"]`)?.focus();
  }
  renderRack();
  $('#felt').classList.toggle('shade-discards', prefs.shadeDiscards);
  autoAction();
}

document.addEventListener('pointerup', () => sound.unlock(), { passive: true });
document.addEventListener('keydown', (e) => {
  sound.unlock();
  if (!$('#dialog').open && !e.altKey && !e.ctrlKey && !e.metaKey) {
    const screen = document.body.dataset.screen;
    if (
      screen === 'title' &&
      e.key === 'Enter' &&
      (e.target === document.body || e.target === document.documentElement)
    ) {
      e.preventDefault();
      $('#foyer .salon-gold').click();
      return;
    }
    if (screen === 'title' && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
      const items = [...document.querySelectorAll('#foyer button')];
      const index = items.indexOf(document.activeElement);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      e.preventDefault();
      items[index < 0 ? 0 : (index + step + items.length) % items.length].focus();
      return;
    }
    if (screen === 'select' && e.key === 'Enter' && e.target.matches('input[name="length"]')) {
      e.preventDefault();
      $('#foyer [data-cmd="sit"]').click();
      return;
    }
  }
  if (e.key === 'Escape' && !$('#dialog').open && document.body.dataset.screen === 'select') {
    e.preventDefault();
    void leaveTable();
    return;
  }
  if (e.key === 'Escape' && !$('#dialog').open && $('#rack [data-call-picker=""]')) {
    e.preventDefault();
    $('#rack [data-call-picker=""]').click();
    return;
  }
  if (e.key === 'Escape' && !$('#dialog').open && document.body.classList.contains('table-expanded')) {
    expandTable(false);
    return;
  }
  if ($('#dialog').open || !e.target.closest('.hand-tile')) return;
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  e.preventDefault();
  const items = [...document.querySelectorAll('.hand-tile:not(:disabled)')];
  const current = items.indexOf(e.target.closest('button'));
  const index =
    e.key === 'Home'
      ? 0
      : e.key === 'End'
        ? items.length - 1
        : (current + (e.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length;
  items[index]?.focus();
});
function previewDiscard(button) {
  const output = document.querySelector('#rack .wait-preview');
  if (!output) return;
  const code = button?.dataset.preview;
  const hint = code && state?.previews?.[code];
  output.hidden = !hint;
  if (!hint) return;
  output.innerHTML = `<b>打 ${tileName(code)} → 待ち</b>${hint.furiten ? '<strong>打牌後フリテン</strong>' : ''}` +
    hint.waits.map(w => `<span>${tile(w.tile, { size: 'mini' })} 残り${w.remaining}枚${!riichi && !w.ronYaku ? '（通常ロン役なし）' : ''}</span>`).join('');
}
for (const type of ['pointerover', 'focusin', 'pointerout', 'focusout']) {
  document.addEventListener(type, event => {
    const entering = type === 'pointerover' || type === 'focusin';
    const button = event.target.closest?.('[data-hand]');
    if (button && !(event.relatedTarget instanceof Node && button.contains(event.relatedTarget))) previewDiscard(entering ? button : null);
  });
}
// With single-tap discards, holding a touch opens the preview without committing.
let holdTimer, heldButton;
document.addEventListener('pointerdown', event => {
  clearTimeout(holdTimer);
  heldButton = null;
  const button = event.target.closest('[data-preview]');
  if (event.pointerType === 'touch' && button && !prefs.confirm) {
    holdTimer = setTimeout(() => {
      heldButton = button;
      previewDiscard(button);
    }, 350);
  }
});
for (const type of ['pointerup', 'pointercancel']) {
  document.addEventListener(type, () => clearTimeout(holdTimer));
}
function inspectSeat(target) {
  riverSeat = Number(target.dataset.inspectSeat ?? target.dataset.riverOwner);
  const source = target.matches('button') ? target : $(`.center-seat[data-river-owner="${riverSeat}"]`);
  showDialog('rivers', undefined, source);
}

document.addEventListener('click', (e) => {
  if (leaving) return;
  const seatArea = e.target.closest('[data-inspect-seat], [data-river-owner]');
  if (seatArea) return inspectSeat(seatArea);
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  if (b === heldButton) {
    heldButton = null;
    previewDiscard(b);
    return;
  }
  if ('callPicker' in b.dataset) {
    const previous = callPicker;
    callPicker = b.dataset.callPicker || null;
    renderRack();
    const focus = callPicker ? '.call-btn.variant' : `[data-call-picker="${previous}"]`;
    $('#rack').querySelector(focus)?.focus({ preventScroll: true });
    return;
  }
  if (b.dataset.action) {
    if ('hand' in b.dataset && prefs.confirm && selected !== +b.dataset.hand) {
      selected = +b.dataset.hand;
      renderRack();
      document.querySelector(`[data-hand="${selected}"]`)?.focus({ preventScroll: true });
      return;
    }
    if (match?.act(b.dataset.action)) {
      selected = null;
      riichi = false;
      if (dialogName === 'result') closeDialog();
    }
    return;
  }
  if (b.dataset.cmd) {
    const cmd = b.dataset.cmd;
    if (cmd === 'close' || cmd === 'table') {
      closeDialog();
      if (cmd === 'table') $('#table').focus();
    } else if (cmd === 'choose') {
      if (document.body.dataset.screen === 'table') void leaveTable('select');
      else chooseTable();
    } else if (cmd === 'title') void leaveTable();
    else if (cmd === 'resume') {
      const checkpoint = store.read('checkpoint');
      if (checkpoint) start(checkpoint);
      else showTitle();
    } else if (cmd === 'sit') {
      if (store.read('checkpoint')) showDialog('replace', undefined, b);
      else sitDown();
    } else if (cmd === 'replace') sitDown();
    else if (cmd === 'last-result') showDialog('final', undefined, b);
    else if (cmd === 'mute') changePref('muted');
    else if (cmd === 'expand') expandTable(!document.body.classList.contains('table-expanded'));
    else if (cmd === 'reload') location.reload();
    else if (cmd === 'riichi' || cmd === 'cancel-riichi') {
      riichi = cmd === 'riichi';
      selected = null;
      renderRack();
    } else if (cmd === 'result') showDialog(state.phase === 'finished' ? 'final' : 'result', undefined, b);
    else if (menuTitles[cmd] || dialogTitles[cmd]) {
      if (cmd === 'rivers') riverSeat = lastDiscard?.player ?? state?.turn ?? 0;
      showDialog(cmd, undefined, b);
    }
    return;
  }
  if (b.dataset.pref) changePref(b.dataset.pref);
  if (b.dataset.group) showDialog(dialogName, b.dataset.group);
  if ('seat' in b.dataset) {
    riverSeat = +b.dataset.seat;
    showDialog('rivers');
    $('#dialog').querySelector(`[data-seat="${riverSeat}"]`)?.focus({ preventScroll: true });
  }
  if (b.dataset.tab) {
    scoreTab = b.dataset.tab;
    showDialog('journal');
    $('#dialog').querySelector(`[data-tab="${scoreTab}"]`)?.focus({ preventScroll: true });
  }
  if ('speed' in b.dataset) {
    prefs.speed = +b.dataset.speed;
    store.write('prefs', prefs);
    match?.setSpeed(speedMs[prefs.speed]);
    showDialog('table-menu');
    $('#dialog').querySelector(`[data-speed="${prefs.speed}"]`)?.focus({ preventScroll: true });
  }
});
$('#dialog').addEventListener('close', () => {
  if ($('#dialog').open) return;
  if ($('#dialog').hasAttribute('data-board-draw') && state?.result?.title === '流局') {
    announcedSeats = 4;
    drawSettled = true;
    renderTable();
  }
  stopScoreShow();
  dialogName = '';
  syncMusic();
  // Safari does not always focus a button clicked with a pointer.
  const owner = dialogOpener?.dataset.riverOwner;
  const seatControl = dialogOpener?.classList.contains('center-seat') ? '.center-seat' : '.nameplate';
  const source = dialogOpener?.dataset.cmd === 'dora' ? $('.dora-inspect')
    : owner != null ? $(`${seatControl}[data-river-owner="${owner}"]`) : dialogOpener;
  dialogOpener = null;
  if (pendingSheet && !leaving && state && state.phase !== 'playing') {
    showDialog(state.phase === 'finished' ? 'final' : 'result', undefined, source, false);
    return;
  }
  if (
    source?.isConnected &&
    source !== document.body &&
    source.getClientRects().length &&
    !source.closest('[inert]')
  ) {
    source.focus({ preventScroll: true });
  } else if (!document.activeElement?.getClientRects().length || document.activeElement === document.body) {
    const target = { title: '#foyer .salon-gold', select: '#foyer input:checked', table: '#table' }[
      document.body.dataset.screen
    ];
    $(target)?.focus({ preventScroll: true });
  }
  autoAction();
});
$('#dialog').addEventListener('click', (e) => {
  const dialog = $('#dialog');
  if (e.target !== dialog) return;
  const box = dialog.getBoundingClientRect();
  if (e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom) return;
  const inspectDraw = drawSettled && dialog.hasAttribute('data-board-draw') && !dialog.hasAttribute('data-draw-details');
  closeDialog();
  if (inspectDraw) {
    const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-inspect-seat], [data-river-owner]');
    if (target) inspectSeat(target);
  }
});
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'rule-editor') return;
  e.preventDefault();
  Object.assign(draftRules, readRules(e.target));
  $('#rule-summary').textContent = ruleSummary(draftRules);
  closeDialog();
  sound.menu('select');
});
document.addEventListener('change', (e) => {
  if (e.target.matches('[data-music-track]')) {
    prefs.musicTrack = e.target.value;
    sound.configure(prefs);
    store.write('prefs', prefs);
    return;
  }
  if (!e.target.matches('#foyer input[name="length"]')) return;
  draftRules.length = e.target.value;
  sound.menu('select');
});
document.addEventListener('input', (e) => {
  if (!e.target.matches('[data-volume], [data-music-volume]')) return;
  const key = e.target.hasAttribute('data-music-volume') ? 'musicVolume' : 'volume';
  prefs[key] = +e.target.value / 100;
  sound.configure(prefs);
  e.target.nextElementSibling.textContent = e.target.value + '%';
  store.write('prefs', prefs);
});
header();
installInspection($('#table'));
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && document.body.classList.contains('table-expanded')) expandTable(false);
});
showTitle(false);
