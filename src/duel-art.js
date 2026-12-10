import traveler from './art/duel-0-preview.webp?inline';
import fox from './art/duel-1-preview.webp?inline';
import crane from './art/duel-2-preview.webp?inline';
import owl from './art/duel-3-preview.webp?inline';
import './duel-art.css';

const previews = [traveler, fox, crane, owl];

export function duelArt(seat, sceneClass) {
  return `<span class="duel-art ${sceneClass}" aria-hidden="true" style="background-image:url('${previews[seat]}')"><img src="${import.meta.env.BASE_URL}art/duel-${seat}.webp" alt=""></span>`;
}
