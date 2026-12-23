import * as THREE from 'three';
import { mulberry } from './config.js';
import { G, add, BX, CY, SP } from './geom.js';
import { LOFT, RB, TURN, facet, shape, tint, weld } from './sculpt.js';

// Trees, plants and rocks. The landscapes scatter these by the thousand, so each has a plain
// version for them and a richer one (`fine`) for the pieces placed on the map. Leaves are shaded by
// painted vertex colours, light on top and dark underneath and inside.
const PI = Math.PI;
const grey = (k) => { const q = Math.round(255 * Math.min(1, Math.max(0, k))); return (q << 16) | (q << 8) | q; };

// Clumps of leaves: a lumpy heart for each ball [x, y, z, r], and small leaves lying over it that
// take the ball's own shading, so the whole crown lights as one soft mass.
export function foliage(g, m, balls, { leaves = 24, size = 0.7, detail = 1, seed = 1, squash = 0.85 } = {}) {
  const rand = mulberry(seed * 77 + 5);
  let lo = Infinity, hi = -Infinity;
  for (const [, y, , r] of balls) { lo = Math.min(lo, y - r * squash); hi = Math.max(hi, y + r * squash); }
  const lit = (y, ny) => 0.42 + 0.38 * ((y - lo) / (hi - lo)) + 0.2 * ny;
  const pos = [], nor = [], col = [];
  const c = new THREE.Color(), n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Vector3(), up = new THREE.Vector3();
  for (const [x, y, z, r] of balls) {
    const ph = rand() * 9;
    const core = shape(new THREE.IcosahedronGeometry(r * 0.9, detail === 1 && r < 0.95 ? 0 : detail), (v) => { const k = 1 + 0.12 * Math.sin(v.x * 2.3 / r + ph) * Math.sin(v.y * 2.7 / r + ph * 2) + 0.1 * Math.sin(v.z * 3.1 / r + ph * 3); v.multiplyScalar(k); v.y *= squash; });
    tint(core, (v) => grey(lit(v.y + y, v.ny) * 0.8));
    add(g, core, m, x, y, z);
    for (let k = 0; k < leaves; k++) {
      const h = 1 - (2 * (k + 0.5)) / leaves, w = Math.sqrt(1 - h * h), t = k * 2.39996 + ph;
      n.set(Math.cos(t) * w, h, Math.sin(t) * w);
      if (h < -0.75) continue;
      // the leaf leans off the surface a little, its point hanging down and out
      q.copy(n).add(up.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(0.9)).normalize();
      a.set(0, -1, 0).addScaledVector(q, q.y).add(up.set(rand() - 0.5, 0, rand() - 0.5).multiplyScalar(0.8)).addScaledVector(q, -a.dot(q)).normalize();
      b.crossVectors(q, a);
      const s = size * (0.7 + rand() * 0.6), px = x + n.x * r * 0.97, py = y + n.y * r * 0.97 * squash, pz = z + n.z * r * 0.97;
      const P = [[-0.5, 0], [0.12, 0.34], [0.75, 0], [0.12, -0.34]].map(([u, v]) => [px + (a.x * u + b.x * v) * s + q.x * 0.05, py + (a.y * u + b.y * v) * s + q.y * 0.05, pz + (a.z * u + b.z * v) * s + q.z * 0.05]);
      c.setHex(grey(lit(py, n.y) * (0.85 + rand() * 0.35)));
      for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...P[i]); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b); }
    }
  }
  if (pos.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    // face each leaf the way its normal points
    for (let i = 0; i < pos.length; i += 9) {
      a.fromArray(pos, i); b.fromArray(pos, i + 3).sub(a); q.fromArray(pos, i + 6).sub(a);
      if (b.cross(q).dot(n.fromArray(nor, i)) < 0) { const p = geo.attributes.position; for (let k = 0; k < 3; k++) { const o = p.array[i + 3 + k]; p.array[i + 3 + k] = p.array[i + 6 + k]; p.array[i + 6 + k] = o; } }
    }
    add(g, geo, m);
  }
  return g;
}

