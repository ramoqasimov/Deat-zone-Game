import * as THREE from 'three';
import { THROWABLES } from '../config/balance.js';

const lerp = (a, b, t) => a + (b - a) * t;
const FIRE_ZONES = 4;
const FLAMES_PER_ZONE = 18;

// Explosions (grenades) and fire zones (molotovs): damage, flames, light and scorch marks.
export class Hazards {
  constructor(scene, { zombies, player, onKill, effects }) {
    this.zombies = zombies;
    this.player = player;
    this.onKill = onKill;
    this.effects = effects;

    // --- explosion visuals ---
    this.boomLight = new THREE.PointLight(0xffa84a, 0, 30, 2);
    scene.add(this.boomLight);
    this.boomT = 99;
    this.fireballs = [];
    const fbGeo = new THREE.SphereGeometry(1, 14, 10);
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xff9a2e, transparent: true, opacity: 0, depthWrite: false });
      const m = new THREE.Mesh(fbGeo, mat);
      m.visible = false;
      scene.add(m);
      this.fireballs.push({ mesh: m, t: 99, radius: 1 });
    }
    this.fbCursor = 0;

    // --- fire zones ---
    const flameGeo = new THREE.ConeGeometry(0.2, 0.75, 5);
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.85, depthWrite: false });
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffd25a, transparent: true, opacity: 0.9, depthWrite: false });
    const scorchGeo = new THREE.CircleGeometry(1, 20);
    const scorchMat = new THREE.MeshBasicMaterial({ color: 0x0a0605, transparent: true, opacity: 0.7, depthWrite: false });
    this.zones = [];
    for (let z = 0; z < FIRE_ZONES; z++) {
      const group = new THREE.Group();
      const scorch = new THREE.Mesh(scorchGeo, scorchMat);
      scorch.rotation.x = -Math.PI / 2;
      scorch.position.y = 0.03;
      group.add(scorch);
      const flames = [];
      for (let i = 0; i < FLAMES_PER_ZONE; i++) {
        const f = new THREE.Mesh(flameGeo, i % 3 === 0 ? coreMat : flameMat);
        group.add(f);
        flames.push({ mesh: f, ox: 0, oz: 0, phase: Math.random() * 10, size: 0.7 + Math.random() * 0.8 });
      }
      group.visible = false;
      scene.add(group);
      this.zones.push({ group, scorch, flames, active: false, t: 0, x: 0, z: 0, tick: 0, light: null });
    }
    // two shared fire lights (lights are never added or removed during play)
    this.fireLights = [0, 1].map(() => {
      const l = new THREE.PointLight(0xff8a2a, 0, 14, 2);
      scene.add(l);
      return { light: l, zone: null };
    });
  }

  clear() {
    this.boomT = 99;
    this.boomLight.intensity = 0;
    this.fireballs.forEach((f) => {
      f.t = 99;
      f.mesh.visible = false;
    });
    this.zones.forEach((z) => {
      z.active = false;
      z.group.visible = false;
    });
    this.fireLights.forEach((f) => {
      f.zone = null;
      f.light.intensity = 0;
    });
  }

  activeFires() {
    return this.zones.filter((z) => z.active).length;
  }

  // ----- grenade -----
  explode(pos) {
    const cfg = THROWABLES.grenade;
    const R = cfg.radius;

    for (const z of this.zombies.pool) {
      if (z.state !== 'chasing') continue;
      const d = Math.hypot(z.x - pos.x, z.z - pos.z, 1.0 * z.scale - pos.y);
      if (d >= R) continue;
      const dmg = lerp(cfg.maxDamage, cfg.minDamage, d / R);
      z.stun = 0.7;
      if (z.takeDamage(dmg)) this.onKill(z, 'other');
    }

    const p = this.player;
    const pd = Math.hypot(p.pos.x - pos.x, p.pos.z - pos.z, 1.2 + p.y - pos.y);
    if (pd < R) p.hurt(lerp(cfg.playerMax, 6, pd / R));
    p.addShake(Math.max(0, 1 - pd / (R * 2.2)));

    this.boomT = 0;
    this.boomLight.position.set(pos.x, pos.y + 1.2, pos.z);
    const fb = this.fireballs[this.fbCursor];
    this.fbCursor = (this.fbCursor + 1) % this.fireballs.length;
    fb.t = 0;
    fb.radius = R * 0.5;
    fb.mesh.position.set(pos.x, pos.y + 0.6, pos.z);
    fb.mesh.visible = true;
    this.effects.sparks({ x: pos.x, y: pos.y + 0.5, z: pos.z }, 30);
  }

  // ----- molotov -----
  startFire(pos) {
    const cfg = THROWABLES.molotov;
    let zone = this.zones.find((z) => !z.active);
    if (!zone) zone = this.zones.reduce((a, b) => (a.t > b.t ? a : b)); // replace the oldest
    zone.active = true;
    zone.t = 0;
    zone.x = pos.x;
    zone.z = pos.z;
    zone.tick = 0;
    zone.group.position.set(pos.x, 0, pos.z);
    zone.group.visible = true;
    zone.scorch.scale.setScalar(cfg.radius * 1.05);
    for (const f of zone.flames) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * cfg.radius * 0.95;
      f.ox = Math.cos(a) * r;
      f.oz = Math.sin(a) * r;
    }
    // take a light: a free one, otherwise the one on the oldest zone
    let slot = this.fireLights.find((f) => !f.zone || !f.zone.active);
    if (!slot) slot = this.fireLights.reduce((a, b) => (a.zone.t > b.zone.t ? a : b));
    this.fireLights.forEach((f) => { if (f.zone === zone) f.zone = null; });
    slot.zone = zone;
    slot.light.position.set(pos.x, 1.0, pos.z);
  }

  update(dt, time) {
    // explosion light and fireballs
    if (this.boomT < 0.5) {
      this.boomT += dt;
      this.boomLight.intensity = Math.max(0, 600 * (1 - this.boomT / 0.45));
    } else this.boomLight.intensity = 0;
    for (const f of this.fireballs) {
      if (f.t > 0.5) continue;
      f.t += dt;
      const k = Math.min(1, f.t / 0.3);
      f.mesh.scale.setScalar(f.radius * (1 - (1 - k) * (1 - k)) + 0.2);
      f.mesh.material.opacity = Math.max(0, 0.9 * (1 - f.t / 0.5));
      if (f.t > 0.5) f.mesh.visible = false;
    }

    // fire zones
    const cfg = THROWABLES.molotov;
    for (const z of this.zones) {
      if (!z.active) continue;
      z.t += dt;
      if (z.t >= cfg.duration) {
        z.active = false;
        z.group.visible = false;
        continue;
      }
      const fade = Math.min(1, (cfg.duration - z.t) / 1.5, z.t / 0.3 + 0.2);
      z.scorch.material.opacity = 0.7 * Math.min(1, z.t / 0.5);
      for (const f of z.flames) {
        const s = f.size * fade * (0.75 + 0.25 * Math.sin(time * 14 + f.phase));
        f.mesh.scale.set(s, s * (1 + 0.5 * Math.sin(time * 9 + f.phase * 2)), s);
        f.mesh.position.set(f.ox, 0.3 * s + 0.1, f.oz);
      }

      z.tick -= dt;
      if (z.tick <= 0) {
        z.tick = 0.25;
        for (const zb of this.zombies.pool) {
          if (zb.state !== 'chasing') continue;
          if (Math.hypot(zb.x - z.x, zb.z - z.z) < cfg.radius + zb.radius) {
            zb.ignite(cfg.burnTime);
            if (zb.takeDamage(cfg.zombieDps * 0.25)) this.onKill(zb, 'other');
          }
        }
        const p = this.player;
        if (p.alive && p.y < 1.0 && Math.hypot(p.pos.x - z.x, p.pos.z - z.z) < cfg.radius) p.hurt(cfg.playerDps * 0.25);
      }
    }
    for (const fl of this.fireLights) {
      fl.light.intensity = fl.zone && fl.zone.active
        ? 28 * Math.min(1, (cfg.duration - fl.zone.t) / 1.5) * (0.75 + 0.25 * Math.sin(time * 17 + fl.light.id))
        : 0;
    }
  }
}
