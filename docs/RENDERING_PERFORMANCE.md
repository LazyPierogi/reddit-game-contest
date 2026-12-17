# RENDERING_PERFORMANCE.md

Mobile-first rendering and performance contract for Clayhaven (Three.js + Devvit Web on iOS/Android TBDR GPUs). Consult this before adding or changing 3D props, materials, shaders, water/terrain, animations, or HUD overlays so new features preserve both visual craft and mobile smoothness.

## Budgets (Dense 6×6 Board, DPR 2 `750×1624`)

| Surface | Target | Reference (2026-12-08, Puzzle #7) |
| --- | --- | --- |
| Steady-state draw calls (idle / tool selected) | `≤ 5` | `2` idle / `3` with highlights (`1` inline) |
| Active orbit draw calls (with shadow pass) | `≤ 65` | `55` |
| Steady-state triangles / active orbit triangles | `≤ 5k` / `≤ 200k` | `1.15k` / `184k` |
| Indexed meshes | `100%` (0 non-indexed) | `29 / 29` indexed (`63k` verts) |
| Water fill animation CPU (`flowTickCpuMs`) | `< 1.5 ms` on desktop | `0.54 ms` (down from `18.35 ms`) |
| Per-frame water tick CPU (`water.tick`) | `0 ms` (GPU vertex shader) | `0.000 ms` |
| GPU geometry leak across board reloads | `0` net growth | `32 → 32` |
| Visual parity for perf refactors | PSNR `≥ 45 dB`, MAE `< 0.5/255` | `52.80 dB` / `0.026` (full vs cached) |

## Studio Pipeline & Mobile TBDR (`studio.ts`, `studio-shaders.ts`, `look.ts`)

- **Drive shadows and AO by events, never every frame.** `renderer.shadowMap.autoUpdate` stays `false`. Any state change that moves opaque geometry, actors, props, or the sun calls `diorama.markDirty()` (or `markDirty()` from `life.ts`). Keep VSM shadows at `1024×1024`, `blurSamples: 6`, `shadowRadius: 2.0`.
- **Keep the static-backdrop + live-overlay fast path intact.** When the board and camera are at rest (no active celebration, blocker flags, spinning mills, or prop squish/wobble), `StudioPipeline` caches opaque HDR (`opaqueTarget`), depth, AO, and linear HDR composite (`finalTarget`), then re-renders only `overlayMeshes` (`waterSurfaceMesh`, `water-ring`, `highlight`) inside `overlayScissorCss` with hardware depth-testing against `sceneTarget.depthTexture`. Lightweight screen-space night effects (`fireflies`) render via `postOverlays` directly after `presentMat` with manual `sceneTarget.depthTexture` occlusion so they never widen `overlayScissorCss` beyond `waterScissorCss()`.
  - Any new always-animating transparent effect on a static board must either register in `getWaterOverlays()` (if `depthWrite: false`) or disable `allowStaticCache` while active.
  - Any helper that invalidates cached AO or composite uniforms (`invalidateAO()`, `setCelebrationGlow()`, `setNight()`) must also set `staticCacheNeedsRefresh = true` so the cache re-bakes on the next settled frame.
- **Respect mobile TBDR tile memory.** Keep `storeMultisampledDepthBuffer: false` on `sceneTarget` (only the resolved `depthTexture` is stored; MSAA depth stays on-chip), `2× MSAA` when `dpr >= 1.75` (`4×` at DPR 1), and `RGFormat` (`RG16F`) on AO targets when WebGL2 float/half-float render buffers are available.
- **Scissor post-FX to the board.** Project the board, tall props, and `terrain.shadowPos` (`stageScissorCss()`) so empty top/bottom phone margins skip AO, blur, and composite shading. Disable scissor during celebration so flying confetti never clips.
- **Use algebraic depth unprojection in screen-space shaders.** Derive `uDepthParams`, `uUnprojScale`, and `uUnprojOffset` from `camera.projectionMatrixInverse` on CPU (exact with `camera.setViewOffset`) instead of `mat4 * vec4` per tap.
- **Gotcha — Three.js offscreen tone mapping & color space.** Three.js automatically omits `#include <tonemapping_fragment>` and `#include <colorspace_fragment>` whenever `renderTarget !== null`. Keep `finalTarget` as linear `HalfFloatType` with `uPremultiply = 0`, and present to `null` through `presentMat` (`toneMapped: true`, includes both chunks + premultiply) so cached and dynamic paths stay bit-consistent.

## Props, Geometry & Batching (`props.ts`, `batch.ts`, `wall.ts`, `flora.ts`, `tree.ts`, `boulder.ts`, `bakery.ts`)

- **Keep every baked mesh indexed.** `bake()` preserves index buffers and assigns sequential indices to any non-indexed input before `mergeGeometries()`. Weld cached `RoundedBoxGeometry` / `ExtrudeGeometry` / `IcosahedronGeometry` primitives once inside `geo()` using `mergeVertices(raw, 1e-4)` without stripping normals (preserves hard creases while cutting vertex count 3–5×).
- **Preserve full RGB vertex colors in `bake()`.** Multiply `tint.r/g/b` by `own.getX/Y/Z(i)` so baked greyscale shading and multi-color vertex gradients (e.g. bakery loaf, walls, flora) merge cleanly into shared material families.
- **Target 1–2 draw calls per prop via material consolidation.** Merge matte/same-surface parts into one vertex-colored material (e.g. limestone + mortar + fissure in `wall.ts`; blades + stems + plumes in `flora.ts`).
- **Keep `StaticBatch` compatible with per-prop animations.** `batch.ts` merges all static prop meshes across the board into one indexed mesh per `(material, castShadow)` bucket while keeping individual `PropEntry` trees in `propsGroup`.
  - Name any animated child branch (`mount`, `wheel`, `foam`, `bubble`, `water-ring`) so `buildStaticBatch()` leaves it in `propsGroup`.
  - Use `maskProp(obj)` / `unmaskProp(obj)` (`setStaticBatchPropMasked()` in `batch.ts`) for single-prop animations (`bounce`, `wiggle`, `refuse`, `squish`, `flagProps`) instead of disabling the whole `StaticBatch` — it collapses only that prop's index slice via `BufferAttribute.addUpdateRange()` with zero buffer reallocations, keeping the rest of the board batched.
  - Disable the whole `StaticBatch` only while every board prop moves (`celebration.hasPropAnim`, ~1.5s victory bounce wave); once props settle into celebration afterglow, re-enable `StaticBatch` and gate shadow updates on `celebration.needsShadowUpdate`.
- **Instance repeated decals and skip pointless shadow casters.** Prop contact shadows belong on `holder.userData.contact` (rendered in one `InstancedMesh` via `syncContactShadows()`). Pass `castShadow = false` to `bake()` for tiny flat base pebbles (`cobbleBand`, `gravelPebbles`).
- **Tessellate for mobile screen size (40–90 CSS px per cell).** Avoid high segment counts on sub-10 px details (berries, leaves, pebbles, window arches, roof tiles), and omit buried underside geometry (e.g. open-bottom dome `pebbleGeo`).
- **Dispose GPU buffers on rebuild.** Mark cached geometries with `userData.shared = true` so `disposePropTree()` disposes every unique baked/shaped geometry on `sync()` and `setSize()`, and call `terrain.dispose()` on board resize.

## Water & Terrain (`water.ts`, `terrain.ts`)

- **Split dynamic field texture channels.** `WaterSurface` uses a `128×128` RGBA `DataTexture` with precomputed bank-warped coordinates (`warpedX/Z`) and independent updates: `rebuildDepth()` (R, only when terrain channels change), `rebuildFlowLevel()` (G, during fill animation), and `rebuildFlowDirs()` (BA, when river topology changes). Never recompute `groundHeight()` during fill animation.
- **Animate water on GPU, not CPU.** Wave vertical displacement runs in the water vertex shader (`uTime`); `water.tick(dt)` updates scalar uniforms and normal-map offset only (`WATER_SUBDIV = 4`).
- **Replace per-pixel procedural trig noise with precomputed LUTs.** Sample the shared tileable `256×256` RGBA `noiseLut()` (`R = noise`, `G = 2-octave FBM`, `B = shifted FBM`, `A = high-freq`) instead of running multi-octave `sin()` hash loops in fragment shaders.
- **Early-out dry land and keep `GROUND_SUBDIV = 14`.** `edgeDense` (`cellWarp`) concentrates vertices into cell seams and curved banks so 14 subdivisions stay crisp at ~2× lower vertex and CPU rebuild cost; `evalHeight()` returns `LEVEL.land` immediately when `w <= 0.32`.

## Main Thread, DOM & Startup (`diorama.ts`, `game.ts`, `surfaces.ts`)

- **Zero per-frame layout reads.** Cache `canvasRect` in `Diorama.relayout()` and reuse scratch `Vector3`/`Raycaster`/`Matrix4` instances in `toScreen()`, `cellAt()`, and `shapeBase()`. Gate DOM label repositioning on `diorama.cameraVersion` and `overlayDirty` so idle frames perform zero DOM writes.
- **Avoid per-frame scene traversals and redundant `sync()` work.** Cache `wheel`, `foam`, `bubble`, and the 8-neighbor `waterMask` on `PropEntry`; update `foam.visible` and re-shape bases only when their cell state or water neighborhood changes. Compute `flowDistances(board)` once per `sync()` and pass it to `specFor()`.
- **Keep `boardSize` updated before `fit()`.** Set `this.boardSize = n` at the start of `setSize(n)` so camera framing matches the new board immediately.
- **Keep the onboarding mask event-driven.** `src/client/onboarding/spotlight.ts` is a full-screen 2D canvas (`#spotlight`, `pointer-events: none`, hidden when no step is active). It paints once per change: a new target (a 300 ms tween), a `diorama.cameraVersion` change (orbit, rotate, resize), or a layout refresh. It never starts a `requestAnimationFrame` loop of its own, and it is cleared the moment Bring to life runs. Checked 2026-12-12: 0 paints over 3 s of a steady mask, one paint per frame while the camera turns, 0 after it settles.
- **Cache procedural texture helpers.** Memoize color transforms (`shade()` in `surfaces.ts`) and keep canvas painter stroke counts tight to avoid synchronous startup stalls.

## Verification Before Shipping a 3D or Visual Change

Complete every check before merging changes to `src/client/scene/` or `src/client/game.ts`:

1. **Build & static checks:** `npm run test:types`, `npm run lint`, `npm run test:unit`, `npm run build` all pass.
2. **HUD & memory check (`game.html?hud` and `splash.html?hud` at `375×812` / `375×512`):** steady-state draws/tris stay within budget, `renderer.info.memory.geometries` does not grow across puzzle switches, and zero console errors appear.
3. **Interactive handoff check:** verify tapping (`cellAt()`), placing/undoing water (adjacent base rounding + smooth fill), selecting tools (highlights pulse under static cache), 360° orbit + settle, `Bring to life`, victory celebration, and `capture('share')` / `capture('still')`.
4. **Visual parity check (for shader/pipeline/geometry refactors):** compare deterministic frames (frozen `water.time`, identical azimuth and closed `#top` header) against pre-change captures; inspect an amplified diff map before accepting any optimization.
5. **Real phone check:** playtest in the Reddit app on iOS/Android per [VERIFICATION_MATRIX.md](VERIFICATION_MATRIX.md) — desktop/Playwright measurements cannot prove real mobile thermal behavior or Reddit WebView quirks.
