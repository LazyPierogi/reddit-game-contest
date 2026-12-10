// Expanded view: the full game.

import type * as THREE from 'three';
import { dayNumber, puzzleForDay } from '../shared/daily.ts';
import { PUZZLES } from '../shared/puzzles.ts';
import {
  apply,
  check,
  evaluate,
  findStruct,
  parseCell,
  remaining,
  replay,
  withdraw,
  startBoard,
  targets,
  walkBlockers,
  walkRoute,
  type Action,
  type Board,
  type GameState,
  type Goal,
  type Puzzle,
  type Refusal,
  type Result,
  type Tool,
} from '../shared/engine.ts';
import { init, loggedIn, onReddit, save, share } from './net.ts';
import { createToolIcon } from './icons.ts';
import { perfHud, SPIKE_HUD } from './perf.ts';
import { Diorama } from './scene/diorama.ts';
import { bringToLife, placeIdle } from './scene/life.ts';
import { PALETTE } from './scene/look.ts';
import type { EditorController } from './editor/panel.ts';

const TOOL_LABEL: Record<Tool, string> = {
  water: 'Water',
  bridge: 'Bridge',
  wall: 'Wall',
  block: 'Masonry',
  house: 'House',
  tree: 'Tree',
  mill: 'Mill',
  pickaxe: 'Pickaxe',
};

const REFUSAL_TEXT: Record<Refusal, string> = {
  'out-of-board': '',
  'none-left': 'None left today',
  occupied: 'Something is already there',
  anchor: 'That piece belongs to the scene',
  'needs-meadow': 'That goes on meadow',
  'needs-water': 'Bridges go on water',
  'needs-banks': 'A bridge needs land on both sides of the river',
  'jetty-bank': 'Nobody walks on the jetty, so a bridge can’t end there',
  'dry-ground': 'Bare rock: no river can run here',
  'no-building': 'The reeds stay wild: nothing is built here',
  'not-masonry': 'The pickaxe only carves stone',
  'already-carved': 'Already carved',
};

const $ = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const ui = {
  canvas: $<HTMLCanvasElement>('scene'),
  top: $('top'),
  bottom: $('bottom'),
  kicker: $('kicker'),
  title: $('title'),
  sceneLine: $('scene-line'),
  goals: $('goals'),
  noteToggle: $<HTMLButtonElement>('note-toggle'),
  sumText: $('sum-text'),
  sumMark: $('sum-mark'),
  sumStars: $('sum-stars'),
  tray: $('tray'),
  undo: $<HTMLButtonElement>('undo'),
  restart: $<HTMLButtonElement>('restart'),
  speed: $<HTMLButtonElement>('speed'),
  life: $<HTMLButtonElement>('life'),
  result: $('result'),
  resultText: $('result-text'),
  share: $<HTMLButtonElement>('share'),
  celebrate: $('celebrate'),
  celStars: $('cel-stars'),
  celTitle: $('cel-title'),
  celSub: $('cel-sub'),
  celShare: $<HTMLButtonElement>('cel-share'),
  celClose: $<HTMLButtonElement>('cel-close'),
  toast: $('toast'),
  coach: $('coach'),
  lifeTip: $('life-tip'),
  tapHand: $('tap-hand'),
  labels: $('labels'),
  bubbles: $('bubbles'),
  perf: $('perf'),
};

/**
 * Room the folded message lane (coach, result) would like under the board on
 * tall screens. The board gives it up only when it has height to spare.
 */
const MESSAGE_LANE_PX = 64;

/** game.css owns the layout choice; this reads it back. */
const wideLayout = () =>
  getComputedStyle(document.documentElement)
    .getPropertyValue('--layout')
    .trim() === 'wide';

let editor: EditorController | null = null;

const diorama = new Diorama({
  canvas: ui.canvas,
  maxPixelRatio: 2,
  insets: () => {
    const top = ui.top.getBoundingClientRect();
    const bottom = window.innerHeight - ui.bottom.getBoundingClientRect().top;
    const right = editor?.getRightInset() ?? 0;
    return wideLayout()
      ? { top: 0, bottom, left: top.right, right }
      : { top: top.bottom, bottom, right, soft: MESSAGE_LANE_PX };
  },
});
const relayout = () => diorama.relayout();
new ResizeObserver(relayout).observe(ui.top);
new ResizeObserver(relayout).observe(ui.bottom);
perfHud(diorama, ui.perf);
// Console access during the spike; also used to render the inline stills
// (src/client/stills/, see docs/CODEBASE_MAP.md).
if (SPIKE_HUD) Object.assign(window, { diorama, startBoard, PUZZLES });

let puzzle: Puzzle;
let dayKey = '';
let actions: Action[] = [];
let state: GameState;
let tool: Tool | null = null;
let busy = false;
let celebrating = false;
let labelRestoreTimer = 0;
const peekTimers = new Map<number, number>();
let saveTimer = 0;
let bubbles: { el: HTMLElement; at: THREE.Vector3 }[] = [];
let labels: { el: HTMLElement; cell: number; at: THREE.Vector3 }[] = [];
/** Tray button that pulses (first-run coach or the daily hint). */
let nudgeTool: Tool | null = null;
/** Bring to life runs below three stars in this session. */
let missedRuns = 0;
let hintShown = false;
let goalTimer = 0;