// A quarried-looking rock: a ball cut by flat planes.
export function ROCK(r, detail = 1, seed = 1, cuts = 11) {
  const rand = mulberry(seed * 131 + 17), planes = [];
  for (let k = 0; k < cuts; k++) { const y = 1 - (2 * k + 1) / cuts, w = Math.sqrt(1 - y * y), a = k * 2.4 + rand() * 1.2; planes.push([new THREE.Vector3(Math.cos(a) * w, y, Math.sin(a) * w), 0.66 + rand() * 0.24]); }
  const geo = shape(new THREE.IcosahedronGeometry(1, detail), (v) => {
    const k = 1 + 0.07 * Math.sin(v.x * 3 + seed) * Math.sin(v.z * 4 + seed * 2);
    for (const [d, o] of planes) { const t = v.dot(d) - o; if (t > 0) v.addScaledVector(d, -t); }
    v.multiplyScalar(r * k * 1.12);
  });
  return facet(geo);
}

// ---------- trees ----------
export function oak(seed = 1, leafMat = 'leaf', fine = false) {
  const g = G(), rand = mulberry(seed), seg = fine ? 11 : 7;
  const tx = (rand() - 0.5) * 0.7, tz = (rand() - 0.5) * 0.7;
  add(g, LOFT([[0, 0, 0, fine ? 1.05 : 0.9], [0, 0.6, 0, 0.66], [tx * 0.3, 2.5, tz * 0.3, 0.52], [tx, 5, tz, 0.48], [tx * 0.8, 7.2, tz, 0.3]], seg, fine ? 2 : 1), 'bark');
  if (fine) for (let k = 0; k < 6; k++) { const a = k * 1.05 + rand() * 0.5, l = 1.2 + rand() * 0.6; add(g, LOFT([[Math.cos(a) * 0.35, 0.75, Math.sin(a) * 0.35, 0.24], [Math.cos(a) * 0.8, 0.24, Math.sin(a) * 0.8, 0.2], [Math.cos(a) * l, 0.0, Math.sin(a) * l, 0.05]], 6), 'bark'); }
  const balls = [[tx, 10.6, tz, 2.7]];
  const n = fine ? 7 : 5;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * PI * 2 + rand() * 0.6, r = 2.0 + rand() * 0.9, y = 8.1 + rand() * 1.7;
    balls.push([Math.cos(a) * r, y, Math.sin(a) * r, 1.75 + rand() * 0.6]);
    if (fine || k < 3) add(g, LOFT([[tx * 0.8, 4.6 + (k % 3) * 0.5, tz * 0.8, 0.27], [Math.cos(a) * r * 0.55, 6.4, Math.sin(a) * r * 0.55, 0.2], [Math.cos(a) * r, y, Math.sin(a) * r, 0.08]], fine ? 7 : 4, fine ? 2 : 1), 'bark');
  }
  return foliage(g, leafMat, balls, { leaves: fine ? 170 : 16, size: fine ? 0.72 : 1.5, detail: fine ? 2 : 1, seed });
}

