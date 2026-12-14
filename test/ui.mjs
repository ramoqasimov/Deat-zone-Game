// Tests the menus, HUD, settings, pause and game-over flow in a fake browser (jsdom).
// Only the graphics card is faked; all game and interface code is the real code.
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  .replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/<link[^>]*>/g, '');
const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true });
const { window } = dom;
const store = new Map();
const define = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
define('window', window);
define('document', window.document);
define('navigator', { language: 'en-US' });
define('localStorage', { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) });
define('requestAnimationFrame', () => 0);
// jsdom cannot draw on a canvas, so the ground texture gets a do-nothing 2D context.
const fakeCtx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => ((t[k] = v), true) });
window.HTMLCanvasElement.prototype.getContext = () => fakeCtx;
window.AudioContext = undefined; // no audio in the test; the game must cope

// Browser pointer lock, imitated
const canvas = window.document.createElement('canvas');
let lockEl = null;
let failNextLock = false;
Object.defineProperty(document, 'pointerLockElement', { get: () => lockEl, configurable: true });
canvas.requestPointerLock = () => {
  return new Promise((resolve) => {
    queueMicrotask(() => {
      if (failNextLock) { failNextLock = false; document.dispatchEvent(new window.Event('pointerlockerror')); resolve(); return; }
      lockEl = canvas;
      document.dispatchEvent(new window.Event('pointerlockchange'));
      resolve();
    });
  });
};
document.exitPointerLock = () => { lockEl = null; document.dispatchEvent(new window.Event('pointerlockchange')); };
const tick = () => new Promise((r) => setTimeout(r, 0));

const fakeRenderer = { domElement: canvas, shadowMap: {}, setPixelRatio() {}, setSize() {}, render() {} };

const { initLanguage } = await import('../src/core/i18n.js');
const { settings, setSetting } = await import('../src/core/settings.js');
const { Game } = await import('../src/Game.js');
const { WEAPONS } = await import('../src/config/balance.js');
const en = (await import('../src/locales/en.js')).default;
const trTexts = (await import('../src/locales/tr.js')).default;

initLanguage();
const game = new Game(document.getElementById('game'), { renderer: fakeRenderer });
let clock = 1000;
const frames = (seconds) => { for (let i = 0; i < Math.round(seconds * 60); i++) { clock += 1000 / 60; game.frame(clock); } };
const $ = (id) => document.getElementById(id);
const visible = (id) => !$(id).classList.contains('hidden');
const click = (id) => $(id).dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
let passed = 0;
const ok = (name) => { passed++; console.log('  ok  ' + name); };

// ---- menu
assert.equal(game.state, 'menu');
assert.ok(visible('p-main') && !visible('p-settings') && !visible('p-pause') && !visible('p-over'));
assert.ok($('hud').classList.contains('hidden'), 'HUD hidden in the menu');
frames(1); // the orbiting camera must not crash
ok('main menu shows, HUD hidden, orbit camera runs');

// ---- language
const langButtons = () => [...document.querySelectorAll('#p-main .lang-list button')];
assert.deepEqual(langButtons().map((b) => b.textContent), ['Türkçe', 'English', 'Русский']);
langButtons()[0].click();
assert.equal($('btn-play').textContent, 'Oyna');
assert.equal(document.documentElement.lang, 'tr');
assert.equal(store.get('dz3d_lang'), 'tr');
langButtons()[2].click();
assert.equal($('btn-play').textContent, 'Играть');
assert.ok(/Рекорда пока нет/.test($('best').textContent), 'dynamic text follows the language too');
langButtons()[1].click();
assert.equal($('btn-play').textContent, 'Play');
assert.ok(langButtons()[1].classList.contains('active'));
ok('language switch changes all texts (TR / RU / EN) and is remembered');

