// Hand-crafted SVG icons for the piece tray, matching the warm clay-storybook
// palette and 3D props in src/client/scene/ (look.ts, props.ts, wall.ts).
// Every gradient id is prefixed per tool so inline SVGs never collide in DOM.

import type { Tool } from '../shared/engine.ts';

const ICON_SVG: Record<Tool, string> = {
  // Sculpted turquoise water droplet rising over a foaming river ripple.
  water: `<svg class="tool-icon" viewBox="0 0 40 40" width="34" height="34" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ic-water-body" x1="28%" y1="12%" x2="78%" y2="88%">
      <stop offset="0%" stop-color="#9be3e6"/>
      <stop offset="42%" stop-color="#4daec0"/>
      <stop offset="100%" stop-color="#2b7e99"/>
    </linearGradient>
    <linearGradient id="ic-water-pool" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#358fa9"/>
      <stop offset="50%" stop-color="#5ec2d1"/>
      <stop offset="100%" stop-color="#358fa9"/>
    </linearGradient>
  </defs>
  <ellipse cx="20" cy="31.5" rx="13.5" ry="4.6" fill="url(#ic-water-pool)" opacity="0.92"/>
  <path d="M9.5 31.2c3 2.1 7.2 2.8 10.5 2.8s7.5-.7 10.5-2.8" fill="none" stroke="#f4fcff" stroke-width="1.5" stroke-linecap="round" opacity="0.88"/>
  <path d="M20 5.5C20 5.5 29.6 16.8 29.6 23.4c0 5.3-4.3 9.4-9.6 9.4s-9.6-4.1-9.6-9.4C10.4 16.8 20 5.5 20 5.5Z" fill="url(#ic-water-body)" stroke="#23657b" stroke-width="1.15" stroke-linejoin="round"/>
  <path d="M16.6 14.5c-2 2.9-3.2 5.9-3.2 8.6 0 2.5 1.1 4.5 2.8 5.6" fill="none" stroke="#eefcff" stroke-width="2.1" stroke-linecap="round" opacity="0.9"/>
  <circle cx="17.8" cy="11.6" r="1.2" fill="#ffffff" opacity="0.95"/>
</svg>`,

  // Chunky caramel-wood footbridge with corner log posts over turquoise water.
  bridge: `<svg class="tool-icon" viewBox="0 0 40 40" width="34" height="34" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ic-bridge-wood" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#e5b47e"/>
      <stop offset="55%" stop-color="#cf9258"/>
      <stop offset="100%" stop-color="#a1673c"/>
    </linearGradient>
    <linearGradient id="ic-bridge-water" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#358fa9"/>
      <stop offset="50%" stop-color="#65c4d2"/>
      <stop offset="100%" stop-color="#358fa9"/>
    </linearGradient>
  </defs>
  <ellipse cx="20" cy="31.8" rx="14.5" ry="4.2" fill="url(#ic-bridge-water)"/>
  <path d="M11.5 32.2c2.6 1 5.6 1.2 8.5.4 2.9-.8 5.9-.5 8.5.5" fill="none" stroke="#f4fcff" stroke-width="1.4" stroke-linecap="round" opacity="0.9"/>
  <!-- Back log posts & rail -->
  <rect x="8.8" y="12.5" width="3.4" height="10" rx="1.6" fill="#9b6339"/>
  <rect x="27.8" y="12.5" width="3.4" height="10" rx="1.6" fill="#9b6339"/>
  <path d="M10.5 15.2Q20 11.4 29.5 15.2" fill="none" stroke="#b37544" stroke-width="2.2" stroke-linecap="round"/>
  <!-- Arched deck underside -->
  <path d="M4.8 25.4Q20 17.6 35.2 25.4L34.4 28.4Q20 21.4 5.6 28.4Z" fill="#7c4b2a"/>
  <!-- Plump wooden deck planks -->
  <path d="M5 24.4Q20 16.4 35 24.4L34.2 26.8Q20 19.2 5.8 26.8Z" fill="url(#ic-bridge-wood)" stroke="#7c4b2a" stroke-width="1" stroke-linejoin="round"/>
  <path d="M11.8 20.6v4M16 19.3v4M20 18.8v4M24 19.3v4M28.2 20.6v4" stroke="#7c4b2a" stroke-width="1.05" stroke-linecap="round" opacity="0.72"/>
  <!-- Front log posts & rail -->
  <path d="M8.4 17.8Q20 13.4 31.6 17.8" fill="none" stroke="#dca36b" stroke-width="2.4" stroke-linecap="round"/>
  <rect x="6.5" y="14.2" width="4.4" height="14.6" rx="2.1" fill="url(#ic-bridge-wood)" stroke="#7c4b2a" stroke-width="1"/>
  <circle cx="8.7" cy="14.5" r="2.1" fill="#ecc494" stroke="#7c4b2a" stroke-width="0.9"/>
  <rect x="29.1" y="14.2" width="4.4" height="14.6" rx="2.1" fill="url(#ic-bridge-wood)" stroke="#7c4b2a" stroke-width="1"/>
  <circle cx="31.3" cy="14.5" r="2.1" fill="#ecc494" stroke="#7c4b2a" stroke-width="0.9"/>
</svg>`,

  // Warm cream-plaster cottage with chunky terracotta tile roof, chimney & arched door.
  house: `<svg class="tool-icon" viewBox="0 0 40 40" width="34" height="34" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ic-house-roof" x1="15%" y1="0%" x2="85%" y2="100%">
      <stop offset="0%" stop-color="#e87d4b"/>
      <stop offset="55%" stop-color="#d96839"/>
      <stop offset="100%" stop-color="#b44a22"/>
    </linearGradient>
    <linearGradient id="ic-house-wall" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fff4de"/>
      <stop offset="70%" stop-color="#f5e1bc"/>
      <stop offset="100%" stop-color="#dfcaa0"/>
    </linearGradient>
  </defs>
  <ellipse cx="20" cy="34.2" rx="13.5" ry="2.6" fill="#78583c" opacity="0.22"/>
  <!-- Chimney -->
  <rect x="24.8" y="8.2" width="5.2" height="8.5" rx="1.2" fill="#f3dfb9" stroke="#7a4c2e" stroke-width="1"/>
  <rect x="24" y="7.2" width="6.8" height="2.6" rx="1.1" fill="#d96839" stroke="#7a4c2e" stroke-width="0.95"/>
  <!-- Cream plaster walls -->
  <path d="M9.5 19.2L20 10.6l10.5 8.6V32c0 1.4-1.1 2.4-2.4 2.4H11.9c-1.3 0-2.4-1-2.4-2.4Z" fill="url(#ic-house-wall)" stroke="#7a5738" stroke-width="1.15" stroke-linejoin="round"/>
  <!-- Soft shaded right edge -->
  <path d="M26.5 17.5v16.3h1.6c1 0 1.8-.8 1.8-1.8V19.2Z" fill="#d5bc92" opacity="0.45"/>
  <!-- Arched wood door -->
  <path d="M13.6 34.1v-6.6c0-1.9 1.5-3.4 3.4-3.4s3.4 1.5 3.4 3.4v6.6Z" fill="#a6693d" stroke="#6b3f22" stroke-width="1.05"/>
  <circle cx="18.6" cy="29.4" r="0.85" fill="#f2c45a"/>
  <!-- Warm sunlit window -->
  <rect x="22.6" y="23.6" width="5.1" height="5.1" rx="1.3" fill="#f4cb66" stroke="#7a4c2e" stroke-width="1"/>
  <path d="M25.15 23.8v4.7M22.8 26.15h4.7" stroke="#8a5632" stroke-width="0.85"/>
  <!-- Chunky terracotta roof -->
  <path d="M5.4 20.6L19.1 8.6c.5-.45 1.3-.45 1.8 0l13.7 12c.9.8.35 2.3-.85 2.3h-2.5L20 13.1 8.75 22.9h-2.5c-1.2 0-1.75-1.5-.85-2.3Z" fill="url(#ic-house-roof)" stroke="#7b3217" stroke-width="1.15" stroke-linejoin="round"/>
  <!-- Clay tile highlight strokes -->
  <path d="M10.2 18.8l8.8-7.7" stroke="#f6a87b" stroke-width="1.6" stroke-linecap="round" opacity="0.82"/>
</svg>`,

  // Sculpted storybook tree with plump layered foliage puffs and sturdy trunk.
  tree: `<svg class="tool-icon" viewBox="0 0 40 40" width="34" height="34" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ic-tree-trunk" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#a87043"/>
      <stop offset="60%" stop-color="#87542f"/>
      <stop offset="100%" stop-color="#683d20"/>
    </linearGradient>
    <linearGradient id="ic-tree-crown" x1="20%" y1="10%" x2="80%" y2="90%">
      <stop offset="0%" stop-color="#a7d457"/>
      <stop offset="48%" stop-color="#76a33a"/>
      <stop offset="100%" stop-color="#4c7526"/>
    </linearGradient>
  </defs>
  <ellipse cx="20" cy="34.4" rx="10.5" ry="2.4" fill="#5b6e2e" opacity="0.25"/>
  <!-- Trunk -->
  <path d="M17.4 23.5h5.2l1.2 10c.1.7-.5 1.3-1.2 1.3h-5.2c-.7 0-1.3-.6-1.2-1.3Z" fill="url(#ic-tree-trunk)" stroke="#5b3419" stroke-width="1.1" stroke-linejoin="round"/>
  <!-- Back deeper foliage puffs -->
  <circle cx="26.2" cy="21" r="6.8" fill="#56822c" stroke="#3c5e1e" stroke-width="1.05"/>
  <circle cx="13.6" cy="21.4" r="6.6" fill="#689534" stroke="#3c5e1e" stroke-width="1.05"/>
  <!-- Main sculpted foliage crown -->
  <circle cx="20" cy="15.8" r="8.8" fill="url(#ic-tree-crown)" stroke="#3c5e1e" stroke-width="1.1"/>
  <circle cx="15.6" cy="19.6" r="5.3" fill="#82b140"/>
  <circle cx="24" cy="20" r="5" fill="#639030"/>
  <!-- Sunlit top-left highlights -->
  <path d="M14.8 11.4c1.6-2 4.3-2.9 6.8-2.3" fill="none" stroke="#cde885" stroke-width="2.1" stroke-linecap="round" opacity="0.9"/>
  <circle cx="12.2" cy="18.2" r="1.4" fill="#b7dd6c" opacity="0.85"/>
</svg>`,

  // Stone-walled watermill with terracotta roof and prominent wooden waterwheel.
  mill: `<svg class="tool-icon" viewBox="0 0 40 40" width="34" height="34" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ic-mill-roof" x1="15%" y1="0%" x2="85%" y2="100%">
      <stop offset="0%" stop-color="#e87d4b"/>
      <stop offset="100%" stop-color="#b84d24"/>
    </linearGradient>
    <linearGradient id="ic-mill-stone" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#f2e8d9"/>
      <stop offset="100%" stop-color="#cfc0a7"/>
    </linearGradient>
  </defs>
  <!-- Water splash beneath wheel -->
  <ellipse cx="14.5" cy="33.2" rx="9.5" ry="3.1" fill="#4daec0" opacity="0.92"/>
  <path d="M8.5 33.4c2.4 1 6.2 1.2 9.4.2" fill="none" stroke="#f4fcff" stroke-width="1.5" stroke-linecap="round"/>
  <!-- Millhouse body -->
  <path d="M17.2 16.5L25.6 10l8.4 6.5v15c0 1.2-1 2.2-2.2 2.2H19.4c-1.2 0-2.2-1-2.2-2.2Z" fill="url(#ic-mill-stone)" stroke="#7b6b57" stroke-width="1.15" stroke-linejoin="round"/>
  <!-- Little stone window -->
  <path d="M24.2 28.5v-4.2c0-1.2 1-2.2 2.2-2.2s2.2 1 2.2 2.2v4.2Z" fill="#7c563a" stroke="#624630" stroke-width="0.9"/>
  <!-- Terracotta roof -->
  <path d="M14.4 17.6L24.8 9.2c.5-.4 1.1-.4 1.6 0l10.4 8.4c.8.65.35 1.95-.7 1.95h-2L25.6 12.6l-8.5 6.95h-2c-1.05 0-1.5-1.3-.7-1.95Z" fill="url(#ic-mill-roof)" stroke="#7b3217" stroke-width="1.1" stroke-linejoin="round"/>
  <path d="M18.6 15.6l6.2-5" stroke="#f6a87b" stroke-width="1.4" stroke-linecap="round" opacity="0.82"/>
  <!-- Iconic caramel-wood waterwheel -->
  <g stroke="#774523" stroke-linecap="round">
    <path d="M14.5 14.5v19.4M4.8 24.2h19.4M7.6 17.3l13.8 13.8M21.4 17.3L7.6 31.1" stroke="#b97841" stroke-width="2.6"/>
    <circle cx="14.5" cy="24.2" r="7.4" fill="none" stroke="#774523" stroke-width="3.6"/>
    <circle cx="14.5" cy="24.2" r="7.4" fill="none" stroke="#d99c62" stroke-width="2.1"/>
    <circle cx="14.5" cy="24.2" r="2.4" fill="#ecc494" stroke="#774523" stroke-width="1.1"/>
  </g>
  <circle cx="10.2" cy="32.2" r="1.1" fill="#f4fcff"/>
  <circle cx="18.6" cy="32.5" r="0.9" fill="#f4fcff"/>
</svg>`,

  // Forged steel stone-carving pickaxe with warm caramel-wood handle and brass collar.
  pickaxe: `<svg class="tool-icon" viewBox="0 0 40 40" width="36" height="36" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ic-pick-steel" x1="15%" y1="10%" x2="85%" y2="90%">
      <stop offset="0%" stop-color="#d7e2ec"/>
      <stop offset="48%" stop-color="#8f9fae"/>
      <stop offset="100%" stop-color="#586675"/>
    </linearGradient>
    <linearGradient id="ic-pick-wood" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#e7b27a"/>
      <stop offset="55%" stop-color="#c6864c"/>
      <stop offset="100%" stop-color="#8b552e"/>
    </linearGradient>
  </defs>
  <!-- Diagonal wooden handle -->
  <path d="M8.5 31.5L28 12" stroke="#6d3e1e" stroke-width="6.2" stroke-linecap="round"/>
  <path d="M8.5 31.5L28 12" stroke="url(#ic-pick-wood)" stroke-width="4.1" stroke-linecap="round"/>
  <path d="M9.7 29.8L22.2 17.3" stroke="#f2cca0" stroke-width="1.2" stroke-linecap="round" opacity="0.75"/>
  <!-- Symmetrical double-pointed forged-steel pick head -->
  <path d="M10.4 10.2c4.4-2.8 11.4-2.2 16.4 2.8s5.6 12 2.8 16.4c-.45.7-1.45.6-1.75-.15-1.45-3.6-3.7-6.6-6.25-9.15-2.55-2.55-5.55-4.8-9.15-6.25-.75-.3-.85-1.3-.15-1.75Z" fill="url(#ic-pick-steel)" stroke="#3b4550" stroke-width="1.15" stroke-linejoin="round"/>
  <!-- Crisp sunlit gleam along the outer curve -->
  <path d="M13.5 9.8c4.2-1 9.2.6 12.6 4 3.4 3.4 5 8.4 4 12.6" fill="none" stroke="#eef5fb" stroke-width="1.4" stroke-linecap="round" opacity="0.88"/>
  <!-- Warm gold collar where head meets handle -->
  <rect x="21.4" y="11.8" width="6.2" height="5.4" rx="1.6" transform="rotate(45 24.5 14.5)" fill="#e7b64e" stroke="#7d5318" stroke-width="1.05"/>
</svg>`,

  // Running-bond dry-stone limestone wall with subtle central crack.
  wall: `<svg class="tool-icon" viewBox="0 0 40 40" width="34" height="34" aria-hidden="true" focusable="false">
  <rect x="5" y="29.5" width="30" height="4.2" rx="2" fill="#c08a55" stroke="#855830" stroke-width="0.9"/>
  <!-- Bottom course -->
  <rect x="6" y="24" width="9.5" height="6.2" rx="2.1" fill="#e5d7c1" stroke="#7c6c58" stroke-width="1.1"/>
  <rect x="15.5" y="24" width="10.2" height="6.2" rx="2.1" fill="#efe4d3" stroke="#7c6c58" stroke-width="1.1"/>
  <rect x="25.7" y="24" width="8.3" height="6.2" rx="2.1" fill="#d9c8ae" stroke="#7c6c58" stroke-width="1.1"/>
  <!-- Middle course -->
  <rect x="6" y="17.8" width="6.8" height="6.2" rx="2.1" fill="#d9c8ae" stroke="#7c6c58" stroke-width="1.1"/>
  <rect x="12.8" y="17.8" width="12.4" height="6.2" rx="2.1" fill="#f3eadb" stroke="#7c6c58" stroke-width="1.1"/>
  <rect x="25.2" y="17.8" width="8.8" height="6.2" rx="2.1" fill="#e7d9c4" stroke="#7c6c58" stroke-width="1.1"/>
  <!-- Top course -->
  <rect x="6.5" y="11.6" width="10.8" height="6.2" rx="2.1" fill="#f5ede0" stroke="#7c6c58" stroke-width="1.1"/>
  <rect x="17.3" y="11.6" width="9.6" height="6.2" rx="2.1" fill="#ebe0ce" stroke="#7c6c58" stroke-width="1.1"/>
  <rect x="26.9" y="11.6" width="6.6" height="6.2" rx="2.1" fill="#e1d1ba" stroke="#7c6c58" stroke-width="1.1"/>
  <!-- Top highlights + subtle carving fissure -->
  <path d="M8.5 13.4h6.5M19.2 13.4h5.6" stroke="#fffbf4" stroke-width="1.2" stroke-linecap="round" opacity="0.85"/>
  <path d="M19.4 18.6l-1.2 2.2 1.4 2.1" fill="none" stroke="#746150" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`,

  // Landing: a red flag on a pole over flat bank stones and a plank step at the water.
  landing: `<svg class="tool-icon" viewBox="0 0 40 40" width="34" height="34" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ic-landing-water" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#358fa9"/>
      <stop offset="50%" stop-color="#65c4d2"/>
      <stop offset="100%" stop-color="#358fa9"/>
    </linearGradient>
  </defs>
  <!-- Water -->
  <path d="M4 30.5h32v4.2c0 .9-.7 1.6-1.6 1.6H5.6c-.9 0-1.6-.7-1.6-1.6Z" fill="url(#ic-landing-water)"/>
  <path d="M8 33.4c2 .8 4 .8 6 0M24 33.6c2 .8 4 .8 6 0" fill="none" stroke="#f4fcff" stroke-width="1.2" stroke-linecap="round" opacity="0.9"/>
  <!-- Flat bank stones -->
  <ellipse cx="9.6" cy="29.2" rx="5" ry="2.3" fill="#c8b8a0" stroke="#7c6c58" stroke-width="1"/>
  <ellipse cx="16.8" cy="28.6" rx="3.6" ry="1.9" fill="#e6dccb" stroke="#7c6c58" stroke-width="1"/>
  <!-- Plank step over the water -->
  <rect x="20" y="26.6" width="14" height="3.4" rx="1.1" fill="#d9a06a" stroke="#6b3f22" stroke-width="1"/>
  <path d="M24.6 26.8v3M29.2 26.8v3" stroke="#6b3f22" stroke-width="0.8"/>
  <rect x="22" y="30" width="2" height="4.6" rx="0.8" fill="#8b552e"/>
  <rect x="31" y="30" width="2" height="4.6" rx="0.8" fill="#8b552e"/>
  <!-- Flag pole with a red pennant -->
  <rect x="9.2" y="5.4" width="2.4" height="23.4" rx="1.1" fill="#a1673c" stroke="#6b3f22" stroke-width="0.9"/>
  <circle cx="10.4" cy="5" r="1.7" fill="#f0bd4c" stroke="#7d5318" stroke-width="0.8"/>
  <path d="M11.6 7.2h15.6l-4.4 4.6 4.4 4.6H11.6Z" fill="#d8573f" stroke="#7b3217" stroke-width="1.05" stroke-linejoin="round"/>
  <path d="M13 9.2h9" stroke="#f6a87b" stroke-width="1.1" stroke-linecap="round" opacity="0.85"/>
</svg>`,

  // Low wooden fence with a little wicket gate: sheep stop, people pass.
  fence: `<svg class="tool-icon" viewBox="0 0 40 40" width="34" height="34" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ic-fence-wood" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#e5b47e"/>
      <stop offset="100%" stop-color="#b87a46"/>
    </linearGradient>
  </defs>
  <ellipse cx="20" cy="33.6" rx="15" ry="2.6" fill="#6d5843" opacity="0.22"/>
  <!-- Rails -->
  <rect x="4" y="16.4" width="32" height="3" rx="1.4" fill="#c58a52" stroke="#6b3f22" stroke-width="0.95"/>
  <rect x="4" y="24.4" width="32" height="3" rx="1.4" fill="#c58a52" stroke="#6b3f22" stroke-width="0.95"/>
  <!-- Pickets with round tops -->
  <path d="M6 12.8a2 2 0 0 1 4 0V33H6Z" fill="url(#ic-fence-wood)" stroke="#6b3f22" stroke-width="1"/>
  <path d="M30 12.8a2 2 0 0 1 4 0V33h-4Z" fill="url(#ic-fence-wood)" stroke="#6b3f22" stroke-width="1"/>
  <!-- Wicket gate between the posts, slightly ajar -->
  <path d="M13.6 14.4h12.2v17.4H13.6Z" fill="none" stroke="#6b3f22" stroke-width="1.2" stroke-linejoin="round"/>
  <path d="M15 15.4l9.6 15.4" stroke="#d9a06a" stroke-width="2" stroke-linecap="round"/>
  <path d="M17.2 14.6v17M20 14.6v17M22.8 14.6v17" stroke="#e7bd8a" stroke-width="2.2" stroke-linecap="round"/>
  <circle cx="24.4" cy="23" r="1" fill="#f2c45a" stroke="#6b3f22" stroke-width="0.6"/>
</svg>`,

  // Wooden post with a warm glowing lantern and a soft halo.
  lantern: `<svg class="tool-icon" viewBox="0 0 40 40" width="34" height="34" aria-hidden="true" focusable="false">
  <defs>
    <radialGradient id="ic-lantern-halo" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ffe7a0" stop-opacity="0.95"/>
      <stop offset="100%" stop-color="#ffe7a0" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <circle cx="22" cy="12.8" r="10.5" fill="url(#ic-lantern-halo)"/>
  <ellipse cx="17" cy="34.2" rx="7" ry="2" fill="#6d5843" opacity="0.24"/>
  <!-- Post and arm -->
  <rect x="14.6" y="8" width="3.6" height="26" rx="1.6" fill="#a1673c" stroke="#6b3f22" stroke-width="1"/>
  <path d="M16.4 8.6h6.6" stroke="#6b3f22" stroke-width="1.8" stroke-linecap="round"/>
  <!-- Lantern -->
  <path d="M19.4 10.6h5.4l.8 1.8h-7Z" fill="#6b3f22"/>
  <rect x="19.2" y="12.4" width="5.8" height="6.8" rx="1.4" fill="#ffd66b" stroke="#6b3f22" stroke-width="1"/>
  <path d="M22.1 12.6v6.4" stroke="#c9853a" stroke-width="0.8" opacity="0.8"/>
  <rect x="19.8" y="19.2" width="4.6" height="1.6" rx="0.6" fill="#6b3f22"/>
  <circle cx="21" cy="14.2" r="0.9" fill="#ffffff" opacity="0.9"/>
</svg>`,
};

const iconTemplate = document.createElement('template');

/** Creates an accessible (aria-hidden) inline SVG icon element for a tray tool. */
export function createToolIcon(tool: Tool): SVGElement {
  iconTemplate.innerHTML = ICON_SVG[tool];
  return iconTemplate.content.firstElementChild!.cloneNode(true) as SVGElement;
}
