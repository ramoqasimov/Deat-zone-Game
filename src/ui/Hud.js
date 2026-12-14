import { t } from '../core/i18n.js';
import { PLAYER_CFG, WEAPONS } from '../config/balance.js';

// In-game overlay. It only touches the page when a value actually changes.
export class Hud {
  constructor() {
    const $ = (id) => document.getElementById(id);
    this.el = {
      root: $('hud'), wave: $('h-wave'), left: $('h-left'), kills: $('h-kills'), score: $('h-score'),
      health: $('health'), healthFill: $('health-fill'), healthNum: $('health-num'),
      ammo: $('ammo'), mag: $('a-mag'), res: $('a-res'), note: $('a-note'),
      announce: $('announce'), countdown: $('countdown'),
      damage: $('damage'), hit: $('hitmarker'), cross: $('crosshair'),
      money: $('h-money'), prompt: $('prompt'), cashpop: $('cashpop'),
      slots: [0, 1, 2].map((i) => $('slot-' + i)), slotNames: [0, 1, 2].map((i) => $('slot-name-' + i)),
      grenades: $('t-g'), molotovs: $('t-m'), thGrenade: $('th-grenade'), thMolotov: $('th-molotov'), thFlash: $('th-flash')
    };
    this.cache = {};
    this.announceTimer = 0;
  }

  show(visible) {
    this.el.root.classList.toggle('hidden', !visible);
  }

  // forget cached values so everything is redrawn (after a language change or a new run)
  refresh() {
    this.cache = {};
  }

  text(key, el, value) {
    if (this.cache[key] !== value) {
      this.cache[key] = value;
      el.textContent = value;
    }
  }

  flag(key, el, cls, on) {
    if (this.cache[key] !== on) {
      this.cache[key] = on;
      el.classList.toggle(cls, on);
    }
  }

  update(s) {
    const e = this.el;
    this.text('wave', e.wave, s.wave);
    this.text('left', e.left, s.left);
    this.text('kills', e.kills, s.kills);
    this.text('score', e.score, s.score);

    const hp = Math.ceil(s.health);
    this.text('hp', e.healthNum, hp);
    if (this.cache.hpw !== hp) {
      this.cache.hpw = hp;
      e.healthFill.style.width = `${(hp / PLAYER_CFG.maxHealth) * 100}%`;
      e.health.classList.toggle('low', hp <= 30);
    }

    const cfg = WEAPONS[s.weaponId];
    this.text('mag', e.mag, s.mag);
    this.text('res', e.res, `/ ${s.reserve}`);
    let note = '';
    if (s.reloading) note = t('hud.reloading');
    else if (s.mag === 0 && s.reserve === 0) note = t('hud.noAmmo');
    else if (s.mag <= cfg.mag * 0.25 && s.reserve > 0) note = t('hud.reloadHint');
    this.text('note', e.note, note);
    this.flag('empty', e.ammo, 'empty', s.mag === 0);

    this.text('money', e.money, s.money);
    for (let i = 0; i < 3; i++) {
      const id = s.slots[i];
      this.text('sn' + i, e.slotNames[i], id ? t('weapon.' + id) : '-');
      this.flag('sa' + i, e.slots[i], 'active', i === s.slotIndex);
      this.flag('se' + i, e.slots[i], 'empty', !id);
    }
    this.text('prompt', e.prompt, s.prompt || '');
    this.flag('promptbad', e.prompt, 'bad', !!s.promptBad);
    this.flag('fl', e.thFlash, 'none', !s.flash);
    this.text('g', e.grenades, s.grenades);
    this.text('m', e.molotovs, s.molotovs);
    this.flag('g0', e.thGrenade, 'none', s.grenades === 0);
    this.flag('m0', e.thMolotov, 'none', s.molotovs === 0);

    this.text('countdown', e.countdown, s.countdown > 0 ? t('hud.nextWave', { s: Math.ceil(s.countdown) }) : '');
    this.flag('ads', e.root, 'ads', s.ads > 0.5);
    this.flag('scoped', e.root, 'scoped', !!s.scoped);

    const gap = Math.round(6 + s.spread * 700);
    if (this.cache.gap !== gap) {
      this.cache.gap = gap;
      e.cross.style.setProperty('--gap', `${gap}px`);
    }
  }

  cashPop(amount) {
    this.el.cashpop.textContent = '+' + amount;
    this.restart(this.el.cashpop, 'pop');
  }

  announce(text, ms = 2400, small = false) {
    const a = this.el.announce;
    a.textContent = text;
    a.classList.toggle('small', small);
    a.classList.add('show');
    clearTimeout(this.announceTimer);
    this.announceTimer = setTimeout(() => a.classList.remove('show'), ms);
  }

  restart(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth; // restart the CSS animation
    el.classList.add(cls);
  }

  damageFlash() {
    this.restart(this.el.damage, 'flash');
  }

  hitMarker(head, killed) {
    const h = this.el.hit;
    h.classList.toggle('head', head);
    h.classList.toggle('kill', killed);
    this.restart(h, 'hit');
  }
}
