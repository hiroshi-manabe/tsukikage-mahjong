import assert from 'node:assert/strict'
import test from 'node:test'
import Majiang from '@kobalab/majiang-core'
import { TableGame } from '../src/engine/match.js'
import { legalActions } from '../src/engine/actions.js'
import { discardPreviews, handTiles, meldInfo, riverTile, roundResult, visibleTable } from '../src/engine/presentation.js'
import { coreRuleOptions } from '../src/engine/rules.js'
import { callChoices } from '../src/call-controls.js'

function table(options) {
  const rule = Majiang.rule(coreRuleOptions(options))
  const noop = { action() {} }
  const game = new TableGame([noop, noop, noop, noop], () => {}, rule)
  game.onDeal = () => {}
  game._sync = true
  game.kaiju(0)
  game.qipai()
  return game
}

function discardBy(game, seat, tile) {
  game.model.lunban = seat
  game._dapai = tile
  game._status = 'dapai'
  return legalActions(game, { dapai: { l: seat, p: tile } })
}

function assisted(game, actions, prefs) {
  return callChoices({ ...visibleTable(game, game.model), actions }, prefs)
}

test('call filters preserve ron when a winning discard can also be called, including robbed kan', () => {
  const game = table()
  game.model.shoupai[0] = Majiang.Shoupai.fromString('m12456789p123s44')
  const actions = discardBy(game, 3, 'm3')
  assert(actions.some(a => a.type === 'chi') && actions.some(a => a.type === 'ron'))
  assert.deepEqual(assisted(game, actions, {}).manual, actions)
  for (const prefs of [{ noCalls: true }, { valueCallsOnly: true }]) {
    const choices = assisted(game, actions, prefs)
    assert.equal(choices.automatic, undefined)
    assert.deepEqual(choices.manual.map(a => a.type), ['ron', 'pass'])
    assert.equal(assisted(game, actions, { ...prefs, autoWin: true }).automatic.type, 'ron')
  }
  game._status = 'gang'
  game._gang = 'm333=3'
  const rob = legalActions(game, { gang: { l: 3, m: game._gang } })
  assert.deepEqual(assisted(game, rob, { noCalls: true }).manual.map(a => a.type), ['ron', 'pass'])
})

test('five honba still allows one yaku and never turns red dora into a yaku', () => {
  const game = table()
  game.model.changbang = 5
  game.model.shoupai[0] = Majiang.Shoupai.fromString('m123p406s78z55,z666-')
  assert(discardBy(game, 3, 's9').some(a => a.type === 'ron'))
  game.model.shoupai[0] = Majiang.Shoupai.fromString('m123p406s78z55,m777-')
  assert(!discardBy(game, 3, 's9').some(a => a.type === 'ron'))
})

test('value-honor calls follow both winds and all three dragons, and never declare a meld', () => {
  const game = table()
  game.model.zhuangfeng = 1 // South round, East seat.
  for (let rank = 1; rank <= 7; rank++) {
    game.model.shoupai[0] = Majiang.Shoupai.fromString('m129p134s289z' + String(rank).repeat(3) + 'm6')
    const actions = discardBy(game, 1, 'z' + rank)
    assert.deepEqual(actions.map(a => a.type), ['kan', 'pon', 'pass'])
    const { manual, automatic } = assisted(game, actions, { valueCallsOnly: true })
    if ([1, 2, 5, 6, 7].includes(rank)) {
      assert.deepEqual(manual, actions)
      assert.equal(automatic, undefined)
    } else {
      assert.deepEqual(manual, [])
      assert.equal(automatic.type, 'pass')
    }
    assert.equal(assisted(game, actions, { valueCallsOnly: true, noCalls: true }).automatic.type, 'pass')
  }
  game.model.shoupai[0] = Majiang.Shoupai.fromString('m124689p123s134z2')
  const chi = discardBy(game, 3, 'm3')
  assert(chi.some(a => a.type === 'chi'))
  assert.equal(assisted(game, chi, { valueCallsOnly: true }).automatic.type, 'pass')
})

test('call filters retain own-turn win, riichi, kan and nine-terminals decisions', () => {
  const game = table()
  game.model.lunban = 0
  for (const [hand, drawn, expected] of [
    ['m123456789p123s44', 's4', ['tsumo', 'riichi']],
    ['m111p134s289z4567m1', 'm1', ['kan']],
    ['p134s289z4567m1,m111+', 'm1', ['kan']],
    ['m19p19s19z1234567m1', 'm1', ['abort']],
  ]) {
    game.model.shoupai[0] = Majiang.Shoupai.fromString(hand)
    const actions = legalActions(game, { zimo: { l: 0, p: drawn } })
    for (const type of expected) assert(actions.some(a => a.type === type), hand + ': ' + type)
    for (const prefs of [{ noCalls: true }, { valueCallsOnly: true }]) {
      assert.deepEqual(assisted(game, actions, prefs), { manual: actions })
    }
    if (expected.includes('tsumo')) {
      assert.equal(assisted(game, actions, { autoWin: true, noCalls: true }).automatic.type, 'tsumo')
    }
  }
})

