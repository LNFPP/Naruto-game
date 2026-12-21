// ===== Game data: races, abilities, costs =====
export const GAME_VERSION = '1.0.0';
// Change GH_USER / GH_REPO if your GitHub repo has a different name.
export const GH_USER = 'LNFPP';
export const GH_REPO = 'naruto-fighter';
export const UPDATE_URL = `https://github.com/${GH_USER}/${GH_REPO}/releases/latest/download/NarutoFighter.apk`;
export const RELEASES_API = `https://api.github.com/repos/${GH_USER}/${GH_REPO}/releases/latest`;

export const STATS = [
  { id: 'tai', name: 'Taijutsu', desc: 'Melee damage, health, and dodge reading' },
  { id: 'chakra', name: 'Max Chakra', desc: 'Chakra pool and regeneration' },
  { id: 'nin', name: 'Ninjutsu', desc: 'Ninjutsu damage and speed' },
  { id: 'gen', name: 'Genjutsu', desc: 'Genjutsu power and resistance' },
];

export const RACES = {
  human:   { name: 'Human',   color: 0x9aa4ad, desc: '+10% XP from fights. Auto-unlocks Shuriken Barrage.', unlock: ['shuriken'], buffs: { xp: 1.1 } },
  uchiha:  { name: 'Uchiha',  color: 0x3a3f8f, desc: '+15% fire jutsu damage. Auto-unlocks Fireball. Has the Sharingan tree.', unlock: ['fireball', 'sharingan'], buffs: { fire: 1.15 }, dojutsu: 'sharingan' },
  uzumaki: { name: 'Uzumaki', color: 0xc0392b, desc: '+30% max chakra, health regen. Auto-unlocks Chakra Chains.', unlock: ['chains'], buffs: { chakra: 1.3, regen: 1 } },
  hyuga:   { name: 'Hyuga',   color: 0xd8d4e8, desc: 'Gentle Fist: melee drains chakra. Auto-unlocks Air Palm. Has the Byakugan tree.', unlock: ['airpalm', 'byakugan'], buffs: { gentle: 1 }, dojutsu: 'byakugan' },
  senju:   { name: 'Senju',   color: 0x2e7d4f, desc: '+20% health, faster healing. Auto-unlocks Wood Spikes.', unlock: ['woodspikes'], buffs: { hp: 1.2, regen: 1 } },
};

export const BODIES = {
  slim:     { name: 'Slim',     desc: 'Fast, lighter hits', scale: [0.9, 1.0, 0.9], speed: 1.1, hp: 0.9, dmg: 0.95 },
  athletic: { name: 'Athletic', desc: 'Balanced', scale: [1, 1, 1], speed: 1.0, hp: 1.0, dmg: 1.0 },
  heavy:    { name: 'Heavy',    desc: 'Tough, slower, hits harder', scale: [1.18, 1.0, 1.15], speed: 0.9, hp: 1.2, dmg: 1.1 },
};

// cost by damage group
export const GROUP_COST = { 1: 10, 2: 20, 3: 30 };

