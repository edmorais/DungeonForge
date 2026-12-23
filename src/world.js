import * as THREE from 'three';
import { CELL, LEVEL, WALL_H, FLOOR_Y, GRID_W, GRID_D, cellX, cellZ, lineX, lineZ, hash2, inGrid, worldToCell } from './config.js';
import { G, add, BX } from './geom.js';
import { updateMask, holeData, holeTexture } from './heightmask.js';
import { GroundSkin, isEarth } from './ground.js';
import { byId, POSTS, POST_RANK, framePost } from './catalog.js';
import { splitPrototype, InstancedSet } from './geom.js';
import { cutPlane } from './materials.js';
import { footprint, parseEdge, edgeKey, edgeCenter } from './state.js';
import { HEROES, HERO_COLOUR } from './heroes.js';

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
// the sets that hold walk-mode state (see saveRuntime)
const RUNTIME_SETS = ['openDoors', 'openChests', 'defeated', 'consumed', 'sprung', 'spotted', 'unlocked'];

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

// one block of foundation masonry or earth, a square wide and a level high, bottom at y = 0
const COLUMN_MAT = { earth: 'earthBank', rock: 'pitRock', stone: 'foundation' };
const buildColumn = (m) => () => {
  const g = G();
  add(g, BX(CELL, LEVEL, CELL), m, 0, LEVEL / 2, 0);
  return g;
};

function mtx(x, y, z, ry, sx = 1, sy = 1, sz = 1) {
  _q.setFromAxisAngle(UP, ry);
  _v.set(x, y, z);
  _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_v, _q, _s);
}

export class World {
  constructor(scene, state) {
    this.scene = scene;
    this.state = state;
    this.root = new THREE.Group();
    this.root.name = 'dungeon';
    scene.add(this.root);
    this.protos = new Map();
    this.sets = new Map(); // key -> InstancedSet
    this.ground = new GroundSkin(this.root); // smooth earth over raised and sunken squares
    this.setLayer = new Map(); // key -> layer for visibility toggles
    this.dynEdges = new Map(); // edgeKey -> {key, group, nodes}
    this.dynObjs = new Map(); // id -> {sig, group, flames, lids, ...}
    this.lights = [];
    this.flames = [];
    this.openDoors = new Set();
    this.openChests = new Set();
    this.defeated = new Set();
    this.consumed = new Set();
    this.creatureHp = new Map();
    // walk-mode state that never touches the saved map
    this.creatures = []; // the creature objects on the map
    this.runtimePos = new Map(); // id -> { i, j }: where a creature has walked to
    this.sprung = new Set(); // traps that have gone off or been disarmed
    this.spotted = new Set(); // hidden traps the walker has noticed
    this.unlocked = new Set(); // locked doors opened with a key or a pick
    this.lightsMoved = false; // a light source changed place or went out; main re-deals the light pool
    this.lookAt = null; // player position in walk mode
    this.cutHeight = Infinity;
    this.walkMode = false;
    this.needsShadow = true;
    this.time = 0;

    // cutaway caps
    this.capMat = new THREE.MeshStandardMaterial({ color: 0x2b2622, roughness: 1 });
    this.capMesh = null;
    this.capCap = 0;

    state.onChange(() => this.sync());
  }

  proto(key, build) {
    let p = this.protos.get(key);
    if (!p) {
      p = splitPrototype(build());
      this.protos.set(key, p);
    }
    return p;
  }

  set(key, parts, layer) {
    let s = this.sets.get(key);
    if (!s) {
      s = new InstancedSet(this.root, parts, { layer: 1 });
      this.sets.set(key, s);
      this.setLayer.set(key, layer);
    }
    return s;
  }

  // the landscape's own ground (Environment.groundLook), which the earth banks carry on
  setGroundLook(look) { this.ground.setLook(look); this.sync(); }

  // height of the ground surface of a square (feet), not counting floor tiles
  groundTop(i, j) { return inGrid(i, j) ? this.state.topAt(i, j) : 0; }

  floorTop(i, j) {
    const g = this.groundTop(i, j);
    const f = this.state.floorAt(i, j);
    if (!f) return g;
    const it = byId[f];
    if (it.liquid || it.pit) return g;
    return g + FLOOR_Y;
  }

  // walls stand on the higher of the squares on either side of their line
  edgeBase(o, i, j, span = 1) {
    let b = -Infinity;
    for (let k = 0; k < span; k++) {
      const a = o === 'h' ? [i + k, j - 1] : [i - 1, j + k];
      const c = o === 'h' ? [i + k, j] : [i, j + k];
      b = Math.max(b, inGrid(...a) ? this.state.topAt(...a) : -Infinity, inGrid(...c) ? this.state.topAt(...c) : -Infinity);
    }
    return Number.isFinite(b) ? b : 0;
  }
  vertexBase(vi, vj) {
    let b = -Infinity;
    for (const [a, c] of [[vi - 1, vj - 1], [vi, vj - 1], [vi - 1, vj], [vi, vj]]) if (inGrid(a, c)) b = Math.max(b, this.state.topAt(a, c));
    return Number.isFinite(b) ? b : 0;
  }

