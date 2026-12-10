import { icon } from './icons.js';
import { lengths, roundName } from './table.js';

const rooms = [
  { key: 'single', description: '和了または流局で終了', span: '一局限り' },
  { key: 'east', description: '東場を一巡する短期戦', span: '基本四局' },
  { key: 'south', description: '東場・南場を通して打つ', span: '基本八局' },
];

function checkpointLabel(checkpoint) {
  const r = checkpoint?.round;
  if (!r || !Number.isInteger(r.jushu) || !Number.isInteger(r.zhuangfeng)) return '';
  const wind = ['東', '南', '西', '北'][r.zhuangfeng];
  if (!wind || r.jushu < 0 || r.jushu > 3) return '';
  const hand = roundName({ roundWind: wind, handNumber: r.jushu + 1 });
  return `${lengths[checkpoint.rules?.length] || '対局'}　${hand}　${Number(r.changbang) || 0}本場`;
}

function toolsHTML() {
  return `<div class="salon-tools"><button class="salon-tool" data-cmd="mute" aria-label="音声"></button><button class="salon-tool" data-cmd="settings" aria-label="環境設定" title="環境設定">${icon('settings')}</button></div>`;
}

function goldButton(cmd, label) {
  return `<button class="salon-gold" data-cmd="${cmd}"><i class="button-flower" aria-hidden="true">✥</i><span>${label}</span><i class="button-flower" aria-hidden="true">✥</i></button>`;
}

export function titleHTML(checkpoint, hasFinal) {
  return `<div class="title-stage">
    <div class="title-landscape" aria-hidden="true"><div class="drifting-leaves"><i></i><i></i><i></i></div></div>
    <div class="salon-frame" aria-hidden="true"></div>
    <div class="title-main">
      <div class="title-wordmark">
        <p class="wordmark-kicker"><i></i>四人打ちリーチ麻雀<i></i></p>
        <h1 aria-label="月影麻雀"><span>月影</span><span>麻雀</span></h1>
        <p class="wordmark-reading" lang="en">Tsukikage Mahjong</p>
      </div>
      <div class="title-play">
        ${goldButton(checkpoint ? 'resume' : 'choose', checkpoint ? 'つづきから' : '対局をはじめる')}
        ${checkpoint ? `<p class="resume-round">${checkpointLabel(checkpoint)}</p><button class="another-table" data-cmd="choose">${icon('layers')} 別の卓を選ぶ</button>` : ''}
      </div>
      <div class="title-library"><button data-cmd="help">${icon('circle-help')}遊び方</button><i></i><button data-cmd="yaku">${icon('book-open')}役一覧</button>${hasFinal ? `<i></i><button data-cmd="last-result">${icon('history')}前回の成績</button>` : ''}</div>
    </div>
    <div class="title-tools">${toolsHTML()}</div>
    <div class="salon-sign" aria-label="席主　紅狐"><span>席主</span><b>紅狐</b></div>
    <button class="foyer-credits" data-cmd="credits">クレジット</button>
  </div>`;
}

export function ruleSummary(rules) {
  return [
    rules.redFives ? '赤あり' : '赤なし',
    rules.openTanyao ? '喰いタンあり' : '喰いタンなし',
    rules.doubleRon ? 'ダブロンあり' : '頭ハネ',
  ].join(' ・ ');
}

export function selectionHTML(rules) {
  return `<div class="selection-stage">
    <div class="salon-frame" aria-hidden="true"></div>
    <div class="selection-bar"><button class="salon-back" data-cmd="title">${icon('door-open')}タイトルへ</button>${toolsHTML()}</div>
    <div class="selection-inner">
      <header class="selection-heading"><p class="wordmark-kicker"><i></i>四人打ち・CPU対局<i></i></p><h1 tabindex="-1">卓を選ぶ</h1></header>
      <fieldset class="room-cards"><legend class="sr-only">対局形式</legend>${rooms
        .map(
          ({ key, description, span }) => `<label class="room-card">
        <input type="radio" name="length" value="${key}" aria-label="${lengths[key]}" ${rules.length === key ? 'checked' : ''}>
        <span class="room-card-face">
          <span class="room-art room-art-${key}"></span>
          <span class="room-caption"><span class="room-span">${span}</span><strong>${lengths[key]}</strong><span class="room-desc">${description}</span></span>
          <span class="room-check" aria-hidden="true">${icon('check')}</span>
        </span>
      </label>`,
        )
        .join('')}</fieldset>
      <div class="seating">
        <div class="selection-rules"><button data-cmd="custom-rules">${icon('sliders-horizontal')}卓のルール</button><span id="rule-summary">${ruleSummary(rules)}</span></div>
        ${goldButton('sit', 'この卓に着く')}
      </div>
    </div>
  </div>`;
}
