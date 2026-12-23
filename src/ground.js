import * as THREE from 'three';
import { CELL, LEVEL, FLOOR_Y, GRID_W, GRID_D, lineX, lineZ, hash2, inGrid } from './config.js';
import { tex } from './textures.js';
import { byId } from './catalog.js';
import { footprint, edgeKey } from './state.js';
import { HOLE_RES } from './heightmask.js';
import { coverUniforms, SCATTER_GLSL, COVER_GLSL } from './groundcover.js';

// The skin over raised and sunken earth. Levels are whole steps per square, but the ground drawn
// over them is one smooth surface: rounded lips, sloping banks, softened corners. It is a height
// function sampled square by square, so neighbouring patches always meet. The same function writes
// the outline where the landscape is cut away (heightmask.js), so grass and bank follow one line.
//
// Earth keeps clear of what is built on it. An edge between two heights is one of:
const NAT = 0; //   open ground: the bank starts back from the line and spills over it
const WALL = 1; //  a wall or fence stands on the line: the ground stays under it
const CRISP = 2; // stairs, water: full height right up to the line, then straight down
const STONE = 3; // the side is drawn as a block by world.js (masonry, pits): no earth in front
// where the bank starts (feet past the line), how wide it is, how far corners and outline soften
const SHAPE = [[-0.75, 1.7, 1], [0.05, 0.85, 0], [0, 0.12, 0], [-0.12, 0.12, 0]];
const ROUND = 1.5; // corner radius, ft

// floors that are ground themselves: near a drop the skin replaces their tile
const EARTHY = { dirt: 'dirt', grass: 'grass', sand: 'sand', snow: 'snow', mossy: 'moss' };
export const isEarth = (f) => !f || f in EARTHY;

// rows close together near the lines, where the banks are
const ROWS = [0, 0.15, 0.35, 0.6, 0.9, 1.25, 1.7, 2.5, 3.3, 3.75, 4.1, 4.4, 4.65, 4.85, 5];

