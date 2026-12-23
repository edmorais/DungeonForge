import * as THREE from 'three';
import { CELL, WALL_H, WALL_T, mulberry } from './config.js';
import { mat } from './materials.js';
import { G, add, BX, CY, SP, TO, dyn, noShadow } from './geom.js';
import { LOFT, RB, ROBE, SHEET, TURN, facet, shape, paint } from './sculpt.js';
import { biped, blade, roundShield, skull, BONE } from './creatures.js';
import { flame, candle, lantern } from './models.js';
import { ROCK, log } from './nature.js';

// Free-standing things: lights, stores, altars, tombs, camp gear, treasure. Wood and stone keep
// their textures; edges are bevelled so they catch the light. Flat pieces that must meet a
// neighbour (walls, floors) are in models.js.
const H = CELL / 2;
const PI = Math.PI;
// a flat iron hoop round something of radius r
const hoop = (g, r, y, h, m, seg = 24, th = 0.045) => add(g, TURN([[r, y - h / 2], [r + th, y - h / 2 + 0.01], [r + th, y + h / 2 - 0.01], [r, y + h / 2]], seg), m);

// ======================= LIGHT =======================
export function brazier(kind = 'flame') {
  const g = G();
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * PI * 2, c = Math.cos(a), s = Math.sin(a);
    add(g, LOFT([[c * 0.95, 0.06, s * 0.95, 0.07], [c * 0.78, 0.14, s * 0.78, 0.055], [c * 0.4, 1.1, s * 0.4, 0.05], [c * 0.36, 1.7, s * 0.36, 0.05], [c * 0.62, 2.75, s * 0.62, 0.06]], 7, 3), 'blackIron');
    add(g, SP(0.09, 8, 6), 'blackIron', c * 0.97, 0.08, s * 0.97);
  }
  add(g, TO(0.38, 0.045, 6, 20), 'blackIron', 0, 1.4, 0, PI / 2, 0, 0);
  add(g, TURN([[0.06, 2.55], [0.3, 2.6], [0.62, 2.8], [0.8, 3.08], [0.86, 3.18], [0.92, 3.2], [0.92, 3.26], [0.82, 3.26], [0.74, 3.08], [0.5, 2.88], [0.02, 2.82]], 22), 'blackIron');
  for (let k = 0; k < 8; k++) add(g, SP(0.045, 6, 4), 'brass', Math.cos(k * PI / 4) * 0.93, 3.23, Math.sin(k * PI / 4) * 0.93);
  for (let k = 0; k < 9; k++) { const a = k * 2.4, d = 0.12 + (k / 9) * 0.5; add(g, ROCK(0.17, 1, k + 2), k % 3 ? 'ember' : 'basaltRock', Math.cos(a) * d, 3.04, Math.sin(a) * d); }
  const f = flame(1.7, kind);
  f.position.set(0, 3.05, 0);
  g.add(f);
  return g;
}

export function candelabra() {
  const g = G();
  add(g, TURN([[0.55, 0], [0.55, 0.06], [0.42, 0.14], [0.2, 0.22], [0.1, 0.4], [0.16, 0.52], [0.07, 0.66], [0.06, 1.9], [0.12, 2.0], [0.12, 2.1], [0.06, 2.2], [0.055, 3.9], [0.13, 4.05], [0.06, 4.2], [0.05, 4.9]], 14), 'brass');
  for (const s of [-1, 1]) {
    add(g, LOFT([[0, 4.05, 0, 0.05], [s * 0.3, 3.92, 0, 0.045], [s * 0.55, 4.08, 0, 0.04], [s * 0.55, 4.36, 0, 0.045]], 7, 4), 'brass');
    add(g, LOFT([[s * 0.06, 4.35, 0, 0.03], [s * 0.26, 4.3, 0, 0.026], [s * 0.3, 4.12, 0, 0.02], [s * 0.2, 4.08, 0, 0.008]], 5, 3), 'brass');
  }
  for (const x of [-0.55, 0, 0.55]) {
    const y = x === 0 ? 4.9 : 4.36;
    add(g, TURN([[0.05, y - 0.04], [0.17, y + 0.03], [0.18, y + 0.06], [0.07, y + 0.06]], 12), 'brass', x, 0, 0);
    candle(g, x, y + 0.06, 0, 0.5);
  }
  return g;
}

export function candles() {
  const g = G();
  add(g, TURN([[0.38, 0], [0.42, 0.03], [0.54, 0.09], [0.55, 0.12], [0.5, 0.12], [0.4, 0.07], [0.01, 0.06]], 20), 'brass');
  add(g, TO(0.12, 0.028, 5, 12), 'brass', 0.62, 0.1, 0);
  candle(g, 0, 0.06, 0, 0.62, 0.09);
  candle(g, 0.22, 0.06, 0.15, 0.4, 0.08);
  candle(g, -0.2, 0.06, 0.12, 0.28, 0.08);
  for (const [x, z, r] of [[0.02, 0.02, 0.15], [0.23, 0.17, 0.12], [-0.21, 0.13, 0.14], [0.05, -0.25, 0.09]]) add(g, SP(r, 8, 5), 'wax', x, 0.07, z).scale.y = 0.25;
  return g;
}

export function chandelier() {
  const g = G(), y = 7.6;
  add(g, CY(0.035, 0.035, WALL_H - y - 1.1, 6), 'blackIron', 0, (WALL_H + y + 1.1) / 2, 0);
  add(g, TO(0.11, 0.03, 5, 12), 'blackIron', 0, y + 1.1, 0);
  add(g, TURN([[1.05, y - 0.07], [1.17, y - 0.07], [1.17, y + 0.07], [1.05, y + 0.07], [1.05, y - 0.07]], 28), 'blackIron');
  add(g, TURN([[0.03, y - 0.62], [0.1, y - 0.5], [0.05, y - 0.38], [0.14, y - 0.2], [0.05, y], [0.05, y + 0.95]], 9), 'blackIron');
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * PI * 2, c = Math.cos(a), s = Math.sin(a);
    if (k % 2 === 0) add(g, LOFT([[c * 0.05, y + 1.05, s * 0.05, 0.022], [c * 1.1, y + 0.06, s * 1.1, 0.022]], 5, 1), 'blackIron');
    add(g, LOFT([[c * 0.1, y - 0.2, s * 0.1, 0.035], [c * 0.6, y - 0.36, s * 0.6, 0.032], [c * 1.1, y - 0.05, s * 1.1, 0.035]], 6, 3), 'blackIron');
    const pan = G();
    add(pan, TURN([[0.04, 0], [0.15, 0.06], [0.16, 0.09], [0.06, 0.09]], 10), 'blackIron');
    pan.position.set(c * 1.11, y + 0.05, s * 1.11);
    g.add(pan);
    candle(g, c * 1.11, y + 0.13, s * 1.11, 0.42);
  }
  return g;
}

export function campfire() {
  const g = G();
  for (let k = 0; k < 10; k++) { const a = (k / 10) * PI * 2, r = 0.26 + (k % 3) * 0.05; add(g, ROCK(r, 1, k + 1, 9), 'rock', Math.cos(a) * 1.02, 0.12, Math.sin(a) * 1.02, 0, k * 2, 0).scale.y = 0.75; }
  for (let k = 0; k < 5; k++) { const a = (k / 5) * PI * 2 + 0.4; log(g, 1.35, 0.12, Math.cos(a) * 0.4, 0.42, Math.sin(a) * 0.4, -a, -0.68, 'log', false); }
  for (let k = 0; k < 9; k++) { const a = k * 2.4, d = (k / 9) * 0.6; add(g, ROCK(0.13, 1, k + 5), k % 3 ? 'ember' : 'basaltRock', Math.cos(a) * d, 0.08, Math.sin(a) * d); }
  const f = flame(1.6);
  f.position.set(0, 0.15, 0);
  g.add(f);
  return g;
}

export function lanternPost() {
  const g = G();
  add(g, RB(0.4, 7.5, 0.4, 0.06), 'darkWood', 0, 3.75, 0);
  add(g, RB(0.52, 0.16, 0.52, 0.05), 'darkWood', 0, 7.52, 0);
  add(g, RB(1.6, 0.26, 0.26, 0.05), 'darkWood', 0.6, 7.05, 0);
  add(g, LOFT([[0.14, 5.85, 0, 0.09], [0.45, 6.35, 0, 0.08], [1.0, 6.95, 0, 0.08]], 6, 3), 'darkWood');
  add(g, CY(0.02, 0.02, 0.3, 5), 'blackIron', 1.15, 6.85, 0);
  add(g, TO(0.08, 0.02, 5, 10), 'blackIron', 1.15, 6.94, 0);
  lantern(g, 1.15, 5.38, 0);
  for (let k = 0; k < 5; k++) add(g, ROCK(0.32 - (k % 2) * 0.08, 1, k + 2), 'rock', Math.cos(k * 1.3) * 0.36, 0.1, Math.sin(k * 1.3) * 0.36).scale.y = 0.7;
  return g;
}

// ======================= STORES AND WORK =======================
export function barrel() {
  const g = G(), staves = 13, seg = staves * 3;
  // bowed staves: every third line is a groove between two of them
  const geo = LOFT([[0, 0, 0, 0.77], [0, 0.35, 0, 0.84], [0, 1.0, 0, 0.93], [0, 1.6, 0, 0.955], [0, 2.2, 0, 0.93], [0, 2.8, 0, 0.84], [0, 3.15, 0, 0.77]], seg, 1);
  const p = geo.attributes.position;
  for (let i = 0; i < 7; i++) for (let j = 0; j <= seg; j += 3) { const v = i * (seg + 1) + j; p.setXYZ(v, p.getX(v) * 0.965, p.getY(v), p.getZ(v) * 0.965); }
  geo.computeVertexNormals();
  add(g, geo, 'wood');
  for (const [y, r] of [[0.22, 0.81], [0.95, 0.925], [2.25, 0.925], [2.93, 0.81]]) hoop(g, r, y, 0.17, 'blackIron', 26);
  add(g, TURN([[0.77, 3.13], [0.77, 3.18], [0.69, 3.18], [0.68, 3.08], [0.01, 3.08]], 26), 'darkWood');
  for (const z of [-0.32, 0, 0.32]) add(g, RB(1.3 - Math.abs(z) * 0.5, 0.03, 0.3, 0.01), 'wood', 0, 3.095, z);
  add(g, CY(0.07, 0.06, 0.12, 8), 'darkWood', 0, 1.6, 0.97, PI / 2, 0, 0);
  return g;
}

