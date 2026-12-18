// Tray tooltips: what a piece does, readable before the player spends it.
// Mouse: hover (or keyboard focus) a piece. Touch: press and hold it; the
// release then does not pick the piece. A tap and a drag keep their old work.

import type { Tool } from '../shared/engine.ts';
import { readMs } from './onboarding/content.ts';

/** A mouse rests this long on a piece before the tip opens. */
const HOVER_MS = 350;
/** A finger rests this long on a piece before the tip opens. */
const HOLD_MS = 420;
/** Past this the press is a drag, not a hold. Same as the piece drag. */
const SLOP_PX = 10;
const GAP_PX = 10;
const EDGE_PX = 8;

export type TrayTipText = { title: string; text: string };

export type TrayTip = {
  hide: () => void;
  /** True once after a hold opened the tip: that release must not pick the piece. */
  swallowClick: () => boolean;
};

export function mountTrayTip(
  tray: HTMLElement,
  textFor: (tool: Tool) => TrayTipText
): TrayTip {
  const bubble = document.createElement('div');
  bubble.id = 'tray-tip';
  bubble.className = 'tray-tip';
  bubble.setAttribute('role', 'tooltip');
  bubble.hidden = true;
  const title = document.createElement('strong');
  const body = document.createElement('span');
  bubble.append(title, body);
  document.body.append(bubble);

  let showTimer = 0;
  let hideTimer = 0;
  let owner: HTMLElement | null = null;
  let held: { id: number; x: number; y: number } | null = null;
  let swallow = false;

  const toolButton = (target: EventTarget | null): HTMLButtonElement | null => {
    const found = target instanceof Element ? target.closest('button.tool') : null;
    return found instanceof HTMLButtonElement && tray.contains(found) ? found : null;
  };

  function hide(): void {
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
    held = null;
    bubble.hidden = true;
    owner?.removeAttribute('aria-describedby');
    owner = null;
  }

  function show(button: HTMLButtonElement): void {
    const tool = button.dataset.tool as Tool | undefined;
    if (!tool) return;
    const { title: name, text } = textFor(tool);
    owner?.removeAttribute('aria-describedby');
    owner = button;
    button.setAttribute('aria-describedby', bubble.id);
    title.textContent = name;
    body.textContent = text;
    bubble.hidden = false;
    place(button);
  }

  /** Above the piece when there is room, else below; kept inside the screen. */
  function place(button: HTMLElement): void {
    const r = button.getBoundingClientRect();
    const w = bubble.offsetWidth;
    const h = bubble.offsetHeight;
    const vw = document.documentElement.clientWidth;
    const mid = r.left + r.width / 2;
    const left = Math.max(EDGE_PX, Math.min(mid - w / 2, vw - w - EDGE_PX));
    const above = r.top - h - GAP_PX >= EDGE_PX;
    bubble.style.left = `${left}px`;
    bubble.style.top = `${above ? r.top - h - GAP_PX : r.bottom + GAP_PX}px`;
    bubble.style.setProperty('--arrow-x', `${Math.max(14, Math.min(mid - left, w - 14))}px`);
    bubble.dataset.side = above ? 'above' : 'below';
  }

  tray.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const button = toolButton(e.target);
    if (!button || button === owner) return;
    clearTimeout(showTimer);
    // Moving along the tray keeps the tip open: no second wait.
    if (!bubble.hidden) show(button);
    else showTimer = window.setTimeout(() => show(button), HOVER_MS);
  });

  tray.addEventListener('pointerout', (e) => {
    if (e.pointerType !== 'mouse') return;
    const button = toolButton(e.target);
    if (button && !(e.relatedTarget instanceof Node && button.contains(e.relatedTarget))) {
      hide();
    }
  });

  tray.addEventListener('pointerdown', (e) => {
    swallow = false;
    hide();
    if (e.pointerType === 'mouse' || !e.isPrimary) return;
    const button = toolButton(e.target);
    if (!button) return;
    held = { id: e.pointerId, x: e.clientX, y: e.clientY };
    showTimer = window.setTimeout(() => {
      held = null;
      swallow = true;
      show(button);
      const tool = button.dataset.tool as Tool;
      hideTimer = window.setTimeout(hide, readMs(textFor(tool).text));
    }, HOLD_MS);
  });

  // Anywhere else on screen closes a tip that a hold left open.
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!(e.target instanceof Node) || !tray.contains(e.target)) hide();
    },
    true
  );

  window.addEventListener('pointermove', (e) => {
    if (!held || e.pointerId !== held.id) return;
    if (Math.hypot(e.clientX - held.x, e.clientY - held.y) < SLOP_PX) return;
    clearTimeout(showTimer); // it is a drag
    held = null;
  });
  const release = (e: PointerEvent): void => {
    if (!held || e.pointerId !== held.id) return;
    clearTimeout(showTimer); // a tap
    held = null;
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);

  // A hold can raise the phone's own menu; the tip is the answer to a hold.
  tray.addEventListener('contextmenu', (e) => {
    if (swallow || held) e.preventDefault();
  });

  tray.addEventListener('focusin', (e) => {
    const button = toolButton(e.target);
    if (button?.matches(':focus-visible')) show(button);
  });
  tray.addEventListener('focusout', hide);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hide();
  });

  return {
    hide,
    swallowClick(): boolean {
      const was = swallow;
      swallow = false;
      return was;
    },
  };
}