// ---------------------------------------------------------------- feedback

let toastTimer = 0;
function toast(text: string, ms = 1600): void {
  if (!text) return;
  ui.toast.textContent = text;
  const mid = diorama.boardCenterOnScreen();
  ui.toast.style.left = `${mid.x}px`;
  ui.toast.style.top = `${mid.y}px`;
  ui.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => ui.toast.classList.remove('show'), ms);
}

function say(at: THREE.Vector3, text: string): void {
  const el = document.createElement('div');
  el.className = 'bubble';
  el.textContent = text;
  ui.bubbles.append(el);
  bubbles.push({ el, at });
}

/** Clears bubbles and puts the cast back at their start spots. */
function resetScene(): void {
  bubbles.forEach((b) => b.el.remove());
  bubbles = [];
  diorama.setMillsRunning(false);
  placeIdle(diorama, puzzle, state.board);
}

let lastCamVersion = -1;
let overlayDirty = true;

function markOverlaysDirty(): void {
  overlayDirty = true;
}

diorama.onTick(() => {
  if (
    !overlayDirty &&
    diorama.cameraVersion === lastCamVersion &&
    bubbles.length === 0
  ) {
    return;
  }
  lastCamVersion = diorama.cameraVersion;
  overlayDirty = false;
  for (let i = 0; i < labels.length; i++) {
    const b = labels[i]!;
    const p = diorama.toScreen(b.at);
    b.el.style.left = `${p.x}px`;
    b.el.style.top = `${p.y}px`;
  }
  for (let i = 0; i < bubbles.length; i++) {
    const b = bubbles[i]!;
    const p = diorama.toScreen(b.at);
    b.el.style.left = `${p.x}px`;
    b.el.style.top = `${p.y}px`;
  }
});

// ---------------------------------------------------------------- labels

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
const whoHex = (who: string | null) =>
  hex(who === 'Mario' ? PALETTE.mario : PALETTE.barb);

/** How long a tapped name tag stays before it fades out. */
const PEEK_MS = 2200;

/**
 * Name tags for every fixed piece. They stay hidden until the player taps the
 * piece (see `peekLabel`) or a goal chip lights them, so the board stays calm.
 */
function buildLabels(board: Board): void {
  labels = [];
  ui.labels.replaceChildren(
    ...board.cells.flatMap((cell, i) => {
      let text: string | null = null;
      let height = 0.9;
      let dot: string | null = null;
      switch (cell.struct) {
        case 'home':
          text = cell.who ?? 'Home';
          dot = whoHex(cell.who);
          height = 1.05;
          break;
        case 'millA':
          text = cell.who ? `${cell.who}’s mill` : 'Mill';
          height = 1.15;
          break;
        case 'oak':
          text = 'Old oak';
          height = 1.25;
          break;
        case 'bakery':
          text = 'Bakery';
          height = 1.3;
          break;
        case 'spring':
          text = 'Spring';
          height = 0.7;
          break;
        case 'jetty':
          text = 'Jetty';
          height = 0.7;
          break;
        default:
          break;
      }
      if (!text) return [];
      const el = document.createElement('div');
      el.className = 'label';
      if (dot) {
        const d = document.createElement('span');
        d.className = 'dot';
        d.style.background = dot;
        el.append(d);
      }
      el.append(text);
      labels.push({ el, cell: i, at: diorama.cellPosition(i, height) });
      return [el];
    })
  );
  markOverlaysDirty();
}

/** Shows the name tag of a fixed piece for a moment, then lets it fade. */
function peekLabel(cell: number): boolean {
  const l = labels.find((x) => x.cell === cell);
  if (!l) return false;
  diorama.bounce(cell);
  l.el.classList.add('peek');
  clearTimeout(peekTimers.get(cell));
  peekTimers.set(
    cell,
    window.setTimeout(() => l.el.classList.remove('peek'), PEEK_MS)
  );
  return true;
}

const GOAL_RULE: Record<Goal['type'], string> = {
  boat: 'The river must run from the spring to the jetty.',
  mill: 'A mill turns when it touches flowing water.',
  walk: 'People walk on meadow, across bridges, and through carved gates. Water, stone and buildings stop them.',
  houses:
    "Houses count when their sides touch. Mario's and Barb's homes count too.",
  forest: 'Trees count when their sides touch.',
  riverside:
    "A house is on the riverbank when it touches flowing water. Mario's and Barb's homes count too.",
};

function goalCells(g: Goal): number[] {
  const n = puzzle.size;
  const board = state.board;
  switch (g.type) {
    case 'walk':
      return [parseCell(g.from, n), parseCell(g.to, n)];
    case 'boat':
      return findStruct(board, new Set(['spring', 'jetty']));
    case 'mill':
      return findStruct(board, new Set(['millA']));
    case 'houses':
      return [parseCell(g.home, n)];
    case 'riverside':
      return findStruct(board, new Set(['home']));
    default:
      return [];
  }
}

