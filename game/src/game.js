// Lantern Maze — game state, movement, scoring and shot setups.
//
// The game owns one run: three levels, a lantern-carrying player who
// walks cell to cell, fog of war that lifts around the player, a brass
// key that unlocks the exit portal, coins, traps, and a clock. It also
// owns the deterministic setups behind ?shot=start, ?shot=play and
// ?shot=end, which the screenshots are taken from, and a small autopilot
// that can play a level by itself (used by the shots and by play-testing).

import { LEVEL_DEFS, buildLevel, bfsPath, canStep } from './maze.js';
import { layoutFor } from './render.js';
import { SoundFX } from './audio.js';

const MOVE_MS = 150;
const STEP_TIME_MS = 160;
const TRAP_TIME_MS = 5000;
const COIN_SCORE = 100;
const KEY_SCORE = 150;
const CLEAR_SCORE = 500;
const TRAP_SCORE = 25;
const REVEAL_RADIUS = 2;

export class Game {
  constructor() {
    this.sound = new SoundFX();
    this.screen = 'title';
    this.levelIndex = 0;
    this.level = buildLevel(0);
    this.totalCoins = LEVEL_DEFS.reduce((sum, d) => sum + d.coins, 0);
    this.player = { cx: 0, cy: 0, px: 0, py: 0, moving: false, moveT: 0, fromX: 0, fromY: 0, toX: 0, toY: 0 };
    this.heldDir = null;
    this.pendingDir = null;
    this.explored = new Uint8Array(0);
    this.exploredCount = 0;
    this.steps = 0;
    this.levelSteps = 0;
    this.coinsGot = 0;
    this.levelCoins = 0;
    this.score = 0;
    this.scoreAtLevelStart = 0;
    this.coinsAtLevelStart = 0;
    this.timeMs = 0;
    this.levelTimeMs = 0;
    this.trapHits = 0;
    this.keyFound = false;
    this.showBigMap = false;
    this.trapFlashUntil = 0;
    this.lockedNoteUntil = 0;
    this.clearAt = 0;
    this.autopilot = false;
    this.nextAutoAt = 0;
    this.lastButtons = [];
    this.resetRun();
  }

  /** Start a brand-new run from level 1. */
  resetRun() {
    this.levelIndex = 0;
    this.steps = 0;
    this.coinsGot = 0;
    this.score = 0;
    this.timeMs = 0;
    this.trapHits = 0;
    this.showBigMap = false;
    this.loadLevel(0);
    this.screen = 'title';
  }

  /** Load one level fresh: maze, player, fog and counters. */
  loadLevel(index) {
    this.levelIndex = index;
    this.level = buildLevel(index);
    this.player = { cx: 0, cy: 0, px: 0, py: 0, moving: false, moveT: 0, fromX: 0, fromY: 0, toX: 0, toY: 0 };
    this.explored = new Uint8Array(this.level.cols * this.level.rows);
    this.exploredCount = 0;
    this.levelSteps = 0;
    this.levelCoins = 0;
    this.levelTimeMs = 0;
    this.keyFound = false;
    this.heldDir = null;
    this.pendingDir = null;
    this.scoreAtLevelStart = this.score;
    this.coinsAtLevelStart = this.coinsGot;
    this.reveal(0, 0);
  }

  /** Lift the fog in a square around one cell. */
  reveal(cx, cy) {
    for (let y = cy - REVEAL_RADIUS; y <= cy + REVEAL_RADIUS; y++) {
      for (let x = cx - REVEAL_RADIUS; x <= cx + REVEAL_RADIUS; x++) {
        if (x < 0 || y < 0 || x >= this.level.cols || y >= this.level.rows) continue;
        const i = y * this.level.cols + x;
        if (!this.explored[i]) {
          this.explored[i] = 1;
          this.exploredCount++;
        }
      }
    }
  }

