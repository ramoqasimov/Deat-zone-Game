// All gameplay numbers live here, so balancing never means hunting through code.

export const PLAYER_CFG = {
  radius: 0.4,
  eye: 1.7,
  walk: 5.2,
  sprint: 8.4,
  maxHealth: 100,
  jumpSpeed: 7.6, // about 1.3 m jump height with gravity 22
  gravity: 22,
  adsMoveMul: 0.62, // movement speed while aiming
  startGrenades: 2,
  startMolotovs: 1,
  maxGrenades: 6,
  maxMolotovs: 4
};

// ---------------------------------------------------------------------------
// Weapons. 19 of them: 2 pistols, 5 assault rifles, 3 snipers, 3 shotguns,
// 3 machine guns and 3 SMGs. Rarity: uncommon < rare < epic < legendary.
// The start pistol is never given by chests.
//
// Fields (anything left out uses the defaults below):
//  auto        hold to keep firing (false = one click, one shot)
//  burst       shots per trigger pull (burstInterval = seconds between them)
//  pellets     bullets per shot (shotguns)   pierce = zombies one bullet can pass through
//  falloff     damage fades between start and end metres down to `min`
//  adsZoom     field-of-view multiplier while aiming (smaller = more zoom)
//  scope       sniper scope view while aiming
//  moveMul     walking speed multiplier while holding it (heavy guns are slower)
//  look        how the first-person model looks (colour, length, extras)
// ---------------------------------------------------------------------------
const DEFAULT_GUN = {
  auto: true,
  pellets: 1,
  headMult: 2.5,
  equipTime: 0.4,
  range: 90,
  baseSpread: 0.004,
  moveSpread: 0.012,
  recoilKick: 0.012,
  adsZoom: 0.7,
  adsSpreadMul: 0.4,
  moveMul: 1,
  startOnly: false
};
const gun = (id, cls, tier, o) => ({ ...DEFAULT_GUN, id, class: cls, tier, ...o });

