import * as THREE from 'three';
import { G, add, SP, TO, CY, dyn } from './geom.js';
import { LOFT, RB, ROBE, SHEET, facet, shape, paint, mix, hue, shade } from './sculpt.js';
import { creature, arm, biped, hold, blade, face, headShape, belt, cloak, DOME } from './creatures.js';

// The four heroes as figures on the map, for the tactical game. Sculpted like the creatures
// (creatures.js): one moving group facing +z, with the weapon arm as a second moving part that
// swings when the hero attacks. Real-sized: about 6 ft tall on a 5 ft square. Each one has a
// colour that reads from above: the fighter red, the rogue green, the wizard blue, the cleric white
// and gold.
const PI = Math.PI;
const dark = (c, k = 0.3) => mix(hue(c), 0x000000, k);
// chain mail: rows of links, light and dark
const mail = (v) => mix(0x9298a2, 0x3a3e46, 0.5 + 0.5 * Math.sin(v.y * 42) * Math.sin((v.x + v.z) * 38));

// a heater shield: flat top, pointed foot, bowed to turn a blow. Built with its face along +y like
// a round shield, so it goes on the arm the same way.
function heater(w, h, faceC, rimC) {
  const half = (t) => (w / 2) * (t < 0.45 ? 1 : Math.sqrt(Math.max(0, 1 - ((t - 0.45) / 0.55) ** 2)) * 0.98 + 0.02);
  const at = (u, t, grow = 1) => { const x = (u - 0.5) * 2 * half(t) * grow; return [x, 0.16 - (x / w) ** 2 * 0.7, (t - 0.45) * h * grow]; };
  const g = G();
  paint(g, SHEET((u, v) => at(u, v), 12, 14, 0.07), faceC);
  const rim = [];
  for (let k = 0; k <= 5; k++) rim.push([...at(k / 5, 0), 0.05]);
  for (let k = 1; k <= 12; k++) rim.push([...at(1, k / 12), 0.05]);
  for (let k = 11; k >= 0; k--) rim.push([...at(0, k / 12), 0.05]);
  paint(g, LOFT(rim, 6, 1), rimC);
  return g;
}

// a shield on the left forearm, held across the front of the body (its face is built along +y)
function strap(b, shield, x, y) {
  const holder = G();
  holder.position.set(x, y, 0.55);
  holder.rotation.y = -0.55;
  shield.rotation.x = PI / 2;
  holder.add(shield);
  b.add(holder);
  return holder;
}
// a shoulder guard of overlapping plates
function pauldron(b, s, x, y, r, c, metal, edge) {
  for (let k = 0; k < 3; k++) {
    paint(b, shape(DOME(r * (1 - k * 0.07), 0.48, 16), (v) => { v.z *= 1.02; v.y *= 0.9; }), c, s * (x + k * 0.07), y - k * 0.13, 0, 0, 0, -s * (0.32 + k * 0.3), metal);
    if (edge) paint(b, TO(r * (1 - k * 0.07), 0.018, 5, 18), edge, s * (x + k * 0.07), y - k * 0.13, 0, PI / 2, s * (0.32 + k * 0.3), 0);
  }
}
const pouch = (b, x, y, z, c = 'darkLeather', s = 1) => { paint(b, RB(0.2 * s, 0.22 * s, 0.13 * s, 0.04 * s), c, x, y, z); paint(b, RB(0.21 * s, 0.09 * s, 0.145 * s, 0.03 * s), dark(c, 0.25), x, y + 0.075 * s, z); paint(b, SP(0.02 * s, 5, 4), 'brass', x, y + 0.04 * s, z + 0.075 * s); };