// fx: projectile type key used by the effects pool
// kind: proj | lunge | sky | aoe | buff | gaze
export const ABILITIES = {
  // ---------- NINJUTSU ----------
  fireball:   { name: 'Fire Style: Fireball', type: 'nin', group: 1, chakra: 14, kind: 'proj', fx: 'fire', speed: 22, radius: 0.5, element: 'fire', desc: 'Breathes a fireball' },
  shuriken:   { name: 'Shuriken Barrage', type: 'nin', group: 1, chakra: 8, kind: 'proj', fx: 'shuriken', count: 3, spread: 0.15, speed: 30, radius: 0.3, desc: 'Throws 3 shuriken' },
  windblade:  { name: 'Wind Style: Wind Blade', type: 'nin', group: 1, chakra: 12, kind: 'proj', fx: 'wind', speed: 26, radius: 1.1, desc: 'A wide cutting gust' },
  waterbullet:{ name: 'Water Style: Water Bullet', type: 'nin', group: 1, chakra: 12, kind: 'proj', fx: 'water', speed: 24, radius: 0.55, knock: 1, desc: 'Knocks the target back' },
  greatfire:  { name: 'Great Fireball', type: 'nin', group: 2, chakra: 26, kind: 'proj', fx: 'bigfire', speed: 14, radius: 1.3, aoe: 3.5, element: 'fire', desc: 'Huge, slow, explodes' },
  rasengan:   { name: 'Rasengan', type: 'nin', group: 2, chakra: 24, kind: 'lunge', fx: 'rasengan', range: 9, desc: 'Lunge with a spiraling sphere' },
  chidori:    { name: 'Chidori', type: 'nin', group: 2, chakra: 24, kind: 'lunge', fx: 'chidori', range: 11, desc: 'Lightning lunge strike' },
  waterdragon:{ name: 'Water Dragon', type: 'nin', group: 2, chakra: 28, kind: 'proj', fx: 'dragon', speed: 16, radius: 1.0, homing: 2.2, knock: 1, desc: 'Homing water dragon' },
  rasenshuriken:{ name: 'Rasenshuriken', type: 'nin', group: 3, chakra: 45, kind: 'proj', fx: 'rasenshuriken', speed: 18, radius: 1.2, aoe: 5, desc: 'Massive wind sphere blast' },
  kirin:      { name: 'Kirin', type: 'nin', group: 3, chakra: 48, kind: 'sky', fx: 'bolt', aoe: 3.5, desc: 'Lightning from the sky' },
  firedragon: { name: 'Fire Dragon Flame', type: 'nin', group: 3, chakra: 42, kind: 'proj', fx: 'bigfire', count: 3, spread: 0.35, speed: 16, radius: 0.9, homing: 1.5, element: 'fire', desc: 'Three homing fire dragons' },
  // ---------- GENJUTSU ----------
  hellview:   { name: 'Demonic Illusion: Hell Viewing', type: 'gen', group: 1, chakra: 14, kind: 'gaze', fx: 'gen', effect: 'stun', dur: 1.4, desc: 'Stuns with terror' },
  darkness:   { name: 'Bringer of Darkness', type: 'gen', group: 1, chakra: 12, kind: 'gaze', fx: 'gen', effect: 'blind', dur: 4, desc: 'Blinds: target misreads attacks' },
  nirvana:    { name: 'Temple of Nirvana', type: 'gen', group: 2, chakra: 26, kind: 'aoe', fx: 'feathers', aoe: 8, effect: 'sleep', dur: 2.5, desc: 'Sleep feathers around you' },
  falsesurround:{ name: 'False Surroundings', type: 'gen', group: 2, chakra: 22, kind: 'gaze', fx: 'gen', effect: 'slow', dur: 5, desc: 'Slows the target' },
  treebind:   { name: 'Tree Binding Death', type: 'gen', group: 3, chakra: 40, kind: 'gaze', fx: 'gen', effect: 'bind', dur: 3, desc: 'Binds and damages' },
  // ---------- TAIJUTSU ----------
  leafhurricane:{ name: 'Leaf Hurricane', type: 'tai', group: 1, chakra: 6, kind: 'spin', desc: 'Spinning sweep kick' },
  dynamicentry:{ name: 'Dynamic Entry', type: 'tai', group: 2, chakra: 10, kind: 'lunge', fx: 'none', range: 10, desc: 'Flying kick from range' },
  eightgates: { name: 'Eight Gates', type: 'tai', group: 3, chakra: 20, kind: 'buff', buff: 'gates', dur: 15, desc: 'Huge speed and power; drains health' },
  // ---------- SAGE MODES ----------
  toadsage:   { name: 'Toad Sage Mode', type: 'sage', group: 2, chakra: 30, kind: 'buff', buff: 'sage', dur: 20, desc: '+50% max chakra (refilled), +30% damage, fast chakra regen. Glows red.' },
  snakesage:  { name: 'Snake Sage Mode', type: 'sage', group: 2, chakra: 30, kind: 'buff', buff: 'sage', dur: 20, desc: '+50% max chakra (refilled), +30% damage, faster movement. Glows red.' },
  slugsage:   { name: 'Slug Sage Mode', type: 'sage', group: 3, chakra: 35, kind: 'buff', buff: 'sage', dur: 25, desc: '+50% max chakra (refilled), +30% damage, health regen. Glows red.' },
  // ---------- CLAN ----------
  chains:     { name: 'Adamantine Chakra Chains', type: 'clan', clan: 'uzumaki', group: 1, chakra: 18, kind: 'gaze', fx: 'gen', effect: 'bind', dur: 1.8, desc: 'Chains bind the target' },
  sealing:    { name: 'Sealing Jutsu', type: 'clan', clan: 'uzumaki', group: 2, chakra: 25, kind: 'gaze', fx: 'gen', effect: 'seal', dur: 6, desc: 'Seals target chakra' },
  ninetails:  { name: 'Tailed Beast Mode (Nine-Tails)', type: 'clan', clan: 'uzumaki', group: 3, chakra: 30, kind: 'buff', buff: 'cloak', dur: 18, desc: '+80% max chakra (refilled), speed, damage, chakra and health regen' },
  airpalm:    { name: 'Air Palm', type: 'clan', clan: 'hyuga', group: 1, chakra: 10, kind: 'proj', fx: 'wind', speed: 32, radius: 0.6, knock: 1, desc: 'Gentle Fist air blast' },
  palms64:    { name: '64 Palms', type: 'clan', clan: 'hyuga', group: 2, chakra: 22, kind: 'lunge', fx: 'none', range: 6, desc: 'Rapid chakra-point strikes' },
  rotation:   { name: 'Eight Trigrams Rotation', type: 'clan', clan: 'hyuga', group: 3, chakra: 30, kind: 'aoe', fx: 'dome', aoe: 4.5, knock: 1, desc: 'Spinning chakra dome repels all' },
  woodspikes: { name: 'Wood Spikes', type: 'clan', clan: 'senju', group: 1, chakra: 14, kind: 'sky', fx: 'spikes', aoe: 2.5, desc: 'Spikes erupt under the target' },
  regen:      { name: 'Mitotic Regeneration', type: 'clan', clan: 'senju', group: 2, chakra: 25, kind: 'buff', buff: 'heal', dur: 8, desc: 'Rapid healing' },
  wooddragon: { name: 'Wood Dragon', type: 'clan', clan: 'senju', group: 3, chakra: 40, kind: 'proj', fx: 'wooddragon', speed: 15, radius: 1.2, homing: 2, aoe: 3, desc: 'A giant wooden dragon' },
  willfire:   { name: 'Will of Fire', type: 'clan', clan: 'human', group: 1, chakra: 10, kind: 'buff', buff: 'will', dur: 15, desc: '+20% damage for a while' },
  kunaimaster:{ name: 'Explosive Kunai', type: 'clan', clan: 'human', group: 2, chakra: 18, kind: 'proj', fx: 'kunai', count: 2, spread: 0.12, speed: 32, radius: 0.35, aoe: 2.5, desc: 'Kunai with explosive tags' },
  summontoad: { name: 'Summoning: Toad Stomp', type: 'clan', clan: 'human', group: 3, chakra: 38, kind: 'sky', fx: 'stomp', aoe: 5, desc: 'A giant toad lands on the target' },
  // ---------- DOJUTSU (Sharingan / Byakugan) ----------
  sharingan:  { name: 'Sharingan', type: 'dojutsu', eye: 'sharingan', group: 1, chakra: 10, kind: 'buff', buff: 'sharingan', dur: 25, desc: 'Reads attacks: harder to hit, resists genjutsu, wider parry window with a parry timing helper' },
  amaterasu:  { name: 'Amaterasu', type: 'dojutsu', eye: 'sharingan', group: 3, chakra: 40, kind: 'gaze', fx: 'blackfire', effect: 'burn', dur: 5, desc: 'Black flames burn the target', req: 4 },
  tsukuyomi:  { name: 'Tsukuyomi', type: 'dojutsu', eye: 'sharingan', group: 3, chakra: 40, kind: 'gaze', fx: 'gen', effect: 'stun', dur: 3.2, desc: 'Ultimate genjutsu stun', req: 4 },
  susanoo:    { name: 'Susanoo', type: 'dojutsu', eye: 'sharingan', group: 3, chakra: 45, kind: 'buff', buff: 'susanoo', dur: 15, desc: 'Spectral armor: -60% damage taken', req: 5 },
  byakugan:   { name: 'Byakugan', type: 'dojutsu', eye: 'byakugan', group: 1, chakra: 10, kind: 'buff', buff: 'byakugan', dur: 25, desc: 'Sees chakra: dodge better, gentle fist drains more' },
  vacuumpalm: { name: 'Vacuum Palm Barrage', type: 'dojutsu', eye: 'byakugan', group: 2, chakra: 22, kind: 'proj', fx: 'wind', count: 4, spread: 0.2, speed: 34, radius: 0.6, desc: 'Barrage of air palms', req: 2 },
  palms128:   { name: '128 Palms', type: 'dojutsu', eye: 'byakugan', group: 3, chakra: 35, kind: 'lunge', fx: 'none', range: 7, desc: 'Devastating palm rush', req: 3 },
  // ---------- DEFENSIVE NINJUTSU (one quick sign, so they work as reactions) ----------
  substitution: { name: 'Substitution Jutsu', type: 'def', group: 1, chakra: 12, kind: 'defense', def: 'sub', dur: 3, desc: 'For 3 s, the next hit only strikes a log: you reappear behind the attacker' },
  mudwall: { name: 'Earth Style: Mud Wall', type: 'def', group: 1, chakra: 16, kind: 'defense', def: 'wall', dur: 7, hp: 70, desc: 'Raises a mud wall toward your target that stops jutsu, tools and attacks' },
  waterwall: { name: 'Water Style: Water Wall', type: 'def', group: 2, chakra: 22, kind: 'defense', def: 'dome', fx: 'waterdome', aoe: 3.2, dur: 1.4, desc: 'A spinning water wall around you: repels hits and projectiles, pushes enemies away' },
  sandshield: { name: 'Sand Shield', type: 'def', group: 2, chakra: 24, kind: 'defense', def: 'shield', dur: 12, hp: 90, desc: 'Sand guards you from every side and soaks up to 90 damage' },
  vacuumrotation: { name: 'Wind Style: Vacuum Rotation', type: 'def', group: 3, chakra: 32, kind: 'defense', def: 'dome', fx: 'dome', aoe: 4.5, dur: 1.2, dmg: true, desc: 'A spinning wind dome like the Hyuga Rotation: blocks everything, hurts and throws enemies' },
  // ---------- SUMMONING ----------
  summon_ninken: { name: 'Summoning: Ninja Hound', type: 'summon', group: 1, chakra: 22, kind: 'summon', summon: 'ninken', desc: 'A fast ninja hound fights beside you for 25 s' },
  summon_wolf: { name: 'Summoning: Shadow Wolf', type: 'summon', group: 2, chakra: 32, kind: 'summon', summon: 'wolf', desc: 'A big wolf with heavy pounces, 30 s' },
  summon_snake: { name: 'Summoning: Giant Snake', type: 'summon', group: 3, chakra: 42, kind: 'summon', summon: 'snake', desc: 'A giant snake with long-reach bites, 30 s' },
  // ---------- CYBORG ----------
  cyb_sharingan:{ name: 'Implant: Sharingan Optic', type: 'cyborg', group: 2, chakra: 18, kind: 'buff', buff: 'sharingan', dur: 20, drawback: 'Drains 2 HP/sec while active', desc: 'Engineered Sharingan: parry helper and wider parry window', hpdrain: 2 },
  cyb_byakugan:{ name: 'Implant: Byakugan Lens', type: 'cyborg', group: 2, chakra: 18, kind: 'buff', buff: 'byakugan', dur: 20, drawback: 'Chakra regen halved while active', desc: 'Engineered Byakugan', chakradrain: 1 },
  cyb_cannon: { name: 'Chakra Arm Cannon', type: 'cyborg', group: 2, chakra: 10, kind: 'proj', fx: 'cannon', speed: 36, radius: 0.6, aoe: 2.5, drawback: 'Costs 6 HP per shot', desc: 'Arm-mounted chakra blaster', hpcost: 6 },
  cyb_wood:   { name: 'Graft: Wood Cells', type: 'cyborg', group: 3, chakra: 25, kind: 'buff', buff: 'heal', dur: 8, drawback: 'Max chakra -15% permanently', desc: 'Senju cell regeneration', maxchakra: 0.85 },
  cyb_chains: { name: 'Steel Chain Launcher', type: 'cyborg', group: 1, chakra: 8, kind: 'gaze', fx: 'gen', effect: 'bind', dur: 1.2, drawback: 'Costs 4 HP per use', desc: 'Mechanical chakra chains', hpcost: 4 },
};

