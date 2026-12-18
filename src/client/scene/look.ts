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
 * Low morning sun from the upper left of the screen, warm and sculptural.
 * Paired with the procedural Studio Softbox IBL (`STUDIO` below), the sun and
 * environment both follow the camera so the board always reads like a
 * photographed tabletop miniature from every angle.
 */
export const LIGHT = {
  sun: 0xffe0b8,
  sunIntensity: 2.45,
  /** Sun offset in camera terms: to the left, toward the back, and up. */
  sunLeft: 7.4,
  sunBack: 2.9,
  sunUp: 6.2,
  sky: 0xfff5ea,
  ground: 0xe3a87e,
  hemiIntensity: 0.62,
  exposure: 0.96,
  shadowRadius: 2.0,
  shadowBlurSamples: 6,
  shadowMapPx: 1024,
} as const;

/**
 * Miniature studio pipeline tuning (`src/client/scene/studio.ts`):
 * warm softbox IBL, dual-scale warm-bounce clay GTAO, full-res micro cavity &
 * ridge catchlight, subtle morning glow, and whisper-soft macro tilt-shift.
 */
export const STUDIO = {
  /** Strength of the procedural warm softbox environment map (PMREM). */
  envIntensity: 0.58,
  /** Resolution scale of the macro AO + bilateral blur pass. */
  aoScale: 0.625,
  /** Tight crevice AO radius in cells (roof tiles, wall stones, leaves, seams). */
  aoRadiusMicro: 0.14,
  /** Broad contact AO radius in cells (eaves, wall bases, banks, grid grooves). */
  aoRadiusMacro: 0.52,
  /** Horizon elevation bias to prevent self-occlusion on flat faces. */
  aoBias: 0.055,
  /** Combined warm clay AO intensity. */
  aoStrength: 1.72,
  /** Depth-edge preservation sharpness in the bilateral AO denoiser. */
  aoDepthSharpness: 54.0,
  /** Full-res depth cavity darkening strength for razor-sharp tile & mortar seams. */
  cavityStrength: 0.34,
  /** Subtle warm softbox catchlight on convex clay ridges & rounded edges. */
  ridgeLift: 0.055,
  /** Whisper-subtle macro tilt-shift softness (px) at the extreme back/front edges. */
  dofBlurPx: 1.45,
  /** Delicate sunlit morning highlight bloom (water glints, thatch crown, berries). */
  bloomStrength: 0.065,
  /** Gentle golden-morning warmth lift in midtones/highlights. */
  warmth: 0.024,
  /** Photographic clay vibrance & tonal contrast polish. */
  vibrance: 0.14,
  contrast: 0.065,
} as const;

/** Vertical layout of the board, in cell units. */
export const LEVEL = {
  land: 0,
  bed: -0.3,
  water: -0.12,
  slabBottom: -1.25,
  /** Top of a mill gate's drum. Its raised door clears a walker (about 0.51
   *  tall at ACTOR.walkerScale). */
  gateTop: 1.2,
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

/**
 * Night puzzles (a lit walk): cool moonlit twilight against warm hearth and
 * lantern pools. Cheap on mobile: no point lights; lanterns and windows glow
 * by emission + studio bloom, lit cells share a soft amber pool, and lazy
 * GPU fireflies drift in the overlay pass.
 */
export const NIGHT = {
  /** Silvery-blue moonlight (aimed from upper-right to match the CSS moon). */
  sun: 0xb6c8ff,
  sunIntensity: 1.08,
  sky: 0x5268ba,
  ground: 0x3b2c4e,
  hemiIntensity: 0.62,
  exposure: 0.88,
  envIntensity: 0.48,
  /** Studio composite grading overrides for cozy twilight contrast + golden bloom. */
  bloomStrength: 0.28,
  warmth: -0.02,
  vibrance: 0.16,
  contrast: 0.11,
  /** Subtle warm hearth lift on cottage plaster and bakery thatch at night. */
  plasterEmissive: 0.17,
  thatchEmissive: 0.14,
  /** Windows always glow at night (0..1) and emissive brightness for windows & lanterns. */
  windowGlow: 1,
  windowEmissive: 2.65,
  lampEmissive: 2.85,
  /** Warm pool on a lit cell: colour, strength, and overlap span in cells. */
  pool: 0xffb347,
  poolOpacity: 0.74,
  poolSize: 1.32,
  /**
   * Night halo (additive point, size in cells): soft glow round each lantern's
   * lamp (`at` in the lantern's own frame). Cottages shine outward via windows
   * and ground pools without washing out their roofs.
   */
  halo: {
    lamp: { color: 0xffd27a, size: 0.85, opacity: 1, at: [-0.02, 0.51, -0.18] },
  },
  /** Moonlit sapphire water palette (0 extra draw calls via existing uniforms). */
  water: {
    shallow: 0x487ea8,
    mid: 0x295280,
    deep: 0x172f59,
    foam: 0x9ec0e6,
  },
  /** Backdrop gradient for `capture('share')` on night puzzles. */
  skyBg: {
    inner: 0x35376c,
    mid: 0x21234d,
    outer: 0x111330,
  },
  /** Lazy fireflies drifting over the night board (1 GPU overlay draw call). */
  fireflies: {
    count: 10,
    size: 0.12,
  },
} as const;

/** How long a mill gate takes to rise once its mill turns. */
export const GATE = { riseMs: 900, drumTurns: 1.5 } as const;

/**
 * A landing's flag running up its pole: after the placing squish, then a
 * steady pull. `furled` is the cloth's width at the foot; `turn` swings the
 * cloth off square to the camera (radians) so it reads as cloth, not a sticker.
 */
export const HOIST = { delayMs: 260, ms: 1100, furled: 0.2, turn: -0.45 } as const;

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
