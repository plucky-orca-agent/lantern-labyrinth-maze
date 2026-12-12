// Seeded RNG, procedural maze generation, and BFS pathfinding.
// Grid convention: 1 = wall, 0 = floor. Mazes are carved on odd coordinates
// with a recursive backtracker, then "braided" by knocking out some walls
// so corridors loop — dead ends become choices instead of traps.

export function makeRng(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  return function rng() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const DIRS = [
  { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 },
];

export function generateMaze(width, height, rng, braidChance = 0.16) {
  const w = width % 2 === 0 ? width + 1 : width;
  const h = height % 2 === 0 ? height + 1 : height;
  const grid = Array.from({ length: h }, () => new Array(w).fill(1));

  // Recursive backtracker (iterative) over the odd-coordinate lattice.
  const stack = [{ x: 1, y: 1 }];
  grid[1][1] = 0;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = [];
    for (const d of DIRS) {
      const nx = cur.x + d.x * 2;
      const ny = cur.y + d.y * 2;
      if (nx > 0 && ny > 0 && nx < w - 1 && ny < h - 1 && grid[ny][nx] === 1) {
        options.push({ nx, ny, wx: cur.x + d.x, wy: cur.y + d.y });
      }
    }
    if (!options.length) {
      stack.pop();
      continue;
    }
    const pick = options[Math.floor(rng() * options.length)];
    grid[pick.wy][pick.wx] = 0;
    grid[pick.ny][pick.nx] = 0;
    stack.push({ x: pick.nx, y: pick.ny });
  }

  // Braid: open extra walls between two floors to create loops and shortcuts.
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (grid[y][x] !== 1) continue;
      const horizontal = grid[y][x - 1] === 0 && grid[y][x + 1] === 0;
      const vertical = grid[y - 1][x] === 0 && grid[y + 1][x] === 0;
      if ((horizontal || vertical) && rng() < braidChance) grid[y][x] = 0;
    }
  }

  return { grid, width: w, height: h };
}

export function isFloor(grid, x, y) {
  return y >= 0 && y < grid.length && x >= 0 && x < grid[0].length && grid[y][x] === 0;
}

export function floorCells(grid) {
  const cells = [];
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[0].length; x++) {
      if (grid[y][x] === 0) cells.push({ x, y });
    }
  }
  return cells;
}

// Breadth-first distances from a cell to every reachable floor cell.
// Returns a 2D array; unreachable / wall cells are -1.
export function bfsDistances(grid, start) {
  const h = grid.length;
  const w = grid[0].length;
  const dist = Array.from({ length: h }, () => new Array(w).fill(-1));
  if (!isFloor(grid, start.x, start.y)) return dist;
  const queue = [start];
  dist[start.y][start.x] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    for (const d of DIRS) {
      const nx = cur.x + d.x;
      const ny = cur.y + d.y;
      if (isFloor(grid, nx, ny) && dist[ny][nx] === -1) {
        dist[ny][nx] = dist[cur.y][cur.x] + 1;
        queue.push({ x: nx, y: ny });
      }
    }
  }
  return dist;
}

// Shortest cell path from start to goal (inclusive), or null if unreachable.
export function bfsPath(grid, start, goal) {
  if (!isFloor(grid, start.x, start.y) || !isFloor(grid, goal.x, goal.y)) return null;
  const h = grid.length;
  const w = grid[0].length;
  const prev = Array.from({ length: h }, () => new Array(w).fill(null));
  const seen = Array.from({ length: h }, () => new Array(w).fill(false));
  const queue = [start];
  seen[start.y][start.x] = true;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    if (cur.x === goal.x && cur.y === goal.y) break;
    for (const d of DIRS) {
      const nx = cur.x + d.x;
      const ny = cur.y + d.y;
      if (isFloor(grid, nx, ny) && !seen[ny][nx]) {
        seen[ny][nx] = true;
        prev[ny][nx] = cur;
        queue.push({ x: nx, y: ny });
      }
    }
  }
  if (!seen[goal.y][goal.x]) return null;
  const path = [];
  let cur = goal;
  while (cur) {
    path.push({ x: cur.x, y: cur.y });
    if (cur.x === start.x && cur.y === start.y) break;
    cur = prev[cur.y][cur.x];
  }
  path.reverse();
  return path;
}

// The reachable floor cell farthest (by corridor distance) from `from`.
export function farthestCell(grid, from, rng, jitter = 0) {
  const dist = bfsDistances(grid, from);
  let best = from;
  let bestScore = -1;
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[0].length; x++) {
      if (dist[y][x] < 0) continue;
      const score = dist[y][x] + (jitter ? rng() * jitter : 0);
      if (score > bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
  }
  return { cell: best, distance: dist[best.y][best.x] };
}