  sync() {
    const d = this.state.data;
    const batches = new Map(); // key -> {parts, layer, mats: []}
    const push = (key, build, matrix, layer, tint = 1) => {
      let b = batches.get(key);
      if (!b) {
        const p = this.proto(key, build);
        b = { parts: p.parts, dynamic: p.dynamic, layer, mats: [], tints: [] };
        batches.set(key, b);
      }
      if (b.parts.length) { b.mats.push(matrix); b.tints.push(tint); }
      return b;
    };
    this.lights = [];

    // ---- raised and sunken ground: a smooth skin over the earth ----
    updateMask(this.state);
    this.ground.update(this.state, holeData);
    holeTexture.needsUpdate = true;

    // ---- floors ----
    for (const k in d.floors) {
      const [i, j] = k.split(',').map(Number);
      const t = d.floors[k];
      const it = byId[t];
      const rot = it.liquid || it.pit ? 0 : Math.floor(hash2(i, j, 5) * 4) * (Math.PI / 2);
      const gy = this.groundTop(i, j);
      if (!this.ground.soft.has(k)) push('f:' + t, it.build, mtx(cellX(i), gy, cellZ(j), rot), 'floor', it.liquid || it.pit ? 1 : 0.86 + hash2(i, j, 21) * 0.2);
      if (it.light && hash2(i, j, 9) < 0.34) this.addLight(it.light, mtx(cellX(i), gy, cellZ(j), 0));
    }

    // ---- masonry under built floors, one block a level wherever a square's side is exposed ----
    const hasHeights = Object.keys(d.heights || {}).length > 0;
    if (hasHeights) {
      for (let i = 0; i < GRID_W; i++) for (let j = 0; j < GRID_D; j++) {
        const T = this.groundTop(i, j);
        let B = T;
        const f = d.floors[`${i},${j}`];
        const earth = isEarth(f);
        // earth has its own skin (ground.js), except above an open pit, whose square has none
        for (const [a, c] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) if (!earth || byId[d.floors[`${a},${c}`]]?.pit) B = Math.min(B, this.groundTop(a, c));
        if (B >= T) continue;
        const yOff = earth ? -0.1 : 0; // just under the skin
        for (let y = B; y < T - 0.01; y += LEVEL) {
          // earth gives way to bedrock more than one block below the surface
          const kind = earth ? (y < -2 * LEVEL - 0.01 ? 'rock' : 'earth') : 'stone';
          push('col:' + kind, buildColumn(COLUMN_MAT[kind]), mtx(cellX(i), y + yOff, cellZ(j), 0), 'floor', 0.82 + hash2(i * 7 + y, j, 41) * 0.22);
        }
      }
    }

    // ---- edges ----
    const vertexPosts = new Map(); // "vi,vj" -> postType
    const caps = [];
    const seenDyn = new Set();
    const cut = this.cutHeight;
    for (const k in d.edges) {
      const e = d.edges[k];
      if (e.t === 'cover') continue; // drawn by its anchor
      const it = byId[e.t];
      if (!it) continue;
      const { o, i, j } = parseEdge(k);
      const span = e.span || 1;
      const [x, z] = edgeCenter(o, i, j, span);
      const ry = (o === 'h' ? 0 : Math.PI / 2) + (e.flip ? Math.PI : 0); // R flips which side faces south/east
      const f = it.framed ? e.f || 'stoneWall' : '';
      const key = `e:${e.t}|${f}`;
      const base = this.edgeBase(o, i, j, span);
      const m = mtx(x, base, z, ry);
      const b = push(key, () => it.build(f), m, 'edge', 0.88 + hash2(i * 2 + (o === 'h' ? 0 : 1), j, 33) * 0.18);
      if (it.light) this.addLight(it.light, m);
      if (b.dynamic) {
        const sig = key + (e.flip ? '|flip' : '') + '|' + base;
        seenDyn.add(k);
        let de = this.dynEdges.get(k);
        if (de && de.sig !== sig) { this.root.remove(de.group); this.dynEdges.delete(k); de = null; }
        if (!de) {
          const g = b.dynamic.clone(true);
          g.applyMatrix4(m);
          this.root.add(g);
          de = { sig, group: g, nodes: [], t: 0 };
          g.traverse((n) => {
            n.layers.enable(1);
            if (n.userData.door) de.nodes.push({ n, kind: n.userData.door, open: n.userData.open, rot: n.rotation.y, y: n.position.y });
            if (n.isMesh) { n.castShadow = !n.userData.noShadow; n.receiveShadow = true; }
          });
          de.t = this.openDoors.has(k) ? 1 : 0;
          this.dynEdges.set(k, de);
          this.applyDoor(de);
        }
      }
      // posts at both outer endpoints
      const pt = it.framed ? framePost(f) : it.post;
      const ends = o === 'h' ? [[i, j], [i + span, j]] : [[i, j], [i, j + span]];
      for (const [vi, vj] of ends) {
        const vk = vi + ',' + vj;
        const cur = vertexPosts.get(vk);
        if (!cur || POST_RANK[pt] > POST_RANK[cur]) vertexPosts.set(vk, pt);
      }
      // cutaway caps
      if (cut < WALL_H && it.cap && base < cut && base + it.h > cut + 0.05) {
        const T = it.capT || 0.62;
        if (it.cap === 'full') caps.push(mtx(x, cut, z, ry, CELL * span, 0.08, T));
        else {
          const jamb = it.jamb || 0.8;
          const dx = (span * CELL) / 2 - jamb / 2;
          const ox = o === 'h' ? dx : 0, oz = o === 'h' ? 0 : dx;
          caps.push(mtx(x - ox, cut, z - oz, ry, jamb + 0.02, 0.08, T + 0.18));
          caps.push(mtx(x + ox, cut, z + oz, ry, jamb + 0.02, 0.08, T + 0.18));
        }
      }
    }
    for (const [k, de] of this.dynEdges) if (!seenDyn.has(k)) { this.root.remove(de.group); this.dynEdges.delete(k); this.openDoors.delete(k); }

    for (const [vk, pt] of vertexPosts) {
      const [vi, vj] = vk.split(',').map(Number);
      const P = POSTS[pt];
      const vb = this.vertexBase(vi, vj);
      push('p:' + pt, P.build, mtx(lineX(vi), vb, lineZ(vj), 0), 'edge');
      if (cut < WALL_H && vb < cut && vb + P.h > cut + 0.05 && (pt === 'stone' || pt === 'brick' || pt === 'cave' || pt === 'fortress')) caps.push(mtx(lineX(vi), cut + 0.005, lineZ(vj), 0, P.w + 0.02, 0.09, P.w + 0.02));
    }

    // ---- objects ----
    const surfaces = new Map();
    for (const ob of d.objects) {
      const it = byId[ob.t];
      if (it.surface) {
        const [w, dd] = footprint(ob.t, ob.r);
        for (let a = 0; a < w; a++) for (let b2 = 0; b2 < dd; b2++) surfaces.set(`${ob.i + a},${ob.j + b2}`, it.surface);
      }
    }
    const seenObj = new Set();
    for (const ob of d.objects) {
      const it = byId[ob.t];
      const [w, dd] = footprint(ob.t, ob.r);
      const x = lineX(ob.i) + (w * CELL) / 2;
      const z = lineZ(ob.j) + (dd * CELL) / 2;
      const [, hiLevel] = this.state.footprintLevels(ob.t, ob.i, ob.j, ob.r);
      const fl = this.state.floorAt(ob.i, ob.j);
      let y = hiLevel * LEVEL + (fl && !byId[fl].liquid && !byId[fl].pit ? FLOOR_Y : 0);
      if (it.layer === 'item') y += surfaces.get(`${ob.i},${ob.j}`) || 0;
      // a creature on a flight of stairs stands on the steps, not buried in them at their foot
      if (it.cat === 'creature') y = Math.max(y, this.standY(ob.i, ob.j, w, dd));
      if (it.layer === 'rug') y += 0.005;
      const ry = ob.r * (Math.PI / 2);
      const m = mtx(x, y, z, ry);
      const b = push('o:' + ob.t, it.build, m, it.layer);
      if (it.light) this.addLight(it.light, m, ob.id);
      if (b.dynamic) {
        seenObj.add(ob.id);
        const sig = `${ob.t}|${x}|${y}|${z}|${ob.r}`;
        let dobj = this.dynObjs.get(ob.id);
        if (dobj && dobj.sig !== sig) { this.root.remove(dobj.group); this.dynObjs.delete(ob.id); dobj = null; }
        if (!dobj) {
          const g = b.dynamic.clone(true);
          g.applyMatrix4(m);
          g.userData.layer = it.layer;
          this.root.add(g);
          dobj = { sig, group: g, lids: [], misc: [], t: this.openChests.has(ob.id) ? 1 : 0, layer: it.layer };
          g.traverse((n) => {
            n.layers.enable(1);
            if (n.userData.lid) dobj.lids.push({ n, rot: n.rotation.x, mimic: n.userData.mimic });
            if (n.userData.bubble || n.userData.spout) dobj.misc.push({ n, kind: n.userData.bubble ? 'bubble' : 'spout', y: n.position.y });
            if (n.userData.pickup) dobj.pickup = n;
            if (n.userData.trap) dobj.trap = { n, kind: n.userData.trap, y: n.position.y, t: 1, until: 0 };
            if (n.userData.trapMark) (dobj.marks || (dobj.marks = [])).push(n);
            if (n.userData.arm) dobj.arm = { n, rx: n.rotation.x };
            if (n.userData.hover) dobj.hover = { n, y: n.position.y, ry: n.rotation.y };
            if (n.userData.portal) dobj.portal = n;
            if (n.userData.creature) dobj.creature = { n, y: n.position.y, ry, float: !!n.userData.float, wobble: !!n.userData.wobble, ph: (ob.id * 1.7) % 6.28, yaw: 0, fall: 0, hit: 0, id: ob.id, home: g.position.clone(), path: null };
            if (n.isMesh) { n.castShadow = !n.userData.noShadow; n.receiveShadow = true; }
          });
          this.dynObjs.set(ob.id, dobj);
        }
      }
    }
    for (const [id, dobj] of this.dynObjs) if (!seenObj.has(id)) { this.root.remove(dobj.group); this.dynObjs.delete(id); this.openChests.delete(id); }
    this.creatures = d.objects.filter((ob) => byId[ob.t].cat === 'creature');

    // ---- apply batches ----
    for (const [key, b] of batches) this.set(key, b.parts, b.layer).update(b.mats, b.layer === 'floor' || b.layer === 'edge' ? b.tints : null);
    for (const [key, s] of this.sets) if (!batches.has(key)) s.update([]);

    this.updateCaps(caps);
    this.collectFlames();
    this.applyLayerVisibility();
    this.needsShadow = true;
  }

