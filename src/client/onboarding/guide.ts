// The first-session tour and the per-tool lessons. It reads the game through
// a small host (never the other way round), decides what to show from facts
// about the board, and drives the lane, the spotlight and the hand.
//
//   Tour (first session, any day's puzzle):
//     1 Goal      the objective lights up (goal bar + its places on the board)
//     2 Piece     the first tool that matters pulses in the tray
//     3 Place     legal cells light up, the hand shows the gesture
//     4 Run       Bring to life lights up when the main goal is met
//     then        outcome: retry, or optional stars
//   Lessons (every tool, once, remembered across days): a gentle mask on the
//   legal cells and a short rule. Help (?) replays either on demand.

import {
  evaluate,
  type Action,
  type GameState,
  type Puzzle,
  type Refusal,
  type Result,
  type Tool,
} from '../../shared/engine.ts';
import {
  doText,
  GOAL_RULE_SHORT,
  noTargetsHelp,
  PICK_WHY,
  refusalHelp,
  TOOL_LABEL,
  TOOL_LESSON,
  TOUR,
  TOUR_STEPS,
} from './content.ts';
import type { Pt } from './geometry.ts';
import type { Hand, Gesture } from './hand.ts';
import type { Lane } from './lane.ts';
import type { LaneAction, LaneMessage } from './lane-model.ts';
import {
  archTarget,
  firstTool,
  focusCells,
  demoCell,
  INTRO,
  introStep,
  objectiveCells,
  objectiveText,
  outcomeOf,
  previewFor,
  type BlockedExit,
  type IntroFacts,
  type Outcome,
} from './plan.ts';
import type { Spotlight, SpotRequest, SpotTarget } from './spotlight.ts';
import {
  finishIntro,
  loadOnboarding,
  lessonDue,
  markTaught,
  noteLessonShown,
  saveOnboarding,
  type Onboarding,
} from './store.ts';

/** What the guide needs from the game. The game never imports the guide's internals. */
export type GuideHost = {
  puzzle(): Puzzle;
  state(): GameState;
  actions(): readonly Action[];
  tool(): Tool | null;
  busy(): boolean;
  lifeReady(): boolean;
  celebrationVisible(): boolean;
  lockObjective(locked: boolean): void;
  /** The tray's button for a tool (rebuilt on every render, so asked lazily). */
  trayButton(tool: Tool): HTMLElement | null;
  /** Elements the tour points at. */
  elements(): {
    life: HTMLElement;
    undo: HTMLElement;
    restart: HTMLElement;
    goalBar: HTMLElement | null;
    note: HTMLElement | null;
  };
  boardCenter(): Pt;
  /** Screen point at the middle of a cell, or null when off screen. */
  cellScreen(cell: number): Pt | null;
  refreshTray(): void;
  refreshTargets(): void;
};

type View = {
  sig: string;
  lockObjective?: boolean;
  /** A guided move uses exactly the cells shown by its placement mask. */
  placement?: { tool: Tool | null; cells: number[] };
  msg: LaneMessage | null;
  spot: SpotRequest | null;
  hand: Gesture | null;
  /** A gentle mask lets go after this long; the message stays. */
  releaseMs?: number;
  nudge?: Tool | null;
};

export class Guide {
  private onb: Onboarding = loadOnboarding();
  /** Help replays the tour even when it is done. */
  private replay = false;
  private objectiveSeen = false;
  private arch: number | null = null;
  private idleTimer = 0;
  private outcome: Outcome | BlockedExit | null = null;
  private runs = 0;
  /** A lesson shown on demand for this tool, even if it was taught. */
  private forced: Tool | null = null;
  private dismissed = new Set<Tool>();
  private lessonCounted = new Set<Tool>();
  private sig = '';
  private placement: View['placement'];
  private releaseTimer = 0;
  private refusals: { at: number }[] = [];
  private previewing = false;
  private handDebounce = 0;
  private lastNudge: Tool | null = null;
  private lastCamera = -1;
  private reminder: Gesture | null = null;

  constructor(
    private readonly host: GuideHost,
    private readonly lane: Lane,
    private readonly spot: Spotlight,
    private readonly hand: Hand
  ) {
    window.addEventListener('pointerdown', () => this.touched(), {
      capture: true,
      passive: true,
    });
    window.addEventListener('keydown', () => this.touched(), { passive: true });
  }

  // ------------------------------------------------------------- state

  get introActive(): boolean {
    return this.replay || this.onb.intro === 'new';
  }

