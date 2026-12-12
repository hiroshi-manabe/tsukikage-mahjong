import Majiang from '@kobalab/majiang-core'

export const WINDS = ['東', '南', '西', '北']

const DRAW_NAMES = {
  '荒牌平局': '流局',
  '九種九牌': '九種九牌',
  '四風連打': '四風連打',
  '四家立直': '四家立直',
  '四開槓': '四槓散了',
  '三家和': '三家和',
  '流し満貫': '流し満貫',
}

// toString retains the draw as the last tile even if the hand contains a duplicate.
export function handTiles(hand) {
  const concealed = hand.toString().split(',')[0]
  const tiles = Array.from(concealed.matchAll(/([mpsz])(\d+)/g))
    .flatMap(([, suit, ranks]) => [...ranks].map(rank => suit + rank))
  const drawn = hand._zimo?.length === 2 ? tiles.pop() : null
  return { tiles, drawn }
}

export function meldInfo(code, ownerId) {
  const suit = code[0]
  const digits = code.match(/\d/g)
  const source = code.match(/[+=-]/)?.[0]
  const kind = digits.length === 4 ? 'kan'
    : new Set(digits.map(n => n === '0' ? '5' : n)).size === 1 ? 'pon' : 'chi'
  // The two middle tiles of an ankan are face-up. Show its red five there.
  if (kind === 'kan' && !source && digits.includes('0')) {
    digits.splice(digits.indexOf('0'), 1)
    digits.splice(1, 0, '0')
  }
  const calledIndex = source ? code.indexOf(source) - 2 : -1
  const from = source ? (ownerId + { '+': 1, '=': 2, '-': 3 }[source]) % 4 : null
  return {
    kind, tiles: digits.map(n => suit + n), calledIndex, from, concealed: !source,
    added: /[+=-]\d$/.test(code) && kind === 'kan',
  }
}

export function riverTile(code) {
  return {
    tile: code.slice(0, 2), called: /[+=-]$/.test(code),
    tsumogiri: code.includes('_'), riichi: code.includes('*'),
  }
}

function orderedDeltas(model, deltas) {
  return model.defen.map((_, id) => deltas[model.player_id.indexOf(id)])
}

export function roundResult(model, msg) {
  const result = {
    yaku: [], fu: 0, han: 0, yakuman: 0, points: 0, hand: [], melds: [], uraDora: [], revealed: [],
  }
  if (msg.pingju) {
    const draw = msg.pingju
    return {
      ...result, kind: 'draw', title: DRAW_NAMES[draw.name] || draw.name,
      deltas: orderedDeltas(model, draw.fenpei),
      // Nagashi mangan settles from the rivers. The core also records each tenpai
      // hand for its internal draw procedure, but those are not public evidence.
      revealed: draw.name === '流し満貫' ? [] : draw.shoupai.flatMap((code, seat) => {
        if (!code) return []
        const hand = Majiang.Shoupai.fromString(code)
        const { tiles, drawn } = handTiles(hand)
        const id = model.player_id[seat]
        return [{ id, hand: drawn ? [...tiles, drawn] : tiles, melds: hand._fulou.map(m => meldInfo(m, id)) }]
      }),
    }
  }

  const score = msg.hule
  const selfDraw = score.baojia == null
  const winner = model.player_id[score.l]
  const hand = Majiang.Shoupai.fromString(score.shoupai)
  const { tiles, drawn } = handTiles(hand)
  return {
    ...result, kind: selfDraw ? 'tsumo' : 'ron', title: selfDraw ? 'ツモ' : 'ロン',
    winner, loser: selfDraw ? null : model.player_id[score.baojia],
    points: score.defen, fu: score.fu || 0, han: score.fanshu || 0, yakuman: score.damanguan || 0,
    yaku: score.hupai.map(y => ({
      name: y.name.replace(/^翻牌 /, '役牌 ').replaceAll('幺', '么'),
      han: typeof y.fanshu === 'number' ? y.fanshu : 0,
      yakuman: typeof y.fanshu === 'string' ? y.fanshu.length : 0,
    })),
    hand: drawn ? [...tiles, drawn] : tiles, melds: hand._fulou.map(m => meldInfo(m, winner)),
    uraDora: score.fubaopai || [], deltas: orderedDeltas(model, score.fenpei),
  }
}

