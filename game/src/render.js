// Canvas renderer: lantern-lit maze with pseudo-3D walls, fog of war, a
// sidebar with the filling-in map, objective, compass and inventory, plus
// title / help / map / perk / cleared overlays. Everything is drawn with
// paths and gradients — no image assets, so screenshots are pure code.

import { TILE, SIDEBAR, DEPTHS, FOES, LOOT, ACHIEVEMENTS } from './config.js';
import { WALL } from './maze.js';
import { tileHash } from './random.js';

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.buttons = [];
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.floor(this.w * dpr);
    this.canvas.height = Math.floor(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  draw(world) {
    const { ctx } = this;
    this.buttons = [];
    ctx.fillStyle = '#07090f';
    ctx.fillRect(0, 0, this.w, this.h);
    this.drawMaze(world);
    this.drawSidebar(world);
    if (world.flash > 0) {
      ctx.fillStyle = `rgba(255,244,190,${world.flash * 0.45})`;
      ctx.fillRect(0, 0, this.w - SIDEBAR, this.h);
    }
    this.drawToasts(world);
    if (world.screen === 'title') this.drawTitle(world);
    if (world.screen === 'help') this.drawHelp(world);
    if (world.screen === 'pause') this.drawPause(world);
    if (world.screen === 'map') this.drawBigMap(world);
    if (world.screen === 'perk') this.drawPerks(world, 'The shrine offers a blessing');
    if (world.screen === 'cleared') this.drawCleared(world);
    if (world.screen === 'dead') this.drawDead(world);
    if (world.screen === 'victory') this.drawVictory(world);
  }

  camera(world) {
    const viewW = this.w - SIDEBAR;
    const tile = Math.max(34, Math.min(52, this.h / 15.5));
    let camX = world.player.x * tile - viewW / 2;
    let camY = world.player.y * tile - this.h / 2;
    camX = Math.max(-tile, Math.min(world.w * tile - viewW + tile, camX));
    camY = Math.max(-tile, Math.min(world.h * tile - this.h + tile, camY));
    if (world.shake > 0) {
      camX += (Math.random() - 0.5) * world.shake * 18;
      camY += (Math.random() - 0.5) * world.shake * 18;
    }
    return { tile, camX, camY, viewW };
  }

  drawMaze(world) {
    const { ctx } = this;
    const { tile, camX, camY, viewW } = this.camera(world);
    this.tile = tile; this.camX = camX; this.camY = camY; this.viewW = viewW;
    const pal = world.cfg.palette;
    const px = world.player.x, py = world.player.y;
    const light = world.lightRadius();
    const x0 = Math.max(0, Math.floor(camX / tile)), x1 = Math.min(world.w - 1, Math.ceil((camX + viewW) / tile));
    const y0 = Math.max(0, Math.floor(camY / tile)), y1 = Math.min(world.h - 1, Math.ceil((camY + this.h) / tile));

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, viewW, this.h);
    ctx.clip();
    ctx.fillStyle = '#05070c';
    ctx.fillRect(0, 0, viewW, this.h);

    const brightness = (x, y) => {
      const d = Math.hypot(x + 0.5 - px, y + 0.5 - py);
      const lit = Math.max(0, 1 - d / (light + 1.2));
      const seen = world.explored[y][x] ? 0.68 : 0;
      return Math.max(seen, Math.pow(lit, 1.05));
    };

    // Floors first, with per-tile stone variation, water and decoration.
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (world.grid[y][x] === WALL) continue;
        const b = brightness(x, y);
        if (b <= 0.01) continue;
        const sx = x * tile - camX, sy = y * tile - camY;
        const hash = tileHash(x, y, world.depthIndex);
        ctx.globalAlpha = b;
        ctx.fillStyle = hash > 0.5 ? pal.floor : pal.floorAlt;
        ctx.fillRect(sx, sy, tile + 1, tile + 1);
        ctx.strokeStyle = 'rgba(0,0,0,0.28)';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx + 0.5, sy + 0.5, tile - 1, tile - 1);
        if (hash > 0.93) { // flooded flagstone
          ctx.fillStyle = pal.water;
          ctx.globalAlpha = b * 0.55;
          ctx.beginPath();
          ctx.ellipse(sx + tile / 2, sy + tile / 2, tile * 0.34, tile * 0.2, hash * 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = b;
        } else if (hash < 0.12) { // crack
          ctx.strokeStyle = 'rgba(0,0,0,0.45)';
          ctx.beginPath();
          ctx.moveTo(sx + tile * 0.2, sy + tile * (0.3 + hash));
          ctx.lineTo(sx + tile * 0.5, sy + tile * 0.55);
          ctx.lineTo(sx + tile * 0.78, sy + tile * (0.4 + hash * 2));
          ctx.stroke();
        } else if (hash > 0.68 && hash < 0.74) { // moss / rubble
          ctx.fillStyle = 'rgba(90,140,80,0.5)';
          ctx.beginPath();
          ctx.arc(sx + tile * (0.25 + hash * 0.5), sy + tile * 0.7, tile * 0.1, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }

    this.drawFloorFeatures(world, tile, camX, camY, brightness);
    this.drawItems(world, tile, camX, camY, brightness);

    // Walls with a lit top face; only walls touching explored floor show.
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (world.grid[y][x] !== WALL) continue;
        let nearSeen = false;
        for (let dy = -1; dy <= 1 && !nearSeen; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (world.explored[y + dy]?.[x + dx]) { nearSeen = true; break; }
          }
        }
        if (!nearSeen) continue;
        const b = Math.max(0.3, brightness(x, y));
        const sx = x * tile - camX, sy = y * tile - camY;
        const hash = tileHash(x, y, 99 + world.depthIndex);
        ctx.globalAlpha = b;
        ctx.fillStyle = pal.wall;
        ctx.fillRect(sx, sy, tile + 1, tile + 1);
        ctx.fillStyle = pal.wallTop;
        ctx.fillRect(sx, sy, tile + 1, tile * 0.24);
        ctx.fillStyle = 'rgba(0,0,0,0.38)';
        ctx.fillRect(sx, sy + tile * 0.24, tile + 1, tile * 0.76);
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.fillRect(sx, sy, tile + 1, 2);
        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        ctx.strokeRect(sx + 0.5, sy + 0.5, tile - 1, tile - 1);
        // Brick courses.
        ctx.strokeStyle = 'rgba(0,0,0,0.22)';
        ctx.beginPath();
        ctx.moveTo(sx, sy + tile * 0.62);
        ctx.lineTo(sx + tile, sy + tile * 0.62);
        const joint = sx + tile * (0.3 + hash * 0.4);
        ctx.moveTo(joint, sy + tile * 0.34);
        ctx.lineTo(joint, sy + tile * 0.62);
        ctx.moveTo(sx + tile - (joint - sx), sy + tile * 0.62);
        ctx.lineTo(sx + tile - (joint - sx), sy + tile);
        ctx.stroke();
        if (world.cracked.has(`${x},${y}`)) {
          ctx.strokeStyle = 'rgba(20,16,12,0.9)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(sx + tile * 0.25, sy + tile * 0.15);
          ctx.lineTo(sx + tile * 0.5, sy + tile * 0.45);
          ctx.lineTo(sx + tile * 0.38, sy + tile * 0.7);
          ctx.lineTo(sx + tile * 0.68, sy + tile * 0.92);
          ctx.stroke();
          ctx.lineWidth = 1;
          ctx.fillStyle = '#ffd97a';
          ctx.font = `bold ${Math.floor(tile * 0.3)}px Georgia, serif`;
          ctx.textAlign = 'center';
          ctx.fillText('✸', sx + tile / 2, sy + tile * 0.42);
        }
        ctx.globalAlpha = 1;
      }
    }

    this.drawDoors(world, tile, camX, camY, brightness);
    for (const foe of world.foes) this.drawFoe(world, foe, tile, camX, camY, brightness);
    this.drawPlayer(world, tile, camX, camY);

    // Particles and floating score text.
    for (const p of world.particles) {
      const age = world.time - p.born;
      ctx.globalAlpha = Math.max(0, 1 - age / p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x * tile - camX, p.y * tile - camY, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.font = 'bold 14px Georgia, serif';
    ctx.textAlign = 'center';
    for (const f of world.floaters) {
      const age = world.time - f.born;
      ctx.globalAlpha = Math.max(0, 1 - age / 1.4);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x * tile - camX, f.y * tile - camY - age * 34);
    }
    ctx.globalAlpha = 1;

    // Lantern glow and darkness vignette.
    const gx = px * tile - camX, gy = py * tile - camY;
    const glow = ctx.createRadialGradient(gx, gy, tile * 0.4, gx, gy, light * tile * 1.25);
    glow.addColorStop(0, 'rgba(255,205,110,0.20)');
    glow.addColorStop(0.55, 'rgba(255,180,80,0.07)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, viewW, this.h);
    const dark = ctx.createRadialGradient(gx, gy, light * tile * 0.72, gx, gy, light * tile * 1.85);
    dark.addColorStop(0, 'rgba(2,3,8,0)');
    dark.addColorStop(1, `rgba(2,3,8,${0.34 + world.cfg.darkness * 0.34})`);
    ctx.fillStyle = dark;
    ctx.fillRect(0, 0, viewW, this.h);
    if (world.player.hurtTimer > 0.55) {
      ctx.fillStyle = `rgba(200,30,50,${(world.player.hurtTimer - 0.55) * 0.5})`;
      ctx.fillRect(0, 0, viewW, this.h);
    }
    ctx.restore();
  }

  drawFloorFeatures(world, tile, camX, camY, brightness) {
    const { ctx } = this;
    const pal = world.cfg.palette;
    // Exit portal: the marked way out.
    const [ex, ey] = world.exit;
    const ecx = (ex + 0.5) * tile - camX, ecy = (ey + 0.5) * tile - camY;
    const eb = Math.max(world.explored[ey][ex] ? 0.85 : 0, brightness(ex, ey));
    if (eb > 0.02) {
      ctx.globalAlpha = eb;
      const pulse = 1 + Math.sin(world.time * 2.6) * 0.08;
      const grad = ctx.createRadialGradient(ecx, ecy, 2, ecx, ecy, tile * 0.62 * pulse);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.35, pal.accent);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(ecx, ecy, tile * 0.62 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(ecx, ecy, tile * 0.4 * pulse, world.time * 1.4, world.time * 1.4 + Math.PI * 1.5); ctx.stroke();
      ctx.beginPath(); ctx.arc(ecx, ecy, tile * 0.28, -world.time * 2, -world.time * 2 + Math.PI * 1.4); ctx.stroke();
      ctx.fillStyle = '#10131c';
      ctx.font = `bold ${Math.floor(tile * 0.42)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillText('▼', ecx, ecy + tile * 0.15);
      ctx.fillStyle = pal.accent;
      ctx.font = 'bold 11px Georgia, serif';
      ctx.fillText('WAY DOWN', ecx, ecy - tile * 0.55);
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1;
    }
    // Start marker.
    const [sx0, sy0] = world.start;
    ctx.globalAlpha = Math.max(0.4, brightness(sx0, sy0));
    ctx.strokeStyle = '#cfe8ff';
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(sx0 * tile - camX + 4, sy0 * tile - camY + 4, tile - 8, tile - 8);
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    for (const trap of world.traps) {
      const b = brightness(trap.x, trap.y);
      if (b < 0.12) continue;
      const cx = (trap.x + 0.5) * tile - camX, cy = (trap.y + 0.5) * tile - camY;
      ctx.globalAlpha = b;
      if (trap.kind === 'spikes') {
        ctx.fillStyle = trap.sprung > 0 ? '#e8eef4' : '#8b95a3';
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(cx + i * tile * 0.24 - 5, cy + tile * 0.26);
          ctx.lineTo(cx + i * tile * 0.24, cy - tile * (trap.sprung > 0 ? 0.3 : 0.12));
          ctx.lineTo(cx + i * tile * 0.24 + 5, cy + tile * 0.26);
          ctx.fill();
        }
      } else {
        ctx.fillStyle = 'rgba(120,220,120,0.5)';
        for (let i = 0; i < 3; i++) {
          const wob = Math.sin(world.time * 3 + i * 2.1 + trap.x) * 4;
          ctx.beginPath();
          ctx.arc(cx + (i - 1) * tile * 0.22 + wob, cy + Math.sin(world.time * 2 + i) * 4, tile * 0.14, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#b8ffb8';
        ctx.font = `bold ${Math.floor(tile * 0.34)}px Georgia, serif`;
        ctx.textAlign = 'center';
        ctx.fillText('☠', cx, cy + tile * 0.12);
      }
      ctx.globalAlpha = 1;
    }
    for (const tp of world.teleporters) {
      const b = brightness(tp.x, tp.y);
      if (b < 0.1) continue;
      const cx = (tp.x + 0.5) * tile - camX, cy = (tp.y + 0.5) * tile - camY;
      ctx.globalAlpha = b;
      ctx.strokeStyle = '#a8f0ff';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, tile * 0.36, world.time * 2, world.time * 2 + Math.PI * 1.6); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, tile * 0.24, -world.time * 3, -world.time * 3 + Math.PI * 1.6); ctx.stroke();
      ctx.fillStyle = '#a8f0ff';
      ctx.font = `${Math.floor(tile * 0.36)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillText('ᚱ', cx, cy + tile * 0.13);
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1;
    }
    if (world.plate) {
      const b = brightness(world.plate.x, world.plate.y);
      if (b > 0.1) {
        const cx = (world.plate.x + 0.5) * tile - camX, cy = (world.plate.y + 0.5) * tile - camY;
        ctx.globalAlpha = b;
        ctx.fillStyle = world.plate.pressed ? '#7dffc4' : '#c9a24b';
        ctx.beginPath(); ctx.arc(cx, cy, tile * 0.3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#10131c';
        ctx.font = `bold ${Math.floor(tile * 0.36)}px Georgia, serif`;
        ctx.textAlign = 'center';
        ctx.fillText('◉', cx, cy + tile * 0.13);
        ctx.globalAlpha = 1;
      }
    }
    if (world.shrine && !world.shrine.used) {
      const b = brightness(world.shrine.x, world.shrine.y);
      if (b > 0.08) {
        const cx = (world.shrine.x + 0.5) * tile - camX, cy = (world.shrine.y + 0.5) * tile - camY;
        ctx.globalAlpha = b;
        const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, tile * 0.7);
        grad.addColorStop(0, 'rgba(230,200,255,0.85)');
        grad.addColorStop(1, 'rgba(230,200,255,0)');
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.arc(cx, cy, tile * 0.7, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#f3e8ff';
        ctx.font = `${Math.floor(tile * 0.52)}px Georgia, serif`;
        ctx.textAlign = 'center';
        ctx.fillText('✧', cx, cy + tile * 0.18);
        ctx.font = 'bold 10px Georgia, serif';
        ctx.fillText('SHRINE', cx, cy - tile * 0.42);
        ctx.globalAlpha = 1;
      }
    }
    for (const torch of world.torches) {
      const b = brightness(torch.x, torch.y);
      if (b < 0.25) continue;
      const cx = (torch.x + 0.5) * tile - camX, cy = (torch.y + 0.5) * tile - camY;
      const flicker = 0.85 + Math.sin(world.time * 11 + torch.phase) * 0.15;
      ctx.globalAlpha = b * 0.9;
      const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, tile * 0.85 * flicker);
      grad.addColorStop(0, 'rgba(255,190,90,0.5)');
      grad.addColorStop(1, 'rgba(255,140,40,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(cx, cy, tile * 0.85 * flicker, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffcf7a';
      ctx.beginPath(); ctx.arc(cx, cy, 3.2 * flicker, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  drawItems(world, tile, camX, camY, brightness) {
    const { ctx } = this;
    for (const key of world.keys) {
      if (key.taken) continue;
      const b = Math.max(brightness(key.x, key.y), world.explored[key.y][key.x] ? 0.75 : 0);
      if (b < 0.08) continue;
      const cx = (key.x + 0.5) * tile - camX;
      const cy = (key.y + 0.5) * tile - camY + Math.sin(world.time * 3 + key.x) * 3;
      ctx.globalAlpha = b;
      const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, tile * 0.55);
      grad.addColorStop(0, key.color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = b * 0.55;
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(cx, cy, tile * 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = b;
      ctx.strokeStyle = key.color;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx - tile * 0.14, cy, tile * 0.15, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy); ctx.lineTo(cx + tile * 0.3, cy);
      ctx.moveTo(cx + tile * 0.2, cy); ctx.lineTo(cx + tile * 0.2, cy + tile * 0.14);
      ctx.moveTo(cx + tile * 0.3, cy); ctx.lineTo(cx + tile * 0.3, cy + tile * 0.18);
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.fillStyle = key.color;
      ctx.font = 'bold 10px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(key.label.toUpperCase(), cx, cy - tile * 0.42);
      ctx.globalAlpha = 1;
    }
    for (const item of world.loot) {
      if (item.taken) continue;
      const meta = LOOT[item.kind];
      const greedyGlow = world.perks.has('greedy') && (item.kind === 'gem' || item.kind === 'chest' || item.kind === 'relic');
      const b = Math.max(brightness(item.x, item.y), greedyGlow ? 0.65 : 0);
      if (b < 0.1) continue;
      const cx = (item.x + 0.5) * tile - camX;
      const cy = (item.y + 0.5) * tile - camY + Math.sin(world.time * 2.6 + item.bob) * 2.5;
      ctx.globalAlpha = b;
      if (item.kind === 'chest' || item.kind === 'relic') {
        ctx.fillStyle = item.kind === 'chest' ? '#7a5320' : '#4e3573';
        ctx.fillRect(cx - tile * 0.3, cy - tile * 0.2, tile * 0.6, tile * 0.42);
        ctx.fillStyle = meta.color;
        ctx.fillRect(cx - tile * 0.3, cy - tile * 0.24, tile * 0.6, tile * 0.12);
        ctx.fillRect(cx - 3, cy - tile * 0.1, 6, tile * 0.18);
        ctx.font = 'bold 9px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText(item.kind === 'chest' ? 'CHEST +500' : 'RELIC +750', cx, cy - tile * 0.36);
      } else {
        ctx.fillStyle = 'rgba(8,10,16,0.55)';
        ctx.beginPath(); ctx.arc(cx, cy, tile * 0.29, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = meta.color;
        ctx.stroke();
        ctx.fillStyle = meta.color;
        ctx.font = `${Math.floor(tile * 0.42)}px Georgia, serif`;
        ctx.textAlign = 'center';
        ctx.fillText(meta.glyph, cx, cy + tile * 0.15);
      }
      ctx.globalAlpha = 1;
    }
  }

  drawDoors(world, tile, camX, camY, brightness) {
    const { ctx } = this;
    for (const gate of world.gates) {
      const b = Math.max(brightness(gate.x, gate.y), world.explored[gate.y][gate.x] ? 0.6 : 0);
      if (b < 0.08) continue;
      const sx = gate.x * tile - camX, sy = gate.y * tile - camY;
      ctx.globalAlpha = b;
      ctx.fillStyle = gate.open ? 'rgba(120,140,160,0.25)' : '#3c4654';
      ctx.fillRect(sx + 2, sy + 2, tile - 4, tile - 4);
      if (!gate.open) {
        ctx.strokeStyle = '#aeb9c6';
        ctx.lineWidth = 3;
        for (let i = 1; i <= 3; i++) {
          ctx.beginPath();
          ctx.moveTo(sx + (tile / 4) * i, sy + 3);
          ctx.lineTo(sx + (tile / 4) * i, sy + tile - 3);
          ctx.stroke();
        }
        ctx.lineWidth = 1;
      }
      ctx.globalAlpha = 1;
    }
    for (const door of world.doors) {
      const b = Math.max(brightness(door.x, door.y), world.explored[door.y][door.x] ? 0.8 : 0);
      if (b < 0.08) continue;
      const sx = door.x * tile - camX, sy = door.y * tile - camY;
      ctx.globalAlpha = b;
      if (door.open) {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(sx + 3, sy + 3, tile - 6, tile - 6);
        ctx.strokeStyle = door.color;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(sx + 3, sy + 3, tile - 6, tile - 6);
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle = '#4a3421';
        ctx.fillRect(sx + 1, sy + 1, tile - 2, tile - 2);
        ctx.fillStyle = '#5f4429';
        for (let i = 0; i < 3; i++) ctx.fillRect(sx + 3 + i * (tile / 3), sy + 3, tile / 3 - 5, tile - 6);
        ctx.strokeStyle = door.color;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(sx + 2, sy + 2, tile - 4, tile - 4);
        ctx.fillStyle = door.color;
        ctx.beginPath(); ctx.arc(sx + tile / 2, sy + tile / 2, tile * 0.16, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#10131c';
        ctx.font = `bold ${Math.floor(tile * 0.3)}px Georgia, serif`;
        ctx.textAlign = 'center';
        ctx.fillText('⚿', sx + tile / 2, sy + tile / 2 + tile * 0.11);
        ctx.fillStyle = door.color;
        ctx.font = 'bold 9px Georgia, serif';
        ctx.fillText('LOCKED', sx + tile / 2, sy - 3);
        ctx.lineWidth = 1;
      }
      ctx.globalAlpha = 1;
    }
  }

  drawFoe(world, foe, tile, camX, camY, brightness) {
    const { ctx } = this;
    const tx = Math.floor(foe.x), ty = Math.floor(foe.y);
    const b = brightness(tx, ty);
    if (b < 0.14) return;
    const cx = foe.x * tile - camX;
    const cy = foe.y * tile - camY + Math.sin(foe.phase * 6) * 2;
    const r = foe.radius * tile * 1.25;
    ctx.globalAlpha = Math.min(1, b + 0.25);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath(); ctx.ellipse(cx, cy + r * 0.95, r * 0.9, r * 0.32, 0, 0, Math.PI * 2); ctx.fill();
    if (foe.kind === 'spider') {
      ctx.strokeStyle = foe.color;
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI + foe.phase * 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * r * 1.5, cy + Math.sin(a) * r * 0.9 + 4);
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx - Math.cos(a) * r * 1.5, cy + Math.sin(a) * r * 0.9 + 4);
        ctx.stroke();
      }
      ctx.lineWidth = 1;
    }
    const body = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.4, r * 0.2, cx, cy, r * 1.2);
    body.addColorStop(0, foe.color);
    body.addColorStop(1, '#14101e');
    ctx.fillStyle = body;
    ctx.beginPath();
    if (foe.kind === 'wisp') {
      ctx.moveTo(cx, cy - r * 1.25);
      ctx.quadraticCurveTo(cx + r, cy - r * 0.2, cx + r * 0.55, cy + r * 0.9);
      ctx.quadraticCurveTo(cx, cy + r * 0.45, cx - r * 0.55, cy + r * 0.9);
      ctx.quadraticCurveTo(cx - r, cy - r * 0.2, cx, cy - r * 1.25);
    } else if (foe.kind === 'brute') {
      ctx.roundRect(cx - r, cy - r * 1.05, r * 2, r * 2.05, r * 0.35);
    } else {
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
    }
    ctx.fill();
    if (foe.kind === 'patroller') { // warden's own lantern
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(cx + r * 0.95, cy + r * 0.25, r * 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#8a6a2a';
      ctx.strokeRect(cx + r * 0.78, cy + r * 0.02, r * 0.34, r * 0.46);
    }
    if (foe.kind === 'stalker') { // hood peak
      ctx.fillStyle = '#241a3d';
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 1.45);
      ctx.lineTo(cx + r * 0.75, cy - r * 0.35);
      ctx.lineTo(cx - r * 0.75, cy - r * 0.35);
      ctx.closePath(); ctx.fill();
    }
    // Eyes track the player.
    const look = Math.atan2(world.player.y - foe.y, world.player.x - foe.x);
    const ex = Math.cos(look) * r * 0.22, ey = Math.sin(look) * r * 0.16;
    ctx.fillStyle = foe.stun > 0 ? '#9aa5b1' : '#fff6d8';
    ctx.beginPath(); ctx.arc(cx - r * 0.32 + ex, cy - r * 0.18 + ey, r * 0.15, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + r * 0.32 + ex, cy - r * 0.18 + ey, r * 0.15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#10131c';
    ctx.beginPath(); ctx.arc(cx - r * 0.32 + ex * 1.5, cy - r * 0.18 + ey * 1.5, r * 0.07, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + r * 0.32 + ex * 1.5, cy - r * 0.18 + ey * 1.5, r * 0.07, 0, Math.PI * 2); ctx.fill();
    if (foe.alert > 0.15 && foe.stun <= 0) {
      ctx.fillStyle = '#ff5c7a';
      ctx.font = `bold ${Math.floor(tile * 0.5)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillText('!', cx, cy - r * 1.55);
    }
    if (foe.stun > 0) {
      ctx.fillStyle = '#fff3b0';
      ctx.font = `${Math.floor(tile * 0.36)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillText('✦ ✦', cx, cy - r * 1.45);
    }
    ctx.globalAlpha = 1;
  }

  drawPlayer(world, tile, camX, camY) {
    const { ctx } = this;
    const p = world.player;
    const cx = p.x * tile - camX;
    const bob = p.moving ? Math.abs(Math.sin(world.time * 10)) * 3 : Math.sin(world.time * 2.2) * 1.2;
    const cy = p.y * tile - camY - bob;
    const r = tile * 0.34;
    if (p.hurtTimer > 0 && Math.floor(world.time * 14) % 2 === 0) ctx.globalAlpha = 0.55;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath(); ctx.ellipse(cx, cy + r * 1.25 + bob, r * 0.95, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
    // Cloak.
    const cloak = ctx.createLinearGradient(cx, cy - r, cx, cy + r * 1.3);
    cloak.addColorStop(0, '#2e6f6a');
    cloak.addColorStop(1, '#173d3c');
    ctx.fillStyle = cloak;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 1.05);
    ctx.quadraticCurveTo(cx + r * 1.05, cy - r * 0.2, cx + r * 0.8, cy + r * 1.25);
    ctx.quadraticCurveTo(cx, cy + r * 0.95, cx - r * 0.8, cy + r * 1.25);
    ctx.quadraticCurveTo(cx - r * 1.05, cy - r * 0.2, cx, cy - r * 1.05);
    ctx.fill();
    ctx.strokeStyle = '#ffd97a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.8, cy + r * 1.2);
    ctx.quadraticCurveTo(cx, cy + r * 0.92, cx + r * 0.8, cy + r * 1.2);
    ctx.stroke();
    ctx.lineWidth = 1;
    // Face and wide cartographer's hat.
    ctx.fillStyle = '#f2c79b';
    ctx.beginPath(); ctx.arc(cx, cy - r * 0.52, r * 0.46, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#10131c';
    ctx.beginPath(); ctx.arc(cx - r * 0.16 + p.face * 2, cy - r * 0.55, 2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + r * 0.16 + p.face * 2, cy - r * 0.55, 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8a5a2e';
    ctx.beginPath(); ctx.ellipse(cx, cy - r * 0.86, r * 0.85, r * 0.24, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#a56c36';
    ctx.beginPath(); ctx.ellipse(cx, cy - r * 1.02, r * 0.48, r * 0.34, 0, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd97a';
    ctx.fillRect(cx - r * 0.48, cy - r * 0.94, r * 0.96, 3);
    // Lantern held out toward facing.
    const lx = cx + p.face * r * 1.05;
    const ly = cy + r * 0.25 + Math.sin(world.time * 3.4) * 2;
    const lamp = ctx.createRadialGradient(lx, ly, 1, lx, ly, tile * 0.55);
    lamp.addColorStop(0, 'rgba(255,230,160,0.95)');
    lamp.addColorStop(1, 'rgba(255,180,80,0)');
    ctx.fillStyle = lamp;
    ctx.beginPath(); ctx.arc(lx, ly, tile * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#5c4322';
    ctx.lineWidth = 2;
    ctx.strokeRect(lx - 5, ly - 7, 10, 14);
    ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(lx - 3.5, ly - 5, 7, 10);
    ctx.lineWidth = 1;
    // Rolled map on the back.
    ctx.save();
    ctx.translate(cx - p.face * r * 0.55, cy + r * 0.15);
    ctx.rotate(0.7 * p.face);
    ctx.fillStyle = '#e8dcc0';
    ctx.fillRect(-3, -r * 0.75, 6, r * 1.5);
    ctx.fillStyle = '#c9b98f';
    ctx.fillRect(-3, -r * 0.75, 6, 4);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // ---- sidebar ---------------------------------------------------------------
  panel(x, y, w, h, title) {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(16,20,30,0.92)';
    ctx.strokeStyle = 'rgba(255,217,122,0.35)';
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill(); ctx.stroke();
    if (title) {
      ctx.fillStyle = '#ffd97a';
      ctx.font = 'bold 11px Georgia, serif';
      ctx.textAlign = 'left';
      ctx.fillText(title.toUpperCase(), x + 12, y + 18);
    }
  }

  bar(x, y, w, frac, color, label, value) {
    const { ctx } = this;
    ctx.fillStyle = '#e8e2d2';
    ctx.font = 'bold 11px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, x, y + 10);
    ctx.textAlign = 'right';
    ctx.fillText(value, x + w, y + 10);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath(); ctx.roundRect(x, y + 14, w, 9, 4); ctx.fill();
    ctx.fillStyle = color;
    if (frac > 0.01) {
      ctx.beginPath(); ctx.roundRect(x, y + 14, Math.max(8, w * Math.min(1, frac)), 9, 4); ctx.fill();
    }
  }

  drawMinimap(world, x, y, w, h) {
    const { ctx } = this;
    const cell = Math.min(w / world.w, h / world.h);
    const ox = x + (w - cell * world.w) / 2;
    const oy = y + (h - cell * world.h) / 2;
    ctx.fillStyle = '#0a0e16';
    ctx.fillRect(x, y, w, h);
    for (let ty = 0; ty < world.h; ty++) {
      for (let tx = 0; tx < world.w; tx++) {
        if (!world.explored[ty][tx]) continue;
        ctx.fillStyle = world.grid[ty][tx] === WALL ? '#39445a' : '#a8b8a0';
        ctx.fillRect(ox + tx * cell, oy + ty * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
    const dot = (tx, ty, color, r = 3) => {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(ox + (tx + 0.5) * cell, oy + (ty + 0.5) * cell, r, 0, Math.PI * 2); ctx.fill();
    };
    if (world.explored[world.exit[1]][world.exit[0]]) dot(world.exit[0], world.exit[1], world.cfg.palette.accent, 4.5);
    for (const key of world.keys) if (!key.taken && world.explored[key.y][key.x]) dot(key.x, key.y, key.color, 3.5);
    for (const door of world.doors) if (!door.open && world.explored[door.y][door.x]) dot(door.x, door.y, '#ff5c7a', 3.5);
    for (const foe of world.foes) {
      const tx = Math.floor(foe.x), ty = Math.floor(foe.y);
      if (world.explored[ty]?.[tx] && Math.hypot(foe.x - world.player.x, foe.y - world.player.y) < world.lightRadius() + 1) dot(tx, ty, foe.color, 3);
    }
    // Player arrow.
    const px = ox + world.player.x * cell, py = oy + world.player.y * cell;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#10131c';
    ctx.beginPath(); ctx.arc(px, py, 4.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffd97a';
    ctx.beginPath(); ctx.arc(px, py, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,122,0.4)';
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  drawSidebar(world) {
    const { ctx } = this;
    const x = this.w - SIDEBAR;
    const grad = ctx.createLinearGradient(x, 0, this.w, 0);
    grad.addColorStop(0, '#121826');
    grad.addColorStop(1, '#0b0f18');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, SIDEBAR, this.h);
    ctx.fillStyle = '#ffd97a';
    ctx.fillRect(x, 0, 2, this.h);
    const inner = x + 14;
    const iw = SIDEBAR - 28;
    const p = world.player;

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd97a';
    ctx.font = 'bold 21px Georgia, serif';
    ctx.fillText('LANTERN DEEP', inner, 30);
    ctx.fillStyle = '#c9d4e4';
    ctx.font = '13px Georgia, serif';
    ctx.fillText(`Depth ${world.depthIndex + 1} of ${DEPTHS.length} — ${world.cfg.name}`, inner, 50);
    ctx.fillStyle = '#8fa0b8';
    ctx.font = 'italic 11.5px Georgia, serif';
    this.wrap(world.messageTimer > 0 ? world.message : world.cfg.lore, inner, 68, iw, 14, 2);

    // Timer and score: the counted run.
    this.panel(inner, 92, iw, 54);
    ctx.fillStyle = '#8fa0b8';
    ctx.font = 'bold 10px Georgia, serif';
    ctx.fillText('TIME', inner + 12, 110);
    ctx.fillText('SCORE', inner + 92, 110);
    ctx.fillText('EXPLORED', inner + 212, 110);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px Georgia, serif';
    ctx.fillText(formatTime(world.depthTime), inner + 12, 136);
    ctx.fillStyle = '#ffd97a';
    ctx.fillText(p.score.toLocaleString('en-US'), inner + 92, 136);
    ctx.fillStyle = '#7dffc4';
    ctx.fillText(`${world.exploredPct()}%`, inner + 212, 136);
    if (p.combo > 1) {
      ctx.fillStyle = '#ffb35c';
      ctx.font = 'bold 9.5px Georgia, serif';
      ctx.fillText(`COMBO ×${p.combo}`, inner + 148, 110);
    }

    this.panel(inner, 154, iw, 104, 'Cartographer');
    this.bar(inner + 12, 176, iw - 24, p.hp / p.maxHp, p.hp > 30 ? '#ff6b81' : '#ff2e4d', '♥ Health', `${Math.ceil(p.hp)}/${p.maxHp}`);
    this.bar(inner + 12, 204, iw - 24, p.oil / 100, '#ffb35c', '◍ Lantern oil', `${Math.floor(p.oil)}%`);
    this.bar(inner + 12, 232, iw - 24, p.stamina / 100, '#7dd8ff', '» Stamina', `${Math.floor(p.stamina)}`);

    // Objective and compass.
    this.panel(inner, 266, iw, 62, 'Objective');
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14.5px Georgia, serif';
    ctx.fillText(world.objective(), inner + 12, 300);
    const target = world.compassTarget();
    const angle = Math.atan2(target.y - p.y, target.x - p.x);
    const dist = Math.round(Math.hypot(target.x - p.x, target.y - p.y));
    const cx = inner + iw - 30, cy = 297;
    ctx.strokeStyle = '#ffd97a';
    ctx.beginPath(); ctx.arc(cx, cy, 17, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffd97a';
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(13, 0); ctx.lineTo(-7, -5); ctx.lineTo(-3, 0); ctx.lineTo(-7, 5);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#8fa0b8';
    ctx.font = '11.5px Georgia, serif';
    ctx.fillText(`${target.label} · ${dist} paces`, inner + 12, 319);

    // The map that fills as you go.
    const mapY = 336;
    const mapH = Math.min(196, Math.max(120, this.h - mapY - 252));
    this.panel(inner, mapY, iw, mapH + 30, 'Map — fills as you explore (M)');
    this.drawMinimap(world, inner + 8, mapY + 24, iw - 16, mapH);

    // Inventory.
    const invY = mapY + mapH + 38;
    this.panel(inner, invY, iw, 98, 'Pack');
    const items = [
      ['✦', 'Flares [F]', p.flares, '#fff3b0'],
      ['✸', 'Bombs [B]', p.bombs, '#c9ced6'],
      ['♥', 'Draughts [Q]', p.potions, '#ff6b81'],
      ['◆', 'Gems', p.gems, '#7dffc4'],
      ['●', 'Coins', p.coins, '#ffd97a'],
      ['♛', 'Relic', p.relic ? 1 : 0, '#e6c8ff'],
    ];
    items.forEach(([glyph, label, count, color], i) => {
      const col = i % 3, row = Math.floor(i / 3);
      const ix = inner + 12 + col * ((iw - 24) / 3);
      const iy = invY + 38 + row * 30;
      ctx.fillStyle = color;
      ctx.font = '17px Georgia, serif';
      ctx.fillText(glyph, ix, iy);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 15px Georgia, serif';
      ctx.fillText(`×${count}`, ix + 20, iy);
      ctx.fillStyle = '#8fa0b8';
      ctx.font = '9.5px Georgia, serif';
      ctx.fillText(label, ix, iy + 12);
    });
    const keyText = world.keys.map((k) => `${p.keys[k.kind] ? '⚿' : '·'} ${k.label}`).join('   ');
    ctx.fillStyle = '#ffd97a';
    ctx.font = 'bold 11.5px Georgia, serif';
    ctx.fillText(keyText || 'No locked doors on this depth', inner + 12, invY + 92);

    const footY = invY + 106;
    ctx.fillStyle = '#8fa0b8';
    ctx.font = '11.5px Georgia, serif';
    const perks = [...world.perks].length ? `Perks: ${[...world.perks].join(', ')}` : 'Perks: none yet — find a shrine';
    this.wrap(perks, inner, footY + 12, iw, 14, 2);
    ctx.fillText('WASD/arrows move · Shift sprint · Space dash', inner, this.h - 42);
    ctx.fillText('Click a tile to pathfind · F flare · B bomb · Q heal', inner, this.h - 26);
    ctx.fillText('M map · H help · P pause · N mute', inner, this.h - 10);
  }

  wrap(text, x, y, maxWidth, lineHeight, maxLines = 4) {
    const { ctx } = this;
    const words = String(text).split(' ');
    let line = '';
    let lines = 0;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, y + lines * lineHeight);
        lines++;
        if (lines >= maxLines) return;
        line = word;
      } else line = test;
    }
    if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineHeight);
  }

  drawToasts(world) {
    const { ctx } = this;
    world.toasts.forEach((toast, i) => {
      const age = world.time - toast.born;
      const alpha = Math.min(1, age * 5, Math.max(0, (4.2 - age) * 1.5));
      const w = 380, h = toast.sub ? 52 : 36;
      const x = 18, y = 16 + i * (h + 8);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(12,16,26,0.9)';
      ctx.strokeStyle = 'rgba(255,217,122,0.55)';
      ctx.beginPath(); ctx.roundRect(x, y, w, h, 9); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffd97a';
      ctx.font = 'bold 15px Georgia, serif';
      ctx.textAlign = 'left';
      ctx.fillText(toast.text, x + 14, y + 22);
      if (toast.sub) {
        ctx.fillStyle = '#c9d4e4';
        ctx.font = '12px Georgia, serif';
        this.wrap(toast.sub, x + 14, y + 40, w - 28, 14, 1);
      }
      ctx.globalAlpha = 1;
    });
  }

  button(x, y, w, h, label, action, primary = false) {
    const { ctx } = this;
    ctx.fillStyle = primary ? '#c9932e' : 'rgba(24,32,48,0.95)';
    ctx.strokeStyle = primary ? '#ffd97a' : 'rgba(255,217,122,0.5)';
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 9); ctx.fill(); ctx.stroke();
    ctx.fillStyle = primary ? '#171106' : '#f2ead2';
    ctx.font = 'bold 15px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + w / 2, y + h / 2 + 5);
    this.buttons.push({ x, y, w, h, action });
  }

  overlayPanel(w, h) {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(4,6,11,0.72)';
    ctx.fillRect(0, 0, this.w - SIDEBAR, this.h);
    const x = (this.w - SIDEBAR - w) / 2;
    const y = (this.h - h) / 2;
    ctx.fillStyle = 'rgba(15,20,32,0.97)';
    ctx.strokeStyle = 'rgba(255,217,122,0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 1;
    return { x, y };
  }

  drawTitle(world) {
    const { ctx } = this;
    const viewW = this.w - SIDEBAR;
    ctx.fillStyle = 'rgba(4,6,11,0.55)';
    ctx.fillRect(0, 0, viewW, this.h);
    const cx = viewW / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd97a';
    ctx.font = 'bold 64px Georgia, serif';
    ctx.shadowColor = 'rgba(255,180,80,0.65)';
    ctx.shadowBlur = 26;
    ctx.fillText('LANTERN DEEP', cx, 118);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#e8e2d2';
    ctx.font = 'italic 17px Georgia, serif';
    ctx.fillText('Twelve maze depths. One lantern. A map you draw by surviving.', cx, 150);
    ctx.font = '14px Georgia, serif';
    ctx.fillStyle = '#b9c7da';
    ctx.fillText('Find the key, open the locked door, dodge five kinds of hunters,', cx, 178);
    ctx.fillText('fill in the map, grab the relic — and reach the glowing way down.', cx, 198);

    const bx = cx - 150;
    this.button(bx, 224, 300, 48, `▶  Descend — Depth 1`, 'start', true);
    this.button(bx, 282, 146, 42, '☀ Daily seed', 'daily');
    this.button(bx + 154, 282, 146, 42, '? How to play', 'help');
    const diffLabel = { story: 'Story', normal: 'Normal', deep: 'Deep Dark' }[world.save.settings.difficulty];
    this.button(bx, 334, 146, 42, `Difficulty: ${diffLabel}`, 'difficulty');
    this.button(bx + 154, 334, 146, 42, world.save.settings.muted ? 'Sound: off' : 'Sound: on', 'mute');

    // Depth select: unlocked depths with best scores.
    ctx.fillStyle = '#ffd97a';
    ctx.font = 'bold 13px Georgia, serif';
    ctx.fillText('CHOOSE A DEPTH', cx, 408);
    const cols = 6, cellW = 118, cellH = 58;
    const gridX = cx - (cols * cellW) / 2;
    DEPTHS.forEach((depth, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const x = gridX + col * cellW + 4, y = 420 + row * (cellH + 8);
      const unlocked = i < world.save.unlocked;
      ctx.fillStyle = unlocked ? 'rgba(28,38,56,0.95)' : 'rgba(16,20,30,0.8)';
      ctx.strokeStyle = unlocked ? 'rgba(255,217,122,0.55)' : 'rgba(120,135,160,0.3)';
      ctx.beginPath(); ctx.roundRect(x, y, cellW - 8, cellH, 9); ctx.fill(); ctx.stroke();
      ctx.fillStyle = unlocked ? '#ffffff' : '#66738a';
      ctx.font = 'bold 15px Georgia, serif';
      ctx.fillText(unlocked ? `${i + 1}` : '🔒', x + (cellW - 8) / 2, y + 21);
      ctx.font = '10px Georgia, serif';
      ctx.fillStyle = unlocked ? '#c9d4e4' : '#55627a';
      this.wrap(depth.name.replace('The ', ''), x + (cellW - 8) / 2, y + 36, cellW - 18, 11, 1);
      const best = world.save.best[String(i + 1)];
      ctx.fillStyle = '#ffd97a';
      ctx.font = '10px Georgia, serif';
      if (best) ctx.fillText(`best ${best.score.toLocaleString('en-US')}`, x + (cellW - 8) / 2, y + 50);
      if (unlocked) this.buttons.push({ x, y, w: cellW - 8, h: cellH, action: `depth:${i}` });
    });
    ctx.fillStyle = '#8fa0b8';
    ctx.font = '12.5px Georgia, serif';
    const ach = world.save.achievements.length;
    ctx.fillText(`Runs: ${world.save.runs} · Best run score: ${world.save.totalScore.toLocaleString('en-US')} · Achievements: ${ach}/${ACHIEVEMENTS.length}`, cx, 420 + 2 * (cellH + 8) + 26);
    ctx.fillText('WASD / arrows / click-to-pathfind · Shift sprint · Space dash · F flare · B bomb · Q heal · M map', cx, this.h - 22);
  }

  drawHelp(world) {
    const { ctx } = this;
    const { x, y } = this.overlayPanel(680, 600);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd97a';
    ctx.font = 'bold 28px Georgia, serif';
    ctx.fillText('How to play', x + 34, y + 48);
    ctx.fillStyle = '#e8e2d2';
    ctx.font = '14.5px Georgia, serif';
    const lines = [
      'You are a cartographer descending twelve procedurally generated maze',
      'depths. Each depth is built by a different generator (backtracker,',
      'Kruskal, Prim) and braided with loops so chases can be escaped.',
      '',
      'Goal: find each key in the dead ends, open its locked door, and reach',
      'the glowing WAY DOWN. The compass (top right) points at your objective.',
      'Your map fills in as you explore — press M for the full chart.',
      '',
      'Lantern oil burns down and shrinks your light. Grab oil, gems, coins,',
      'scrolls, chests and the Depth Relic. Loot combos multiply your score.',
      'Flares [F] blind hunters and chart a wide ring. Bombs [B] break cracked',
      'walls (marked ✸). Draughts [Q] heal. Dash [Space] crosses spike traps.',
      'Pressure plates open iron gates; rune circles teleport; shrines and',
      'cleared depths grant a choice of three roguelite perks.',
      '',
      'Hunters: Wardens patrol, Stalkers pathfind to you, Cinder Spiders are',
      'fast but fear bright light, Oil Wisps blink closer and drink your oil,',
      'Gate Brutes guard keys and charge in straight lines. A red ! means seen.',
      '',
      'Score: loot + combos + doors + exploration + time bonus + untouched',
      'bonus + relic. Progress, best scores and achievements save locally.',
    ];
    lines.forEach((line, i) => ctx.fillText(line, x + 34, y + 84 + i * 20.5));
    this.button(x + 34, y + 600 - 62, 180, 42, '← Back', 'back', true);
    this.button(x + 466, y + 600 - 62, 180, 42, '▶ Descend', 'start');
  }

  drawPause(world) {
    const { ctx } = this;
    const { x, y } = this.overlayPanel(420, 360);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd97a';
    ctx.font = 'bold 32px Georgia, serif';
    ctx.fillText('Paused', x + 210, y + 58);
    ctx.fillStyle = '#c9d4e4';
    ctx.font = '14px Georgia, serif';
    ctx.fillText(`Depth ${world.depthIndex + 1} — ${world.cfg.name} · ${formatTime(world.depthTime)} · score ${world.player.score.toLocaleString('en-US')}`, x + 210, y + 88);
    this.button(x + 70, y + 116, 280, 46, '▶ Resume', 'resume', true);
    this.button(x + 70, y + 172, 280, 46, '↻ Restart depth', 'restart');
    this.button(x + 70, y + 228, 280, 46, '? How to play', 'help');
    this.button(x + 70, y + 284, 280, 46, '⌂ Title screen', 'title');
  }

  drawBigMap(world) {
    const { ctx } = this;
    const { x, y } = this.overlayPanel(760, 600);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd97a';
    ctx.font = 'bold 24px Georgia, serif';
    ctx.fillText(`Chart — Depth ${world.depthIndex + 1}: ${world.cfg.name}`, x + 30, y + 42);
    ctx.fillStyle = '#c9d4e4';
    ctx.font = '13.5px Georgia, serif';
    ctx.fillText(`Explored ${world.exploredPct()}% · white dot is you · gold is the way down · red is a locked door`, x + 30, y + 66);
    this.drawMinimap(world, x + 30, y + 82, 700, 440);
    this.button(x + 30, y + 536, 180, 42, '← Back to maze', 'back', true);
    ctx.fillStyle = '#8fa0b8';
    ctx.font = '12.5px Georgia, serif';
    ctx.fillText('Unexplored halls stay blank: the chart is only what your lantern has seen.', x + 230, y + 562);
  }

  drawPerks(world, heading) {
    const { ctx } = this;
    const { x, y } = this.overlayPanel(780, 380);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd97a';
    ctx.font = 'bold 28px Georgia, serif';
    ctx.fillText(heading, x + 390, y + 52);
    ctx.fillStyle = '#c9d4e4';
    ctx.font = '14px Georgia, serif';
    ctx.fillText('Choose one blessing (click or press 1–3). Perks stack for the whole run.', x + 390, y + 80);
    (world.perkChoices || []).forEach((perk, i) => {
      const cardX = x + 34 + i * 248;
      ctx.fillStyle = 'rgba(28,38,56,0.97)';
      ctx.strokeStyle = 'rgba(255,217,122,0.65)';
      ctx.beginPath(); ctx.roundRect(cardX, y + 108, 232, 190, 14); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffd97a';
      ctx.font = '34px Georgia, serif';
      ctx.fillText(['✦', '♜', '✧'][i], cardX + 116, y + 162);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 18px Georgia, serif';
      this.wrapCentered(perk.name, cardX + 116, y + 196, 205, 21);
      ctx.fillStyle = '#c9d4e4';
      ctx.font = '13.5px Georgia, serif';
      this.wrapCentered(perk.text, cardX + 116, y + 238, 200, 18);
      ctx.fillStyle = '#8fa0b8';
      ctx.font = 'bold 12px Georgia, serif';
      ctx.fillText(`[${i + 1}]`, cardX + 116, y + 284);
      this.buttons.push({ x: cardX, y: y + 108, w: 232, h: 190, action: `perk:${i}` });
    });
  }

  wrapCentered(text, cx, y, maxWidth, lineHeight) {
    const { ctx } = this;
    const words = String(text).split(' ');
    let line = '';
    let lines = 0;
    ctx.textAlign = 'center';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, cx, y + lines * lineHeight);
        lines++;
        line = word;
      } else line = test;
    }
    if (line) ctx.fillText(line, cx, y + lines * lineHeight);
  }

  drawCleared(world) {
    const { ctx } = this;
    const c = world.lastClear || {};
    const { x, y } = this.overlayPanel(780, 620);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7dffc4';
    ctx.font = 'bold 36px Georgia, serif';
    ctx.fillText(`Depth ${c.depth} cleared!`, x + 390, y + 56);
    ctx.fillStyle = '#e8e2d2';
    ctx.font = 'italic 15px Georgia, serif';
    ctx.fillText(`${c.name} — charted in ${formatTime(c.time || 0)}, ${c.explored}% explored`, x + 390, y + 84);
    const rows = [
      ['Loot, doors and stuns', c.scoreBefore],
      ['Time bonus', c.timeBonus],
      [`Exploration bonus (${c.explored}%)`, c.exploreBonus],
      ['Untouched bonus', c.untouchedBonus],
      ['Depth Relic bonus', c.relicBonus],
    ];
    ctx.font = '15px Georgia, serif';
    rows.forEach(([label, value], i) => {
      const ry = y + 122 + i * 27;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#c9d4e4';
      ctx.fillText(label, x + 170, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = value > 0 ? '#ffd97a' : '#66738a';
      ctx.fillText(`+${(value || 0).toLocaleString('en-US')}`, x + 610, ry);
    });
    ctx.strokeStyle = 'rgba(255,217,122,0.5)';
    ctx.beginPath(); ctx.moveTo(x + 170, y + 262); ctx.lineTo(x + 610, y + 262); ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 19px Georgia, serif';
    ctx.fillText('Run score', x + 170, y + 292);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd97a';
    ctx.fillText((c.total || 0).toLocaleString('en-US'), x + 610, y + 292);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#c9d4e4';
    ctx.font = '14px Georgia, serif';
    ctx.fillText(`Next: Depth ${world.depthIndex + 2} — ${DEPTHS[world.depthIndex + 1]?.name || ''}. Choose a blessing to carry down:`, x + 390, y + 330);
    (world.perkChoices || []).forEach((perk, i) => {
      const cardX = x + 34 + i * 248;
      ctx.fillStyle = 'rgba(28,38,56,0.97)';
      ctx.strokeStyle = 'rgba(125,255,196,0.6)';
      ctx.beginPath(); ctx.roundRect(cardX, y + 352, 232, 168, 14); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#7dffc4';
      ctx.font = '30px Georgia, serif';
      ctx.fillText(['✦', '♜', '✧'][i], cardX + 116, y + 398);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 17px Georgia, serif';
      this.wrapCentered(perk.name, cardX + 116, y + 428, 205, 20);
      ctx.fillStyle = '#c9d4e4';
      ctx.font = '13px Georgia, serif';
      this.wrapCentered(perk.text, cardX + 116, y + 466, 200, 17);
      ctx.fillStyle = '#8fa0b8';
      ctx.font = 'bold 12px Georgia, serif';
      ctx.fillText(`[${i + 1}]`, cardX + 116, y + 508);
      this.buttons.push({ x: cardX, y: y + 352, w: 232, h: 168, action: `perk:${i}` });
    });
  }

  drawDead(world) {
    const { ctx } = this;
    const { x, y } = this.overlayPanel(560, 420);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff6b81';
    ctx.font = 'bold 38px Georgia, serif';
    ctx.fillText('The lantern goes out', x + 280, y + 66);
    ctx.fillStyle = '#e8e2d2';
    ctx.font = '15px Georgia, serif';
    ctx.fillText(`Depth ${world.depthIndex + 1} — ${world.cfg.name}`, x + 280, y + 100);
    ctx.fillText(`Survived ${formatTime(world.depthTime)} · explored ${world.exploredPct()}% · score ${world.player.score.toLocaleString('en-US')}`, x + 280, y + 128);
    ctx.fillStyle = '#8fa0b8';
    ctx.font = 'italic 13.5px Georgia, serif';
    ctx.fillText('Somewhere above, another cartographer lights a lantern.', x + 280, y + 160);
    this.button(x + 110, y + 196, 340, 48, '↻ Try this depth again', 'restart', true);
    this.button(x + 110, y + 256, 340, 48, '▶ New run from Depth 1', 'start');
    this.button(x + 110, y + 316, 340, 48, '⌂ Title screen', 'title');
  }

  drawVictory(world) {
    const { ctx } = this;
    const { x, y } = this.overlayPanel(640, 460);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd97a';
    ctx.font = 'bold 40px Georgia, serif';
    ctx.shadowColor = 'rgba(255,180,80,0.7)';
    ctx.shadowBlur = 22;
    ctx.fillText('☀ You mapped the Deep', x + 320, y + 70);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#e8e2d2';
    ctx.font = '15.5px Georgia, serif';
    ctx.fillText('All twelve depths charted. The Heart beats slower now.', x + 320, y + 106);
    ctx.font = 'bold 20px Georgia, serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`Final score ${world.player.score.toLocaleString('en-US')} · run time ${formatTime(world.runTime)}`, x + 320, y + 146);
    ctx.font = '14px Georgia, serif';
    ctx.fillStyle = '#c9d4e4';
    ctx.fillText(`Gems ${world.player.gems} · coins ${world.player.coins} · hunters stunned ${world.player.stuns} · damage taken ${world.player.damageTaken}`, x + 320, y + 178);
    ctx.fillText(`Achievements ${world.save.achievements.length}/${ACHIEVEMENTS.length} · perks carried: ${[...world.perks].join(', ') || 'none'}`, x + 320, y + 204);
    this.button(x + 150, y + 244, 340, 48, '▶ Descend again (Depth 1)', 'start', true);
    this.button(x + 150, y + 304, 340, 48, '☀ Daily seed run', 'daily');
    this.button(x + 150, y + 364, 340, 48, '⌂ Title screen', 'title');
  }
}

export { FOES };
