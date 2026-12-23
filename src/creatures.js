import * as THREE from 'three';
import { G, add, SP, CO, TO, CY, dyn, noShadow } from './geom.js';
import { flame } from './models.js';
import { LOFT, RB, ROBE, SHEET, BLADE, shape, paint, mix, hue, shade } from './sculpt.js';

// The creatures, sculpted from the shapes in sculpt.js: limbs and trunks are smooth skins drawn over
// a few cross-sections, and every colour is painted on the vertices, so a figure is two or three
// draw calls however many parts it has. Every creature faces +z and is one moving group
// (`creature`), which turns to watch the walker; inside it the weapon arm is a second moving part
// (`arm`), swung when the creature attacks.
const PI = Math.PI;
// the upper part of a ball: helmets, shoulder plates
export const DOME = (r, part = 0.5, seg = 14) => new THREE.SphereGeometry(r, seg, 6, 0, PI * 2, 0, PI * part);
const dark = (c, k = 0.35) => mix(hue(c), 0x000000, k);
const light = (c, k = 0.2) => mix(hue(c), 0xffffff, k);
// a little unevenness, so large areas of skin and hide are not one flat colour
const mottle = (c, k = 0.16, s = 3) => (v) => mix(hue(c), 0x000000, k * (0.5 + 0.5 * Math.sin(v.x * s * 1.7 + v.y * s) * Math.sin(v.y * s * 1.3 - v.z * s * 1.9 + 1)));

export function creature() {
  const g = G();
  const body = dyn(G(), { creature: true });
  g.add(body);
  return [g, body];
}

// ---------- hands, feet, arms, legs ----------
// A closed hand round a grip that runs along z, or an open one with its fingers hanging along -y.
function handShape(hand, r, c, side, open, claws) {
  if (open) {
    paint(hand, LOFT([[0, r * 0.7, 0, r * 0.42, r * 0.5], [0, 0, 0, r * 0.4, r * 0.82], [0, -r * 0.9, r * 0.05, r * 0.3, r * 0.8], [0, -r * 1.1, r * 0.05, r * 0.2, r * 0.6]], 8, 1), c);
    for (let k = 0; k < 4; k++) {
      const z = (k - 1.5) * r * 0.44, l = r * (k === 0 || k === 3 ? 1.1 : 1.35), q = r * 0.2;
      paint(hand, LOFT([[0, -r * 0.9, z, q], [-side * r * 0.12, -r * 0.9 - l * 0.55, z * 1.15, q * 0.95], [-side * r * 0.45, -r * 0.9 - l, z * 1.2, q * 0.6]], 5, 1), c);
      if (claws) paint(hand, CO(q * 0.75, r * 0.6, 4), claws, -side * r * 0.62, -r * 1.1 - l, z * 1.2, 0, 0, PI - side * 0.5);
    }
    paint(hand, LOFT([[0, -r * 0.1, r * 0.6, r * 0.24], [-side * r * 0.2, -r * 0.6, r * 1.1, r * 0.22], [-side * r * 0.35, -r * 1.05, r * 1.2, r * 0.13]], 5, 1), c);
    return;
  }
  const grip = G(); // turned to follow what it holds, in hold()
  paint(grip, RB(r * 0.75, r * 1.35, r * 1.7, r * 0.3), c, side * r * 0.45, 0, 0);
  for (let k = 0; k < 4; k++) paint(grip, new THREE.TorusGeometry(r * 0.58, r * 0.25, 5, 7, PI * 1.25), c, 0, 0, (k - 1.5) * r * 0.44, 0, 0, side > 0 ? PI * 0.4 : -PI * 0.65);
  paint(grip, LOFT([[side * r * 0.3, r * 0.5, r * 0.7, r * 0.26], [-side * r * 0.2, r * 0.72, r * 0.85, r * 0.24], [-side * r * 0.62, r * 0.45, r * 0.7, r * 0.17]], 5, 1), c);
  hand.add(grip);
  hand.userData.grip = grip;
}

// An arm hanging from a shoulder at (x, y): upper arm, elbow, forearm, hand. `up` swings the whole
// arm forward (negative) from the shoulder, `bend` folds the elbow. Returns { root, hand }; things
// held go into `hand`, whose +z points along the knuckles (up and forward for a raised arm).
// `cuff` colours the upper arm, `lower` the forearm; `wide` is a sleeve that hangs open at the wrist.
export function arm(parent, { x, y, z = 0, len, r, skin, cuff = skin, lower = cuff, glove = skin, up = 0, bend = -0.3, out = 0.1, wide = null, open = false, bones = false, claws = null }) {
  const root = G(), s = Math.sign(x) || 1, h = len / 2;
  root.position.set(x, y, z);
  const fore = G();
  fore.position.set(0, -h, 0);
  fore.rotation.x = bend;
  const hand = G();
  hand.position.set(0, -h - r * 0.35, 0);
  if (bones) {
    paint(root, BONE(h, r), 'bone');
    for (const q of [-1, 1]) paint(fore, BONE(h, r * 0.62), 'bone', q * r * 0.6, 0, 0);
  } else {
    paint(root, LOFT([[-s * r * 0.5, r * 0.75, 0, r * 0.75], [0, r * 0.35, 0, r * 1.25, r * 1.25], [0, -h * 0.25, 0, r * 1.2, r * 1.22], [0, -h * 0.6, r * 0.08, r * 0.98, r * 1.05], [0, -h * 0.95, 0, r * 0.76, r * 0.8], [0, -h * 1.06, 0, r * 0.6]], 9), cuff);
    paint(fore, LOFT([[0, r * 0.45, 0, r * 0.6], [0, 0, -r * 0.05, r * 0.82], [0, -h * 0.28, 0, r * 0.95, r * 0.9], [0, -h * 0.7, 0, r * 0.68], [0, -h * 0.98, 0, r * 0.52]], 9), lower);
    if (wide) {
      const folds = (v) => mix(hue(wide), 0x000000, 0.3 * v.t);
      const sl = shape(LOFT([[0, r * 0.5, 0, r * 1.0], [0, -h * 0.3, 0, r * 1.15, r * 1.2], [0, -h * 0.75, -r * 0.5, r * 1.35, r * 1.8], [0, -h * 1.0, -r * 0.8, r * 1.5, r * 2.3], [0, -h * 0.9, -r * 0.6, r * 1.1, r * 1.7]], 12), () => {});
      paint(fore, sl, folds);
    }
  }
  handShape(hand, bones ? r * 1.5 : r * 0.95, bones ? 'bone' : glove, s, open, claws);
  fore.add(hand);
  root.add(fore);
  root.rotation.set(up, 0, s * out); // out: away from the body
  parent.add(root);
  return { root, hand };
}

// a long bone hanging from the origin, with a knuckle at each end
export function BONE(len, r) {
  return LOFT([[0, r * 0.9, 0, r * 0.7], [0, r * 0.2, 0, r * 1.75, r * 1.3], [0, -len * 0.14, 0, r * 0.95], [0, -len * 0.5, 0, r * 0.75], [0, -len * 0.86, 0, r * 0.95], [0, -len * 0.98, 0, r * 1.7, r * 1.3], [0, -len, 0, r * 0.9]], 7, 1);
}

// a boot (or a bare foot with toes) under the ankle at (x, z), pointing along +z
function foot(b, x, z, r, s, c, bare, claws) {
  const f = G();
  f.position.set(x, 0, z);
  f.rotation.y = s * 0.2;
  const h = r * 0.62;
  if (bare) {
    paint(f, LOFT([[0, h * 0.9, -r * 0.95, r * 0.42, h * 0.7], [0, h, -r * 0.3, r * 0.68, h], [0, h * 0.72, r * 0.9, r * 0.84, h * 0.7], [0, h * 0.5, r * 1.6, r * 0.8, h * 0.45]], 9, 1), c);
    for (let k = 0; k < 4; k++) {
      const tx = (k - 1.5) * r * 0.42;
      paint(f, SP(r * 0.27, 7, 5), c, tx, h * 0.45, r * (1.75 - Math.abs(k - 1.2) * 0.12)).scale.z = 1.4;
      if (claws) paint(f, CO(r * 0.13, r * 0.5, 4), claws, tx, h * 0.42, r * (2.2 - Math.abs(k - 1.2) * 0.12), PI / 2 + 0.25, 0, 0);
    }
  } else {
    paint(f, LOFT([[0, h * 0.95, -r * 1.0, r * 0.5, h * 0.85, 0.5], [0, h * 1.05, -r * 0.55, r * 0.68, h, 0.5], [0, h * 0.98, r * 0.4, r * 0.7, h * 0.92, 0.5], [0, h * 0.72, r * 1.3, r * 0.78, h * 0.62, 0.45], [0, h * 0.6, r * 2.0, r * 0.62, h * 0.5, 0.4], [0, h * 0.52, r * 2.3, r * 0.25, h * 0.28]], 10, 1), c);
    paint(f, LOFT([[0, h * 0.13, -r * 1.05, r * 0.56, h * 0.13, 0.6], [0, h * 0.13, 0, r * 0.74, h * 0.13, 0.6], [0, h * 0.13, r * 1.4, r * 0.84, h * 0.13, 0.6], [0, h * 0.13, r * 2.35, r * 0.4, h * 0.13, 0.6]], 8, 1), dark(c, 0.55));
  }
  b.add(f);
}

