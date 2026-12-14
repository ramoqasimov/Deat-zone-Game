import { CHEST, TIER_COLORS } from '../config/balance.js';
import { buildGunModel } from './GunModel.js';

// Picks a weapon for a chest. Rarity is rolled first (rare and strong come out less often),
// then a weapon of that rarity. Weapons marked startOnly are never given by chests.
export function rollChestWeapon(weapons, rand = Math.random, weights = CHEST.weights) {
  const pool = Object.values(weapons).filter((w) => !w.startOnly);
  const byTier = {};
  for (const w of pool) (byTier[w.tier] ||= []).push(w);
  const tiers = Object.keys(byTier).filter((t) => weights[t] > 0);
  if (!tiers.length) return null;
  const total = tiers.reduce((sum, t) => sum + weights[t], 0);
  let r = rand() * total;
  let tier = tiers[tiers.length - 1];
  for (const t of tiers) {
    r -= weights[t];
    if (r < 0) {
      tier = t;
      break;
    }
  }
  const list = byTier[tier];
  return list[Math.floor(rand() * list.length)].id;
}

// Runs the chests placed in the world.
//  idle     closed, waiting for 500 money
//  opening  the lid is open and weapon models cycle above the chest (no names on screen)
//  offer    the final weapon floats above the chest; the player must press E to take it,
//           and if they do not within `offerTime` seconds it is gone (the money is not refunded)
export class Chests {
  constructor(world, weapons, callbacks = {}) {
    this.world = world;
    this.weapons = weapons; // table of weapon configs by id
    this.cb = callbacks;
    this.tickTimer = 0;
  }

  nearest(pos) {
    let best = null;
    let bd = CHEST.interactDist;
    for (const c of this.world.chests) {
      const d = Math.hypot(c.x - pos.x, c.z - pos.z);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    return best;
  }

  // Returns { ok: true, weaponId } or { ok: false, reason: 'busy' | 'money' }.
  tryOpen(chest, economy, rand = Math.random) {
    if (chest.state !== 'idle') return { ok: false, reason: 'busy' };
    if (!economy.canAfford(CHEST.price)) return { ok: false, reason: 'money' };
    const weaponId = rollChestWeapon(this.weapons, rand);
    if (!weaponId) return { ok: false, reason: 'busy' };
    economy.spend(CHEST.price);
    chest.state = 'opening';
    chest.t = 0;
    chest.offerT = 0;
    chest.weaponId = weaponId;
    this.tickTimer = 0;
    if (this.cb.onOpen) this.cb.onOpen(chest);
    return { ok: true, weaponId };
  }

  // The player presses E while a weapon is on offer. Returns { ok, weaponId }.
  take(chest) {
    if (chest.state !== 'offer') return { ok: false };
    const weaponId = chest.weaponId;
    this.close(chest);
    if (this.cb.onGrant) this.cb.onGrant(weaponId, chest);
    return { ok: true, weaponId };
  }

  anyBusy() {
    return this.world.chests.some((c) => c.state !== 'idle');
  }

  close(chest) {
    chest.state = 'idle';
    chest.t = 0;
    chest.offerT = 0;
    chest.weaponId = null;
    chest.shown = null;
    if (chest.display) chest.display.visible = false;
  }

  // Shows the 3D model of weapon `id` above the chest, with a glow in the colour of its rarity.
  show(chest, id) {
    if (!chest.display) return;
    let model = chest.models[id];
    if (!model) {
      model = buildGunModel(this.weapons[id], { arms: false }).group;
      model.scale.setScalar(1.7);
      model.visible = false;
      chest.display.add(model);
      chest.models[id] = model;
    }
    for (const [k, m] of Object.entries(chest.models)) m.visible = k === id;
    chest.shown = id;
    if (chest.ring) chest.ring.material.color.setHex(TIER_COLORS[this.weapons[id].tier] ?? TIER_COLORS.common);
    chest.display.visible = true;
  }

  update(dt) {
    const pool = Object.values(this.weapons).filter((w) => !w.startOnly).map((w) => w.id);
    for (const c of this.world.chests) {
      if (c.state === 'idle') {
        if (c.lid && c.lid.rotation.x < 0) c.lid.rotation.x = Math.min(0, c.lid.rotation.x + dt * 3); // closing
        continue;
      }
      c.t += dt;
      if (c.lid) c.lid.rotation.x = -1.25 * Math.min(1, c.t / 0.5);
      if (c.display) {
        c.display.rotation.y += dt * 1.4;
        c.display.position.y = 1.55 + Math.sin(c.t * 3) * 0.07;
      }

      if (c.state === 'opening') {
        this.tickTimer -= dt;
        if (this.tickTimer <= 0) {
          this.tickTimer = 0.12;
          const id = pool[Math.floor(Math.random() * pool.length)];
          this.show(c, id);
          if (this.cb.onTick) this.cb.onTick(id, c);
        }
        if (c.t >= CHEST.openTime) {
          c.state = 'offer';
          c.offerT = 0;
          this.show(c, c.weaponId);
          if (this.cb.onOffer) this.cb.onOffer(c.weaponId, c);
        }
      } else if (c.state === 'offer') {
        c.offerT += dt;
        if (c.offerT >= CHEST.offerTime) {
          this.close(c);
          if (this.cb.onExpire) this.cb.onExpire(c);
        }
      }
    }
  }

  reset() {
    for (const c of this.world.chests) {
      this.close(c);
      if (c.lid) c.lid.rotation.x = 0;
    }
  }
}
