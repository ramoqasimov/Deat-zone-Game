import { Zombie } from './Zombie.js';

// Owns every zombie. Dead zombies go back into a pool and are reused, so no
// objects are created or destroyed during a fight.
export class ZombieManager {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.pool = [];
    this.meshBuffer = [];
    this.ctx = { player: null, world, others: this.pool, onAttack: null, onGroan: null, onBurnKill: null, jumpers: false };
  }

  spawn(typeKey, x, z, diff) {
    let z0 = this.pool.find((q) => q.state === 'inactive');
    if (!z0) {
      z0 = new Zombie();
      this.pool.push(z0);
      this.scene.add(z0.group);
    }
    z0.reset(typeKey, x, z, diff);
    return z0;
  }

  setJumpers(on) {
    this.ctx.jumpers = !!on;
  }

  aliveCount() {
    let n = 0;
    for (let i = 0; i < this.pool.length; i++) if (this.pool[i].state === 'chasing') n++;
    return n;
  }

  clear() {
    this.pool.forEach((z) => z.deactivate());
  }

  update(dt, player, onAttack, onGroan, onBurnKill) {
    this.ctx.player = player;
    this.ctx.onAttack = onAttack;
    this.ctx.onGroan = onGroan;
    this.ctx.onBurnKill = onBurnKill || null;
    for (let i = 0; i < this.pool.length; i++) this.pool[i].update(dt, this.ctx);
  }

  // Every living zombie the ray passes through, nearest first (used by piercing bullets).
  raycastAll(raycaster) {
    const meshes = this.meshBuffer;
    meshes.length = 0;
    for (let i = 0; i < this.pool.length; i++) {
      const z = this.pool[i];
      if (z.state === 'chasing') for (let k = 0; k < z.hitMeshes.length; k++) meshes.push(z.hitMeshes[k]);
    }
    if (!meshes.length) return [];
    const hits = raycaster.intersectObjects(meshes, false);
    const seen = new Set();
    const out = [];
    for (const h of hits) {
      const z = h.object.userData.zombie;
      if (seen.has(z)) continue;
      seen.add(z);
      out.push({ zombie: z, part: h.object.userData.part, distance: h.distance, point: h.point });
    }
    return out;
  }

  // Nearest living zombie hit by the ray: { zombie, part, distance, point } or null.
  raycast(raycaster) {
    const meshes = this.meshBuffer;
    meshes.length = 0;
    for (let i = 0; i < this.pool.length; i++) {
      const z = this.pool[i];
      if (z.state === 'chasing') for (let k = 0; k < z.hitMeshes.length; k++) meshes.push(z.hitMeshes[k]);
    }
    if (!meshes.length) return null;
    const hits = raycaster.intersectObjects(meshes, false);
    if (!hits.length) return null;
    const h = hits[0];
    return { zombie: h.object.userData.zombie, part: h.object.userData.part, distance: h.distance, point: h.point };
  }
}