export const TYPE_NAMES = { nin: 'Ninjutsu', gen: 'Genjutsu', tai: 'Taijutsu', sage: 'Sage Modes', clan: 'Clan', dojutsu: 'Dojutsu', cyborg: 'Cyborg', summon: 'Summoning', def: 'Defensive' };

// ninja tools (thrown with the Tool button). free = everyone has them; others are bought in Spend XP -> Gear
export const TOOLS = {
  kunai: { name: 'Kunai', ammo: 12, dmg: 7, speed: 34, radius: 0.35, fx: 'kunai', free: true, desc: 'Fast, straight, cheap damage' },
  shuriken: { name: 'Shuriken', ammo: 8, dmg: 4, count: 3, spread: 0.14, speed: 30, radius: 0.3, fx: 'shuriken', free: true, desc: 'Three in a spread' },
  tagkunai: { name: 'Explosive tag kunai', ammo: 4, dmg: 14, aoe: 3, speed: 28, radius: 0.35, fx: 'kunai', element: 'fire', desc: 'Explodes on impact' },
  smoke: { name: 'Smoke bomb', ammo: 3, dmg: 0, smoke: true, speed: 18, radius: 0.5, fx: 'bomb', desc: 'Blinds the enemy and breaks their tracking for a few seconds' },
};
// melee weapons. combo: which attack set the Punch button uses (Kick always kicks). speed scales the swing animation
export const WEAPONS = {
  fist: { name: 'Fists', dmg: 1, combo: 'punch', speed: 1, knock: 1, block: 'fist', desc: '4 punches, fast and safe' },
  sword: { name: 'Ninja Sword', dmg: 1.15, combo: 'sword', speed: 1, knock: 1, block: 'sword', metal: true, desc: 'Balanced 4-hit sword combo' },
  staff: { name: 'Bo Staff', dmg: 1.0, combo: 'sword', speed: 1.2, knock: 1.4, block: 'sword', desc: 'Long reach, quick sweeping strikes that push enemies back' },
  kunai: { name: 'Twin Kunai', dmg: 0.95, combo: 'punch', speed: 1.3, knock: 0.8, block: 'fist', metal: true, desc: 'A blade in each hand: very fast combos, short reach' },
  cleaver: { name: "Executioner's Blade", dmg: 1.75, combo: 'sword', speed: 0.72, knock: 1.9, block: 'sword', metal: true, guardBreak: 2, desc: 'Huge, slow, devastating. Drains double stamina from blocks' },
};
// base chakra cost of every punch, kick or weapon swing (reduced by modes, eyes and your chakra stat)
export const MELEE_CHAKRA = 10;
// gear sold in Spend XP -> Gear
export const GEAR = {
  sword: { name: 'Ninja Sword', cost: 20, desc: 'Balanced 4-hit sword combo. Equip in Edit Player; Swap cycles weapons in fights.' },
  staff: { name: 'Bo Staff', cost: 15, desc: 'Long reach, quick sweeping strikes that push enemies back' },
  kunai: { name: 'Twin Kunai', cost: 15, desc: 'A blade in each hand: very fast combos, short reach' },
  cleaver: { name: "Executioner's Blade", cost: 30, desc: 'Huge, slow, devastating; drains double stamina when blocked' },
  tagkunai: { name: 'Explosive tag kunai', cost: 10, desc: '4 kunai with exploding tags per fight' },
  smoke: { name: 'Smoke bombs', cost: 10, desc: '3 smoke bombs per fight: blind the enemy, break their tracking' },
  pouch: { name: 'Big tool pouch', cost: 15, desc: '+50% ammo for every ninja tool' },
};