export function fighter() {
  const [g, b] = creature();
  const hip = 2.75, torso = 2.1;
  const { head, handR, top } = biped(b, { skin: 'skin', hip, torso, sw: 0.78, lr: 0.28, ar: 0.225, hr: 0.4, wear: mail, sleeve: mail, legs: 0x4a3a2c, glove: 'darkLeather', fwd: 0.06, headOpts: { jaw: 0.22, chin: 0.1 }, outR: 0.46 });
  face(head, 0.4, 'skin', 'hair');
  paint(head, LOFT([[-0.24, -0.16, 0.26, 0.05, 0.07], [-0.13, -0.3, 0.38, 0.05, 0.07], [0, -0.34, 0.42, 0.05, 0.08], [0.13, -0.3, 0.38, 0.05, 0.07], [0.24, -0.16, 0.26, 0.05, 0.07]], 7), 'hair'); // a short beard
  // an open helm with a nose guard, cheek plates and a red crest
  paint(head, shape(DOME(0.46, 0.54, 18), (v) => { v.x *= 0.94; v.z *= 1.06; }), 'steel', 0, 0.05, -0.03);
  paint(head, TO(0.455, 0.035, 6, 24), 'brass', 0, 0.09, -0.03, PI / 2, 0, 0).scale.set(0.95, 1.07, 1);
  paint(head, LOFT([[0, 0.28, 0.42, 0.04, 0.03], [0, 0.08, 0.485, 0.045, 0.03], [0, -0.1, 0.49, 0.05, 0.03]], 6), 'steel');
  for (const s of [-1, 1]) paint(head, LOFT([[s * 0.4, 0.1, 0.02, 0.18, 0.03], [s * 0.405, -0.12, 0.05, 0.17, 0.03], [s * 0.35, -0.32, 0.13, 0.07, 0.03]], 7, 2, [0, 0, 1]), 'steel');
  paint(head, LOFT([[0, 0.4, 0.3, 0.035, 0.06], [0, 0.6, 0.12, 0.05, 0.13], [0, 0.66, -0.15, 0.055, 0.17], [0, 0.52, -0.45, 0.05, 0.16], [0, 0.2, -0.62, 0.035, 0.1], [0, -0.1, -0.64, 0.01, 0.03]], 8, 3), (v) => mix(0xc02a24, 0x4a0c0c, 0.5 + 0.5 * Math.sin(v.t * 46)));
  // breastplate over mail, tassets, a red tabard and cloak
  const plate = (v) => mix(hue('steel'), 0xf4f6fa, 0.5 * Math.max(0, 1 - Math.abs(v.x) * 7) * Math.max(0, v.nz));
  paint(b, LOFT([[0, hip + 0.55, 0.02, 0.55, 0.4, 0.25], [0, hip + 0.62, 0.03, 0.6, 0.45, 0.25], [0, hip + 1.05, 0.08, 0.76, 0.56, 0.25], [0, hip + 1.5, 0.08, 0.81, 0.55, 0.25], [0, hip + 1.85, 0.06, 0.7, 0.45, 0.2], [0, hip + 1.98, 0.05, 0.5, 0.36]], 20), plate, 0, 0, 0, 0, 0, 0, true);
  paint(b, TO(0.3, 0.05, 6, 18), 'steel', 0, top - 0.02, 0.05, PI / 2 - 0.1, 0, 0);
  for (const s of [-1, 1]) {
    pauldron(b, s, 0.84, top - 0.12, 0.36, 'steel', true, 'brass');
    for (let k = 0; k < 2; k++) paint(b, LOFT([[s * 0.5, hip + 0.08 - k * 0.24, 0.16, 0.26, 0.05], [s * 0.56, hip - 0.24 - k * 0.24, 0.2, 0.29, 0.05]], 8, 1, [0, 0, 1]), 'steel');
    paint(b, shape(DOME(0.17, 0.5, 10), (v) => { v.y *= 0.8; }), 'steel', s * 0.42, hip * 0.5, (s > 0 ? -0.1 : 0.1) + 0.2, PI / 2, 0, 0); // knee
  }
  for (const [z, l] of [[0.44, 1.55], [-0.42, 1.45]]) paint(b, SHEET((u, v) => [(u - 0.5) * (0.62 + v * 0.16) * Math.sign(z), hip + 0.45 - v * l, z + Math.sign(z) * (0.02 + v * 0.1 + Math.sin(u * 12) * 0.025 * v)], 8, 14, 0.035), (v) => (v.t > 0.9 ? hue('gold') : mix(hue('red'), 0x000000, v.t * 0.3)));
  belt(b, hip + 0.42, 0.61, 0.46, 0.17, 'leather');
  pouch(b, 0.4, hip + 0.28, 0.4);
  cloak(b, top + 0.02, 4.0, 0.68, 0.95, -0.42, 'red');
  for (const s of [-1, 1]) paint(b, SP(0.075, 8, 6), 'gold', s * 0.52, top - 0.02, 0.36);
  // a handaxe on the hip, a heavy crossbow across the back
  const axe = G();
  paint(axe, LOFT([[0, -0.7, 0, 0.045], [0, 0.2, 0.02, 0.035], [0, 0.72, 0, 0.045]], 7), 'wood');
  paint(axe, LOFT([[-0.06, 0.55, 0, 0.05, 0.08], [0.1, 0.55, 0, 0.035, 0.09], [0.34, 0.52, 0, 0.006, 0.23]], 6, 2, [0, 0, 1]), 'steel');
  axe.position.set(-0.66, hip - 0.05, 0.12);
  axe.rotation.set(0, 0, 0.15);
  b.add(axe);
  const xbow = G();
  paint(xbow, LOFT([[0, -1.1, 0, 0.12, 0.07, 0.4], [0, -0.5, 0, 0.06, 0.07, 0.4], [0, 1.0, 0, 0.07, 0.08, 0.4]], 8), 'wood');
  paint(xbow, LOFT([[-0.95, 0.55, 0.03, 0.03], [-0.5, 0.85, 0.03, 0.05], [0, 0.95, 0.03, 0.065], [0.5, 0.85, 0.03, 0.05], [0.95, 0.55, 0.03, 0.03]], 7), 'blackIron');
  paint(xbow, CY(0.012, 0.012, 1.9, 4), 'rope', 0, 0.55, 0.05, 0, 0, PI / 2);
  xbow.position.set(0, top - 0.85, -0.66);
  xbow.rotation.set(0.12, 0, 0.75);
  b.add(xbow);
  // longsword raised, shield in front
  hold(handR, blade(3.1, 0.17, 'steel', 'brass'));
  const sh = heater(1.35, 2.0, 'red', 'steel');
  paint(sh, LOFT([[0, 0.19, -0.75, 0.06, 0.02], [0, 0.2, 0, 0.07, 0.02], [0, 0.19, 0.9, 0.04, 0.02]], 6, 2, [1, 0, 0]), 'gold');
  paint(sh, LOFT([[-0.55, 0.075, -0.3, 0.06, 0.02], [0, 0.2, -0.3, 0.07, 0.02], [0.55, 0.075, -0.3, 0.06, 0.02]], 6, 3, [0, 0, 1]), 'gold');
  paint(sh, DOME(0.15), 'gold', 0, 0.18, -0.3);
  strap(b, sh, -0.95, hip + 0.85);
  shade(b);
  return g;
}

