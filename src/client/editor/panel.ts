// Local puzzle editor panel + tray resource steppers.
// Dynamically imported by src/client/game.ts only when `npm run local` is used.

import './editor.css';
import type { Action, Puzzle, Tool } from '../../shared/engine.ts';
import {
  ALL_TOOLS,
  PALETTE_ITEMS,
  adjustToolCount,
  applyBrush,
  clonePuzzle,
  puzzleSignature,
  type Brush,
  type ResolverReport,
} from './model.ts';

export type EditorHost = {
  puzzles: readonly Puzzle[];
  getPuzzle: () => Puzzle;
  applyPuzzle: (next: Puzzle, resetActions: boolean) => void;
  selectPuzzleById: (id: number) => void;
  previewSolution: (actions: Action[]) => void;
  onBrushChange: (brush: Brush | null) => void;
  onLayoutChange: () => void;
  notify: (text: string) => void;
};

export type EditorController = {
  handleBoardTap: (cell: number) => boolean;
  isPainting: () => boolean;
  clearBrush: () => void;
  getRightInset: () => number;
  getTrayTools: () => readonly Tool[];
  decorateTrayButton: (tool: Tool, button: HTMLButtonElement) => HTMLElement;
  syncFromHost: (savedPuzzle?: Puzzle) => void;
};

function formatDelta(cur: number, prev: number | null): string {
  if (prev === null || cur === prev) return '';
  const diff = cur - prev;
  return diff > 0 ? `(+${diff})` : `(${diff})`;
}

