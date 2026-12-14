import * as THREE from 'three';
import { VISUALS } from './config/visuals.js';
import { WEAPONS, WEAPON_ORDER, THROWABLES, DROPS, WAVE_CFG, DIFFICULTIES, CHEST } from './config/balance.js';
import { MAP_IDS } from './maps/index.js';
import { settings, onSettingsChange } from './core/settings.js';
import { loadJSON, saveJSON } from './core/storage.js';
import { t, onLanguageChange } from './core/i18n.js';
import { World } from './game/World.js';
import { Player } from './game/Player.js';
import { ZombieManager } from './game/ZombieManager.js';
import { Weapon } from './game/Weapon.js';
import { Director } from './game/Director.js';
import { Effects } from './game/Effects.js';
import { Pickups } from './game/Pickups.js';
import { Throwables } from './game/Throwables.js';
import { Hazards } from './game/Hazards.js';
import { Economy } from './game/Economy.js';
import { Loadout } from './game/Loadout.js';
import { Chests } from './game/Chests.js';
import { GameAudio } from './audio/GameAudio.js';
import { Input } from './ui/Input.js';
import { Hud } from './ui/Hud.js';
import { Panels } from './ui/Panels.js';
import { Minimap } from './ui/Minimap.js';

const BEST_KEY = 'dz3d_best'; // one record per difficulty: dz3d_best_easy ...
const MAP_KEY = 'dz3d_map';
const DIFF_KEY = 'dz3d_diff';

// Ties everything together and runs the main loop.
// States: menu -> starting -> playing <-> paused -> dying -> gameover
export class Game {
  // `options.renderer` lets tests run the game without a graphics card.
  constructor(root, options = {}) {
    const renderer = options.renderer || new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = VISUALS.exposure;
    root.appendChild(renderer.domElement);
    this.renderer = renderer;
    this.canvas = renderer.domElement;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.05, 260);
    this.scene.add(this.camera);

    const saved = loadJSON(MAP_KEY, 'parking');
    this.mapId = MAP_IDS.includes(saved) ? saved : 'parking';
    const savedDiff = loadJSON(DIFF_KEY, 'normal');
    this.difficultyId = DIFFICULTIES[savedDiff] ? savedDiff : 'normal';
    this.world = new World(this.scene);
    this.world.load(this.mapId, { chests: this.diff.chests });

    this.player = new Player(this.camera, this.world);
    this.zombies = new ZombieManager(this.scene, this.world);
    this.effects = new Effects(this.scene);
    this.pickups = new Pickups(this.scene);
    this.audio = new GameAudio();
    this.input = new Input(this.canvas);
    this.hud = new Hud();
    this.minimap = new Minimap(document.getElementById('minimap'));
    this.mapFrame = 0;
    this.economy = new Economy();
    this.loadout = new Loadout('pistol');
    this.chests = new Chests(this.world, WEAPONS, {
      onOpen: () => this.audio.chestOpen(),
      onTick: () => this.audio.chestTick(),
      onOffer: () => this.audio.chestReward(), // the weapon is ready: it floats above the chest until you take it
      onGrant: (id) => this.giveWeapon(id)
    });

    this.hazards = new Hazards(this.scene, {
      zombies: this.zombies,
      player: this.player,
      effects: this.effects,
      onKill: (z, part) => this.onKill(z, part)
    });
    this.throwables = new Throwables(this.scene, this.world, this.zombies, {
      onExplode: (pos) => {
        this.hazards.explode(pos);
        this.audio.explosion();
      },
      onShatter: (pos) => {
        this.hazards.startFire(pos);
        this.audio.shatter();
      },
      onBounce: () => this.audio.bounce()
    });

