// Run with node tests/table-layout.mjs. BROWSERS selects the Playwright engines.
import assert from 'node:assert/strict';
import { chromium, devices, firefox, webkit } from 'playwright';
import { createServer } from 'vite';

const engines = { chromium, firefox, webkit };
const sizes = [
  [820, 1021], [1021, 820], [820, 1180], [1180, 820], [507, 1021], [1366, 1024],
  [1440, 900], [1280, 720], [900, 780], [768, 1024], [820, 1012],
  [390, 844], [320, 568], [844, 390], [568, 320],
];

async function mount() {
  const { feltHTML, rackHTML } = await import('/src/table.js');
  document.body.dataset.screen = 'table';
  document.querySelector('#foyer').hidden = true;
  document.querySelector('#match-screen').hidden = false;
  const sample = 'm1 z7 p0 s3 m4 s0 z1 m9 z6 p7 s1 z5 p6 s9 p8 z2'.split(' ');
  const sets = [
    { tiles: ['p5', 'p5', 'p0', 'p5'], calledIndex: 2, added: true },
    { tiles: ['m6', 'm7', 'm8'], calledIndex: 0 },
    { tiles: ['s4', 's4', 's4', 's4'], concealed: true },
    { tiles: ['z1', 'z1', 'z1', 'z1'], calledIndex: 1 },
  ];
  window.showTable = (discards, openSeat, remaining = discards < 6 ? 69 : 7) => {
    const players = ['あなた', '紅狐', '白鶴', '夜梟'].map((name, id) => ({
      id, name, wind: '東南西北'[id], score: [25400, -11800, -22200, 108600][id], riichi: id !== openSeat,
      concealedCount: id === openSeat ? 1 : 14,
      melds: id === openSeat ? sets.map(m => ({ ...m, from: (id + 2) % 4 })) : [],
      discards: Array.from({ length: discards }, (_, i) => ({
        tile: sample[(i + id * 3) % sample.length],
        called: i === 2 && id === 0,
        riichi: id !== openSeat && i === (id === 0 && discards > 2 ? 2 : 1),
      })),
    }));
    const hand = sample.slice(0, openSeat === 0 ? 1 : 13);
    const state = {
      hand, players, turn: 1, roundWind: '東', handNumber: 1, remaining,
      dora: discards < 6 ? ['z5'] : ['z7', 'm9', 'p0', 's4', 's4'], honba: 1, riichiSticks: 2, drawn: 'z1', phase: 'playing',
      actions: hand.map((tile, i) => ({ tile, type: 'discard', id: 'discard-' + i })),
    };
    document.querySelector('#felt').innerHTML = feltHTML(state, { player: 2 });
    document.querySelector('#rack').innerHTML = rackHTML(state, { showHints: false });
  };
}

function checkGeometry() {
  const bounds = el => el.getBoundingClientRect();
  const nodes = selector => [...document.querySelectorAll(selector)];
  const inside = (a, b) => a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1;
  const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1.2
    && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1.2;
  const collect = selector => nodes(selector).map(bounds).filter(b => b.width);
  const felt = bounds(document.querySelector('#felt'));
  const playerTiles = collect('.hand .mj-tile,.own-melds .mj-tile');
  const players = collect('.opponent-hand i,.opponent-hand .meld .mj-tile');
  const rivers = collect('.river .mj-tile');
  const controls = collect('#felt .nameplate,.dora,.compass');
  const collide = (a, b) => a.some(first => b.some(second => overlap(first, second)));
  const viewport = { left: 0, right: innerWidth, top: 0, bottom: innerHeight };
  const handFaces = collect('.hand .mj-tile');
  const check = {
    'the entire concealed hand shares one baseline': handFaces.every(face => Math.abs(face.bottom - handFaces[0].bottom) < 1),
    'all faces lie on felt': [...players, ...rivers].every(face => inside(face, felt)),
    'entire human hand is visible': playerTiles.every(face => inside(face, viewport)),
    'seat badges and indicators clear all racks': !collide(players, controls),
    'riichi sticks clear the rivers': !collide(rivers, collect('.bet-anchor .stick')),
    'rivers clear the centre console and badges': !collide(rivers, controls),
    'opponents and discards are distinct': !collide(rivers, players),
    'each seat has a visible score': nodes('.table-score').length === 4 && collect('.table-score').length === 4,
    'all score and wind labels fit the center console': collect('.center-seat .table-score,.center-seat .wind,.round-display')
      .every(rect => inside(rect, bounds(document.querySelector('.compass')))),
    'score buttons clear the round and one another': nodes('.center-seat').every((button, i, buttons) =>
      !overlap(bounds(button), bounds(document.querySelector('.round-display'))) &&
      buttons.slice(i + 1).every(other => !overlap(bounds(button), bounds(other)))),
    'opponents reveal only public melds': !document.querySelector('.concealed [data-face],.concealed svg'),
    'every dora indicator and reserved slot fits in its panel': collect('.dora-line > *')
      .every(slot => inside(slot, bounds(document.querySelector('.dora')))),
  };
  const seats = nodes('.river');
  check['all four seats have discards to compare'] = new Set(seats.map(river => river.dataset.inspectSeat)).size === 4
    && seats.every(river => river.querySelector('.mj-tile:not(.mj-tile--sideways)'));
  // CSS widths alone miss projected or inset faces. Compare both rendered
  // rectangles after a quarter-turn, including sideways riichi tiles.
  const reference = new Map();
  for (const river of seats) {
    const seat = Number(river.dataset.inspectSeat);
    for (const tile of river.querySelectorAll('.mj-tile')) {
      const body = bounds(tile);
      const face = bounds(tile.querySelector('.mj-tile__face'));
      const horizontal = (seat % 2 === 1) !== tile.classList.contains('mj-tile--sideways');
      for (const [kind, rect] of [['body', body], ['face', face]]) {
        const size = horizontal ? [rect.height, rect.width] : [rect.width, rect.height];
        if (size[0] >= size[1]) return [`Seat ${seat} discard ${kind} has the wrong orientation`];
        if (!reference.has(kind)) reference.set(kind, size);
        const expected = reference.get(kind);
        if (size.some((value, i) => Math.abs(value - expected[i]) > .1)) {
          const format = dimensions => dimensions.map(n => n.toFixed(2)).join(' × ');
          return [`Seat ${seat} discard ${kind} measures ${format(size)} px, expected ${format(expected)} px`];
        }
      }
    }
  }
  for (let a = 0; a < seats.length; a++) {
    const first = [...seats[a].querySelectorAll('.mj-tile')].map(bounds);
    for (let b = a + 1; b < seats.length; b++) {
      const second = [...seats[b].querySelectorAll('.mj-tile')].map(bounds);
      check['rivers ' + a + ' and ' + b + ' clear one another'] = !collide(first, second);
    }
  }
  return Object.keys(check).filter(name => !check[name]);
}

