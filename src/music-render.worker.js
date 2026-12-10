import { renderTableScore } from './table-score.js';

const rate = 24000;
const channels = renderTableScore(rate);
self.postMessage({ channels, rate }, channels.map(channel => channel.buffer));
self.close();
