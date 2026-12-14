// Circles (players, zombies) against axis-aligned boxes on the ground plane.
// A box may have a `top` (height in metres). A player whose feet are at or above
// the top can walk over it; without `top` the box is infinitely tall.

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const STEP = 0.12; // small ledges the player can step onto

// Pushes `pos` ({x, z}) out of every box so a circle of radius r does not overlap them.
export function resolveCircleAABB(pos, r, boxes, feetY = 0) {
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (b.top !== undefined && feetY + STEP >= b.top) continue; // standing above it
      const cx = clamp(pos.x, b.minX, b.maxX);
      const cz = clamp(pos.z, b.minZ, b.maxZ);
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        const push = (r - d) / d;
        pos.x += dx * push;
        pos.z += dz * push;
      } else {
        // centre is inside the box: leave through the closest side
        const left = pos.x - b.minX;
        const right = b.maxX - pos.x;
        const near = pos.z - b.minZ;
        const far = b.maxZ - pos.z;
        const m = Math.min(left, right, near, far);
        if (m === left) pos.x = b.minX - r;
        else if (m === right) pos.x = b.maxX + r;
        else if (m === near) pos.z = b.minZ - r;
        else pos.z = b.maxZ + r;
      }
    }
  }
}

// Height of the highest box top the player can stand on at this spot (0 = ground).
export function supportHeight(pos, boxes, feetY, margin = 0.25) {
  let h = 0;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.top === undefined || b.top > feetY + STEP) continue;
    if (pos.x >= b.minX - margin && pos.x <= b.maxX + margin && pos.z >= b.minZ - margin && pos.z <= b.maxZ + margin) {
      if (b.top > h) h = b.top;
    }
  }
  return h;
}

export function clampToArena(pos, r, half) {
  const lim = half - r;
  pos.x = clamp(pos.x, -lim, lim);
  pos.z = clamp(pos.z, -lim, lim);
}
