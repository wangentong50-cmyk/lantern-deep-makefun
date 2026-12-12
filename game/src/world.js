// World state and simulation for Lantern Deep: depth generation with keys
// and locked doors placed so the maze is always solvable in order, loot and
// traps scattered into dead ends, five hunter AIs, lantern oil, flares,
// bombs, teleporters, pressure plates, cracked walls, scoring, perks,
// achievements and the localStorage save.

import { DEPTHS, FOES, LOOT, PERKS, ACHIEVEMENTS, DIFFICULTIES } from './config.js';
import { generateMaze, bfsDistances, bfsPath, farthestTile, deadEnds, floorTiles, WALL, FLOOR } from './maze.js';
import { Rng, dailySeed } from './random.js';

const SAVE_KEY = 'lantern-deep-save-v1';
const KEY_KINDS = [
  { id: 'bronze', label: 'Bronze Key', color: '#e0a458' },
  { id: 'silver', label: 'Silver Key', color: '#d7e3ee' },
];

export function loadSave() {
  const fallback = { unlocked: 1, best: {}, achievements: [], settings: { difficulty: 'normal', muted: false, shake: true }, totalScore: 0, runs: 0 };
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) };
  } catch { return fallback; }
}

export function storeSave(save) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ }
}

export class World {
  constructor(sound) {
    this.sound = sound;
    this.save = loadSave();
    this.screen = 'title'; // title | play | pause | help | map | perk | cleared | dead | victory
    this.depthIndex = 0;
    this.seedLabel = '';
    this.daily = false;
    this.perks = new Set();
    this.toasts = [];
    this.particles = [];
    this.floaters = [];
    this.time = 0;
    this.shake = 0;
    this.flash = 0;
    this.buildDepth(0, 'lantern-deep-title');
    this.screen = 'title';
  }

  get cfg() { return DEPTHS[this.depthIndex]; }
  get diff() { return DIFFICULTIES[this.save.settings.difficulty] || DIFFICULTIES.normal; }

  toast(text, sub = '') {
    this.toasts.push({ text, sub, born: this.time });
    if (this.toasts.length > 4) this.toasts.shift();
  }

  unlock(id) {
    if (this.save.achievements.includes(id)) return;
    this.save.achievements.push(id);
    const a = ACHIEVEMENTS.find((x) => x.id === id);
    if (a) this.toast(`Achievement: ${a.name}`, a.text);
    storeSave(this.save);
  }

