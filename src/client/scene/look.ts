// Visual direction in one place: palette, heights, and motion timings.
// First bet from PROJECT_MEMORY: clay look, strict limited palette, morning light.

export const PALETTE = {
  paper: 0xefe6d6,
  meadow: 0x9db57c,
  meadowDeep: 0x8ba86c,
  earth: 0xc49a6c,
  earthDark: 0x9f7a55,
  bed: 0x8f6f50,
  water: 0x6ea9c9,
  stone: 0xd9d0c1,
  stoneDark: 0xa99c89,
  crack: 0x6b5d50,
  wood: 0xb07d52,
  woodDark: 0x80593b,
  cream: 0xf2e8d5,
  roof: 0xc8664a,
  roofAlt: 0xd9a441,
  leaf: 0x6f9c5c,
  leafDark: 0x587f4a,
  trunk: 0x8a6345,
  ink: 0x2b2420,
  gold: 0xe9b949,
  sail: 0xf6f0e4,
  bram: 0x4f6f8f,
  mira: 0xc9893f,
  highlight: 0xfff8e8,
} as const;

/** Vertical layout of the board, in cell units. */
export const LEVEL = {
  land: 0,
  bed: -0.3,
  water: -0.12,
  slabBottom: -0.62,
} as const;

export const MOTION = {
  rotateMs: 520,
  placeMs: 300,
  flowCellsPerSecond: 7,
  boatCellsPerSecond: 2.4,
  walkCellsPerSecond: 1.9,
} as const;

/** Cast size. Walkers carry the story, so they must read on a phone. */
export const ACTOR = {
  walkerScale: 1.35,
} as const;

export const CAMERA = {
  elevationDeg: 33,
  baseAzimuthDeg: 45,
  pad: 16,
} as const;

/** Pictures: the shared result image and the inline view's still preview. */
export const CAPTURE = {
  sharePx: 1080, // square side
  shareFill: 0.94, // board bounds as a share of the square (rounded corners eat some)
  shareQuality: 0.88,
  stillMaxPx: 720,
  stillQuality: 0.82,
} as const;
