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
  startBoard,
  targets,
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
import { perfHud, SPIKE_HUD } from './perf.ts';
import { Diorama } from './scene/diorama.ts';
import { bringToLife, placeIdle } from './scene/life.ts';
import { PALETTE } from './scene/look.ts';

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
  tray: $('tray'),
  undo: $<HTMLButtonElement>('undo'),
  restart: $<HTMLButtonElement>('restart'),
  rotateLeft: $<HTMLButtonElement>('rotate-left'),
  rotateRight: $<HTMLButtonElement>('rotate-right'),
  life: $<HTMLButtonElement>('life'),
  result: $('result'),
  resultText: $('result-text'),
  share: $<HTMLButtonElement>('share'),
  toast: $('toast'),
  coach: $('coach'),
  labels: $('labels'),
  bubbles: $('bubbles'),
  perf: $('perf'),
};

const diorama = new Diorama({
  canvas: ui.canvas,
  maxPixelRatio: 2,
  insets: () => ({
    top: ui.top.getBoundingClientRect().bottom,
    bottom: window.innerHeight - ui.bottom.getBoundingClientRect().top,
  }),
});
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
  placeIdle(diorama, puzzle, state.board);
}

diorama.onTick(() => {
  for (const b of [...bubbles, ...labels]) {
    const p = diorama.toScreen(b.at);
    b.el.style.left = `${p.x}px`;
    b.el.style.top = `${p.y}px`;
  }
});

// ---------------------------------------------------------------- labels

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
const whoHex = (who: string | null) =>
  hex(who === 'Bram' ? PALETTE.bram : PALETTE.mira);

/** Name tags over the scene's fixed pieces, so every goal names something visible. */
function buildLabels(board: Board): void {
  const named = new Set(
    [puzzle.main, ...puzzle.stars].flatMap((g) =>
      g.type === 'walk' ? [parseCell(g.to, board.size)] : []
    )
  );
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
        case 'bakery':
          text = 'Bakery';
          height = 1.0;
          break;
        case 'spring':
          text = 'Spring';
          height = 0.45;
          break;
        case 'jetty':
          text = 'Jetty';
          height = 0.8;
          break;
        case 'millA':
          text = cell.who ? `${cell.who}’s mill` : 'Mill';
          height = 1.15;
          break;
        case 'oak':
          if (named.has(i)) text = 'Old oak';
          height = 1.25;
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
}

const GOAL_RULE: Record<Goal['type'], string> = {
  boat: 'The river must run from the spring to the jetty.',
  mill: 'A mill turns when it touches flowing water.',
  walk: 'People walk on meadow, bridges and masonry. Water, walls and buildings stop them.',
  houses: 'Houses count when their sides touch.',
  forest: 'Trees count when their sides touch.',
  riverside: 'A house is on the riverbank when it touches flowing water.',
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
    default:
      return [];
  }
}

/** A tap on a goal chip lights up its places and says the rule behind it. */
function showGoal(g: Goal): void {
  if (busy) return;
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

function coach(text: string | null): void {
  ui.coach.hidden = !text;
  if (text) ui.coach.textContent = text;
}

/** First run only: two short steps, on any puzzle. */
function advanceCoach(event: 'start' | 'placed' | 'lived'): void {
  if (coachStep === 'place' && event === 'start') {
    if (actions.length > 0) {
      coachStep = 'live';
    } else {
      nudgeTool = 'water';
      coach('Tap Water, then the meadow next to the spring.');
      return;
    }
  }
  if (coachStep === 'place' && event === 'placed') coachStep = 'live';
  if (coachStep === 'live' && event !== 'lived') {
    if (nudgeTool === 'water') nudgeTool = null;
    coach('Build freely. Bring to life tests your diorama, as often as you like.');
    return;
  }
  if (coachStep === 'live' && event === 'lived') {
    coachStep = 'done';
    coach(null);
    try {
      localStorage.setItem(COACH_KEY, '1');
    } catch {
      // Private mode: the coach shows again next time, which is fine.
    }
  }
}

// ---------------------------------------------------------------- render UI

const goalMark = (g: Goal, isMain: boolean) =>
  isMain ? (g.type === 'mill' ? '⚙' : '⛵') : '★';

function renderGoals(result: Result | null): void {
  const all: [Goal, boolean | null, boolean][] = [
    [puzzle.main, result ? result.main : null, true],
    ...puzzle.stars.map((g, k): [Goal, boolean | null, boolean] => [
      g,
      result ? result.stars[k]! : null,
      false,
    ]),
  ];
  ui.goals.replaceChildren(
    ...all.map(([g, ok, isMain]) => {
      const li = document.createElement('li');
      li.className = isMain ? 'goal main' : 'goal';
      li.dataset.state = ok === null ? 'idle' : ok ? 'yes' : 'no';
      const mark = document.createElement('span');
      mark.className = 'mark';
      mark.textContent =
        ok === false ? (isMain ? '✕' : '☆') : goalMark(g, isMain);
      li.append(mark, g.text);
      li.addEventListener('click', () => showGoal(g));
      return li;
    })
  );
}

function renderTray(): void {
  const tools = Object.keys(puzzle.set) as Tool[];
  ui.tray.replaceChildren(
    ...tools.map((t) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = nudgeTool === t ? 'tool nudge' : 'tool';
      const left = remaining(puzzle, state, t);
      b.disabled = left <= 0 || busy;
      b.setAttribute('aria-pressed', String(tool === t));
      const name = document.createElement('span');
      name.textContent = TOOL_LABEL[t];
      const count = document.createElement('span');
      count.className = 'count';
      count.textContent = `×${left}`;
      b.append(name, count);
      b.addEventListener('click', () => selectTool(tool === t ? null : t));
      return b;
    })
  );
  ui.undo.disabled = busy || actions.length === 0;
  ui.restart.disabled = busy || actions.length === 0;
  ui.life.disabled = busy;
  ui.rotateLeft.disabled = ui.rotateRight.disabled = busy;
}

