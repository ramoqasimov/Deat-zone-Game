import * as P from './props.js';

// Map 1: abandoned parking lot. Cars, crates and barriers; warm lamps that flicker.
export default {
  id: 'parking',
  half: 40,
  spawn: { x: 0, z: 0 },
  fog: { color: 0x0c0e11, density: 0.026 },
  hemi: { sky: 0x4a5870, ground: 0x15110f, intensity: 0.9 },
  moon: { color: 0x9fb4d8, intensity: 1.05, pos: [-22, 42, 14], disc: 0xb8c4e0 },
  wall: { color: 0x2a2c2f, height: 5 },
  ground: {
    base: '#1d1f21',
    paint(g, rng, S) {
      for (let i = 0; i < 6000; i++) {
        const v = 30 + Math.floor(rng() * 26);
        g.fillStyle = `rgba(${v},${v},${v + 3},${0.25 + rng() * 0.45})`;
        g.fillRect(rng() * S, rng() * S, 1 + rng() * 2.5, 1 + rng() * 2.5);
      }
      g.strokeStyle = 'rgba(8,8,9,0.8)';
      g.lineWidth = 1.2;
      for (let i = 0; i < 7; i++) {
        let x = 40 + rng() * (S - 80);
        let y = 40 + rng() * (S - 80);
        g.beginPath();
        g.moveTo(x, y);
        for (let s = 0; s < 7; s++) {
          x = Math.min(S - 10, Math.max(10, x + (rng() - 0.5) * 70));
          y = Math.min(S - 10, Math.max(10, y + (rng() - 0.5) * 70));
          g.lineTo(x, y);
        }
        g.stroke();
      }
    }
  },
  build(b) {
    const c = b.ctx;
    for (const [x, z] of [[-18, -18], [18, -18], [-18, 18], [18, 18]]) {
      b.place(P.lampPost(c), x, z, 0);
      b.light(x, 4.2, z, 0xffb878, 45, 28, { flicker: 0.12 });
    }
    b.scatter(6, (i) => P.car(c, i), { quarter: true });
    b.scatter(14, () => P.crate(c, 1.2 + b.rng() * 0.8), { pad: 1.4 });
    b.scatter(8, () => P.barrier(c), { quarter: true });
    b.scatter(10, () => P.barrel(c), { pad: 1.0 });
  }
};
