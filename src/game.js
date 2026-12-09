import { CELL, GRID_W, GRID_D, inGrid, lineX, lineZ, cellX, cellZ } from './config.js';
import { byId } from './catalog.js';
import { footprint } from './state.js';
import { CLASSES, MONSTERS, FALLBACK_MONSTER, POTION, MIMIC_BITE, d20, rollDice, attackRoll, saveRoll, fallDice, hitChance, adjustDamage, describeAttack } from './rules.js';

// The game: one hero of a class, standing on the map, played in the editor's own view. Out of a
// fight the hero walks freely; once creatures notice, the fight goes in turns. On each turn the
// hero has a move (up to their speed), one action and one bonus action, as in D&D 5e: the Attack
// action (two attacks for the fighter), a spell, or a class feature. Every attack is a visible d20
// roll against armour class. Traps, keys, locked doors, chests and an exit make up the rest.
// It reads the map and drives the world's play state (creature places, doors, traps); it never
// changes the saved map. `out` is how it talks to the interface: toast, roll, log, hud, health,
// purse, sound, fx, end. walk.js moves the hero and turns clicks into calls here.

const NOTICE = 4; // squares (20 ft) at which a creature notices the hero
// how tall each creature stands (ft), for aiming effects and labels at it
const TALL = { goblin: 3.2, skeleton: 5.6, cultist: 5.6, orc: 5.9, wraith: 6.2, ooze: 2.8, spider: 2.8, ogre: 9, dragon: 11.5 };
const BOLT = { cultist: 0x6aff8a, spider: 0xb8e04a, ogre: 0x8a8478 }; // what creatures throw
const HUE = { fire: 0xff7a2a, arrow: 0xe8d8b0, throw: 0xd0d4dc, radiant: 0xffe08a, spark: 0x9ad8ff };
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
// features that act at once when chosen, with no target
const SELF = new Set(['heal', 'surge', 'dash', 'disengage', 'hide', 'aim', 'turn']);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const signed = (n) => (n >= 0 ? `+ ${n}` : `− ${-n}`);
const pct = (p) => `${Math.round(p * 100)}%`;

// a small binary heap of [priority, value] for the path search
class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(p, v) {
    const a = this.a;
    a.push([p, v]);
    for (let i = a.length - 1; i > 0;) { const q = (i - 1) >> 1; if (a[q][0] <= a[i][0]) break; [a[q], a[i]] = [a[i], a[q]]; i = q; }
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last;
      for (let i = 0; ;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top[1];
  }
}

export class Game {
  constructor({ state, world, out }) {
    Object.assign(this, { state, world, out });
    this.active = false;
    this.over = false;
    this.cls = null;
    this.combat = null;
    this.mons = new Map();
    this.selected = null;
  }

  // classId null = just looking around: no fights, no traps, every door opens
  start(classId, walker) {
    this.walker = walker;
    this.classId = classId || null;
    this.cls = classId ? CLASSES[classId] : null;
    this.hero = { max: this.cls ? this.cls.hp : 24, hp: this.cls ? this.cls.hp : 24, ac: this.cls ? this.cls.ac : 10 };
    this.uses = {};
    if (this.cls) for (const a of this.cls.attacks) if (a.uses || a.perFight) this.uses[a.id] = a.uses || a.perFight;
    this.selected = this.cls ? this.cls.attacks[0].id : null;
    this.peaceful = !this.cls;
    this.keys = 0; this.gold = 0; this.xp = 0;
    this.mons = new Map();
    for (const ob of this.world.creatures) {
      const [w, d] = footprint(ob.t, ob.r);
      const st = MONSTERS[ob.t] || FALLBACK_MONSTER;
      this.mons.set(ob.id, { id: ob.id, t: ob.t, name: byId[ob.t].name.toLowerCase(), st, hp: st.hp, i: ob.i, j: ob.j, w, d, active: false, dead: false, turns: 0, unaware: true, prone: false, turned: 0, noReact: false, reacted: false, marked: false });
    }
    this.combat = null; this.turn = null; this.turnName = ''; this.tb = null;
    this.hidden = false; this.aimed = false; this.sneakUsed = false; this.reacted = false; this.disengaged = false;
    this.queue = [];
    this.safe = new Set(); // traps made safe
    this.looked = new Set(); // hidden traps the hero has had a chance to notice
    this.pickTried = new Set(); // locks the hero already failed to pick
    this.readyAt = 0; this.hintAt = 0; this.noticeT = 0.6;
    this.dying = false; this.over = false; this.active = true;
    this.t0 = performance.now();
    this.stats = { rounds: 0, fights: 0, dealt: 0, taken: 0, crits: 0, defeated: 0, chests: 0, trapsSprung: 0, trapsDisarmed: 0, potions: 0, doors: 0 };
    let goldTotal = 0, chestsTotal = 0;
    // squares no one can stand on: solid pieces, pits, lava, and gaps in a floor over the void
    this.blocked = new Uint8Array(GRID_W * GRID_D);
    this.stairs = new Uint8Array(GRID_W * GRID_D);
    const mark = (grid, ob) => { const [w, d] = footprint(ob.t, ob.r); for (let a = 0; a < w; a++) for (let b = 0; b < d; b++) if (inGrid(ob.i + a, ob.j + b)) grid[(ob.j + b) * GRID_W + ob.i + a] = 1; };
    for (const ob of this.state.data.objects) {
      const it = byId[ob.t];
      if (it.interact === 'chest') { goldTotal += it.gp || 0; chestsTotal++; }
      if (it.cat === 'creature') continue;
      if (it.block) mark(this.blocked, ob);
      if (it.stair) mark(this.stairs, ob);
    }
    for (let j = 0; j < GRID_D; j++) for (let i = 0; i < GRID_W; i++) {
      const f = this.state.floorAt(i, j);
      if (f ? byId[f].pit || f === 'lava' : walker.voidEdges) this.blocked[j * GRID_W + i] = 1;
    }
    this.totals = { foes: this.mons.size, gold: goldTotal, chests: chestsTotal };
    this.out.health(this.hero.hp, this.hero.max, this.peaceful);
    this.out.purse(0, 0, 0);
    this.pushHud();
  }

  stop() { this.active = false; this.combat = null; this.queue = []; this.world.showReach([]); }

  // a paused walk carries on: the game kept its state, the interface needs it again
  resumed() {
    for (const m of this.mons.values()) if (m.prone && !m.dead) this.world.creatureProne(m.id, true);
    this.out.health(this.hero.hp, this.hero.max, this.peaceful);
    this.out.purse(this.gold, this.xp, this.keys);
    this.readyAt = performance.now() + 400;
    this.pushHud();
  }
  // one line for the editor while the walk is paused
  summary() {
    return this.cls ? `${this.cls.name}, ${this.hero.hp} of ${this.hero.max} health, ${this.gold.toLocaleString()} gp` : 'Looking around';
  }

  // ---------- small helpers ----------
  after(seconds, fn) { this.queue.push({ t: seconds, fn }); }
  log(msg, kind = '') { this.out.log(msg, kind); }
  heroCell() { return [this.walker.ci, this.walker.cj]; }
  foes() { return [...this.mons.values()].filter((m) => m.active && !m.dead); }
  centre(m) { return [lineX(m.i) + (m.w * CELL) / 2, lineZ(m.j) + (m.d * CELL) / 2]; }
  // squares between a footprint and a square, counting diagonals as one (0 = on it)
  footDist(i, j, w, d, hi, hj) { return Math.max(i - hi, hi - (i + w - 1), j - hj, hj - (j + d - 1), 0); }
  distTo(m, at = this.heroCell()) { return this.footDist(m.i, m.j, m.w, m.d, at[0], at[1]); }
  // can the creature and a square see each other (bars and windows do not hide)?
  sees(m, shutDoors = false, at = null) {
    const [x, z] = this.centre(m);
    const hx = at ? cellX(at[0]) : this.walker.pos.x, hz = at ? cellZ(at[1]) : this.walker.pos.z;
    return !this.world.segmentBlocked(x, z, hx, hz, true, shutDoors);
  }
  // no wall or closed door between a square and the nearest square of a creature's footprint
  reachableFrom(i, j, m, at = this.heroCell()) {
    const [hi, hj] = at;
    return !this.world.segmentBlocked(cellX(clamp(hi, i, i + m.w - 1)), cellZ(clamp(hj, j, j + m.d - 1)), cellX(hi), cellZ(hj), false);
  }
  describe(m) {
    const st = [m.prone ? 'prone' : '', m.turned ? 'turned' : '', m.marked ? 'marked' : ''].filter(Boolean).join(', ');
    return `AC ${m.st.ac} · ${m.hp} of ${m.st.hp} hp${st ? ' · ' + st : ''}`;
  }
  // a point on a creature, from its feet (0) to the top of its head (1)
  pointOf(m, up = 0.7) {
    const p = this.world.creatureXZ(m.id);
    const [x, z] = p ? [p.x, p.z] : this.centre(m);
    return [x, (p ? p.y : 0) + (TALL[m.t] || 4) * up, z];
  }
  // a point on the hero, from the feet (0) to the top of the head (1)
  heroPoint(up = 0.75) { const p = this.walker.pos; return [p.x, this.walker.y + 6 * up, p.z]; }
  // a point above the middle of a piece on the map
  spot(ob, up = 1) { const [w, d] = footprint(ob.t, ob.r); return [lineX(ob.i) + (w * CELL) / 2, this.world.floorTop(ob.i, ob.j) + up, lineZ(ob.j) + (d * CELL) / 2]; }
  attackOf(id) { return this.cls ? this.cls.attacks.find((a) => a.id === id) : null; }