  addLight(L, m, id = null) {
    const p = new THREE.Vector3(...L.p).applyMatrix4(m);
    this.lights.push({ pos: p, home: p.clone(), color: L.c, intensity: L.i, full: L.i, distance: L.d, flicker: L.f, phase: (p.x * 13.1 + p.z * 7.7) % 6.28, id });
  }
  // put out (or relight) the light that belongs to one piece
  setLight(id, on) {
    for (const L of this.lights) if (L.id === id) L.intensity = on ? L.full : 0;
    this.lightsMoved = true;
  }

  collectFlames() {
    this.flames = [];
    const visit = (g) => g.traverse((n) => { if (n.userData.flame) this.flames.push({ n, ph: (n.position.x * 3.1 + n.position.z * 1.7) % 6.28 }); });
    for (const de of this.dynEdges.values()) visit(de.group);
    for (const dobj of this.dynObjs.values()) visit(dobj.group);
    this.batchFlames();
  }

  // Every torch, candle and brazier flame is the same couple of meshes. Draw each kind as one
  // instanced batch (a few draw calls instead of two per flame) that follows the flame nodes,
  // which still flicker, turn and hide exactly as before.
  batchFlames() {
    for (const b of this.flameBatches || []) { this.root.remove(b.mesh); b.mesh.dispose(); }
    this.flameBatches = [];
    const groups = new Map();
    for (const f of this.flames) {
      f.n.traverse((m) => {
        if (!m.isMesh || (!m.visible && !m.userData.flameBatched) || Array.isArray(m.material)) return;
        const key = m.geometry.uuid + '|' + m.material.uuid;
        if (!groups.has(key)) groups.set(key, { geometry: m.geometry, material: m.material, items: [] });
        groups.get(key).items.push({ m, f });
        m.userData.flameBatched = true;
        m.visible = false;
      });
    }
    for (const g of groups.values()) {
      const mesh = new THREE.InstancedMesh(g.geometry, g.material, g.items.length);
      mesh.frustumCulled = false; // a handful of small flames; cheaper than updating bounds as they flicker
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      this.root.add(mesh);
      this.flameBatches.push({ mesh, items: g.items });
    }
    this.syncFlames();
  }

