import * as THREE from 'three';
import { CELL, WALL_H, WALL_T, mulberry } from './config.js';
import { mat, clipMat } from './materials.js';
import { G, add, BX, CY, SP, CO, TO, LA, ICO, extrudeWall, dyn, noShadow } from './geom.js';
import { table } from './furniture.js';
// the everyday furniture is modelled in furniture.js
export { table, roundTable, chair, bench, bed, bookshelf, throne } from './furniture.js';
// free-standing things are in props.js, trees, plants and rocks in nature.js
export { brazier, candelabra, candles, chandelier, campfire, lanternPost, barrel, crates, weaponRack, cauldron, anvil, lectern, altar, well, fountain, sarcophagus, statue, pillar, cage, tent, bedroll, hayBale, banner, shieldTrophy, cobweb, skullAt, bones, chest, coinPile, gems, potions, hoard, crownPedestal, swordInStone, idol, urn, gravestone, ruinedColumn } from './props.js';
export { oak, pine, deadTree, palm, cactus, boulder, rocks, bush, standingStone, redMushrooms, glowShrooms, reeds, flowers, crystalCluster, stump, logPile } from './nature.js';
import { RB, LOFT, TURN } from './sculpt.js';
import { column, stoneKnight, skullAt } from './props.js';
import { hedgeLeaves, ROCK } from './nature.js';

const H = CELL / 2;
const PI = Math.PI;
// Two faces of different materials in one plane flicker (z-fighting). Where a trim or a sill meets
// the wall opening it frames, it overlaps the opening by this much instead of ending flush with it.
const LIP = 0.03;

// ---------- shared bits ----------
// Every flame shares these two shapes and takes its size from the mesh scale, so world.js can
// draw all flames of one colour as a single instanced batch (it groups by geometry and material).
const tongue = (r, h, seg, lean) => LA([[0, -0.5], [0.62, -0.44], [0.95, -0.27], [0.92, -0.08], [0.6, 0.14], [0.27, 0.33], [0, 0.56]].map(([x, y]) => [x * r, y * h]), seg).applyMatrix4(new THREE.Matrix4().makeShear(0, lean, 0, 0, 0, 0));
const FLAME_OUTER = tongue(0.22, 0.75, 8, 0);
const FLAME_CORE = tongue(0.12, 0.42, 6, 0);
export function flame(scale = 1, kind = 'flame') {
  const f = dyn(G(), { flame: true });
  const outer = add(f, FLAME_OUTER, kind === 'blue' ? 'blueFlame' : kind === 'green' ? 'greenFlame' : 'flame', 0, 0.36 * scale, 0);
  const core = add(f, FLAME_CORE, 'flameCore', 0, 0.26 * scale, 0); // base clear of the outer cone's base
  outer.scale.setScalar(scale);
  core.scale.setScalar(scale);
  return noShadow(f);
}

export function candle(parent, x, y, z, h = 0.5, r = 0.07) {
  add(parent, TURN([[r * 1.3, 0], [r * 1.05, h * 0.08], [r, h * 0.9], [r * 1.08, h * 0.97], [r * 0.9, h], [0.01, h - r * 0.3]], 9), 'wax', x, y, z);
  for (let k = 0; k < 3; k++) { const a = k * 2.3 + x * 5; add(parent, LOFT([[0, h * 0.97, 0, r * 0.22], [0, h * (0.8 - k * 0.15), 0, r * 0.26], [0, h * (0.72 - k * 0.16), 0, r * 0.06]], 5, 1), 'wax', x + Math.cos(a) * r * 0.98, y, z + Math.sin(a) * r * 0.98); }
  const f = flame(0.35);
  f.position.set(x, y + h, z);
  parent.add(f);
}

// ======================= FLOORS =======================
export function floorTile(matName) {
  const g = G();
  add(g, BX(CELL, 0.24, CELL), matName, 0, -0.12 + 0.12, 0);
  return g;
}

export function waterTile(kind) {
  const g = G();
  add(g, BX(CELL, 0.1, CELL), 'darkStone', 0, -1.2, 0);
  if (kind === 'lava') {
    add(g, BX(CELL, 0.05, CELL), 'lava', 0, -0.05, 0);
  } else {
    const s = add(g, new THREE.PlaneGeometry(CELL, CELL), 'water', 0, 0.0, 0, -PI / 2);
    s.userData.noShadow = true;
  }
  return g;
}

export function pitTile() {
  const g = G();
  const depth = 5;
  add(g, BX(CELL, 0.1, CELL), 'pitBlack', 0, -depth, 0);
  const side = new THREE.PlaneGeometry(CELL, depth);
  add(g, side, 'darkStone', 0, -depth / 2, -H, 0, 0, 0);
  add(g, side, 'darkStone', 0, -depth / 2, H, 0, PI, 0);
  add(g, side, 'darkStone', -H, -depth / 2, 0, 0, PI / 2, 0);
  add(g, side, 'darkStone', H, -depth / 2, 0, 0, -PI / 2, 0);
  return g;
}

// ======================= WALLS (edge, along x) =======================
export function plainWall(m, h = WALL_H, t = WALL_T) {
  const g = G();
  add(g, BX(CELL, h, t), clipMat(m), 0, h / 2, 0);
  return g;
}

export function caveWall() {
  const g = G();
  const geo = new THREE.BoxGeometry(CELL + 0.3, WALL_H, 1.3, 6, 12, 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = Math.sin(y * 1.7 + x * 0.9) * 0.18 + Math.sin(y * 3.1 - x * 2.3) * 0.1 + Math.cos(x * 4.7 + y * 0.5) * 0.08;
    if (Math.abs(z) > 0.5) p.setZ(i, z + Math.sign(z) * n);
    if (y > WALL_H / 2 - 0.1) p.setY(i, y + Math.sin(x * 3) * 0.3);
  }
  geo.computeVertexNormals();
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.1, uv.getY(i) * WALL_H / 3);
  add(g, geo, clipMat('caveRock'), 0, WALL_H / 2, 0);
  return g;
}

export function palisade() {
  const g = G();
  const rand = mulberry(7);
  const logs = Math.round(CELL / 0.62);
  for (let k = 0; k < logs; k++) {
    const x = -H + (k + 0.5) * (CELL / logs);
    const h = 8.6 + rand() * 1.2;
    add(g, CY(0.3, 0.32, h, 8), clipMat('log'), x, h / 2, 0, 0, rand() * 6, 0);
    add(g, CO(0.3, 0.9, 8), clipMat('log'), x, h + 0.45, 0);
  }
  add(g, BX(CELL, 0.3, 0.2), clipMat('darkWood'), 0, 2.5, 0.35);
  add(g, BX(CELL, 0.3, 0.2), clipMat('darkWood'), 0, 6.8, 0.35);
  return g;
}

