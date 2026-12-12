import Majiang from '@kobalab/majiang-core'
import ComputerPlayer from '@kobalab/majiang-ai'
import { DEFAULT_RULES, coreRuleOptions } from './rules.js'
import { legalActions } from './actions.js'
import { discardPreviews, meldInfo, roundResult, visibleTable } from './presentation.js'

const DEFAULT_NAMES = ['あなた', '下家', '対面', '上家']
const SAVE_VERSION = 1

function eventFor(model, msg) {
  const [key, data] = Object.entries(msg)[0]
  const player = model.player_id[data.l]
  switch (key) {
    case 'qipai': return { type: 'deal' }
    case 'zimo': case 'gangzimo':
      return player === 0 ? { type: 'draw', player, tile: data.p } : { type: 'draw', player }
    case 'dapai': return { type: data.p.includes('*') ? 'riichi' : 'discard', player, tile: data.p.slice(0, 2) }
    case 'fulou': return { type: meldInfo(data.m, player).kind, player }
    case 'gang': return { type: 'kan', player }
    case 'kaigang': return { type: 'dora', tile: data.baopai }
    case 'hule': return { type: data.baojia == null ? 'tsumo' : 'ron', player }
    case 'pingju': return { type: 'drawGame' }
    case 'jieju': return { type: 'end' }
    default: throw new Error('Unexpected game event: ' + key)
  }
}

function snapshotRound(game, wall) {
  const { zhuangfeng, jushu, changbang, lizhibang, defen } = game.model
  return {
    zhuangfeng, jushu, changbang, lizhibang, defen: [...defen], maxHand: game._max_jushu,
    wall: [...wall._pai],
  }
}

function readCheckpoint(saved) {
  if (saved?.version !== SAVE_VERSION || !Array.isArray(saved.names) || saved.names.length !== 4
    || !saved.names.every(name => typeof name === 'string') || !Number.isInteger(saved.firstDealer)
    || saved.firstDealer < 0 || saved.firstDealer > 3 || !Array.isArray(saved.decisions)
    || saved.decisions.length > 200 || !saved.decisions.every(n => Number.isInteger(n) && n >= 0)) return null

  // Earlier v1 saves used the core's enabled defaults for both match-ending rules.
  const rules = { bustEnd: DEFAULT_RULES.bustEnd, agariYame: DEFAULT_RULES.agariYame, ...saved.rules }
  if (!['east', 'south', 'single'].includes(rules.length)
    || Object.keys(DEFAULT_RULES).some(key => key !== 'length' && typeof rules[key] !== 'boolean')) return null

  const r = saved.round
  if (!r || !Array.isArray(r.wall) || r.wall.length !== 136 || !Array.isArray(r.defen)
    || r.defen.length !== 4 || ![r.zhuangfeng, r.jushu, r.changbang, r.lizhibang, r.maxHand,
      ...r.defen].every(Number.isInteger) || r.zhuangfeng < 0 || r.zhuangfeng > 3
    || r.jushu < 0 || r.jushu > 3 || r.changbang < 0 || r.lizhibang < 0
    || r.defen.reduce((sum, n) => sum + n, 0) + r.lizhibang * 1000 !== 100000) return null

  const wall = new Majiang.Shan(Majiang.rule(coreRuleOptions(rules)))
  return [...r.wall].sort().join() === [...wall._pai].sort().join() ? { ...saved, rules } : null
}

function restoreRound(game, wall, saved) {
  const { zhuangfeng, jushu, changbang, lizhibang, defen } = saved
  Object.assign(game.model, { zhuangfeng, jushu, changbang, lizhibang, defen: [...defen] })
  game._max_jushu = saved.maxHand
  wall._pai = [...saved.wall]
  wall._baopai = [wall._pai[4]]
  wall._fubaopai = game._rule['裏ドラあり'] ? [wall._pai[9]] : null
}

export class TableGame extends Majiang.Game {
  qipai() {
    const wall = new Majiang.Shan(this._rule)
    this.onDeal(wall)
    super.qipai(wall)
  }

  hule() {
    // Apply the table's triple-ron draw rule when all three players rob an added
    // kan as well. The upstream discard path already handles ordinary triple ron.
    if (this._status === 'gang' && this._rule['最大同時和了数'] === 2 && this._hule.length === 3) {
      const hands = this.model.shoupai.map((hand, seat) => this._hule.includes(seat) ? hand.toString() : '')
      return this.pingju('三家和', hands)
    }
    super.hule()
  }

