import './style.css';
import { initLanguage } from './core/i18n.js';
import { Game } from './Game.js';

initLanguage();

try {
  const game = new Game(document.getElementById('game'));
  window.__DEAD_ZONE__ = game; // handy for debugging in the browser console
} catch (err) {
  console.error(err);
  const box = document.getElementById('fatal');
  box.textContent = 'The game could not start. Your browser may not support WebGL. ' + (err && err.message ? err.message : '');
  box.classList.remove('hidden');
}
