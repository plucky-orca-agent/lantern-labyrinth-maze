// Canvas rendering: beveled stone maze, lantern light with fog of war,
// explored-memory dimming, hand-drawn keeper/sentries, glowing exit gate,
// particles, and the fill-in minimap.

import { TILE, GOLD, GOLD_DEEP } from './config.js';
import { cellCenter, cellOf } from './game.js';
import { isFloor } from './maze.js';

function tileHash(x, y) {
  let h = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

export function cameraFor(game, viewW, viewH) {
  const worldW = game.data.width * TILE;
  const worldH = game.data.height * TILE;
  let x = game.player.x - viewW / 2;
  let y = game.player.y - viewH / 2;
  x = worldW <= viewW ? (worldW - viewW) / 2 : Math.max(0, Math.min(x, worldW - viewW));
  y = worldH <= viewH ? (worldH - viewH) / 2 : Math.max(0, Math.min(y, worldH - viewH));
  return { x, y };
}

function drawFloor(ctx, game, tx, ty) {
  const { theme } = game;
  const px = tx * TILE;
  const py = ty * TILE;
  ctx.fillStyle = (tx + ty) % 2 === 0 ? theme.floorA : theme.floorB;
  ctx.fillRect(px, py, TILE, TILE);
  ctx.strokeStyle = theme.floorLine;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(px + 0.75, py + 0.75, TILE - 1.5, TILE - 1.5);
  // Deterministic wear: cracks and speckle so floors don't look flat.
  const h = tileHash(tx, ty);
  if (h > 0.62) {
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    const cx = px + 10 + h * 30;
    const cy = py + 12 + ((h * 7) % 1) * 30;
    ctx.moveTo(cx - 9, cy);
    ctx.lineTo(cx, cy + 5);
    ctx.lineTo(cx + 8, cy + 1);
    ctx.stroke();
  }
  if (h < 0.3) {
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    ctx.arc(px + 14 + h * 60, py + 40 - h * 40, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWall(ctx, game, tx, ty) {
  const { theme, grid } = game;
  const px = tx * TILE;
  const py = ty * TILE;
  ctx.fillStyle = theme.wallFace;
  ctx.fillRect(px, py, TILE, TILE);
  // Beveled top face, inset toward the light.
  const inset = 5;
  ctx.fillStyle = theme.wallTop;
  ctx.fillRect(px + inset, py + inset, TILE - inset * 2, TILE - inset * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(px + inset, py + inset, TILE - inset * 2, 5);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(px + inset, py + TILE - inset - 6, TILE - inset * 2, 6);
  // Brick seams.
  ctx.strokeStyle = 'rgba(0,0,0,0.20)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(px + inset, py + TILE / 2);
  ctx.lineTo(px + TILE - inset, py + TILE / 2);
  const seamX = px + ((tx + ty) % 2 === 0 ? TILE * 0.34 : TILE * 0.66);
  ctx.moveTo(seamX, py + inset);
  ctx.lineTo(seamX, py + TILE / 2);
  ctx.moveTo(px + TILE - (seamX - px), py + TILE / 2);
  ctx.lineTo(px + TILE - (seamX - px), py + TILE - inset);
  ctx.stroke();
  // Bright rim where the wall meets a corridor — reads as carved stone.
  ctx.strokeStyle = theme.wallEdge;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  if (isFloor(grid, tx, ty - 1)) { ctx.moveTo(px, py + 1.2); ctx.lineTo(px + TILE, py + 1.2); }
  if (isFloor(grid, tx, ty + 1)) { ctx.moveTo(px, py + TILE - 1.2); ctx.lineTo(px + TILE, py + TILE - 1.2); }
  if (isFloor(grid, tx - 1, ty)) { ctx.moveTo(px + 1.2, py); ctx.lineTo(px + 1.2, py + TILE); }
  if (isFloor(grid, tx + 1, ty)) { ctx.moveTo(px + TILE - 1.2, py); ctx.lineTo(px + TILE - 1.2, py + TILE); }
  ctx.stroke();
}

function drawExitGate(ctx, game, now) {
  const c = cellCenter(game.data.exit);
  const pulse = 0.5 + 0.5 * Math.sin(now * 3.2);
  const glow = ctx.createRadialGradient(c.x, c.y, 4, c.x, c.y, TILE * 1.7);
  glow.addColorStop(0, `rgba(255,201,77,${0.5 + pulse * 0.22})`);
  glow.addColorStop(1, 'rgba(255,201,77,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(c.x - TILE * 1.7, c.y - TILE * 1.7, TILE * 3.4, TILE * 3.4);

  // Stone arch with a golden door; bars vanish once the key is held.
  const w = TILE * 0.78;
  const h = TILE * 0.92;
  const x = c.x - w / 2;
  const y = c.y - h / 2;
  ctx.fillStyle = '#4a3820';
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + h * 0.32);
  ctx.quadraticCurveTo(c.x, y - h * 0.14, x + w, y + h * 0.32);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fill();
  const doorGrad = ctx.createLinearGradient(x, y, x, y + h);
  doorGrad.addColorStop(0, '#ffe9a8');
  doorGrad.addColorStop(0.55, GOLD);
  doorGrad.addColorStop(1, GOLD_DEEP);
  ctx.fillStyle = doorGrad;
  const dw = w * 0.76;
  const dx = c.x - dw / 2;
  ctx.beginPath();
  ctx.moveTo(dx, y + h);
  ctx.lineTo(dx, y + h * 0.36);
  ctx.quadraticCurveTo(c.x, y + h * 0.02, dx + dw, y + h * 0.36);
  ctx.lineTo(dx + dw, y + h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(122,72,8,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(c.x, y + h * 0.18);
  ctx.lineTo(c.x, y + h);
  ctx.stroke();
  if (!game.hasKey) {
    ctx.strokeStyle = '#5b4322';
    ctx.lineWidth = 4;
    for (const off of [-0.24, 0, 0.24]) {
      ctx.beginPath();
      ctx.moveTo(c.x + off * w, y + h * 0.3);
      ctx.lineTo(c.x + off * w, y + h);
      ctx.stroke();
    }
    // Padlock.
    ctx.fillStyle = '#7a5210';
    ctx.fillRect(c.x - 8, c.y + 2, 16, 14);
    ctx.strokeStyle = '#7a5210';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.arc(c.x, c.y + 2, 6.5, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.arc(c.x, c.y + 9, 2.6, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(c.x, c.y + 4, 4.5 + pulse * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // EXIT label on a dark plaque.
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const labelW = ctx.measureText('EXIT').width + 16;
  ctx.fillStyle = 'rgba(20,12,2,0.88)';
  ctx.beginPath();
  ctx.roundRect(c.x - labelW / 2, y - 24, labelW, 20, 6);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = '#ffe9a8';
  ctx.fillText('EXIT', c.x, y - 13.5);
}

function drawKey(ctx, game, now) {
  if (game.keyTaken) return;
  const c = cellCenter(game.data.key);
  const bob = Math.sin(now * 3.4) * 3.5;
  const glow = ctx.createRadialGradient(c.x, c.y + bob, 2, c.x, c.y + bob, 40);
  glow.addColorStop(0, 'rgba(255,201,77,0.55)');
  glow.addColorStop(1, 'rgba(255,201,77,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(c.x - 40, c.y + bob - 40, 80, 80);
  ctx.save();
  ctx.translate(c.x, c.y + bob);
  ctx.rotate(-0.5 + Math.sin(now * 2.2) * 0.12);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(-9, 0, 8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-2, 0);
  ctx.lineTo(19, 0);
  ctx.moveTo(12, 0);
  ctx.lineTo(12, 8);
  ctx.moveTo(19, 0);
  ctx.lineTo(19, 10);
  ctx.stroke();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.arc(-9, -3, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawGem(ctx, game, gem, now) {
  const c = cellCenter(gem);
  const bob = Math.sin(now * 2.8 + gem.x * 1.7 + gem.y) * 3;
  ctx.save();
  ctx.translate(c.x, c.y + bob);
  const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 30);
  glow.addColorStop(0, 'rgba(255,255,255,0.35)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-30, -30, 60, 60);
  ctx.fillStyle = game.theme.gem;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(9, -2);
  ctx.lineTo(0, 14);
  ctx.lineTo(-9, -2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-9, -2);
  ctx.lineTo(9, -2);
  ctx.moveTo(0, -13);
  ctx.lineTo(0, 14);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.stroke();
  ctx.restore();
}

function drawOilFlask(ctx, flask, now) {
  const c = cellCenter(flask);
  const bob = Math.sin(now * 2.4 + flask.x + flask.y * 2.1) * 2.4;
  ctx.save();
  ctx.translate(c.x, c.y + bob);
  const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 28);
  glow.addColorStop(0, 'rgba(255,178,107,0.5)');
  glow.addColorStop(1, 'rgba(255,178,107,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-28, -28, 56, 56);
  ctx.fillStyle = '#8a5a24';
  ctx.beginPath();
  ctx.roundRect(-8, -4, 16, 17, 5);
  ctx.fill();
  ctx.fillStyle = '#ffb26b';
  ctx.beginPath();
  ctx.roundRect(-6, 2, 12, 9, 3);
  ctx.fill();
  ctx.fillStyle = '#5b3c16';
  ctx.fillRect(-3.5, -11, 7, 8);
  ctx.fillStyle = '#ffd98a';
  ctx.fillRect(-4.5, -13, 9, 3.4);
  ctx.restore();
}

function drawPortal(ctx, cell, now, hueShift) {
  const c = cellCenter(cell);
  ctx.save();
  ctx.translate(c.x, c.y);
  for (let ring = 0; ring < 3; ring++) {
    const r = 19 - ring * 5.5 + Math.sin(now * 3 + ring) * 1.6;
    ctx.strokeStyle = ring === 1 ? 'rgba(196,166,255,0.95)' : 'rgba(139,92,246,0.75)';
    ctx.lineWidth = 3.2 - ring * 0.6;
    ctx.beginPath();
    const start = now * (1.4 + ring * 0.7) * (ring % 2 ? -1 : 1) + hueShift;
    ctx.arc(0, 0, r, start, start + Math.PI * 1.45);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(196,166,255,0.30)';
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawKeeper(ctx, game, now) {
  const p = game.player;
  const blink = game.invulnerable > 0 && Math.floor(now * 9) % 2 === 0;
  ctx.save();
  ctx.translate(p.x, p.y);
  if (blink) ctx.globalAlpha = 0.35;
  // Soft shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 17, 14, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  const bob = p.moving ? Math.abs(Math.sin(p.walkPhase)) * 2.6 : Math.sin(now * 2) * 0.8;
  ctx.translate(0, -bob);
  ctx.scale(p.facing, 1);
  // Cloak.
  const cloakGrad = ctx.createLinearGradient(0, -18, 0, 18);
  cloakGrad.addColorStop(0, '#3d6e8f');
  cloakGrad.addColorStop(1, '#22465e');
  ctx.fillStyle = cloakGrad;
  ctx.beginPath();
  ctx.moveTo(-11, 17);
  ctx.quadraticCurveTo(-14, -4, -7, -14);
  ctx.quadraticCurveTo(0, -20, 7, -14);
  ctx.quadraticCurveTo(14, -4, 11, 17);
  ctx.quadraticCurveTo(0, 12, -11, 17);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,24,36,0.8)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Hood and face in shadow, eyes catching lantern light.
  ctx.fillStyle = '#2c5570';
  ctx.beginPath();
  ctx.arc(1, -13, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#101c26';
  ctx.beginPath();
  ctx.arc(3, -12, 6.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath();
  ctx.arc(5.4, -13, 1.5, 0, Math.PI * 2);
  ctx.arc(1.2, -13, 1.3, 0, Math.PI * 2);
  ctx.fill();
  // Scarf.
  ctx.fillStyle = '#c65b3f';
  ctx.beginPath();
  ctx.roundRect(-6, -6.5, 14, 5, 2.5);
  ctx.fill();
  // Arm + lantern, swinging as the keeper walks.
  const swing = p.moving ? Math.sin(p.walkPhase) * 0.35 : Math.sin(now * 1.8) * 0.08;
  ctx.save();
  ctx.translate(8, -2);
  ctx.rotate(swing);
  ctx.strokeStyle = '#2c5570';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(9, 6);
  ctx.stroke();
  ctx.translate(11, 8);
  const flame = 0.75 + 0.25 * Math.sin(now * 11) * Math.sin(now * 5.3);
  const glow = ctx.createRadialGradient(0, 2, 1, 0, 2, 30);
  glow.addColorStop(0, `rgba(255,214,120,${0.75 * flame})`);
  glow.addColorStop(1, 'rgba(255,180,60,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-30, -28, 60, 60);
  ctx.strokeStyle = '#3a2c14';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -4);
  ctx.lineTo(0, -1);
  ctx.stroke();
  ctx.fillStyle = '#4a3820';
  ctx.beginPath();
  ctx.roundRect(-5.5, -1, 11, 13, 2.5);
  ctx.fill();
  ctx.fillStyle = `rgba(255,${190 + Math.floor(flame * 40)},90,1)`;
  ctx.beginPath();
  ctx.roundRect(-3.6, 1.4, 7.2, 8.4, 2);
  ctx.fill();
  ctx.fillStyle = '#fff6d8';
  ctx.beginPath();
  ctx.ellipse(0, 5.4, 1.9, 3 * flame + 0.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.restore();
}

function drawSentry(ctx, sentry, now) {
  ctx.save();
  ctx.translate(sentry.x, sentry.y);
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(0, 17, 14, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  const bob = Math.abs(Math.sin(sentry.walkPhase)) * 2.2;
  ctx.translate(0, -bob);
  const chasing = sentry.mode === 'chase';
  // Tattered dark robe.
  const grad = ctx.createLinearGradient(0, -18, 0, 18);
  grad.addColorStop(0, chasing ? '#6e2430' : '#3c2a4a');
  grad.addColorStop(1, '#191021');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-12, 17);
  ctx.lineTo(-8, 12);
  ctx.lineTo(-4, 17);
  ctx.lineTo(0, 12);
  ctx.lineTo(4, 17);
  ctx.lineTo(8, 12);
  ctx.lineTo(12, 17);
  ctx.quadraticCurveTo(14, -6, 7, -15);
  ctx.quadraticCurveTo(0, -21, -7, -15);
  ctx.quadraticCurveTo(-14, -6, -12, 17);
  ctx.closePath();
  ctx.fill();
  // Pale mask with glowing eyes.
  ctx.fillStyle = '#e8e2d4';
  ctx.beginPath();
  ctx.ellipse(0, -12, 6.8, 8.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = chasing ? '#ff3b30' : '#ffb020';
  const eyeGlow = chasing ? 2.3 : 1.7;
  ctx.beginPath();
  ctx.arc(-2.8, -13.5, eyeGlow, 0, Math.PI * 2);
  ctx.arc(2.8, -13.5, eyeGlow, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,30,20,0.7)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-2.6, -7.5);
  ctx.lineTo(2.6, -7.5);
  ctx.stroke();
  // Brass lantern-pole the sentry carries (red when hunting).
  ctx.strokeStyle = '#2a1c10';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(11, 14);
  ctx.lineTo(13, -16);
  ctx.stroke();
  ctx.fillStyle = chasing ? '#ff5a4d' : '#ffb020';
  ctx.beginPath();
  ctx.arc(13, -19, 4 + Math.sin(now * 7 + sentry.walkPhase) * 0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawDirectionPings(ctx, game, now) {
  if (game.pulseTimer <= 0) return;
  const targets = [];
  if (!game.keyTaken) targets.push({ cell: game.data.key, color: GOLD, label: 'KEY' });
  targets.push({ cell: game.data.exit, color: '#7fe3c3', label: 'EXIT' });
  const p = game.player;
  for (const target of targets) {
    const c = cellCenter(target.cell);
    const angle = Math.atan2(c.y - p.y, c.x - p.x);
    const dist = TILE * 1.35 + Math.sin(now * 6) * 4;
    const x = p.x + Math.cos(angle) * dist;
    const y = p.y + Math.sin(angle) * dist;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = target.color;
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-6, -8);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-6, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.font = '800 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = target.color;
    ctx.fillText(target.label, x, y - 16);
  }
}

export function drawWorld(ctx, game, viewW, viewH, now) {
  const cam = cameraFor(game, viewW, viewH);
  const { theme } = game;
  ctx.fillStyle = `rgb(${theme.fog})`;
  ctx.fillRect(0, 0, viewW, viewH);

  ctx.save();
  ctx.translate(-cam.x, -cam.y);

  const minTx = Math.max(0, Math.floor(cam.x / TILE));
  const maxTx = Math.min(game.data.width - 1, Math.floor((cam.x + viewW) / TILE));
  const minTy = Math.max(0, Math.floor(cam.y / TILE));
  const maxTy = Math.min(game.data.height - 1, Math.floor((cam.y + viewH) / TILE));

  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (game.grid[ty][tx] === 0) drawFloor(ctx, game, tx, ty);
    }
  }
  // Start marker: a worn rug ring where the keeper entered.
  const startC = cellCenter(game.data.start);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(startC.x, startC.y, 17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillText('START', startC.x, startC.y + 30);

  // Breadcrumb trail of where the keeper has walked.
  for (let i = 0; i < game.breadcrumbs.length; i++) {
    const b = game.breadcrumbs[i];
    const fade = 0.1 + 0.3 * (i / Math.max(1, game.breadcrumbs.length));
    ctx.fillStyle = `rgba(255,233,168,${fade})`;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Click-to-move path preview.
  if (game.clickPath && game.clickPath.length) {
    ctx.strokeStyle = 'rgba(255,233,168,0.65)';
    ctx.lineWidth = 3;
    ctx.setLineDash([2, 9]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(game.player.x, game.player.y);
    for (const point of game.clickPath) ctx.lineTo(point.x, point.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  game.data.portals.forEach((cell, i) => drawPortal(ctx, cell, now, i * 2.1));
  for (const gem of game.data.gems) if (!gem.taken) drawGem(ctx, game, gem, now);
  for (const flask of game.data.oils) if (!flask.taken) drawOilFlask(ctx, flask, now);
  drawKey(ctx, game, now);
  drawExitGate(ctx, game, now);
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (game.grid[ty][tx] === 1) drawWall(ctx, game, tx, ty);
    }
  }
  for (const sentry of game.sentries) drawSentry(ctx, sentry, now);

  // --- Fog of war: darkness per tile, explored cells stay dimly visible ---
  const lightCells = game.lightRadius;
  const pc = cellOf(game.player);
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      const d = Math.hypot(tx + 0.5 - (game.player.x / TILE), ty + 0.5 - (game.player.y / TILE));
      let alpha;
      if (d < lightCells * 0.55) alpha = 0;
      else if (d < lightCells) alpha = ((d - lightCells * 0.55) / (lightCells * 0.45)) * 0.68;
      else alpha = game.isExplored(tx, ty) ? 0.40 : 0.90;
      if (alpha > 0.01) {
        ctx.fillStyle = `rgba(${theme.fog},${alpha})`;
        ctx.fillRect(tx * TILE - 0.5, ty * TILE - 0.5, TILE + 1, TILE + 1);
      }
    }
  }
  void pc;

  // Lantern glow that always pierces the fog around the keeper.
  const glowR = lightCells * TILE * 0.92;
  const flicker = 1 + Math.sin(now * 9.3) * 0.02 + Math.sin(now * 23.7) * 0.012;
  const glow = ctx.createRadialGradient(game.player.x, game.player.y, 8, game.player.x, game.player.y, glowR * flicker);
  glow.addColorStop(0, 'rgba(255,214,120,0.30)');
  glow.addColorStop(0.55, 'rgba(255,190,90,0.12)');
  glow.addColorStop(1, 'rgba(255,180,60,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(game.player.x - glowR, game.player.y - glowR, glowR * 2, glowR * 2);

  // Exit beacon pierces darkness once discovered, so the goal stays findable.
  if (game.isExplored(game.data.exit.x, game.data.exit.y)) {
    drawExitGate(ctx, game, now);
  }
  if (!game.keyTaken && game.isExplored(game.data.key.x, game.data.key.y)) {
    drawKey(ctx, game, now);
  }

  drawKeeper(ctx, game, now);
  drawDirectionPings(ctx, game, now);

  for (const p of game.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.font = '800 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const f of game.floaters) {
    ctx.globalAlpha = Math.min(1, f.life);
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.lineWidth = 4;
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // Vignette.
  const vignette = ctx.createRadialGradient(viewW / 2, viewH / 2, Math.min(viewW, viewH) * 0.42, viewW / 2, viewH / 2, Math.max(viewW, viewH) * 0.78);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, viewW, viewH);
}

export function drawMinimap(ctx, game, size) {
  const { data, theme } = game;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(6,14,16,0.92)';
  ctx.beginPath();
  ctx.roundRect(0, 0, size, size, 10);
  ctx.fill();
  const pad = 7;
  const cell = Math.min((size - pad * 2) / data.width, (size - pad * 2) / data.height);
  const ox = (size - cell * data.width) / 2;
  const oy = (size - cell * data.height) / 2;
  for (let y = 0; y < data.height; y++) {
    for (let x = 0; x < data.width; x++) {
      if (!game.isExplored(x, y)) continue;
      ctx.fillStyle = game.grid[y][x] === 1 ? theme.wallFace : theme.accent;
      ctx.globalAlpha = game.grid[y][x] === 1 ? 0.85 : 0.5;
      ctx.fillRect(ox + x * cell, oy + y * cell, Math.max(1, cell - 0.4), Math.max(1, cell - 0.4));
    }
  }
  ctx.globalAlpha = 1;
  const dot = (cellPos, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + (cellPos.x + 0.5) * cell, oy + (cellPos.y + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const gem of data.gems) {
    if (!gem.taken && game.isExplored(gem.x, gem.y)) dot(gem, theme.gem, 2.2);
  }
  for (const flask of data.oils) {
    if (!flask.taken && game.isExplored(flask.x, flask.y)) dot(flask, '#ffb26b', 2.4);
  }
  for (const portal of data.portals) {
    if (game.isExplored(portal.x, portal.y)) dot(portal, '#c4a6ff', 2.8);
  }
  if (!game.keyTaken && game.isExplored(data.key.x, data.key.y)) dot(data.key, GOLD, 3.6);
  if (game.isExplored(data.exit.x, data.exit.y)) {
    dot(data.exit, GOLD, 4.2);
    ctx.strokeStyle = '#fff3c4';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(ox + (data.exit.x + 0.5) * cell, oy + (data.exit.y + 0.5) * cell, 6, 0, Math.PI * 2);
    ctx.stroke();
  }
  const pc = cellOf(game.player);
  dot(pc, '#ffffff', 3.8);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(ox + (pc.x + 0.5) * cell, oy + (pc.y + 0.5) * cell, 5.6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = '800 10px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText('MAP', 9, 15);
}
