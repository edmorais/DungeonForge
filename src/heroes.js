import * as THREE from 'three';
import { G, add, BX, CY, SP, CO, TO, LA, dyn } from './geom.js';
import { mat } from './materials.js';
import { creature, arm, biped, hold, blade, eyes, DOME } from './creatures.js';

// The four heroes as figures on the map, for the tactical game. Built like the creatures
// (creatures.js): one moving group facing +z, with the weapon arm as a second moving part that
// swings when the hero attacks. Real-sized: about 6 ft tall on a 5 ft square. Each one has a
// colour that reads from above: the fighter red, the rogue green, the wizard blue, the cleric white
// and gold.
const PI = Math.PI;

// a simple face: small dark eyes, a nose, brows; `hairMat` adds short hair
function face(head, hr, skin, hairMat) {
  eyes(head, 'pitBlack', hr * 0.33, hr * 0.12, hr * 0.9, hr * 0.085);
  add(head, CO(hr * 0.13, hr * 0.34, 5), skin, 0, -hr * 0.06, hr * 0.98, PI / 2, 0, 0);
  if (hairMat) {
    add(head, BX(hr * 0.3, hr * 0.06, hr * 0.08), hairMat, -hr * 0.33, hr * 0.3, hr * 0.88);
    add(head, BX(hr * 0.3, hr * 0.06, hr * 0.08), hairMat, hr * 0.33, hr * 0.3, hr * 0.88);
  }
}

// sleeves: the arm that holds `hand` dressed in `m` (the hand too when `gloves`)
function sleeves(hand, m, gloves = false) {
  const material = mat(m);
  hand.parent.parent.traverse((o) => { if (o.isMesh && (gloves || o.parent !== hand)) o.material = material; });
}
// the weapon arm turned out to the side, so the raised weapon does not hide the face
function armOut(hand, out = 0.38) { hand.parent.parent.rotation.z += out; }

// a heater shield: flat top, pointed foot. Built with its face along +y like a round shield, so
// it goes into the hand the same way.
function heater(w, h, faceMat, rimMat) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, h * 0.45);
  s.lineTo(w / 2, h * 0.45);
  s.lineTo(w / 2, -h * 0.05);
  s.quadraticCurveTo(w / 2, -h * 0.4, 0, -h * 0.55);
  s.quadraticCurveTo(-w / 2, -h * 0.4, -w / 2, -h * 0.05);
  s.closePath();
  const g = G();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.03, bevelSegments: 1, curveSegments: 8 });
  geo.rotateX(-PI / 2);
  add(g, geo, faceMat, 0, -0.05, 0);
  const rim = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false, curveSegments: 8 });
  rim.rotateX(-PI / 2);
  add(g, rim, rimMat, 0, -0.09, 0).scale.set(1.08, 1, 1.06);
  return g;
}

// a shield on the left forearm, held across the front of the body (its face is built along +y)
function strap(b, shield, x, y) {
  const holder = G();
  holder.position.set(x, y, 0.5);
  holder.rotation.y = -0.55;
  shield.rotation.x = PI / 2;
  holder.add(shield);
  b.add(holder);
  return holder;
}