// tiers of drooping boughs with ragged edges
export function pine(seed = 1, leafMat = 'darkLeaf', h = 16, fine = false) {
  const g = G(), rand = mulberry(seed);
  const tiers = fine ? 9 : 4, points = fine ? 13 : 6, y0 = h * 0.17;
  add(g, LOFT([[0, 0, 0, 0.62], [0, 0.5, 0, 0.42], [0, h * 0.8, 0, 0.1]], fine ? 9 : 5, 1), 'bark');
  for (let k = 0; k < tiers; k++) {
    const t = k / tiers, r = ((1 - t) ** 0.85 * 3.7 + 0.45), top = y0 + (h - y0) * (t + 1.55 / tiers), low = y0 + (h - y0) * t, n = points * 2, ph = rand() * 6;
    const pos = [], col = [], idx = [], c = new THREE.Color();
    const put = (x, y, z, s) => { pos.push(x, y, z); c.setHex(grey(s)); col.push(c.r, c.g, c.b); };
    put(0, Math.min(h, top), 0, 0.62);
    for (let row = 0; row < 2; row++) for (let j = 0; j < n; j++) {
      const a = (j / n) * PI * 2 + ph, out = j % 2 === 0, q = row === 0 ? r * 0.52 : r * (out ? 1 + (rand() - 0.5) * 0.16 : 0.68);
      put(Math.cos(a) * q, row === 0 ? low + (top - low) * 0.4 : low + (out ? -0.1 : 0.32) * (top - low) * 0.42, Math.sin(a) * q, row === 0 ? 0.62 : out ? 1 : 0.5);
    }
    put(0, low + (top - low) * 0.3, 0, 0.12);
    for (let j = 0; j < n; j++) {
      const a = 1 + j, b = 1 + ((j + 1) % n), d = a + n, e = b + n, last = 1 + 2 * n;
      idx.push(0, b, a, a, b, d, b, e, d, last, d, e);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    add(g, geo, leafMat);
  }
  return g;
}

export function deadTree(seed = 1, fine = false) {
  const g = G(), rand = mulberry(seed), seg = fine ? 9 : 5;
  const grow = (p, d, len, r, depth) => {
    const mid = p.clone().addScaledVector(d, len * 0.5).add(new THREE.Vector3(rand() - 0.5, rand() * 0.3, rand() - 0.5).multiplyScalar(len * 0.22));
    const end = p.clone().addScaledVector(d, len).add(new THREE.Vector3(rand() - 0.5, rand() * 0.4, rand() - 0.5).multiplyScalar(len * 0.25));
    const tip = depth === 0 ? 0.015 : r * 0.5;
    add(g, LOFT([[p.x, p.y, p.z, r], [mid.x, mid.y, mid.z, (r + tip) * 0.52], [end.x, end.y, end.z, tip]], depth > 1 ? seg : 4, fine ? 2 : 1), 'deadBark');
    if (depth === 0) return;
    const n = depth === 2 ? 4 : fine ? 3 : 1;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * PI * 2 + rand() * 1.5, from = k === 0 ? end : mid.clone().lerp(end, rand() * 0.9);
      grow(from, d.clone().multiplyScalar(0.55).add(new THREE.Vector3(Math.cos(a) * 0.8, 0.25 + rand() * 0.4, Math.sin(a) * 0.8)).normalize(), len * (0.42 + rand() * 0.22), tip * 0.85 + 0.02, depth - 1);
    }
  };
  add(g, LOFT([[0, 0, 0, 0.95, 0.9], [0.02, 0.45, 0, 0.6, 0.55], [0.05, 1.2, 0, 0.5]], seg, 2), 'deadBark');
  grow(new THREE.Vector3(0.05, 1.1, 0), new THREE.Vector3(0.06, 1, 0.03).normalize(), 5.2, 0.5, 2);
  if (fine) for (let k = 0; k < 5; k++) { const a = k * 1.3; add(g, LOFT([[Math.cos(a) * 0.3, 0.6, Math.sin(a) * 0.3, 0.2], [Math.cos(a) * 0.8, 0.18, Math.sin(a) * 0.8, 0.15], [Math.cos(a) * 1.4, 0.0, Math.sin(a) * 1.4, 0.04]], 6), 'deadBark'); }
  return g;
}

