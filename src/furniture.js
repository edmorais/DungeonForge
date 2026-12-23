import * as THREE from 'three';
import { CELL, WALL_T, mulberry } from './config.js';
import { G, add, BX, CY, SP, TO } from './geom.js';
import { RB, LOFT, SHEET, shape, facet } from './sculpt.js';

// The everyday furniture, modelled at real size for 5 ft squares: turned legs, aprons and
// stretchers, not plain boxes. Every piece's back is -z, as elsewhere.
const H = CELL / 2;
const PI = Math.PI;

// a turned leg from the floor up to height h: foot, shaft with a swell, square block at the top
function leg(g, x, z, h, m = 'darkWood', r = 0.11) {
  const rows = [[0.8, 0], [1.05, 0.03], [0.95, 0.09], [0.6, 0.13], [0.72, 0.17], [1.15, 0.3], [1.28, 0.42], [1.0, 0.55], [0.7, 0.64], [1.1, 0.68], [1.1, 0.71], [0.75, 0.74], [0.75, 0.78]];
  add(g, LOFT(rows.map(([q, t]) => [x, t * h, z, q * r]), 10, 1), m);
  add(g, RB(r * 2.3, h * 0.24, r * 2.3), m, x, h * 0.88, z);
}

// a long table for w squares: a plank top with battened ends on four legs, an apron and a stretcher
export function table(w = 2) {
  const g = G();
  const L = w * CELL - 1.4, D = 3.4, y = 2.6;
  for (let k = 0; k < 5; k++) add(g, RB(L, 0.2, D / 5 - 0.012, 0.025), 'wood', 0, y, (k - 2) * D / 5);
  for (const s of [-1, 1]) add(g, RB(0.3, 0.24, D + 0.06), 'darkWood', s * (L / 2 - 0.12), y, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) leg(g, sx * (L / 2 - 0.5), sz * (D / 2 - 0.4), y - 0.1, 'darkWood', 0.14);
  for (const sz of [-1, 1]) add(g, RB(L - 1.3, 0.34, 0.1), 'darkWood', 0, y - 0.3, sz * (D / 2 - 0.4));
  for (const sx of [-1, 1]) add(g, RB(0.1, 0.34, D - 1.1), 'darkWood', sx * (L / 2 - 0.5), y - 0.3, 0);
  add(g, RB(L - 1.2, 0.16, 0.2), 'darkWood', 0, 0.55, 0);
  for (const sx of [-1, 1]) add(g, RB(0.2, 0.16, D - 1.0), 'darkWood', sx * (L / 2 - 0.5), 0.55, 0);
  return g;
}

export function roundTable() {
  const g = G();
  // a top of planks sawn round, in a moulded rim
  add(g, LOFT([[0, 2.48, 0, 1.72], [0, 2.51, 0, 1.88], [0, 2.58, 0, 1.94], [0, 2.66, 0, 1.92], [0, 2.69, 0, 1.84], [0, 2.69, 0, 1.7]], 34, 1), 'darkWood');
  add(g, CY(1.78, 1.78, 0.05, 34), 'wood', 0, 2.695, 0);
  for (let k = -2; k <= 2; k++) add(g, RB(0.022, 0.02, 2 * Math.sqrt(1.76 ** 2 - (k * 0.6) ** 2), 0.006), 'darkWood', k * 0.6, 2.72, 0);
  add(g, LOFT([[0, 0.5, 0, 0.3], [0, 0.72, 0, 0.36], [0, 0.85, 0, 0.2], [0, 1.0, 0, 0.18], [0, 1.4, 0, 0.36], [0, 1.65, 0, 0.36], [0, 1.95, 0, 0.18], [0, 2.1, 0, 0.17], [0, 2.2, 0, 0.27], [0, 2.32, 0, 0.55], [0, 2.5, 0, 0.62]], 16, 2), 'darkWood');
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * PI * 2, s = Math.sin(a), c = Math.cos(a);
    add(g, LOFT([[s * 0.2, 0.62, c * 0.2, 0.13, 0.2], [s * 0.7, 0.62, c * 0.7, 0.13, 0.15], [s * 1.15, 0.26, c * 1.15, 0.12, 0.12], [s * 1.4, 0.13, c * 1.4, 0.15, 0.12], [s * 1.56, 0.12, c * 1.56, 0.08, 0.07]], 10, 3, [c, 0, -s]), 'darkWood');
  }
  return g;
}

