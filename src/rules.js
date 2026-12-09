// Tabletop rules for the game: dice, hero classes and creature stats, after D&D 5e.
// Distances are in squares (5 ft each). Nothing here touches the map or three.js.

export const d20 = () => 1 + Math.floor(Math.random() * 20);

// 'NdS+M' -> { n, sides, mod }
export function parseDice(spec) {
  const m = /^(\d+)d(\d+)([+-]\d+)?$/.exec(spec);
  return { n: +m[1], sides: +m[2], mod: +(m[3] || 0) };
}

// Roll a dice spec. A critical hit rolls the dice twice (the modifier counts once).
// Returns { total, text } where text reads like '1d8+3: 6 + 3 = 9'.
export function rollDice(spec, crit = false) {
  const { n, sides, mod } = parseDice(spec);
  const dice = [];
  for (let k = 0; k < n * (crit ? 2 : 1); k++) dice.push(1 + Math.floor(Math.random() * sides));
  const total = Math.max(1, dice.reduce((a, b) => a + b, 0) + mod);
  const parts = dice.join(' + ') + (mod > 0 ? ` + ${mod}` : mod < 0 ? ` − ${-mod}` : '');
  const name = crit ? `${n * 2}d${sides}${mod > 0 ? '+' + mod : mod < 0 ? mod : ''}` : spec;
  return { total, text: dice.length > 1 || mod ? `${name}: ${parts} = ${total}` : `${name}: ${total}` };
}

// One attack roll against an armour class. A natural 20 always hits and is a critical hit,
// a natural 1 always misses. With advantage two d20 are rolled and the higher one counts, with
// disadvantage the lower one; having both is the same as having neither.
export function attackRoll(bonus, ac, advantage = false, disadvantage = false) {
  const two = advantage !== disadvantage;
  const rolls = two ? [d20(), d20()] : [d20()];
  const nat = advantage && !disadvantage ? Math.max(...rolls) : Math.min(...rolls);
  const total = nat + bonus;
  const crit = nat === 20;
  return { rolls, nat, bonus, total, ac, crit, adv: two ? (advantage ? 'adv' : 'dis') : '', hit: crit || (nat !== 1 && total >= ac) };
}

// the chance that an attack with this bonus hits this armour class, 0..1
export function hitChance(bonus, ac, advantage = false, disadvantage = false) {
  const need = Math.min(20, Math.max(2, ac - bonus));
  const p = (21 - need) / 20;
  if (advantage === disadvantage) return p;
  return advantage ? 1 - (1 - p) ** 2 : p * p;
}

// Damage after resistance, immunity and vulnerability. `type` is the damage type; weapon attacks
// are also 'weapon' (not magical), which some creatures shrug off.
export function adjustDamage(n, type, st, weapon = false) {
  const has = (list) => !!list && (list.includes(type) || (weapon && list.includes('weapon')));
  if (has(st.immune)) return { n: 0, note: `immune to ${type}` };
  if (has(st.resist)) return { n: Math.floor(n / 2), note: weapon && st.resist.includes('weapon') && !st.resist.includes(type) ? 'resists ordinary weapons: half' : `resists ${type}: half` };
  if (has(st.vuln)) return { n: n * 2, note: `vulnerable to ${type}: double` };
  return { n, note: '' };
}

// A saving throw against a difficulty class.
export function saveRoll(bonus, dc) {
  const nat = d20();
  return { rolls: [nat], nat, bonus, total: nat + bonus, dc, ok: nat + bonus >= dc };
}

