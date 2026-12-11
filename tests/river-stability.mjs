// Track the same physical discard through consecutive table renders.
import { chromium, firefox, webkit } from 'playwright';
import { createServer } from 'vite';

const engines = { chromium, firefox, webkit };
const sizes = [[1440, 900], [1280, 720], [900, 780], [768, 1024], [500, 690], [390, 844], [320, 568], [375, 515], [844, 390], [568, 320]];

async function checkRivers() {
  const { feltHTML, rackHTML } = await import('/src/table.js');
  const { playTableEvent } = await import('/src/table-effects.js');
  const felt = document.querySelector('#felt');
  const rack = document.querySelector('#rack');
  document.body.dataset.screen = 'table';
  document.querySelector('#foyer').hidden = true;
  document.querySelector('#match-screen').hidden = false;
  const hand = 'm1 m2 m3 m4 m5 m6 p2 p3 p4 s0 s7 z1 z5'.split(' ');
  const players = ['あなた', '紅狐', '白鶴', '夜梟'].map((name, id) => ({
    id, name, wind: '東南西北'[id], score: 25000, concealedCount: 13,
    riichi: false, discards: [], melds: [],
  }));
  const state = {
    players, hand, turn: 0, phase: 'playing', roundWind: '東', handNumber: 1,
    dora: ['z1'], honba: 0, riichiSticks: 0, remaining: 70, actions: [], waits: [],
  };
  const options = { showHints: true, selected: null };
  let previous = new Map();
  let last;

  function checkPositions() {
    const current = new Map();
    const board = felt.getBoundingClientRect();
    for (const player of players) {
      const discards = player.discards.map((discard, i) => ({ ...discard, i })).filter(d => !d.called);
      const nodes = felt.querySelectorAll('.river-anchor.seat-' + player.id + ' .mj-tile');
      if (nodes.length !== discards.length) throw Error('Visible discard count changed');
      let uprightSize;
      nodes.forEach((tile, i) => {
        const d = discards[i];
        if (tile.dataset.face !== d.tile) throw Error('Discard order changed');
        if (tile.getAnimations({ subtree: true }).length) throw Error('Discard has a moving effect');
        const key = player.id + '/' + d.i;
        const rect = tile.getBoundingClientRect();
        if (!rect.width || rect.left < board.left - 1 || rect.top < board.top - 1
          || rect.right > board.right + 1 || rect.bottom > board.bottom + 1)
          throw Error('Seat/discard ' + key + ' lies outside the table');
        if (!tile.classList.contains('mj-tile--sideways')) {
          if (uprightSize && (Math.abs(rect.width - uprightSize.width) > .03 || Math.abs(rect.height - uprightSize.height) > .03))
            throw Error('Seat/discard ' + key + ' has a different tile size in its continuation bank');
          uprightSize = rect;
        }
        const coordinates = [rect.left, rect.top, rect.width, rect.height];
        if (previous.has(key)) {
          const before = previous.get(key);
          if (coordinates.some((v, n) => Math.abs(v - before[n]) > 0.03))
            throw Error('Seat/discard ' + key + ' moved from ' + before + ' to ' + coordinates
              + ' on ' + state.event.type + ' by seat ' + state.event.player);
        }
        current.set(key, coordinates);
      });
    }
    previous = current;
  }
  function render(type, player) {
    state.event = { type, player };
    state.turn = player;
    felt.innerHTML = feltHTML(state, last);
    rack.innerHTML = rackHTML(state, options);
    playTableEvent(state);
    checkPositions();
  }
  function discard(player, tile, riichi = false) {
    players[player].discards.push({ tile, riichi });
    if (riichi) players[player].riichi = true;
    last = { player };
    render(riichi ? 'riichi' : 'discard', player);
    if (riichi && !felt.querySelector('.river-anchor.seat-' + player + ' .latest-tile.mj-tile--sideways'))
      throw Error('Riichi declaration must be sideways');
  }

  // Each seat declares on the first slot of a different row. Replacing the
  // latest marker and adding the next upright tile must leave that slot still.
  const declarations = [0, 6, 12, 18];
  for (let i = 0; i < 30; i++) {
    for (let seat = 0; seat < 4; seat++) {
      state.remaining = Math.max(0, state.remaining - 1);
      discard(seat, hand[(i + seat) % hand.length], i === declarations[seat]);
    }
  }

  previous.clear();
  for (const player of players) { player.discards = []; player.riichi = false; }
  for (let i = 0; i < 6; i++) {
    for (const p of players) p.discards.push({ tile: hand[(i + p.id) % hand.length] });
  }
  state.remaining = 35;
  state.actions = [{ type: 'chi', id: 'chi1', label: 'チー', tiles: ['m1', 'm2', 'm3'] },
    { type: 'chi', id: 'chi2', label: 'チー', tiles: ['m2', 'm3', 'm4'] },
    { type: 'pass', id: 'pass', label: '見送り' }];
  discard(3, 'm2', true);
  players[3].discards.at(-1).called = true;
  players[0].melds.push({ tiles: ['m1', 'm2', 'm3'], from: 3, calledIndex: 1 });
  state.hand = hand.slice(2);
  state.actions = [{ type: 'discard', id: 'drop', tile: state.hand[0] }];
  state.waits = ['z1', 'z2', 'z3'];
  options.selected = 0;
  render('chi', 0);
  state.remaining--;
  state.drawn = 'm9';
  state.actions = [];
  render('draw', 3);
  discard(3, 'm9');
  if (!felt.querySelector('.river-anchor.seat-3 .latest-tile.mj-tile--sideways'))
    throw Error('The next discard must inherit a called riichi declaration');
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  checkPositions();
  discard(3, 'p1');
}

const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
try {
  await server.listen();
  for (const name of (process.env.BROWSERS || 'chromium,firefox,webkit').split(',')) {
    const browser = await engines[name.trim()].launch();
    try {
      const page = await browser.newPage({ reducedMotion: 'no-preference' });
      await page.goto(server.resolvedUrls.local[0]);
      await page.locator('body[data-screen="title"] #foyer button').first().waitFor();
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        try { await page.evaluate(checkRivers); }
        catch (cause) { throw Error(name + ' at ' + width + '×' + height, { cause }); }
      }
      console.log(name + ' kept all four rivers stationary through five rows, calls and riichi at ' + sizes.length + ' viewport sizes');
    } finally { await browser.close(); }
  }
} finally { await server.close(); }
