import glyph0 from 'lucide/icons/book-open.svg?raw';
import glyph1 from 'lucide/icons/chevron-right.svg?raw';
import glyph2 from 'lucide/icons/circle-help.svg?raw';
import glyph3 from 'lucide/icons/circle-play.svg?raw';
import glyph4 from 'lucide/icons/fast-forward.svg?raw';
import glyph5 from 'lucide/icons/history.svg?raw';
import glyph6 from 'lucide/icons/layers.svg?raw';
import glyph7 from 'lucide/icons/maximize.svg?raw';
import glyph8 from 'lucide/icons/minimize.svg?raw';
import glyph9 from 'lucide/icons/panels-top-left.svg?raw';
import glyph10 from 'lucide/icons/door-open.svg?raw';
import check from 'lucide/icons/check.svg?raw';
import glyph11 from 'lucide/icons/scroll-text.svg?raw';
import glyph12 from 'lucide/icons/settings.svg?raw';
import glyph13 from 'lucide/icons/sliders-horizontal.svg?raw';
import glyph14 from 'lucide/icons/users.svg?raw';
import glyph15 from 'lucide/icons/volume-2.svg?raw';
import glyph16 from 'lucide/icons/volume-x.svg?raw';
import glyph17 from 'lucide/icons/x.svg?raw';

const icons = {
  'book-open': glyph0,
  'chevron-right': glyph1,
  'circle-help': glyph2,
  'circle-play': glyph3,
  'fast-forward': glyph4,
  'history': glyph5,
  'layers': glyph6,
  'maximize': glyph7,
  'minimize': glyph8,
  'panels-top-left': glyph9,
  'door-open': glyph10,
  check,
  'scroll-text': glyph11,
  'settings': glyph12,
  'sliders-horizontal': glyph13,
  'users': glyph14,
  'volume-2': glyph15,
  'volume-x': glyph16,
  'x': glyph17,
};

export function icon(name) {
  return '<span class="icon" aria-hidden="true">' + (icons[name] || '') + '</span>';
}
