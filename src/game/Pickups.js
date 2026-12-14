import * as THREE from 'three';
import { DROPS } from '../config/balance.js';

// Boxes dropped by zombies: ammo, health, grenades and molotovs. Walk over one to take it.
export class Pickups {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    const defs = {
      ammo: [new THREE.BoxGeometry(0.4, 0.24, 0.55), new THREE.MeshStandardMaterial({ color: 0xb08a3a, emissive: 0x4a3508, roughness: 0.6 })],
      health: [new THREE.BoxGeometry(0.42, 0.28, 0.42), new THREE.MeshStandardMaterial({ color: 0xd8d4c8, emissive: 0x7a1a1a, roughness: 0.6 })],
      grenade: [new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshStandardMaterial({ color: 0x4a6a36, emissive: 0x16240e, roughness: 0.5 })],
      molotov: [new THREE.CylinderGeometry(0.12, 0.14, 0.42, 8), new THREE.MeshStandardMaterial({ color: 0x8a4a14, emissive: 0x6a2a06, roughness: 0.4 })]
    };
    for (let i = 0; i < 12; i++) {
      for (const [type, [geo, mat]] of Object.entries(defs)) {
        const m = new THREE.Mesh(geo, mat);
        m.visible = false;
        scene.add(m);
        this.items.push({ mesh: m, type, active: false, age: 0, x: 0, z: 0 });
      }
    }
  }

  spawn(type, x, z) {
    const it = this.items.find((i) => !i.active && i.type === type);
    if (!it) return false;
    it.active = true;
    it.age = 0;
    it.x = x;
    it.z = z;
    it.mesh.visible = true;
    it.mesh.position.set(x, 0.45, z);
    return true;
  }

  clear() {
    this.items.forEach((i) => {
      i.active = false;
      i.mesh.visible = false;
    });
  }

  activeCount() {
    return this.items.filter((i) => i.active).length;
  }

  update(dt, player, onPickup) {
    for (const it of this.items) {
      if (!it.active) continue;
      it.age += dt;
      it.mesh.position.y = 0.45 + Math.sin(it.age * 3) * 0.08;
      it.mesh.rotation.y += dt * 1.6;
      if (it.age > DROPS.lifetime) {
        it.active = false;
        it.mesh.visible = false;
        continue;
      }
      // blink during the last 5 seconds
      it.mesh.visible = it.age < DROPS.lifetime - 5 || Math.floor(it.age * 6) % 2 === 0;
      if (Math.hypot(player.pos.x - it.x, player.pos.z - it.z) < 1.3 && player.y < 1.2) {
        it.active = false;
        it.mesh.visible = false;
        onPickup(it.type);
      }
    }
  }
}
