// Inline view in the feed: a live, non-interactive preview of the diorama and
// one button that opens the game in expanded mode.

import { requestExpandedMode } from '@devvit/web/client';
import { dayNumber, puzzleForDay } from '../shared/daily.ts';
import { replay } from '../shared/engine.ts';
import { init } from './net.ts';
import { perfHud } from './perf.ts';
import { Diorama } from './scene/diorama.ts';

const $ = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const top = $('top');
const bottom = $('bottom');

const diorama = new Diorama({
  canvas: $<HTMLCanvasElement>('scene'),
  maxPixelRatio: 1.5,
  insets: () => ({
    top: top.getBoundingClientRect().bottom,
    bottom: window.innerHeight - bottom.getBoundingClientRect().top,
  }),
});
perfHud(diorama, $('perf'));

$('play').addEventListener('click', (event) => {
  try {
    requestExpandedMode(event, 'game');
  } catch {
    window.location.href = 'game.html'; // local preview outside Reddit
  }
});

async function start(): Promise<void> {
  diorama.start();
  const data = await init();
  const puzzle = puzzleForDay(data.dayKey);
  const saved = replay(puzzle, data.progress?.actions ?? []);
  $('kicker').textContent =
    `Diorama #${dayNumber(data.dayKey)} · ${puzzle.difficulty}`;
  $('title').textContent = puzzle.title;
  $('scene-line').textContent = puzzle.scene;
  const best = data.progress?.best;
  if (best?.main) {
    $('best').textContent =
      `Your best: ${best.stars.map((s) => (s ? '★' : '☆')).join('')}`;
    $('play').textContent = 'Keep building';
  }
  diorama.sync(saved.state.board);
  diorama.settleWater();
  diorama.relayout();
}

void start();