export function crates() {
  const g = G();
  const crate = (s, x, y, z, r, brace) => {
    const c = G(), h = s / 2, n = 4, w = s / n;
    add(c, BX(s - 0.1, s - 0.1, s - 0.1, 2), 'darkWood', 0, h, 0);
    for (const f of [0, 1, 2, 3]) {
      const side = G();
      for (let k = 0; k < n; k++) add(side, RB(s - 0.06, w * 0.95, 0.07, 0.018, 2), 'wood', 0, -h + w * (k + 0.5), h - 0.045);
      for (const q of [-1, 1]) { add(side, RB(0.2, s, 0.08, 0.025), 'darkWood', q * (h - 0.08), 0, h + 0.015); for (const v of [-1, 1]) add(side, SP(0.03, 5, 4), 'blackIron', q * (h - 0.08), v * (h - 0.12), h + 0.06); }
      if (brace) add(side, RB(s * 1.2, 0.19, 0.06, 0.02), 'darkWood', 0, 0, h + 0.005, 0, 0, f % 2 ? 0.72 : -0.72);
      side.position.y = h; side.rotation.y = f * PI / 2;
      c.add(side);
    }
    for (let k = 0; k < n; k++) add(c, RB(w * 0.95, 0.07, s - 0.02, 0.018, 2), 'wood', -h + w * (k + 0.5), s - 0.03, 0);
    for (const q of [-1, 1]) add(c, RB(s, 0.06, 0.2, 0.02), 'darkWood', 0, s + 0.02, q * (h - 0.16));
    c.position.set(x, y, z);
    c.rotation.y = r;
    g.add(c);
  };
  crate(1.9, -0.25, 0, 0.1, 0.1, true);
  crate(1.25, 0.2, 1.95, 0.0, -0.35, false);
  return g;
}

export function weaponRack() {
  const g = G(), z = -H + WALL_T / 2 + 0.4;
  for (const x of [-1.25, 1.25]) { add(g, RB(0.22, 5.5, 0.32, 0.05), 'darkWood', x, 2.75, z); add(g, RB(0.34, 0.2, 0.9, 0.05), 'darkWood', x, 0.1, z + 0.1); add(g, SP(0.16, 8, 6), 'darkWood', x, 5.6, z); }
  add(g, RB(2.6, 0.2, 0.6, 0.05), 'darkWood', 0, 0.5, z + 0.12);
  for (const y of [2.6, 4.4]) add(g, RB(2.6, 0.22, 0.2, 0.04), 'darkWood', 0, y, z);
  for (let k = 0; k < 4; k++) for (const s of [-1, 1]) add(g, LOFT([[-0.78 + k * 0.53 + s * 0.12, 4.4, z + 0.05, 0.03], [-0.78 + k * 0.53 + s * 0.12, 4.4, z + 0.34, 0.03], [-0.78 + k * 0.53 + s * 0.12, 4.5, z + 0.4, 0.03]], 5, 1), 'blackIron'); // pegs
  for (const [x, r, l] of [[-0.8, 0.04, 3.0], [-0.27, -0.03, 2.6]]) { const s = blade(l, 0.2, 'steel', 'brass'); s.position.set(x, l + 1.0, z + 0.26); s.rotation.z = PI + r; g.add(s); } // points down
  const spear = G();
  paint(spear, LOFT([[0, 0, 0, 0.055], [0, 5.3, 0, 0.045]], 8, 1), 'wood');
  paint(spear, facet(LOFT([[0, 5.2, 0, 0.055, 0.055], [0, 5.45, 0, 0.05, 0.04], [0, 5.62, 0, 0.13, 0.035], [0, 6.2, 0, 0.005, 0.005]], 4, 1)), 'steel');
  spear.position.set(0.28, 0.6, z + 0.26); spear.rotation.z = 0.02;
  g.add(spear);
  const axe = G();
  paint(axe, LOFT([[0, 0, 0, 0.06], [0, 2, 0.02, 0.05], [0, 4.2, 0, 0.06]], 8), 'wood');
  for (const s of [-1, 1]) paint(axe, facet(LOFT([[s * 0.03, 3.7, 0, 0.06, 0.13], [s * 0.2, 3.7, 0, 0.045, 0.16], [s * 0.52, 3.7, 0, 0.004, 0.46]], 6, 1, [0, 0, 1])), 'steel');
  paint(axe, SP(0.09, 8, 6), 'iron', 0, 4.2, 0);
  axe.position.set(0.82, 0.6, z + 0.26);
  g.add(axe);
  return g;
}

export function cauldron() {
  const g = G();
  for (let k = 0; k < 4; k++) { const a = (k / 4) * PI * 2 + 0.3; log(g, 1.5, 0.11, Math.cos(a) * 0.5, 0.16, Math.sin(a) * 0.5, -a, 0.12, 'log'); }
  for (let k = 0; k < 7; k++) { const a = k * 2.4, d = (k / 7) * 0.5; add(g, ROCK(0.15, 1, k + 5), k % 3 ? 'ember' : 'basaltRock', Math.cos(a) * d, 0.12, Math.sin(a) * d); }
  add(g, TURN([[0.02, 0.55], [0.5, 0.6], [0.88, 0.85], [1.06, 1.25], [1.06, 1.6], [0.94, 1.9], [0.88, 2.0], [0.99, 2.06], [1.03, 2.12], [0.99, 2.18], [0.86, 2.16], [0.82, 2.04], [0.86, 1.9], [0.86, 1.8]], 26), 'blackIron');
  hoop(g, 1.06, 1.45, 0.1, 'blackIron', 26, 0.035);
  for (const s of [-1, 1]) { add(g, TO(0.2, 0.045, 6, 14), 'blackIron', s * 1.12, 1.72, 0, 0, 0, 0); add(g, SP(0.1, 8, 6), 'blackIron', s * 1.02, 1.85, 0); }
  for (let k = 0; k < 3; k++) { const a = (k / 3) * PI * 2, c = Math.cos(a), s = Math.sin(a); add(g, LOFT([[c * 0.62, 0.85, s * 0.62, 0.12], [c * 0.74, 0.4, s * 0.74, 0.08], [c * 0.82, 0.02, s * 0.82, 0.1]], 8, 2), 'blackIron'); }
  add(g, CY(0.85, 0.85, 0.05, 24), 'cauldronBrew', 0, 1.95, 0);
  for (const [x, z, r] of [[0.3, 0.35, 0.13], [-0.35, 0.1, 0.17], [0.1, -0.4, 0.1], [-0.15, 0.5, 0.08]]) add(g, SP(r, 9, 6), 'cauldronBrew', x, 1.96, z).scale.y = 0.55;
  const bub = dyn(G(), { bubble: true });
  for (let k = 0; k < 4; k++) add(bub, SP(0.1 + k * 0.03, 8, 6), 'cauldronBrew', Math.cos(k * 2) * 0.4, 0, Math.sin(k * 2) * 0.4);
  bub.position.y = 2.0;
  noShadow(bub);
  g.add(bub);
  return g;
}

export function anvil() {
  const g = G();
  add(g, shape(LOFT([[0, 0, 0, 0.82], [0, 0.3, 0, 0.7], [0, 1.35, 0, 0.64], [0, 1.4, 0, 0.6]], 18, 1), (v) => { const a = Math.atan2(v.z, v.x), k = 1 + 0.04 * Math.sin(a * 5) + 0.02 * Math.sin(a * 9); v.x *= k; v.z *= k; }), 'log');
  add(g, CY(0.57, 0.57, 0.03, 18), 'wood', 0, 1.405, 0);
  hoop(g, 0.67, 0.95, 0.12, 'blackIron', 20);
  // feet, a narrow waist, the face, the step and the horn
  add(g, LOFT([[0, 1.4, 0, 0.62, 0.36, 0.75], [0, 1.52, 0, 0.6, 0.35, 0.75], [0, 1.64, 0, 0.32, 0.22, 0.6], [0, 1.88, 0, 0.3, 0.2, 0.6], [0, 2.02, 0, 0.62, 0.28, 0.75], [0, 2.1, 0, 0.8, 0.31, 0.85]], 16, 1), 'blackIron');
  add(g, RB(1.62, 0.32, 0.62, 0.04), 'blackIron', -0.02, 2.24, 0);
  add(g, RB(1.5, 0.04, 0.54, 0.015), 'steel', -0.04, 2.41, 0);
  add(g, LOFT([[0.72, 2.22, 0, 0.27, 0.15], [1.05, 2.25, 0, 0.24, 0.14], [1.4, 2.3, 0, 0.14, 0.09], [1.7, 2.36, 0, 0.015, 0.015]], 12, 2), 'blackIron');
  // a hammer across it, a bar on the block
  add(g, LOFT([[-0.75, 2.49, 0.3, 0.05], [-0.2, 2.5, 0.0, 0.045], [0.2, 2.5, -0.2, 0.05]], 7), 'wood');
  add(g, RB(0.2, 0.22, 0.46, 0.04), 'blackIron', 0.2, 2.54, -0.2, 0, -0.48, 0);
  return g;
}