  // ---------- moving the hero ----------
  // the walls and ground between two neighbouring squares, creatures aside
  // `doors`: a closed door the hero could open counts as a way through (walks open it)
  edgeStep(i, j, di, dj, doors = false) {
    const ni = i + di, nj = j + dj, k = nj * GRID_W + ni;
    if (!inGrid(ni, nj) || this.blocked[k]) return false;
    if (di && this.world.edgeBlocks('v', di > 0 ? ni : i, j) && !(doors && this.doorToOpen('v', di > 0 ? ni : i, j))) return false;
    if (dj && this.world.edgeBlocks('h', i, dj > 0 ? nj : j) && !(doors && this.doorToOpen('h', i, dj > 0 ? nj : j))) return false;
    // up one level (2.5 ft) by a step, more needs stairs; down as far as 10 ft
    const rise = this.state.levelAt(ni, nj) - this.state.levelAt(i, j);
    if ((rise > 1 || rise < -4) && !this.stairs[k] && !this.stairs[j * GRID_W + i]) return false;
    return true;
  }
  // may the hero step from (i, j) in one of the eight directions? A diagonal needs both of the
  // squares beside it open, so it never cuts a wall's corner.
  canStepHero(i, j, di, dj, doors = false) {
    if (di && dj) {
      if (!this.edgeStep(i, j, di, 0) || !this.edgeStep(i + di, j, 0, dj) || !this.edgeStep(i, j, 0, dj) || !this.edgeStep(i, j + dj, di, 0)) return false;
    } else if (!this.edgeStep(i, j, di, dj, doors)) return false;
    return !this.world.creatureInCell(i + di, j + dj);
  }
  // the key of the closed door on an edge, if the hero could open it (a locked one needs a key,
  // or a rogue who has not yet failed at its lock); null otherwise
  doorToOpen(o, i, j) {
    const a = this.state.anchorOf(o, i, j);
    if (!a) return null;
    const it = byId[a.e.t];
    if (!it || !it.door || this.world.isDoorOpen(a.key)) return null;
    if (it.locked && this.cls && !this.world.unlocked.has(a.key) && !this.keys && (this.cls.lockpick === null || this.pickTried.has(a.key))) return null;
    return a.key;
  }
  // the closed door between a square and its neighbour, if any
  doorBetween(i, j, di, dj) {
    if (di && dj) return null;
    if (di) return this.doorToOpen('v', di > 0 ? i + 1 : i, j);
    return this.doorToOpen('h', i, dj > 0 ? j + 1 : j);
  }
  // shallow water is difficult ground: a square of it costs two
  stepCost(i, j) { return this.state.floorAt(i, j) === 'water' ? 2 : 1; }
  // a trap the hero knows about and has not made safe
  knownTrap(i, j) {
    for (const ob of this.state.objectsAt(i, j)) {
      const tr = byId[ob.t].trap;
      if (tr && this.trapLive(ob) && (!tr.hidden || this.world.spotted.has(ob.id))) return true;
    }
    return false;
  }
  // Every square the hero can get to from where they stand, spending at most `maxCost`:
  // { cost, prev } by square index. Known traps are walked round when there is another way.
  flood(maxCost = Infinity) {
    const [si, sj] = this.heroCell();
    // the pointer asks often; the answer holds until something moves or a door turns
    const key = `${si},${sj},${maxCost}`;
    if (this.floodKey === key && performance.now() < this.floodUntil) return this.floodMap;
    this.floodKey = key;
    this.floodUntil = performance.now() + 400;
    this.floodMap = this.floodCompute(si, sj, maxCost);
    return this.floodMap;
  }
  forget() { this.floodKey = null; }
  floodCompute(si, sj, maxCost) {
    const N = GRID_W * GRID_D;
    const best = new Float32Array(N).fill(Infinity), cost = new Float32Array(N), prev = new Int32Array(N).fill(-1);
    const s = sj * GRID_W + si;
    const out = new Map();
    if (!inGrid(si, sj)) return out;
    best[s] = 0;
    const h = new Heap();
    h.push(0, s);
    while (h.size) {
      const k = h.pop();
      if (out.has(k)) continue;
      out.set(k, { cost: cost[k], prev: prev[k] });
      const i = k % GRID_W, j = (k - i) / GRID_W;
      for (const [di, dj] of DIRS) {
        if (!this.canStepHero(i, j, di, dj, true)) continue;
        const ni = i + di, nj = j + dj, nk = nj * GRID_W + ni;
        if (out.has(nk)) continue;
        const c = cost[k] + this.stepCost(ni, nj);
        if (c > maxCost) continue;
        // a way round a known trap or through an open doorway is preferred to a closed door
        const w = best[k] + this.stepCost(ni, nj) + (this.knownTrap(ni, nj) ? 12 : 0) + (di && dj ? 0.01 : 0) + (this.doorBetween(i, j, di, dj) ? 1.5 : 0);
        if (w < best[nk]) { best[nk] = w; cost[nk] = c; prev[nk] = k; h.push(w, nk); }
      }
    }
    return out;
  }
  // The cheapest way to a square that `goal(i, j)` accepts: { path: [[i, j], ...], cost }, or null.
  // In a fight only as far as the hero can still move this turn.
  route(goal, maxCost = this.combat ? this.moveLeft() : Infinity) {
    const map = this.flood(maxCost);
    let bestK = -1, bestC = Infinity;
    for (const [k, v] of map) {
      const i = k % GRID_W, j = (k - i) / GRID_W;
      if (v.cost < bestC && goal(i, j)) { bestC = v.cost; bestK = k; }
    }
    if (bestK < 0) return null;
    const path = [];
    for (let k = bestK; k >= 0 && map.get(k).prev >= 0; k = map.get(k).prev) path.unshift([k % GRID_W, Math.floor(k / GRID_W)]);
    return { path, cost: bestC };
  }
  moveLeft() { return this.combat ? (this.turn === 'hero' ? this.tb.move : 0) : Infinity; }

  // The squares the hero can still reach this turn. Empty when it is not the hero's move.
  reach() {
    if (!this.combat || this.turn !== 'hero' || this.tb.move <= 0 || this.over || this.dying) return [];
    const out = [];
    for (const k of this.flood(this.tb.move).keys()) {
      const i = k % GRID_W, j = (k - i) / GRID_W;
      if (i !== this.walker.ci || j !== this.walker.cj) out.push([i, j]);
    }
    return out;
  }

  // ---------- what the hero can do ----------
  // '' when the attack or feature can be used now, or why not
  why(a) {
    if (!this.cls || this.over || this.dying) return 'The run is over.';
    if ((a.uses || a.perFight) && !this.uses[a.id]) return a.perFight ? 'Used in this fight.' : 'None left. Drink at a fountain or a well to rest.';
    if (a.kind === 'heal' && this.hero.hp >= this.hero.max) return 'You are not hurt.';
    const fightOnly = { surge: 1, dash: 1, disengage: 1, hide: 1, aim: 1 };
    if (!this.combat) {
      if (fightOnly[a.kind] || a.offhand) return 'Only in a fight.';
      return performance.now() < this.readyAt ? 'Wait a moment.' : '';
    }
    if (this.turn !== 'hero') return 'It is not your turn.';
    const tb = this.tb;
    if (a.offhand && !tb.light) return 'Attack with your short sword first.';
    if (a.kind === 'aim' && tb.moved) return 'Only before you move.';
    if (a.cost === 'attack' && !tb.action && tb.attacks <= 0) return 'You have used your action.';
    if (a.cost === 'action' && !tb.action) return 'You have used your action.';
    if (a.cost === 'bonus' && !tb.bonus) return 'You have used your bonus action.';
    return '';
  }

