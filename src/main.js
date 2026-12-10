import './base.css';
import './board.css';
import './dialogs.css';
import './foyer.css';
import { selectionHTML, titleHTML, ruleSummary } from './foyer.js';
import { createMatch, DEFAULT_RULES } from './engine/index.js';
import { sound } from './sound.js';
import { tileName } from './tiles.js';
import { icon } from './icons.js';
import { controlsHTML, feltHTML, lengths, names, rackHTML, roundName, scoresHTML } from './table.js';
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
  confirm: matchMedia('(pointer: coarse)').matches,
  showHints: true,
  shadeDiscards: false,
  speed: 1,
  muted: false,
  voice: true,
  effects: true,
  volume: 0.74,
  ...store.read('prefs'),
};
const speedMs = [380, 195, 55];
const declarations = { chi: 'チー', pon: 'ポン', kan: 'カン', riichi: 'リーチ', ron: 'ロン', tsumo: 'ツモ' };
let rules = { ...DEFAULT_RULES, ...store.read('rules') };
let match;
let state;
let journal = store.read('log');
if (!Array.isArray(journal)) journal = [];
let scoreTab = 'scores';
let selected = null;
let riichi = false;
let lastDiscard = null;
let declaration = null;
let declarationTimer;
let introTimer;
let autoTimer;
let dialogName = '';
let dialogOpener = null;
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
  closeDialog();
  clearTimeout(autoTimer);
  clearTimeout(declarationTimer);
  if (document.body.classList.contains('table-expanded')) expandTable(false);
  // Flush a just-clicked discard before stopping the worker and reading its save.
  await match?.suspend();
  match?.dispose();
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
  $('#header').innerHTML =
    `<div class="header-wrap"><div class="brand"><img src="${import.meta.env.BASE_URL}moon.svg" alt=""><div><b>月影麻雀</b><small>TSUKIKAGE MAHJONG</small></div></div>
    <nav aria-label="メインメニュー"><button data-cmd="table" class="active">${icon('panels-top-left')}対局</button><button data-cmd="yaku">${icon('book-open')}役一覧</button><button data-cmd="help">${icon('circle-help')}遊び方</button></nav>
    <div class="header-tools"><button class="icon-btn" data-cmd="mute"></button><button class="icon-btn" data-cmd="settings" title="環境設定" aria-label="環境設定">${icon('settings')}</button></div></div>`;
  updateMute();
  $('[data-cmd="expand"]').innerHTML = icon('maximize');
  $('.table-exit').innerHTML = icon('door-open') + 'タイトルへ';
  $('.table-exit').title = '対局を保存してタイトルへ';
  $('[data-cmd="rules"]').innerHTML = icon('scroll-text') + '卓のルール';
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
  if (state)
    $('#rack').innerHTML = rackHTML(state, {
      riichi,
      selected,
      confirm: prefs.confirm,
      showHints: prefs.showHints,
    });
}

function renderTable() {
  if (!state) return;
  const print = `${import.meta.env.BASE_URL}art/room-${rules.length}.webp`;
  if ($('#room-print').getAttribute('src') !== print) $('#room-print').setAttribute('src', print);
  const marker = state.phase === 'finished' ? '終局' : '対局中';
  $('.table-type').innerHTML =
    `<i class="live-dot"></i>${marker}<i></i>四人打ち<span>·</span>${lengths[rules.length]}`;
  $('#felt').classList.toggle('shade-discards', prefs.shadeDiscards);
  $('#felt').innerHTML = feltHTML(state, lastDiscard, declaration);
  renderRack();
  $('#scores').innerHTML = scoresHTML(state, journal, scoreTab);
}

function showDialog(name, selectedGroup, opener) {
  const dialogState = name === 'final' ? completedMatch() || state : state;
  if ((name === 'result' || name === 'final') && !dialogState) return;
  dialogName = name;
  group = selectedGroup;
  const dialog = $('#dialog');
  if (!dialog.open) dialogOpener = opener || document.activeElement;
  const label = dialogTitles[name];
  dialog.setAttribute('aria-label', label);
  $('.dialog-title').innerHTML =
    `<h2>${label}</h2><button class="icon-btn" data-cmd="close" aria-label="閉じる">${icon('x')}</button>`;
  $('.dialog-body').innerHTML = dialogBody(name, {
    state: dialogState,
    rules: name === 'custom-rules' ? draftRules : rules,
    prefs,
    group,
  });
  $('.dialog-body').scrollTop = 0;
  if (!dialog.open) dialog.showModal();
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
  for (const selector of ['#header', '.room-title', 'aside', 'footer']) $(selector).inert = on;
}