  /** Try to walk one cell. Queues the direction while already moving. */
  tryStep(dx, dy) {
    if (this.screen !== 'playing' || this.showBigMap) return;
    if (this.player.moving) {
      this.pendingDir = { dx, dy };
      return;
    }
    if (!canStep(this.level, this.player.cx, this.player.cy, dx, dy)) {
      this.sound.bump();
      return;
    }
    this.beginMove(dx, dy);
  }

  beginMove(dx, dy) {
    const p = this.player;
    p.fromX = p.cx;
    p.fromY = p.cy;
    p.toX = p.cx + dx;
    p.toY = p.cy + dy;
    p.moveT = 0;
    p.moving = true;
    p.px = p.fromX;
    p.py = p.fromY;
  }

  /** Land on the target cell and resolve whatever is there. */
  afterStep(now) {
    const p = this.player;
    p.cx = p.toX;
    p.cy = p.toY;
    p.px = p.cx;
    p.py = p.cy;
    p.moving = false;
    this.steps++;
    this.levelSteps++;
    this.reveal(p.cx, p.cy);
    this.sound.step();

    for (const coin of this.level.coins) {
      if (!coin.taken && coin.x === p.cx && coin.y === p.cy) {
        coin.taken = true;
        this.coinsGot++;
        this.levelCoins++;
        this.score += COIN_SCORE;
        this.sound.coin();
      }
    }
    if (!this.keyFound && this.level.key.x === p.cx && this.level.key.y === p.cy) {
      this.keyFound = true;
      this.score += KEY_SCORE;
      this.sound.key();
      this.sound.portal();
    }
    for (const trap of this.level.traps) {
      if (trap.x === p.cx && trap.y === p.cy) {
        this.timeMs += TRAP_TIME_MS;
        this.levelTimeMs += TRAP_TIME_MS;
        this.trapHits++;
        this.score = Math.max(0, this.score - TRAP_SCORE);
        this.trapFlashUntil = now + 450;
        this.sound.trap();
      }
    }
    if (this.level.exit.x === p.cx && this.level.exit.y === p.cy) {
      if (this.keyFound) {
        this.score += CLEAR_SCORE;
        this.sound.clear();
        this.screen = 'levelclear';
        this.clearAt = now;
      } else {
        this.lockedNoteUntil = now + 2000;
        this.sound.bump();
      }
    }
  }

  /** One instant step, used by the autopilot and the shot setups. */
  instantStep(dx, dy, now) {
    if (!canStep(this.level, this.player.cx, this.player.cy, dx, dy)) return false;
    this.player.toX = this.player.cx + dx;
    this.player.toY = this.player.cy + dy;
    this.timeMs += STEP_TIME_MS;
    this.levelTimeMs += STEP_TIME_MS;
    this.afterStep(now);
    return true;
  }

  /** Where the autopilot is heading: the key first, then the portal. */
  autopilotTarget() {
    return this.keyFound ? this.level.exit : this.level.key;
  }

  /** Walk the shortest path to a target instantly, up to maxSteps. */
  runAutopilotInstant(target, maxSteps, now) {
    let moved = 0;
    while (moved < maxSteps) {
      const path = bfsPath(this.level, { x: this.player.cx, y: this.player.cy }, target);
      if (path.length === 0) break;
      const next = path[0];
      if (!this.instantStep(next.x - this.player.cx, next.y - this.player.cy, now)) break;
      moved++;
      if (this.screen !== 'playing') break;
    }
    return moved;
  }

  /** Advance to the next level, or to the win screen after the last. */
  nextLevel(now) {
    if (this.levelIndex + 1 >= LEVEL_DEFS.length) {
      this.screen = 'win';
      this.sound.win();
      return;
    }
    this.loadLevel(this.levelIndex + 1);
    this.screen = 'playing';
  }

  /** Retry the current level, rolling back its score and coins. */
  retryLevel() {
    this.score = this.scoreAtLevelStart;
    this.coinsGot = this.coinsAtLevelStart;
    this.loadLevel(this.levelIndex);
    this.screen = 'playing';
  }

