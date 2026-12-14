import * as THREE from 'three';

const GRAVITY = -12;

// Blood spray and bullet tracers. Everything is pooled: nothing is created while playing.
export class Effects {
  constructor(scene) {
    const bloodGeo = new THREE.BoxGeometry(0.07, 0.07, 0.07);
    const bloodMat = new THREE.MeshBasicMaterial({ color: 0x7d1214 });
    this.blood = [];
    for (let i = 0; i < 80; i++) {
      const m = new THREE.Mesh(bloodGeo, bloodMat);
      m.visible = false;
      scene.add(m);
      this.blood.push({ mesh: m, vx: 0, vy: 0, vz: 0, life: 0 });
    }
    this.bloodCursor = 0;

    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffb040 });
    this.sparkList = [];
    for (let i = 0; i < 60; i++) {
      const m = new THREE.Mesh(bloodGeo, sparkMat);
      m.visible = false;
      scene.add(m);
      this.sparkList.push({ mesh: m, vx: 0, vy: 0, vz: 0, life: 0 });
    }
    this.sparkCursor = 0;

    this.tracers = [];
    for (let i = 0; i < 10; i++) {
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]);
      const mat = new THREE.LineBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.8 });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      line.visible = false;
      scene.add(line);
      this.tracers.push({ line, life: 0 });
    }
    this.tracerCursor = 0;
  }

  burst(point, count) {
    for (let i = 0; i < count; i++) {
      const b = this.blood[this.bloodCursor];
      this.bloodCursor = (this.bloodCursor + 1) % this.blood.length;
      b.mesh.position.copy(point);
      b.mesh.visible = true;
      b.vx = (Math.random() - 0.5) * 4;
      b.vy = Math.random() * 3 + 0.5;
      b.vz = (Math.random() - 0.5) * 4;
      b.life = 0.45 + Math.random() * 0.3;
    }
  }

  // orange debris flying out of an explosion
  sparks(point, count) {
    for (let i = 0; i < count; i++) {
      const b = this.sparkList[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % this.sparkList.length;
      b.mesh.position.set(point.x, point.y, point.z);
      b.mesh.visible = true;
      b.vx = (Math.random() - 0.5) * 14;
      b.vy = Math.random() * 9 + 2;
      b.vz = (Math.random() - 0.5) * 14;
      b.life = 0.5 + Math.random() * 0.6;
    }
  }

  tracer(from, to) {
    const t = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % this.tracers.length;
    const pos = t.line.geometry.attributes.position;
    pos.setXYZ(0, from.x, from.y, from.z);
    pos.setXYZ(1, to.x, to.y, to.z);
    pos.needsUpdate = true;
    t.line.material.opacity = 0.8;
    t.line.visible = true;
    t.life = 0.06;
  }

  update(dt) {
    for (const b of this.blood) {
      if (!b.mesh.visible) continue;
      b.life -= dt;
      if (b.life <= 0) {
        b.mesh.visible = false;
        continue;
      }
      b.vy += GRAVITY * dt;
      const p = b.mesh.position;
      p.x += b.vx * dt;
      p.y = Math.max(0.03, p.y + b.vy * dt);
      p.z += b.vz * dt;
    }
    for (const b of this.sparkList) {
      if (!b.mesh.visible) continue;
      b.life -= dt;
      if (b.life <= 0) {
        b.mesh.visible = false;
        continue;
      }
      b.vy += GRAVITY * dt;
      const p = b.mesh.position;
      p.x += b.vx * dt;
      p.y = Math.max(0.03, p.y + b.vy * dt);
      p.z += b.vz * dt;
    }
    for (const t of this.tracers) {
      if (!t.line.visible) continue;
      t.life -= dt;
      if (t.life <= 0) t.line.visible = false;
      else t.line.material.opacity = (t.life / 0.06) * 0.8;
    }
  }

  clear() {
    this.blood.forEach((b) => (b.mesh.visible = false));
    this.sparkList.forEach((b) => (b.mesh.visible = false));
    this.tracers.forEach((t) => (t.line.visible = false));
  }
}
