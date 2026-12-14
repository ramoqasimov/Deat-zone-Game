import { loadJSON, saveJSON } from './storage.js';

// Player settings, saved in the browser. Other modules read `settings.sensitivity`
// etc. directly every frame, so changes apply instantly.

const KEY = 'dz3d_settings';
const VERSION = 1;

export const LIMITS = {
  sensitivity: { min: 0.1, max: 3, step: 0.05 },
  adsSensitivity: { min: 0.2, max: 2, step: 0.05 }, // extra multiplier while aiming down sights
  fov: { min: 70, max: 110, step: 1 }, // horizontal degrees
  volume: { min: 0, max: 1, step: 0.05 }
};

export const DEFAULTS = { sensitivity: 1, adsSensitivity: 1, invertY: false, aimToggle: false, autoReload: true, fov: 90, volume: 0.6 };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Accepts anything (old save, damaged data) and returns a valid settings object.
export function sanitize(raw) {
  const out = { ...DEFAULTS };
  if (raw && typeof raw === 'object') {
    for (const key of Object.keys(LIMITS)) {
      const n = Number(raw[key]);
      if (raw[key] !== null && raw[key] !== '' && Number.isFinite(n)) {
        out[key] = clamp(n, LIMITS[key].min, LIMITS[key].max);
      }
    }
    for (const key of ['invertY', 'aimToggle', 'autoReload']) if (typeof raw[key] === 'boolean') out[key] = raw[key];
  }
  return out;
}

const saved = loadJSON(KEY, null);
export const settings = sanitize(saved && saved.v === VERSION ? saved.data : null);

const listeners = new Set();

export function onSettingsChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function commit() {
  saveJSON(KEY, { v: VERSION, data: { ...settings } });
  listeners.forEach((fn) => fn(settings));
}

export function setSetting(key, value) {
  if (!(key in DEFAULTS)) return;
  Object.assign(settings, sanitize({ ...settings, [key]: value }));
  commit();
}

export function resetSettings() {
  Object.assign(settings, DEFAULTS);
  commit();
}