test('kuikae prevents both tile exchange and outside swap after chi', () => {
  const game = table()
  game.model.lunban = 0
  const hand = Majiang.Shoupai.fromString('m1234p123456s789').fulou('m1-23')
  game.model.shoupai[0] = hand
  const choices = legalActions(game, { fulou: { l: 0, m: 'm1-23' } })
  assert(choices.length > 0)
  assert(choices.every(a => a.type === 'discard' && !['m1', 'm4'].includes(a.tile)))
})

test('pon blocks same tile even when the red five was called', () => {
  const game = table()
  game.model.lunban = 0
  game.model.shoupai[0] = Majiang.Shoupai.fromString('m555p123456s1234').fulou('m550+')
  const choices = legalActions(game, { fulou: { l: 0, m: 'm550+' } })
  assert(choices.length > 0)
  assert(!choices.some(a => a.tile === 'm5' || a.tile === 'm0'))
})

test('a no-yaku open hand cannot ron, including when dora is present', () => {
  const game = table({ openTanyao: false })
  game.model.shoupai[0] = Majiang.Shoupai.fromString('m234p345s4555,p6-78')
  game.model.shan._baopai = ['s4']
  assert(!discardBy(game, 3, 's6').some(a => a.type === 'ron'))
  game._rule['クイタンあり'] = true
  assert(discardBy(game, 3, 's6').some(a => a.type === 'ron'))
  game._neng_rong[0] = false
  assert(!discardBy(game, 3, 's6').some(a => a.type === 'ron'))
})

test('chi is left-player only, after the final draw ron can still be legal', () => {
  const game = table()
  game.model.shoupai[0] = Majiang.Shoupai.fromString('m12456789p123s44')
  assert(discardBy(game, 3, 'm3').some(a => a.type === 'chi'))
  assert(!discardBy(game, 1, 'm3').some(a => a.type === 'chi'))
  game.model.shan._pai.length = 14
  const choices = discardBy(game, 3, 'm3')
  assert(choices.some(a => a.type === 'ron'))
  assert(!choices.some(a => ['chi', 'pon', 'kan'].includes(a.type)))
})

test('riichi, passing a possible win and the 1,000-point requirement', () => {
  const game = table()
  game.model.lunban = 0
  game.model.shoupai[0] = Majiang.Shoupai.fromString('m123456789p123s44')
  const msg = { zimo: { l: 0, p: 's4' } }
  let choices = legalActions(game, msg)
  assert(choices.some(a => a.type === 'tsumo'))
  assert(choices.some(a => a.type === 'riichi' && a.drawn && a.tile === 's4'))
  assert(choices.some(a => a.type === 'discard' && !a.drawn && a.tile === 's4'))
  game.model.defen[0] = 900
  assert(!legalActions(game, msg).some(a => a.type === 'riichi'))
  game.model.shoupai[0] = Majiang.Shoupai.fromString('m123456789p123s4*')
  choices = discardBy(game, 1, 's4')
  assert.deepEqual(choices.map(a => a.type), ['ron', 'pass'])
})

test('red fives, source seats and called riichi discards retain their identities', () => {
  const hand = Majiang.Shoupai.fromString('m12305p123s123z55m0')
  assert.equal(handTiles(hand).drawn, 'm0')
  assert.equal(handTiles(hand).tiles.filter(p => p === 'm0').length, 1)
  assert.deepEqual(meldInfo('m40-6', 0), {
    kind: 'chi', tiles: ['m4', 'm0', 'm6'], from: 3, calledIndex: 1, concealed: false, added: false,
  })
  assert.equal(meldInfo('p555=0', 3).added, true)
  assert.equal(meldInfo('m1111', 1).concealed, true)
  assert.equal(meldInfo('m5550', 2).tiles[1], 'm0')
  assert.deepEqual(riverTile('m0_*='), { tile: 'm0', riichi: true, called: true, tsumogiri: true })
})

