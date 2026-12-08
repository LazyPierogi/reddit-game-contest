// Visual direction in one place: palette, light, heights, and motion timings.
// Reference: the approved render target, docs/art/render-target.png
// (GAME_DESIGN.md, Art Direction). Warm, bright, cheerful; never dark or muted.

export const PALETTE = {
  paper: 0xfbdcc8,
  /** Backdrop gradient, as in game.css: light upper left, deeper edges. */
  paperLight: 0xfde2d0,
  paperDeep: 0xf4cfb9,
  meadow: 0xc2bd6e,
  meadowDeep: 0xa8ab5c,
  /** Sunny top of a meadow pillow, and the deeper green toward its seams. */
  meadowSun: 0xd3c477,
  meadowEdge: 0x909c50,
  /** Large soft blotches across the meadow: a warmer and a cooler green. */
  meadowWarm: 0xcfbb6c,
  meadowCool: 0x9db96c,
  /** Lush mossy green rolling down the riverbank into the water. */
  meadowBank: 0x7d9e3f,
  meadowBankDeep: 0x5f7e30,
  tuft: 0x9ccc4f,
  tuftDark: 0x5c8c2e,
  earth: 0xc08a55,
  earthDark: 0x8d5f3c,
  bed: 0x7c8a60,
  water: 0x4daec0,
  waterDeep: 0x358fa9,
  waterShallow: 0x8bd6da,
  waterFoam: 0xf4fcff,
  stone: 0xeadfcd,
  stoneDark: 0xc8b8a0,
  crack: 0x7a6656,
  wood: 0xd0955d,
  woodDark: 0x975f39,
  cream: 0xf9e6c1,
  roof: 0xd96839,
  roofAlt: 0xebb24a,
  leaf: 0x77a13c,
  leafDark: 0x5a862f,
  trunk: 0x8f5d36,
  ink: 0x2b2420,
  gold: 0xf0bd4c,
  sail: 0xfaf3e6,
  mario: 0x4f70a6,
  barb: 0xd18a3a,
  highlight: 0xfff8e8,
  flag: 0xf2a33a,
  // Landscape: fixed pieces that change what a cell allows. Never cracked.
  boulder: 0xd1c4bc,
  boulderLight: 0xe6ddd6,
  berry: 0xdd4a2f,
  reed: 0xeadbb0,
  reedDark: 0x6f9a36,
} as const;

/**
 * Low morning sun from the upper left of the screen, warm and soft. The sun
 * follows the camera, so the board always reads like the render target.
 */
export const LIGHT = {
  sun: 0xffe6cd,
  sunIntensity: 2.2,
  /** Sun offset in camera terms: to the left, toward the back, and up. */
  sunLeft: 6.5,
  sunBack: 2.5,
  sunUp: 7.5,
  sky: 0xfff4e9,
  ground: 0xefdcd2,
  hemiIntensity: 2.05,
  exposure: 1.0,
  shadowRadius: 14,
  shadowBlurSamples: 12,
  shadowMapPx: 2048,
} as const;

/** Vertical layout of the board, in cell units. */
export const LEVEL = {
  land: 0,
  bed: -0.3,
  water: -0.12,
  slabBottom: -1.25,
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
  bottom: -0.11,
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
  elevationDeg: 53,
  baseAzimuthDeg: 47.5,
  pad: 10,
  /** Vertical field of view: long, so the board barely distorts. */
  fovDeg: 22,
} as const;

/** Pictures: the shared result image and the inline view's still preview. */
export const CAPTURE = {
  sharePx: 1080, // square side
  shareFill: 0.96, // board bounds as a share of the square (rounded corners eat some)
  shareQuality: 0.88,
  stillMaxPx: 720,
  stillQuality: 0.82,
} as const;