export function ironBars() {
  const g = G();
  add(g, BX(CELL, 0.6, WALL_T), clipMat('stoneWall'), 0, 0.3, 0);
  add(g, BX(CELL, 1.2, WALL_T), clipMat('stoneWall'), 0, WALL_H - 0.6, 0);
  const bars = Math.round(CELL / 0.45);
  for (let k = 0; k < bars; k++) add(g, CY(0.06, 0.06, WALL_H - 1.8, 6), clipMat('blackIron'), -H + (k + 0.5) * (CELL / bars), WALL_H / 2 - 0.3, 0);
  add(g, BX(CELL, 0.12, 0.16), clipMat('blackIron'), 0, 4.5, 0);
  return g;
}

export function lowWall() {
  const g = G();
  add(g, BX(CELL, 3, 0.8), clipMat('stoneWall'), 0, 1.5, 0);
  add(g, BX(CELL + 0.1, 0.25, 1.0), clipMat('darkStone'), 0, 3.1, 0);
  return g;
}

export function crumbledWall() {
  const g = G();
  add(g, BX(CELL, 2.2, 0.8), clipMat('stoneWall'), 0, 1.1, 0);
  add(g, BX(2.4, 2.0, 0.8), clipMat('stoneWall'), -1.3, 3.2, 0);
  add(g, BX(1.2, 1.2, 0.8), clipMat('stoneWall'), -1.9, 4.8, 0);
  add(g, BX(0.9, 0.8, 0.8), clipMat('stoneWall'), 1.6, 2.6, 0);
  add(g, ROCK(0.45, 1, 3), 'stone', 0.9, 0.3, 0.8);
  add(g, ROCK(0.33, 1, 4), 'stone', 0.3, 0.2, 0.9);
  return g;
}

export function woodFence() {
  const g = G();
  add(g, BX(CELL, 0.25, 0.15), 'darkWood', 0, 1.4, 0);
  add(g, BX(CELL, 0.25, 0.15), 'darkWood', 0, 2.9, 0);
  for (let k = 0; k < 5; k++) add(g, BX(0.4, 3.2, 0.1), 'wood', -H + (k + 0.5) * (CELL / 5), 1.8, 0.1);
  return g;
}

export function hedgeWall() {
  const g = G();
  add(g, BX(CELL, 5, 1.6), clipMat('hedge'), 0, 2.5, 0);
  hedgeLeaves(g, clipMat('darkLeaf'), CELL, 5, 1.6);
  return g;
}

// ---------- posts at grid vertices ----------
export function post(m, w, h) {
  const g = G();
  add(g, BX(w, h, w), clipMat(m), 0, h / 2, 0);
  return g;
}
export function logPost() {
  const g = G();
  add(g, CY(0.36, 0.38, 10.4, 8), clipMat('log'), 0, 5.2, 0);
  add(g, CO(0.36, 1, 8), clipMat('log'), 0, 10.9, 0);
  return g;
}
export function fencePost() {
  const g = G();
  add(g, BX(0.35, 3.6, 0.35), 'darkWood', 0, 1.8, 0);
  add(g, CO(0.26, 0.4, 4), 'darkWood', 0, 3.8, 0, 0, PI / 4, 0);
  return g;
}
export function cavePost() {
  const g = G();
  add(g, ICO(1.0, 1, 0.25, 9).scale(1, 5.2, 1), clipMat('caveRock'), 0, 5, 0);
  return g;
}

// ======================= DOORS / OPENINGS =======================
const OPEN_W = 3.4, OPEN_H = 7.4; // a door in a 5 ft square

function doorFrame(g, f, trim = true) {
  const jw = (CELL - OPEN_W) / 2;
  add(g, BX(jw, WALL_H, WALL_T), clipMat(f), -H + jw / 2, WALL_H / 2, 0);
  add(g, BX(jw, WALL_H, WALL_T), clipMat(f), H - jw / 2, WALL_H / 2, 0);
  add(g, BX(OPEN_W, WALL_H - OPEN_H, WALL_T), clipMat(f), 0, (WALL_H + OPEN_H) / 2, 0);
  if (trim) {
    const t = WALL_T + 0.16;
    add(g, BX(0.22, OPEN_H + 0.1, t), clipMat('darkStone'), -OPEN_W / 2 - 0.06, OPEN_H / 2, 0);
    add(g, BX(0.22, OPEN_H + 0.1, t), clipMat('darkStone'), OPEN_W / 2 + 0.06, OPEN_H / 2, 0);
    add(g, BX(OPEN_W + 0.56, 0.32, t), clipMat('darkStone'), 0, OPEN_H + 0.1, 0);
  }
}

function leaf(w, h, leafMat, studs) {
  const l = G();
  add(l, BX(w, h, 0.22), clipMat(leafMat), w / 2, h / 2, 0);
  for (const y of [1.2, h - 1.2]) add(l, BX(w - 0.1, 0.22, 0.28), clipMat('blackIron'), w / 2, y, 0);
  add(l, TO(0.16, 0.035, 6, 12), clipMat('brass'), w - 0.35, 3.4, 0.16);
  add(l, TO(0.16, 0.035, 6, 12), clipMat('brass'), w - 0.35, 3.4, -0.16);
  if (studs) for (let a = 0; a < 4; a++) for (let b = 0; b < 6; b++) add(l, SP(0.05, 6, 4), clipMat('blackIron'), 0.3 + a * (w - 0.6) / 3, 0.8 + b * (h - 1.6) / 5, 0.12);
  return l;
}

export function swingDoor(f, leafMat = 'planks', studs = false) {
  const g = G();
  doorFrame(g, f);
  const pivot = dyn(G(), { door: 'swing', open: -1.75 });
  pivot.position.set(-OPEN_W / 2, 0.02, 0);
  pivot.add(leaf(OPEN_W, OPEN_H - 0.05, leafMat, studs));
  g.add(pivot);
  return g;
}

// an iron-bound door with a brass lock on both faces; it needs a key in walk mode
export function lockedDoor(f) {
  const g = G();
  doorFrame(g, f);
  const pivot = dyn(G(), { door: 'swing', open: -1.75 });
  pivot.position.set(-OPEN_W / 2, 0.02, 0);
  pivot.add(leaf(OPEN_W, OPEN_H - 0.05, 'darkWood', true));
  add(pivot, BX(OPEN_W - 0.1, 0.24, 0.3), clipMat('blackIron'), OPEN_W / 2, 3.95, 0);
  for (const sz of [-1, 1]) {
    add(pivot, BX(0.5, 0.62, 0.1), clipMat('brass'), OPEN_W - 0.95, 3.95, sz * 0.2);
    add(pivot, TO(0.17, 0.045, 6, 12, PI), clipMat('brass'), OPEN_W - 0.95, 4.26, sz * 0.2);
    add(pivot, CY(0.06, 0.06, 0.04, 8), clipMat('pitBlack'), OPEN_W - 0.95, 3.9, sz * 0.26, PI / 2, 0, 0);
  }
  g.add(pivot);
  return g;
}