export function fighter() {
  const [g, b] = creature();
  const hip = 2.75, torso = 2.15;
  const { head, handR, handL, top } = biped(b, { skin: 'skin', hip, torso, sw: 0.8, lr: 0.3, ar: 0.23, hr: 0.42, wear: 'mail', legs: 'leather', fwd: 0.06 });
  face(head, 0.42, 'skin', 'hair');
  sleeves(handR, 'mail', true); sleeves(handL, 'mail', true); armOut(handR);
  // an open helm with a nose guard and a red plume
  add(head, DOME(0.47, 0.55), 'plate', 0, 0.02, -0.02);
  add(head, CY(0.48, 0.5, 0.07, 14), 'plate', 0, 0.06, -0.02);
  add(head, BX(0.07, 0.36, 0.06), 'plate', 0, 0.05, 0.47);
  for (const s of [-1, 1]) add(head, BX(0.06, 0.42, 0.3), 'plate', s * 0.45, -0.14, 0.02);
  add(head, BX(0.08, 0.22, 0.6), 'redCloth', 0, 0.55, -0.08);
  // breastplate over mail, shoulder plates, a red tabard and cloak, a belt
  add(b, LA([[0, 0], [0.58, 0], [0.74, 0.75], [0.66, 1.1], [0, 1.16]], 12), 'plate', 0, hip + 0.84, 0.02).scale.z = 0.7;
  for (const s of [-1, 1]) {
    add(b, DOME(0.36, 0.55), 'plate', s * 0.86, top - 0.04, 0, 0, 0, -s * 0.35);
    add(b, DOME(0.3, 0.5), 'plate', s * 0.92, top - 0.2, 0, 0, 0, -s * 0.6);
  }
  add(b, BX(0.62, 1.5, 0.05), 'redCloth', 0, hip - 0.15, 0.36, -0.05, 0, 0);
  add(b, BX(0.62, 1.4, 0.05), 'redCloth', 0, hip - 0.1, -0.36, 0.05, 0, 0);
  add(b, CY(0.62, 0.64, 0.24, 12), 'leather', 0, hip + 0.18, 0).scale.z = 0.7;
  add(b, BX(0.22, 0.2, 0.08), 'brass', 0, hip + 0.18, 0.45);
  add(b, BX(1.5, 3.9, 0.05), 'redCloth', 0, top - 1.95, -0.52, 0.1, 0, 0); // cloak
  // a handaxe on the hip, a heavy crossbow across the back
  const axe = G();
  add(axe, CY(0.04, 0.045, 1.4, 6), 'darkWood', 0, 0, 0);
  add(axe, BX(0.36, 0.3, 0.05), 'plate', 0.16, 0.55, 0);
  axe.position.set(-0.68, hip - 0.05, 0.12);
  axe.rotation.set(0, 0, 0.15);
  b.add(axe);
  const xbow = G();
  add(xbow, BX(0.16, 2.2, 0.14), 'darkWood', 0, 0, 0);
  add(xbow, BX(1.8, 0.1, 0.1), 'blackIron', 0, 0.9, 0.02);
  add(xbow, CY(0.012, 0.012, 1.7, 4), 'rope', 0, 0.75, 0.05, 0, 0, PI / 2);
  xbow.position.set(0, top - 0.9, -0.62);
  xbow.rotation.set(0.1, 0, 0.75);
  b.add(xbow);
  // longsword raised, shield in front
  hold(handR, blade(3.1, 0.15, 'steel', 'brass'));
  const sh = heater(1.3, 2.0, 'redCloth', 'plate');
  add(sh, BX(0.12, 0.04, 1.4), 'brass', 0, 0.05, 0.05);
  add(sh, BX(0.8, 0.04, 0.12), 'brass', 0, 0.05, -0.3);
  strap(b, sh, -0.95, hip + 0.85);
  return g;
}

export function rogue() {
  const [g, b] = creature();
  const hip = 2.7, torso = 2.0;
  const { head, handR, handL, top } = biped(b, { skin: 'skinWarm', hip, torso, sw: 0.66, lr: 0.26, ar: 0.2, hr: 0.4, wear: 'leather', legs: 'leather', fwd: 0.08 });
  face(head, 0.4, 'skinWarm', 'hair');
  sleeves(handR, 'leather'); sleeves(handL, 'leather'); armOut(handR, 0.3);
  // a deep green hood, and a scarf drawn up over the mouth and nose
  add(head, SP(0.47, 12, 10), 'greenCloth', 0, 0.06, -0.1).scale.set(1.02, 1.08, 1.05);
  add(head, CO(0.28, 0.7, 8), 'greenCloth', 0, 0.2, -0.5, -1.25, 0, 0);
  add(head, CY(0.43, 0.46, 0.34, 12), 'leather', 0, -0.2, 0.04);
  // short cloak, leather vest with straps, a belt of daggers, a quiver and a bow on the back
  add(b, LA([[0, 0], [0.85, 0], [0.72, 0.9], [0.5, 1.6], [0, 1.65]], 12), 'greenCloth', 0, top - 1.55, -0.12).scale.z = 0.6;
  add(b, BX(0.12, 2.1, 0.05), 'leather', 0.15, hip + 1.05, 0.33, 0, 0, 0.5);
  add(b, CY(0.56, 0.58, 0.18, 12), 'leather', 0, hip + 0.12, 0).scale.z = 0.7;
  add(b, BX(0.18, 0.22, 0.08), 'iron', 0, hip + 0.12, 0.4);
  for (const s of [-1, 1]) {
    const d = blade(0.5, 0.07, 'steel', 'leather');
    d.position.set(s * 0.5, hip - 0.05, 0.28);
    d.rotation.set(PI, 0, s * 0.2);
    b.add(d);
  }
  const quiver = G();
  add(quiver, CY(0.16, 0.13, 1.5, 8), 'leather', 0, 0, 0);
  for (let k = 0; k < 4; k++) add(quiver, BX(0.04, 0.3, 0.2), 'redCloth', -0.06 + (k % 2) * 0.12, 0.85, -0.05 + (k >> 1) * 0.1);
  quiver.position.set(0.25, top - 0.85, -0.5);
  quiver.rotation.set(-0.15, 0, -0.35);
  b.add(quiver);
  const bow = G();
  add(bow, TO(1.5, 0.045, 4, 18, PI * 0.82), 'darkWood', 0, 0, 0, 0, 0, PI * 0.59);
  add(bow, CY(0.01, 0.01, 2.9, 3), 'rope', -0.4, 0, 0);
  bow.position.set(-0.05, top - 1.1, -0.62);
  bow.rotation.set(0, 0, -0.55);
  b.add(bow);
  // shortsword raised, a long dagger held low in the left hand
  hold(handR, blade(1.95, 0.12, 'steel', 'blackIron'));
  const dag = blade(0.85, 0.09, 'steel', 'blackIron');
  dag.rotation.set(PI / 2 + 0.3, 0, 0);
  handL.add(dag);
  return g;
}