export function lectern() {
  const g = G();
  add(g, TURN([[0.72, 0], [0.74, 0.1], [0.6, 0.2], [0.42, 0.26], [0.26, 0.42], [0.17, 0.62], [0.24, 0.8], [0.15, 0.95], [0.14, 2.4], [0.24, 2.6], [0.15, 2.76], [0.32, 3.12], [0.36, 3.24], [0.3, 3.4], [0.02, 3.4]], 14), 'darkWood');
  const top = G();
  add(top, RB(1.75, 0.12, 1.25, 0.04), 'darkWood', 0, 0, 0);
  add(top, RB(1.75, 0.12, 0.09, 0.03), 'darkWood', 0, 0.09, 0.6); // the lip that holds the book
  // an open book: two swelling halves, a ribbon, lines of writing
  add(top, RB(1.52, 0.05, 1.02, 0.02), 'redCloth', 0, 0.09, 0);
  for (const s of [-1, 1]) {
    add(top, SHEET((u, v) => { const t = s > 0 ? u : 1 - u; return [s * (0.01 + t * 0.7), 0.15 + 0.1 * Math.sin(Math.min(1, t * 1.25 + 0.12) * PI * 0.75), (v - 0.5) * -0.94]; }, 8, 1, 0.09), 'parchment');
    for (let k = 0; k < 6; k++) add(top, BX(0.44 - (k % 3) * 0.05, 0.012, 0.03), 'pitBlack', s * 0.37, 0.253, -0.32 + k * 0.12);
  }
  add(top, BX(0.06, 0.015, 1.12), 'redCloth', 0.02, 0.215, 0.05);
  top.position.set(0, 3.38, 0.05); top.rotation.x = 0.42;
  const back = G(); back.rotation.y = PI; back.add(top); // read from the back (-z) side, as before
  g.add(back);
  candle(g, -0.72, 3.62, 0.38, 0.3, 0.06);
  return g;
}

// a figure in stone: a knight at rest, hands on the pommel of a sword (`lying`: on the breast)
export function stoneKnight(m = 'paleStone', lying = false) {
  const b = G(), c = 'linen';
  const { head, handR, handL, top } = biped(b, { skin: c, hip: 2.6, torso: 2.05, sw: 0.76, lr: 0.28, ar: 0.22, hr: 0.4, fwd: 0.05, upL: -0.62, bendL: -1.0, headOpts: { jaw: 0.25 }, stance: 0.4 });
  for (const [h, s] of [[handR, 1], [handL, -1]]) { h.parent.parent.rotation.set(lying ? 0.15 : -0.05, 0, s * 0.05); h.parent.rotation.set(lying ? -2.05 : -0.85, 0, s * -0.66); }
  paint(head, LOFT([[0, 0.02, 0.3, 0.05], [0, -0.05, 0.42, 0.07], [0, -0.12, 0.38, 0.05]], 6), c);
  paint(head, shape(SP(0.46, 16, 12), (v) => { if (v.z > 0.24) { const q = Math.min(1, (v.z - 0.24) / 0.1); v.z = 0.26 - q * 0.2; } }), c, 0, 0.04, -0.03); // a mail hood
  paint(head, LOFT([[0, -0.28, -0.03, 0.36, 0.34], [0, -0.5, -0.04, 0.5, 0.42], [0, -0.66, -0.05, 0.62, 0.46]], 14), c);
  for (const s of [-1, 1]) for (let k = 0; k < 2; k++) paint(b, shape(SP(0.34 - k * 0.03, 12, 6, 0, PI * 2, 0, PI / 2), (v) => { v.y *= 0.8; }), c, s * (0.84 + k * 0.08), top - 0.14 - k * 0.16, 0, 0, 0, -s * (0.35 + k * 0.3));
  paint(b, ROBE([[0.74, 1.0, 1.1], [0.72, 1.1, 1.1], [0.62, 2.1, 0.6], [0.58, 2.9, 0], [0.72, 3.7, 0], [0.7, 4.3, 0], [0.4, 4.6, 0]], 9, 0.13, 32, 0.76), c, 0, 0, 0.02);
  paint(b, TO(0.6, 0.06, 6, 22), c, 0, 2.85, 0.02, PI / 2, 0, 0).scale.y = 0.78;
  const sw = blade(lying ? 2.6 : 2.2, 0.17, 'linen', 'linen');
  sw.rotation.x = PI;
  sw.position.set(0, lying ? 3.45 : 2.62, lying ? 0.82 : 1.02);
  b.add(sw);
  const stone = mat(m);
  b.traverse((o) => { if (o.isMesh) o.material = stone; delete o.userData.dyn; delete o.userData.arm; });
  return b;
}

export function altar() {
  const g = G();
  add(g, RB(5.4, 0.22, 2.6, 0.05), 'darkStone', 0, 0.11, 0);
  add(g, RB(5.0, 0.22, 2.2, 0.05), 'darkStone', 0, 0.32, 0);
  add(g, RB(4.4, 2.5, 1.7, 0.06), 'paleStone', 0, 1.6, 0);
  // corner columns, a moulded top, a panel with a glowing rune
  for (const x of [-2.16, 2.16]) for (const z of [-0.8, 0.8]) add(g, TURN([[0.24, 0.42], [0.24, 0.55], [0.17, 0.66], [0.155, 2.5], [0.2, 2.62], [0.25, 2.72], [0.25, 2.86]], 12), 'paleStone', x, 0, z);
  add(g, RB(4.8, 0.16, 2.0, 0.05), 'paleStone', 0, 2.93, 0);
  add(g, RB(5.1, 0.24, 2.3, 0.07), 'paleStone', 0, 3.17, 0);
  for (const s of [-1, 1]) for (const z of [-1, 1]) { add(g, RB(1.15, 1.6, 0.06, 0.025), 'paleStone', s * 1.33, 1.65, z * 0.87); add(g, RB(0.85, 1.3, 0.05, 0.02), 'darkStone', s * 1.33, 1.65, z * 0.89); add(g, TO(0.26, 0.04, 5, 16), 'paleStone', s * 1.33, 1.65, z * 0.93); }
  // the cloth hangs in soft folds, with a gold hem
  add(g, RB(1.3, 0.035, 2.36, 0.012), 'redCloth', 0, 3.305, 0);
  for (const z of [-1, 1]) {
    add(g, SHEET((u, v) => [(u - 0.5) * 1.3 * z, 3.31 - v * 1.45, z * (1.17 + Math.sin(u * 13) * 0.025 * v)], 12, 4, 0.035), 'redCloth');
    add(g, RB(1.3, 0.09, 0.09, 0.02), 'gold', 0, 1.88, z * 1.165);
    add(g, facet(new THREE.OctahedronGeometry(0.24, 0)), 'runeGlow', 0, 2.55, z * 1.17).scale.set(1, 1.3, 0.25);
  }
  candle(g, -2.0, 3.29, 0, 0.7, 0.1); candle(g, 2.0, 3.29, 0, 0.7, 0.1); candle(g, -1.6, 3.29, 0.5, 0.4, 0.09); candle(g, 1.6, 3.29, -0.4, 0.5, 0.09);
  goblet(g, 0.42, 3.32, -0.3, 1);
  return g;
}
export function goblet(g, x, y, z, s = 1, m = 'gold') {
  const c = add(g, TURN([[0.27, 0], [0.27, 0.04], [0.12, 0.1], [0.05, 0.2], [0.09, 0.34], [0.05, 0.44], [0.16, 0.54], [0.29, 0.72], [0.32, 0.98], [0.29, 0.98], [0.25, 0.76], [0.02, 0.62]], 16), m, x, y, z);
  c.scale.setScalar(s);
  return c;
}

export function well() {
  const g = G(), rows = 5, n = 11;
  add(g, CY(1.0, 1.0, 2.5, 20, 1), 'darkStone', 0, 1.25, 0);
  // rings of cut stones, each course turned half a stone
  for (let r = 0; r < rows; r++) for (let k = 0; k < n; k++) {
    const a = ((k + (r % 2) * 0.5) / n) * PI * 2, q = 1.06 + ((k * 7 + r * 3) % 4) * 0.015;
    add(g, RB(0.6, 0.46, 0.34, 0.05), 'stone', Math.sin(a) * q, 0.25 + r * 0.48, Math.cos(a) * q, 0, a, 0);
  }
  for (let k = 0; k < 9; k++) { const a = (k / 9) * PI * 2; add(g, RB(0.84, 0.2, 0.52, 0.05), 'paleStone', Math.sin(a) * 1.08, 2.6, Math.cos(a) * 1.08, 0, a, 0); }
  add(g, CY(0.86, 0.86, 0.02, 18), 'pitBlack', 0, 2.52, 0);
  for (const x of [-1.05, 1.05]) { add(g, RB(0.24, 3.0, 0.24, 0.04), 'darkWood', x, 4.0, 0); for (const s of [-1, 1]) add(g, RB(0.14, 0.95, 0.14, 0.03), 'darkWood', x, 5.05, s * 0.33, s * 0.75, 0, 0); }
  add(g, CY(0.13, 0.13, 2.3, 10), 'wood', 0, 4.2, 0, 0, 0, PI / 2);
  for (let k = 0; k < 6; k++) add(g, TO(0.145, 0.03, 5, 12), 'rope', -0.18 + k * 0.065, 4.2, 0, 0, PI / 2, 0);
  add(g, LOFT([[1.15, 4.2, 0, 0.035], [1.4, 4.2, 0, 0.035], [1.42, 3.85, 0, 0.035], [1.7, 3.83, 0, 0.045]], 6, 1), 'blackIron'); // the crank
  add(g, CY(0.022, 0.022, 1.0, 5), 'rope', 0, 3.6, 0);
  bucket(g, 0, 2.72, 0);
  const roof = G();
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) add(roof, RB(0.49, 0.09, 1.62 + (k % 3) * 0.05, 0.02), 'planks', -1.27 + k * 0.51, -(k % 2) * 0.02, s * 0.6, s * 0.65, 0, 0);
  add(roof, RB(3.2, 0.14, 0.24, 0.04), 'darkWood', 0, 0.4, 0);
  roof.position.y = 5.55;
  g.add(roof);
  return g;
}
export function bucket(g, x, y, z) {
  const b = G();
  add(b, TURN([[0.2, 0], [0.21, 0.02], [0.28, 0.46], [0.24, 0.46], [0.18, 0.08], [0.01, 0.08]], 14), 'wood');
  hoop(b, 0.215, 0.1, 0.05, 'blackIron', 14, 0.02); hoop(b, 0.255, 0.36, 0.05, 'blackIron', 14, 0.02);
  add(b, TO(0.26, 0.016, 5, 14, PI), 'blackIron', 0, 0.44, 0);
  b.position.set(x, y, z);
  g.add(b);
}