// a high-backed chair with a cushion
export function chair() {
  const g = G();
  const sh = 1.55; // seat height
  add(g, RB(1.5, 0.14, 1.45), 'wood', 0, sh, 0.05);
  add(g, shape(new THREE.BoxGeometry(1.25, 0.24, 1.18, 8, 3, 8), (v) => { const e = Math.max(Math.abs(v.x) / 0.625, Math.abs(v.z) / 0.59); v.y *= 1 - 0.5 * e ** 6; }), 'redCloth', 0, sh + 0.16, 0.08);
  for (const sx of [-1, 1]) leg(g, sx * 0.62, 0.62, sh - 0.07, 'darkWood', 0.08);
  for (const sx of [-1, 1]) {
    add(g, RB(0.17, sh + 2.1, 0.17), 'darkWood', sx * 0.62, (sh + 2.1) / 2, -0.58);
    add(g, SP(0.13, 8, 6), 'darkWood', sx * 0.62, sh + 2.2, -0.58);
    add(g, RB(0.08, 0.12, 1.1), 'darkWood', sx * 0.62, 0.55, 0.02);
  }
  add(g, RB(1.1, 0.12, 0.08), 'darkWood', 0, 0.55, 0.62);
  add(g, LOFT([[-0.58, sh + 1.68, -0.58, 0.05, 0.17], [0, sh + 1.8, -0.58, 0.05, 0.3], [0.58, sh + 1.68, -0.58, 0.05, 0.17]], 8, 4), 'wood');
  for (const x of [-0.3, 0, 0.3]) add(g, RB(0.16, 1.0, 0.07), 'wood', x, sh + 1.0, -0.58);
  add(g, RB(1.14, 0.16, 0.09), 'wood', 0, sh + 0.42, -0.58);
  return g;
}

// a trestle bench for two squares
export function bench() {
  const g = G();
  const L = 2 * CELL - 2.4;
  for (const z of [-0.33, 0.33]) add(g, RB(L, 0.2, 0.64, 0.035), 'wood', 0, 1.6, z);
  for (const s of [-1, 1]) {
    const x = s * (L / 2 - 0.9);
    add(g, RB(0.22, 1.4, 1.1), 'darkWood', x, 0.8, 0);
    add(g, RB(0.3, 0.16, 1.4), 'darkWood', x, 0.08, 0);
    add(g, RB(0.9, 0.14, 0.14), 'darkWood', x - s * 0.4, 1.1, 0, 0, 0, s * 0.7);
  }
  add(g, RB(L - 1.8, 0.16, 0.2), 'darkWood', 0, 0.75, 0);
  return g;
}

// a bed for one square by two: posts, a panelled headboard, mattress, pillow and a folded blanket
export function bed() {
  const g = G();
  const W = 3.6, L = 7.0;
  for (const s of [-1, 1]) add(g, RB(0.18, 0.5, L, 0.04), 'darkWood', s * (W / 2 - 0.08), 1.0, 0);
  add(g, RB(W - 0.3, 0.2, L - 0.3, 0.03), 'darkWood', 0, 0.95, 0);
  // a mattress that sags a little, a plump pillow, a blanket that hangs in folds at the sides
  add(g, shape(new THREE.BoxGeometry(W - 0.34, 0.55, L - 0.45, 6, 2, 8), (v) => { const e = Math.max(Math.abs(v.x) / (W / 2 - 0.17), Math.abs(v.z) / (L / 2 - 0.22)); v.y *= 1 - 0.32 * e ** 8; v.y += v.y > 0 ? Math.sin(v.x * 3) * Math.cos(v.z * 2) * 0.02 : 0; }), 'linen', 0, 1.42, 0.02);
  const drape = (z0, z1, drop, th, m, lift) => add(g, SHEET((u, v) => {
    const a = (u - 0.5) * 2, w = W / 2 - 0.1, over = Math.max(0, Math.abs(a) * (w + drop) - w), x = Math.sign(a) * Math.min(w, Math.abs(a) * (w + drop)), z = z0 + (z1 - z0) * v;
    return [x + Math.sign(a) * over * 0.1 * (1 + Math.sin(z * 5)), 1.76 + lift - over + 0.05 * Math.cos(a * 2) + Math.sin(z * 4 + a * 3) * 0.015, z];
  }, 14, 7, th), m);
  drape(-0.95, L / 2 - 0.2, 0.44, 0.07, 'redCloth', 0);
  drape(-1.45, -0.75, 0.43, 0.09, 'linen', 0.05);
  add(g, shape(new THREE.SphereGeometry(1, 16, 8), (v) => { v.x = Math.sign(v.x) * Math.abs(v.x) ** 0.55 * 1.15; v.z = Math.sign(v.z) * Math.abs(v.z) ** 0.65 * 0.52; v.y *= 0.25; }), 'linen', 0, 1.88, -L / 2 + 0.92, 0.14, 0, 0);
  // head (taller) and foot, panelled, with a curved crest
  add(g, RB(W, 2.0, 0.18, 0.04), 'darkWood', 0, 2.0, -L / 2);
  add(g, LOFT([[-W / 2, 3.0, -L / 2, 0.11, 0.12], [-0.9, 3.25, -L / 2, 0.11, 0.16], [0, 3.5, -L / 2, 0.11, 0.2], [0.9, 3.25, -L / 2, 0.11, 0.16], [W / 2, 3.0, -L / 2, 0.11, 0.12]], 8, 3), 'darkWood');
  add(g, LOFT([[-W / 2 + 0.1, 2.95, -L / 2, 0.07, 0.1], [0, 3.15, -L / 2, 0.07, 0.3], [W / 2 - 0.1, 2.95, -L / 2, 0.07, 0.1]], 6, 4), 'wood');
  for (const x of [-1.1, 0, 1.1]) add(g, RB(0.92, 1.05, 0.1, 0.035), 'wood', x, 2.32, -L / 2 + 0.09);
  add(g, RB(W, 1.0, 0.16, 0.04), 'darkWood', 0, 1.3, L / 2);
  for (const x of [-1.1, 0, 1.1]) add(g, RB(0.92, 0.55, 0.08, 0.03), 'wood', x, 1.35, L / 2 + 0.07);
  for (const sx of [-1, 1]) for (const [z, h] of [[-L / 2, 3.7], [L / 2, 2.1]]) {
    add(g, RB(0.3, h * 0.55, 0.3, 0.05), 'darkWood', sx * (W / 2), h * 0.275, z);
    add(g, LOFT([[sx * W / 2, h * 0.53, z, 0.15], [sx * W / 2, h * 0.58, z, 0.1], [sx * W / 2, h * 0.75, z, 0.15], [sx * W / 2, h * 0.94, z, 0.1], [sx * W / 2, h, z, 0.17], [sx * W / 2, h + 0.06, z, 0.09], [sx * W / 2, h + 0.2, z, 0.19], [sx * W / 2, h + 0.4, z, 0.12], [sx * W / 2, h + 0.48, z, 0.01]], 10, 1), 'darkWood');
  }
  return g;
}