  /** Per-frame update: movement, clock, autopilot, auto-advance. */
  update(dt, now) {
    if (this.screen === 'playing') {
      this.timeMs += dt;
      this.levelTimeMs += dt;
      if (this.levelTimeMs > this.level.par * 1000) {
        this.screen = 'gameover';
        this.player.moving = false;
        return;
      }
    }
    const p = this.player;
    if (p.moving) {
      p.moveT += dt / MOVE_MS;
      if (p.moveT >= 1) {
        p.moveT = 1;
        p.px = p.toX;
        p.py = p.toY;
        this.afterStep(now);
        if (this.pendingDir && this.screen === 'playing') {
          const d = this.pendingDir;
          this.pendingDir = null;
          if (canStep(this.level, p.cx, p.cy, d.dx, d.dy)) this.beginMove(d.dx, d.dy);
        }
      } else {
        p.px = p.fromX + (p.toX - p.fromX) * p.moveT;
        p.py = p.fromY + (p.toY - p.fromY) * p.moveT;
      }
    } else if (this.screen === 'playing' && this.heldDir) {
      this.tryStep(this.heldDir.dx, this.heldDir.dy);
    }
    if (this.autopilot && this.screen === 'playing' && !p.moving && now >= this.nextAutoAt) {
      const target = this.autopilotTarget();
      const path = bfsPath(this.level, { x: p.cx, y: p.cy }, target);
      if (path.length > 0) {
        const next = path[0];
        this.tryStep(next.x - p.cx, next.y - p.cy);
      }
      this.nextAutoAt = now + MOVE_MS + 30;
    }
    if (this.screen === 'levelclear' && now - this.clearAt > 1800) {
      this.nextLevel(now);
    }
  }

