// Expanded view: the full game.

import type * as THREE from 'three';
import { dayNumber, puzzleForDay } from '../shared/daily.ts';
import { PUZZLES } from '../shared/puzzles.ts';
import {
  apply,
  check,
  evaluate,
  remaining,
  replay,
  startBoard,
  targets,
  type Action,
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
import { bringToLife } from './scene/life.ts';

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

// ---------------------------------------------------------------- feedback

let toastTimer = 0;
function toast(text: string): void {
  if (!text) return;
  ui.toast.textContent = text;
  ui.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => ui.toast.classList.remove('show'), 1600);
}

function say(at: THREE.Vector3, text: string): void {
  const el = document.createElement('div');
  el.className = 'bubble';
  el.textContent = text;
  ui.bubbles.append(el);
  bubbles.push({ el, at });
}

function clearScene(): void {
  bubbles.forEach((b) => b.el.remove());
  bubbles = [];
  diorama.actors.clear();
}

diorama.onTick(() => {
  for (const b of bubbles) {
    const p = diorama.toScreen(b.at);
    b.el.style.left = `${p.x}px`;
    b.el.style.top = `${p.y}px`;
  }
});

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
      b.className = 'tool';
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
  diorama.setHighlights(tool ? targets(puzzle, state, tool) : []);
  renderTray();
}

function showResult(result: Result | null): void {
  renderGoals(result);
  if (!result) {
    if (!ui.result.hidden) {
      ui.result.hidden = true;
      diorama.relayout();
    }
    return;
  }
  const stars = result.stars.map((s) => (s ? '★' : '☆')).join('');
  ui.resultText.textContent = result.main
    ? `${puzzle.main.text}. ${stars}`
    : `Not yet: ${puzzle.main.text.toLowerCase()}.`;
  ui.share.hidden = !result.main;
  ui.result.hidden = false;
  diorama.relayout();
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
  clearScene();
  diorama.sync(state.board, placed);
  showResult(null);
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
  renderTray();
  clearScene();
  const local = evaluate(puzzle, state.board);
  await bringToLife(diorama, puzzle, state.board, say);
  const server = await scheduleSave(true);
  busy = false;
  selectTool(tool);
  showResult(server ?? local);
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
    void diorama.rotate(dx > 0 ? -1 : 1);
  }
});
ui.canvas.addEventListener('pointercancel', () => (down = null));

ui.undo.addEventListener(
  'click',
  () => actions.length && commit(actions.slice(0, -1))
);
ui.restart.addEventListener('click', () => commit([]));
ui.rotateLeft.addEventListener('click', () => void diorama.rotate(1));
ui.rotateRight.addEventListener('click', () => void diorama.rotate(-1));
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
  selectTool(null);
  diorama.relayout();
}

void start();
