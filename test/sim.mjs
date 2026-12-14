// Headless tests: no browser needed. Run with `npm test`.
// They build the real maps, player, zombies, weapons, throwables and wave director,
// then play the game in code.
import * as THREE from 'three';
import assert from 'node:assert/strict';
import { mulberry32 } from '../src/core/rng.js';
import { resolveCircleAABB, supportHeight } from '../src/game/collision.js';
import { sanitize, DEFAULTS, LIMITS, settings } from '../src/core/settings.js';
import { buildWave, waveSize, scaling, bossCount } from '../src/config/waves.js';
import { Economy } from '../src/game/Economy.js';
import { Loadout } from '../src/game/Loadout.js';
import { Chests, rollChestWeapon } from '../src/game/Chests.js';
import { World } from '../src/game/World.js';
import { Player } from '../src/game/Player.js';
import { ZombieManager } from '../src/game/ZombieManager.js';
import { Weapon } from '../src/game/Weapon.js';
import { Director } from '../src/game/Director.js';
import { Pickups } from '../src/game/Pickups.js';
import { Effects } from '../src/game/Effects.js';
import { Throwables } from '../src/game/Throwables.js';
import { Hazards } from '../src/game/Hazards.js';
import { MAP_IDS } from '../src/maps/index.js';
import { buildGunModel } from '../src/game/GunModel.js';
import { worldToMap, Minimap, MINIMAP } from '../src/ui/Minimap.js';
import { GameAudio } from '../src/audio/GameAudio.js';
import { VISUALS } from '../src/config/visuals.js';
import en from '../src/locales/en.js';
import tr from '../src/locales/tr.js';
import ru from '../src/locales/ru.js';
import { WEAPONS, THROWABLES, DROPS, WAVE_CFG, PLAYER_CFG, DIFFICULTIES, MONEY, CHEST, TIER_COLORS } from '../src/config/balance.js';

Math.random = mulberry32(12345); // same results every run
let passed = 0;
const test = (name, fn) => {
  fn();
  passed++;
  console.log('  ok  ' + name);
};
const NO_INPUT = { moveX: 0, moveY: 0, sprint: false, jump: false, aim: false };
const NO_LOOK = { dx: 0, dy: 0 };

function makeGame(mapId = 'parking', diffId = 'normal') {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 200);
  scene.add(camera);
  const world = new World(scene, { textures: false });
  world.load(mapId, { chests: DIFFICULTIES[diffId].chests });
  const player = new Player(camera, world);
  const zombies = new ZombieManager(scene, world);
  const log = { shots: 0, hits: 0, heads: 0, kills: 0, dry: 0, hurt: 0, boom: 0, shatter: 0, waveStarts: [], waveClears: [], jumps: 0, lands: 0 };
  const pickups = new Pickups(scene);
  const effects = new Effects(scene);
  const onKill = (z, head) => { log.kills++; };
  const hazards = new Hazards(scene, { zombies, player, onKill, effects });
  const throwables = new Throwables(scene, world, zombies, {
    onExplode: (p) => { log.boom++; hazards.explode(p); },
    onShatter: (p) => { log.shatter++; hazards.startFire(p); }
  });
  const deps = { camera, scene, world, zombies, player };
  const cb = {
    onShot: (end, i) => { if (i === 0) log.shots++; },
    onHit: (h) => { log.hits++; if (h.head) log.heads++; if (h.killed) onKill(h.zombie, h.head); },
    onDry: () => log.dry++
  };
  const weapons = [new Weapon(WEAPONS.rifle, deps, cb), new Weapon(WEAPONS.shotgun, deps, cb), new Weapon(WEAPONS.pistol, deps, cb)];
  const director = new Director({ world, zombies, player }, {
    onWaveStart: (n) => log.waveStarts.push(n),
    onWaveClear: (n) => {
      log.waveClears.push(n);
      player.heal(WAVE_CFG.clearHeal);
      weapons.forEach((w) => w.addReserve(w.cfg.waveAmmo));
    }
  });
  director.setDifficulty(diffId);
  player.setWeaponView('rifle'); // most tests use the rifle
  player.onHurt = () => log.hurt++;
  player.onJump = () => log.jumps++;
  player.onLand = () => log.lands++;
  const g = { scene, camera, world, player, zombies, weapons, weapon: weapons[0], director, pickups, effects, throwables, hazards, log, clock: 0 };
  return g;
}

function step(g, dt, input = NO_INPUT, look = NO_LOOK, fire = false, reload = false, pressed = false) {
  g.clock += dt;
  g.world.update(dt);
  g.player.update(dt, input, look);
  g.weapon.update(dt, fire, pressed, reload);
  g.player.animateViewmodel(dt, g.weapon);
  g.director.update(dt);
  g.zombies.update(dt, g.player, (z) => g.player.hurt(z.damage), null, (z) => g.log.kills++);
  g.throwables.update(dt);
  g.hazards.update(dt, g.clock);
  g.pickups.update(dt, g.player, (type) => {
    if (type === 'ammo') g.weapons.forEach((w) => w.addReserve(w.cfg.pickupAmmo));
    else if (type === 'health') g.player.heal(DROPS.healthAmount);
    else g.player.addThrowable(type, 1);
  });
  g.effects.update(dt);
}
const run = (g, seconds, ...args) => { for (let i = 0; i < Math.round(seconds * 60); i++) step(g, 1 / 60, ...args); };
const calm = (g) => { g.director.countdown = 1e9; g.director.phase = 'countdown'; }; // no waves in unit tests

console.log('Unit tests');

test('collision: boxes with a height can be walked over from above', () => {
  const b = [{ minX: -1, maxX: 1, minZ: -1, maxZ: 1, top: 1.0 }];
  const low = { x: 0.9, z: 0 };
  resolveCircleAABB(low, 0.4, b, 0);
  assert.ok(low.x >= 1.4 - 1e-6, 'feet on the ground: blocked');
  const high = { x: 0.9, z: 0 };
  resolveCircleAABB(high, 0.4, b, 1.0);
  assert.equal(high.x, 0.9, 'feet at the top: free to walk');
  assert.equal(supportHeight({ x: 0, z: 0 }, b, 1.0), 1.0);
  assert.equal(supportHeight({ x: 0, z: 0 }, b, 0.3), 0, 'too low to stand on it');
  assert.equal(supportHeight({ x: 5, z: 5 }, b, 1.0), 0);
  const inside = { x: 0.1, z: 0.8 };
  resolveCircleAABB(inside, 0.4, [{ minX: -1, maxX: 1, minZ: -1, maxZ: 1 }]);
  assert.ok(inside.z >= 1.4 - 1e-6);
});

test('settings: broken data becomes valid settings; new aim settings exist', () => {
  assert.deepEqual(sanitize(null), DEFAULTS);
  assert.deepEqual(sanitize('junk'), DEFAULTS);
  const s = sanitize({ sensitivity: 99, fov: -5, volume: 'loud', invertY: 'yes', adsSensitivity: 50, aimToggle: true });
  assert.equal(s.sensitivity, LIMITS.sensitivity.max);
  assert.equal(s.fov, LIMITS.fov.min);
  assert.equal(s.volume, DEFAULTS.volume);
  assert.equal(s.invertY, false);
  assert.equal(s.adsSensitivity, LIMITS.adsSensitivity.max);
  assert.equal(s.aimToggle, true);
  assert.equal(sanitize({ sensitivity: 0.5 }).sensitivity, 0.5);
});

test('waves: size grows, runners come later on easy, brutes every 5th wave', () => {
  assert.equal(waveSize(1), 5);
  assert.ok(waveSize(100) <= 48);
  const E = DIFFICULTIES.easy, N = DIFFICULTIES.normal, H = DIFFICULTIES.hard;
  assert.ok(buildWave(1, N).every((t) => t === 'walker'));
  assert.equal(buildWave(1, N).length, 5);
  assert.ok(buildWave(1, E).length < buildWave(1, N).length && buildWave(1, N).length < buildWave(1, H).length, 'harder = more zombies');
  assert.ok(buildWave(8, N).includes('runner'));
  assert.ok(buildWave(3, E).every((t) => t !== 'runner'), 'easy has no runners before wave 4');
  const bosses = (n, d) => buildWave(n, d).filter((t) => t === 'brute').length;
  // big zombies: easy 5 / normal 10 / hard 15 in wave 5, then one more every 5 waves
  assert.deepEqual([bosses(5, E), bosses(5, N), bosses(5, H)], [5, 10, 15]);
  assert.deepEqual([bosses(10, E), bosses(10, N), bosses(10, H)], [6, 11, 16]);
  assert.deepEqual([bosses(15, E), bosses(15, N), bosses(15, H)], [7, 12, 17]);
  assert.deepEqual([bosses(20, E), bosses(20, N), bosses(20, H)], [8, 13, 18]);
  for (const n of [1, 2, 3, 4, 6, 7, 8, 9, 11]) assert.equal(bosses(n, H), 0, `no big zombies in wave ${n}`);
  assert.equal(bossCount(5, H), 15);
});

test('difficulty: zombies get tougher every wave, harder modes are faster, tougher and grow quicker', () => {
  const E = DIFFICULTIES.easy, N = DIFFICULTIES.normal, H = DIFFICULTIES.hard;
  assert.equal(scaling(1, N).hp, 1);
  assert.ok(Math.abs(scaling(2, N).hp - 1.06) < 1e-9, '+6% per wave on normal');
  assert.ok(Math.abs(scaling(11, N).hp - 1.6) < 1e-9);
  assert.ok(Math.abs(scaling(2, E).hp / scaling(1, E).hp - 1.04 / 1) < 1e-9, '+4% on easy');
  assert.ok(Math.abs(scaling(2, H).hp / scaling(1, H).hp - 1.09) < 1e-9, '+9% on hard');
  for (let n = 1; n < 30; n++) {
    assert.ok(scaling(n + 1, N).hp > scaling(n, N).hp, 'health rises every wave');
    assert.ok(scaling(n, E).hp < scaling(n, N).hp && scaling(n, N).hp < scaling(n, H).hp);
    assert.ok(scaling(n, E).speed < scaling(n, N).speed && scaling(n, N).speed < scaling(n, H).speed);
  }
  assert.ok(scaling(100, H).speed <= 1.35 * H.speedMul + 1e-9, 'speed growth is capped');
  assert.equal(E.chests, 1); assert.equal(N.chests, 1); assert.equal(H.chests, 2);
  assert.equal(E.jumpers, false); assert.equal(N.jumpers, false); assert.equal(H.jumpers, true);
});

