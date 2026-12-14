import * as THREE from 'three';
import { PLAYER_CFG, WEAPONS } from '../config/balance.js';
import { VISUALS } from '../config/visuals.js';
import { settings } from '../core/settings.js';
import { resolveCircleAABB, supportHeight, clampToArena } from './collision.js';
import { buildGunModel } from './GunModel.js';

const RAD_PER_PIXEL = 0.002; // multiplied by the sensitivity setting
const PITCH_LIMIT = 1.5;
const lerp = (a, b, t) => a + (b - a) * t;

// The first-person survivor: mouse look, movement, jumping, aiming, health,
// throwable inventory and the two gun models.
export class Player {
  constructor(camera, world) {
    this.camera = camera;
    this.world = world;
    this.radius = PLAYER_CFG.radius;
    this.pos = { x: 0, z: 0 };
    this.vel = { x: 0, z: 0 };
    this.onHurt = null;
    this.onDeath = null;
    this.onJump = null;
    this.onLand = null;
    this.view = WEAPONS.pistol;
    this.held = false;
    this.flashlightOn = true;
    camera.rotation.order = 'YXZ';
    this.buildViewmodels();
    this.setWeaponView('pistol');
    this.reset();
  }

  reset() {
    this.pos.x = this.world.spawn.x;
    this.pos.z = this.world.spawn.z;
    this.vel.x = 0;
    this.vel.z = 0;
    this.y = 0; // height of the feet above the ground
    this.vy = 0;
    this.grounded = true;
    this.jumpCd = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.adsT = 0;
    this.health = PLAYER_CFG.maxHealth;
    this.alive = true;
    this.bobT = 0;
    this.recoil = 0;
    this.kickPitch = 0;
    this.flashT = 0;
    this.throwT = 0;
    this.shake = 0;
    this.landDip = 0;
    this.moveFactor = 0;
    this.grenades = PLAYER_CFG.startGrenades;
    this.molotovs = PLAYER_CFG.startMolotovs;
    this.camera.rotation.z = 0;
    this.flashlightOn = true;
    this.applyFlashlight();
    this.applyCamera(0);
  }

  // ----- models -----
  // Builds the first-person model of a weapon from its config (class + `look`).
  // Models are made the first time a weapon is taken and then reused.
  makeGun(cfg) {
    const { group: gun, base, ads, muzzleZ } = buildGunModel(cfg, { arms: true });

    const muzzle = new THREE.Object3D();
    muzzle.position.set(0, 0.015, muzzleZ);
    gun.add(muzzle);
    const big = cfg.class === 'shotgun' || cfg.class === 'lmg' || cfg.class === 'sniper';
    const flashMesh = new THREE.Mesh(
      new THREE.BoxGeometry(big ? 0.11 : 0.07, big ? 0.11 : 0.07, 0.13),
      new THREE.MeshBasicMaterial({ color: 0xffd48a })
    );
    flashMesh.position.set(0, 0.015, muzzleZ - 0.06);
    flashMesh.visible = false;
    gun.add(flashMesh);

    gun.position.copy(base);
    gun.visible = false;
    this.camera.add(gun);
    return { group: gun, muzzle, flashMesh, base, ads, muzzleZ };
  }

  buildViewmodels() {
    this.guns = {}; // made on first use, see setWeaponView
    // One shared muzzle-flash light and the flashlight. Lights are never switched off
    // (only dimmed to 0), because adding or removing lights makes the renderer recompile shaders.
    this.flashLight = new THREE.PointLight(0xffb15a, 0, 12, 2);
    this.camera.add(this.flashLight);
    const spot = new THREE.SpotLight(0xdfe6f0, 0, 45, 0.5, 0.55, 1.2);
    spot.position.set(0.1, -0.05, 0);
    spot.target.position.set(0, 0, -10);
    this.camera.add(spot, spot.target);
    this.flashlight = spot;
  }

  setWeaponView(id) {
    this.view = WEAPONS[id];
    this.viewId = id;
    if (!this.guns[id]) this.guns[id] = this.makeGun(this.view);
    this.currentGun = this.guns[id];
    for (const [key, g] of Object.entries(this.guns)) g.group.visible = this.held && key === id;
    this.flashLight.position.copy(this.currentGun.base).add(this.currentGun.muzzle.position);
  }