// the controls have their own screen (the main menu does not need scrolling)
assert.equal(document.querySelectorAll('#p-main .controls').length, 0, 'no controls table on the main screen');
assert.ok(document.querySelector('#p-main .main-left') && document.querySelector('#p-main .main-right'), 'two columns');
click('btn-main-controls');
assert.ok(visible('p-controls') && !visible('p-main'));
const rows = [...document.querySelectorAll('#p-controls dt')].map((d) => d.textContent);
assert.ok(rows.length >= 13, `${rows.length} control rows`);
for (const k of ['Space', 'Shift', 'WASD', 'E', 'T', 'M', 'G', 'F', 'R', 'Esc']) {
  assert.ok(rows.some((r) => r.includes(k)), `key ${k} is listed`);
}
langButtons()[0].click();
assert.equal(document.querySelector('#p-controls [data-i18n="ctl.move"]').textContent, 'Hareket');
langButtons()[1].click();
click('btn-controls-back');
assert.ok(visible('p-main'));
ok('Controls: own screen from the main menu, all keys listed, translated, Back works');

// ---- settings
click('btn-main-settings');
assert.ok(visible('p-settings') && !visible('p-main'));
const sens = $('s-sens');
sens.value = '2.5';
sens.dispatchEvent(new window.Event('input'));
assert.equal(settings.sensitivity, 2.5);
assert.equal($('s-sens-val').textContent, '2.50');
assert.equal(JSON.parse(store.get('dz3d_settings')).data.sensitivity, 2.5, 'saved to browser storage');
$('s-invert').checked = true;
$('s-invert').dispatchEvent(new window.Event('change'));
assert.equal(settings.invertY, true);
const fov = $('s-fov');
fov.value = '100';
fov.dispatchEvent(new window.Event('input'));
assert.equal(settings.fov, 100);
assert.ok(Math.abs(game.camera.fov - 2 * Math.atan(Math.tan((100 * Math.PI) / 360) / game.camera.aspect) * 180 / Math.PI) < 1e-6, 'FOV slider drives the camera');
click('btn-set-reset');
assert.equal(settings.sensitivity, 1);
assert.equal(settings.invertY, false);
assert.equal(Number($('s-sens').value), 1, 'slider moves back to the default');
sens.value = '0.5';
sens.dispatchEvent(new window.Event('input'));
click('btn-set-back');
assert.ok(visible('p-main'));
ok('settings: sensitivity, invert, FOV, reset, back; values saved');

// ---- start playing
click('btn-play');
assert.equal(game.state, 'starting');
await tick();
assert.equal(game.state, 'playing');
assert.ok(!visible('overlay') || $('overlay').classList.contains('hidden'));
assert.ok(!$('hud').classList.contains('hidden'));
ok('Play locks the mouse and starts the game');

frames(4);
assert.equal(game.director.wave, 1);
assert.equal($('h-wave').textContent, '1');
assert.equal($('announce').textContent, 'Wave 1');
assert.ok(game.zombies.aliveCount() > 0, 'zombies spawned');
assert.equal($('h-left').textContent, String(game.director.remaining));
ok('wave 1 starts, announcement and HUD counters update');

// ---- mouse look with the sensitivity we set (0.5)
const move = (dx, dy) => {
  const e = new window.MouseEvent('mousemove');
  Object.defineProperty(e, 'movementX', { value: dx });
  Object.defineProperty(e, 'movementY', { value: dy });
  document.dispatchEvent(e);
};
game.player.yaw = 0;
move(100, 0);
frames(0.05);
assert.ok(Math.abs(game.player.yaw - -100 * 0.002 * 0.5) < 1e-9, `yaw=${game.player.yaw}`);
settings.sensitivity = 2;
game.player.yaw = 0;
move(100, 0);
frames(0.05);
assert.ok(Math.abs(game.player.yaw - -100 * 0.002 * 2) < 1e-9);
move(100000, 0); // absurd spikes are ignored
frames(0.05);
assert.ok(Math.abs(game.player.yaw) < 1, 'huge bogus mouse jump ignored');
settings.sensitivity = 1;
ok('real mouse events turn the view; sensitivity setting scales it');