test('director: spawned zombies really get the wave health, speed and limits of the difficulty', () => {
  for (const id of ['easy', 'normal', 'hard']) {
    const g = makeGame('parking', id);
    g.director.countdown = 0;
    let seen = 0;
    for (let i = 0; i < 60 * 12 && seen < 3; i++) {
      g.director.update(1 / 60);
      seen = g.zombies.pool.filter((z) => z.state === 'chasing').length;
    }
    const z = g.zombies.pool.find((q) => q.state === 'chasing');
    const base = z.typeKey === 'runner' ? 55 : 100;
    assert.ok(Math.abs(z.maxHp - base * DIFFICULTIES[id].hpMul) < 1e-6, `${id}: hp ${z.maxHp}`);
    assert.equal(g.zombies.ctx.jumpers, DIFFICULTIES[id].jumpers);
  }
  // wave 7 on normal: +36% health
  const g = makeGame('parking', 'normal');
  g.director.wave = 6;
  g.director.countdown = 0;
  g.director.update(1 / 60);
  assert.equal(g.director.wave, 7);
  assert.ok(Math.abs(g.director.diff.hp - 1.36) < 1e-9);
});

test('money: head 100, body 60, arms and legs 40, explosions and fire 50; spending', () => {
  const e = new Economy();
  assert.equal(e.awardKill('head'), 100);
  assert.equal(e.awardKill('body'), 60);
  assert.equal(e.awardKill('limb'), 40);
  assert.equal(e.awardKill('other'), 50);
  assert.equal(e.money, 250);
  assert.equal(e.spend(500), false);
  assert.equal(e.money, 250, 'failed purchase costs nothing');
  e.money = 600;
  assert.equal(e.spend(CHEST.price), true);
  assert.equal(e.money, 100);
  assert.equal(MONEY.head, 100); assert.equal(CHEST.price, 500);
});

test('zombie hit parts: head, torso and limbs are reported separately', () => {
  const g = makeGame();
  calm(g);
  g.world.solids.length = 0;
  const parts = {};
  for (const m of g.zombies.spawn('walker', 0, -50, { speed: 1, hp: 1 }).hitMeshes) parts[m.userData.part] = (parts[m.userData.part] || 0) + 1;
  assert.deepEqual(parts, { body: 1, head: 1, limb: 4 });
  // shoot a leg and an arm of a standing zombie and check the reported part
  const z = g.zombies.spawn('walker', 0, -6, { speed: 1, hp: 1 });
  z.speed = 0;
  g.scene.updateMatrixWorld(true);
  const seen = [];
  g.weapons[0].cb.onHit = (h) => seen.push(h.part);
  g.player.pitch = -Math.atan((1.7 - 0.3) / 6); // knee height
  g.player.applyCamera(0);
  g.weapons[0].spread; g.weapons[0].shoot();
  g.weapons[0].cooldown = 0;
  g.player.pitch = -Math.atan((1.7 - 1.1) / 6);
  g.player.applyCamera(0);
  g.weapons[0].shoot();
  g.weapons[0].cooldown = 0;
  g.player.pitch = -Math.atan((1.7 - 1.68) / 6);
  g.player.applyCamera(0);
  g.weapons[0].shoot();
  assert.ok(seen.includes('limb'), `parts seen: ${seen}`);
  assert.ok(seen.includes('body') && seen.includes('head'), `parts seen: ${seen}`);
});

test('pistol: you start with it, one click one shot, 12 rounds, reload', () => {
  const g = makeGame();
  const p = g.weapons[2];
  assert.equal(p.id, 'pistol');
  assert.equal(p.mag, 12);
  p.update(0.016, true, true, false);
  p.update(0.016, true, false, false); // holding: no second shot
  assert.equal(p.mag, 11);
  assert.equal(WEAPONS.pistol.startOnly, true);
  assert.ok(WEAPONS.pistol.damage < WEAPONS.rifle.damage);
  p.update(0.3, false, true, false);
  assert.equal(p.mag, 10);
});

test('loadout: start with the pistol only, chests fill 2 slots, a full loadout swaps the weapon in hand', () => {
  const l = new Loadout('pistol');
  assert.deepEqual(l.slots, ['pistol', null, null]);
  assert.equal(l.currentId, 'pistol');
  assert.equal(l.switchTo('slot1'), false, 'empty slot cannot be selected');
  assert.equal(l.switchTo('next'), false, 'nothing to switch to');
  let r = l.give('rifle');
  assert.deepEqual(r, { slot: 1, replaced: null, duplicate: false });
  assert.equal(l.currentId, 'rifle', 'new weapon is taken in hand');
  r = l.give('shotgun');
  assert.equal(r.slot, 2);
  assert.deepEqual(l.slots, ['pistol', 'rifle', 'shotgun']);
  assert.equal(l.give('rifle').duplicate, true, 'duplicate is not stored twice');
  r = l.give('sniper');
  assert.equal(r.replaced, 'shotgun', 'weapon in hand is swapped');
  assert.deepEqual(l.slots, ['pistol', 'rifle', 'sniper']);
  l.switchTo('slot0');
  r = l.give('smg');
  assert.equal(r.slot, 1, 'holding the pistol: slot 1 is replaced, the pistol stays');
  assert.equal(l.slots[0], 'pistol');
  l.switchTo('slot2');
  assert.equal(l.switchTo('toggle'), true);
  assert.equal(l.currentId, 'smg', 'Q returns to the previous weapon');
  l.switchTo('slot0');
  l.switchTo('next');
  assert.equal(l.index, 1);
  l.switchTo('prev');
  assert.equal(l.index, 0);
  l.reset();
  assert.deepEqual(l.slots, ['pistol', null, null]);
});

test('chest roll: rare weapons come out less often, the pistol never does', () => {
  const table = {
    pistol: { id: 'pistol', tier: 'common', startOnly: true },
    a: { id: 'a', tier: 'common' }, b: { id: 'b', tier: 'uncommon' }, c: { id: 'c', tier: 'rare' },
    d: { id: 'd', tier: 'epic' }, e: { id: 'e', tier: 'legendary' }
  };
  const rand = mulberry32(77);
  const count = {};
  for (let i = 0; i < 20000; i++) {
    const id = rollChestWeapon(table, rand);
    count[id] = (count[id] || 0) + 1;
  }
  assert.equal(count.pistol, undefined);
  assert.ok(count.a > count.b && count.b > count.c && count.c > count.d && count.d > count.e, JSON.stringify(count));
  assert.ok(Math.abs(count.e / 20000 - 0.03) < 0.008, `legendary ${count.e / 200}%`);
  // with the weapons that exist today (all uncommon) it still works
  assert.ok(Object.keys(WEAPONS).includes(rollChestWeapon(WEAPONS, rand)));
  assert.equal(rollChestWeapon({ pistol: WEAPONS.pistol }, rand), null);
});

test('chests: 1 on easy and normal, 2 on hard, far from spawn (and each other), jumpable height', () => {
  for (const map of MAP_IDS) {
    for (const id of ['easy', 'normal', 'hard']) {
      const g = makeGame(map, id);
      const n = g.world.chests.length;
      assert.equal(n, DIFFICULTIES[id].chests, `${map}/${id}: ${n} chests`);
      for (const c of g.world.chests) {
        assert.ok(Math.hypot(c.x, c.z) >= 8, `${map}: chest too close to spawn`);
        assert.ok(c.lid, 'lid to animate');
      }
      if (n === 2) assert.ok(Math.hypot(g.world.chests[0].x - g.world.chests[1].x, g.world.chests[0].z - g.world.chests[1].z) >= 20, `${map}: chests too close together`);
    }
  }
  // the map layout does not depend on the difficulty (chests go in last)
  const a = makeGame('graveyard', 'easy').world.boxes.filter((b) => b.top !== 0.85).length;
  const b = makeGame('graveyard', 'hard').world.boxes.filter((b) => b.top !== 0.85).length;
  assert.equal(a, b);
});

test('chest flow: needs 500, weapon models cycle above the chest, the final weapon waits for E, unclaimed = gone', () => {
  const g = makeGame('parking', 'hard');
  const events = [];
  const chests = new Chests(g.world, WEAPONS, {
    onOpen: () => events.push('open'),
    onTick: () => events.push('tick'),
    onOffer: (id) => events.push('offer:' + id),
    onGrant: (id) => events.push('grant:' + id),
    onExpire: () => events.push('expire')
  });
  const eco = new Economy();
  const c = g.world.chests[0];
  assert.equal(chests.nearest({ x: c.x + 1, z: c.z }), c, 'standing next to it finds the chest');
  assert.equal(chests.nearest({ x: c.x + 10, z: c.z }), null);
  assert.equal(c.display.visible, false, 'nothing floats above a closed chest');
  eco.money = 499;
  assert.deepEqual(chests.tryOpen(c, eco), { ok: false, reason: 'money' });
  assert.equal(eco.money, 499, 'no charge when you cannot afford it');
  eco.money = 1200;
  const res = chests.tryOpen(c, eco);
  assert.ok(res.ok && Object.keys(WEAPONS).includes(res.weaponId) && !WEAPONS[res.weaponId].startOnly);
  assert.equal(eco.money, 700);
  assert.deepEqual(chests.tryOpen(c, eco), { ok: false, reason: 'busy' }, 'cannot open twice');
  assert.deepEqual(chests.take(c), { ok: false }, 'nothing to take while it is still rolling');
  const seen = new Set();
  for (let i = 0; i < 60 * 1.5; i++) {
    chests.update(1 / 60);
    if (c.shown) seen.add(c.shown);
  }
  assert.equal(c.display.visible, true, 'a weapon model floats above the chest');
  assert.ok(seen.size >= 3, `different weapons cycle (${seen.size})`);
  assert.ok(events.filter((e) => e === 'tick').length >= 8);
  assert.ok(c.lid.rotation.x < -1.2, 'lid is open');
  assert.ok(!events.some((e) => e.startsWith('offer') || e.startsWith('grant')), 'still rolling');
  const spin0 = c.display.rotation.y;
  for (let i = 0; i < 60 * 1.1; i++) chests.update(1 / 60);
  assert.equal(c.state, 'offer');
  assert.deepEqual(events.filter((e) => e.startsWith('offer')), ['offer:' + res.weaponId]);
  assert.equal(c.shown, res.weaponId, 'the weapon you can take is the one on show');
  assert.ok(c.display.rotation.y > spin0, 'it spins');
  assert.equal(c.ring.material.color.getHex(), TIER_COLORS[WEAPONS[res.weaponId].tier], 'glow shows the rarity');
  assert.ok(c.models[res.weaponId].children.length >= 6, 'it is the real model of the weapon');
  // it is NOT taken automatically
  for (let i = 0; i < 60 * 5; i++) chests.update(1 / 60);
  assert.equal(c.state, 'offer');
  assert.ok(!events.some((e) => e.startsWith('grant')), 'nothing is given until the player takes it');
  assert.deepEqual(chests.tryOpen(c, eco), { ok: false, reason: 'busy' }, 'chest is busy while a weapon is on offer');
  const t = chests.take(c);
  assert.deepEqual(t, { ok: true, weaponId: res.weaponId });
  assert.deepEqual(events.filter((e) => e.startsWith('grant')), ['grant:' + res.weaponId]);
  assert.equal(c.state, 'idle');
  assert.equal(c.display.visible, false, 'the weapon is gone from the chest');
  assert.deepEqual(chests.take(c), { ok: false }, 'cannot take it twice');
  for (let i = 0; i < 60; i++) chests.update(1 / 60);
  assert.ok(c.lid.rotation.x > -0.01, 'lid closed again');

  // a weapon that is not taken in time disappears; the money is not given back
  eco.money = 1000;
  assert.equal(chests.tryOpen(c, eco).ok, true);
  assert.equal(eco.money, 500);
  for (let i = 0; i < 60 * (CHEST.openTime + CHEST.offerTime - 0.5); i++) chests.update(1 / 60);
  assert.equal(c.state, 'offer', 'still on offer shortly before the time runs out');
  assert.ok(!events.includes('expire'));
  for (let i = 0; i < 60 * 1.5; i++) chests.update(1 / 60);
  assert.ok(events.includes('expire'));
  assert.equal(c.state, 'idle');
  assert.equal(c.display.visible, false);
  assert.equal(eco.money, 500, 'no refund');
  assert.equal(events.filter((e) => e.startsWith('grant')).length, 1);
  assert.equal(chests.tryOpen(c, eco).ok, true, 'can be bought again');
  chests.reset();
  assert.equal(c.state, 'idle');
  assert.equal(c.display.visible, false);
});