export function doubleDoor(f) {
  const g = G();
  doorFrame(g, f);
  const w = OPEN_W / 2;
  const p1 = dyn(G(), { door: 'swing', open: -1.65 });
  p1.position.set(-OPEN_W / 2, 0.02, 0);
  p1.add(leaf(w, OPEN_H - 0.05, 'darkWood', true));
  const p2 = dyn(G(), { door: 'swing', open: 1.65 });
  p2.position.set(OPEN_W / 2, 0.02, 0);
  const l2 = leaf(w, OPEN_H - 0.05, 'darkWood', true);
  l2.scale.x = -1;
  p2.add(l2);
  g.add(p1, p2);
  return g;
}

export function portcullis(f) {
  const g = G();
  doorFrame(g, f);
  const grid = dyn(G(), { door: 'slide', open: 6.4 });
  for (let k = 0; k < 8; k++) {
    const x = -OPEN_W / 2 + 0.18 + k * (OPEN_W - 0.36) / 7;
    add(grid, CY(0.07, 0.07, OPEN_H, 6), clipMat('blackIron'), x, OPEN_H / 2, 0);
    add(grid, CO(0.09, 0.3, 6), clipMat('blackIron'), x, -0.1, 0, PI, 0, 0);
  }
  for (const y of [1.5, 3.5, 5.5]) add(grid, BX(OPEN_W, 0.12, 0.12), clipMat('blackIron'), 0, y, 0);
  g.add(grid);
  return g;
}

function archShape(halfW, springY, wallH = WALL_H) {
  const s = new THREE.Shape();
  s.moveTo(-H, 0);
  s.lineTo(-halfW, 0);
  s.lineTo(-halfW, springY);
  s.absarc(0, springY, halfW, PI, 0, true);
  s.lineTo(halfW, 0);
  s.lineTo(H, 0);
  s.lineTo(H, wallH);
  s.lineTo(-H, wallH);
  s.lineTo(-H, 0);
  return s;
}

export function archway(f) {
  const g = G();
  const AW = 1.75; // half the opening
  add(g, extrudeWall(archShape(AW, 6.0), WALL_T), clipMat(f), 0, 0, 0);
  const trimShape = new THREE.Shape();
  // the trim reaches a little into the opening (LIP), so its inner face covers the wall's
  trimShape.absarc(0, 0, AW + 0.25, 0, PI, false);
  trimShape.lineTo(-AW + LIP, 0);
  trimShape.absarc(0, 0, AW - LIP, PI, 0, true);
  trimShape.lineTo(AW + 0.25, 0);
  const trim = extrudeWall(trimShape, WALL_T + 0.2);
  add(g, trim, clipMat('darkStone'), 0, 6.0, 0);
  const jw = 0.25 + LIP;
  add(g, BX(jw, 6.0, WALL_T + 0.2), clipMat('darkStone'), -AW - 0.25 + jw / 2, 3.0, 0);
  add(g, BX(jw, 6.0, WALL_T + 0.2), clipMat('darkStone'), AW + 0.25 - jw / 2, 3.0, 0);
  add(g, BX(0.5, 0.7, WALL_T + 0.3), clipMat('darkStone'), 0, 6.0 + AW + 0.25, 0);
  return g;
}

export function windowWall(f, stained = false) {
  const g = G();
  const s = new THREE.Shape();
  s.moveTo(-H, 0); s.lineTo(H, 0); s.lineTo(H, WALL_H); s.lineTo(-H, WALL_H); s.lineTo(-H, 0);
  const hole = new THREE.Path();
  const hw = 1.0, y0 = 3.4, ys = 6.4;
  hole.moveTo(-hw, y0);
  hole.lineTo(hw, y0);
  hole.lineTo(hw, ys);
  hole.absarc(0, ys, hw, 0, PI, false);
  hole.lineTo(-hw, y0);
  s.holes.push(hole);
  add(g, extrudeWall(s, WALL_T), clipMat(f), 0, 0, 0);
  add(g, BX(hw * 2 + 0.4, 0.2, WALL_T + 0.35), clipMat('darkStone'), 0, y0 - 0.1 + LIP, 0);
  if (stained) {
    const gs = new THREE.Shape();
    gs.moveTo(-hw, y0); gs.lineTo(hw, y0); gs.lineTo(hw, ys); gs.absarc(0, ys, hw, 0, PI, false); gs.lineTo(-hw, y0);
    const glass = add(g, new THREE.ShapeGeometry(gs), clipMat('stainedGlass'), 0, 0, 0);
    glass.userData.noShadow = true;
    add(g, BX(0.06, ys + hw - y0, 0.08), clipMat('blackIron'), 0, (y0 + ys + hw) / 2, 0);
    add(g, BX(hw * 2, 0.06, 0.08), clipMat('blackIron'), 0, 5.0, 0);
  } else {
    for (const x of [-0.6, -0.2, 0.2, 0.6]) add(g, CY(0.045, 0.045, ys + hw - y0, 6), clipMat('blackIron'), x, (y0 + ys + hw) / 2, 0);
    add(g, BX(hw * 2, 0.08, 0.1), clipMat('blackIron'), 0, 5.2, 0);
  }
  return g;
}

export function secretDoor(f) {
  const g = G();
  doorFrame(g, f, false);
  const pivot = dyn(G(), { door: 'swing', open: 1.57 });
  pivot.position.set(0, 0, 0);
  add(pivot, BX(OPEN_W, OPEN_H, WALL_T * 0.95), clipMat(f), 0, OPEN_H / 2, 0);
  g.add(pivot);
  return g;
}

// ======================= LIGHTS =======================
export function wallTorch() {
  const g = G();
  const z = -H + WALL_T / 2;
  add(g, BX(0.35, 0.6, 0.1), 'blackIron', 0, 5.6, z + 0.05);
  add(g, BX(0.08, 0.08, 0.5), 'blackIron', 0, 5.6, z + 0.3);
  const handle = G();
  add(handle, CY(0.07, 0.05, 1.3, 6), 'darkWood', 0, 0, 0);
  add(handle, CY(0.11, 0.08, 0.3, 6), 'rope', 0, 0.55, 0);
  handle.position.set(0, 6.0, z + 0.55);
  handle.rotation.x = 0.35;
  g.add(handle);
  const f = flame(0.9);
  f.position.set(0, 6.75, z + 0.82);
  g.add(f);
  return g;
}

export function hangingLantern() {
  const g = G();
  const y = 6.6;
  add(g, CY(0.03, 0.03, WALL_H - y - 1, 4), 'blackIron', 0, (WALL_H + y + 1) / 2, 0);
  lantern(g, 0, y, 0);
  return g;
}