export function rogue() {
  const [g, b] = creature();
  const hip = 2.7, torso = 1.98, L = 'leather', green = 'green';
  const { head, handR, handL, top } = biped(b, { skin: 'skinWarm', hip, torso, sw: 0.66, lr: 0.235, ar: 0.185, hr: 0.38, wear: 0x5a3c26, sleeve: 0x3f5236, lower: 'darkLeather', legs: 0x3a3228, boots: 0x33241a, glove: 'darkLeather', fwd: 0.1, headOpts: { jaw: 0.34 }, outR: 0.38, stance: 1.6, bendL: -0.55 });
  face(head, 0.38, 'skinWarm', 'hair');
  // a deep green hood, and a scarf drawn up over the mouth and nose
  paint(head, shape(SP(0.48, 20, 14), (v) => {
    const f = v.z / 0.48;
    v.y *= 1.08;
    if (f > 0.42) { const q = Math.min(1, (f - 0.42) / 0.25); v.z = 0.3 - q * 0.36; v.x *= 1 - q * 0.1; } // open at the front
    if (f < 0 && v.y > -0.1) { v.z -= (v.y + 0.1) * 0.55; }
  }), (v) => mix(hue(green), 0x000000, v.nz > 0.3 && Math.hypot(v.x, v.y) < 0.36 ? 0.75 : 0.05), 0, 0.05, -0.04);
  paint(head, TO(0.4, 0.045, 6, 22), dark(green, 0.15), 0, 0.05, 0.25).scale.set(0.98, 1.16, 1);
  paint(head, LOFT([[0, -0.02, 0.1, 0.36, 0.34], [0, -0.16, 0.11, 0.37, 0.36], [0, -0.32, 0.07, 0.36, 0.35], [0, -0.48, 0.0, 0.4, 0.36], [0, -0.55, 0, 0.3]], 14), (v) => mix(0x7a2a22, 0x000000, 0.2 + 0.2 * Math.sin(v.y * 34 + v.x * 6)));
  // a hooded mantle, a short cloak, a laced leather jerkin with a skirt
  paint(b, ROBE([[0.5, top - 0.66, 1.2], [0.94, top - 0.6, 1.0], [0.86, top - 0.3, 0.5], [0.58, top + 0.04, 0.1], [0.28, top + 0.24, 0]], 10, 0.07, 36, 0.72), (v) => mix(hue(green), 0x000000, v.y < top - 0.55 ? 0.35 : 0.06), 0, 0, 0.02);
  cloak(b, top - 0.12, 2.7, 0.62, 0.78, -0.4, green, 0.25);
  paint(b, ROBE([[0.5, hip - 0.52, 1.2], [0.66, hip - 0.46, 1.1], [0.6, hip - 0.1, 0.5], [0.53, hip + 0.32, 0]], 9, 0.08, 32, 0.76), (v) => mix(0x5a3c26, 0x000000, v.y < hip - 0.38 ? 0.4 : 0.12));
  for (let k = 0; k < 5; k++) for (const s of [-1, 1]) paint(b, LOFT([[-s * 0.07, hip + 0.55 + k * 0.17, 0.41 + k * 0.006, 0.012], [s * 0.07, hip + 0.66 + k * 0.17, 0.41 + k * 0.006, 0.012]], 4, 1), 'rope'); // laces
  paint(b, LOFT([[-0.5, top - 0.15, 0.2, 0.03, 0.06], [-0.1, hip + 1.1, 0.46, 0.03, 0.06], [0.5, hip + 0.4, 0.28, 0.03, 0.06]], 6, 3, [0, 0, 1]), 'darkLeather');
  belt(b, hip + 0.3, 0.54, 0.42, 0.15, 'darkLeather', 'silver');
  pouch(b, -0.2, hip + 0.18, 0.44); pouch(b, 0.27, hip + 0.16, 0.42, L, 1.15);
  for (const s of [-1, 1]) {
    const d = blade(0.5, 0.08, 'steel', 'silver');
    d.position.set(s * 0.52, hip + 0.18, 0.22);
    d.rotation.set(PI, 0, s * 0.2);
    paint(d, LOFT([[0, 0.12, 0, 0.055, 0.035], [0, 0.45, 0, 0.05, 0.032], [0, 0.72, 0, 0.012, 0.012]], 7, 1), 'darkLeather');
    b.add(d);
    paint(b, LOFT([[s * 0.32, hip * 0.7, 0.24 + (s < 0 ? 0.05 : -0.08), 0.03], [s * 0.6, hip * 0.72, 0, 0.03]], 5, 1), 'darkLeather'); // thigh strap
  }
  // a quiver and a bow on the back
  const quiver = G();
  paint(quiver, LOFT([[0, -0.75, 0, 0.11], [0, -0.6, 0, 0.14], [0, 0.6, 0, 0.17], [0, 0.72, 0, 0.185], [0, 0.72, 0, 0.14]], 10, 1), L);
  for (const y of [-0.35, 0.45]) paint(quiver, LOFT([[0, y - 0.04, 0, 0.165], [0, y + 0.04, 0, 0.18]], 10, 1), 'darkLeather');
  for (let k = 0; k < 6; k++) {
    const x = Math.cos(k * 1.05) * 0.09, z = Math.sin(k * 1.05) * 0.09;
    paint(quiver, CY(0.012, 0.012, 0.5, 4), 'wood', x, 0.9, z);
    for (let f = 0; f < 3; f++) paint(quiver, LOFT([[0, 0, 0, 0.008, 0.02], [0, 0.08, 0, 0.008, 0.045], [0, 0.24, 0, 0.006, 0.05]], 4, 1), k % 2 ? 0xe8e0d0 : 'red', x + Math.sin(f * 2.1) * 0.035, 0.92, z + Math.cos(f * 2.1) * 0.035, 0, f * 2.1, 0);
  }
  quiver.position.set(0.3, top - 0.72, -0.62);
  quiver.rotation.set(-0.12, 0, -0.38);
  b.add(quiver);
  const bow = G();
  paint(bow, LOFT([[-0.42, 1.55, 0, 0.022], [-0.3, 1.38, 0, 0.03], [-0.02, 0.75, 0, 0.042], [0.0, 0, 0, 0.05], [-0.02, -0.75, 0, 0.042], [-0.3, -1.38, 0, 0.03], [-0.42, -1.55, 0, 0.022]], 7, 3), 'wood');
  paint(bow, LOFT([[0, -0.16, 0, 0.056], [0, 0.16, 0, 0.056]], 7, 1), 'darkLeather');
  paint(bow, CY(0.01, 0.01, 2.95, 4), 'rope', -0.37, 0, 0);
  bow.position.set(-0.05, top - 1.05, -0.74);
  bow.rotation.set(0, 0, -0.55);
  b.add(bow);
  // shortsword raised, a long dagger held low in the left hand
  hold(handR, blade(1.95, 0.14, 'steel', 'silver'));
  hold(handL, blade(0.95, 0.11, 'steel', 'silver'), 0.3);
  shade(b);
  return g;
}