  // ---- depth construction -------------------------------------------------
  buildDepth(index, seedLabel, keepRun = false) {
    this.depthIndex = index;
    this.seedLabel = seedLabel;
    const cfg = this.cfg;
    const rng = new Rng(`${seedLabel}-depth-${index + 1}`);
    this.rng = rng;
    this.grid = generateMaze(cfg.w, cfg.h, cfg.algo, cfg.braid, rng);
    this.w = cfg.w; this.h = cfg.h;

    const start = [1, 1];
    const far = farthestTile(this.grid, start[0], start[1]);
    this.start = start;
    this.exit = far.tile;
    const solution = bfsPath(this.grid, start[0], start[1], this.exit[0], this.exit[1]) || [start, this.exit];
    this.solution = solution;

    // Locked doors sit on the solution path; each key hides in the region
    // reachable before its door, so the depth is solvable in order.
    this.doors = [];
    this.keys = [];
    const doorCount = Math.min(cfg.keys, KEY_KINDS.length);
    // Decide every door position first: a key must be reachable without
    // crossing its own door or any later one, or the depth could seal shut.
    const doorTiles = [];
    for (let i = 0; i < doorCount; i++) {
      const frac = doorCount === 1 ? 0.55 : (i === 0 ? 0.38 : 0.72);
      let at = Math.floor(solution.length * frac);
      while (at < solution.length - 2 && doorTiles.some((d) => Math.abs(d.pathAt - at) < 4)) at++;
      const [dx, dy] = solution[Math.min(at, solution.length - 2)];
      doorTiles.push({ x: dx, y: dy, pathAt: at });
    }
    let segmentStart = start;
    for (let i = 0; i < doorCount; i++) {
      const { x: dx, y: dy, pathAt: at } = doorTiles[i];
      const kind = KEY_KINDS[i];
      this.doors.push({ x: dx, y: dy, kind: kind.id, label: kind.label, color: kind.color, open: false, pathAt: at });
      const blocked = new Set(doorTiles.slice(i).map((d) => `${d.x},${d.y}`));
      const reach = bfsDistances(this.grid, segmentStart[0], segmentStart[1], blocked);
      const candidates = deadEnds(this.grid)
        .filter(([x, y]) => Number.isFinite(reach[y][x]) && reach[y][x] > 4 && !(x === start[0] && y === start[1]))
        .sort((a, b) => reach[b[1]][b[0]] - reach[a[1]][a[0]]);
      const keyTile = candidates[0] || solution[Math.max(1, Math.floor(at * 0.5))];
      this.keys.push({ x: keyTile[0], y: keyTile[1], kind: kind.id, label: kind.label, color: kind.color, taken: false });
      segmentStart = [dx, dy];
    }
    this.blockedSet = () => new Set(this.doors.filter((d) => !d.open).map((d) => `${d.x},${d.y}`)
      .concat(this.gates.filter((g) => !g.open).map((g) => `${g.x},${g.y}`)));

    const occupied = new Set([`${start[0]},${start[1]}`, `${this.exit[0]},${this.exit[1]}`,
      ...this.doors.map((d) => `${d.x},${d.y}`), ...this.keys.map((k) => `${k.x},${k.y}`)]);
    const distFromStart = bfsDistances(this.grid, start[0], start[1]);
    const free = (x, y) => this.grid[y][x] === FLOOR && !occupied.has(`${x},${y}`) && distFromStart[y][x] > 3;
    const claim = (x, y) => occupied.add(`${x},${y}`);

    // Loot: chests and the relic in far dead ends, the rest scattered.
    this.loot = [];
    const ends = rng.shuffle(deadEnds(this.grid).filter(([x, y]) => free(x, y)))
      .sort((a, b) => distFromStart[b[1]][b[0]] - distFromStart[a[1]][a[0]]);
    const placeLoot = (kind, tile) => {
      if (!tile) return;
      claim(tile[0], tile[1]);
      this.loot.push({ x: tile[0], y: tile[1], kind, taken: false, bob: rng.range(0, 6) });
    };
    placeLoot('relic', ends.shift());
    placeLoot('chest', ends.shift());
    if (index >= 2) placeLoot('chest', ends.shift());
    const scatterKinds = ['gem', 'coin', 'coin', 'oil', 'flare', 'potion', 'scroll', 'bomb', 'gem', 'coin', 'oil', 'flare'];
    const scatterTiles = rng.shuffle(floorTiles(this.grid).filter(([x, y]) => free(x, y)));
    for (let i = 0; i < cfg.loot && scatterTiles.length; i++) {
      const tile = scatterTiles.pop();
      placeLoot(scatterKinds[i % scatterKinds.length], tile);
    }

    // Traps, teleporters, a pressure plate with gates, cracked walls.
    this.traps = [];
    for (let i = 0; i < cfg.traps && scatterTiles.length; i++) {
      const [x, y] = scatterTiles.pop();
      claim(x, y);
      this.traps.push({ x, y, kind: i % 3 === 2 ? 'gas' : 'spikes', sprung: 0 });
    }
    this.teleporters = [];
    if (index >= 1 && scatterTiles.length > 4) {
      const a = scatterTiles.pop(), b = scatterTiles.pop();
      claim(a[0], a[1]); claim(b[0], b[1]);
      this.teleporters.push({ x: a[0], y: a[1], pair: 1 }, { x: b[0], y: b[1], pair: 0 });
    }
    this.gates = [];
    this.plate = null;
    if (index >= 2 && scatterTiles.length > 4) {
      const [px, py] = scatterTiles.pop();
      claim(px, py);
      this.plate = { x: px, y: py, pressed: false };
      const onSolution = new Set(solution.map(([x, y]) => `${x},${y}`));
      for (const [x, y] of scatterTiles) {
        if (this.gates.length >= 2) break;
        if (onSolution.has(`${x},${y}`) || !free(x, y)) continue;
        claim(x, y);
        this.gates.push({ x, y, open: false });
      }
    }
    this.cracked = new Set();
    for (let y = 1; y < this.h - 1 && this.cracked.size < 3 + index; y++) {
      for (let x = 1; x < this.w - 1; x++) {
        if (this.grid[y][x] !== WALL) continue;
        const horiz = this.grid[y][x - 1] === FLOOR && this.grid[y][x + 1] === FLOOR;
        const vert = this.grid[y - 1][x] === FLOOR && this.grid[y + 1][x] === FLOOR;
        if ((horiz || vert) && rng.chance(0.05)) this.cracked.add(`${x},${y}`);
      }
    }
    this.shrine = null;
    if (index >= 1 && ends.length) {
      const [x, y] = ends.shift();
      claim(x, y);
      this.shrine = { x, y, used: false };
    }
    this.torches = floorTiles(this.grid)
      .filter(([x, y]) => (x * 7 + y * 13) % 11 === 0 && distFromStart[y][x] > 2)
      .map(([x, y]) => ({ x, y, phase: rng.range(0, 6) }));

    // Hunters spawn far from the start, brutes near what they guard.
    this.foes = [];
    const foeTiles = rng.shuffle(floorTiles(this.grid)
      .filter(([x, y]) => free(x, y) && distFromStart[y][x] > Math.min(14, 6 + index)));
    for (const [kind, count] of Object.entries(cfg.foes)) {
      for (let i = 0; i < count; i++) {
        let tile = foeTiles.pop();
        if (kind === 'brute') {
          const guard = this.keys[i % Math.max(1, this.keys.length)] || { x: this.exit[0], y: this.exit[1] };
          tile = floorTiles(this.grid)
            .filter(([x, y]) => free(x, y))
            .sort((a, b) => (Math.abs(a[0] - guard.x) + Math.abs(a[1] - guard.y)) - (Math.abs(b[0] - guard.x) + Math.abs(b[1] - guard.y)))[2] || tile;
        }
        if (!tile) continue;
        claim(tile[0], tile[1]);
        this.foes.push(this.makeFoe(kind, tile[0], tile[1], rng));
      }
    }

    // Player and run state.
    if (!keepRun || !this.player) {
      this.player = {
        x: start[0] + 0.5, y: start[1] + 0.5, vx: 0, vy: 0, face: 1, moving: false,
        hp: 100, maxHp: 100, stamina: 100, oil: 100, keys: {}, flares: 2, bombs: 1, potions: 1,
        gems: 0, coins: 0, score: 0, combo: 0, comboTimer: 0, hurtTimer: 0, dashTimer: 0,
        steps: 0, damageTaken: 0, stuns: 0, relic: false,
      };
      this.runScore = 0;
      this.runTime = 0;
    } else {
      Object.assign(this.player, { x: start[0] + 0.5, y: start[1] + 0.5, vx: 0, vy: 0, keys: {}, relic: false, hurtTimer: 0 });
      this.player.oil = Math.max(this.player.oil, 55);
    }
    this.explored = Array.from({ length: this.h }, () => new Array(this.w).fill(false));
    this.floorCount = floorTiles(this.grid).length;
    this.depthTime = 0;
    this.depthDamage = 0;
    this.autoPath = null;
    this.message = cfg.lore;
    this.messageTimer = 6;
    this.revealAround(this.player.x, this.player.y, this.revealRadius());
    if (index >= 5) this.unlock('deep');
  }