  last() {
    // A practice hand ends on an exhaustive or abortive draw as well as a win.
    if (this._rule['場数'] === 0) return this.jieju()
    super.last()
  }
}

export function createLocalMatch(options = {}, publish = () => {}, save = () => {}) {
  const previous = readCheckpoint(options.resume)
  const rules = { ...DEFAULT_RULES, ...(previous?.rules || options.rules) }
  const names = [...(previous?.names || options.names || DEFAULT_NAMES)]
  const firstDealer = previous?.firstDealer ?? options.firstDealer ?? Math.floor(Math.random() * 4)
  const history = []
  const replay = [...(previous?.decisions || [])]
  let round = null
  let pending = []
  let callback = null
  let current = null
  let started = false
  let disposed = false
  let dealTimer
  let sequence = 0
  let speed = options.speedMs ?? 210
  let restoring = Boolean(previous)
  let result = null
  let standings = null

  const human = { action: receive }
  const game = new TableGame([human, ...Array.from({ length: 3 }, () => new ComputerPlayer())],
    () => {}, Majiang.rule(coreRuleOptions(rules)), 'リーチ麻雀')
  game.model.player = names
  game.onDeal = wall => {
    if (!round && previous) restoreRound(game, wall, previous.round)
    round = snapshotRound(game, wall)
    history.length = 0
    result = null
    standings = null
    if (!restoring) checkpoint()
  }

  function checkpoint() {
    if (disposed || !round) return
    save({ version: SAVE_VERSION, rules, names, firstDealer, round, decisions: [...history] })
  }

  function accept(index) {
    if (!callback || !pending[index]) return false
    const reply = pending[index].reply
    const done = callback
    history.push(index)
    callback = null
    pending = []
    if (!restoring) {
      checkpoint()
      current = { ...current, actions: [] }
      publish(current)
    }
    done(reply)
    return true
  }

  function receive(msg, done) {
    if (disposed) return
    if (msg.kaiju) return done()
    const event = { seq: ++sequence, ...eventFor(game.model, msg) }
    if (msg.hule || msg.pingju) result = roundResult(game.model, msg)
    if (msg.jieju) {
      standings = msg.jieju.rank.map((rank, id) => ({
        id, rank, score: msg.jieju.defen[id], points: Number(msg.jieju.point[id]),
      })).sort((a, b) => a.rank - b.rank)
    }
    const choices = done ? legalActions(game, msg) : []
    const forcedDiscard = choices.length === 1 && choices[0].type === 'discard'
      && game.model.shoupai[game.model.player_id.indexOf(0)].lizhi
    if (done) {
      callback = null
      pending = []
      if (choices.length && !forcedDiscard) {
        callback = done
        pending = choices.map((choice, index) => ({ ...choice, id: sequence + '-' + index }))
      }
    }
    if (restoring && callback && replay.length) {
      if (accept(replay.shift())) return
      replay.length = 0
    }
    if (restoring && (callback || standings)) {
      restoring = false
      game.dwell = speed
      if (!standings) checkpoint()
    }
    if (!restoring) {
      const table = visibleTable(game, round)
      current = {
        ...table, previews: discardPreviews(game, table, pending), event, result, rules,
        phase: standings ? 'finished' : result ? 'result' : 'playing',
        actions: pending.map(({ reply, ...action }) => action), standings,
      }
      if (standings) save(null)
      publish(current)
    }
    // Hold the first draw until the opening has been shown. Never delay
    // replay of a checkpoint or let a CPU discard behind the lineup.
    if (msg.qipai && !restoring && options.dealMs > 0) dealTimer = setTimeout(done, options.dealMs)
    else if (forcedDiscard) done(choices[0].reply)
    else if (done && choices.length === 0) done()
  }

  return {
    start() {
      if (started || disposed) return
      started = true
      game.dwell = restoring ? 0 : speed
      game.kaiju(firstDealer)
    },
    act(id) {
      if (disposed) return false
      return accept(pending.findIndex(action => action.id === id))
    },
    setSpeed(ms) {
      if (!Number.isFinite(ms) || ms < 0) return
      speed = ms
      if (!restoring) game.dwell = speed
    },
    dispose() {
      disposed = true
      pending = []
      callback = null
      clearTimeout(dealTimer)
      game.stop()
    },
  }
}
