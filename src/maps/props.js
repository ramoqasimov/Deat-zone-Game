import * as THREE from 'three';

// Prop factories. Every factory returns { group, w, d, h }:
// the model plus its footprint (width, depth) and height, used for collision and jumping.
// `ctx` comes from World and caches materials and geometry so props share them.

const box = (ctx, w, h, d, mat, x = 0, y = h / 2, z = 0) => {
  const m = new THREE.Mesh(ctx.geo('box', w, h, d), mat);
  m.position.set(x, y, z);
  return m;
};
const cyl = (ctx, rTop, rBot, h, seg, mat, x = 0, y = h / 2, z = 0) => {
  const m = new THREE.Mesh(ctx.geo('cyl', rTop, rBot, h, seg), mat);
  m.position.set(x, y, z);
  return m;
};
const pack = (group, w, d, h) => ({ group, w, d, h });

// ---------- shared ----------
export function car(ctx, i = 0) {
  const colors = [0x3b4047, 0x4a2a28, 0x2f3a2f, 0x4b4b44];
  const g = new THREE.Group();
  const body = box(ctx, 4.2, 0.85, 1.9, ctx.mat(colors[i % colors.length], { roughness: 0.7, metalness: 0.4 }), 0, 0.65);
  const cabin = box(ctx, 2.1, 0.7, 1.7, ctx.mat(0x0c0e10, { roughness: 0.3, metalness: 0.6 }), -0.2, 1.35);
  g.add(body, cabin);
  const tyre = ctx.mat(0x0a0a0a, { roughness: 1 });
  for (const sx of [-1.4, 1.4]) {
    for (const sz of [-0.95, 0.95]) {
      const w = cyl(ctx, 0.35, 0.35, 0.25, 10, tyre, sx, 0.35, sz);
      w.rotation.x = Math.PI / 2;
      g.add(w);
    }
  }
  return pack(g, 4.2, 1.9, 1.7);
}

export function crate(ctx, s = 1.3, color = 0x5a4a32) {
  const g = new THREE.Group();
  g.add(box(ctx, s, s, s, ctx.mat(color, { roughness: 0.9 })));
  return pack(g, s, s, s);
}

export function barrier(ctx) {
  const g = new THREE.Group();
  g.add(box(ctx, 3, 1, 0.7, ctx.mat(0x6d6e6b, { roughness: 0.95 })));
  return pack(g, 3, 0.7, 1);
}

export function barrel(ctx, color = 0x7a2622) {
  const g = new THREE.Group();
  g.add(cyl(ctx, 0.45, 0.45, 1.1, 14, ctx.mat(color, { roughness: 0.6, metalness: 0.3 }), 0, 0.55));
  return pack(g, 0.9, 0.9, 1.1);
}

export function lampPost(ctx) {
  const g = new THREE.Group();
  g.add(cyl(ctx, 0.1, 0.14, 4.4, 8, ctx.mat(0x202224, { roughness: 0.8 }), 0, 2.2));
  g.add(box(ctx, 0.4, 0.15, 0.4, ctx.basic(0xffd9a8), 0, 4.45));
  return pack(g, 0.6, 0.6, 4.4);
}

// ---------- graveyard ----------
export function tombstone(ctx, variant = 0) {
  const g = new THREE.Group();
  const stone = ctx.mat(variant % 2 ? 0x585c5a : 0x6b6e6a, { roughness: 1 });
  if (variant % 3 === 2) {
    // cross
    g.add(box(ctx, 0.28, 1.5, 0.22, stone, 0, 0.75));
    g.add(box(ctx, 0.85, 0.26, 0.22, stone, 0, 1.1));
    return pack(g, 0.9, 0.3, 1.5);
  }
  const h = 0.85 + (variant % 4) * 0.12;
  g.add(box(ctx, 0.7, h, 0.2, stone, 0, h / 2));
  const arch = cyl(ctx, 0.35, 0.35, 0.2, 12, stone, 0, h);
  arch.rotation.x = Math.PI / 2;
  g.add(arch);
  return pack(g, 0.8, 0.4, h + 0.35);
}

