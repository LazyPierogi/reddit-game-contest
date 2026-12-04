// Pre-rendered start boards for the inline view, one per puzzle id. They let
// the feed show the diorama before three.js loads. Regenerate them after a
// visual change: see "Inline stills" in docs/CODEBASE_MAP.md.

import still1 from './stills/puzzle-1.webp';
import still2 from './stills/puzzle-2.webp';
import still3 from './stills/puzzle-3.webp';

const STILLS: Partial<Record<number, string>> = {
  1: still1,
  2: still2,
  3: still3,
};

export const stillFor = (id: number): string | undefined => STILLS[id];