// a tall case of books against the wall behind it
export function bookshelf() {
  const g = G();
  const W = CELL - 0.5, top = 7.2, D = 1.3;
  const z = -H + WALL_T / 2 + D / 2 + 0.1;
  const rand = mulberry(31);
  add(g, RB(W, top, 0.1), 'darkWood', 0, top / 2, z - D / 2 + 0.05);
  for (const s of [-1, 1]) add(g, RB(0.16, top, D), 'darkWood', s * (W / 2 - 0.08), top / 2, z);
  add(g, RB(W + 0.3, 0.2, D + 0.2), 'darkWood', 0, top + 0.1, z + 0.02);
  add(g, RB(W + 0.14, 0.3, D + 0.1), 'darkWood', 0, 0.15, z + 0.02);
  const books = ['redCloth', 'blueCloth', 'greenCloth', 'purpleCloth', 'canvas', 'parchment'];
  for (let s = 0; s < 5; s++) {
    const y = 0.3 + s * 1.38;
    add(g, RB(W - 0.3, 0.1, D - 0.1), 'darkWood', 0, y, z);
    let x = -W / 2 + 0.22, n = 0;
    while (x < W / 2 - 0.4) {
      const w = 0.13 + rand() * 0.15, h = 0.78 + rand() * 0.42;
      if (rand() < 0.07) { x += 0.34; continue; }
      // each book is pushed in a little differently, so no two fronts lie in one plane
      const dz = ((n++ * 7) % 5) * 0.016;
      const b = add(g, BX(w, h, 0.9 - dz), books[Math.floor(rand() * books.length)], x + w / 2, y + 0.05 + h / 2, z + 0.12 - dz / 2);
      if (rand() < 0.08) b.rotation.z = 0.22;
      x += w + 0.012;
    }
  }
  return g;
}