  /** Tray button that should pulse for the tour. */
  get nudge(): Tool | null {
    return this.lastNudge;
  }

  canSelect(tool: Tool): boolean {
    return !this.placement || this.placement.tool === tool;
  }

  /** null delegates to normal game rules. An empty list blocks the wrong tool. */
  guidedTargets(tool: Tool | null): number[] | null {
    if (!this.placement) return null;
    return this.placement.tool === tool ? this.placement.cells : [];
  }

  /** Called once a day's puzzle and saved progress are in place. */
  begin(restored: { ranBefore: boolean }): void {
    this.objectiveSeen = this.host.actions().length > 0;
    if (restored.ranBefore && this.onb.intro === 'new') {
      // They ran a village before (another device, a reload): no tour needed.
      this.onb = finishIntro(this.onb, 'done');
      this.save();
    }
    this.render();
  }

  private save(): void {
    saveOnboarding(this.onb);
  }

  // ------------------------------------------------------------- events

  /** The selected tool changed (or was put down). */
  toolChanged(): void {
    if (this.host.tool() !== 'pickaxe') this.arch = null;
    this.outcome = null;
    this.objectiveSeen = true;
    if (this.forced !== this.host.tool()) this.forced = null;
    this.clearPreview();
    this.render();
  }

  /** Actions changed: a piece was placed, undone, or restarted. */
  moved(placed?: Action): void {
    this.arch = this.onb.archShown || this.onb.intro === 'skipped'
      ? null
      : archTarget(this.host.puzzle(), this.host.state(), placed);
    if (this.arch !== null) {
      this.onb = { ...this.onb, archShown: true };
      this.save();
    }
    this.clearPreview();
    this.lane.clear('error');
    this.outcome = null;
    this.objectiveSeen = true;
    const last = this.host.actions().at(-1);
    if (last) {
      const used: Tool = last.t === 'strike' ? 'pickaxe' : last.tool;
      if ((this.onb.tools[used] ?? 0) < 99) {
        this.onb = markTaught(this.onb, used);
        this.save();
      }
      this.forced = null;
      this.dismissed.add(used);
    }
    this.refusals = [];
    this.render();
  }

  runStarted(): void {
    this.arch = null;
    clearTimeout(this.idleTimer);
    this.spot.clear();
    this.outcome = null;
    this.clearPreview();
    this.render(); // busy: everything lets go
  }

  runEnded(result: Result, exit: BlockedExit | null): void {
    this.runs += 1;
    const o = outcomeOf(result);
    if (this.introActive) {
      const done = o !== 'retry' || this.runs >= INTRO.maxRetryRuns;
      if (this.replay && o === 'perfect') this.replay = false;
      if (done) this.finish('done');
      this.outcome = o === 'perfect' ? null : o;
    }
    // A blocked door is run feedback, including after the tour is over.
    if (exit) this.outcome = exit;
    this.render();
  }

  /** A move was refused: say why and what to do, and light the way if it repeats. */
  refused(tool: Tool, refusal: Refusal): void {
    const text = refusalHelp(refusal, tool);
    if (!text) return;
    const now = performance.now();
    this.refusals = this.refusals.filter(
      (r) => now - r.at < INTRO.refusalRepeat.windowMs
    );
    this.refusals.push({ at: now });
    this.lane.set({ kind: 'error', text, ttl: 3600 });
    if (this.refusals.length >= INTRO.refusalRepeat.count) {
      const focus = focusCells(this.host.puzzle(), this.host.state(), tool);
      if (focus.spot.length > 0) {
        this.spot.set({
          key: `reject:${tool}`,
          targets: [{ kind: 'cells', cells: focus.spot }],
          strength: 'gentle',
        });
        window.clearTimeout(this.releaseTimer);
        this.releaseTimer = window.setTimeout(
          () => this.releaseMask(),
          INTRO.refusalRepeat.spotMs
        );
        this.sig = ''; // the next render restores whatever the step wants
      }
    }
  }

  /** The pointer or a dragged piece is over `cell` (null = left the board). */
  preview(tool: Tool, cell: number | null): void {
    if (this.lane.teaching || cell === null || this.host.busy()) {
      this.clearPreview();
      return;
    }
    const p = previewFor(this.host.puzzle(), this.host.state(), tool, cell);
    if (!p || !p.text) {
      this.clearPreview();
      return;
    }
    this.previewing = true;
    this.lane.set({ kind: 'preview', text: p.text, ttl: 1800 });
  }