export function lantern(g, x, y, z) {
  add(g, TURN([[0.3, -0.05], [0.33, 0], [0.33, 0.05], [0.26, 0.09], [0.01, 0.09]], 12), 'blackIron', x, y, z);
  add(g, TURN([[0.27, 0.88], [0.36, 0.9], [0.35, 0.95], [0.2, 1.08], [0.13, 1.12], [0.13, 1.2], [0.05, 1.26], [0.02, 1.28]], 12), 'blackIron', x, y, z);
  add(g, TO(0.1, 0.022, 5, 12), 'blackIron', x, y + 1.36, z);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * PI * 2;
    add(g, CY(0.022, 0.022, 0.85, 5), 'blackIron', x + Math.cos(a) * 0.28, y + 0.47, z + Math.sin(a) * 0.28);
  }
  for (const q of [0.33, 0.62]) add(g, TO(0.28, 0.014, 4, 18), 'blackIron', x, y + q, z, PI / 2, 0, 0);
  const gl = add(g, CY(0.25, 0.25, 0.8, 12), 'glass', x, y + 0.48, z);
  gl.userData.noShadow = true;
  add(g, CY(0.07, 0.08, 0.14, 8), 'wax', x, y + 0.15, z);
  const f = flame(0.5);
  f.position.set(x, y + 0.2, z);
  g.add(f);
}

// ======================= FURNITURE =======================
export function rug() {
  const g = G();
  const geo = new THREE.BoxGeometry(2 * CELL - 0.5, 0.05, 3 * CELL - 0.6);
  add(g, geo, 'rug', 0, 0.03, 0);
  for (const z of [-1, 1]) for (let k = 0; k < 10; k++) add(g, BX(0.05, 0.02, 0.35), 'linen', -2.4 + k * 0.53, 0.03, z * (4.2 + 0.18));
  return g;
}

export function stairsUp() {
  const g = G();
  const steps = 10, run = (2 * CELL) / steps, rise = 0.7;
  for (let k = 0; k < steps; k++) add(g, BX(CELL - 0.2, rise * (k + 1), run), 'stoneWall', 0, rise * (k + 1) / 2, CELL - run / 2 - k * run);
  for (const x of [-1, 1]) add(g, BX(0.2, 1, 2 * CELL), 'darkStone', x * (H - 0.1), rise * steps / 2 + 1, 0, -Math.atan(rise / run) * 0, 0, 0).scale.y = 1;
  return g;
}

export function trapdoor() {
  const g = G();
  add(g, BX(2.4, 0.08, 2.4), 'planks', 0, 0.04, 0);
  add(g, BX(2.5, 0.06, 0.2), 'blackIron', 0, 0.08, -0.7);
  add(g, BX(2.5, 0.06, 0.2), 'blackIron', 0, 0.08, 0.7);
  add(g, TO(0.2, 0.04, 4, 10), 'blackIron', 0, 0.1, 1.0, PI / 2, 0, 0);
  return g;
}

// The spikes are one moving part: up in the editor, below the plate in walk mode until sprung.
export function spikeTrap() {
  const g = G();
  add(g, RB(2.6, 0.12, 2.6, 0.04), 'darkStone', 0, 0.06, 0);
  for (const q of [-1, 1]) { add(g, RB(2.7, 0.15, 0.16, 0.03), 'blackIron', 0, 0.075, q * 1.27); add(g, RB(0.16, 0.15, 2.7, 0.03), 'blackIron', q * 1.27, 0.075, 0); }
  const spikes = dyn(G(), { trap: 'spikes' });
  for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) {
    add(g, CY(0.1, 0.1, 0.02, 6), 'pitBlack', -1.0 + a * 0.5, 0.125, -1.0 + b * 0.5);
    add(spikes, CO(0.075, 0.5, 6), 'steel', -1.0 + a * 0.5, 0.35, -1.0 + b * 0.5);
  }
  g.add(spikes);
  return g;
}

// A floor slab that sets off darts. Its red marker shows in the editor and, in walk mode, only
// once the walker has noticed the plate.
export function pressurePlate() {
  const g = G();
  add(g, BX(2.9, 0.03, 2.9), 'flagstone', 0, 0.015, 0); // one more slab among flagstones; it shows on other floors
  const mark = dyn(G(), { trapMark: true });
  add(mark, TO(0.9, 0.05, 4, 20), 'eyeRed', 0, 0.09, 0, PI / 2, 0, 0);
  add(mark, BX(0.12, 0.04, 1.1), 'eyeRed', 0, 0.09, 0, 0, PI / 4, 0);
  add(mark, BX(0.12, 0.04, 1.1), 'eyeRed', 0, 0.09, 0, 0, -PI / 4, 0);
  g.add(noShadow(mark));
  return g;
}

// A glowing glyph that bursts into flame once.
export function fireRune() {
  const g = G();
  const rune = dyn(G(), { trap: 'rune' });
  add(rune, TO(1.0, 0.045, 4, 24), 'flame', 0, 0.06, 0, PI / 2, 0, 0);
  add(rune, TO(0.55, 0.035, 4, 18), 'flame', 0, 0.06, 0, PI / 2, 0, 0);
  for (let k = 0; k < 3; k++) add(rune, BX(0.07, 0.03, 1.5), 'flame', 0, 0.06, 0, 0, (k * PI) / 3, 0);
  g.add(noShadow(rune));
  return g;
}

// A key to pick up in walk mode.
export function keyItem() {
  const root = G();
  const g = dyn(G(), { pickup: true, hover: true }); // in walk mode it turns slowly above the floor
  // a trefoil bow, a collared shank and a cut bit
  for (const [x, z] of [[-0.5, 0], [-0.3, -0.17], [-0.3, 0.17]]) add(g, TO(0.13, 0.038, 7, 16), 'gold', x, 0.06, z, PI / 2, 0, 0);
  add(g, LOFT([[-0.24, 0.06, 0, 0.05], [-0.15, 0.06, 0, 0.075], [-0.08, 0.06, 0, 0.045], [0.5, 0.06, 0, 0.04], [0.56, 0.06, 0, 0.055], [0.6, 0.06, 0, 0.02]], 10, 1), 'gold');
  add(g, RB(0.24, 0.05, 0.1, 0.012), 'gold', 0.4, 0.06, 0.07);
  for (const x of [0.31, 0.4, 0.49]) add(g, RB(0.055, 0.05, x === 0.4 ? 0.1 : 0.15, 0.012), 'gold', x, 0.06, 0.16);
  g.rotation.y = 0.5;
  g.scale.setScalar(1.5);
  root.add(g);
  return root;
}

// Where a walk begins. The arrow shows the way the walker faces (the piece's back, local -z).
export function startMark() {
  const g = G();
  add(g, CY(1.15, 1.15, 0.04, 28), 'darkStone', 0, 0.02, 0);
  add(g, TO(1.0, 0.045, 4, 28), 'brass', 0, 0.06, 0, PI / 2, 0, 0);
  add(g, CO(0.34, 0.9, 3), 'brass', 0, 0.07, -0.35, -PI / 2, 0, 0).scale.set(1, 1, 0.12);
  add(g, BX(0.16, 0.05, 0.7), 'brass', 0, 0.065, 0.42);
  return g;
}