test('chests have a tall light beam you can find from far away; bullets and players pass through it', () => {
  for (const map of MAP_IDS) {
    const g = makeGame(map, 'hard');
    assert.equal(g.world.chests.length, 2);
    for (const c of g.world.chests) {
      assert.ok(c.beam && c.beam.geometry.parameters.height >= 60, 'beam at least 60 m tall');
      assert.equal(c.beam.material.fog, false, 'the beam is not hidden by fog');
      assert.equal(c.beam.material.transparent, true);
      assert.ok(Math.abs(c.beam.position.x - c.x) < 1e-9 && Math.abs(c.beam.position.z - c.z) < 1e-9, 'beam stands on the chest');
      assert.ok(!g.world.solids.includes(c.beam), 'bullets do not hit the beam');
      assert.ok(g.world.root.children.includes(c.beam));
    }
    g.world.update(0.5);
    const o = g.world.beamMat.opacity;
    g.world.update(0.7);
    assert.notEqual(g.world.beamMat.opacity, o, 'the beam pulses');
  }
});

test('weapon models: floating chest models have no arms; the first-person model keeps them', () => {
  for (const cfg of Object.values(WEAPONS)) {
    const withArms = buildGunModel(cfg, { arms: true }).group.children.length;
    const noArms = buildGunModel(cfg, { arms: false }).group.children.length;
    assert.equal(withArms - noArms, 2, `${cfg.id}: two arm pieces`);
    assert.ok(noArms >= 4);
  }
});

test('hard-mode zombies jump over a barrier; normal-mode zombies cannot', () => {
  const crossed = (diffId) => {
    const g = makeGame('parking', diffId);
    calm(g);
    g.world.boxes.length = 0;
    g.world.boxes.push({ minX: -40, maxX: 40, minZ: -8, maxZ: -7.3, top: 1.0 }); // a long low wall
    g.player.reset();
    g.player.pos.z = 0;
    const z = g.zombies.spawn('walker', 0, -14, DIFFICULTIES[diffId].jumpers ? { speed: 1.3, hp: 1 } : { speed: 1, hp: 1 });
    let t = 0;
    for (; t < 60 * 25; t++) {
      step(g, 1 / 60);
      g.player.health = 100; // we only care about movement
      if (z.z > -6.5) break;
    }
    return { ok: z.z > -6.5, t: t / 60, zombie: z };
  };
  const hard = crossed('hard');
  const normal = crossed('normal');
  assert.ok(hard.ok, 'hard zombie should jump the wall');
  assert.equal(normal.ok, false, 'normal zombie cannot cross a long wall');
});

test('hard-mode zombies leap at the player from a distance and stay in the air briefly', () => {
  const g = makeGame('parking', 'hard');
  calm(g);
  g.world.boxes.length = 0;
  const z = g.zombies.spawn('walker', 0, -7, { speed: 1.3, hp: 1 });
  z.leapCd = 0;
  let airborne = 0;
  let maxY = 0;
  for (let i = 0; i < 60 * 3; i++) {
    step(g, 1 / 60);
    g.player.health = 100;
    if (!z.grounded) airborne++;
    maxY = Math.max(maxY, z.y);
  }
  assert.ok(airborne > 10 && airborne < 90, `air time ${airborne} frames`);
  assert.ok(maxY > 0.3 && maxY < 2, `leap height ${maxY.toFixed(2)}`);
  assert.equal(z.y, 0, 'lands again');
  assert.ok(z.group.position.y === 0);
  // normal mode: never leaves the ground
  const n = makeGame('parking', 'normal');
  calm(n);
  n.world.boxes.length = 0;
  const z2 = n.zombies.spawn('walker', 0, -7, { speed: 1, hp: 1 });
  z2.leapCd = 0;
  let maxN = 0;
  for (let i = 0; i < 60 * 3; i++) { step(n, 1 / 60); n.player.health = 100; maxN = Math.max(maxN, z2.y); }
  assert.equal(maxN, 0);
});


test('boss waves: the director really spawns 5 / 10 / 15 brutes in wave 5 (then one more every 5 waves)', () => {
  for (const [id, expected] of [['easy', [5, 6, 7]], ['normal', [10, 11, 12]], ['hard', [15, 16, 17]]]) {
    const g = makeGame('parking', id);
    const spawned = {};
    const orig = g.zombies.spawn.bind(g.zombies);
    g.zombies.spawn = (type, x, z, diff) => { spawned[type] = (spawned[type] || 0) + 1; return orig(type, x, z, diff); };
    const results = [];
    for (const wave of [5, 10, 15]) {
      for (const k of Object.keys(spawned)) delete spawned[k];
      g.director.wave = wave - 1;
      g.director.phase = 'countdown';
      g.director.countdown = 0;
      g.director.queue = [];
      g.director.update(1 / 60); // starts the wave
      assert.equal(g.director.wave, wave);
      let guard = 0;
      while (g.director.queue.length && guard++ < 60 * 120) {
        g.director.update(1 / 60);
        g.zombies.pool.forEach((z) => z.deactivate()); // kill everything at once, so only the spawn counts matter
      }
      results.push(spawned.brute || 0);
    }
    assert.deepEqual(results, expected, `${id}: brutes in waves 5, 10, 15`);
  }
});

test('maps: all three build, spawn is clear, props never overlap, swapping maps leaks nothing', () => {
  assert.deepEqual(MAP_IDS, ['parking', 'graveyard', 'hospital']);
  const scene = new THREE.Scene();
  const world = new World(scene, { textures: false });
  const boxes = world.boxes;
  const solids = world.solids;
  const counts = {};
  for (const id of ['parking', 'graveyard', 'hospital', 'parking', 'hospital']) {
    world.load(id);
    assert.equal(world.boxes, boxes, 'array identity is kept across loads');
    assert.equal(world.solids, solids);
    assert.ok(boxes.length > 20, `${id}: only ${boxes.length} props`);
    for (const b of boxes) {
      assert.ok(!(b.minX < 1 && b.maxX > -1 && b.minZ < 1 && b.maxZ > -1), `${id}: prop on the spawn point`);
      assert.ok(b.top > 0, 'every prop has a height');
      assert.ok(b.minX >= -world.half && b.maxX <= world.half && b.minZ >= -world.half && b.maxZ <= world.half, `${id}: prop outside the arena`);
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], c = boxes[j];
        const overlap = a.minX < c.maxX && a.maxX > c.minX && a.minZ < c.maxZ && a.maxZ > c.minZ;
        assert.ok(!overlap, `${id}: props ${i} and ${j} overlap`);
      }
    }
    counts[id] = counts[id] ?? scene.children.length;
    assert.equal(scene.children.length, counts[id], `${id}: scene grew after reloading (leak)`);
    assert.ok(world.lights.length >= 3);
  }
  assert.ok(counts.hospital > 0);
});

test('jump: goes up about 1.3 m, comes back down, no double jump, event fires', () => {
  const g = makeGame();
  calm(g);
  let peak = 0;
  step(g, 1 / 60, { ...NO_INPUT, jump: true });
  assert.equal(g.log.jumps, 1);
  assert.equal(g.player.grounded, false);
  for (let i = 0; i < 90; i++) {
    step(g, 1 / 60, { ...NO_INPUT, jump: true }); // holding space in the air must not double jump
    peak = Math.max(peak, g.player.y);
    if (g.player.grounded) break;
  }
  assert.ok(peak > 1.1 && peak < 1.5, `peak ${peak.toFixed(2)}`);
  assert.equal(g.player.y, 0);
  assert.ok(g.player.grounded);
  assert.equal(g.log.lands, 1);
  assert.ok(g.camera.position.y > 1.5, 'camera is back at eye height');
});