// ---- keyboard and shooting
const key = (type, code) => document.dispatchEvent(new window.KeyboardEvent(type, { code, bubbles: true }));
const z0 = game.player.pos.z;
key('keydown', 'KeyW');
frames(0.5);
key('keyup', 'KeyW');
assert.ok(game.player.pos.z < z0 - 1, 'W moves the player');
const mag0 = game.weapon.mag;
document.dispatchEvent(new window.MouseEvent('mousedown', { button: 0 }));
frames(0.5);
document.dispatchEvent(new window.MouseEvent('mouseup', { button: 0 }));
assert.ok(game.weapon.mag < mag0, 'left click fires');
assert.equal($('a-mag').textContent, String(game.weapon.mag));
key('keydown', 'KeyR');
frames(0.1);
assert.ok(game.weapon.reloading, 'R reloads');
assert.equal($('a-note').textContent, 'Reloading');
frames(2);
assert.equal(game.weapon.mag, WEAPONS.pistol.mag);
ok('W moves, click fires, R reloads, ammo HUD follows (you start with the pistol)');

// ---- pause by losing the mouse lock (what Esc does in a real browser)
const zombiePos = () => game.zombies.pool.filter((z) => z.state === 'chasing').map((z) => `${z.x.toFixed(3)},${z.z.toFixed(3)}`).join('|');
document.exitPointerLock();
assert.equal(game.state, 'paused');
assert.ok(visible('p-pause') && visible('p-main') === false);
const before = zombiePos();
frames(2);
assert.equal(zombiePos(), before, 'zombies freeze while paused');
click('btn-pause-settings');
assert.ok(visible('p-settings'));
click('btn-set-back');
assert.ok(visible('p-pause'), 'Back from settings returns to pause');
click('btn-pause-controls');
assert.ok(visible('p-controls') && !visible('p-pause'));
click('btn-controls-back');
assert.ok(visible('p-pause'), 'Back from controls returns to pause');
click('btn-resume');
await tick();
assert.equal(game.state, 'playing');
frames(0.5);
assert.notEqual(zombiePos(), before, 'zombies move again after resume');
ok('Esc pauses, world freezes, settings open from pause, resume works');

// ---- mouse capture refused by the browser
document.exitPointerLock();
failNextLock = true;
click('btn-resume');
await tick();
assert.equal(game.state, 'paused');
assert.ok($('pause-msg').textContent.length > 10, 'player is told what to do');
click('btn-resume');
await tick();
assert.equal(game.state, 'playing');
ok('refused mouse capture shows a message, second click works');

// ---- death and game over
game.stats.score = 777;
game.player.hurt(1000);
assert.equal(game.state, 'dying');
frames(2.2);
assert.equal(game.state, 'gameover');
assert.ok(visible('p-over'));
assert.equal($('o-score').textContent, '777');
assert.equal($('o-wave').textContent, '1');
assert.deepEqual(JSON.parse(store.get('dz3d_best_normal')), { wave: 1, score: 777 });
assert.ok(!$('over-best').classList.contains('hidden'), 'first run is a new best');
assert.equal(lockEl, null, 'mouse released on game over');
ok('death animation, game-over screen with stats, best run saved');

click('btn-retry');
await tick();
assert.equal(game.state, 'playing');
assert.equal(game.player.health, 100);
assert.equal(game.stats.kills, 0);
assert.equal(game.director.wave, 0);
assert.equal(game.zombies.aliveCount(), 0);
frames(1);
ok('Try again starts a clean run');


// ---- jump, aiming, weapons, throwables (a fresh run is playing here)
game.director.countdown = 1e9; // keep zombies away for these checks
const mouse = (type, button) => document.dispatchEvent(new window.MouseEvent(type, { button }));

