// Check both call notation and the rendered, caller-relative table geometry.
import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';
import { createServer } from 'vite';

const cases = [
  ['m40-6', ['m0*', 'm4', 'm6']],
  ['z777-', ['z7*', 'z7', 'z7']],
  ['p550=', ['p5', 'p0*', 'p5']],
  ['z111+', ['z1', 'z1', 'z1*']],
  ['s0555', ['_', 's0', 's5', '_']],
  ['z6666=', ['z6', 'z6*', 'z6', 'z6']],
  ['p555+0', ['p5', 'p5', 'p5*', 'p0*']],
];

async function mount() {
  const { feltHTML, rackHTML } = await import('/src/table.js');
  const { meldInfo } = await import('/src/engine/presentation.js');
  document.body.dataset.screen = 'table';
  document.querySelector('#foyer').hidden = true;
  document.querySelector('#match-screen').hidden = false;
  window.renderMelds = code => {
    const players = ['あなた', '紅狐', '白鶴', '夜梟'].map((name, id) => ({
      id, name, wind: '東南西北'[id], score: 25000, concealedCount: 10, discards: [],
      melds: [meldInfo(code, id)],
    }));
    const state = {
      players, hand: ['m2','m3','m4','p2','p3','p4','s2','s3','s4','z5'],
      turn: 0, roundWind: '東', handNumber: 2, remaining: 24, dora: ['z5'],
      honba: 0, riichiSticks: 0, phase: 'playing', actions: [],
    };
    document.querySelector('#felt').innerHTML = feltHTML(state);
    document.querySelector('#rack').innerHTML = rackHTML(state, { showHints: false });
  };
}

function inspect() {
  function center(element) {
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  }
  return [0, 1, 2, 3].map(id => {
    const group = document.querySelector(id ? '.rack-anchor.seat-' + id + ' .meld' : '.own-melds .meld');
    const stones = [...group.querySelectorAll('.meld-piece')];
    const faces = stones.map(stone => stone.querySelector('.mj-tile'));
    const codes = faces.map(face => (face.dataset.face || '_') + (face.matches('.mj-tile--sideways') ? '*' : ''));
    const raised = stones.every((stone, i) => center(stone).y > center(faces[i]).y + 1);
    const visible = faces.every(face => {
      const { x, y } = center(face);
      return document.elementFromPoint(x, y)?.closest('.mj-tile') === face;
    });
    const calledArtwork = stones.filter(stone => stone.matches('.sideways')).every(stone => {
      const glyph = stone.querySelector('svg');
      const { width, height } = getComputedStyle(stone);
      return parseFloat(width) > parseFloat(height) * 1.29
        && (!glyph || new DOMMatrix(getComputedStyle(glyph).transform).b < -.99);
    });
    const pair = group.querySelector('.stacked-kan');
    let kanDirection = true;
    if (pair) {
      const [called, added] = [...pair.querySelectorAll('.mj-tile')].map(center);
      kanDirection = [added.y < called.y, added.x < called.x, added.y > called.y, added.x > called.x][id];
    }
    return { codes, raised, visible, calledArtwork, kanDirection };
  });
}

async function inspectDiscardMotion() {
  const { feltHTML, rackHTML } = await import('/src/table.js');
  const { discardOrigin, playTableEvent } = await import('/src/table-effects.js');
  const felt = document.querySelector('#felt');
  const rack = document.querySelector('#rack');
  const players = ['あなた','紅狐','白鶴','夜梟'].map((name, id) => ({
    name, id, wind: '東南西北'[id], score: 25000, concealedCount: 14, discards: [], melds: [],
  }));
  const s = {
    players, hand: Array(13).fill('m1'), drawn: 'm1', turn: 0, roundWind: '東', handNumber: 1, remaining: 44,
    dora: ['z1'], honba: 0, riichiSticks: 0, phase: 'playing', actions: [],
  };
  const center = node => {
    const rect = node.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (const player of players) {
    const id = player.id;
    const sources = [];
    for (const drawn of [false, true]) {
      s.event = { type: 'discard', player: id };
      felt.innerHTML = feltHTML(s);
      rack.innerHTML = rackHTML(s, { showHints: false });
      player.discards.push({ tile: 'm1', tsumogiri: drawn });
      const origin = discardOrigin(s);
      felt.innerHTML = feltHTML(s, { player: id });
      const river = felt.querySelector('.river-anchor.seat-' + id);
      const placed = river.querySelector('.latest-tile');
      const settled = center(placed);
      playTableEvent(s, origin);
      const flight = placed.getAnimations()[0];
      if (reduced) {
        if (flight || origin) throw Error('Discard moved with reduced motion');
        continue;
      }
      if (!flight || !origin) throw Error('Missing discard motion for seat ' + id);
      if (river.querySelector('.mj-tile:not(.latest-tile)')?.getAnimations().length)
        throw Error('An older discard moved');
      flight.pause();
      flight.currentTime = 0;
      const start = center(placed);
      if (Math.hypot(start.x - origin.x, start.y - origin.y) > 1)
        throw Error('Discard came from the wrong rack at seat ' + id);
      flight.finish();
      const end = center(placed);
      if (Math.hypot(end.x - settled.x, end.y - settled.y) > .1)
        throw Error('Discard missed its assigned slot');
      sources.push(origin);
    }
    if (!reduced && Math.hypot(sources[0].x - sources[1].x, sources[0].y - sources[1].y) < 10)
      throw Error('Draw and hand discards had indistinguishable origins for seat ' + id);
  }
}

const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
try {
  await server.listen();
  for (const name of (process.env.BROWSERS || 'chromium,firefox,webkit').split(',')) {
    const browser = await ({ chromium, firefox, webkit })[name].launch();
    try {
      const page = await browser.newPage();
      await page.goto(server.resolvedUrls.local[0]);
      await page.locator('body[data-screen="title"] #foyer button').first().waitFor();
      await page.evaluate(mount);
      for (const [width, height] of [[1440, 900], [390, 844], [844, 390]]) {
        await page.setViewportSize({ width, height });
        for (const [code, codes] of cases) {
          await page.evaluate(value => window.renderMelds(value), code);
          for (const [seat, result] of (await page.evaluate(inspect)).entries()) {
            assert.deepEqual(result, { codes, raised: true, visible: true, calledArtwork: true, kanDirection: true },
              [name, width, height, code, seat].join(' / '));
          }
        }
        await page.evaluate(inspectDiscardMotion);
      }
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.evaluate(inspectDiscardMotion);
      console.log(name + ' passed the four-seat chi, pon, closed kan, open kan and added kan views');
    } finally { await browser.close(); }
  }
} finally { await server.close(); }