async function openTable(page, url) {
  await page.goto(url);
  await page.locator('body[data-screen="title"] #foyer button').first().waitFor();
  await page.evaluate(mount);
}

async function resizeTable(page, width, height) {
  await page.setViewportSize({ width, height });
  // The dynamic viewport can update a frame later than innerHeight.
  await page.waitForFunction(h => Math.abs(document.querySelector('#table').getBoundingClientRect().height - h) < 1, height);
}

async function checkIPadRotation(browser, url) {
  const page = await browser.newPage({ ...devices['iPad Pro 11'], viewport: { width: 820, height: 1021 } });
  try {
    await openTable(page, url);
    await page.evaluate(() => window.showTable(23, 2));
    // Rotate the populated table in both directions without another game render.
    for (const [width, height] of [[820, 1021], [1021, 820], [820, 1021]]) {
      await resizeTable(page, width, height);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.deepEqual(await page.evaluate(checkGeometry), [], `iPad WebKit 2× ${width}×${height} after resize`);
    }
  } finally { await page.close(); }
}

const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
try {
  await server.listen();
  for (const name of (process.env.BROWSERS || 'chromium,firefox,webkit').split(',')) {
    const browser = await engines[name.trim()].launch();
    try {
      const page = await browser.newPage();
      const url = server.resolvedUrls.local[0];
      await openTable(page, url);
      if (name.trim() === 'webkit') await checkIPadRotation(browser, url);
      for (const remaining of [70, 35, 34, 1, 0]) {
        await page.evaluate(n => window.showTable(2, -1, n), remaining);
        assert.equal(await page.locator('.round-display strong').innerText(), String(remaining));
      }
      for (const [width, height] of sizes) {
        await resizeTable(page, width, height);
        for (const [count, openSeat] of [[2, -1], [23, 0], [23, 1], [23, 2], [23, 3], [30, -1]]) {
          await page.evaluate(([n, seat]) => window.showTable(n, seat), [count, openSeat]);
          assert.deepEqual(await page.evaluate(checkGeometry), [], name + ' ' + width + '×' + height + ' / open seat ' + openSeat);
          if (openSeat === 1 && [390, 320, 844, 568].includes(width)) {
            const riverTile = await page.locator('.river-anchor.seat-0 .mj-tile').first().boundingBox();
            const openTile = await page.locator('.rack-anchor.seat-1 .meld-piece:not(.sideways) .mj-tile').first().boundingBox();
            const minimum = { 390: [27, 16], 320: [17, 13], 844: [22, 12], 568: [15, 9] }[width];
            assert(riverTile.width >= minimum[0] && Math.min(openTile.width, openTile.height) >= minimum[1],
              `${name} ${width}px: river ${riverTile.width.toFixed(1)}px and meld ${Math.min(openTile.width, openTile.height).toFixed(1)}px`);
          }
          assert.equal(await page.locator('.round-display strong').innerText(), count === 2 ? '69' : '7');
          assert.deepEqual(await page.locator('.dora-line [data-face]').evaluateAll(nodes => nodes.map(n => n.dataset.face)),
            count === 2 ? ['z5'] : ['z7', 'm9', 'p0', 's4', 's4']);
        }
      }
      console.log(name + ' passed four-seat discard dimensions, melds and table layouts at ' + sizes.length + ' viewport sizes');
    } finally { await browser.close(); }
  }
} finally { await server.close(); }