export function crypt(ctx) {
  const g = new THREE.Group();
  const stone = ctx.mat(0x4e5250, { roughness: 1 });
  g.add(box(ctx, 4.4, 3, 3.6, stone));
  const roof = new THREE.Mesh(ctx.geo('cone', 3.4, 1.6, 4), ctx.mat(0x2f3331, { roughness: 1 }));
  roof.position.y = 3.8;
  roof.rotation.y = Math.PI / 4;
  g.add(roof);
  g.add(box(ctx, 1.2, 2.1, 0.1, ctx.mat(0x050606, { roughness: 1 }), 0, 1.05, 1.85));
  g.add(box(ctx, 0.35, 3, 0.35, stone, -1.1, 1.5, 1.9), box(ctx, 0.35, 3, 0.35, stone, 1.1, 1.5, 1.9));
  return pack(g, 4.4, 3.6, 4.6);
}

export function deadTree(ctx) {
  const g = new THREE.Group();
  const bark = ctx.mat(0x1a1411, { roughness: 1 });
  g.add(cyl(ctx, 0.18, 0.38, 5, 7, bark, 0, 2.5));
  const angles = [0.6, 2.2, 3.8, 5.2];
  angles.forEach((a, i) => {
    const b = box(ctx, 0.12, 1.8, 0.12, bark, Math.cos(a) * 0.55, 3.4 + i * 0.35, Math.sin(a) * 0.55);
    b.rotation.z = Math.cos(a) * 0.9;
    b.rotation.x = -Math.sin(a) * 0.9;
    g.add(b);
  });
  return pack(g, 0.8, 0.8, 5);
}

export function coffin(ctx) {
  const g = new THREE.Group();
  g.add(box(ctx, 0.75, 0.5, 2.0, ctx.mat(0x2a1c14, { roughness: 0.8 })));
  g.add(box(ctx, 0.55, 0.04, 1.8, ctx.mat(0x3a2619, { roughness: 0.8 }), 0, 0.52));
  return pack(g, 0.8, 2.0, 0.55);
}

export function fence(ctx, len = 4, color = 0x1c1e20) {
  const g = new THREE.Group();
  const iron = ctx.mat(color, { roughness: 0.6, metalness: 0.6 });
  g.add(box(ctx, len, 0.06, 0.06, iron, 0, 0.3), box(ctx, len, 0.06, 0.06, iron, 0, 1.3));
  const n = Math.round(len / 0.4);
  for (let i = 0; i <= n; i++) g.add(box(ctx, 0.05, 1.5, 0.05, iron, -len / 2 + (i * len) / n, 0.75));
  return pack(g, len, 0.2, 1.5);
}

export function angel(ctx) {
  const g = new THREE.Group();
  const pale = ctx.mat(0x8a8f8c, { roughness: 0.9, emissive: 0x1a2220 });
  g.add(box(ctx, 1.2, 1.1, 1.2, ctx.mat(0x4a4e4c, { roughness: 1 })));
  g.add(cyl(ctx, 0.2, 0.34, 1.4, 8, pale, 0, 1.8));
  const head = new THREE.Mesh(ctx.geo('sphere', 0.2), pale);
  head.position.y = 2.65;
  g.add(head);
  for (const s of [-1, 1]) {
    const wing = box(ctx, 0.08, 1.3, 0.7, pale, s * 0.45, 2.0, -0.25);
    wing.rotation.z = s * 0.35;
    g.add(wing);
  }
  return pack(g, 1.2, 1.2, 3.0);
}