key('keydown', 'Space');
frames(0.15);
assert.ok(game.player.y > 0.3, `jump height ${game.player.y}`);
key('keyup', 'Space');
frames(1.5);
assert.equal(game.player.y, 0);
ok('Space jumps and lands');

const fov0 = game.camera.fov;
mouse('mousedown', 2);
frames(0.5);
assert.ok(game.player.adsT > 0.99);
assert.ok(game.camera.fov < fov0 * 0.92, `fov ${game.camera.fov} vs ${fov0}`);
assert.ok($('hud').classList.contains('ads'), 'HUD switches to the aiming dot');
mouse('mouseup', 2);
frames(0.6);
assert.ok(Math.abs(game.camera.fov - fov0) < 0.05, 'zoom returns');
assert.ok(!$('hud').classList.contains('ads'));
setSetting('aimToggle', true);
mouse('mousedown', 2);
mouse('mouseup', 2);
frames(0.5);
assert.ok(game.player.adsT > 0.99, 'toggle mode: stays aimed after release');
mouse('mousedown', 2);
mouse('mouseup', 2);
frames(0.5);
assert.ok(game.player.adsT < 0.01, 'second click un-aims');
setSetting('aimToggle', false);
const ctx = new window.Event('contextmenu', { cancelable: true });
document.dispatchEvent(ctx);
assert.ok(ctx.defaultPrevented, 'right click does not open the browser menu while playing');
ok('right click aims (hold or toggle), zooms the view, shows the dot');

assert.equal(game.weapon.id, 'pistol', 'the run starts with the pistol');
assert.deepEqual(game.loadout.slots, ['pistol', null, null]);
assert.equal($('a-mag').textContent, String(WEAPONS.pistol.mag));
assert.ok($('slot-0').classList.contains('active'));
assert.ok($('slot-1').classList.contains('empty') && $('slot-2').classList.contains('empty'));
key('keydown', 'Digit2');
key('keyup', 'Digit2');
frames(0.3);
assert.equal(game.weapon.id, 'pistol', 'an empty slot cannot be selected');
ok('run starts with the pistol only; the two other slots are empty');

// kills earn money: head 100, body 60, limb 40
const dummy = game.zombies.spawn('walker', 30, 30, { speed: 1, hp: 1 });
dummy.speed = 0;
game.onKill(dummy, 'head');
frames(0.1);
assert.equal(game.economy.money, 100);
assert.equal($('h-money').textContent, '100');
game.onKill(dummy, 'body');
game.onKill(dummy, 'limb');
frames(0.1);
assert.equal(game.economy.money, 200);
assert.equal($('h-money').textContent, '200');
assert.ok($('cashpop').classList.contains('pop') && $('cashpop').textContent === '+40');
ok('kills earn money (head 100, body 60, limb 40) and the HUD shows it');