  // Show or hide the first-person model and the flashlight (menus hide them).
  setHeld(v) {
    this.held = v;
    this.setWeaponView(this.viewId);
    this.applyFlashlight();
  }

  applyFlashlight() {
    this.flashlight.intensity = this.held && this.flashlightOn ? VISUALS.flashlightIntensity : 0;
  }

  toggleFlashlight() {
    this.flashlightOn = !this.flashlightOn;
    this.applyFlashlight();
    return this.flashlightOn;
  }

  muzzleWorld(out) {
    this.camera.updateMatrixWorld(true);
    return this.currentGun.muzzle.getWorldPosition(out);
  }

  // ----- state -----
  get zoomMul() {
    return lerp(1, this.view.adsZoom, this.adsT);
  }

  get airborneHigh() {
    return !this.grounded && this.y > 0.5;
  }

  kick(amount) {
    this.pitch = Math.min(PITCH_LIMIT, this.pitch + amount);
    this.kickPitch += amount; // the view settles back down by this much (see update)
    this.yaw += (Math.random() - 0.5) * amount * 0.5;
    this.recoil = 1;
    this.flashT = 0.05;
  }

  addShake(a) {
    this.shake = Math.min(1, this.shake + a);
  }

  hurt(amount) {
    if (!this.alive) return;
    this.health = Math.max(0, this.health - amount);
    if (this.onHurt) this.onHurt(amount);
    if (this.health <= 0) {
      this.alive = false;
      if (this.onDeath) this.onDeath();
    }
  }

  heal(amount) {
    if (this.alive) this.health = Math.min(PLAYER_CFG.maxHealth, this.health + amount);
  }

  addThrowable(type, n) {
    if (type === 'grenade') this.grenades = Math.min(PLAYER_CFG.maxGrenades, this.grenades + n);
    else this.molotovs = Math.min(PLAYER_CFG.maxMolotovs, this.molotovs + n);
  }

  takeThrowable(type) {
    if (type === 'grenade' && this.grenades > 0) { this.grenades -= 1; return true; }
    if (type === 'molotov' && this.molotovs > 0) { this.molotovs -= 1; return true; }
    return false;
  }

