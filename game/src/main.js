// Lantern Maze — bootstrap: canvas, input, frame loop, URL hooks.
//
// The page is one fixed 1280x800 stage, scaled by CSS to fit the window.
// URL hooks: ?shot=start|play|end picks a deterministic scene for the
// screenshots, ?auto=1 lets the autopilot play live, and ?probe=1 keeps
// a JSON summary of the run in #probe for play-testing.

import { Game } from './game.js';
import { drawScene, STAGE_W, STAGE_H } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const probeBox = document.getElementById('probe');
const statusBox = document.getElementById('status');

canvas.width = STAGE_W;
canvas.height = STAGE_H;

const game = new Game();
window.__lantern = game;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot === 'start' || shot === 'play' || shot === 'end') {
  game.applyShot(shot, performance.now());
} else if (params.get('auto') === '1') {
  game.screen = 'playing';
  game.autopilot = true;
}

function fitStage() {
  const scale = Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H);
  canvas.style.width = `${Math.floor(STAGE_W * scale)}px`;
  canvas.style.height = `${Math.floor(STAGE_H * scale)}px`;
}
window.addEventListener('resize', fitStage);
fitStage();

/** Turn a pointer event into stage coordinates. */
function toStage(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * STAGE_W,
    y: ((event.clientY - rect.top) / rect.height) * STAGE_H,
  };
}

canvas.addEventListener('pointerdown', (event) => {
  const at = toStage(event);
  game.handleClick(at.x, at.y, performance.now());
});

window.addEventListener('keydown', (event) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
    event.preventDefault();
  }
  if (event.repeat) return;
  game.handleKey(event.code, true);
});
window.addEventListener('keyup', (event) => {
  game.handleKey(event.code, false);
});

let last = performance.now();
function frame(now) {
  const dt = Math.min(100, now - last);
  last = now;
  game.update(dt, now);
  game.lastButtons = drawScene(ctx, game, now);
  // The probe is refreshed every frame: under a headless virtual-time
  // budget the frame clock can stand still, and a time throttle would
  // leave the hook empty even while the game itself is running.
  if (probeBox) probeBox.textContent = JSON.stringify(game.probe());
  if (statusBox) {
    statusBox.textContent = `Lantern Maze, level ${game.levelIndex + 1} of 3, ${game.screen}, ` +
      `${game.coinsGot} coins, ${game.steps} steps, score ${game.score}`;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
