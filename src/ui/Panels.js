import { settings, setSetting, resetSettings, onSettingsChange, LIMITS } from '../core/settings.js';
import { MAPS } from '../maps/index.js';
import { DIFFICULTY_ORDER } from '../config/balance.js';
import { LANGUAGES, getLanguage, setLanguage, onLanguageChange, t, applyDom } from '../core/i18n.js';

const $ = (id) => document.getElementById(id);

// Menu screens: main, settings, pause and game over.
export class Panels {
  constructor(handlers) {
    this.h = handlers;
    this.overlay = $('overlay');
    this.panels = { main: $('p-main'), settings: $('p-settings'), controls: $('p-controls'), pause: $('p-pause'), over: $('p-over') };
    this.settingsReturn = 'main';
    this.best = null;

    $('btn-play').onclick = () => this.h.onPlay();
    $('btn-retry').onclick = () => this.h.onPlay();
    $('btn-resume').onclick = () => this.h.onResume();
    $('btn-pause-menu').onclick = () => this.h.onMenu();
    $('btn-over-menu').onclick = () => this.h.onMenu();
    $('btn-main-settings').onclick = () => this.openSettings('main');
    $('btn-pause-settings').onclick = () => this.openSettings('pause');
    $('btn-main-controls').onclick = () => this.openControls('main');
    $('btn-pause-controls').onclick = () => this.openControls('pause');
    $('btn-controls-back').onclick = () => this.show(this.controlsReturn, this.lastOpts);
    $('btn-set-back').onclick = () => this.show(this.settingsReturn, this.lastOpts);
    $('btn-set-reset').onclick = () => resetSettings();

    this.bindSlider('s-sens', 's-sens-val', 'sensitivity', (v) => v.toFixed(2));
    this.bindSlider('s-ads', 's-ads-val', 'adsSensitivity', (v) => v.toFixed(2));
    $('s-aimtoggle').onchange = (e) => setSetting('aimToggle', e.target.checked);
    $('s-autoreload').onchange = (e) => setSetting('autoReload', e.target.checked);
    this.bindSlider('s-fov', 's-fov-val', 'fov', (v) => String(Math.round(v)));
    this.bindSlider('s-vol', 's-vol-val', 'volume', (v) => String(Math.round(v * 100)));
    $('s-invert').onchange = (e) => setSetting('invertY', e.target.checked);
    onSettingsChange(() => this.syncSettings());
    this.syncSettings();

    this.selectedMap = handlers.initialMap;
    this.selectedDiff = handlers.initialDifficulty;
    this.buildLanguageLists();
    this.buildMapList();
    this.buildDiffList();
    onLanguageChange(() => {
      this.buildLanguageLists();
      this.buildMapList();
      this.buildDiffList();
      this.renderBest();
    });
  }

  // Easy / Normal / Hard buttons, with a short description of the chosen one.
  buildDiffList() {
    const box = $('diff-list');
    box.textContent = '';
    for (const id of DIFFICULTY_ORDER) {
      const b = document.createElement('button');
      b.className = `diff-chip ${id}` + (id === this.selectedDiff ? ' active' : '');
      b.dataset.diff = id;
      b.textContent = t(`diff.${id}`);
      b.onclick = () => {
        this.selectedDiff = id;
        this.buildDiffList();
        this.h.onDifficulty(id);
      };
      box.appendChild(b);
    }
    $('diff-desc').textContent = t(`diff.${this.selectedDiff}.desc`);
  }

  // Map cards on the main menu: name and a short description, the chosen one is highlighted.
  buildMapList() {
    const box = $('map-list');
    box.textContent = '';
    for (const m of MAPS) {
      const b = document.createElement('button');
      b.className = 'map-card' + (m.id === this.selectedMap ? ' active' : '');
      b.dataset.map = m.id;
      const name = document.createElement('strong');
      name.textContent = t(`map.${m.id}`);
      const desc = document.createElement('small');
      desc.textContent = t(`map.${m.id}.desc`);
      b.append(name, desc);
      b.onclick = () => {
        this.selectedMap = m.id;
        this.buildMapList();
        this.h.onMap(m.id);
      };
      box.appendChild(b);
    }
  }

  bindSlider(inputId, outId, key, format) {
    const input = $(inputId);
    const lim = LIMITS[key];
    input.min = lim.min;
    input.max = lim.max;
    input.step = lim.step;
    input.oninput = () => setSetting(key, Number(input.value));
    this[`fmt_${key}`] = { input, out: $(outId), format };
  }

  syncSettings() {
    for (const key of ['sensitivity', 'adsSensitivity', 'fov', 'volume']) {
      const f = this[`fmt_${key}`];
      f.input.value = settings[key];
      f.out.textContent = f.format(settings[key]);
    }
    $('s-invert').checked = settings.invertY;
    $('s-aimtoggle').checked = settings.aimToggle;
    $('s-autoreload').checked = settings.autoReload;
  }

  buildLanguageLists() {
    document.querySelectorAll('.lang-list').forEach((box) => {
      box.textContent = '';
      for (const lang of LANGUAGES) {
        const b = document.createElement('button');
        b.textContent = lang.label;
        b.classList.toggle('active', lang.code === getLanguage());
        b.onclick = () => setLanguage(lang.code);
        box.appendChild(b);
      }
    });
  }

  setBest(best) {
    this.best = best;
    this.renderBest();
  }

  renderBest() {
    $('best').textContent = this.best
      ? t('menu.best', { wave: this.best.wave, score: this.best.score })
      : t('menu.noBest');
  }

  openControls(from) {
    this.controlsReturn = from;
    const keep = this.lastOpts;
    this.show('controls');
    this.lastOpts = keep; // so Back returns to the pause menu with its message
  }

  openSettings(from) {
    this.settingsReturn = from;
    const keep = this.lastOpts;
    this.show('settings');
    this.lastOpts = keep;
  }

  show(name, opts = {}) {
    this.lastOpts = opts;
    this.overlay.classList.remove('hidden');
    for (const [key, el] of Object.entries(this.panels)) el.classList.toggle('hidden', key !== name);
    if (name === 'pause') $('pause-msg').textContent = opts.message || '';
    applyDom();
  }

  hide() {
    this.overlay.classList.add('hidden');
  }

  showOver(stats, newBest) {
    $('o-wave').textContent = stats.wave;
    $('o-kills').textContent = stats.kills;
    $('o-score').textContent = stats.score;
    const m = Math.floor(stats.time / 60);
    const s = Math.floor(stats.time % 60);
    $('o-time').textContent = `${m}:${String(s).padStart(2, '0')}`;
    $('over-best').classList.toggle('hidden', !newBest);
    this.show('over');
  }
}
