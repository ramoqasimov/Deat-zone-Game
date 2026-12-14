import * as P from './props.js';

// Map 3: abandoned hospital yard. Big building, ambulances, gurneys and wheelchairs,
// sickly flickering lights and a pulsing red emergency lamp.
export default {
  id: 'hospital',
  half: 40,
  spawn: { x: 0, z: 0 },
  fog: { color: 0x0b090a, density: 0.03 },
  hemi: { sky: 0x4b4c5e, ground: 0x120e0e, intensity: 0.85 },
  moon: { color: 0x9aa3c8, intensity: 0.75, pos: [-30, 40, 25], disc: 0xc8cee8 },
  wall: { color: 0x26262a, height: 5 },
  ground: {
    base: '#1b1c1e',
    paint(g, rng, S) {
      for (let i = 0; i < 4500; i++) {
        const v = 28 + Math.floor(rng() * 22);
        g.fillStyle = `rgba(${v},${v},${v + 2},${0.25 + rng() * 0.4})`;
        g.fillRect(rng() * S, rng() * S, 1 + rng() * 2.5, 1 + rng() * 2.5);
      }
      g.strokeStyle = 'rgba(8,8,9,0.85)';
      g.lineWidth = 2;
      for (let p = 0; p <= S; p += 128) {
        g.beginPath(); g.moveTo(p, 0); g.lineTo(p, S); g.stroke();
        g.beginPath(); g.moveTo(0, p); g.lineTo(S, p); g.stroke();
      }
      g.strokeStyle = 'rgba(70,10,12,0.5)';
      for (let i = 0; i < 9; i++) {
        g.lineWidth = 3 + rng() * 7;
        g.beginPath();
        let x = rng() * S;
        let y = rng() * S;
        g.moveTo(x, y);
        for (let s = 0; s < 4; s++) {
          x += (rng() - 0.3) * 60;
          y += (rng() - 0.5) * 60;
          g.lineTo(x, y);
        }
        g.stroke();
      }
      g.fillStyle = 'rgba(107,90,28,0.45)';
      g.fillRect(0, S * 0.5 - 3, S, 6);
    }
  },
  build(b) {
    const c = b.ctx;
    const h = b.half;
    // the hospital itself, along the north wall
    const front = P.hospital(c, 34, 9, 7);
    b.place(front, 0, -h + 3.5, 0);
    for (const [x, z] of [[-18, 12], [18, 14], [-6, -22]]) {
      b.place(P.lampPost(c), x, z, 0);
      b.light(x, 4.2, z, 0xc9d98a, 40, 26, { flicker: 0.55 });
    }
    b.light(0, 3.2, -h + 8.5, 0xff2020, 70, 22, { pulse: true });
    b.scatter(3, () => P.ambulance(c), { quarter: true, pad: 2.5, margin: 9 });
    b.scatter(7, () => P.gurney(c), { quarter: true, pad: 1.2 });
    b.scatter(6, () => P.wheelchair(c), { quarter: true, pad: 1.0 });
    b.scatter(3, () => P.dumpster(c), { quarter: true, pad: 1.5 });
    b.scatter(5, () => P.bench(c), { quarter: true, pad: 1.2 });
    b.scatter(5, () => P.fence(c, 4, 0x4a4e52), { quarter: true, pad: 1.2 });
    b.scatter(7, () => P.barrel(c, 0xb08a1a), { pad: 1.0 });
    b.scatter(4, () => P.crate(c, 1.3, 0x4a4a46), { pad: 1.4 });
  }
};
