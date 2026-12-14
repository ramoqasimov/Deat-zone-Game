import * as P from './props.js';

// Map 2: graveyard. Thick green fog, tombstones to jump over, crypts and dead trees.
export default {
  id: 'graveyard',
  half: 44,
  spawn: { x: 0, z: 0 },
  fog: { color: 0x08100d, density: 0.036 },
  hemi: { sky: 0x35504a, ground: 0x060806, intensity: 0.8 },
  moon: { color: 0x7fb5a8, intensity: 0.9, pos: [24, 44, -18], disc: 0xb6d6cc },
  wall: { color: 0x1d2220, height: 4.5 },
  ground: {
    base: '#0f130e',
    paint(g, rng, S) {
      for (let i = 0; i < 40; i++) {
        g.fillStyle = `rgba(26,22,18,${0.25 + rng() * 0.3})`;
        g.beginPath();
        g.ellipse(rng() * S, rng() * S, 20 + rng() * 50, 10 + rng() * 30, rng() * 3, 0, 6.3);
        g.fill();
      }
      for (let i = 0; i < 1400; i++) {
        const x = rng() * S;
        const y = rng() * S;
        g.strokeStyle = `rgba(${20 + rng() * 20},${40 + rng() * 30},${20 + rng() * 14},${0.35 + rng() * 0.4})`;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + (rng() - 0.5) * 6, y - 3 - rng() * 6);
        g.stroke();
      }
      for (let i = 0; i < 3000; i++) {
        const v = 16 + Math.floor(rng() * 20);
        g.fillStyle = `rgba(${v},${v + 4},${v},${0.3 + rng() * 0.4})`;
        g.fillRect(rng() * S, rng() * S, 1 + rng() * 2, 1 + rng() * 2);
      }
    }
  },
  build(b) {
    const c = b.ctx;
    for (const [x, z, col] of [[-16, -16, 0x6dff9a], [17, -15, 0x6dff9a], [-15, 17, 0x6dff9a], [16, 16, 0xffa24a]]) {
      b.place(P.lantern(c), x, z, 0);
      b.light(x, 3.3, z, col, 30, 22, { flicker: 0.45 });
    }
    b.scatter(3, () => P.crypt(c), { quarter: true, pad: 3, margin: 9 });
    b.scatter(3, () => P.angel(c), { pad: 2, margin: 8 });
    b.scatter(14, () => P.deadTree(c), { pad: 2.5 });
    b.scatter(8, () => P.fence(c, 4), { quarter: true, pad: 1.2 });
    b.scatter(6, () => P.coffin(c), { quarter: true, pad: 1.4 });
    b.scatter(46, (i) => P.tombstone(c, i), { quarter: true, pad: 1.1, margin: 4 });
  }
};