    this.muzzlePos = new THREE.Vector3();
    this.tmpDir = new THREE.Vector3();
    const deps = { camera: this.camera, scene: this.scene, world: this.world, zombies: this.zombies, player: this.player };
    const callbacks = {
      onShot: (end, pellet) => {
        const gun = this.weapon.id;
        this.effects.tracer(this.player.muzzleWorld(this.muzzlePos), end);
        if (pellet === 0) {
          this.player.kick(WEAPONS[gun].recoilKick);
          if (gun === 'shotgun') this.audio.shotgun();
          else this.audio.shot();
        }
      },
      onHit: (h) => {
        this.effects.burst(h.point, h.killed ? 14 : h.pellets > 1 ? 3 : 6);
        this.audio.hit(h.head);
        this.hud.hitMarker(h.head, h.killed);
        if (h.killed) this.onKill(h.zombie, h.part);
      },
      onDry: () => this.audio.dry(),
      onReloadStart: () => this.audio.reload()
    };
    this.weapons = {};
    for (const id of WEAPON_ORDER) this.weapons[id] = new Weapon(WEAPONS[id], deps, callbacks);
    this.throwCd = 0;

    this.director = new Director(
      { world: this.world, zombies: this.zombies, player: this.player },
      {
        onWaveStart: (n) => {
          this.hud.announce(t('hud.waveStart', { n }));
          this.audio.wave();
        },
        onWaveClear: (n) => {
          this.player.heal(WAVE_CFG.clearHeal);
          this.ownedWeapons().forEach((w) => w.addReserve(w.cfg.waveAmmo));
          this.player.addThrowable('grenade', 1);
          if (n % 2 === 0) this.player.addThrowable('molotov', 1);
          this.stats.score += 100 * n;
          this.hud.announce(t('hud.waveClear', { n }), 3200, true);
        }
      }
    );

    this.director.setDifficulty(this.difficultyId);

    this.player.onHurt = () => {
      this.hud.damageFlash();
      this.audio.hurt();
    };
    this.player.onDeath = () => this.beginDeath();
    this.player.onJump = () => this.audio.jump();
    this.player.onLand = (impact) => this.audio.land(impact);

    this.stats = { kills: 0, score: 0, time: 0 };
    this.deathT = 0;
    this.orbitT = 0;
    this.clock = 0;
    this.lastZoom = -1;
    this.state = 'menu';

    this.panels = new Panels({
      initialMap: this.mapId,
      initialDifficulty: this.difficultyId,
      onPlay: () => this.startGame(),
      onResume: () => this.resume(),
      onMenu: () => this.toMenu(),
      onMap: (id) => this.selectMap(id),
      onDifficulty: (id) => this.selectDifficulty(id)
    });
    this.panels.setBest(this.loadBest());
    this.panels.show('main');
    this.setState('menu');

    window.addEventListener('resize', () => this.resize());
    onSettingsChange(() => this.applyFov(true));
    onLanguageChange(() => this.hud.refresh());
    document.addEventListener('pointerlockchange', () => this.onLockChange());
    document.addEventListener('pointerlockerror', () => this.onLockError());
    this.resize();