// ---------- heads ----------
// A head around the origin, face along +z: `jaw` narrows the chin, `chin` pushes it out, `wide`
// broadens it, `brow` is how heavy the forehead ridge is.
export function headShape(r, { jaw = 0.3, chin = 0.08, wide = 1, brow = 0.06, seg = 16 } = {}) {
  return shape(SP(r, seg, 12), (v) => {
    const x = v.x / r, y = v.y / r, z = v.z / r;
    v.x *= wide * 0.86;
    if (y < 0) v.x *= 1 - jaw * y * y;
    if (z > 0) {
      if (y < 0) v.z += chin * r * -y * 1.6 * z;
      const e = Math.exp(-(((Math.abs(x) - 0.36) / 0.2) ** 2) - ((y - 0.08) / 0.2) ** 2);
      v.z -= e * r * 0.13; // the eyes sit back
      v.z += Math.exp(-(((y - 0.36) / 0.16) ** 2)) * brow * r * z;
    } else v.z *= 1.08;
  });
}
// a person's face: eyes with pupils, brows, a nose, a mouth, ears
export function face(head, r, skin, hair, wide = 1) {
  const c = hue(skin);
  for (const s of [-1, 1]) {
    paint(head, SP(r * 0.14, 8, 6), 0xf2ece0, s * r * 0.32 * wide, r * 0.08, r * 0.76);
    paint(head, SP(r * 0.075, 6, 5), 0x1c1410, s * r * 0.32 * wide, r * 0.08, r * 0.87);
    if (hair) paint(head, LOFT([[s * r * 0.12, r * 0.27, r * 0.95, r * 0.05], [s * r * 0.34 * wide, r * 0.33, r * 0.9, r * 0.065], [s * r * 0.54 * wide, r * 0.26, r * 0.74, r * 0.03]], 5, 1), hair);
    paint(head, LOFT([[s * r * 0.8 * wide, r * 0.2, -r * 0.05, r * 0.1, r * 0.05], [s * r * 0.92 * wide, r * 0.08, -r * 0.08, r * 0.17, r * 0.06], [s * r * 0.82 * wide, -r * 0.2, 0, r * 0.08, r * 0.05]], 6, 1), mix(c, 0x8a2a1a, 0.15));
  }
  paint(head, LOFT([[0, r * 0.22, r * 0.86, r * 0.07], [0, 0, r * 1.02, r * 0.1], [0, -r * 0.14, r * 1.06, r * 0.15, r * 0.12], [0, -r * 0.22, r * 0.96, r * 0.08]], 7, 1), mix(c, 0x9a3a2a, 0.08));
  paint(head, LOFT([[-r * 0.24, -r * 0.44, r * 0.86, r * 0.03], [0, -r * 0.42, r * 0.97, r * 0.05], [r * 0.24, -r * 0.44, r * 0.86, r * 0.03]], 5, 1), mix(c, 0x5a1414, 0.5));
}

// ---------- bodies ----------
// Legs, torso, neck, head and two arms. Sizes in feet: `hip` is the leg length, `torso` the trunk,
// `sw` half the shoulder width, `lr` and `ar` the leg and arm thickness, `hr` the head's radius.
// `belly` pushes the stomach out. Returns { head, handR, handL, top } so each creature can add its
// face, clothes and weapon.
export function biped(b, { skin, hip, torso, sw, lr, ar, hr, wear = skin, legs = skin, boots = 'darkLeather', bareFeet = false, claws = null, belly = 0, fwd = 0.06, armLen = torso * 1.05, headOpts = {}, sleeve = wear, lower = sleeve, glove = skin, openL = false, upL = 0.12, bendL = -0.35, outR = 0.1, stance = 1 }) {
  const top = hip + torso;
  for (const s of [-1, 1]) {
    const x = s * sw * 0.45, fx = x * 1.3, fz = (s > 0 ? -0.55 : 0.55) * lr * stance; // the shield foot leads
    paint(b, LOFT([[x * 0.9, hip + lr * 0.5, 0, lr * 1.0, lr * 1.05], [x, hip * 0.9, fz * 0.1, lr * 1.18, lr * 1.25], [x * 1.08, hip * 0.72, fz * 0.3 + lr * 0.1, lr * 1.05, lr * 1.12], [x * 1.15, hip * 0.53, fz * 0.5 + lr * 0.22, lr * 0.8, lr * 0.84], [x * 1.18, hip * 0.45, fz * 0.6 + lr * 0.12, lr * 0.74, lr * 0.78], [x * 1.23, hip * 0.33, fz * 0.75 - lr * 0.12, lr * 0.78, lr * 0.86], [fx, hip * 0.1, fz, lr * 0.52, lr * 0.56]], 10), legs);
    if (!bareFeet) {
      // the boot's shaft, with a turned-down cuff
      paint(b, LOFT([[fx, lr * 0.5, fz, lr * 0.68, lr * 0.74], [x * 1.27, hip * 0.2, fz * 0.9 - lr * 0.03, lr * 0.74, lr * 0.8], [x * 1.23, hip * 0.36, fz * 0.75 - lr * 0.1, lr * 0.94, lr * 1.02], [x * 1.21, hip * 0.4, fz * 0.7 - lr * 0.06, lr * 0.98, lr * 1.05], [x * 1.21, hip * 0.41, fz * 0.7, lr * 0.7]], 10, 1), boots);
      paint(b, LOFT([[x * 1.24, hip * 0.35, fz * 0.75 - lr * 0.1, lr * 1.0, lr * 1.08], [x * 1.21, hip * 0.415, fz * 0.7 - lr * 0.05, lr * 1.08, lr * 1.14]], 10, 1), light(boots, 0.025));
    }
    foot(b, fx, fz, lr, s, bareFeet ? skin : boots, bareFeet, claws);
  }
  const d = sw * 0.62;
  paint(b, LOFT([
    [0, hip - lr * 0.7, 0, sw * 0.42, d * 0.7, 0.2], [0, hip + torso * 0.02, 0, sw * 0.76, d * 0.88, 0.3], [0, hip + torso * 0.2, belly * d * 0.7, sw * (0.7 + belly * 0.3), d * (0.82 + belly * 0.6), 0.25],
    [0, hip + torso * 0.36, belly * d * 0.6, sw * (0.72 + belly * 0.22), d * (0.82 + belly * 0.5), 0.25], [0, hip + torso * 0.62, fwd * 0.4, sw * 0.95, d * 1.04, 0.35], [0, hip + torso * 0.82, fwd * 0.6, sw * 1.04, d * 0.94, 0.35],
    [0, hip + torso * 0.94, fwd * 0.8, sw * 0.72, d * 0.72, 0.15], [0, top + hr * 0.12, fwd, hr * 0.5, hr * 0.5]], 14), wear);
  paint(b, LOFT([[0, top - hr * 0.3, fwd * 0.7, hr * 0.56], [0, top + hr * 0.25, fwd, hr * 0.45], [0, top + hr * 0.8, fwd * 1.1, hr * 0.44]], 9, 1), skin);
  const head = G();
  head.position.set(0, top + hr * 1.02, fwd * 1.3);
  paint(head, headShape(hr, headOpts), skin);
  b.add(head);
  const sy = top - ar * 0.9, sx = sw + ar * 0.25;
  const left = arm(b, { x: -sx, y: sy, len: armLen, r: ar, skin, cuff: sleeve, lower, glove, up: upL, bend: bendL, open: openL, claws });
  // the weapon arm: raised, elbow bent, ready to strike
  const right = arm(b, { x: sx, y: sy, len: armLen, r: ar, skin, cuff: sleeve, lower, glove, up: -0.75, bend: -0.7, out: outR });
  dyn(right.root, { arm: true });
  return { head, handR: right.hand, handL: left.hand, top };
}

export const eyes = (head, m, x, y, z, r) => { for (const s of [-1, 1]) add(head, SP(r, 8, 6), m, s * x, y, z); };

// a curved horn, tusk or claw from the origin along `pts`, thinning to a point
export const HORN = (pts, r, seg = 7) => LOFT(pts.map((p, i) => [...p, Math.max(0.006, r * (1 - i / (pts.length - 1)))]), seg, 3);

