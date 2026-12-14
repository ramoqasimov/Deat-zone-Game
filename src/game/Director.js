import { WAVE_CFG, DIFFICULTIES } from '../config/balance.js';
import { buildWave, scaling } from '../config/waves.js';
import { resolveCircleAABB } from './collision.js';

// Runs the wave cycle: countdown, spawn the wave gradually, wait until it is dead, repeat.
export class Director {
  constructor({ world, zombies, player }, callbacks = {}) {
    this.world = world;
    this.zombies = zombies;
    this.player = player;
    this.cb = callbacks;
    this.diffCfg = DIFFICULTIES.normal;
    this.reset();
  }

  setDifficulty(id) {
    this.diffCfg = DIFFICULTIES[id] || DIFFICULTIES.normal;
    this.zombies.setJumpers(this.diffCfg.jumpers);
    this.diff = scaling(1, this.diffCfg);
  }

  reset() {
    this.wave = 0;
    this.phase = 'countdown'; // countdown | active
    this.countdown = WAVE_CFG.firstCountdown;
    this.queue = [];
    this.spawnTimer = 0;
    this.diff = scaling(1, this.diffCfg);
  }

  get remaining() {
    return this.queue.length + this.zombies.aliveCount();
  }

  startWave() {
    this.wave += 1;
    this.queue = buildWave(this.wave, this.diffCfg);
    this.diff = scaling(this.wave, this.diffCfg);
    this.spawnTimer = 0;
    this.phase = 'active';
    if (this.cb.onWaveStart) this.cb.onWaveStart(this.wave);
  }

  // A random spot along the arena edge: far from the player and not inside or next to a prop.
  spawnPoint() {
    const edge = this.world.half - 2.5;
    const out = { x: 0, z: 0 };
    for (let tries = 0; tries < 40; tries++) {
      const along = (Math.random() * 2 - 1) * edge;
      const side = Math.floor(Math.random() * 4);
      out.x = side === 0 ? -edge : side === 1 ? edge : along;
      out.z = side === 2 ? -edge : side === 3 ? edge : along;
      const farEnough = Math.hypot(out.x - this.player.pos.x, out.z - this.player.pos.z) >= WAVE_CFG.minSpawnDistance;
      const blocked = this.world.boxes.some(
        (b) => out.x > b.minX - 1 && out.x < b.maxX + 1 && out.z > b.minZ - 1 && out.z < b.maxZ + 1
      );
      if (farEnough && !blocked) break;
    }
    resolveCircleAABB(out, 0.7, this.world.boxes);
    return out;
  }

  update(dt) {
    if (this.phase === 'countdown') {
      this.countdown -= dt;
      if (this.countdown <= 0) this.startWave();
      return;
    }

    this.spawnTimer -= dt;
    if (this.queue.length && this.spawnTimer <= 0 && this.zombies.aliveCount() < this.diffCfg.maxConcurrent) {
      const type = this.queue.pop();
      const p = this.spawnPoint();
      this.zombies.spawn(type, p.x, p.z, this.diff);
      this.spawnTimer = WAVE_CFG.spawnInterval;
    }

    if (!this.queue.length && this.zombies.aliveCount() === 0) {
      this.phase = 'countdown';
      this.countdown = WAVE_CFG.betweenCountdown;
      if (this.cb.onWaveClear) this.cb.onWaveClear(this.wave);
    }
  }
}