export function fountain() {
  const g = G();
  add(g, TURN([[2.95, 0], [2.95, 0.16], [2.82, 0.26], [2.72, 0.4], [2.72, 1.15], [2.82, 1.28], [2.95, 1.38], [3.0, 1.5], [2.95, 1.62], [2.6, 1.64], [2.52, 1.56], [2.5, 0.3], [0.02, 0.25]], 36), 'paleStone');
  for (let k = 0; k < 12; k++) { const a = (k / 12) * PI * 2; add(g, RB(0.34, 0.86, 0.16, 0.04), 'paleStone', Math.sin(a) * 2.74, 0.78, Math.cos(a) * 2.74, 0, a, 0); }
  add(g, CY(2.5, 2.5, 0.04, 32), 'water', 0, 1.25, 0).userData.noShadow = true;
  add(g, TURN([[0.6, 0.25], [0.6, 0.5], [0.42, 0.62], [0.3, 0.9], [0.38, 1.5], [0.26, 1.9], [0.2, 2.35], [0.36, 2.6], [0.85, 2.76], [1.14, 2.96], [1.2, 3.1], [1.12, 3.12], [0.9, 2.98], [0.24, 2.92], [0.18, 3.1], [0.24, 3.45], [0.13, 3.85], [0.24, 4.02], [0.52, 4.14], [0.66, 4.28], [0.6, 4.31], [0.4, 4.22], [0.12, 4.2], [0.1, 4.5], [0.2, 4.68], [0.22, 4.85], [0.13, 5.05], [0.02, 5.22]], 24), 'paleStone');
  for (let k = 0; k < 8; k++) { const a = (k / 8) * PI * 2; add(g, LOFT([[Math.sin(a) * 0.25, 2.45, Math.cos(a) * 0.25, 0.1, 0.05], [Math.sin(a) * 0.7, 2.62, Math.cos(a) * 0.7, 0.13, 0.05], [Math.sin(a) * 1.08, 2.88, Math.cos(a) * 1.08, 0.05, 0.03]], 6), 'paleStone'); } // leaves under the bowl
  add(g, CY(1.02, 1.02, 0.03, 24), 'water', 0, 3.05, 0).userData.noShadow = true;
  const s = dyn(G(), { spout: true });
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * PI * 2, c = Math.cos(a), q = Math.sin(a);
    add(s, LOFT([[c * 1.12, 3.1, q * 1.12, 0.03], [c * 1.35, 2.9, q * 1.35, 0.04], [c * 1.48, 2.1, q * 1.48, 0.05], [c * 1.54, 1.27, q * 1.54, 0.08]], 5, 1), 'water').userData.noShadow = true;
  }
  g.add(noShadow(s));
  return g;
}

export function sarcophagus() {
  const g = G();
  add(g, RB(2.66, 0.3, 5.7, 0.06), 'darkStone', 0, 0.15, 0);
  add(g, RB(2.36, 2.0, 5.4, 0.05), 'darkStone', 0, 1.3, 0);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 5; k++) add(g, RB(0.12, 1.75, 0.2, 0.03), 'paleStone', s * 1.2, 1.25, -2.5 + k * 1.25);
    for (let k = 0; k < 4; k++) add(g, TO(0.42, 0.05, 5, 12, PI), 'paleStone', s * 1.2, 1.6, -1.875 + k * 1.25, 0, PI / 2, 0);
    for (const x of [-0.95, 0, 0.95]) add(g, RB(0.2, 1.75, 0.12, 0.03), 'paleStone', x, 1.25, s * 2.72);
  }
  add(g, RB(2.62, 0.16, 5.66, 0.05), 'paleStone', 0, 2.32, 0);
  add(g, RB(2.76, 0.24, 5.82, 0.07), 'paleStone', 0, 2.5, 0);
  // the one inside, carved on the lid with a sword on the breast
  const fig = stoneKnight('paleStone', true);
  fig.rotation.x = -PI / 2;
  fig.scale.set(0.95, 0.88, 0.62);
  fig.position.set(0, 2.78, 2.42);
  g.add(fig);
  add(g, RB(1.1, 0.24, 0.6, 0.09), 'paleStone', 0, 2.68, -2.25); // a stone pillow
  return g;
}

export function statue() {
  const g = G();
  add(g, RB(2.4, 0.35, 2.4, 0.06), 'darkStone', 0, 0.175, 0);
  add(g, RB(2.05, 0.85, 2.05, 0.05), 'darkStone', 0, 0.72, 0);
  for (const s of [-1, 1]) add(g, RB(1.2, 0.44, 0.08, 0.02), 'paleStone', 0, 0.75, s * 1.03);
  add(g, RB(2.3, 0.22, 2.3, 0.06), 'paleStone', 0, 1.24, 0);
  const fig = stoneKnight();
  fig.scale.setScalar(0.92);
  fig.position.y = 1.35;
  g.add(fig);
  return g;
}

// a fluted shaft between a moulded base and capital; `m` may be a clipped wall material
export function column(g, m, h, r, x = 0, z = 0, plinth = r * 2.7) {
  const n = 14, y0 = r * 1.25, y1 = h - r * 1.7;
  add(g, RB(plinth, r * 0.6, plinth, 0.05), m, x, r * 0.3, z);
  add(g, TURN([[r * 1.28, r * 0.55], [r * 1.34, r * 0.7], [r * 1.26, r * 0.86], [r * 1.12, r * 0.94], [r * 1.16, r * 1.06], [r * 1.06, y0]], 24), m, x, 0, z);
  const geo = LOFT([[0, y0 - 0.02, 0, r], [0, y0 + (y1 - y0) * 0.4, 0, r * 0.97], [0, y1, 0, r * 0.86]], n * 2, 1), p = geo.attributes.position;
  for (let i = 0; i < 3; i++) for (let j = 1; j < n * 2; j += 2) { const v = i * (n * 2 + 1) + j; p.setXYZ(v, p.getX(v) * 0.9, p.getY(v), p.getZ(v) * 0.9); }
  geo.computeVertexNormals();
  add(g, geo, m, x, 0, z);
  add(g, TURN([[r * 0.88, y1 - 0.02], [r * 0.98, y1 + r * 0.1], [r * 0.9, y1 + r * 0.22], [r * 1.0, y1 + r * 0.5], [r * 1.28, y1 + r * 0.9], [r * 1.34, y1 + r * 1.05]], 24), m, x, 0, z);
  add(g, RB(plinth, h - y1 - r * 1.02, plinth, 0.05), m, x, (h + y1 + r * 1.02) / 2, z);
}
export function pillar() { const g = G(); column(g, 'paleStone', WALL_H - 0.22, 0.8, 0, 0, 2.2); return g; }

export function cage() {
  const g = G(), n = 14;
  add(g, TURN([[1.25, 0], [1.25, 0.16], [1.12, 0.2], [0.02, 0.2]], 22), 'blackIron');
  // bars that bow in to a ring at the top
  for (let k = 0; k < n; k++) { const a = (k / n) * PI * 2, c = Math.cos(a), s = Math.sin(a); add(g, LOFT([[c * 1.15, 0.15, s * 1.15, 0.042], [c * 1.17, 4.9, s * 1.17, 0.042], [c * 1.0, 5.9, s * 1.0, 0.042], [c * 0.5, 6.6, s * 0.5, 0.042], [c * 0.12, 6.85, s * 0.12, 0.042]], 5, 2), 'blackIron'); }
  for (const y of [2.0, 3.4, 4.9]) hoop(g, 1.14, y, 0.14, 'blackIron', 22, 0.06);
  add(g, TURN([[0.2, 6.75], [0.22, 6.9], [0.1, 7.0], [0.02, 7.02]], 12), 'blackIron');
  add(g, TO(0.16, 0.045, 6, 14), 'blackIron', 0, 7.12, 0);
  add(g, RB(0.24, 0.32, 0.14, 0.03), 'brass', 0, 3.4, 1.27);
  for (let k = 0; k < 22; k++) add(g, CY(0.014, 0.014, 0.9, 3), 'straw', Math.cos(k * 2.4) * 0.5, 0.23, Math.sin(k * 2.4) * 0.5, 0.08, k * 1.1, PI / 2);
  skull(g, 0.35, 0.2, 0.25, 0.95, 0.4);
  paint(g, BONE(1.1, 0.05), 'bone', -0.55, 0.28, -0.3, 0, 0.7, PI / 2);
  paint(g, BONE(0.8, 0.045), 'bone', -0.1, 0.28, 0.5, 0, 2.2, PI / 2);
  return g;
}