export function palm(seed = 1, fine = false) {
  const g = G(), rand = mulberry(seed), rings = fine ? 14 : 7;
  // a leaning trunk, ringed where old fronds fell
  const at = (t) => [2 * t * t, 12 * t, 0], R = [];
  for (let k = 0; k <= rings; k++) { const t = k / rings, r = 0.44 - 0.2 * t + (k === 0 ? 0.16 : 0); R.push([...at(t), r * 1.1]); if (k < rings) R.push([...at((k + 0.85) / rings), r * 0.86]); }
  add(g, LOFT(R, fine ? 10 : 6, 1), 'bark');
  const n = fine ? 13 : 8, L = fine ? 11 : 6;
  for (let k = 0; k < n; k++) {
    // a frond: a bent rib with two rows of leaflets, folded like a roof
    const a = (k / n) * PI * 2 + rand() * 0.3, lift = 0.75 - (k % 3) * 0.42, len = 5 + rand() * 1.2;
    const pos = [], col = [], idx = [], c = new THREE.Color();
    const rib = (t) => [len * t * (1 - 0.12 * t), lift * len * t * 0.55 - len * 0.62 * t * t];
    const put = (x, y, z, s) => { pos.push(x, y, z); c.setHex(grey(s)); col.push(c.r, c.g, c.b); return pos.length / 3 - 1; };
    for (const s of [-1, 1]) for (let q = 0; q < L; q++) {
      const t0 = 0.08 + (q / L) * 0.92, t1 = 0.08 + ((q + 0.85) / L) * 0.92, w = 1.05 * Math.sin(Math.min(1, t0 * 1.15 + 0.12) * PI) ** 0.6 + 0.12, [x0, y0] = rib(t0), [x1, y1] = rib(t1), [x2, y2] = rib(Math.min(1.08, t1 + 0.16));
      const i = put(x0, y0, 0, 0.6), j = put(x1, y1, 0, 0.7), e = put(x2, y2 - w * 0.42, s * w, 1);
      if (s > 0) idx.push(i, e, j); else idx.push(i, j, e);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    add(g, geo, 'palmLeaf', 2, 12, 0, 0, a, 0);
  }
  if (fine) for (let k = 0; k < 4; k++) add(g, SP(0.26, 9, 7), 'log', 2 + Math.cos(k * 1.6) * 0.34, 11.6, Math.sin(k * 1.6) * 0.34);
  return g;
}

export function cactus(seed = 1, fine = false) {
  const g = G(), rand = mulberry(seed), h = 5 + rand() * 4, ribs = fine ? 11 : 5;
  // pleated: every other line of the skin sits back
  const stem = (rings) => { const geo = LOFT(rings, ribs * 2, fine ? 3 : 1), p = geo.attributes.position; tint(geo, (v) => grey(0.72 + 0.28 * v.t)); return { geo, p }; };
  const pleat = ({ geo, p }) => {
    const n = ribs * 2 + 1, rows = Math.floor((p.count - 2) / n);
    const col = geo.attributes.color;
    for (let i = 0; i < rows; i++) {
      let cx = 0, cy = 0, cz = 0;
      for (let j = 0; j < n - 1; j++) { cx += p.getX(i * n + j); cy += p.getY(i * n + j); cz += p.getZ(i * n + j); }
      cx /= n - 1; cy /= n - 1; cz /= n - 1;
      for (let j = 1; j < n; j += 2) { const v = i * n + j; p.setXYZ(v, cx + (p.getX(v) - cx) * 0.8, cy + (p.getY(v) - cy) * 0.8, cz + (p.getZ(v) - cz) * 0.8); col.setXYZ(v, 0.35, 0.35, 0.35); }
    }
    return weld(geo);
  };
  const make = (r) => add(g, pleat(stem(r)), 'cactus');
  make([[0, 0, 0, 0.5], [0, h * 0.3, 0, 0.66], [0, h * 0.8, 0, 0.6], [0, h + 0.2, 0, 0.4], [0, h + 0.45, 0, 0.04]]);
  for (const s of [-1, 1]) {
    const y = 1.8 + rand() * (h - 4), z = (rand() - 0.5) * 0.5;
    make([[s * 0.4, y, 0, 0.26], [s * 1.15, y + 0.05, z, 0.36], [s * 1.5, y + 0.6, z, 0.37], [s * 1.52, y + 2.1, z, 0.35], [s * 1.5, y + 2.6, z, 0.03]]);
  }
  if (fine) for (let k = 0; k < 4; k++) add(g, SP(0.13, 7, 5), 'mushroomRed', Math.cos(k * 1.6) * 0.25, h + 0.35, Math.sin(k * 1.6) * 0.25);
  return g;
}

// ---------- rocks ----------
export function boulder(seed = 1, m = 'rock', fine = false) {
  const g = G();
  add(g, ROCK(1.4, fine ? 3 : 1, seed, 13), m, 0, 0.6, 0).scale.set(1.05, 0.78, 0.92);
  if (fine) { add(g, ROCK(0.5, 2, seed + 3), m, 1.05, 0.16, 0.65).scale.y = 0.7; add(g, ROCK(0.32, 1, seed + 5), m, 0.75, 0.1, 1.1).scale.y = 0.7; add(g, ROCK(0.38, 1, seed + 8), m, -1.15, 0.12, 0.5).scale.y = 0.7; }
  return g;
}

export function rocks(seed = 2, m = 'rock', fine = false) {
  const g = G(), rand = mulberry(seed);
  for (let k = 0; k < (fine ? 11 : 5); k++) { const r = k < 5 ? 0.25 + rand() * 0.3 : 0.08 + rand() * 0.1; add(g, ROCK(r, fine && k < 5 ? 2 : 1, k + seed, 9), m, (rand() - 0.5) * 2.1, r * 0.3, (rand() - 0.5) * 2.1, 0, rand() * 6, 0).scale.y = 0.65; }
  return g;
}

export function bush(seed = 1, m = 'leaf', fine = false) {
  const g = G(), rand = mulberry(seed), balls = [[0, 1.05, 0, 1.05]];
  for (let k = 0; k < 4; k++) { const a = k * 1.57 + rand(), r = 0.75 + rand() * 0.25; balls.push([Math.cos(a) * r, 0.62 + rand() * 0.25, Math.sin(a) * r, 0.68 + rand() * 0.25]); }
  return foliage(g, m, balls, { leaves: fine ? 170 : 14, size: fine ? 0.34 : 0.7, detail: fine ? 2 : 1, seed });
}

export function standingStone(seed = 3) {
  const g = G(), rand = mulberry(seed + 40), R = [];
  for (let k = 0; k <= 6; k++) { const t = k / 6; R.push([(rand() - 0.5) * 0.12, t * 7.7, (rand() - 0.5) * 0.1, (0.86 - 0.26 * t) * (0.95 + rand() * 0.1), (0.58 - 0.14 * t) * (0.95 + rand() * 0.1), 0.65]); }
  R.push([0.12, 8.05, 0, 0.36, 0.24, 0.5]);
  add(g, facet(LOFT(R, 12, 1)), 'mossRock', 0, 0, 0, 0.03, 0.2, -0.04);
  for (let k = 0; k < 4; k++) add(g, ROCK(0.42 - k * 0.05, 1, seed + k), 'mossRock', Math.cos(k * 1.7 + 0.5) * 0.95, 0.12, Math.sin(k * 1.7 + 0.5) * 0.7).scale.y = 0.6;
  // a carved rune that glows: strokes set into the face
  const rune = G();
  for (const [x, y, w, h, r] of [[0, 0, 0.09, 1.3, 0], [0.2, 0.42, 0.08, 0.52, 0.85], [0.2, 0.05, 0.08, 0.52, -0.85], [-0.2, -0.32, 0.08, 0.48, 0.85]]) add(rune, BX(w, h, 0.07), 'runeGlow', x, y, 0, 0, 0, r);
  rune.position.set(0.14, 4.6, 0.62); rune.rotation.set(-0.03, 0.2, 0);
  g.add(rune);
  return g;
}

// ---------- small plants ----------
export function redMushrooms(fine = false) {
  const g = G(), rand = mulberry(41);
  for (let k = 0; k < 6; k++) {
    const a = k * 1.1 + rand() * 0.5, d = k ? 0.45 + rand() * 0.75 : 0, x = Math.cos(a) * d, z = Math.sin(a) * d, r = 0.2 + rand() * 0.24, h = 0.3 + r * 1.3, lx = (rand() - 0.5) * 0.2;
    add(g, LOFT([[x, 0, z, r * 0.42], [x + lx * 0.4, h * 0.4, z, r * 0.24], [x + lx, h, z, r * 0.22]], fine ? 8 : 5, fine ? 2 : 1), 'bone');
    const cap = TURN([[r * 0.25, 0.03 * r], [r * 0.93, -r * 0.1], [r, 0], [r * 0.86, r * 0.42], [r * 0.5, r * 0.72], [0, r * 0.82]], fine ? 14 : 6);
    add(g, cap, 'mushroomRed', x + lx, h, z, 0.08, 0, lx);
    for (let q = 0; q < (fine ? 7 : 2); q++) { const b = q * 2.4 + k, e = 0.3 + (q % 3) * 0.24, cr = r * Math.sin(e * PI * 0.5) * 0.98, cy = r * 0.8 * Math.cos(e * PI * 0.5); add(g, SP(r * 0.12, fine ? 5 : 3, fine ? 4 : 2), 'bone', x + lx + Math.cos(b) * cr, h + cy, z + Math.sin(b) * cr).scale.y = 0.6; }
  }
  return g;
}

export function glowShrooms(fine = false) {
  const g = G(), rand = mulberry(77);
  for (let k = 0; k < 9; k++) {
    const x = (rand() - 0.5) * 2.2, z = (rand() - 0.5) * 2.2, h = 0.3 + rand() * 1.4, r = 0.18 + rand() * 0.42, lx = (rand() - 0.5) * 0.35;
    add(g, LOFT([[x, 0, z, 0.08 + r * 0.2], [x + lx * 0.7, h * 0.5, z, 0.05 + r * 0.1], [x + lx, h, z, 0.05 + r * 0.12]], fine ? 8 : 4, fine ? 2 : 1), 'bone');
    add(g, TURN([[r * 0.15, 0.06 * r], [r * 0.9, -r * 0.12], [r, -r * 0.05], [r * 0.8, r * 0.26], [r * 0.4, r * 0.46], [0, r * 0.5]], fine ? 14 : 6), 'mushroomGlow', x + lx, h, z, 0, 0, -lx * 0.7);
  }
  return g;
}

export function reeds(seed = 4, fine = false) {
  const g = G(), rand = mulberry(seed);
  for (let k = 0; k < 16; k++) {
    const h = 1.5 + rand() * 2.5, a = rand() * 6.28, d = rand() * 1.15, x = Math.cos(a) * d, z = Math.sin(a) * d, bx = (rand() - 0.5) * 0.9, bz = (rand() - 0.5) * 0.9;
    const blade = k % 5 < 3;
    add(g, LOFT([[x, 0, z, blade ? 0.07 : 0.035, 0.03], [x + bx * 0.3, h * 0.55, z + bz * 0.3, blade ? 0.06 : 0.028, 0.022], [x + bx * (blade ? 1.2 : 0.6), h, z + bz * (blade ? 1.2 : 0.6), 0.008]], fine ? 4 : 3, fine ? 2 : 1), 'cactus');
    if (!blade) add(g, TURN([[0.02, 0], [0.085, 0.06], [0.085, 0.5], [0.02, 0.58], [0.008, 0.8]], fine ? 7 : 4), 'log', x + bx * 0.5, h * 0.86, z + bz * 0.5);
  }
  return g;
}

let petals = null;
export function flowers(seed = 9, fine = false) {
  const g = G(), rand = mulberry(seed);
  petals ||= [0xf2d04a, 0xe86a8a, 0xffffff, 0x9a7aff].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }));
  for (let k = 0; k < (fine ? 11 : 7); k++) {
    const x = (rand() - 0.5) * 2.4, z = (rand() - 0.5) * 2.4, h = 0.4 + rand() * 0.5, bx = (rand() - 0.5) * 0.2, r = 0.12 + rand() * 0.05, tiltX = 0.35 + rand() * 0.3;
    add(g, LOFT([[x, 0, z, 0.016], [x + bx, h, z, 0.012]], 3, 1), 'leaf');
    for (const s of [-1, 1]) add(g, LOFT([[x, 0, z, 0.03, 0.01], [x + s * 0.12, h * 0.35, z + 0.05, 0.04, 0.01], [x + s * 0.24, h * 0.42, z + 0.1, 0.004]], 3, 1), 'leaf');
    // five petals in one cupped star
    const pos = [0, 0, 0], idx = [];
    for (let j = 0; j < 10; j++) { const a = (j / 10) * PI * 2, q = j % 2 ? r * 0.45 : r; pos.push(Math.cos(a) * q, j % 2 ? 0.01 : 0.05, Math.sin(a) * q); idx.push(0, 1 + ((j + 1) % 10), 1 + j, 0, 1 + j, 1 + ((j + 1) % 10)); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
    const head = facet(geo);
    add(g, head, petals[k % 4], x + bx, h, z, tiltX, rand() * 6, 0);
    add(g, SP(r * 0.27, fine ? 5 : 3, fine ? 4 : 2), petals[k % 4 === 0 ? 2 : 0], x + bx, h + 0.02, z);
  }
  return g;
}

