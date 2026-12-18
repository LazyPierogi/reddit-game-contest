# GAME_DESIGN.md

Game title: **Clayhaven** (decided 2026-12-08). This file owns the game design spec. Decisions and their dates live in [PROJECT_MEMORY.md](PROJECT_MEMORY.md).

## Experience

> This game should make the player feel **pride in a small world of their own** through **solving a daily task with a limited set of blocks**.

Quantic Foundry motivations: Creativity › Discovery, Creativity › Design, Mastery › Strategy, Immersion › Fantasy (cozy), Social › Community (organic sharing).

Core identity: the **Bring to life** moment. The player builds, then presses Bring to life and the diorama runs: the boat sails, characters walk, the wheel turns. Or it visibly fails, and the player sees why.

## Rules Summary

- Square logic grid, 2.5D (cells x levels). Organic look through dual-grid rendering.
- The daily set (tiles plus pickaxe uses) is fully visible from the start.
- Undo, restart, and Bring to life are free and unlimited.
- Score: required main goal plus 3 optional, visible, binary star goals that compete for the same tiles. A star says what to achieve, never how.
- One rules engine evaluates all goals as graph properties (connectivity, cluster size, reachability).

## Tile Catalog v0 (to validate on paper)

Empty cells are **meadow** (walkable ground). The player places:

| Tile | Behaviour | Carvable |
| --- | --- | --- |
| Water | Joins water neighbours into a channel. The boat sails on it. Blocks walkers. | No |
| Stone wall | Thin masonry wall in a cell. Blocks water and walkers (a wall on water stops the flow). | Yes: becomes a gate or water arch |
| Bridge | Spans the river (rule since 2026-12-04): only on a water cell with land on both sides along one axis and river (water or the spring) on at least one side of the other axis. So it fits a straight stretch or the end of a river, never a bend, the board edge, or a lone puddle. Walkers step on and off only at its two ends; the boat passes under. Refusal: "A bridge needs land on both sides of the river". The jetty is not a bank (Mario, 2026-12-08): nobody walks on it, so a bridge never ends there; refusal "Nobody walks on the jetty, so a bridge can’t end there". | No |
| House | Needs ground. Counts for house clusters. Stands on the riverbank when it touches flowing water or the spring (2026-12-08). | No |
| Tree | Needs ground. Counts for forest clusters. | No |
| Mill | Must touch water. Turns when the channel flows past it, or when it stands right beside the spring (2026-12-18: the spring looks like water). | No |
| Landing | Week 2 verb. See Week 2 Verbs. | No |
| Fence | Week 2 verb. See Week 2 Verbs. | No |
| Lantern | Week 2 verb. See Week 2 Verbs. | No |
| Pickaxe (use) | One strike on a stone wall. See Pickaxe Rules. | n/a |

Fixed per puzzle: spring (water source), jetty or other destinations, character homes, landmarks (for example an old oak), the sheepfold and the garden, mill gates, start landings, and landscape (next section).

The masonry block left the game on 2026-12-17 (Mario): it did the same job as the wall. Its place is taken by the mill gate (Week 2 Verbs).

### Week 2 Verbs (decided 2026-12-17)

Four verbs chosen by Mario from a brainstorm of ten. Each adds a new kind of "aha", not one more piece to place. Verbs come in one puzzle at a time; combinations follow later.

**Landing (`landing`).** The player places it on dry meadow (not in reeds, rock is fine); a puzzle may also start with one (`start`). People walk over it. Mario's own boat is the ferry (Mario, 2026-12-17): no second boat. On Bring to life the boat sails from the spring toward the jetty and calls at every landing beside its way where someone gets on or off. It waits for the rider, they step in, it sails on, they step out, and the boat carries on to the jetty. So a ride goes one way only: from a landing to one the boat passes later, or across to the other bank of the same water cell. A walk takes at most one ride, and only when it cannot get there on foot (`walkRoute`, `boatStops`). Sheep never ride. Look: flat stones on the bank (the rock ground look), a short plank step over the water, a mooring post and a flag pole. The flag is the rule made visible (Mario, 2026-12-17, after playtest): a walk's landings fly flags as the walk will use them (`landingRoles`). A blue pennant where the walker boards, a red swallowtail where they get off, furled at the foot of the pole for a landing no walk uses. The flag runs up its pole when the landing gets its job, so the player sees the moment it starts to work. A landing the boat passes before the boarding one never raises its flag. The plank faces the water cell where the boat calls, and people step on and off at its end. When no ride gets the walker there, Bring to life still shows the boat's part: they ride to the next stop and stand there, stuck (both landings on one bank), or wait on the boarding landing when the boat goes nowhere from it. The boat pulls in to a landing and the jetty in one glide, not a stop and a nudge. No boat is moored at a landing, so nothing overlaps the sailing boat, and it never reads as the jetty. The first landing puzzle has no bridge (Mario).
Aha: the river stops being an obstacle and becomes a road, and Mario's boat gets a second job.

**Fence and sheep (`fence`, anchors `fold` and `garden`, goal `sheep`).** Goal "The sheep stay out of the garden": the sheep leave the fold and must not reach the target cell. Sheep walk like people (bridges, open gates, carved gates, bushes, reeds) but never pass a fence and never board a boat. The player places a fence on dry meadow (not in reeds). People open the wicket and walk through a fence (Mario: fence with a wicket); water, houses, trees, mills and walls stop sheep too. So a fence differs from a wall: a wall stops everybody, a fence only animals. Look (Mario, 2026-12-17): a fence is a fenced plot. Posts and rails run round the rim of the cell, never through its middle, and neighbouring fences merge into one plot with one rim, inner corners included, so the brown plot is what the sheep cannot cross. A wall closes a side instead of rails. A wicket stands where a walk crosses the plot (`fenceCrossings`); a plot no walk crosses shows one wicket. The fold is a stone hut with no pen of its own, so the flock starts free; once a fence stands beside it, the fold joins that plot's rim, and each side the sheep can still leave by is a plain gap in the rim, no gate, so the player sees where the pen is not shut yet (Mario: an open gate read as a pen left open by mistake). The flock always waits at the same two spots in the fold's yard, in front of the hut, so placing fences never moves it and never hides the gap. A wicket swings open as a walker comes near and falls shut behind them. The flock is a cream sheep with a dark face and a black sheep with a white face. The black one sets off about a second later, and both wander a little off the line at their own pace, so they never walk in step. Penned in (a fence beside the fold and the garden out of reach), the flock does not walk out: it stays in its pen, the fold's yard and the fence plots joined to it, and grazes there after Bring to life, a few short strolls kept apart, then rest (Mario: the wicket is for people only). A flock stopped elsewhere (a river, a fence line away from the fold) grazes on the meadow it reached. The garden is two raised beds (cabbages, carrots) with a scarecrow, on a green base.
Aha: cut the map instead of connecting it; the river is the best fence.