/** A tap on a goal chip lights up its places and says the rule behind it. */
function showGoal(g: Goal): void {
  if (busy) return;
  setNote(false); // fold the note so the lit places show
  selectTool(null);
  const cells = goalCells(g);
  diorama.setHighlights(cells);
  labels.forEach((l) => l.el.classList.toggle('lit', cells.includes(l.cell)));
  toast(GOAL_RULE[g.type], 2600);
  clearTimeout(goalTimer);
  goalTimer = window.setTimeout(() => {
    labels.forEach((l) => l.el.classList.remove('lit'));
    if (!tool) diorama.setHighlights([]);
  }, 2600);
}

/**
 * After a run: a walker that was stopped by masonry gets that masonry lit up,
 * with the reason in words. Rivers and houses name nothing here.
 */
function showBlockers(board: Board): void {
  const lit = new Set<number>();
  let who: string | null = null;
  for (const g of [puzzle.main, ...puzzle.stars]) {
    if (g.type !== 'walk') continue;
    const from = parseCell(g.from, board.size);
    const to = parseCell(g.to, board.size);
    if (walkRoute(board, from, to).ok) continue;
    const cells = walkBlockers(board, from, to);
    if (cells.length === 0) continue;
    who ??= board.cells[from]?.who ?? null;
    cells.forEach((c) => lit.add(c));
  }
  if (lit.size === 0) return;
  const cells = [...lit];
  diorama.setHighlights(cells);
  diorama.flagProps(cells);
  toast(`A wall stops ${who ?? 'the walker'}. The pickaxe can open it.`, 3400);
  clearTimeout(goalTimer);
  goalTimer = window.setTimeout(() => {
    diorama.flagProps([]);
    diorama.setHighlights(tool ? targets(puzzle, state, tool) : []);
  }, 3400);
}

// ---------------------------------------------------------------- coach

const COACH_KEY = 'diorama:coached';
const coached = (() => {
  try {
    return localStorage.getItem(COACH_KEY) === '1';
  } catch {
    return false;
  }
})();
let coachStep: 'place' | 'live' | 'done' = coached ? 'done' : 'place';

/**
 * Until the first run on a device, a tip over Bring to life says that the
 * run is what counts the goals (playtest 2026-12-09: a player met a goal and
 * never pressed it). It shows after this many pieces, after this long
 * without a move, or at once when a goal is met.
 */
const LIFE_TIP = { afterPieces: 2, idleMs: 5000 };
let tipPieces = 0;
let tipTimer = 0;

function coach(text: string | null): void {
  ui.coach.hidden = !text;
  if (text) ui.coach.textContent = text;
}

function lifeTip(show: boolean): void {
  clearTimeout(tipTimer);
  ui.lifeTip.hidden = !show;
  tapDemo(show ? ui.life : null);
}

/**
 * Alongside the tip, a hand glides from the middle of the board to Bring to
 * life and taps it, in a loop until the first run (Mario, 2026-12-09: the
 * bubble alone is easy to miss). Skipped with reduced motion.
 */
const TAP_DEMO_MS = 2600;
let tapAnim: Animation | null = null;
/** What the hand points at now, so a resize can aim it again. */
let tapAim: { el: HTMLElement; loop: boolean } | null = null;

/** Glides the hand from the board to `el`. Hidden when `el` is null. */
function tapDemo(el: HTMLElement | null, loop = true): void {
  tapAnim?.cancel();
  tapAnim = null;
  tapAim = el ? { el, loop } : null;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  ui.tapHand.hidden = !el || reduced;
  if (!el || ui.tapHand.hidden) return;
  const from = diorama.boardCenterOnScreen();
  const r = el.getBoundingClientRect();
  const to = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  const at = (p: { x: number; y: number }, s = 1) =>
    `translate(${p.x}px, ${p.y}px) scale(${s})`;
  tapAnim = ui.tapHand.animate(
    [
      { offset: 0, opacity: 0, transform: at(from) },
      { offset: 0.12, opacity: 1, transform: at(from), easing: 'ease-in-out' },
      { offset: 0.5, opacity: 1, transform: at(to) },
      { offset: 0.58, opacity: 1, transform: at(to, 0.82) },
      { offset: 0.68, opacity: 1, transform: at(to) },
      { offset: 0.82, opacity: 0, transform: at(to) },
      { offset: 1, opacity: 0, transform: at(to) },
    ],
    { duration: TAP_DEMO_MS, iterations: loop ? Infinity : 1 }
  );
  if (!loop) {
    const anim = tapAnim;
    anim.onfinish = () => {
      if (tapAnim !== anim) return;
      // Back to the Bring to life demo when its tip is still up.
      tapDemo(ui.lifeTip.hidden ? null : ui.life);
    };
  }
}

/** "Pick a piece below": the hand shows where the tray is (playtest 2026-12-09). */
function pointAtTray(): void {
  tapDemo(ui.tray, false);
}

window.addEventListener('resize', () => {
  if (tapAim) tapDemo(tapAim.el, tapAim.loop);
});