// Where a walk ends: a ring of glowing stones around a disc of light.
export function exitMark() {
  const g = G();
  add(g, CY(1.25, 1.25, 0.05, 28), 'darkStone', 0, 0.025, 0);
  add(g, TO(1.05, 0.07, 5, 28), 'paleStone', 0, 0.09, 0, PI / 2, 0, 0);
  add(g, CY(0.95, 0.95, 0.02, 28), 'runeGlow', 0, 0.065, 0).userData.noShadow = true;
  // the glowing stones turn slowly round the disc
  const ring = dyn(G(), { portal: true });
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * PI * 2 + 0.3, h = 0.5 + (k % 2) * 0.3;
    add(ring, BX(0.14, h, 0.14), 'runeGlow', Math.cos(a) * 1.05, 0.12 + h / 2, Math.sin(a) * 1.05, 0, a, 0);
  }
  for (let k = 0; k < 3; k++) add(ring, SP(0.08, 6, 4), 'runeGlow', Math.cos(k * 2.1) * 0.5, 1.2 + k * 0.7, Math.sin(k * 2.1) * 0.5);
  g.add(noShadow(ring));
  return g;
}

export function alchemyTable() {
  const g = table(2);
  const y = 2.7;
  // a flask over a burner, dripping through a bent pipe into a beaker
  for (let k = 0; k < 3; k++) add(g, LOFT([[-1.8 + Math.cos(k * 2.1) * 0.34, y, 0.1 + Math.sin(k * 2.1) * 0.34, 0.025], [-1.8 + Math.cos(k * 2.1) * 0.24, y + 0.42, 0.1 + Math.sin(k * 2.1) * 0.24, 0.025]], 5, 1), 'blackIron');
  add(g, TO(0.24, 0.025, 5, 16), 'blackIron', -1.8, y + 0.42, 0.1, PI / 2, 0, 0);
  candle(g, -1.8, y, 0.1, 0.12, 0.09);
  add(g, TURN([[0.02, 0.42], [0.22, 0.46], [0.34, 0.66], [0.3, 0.84]], 18, 2), 'potionGreen', -1.8, y, 0.1);
  add(g, TURN([[0.02, 0.4], [0.24, 0.44], [0.37, 0.66], [0.3, 0.92], [0.11, 1.1], [0.09, 1.42], [0.13, 1.45]], 18, 1), 'glass', -1.8, y, 0.1);
  add(g, LOFT([[-1.8, y + 1.38, 0.1, 0.05], [-1.7, y + 1.62, 0.12, 0.05], [-1.3, y + 1.45, 0.25, 0.04], [-0.95, y + 0.7, 0.42, 0.03]], 8, 4), 'brass');
  add(g, TURN([[0.02, 0.02], [0.17, 0.02], [0.17, 0.34], [0.02, 0.35]], 14), 'potionBlue', -0.92, y, 0.44);
  add(g, TURN([[0.19, 0], [0.19, 0.55], [0.21, 0.57]], 14), 'glass', -0.92, y, 0.44);
  // a rack of tubes
  for (const h of [0.12, 0.42]) add(g, RB(1.0, 0.05, 0.24, 0.015), 'wood', -0.35, y + h, -0.75);
  for (const s of [-1, 1]) add(g, RB(0.06, 0.55, 0.26, 0.015), 'wood', -0.35 + s * 0.5, y + 0.28, -0.75);
  for (let k = 0; k < 4; k++) add(g, TURN([[0.02, 0.1], [0.065, 0.15], [0.065, 0.5 + (k % 2) * 0.12], [0.02, 0.52 + (k % 2) * 0.12]], 9), ['potionRed', 'potionGreen', 'potionBlue', 'potionRed'][k], -0.68 + k * 0.22, y, -0.75);
  // notes, a mortar, scales, a skull that holds the candle
  add(g, RB(1.0, 0.03, 0.75, 0.01), 'parchment', 0.65, y + 0.02, 0.5, 0, 0.3, 0);
  add(g, RB(0.8, 0.03, 0.6, 0.01), 'parchment', 0.9, y + 0.05, 0.35, 0, -0.2, 0);
  add(g, LOFT([[1.1, y + 0.08, 0.6, 0.004], [1.0, y + 0.3, 0.45, 0.05, 0.01], [0.9, y + 0.62, 0.38, 0.008]], 5, 3), 'linen'); // a quill
  add(g, TURN([[0.16, 0], [0.17, 0.05], [0.11, 0.1], [0.22, 0.22], [0.26, 0.38], [0.22, 0.38], [0.14, 0.2], [0.02, 0.16]], 16), 'paleStone', 0.2, y, -0.1);
  add(g, LOFT([[0.15, y + 0.2, -0.1, 0.06], [0.4, y + 0.6, -0.02, 0.035]], 7, 1), 'paleStone');
  add(g, TURN([[0.24, 0], [0.24, 0.05], [0.06, 0.1], [0.035, 0.2], [0.035, 0.95], [0.06, 1.0], [0.01, 1.08]], 12), 'brass', 1.5, y, -0.6);
  add(g, LOFT([[1.05, y + 0.92, -0.6, 0.02], [1.5, y + 0.97, -0.6, 0.03], [1.95, y + 0.86, -0.6, 0.02]], 6, 3), 'brass');
  for (const [x, h] of [[1.05, 0.42], [1.95, 0.36]]) { add(g, TURN([[0.02, 0], [0.13, 0.02], [0.2, 0.07], [0.18, 0.07]], 14), 'brass', x, y + h, -0.6); for (let k = 0; k < 3; k++) add(g, LOFT([[x, y + h + 0.5, -0.6, 0.006], [x + Math.cos(k * 2.1) * 0.18, y + h + 0.07, -0.6 + Math.sin(k * 2.1) * 0.18, 0.006]], 3, 1), 'brass'); }
  skullAt(g, 1.75, y + 0.03, 0.3, 0.95);
  candle(g, 1.75, y + 0.48, 0.28, 0.3, 0.07);
  for (let k = 0; k < 2; k++) add(g, RB(0.95, 0.16, 0.7, 0.025), k ? 'blueCloth' : 'redCloth', 2.9, y + 0.09 + k * 0.17, 0.0, 0, k * 0.35 - 0.1, 0);
  return g;
}

// ======================= LOOT =======================
// ======================= NATURE =======================
export function grassTuft(seed = 1, m = 'leaf') {
  const g = G();
  const rand = mulberry(seed);
  for (let k = 0; k < 5; k++) {
    const b = add(g, CO(0.08, 0.9 + rand() * 0.6, 3), m, (rand() - 0.5) * 0.5, 0.45, (rand() - 0.5) * 0.5);
    b.rotation.set((rand() - 0.5) * 0.6, rand() * 3, (rand() - 0.5) * 0.6);
  }
  return g;
}

