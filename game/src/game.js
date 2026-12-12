// Core game state and simulation: movement with wall collision, lantern
// oil, sentries that patrol and chase, pickups, portals, scoring, and
// level progression. Rendering and DOM live elsewhere.

import {
  TILE, PLAYER_RADIUS, PLAYER_SPEED, DASH_MULTIPLIER, SENTRY_RADIUS,
  DIFFICULTIES, SCORE,
} from './config.js';
import { buildLevel } from './levels.js';
import { bfsPath, bfsDistances, makeRng, isFloor } from './maze.js';

export const cellCenter = (cell) => ({
  x: (cell.x + 0.5) * TILE,
  y: (cell.y + 0.5) * TILE,
});
export const cellOf = (pos) => ({
  x: Math.floor(pos.x / TILE),
  y: Math.floor(pos.y / TILE),
});

export class Game {
  constructor({ seed, difficulty, sound }) {
    this.seed = seed;
    this.difficulty = difficulty;
    this.sound = sound;
    this.mode = 'title'; // title | playing | paused | clear | over
    this.level = 1;
    this.totalScore = 0;
    this.onEvent = () => {};
    this.loadLevel(1, { keepScore: false });
  }

  loadLevel(level, { keepScore = true } = {}) {
    this.level = level;
    const built = buildLevel(level, this.difficulty, this.seed);
    this.data = built;
    this.grid = built.grid;
    this.theme = built.spec.theme;
    if (!keepScore) this.totalScore = 0;
    this.levelScoreAtStart = this.totalScore;

    const startPos = cellCenter(built.start);
    this.player = {
      x: startPos.x, y: startPos.y, vx: 0, vy: 0,
      facing: 1, walkPhase: 0, moving: false,
    };
    this.checkpoint = { ...built.start };
    this.hasKey = false;
    this.keyTaken = false;
    this.gemsCollected = 0;
    this.oil = 100;
    this.time = 0;
    this.distance = 0;
    this.steps = 0;
    this.pulses = DIFFICULTIES[this.difficulty].pulses;
    this.pulseTimer = 0;
    this.stamina = 1;
    this.invulnerable = 0;
    this.portalCooldown = 0;
    this.lockedHintCooldown = 0;
    this.clickPath = null;
    this.explored = new Set();
    this.breadcrumbs = [];
    this.breadcrumbTimer = 0;
    this.particles = [];
    this.floaters = [];
    this.caughtCount = 0;
    this.rng = makeRng(this.seed ^ (level * 2654435761));
    this.sentries = built.sentrySpawns.map((cell) => {
      const pos = cellCenter(cell);
      return {
        x: pos.x, y: pos.y, cell, path: null, pathIndex: 0,
        mode: 'patrol', repathTimer: this.rng() * 0.5, alert: 0, walkPhase: this.rng() * 6,
      };
    });
    this.markExplored();
  }

  get spec() { return this.data.spec; }
  get objective() {
    if (!this.hasKey) return 'Find the brass key';
    return 'Reach the glowing EXIT gate';
  }
  get lightRadius() {
    const oilFactor = 0.45 + 0.55 * (this.oil / 100);
    const pulseFactor = this.pulseTimer > 0 ? 1.9 : 1;
    return this.spec.lightRadius * oilFactor * pulseFactor;
  }
  get score() { return this.totalScore; }

  bestTimeKey() { return `lantern-labyrinth-best-${this.difficulty}-${this.level}`; }
  bestTime() {
    try {
      const raw = localStorage.getItem(this.bestTimeKey());
      return raw ? Number(raw) : null;
    } catch { return null; }
  }
  recordBestTime() {
    const prev = this.bestTime();
    if (prev === null || this.time < prev) {
      try { localStorage.setItem(this.bestTimeKey(), String(this.time)); } catch { /* private mode */ }
      return true;
    }
    return false;
  }

  markExplored() {
    const pc = cellOf(this.player);
    const radius = Math.ceil(this.spec.lightRadius) + 1;
    for (let y = pc.y - radius; y <= pc.y + radius; y++) {
      for (let x = pc.x - radius; x <= pc.x + radius; x++) {
        if (x < 0 || y < 0 || x >= this.data.width || y >= this.data.height) continue;
        if (Math.hypot(x - pc.x, y - pc.y) <= radius) this.explored.add(`${x},${y}`);
      }
    }
  }

  isExplored(x, y) { return this.explored.has(`${x},${y}`); }