export function crystalCluster(m = 'crystal') {
  const g = G(), rand = mulberry(m.length * 13);
  for (let k = 0; k < 4; k++) add(g, ROCK(0.55 - k * 0.07, 1, 5 + k), 'darkStone', Math.cos(k * 1.9) * 0.45 * Math.min(1, k), 0.1, Math.sin(k * 1.9) * 0.45 * Math.min(1, k)).scale.y = 0.5;
  // six-sided columns with slanted points, leaning out from the middle
  for (let k = 0; k < 9; k++) {
    const a = k * 2.4 + rand() * 0.4, d = k ? 0.18 + (k / 9) * 0.55 : 0, h = (k ? 2.5 - k * 0.2 : 3.2) * (0.85 + rand() * 0.3), r = (k ? 0.25 : 0.32) * (0.75 + rand() * 0.35), lean = d * 0.62;
    const c = add(g, facet(LOFT([[0, -0.2, 0, r * 0.7], [0, h * 0.72, 0, r], [r * 0.25, h, 0, r * 0.12]], 6, 1)), m, Math.cos(a) * d, 0, Math.sin(a) * d);
    c.rotation.set(Math.sin(a) * lean, a, -Math.cos(a) * lean);
  }
  return g;
}

// ---------- wood ----------
// a log along x with sawn ends
export function log(g, len, r, x, y, z, ry = 0, rz = 0, m = 'log', ends = true) {
  const l = G(), seed = x * 3 + y * 5 + z * 7, h = len / 2;
  add(l, LOFT([[-h, 0, 0, r], [-h * 0.4, Math.sin(seed) * r * 0.1, 0, r * 1.06, r], [h * 0.4, Math.cos(seed) * r * 0.1, 0, r * 0.98], [h, 0, 0, r]], 11, 1), m);
  if (ends) for (const s of [-1, 1]) { add(l, CY(r * 0.88, r * 0.88, 0.04, 11), 'wood', s * (h + 0.005), 0, 0, 0, 0, PI / 2); add(l, new THREE.TorusGeometry(r * 0.45, r * 0.03, 3, 10), 'darkWood', s * (h + 0.026), 0, 0, 0, PI / 2, 0); }
  l.position.set(x, y, z);
  l.rotation.set(0, ry, rz, 'YXZ');
  g.add(l);
  return l;
}

