# Table audio

**Voice synthesis · VOICEVOX Nemo**

The Japanese voice recordings in `public/audio/` were synthesized for this game using VOICEVOX Nemo Engine 0.26.0. Each player has a separate voice for チー, ポン, カン, リーチ, ロン, ツモ, テンパイ and ノーテン. A fifth voice reads the winning hand's yaku and dora. [VOICEVOX Nemo](https://voicevox.hiroshiba.jp/nemo/) · [Engine release](https://github.com/VOICEVOX/voicevox_nemo_engine/releases/tag/0.26.0)

| File | Voice library | Voice provider |
| --- | --- | --- |
| `seat-0.mp3` | 女声1 | 亜咲比 凛 |
| `seat-1.mp3` | 男声1 | レナード・ジン |
| `seat-2.mp3` | 女声2 | 透川ナナ |
| `seat-3.mp3` | 男声2 | かちょゴリラ |
| `yaku-ja.mp3` and individual `yaku/*.mp3` clips | 女声3 | ゆう |

The eight one-second slots of `draw-calls.mp3` alternate テンパイ and ノーテン for the four seat voices above.

The recordings follow the preferred readings and Tokyo-style pitch patterns in [Riichi Voice Lexicon](https://github.com/hiroshi-manabe/riichi-voice-lexicon/tree/8614683), including テꜜンパイ in the draw declarations. Dragons and individual winds use their tile names. When a wind scores as both round and seat wind, the announcer reads the double-wind cue once. The cue boundaries and accented kana are in [yaku-voice.js](../src/yaku-voice.js).

Use and redistribution of the voice clips are subject to the VOICEVOX Nemo terms. Credit **VOICEVOX Nemo** when using them, follow the voice library terms, and require anyone you authorize to use the clips to follow those terms and pass the same obligations on. [VOICEVOX Nemo terms](https://voicevox.hiroshiba.jp/nemo/term/)

## Mahjong tiles

The discards and draws in `src/audio/table-tiles.wav` use a recording of mahjong tiles landing on corkboard by **Detective_Lemons**. Four contacts were isolated, equalized and packed into one mono WAV. Three alternate on discards. Each combines the initial crack with a lower-pitched contact and a short table thump. A quieter fourth contact accompanies draws and the deal. [Original recording](https://freesound.org/people/Detective_Lemons/sounds/785585/) · [CC0 1.0 dedication](https://creativecommons.org/publicdomain/zero/1.0/)

The game synthesizes the meld and riichi-stick impacts, menu notes, and the brushed two-note riichi cue with Web Audio.
