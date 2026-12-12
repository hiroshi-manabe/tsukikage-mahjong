// The atlas is inline, but the browser still has to decode its engraved images.
// Keep the loading screen up until every marking is ready for the first hand.
const faces = document.querySelectorAll('#tile-atlas image');
Promise.all(Array.from(faces, face => face.decode?.()))
  .then(() => import('./main.js'))
  .then(() => window.dispatchEvent(new Event('game-ready')))
  .catch(() => window.dispatchEvent(new Event('game-load-error')));