export function wizard() {
  const [g, b] = creature();
  const blue = 0x31509e, trim = 'gold';
  // a long blue robe with a gold hem, open over a pale one, a rope belt, a book on a strap
  paint(b, ROBE([[1.02, 0.03, 1.2], [0.97, 0.16, 1.2], [0.965, 0.19, 1.2], [0.86, 0.9, 1.1], [0.74, 1.8, 0.8], [0.58, 2.75, 0.25], [0.56, 2.95, 0.1], [0.68, 3.5, 0.12], [0.72, 3.95, 0.05], [0.52, 4.35, 0], [0.24, 4.58, 0], [0.02, 4.6, 0]], 11, 0.12, 44, 0.8), (v) => (v.y < 0.18 ? hue(trim) : mix(blue, 0x0a1230, 0.12 + 0.1 * Math.sin(v.y * 3))));
  paint(b, SHEET((u, v) => { const y = 4.3 - v * 4.2, r = v < 0.32 ? 0.6 : 0.5 + (v - 0.32) * 0.55; return [(u - 0.5) * (0.26 + v * 0.42), y, r * (v < 0.1 ? 0.75 + v * 2.5 : 1) + 0.035]; }, 5, 14, 0.03), (v) => mix(0xd8cfb4, 0x000000, 0.15 * v.t));
  for (const s of [-1, 1]) paint(b, LOFT([[s * 0.13, 4.3, 0.47, 0.035, 0.02], [s * 0.16, 3.85, 0.64, 0.035, 0.02], [s * 0.2, 2.95, 0.55, 0.035, 0.02], [s * 0.26, 1.6, 0.78, 0.035, 0.02], [s * 0.34, 0.12, 0.92, 0.035, 0.02]], 6, 3, [1, 0, 0]), trim);
  paint(b, TO(0.59, 0.05, 6, 22), 'rope', 0, 2.9, 0, PI / 2, 0, 0).scale.y = 0.83;
  for (const [x, l] of [[-0.3, 1.1], [-0.4, 0.85]]) { paint(b, LOFT([[x, 2.9, 0.42, 0.032], [x - 0.03, 2.9 - l * 0.6, 0.62, 0.028], [x, 2.9 - l, 0.68, 0.03]], 6), 'rope'); paint(b, SP(0.06, 7, 5), 'rope', x, 2.88 - l, 0.68); }
  const book = G();
  paint(book, RB(0.5, 0.62, 0.17, 0.03), 0x7a2420); paint(book, RB(0.45, 0.56, 0.12, 0.02), 'parchment', 0.045, 0, 0);
  for (const y of [-0.18, 0.18]) paint(book, RB(0.52, 0.05, 0.185, 0.012), 'gold', 0, y, 0);
  book.position.set(0.64, 2.45, 0.12); book.rotation.set(0, 0.9, -0.08);
  b.add(book);
  paint(b, LOFT([[-0.52, 4.18, 0.1, 0.03, 0.055], [-0.1, 3.6, 0.68, 0.03, 0.055], [0.62, 2.75, 0.2, 0.03, 0.055]], 6, 4, [0, 0, 1]), 'leather');
  for (const [x, c] of [[-0.52, 0xc03a3a], [-0.62, 0x3aa05a]]) { paint(b, LOFT([[x, 2.55, 0.18, 0.03], [x, 2.6, 0.18, 0.075], [x, 2.72, 0.18, 0.06], [x, 2.8, 0.18, 0.025]], 8), c); paint(b, CY(0.03, 0.03, 0.06, 6), 'wood', x, 2.83, 0.18); }
  // the head: a long grey beard and brows, a wide hat with a tall bent crown
  const head = G();
  head.position.set(0, 5.0, 0.07);
  paint(b, LOFT([[0, 4.45, 0.02, 0.2], [0, 4.85, 0.05, 0.18]], 9, 1), 'skin');
  paint(head, headShape(0.39, { jaw: 0.3 }), 'skin');
  face(head, 0.39, 'skin', 'hairGrey');
  const hair = (v) => mix(hue('hairGrey'), 0x5a5650, 0.5 + 0.5 * Math.sin(v.x * 40 + v.y * 5));
  paint(head, LOFT([[0, -0.1, 0.24, 0.3, 0.13], [0, -0.3, 0.31, 0.29, 0.16], [0, -0.62, 0.42, 0.22, 0.13], [0.03, -1.0, 0.5, 0.13, 0.09], [0.06, -1.35, 0.52, 0.01]], 12, 3), hair);
  for (const s of [-1, 1]) {
    paint(head, LOFT([[0, -0.1, 0.42, 0.05], [s * 0.16, -0.17, 0.42, 0.06], [s * 0.32, -0.36, 0.37, 0.015]], 6), hair); // moustache
    paint(head, LOFT([[s * 0.32, 0.18, -0.08, 0.1, 0.14], [s * 0.36, -0.2, -0.1, 0.1, 0.16], [s * 0.34, -0.6, -0.12, 0.07, 0.1], [s * 0.36, -0.75, -0.1, 0.01]], 8), hair);
  }
  const hat = (v) => mix(blue, 0x0a1230, 0.15 + 0.12 * Math.sin(v.y * 9 + v.x * 4));
  paint(head, SHEET((u, v) => { const a = -u * PI * 2, r = 0.36 + v * 0.7; return [Math.sin(a) * r, 0.27 + Math.sin(a * 2 + 0.6) * 0.09 * v - 0.12 * v * v + Math.cos(a) * -0.05 * v, Math.cos(a) * r]; }, 28, 3, 0.045), hat);
  paint(head, LOFT([[0, 0.22, 0, 0.43], [0, 0.45, -0.02, 0.41], [0.01, 0.85, -0.08, 0.3], [0.02, 1.2, -0.2, 0.2], [-0.02, 1.42, -0.42, 0.13], [-0.1, 1.42, -0.72, 0.07], [-0.16, 1.28, -0.92, 0.012]], 14, 3), hat);
  paint(head, LOFT([[0, 0.28, -0.005, 0.44], [0, 0.32, -0.01, 0.455], [0, 0.42, -0.02, 0.44], [0, 0.44, -0.02, 0.41]], 16, 1), trim);
  paint(head, CY(0.08, 0.08, 0.03, 5), 'silver', 0, 0.37, 0.45, PI / 2, 0, 0);
  b.add(head);
  // a hand raised with a ball of light; the staff in the casting arm
  const sl = { len: 1.98, r: 0.165, skin: 'skin', cuff: blue, lower: blue, wide: blue };
  const left = arm(b, { x: -0.72, y: 4.08, ...sl, up: -0.9, bend: -1.2, out: 0.15, open: true });
  add(left.hand, SP(0.18, 12, 10), 'eyeBlue', 0.02, -0.28, 0.42);
  const right = arm(b, { x: 0.72, y: 4.08, ...sl, up: -0.55, bend: -0.55 });
  dyn(right.root, { arm: true });
  const staff = G();
  paint(staff, LOFT([[0, -2.4, 0, 0.055], [0.03, -1.0, 0, 0.06], [-0.02, 0.4, 0.02, 0.065], [0.02, 2.0, 0, 0.07], [0, 3.6, 0, 0.08], [0, 3.95, 0, 0.09]], 8, 3), (v) => mix(hue('wood'), 0x1a0e06, 0.35 + 0.3 * Math.sin(v.y * 12 + v.x * 40)));
  paint(staff, LOFT([[0, 3.85, 0, 0.09], [0.22, 4.05, 0, 0.07], [0.31, 4.38, 0, 0.06], [0.14, 4.7, 0, 0.055], [-0.12, 4.68, 0, 0.045], [-0.2, 4.45, 0, 0.03], [-0.12, 4.34, 0, 0.012]], 8, 4, [0, 0, 1]), 'wood'); // a crook
  for (const y of [3.7, 3.82]) paint(staff, TO(0.09, 0.02, 5, 12), 'gold', 0, y, 0, PI / 2, 0, 0);
  add(staff, new THREE.OctahedronGeometry(0.17, 0), 'crystal', 0.06, 4.36, 0).scale.y = 1.35;
  hold(right.hand, staff, -0.47);
  shade(b);
  return g;
}