// ---------- things to hold ----------
// Held weapons are built along +y from the grip. In the raised hand they point up and a little
// back over the shoulder, not at the walker's face; the swing of the arm brings them forward.
export function hold(hand, weapon, tilt = -0.38) {
  weapon.rotation.x = PI / 2 + tilt;
  if (hand.userData.grip) hand.userData.grip.rotation.x = tilt;
  hand.add(weapon);
  return weapon;
}
// `rust` pits and stains the blade
export function blade(len, w, c = 'steel', guard = 'blackIron', rust = false) {
  const s = G(), steel = hue(c);
  const wear = rust ? (v) => mix(steel, 0x6a3a20, 0.65 * (0.5 + 0.5 * Math.sin(v.y * 9 + v.x * 30))) : steel;
  paint(s, BLADE(len + w * 1.6, w * 1.15, 0.06, Math.min(0.3, (w * 2.6) / len)), wear, 0, 0.12, 0, 0, 0, 0, true);
  // a cross guard that swells at its ends, a wrapped grip, a round pommel
  paint(s, LOFT([[-w * 2.4, 0.15, 0, 0.05, 0.05], [-w * 1.5, 0.11, 0, 0.032, 0.032], [0, 0.1, 0, 0.05, 0.05], [w * 1.5, 0.11, 0, 0.032, 0.032], [w * 2.4, 0.15, 0, 0.05, 0.05]], 6, 1), guard);
  paint(s, LOFT([[0, -0.3, 0, 0.034], [0, -0.16, 0, 0.046], [0, 0, 0, 0.04], [0, 0.1, 0, 0.04]], 7), (v) => (Math.sin(v.y * 90) > 0 ? hue('leather') : hue('darkLeather')));
  paint(s, SP(0.072, 8, 6), guard, 0, -0.33, 0);
  return s;
}
// A round shield of planks, its face along +y: an iron rim, a boss, rivets.
export function roundShield(r, wood = 'wood', iron = 'iron') {
  const g = G(), n = 5;
  for (let k = 0; k < n; k++) {
    const w = (2 * r) / n, x = -r + w * (k + 0.5), far = Math.abs(x) - w * 0.15, c = hue(wood);
    paint(g, RB(w * 0.97, 0.07, 2 * Math.sqrt(Math.max(0.02, r * r - far * far)) * 0.97, 0.018), k % 2 ? c : mix(c, 0x000000, 0.22), x, 0, 0);
  }
  paint(g, TO(r, r * 0.065, 6, 22), iron, 0, 0.01, 0, PI / 2, 0, 0);
  paint(g, DOME(r * 0.24), iron, 0, 0.03, 0);
  paint(g, TO(r * 0.25, r * 0.035, 5, 14), iron, 0, 0.045, 0, PI / 2, 0, 0);
  for (let k = 0; k < 8; k++) paint(g, SP(r * 0.045, 5, 4), iron, Math.cos(k * PI / 4) * r, 0.05, Math.sin(k * PI / 4) * r);
  return g;
}
// A skull about 0.6 ft across at size 1, resting on its jaw, face along +z.
export function skull(parent, x, y, z, s = 1, ry = 0, jaw = true) {
  const g = G();
  g.position.set(x, y, z); g.rotation.y = ry; g.scale.setScalar(s);
  const bone = (v) => mix(hue('bone'), 0x6a5636, Math.max(0, -v.y) * 1.1);
  paint(g, shape(SP(0.3, 14, 11), (v) => {
    v.x *= 0.86; if (v.z < 0) v.z *= 1.15;
    if (v.y < 0) { v.x *= 1 + v.y * 1.1; if (v.z > 0) v.z *= 0.97; }
    const e = Math.exp(-(((Math.abs(v.x) - 0.105) / 0.06) ** 2) - ((v.y + 0.02) / 0.07) ** 2);
    if (v.z > 0) v.z -= e * 0.1;
  }), bone, 0, 0.36, 0);
  for (const k of [-1, 1]) {
    paint(g, SP(0.074, 8, 6), 0x0e0a08, k * 0.105, 0.34, 0.195).scale.set(1, 0.95, 0.7);
    paint(g, LOFT([[k * 0.1, 0.23, 0.25, 0.04], [k * 0.2, 0.25, 0.16, 0.045], [k * 0.24, 0.28, 0.02, 0.03]], 5, 1), bone);
  }
  paint(g, CO(0.035, 0.09, 3), 0x0e0a08, 0, 0.24, 0.258, 0.1, 0, 0);
  paint(g, RB(0.24, 0.13, 0.2, 0.04), bone, 0, 0.16, 0.14);
  if (jaw) paint(g, LOFT([[-0.17, 0.2, 0, 0.03, 0.05], [-0.14, 0.07, 0.12, 0.035, 0.05], [0, 0.045, 0.23, 0.04, 0.05], [0.14, 0.07, 0.12, 0.035, 0.05], [0.17, 0.2, 0, 0.03, 0.05]], 6, 2), bone);
  for (let k = 0; k < 6; k++) paint(g, RB(0.03, 0.05, 0.02, 0.006), 'teeth', -0.08 + k * 0.032, 0.105, 0.242 - Math.abs(k - 2.5) * 0.007);
  parent.add(g);
  return g;
}
// a strap or belt round the body at height y, `rx` by `rz`, with a buckle in front
export function belt(b, y, rx, rz, h, c, buckle = 'brass') {
  paint(b, LOFT([[0, y - h / 2, 0, rx * 0.985, rz * 0.985, 0.25], [0, y - h * 0.4, 0, rx * 1.03, rz * 1.03, 0.25], [0, y + h * 0.4, 0, rx * 1.03, rz * 1.03, 0.25], [0, y + h / 2, 0, rx * 0.985, rz * 0.985, 0.25]], 16, 1), c);
  if (!buckle) return;
  const f = rz * 1.05;
  for (const [w, q, x, dy] of [[h * 1.3, h * 0.2, 0, h * 0.5], [h * 1.3, h * 0.2, 0, -h * 0.5], [h * 0.2, h * 1.2, -h * 0.55, 0], [h * 0.2, h * 1.2, h * 0.55, 0]]) paint(b, RB(w, q, h * 0.25), buckle, x, y + dy, f);
}
// a cloak from the shoulders: `w0` wide at the top, `w1` at the hem, falling in folds behind the body
export function cloak(b, top, len, w0, w1, z, c, flare = 0.35) {
  const col = hue(c);
  const geo = SHEET((u, v) => {
    const a = (u - 0.5) * 2, w = w0 + (w1 - w0) * v, fold = Math.sin(u * 23 + 1) * 0.075 * (0.25 + v);
    return [a * w, top - len * v + Math.abs(a) * 0.05 * (1 - v), z - flare * v * v - 0.12 * v + a * a * (0.42 - 0.1 * v) + fold];
  }, 18, 7, 0.035);
  paint(b, geo, (v) => mix(col, 0x000000, 0.12 + 0.28 * v.t));
}

// ---------- the creatures ----------
export function goblin() {
  const [g, b] = creature();
  const skin = 0x7c9c3c, S = mottle(skin, 0.22, 5);
  const { head, handR, handL } = biped(b, { skin, hip: 1.15, torso: 1.1, sw: 0.42, lr: 0.15, ar: 0.115, hr: 0.4, wear: 'leather', sleeve: skin, legs: skin, bareFeet: true, claws: 0x3a3020, belly: 0.55, outR: 0.36, fwd: 0.16, armLen: 1.35, headOpts: { jaw: 0.35, chin: 0.2, wide: 1.32, brow: 0.14 }, bendL: -0.7 });
  // a wide, low head: long ears, a hooked nose, a mouthful of teeth
  for (const s of [-1, 1]) {
    paint(head, LOFT([[s * 0.36, 0.05, -0.02, 0.06, 0.14], [s * 0.62, 0.16, -0.1, 0.05, 0.2], [s * 0.95, 0.36, -0.22, 0.025, 0.1], [s * 1.18, 0.54, -0.32, 0.004, 0.006]], 8, 2, [0, 0, 1]), S);
    paint(head, LOFT([[s * 0.42, 0.06, 0.045, 0.02, 0.07], [s * 0.64, 0.16, -0.045, 0.02, 0.12], [s * 0.88, 0.31, -0.165, 0.01, 0.05]], 6, 2, [0, 0, 1]), 0xa8694a);
  }
  paint(head, LOFT([[0, 0.13, 0.35, 0.06], [0, 0.04, 0.5, 0.08], [0, -0.05, 0.62, 0.075], [0, -0.17, 0.66, 0.02]], 8), mix(skin, 0xa04a2a, 0.3));
  paint(head, LOFT([[-0.26, -0.15, 0.31, 0.02, 0.02], [-0.12, -0.21, 0.4, 0.05, 0.06], [0.12, -0.21, 0.4, 0.05, 0.06], [0.26, -0.15, 0.31, 0.02, 0.02]], 6), 0x240c08);
  for (let k = 0; k < 7; k++) paint(head, CO(0.024, 0.09, 4), 'teeth', -0.18 + k * 0.06, k % 2 ? -0.235 : -0.175, 0.445 - Math.abs(k - 3) * 0.017, k % 2 ? 0 : PI, 0, 0);
  for (const s of [-1, 1]) paint(head, LOFT([[s * 0.04, 0.16, 0.4, 0.045], [s * 0.18, 0.21, 0.37, 0.05], [s * 0.33, 0.27, 0.24, 0.025]], 6), dark(skin, 0.2)); // scowling brows
  eyes(head, 'eyeGreen', 0.165, 0.085, 0.305, 0.075);
  for (const s of [-1, 1]) paint(head, RB(0.022, 0.1, 0.02, 0.006), 0x0a0a06, s * 0.16, 0.085, 0.378);
  // a ragged jerkin, a rope belt with a pouch, a notched knife and a buckler
  paint(b, ROBE([[0.3, 0.72, 1.6], [0.44, 0.78, 1.3], [0.43, 1.05, 0.8], [0.4, 1.35, 0.2]], 8, 0.16, 24, 0.86), (v) => mix(hue('leather'), 0x000000, v.y < 0.85 ? 0.35 : 0.1), 0, 0, 0.05);
  paint(b, TO(0.41, 0.045, 6, 18), 'rope', 0, 1.36, 0.07, PI / 2, 0, 0).scale.y = 0.88;
  paint(b, LOFT([[0.34, 1.05, 0.28, 0.1, 0.07], [0.34, 1.13, 0.3, 0.12, 0.1], [0.33, 1.3, 0.28, 0.07, 0.05]], 7), 'darkLeather');
  paint(b, LOFT([[-0.4, 1.95, 0.05, 0.03, 0.05], [0, 1.55, 0.42, 0.03, 0.05], [0.36, 1.35, 0.22, 0.03, 0.05]], 5, 3), 'darkLeather'); // a strap across the chest
  hold(handR, blade(0.72, 0.13, 'iron', 'darkLeather', true));
  const buckler = roundShield(0.42, 'wood', 'iron');
  buckler.rotation.set(0.25, 0, PI / 2);
  buckler.position.set(-0.16, 0, 0.05);
  handL.add(buckler);
  shade(b);
  return g;
}