function armLifeTip(): void {
  clearTimeout(tipTimer);
  if (!ui.lifeTip.hidden) return;
  tipTimer = window.setTimeout(() => {
    if (coachStep === 'live' && !busy) lifeTip(true);
  }, LIFE_TIP.idleMs);
}

/** First run only: where to start, then the tip over Bring to life. */
function advanceCoach(event: 'start' | 'placed' | 'changed' | 'lived'): void {
  if (coachStep === 'place' && event === 'start') {
    if (actions.length > 0) {
      coachStep = 'live';
      armLifeTip();
    } else {
      nudgeTool = 'water';
      coach('Drag Water to the meadow next to the spring.');
    }
    return;
  }
  if (coachStep === 'place' && event === 'placed') {
    coachStep = 'live';
    if (nudgeTool === 'water') nudgeTool = null;
    coach(null);
  }
  if (coachStep === 'live' && (event === 'placed' || event === 'changed')) {
    if (event === 'placed') tipPieces += 1;
    const result = evaluate(puzzle, state.board);
    const goalMet = result.main || result.stars.some(Boolean);
    if (goalMet || tipPieces >= LIFE_TIP.afterPieces) lifeTip(true);
    else armLifeTip();
    return;
  }
  if (coachStep === 'live' && event === 'lived') {
    coachStep = 'done';
    lifeTip(false);
    try {
      localStorage.setItem(COACH_KEY, '1');
    } catch {
      // Private mode: the coach shows again next time, which is fine.
    }
  }
}

/** Actions at the last Bring to life; the button breathes when they differ. */
let livedActions = '';

function syncLifeReady(): void {
  ui.life.classList.toggle(
    'ready',
    !busy && actions.length > 0 && JSON.stringify(actions) !== livedActions
  );
}

// ---------------------------------------------------------------- render UI

/** One line on the note: a box for the required goal, a star for each bonus. */
function goalLine(g: Goal, ok: boolean | null, isMain: boolean): HTMLLIElement {
  const li = document.createElement('li');
  li.className = isMain ? 'goal main' : 'goal bonus';
  li.dataset.state = ok === null ? 'idle' : ok ? 'yes' : 'no';
  const mark = document.createElement('span');
  mark.className = 'mark';
  mark.setAttribute('aria-hidden', 'true');
  if (isMain) mark.textContent = ok === null ? '' : ok ? '✓' : '✕';
  else mark.textContent = ok ? '★' : '☆';
  const text = document.createElement('span');
  text.textContent = g.text;
  li.append(mark, text);
  li.addEventListener('click', () => showGoal(g));
  return li;
}

function noteBlock(
  kind: 'required' | 'bonus',
  title: string,
  hint: string,
  lines: HTMLLIElement[]
): HTMLElement {
  const block = document.createElement('section');
  block.className = `note-block ${kind}`;
  const head = document.createElement('h2');
  head.textContent = title;
  const small = document.createElement('span');
  small.textContent = hint;
  head.append(small);
  const list = document.createElement('ul');
  list.append(...lines);
  block.append(head, list);
  return block;
}

/** Folds the goal note out over the board, or back to its summary line. */
function setNote(open: boolean): void {
  ui.top.classList.toggle('open', open);
  ui.noteToggle.setAttribute('aria-expanded', String(open));
}

/** Builds a crisp sculpted clay-style SVG star for the celebration stamp. */
function makeStarSvg(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute(
    'd',
    'M12 2.4c.5 0 .95.28 1.18.73l2.24 4.54 5.01.73c.5.07.92.42 1.08.9.15.48.02 1-.34 1.35l-3.63 3.54.86 4.99c.09.5-.12 1-.53 1.3-.41.3-.95.34-1.4.1L12 18.24l-4.47 2.36c-.45.24-.99.2-1.4-.1-.41-.3-.62-.8-.53-1.3l.86-4.99-3.63-3.54c-.36-.35-.49-.87-.34-1.35.16-.48.58-.83 1.08-.9l5.01-.73 2.24-4.54A1.32 1.32 0 0 1 12 2.4Z'
  );
  path.setAttribute('fill', 'currentColor');
  svg.append(path);
  return svg;
}

/** Triggers a crisp CSS pop on a header/sidebar goal indicator when its 3D beat fires. */
function popGoalBeat(index: number): void {
  if (index < 0) {
    ui.sumMark.classList.remove('pop');
    void ui.sumMark.offsetWidth;
    ui.sumMark.classList.add('pop');
    const mainMark = ui.goals.querySelector('.goal.main .mark');
    if (mainMark instanceof HTMLElement) {
      mainMark.classList.remove('pop');
      void mainMark.offsetWidth;
      mainMark.classList.add('pop');
    }
    return;
  }
  const celStar = ui.celStars.children[index];
  if (celStar instanceof HTMLElement) {
    celStar.classList.add('earned', 'pop');
  }
  const sumStar = ui.sumStars.children[index];
  if (sumStar instanceof HTMLElement) {
    sumStar.classList.remove('pop');
    void sumStar.offsetWidth;
    sumStar.classList.add('pop');
  }
  const bonusMarks = ui.goals.querySelectorAll('.goal.bonus .mark');
  const mark = bonusMarks[index];
  if (mark instanceof HTMLElement) {
    mark.classList.remove('pop');
    void mark.offsetWidth;
    mark.classList.add('pop');
  }
}

