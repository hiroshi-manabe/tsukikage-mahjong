# 月影麻雀 · Tsukikage Mahjong

[ブラウザで遊ぶ / Play on GitHub Pages](https://hiroshi-manabe.github.io/tsukikage-mahjong/)

席主の紅狐が迎える、月明かりの麻雀卓。三人のCPUを相手に、日本語の四人打ちリーチ麻雀を遊べます。アカウント登録は不要です。

![月明かりの下で紅狐が客を迎える月影麻雀のタイトル画面](docs/title.webp)

## 卓に着く

1. タイトルで「対局開始」を選びます。
2. ひと局だけなら「一局戦」、東場を一巡するなら「東風戦」、東場と南場を打つなら「半荘戦」を選びます。赤ドラなどの取り決めは「卓のルール」で変更できます。
3. 「この卓に着く」を選ぶと、[開局画面](docs/round.webp)に東家から順に四人の席と持ち点が並びます。「あなた」の札が付いた紅狐が自分の席です。旧版で中断した対局を再開したときは、元の席と肖像を引き継ぎます。

回線が遅いときは、ゲームの読み込み、配牌、保存した局面の復元がどこまで進んだかを画面で確認できます。卓の準備が長引いたら「タイトルに戻る」を選べます。

対局中に「卓上メニュー」から「保存してタイトルへ」を選ぶと、その卓を中断できます。ページを閉じた後も、同じブラウザのタイトルに対局形式・局・本場が表示され、「つづきから」で戻れます。「別の卓を選ぶ」では、中断中の卓を残したまま他の形式を見比べられます。

終局後は成績画面から次の卓を選べます。タイトルの「前回の成績」でも直近の順位と得点を確認できます。

## 遊び方

![月影麻雀の対局画面](docs/table.webp)

[縦画面での手牌と河を見る](docs/table-mobile.webp)

- 打ちたい牌をクリックします。タッチ操作では1回目で選択、もう一度タップすると打牌します。「環境設定」でこの動作を変更できます。
- 鳴き・立直・和了が可能なときは、手牌の近くにボタンが表示されます。複数の鳴き方があるときは牌の組み合わせを、立直のときは宣言牌を選びます。
- 卓の上の「鳴有」を押すと「鳴無」になり、チー・ポン・大明槓を見送ります。ロンやツモは引き続き選べます。「自動和了」を入れると和了を自動で宣言します。
- 白・發・中や自風・場風だけを鳴きたいときは、卓上メニューで「鳴有を役牌だけにする」を入れます。卓のスイッチで「役鳴」と「鳴無」を切り替えられます。
- 「役一覧」には翻数、門前条件、食い下がり、牌姿の例を収録しています。「遊び方」ではフリテンや食い替えも確認できます。
- 卓の中央に四人の持ち点と残り枚数、左上にめくれたドラ表示牌が並びます。左上を押すと「表示牌 四筒 → ドラ 五筒」のように、槓ドラも含めて一組ずつ確認できます。手牌の金色の印は赤ドラを含むドラです。
- 河、他家の手牌・副露、または各席の点数を押すと、その人の副露と捨て牌を拡大できます。一覧では鳴かれた牌も含めて打牌順に並びます。卓上では河の大きさと折り返しを配牌時の卓の寸法で決めます。ツモ切りはツモ牌の端から、手出しは手牌の中央付近から動きます。
- 卓の右上の拡大ボタンで手牌と卓を画面いっぱいに表示できます。キーボードでは Tab で手牌へ移り、左右キーで牌を選び、Enter で打牌します。

## 卓の音

打牌には、本物の麻雀牌がコルク板に当たったときの録音を使いました。一打ごとに三つの音を使い分け、ツモと配牌には小さく柔らかい音を当てています。[録音とライセンス](third_party/audio.md)

対局BGMはPeriTuneの「Oboro」とKevin MacLeodの「Airport Lounge」から選べます。BGMが有効なら、着席・再開時に選択曲を一曲分読み込んでから開局します。再生中の通信は不要です。和了・流局・対局メニューではBGMを一時停止します。[録音とライセンス](third_party/music.md)

## 立直と和了

リーチ・チー・ポン・カンを宣言すると、その席の肖像と文字が発声に合わせて卓を横切ります。和了時には、和了者の発声に続いて読み手が成立役を一つずつ読み上げます。録音の到着を待つ間は「役の音声を読み込み中…」と表示されます。読み込み中や演出中も「次へ」で進めます。「結果へ」を押すと、[翻・符・点数と四人の点棒移動](docs/score.webp)をすぐに確認できます。「もう一度」で役を聞き直せます。

![立直棒を置く紅狐と卓上の牌](docs/riichi.webp)

![和了した手と一気通貫の筆文字](docs/win.webp)

## 卓のルール

「向聴数・待ち牌を表示」が有効なとき、切るとテンパイする牌に印が付きます。牌にカーソルを合わせるか、キーボードでフォーカスするか、タッチで選択すると、待ち牌と自分から見て残っている枚数を確認できます。即打牌のタッチ設定では長押しで確認します。鳴いた手にも対応し、残り0枚の待ちやフリテンも表示します。

初期設定は東風戦、25,000点持ち、30,000点返し、順位ウマ10・20。現物・筋の食い替えを禁止します。親の和了・流局聴牌は連荘です。和了時には手牌、役と翻、符、ドラ表示牌、得点の移動を表示します。

荒牌流局では東・南・西・北の順に「テンパイ」「ノーテン」を発声し、テンパイの手牌は元の席で表向きに、ノーテンの手牌は裏向きに倒します。副露と暗槓はそのままです。「手牌・精算」でテンパイ者の手牌と点棒移動を確認できます。他家が和了したときは、リーチ者も自分の手牌を伏せます。[荒牌流局の宣言画面](docs/draw.webp)・[日本プロ麻雀協会競技規定 第17条・第34〜35条](https://npm2001.com/about/regulations/)

赤五各1枚、喰いタン、ダブロン、一発、裏ドラ、切り上げ満貫を個別に切り替えられます。飛び終了とオーラスの和了止め・聴牌止めも卓ごとに設定できます。ダブロンありでは三家和は流局、ダブロンなしでは頭ハネです。一局戦は流局でもその一局で終了します。

## 参考にした麻雀ゲーム

鳴き設定について、セガNET麻雀 MJ、雀魂、電脳麻将の操作を比較しました。鳴無と役鳴で見送る牌の範囲、ロンが重なったときの扱いをまとめています。[鳴き設定の比較と操作](docs/call-controls.md)

牌画、鳴いた牌の向き、河の固定配置、山とドラの見せ方は[牌と卓の比較](docs/tiles-and-table.md)にまとめました。

牌の遠近感、河の見やすさ、役名と音声のタイミングについては、公式の対局・和了画面を比較し、旧版からの牌サイズの変化を測りました。[対局卓と和了演出の比較](docs/table-presentation.md)

タイトルから対局までの手順、練習卓の選び方、中断した局への戻り方を、各作品の公式ガイドや掲載画面から比較しました。[商用・アーケード作品の調査](docs/research-commercial.md)・[ブラウザ・家庭用などの調査](docs/research-other.md)

## Development

The game opens on the title screen. Choosing a format and taking a seat starts the rules engine and three CPU players in a Web Worker. The interface, tile graphics, voices and illustrations are served as static files. Resuming a match reconstructs the saved wall and replays accepted choices from local browser storage to the last decision.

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

## 牌画

手牌や河、ドラ表示牌、和了画面には、[麻雀牌 SVG](https://github.com/hiroshi-manabe/mahjong-tiles) の彫りあり版を使っています。リンク先で赤五を含む全37種の原画を見られます。

[牌画の自動更新](https://github.com/hiroshi-manabe/tsukikage-mahjong/actions/workflows/sync-tiles.yml)は6時間ごとに変更を確認します。更新時には手牌と河のサイズで新旧を並べた比較画像を保存し、描画と対局のテストに合格した版を公開します。画像の形式が変わった場合や、牌の欠落などが見つかった場合は公開を止めます。[採用中の版と手動更新の手順](third_party/tiles.md)

## 発声辞典

リーチ麻雀のゲーム内発声を集めた関連データベースです。役名や対局中の発声を、かな読み・発音・アクセントとともに収録しています。[リーチ麻雀 発声辞典](https://github.com/hiroshi-manabe/riichi-voice-lexicon)

## Credits

- Game logic and opponents use Satoshi Kobayashi’s [majiang-core](https://github.com/kobalab/majiang-core) and [majiang-ai](https://github.com/kobalab/majiang-ai). [Dependency notices](third_party/notices.md)
- Tile faces come from [Japanese Mahjong Tiles](https://github.com/hiroshi-manabe/mahjong-tiles). [Tile credits and import instructions](third_party/tiles.md)
- The four seat voices and the Japanese yaku announcer use **VOICEVOX Nemo**. The audio files have separate usage and redistribution terms. [Audio credits and terms](third_party/audio.md)
- Table music uses “Oboro” by PeriTune and “Airport Lounge” by Kevin MacLeod, both under CC BY 4.0. [Music credits and sources](third_party/music.md)
- The title illustration, room prints, woven table surface and player portraits were generated for this game. [Artwork details](docs/artwork.md)
- The title and action buttons use Yuji Syuku. Call and yaku banners use Kaisei Tokumin ExtraBold for katakana, Yuji Boku for kanji and Ma Shan Zheng for 么. [Font source and license](third_party/notices.md#display-typeface)
- Rule and interface references included [Tenhou’s manual](https://tenhou.net/man/), [Majiang’s configurable rules](https://kobalab.net/majiang/rule.html), and the [Japan Professional Mahjong Association’s competition regulations](https://npm2001.com/about/regulations/).

The original game code is available under the [MIT License](LICENSE).