export function skeletonWarrior() {
  const [g, b] = creature();
  const hip = 2.65, top = 4.55, B = 'bone', old = (v) => mix(hue('bone'), 0x5a4426, 0.35 * (0.5 + 0.5 * Math.sin(v.y * 7 + v.x * 9)));
  for (const s of [-1, 1]) {
    const leg = G();
    leg.position.set(s * 0.27, hip - 0.05, 0);
    leg.rotation.set(s > 0 ? 0.12 : -0.14, 0, s * 0.05);
    paint(leg, BONE(1.3, 0.085), old);
    paint(leg, SP(0.1, 7, 5), B, 0, -1.31, 0.07); // kneecap
    const shin = G();
    shin.position.y = -1.33; shin.rotation.x = s > 0 ? 0.1 : 0.12;
    paint(shin, BONE(1.18, 0.07), old);
    paint(shin, BONE(1.14, 0.035), old, s * 0.1, 0, -0.03);
    leg.add(shin);
    b.add(leg);
    for (let k = 0; k < 4; k++) paint(b, LOFT([[s * 0.36, 0.13, (s > 0 ? -0.36 : 0.1), 0.05], [s * (0.3 + k * 0.055), 0.08, (s > 0 ? -0.1 : 0.36), 0.03], [s * (0.27 + k * 0.075), 0.035, (s > 0 ? 0.16 : 0.62) - Math.abs(k - 1) * 0.03, 0.028]], 5, 1), B);
  }
  // pelvis: two flared wings and the bridge between them
  for (const s of [-1, 1]) paint(b, LOFT([[0, hip + 0.05, -0.12, 0.09, 0.06], [s * 0.22, hip + 0.2, -0.08, 0.1, 0.16], [s * 0.36, hip + 0.16, 0.05, 0.05, 0.13], [s * 0.26, hip - 0.08, 0.14, 0.05, 0.06], [s * 0.06, hip - 0.15, 0.17, 0.05, 0.05]], 7, 2, [0, 0, 1]), old);
  // the spine, knob by knob, and a cage of ribs that curve down and round to the breastbone
  for (let k = 0; k < 10; k++) {
    const y = hip + 0.18 + k * 0.185, z = -0.1 - Math.sin(k * 0.33) * 0.06;
    paint(b, LOFT([[0, y - 0.07, z, 0.075], [0, y, z, 0.06], [0, y + 0.07, z, 0.075]], 7, 1), old);
    paint(b, CO(0.035, 0.13, 4), B, 0, y, z - 0.1, -PI / 2 - 0.5, 0, 0);
  }
  for (let k = 0; k < 7; k++) for (const s of [-1, 1]) {
    const w = [0.24, 0.36, 0.42, 0.44, 0.43, 0.4, 0.34][k], y = top - 0.14 - k * 0.165, drop = 0.07 + k * 0.03, end = k > 4 ? 0.62 : 0.12;
    paint(b, LOFT([[0, y, -0.14, 0.03, 0.03], [s * w * 0.75, y + 0.02, -0.2, 0.03, 0.045], [s * w, y - drop * 0.6, 0.02, 0.022, 0.045], [s * w * 0.8, y - drop, 0.22, 0.022, 0.042], [s * w * end, y - drop * (k > 4 ? 0.9 : 1.05), 0.31 - (k > 4 ? 0.02 : 0), 0.02, 0.035]], 5, 2, [0, 0, 1]), old);
  }
  paint(b, LOFT([[0, top - 0.16, 0.3, 0.09, 0.03], [0, top - 0.55, 0.34, 0.06, 0.03], [0, top - 1.02, 0.31, 0.05, 0.025]], 6), B);
  for (const s of [-1, 1]) {
    paint(b, LOFT([[s * 0.05, top - 0.08, 0.28, 0.035], [s * 0.3, top + 0.02, 0.2, 0.03], [s * 0.6, top - 0.05, 0, 0.04]], 6), B); // collarbones
    paint(b, LOFT([[s * 0.2, top - 0.08, -0.26, 0.03, 0.05], [s * 0.36, top - 0.3, -0.3, 0.03, 0.16], [s * 0.3, top - 0.62, -0.26, 0.015, 0.03]], 6, 2, [0, 0, 1]), B); // shoulder blades
  }
  paint(b, LOFT([[0, top - 0.05, -0.1, 0.07], [0, top + 0.3, 0, 0.065]], 7, 2), B);
  // the skull under an old iron helm, with a red glow far back in the sockets
  const head = G();
  head.position.set(0, top + 0.18, 0.06);
  skull(head, 0, 0, 0, 1.12);
  eyes(head, 'eyeRed', 0.118, 0.385, 0.25, 0.04);
  const rust = (v) => mix(hue('iron'), 0x5e3018, 0.55 * (0.5 + 0.5 * Math.sin(v.x * 14 + v.y * 11)));
  paint(head, shape(DOME(0.36, 0.5, 16), (v) => { v.x *= 0.92; v.z *= 1.08; v.y *= 1.12; }), rust, 0, 0.46, -0.03, 0, 0, 0, true);
  paint(head, TO(0.355, 0.03, 5, 20), rust, 0, 0.46, -0.03, PI / 2, 0, 0, true).scale.set(0.93, 1.08, 1);
  paint(head, RB(0.065, 0.24, 0.035, 0.012), rust, 0, 0.36, 0.35, 0, 0, 0, true);
  paint(head, LOFT([[0, 0.5, 0.35, 0.03], [0, 0.88, 0.02, 0.035], [0, 0.5, -0.42, 0.03]], 5, 4), rust, 0, 0, 0, 0, 0, 0, true);
  b.add(head);
  const left = arm(b, { x: -0.62, y: top - 0.08, len: 2.0, r: 0.07, skin: B, bones: true, up: 0.1, bend: -0.5 });
  const right = arm(b, { x: 0.62, y: top - 0.08, len: 2.0, r: 0.07, skin: B, bones: true, up: -0.75, bend: -0.7, out: 0.4 });
  dyn(right.root, { arm: true });
  // a torn cloth at the hips, a rusted sword and a battered round shield
  paint(b, SHEET((u, v) => [(u - 0.5) * 0.5, hip + 0.05 - v * (0.85 + 0.25 * Math.sin(u * 11)), 0.22 + Math.sin(u * 9) * 0.03 + v * 0.05], 8, 4), (v) => mix(0x5a2420, 0x000000, 0.45 * v.t));
  belt(b, hip + 0.06, 0.4, 0.26, 0.12, 'darkLeather', 'iron');
  hold(right.hand, blade(2.1, 0.15, 'iron', 'iron', true));
  const shield = roundShield(0.84, 'darkWood', 'iron');
  shield.rotation.set(0.25, 0, PI / 2);
  shield.position.set(-0.17, 0.1, 0.1);
  left.hand.add(shield);
  shade(b, 0.5);
  return g;
}