  /** Handle a click at stage coordinates, using the last drawn buttons. */
  handleClick(x, y, now) {
    this.sound.unlock();
    if (this.showBigMap) {
      this.showBigMap = false;
      return;
    }
    for (const b of this.lastButtons) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        this.pressButton(b.id, now);
        return;
      }
    }
    // Clicking the minimap opens the big explored map.
    const mini = layoutFor(this.level.cols, this.level.rows).mini;
    if (x >= mini.x && x <= mini.x + mini.w && y >= mini.y && y <= mini.y + mini.h) {
      this.showBigMap = true;
      this.sound.click();
      return;
    }
    // Clicking an adjacent open cell steps into it.
    if (this.screen !== 'playing') return;
    const lay = layoutFor(this.level.cols, this.level.rows);
    const gx = Math.floor((x - lay.ox) / lay.cell);
    const gy = Math.floor((y - lay.oy) / lay.cell);
    if (gx < 0 || gy < 0 || gx >= this.level.cols || gy >= this.level.rows) return;
    const dx = gx - this.player.cx;
    const dy = gy - this.player.cy;
    if (Math.abs(dx) + Math.abs(dy) === 1) this.tryStep(dx, dy);
  }

  pressButton(id, now) {
    this.sound.unlock();
    this.sound.click();
    if (id === 'start' || id === 'resume' || id === 'next') {
      if (id === 'start') this.screen = 'playing';
      else if (id === 'resume') this.screen = 'playing';
      else this.nextLevel(now);
    } else if (id === 'pause') {
      if (this.screen === 'playing') this.screen = 'paused';
      else if (this.screen === 'paused') this.screen = 'playing';
    } else if (id === 'sound') {
      this.sound.muted = !this.sound.muted;
    } else if (id === 'restart') {
      this.resetRun();
      this.screen = 'playing';
    } else if (id === 'again') {
      this.resetRun();
      this.screen = 'playing';
    } else if (id === 'retry') {
      this.retryLevel();
    }
  }

  /** Handle a keyboard action. Returns the held direction, if any. */
  handleKey(code, down) {
    const dirs = {
      ArrowUp: { dx: 0, dy: -1 }, KeyW: { dx: 0, dy: -1 },
      ArrowDown: { dx: 0, dy: 1 }, KeyS: { dx: 0, dy: 1 },
      ArrowLeft: { dx: -1, dy: 0 }, KeyA: { dx: -1, dy: 0 },
      ArrowRight: { dx: 1, dy: 0 }, KeyD: { dx: 1, dy: 0 },
    };
    if (dirs[code]) {
      if (down) {
        this.sound.unlock();
        this.heldDir = dirs[code];
        this.tryStep(dirs[code].dx, dirs[code].dy);
      } else if (this.heldDir === dirs[code]) {
        this.heldDir = null;
      }
      return true;
    }
    if (!down) return false;
    if (code === 'KeyP' || code === 'Escape') {
      if (this.showBigMap) this.showBigMap = false;
      else if (this.screen === 'playing') this.screen = 'paused';
      else if (this.screen === 'paused') this.screen = 'playing';
      return true;
    }
    if (code === 'KeyM') {
      this.sound.muted = !this.sound.muted;
      return true;
    }
    if (code === 'Enter' || code === 'Space') {
      this.sound.unlock();
      if (this.screen === 'title') this.screen = 'playing';
      else if (this.screen === 'paused') this.screen = 'playing';
      else if (this.screen === 'levelclear') this.nextLevel(performance.now());
      else if (this.screen === 'win' || this.screen === 'gameover') this.resetRun();
      return true;
    }
    if (code === 'KeyR') {
      this.resetRun();
      this.screen = 'playing';
      return true;
    }
    return false;
  }

  /** The closest coin the player has not taken yet, by path length. */
  nearestCoin() {
    let best = null;
    let bestLen = Infinity;
    for (const coin of this.level.coins) {
      if (coin.taken) continue;
      const path = bfsPath(this.level, { x: this.player.cx, y: this.player.cy }, coin);
      if (path.length > 0 && path.length < bestLen) {
        bestLen = path.length;
        best = coin;
      }
    }
    return best;
  }

  /** Deterministic setups for the ?shot= screenshots. */
  applyShot(shot, now) {
    if (shot === 'start') {
      this.resetRun();
      this.screen = 'title';
      // Light a little of the maze behind the title so it reads as a game.
      const path = bfsPath(this.level, { x: 0, y: 0 }, this.level.key);
      for (const step of path.slice(0, 6)) this.reveal(step.x, step.y);
      this.reveal(0, 0);
    } else if (shot === 'play') {
      this.resetRun();
      this.screen = 'playing';
      // Swing by one nearby coin first, so the cover shows a run in
      // progress: a coin taken, key found, portal ahead and still to reach.
      // One detour keeps most of the map fogged instead of nearly all of it.
      const coin = this.nearestCoin();
      if (coin) this.runAutopilotInstant(coin, 500, now);
      this.runAutopilotInstant(this.level.key, 500, now);
      // Walk toward the portal but stop a few cells short of it.
      const toExit = bfsPath(this.level, { x: this.player.cx, y: this.player.cy }, this.level.exit);
      const approach = Math.max(0, Math.min(6, toExit.length - 3));
      this.runAutopilotInstant(this.level.exit, approach, now);
      this.screen = 'playing';
    } else if (shot === 'end') {
      this.resetRun();
      this.screen = 'playing';
      for (let i = 0; i < LEVEL_DEFS.length; i++) {
        this.runAutopilotInstant(this.level.key, 600, now);
        this.runAutopilotInstant(this.level.exit, 600, now);
        if (this.screen === 'levelclear') this.nextLevel(now);
      }
      this.screen = 'win';
    }
  }

  /** A small JSON summary for the ?probe= play-test hook. */
  probe() {
    return {
      screen: this.screen,
      level: this.levelIndex + 1,
      levelName: this.level.name,
      px: this.player.cx,
      py: this.player.cy,
      steps: this.steps,
      levelSteps: this.levelSteps,
      coinsGot: this.coinsGot,
      totalCoins: this.totalCoins,
      score: this.score,
      timeMs: Math.round(this.timeMs),
      explored: this.exploredCount,
      exploredTotal: this.level.cols * this.level.rows,
      keyFound: this.keyFound,
      trapHits: this.trapHits,
    };
  }
}
