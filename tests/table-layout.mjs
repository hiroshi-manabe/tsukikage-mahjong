// Run with node tests/table-layout.mjs. BROWSERS selects the Playwright engines.
import assert from 'node:assert/strict';
import { chromium, devices, firefox, webkit } from 'playwright';
import { createServer } from 'vite';

const engines = { chromium, firefox, webkit };
const compactSizes = [
  [375, 496], [375, 500], [375, 515], [375, 548], [375, 600],
  [320, 480], [412, 550], [414, 414], [507, 620], [621, 720],
];
const sizes = [
  ...compactSizes,
  [820, 1021], [1021, 820], [820, 1180], [1180, 820], [507, 1021], [1366, 1024],
  [1440, 900], [1280, 720], [1172, 660], [928, 522], [900, 780], [768, 1024], [820, 1012],
  [390, 844], [320, 568], [844, 390], [568, 320], [568, 430], [667, 500],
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
  window.showTable = (discards, openSeat, remaining = discards < 6 ? 69 : 7, scene = 'playing') => {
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
    if (scene !== 'playing') {
      const caller = players[openSeat];
      caller.concealedCount = 10;
      caller.melds = scene === 'kan' ? [{ ...sets[0], from: (openSeat + 2) % 4 }]
        : [{ kind: 'pon', tiles: ['z7', 'z7', 'z7'], calledIndex: 1, from: (openSeat + 2) % 4 }];
    }
    const hand = sample.slice(0, openSeat === 0 ? 1 : 13);
    const state = {
      hand, players, turn: 1, roundWind: '東', handNumber: 1, remaining,
      dora: discards < 6 ? ['z5'] : ['z7', 'm9', 'p0', 's4', 's4'], honba: 1, riichiSticks: 2, drawn: 'z1', phase: 'playing',
      actions: hand.map((tile, i) => ({ tile, type: 'discard', id: 'discard-' + i })),
    };
    // The reported hand had an early red-dragon pon on the left and all four
    // scores concentrated around the centre. Keep that sparse position for
    // both the discard prompt and the decision shelf.
    if (['pon', 'call', 'picker'].includes(scene)) {
      for (const player of players) {
        player.wind = '南西北東'[player.id];
        player.score = [7000, 18300, 20000, 54700][player.id];
        player.riichi = false;
        player.discards = player.discards.slice(0, [2, 2, 1, 3][player.id])
          .map(d => ({ ...d, called: false, riichi: false }));
      }
      state.riichiSticks = 0;
      state.handNumber = 3;
      state.turn = 0;
      state.shanten = 2;
    }
    const settled = scene === 'draw';
    if (settled) {
      state.phase = 'result';
      state.result = { title: '流局', deltas: [-1500, 1500, -1500, 1500],
        revealed: [1, 3].map(id => ({ id, hand: sample.slice(0, players[id].concealedCount) })) };
    }
    if (scene === 'call' || scene === 'picker') {
      state.actions = [{ type: 'ron', id: 'ron', label: 'ロン' },
        ...[['m1', 'm2', 'm3'], ['m2', 'm3', 'm4']].map((tiles, i) => ({ type: 'chi', id: 'chi-' + i, label: 'チー', tiles })),
        { type: 'pass', id: 'pass', label: '見送り' }];
    }
    document.querySelector('#felt').innerHTML = feltHTML(state, { player: 2 }, settled ? 4 : 0, settled);
    document.querySelector('#rack').innerHTML = rackHTML(state, { showHints: state.shanten === 2, picker: scene === 'picker' ? 'chi' : null,
      announced: settled ? 4 : 0, drawSettled: settled });
  };
}

function checkGeometry(compact = false) {
  const bounds = el => el.getBoundingClientRect();
  const nodes = selector => [...document.querySelectorAll(selector)];
  const inside = (a, b) => a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1;
  const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1.2
    && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1.2;
  const collect = selector => nodes(selector).map(bounds).filter(b => b.width);
  const felt = bounds(document.querySelector('#felt'));
  const playerTiles = collect('.hand .mj-tile,.own-melds .mj-tile');
  // Standing tiles are projected solids. Measure their painted sides, and
  // measure the face of each tile once a hand is laid down or called.
  const rackParts = 'i,.mj-tile:not(.mj-tile--back)';
  const racks = nodes('.opponent-hand').map(rack => [...rack.querySelectorAll(rackParts)].map(bounds).filter(b => b.width));
  const players = racks.flat();
  const rivers = collect('.river .mj-tile');
  const controls = collect(compact ? '#felt .nameplate,#felt .riichi-pin,#felt .seat-declaration,.dora,.compass' : '#felt .nameplate,.dora,.compass');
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
    'standing hands conceal their faces': !document.querySelector('.concealed:not(.laid-hand) [data-face],.concealed:not(.laid-hand) svg'),
    'every dora indicator and reserved slot fits in its panel': collect('.dora-line > *')
      .every(slot => inside(slot, bounds(document.querySelector('.dora')))),
  };
  if (compact) {
    check['controls fit on the felt'] = controls.every(rect => inside(rect, felt));
    const ownDeclaration = collect('#rack .seat-declaration');
    check['the player’s draw declaration clears their hand and result button'] = ownDeclaration.every(rect => inside(rect, viewport))
      && !collide(ownDeclaration, [...playerTiles, ...collect('#rack .call-btn')]);
    check['the opposing racks clear one another'] = racks.every((rack, i) => !racks.slice(i + 1).some(other => collide(rack, other)));
  }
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