    this.last = performance.now();
    this.frame = this.frame.bind(this);
    requestAnimationFrame(this.frame);
  }

  get diff() {
    return DIFFICULTIES[this.difficultyId];
  }

  // the weapon in the player's hands
  get weapon() {
    return this.weapons[this.loadout.currentId];
  }

  ownedWeapons() {
    return this.loadout.ownedIds().map((id) => this.weapons[id]);
  }

  loadBest() {
    return loadJSON(`${BEST_KEY}_${this.difficultyId}`, null);
  }

  // ----- maps -----
  selectMap(id) {
    if (!MAP_IDS.includes(id)) return;
    this.mapId = id;
    saveJSON(MAP_KEY, id);
    if (this.world.id !== id) this.world.load(id, { chests: this.diff.chests });
    this.resetRun();
  }

  selectDifficulty(id) {
    if (!DIFFICULTIES[id]) return;
    this.difficultyId = id;
    saveJSON(DIFF_KEY, id);
    this.director.setDifficulty(id);
    if (this.world.chestCount !== this.diff.chests) this.world.load(this.mapId, { chests: this.diff.chests });
    this.panels.setBest(this.loadBest());
    this.resetRun();
  }

  // ----- state -----
  setState(s) {
    this.state = s;
    const inGame = s === 'starting' || s === 'playing' || s === 'paused' || s === 'dying';
    this.player.setHeld(inGame);
    this.hud.show(inGame);
  }

  async requestLock() {
    const c = this.canvas;
    try {
      const p = c.requestPointerLock({ unadjustedMovement: true }); // raw mouse: no OS acceleration
      if (p && p.then) await p;
    } catch (e) {
      try {
        c.requestPointerLock(); // browsers without raw-input support
      } catch (e2) {
        this.onLockError();
      }
    }
  }

  startGame() {
    this.audio.unlock();
    if (this.world.id !== this.mapId || this.world.chestCount !== this.diff.chests) this.world.load(this.mapId, { chests: this.diff.chests });
    this.resetRun();
    this.setState('starting');
    this.panels.hide();
    this.requestLock();
  }

  resume() {
    this.audio.unlock();
    this.requestLock();
  }

  pause(message) {
    this.setState('paused');
    this.input.reset();
    this.panels.show('pause', { message });
  }

  toMenu() {
    this.resetRun();
    this.setState('menu');
    this.panels.show('main');
  }

  resetRun() {
    this.player.reset();
    Object.values(this.weapons).forEach((w) => w.reset());
    this.economy.reset();
    this.loadout.reset();
    this.chests.reset();
    this.player.setWeaponView(this.loadout.currentId);
    this.zombies.clear();
    this.pickups.clear();
    this.effects.clear();
    this.throwables.clear();
    this.hazards.clear();
    this.director.reset();
    this.stats = { kills: 0, score: 0, time: 0 };
    this.throwCd = 0;
    this.hud.refresh();
    this.input.reset();
    this.applyFov(true);
  }

  onLockChange() {
    const locked = document.pointerLockElement === this.canvas;
    if (locked) {
      if (this.state === 'starting' || this.state === 'paused') {
        this.setState('playing');
        this.panels.hide();
        this.input.reset();
      }
    } else if (this.state === 'playing') {
      this.pause();
    }
  }

  onLockError() {
    if (this.state === 'starting' || this.state === 'paused') this.pause(t('pause.lockFailed'));
  }

  // part: 'head' | 'body' | 'limb' | 'other' (explosion or fire)
  onKill(zombie, part) {
    this.stats.kills += 1;
    this.stats.score += zombie.score + (part === 'head' ? 50 : 0);
    const earned = this.economy.awardKill(part);
    this.hud.cashPop(earned);
    this.audio.cash();
    this.audio.zombieDeath({ x: zombie.x, y: 1, z: zombie.z }, Math.hypot(zombie.x - this.player.pos.x, zombie.z - this.player.pos.z));
    const r = Math.random();
    const D = DROPS;
    let type = null;
    if (r < D.ammoChance) type = 'ammo';
    else if (r < D.ammoChance + D.healthChance) type = 'health';
    else if (r < D.ammoChance + D.healthChance + D.grenadeChance) type = 'grenade';
    else if (r < D.ammoChance + D.healthChance + D.grenadeChance + D.molotovChance) type = 'molotov';
    if (type) this.pickups.spawn(type, zombie.x, zombie.z);
  }

  beginDeath() {
    this.state = 'dying';
    this.deathT = 0;
    this.input.reset();
  }

  endRun() {
    const result = { wave: this.director.wave, kills: this.stats.kills, score: this.stats.score, time: this.stats.time };
    const best = this.loadBest();
    const isBest = !best || result.wave > best.wave || (result.wave === best.wave && result.score > best.score);
    if (isBest) {
      saveJSON(`${BEST_KEY}_${this.difficultyId}`, { wave: result.wave, score: result.score });
      this.panels.setBest({ wave: result.wave, score: result.score });
    }
    this.setState('gameover');
    if (document.pointerLockElement) document.exitPointerLock();
    this.panels.showOver(result, isBest && result.score > 0);
  }

  // ----- weapons, chests and throwing -----
  switchWeapon(request) {
    const old = this.weapon;
    if (!this.loadout.switchTo(request)) return;
    old.cancelReload();
    this.weapon.equip();
    this.player.setWeaponView(this.weapon.id);
    this.audio.equip();
  }

  // A weapon from a chest goes into the loadout and into the player's hands.
  // The weapon the player took from a chest goes into the loadout and into their hands.
  // (Its name is not announced on screen; it shows in the weapon slot.)
  giveWeapon(id) {
    const inHand = this.weapon;
    const result = this.loadout.give(id);
    const w = this.weapons[id];
    this.audio.equip();
    if (result.duplicate) {
      // already carrying it: just refill the ammo
      w.mag = w.cfg.mag;
      w.addReserve(w.cfg.mag * 3);
      this.hud.announce(t('hud.refilled'), 2000, true);
      return;
    }
    inHand.cancelReload();
    w.reset(); // fresh weapon with full ammo
    w.equip();
    this.player.setWeaponView(w.id);
  }

  // E next to a chest: pay to open it, or take the weapon it is offering.
  useChest(chest) {
    if (chest.state === 'offer') {
      this.chests.take(chest);
      return;
    }
    const res = this.chests.tryOpen(chest, this.economy);
    if (!res.ok && res.reason === 'money') {
      this.hud.announce(t('hud.chestNoMoney', { price: CHEST.price }), 1600, true);
      this.audio.dry();
    }
  }

  throwItem(type) {
    if (this.throwCd > 0) return;
    if (!this.player.takeThrowable(type)) {
      this.audio.dry();
      return;
    }
    this.throwCd = THROWABLES[type].cooldown;
    const dir = this.camera.getWorldDirection(this.tmpDir);
    const p = this.player;
    const origin = { x: this.camera.position.x + dir.x * 0.6, y: this.camera.position.y - 0.15 + dir.y * 0.6, z: this.camera.position.z + dir.z * 0.6 };
    const speed = THROWABLES[type].speed;
    this.throwables.throwItem(type, origin, {
      x: dir.x * speed + p.vel.x * 0.6,
      y: dir.y * speed + 3.2,
      z: dir.z * speed + p.vel.z * 0.6
    });
    p.throwT = 0.45;
    this.audio.throw();
  }

  // ----- display -----
  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.applyFov(true);
  }

  // The slider is the horizontal field of view; Three.js wants the vertical one.
  // Aiming narrows it smoothly.
  applyFov(force = false) {
    const zoom = this.player ? this.player.zoomMul : 1;
    if (!force && Math.abs(zoom - this.lastZoom) < 1e-4) return;
    this.lastZoom = zoom;
    const hf = (settings.fov * Math.PI) / 180;
    const hfEff = 2 * Math.atan(Math.tan(hf / 2) * zoom);
    const vf = 2 * Math.atan(Math.tan(hfEff / 2) / this.camera.aspect);
    this.camera.fov = Math.min(110, Math.max(6, (vf * 180) / Math.PI));
    this.camera.updateProjectionMatrix();
  }

  // ----- loop -----
  frame(now) {
    requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.clock += dt;
    this.world.update(dt);

    if (this.state === 'playing') this.updatePlaying(dt);
    else if (this.state === 'dying') this.updateDying(dt);
    else if (this.state === 'menu' || this.state === 'gameover') this.updateOrbit(dt);

    this.renderer.render(this.scene, this.camera);
  }

  updatePlaying(dt) {
    const look = this.input.consumeLook();
    const keys = this.input.poll();
    if (keys.switchTo) this.switchWeapon(keys.switchTo);
    if (keys.throwType) this.throwItem(keys.throwType);
    this.throwCd = Math.max(0, this.throwCd - dt);
    if (keys.flashlight) {
      this.player.toggleFlashlight();
      this.audio.flashlightClick();
    }
    if (keys.minimap) this.minimap.toggle();

    const nearChest = this.chests.nearest(this.player.pos);
    if (keys.use && nearChest) this.useChest(nearChest);
    this.chests.update(dt);

    this.player.update(dt, keys, look);
    this.applyFov();
    const weapon = this.weapon;
    weapon.update(dt, keys.fire, keys.firePressed, keys.reload);
    this.player.animateViewmodel(dt, weapon);

    this.director.update(dt);
    this.audio.updateListener(this.camera);
    this.zombies.update(
      dt,
      this.player,
      (z) => {
        this.player.hurt(z.damage);
        this.audio.zombieAttack({ x: z.x, y: 1.3 * z.scale, z: z.z }, Math.hypot(z.x - this.player.pos.x, z.z - this.player.pos.z));
      },
      (z, dist) => this.audio.zombieVoice(z.typeKey, { x: z.x, y: 1.4 * z.scale, z: z.z }, dist),
      (z) => this.onKill(z, 'other')
    );
    this.throwables.update(dt);
    this.hazards.update(dt, this.clock);
    this.pickups.update(dt, this.player, (type) => {
      if (type === 'ammo') this.ownedWeapons().forEach((w) => w.addReserve(w.cfg.pickupAmmo));
      else if (type === 'health') this.player.heal(DROPS.healthAmount);
      else this.player.addThrowable(type, 1);
      this.audio.pickup();
    });
    this.effects.update(dt);
    this.stats.time += dt;

    // the radar is redrawn about 20 times a second
    if (++this.mapFrame % 3 === 0) {
      this.minimap.update({ player: this.player, world: this.world, zombies: this.zombies, pickups: this.pickups, time: this.clock });
    }

    let prompt = '';
    let promptBad = false;
    if (nearChest && nearChest.state === 'idle') {
      const affordable = this.economy.canAfford(CHEST.price);
      prompt = affordable ? t('hud.chestPrompt', { price: CHEST.price }) : t('hud.chestNoMoney', { price: CHEST.price });
      promptBad = !affordable;
    } else if (nearChest && nearChest.state === 'offer') {
      prompt = t('hud.chestTake');
    }

    this.hud.update({
      money: this.economy.money,
      slots: this.loadout.slots,
      slotIndex: this.loadout.index,
      prompt,
      promptBad,
      wave: Math.max(1, this.director.wave),
      left: this.director.remaining,
      kills: this.stats.kills,
      score: this.stats.score,
      health: this.player.health,
      weaponId: weapon.id,
      mag: weapon.mag,
      reserve: weapon.reserve,
      reloading: weapon.reloading,
      grenades: this.player.grenades,
      molotovs: this.player.molotovs,
      countdown: this.director.phase === 'countdown' ? this.director.countdown : 0,
      spread: weapon.spread,
      ads: this.player.adsT,
      scoped: !!weapon.cfg.scope && this.player.adsT > 0.85,
      flash: this.player.flashlightOn
    });
  }

  updateDying(dt) {
    this.deathT += dt;
    const k = Math.min(1, this.deathT / 0.8);
    this.camera.position.y = 1.7 + (0.35 - 1.7) * k;
    this.camera.rotation.z = k * 0.9;
    this.zombies.update(dt, this.player, () => {}, null, (z) => this.onKill(z, 'other'));
    this.throwables.update(dt);
    this.hazards.update(dt, this.clock);
    this.effects.update(dt);
    this.stats.time += dt;
    if (this.deathT > 1.8) this.endRun();
  }

  // Slow circling camera behind the menus.
  updateOrbit(dt) {
    this.orbitT += dt * 0.08;
    const r = this.world.half * 0.78;
    this.camera.position.set(Math.sin(this.orbitT) * r, 9, Math.cos(this.orbitT) * r);
    this.camera.lookAt(0, 1.5, 0);
    this.camera.fov = 60;
    this.camera.updateProjectionMatrix();
    this.lastZoom = -1;
    this.effects.update(dt);
  }
}