test('jump: clears a 1 m barrier, but walking into it is blocked; can stand on a crate', () => {
  const g = makeGame();
  calm(g);
  g.world.boxes.length = 0;
  g.world.boxes.push({ minX: -3, maxX: 3, minZ: -5, maxZ: -4.3, top: 1.0 });
  g.player.reset();
  run(g, 3, { ...NO_INPUT, moveY: 1 });
  assert.ok(g.player.pos.z > -4.3 + 0 && g.player.pos.z >= -3.9, `walked through: z=${g.player.pos.z.toFixed(2)}`);

  g.player.reset();
  let crossed = false;
  for (let i = 0; i < 60 * 4; i++) {
    const nearWall = g.player.pos.z < -3.0;
    step(g, 1 / 60, { ...NO_INPUT, moveY: 1, jump: nearWall && g.player.grounded });
    if (g.player.pos.z < -5.2) { crossed = true; break; }
  }
  assert.ok(crossed, 'jumping over the barrier should work');

  // crate 1.2 m high: jump on top and stand there
  g.world.boxes.length = 0;
  g.world.boxes.push({ minX: -1, maxX: 1, minZ: -4, maxZ: -2, top: 1.2 });
  g.player.reset();
  let stood = false;
  for (let i = 0; i < 60 * 4; i++) {
    const near = g.player.pos.z < -1.0 && g.player.pos.z > -1.9;
    step(g, 1 / 60, { ...NO_INPUT, moveY: 1, jump: near && g.player.grounded });
    if (g.player.y > 1.15 && g.player.grounded) { stood = true; break; }
  }
  assert.ok(stood, 'should land on top of the crate');
  assert.ok(Math.abs(g.player.y - 1.2) < 1e-6);
  run(g, 1, { ...NO_INPUT, moveY: 1 }); // walk off the far edge
  run(g, 1);
  assert.equal(g.player.y, 0, 'falls back to the ground after walking off');
});

test('mouse look: sensitivity scales turning, invertY flips pitch, aiming slows turning', () => {
  const g = makeGame();
  settings.sensitivity = 1; settings.invertY = false; settings.adsSensitivity = 1;
  g.player.update(0.016, NO_INPUT, { dx: 100, dy: 0 });
  const yaw1 = g.player.yaw;
  assert.ok(yaw1 < 0);
  g.player.reset();
  settings.sensitivity = 2;
  g.player.update(0.016, NO_INPUT, { dx: 100, dy: 0 });
  assert.ok(Math.abs(g.player.yaw / yaw1 - 2) < 1e-9);
  settings.sensitivity = 1;
  g.player.reset();
  g.player.adsT = 1; // fully aimed
  g.player.update(0.0001, { ...NO_INPUT, aim: true }, { dx: 100, dy: 0 });
  const adsYaw = g.player.yaw;
  assert.ok(Math.abs(adsYaw / yaw1 - WEAPONS.rifle.adsZoom) < 0.01, `aimed turn ratio ${(adsYaw / yaw1).toFixed(3)}`);
  settings.adsSensitivity = 2;
  g.player.reset();
  g.player.adsT = 1;
  g.player.update(0.0001, { ...NO_INPUT, aim: true }, { dx: 100, dy: 0 });
  assert.ok(Math.abs(g.player.yaw / adsYaw - 2) < 0.01, 'aim sensitivity setting doubles the turn');
  settings.adsSensitivity = 1;
  g.player.reset();
  g.player.update(0.016, NO_INPUT, { dx: 0, dy: 100 });
  assert.ok(g.player.pitch < 0);
  g.player.reset();
  settings.invertY = true;
  g.player.update(0.016, NO_INPUT, { dx: 0, dy: 100 });
  assert.ok(g.player.pitch > 0);
  settings.invertY = false;
});

test('aiming: smooth zoom, tighter spread, slower walking, no sprint', () => {
  const g = makeGame();
  calm(g);
  const w = g.weapon;
  const hip = w.spread;
  const walkHip = (() => { run(g, 0.6, { ...NO_INPUT, moveY: 1 }); return Math.hypot(g.player.vel.x, g.player.vel.z); })();
  g.player.reset();
  run(g, 0.5, { ...NO_INPUT, aim: true });
  assert.ok(g.player.adsT > 0.99, 'aim fully blended in');
  assert.ok(Math.abs(g.player.zoomMul - WEAPONS.rifle.adsZoom) < 0.01);
  assert.ok(w.spread < hip * 0.5, `ads spread ${w.spread} vs hip ${hip}`);
  g.player.reset();
  run(g, 0.8, { ...NO_INPUT, moveY: 1, sprint: true, aim: true });
  const speed = Math.hypot(g.player.vel.x, g.player.vel.z);
  assert.ok(speed < PLAYER_CFG.walk * 0.7, `aimed speed ${speed.toFixed(2)} (no sprint)`);
  assert.ok(walkHip > speed);
  g.player.reset();
  run(g, 0.5, { ...NO_INPUT, aim: true });
  run(g, 0.5, NO_INPUT);
  assert.ok(g.player.adsT < 0.01, 'aim fades out when released');
  g.player.adsT = 0;
  const grounded = w.spread;
  g.player.grounded = false;
  assert.ok(w.spread > grounded * 2, 'spread is bigger in the air');
});

test('rifle: headshot does more damage than a body shot; first body shots do not kill', () => {
  const g = makeGame();
  calm(g);
  g.world.solids.length = 0;
  g.player.reset();
  const z = g.zombies.spawn('walker', 0, -10, { speed: 1, hp: 1 });
  z.speed = 0;
  g.scene.updateMatrixWorld(true);
  g.player.pitch = 0;
  g.player.applyCamera(0);
  const before = z.hp;
  g.weapon.shoot();
  assert.equal(g.log.heads, 1);
  assert.equal(before - z.hp, WEAPONS.rifle.damage * WEAPONS.rifle.headMult);
  z.deactivate();
  const z2 = g.zombies.spawn('walker', 0, -10, { speed: 1, hp: 1 });
  z2.speed = 0;
  g.player.pitch = -Math.atan((1.7 - 1.0) / 10);
  g.player.applyCamera(0);
  g.weapon.cooldown = 0;
  const h0 = z2.hp;
  g.weapon.shoot();
  assert.equal(g.log.heads, 1);
  assert.equal(h0 - z2.hp, WEAPONS.rifle.damage);
});

test('shotgun: 8 pellets, one click one shot, damage fades with distance, slow reload', () => {
  const g = makeGame();
  calm(g);
  const sg = g.weapons[1];
  g.weapon = sg;
  g.player.setWeaponView('shotgun');
  g.world.solids.length = 0;
  const z = g.zombies.spawn('brute', 0, -3, { speed: 1, hp: 1 });
  z.speed = 0;
  g.scene.updateMatrixWorld(true);
  g.player.pitch = -Math.atan((1.7 - 1.1 * z.scale) / 3);
  g.player.applyCamera(0);
  const hp0 = z.hp;
  sg.update(0.016, true, true, false); // a click
  assert.equal(g.log.hits, 8, 'all 8 pellets hit a big target at 3 m');
  assert.ok(hp0 - z.hp > 8 * 14 * 0.9, `damage ${hp0 - z.hp}`);
  assert.equal(sg.mag, WEAPONS.shotgun.mag - 1);
  // holding the button does nothing more (semi-auto)
  for (let i = 0; i < 100; i++) sg.update(0.05, true, false, false);
  assert.equal(sg.mag, WEAPONS.shotgun.mag - 1, 'no automatic fire');
  // a click while cooling down is remembered and fires when ready
  sg.update(0.016, false, true, false);
  assert.equal(sg.mag, WEAPONS.shotgun.mag - 2);
  assert.equal(sg.falloff(5), 1);
  assert.ok(Math.abs(sg.falloff(20) - 0.65) < 1e-9);
  assert.ok(Math.abs(sg.falloff(60) - 0.3) < 1e-9);
  sg.mag = 0;
  sg.update(0.016, false, false, true);
  assert.ok(sg.reloading);
  sg.update(WEAPONS.shotgun.reloadTime + 0.1, false, false, false);
  assert.equal(sg.mag, 6);
});

test('weapon swap: equip time blocks fire and reload is cancelled; reserves are separate', () => {
  const g = makeGame();
  const [r, s] = g.weapons;
  r.mag = 10;
  r.update(0.016, false, false, true);
  assert.ok(r.reloading);
  r.equip();
  assert.equal(r.reloading, false, 'reload cancelled by the swap');
  const m = r.mag;
  r.update(0.1, true, true, false);
  assert.equal(r.mag, m, 'cannot fire while equipping');
  r.update(WEAPONS.rifle.equipTime, false, false, false);
  assert.ok(r.equipProgress >= 1);
  assert.notEqual(r.reserve, s.reserve);
  r.addReserve(9999);
  s.addReserve(9999);
  assert.equal(r.reserve, WEAPONS.rifle.reserveMax);
  assert.equal(s.reserve, WEAPONS.shotgun.reserveMax);
});

test('props block bullets', () => {
  const g = makeGame();
  calm(g);
  g.world.solids.length = 0;
  const wall = new THREE.Mesh(new THREE.BoxGeometry(6, 4, 0.5), new THREE.MeshBasicMaterial());
  wall.position.set(0, 2, -5);
  g.scene.add(wall);
  g.world.solids.push(wall);
  const z = g.zombies.spawn('walker', 0, -10, { speed: 1, hp: 1 });
  z.speed = 0;
  g.player.pitch = 0;
  g.player.applyCamera(0);
  g.weapon.shoot();
  assert.equal(g.log.hits, 0);
});

test('rifle: magazine, reload, reserve and dry fire', () => {
  const g = makeGame();
  const w = g.weapon;
  for (let i = 0; i < 10; i++) w.update(0.2, true, false, false);
  assert.equal(w.mag, 20);
  w.mag = 5;
  const reserveBefore = w.reserve;
  w.update(0.016, false, false, true);
  assert.ok(w.reloading);
  w.update(WEAPONS.rifle.reloadTime + 0.1, false, false, false);
  assert.equal(w.mag, 30);
  assert.equal(w.reserve, reserveBefore - 25);
  w.mag = 0; w.reserve = 0;
  w.update(0.2, true, false, false);
  assert.equal(g.log.dry, 1);
});

