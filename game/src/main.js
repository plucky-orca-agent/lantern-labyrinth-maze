// Boot, HUD wiring, overlay screens, the main loop, and deterministic
// screenshot staging via ?shot=cover|title|deep|clear (real game states,
// fixed seed — used for the README screenshots).

import { TILE, DIFFICULTIES, formatTime, formatTimeTenths } from './config.js';
import { Game, cellCenter } from './game.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { drawWorld, drawMinimap, cameraFor } from './render.js';
import { bfsPath, bfsDistances, hashSeed, isFloor } from './maze.js';

const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
const baseSeed = seedParam
  ? (Number.isFinite(Number(seedParam)) ? Number(seedParam) >>> 0 : hashSeed(seedParam))
  : (Date.now() % 2147483647);
const shot = params.get('shot');
let difficulty = DIFFICULTIES[params.get('difficulty')] ? params.get('difficulty') : 'standard';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const minimapCanvas = document.getElementById('minimap');
const minimapCtx = minimapCanvas.getContext('2d');
const sound = new Sound();
const game = new Game({ seed: baseSeed, difficulty, sound });

const el = (id) => document.getElementById(id);
const screens = {
  title: el('title-screen'),
  pause: el('pause-screen'),
  clear: el('clear-screen'),
  over: el('over-screen'),
};

let viewW = 960;
let viewH = 600;
function resize() {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  viewW = Math.max(320, rect.width);
  viewH = Math.max(240, rect.height);
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);

function showScreen(name) {
  for (const [key, node] of Object.entries(screens)) {
    node.classList.toggle('hidden', key !== name);
  }
}

function startRun() {
  sound.ensureStarted();
  game.difficulty = difficulty;
  game.loadLevel(1, { keepScore: false });
  game.mode = 'playing';
  showScreen(null);
}

function restartLevel() {
  sound.ensureStarted();
  game.totalScore = game.levelScoreAtStart;
  game.loadLevel(game.level, { keepScore: true });
  game.mode = 'playing';
  showScreen(null);
}

function toTitle() {
  game.difficulty = difficulty;
  game.loadLevel(1, { keepScore: false });
  game.mode = 'title';
  showScreen('title');
}

function fillClearScreen() {
  el('clear-title').textContent = `Level ${game.level} Escaped!`;
  el('clear-tagline').textContent = game.newBest
    ? 'A new best time — the archive murmurs approval.'
    : 'The gate sighs shut behind you. Deeper stacks await.';
  el('clear-time').textContent = formatTimeTenths(game.time);
  el('clear-steps').textContent = String(game.steps);
  el('clear-gems').textContent = `${game.gemsCollected}/${game.data.gems.length}`;
  el('clear-oil').textContent = `${Math.round(game.oil)}%`;
  el('clear-score').textContent = String(game.totalScore - game.levelScoreAtStart);
  el('clear-total').textContent = String(game.totalScore);
  const b = game.clearBreakdown;
  el('clear-bonus').innerHTML = b
    ? `Escape bonus <b>+${b.base}</b> &middot; oil bonus <b>+${b.oilBonus}</b>`
      + ` &middot; speed bonus <b>+${b.timeBonus}</b>`
      + (game.newBest ? ' &middot; <span class="new-best">NEW BEST TIME!</span>' : '')
    : '';
}

function fillOverScreen() {
  el('over-level').textContent = String(game.level);
  el('over-time').textContent = formatTime(game.time);
  el('over-score').textContent = String(game.totalScore);
}

game.onEvent = (event) => {
  if (event === 'clear') {
    fillClearScreen();
    showScreen('clear');
  } else if (event === 'game-over') {
    fillOverScreen();
    showScreen('over');
  }
};