export function lantern(ctx) {
  const g = new THREE.Group();
  g.add(cyl(ctx, 0.06, 0.09, 3.2, 6, ctx.mat(0x151617, { roughness: 0.7, metalness: 0.5 }), 0, 1.6));
  g.add(box(ctx, 0.3, 0.38, 0.3, ctx.basic(0x9dffb4), 0, 3.35));
  return pack(g, 0.5, 0.5, 3.2);
}

// ---------- hospital ----------
export function ambulance(ctx) {
  const g = new THREE.Group();
  const white = ctx.mat(0xa9adb0, { roughness: 0.6, metalness: 0.2 });
  g.add(box(ctx, 5.2, 2.1, 2.2, white, 0, 1.35));
  g.add(box(ctx, 1.5, 1.4, 2.1, white, 3.2, 1.0));
  g.add(box(ctx, 5.22, 0.25, 2.22, ctx.mat(0x7a1a1a, { roughness: 0.6, emissive: 0x2a0606 }), 0, 1.0));
  g.add(box(ctx, 0.9, 0.9, 0.05, ctx.mat(0x8a0f0f, { emissive: 0x500808 }), -0.8, 1.9, 1.12));
  g.add(box(ctx, 0.9, 0.9, 0.05, ctx.mat(0x8a0f0f, { emissive: 0x500808 }), -0.8, 1.9, -1.12));
  g.add(box(ctx, 1.3, 0.55, 2.0, ctx.mat(0x08090a, { roughness: 0.2, metalness: 0.6 }), 3.3, 1.45));
  const tyre = ctx.mat(0x0a0a0a, { roughness: 1 });
  for (const sx of [-1.6, 2.6]) for (const sz of [-1.0, 1.0]) {
    const w = cyl(ctx, 0.4, 0.4, 0.3, 10, tyre, sx, 0.4, sz);
    w.rotation.x = Math.PI / 2;
    g.add(w);
  }
  return pack(g, 6.0, 2.2, 2.4);
}

export function gurney(ctx) {
  const g = new THREE.Group();
  const steel = ctx.mat(0x7c8286, { roughness: 0.4, metalness: 0.7 });
  g.add(box(ctx, 0.7, 0.06, 1.8, steel, 0, 0.78));
  g.add(box(ctx, 0.75, 0.12, 1.9, ctx.mat(0xb9b6ac, { roughness: 1 }), 0, 0.88));
  g.add(box(ctx, 0.4, 0.02, 0.55, ctx.mat(0x4a0b0d, { roughness: 1 }), 0.05, 0.95, 0.2));
  for (const sx of [-0.3, 0.3]) for (const sz of [-0.8, 0.8]) g.add(cyl(ctx, 0.03, 0.03, 0.78, 5, steel, sx, 0.39, sz));
  return pack(g, 0.8, 1.95, 1.0);
}

export function dumpster(ctx) {
  const g = new THREE.Group();
  g.add(box(ctx, 2.0, 1.1, 1.0, ctx.mat(0x233326, { roughness: 0.8, metalness: 0.2 }), 0, 0.6));
  const lid = box(ctx, 2.05, 0.08, 1.05, ctx.mat(0x1b261d, { roughness: 0.8 }), 0, 1.18);
  lid.rotation.z = 0.05;
  g.add(lid);
  return pack(g, 2.0, 1.0, 1.2);
}

export function wheelchair(ctx) {
  const g = new THREE.Group();
  const steel = ctx.mat(0x23262a, { roughness: 0.5, metalness: 0.7 });
  g.add(box(ctx, 0.5, 0.08, 0.5, steel, 0, 0.5));
  g.add(box(ctx, 0.5, 0.6, 0.06, steel, 0, 0.82, -0.22));
  for (const s of [-1, 1]) {
    const w = cyl(ctx, 0.3, 0.3, 0.04, 12, steel, s * 0.3, 0.3);
    w.rotation.z = Math.PI / 2;
    g.add(w);
    const f = cyl(ctx, 0.1, 0.1, 0.04, 8, steel, s * 0.25, 0.1, 0.3);
    f.rotation.z = Math.PI / 2;
    g.add(f);
  }
  return pack(g, 0.7, 0.9, 0.95);
}

