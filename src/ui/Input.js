import { settings } from '../core/settings.js';

// Mouse and keyboard. Mouse look only counts while the pointer is locked to the canvas.
const MAX_STEP = 250; // browsers sometimes send one huge bogus mouse delta right after locking

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.lookX = 0;
    this.lookY = 0;
    this.fire = false;
    this.aimHeld = false;
    this.aimToggled = false;
    this.firePressedQ = false;
    this.reloadQ = false;
    this.switchQ = null;
    this.throwQ = null;
    this.useQ = false;
    this.flashQ = false;
    this.mapQ = false;
    this.state = { moveX: 0, moveY: 0, sprint: false, jump: false, aim: false, fire: false, firePressed: false, reload: false, switchTo: null, throwType: null, use: false, flashlight: false, minimap: false };

    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      if (Math.abs(e.movementX) > MAX_STEP || Math.abs(e.movementY) > MAX_STEP) return;
      this.lookX += e.movementX;
      this.lookY += e.movementY;
    });
    document.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      if (e.button === 0) {
        this.fire = true;
        this.firePressedQ = true;
        e.preventDefault();
      } else if (e.button === 2) {
        if (settings.aimToggle) this.aimToggled = !this.aimToggled;
        else this.aimHeld = true;
        e.preventDefault();
      }
    });
    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.fire = false;
      if (e.button === 2) this.aimHeld = false;
    });
    document.addEventListener('contextmenu', (e) => {
      if (this.locked) e.preventDefault();
    });
    document.addEventListener('wheel', (e) => {
      if (!this.locked || !e.deltaY) return;
      this.switchQ = e.deltaY > 0 ? 'next' : 'prev';
    }, { passive: true });
    document.addEventListener('keydown', (e) => {
      if (!this.locked) return;
      if (!e.repeat) {
        if (e.code === 'KeyR') this.reloadQ = true;
        else if (e.code === 'Digit1') this.switchQ = 'slot0';
        else if (e.code === 'Digit2') this.switchQ = 'slot1';
        else if (e.code === 'Digit3') this.switchQ = 'slot2';
        else if (e.code === 'KeyE') this.useQ = true;
        else if (e.code === 'KeyT') this.flashQ = true;
        else if (e.code === 'KeyM') this.mapQ = true;
        else if (e.code === 'KeyQ') this.switchQ = 'toggle';
        else if (e.code === 'KeyG') this.throwQ = 'grenade';
        else if (e.code === 'KeyF') this.throwQ = 'molotov';
      }
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      this.keys.add(e.code);
    });
    document.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.reset());
  }

  get locked() {
    return document.pointerLockElement === this.canvas;
  }

  reset() {
    this.keys.clear();
    this.fire = false;
    this.aimHeld = false;
    this.aimToggled = false;
    this.firePressedQ = false;
    this.reloadQ = false;
    this.switchQ = null;
    this.throwQ = null;
    this.useQ = false;
    this.flashQ = false;
    this.mapQ = false;
    this.lookX = 0;
    this.lookY = 0;
  }

  consumeLook() {
    const out = { dx: this.lookX, dy: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return out;
  }

  poll() {
    const k = this.keys;
    const s = this.state;
    s.moveX = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    s.moveY = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    s.sprint = k.has('ShiftLeft') || k.has('ShiftRight');
    s.jump = k.has('Space');
    s.aim = this.locked && (settings.aimToggle ? this.aimToggled : this.aimHeld);
    s.fire = this.fire && this.locked;
    s.firePressed = this.firePressedQ;
    s.reload = this.reloadQ;
    s.switchTo = this.switchQ;
    s.throwType = this.throwQ;
    s.use = this.useQ;
    s.flashlight = this.flashQ;
    s.minimap = this.mapQ;
    this.firePressedQ = false;
    this.reloadQ = false;
    this.switchQ = null;
    this.throwQ = null;
    this.useQ = false;
    this.flashQ = false;
    this.mapQ = false;
    return s;
  }
}