export function stump() {
  const g = G();
  add(g, shape(LOFT([[0, 0, 0, 1.15], [0, 0.35, 0, 0.92], [0, 1.0, 0, 0.82], [0, 1.2, 0, 0.82]], 20, 2), (v) => { const a = Math.atan2(v.z, v.x), k = 1 + (0.06 + 0.1 * Math.max(0, 1 - v.y * 2)) * Math.sin(a * 5 + 1) + 0.03 * Math.sin(a * 11); v.x *= k; v.z *= k; }), 'bark');
  add(g, CY(0.74, 0.76, 0.05, 18), 'wood', 0, 1.21, 0);
  for (const r of [0.2, 0.4, 0.6]) add(g, new THREE.TorusGeometry(r, 0.014, 3, 18), 'darkWood', 0.03, 1.237, 0, PI / 2, 0, 0);
  for (let k = 0; k < 4; k++) { const a = k * 1.6 + 0.4; add(g, LOFT([[Math.cos(a) * 0.7, 0.4, Math.sin(a) * 0.7, 0.24], [Math.cos(a) * 1.1, 0.14, Math.sin(a) * 1.1, 0.17], [Math.cos(a) * 1.6, 0, Math.sin(a) * 1.6, 0.04]], 7), 'bark'); }
  // an axe left in the wood
  const axe = G();
  add(axe, LOFT([[-0.1, 0.08, 0, 0.055, 0.04], [0.7, 0.2, 0, 0.05, 0.035], [1.5, 0.12, 0, 0.065, 0.045]], 7, 2, [0, 0, 1]), 'wood');
  add(axe, LOFT([[0, 0.32, 0, 0.07, 0.13], [0, 0.05, 0, 0.06, 0.13], [0, -0.32, 0, 0.008, 0.27]], 6, 1, [0, 0, 1]), 'steel');
  axe.position.set(0.05, 1.42, 0.12);
  axe.rotation.set(0, 0.5, 0.42);
  g.add(axe);
  return g;
}

