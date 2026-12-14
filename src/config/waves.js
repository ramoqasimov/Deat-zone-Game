import { ZOMBIE_TYPES, DIFFICULTIES } from './balance.js';

export function waveSize(n) {
  return Math.min(48, 5 + 3 * (n - 1));
}

// Number of big zombies (brutes): only every 5th wave. Wave 5 has `bossBase`, and every
// following boss wave has one more (easy 5, 6, 7... normal 10, 11, 12... hard 15, 16, 17...).
export function bossCount(n, diff = DIFFICULTIES.normal) {
  return n % 5 === 0 ? diff.bossBase + (n / 5 - 1) : 0;
}

// Later waves make zombies faster and tougher. The result multiplies the base stats.
export function scaling(n, diff = DIFFICULTIES.normal) {
  return {
    speed: Math.min(1.35, 1 + 0.025 * (n - 1)) * diff.speedMul,
    hp: diff.hpMul * (1 + diff.hpPerWave * (n - 1))
  };
}

// Returns the list of zombie types for wave n, shuffled.
export function buildWave(n, diff = DIFFICULTIES.normal, rand = Math.random) {
  const bosses = bossCount(n, diff);
  let regular = Math.max(4, Math.round(waveSize(n) * diff.countMul));
  if (bosses > 0) regular = Math.max(4, Math.round(regular * 0.5)); // boss waves: mostly brutes
  const runnerChance = n >= diff.runnersFrom ? Math.min(0.55, 0.07 * (n - diff.runnersFrom + 1) + 0.05) : 0;

  const list = [];
  for (let i = 0; i < bosses; i++) list.push('brute');
  for (let i = 0; i < regular; i++) list.push(rand() < runnerChance ? 'runner' : 'walker');
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list.filter((k) => ZOMBIE_TYPES[k]);
}