test('grenade: bounces off props, explodes after the fuse, damage falls with distance, hurts the thrower', () => {
  const g = makeGame();
  calm(g);
  g.world.boxes.length = 0;
  g.world.boxes.push({ minX: -1, maxX: 1, minZ: -9, maxZ: -7, top: 2.5 });
  const z1 = g.zombies.spawn('walker', 20, 0, { speed: 1, hp: 1 }); z1.speed = 0;
  const z2 = g.zombies.spawn('walker', 23, 0, { speed: 1, hp: 1 }); z2.speed = 0;
  const z3 = g.zombies.spawn('walker', 30, 0, { speed: 1, hp: 1 }); z3.speed = 0;
  g.throwables.throwItem('grenade', { x: 21.2, y: 1.5, z: 0 }, { x: 0, y: 2, z: 0 });
  const hp = [z1.hp, z2.hp, z3.hp];
  run(g, THROWABLES.grenade.fuse - 0.3);
  assert.equal(g.log.boom, 0, 'not yet');
  run(g, 0.5);
  assert.equal(g.log.boom, 1, 'exploded once');
  assert.equal(g.throwables.activeCount(), 0);
  const d1 = hp[0] - z1.hp;
  const d2 = hp[1] - z2.hp;
  assert.ok(d1 > 150 && z1.state !== 'chasing', `near zombie: ${d1}`);
  assert.ok(d2 > 0 && d2 < d1 || z2.state === 'dying', 'farther zombie takes less or dies');
  assert.equal(z3.hp, hp[2], 'zombie outside the radius is untouched');
  assert.equal(g.player.health, PLAYER_CFG.maxHealth, 'thrower was far away');

  // bounce: thrown straight at a tall box it must not pass through
  g.throwables.throwItem('grenade', { x: 0, y: 1.0, z: -4 }, { x: 0, y: 2, z: -14 });
  let maxZ = 0;
  for (let i = 0; i < 40; i++) {
    g.throwables.update(1 / 60);
    const it = g.throwables.items.find((q) => q.active && q.type === 'grenade');
    if (it) maxZ = Math.min(maxZ, it.z);
  }
  assert.ok(maxZ > -7.0, `grenade went through the box (z=${maxZ.toFixed(2)})`);

  // thrower close to the blast takes damage
  g.throwables.clear();
  g.player.reset();
  g.throwables.throwItem('grenade', { x: 2, y: 0.3, z: 0 }, { x: 0, y: 0, z: 0 });
  run(g, THROWABLES.grenade.fuse + 0.2);
  assert.ok(g.player.health < PLAYER_CFG.maxHealth - 20, `health ${g.player.health}`);
  assert.ok(g.player.shake > 0.05 || g.player.health < 80);
});

test('molotov: shatters on impact, fire burns zombies inside, not outside, then dies out', () => {
  const g = makeGame();
  calm(g);
  g.world.boxes.length = 0;
  const inside = g.zombies.spawn('walker', 22, 0, { speed: 1, hp: 1 }); inside.speed = 0;
  const edge = g.zombies.spawn('brute', 23.5, 0, { speed: 1, hp: 1 }); edge.speed = 0;
  const outside = g.zombies.spawn('walker', 30, 0, { speed: 1, hp: 1 }); outside.speed = 0;
  g.throwables.throwItem('molotov', { x: 21.5, y: 1.2, z: 0 }, { x: 0, y: 0, z: 0 });
  run(g, 0.5);
  assert.equal(g.log.shatter, 1, 'bottle broke on the ground');
  assert.equal(g.hazards.activeFires(), 1);
  run(g, 1.0);
  assert.ok(inside.burnT > 0 || inside.state !== 'chasing', 'zombie in the flames is burning');
  assert.ok(inside.hp < 100 || inside.state !== 'chasing');
  assert.equal(outside.hp, 100, 'zombie far from the fire is fine');
  run(g, 5);
  assert.notEqual(inside.state, 'chasing', 'a walker standing in fire dies');
  assert.ok(edge.hp < edge.maxHp, 'brute at the edge got burned too');
  run(g, 4);
  assert.equal(g.hazards.activeFires(), 0, 'fire goes out');
  assert.equal(outside.hp, 100);
  // molotov breaks when it hits a zombie in the air
  g.log.shatter = 0;
  const target = g.zombies.spawn('walker', 10, 10, { speed: 1, hp: 1 }); target.speed = 0;
  g.throwables.throwItem('molotov', { x: 8, y: 1.0, z: 10 }, { x: 8, y: 0, z: 0 });
  run(g, 0.5);
  assert.equal(g.log.shatter, 1, 'broke on the zombie');
});

test('burning player: standing in fire hurts, jumping out of reach of bites works', () => {
  const g = makeGame();
  calm(g);
  g.hazards.startFire({ x: 0, y: 0, z: 0 });
  run(g, 2);
  assert.ok(g.player.health < PLAYER_CFG.maxHealth, 'fire damages the player');
  const z = g.zombies.spawn('walker', 0.9, 0, { speed: 1, hp: 1 });
  z.speed = 0;
  g.hazards.clear();
  g.player.reset();
  g.player.grounded = false; g.player.y = 1.0;
  z.attackTimer = 0;
  g.zombies.update(0.016, g.player, () => assert.fail('a bite landed on a jumping player'), null);
  g.player.y = 0; g.player.grounded = true;
  let bit = false;
  g.zombies.update(0.016, g.player, () => { bit = true; }, null);
  assert.ok(bit, 'zombie bites a grounded player');
});

test('pickups: ammo (both guns), health, grenades and molotovs are collected and expire', () => {
  const g = makeGame();
  calm(g);
  for (const t of ['ammo', 'health', 'grenade', 'molotov']) g.pickups.spawn(t, 0.2, 0.2);
  g.player.health = 50;
  g.weapons.forEach((w) => (w.reserve = 0));
  const g0 = g.player.grenades, m0 = g.player.molotovs;
  step(g, 0.016);
  assert.equal(g.weapons[0].reserve, WEAPONS.rifle.pickupAmmo);
  assert.equal(g.weapons[1].reserve, WEAPONS.shotgun.pickupAmmo);
  assert.equal(g.player.health, 75);
  assert.equal(g.player.grenades, g0 + 1);
  assert.equal(g.player.molotovs, m0 + 1);
  for (let i = 0; i < 10; i++) g.player.addThrowable('grenade', 5);
  assert.equal(g.player.grenades, PLAYER_CFG.maxGrenades);
  assert.equal(g.player.takeThrowable('molotov'), true);
  g.player.molotovs = 0;
  assert.equal(g.player.takeThrowable('molotov'), false);
  g.pickups.spawn('ammo', 20, 20);
  g.pickups.update(DROPS.lifetime + 1, g.player, () => {});
  assert.equal(g.pickups.activeCount(), 0);
});

test('zombies chase, reach the player and bite; death animation then pooling', () => {
  const g = makeGame();
  g.world.boxes.length = 0;
  const z = g.zombies.spawn('walker', 0, -12, { speed: 1, hp: 1 });
  calm(g);
  let t = 0;
  for (; t < 20 * 60 && g.player.health === PLAYER_CFG.maxHealth; t++) step(g, 1 / 60);
  assert.ok(g.player.health < PLAYER_CFG.maxHealth && t / 60 > 3 && t / 60 < 12, `bite after ${(t / 60).toFixed(1)}s`);
  assert.equal(z.takeDamage(1e6), true);
  assert.equal(z.takeDamage(1e6), false);
  run(g, 3);
  assert.equal(z.state, 'inactive');
  assert.equal(g.zombies.spawn('runner', 1, 1, { speed: 1, hp: 1 }), z, 'pool reuses the dead zombie');
});


test('arsenal: 19 weapons in the right classes, sane numbers, names in 3 languages, stronger with rarity', () => {
  const list = Object.values(WEAPONS);
  assert.equal(list.length, 19);
  const count = {};
  for (const w of list) count[w.class] = (count[w.class] || 0) + 1;
  assert.deepEqual(count, { pistol: 2, rifle: 5, sniper: 3, shotgun: 3, lmg: 3, smg: 3 });
  assert.equal(new Set(list.map((w) => w.id)).size, 19);
  for (const w of list) {
    assert.equal(WEAPONS[w.id], w);
    assert.ok(['common', 'uncommon', 'rare', 'epic', 'legendary'].includes(w.tier), w.id);
    for (const k of ['damage', 'interval', 'mag', 'reserveStart', 'reserveMax', 'reloadTime', 'range', 'pickupAmmo', 'waveAmmo', 'adsZoom']) {
      assert.ok(Number.isFinite(w[k]) && w[k] > 0, `${w.id}.${k}`);
    }
    assert.ok(w.reserveMax >= w.reserveStart && w.adsZoom <= 1 && w.pellets >= 1, w.id);
    for (const [lang, d] of [['en', en], ['tr', tr], ['ru', ru]]) assert.ok(d['weapon.' + w.id], `${lang}: name of ${w.id}`);
  }
  for (const tier of ['common', 'uncommon', 'rare', 'epic', 'legendary']) for (const d of [en, tr, ru]) assert.ok(d['tier.' + tier]);
  assert.equal(list.filter((w) => w.startOnly).length, 1);
  assert.equal(WEAPONS.pistol.startOnly, true);
  assert.equal(list.filter((w) => w.class === 'sniper').every((w) => w.scope), true, 'all snipers have a scope');
  assert.equal(list.filter((w) => w.class !== 'sniper' && w.scope).length, 0);
  // average damage per second goes up with rarity
  const dps = (w) => ((w.damage * w.pellets * (w.burst || 1)) / (w.burst ? w.interval + w.burstInterval * (w.burst - 1) : w.interval));
  const avg = (tier) => { const t = list.filter((w) => w.tier === tier && !w.startOnly); return t.reduce((a, w) => a + dps(w), 0) / t.length; };
  assert.ok(avg('uncommon') < avg('epic'), `uncommon ${avg('uncommon').toFixed(0)} vs epic ${avg('epic').toFixed(0)}`);
  assert.ok(avg('rare') < avg('legendary') + 400);
  assert.ok(WEAPONS.rotary.mag >= 200 && WEAPONS.antimat.pierce === 4 && WEAPONS.burst.burst === 3);
});