**Lantern (`lantern`, goal `walk` with `lit: true`).** A night puzzle is one with a lit walk (`isNight`). A lantern stands on dry meadow (not in reeds), people walk past it, and it lights its own cell and the four around it. The windows of every house and mill, homes and the bakery included, light the cells beside it (Mario: windows glow; every lit window lights, 2026-12-17). A lit walk keeps to lit cells; a landing at either end of a ride must be lit, the water need not be. Light is a material, like water: at night every lit cell shows a warm pool while the player builds, except open water, which needs no light (a bridge keeps its pool, on the deck). Night look (Mario, 2026-12-17: cozy night within the same GPU budget): cool moonlit PMREM and directional moonlight aimed from the upper-right to match the CSS moon, a dark midnight shadow under the slab (never a pale glow), cool indigo crevice AO paired with warm golden bloom on glowing windows and lanterns, a soft halo round each lantern's lamp (cottages shine outward through windows and ground pools without washing out their roofs), moonlit sapphire water, a CSS twilight sky with moon, mist and two-layer twinkling stars, readable cream night HUD text, and 10 lazy GPU fireflies drifting over the board (1 overlay draw call, `2` draws total at rest).
Aha: a row of houses lights the street, so houses and lanterns compete for the same cells.

**Mill gate (`millgate`, start piece only).** The masonry block's successor: a wooden lift gate on meadow (Mario: meadow only in version 1; a water lock for the boat may come later). It opens while a mill orthogonally beside it turns (the anchor mill or a player's mill touching flowing water). Open, it lets people and sheep through. The pickaxe does nothing to it (no crack). The rule must read in the world, not only in text (Mario, 2026-12-17): two posts, a cross beam, a plank door on ropes and a winding drum with a cog at each end, so the gate visibly waits for a drive. A mill placed beside it gets a wooden drive shaft from the drum into its wall at once, before Bring to life. On Bring to life the wheel turns, the drum winds, the door rises, then people walk: a chain the player can follow. A walker stopped by a shut gate gets the gate lit with "put a mill right beside it and give the mill water"; the pickaxe is named only when the tray has one.
Aha: water opens the door.

Proof: `src/shared/verbs.test.ts` (rules and solver), and the solver was fuzzed against a brute-force search on 2,100 random 4x4 boards (2026-12-17). Known solver gap: a bridge on a puddle (water not joined to the spring) is never tried; it can matter only with a sheep goal. The four demo boards (one per verb) were retired on 2026-12-18; the real puzzles 9 to 16 teach each verb (see Daily Content For Judging).


### Landscape (decided 2026-12-07)

Fixed start pieces that take away one or more of the three things a meadow cell allows: **walk**, **build**, **water**. They shape the board so the puzzle needs no big cluster goals just to fill empty space (a goal of 3 trees is enough when the land decides where they fit). Only the player's pieces count toward goals; landscape never does. The pickaxe does nothing to any of them, and none show cracks.

| Piece | Walk | Build | Water | Look |
| --- | --- | --- | --- | --- |
| Fruit bush (`bush`, start piece) | yes | no | no | Low green shrub with red berries |
| Boulder (`boulder`, start piece) | no | no | no | Big grey-brown stone, no cracks |
| Rock (`rock`, ground) | yes | yes | no | Flat stones on the cell. Houses, trees and mills may stand on it |
| Reeds (`reeds`, ground) | yes | no | yes | Thin stalks with seed heads. The river may run through; once water is on the cell the reeds stand in it |

"Build" means house, tree, mill, wall, block and bridge. Refusals: `dry-ground` (water on rock) and `no-building` (anything built on reeds); a bush or boulder gives `occupied`. In puzzle data a bush or boulder goes in `start`, rock and reeds in `ground`. The decor drawer keeps its own flowers and fences, which never touch the rules; that is why the bush, not a flower bed, is the rule piece. The solver (`src/shared/solver.ts`) knows all four, and `solver.test.ts` checks it against a brute-force count.

Masonry rule (Mario, 2026-12-04): a bridge is a bridge, masonry is masonry. People and the boat pass **under** carved masonry, never over it. Carved on meadow it is a passage (gate, archway); carved on water it is an arch for the river and the boat, and walkers cannot use it. Only a bridge crosses water.

Emergent example: the same old stone building can be an archway for Mario or an arch for the river, never both (puzzle 4, "The old granary").

## Art Direction

Approved render target (Mario, 2026-12-07): [`docs/art/render-target.png`](art/render-target.png). The image is the reference for style and for the base rule. It does not fix layout: its grid is not exactly 6x6 and the spring has a cascade, which the game does not. Source image of the style: [`docs/art/render-target-source-v1.png`](art/render-target-source-v1.png). This section replaces the first bet of 2026-11-13 (clay look).

**Feel.** Cozy, charming, organic. Chunky hand-made shapes with soft rounded edges and slight imperfections, like a lovingly crafted toy village. Warm and bright, never dark or muted. Soft, never clean, smooth or synthetic.

**Camera and board.** Isometric diamond view, board corner toward the viewer. The board is a thick slab with softly rounded corners. Its sides show layered earth: an ochre band under the meadow, then warm brown earth. Cells read through soft, shallow seams pressed between them. The slab floats on a plain warm cream background with one soft contact shadow.

**Light.** Warm, low morning sun from the upper left, soft shadows falling to the lower right, gentle ambient occlusion where objects meet the ground. Lighting by time of day stays possible, but morning is the default.

**Palette.** Warm sage and yellow-green meadow; terracotta roofs; honey-ochre thatch; cream plaster walls; pale warm stone; caramel wood; bright turquoise water; ochre and brown earth; red berries; one muted blue on the villager coat. Saturated enough to feel cheerful, no neon, no pure black. Exact values live in `PALETTE` in `src/client/scene/look.ts` and are tuned against the target image side by side.

**Shapes.**
- Cottages: cream plaster, terracotta tile roof as chunky soft ridges, chimney, arched wooden door, small windows.
- Bakery: larger cottage with a thick honey thatch dome, a hanging wooden sign (no letters), and a sculpted 3D scored bread loaf crest on the roof so it reads as the bakery without a UI label.
- Watermill: pale stone with a terracotta roof and a large wooden wheel in the river.
- Wall: dry-stone wall of rounded pale blocks. A carved opening is a round arch. Carvable stone shows a visible crack.
- Boulders: big rounded grey-brown stones, no cracks. Bushes: round leafy blobs with red berries. Trees: round leafy crowns on short trunks. Reeds: tall green blades with pale seed heads.
- Water: glossy turquoise with soft ripples and small white foam where it meets the wheel or the boat.
- Villagers: simple peg-doll figures, no faces.