function stopCelebration(): void {
  clearTimeout(labelRestoreTimer);
  ui.labels.classList.remove('celebrating');
  if (!celebrating && ui.celebrate.hidden) return;
  celebrating = false;
  ui.celebrate.hidden = true;
  diorama.stopCelebration();
}

function startCelebration(result: Result): void {
  const earned = result.stars.filter(Boolean).length;
  const perfect = earned === result.stars.length;
  celebrating = true;
  if (perfect) {
    nudgeTool = null;
    coach(null);
    renderTray();
  }

  ui.celebrate.dataset.tier = perfect ? 'perfect' : 'clear';
  ui.celTitle.textContent = perfect ? 'Every goal met!' : 'Goal complete!';
  ui.celSub.textContent = perfect
    ? 'A thriving little world'
    : earned === 0
      ? '3 bonus stars left'
      : `${earned} of ${result.stars.length} stars · ${result.stars.length - earned} left`;
  ui.celStars.replaceChildren(
    ...result.stars.map(() => {
      const slot = document.createElement('span');
      slot.className = 'cel-star';
      slot.append(makeStarSvg());
      return slot;
    })
  );
  ui.celebrate.hidden = false;
  // While the celebration ribbon shows Share, hide the duplicate compact result bar.
  ui.result.hidden = true;

  // Gently hush DOM name pills during the 3D star flourish, then bring them back.
  ui.labels.classList.add('celebrating');
  clearTimeout(labelRestoreTimer);
  labelRestoreTimer = window.setTimeout(
    () => ui.labels.classList.remove('celebrating'),
    2700
  );

  diorama.celebrate(puzzle, result, (idx) => popGoalBeat(idx));
}

/** The day's goals as a paper note: what you must do, then what earns stars. */
function renderGoals(result: Result | null): void {
  const main = result ? result.main : null;
  ui.noteToggle.dataset.state = main === null ? 'idle' : main ? 'yes' : 'no';
  ui.sumMark.textContent = main === null ? '' : main ? '✓' : '✕';
  ui.sumText.textContent = puzzle.main.text;
  ui.sumStars.replaceChildren(
    ...puzzle.stars.map((_, k) => {
      const s = document.createElement('span');
      s.className = 's';
      s.textContent = result?.stars[k] ? '★' : '☆';
      return s;
    })
  );
  ui.sumStars.setAttribute(
    'aria-label',
    `${result?.stars.filter(Boolean).length ?? 0} of ${puzzle.stars.length} bonus stars`
  );
  ui.goals.replaceChildren(
    noteBlock('required', 'To finish', 'required', [
      goalLine(puzzle.main, result ? result.main : null, true),
    ]),
    noteBlock(
      'bonus',
      'Bonus stars',
      'optional, up to 3',
      puzzle.stars.map((g, k) =>
        goalLine(g, result ? result.stars[k]! : null, false)
      )
    )
  );
}

function renderTray(): void {
  const tools = editor
    ? editor.getTrayTools()
    : (Object.keys(puzzle.set) as Tool[]);
  ui.tray.replaceChildren(
    ...tools.map((t) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = nudgeTool === t ? 'tool nudge' : 'tool';
      const left = remaining(puzzle, state, t);
      b.disabled = left <= 0 || busy;
      b.setAttribute('aria-pressed', String(tool === t));
      b.setAttribute('aria-label', `${TOOL_LABEL[t]} (${left} left)`);
      b.title = TOOL_LABEL[t];
      const icon = createToolIcon(t);
      const count = document.createElement('span');
      count.className = 'count';
      count.setAttribute('aria-hidden', 'true');
      count.textContent = `×${left}`;
      b.append(icon, count);
      b.addEventListener('click', () => {
        if (pieceDrag?.moved) return; // a drag just dropped this piece
        selectTool(tool === t ? null : t);
      });
      b.addEventListener('pointerdown', (e) => startPieceDrag(e, t, b));
      return editor ? editor.decorateTrayButton(t, b) : b;
    })
  );
  ui.undo.disabled = busy || actions.length === 0;
  ui.restart.disabled = busy || actions.length === 0;
  ui.life.disabled = busy;
  syncLifeReady();
}

function selectTool(next: Tool | null): void {
  if (next) {
    setNote(false);
    if (editor?.isPainting()) editor.clearBrush();
  }
  tool = next && remaining(puzzle, state, next) > 0 ? next : null;
  if (tool && tapAim?.el === ui.tray)
    tapDemo(ui.lifeTip.hidden ? null : ui.life);
  if (tool && tool === nudgeTool && coachStep === 'done') {
    nudgeTool = null; // the hint did its job
    coach(null);
  }
  diorama.setHighlights(tool ? targets(puzzle, state, tool) : []);
  renderTray();
}

function showResult(result: Result | null): void {
  renderGoals(result);
  if (!result) {
    ui.result.hidden = true;
    return;
  }
  const stars = result.stars.map((s) => (s ? '★' : '☆')).join('');
  ui.resultText.textContent = result.main
    ? `${puzzle.main.text}. ${stars}`
    : `Not yet: ${puzzle.main.text.toLowerCase()}.`;
  ui.share.hidden = !result.main;
  ui.result.hidden = false;
}

