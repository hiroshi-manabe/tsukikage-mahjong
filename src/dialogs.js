import { icon } from './icons.js';
import { guideHTML } from './guide.js';
import { finalHTML, resultHTML } from './win-show.js';
import { lengths, switchRow } from './table.js';
import { DEFAULT_RULES } from './engine/rules.js';

const ruleFields = [
  ['redFives', '赤ドラ', '萬子・筒子・索子に各1枚'],
  ['openTanyao', '喰いタン', '鳴いた手でも断么九が成立'],
  ['doubleRon', 'ダブロン', 'ありは三家和で流局、なしは頭ハネ'],
  ['ippatsu', '一発', '立直後、鳴きのない一巡以内の和了で1翻'],
  ['uraDora', '裏ドラ', '立直で和了したときに表示'],
  ['kiriage', '切り上げ満貫', '30符4翻・60符3翻を満貫にする'],
  ['bustEnd', '飛び終了', '局終了時に持ち点が0点未満なら終局。なしの場合は1,000点未満でも立直可'],
  ['agariYame', 'アガリ止め・聴牌止め', 'オーラスの親が和了または荒牌流局の聴牌で30,000点以上の首位なら終局'],
];

export const dialogTitles = {
  yaku: '役一覧',
  help: '遊び方',
  settings: '環境設定',
  'custom-rules': '卓のルール',
  replace: '進行中の対局',
  rules: '卓のルール',
  result: '局の結果',
  final: '対局結果',
  credits: 'クレジット',
  error: '対局を再開',
};

