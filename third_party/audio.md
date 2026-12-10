# Japanese declarations and winning-hand narration

**Voice synthesis · VOICEVOX Nemo**

The Japanese voice recordings in `public/audio/` were synthesized for this game using VOICEVOX Nemo Engine 0.26.0. Each player has a separate voice for チー, ポン, カン, リーチ, ロン and ツモ. A fifth voice reads the winning hand's yaku and dora. [VOICEVOX Nemo](https://voicevox.hiroshiba.jp/nemo/) · [Engine release](https://github.com/VOICEVOX/voicevox_nemo_engine/releases/tag/0.26.0)

| File | Voice library | Voice provider |
| --- | --- | --- |
| `seat-0.mp3` | 女声1 | 亜咲比 凛 |
| `seat-1.mp3` | 男声1 | レナード・ジン |
| `seat-2.mp3` | 女声2 | 透川ナナ |
| `seat-3.mp3` | 男声2 | かちょゴリラ |
| `yaku-ja.mp3` and individual `yaku/*.mp3` clips | 女声3 | ゆう |

The announcer uses familiar Japanese table readings such as チャンタ and メンゼンツモ. Seat and round winds, dragon tiles, double-yakuman variants and numbered dora awards have distinct recordings. The cue boundaries and kana are in [yaku-voice.js](../src/yaku-voice.js).

Use and redistribution of the voice clips are subject to the VOICEVOX Nemo terms. Credit **VOICEVOX Nemo** when using them, follow the voice library terms, and require anyone you authorize to use the clips to follow those terms and pass the same obligations on. [VOICEVOX Nemo terms](https://voicevox.hiroshiba.jp/nemo/term/)

The game synthesizes its tile, stick and felt impacts, menu notes, and the brushed two-note riichi cue with Web Audio.