export function bench(ctx) {
  const g = new THREE.Group();
  const wood = ctx.mat(0x3a3028, { roughness: 1 });
  g.add(box(ctx, 1.8, 0.1, 0.55, wood, 0, 0.45));
  g.add(box(ctx, 0.1, 0.45, 0.5, wood, -0.8, 0.22), box(ctx, 0.1, 0.45, 0.5, wood, 0.8, 0.22));
  return pack(g, 1.8, 0.6, 0.55);
}

// Big hospital front: windows (some flicker), double door and a red cross sign.
export function hospital(ctx, w = 34, h = 9, d = 7) {
  const g = new THREE.Group();
  g.add(box(ctx, w, h, d, ctx.mat(0x3b3537, { roughness: 1 })));
  const dark = ctx.mat(0x08090b, { roughness: 0.4 });
  const cols = Math.floor(w / 4);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < cols; c++) {
      const x = -w / 2 + 2 + c * 4;
      if (Math.abs(x) < 2.2) continue;
      const lit = (r * 7 + c * 3) % 5 === 0;
      const mat = lit ? ctx.flickerMat(0xd9c37a) : dark;
      g.add(box(ctx, 1.4, 1.6, 0.1, mat, x, 3.0 + r * 3.2, d / 2 + 0.03));
    }
  }
  g.add(box(ctx, 3.2, 2.5, 0.2, ctx.mat(0x0c0d0e, { roughness: 0.6 }), 0, 1.25, d / 2 + 0.05));
  g.add(box(ctx, 2.2, 2.2, 0.15, ctx.mat(0x7a0c0c, { emissive: 0x5a0808 }), 0, 6.4, d / 2 + 0.06));
  g.add(box(ctx, 1.4, 0.4, 0.2, ctx.basic(0xe8e4dc), 0, 6.4, d / 2 + 0.1));
  g.add(box(ctx, 0.4, 1.4, 0.2, ctx.basic(0xe8e4dc), 0, 6.4, d / 2 + 0.1));
  return pack(g, w, d, h);
}

// ---------- weapon chest ----------
// Wooden chest with metal bands and a glowing amber lock so it can be found in the dark.
// `lid` is the pivot the opening animation rotates.
export function chest(ctx) {
  const g = new THREE.Group();
  const wood = ctx.mat(0x4a2f1a, { roughness: 0.85 });
  const iron = ctx.mat(0x1a1c1e, { roughness: 0.5, metalness: 0.7 });
  const glow = ctx.mat(0x3a2204, { emissive: 0xffa21a, emissiveIntensity: 1.4, roughness: 0.4 });
  g.add(box(ctx, 1.2, 0.5, 0.75, wood, 0, 0.25));
  g.add(box(ctx, 1.24, 0.5, 0.06, iron, 0, 0.25, 0.3), box(ctx, 1.24, 0.5, 0.06, iron, 0, 0.25, -0.3));
  g.add(box(ctx, 0.5, 0.04, 0.6, glow, 0, 0.5)); // glowing inside, visible when the lid opens
  const lid = new THREE.Group();
  lid.position.set(0, 0.5, -0.375); // hinge at the back edge
  lid.add(box(ctx, 1.2, 0.28, 0.75, wood, 0, 0.14, 0.375));
  lid.add(box(ctx, 1.24, 0.3, 0.06, iron, 0, 0.14, 0.12), box(ctx, 1.24, 0.3, 0.06, iron, 0, 0.14, 0.64));
  lid.add(box(ctx, 0.16, 0.2, 0.05, glow, 0, 0.1, 0.77));
  g.add(lid);
  const out = pack(g, 1.2, 0.75, 0.85);
  out.lid = lid;
  return out;
}
