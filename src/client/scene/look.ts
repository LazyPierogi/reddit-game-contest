// Visual direction in one place: palette, light, heights, and motion timings.
// Reference: the approved render target, docs/art/render-target.png
// (GAME_DESIGN.md, Art Direction). Warm, bright, cheerful; never dark or muted.

export const PALETTE = {
  paper: 0xf8e0cd,
  meadow: 0xbec466,
  meadowDeep: 0xaeb858,
  /** Sunny top of a meadow pillow, and the deeper green toward its seams. */
  meadowSun: 0xcdcf6c,
  meadowEdge: 0x93a646,
  /** Large soft blotches across the meadow: a warmer and a cooler green. */
  meadowWarm: 0xcbc260,
  meadowCool: 0xa6bd5c,
  tuft: 0x9ccc4f,
  tuftDark: 0x5c8c2e,
  earth: 0xc08a55,
  earthDark: 0x8d5f3c,
  bed: 0x9a744c,
  water: 0x35b0cc,
  waterShallow: 0x7fd8dc,
  stone: 0xeadfcd,
  stoneDark: 0xc8b8a0,
  crack: 0x7a6656,
  wood: 0xc5844a,
  woodDark: 0x8e5a33,
  cream: 0xf7e9cf,
  roof: 0xd8714a,
  roofAlt: 0xebb24a,
  leaf: 0x77a13c,
  leafDark: 0x5a862f,
  trunk: 0x8f5d36,
  ink: 0x2b2420,
  gold: 0xf0bd4c,
  sail: 0xfaf3e6,
  bram: 0x4f70a6,
  mira: 0xd18a3a,
  highlight: 0xfff8e8,
  flag: 0xf2a33a,
  // Landscape: fixed pieces that change what a cell allows. Never cracked.
  boulder: 0xb0a39a,
  boulderLight: 0xcbbfb2,
  berry: 0xdd4a2f,
  reed: 0xeadbb0,
  reedDark: 0x6f9a36,
} as const;

/**
 * Low morning sun from the upper left of the screen, warm and soft. The sun
 * follows the camera, so the board always reads like the render target.
 */
export const LIGHT = {
  sun: 0xffe6c2,
  sunIntensity: 3.0,
  /** Sun offset in camera terms: to the left, toward the back, and up. */
  sunLeft: 6.5,
  sunBack: 2.5,
  sunUp: 7.5,
  sky: 0xfff6ea,
  ground: 0xdcb890,
  hemiIntensity: 1.9,
  exposure: 1.0,
  shadowRadius: 4,
  shadowMapPx: 2048,
} as const;

/** Vertical layout of the board, in cell units. */
export const LEVEL = {
  land: 0,
  bed: -0.3,
  water: -0.12,
  slabBottom: -0.85,
  /** Top of an old masonry building (granary, gatehouse): its carved opening
   *  must clear a walker (about 0.51 tall at ACTOR.walkerScale). */
  blockTop: 0.74,
} as const;

/**
 * Full-cell bases (GAME_DESIGN.md, Art Direction): every object stands on its
 * own base that fills its cell edge to edge, so occupancy reads at a glance.
 */
export const BASE = {
  /** Top of a base above the meadow. Walkers stand on it. */
  top: 0.035,
  /** How far a base reaches into the ground, so no grass shows under its edge. */
  bottom: -0.07,
  /** Plan size: a whole cell, so touching bases meet with no grass gap. */
  size: 1.0,
  /** Soft bevel; it also draws the seam between two touching bases. */
  bevel: 0.03,
  /** Strength of the painted relief. */
  bump: 1.6,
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
  elevationDeg: 45,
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