  private clearPreview(): void {
    if (!this.previewing) return;
    this.previewing = false;
    this.lane.clear('preview');
  }

  /** The "?" button: replay the lesson of the selected tool, or the tour. */
  help(): void {
    if (this.host.busy()) return;
    this.arch = null;
    this.outcome = null;
    this.clearPreview();
    const tool = this.host.tool();
    if (tool) {
      this.forced = tool;
      this.dismissed.delete(tool);
    } else {
      this.forced = null;
      if (this.onb.intro !== 'new') this.replay = true;
      this.objectiveSeen = false;
      this.dismissed.clear();
    }
    this.sig = '';
    this.render();
  }

  /** Skipping a replay only closes it. */
  skip(): void {
    const tool = this.host.tool();
    if (this.replay && tool) this.dismissed.add(tool);
    this.arch = null;
    this.outcome = null;
    this.forced = null;
    this.finish('skipped');
    this.sig = '';
    this.render();
  }

  /** Next advances the goal. Got it dismisses a lesson or outcome. */
  acknowledge(): void {
    const tool = this.host.tool();
    if (this.arch !== null) this.arch = null;
    else if (this.outcome) this.outcome = null;
    else if (!this.objectiveSeen && tool === null) this.objectiveSeen = true;
    else if (tool) {
      this.onb = markTaught(this.onb, tool);
      this.save();
      this.dismissed.add(tool);
      if (this.forced === tool) this.forced = null;
    }
    this.sig = '';
    this.render();
  }

  /** The camera or the layout moved. */
  refresh(camera?: number): void {
    if (camera !== undefined) {
      if (camera === this.lastCamera) return;
      this.lastCamera = camera;
    }
    this.spot.refresh();
    if (this.hand.active) {
      window.clearTimeout(this.handDebounce);
      this.handDebounce = window.setTimeout(() => this.hand.refresh(), 160);
    }
  }

  private finish(how: 'done' | 'skipped'): void {
    const next = finishIntro(this.onb, how);
    if (next !== this.onb) {
      this.onb = next;
      this.save();
    }
    this.replay = false;
  }

  // ------------------------------------------------------------- idle

  private touched(): void {
    if (this.hand.active) this.hand.hide();
    this.armIdle();
  }

  private armIdle(): void {
    clearTimeout(this.idleTimer);
    const gesture = this.reminder;
    if (!gesture) return;
    // Replay only the gesture. Keep the current copy, focus and mask intact.
    this.idleTimer = window.setTimeout(() => {
      if (!this.host.busy() && !this.hand.active) this.hand.show(gesture, 2);
    }, INTRO.idleMs);
  }

  // ------------------------------------------------------------- views

  private facts(): IntroFacts {
    const { host } = this;
    const result = evaluate(host.puzzle(), host.state().board);
    return {
      active: this.introActive,
      objectiveSeen: this.objectiveSeen,
      placed: host.actions().length,
      tool: host.tool(),
      busy: host.busy(),
      mainMet: result.main,
    };
  }

  private lessonWanted(tool: Tool): boolean {
    if (this.forced === tool) return true;
    if (this.dismissed.has(tool)) return false;
    if (this.onb.intro === 'skipped') return false;
    return lessonDue(this.onb, tool);
  }

  render(): void {
    const { host } = this;
    if (host.busy()) {
      this.apply(null);
      return;
    }
    const f = this.facts();
    const step = introStep(f);
    const tool = f.tool;
    let view: View | null = null;
    if (this.outcome) {
      // Keep the victory card usable. Editing cancels the pending outcome.
      if (!host.celebrationVisible()) view = this.outcomeView(this.outcome);
    } else if (this.arch !== null) view = this.archView(this.arch, tool === 'pickaxe');
    else if (tool && (step === 'place' || this.lessonWanted(tool)))
      view = this.lessonView(tool, step === 'place');
    else if (
      step === 'objective' ||
      (this.replay && !this.objectiveSeen && !tool)
    )
      view = this.objectiveView();
    else if (step === 'pick') view = this.pickView();
    // The existing ready state also excludes a village just tried unchanged.
    else if (step === 'run' && this.runs === 0 && host.lifeReady())
      view = this.runView();
    this.apply(view);
  }

