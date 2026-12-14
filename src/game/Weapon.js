import * as THREE from 'three';
import { settings } from '../core/settings.js';

const lerp = (a, b, t) => a + (b - a) * t;

// A hitscan weapon built from a config (rifle, shotgun...): ammo, reloading, equip time,
// spread, pellets, damage falloff and the rays that decide what each bullet hits.
export class Weapon {
  constructor(cfg, { camera, scene, world, zombies, player }, callbacks = {}) {
    this.cfg = cfg;
    this.id = cfg.id;
    this.camera = camera;
    this.scene = scene;
    this.world = world;
    this.zombies = zombies;
    this.player = player;
    this.cb = callbacks;
    this.raycaster = new THREE.Raycaster();
    this.origin = new THREE.Vector3();
    this.dir = new THREE.Vector3();
    this.shotDir = new THREE.Vector3();
    this.reset();
  }

  reset() {
    this.mag = this.cfg.mag;
    this.reserve = this.cfg.reserveStart;
    this.cooldown = 0;
    this.reloading = false;
    this.reloadT = 0;
    this.dryCool = 0;
    this.equipT = 0;
    this.queued = 0;
    this.burstLeft = 0;
    this.burstTimer = 0;
  }

  get reloadProgress() {
    return this.reloading ? Math.min(1, this.reloadT / this.cfg.reloadTime) : 0;
  }

  get equipProgress() {
    return this.cfg.equipTime > 0 ? 1 - Math.max(0, this.equipT) / this.cfg.equipTime : 1;
  }

  // Spread grows when moving or in the air, and shrinks while aiming.
  get spread() {
    const p = this.player;
    const base = this.cfg.baseSpread + this.cfg.moveSpread * p.moveFactor;
    return base * lerp(1, this.cfg.adsSpreadMul, p.adsT) * (p.grounded ? 1 : 2.5);
  }

  addReserve(n) {
    this.reserve = Math.min(this.cfg.reserveMax, this.reserve + n);
  }

  equip() {
    this.equipT = this.cfg.equipTime;
    this.reloading = false;
    this.reloadT = 0;
    this.queued = 0;
    this.burstLeft = 0;
  }

  cancelReload() {
    this.reloading = false;
    this.reloadT = 0;
    this.burstLeft = 0;
  }

  startReload() {
    this.reloading = true;
    this.reloadT = 0;
    if (this.cb.onReloadStart) this.cb.onReloadStart();
  }

  // held = fire button is down, pressed = it went down this frame
  update(dt, held, pressed, wantReload) {
    // the cooldown may go a little negative: the leftover time carries into the next shot,
    // so fire rate does not depend on the frame rate
    this.cooldown = Math.max(-0.1, this.cooldown - dt);
    if (this.dryCool > 0) this.dryCool -= dt;
    if (this.queued > 0) this.queued -= dt;
    if (pressed) this.queued = 0.2; // a click just before the gun is ready still fires

    if (this.equipT > 0) {
      this.equipT -= dt;
      return;
    }

    // the rest of a burst
    if (this.burstLeft > 0 && !this.reloading) {
      this.burstTimer -= dt;
      if (this.burstTimer <= 0) {
        if (this.mag > 0) {
          this.shoot(false);
          this.burstLeft = this.mag > 0 ? this.burstLeft - 1 : 0;
          this.burstTimer = this.cfg.burstInterval;
        } else this.burstLeft = 0;
      }
    }

    if (this.reloading) {
      this.reloadT += dt;
      if (this.reloadT >= this.cfg.reloadTime) {
        const take = Math.min(this.cfg.mag - this.mag, this.reserve);
        this.mag += take;
        this.reserve -= take;
        this.reloading = false;
        this.reloadT = 0;
      }
      return;
    }

    if (wantReload && this.mag < this.cfg.mag && this.reserve > 0 && this.burstLeft === 0) {
      this.startReload();
      return;
    }

    // Automatic reload: as soon as the magazine is empty (and there is ammo left), reload.
    if (settings.autoReload && this.mag === 0 && this.reserve > 0 && this.burstLeft === 0) {
      this.startReload();
      return;
    }

    const wantShot = this.cfg.auto ? held : this.queued > 0;
    if (!wantShot) {
      if (this.cooldown < 0) this.cooldown = 0; // idle time is not saved up
      return;
    }
    // fast weapons can fire more than once in a slow frame
    for (let guard = 0; guard < 4 && this.cooldown <= 0; guard++) {
      if (this.mag > 0) {
        this.queued = 0;
        this.shoot();
        if (this.cfg.burst > 1) {
          this.burstLeft = this.mag > 0 ? this.cfg.burst - 1 : 0; // no bullets left: the burst ends here
          this.burstTimer = this.cfg.burstInterval;
        }
        if (!this.cfg.auto) break;
      } else if (this.reserve > 0) {
        this.startReload();
        break;
      } else {
        if (this.dryCool <= 0) {
          this.dryCool = 0.4;
          if (this.cb.onDry) this.cb.onDry();
        }
        break;
      }
    }
  }

  falloff(distance) {
    const f = this.cfg.falloff;
    if (!f) return 1;
    const t = Math.min(1, Math.max(0, (distance - f.start) / (f.end - f.start)));
    return lerp(1, f.min, t);
  }

  shoot(startCooldown = true) {
    const cfg = this.cfg;
    this.mag -= 1;
    if (startCooldown) this.cooldown += cfg.interval;

    this.scene.updateMatrixWorld(true);
    this.camera.getWorldPosition(this.origin);
    this.camera.getWorldDirection(this.dir);
    const s = this.spread;

    for (let i = 0; i < cfg.pellets; i++) {
      const d = this.shotDir.copy(this.dir);
      d.x += (Math.random() - 0.5) * 2 * s;
      d.y += (Math.random() - 0.5) * 2 * s;
      d.z += (Math.random() - 0.5) * 2 * s;
      d.normalize();

      this.raycaster.set(this.origin, d);
      this.raycaster.far = cfg.range;

      // what stops this bullet if no zombie is in the way
      let stop = cfg.range;
      const walls = this.raycaster.intersectObjects(this.world.solids, false);
      if (walls.length) stop = Math.min(stop, walls[0].distance);
      if (d.y < -1e-4) stop = Math.min(stop, this.origin.y / -d.y); // the ground

      // zombies in the line of fire (a piercing bullet can pass through several)
      let hits;
      if (cfg.pierce > 1) {
        hits = this.zombies.raycastAll(this.raycaster).filter((h) => h.distance < stop).slice(0, cfg.pierce);
      } else {
        const zh = this.zombies.raycast(this.raycaster);
        hits = zh && zh.distance < stop ? [zh] : [];
      }

      const end = new THREE.Vector3();
      if (hits.length) {
        end.copy(hits[hits.length - 1].point);
        if (this.cb.onShot) this.cb.onShot(end, i);
        hits.forEach((zh, k) => {
          const head = zh.part === 'head';
          const damage = cfg.damage * (head ? cfg.headMult : 1) * this.falloff(zh.distance) * Math.pow(0.8, k);
          const killed = zh.zombie.takeDamage(damage);
          if (this.cb.onHit) this.cb.onHit({ zombie: zh.zombie, point: zh.point, head, part: zh.part, killed, damage, pellets: cfg.pellets });
        });
      } else {
        end.copy(this.origin).addScaledVector(d, stop);
        if (this.cb.onShot) this.cb.onShot(end, i);
      }
    }
  }
}