  // the list the attack bar shows
  options() {
    if (!this.cls) return [];
    return this.cls.attacks.map((a, k) => {
      const why = this.why(a);
      return { id: a.id, name: a.name, key: k + 1, cost: a.cost, text: describeAttack(a), uses: this.uses[a.id], max: a.uses || a.perFight || 0, ready: !why, why, selected: a.id === this.selected, self: SELF.has(a.kind) };
    });
  }

  // the attack bar: pick an attack (it is used on the next creature clicked), or use a feature now
  choose(id) {
    const a = this.attackOf(id);
    if (!a) return;
    if (SELF.has(a.kind)) { this.perform(a, {}); return; }
    this.selected = id;
    this.pushHud();
  }
  current() { return this.attackOf(this.selected); }

  // Why the attack cannot reach the creature from a square ('' when it can). Long range counts
  // when `long` is set; otherwise only the normal range, which is what the hero walks to.
  rangeWhy(a, m, at = this.heroCell(), long = true) {
    const dist = this.distTo(m, at);
    if (a.range <= 1) return dist <= 1 && this.reachableFrom(m.i, m.j, m, at) ? '' : `The ${m.name} is out of reach.`;
    const far = long && a.long ? a.long : a.range;
    if (dist > far) return `The ${m.name} is too far away.`;
    if (!this.sees(m, false, at)) return `You have no clear shot at the ${m.name}.`;
    return '';
  }
  // squares from which an attack can reach a creature (the goal of a walk before attacking)
  standsFor(a, m) { return (i, j) => !this.rangeWhy(a, m, [i, j], false); }

  // What decides the roll against this creature: { adv: [reasons], dis: [reasons] }
  edge(a, m) {
    const adv = [], dis = [];
    const melee = a.range <= 1;
    if (this.hidden) adv.push('you are hidden');
    if (this.aimed) adv.push('steady aim');
    if (m.unaware) adv.push('it has not seen you');
    if (m.marked) adv.push('guiding bolt');
    if (m.prone) (melee ? adv : dis).push('it is prone');
    if (a.advMetal && m.st.metal) adv.push('metal armour');
    if (!melee) {
      if (this.foes().some((f) => f !== m && this.distTo(f) <= 1) || (m.active && this.distTo(m) <= 1)) dis.push('a foe is next to you');
      if (a.long && this.distTo(m) > a.range) dis.push('long range');
    }
    return { adv, dis };
  }
  edgeText(e) {
    if (e.adv.length && e.dis.length) return ' · advantage and disadvantage cancel';
    if (e.adv.length) return ` · advantage: ${e.adv.join(', ')}`;
    if (e.dis.length) return ` · disadvantage: ${e.dis.join(', ')}`;
    return '';
  }

  // one line about using the chosen attack on a creature, for the pointer
  preview(a, m) {
    if (!a || !m) return '';
    if (a.kind === 'weapon' || a.kind === 'spell') {
      const e = this.edge(a, m);
      return `${pct(hitChance(a.bonus, m.st.ac, e.adv.length > 0, e.dis.length > 0))} to hit (AC ${m.st.ac})${this.edgeText(e)}`;
    }
    if (a.kind === 'save') return `It dodges on ${a.dc - m.st.init} or more`;
    if (a.kind === 'missile') return 'Never misses';
    if (a.kind === 'shove') return m.st.noProne ? `The ${m.name} cannot be knocked down` : `Your Athletics +${a.bonus} against its +${Math.max(m.st.str || 0, m.st.init)}`;
    return '';
  }

  // ---------- turns ----------
  pushHud() {
    this.forget();
    this.world.showReach(this.reach());
    const c = this.combat, tb = this.tb;
    this.out.hud({
      cls: this.cls ? this.cls.name : null,
      classId: this.classId,
      ac: this.hero.ac,
      keys: this.keys,
      options: this.options(),
      combat: c ? {
        round: c.round, turn: this.turn, who: this.turnName,
        move: tb && this.turn === 'hero' ? tb.move : 0, action: !!tb && (tb.action || tb.attacks > 0), attacks: tb ? tb.attacks : 0, bonus: !!tb && tb.bonus,
        order: c.order.filter((e) => e.hero || !this.mons.get(e.id).dead).map((e) => ({ name: e.hero ? 'You' : cap(this.mons.get(e.id).name), current: e === c.order[c.idx] })),
      } : null,
    });
  }

  // every frame
  update(dt) {
    if (!this.active || this.over) return;
    if (this.queue.length) {
      const q = this.queue[0];
      q.t -= dt;
      if (q.t <= 0) { this.queue.shift(); q.fn(); }
    }
    this.noticeT -= dt;
    if (this.noticeT <= 0 && !this.over) { this.noticeT = 0.25; this.lookAround(); }
  }

  lookAround() {
    if (!this.cls) return;
    const [hi, hj] = this.heroCell();
    for (const ob of this.state.data.objects) {
      const tr = byId[ob.t].trap;
      if (!tr || !tr.hidden || this.world.spotted.has(ob.id) || this.world.sprung.has(ob.id)) continue;
      const dist = Math.max(Math.abs(ob.i - hi), Math.abs(ob.j - hj));
      if (dist === 0 || dist > Math.max(1, this.cls.spot)) continue;
      // a keen-eyed hero always notices; the others get one roll when they come next to it
      let seen = dist <= this.cls.spot;
      if (!seen && !this.looked.has(ob.id)) { this.looked.add(ob.id); seen = d20() + this.cls.save >= 13; }
      if (seen) {
        this.world.spotTrap(ob.id);
        this.out.toast(`You notice a ${byId[ob.t].name.toLowerCase()} in the floor.`);
        this.log(`You notice a ${byId[ob.t].name.toLowerCase()}.`);
        this.walker.halt?.('trap');
      }
    }
    if (this.peaceful || this.dying) return;
    const fresh = [];
    // a creature behind a closed gate cannot get at the hero, so it does not start a fight
    for (const m of this.mons.values()) if (!m.dead && !m.active && this.distTo(m) <= NOTICE + (m.st.ranged ? 2 : 0) && this.sees(m, true)) fresh.push(m);
    if (!fresh.length) return;
    for (const m of fresh) m.unaware = false;
    if (this.combat) this.join(fresh); else this.startCombat(this.pack(fresh), false);
  }

  // creatures standing close to one that joins a fight join with it
  pack(list) {
    const out = [...list];
    for (const m of this.mons.values()) {
      if (m.dead || m.active || out.includes(m)) continue;
      const [x, z] = this.centre(m);
      if (list.some((f) => { const [fx, fz] = this.centre(f); return Math.hypot(fx - x, fz - z) <= 3 * CELL && !this.world.segmentBlocked(fx, fz, x, z, true); })) out.push(m);
    }
    return out;
  }

  startCombat(list, surprise) {
    for (const m of list) m.active = true;
    if (!surprise) for (const m of list) m.unaware = false;
    const order = list.map((m) => ({ id: m.id, init: d20() + m.st.init }));
    const nat = d20();
    const hero = { hero: true, init: surprise ? 99 : nat + this.cls.init };
    order.push(hero);
    order.sort((a, b) => b.init - a.init || (a.hero ? -1 : 1));
    this.combat = { round: 1, order, idx: -1 };
    this.stats.fights++;
    this.stats.rounds++;
    this.walker.halt?.('fight');
    const names = list.length === 1 ? `the ${list[0].name}` : list.length === 2 ? `the ${list[0].name} and the ${list[1].name}` : `${list.length} creatures`;
    this.out.sound('growl', list.some((m) => m.t === 'dragon' || m.t === 'ogre'));
    if (surprise) {
      this.out.toast(`You catch ${names} off guard.`);
      this.log(`You catch ${names} off guard and act first.`);
    } else {
      const first = order[0].hero ? 'You act first' : `The ${this.mons.get(order[0].id).name} acts first`;
      this.out.toast(`${cap(names)} ${list.length > 1 ? 'attack' : 'attacks'}!`, 'danger');
      this.out.roll({ title: 'Roll for initiative', die: nat, sub: `${nat} ${signed(this.cls.init)} = ${nat + this.cls.init}`, outcome: first, tone: order[0].hero ? 'good' : 'bad', lines: [] });
      this.log(`A fight begins with ${names}. ${first}.`);
    }
    if (surprise) this.nextTurn(); else { this.turn = 'wait'; this.pushHud(); this.after(1.1, () => this.nextTurn()); }
  }

