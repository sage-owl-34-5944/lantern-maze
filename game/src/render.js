// Lantern Maze — all canvas drawing.
//
// One fixed stage, 1280 by 800: a top bar with the run's numbers, the maze
// on the left, a live minimap on the right, and full-screen overlays for
// the title, pause, level-clear, win and game-over moments. The maze is
// drawn cell by cell; unexplored cells stay almost black (fog of war) and
// a warm radial glow follows the player's lantern.

export const STAGE_W = 1280;
export const STAGE_H = 800;
const HUD_H = 56;
const MAZE_X = 24;
const MAZE_Y = 72;
const MAZE_W = 1050;
const MAZE_H = 700;

/** Pixel geometry for one level's maze, fitted into the maze area. */
export function layoutFor(cols, rows) {
  const cell = Math.max(18, Math.floor(Math.min(MAZE_W / cols, MAZE_H / rows)));
  const w = cell * cols;
  const h = cell * rows;
  return {
    cell,
    ox: MAZE_X + Math.floor((MAZE_W - w) / 2),
    oy: MAZE_Y + Math.floor((MAZE_H - h) / 2),
    w,
    h,
    mini: { x: 1096, y: 72, w: 160, h: 196 },
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fmtTime(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Draw the top bar: title, live stats, key state and buttons. */
function drawHud(ctx, game) {
  ctx.fillStyle = '#12152a';
  ctx.fillRect(0, 0, STAGE_W, HUD_H);
  ctx.fillStyle = '#2a3050';
  ctx.fillRect(0, HUD_H - 2, STAGE_W, 2);

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f5c95c';
  ctx.font = 'bold 24px Georgia, serif';
  ctx.fillText('🏮 Lantern Maze', 20, HUD_H / 2 + 1);

  const stats = [
    `Level ${game.levelIndex + 1}/3 · ${game.level.name}`,
    `⏱ ${fmtTime(game.timeMs)}`,
    `Steps ${game.steps}`,
    `Coins ${game.coinsGot}/${game.level.coins.length}`,
    `Score ${game.score}`,
  ];
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = '#dfe6ff';
  let x = 268;
  for (const s of stats) {
    ctx.fillText(s, x, HUD_H / 2 + 1);
    x += ctx.measureText(s).width + 26;
  }

  // Key state: grey while missing, gold once found.
  ctx.fillStyle = game.keyFound ? '#f5c95c' : '#5a6280';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText(game.keyFound ? '🔑 Key ✓' : '🔑 Key …', x, HUD_H / 2 + 1);

  // Buttons on the right; their rects are returned for hit-testing.
  const labels = [
    { id: 'pause', label: game.screen === 'paused' ? '▶ Resume' : '⏸ Pause' },
    { id: 'sound', label: game.sound.muted ? '🔇 Muted' : '♪ Sound' },
    { id: 'restart', label: '↺ Restart' },
  ];
  const buttons = [];
  let bx = STAGE_W - 16;
  for (let i = labels.length - 1; i >= 0; i--) {
    const item = labels[i];
    ctx.font = '14px system-ui, sans-serif';
    const w = ctx.measureText(item.label).width + 22;
    bx -= w;
    const rect = { id: item.id, x: bx, y: 11, w, h: 34 };
    buttons.push(rect);
    ctx.fillStyle = '#232a4a';
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 8);
    ctx.fill();
    ctx.strokeStyle = '#3d4a7a';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#e8ecff';
    ctx.textAlign = 'center';
    ctx.fillText(item.label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 1);
    ctx.textAlign = 'left';
    bx -= 8;
  }
  return buttons;
}

/** One floor tile; unexplored cells are fog, explored ones are lit stone. */
function drawFloor(ctx, game, lay) {
  const { cell, ox, oy } = lay;
  for (let y = 0; y < game.level.rows; y++) {
    for (let x = 0; x < game.level.cols; x++) {
      const px = ox + x * cell;
      const py = oy + y * cell;
      if (!game.explored[y * game.level.cols + x]) {
        ctx.fillStyle = '#04050c';
        ctx.fillRect(px, py, cell, cell);
        continue;
      }
      const shade = (x * 7 + y * 13) % 3;
      ctx.fillStyle = shade === 0 ? '#252c42' : shade === 1 ? '#222839' : '#272e46';
      ctx.fillRect(px, py, cell, cell);
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      ctx.fillRect(px + 2, py + 2, cell - 4, 2);
    }
  }
}

/** Wall segments along the edges of explored cells. */
function drawWalls(ctx, game, lay) {
  const { cell, ox, oy, w, h } = lay;
  const level = game.level;
  const nearExplored = (x, y) => {
    if (x < 0 || y < 0 || x >= level.cols || y >= level.rows) return false;
    return game.explored[y * level.cols + x] === 1;
  };
  const visible = (x, y) => nearExplored(x, y) || nearExplored(x - 1, y) || nearExplored(x, y - 1) || nearExplored(x - 1, y - 1);
  ctx.fillStyle = '#4b567a';
  const t = Math.max(3, Math.round(cell * 0.14));
  for (let y = 0; y < level.rows; y++) {
    for (let x = 0; x < level.cols; x++) {
      if (!visible(x, y)) continue;
      const px = ox + x * cell;
      const py = oy + y * cell;
      const walls = level.walls[y * level.cols + x];
      if (walls & 1) ctx.fillRect(px, py, cell, t); // north
      if (walls & 8) ctx.fillRect(px, py, t, cell); // west
      if (x === level.cols - 1 && walls & 2) ctx.fillRect(px + cell - t, py, t, cell); // east edge
      if (y === level.rows - 1 && walls & 4) ctx.fillRect(px, py + cell - t, cell, t); // south edge
    }
  }
  // A thin frame around the whole maze.
  ctx.strokeStyle = '#5a6690';
  ctx.lineWidth = 2;
  ctx.strokeRect(ox - 2, oy - 2, w + 4, h + 4);
}

function cellCenter(lay, x, y) {
  return { cx: lay.ox + (x + 0.5) * lay.cell, cy: lay.oy + (y + 0.5) * lay.cell };
}

/** The glowing exit portal: dim and padlocked until the key is found. */
function drawPortal(ctx, game, lay, now) {
  const { cx, cy } = cellCenter(lay, game.level.exit.x, game.level.exit.y);
  const r = lay.cell * 0.38;
  const pulse = 0.5 + 0.5 * Math.sin(now / 380);
  ctx.save();
  if (game.keyFound) {
    const glow = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.9);
    glow.addColorStop(0, `rgba(120,255,170,${0.5 + pulse * 0.25})`);
    glow.addColorStop(1, 'rgba(120,255,170,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8dffb0';
    ctx.lineWidth = 4;
    ctx.setLineDash([10, 6]);
    ctx.lineDashOffset = -now / 40;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#d9ffe6';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.strokeStyle = '#8a6a5a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#6a5a50';
    ctx.fillRect(cx - r * 0.22, cy - r * 0.1, r * 0.44, r * 0.5);
    ctx.strokeStyle = '#6a5a50';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.12, r * 0.2, Math.PI, 0);
    ctx.stroke();
  }
  ctx.restore();
}

/** The brass key the player must find. */
function drawKey(ctx, game, lay, now) {
  if (game.keyFound) return;
  const { cx, cy } = cellCenter(lay, game.level.key.x, game.level.key.y);
  const bob = Math.sin(now / 300) * 2;
  const r = lay.cell * 0.16;
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.strokeStyle = '#ffd76a';
  ctx.fillStyle = '#ffd76a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(-r * 0.9, 0, r * 0.75, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-r * 0.2, 0);
  ctx.lineTo(r * 1.6, 0);
  ctx.stroke();
  ctx.fillRect(r * 1.1, 0, 3, r * 0.7);
  ctx.fillRect(r * 1.45, 0, 3, r * 0.5);
  ctx.restore();
}

/** Coins shimmer gold; traps are red spike tiles. */
function drawCoinsAndTraps(ctx, game, lay, now) {
  for (const coin of game.level.coins) {
    if (coin.taken) continue;
    if (!game.explored[coin.y * game.level.cols + coin.x]) continue;
    const { cx, cy } = cellCenter(lay, coin.x, coin.y);
    const r = lay.cell * 0.2;
    const shine = 0.75 + 0.25 * Math.sin(now / 240 + coin.x);
    ctx.fillStyle = `rgba(245,201,92,${shine})`;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.arc(cx - r * 0.3, cy - r * 0.3, r * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const trap of game.level.traps) {
    if (!game.explored[trap.y * game.level.cols + trap.x]) continue;
    const { cx, cy } = cellCenter(lay, trap.x, trap.y);
    const s = lay.cell * 0.3;
    ctx.fillStyle = '#7a1f2b';
    ctx.beginPath();
    ctx.moveTo(cx - s, cy + s * 0.7);
    ctx.lineTo(cx - s * 0.4, cy - s * 0.7);
    ctx.lineTo(cx, cy + s * 0.5);
    ctx.lineTo(cx + s * 0.4, cy - s * 0.7);
    ctx.lineTo(cx + s, cy + s * 0.7);
    ctx.closePath();
    ctx.fill();
  }
}

/** The player: a small hooded figure carrying a lantern. */
function drawPlayer(ctx, game, lay) {
  const px = lay.ox + (game.player.px + 0.5) * lay.cell;
  const py = lay.oy + (game.player.py + 0.5) * lay.cell;
  const r = lay.cell * 0.3;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(px, py + r * 0.85, r * 0.8, r * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  // Cloak.
  ctx.fillStyle = '#2fa39a';
  ctx.beginPath();
  ctx.moveTo(px, py - r * 1.1);
  ctx.quadraticCurveTo(px + r, py - r * 0.4, px + r * 0.75, py + r * 0.9);
  ctx.quadraticCurveTo(px, py + r * 1.1, px - r * 0.75, py + r * 0.9);
  ctx.quadraticCurveTo(px - r, py - r * 0.4, px, py - r * 1.1);
  ctx.fill();
  // Hood and face.
  ctx.fillStyle = '#1d7a72';
  ctx.beginPath();
  ctx.arc(px, py - r * 0.55, r * 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd9b0';
  ctx.beginPath();
  ctx.arc(px, py - r * 0.45, r * 0.34, 0, Math.PI * 2);
  ctx.fill();
  // The lantern, swinging at the player's side.
  const lx = px + r * 0.95;
  const ly = py + r * 0.25;
  const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, r * 1.4);
  glow.addColorStop(0, 'rgba(255,200,100,0.9)');
  glow.addColorStop(1, 'rgba(255,200,100,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(lx, ly, r * 1.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffcf6e';
  ctx.beginPath();
  ctx.arc(lx, ly, r * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Warm lantern light over the maze, fading into darkness at the edges. */
function drawLanternLight(ctx, game, lay) {
  const px = lay.ox + (game.player.px + 0.5) * lay.cell;
  const py = lay.oy + (game.player.py + 0.5) * lay.cell;
  const radius = lay.cell * 4.4;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(px, py, lay.cell * 0.4, px, py, radius);
  glow.addColorStop(0, 'rgba(255,190,90,0.20)');
  glow.addColorStop(0.6, 'rgba(255,170,80,0.07)');
  glow.addColorStop(1, 'rgba(255,170,80,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(lay.ox, lay.oy, lay.w, lay.h);
  ctx.restore();
  // Darkness gathers away from the lantern.
  const shade = ctx.createRadialGradient(px, py, lay.cell * 2.2, px, py, lay.cell * 7.5);
  shade.addColorStop(0, 'rgba(2,3,8,0)');
  shade.addColorStop(1, 'rgba(2,3,8,0.5)');
  ctx.fillStyle = shade;
  ctx.fillRect(lay.ox, lay.oy, lay.w, lay.h);
}

/** The minimap: explored cells, key, exit and player, all live. */
function drawMinimap(ctx, game) {
  const { x, y, w, h } = layoutFor(game.level.cols, game.level.rows).mini;
  ctx.fillStyle = '#12152a';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = '#3d4a7a';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#9aa5c8';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('MAP — click to enlarge', x + 10, y + 14);
  const mx = x + 10;
  const my = y + 28;
  const mw = w - 20;
  const mh = h - 58;
  const cw = mw / game.level.cols;
  const ch = mh / game.level.rows;
  for (let cy = 0; cy < game.level.rows; cy++) {
    for (let cx = 0; cx < game.level.cols; cx++) {
      const explored = game.explored[cy * game.level.cols + cx];
      ctx.fillStyle = explored ? '#46538a' : '#0a0d1c';
      ctx.fillRect(mx + cx * cw, my + cy * ch, Math.max(1, cw - 0.5), Math.max(1, ch - 0.5));
    }
  }
  const dot = (gx, gy, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(mx + (gx + 0.5) * cw, my + (gy + 0.5) * ch, r, 0, Math.PI * 2);
    ctx.fill();
  };
  if (game.explored[game.level.key.y * game.level.cols + game.level.key.x] && !game.keyFound) {
    dot(game.level.key.x, game.level.key.y, '#ffd76a', 4);
  }
  if (game.explored[game.level.exit.y * game.level.cols + game.level.exit.x]) {
    dot(game.level.exit.x, game.level.exit.y, game.keyFound ? '#7dffab' : '#c96a5a', 4);
  }
  dot(game.player.cx, game.player.cy, '#ffffff', 4);
  ctx.strokeStyle = '#ffcf6e';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(mx + (game.player.cx + 0.5) * cw, my + (game.player.cy + 0.5) * ch, 6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#8b93b5';
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText('white you · gold key · green exit', x + 10, y + h - 14);
}

/** A big explored-only map overlay, toggled by clicking the minimap. */
function drawBigMap(ctx, game) {
  ctx.fillStyle = 'rgba(4,6,16,0.92)';
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  const cols = game.level.cols;
  const rows = game.level.rows;
  const cell = Math.floor(Math.min(900 / cols, 620 / rows));
  const ox = Math.floor((STAGE_W - cell * cols) / 2);
  const oy = Math.floor((STAGE_H - cell * rows) / 2) + 10;
  ctx.fillStyle = '#f5c95c';
  ctx.font = 'bold 22px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${game.level.name} — explored map`, STAGE_W / 2, 44);
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillStyle = '#c7cdea';
  ctx.fillText('click anywhere to close', STAGE_W / 2, 70);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (!game.explored[y * cols + x]) continue;
      ctx.fillStyle = '#3d4a7a';
      ctx.fillRect(ox + x * cell, oy + y * cell, cell - 1, cell - 1);
    }
  }
  const mark = (gx, gy, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + (gx + 0.5) * cell, oy + (gy + 0.5) * cell, Math.max(5, cell * 0.3), 0, Math.PI * 2);
    ctx.fill();
  };
  if (!game.keyFound) mark(game.level.key.x, game.level.key.y, '#ffd76a');
  mark(game.level.exit.x, game.level.exit.y, game.keyFound ? '#7dffab' : '#c96a5a');
  mark(game.player.cx, game.player.cy, '#ffffff');
  ctx.textAlign = 'left';
}

function overlayPanel(ctx, title, lines, buttons) {
  ctx.fillStyle = 'rgba(4,6,16,0.86)';
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f5c95c';
  ctx.font = 'bold 52px Georgia, serif';
  ctx.fillText(title, STAGE_W / 2, 218);
  ctx.fillStyle = '#dfe6ff';
  ctx.font = '18px system-ui, sans-serif';
  lines.forEach((line, i) => ctx.fillText(line, STAGE_W / 2, 292 + i * 32));
  const drawn = [];
  const totalW = buttons.reduce((sum, b) => sum + b.w + 16, 0) - 16;
  let bx = (STAGE_W - totalW) / 2;
  const by = 292 + lines.length * 32 + 34;
  for (const b of buttons) {
    const rect = { id: b.id, x: bx, y: by, w: b.w, h: 52 };
    drawn.push(rect);
    ctx.fillStyle = '#2a3358';
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
    ctx.fill();
    ctx.strokeStyle = '#f5c95c';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#ffe9ad';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText(b.label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 1);
    bx += b.w + 16;
  }
  ctx.textAlign = 'left';
  return drawn;
}

/** Draw one frame. Returns the clickable button rects for this frame. */
export function drawScene(ctx, game, now) {
  ctx.fillStyle = '#0b0e1d';
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  const hudButtons = drawHud(ctx, game);
  const lay = layoutFor(game.level.cols, game.level.rows);
  drawFloor(ctx, game, lay);
  drawWalls(ctx, game, lay);
  drawPortal(ctx, game, lay, now);
  drawKey(ctx, game, lay, now);
  drawCoinsAndTraps(ctx, game, lay, now);
  drawPlayer(ctx, game, lay);
  drawLanternLight(ctx, game, lay);
  // Feedback flashes: a red edge when a trap snaps shut, and a hint line
  // when the player reaches the portal without the brass key.
  if (game.trapFlashUntil > now) {
    ctx.strokeStyle = 'rgba(255,60,60,0.8)';
    ctx.lineWidth = 6;
    ctx.strokeRect(lay.ox - 3, lay.oy - 3, lay.w + 6, lay.h + 6);
  }
  if (game.lockedNoteUntil > now) {
    const msg = 'The portal is locked \u2014 find the brass key!';
    ctx.font = 'bold 17px system-ui, sans-serif';
    const tw = ctx.measureText(msg).width + 28;
    const tx = (STAGE_W - tw) / 2;
    ctx.fillStyle = 'rgba(4,6,16,0.85)';
    roundRect(ctx, tx, HUD_H + 12, tw, 34, 8);
    ctx.fill();
    ctx.fillStyle = '#ffd76a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(msg, STAGE_W / 2, HUD_H + 29);
    ctx.textAlign = 'left';
  }
  drawMinimap(ctx, game);

  let buttons = hudButtons;
  if (game.showBigMap) {
    drawBigMap(ctx, game);
    return buttons;
  }
  if (game.screen === 'title') {
    buttons = buttons.concat(overlayPanel(ctx, '🏮 LANTERN MAZE', [
      'A lantern-lit hunt through three winding mazes.',
      'Find the brass key, unlock the glowing portal, escape.',
      'Arrows / WASD to walk · click a nearby cell to step · P to pause',
      'Coins are worth 100 · traps cost 5 seconds · beat each level’s par time',
    ], [{ id: 'start', label: '▶  Start — Level 1', w: 260 }]));
  } else if (game.screen === 'paused') {
    buttons = buttons.concat(overlayPanel(ctx, 'PAUSED', [
      'Take a breath. Your lantern is still burning.',
    ], [
      { id: 'resume', label: '▶  Resume', w: 170 },
      { id: 'restart', label: '↺  Restart run', w: 190 },
    ]));
  } else if (game.screen === 'levelclear') {
    buttons = buttons.concat(overlayPanel(ctx, 'LEVEL CLEAR!', [
      `${game.level.name} escaped · +500 bonus`,
      `Time ${fmtTime(game.levelTimeMs)} · Steps ${game.levelSteps} · Coins ${game.levelCoins}/${game.level.coins.length}`,
      'The next maze is deeper and darker…',
    ], [{ id: 'next', label: '▶  Next level', w: 200 }]));
  } else if (game.screen === 'win') {
    buttons = buttons.concat(overlayPanel(ctx, 'YOU ESCAPED!', [
      'All three mazes behind you. The lantern never went out.',
      `Total time ${fmtTime(game.timeMs)} · Total steps ${game.steps}`,
      `Coins ${game.coinsGot}/${game.totalCoins} · Traps sprung ${game.trapHits} · Final score ${game.score}`,
    ], [{ id: 'again', label: '↺  Play again', w: 200 }]));
  } else if (game.screen === 'gameover') {
    buttons = buttons.concat(overlayPanel(ctx, 'OUT OF TIME', [
      `The par time for ${game.level.name} ran out.`,
      `Score so far: ${game.score} · Coins ${game.coinsGot}`,
    ], [
      { id: 'retry', label: '↺  Retry level', w: 200 },
      { id: 'restart', label: '↺  Restart run', w: 200 },
    ]));
  }
  return buttons;
}