export function cleric() {
  const [g, b] = creature();
  const hip = 2.7, torso = 2.12, white = 'linen';
  const { head, handR, top } = biped(b, { skin: 'skinDeep', hip, torso, sw: 0.76, lr: 0.28, ar: 0.22, hr: 0.4, wear: mail, sleeve: mail, legs: mail, boots: 0x4a3626, glove: 'skinDeep', fwd: 0.06, headOpts: { jaw: 0.24 }, outR: 0.46 });
  face(head, 0.4, 'skinDeep', 'hair');
  // a mail hood framing the face, a gold circlet
  paint(head, shape(SP(0.47, 20, 14), (v) => {
    const f = v.z / 0.47;
    if (f > 0.5) { const q = Math.min(1, (f - 0.5) / 0.25); v.z = 0.26 - q * 0.3; }
  }), mail, 0, 0.04, -0.03);
  paint(head, TO(0.375, 0.05, 6, 22), mail, 0, 0.02, 0.24).scale.set(0.96, 1.12, 1);
  paint(head, LOFT([[0, -0.3, -0.03, 0.37, 0.36], [0, -0.48, -0.04, 0.46, 0.42], [0, -0.68, -0.05, 0.66, 0.5], [0, -0.7, -0.05, 0.5, 0.4]], 18), mail);
  paint(head, TO(0.45, 0.035, 6, 24), 'gold', 0, 0.23, -0.02, PI / 2 - 0.12, 0, 0);
  paint(head, SP(0.06, 8, 6), 0x3a6aff, 0, 0.285, 0.43, 0, 0, 0, true);
  // a long white surcoat edged in gold, with a gold sun on the chest
  const coat = (v) => (v.y < 0.1 ? hue('gold') : mix(hue(white), 0x6a5a40, v.y < 0.6 ? 0.12 : 0.02));
  paint(b, ROBE([[0.82, 0, 1.2], [0.8, 0.09, 1.2], [0.798, 0.12, 1.2], [0.72, 0.7, 0.9], [0.63, 1.4, 0.35], [0.6, 1.62, 0.1], [0.72, 2.3, 0.1], [0.82, 2.85, 0], [0.76, 3.15, 0], [0.5, 3.4, 0], [0.3, 3.44, 0]], 9, 0.12, 40, 0.76), coat, 0, hip - 1.45, 0.02);
  belt(b, hip + 0.2, 0.63, 0.49, 0.19, 'leather', 'gold');
  pouch(b, 0.36, hip + 0.02, 0.5, 'leather', 1.1);
  for (const [x, r] of [[-0.36, 0.09], [-0.52, 0.075]]) { paint(b, LOFT([[x, hip - 0.18, 0.46, r * 0.8], [x, hip - 0.08, 0.46, r], [x, hip + 0.03, 0.46, r * 0.35]], 8), 0x6aa0c8); paint(b, CY(r * 0.35, r * 0.35, 0.06, 6), 'wood', x, hip + 0.06, 0.46); }
  const sun = (parent, r, y, z, up) => {
    const s = G();
    paint(s, LOFT([[0, 0, 0, r], [0, 0.03, 0, r], [0, 0.05, 0, r * 0.7]], 16, 1), 'gold');
    for (let k = 0; k < 12; k++) paint(s, LOFT([[0, 0.012, r * 1.12, r * 0.17, 0.015], [0, 0.012, r * (k % 2 ? 1.65 : 2.1), 0.006, 0.006]], 4, 1, [1, 0, 0]), 'gold', 0, 0, 0, 0, k * PI / 6, 0);
    s.position.set(0, y, z); if (!up) s.rotation.x = PI / 2 - 0.08;
    parent.add(s);
  };
  sun(b, 0.18, hip + 1.2, 0.615, false);
  for (const s of [-1, 1]) pauldron(b, s, 0.82, top - 0.1, 0.34, white, false, 'gold');
  cloak(b, top - 0.02, 3.5, 0.6, 0.85, -0.44, 0xc9b88a, 0.3);
  // a flanged mace raised, a round shield with the sun
  const mace = G();
  paint(mace, LOFT([[0, -0.42, 0, 0.05], [0, 0.3, 0, 0.045], [0, 1.45, 0, 0.05]], 8), 'darkWood');
  for (let k = 0; k < 4; k++) paint(mace, TO(0.052, 0.012, 5, 9), 'leather', 0, -0.25 + k * 0.12, 0, PI / 2, 0, 0);
  paint(mace, LOFT([[0, 1.3, 0, 0.07], [0, 1.45, 0, 0.1], [0, 1.85, 0, 0.09], [0, 1.98, 0, 0.07], [0, 2.14, 0, 0.012]], 10), 'blackIron');
  for (let k = 0; k < 7; k++) { const a = (k / 7) * PI * 2; paint(mace, facet(LOFT([[0.08, 1.38, 0, 0.05, 0.02], [0.15, 1.52, 0, 0.13, 0.02], [0.18, 1.68, 0, 0.17, 0.02], [0.13, 1.86, 0, 0.1, 0.02], [0.08, 1.96, 0, 0.03, 0.02]], 4, 1, [1, 0, 0])), 'steel', 0, 0, 0, 0, a, 0); }
  paint(mace, SP(0.08, 8, 6), 'gold', 0, -0.46, 0);
  hold(handR, mace);
  const sh = G();
  paint(sh, shape(CY(0.95, 0.95, 0.08, 28), () => {}), white);
  paint(sh, shape(DOME(0.95, 0.5, 26), (v) => { v.y *= 0.16; }), (v) => mix(hue(white), 0x6a5a40, 0.1 * Math.hypot(v.x, v.z)), 0, 0.03, 0);
  paint(sh, TO(0.95, 0.06, 7, 30), 'gold', 0, 0.02, 0, PI / 2, 0, 0);
  sun(sh, 0.27, 0.165, 0, true);
  strap(b, sh, -0.95, hip + 0.95);
  shade(b);
  return g;
}

export const HEROES = { fighter, rogue, wizard, cleric };
// the colour of each hero's ring on the floor, and of its name in the game
export const HERO_COLOUR = { fighter: 0xd8503e, rogue: 0x5cc47a, wizard: 0x6a8cff, cleric: 0xf2d26a };
