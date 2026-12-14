import * as THREE from 'three';
import { mulberry32 } from '../core/rng.js';
import { getMap } from '../maps/index.js';
import { chest as makeChest } from '../maps/props.js';
import { TIER_COLORS } from '../config/balance.js';

const GROUND_SIZE = 512;
const GROUND_TILE_METRES = 6;

// The arena. Call `load(mapId)` to build a map; calling it again swaps the map.
// `boxes` are the flat collision rectangles (with a height `top`), `solids` the meshes
// bullets can hit. Both arrays keep the same identity across loads, so other
// systems can hold on to the World object.
export class World {
  constructor(scene, { textures = typeof document !== 'undefined' } = {}) {
    this.scene = scene;
    this.textures = textures;
    this.boxes = [];
    this.solids = [];
    this.lights = [];
    this.flickerMats = [];
    this.chests = [];
    this.chestCount = 0;
    this.half = 40;
    this.spawn = { x: 0, z: 0 };
    this.root = null;
    this.id = null;
    this.time = 0;
  }

  dispose() {
    if (!this.root) return;
    this.scene.remove(this.root);
    this.root.traverse((o) => {
      if (o.isLight && o.shadow && o.shadow.map) o.shadow.map.dispose();
    });
    this.geoCache.forEach((g) => g.dispose());
    this.matCache.forEach((m) => m.dispose());
    this.root.traverse((o) => {
      // chest displays and other things made outside the caches
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    });
    if (this.groundTex) this.groundTex.dispose();
    this.root = null;
    this.boxes.length = 0;
    this.solids.length = 0;
    this.lights.length = 0;
    this.flickerMats.length = 0;
    this.chests.length = 0;
  }

  // `chests` = how many weapon chests to place (1 on easy and normal, 2 on hard)
  load(id, { chests = 1 } = {}) {
    this.dispose();
    const def = getMap(id);
    this.def = def;
    this.id = def.id;
    this.half = def.half;
    this.spawn = def.spawn;
    this.rng = mulberry32(def.id.length * 7919 + def.half * 31);
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.geoCache = new Map();
    this.matCache = new Map();
    this.placed = [];
    this.beamMat = null;

    const scene = this.scene;
    scene.background = new THREE.Color(def.fog.color);
    scene.fog = new THREE.FogExp2(def.fog.color, def.fog.density);

    this.ctx = this.makeContext();
    this.buildLights(def);
    this.buildGround(def);
    this.buildWalls(def);
    const builder = this.makeBuilder();
    def.build(builder);
    this.chestCount = chests;
    this.placeChests(builder, chests);
    return def;
  }