  join(list) {
    for (const m of list) {
      m.active = true;
      this.combat.order.push({ id: m.id, init: 0 });
      this.log(`The ${m.name} joins the fight.`, 'bad');
    }
    this.out.toast(list.length === 1 ? `The ${list[0].name} joins the fight.` : `${list.length} more creatures join the fight.`, 'danger');
    this.pushHud();
  }

  nextTurn() {
    const c = this.combat;
    if (!c || this.over || this.dying) return;
    if (!this.foes().length) return this.endCombat('won');
    for (let n = 0; n <= c.order.length; n++) {
      c.idx++;
      if (c.idx >= c.order.length) {
        c.idx = 0; c.round++; this.stats.rounds++;
        // out of sight and far away from every foe at the end of a round: the hero got away
        if (this.foes().every((m) => this.distTo(m) > 7 && !this.sees(m))) return this.endCombat('fled');
      }
      const e = c.order[c.idx];
      if (e.hero) return this.heroTurn();
      const m = this.mons.get(e.id);
      if (m && !m.dead) return this.monsterTurn(m);
    }
  }

  heroTurn() {
    this.turn = 'hero'; this.turnName = 'You';
    // a turn: a move up to your speed, one action, one bonus action
    this.tb = { move: this.cls.speed, action: true, bonus: true, attacks: 0, moved: false, light: false };
    this.sneakUsed = false; this.reacted = false; this.disengaged = false; this.aimed = false;
    if (this.hidden) { this.hidden = false; this.log('You are no longer hidden.'); }
    this.pushHud();
  }

  endTurn() {
    if (!this.combat || this.turn !== 'hero' || this.over) return;
    this.turn = 'wait';
    this.walker.halt?.('turn');
    this.pushHud();
    this.after(0.15, () => this.nextTurn());
  }

  // nothing left to do this turn: move on without making the player press a key
  maybeAutoEnd() {
    if (!this.combat || this.turn !== 'hero') return;
    const tb = this.tb;
    const bonus = tb.bonus && this.cls.attacks.some((a) => a.cost === 'bonus' && !this.why(a));
    if (!tb.action && tb.attacks <= 0 && tb.move < 1 && !bonus) this.after(0.9, () => { if (this.turn === 'hero' && !this.walker.busy()) this.endTurn(); });
  }

  endCombat(how) {
    if (!this.combat) return;
    for (const m of this.mons.values()) { m.active = false; m.turned = 0; m.marked = false; m.noReact = false; }
    if (this.cls) for (const a of this.cls.attacks) if (a.perFight) this.uses[a.id] = a.perFight;
    this.combat = null; this.turn = null; this.tb = null;
    this.hidden = false; this.aimed = false;
    this.out.toast(how === 'won' ? 'The fight is over.' : 'You slip away.', how === 'won' ? 'gold' : '');
    this.log(how === 'won' ? 'The fight is over.' : 'You slip away from the fight.', 'good');
    this.pushHud();
  }

  // ---------- creatures ----------
  monsterTurn(m) {
    this.turn = 'mon'; this.turnName = `The ${m.name}`;
    m.turns++;
    m.unaware = false; m.reacted = false; m.noReact = false;
    this.pushHud();
    this.after(0.5, () => this.monsterAct(m));
  }

  monsterAct(m) {
    if (m.dead || this.over || this.dying || !this.combat) return this.nextTurn();
    const st = m.st, reach = st.reach || 1;
    let speed = st.speed;
    if (m.prone) {
      // standing up costs half its movement
      m.prone = false;
      this.world.creatureProne(m.id, false);
      speed = Math.floor(speed / 2);
      this.log(`The ${m.name} gets back up.`);
    }
    if (m.turned > 0) {
      m.turned--;
      const steps = this.fleeFrom(m, speed);
      this.log(steps.length ? `The ${m.name} flees from your holy symbol.` : `The ${m.name} cowers.`);
      if (!m.turned) this.log(`The ${m.name} is no longer turned.`, 'bad');
      return this.walkMonster(m, steps, () => this.after(0.2, () => this.nextTurn()));
    }
    const canMelee = () => this.distTo(m) <= reach && this.reachableFrom(m.i, m.j, m);
    const canShoot = (a) => !!a && this.distTo(m) <= a.range && this.sees(m);
    if (st.breath && m.turns % st.breath.every === 1 && canShoot(st.breath)) return this.breathe(m);
    if (canMelee()) return this.monAttack(m, st.melee);
    if (st.prefersRange && canShoot(st.ranged)) return this.monAttack(m, st.ranged);
    const steps = speed ? this.pathToward(m, reach).slice(0, speed) : [];
    this.walkMonster(m, steps, () => {
      if (this.over || this.dying) return;
      if (canMelee()) return this.monAttack(m, st.melee);
      if (canShoot(st.ranged)) return this.monAttack(m, st.ranged);
      this.log(steps.length ? `The ${m.name} closes in.` : `The ${m.name} holds its ground.`);
      this.after(0.3, () => this.nextTurn());
    });
  }
  walkMonster(m, steps, then) {
    if (!steps.length) return then();
    this.forget();
    [m.i, m.j] = steps[steps.length - 1];
    this.world.moveCreature(m.id, { i: m.i, j: m.j }, steps.map(([i, j]) => [lineX(i) + (m.w * CELL) / 2, this.world.standY(i, j, m.w, m.d), lineZ(j) + (m.d * CELL) / 2]));
    this.after((steps.length * CELL) / 16 + 0.2, then);
  }

  // may a creature of this size step from (i, j) one square in a direction? Diagonals need both
  // squares beside them open, like the hero's.
  canMove(m, i, j, di, dj, hi, hj) {
    if (di && dj) return this.canMove(m, i, j, di, 0, hi, hj) && this.canMove(m, i + di, j, 0, dj, hi, hj) && this.canMove(m, i, j, 0, dj, hi, hj) && this.canMove(m, i, j + dj, di, 0, hi, hj);
    const ni = i + di, nj = j + dj;
    const level = this.state.levelAt(ni, nj);
    for (let a = 0; a < m.w; a++) for (let b = 0; b < m.d; b++) {
      const ci = ni + a, cj = nj + b;
      if (!inGrid(ci, cj) || this.blocked[cj * GRID_W + ci] || (ci === hi && cj === hj)) return false;
      if (this.state.levelAt(ci, cj) !== level) return false;
      if (this.world.creatureInCell(ci, cj, m.id)) return false;
    }
    // a change of level needs stairs under the creature
    if (level !== this.state.levelAt(i, j) && !this.stairs[j * GRID_W + i] && !this.stairs[nj * GRID_W + ni]) return false;
    for (let a = 0; a < (di ? m.d : m.w); a++) {
      if (di > 0 && this.world.edgeBlocks('v', i + m.w, j + a)) return false;
      if (di < 0 && this.world.edgeBlocks('v', i, j + a)) return false;
      if (dj > 0 && this.world.edgeBlocks('h', i + a, j + m.d)) return false;
      if (dj < 0 && this.world.edgeBlocks('h', i + a, j)) return false;
    }
    return true;
  }

  // The shortest way to a square from which the creature can strike the hero, as a list of
  // squares. If there is none, the way to the square that gets it closest.
  pathToward(m, reach) {
    const [hi, hj] = this.heroCell();
    const key = (i, j) => j * GRID_W + i;
    const prev = new Map([[key(m.i, m.j), null]]);
    const open = [[m.i, m.j]];
    let best = open[0], bestD = this.footDist(m.i, m.j, m.w, m.d, hi, hj);
    for (let n = 0; n < open.length && n < 3000; n++) {
      const [i, j] = open[n];
      const dd = this.footDist(i, j, m.w, m.d, hi, hj);
      if (dd <= reach && this.reachableFrom(i, j, m)) { best = open[n]; break; }
      if (dd < bestD) { bestD = dd; best = open[n]; }
      for (const [di, dj] of DIRS) {
        const k = key(i + di, j + dj);
        if (prev.has(k) || !this.canMove(m, i, j, di, dj, hi, hj)) continue;
        prev.set(k, open[n]);
        open.push([i + di, j + dj]);
      }
    }
    const path = [];
    for (let c = best; c && prev.get(key(c[0], c[1])); c = prev.get(key(c[0], c[1]))) path.unshift(c);
    return path;
  }
  // a turned creature runs: the reachable square farthest from the hero within its speed
  fleeFrom(m, speed) {
    const [hi, hj] = this.heroCell();
    const key = (i, j) => j * GRID_W + i;
    const prev = new Map([[key(m.i, m.j), null]]);
    let ring = [[m.i, m.j]], best = ring[0], bestD = this.footDist(m.i, m.j, m.w, m.d, hi, hj);
    for (let s = 0; s < speed && ring.length; s++) {
      const next = [];
      for (const [i, j] of ring) for (const [di, dj] of DIRS) {
        const k = key(i + di, j + dj);
        if (prev.has(k) || !this.canMove(m, i, j, di, dj, hi, hj)) continue;
        prev.set(k, [i, j]);
        next.push([i + di, j + dj]);
        const d = this.footDist(i + di, j + dj, m.w, m.d, hi, hj);
        if (d > bestD) { bestD = d; best = [i + di, j + dj]; }
      }
      ring = next;
    }
    const path = [];
    for (let c = best; c && prev.get(key(c[0], c[1])); c = prev.get(key(c[0], c[1]))) path.unshift(c);
    return path;
  }

