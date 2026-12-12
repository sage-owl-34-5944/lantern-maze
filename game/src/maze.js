// Lantern Maze — maze generation and path finding.
//
// A level is a grid of cells. Each cell stores its walls as a bitmask
// (N=1, E=2, S=4, W=8). Mazes are carved with an iterative recursive
// backtracker, then the interesting spots are chosen by walking the maze:
// the exit is the cell farthest from the start, the key hides at a dead
// end far from the exit, coins and traps are scattered on ordinary floor.

import { makeRng } from './rand.js';

export const N = 1;
export const E = 2;
export const S = 4;
export const W = 8;

const DIRS = [
  { dx: 0, dy: -1, bit: N, back: S },
  { dx: 1, dy: 0, bit: E, back: W },
  { dx: 0, dy: 1, bit: S, back: N },
  { dx: -1, dy: 0, bit: W, back: E },
];

/** One level's fixed shape: size, seed, coins and traps. */
export const LEVEL_DEFS = [
  { cols: 15, rows: 11, seed: 101, coins: 6, traps: 3, name: 'Ember Court', par: 240 },
  { cols: 19, rows: 13, seed: 202, coins: 10, traps: 4, name: 'Lantern Halls', par: 300 },
  { cols: 23, rows: 15, seed: 303, coins: 14, traps: 5, name: 'The Deep Warrens', par: 360 },
];

/** Carve a perfect maze with a seeded backtracker. */
function carve(cols, rows, rng) {
  const walls = new Uint8Array(cols * rows).fill(N | E | S | W);
  const seen = new Uint8Array(cols * rows);
  const stack = [{ x: 0, y: 0 }];
  seen[0] = 1;
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const options = [];
    for (const d of DIRS) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (seen[ny * cols + nx]) continue;
      options.push(d);
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const pick = rng.pick(options);
    const nx = cur.x + pick.dx;
    const ny = cur.y + pick.dy;
    walls[cur.y * cols + cur.x] &= ~pick.bit;
    walls[ny * cols + nx] &= ~pick.back;
    seen[ny * cols + nx] = 1;
    stack.push({ x: nx, y: ny });
  }
  return walls;
}

/** Breadth-first distances from one cell, over open passages only. */
export function bfsDistances(level, from) {
  const { cols, rows, walls } = level;
  const dist = new Int32Array(cols * rows).fill(-1);
  const queue = [{ x: from.x, y: from.y }];
  dist[from.y * cols + from.x] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const here = walls[cur.y * cols + cur.x];
    for (const d of DIRS) {
      if (here & d.bit) continue;
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (dist[ny * cols + nx] !== -1) continue;
      dist[ny * cols + nx] = dist[cur.y * cols + cur.x] + 1;
      queue.push({ x: nx, y: ny });
    }
  }
  return dist;
}

/** The shortest open path between two cells, as a list of steps. */
export function bfsPath(level, from, to) {
  const { cols, rows, walls } = level;
  const prev = new Int32Array(cols * rows).fill(-1);
  const queue = [{ x: from.x, y: from.y }];
  prev[from.y * cols + from.x] = from.y * cols + from.x;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    if (cur.x === to.x && cur.y === to.y) break;
    const here = walls[cur.y * cols + cur.x];
    for (const d of DIRS) {
      if (here & d.bit) continue;
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (prev[ny * cols + nx] !== -1) continue;
      prev[ny * cols + nx] = cur.y * cols + cur.x;
      queue.push({ x: nx, y: ny });
    }
  }
  const target = to.y * cols + to.x;
  if (prev[target] === -1) return [];
  const path = [];
  let at = target;
  while (at !== from.y * cols + from.x) {
    path.push({ x: at % cols, y: Math.floor(at / cols) });
    at = prev[at];
  }
  path.reverse();
  return path;
}

/** Count the open neighbours of a cell (a dead end has exactly one). */
function openCount(level, x, y) {
  const here = level.walls[y * level.cols + x];
  let count = 0;
  for (const d of DIRS) if (!(here & d.bit)) count++;
  return count;
}

/** Build one whole level: maze, exit, key, coins and traps. */
export function buildLevel(index) {
  const def = LEVEL_DEFS[index];
  const rng = makeRng(def.seed);
  const level = {
    index,
    name: def.name,
    cols: def.cols,
    rows: def.rows,
    par: def.par,
    seed: def.seed,
    walls: carve(def.cols, def.rows, rng),
    start: { x: 0, y: 0 },
    exit: { x: 0, y: 0 },
    key: { x: 0, y: 0 },
    coins: [],
    traps: [],
  };

  // The exit is the cell farthest from the start, so reaching it is a trek.
  const fromStart = bfsDistances(level, level.start);
  let best = 0;
  for (let i = 1; i < fromStart.length; i++) {
    if (fromStart[i] > fromStart[best]) best = i;
  }
  level.exit = { x: best % def.cols, y: Math.floor(best / def.cols) };

  // The key hides at a dead end far from the exit, never beside the start.
  const fromExit = bfsDistances(level, level.exit);
  const deadEnds = [];
  for (let y = 0; y < def.rows; y++) {
    for (let x = 0; x < def.cols; x++) {
      if (x === 0 && y === 0) continue;
      if (openCount(level, x, y) !== 1) continue;
      if (fromExit[y * def.cols + x] < 6) continue;
      deadEnds.push({ x, y, d: fromExit[y * def.cols + x] });
    }
  }
  deadEnds.sort((a, b) => b.d - a.d);
  const keySpot = deadEnds.length > 0 ? deadEnds[rng.int(Math.min(3, deadEnds.length))] : { x: def.cols - 1, y: def.rows - 1 };
  level.key = { x: keySpot.x, y: keySpot.y };

  // Coins and traps go on plain floor, away from the start, exit and key.
  const taken = new Set();
  const mark = (x, y) => taken.add(`${x},${y}`);
  mark(0, 0);
  mark(level.exit.x, level.exit.y);
  mark(level.key.x, level.key.y);
  const freeCells = [];
  for (let y = 0; y < def.rows; y++) {
    for (let x = 0; x < def.cols; x++) {
      if (!taken.has(`${x},${y}`)) freeCells.push({ x, y });
    }
  }
  const shuffled = rng.shuffle(freeCells);
  for (let i = 0; i < def.coins && i < shuffled.length; i++) {
    level.coins.push({ x: shuffled[i].x, y: shuffled[i].y, taken: false });
  }
  for (let i = 0; i < def.traps; i++) {
    const spot = shuffled[def.coins + i];
    if (!spot) break;
    level.traps.push({ x: spot.x, y: spot.y });
  }
  return level;
}

/** True when stepping from (x, y) toward (dx, dy) crosses no wall. */
export function canStep(level, x, y, dx, dy) {
  for (const d of DIRS) {
    if (d.dx === dx && d.dy === dy) {
      return (level.walls[y * level.cols + x] & d.bit) === 0;
    }
  }
  return false;
}