test('every weapon: fire mode, magazine, reload and burst behave as configured', () => {
  for (const cfg of Object.values(WEAPONS)) {
    const g = makeGame();
    calm(g);
    g.world.solids.length = 0;
    const shots = { n: 0 };
    const w = new Weapon(cfg, { camera: g.camera, scene: g.scene, world: g.world, zombies: g.zombies, player: g.player }, { onShot: (e, i) => { if (i === 0) shots.n++; } });
    g.player.setWeaponView(cfg.id);
    w.equip();
    w.update(1, false, false, false); // finish equipping
    // hold the trigger for 1.2 s (the trigger counts as pressed once at the start)
    for (let i = 0; i < 72; i++) w.update(1 / 60, true, i === 0, false);
    const per = cfg.burst || 1;
    if (cfg.auto) {
      const expected = Math.min(cfg.mag, Math.floor(1.2 / cfg.interval) + 1);
      assert.ok(Math.abs(shots.n - expected) <= Math.max(2, expected * 0.12), `${cfg.id} auto: ${shots.n} shots, expected ~${expected}`);
    } else {
      assert.equal(shots.n, per, `${cfg.id}: one click = ${per} shot(s), holding does nothing more (got ${shots.n})`);
    }
    // reload fills the magazine from the reserve
    w.mag = Math.max(0, cfg.mag - 3);
    w.reserve = cfg.reserveMax;
    const reserve0 = w.reserve;
    const missing = cfg.mag - w.mag;
    w.update(1 / 60, false, false, true);
    assert.ok(w.reloading, `${cfg.id} reload starts`);
    w.update(cfg.reloadTime + 0.1, false, false, false);
    assert.equal(w.mag, cfg.mag);
    assert.equal(w.reserve, reserve0 - Math.min(missing, reserve0), `${cfg.id} reserve`);
  }
  // burst: three quick shots, spaced by burstInterval, then a pause
  const g = makeGame();
  calm(g);
  g.world.solids.length = 0;
  const times = [];
  const w = new Weapon(WEAPONS.burst, { camera: g.camera, scene: g.scene, world: g.world, zombies: g.zombies, player: g.player }, { onShot: (e, i) => { if (i === 0) times.push(t); } });
  let t = 0;
  w.update(1, false, false, false);
  for (let i = 0; i < 90; i++) { t += 1 / 60; w.update(1 / 60, false, i === 0, false); }
  assert.equal(times.length, 3);
  assert.ok(times[2] - times[0] < 0.25, 'burst is fast');
  assert.equal(w.mag, WEAPONS.burst.mag - 3);
  // a reload request in the middle of a burst waits for it to finish; swapping cancels it
  w.cancelReload();
  assert.equal(w.burstLeft, 0);
});

test('every weapon kills a zombie standing 12 m away within a few seconds', () => {
  for (const cfg of Object.values(WEAPONS)) {
    const g = makeGame();
    calm(g);
    g.world.solids.length = 0;
    let kills = 0;
    const w = new Weapon(cfg, { camera: g.camera, scene: g.scene, world: g.world, zombies: g.zombies, player: g.player }, {
      onHit: (h) => { if (h.killed) kills++; }
    });
    g.player.setWeaponView(cfg.id);
    w.equip();
    w.update(1, false, false, false);
    const z = g.zombies.spawn('walker', 0, -12, { speed: 1, hp: 1 });
    z.speed = 0;
    g.scene.updateMatrixWorld(true);
    g.player.pitch = -Math.atan((1.7 - 1.1) / 12);
    g.player.adsT = 1; // aimed, so spread is small
    g.player.applyCamera(0);
    let t = 0;
    let shotsBefore = w.mag;
    for (; t < 60 * 10 && z.state === 'chasing'; t++) {
      w.update(1 / 60, true, t % 12 === 0, w.mag === 0);
      g.scene.updateMatrixWorld(true);
    }
    assert.ok(kills === 1 && z.state !== 'chasing', `${cfg.id} failed to kill a walker at 12 m in 10 s`);
    assert.ok(t / 60 < 8, `${cfg.id} took ${(t / 60).toFixed(1)}s`);
  }
});

test('antimaterial rifle pierces up to 4 zombies in a line; a normal rifle only hits the first', () => {
  const run = (id) => {
    const g = makeGame();
    calm(g);
    g.world.solids.length = 0;
    const hit = [];
    const w = new Weapon(WEAPONS[id], { camera: g.camera, scene: g.scene, world: g.world, zombies: g.zombies, player: g.player }, { onHit: (h) => hit.push([h.zombie, h.damage]) });
    g.player.setWeaponView(id);
    const zs = [-8, -10, -12, -14, -16].map((d) => { const z = g.zombies.spawn('brute', 0, d, { speed: 1, hp: 1 }); z.speed = 0; return z; });
    g.scene.updateMatrixWorld(true);
    g.player.pitch = -Math.atan((1.7 - 1.0) / 8);
    g.player.adsT = 1;
    g.player.applyCamera(0);
    w.equipT = 0;
    w.shoot();
    return { hit, zs };
  };
  const a = run('antimat');
  assert.ok(a.hit.length >= 3 && a.hit.length <= 4, `pierced ${a.hit.length}`);
  assert.ok(a.hit[0][1] > a.hit[1][1], 'each zombie behind takes less damage');
  const r = run('rifle');
  assert.equal(r.hit.length, 1);
});

test('weapon models: every weapon has a model with a muzzle; heavy guns slow you down; scopes hide the model', () => {
  const g = makeGame();
  g.player.setHeld(true);
  for (const id of Object.keys(WEAPONS)) {
    g.player.setWeaponView(id);
    const gun = g.player.guns[id];
    assert.ok(gun && gun.muzzle && gun.group.children.length >= 6, `${id} model`);
    assert.ok(gun.group.visible);
    assert.equal(Object.entries(g.player.guns).filter(([k, v]) => v.group.visible).length, 1, 'only the weapon in hand is shown');
  }
  assert.equal(Object.keys(g.player.guns).length, 19);
  const speedWith = (id) => {
    g.player.reset();
    g.player.setWeaponView(id);
    for (let i = 0; i < 90; i++) g.player.update(1 / 60, { ...NO_INPUT, moveY: 1 }, NO_LOOK);
    return Math.hypot(g.player.vel.x, g.player.vel.z);
  };
  const base = speedWith('rifle');
  const rot = speedWith('rotary');
  assert.ok(Math.abs(rot / base - WEAPONS.rotary.moveMul) < 0.03, `rotary speed ratio ${(rot / base).toFixed(2)}`);
  assert.ok(speedWith('hmg') < base && speedWith('lmg') > speedWith('hmg'));
  // sniper scope: aiming hides the model
  g.player.reset();
  g.player.setWeaponView('sniper');
  g.player.adsT = 1;
  g.player.animateViewmodel(0.016, null);
  assert.equal(g.player.currentGun.group.visible, false);
  g.player.adsT = 0;
  g.player.animateViewmodel(0.016, null);
  assert.equal(g.player.currentGun.group.visible, true);
  g.player.setWeaponView('rifle');
  g.player.adsT = 1;
  g.player.animateViewmodel(0.016, null);
  assert.equal(g.player.currentGun.group.visible, true, 'rifles keep their model while aiming');
  assert.ok(WEAPONS.sniper.adsZoom < 0.4 && WEAPONS.antimat.adsZoom < WEAPONS.sniper.adsZoom, 'snipers zoom the most');
});

test('chest with the full arsenal: rarer = less often, the pistol never, every other weapon can come out', () => {
  const rand = mulberry32(2024);
  const count = {};
  const N = 60000;
  for (let i = 0; i < N; i++) {
    const id = rollChestWeapon(WEAPONS, rand);
    count[id] = (count[id] || 0) + 1;
  }
  assert.equal(count.pistol, undefined);
  for (const w of Object.values(WEAPONS)) if (!w.startOnly) assert.ok(count[w.id] > 0, `${w.id} never came out`);
  const byTier = { uncommon: 0, rare: 0, epic: 0, legendary: 0 };
  for (const [id, n] of Object.entries(count)) byTier[WEAPONS[id].tier] += n;
  assert.ok(byTier.uncommon > byTier.rare && byTier.rare > byTier.epic && byTier.epic > byTier.legendary, JSON.stringify(byTier));
  assert.ok(Math.abs(byTier.legendary / N - 0.05) < 0.015, `legendary ${(byTier.legendary / N * 100).toFixed(1)}%`);
  assert.ok(Math.abs(byTier.uncommon / N - 0.5) < 0.03, `uncommon ${(byTier.uncommon / N * 100).toFixed(1)}%`);
  // a single legendary weapon is rarer than a single uncommon one
  assert.ok(count.antimat < count.rifle && count.rotary < count.smg);
});


test('recoil: each shot lifts the view, then it settles back down; holding fire does not run away', () => {
  const g = makeGame();
  calm(g);
  g.player.pitch = 0;
  g.player.kick(0.05);
  assert.ok(Math.abs(g.player.pitch - 0.05) < 1e-9, 'a shot lifts the view');
  for (let i = 0; i < 90; i++) g.player.update(1 / 60, NO_INPUT, NO_LOOK);
  assert.ok(Math.abs(g.player.pitch) < 0.002, `view settled (pitch ${g.player.pitch.toFixed(4)})`);
  // the mouse movement while recovering is kept: look 0.2 rad up while the recoil recovers
  g.player.pitch = 0;
  g.player.kick(0.05);
  g.player.pitch += 0.2;
  for (let i = 0; i < 90; i++) g.player.update(1 / 60, NO_INPUT, NO_LOOK);
  assert.ok(Math.abs(g.player.pitch - 0.2) < 0.003, `player's own aim is kept (pitch ${g.player.pitch.toFixed(3)})`);
  // a long burst of the rotary cannon does not point the gun at the sky
  const w = new Weapon(WEAPONS.rotary, { camera: g.camera, scene: g.scene, world: g.world, zombies: g.zombies, player: g.player }, { onShot: (e, i) => { if (i === 0) g.player.kick(WEAPONS.rotary.recoilKick); } });
  g.player.setWeaponView('rotary');
  g.player.pitch = 0;
  w.update(1, false, false, false);
  for (let i = 0; i < 60 * 4; i++) { g.player.update(1 / 60, NO_INPUT, NO_LOOK); w.update(1 / 60, true, false, false); }
  assert.ok(g.player.pitch < 0.35, `view climbed to ${g.player.pitch.toFixed(2)} rad after 4 s of the rotary cannon`);
});