/** After two runs below three stars: the day's hint, once per session. */
function maybeHint(result: Result): void {
  if (result.main && result.stars.every(Boolean)) return;
  missedRuns += 1;
  if (missedRuns < 2 || hintShown || !puzzle.hint) return;
  hintShown = true;
  nudgeTool = puzzle.hint.tool;
  coach(`Hint: ${puzzle.hint.text}`);
  renderTray();
}

// ---------------------------------------------------------------- actions

function scheduleSave(lived: boolean): Promise<Result | null> {
  clearTimeout(saveTimer);
  const run = async () => {
    try {
      const saved = await save(dayKey, puzzle, actions, lived);
      return saved.result;
    } catch (error) {
      console.warn('save failed', error);
      if (lived) toast('Could not save. Your village stays on this device.');
      return null;
    }
  };
  if (lived) return run();
  saveTimer = window.setTimeout(() => void run(), 1200);
  return Promise.resolve(null);
}

function commit(next: Action[], placed?: number): void {
  stopCelebration();
  actions = next;
  state = replay(puzzle, actions).state;
  diorama.sync(state.board, placed);
  resetScene();
  showResult(null);
  advanceCoach(placed !== undefined ? 'placed' : 'changed');
  if (tool && remaining(puzzle, state, tool) <= 0) tool = null;
  selectTool(tool);
  void scheduleSave(false);
}

/** Takes back the player's latest action on a cell and says what went. */
function removeAt(cell: number): boolean {
  const taken = withdraw(puzzle, actions, cell);
  if (!taken) return false;
  const last = actions.findLast((a) => a.cell === cell)!;
  const what = last.t === 'strike' ? 'Carving' : TOOL_LABEL[last.tool];
  const n = taken.dropped.length;
  const extra = n ? ` (and ${n} piece${n > 1 ? 's' : ''} that needed it)` : '';
  commit(taken.actions);
  toast(`${what} removed${extra}`);
  return true;
}

/** A drop never takes a piece back; only a tap on the board does. */
function tapCell(cell: number, takeBack = true): void {
  if (busy) return;
  if (editor?.handleBoardTap(cell)) return;
  if (!tool) {
    if (removeAt(cell)) return;
    // Fixed pieces name themselves; reeds and bushes just hop.
    if (peekLabel(cell)) return;
    const c = state.board.cells[cell];
    if (c && (c.struct === 'bush' || c.ground === 'reeds')) {
      diorama.bounce(cell);
      return;
    }
    toast('Pick a piece below', TAP_DEMO_MS);
    pointAtTray();
    return;
  }
  const action: Action =
    tool === 'pickaxe' ? { t: 'strike', cell } : { t: 'place', tool, cell };
  const refusal = check(puzzle, state, action);
  if (refusal) {
    // Tapping a piece of the selected kind that you placed takes it back.
    const last = actions.findLast((a) => a.cell === cell);
    const sameKind =
      last && (last.t === 'strike' ? 'pickaxe' : last.tool) === tool;
    if (takeBack && sameKind && removeAt(cell)) return;
    diorama.refuse(cell);
    if (refusal === 'anchor') peekLabel(cell);
    toast(REFUSAL_TEXT[refusal]);
    return;
  }
  apply(puzzle, state, action); // throws if the engine disagrees with check()
  commit([...actions, action], cell);
}

/** x2 stays on between runs in this session, so a replay can go fast at once. */
function setSpeed(fast: boolean): void {
  diorama.runSpeed = fast ? 2 : 1;
  ui.speed.setAttribute('aria-pressed', String(fast));
}

async function live(): Promise<void> {
  if (busy) return;
  busy = true;
  livedActions = JSON.stringify(actions);
  selectTool(null);
  lifeTip(false);
  stopCelebration();
  setNote(false);
  ui.speed.hidden = false;
  diorama.setHighlights([]);
  diorama.flagProps([]);
  ui.labels.classList.add('quiet');
  renderTray();
  resetScene();
  const local = evaluate(puzzle, state.board);
  await bringToLife(diorama, puzzle, state.board, say);
  ui.speed.hidden = true;
  const savePromise = scheduleSave(true);
  busy = false;
  ui.labels.classList.remove('quiet');
  advanceCoach('lived');
  maybeHint(local);
  selectTool(tool);
  showResult(local);
  if (local.main) {
    startCelebration(local);
  } else {
    showBlockers(state.board);
  }
  const server = await savePromise;
  if (
    server &&
    (server.main !== local.main ||
      server.stars.some((s, i) => s !== local.stars[i]))
  ) {
    showResult(server);
  }
}

async function shareShot(): Promise<void> {
  if (!onReddit()) {
    toast('Sharing works inside Reddit');
    return;
  }
  if (!loggedIn()) {
    toast('Log in to share your village');
    return;
  }
  ui.share.disabled = true;
  ui.celShare.disabled = true;
  try {
    await share(dayKey, diorama.capture());
    toast('Shared as a comment');
  } catch (error) {
    console.warn('share failed', error);
    toast('Sharing failed');
  } finally {
    ui.share.disabled = false;
    ui.celShare.disabled = false;
  }
}

