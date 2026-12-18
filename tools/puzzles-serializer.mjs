// Updates a single puzzle entry inside src/shared/puzzles.ts while preserving
// comments, formatting conventions, and all other puzzles.

const TOOL_ORDER = [
  'water',
  'bridge',
  'wall',
  'block',
  'house',
  'tree',
  'mill',
  'landing',
  'fence',
  'lantern',
  'pickaxe',
];

const START_HELPER = {
  wall: 'walls',
  tree: 'trees',
  bush: 'bushes',
  boulder: 'boulders',
};

const GROUND_HELPER = {
  reeds: 'reeds',
  rock: 'rocks',
};

function sq(value) {
  return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

function cellSortKey(cell) {
  const row = cell.charCodeAt(0);
  const col = Number(cell.slice(1));
  return row * 100 + col;
}

function sortCells(cells) {
  return [...cells].sort((a, b) => cellSortKey(a) - cellSortKey(b));
}

function formatGoal(goal, indent) {
  const parts = [`type: ${sq(goal.type)}`];
  if (goal.type === 'walk') {
    parts.push(`from: ${sq(goal.from)}`, `to: ${sq(goal.to)}`);
    if (goal.lit) parts.push('lit: true');
  } else if (goal.type === 'sheep') {
    parts.push(`from: ${sq(goal.from)}`, `to: ${sq(goal.to)}`);
  } else if (goal.type === 'houses') {
    parts.push(`home: ${sq(goal.home)}`, `n: ${goal.n}`);
  } else if (goal.type === 'forest' || goal.type === 'riverside') {
    parts.push(`n: ${goal.n}`);
  }
  parts.push(`text: ${sq(goal.text)}`);
  const oneLine = `{ ${parts.join(', ')} }`;
  if (indent.length + oneLine.length <= 78) return oneLine;
  const inner = indent + '  ';
  return `{\n${parts.map((p) => `${inner}${p},`).join('\n')}\n${indent}}`;
}

function formatStart(start, indent) {
  if (!start || start.length === 0) return '[]';
  const groups = [];
  const byKind = new Map();
  for (const item of start) {
    if (!byKind.has(item.kind)) byKind.set(item.kind, []);
    byKind.get(item.kind).push(item.cell);
  }
  // Kinds without a helper (millgate, landing, anything new) keep their own
  // line. A kind that is not listed here is still written, never dropped.
  const known = ['wall', 'block', 'millgate', 'landing', 'tree', 'bush', 'boulder'];
  const order = [...known, ...[...byKind.keys()].filter((k) => !known.includes(k))];
  for (const kind of order) {
    const cells = byKind.get(kind);
    if (!cells || cells.length === 0) continue;
    const sorted = sortCells(cells);
    const helper = START_HELPER[kind];
    if (helper) {
      groups.push({ kind, helper, cells: sorted });
    } else {
      for (const cell of sorted) groups.push({ kind, cell });
    }
  }
  if (groups.length === 1 && groups[0].helper) {
    return `${groups[0].helper}(${groups[0].cells.map(sq).join(', ')})`;
  }
  const inner = indent + '  ';
  const lines = groups.map((g) =>
    g.helper
      ? `${inner}...${g.helper}(${g.cells.map(sq).join(', ')}),`
      : `${inner}{ kind: ${sq(g.kind)}, cell: ${sq(g.cell)} },`
  );
  return `[\n${lines.join('\n')}\n${indent}]`;
}

function formatGround(ground) {
  if (!ground || ground.length === 0) return null;
  const byKind = new Map();
  for (const item of ground) {
    if (!byKind.has(item.kind)) byKind.set(item.kind, []);
    byKind.get(item.kind).push(item.cell);
  }
  const parts = [];
  for (const kind of ['reeds', 'rock']) {
    const cells = byKind.get(kind);
    if (!cells || cells.length === 0) continue;
    const sorted = sortCells(cells);
    parts.push(`${GROUND_HELPER[kind]}(${sorted.map(sq).join(', ')})`);
  }
  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0];
  return `[${parts.map((p) => `...${p}`).join(', ')}]`;
}

function formatSet(set) {
  const entries = [];
  const tools = [
    ...TOOL_ORDER,
    ...Object.keys(set ?? {}).filter((t) => !TOOL_ORDER.includes(t)),
  ];
  for (const tool of tools) {
    const n = set?.[tool];
    if (typeof n === 'number' && n > 0) entries.push(`${tool}: ${n}`);
  }
  return `{ ${entries.join(', ')} }`;
}

