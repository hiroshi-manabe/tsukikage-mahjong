import { icon } from './icons.js';
import { guideHTML } from './guide.js';
import { tile } from './tiles.js';
import { escape, format, lengths, meldHTML, portrait, roundName, switchRow } from './table.js';

const ruleFields = [
  ['redFives', '赤ドラ', '萬子・筒子・索子に各1枚'],
  ['openTanyao', '喰いタン', '鳴いた手でも断么九が成立'],
  ['doubleRon', 'ダブロン', 'ありは三家和で流局、なしは頭ハネ'],
  ['ippatsu', '一発', '立直後、鳴きのない一巡以内の和了で1翻'],
  ['uraDora', '裏ドラ', '立直で和了したときに表示'],
  ['kiriage', '切り上げ満貫', '30符4翻・60符3翻を満貫にする'],
];

export const dialogTitles = {
  yaku: '役一覧',
  help: '遊び方',
  settings: '環境設定',
  new: '新しい対局',
  rules: '卓のルール',
  result: '局の結果',
  final: '対局結果',
  credits: 'クレジット',
  error: '対局を再開',
};

function rulesTable(rules) {
  const rows = [
    ['対局形式', lengths[rules.length]],
    ['配給原点 / 返し点', '25,000点 / 30,000点'],
    ['順位ウマ', '10・20'],
    ['食い替え', '現物・筋ともに禁止'],
    ...ruleFields.map(([key, label]) => [label, rules[key] ? 'あり' : 'なし']),
    ['連荘', rules.length === 'single' ? 'なし（一局で終了）' : '親の和了・流局聴牌'],
    ['飛び終了', '0点未満で終了'],
    ['カンドラ', 'あり（明槓は後乗せ）'],
    ['立直後の暗槓', 'ツモ牌を使い、待ちが変わらないときに可'],
    ['槍槓', '加槓に対して可'],
    ['役満', '複合・ダブル役満・数え役満あり'],
    ['包（責任払い）', '大三元・大四喜に適用'],
    ['延長', rules.length === 'single' ? 'なし' : '首位が30,000点未満のとき、次の一風まで'],
  ];
  return `<dl class="rule-table">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
}

function newGame(rules, replacing) {
  return `<form id="new-form"><fieldset><legend>対局形式</legend><div class="length-options">${Object.entries(
    lengths,
  )
    .map(
      ([key, label]) =>
        `<label><input type="radio" name="length" value="${key}" ${key === rules.length ? 'checked' : ''}><span>${label}</span></label>`,
    )
    .join('')}</div></fieldset>
    <fieldset><legend>採用ルール</legend>${ruleFields.map(([key, label, desc]) => `<label class="switch-row"><span>${label}<small>${desc}</small></span><input name="${key}" type="checkbox" class="rule-check" ${rules[key] ? 'checked' : ''}></label>`).join('')}</fieldset>
    ${replacing ? '<p class="form-note">開始すると、現在の対局を終了します。</p>' : ''}
    <button type="submit" class="btn gold-btn">${icon('circle-play')}このルールで開始</button></form>`;
}

function settings(p) {
  return `<div class="settings-list">
    ${switchRow('voice', '日本語の発声', p.voice, 'チー・ポン・カン・立直・ロン・ツモ')}
    ${switchRow('effects', '打牌音・卓上音', p.effects)}
    <label class="volume-label"><span>音量</span><input aria-label="音量" type="range" data-volume min="0" max="100" value="${Math.round(p.volume * 100)}"><output>${Math.round(p.volume * 100)}%</output></label>
    ${switchRow('confirm', '打牌を確認', p.confirm, '選んだ牌をもう一度押すと打牌')}
    ${switchRow('showHints', '向聴数・待ち牌を表示', p.showHints)}
    ${switchRow('shadeDiscards', 'ツモ切りを暗く表示', p.shadeDiscards, '手出しとツモ切りを河で見分ける')}
    </div><p class="form-note">設定と進行中の対局は、このブラウザに自動保存されます。</p>`;
}

function winLimit(result, rules) {
  if (result.yakuman) return result.yakuman === 1 ? '役満' : result.yakuman + '倍役満';
  if (result.han >= 13) return '数え役満';
  if (result.han >= 11) return '三倍満';
  if (result.han >= 8) return '倍満';
  if (result.han >= 6) return '跳満';
  if (result.han >= 5 || result.fu * 2 ** (result.han + 2) >= (rules.kiriage ? 1920 : 2000)) return '満貫';
  return '';
}

function faceRow(tiles, melds, id, separate = false) {
  return `<div class="win-hand">${tiles.map((v, i) => tile(v, { size: 'mini', classes: separate && i === tiles.length - 1 ? 'winning-tile' : '' })).join('')}${melds.map((m) => meldHTML(m, id)).join('')}</div>`;
}

function resultHTML(s, rules) {
  const r = s.result;
  if (!r) return '';
  const isWin = r.kind !== 'draw';
  const changes = s.players
    .map((p) => {
      const change = r.deltas[p.id];
      return `<div class="delta"><span>${escape(p.name)}</span><strong class="${change > 0 ? 'gain' : change < 0 ? 'loss' : ''}">${change > 0 ? '+' : ''}${format(change)}</strong><small>${format(p.score + change)} 点</small></div>`;
    })
    .join('');
  const next = s.actions.find((a) => a.type === 'next');
  return `<div class="result-heading"><span class="overline">${roundName(s)} · ${s.honba} 本場</span><h3>${isWin ? escape(s.players[r.winner].name) + 'の' : ''}${escape(r.title)}</h3>
    ${isWin ? `<p>${r.kind === 'ron' ? '放銃　' + escape(s.players[r.loser].name) : 'ツモ和了'}</p>` : ''}</div>
    ${
      isWin
        ? `${faceRow(r.hand, r.melds, r.winner, true)}<div class="result-dora"><span>ドラ表示</span>${s.dora.map((v) => tile(v, { size: 'mini' })).join('')}${r.uraDora.length ? '<span>裏ドラ表示</span>' + r.uraDora.map((v) => tile(v, { size: 'mini' })).join('') : ''}</div>
      <dl class="rule-table yaku-lines">${r.yaku.map((y) => `<div><dt>${escape(y.name)}</dt><dd>${y.yakuman ? (y.yakuman > 1 ? y.yakuman + '倍' : '') + '役満' : y.han + ' 翻'}</dd></div>`).join('')}</dl>
      <div class="total"><span>${r.yakuman ? '' : (r.fu ? r.fu + '符 ' : '') + r.han + '翻 '}${winLimit(r, rules)}</span><strong>${format(r.points)} <small>点</small></strong></div>`
        : r.revealed
            .map(
              (p) =>
                `<div class="reveal"><b>${escape(s.players[p.id].name)}</b>${r.title === '流局' ? '　聴牌' : ''}${faceRow(p.hand, p.melds, p.id)}</div>`,
            )
            .join('')
    }
    <div class="deltas">${changes}</div>${next ? `<button class="btn gold-btn" data-action="${escape(next.id)}">${icon('chevron-right')}次へ</button>` : ''}`;
}

function finalHTML(s) {
  return `<div class="result-heading"><span class="overline">MATCH RESULT</span><h3>あなたは ${s.standings.find((p) => p.id === 0).rank} 位</h3></div>
    <div class="standings">${s.standings.map((p) => `<div class="standing ${p.id === 0 ? 'self' : ''}"><b>${p.rank}<small> 位</small></b>${portrait(p.id)}<span>${escape(s.players[p.id].name)}<small>${format(p.score)} 点</small></span><strong>${p.points > 0 ? '+' : ''}${p.points.toFixed(1)}</strong></div>`).join('')}</div>
    <button data-cmd="new" class="btn gold-btn">${icon('plus')}新しい対局</button>`;
}

export function dialogBody(name, { state, rules, prefs, group }) {
  if (name === 'yaku' || name === 'help') return guideHTML(name, group);
  if (name === 'rules') return rulesTable(rules);
  if (name === 'new') return newGame(rules, state?.phase === 'playing' || state?.phase === 'result');
  if (name === 'settings') return settings(prefs);
  if (name === 'result') return resultHTML(state, rules);
  if (name === 'final') return finalHTML(state);
  if (name === 'error')
    return '<p>対局データを読み込めませんでした。ページを再読み込みして再開するか、新しい対局を開始してください。</p><button data-cmd="reload" class="btn">再読み込み</button> <button data-cmd="new" class="btn gold-btn">新しい対局</button>';
  return `<p class="credit-brand">月影麻雀</p><p>対局エンジン・思考ルーチン　電脳麻将 / Satoshi Kobayashi<br>牌画　FluffyStuff「Riichi Mahjong Tiles」<br>アイコン　Lucide<br>卓の風景・肖像　ImageGen</p><p>音声合成　<a href="https://voicevox.hiroshiba.jp/nemo/" target="_blank" rel="noreferrer">VOICEVOX Nemo</a></p><div class="credit-links"><a href="https://github.com/hiroshi-manabe/tsukikage-mahjong" target="_blank" rel="noreferrer">GitHubでソースを見る</a><a href="https://github.com/hiroshi-manabe/tsukikage-mahjong/tree/main/third_party" target="_blank" rel="noreferrer">ライセンス・素材の詳細</a></div>`;
}

export function readRules(form) {
  const data = new FormData(form);
  return {
    length: data.get('length'),
    ...Object.fromEntries(ruleFields.map(([key]) => [key, data.has(key)])),
  };
}