  // A creature attacks the hero. An opportunity attack (`opp`) is its reaction while the hero
  // walks away, and does not end its turn.
  monAttack(m, atk, opp = false) {
    const dis = (this.hidden && !opp) || (!!atk.range && this.distTo(m) <= 1);
    const r = attackRoll(atk.bonus, this.hero.ac, false, dis);
    let dmg = 0;
    const lines = [];
    if (r.hit) {
      const d = rollDice(atk.dmg, r.crit);
      dmg = d.total;
      lines.push(`${d.text} damage`);
      // the rogue's reaction: half the damage of one attack a round
      if (this.cls.uncanny && !this.reacted && !this.dying) {
        this.reacted = true;
        dmg = Math.floor(dmg / 2);
        lines.push(`Uncanny dodge: halved to ${dmg}`);
      }
    }
    this.world.creatureAttack(m.id);
    if (atk.range) this.out.fx('bolt', { from: this.pointOf(m, 0.8), to: this.heroPoint(), hue: BOLT[m.t] || 0xffffff, size: m.t === 'ogre' ? 0.5 : 0.26, speed: 50 });
    const roll = `${r.rolls.length > 1 ? `${r.rolls.join(' and ')}: ${r.nat}` : r.nat} ${signed(r.bonus)} = ${r.total} vs your AC ${r.ac}`;
    this.out.roll({ title: opp ? `The ${m.name} strikes as you pull away` : `The ${m.name} attacks`, die: r.nat, sub: roll + (dis ? ' (disadvantage)' : ''), outcome: r.crit ? 'Critical hit' : r.hit ? 'Hit' : 'Miss', tone: r.hit ? 'bad' : 'good', lines });
    this.log(r.hit ? `The ${m.name} ${atk.verb} for ${dmg}.` : `The ${m.name} misses you.`, r.hit ? 'bad' : '');
    if (dmg) this.hurt(dmg, `the ${m.name}`); else { this.out.sound('miss'); this.out.fx('miss', { at: this.heroPoint(1.1) }); }
    if (!opp) this.after(1.15, () => this.nextTurn());
  }

  breathe(m) {
    const b = m.st.breath;
    const r = saveRoll(this.cls.save, b.dc);
    const d = rollDice(b.dmg);
    const dmg = r.ok ? Math.floor(d.total / 2) : d.total;
    this.out.roll({ title: `The ${m.name} breathes fire`, die: r.nat, sub: `Your save: ${r.nat} ${signed(r.bonus)} = ${r.total} vs DC ${r.dc}`, outcome: r.ok ? 'Saved: half damage' : 'Failed', tone: 'bad', lines: [`${d.text}${r.ok ? ', halved' : ''}: ${dmg} damage`] });
    this.world.creatureAttack(m.id);
    this.out.fx('breath', { from: this.pointOf(m, 0.85), to: this.heroPoint() });
    this.log(`The ${m.name} ${b.verb} for ${dmg}.`, 'bad');
    this.out.sound('growl', true);
    this.hurt(dmg, `the ${m.name}'s fire`);
    this.after(1.3, () => this.nextTurn());
  }

  // The hero is about to step from one square to the next. Creatures whose reach the hero leaves
  // may strike (once a round each), unless the hero disengaged. Returns how long to wait.
  leaving(fi, fj, ti, tj) {
    if (!this.combat || this.disengaged || this.over || this.dying) return 0;
    let n = 0;
    for (const m of this.foes()) {
      if (m.reacted || m.noReact || m.turned) continue;
      const reach = m.st.reach || 1;
      const was = this.footDist(m.i, m.j, m.w, m.d, fi, fj) <= reach && this.reachableFrom(m.i, m.j, m, [fi, fj]);
      const will = this.footDist(m.i, m.j, m.w, m.d, ti, tj) <= reach;
      if (!was || will) continue;
      m.reacted = true;
      this.monAttack(m, m.st.melee, true);
      n++;
      if (this.dying) break;
    }
    return n ? 1.3 : 0;
  }

  // ---------- the hero ----------
  hurt(n, cause) {
    if (this.dying || this.over) return;
    this.hero.hp = Math.max(0, this.hero.hp - n);
    this.stats.taken += n;
    this.out.health(this.hero.hp, this.hero.max, this.peaceful, true);
    this.out.sound('hit');
    this.out.fx('hurt', { at: this.heroPoint(1.05), text: String(n) });
    this.world.heroHit();
    if (this.hero.hp <= 0) {
      this.dying = true;
      this.queue = [];
      this.walker.halt?.('down');
      this.world.heroDown(true);
      this.out.toast('You fall.', 'danger');
      this.after(1.6, () => this.finish('fell', cause));
    }
  }

  heal(d, label) {
    const before = this.hero.hp;
    this.hero.hp = Math.min(this.hero.max, this.hero.hp + d.total);
    this.out.health(this.hero.hp, this.hero.max, this.peaceful);
    this.out.roll({ title: label, die: null, sub: d.text, outcome: `+${this.hero.hp - before} health`, tone: 'good', lines: [] });
    this.out.sound('heal');
    this.out.fx('heal', { at: this.heroPoint(1.05), text: `+${this.hero.hp - before}` });
    this.log(`${label}: +${this.hero.hp - before} health.`, 'good');
  }

  // things that take the hero's action during a fight (opening a chest, drinking a potion)
  canAct() {
    if (this.over || this.dying) return false;
    if (!this.combat) return performance.now() >= this.readyAt;
    if (this.turn !== 'hero') { this.out.toast('It is not your turn.'); return false; }
    if (!this.tb.action) { this.out.toast('You have used your action. Press Enter to end your turn.'); return false; }
    return true;
  }
  spendAction() {
    this.readyAt = performance.now() + 450;
    if (this.combat) { this.tb.action = false; this.tb.attacks = 0; }
  }
  // what using an attack or feature costs
  spend(a) {
    this.readyAt = performance.now() + 350;
    if (a.uses || a.perFight) this.uses[a.id]--;
    if (!this.combat) return;
    const tb = this.tb;
    if (a.cost === 'attack') {
      // the first attack takes the action; Extra Attack leaves more to make this turn
      if (tb.attacks > 0) tb.attacks--;
      else { tb.action = false; tb.attacks = this.cls.extraAttack - 1; }
      if (a.loading) tb.attacks = 0; // a heavy crossbow shoots once, whatever else you could do
    } else if (a.cost === 'action') { tb.action = false; tb.attacks = 0; } else if (a.cost === 'bonus') tb.bonus = false;
  }
  afterAction() {
    this.pushHud();
    if (!this.combat) return;
    if (!this.foes().length) { this.after(0.9, () => { if (!this.foes().length) this.endCombat('won'); else this.pushHud(); }); return; }
    this.maybeAutoEnd();
  }

  // the fight starts with the hero's own move
  engage(list) {
    if (this.peaceful) { this.peaceful = false; this.out.health(this.hero.hp, this.hero.max, false); }
    if (!this.combat) this.startCombat(this.pack(list), true);
    else { const fresh = list.filter((m) => !m.active); if (fresh.length) this.join(fresh); }
  }