// Difficulty select on the title screen.
const difficultyRow = el('difficulty-row');
for (const [key, diff] of Object.entries(DIFFICULTIES)) {
  const button = document.createElement('button');
  button.className = 'difficulty-btn' + (key === difficulty ? ' selected' : '');
  button.innerHTML = `<span class="d-name">${diff.label}</span><span class="d-blurb">${diff.blurb}</span>`;
  button.addEventListener('click', () => {
    difficulty = key;
    sound.ensureStarted();
    for (const child of difficultyRow.children) child.classList.remove('selected');
    button.classList.add('selected');
    game.difficulty = key;
    game.loadLevel(1, { keepScore: false });
    game.mode = 'title';
  });
  difficultyRow.appendChild(button);
}

el('btn-start').addEventListener('click', startRun);
el('btn-resume').addEventListener('click', () => {
  if (game.mode === 'paused') { game.mode = 'playing'; showScreen(null); }
});
el('btn-restart').addEventListener('click', restartLevel);
el('btn-quit').addEventListener('click', toTitle);
el('btn-next').addEventListener('click', () => {
  sound.ensureStarted();
  game.loadLevel(game.level + 1, { keepScore: true });
  game.mode = 'playing';
  showScreen(null);
});
el('btn-clear-title').addEventListener('click', toTitle);
el('btn-retry').addEventListener('click', restartLevel);
el('btn-over-title').addEventListener('click', toTitle);
el('btn-pause').addEventListener('click', () => togglePause());
el('btn-mute').addEventListener('click', () => toggleMute());

function togglePause() {
  if (game.mode === 'playing') {
    game.mode = 'paused';
    showScreen('pause');
  } else if (game.mode === 'paused') {
    game.mode = 'playing';
    showScreen(null);
  }
}

function toggleMute() {
  sound.ensureStarted();
  const muted = sound.toggleMute();
  el('btn-mute').innerHTML = muted ? '&#128263;' : '&#128266;';
}

const input = new Input(canvas, {
  onCanvasClick: (screenX, screenY) => {
    sound.ensureStarted();
    if (game.mode !== 'playing') return;
    const cam = cameraFor(game, viewW, viewH);
    game.setClickTarget(screenX + cam.x, screenY + cam.y);
  },
  onAction: (action) => {
    if (action === 'pulse') { sound.ensureStarted(); game.usePulse(); }
    if (action === 'mute') toggleMute();
    if (action === 'pause') togglePause();
    if (action === 'restart' && (game.mode === 'playing' || game.mode === 'paused' || game.mode === 'over')) {
      restartLevel();
    }
    if (action === 'confirm') {
      if (game.mode === 'title') startRun();
      else if (game.mode === 'clear') el('btn-next').click();
      else if (game.mode === 'over') restartLevel();
    }
  },
});

