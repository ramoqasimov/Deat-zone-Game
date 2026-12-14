// Which weapons the player carries: slot 0 is the pistol (always there),
// slots 1 and 2 are filled from chests.
export class Loadout {
  constructor(startId = 'pistol') {
    this.startId = startId;
    this.reset();
  }

  reset() {
    this.slots = [this.startId, null, null];
    this.index = 0;
    this.last = 0;
  }

  get currentId() {
    return this.slots[this.index];
  }

  owns(id) {
    return this.slots.includes(id);
  }

  ownedIds() {
    return this.slots.filter(Boolean);
  }

  // Put a weapon into the loadout and switch to it.
  // Returns { slot, replaced, duplicate }.
  give(id) {
    const existing = this.slots.indexOf(id);
    if (existing >= 0) return { slot: existing, replaced: null, duplicate: true };

    let target = this.slots.findIndex((s, i) => i > 0 && s === null);
    let replaced = null;
    if (target < 0) {
      target = this.index > 0 ? this.index : 1; // swap the weapon in hand (never the pistol)
      replaced = this.slots[target];
    }
    this.slots[target] = id;
    this.last = this.index;
    this.index = target;
    return { slot: target, replaced, duplicate: false };
  }

  // request: 'slot0' | 'slot1' | 'slot2' | 'next' | 'prev' | 'toggle'. Returns true if the weapon changed.
  switchTo(request) {
    const n = this.slots.length;
    let target = this.index;
    if (request.startsWith('slot')) {
      target = Number(request.slice(4));
    } else if (request === 'toggle') {
      target = this.slots[this.last] && this.last !== this.index ? this.last : this.step(1);
    } else if (request === 'next') {
      target = this.step(1);
    } else if (request === 'prev') {
      target = this.step(-1);
    }
    if (!(target >= 0 && target < n) || !this.slots[target] || target === this.index) return false;
    this.last = this.index;
    this.index = target;
    return true;
  }

  step(dir) {
    const n = this.slots.length;
    let i = this.index;
    for (let k = 0; k < n; k++) {
      i = (i + dir + n) % n;
      if (this.slots[i]) return i;
    }
    return this.index;
  }
}