export function orc() {
  const [g, b] = creature();
  const skin = 0x6f8450, S = mottle(skin, 0.18, 3);
  const { head, handR, top } = biped(b, { skin, hip: 2.3, torso: 2.15, sw: 0.94, lr: 0.29, ar: 0.25, hr: 0.46, wear: skin, legs: 0x4a3626, boots: 'darkLeather', glove: skin, belly: 0.25, fwd: 0.24, armLen: 2.45, headOpts: { jaw: -0.12, chin: 0.3, wide: 1.12, brow: 0.2 }, openL: true, claws: 0x2a2018, bendL: -0.55, outR: 0.36 });
  // heavy jaw with tusks, a low brow, small red eyes, a topknot
  paint(head, LOFT([[-0.36, -0.12, 0.12, 0.1, 0.14], [-0.24, -0.27, 0.36, 0.1, 0.13], [0, -0.31, 0.47, 0.1, 0.13], [0.24, -0.27, 0.36, 0.1, 0.13], [0.36, -0.12, 0.12, 0.1, 0.14]], 8), S);
  paint(head, LOFT([[-0.22, -0.18, 0.45, 0.02], [0, -0.17, 0.55, 0.03], [0.22, -0.18, 0.45, 0.02]], 5), 0x2a100c);
  for (const s of [-1, 1]) {
    paint(head, HORN([[s * 0.2, -0.24, 0.47], [s * 0.25, -0.1, 0.55], [s * 0.25, 0.09, 0.53]], 0.06), 'horn');
    paint(head, LOFT([[s * 0.03, 0.14, 0.47, 0.06], [s * 0.2, 0.19, 0.44, 0.075], [s * 0.4, 0.23, 0.27, 0.04]], 7), dark(skin, 0.18));
    paint(head, LOFT([[s * 0.4, 0.06, 0, 0.05, 0.1], [s * 0.58, 0.14, -0.08, 0.04, 0.11], [s * 0.78, 0.27, -0.16, 0.006, 0.01]], 7, 2, [0, 0, 1]), S);
    paint(head, TO(0.05, 0.014, 5, 10), 'gold', s * 0.6, 0.02, -0.06);
  }
  paint(head, LOFT([[0, 0.12, 0.44, 0.06], [0, -0.02, 0.54, 0.12, 0.08], [0, -0.1, 0.5, 0.12, 0.06]], 8), S);
  eyes(head, 'eyeRed', 0.17, 0.075, 0.4, 0.05);
  paint(head, LOFT([[0, 0.36, -0.1, 0.17], [0, 0.52, -0.2, 0.09], [0, 0.66, -0.36, 0.14], [0, 0.52, -0.62, 0.12], [0, 0.18, -0.72, 0.02]], 8), 0x1a120e);
  paint(head, TO(0.09, 0.03, 5, 10), 'brass', 0, 0.54, -0.21, PI / 2 + 0.7, 0, 0);
  // iron breastplate with a ridge, spiked shoulder plates, fur at the neck and the waist
  const iron = (v) => mix(hue('blackIron'), 0xb0b4bc, 0.35 * Math.max(0, v.nz) * (Math.abs(v.x) < 0.12 ? 1.6 : 0.5));
  paint(b, LOFT([[0, 2.95, 0.03, 0.74, 0.55, 0.3], [0, 3.05, 0.04, 0.8, 0.62, 0.3], [0, 3.6, 0.08, 0.98, 0.72, 0.3], [0, 3.95, 0.12, 1.0, 0.68, 0.3], [0, 4.18, 0.14, 0.78, 0.52, 0.2]], 18), iron, 0, 0, 0, 0, 0, 0, true);
  for (const y of [3.06, 3.35]) belt(b, y, 0.84, 0.64, 0.07, 'iron', null);
  for (let k = 0; k < 16; k++) { const a = (k / 16) * PI * 2; paint(b, CO(0.13, 0.42, 5), k % 2 ? 0x3a2a1c : 0x54402c, Math.sin(a) * 0.5, top - 0.06, 0.1 + Math.cos(a) * 0.4, Math.cos(a) * 1.9, 0, -Math.sin(a) * 1.9); }
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) paint(b, shape(DOME(0.42 - k * 0.03, 0.5, 14), (v) => { v.z *= 0.95; }), iron, s * (1.06 + k * 0.1), top - 0.08 - k * 0.15, 0, 0, 0, -s * (0.35 + k * 0.28), true);
    for (let k = 0; k < 3; k++) paint(b, HORN([[0, 0, 0], [s * 0.04, 0.18, 0], [s * 0.14, 0.36, 0]], 0.075, 6), 'iron', s * (0.95 + k * 0.17), top + 0.27 - k * 0.12, (k - 1) * 0.14);
  }
  paint(b, ROBE([[0.6, 1.75, 1.5], [0.82, 1.82, 1.4], [0.8, 2.15, 0.8], [0.74, 2.48, 0.2]], 11, 0.13, 34, 0.76), (v) => mix(0x5a4630, 0x000000, v.y < 1.9 ? 0.45 : 0.1));
  belt(b, 2.5, 0.78, 0.58, 0.22, 'darkLeather');
  skull(b, -0.52, 2.12, 0.5, 0.62, -0.5);
  // a great axe with a bearded blade and a back spike
  const axe = G();
  paint(axe, LOFT([[0, -0.85, 0, 0.06], [0, 0.4, 0, 0.07], [0, 2.2, 0, 0.065], [0, 3.5, 0, 0.07]], 8), 'darkWood');
  for (let k = 0; k < 5; k++) paint(axe, TO(0.072, 0.016, 5, 9), 'leather', 0, -0.3 + k * 0.15, 0, PI / 2, 0, 0);
  const bit = SHEET((u, v) => { const a = (v - 0.45) * 2.5, r = 0.12 + u * (0.72 + 0.12 * Math.cos(a * 1.4)); return [r * Math.cos(a * (0.35 + u * 0.65)), r * Math.sin(a * (0.35 + u * 0.65)) - u * u * 0.1, (0.06 - 0.055 * u)]; }, 5, 9, 0);
  const p = bit.attributes.position; for (let i = p.count / 2; i < p.count; i++) p.setZ(i, -p.getZ(i)); // a wedge, thin at the edge
  bit.computeVertexNormals();
  paint(axe, bit, (v) => mix(hue('iron'), 0xe4e8f0, Math.max(0, Math.hypot(v.x, v.y) - 0.62) * 4), 0, 3.1, 0, 0, 0, 0, true);
  paint(axe, HORN([[-0.05, 3.1, 0], [-0.3, 3.12, 0], [-0.58, 3.02, 0]], 0.11, 5), 'iron');
  paint(axe, RB(0.2, 0.5, 0.18, 0.03), 'blackIron', 0, 3.1, 0);
  paint(axe, CO(0.075, 0.3, 6), 'iron', 0, 3.62, 0);
  paint(axe, SP(0.1, 8, 6), 'iron', 0, -0.88, 0);
  hold(handR, axe, -0.32);
  shade(b);
  return g;
}

export function cultist() {
  const [g, b] = creature();
  const cloth = hue('purple'), C = (v) => mix(cloth, 0x000000, v.y < 0.14 ? 0.55 : 0.1);
  // a long robe with a rope belt; nothing shows of the body but the hands
  paint(b, ROBE([[1.05, 0.03, 1.2], [0.98, 0.13, 1.2], [0.975, 0.16, 1.2], [0.86, 0.9, 1.1], [0.73, 1.8, 0.8], [0.58, 2.8, 0.25], [0.56, 3.0, 0.1], [0.66, 3.5, 0.15], [0.68, 3.95, 0.05], [0.5, 4.3, 0], [0.24, 4.52, 0], [0.02, 4.55, 0]], 11, 0.13, 44, 0.8), C);
  paint(b, TO(0.6, 0.05, 6, 22), 'rope', 0, 2.92, 0, PI / 2, 0, 0).scale.y = 0.8;
  for (const [x, l] of [[0.2, 1.1], [0.3, 0.85]]) { paint(b, LOFT([[x, 2.92, 0.48, 0.035], [x + 0.04, 2.92 - l * 0.6, 0.62, 0.03], [x + 0.02, 2.92 - l, 0.66, 0.035]], 6), 'rope'); paint(b, SP(0.065, 7, 5), 'rope', x + 0.02, 2.9 - l, 0.66); }
  // a stole with gold ends, an amulet on a chain
  for (const s of [-1, 1]) {
    paint(b, LOFT([[s * 0.28, 4.4, 0.05, 0.13, 0.03], [s * 0.27, 4.12, 0.46, 0.13, 0.025], [s * 0.25, 3.4, 0.57, 0.13, 0.025], [s * 0.26, 2.95, 0.53, 0.13, 0.025], [s * 0.32, 1.9, 0.72, 0.14, 0.025]], 6, 2, [1, 0, 0]), 0x241030);
    paint(b, RB(0.29, 0.1, 0.06, 0.015), 'gold', s * 0.32, 1.95, 0.72, -0.15, 0, 0);
  }
  paint(b, CY(0.13, 0.13, 0.035, 12), 'gold', 0, 3.62, 0.6, PI / 2, 0, 0);
  add(b, SP(0.06, 8, 6), 'eyeGreen', 0, 3.62, 0.625);
  // a deep hood: darkness, and two green points in it
  const head = G();
  head.position.set(0, 4.92, 0.1);
  paint(head, shape(SP(0.52, 18, 14), (v) => {
    const f = v.z / 0.52;
    v.y *= 1.14; v.x *= 0.95;
    if (f > 0.55) { const q = Math.min(1, (f - 0.55) / 0.3); v.z = 0.42 - q * 0.42; v.x *= 1 - q * 0.12; } // hollowed at the front
    else if (f > 0.1) v.z += 0.08;
    if (f < -0.2 && v.y > 0) { v.z -= v.y * 0.5; v.y += v.y * 0.15; }
  }), (v) => mix(cloth, 0x000000, v.z > -0.1 && Math.hypot(v.x, v.y - 0.02) < 0.36 && v.nz > -0.6 ? 0.9 : 0.05));
  paint(head, TO(0.42, 0.055, 6, 22), dark(cloth, 0.1), 0, 0, 0.42).scale.set(0.94, 1.2, 1);
  paint(head, LOFT([[0, -0.4, -0.05, 0.4, 0.36], [0, -0.6, -0.08, 0.62, 0.48], [0, -0.82, -0.1, 0.8, 0.54], [0, -0.84, -0.1, 0.6, 0.4]], 16), dark(cloth, 0.12)); // the cowl over the shoulders
  eyes(head, 'eyeGreen', 0.12, 0, 0.27, 0.052);
  b.add(head);
  const sl = { len: 1.95, r: 0.17, skin: 0xb8a890, cuff: cloth, lower: cloth, wide: cloth };
  arm(b, { x: -0.68, y: 4.02, ...sl, up: -0.5, bend: -1.1, out: -0.2, open: true });
  const right = arm(b, { x: 0.68, y: 4.02, ...sl, up: -0.6, bend: -0.5 });
  dyn(right.root, { arm: true });
  // a crooked staff that burns with witchfire
  const staff = G();
  paint(staff, LOFT([[0, -2.8, 0, 0.05], [0.04, -1.4, 0.02, 0.06], [-0.02, 0, 0, 0.065], [0.03, 1.6, -0.02, 0.07], [-0.03, 3, 0.02, 0.075], [0, 3.95, 0, 0.1]], 7, 3), mottle('darkWood', 0.4, 6)); // long enough to stand on the floor
  for (let k = 0; k < 4; k++) { const c = Math.cos(k * PI / 2), s = Math.sin(k * PI / 2); paint(staff, HORN([[c * 0.05, 3.85, s * 0.05], [c * 0.27, 4.1, s * 0.27], [c * 0.25, 4.38, s * 0.25], [c * 0.12, 4.6, s * 0.12]], 0.06, 6), 'darkWood'); }
  add(staff, SP(0.17, 10, 8), 'eyeGreen', 0, 4.25, 0);
  const f = flame(0.55, 'green');
  f.position.set(0, 4.3, 0);
  staff.add(f);
  hold(right.hand, staff, -0.47); // upright
  shade(b);
  return g;
}