async function checkSingleKans(page, label, compact) {
  // With only one set the remaining upright tiles keep the rack nearly full
  // length. A stacked kan reaches further toward the felt than an upright pon.
  for (const seat of [1, 2, 3]) {
    await page.evaluate(id => window.showTable(23, id, 8, 'kan'), seat);
    assert.deepEqual(await page.evaluate(checkGeometry, compact), [], label + ' / single added kan at ' + seat);
  }
}

async function checkShortPortrait(page, name, width, height) {
  let rackHeight;
  for (const scene of ['pon', 'call', 'picker', 'draw']) {
    await page.evaluate(scene => window.showTable(scene === 'draw' ? 18 : 3, 3, 61, scene), scene);
    const label = name + ' ' + width + '×' + height + ' / ' + scene;
    assert.deepEqual(await page.evaluate(checkGeometry, true), [], label);
    if (scene === 'draw') {
      assert.equal(await page.locator('.seat-declaration:visible').count(), 4, label + ' shows each player’s declaration');
      assert.equal(await page.locator('.opponent-hand.seat-3 .laid-hand [data-face]:visible').count(), 10, label);
      continue;
    }
    const rack = await page.locator('#rack').boundingBox();
    rackHeight ??= rack.height;
    assert(Math.abs(rack.height - rackHeight) < .1, label + ' keeps the same felt height during a decision');
    if (scene === 'pon') {
      assert.equal(await page.locator('.opponent-hand.seat-3 .meld [data-face="z7"]').count(), 3, label);
      assert.match(await page.locator('.hand-state:visible').innerText(), /2 向聴/, label);
      if (width === 375 && [500, 515].includes(height)) {
        const face = await page.locator('.river-anchor.seat-0 .mj-tile__face').first().boundingBox();
        assert(face.width >= 17.5, label + ' has a readable discard face (' + face.width + 'px)');
      }
      const hand = await page.locator('.hand').boundingBox();
      if (width <= 620) assert(rack.height - hand.height <= 60, label + ' leaves at most one control row above the hand');
    } else {
      const buttons = page.locator('.call-actions button');
      assert.equal(await buttons.count(), 3, label);
      for (const button of await buttons.all()) {
        const tappable = await button.evaluate((el, minWidth) => {
          const r = el.getBoundingClientRect();
          return r.width >= minWidth && r.height >= 44 &&
            el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }, width <= 620 ? 44 : 24);
        assert(tappable, label + ' can tap ' + await button.innerText());
      }
    }
  }
}

async function checkPhoneToolbarResize(browser, url) {
  const page = await browser.newPage(devices['iPhone SE (3rd gen)']);
  try {
    await openTable(page, url);
    await page.evaluate(() => window.showTable(3, 3, 61, 'pon'));
    // The address bar and browser controls change height during the same hand.
    for (const height of [515, 600, 500, 667]) {
      await resizeTable(page, 375, height);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.deepEqual(await page.evaluate(checkGeometry, true), [], 'iPhone SE WebKit 2× height ' + height);
    }
  } finally { await page.close(); }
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
      if (name.trim() === 'webkit') {
        await checkIPadRotation(browser, url);
        await checkPhoneToolbarResize(browser, url);
      }
      for (const remaining of [70, 35, 34, 1, 0]) {
        await page.evaluate(n => window.showTable(2, -1, n), remaining);
        assert.equal(await page.locator('.round-display strong').innerText(), String(remaining));
      }
      for (const [width, height] of sizes) {
        await resizeTable(page, width, height);
        const compact = compactSizes.some(([w, h]) => width === w && height === h);
        if (compact || height <= 390) await checkSingleKans(page, name + ' ' + width + '×' + height, compact);
        if (compact) await checkShortPortrait(page, name, width, height);
        for (const [count, openSeat] of [[2, -1], [23, 0], [23, 1], [23, 2], [23, 3], [30, -1]]) {
          await page.evaluate(([n, seat]) => window.showTable(n, seat), [count, openSeat]);
          assert.deepEqual(await page.evaluate(checkGeometry, compact), [], name + ' ' + width + '×' + height + ' / open seat ' + openSeat);
          if (!compact && openSeat === 1 && [390, 320, 844, 568].includes(width)) {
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