export function logPile() {
  const g = G();
  for (let k = 0; k < 3; k++) log(g, 2.6 + (k % 2) * 0.12, 0.35, 0.05 * (k - 1), 0.35, -0.72 + k * 0.72);
  for (let k = 0; k < 2; k++) log(g, 2.7 - k * 0.15, 0.34, 0.06 - k * 0.1, 0.96, -0.36 + k * 0.72);
  log(g, 2.5, 0.33, -0.04, 1.56, 0);
  for (const s of [-1, 1]) for (const z of [-1.16, 1.16]) add(g, RB(0.12, 1.3, 0.12), 'darkWood', s * 0.9, 0.65, z);
  return g;
}

// tufts and leaves over a hedge's faces (its box keeps the sides that touch the next hedge flat)
export function hedgeLeaves(g, m, w, h, d) {
  const rand = mulberry(12), pos = [], nor = [], col = [], c = new THREE.Color();
  for (let k = 0; k < 280; k++) {
    const f = k % 5, s = 0.2 + rand() * 0.15, u = rand(), x = (rand() - 0.5) * (w - 0.7);
    const y = f === 4 ? h : u * h, z = f === 4 ? (rand() - 0.5) * d : (f % 2 ? 1 : -1) * d / 2, n = f === 4 ? [0, 1, 0] : [0, 0.25, Math.sign(z)];
    const t = rand() * 6.28, ca = Math.cos(t) * s, sa = Math.sin(t) * s, off = 0.06 + rand() * 0.09;
    const P = f === 4 ? [[x - ca, y + 0.02, z - sa], [x + sa * 0.5, y + off, z - ca * 0.5], [x + ca, y + off * 1.6, z + sa], [x - sa * 0.5, y + off, z + ca * 0.5]]
      : [[x - ca, y - sa, z], [x + sa * 0.5, y - ca * 0.5, z + Math.sign(z) * off], [x + ca, y + sa, z + Math.sign(z) * off * 1.6], [x - sa * 0.5, y + ca * 0.5, z + Math.sign(z) * off]];
    c.setHex(grey(0.45 + 0.5 * (y / h) * (0.7 + rand() * 0.4)));
    const flip = f === 4 ? true : z < 0;
    for (const i of flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) { pos.push(...P[i]); nor.push(...n); col.push(c.r, c.g, c.b); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  add(g, geo, m);
}