export function tent() {
  const g = G(), L = 2.6, W = 2.6, T = 4.5;
  // two walls of canvas that sag between ridge and pegs
  for (const s of [-1, 1]) add(g, SHEET((u, v) => {
    const z = (u - 0.5) * 2 * L * s, sag = Math.sin(v * PI) * 0.22, x = v * W, dip = Math.sin(u * PI) * 0.14 * (1 - v);
    return [s * (x - sag * 0.8), T * (1 - v) - sag * 0.55 - dip, z];
  }, 8, 6, 0.05), 'canvas');
  // the back closed, the front flaps tied open
  add(g, SHEET((u, v) => { const x = (u - 0.5) * 2 * (W - 0.12) * v; return [-x, T * (1 - v) - Math.sin(v * PI) * 0.12, -L + 0.05 + Math.sin(v * PI) * 0.12]; }, 6, 5, 0.04), 'canvas');
  for (const s of [-1, 1]) add(g, SHEET((u, v) => { const o = 0.12 + 0.55 * v, i = s > 0 ? u : 1 - u, x = (W - 0.1) * v; return [s * (x * (o + (1 - o) * i)), T * (1 - v) - Math.sin(v * PI) * 0.1, L - 0.05 + (1 - i) * 0.5 * v + Math.sin(i * 9) * 0.06 * v]; }, 8, 6, 0.04), 'canvas');
  add(g, RB(W * 1.7, 0.06, L * 1.85, 0.02), 'leather', 0, 0.04, 0);
  for (const z of [-L - 0.02, L + 0.02]) { add(g, LOFT([[0, 0, z, 0.09], [0.02, 2.5, z, 0.08], [0, 5.1, z, 0.06]], 8), 'darkWood'); add(g, LOFT([[0, 4.5, z, 0.02], [0, 0.05, z * 1.55, 0.02]], 4, 1), 'rope'); peg(g, 0, z * 1.55); }
  add(g, CY(0.07, 0.07, L * 2 + 0.3, 8), 'darkWood', 0, T - 0.02, 0, PI / 2, 0, 0);
  for (const s of [-1, 1]) for (const z of [-2.2, 0, 2.2]) { peg(g, s * (W + 0.3), z); add(g, LOFT([[s * (W - 0.3), 0.5, z, 0.018], [s * (W + 0.3), 0.12, z, 0.018]], 4, 1), 'rope'); }
  return g;
}
const peg = (g, x, z) => add(g, CY(0.045, 0.03, 0.35, 6), 'wood', x, 0.1, z, 0.2, 0, x * 0.1);

export function bedroll() {
  const g = G();
  add(g, shape(new THREE.BoxGeometry(2.1, 0.3, 5.0, 8, 3, 14), (v) => { const e = Math.max(0, Math.abs(v.x) - 0.85) / 0.2; v.y *= 1 - 0.5 * e; v.y += Math.sin(v.z * 5) * 0.03 * (v.y > 0 ? 1 : 0); }), 'canvas', 0, 0.16, 0.2);
  // a blanket, turned down at the top
  add(g, SHEET((u, v) => { const x = (u - 0.5) * 2.3, e = Math.max(0, Math.abs(x) - 0.98); return [x, 0.4 - e * 1.6 + Math.sin(v * 21 + u * 5) * 0.025 + 0.06 * Math.sin(u * PI), -1.1 + v * 3.85]; }, 14, 14, 0.06), 'greenCloth');
  add(g, LOFT([[-1.08, 0.4, -1.1, 0.13, 0.09], [0, 0.5, -1.13, 0.14, 0.09], [1.08, 0.4, -1.1, 0.13, 0.09]], 9, 3), 'greenCloth');
  add(g, shape(SP(0.5, 16, 10), (v) => { v.x = Math.sign(v.x) * Math.abs(v.x * 2) ** 0.7 * 0.75; v.y *= 0.42; v.z = Math.sign(v.z) * Math.abs(v.z * 2) ** 0.8 * 0.42; }), 'linen', 0, 0.45, -1.8);
  // a rolled spare and a pack beside it
  add(g, LOFT([[-0.95, 0.3, -2.55, 0.29], [0.35, 0.3, -2.55, 0.3]], 14, 1), 'redCloth');
  for (const x of [-0.65, 0.05]) add(g, TO(0.305, 0.025, 5, 16), 'leather', x, 0.3, -2.55, 0, PI / 2, 0);
  add(g, LOFT([[0.85, 0.02, -2.5, 0.34, 0.26, 0.9], [0.85, 0.4, -2.5, 0.38, 0.3, 0.8], [0.85, 0.72, -2.5, 0.34, 0.27, 0.8], [0.85, 0.82, -2.5, 0.3, 0.2, 0.7]], 12), 'leather');
  return g;
}

export function hayBale() {
  const g = G(), rand = mulberry(5), w = 2.5, h = 1.45, d = 1.65;
  add(g, shape(new THREE.BoxGeometry(w, h, d, 10, 6, 7), (v) => { v.x += (rand() - 0.5) * 0.07; v.y += (rand() - 0.5) * 0.06; v.z += (rand() - 0.5) * 0.07; const c = Math.min(Math.abs(Math.abs(v.x) - 0.6), 0.16) / 0.16; if (Math.abs(v.y) > h * 0.4 || Math.abs(v.z) > d * 0.4) { v.y *= 0.94 + 0.06 * c; v.z *= 0.94 + 0.06 * c; } }), 'straw', 0, h / 2, 0);
  for (const x of [-0.6, 0.6]) {
    for (const s of [-1, 1]) { add(g, RB(0.07, h * 0.97, 0.06, 0.02), 'rope', x, h / 2, s * (d / 2 - 0.02)); add(g, RB(0.07, 0.06, d * 0.98, 0.02), 'rope', x, s > 0 ? h - 0.02 : 0.03, 0); }
    add(g, SP(0.07, 6, 5), 'rope', x, h, 0.2);
  }
  // loose straws standing out of it and lying about
  for (let k = 0; k < 90; k++) {
    const f = k % 3, s = k % 2 ? 1 : -1, x = (rand() - 0.5) * w, y = rand() * h, z = (rand() - 0.5) * d, l = 0.25 + rand() * 0.3;
    const p = f === 0 ? [x, h, z] : f === 1 ? [x, y, s * d / 2] : [s * w / 2, y, z];
    add(g, BX(0.018, l, 0.018), k % 4 ? 'straw' : 'rope', ...p, (rand() - 0.5) * 2.4, rand() * 6, (rand() - 0.5) * 2.4);
  }
  for (let k = 0; k < 26; k++) { const a = rand() * 6.28, r = 1.0 + rand() * 0.7; add(g, BX(0.45, 0.018, 0.022), 'straw', Math.cos(a) * r * 1.2, 0.03, Math.sin(a) * r * 0.9, 0, rand() * 6, 0); }
  return g;
}

// ======================= WALLS AND CORNERS =======================
export function banner(m = 'redCloth') {
  const g = G(), z = -H + WALL_T / 2 + 0.1;
  add(g, CY(0.06, 0.06, 2.5, 10), 'brass', 0, 8.62, z + 0.08, 0, 0, PI / 2);
  for (const s of [-1, 1]) { add(g, TURN([[0.05, 0], [0.12, 0.05], [0.07, 0.12], [0.12, 0.22], [0.01, 0.36]], 9), 'brass', s * 1.24, 8.62, z + 0.08, 0, 0, -s * PI / 2); add(g, LOFT([[s * 1.0, 8.62, z + 0.08, 0.03], [s * 1.0, 8.66, z - 0.1, 0.04]], 6, 1), 'brass'); }
  // the cloth hangs in soft waves and ends in two points
  const wave = (u, v) => z + 0.13 + Math.sin(u * 10 + v * 2) * 0.05 * (0.3 + v);
  const cloth = (u, v) => { const x = (u - 0.5) * 1.95, end = 5.0 - 0.75 * (1 - Math.abs(u - 0.5) * 2); return [x, 8.6 - v * end, wave(u, v)]; };
  add(g, SHEET(cloth, 20, 10, 0.03), m);
  for (const v0 of [0.05, 0.09]) add(g, SHEET((u, v) => { const p = cloth(u, v0 + v * 0.018); return [p[0], p[1], p[2] + 0.02]; }, 20, 1, 0.02), 'gold');
  add(g, SHEET((u, v) => { const p = cloth(u, 0.965 + v * 0.035); return [p[0], p[1], p[2] + 0.02]; }, 20, 1, 0.06), 'gold'); // a gold hem
  for (const s of [-1, 1]) add(g, TURN([[0.012, 0], [0.06, -0.07], [0.045, -0.13], [0.075, -0.34], [0.01, -0.34]].reverse(), 8), 'gold', s * 0.93, 3.62, z + 0.14);
  // a sun in a ring
  const e = G();
  add(e, TO(0.56, 0.035, 5, 28), 'gold');
  add(e, shape(SP(0.2, 14, 8), (v) => { v.z *= 0.3; }), 'gold');
  for (let k = 0; k < 12; k++) add(e, LOFT([[0, 0.24, 0, 0.045, 0.02], [0, k % 2 ? 0.38 : 0.49, 0, 0.004, 0.004]], 4, 1), 'gold', 0, 0, 0, 0, 0, k * PI / 6);
  e.position.set(0, 6.7, z + 0.215);
  g.add(e);
  return g;
}

export function shieldTrophy() {
  const g = G(), z = -H + WALL_T / 2 + 0.15;
  for (const s of [-1, 1]) { const w = blade(2.7, 0.18, 'steel', 'brass'); w.position.set(s * -1.12, 4.95, z); w.rotation.z = s * -0.75; g.add(w); }
  const at = (u, v) => { const t = v < 0.42 ? 1 : Math.sqrt(Math.max(0, 1 - ((v - 0.42) / 0.58) ** 2)) * 0.98 + 0.02, x = (u - 0.5) * 1.8 * t; return [x, 0.95 - v * 2.3, 0.3 - x * x * 0.24]; };
  const sh = G();
  add(sh, SHEET(at, 12, 16, 0.08), 'blueCloth');
  const rim = [];
  for (let k = 0; k <= 6; k++) rim.push([...at(k / 6, 0), 0.06]);
  for (let k = 1; k <= 14; k++) rim.push([...at(1, k / 14), 0.06]);
  for (let k = 13; k >= 0; k--) rim.push([...at(0, k / 14), 0.06]);
  add(sh, LOFT(rim, 6, 1), 'gold');
  // a chevron and three studs
  for (const s of [-1, 1]) add(sh, LOFT([[0, 0.25, 0.33, 0.1, 0.03], [s * 0.42, -0.08, 0.29, 0.1, 0.03], [s * 0.82, -0.42, 0.17, 0.08, 0.03]], 6, 2, [0, 1, 0]), 'gold');
  for (const [x, y] of [[-0.45, 0.58], [0.45, 0.58], [0, -0.6]]) add(sh, shape(SP(0.13, 10, 6), (v) => { v.z *= 0.5; }), 'gold', x, y, 0.33 - x * x * 0.24);
  sh.position.set(0, 6.2, z + 0.05);
  g.add(sh);
  return g;
}