// Dojutsu trees (upgrades in Edit Player). level gates abilities via req.
export const DOJUTSU_TREE = {
  sharingan: [
    { lvl: 1, name: '1 Tomoe', cost: 10, desc: 'Sharingan unlocked: enemies dodge you less, parry helper + wider parry window (wider each level)' },
    { lvl: 2, name: '2 Tomoe', cost: 20, desc: 'Genjutsu resistance +25%' },
    { lvl: 3, name: '3 Tomoe', cost: 30, desc: 'Damage +10% while active' },
    { lvl: 4, name: 'Mangekyō', cost: 30, desc: 'Unlocks Amaterasu and Tsukuyomi' },
    { lvl: 5, name: 'Eternal Mangekyō', cost: 30, desc: 'Unlocks Susanoo, no drain' },
  ],
  byakugan: [
    { lvl: 1, name: 'Byakugan', cost: 10, desc: 'Byakugan unlocked: see attacks coming' },
    { lvl: 2, name: 'Gentle Fist Mastery', cost: 20, desc: 'Unlocks Vacuum Palm Barrage' },
    { lvl: 3, name: '360° Vision', cost: 30, desc: 'Unlocks 128 Palms, dodge +1' },
    { lvl: 4, name: 'Chakra Point Mastery', cost: 30, desc: 'Melee drains double chakra' },
  ],
};

export function abilityCost(a) { return GROUP_COST[a.group] || 10; }
