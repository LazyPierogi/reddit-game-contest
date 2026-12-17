// Inline view in the feed. It must show something in about 1 s, so this entry
// stays small: text and a pre-rendered still of today's board appear at once,
// then three.js loads in the background and the live scene fades in on the
// same spot. One button opens the game in expanded mode.

import { requestExpandedMode } from '@devvit/web/client';
import { dayNumber, puzzleForDay } from '../shared/daily.ts';
import { replay } from '../shared/engine.ts';
import { init, localDayKey } from './net.ts';
import { CAMERA } from './scene/look.ts';
import { stillFor } from './stills.ts';

const $ = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const top = $('top');
const bottom = $('bottom');
const still = $<HTMLImageElement>('still');
const canvas = $<HTMLCanvasElement>('scene');

const insets = () => ({
  top: top.getBoundingClientRect().bottom,
  bottom: window.innerHeight - bottom.getBoundingClientRect().top,
});

$('play').addEventListener('click', (event) => {
  try {
    requestExpandedMode(event, 'game');
  } catch {
    window.location.href = 'game.html'; // local preview outside Reddit
  }
});

function showDay(dayKey: string): void {
  const puzzle = puzzleForDay(dayKey);
  $('kicker').textContent =
    `Clayhaven #${dayNumber(dayKey)} · ${puzzle.difficulty}`;
  $('title').textContent = puzzle.title;
  $('scene-line').textContent = puzzle.scene;
  const url = stillFor(puzzle.id);
  if (url && still.getAttribute('src') !== url) still.src = url;
}

/** Same box as Diorama.fit(), so the still and the live scene line up. */
function placeStill(): void {
  const { top: t, bottom: b } = insets();
  const pad = CAMERA.pad;
  Object.assign(still.style, {
    left: `${pad}px`,
    top: `${t + pad}px`,
    width: `${Math.max(40, window.innerWidth - pad * 2)}px`,
    height: `${Math.max(40, window.innerHeight - t - b - pad * 2)}px`,
  });
}

showDay(localDayKey());
placeStill();
window.addEventListener('resize', placeStill);

async function start(): Promise<void> {
  // Start the three.js download now; it runs while /api/init is in flight.
  const scene = import('./scene/diorama.ts');
  const perf = import('./perf.ts');
  const data = await init();
  showDay(data.dayKey);
  const best = data.progress?.best;
  if (best?.main) {
    $('best').textContent =
      `Your best: ${best.stars.map((s) => (s ? '★' : '☆')).join('')}`;
    $('play').textContent = 'Keep building';
  }

  const { Diorama } = await scene;
  const diorama = new Diorama({ canvas, maxPixelRatio: 1.5, insets });
  (await perf).perfHud(diorama, $('perf'));
  const puzzle = puzzleForDay(data.dayKey);
  const saved = replay(puzzle, data.progress?.actions ?? []);
  diorama.setWalks([puzzle.main, ...puzzle.stars].filter((g) => g.type === 'walk'));
  diorama.sync(saved.state.board);
  diorama.settleWater();
  diorama.relayout();
  diorama.start();
  // Two frames: the first one is drawn before we reveal the canvas.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      canvas.classList.add('ready');
      still.classList.add('gone');
    })
  );
}

void start();