test('double yakuman and score transfers are shown against stable physical seats', () => {
  const model = { player_id: [3, 0, 1, 2], defen: [25000, 25000, 25000, 25000] }
  const result = roundResult(model, { hule: {
    l: 2, baojia: 0, shoupai: 'm19p19s19z1234567m1',
    defen: 64000, damanguan: 2, hupai: [{ name: '国士無双十三面', fanshu: '**' }],
    fenpei: [-64000, 0, 64000, 0],
  } })
  assert.equal(result.winner, 1)
  assert.equal(result.loser, 3)
  assert.deepEqual(result.deltas, [0, 64000, 0, -64000])
  assert.deepEqual(result.yaku, [{ name: '国士無双十三面', han: 0, yakuman: 2 }])
  assert.equal(result.hand.at(-1), 'm1')
})

test('preset switches are carried into the adjudicator', () => {
  const { _rule: rule } = table({ length: 'south', redFives: false, doubleRon: false, ippatsu: false, uraDora: false, kiriage: true })
  assert.deepEqual(rule['赤牌'], { m: 0, p: 0, s: 0 })
  assert.equal(rule['場数'], 2)
  assert.equal(rule['最大同時和了数'], 1)
  assert.equal(rule['一発あり'], false)
  assert.equal(rule['裏ドラあり'], false)
  assert.equal(rule['切り上げ満貫あり'], true)
})

function endOfEastHand(options, hand, scores, dealerRepeats = false, abortive = false) {
  const game = table(options)
  game.model.jushu = hand - 1
  game.model.player_id = [0, 1, 2, 3].map(seat => (seat + hand - 1) % 4)
  game.model.defen = [...scores]
  game._lianzhuang = dealerRepeats
  game._no_game = abortive
  game.last()
  return game._status
}

test('bust ends a match only below zero, and disabling it allows a riichi loan', () => {
  const belowZero = [35000, 35000, 30100, -100]
  assert.equal(endOfEastHand({}, 1, belowZero), 'jieju')
  assert.equal(endOfEastHand({ bustEnd: false }, 1, belowZero), 'qipai')
  assert.equal(endOfEastHand({}, 1, [35000, 35000, 30000, 0]), 'qipai')

  const game = table({ bustEnd: false })
  game.model.lunban = 0
  game.model.defen[0] = 900
  game.model.shoupai[0] = Majiang.Shoupai.fromString('m123456789p123s44')
  assert(legalActions(game, { zimo: { l: 0, p: 's4' } }).some(a => a.type === 'riichi'))
})

test('agari-yame requires the repeating final dealer to rank first with 30,000 or more', () => {
  const leadingDealer = [23000, 23000, 24000, 30000]
  assert.equal(endOfEastHand({}, 4, leadingDealer, true), 'jieju')
  assert.equal(endOfEastHand({ agariYame: false }, 4, leadingDealer, true), 'qipai')
  assert.equal(endOfEastHand({}, 4, leadingDealer, true, true), 'qipai')
  assert.equal(endOfEastHand({}, 4, [24500, 23500, 23000, 29000], true), 'qipai')
  // Earlier seats in the original dealer order win tied scores.
  assert.equal(endOfEastHand({}, 4, [30000, 20000, 20000, 30000], true), 'qipai')
})

test('passing a legal ron blocks further ron until a discard, or throughout riichi', () => {
  for (const riichi of [false, true]) {
    const game = table()
    game.model.shoupai[0] = Majiang.Shoupai.fromString('m123456789p123s4' + (riichi ? '*' : ''))
    for (const seat of [1, 2]) game.model.shoupai[seat] = Majiang.Shoupai.fromString('m123456p123456z1')
    assert(discardBy(game, 3, 's4').some(a => a.type === 'ron'))
    game._reply = [{}, {}, {}, {}]
    game.delay = () => {}
    game.reply_dapai()
    assert(!discardBy(game, 2, 's4').some(a => a.type === 'ron'))
    game.model.lunban = 0
    game.model.shoupai[0].zimo('z4')
    game.dapai('z4_')
    assert.equal(discardBy(game, 3, 's4').some(a => a.type === 'ron'), !riichi)
  }
})

test('a previous discard on one side of a two-sided wait prevents ron on both sides', () => {
  const game = table()
  game.model.lunban = 0
  game.model.shoupai[0] = Majiang.Shoupai.fromString('m123456789p34s22z7')
  game.model.he[0].dapai('p2')
  game.dapai('z7_')
  for (const tile of ['p2', 'p5']) {
    assert(!discardBy(game, 3, tile).some(action => action.type === 'ron'))
  }
})