// a gilded seat on a stone dais, with a tall pointed back
export function throne() {
  const g = G();
  add(g, RB(4.2, 0.4, 4.0, 0.07), 'paleStone', 0, 0.2, 0);
  add(g, RB(3.4, 0.36, 3.2, 0.06), 'paleStone', 0, 0.58, -0.2);
  const y0 = 0.76;
  add(g, RB(2.5, 0.22, 2.3, 0.05), 'gold', 0, y0 + 0.11, -0.3);
  add(g, RB(2.2, 1.2, 2.0, 0.04), 'darkWood', 0, y0 + 0.8, -0.3);
  for (const x of [-0.62, 0.62]) add(g, RB(0.85, 0.85, 0.08, 0.03), 'gold', x, y0 + 0.78, 0.71);
  for (const x of [-0.62, 0.62]) add(g, RB(0.6, 0.6, 0.06, 0.02), 'redCloth', x, y0 + 0.78, 0.735);
  add(g, RB(2.5, 0.2, 2.3, 0.05), 'gold', 0, y0 + 1.46, -0.3);
  add(g, shape(new THREE.BoxGeometry(1.9, 0.36, 1.85, 8, 3, 8), (v) => { const e = Math.max(Math.abs(v.x) / 0.95, Math.abs(v.z) / 0.925); v.y *= 1 - 0.4 * e ** 6; }), 'redCloth', 0, y0 + 1.7, -0.18);
  // the back: a gilded frame round a buttoned cushion, under a pointed crest with a stone
  add(g, RB(2.4, 4.6, 0.3, 0.05), 'darkWood', 0, y0 + 3.7, -1.27);
  add(g, shape(new THREE.BoxGeometry(1.7, 3.7, 0.3, 10, 18, 2), (v) => { if (v.z > 0) { const e = Math.max(Math.abs(v.x) / 0.85, Math.abs(v.y) / 1.85); v.z += 0.06 - 0.12 * e ** 6 - 0.05 * Math.max(0, Math.cos(v.x * 7.4) * Math.cos(v.y * 5.1) - 0.5); } }), 'redCloth', 0, y0 + 3.6, -1.08);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) add(g, SP(0.045, 7, 5), 'gold', a * 0.42, y0 + 3.6 + b * 1.23, -0.88);
  for (const s of [-1, 1]) add(g, RB(0.16, 4.1, 0.2, 0.04), 'gold', s * 0.95, y0 + 3.65, -1.05);
  add(g, RB(2.0, 0.18, 0.2, 0.04), 'gold', 0, y0 + 5.62, -1.05);
  const crest = new THREE.Shape();
  crest.moveTo(-1.3, 0); crest.lineTo(1.3, 0); crest.quadraticCurveTo(1.0, 0.55, 0.55, 0.65); crest.quadraticCurveTo(0.25, 0.8, 0, 1.6); crest.quadraticCurveTo(-0.25, 0.8, -0.55, 0.65); crest.quadraticCurveTo(-1.0, 0.55, -1.3, 0);
  const geo = new THREE.ExtrudeGeometry(crest, { depth: 0.2, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 8 });
  add(g, geo, 'gold', 0, y0 + 5.9, -1.37);
  add(g, TO(0.27, 0.05, 6, 20), 'gold', 0, y0 + 6.35, -1.08);
  add(g, facet(new THREE.IcosahedronGeometry(0.25, 1)), 'ruby', 0, y0 + 6.35, -1.09).scale.z = 0.6;
  for (const s of [-1, 1]) {
    add(g, LOFT([[s * 1.3, y0, -1.25, 0.2], [s * 1.3, y0 + 0.4, -1.25, 0.15], [s * 1.3, y0 + 3.0, -1.25, 0.13], [s * 1.3, y0 + 5.6, -1.25, 0.15], [s * 1.3, y0 + 5.75, -1.25, 0.23], [s * 1.3, y0 + 5.95, -1.25, 0.14], [s * 1.3, y0 + 6.2, -1.25, 0.22], [s * 1.3, y0 + 6.75, -1.25, 0.01]], 12, 1), 'gold');
    // arms on turned posts, scrolled at the front, with a stone in each scroll
    add(g, LOFT([[s * 1.12, y0 + 2.6, -1.15, 0.19, 0.12], [s * 1.12, y0 + 2.5, -0.3, 0.2, 0.13], [s * 1.12, y0 + 2.62, 0.55, 0.2, 0.14], [s * 1.12, y0 + 2.5, 0.85, 0.2, 0.13], [s * 1.12, y0 + 2.28, 0.78, 0.18, 0.08]], 10, 3), 'gold');
    add(g, RB(0.24, 0.08, 1.3, 0.03), 'redCloth', s * 1.12, y0 + 2.66, -0.25);
    add(g, facet(new THREE.IcosahedronGeometry(0.13, 0)), 'ruby', s * 1.12, y0 + 2.52, 0.98);
    add(g, LOFT([[s * 1.12, y0 + 1.5, 0.6, 0.13], [s * 1.12, y0 + 1.75, 0.6, 0.09], [s * 1.12, y0 + 2.0, 0.6, 0.14], [s * 1.12, y0 + 2.4, 0.6, 0.1]], 10, 2), 'gold');
  }
  return g;
}