  private apply(view: View | null): void {
    this.host.lockObjective(view?.lockObjective === true);
    // During the tour, the button and the spotlight speak together.
    this.host
      .elements()
      .life.classList.toggle(
        'ready',
        this.introActive ? view?.sig === 'run' : this.host.lifeReady()
      );
    const nudge = view?.nudge ?? null;
    const previous = this.placement;
    this.placement = view?.placement;
    if (previous || this.placement) this.host.refreshTargets();
    if (nudge !== this.lastNudge || previous?.tool !== this.placement?.tool) {
      this.lastNudge = nudge;
      this.host.refreshTray();
    }
    if (!view) {
      this.sig = '';
      this.reminder = null;
      clearTimeout(this.idleTimer);
      this.lane.clear('guide');
      this.spot.set(null);
      this.hand.hide();
      window.clearTimeout(this.releaseTimer);
      return;
    }
    if (view.sig === this.sig) {
      this.refresh();
      return;
    }
    this.sig = view.sig;
    this.reminder = view.hand;
    this.armIdle();
    if (view.msg) this.lane.set({ ...view.msg, exclusive: !this.outcome || !!view.placement });
    else this.lane.clear('guide');
    this.spot.set(view.spot);
    window.clearTimeout(this.releaseTimer);
    if (view.releaseMs && view.spot) {
      this.releaseTimer = window.setTimeout(
        () => this.releaseMask(),
        view.releaseMs
      );
    }
    if (view.hand) this.hand.show(view.hand);
    else this.hand.hide();
  }

  /** A gentle mask lets go; the message and the glowing cells stay. */
  private releaseMask(): void {
    this.spot.set(null);
  }

  private skipAction = (): LaneAction => ({
    label: TOUR.skip,
    run: () => this.skip(),
  });
  private acknowledgeAction = (label: string): LaneAction => ({
    label,
    primary: true,
    run: () => this.acknowledge(),
  });

  private objectiveView(): View {
    const { host } = this;
    const p = host.puzzle();
    const els = host.elements();
    const cells = objectiveCells(p, host.state().board);
    const targets: SpotRequest['targets'] = [
      { kind: 'el', el: () => els.goalBar },
      { kind: 'el', el: () => els.note, pad: 2 },
      { kind: 'cells', cells, height: 0.9, pad: 0.1 },
    ];
    return {
      sig: `objective:${p.id}`,
      lockObjective: true,
      msg: {
        kind: 'guide',
        title: TOUR.goalTitle,
        text: objectiveText(p),
        detail: GOAL_RULE_SHORT[p.main.type],
        step: { n: 1, of: TOUR_STEPS },
        actions: [this.acknowledgeAction(TOUR.next), this.skipAction()],
      },
      spot: { key: `objective:${p.id}`, targets, strength: 'strong' },
      hand: null,
    };
  }

  private pickView(): View {
    const { host } = this;
    const p = host.puzzle();
    const tool = firstTool(p, host.state().board);
    const why = PICK_WHY[tool] ?? '';
    return {
      sig: `pick:${tool}`,
      nudge: tool,
      placement: { tool, cells: focusCells(p, host.state(), tool).spot },
      msg: {
        kind: 'guide',
        title: `Start with ${TOOL_LABEL[tool]}`,
        text: `Tap ${TOOL_LABEL[tool]} below. ${why}`.trim(),
        step: { n: 2, of: TOUR_STEPS },
        actions: [this.skipAction()],
      },
      spot: {
        key: `pick:${tool}`,
        targets: [{ kind: 'el', el: () => host.trayButton(tool), pad: 5 }],
        strength: 'strong',
      },
      hand: {
        kind: 'tap',
        to: () => center(host.trayButton(tool)),
      },
    };
  }

  private lessonView(tool: Tool, inTour: boolean): View {
    const { host } = this;
    const p = host.puzzle();
    const state = host.state();
    const focus = focusCells(p, state, tool);
    const lesson = TOOL_LESSON[tool];
    const empty = focus.all.length === 0 || focus.needs === 'river';
    const sig = `lesson:${tool}:${focus.all.length === 0 ? 'none' : (focus.needs ?? 'ok')}`;
    if (!this.lessonCounted.has(tool) && !this.replay && this.forced !== tool) {
      this.lessonCounted.add(tool);
      this.onb = noteLessonShown(this.onb, tool);
      this.save();
    }
    const demo = empty ? null : demoCell(p, state, tool);
    const msg: LaneMessage = {
      kind: 'guide',
      title: TOOL_LABEL[tool],
      text: empty ? noTargetsHelp(tool) : doText(tool),
      detail: empty ? lesson.rule : `${lesson.rule} ${lesson.limit}`,
      ...(inTour ? { step: { n: 3, of: TOUR_STEPS } } : {}),
      actions: inTour ? [this.skipAction()] : [this.acknowledgeAction(TOUR.got)],
    };
    return {
      sig,
      ...(focus.spot.length ? { placement: { tool, cells: focus.spot } } : {}),
      msg,
      spot:
        empty || focus.spot.length === 0
          ? null
          : {
              key: `lesson:${tool}`,
              targets: [
                {
                  kind: 'cells',
                  cells: focus.spot,
                  height: tool === 'pickaxe' ? 0.55 : 0.15,
                },
              ],
              strength: inTour ? 'strong' : 'gentle',
            },
      hand:
        demo === null
          ? null
          : {
              kind: 'drag',
              tool,
              from: () => center(host.trayButton(tool)),
              to: () => host.cellScreen(demo),
            },
    };
  }

