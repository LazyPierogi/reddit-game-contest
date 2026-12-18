// Pre-rendered start boards for the inline view, one per puzzle id. They let
// the feed show the diorama before three.js loads. Regenerate them after a
// visual change: see "Inline stills" in docs/CODEBASE_MAP.md.

import still1 from './stills/puzzle-1.webp';
import still2 from './stills/puzzle-2.webp';
import still3 from './stills/puzzle-3.webp';
import still4 from './stills/puzzle-4.webp';
import still5 from './stills/puzzle-5.webp';
import still6 from './stills/puzzle-6.webp';
import still7 from './stills/puzzle-7.webp';
import still8 from './stills/puzzle-8.webp';
import still9 from './stills/puzzle-9.webp';
import still10 from './stills/puzzle-10.webp';
import still11 from './stills/puzzle-11.webp';
import still12 from './stills/puzzle-12.webp';
import still13 from './stills/puzzle-13.webp';
import still14 from './stills/puzzle-14.webp';
import still15 from './stills/puzzle-15.webp';
import still16 from './stills/puzzle-16.webp';

const STILLS: Partial<Record<number, string>> = {
  1: still1,
  2: still2,
  3: still3,
  4: still4,
  5: still5,
  6: still6,
  7: still7,
  8: still8,
  9: still9,
  10: still10,
  11: still11,
  12: still12,
  13: still13,
  14: still14,
  15: still15,
  16: still16,
};

export const stillFor = (id: number): string | undefined => STILLS[id];