// helpers for direction constants used by catalog
export const HALF = H;

// ======================= CREATURES =======================
// The other creatures are built in creatures.js, on a shared body.
export { skeletonWarrior, goblin, orc, cultist, wraith, oozeCube, giantSpider, ogre, youngDragon } from './creatures.js';

// ======================= WIDE EDGE PIECES =======================
// Built centred on the origin along x, `span` squares wide.

function wideFrame(g, f, span, openW, openH, trimMat = 'darkStone') {
  const W = span * CELL, hw = W / 2, jw = (W - openW) / 2;
  add(g, BX(jw, WALL_H, WALL_T), clipMat(f), -hw + jw / 2, WALL_H / 2, 0);
  add(g, BX(jw, WALL_H, WALL_T), clipMat(f), hw - jw / 2, WALL_H / 2, 0);
  add(g, BX(openW, WALL_H - openH, WALL_T), clipMat(f), 0, (WALL_H + openH) / 2, 0);
  if (trimMat) {
    const t = WALL_T + 0.2;
    add(g, BX(0.3, openH + 0.1, t), clipMat(trimMat), -openW / 2 - 0.08, openH / 2, 0);
    add(g, BX(0.3, openH + 0.1, t), clipMat(trimMat), openW / 2 + 0.08, openH / 2, 0);
    add(g, BX(openW + 0.8, 0.45, t), clipMat(trimMat), 0, openH + 0.16, 0);
  }
}

function archOutline(outerHalf, halfW, springY, wallH = WALL_H) {
  const s = new THREE.Shape();
  s.moveTo(-outerHalf, 0);
  s.lineTo(-halfW, 0);
  s.lineTo(-halfW, springY);
  s.absarc(0, springY, halfW, PI, 0, true);
  s.lineTo(halfW, 0);
  s.lineTo(outerHalf, 0);
  s.lineTo(outerHalf, wallH);
  s.lineTo(-outerHalf, wallH);
  s.lineTo(-outerHalf, 0);
  return s;
}

function archTrim(g, halfW, springY, thick = 0.32) {
  const ring = new THREE.Shape();
  ring.absarc(0, 0, halfW + thick, 0, PI, false);
  ring.lineTo(-halfW + LIP, 0);
  ring.absarc(0, 0, halfW - LIP, PI, 0, true);
  ring.lineTo(halfW + thick, 0);
  add(g, extrudeWall(ring, WALL_T + 0.22), clipMat('darkStone'), 0, springY, 0);
  const jw = thick + LIP, jx = halfW + thick - jw / 2;
  add(g, BX(jw, springY, WALL_T + 0.22), clipMat('darkStone'), -jx, springY / 2, 0);
  add(g, BX(jw, springY, WALL_T + 0.22), clipMat('darkStone'), jx, springY / 2, 0);
  add(g, BX(0.7, 0.9, WALL_T + 0.34), clipMat('darkStone'), 0, springY + halfW + 0.2, 0);
}

// 6 ft double doors under a stone lintel, iron-banded and studded
export function greatDoors(f) {
  const g = G();
  const openW = 7.6, openH = 8.4;
  wideFrame(g, f, 2, openW, openH);
  const w = openW / 2;
  const p1 = dyn(G(), { door: 'swing', open: -1.6 });
  p1.position.set(-openW / 2, 0.02, 0);
  p1.add(leaf(w, openH - 0.05, 'darkWood', true));
  const p2 = dyn(G(), { door: 'swing', open: 1.6 });
  p2.position.set(openW / 2, 0.02, 0);
  const l2 = leaf(w, openH - 0.05, 'darkWood', true);
  l2.scale.x = -1;
  p2.add(l2);
  for (const p of [p1, p2]) {
    add(p, TO(0.32, 0.06, 6, 14), clipMat('brass'), (p === p1 ? 1 : -1) * (w - 0.5), 3.8, 0.2);
    add(p, TO(0.32, 0.06, 6, 14), clipMat('brass'), (p === p1 ? 1 : -1) * (w - 0.5), 3.8, -0.2);
  }
  g.add(p1, p2);
  // a carved keystone shield over the doors
  add(g, CY(0.55, 0.55, WALL_T + 0.4, 6), clipMat('darkStone'), 0, openH + 0.85, 0, PI / 2, 0, 0);
  return g;
}

// an open 6 ft arch
export function grandArch(f) {
  const g = G();
  const halfW = 3.7, spring = 5.2;
  add(g, extrudeWall(archOutline(CELL, halfW, spring), WALL_T), clipMat(f), 0, 0, 0);
  archTrim(g, halfW, spring, 0.36);
  return g;
}

// a 9 ft portcullis gate with heavy stone surround
export function castleGate(f) {
  const g = G();
  const openW = 11.6, openH = 8.6;
  wideFrame(g, f, 3, openW, openH);
  const grid = dyn(G(), { door: 'slide', open: 7.6 });
  const nBars = 15;
  for (let k = 0; k < nBars; k++) {
    const x = -openW / 2 + 0.25 + k * (openW - 0.5) / (nBars - 1);
    add(grid, CY(0.08, 0.08, openH, 6), clipMat('blackIron'), x, openH / 2, 0);
    add(grid, CO(0.11, 0.38, 6), clipMat('blackIron'), x, -0.12, 0, PI, 0, 0);
  }
  for (const y of [1.6, 3.8, 6.0, 8.0]) add(grid, BX(openW, 0.16, 0.16), clipMat('blackIron'), 0, y, 0);
  g.add(grid);
  // flanking buttresses
  for (const sx of [-1, 1]) {
    add(g, BX(0.9, WALL_H + 0.6, WALL_T + 1.2), clipMat('darkStone'), sx * (openW / 2 + 0.75), (WALL_H + 0.6) / 2, 0);
    add(g, BX(1.1, 0.4, WALL_T + 1.4), clipMat('darkStone'), sx * (openW / 2 + 0.75), WALL_H + 0.8, 0);
  }
  return g;
}

// a 6 ft gate of sharpened logs for palisade forts
export function palisadeGate() {
  const g = G();
  const W = 2 * CELL;
  const rand = mulberry(17);
  const half = (sign) => {
    const p = dyn(G(), { door: 'swing', open: sign * -1.5 });
    p.position.set(sign * -W / 2, 0, 0);
    for (let k = 0; k < 8; k++) {
      const x = sign * (0.31 + k * 0.62);
      const h = 8.2 + rand() * 0.8;
      add(p, CY(0.28, 0.3, h, 8), clipMat('log'), x, h / 2 + 0.1, 0);
      add(p, CO(0.28, 0.8, 8), clipMat('log'), x, h + 0.5, 0);
    }
    add(p, BX(4.9, 0.3, 0.22), clipMat('darkWood'), sign * 2.5, 2.2, 0.32);
    add(p, BX(4.9, 0.3, 0.22), clipMat('darkWood'), sign * 2.5, 6.6, 0.32);
    add(p, BX(0.24, 6.4, 0.2), clipMat('darkWood'), sign * 2.5, 4.4, 0.36, 0, 0, sign * 0.84);
    return p;
  };
  g.add(half(1), half(-1));
  add(g, CY(0.32, 0.32, W + 0.8, 8), clipMat('log'), 0, 10.2, 0, 0, 0, PI / 2);
  return g;
}