  collides(x, y, radius) {
    const minX = Math.floor((x - radius) / TILE);
    const maxX = Math.floor((x + radius) / TILE);
    const minY = Math.floor((y - radius) / TILE);
    const maxY = Math.floor((y + radius) / TILE);
    for (let ty = minY; ty <= maxY; ty++) {
      for (let tx = minX; tx <= maxX; tx++) {
        if (isFloor(this.grid, tx, ty)) continue;
        const nearestX = Math.max(tx * TILE, Math.min(x, (tx + 1) * TILE));
        const nearestY = Math.max(ty * TILE, Math.min(y, (ty + 1) * TILE));
        if (Math.hypot(x - nearestX, y - nearestY) < radius) return true;
      }
    }
    return false;
  }

  // Axis-separated movement gives smooth wall sliding around corners.
  moveEntity(entity, dx, dy, radius) {
    if (!this.collides(entity.x + dx, entity.y, radius)) entity.x += dx;
    if (!this.collides(entity.x, entity.y + dy, radius)) entity.y += dy;
  }

  setClickTarget(worldX, worldY) {
    const goal = cellOf({ x: worldX, y: worldY });
    if (!isFloor(this.grid, goal.x, goal.y)) return false;
    const path = bfsPath(this.grid, cellOf(this.player), goal);
    if (!path || path.length < 2) return false;
    this.clickPath = path.slice(1).map(cellCenter);
    this.burst(worldX, worldY, '#ffe9a8', 8, 60);
    return true;
  }

  usePulse() {
    if (this.mode !== 'playing' || this.pulses <= 0 || this.pulseTimer > 0) return;
    this.pulses -= 1;
    this.pulseTimer = 3.2;
    this.sound.pulse();
    this.burst(this.player.x, this.player.y, '#bfe9ff', 26, 190);
    this.addFloater(this.player.x, this.player.y - 34, 'Reveal pulse!', '#bfe9ff');
  }