test('auto reload: an empty magazine refills by itself when the setting is on; off = manual', () => {
  settings.autoReload = true;
  for (const cfg of Object.values(WEAPONS)) {
    const g = makeGame();
    calm(g);
    g.world.solids.length = 0;
    const w = new Weapon(cfg, { camera: g.camera, scene: g.scene, world: g.world, zombies: g.zombies, player: g.player }, {});
    w.update(1, false, false, false);
    w.mag = 1;
    w.update(1 / 60, true, true, false); // the last bullet
    assert.equal(w.mag, 0);
    w.update(1 / 60, false, false, false); // no buttons pressed
    assert.ok(w.reloading, `${cfg.id}: reload starts by itself`);
    w.update(cfg.reloadTime + 0.1, false, false, false);
    assert.equal(w.mag, cfg.mag, `${cfg.id}: magazine is full again`);
  }
  // no ammo left: nothing to reload with
  const g = makeGame();
  const w = g.weapons[0];
  w.mag = 0; w.reserve = 0;
  w.update(0.1, false, false, false);
  assert.equal(w.reloading, false);
  // does not reload while the weapon is being equipped, then does
  w.reserve = 50;
  w.equip();
  w.update(0.05, false, false, false);
  assert.equal(w.reloading, false, 'still taking the weapon out');
  w.update(1, false, false, false);
  w.update(0.01, false, false, false);
  assert.ok(w.reloading, 'empty weapon in hand reloads after equip');
  // a burst is finished before the automatic reload
  const b = new Weapon(WEAPONS.burst, { camera: g.camera, scene: g.scene, world: g.world, zombies: g.zombies, player: g.player }, {});
  b.update(1, false, false, false);
  b.mag = 2;
  b.update(1 / 60, false, true, false);
  assert.equal(b.mag, 1);
  assert.equal(b.reloading, false);
  for (let i = 0; i < 20; i++) b.update(1 / 60, false, false, false);
  assert.equal(b.mag, 0, 'burst used the last bullets');
  assert.ok(b.reloading);
  // setting off: stays empty until R (or until you try to shoot)
  settings.autoReload = false;
  const m = new Weapon(WEAPONS.rifle, { camera: g.camera, scene: g.scene, world: g.world, zombies: g.zombies, player: g.player }, {});
  m.update(1, false, false, false);
  m.mag = 0;
  for (let i = 0; i < 60; i++) m.update(1 / 60, false, false, false);
  assert.equal(m.reloading, false, 'no automatic reload when it is switched off');
  assert.equal(m.mag, 0);
  m.update(1 / 60, false, false, true);
  assert.ok(m.reloading, 'R still works');
  settings.autoReload = true;
});

test('flashlight: toggles, is off in menus, comes back on for a new run', () => {
  const g = makeGame();
  g.player.setHeld(true);
  assert.equal(g.player.flashlight.intensity, VISUALS.flashlightIntensity);
  assert.equal(g.player.toggleFlashlight(), false);
  assert.equal(g.player.flashlight.intensity, 0);
  assert.equal(g.player.toggleFlashlight(), true);
  assert.equal(g.player.flashlight.intensity, VISUALS.flashlightIntensity);
  g.player.toggleFlashlight();
  g.player.setHeld(false);
  g.player.setHeld(true);
  assert.equal(g.player.flashlight.intensity, 0, 'stays off after leaving and re-entering');
  g.player.reset();
  assert.equal(g.player.flashlightOn, true);
  assert.equal(g.player.flashlight.intensity, VISUALS.flashlightIntensity, 'new run starts with the light on');
  g.player.setHeld(false);
  assert.equal(g.player.flashlight.intensity, 0, 'menu: no light');
});

// A canvas context that only records what is drawn.
function recordingCtx() {
  const calls = [];
  return new Proxy({ calls }, {
    get: (t, k) => (k in t ? t[k] : (...a) => { calls.push([k, ...a]); }),
    set: (t, k, v) => ((t[k] = v), true)
  });
}

test('minimap: forward is up, right is right, it turns with the player, range is 35 m', () => {
  const R = 90;
  const ahead = worldToMap(0, -10, 0, 0, 0, R, 35);
  assert.ok(Math.abs(ahead.x) < 1e-9 && ahead.y < 0 && Math.abs(ahead.y + (10 * R) / 35) < 1e-9, 'a zombie in front is above the centre');
  const right = worldToMap(10, 0, 0, 0, 0, R, 35);
  assert.ok(right.x > 0 && Math.abs(right.y) < 1e-9, 'a zombie on the right is right of the centre');
  const behind = worldToMap(0, 10, 0, 0, 0, R, 35);
  assert.ok(behind.y > 0);
  // the player turns right by 90 degrees (yaw -pi/2): what was on the right is now in front
  const turned = worldToMap(10, 0, 0, 0, -Math.PI / 2, R, 35);
  assert.ok(Math.abs(turned.x) < 1e-9 && turned.y < 0, 'turning right puts the right-hand zombie in front');
  const edge = worldToMap(0, -35, 0, 0, 0, R, 35);
  assert.ok(Math.abs(edge.y + R) < 1e-9, 'range edge lands on the rim');
  assert.ok(Math.abs(worldToMap(3, 4, 0, 0, 1.3, R, 35).dist - 5) < 1e-9);
  // moving the player moves the picture the other way
  const moved = worldToMap(0, -10, 0, -5, 0, R, 35);
  assert.ok(moved.y > ahead.y - 1e-9 && Math.abs(moved.y + (5 * R) / 35) < 1e-9);
});

test('minimap drawing: shows zombies within range only, not dead ones; chest, pickups, props; can be hidden', () => {
  const g = makeGame('parking', 'hard');
  calm(g);
  const ctx = recordingCtx();
  const canvas = { getContext: () => ctx, classList: { toggle() {} }, width: 0, height: 0 };
  const map = new Minimap(canvas);
  assert.equal(canvas.width, MINIMAP.size);
  const near = g.zombies.spawn('walker', 8, 8, { speed: 1, hp: 1 });
  const runner = g.zombies.spawn('runner', -10, -20, { speed: 1, hp: 1 });
  const brute = g.zombies.spawn('brute', 20, -15, { speed: 1, hp: 1 });
  const far = g.zombies.spawn('walker', 38, 38, { speed: 1, hp: 1 });
  const dead = g.zombies.spawn('walker', 3, 3, { speed: 1, hp: 1 });
  dead.takeDamage(1e6);
  [near, runner, brute, far].forEach((z) => (z.speed = 0));
  g.pickups.spawn('ammo', 5, 0);
  g.pickups.spawn('health', 60, 0); // out of range
  const chest = g.world.chests[0];
  g.player.pos.x = chest.x + 3;
  g.player.pos.z = chest.z;
  g.zombies.pool.forEach((z) => { if (z.state === 'chasing') { z.x = g.player.pos.x + (z === near ? 8 : z === runner ? -10 : z === brute ? 20 : 45); z.z = g.player.pos.z + (z === near ? 8 : z === runner ? -20 : z === brute ? -15 : 45); } });
  map.update({ player: g.player, world: g.world, zombies: g.zombies, pickups: g.pickups, time: 1 });
  assert.equal(map.drawn.zombies, 3, 'three zombies in range, the far one and the dead one are not shown');
  assert.equal(map.drawn.chests, 1, 'the chest is on the map');
  assert.ok(map.drawn.props > 0 && map.drawn.props < g.world.boxes.length, `props near: ${map.drawn.props}`);
  assert.ok(ctx.calls.some((c) => c[0] === 'fillText' && c[1] === 'N'), 'north marker');
  // moving the dead / far zombie into range makes them count only when alive
  far.x = g.player.pos.x + 10; far.z = g.player.pos.z;
  map.update({ player: g.player, world: g.world, zombies: g.zombies, pickups: g.pickups, time: 1 });
  assert.equal(map.drawn.zombies, 4);
  assert.equal(map.toggle(), false);
  ctx.calls.length = 0;
  map.update({ player: g.player, world: g.world, zombies: g.zombies, pickups: g.pickups, time: 1 });
  assert.equal(ctx.calls.length, 0, 'hidden map draws nothing');
  assert.equal(map.toggle(), true);
});

// Fake Web Audio, so the 3D sound logic can be tested without sound hardware.
function fakeAudio() {
  const log = { panners: [], oscs: [], shapers: 0, filters: [], noise: 0 };
  const param = (v = 0) => ({ value: v, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} });
  const node = (extra = {}) => ({ connect(n) { return n; }, start() {}, stop() {}, frequency: param(), gain: param(), Q: param(), ...extra });
  const ctx = {
    currentTime: 0, state: 'running', sampleRate: 8000, destination: node(), resume() {},
    listener: { positionX: param(), positionY: param(), positionZ: param(), forwardX: param(), forwardY: param(), forwardZ: param(), upX: param(), upY: param(), upZ: param() },
    createBuffer: () => ({ getChannelData: () => new Float32Array(8000) }),
    createGain: () => node(),
    createOscillator: () => { const o = node(); log.oscs.push(o); return o; },
    createBiquadFilter: () => { const f = node(); log.filters.push(f); return f; },
    createBufferSource: () => { log.noise++; return node(); },
    createWaveShaper: () => { log.shapers++; return node(); },
    createPanner: () => { const p = node({ positionX: param(), positionY: param(), positionZ: param() }); log.panners.push(p); return p; }
  };
  const audio = new GameAudio();
  audio.createContext = () => ctx;
  audio.unlock();
  return { audio, ctx, log };
}

test('3D zombie voices: positioned at the zombie, scarier types, carry further, limited count, far ones silent', () => {
  const { audio, ctx, log } = fakeAudio();
  assert.ok(audio.ready);
  const pos = { x: 5, y: 1.4, z: -12 };
  assert.equal(audio.zombieVoice('walker', pos, 13), true);
  const p = log.panners[0];
  assert.equal(p.panningModel, 'HRTF');
  assert.equal(p.distanceModel, 'inverse');
  assert.deepEqual([p.positionX.value, p.positionY.value, p.positionZ.value], [5, 1.4, -12], 'voice comes from the zombie');
  const walkerRolloff = p.rolloffFactor;
  const oscBefore = log.oscs.length;
  // runner: harsher (distortion), higher, carries further
  audio.zombieVoice('runner', pos, 13);
  assert.ok(log.shapers >= 2, 'runner and walker use distortion');
  const runnerPanner = log.panners[1];
  assert.ok(runnerPanner.rolloffFactor < walkerRolloff, 'a scream carries further than a groan');
  // brute: deepest and carries furthest
  audio.zombieVoice('brute', pos, 13);
  const brutePanner = log.panners[2];
  assert.ok(brutePanner.rolloffFactor < runnerPanner.rolloffFactor);
  // loudness at a distance as the panner will compute it (inverse model)
  const loud = (pn, d) => pn.refDistance / (pn.refDistance + pn.rolloffFactor * (Math.max(d, pn.refDistance) - pn.refDistance));
  for (const pn of log.panners) {
    assert.ok(loud(pn, 5) > loud(pn, 15) && loud(pn, 15) > loud(pn, 40), 'closer is louder');
  }
  assert.ok(loud(runnerPanner, 40) > loud(p, 40) && loud(brutePanner, 40) > loud(runnerPanner, 40));
  assert.ok(loud(p, 3) === 1 && loud(p, 30) < 0.15, 'quiet at 30 m');
  // pitch: collect the starting pitch set for each voice by type
  assert.ok(log.oscs.length > oscBefore);
  // too far away: no sound at all
  const n = log.panners.length;
  assert.equal(audio.zombieVoice('walker', pos, 56), false);
  assert.equal(log.panners.length, n);
  // at most 8 voices at once; free again when they end
  ctx.currentTime = 100;
  let started = 0;
  for (let i = 0; i < 14; i++) if (audio.zombieVoice('walker', pos, 10)) started++;
  assert.equal(started, 8);
  ctx.currentTime = 105;
  assert.equal(audio.zombieVoice('walker', pos, 10), true, 'voices free up as time passes');
  // other sounds are positional too
  const before = log.panners.length;
  assert.equal(audio.zombieAttack(pos, 5), true);
  assert.equal(audio.zombieDeath(pos, 5), true);
  assert.equal(log.panners.length, before + 2);
  assert.equal(audio.zombieAttack(pos, 40), false, 'bites are only heard close by');
  audio.flashlightClick();
});