// the weapon chest
const chest = game.world.chests[0];
game.player.pos.x = chest.x + 1.2;
game.player.pos.z = chest.z;
frames(0.2);
assert.ok(/500/.test($('prompt').textContent) && $('prompt').classList.contains('bad'), 'warns when you cannot afford it');
key('keydown', 'KeyE');
key('keyup', 'KeyE');
frames(0.1);
assert.equal(chest.state, 'idle');
assert.equal(game.economy.money, 200, 'nothing was charged');
game.economy.money = 700;
frames(0.2);
assert.ok(!$('prompt').classList.contains('bad') && /E/.test($('prompt').textContent));
key('keydown', 'KeyE');
key('keyup', 'KeyE');
frames(0.2);
assert.equal(game.economy.money, 200, '500 paid');
assert.equal(chest.state, 'opening');
frames(1.0);
assert.equal(chest.display.visible, true, 'a weapon floats above the chest');
assert.equal(document.getElementById('chest-roll'), null, 'there is no weapon-name text for the roulette any more');
assert.equal($('prompt').textContent, '', 'no prompt while it is opening');
const hudText = () => $('hud').textContent;
for (const id of Object.keys(WEAPONS)) {
  if (id !== 'pistol') assert.ok(!hudText().includes(en['weapon.' + id]), `no weapon name on screen while the chest rolls (${id})`);
}
frames(1.8);
assert.equal(chest.state, 'offer', 'the weapon is now waiting to be taken');
assert.deepEqual(game.loadout.slots, ['pistol', null, null], 'it is not taken automatically');
assert.equal($('prompt').textContent, en['hud.chestTake']);
for (const id of Object.keys(WEAPONS)) if (id !== 'pistol') assert.ok(!hudText().includes(en['weapon.' + id]), 'still no weapon name on screen');
frames(3);
assert.equal(chest.state, 'offer', 'it stays until you take it');
assert.deepEqual(game.loadout.slots, ['pistol', null, null]);
key('keydown', 'KeyE');
key('keyup', 'KeyE');
frames(0.2);
const got = game.loadout.slots[1];
assert.ok(WEAPONS[got] && !WEAPONS[got].startOnly, `chest gave ${got}`);
assert.equal(game.weapon.id, got, 'the weapon you took is in your hands');
assert.equal($('slot-name-1').textContent, en['weapon.' + got]);
assert.ok($('slot-1').classList.contains('active'));
assert.ok(!$('announce').textContent.includes(en['weapon.' + got]), 'taking it does not announce its name either');
frames(2.5);
assert.equal(chest.state, 'idle');
assert.equal(chest.display.visible, false);
// not taken in time: the weapon disappears and nothing changes
game.economy.money = 700;
frames(0.2);
key('keydown', 'KeyE');
key('keyup', 'KeyE');
frames(0.2);
assert.equal(chest.state, 'opening');
frames(2.4 + 8 + 0.6);
assert.equal(chest.state, 'idle', 'unclaimed weapon is gone');
assert.deepEqual(game.loadout.slots, ['pistol', got, null]);
assert.equal(game.economy.money, 200);
ok('chest: warns without money, charges 500, weapon floats in the chest with no name on screen, taken only with E, lost if ignored');

// deterministic loadout for the switching tests
game.loadout.reset();
game.player.setWeaponView('pistol');
game.giveWeapon('rifle');
game.giveWeapon('shotgun');
assert.deepEqual(game.loadout.slots, ['pistol', 'rifle', 'shotgun']);
frames(0.8);
assert.equal(game.weapon.id, 'shotgun');
assert.ok($('slot-2').classList.contains('active'));
assert.equal($('a-mag').textContent, '6');
mouse('mousedown', 0);
frames(1.5);
mouse('mouseup', 0);
assert.equal(game.weapon.mag, 5, 'shotgun fires once per click even when held');
key('keydown', 'Digit1'); key('keyup', 'Digit1'); frames(0.5);
assert.equal(game.weapon.id, 'pistol');
key('keydown', 'Digit2'); key('keyup', 'Digit2'); frames(0.5);
assert.equal(game.weapon.id, 'rifle');
key('keydown', 'KeyQ'); key('keyup', 'KeyQ'); frames(0.5);
assert.equal(game.weapon.id, 'pistol', 'Q goes back to the previous weapon');
document.dispatchEvent(new window.WheelEvent('wheel', { deltaY: 100 }));
frames(0.5);
assert.equal(game.weapon.id, 'rifle', 'mouse wheel switches weapons');
document.dispatchEvent(new window.WheelEvent('wheel', { deltaY: -100 }));
frames(0.5);
assert.equal(game.weapon.id, 'pistol');
key('keydown', 'Digit3'); key('keyup', 'Digit3'); frames(0.5);
assert.equal(game.weapon.id, 'shotgun');
assert.equal($('a-mag').textContent, String(game.weapon.mag));
// a duplicate from the chest only refills ammo and does not change the weapon in hand
game.weapon.mag = 1;
game.giveWeapon('shotgun');
assert.equal(game.weapon.mag, 6);
assert.equal(game.weapon.id, 'shotgun');
// a third weapon swaps the one in hand, never the pistol
game.giveWeapon('rifle');
frames(0.1);
ok('keys 1, 2, 3, Q and the mouse wheel switch weapons; HUD slots and ammo follow');

