import * as THREE from 'three';
import { ZOMBIE_TYPES } from '../config/balance.js';
import { resolveCircleAABB, clampToArena, supportHeight } from './collision.js';

// Shared geometry: every zombie reuses the same meshes' shapes. Pivots sit at the
// shoulder and hip so arms and legs swing naturally.
const GEO = {
  torso: new THREE.BoxGeometry(0.56, 0.78, 0.3),
  head: new THREE.BoxGeometry(0.34, 0.36, 0.34),
  arm: new THREE.BoxGeometry(0.18, 0.62, 0.18).translate(0, -0.31, 0),
  leg: new THREE.BoxGeometry(0.22, 0.7, 0.24).translate(0, -0.35, 0),
  eye: new THREE.BoxGeometry(0.07, 0.05, 0.02)
};

const SHIRTS = [0x4a3b33, 0x2f3b45, 0x3d3f34, 0x4b2f2f, 0x30343a];
const PANTS = [0x23262b, 0x2d2a26, 0x1f2a33];
const ARM_FORWARD = -1.35;
const BURN_DPS = 10;
const GRAVITY = 22;
const JUMP_SPEED = 7.4; // about 1.2 m, enough for barriers, barrels and low crates
const LEAP_SPEED = 6.2;

const turnToward = (cur, target, maxStep) => {
  let d = target - cur;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return cur + Math.max(-maxStep, Math.min(maxStep, d));
};