  // ----- helpers handed to prop factories and map builders -----
  makeContext() {
    const world = this;
    return {
      geo(kind, a, b, c, d) {
        const key = [kind, a, b, c, d].join('|');
        let g = world.geoCache.get(key);
        if (!g) {
          if (kind === 'box') g = new THREE.BoxGeometry(a, b, c);
          else if (kind === 'cyl') g = new THREE.CylinderGeometry(a, b, c, d);
          else if (kind === 'cone') g = new THREE.ConeGeometry(a, b, c);
          else g = new THREE.SphereGeometry(a, 10, 8);
          world.geoCache.set(key, g);
        }
        return g;
      },
      mat(color, opts = {}) {
        const key = 's' + color + JSON.stringify(opts);
        let m = world.matCache.get(key);
        if (!m) {
          m = new THREE.MeshStandardMaterial({ color, ...opts });
          world.matCache.set(key, m);
        }
        return m;
      },
      basic(color) {
        const key = 'b' + color;
        let m = world.matCache.get(key);
        if (!m) {
          m = new THREE.MeshBasicMaterial({ color });
          world.matCache.set(key, m);
        }
        return m;
      },
      // a glowing window material that flickers (updated in World.update)
      flickerMat(color) {
        const m = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: 1 });
        world.matCache.set('f' + world.flickerMats.length, m);
        world.flickerMats.push({ mat: m, speed: 5 + world.rng() * 9, phase: world.rng() * 10 });
        return m;
      }
    };
  }

  makeBuilder() {
    const world = this;
    const half = this.half;
    return {
      ctx: this.ctx,
      rng: this.rng,
      half,
      place(prop, x, z, rot = 0) {
        const sideways = rot === 90 || rot === 270;
        const w = sideways ? prop.d : prop.w;
        const d = sideways ? prop.w : prop.d;
        prop.group.position.set(x, 0, z);
        prop.group.rotation.y = (rot * Math.PI) / 180;
        world.root.add(prop.group);
        prop.group.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
            world.solids.push(o);
          }
        });
        const box = { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top: prop.h };
        world.boxes.push(box);
        world.placed.push(box);
        return box;
      },
      // A random free spot for a footprint of w x d (never on the spawn point or on other props).
      findSpot(w, d, { pad = 1.4, margin = 6, clear = 5, minFromSpawn = 0, away = [], awayDist = 0 } = {}) {
        const L = half - margin;
        for (let tries = 0; tries < 120; tries++) {
          const x = (world.rng() * 2 - 1) * L;
          const z = (world.rng() * 2 - 1) * L;
          if (Math.abs(x - world.spawn.x) < w / 2 + clear && Math.abs(z - world.spawn.z) < d / 2 + clear) continue;
          if (minFromSpawn && Math.hypot(x - world.spawn.x, z - world.spawn.z) < minFromSpawn) continue;
          if (away.some((a) => Math.hypot(a.x - x, a.z - z) < awayDist)) continue;
          const clash = world.placed.some(
            (p) => x - w / 2 - pad < p.maxX && x + w / 2 + pad > p.minX && z - d / 2 - pad < p.maxZ && z + d / 2 + pad > p.minZ
          );
          if (!clash) return { x, z };
        }
        return null;
      },
      // Place `count` props at random free spots, never on the spawn point or on each other.
      scatter(count, make, { pad = 1.4, quarter = false, margin = 6, clear = 5 } = {}) {
        let done = 0;
        for (let i = 0; i < count; i++) {
          const prop = make(i);
          const rot = quarter ? [0, 90, 180, 270][Math.floor(world.rng() * 4)] : 0;
          const sideways = rot === 90 || rot === 270;
          const w = sideways ? prop.d : prop.w;
          const d = sideways ? prop.w : prop.d;
          const spot = this.findSpot(w, d, { pad, margin, clear });
          if (spot) {
            this.place(prop, spot.x, spot.z, rot);
            done++;
          }
        }
        return done;
      },
      light(x, y, z, color, intensity, distance, { flicker = 0, pulse = false } = {}) {
        const light = new THREE.PointLight(color, intensity, distance, 2);
        light.position.set(x, y, z);
        world.root.add(light);
        world.lights.push({ light, base: intensity, flicker, pulse, speed: 6 + world.rng() * 8, phase: world.rng() * 10 });
        return light;
      }
    };
  }

  // Weapon chests go in after everything else, so the map layout does not change with difficulty.
  // They are far from the spawn point and, if there are two, far from each other.
  placeChests(builder, count) {
    const taken = [];
    for (let i = 0; i < count; i++) {
      const prop = makeChest(this.ctx);
      const rot = [0, 90, 180, 270][Math.floor(this.rng() * 4)];
      const sideways = rot === 90 || rot === 270;
      const spot = builder.findSpot(sideways ? prop.d : prop.w, sideways ? prop.w : prop.d, {
        pad: 2,
        margin: 8,
        clear: 5,
        minFromSpawn: 11,
        away: taken,
        awayDist: 26
      }) || builder.findSpot(prop.w, prop.d, { pad: 1, margin: 8, clear: 5, minFromSpawn: 8 });
      if (!spot) continue;
      builder.place(prop, spot.x, spot.z, rot);
      taken.push(spot);
      this.chests.push(this.makeChestState(spot, prop));
    }
  }

  // Everything one chest needs: the lid to animate, a tall light beam so it can be found from far
  // away (like the box in Black Ops 2), and the spot above it where the weapon floats.
  makeChestState(spot, prop) {
    if (!this.beamMat) {
      this.beamMat = new THREE.MeshBasicMaterial({
        color: 0xffe2a0, transparent: true, opacity: 0.25, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false
      });
      this.matCache.set('beam', this.beamMat);
    }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.55, 80, 16, 1, true), this.beamMat);
    beam.position.set(spot.x, 40, spot.z);
    beam.frustumCulled = false;
    this.root.add(beam); // not a prop: bullets and movement pass through it
    const glow = new THREE.Mesh(new THREE.CircleGeometry(1.6, 24), this.beamMat);
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(spot.x, 0.06, spot.z);
    this.root.add(glow);

    const display = new THREE.Group();
    display.position.set(spot.x, 1.55, spot.z);
    display.visible = false;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.62, 28),
      new THREE.MeshBasicMaterial({ color: TIER_COLORS.common, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.5;
    display.add(ring);
    this.root.add(display);

    return { x: spot.x, z: spot.z, lid: prop.lid, beam, display, ring, models: {}, shown: null, state: 'idle', t: 0, offerT: 0, weaponId: null };
  }

  buildLights(def) {
    this.root.add(new THREE.HemisphereLight(def.hemi.sky, def.hemi.ground, def.hemi.intensity));
    const moon = new THREE.DirectionalLight(def.moon.color, def.moon.intensity);
    moon.position.set(...def.moon.pos);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    const ext = def.half + 12;
    const sc = moon.shadow.camera;
    sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 5; sc.far = 130;
    moon.shadow.bias = -0.0005;
    moon.shadow.normalBias = 0.04;
    this.root.add(moon);

    // the moon you see in the sky (not affected by fog)
    const disc = new THREE.Mesh(new THREE.CircleGeometry(9, 28), new THREE.MeshBasicMaterial({ color: def.moon.disc, fog: false }));
    const dir = new THREE.Vector3(...def.moon.pos).normalize().multiplyScalar(150);
    disc.position.copy(dir);
    disc.lookAt(0, 0, 0);
    this.root.add(disc);
    this.geoCache.set('moon', disc.geometry);
    this.matCache.set('moon', disc.material);
  }

  buildGround(def) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x8a8d90, roughness: 1, metalness: 0 });
    if (this.textures) {
      const c = document.createElement('canvas');
      c.width = c.height = GROUND_SIZE;
      const g = c.getContext('2d');
      g.fillStyle = def.ground.base;
      g.fillRect(0, 0, GROUND_SIZE, GROUND_SIZE);
      def.ground.paint(g, mulberry32(7), GROUND_SIZE);
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(300 / GROUND_TILE_METRES, 300 / GROUND_TILE_METRES);
      tex.anisotropy = 8;
      tex.colorSpace = THREE.SRGBColorSpace;
      mat.map = tex;
      this.groundTex = tex;
    } else {
      mat.color.set(def.ground.base);
      this.groundTex = null;
    }
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), mat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.root.add(ground);
    this.geoCache.set('ground', ground.geometry);
    this.matCache.set('ground', mat);
  }

  buildWalls(def) {
    const mat = new THREE.MeshStandardMaterial({ color: def.wall.color, roughness: 0.95 });
    this.matCache.set('wall', mat);
    const h = def.wall.height;
    const t = 2;
    const L = this.half;
    const defs = [
      { x: 0, z: -L - t / 2, w: 2 * L + 2 * t, d: t },
      { x: 0, z: L + t / 2, w: 2 * L + 2 * t, d: t },
      { x: -L - t / 2, z: 0, w: t, d: 2 * L },
      { x: L + t / 2, z: 0, w: t, d: 2 * L }
    ];
    for (const d of defs) {
      const geo = new THREE.BoxGeometry(d.w, h, d.d);
      this.geoCache.set('wall' + d.x + d.z, geo);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(d.x, h / 2, d.z);
      m.receiveShadow = true;
      this.root.add(m);
      this.solids.push(m); // bullets stop here; movement is limited by clampToArena
    }
  }

  // Light flicker and pulsing. Called every frame.
  update(dt) {
    this.time += dt;
    const t = this.time;
    if (this.beamMat) this.beamMat.opacity = 0.2 + 0.08 * Math.sin(t * 2.2);
    for (const l of this.lights) {
      const n = Math.sin(t * l.speed + l.phase) * Math.sin(t * l.speed * 2.7 + l.phase * 1.7);
      const v = 0.5 + 0.5 * n; // 0..1
      if (l.pulse) l.light.intensity = l.base * (0.2 + 0.8 * (0.5 + 0.5 * Math.sin(t * 3.2)));
      else l.light.intensity = l.base * (1 - l.flicker * (1 - v));
    }
    for (const f of this.flickerMats) {
      const n = Math.sin(t * f.speed + f.phase) * Math.sin(t * f.speed * 3.1 + f.phase);
      f.mat.emissiveIntensity = n > -0.3 ? 0.5 + 0.5 * n : 0.05;
    }
  }
}
