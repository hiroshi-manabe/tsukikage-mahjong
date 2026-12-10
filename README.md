# 月影麻雀 · Tsukikage Mahjong

[ブラウザで遊ぶ / Play on GitHub Pages](https://hiroshi-manabe.github.io/tsukikage-mahjong/)

月明かりの卓で三人のCPUと打つ、日本語の四人打ちリーチ麻雀です。アカウント登録は不要。途中でページを閉じても、同じブラウザで次の選択から再開できます。

![月影麻雀の対局画面](docs/table.webp)

## 遊び方

- 打ちたい牌をクリックします。タッチ操作では1回目で選択、もう一度タップすると打牌します。「環境設定」でこの動作を変更できます。
- 鳴き・立直・和了が可能なときは、手牌の下にボタンが表示されます。立直を選んだら、場に切る宣言牌を選びます。
- 「鳴きなし」はチー・ポン・大明槓を見送りします。ロンは選べます。「自動和了」はツモ・ロンを自動で宣言します。
- 「役一覧」には翻数、門前条件、食い下がり、牌姿の例を収録しています。「遊び方」ではフリテンや食い替えも確認できます。
- 卓の右上の拡大ボタンで手牌と卓を画面いっぱいに表示できます。キーボードでは Tab で手牌へ移り、左右キーで牌を選び、Enter で打牌します。

## 卓のルール

初期設定は東風戦、25,000点持ち、30,000点返し、順位ウマ10・20。現物・筋の食い替えを禁止します。親の和了・流局聴牌は連荘です。和了時には手牌、役と翻、符、ドラ表示牌、得点の移動を表示します。

「新しい対局」で一局戦・東風戦・半荘戦を選択できます。赤五各1枚、喰いタン、ダブロン、一発、裏ドラ、切り上げ満貫を個別に切り替えられます。ダブロンありでは三家和は流局、ダブロンなしでは頭ハネです。一局戦は流局でもその一局で終了します。

## Development

The rules and three CPU players run in a Web Worker. The interface, tile graphics, voices and table art are served as static files. Match recovery stores the current wall and accepted choices in local browser storage and replays them to the last decision.

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

```sh
npm test
npm run build
npm run preview
```

For end-to-end play, refresh recovery, scoring, and touch controls in Chromium, Firefox, and WebKit:

```sh
npx playwright install chromium firefox webkit
npm run test:browser
```

Set `BROWSERS=webkit` to select one browser or `SMOKE_URL` to test a deployed build. The Pages workflow builds and deploys `dist/` on a push to `main`.

## Credits

- Game logic and opponents use Satoshi Kobayashi’s [majiang-core](https://github.com/kobalab/majiang-core) and [majiang-ai](https://github.com/kobalab/majiang-ai). [Dependency notices](third_party/notices.md)
- Tile faces are adapted from FluffyStuff’s public-domain artwork. [Tile credits](third_party/tiles.md)
- The four Japanese voices use **VOICEVOX Nemo**. The audio files have separate usage and redistribution terms. [Audio credits and terms](third_party/audio.md)
- The original table landscape and portraits were generated for this game. [Artwork details](docs/artwork.md)
- Rule and interface references included [Tenhou’s manual](https://tenhou.net/man/), [Majiang’s configurable rules](https://kobalab.net/majiang/rule.html), and the [Japan Professional Mahjong Association’s competition regulations](https://npm2001.com/about/regulations/).

The original game code is available under the [MIT License](LICENSE).
