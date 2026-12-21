// ===== Unified input: Xbox controller (Gamepad API), keyboard + mouse, touch =====
// Fight actions are remappable (saved in settings). Menu actions are fixed.
const ACTIONS = ['jump', 'roll', 'punch', 'kick', 'block', 'dash', 'castL', 'castR', 'cycleL', 'cycleR', 'swap', 'wheel', 'pause', 'lock', 'lockNext', 'tool', 'toolNext',
  'up', 'down', 'left', 'right', 'confirm', 'back', 'tabL', 'tabR'];
export const inp = {
  mx: 0, my: 0, lx: 0, ly: 0, mouseDX: 0, mouseDY: 0,
  down: {}, prev: {}, pressed: {}, released: {}, held: {},
  device: 'kb', padConnected: false,
};
const keys = new Set(), justDown = new Set(), touchTap = new Set();
let mouseTap = 0;
const touchState = {};
let mouseButtons = 0, pointerLocked = false;
const DEAD = 0.18;

// ---- remappable fight actions, with explanations ----
export const FIGHT_ACTIONS = [
  { id: 'punch', name: 'Punch / Weapon', info: 'Your weapon\'s combo. Fists: jab, cross, spinning backfist, jumping uppercut. Sword, Bo Staff or Executioner\'s Blade: 4-hit sword combo. Twin Kunai: fast blade punches. Press again mid-swing to chain. In the air: diving kick. Every attack costs 10 chakra (less in Sage/Tailed Beast mode, with Sharingan/Byakugan, or a high Max Chakra stat).' },
  { id: 'kick', name: 'Kick', info: 'Kung-fu kick combo: snap kick, jumping tornado kick, backflip flash kick (launches). Slower than punches but hits harder. Kick always kicks, even with a weapon. In the air: axe kick that slams down. Costs chakra like every attack.' },
  { id: 'block', name: 'Block / Parry', info: 'Hold to block hits from the front (melee does about 12%, jutsu about 40%; costs stamina, and running out breaks your guard). PARRY: raise your guard just before a melee hit lands (about 0.2 s) and the attacker stumbles back. Every blocked swing counts against the attacker; on their 3rd blocked swing without landing a hit, a parry stuns them for 5 seconds. Mashing block doesn\'t parry. With the Sharingan active the parry window is wider and a red ring closes on the enemy\'s strike: raise your guard when it turns green.' },
  { id: 'roll', name: 'Dodge / Sprint', info: 'Tap: dodge. Forward = roll, sideways = cartwheel, back or no direction = backflip. You can\'t be hit during the start of the dodge. Hold: sprint. Both use stamina.' },
  { id: 'dash', name: 'Dash (click left stick)', info: 'Fast burst toward the direction you hold, or toward the enemy if you hold nothing. Very short invincibility. Good for closing distance or escaping.' },
  { id: 'jump', name: 'Jump / Double jump', info: 'Jump. Press again in the air to double jump off a burst of chakra (front flip). Punch or kick in the air for a diving kick or an axe kick.' },
  { id: 'tool', name: 'Throw ninja tool', info: 'Throws your selected ninja tool: kunai, shuriken (3 at once), explosive tag kunai, or smoke bomb (blinds the enemy and makes them lose track of you). Limited ammo per fight; aims at your target like jutsu.' },
  { id: 'toolNext', name: 'Next ninja tool', info: 'Switch which ninja tool you throw. Buy explosive tags, smoke bombs and a bigger pouch in Spend XP → Gear.' },
  { id: 'castR', name: 'Right hand (jutsu or weapon)', info: 'Skyrim-style casting. Casts the jutsu in your right hand. If you\'re holding a weapon, the right hand holds it, so this swings the weapon instead. Ninjutsu and genjutsu start with a 1-second hand sign; getting hit during it cancels the jutsu.' },
  { id: 'castL', name: 'Left hand (jutsu)', info: 'Casts the jutsu in your left hand. Your left hand always holds a jutsu, even with a weapon in your right.' },
  { id: 'cycleL', name: 'Switch left-hand jutsu', info: 'Quick-swap the left hand to your next favorite jutsu (favorites are set in Edit Player).' },
  { id: 'cycleR', name: 'Switch right-hand jutsu', info: 'Quick-swap the right hand to your next favorite jutsu (only when your right hand is empty).' },
  { id: 'wheel', name: 'Jutsu wheel (equip hands)', info: 'Stops time and lists all your jutsu. Highlight one and press the left-hand button to put it in your left hand, or the right-hand button for your right hand, like Skyrim\'s favorites menu. With a weapon equipped only the left hand is free.' },
  { id: 'swap', name: 'Swap weapon', info: 'Cycle through fists and the weapons you own: Ninja Sword, Bo Staff, Twin Kunai, Executioner\'s Blade.' },
  { id: 'lock', name: 'Target lock', info: 'Flick the right stick left or right to switch targets, e.g. onto a summoned animal. Locks onto the enemy (within 30 m): a red reticle marks them, the camera keeps you both in frame, you strafe around them, and every jutsu aims at them. Turns red-orange when in melee range. Breaks if they get too far. Unlocked: free camera; jutsu fly where you face unless the enemy is roughly in front (white aim ring), and close swings snap toward them. Toggle or hold — set in Settings.' },
  { id: 'lockNext', name: 'Switch lock target', info: 'While locked on, switches the lock to the next enemy, such as their summoned animal. On a controller, flick the right stick left or right to switch to the target on that side (like Elden Ring). With a mouse, flick it sideways. If your locked target is beaten or dispelled, the lock jumps to the next enemy.' },
  { id: 'pause', name: 'Pause', info: 'Pause menu: resume, settings, controls, forfeit.' },
];
const DEF_KEY = { tool: ['KeyG'], toolNext: ['KeyH'], jump: ['Space'], roll: ['ShiftLeft'], punch: ['KeyJ'], kick: ['KeyK'], block: ['KeyL'], dash: ['KeyE'], castL: ['KeyQ'], castR: ['KeyF'], cycleL: ['KeyZ'], cycleR: ['KeyC'], swap: ['KeyY'], wheel: ['Tab'], pause: ['Escape'], lock: ['KeyT'], lockNext: ['KeyR'] };
const DEF_PAD = { castR: [7], castL: [6], punch: [5], kick: [2], block: [4], roll: [1], jump: [0], dash: [10], swap: [3], cycleL: [14], cycleR: [15], tool: [12], toolNext: [13], wheel: [8], pause: [9], lock: [11], lockNext: [] };
export const BIND_VERSION = 2;
const MENU_KEY = { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], confirm: ['Enter', 'Space'], back: ['Escape', 'Backspace'], tabL: ['BracketLeft', 'KeyQ'], tabR: ['BracketRight', 'KeyE'] };
const MENU_PAD = { up: [12], down: [13], left: [14], right: [15], confirm: [0], back: [1], tabL: [4], tabR: [5] };
let KEYMAP, PADMAP, bindKey, bindPad;
const clone = o => JSON.parse(JSON.stringify(o));
export function setBindings(b) {
  bindKey = { ...clone(DEF_KEY), ...(b && b.key ? clone(b.key) : {}) };
  bindPad = { ...clone(DEF_PAD), ...(b && b.pad ? clone(b.pad) : {}) };
  KEYMAP = { ...bindKey, ...MENU_KEY };
  PADMAP = { ...bindPad, ...MENU_PAD };
}
export function getBindings() { return { key: clone(bindKey), pad: clone(bindPad) }; }
export function defaultBindings() { return { key: clone(DEF_KEY), pad: clone(DEF_PAD) }; }
// assign a new binding; if another fight action used it, that action gets this one's old binding (swap)
export function assignBinding(action, dev, code) {
  const map = dev === 'pad' ? bindPad : bindKey;
  const old = map[action] ? map[action].slice() : [];
  for (const a in map) if (a !== action && map[a].includes(code)) map[a] = old.length ? old : [];
  map[action] = [code];
  setBindings({ key: bindKey, pad: bindPad });
}
setBindings(null);