test('3D sound listener follows the camera position and direction', () => {
  const { audio, ctx } = fakeAudio();
  const g = makeGame();
  g.camera.position.set(3, 1.7, -4);
  g.camera.rotation.set(0, 0, 0, 'YXZ');
  g.camera.updateMatrixWorld(true);
  audio.updateListener(g.camera);
  const L = ctx.listener;
  assert.deepEqual([L.positionX.value, L.positionY.value, L.positionZ.value], [3, 1.7, -4]);
  assert.ok(Math.abs(L.forwardZ.value + 1) < 1e-9 && Math.abs(L.forwardX.value) < 1e-9, 'looking along -z');
  g.camera.rotation.set(0, -Math.PI / 2, 0, 'YXZ'); // turned right: now looking along +x
  g.camera.updateMatrixWorld(true);
  audio.updateListener(g.camera);
  assert.ok(Math.abs(L.forwardX.value - 1) < 1e-9, 'turned right, listener looks along +x');
  assert.ok(Math.abs(L.upY.value - 1) < 1e-9);
  // before unlock nothing happens and nothing crashes
  const cold = new GameAudio();
  assert.equal(cold.ready, false);
  assert.equal(cold.zombieVoice('walker', { x: 0, y: 1, z: 0 }, 5), false);
  cold.updateListener(g.camera);
});

test('zombie voices: closer = more often, runners shout more, brutes roar less', () => {
  const countCalls = (type, dist) => {
    const g = makeGame();
    calm(g);
    g.world.boxes.length = 0;
    let n = 0;
    // zombie and player on opposite sides of the arena, `dist` metres apart
    g.player.pos.z = dist / 2;
    const z = g.zombies.spawn(type, 0, -dist / 2, { speed: 1, hp: 1 });
    z.speed = 0;
    const ctx = { player: g.player, world: g.world, others: [], onAttack: () => {}, onGroan: () => n++, jumpers: false };
    for (let i = 0; i < 60 * 120; i++) { z.update(1 / 60, ctx); g.player.health = 100; }
    return n;
  };
  const nearWalker = countCalls('walker', 8);
  const farWalker = countCalls('walker', 40);
  assert.ok(nearWalker > farWalker * 1.5, `near ${nearWalker} vs far ${farWalker}`);
  assert.ok(countCalls('runner', 8) > nearWalker, 'runners scream more often');
  assert.ok(countCalls('brute', 8) < nearWalker, 'brutes roar less often');
  assert.equal(countCalls('walker', 70), 0, 'nobody groans from beyond 55 m');
  assert.ok(countCalls('walker', 50) > 0, 'but up to 55 m they do');
});

console.log('Simulations');

const ray = new THREE.Raycaster();
function playBot(mapId, seconds, { aim, useThrowables = false, difficulty = 'normal' }) {
  const g = makeGame(mapId, difficulty);
  let dead = false;
  let deathTime = null;
  g.player.onDeath = () => { dead = true; };
  let maxAlive = 0;
  let thrown = 0;
  for (let f = 0; f < seconds * 60 && !dead; f++) {
    let nearest = null;
    let nd = Infinity;
    let close = 0;
    for (const z of g.zombies.pool) {
      if (z.state !== 'chasing') continue;
      const d = Math.hypot(z.x - g.player.pos.x, z.z - g.player.pos.z);
      if (d < 16) close++;
      if (d >= nd) continue;
      const from = new THREE.Vector3(g.player.pos.x, 1.7, g.player.pos.z);
      const to = new THREE.Vector3(z.x, 1.1, z.z);
      const dir = to.clone().sub(from);
      const len = dir.length();
      ray.set(from, dir.normalize());
      ray.far = len;
      if (ray.intersectObjects(g.world.solids, false).length) continue;
      nd = d; nearest = z;
    }
    let fire = false;
    let moveY = 0;
    let jump = false;
    if (aim && nearest) {
      const ty = 1.15 * nearest.scale;
      g.player.yaw = Math.atan2(-(nearest.x - g.player.pos.x), -(nearest.z - g.player.pos.z));
      g.player.pitch = Math.atan2(ty - 1.7, nd);
      fire = nd < 45;
      moveY = nd < 6 ? -1 : 0;
      jump = f % 150 === 0; // a jumpy player
      if (useThrowables && close >= 2 && nd > 5 && thrown < 6 && f % 120 === 0 && g.player.takeThrowable(thrown % 2 ? 'molotov' : 'grenade')) {
        const type = thrown % 2 ? 'molotov' : 'grenade';
        g.throwables.throwItem(type, { x: g.player.pos.x - Math.sin(g.player.yaw) * 0.5, y: 1.6, z: g.player.pos.z - Math.cos(g.player.yaw) * 0.5 }, { x: -Math.sin(g.player.yaw) * 12, y: 2.5, z: -Math.cos(g.player.yaw) * 12 });
        thrown++;
      }
    }
    if (!nearest && f % 150 === 0) jump = true;
    // every second weapon change: use both guns
    if (aim && f % 600 === 300) { g.weapon = g.weapons[1]; g.weapon.equip(); g.player.setWeaponView('shotgun'); }
    if (aim && f % 600 === 0 && f > 0) { g.weapon = g.weapons[0]; g.weapon.equip(); g.player.setWeaponView('rifle'); }
    const reload = g.weapon.mag === 0 || (f % 90 === 0 && g.weapon.mag < 8);
    step(g, 1 / 60, { moveX: 0, moveY, sprint: false, jump, aim: aim && nd < 25 && f % 200 < 100 }, NO_LOOK, fire, reload, fire && f % 20 === 0);
    maxAlive = Math.max(maxAlive, g.zombies.aliveCount());
    if (dead) deathTime = f / 60;

    const p = g.player.pos;
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(g.player.y) && Number.isFinite(g.player.health), 'NaN in player');
    assert.ok(g.player.y >= 0 && g.player.y < 4, `player height ${g.player.y}`);
    if (f % 30 === 0) {
      for (const z of g.zombies.pool) {
        if (z.state === 'inactive') continue;
        assert.ok(Number.isFinite(z.x) && Number.isFinite(z.z), 'NaN in zombie');
        assert.ok(Math.abs(z.x) <= g.world.half && Math.abs(z.z) <= g.world.half, 'zombie left the arena');
        assert.ok(Number.isFinite(z.y) && z.y >= 0 && z.y < 4, `zombie height ${z.y}`);
        for (const b of g.world.boxes) {
          if (b.top !== undefined && z.y + 0.12 >= b.top) continue; // standing on top of it
          const cx = Math.min(Math.max(z.x, b.minX), b.maxX);
          const cz = Math.min(Math.max(z.z, b.minZ), b.maxZ);
          assert.ok(Math.hypot(z.x - cx, z.z - cz) >= z.radius - 0.05, `${mapId}/${difficulty}: zombie inside a prop (state ${z.state}, y ${z.y.toFixed(2)}, box top ${b.top})`);
        }
      }
    }
  }
  return { g, dead, deathTime, maxAlive, thrown };
}

for (const id of MAP_IDS) {
  const r = playBot(id, 110, { aim: true, useThrowables: true });
  const { g } = r;
  console.log(`      ${id}: bot 110s, waves cleared ${g.log.waveClears.join(',') || 'none'}; kills ${g.log.kills}; shots ${g.log.shots}; jumps ${g.log.jumps}; grenades ${g.log.boom}, molotovs ${g.log.shatter}; hp ${Math.ceil(g.player.health)}; dead=${r.dead}`);
  assert.ok(g.log.waveClears.length >= 2, `${id}: a good player should clear at least 2 waves`);
  assert.ok(g.log.kills >= 12);
  assert.ok(g.log.jumps > 0);
  assert.ok(r.maxAlive <= WAVE_CFG.maxConcurrent);
  assert.ok(g.zombies.pool.length <= WAVE_CFG.maxConcurrent + 6, 'pool stays small');
  passed++;
  console.log(`  ok  ${id}: bot clears waves with both guns, jumps and throwables; no NaN; nothing enters props`);
}

for (const id of MAP_IDS) {
  const r = playBot(id, 120, { aim: false });
  assert.ok(r.dead, `${id}: a player who does nothing must die`);
  assert.ok(r.deathTime > 6, 'but not instantly');
  passed++;
  console.log(`  ok  ${id}: idle player dies after ${r.deathTime.toFixed(0)}s`);
}


for (const [map, diff] of [['parking', 'easy'], ['graveyard', 'hard'], ['hospital', 'hard']]) {
  const r = playBot(map, 100, { aim: true, useThrowables: true, difficulty: diff });
  const { g } = r;
  console.log(`      ${map}/${diff}: bot 100s, waves cleared ${g.log.waveClears.join(',') || 'none'}; kills ${g.log.kills}; hp ${Math.ceil(g.player.health)}; dead=${r.dead}${r.dead ? ' at ' + r.deathTime.toFixed(0) + 's' : ''}; max alive ${r.maxAlive}`);
  assert.ok(g.log.kills >= 8, `${map}/${diff}: the bot should at least kill a few`);
  assert.ok(r.maxAlive <= DIFFICULTIES[diff].maxConcurrent);
  passed++;
  console.log(`  ok  ${map}/${diff}: simulation runs clean (no NaN, nothing stuck in props, zombie heights sane)`);
}

console.log(`\nAll ${passed} checks passed.`);