// a 6 ft arched window with mullions and a deep sill
export function greatWindow(f) {
  const g = G();
  const s = new THREE.Shape();
  s.moveTo(-CELL, 0); s.lineTo(CELL, 0); s.lineTo(CELL, WALL_H); s.lineTo(-CELL, WALL_H); s.lineTo(-CELL, 0);
  const hw = 3.0, y0 = 2.6, ys = 5.6;
  const hole = new THREE.Path();
  hole.moveTo(-hw, y0); hole.lineTo(hw, y0); hole.lineTo(hw, ys); hole.absarc(0, ys, hw, 0, PI, false); hole.lineTo(-hw, y0);
  s.holes.push(hole);
  add(g, extrudeWall(s, WALL_T), clipMat(f), 0, 0, 0);
  add(g, BX(hw * 2 + 0.8, 0.28, WALL_T + 0.6), clipMat('darkStone'), 0, y0 - 0.14 + LIP, 0);
  archTrim(g, hw, ys, 0.26);
  for (const x of [-1.5, 0, 1.5]) add(g, BX(0.12, ys + hw - y0, 0.16), clipMat('darkStone'), x, (y0 + ys + hw) / 2, 0);
  add(g, BX(hw * 2, 0.12, 0.16), clipMat('darkStone'), 0, 5.4, 0);
  const gl = new THREE.Shape();
  gl.moveTo(-hw, y0); gl.lineTo(hw, y0); gl.lineTo(hw, ys); gl.absarc(0, ys, hw, 0, PI, false); gl.lineTo(-hw, y0);
  const glass = add(g, new THREE.ShapeGeometry(gl), clipMat('glass'), 0, 0, 0);
  glass.userData.noShadow = true;
  return g;
}

// a 6 ft wall with a candlelit niche holding a small statue
export function alcoveWall(f) {
  const g = G();
  const hw = 1.5, y0 = 1.4, ys = 4.9, depth = 1.6;
  const s = new THREE.Shape();
  s.moveTo(-CELL, 0); s.lineTo(CELL, 0); s.lineTo(CELL, WALL_H); s.lineTo(-CELL, WALL_H); s.lineTo(-CELL, 0);
  const hole = new THREE.Path();
  hole.moveTo(-hw, y0); hole.lineTo(hw, y0); hole.lineTo(hw, ys); hole.absarc(0, ys, hw, 0, PI, false); hole.lineTo(-hw, y0);
  s.holes.push(hole);
  add(g, extrudeWall(s, WALL_T), clipMat(f), 0, 0, 0);
  // the recess bulges out behind the wall (-z side)
  const back = -WALL_T / 2 - depth / 2;
  add(g, BX(hw * 2 + 0.6, ys + hw - y0 + 0.6, 0.4), clipMat(f), 0, (y0 + ys + hw) / 2, -WALL_T / 2 - depth + 0.2);
  for (const sx of [-1, 1]) add(g, BX(0.3, ys + hw - y0 + 0.6, depth), clipMat(f), sx * (hw + 0.15), (y0 + ys + hw) / 2, back);
  // the sill stands a little proud of the wall and the recess all round, and of the niche floor
  add(g, BX(hw * 2 + 0.76, 0.36, depth + WALL_T + 0.24), clipMat('darkStone'), 0, y0 - 0.18 + LIP, back + WALL_T / 2 + 0.04);
  add(g, BX(hw * 2 + 0.6, 0.3, depth), clipMat(f), 0, ys + hw + 0.15, back);
  archTrim(g, hw, ys, 0.24);
  // statue and candles inside
  add(g, BX(0.9, 0.4, 0.8), 'darkStone', 0, y0 + 0.2, -0.6);
  const saint = stoneKnight();
  saint.scale.setScalar(0.62);
  saint.position.set(0, y0 + 0.4, -0.6);
  g.add(saint);
  candle(g, -0.9, y0, -0.35, 0.45, 0.06);
  candle(g, 0.95, y0, -0.45, 0.3, 0.06);
  return g;
}

// a 6 ft wall braced by a stepped buttress on both faces
export function buttressedWall(f) {
  const g = G();
  add(g, BX(2 * CELL, WALL_H, WALL_T), clipMat(f), 0, WALL_H / 2, 0);
  for (const sz of [-1, 1]) {
    add(g, BX(1.3, 4.2, 1.5), clipMat(f), 0, 2.1, sz * (WALL_T / 2 + 0.75));
    add(g, BX(1.1, 3.4, 1.0), clipMat(f), 0, 5.9, sz * (WALL_T / 2 + 0.5));
    add(g, BX(0.9, 2.4, 0.5), clipMat(f), 0, 8.8, sz * (WALL_T / 2 + 0.25));
    add(g, BX(1.4, 0.25, 1.65), clipMat('darkStone'), 0, 4.3, sz * (WALL_T / 2 + 0.78));
    add(g, BX(1.2, 0.25, 1.15), clipMat('darkStone'), 0, 7.7, sz * (WALL_T / 2 + 0.55));
  }
  return g;
}

// a free-standing column used at the ends of colonnades
export function columnPost() {
  const g = G();
  column(g, clipMat('paleStone'), WALL_H, 0.5, 0, 0, 1.32);
  return g;
}

// a 6 ft run of columns under a lintel; you can walk between them
export function colonnade() {
  const g = G();
  const W = 2 * CELL;
  add(g, BX(W + 0.6, 0.62, 1.0), clipMat('paleStone'), 0, WALL_H - 0.31, 0);
  add(g, BX(W + 0.72, 0.14, 1.24), clipMat('paleStone'), 0, WALL_H - 0.1, 0);
  add(g, BX(W + 0.66, 0.1, 1.12), clipMat('paleStone'), 0, WALL_H - 0.62, 0);
  for (let k = 0; k < 20; k++) add(g, RB(0.24, 0.13, 1.16, 0.02), clipMat('paleStone'), -W / 2 + (k + 0.5) * (W / 20), WALL_H - 0.24, 0); // a row of dentils
  column(g, clipMat('paleStone'), WALL_H - 0.6, 0.5, 0, 0, 1.32);
  return g;
}

