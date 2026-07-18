/**
 * controls.js
 * Unifies keyboard (WASD / arrow keys) and a touch-driven virtual joystick
 * into a single normalized direction vector. Also reports ESC presses for
 * pause toggling. The joystick uses Pointer Events so it works uniformly
 * across touch and mouse input.
 */

DE.Controls = class Controls {
  constructor(joystickBase, joystickKnob) {
    this.keysDown = new Set();
    this.onPauseToggle = null;

    this.joystickBase = joystickBase;
    this.joystickKnob = joystickKnob;
    this.joystickActive = false;
    this.joystickVector = { x: 0, y: 0 };
    this.joystickPointerId = null;
    // Fallback only — the real radius is read live from the joystick's
    // rendered size each update, so it stays correct under the responsive
    // (viewport-based) CSS sizing regardless of device/screen size.
    this.joystickRadius = 42;

    // Sensitivity multiplier applied after the deadzone remap (0.5x-2.0x,
    // settable from Settings > Gameplay). Deadzone is a fraction of the
    // radius so small accidental finger drift near center is ignored.
    this.sensitivity = (window.DE && DE.Settings) ? DE.Settings.get('joystickSensitivity') : 0.7;
    this.deadzoneRatio = 0.12; // 12% of radius, within the recommended 10-15%

    this._bindKeyboard();
    this._bindJoystick();
  }

  setSensitivity(value) {
    this.sensitivity = Math.max(0.5, Math.min(2, value));
  }

  _bindKeyboard() {
    const moveKeys = new Set([
      'KeyW', 'KeyA', 'KeyS', 'KeyD',
      'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    ]);

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        if (this.onPauseToggle) this.onPauseToggle();
        return;
      }
      if (moveKeys.has(e.code)) {
        e.preventDefault();
        this.keysDown.add(e.code);
      }
    });

    window.addEventListener('keyup', (e) => {
      if (moveKeys.has(e.code)) {
        e.preventDefault();
        this.keysDown.delete(e.code);
      }
    });

    // Prevent focus loss / scrolling from stalling input mid-press.
    window.addEventListener('blur', () => this.keysDown.clear());
  }

  _bindJoystick() {
    if (!this.joystickBase || !this.joystickKnob) return;

    const start = (e) => {
      this.joystickActive = true;
      this.joystickPointerId = e.pointerId;
      this.joystickBase.setPointerCapture(e.pointerId);
      update(e);
    };

    const update = (e) => {
      if (!this.joystickActive || e.pointerId !== this.joystickPointerId) return;
      const rect = this.joystickBase.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;

      // Read the live rendered radius rather than a fixed pixel constant,
      // so responsive (viewport-based) CSS sizing "just works" — small
      // phones, large phones, and tablets each get a correctly scaled
      // travel radius automatically.
      const liveRadius = (rect.width / 2) * 0.82;
      this.joystickRadius = liveRadius || this.joystickRadius;

      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, this.joystickRadius);
      const angle = Math.atan2(dy, dx);
      const knobX = Math.cos(angle) * clamped;
      const knobY = Math.sin(angle) * clamped;

      // The visual knob always tracks the raw (clamped) finger position so
      // it feels physically honest, even though the movement vector below
      // is remapped through the deadzone + sensitivity curve. The base
      // translate(-50%, -50%) keeps the knob centered under any
      // percentage-based CSS size.
      this.joystickKnob.style.transform = `translate(-50%, -50%) translate(${knobX}px, ${knobY}px)`;

      const deadzone = this.joystickRadius * this.deadzoneRatio;
      if (dist < deadzone) {
        this.joystickVector = { x: 0, y: 0 };
      } else {
        const usableRange = this.joystickRadius - deadzone;
        const normalizedDist = Math.min((clamped - deadzone) / usableRange, 1);
        const magnitude = Math.min(normalizedDist * this.sensitivity, 1);
        this.joystickVector = {
          x: (dx / dist) * magnitude,
          y: (dy / dist) * magnitude,
        };
      }
    };

    const end = (e) => {
      if (e.pointerId !== this.joystickPointerId) return;
      this.joystickActive = false;
      this.joystickPointerId = null;
      this.joystickVector = { x: 0, y: 0 };
      this.joystickKnob.style.transform = 'translate(-50%, -50%)';
    };

    this.joystickBase.addEventListener('pointerdown', start);
    window.addEventListener('pointermove', update);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  /** Returns a normalized { x, y } direction vector, combining sources. */
  getDirection() {
    if (this.joystickActive) {
      return this.joystickVector;
    }

    let x = 0;
    let y = 0;
    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) x -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) x += 1;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) y -= 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) y += 1;

    if (x !== 0 && y !== 0) {
      const inv = 1 / Math.sqrt(2);
      x *= inv;
      y *= inv;
    }
    return { x, y };
  }

  reset() {
    this.keysDown.clear();
    this.joystickActive = false;
    this.joystickVector = { x: 0, y: 0 };
    if (this.joystickKnob) this.joystickKnob.style.transform = 'translate(-50%, -50%)';
  }
};
