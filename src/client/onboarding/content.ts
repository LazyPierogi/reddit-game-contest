// Words of the onboarding: tool lessons, goal rules and actionable rejections.
// One owner for every sentence the lane says, so the voice stays one voice.

import type { Goal, Refusal, Tool } from '../../shared/engine.ts';

export const TOOL_LABEL: Record<Tool, string> = {
  water: 'Water',
  bridge: 'Bridge',
  wall: 'Wall',
  house: 'House',
  tree: 'Tree',
  mill: 'Mill',
  landing: 'Landing',
  fence: 'Fence',
  lantern: 'Lantern',
  pickaxe: 'Pickaxe',
};

/** What a tool does (`rule`) and where it stops (`limit`). */
export const TOOL_LESSON: Record<Tool, { rule: string; limit: string }> = {
  water: {
    rule: 'Join water tiles to the spring.',
    limit: 'Rock stays dry. Carve walls to let water through.',
  },
  bridge: {
    rule: 'People cross between two banks.',
    limit: 'Use straight water, away from bends and the jetty.',
  },
  house: {
    rule: 'Houses go on meadow. They count side by side, or on the riverbank.',
    limit: 'Not on water, and not in the reeds.',
  },
  tree: {
    rule: 'Trees go on meadow. They count when their sides touch.',
    limit: 'Not on water, and not in the reeds.',
  },
  mill: {
    rule: 'A mill turns when it touches flowing water or the spring. Right beside a mill gate, it lifts the gate.',
    limit: 'Build on dry ground outside the reeds.',
  },
  pickaxe: {
    rule: 'Carve a gate for walkers or an arch over water.',
    limit: 'Only walls. A mill gate opens by its mill.',
  },
  landing: {
    rule: "Mario's boat stops at landings on its way. People ride it downstream or across.",
    limit: 'Build on dry ground beside the river.',
  },
  fence: {
    rule: 'Sheep stop at a fence. People open the wicket and pass.',
    limit: 'Not on water, and not in the reeds.',
  },
  lantern: {
    rule: 'A lantern lights its spot and the four around it. Windows light the street too.',
    limit: 'Not on water, and not in the reeds.',
  },
  wall: {
    rule: 'A wall stops walkers.',
    limit: 'Carve it with the pickaxe to open a way.',
  },
};

/** The tray tooltip: what the piece does and where it stops, before it is picked. */
export function toolTipText(tool: Tool): string {
  const { rule, limit } = TOOL_LESSON[tool];
  return `${rule} ${limit}`;
}

/** What a fixed piece does, said when the player taps it. Only pieces with a rule. */
export const PIECE_RULE: Partial<Record<string, string>> = {
  millgate: 'The mill gate opens when a mill right beside it turns.',
  fold: 'The sheep live here. On Bring to life they head out.',
  garden: 'Keep the sheep out of the garden.',
};

/** How long a notice stays: long enough to read it calmly. */
export function readMs(text: string): number {
  const words = text.split(/\s+/).length;
  return Math.max(2600, 1200 + words * 300);
}

/** The rule behind each goal; shown with the goal and when a goal chip is tapped. */
export const GOAL_RULE: Record<Goal['type'], string> = {
  boat: 'The river must run from the spring to the jetty.',
  mill: 'A mill turns when it touches flowing water or the spring.',
  walk: "People walk on meadow, across bridges, through carved gates and open mill gates, and ride Mario's boat between landings, downstream only. Water, stone and buildings stop them. At night they keep to lit ground.",
  sheep: 'Sheep walk like people, but a fence stops them and they never take a boat.',
  houses: "Houses count when their sides touch. Mario's and Barb's homes count too.",
  forest: 'Trees count when their sides touch.',
  riverside:
    "A house is on the riverbank when it touches flowing water. Mario's and Barb's homes count too.",
};

/** Short form of GOAL_RULE for the tour card, where room is tight. */
export const GOAL_RULE_SHORT: Record<Goal['type'], string> = {
  boat: 'Water must run from the spring to the jetty.',
  mill: 'A mill turns beside flowing water or the spring.',
  walk: 'Walls and water stop people. Gates and bridges let them through.',
  sheep: 'Fences, water and buildings stop sheep.',
  houses: 'Houses count when their sides touch.',
  forest: 'Trees count when their sides touch.',
  riverside: 'A house on the riverbank touches flowing water.',
};

