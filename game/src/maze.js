// Maze generation and pathfinding. Three generators (recursive backtracker,
// Kruskal, Prim) give each depth a different texture; braiding then knocks
// out a share of dead ends so chases have loops to escape through.

export const WALL = 1;
export const FLOOR = 0;

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function blank(w, h) {
  return Array.from({ length: h }, () => new Array(w).fill(WALL));
}

function carveBacktracker(grid, w, h, rng) {
  const stack = [[1, 1]];
  grid[1][1] = FLOOR;
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const options = DIRS
      .map(([dx, dy]) => [x + dx * 2, y + dy * 2, x + dx, y + dy])
      .filter(([nx, ny]) => nx > 0 && ny > 0 && nx < w - 1 && ny < h - 1 && grid[ny][nx] === WALL);
    if (!options.length) { stack.pop(); continue; }
    const [nx, ny, mx, my] = rng.pick(options);
    grid[my][mx] = FLOOR;
    grid[ny][nx] = FLOOR;
    stack.push([nx, ny]);
  }
}

function carveKruskal(grid, w, h, rng) {
  const parent = new Map();
  const key = (x, y) => y * w + x;
  const find = (k) => {
    let root = k;
    while (parent.get(root) !== root) root = parent.get(root);
    while (parent.get(k) !== root) { const next = parent.get(k); parent.set(k, root); k = next; }
    return root;
  };
  const edges = [];
  for (let y = 1; y < h - 1; y += 2) {
    for (let x = 1; x < w - 1; x += 2) {
      grid[y][x] = FLOOR;
      parent.set(key(x, y), key(x, y));
      if (x + 2 < w - 1) edges.push([x, y, x + 2, y]);
      if (y + 2 < h - 1) edges.push([x, y, x, y + 2]);
    }
  }
  rng.shuffle(edges);
  for (const [x1, y1, x2, y2] of edges) {
    const a = find(key(x1, y1));
    const b = find(key(x2, y2));
    if (a === b) continue;
    parent.set(a, b);
    grid[(y1 + y2) / 2][(x1 + x2) / 2] = FLOOR;
  }
}

function carvePrim(grid, w, h, rng) {
  grid[1][1] = FLOOR;
  const frontier = [];
  const addFrontier = (x, y) => {
    for (const [dx, dy] of DIRS) {
      const nx = x + dx * 2, ny = y + dy * 2;
      if (nx > 0 && ny > 0 && nx < w - 1 && ny < h - 1 && grid[ny][nx] === WALL) {
        frontier.push([nx, ny, x + dx, y + dy]);
      }
    }
  };
  addFrontier(1, 1);
  while (frontier.length) {
    const i = Math.floor(rng.next() * frontier.length);
    const [nx, ny, mx, my] = frontier.splice(i, 1)[0];
    if (grid[ny][nx] === FLOOR) continue;
    grid[ny][nx] = FLOOR;
    grid[my][mx] = FLOOR;
    addFrontier(nx, ny);
  }
}

// Knock through walls at dead ends so the maze has loops: a perfect maze is
// a puzzle, a braided maze is a place you can be chased around.
function braid(grid, w, h, rng, amount) {
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (grid[y][x] !== FLOOR) continue;
      const open = DIRS.filter(([dx, dy]) => grid[y + dy][x + dx] === FLOOR);
      if (open.length !== 1 || !rng.chance(amount)) continue;
      const closed = DIRS.filter(([dx, dy]) => {
        const nx = x + dx * 2, ny = y + dy * 2;
        return nx > 0 && ny > 0 && nx < w - 1 && ny < h - 1
          && grid[y + dy][x + dx] === WALL && grid[ny][nx] === FLOOR;
      });
      if (closed.length) {
        const [dx, dy] = rng.pick(closed);
        grid[y + dy][x + dx] = FLOOR;
      }
    }
  }
}

export function generateMaze(w, h, algo, braidAmount, rng) {
  const grid = blank(w, h);
  if (algo === 'kruskal') carveKruskal(grid, w, h, rng);
  else if (algo === 'prim') carvePrim(grid, w, h, rng);
  else carveBacktracker(grid, w, h, rng);
  braid(grid, w, h, rng, braidAmount);
  return grid;
}

export function floorTiles(grid) {
  const out = [];
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[0].length; x++) if (grid[y][x] === FLOOR) out.push([x, y]);
  }
  return out;
}

export function deadEnds(grid) {
  return floorTiles(grid).filter(([x, y]) =>
    DIRS.filter(([dx, dy]) => grid[y + dy]?.[x + dx] === FLOOR).length === 1);
}

// Breadth-first distances over passable tiles; `blocked` is a Set of "x,y"
// strings for doors and gates that currently refuse passage.
export function bfsDistances(grid, sx, sy, blocked = new Set()) {
  const h = grid.length, w = grid[0].length;
  const dist = Array.from({ length: h }, () => new Array(w).fill(Infinity));
  if (grid[sy]?.[sx] !== FLOOR) return dist;
  dist[sy][sx] = 0;
  const queue = [[sx, sy]];
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (grid[ny][nx] !== FLOOR || dist[ny][nx] !== Infinity) continue;
      if (blocked.has(`${nx},${ny}`)) continue;
      dist[ny][nx] = dist[y][x] + 1;
      queue.push([nx, ny]);
    }
  }
  return dist;
}

// Shortest tile path from (sx,sy) to (tx,ty), or null when sealed off.
export function bfsPath(grid, sx, sy, tx, ty, blocked = new Set()) {
  const dist = bfsDistances(grid, tx, ty, blocked);
  if (!Number.isFinite(dist[sy]?.[sx])) return null;
  const path = [[sx, sy]];
  let x = sx, y = sy;
  while (x !== tx || y !== ty) {
    let best = null, bestDist = dist[y][x];
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (dist[ny]?.[nx] < bestDist) { bestDist = dist[ny][nx]; best = [nx, ny]; }
    }
    if (!best) return null;
    [x, y] = best;
    path.push([x, y]);
  }
  return path;
}

export function farthestTile(grid, sx, sy, blocked = new Set()) {
  const dist = bfsDistances(grid, sx, sy, blocked);
  let best = [sx, sy], bestDist = -1;
  for (const [x, y] of floorTiles(grid)) {
    if (dist[y][x] > bestDist && Number.isFinite(dist[y][x])) { bestDist = dist[y][x]; best = [x, y]; }
  }
  return { tile: best, distance: bestDist, dist };
}
