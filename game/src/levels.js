// Level scaling and entity placement. Everything is placed by corridor
// (BFS) distance so the key is never trivially next to the start, the exit
// is a real journey, and loot rewards detours off the main route.

import { DIFFICULTIES, themeForLevel } from './config.js';
import { makeRng, generateMaze, bfsDistances, floorCells, farthestCell } from './maze.js';

export function levelSpec(level, difficultyKey) {
  const diff = DIFFICULTIES[difficultyKey];
  const capped = Math.min(level, 9);
  const extra = Math.max(0, level - 9); // endless scaling past level 9
  const width = 17 + capped * 2 + Math.min(extra, 10) + diff.sizeBonus;
  const height = 13 + Math.round(capped * 1.5) + Math.min(extra, 8) + Math.round(diff.sizeBonus * 0.7);
  return {
    level,
    width: Math.max(13, width),
    height: Math.max(11, height),
    sentries: Math.max(0, Math.floor((level - 1) / 2) + (level >= 3 ? 1 : 0) + diff.sentryBonus),
    gems: 5 + capped,
    oils: 2 + Math.floor(capped / 3),
    portals: level >= 2,
    lightRadius: Math.max(3.1, 4.6 - capped * 0.13 + diff.lightBonus),
    theme: themeForLevel(level),
  };
}

function pickSpread(cells, count, rng, minGap) {
  const shuffled = [...cells].sort(() => rng() - 0.5);
  const picked = [];
  for (const cell of shuffled) {
    if (picked.length >= count) break;
    if (picked.every((p) => Math.abs(p.x - cell.x) + Math.abs(p.y - cell.y) >= minGap)) {
      picked.push(cell);
    }
  }
  // Top up if the gap rule was too strict for a small maze.
  for (const cell of shuffled) {
    if (picked.length >= count) break;
    if (!picked.includes(cell)) picked.push(cell);
  }
  return picked;
}

export function buildLevel(level, difficultyKey, seed) {
  const spec = levelSpec(level, difficultyKey);
  const rng = makeRng(seed ^ (level * 0x85ebca6b));
  const { grid, width, height } = generateMaze(spec.width, spec.height, rng, 0.14 + Math.min(level, 9) * 0.012);

  const start = { x: 1, y: 1 };
  const distFromStart = bfsDistances(grid, start);

  // Exit: among the farthest cells from the start. Key: far from the start
  // but in a different direction from the exit, so the route bends.
  const exitPick = farthestCell(grid, start, rng, 4);
  const exit = exitPick.cell;
  const distFromExit = bfsDistances(grid, exit);

  const floors = floorCells(grid);
  const keyCandidates = floors.filter((c) => {
    const dStart = distFromStart[c.y][c.x];
    const dExit = distFromExit[c.y][c.x];
    return dStart >= exitPick.distance * 0.45 && dExit >= exitPick.distance * 0.4;
  });
  const keyPool = keyCandidates.length ? keyCandidates : floors;
  const key = keyPool[Math.floor(rng() * keyPool.length)];

  const reserved = new Set([start, exit, key].map((c) => `${c.x},${c.y}`));
  const free = (c) => !reserved.has(`${c.x},${c.y}`) && distFromStart[c.y][c.x] > 2;
  const reserve = (cells) => cells.forEach((c) => reserved.add(`${c.x},${c.y}`));

  const gems = pickSpread(floors.filter(free), spec.gems, rng, 4)
    .map((c) => ({ ...c, taken: false }));
  reserve(gems);

  const oils = pickSpread(floors.filter(free), spec.oils, rng, 6)
    .map((c) => ({ ...c, taken: false }));
  reserve(oils);

  // Portal pair: one near-ish the start half, one deep in the maze.
  let portals = [];
  if (spec.portals) {
    const nearPool = floors.filter((c) => free(c)
      && distFromStart[c.y][c.x] >= 5
      && distFromStart[c.y][c.x] <= exitPick.distance * 0.5);
    const farPool = floors.filter((c) => free(c)
      && distFromStart[c.y][c.x] >= exitPick.distance * 0.65);
    if (nearPool.length && farPool.length) {
      const a = nearPool[Math.floor(rng() * nearPool.length)];
      const b = farPool[Math.floor(rng() * farPool.length)];
      portals = [{ ...a }, { ...b }];
      reserve(portals);
    }
  }

  // Sentries spawn away from the start so the opening seconds are safe.
  const sentryPool = floors.filter((c) => free(c) && distFromStart[c.y][c.x] >= 9);
  const sentrySpawns = pickSpread(sentryPool.length ? sentryPool : floors.filter(free), spec.sentries, rng, 7);

  // Par time: corridor route start -> key -> exit at a brisk walking pace.
  const routeCells = distFromStart[key.y][key.x] + distFromExit[key.y][key.x];
  const parTime = Math.round(routeCells * 1.35 + 20);

  return {
    spec, grid, width, height, start, exit, key,
    gems, oils, portals, sentrySpawns, parTime,
    routeCells,
  };
}
