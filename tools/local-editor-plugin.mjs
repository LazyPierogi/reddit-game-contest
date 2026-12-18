// Vite dev-server plugin for the local puzzle editor (`npm run local` only).
// Never imported by vite.config.ts, so neither the editor nor the solver is
// ever bundled into the Devvit Web production build.

import fs from 'node:fs/promises';
import path from 'node:path';
import { replacePuzzleInSource } from './puzzles-serializer.mjs';

// Mario, 2026-12-17: plans 3 to 10, layouts at least 10 with no upper limit,
// slack shown not judged. Keep in step with OPENNESS in
// src/shared/puzzles.test.ts, including the week 1 exceptions.
const OPENNESS = {
  plans: { min: 3, max: 10 },
  layouts: { min: 10 },
};
const PLANS_MIN_EXCEPTION = { 1: 2, 4: 2, 5: 2 };
const SEARCH_CAP = 5000;

const VALID_TOOLS = new Set([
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
]);

function readJsonBody(req, maxBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

function validatePuzzlePayload(puzzle) {
  if (!puzzle || typeof puzzle !== 'object') {
    return 'Missing puzzle payload';
  }
  if (!Number.isInteger(puzzle.id) || puzzle.id < 1) {
    return 'Invalid puzzle id';
  }
  if (puzzle.size !== 5 && puzzle.size !== 6) {
    return 'Puzzle size must be 5 or 6';
  }
  if (!Array.isArray(puzzle.anchors) || !Array.isArray(puzzle.start)) {
    return 'Puzzle anchors and start must be arrays';
  }
  if (!puzzle.set || typeof puzzle.set !== 'object') {
    return 'Puzzle set must be an object';
  }
  for (const [k, v] of Object.entries(puzzle.set)) {
    if (!VALID_TOOLS.has(k)) return `Unknown tool in set: ${k}`;
    if (!Number.isInteger(v) || v < 0 || v > 36) {
      return `Invalid count for tool ${k}: ${v}`;
    }
  }
  if (!puzzle.main || !Array.isArray(puzzle.stars) || puzzle.stars.length !== 3) {
    return 'Puzzle must have main goal and 3 star goals';
  }
  return null;
}

export function localEditorPlugin() {
  const repoRoot = process.cwd();
  const enginePath = path.resolve(repoRoot, 'src/shared/engine.ts');
  const solverPath = path.resolve(repoRoot, 'src/shared/solver.ts');
  const puzzlesPath = path.resolve(repoRoot, 'src/shared/puzzles.ts');

  return {
    name: 'clayhaven-local-editor',
    apply: 'serve',
    config() {
      return {
        define: {
          'import.meta.env.VITE_LOCAL_EDITOR': JSON.stringify('1'),
        },
      };
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url?.split('?')[0] ?? '';

        if (req.method === 'GET' && url === '/') {
          res.statusCode = 302;
          res.setHeader('Location', '/game.html');
          res.end();
          return;
        }

        if (req.method === 'POST' && url === '/__editor/check') {
          try {
            const body = await readJsonBody(req);
            const puzzle = body?.puzzle;
            const err = validatePuzzlePayload(puzzle);
            if (err) {
              sendJson(res, 400, { ok: false, error: err });
              return;
            }

            const [engine, solver] = await Promise.all([
              server.ssrLoadModule(enginePath),
              server.ssrLoadModule(solverPath),
            ]);

            const t0 = performance.now();
            const board = engine.startBoard(puzzle);
            const startEval = engine.evaluate(puzzle, board);
            const startMainMet = Boolean(startEval.main);

            const cap = SEARCH_CAP;

            const open = solver.openness(puzzle, cap);
            const solvable = open.layouts > 0;
            const slackTools = solvable ? solver.slack(puzzle) : [];
            const sample = solvable ? solver.solve(puzzle) : null;
            const durationMs = Math.round(performance.now() - t0);

            const plansMin = PLANS_MIN_EXCEPTION[puzzle.id] ?? OPENNESS.plans.min;
            const plansOk =
              open.plans >= plansMin && open.plans <= OPENNESS.plans.max;
            const layoutsOk = open.layouts >= OPENNESS.layouts.min;
            const exactOk = solvable;
            const startOk = !startMainMet;
            const allOk = solvable && startOk && exactOk && plansOk && layoutsOk;

            sendJson(res, 200, {
              ok: true,
              startMainMet,
              solvable,
              plans: open.plans,
              layouts: open.layouts,
              capped: open.capped,
              cap,
              slack: slackTools,
              rules: {
                plansMin,
                plansMax: OPENNESS.plans.max,
                layoutsMin: OPENNESS.layouts.min,
                plansOk,
                layoutsOk,
                exactOk,
                startOk,
                allOk,
              },
              sampleSolution: sample ? sample.actions : null,
              durationMs,
            });
          } catch (error) {
            sendJson(res, 500, {
              ok: false,
              error: error instanceof Error ? error.message : String(error),
            });
          }
          return;
        }

        if (req.method === 'POST' && url === '/__editor/save') {
          try {
            const body = await readJsonBody(req);
            const puzzle = body?.puzzle;
            const err = validatePuzzlePayload(puzzle);
            if (err) {
              sendJson(res, 400, { ok: false, error: err });
              return;
            }
            // Validate board construction via engine before writing to disk.
            const engine = await server.ssrLoadModule(enginePath);
            engine.startBoard(puzzle);

            const current = await fs.readFile(puzzlesPath, 'utf8');
            const updated = replacePuzzleInSource(current, puzzle);
            await fs.writeFile(puzzlesPath, updated, 'utf8');
            sendJson(res, 200, { ok: true, id: puzzle.id });
          } catch (error) {
            sendJson(res, 500, {
              ok: false,
              error: error instanceof Error ? error.message : String(error),
            });
          }
          return;
        }

        next();
      });
    },
  };
}