export function wizard() {
  const [g, b] = creature();
  // a long blue robe with wide sleeves, a rope belt, a book on a strap
  add(b, LA([[0, 0], [0.95, 0], [0.88, 0.12], [0.7, 1.4], [0.6, 2.85], [0.74, 3.6], [0.82, 4.0], [0.5, 4.5], [0.22, 4.62], [0, 4.62]], 14), 'blueCloth', 0, 0, 0).scale.z = 0.82;
  add(b, TO(0.6, 0.05, 5, 14), 'rope', 0, 2.9, 0, PI / 2, 0, 0).scale.y = 0.82;
  add(b, CY(0.04, 0.04, 1.0, 5), 'rope', -0.25, 2.45, 0.46);
  add(b, BX(0.5, 0.62, 0.16), 'redCloth', 0.62, 2.55, 0.05, 0, 0, -0.1);
  add(b, BX(0.44, 0.56, 0.17), 'parchment', 0.64, 2.55, 0.05, 0, 0, -0.1);
  add(b, BX(0.06, 1.9, 0.04), 'leather', 0.1, 3.55, 0.42, 0, 0, -0.55);
  add(b, CY(0.13, 0.13, 0.03, 8), 'silver', 0, 3.95, 0.56, PI / 2 - 0.2, 0, 0); // a clasp
  // the head: grey beard and brows, a wide hat with a tall bent crown
  const head = G();
  head.position.set(0, 5.02, 0.05);
  add(head, SP(0.4, 12, 10), 'skin', 0, 0, 0);
  face(head, 0.4, 'skin', 'hairGrey');
  add(head, CO(0.3, 1.05, 8), 'hairGrey', 0, -0.62, 0.22, PI + 0.25, 0, 0);
  add(head, BX(0.6, 0.12, 0.1), 'hairGrey', 0, -0.2, 0.33);
  add(head, CY(1.05, 1.05, 0.05, 18), 'blueCloth', 0, 0.26, 0, -0.08, 0, 0);
  add(head, CY(0.46, 0.5, 0.42, 14), 'blueCloth', 0, 0.48, -0.03);
  const crown = G();
  crown.position.set(0, 0.68, -0.04);
  crown.rotation.x = -0.25;
  add(crown, CO(0.44, 1.0, 14), 'blueCloth', 0, 0.5, 0);
  const tip = G();
  tip.position.set(0, 0.95, 0);
  tip.rotation.x = -0.6;
  add(tip, CO(0.17, 0.62, 10), 'blueCloth', 0, 0.28, 0);
  crown.add(tip);
  head.add(crown);
  add(head, CY(0.48, 0.5, 0.09, 14), 'paintGold', 0, 0.32, -0.03);
  b.add(head);
  // a hand raised with a ball of light; the staff in the casting arm
  const left = arm(b, { x: -0.68, y: 4.15, len: 1.95, r: 0.16, skin: 'blueCloth', up: -0.9, bend: -1.2, out: 0.15 });
  add(left.hand, SP(0.13, 8, 6), 'skin', 0, 0, 0);
  add(left.hand, SP(0.18, 10, 8), 'eyeBlue', 0, -0.05, 0.32);
  const right = arm(b, { x: 0.68, y: 4.15, len: 1.95, r: 0.16, skin: 'blueCloth', up: -0.55, bend: -0.55 });
  add(right.hand, SP(0.13, 8, 6), 'skin', 0, 0, 0);
  dyn(right.root, { arm: true });
  const staff = G();
  add(staff, CY(0.055, 0.07, 6.6, 6), 'darkWood', 0, 0.9, 0);
  add(staff, TO(0.2, 0.05, 5, 10), 'darkWood', 0, 4.38, 0);
  add(staff, SP(0.15, 10, 8), 'crystal', 0, 4.38, 0);
  hold(right.hand, staff, -0.47);
  return g;
}

