import traveler from './art/duel-0-preview.webp?inline';
import fox from './art/duel-1-preview.webp?inline';
import crane from './art/duel-2-preview.webp?inline';
import owl from './art/duel-3-preview.webp?inline';
import foxRiichi from './art/fox-riichi-preview.webp?inline';
import './duel-art.css';

const previews = [traveler, fox, crane, owl];
const characters = ['旅人', '紅狐', '白鶴', '夜梟'];
const art = import.meta.env.BASE_URL + 'art/';

// Earlier saves put the fox on the right. Keep the casting consistent with
// their stored names and game logs, including when reopening a final result.
export function artIndex(players, seat) {
  if (players[1]?.name === '紅狐' || seat > 1) return seat;
  return 1 - seat;
}

export function characterName(players, seat) {
  return characters[artIndex(players, seat)];
}

export function duelArt(players, seat, sceneClass, variant) {
  const index = artIndex(players, seat);
  const special = index === 1 && variant === 'riichi';
  const preview = special ? foxRiichi : previews[index];
  const image = special ? 'fox-riichi' : 'duel-' + index;
  return `<span class="duel-art ${sceneClass}" data-portrait="${index}" aria-hidden="true" style="background-image:url('${preview}')"><img src="${art}${image}.webp" alt=""></span>`;
}
