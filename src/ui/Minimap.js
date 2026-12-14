// Round radar in the corner of the screen. It turns with the player (forward is up) and
// shows zombies, the chest, pickups and nearby props within `range` metres.

export const MINIMAP = { size: 190, range: 35 };

// World position -> position on the minimap, relative to its centre (y points down the screen).
// Forward of the player is up. `dist` is the real distance in metres.
export function worldToMap(x, z, px, pz, yaw, radiusPx, rangeM) {
  const dx = x - px;
  const dz = z - pz;
  const forward = dx * -Math.sin(yaw) + dz * -Math.cos(yaw);
  const right = dx * Math.cos(yaw) + dz * -Math.sin(yaw);
  const scale = radiusPx / rangeM;
  return { x: right * scale, y: -forward * scale, dist: Math.hypot(dx, dz) };
}

const COLORS = {
  walker: '#d0332e',
  runner: '#ff7a2a',
  brute: '#8a0f12',
  ammo: '#d9b440',
  health: '#5fd16b',
  grenade: '#9bb86a',
  molotov: '#ff9a3a',
  chest: '#ffc23a'
};

export class Minimap {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.visible = true;
    this.drawn = { zombies: 0, props: 0, pickups: 0, chests: 0 }; // what the last draw contained (used by tests)
    if (canvas) {
      canvas.width = MINIMAP.size;
      canvas.height = MINIMAP.size;
    }
  }

  toggle() {
    this.visible = !this.visible;
    if (this.canvas) this.canvas.classList.toggle('hidden', !this.visible);
    return this.visible;
  }

  // state: { player, world, zombies (manager), pickups, time }
  update(state) {
    const c = this.ctx;
    this.drawn = { zombies: 0, props: 0, pickups: 0, chests: 0 };
    if (!c || !this.visible) return;
    const S = MINIMAP.size;
    const R = S / 2;
    const range = MINIMAP.range;
    const { player, world } = state;
    const px = player.pos.x;
    const pz = player.pos.z;
    const yaw = player.yaw;
    const to = (x, z) => worldToMap(x, z, px, pz, yaw, R - 4, range);

    c.save();
    c.clearRect(0, 0, S, S);
    c.translate(R, R);
    c.beginPath();
    c.arc(0, 0, R - 2, 0, Math.PI * 2);
    c.clip();
    c.fillStyle = 'rgba(10,12,14,0.78)';
    c.fillRect(-R, -R, S, S);

    // range rings
    c.strokeStyle = 'rgba(120,125,130,0.22)';
    c.lineWidth = 1;
    for (const f of [1 / 3, 2 / 3]) {
      c.beginPath();
      c.arc(0, 0, (R - 4) * f, 0, Math.PI * 2);
      c.stroke();
    }

    // arena edge
    const h = world.half;
    const corners = [[-h, -h], [h, -h], [h, h], [-h, h]].map(([x, z]) => to(x, z));
    c.strokeStyle = 'rgba(200,205,210,0.5)';
    c.lineWidth = 2;
    c.beginPath();
    corners.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
    c.closePath();
    c.stroke();

    // props (only those near enough to matter)
    for (const b of world.boxes) {
      const cx = (b.minX + b.maxX) / 2;
      const cz = (b.minZ + b.maxZ) / 2;
      const reach = Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) / 2;
      if (Math.hypot(cx - px, cz - pz) > range + reach) continue;
      this.drawn.props++;
      const q = [[b.minX, b.minZ], [b.maxX, b.minZ], [b.maxX, b.maxZ], [b.minX, b.maxZ]].map(([x, z]) => to(x, z));
      c.fillStyle = b.top !== undefined && b.top < 1.4 ? 'rgba(110,115,120,0.45)' : 'rgba(150,156,162,0.6)';
      c.beginPath();
      q.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
      c.closePath();
      c.fill();
    }

    // chests and pickups
    for (const ch of world.chests || []) {
      const p = to(ch.x, ch.z);
      if (p.dist > range) continue;
      this.drawn.chests++;
      c.fillStyle = COLORS.chest;
      c.fillRect(p.x - 4, p.y - 4, 8, 8);
    }
    if (state.pickups) {
      for (const it of state.pickups.items) {
        if (!it.active) continue;
        const p = to(it.x, it.z);
        if (p.dist > range) continue;
        this.drawn.pickups++;
        c.fillStyle = COLORS[it.type] || '#ccc';
        c.beginPath();
        c.arc(p.x, p.y, 3, 0, Math.PI * 2);
        c.fill();
      }
    }

    // zombies: red dots, big dark ones are brutes, runners are orange and pulse
    const t = state.time || 0;
    for (const z of state.zombies.pool) {
      if (z.state !== 'chasing') continue;
      const p = to(z.x, z.z);
      if (p.dist > range) continue;
      this.drawn.zombies++;
      const r = z.typeKey === 'brute' ? 6 : z.typeKey === 'runner' ? 3.5 : 4;
      c.fillStyle = COLORS[z.typeKey] || COLORS.walker;
      c.beginPath();
      c.arc(p.x, p.y, r, 0, Math.PI * 2);
      c.fill();
      if (z.typeKey === 'brute') {
        c.strokeStyle = '#ff5a4a';
        c.lineWidth = 1.5;
        c.stroke();
      } else if (z.typeKey === 'runner') {
        c.strokeStyle = `rgba(255,170,60,${0.4 + 0.4 * Math.sin(t * 10)})`;
        c.lineWidth = 1;
        c.beginPath();
        c.arc(p.x, p.y, r + 2.5, 0, Math.PI * 2);
        c.stroke();
      }
    }

    // you: an arrow pointing up
    c.fillStyle = '#e8e4dc';
    c.beginPath();
    c.moveTo(0, -8);
    c.lineTo(5.5, 6);
    c.lineTo(0, 3);
    c.lineTo(-5.5, 6);
    c.closePath();
    c.fill();

    // north marker on the rim
    const n = to(px, pz - 1000);
    const len = Math.hypot(n.x, n.y) || 1;
    c.fillStyle = '#a3262a';
    c.font = 'bold 13px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('N', (n.x / len) * (R - 12), (n.y / len) * (R - 12));
    c.restore();

    // outer ring
    c.save();
    c.strokeStyle = '#2a2d30';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(R, R, R - 1.5, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }
}