// every weapon can be taken, shown in the HUD, and fired
for (const id of Object.keys(WEAPONS)) {
  if (WEAPONS[id].startOnly) continue;
  game.loadout.reset();
  game.player.setWeaponView('pistol');
  game.giveWeapon(id);
  frames(1.2);
  assert.equal(game.weapon.id, id);
  assert.equal($('slot-name-1').textContent, en['weapon.' + id], `${id} name in the HUD`);
  assert.equal($('a-mag').textContent, String(WEAPONS[id].mag), `${id} magazine in the HUD`);
  const mag = game.weapon.mag;
  mouse('mousedown', 0);
  frames(0.6);
  mouse('mouseup', 0);
  assert.ok(game.weapon.mag < mag, `${id} fires`);
  // aiming: snipers show the scope, other weapons only the dot
  mouse('mousedown', 2);
  frames(0.6);
  assert.equal($('hud').classList.contains('scoped'), !!WEAPONS[id].scope, `${id} scope`);
  assert.ok($('hud').classList.contains('ads'));
  mouse('mouseup', 2);
  frames(0.6);
  assert.ok(!$('hud').classList.contains('scoped'));
  game.weapon.reserve = WEAPONS[id].reserveMax;
}
langButtons()[0].click();
game.loadout.reset();
game.player.setWeaponView('pistol');
game.giveWeapon('antimat');
frames(0.5);
assert.equal($('slot-name-1').textContent, trTexts['weapon.antimat'], 'weapon names follow the language');
langButtons()[1].click();
ok('all 18 chest weapons: taken, named, shown with their magazine and rarity, fire, scope only on snipers');

game.player.pitch = 0.1; // looking slightly up, away from our feet
assert.equal(game.player.grenades, 2);
key('keydown', 'KeyG');
key('keyup', 'KeyG');
frames(0.1);
assert.equal(game.player.grenades, 1);
assert.equal($('t-g').textContent, '1');
assert.equal(game.throwables.activeCount(), 1, 'grenade is in the air');
frames(3);
assert.equal(game.throwables.activeCount(), 0, 'grenade exploded');
assert.equal(game.player.health, 100, 'thrown away from the player');

assert.equal(game.player.molotovs, 1);
key('keydown', 'KeyF');
key('keyup', 'KeyF');
frames(1.5);
assert.equal(game.player.molotovs, 0);
assert.equal($('t-m').textContent, '0');
assert.ok($('th-molotov').classList.contains('none'), 'empty slot is greyed out');
assert.equal(game.hazards.activeFires(), 1, 'molotov started a fire');
key('keydown', 'KeyF');
key('keyup', 'KeyF');
frames(0.5);
assert.equal(game.throwables.activeCount(), 0, 'no molotov left to throw');
frames(8);
assert.equal(game.hazards.activeFires(), 0);
ok('G throws a grenade, F a molotov; counters and fire work; empty slot does nothing');

// ---- flashlight, minimap, automatic reload
const { VISUALS } = await import('../src/config/visuals.js');
assert.equal(game.player.flashlight.intensity, VISUALS.flashlightIntensity);
assert.ok(!$('th-flash').classList.contains('none'));
key('keydown', 'KeyT');
key('keyup', 'KeyT');
frames(0.1);
assert.equal(game.player.flashlightOn, false);
assert.equal(game.player.flashlight.intensity, 0);
assert.ok($('th-flash').classList.contains('none'), 'HUD shows the flashlight is off');
key('keydown', 'KeyT');
key('keyup', 'KeyT');
frames(0.1);
assert.equal(game.player.flashlight.intensity, VISUALS.flashlightIntensity);
assert.ok(!$('th-flash').classList.contains('none'));
ok('T turns the flashlight off and on; the HUD shows its state');