export function cobweb() {
  const g = G(), web = G(), n = 8;
  // threads from the corner, and sagging ones strung between them
  const ray = (k) => { const a = -(k / (n - 1)) * PI / 2, r = 1.9 * (0.78 + 0.22 * Math.cos(k * 2.1)); return [Math.cos(a) * r, Math.sin(a) * r]; };
  for (let k = 0; k < n; k++) { const [x, y] = ray(k); add(web, LOFT([[0, 0, 0, 0.012], [x, y, 0, 0.007]], 3, 1), 'webStrand'); }
  for (let q = 1; q <= 6; q++) for (let k = 0; k < n - 1; k++) {
    if ((q * 3 + k) % 11 === 0) continue; // a few have broken
    const t = q / 6.4, a = ray(k), b = ray(k + 1);
    add(web, LOFT([[a[0] * t, a[1] * t, 0, 0.007], [(a[0] + b[0]) * t * 0.46, (a[1] + b[1]) * t * 0.46, 0.02, 0.006], [b[0] * t, b[1] * t, 0, 0.007]], 3, 2), 'webStrand');
  }
  const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(1.8, 0); s.quadraticCurveTo(0.8, -0.8, 0, -1.8); s.lineTo(0, 0);
  add(web, new THREE.ShapeGeometry(s), 'web');
  web.position.set(-H + WALL_T / 2 + 0.02, WALL_H - 0.05, -H + WALL_T / 2 + 0.02);
  web.lookAt(0, WALL_H - 1.2, 0);
  g.add(noShadow(web));
  return g;
}

// ======================= BONES =======================
export function skullAt(g, x, y, z, s = 1) { skull(g, x, y - 0.03, z, s * 0.8, x); }
export function bones() {
  const g = G(), rand = mulberry(3);
  skull(g, 0.25, 0, 0.45, 0.95, 0.35);
  for (let k = 0; k < 9; k++) {
    const holder = G();
    paint(holder, BONE(0.65 + rand() * 0.6, 0.05), 'bone', 0, 0, 0, PI / 2, 0, 0);
    holder.position.set((rand() - 0.5) * 1.6, 0.07 + (k % 3) * 0.05, (rand() - 0.5) * 1.6 - 0.1); holder.rotation.set((k % 3) * 0.08, rand() * 6, 0);
    g.add(holder);
  }
  // half a ribcage, on its side
  for (let k = 0; k < 5; k++) paint(g, LOFT([[-0.85 + k * 0.2, 0.06, -0.7, 0.03], [-0.85 + k * 0.2, 0.42 - k * 0.03, -0.55, 0.03], [-0.83 + k * 0.2, 0.5 - k * 0.03, -0.25, 0.028], [-0.8 + k * 0.2, 0.3, 0.0, 0.02]], 5, 3), 'bone');
  for (let k = 0; k < 6; k++) paint(g, LOFT([[-0.98 + k * 0.19, 0.08, -0.72, 0.07], [-0.86 + k * 0.19, 0.08, -0.72, 0.07]], 6, 1), 'bone');
  return g;
}

// ======================= LOOT =======================
export function chest(ornate = false, mimic = false) {
  const g = G(), bodyMat = ornate ? 'darkWood' : 'wood', trim = ornate ? 'gold' : 'blackIron';
  const w = 2.4, h = 1.3, d = 1.6;
  // planked box with iron straps, corner plates and feet
  add(g, BX(w - 0.1, h - 0.08, d - 0.1), 'darkWood', 0, h / 2 + 0.02, 0);
  for (const f of [-1, 1]) for (let k = 0; k < 3; k++) { add(g, RB(w - 0.03, 0.39, 0.08, 0.02, 3), bodyMat, 0, 0.29 + k * 0.4, f * (d / 2 - 0.045)); add(g, RB(0.08, 0.39, d - 0.03, 0.02, 3), bodyMat, f * (w / 2 - 0.045), 0.29 + k * 0.4, 0); }
  add(g, RB(w + 0.08, 0.15, d + 0.08, 0.03), trim, 0, 0.1, 0);
  for (const s of [-1, 1]) for (const z of [-1, 1]) add(g, RB(0.24, 0.12, 0.24, 0.03), trim, s * (w / 2 - 0.1), 0.03, z * (d / 2 - 0.1));
  for (const x of [-0.82, 0.82]) for (const z of [-1, 1]) {
    add(g, RB(0.17, h - 0.02, 0.05, 0.015), trim, x, h / 2 + 0.02, z * (d / 2 + 0.008));
    for (const y of [0.35, 0.75, 1.12]) add(g, SP(0.04, 6, 4), trim, x, y, z * (d / 2 + 0.035));
  }
  for (const s of [-1, 1]) { add(g, TO(0.2, 0.035, 6, 14, PI), trim, s * (w / 2 + 0.05), 0.75, 0, PI, PI / 2, 0); add(g, RB(0.05, 0.12, 0.56, 0.015), trim, s * (w / 2 + 0.01), 0.78, 0); }
  for (const z of [-1, 1]) add(g, RB(w + 0.04, 0.08, 0.1, 0.02), trim, 0, h - 0.03, z * (d / 2 - 0.02));
  if (!mimic) {
    add(g, shape(SP(1, 16, 8, 0, PI * 2, 0, PI / 2), (v) => { v.x *= 1.06; v.z *= 0.68; v.y *= 0.2; }), 'gold', 0, h - 0.12, 0);
    const rand = mulberry(9);
    for (let k = 0; k < 24; k++) { const x = (rand() - 0.5) * 1.9, z = (rand() - 0.5) * 1.15; add(g, CY(0.12, 0.12, 0.03, 10), 'gold', x, h + 0.07 - x * x * 0.12 - z * z * 0.2, z, (rand() - 0.5) * 0.9, 0, (rand() - 0.5) * 0.9); }
    if (ornate) for (let k = 0; k < 5; k++) add(g, new THREE.OctahedronGeometry(0.1, 0), ['ruby', 'emerald', 'sapphire'][k % 3], -0.7 + k * 0.35, h + 0.1, (k % 2) * 0.3 - 0.1, k, k, 0);
  } else add(g, RB(w - 0.2, 0.05, d - 0.2, 0.02), 'mimicTongue', 0, h - 0.06, 0);
  // the lid: a barrel of planks on a hinge along the back
  const lid = dyn(G(), { lid: true, mimic });
  lid.position.set(0, h, -d / 2);
  const arc = (x0, x1, r, th, m, nv) => add(lid, SHEET((u, v) => [x0 + (x1 - x0) * u, Math.sin(v * PI) * r * 0.62, d / 2 - Math.cos(v * PI) * r], 1, nv, th), m);
  arc(-w / 2, w / 2, 0.8, 0.09, bodyMat, 14);
  for (let k = 1; k < 7; k++) { const a = (k / 7) * PI; add(lid, RB(w - 0.02, 0.025, 0.03, 0.008), 'darkWood', 0, Math.sin(a) * 0.8 * 0.62 + 0.002, d / 2 - Math.cos(a) * 0.8); } // seams
  for (const s of [-1, 1]) {
    const end = new THREE.Shape(); end.absellipse(0, 0, 0.77, 0.47, 0, PI, false); end.closePath();
    const geo = new THREE.ExtrudeGeometry(end, { depth: 0.08, bevelEnabled: false, curveSegments: 12 }); geo.rotateY(PI / 2);
    add(lid, geo, bodyMat, s > 0 ? w / 2 - 0.1 : -w / 2 + 0.02, 0, d / 2);
    arc(s * 0.82 - 0.09, s * 0.82 + 0.09, 0.835, 0.05, trim, 14);
    arc(s * (w / 2 - 0.02) - 0.05, s * (w / 2 - 0.02) + 0.05, 0.835, 0.06, trim, 14);
    for (let k = 1; k < 6; k++) { const a = (k / 6) * PI; add(lid, SP(0.04, 6, 4), trim, s * 0.82, Math.sin(a) * 0.84 * 0.62 + 0.005, d / 2 - Math.cos(a) * 0.84); }
  }
  for (const z of [0, d]) add(lid, RB(w + 0.04, 0.09, 0.09, 0.02), trim, 0, 0.04, z);
  add(lid, RB(0.36, 0.44, 0.08, 0.03), trim, 0, -0.06, d + 0.045); // the lock
  add(lid, SP(0.05, 8, 6), 'pitBlack', 0, -0.03, d + 0.08).scale.z = 0.3;
  add(lid, BX(0.045, 0.12, 0.02), 'pitBlack', 0, -0.1, d + 0.083);
  if (ornate) for (const [x, y, r] of [[0, 0.24, 0.11], [-0.4, 0.2, 0.08], [0.4, 0.2, 0.08]]) { add(lid, TO(r, 0.025, 5, 14), 'gold', x, y, d - 0.03 - (y - 0.1) * 0.5, -0.5, 0, 0); add(lid, facet(new THREE.IcosahedronGeometry(r * 0.9, 0)), 'ruby', x, y, d - 0.03 - (y - 0.1) * 0.5); }
  if (mimic) {
    for (let k = 0; k < 11; k++) add(lid, LOFT([[-1.02 + k * 0.204, 0.02, d - 0.1, 0.07], [-1.02 + k * 0.204, -0.14, d - 0.05, 0.05], [-1.0 + k * 0.204, -0.3 - (k % 3) * 0.05, d - 0.08, 0.006]], 6, 1), 'teeth');
    add(lid, LOFT([[0, -0.02, 0.3, 0.42, 0.06], [0.03, 0.02, 0.8, 0.4, 0.08], [0.06, 0.05, 1.2, 0.3, 0.07], [0.08, 0.02, 1.42, 0.05, 0.03]], 10, 3), 'mimicTongue');
    for (const s of [-1, 1]) add(lid, SP(0.1, 9, 7), 'eyeRed', s * 0.45, 0.2, d - 0.42);
  }
  g.add(lid);
  if (mimic) for (let k = 0; k < 10; k++) add(g, LOFT([[-0.92 + k * 0.204, h - 0.04, d / 2 - 0.28, 0.065], [-0.92 + k * 0.204, h + 0.17 + (k % 3) * 0.04, d / 2 - 0.27, 0.006]], 6, 1), 'teeth');
  return g;
}

