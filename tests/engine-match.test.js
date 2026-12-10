import assert from 'node:assert/strict'
import test from 'node:test'
import { createLocalMatch } from '../src/engine/match.js'

function automaticMove(state) {
  return state.actions.find(a => ['ron', 'tsumo', 'next', 'pass'].includes(a.type))
    || state.actions.find(a => a.type === 'discard' && a.drawn) || state.actions[0]
}

function runUntil(options, stopWhen) {
  let latestSave = null
  return new Promise((resolve, reject) => {
    const game = createLocalMatch({ firstDealer: 0, speedMs: 0, ...options }, state => {
      try {
        if (stopWhen(state)) {
          game.dispose()
          resolve({ state, save: latestSave })
        } else {
          const move = automaticMove(state)
          if (move) {
            assert.equal(game.act('stale'), false)
            assert.equal(game.act(move.id), true)
            assert.equal(game.act(move.id), false)
          }
        }
      } catch (error) {
        game.dispose()
        reject(error)
      }
    }, data => { latestSave = structuredClone(data) })
    game.start()
  })
}

test('a saved hand reconstructs the same player choice and public table', { timeout: 20000 }, async () => {
  let choice = 0
  const { state: expected, save } = await runUntil({ rules: { length: 'single' } },
    s => s.actions.length > 0 && (++choice === 3 || s.phase === 'result'))
  assert(save.round.wall.length === 136)
  assert(!JSON.stringify(expected).includes('"wall"'))
  assert(!expected.players.some(p => 'hand' in p))
  const { state: restored } = await runUntil({ resume: save }, s => s.actions.length > 0)
  assert.deepEqual(restored, expected)

  const legacy = structuredClone(save)
  delete legacy.rules.bustEnd
  delete legacy.rules.agariYame
  const migrated = await runUntil({ resume: legacy }, s => s.actions.length > 0)
  assert.deepEqual(migrated.state, expected)
  assert.equal(migrated.save.rules.bustEnd, true)
  assert.equal(migrated.save.rules.agariYame, true)
})

test('three computer players finish a one-hand match and settle the accounts', { timeout: 30000 }, async () => {
  let result = null
  let results = 0
  const { state, save } = await runUntil({ rules: { length: 'single' }, firstDealer: 2 }, s => {
    if (s.phase === 'result' && s.actions.length) { results++; result = s.result }
    return s.phase === 'finished'
  })
  // A double ron produces two separately acknowledged score sheets.
  assert(results === 1 || results === 2)
  assert(['ron', 'tsumo', 'draw'].includes(result.kind))
  if (result.kind !== 'draw') {
    assert(result.yaku.length > 0)
    assert(result.hand.length + result.melds.length * 3 === 14)
    assert(result.points > 0)
  }
  assert.deepEqual(state.standings.map(p => p.rank), [1, 2, 3, 4])
  assert.equal(state.standings.reduce((sum, p) => sum + p.score, 0), 100000)
  assert(Math.abs(state.standings.reduce((sum, p) => sum + p.points, 0)) < 0.001)
  assert.equal(save, null)
})

test('after riichi a compulsory drawn-tile discard advances without user input', { timeout: 20000 }, async () => {
  const { default: Majiang } = await import('@kobalab/majiang-core')
  const { DEFAULT_RULES } = await import('../src/engine/rules.js')
  const deal = ['m123456789p34s22', 'm123p4678s34679z2', 'm24568p2679s468z3', 'm13479p467s1358z4']
  const planned = deal.flatMap(hand => [...hand.matchAll(/([mpsz])(\d+)/g)]
    .flatMap(([, suit, digits]) => [...digits].map(n => suit + n)))
  planned.push('z1', 'z5', 'z6', 'z7', 's9')
  const rest = new Majiang.Shan(Majiang.rule())._pai.sort()
  for (const p of planned) {
    assert(rest.includes(p))
    rest.splice(rest.indexOf(p), 1)
  }
  const resume = {
    version: 1, rules: { ...DEFAULT_RULES, length: 'single' }, names: ['A', 'B', 'C', 'D'], firstDealer: 0,
    round: { wall: [...rest, ...planned.reverse()], zhuangfeng: 0, jushu: 0, changbang: 0, lizhibang: 0,
      defen: [25000, 25000, 25000, 25000], maxHand: 0 }, decisions: [],
  }
  await new Promise((resolve, reject) => {
    let automaticDraw
    const game = createLocalMatch({ resume, speedMs: 0 }, state => {
      try {
        if (state.event.type === 'draw' && state.event.player === 0 && state.players[0].riichi) {
          assert.deepEqual(state.actions, [])
          automaticDraw = state.drawn
        }
        if (automaticDraw && state.event.type === 'discard' && state.event.player === 0) {
          assert.equal(state.event.tile, automaticDraw)
          assert(state.players[0].discards.at(-1).tsumogiri)
          game.dispose()
          return resolve()
        }
        if (!state.actions.length) return
        const action = state.actions.find(a => a.type === 'riichi' && a.drawn && a.tile === 'z1')
          || state.actions.find(a => a.type === 'pass')
        assert(action, 'Expected the opening riichi or an optional pass')
        game.act(action.id)
      } catch (error) {
        game.dispose()
        reject(error)
      }
    })
    game.start()
  })
})

test('an incompatible or malformed save falls back to a fresh playable round', async () => {
  for (const resume of [{ version: 0 }, { version: 1, names: ['A', 'B', 'C', 'D'], firstDealer: 0, decisions: [], round: {} }]) {
    const { state, save } = await runUntil({ resume }, s => s.actions.length > 0)
    assert.equal(state.roundWind, '東')
    assert.equal(state.handNumber, 1)
    assert.equal(save.round.wall.length, 136)
  }
})