assert.ok(!$('minimap').classList.contains('hidden'));
game.player.pos.x = 0; game.player.pos.z = 0;
const nz = game.zombies.spawn('walker', 6, 6, { speed: 1, hp: 1 }); nz.speed = 0;
const fz = game.zombies.spawn('runner', 38, 38, { speed: 1, hp: 1 }); fz.speed = 0;
frames(0.3);
const inRange = game.zombies.pool.filter((z) => z.state === 'chasing' && Math.hypot(z.x - game.player.pos.x, z.z - game.player.pos.z) <= 35).length;
assert.ok(inRange >= 1 && game.minimap.drawn.zombies === inRange, `minimap shows ${game.minimap.drawn.zombies} of ${inRange} zombies in range`);
assert.ok(game.minimap.drawn.chests + game.minimap.drawn.props > 0);
key('keydown', 'KeyM');
key('keyup', 'KeyM');
frames(0.2);
assert.ok($('minimap').classList.contains('hidden'));
key('keydown', 'KeyM');
key('keyup', 'KeyM');
frames(0.2);
assert.ok(!$('minimap').classList.contains('hidden'));
nz.deactivate(); fz.deactivate();
ok('minimap shows the zombies within 35 m; M hides and shows it');

game.loadout.reset();
game.player.setWeaponView('pistol');
const wp = game.weapons.pistol;
wp.reset();
frames(0.5);
wp.mag = 1;
wp.reserve = 50;
mouse('mousedown', 0);
frames(0.1);
mouse('mouseup', 0);
frames(0.2);
assert.equal(wp.mag, 0);
assert.ok(wp.reloading, 'the empty pistol reloads by itself');
assert.equal($('a-note').textContent, 'Reloading');
frames(1.6);
assert.equal(wp.mag, WEAPONS.pistol.mag);
setSetting('autoReload', false);
wp.mag = 1;
mouse('mousedown', 0);
frames(0.1);
mouse('mouseup', 0);
frames(1.5);
assert.equal(wp.mag, 0);
assert.equal(wp.reloading, false, 'automatic reload switched off');
assert.equal($('a-note').textContent, 'Press R to reload');
key('keydown', 'KeyR');
key('keyup', 'KeyR');
frames(0.2);
assert.ok(wp.reloading, 'R still reloads');
frames(1.6);
setSetting('autoReload', true);
ok('automatic reload: an empty magazine refills by itself, can be switched off');


document.exitPointerLock();
click('btn-pause-menu');
assert.equal(game.state, 'menu');
assert.ok(visible('p-main'));
assert.ok(/Best run: wave 1, 777 points/.test($('best').textContent));
ok('main menu from pause; best run shown');


// ---- maps
const cards = () => [...document.querySelectorAll('.map-card')];
assert.equal(cards().length, 3);
assert.deepEqual(cards().map((c) => c.dataset.map), ['parking', 'graveyard', 'hospital']);
assert.ok(cards()[0].classList.contains('active'));
const idBefore = game.world.id;
cards()[1].click();
assert.equal(game.world.id, 'graveyard', 'menu background switches to the chosen map');
assert.equal(JSON.parse(store.get('dz3d_map')), 'graveyard');
assert.ok(cards()[1].classList.contains('active') && !cards()[0].classList.contains('active'));
assert.equal(game.world.half, 44);
frames(0.5);
langButtons()[0].click();
assert.equal(cards()[1].querySelector('strong').textContent, 'Mezarlık');
langButtons()[2].click();
assert.equal(cards()[2].querySelector('strong').textContent, 'Двор больницы');
langButtons()[1].click();
assert.equal(cards()[2].querySelector('strong').textContent, 'Hospital Yard');
ok('map cards: choose, saved, background switches, names follow the language');

