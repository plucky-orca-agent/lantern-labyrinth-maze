// Keyboard, mouse click-to-move, and touch joystick input.
// Game code reads a single movement vector plus edge-triggered actions.

const KEY_DIRS = {
  KeyW: { x: 0, y: -1 }, ArrowUp: { x: 0, y: -1 },
  KeyS: { x: 0, y: 1 }, ArrowDown: { x: 0, y: 1 },
  KeyA: { x: -1, y: 0 }, ArrowLeft: { x: -1, y: 0 },
  KeyD: { x: 1, y: 0 }, ArrowRight: { x: 1, y: 0 },
};

export class Input {
  constructor(canvas, { onCanvasClick, onAction }) {
    this.keys = new Set();
    this.joyVector = { x: 0, y: 0 };
    this.touchDash = false;
    this.onAction = onAction;

    window.addEventListener('keydown', (event) => {
      if (KEY_DIRS[event.code] || event.code === 'Space') event.preventDefault();
      if (event.repeat) return;
      this.keys.add(event.code);
      if (event.code === 'KeyE') onAction('pulse');
      if (event.code === 'KeyM') onAction('mute');
      if (event.code === 'KeyP' || event.code === 'Escape') onAction('pause');
      if (event.code === 'Enter') onAction('confirm');
      if (event.code === 'KeyR') onAction('restart');
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code));
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'touch') return; // touch uses the joystick
      const rect = canvas.getBoundingClientRect();
      onCanvasClick(event.clientX - rect.left, event.clientY - rect.top);
    });

    this.setupJoystick();
    this.setupTouchButtons();
  }

  setupJoystick() {
    const base = document.getElementById('joystick');
    const knob = document.getElementById('joystick-knob');
    if (!base || !knob) return;
    let activeId = null;
    const setKnob = (dx, dy) => {
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    };
    base.addEventListener('pointerdown', (event) => {
      activeId = event.pointerId;
      base.setPointerCapture(activeId);
      move(event);
    });
    const move = (event) => {
      if (event.pointerId !== activeId) return;
      const rect = base.getBoundingClientRect();
      let dx = event.clientX - (rect.left + rect.width / 2);
      let dy = event.clientY - (rect.top + rect.height / 2);
      const len = Math.hypot(dx, dy);
      const max = rect.width / 2 - 8;
      if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
      setKnob(dx, dy);
      const dead = 7;
      this.joyVector = len < dead ? { x: 0, y: 0 } : { x: dx / max, y: dy / max };
    };
    base.addEventListener('pointermove', move);
    const end = (event) => {
      if (event.pointerId !== activeId) return;
      activeId = null;
      this.joyVector = { x: 0, y: 0 };
      setKnob(0, 0);
    };
    base.addEventListener('pointerup', end);
    base.addEventListener('pointercancel', end);
  }

  setupTouchButtons() {
    const dash = document.getElementById('touch-dash');
    const pulse = document.getElementById('touch-pulse');
    if (dash) {
      dash.addEventListener('pointerdown', (e) => { e.preventDefault(); this.touchDash = true; });
      dash.addEventListener('pointerup', () => { this.touchDash = false; });
      dash.addEventListener('pointercancel', () => { this.touchDash = false; });
    }
    if (pulse) {
      pulse.addEventListener('pointerdown', (e) => { e.preventDefault(); this.onAction('pulse'); });
    }
  }

  // Combined movement intent, normalized to length <= 1.
  moveVector() {
    let x = 0;
    let y = 0;
    for (const code of this.keys) {
      const dir = KEY_DIRS[code];
      if (dir) { x += dir.x; y += dir.y; }
    }
    if (x === 0 && y === 0) {
      x = this.joyVector.x;
      y = this.joyVector.y;
    }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y, active: len > 0.08 };
  }

  get dashHeld() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')
      || this.keys.has('Space') || this.touchDash;
  }
}