export const WEAPONS = {
  // ----- pistols -----
  pistol: gun('pistol', 'pistol', 'common', {
    startOnly: true, auto: false, damage: 26, interval: 0.2, mag: 12, reserveStart: 72, reserveMax: 144,
    reloadTime: 1.3, equipTime: 0.3, range: 70, baseSpread: 0.004, moveSpread: 0.015, recoilKick: 0.02,
    adsZoom: 0.82, pickupAmmo: 12, waveAmmo: 18, look: { color: 0x2b2d2f }
  }),
  revolver: gun('revolver', 'pistol', 'rare', {
    auto: false, damage: 80, headMult: 2.5, interval: 0.5, mag: 6, reserveStart: 36, reserveMax: 72,
    reloadTime: 2.0, equipTime: 0.4, range: 85, baseSpread: 0.004, moveSpread: 0.015, recoilKick: 0.05,
    adsZoom: 0.78, pickupAmmo: 6, waveAmmo: 9, look: { color: 0x6a6f74, len: 1.35, cylinder: true }
  }),

  // ----- assault rifles -----
  rifle: gun('rifle', 'rifle', 'uncommon', {
    damage: 34, interval: 0.11, mag: 30, reserveStart: 120, reserveMax: 240, reloadTime: 1.7,
    baseSpread: 0.003, recoilKick: 0.011, adsZoom: 0.62, adsSpreadMul: 0.35, pickupAmmo: 24, waveAmmo: 30,
    look: { color: 0x1b1d1f }
  }),
  carbine: gun('carbine', 'rifle', 'uncommon', {
    damage: 24, interval: 0.075, mag: 40, reserveStart: 160, reserveMax: 320, reloadTime: 1.6, equipTime: 0.3,
    baseSpread: 0.0035, moveSpread: 0.009, recoilKick: 0.008, adsZoom: 0.66, adsSpreadMul: 0.4,
    pickupAmmo: 32, waveAmmo: 40, look: { color: 0x3b4a2c, len: 0.7 }
  }),
  burst: gun('burst', 'rifle', 'rare', {
    auto: false, burst: 3, burstInterval: 0.055, damage: 40, headMult: 3, interval: 0.4, mag: 36,
    reserveStart: 144, reserveMax: 288, reloadTime: 1.8, baseSpread: 0.002, moveSpread: 0.01, recoilKick: 0.01,
    adsZoom: 0.58, adsSpreadMul: 0.3, pickupAmmo: 27, waveAmmo: 36, look: { color: 0x4a4e52, len: 1.1, scope: true }
  }),
  battle: gun('battle', 'rifle', 'rare', {
    damage: 62, headMult: 3, interval: 0.16, mag: 20, reserveStart: 80, reserveMax: 160, reloadTime: 2.1,
    range: 110, baseSpread: 0.0025, moveSpread: 0.013, recoilKick: 0.02, adsZoom: 0.5, adsSpreadMul: 0.3,
    pickupAmmo: 20, waveAmmo: 24, look: { color: 0x5a4a32, len: 1.3, scope: true }
  }),
  heavy: gun('heavy', 'rifle', 'epic', {
    damage: 50, interval: 0.09, mag: 40, reserveStart: 160, reserveMax: 280, reloadTime: 2.4, equipTime: 0.5,
    baseSpread: 0.004, moveSpread: 0.012, recoilKick: 0.017, moveMul: 0.92, adsZoom: 0.6, adsSpreadMul: 0.35,
    pickupAmmo: 30, waveAmmo: 40, look: { color: 0x7a2622, len: 1.15, thick: 1.4 }
  }),

  // ----- snipers (scope when aiming) -----
  sniper: gun('sniper', 'sniper', 'rare', {
    auto: false, damage: 170, headMult: 3, interval: 1.0, mag: 5, reserveStart: 25, reserveMax: 50, reloadTime: 2.6,
    equipTime: 0.6, range: 160, baseSpread: 0.035, moveSpread: 0.03, recoilKick: 0.07, adsZoom: 0.3, adsSpreadMul: 0.02,
    scope: true, pickupAmmo: 5, waveAmmo: 5, look: { color: 0x2f3a2f, len: 1 }
  }),
  sniper_semi: gun('sniper_semi', 'sniper', 'epic', {
    auto: false, damage: 100, headMult: 2.8, interval: 0.4, mag: 10, reserveStart: 40, reserveMax: 80, reloadTime: 2.4,
    equipTime: 0.6, range: 150, baseSpread: 0.03, moveSpread: 0.028, recoilKick: 0.045, adsZoom: 0.38, adsSpreadMul: 0.03,
    scope: true, pickupAmmo: 8, waveAmmo: 10, look: { color: 0x4a4e52, len: 0.9, drum: false, mag2: true }
  }),
  antimat: gun('antimat', 'sniper', 'legendary', {
    auto: false, damage: 320, headMult: 2.5, interval: 1.4, mag: 5, reserveStart: 20, reserveMax: 40, reloadTime: 3.2,
    equipTime: 0.7, range: 200, pierce: 4, baseSpread: 0.04, moveSpread: 0.035, recoilKick: 0.09, moveMul: 0.9,
    adsZoom: 0.25, adsSpreadMul: 0.02, scope: true, pickupAmmo: 4, waveAmmo: 4,
    look: { color: 0x7a5a1a, len: 1.25, thick: 1.4 }
  }),

  // ----- shotguns -----
  shotgun: gun('shotgun', 'shotgun', 'uncommon', {
    auto: false, damage: 14, headMult: 2, pellets: 8, interval: 0.85, mag: 6, reserveStart: 24, reserveMax: 60,
    reloadTime: 2.4, equipTime: 0.5, range: 40, baseSpread: 0.045, moveSpread: 0.02, recoilKick: 0.05,
    falloff: { start: 10, end: 30, min: 0.3 }, adsZoom: 0.8, adsSpreadMul: 0.7, pickupAmmo: 6, waveAmmo: 8,
    look: { color: 0x1b1d1f }
  }),
  doublebarrel: gun('doublebarrel', 'shotgun', 'rare', {
    auto: false, damage: 14, headMult: 2, pellets: 12, interval: 0.2, mag: 2, reserveStart: 20, reserveMax: 40,
    reloadTime: 1.9, equipTime: 0.45, range: 35, baseSpread: 0.055, moveSpread: 0.02, recoilKick: 0.08,
    falloff: { start: 8, end: 26, min: 0.25 }, adsZoom: 0.8, adsSpreadMul: 0.7, pickupAmmo: 4, waveAmmo: 6,
    look: { color: 0x5a3b22, double: true }
  }),
  autoshotgun: gun('autoshotgun', 'shotgun', 'epic', {
    auto: true, damage: 10, headMult: 2, pellets: 8, interval: 0.25, mag: 12, reserveStart: 48, reserveMax: 96,
    reloadTime: 2.6, equipTime: 0.5, range: 40, baseSpread: 0.05, moveSpread: 0.02, recoilKick: 0.035,
    falloff: { start: 10, end: 28, min: 0.3 }, adsZoom: 0.8, adsSpreadMul: 0.7, pickupAmmo: 9, waveAmmo: 12,
    look: { color: 0x3b4a2c, drum: true }
  }),

  // ----- machine guns (slow to walk with, big magazines) -----
  lmg: gun('lmg', 'lmg', 'rare', {
    damage: 32, interval: 0.08, mag: 80, reserveStart: 240, reserveMax: 400, reloadTime: 4.2, equipTime: 0.6,
    baseSpread: 0.008, moveSpread: 0.016, recoilKick: 0.009, moveMul: 0.88, adsZoom: 0.65, adsSpreadMul: 0.4,
    pickupAmmo: 60, waveAmmo: 80, look: { color: 0x2f3a2f, len: 1.1 }
  }),
  hmg: gun('hmg', 'lmg', 'epic', {
    damage: 40, interval: 0.07, mag: 100, reserveStart: 300, reserveMax: 500, reloadTime: 4.8, equipTime: 0.7,
    baseSpread: 0.01, moveSpread: 0.018, recoilKick: 0.011, moveMul: 0.8, adsZoom: 0.68, adsSpreadMul: 0.45,
    pickupAmmo: 80, waveAmmo: 100, look: { color: 0x4a4e52, len: 1.25, thick: 1.3, drum: true }
  }),
  rotary: gun('rotary', 'lmg', 'legendary', {
    damage: 28, interval: 0.04, mag: 200, reserveStart: 400, reserveMax: 800, reloadTime: 6.0, equipTime: 0.8,
    baseSpread: 0.02, moveSpread: 0.025, recoilKick: 0.006, moveMul: 0.7, adsZoom: 0.75, adsSpreadMul: 0.6,
    pickupAmmo: 150, waveAmmo: 200, look: { color: 0x7a5a1a, len: 1.3, thick: 1.6, drum: true, rotary: true }
  }),

  // ----- SMGs (fast, weaker at range, good while running) -----
  smg: gun('smg', 'smg', 'uncommon', {
    damage: 19, interval: 0.065, mag: 32, reserveStart: 128, reserveMax: 256, reloadTime: 1.6, equipTime: 0.3, range: 60,
    baseSpread: 0.01, moveSpread: 0.006, recoilKick: 0.007, falloff: { start: 16, end: 45, min: 0.45 },
    adsZoom: 0.78, adsSpreadMul: 0.5, pickupAmmo: 28, waveAmmo: 32, look: { color: 0x2b2d2f }
  }),
  uzi: gun('uzi', 'smg', 'rare', {
    damage: 16, interval: 0.045, mag: 28, reserveStart: 140, reserveMax: 280, reloadTime: 1.4, equipTime: 0.25, range: 50,
    baseSpread: 0.014, moveSpread: 0.005, recoilKick: 0.006, falloff: { start: 14, end: 38, min: 0.4 },
    adsZoom: 0.82, adsSpreadMul: 0.55, pickupAmmo: 28, waveAmmo: 28, look: { color: 0x6a6f74, len: 0.7 }
  }),
  twin: gun('twin', 'smg', 'epic', {
    damage: 15, pellets: 2, interval: 0.07, mag: 60, reserveStart: 180, reserveMax: 360, reloadTime: 2.0, equipTime: 0.4,
    range: 55, baseSpread: 0.02, moveSpread: 0.006, recoilKick: 0.008, falloff: { start: 15, end: 42, min: 0.4 },
    adsZoom: 0.85, adsSpreadMul: 0.6, pickupAmmo: 50, waveAmmo: 60, look: { color: 0x7a2622, twin: true }
  })
};
export const WEAPON_ORDER = Object.keys(WEAPONS);

