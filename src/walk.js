import * as THREE from 'three';
import { CELL, GRID_W, GRID_D, KEEP_I0, KEEP_J0, KEEP_W, KEEP_D, cellX, cellZ, lineX, lineZ, worldToCell, inGrid } from './config.js';
import { byId } from './catalog.js';
import { parseEdge, footprint } from './state.js';

// The game's controls. The hero is a figure on the map, seen through the editor's own camera:
// click (or tap) a square to walk there, a creature to use the chosen attack on it, a door, chest,
// key or fountain to walk up to it and use it. The camera still pans, turns and zooms as in the
// editor. The rules (turns, dice, traps, keys) live in game.js; this file finds paths, walks the
// figure square by square and asks the game before every step.

const SPEED = 15; // ft/s, how fast the figure walks across the board
const CLICK = 6; // px a pointer may move and still count as a click, not a drag of the view

export class Walker {
  constructor({ camera, dom, state, world, env, game, editor, onPrompt, onToast, onExit, onSound, onTorch }) {
    Object.assign(this, { camera, dom, state, world, env, game, editor, onPrompt, onToast, onExit, onSound: onSound || (() => {}), onTorch: onTorch || (() => {}) });
    this.active = false;
    this.pos = new THREE.Vector3();
    this.y = 0; // height of the hero's feet
    this.ci = 0; this.cj = 0;
    this.path = []; // squares still to walk
    this.seg = null; // the step being walked: { from: [x, y, z], to: [x, y, z], t, len, cell }
    this.wait = 0; // a pause in the walk (a creature striking as the hero pulls away)
    this.then = null; // what to do on arrival
    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    this.hoverAt = null; // last pointer position over the view
    this.hoverT = 0;
    this.handLight = new THREE.PointLight(0xffb070, 0, 36, 2);
    // the hero carries a torch, lit unless the player puts it out (F); the choice is remembered
    this.torch = true;
    try { this.torch = localStorage.getItem('dungeon-forge:torch') !== 'off'; } catch { /* lit */ }

    const down = new Map(); // pointerId -> { x, y, moved, t }
    dom.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      down.set(e.pointerId, { x: e.clientX, y: e.clientY, moved: 0, t: performance.now(), button: e.button, many: down.size > 0 });
      for (const d of down.values()) if (down.size > 1) d.many = true; // two fingers: a pinch, never a tap
    });
    dom.addEventListener('pointermove', (e) => {
      if (!this.active) return;
      const d = down.get(e.pointerId);
      if (d) d.moved = Math.max(d.moved, Math.hypot(e.clientX - d.x, e.clientY - d.y));
      if (e.pointerType === 'mouse') { this.hoverAt = { x: e.clientX, y: e.clientY }; this.hoverT = 0; }
    });
    const up = (e) => {
      const d = down.get(e.pointerId);
      down.delete(e.pointerId);
      if (!this.active || !d || e.type !== 'pointerup') return;
      if (d.button !== 0 || d.many || d.moved > CLICK || performance.now() - d.t > 600) return;
      this.click(e.clientX, e.clientY);
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    dom.addEventListener('pointerleave', () => { this.hoverAt = null; this.hoverT = 0; });
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (e.target.closest && e.target.closest('input, select, textarea')) return;
      if (/^Digit[1-9]$/.test(e.code) || /^Numpad[1-9]$/.test(e.code)) {
        const n = Number(e.code.slice(-1)) - 1;
        const a = this.game.cls?.attacks[n];
        if (a) { e.preventDefault(); this.choose(a.id); }
        return;
      }
      switch (e.code) {
        case 'Enter': case 'NumpadEnter': case 'Space': e.preventDefault(); this.endTurn(); break;
        case 'KeyP': this.game.togglePeaceful(); break;
        case 'KeyF': this.toggleTorch(); break;
        case 'Escape': this.exit(); break;
        default:
      }
    });
  }

  // ---------- what every kind of input ends up calling ----------
  choose(id) { if (this.active && !this.busy()) { this.game.choose(id); this.hoverT = 0; } }
  endTurn() { if (this.active && !this.busy()) this.game.endTurn(); }
  toggleTorch() {
    if (!this.active) return;
    this.torch = !this.torch;
    try { localStorage.setItem('dungeon-forge:torch', this.torch ? 'on' : 'off'); } catch { /* this time only */ }
    this.onToast(this.torch ? 'Torch lit.' : 'Torch out.');
    this.onTorch(this.torch);
    this.onSound('door', this.torch);
  }
  busy() { return !!this.seg || this.path.length > 0 || this.wait > 0; }
  // stop the walk at the next square (a fight began, a trap was seen, the turn ended)
  halt() { this.path = []; this.then = null; }

  spawnPoint() {
    const d = this.state.data;
    // on the map's Start piece, facing the way it points
    const start = d.objects.find((o) => byId[o.t].start);
    if (start) return { i: start.i, j: start.j, yaw: start.r * (Math.PI / 2) + Math.PI };
    // in front of the keep's entrance if present
    if (this.state.hasKeep()) return { i: KEEP_I0 + Math.floor(KEEP_W / 2) - 1, j: KEEP_J0 + KEEP_D + 1, yaw: Math.PI };
    // otherwise an open floor near the centre, but not within a few strides of a creature,
    // so a walk does not open in the middle of a fight
    let best = null, bd = Infinity;
    for (const k in d.floors) {
      const [i, j] = k.split(',').map(Number);
      if (this.cellSolid(i, j)) continue;
      let clear = 12;
      for (const ob of this.world.creatures) clear = Math.min(clear, Math.max(Math.abs(ob.i - i), Math.abs(ob.j - j)));
      const dd = Math.hypot(cellX(i), cellZ(j) - 20) + (12 - clear) * 60;
      if (dd < bd) { bd = dd; best = [i, j]; }
    }
    if (best) return { i: best[0], j: best[1], yaw: Math.PI };
    return { i: GRID_W / 2, j: GRID_D - 1, yaw: Math.PI };
  }
  cellSolid(i, j) {
    if (!inGrid(i, j)) return true;
    const f = this.state.floorAt(i, j);
    if (!f && this.voidEdges) return true;
    if (f && (byId[f].pit || f === 'lava')) return true;
    return this.world.cellBlocks(i, j);
  }
  // the nearest square to (i, j) the hero can stand on
  freeNear(i, j) {
    for (let r = 0; r < 12; r++) {
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        if (!this.cellSolid(i + di, j + dj) && !this.world.creatureInCell(i + di, j + dj)) return [i + di, j + dj];
      }
    }
    return [i, j];
  }

  // what entering and resuming share
  wake(classId) {
    this.voidEdges = this.env.styleId === 'void' && Object.keys(this.state.data.floors).length > 0;
    this.active = true;
    this.path = []; this.seg = null; this.wait = 0; this.then = null;
    this.hoverAt = null;
    this.world.setHero(classId || 'fighter');
    this.world.heroDown(false);
    this.handLight.intensity = 0;
    this.onTorch(this.torch);
  }
  // stand the figure in the middle of a square
  standAt(i, j) {
    this.ci = i; this.cj = j;
    this.pos.set(cellX(i), 0, cellZ(j));
    this.y = this.world.walkY(i, j);
    this.world.placeHero(this.pos.x, this.y, this.pos.z);
  }

  // classId: one of the hero classes, or null to just look around
  enter(classId = null) {
    this.world.resetRuntime();
    this.wake(classId);
    const sp = this.spawnPoint();
    const [i, j] = this.freeNear(sp.i, sp.j);
    this.standAt(i, j);
    this.world.hero.want = this.world.hero.yaw = sp.yaw;
    this.game.start(classId, this);
  }

  // carry on a walk that exit() handed back
  resume(run) {
    this.wake(run.classId);
    this.world.restoreRuntime(run.world);
    this.standAt(run.i, run.j);
    this.world.hero.want = this.world.hero.yaw = run.yaw;
    this.game.resumed();
  }

  // Leave the game. A run that is still going is handed to onExit, so it can be resumed;
  // the map shows as built again meanwhile.
  exit() {
    if (!this.active) return;
    this.active = false;
    const g = this.game;
    const run = g.active && !g.over && !g.dying ? { world: this.world.saveRuntime(), i: this.ci, j: this.cj, yaw: this.world.hero?.yaw || 0, classId: g.classId } : null;
    if (!run) g.stop();
    this.world.lookAt = null;
    this.handLight.intensity = 0;
    this.path = []; this.seg = null;
    this.onPrompt(null);
    this.world.clearMarks();
    this.world.setHero(null);
    this.world.resetRuntime();
    this.onExit(run);
  }

  // ---------- what is under the pointer ----------
  ray(x, y) {
    const r = this.dom.getBoundingClientRect();
    this.mouse.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(this.mouse, this.camera);
    return this.raycaster;
  }

  // The thing at a point of the screen: { kind, ...}. Kinds: creature (mon), door (key),
  // chest, potion, key, exit, heal, trap (ref: the piece), floor (cell), or null.
  targetAt(x, y) {
    const g = this.game;
    const hit = this.world.pickFigures(this.ray(x, y));
    const p = this.editor.pickPoint({ clientX: x, clientY: y });
    // a creature or a door the ray meets before the ground
    if (hit && (!p || hit.distance <= this.camera.position.distanceTo(p) + 0.5)) {
      if (hit.kind === 'creature') { const m = g.mons.get(hit.id); if (m && !m.dead) return { kind: 'creature', mon: m }; }
      if (hit.kind === 'door') return { kind: 'door', key: hit.key };
    }
    if (!p) return null;
    const [i, j] = worldToCell(p.x, p.z);
    if (!inGrid(i, j)) return null;
    // a creature standing on the square
    const ob = this.world.creatureInCell(i, j);
    if (ob) { const m = g.mons.get(ob.id); if (m && !m.dead) return { kind: 'creature', mon: m }; }
    // a door: the edge of this square nearest the point, when the point is close to it
    const fx = (p.x - lineX(i)) / CELL, fz = (p.z - lineZ(j)) / CELL;
    const near = [['h', i, j, fz], ['h', i, j + 1, 1 - fz], ['v', i, j, fx], ['v', i + 1, j, 1 - fx]].sort((a, b) => a[3] - b[3])[0];
    if (near[3] < 0.16) {
      const a = this.state.anchorOf(near[0], near[1], near[2]);
      if (a && byId[a.e.t]?.door) return { kind: 'door', key: a.key };
    }
    for (const ob2 of this.state.objectsAt(i, j)) {
      const it = byId[ob2.t];
      if (it.cat === 'creature') continue;
      if (ob2.t === 'fountain' || ob2.t === 'well') return { kind: 'heal', ref: ob2 };
      if (ob2.t === 'potions' && !this.world.consumed.has(ob2.id)) return { kind: 'potion', ref: ob2 };
      if (it.key && !this.world.consumed.has(ob2.id)) return { kind: 'key', ref: ob2 };
      if (it.exit) return { kind: 'exit', ref: ob2 };
      if (it.trap && g.trapLive(ob2) && (!it.trap.hidden || this.world.spotted.has(ob2.id))) return { kind: 'trap', ref: ob2, cell: [i, j] };
      if (it.interact && !this.world.openChests.has(ob2.id)) return { kind: 'chest', ref: ob2 };
    }
    return { kind: 'floor', cell: [i, j] };
  }

  // A plan for a target: where to walk and what to do there. { label, sub, path, cells, act, why }
  plan(t) {
    const g = this.game;
    if (!t || g.over || g.dying) return null;
    const here = [this.ci, this.cj];
    const fight = !!g.combat;
    const mine = !fight || g.turn === 'hero';
    const a = g.current();
    // walk to the first square that `goal` accepts; in a fight only as far as the move left
    const walk = (goal) => {
      if (goal(this.ci, this.cj)) return { path: [], cost: 0 };
      return g.route(goal);
    };
    const adjacentTo = (ob) => {
      const [w, d] = footprint(ob.t, ob.r);
      const m = { i: ob.i, j: ob.j, w, d };
      return (i, j) => g.footDist(ob.i, ob.j, w, d, i, j) <= 1 && g.reachableFrom(ob.i, ob.j, m, [i, j]);
    };
    // a piece is used from its own square, or from beside it when it stands on something solid
    // (a potion on a table) or is solid itself (a chest, a fountain)
    const reachOf = (ob) => {
      const [w, d] = footprint(ob.t, ob.r);
      let solid = false;
      for (let x = 0; x < w; x++) for (let y = 0; y < d; y++) if (g.blocked[(ob.j + y) * GRID_W + ob.i + x]) solid = true;
      return solid ? adjacentTo(ob) : (a2, b2) => g.footDist(ob.i, ob.j, w, d, a2, b2) === 0;
    };
    const withWalk = (r, label, act, sub = '') => {
      if (!mine) return { label, sub: 'Wait for your turn', path: [], act: null };
      if (!r) return { label, sub: fight ? 'Out of reach this turn' : 'You cannot get there', path: [], act: null };
      return { label, sub, path: r.path, act };
    };
    switch (t.kind) {
      case 'creature': {
        const m = t.mon;
        if (!g.cls) return { label: cap(m.name), sub: 'Play as a hero to fight', path: [], act: null };
        if (a.kind === 'area') {
          const cell = [m.i + (m.w >> 1), m.j + (m.d >> 1)];
          return this.areaPlan(a, cell, `${a.name} on the ${m.name}`);
        }
        const why = g.why(a);
        const label = `${a.name} · the ${m.name} (${m.hp} hp)`;
        if (why) return { label, sub: why, path: [], act: null, mon: m };
        if (!g.rangeWhy(a, m, here)) return { label, sub: g.preview(a, m), path: [], act: () => g.perform(a, { mon: m }), mon: m };
        const r = walk(g.standsFor(a, m));
        return { ...withWalk(r, label, () => g.perform(a, { mon: m }), `Walk closer first · ${g.preview(a, m)}`), mon: m };
      }
      case 'door': {
        const { o, i, j } = parseEdge(t.key);
        const e = this.state.edgeRaw(o, i, j);
        const it = byId[e.t];
        const span = e.span || 1;
        const open = this.world.isDoorOpen(t.key);
        const nm = it.secret ? 'the loose stone' : `the ${it.name.toLowerCase()}`;
        const locked = it.locked && g.cls && !this.world.unlocked.has(t.key);
        // the squares on either side of the door
        const sides = new Set();
        for (let s = 0; s < span; s++) {
          if (o === 'h') { sides.add(`${i + s},${j}`); sides.add(`${i + s},${j - 1}`); } else { sides.add(`${i},${j + s}`); sides.add(`${i - 1},${j + s}`); }
        }
        const r = walk((a2, b2) => sides.has(`${a2},${b2}`));
        const label = `${open ? 'Close' : locked ? 'Unlock' : 'Open'} ${nm}`;
        const sub = locked ? (g.keys ? 'Uses one key' : g.cls.lockpick !== null ? 'Try to pick the lock' : 'Needs a key') : '';
        return withWalk(r, label, () => this.door(t.key), sub);
      }
      case 'floor': {
        const [i, j] = t.cell;
        if (i === this.ci && j === this.cj) return null;
        if (a && a.kind === 'area' && g.cls && fight) return this.areaPlan(a, t.cell, a.name);
        if (fight && !mine) return { label: '', sub: 'Wait for your turn', path: [], act: null };
        let r = g.route((a2, b2) => a2 === i && b2 === j, Infinity);
        if (!r) return { label: 'You cannot get there', sub: '', path: [], act: null };
        let sub = '';
        if (fight) {
          const left = g.moveLeft();
          if (r.cost > left) {
            // only part of the way this turn
            let c = 0, n = 0;
            for (; n < r.path.length; n++) { c += g.stepCost(...r.path[n]); if (c > left) break; }
            r = { path: r.path.slice(0, n), cost: c };
            sub = n ? `${n * CELL} ft this turn, the rest next turn` : 'No movement left. Press Enter to end your turn.';
          } else sub = `${r.cost * CELL} ft of ${left * CELL} ft`;
        }
        return { label: fight ? 'Move' : '', sub, path: r.path, act: null };
      }
      case 'key': {
        const r = walk(reachOf(t.ref));
        return withWalk(r, 'Take the key', () => g.use({ kind: 'key', ref: t.ref }));
      }
      case 'trap': {
        const nm = byId[t.ref.t].name.toLowerCase();
        const ob = t.ref;
        const r = walk((a2, b2) => (a2 !== ob.i || b2 !== ob.j) && Math.max(Math.abs(a2 - ob.i), Math.abs(b2 - ob.j)) <= 1 && g.reachableFrom(ob.i, ob.j, { i: ob.i, j: ob.j, w: 1, d: 1 }, [a2, b2]));
        return withWalk(r, `Disarm the ${nm}`, () => g.use({ kind: 'trap', ref: ob }), fight ? 'Takes your action' : '');
      }
      default: {
        const ob = t.ref;
        const it = byId[ob.t];
        const nm = it.name.toLowerCase();
        const label = { heal: `Drink from the ${nm}`, potion: 'Drink a potion', exit: 'Leave the dungeon', chest: `Open the ${nm.replace('mimic', 'chest')}` }[t.kind];
        const sub = t.kind === 'heal' ? 'Rest: restores health and spells' : fight && (t.kind === 'potion' || t.kind === 'chest') ? 'Takes your action' : '';
        const r = walk(reachOf(ob));
        return withWalk(r, label, () => g.use({ kind: t.kind, ref: ob }), sub);
      }
    }
  }
  areaPlan(a, cell, label) {
    const g = this.game;
    const why = g.why(a) || g.areaWhy(a, cell);
    const area = g.blast(cell[0], cell[1], a.radius);
    const hit = [...g.mons.values()].filter((m) => !m.dead && area.some(([i, j]) => i >= m.i && i < m.i + m.w && j >= m.j && j < m.j + m.d)).length;
    const me = area.some(([i, j]) => i === this.ci && j === this.cj);
    const sub = why || `Catches ${hit} ${hit === 1 ? 'creature' : 'creatures'}${me ? ', and you' : ''} · Dex save DC ${a.dc} for half`;
    return { label, sub, path: [], area, act: why ? null : () => g.perform(a, { cell }) };
  }

  // open or close a door the hero stands next to
  door(k) {
    const { o, i, j } = parseEdge(k);
    const e = this.state.edgeRaw(o, i, j);
    if (!e) return;
    if (!this.world.isDoorOpen(k) && !this.game.tryDoor(k, byId[e.t])) return;
    if (this.world.isDoorOpen(k)) {
      // nobody may stand in the way of a door that swings shut; the hero stands beside it
      const span = e.span || 1;
      for (let s = 0; s < span; s++) {
        const a = o === 'h' ? [i + s, j] : [i, j + s];
        const b = o === 'h' ? [i + s, j - 1] : [i - 1, j + s];
        if (this.world.creatureInCell(...a) || this.world.creatureInCell(...b)) { this.onToast('Something is in the way.'); return; }
      }
    }
    this.world.toggleDoor(k);
    this.game.forget();
    this.game.pushHud();
    this.onSound('door', this.world.isDoorOpen(k));
  }

  click(x, y) {
    const g = this.game;
    if (g.over || g.dying) return;
    if (this.busy()) return;
    const t = this.targetAt(x, y);
    const p = this.plan(t);
    if (!p) return;
    if (!p.act && !p.path.length) { if (p.sub || p.label) this.onToast(p.sub || p.label); return; }
    this.go(p.path, p.act);
    this.hoverT = 0;
  }

  // walk a list of squares, then do `then` (if the walk was not cut short)
  go(path, then = null) {
    this.path = path.slice();
    this.then = then;
    this.world.clearMarks();
    if (!this.path.length) this.arrive();
  }
  arrive() {
    const then = this.then;
    this.then = null;
    this.world.heroWalking(false);
    if (then && !this.game.over && !this.game.dying) then();
    this.game.arrived();
    this.hoverT = 0;
  }

  // the next step of the walk: ask the game, let creatures strike, then set off
  nextStep() {
    const g = this.game;
    const [ni, nj] = this.path[0];
    const di = ni - this.ci, dj = nj - this.cj;
    // a closed door on the way: open it, and let it swing before walking through
    const shut = Math.abs(di) + Math.abs(dj) === 1 ? g.doorBetween(this.ci, this.cj, di, dj) : null;
    if (shut) {
      this.world.faceHero(cellX(ni), cellZ(nj));
      this.door(shut);
      if (!this.world.isDoorOpen(shut)) { this.path = []; this.then = null; this.arrive(); return; }
      this.wait = 0.45;
      return;
    }
    const ok = Math.abs(di) <= 1 && Math.abs(dj) <= 1 && g.canStepHero(this.ci, this.cj, di, dj) && g.canStep(ni, nj);
    if (!ok || g.over || g.dying) { this.path = []; this.then = null; this.arrive(); return; }
    this.path.shift();
    const wait = g.leaving(this.ci, this.cj, ni, nj);
    const from = [this.pos.x, this.y, this.pos.z];
    const to = [cellX(ni), this.world.walkY(ni, nj), cellZ(nj)];
    this.seg = { from, to, t: 0, len: Math.hypot(to[0] - from[0], to[2] - from[2]), cell: [ni, nj], drop: Math.max(0, from[1] - to[1]) };
    this.wait = wait;
    this.world.faceHero(to[0], to[2]);
  }

  update(dt) {
    if (!this.active) return;
    const g = this.game;
    if (this.wait > 0) {
      this.wait -= dt;
      this.world.heroWalking(false);
      if (g.dying || g.over) { this.seg = null; this.path = []; }
    } else if (this.seg) {
      const s = this.seg;
      s.t = Math.min(1, s.t + (dt * SPEED) / Math.max(0.5, s.len));
      this.pos.x = s.from[0] + (s.to[0] - s.from[0]) * s.t;
      this.pos.z = s.from[2] + (s.to[2] - s.from[2]) * s.t;
      // feet follow a stair's slope; a drop off a ledge falls in the last part of the step
      const stair = this.world.stairHeight(this.pos.x, this.pos.z);
      const ground = stair !== null ? stair : s.t < 0.5 ? s.from[1] : s.to[1];
      this.y += (Math.max(ground, s.to[1] + (s.from[1] - s.to[1]) * (1 - s.t) * (s.drop > 3 ? 1 : 0)) - this.y) * Math.min(1, dt * 16);
      this.world.heroWalking(true);
      if (s.t >= 1) {
        this.seg = null;
        this.y = s.to[1];
        [this.ci, this.cj] = s.cell;
        this.onSound('step', this.state.floorAt(this.ci, this.cj) === 'water');
        g.stepped(this.ci, this.cj);
        if (s.drop > 3) g.landed(this.ci, this.cj, s.drop);
        if (!this.path.length) this.arrive();
      }
    } else if (this.path.length) this.nextStep();
    else this.world.heroWalking(false);
    this.world.placeHero(this.pos.x, this.y, this.pos.z);

    // a torch carried above the hero's head
    this.handLight.position.set(this.pos.x, this.y + 8.5, this.pos.z);
    this.handLight.intensity = g.over || !this.torch ? 0 : 70 * (1 + Math.sin(performance.now() / 90) * 0.04);

    this.world.lookAt = this.pos;
    g.update(dt);
    if (!this.active) return; // the game ended the run
    this.updateHover(dt);
  }

  // what the pointer would do: a prompt beside it, and marks on the floor
  updateHover(dt) {
    this.hoverT -= dt;
    if (this.hoverT > 0) return;
    this.hoverT = 0.08;
    const g = this.game;
    const h = this.hoverAt;
    if (!h || this.busy() || g.over || g.dying) {
      this.world.showMarks('hover', []); this.world.showMarks('path', []); this.world.showMarks('area', []);
      this.onPrompt(null);
      return;
    }
    const t = this.targetAt(h.x, h.y);
    const p = this.plan(t);
    let cells = [];
    if (t && t.kind === 'floor') cells = [t.cell];
    else if (t && t.kind === 'creature') { const m = t.mon; for (let a = 0; a < m.w; a++) for (let b = 0; b < m.d; b++) cells.push([m.i + a, m.j + b]); }
    else if (t && t.ref) { const [w, d] = footprint(t.ref.t, t.ref.r); for (let a = 0; a < w; a++) for (let b = 0; b < d; b++) cells.push([t.ref.i + a, t.ref.j + b]); }
    this.world.showMarks('hover', p ? cells : []);
    this.world.showMarks('path', p && p.path ? p.path : []);
    this.world.showMarks('area', p && p.area ? p.area : []);
    this.dom.style.cursor = p && (p.act || p.path.length) ? 'pointer' : 'default';
    if (!p || (!p.label && !p.sub)) { this.onPrompt(null); return; }
    this.onPrompt(p.label || p.sub, t.kind, p.label ? p.sub : '', h.x, h.y);
  }
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