export function ogre() {
  const [g, b] = creature();
  const skin = 0xb0906a, S = mottle(skin, 0.2, 1.6);
  const { head, handR, top } = biped(b, { skin, hip: 3.3, torso: 3.4, sw: 1.6, lr: 0.58, ar: 0.5, hr: 0.76, wear: skin, legs: skin, bareFeet: true, claws: 0x4a3a28, belly: 1.0, fwd: 0.5, armLen: 4.1, headOpts: { jaw: -0.15, chin: 0.25, wide: 1.1, brow: 0.2 }, openL: true, bendL: -0.5, outR: 0.4 });
  // the belly and chest: folds, a navel, a scar
  for (const s of [-1, 1]) paint(b, shape(SP(0.78, 14, 10), (v) => { v.y *= 0.6; v.z *= 0.55; }), S, s * 0.68, 5.45, 0.72, 0.15, 0, -s * 0.12);
  paint(b, SP(0.09, 8, 6), dark(skin, 0.55), 0, 4.2, 1.74);
  paint(b, LOFT([[-0.75, 4.95, 1.5, 0.03], [-0.35, 4.75, 1.66, 0.045], [0.1, 4.65, 1.72, 0.03]], 5), 0xc8a088);
  // a hide kilt with a ragged hem, a rope belt with trophies
  paint(b, ROBE([[1.05, 2.15, 1.6], [1.56, 2.3, 1.5], [1.5, 2.8, 0.9], [1.36, 3.45, 0.2]], 10, 0.12, 40, 0.86), (v) => mix(hue('leather'), 0x000000, v.y < 2.45 ? 0.45 : 0.08), 0, 0, 0.1);
  paint(b, TO(1.38, 0.1, 7, 28), 'rope', 0, 3.42, 0.13, PI / 2, 0, 0).scale.y = 0.88;
  paint(b, TO(1.39, 0.08, 7, 28), dark('rope', 0.2), 0, 3.28, 0.13, PI / 2, 0, 0).scale.y = 0.88;
  for (let k = 0; k < 3; k++) skull(b, -0.75 + k * 0.75, 2.8 - (k === 1 ? 0.1 : 0), k === 1 ? 1.42 : 1.18, 0.95, (k - 1) * 0.5);
  // small head on a thick neck: underbite, tusks, ears, one broken horn
  paint(head, LOFT([[-0.58, -0.15, 0.15, 0.17, 0.24], [-0.38, -0.44, 0.58, 0.17, 0.21], [0, -0.52, 0.76, 0.17, 0.21], [0.38, -0.44, 0.58, 0.17, 0.21], [0.58, -0.15, 0.15, 0.17, 0.24]], 9), S);
  paint(head, LOFT([[-0.4, -0.27, 0.68, 0.03], [0, -0.28, 0.86, 0.05], [0.4, -0.27, 0.68, 0.03]], 6), 0x3a1612);
  for (const s of [-1, 1]) {
    paint(head, HORN([[s * 0.34, -0.36, 0.76], [s * 0.4, -0.14, 0.86], [s * 0.38, 0.1, 0.82]], 0.09), 'horn');
    paint(head, LOFT([[s * 0.04, 0.24, 0.8, 0.09], [s * 0.32, 0.3, 0.74, 0.12], [s * 0.62, 0.32, 0.42, 0.05]], 8), dark(skin, 0.16));
    paint(head, LOFT([[s * 0.66, 0.08, 0, 0.07, 0.18], [s * 0.86, 0.12, -0.08, 0.06, 0.22], [s * 1.04, 0.2, -0.16, 0.02, 0.06]], 8, 2, [0, 0, 1]), S);
  }
  paint(head, LOFT([[0, 0.22, 0.76, 0.1], [0, 0.0, 0.94, 0.2, 0.15], [0, -0.13, 0.86, 0.2, 0.1]], 9), mix(skin, 0xa04a3a, 0.25));
  paint(head, HORN([[0.32, 0.6, 0.15], [0.45, 0.9, 0.18], [0.44, 1.15, 0.3]], 0.17), 'horn');
  paint(head, LOFT([[-0.3, 0.6, 0.15, 0.17], [-0.38, 0.78, 0.17, 0.13], [-0.39, 0.84, 0.18, 0.05]], 7, 1), dark('horn', 0.15));
  eyes(head, 'eyeRed', 0.28, 0.13, 0.67, 0.085);
  for (let k = 0; k < 3; k++) paint(b, shape(DOME(0.74 - k * 0.05, 0.5, 16), (v) => { v.y *= 0.85; }), (v) => mix(hue('leather'), 0x000000, v.y < 0.12 ? 0.5 : 0.1), -1.72 - k * 0.14, top - 0.35 - k * 0.24, 0, 0, 0, 0.4 + k * 0.25);
  paint(b, LOFT([[-1.35, top + 0.02, 0.35, 0.05, 0.13], [-0.3, top - 1.2, 1.2, 0.05, 0.13], [1.1, top - 2.5, 1.05, 0.05, 0.13], [1.35, top - 2.9, 0.4, 0.05, 0.13]], 6, 3, [0, 0, 1]), 'darkLeather'); // a strap
  // a tree trunk with iron spikes for a club
  const club = G();
  paint(club, LOFT([[0, -0.6, 0, 0.24], [0, -0.45, 0, 0.18], [0, 0.6, 0.03, 0.2], [0.05, 1.8, 0, 0.32, 0.3], [-0.03, 2.9, 0.03, 0.46, 0.5], [0, 3.9, 0, 0.54, 0.5], [0, 4.35, 0, 0.44], [0, 4.42, 0, 0.2]], 11), mottle(0x6a4a30, 0.45, 5));
  for (const [y, r] of [[2.7, 0.47], [3.7, 0.56]]) paint(club, LOFT([[0, y - 0.13, 0, r], [0, y + 0.13, 0, r * 1.04]], 12, 1), 'iron');
  for (let k = 0; k < 10; k++) { const a = k * 2.4, y = 2.7 + (k % 2) * 1.0, r = y > 3 ? 0.55 : 0.46; paint(club, CO(0.1, 0.42, 6), 'iron', Math.cos(a) * (r + 0.17), y, Math.sin(a) * (r + 0.17), Math.sin(a) * PI / 2, 0, -Math.cos(a) * PI / 2); }
  hold(handR, club, -0.3);
  shade(b);
  return g;
}

export function wraith() {
  const [g, b] = creature();
  b.userData.float = true;
  // a hollow robe that tapers to nothing, with a ragged hem. See-through pieces are each drawn on
  // their own, so the robe, the cowl and each sleeve are one mesh apiece.
  const robe = ROBE([[0.42, -0.75, 1.5], [0.7, -0.1, 1.4], [0.86, 0.6, 1.2], [0.76, 1.6, 0.9], [0.6, 2.8, 0.4], [0.58, 3.3, 0.2], [0.7, 3.85, 0.1], [0.62, 4.3, 0], [0.3, 4.62, 0]], 9, 0.2, 36, 0.8);
  shape(robe, (v) => { if (v.y < 0.4) { const a = Math.atan2(v.x, v.z); v.y += (0.4 - v.y) * (0.45 + 0.5 * Math.sin(a * 7) * Math.sin(a * 3 + 1)); v.x += (0.4 - v.y) * 0.1; v.z -= (0.4 - v.y) * 0.35; } });
  add(b, robe, 'wraith', 0, 0.5, 0);
  // a cowl with a pale skull deep inside
  add(b, shape(new THREE.SphereGeometry(0.58, 16, 12, PI * 0.72, PI * 1.56), (v) => { v.y *= 1.15; if (v.z < 0 && v.y > 0) { v.z -= v.y * 0.7; v.y *= 1.1; } if (v.y < -0.35) { v.x *= 1.3; } }), 'wraith', 0, 5.4, 0);
  skull(b, 0, 4.98, 0.08, 1.05);
  eyes(b, 'eyeBlue', 0.11, 5.34, 0.31, 0.06);
  // long arms reaching out, with bone fingers
  for (const s of [-1, 1]) {
    const sleeve = G();
    sleeve.position.set(s * 0.6, 4.55, 0.1);
    add(sleeve, LOFT([[-s * 0.1, 0.1, 0, 0.16], [0, -0.4, 0, 0.2], [0, -1.2, -0.05, 0.22, 0.27], [0, -1.8, -0.16, 0.3, 0.44], [0, -2.15, -0.32, 0.3, 0.6]], 12), 'wraith');
    paint(sleeve, BONE(1.1, 0.05), 'bone', 0, -1.0, 0);
    for (let k = 0; k < 4; k++) { const x = (k - 1.5) * 0.075; paint(sleeve, LOFT([[x * 0.6, -2.08, 0, 0.035], [x * 1.3, -2.36, 0.05, 0.03], [x * 1.7, -2.62, 0.0, 0.026], [x * 1.8, -2.86, -0.1, 0.006]], 5, 1), 'bone'); }
    paint(sleeve, LOFT([[-s * 0.06, -2.1, 0, 0.032], [-s * 0.2, -2.3, 0.04, 0.026], [-s * 0.26, -2.5, 0, 0.006]], 5, 1), 'bone');
    sleeve.rotation.set(-1.15, 0, s * 0.3);
    if (s > 0) dyn(sleeve, { arm: true });
    b.add(sleeve);
  }
  noShadow(b);
  return g;
}