/** Why a move was refused, and what to do about it. */
export function refusalHelp(refusal: Refusal, tool: Tool): string {
  const label = TOOL_LABEL[tool].toLowerCase();
  switch (refusal) {
    case 'out-of-board':
      return '';
    case 'none-left':
      return `No ${label} left. Tap one you placed to take it back, or press Undo.`;
    case 'occupied':
      return tool === 'water'
        ? 'Something stands there. Water goes on free meadow.'
        : 'That spot is taken. Try a glowing cell.';
    case 'anchor':
      return 'That piece belongs to the scene and stays. Tap it to see its name.';
    case 'needs-meadow':
      return `A ${label} needs dry meadow. Try a glowing cell.`;
    case 'needs-water':
      return 'A bridge goes over water. Lay water first, then bridge it.';
    case 'needs-banks':
      return 'A bridge needs land on both sides of a straight stretch of river. Try a glowing cell.';
    case 'jetty-bank':
      return 'Nobody walks on the jetty, so a bridge cannot end there. Pick a stretch with meadow on both sides.';
    case 'dry-ground':
      return 'Bare rock soaks it up: no river here. Try the green meadow.';
    case 'no-building':
      return tool === 'bridge'
        ? 'The reeds stay wild: no bridge here.'
        : 'The reeds stay wild. Build on plain meadow.';
    case 'not-masonry':
      return 'The pickaxe only carves stone walls. The ones you can carve glow.';
    case 'already-carved':
      return 'Already carved. Try another stone, or press Undo.';
  }
}

/** A selected tool with nowhere to go: say why, and what comes first. */
export function noTargetsHelp(tool: Tool): string {
  switch (tool) {
    case 'bridge':
      return 'Nothing to bridge yet. Lay a river first, with meadow on both sides.';
    case 'pickaxe':
      return 'Nothing to carve right now. The pickaxe works on walls.';
    case 'mill':
      return 'Start the river first so the mill can turn beside it.';
    case 'landing':
      return 'Start the river first. A landing stands beside it.';
    default:
      return `Nowhere to put ${TOOL_LABEL[tool].toLowerCase()} right now. Press Undo to free a spot.`;
  }
}

/** The line that says what to do with a tool: the gesture, not the rule. */
export function doText(tool: Tool): string {
  switch (tool) {
    case 'pickaxe':
      return 'Tap a glowing wall to open a passage.';
    case 'bridge':
      return 'Tap glowing water to connect the banks.';
    case 'water':
      return 'Tap a glowing tile beside the spring or river.';
    case 'house':
      return 'Build on glowing dry land beside other houses or water.';
    case 'tree':
      return 'Plant on glowing dry land. Group trees side by side.';
    case 'mill':
      return 'Tap glowing land beside flowing water.';
    case 'landing':
      return 'Tap glowing land beside the river.';
    case 'fence':
      return 'Tap glowing land where the sheep must stop.';
    case 'lantern':
      return 'Tap glowing land on the way home.';
    default:
      return `Drag ${TOOL_LABEL[tool]} onto a glowing cell, or tap one.`;
  }
}

/** Why a tool comes first, for the "pick this one" step. */
export const PICK_WHY: Partial<Record<Tool, string>> = {
  water: 'Rivers start at the spring.',
  pickaxe: 'Stone stops walkers. Carve a gate.',
  house: 'Houses count when they touch.',
  tree: 'Trees count when they touch.',
  mill: 'A mill turns beside flowing water or the spring.',
  bridge: 'A bridge carries people over the river.',
  landing: "Mario's boat stops at landings on its way.",
  fence: 'A fence stops the sheep.',
  lantern: 'Nobody walks in the dark.',
};

/** The tour in four beats; the dots on the card count them. */
export const TOUR_STEPS = 4;

export const TOUR = {
  goalTitle: "Today's goal",
  next: 'Next',
  got: 'Got it',
  skip: 'Skip tutorial',
  archTitle: 'Stone blocks the water',
  archPick: 'Your water is under the stone. Choose the Pickaxe to open an arch.',
  archCarve: 'Tap the highlighted stone to let water flow through.',
  runTitle: 'Check your village',
  runText: 'Bring it to life to see if your goals are met. As often as you like.',
  exitTitle: (who: string) => `${who} can’t leave home`,
  exitText: 'Tap a highlighted piece to remove it and clear an exit.',
  exitDetail: 'With no tool selected, tap any piece you placed to remove it.',
  retryTitle: 'Not yet',
  retryText:
    'Keep building or undo a move. Try again for free.',
  starsTitle: 'Goal complete!',
  starsText:
    'Check the bonus goals to earn stars. You can play again for free.',
} as const;