// Only the local hand, open sets, rivers and exposed indicators contribute to counts.
export function discardPreviews(game, table, actions) {
  const previews = {}
  const legal = actions.filter(a => a.type === 'discard')
  if (!legal.length || table.shanten > 0) return previews
  const normalize = tile => tile.replace('0', '5')
  const counts = {}
  const seen = tile => { const key = normalize(tile); counts[key] = (counts[key] || 0) + 1 }
  table.hand.forEach(seen)
  if (table.drawn) seen(table.drawn)
  table.dora.forEach(seen)
  for (const player of table.players) {
    player.discards.filter(d => !d.called).forEach(d => seen(d.tile))
    player.melds.forEach(m => m.tiles.forEach(seen))
  }
  const model = game.model
  const seat = model.player_id.indexOf(0)
  const river = table.players[0].discards.map(d => normalize(d.tile))
  for (const code of new Set(legal.map(a => a.tile))) {
    const hand = model.shoupai[seat].clone().dapai(code)
    if (Majiang.Util.xiangting(hand) !== 0) continue
    const tiles = Majiang.Util.tingpai(hand)
    previews[code] = {
      furiten: (hand.lizhi && !game._neng_rong[seat]) || tiles.some(t => t === normalize(code) || river.includes(t)),
      waits: tiles.map(tile => ({
        tile, remaining: 4 - (counts[tile] || 0),
        ronYaku: Majiang.Game.allow_hule(game._rule, hand, tile + '+', model.zhuangfeng, seat, hand.lizhi, true),
      })),
    }
  }
  return previews
}

export function visibleTable(game, round) {
  const model = game.model
  const finished = game._status === 'jieju'
  const seat = model.player_id.indexOf(0)
  const humanHand = model.shoupai[seat]
  const hand = handTiles(humanHand)
  const shanten = Majiang.Util.xiangting(humanHand)
  const waits = shanten === 0 && !humanHand._zimo ? Majiang.Util.tingpai(humanHand) : []
  // _neng_rong describes ron between turns. While choosing a discard the
  // waits can change, so only the per-discard previews describe furiten.
  const canShowWait = waits.length && !['hule', 'pingju', 'jieju'].includes(game._status)
    && !(model.lunban === seat && ['fulou', 'gang'].includes(game._status))
  let furitenReason = null
  if (canShowWait && !game._neng_rong[seat]) {
    if (waits.some(tile => model.he[seat].find(tile))) furitenReason = '捨て牌フリテン'
    else furitenReason = humanHand.lizhi ? '立直後フリテン' : '同巡フリテン'
  }
  return {
    roundWind: WINDS[round.zhuangfeng], handNumber: round.jushu + 1,
    honba: round.changbang, riichiSticks: finished ? 0 : model.lizhibang, remaining: model.shan.paishu,
    turn: finished ? null : model.player_id[model.lunban] ?? null, dora: model.shan.baopai,
    hand: hand.tiles, drawn: hand.drawn, shanten, waits,
    furiten: !!furitenReason, furitenReason,
    players: model.player.map((name, id) => {
      const seat = model.player_id.indexOf(id)
      const playerHand = model.shoupai[seat]
      return {
        id, name, wind: WINDS[seat], score: model.defen[id], riichi: playerHand.lizhi,
        concealedCount: 13 - playerHand._fulou.length * 3 + (playerHand._zimo ? 1 : 0),
        melds: playerHand._fulou.map(m => meldInfo(m, id)), discards: model.he[seat]._pai.map(riverTile),
      }
    }),
  }
}