  // Use an attack or feature. `t` is { mon } for a creature or { cell: [i, j] } for a square.
  perform(a, t = {}) {
    if (!a) return false;
    const why = this.why(a);
    if (why) { this.out.toast(why); return false; }
    const ok = this.use1(a, t);
    // a fireball, a bonus attack or the last use of something: back to the usual attack
    if (ok && a.id === this.selected && (a.kind === 'area' || a.cost === 'bonus' || ((a.uses || a.perFight) && !this.uses[a.id]))) {
      this.selected = this.cls.attacks[0].id;
      this.pushHud();
    }
    return ok;
  }
  use1(a, t) {
    switch (a.kind) {
      case 'weapon': case 'spell': return this.strike(a, t.mon);
      case 'save': return this.sacredFlame(a, t.mon);
      case 'missile': return this.missiles(a, t.mon);
      case 'area': return this.fireball(a, t.cell || (t.mon ? [t.mon.i + (t.mon.w >> 1), t.mon.j + (t.mon.d >> 1)] : null));
      case 'shove': return this.shove(a, t.mon);
      case 'turn': return this.turnUndead(a);
      case 'heal':
        this.spend(a);
        this.heal(rollDice(a.heal), a.name);
        this.afterAction();
        return true;
      case 'surge':
        this.spend(a);
        this.tb.action = true; this.tb.attacks = 0;
        this.out.toast('Action surge: you can take another action.', 'gold');
        this.log('Action surge: another action this turn.', 'good');
        this.pushHud();
        return true;
      case 'dash':
        this.spend(a);
        this.tb.move += this.cls.speed;
        this.log(`You dash: ${this.cls.speed * CELL} ft more this turn.`, 'good');
        this.pushHud();
        return true;
      case 'disengage':
        this.spend(a);
        this.disengaged = true;
        this.log('You disengage: no opportunity attacks this turn.', 'good');
        this.pushHud();
        return true;
      case 'hide': {
        this.spend(a);
        const dc = Math.max(10, ...this.foes().map((m) => m.st.per || 10));
        const r = saveRoll(a.bonus, dc);
        this.out.roll({ title: 'You try to hide', die: r.nat, sub: `Stealth ${r.nat} ${signed(r.bonus)} = ${r.total} vs their Perception ${dc}`, outcome: r.ok ? 'Hidden: your next attack has advantage' : 'They still see you', tone: r.ok ? 'good' : 'bad', lines: [] });
        if (r.ok) this.hidden = true;
        this.log(r.ok ? 'You slip out of sight.' : 'You fail to hide.', r.ok ? 'good' : '');
        this.afterAction();
        return true;
      }
      case 'aim':
        this.spend(a);
        this.aimed = true;
        this.tb.move = 0;
        this.log('You take steady aim: advantage on your next attack.', 'good');
        this.afterAction();
        return true;
      default: return false;
    }
  }

  // shared ending of an attack on one creature: the roll, the effects, the damage
  showStrike(a, m, title, r, lines, total, note) {
    const dice = r.rolls.length > 1 ? `${r.rolls.join(' and ')}: ${r.nat}` : `${r.nat}`;
    const how = r.adv === 'adv' ? ' (advantage)' : r.adv === 'dis' ? ' (disadvantage)' : '';
    this.out.roll({ title, die: r.nat, sub: `${dice} ${signed(r.bonus)} = ${r.total} vs AC ${r.ac}${how}`, outcome: r.crit ? 'Critical hit' : r.hit ? 'Hit' : 'Miss', tone: r.hit ? 'good' : 'bad', lines });
    this.world.faceHero(...this.centre(m));
    this.world.heroAttack();
    if (a.range > 1 || a.fx === 'fire') {
      this.out.fx('bolt', { from: this.heroPoint(0.7), to: this.pointOf(m), hue: HUE[a.fx] || 0xffffff, size: a.fx === 'arrow' ? 0.14 : 0.26, speed: a.fx === 'arrow' ? 90 : 60 });
      this.out.sound(a.kind === 'spell' ? 'cast' : 'miss');
    } else this.out.sound(r.hit ? 'hit' : 'miss');
    if (a.fx === 'spark' && r.hit) this.out.fx('zap', { at: this.pointOf(m, 0.6) });
    this.out.fx(r.hit ? 'hit' : 'miss', { at: this.pointOf(m, 1.08), burst: this.pointOf(m), text: String(total), crit: r.crit });
    this.log(r.hit ? `You hit the ${m.name} for ${total}${note ? ` (${note})` : ''}.` : `You miss the ${m.name}.`, r.hit ? 'good' : '');
    if (r.hit && total) this.damage(m, total);
    else if (r.hit && note) this.out.toast(`The ${m.name} is ${note}.`);
  }

  // an attack roll with a weapon or a spell
  strike(a, m) {
    if (!m || m.dead) return false;
    const far = this.rangeWhy(a, m);
    if (far) { this.out.toast(far); return false; }
    this.engage([m]);
    if (this.why(a)) { this.out.toast(this.why(a)); return false; }
    this.spend(a);
    const e = this.edge(a, m);
    const r = attackRoll(a.bonus, m.st.ac, e.adv.length > 0, e.dis.length > 0);
    // attacking gives you away; steady aim and a guiding bolt are spent by the roll
    this.hidden = false; this.aimed = false;
    if (m.marked) m.marked = false;
    if (a.light) this.tb && (this.tb.light = true);
    const lines = [];
    let total = 0, note = '';
    if (r.hit) {
      const d = rollDice(a.dmg, r.crit);
      total = d.total;
      const parts = [d.text];
      // sneak attack: once a turn, with advantage, with a finesse or ranged weapon
      if (this.cls.sneak && !this.sneakUsed && r.adv === 'adv' && a.kind === 'weapon') {
        this.sneakUsed = true;
        const s = rollDice(this.cls.sneak, r.crit);
        total += s.total;
        parts.push(`sneak attack ${s.text}`);
      }
      const adj = adjustDamage(total, a.type, m.st, a.kind === 'weapon');
      note = adj.note;
      total = adj.n;
      lines.push(...parts.map((p, k) => (k === 0 && parts.length === 1 ? `${p} damage` : p)));
      if (parts.length > 1) lines.push(`${total} damage`);
      if (note) lines.push(cap(note));
      if (r.crit) this.stats.crits++;
      if (a.noReact) m.noReact = true;
      if (a.mark) m.marked = true;
    }
    this.showStrike(a, m, `You ${a.verb} the ${m.name}`, r, lines, total, note);
    if (r.hit && a.noReact && !m.dead) this.log(`The ${m.name} cannot strike back as you leave until its next turn.`);
    if (r.hit && a.mark && !m.dead) this.log(`The ${m.name} glows: your next attack on it has advantage.`);
    this.afterAction();
    return true;
  }

  // the cleric's sacred flame: the creature dodges with a Dexterity save, or burns
  sacredFlame(a, m) {
    if (!m || m.dead) return false;
    const far = this.rangeWhy(a, m);
    if (far) { this.out.toast(far); return false; }
    this.engage([m]);
    this.spend(a);
    const r = saveRoll(m.st.init, a.dc);
    let total = 0, note = '';
    const lines = [];
    if (!r.ok) {
      const d = rollDice(a.dmg);
      const adj = adjustDamage(d.total, a.type, m.st);
      total = adj.n; note = adj.note;
      lines.push(`${d.text} ${a.type}`);
      if (note) lines.push(cap(note));
    }
    this.out.roll({ title: `Sacred flame falls on the ${m.name}`, die: r.nat, sub: `Its Dex save: ${r.nat} ${signed(r.bonus)} = ${r.total} vs DC ${r.dc}`, outcome: r.ok ? 'It dodges the flame' : `${total} damage`, tone: r.ok ? 'bad' : 'good', lines });
    this.world.faceHero(...this.centre(m));
    this.world.heroAttack();
    this.out.sound('cast');
    this.out.fx('flame', { at: this.pointOf(m, 0.5) });
    this.out.fx(r.ok ? 'miss' : 'hit', { at: this.pointOf(m, 1.08), burst: this.pointOf(m), text: String(total), crit: false });
    this.log(r.ok ? `The ${m.name} dodges the sacred flame.` : `Sacred flame burns the ${m.name} for ${total}.`, r.ok ? '' : 'good');
    if (total) this.damage(m, total);
    this.afterAction();
    return true;
  }

  // the wizard's magic missile: three darts that never miss, all at one creature
  missiles(a, m) {
    if (!m || m.dead) return false;
    const far = this.rangeWhy(a, m);
    if (far) { this.out.toast(far); return false; }
    this.engage([m]);
    this.spend(a);
    const darts = [];
    for (let k = 0; k < a.darts; k++) darts.push(rollDice(a.dmg).total);
    const adj = adjustDamage(darts.reduce((s, v) => s + v, 0), a.type, m.st);
    this.out.roll({ title: `Magic missile strikes the ${m.name}`, die: null, sub: `${a.darts} darts that never miss: ${darts.join(' + ')}`, outcome: `${adj.n} damage`, tone: 'good', lines: adj.note ? [cap(adj.note)] : [] });
    this.world.faceHero(...this.centre(m));
    this.world.heroAttack();
    this.out.sound('cast');
    this.out.fx('missiles', { from: this.heroPoint(0.7), to: this.pointOf(m) });
    this.out.fx('hit', { at: this.pointOf(m, 1.08), burst: this.pointOf(m), text: String(adj.n), crit: false });
    this.log(`Magic missile hits the ${m.name} for ${adj.n}.`, 'good');
    if (adj.n) this.damage(m, adj.n);
    this.afterAction();
    return true;
  }