const PAD_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', 'D-pad ↑', 'D-pad ↓', 'D-pad ←', 'D-pad →', 'Xbox'];
export function padName(i) { return PAD_NAMES[i] || 'Button ' + i; }
export function keyName(c) {
  if (!c) return '—';
  if (c.startsWith('Key')) return c.slice(3);
  if (c.startsWith('Digit')) return c.slice(5);
  if (c.startsWith('Numpad')) return 'Num ' + c.slice(6);
  const m = { Space: 'Space', ShiftLeft: 'L Shift', ShiftRight: 'R Shift', ControlLeft: 'L Ctrl', ControlRight: 'R Ctrl', AltLeft: 'L Alt', AltRight: 'R Alt', MetaLeft: 'Cmd', MetaRight: 'Cmd', Escape: 'Esc', Tab: 'Tab', Enter: 'Enter', Backspace: 'Backspace', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`', CapsLock: 'Caps' };
  return m[c] || c;
}
export function bindLabel(action, dev) {
  dev = dev || (inp.padConnected ? 'pad' : 'key');
  const b = dev === 'pad' ? bindPad[action] : bindKey[action];
  if (!b || !b.length) return '—';
  return dev === 'pad' ? padName(b[0]) : keyName(b[0]);
}

// ---- remap capture: the next key or controller button pressed ----
let capture = null, padIgnore = false;
export function startCapture(cb) { capture = { cb, armed: false, t: 0 }; }
export function cancelCapture() { capture = null; }
export function capturing() { return !!capture; }

export function initInput(canvas) {
  addEventListener('keydown', e => {
    if (capture) {
      e.preventDefault();
      if (!e.repeat) { const c = capture; capture = null; c.cb({ dev: 'key', code: e.code }); }
      return;
    }
    keys.add(e.code); justDown.add(e.code); inp.device = 'kb';
    if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && !e.target.matches('input[type=text]')) e.preventDefault();
    if ((e.code === 'Enter' || e.code === 'Space') && e.target.tagName === 'BUTTON') e.preventDefault();
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  canvas.addEventListener('mousedown', e => {
    mouseButtons |= (1 << e.button); mouseTap |= (1 << e.button); inp.device = 'kb';
    if (inp.wantPointerLock && !pointerLocked && canvas.requestPointerLock) { try { canvas.requestPointerLock(); } catch (er) {} }
  });
  addEventListener('mouseup', e => mouseButtons &= ~(1 << e.button));
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('pointerlockchange', () => pointerLocked = document.pointerLockElement === canvas);
  addEventListener('mousemove', e => { if (pointerLocked) { inp.mouseDX += e.movementX; inp.mouseDY += e.movementY; } });
  addEventListener('gamepadconnected', () => { inp.padConnected = true; inp.device = 'pad'; });
  addEventListener('gamepaddisconnected', () => { inp.padConnected = !!getPad(); });
}
export function releasePointer() { if (document.exitPointerLock && pointerLocked) document.exitPointerLock(); }

function getPad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) if (p && p.connected) return p;
  return null;
}
function dz(v) { return Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD); }
const isDown = btn => btn && (btn.pressed || btn.value > 0.5);

export function setTouch(action, on) { touchState[action] = on; if (on) touchTap.add(action); inp.device = 'touch'; }
export const touchAxes = { lx: 0, ly: 0, mx: 0, my: 0 };

export function pollInput(dt) {
  const pad = getPad();
  inp.padConnected = !!pad;
  let lx = 0, ly = 0, mx = 0, my = 0;
  const cur = {};
  // remapping: wait for all controller buttons to be released, then take the next press
  if (capture) {
    capture.t += dt;
    if (pad) {
      const held = pad.buttons.map((b, i) => isDown(b) ? i : -1).filter(i => i >= 0);
      if (!capture.armed) { if (!held.length) capture.armed = true; }
      else if (held.length) { const c = capture; capture = null; padIgnore = true; c.cb({ dev: 'pad', code: held[0] }); }
    }
    if (capture && capture.t > 8) { const c = capture; capture = null; c.cb(null); }
    justDown.clear(); mouseTap = 0; touchTap.clear();
    for (const a of ACTIONS) { inp.pressed[a] = false; inp.released[a] = false; inp.down[a] = false; inp.held[a] = 0; }
    inp.lx = inp.ly = inp.mx = inp.my = 0;
    return;
  }
  // keyboard
  if (keys.has('KeyA')) lx -= 1; if (keys.has('KeyD')) lx += 1;
  if (keys.has('KeyW')) ly -= 1; if (keys.has('KeyS')) ly += 1;
  if (keys.has('ArrowLeft')) mx -= 1; if (keys.has('ArrowRight')) mx += 1;
  if (keys.has('ArrowUp')) my -= 0.6; if (keys.has('ArrowDown')) my += 0.6;
  for (const a of ACTIONS) cur[a] = (KEYMAP[a] || []).some(k => keys.has(k) || justDown.has(k));
  justDown.clear();
  const mb = mouseButtons | mouseTap; mouseTap = 0;
  if (mb & 1) cur.punch = true;
  if (mb & 2) cur.kick = true;
  if (mb & 4) cur.lock = true;
  // gamepad
  if (pad) {
    const ax = pad.axes;
    const plx = dz(ax[0] || 0), ply = dz(ax[1] || 0), pmx = dz(ax[2] || 0), pmy = dz(ax[3] || 0);
    if (plx || ply || pmx || pmy) inp.device = 'pad';
    lx += plx; ly += ply; mx += pmx; my += pmy;
    if (padIgnore) { if (!pad.buttons.some(isDown)) padIgnore = false; }
    else for (const a of ACTIONS) {
      for (const b of PADMAP[a] || []) if (isDown(pad.buttons[b])) { cur[a] = true; inp.device = 'pad'; }
    }
    // left stick also navigates menus
    if (ply < -0.6) cur.up = true; if (ply > 0.6) cur.down = true;
    if (plx < -0.6) cur.left = true; if (plx > 0.6) cur.right = true;
  }
  // touch
  lx += touchAxes.lx; ly += touchAxes.ly; mx += touchAxes.mx; my += touchAxes.my;
  touchAxes.mx = 0; touchAxes.my = 0;
  for (const a in touchState) if (touchState[a]) cur[a] = true;
  for (const a of touchTap) cur[a] = true; touchTap.clear();

  const len = Math.hypot(lx, ly); if (len > 1) { lx /= len; ly /= len; }
  inp.lx = lx; inp.ly = ly; inp.mx = Math.max(-2, Math.min(2, mx)); inp.my = Math.max(-2, Math.min(2, my));
  for (const a of ACTIONS) {
    const d = !!cur[a];
    inp.pressed[a] = d && !inp.down[a];
    inp.released[a] = !d && inp.down[a];
    inp.held[a] = d ? (inp.held[a] || 0) + dt : 0;
    inp.down[a] = d;
  }
}
export function consumeMouse() { const r = [inp.mouseDX, inp.mouseDY]; inp.mouseDX = 0; inp.mouseDY = 0; return r; }
// repeat helper for menu navigation (fires on press, then repeats while held)
const rep = {};
export function navPressed(a, dt) {
  if (inp.pressed[a]) { rep[a] = 0.35; return true; }
  if (inp.down[a]) { rep[a] -= dt; if (rep[a] <= 0) { rep[a] = 0.11; return true; } }
  return false;
}