  makeFoe(kind, x, y, rng) {
    const base = FOES[kind];
    return {
      kind, label: base.label, x: x + 0.5, y: y + 0.5, homeX: x, homeY: y,
      speed: base.speed, damage: base.damage, sight: base.sight, radius: base.radius,
      color: base.color, score: base.score, state: 'patrol', stun: 0, alert: 0,
      path: null, repath: rng.range(0, 0.5), waypoint: null, blinkTimer: rng.range(4, 8),
      chargeTimer: 0, wanderTimer: rng.range(1, 3), phase: rng.range(0, 6),
    };
  }

  revealRadius() { return this.perks.has('echo') ? 4.2 : 3.1; }
  lightRadius() {
    const base = 3.4 + (this.player.oil / 100) * 2.6;
    return base * (this.perks.has('bright') ? 1.35 : 1) * (1 - this.cfg.darkness * 0.22);
  }

  revealAround(px, py, radius) {
    const x0 = Math.max(0, Math.floor(px - radius)), x1 = Math.min(this.w - 1, Math.ceil(px + radius));
    const y0 = Math.max(0, Math.floor(py - radius)), y1 = Math.min(this.h - 1, Math.ceil(py + radius));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (Math.hypot(x + 0.5 - px, y + 0.5 - py) <= radius) this.explored[y][x] = true;
      }
    }
  }

  exploredPct() {
    let seen = 0;
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (this.explored[y][x] && this.grid[y][x] === FLOOR) seen++;
    return Math.round((seen / Math.max(1, this.floorCount)) * 100);
  }

  startRun(depthIndex, daily = false) {
    this.daily = daily;
    this.perks = new Set();
    this.save.runs++;
    storeSave(this.save);
    const seed = daily ? dailySeed() : `run-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
    this.buildDepth(depthIndex, seed, false);
    this.screen = 'play';
    this.sound.ensure();
    this.sound.stopAmbient();
    this.sound.startAmbient(depthIndex);
    this.toast(`Depth ${depthIndex + 1}: ${this.cfg.name}`, this.cfg.lore);
  }

  // ---- helpers -------------------------------------------------------------
  solidAt(x, y) {
    const tx = Math.floor(x), ty = Math.floor(y);
    if (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) return true;
    if (this.grid[ty][tx] === WALL) return true;
    if (this.doors.some((d) => !d.open && d.x === tx && d.y === ty)) return true;
    if (this.gates.some((g) => !g.open && g.x === tx && g.y === ty)) return true;
    return false;
  }

  moveCircle(ent, dx, dy, radius) {
    const tryMove = (nx, ny) => {
      const corners = [[nx - radius, ny - radius], [nx + radius, ny - radius], [nx - radius, ny + radius], [nx + radius, ny + radius]];
      return corners.every(([cx, cy]) => !this.solidAt(cx, cy));
    };
    if (tryMove(ent.x + dx, ent.y)) ent.x += dx;
    if (tryMove(ent.x, ent.y + dy)) ent.y += dy;
  }

  addScore(points, x, y, label) {
    const mul = this.diff.scoreMul * (this.perks.has('greedy') ? 1.25 : 1);
    const gained = Math.round(points * mul);
    this.player.score += gained;
    if (label) this.floaters.push({ x, y, text: `+${gained} ${label}`, born: this.time, color: '#ffd97a' });
    return gained;
  }

  burst(x, y, color, n = 14, speed = 2.2) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (0.4 + Math.random() * 0.6) * speed;
      this.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.6, life: 0.5 + Math.random() * 0.5, born: this.time, color, size: 2 + Math.random() * 3 });
    }
  }

  objective() {
    const nextDoor = this.doors.find((d) => !d.open);
    if (nextDoor && !this.player.keys[nextDoor.kind]) return `Find the ${nextDoor.label}`;
    if (nextDoor) return `Open the ${nextDoor.label.replace('Key', 'door')}`;
    return this.depthIndex === DEPTHS.length - 1 ? 'Reach the Heart and escape' : 'Reach the glowing way down';
  }

  compassTarget() {
    const nextDoor = this.doors.find((d) => !d.open);
    if (nextDoor && !this.player.keys[nextDoor.kind] && this.perks.has('luck')) {
      const key = this.keys.find((k) => k.kind === nextDoor.kind && !k.taken);
      if (key) return { x: key.x + 0.5, y: key.y + 0.5, label: nextDoor.label };
    }
    if (nextDoor && this.player.keys[nextDoor.kind]) return { x: nextDoor.x + 0.5, y: nextDoor.y + 0.5, label: 'Locked door' };
    return { x: this.exit[0] + 0.5, y: this.exit[1] + 0.5, label: 'Way down' };
  }

  // ---- actions ---------------------------------------------------------------
  useFlare() {
    if (this.screen !== 'play' || this.player.flares <= 0) return;
    this.player.flares--;
    this.flash = 1;
    this.sound.flare();
    this.revealAround(this.player.x, this.player.y, 7);
    for (const foe of this.foes) {
      const d = Math.hypot(foe.x - this.player.x, foe.y - this.player.y);
      if (d < 6.5) {
        foe.stun = Math.max(foe.stun, this.perks.has('ward') ? 6 : 3.2);
        foe.state = 'stunned';
        this.player.stuns++;
        this.addScore(40, foe.x, foe.y, 'stunned');
        this.burst(foe.x, foe.y, '#fff3b0', 10, 1.6);
      }
    }
    this.toast('Sun flare!', 'Hunters nearby are blinded; the map fills in.');
  }

  useBomb() {
    if (this.screen !== 'play' || this.player.bombs <= 0) return;
    const px = Math.floor(this.player.x), py = Math.floor(this.player.y);
    let broke = 0;
    for (let y = py - 1; y <= py + 1; y++) {
      for (let x = px - 1; x <= px + 1; x++) {
        if (this.cracked.has(`${x},${y}`)) {
          this.cracked.delete(`${x},${y}`);
          this.grid[y][x] = FLOOR;
          this.explored[y][x] = true;
          broke++;
          this.burst(x + 0.5, y + 0.5, '#c9ced6', 18, 2.6);
        }
      }
    }
    this.player.bombs--;
    this.sound.bomb();
    if (this.save.settings.shake) this.shake = Math.max(this.shake, 0.35);
    for (const foe of this.foes) {
      if (Math.hypot(foe.x - this.player.x, foe.y - this.player.y) < 3.5) { foe.stun = Math.max(foe.stun, 4); foe.state = 'stunned'; }
    }
    this.toast(broke ? `Blasted ${broke} cracked wall${broke > 1 ? 's' : ''} open` : 'The blast stuns nearby hunters', broke ? 'A shortcut, if you are lucky.' : 'Look for cracked walls to break.');
  }

  usePotion() {
    if (this.screen !== 'play' || this.player.potions <= 0 || this.player.hp >= this.player.maxHp) return;
    this.player.potions--;
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + 45);
    this.sound.pickup(3);
    this.burst(this.player.x, this.player.y, '#ff6b81', 14, 1.4);
    this.toast('Red draught', '+45 health.');
  }

  clickMove(tx, ty) {
    if (this.screen !== 'play') return;
    const path = bfsPath(this.grid, Math.floor(this.player.x), Math.floor(this.player.y), tx, ty, this.blockedSet());
    if (path && path.length > 1) {
      this.autoPath = path.slice(1);
      this.sound.ui();
    }
  }

  // ---- simulation ------------------------------------------------------------
  update(dt, input) {
    this.time += dt;
    this.toasts = this.toasts.filter((t) => this.time - t.born < 4.2);
    this.floaters = this.floaters.filter((f) => this.time - f.born < 1.4);
    this.particles = this.particles.filter((p) => this.time - p.born < p.life);
    for (const p of this.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 2.4 * dt; }
    this.shake = Math.max(0, this.shake - dt * 1.4);
    this.flash = Math.max(0, this.flash - dt * 1.8);
    if (this.messageTimer > 0) this.messageTimer -= dt;
    if (this.screen !== 'play') return;

    const p = this.player;
    this.depthTime += dt;
    this.runTime += dt;
    p.hurtTimer = Math.max(0, p.hurtTimer - dt);
    p.comboTimer -= dt;
    if (p.comboTimer <= 0) p.combo = 0;
    p.oil = Math.max(0, p.oil - dt * 0.55 * this.diff.oilDrain * (this.perks.has('bright') ? 0.65 : 1));

    // Movement: keys, or click-to-walk pathfinding.
    let mx = input.x, my = input.y;
    if ((mx || my) && this.autoPath) this.autoPath = null;
    if (!mx && !my && this.autoPath?.length) {
      const [tx, ty] = this.autoPath[0];
      const dx = tx + 0.5 - p.x, dy = ty + 0.5 - p.y;
      if (Math.hypot(dx, dy) < 0.12) this.autoPath.shift();
      else { mx = dx; my = dy; }
    }
    const len = Math.hypot(mx, my);
    p.moving = len > 0.01;
    const sprinting = input.sprint && p.stamina > 1 && p.moving;
    if (input.dash && p.dashTimer <= 0 && p.stamina >= 25 && p.moving) {
      p.dashTimer = 0.16;
      p.stamina -= 25;
      this.burst(p.x, p.y, '#ffd97a', 8, 1.2);
    }
    p.dashTimer = Math.max(0, p.dashTimer - dt);
    if (p.moving) {
      const base = 3.55 * (this.perks.has('swift') ? 1.14 : 1);
      const speed = base * (sprinting ? 1.45 : 1) * (p.dashTimer > 0 ? 2.3 : 1);
      const stepX = (mx / len) * speed * dt;
      const stepY = (my / len) * speed * dt;
      const beforeX = p.x, beforeY = p.y;
      this.moveCircle(p, stepX, stepY, 0.30);
      const moved = Math.hypot(p.x - beforeX, p.y - beforeY);
      p.steps += moved;
      if (mx) p.face = mx > 0 ? 1 : -1;
      p.stepAcc = (p.stepAcc || 0) + moved;
      if (p.stepAcc > 0.85) { p.stepAcc = 0; this.sound.step(sprinting); }
      if (sprinting) p.stamina = Math.max(0, p.stamina - dt * (this.perks.has('swift') ? 11 : 22));
    }
    if (!sprinting) p.stamina = Math.min(100, p.stamina + dt * 16);
    this.revealAround(p.x, p.y, this.revealRadius());
    if (this.exploredPct() >= 90) this.unlock('cartographer');

    this.checkPickups();
    this.checkTiles(dt);
    this.updateFoes(dt);

    if (Math.floor(p.x) === this.exit[0] && Math.floor(p.y) === this.exit[1]) this.clearDepth();
    if (p.hp <= 0) {
      this.screen = 'dead';
      this.sound.lose();
      this.sound.stopAmbient();
    }
  }

  checkPickups() {
    const p = this.player;
    for (const key of this.keys) {
      if (!key.taken && Math.hypot(key.x + 0.5 - p.x, key.y + 0.5 - p.y) < 0.55) {
        key.taken = true;
        p.keys[key.kind] = true;
        this.sound.key();
        this.burst(key.x + 0.5, key.y + 0.5, key.color, 18, 1.8);
        this.addScore(200, key.x + 0.5, key.y, key.label);
        this.toast(`${key.label} taken`, 'The matching door will open as you approach.');
      }
    }
    for (const item of this.loot) {
      if (item.taken || Math.hypot(item.x + 0.5 - p.x, item.y + 0.5 - p.y) >= 0.55) continue;
      item.taken = true;
      p.combo++;
      p.comboTimer = 4;
      const comboBonus = Math.min(100, (p.combo - 1) * 15);
      this.addScore(LOOT[item.kind].score + comboBonus, item.x + 0.5, item.y, LOOT[item.kind].label);
      this.burst(item.x + 0.5, item.y + 0.5, LOOT[item.kind].color, 10, 1.5);
      if (item.kind === 'gem') p.gems++;
      if (item.kind === 'coin') p.coins++;
      if (item.kind === 'oil') { p.oil = Math.min(100, p.oil + 45); this.toast('Lantern oil', 'Your light pushes the dark back.'); }
      if (item.kind === 'flare') { p.flares++; this.toast('Sun flare', 'Press F to blind hunters and fill the map.'); }
      if (item.kind === 'potion') { p.potions++; this.toast('Red draught', 'Press Q to heal.'); }
      if (item.kind === 'bomb') { p.bombs++; this.toast('Powder bomb', 'Press B beside a cracked wall.'); }
      if (item.kind === 'scroll') {
        for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
          if (Math.hypot(x - p.x, y - p.y) < 8) this.explored[y][x] = true;
        }
        this.toast('Survey scroll', 'A wide ring of the maze is charted.');
      }
      if (item.kind === 'chest') { this.sound.chest(); this.toast('Reliquary chest', 'Old gold, older bones.'); }
      else if (item.kind !== 'relic') this.sound.pickup(Math.min(6, p.combo));
      if (item.kind === 'relic') { p.relic = true; this.sound.shrine(); this.toast('Depth Relic claimed', 'Carry it to the way down for a bonus.'); }
    }
    if (this.shrine && !this.shrine.used && Math.hypot(this.shrine.x + 0.5 - p.x, this.shrine.y + 0.5 - p.y) < 0.7) {
      this.shrine.used = true;
      this.sound.shrine();
      const pool = PERKS.filter((perk) => !this.perks.has(perk.id));
      const rng = new Rng(`${this.seedLabel}-shrine-${this.depthIndex}-${p.score}`);
      this.perkChoices = rng.shuffle([...pool]).slice(0, 3);
      this.screen = 'perk';
      this.perkFromShrine = true;
    }
  }

  checkTiles(dt) {
    const p = this.player;
    const tx = Math.floor(p.x), ty = Math.floor(p.y);
    for (const door of this.doors) {
      if (door.open) continue;
      const near = Math.abs(door.x + 0.5 - p.x) < 1.05 && Math.abs(door.y + 0.5 - p.y) < 1.05;
      if (near && p.keys[door.kind]) {
        door.open = true;
        this.sound.door();
        this.burst(door.x + 0.5, door.y + 0.5, door.color, 16, 1.6);
        this.addScore(250, door.x + 0.5, door.y, 'door opened');
        this.unlock('first-door');
        this.toast(`${door.label.replace('Key', 'door')} opened`, this.objective());
      } else if (near && !door.warned) {
        door.warned = true;
        this.sound.locked();
        this.toast('Locked', `You need the ${door.label}. Follow the compass after a Lucky Compass perk, or explore dead ends.`);
      }
      if (!near) door.warned = false;
    }
    for (const trap of this.traps) {
      trap.sprung = Math.max(0, trap.sprung - dt);
      if (trap.x === tx && trap.y === ty && trap.sprung <= 0 && p.dashTimer <= 0) {
        trap.sprung = 2.5;
        this.sound.trap();
        this.damagePlayer(trap.kind === 'gas' ? 7 : 11, trap.kind === 'gas' ? 'Poison gas!' : 'Spike trap!');
        if (trap.kind === 'gas') p.oil = Math.max(0, p.oil - 12);
      }
    }
    if (this.plate && !this.plate.pressed && this.plate.x === tx && this.plate.y === ty) {
      this.plate.pressed = true;
      for (const gate of this.gates) gate.open = true;
      this.sound.door();
      this.addScore(150, p.x, p.y - 0.5, 'pressure plate');
      this.toast('Pressure plate pressed', 'Iron gates grind open somewhere in the dark.');
    }
    for (const tp of this.teleporters) {
      if (tp.x === tx && tp.y === ty && !this.teleportCooldown) {
        const dest = this.teleporters[tp.pair];
        p.x = dest.x + 0.5; p.y = dest.y + 0.5;
        this.autoPath = null;
        this.teleportCooldown = 1.2;
        this.sound.teleport();
        this.burst(p.x, p.y, '#a8f0ff', 20, 2);
        this.revealAround(p.x, p.y, this.revealRadius());
        this.toast('Rune circle', 'The maze folds. Your map remembers both ends.');
      }
    }
    this.teleportCooldown = Math.max(0, (this.teleportCooldown || 0) - dt);
  }

  damagePlayer(amount, label) {
    const p = this.player;
    if (p.hurtTimer > 0 || this.screen !== 'play') return;
    const dealt = Math.round(amount * this.diff.foeDamage);
    p.hp -= dealt;
    p.damageTaken += dealt;
    this.depthDamage += dealt;
    p.hurtTimer = 0.9;
    p.combo = 0;
    this.sound.hurt();
    if (this.save.settings.shake) this.shake = Math.max(this.shake, 0.3);
    this.burst(p.x, p.y, '#ff6b81', 12, 1.8);
    if (label) this.toast(label, `-${dealt} health`);
  }

  updateFoes(dt) {
    const p = this.player;
    const blocked = this.blockedSet();
    for (const foe of this.foes) {
      foe.phase += dt;
      if (foe.stun > 0) {
        foe.stun -= dt;
        if (foe.stun <= 0) foe.state = 'patrol';
        continue;
      }
      const distP = Math.hypot(p.x - foe.x, p.y - foe.y);
      const sight = foe.sight * (this.perks.has('ward') ? 0.7 : 1) * (0.55 + this.lightRadius() / 7);
      const sees = distP < sight && this.lineOfSight(foe.x, foe.y, p.x, p.y);
      if (sees && foe.state !== 'chase') { foe.state = 'chase'; foe.alert = 1; this.sound.alert(); }
      if (foe.state === 'chase' && distP > sight * 1.9) foe.state = 'patrol';
      foe.alert = Math.max(0, foe.alert - dt);

      // The wisp blinks through walls toward a lit lantern.
      if (foe.kind === 'wisp') {
        foe.blinkTimer -= dt;
        if (foe.blinkTimer <= 0 && distP > 3 && distP < 11) {
          foe.blinkTimer = 5.5;
          const angle = Math.atan2(p.y - foe.y, p.x - foe.x) + (Math.random() - 0.5);
          const nx = Math.floor(p.x - Math.cos(angle) * 2.6);
          const ny = Math.floor(p.y - Math.sin(angle) * 2.6);
          if (this.grid[ny]?.[nx] === FLOOR && !this.solidAt(nx + 0.5, ny + 0.5)) {
            this.burst(foe.x, foe.y, foe.color, 10, 1.4);
            foe.x = nx + 0.5; foe.y = ny + 0.5;
            this.burst(foe.x, foe.y, foe.color, 10, 1.4);
            this.sound.teleport();
          }
        }
        if (distP < 2.2) p.oil = Math.max(0, p.oil - dt * 7);
      }

      let target = null;
      if (foe.state === 'chase') target = [Math.floor(p.x), Math.floor(p.y)];
      else if (foe.kind === 'patroller' || foe.kind === 'brute') {
        if (!foe.waypoint || Math.hypot(foe.waypoint[0] + 0.5 - foe.x, foe.waypoint[1] + 0.5 - foe.y) < 0.4) {
          const near = floorTiles(this.grid).filter(([x, y]) => Math.abs(x - foe.homeX) + Math.abs(y - foe.homeY) < 9 && !blocked.has(`${x},${y}`));
          foe.waypoint = near[Math.floor(Math.random() * near.length)] || [foe.homeX, foe.homeY];
        }
        target = foe.waypoint;
      } else {
        foe.wanderTimer -= dt;
        if (!foe.waypoint || foe.wanderTimer <= 0) {
          foe.wanderTimer = 2.5 + Math.random() * 2;
          const near = floorTiles(this.grid).filter(([x, y]) => Math.abs(x - foe.x) + Math.abs(y - foe.y) < 7 && !blocked.has(`${x},${y}`));
          foe.waypoint = near[Math.floor(Math.random() * near.length)] || [Math.floor(foe.x), Math.floor(foe.y)];
        }
        target = foe.waypoint;
      }

      foe.repath -= dt;
      if (target && foe.repath <= 0) {
        foe.repath = foe.state === 'chase' ? 0.45 : 1.1;
        foe.path = bfsPath(this.grid, Math.floor(foe.x), Math.floor(foe.y), target[0], target[1], blocked);
      }

      // Spiders shy away from a bright lantern unless already close.
      let speed = foe.speed * this.diff.foeSpeed * (foe.state === 'chase' ? 1.12 : 0.72);
      if (foe.kind === 'brute' && foe.state === 'chase' && distP < 4.5 && this.lineOfSight(foe.x, foe.y, p.x, p.y)) {
        foe.chargeTimer += dt;
        if (foe.chargeTimer > 0.7) speed *= 2.1;
      } else foe.chargeTimer = 0;

      if (foe.kind === 'spider' && foe.state !== 'chase' && distP < this.lightRadius() * 0.8) {
        const away = Math.atan2(foe.y - p.y, foe.x - p.x);
        this.moveCircle(foe, Math.cos(away) * speed * dt, Math.sin(away) * speed * dt, foe.radius);
      } else if (foe.path && foe.path.length > 1) {
        const [tx, ty] = foe.path[1];
        const dx = tx + 0.5 - foe.x, dy = ty + 0.5 - foe.y;
        const d = Math.hypot(dx, dy);
        if (d < 0.1) foe.path.shift();
        else this.moveCircle(foe, (dx / d) * speed * dt, (dy / d) * speed * dt, foe.radius);
      }

      if (distP < foe.radius + 0.34) {
        this.damagePlayer(foe.damage, `${foe.label} strikes!`);
        const away = Math.atan2(p.y - foe.y, p.x - foe.x);
        this.moveCircle(p, Math.cos(away) * 0.55, Math.sin(away) * 0.55, 0.30);
        foe.stun = Math.max(foe.stun, 0.8);
      }
    }
  }

  lineOfSight(x1, y1, x2, y2) {
    const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1) * 4);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = Math.floor(x1 + (x2 - x1) * t);
      const y = Math.floor(y1 + (y2 - y1) * t);
      if (this.grid[y]?.[x] === WALL) return false;
    }
    return true;
  }

  clearDepth() {
    const p = this.player;
    const explored = this.exploredPct();
    const timeBonus = Math.max(0, Math.round(900 - this.depthTime * 4));
    const exploreBonus = explored * 6;
    const untouchedBonus = this.depthDamage === 0 ? 600 : 0;
    const relicBonus = p.relic ? 750 : 0;
    this.lastClear = {
      depth: this.depthIndex + 1, name: this.cfg.name, time: this.depthTime,
      explored, timeBonus, exploreBonus, untouchedBonus, relicBonus,
      gems: p.gems, scoreBefore: p.score,
    };
    p.score += Math.round((timeBonus + exploreBonus + untouchedBonus + relicBonus) * this.diff.scoreMul);
    this.lastClear.total = p.score;
    if (this.depthDamage === 0) this.unlock('untouched');
    if (this.depthTime < 90) this.unlock('swift');
    if (p.relic) this.unlock('rich');
    if (this.daily) this.unlock('daily');
    const key = String(this.depthIndex + 1);
    const best = this.save.best[key];
    if (!best || p.score > best.score) this.save.best[key] = { score: p.score, time: Math.round(this.depthTime), explored };
    this.save.unlocked = Math.max(this.save.unlocked, Math.min(DEPTHS.length, this.depthIndex + 2));
    this.save.totalScore = Math.max(this.save.totalScore, p.score);
    storeSave(this.save);
    this.sound.win();
    this.burst(p.x, p.y, this.cfg.palette.accent, 40, 3);
    if (this.depthIndex === DEPTHS.length - 1) {
      this.unlock('heart');
      this.screen = 'victory';
      this.sound.stopAmbient();
    } else {
      const pool = PERKS.filter((perk) => !this.perks.has(perk.id));
      const rng = new Rng(`${this.seedLabel}-perk-${this.depthIndex}-${p.score}`);
      this.perkChoices = rng.shuffle([...pool]).slice(0, 3);
      this.perkFromShrine = false;
      this.screen = 'cleared';
    }
  }

  choosePerk(index) {
    const perk = this.perkChoices?.[index];
    if (!perk) return;
    this.perks.add(perk.id);
    const p = this.player;
    if (perk.id === 'sturdy') { p.maxHp += 30; p.hp = Math.min(p.maxHp, p.hp + 40); }
    if (perk.id === 'pack') { p.flares += 2; p.bombs += 2; p.potions += 1; p.oil = 100; }
    this.toast(`Perk: ${perk.name}`, perk.text);
    this.sound.shrine();
    if (this.perkFromShrine) {
      this.screen = 'play';
    } else {
      this.buildDepth(this.depthIndex + 1, this.seedLabel, true);
      this.screen = 'play';
      this.sound.stopAmbient();
      this.sound.startAmbient(this.depthIndex);
      this.toast(`Depth ${this.depthIndex + 1}: ${this.cfg.name}`, this.cfg.lore);
    }
  }

  // Screenshot staging: walk the solution path in simulation so the map,
  // inventory, hunters and HUD all show a real mid-run state.
  stageShot(kind) {
    if (kind === 'start') {
      this.buildDepth(2, 'lantern-deep-shot');
      this.perks = new Set(['bright']);
      this.simulateWalk(0.5);
      this.screen = 'title';
      return;
    }
    if (kind === 'deep') {
      this.buildDepth(7, 'lantern-deep-shot');
      this.perks = new Set(['bright', 'swift', 'ward']);
      this.simulateWalk(0.62);
      this.screen = 'play';
      return;
    }
    if (kind === 'end') {
      this.buildDepth(4, 'lantern-deep-shot');
      this.simulateWalk(0.97);
      this.player.relic = true;
      this.depthTime = 214;
      this.depthDamage = 0;
      this.clearDepth();
      this.screen = 'cleared';
      return;
    }
    this.buildDepth(2, 'lantern-deep-shot');
    this.perks = new Set(['bright']);
    this.simulateWalk(0.45);
    this.screen = 'play';
  }

  simulateWalk(fraction) {
    const p = this.player;
    const path = this.solution;
    const upto = Math.max(2, Math.floor(path.length * fraction));
    for (let i = 0; i < upto; i++) {
      const [x, y] = path[i];
      this.revealAround(x + 0.5, y + 0.5, this.revealRadius());
      // Side corridors the cartographer checked along the way.
      if (i % 3 === 0) this.revealAround(x + 1.5, y + 0.5, 2.2);
      if (i % 4 === 0) this.revealAround(x + 0.5, y + 1.5, 2.2);
    }
    const [px, py] = path[upto - 1];
    p.x = px + 0.5; p.y = py + 0.5;
    for (const key of this.keys) {
      const at = path.findIndex(([x, y]) => x === key.x && y === key.y);
      if (at >= 0 && at < upto) { key.taken = true; p.keys[key.kind] = true; }
    }
    if (this.keys[0] && fraction > 0.4) { this.keys[0].taken = true; p.keys[this.keys[0].kind] = true; }
    for (const door of this.doors) {
      if (door.pathAt < upto) door.open = true;
    }
    let taken = 0;
    for (const item of this.loot) {
      if (this.explored[item.y][item.x] && taken < 9 && item.kind !== 'relic') {
        item.taken = true; taken++;
        if (item.kind === 'gem') p.gems++;
        if (item.kind === 'coin') p.coins++;
      }
    }
    p.hp = 82; p.oil = 68; p.flares = 3; p.bombs = 2; p.potions = 2;
    p.score = 2840 + this.depthIndex * 1730;
    p.combo = 3;
    p.comboTimer = 99;
    this.depthTime = 96 + this.depthIndex * 41;
    this.runTime = this.depthTime;
    // Bring two hunters into lantern range for the frame.
    this.foes.forEach((foe, i) => {
      const at = path[Math.min(path.length - 1, upto + 3 + i * 4)];
      if (at && i < 2) { foe.x = at[0] + 0.5; foe.y = at[1] + 0.5; foe.state = 'chase'; foe.alert = 1; }
    });
    this.message = this.cfg.lore;
    this.messageTimer = 99;
  }
}
