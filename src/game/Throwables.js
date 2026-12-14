import * as THREE from 'three';
import { THROWABLES } from '../config/balance.js';

const GRAVITY = -18;
const R = 0.12; // radius of a thrown object

// Grenades and molotov bottles in flight. They fall, bounce off the ground, props and
// walls. A grenade explodes when its fuse runs out; a molotov shatters on first impact.
export class Throwables {
  constructor(scene, world, zombies, callbacks) {
    this.world = world;
    this.zombies = zombies;
    this.cb = callbacks;
    this.items = [];

    const grenadeMat = new THREE.MeshStandardMaterial({ color: 0x3b4a2c, roughness: 0.6, metalness: 0.4 });
    const pinMat = new THREE.MeshStandardMaterial({ color: 0x9a9a8a, metalness: 0.8, roughness: 0.4 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x4a2f12, roughness: 0.3, metalness: 0.1 });
    const ragMat = new THREE.MeshBasicMaterial({ color: 0xffa030 });
    for (let i = 0; i < 6; i++) {
      for (const type of ['grenade', 'molotov']) {
        const g = new THREE.Group();
        if (type === 'grenade') {
          g.add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), grenadeMat));
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.07, 6), pinMat);
          cap.position.y = 0.11;
          g.add(cap);
        } else {
          g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.26, 8), glassMat));
          const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.12, 6), glassMat);
          neck.position.y = 0.18;
          g.add(neck);
          const rag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.05), ragMat);
          rag.position.y = 0.28;
          g.add(rag);
        }
        g.visible = false;
        scene.add(g);
        this.items.push({ type, mesh: g, active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, fuse: 0 });
      }
    }
  }

  clear() {
    this.items.forEach((it) => {
      it.active = false;
      it.mesh.visible = false;
    });
  }

  activeCount() {
    return this.items.filter((i) => i.active).length;
  }

  throwItem(type, origin, velocity) {
    const it = this.items.find((i) => !i.active && i.type === type);
    if (!it) return false;
    it.active = true;
    it.x = origin.x; it.y = origin.y; it.z = origin.z;
    it.vx = velocity.x; it.vy = velocity.y; it.vz = velocity.z;
    it.fuse = type === 'grenade' ? THROWABLES.grenade.fuse : 0;
    it.mesh.visible = true;
    it.mesh.position.set(it.x, it.y, it.z);
    return true;
  }

  end(it, explode) {
    it.active = false;
    it.mesh.visible = false;
    const pos = { x: it.x, y: Math.max(0.05, it.y), z: it.z };
    if (it.type === 'grenade') this.cb.onExplode(pos);
    else if (explode !== false) this.cb.onShatter(pos);
  }

  update(dt) {
    for (const it of this.items) {
      if (!it.active) continue;
      const steps = Math.max(1, Math.ceil(dt / 0.012));
      const h = dt / steps;
      for (let s = 0; s < steps && it.active; s++) this.step(it, h);
      if (!it.active) continue;
      it.mesh.position.set(it.x, it.y, it.z);
      it.mesh.rotation.x += dt * 9;
      it.mesh.rotation.z += dt * 5;
      if (it.type === 'grenade') {
        it.fuse -= dt;
        if (it.fuse <= 0) this.end(it);
      }
    }
  }

  step(it, h) {
    const molotov = it.type === 'molotov';
    it.vy += GRAVITY * h;
    it.x += it.vx * h;
    it.y += it.vy * h;
    it.z += it.vz * h;

    // arena edge
    const lim = this.world.half - R;
    if (it.x > lim) { it.x = lim; it.vx = -it.vx * 0.4; if (molotov) return this.end(it); }
    if (it.x < -lim) { it.x = -lim; it.vx = -it.vx * 0.4; if (molotov) return this.end(it); }
    if (it.z > lim) { it.z = lim; it.vz = -it.vz * 0.4; if (molotov) return this.end(it); }
    if (it.z < -lim) { it.z = -lim; it.vz = -it.vz * 0.4; if (molotov) return this.end(it); }

    // props
    const boxes = this.world.boxes;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      const top = b.top === undefined ? Infinity : b.top;
      if (it.y - R >= top) continue;
      const dxL = it.x - (b.minX - R);
      const dxR = b.maxX + R - it.x;
      const dzN = it.z - (b.minZ - R);
      const dzF = b.maxZ + R - it.z;
      if (dxL <= 0 || dxR <= 0 || dzN <= 0 || dzF <= 0) continue; // outside
      const dy = top - (it.y - R);
      const m = Math.min(dxL, dxR, dzN, dzF, dy);
      if (molotov) return this.end(it);
      if (m === dy) {
        it.y = top + R;
        it.vy = Math.abs(it.vy) > 1.5 ? -it.vy * 0.35 : 0;
        it.vx *= 0.8; it.vz *= 0.8;
      } else if (m === dxL) { it.x = b.minX - R; it.vx = -Math.abs(it.vx) * 0.4; }
      else if (m === dxR) { it.x = b.maxX + R; it.vx = Math.abs(it.vx) * 0.4; }
      else if (m === dzN) { it.z = b.minZ - R; it.vz = -Math.abs(it.vz) * 0.4; }
      else { it.z = b.maxZ + R; it.vz = Math.abs(it.vz) * 0.4; }
      if (this.cb.onBounce && !molotov) this.cb.onBounce();
    }

    // a molotov breaks on any zombie it touches
    if (molotov) {
      const pool = this.zombies.pool;
      for (let i = 0; i < pool.length; i++) {
        const z = pool[i];
        if (z.state !== 'chasing') continue;
        if (Math.hypot(z.x - it.x, z.z - it.z) < z.radius + 0.15 && it.y < 2.0 * z.scale) return this.end(it);
      }
    }

    // ground
    if (it.y < R) {
      it.y = R;
      if (molotov) return this.end(it);
      if (Math.abs(it.vy) > 1.5) {
        it.vy = -it.vy * 0.35;
        if (this.cb.onBounce) this.cb.onBounce();
      } else it.vy = 0;
      const f = Math.exp(-4 * h);
      it.vx *= f;
      it.vz *= f;
    }
  }
}
