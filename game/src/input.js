// Keyboard, mouse and touch input. Held keys become a movement vector each
// frame; discrete presses (flare, bomb, heal, map, pause) fire callbacks;
// clicks either hit a UI button or pathfind the cartographer to that tile.

export class Input {
  constructor(canvas, hooks) {
    this.hooks = hooks;
    this.keys = new Set();
    this.touchVector = { x: 0, y: 0 };
    window.addEventListener('keydown', (event) => {
      const key = event.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
      if (!event.repeat) hooks.onKey(key, event);
      this.keys.add(key);
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('pointerdown', (event) => {
      hooks.onPointer(event.clientX, event.clientY);
      this.touchStart = { x: event.clientX, y: event.clientY, id: event.pointerId };
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!this.touchStart || event.pointerId !== this.touchStart.id || event.pointerType === 'mouse') return;
      const dx = event.clientX - this.touchStart.x;
      const dy = event.clientY - this.touchStart.y;
      const len = Math.hypot(dx, dy);
      this.touchVector = len > 18 ? { x: dx / len, y: dy / len } : { x: 0, y: 0 };
    });
    const endTouch = () => { this.touchStart = null; this.touchVector = { x: 0, y: 0 }; };
    canvas.addEventListener('pointerup', endTouch);
    canvas.addEventListener('pointercancel', endTouch);
  }

  vector() {
    let x = 0, y = 0;
    if (this.keys.has('a') || this.keys.has('arrowleft')) x -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) x += 1;
    if (this.keys.has('w') || this.keys.has('arrowup')) y -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) y += 1;
    if (!x && !y) { x = this.touchVector.x; y = this.touchVector.y; }
    return {
      x, y,
      sprint: this.keys.has('shift'),
      dash: this.keys.has(' '),
    };
  }
}