function selectTool(next: Tool | null): void {
  tool = next && remaining(puzzle, state, next) > 0 ? next : null;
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
      const saved = await save(dayKey, actions, lived);
      return saved.result;
    } catch (error) {
      console.warn('save failed', error);
      if (lived) toast('Could not save. Your diorama stays on this device.');
      return null;
    }
  };
  if (lived) return run();
  saveTimer = window.setTimeout(() => void run(), 1200);
  return Promise.resolve(null);
}

function commit(next: Action[], placed?: number): void {
  actions = next;
  state = replay(puzzle, actions).state;
  diorama.sync(state.board, placed);
  resetScene();
  showResult(null);
  if (placed !== undefined) advanceCoach('placed');
  if (tool && remaining(puzzle, state, tool) <= 0) tool = null;
  selectTool(tool);
  void scheduleSave(false);
}

function tapCell(cell: number): void {
  if (busy) return;
  if (!tool) {
    toast('Pick a piece below');
    return;
  }
  const action: Action =
    tool === 'pickaxe' ? { t: 'strike', cell } : { t: 'place', tool, cell };
  const refusal = check(puzzle, state, action);
  if (refusal) {
    diorama.refuse(cell);
    toast(REFUSAL_TEXT[refusal]);
    return;
  }
  apply(puzzle, state, action); // throws if the engine disagrees with check()
  commit([...actions, action], cell);
}

async function live(): Promise<void> {
  if (busy) return;
  busy = true;
  diorama.setHighlights([]);
  ui.labels.classList.add('quiet');
  renderTray();
  resetScene();
  const local = evaluate(puzzle, state.board);
  await bringToLife(diorama, puzzle, state.board, say);
  const server = await scheduleSave(true);
  busy = false;
  ui.labels.classList.remove('quiet');
  const result = server ?? local;
  advanceCoach('lived');
  maybeHint(result);
  selectTool(tool);
  showResult(result);
}

async function shareShot(): Promise<void> {
  if (!onReddit()) {
    toast('Sharing works inside Reddit');
    return;
  }
  if (!loggedIn()) {
    toast('Log in to share your diorama');
    return;
  }
  ui.share.disabled = true;
  try {
    await share(dayKey, diorama.capture());
    toast('Shared as a comment');
  } catch (error) {
    console.warn('share failed', error);
    toast('Sharing failed');
  } finally {
    ui.share.disabled = false;
  }
}

// ---------------------------------------------------------------- input

let down: { x: number; y: number; t: number } | null = null;
ui.canvas.addEventListener('pointerdown', (e) => {
  down = { x: e.clientX, y: e.clientY, t: performance.now() };
});
ui.canvas.addEventListener('pointerup', (e) => {
  if (!down) return;
  const dx = e.clientX - down.x;
  const dy = e.clientY - down.y;
  const quick = performance.now() - down.t < 700;
  down = null;
  if (Math.hypot(dx, dy) < 10 && quick) {
    const cell = diorama.cellAt(e.clientX, e.clientY);
    if (cell !== null) tapCell(cell);
  } else if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && !busy) {
    void turn(dx > 0 ? -1 : 1);
  }
});
ui.canvas.addEventListener('pointercancel', () => (down = null));

ui.undo.addEventListener(
  'click',
  () => actions.length && commit(actions.slice(0, -1))
);
ui.restart.addEventListener('click', () => commit([]));
/** Turns the board; waiting walkers step to the side that faces the camera. */
async function turn(dir: 1 | -1): Promise<void> {
  await diorama.rotate(dir);
  if (!busy && ui.result.hidden) resetScene();
}

ui.rotateLeft.addEventListener('click', () => void turn(1));
ui.rotateRight.addEventListener('click', () => void turn(-1));
ui.life.addEventListener('click', () => void live());
ui.share.addEventListener('click', () => void shareShot());

// ---------------------------------------------------------------- start

async function start(): Promise<void> {
  diorama.start();
  const data = await init();
  dayKey = data.dayKey;
  puzzle = puzzleForDay(dayKey);
  const restored = replay(puzzle, data.progress?.actions ?? []);
  actions = restored.invalidAt === null ? (data.progress?.actions ?? []) : [];
  state = replay(puzzle, actions).state;

  ui.kicker.textContent = `Diorama #${dayNumber(dayKey)} · ${puzzle.difficulty}`;
  ui.title.textContent = puzzle.title;
  ui.sceneLine.textContent = puzzle.scene;
  renderGoals(data.progress?.best ?? null);
  diorama.sync(state.board);
  diorama.settleWater();
  buildLabels(state.board);
  resetScene();
  advanceCoach('start');
  selectTool(null);
  diorama.relayout();
}

void start();