test('triple ron on an added kan also observes the triple-ron draw rule', () => {
  const game = table()
  game.model.lunban = 0
  game._status = 'gang'
  game._gang = 's333=3'
  for (const seat of [1, 2, 3]) {
    game.model.shoupai[seat] = Majiang.Shoupai.fromString('m123456p234s12z44')
  }
  game._reply = [{}, { hule: '-' }, { hule: '-' }, { hule: '-' }]
  game.reply_gang()
  assert.equal(game._paipu.log[0].at(-1).pingju.name, '三家和')
})

test('hand disclosure follows the reason the hand ended, including against a losing riichi', () => {
  const game = table()
  game.model.player_id.splice(0, 4, 2, 3, 0, 1)
  game.model.shoupai[1] = Majiang.Shoupai.fromString('m3344p33088s1188*')
  const winner = 'm123456789p123s44'
  const result = roundResult(game.model, { hule: {
    l: 2, baojia: 1, shoupai: winner, defen: 2600, fu: 40, fanshu: 2, hupai: [{ name: '一気通貫', fanshu: 2 }],
    fenpei: [0, -2600, 2600, 0],
  } })
  assert.equal(result.winner, 0)
  assert.equal(result.loser, 3)
  assert.equal(result.hand.length, 14)
  assert.deepEqual(result.revealed, [])
  const publicTable = visibleTable(game, game.model)
  assert(publicTable.players[3].riichi)
  assert(publicTable.players.every(p => !('hand' in p) && !('drawn' in p)))
  const hands = ['', game.model.shoupai[1].toString(), '', 'm123456789p123s4']
  const draw = name => roundResult(game.model, { pingju: { name, shoupai: hands, fenpei: [0,0,0,0] } })
  assert.deepEqual(draw('荒牌平局').revealed.map(p => p.id), [3, 1])
  assert.deepEqual(draw('流し満貫').revealed, [])
})

test('discard previews retain a dead seven-pairs wait and count called red tiles once', () => {
  const game = table()
  game.model.shoupai[0] = Majiang.Shoupai.fromString('m3344p33088s1188z7')
  const visible = visibleTable(game, game.model)
  visible.dora = []
  visible.players[1].melds = [{tiles:['p5', 'p5', 'p5']}]
  visible.players[0].discards = [{tile:'p5', called:true}]
  const previews = discardPreviews(game, visible, [{type:'discard',tile:'z7'}])
  assert.deepEqual(previews.z7, {furiten:true, waits:[{tile:'p5', remaining:0, ronYaku:true}]})
  assert.deepEqual(Object.keys(previews), ['z7'])
})

test('open hand previews compare legal discards without a riichi declaration', () => {
  const game = table()
  game.model.shoupai[0] = Majiang.Shoupai.fromString('m123p456s45z22s7,z666-')
  const state = visibleTable(game, game.model)
  const previews = discardPreviews(game, state, ['s7', 's4'].map(tile => ({type:'discard',tile})))
  assert.deepEqual(previews.s7.waits.map(w => w.tile), ['s3', 's6'])
  assert.deepEqual(previews.s4.waits.map(w => w.tile), ['s6'])
  assert(previews.s7.waits.every(w => w.ronYaku))
  game.model.shoupai[0] = Majiang.Shoupai.fromString('m123p456s45z22s7,m999-')
  assert(discardPreviews(game, visibleTable(game,game.model), [{type:'discard', tile:'s7'}])
    .s7.waits.every(w => !w.ronYaku))
})

test('a passed ron labels only a settled waiting hand, and only riichi carries it through the next discard', () => {
  for (const riichi of [false, true]) {
    const game = table()
    const view = () => visibleTable(game, game.model)
    game.model.shoupai[0] = Majiang.Shoupai.fromString('m123456789p34s22' + (riichi ? '*' : ''))
    for (const seat of [1, 2]) game.model.shoupai[seat] = Majiang.Shoupai.fromString('m123456s123456z1')
    assert(discardBy(game, 3, 'p2').some(a => a.type === 'ron'))
    assert.equal(view().furiten, false, 'no pass has been made yet')
    game.delay = () => {}
    game._reply = [{}, {}, {}, {}]
    game.reply_dapai()
    assert.equal(view().furitenReason, riichi ? '立直後フリテン' : '同巡フリテン')
    assert(!discardBy(game, 1, 'p5').some(a => a.type === 'ron'), 'all waits are blocked')

    game.model.lunban = 0
    game._status = 'zimo'
    const hand = game.model.shoupai[0]
    hand.zimo('z4')
    const actions = legalActions(game, { zimo: { l: 0, p: 'z4' } })
    assert.equal(view().furiten, false, 'a 14-tile hand must not inherit the previous ron warning')
    assert.equal(discardPreviews(game, view(), actions).z4.furiten, riichi)
    game.dapai('z4_')
    assert.equal(view().furitenReason, riichi ? '立直後フリテン' : null)
    assert.equal(discardBy(game, 1, 'p5').some(a => a.type === 'ron'), !riichi)
  }
})