  private archView(cell: number, selected: boolean): View {
    const button = () => this.host.trayButton('pickaxe');
    const key = `arch:${cell}:${selected ? 'carve' : 'pick'}`;
    const cells = [cell];
    const targets: SpotTarget[] = [
      { kind: 'cells', cells, height: 0.65, pad: 0 },
    ];
    if (!selected) targets.push({ kind: 'el', el: button, pad: 5 });
    return {
      sig: key,
      nudge: selected ? null : 'pickaxe',
      placement: { tool: 'pickaxe', cells },
      msg: {
        kind: 'guide',
        title: TOUR.archTitle,
        text: selected ? TOUR.archCarve : TOUR.archPick,
        actions: [this.introActive ? this.skipAction() : this.acknowledgeAction(TOUR.got)],
      },
      spot: { key, targets, strength: 'strong' },
      hand: selected
        ? { kind: 'tap', to: () => this.host.cellScreen(cell) }
        : { kind: 'tap', to: () => center(button()) },
    };
  }

  private runView(): View {
    const { host } = this;
    const life = host.elements().life;
    return {
      sig: 'run',
      msg: {
        kind: 'guide',
        title: TOUR.runTitle,
        text: TOUR.runText,
        step: { n: 4, of: TOUR_STEPS },
        actions: [this.skipAction()],
      },
      spot: {
        key: 'run',
        targets: [{ kind: 'el', el: () => life, pad: 6 }],
        strength: 'strong',
      },
      releaseMs: INTRO.gentleMaskMs,
      hand: {
        kind: 'tap',
        from: () => host.boardCenter(),
        to: () => center(life),
      },
    };
  }

  private outcomeView(o: Outcome | BlockedExit): View | null {
    if (typeof o === 'object') {
      const key = `exit:${o.cells.join('-')}`;
      const board = this.host.state().board;
      const targets: SpotTarget[] = o.cells.map((cell) => ({
        kind: 'cells',
        cells: [cell],
        height: board.cells[cell]?.struct ? 0.7 : 0.06,
        pad: 0,
      }));
      return {
        sig: key,
        placement: { tool: null, cells: o.cells },
        msg: {
          kind: 'guide',
          title: TOUR.exitTitle(o.who),
          text: TOUR.exitText,
          detail: TOUR.exitDetail,
          actions: [this.acknowledgeAction(TOUR.got)],
        },
        spot: {
          key,
          targets,
          strength: 'strong',
        },
        hand: { kind: 'tap', to: () => this.host.cellScreen(o.cells[0]!) },
      };
    }
    const els = this.host.elements();
    if (o === 'retry') {
      return {
        sig: 'outcome:retry',
        msg: {
          kind: 'guide',
          title: TOUR.retryTitle,
          text: TOUR.retryText,
          actions: [this.acknowledgeAction(TOUR.got)],
        },
        spot: {
          key: 'outcome:retry',
          targets: [
            { kind: 'el', el: () => els.undo, pad: 4 },
            { kind: 'el', el: () => els.restart, pad: 4 },
          ],
          strength: 'gentle',
        },
        releaseMs: INTRO.gentleMaskMs * 1.6,
        hand: null,
      };
    }
    if (o === 'stars-left') {
      return {
        sig: 'outcome:stars',
        msg: {
          kind: 'guide',
          title: TOUR.starsTitle,
          text: TOUR.starsText,
          actions: [this.acknowledgeAction(TOUR.got)],
        },
        spot: {
          key: 'outcome:stars',
          targets: [{ kind: 'el', el: () => els.goalBar, pad: 4 }],
          strength: 'gentle',
        },
        releaseMs: INTRO.gentleMaskMs * 1.6,
        hand: null,
      };
    }
    return null;
  }
}

function center(el: Element | null): Pt | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