  // copy each flame's current place into its batch; hidden flames (cutaway, ceiling) get no size
  syncFlames() {
    if (!this.flameBatches?.length) return;
    for (const f of this.flames) {
      let shown = true;
      for (let o = f.n; o && o !== this.root; o = o.parent) if (!o.visible) { shown = false; break; }
      f.shown = shown;
      if (shown) f.n.updateWorldMatrix(true, true);
    }
    for (const { mesh, items } of this.flameBatches) {
      items.forEach(({ m, f }, k) => mesh.setMatrixAt(k, f.shown ? m.matrixWorld : ZERO));
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  updateCaps(caps) {
    if (!this.capMesh || caps.length > this.capCap) {
      if (this.capMesh) { this.root.remove(this.capMesh); this.capMesh.dispose(); }
      this.capCap = Math.max(64, 1 << Math.ceil(Math.log2(caps.length + 1)));
      const geo = new THREE.BoxGeometry(1, 1, 1);
      geo.translate(0, 0.5, 0);
      this.capMesh = new THREE.InstancedMesh(geo, this.capMat, this.capCap);
      this.capMesh.receiveShadow = true;
      this.root.add(this.capMesh);
    }
    caps.forEach((m, k) => this.capMesh.setMatrixAt(k, m));
    this.capMesh.count = caps.length;
    this.capMesh.instanceMatrix.needsUpdate = true;
    this.capMesh.visible = caps.length > 0;
    if (caps.length) this.capMesh.computeBoundingSphere();
  }

  setWalkMode(on) {
    this.walkMode = on;
    this.applyLayerVisibility();
  }

  setCut(h) {
    this.cutHeight = h;
    cutPlane.constant = h >= WALL_H ? 1e6 : h;
    this.sync();
  }

  // used by the battle map export to look straight down past chandeliers
  setCeilingHidden(on) { this.ceilingHidden = on; this.applyLayerVisibility(); }

  applyLayerVisibility() {
    // the game is played in the editor's own view, so the walls are cut the same way there
    const hideHigh = this.cutHeight < WALL_H;
    const hideCeil = hideHigh || this.ceilingHidden;
    for (const [key, s] of this.sets) {
      const L = this.setLayer.get(key);
      s.setVisible(!((hideHigh && L === 'wall') || (hideCeil && L === 'ceiling')));
    }
    for (const dobj of this.dynObjs.values()) dobj.group.visible = !((hideHigh && dobj.layer === 'wall') || (hideCeil && dobj.layer === 'ceiling'));
    this.refreshTraps();
    this.syncFlames();
    this.needsShadow = true;
  }

  // ---------- traps ----------
  // In the editor every trap shows fully. In walk mode a hidden trap's marker shows only once it
  // is spotted, a rune is gone once it has fired, and spikes wait below the floor.
  refreshTraps() {
    for (const [id, dobj] of this.dynObjs) {
      if (dobj.marks) for (const n of dobj.marks) n.visible = !this.walkMode || this.spotted.has(id) || this.sprung.has(id);
      if (dobj.trap?.kind === 'rune') dobj.trap.n.visible = !(this.walkMode && this.sprung.has(id));
    }
  }
  spotTrap(id) { this.spotted.add(id); this.refreshTraps(); }
  // the trap goes off (or is made safe when `quiet`): spikes shoot up for a moment, a rune burns out
  springTrap(id, quiet = false) {
    const dobj = this.dynObjs.get(id);
    this.sprung.add(id);
    if (dobj?.trap?.kind === 'spikes' && !quiet) dobj.trap.until = this.time + 1.6;
    if (dobj?.trap?.kind === 'rune') this.setLight(id, false);
    this.refreshTraps();
    this.needsShadow = true;
  }

  // ---------- interaction ----------
  isDoorOpen(k) { return this.openDoors.has(k); }
  toggleDoor(k) {
    const de = this.dynEdges.get(k);
    if (!de) return false;
    if (this.openDoors.has(k)) this.openDoors.delete(k); else this.openDoors.add(k);
    return true;
  }
  openChest(id) {
    if (this.openChests.has(id)) return false;
    this.openChests.add(id);
    return true;
  }
  resetRuntime() {
    this.openDoors.clear();
    this.openChests.clear();
    this.defeated.clear();
    this.consumed.clear();
    for (const d of this.dynObjs.values()) if (d.pickup) d.pickup.visible = true;
    this.creatureHp.clear();
    this.runtimePos.clear();
    this.sprung.clear();
    this.spotted.clear();
    this.unlocked.clear();
    for (const d of this.dynObjs.values()) {
      if (d.creature) { d.creature.fall = 0; d.creature.prone = false; d.creature.down = 0; d.creature.hit = 0; d.creature.attack = 0; d.creature.path = null; d.group.position.copy(d.creature.home); }
      if (d.trap) d.trap.until = 0;
    }
    for (const L of this.lights) { L.pos.copy(L.home); L.intensity = L.full; }
    this.lightsMoved = true;
    this.clearMarks();
    this.refreshTraps();
    this.needsShadow = true;
  }

  // The squares the hero can still walk to this turn, as faint tiles on the floor ([] hides them).
  showReach(cells) { this.showMarks('reach', cells); }

  // Square outlines on the floor, one set per kind: 'reach' (where the hero can still walk),
  // 'area' (what a fireball would catch), 'hover' (the square under the pointer), 'path'.
  showMarks(kind, cells) {
    if (!this.marks) this.marks = {};
    let mesh = this.marks[kind];
    if (!mesh) {
      if (!cells.length) return;
      // a square outline with four corner ticks: clear on any floor, and it hides nothing
      const inset = kind === 'path' ? 1.55 : kind === 'hover' ? 0.12 : 0.2;
      const a = CELL / 2 - inset, b = a - (kind === 'hover' ? 0.22 : 0.14), pos = [];
      const quad = (x0, z0, x1, z1) => pos.push(x0, 0, z0, x0, 0, z1, x1, 0, z1, x0, 0, z0, x1, 0, z1, x1, 0, z0);
      if (kind === 'path') quad(-a, -a, a, a); // a small dot in the middle of each square
      else { quad(-a, -a, a, -b); quad(-a, b, a, a); quad(-a, -b, -b, b); quad(b, -b, a, b); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const colour = { reach: 0x8fe0d0, area: 0xff6a3a, hover: 0xfff2d0, path: 0xfff2d0 }[kind];
      mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: kind === 'reach' ? 0.6 : 0.85, depthWrite: false }), 640);
      mesh.frustumCulled = false;
      mesh.renderOrder = kind === 'reach' ? 4 : 5;
      this.root.add(mesh);
      this.marks[kind] = mesh;
    }
    const n = Math.min(cells.length, 640);
    for (let k = 0; k < n; k++) {
      const [i, j] = cells[k];
      mesh.setMatrixAt(k, _m.makeTranslation(cellX(i), this.walkY(i, j) + (kind === 'reach' ? 0.06 : 0.08), cellZ(j)));
    }
    mesh.count = n;
    mesh.visible = n > 0;
    mesh.instanceMatrix.needsUpdate = true;
  }
  clearMarks() { if (this.marks) for (const m of Object.values(this.marks)) m.visible = false; }
  // the height a creature of w × d squares stands at: the highest stair surface or floor under it
  standY(i, j, w = 1, d = 1) {
    let y = -Infinity;
    for (let a = 0; a < w; a++) for (let b = 0; b < d; b++) {
      const stair = this.stairHeight(cellX(i + a), cellZ(j + b));
      y = Math.max(y, this.floorTop(i + a, j + b), stair !== null ? stair : -Infinity);
    }
    return y;
  }
  // the height to stand at in the middle of a square: a stair's surface, or the floor
  walkY(i, j) {
    const stair = this.stairHeight(cellX(i), cellZ(j));
    if (stair !== null) return Math.max(stair, this.floorTop(i, j));
    const f = this.state.floorAt(i, j);
    if (f === 'water') return this.state.topAt(i, j) - 0.9;
    return this.floorTop(i, j);
  }

