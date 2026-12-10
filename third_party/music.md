# 水面の月 · Moon on the Water

Original music for Tsukikage Mahjong. The composition, arrangement and synthesized instruments are available under the project's [MIT license](../LICENSE).

The 72-second score is written in 6/8 for two plucked-string registers and a breath flute. The flute first answers the strings, then carries the middle eight bars. The final string phrase returns to the opening bass note. Every sound is generated from the written notes, their envelopes and a few stereo room reflections. The editable score and instrument definitions live in [table-score.js](../src/table-score.js).

The browser renders the stereo score in a worker when a player first enters the table with music enabled. A single Web Audio buffer then loops on the audio clock. The game shares the player's existing audio gesture and master gain, with a separate music level beneath the spoken declarations. [MDN on generating sounds and user controls](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices) · [MDN on looping a buffer](https://developer.mozilla.org/en-US/docs/Web/API/AudioBufferSourceNode/loop)