function formatAnchor(a) {
  const parts = [`kind: ${sq(a.kind)}`, `cell: ${sq(a.cell)}`];
  if (a.who) parts.push(`who: ${sq(a.who)}`);
  return `{ ${parts.join(', ')} }`;
}

/**
 * Formats a Puzzle object literal with 2-space base indent (matching PUZZLES[]).
 * Leading comment lines inside the original object literal are preserved.
 */
export function formatPuzzleObject(puzzle, leadingComments = '') {
  const lines = ['  {'];
  if (leadingComments) {
    for (const line of leadingComments.split('\n')) {
      if (line.trim()) lines.push(line);
    }
  }
  lines.push(`    id: ${puzzle.id},`);
  lines.push(`    title: ${sq(puzzle.title)},`);
  lines.push(`    difficulty: ${sq(puzzle.difficulty)},`);
  lines.push(`    scene: ${sq(puzzle.scene)},`);
  lines.push(`    size: ${puzzle.size},`);
  lines.push('    anchors: [');
  for (const a of puzzle.anchors) {
    lines.push(`      ${formatAnchor(a)},`);
  }
  lines.push('    ],');
  lines.push(`    start: ${formatStart(puzzle.start, '    ')},`);
  const ground = formatGround(puzzle.ground);
  if (ground) lines.push(`    ground: ${ground},`);
  lines.push(`    set: ${formatSet(puzzle.set)},`);
  lines.push(`    main: ${formatGoal(puzzle.main, '    ')},`);
  lines.push('    stars: [');
  for (const s of puzzle.stars) {
    lines.push(`      ${formatGoal(s, '      ')},`);
  }
  lines.push('    ],');
  if (puzzle.hint) {
    lines.push(
      `    hint: { tool: ${sq(puzzle.hint.tool)}, text: ${sq(puzzle.hint.text)} },`
    );
  }
  lines.push('  }');
  return lines.join('\n');
}

/**
 * Scans `source` for top-level `{ ... }` objects inside `PUZZLES = [...]`.
 * Returns an array of `{ start, end, text }` spans.
 */
function findPuzzleSpans(source) {
  const marker = /export\s+const\s+PUZZLES\b[^=]*=\s*\[/m.exec(source);
  if (!marker) throw new Error('Could not find PUZZLES array in puzzles.ts');
  let i = marker.index + marker[0].length;
  const n = source.length;
  let arrayDepth = 1;
  let braceDepth = 0;
  let objStart = -1;
  const spans = [];

  while (i < n && arrayDepth > 0) {
    const ch = source[i];
    const next = source[i + 1];
    // Line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && source[i] !== '\n') i++;
      continue;
    }
    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    // Strings
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i++;
      while (i < n && source[i] !== quote) {
        if (source[i] === '\\') i++;
        i++;
      }
      i++;
      continue;
    }
    if (ch === '[') {
      arrayDepth++;
    } else if (ch === ']') {
      arrayDepth--;
    } else if (ch === '{') {
      if (arrayDepth === 1 && braceDepth === 0) objStart = i;
      braceDepth++;
    } else if (ch === '}') {
      braceDepth--;
      if (arrayDepth === 1 && braceDepth === 0 && objStart >= 0) {
        spans.push({
          start: objStart,
          end: i + 1,
          text: source.slice(objStart, i + 1),
        });
        objStart = -1;
      }
    }
    i++;
  }
  return spans;
}

function extractLeadingComments(objectText) {
  const lines = objectText.split('\n').slice(1);
  const kept = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('//')) {
      kept.push(line);
    } else {
      break;
    }
  }
  return kept.join('\n').trimEnd();
}

/**
 * Replaces the puzzle entry with `puzzle.id` inside the `src/shared/puzzles.ts`
 * source text and returns the updated source text.
 */
export function replacePuzzleInSource(source, puzzle) {
  const spans = findPuzzleSpans(source);
  const idPattern = new RegExp(`^\\s*id:\\s*${puzzle.id}\\s*,`, 'm');
  const match = spans.find((s) => idPattern.test(s.text));
  if (!match) {
    throw new Error(`Puzzle id ${puzzle.id} not found in puzzles.ts`);
  }
  // Include leading spaces on the line where `{` begins so indentation matches.
  let lineStart = match.start;
  while (lineStart > 0 && source[lineStart - 1] === ' ') lineStart--;
  const leadingComments = extractLeadingComments(match.text);
  const formatted = formatPuzzleObject(puzzle, leadingComments);
  return source.slice(0, lineStart) + formatted + source.slice(match.end);
}