// The four heroes, as fifth-level characters (proficiency +3). `speed` is squares per turn, `save`
// the bonus on saving throws against traps and fire, `spot` how far (squares) the hero notices
// hidden traps without a roll, `lockpick` the bonus with thieves' tools.
//
// Each hero has a list of attacks and features. `kind` says how one works:
//   weapon   an attack roll with a weapon (melee when range is 1, else thrown or shot)
//   spell    an attack roll with a spell
//   save     the target makes a saving throw against the spell (DC), or takes the damage
//   missile  darts that never miss
//   area     a ball of fire: everything near the point makes a saving throw, the hero too
//   shove    a contest of strength that knocks the target prone
//   turn     undead nearby make a saving throw or flee (the weakest are destroyed)
//   heal, surge, dash, disengage, hide, aim: features that act on the hero
// `cost`: 'attack' is one attack of the Attack action (Extra Attack gives the fighter two),
// 'action', 'bonus' (a bonus action) or 'free'. Ranges are in squares: `range` is the normal
// range, `long` the farthest a thrown or shot weapon can reach, with disadvantage.
// `uses` are restored by drinking at a fountain or a well; `perFight` ones by every new fight.
export const CLASSES = {
  fighter: {
    name: 'Fighter', hp: 48, ac: 18, speed: 6, init: 1, save: 3, spot: 0, lockpick: null, extraAttack: 2,
    blurb: 'Mail, shield and sword. Attacks twice with every Attack action.',
    attacks: [
      { id: 'longsword', name: 'Longsword', kind: 'weapon', cost: 'attack', range: 1, bonus: 7, dmg: '1d8+4', type: 'slashing', verb: 'swing at', fx: 'blade' },
      { id: 'handaxe', name: 'Handaxe', kind: 'weapon', cost: 'attack', range: 4, long: 12, bonus: 7, dmg: '1d6+4', type: 'slashing', verb: 'throw a handaxe at', fx: 'throw' },
      { id: 'crossbow', name: 'Heavy crossbow', kind: 'weapon', cost: 'attack', loading: true, range: 20, long: 80, bonus: 5, dmg: '1d10+2', type: 'piercing', verb: 'shoot at', fx: 'arrow' },
      { id: 'shove', name: 'Shove', kind: 'shove', cost: 'attack', range: 1, bonus: 7, verb: 'shove' },
      { id: 'secondWind', name: 'Second wind', kind: 'heal', cost: 'bonus', heal: '1d10+5', uses: 2 },
      { id: 'surge', name: 'Action surge', kind: 'surge', cost: 'free', uses: 1 },
    ],
  },
  rogue: {
    name: 'Rogue', hp: 36, ac: 15, speed: 6, init: 4, save: 7, spot: 2, lockpick: 7, extraAttack: 1, sneak: '3d6', uncanny: true,
    blurb: 'Quick and quiet. Spots traps, picks locks, and strikes hard with advantage.',
    attacks: [
      { id: 'shortsword', name: 'Short sword', kind: 'weapon', cost: 'attack', range: 1, bonus: 7, dmg: '1d6+4', type: 'piercing', light: true, verb: 'stab at', fx: 'blade' },
      { id: 'offhand', name: 'Off-hand dagger', kind: 'weapon', cost: 'bonus', offhand: true, range: 1, bonus: 7, dmg: '1d4', type: 'piercing', verb: 'slash at', fx: 'blade' },
      { id: 'dagger', name: 'Thrown dagger', kind: 'weapon', cost: 'attack', range: 4, long: 12, bonus: 7, dmg: '1d4+4', type: 'piercing', verb: 'throw a dagger at', fx: 'throw' },
      { id: 'shortbow', name: 'Shortbow', kind: 'weapon', cost: 'attack', range: 16, long: 64, bonus: 7, dmg: '1d6+4', type: 'piercing', verb: 'shoot at', fx: 'arrow' },
      { id: 'hide', name: 'Hide', kind: 'hide', cost: 'bonus', bonus: 7 },
      { id: 'aim', name: 'Steady aim', kind: 'aim', cost: 'bonus' },
      { id: 'dash', name: 'Dash', kind: 'dash', cost: 'bonus' },
      { id: 'disengage', name: 'Disengage', kind: 'disengage', cost: 'bonus' },
    ],
  },
  wizard: {
    name: 'Wizard', hp: 30, ac: 13, speed: 6, init: 2, save: 2, spot: 0, lockpick: null, extraAttack: 1,
    blurb: 'Fragile, with spells that reach far. Fireball catches everything near where it bursts.',
    attacks: [
      { id: 'firebolt', name: 'Fire bolt', kind: 'spell', cost: 'action', range: 24, bonus: 7, dmg: '2d10', type: 'fire', verb: 'hurl fire at', fx: 'fire' },
      { id: 'shock', name: 'Shocking grasp', kind: 'spell', cost: 'action', range: 1, bonus: 7, dmg: '2d8', type: 'lightning', noReact: true, advMetal: true, verb: 'grasp', fx: 'spark' },
      { id: 'missile', name: 'Magic missile', kind: 'missile', cost: 'action', range: 24, darts: 3, dmg: '1d4+1', type: 'force', uses: 3 },
      { id: 'fireball', name: 'Fireball', kind: 'area', cost: 'action', range: 30, radius: 4, dc: 15, dmg: '8d6', type: 'fire', uses: 2 },
    ],
  },
  cleric: {
    name: 'Cleric', hp: 42, ac: 18, speed: 6, init: 0, save: 4, spot: 0, lockpick: null, extraAttack: 1,
    blurb: 'Mail, shield and holy light. Heals, and drives off the undead.',
    attacks: [
      { id: 'mace', name: 'Mace', kind: 'weapon', cost: 'attack', range: 1, bonus: 6, dmg: '1d6+3', type: 'bludgeoning', verb: 'swing at', fx: 'blade' },
      { id: 'flame', name: 'Sacred flame', kind: 'save', cost: 'action', range: 12, dc: 15, save: 'dex', dmg: '2d8', type: 'radiant' },
      { id: 'guiding', name: 'Guiding bolt', kind: 'spell', cost: 'action', range: 24, bonus: 7, dmg: '4d6', type: 'radiant', mark: true, uses: 2, verb: 'loose a guiding bolt at', fx: 'radiant' },
      { id: 'turn', name: 'Turn undead', kind: 'turn', cost: 'action', range: 6, dc: 15, perFight: 1 },
      { id: 'cure', name: 'Cure wounds', kind: 'heal', cost: 'action', heal: '2d8+4', uses: 3 },
    ],
  },
};