// a cube of jelly: rounded, sagging, not quite even
function jelly(s, seed) {
  return shape(new THREE.BoxGeometry(s, s, s, 8, 8, 8), (v) => {
    const h = s / 2, r = s * 0.17, q = v.clone().clampScalar(-(h - r), h - r), d = v.clone().sub(q);
    if (d.lengthSq() > 0) v.copy(q).add(d.setLength(Math.min(d.length(), r)));
    const k = 1 + 0.035 * (0.5 - v.y / s);
    v.x = v.x * k + Math.sin(v.y * 2.6 + v.z * 1.9 + seed) * 0.05;
    v.z = v.z * k + Math.sin(v.x * 2.2 + v.y * 2.1 + seed) * 0.05;
    if (v.y > 0) v.y += Math.sin(v.x * 2.4 + seed) * Math.cos(v.z * 2.7) * 0.06;
  });
}
export function oozeCube() {
  const [g, b] = creature();
  b.userData.wobble = true;
  add(b, jelly(2.8, 0), 'ooze', 0, 1.42, 0).userData.noShadow = true;
  add(b, jelly(2.1, 2), 'ooze', 0, 1.35, 0).userData.noShadow = true; // a denser heart
  // what it has not finished: a skull, bones, a helm, a sword, a few coins
  skull(b, 0.25, 0.95, 0.35, 1.3, 0.3).rotation.x = -0.3;
  paint(b, BONE(1.2, 0.055), 'bone', -0.2, 0.9, -0.4, 0.4, 0, 1.2);
  paint(b, BONE(0.9, 0.05), 'bone', 0.5, 2.2, 0.4, 1.1, 0.4, 0.3);
  for (let k = 0; k < 4; k++) paint(b, TO(0.26 - k * 0.03, 0.022, 5, 12, PI * 1.1), 'bone', -0.45, 1.65 + k * 0.12, 0.2, 1.3, 0.3, 0.5);
  paint(b, DOME(0.3), 'iron', 0.65, 0.5, -0.5, 0.5, 0, 0.4);
  const sw = blade(1.2, 0.12, 'steel', 'brass');
  sw.position.set(-0.1, 1.3, -0.6); sw.rotation.set(0.3, 0.5, 0.9);
  b.add(sw);
  for (let k = 0; k < 6; k++) paint(b, CY(0.1, 0.1, 0.03, 10), 'gold', -0.7 + k * 0.28, 0.6 + (k % 3) * 0.6, 0.6 - k * 0.22, 0.6 * k, 0, 0.4 * k);
  return g;
}

export function giantSpider() {
  const [g, b] = creature();
  const hide = 0x322a26, H = (v) => mix(hide, 0x7a6250, 0.4 * Math.max(0, v.ny) * (0.5 + 0.5 * Math.sin(v.x * 11) * Math.sin(v.z * 13)));
  // a fat abdomen with a red mark, a smaller front part with eyes, fangs and feelers
  const mark = (v) => { const z = v.z + 1.35, w = 0.1 + 0.32 * Math.abs(Math.sin(z * 2.1)); return v.ny > 0.35 && Math.abs(v.x) < w && Math.abs(z) < 1.05 ? 0xb02418 : H(v); };
  paint(b, LOFT([[0, 1.6, -0.1, 0.24], [0, 1.85, -0.5, 0.85, 0.75], [0, 2.1, -1.2, 1.32, 1.18], [0, 2.05, -2.0, 1.22, 1.1], [0, 1.8, -2.65, 0.65, 0.6], [0, 1.65, -3.0, 0.1]], 20, 3), mark);
  for (const s of [-1, 1]) paint(b, CO(0.08, 0.4, 6), hide, s * 0.12, 1.62, -3.05, -PI / 2 - 0.2, 0, 0);
  paint(b, LOFT([[0, 1.6, -0.25, 0.3], [0, 1.62, 0.1, 0.72, 0.52], [0, 1.68, 0.65, 0.8, 0.6], [0, 1.72, 1.15, 0.58, 0.5], [0, 1.66, 1.42, 0.28, 0.26]], 14), H);
  for (const [x, y, z, r] of [[0.15, 1.9, 1.38, 0.115], [0.36, 1.92, 1.22, 0.085], [0.13, 2.11, 1.2, 0.07], [0.34, 2.12, 1.02, 0.06]]) eyes(b, 'eyeRed', x, y, z, r);
  for (const s of [-1, 1]) {
    paint(b, LOFT([[s * 0.18, 1.62, 1.35, 0.17], [s * 0.21, 1.4, 1.6, 0.19], [s * 0.2, 1.15, 1.62, 0.12]], 8), dark(hide, 0.2));
    paint(b, HORN([[s * 0.2, 1.2, 1.64], [s * 0.2, 0.92, 1.72], [s * 0.12, 0.68, 1.6]], 0.085), 0x8a2a1a);
    paint(b, LOFT([[s * 0.38, 1.55, 1.2, 0.1], [s * 0.56, 1.75, 1.7, 0.085], [s * 0.5, 1.35, 2.15, 0.07], [s * 0.42, 1.05, 2.25, 0.08], [s * 0.4, 0.95, 2.26, 0.02]], 7), H);
  }
  // eight legs: up from the body to a high knee, down to a second joint, then to a point; banded
  const K = [[-0.95, 0.55], [-0.33, 0.3], [0.29, 0.05], [0.91, -0.2]];
  for (const s of [-1, 1]) for (const [turn, z] of K) {
    const leg = G();
    const band = (v) => (Math.sin(v.t * 30) > 0.55 ? 0x8a5a34 : H(v));
    paint(leg, LOFT([[0, 0, 0, 0.17], [s * 0.45, 0.42, 0, 0.17], [s * 1.35, 1.22, 0, 0.13], [s * 1.62, 1.28, 0, 0.145], [s * 1.9, 1.0, 0, 0.115], [s * 2.55, -0.35, 0, 0.085], [s * 2.68, -0.62, 0, 0.09], [s * 2.8, -1.0, 0, 0.055], [s * 2.95, -1.6, 0, 0.012]], 7, 2, [0, 0, 1]), band);
    for (let k = 0; k < 5; k++) { const t = k / 4; paint(leg, CO(0.022, 0.24, 3), 0x14100e, s * (0.5 + t * 1.3), 0.66 + t * 0.78, 0, 0, 0, s * (0.35 - t * 0.6)); }
    leg.position.set(s * 0.5, 1.6, z);
    leg.rotation.y = s * turn;
    b.add(leg);
  }
  for (let k = 0; k < 34; k++) { // bristles on the abdomen
    const a = k * 2.4, u = 0.25 + (k % 9) / 12, x = Math.sin(a) * Math.sin(u * PI), y = Math.abs(Math.cos(a)) * Math.sin(u * PI);
    paint(b, CO(0.024, 0.3, 3), 0x14100e, x * 1.3, 2.1 + y * 1.18, -1.3 - Math.cos(u * PI) * 1.2, -0.7 - Math.cos(u * PI) * 0.4, 0, -x * 1.1);
  }
  shade(b, 0.5);
  return g;
}