if (window.matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
window.addEventListener('touchstart', () => document.body.classList.add('touch'), { once: true, passive: true });
window.addEventListener('pointerdown', () => sound.ensureStarted(), { once: true });

function updateHud() {
  el('hud-level').textContent = String(game.level);
  el('hud-time').textContent = formatTimeTenths(game.time);
  el('hud-steps').textContent = String(game.steps);
  el('hud-gems').innerHTML = `${game.gemsCollected}<small>/${game.data.gems.length}</small>`;
  el('hud-key').classList.toggle('held', game.hasKey);
  el('hud-key-value').textContent = game.hasKey ? 'HELD ✓' : 'missing';
  const oilPct = Math.max(0, Math.round(game.oil));
  el('hud-oil-pct').textContent = `${oilPct}%`;
  const oilFill = el('oil-fill');
  oilFill.style.width = `${oilPct}%`;
  oilFill.classList.toggle('low', oilPct <= 25);
  el('stamina-fill').style.width = `${Math.round(game.stamina * 100)}%`;
  el('hud-pulses').textContent = String(game.pulses);
  el('hud-score').textContent = String(game.totalScore);
  const best = game.bestTime();
  el('hud-best').textContent = best === null ? '—' : formatTime(best);
  el('objective-text').textContent = game.mode === 'title'
    ? 'Light the lantern to begin'
    : `${game.objective} · Level ${game.level} · ${game.theme.name}`;
}

// ---------------------------------------------------------------------------
// Screenshot staging: deterministic real states of the game itself.
// ---------------------------------------------------------------------------
function markExploredAround(cell, radius) {
  for (let y = cell.y - radius; y <= cell.y + radius; y++) {
    for (let x = cell.x - radius; x <= cell.x + radius; x++) {
      if (x < 0 || y < 0 || x >= game.data.width || y >= game.data.height) continue;
      if (Math.hypot(x - cell.x, y - cell.y) <= radius) game.explored.add(`${x},${y}`);
    }
  }
}

function stageJourney(fromCell, toCell) {
  const path = bfsPath(game.grid, fromCell, toCell) || [];
  for (const cell of path) markExploredAround(cell, 2);
  game.breadcrumbs = path.filter((_, i) => i % 2 === 0).map(cellCenter);
  return path;
}

function placePlayerAt(cell) {
  const pos = cellCenter(cell);
  game.player.x = pos.x;
  game.player.y = pos.y;
  game.player.facing = 1;
  markExploredAround(cell, 9);
}

function setStagedStats({ time, steps, oil, score, pulses }) {
  game.time = time;
  game.steps = steps;
  game.distance = steps * TILE * 0.72;
  game.oil = oil;
  game.totalScore = score;
  game.levelScoreAtStart = Math.max(0, score - 900);
  game.pulses = pulses;
}

function ensureLootNear(cell, kind) {
  const dist = bfsDistances(game.grid, cell);
  const items = kind === 'gem' ? game.data.gems : game.data.oils;
  const near = items.some((item) => !item.taken && dist[item.y][item.x] >= 0 && dist[item.y][item.x] <= 6);
  if (near) return;
  const item = items.find((i) => !i.taken);
  if (!item) return;
  // Relocate one uncollected item to a corridor cell a few steps away.
  for (let y = 0; y < game.data.height; y++) {
    for (let x = 0; x < game.data.width; x++) {
      if (isFloor(game.grid, x, y) && dist[y][x] >= 3 && dist[y][x] <= 5) {
        item.x = x;
        item.y = y;
        markExploredAround({ x, y }, 1);
        return;
      }
    }
  }
}

// Pick (deterministically) a seed whose layout frames well in a screenshot:
// exit and stand point away from the maze edges so the camera isn't clamped
// into a corner.
function loadWellFramedLevel(level, standPicker, extraCheck = () => true) {
  const baseSeedValue = game.seed;
  for (let attempt = 0; attempt < 240; attempt++) {
    game.seed = (baseSeedValue + attempt * 7919) >>> 0;
    game.loadLevel(level, { keepScore: false });
    const { exit, width, height } = game.data;
    const stand = standPicker();
    const margin = (c, m) => c.x >= m && c.y >= m && c.x <= width - 1 - m && c.y <= height - 1 - m;
    if (stand && margin(exit, 4) && margin(stand, 6) && extraCheck(stand, game.data)) return stand;
  }
  game.seed = baseSeedValue;
  game.loadLevel(level, { keepScore: false });
  return standPicker();
}

function stageShot(kind) {
  document.body.classList.remove('touch');
  if (kind === 'title') {
    game.loadLevel(1, { keepScore: false });
    const path = stageJourney(game.data.start, game.data.key);
    placePlayerAt(path[Math.min(6, path.length - 1)] || game.data.start);
    setStagedStats({ time: 0, steps: 0, oil: 100, score: 0, pulses: 3 });
    game.mode = 'title';
    showScreen('title');
    return;
  }
  if (kind === 'cover') {
    const standCell = loadWellFramedLevel(4, () => {
      const path = bfsPath(game.grid, game.data.key, game.data.exit) || [];
      return path[Math.max(0, path.length - 6)] || game.data.exit;
    }, (stand, data) => stand.x >= 9 && stand.x <= data.width - 10
      && stand.y >= 6 && stand.y <= data.height - 7
      && Math.abs(data.exit.x - stand.x) <= 9
      && Math.abs(data.exit.y - stand.y) <= 5);
    stageJourney(game.data.start, game.data.key);
    stageJourney(game.data.key, game.data.exit);
    placePlayerAt(standCell);
    game.hasKey = true;
    game.keyTaken = true;
    game.gemsCollected = 4;
    game.data.gems.slice(0, 4).forEach((gem) => { gem.taken = true; });
    ensureLootNear(standCell, 'gem');
    ensureLootNear(standCell, 'oil');
    game.pulseTimer = 2.6;
    setStagedStats({ time: 121.6, steps: 183, oil: 68, score: 1760, pulses: 2 });
    game.mode = 'playing';
    showScreen(null);
    return;
  }
  if (kind === 'deep') {
    const standCell = loadWellFramedLevel(8, () => {
      const path = bfsPath(game.grid, game.data.key, game.data.exit) || [];
      return path[Math.floor(path.length * 0.45)] || game.data.key;
    });
    stageJourney(game.data.start, game.data.key);
    stageJourney(game.data.key, game.data.exit);
    placePlayerAt(standCell);
    game.hasKey = true;
    game.keyTaken = true;
    game.gemsCollected = 6;
    game.data.gems.slice(0, 6).forEach((gem) => { gem.taken = true; });
    ensureLootNear(standCell, 'gem');
    // Bring two sentries and a portal into lantern range for the shot.
    const dist = bfsDistances(game.grid, standCell);
    const spots = [];
    for (let y = 0; y < game.data.height; y++) {
      for (let x = 0; x < game.data.width; x++) {
        if (isFloor(game.grid, x, y) && dist[y][x] >= 3 && dist[y][x] <= 5) spots.push({ x, y });
      }
    }
    spots.sort((a, b) => dist[a.y][a.x] - dist[b.y][b.x]);
    game.sentries.slice(0, 2).forEach((sentry, i) => {
      const spot = spots[i * 7] || spots[0];
      if (!spot) return;
      const pos = cellCenter(spot);
      sentry.x = pos.x;
      sentry.y = pos.y;
      sentry.mode = i === 0 ? 'chase' : 'patrol';
      markExploredAround(spot, 2);
    });
    if (game.data.portals.length === 2 && spots.length > 10) {
      game.data.portals[1] = { ...spots[10] };
      markExploredAround(spots[10], 2);
    }
    game.pulseTimer = 2.2;
    setStagedStats({ time: 214.7, steps: 322, oil: 54, score: 3850, pulses: 1 });
    game.mode = 'playing';
    showScreen(null);
    return;
  }
  if (kind === 'clear') {
    game.loadLevel(4, { keepScore: false });
    stageJourney(game.data.start, game.data.key);
    stageJourney(game.data.key, game.data.exit);
    placePlayerAt(game.data.exit);
    game.hasKey = true;
    game.keyTaken = true;
    game.gemsCollected = 7;
    game.data.gems.slice(0, 7).forEach((gem) => { gem.taken = true; });
    setStagedStats({ time: 118.3, steps: 176, oil: 61, score: 2720, pulses: 2 });
    game.clearBreakdown = { base: 500, oilBonus: 244, timeBonus: 186, total: 930 };
    game.newBest = true;
    game.mode = 'clear';
    fillClearScreen();
    showScreen('clear');
  }
}

resize();
if (shot) {
  // Fixed seed for staged shots unless one was given explicitly.
  if (!seedParam) game.seed = 20261212;
  stageShot(shot);
} else {
  game.mode = 'title';
  showScreen('title');
}
updateHud();

let lastTimestamp = performance.now();
function frame(timestamp) {
  const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;
  if (shot) {
    // Frozen, deterministic frame for screenshots.
    drawWorld(ctx, game, viewW, viewH, 12.34);
    drawMinimap(minimapCtx, game, 352);
    updateHud();
  } else {
    game.update(dt, input);
    drawWorld(ctx, game, viewW, viewH, timestamp / 1000);
    drawMinimap(minimapCtx, game, 352);
    updateHud();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