export const THROWABLES = {
  grenade: { fuse: 2.2, radius: 7, maxDamage: 260, minDamage: 30, playerMax: 55, speed: 15, cooldown: 0.7 },
  molotov: { radius: 3.4, duration: 7, zombieDps: 24, playerDps: 9, burnTime: 2.5, burnDps: 10, speed: 14, cooldown: 0.7 }
};

export const ZOMBIE_TYPES = {
  walker: { hp: 100, speed: 1.7, damage: 10, interval: 1.0, scale: 1.0, score: 100, turn: 5 },
  runner: { hp: 55, speed: 3.7, damage: 7, interval: 0.7, scale: 0.95, score: 150, turn: 8 },
  brute: { hp: 450, speed: 1.25, damage: 28, interval: 1.5, scale: 1.5, score: 600, turn: 3 }
};

export const DROPS = {
  ammoChance: 0.14,
  healthChance: 0.08,
  grenadeChance: 0.04,
  molotovChance: 0.04,
  healthAmount: 25,
  lifetime: 30
};

export const WAVE_CFG = {
  firstCountdown: 3,
  betweenCountdown: 6,
  maxConcurrent: 22,
  spawnInterval: 0.55,
  minSpawnDistance: 22,
  clearHeal: 25
};

// Three difficulty levels.
//  countMul   multiplies the number of normal zombies in a wave
//  hpMul      zombie health multiplier from wave 1
//  hpPerWave  extra health per wave (0.06 = +6% every wave)
//  speedMul   zombie speed multiplier
//  bossBase   number of big zombies (brutes) in wave 5; it grows by 1 every 5 waves
//  runnersFrom  first wave with fast zombies
//  jumpers    zombies can jump over props and leap at the player
export const DIFFICULTIES = {
  easy:   { id: 'easy',   countMul: 0.7, hpMul: 0.8, hpPerWave: 0.04, speedMul: 0.85, bossBase: 5,  runnersFrom: 4, maxConcurrent: 18, chests: 1, jumpers: false },
  normal: { id: 'normal', countMul: 1.0, hpMul: 1.0, hpPerWave: 0.06, speedMul: 1.0,  bossBase: 10, runnersFrom: 3, maxConcurrent: 22, chests: 1, jumpers: false },
  hard:   { id: 'hard',   countMul: 1.4, hpMul: 1.6, hpPerWave: 0.09, speedMul: 1.3,  bossBase: 15, runnersFrom: 2, maxConcurrent: 28, chests: 2, jumpers: true }
};
export const DIFFICULTY_ORDER = ['easy', 'normal', 'hard'];

// Money for a kill, by where the killing shot landed.
export const MONEY = { head: 100, body: 60, limb: 40, other: 50 }; // other = explosion or fire

// Weapon chest (like the Call of Duty mystery box).
// Opening it costs `price`; for `openTime` seconds weapon models cycle above the chest, then the
// final weapon stays floating for `offerTime` seconds. The player must press E to take it.
export const CHEST = {
  price: 500,
  interactDist: 2.4,
  openTime: 2.4,
  offerTime: 8,
  // chance of each rarity; rare and strong weapons come out less often
  weights: { common: 40, uncommon: 30, rare: 18, epic: 9, legendary: 3 }
};

// Glow colour under the weapon floating above a chest (instead of a name on screen).
export const TIER_COLORS = { common: 0xc9c6bd, uncommon: 0x6bbf59, rare: 0x4a9fe8, epic: 0xb26bff, legendary: 0xff9a2e };