// A young red dragon, about 14 ft from snout to rump with its wings half open. It fills three
// squares by three and does not walk; it turns its whole body to watch the walker.
export function youngDragon() {
  const [g, b] = creature();
  const red = 0xa22c1c, belly = 0xd8a860;
  const scale = (v) => { // rows of scales: each a little lighter or darker than its neighbours
    const h = Math.sin(Math.floor(v.x * 2.6) * 12.9 + Math.floor(v.y * 2.6) * 78.2 + Math.floor(v.z * 2.6) * 37.7) * 43758.5;
    return mix(red, 0x3a0a08, 0.12 + 0.36 * (h - Math.floor(h)) + 0.18 * Math.max(0, v.ny));
  };
  // one skin from the tip of the tail to the back of the head, paler underneath
  const spine = [[3.9, 0.5, -12.6, 0.07], [3.0, 0.42, -11.2, 0.27], [1.6, 0.52, -9.5, 0.46], [0.45, 1.1, -7.6, 0.78], [0, 2.4, -5.8, 1.2, 1.15], [0, 3.8, -4.1, 1.95, 1.75], [0, 4.4, -2.0, 2.35, 2.05], [0, 4.55, 0.4, 2.3, 2.15], [0, 4.85, 2.4, 1.85, 1.9], [0, 5.7, 4.0, 1.22, 1.3], [0, 7.2, 5.1, 0.88, 0.95], [0, 8.9, 5.5, 0.74, 0.8], [0, 10.2, 5.9, 0.7, 0.72], [0, 10.75, 6.7, 0.62, 0.55]];
  paint(b, LOFT(spine, 20, 4), scale);
  // broad plates down the throat, chest and belly
  const under = [[2.0, 2.75, -4.6], [2.5, 2.4, -3.0], [2.6, 2.32, -1.2], [2.6, 2.32, 0.6], [2.3, 2.75, 2.4], [1.75, 3.9, 4.15], [1.25, 5.5, 5.35], [0.98, 7.1, 6.1], [0.84, 8.5, 6.38], [0.76, 9.7, 6.7]];
  for (let k = 0; k < under.length - 1; k++) for (let q = 0; q < 2; q++) {
    const a = under[k], c = under[k + 1], t = q / 2, w = a[0] + (c[0] - a[0]) * t, y = a[1] + (c[1] - a[1]) * t, z = a[2] + (c[2] - a[2]) * t, r = Math.atan2(c[1] - a[1], c[2] - a[2]);
    paint(b, shape(SP(0.5, 12, 8), (v) => { v.x *= w * 1.1; v.y = v.y * 0.62 + v.x * v.x * (0.34 / Math.max(0.8, w)); v.z *= 1.5; }), (v) => mix(belly, 0x6a3a1a, 0.5 - v.z * 0.5), 0, y + 0.06 * Math.cos(r), z - 0.06 * Math.sin(r), -r, 0, 0);
  }
  // a ridge of spines from the brow to the tail
  const P = spine.map((s) => new THREE.Vector3(s[0], s[1], s[2])), R = spine.map((s) => s[4] ?? s[3]);
  for (let k = 0; k < 30; k++) {
    const f = 1 + (k / 29) * 10.6, i = Math.min(P.length - 2, Math.floor(f)), t = f - i;
    const p = P[i].clone().lerp(P[i + 1], t), d = P[i + 1].clone().sub(P[i]).normalize(), up = new THREE.Vector3(1, 0, 0).cross(d).negate().normalize();
    if (up.y < 0 && d.z > 0) up.negate();
    const h = 0.35 + 0.65 * Math.sin((k / 29) * PI) + 0.1;
    const m = paint(b, LOFT([[0, -0.15, 0, 0.09, 0.3], [0, h * 0.5, -h * 0.16, 0.06, 0.19], [0, h, -h * 0.5, 0.006, 0.01]], 5, 1), (v) => mix(0x5a1410, hue('horn'), v.t), 0, 0, 0);
    m.position.copy(p).addScaledVector(up, R[i] + (R[i + 1] - R[i]) * t - 0.04);
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, d).normalize(), up, d));
  }
  // four legs: a heavy thigh, a shin bent back, a broad foot with claws
  for (const [x, z, s, back] of [[-1.75, 2.1, 0.9, 0], [1.75, 2.1, 0.9, 0], [-1.85, -3.0, 1.12, 1], [1.85, -3.0, 1.12, 1]]) {
    const kz = back ? 0.95 : -0.55, hz = back ? -0.75 : 0.1;
    paint(b, LOFT([[x * 0.75, 4.9, z, 0.6 * s, 0.8 * s], [x * 1.08, 4.0, z + kz * 0.3, 0.86 * s, 1.18 * s], [x * 1.2, 2.75, z + kz, 0.6 * s, 0.75 * s], [x * 1.22, 2.0, z + (kz + hz) / 2, 0.4 * s, 0.46 * s], [x * 1.22, 1.15, z + hz, 0.34 * s, 0.38 * s], [x * 1.22, 0.45, z + hz + 0.25, 0.42 * s, 0.42 * s]], 12), scale);
    paint(b, CO(0.18, 0.7, 6), 'horn', x * 1.24, 2.75, z + kz - (back ? 0.75 : 0.72), -PI / 2 - 0.3, 0, 0); // a spur
    for (let c = -1; c <= 2; c++) {
      const spread = c === 2 ? PI : c * 0.42, l = c === 2 ? 0.75 : 1.35, sx = Math.sin(spread), cz = Math.cos(spread), fx = x * 1.22, fz = z + hz + 0.25;
      paint(b, LOFT([[fx, 0.42, fz, 0.3 * s, 0.32 * s], [fx + sx * l * 0.5, 0.42, fz + cz * l * 0.5, 0.22 * s, 0.25 * s], [fx + sx * l, 0.24, fz + cz * l, 0.17 * s, 0.18 * s]], 8, 2, [1, 0, 0]), scale);
      paint(b, HORN([[fx + sx * l * 0.95, 0.3, fz + cz * l * 0.95], [fx + sx * (l + 0.3), 0.33, fz + cz * (l + 0.3)], [fx + sx * (l + 0.62), 0.04, fz + cz * (l + 0.62)]], 0.15, 6), 'horn');
    }
  }
  // the head: a long wedge with heavy brows, swept horns, a jaw a little open
  const head = G();
  head.position.set(0, 10.75, 6.5);
  head.rotation.x = 0.2;
  paint(head, LOFT([[0, -0.1, -0.7, 0.62, 0.6], [0, 0.08, 0, 0.9, 0.72, 0.2], [0, 0.06, 0.7, 0.82, 0.62, 0.25], [0, -0.05, 1.4, 0.58, 0.42, 0.3], [0, -0.05, 2.3, 0.5, 0.36, 0.3], [0, -0.05, 2.85, 0.42, 0.32, 0.2], [0, -0.12, 3.1, 0.14, 0.12]], 14, 3), scale);
  const jaw = G();
  jaw.position.set(0, -0.38, 0.1); jaw.rotation.x = 0.3;
  paint(jaw, LOFT([[0, 0, -0.3, 0.55, 0.3, 0.2], [0, -0.1, 0.7, 0.6, 0.24, 0.3], [0, -0.08, 1.6, 0.44, 0.17, 0.3], [0, -0.02, 2.5, 0.32, 0.15, 0.2], [0, 0.02, 2.75, 0.1, 0.08]], 12), (v) => (v.ny > 0.5 ? 0x5a1a1c : mix(belly, red, 0.25)));
  paint(jaw, LOFT([[0, 0.16, 0.3, 0.22, 0.06], [0, 0.22, 1.3, 0.2, 0.05], [0, 0.3, 2.1, 0.12, 0.035]], 7), 0xb04850);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 7; k++) paint(jaw, CO(0.05, 0.24 + (k === 6 ? 0.12 : 0), 5), 'teeth', s * (0.5 - k * 0.036), 0.17, 0.75 + k * 0.28);
    paint(jaw, HORN([[s * 0.5, -0.1, 0.1], [s * 0.72, -0.28, -0.25], [s * 0.8, -0.3, -0.7]], 0.12, 6), 'horn');
  }
  head.add(jaw);
  for (const s of [-1, 1]) {
    paint(head, HORN([[s * 0.45, 0.5, -0.35], [s * 0.72, 0.95, -1.1], [s * 0.98, 1.12, -2.0], [s * 0.95, 1.5, -2.9]], 0.25, 9), (v) => mix(0x5a4430, hue('horn'), v.t * 1.4));
    paint(head, HORN([[s * 0.75, 0.15, -0.3], [s * 1.1, 0.25, -0.85], [s * 1.28, 0.45, -1.4]], 0.15, 7), 'horn');
    paint(head, LOFT([[s * 0.28, 0.58, 1.25, 0.08], [s * 0.6, 0.66, 0.75, 0.17], [s * 0.82, 0.5, 0.1, 0.15], [s * 0.85, 0.35, -0.3, 0.05]], 8), dark(red, 0.25)); // brow
    add(head, SP(0.17, 10, 8), 'eyeRed', s * 0.68, 0.36, 0.68).scale.set(0.8, 0.8, 1.2);
    paint(head, RB(0.03, 0.24, 0.05, 0.01), 0x080404, s * 0.815, 0.36, 0.72, 0, s * 0.25, 0);
    paint(head, LOFT([[s * 0.2, 0.18, 2.5, 0.06], [s * 0.24, 0.29, 2.75, 0.13], [s * 0.26, 0.2, 2.98, 0.07]], 7), scale); // nostrils
    paint(head, SP(0.06, 6, 5), 0x120404, s * 0.29, 0.23, 2.98);
    for (let k = 0; k < 8; k++) paint(head, CO(0.055, k === 7 ? 0.42 : 0.26, 5), 'teeth', s * (0.6 - k * 0.032), -0.42, 0.95 + k * 0.265, PI, 0, 0);
  }
  b.add(head);
  // wings: an arm to the wrist, four long fingers, and one skin scalloped between them
  for (const s of [-1, 1]) {
    const wing = G();
    wing.position.set(s * 1.5, 6.0, 0.4);
    wing.rotation.set(-0.12, s * -0.35, s * 0.42);
    const wrist = [4.1, 1.7, 0.3], tips = [[8.2, 3.6, -0.5], [8.9, 0.6, -1.2], [7.3, -2.2, -1.5], [4.2, -3.0, -1.4]];
    paint(wing, LOFT([[0, 0, 0, 0.42], [s * 1.2, 1.0, 0.25, 0.36], [s * 2.3, 1.15, 0.45, 0.24], [s * wrist[0], wrist[1], wrist[2], 0.22]], 10), scale);
    paint(wing, HORN([[s * 4.05, 1.75, 0.3], [s * 4.3, 2.3, 0.45], [s * 4.75, 2.6, 0.4]], 0.16, 6), 'horn');
    // the spokes the skin hangs from: four fingers and the flank
    const spokes = [...tips, [0.2, -2.2, -0.9]];
    for (const [x, y, z] of tips) paint(wing, LOFT([[s * wrist[0], wrist[1], wrist[2], 0.15], [s * (wrist[0] + x) / 2, (wrist[1] + y) / 2 + 0.28, (wrist[2] + z) / 2 + 0.3, 0.1], [s * x, y, z, 0.03]], 7, 3), dark(red, 0.2));
    const from = (k) => (k < 3.5 ? wrist : [0, 0, 0]);
    const at = (u, r) => { // u runs across the spokes, r outward along them
      const f = u * 4, k = Math.min(3, Math.floor(f)), t = f - k, A = spokes[k], B = spokes[k + 1], a0 = from(k), b0 = from(k + 1);
      const rr = r * (1 - 0.26 * Math.sin(t * PI)), bow = Math.sin(r * PI) * 0.28;
      const q = [0, 1, 2].map((m) => { const p0 = a0[m] + (A[m] - a0[m]) * rr, p1 = b0[m] + (B[m] - b0[m]) * rr; return p0 + (p1 - p0) * t; });
      return [s * q[0], q[1] + bow, q[2] + bow - Math.sin(t * PI) * 0.35 * r];
    };
    paint(wing, SHEET((u, v) => (s > 0 ? at(u, v) : at(1 - u, v)), 24, 7, 0.03), (v) => mix(0xc06030, 0x5a1810, 0.2 + v.t * 0.75));
    b.add(wing);
  }
  // the tail ends in a blade
  paint(b, LOFT([[3.8, 0.5, -12.4, 0.1, 0.1], [4.25, 0.5, -13.1, 0.5, 0.08], [4.7, 0.5, -14.0, 0.02, 0.02]], 6, 2, [1, 0, 0]), (v) => mix(0x5a1410, hue('horn'), v.t));
  shade(b, 0.55);
  return g;
}