function closeDialog() {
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
  const winning = state.actions.find((a) => ['tsumo', 'ron'].includes(a.type));
  const skip = state.actions.find((a) => a.type === 'pass');
  const choice = prefs.autoWin && winning ? winning : prefs.noCalls && !winning ? skip : null;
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
      const felt = $('#felt');
      felt.dataset.intro = roundName(s);
      clearTimeout(introTimer);
      introTimer = setTimeout(() => {
        delete felt.dataset.intro;
      }, 900);
    }
  }
  if (e.type === 'discard' || e.type === 'riichi') {
    lastDiscard = { player: e.player };
    text = player + (e.type === 'riichi' ? '　立直　' : '　打 ') + tileName(e.tile);
  }
  if (declarations[e.type]) {
    if (e.type !== 'riichi') text = player + '　' + declarations[e.type];
    declaration = { player: e.player, text: declarations[e.type] };
    clearTimeout(declarationTimer);
    declarationTimer = setTimeout(() => {
      declaration = null;
      $('#felt .declaration')?.remove();
    }, 1000);
    if (!resume) sound.declare(e.type, e.player);
  }
  if (e.type === 'drawGame') text = s.result.title;
  if (e.type === 'dora') text = '新ドラ表示　' + tileName(e.tile);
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
      riichi: 'stick',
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
  const fresh = state?.event.seq !== next.event.seq;
  state = next;
  rules = next.rules || rules;
  if (fresh) {
    selected = null;
    riichi = false;
    reportEvent(next, restoring);
    restoring = false;
    if (next.actions.length)
      $('#announce').textContent = next.actions.some((a) => a.type === 'discard')
        ? 'あなたの手番です'
        : next.actions
            .map((a) => a.label)
            .filter((v, i, a) => a.indexOf(v) === i)
            .join('、');
  }
  renderTable();
  if (fresh && next.phase !== 'playing') {
    if (next.phase === 'finished') store.write('final', next);
    if (!leaving && (!$('#dialog').open || ['result', 'final'].includes(dialogName)))
      showDialog(next.phase === 'finished' ? 'final' : 'result');
  }
  autoAction();
}

function start(resume) {
  setScreen('table');
  $('#foyer').replaceChildren();
  match?.dispose();
  clearTimeout(declarationTimer);
  clearTimeout(autoTimer);
  sound.clear();
  state = null;
  lastDiscard = null;
  declaration = null;
  selected = null;
  riichi = false;
  restoring = !!resume;
  // Keep a prior game recoverable until the replacement worker has dealt a hand.
  let awaitingNewDeal = !resume;
  clearTimeout(introTimer);
  delete $('#felt').dataset.intro;
  $('#room-print').setAttribute(
    'src',
    `${import.meta.env.BASE_URL}art/room-${(resume?.rules || rules).length}.webp`,
  );
  $('#felt').innerHTML = '<div class="loading">配牌中…</div>';
  $('#rack').innerHTML = '';
  match = createMatch(
    { rules, names, speedMs: speedMs[prefs.speed], resume },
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
    () => showDialog('error'),
  );
  match.start();
  $('#table').focus({ preventScroll: true });
  sound.menu('enter');
}

function changePref(key) {
  if (!(key in prefs) || typeof prefs[key] !== 'boolean') return;
  prefs[key] = !prefs[key];
  store.write('prefs', prefs);
  selected = null;
  updateMute();
  $('#controls').innerHTML = controlsHTML(prefs);
  if (dialogName === 'settings') {
    showDialog('settings');
    $('#dialog').querySelector(`[data-pref="${key}"]`)?.focus();
  } else if (['autoWin', 'noCalls'].includes(key)) {
    $('#controls').querySelector(`[data-pref="${key}"]`)?.focus({ preventScroll: true });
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
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled || leaving) return;
  if (b.dataset.action) {
    delete $('#felt').dataset.intro;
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
    else if (dialogTitles[cmd]) showDialog(cmd, undefined, b);
    return;
  }
  if (b.dataset.pref) changePref(b.dataset.pref);
  if (b.dataset.group) showDialog(dialogName, b.dataset.group);
  if (b.dataset.tab) {
    scoreTab = b.dataset.tab;
    if (state) $('#scores').innerHTML = scoresHTML(state, journal, scoreTab);
  }
  if ('speed' in b.dataset) {
    prefs.speed = +b.dataset.speed;
    store.write('prefs', prefs);
    match?.setSpeed(speedMs[prefs.speed]);
    $('#controls').innerHTML = controlsHTML(prefs);
  }
});
$('#dialog').addEventListener('close', () => {
  if ($('#dialog').open) return;
  dialogName = '';
  // Safari does not always focus a button clicked with a pointer.
  const source = dialogOpener;
  dialogOpener = null;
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
  if (e.target !== $('#dialog')) return;
  const box = e.target.getBoundingClientRect();
  if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
    closeDialog();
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
  if (!e.target.matches('#foyer input[name="length"]')) return;
  draftRules.length = e.target.value;
  sound.menu('select');
});
document.addEventListener('input', (e) => {
  if (!e.target.matches('[data-volume]')) return;
  prefs.volume = +e.target.value / 100;
  sound.configure(prefs);
  e.target.nextElementSibling.textContent = e.target.value + '%';
  store.write('prefs', prefs);
});
header();
$('#controls').innerHTML = controlsHTML(prefs);
showTitle(false);
