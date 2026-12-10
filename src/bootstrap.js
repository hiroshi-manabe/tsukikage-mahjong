// A dynamic entry lets the static loading screen paint while the game stylesheet downloads.
import('./main.js')
  .then(() => window.dispatchEvent(new Event('game-ready')))
  .catch(() => window.dispatchEvent(new Event('game-load-error')));