// ---------------------------------------------------------------- input

const ORBIT_RAD_PER_PX = 0.0075;
const DRAG_THRESHOLD_PX = 8;

type DragState = {
  id: number;
  x0: number;
  y0: number;
  x: number;
  t0: number;
  t: number;
  dragging: boolean;
  vel: number;
};

let drag: DragState | null = null;

// ------------------------------------------------------- piece drag and drop

/**
 * Players also drag a piece from the tray onto the board (playtest
 * 2026-12-09). The drop runs the same path as tap, then tap.
 */
const PIECE_DRAG_PX = 10;

type PieceDrag = {
  id: number;
  tool: Tool;
  button: HTMLButtonElement;
  x0: number;
  y0: number;
  moved: boolean;
  ghost: HTMLElement | null;
  hover: number | null;
};

let pieceDrag: PieceDrag | null = null;

function startPieceDrag(
  e: PointerEvent,
  t: Tool,
  button: HTMLButtonElement
): void {
  if (!e.isPrimary || busy || button.disabled || pieceDrag) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  pieceDrag = {
    id: e.pointerId,
    tool: t,
    button,
    x0: e.clientX,
    y0: e.clientY,
    moved: false,
    ghost: null,
    hover: null,
  };
  try {
    button.setPointerCapture(e.pointerId);
  } catch {
    // Synthetic pointer events in automated tests may not support capture.
  }
}

/** The board cell under the pointer, or null over the UI or off the board. */
function boardCellAt(x: number, y: number): number | null {
  return document.elementFromPoint(x, y) === ui.canvas
    ? diorama.cellAt(x, y)
    : null;
}

function movePieceDrag(e: PointerEvent): void {
  const d = pieceDrag;
  if (!d || e.pointerId !== d.id) return;
  if (!d.moved) {
    if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < PIECE_DRAG_PX) return;
    d.moved = true;
    setNote(false);
    d.button.classList.add('lifted');
    d.ghost = document.createElement('div');
    d.ghost.className = `piece-ghost ${e.pointerType === 'mouse' ? '' : 'touch'}`;
    d.ghost.append(createToolIcon(d.tool));
    document.body.append(d.ghost);
  }
  d.ghost!.style.left = `${e.clientX}px`;
  d.ghost!.style.top = `${e.clientY}px`;
  const cell = boardCellAt(e.clientX, e.clientY);
  if (cell === d.hover) return;
  d.hover = cell;
  // Over a free target only that cell glows; elsewhere every target does.
  const free = targets(puzzle, state, d.tool);
  diorama.setHighlights(cell !== null && free.includes(cell) ? [cell] : free);
}

function endPieceDrag(e: PointerEvent, drop: boolean): void {
  const d = pieceDrag;
  if (!d || e.pointerId !== d.id) return;
  d.ghost?.remove();
  d.button.classList.remove('lifted');
  // Keep the record until the click that follows pointerup has been ignored.
  window.setTimeout(() => {
    if (pieceDrag === d) pieceDrag = null;
  }, 0);
  if (!d.moved) return;
  const cell = drop ? boardCellAt(e.clientX, e.clientY) : null;
  if (cell === null || busy) {
    selectTool(tool); // back to what was selected before the drag
    return;
  }
  selectTool(d.tool);
  tapCell(cell, false);
}

window.addEventListener('pointermove', movePieceDrag);
window.addEventListener('pointerup', (e) => endPieceDrag(e, true));
window.addEventListener('pointercancel', (e) => endPieceDrag(e, false));

function refreshIdleAfterOrbit(): void {
  if (!busy && !celebrating && ui.result.hidden) resetScene();
}

ui.canvas.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  setNote(false);
  diorama.stopOrbit();
  const now = performance.now();
  drag = {
    id: e.pointerId,
    x0: e.clientX,
    y0: e.clientY,
    x: e.clientX,
    t0: now,
    t: now,
    dragging: false,
    vel: 0,
  };
});

ui.canvas.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const now = performance.now();
  if (!drag.dragging) {
    if (
      Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < DRAG_THRESHOLD_PX
    )
      return;
    drag.dragging = true;
    ui.canvas.classList.add('grabbing');
    try {
      ui.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events in automated tests may not support capture.
    }
    drag.x = e.clientX;
    drag.t = now;
    return;
  }
  const dx = e.clientX - drag.x;
  const dt = Math.max(0.004, (now - drag.t) / 1000);
  const deltaAz = -dx * ORBIT_RAD_PER_PX;
  diorama.orbitBy(deltaAz);
  drag.vel = drag.vel * 0.55 + (deltaAz / dt) * 0.45;
  drag.x = e.clientX;
  drag.t = now;
});

