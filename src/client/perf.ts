// Spike-only performance readout: frame rate, frame time, draw calls, and
// time to first frame. Remove or hide before the contest build.

import { context } from '@devvit/web/client';
import type { Diorama } from './scene/diorama.ts';

export const SPIKE_HUD = true;
/** The readout shows only when the page URL carries ?hud. */
const HUD_ON =
  SPIKE_HUD && new URLSearchParams(window.location.search).has('hud');

export function perfHud(d: Diorama, el: HTMLElement): void {
  if (!HUD_ON) {
    el.hidden = true;
    return;
  }
  const frames: number[] = [];
  let first: number | null = null;
  let last = 0;
  const platform = context?.client?.name ?? 'web';
  const dpr = d.renderer.getPixelRatio().toFixed(1);
  d.onTick((dt, now) => {
    if (first === null) first = Math.round(now);
    frames.push(dt * 1000);
    if (frames.length > 120) frames.shift();
    if (now - last < 500) return;
    last = now;
    const sorted = [...frames].sort((a, b) => a - b);
    const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
    const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
    const info = d.renderer.info.render;
    el.textContent =
      `${platform} · dpr ${dpr} · ${Math.round(1000 / avg)} fps · p95 ${p95.toFixed(1)} ms · ` +
      `${info.calls} draws · ${Math.round(info.triangles / 1000)}k tris · first frame ${first} ms`;
  });
}