test('changing a two-sided wait clears own-discard furiten, including a red five that was subsequently called', () => {
  const game = table()
  game.model.player_id.splice(0, 4, 2, 3, 0, 1)
  const seat = 2
  const view = () => visibleTable(game, game.model)
  game.model.lunban = seat
  game.model.he[seat].dapai('p0_').fulou('p40-6')
  game.model.he[3].dapai('p2')
  game.model.shoupai[seat] = Majiang.Shoupai.fromString('m123456789p34s22z7')
  game.dapai('z7_')
  assert.deepEqual(view().waits, ['p2','p5'])
  assert.equal(view().furitenReason, '捨て牌フリテン')
  game.model.shoupai[seat].zimo('p1')
  const options = discardPreviews(game, view(), legalActions(game, { zimo:{ l:seat,p:'p1' } }))
  assert.equal(options.p1.furiten, true)
  assert.deepEqual(options.p4.waits.map(w => w.tile), ['p2'])
  assert.equal(options.p4.furiten, false, 'an opponent’s p2 does not count as an own discard')
  game.dapai('p4')
  assert.equal(view().furiten, false)
})

test('a no-yaku side of an open wait causes temporary furiten only after it passes', () => {
  const game = table({ openTanyao: true })
  const view = () => visibleTable(game, game.model)
  game.model.shoupai[0] = Majiang.Shoupai.fromString('m234p23466s23,m4-56')
  for (const seat of [1, 2]) game.model.shoupai[seat] = Majiang.Shoupai.fromString('m123456p123456z1')
  assert(!discardBy(game, 3, 's1').some(a => a.type === 'ron'))
  assert.equal(view().furiten, false, 'no-yaku and furiten are separate')
  assert(discardBy(game, 3, 's4').some(a => a.type === 'ron'))
  discardBy(game, 3, 's1')
  game.delay = () => {}
  game._reply = [{}, {}, {}, {}]
  game.reply_dapai()
  assert.equal(view().furitenReason, '同巡フリテン')
  assert(!discardBy(game, 2, 's4').some(a => a.type === 'ron'))
})

test('furiten allows tsumo, and discarding the winning tile predicts own-discard furiten', () => {
  const game = table()
  const view = () => visibleTable(game, game.model)
  game.model.lunban = 0
  game._status = 'zimo'
  game._neng_rong[0] = false
  game.model.shoupai[0] = Majiang.Shoupai.fromString('m123456789p34s22p2')
  const actions = legalActions(game, {zimo:{l:0,p:'p2'}})
  assert(actions.some(a => a.type === 'tsumo'))
  assert.equal(view().furiten, false)
  assert.equal(discardPreviews(game, view(), actions).p2.furiten, true)
  game.dapai('p2_')
  assert.equal(view().furitenReason, '捨て牌フリテン')
  game._status = 'pingju'
  assert.equal(view().furiten, false)
})

test('declaring riichi clears a previous temporary pass unless the declaration discard leaves own-discard furiten', () => {
  const game = table()
  game.model.lunban = 0
  game.model.shoupai[0] = Majiang.Shoupai.fromString('m123456789p34s22z4')
  game._neng_rong[0] = false
  const actions = legalActions(game, { zimo: { l: 0, p: 'z4' } })
  const declaration = actions.find(a => a.type === 'riichi' && a.tile === 'z4')
  assert(declaration)
  assert.equal(discardPreviews(game, visibleTable(game, game.model), actions).z4.furiten, false)
  game.dapai(declaration.reply.dapai)
  assert(game.model.shoupai[0].lizhi)
  assert.equal(visibleTable(game, game.model).furiten, false)
  assert(discardBy(game, 1, 'p5').some(a => a.type === 'ron'))
})

test('the thirteen-sided kokushi wait uses the entire personal river for furiten', () => {
  const game = table()
  game.model.lunban = 0
  game.model.shoupai[0] = Majiang.Shoupai.fromString('m19p19s19z1234567s2')
  game.model.he[0].dapai('z7')
  const actions = legalActions(game, { zimo: { l: 0, p: 's2' } })
  const hint = discardPreviews(game, visibleTable(game, game.model), actions).s2
  assert.equal(hint.furiten, true)
  assert.equal(hint.waits.length, 13)
  game.dapai('s2_')
  assert.equal(visibleTable(game, game.model).furitenReason, '捨て牌フリテン')
  assert(!discardBy(game, 3, 'm1').some(a => a.type === 'ron'))
})
