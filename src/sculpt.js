import * as THREE from 'three';
import { mat } from './materials.js';

// The sculpting kit: shapes that plain boxes, balls and tubes cannot make. Every function returns
// an ordinary geometry with positions, normals and UVs in feet, so the results go through add()
// and the batching in geom.js like anything else.

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

// share one normal between vertices in the same place, so seams and poles do not show
export function weld(geo) {
  geo.computeVertexNormals();
  const p = geo.attributes.position, n = geo.attributes.normal;
  const sum = new Map(), keys = [];
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 2e3)},${Math.round(p.getY(i) * 2e3)},${Math.round(p.getZ(i) * 2e3)}`;
    keys.push(k);
    const s = sum.get(k);
    if (s) { s[0] += n.getX(i); s[1] += n.getY(i); s[2] += n.getZ(i); } else sum.set(k, [n.getX(i), n.getY(i), n.getZ(i)]);
  }
  for (let i = 0; i < p.count; i++) {
    const s = sum.get(keys[i]), l = Math.hypot(s[0], s[1], s[2]);
    if (l > 1e-4) n.setXYZ(i, s[0] / l, s[1] / l, s[2] / l); else n.setXYZ(i, 0, 1, 0); // sides that cancel out: never leave a zero
  }
  return geo;
}

// hard edges everywhere: blades, cut stones
export function facet(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}

// move every vertex with fn(v), then smooth the result
export function shape(geo, fn) {
  const p = geo.attributes.position, v = v3(0, 0, 0);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); fn(v, i); p.setXYZ(i, v.x, v.y, v.z); }
  return weld(geo);
}

// A box with bevelled edges (radius r) that catch the light. Same size and UVs as BX.
export function RB(w, h, d, r = Math.min(0.06, Math.min(w, h, d) * 0.22), s = 5) {
  const H = [w / 2, h / 2, d / 2], I = H.map((a) => a - r);
  const pos = [], nor = [], uv = [], id = {}, idx = [];
  for (let a = 0; a < 3; a++) for (const sg of [-1, 1]) for (const p of [-1, 1]) for (const q of [-1, 1]) {
    const b = (a + 1) % 3, c = (a + 2) % 3, v = [0, 0, 0];
    v[a] = sg * H[a]; v[b] = p * I[b]; v[c] = q * I[c];
    const n = [0, 0, 0]; n[a] = sg;
    const sgn = [0, 0, 0]; sgn[a] = sg; sgn[b] = p; sgn[c] = q;
    id[a + ':' + sgn.join()] = pos.length / 3;
    pos.push(...v); nor.push(...n);
    const [ua, va] = a === 0 ? [v[2] + H[2], v[1] + H[1]] : a === 1 ? [v[0] + H[0], v[2] + H[2]] : [v[0] + H[0], v[1] + H[1]];
    uv.push(ua / s, va / s);
  }
  const A = v3(0, 0, 0), B = v3(0, 0, 0), C = v3(0, 0, 0);
  const tri = (i, j, k) => { // wind it outwards
    A.fromArray(pos, i * 3); B.fromArray(pos, j * 3); C.fromArray(pos, k * 3);
    const out = v3(A.x + B.x + C.x, A.y + B.y + C.y, A.z + B.z + C.z);
    if (B.clone().sub(A).cross(C.clone().sub(A)).dot(out) < 0) idx.push(i, k, j); else idx.push(i, j, k);
  };
  const at = (a, x, y, z) => id[a + ':' + [x, y, z].join()];
  const S = [-1, 1];
  for (let a = 0; a < 3; a++) for (const sg of S) {
    const b = (a + 1) % 3, c = (a + 2) % 3;
    const f = (p, q) => { const v = []; v[a] = sg; v[b] = p; v[c] = q; return at(a, ...v); };
    tri(f(-1, -1), f(1, -1), f(1, 1)); tri(f(-1, -1), f(1, 1), f(-1, 1));
    // the bevel between this face and the next one round
    for (const q of S) {
      const e = (face, along) => { const v = []; v[a] = sg; v[b] = q; v[c] = along; return at(face, ...v); };
      tri(e(a, -1), e(b, -1), e(b, 1)); tri(e(a, -1), e(b, 1), e(a, 1));
    }
  }
  for (const x of S) for (const y of S) for (const z of S) tri(at(0, x, y, z), at(1, x, y, z), at(2, x, y, z));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

// A smooth skin drawn over rings: [x, y, z, rx, rz, square]. rx is the half width across x, rz the
// half depth at right angles to it and to the path (so z for an upright limb, up and down for one
// that runs along z; a path along x has rx along z). `square` 0 is an ellipse, 1 nearly a box.
// `sub` rounds the path and the thickness off with that many steps between rings.
// `side` points rx somewhere else to begin with.
export function LOFT(rings, seg = 10, sub = 2, side = null) {
  const src = rings.map((r) => [r[0], r[1], r[2], r[3], r[4] ?? r[3], r[5] ?? 0]);
  const R = [];
  for (let i = 0; i < src.length - 1; i++) {
    const a = src[Math.max(0, i - 1)], b = src[i], c = src[i + 1], d = src[Math.min(src.length - 1, i + 2)];
    for (let k = 0; k < sub; k++) R.push(b.map((_, m) => { const q = cr(a[m], b[m], c[m], d[m], k / sub); return m === 3 || m === 4 ? Math.max(0.001, q) : q; }));
  }
  R.push(src[src.length - 1]);
  const pos = [], uv = [], idx = [], T = [], N = R.length;
  const P = R.map((r) => v3(r[0], r[1], r[2]));
  const t = v3(0, 0, 0), right = v3(1, 0, 0), fwd = v3(0, 0, 0);
  t.subVectors(P[1], P[0]).normalize();
  if (side) right.set(...side); else if (Math.abs(t.x) > 0.9) right.set(0, 0, 1);
  let len = 0, mean = 0;
  for (const r of R) mean += (r[3] + r[4]) * Math.PI / N;
  for (let i = 0; i < N; i++) {
    t.subVectors(P[Math.min(N - 1, i + 1)], P[Math.max(0, i - 1)]).normalize();
    right.addScaledVector(t, -right.dot(t)).normalize();
    fwd.crossVectors(right, t);
    if (i) len += P[i].distanceTo(P[i - 1]);
    const [, , , rx, rz, sq] = R[i], e = 1 - sq * 0.65;
    for (let j = 0; j <= seg; j++) {
      const a = (j % seg) / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const x = Math.sign(c) * Math.abs(c) ** e * rx, y = Math.sign(s) * Math.abs(s) ** e * rz;
      pos.push(P[i].x + right.x * x + fwd.x * y, P[i].y + right.y * x + fwd.y * y, P[i].z + right.z * x + fwd.z * y);
      uv.push(j / seg * mean / 5, len / 5);
      T.push(i / (N - 1));
    }
  }
  const at = (i, j) => i * (seg + 1) + j;
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < seg; j++) idx.push(at(i, j), at(i + 1, j), at(i, j + 1), at(i, j + 1), at(i + 1, j), at(i + 1, j + 1));
  for (const [i, flip] of [[0, false], [N - 1, true]]) {
    const c = pos.length / 3;
    pos.push(P[i].x, P[i].y, P[i].z); uv.push(0, 0); T.push(i / (N - 1));
    for (let j = 0; j < seg; j++) if (flip) idx.push(c, at(i, j + 1), at(i, j)); else idx.push(c, at(i, j), at(i, j + 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.userData.t = T; // how far along the path each vertex is, for tint()
  return weld(g);
}

// A turned shape from [radius, height] rows, open at both ends. Unlike LOFT its frame never follows
// the path, so a profile can fold back inside itself: bowls, pots, rims, mouldings.
export function TURN(rows, seg = 16, sub = 1) {
  const R = [], n = rows.length;
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sub; k++) R.push([0, 1].map((m) => cr(rows[Math.max(0, i - 1)][m], rows[i][m], rows[i + 1][m], rows[Math.min(n - 1, i + 2)][m], k / sub)));
  R.push(rows[n - 1]);
  const pos = [], uv = [], idx = [], T = [], N = R.length, W = seg + 1, girth = Math.max(...R.map((r) => r[0])) * Math.PI * 2;
  let len = 0;
  for (let i = 0; i < N; i++) {
    const r = Math.max(0.002, R[i][0]);
    if (i) len += Math.hypot(R[i][0] - R[i - 1][0], R[i][1] - R[i - 1][1]);
    for (let j = 0; j <= seg; j++) { const a = ((j % seg) / seg) * Math.PI * 2; pos.push(Math.cos(a) * r, R[i][1], Math.sin(a) * r); uv.push((j / seg) * girth / 5, len / 5); T.push(i / (N - 1)); }
    if (i) for (let j = 0; j < seg; j++) { const a = (i - 1) * W + j, b = i * W + j; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.userData.t = T;
  return weld(g);
}

// A sheet with two sides from fn(u, v) → [x, y, z], u and v from 0 to 1: cloaks, banners, wings.
export function SHEET(fn, nu, nv, th = 0.04) {
  const flat = new THREE.BufferGeometry(), pos = [], uv = [], idx = [], T = [];
  for (let i = 0; i <= nv; i++) for (let j = 0; j <= nu; j++) { const q = fn(j / nu, i / nv); pos.push(...q); uv.push((q[0] + q[2]) / 5, q[1] / 5); T.push(i / nv); }
  const W = nu + 1, M = W * (nv + 1);
  for (let i = 0; i < nv; i++) for (let j = 0; j < nu; j++) { const a = i * W + j; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
  flat.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  flat.setIndex(idx);
  flat.computeVertexNormals();
  const n = flat.attributes.normal, nor = [], k0 = idx.length;
  for (let i = 0; i < M; i++) nor.push(n.getX(i), n.getY(i), n.getZ(i));
  for (let i = 0; i < M; i++) {
    pos.push(pos[i * 3] - nor[i * 3] * th, pos[i * 3 + 1] - nor[i * 3 + 1] * th, pos[i * 3 + 2] - nor[i * 3 + 2] * th);
    nor.push(-nor[i * 3], -nor[i * 3 + 1], -nor[i * 3 + 2]);
    uv.push(uv[i * 2], uv[i * 2 + 1]); T.push(T[i]);
  }
  for (let i = 0; i < k0; i += 3) idx.push(idx[i] + M, idx[i + 2] + M, idx[i + 1] + M);
  // the thin edges get corners of their own and face away from the sheet's middle
  const rim = [], P = (i) => v3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  for (let j = 0; j < nu; j++) rim.push([j, j + 1, j + W], [nv * W + j, nv * W + j + 1, (nv - 1) * W + j]);
  for (let i = 0; i < nv; i++) rim.push([i * W, (i + 1) * W, i * W + 1], [i * W + nu, (i + 1) * W + nu, i * W + nu - 1]);
  for (const [a, b, inner] of rim) {
    const A = P(a), B = P(b), C = P(a + M), f = B.clone().sub(A).cross(C.clone().sub(A));
    if (f.lengthSq() < 1e-14) continue;
    const flip = f.dot(A.clone().sub(P(inner))) < 0, o = pos.length / 3;
    f.normalize().multiplyScalar(flip ? -1 : 1);
    for (const i of [a, b, a + M, b + M]) { pos.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); nor.push(f.x, f.y, f.z); uv.push(uv[i * 2], uv[i * 2 + 1]); T.push(T[i]); }
    if (flip) idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); else idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.userData.t = T;
  return g;
}

// A turned shape whose surface falls in folds: robes, skirts, sacks. Profile rows are [radius, y,
// how deep the folds are (0..1)]; `flat` squashes it front to back.
export function ROBE(profile, folds = 9, depth = 0.1, seg = 28, flat = 1) {
  const pos = [], uv = [], idx = [], W = seg + 1, N = profile.length;
  profile.forEach(([r, y, f = 0], i) => {
    for (let j = 0; j <= seg; j++) {
      const a = (j % seg) / seg * Math.PI * 2;
      const q = r * (1 + depth * f * (Math.cos(a * folds + Math.sin(a * 2 + 1) * 0.9 + i * 0.12) - 0.2));
      pos.push(Math.sin(a) * q, y, Math.cos(a) * q * flat);
      uv.push(j / seg * r * 6.283 / 5, y / 5);
    }
  });
  const up = profile[N - 1][1] > profile[0][1];
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * W + j, b = a + 1, c = a + W, d = c + 1;
    if (up) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return weld(g);
}

// a double-edged blade along +y from y = 0: a flat diamond that narrows to a point
export function BLADE(len, w, th = 0.05, tip = 0.14) {
  return facet(LOFT([[0, 0, 0, w / 2, th / 2], [0, len * 0.55, 0, w * 0.47, th / 2], [0, len * (1 - tip), 0, w * 0.4, th * 0.42], [0, len, 0, 0.004, 0.004]], 4, 1));
}

// ---------- paint ----------
// Figures are painted per vertex: all their cloth, skin, leather and wood share one material and
// all their metal another, so a figure of twenty colours costs two or three draw calls.
const _c = new THREE.Color(), _d = new THREE.Color();

// Colour a geometry: one colour, or fn({ x, y, z, nx, ny, nz, t }) → colour, where t runs from 0
// to 1 along a LOFT or down a SHEET.
export function tint(geo, c) {
  const p = geo.attributes.position, n = geo.attributes.normal, T = geo.userData.t;
  const out = new Float32Array(p.count * 3);
  if (typeof c !== 'function') _c.set(c);
  for (let i = 0; i < p.count; i++) {
    if (typeof c === 'function') _c.set(c({ x: p.getX(i), y: p.getY(i), z: p.getZ(i), nx: n.getX(i), ny: n.getY(i), nz: n.getZ(i), t: T ? T[i] : 0 }));
    out[i * 3] = _c.r; out[i * 3 + 1] = _c.g; out[i * 3 + 2] = _c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return geo;
}
// a colour between two, k from 0 to 1
export function mix(a, b, k) { return _c.set(a).lerp(_d.set(b), Math.min(1, Math.max(0, k))).getHex(); }

// a paint name or a colour, as a colour
export const hue = (c) => (typeof c === 'string' ? PAINT[c][0] : c);

// what each paint looks like: [colour, metal?]
export const PAINT = {
  steel: [0xc2c8d2, 1], iron: [0x7d8087, 1], blackIron: [0x4a4b50, 1], brass: [0xc79a45, 1], gold: [0xf0b840, 1], silver: [0xd8dce4, 1],
  leather: [0x64422a], darkLeather: [0x3c281b], wood: [0x7a5230], darkWood: [0x4a3020], rope: [0xa88858], canvas: [0xb09a72], parchment: [0xd9c79a],
  red: [0x9c2420], blue: [0x2c4488], green: [0x33633a], purple: [0x55306e], linen: [0xe0d5bb], black: [0x15120f],
  bone: [0xd9cda9], horn: [0xd8c69c], teeth: [0xeee6cc], skin: [0xd6a17c], skinWarm: [0xb47a54], skinDeep: [0x74492f], hair: [0x3b2517], hairGrey: [0xc9c5bc],
};

// Like add() in geom.js, with a paint name from PAINT, a colour, or a function for tint().
export function paint(parent, geo, c, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, metal = false) {
  let shiny = metal, col = c;
  if (typeof c === 'string') {
    const e = PAINT[c];
    if (!e) throw new Error('no paint ' + c);
    col = e[0]; shiny = metal || !!e[1];
  }
  const m = new THREE.Mesh(tint(geo, col), mat(shiny ? 'figureMetal' : 'figure'));
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

// Darken a painted figure where its own parts crowd the light out: under the chin and the arms,
// between the legs, inside a hood. The figure is marked into a coarse grid of filled cells, and each
// vertex feels its way outwards through it. Done once per figure, when its prototype is built.
const DIRS = [];
for (let k = 0; k < 14; k++) { const y = 1 - (2 * k + 1) / 14, r = Math.sqrt(1 - y * y), a = k * 2.39996; DIRS.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
export function shade(root, strength = 0.62) {
  root.updateMatrixWorld(true);
  const list = [], box = new THREE.Box3(), a = v3(0, 0, 0), b = v3(0, 0, 0), c = v3(0, 0, 0), nm = new THREE.Matrix3();
  root.traverse((m) => {
    if (!m.isMesh || !m.geometry.attributes.color) return;
    const p = m.geometry.attributes.position, w = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { a.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); a.toArray(w, i * 3); box.expandByPoint(a); }
    list.push({ m, w });
  });
  if (!list.length) return root;
  const size = box.getSize(v3(0, 0, 0)), cell = Math.max(0.07, Math.max(size.x, size.y, size.z) / 90);
  const nx = Math.ceil(size.x / cell) + 1, ny = Math.ceil(size.y / cell) + 1, nz = Math.ceil(size.z / cell) + 1;
  const grid = new Uint8Array(nx * ny * nz);
  const at = (x, y, z) => {
    const i = Math.floor((x - box.min.x) / cell), j = Math.floor((y - box.min.y) / cell), k = Math.floor((z - box.min.z) / cell);
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : (k * ny + j) * nx + i;
  };
  for (const { m, w } of list) {
    const ix = m.geometry.index, count = ix ? ix.count : w.length / 3;
    for (let i = 0; i < count; i += 3) {
      a.fromArray(w, (ix ? ix.getX(i) : i) * 3); b.fromArray(w, (ix ? ix.getX(i + 1) : i + 1) * 3); c.fromArray(w, (ix ? ix.getX(i + 2) : i + 2) * 3);
      const n = Math.min(24, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / cell));
      for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) {
        const s = u / n, t = v / n, r = 1 - s - t, q = at(a.x * r + b.x * s + c.x * t, a.y * r + b.y * s + c.y * t, a.z * r + b.z * s + c.z * t);
        if (q >= 0) grid[q] = 1;
      }
    }
  }
  for (const { m, w } of list) {
    const nor = m.geometry.attributes.normal, col = m.geometry.attributes.color;
    nm.getNormalMatrix(m.matrixWorld);
    for (let i = 0; i < nor.count; i++) {
      a.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      const x = w[i * 3] + a.x * cell * 1.7, y = w[i * 3 + 1] + a.y * cell * 1.7, z = w[i * 3 + 2] + a.z * cell * 1.7;
      let shut = 0, all = 0;
      for (const d of DIRS) {
        const f = d[0] * a.x + d[1] * a.y + d[2] * a.z;
        if (f < 0.1) continue;
        all += f;
        for (let k = 1; k <= 5; k++) { const q = at(x + d[0] * cell * k * 1.3, y + d[1] * cell * k * 1.3, z + d[2] * cell * k * 1.3); if (q >= 0 && grid[q]) { shut += f * (1.1 - k * 0.16); break; } }
      }
      const k = (1 - strength * Math.min(1, shut / (all || 1))) * (0.9 + 0.1 * a.y);
      col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
    }
  }
  return root;
}