  // ---------- the hero's figure (the game) ----------
  // classId null takes the figure away
  setHero(classId) {
    if (this.hero) { this.root.remove(this.hero.group); this.hero = null; }
    if (!classId || !HEROES[classId]) return;
    const { dynamic } = splitPrototype(HEROES[classId]());
    const g = new THREE.Group();
    g.add(dynamic);
    const h = { group: g, n: null, arm: null, y: 0, yaw: 0, want: 0, hit: 0, attack: 0, fall: 0, walking: false, down: false };
    g.traverse((n) => {
      if (n.userData.creature) { h.n = n; h.y = n.position.y; }
      if (n.userData.arm) h.arm = { n, rx: n.rotation.x };
      if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; }
    });
    // a ring in the hero's colour on the floor, so the figure is easy to find from far away
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.75, 2.15, 40), new THREE.MeshBasicMaterial({ color: HERO_COLOUR[classId], transparent: true, opacity: 0.85, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.09;
    ring.renderOrder = 6;
    g.add(ring);
    this.root.add(g);
    this.hero = h;
  }
  heroPos() { return this.hero ? this.hero.group.position : null; }
  placeHero(x, y, z) { if (this.hero) { this.hero.group.position.set(x, y, z); this.needsShadow = true; } }
  faceHero(x, z) { const h = this.hero; if (h) { const p = h.group.position; if (Math.hypot(x - p.x, z - p.z) > 0.1) h.want = Math.atan2(x - p.x, z - p.z); } }
  heroWalking(on) { if (this.hero) this.hero.walking = on; }
  heroAttack() { if (this.hero) this.hero.attack = 0.5; }
  heroHit() { if (this.hero) this.hero.hit = 0.35; }
  heroDown(on = true) { if (this.hero) { this.hero.down = on; if (!on) this.hero.fall = 0; } }
  updateHero(dt, time) {
    const h = this.hero;
    if (!h || !h.n) return;
    const n = h.n;
    const diff = ((h.want - h.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    h.yaw += diff * Math.min(1, dt * 10);
    if (h.down) {
      h.fall = Math.min(1, h.fall + dt * 2.5);
      const e = 1 - Math.pow(1 - h.fall, 3);
      n.rotation.set(-1.45 * e, h.yaw, 0);
      n.position.set(0, h.y + 0.25 * e, 0);
      this.needsShadow = true;
      return;
    }
    let lunge = 0, swing = 0;
    if (h.attack > 0) {
      h.attack -= dt;
      const f = 1 - Math.max(0, h.attack) / 0.5;
      lunge = Math.sin(f * Math.PI);
      swing = Math.sin(f * Math.PI * 2);
    }
    let shake = 0;
    if (h.hit > 0) { h.hit -= dt; shake = Math.sin(h.hit * 70) * 0.18 * (h.hit / 0.35); }
    const breathe = Math.sin(time * 2.2);
    n.rotation.set(0, h.yaw, h.walking ? Math.sin(time * 11) * 0.06 : 0);
    n.position.set(shake + Math.sin(h.yaw) * lunge * 0.9, h.y + breathe * 0.03 + (h.walking ? Math.abs(Math.sin(time * 11)) * 0.16 : 0), Math.cos(h.yaw) * lunge * 0.9);
    if (h.arm) h.arm.n.rotation.x = h.arm.rx - swing * 0.85;
    if (h.walking || h.attack > 0 || h.hit > 0) this.needsShadow = true;
  }
  // the figures and doors under a ray from the camera: [{ kind: 'creature' | 'door', id, key }]
  pickFigures(raycaster) {
    const list = [];
    for (const ob of this.creatures) {
      if (this.defeated.has(ob.id)) continue;
      const d = this.dynObjs.get(ob.id);
      if (d) list.push([d.group, { kind: 'creature', id: ob.id }]);
    }
    for (const [k, de] of this.dynEdges) if (de.group.visible !== false) list.push([de.group, { kind: 'door', key: k }]);
    let best = null, bd = Infinity;
    for (const [g, info] of list) {
      const hit = raycaster.intersectObject(g, true)[0];
      if (hit && hit.distance < bd) { bd = hit.distance; best = { ...info, point: hit.point, distance: hit.distance }; }
    }
    return best;
  }

  // A paused walk: everything resetRuntime() wipes, as plain data, and how to put it back.
  saveRuntime() {
    const s = {};
    for (const k of RUNTIME_SETS) s[k] = [...this[k]];
    s.creatureHp = [...this.creatureHp];
    s.runtimePos = [...this.runtimePos];
    return s;
  }
  restoreRuntime(s) {
    this.resetRuntime();
    for (const k of RUNTIME_SETS) for (const v of s[k]) this[k].add(v);
    for (const [id, hp] of s.creatureHp) this.creatureHp.set(id, hp);
    for (const [id, cell] of s.runtimePos) this.runtimePos.set(id, cell);
    // show it at once: doors and lids open, the fallen lying down, creatures where they walked to
    for (const [k, de] of this.dynEdges) { de.t = this.openDoors.has(k) ? 1 : 0; this.applyDoor(de); }
    for (const [id, d] of this.dynObjs) {
      if (this.openChests.has(id)) d.t = 1;
      if (d.pickup && this.consumed.has(id)) d.pickup.visible = false;
      const dark = this.consumed.has(id) || (d.trap?.kind === 'rune' && this.sprung.has(id));
      const c = d.creature, cell = this.runtimePos.get(id);
      if (c && this.defeated.has(id)) c.fall = 1;
      if (c && cell) {
        const ob = this.creatures.find((o) => o.id === id);
        const [w, dd] = footprint(ob.t, ob.r);
        d.group.position.set(lineX(cell.i) + (w * CELL) / 2, this.standY(cell.i, cell.j, w, dd), lineZ(cell.j) + (dd * CELL) / 2);
      }
      for (const L of this.lights) if (L.id === id) { if (dark) L.intensity = 0; if (c) L.pos.copy(L.home).add(d.group.position).sub(c.home); }
    }
    this.lightsMoved = true;
    this.refreshTraps();
    this.needsShadow = true;
  }

  consume(id) {
    this.consumed.add(id);
    const d = this.dynObjs.get(id);
    if (d?.pickup) d.pickup.visible = false;
    this.setLight(id, false);
    this.needsShadow = true;
  }

  creatureAt(id) { return this.dynObjs.get(id)?.creature || null; }
  // where a creature stands now: its square on the map, or the one it has walked to
  creatureCell(ob) { return this.runtimePos.get(ob.id) || ob; }
  creatureXZ(id) { return this.dynObjs.get(id)?.group.position || null; }
  // the living creature standing on a square, if any
  creatureInCell(i, j, exceptId = null) {
    for (const ob of this.creatures) {
      if (ob.id === exceptId || this.defeated.has(ob.id)) continue;
      const p = this.creatureCell(ob);
      const [w, d] = footprint(ob.t, ob.r);
      if (i >= p.i && i < p.i + w && j >= p.j && j < p.j + d) return ob;
    }
    return null;
  }
  // walk a creature to another square through a list of [x, y, z] points (walk mode only)
  moveCreature(id, cell, points) {
    this.runtimePos.set(id, cell);
    const c = this.creatureAt(id);
    if (c) c.path = points.map((p) => new THREE.Vector3(...p));
  }
  // knock a creature down, or stand it up again (the game's Shove)
  creatureProne(id, on) {
    const c = this.creatureAt(id);
    if (c) c.prone = on;
  }
  // play a creature's attack: a lunge and a swing of its weapon arm
  creatureAttack(id) {
    const c = this.creatureAt(id);
    if (c) c.attack = 0.5;
  }
  // damage in hit points; `max` is the creature's full health. Returns { hp, defeated }
  damageCreature(id, amount, max) {
    if (this.defeated.has(id)) return { hp: 0, defeated: true };
    const hp = Math.max(0, (this.creatureHp.has(id) ? this.creatureHp.get(id) : max) - amount);
    this.creatureHp.set(id, hp);
    const c = this.creatureAt(id);
    if (c) c.hit = 0.35;
    if (hp <= 0) this.defeated.add(id);
    return { hp, defeated: hp <= 0 };
  }

  edgeBlocks(o, i, j) {
    const a = this.state.anchorOf(o, i, j);
    if (!a) return false;
    const it = byId[a.e.t];
    if (!it || !it.blocks) return false;
    if (it.door && this.openDoors.has(a.key)) return false;
    return true;
  }
  // Does a wall or a closed door stand between two points on the map? With `sight`, pieces you
  // can see through (bars, low walls, windows) do not count; with `shutDoors` a closed gate or
  // portcullis still does, bars or not.
  segmentBlocked(ax, az, bx, bz, sight = false, shutDoors = false) {
    let [i, j] = worldToCell(ax, az);
    const [ti, tj] = worldToCell(bx, bz);
    const dx = bx - ax, dz = bz - az;
    const si = Math.sign(dx), sj = Math.sign(dz);
    let tx = si ? (lineX(i + (si > 0 ? 1 : 0)) - ax) / dx : Infinity;
    let tz = sj ? (lineZ(j + (sj > 0 ? 1 : 0)) - az) / dz : Infinity;
    const stepX = si ? CELL / Math.abs(dx) : Infinity, stepZ = sj ? CELL / Math.abs(dz) : Infinity;
    const stops = (o, a, b) => {
      if (!this.edgeBlocks(o, a, b)) return false;
      const it = byId[this.state.anchorOf(o, a, b).e.t];
      return !(sight && it.seeThrough && !(shutDoors && it.door));
    };
    for (let n = 0; n < 240 && (i !== ti || j !== tj); n++) {
      if (tx < tz) {
        if (stops('v', si > 0 ? i + 1 : i, j)) return true;
        i += si; tx += stepX;
      } else {
        if (stops('h', i, sj > 0 ? j + 1 : j)) return true;
        j += sj; tz += stepZ;
      }
    }
    return false;
  }
  // Height of a stair or ramp surface at a world point, or null when no stair covers it.
  // Straight stairs climb toward their back (local -z); spiral stairs climb around their centre.
  stairHeight(x, z) {
    const [i, j] = [Math.floor(x / CELL + GRID_W / 2), Math.floor(z / CELL + GRID_D / 2)];
    for (const ob of this.state.objectsAt(i, j)) {
      const st = byId[ob.t].stair;
      if (!st) continue;
      const [w, d] = footprint(ob.t, ob.r);
      const cx = lineX(ob.i) + (w * CELL) / 2, cz = lineZ(ob.j) + (d * CELL) / 2;
      const ry = ob.r * (Math.PI / 2);
      const dx = x - cx, dz = z - cz;
      const lx = dx * Math.cos(ry) - dz * Math.sin(ry);
      const lz = dx * Math.sin(ry) + dz * Math.cos(ry);
      const [lo] = this.state.footprintLevels(ob.t, ob.i, ob.j, ob.r);
      const base = lo * LEVEL + FLOOR_Y;
      let t;
      if (st.spiral) {
        let a = Math.atan2(lx, lz);
        if (a < 0) a += Math.PI * 2;
        t = Math.min(1, a / st.sweep);
      } else {
        const L = (byId[ob.t].size || [1, 1])[1] * CELL;
        t = Math.max(0, Math.min(1, (L / 2 - lz) / L));
      }
      return base + st.rise * t;
    }
    return null;
  }

  cellBlocks(i, j) {
    if (i < 0 || j < 0 || i >= GRID_W || j >= GRID_D) return false;
    // creatures block the square they stand on now, which in walk mode may not be their map square;
    // a defeated one blocks nothing
    for (const ob of this.state.objectsAt(i, j)) if (byId[ob.t].block && byId[ob.t].cat !== 'creature') return true;
    return this.creatureInCell(i, j) !== null;
  }

  applyDoor(de) {
    const t = de.t;
    const e = t * t * (3 - 2 * t);
    for (const nd of de.nodes) {
      if (nd.kind === 'swing') nd.n.rotation.y = nd.rot + nd.open * e;
      else nd.n.position.y = nd.y + nd.open * e;
    }
  }

  update(dt, time) {
    this.time = time;
    let moving = false;
    for (const [k, de] of this.dynEdges) {
      const target = this.openDoors.has(k) ? 1 : 0;
      if (de.t !== target) {
        de.t += Math.sign(target - de.t) * Math.min(Math.abs(target - de.t), dt * 1.4);
        this.applyDoor(de);
        moving = true;
      }
    }
    for (const [id, dobj] of this.dynObjs) {
      const target = this.openChests.has(id) ? 1 : 0;
      if (dobj.t !== target) {
        dobj.t += Math.sign(target - dobj.t) * Math.min(Math.abs(target - dobj.t), dt * 2.2);
        moving = true;
      }
      for (const L of dobj.lids) {
        let a = -1.9 * (1 - Math.pow(1 - dobj.t, 3));
        if (L.mimic && dobj.t > 0.99) a += Math.sin(time * 14) * 0.25 - 0.2;
        L.n.rotation.x = L.rot + a;
      }
      const tr = dobj.trap;
      if (tr && tr.kind === 'spikes') {
        const want = !this.walkMode || time < tr.until ? 1 : 0;
        if (tr.t !== want) {
          tr.t += Math.sign(want - tr.t) * Math.min(Math.abs(want - tr.t), dt * (want ? 14 : 2.5));
          tr.n.position.y = tr.y - 0.52 * (1 - tr.t);
          moving = true;
        }
      }
      const c = dobj.creature;
      if (c && c.path) {
        // walking to another square (walk mode): a steady pace along the points it was given
        const gp = dobj.group.position, to = c.path[0], step = dt * 16;
        if (gp.distanceTo(to) <= step) { gp.copy(to); c.path.shift(); if (!c.path.length) { c.path = null; this.lightsMoved = true; } } else gp.addScaledVector(_v.subVectors(to, gp).normalize(), step);
        for (const L of this.lights) if (L.id === id) L.pos.copy(L.home).add(gp).sub(c.home);
        moving = true;
      }
      if (c) {
        // idle motion doesn't refresh shadow maps (too costly every frame); falls and hits do
        const n = c.n;
        if (this.defeated.has(c.id)) {
          if (c.fall < 1) moving = true;
          c.fall = Math.min(1, c.fall + dt * 2.5);
          const e = 1 - Math.pow(1 - c.fall, 3);
          n.rotation.x = -1.45 * e;
          n.position.y = c.y + (c.float ? 0.3 : 0.25) * e;
        } else {
          const breathe = Math.sin(time * 2.2 + c.ph);
          // floaters drift, the rest breathe, and anything walking bobs with its stride
          n.position.y = c.y + (c.float ? 1.0 + breathe * 0.35 : breathe * 0.03 + (c.path ? Math.abs(Math.sin(time * 11)) * 0.16 : 0));
          if (c.wobble) n.scale.set(1 + breathe * 0.04, 1 - breathe * 0.05, 1 + breathe * 0.04);
          let want = 0;
          if (this.lookAt) {
            const gp = dobj.group.position;
            const dx = this.lookAt.x - gp.x, dz = this.lookAt.z - gp.z;
            if (dx * dx + dz * dz < 40 * 40) want = Math.atan2(dx, dz) - c.ry;
          }
          let diff = ((want - c.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
          c.yaw += diff * Math.min(1, dt * 3);
          n.rotation.y = c.yaw;
          n.rotation.x = 0;
          n.rotation.z = c.path ? Math.sin(time * 11) * 0.07 : 0; // a rolling gait while it walks
          // knocked prone: it lies on its back until its next turn
          const down = c.prone ? 1 : 0;
          if ((c.down || 0) !== down) { c.down = (c.down || 0) + Math.sign(down - (c.down || 0)) * Math.min(Math.abs(down - (c.down || 0)), dt * 4); moving = true; }
          if (c.down > 0) { n.rotation.x = -1.35 * c.down; n.position.y = c.y + 0.25 * c.down; }
        }
        // an attack: a short lunge at the walker, the weapon arm drawn back and then brought down
        let lunge = 0, swing = 0;
        if (c.attack > 0) {
          c.attack -= dt;
          const f = 1 - Math.max(0, c.attack) / 0.5;
          lunge = Math.sin(f * Math.PI);
          swing = Math.sin(f * Math.PI * 2);
          moving = true;
        }
        let shake = 0;
        if (c.hit > 0) { c.hit -= dt; shake = Math.sin(c.hit * 70) * 0.18 * (c.hit / 0.35); }
        n.position.x = shake + Math.sin(c.yaw) * lunge * 0.9;
        n.position.z = Math.cos(c.yaw) * lunge * 0.9;
        if (dobj.arm) dobj.arm.n.rotation.x = dobj.arm.rx - swing * 0.85;
      }
      if (dobj.hover) {
        // a key turns slowly at knee height while the map is walked, and lies still in the editor
        const hv = dobj.hover;
        hv.n.rotation.y = this.walkMode ? time * 1.6 : hv.ry;
        hv.n.position.y = hv.y + (this.walkMode ? 0.95 + Math.sin(time * 2.4) * 0.1 : 0);
      }
      if (dobj.portal) dobj.portal.rotation.y = time * 0.5;
      if (tr && tr.kind === 'rune') tr.n.scale.setScalar(1 + Math.sin(time * 4 + id) * 0.05);
      for (const m of dobj.misc) {
        if (m.kind === 'bubble') {
          m.n.children.forEach((c, k) => {
            const ph = (time * 0.8 + k * 0.25) % 1;
            c.position.y = ph * 0.25;
            c.scale.setScalar(0.4 + ph);
          });
        } else {
          m.n.scale.y = 1 + Math.sin(time * 6) * 0.05;
        }
      }
    }
    for (const f of this.flames) {
      const s = 1 + Math.sin(time * 11 + f.ph) * 0.12 + Math.sin(time * 23 + f.ph * 2) * 0.07;
      f.n.scale.set(1 - (s - 1) * 0.5, s, 1 - (s - 1) * 0.5);
      f.n.rotation.y = time * 2 + f.ph;
    }
    this.updateHero(dt, time);
    this.syncFlames();
    if (moving) this.needsShadow = true;
  }
}
