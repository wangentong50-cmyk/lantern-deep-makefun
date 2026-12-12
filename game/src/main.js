// Lantern Deep entry point: wires the world, renderer, sound and input
// together, runs the frame loop, routes UI actions, and supports the
// deterministic ?shot= staging used for the entry screenshots.

import { World, storeSave } from './world.js';
import { Renderer } from './render.js';
import { SoundBank } from './audio.js';
import { Input } from './input.js';
import { SIDEBAR } from './config.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
window.addEventListener('error', (event) => {
  status.textContent = `error: ${event.message}`;
});

const sound = new SoundBank();
const world = new World(sound);
const renderer = new Renderer(canvas);
sound.setMuted(world.save.settings.muted);
renderer.resize();
window.addEventListener('resize', () => renderer.resize());

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) world.stageShot(shot);

let helpReturn = 'title';

function setScreen(screen) {
  world.screen = screen;
  status.textContent = `Lantern Deep, depth ${world.depthIndex + 1}, ${world.cfg.name}. ${world.objective()}.`;
}

function doAction(action) {
  sound.ensure();
  if (action === 'start') { world.startRun(0, false); setScreen('play'); }
  else if (action === 'daily') { world.startRun(0, true); setScreen('play'); }
  else if (action.startsWith('depth:')) { world.startRun(Number(action.slice(6)), false); setScreen('play'); }
  else if (action === 'help') { helpReturn = world.screen === 'pause' ? 'pause' : 'title'; setScreen('help'); }
  else if (action === 'back') setScreen(world.screen === 'map' ? 'play' : helpReturn);
  else if (action === 'resume') setScreen('play');
  else if (action === 'restart') { world.buildDepth(world.depthIndex, world.seedLabel, false); setScreen('play'); sound.stopAmbient(); sound.startAmbient(world.depthIndex); }
  else if (action === 'title') { sound.stopAmbient(); world.buildDepth(2, 'lantern-deep-title'); setScreen('title'); }
  else if (action === 'difficulty') {
    const order = ['story', 'normal', 'deep'];
    const next = order[(order.indexOf(world.save.settings.difficulty) + 1) % order.length];
    world.save.settings.difficulty = next;
    storeSave(world.save);
    sound.ui();
  } else if (action === 'mute') {
    world.save.settings.muted = !world.save.settings.muted;
    sound.setMuted(world.save.settings.muted);
    storeSave(world.save);
  } else if (action.startsWith('perk:')) {
    world.choosePerk(Number(action.slice(5)));
    setScreen(world.screen);
  }
}

const input = new Input(canvas, {
  onKey(key) {
    sound.ensure();
    if (world.screen === 'play') {
      if (key === 'f') world.useFlare();
      else if (key === 'b') world.useBomb();
      else if (key === 'q') world.usePotion();
      else if (key === 'm') setScreen('map');
      else if (key === 'p' || key === 'escape') setScreen('pause');
      else if (key === 'h') { helpReturn = 'play'; setScreen('help'); }
      else if (key === 'n') doAction('mute');
    } else if (world.screen === 'map') {
      if (key === 'm' || key === 'escape' || key === 'enter') setScreen('play');
    } else if (world.screen === 'pause') {
      if (key === 'p' || key === 'escape' || key === 'enter') setScreen('play');
      else if (key === 'h') { helpReturn = 'pause'; setScreen('help'); }
    } else if (world.screen === 'help') {
      if (key === 'escape' || key === 'h' || key === 'enter') setScreen(helpReturn === 'play' ? 'play' : helpReturn);
    } else if (world.screen === 'perk' || world.screen === 'cleared') {
      if (['1', '2', '3'].includes(key)) doAction(`perk:${Number(key) - 1}`);
    } else if (world.screen === 'title') {
      if (key === 'enter' || key === ' ') doAction('start');
      else if (key === 'h') doAction('help');
      else if (key === 'n') doAction('mute');
    } else if (world.screen === 'dead' || world.screen === 'victory') {
      if (key === 'enter') doAction(world.screen === 'dead' ? 'restart' : 'start');
      else if (key === 'escape') doAction('title');
    }
  },
  onPointer(clientX, clientY) {
    sound.ensure();
    for (const button of renderer.buttons) {
      if (clientX >= button.x && clientX <= button.x + button.w && clientY >= button.y && clientY <= button.y + button.h) {
        doAction(button.action);
        return;
      }
    }
    if (world.screen === 'play' && clientX < renderer.w - SIDEBAR && renderer.tile) {
      const tx = Math.floor((clientX + renderer.camX) / renderer.tile);
      const ty = Math.floor((clientY + renderer.camY) / renderer.tile);
      world.clickMove(tx, ty);
    }
  },
});

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  world.update(shot ? 0 : dt, input.vector());
  renderer.draw(world);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Exposed for local play-testing and screenshot staging checks.
window.__lanternDeep = { world, renderer, sound };
status.textContent = 'Lantern Deep loaded.';