  burst(x, y, color, count, speed) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.85);
      this.particles.push({
        x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 30,
        life: 0.55 + Math.random() * 0.5, maxLife: 1.05, color,
        size: 2 + Math.random() * 3,
      });
    }
  }

  addFloater(x, y, text, color = '#ffe9a8') {
    this.floaters.push({ x, y, text, color, life: 1.5 });
  }

  addScore(points, x, y, label) {
    this.totalScore += points;
    if (label) this.addFloater(x, y, label);
  }

  update(dt, input) {
    this.updateParticles(dt);
    if (this.mode !== 'playing') return;
    const diff = DIFFICULTIES[this.difficulty];
    this.time += dt;

    // --- lantern oil: the clock that punishes wrong turns ---
    this.oil -= diff.oilDrain * (1 + (this.level - 1) * 0.04) * dt;
    if (this.oil <= 0) {
      this.oil = 0;
      this.mode = 'over';
      this.sound.gameOver();
      this.onEvent('game-over');
      return;
    }
    if (this.pulseTimer > 0) this.pulseTimer -= dt;
    if (this.invulnerable > 0) this.invulnerable -= dt;
    if (this.portalCooldown > 0) this.portalCooldown -= dt;
    if (this.lockedHintCooldown > 0) this.lockedHintCooldown -= dt;

    this.updatePlayer(dt, input);
    this.updateSentries(dt);
    this.checkPickups();
    this.markExplored();

    this.breadcrumbTimer -= dt;
    if (this.player.moving && this.breadcrumbTimer <= 0) {
      this.breadcrumbTimer = 0.45;
      this.breadcrumbs.push({ x: this.player.x, y: this.player.y });
      if (this.breadcrumbs.length > 220) this.breadcrumbs.shift();
    }
  }

  updatePlayer(dt, input) {
    const move = input.moveVector();
    let intent = move;
    if (move.active) {
      this.clickPath = null; // manual control cancels click-to-move
    } else if (this.clickPath && this.clickPath.length) {
      const target = this.clickPath[0];
      const dx = target.x - this.player.x;
      const dy = target.y - this.player.y;
      if (Math.hypot(dx, dy) < 7) {
        this.clickPath.shift();
      } else {
        const len = Math.hypot(dx, dy);
        intent = { x: dx / len, y: dy / len, active: true };
      }
    }

    const dashing = input.dashHeld && intent.active && this.stamina > 0.02;
    if (dashing) {
      this.stamina = Math.max(0, this.stamina - dt * 0.55);
      if (Math.random() < 0.35) {
        this.particles.push({
          x: this.player.x, y: this.player.y + 10, vx: -intent.x * 40, vy: 12,
          life: 0.35, maxLife: 0.35, color: '#ffd98a', size: 2.4,
        });
      }
    } else {
      this.stamina = Math.min(1, this.stamina + dt * 0.38);
    }

    const speed = PLAYER_SPEED * (dashing ? DASH_MULTIPLIER : 1);
    const accel = 11; // per-second velocity approach; snappy but smooth
    const targetVx = intent.active ? intent.x * speed : 0;
    const targetVy = intent.active ? intent.y * speed : 0;
    const blend = Math.min(1, accel * dt);
    this.player.vx += (targetVx - this.player.vx) * blend;
    this.player.vy += (targetVy - this.player.vy) * blend;

    const beforeX = this.player.x;
    const beforeY = this.player.y;
    this.moveEntity(this.player, this.player.vx * dt, this.player.vy * dt, PLAYER_RADIUS);
    const moved = Math.hypot(this.player.x - beforeX, this.player.y - beforeY);
    this.distance += moved;
    this.steps = Math.floor(this.distance / (TILE * 0.72));
    this.player.moving = moved > 0.4;
    if (this.player.moving) {
      const prevPhase = this.player.walkPhase;
      this.player.walkPhase += dt * (dashing ? 15 : 10.5);
      if (Math.floor(prevPhase / Math.PI) !== Math.floor(this.player.walkPhase / Math.PI)) {
        this.sound.footstep();
      }
      if (Math.abs(this.player.vx) > 12) this.player.facing = this.player.vx > 0 ? 1 : -1;
    }
  }

  sentryPathTo(sentry, goalCell) {
    const path = bfsPath(this.grid, cellOf(sentry), goalCell);
    sentry.path = path ? path.slice(1).map(cellCenter) : null;
    sentry.pathIndex = 0;
  }

  randomFloorFarFromPlayer(minDist) {
    const dist = bfsDistances(this.grid, cellOf(this.player));
    const options = [];
    for (let y = 0; y < this.data.height; y++) {
      for (let x = 0; x < this.data.width; x++) {
        if (dist[y][x] >= minDist) options.push({ x, y });
      }
    }
    return options.length ? options[Math.floor(this.rng() * options.length)] : cellOf(this.player);
  }

  updateSentries(dt) {
    const diff = DIFFICULTIES[this.difficulty];
    const playerCell = cellOf(this.player);
    const distFromPlayer = bfsDistances(this.grid, playerCell);

    for (const sentry of this.sentries) {
      const sCell = cellOf(sentry);
      const corridorDist = distFromPlayer[sCell.y]?.[sCell.x] ?? 99;
      const seesPlayer = corridorDist <= 5 && this.invulnerable <= 0;
      if (seesPlayer && sentry.mode !== 'chase') {
        sentry.mode = 'chase';
        sentry.alert = 1;
        this.sound.alarm();
        this.addFloater(sentry.x, sentry.y - 36, '!', '#ff7a6b');
      } else if (!seesPlayer && corridorDist > 8) {
        sentry.mode = 'patrol';
      }
      sentry.alert = Math.max(0, sentry.alert - dt * 0.7);

      sentry.repathTimer -= dt;
      const pathDone = !sentry.path || sentry.pathIndex >= sentry.path.length;
      if (sentry.mode === 'chase' && sentry.repathTimer <= 0) {
        this.sentryPathTo(sentry, playerCell);
        sentry.repathTimer = 0.45;
      } else if (sentry.mode === 'patrol' && (pathDone || sentry.repathTimer <= 0)) {
        this.sentryPathTo(sentry, this.randomFloorFarFromPlayer(3));
        sentry.repathTimer = 4 + this.rng() * 3;
      }

      if (sentry.path && sentry.pathIndex < sentry.path.length) {
        const target = sentry.path[sentry.pathIndex];
        const dx = target.x - sentry.x;
        const dy = target.y - sentry.y;
        const len = Math.hypot(dx, dy);
        if (len < 6) {
          sentry.pathIndex += 1;
        } else {
          const speed = diff.sentrySpeed * (sentry.mode === 'chase' ? 1.18 : 0.72)
            * (1 + (this.level - 1) * 0.015);
          this.moveEntity(sentry, (dx / len) * speed * dt, (dy / len) * speed * dt, SENTRY_RADIUS);
          sentry.walkPhase += dt * 8;
        }
      }

      // Capture: +10s on the clock and back to the checkpoint.
      const touchDist = Math.hypot(sentry.x - this.player.x, sentry.y - this.player.y);
      if (touchDist < PLAYER_RADIUS + SENTRY_RADIUS - 2 && this.invulnerable <= 0) {
        this.caughtCount += 1;
        this.time += 10;
        this.oil = Math.max(6, this.oil - 8);
        this.invulnerable = 2.5;
        this.clickPath = null;
        const home = cellCenter(this.checkpoint);
        this.burst(this.player.x, this.player.y, '#ff7a6b', 22, 150);
        this.player.x = home.x;
        this.player.y = home.y;
        this.player.vx = 0;
        this.player.vy = 0;
        this.addFloater(home.x, home.y - 38, 'Caught! +10s', '#ff9a8a');
        this.sound.caught();
        this.onEvent('caught');
      }
    }
  }

  nearCell(cell, slack = 0.62) {
    const c = cellCenter(cell);
    return Math.hypot(this.player.x - c.x, this.player.y - c.y) < TILE * slack;
  }

  checkPickups() {
    const { data } = this;

    if (!this.keyTaken && this.nearCell(data.key)) {
      this.keyTaken = true;
      this.hasKey = true;
      this.checkpoint = { ...data.key };
      const c = cellCenter(data.key);
      this.addScore(SCORE.key, c.x, c.y - 30, `Brass key! +${SCORE.key}`);
      this.burst(c.x, c.y, '#ffc94d', 30, 170);
      this.sound.keyPickup();
      this.onEvent('key');
    }

    for (const gem of data.gems) {
      if (gem.taken || !this.nearCell(gem, 0.55)) continue;
      gem.taken = true;
      this.gemsCollected += 1;
      const c = cellCenter(gem);
      this.addScore(SCORE.gem, c.x, c.y - 26, `+${SCORE.gem}`);
      this.burst(c.x, c.y, this.theme.gem, 16, 120);
      this.sound.gem();
    }

    for (const flask of data.oils) {
      if (flask.taken || !this.nearCell(flask, 0.55)) continue;
      flask.taken = true;
      this.oil = Math.min(100, this.oil + 38);
      const c = cellCenter(flask);
      this.addScore(SCORE.oil, c.x, c.y - 26, 'Oil +38');
      this.burst(c.x, c.y, '#ffb26b', 18, 120);
      this.sound.oil();
    }

    if (data.portals.length === 2 && this.portalCooldown <= 0) {
      for (let i = 0; i < 2; i++) {
        if (!this.nearCell(data.portals[i], 0.45)) continue;
        const dest = cellCenter(data.portals[1 - i]);
        this.burst(this.player.x, this.player.y, '#c4a6ff', 24, 160);
        this.player.x = dest.x;
        this.player.y = dest.y;
        this.clickPath = null;
        this.portalCooldown = 1.4;
        this.addScore(SCORE.portal, dest.x, dest.y - 30, 'Portal!');
        this.burst(dest.x, dest.y, '#c4a6ff', 24, 160);
        this.sound.portal();
        break;
      }
    }

    if (this.nearCell(data.exit, 0.6)) {
      if (this.hasKey) {
        this.clearLevel();
      } else if (this.lockedHintCooldown <= 0) {
        this.lockedHintCooldown = 2.2;
        const c = cellCenter(data.exit);
        this.addFloater(c.x, c.y - 44, 'Locked — find the brass key', '#ffd98a');
        this.sound.locked();
      }
    }
  }

  clearLevel() {
    const oilBonus = Math.round(this.oil) * SCORE.perOilLeft;
    const timeBonus = Math.max(0, Math.round(this.data.parTime - this.time)) * SCORE.perSecondUnderPar;
    this.clearBreakdown = {
      base: SCORE.clearBase,
      oilBonus,
      timeBonus,
      total: SCORE.clearBase + oilBonus + timeBonus,
    };
    this.totalScore += this.clearBreakdown.total;
    this.newBest = this.recordBestTime();
    this.mode = 'clear';
    const c = cellCenter(this.data.exit);
    this.burst(c.x, c.y, '#ffc94d', 46, 230);
    this.burst(this.player.x, this.player.y, '#fff3c4', 30, 180);
    this.sound.unlock();
    this.sound.win();
    this.onEvent('clear');
  }

  updateParticles(dt) {
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy = p.vy * 0.92 - 24 * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const f of this.floaters) {
      f.life -= dt;
      f.y -= 34 * dt;
    }
    this.floaters = this.floaters.filter((f) => f.life > 0);
  }
}