const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const smooth = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
function noise(x, z, s) {
  const i = Math.floor(x), j = Math.floor(z), u = smooth(x - i), v = smooth(z - j);
  const a = hash2(i, j, s), b = hash2(i + 1, j, s), c = hash2(i, j + 1, s), d = hash2(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const wobble = (x, z) => (noise(x / 3.1, z / 3.1, 71) - 0.5) * 0.75 + (noise(x / 1.1, z / 1.1, 72) - 0.5) * 0.28;

// distance outside a square corner (a, b < 0 inside) whose tip is rounded off
function corner(a, b, r) {
  const p = a + r, q = b + r;
  return Math.min(Math.max(p, q), 0) + Math.hypot(Math.max(p, 0), Math.max(q, 0)) - r;
}
// Signed distance to the higher ground round one grid corner: negative on it. `m` says which of the
// four squares are high: 1 north-west, 2 north-east, 4 south-west, 8 south-east.
function distance(m, u, v, r) {
  switch (m) {
    case 1: return corner(u, v, r);
    case 2: return corner(-u, v, r);
    case 4: return corner(u, -v, r);
    case 8: return corner(-u, -v, r);
    case 3: return v;
    case 12: return -v;
    case 5: return u;
    case 10: return -u;
    case 14: return -corner(u, v, r);
    case 13: return -corner(-u, v, r);
    case 11: return -corner(u, -v, r);
    case 7: return -corner(-u, -v, r);
    case 9: return Math.min(corner(u, v, r), corner(-u, -v, r));
    case 6: return Math.min(corner(-u, v, r), corner(u, -v, r));
    default: return m ? -99 : 99;
  }
}

// ---------- material ----------
// The top (grass, soil, sand) lies on whatever is level enough, layered soil shows on the banks and
// gives way to rock further down. Textures are laid by position, so nothing stretches on a slope.
const COMMON = /* glsl */ `
varying vec3 vSkinP; varying vec3 vSkinN; varying vec3 vSkinTint; varying float vSkinShade;`;
function skinMaterial(topMap) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1 });
  m.userData.uniforms = {
    uTop: { value: topMap },
    uTopUv: { value: new THREE.Vector4(1 / CELL, 1 / CELL, 0, 0) },
    uTopKind: { value: 0 }, // 0 a laid floor or mat, 1 the landscape's own ground, 2 bare soil
    ...coverUniforms,
    uSide: { value: tex('strata').map },
    uRock: { value: tex('caveRock').map },
    uEarth: { value: new THREE.Color(1, 1, 1) },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, m.userData.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec3 aTint; attribute float aShade;${COMMON}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkinP = position; vSkinN = normal; vSkinTint = aTint; vSkinShade = aShade;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>${COMMON}
uniform sampler2D uTop, uSide, uRock; uniform vec4 uTopUv; uniform float uTopKind; uniform vec3 uEarth;
${SCATTER_GLSL}${COVER_GLSL}
float skinH = 0.0;`)
      .replace('#include <map_fragment>', /* glsl */ `
{
  vec3 n = normalize(vSkinN + vec3(0.0, 1e-5, 0.0));
  vec2 w = n.xz * n.xz + 1e-5; w /= w.x + w.y;
  vec2 uvX = vSkinP.zy / ${CELL.toFixed(1)}, uvZ = vSkinP.xy / ${CELL.toFixed(1)}, uvY = vSkinP.xz / ${CELL.toFixed(1)};
  vec3 top;
  if (uTopKind == 1.0) top = groundCover(vSkinP.xz, vSkinTint, 1.0);
  else if (uTopKind == 2.0) {
    top = scatterTap(uTop, uvY, dFdx(uvY), dFdy(uvY), 6.28, 1.6).rgb * vSkinTint;
    top = mix(scatterTap(uRock, uvY, dFdx(uvY), dFdy(uvY), 6.28, 1.6).rgb * vec3(0.39, 0.36, 0.31), top, smoothstep(-6.6, -5.6, vSkinP.y));
  }
  else top = texture2D(uTop, vSkinP.xz * uTopUv.xy + uTopUv.zw).rgb * vSkinTint;
  const vec3 L = vec3(0.3, 0.59, 0.11);
  vec2 dxX = dFdx(uvX), dyX = dFdy(uvX), dxZ = dFdx(uvZ), dyZ = dFdy(uvZ);
  float k = 1.0;
  vec3 c = top;
  if (n.y < 0.995) { // a bank
    vec3 side = (layerTap(uSide, uvX, dxX, dyX).rgb * w.x + layerTap(uSide, uvZ, dxZ, dyZ).rgb * w.y) * uEarth;
    float grain = dot(side, L), deep = smoothstep(-5.9, -4.9, vSkinP.y + (grain - 0.12) * 2.0);
    if (deep < 1.0) {
      vec3 rock = (scatterTap(uRock, uvX, dxX, dyX, 6.28, 1.6).rgb * w.x + scatterTap(uRock, uvZ, dxZ, dyZ, 6.28, 1.6).rgb * w.y) * vec3(0.39, 0.36, 0.31) * 1.05;
      side = mix(rock, side, deep);
    }
    k = smoothstep(0.52, 0.97, n.y + clamp(grain - 0.12, -0.12, 0.2) * 0.7 + smoothstep(0.93, 0.995, n.y) * 0.1);
    c = mix(side, top, k);
  }
  skinH = sqrt(dot(c, L)) * mix(0.3, 0.1, k);
  diffuseColor.rgb *= c * vSkinShade;
}`)
      // relief from the picture itself: lighter is higher
      .replace('#include <normal_fragment_maps>', /* glsl */ `
{
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1) * faceDirection;
  vec3 g = abs(det) * normal - sign(det) * (dFdx(skinH) * r1 + dFdy(skinH) * r2);
  float l = dot(g, g);
  if (l > 1e-16) normal = g / sqrt(l);
}`);
  };
  m.customProgramCacheKey = () => 'ground-skin';
  return m;
}

export class GroundSkin {
  constructor(parent) {
    this.parent = parent;
    this.cache = new Map(); // "i,j" -> { sig, patch }
    this.meshes = new Map(); // kind -> Mesh
    this.look = null; // the landscape's own ground: see Environment.groundLook
    this.lookId = 0;
    this.soft = new Set(); // squares whose earthy floor tile the skin replaces
  }

  setLook(look) {
    this.look = look;
    this.lookId++;
    for (const [kind, m] of this.meshes) this.dress(kind, m.material);
  }

  dress(kind, m) {
    const u = m.userData.uniforms, L = this.look;
    if (L) u.uEarth.value.setRGB(...L.earth); else u.uEarth.value.setRGB(1, 1, 1);
    if (kind === 'ground' && L?.map) { u.uTop.value = L.map; u.uTopUv.value.set(...L.uv); }
    u.uTopKind.value = kind === 'soil' ? 2 : kind === 'ground' && L?.cover ? 1 : 0;
  }

  mesh(kind) {
    let m = this.meshes.get(kind);
    if (!m) {
      const material = skinMaterial(tex(EARTHY[kind] || 'dirt').map);
      this.dress(kind, material);
      m = new THREE.Mesh(new THREE.BufferGeometry(), material);
      m.name = 'ground:' + kind;
      m.castShadow = m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      m.layers.enable(1);
      this.parent.add(m);
      this.meshes.set(kind, m);
    }
    return m;
  }

  // Work out every patch again after the map changed. `holes` is the fine outline of heightmask.js.
  // Patches are kept as long as nothing within a square of them changes, so dragging stays quick.
  update(state, holes) {
    const d = state.data;
    this.soft.clear();
    holes.fill(0);
    const byKind = new Map();
    if (Object.keys(d.heights || {}).length) {
      // squares under stairs, or under pieces that span two heights: the ground must stay square there
      const stiff = new Set();
      for (const ob of d.objects) {
        const [w, dd] = footprint(ob.t, ob.r);
        const [lo, hi] = state.footprintLevels(ob.t, ob.i, ob.j, ob.r);
        if (byId[ob.t].stair || lo !== hi) for (let a = 0; a < w; a++) for (let b = 0; b < dd; b++) stiff.add(`${ob.i + a},${ob.j + b}`);
      }
      const near = new Set();
      for (const k in d.heights) {
        const [i, j] = k.split(',').map(Number);
        for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) if (inGrid(i + a, j + b)) near.add((j + b) * GRID_W + i + a);
      }
      const cells = new Map();
      const cell = (i, j) => {
        const k = `${i},${j}`;
        let c = cells.get(k);
        if (!c) cells.set(k, (c = this.square(state, i, j, stiff.has(k))));
        return c;
      };
      const edge = (o, i, j) => (d.edges[edgeKey(o, i, j)] ? 1 : 0);
      for (const n of near) {
        const i = n % GRID_W, j = (n - i) / GRID_W, k = `${i},${j}`;
        const c = [];
        let mixed = false, sig = this.lookId + '';
        for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const q = cell(i + a, j + b); c.push(q); if (q.T !== c[0].T) mixed = true; sig += '|' + q.sig; }
        const me = c[4];
        if (me.liquid && c.some((q) => !q.liquid)) mixed = true; // the bed needs a side
        if (!mixed && (me.f || me.T === 0)) { if (me.T < 0) this.stamp(holes, i, j, null, 255); continue; }
        // pieces on the twelve lines that touch this square's corners
        const E = {};
        for (let q = 0; q < 2; q++) {
          for (let a = -1; a < 2; a++) { E[`h${a},${q}`] = edge('h', i + a, j + q); E[`v${q},${a}`] = edge('v', i + q, j + a); }
        }
        sig += '|' + Object.values(E).join('');
        let e = this.cache.get(k);
        if (!e || e.sig !== sig) this.cache.set(k, (e = { sig, patch: this.build(i, j, c, E) }));
        this.stamp(holes, i, j, e.patch.hole, 0);
        if (me.soft && me.f) this.soft.add(k);
        if (me.pit) continue;
        if (!me.soft && !me.liquid && !c.some((q) => q.soft && q.T > me.T)) continue; // wholly under masonry
        if (!byKind.has(me.kind)) byKind.set(me.kind, []);
        byKind.get(me.kind).push(e.patch);
      }
      if (this.cache.size > near.size * 2 + 200) for (const k of this.cache.keys()) { const [i, j] = k.split(',').map(Number); if (!near.has(j * GRID_W + i)) this.cache.delete(k); }
    }
    for (const [kind, list] of byKind) this.fill(this.mesh(kind), list);
    for (const [kind, m] of this.meshes) m.visible = byKind.has(kind);
  }

  square(state, i, j, stiff) {
    const inside = inGrid(i, j);
    const T = inside ? state.topAt(i, j) : 0;
    const f = (inside && state.floorAt(i, j)) || null;
    const it = f && byId[f];
    const soft = isEarth(f);
    // how high the skin lies: just under the landscape, level with floor tiles, or out of sight under them
    const y = T + (!f ? (T === 0 ? -0.08 : 0) : soft ? FLOOR_Y : it.liquid ? -1.1 : -0.06);
    const kind = f && soft ? f : !f && T >= 0 && this.look ? 'ground' : 'soil';
    return { T, y, f, soft, inside, pit: !!it?.pit, liquid: !!it?.liquid, stiff, kind, sig: `${T},${f || ''},${+stiff}${+inside}` };
  }

  // what kind of drop lies between two squares; null when there is none
  drop(a, b, piece) {
    if (a.y === b.y) return null;
    if (a.T === b.T && (a.liquid || b.liquid)) return a.liquid && b.liquid ? null : CRISP;
    if (a.T === b.T) return a.soft && b.soft ? (piece ? CRISP : NAT) : (a.y > b.y ? a : b).soft ? CRISP : STONE;
    const hi = a.T > b.T ? a : b, lo = hi === a ? b : a;
    if (!hi.soft || !lo.inside || lo.pit) return STONE;
    if (hi.stiff || lo.stiff || !hi.inside) return CRISP;
    return piece ? WALL : NAT;
  }

  build(i, j, c, E) {
    const x0 = lineX(i), z0 = lineZ(j);
    // the four corners of this square, each with the four squares and four lines round it
    const corners = [];
    for (let qz = 0; qz < 2; qz++) for (let qx = 0; qx < 2; qx++) {
      const at = (a, b) => c[(qz + b) * 3 + qx + a];
      const q = [at(0, 0), at(1, 0), at(0, 1), at(1, 1)];
      const pc = [E[`v${qx},${qz - 1}`], E[`v${qx},${qz}`], E[`h${qx - 1},${qz}`], E[`h${qx},${qz}`]]; // north, south, west, east
      const ln = [this.drop(q[0], q[1], pc[0]), this.drop(q[2], q[3], pc[1]), this.drop(q[0], q[2], pc[2]), this.drop(q[1], q[3], pc[3])];
      const worst = Math.max(pc.some(Boolean) ? WALL : NAT, ...ln.map((l) => l ?? NAT));
      const ys = [...new Set(q.map((s) => s.y))].sort((a, b) => a - b);
      const steps = [];
      for (let k = 1; k < ys.length; k++) steps.push({ rise: ys[k] - ys[k - 1], m: q.reduce((m, s, n) => m | (s.y >= ys[k] ? 1 << n : 0), 0) });
      corners.push({ x: qx * CELL, z: qz * CELL, low: ys[0], steps, tip: SHAPE[worst], lines: ln.map((l) => SHAPE[l ?? worst]), sunk: q.reduce((m, s, n) => m | (s.T >= 0 ? 1 << n : 0), 0) });
    }
    const P = [0, 0, 0];
    const shape = (co, u, v) => {
      const a = Math.abs(u), b = Math.abs(v), A = co.lines[v < 0 ? 0 : 1], B = co.lines[u < 0 ? 2 : 3];
      const ka = smooth(b / 2.3), kb = smooth(a / 2.3), w = a + b > 1e-6 ? b / (a + b) : 0.5;
      for (let k = 0; k < 3; k++) P[k] = (co.tip[k] + (A[k] - co.tip[k]) * ka) * w + (co.tip[k] + (B[k] - co.tip[k]) * kb) * (1 - w);
      return P;
    };
    // the corner nearest a point of the square, measured in feet from its north-west
    const nearest = (x, z) => corners[(z >= CELL / 2 ? 2 : 0) + (x >= CELL / 2 ? 1 : 0)];
    const out = { y: 0, shade: 1 };
    const sample = (co, x, z, shaded) => {
      out.y = co.low; out.shade = 1;
      if (!co.steps.length) return out;
      const u = x - co.x, v = z - co.z;
      const [start, width, nat] = shape(co, u, v);
      const wob = nat > 0.01 ? wobble(x0 + x, z0 + z) * nat : 0;
      for (const s of co.steps) {
        const t = (distance(s.m, u, v, ROUND * nat) + wob - start) / width;
        out.y += s.rise * (1 - smooth(t));
        // the worn lip catches the light; daylight is scarcer at the foot of the bank
        if (shaded && s.rise > 0.5) out.shade *= 1 + 0.2 * nat * smooth((t + 0.1) / 0.3) * (1 - smooth((t - 0.2) / 0.3));
        if (shaded && s.rise > 0.5) out.shade *= 1 - 0.34 * Math.min(1, s.rise / LEVEL) * smooth((t - 0.25) / 0.6) * (1 - smooth((t - 1) / 1.3));
      }
      return out;
    };

    const me = c[4];
    const flat = corners.every((co) => !co.steps.length);
    const rows = flat ? [0, CELL / 2, CELL] : ROWS, n = rows.length;
    const pos = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3), tint = new Float32Array(n * n * 3), shade = new Float32Array(n * n);
    const e = 0.07;
    let o = 0;
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++, o++) {
      const x = rows[a], z = rows[b], co = nearest(x, z);
      const s = sample(co, x, z, true);
      const X = x0 + x, Z = z0 + z;
      pos[o * 3] = X; pos[o * 3 + 1] = s.y; pos[o * 3 + 2] = Z;
      shade[o] = s.shade * (0.9 + noise(X / 7, Z / 7, 73) * 0.2);
      let nx = 0, nz = 0;
      if (co.steps.length) {
        nx = (sample(co, x - e, z).y - sample(co, x + e, z).y) / (2 * e);
        nz = (sample(co, x, z - e).y - sample(co, x, z + e).y) / (2 * e);
      }
      const l = Math.hypot(nx, 1, nz);
      nor[o * 3] = nx / l; nor[o * 3 + 1] = 1 / l; nor[o * 3 + 2] = nz / l;
      if (me.kind === 'ground') { this.look.colour(X, Z, tint, o * 3); if (me.T === 0) shade[o] = s.shade; } // same tone as the landscape it joins
      else if (me.kind === 'soil' && this.look) tint.set(this.look.earth, o * 3);
      else tint.fill(1, o * 3, o * 3 + 3);
    }
    const index = [];
    for (let b = 0; b < n - 1; b++) for (let a = 0; a < n - 1; a++) {
      const p = b * n + a, q = p + 1, r = p + n, s = r + 1;
      // split each cell of the mesh along its more level diagonal
      if (Math.abs(pos[p * 3 + 1] - pos[s * 3 + 1]) < Math.abs(pos[q * 3 + 1] - pos[r * 3 + 1])) index.push(p, r, s, p, s, q); else index.push(p, r, q, q, r, s);
    }

    // every second row is plenty for a shadow, at a quarter of the triangles
    const caster = [];
    for (let b = 0; b < n - 1; b += 2) for (let a = 0; a < n - 1; a += 2) {
      const p = b * n + a, q = p + 2, r = p + n * 2, s = r + 2;
      caster.push(p, r, q, q, r, s);
    }

    // where the landscape above sunken ground opens up: distance past the lip, 128 = on it
    let hole = null;
    if (c.some((q) => q.T < 0)) {
      hole = new Uint8Array(HOLE_RES * HOLE_RES);
      for (let b = 0; b < HOLE_RES; b++) for (let a = 0; a < HOLE_RES; a++) {
        const x = ((a + 0.5) / HOLE_RES) * CELL, z = ((b + 0.5) / HOLE_RES) * CELL;
        const co = nearest(x, z), u = x - co.x, v = z - co.z;
        const [start, width, nat] = shape(co, u, v);
        const past = distance(co.sunk, u, v, ROUND * nat) + (nat > 0.01 ? wobble(x0 + x, z0 + z) * nat : 0) - start - width * 0.07;
        hole[b * HOLE_RES + a] = Math.round(128 + 127 * Math.max(-1, Math.min(1, past / 2)));
      }
    }
    return { pos, nor, tint, shade, index, caster, count: n * n, hole };
  }

  stamp(holes, i, j, hole, value) {
    for (let b = 0; b < HOLE_RES; b++) {
      const at = (j * HOLE_RES + b) * GRID_W * HOLE_RES + i * HOLE_RES;
      if (hole) holes.set(hole.subarray(b * HOLE_RES, (b + 1) * HOLE_RES), at); else holes.fill(value, at, at + HOLE_RES);
    }
  }

  fill(mesh, list) {
    if (mesh.userData.list?.length === list.length && list.every((p, k) => p === mesh.userData.list[k])) return;
    mesh.userData.list = list;
    let n = 0, t = 0, u = 0;
    for (const p of list) { n += p.count; t += p.index.length; u += p.caster.length; }
    const seen = t;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), tint = new Float32Array(n * 3), shade = new Float32Array(n), index = new Uint32Array(t + u);
    n = t = u = 0;
    for (const p of list) {
      pos.set(p.pos, n * 3); nor.set(p.nor, n * 3); tint.set(p.tint, n * 3); shade.set(p.shade, n);
      for (const k of p.index) index[t++] = k + n;
      for (const k of p.caster) index[seen + u++] = k + n;
      n += p.count;
    }
    mesh.geometry.dispose();
    const g = (mesh.geometry = new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('aTint', new THREE.BufferAttribute(tint, 3));
    g.setAttribute('aShade', new THREE.BufferAttribute(shade, 1));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    // one index holds both: what the camera draws, then what the shadow maps draw
    g.setDrawRange(0, seen);
    mesh.onBeforeShadow = () => g.setDrawRange(seen, u);
    mesh.onAfterShadow = () => g.setDrawRange(0, seen);
    g.computeBoundingSphere();
  }
}