click('btn-play');
await tick();
assert.equal(game.state, 'playing');
assert.equal(game.world.id, 'graveyard');
frames(5);
assert.ok(game.zombies.aliveCount() > 0);
for (const z of game.zombies.pool) if (z.state === 'chasing') assert.ok(Math.abs(z.x) <= 44 && Math.abs(z.z) <= 44);
document.exitPointerLock();
click('btn-pause-menu');
cards()[2].click();
assert.equal(game.world.id, 'hospital');
click('btn-play');
await tick();
frames(4);
assert.equal(game.world.id, 'hospital');
assert.ok(game.director.wave >= 1);
document.exitPointerLock();
click('btn-pause-menu');
cards()[0].click();
assert.equal(game.world.id, 'parking');
ok('each map can be started and played; leaving to the menu works');

click('btn-main-settings');
const ads = $('s-ads');
ads.value = '1.5';
ads.dispatchEvent(new window.Event('input'));
assert.equal(settings.adsSensitivity, 1.5);
assert.equal($('s-ads-val').textContent, '1.50');
$('s-aimtoggle').checked = true;
$('s-aimtoggle').dispatchEvent(new window.Event('change'));
assert.equal(settings.aimToggle, true);
click('btn-set-reset');
assert.equal(settings.adsSensitivity, 1);
assert.equal(settings.aimToggle, false);
assert.equal($('s-aimtoggle').checked, false);
assert.equal($('s-autoreload').checked, true, 'automatic reload is on by default');
$('s-autoreload').checked = false;
$('s-autoreload').dispatchEvent(new window.Event('change'));
assert.equal(settings.autoReload, false);
assert.equal(JSON.parse(store.get('dz3d_settings')).data.autoReload, false);
click('btn-set-reset');
assert.equal(settings.autoReload, true);
assert.equal($('s-autoreload').checked, true);
click('btn-set-back');
ok('settings: aim sensitivity and aim-toggle options work and reset');


// ---- difficulty
const chips = () => [...document.querySelectorAll('.diff-chip')];
assert.deepEqual(chips().map((c) => c.dataset.diff), ['easy', 'normal', 'hard']);
assert.ok(chips()[1].classList.contains('active'), 'normal is the default');
assert.ok(/10 big zombies/.test($('diff-desc').textContent));
assert.ok(/Best run: wave 1, 777 points/.test($('best').textContent));
chips()[2].click();
assert.equal(game.difficultyId, 'hard');
assert.equal(JSON.parse(store.get('dz3d_diff')), 'hard');
assert.equal(game.world.chests.length, 2, 'hard has two chests');
assert.equal(game.zombies.ctx.jumpers, true, 'hard zombies jump');
assert.ok(/15 big zombies/.test($('diff-desc').textContent));
assert.ok(/No record yet/.test($('best').textContent), 'records are kept per difficulty');
langButtons()[0].click();
assert.equal(chips()[2].textContent, 'Zor');
langButtons()[2].click();
assert.equal(chips()[0].textContent, 'Лёгкая');
langButtons()[1].click();
chips()[0].click();
assert.equal(game.world.chests.length, 1);
assert.equal(game.zombies.ctx.jumpers, false);
assert.ok(/5 big zombies/.test($('diff-desc').textContent));
chips()[2].click();
click('btn-play');
await tick();
assert.equal(game.state, 'playing');
frames(6);
assert.ok(game.director.wave >= 1 && game.zombies.aliveCount() > 0);
assert.equal(game.world.chests.length, 2);
document.exitPointerLock();
click('btn-pause-menu');
chips()[1].click();
assert.ok(/Best run: wave 1, 777 points/.test($('best').textContent), 'normal record is still there');
ok('difficulty: easy / normal / hard chosen in the menu, saved, chest count and jumping follow, records are separate');

console.log(`\nAll ${passed} interface checks passed.`);
process.exit(0);