// a thick fortress curtain wall with battlements
export function fortressWall() {
  const g = G();
  const T = 1.6;
  add(g, BX(CELL, WALL_H, T), clipMat('stoneWall'), 0, WALL_H / 2, 0);
  add(g, BX(CELL + 0.02, 0.3, T + 0.2), clipMat('darkStone'), 0, WALL_H + 0.15, 0);
  for (const x of [-0.85, 0.85]) add(g, BX(0.9, 1.3, T), clipMat('stoneWall'), x, WALL_H + 0.95, 0);
  add(g, BX(0.25, 1.2, 0.3), clipMat('pitBlack'), 0, 5.5, T / 2 - 0.1);
  return g;
}
export function fortressPost() {
  const g = G();
  add(g, BX(2.0, WALL_H + 0.6, 2.0), clipMat('stoneWall'), 0, (WALL_H + 0.6) / 2, 0);
  add(g, BX(2.3, 0.35, 2.3), clipMat('darkStone'), 0, WALL_H + 0.75, 0);
  for (const [x, z] of [[-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75]]) add(g, BX(0.7, 1.3, 0.7), clipMat('stoneWall'), x, WALL_H + 1.55, z);
  return g;
}

// ======================= STAIRS =======================
// Every stair rises toward its back (local -z) from the ground it stands on, by `rise` feet,
// so its top step meets the floor of a square raised by the same amount.
const STEP_RISE = 0.6;

function straightSteps(g, { w, L, rise, m, tread }) {
  const n = Math.max(2, Math.round(rise / STEP_RISE)), run = L / n, h = rise / n;
  for (let k = 0; k < n; k++) {
    const top = (k + 1) * h, z = L / 2 - run / 2 - k * run;
    add(g, BX(w, top, run + 0.01), m, 0, top / 2, z);
    if (tread) add(g, BX(w + 0.04, 0.09, run + 0.08), tread, 0, top - 0.02, z + 0.04);
  }
  return { n, run, h };
}

export function stoneStairs(lenCells, rise) {
  const g = G();
  const L = lenCells * CELL;
  straightSteps(g, { w: CELL - 0.1, L, rise, m: 'stoneWall', tread: 'stone' });
  return g;
}

export function grandStairs() {
  const g = G();
  const L = 2 * CELL, rise = 5, w = 2 * CELL - 0.9;
  const { n, run, h } = straightSteps(g, { w, L, rise, m: 'paleStone', tread: 'marble' });
  // a red runner up the middle
  for (let k = 0; k < n; k++) add(g, BX(1.6, 0.03, run + 0.02), 'redCloth', 0, (k + 1) * h + 0.035, L / 2 - run / 2 - k * run);
  // balustrades: cheek walls, balusters, a sloped handrail and newel posts
  for (const sx of [-1, 1]) {
    const x = sx * (CELL - 0.3);
    for (let k = 0; k < n; k++) add(g, BX(0.55, (k + 1) * h + 0.2, run + 0.01), 'paleStone', x, ((k + 1) * h + 0.2) / 2, L / 2 - run / 2 - k * run);
    for (let k = 0; k < n; k++) add(g, CY(0.07, 0.09, 2.4, 8), 'paleStone', x, (k + 1) * h + 0.2 + 1.2, L / 2 - run / 2 - k * run);
    const len = Math.hypot(L, rise);
    add(g, BX(0.42, 0.24, len + 0.2), 'paleStone', x, rise / 2 + h + 2.55, 0, Math.atan2(rise, L), 0, 0);
    for (const [z, y] of [[L / 2 - 0.25, h], [-L / 2 + 0.25, rise]]) {
      add(g, BX(0.7, y + 3.4, 0.7), 'paleStone', x, (y + 3.4) / 2, z);
      add(g, SP(0.32, 10, 8), 'paleStone', x, y + 3.65, z);
    }
  }
  return g;
}

export function woodenStairs() {
  const g = G();
  const L = 2 * CELL, rise = 5, w = CELL - 0.4;
  const n = Math.round(rise / STEP_RISE), run = L / n, h = rise / n;
  for (let k = 0; k < n; k++) add(g, BX(w, 0.16, run + 0.12), 'planks', 0, (k + 1) * h - 0.08, L / 2 - run / 2 - k * run);
  const len = Math.hypot(L, rise), ang = Math.atan2(rise, L);
  for (const sx of [-1, 1]) add(g, BX(0.18, 0.9, len), 'darkWood', sx * (w / 2 + 0.05), rise / 2 - 0.2, 0, ang, 0, 0);
  // one handrail on posts
  const x = w / 2 + 0.05;
  for (let k = 0; k < n; k += 3) add(g, BX(0.14, 3.2, 0.14), 'darkWood', x, (k + 1) * h + 1.6, L / 2 - run / 2 - k * run);
  add(g, BX(0.14, 3.2, 0.14), 'darkWood', x, rise + 1.6, -L / 2 + run / 2);
  add(g, BX(0.16, 0.16, len + 0.3), 'wood', x, rise / 2 + 3.25, 0, ang, 0, 0);
  return g;
}

export function earthRamp() {
  const g = G();
  const L = 2 * CELL, rise = 2.5, w = CELL - 0.05;
  const s = new THREE.Shape();
  s.moveTo(L / 2, 0); s.lineTo(-L / 2, 0); s.lineTo(-L / 2, rise); s.lineTo(L / 2, 0);
  const geo = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false });
  geo.rotateY(-Math.PI / 2);
  geo.translate(w / 2, 0, 0);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 3, uv.getY(i) / 3);
  add(g, geo, 'earthBank', 0, 0, 0);
  // a few flat stones set into the slope
  for (let k = 0; k < 4; k++) {
    const z = L / 2 - 0.9 - k * 1.35, y = rise * (L / 2 - z) / L;
    add(g, BX(1.5 + (k % 2) * 0.4, 0.12, 0.8), 'stone', (k % 2 ? 0.25 : -0.2), y + 0.02, z, Math.atan2(rise, L), 0, 0);
  }
  return g;
}

export function spiralStair() {
  const g = G();
  const rise = 7.5, sweep = Math.PI * 1.5, n = 15;
  add(g, CY(0.5, 0.58, rise + 1.2, 12), 'stone', 0, (rise + 1.2) / 2, 0);
  add(g, CY(0.75, 0.75, 0.3, 12), 'darkStone', 0, rise + 1.35, 0);
  const posts = [];
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.5) / n) * sweep;
    const top = ((k + 1) / n) * rise;
    const step = add(g, BX(2.35, 0.3, 1.05), 'stoneWall', Math.sin(a) * 1.6, top - 0.15, Math.cos(a) * 1.6);
    step.rotation.y = a - Math.PI / 2;
    const px = Math.sin(a) * 2.75, pz = Math.cos(a) * 2.75;
    add(g, CY(0.05, 0.05, 3, 6), 'blackIron', px, top + 1.5, pz);
    posts.push(new THREE.Vector3(px, top + 3, pz));
  }
  // iron handrail following the turn
  for (let k = 0; k < posts.length - 1; k++) {
    const a = posts[k], b = posts[k + 1];
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const dir = b.clone().sub(a);
    const rail = add(g, CY(0.06, 0.06, dir.length() + 0.05, 6), 'blackIron', mid.x, mid.y, mid.z);
    rail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  }
  return g;
}