export function mountEditor(host: EditorHost): EditorController {
  document.body.classList.add('editor-active');

  let activeBrush: Brush | null = null;
  let activeItemId: string | null = null;
  let savedSnapshot: Puzzle = clonePuzzle(host.getPuzzle());
  let lastReport: ResolverReport | null = null;
  let prevReport: ResolverReport | null = null;
  let checking = false;
  let saving = false;

  const panel = document.createElement('aside');
  panel.id = 'editor-panel';
  panel.className = 'editor-panel';
  panel.setAttribute('aria-label', 'Puzzle editor');

  // Header
  const head = document.createElement('div');
  head.className = 'ed-head';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'ed-title-wrap';
  const title = document.createElement('h2');
  title.className = 'ed-title';
  title.textContent = 'Puzzle Editor';
  const dirtyBadge = document.createElement('span');
  dirtyBadge.className = 'ed-dirty';
  dirtyBadge.textContent = 'Unsaved';
  dirtyBadge.hidden = true;
  titleWrap.append(title, dirtyBadge);

  const collapseBtn = document.createElement('button');
  collapseBtn.type = 'button';
  collapseBtn.className = 'ed-collapse';
  collapseBtn.textContent = '»';
  collapseBtn.title = 'Collapse editor panel';
  collapseBtn.addEventListener('click', () => {
    const collapsed = panel.classList.toggle('collapsed');
    document.body.classList.toggle('editor-collapsed', collapsed);
    collapseBtn.textContent = collapsed ? '« Editor' : '»';
    host.onLayoutChange();
  });
  head.append(titleWrap, collapseBtn);

  // Puzzle picker
  const selectRow = document.createElement('div');
  selectRow.className = 'ed-select-row';
  const select = document.createElement('select');
  select.className = 'ed-select';
  select.setAttribute('aria-label', 'Choose puzzle to edit');
  for (const p of host.puzzles) {
    const opt = document.createElement('option');
    opt.value = String(p.id);
    opt.textContent = `#${p.id} ${p.title} (${p.size}×${p.size})`;
    select.append(opt);
  }
  select.value = String(host.getPuzzle().id);
  select.addEventListener('change', () => {
    const id = Number(select.value);
    if (!Number.isInteger(id)) return;
    setBrush(null, null);
    lastReport = null;
    prevReport = null;
    host.selectPuzzleById(id);
    savedSnapshot = clonePuzzle(host.getPuzzle());
    renderReport();
    syncDirty();
  });
  selectRow.append(select);

  // Scrollable body
  const body = document.createElement('div');
  body.className = 'ed-body';

  const chipButtons = new Map<string, HTMLButtonElement>();

  function setBrush(id: string | null, brush: Brush | null): void {
    activeItemId = id;
    activeBrush = brush;
    document.body.classList.toggle('editor-painting', brush !== null);
    for (const [key, btn] of chipButtons) {
      btn.setAttribute('aria-pressed', String(key === (id ?? 'play')));
    }
    tipEl.textContent = brush
      ? 'Click any tile on the board to place or replace. Press Esc to play.'
      : 'Play mode: place pieces from the bottom bar or click Bring to life.';
    host.onBrushChange(brush);
  }

  function makeChip(
    id: string,
    label: string,
    swatch: string,
    onClick: () => void
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ed-chip';
    btn.setAttribute('aria-pressed', 'false');
    const dot = document.createElement('span');
    dot.className = 'ed-swatch';
    dot.style.background = swatch;
    btn.append(dot, label);
    btn.addEventListener('click', onClick);
    chipButtons.set(id, btn);
    return btn;
  }

  function addGroup(
    heading: string,
    buttons: HTMLButtonElement[]
  ): HTMLElement {
    const sec = document.createElement('section');
    sec.className = 'ed-section';
    const lbl = document.createElement('p');
    lbl.className = 'ed-section-label';
    lbl.textContent = heading;
    const grid = document.createElement('div');
    grid.className = 'ed-grid';
    grid.append(...buttons);
    sec.append(lbl, grid);
    return sec;
  }

  const playBtn = makeChip('play', 'Play mode', '#fffaf0', () =>
    setBrush(null, null)
  );
  const eraserItem = PALETTE_ITEMS.find((i) => i.id === 'clear')!;
  const eraserBtn = makeChip(
    eraserItem.id,
    eraserItem.label,
    eraserItem.swatch,
    () =>
      setBrush(
        activeItemId === eraserItem.id ? null : eraserItem.id,
        activeItemId === eraserItem.id ? null : eraserItem.brush
      )
  );

  const itemsFor = (group: 'anchor' | 'piece' | 'ground') =>
    PALETTE_ITEMS.filter((i) => i.group === group).map((item) =>
      makeChip(item.id, item.label, item.swatch, () =>
        setBrush(
          activeItemId === item.id ? null : item.id,
          activeItemId === item.id ? null : item.brush
        )
      )
    );

  const tipEl = document.createElement('p');
  tipEl.className = 'ed-tip';

  // Resolver section
  const resolverBox = document.createElement('section');
  resolverBox.className = 'ed-resolver';

  const checkBtn = document.createElement('button');
  checkBtn.type = 'button';
  checkBtn.className = 'ed-btn primary';
  checkBtn.textContent = 'Check resolver';

  const reportEl = document.createElement('div');
  reportEl.className = 'ed-report';

  function renderReport(): void {
    reportEl.replaceChildren();
    if (!lastReport) {
      const hint = document.createElement('p');
      hint.className = 'ed-tip';
      hint.textContent =
        'Checks 3★ solvability, exact resource set (no slack), and openness (2–3 plans, 10–50 layouts).';
      reportEl.append(hint);
      return;
    }
    if (!lastReport.ok) {
      const err = document.createElement('p');
      err.className = 'ed-error';
      err.textContent = lastReport.error ?? 'Resolver error';
      reportEl.append(err);
      return;
    }

    const r = lastReport;
    const headRow = document.createElement('div');
    headRow.className = 'ed-report-head';
    const badge = document.createElement('span');
    badge.className = `ed-badge ${r.rules.allOk ? 'ok' : 'bad'}`;
    badge.textContent = r.rules.allOk
      ? 'ALL RULES PASS'
      : !r.solvable
        ? 'UNSOLVABLE'
        : 'NEEDS TUNING';
    const ms = document.createElement('span');
    ms.className = 'ed-ms';
    ms.textContent = `${r.durationMs} ms`;
    headRow.append(badge, ms);

    const list = document.createElement('ul');
    list.className = 'ed-metrics';

    const addMetric = (
      name: string,
      value: string,
      ok: boolean,
      delta = ''
    ) => {
      const li = document.createElement('li');
      li.className = 'ed-metric';
      const k = document.createElement('span');
      k.textContent = name;
      const v = document.createElement('span');
      v.className = `ed-metric-val ${ok ? 'ok' : 'bad'}`;
      v.textContent = value;
      if (delta) {
        const d = document.createElement('span');
        d.className = 'ed-delta';
        d.textContent = delta;
        v.append(d);
      }
      li.append(k, v);
      list.append(li);
    };

    const prevPlans = prevReport?.ok ? prevReport.plans : null;
    const prevLayouts = prevReport?.ok ? prevReport.layouts : null;

    addMetric(
      `Plans (${r.rules.plansMin}–${r.rules.plansMax})`,
      `${r.plans}${r.capped ? '+' : ''}`,
      r.rules.plansOk,
      formatDelta(r.plans, prevPlans)
    );
    addMetric(
      `Layouts (${r.rules.layoutsMin}–${r.rules.layoutsMax})`,
      `${r.layouts}${r.capped ? '+' : ''}`,
      r.rules.layoutsOk,
      formatDelta(r.layouts, prevLayouts)
    );
    addMetric(
      'Exact set',
      !r.solvable
        ? '—'
        : r.slack.length === 0
          ? 'Exact ✓'
          : `Slack: ${r.slack.join(', ')}`,
      r.rules.exactOk
    );
    addMetric(
      'Start board',
      r.rules.startOk ? 'Main unmet ✓' : 'Main already met ✕',
      r.rules.startOk
    );

    reportEl.append(headRow, list);

    if (r.sampleSolution && r.sampleSolution.length > 0) {
      const previewBtn = document.createElement('button');
      previewBtn.type = 'button';
      previewBtn.className = 'ed-btn';
      previewBtn.textContent = 'Preview 3★ solution';
      previewBtn.addEventListener('click', () => {
        setBrush(null, null);
        host.previewSolution(r.sampleSolution!);
        host.notify('Loaded a 3★ solution — click Bring to life to watch');
      });
      reportEl.append(previewBtn);
    }
  }

  async function runCheck(): Promise<void> {
    if (checking) return;
    checking = true;
    checkBtn.disabled = true;
    checkBtn.textContent = 'Checking…';
    try {
      const res = await fetch('/__editor/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ puzzle: host.getPuzzle() }),
      });
      const data = (await res.json()) as ResolverReport;
      if (lastReport?.ok) prevReport = lastReport;
      lastReport = data;
      renderReport();
    } catch (error) {
      lastReport = {
        ok: false,
        startMainMet: false,
        solvable: false,
        plans: 0,
        layouts: 0,
        capped: false,
        cap: 0,
        slack: [],
        rules: {
          plansMin: 2,
          plansMax: 3,
          layoutsMin: 10,
          layoutsMax: 50,
          plansOk: false,
          layoutsOk: false,
          exactOk: false,
          startOk: false,
          allOk: false,
        },
        sampleSolution: null,
        durationMs: 0,
        error: error instanceof Error ? error.message : String(error),
      };
      renderReport();
    } finally {
      checking = false;
      checkBtn.disabled = false;
      checkBtn.textContent = 'Check resolver';
    }
  }

  checkBtn.addEventListener('click', () => void runCheck());
  resolverBox.append(checkBtn, reportEl);

  body.append(
    addGroup('Mode', [playBtn, eraserBtn]),
    tipEl,
    addGroup('Anchors', itemsFor('anchor')),
    addGroup('Pieces & Landscape', itemsFor('piece')),
    addGroup('Ground', itemsFor('ground')),
    resolverBox
  );

  // Footer
  const footer = document.createElement('div');
  footer.className = 'ed-footer';

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'ed-btn';
  resetBtn.textContent = 'Reset';
  resetBtn.addEventListener('click', () => {
    host.applyPuzzle(clonePuzzle(savedSnapshot), true);
    lastReport = null;
    prevReport = null;
    renderReport();
    syncDirty();
    host.notify('Reverted to saved map');
  });

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'ed-btn save';
  saveBtn.textContent = 'Save map';
  saveBtn.addEventListener('click', () => void saveMap());

  async function saveMap(): Promise<void> {
    if (saving) return;
    saving = true;
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';
    try {
      const current = host.getPuzzle();
      const res = await fetch('/__editor/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ puzzle: current }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      savedSnapshot = clonePuzzle(current);
      syncDirty();
      host.notify(`Saved puzzle #${current.id} to src/shared/puzzles.ts`);
    } catch (error) {
      host.notify(
        `Save failed: ${error instanceof Error ? error.message : String(error)}`
      );
    } finally {
      saving = false;
      saveBtn.textContent = 'Save map';
      syncDirty();
    }
  }

  footer.append(resetBtn, saveBtn);
  panel.append(head, selectRow, body, footer);
  document.body.append(panel);

  new ResizeObserver(() => host.onLayoutChange()).observe(panel);

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && activeBrush !== null) {
      setBrush(null, null);
    }
  });

  function syncDirty(): void {
    const isDirty =
      puzzleSignature(host.getPuzzle()) !== puzzleSignature(savedSnapshot);
    dirtyBadge.hidden = !isDirty;
    resetBtn.disabled = !isDirty;
    saveBtn.disabled = saving || !isDirty;
  }

  setBrush(null, null);
  renderReport();
  syncDirty();

  return {
    handleBoardTap(cell: number): boolean {
      if (!activeBrush) return false;
      const next = applyBrush(host.getPuzzle(), cell, activeBrush);
      host.applyPuzzle(next, true);
      syncDirty();
      return true;
    },
    isPainting: () => activeBrush !== null,
    clearBrush: () => setBrush(null, null),
    getRightInset(): number {
      if (panel.classList.contains('collapsed')) return 0;
      const rect = panel.getBoundingClientRect();
      return Math.max(0, window.innerWidth - rect.left + 8);
    },
    getTrayTools: () => ALL_TOOLS,
    decorateTrayButton(tool: Tool, button: HTMLButtonElement): HTMLElement {
      const current = host.getPuzzle();
      const total = current.set[tool] ?? 0;

      const slot = document.createElement('div');
      slot.className = total === 0 ? 'tray-slot empty' : 'tray-slot';

      const stepper = document.createElement('div');
      stepper.className = 'tray-stepper';

      const minus = document.createElement('button');
      minus.type = 'button';
      minus.className = 'tray-step-btn';
      minus.textContent = '−';
      minus.disabled = total <= 0;
      minus.setAttribute('aria-label', `Remove one ${tool}`);
      minus.addEventListener('click', (e) => {
        e.stopPropagation();
        host.applyPuzzle(adjustToolCount(host.getPuzzle(), tool, -1), false);
        syncDirty();
      });

      const val = document.createElement('span');
      val.className = 'tray-step-val';
      val.textContent = String(total);
      val.title = `Total ${tool} in puzzle set`;

      const plus = document.createElement('button');
      plus.type = 'button';
      plus.className = 'tray-step-btn';
      plus.textContent = '+';
      plus.disabled = total >= 20;
      plus.setAttribute('aria-label', `Add one ${tool}`);
      plus.addEventListener('click', (e) => {
        e.stopPropagation();
        host.applyPuzzle(adjustToolCount(host.getPuzzle(), tool, 1), false);
        syncDirty();
      });

      stepper.append(minus, val, plus);
      slot.append(button, stepper);
      return slot;
    },
    syncFromHost(savedPuzzle?: Puzzle): void {
      if (savedPuzzle) savedSnapshot = clonePuzzle(savedPuzzle);
      select.value = String(host.getPuzzle().id);
      syncDirty();
    },
  };
}