// What each attack or feature does, in one short line for the hero picker and the attack bar.
export function describeAttack(a) {
  const ft = (n) => `${n * 5} ft`;
  const reach = a.range <= 1 ? 'melee' : a.long ? `${ft(a.range)}/${ft(a.long)}` : ft(a.range);
  switch (a.kind) {
    case 'weapon': case 'spell': return `${reach} · +${a.bonus} to hit · ${a.dmg} ${a.type}`;
    case 'save': return `${reach} · Dex save DC ${a.dc} · ${a.dmg} ${a.type}`;
    case 'missile': return `${reach} · ${a.darts} darts that never miss · ${a.darts}×(${a.dmg})`;
    case 'area': return `${reach} · 20 ft burst · Dex save DC ${a.dc} for half · ${a.dmg} ${a.type}`;
    case 'shove': return 'melee · Athletics contest · knocks the foe prone';
    case 'turn': return `undead within ${ft(a.range)} · Wis save DC ${a.dc} or flee`;
    case 'heal': return `regain ${a.heal} health`;
    case 'surge': return 'take one more action this turn';
    case 'dash': return 'move your speed again';
    case 'disengage': return 'move away without opportunity attacks';
    case 'hide': return `Stealth +${a.bonus}: your next attack has advantage`;
    case 'aim': return 'if you have not moved: advantage on your next attack';
    default: return '';
  }
}
export const COST_NAME = { attack: 'Attack', action: 'Action', bonus: 'Bonus', free: 'Free' };

// Creature stats by catalogue id. `speed` 0 means it holds its ground. `ranged` is used when the
// hero is out of reach but in sight; `breath` is the dragon's fire, used every `every` turns.
// `str` and `wis` are ability modifiers (Dexterity is `init`), `per` the passive Perception a
// hiding rogue must beat. `resist`, `immune` and `vuln` list damage types ('weapon': ordinary
// weapons); `metal` armour draws shocking grasp, `noProne` cannot be knocked down, `weak` undead
// are destroyed by Turn Undead rather than turned.
export const MONSTERS = {
  goblin: { ac: 13, hp: 7, init: 2, str: -1, wis: -1, per: 9, speed: 6, melee: { bonus: 4, dmg: '1d6+1', verb: 'stabs you' } },
  skeleton: { ac: 13, hp: 13, init: 2, str: 0, wis: -1, per: 9, speed: 6, undead: true, weak: true, metal: true, vuln: ['bludgeoning'], immune: ['poison'], melee: { bonus: 4, dmg: '1d6+2', verb: 'slashes you' } },
  cultist: { ac: 12, hp: 11, init: 1, str: 0, wis: 0, per: 10, speed: 5, prefersRange: true, melee: { bonus: 3, dmg: '1d4+1', verb: 'strikes you with a staff' }, ranged: { bonus: 4, dmg: '1d8', range: 6, verb: 'hurls witchfire at you' } },
  ooze: { ac: 8, hp: 24, init: -2, str: 2, wis: -2, per: 8, speed: 3, noProne: true, melee: { bonus: 3, dmg: '1d6+2', verb: 'burns you with acid' } },
  orc: { ac: 13, hp: 15, init: 1, str: 3, wis: 0, per: 10, speed: 6, metal: true, melee: { bonus: 5, dmg: '1d10+2', verb: 'cleaves at you' } },
  wraith: { ac: 13, hp: 26, init: 3, str: -2, wis: 1, per: 12, speed: 8, undead: true, noProne: true, resist: ['acid', 'cold', 'fire', 'lightning', 'thunder', 'weapon'], immune: ['necrotic', 'poison'], melee: { bonus: 5, dmg: '2d6', verb: 'drains your warmth' } },
  spider: { ac: 14, hp: 22, init: 3, str: 2, wis: 0, per: 10, speed: 6, melee: { bonus: 5, dmg: '1d8+2', verb: 'bites you' }, ranged: { bonus: 4, dmg: '1d6', range: 4, verb: 'spits venom at you' } },
  ogre: { ac: 11, hp: 42, init: -1, str: 4, wis: -2, per: 8, speed: 6, reach: 1, melee: { bonus: 6, dmg: '2d8+2', verb: 'clubs you' }, ranged: { bonus: 4, dmg: '1d10', range: 5, verb: 'hurls a rock at you' } },
  dragon: { ac: 17, hp: 75, init: 0, str: 4, wis: 1, per: 16, speed: 0, reach: 1, immune: ['fire'], melee: { bonus: 7, dmg: '2d10+3', verb: 'bites you' }, breath: { dmg: '4d6', range: 5, dc: 13, every: 3, verb: 'breathes fire over you' } },
};
export const FALLBACK_MONSTER = { ac: 12, hp: 10, init: 0, str: 0, wis: 0, per: 10, speed: 8, melee: { bonus: 4, dmg: '1d6+1', verb: 'hits you' } };

export const POTION = '4d4+4';
export const MIMIC_BITE = '1d8+2';
// one d6 for every 10 ft fallen
export const fallDice = (feet) => Math.max(0, Math.floor(feet / 10));