  // the squares a burst at (ci, cj) reaches: within `r` squares, and not round a wall
  blast(ci, cj, r) {
    const out = [];
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      const i = ci + di, j = cj + dj;
      if (!inGrid(i, j) || di * di + dj * dj > r * r + 0.5) continue;
      if (this.world.segmentBlocked(cellX(ci), cellZ(cj), cellX(i), cellZ(j), false)) continue;
      out.push([i, j]);
    }
    return out;
  }
  // why a fireball cannot burst at this square ('' when it can)
  areaWhy(a, cell) {
    if (!cell) return 'Click a square or a creature to aim it.';
    const [hi, hj] = this.heroCell();
    if (Math.max(Math.abs(cell[0] - hi), Math.abs(cell[1] - hj)) > a.range) return 'That is too far away.';
    if (this.world.segmentBlocked(this.walker.pos.x, this.walker.pos.z, cellX(cell[0]), cellZ(cell[1]), true)) return 'You have no clear line to that square.';
    return '';
  }

  // the wizard's fireball: everything in the burst rolls a Dexterity save, for half on a success
  fireball(a, cell) {
    const why = this.areaWhy(a, cell);
    if (why) { this.out.toast(why); return false; }
    const area = this.blast(cell[0], cell[1], a.radius);
    const inArea = new Set(area.map(([i, j]) => j * GRID_W + i));
    const caught = [...this.mons.values()].filter((m) => {
      if (m.dead) return false;
      for (let x = 0; x < m.w; x++) for (let y = 0; y < m.d; y++) if (inArea.has((m.j + y) * GRID_W + m.i + x)) return true;
      return false;
    });
    const [hi, hj] = this.heroCell();
    const me = inArea.has(hj * GRID_W + hi);
    if (caught.length) this.engage(caught);
    this.spend(a);
    const d = rollDice(a.dmg);
    const at = [cellX(cell[0]), this.world.walkY(cell[0], cell[1]) + 2, cellZ(cell[1])];
    this.world.faceHero(at[0], at[2]);
    this.world.heroAttack();
    this.out.sound('cast');
    this.out.fx('fireball', { from: this.heroPoint(0.7), to: at, radius: a.radius * CELL });
    const lines = [];
    const results = caught.map((m) => {
      const r = saveRoll(m.st.init, a.dc);
      const adj = adjustDamage(r.ok ? Math.floor(d.total / 2) : d.total, a.type, m.st);
      lines.push(`The ${m.name}: ${r.ok ? 'saved' : 'failed'}, ${adj.n}${adj.note ? ` (${adj.note})` : ''}`);
      return { m, n: adj.n };
    });
    let mine = null;
    if (me) {
      const r = saveRoll(this.cls.save, a.dc);
      mine = r.ok ? Math.floor(d.total / 2) : d.total;
      lines.push(`You: ${r.ok ? 'saved' : 'failed'}, ${mine}`);
    }
    this.out.roll({ title: 'Fireball', die: null, sub: `${d.text} fire · Dex save DC ${a.dc} for half`, outcome: caught.length ? `${caught.length} caught in the blast` : 'It catches nothing', tone: caught.length ? 'good' : 'bad', lines: lines.slice(0, 5) });
    this.log(caught.length ? `Fireball: ${results.map((x) => `${x.m.name} ${x.n}`).join(', ')}.` : 'Fireball: nothing caught.', caught.length ? 'good' : '');
    this.after(0.35, () => {
      for (const { m, n } of results) {
        this.out.fx('hit', { at: this.pointOf(m, 1.08), burst: this.pointOf(m), text: String(n), crit: false });
        if (n) this.damage(m, n);
      }
      if (mine) this.hurt(mine, 'your own fireball');
      this.afterAction();
    });
    this.pushHud();
    return true;
  }

  // the fighter's shove: Athletics against the creature's Athletics or Acrobatics; it falls prone
  shove(a, m) {
    if (!m || m.dead) return false;
    const far = this.rangeWhy(a, m);
    if (far) { this.out.toast(far); return false; }
    if (m.st.noProne) { this.out.toast(`The ${m.name} cannot be knocked down.`); return false; }
    if (m.prone) { this.out.toast(`The ${m.name} is already prone.`); return false; }
    this.engage([m]);
    this.spend(a);
    const mine = d20(), theirs = d20();
    const tb = Math.max(m.st.str || 0, m.st.init);
    const win = mine + a.bonus > theirs + tb;
    this.out.roll({ title: `You shove the ${m.name}`, die: mine, sub: `Athletics ${mine} ${signed(a.bonus)} = ${mine + a.bonus} vs its ${theirs} ${signed(tb)} = ${theirs + tb}`, outcome: win ? 'Knocked prone' : 'It keeps its feet', tone: win ? 'good' : 'bad', lines: win ? ['Melee attacks on it have advantage'] : [] });
    this.world.faceHero(...this.centre(m));
    this.world.heroAttack();
    this.out.sound(win ? 'hit' : 'miss');
    if (win) { m.prone = true; this.world.creatureProne(m.id, true); }
    this.log(win ? `You knock the ${m.name} down.` : `The ${m.name} keeps its feet.`, win ? 'good' : '');
    this.afterAction();
    return true;
  }

  // the cleric's Turn Undead: undead within 30 ft that fail a Wisdom save flee, the weakest crumble
  turnUndead(a) {
    const list = [...this.mons.values()].filter((m) => !m.dead && m.st.undead && this.distTo(m) <= a.range && this.sees(m));
    if (!list.length) { this.out.toast(`No undead within ${a.range * CELL} ft.`); return false; }
    this.engage(list);
    this.spend(a);
    const lines = [];
    const doomed = [];
    for (const m of list) {
      const r = saveRoll(m.st.wis || 0, a.dc);
      if (r.ok) lines.push(`The ${m.name}: ${r.total}, resists`);
      else if (m.st.weak) { lines.push(`The ${m.name}: ${r.total}, destroyed`); doomed.push(m); } else { m.turned = 10; lines.push(`The ${m.name}: ${r.total}, turned`); }
    }
    this.out.roll({ title: 'You present your holy symbol', die: null, sub: `Undead within ${a.range * CELL} ft · Wis save DC ${a.dc}`, outcome: `${list.length - lines.filter((l) => l.endsWith('resists')).length} of ${list.length} affected`, tone: 'good', lines: lines.slice(0, 5) });
    this.world.heroAttack();
    this.out.sound('cast');
    this.out.fx('turn', { at: this.heroPoint(0.5), radius: a.range * CELL });
    this.log(`Turn undead: ${lines.join('; ')}.`, 'good');
    this.after(0.3, () => {
      for (const m of doomed) this.damage(m, m.hp);
      this.afterAction();
    });
    this.pushHud();
    return true;
  }

  damage(m, n) {
    const res = this.world.damageCreature(m.id, n, m.st.hp);
    m.hp = res.hp;
    this.stats.dealt += n;
    if (!res.defeated) return;
    m.dead = true;
    m.prone = false;
    this.out.fx('death', { at: this.pointOf(m, 0.5) });
    this.out.sound('death');
    this.stats.defeated++;
    const xp = byId[m.t].xp || 0;
    this.xp += xp;
    this.out.purse(this.gold, this.xp, this.keys);
    this.out.toast(`The ${m.name} falls. +${xp.toLocaleString()} XP`, 'gold');
    this.log(`The ${m.name} falls.`, 'good');
  }

  // ---------- things the hero uses (walk.js brings the hero next to them first) ----------
  use(t) {
    if (this.over || this.dying) return;
    const it = t.ref && t.ref.t ? byId[t.ref.t] : null;
    if (t.kind === 'key') { this.takeKey(t.ref); return; }
    if (t.kind === 'exit') {
      if (!this.cls) { this.out.toast('A run ends here when you play as a hero.'); return; }
      if (this.combat) { this.out.toast('Finish the fight first.'); return; }
      this.finish('escaped');
      return;
    }
    if (t.kind === 'heal') {
      if (this.combat) { this.out.toast('Not while you are fighting.'); return; }
      const hurt = this.hero.hp < this.hero.max;
      let spent = false;
      if (this.cls) for (const a of this.cls.attacks) if (a.uses && this.uses[a.id] < a.uses) { spent = true; this.uses[a.id] = a.uses; }
      this.hero.hp = this.hero.max;
      this.out.health(this.hero.hp, this.hero.max, this.peaceful);
      this.out.toast(hurt || spent ? 'Cool water. You rest, and feel restored.' : 'Cool water. You were already in good health.');
      this.pushHud();
      return;
    }
    if (t.kind === 'trap') { this.disarm(t.ref); return; }
    // the rest take the hero's action during a fight
    if (this.combat && !this.canAct()) return;
    if (t.kind === 'potion') {
      if (this.world.consumed.has(t.ref.id)) return;
      this.world.consume(t.ref.id);
      this.stats.potions++;
      this.out.sound('coins');
      this.heal(rollDice(POTION), 'You drink a potion');
    } else if (t.kind === 'chest') {
      if (!this.world.openChest(t.ref.id)) return;
      if (it.interact === 'mimic') {
        this.out.toast('The chest bares its teeth. It was a mimic!', 'danger');
        this.out.sound('growl', false);
        if (this.cls) { const d = rollDice(MIMIC_BITE); this.log(`The mimic bites you for ${d.total}.`, 'bad'); this.hurt(d.total, 'a mimic'); }
      } else {
        this.gold += it.gp || 0;
        this.stats.chests++;
        this.out.purse(this.gold, this.xp, this.keys);
        this.out.sound('coins');
        this.out.fx('gold', { at: this.spot(t.ref, 1.6) });
        this.out.toast(`You found ${(it.gp || 0).toLocaleString()} gp.`, 'gold');
      }
    }
    this.spendAction();
    this.afterAction();
  }

  takeKey(ob) {
    if (this.world.consumed.has(ob.id)) return;
    this.world.consume(ob.id);
    this.keys++;
    this.out.purse(this.gold, this.xp, this.keys);
    this.out.sound('key');
    this.out.fx('gold', { at: this.spot(ob, 1.2) });
    this.out.toast('You pick up a key.', 'gold');
    this.pushHud();
  }

  // may this door be opened now? A locked one takes a key, or a rogue's one try at the lock.
  tryDoor(k, it) {
    if (!it.locked || !this.cls || this.world.unlocked.has(k)) return true;
    if (this.keys > 0) {
      this.keys--;
      this.world.unlocked.add(k);
      this.stats.doors++;
      this.out.purse(this.gold, this.xp, this.keys);
      this.out.toast('The key turns. The door is unlocked.', 'gold');
      this.pushHud();
      return true;
    }
    if (this.cls.lockpick !== null && !this.pickTried.has(k)) {
      this.pickTried.add(k);
      const r = saveRoll(this.cls.lockpick, 14);
      this.out.roll({ title: 'You work at the lock', die: r.nat, sub: `${r.nat} ${signed(r.bonus)} = ${r.total} vs DC ${r.dc}`, outcome: r.ok ? 'The lock opens' : 'The lock holds', tone: r.ok ? 'good' : 'bad', lines: [] });
      if (r.ok) { this.world.unlocked.add(k); this.stats.doors++; return true; }
      this.out.toast('The lock holds. You need a key.');
      this.out.sound('locked');
      return false;
    }
    this.out.sound('locked');
    this.out.toast(this.cls.lockpick !== null ? 'You could not pick this lock. You need a key.' : 'Locked. You need a key.');
    return false;
  }

  // ---------- traps ----------
  trapLive(ob) {
    const tr = byId[ob.t].trap;
    return !!tr && !!this.cls && !this.safe.has(ob.id) && !(tr.once && this.world.sprung.has(ob.id));
  }

  trigger(ob) {
    if (!this.trapLive(ob)) return;
    const tr = byId[ob.t].trap;
    this.world.springTrap(ob.id);
    this.stats.trapsSprung++;
    this.out.sound('trap');
    this.out.fx('trap', { t: ob.t, at: this.spot(ob, 0.2) });
    const r = saveRoll(this.cls.save, tr.dc);
    const d = rollDice(tr.dmg);
    const dmg = r.ok ? (tr.half ? Math.floor(d.total / 2) : 0) : d.total;
    this.out.roll({ title: `${tr.what}!`, die: r.nat, sub: `Your save: ${r.nat} ${signed(r.bonus)} = ${r.total} vs DC ${r.dc}`, outcome: r.ok ? (tr.half ? 'Saved: half damage' : 'Saved: no damage') : 'Failed', tone: r.ok && !dmg ? 'good' : 'bad', lines: dmg ? [`${d.text}${r.ok ? ', halved' : ''}: ${dmg} damage`] : [] });
    this.log(dmg ? `${tr.what}: ${dmg} damage.` : `${tr.what}, and you dodge.`, dmg ? 'bad' : 'good');
    if (dmg) this.hurt(dmg, `a ${byId[ob.t].name.toLowerCase()}`); else this.out.sound('miss');
  }

  disarm(ob) {
    if (!this.trapLive(ob)) return;
    if (this.combat && !this.canAct()) return;
    if (!this.combat && performance.now() < this.readyAt) return;
    this.spendAction();
    const r = saveRoll(this.cls.lockpick !== null ? this.cls.lockpick : 1, 12);
    this.out.roll({ title: `You work on the ${byId[ob.t].name.toLowerCase()}`, die: r.nat, sub: `${r.nat} ${signed(r.bonus)} = ${r.total} vs DC ${r.dc}`, outcome: r.ok ? 'Disarmed' : 'It goes off', tone: r.ok ? 'good' : 'bad', lines: [] });
    if (r.ok) {
      this.safe.add(ob.id);
      this.world.springTrap(ob.id, true);
      this.stats.trapsDisarmed++;
      this.log(`You disarm the ${byId[ob.t].name.toLowerCase()}.`, 'good');
      this.afterAction();
    } else {
      this.after(0.9, () => { this.trigger(ob); this.afterAction(); });
    }
  }

  // ---------- movement, as the walker reports it ----------
  // may the hero walk into the square (i, j) now?
  canStep(i, j) {
    if (this.over || this.dying) return false;
    if (!this.combat) return true;
    if (this.turn === 'hero' && this.tb.move >= this.stepCost(i, j)) return true;
    if (this.turn === 'hero' && performance.now() > this.hintAt) {
      this.hintAt = performance.now() + 3000;
      this.out.toast('No movement left. Press Enter to end your turn.');
    }
    return false;
  }
  // the hero walked into square (i, j)
  stepped(i, j) {
    this.forget();
    if (this.combat && this.turn === 'hero') {
      this.tb.move = Math.max(0, this.tb.move - this.stepCost(i, j));
      this.tb.moved = true;
    }
    this.standOn(i, j);
  }
  // the walk is over: show what is left of the turn
  arrived() { this.pushHud(); this.maybeAutoEnd(); }
  landed(i, j, drop) {
    const n = this.cls ? fallDice(drop + 0.01) : 0;
    if (!n) return;
    const d = rollDice(`${n}d6`);
    this.out.roll({ title: `You drop ${Math.round(drop)} ft`, die: null, sub: 'One d6 for every 10 ft', outcome: `${d.total} damage`, tone: 'bad', lines: [d.text] });
    this.log(`You drop ${Math.round(drop)} ft and take ${d.total}.`, 'bad');
    this.hurt(d.total, 'a fall');
  }
  standOn(i, j) {
    for (const ob of this.state.objectsAt(i, j)) {
      const it = byId[ob.t];
      if (it.key) this.takeKey(ob);
      if (it.trap) this.trigger(ob);
    }
  }

  togglePeaceful() {
    if (!this.cls) return;
    this.peaceful = !this.peaceful;
    if (this.peaceful && this.combat) this.endCombat('fled');
    this.out.toast(this.peaceful ? 'Peaceful: creatures will not attack.' : 'Creatures fight back again.');
    this.out.health(this.hero.hp, this.hero.max, this.peaceful);
  }

  // ---------- the end ----------
  finish(result, cause = '') {
    if (this.over) return;
    this.over = true;
    this.world.clearMarks();
    this.out.sound(result === 'escaped' ? 'win' : 'lose');
    this.out.end({
      result, cause, cls: this.cls ? this.cls.name : '', classId: this.classId, name: this.state.data.name,
      seconds: Math.round((performance.now() - this.t0) / 1000),
      gold: this.gold, goldTotal: this.totals.gold, xp: this.xp, foesTotal: this.totals.foes, chestsTotal: this.totals.chests,
      hp: this.hero.hp, max: this.hero.max, ...this.stats,
    });
  }
}