// a heap of coins: a lumpy mound under a crust of loose ones
function heap(g, R, h, coins, seed) {
  const rand = mulberry(seed), up = (d) => h * Math.max(0, 1 - (d / R) ** 1.5);
  const lump = (x, z) => 1 + 0.16 * Math.sin(x * 4 / R + seed) * Math.sin(z * 5 / R + 1);
  add(g, shape(LOFT([[0, 0, 0, R * 0.98], [0, h * 0.28, 0, R * 0.76], [0, h * 0.62, 0, R * 0.46], [0, h * 0.86, 0, R * 0.22], [0, h * 0.95, 0, R * 0.02]], 22, 2), (v) => { const k = lump(v.x, v.z); v.x *= k; v.z *= k; v.y *= k; }), 'gold');
  for (let k = 0; k < coins; k++) {
    const a = k * 2.39996, d = R * 1.12 * Math.sqrt((k + 0.5) / coins), x = Math.cos(a) * d, z = Math.sin(a) * d, r = 0.12 + rand() * 0.03;
    const flat = d > R * 0.95, tilt = flat ? 0.1 : 0.55;
    add(g, CY(r, r, 0.035, 9), 'gold', x, Math.max(0.03, up(d / lump(x, z)) * lump(x, z) + 0.03), z, Math.sin(a) * tilt + (rand() - 0.5) * 0.7, 0, -Math.cos(a) * tilt + (rand() - 0.5) * 0.7);
  }
}
const gem = (g, m, r, x, y, z, a = 0) => add(g, facet(LOFT([[0, -r, 0, 0.004], [0, r * 0.15, 0, r], [0, r * 0.55, 0, r * 0.62]], 7, 1)), m, x, y, z, 0.5 * Math.sin(a), a, 0.6 * Math.cos(a * 2));
const GEMS = ['ruby', 'emerald', 'sapphire', 'amethyst'];

export function coinPile() {
  const g = G();
  heap(g, 0.92, 0.5, 60, 5);
  for (const [x, z, n] of [[0.95, 0.45, 6], [-0.75, 0.75, 4]]) for (let k = 0; k < n; k++) add(g, CY(0.13, 0.13, 0.04, 11), k % 3 === 1 ? 'silver' : 'gold', x + Math.sin(k * 3) * 0.015, 0.03 + k * 0.045, z + Math.cos(k * 5) * 0.015); // neat stacks
  return g;
}

export function gems() {
  const g = G(), rand = mulberry(8);
  // an open box lined with cloth
  add(g, RB(1.05, 0.08, 0.8, 0.02), 'darkWood', 0, 0.05, 0);
  for (const s of [-1, 1]) { add(g, RB(1.05, 0.42, 0.07, 0.02), 'darkWood', 0, 0.26, s * 0.37); add(g, RB(0.07, 0.42, 0.8, 0.02), 'darkWood', s * 0.49, 0.26, 0); for (const z of [-1, 1]) add(g, RB(0.1, 0.45, 0.1, 0.02), 'brass', s * 0.48, 0.26, z * 0.36); }
  add(g, RB(0.92, 0.2, 0.68, 0.05), 'redCloth', 0, 0.24, 0);
  add(g, RB(1.05, 0.07, 0.75, 0.02), 'darkWood', 0, 0.78, -0.62, -1.25, 0, 0);
  for (let k = 0; k < 14; k++) gem(g, GEMS[k % 4], 0.1 + rand() * 0.06, (rand() - 0.5) * 0.76, 0.41 + rand() * 0.1, (rand() - 0.5) * 0.5, k);
  for (let k = 0; k < 9; k++) { const a = -0.5 + k * 0.5, d = 0.8 + rand() * 0.4; gem(g, GEMS[(k * 3) % 4], 0.1 + rand() * 0.07, Math.cos(a) * d, 0.09, Math.sin(a) * d * 0.9 + 0.1, k * 1.7); }
  return g;
}

export function potions() {
  const root = G(), g = dyn(G(), { pickup: true }); // dynamic so it can vanish when drunk in walk mode
  root.add(g);
  const cork = (x, y, z, r) => add(g, TURN([[r * 0.8, y - 0.06], [r, y + 0.02], [r * 1.1, y + 0.1], [r * 0.9, y + 0.13], [0.005, y + 0.13]], 9), 'wood', x, 0, z);
  const neck = (x, y, z, r, s) => { add(g, TURN([[r, y], [r * 0.85, y + 0.12 * s], [r * 0.85, y + 0.22 * s], [r * 1.35, y + 0.25 * s], [r * 1.35, y + 0.3 * s]], 11), 'glass', x, 0, z); add(g, TO(r * 1.05, 0.016, 5, 12), 'rope', x, y + 0.1 * s, z, PI / 2, 0, 0); };
  add(g, TURN([[0.14, 0.01], [0.24, 0.08], [0.27, 0.22], [0.22, 0.38], [0.09, 0.48]], 16, 2), 'potionRed', -0.3, 0, 0);
  neck(-0.3, 0.47, 0, 0.09, 1); cork(-0.3, 0.78, 0, 0.08);
  add(g, facet(LOFT([[0, 0.01, 0, 0.2], [0, 0.06, 0, 0.23], [0, 0.32, 0, 0.17], [0, 0.4, 0, 0.08]], 6, 1)), 'potionBlue', 0.2, 0, 0.27);
  neck(0.2, 0.39, 0.27, 0.075, 0.8); cork(0.2, 0.64, 0.27, 0.07);
  add(g, TURN([[0.11, 0.01], [0.14, 0.05], [0.14, 0.62], [0.07, 0.72]], 14), 'potionGreen', 0.27, 0, -0.25);
  neck(0.27, 0.71, -0.25, 0.065, 0.7); cork(0.27, 0.92, -0.25, 0.06);
  return root;
}

function crownOn(g, x, y, z, r, rz = 0) {
  const c = G(), n = 8;
  add(c, TURN([[r * 0.93, 0], [r, 0.02], [r * 1.0, 0.06], [r * 0.97, 0.08], [r * 1.02, 0.24], [r * 0.97, 0.24], [r * 0.92, 0.06], [r * 0.93, 0]], 28), 'gold');
  for (let k = 0; k < n; k++) {
    const a = (k / n) * PI * 2, s = Math.sin(a), q = Math.cos(a);
    add(c, LOFT([[s * r, 0.2, q * r, r * 0.3, 0.025], [s * r * 1.06, 0.34, q * r * 1.06, r * 0.13, 0.022], [s * r * 1.12, 0.48, q * r * 1.12, 0.012, 0.012]], 6, 1, [q, 0, -s]), 'gold');
    add(c, SP(0.045, 7, 5), 'gold', s * r * 1.13, 0.5, q * r * 1.13);
    add(c, facet(new THREE.OctahedronGeometry(0.06, 0)), k % 2 ? 'sapphire' : 'ruby', s * r * 1.02, 0.15, q * r * 1.02, 0, a, 0).scale.z = 0.6;
  }
  c.position.set(x, y, z); c.rotation.z = rz;
  g.add(c);
}

export function hoard() {
  const g = G(), rand = mulberry(17);
  heap(g, 2.7, 1.55, 150, 17);
  for (let k = 0; k < 18; k++) { const a = rand() * PI * 2, r = 0.4 + rand() * 1.9; gem(g, GEMS[k % 4], 0.13 + rand() * 0.07, Math.cos(a) * r, 1.62 * (1 - (r / 2.75) ** 1.5) + 0.1, Math.sin(a) * r, k); }
  goblet(g, 1.05, 0.85, 0.75, 0.75).rotation.set(0.35, 0, -0.5);
  goblet(g, -1.5, 0.45, 1.0, 0.65, 'silver').rotation.set(1.3, 0, 0.5);
  crownOn(g, -0.15, 1.5, 0.0, 0.36, 0.16);
  const sw = blade(1.9, 0.16, 'steel', 'gold'); sw.position.set(-1.0, 2.45, -0.7); sw.rotation.set(0.25, 0.5, PI - 0.35); g.add(sw);
  const sh = roundShield(0.62, 'darkWood', 'gold'); sh.position.set(1.15, 0.95, -0.95); sh.rotation.set(-0.5, 0, -0.75); g.add(sh);
  return g;
}

export function crownPedestal() {
  const g = G();
  column(g, 'paleStone', 3.05, 0.46, 0, 0, 1.3);
  add(g, RB(1.5, 0.14, 1.5, 0.04), 'darkStone', 0, 0.07, 0);
  add(g, shape(new THREE.BoxGeometry(0.95, 0.26, 0.95, 8, 3, 8), (v) => { const e = 1 - 0.22 * ((v.x / 0.475) ** 4 + (v.z / 0.475) ** 4); v.y *= e; if (Math.abs(v.x) < 0.2 && Math.abs(v.z) < 0.2) v.y *= 0.85; }), 'redCloth', 0, 3.17, 0);
  for (const x of [-1, 1]) for (const z of [-1, 1]) add(g, TURN([[0.01, -0.02], [0.05, -0.08], [0.03, -0.11], [0.06, -0.26], [0.01, -0.26]].reverse(), 7), 'gold', x * 0.47, 3.16, z * 0.47);
  crownOn(g, 0, 3.27, 0, 0.36);
  return g;
}