export class Zombie {
  constructor() {
    this.state = 'inactive'; // inactive | chasing | dying
    this.mats = {
      skin: new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9, emissive: 0xaa1111, emissiveIntensity: 0 }),
      shirt: new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1, emissive: 0xaa1111, emissiveIntensity: 0 }),
      pants: new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1, emissive: 0xaa1111, emissiveIntensity: 0 }),
      eye: new THREE.MeshBasicMaterial({ color: 0xff2a1a })
    };

    const g = new THREE.Group();
    g.rotation.order = 'YXZ';
    this.group = g;

    const torso = new THREE.Mesh(GEO.torso, this.mats.shirt);
    torso.position.y = 1.09;
    const head = new THREE.Mesh(GEO.head, this.mats.skin);
    head.position.y = 1.68;
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(GEO.eye, this.mats.eye);
      eye.position.set(sx * 0.08, 0.04, 0.172);
      head.add(eye);
    }

    this.arms = [];
    this.legs = [];
    const parts = [torso, head];
    for (const sx of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(sx * 0.37, 1.42, 0);
      arm.rotation.x = ARM_FORWARD;
      const armMesh = new THREE.Mesh(GEO.arm, this.mats.shirt);
      arm.add(armMesh);
      g.add(arm);
      this.arms.push(arm);
      parts.push(armMesh);

      const leg = new THREE.Group();
      leg.position.set(sx * 0.14, 0.7, 0);
      const legMesh = new THREE.Mesh(GEO.leg, this.mats.pants);
      leg.add(legMesh);
      g.add(leg);
      this.legs.push(leg);
      parts.push(legMesh);
    }
    g.add(torso, head);

    this.hitMeshes = parts;
    parts.forEach((m) => {
      m.castShadow = true;
      m.userData.zombie = this;
      m.userData.part = m === head ? 'head' : m === torso ? 'body' : 'limb'; // arms and legs are 'limb'
    });

    g.visible = false;
    this.x = 0;
    this.z = 0;
    this.yaw = 0;
    this.pos = { x: 0, z: 0 };
  }

  reset(typeKey, x, z, diff) {
    const cfg = ZOMBIE_TYPES[typeKey];
    this.typeKey = typeKey;
    this.maxHp = cfg.hp * diff.hp;
    this.hp = this.maxHp;
    this.speed = cfg.speed * diff.speed * (0.9 + Math.random() * 0.2);
    this.damage = cfg.damage;
    this.interval = cfg.interval;
    this.score = cfg.score;
    this.turn = cfg.turn;
    this.scale = cfg.scale;
    this.radius = 0.42 * cfg.scale;

    const brute = typeKey === 'brute';
    this.mats.skin.color.setHSL(brute ? 0.03 : 0.22 + Math.random() * 0.06, brute ? 0.3 : 0.25, brute ? 0.26 : 0.3 + Math.random() * 0.08);
    this.mats.shirt.color.setHex(brute ? 0x2a2224 : SHIRTS[Math.floor(Math.random() * SHIRTS.length)]);
    this.mats.pants.color.setHex(PANTS[Math.floor(Math.random() * PANTS.length)]);

    this.x = x;
    this.z = z;
    this.pos.x = x;
    this.pos.z = z;
    this.yaw = Math.random() * Math.PI * 2;
    this.state = 'chasing';
    this.flash = 0;
    this.stun = 0;
    this.attackTimer = 0.6 + Math.random() * 0.6;
    this.deathSnapped = false;
    this.burnT = 0;
    this.burnTick = 0;
    this.y = 0; // height of the feet (only hard-mode zombies leave the ground)
    this.vy = 0;
    this.grounded = true;
    this.jumpCd = 0.8 + Math.random() * 1.5;
    this.leapCd = 2 + Math.random() * 3;
    this.leapT = 0;
    this.avoidTimer = 0;
    this.avoidSide = Math.random() < 0.5 ? -1 : 1;
    this.groanTimer = 0.4 + Math.random() * 3;
    this.phase = Math.random() * 6;
    this.swing = 0;
    this.deathT = 0;

    const g = this.group;
    g.visible = true;
    g.scale.setScalar(cfg.scale);
    g.position.set(x, 0, z);
    g.rotation.set(0, this.yaw, 0);
    this.arms.forEach((a) => (a.rotation.x = ARM_FORWARD));
    this.setFlash(0);
  }

  deactivate() {
    this.state = 'inactive';
    this.group.visible = false;
  }

  setFlash(v) {
    const burning = this.burnT > 0;
    if (this.burning !== burning) {
      this.burning = burning;
      const c = burning ? 0xff5a14 : 0xaa1111;
      this.mats.skin.emissive.setHex(c);
      this.mats.shirt.emissive.setHex(c);
      this.mats.pants.emissive.setHex(c);
    }
    const level = burning ? Math.max(v, 0.5 + Math.random() * 0.25) : v;
    this.mats.skin.emissiveIntensity = level;
    this.mats.shirt.emissiveIntensity = level;
    this.mats.pants.emissiveIntensity = level;
  }

  // set on fire: takes damage over time for a few seconds
  ignite(seconds) {
    if (this.state === 'chasing') this.burnT = Math.max(this.burnT, seconds);
  }

  // Returns true if this hit killed the zombie.
  takeDamage(amount) {
    if (this.state !== 'chasing') return false;
    this.hp -= amount;
    this.flash = 1;
    this.stun = 0.1;
    if (this.hp <= 0) {
      this.state = 'dying';
      this.deathT = 0;
      return true;
    }
    return false;
  }

  update(dt, ctx) {
    if (this.state === 'inactive') return;

    if (this.burnT > 0 && this.state === 'chasing') {
      this.burnT -= dt;
      this.burnTick -= dt;
      if (this.burnTick <= 0) {
        this.burnTick = 0.4;
        if (this.takeDamage(BURN_DPS * 0.4) && ctx.onBurnKill) ctx.onBurnKill(this);
      }
      this.flash = Math.max(this.flash, 0.01);
    } else if (this.burnT > 0) this.burnT = 0;

    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 6);
      this.setFlash(this.flash);
    }

    if (this.state === 'dying') {
      if (!this.deathSnapped) {
        // a zombie killed in mid-air or on top of a prop drops onto whatever is under it
        this.pos.x = this.x;
        this.pos.z = this.z;
        this.y = supportHeight(this.pos, ctx.world.boxes, this.y, 0.15);
        this.vy = 0;
        this.deathSnapped = true;
      }
      this.deathT += dt;
      const t = Math.min(1, this.deathT / 0.5);
      this.group.rotation.x = -t * Math.PI * 0.48;
      this.group.position.y = this.y - (this.deathT > 0.5 ? (this.deathT - 0.5) * 0.3 : 0);
      if (this.deathT >= 2.2) this.deactivate();
      return;
    }

    const p = ctx.player.pos;
    const dx = p.x - this.x;
    const dz = p.z - this.z;
    const dist = Math.hypot(dx, dz) || 0.0001;
    this.yaw = turnToward(this.yaw, Math.atan2(dx, dz), this.turn * dt);

    const reach = this.radius + ctx.player.radius + 0.35;
    const startX = this.x;
    const startZ = this.z;
    let moving = false;
    let step = 0;

    // hard mode: jump toward the player from a few metres away
    const jumper = !!ctx.jumpers;
    let boost = 1;
    if (jumper) {
      this.jumpCd -= dt;
      this.leapCd -= dt;
      if (this.leapT > 0) {
        this.leapT -= dt;
        boost = 2.2;
      }
      if (this.grounded && this.leapCd <= 0 && this.stun <= 0 && dist > 3 && dist < 8) {
        this.vy = LEAP_SPEED;
        this.grounded = false;
        this.leapT = 0.6;
        this.leapCd = 2.5 + Math.random() * 2.5;
      }
    }
    if (this.stun > 0) {
      this.stun -= dt;
    } else if (dist > reach) {
      // After bumping into a prop, walk along it for a moment instead of pushing into it.
      let heading = this.yaw;
      if (this.avoidTimer > 0) {
        this.avoidTimer -= dt;
        heading += this.avoidSide * 1.1;
      }
      step = this.speed * dt * (this.burnT > 0 ? 1.15 : 1) * boost;
      this.x += Math.sin(heading) * step;
      this.z += Math.cos(heading) * step;
      moving = true;
    }

    // keep zombies from stacking on each other
    const others = ctx.others;
    for (let i = 0; i < others.length; i++) {
      const o = others[i];
      if (o === this || o.state !== 'chasing') continue;
      const ox = this.x - o.x;
      const oz = this.z - o.z;
      const d = Math.hypot(ox, oz);
      const min = this.radius + o.radius;
      if (d < min && d > 1e-4) {
        const push = ((min - d) / d) * 0.5;
        this.x += ox * push;
        this.z += oz * push;
      }
    }

    this.pos.x = this.x;
    this.pos.z = this.z;
    resolveCircleAABB(this.pos, this.radius, ctx.world.boxes, this.y);
    clampToArena(this.pos, this.radius, ctx.world.half);
    resolveCircleAABB(this.pos, this.radius, ctx.world.boxes, this.y); // again: the clamp may push into a prop
    this.x = this.pos.x;
    this.z = this.pos.z;

    if (moving && this.avoidTimer <= 0 && Math.hypot(this.x - startX, this.z - startZ) < step * 0.4) {
      this.avoidTimer = 0.5 + Math.random() * 0.4; // blocked: slide around...
      if (jumper && this.grounded && this.jumpCd <= 0) {
        this.vy = JUMP_SPEED; // ...or, on hard, jump over it
        this.grounded = false;
        this.jumpCd = 1.1;
      }
    }

    if (jumper) {
      const prevY = this.y;
      this.vy -= GRAVITY * dt;
      this.y += this.vy * dt;
      const support = supportHeight(this.pos, ctx.world.boxes, prevY, 0.15);
      if (this.vy <= 0 && this.y <= support) {
        this.y = support;
        this.vy = 0;
        this.grounded = true;
      } else if (this.y > support + 0.001) {
        this.grounded = false;
      }
      // coming down past the edge of a prop: the new height may put us inside it
      resolveCircleAABB(this.pos, this.radius, ctx.world.boxes, this.y);
      this.x = this.pos.x;
      this.z = this.pos.z;
    }

    this.attackTimer -= dt;
    if (dist <= reach + 0.25 && this.attackTimer <= 0 && !ctx.player.airborneHigh) {
      this.attackTimer = this.interval;
      this.swing = 1;
      ctx.onAttack(this);
    }

    // voice: more often when close, runners shout more, brutes roar less
    this.groanTimer -= dt;
    if (this.groanTimer <= 0) {
      const near = dist < 15;
      const k = this.typeKey === 'runner' ? 0.7 : this.typeKey === 'brute' ? 1.4 : 1;
      this.groanTimer = (near ? 1.8 + Math.random() * 2.2 : 4 + Math.random() * 5) * k;
      if (dist < 55 && ctx.onGroan) ctx.onGroan(this, dist);
    }

    // animation
    if (moving) this.phase += dt * this.speed * 3.4;
    const swingLeg = moving ? Math.sin(this.phase) * 0.65 : 0;
    this.legs[0].rotation.x = this.grounded ? swingLeg : -0.9;
    this.legs[1].rotation.x = this.grounded ? -swingLeg : 0.5;
    this.swing = Math.max(0, this.swing - dt * 4);
    const bob = Math.sin(this.phase * 0.5) * 0.08;
    this.arms[0].rotation.x = ARM_FORWARD + bob - this.swing * 0.7;
    this.arms[1].rotation.x = ARM_FORWARD - bob - this.swing * 0.7;

    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.y = this.yaw;
  }
}