**Full-cell bases (readability rule).** Every object stands on its own distinct base that fills its whole cell edge to edge, so the player sees where each cell begins and ends and knows at a glance whether a villager can pass. Without it a small object on plain grass leaves a visible gap, and players expect to slip through diagonally (puzzle 5: Mario's house B1 and the wall C2 touch only at a corner). Bases in the target:

| Object | Base |
| --- | --- |
| Cottage, bakery | Cobbled yard |
| Watermill | Stone footing |
| Wall segment | Strip of packed earth along the cell |
| Boulder | Pale gravel |
| Fruit bush, reeds | Lush, darker green patch |
| Jetty, bridge | Their own planks |

Empty cells are plain meadow. Where two taken cells touch, even only at a corner, their bases meet with no grass gap. A base must never look like a rule piece. The amber pulse on a blocking wall stays as a fallback, not the fix.

**How the game draws it (2026-12-07).** All procedural three.js, no image files. Small canvas textures are painted at load (about 13 ms in all) in `src/client/scene/surfaces.ts`: cobbles, stone footing, packed earth, gravel, lush green, mossy litter, planks, meadow, slab side, plaster, thatch, ripples. Each gives a color map and a matching bump map. Values for light, bases and the camera live in `look.ts` (`LIGHT`, `BASE`, `CAMERA`, `LEVEL`). Choices made on the way:
- Trees stand on a mossy litter base. The table above does not list trees; without a base a tree left the grass gap the rule forbids.
- Camera raised to 45 degrees and the slab made thicker (bottom at -0.85), to match the target's steeper view and heavier slab.
- The sun follows the camera, so after a board turn the light still comes from the upper left of the screen.
- Meadow cells are soft raised pillows: a rounded shoulder that stays under the base top, a pressed seam between cells, a sunny yellow-green top, deeper green toward the seams, and large soft blotches across the board (`SEAM`, `MEADOW` in `terrain.ts`).
- Grass tufts: Mario asked for them. About a third of the empty meadow cells get one small tuft, off centre; a cell loses its tuft as soon as a piece stands on it (`TUFT` in `terrain.ts`). These are decoration. Their shadows must stay small and emerge directly from beneath the tuft, with no visible gap (Mario, 2026-12-14). The first version left tufts out, out of fear they would read as rule pieces.
- Cottages are toy-like: walls about 70% of the cell, as high as wide, soft rounded plaster with gentle waves. The gable end faces front with a deep-set arched door and small arched windows; the roof is a thick slab with rows of chunky tiles and a rounded ridge; a big chimney with a brick cap (`SHAPE` in `props.ts`). The bakery has thick, puffy thatch with rolled eaves. The mill walls are dry stones like the field walls. The first version had thin, tall bodies and paper-thin roof planes with the door under the eave.
- Wall stones are cut blocks (flat faces, small bevel, corners pushed about per stone) in six tints, over a dark mortar core that shows through open joints; the top course is split front and back. The first version used puffy rounded boxes in one pale tint and read as sandbags.
- Cobbles are honey-tan rounded squares, domed and lit from the upper left, packed with tight dark-brown joints (`COBBLE` in `surfaces.ts`). The first version drew pale flat ovals.
- The boat is an open rowboat (`ROWBOAT` in `props.ts`): planked hull with a blunt stern and a pointed bow, rim rail, two benches, floor boards, a pair of oars and a bow rope. It replaced the sailboat, to match the target.
- Foam: a scrolling bubble patch and two clumps of white bubbles under the mill wheel, shown only while the wheel turns. The wheel sits lower so it dips into the water.
- Side-by-side sheets of the target and the game: `docs/art/compare-p1.jpg`, `compare-p5.jpg`, `compare-p7.jpg`; close-ups: `detail-wall-foam.jpg`, `detail-cobbles-boat.jpg`, `detail-houses-meadow.jpg`.

**Art review loop with Codex (2026-12-07).** Each round sent the target and the game side by side to Codex (`gpt-6.2-sol`, high effort) for a numbered list of gaps and a 0-100 score. The changes it drove:
- Camera: a long-lens `PerspectiveCamera` (22 degree vertical field of view) at 53 degrees elevation and 47.5 degrees azimuth, in place of the orthographic camera. Near cells now look a little larger than far cells, as in the target. `fit()` finds the distance that fits the board into the free area and uses `setViewOffset` for the UI insets.
- Light: neutral tone mapping, a softer warm sun and a warm cream fill (`LIGHT` in `look.ts`). Variance shadow maps (`VSMShadowMap`, radius 14) give smooth soft shadows; PCF showed a stipple. The floor shadow has two layers: a tight umber footprint under the slab and a broad soft square pushed away from the sun (`FLOOR_SHADOW` in `terrain.ts`). The page backdrop and the share picture use the same cream-to-peach radial gradient.
- Meadow: the ground grid packs its samples toward the cell borders (`EDGE_DENSITY`), so each pad has a rounded shoulder and a narrow seam that wanders a little. Each pad gets a seeded olive or honey tint. Large pressed sprig shapes in the color and bump maps.
- Water: clear-coat glaze with a scrolling ripple normal map, darker pools that drift, a pale shallow margin, a broken bright meniscus, and a wet edge that wanders off the channel line (render only, `WATER_EDGE_WARP`).
- Slab side: a rolled ochre lip that swells around the board, a thin honey lip at the top, large cocoa earth clumps below.
- Last pass (Mario's focus: chunky rounded shapes, soft low-noise shading, reference colours): most speckle layers removed, bump strengths cut to 0.5 to 0.9 (per base in `BASE_BUMP`), feathered mottles on plaster and slab side, thicker thatch and timber, rounder cottages with a larger door, crowned tiles with smooth normals, colours for meadow, water, wood, tiles, stone, slab, backdrop and light taken from Codex's reading of the reference. Bases on the four outer corner cells follow the slab's rounded corner (`trimToSlab` in `diorama.ts`, `CORNER` 0.25).
- Props: running-bond roof tiles that vary in thickness, length and tilt, with separate ridge caps; thatch with a drooping cap and long eave bundles; bigger windows with a dark reveal; two-course chimneys; leaf crowns of small welded olive lobes; two staggered rows of real domed cobbles around cottages; rounder wall stones; thicker bridge deck and wheel rims.
- Cost: about 280k to 360k triangles (shadow pass included) and about 115 to 142 draw calls per board. Codex scored 72 at the start and 93 to 94 over the last six rounds; it never gave a 1:1 verdict. Sheets: `docs/art/review-loop/`. A phone-size check (375x812) at about 150k triangles had a p95 frame time of 9.6 ms on this Mac. Not yet measured on a real phone.

**Visual polish pass (2026-12-08, Mario).** Focused on the two largest remaining gaps against `docs/art/render-target.png`:
- **Water and riverbanks (`src/client/scene/water.ts`, `terrain.ts`, `diorama.ts`, `look.ts`, `props.ts`):** Extracted water into `WaterSurface` using a 256×256 per-board depth/flow/direction `DataTexture` and a custom `onBeforeCompile` `MeshPhysicalMaterial` shader (keeping VSM shadows and clearcoat gloss). Replaced coarse vertex `alphaTest` with smooth per-pixel anti-aliased shoreline feathering, a bright organic white meniscus, flow-aligned waving current ribbons, sparse morning sparkles, and a glossy turquoise cross-section rim wherever the river meets the board edge (above a continuous ochre earth band). Riverbanks meander gently (`BANK_WARP`) and roll smoothly in lush mossy green (`meadowBank` / `meadowBankDeep`) right to the waterline instead of an orange mud collar; `BASE.bottom` deepened to `-0.11`; `Diorama.shapeBase` conforms every cell base (`lush`, `cobbles`, `gravel`, `litter`, `earth`, `footing`, `planks`) and perimeter cobble/gravel band (`base-pebbles`) to the exact same `Terrain.bankDigAt` river curve (updating live on water place/undo), so bushes, houses, boulders, mills, walls, and trees round organically into adjacent water just like meadow; subtle painted waterline ripple rings added around the rowboat and river reeds.
- **Bakery and cottages (`src/client/scene/bakery.ts`, `props.ts`, `surfaces.ts`, `look.ts`, `game.ts`):** Rebuilt the bakery with a plump cushion-hipped golden thatch dome (`buildThatchDome`), an extended right-side hanging wooden sign (`buildHangingSign`), and a chunky 3D toasted scored bread loaf on a dark-walnut rooftop crest (`buildBreadCrest`), removing the redundant `"Bakery"` DOM name tag (`src/client/game.ts`). Warmed cottage/bakery lime plaster (`warmPlaster` with subtle warm shadow bounce) so shaded walls stay butter-cream instead of grey. Unified cottages and mills on the same chunky, plump, softly rounded terracotta tiles (shared quantized `crownedTile` geometry, `seg = 1`, rich terracotta palette `#d96839`, 4 chunky courses/columns with hand-laid tilt variation), trimming ~60k triangles on multi-house boards.
- **Stone walls and carved archways (`src/client/scene/wall.ts`, `props.ts`, `surfaces.ts`):** Extracted walls into `buildWall` with bright warm-ivory limestone blocks (baked per-stone tint and seam occlusion in vertex colours so every wall cell bakes into 1 stone draw call), 3 staggered running-bond courses, and a recessed vertical zig-zag fissure on uncarved segments instead of surface sticks. Rebuilt carved archways with a 100% open floor (removing the stray footing slab across land openings), wide `0.50`-cell clearance, chunky 3-block jamb pillars, and 7 true trapezoidal wedge voussoirs rising proudly over both land paths and rivers; warmed the packed-earth path texture (`earth` in `surfaces.ts`) with sun-baked terracotta clay and small pebbles.
- **Flora (`src/client/scene/flora.ts`, `props.ts`, `terrain.ts`, `surfaces.ts`):** Extracted sculpted clay flora into `flora.ts` matching `docs/art/render-target.png`: fruit bushes rebuilt as cohesive shingled mounds of plump teardrop leaves crowned with glossy coral-red `MeshPhysicalMaterial` berries over an overlapping carved leaf-carpet `lush` texture; reeds rebuilt as tight sculptural clumps of tall arching rounded clay blades, thick warm caramel stems, elongated spiral-tufted cream-peach plumes, and white foam splashes in water; meadow grass tufts rebuilt as cute 3-bud fans of plump sunlit olive-pistachio clay buds facing gently toward the camera.
- **Boulders and trees (`src/client/scene/boulder.ts`, `tree.ts`, `props.ts`, `surfaces.ts`, `look.ts`):** Extracted boulders into `boulder.ts` and trees/oaks into `tree.ts` sharing a 256px procedural polymer-clay swirl map + bump pair (`getClayTextures`). Boulders rebuilt as smooth plump warm dove-taupe clay domes (replacing dark brown ochre-tinted spheres) with seamless isotropic clay-swirl relief, 2 nested rounded satellite stones (one subtly lichen-kissed), and chunky 3-bud green clay sprout clusters hugging the base seam over tightly packed creamy-ivory `gravel` cobbles. Trees and oaks rebuilt with stout vertically fluted chestnut-caramel trunks, 6–7 chunky curved spreading clay roots gripping a soft feathered mossy `litter` floor, and a broad plush 3-tier multi-lobed cloud canopy with hand-pinched leaf folds and rich sunlit-olive-to-crevice AO shading (2 baked draw calls per tree or boulder).
- **UI icons and free 360° turntable orbit (`src/client/icons.ts`, `game.html`, `game.css`, `game.ts`, `scene/diorama.ts`):** Replaced text labels in the piece tray with custom hand-crafted SVG icons matching the diorama palette (keeping `aria-label` and hover `title` tooltips) and swapped the bottom Unicode action glyphs for crisp SVG icons. Removed the two 90-degree rotate buttons in favour of free 360-degree horizontal turntable dragging on touch and mouse (with gentle inertia, sun following the camera, and rotation-invariant bounding-cylinder framing so spinning never scales the board).
- **Miniature studio rendering pipeline (`src/client/scene/studio.ts`, `look.ts`, `diorama.ts`, `props.ts`, `perf.ts`):** Added a procedural warm studio softbox environment map (`buildStudioEnvironment` via `PMREMGenerator`, 0 KB external assets, rotating live with the camera azimuth via `scene.environmentRotation.y`) paired with sculptural morning light (`LIGHT`, tightened VSM penumbra `shadowRadius: 3.6`, reduced flat fill so shadows stay warm and rich). Added single-pass 4× MSAA HDR rendering with resolved 24-bit depth (`StudioPipeline`), dual-scale horizon AO (`0.625×` res with 7-tap depth-preserving bilateral denoise), full-res depth micro-cavity & convex clay ridge catchlight, Jimenez multi-bounce warm clay AO tinting (preserving saturated turquoise in water crevices and warm toasted bisque/terracotta in clay crevices), delicate sunlit highlight bloom, photographic clay vibrance/contrast, and whisper-subtle macro tilt-shift depth blur at extreme board corners — preserving clean premultiplied alpha for `game.css` and transparent `capture('still')` stills (~100 fps / p95 ~11 ms at 375×812 and 900×900 in headless Chromium). Regenerated all 8 inline stills (`src/client/stills/puzzle-1..8.webp`).
- **Cast silhouettes — Mario & Barb (`src/client/scene/cast.ts`, `cast-mario.ts`, `cast-barb.ts`, `props.ts`, `life.ts`):** Replaced the 3-mesh peg-doll walkers with distinct faceless sculpted polymer-clay figurines so Mario (fisherman) and Barb (miller) read unmistakably as a boy and a girl from every turntable angle and on phone screens: Mario wears a sturdy blue peacoat with wooden buttons, tucked sleeves & cuffs, grounded dark-leather boots, an oatmeal rolled knit scarf, chestnut nape hair, and a jaunty ribbed rolled-cuff fisherman's beanie; Barb wears a cinched honey-ochre pleated A-line dress, a hugging cream-linen miller's apron with waist sash & back bow, puffed sleeves, dainty shoes, and sleek parted chestnut hair gathered into a plump twisted high-back bun wrapped with a warm rose-coral ribbon & mini bow. Each character merges all sub-parts into one cached indexed `BufferGeometry` sharing one vertex-colored matte clay material (reducing walker draw calls from 3 to 1 per character, ~2.5k–3.3k tris, zero per-spawn allocations, ~100 fps / p95 10.7 ms at 375×812).
- **Victory celebration choreography (`src/client/scene/celebration.ts`, `celebration-fx.ts`, `diorama.ts`, `studio.ts`, `props.ts`, `game.html`, `game.css`, `game.ts`):** After Bring to life meets the required goal (scaling up for 3-star perfection), the diorama bursts into a warm, hand-crafted tabletop celebration with zero latency: a feathered golden sunlight ripple wave, a radial polymer-clay squash-and-stretch breath across every piece, goal-anchored 3D sculpted golden clay stars popping above each completed landmark in frame-accurate sync with the Victory Stamp Card & header stars, pooled single-draw-call instanced clay confetti petals, sunlit golden motes, cozy chimney smoke puffs curling from every cottage/home/bakery flue, warm candlelit hearth window glow (`windowPaneMat` catching the studio composite's natural bloom), joyful walker hops/twirls and buoyant boat bobbing, a studio golden-hour lighting swell (`StudioPipeline.setCelebrationGlow`), and an interruptible hero turntable showcase & subtle macro breath zoom. Respects `prefers-reduced-motion: reduce`, persists a gentle living afterglow (chimney smoke, flickering hearth windows, motes, affectionate idle hops) until the player edits or restarts, and adds only +5 draw calls / ~6k tris at peak with zero per-frame allocations (~95–100 fps / p95 10.5 ms at 375×812 and 1200×800; +0 draws at rest).

**Avoid.** Dark or muted grading, smooth plastic surfaces, sterile cleanliness, flowers and other clutter on rule cells (a rule piece never looks like decoration), pixel art, voxel or blocky low poly, kawaii faces, glowing effects, Reddit logos or mascots.

## Readability Rules (proposed)

- **Water is always live.** It visibly flows from the spring through placed water tiles at all times, so the player always sees where the channel stops.
- **Characters and machines only move on Bring to life.** That keeps the payoff moment special. Materials show their state while the player builds (water flows), machines and characters do not (mill wheels stand still until the run). Playtest 2026-12-09: a wheel that turned in build mode made a player think the goal was met, and they never pressed Bring to life.
- Carvable materials show a visible crack texture. Non-carvable ones never do.

## Pickaxe Rules

The tool is a **pickaxe**, not a hammer: it reads as "dig into stone", not "build".

1. **Material rule:** the pickaxe affects only stone walls (the masonry block left on 2026-12-17; the mill gate opens by its mill, never by the pickaxe). Wood, houses, trees, water, meadow, and decor are immune.
2. **Anchor rule:** fixed puzzle tiles (spring, jetty, character homes, landmarks) are never affected, whatever their material.
3. **Sculpt, never destroy:** one strike cuts one opening, and the object stays. The result depends on context: masonry (wall or block) on meadow becomes a passage for walkers (gate, archway), masonry on water becomes an arch for the river and the boat. Nobody walks on top of masonry. A carved object cannot be struck again. Removing an object is a different verb: undo.
4. **Resource:** uses come from the daily set (for example 0 to 3). Undo refunds them.
5. **Feedback:** selecting the pickaxe highlights strikable cells and dims the rest. A tap on an immune cell gives a "tink" bounce and consumes nothing.

These rules prevent brute-force clearing: the player cannot plough the diorama, only open passages in masonry.

Reference: in Tiny Glade, openings appear where a path meets a wall (door, wider path gives an arch, fence gives a gate). In Townscaper, arches emerge from block configuration. Both treat an opening as sculpting an existing structure, never as destruction. Our pickaxe keeps that meaning but makes openings a counted daily resource.

## First Five Minutes (example day)

**Daily scene:** "Mario the fisherman must get home before the storm."
**Main goal:** ⛵ the boat reaches the jetty.
**Stars:** ★ Mario walks from the jetty to his house with dry feet. ★ Three houses stand together. ★ The mill turns.
**Daily set:** Water ×8, Masonry block ×1, Bridge ×1, House ×2, Mill ×1, Pickaxe ×1.

Starting 5×5 board (S spring, J jetty, H Mario's house, O old oak, `.` meadow):

```
   1 2 3 4 5
A  S . . . H
B  . . . . .
C  . . O . .
D  . . . . .
E  . . . . J
```

| Time | Player sees and does | Design intent |
| --- | --- | --- |
| 0:00 | In the feed: the post preview is the live diorama in warm morning light. Title: "Diorama #N · Mario must get home before the storm". | The first frame sells the game with no text to read. |
| 0:05 | Tap. The camera eases in. The scene sentence appears, then the goal chip ⛵ and three star chips. | One sentence of stakes. Goals are visible before any action. |
| 0:10 | Tray at the bottom with counts. First-run hint: a ghost hand drags Water next to the spring. Water settles in with a soft squash and starts flowing. | Teaches the verb in one gesture. Instant tactile feedback. |
| 0:40 | The player extends the river. The flowing water shows where it stops. The oak sits on the short diagonal, so the river bends. | Discovery through constant visible state. |
| 1:00 | The player presses Bring to life early. The boat sails and bumps at the end of the channel with a small "?". | Teaches that Bring to life is a free test, not a submit button. |
| 1:30 | River done. Bring to life: the boat reaches the jetty. ⛵ ✓ with a soft celebration. Mario steps out, walks to the bank, and stops with a splash: the river is between him and his house. Star 1 stays empty and shows why. | The failure shows its cause. The player knows the next problem without being told. |
| 2:00 | The player places the bridge. Or places the masonry block on the river: the water stops. A hint pulses on the pickaxe. Strike once: an arch opens and the water flows again, but Mario still needs the bridge (since 2026-12-04 nobody walks over masonry). | The pickaxe moment. |
| 2:45 | Houses next to Mario's home, the mill on the bank. Bring to life: the boat sails, the wheel turns, Mario walks home, lights turn on. ★★★ | Full payoff. Every system moves at once. |
| 3:15 | Decorate: an unlimited decor drawer (flowers, fences, lanterns) that never touches the rules. | Design expression without breaking the puzzle. |
| 3:45 | Photo mode: rotate 90°, zoom, frame. Capture. Result card: `Diorama #N · ⛵ · ★★★` over the frame. Share as a comment in the post. | Organic sharing. The artifact is the share card. |
| 4:15 | Results: tomorrow's teaser ("Tomorrow: Barb's mill runs dry"), countdown, streak. The comments below show other players' dioramas. | Reason to return. The community sees many different solutions to the same day. |

## Findings From This Walkthrough

1. **Judges will not play day 1.** They play whatever day is live during 2026-12-09 to 2026-12-16. Onboarding must be first-run hints that work on any puzzle, not a tutorial level. Plan a weekly difficulty curve (easy early in the week) and make the judging week start gentle.
2. **Decor needs its own unlimited drawer.** Leftover puzzle tiles are too few to express style if the set is tight. Decor items never affect rules.
3. **Live water is the main readability tool.** Without it, the player guesses where the channel breaks.
4. **The pickaxe needs one taught moment.** Placing masonry on water and seeing the flow stop is the setup. The hint must be gentle and must not give the answer.
5. **Masonry on water blocks the flow until carved** (decided 2026-11-13).

## Gameplay Direction: Trick Of The Day

Chosen by Mario on 2026-12-04 after the iPhone playtest of the spike build ("technically solid, not fun yet"). Scope at first: puzzles and the first minutes only. After Mario played the build (2026-12-04), the rules changed: see Rule Changes After The First Play below.

### Diagnosis

Missing experience: the **"aha!" moment** (Mastery › Strategy). Causes found in play and in the engine:

1. **Unreadable start.** The boat is not visible, the spring does not read as a water source or as the boat's start, and nothing shows which house is Mario's and which is the bakery. The player guesses, so the result depends on luck. This breaks the fairness rule in practice.
2. **Bring to life adds no information.** Live water already shows whether the boat and the mill succeed; house clusters are visible. Only the walk goal is unknown before the run, so Bring to life confirms instead of testing.
3. **No star tension.** Puzzle 1 leaves 1 water, the masonry block, and the pickaxe unused; puzzle 2 leaves the masonry block. Stars never take tiles or cells from each other.
4. **Main goal is a straight line.** Puzzle 1 main goal took 5 taps and about 20 s; 3 stars took under 1 min (target: more than 60 s).
5. **The best trick is optional.** The masonry underpass is the most interesting move, but a bridge does the same job more simply.
6. **Repeats during judging.** Three puzzles rotate, so judges see the same puzzle every 3 days.
7. **UX:** the board shifts about 40 px when the result panel opens or closes, so the next tap lands on the wrong cell; the board uses less than half the screen height.

### Puzzle Design Rules

1. **One trick per puzzle**, taken from the rules. Trick catalog:
   - **Gate or archway:** carved masonry on meadow lets walkers through a start wall, hedge, or old building.
   - **Water arch:** water laid under start masonry, then carved: the river passes through (walkers still cannot).
   - **Stone for one, not both:** one piece of masonry is either a passage for walkers or an arch for the river; the trick is choosing which.
   - **Straight crossing:** a bridge needs a straight stretch (or the river end) with land on both sides, so the river must run straight where the walk crosses it.
   - **Shared bridge:** gates let two walkers use the same single bridge.
   - **River through the village:** riverside goals pull the river past the houses instead of around them.
   - (Retired 2026-12-04: the underpass, walking on top of carved masonry.)
2. **Sets: slack is welcome (updated 2026-12-17).** Start from the set the trick needs, then add slack freely when it makes the puzzle more fun to play and to look at:
   - **Breathing slack** (e.g. `+1 water` on #2, #3, #6, #7, #8) gives expressive river shapes and several creative 3-star solutions.
   - **Flourish pieces** (e.g. `tree: 1` on #2, not required by any goal) serve Creativity (Design/Construction) so players can compose a richer, more personal diorama.
   - A spare tool of any kind is fine (#6 has a spare pickaxe). Slack is no longer declared or tested per puzzle. The only guard is rule 3: the obvious plan must still score 2 stars. (Retired 2026-12-17: the exact-set test and `INTENTIONAL_SLACK`.)
3. **The obvious plan scores 2 stars.** The trick earns the third star. Stars compete for the same cells (the river, the house cluster, and the walk path want the same area).
4. **Main goal needs one real decision, and varies.** It is never met on the start board (a walk main goal needs a start wall in the way). Over the judging week the main goals mix: 3 walks, 2 mills, 2 boats, 1 riverside (Mario, 2026-12-04: "the boat reaches the jetty" every day is boring). Bring to life stays the payoff. The goals show as a paper note (Mario, 2026-12-07: the chips were unreadable): a "To finish" box for the required goal, then "Bonus stars" with one star line each. The share card shows a mark per main goal type (`MAIN_MARK` in `src/shared/puzzles.ts`).
5. **Bring to life shows where the plan breaks.** The walk goal must be the star that the obvious plan fails, so the run reveals new information.
6. **Readable trick, never guesswork.** A player who reads the board and the tray can find the trick. Gentle hint: after the second Bring to life run below 3 stars in a session, the puzzle's hint tool pulses in the tray and one line states a rule that is possible (for example "Masonry can stand in the river."). The hint never shows a cell.
7. **Proof per puzzle.** `src/shared/puzzles.test.ts` proves with the solver (`src/shared/solver.ts`) that a 3-star solution exists, keeps a trap fixture (the obvious plan) at main goal plus 2 stars, checks that the main goal is unmet on the start board, and checks the openness floor (rule 8). When a start board changes, re-find the trap with `tools/find-traps.ts` (it lists the rivers that meet the main goal and which star each houses, trees and mills layout misses).
8. **Openness: 3 to 10 plans (rewritten 2026-12-17).** Measure with `openness` in `src/shared/solver.ts`. A **plan** is a way to solve the structure: the river, the carved stone, bridges and dams. Houses, trees and mills do not count, and two plans that differ by moving one piece are the same plan (water that enters the jetty from the left or from the right is one plan). A **layout** is a three-star diorama with every piece, so it also counts where houses, trees and mills stand. Standard: **3 to 10 plans and at least 10 layouts (no upper limit on layouts).** Why: the first standard (2 to 3 plans, 10 to 50 layouts, 2026-12-07) fought one-answer puzzles, but Mario's hand-made #6, #7 and #8 landed at 5, 8 and 6 plans (56, 679 and 81 layouts) and played better: open puzzles give players freedom and creativity while the trick still takes thought. Mario then set the line (2026-12-17): 2 plans is too few, more than 10 is too loose, and new puzzles stay within 3 to 10 for now. The real guard against an easy puzzle is still rule 3 (the trap scores 2 stars). The tests search up to 5,000 layouts; a puzzle that reaches the cap fails. **Week 1 exceptions** (built under the old standard, 2 plans each, `PLANS_MIN_EXCEPTION` in `puzzles.test.ts`): #1, #4 and #5. Remove an id when it is reworked to 3 plans. Measured 2026-12-17: #1 2 plans / 95 layouts, #2 8 / 48, #3 6 / 85, #4 2 / 12, #5 2 / 18, #6 5 / 56, #7 8 / 679, #8 6 / 81. Skill: `.agents/skills/puzzle-design/SKILL.md`.
9. **Landscape carries the constraint — prefer soft terrain over hard blockers (updated 2026-12-09).** Use `reeds` and `rock` to guide flow organically before adding `bush` or `boulder` blockers, so goals stay small, the board looks natural, and there is no dead empty space. Do not force a big cluster goal (6 or 8 trees side by side) to make a puzzle tight.

### Daily Content For Judging

16 hand-made puzzles in `src/shared/puzzles.ts`: ids 1 to 8 for the judging week (2026-12-09 to 2026-12-16) and ids 9 to 16 for week 2 (from 2026-12-17, one new verb at a time, combinations only in 15 and 16); the rotation repeats after #16. Plans and layouts are measured by `openness` (Puzzle Design Rule 8: 3 to 10 plans and at least 10 layouts, since 2026-12-17). Status 2026-12-17: all 8 puzzles meet the standard; #1, #4 and #5 (2 plans) by agreed exception. Rotation order (Mario, 2026-12-08): the trick and the main goal change from day to day (pickaxe days are not back to back at the start) and the week ramps from Easy to Hard. Ids match the days: id N shows on day N of the rotation (renumbered 2026-12-08, old to new: 1→1, 3→2, 4→3, 5→4, 8→5, 6→6, 7→7, 2→8; notes written before that date use the old ids). The order is pinned in `engine.test.ts`.

| Day | # | Title | Difficulty | Main goal | Trick | Plans | Layouts |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-09 | 1 | Barb's mill runs dry | Easy | Mill | Water arch through the town wall; the river bends so Barb keeps her side | 2 | 95 (exception, see rule 8) |
| 2026-12-10 | 2 | Houses by the water | Medium | Riverside (3) | The river bends around Mario's row, so his street is the riverbank. Uses bush (`C1`), reeds (`C5`, `D1`, `D2`), rock (`E2`), `+1` breathing water (`water: 8`), and a flourish tree (`tree: 1`) for diorama design | 8 (exception, see rule 8) | 48 |
| 2026-12-11 | 3 | The old granary | Medium | Walk (Mario) | Granary = Mario's archway; the river passes the hedge under the wall; the bridge lands at the bakery door. Uses reeds (`C4`), rock (`B4`), `+1` breathing water and a flourish `tree` (reworked in the local editor 2026-12-10) | 6 (exception, see rule 8) | 85 (exception, see rule 8) |
| 2026-12-12 | 4 | Two errands | Medium | Boat | One bridge, two errands. Gates in the wall let Mario and Barb share it. Two plans: the river passes the wall through the arch at C3 (bridge on the north bank, one gate at C2), or through the open gap at C4 (bridge in the gap, gates at C3 and C5) | 2 | 12 |
| 2026-12-13 | 5 | Lantern night | Hard | Walk (Barb) | The river runs through the village along Barb's row of houses, not around it. An orchard in row C shuts the river out of the middle, so it enters from the north bank and turns down column 5; the bridge stands by Barb's end or by the jetty. Uses bushes, a boulder, rock, reeds | 2 | 18 |
| 2026-12-14 | 6 | The old gatehouse | Medium | Mill (Barb's) | The river passes the wall by the spring, not through the gatehouse, so Barb's corner stays free for houses A bush in D1 closes the river's way round the west edge. `+1` breathing water and a spare pickaxe | 5 | 56 |
| 2026-12-15 | 7 | Behind the wall | Hard | Boat | Three parts of the old wall still stand (the rest are boulders): one is the arch for the river, one the gate for Mario, and the bridge stands where he crosses, by the granary side or round the orchard. Mario's neighbours must leave him a way out. Uses bushes, boulders, reeds. `+1` breathing water | 8 | 679 |
| 2026-12-16 | 8 | The spring house | Hard | Walk (Barb) | A bridge at Barb's front door: the river runs straight along her street, so the bridge is her front step and her neighbours live on the riverbank. The obvious river hugs the wall, where the bridge's far end must be the gate and Barb's houses end up away from the water. The fallen wall (boulders) leaves three plans: river by her door, or along the wall with bridge and gate at C2/D2 or C5/D5. Uses boulders, reeds. No pickaxe trick: one strike is a plain gate. `+1` breathing water | 6 | 81 |
| 2026-12-17 | 9 | A gate that waits for water | Easy | Walk (Mario) | First mill gate: it lifts only while a mill right beside it turns, and that is the walled pocket at C4, so the river must reach B4. The 3-star river runs on past the houses (the spring is bank too). Uses reeds (`E5`) and `+1` breathing water, `tree: 3` for the forest star | 4 | 24 |
| 2026-12-18 | 10 | The river is a road | Easy | Boat | First landing, no bridge: Mario's boat calls at every landing, so one landing on each bank carries him across the river. The 3-star river also bends past his houses. Uses reeds (`B5`, `E1`) and `+1` breathing water | 4 | 206 |
| 2026-12-19 | 11 | Keep the cabbages | Medium | Sheep | First fence: the river from the spring is the sheep's wall and a fence closes the gap at its end, because Barb walks through the wicket. A house in the gap would shut her out (the trap). One fence and one house, so the river is part of the wall. `+1` breathing water | 5 | 3195 |
| 2026-12-20 | 12 | Light the way | Medium | Walk, lit (Barb) | First lantern: a row of houses lights the street, so houses and lanterns compete for the same cells. The houses light most of the way and one lantern fills the gap. Uses a boulder (`C4`) and reeds (`A4`), `+1` lantern | 5 | 206 |
| 2026-12-21 | 13 | One wheel, two doors | Medium | Boat | Mill gate again: one mill in the wall's corner (C4) drives both gates, and Mario passes both. The river must dip from the jetty row to B4, so the obvious river along row A leaves the gates shut. Uses reeds, `+1` breathing water | 4 | 19 |
| 2026-12-22 | 14 | Both banks | Hard | Boat | Landing with the bridge: the bridge by the bakery is Mario's way, and the boat carries Barb from upstream to her mill (the wall cuts the east bank). The obvious plan builds the bridge only. Uses reeds | 4 | 51 |
| 2026-12-23 | 15 | Open door, closed flock | Hard | Walk (Barb) | Mill gate with fence and sheep (first combination): the open gate lets the sheep through too, so a fence behind it stops the flock and lets Barb pass. The star "the sheep stay out" holds on the start board (the gate is shut) and is lost when the gate opens without a fence | 6 | 85 |
| 2026-12-24 | 16 | Night ferry | Hard | Walk, lit (Barb) | Lantern with landing (second combination): water needs no light, so the boat is the cheapest lit road; only the landings and the stretches on land need light. The obvious plan lights a walk on foot and never sails the boat. Uses boulders and reeds | 8 | 2448 |

The 3 spike puzzles left the rotation; they stay in `src/shared/paper-puzzles.ts` as engine fixtures. Puzzle 4 uses start pieces of kind tree (a hedge); this is puzzle data, not a rule change.

### Rule Changes After The First Play

Mario played the Trick of the Day build on 2026-12-04. Decisions (all four as recommended):

1. **Varied main goals** from the existing goal types, no new type. See Puzzle Design Rule 4.
2. **Every house counts.** In "houses stand together" and "houses stand on the riverbank", placed houses and the cast's homes (Mario's, Barb's) both count; the bakery and mills do not. Engine: `HOUSES` in `src/shared/engine.ts`. Chip rule texts say so.
3. **Bridges span the river.** Exact rule in the tile catalog (engine `bridgeSpan`, refusal `needs-banks`). The bridge keeps the banks it was built between (`Cell.span`), and the scene turns the deck to match.
4. **Nobody walks on masonry.** See the masonry rule under the tile catalog. The underpass trick is retired; puzzles 2, 4, 5, 6 and 8 were redesigned (the whole week was re-proved). The masonry block left the player's daily sets.
5. **Neighbouring houses face one way** (scene only): a straight row faces across its length, a group faces where most of its members see a street or the river (`buildingTurn` in `src/client/scene/diorama.ts`). Merging them into one mesh waits for the art pass.

### First-Run Package

Built 2026-12-04 (checked in the browser pane at 375x812; phone check pending):

1. The boat waits in the spring pool from the start, and sails out from there on Bring to life.
2. Characters wait at their own door, on the side that faces the camera. Walkers are 1.35x larger (`ACTOR.walkerScale` in `look.ts`).
3. Name tags over the fixed pieces: Mario and Barb (with their colour), the mill's owner, and the old oak when a goal names it. The spring and the jetty get no tag on screen (they took too much room); the goal texts still name them. The bakery carries a 3D rooftop bread loaf emblem instead of a text tag (2026-12-08). Tags are DOM, so share pictures stay clean.
4. A tap on a goal chip highlights its places (walk: start and end; boat: spring and jetty; houses: the home) and states the rule behind it (for example "Houses count when their sides touch.").
5. The result card and hints float above the tray and never move the board. The tray is one row.
6. **Onboarding on the daily board** (2026-12-12). In Mario's playtests some players missed the hand cue. Two r/Devvit reviewers liked the animations and wanted to see how the tools work and where they cannot be used. Keep the written goals available and teach through play. See [the onboarding modules](CODEBASE_MAP.md).
   - **First visit.** Highlight the main goal and its locations. Keep bonus goals folded on phones. Wait for **Next** before suggesting Water for a river objective or the Pickaxe for a walker blocked by stone. Show a short tap from just above the tool or tray. Show a drag to the board only after selection. Idle reminders replay the hand without refreshing the message. Until Next or Skip tutorial, disable the board, goals, tray and game actions. During a guided placement, enable only the requested tool. Use the same cells for the mask, board highlights, taps and drops. Keep the lesson active on a miss without spending a piece, adding an undo step or showing an error. Restore normal choices after success or dismissal. The opening tests verify that each suggested starting cell still allows three stars.
   - **First run.** Let the first placement animation confirm the move. Keep building quiet during pauses and after bonus goals. Highlight Bring to life only when the main goal is met. Players can run early and skip that cue. Remove the mask during the simulation. A failed attempt highlights Undo and Restart. A win with stars remaining introduces the bonus goals after the victory card closes.
   - **Playtest feedback, 2026-12-12.** On the December 9 mill puzzle, Mario placed one water tile and paused. The prompt to keep building gave way to a Bring to life spotlight while he was still planning the river. The competing cues felt cluttered. Give players time to consider their next move after the first placement.
   - **Tool lessons.** Water, Bridge, House, Tree, Mill and Pickaxe each have a demonstration and placement rules. Hover or drag to preview a move. While teaching, suppress hover, drag and refusal messages, including over fixed pieces. Restore normal feedback when the lesson ends. Valid Water targets stay silent.
   - **First water under stone.** Players could not tell whether their water landed under a wall or block. If a pickaxe can carve that cell, spotlight it and the Pickaxe together. After selection, show only that cell until the player acts. Remember this lesson across days on the same device.
   - **One message at a time.** Use the space above the tray on phones and the left column on wide screens. Queue save warnings and share results during a lesson. Start their display timers when visible. Outside lessons, prioritize these results, errors, requested feedback, previews, guidance, daily hints and ambient tips in that order. Use compact instructions on screens up to 700 px tall.
   - **Spotlight.** Keep the board interactive after the goal step. Follow the controls and projected cells through camera and layout changes. Reduced motion keeps the cutouts and skips the hand and transitions.
   - **Controls.** Skip tutorial on the first visit turns off automatic tool lessons. Skipping a replay preserves the original preference. With a piece selected, ? explains it. Otherwise ? reopens the tour. Keep the daily hint separate. Store progress in `clayhaven:onboarding` and honor the earlier `diorama:coached` flag.
   - **Blocked exit.** After Bring to life, a question mark alone left players unsure why Mario or Barb stayed home. If a walker has no first step, spotlight adjacent pieces the player can remove in one tap to open an exit. Name the walker and demonstrate tapping a piece with no tool selected. Give this feedback priority over retry and wall hints, including for bonus walks. After a win, wait for the victory card to close before showing the cue. Editing the board cancels the pending cue. Removing one blocker or choosing Got it ends the cue.
7. When a walker is stopped by masonry, Bring to life ends by lighting that wall (amber pulse and ring) and saying "A wall stops Barb. The pickaxe can open it." This route hint uses `walkBlockers` in `engine.ts`.
8. Bring to life pulses in scale (a gold glow was almost invisible on the warm background) with the first run cue during the tour. Outside the tour it pulses whenever the village has changed since the last run.
9. Pieces can be dragged from the tray onto the board as well as tapped, then tapped on a cell (playtest 2026-12-09: a player tried to drag first). A drop never takes a piece back, a tap does.

The spring now looks like plain water (a channel that is always full, the same water as placed tiles); it has no name tag on screen. Not done: a larger board on phones (the board already fills the screen width).

## Paper Prototype

Kit: [prototype/paper-kit.html](prototype/paper-kit.html) (print on A4: rules card, 3 puzzles, cut-out tiles, facilitator solutions). Source of truth for the paper rules, puzzles, and solutions: [prototype/paper_kit.py](prototype/paper_kit.py). Run `python3 docs/prototype/paper_kit.py` after any change; it checks every listed solution and trap, then rebuilds the HTML.

Status: built and machine-checked, not yet played. Playtests run after the technical spike.

Paper rule added for consistency: water may be laid under a wall or block; it stays blocked there until carved.

## Unverified Platform Assumptions

- The post preview in the feed can show the live diorama (Devvit Web inline vs expanded mode).
- A player can post an image comment from the game.
- Three.js performance on mid-range phones inside the Reddit app.