function rulesTable(settings) {
  const rules = { ...DEFAULT_RULES, ...settings };
  const ending = {
    bustEnd: rules.bustEnd ? 'あり（0点未満で終了）' : 'なし（マイナスでも続行・立直可）',
    agariYame: rules.length === 'single' ? '一局戦は連荘なし' : rules.agariYame ? 'あり（3万点以上の首位親）' : 'なし',
  };
  const rows = [
    ['対局形式', lengths[rules.length]],
    ['配給原点 / 返し点', '25,000点 / 30,000点'],
    ['順位ウマ', '10・20'],
    ['食い替え', '現物・筋ともに禁止'],
    ...ruleFields.map(([key, label]) => [label, ending[key] ?? (rules[key] ? 'あり' : 'なし')]),
    ['二翻縛り', 'なし（五本場以降も役が1翻あれば和了可。ドラは役に含めない）'],
    ['連荘', rules.length === 'single' ? 'なし（一局で終了）' : '親の和了・流局聴牌'],
    ['カンドラ', 'あり（明槓は後乗せ）'],
    ['立直後の暗槓', 'ツモ牌を使い、待ちが変わらないときに可'],
    ['槍槓', '加槓に対して可'],
    ['役満', '複合・ダブル役満・数え役満あり'],
    ['包（責任払い）', '大三元・大四喜に適用'],
    ['延長', rules.length === 'single' ? 'なし' : '首位が30,000点未満のとき、次の一風まで'],
  ];
  return `<dl class="rule-table">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
}

function ruleEditor(rules) {
  return `<form id="rule-editor" class="salon-form"><fieldset><legend>採用ルール</legend>
    ${ruleFields.map(([key, label, desc]) => `<label class="switch-row"><span>${label}<small>${desc}</small></span><input name="${key}" type="checkbox" class="rule-check" ${rules[key] ? 'checked' : ''}></label>`).join('')}
    </fieldset><button type="submit" data-cmd="apply-rules" class="btn gold-btn">このルールを使う</button></form>`;
}

function settings(p) {
  return `<div class="settings-list">
    ${switchRow('voice', '日本語の発声', p.voice, '鳴き・立直・和了・流局時の発声と、成立役の読み上げ')}
    ${switchRow('effects', '打牌音・卓上音', p.effects)}
    <label class="volume-label"><span>全体音量</span><input aria-label="全体音量" type="range" data-volume min="0" max="100" value="${Math.round(p.volume * 100)}"><output>${Math.round(p.volume * 100)}%</output></label>
    ${switchRow('music', '対局BGM', p.music, '選んだ曲を読み込んでから開局します。')}
    <label class="music-choice"><span>楽曲</span><select data-music-track>
      <option value="japanese"${p.musicTrack === 'lounge' ? '' : ' selected'}>Oboro（尺八・琴）</option>
      <option value="lounge"${p.musicTrack === 'lounge' ? ' selected' : ''}>Airport Lounge（ラウンジ）</option>
    </select></label>
    <label class="volume-label"><span>BGM音量</span><input aria-label="BGM音量" type="range" data-music-volume min="0" max="100" value="${Math.round(p.musicVolume * 100)}"><output>${Math.round(p.musicVolume * 100)}%</output></label>
    ${switchRow('confirm', '打牌を確認', p.confirm, '選んだ牌をもう一度押すと打牌')}
    ${switchRow('showHints', '向聴数・待ち牌を表示', p.showHints, '印のある牌にカーソルを合わせるか選択すると、打牌後の待ちと見えていない枚数を表示。タッチで即打牌する設定では長押し')}
    ${switchRow('shadeDiscards', 'ツモ切りを暗く表示', p.shadeDiscards, '手出しとツモ切りを河で見分ける')}
    </div><p class="form-note">設定と進行中の対局は、このブラウザに自動保存されます。</p>`;
}

export function dialogBody(name, { state, rules, prefs, group }) {
  if (name === 'yaku' || name === 'help') return guideHTML(name, group);
  if (name === 'rules') return rulesTable(rules);
  if (name === 'custom-rules') return ruleEditor(rules);
  if (name === 'replace')
    return '<p>この卓に着くと、中断中の対局は終了します。</p><div class="result-choices"><button class="btn" data-cmd="close" autofocus>卓選びに戻る</button><button class="btn gold-btn" data-cmd="replace">中断中の対局を終了して着席</button></div>';
  if (name === 'settings') return settings(prefs);
  if (name === 'result') return resultHTML(state, rules);
  if (name === 'final') return finalHTML(state);
  if (name === 'error')
    return '<p>対局データを読み込めませんでした。ページを再読み込みして再開するか、新しい対局を開始してください。</p><button data-cmd="reload" class="btn">再読み込み</button> <button data-cmd="choose" class="btn gold-btn">卓を選ぶ</button>';
  return `<p class="credit-brand">月影麻雀</p><p>対局エンジン・思考ルーチン　電脳麻将 / Satoshi Kobayashi<br>牌画　<a href="https://majandofu.com/mahjong-images" target="_blank" rel="noreferrer">麻雀豆腐</a>（萬子・字牌）、<a href="https://github.com/FluffyStuff/riichi-mahjong-tiles" target="_blank" rel="noreferrer">FluffyStuff</a>（索子・CC0）、月影麻雀（筒子）<br>アイコン　Lucide<br>卓の風景・肖像　ImageGen</p><p>音声合成　<a href="https://voicevox.hiroshiba.jp/nemo/" target="_blank" rel="noreferrer">VOICEVOX Nemo</a></p>
    <p>対局BGM<br>「Oboro」　<a href="https://peritune.com/blog/2019/04/08/oboro/" target="_blank" rel="noreferrer">PeriTune（むつき醒）</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a><br>
    「Airport Lounge」　<a href="https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100806" target="_blank" rel="noreferrer">Kevin MacLeod</a>（MP3再圧縮） · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></p>
    <div class="credit-links"><a href="https://github.com/hiroshi-manabe/tsukikage-mahjong" target="_blank" rel="noreferrer">GitHubでソースを見る</a><a href="https://github.com/hiroshi-manabe/tsukikage-mahjong/tree/main/third_party" target="_blank" rel="noreferrer">ライセンス・素材の詳細</a></div>`;
}

export function readRules(form) {
  const data = new FormData(form);
  return {
    ...Object.fromEntries(ruleFields.map(([key]) => [key, data.has(key)])),
  };
}
