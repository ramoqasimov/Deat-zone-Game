import * as THREE from 'three';

// Builds the 3D model of a weapon from its config (class + `look`).
// Used for the first-person model (with arms) and for the weapon shown floating above a chest.
// The model points along -z, the muzzle is at z = muzzleZ.
// Returns { group, base, ads, muzzleZ }: base = resting position in the first-person view,
// ads = position while aiming.
export function buildGunModel(cfg, { arms = true } = {}) {
    const look = cfg.look || {};
    const len = look.len ?? 1;
    const thick = look.thick ?? 1;
    const body = new THREE.MeshStandardMaterial({ color: look.color ?? 0x1b1d1f, roughness: 0.55, metalness: 0.6 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1b1d1f, roughness: 0.55, metalness: 0.6 });
    const grey = new THREE.MeshStandardMaterial({ color: 0x3a3e42, roughness: 0.6, metalness: 0.5 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 0.8 });
    const sleeve = new THREE.MeshStandardMaterial({ color: 0x4a5a36, roughness: 1 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x0b1418, roughness: 0.2, metalness: 0.8 });
    const gun = new THREE.Group();
    const box = (w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      gun.add(m);
      return m;
    };
    const tube = (r, l, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 10), mat);
      m.rotation.x = Math.PI / 2;
      m.position.set(x, y, z);
      gun.add(m);
      return m;
    };

    let muzzleZ;
    let base;
    let ads;
    switch (cfg.class) {
      case 'pistol': {
        box(0.05, 0.065, 0.24 * len, grey, 0, 0, -0.03 - (len - 1) * 0.06);
        box(0.04, 0.05, 0.2, body, 0, -0.045, -0.02);
        box(0.045, 0.11, 0.06, body, 0, -0.1, 0.07).rotation.x = 0.25;
        box(0.012, 0.02, 0.02, grey, 0, 0.04, -0.14 - (len - 1) * 0.12);
        if (look.cylinder) tube(0.034, 0.07, grey, 0, -0.005, -0.02);
        muzzleZ = -0.16 - (len - 1) * 0.12;
        base = new THREE.Vector3(0.16, -0.17, -0.34);
        ads = new THREE.Vector3(0, -0.095, -0.26);
        break;
      }
      case 'rifle': {
        const barrel = 0.34 * len;
        box(0.07 * thick, 0.1 * thick, 0.46, body, 0, 0, 0);
        box(0.035, 0.035, barrel, grey, 0, 0.012, -0.21 - barrel / 2);
        box(0.05 * thick, 0.07, 0.16, dark, 0, -0.005, -0.2);
        box(0.055 * thick, 0.13, 0.07, grey, 0, -0.1, 0.02);
        box(0.06, 0.09, 0.22, dark, 0, -0.01, 0.3);
        box(0.02, 0.03, 0.03, grey, 0, 0.065, -0.21 - barrel);
        if (look.scope) {
          tube(0.028, 0.16, grey, 0, 0.09, -0.04);
          box(0.04, 0.04, 0.02, glass, 0, 0.09, -0.12);
        }
        muzzleZ = -0.22 - barrel;
        base = new THREE.Vector3(0.2, -0.2, -0.42);
        ads = new THREE.Vector3(0, -0.118, -0.3);
        break;
      }
      case 'shotgun': {
        box(0.07, 0.11, 0.32, body, 0, 0, 0);
        if (look.double) {
          box(0.03, 0.035, 0.62, grey, -0.022, 0.02, -0.46);
          box(0.03, 0.035, 0.62, grey, 0.022, 0.02, -0.46);
        } else {
          box(0.04, 0.04, 0.62, grey, 0, 0.02, -0.46);
          box(0.035, 0.035, 0.5, grey, 0, -0.035, -0.4);
        }
        box(0.065, 0.06, 0.2, wood, 0, -0.04, -0.3);
        box(0.06, 0.1, 0.3, wood, 0, -0.02, 0.28);
        if (look.drum) tube(0.07, 0.08, dark, 0, -0.1, -0.05);
        box(0.015, 0.025, 0.025, grey, 0, 0.05, -0.76);
        muzzleZ = -0.78;
        base = new THREE.Vector3(0.2, -0.21, -0.4);
        ads = new THREE.Vector3(0, -0.125, -0.28);
        break;
      }
      case 'sniper': {
        const barrel = 0.6 * len;
        box(0.07 * thick, 0.1 * thick, 0.5, body, 0, 0, 0);
        box(0.032, 0.032, barrel, grey, 0, 0.012, -0.25 - barrel / 2);
        box(0.06, 0.1, 0.3, wood, 0, -0.02, 0.34);
        tube(0.035 * thick, 0.3, dark, 0, 0.095, -0.05); // scope
        tube(0.045 * thick, 0.03, glass, 0, 0.095, -0.2);
        box(0.015, 0.03, 0.12, grey, 0.045, -0.06, -0.55 * len); // bipod arm
        if (look.mag2) box(0.05, 0.13, 0.07, grey, 0, -0.1, 0.02);
        muzzleZ = -0.26 - barrel;
        base = new THREE.Vector3(0.2, -0.21, -0.4);
        ads = new THREE.Vector3(0, -0.12, -0.25);
        break;
      }
      case 'lmg': {
        const barrel = 0.45 * len;
        box(0.09 * thick, 0.12 * thick, 0.5, body, 0, 0, 0);
        box(0.04 * thick, 0.04 * thick, barrel, grey, 0, 0.02, -0.25 - barrel / 2);
        box(0.06 * thick, 0.08, 0.2, dark, 0, -0.01, -0.3);
        if (look.drum) tube(0.09 * thick, 0.12, dark, 0, -0.14, 0.03).rotation.z = Math.PI / 2;
        else box(0.1, 0.15, 0.14, dark, 0, -0.14, 0.03);
        box(0.07, 0.1, 0.26, dark, 0, -0.01, 0.34);
        box(0.012, 0.1, 0.012, grey, -0.04, -0.07, -0.55).rotation.z = 0.5; // bipod
        box(0.012, 0.1, 0.012, grey, 0.04, -0.07, -0.55).rotation.z = -0.5;
        if (look.rotary) {
          for (let i = 0; i < 4; i++) {
            const a = (i / 4) * Math.PI * 2;
            tube(0.012, barrel, grey, Math.cos(a) * 0.03, 0.02 + Math.sin(a) * 0.03, -0.25 - barrel / 2);
          }
        }
        muzzleZ = -0.26 - barrel;
        base = new THREE.Vector3(0.21, -0.22, -0.42);
        ads = new THREE.Vector3(0, -0.135, -0.32);
        break;
      }
      default: { // 'smg'
        const barrel = 0.15 * len;
        const make = (ox) => {
          box(0.06, 0.09, 0.3, body, ox, 0, 0);
          box(0.03, 0.03, barrel, grey, ox, 0.01, -0.15 - barrel / 2);
          box(0.04, 0.18, 0.05, dark, ox, -0.13, -0.02);
          box(0.045, 0.1, 0.06, dark, ox, -0.09, 0.1).rotation.x = 0.2;
          box(0.03, 0.04, 0.2, grey, ox, 0.0, 0.25);
        };
        make(look.twin ? -0.07 : 0);
        if (look.twin) make(0.07);
        muzzleZ = -0.17 - barrel;
        base = new THREE.Vector3(0.19, -0.19, -0.38);
        ads = new THREE.Vector3(0, -0.11, -0.28);
      }
    }
    if (arms) {
      const arm1 = box(0.13, 0.13, 0.42, sleeve, 0.1, -0.13, 0.14);
      arm1.rotation.y = 0.15;
      const arm2 = box(0.11, 0.11, 0.34, sleeve, -0.06, -0.12, -0.2);
      arm2.rotation.y = -0.2;
    }

  return { group: gun, base, ads, muzzleZ };
}