export function cleric() {
  const [g, b] = creature();
  const hip = 2.7, torso = 2.15;
  const { head, handR, handL, top } = biped(b, { skin: 'skinDeep', hip, torso, sw: 0.78, lr: 0.3, ar: 0.23, hr: 0.42, wear: 'mail', legs: 'mail', fwd: 0.06 });
  face(head, 0.42, 'skinDeep', 'hair');
  sleeves(handR, 'mail'); sleeves(handL, 'mail'); armOut(handR);
  // a mail hood framing the face, a gold circlet
  add(head, SP(0.48, 12, 10), 'mail', 0, 0.04, -0.1).scale.set(1, 1.04, 1.02);
  add(head, CY(0.5, 0.58, 0.5, 12), 'mail', 0, -0.48, -0.06);
  add(head, TO(0.44, 0.035, 4, 16), 'paintGold', 0, 0.2, 0.02, PI / 2 - 0.15, 0, 0);
  // a long white surcoat with a gold sun, mail sleeves, a belt with a holy symbol
  add(b, LA([[0, 0], [0.78, 0], [0.7, 1.2], [0.64, 1.9], [0.76, 3.0], [0.7, 3.4], [0, 3.45]], 12), 'linen', 0, hip - 1.4, 0).scale.z = 0.7;
  add(b, CY(0.68, 0.7, 0.24, 12), 'leather', 0, hip + 0.2, 0).scale.z = 0.72;
  const sun = G();
  add(sun, CY(0.22, 0.22, 0.04, 14), 'paintGold', 0, 0, 0, PI / 2, 0, 0);
  for (let k = 0; k < 8; k++) add(sun, BX(0.06, 0.2, 0.03), 'paintGold', Math.sin(k * PI / 4) * 0.33, Math.cos(k * PI / 4) * 0.33, 0, 0, 0, -k * PI / 4);
  sun.position.set(0, hip + 1.15, 0.53);
  b.add(sun);
  for (const s of [-1, 1]) add(b, DOME(0.34, 0.55), 'linen', s * 0.84, top - 0.04, 0, 0, 0, -s * 0.35);
  // a flanged mace raised, a round shield with the sun
  const mace = G();
  add(mace, CY(0.05, 0.05, 2.0, 6), 'darkWood', 0, 0.55, 0);
  add(mace, SP(0.22, 10, 8), 'steel', 0, 1.65, 0);
  for (let k = 0; k < 6; k++) add(mace, BX(0.05, 0.42, 0.18), 'steel', Math.cos(k * PI / 3) * 0.2, 1.65, Math.sin(k * PI / 3) * 0.2, 0, -k * PI / 3, 0);
  add(mace, CO(0.08, 0.2, 6), 'steel', 0, 1.94, 0);
  add(mace, SP(0.07, 6, 4), 'brass', 0, -0.47, 0);
  hold(handR, mace);
  const sh = G();
  add(sh, CY(0.95, 0.95, 0.1, 18), 'linen', 0, 0, 0);
  add(sh, TO(0.95, 0.06, 4, 20), 'paintGold', 0, 0.03, 0, PI / 2, 0, 0);
  add(sh, CY(0.3, 0.3, 0.04, 14), 'paintGold', 0, 0.07, 0);
  for (let k = 0; k < 8; k++) add(sh, BX(0.08, 0.04, 0.3), 'paintGold', Math.sin(k * PI / 4) * 0.48, 0.07, Math.cos(k * PI / 4) * 0.48, 0, k * PI / 4, 0);
  strap(b, sh, -0.95, hip + 0.95);
  return g;
}

export const HEROES = { fighter, rogue, wizard, cleric };
// the colour of each hero's ring on the floor, and of its name in the game
export const HERO_COLOUR = { fighter: 0xd8503e, rogue: 0x5cc47a, wizard: 0x6a8cff, cleric: 0xf2d26a };