export function swordInStone() {
  const g = G();
  add(g, ROCK(1.2, 3, 21, 13), 'rock', 0, 0.45, 0).scale.set(1.15, 0.8, 1.05);
  for (let k = 0; k < 4; k++) add(g, ROCK(0.36 - k * 0.04, 1, k + 7), k % 2 ? 'mossRock' : 'rock', Math.cos(k * 1.7 + 0.4) * 1.25, 0.1, Math.sin(k * 1.7 + 0.4) * 1.1).scale.y = 0.7;
  const s = blade(2.6, 0.24, 'steel', 'gold');
  for (const q of [-1, 1]) add(s, facet(new THREE.OctahedronGeometry(0.07, 0)), 'sapphire', 0, 0.1, q * 0.055);
  s.scale.setScalar(1.12);
  s.position.set(0.12, 3.55, 0);
  s.rotation.z = PI - 0.07;
  g.add(s);
  return g;
}

export function idol() {
  const g = G();
  add(g, RB(0.72, 0.12, 0.72, 0.03), 'darkStone', 0, 0.06, 0);
  add(g, RB(0.58, 0.12, 0.58, 0.03), 'gold', 0, 0.17, 0);
  // a squat god: crossed legs, hands on the belly, a tall headdress
  add(g, LOFT([[0, 0.22, 0, 0.26, 0.2], [0, 0.34, 0, 0.23, 0.18], [0, 0.55, 0, 0.17, 0.14], [0, 0.72, 0, 0.22, 0.14], [0, 0.82, 0, 0.09, 0.08], [0, 0.9, 0, 0.08, 0.07]], 14), 'gold');
  for (const s of [-1, 1]) {
    add(g, LOFT([[s * 0.1, 0.28, 0.02, 0.1], [s * 0.3, 0.29, 0.16, 0.085], [s * 0.05, 0.27, 0.27, 0.06]], 8, 3), 'gold');
    add(g, LOFT([[s * 0.2, 0.74, 0, 0.06], [s * 0.29, 0.56, 0.05, 0.05], [s * 0.05, 0.47, 0.17, 0.045]], 7, 3), 'gold');
    add(g, SP(0.036, 8, 6), 'emerald', s * 0.065, 1.03, 0.135);
    add(g, TO(0.05, 0.016, 5, 10), 'gold', s * 0.17, 0.94, 0.01);
  }
  add(g, shape(SP(0.17, 14, 10), (v) => { v.y *= 1.05; v.z *= 0.92; }), 'gold', 0, 1.0, 0);
  add(g, LOFT([[0, 1.0, 0.15, 0.022], [0, 0.95, 0.19, 0.035], [0, 0.93, 0.16, 0.03]], 6), 'gold');
  add(g, BX(0.13, 0.022, 0.03), 'darkStone', 0, 0.895, 0.15);
  add(g, TURN([[0.17, 1.08], [0.2, 1.1], [0.2, 1.15], [0.15, 1.17], [0.17, 1.3], [0.11, 1.4], [0.02, 1.44]], 14), 'gold');
  for (let k = 0; k < 9; k++) { const a = (k / 8 - 0.5) * PI * 1.15; add(g, LOFT([[Math.sin(a) * 0.17, 1.02 + Math.cos(a) * 0.14, -0.06, 0.035, 0.015], [Math.sin(a) * 0.36, 1.05 + Math.cos(a) * 0.36, -0.08, 0.05, 0.012], [Math.sin(a) * 0.43, 1.06 + Math.cos(a) * 0.43, -0.08, 0.004]], 5, 1, [Math.cos(a), -Math.sin(a), 0]), 'gold'); }
  return g;
}

export function urn() {
  const g = G();
  add(g, TURN([[0.34, 0], [0.36, 0.06], [0.27, 0.14], [0.42, 0.42], [0.64, 0.8], [0.72, 1.12], [0.66, 1.42], [0.44, 1.64], [0.3, 1.76], [0.29, 1.88], [0.42, 2.0], [0.43, 2.05], [0.36, 2.05], [0.24, 1.9], [0.02, 1.85]], 24, 2), 'clay');
  // painted bands and a zigzag, two handles
  for (const [y, r, m] of [[0.78, 0.635, 'pip'], [1.4, 0.675, 'pip'], [0.72, 0.6, 'gold']]) hoop(g, r, y, 0.045, m, 24, 0.012);
  for (let k = 0; k < 14; k++) { const a0 = (k / 14) * PI * 2, a1 = ((k + 1) / 14) * PI * 2, y0 = k % 2 ? 1.0 : 1.24, y1 = k % 2 ? 1.24 : 1.0, R = (y) => 0.732 - Math.abs(y - 1.12) * 0.09; add(g, LOFT([[Math.sin(a0) * R(y0), y0, Math.cos(a0) * R(y0), 0.018], [Math.sin((a0 + a1) / 2) * 0.735, 1.12, Math.cos((a0 + a1) / 2) * 0.735, 0.018], [Math.sin(a1) * R(y1), y1, Math.cos(a1) * R(y1), 0.018]], 4, 1), 'pip'); }
  for (const s of [-1, 1]) add(g, LOFT([[s * 0.36, 1.93, 0, 0.05], [s * 0.66, 1.92, 0, 0.05], [s * 0.76, 1.66, 0, 0.045], [s * 0.6, 1.42, 0, 0.055]], 7, 3), 'clay');
  return g;
}

// ======================= GRAVES AND RUINS =======================
export function gravestone(seed = 1) {
  const g = G();
  const s = new THREE.Shape();
  s.moveTo(-0.8, 0); s.lineTo(0.8, 0); s.lineTo(0.8, 2.05); s.lineTo(0.68, 2.15); s.absarc(0, 2.15, 0.68, 0, PI, false); s.lineTo(-0.8, 2.05); s.lineTo(-0.8, 0);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.26, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2, curveSegments: 12 });
  geo.translate(0, 0, -0.13);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 3, uv.getY(i) / 3);
  const st = G();
  add(st, geo, 'mossRock', 0, 0.12, 0);
  // a ringed cross and lines of lettering, standing a little proud of the face
  add(st, RB(0.13, 0.92, 0.07, 0.02), 'darkStone', 0, 2.1, 0.205);
  add(st, RB(0.62, 0.13, 0.066, 0.02), 'darkStone', 0, 2.28, 0.205);
  add(st, TO(0.2, 0.035, 5, 18), 'darkStone', 0, 2.28, 0.205);
  for (let k = 0; k < 4; k++) add(st, RB([0.9, 1.05, 0.8, 0.5][k], 0.07, 0.05, 0.015), 'darkStone', 0, 1.42 - k * 0.21, 0.2);
  st.position.z = -0.4; st.rotation.set(-0.03, 0, (seed % 3 - 1) * 0.06);
  g.add(st);
  add(g, RB(1.95, 0.28, 0.7, 0.07), 'mossRock', 0, 0.1, -0.4);
  // the mound, a few stones round it, dry flowers
  add(g, shape(SP(1, 16, 8, 0, PI * 2, 0, PI / 2), (v) => { v.x *= 0.82; v.z *= 1.35; v.y *= 0.24; v.y += v.y > 0.02 ? Math.sin(v.x * 9 + v.z * 7) * 0.02 : 0; }), 'dirt', 0, 0, 1.05);
  for (let k = 0; k < 9; k++) { const a = -0.3 + (k / 8) * (PI + 0.6); add(g, ROCK(0.13 + (k % 3) * 0.03, 1, k + seed), 'mossRock', Math.cos(a) * 0.95, 0.06, 1.1 + Math.sin(a) * 1.3); }
  for (let k = 0; k < 4; k++) { add(g, LOFT([[0.1 + k * 0.05, 0.24, 0.45, 0.014], [-0.2 + k * 0.1, 0.3, 0.1 + k * 0.02, 0.012]], 3, 1), 'leaf'); add(g, SP(0.06, 6, 5), k % 2 ? 'linen' : 'redCloth', -0.2 + k * 0.1, 0.31, 0.1 + k * 0.02); }
  return g;
}

export function ruinedColumn() {
  const g = G(), n = 14;
  const fluted = (rings, brk) => {
    const geo = LOFT(rings, n * 2, 1), p = geo.attributes.position, W = n * 2 + 1, last = rings.length - 1;
    for (let i = 0; i <= last; i++) for (let j = 0; j < W; j++) { const v = i * W + j; if (j % 2) p.setXYZ(v, p.getX(v) * 0.9, p.getY(v), p.getZ(v) * 0.9); if (brk && i === last) { const x = p.getX(v), z = p.getZ(v); p.setY(v, p.getY(v) + x * 0.75 + Math.sin(z * 7 + x * 3) * 0.16); } }
    geo.computeVertexNormals();
    return geo;
  };
  add(g, RB(2.2, 0.4, 2.2, 0.07), 'paleStone', 0, 0.2, 0);
  add(g, TURN([[1.02, 0.38], [1.06, 0.52], [1.0, 0.64], [0.9, 0.7], [0.92, 0.8], [0.84, 0.9]], 24), 'paleStone');
  add(g, fluted([[0, 0.86, 0, 0.8], [0, 2.6, 0, 0.77], [0, 4.5, 0, 0.73]], true), 'paleStone');
  const drum = add(g, fluted([[0, 0, 0, 0.76], [0, 1.5, 0, 0.74]], false), 'paleStone', 1.05, 0.7, 0.95, PI / 2, 0.6, 0);
  drum.rotation.order = 'YXZ';
  add(drum, CY(0.7, 0.7, 0.05, 20), 'paleStone', 0, 1.5, 0);
  for (let k = 0; k < 7; k++) add(g, ROCK(0.12 + (k % 3) * 0.07, 1, k + 3), 'paleStone', Math.cos(k * 1.1 + 2) * 1.35, 0.08, Math.sin(k * 1.1 + 2) * 1.25);
  return g;
}