function endDrag(e: PointerEvent, allowTap: boolean): void {
  if (!drag || e.pointerId !== drag.id) return;
  const cur = drag;
  drag = null;
  ui.canvas.classList.remove('grabbing');
  try {
    if (ui.canvas.hasPointerCapture(e.pointerId))
      ui.canvas.releasePointerCapture(e.pointerId);
  } catch {
    // Ignore when capture was not held.
  }
  const now = performance.now();
  if (cur.dragging) {
    const reduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    const coastVel = reduced || now - cur.t > 90 ? 0 : cur.vel;
    diorama.flingOrbit(coastVel, refreshIdleAfterOrbit);
    return;
  }
  if (allowTap && now - cur.t0 < 700) {
    const cell = diorama.cellAt(e.clientX, e.clientY);
    if (cell !== null) tapCell(cell);
    else if (!busy) selectTool(null); // a tap beside the diorama puts the piece down
  }
}

ui.canvas.addEventListener('pointerup', (e) => endDrag(e, true));
ui.canvas.addEventListener('pointercancel', (e) => endDrag(e, false));

ui.undo.addEventListener(
  'click',
  () => actions.length && commit(actions.slice(0, -1))
);
ui.restart.addEventListener('click', () => commit([]));
ui.speed.addEventListener('click', () => setSpeed(diorama.runSpeed === 1));
/** Turns the board; waiting walkers step to the side that faces the camera. */
async function turn(dir: 1 | -1): Promise<void> {
  await diorama.rotate(dir);
  refreshIdleAfterOrbit();
}

window.addEventListener('keydown', (e) => {
  if (
    e.target instanceof HTMLButtonElement ||
    e.target instanceof HTMLInputElement
  )
    return;
  if (e.key === 'ArrowLeft') void turn(1);
  else if (e.key === 'ArrowRight') void turn(-1);
});

ui.life.addEventListener('click', () => void live());
ui.noteToggle.addEventListener('click', () =>
  setNote(!ui.top.classList.contains('open'))
);
ui.share.addEventListener('click', () => void shareShot());
ui.celShare.addEventListener('click', () => void shareShot());
ui.celClose.addEventListener('click', () => {
  ui.celebrate.hidden = true;
  // Restore compact Share control while keeping the 3D living afterglow active.
  ui.result.hidden = false;
});

// ---------------------------------------------------------------- start

async function start(): Promise<void> {
  diorama.start();
  const data = await init();
  dayKey = data.dayKey;
  puzzle = puzzleForDay(dayKey);
  if (import.meta.env.VITE_LOCAL_EDITOR === '1') {
    const askedId = Number(
      new URLSearchParams(window.location.search).get('puzzle')
    );
    const matched = PUZZLES.find((p) => p.id === askedId);
    if (matched) puzzle = matched;
  }
  const restored = replay(puzzle, data.progress?.actions ?? []);
  actions = restored.invalidAt === null ? (data.progress?.actions ?? []) : [];
  state = replay(puzzle, actions).state;

  ui.kicker.textContent = `Clayhaven #${dayNumber(dayKey)} · ${puzzle.difficulty}`;
  ui.title.textContent = puzzle.title;
  ui.sceneLine.textContent = puzzle.scene;
  livedActions = JSON.stringify(actions);
  renderGoals(data.progress?.best ?? null);
  // A fresh day opens with its goals in view; they fold on the first move.
  setNote(actions.length === 0 && !data.progress?.best);
  diorama.sync(state.board);
  diorama.settleWater();
  buildLabels(state.board);
  resetScene();
  advanceCoach('start');
  selectTool(null);
  diorama.relayout();

  if (import.meta.env.VITE_LOCAL_EDITOR === '1') {
    const { mountEditor } = await import('./editor/panel.ts');
    const applyEditedPuzzle = (next: Puzzle, resetActions: boolean) => {
      stopCelebration();
      puzzle = next;
      if (resetActions) {
        actions = [];
      } else {
        const replayed = replay(puzzle, actions);
        if (replayed.invalidAt !== null) {
          actions = actions.slice(0, replayed.invalidAt);
        }
      }
      state = replay(puzzle, actions).state;
      ui.kicker.textContent = `Puzzle #${puzzle.id} · ${puzzle.difficulty}`;
      ui.title.textContent = puzzle.title;
      ui.sceneLine.textContent = puzzle.scene;
      livedActions = '';
      showResult(null);
      diorama.sync(state.board);
      diorama.settleWater();
      buildLabels(state.board);
      resetScene();
      selectTool(tool);
      diorama.relayout();
    };

    editor = mountEditor({
      puzzles: PUZZLES,
      getPuzzle: () => puzzle,
      applyPuzzle: applyEditedPuzzle,
      selectPuzzleById: (id) => {
        const found = PUZZLES.find((p) => p.id === id);
        if (found) {
          const url = new URL(window.location.href);
          url.searchParams.set('puzzle', String(id));
          window.history.replaceState(null, '', url);
          applyEditedPuzzle(found, true);
        }
      },
      previewSolution: (solActions) => {
        commit(solActions);
        diorama.settleWater();
      },
      onBrushChange: (brush) => {
        if (brush) selectTool(null);
      },
      onLayoutChange: relayout,
      notify: (text) => toast(text, 2200),
    });
    renderTray();
    diorama.relayout();
  }
}

void start();