  // input: { moveX, moveY, sprint, jump, aim }   look: { dx, dy } in mouse pixels
  update(dt, input, look) {
    // aiming blends in and out
    const aimTarget = input.aim ? 1 : 0;
    this.adsT += (aimTarget - this.adsT) * (1 - Math.exp(-16 * dt));
    if (Math.abs(aimTarget - this.adsT) < 0.003) this.adsT = aimTarget;

    // mouse look; zoomed in, the view turns slower so it feels the same on screen
    const sensMul = 1 + (this.view.adsZoom * settings.adsSensitivity - 1) * this.adsT;
    const k = RAD_PER_PIXEL * settings.sensitivity * sensMul;
    this.yaw -= look.dx * k;
    this.pitch -= look.dy * k * (settings.invertY ? -1 : 1);
    this.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, this.pitch));

    // recoil recovery: the muzzle climbs with every shot, then comes back down
    if (this.kickPitch > 0) {
      const back = this.kickPitch * (1 - Math.exp(-5 * dt));
      this.pitch -= back;
      this.kickPitch -= back;
    }

    // jump
    this.jumpCd -= dt;
    if (input.jump && this.grounded && this.jumpCd <= 0) {
      this.vy = PLAYER_CFG.jumpSpeed;
      this.grounded = false;
      this.jumpCd = 0.1;
      if (this.onJump) this.onJump();
    }

    // horizontal movement
    const sprinting = input.sprint && input.moveY > 0 && this.adsT < 0.3;
    const speed = (sprinting ? PLAYER_CFG.sprint : PLAYER_CFG.walk) * lerp(1, PLAYER_CFG.adsMoveMul, this.adsT) * (this.view.moveMul ?? 1);
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let wx = -sin * input.moveY + cos * input.moveX;
    let wz = -cos * input.moveY - sin * input.moveX;
    const len = Math.hypot(wx, wz);
    if (len > 0) {
      wx = (wx / len) * speed;
      wz = (wz / len) * speed;
    }
    const smooth = 1 - Math.exp(-(this.grounded ? 14 : 3) * dt); // little control in the air
    this.vel.x += (wx - this.vel.x) * smooth;
    this.vel.z += (wz - this.vel.z) * smooth;

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    resolveCircleAABB(this.pos, this.radius, this.world.boxes, this.y);
    clampToArena(this.pos, this.radius, this.world.half);

    // vertical movement: gravity, landing on the ground or on top of props
    const prevY = this.y;
    this.vy -= PLAYER_CFG.gravity * dt;
    this.y += this.vy * dt;
    const support = supportHeight(this.pos, this.world.boxes, prevY);
    if (this.vy <= 0 && this.y <= support) {
      const impact = -this.vy;
      this.y = support;
      this.vy = 0;
      if (!this.grounded && impact > 5) {
        this.landDip = Math.min(0.14, impact * 0.008);
        if (this.onLand) this.onLand(impact);
      }
      this.grounded = true;
    } else if (this.y > support + 0.001) {
      this.grounded = false;
    }
    resolveCircleAABB(this.pos, this.radius, this.world.boxes, this.y); // the new height may put us inside a prop

    const speedNow = Math.hypot(this.vel.x, this.vel.z);
    this.moveFactor = Math.min(1, speedNow / PLAYER_CFG.walk);
    if (this.grounded) this.bobT += dt * speedNow * 1.5;
    this.landDip = Math.max(0, this.landDip - dt * 0.6);
    this.shake *= Math.exp(-6 * dt);
    this.applyCamera(speedNow);
  }

  applyCamera(speedNow) {
    const bob = this.grounded ? Math.sin(this.bobT * 2) * 0.035 * Math.min(1, speedNow / PLAYER_CFG.walk) : 0;
    this.camera.position.set(this.pos.x, PLAYER_CFG.eye + this.y + bob - this.landDip, this.pos.z);
    const s = this.shake * 0.05;
    this.camera.rotation.set(
      this.pitch + (Math.random() - 0.5) * s,
      this.yaw + (Math.random() - 0.5) * s,
      (Math.random() - 0.5) * s,
      'YXZ'
    );
  }

  // Rifle sway, recoil, aiming, reload, weapon swap and throw motion.
  animateViewmodel(dt, weapon) {
    const gun = this.currentGun;
    const shotgun = this.view.class === 'shotgun' || this.view.class === 'sniper';
    gun.group.visible = this.held && !(this.view.scope && this.adsT > 0.85); // looking through the scope
    this.recoil = Math.max(0, this.recoil - dt * (shotgun ? 4 : 9));
    this.flashT = Math.max(0, this.flashT - dt);
    gun.flashMesh.visible = this.flashT > 0;
    this.flashLight.intensity = this.flashT > 0 ? 8 : 0;
    this.throwT = Math.max(0, this.throwT - dt);

    const a = this.adsT;
    const sway = Math.sin(this.bobT * 2) * 0.006 * this.moveFactor * (1 - a);
    const rp = weapon ? weapon.reloadProgress : 0;
    const reloadDip = Math.sin(rp * Math.PI);
    const equip = weapon ? weapon.equipProgress : 1;
    const throwDip = Math.sin((this.throwT / 0.45) * Math.PI) * 0.25;
    gun.group.position.set(
      lerp(gun.base.x, gun.ads.x, a) + sway,
      lerp(gun.base.y, gun.ads.y, a) - reloadDip * 0.14 - (1 - equip) * 0.35 - throwDip,
      lerp(gun.base.z, gun.ads.z, a) + this.recoil * (shotgun ? 0.09 : 0.05)
    );
    gun.group.rotation.set(this.recoil * (shotgun ? 0.12 : 0.06) - reloadDip * 0.5 + (1 - equip) * 0.6, 0, reloadDip * 0.35);
  }
}
