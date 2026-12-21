// ===== Game shell: renderer, menus, saves, character creation, NPC generation =====
import * as THREE from './three.module.min.js';
import { RACES, BODIES, STATS, ABILITIES, TYPE_NAMES, DOJUTSU_TREE, abilityCost, GAME_VERSION, UPDATE_URL, RELEASES_API, GEAR, TOOLS, WEAPONS, MELEE_CHAKRA } from './data.js';
import { initAudio, sfx, vol, applyVolumes, suspendAudio, resumeAudio } from './audio.js';
import { inp, initInput, pollInput, navPressed, setTouch, touchAxes, releasePointer, BIND_VERSION, setBindings, getBindings, assignBinding, defaultBindings, FIGHT_ACTIONS, bindLabel, padName, keyName, startCapture, cancelCapture, capturing } from './input.js';
import { buildArena, Fight, esc } from './fight.js';
import { Fighter, loadManny, setUseManny, setUseMocap, SKIN_DEFS, skinReady, defaultSkin } from './fighter.js';
import { loadMocap } from './mocap.js';
import { modelsArePlain, tryAccessCode, savedAccessCode, forgetAccessCode } from './assets.js';
import { Magic } from './particles.js';
import { RoomEnvironment } from './lib/RoomEnvironment.js';
import { FXPool } from './fx.js';
import { openMinigame, updateMinigame, minigameActive } from './minigames.js';

const $ = (s, r = document) => r.querySelector(s);
const SAVE_KEY = 'nf_saves_v1', SET_KEY = 'nf_settings_v1';
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
};

// ---------- Menu navigation for controller / keyboard ----------
class MenuNav {
  items(root) { return [...root.querySelectorAll('.btn:not([disabled]), input[type=range]')].filter(e => e.offsetParent !== null); }
  focusFirst(root) { const it = this.items(root); const p = root.querySelector('.btn.primary:not([disabled])') || it[0]; if (p) p.focus({ preventScroll: false }); }
  update(dt, root) {
    const items = this.items(root); if (!items.length) return;
    let cur = document.activeElement;
    const dirs = ['up', 'down', 'left', 'right'];
    if (!items.includes(cur)) { if (dirs.some(d => navPressed(d, dt)) || inp.pressed.confirm) this.focusFirst(root); return; }
    for (const d of dirs) {
      if (!navPressed(d, dt)) continue;
      if (cur.type === 'range' && (d === 'left' || d === 'right')) {
        const step = +cur.step || 1; cur.value = +cur.value + (d === 'left' ? -step : step); cur.dispatchEvent(new Event('input', { bubbles: true })); sfx('move'); continue;
      }
      const nxt = this.move(cur, d, items); if (nxt) { nxt.focus({ preventScroll: true }); nxt.scrollIntoView({ block: 'nearest', inline: 'nearest' }); sfx('move'); cur = nxt; }
    }
    if (inp.pressed.confirm && cur.tagName === 'BUTTON') { sfx('click'); cur.click(); }
  }
  move(cur, d, items) {
    const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bs = 1e9;
    for (const it of items) {
      if (it === cur) continue;
      const b = it.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
      const dx = bx - ax, dy = by - ay;
      let main, side;
      if (d === 'up') { if (b.bottom > a.top + 2) continue; main = -dy; side = Math.abs(dx); }
      if (d === 'down') { if (b.top < a.bottom - 2) continue; main = dy; side = Math.abs(dx); }
      if (d === 'left') { if (b.right > a.left + 2) continue; main = -dx; side = Math.abs(dy); }
      if (d === 'right') { if (b.left < a.right - 2) continue; main = dx; side = Math.abs(dy); }
      const s = main + side * 2.2;
      if (s < bs) { bs = s; best = it; }
    }
    return best;
  }
}

// ---------- names / NPC generation ----------
const NAMES_M = ['Kaito', 'Ren', 'Haru', 'Sora', 'Daiki', 'Takeshi', 'Ryo', 'Akira', 'Kenji', 'Yuto', 'Jiro', 'Raiden', 'Shin', 'Tobi', 'Goro'];
const NAMES_F = ['Aiko', 'Hana', 'Mei', 'Yuki', 'Rin', 'Sakuya', 'Kaede', 'Nami', 'Emi', 'Tsubaki', 'Akane', 'Hotaru', 'Mio', 'Suzu', 'Ayame'];
const SURN = ['Tanaka', 'Mori', 'Kuroda', 'Fujita', 'Ishida', 'Kaneko', 'Sato', 'Okada', 'Hayashi', 'Nomura'];
const pick = a => a[Math.floor(Math.random() * a.length)];
const rnd = (a, b) => a + Math.random() * (b - a);

export function investedOf(ch) { return (ch.stats.tai + ch.stats.chakra + ch.stats.nin + ch.stats.gen) + (ch.spent || 0); }
function levelOf(ch) { return 1 + Math.floor(Math.max(0, investedOf(ch) - 100) / 25); }

function newChar() {
  return {
    id: 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1e4), name: '', gender: 'male', race: 'human', body: 'athletic',
    stats: { tai: 0, chakra: 0, nin: 0, gen: 0 }, dojutsu: { sharingan: 0, byakugan: 0 }, spent: 0,
    xp: 0, owned: [], favorites: [], weapon: 'fist', wins: 0, losses: 0, level: 1, offers: null, nextFight: null, created: Date.now(),
  };
}
function generateNPC(player, tier) {
  const f = { strong: rnd(1.12, 1.25), even: rnd(0.95, 1.05), weak: rnd(0.75, 0.86) }[tier];
  // unspent wallet XP counts too, so a fresh character still gets real opponents
  const power = Math.round(Math.max(100, investedOf(player) + (player.xp || 0)) * f);
  const gender = Math.random() < 0.5 ? 'male' : 'female';
  const race = pick(Object.keys(RACES));
  const ch = newChar();
  Object.assign(ch, { gender, race, body: pick(Object.keys(BODIES)), npc: true });
  ch.skin = pick(Object.keys(SKIN_DEFS).filter(k => SKIN_DEFS[k].gender === 'any' || SKIN_DEFS[k].gender === gender));
  ch.name = (gender === 'male' ? pick(NAMES_M) : pick(NAMES_F)) + ' ' + (race === 'human' ? pick(SURN) : RACES[race].name);
  // stats: ~70% of power, random weights (favor a style)
  const style = pick(['tai', 'nin', 'gen', 'mix']);
  const w = { tai: rnd(0.5, 1), chakra: rnd(0.5, 1), nin: rnd(0.5, 1), gen: rnd(0.3, 1) };
  if (style !== 'mix') w[style] += 1.3;
  const sw = w.tai + w.chakra + w.nin + w.gen, statPts = Math.round(power * 0.7);
  for (const k in w) ch.stats[k] = Math.round(statPts * w[k] / sw);
  let budget = power - statPts;
  ch.owned = [...RACES[race].unlock];
  if (RACES[race].dojutsu) { ch.dojutsu[RACES[race].dojutsu] = 1; }
  // dojutsu levels
  const eye = RACES[race].dojutsu;
  if (eye) { const tree = DOJUTSU_TREE[eye]; for (const t of tree) { if (t.lvl <= ch.dojutsu[eye]) continue; if (budget >= t.cost && Math.random() < 0.6) { ch.dojutsu[eye] = t.lvl; budget -= t.cost; } } }
  // abilities
  const pool = Object.entries(ABILITIES).filter(([id, a]) => !ch.owned.includes(id) && a.type !== 'dojutsu' && (a.type !== 'clan' || a.clan === race) && a.type !== 'cyborg');
  for (let tries = 0; tries < 30 && budget >= 10; tries++) {
    const [id, a] = pick(pool);
    if (ch.owned.includes(id)) continue;
    if (a.type === 'gen' && style === 'tai' && Math.random() < 0.6) continue;
    const c = abilityCost(a); if (c > budget) continue;
    ch.owned.push(id); budget -= c;
  }
  if (eye) for (const [id, a] of Object.entries(ABILITIES)) if (a.eye === eye && (a.req || 1) <= ch.dojutsu[eye] && !ch.owned.includes(id)) ch.owned.push(id);
  if (Math.random() < 0.45) { const w = pick(['sword', 'staff', 'kunai', 'cleaver']); ch.owned.push(w); ch.weapon = w; }
  ch.spent = power - statPts - budget;
  ch.level = levelOf(ch);
  const xp = Math.round({ strong: 45, even: 30, weak: 18 }[tier] * (1 + (ch.level - 1) * 0.06));
  return { ch, tier, xp };
}

// ---------- Game ----------
class Game {
  constructor() {
    this.canvas = $('#c');
    this.settings = Object.assign({ quality: 'auto', shadows: true, fps: false, lookSens: 1, touch: 'auto', lockMode: 'toggle', lockStart: true, model: 'manny', mocap: true, lights: true, particles: 'high', vol: { ...vol } }, store.get(SET_KEY, {}));
    Object.assign(vol, this.settings.vol);
    // controller layout changed (Skyrim-style hands): older saved remaps are reset once
    if (this.settings.bindVer !== BIND_VERSION) { this.settings.bindings = null; this.settings.bindVer = BIND_VERSION; store.set(SET_KEY, this.settings); }
    setBindings(this.settings.bindings);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.1, 900);
    this.arenaR = 40;
    this.arena = buildArena(this.scene, this.arenaR);
    // soft studio reflections so the character materials (metal, skin, cloth) read properly
    try { const pm = new THREE.PMREMGenerator(this.renderer); this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); } catch (e) { console.warn('env map', e); }
    this.fx = new FXPool(this.scene); // all effect pools created up front
    this.magic = new Magic(this.scene, { lights: this.settings.lights !== false, max: 1000 });
    this.magic.setQuality(this.settings.particles === 'low' ? 0.5 : 1);
    // pre-compile every effect's shader so nothing hitches the first time it appears
    for (const t in this.fx.pools) for (const it of this.fx.pools[t]) it.obj.visible = true;
    try { this.renderer.compile(this.scene, this.camera); } catch (e) {}
    for (const t in this.fx.pools) for (const it of this.fx.pools[t]) it.obj.visible = false;
    this.menuNav = new MenuNav();
    this.fight = null; this.menuFighter = null; this.ch = null;
    this.ui = $('#ui');
    $('#fps').style.display = this.settings.fps ? 'block' : 'none';
    this.applyQuality();
    addEventListener('resize', () => this.resize()); this.resize();
    initInput(this.canvas);
    this.setupTouch();
    this.setupAndroid();
    document.addEventListener('visibilitychange', () => document.hidden ? suspendAudio() : resumeAudio());
    addEventListener('pointerdown', () => initAudio(), { once: false });
    addEventListener('keydown', () => initAudio());
    this.last = performance.now(); this.fpsT = 0; this.frames = 0;
    setUseManny(this.settings.model !== 'simple'); setUseMocap(this.settings.mocap !== false);
    // load the Unreal mannequin and the Mixamo clips before the first menu (falls back gracefully if either fails)
    this.unlock().then(() => Promise.all([
      loadManny().catch(e => { console.warn('Manny failed to load', e); setUseManny(false); }),
      loadMocap().catch(e => { console.warn('Mixamo clips failed to load', e); setUseMocap(false); }),
    ])).finally(() => { this.showStart(); this.checkUpdate(); });
    requestAnimationFrame(t => this.loop(t));
  }
  // ---- rendering ----
  shadowsOn() { return !!this.settings.shadows && !this.autoNoShadow; }
  applyQuality() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (this.settings.quality === 'auto') {
      // dynamic resolution: start mid, then the frame-rate governor in loop() moves it
      this.prMax = Math.max(0.6, Math.min(1.5, dpr * 0.85)); this.prMin = 0.55;
      this.pr = Math.min(this.prMax, this.pr && this.autoTuned ? this.pr : dpr * 0.6);
    } else {
      const q = { low: 0.55, med: 0.75, high: 1.0 }[this.settings.quality] || 0.75;
      this.pr = Math.max(0.55, Math.min(dpr * q, 1.6)); this.autoNoShadow = false;
    }
    this.pr = Math.max(0.55, this.pr);
    this.renderer.setPixelRatio(this.pr);
    this.renderer.shadowMap.enabled = this.shadowsOn();
    this.arena.sun.castShadow = this.shadowsOn();
    this.scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
    if (this.fight) this.fight.applyShadowSetting();
    if (this.menuFighter) this.menuFighter.blob.visible = !this.settings.shadows;
    this.resize();
  }
  resize() { const w = innerWidth, h = innerHeight; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); if (this.magic) this.magic.setScale(h * this.pr); }
  loop(t) {
    requestAnimationFrame(tt => this.loop(tt));
    let dt = (t - this.last) / 1000; this.last = t; if (dt > 0.1) dt = 0.1;
    pollInput(dt);
    if (this.fight) { this.fight.update(dt); this.governor(dt); }
    else if (minigameActive()) { updateMinigame(dt); }
    else {
      this.menuUpdate(dt);
      // menu backdrop: slow orbit around the arena with your fighter
      this.orbit = (this.orbit || 0) + dt * 0.12;
      this.camera.position.set(Math.sin(this.orbit) * 5.5, 2.0, Math.cos(this.orbit) * 5.5);
      this.camera.lookAt(0, 1.1, 0);
      if (this.menuFighter) this.menuFighter.update(dt, { x: 0, z: 0, face: this.orbit * 0 + Math.PI * 0.25 }, null);
      this.fx.update(dt); this.magic.update(dt);
      const ps = $('#padState'); if (ps && ps._c !== inp.padConnected) { ps._c = inp.padConnected; ps.textContent = inp.padConnected ? 'Controller connected' : 'Connect an Xbox controller or use touch/keyboard'; }
    }
    if (this.arena.update) this.arena.update(t * 0.001);
    if (!minigameActive()) this.renderer.render(this.scene, this.camera);
    if (this.settings.fps) { this.frames++; this.fpsT += dt; if (this.fpsT > 0.5) { $('#fps').textContent = Math.round(this.frames / this.fpsT) + ' fps'; this.frames = 0; this.fpsT = 0; } }
  }
  // keeps the game near 60 fps: first lowers resolution, then particles, then shadows; raises resolution back when there's headroom
  governor(dt) {
    const g = this.gov || (this.gov = { t: 0, n: 0, good: 0, cool: 0 });
    g.t += dt; g.n++; if (g.cool > 0) g.cool -= dt;
    if (g.t < 1) return;
    const fps = g.n / g.t; g.t = 0; g.n = 0;
    if (this.settings.quality !== 'auto' || this.fight.paused || this.fight.wheelOpen) return;
    this.autoTuned = true;
    if (fps < 50) {
      g.good = 0; g.cool = 4;
      if (this.pr > this.prMin + 0.01) { this.pr = Math.max(this.prMin, this.pr - (fps < 40 ? 0.15 : 0.08)); this.renderer.setPixelRatio(this.pr); this.resize(); }
      else if (this.magic.quality > 0.5) this.magic.setQuality(0.5);
      else if (this.shadowsOn()) { this.autoNoShadow = true; this.renderer.shadowMap.enabled = false; this.arena.sun.castShadow = false; this.scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); this.fight.applyShadowSetting(); }
    } else if (fps > 58) {
      if (++g.good >= 3 && g.cool <= 0 && this.pr < this.prMax - 0.01) { g.good = 0; this.pr = Math.min(this.prMax, this.pr + 0.05); this.renderer.setPixelRatio(this.pr); this.resize(); }
    } else g.good = 0;
  }
  setMenuFighter(ch) {
    if (this.menuFighter) this.menuFighter.dispose();
    this.menuFighter = ch ? new Fighter(this.scene, ch, true) : null;
    if (this.menuFighter) { this.menuFighter.pos.set(0, 0, 0); this.menuFighter.blob.visible = !this.settings.shadows; this.menuFighter.root.traverse(o => { if (o.isMesh) o.castShadow = this.settings.shadows; }); }
  }
  // ---- menu input ----
  menuUpdate(dt) {
    if (capturing()) return;
    if (this.overlayOpen()) { const ov = this.topOverlay(); if (inp.pressed.back) { this.closeOverlay(); return; } this.menuNav.update(dt, ov); return; }
    if (inp.pressed.back && this.backFn) { sfx('click'); this.backFn(); return; }
    if (this.tabFn) { if (inp.pressed.tabL) this.tabFn(-1); if (inp.pressed.tabR) this.tabFn(1); }
    this.menuNav.update(dt, this.ui);
  }
  overlayOpen() { return !!document.querySelector('.ov.open'); }
  topOverlay() { const l = document.querySelectorAll('.ov.open'); return l[l.length - 1]; }
  closeOverlay() { const o = this.topOverlay(); if (!o) return; o.classList.remove('open'); const cb = o._onClose; o._onClose = null; if (cb) cb(); else this.menuNav.focusFirst(this.fight ? $('#pause') : this.ui); sfx('click'); }
  openOverlay(id, html, onClose) {
    const o = $('#' + id); o.innerHTML = `<div class="ovbox">${html}</div>`; o.classList.add('open'); o._onClose = onClose;
    o.querySelectorAll('[data-close]').forEach(b => b.onclick = () => this.closeOverlay());
    this.menuNav.focusFirst(o); return o;
  }
  render(html, back, tabFn) {
    this.ui.innerHTML = html; this.ui.style.display = 'flex'; this.backFn = back || null; this.tabFn = tabFn || null;
    this.ui.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { sfx('click'); this[b.dataset.go](); });
    requestAnimationFrame(() => this.menuNav.focusFirst(this.ui));
  }
  toast(msg) { const t = $('#mtoast'); t.textContent = msg; t.classList.add('show'); clearTimeout(this._mt); this._mt = setTimeout(() => t.classList.remove('show'), 1800); }

  // ---- saves ----
  saves() { return store.get(SAVE_KEY, { chars: {}, last: null }); }
  save(silent) {
    if (!this.ch) return;
    this.ch.level = levelOf(this.ch);
    const s = this.saves(); s.chars[this.ch.id] = this.ch; s.last = this.ch.id;
    const ok = store.set(SAVE_KEY, s);
    if (!silent) this.toast(ok ? 'Game saved' : 'Could not save on this device');
  }

  // ===== ACCESS LOCK: public builds need the owner's access code to unlock the game =====
  async unlock() {
    if (await modelsArePlain()) return;
    const saved = savedAccessCode();
    if (saved && await tryAccessCode(saved)) return;
    if (saved) forgetAccessCode();
    await new Promise(resolve => {
      const show = (err) => {
        this.render(`<div class="start"><h1 class="logo">NARUTO<span>FIGHTER</span></h1>
          <p class="sub">Private build · enter your access code</p>
          <div class="col narrow"><label class="field"><input type="text" id="acc" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Access code"></label>
          ${err ? '<p class="note" style="color:#ff8a8a">That code didn\'t work.</p>' : ''}
          <button class="btn primary" id="accB">Unlock</button></div></div>`);
        const go = async () => { const b = $('#accB'); b.disabled = true; b.textContent = 'Checking…'; if (await tryAccessCode($('#acc').value)) resolve(); else show(true); };
        $('#accB').onclick = go; $('#acc').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
        setTimeout(() => $('#acc') && $('#acc').focus(), 50);
      };
      show(false);
    });
    this.render(`<div class="start"><h1 class="logo">NARUTO<span>FIGHTER</span></h1><p class="sub">Unlocking…</p></div>`);
  }
  // ===== START SCREEN =====
  showStart() {
    this.ch = null; this.setMenuFighter(null);
    const s = this.saves(); const has = Object.keys(s.chars).length > 0;
    this.render(`
      <div class="start">
        <h1 class="logo">NARUTO<span>FIGHTER</span></h1>
        <p class="sub">3rd-person arena shinobi battles</p>
        <div class="col narrow">
          ${has ? `<button class="btn primary" id="cont">Continue: ${esc(s.chars[s.last]?.name || 'last save')}</button>` : ''}
          <button class="btn ${has ? '' : 'primary'}" data-go="startCreate">New game</button>
          <button class="btn" id="loadB" ${has ? '' : 'disabled'}>Load game</button>
          <button class="btn" id="setB">Audio and settings</button>
          <button class="btn" id="helpB">Controls</button>
        </div>
        <p class="ver">v${GAME_VERSION} · <span id="padState">${inp.padConnected ? 'Controller connected' : 'Connect an Xbox controller or use touch/keyboard'}</span></p>
      </div>`);
    if (has) $('#cont').onclick = () => this.loadChar(s.last);
    $('#loadB').onclick = () => this.showLoadList(true);
    $('#setB').onclick = () => this.openSettings();
    $('#helpB').onclick = () => this.openHelp();
  }
  loadChar(id) {
    const s = this.saves(); const ch = s.chars[id]; if (!ch) return this.toast('Save not found');
    ch.favorites ||= []; ch.owned ||= []; ch.dojutsu ||= { sharingan: 0, byakugan: 0 };
    this.ch = ch; s.last = id; store.set(SAVE_KEY, s);
    this.setMenuFighter(ch); this.showMain('fight');
  }
  showLoadList(fromStart) {
    const s = this.saves(); const list = Object.values(s.chars).sort((a, b) => b.created - a.created);
    this.render(`<div class="panel"><div class="hdr"><h2>Load game</h2><button class="btn sm" id="bk">Back</button></div>
      <div class="list">${list.map(c => `<div class="row"><div><b>${esc(c.name)}</b><small>${RACES[c.race].name} · ${c.gender} · Lv ${c.level} · ${c.xp} XP · ${c.wins}W/${c.losses}L</small></div>
        <button class="btn sm primary" data-load="${c.id}">Load</button><button class="btn sm danger" data-del="${c.id}">Delete</button></div>`).join('') || '<p>No saves yet.</p>'}</div></div>`, () => fromStart ? this.showStart() : this.showMain('saves'));
    $('#bk').onclick = () => this.backFn();
    this.ui.querySelectorAll('[data-load]').forEach(b => b.onclick = () => this.loadChar(b.dataset.load));
    this.ui.querySelectorAll('[data-del]').forEach(b => b.onclick = () => this.confirm(`Delete ${esc(s.chars[b.dataset.del].name)}? This can't be undone.`, () => {
      const ss = this.saves(); delete ss.chars[b.dataset.del]; if (ss.last === b.dataset.del) ss.last = Object.keys(ss.chars)[0] || null; store.set(SAVE_KEY, ss); this.showLoadList(fromStart);
    }));
  }
  confirm(msg, yes) {
    this.openOverlay('ov1', `<p>${msg}</p><div class="rowb"><button class="btn danger" id="cy">Yes</button><button class="btn primary" data-close>Cancel</button></div>`);
    $('#cy').onclick = () => { this.closeOverlay(); yes(); };
  }

  // ===== CHARACTER CREATION =====
  startCreate() { this.draft = newChar(); this.createStep = 0; this.showCreate(); }
  showCreate() {
    const d = this.draft, steps = ['Gender', 'Clan', 'Body type', 'Starting XP'];
    const step = this.createStep;
    const head = `<div class="hdr"><h2>Create your ninja <small>${step + 1}/4 · ${steps[step]}</small></h2><button class="btn sm" id="bk">Back</button></div>`;
    let body = '';
    if (step === 0) {
      body = `<div class="cards two">${['male', 'female'].map(g => `<button class="btn card ${d.gender === g ? 'sel' : ''}" data-g="${g}"><b>${g === 'male' ? 'Male' : 'Female'}</b><small>${g === 'male' ? 'Short spiky hair, broad shoulders' : 'Ponytail, wider hips'}</small></button>`).join('')}</div>
        <label class="field">Name <input type="text" id="nm" maxlength="18" value="${esc(d.name)}" placeholder="Your ninja's name"></label>`;
    } else if (step === 1) {
      body = `<div class="cards">${Object.entries(RACES).map(([k, r]) => `<button class="btn card ${d.race === k ? 'sel' : ''}" data-r="${k}"><b><i class="sw" style="background:#${r.color.toString(16).padStart(6, '0')}"></i>${r.name}</b><small>${r.desc}</small></button>`).join('')}</div>`;
    } else if (step === 2) {
      d.skin ||= defaultSkin(d);
      body = `<h3>Look</h3>${this.lookCards(d)}<h3>Body type</h3><div class="cards three">${Object.entries(BODIES).map(([k, b]) => `<button class="btn card ${d.body === k ? 'sel' : ''}" data-b="${k}"><b>${b.name}</b><small>${b.desc}<br>HP ×${b.hp} · Speed ×${b.speed} · Damage ×${b.dmg}</small></button>`).join('')}</div>`;
    } else {
      const eye = RACES[d.race].dojutsu;
      const pool = () => 100 - (d.stats.tai + d.stats.chakra + d.stats.nin + d.stats.gen) - (eye ? treeCost(eye, d.dojutsu[eye]) : 0);
      const rows = STATS.map(s => `<div class="alloc"><div><b>${s.name}</b><small>${s.desc}</small></div><button class="btn sm" data-dec="${s.id}">−5</button><span class="num" id="v_${s.id}">${d.stats[s.id]}</span><button class="btn sm" data-inc="${s.id}">+5</button></div>`).join('');
      const eyeRow = eye ? `<div class="alloc eye"><div><b>${eye === 'sharingan' ? 'Sharingan' : 'Byakugan'} tree</b><small id="eyeName">${eyeLabel(eye, d.dojutsu[eye])}</small></div><button class="btn sm" data-edec>−</button><span class="num" id="v_eye">Lv ${d.dojutsu[eye]}</span><button class="btn sm" data-einc>+</button></div>` : '';
      body = `<p class="pool">XP left to spend: <b id="pool">${pool()}</b> / 100</p><div class="allocs">${rows}${eyeRow}</div>`;
      this._pool = pool;
    }
    const nextLabel = step === 3 ? 'Finish' : 'Next';
    this.render(`<div class="panel">${head}${body}<div class="foot"><button class="btn primary" id="nx">${nextLabel}</button></div></div>`,
      () => { if (this.createStep > 0) { this.createStep--; this.showCreate(); } else this.showStart(); });
    $('#bk').onclick = () => this.backFn();
    const re = () => this.showCreate();
    this.ui.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { d.gender = b.dataset.g; d.name = $('#nm').value; re(); });
    this.ui.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { d.race = b.dataset.r; re(); });
    this.ui.querySelectorAll('[data-b]').forEach(b => b.onclick = () => { d.body = b.dataset.b; re(); });
    this.ui.querySelectorAll('[data-skin]').forEach(b => b.onclick = () => { d.skin = b.dataset.skin; re(); this.refocus(`[data-skin="${d.skin}"]`); });
    const upd = () => { for (const s of STATS) $('#v_' + s.id).textContent = d.stats[s.id]; $('#pool').textContent = this._pool(); const eye = RACES[d.race].dojutsu; if (eye) { $('#v_eye').textContent = 'Lv ' + d.dojutsu[eye]; $('#eyeName').textContent = eyeLabel(eye, d.dojutsu[eye]); } };
    this.ui.querySelectorAll('[data-inc]').forEach(b => b.onclick = () => { const k = b.dataset.inc; const add = Math.min(5, this._pool()); if (add <= 0) return sfx('error'); d.stats[k] += add; upd(); });
    this.ui.querySelectorAll('[data-dec]').forEach(b => b.onclick = () => { const k = b.dataset.dec; d.stats[k] = Math.max(0, d.stats[k] - 5); upd(); });
    const e1 = $('[data-einc]'), e0 = $('[data-edec]');
    if (e1) e1.onclick = () => { const eye = RACES[d.race].dojutsu, next = DOJUTSU_TREE[eye][d.dojutsu[eye]]; if (!next || next.cost > this._pool()) return sfx('error'); d.dojutsu[eye]++; upd(); };
    if (e0) e0.onclick = () => { const eye = RACES[d.race].dojutsu; if (d.dojutsu[eye] > 0) d.dojutsu[eye]--; upd(); };
    $('#nx').onclick = () => {
      if (step === 0) { d.name = ($('#nm').value || '').trim() || (d.gender === 'male' ? pick(NAMES_M) : pick(NAMES_F)); }
      if (step === 1) { const eye = RACES[d.race].dojutsu; d.dojutsu = { sharingan: 0, byakugan: 0 }; if (eye) d.dojutsu[eye] = 1; this.fixPool(); }
      if (step < 3) { this.createStep++; this.showCreate(); return; }
      if (this._pool() < 0) return sfx('error');
      this.finishCreate();
    };
  }
  fixPool() { const d = this.draft, eye = RACES[d.race].dojutsu; let over = (d.stats.tai + d.stats.chakra + d.stats.nin + d.stats.gen) + (eye ? treeCost(eye, d.dojutsu[eye]) : 0) - 100; for (const k of ['gen', 'nin', 'chakra', 'tai']) { while (over > 0 && d.stats[k] > 0) { d.stats[k]--; over--; } } }
  finishCreate() {
    const d = this.draft, eye = RACES[d.race].dojutsu;
    const left = 100 - (d.stats.tai + d.stats.chakra + d.stats.nin + d.stats.gen) - (eye ? treeCost(eye, d.dojutsu[eye]) : 0);
    d.xp = left; d.spent = eye ? treeCost(eye, d.dojutsu[eye]) : 0;
    d.owned = [...RACES[d.race].unlock];
    if (eye) unlockEye(d);
    d.favorites = d.owned.slice(0, 4);
    d.level = levelOf(d);
    this.ch = d; this.draft = null;
    this.save(true);
    this.setMenuFighter(d);
    sfx('win');
    this.showMain('fight');
  }

  // ===== MAIN MENU =====
  showMain(tab = this.tab || 'fight') {
    this.tab = tab;
    const ch = this.ch; ch.level = levelOf(ch);
    const tabs = [['fight', 'Choose next fight'], ['spend', 'Spend XP'], ['edit', 'Edit player'], ['hotel', 'Hotel'], ['saves', 'Load / Save']];
    let content = '';
    if (tab === 'fight') content = this.tabFight();
    else if (tab === 'spend') content = this.tabSpend();
    else if (tab === 'edit') content = this.tabEdit();
    else if (tab === 'hotel') content = this.tabHotel();
    else content = this.tabSaves();
    this.render(`<div class="main">
      <div class="top"><div class="who"><b>${esc(ch.name)}</b><small>${RACES[ch.race].name} · Lv ${ch.level} · ${ch.wins}W/${ch.losses}L</small></div>
        <div class="wallet"><b>${ch.xp}</b> XP</div>
        <a class="btn sm upd" id="updB" href="${UPDATE_URL}" target="_blank" rel="noopener">Update game<i id="updDot"></i></a>
        <button class="btn sm" id="ctlB">Controls</button><button class="btn sm" id="setB">Settings</button></div>
      <div class="tabs">${tabs.map(([k, n]) => `<button class="btn tab ${k === tab ? 'on' : ''}" data-tab="${k}">${n}</button>`).join('')}<span class="lbrb">LB / RB</span></div>
      <div class="content" id="content">${content}</div></div>`,
      () => {}, (dir) => { const i = tabs.findIndex(t => t[0] === this.tab); const n = tabs[(i + dir + tabs.length) % tabs.length][0]; sfx('click'); this.showMain(n); });
    this.ui.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => this.showMain(b.dataset.tab));
    $('#setB').onclick = () => this.openSettings();
    $('#ctlB').onclick = () => this.openHelp();
    if (this.updateAvailable) $('#updDot').className = 'dot';
    this.bindTab(tab);
    requestAnimationFrame(() => { const f = this.ui.querySelector('#content .btn.primary:not([disabled])') || this.ui.querySelector('.tab.on'); f && f.focus(); });
  }
  bindTab(tab) {
    const ch = this.ch, U = this.ui;
    if (tab === 'fight') {
      U.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { ch.nextFight = ch.offers[+b.dataset.pick]; this.save(true); this.toast('Opponent locked in · autosaved'); this.showMain('fight'); });
      const sb = $('#startFight'); if (sb) sb.onclick = () => this.startFight();
      const rr = $('#reroll'); if (rr) rr.onclick = () => { ch.offers = null; ch.nextFight = null; this.showMain('fight'); };
    }
    if (tab === 'spend') {
      U.querySelectorAll('[data-sub]').forEach(b => b.onclick = () => { this.spendSub = b.dataset.sub; this.showMain('spend'); });
      U.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => this.buy(b.dataset.buy));
      U.querySelectorAll('[data-stat]').forEach(b => b.onclick = () => { const [k, n] = b.dataset.stat.split(':'); const c = +n; if (ch.xp < c) return this.toast('Not enough XP'), sfx('error'); ch.xp -= c; ch.stats[k] += c; sfx('buy'); this.save(true); this.showMain('spend'); this.refocus(`[data-stat="${b.dataset.stat}"]`); });
    }
    if (tab === 'edit') {
      U.querySelectorAll('[data-esub]').forEach(b => b.onclick = () => { this.editSub = b.dataset.esub; this.showMain('edit'); });
      U.querySelectorAll('[data-fav]').forEach(b => b.onclick = () => { const id = b.dataset.fav; const f = ch.favorites; const i = f.indexOf(id); if (i >= 0) f.splice(i, 1); else f.push(id); sfx('blip'); this.save(true); this.showMain('edit'); this.refocus(`[data-fav="${id}"]`); });
      U.querySelectorAll('[data-eye]').forEach(b => b.onclick = () => this.upgradeEye(b.dataset.eye));
      U.querySelectorAll('[data-weapon]').forEach(b => b.onclick = () => { ch.weapon = b.dataset.weapon; this.menuFighter?.setWeapon(ch.weapon); this.save(true); this.showMain('edit'); });
      U.querySelectorAll('[data-body]').forEach(b => b.onclick = () => { ch.body = b.dataset.body; this.setMenuFighter(ch); this.save(true); this.showMain('edit'); });
      U.querySelectorAll('[data-skin]').forEach(b => b.onclick = () => { ch.skin = b.dataset.skin; this.setMenuFighter(ch); this.save(true); this.showMain('edit'); this.refocus(`[data-skin="${ch.skin}"]`); });
      const rn = $('#rename'); if (rn) rn.onclick = () => { const v = $('#nm2').value.trim(); if (v) { ch.name = v.slice(0, 18); this.save(true); this.showMain('edit'); } };
    }
    if (tab === 'hotel') {
      U.querySelectorAll('[data-mini]').forEach(b => b.onclick = () => this.playMini(b.dataset.mini));
      const ex = $('#exitHotel'); if (ex) ex.onclick = () => this.showMain('fight');
    }
    if (tab === 'saves') {
      $('#saveNow').onclick = () => this.save();
      $('#loadOther').onclick = () => { this.save(true); this.showLoadList(false); };
      $('#toStart').onclick = () => { this.save(true); this.showStart(); };
    }
  }
  refocus(sel) { requestAnimationFrame(() => { const e = this.ui.querySelector(sel); if (e) e.focus(); }); }

  tabFight() {
    const ch = this.ch;
    if (!ch.offers) { ch.offers = ['strong', 'even', 'weak'].map(t => generateNPC(ch, t)); this.save(true); }
    const tierName = { strong: 'Stronger', even: 'Even match', weak: 'Weaker' };
    const cards = ch.offers.map((o, i) => {
      const n = o.ch, sel = ch.nextFight && ch.nextFight.ch.id === n.id;
      const ab = n.owned.filter(id => ABILITIES[id]).map(id => ABILITIES[id].name);
      return `<button class="btn card npc ${o.tier} ${sel ? 'sel' : ''}" data-pick="${i}">
        <img class="pt" src="${this.portrait(n)}" alt="${esc(n.name)}"><span class="info">
        <span class="tier">${tierName[o.tier]}</span><b>${esc(n.name)}</b>
        <small>${RACES[n.race].name} · ${n.gender} · ${BODIES[n.body].name} · Lv ${n.level}${n.weapon === 'sword' ? ' · Sword' : ''}</small>
        <div class="st">${STATS.map(s => `<span>${s.name.replace('Max ', '')}<i style="width:${Math.min(100, n.stats[s.id])}%"></i><em>${(n.stats[s.id] / 10).toFixed(1)}</em></span>`).join('')}</div>
        <small class="abl">${ab.slice(0, 4).map(esc).join(' · ')}${ab.length > 4 ? ` +${ab.length - 4}` : ''}</small>
        <span class="pay">+${o.xp} XP</span></span></button>`;
    }).join('');
    const nf = ch.nextFight;
    return `<div class="cards three">${cards}</div>
      <div class="foot">${nf ? `<p>Next fight: <b>${esc(nf.ch.name)}</b> for ${nf.xp} XP</p><button class="btn primary big" id="startFight">Start fight</button>` : '<p>Pick an opponent. The game autosaves when you choose.</p>'}
      <button class="btn sm" id="reroll">New opponents</button></div>`;
  }
  tabSpend() {
    const ch = this.ch, sub = this.spendSub || 'stats';
    const subs = [['stats', 'Stats'], ['nin', 'Ninjutsu'], ['def', 'Defensive'], ['gen', 'Genjutsu'], ['tai', 'Taijutsu'], ['sage', 'Sage modes'], ['summon', 'Summoning'], ['clan', RACES[ch.race].name + ' clan'], ['cyborg', 'Cyborg'], ['gear', 'Gear and tools']];
    let body = '';
    if (sub === 'stats') {
      body = `<div class="allocs">${STATS.map(s => `<div class="alloc"><div><b>${s.name} <em>${(ch.stats[s.id] / 10).toFixed(1)}</em></b><small>${s.desc} · ${ch.stats[s.id]} points</small></div><button class="btn sm" data-stat="${s.id}:1">+1 (1 XP)</button><button class="btn sm" data-stat="${s.id}:5">+5 (5 XP)</button><button class="btn sm" data-stat="${s.id}:10">+10 (10 XP)</button></div>`).join('')}</div>`;
    } else if (sub === 'gear') {
      const free = Object.values(TOOLS).filter(t => t.free).map(t => `${t.name} ×${t.ammo}`).join(', ');
      body = `<p class="note">Every fight you start with: ${free}. Throw with the Tool button.</p><div class="cards">${Object.entries(GEAR).map(([id, g]) => abilCard(id, { name: g.name, type: 'gear', desc: g.desc }, ch.owned.includes(id), g.cost, ch.xp)).join('')}</div>`;
    } else {
      const list = Object.entries(ABILITIES).filter(([id, a]) => a.type === sub && (sub !== 'clan' || a.clan === ch.race));
      body = `<p class="note">Group 1 costs 10 XP, group 2 costs 20 XP, group 3 costs 30 XP.${sub === 'cyborg' ? ' Cyborg parts give clan powers through engineering, with drawbacks.' : ''}</p>
        <div class="cards">${list.map(([id, a]) => abilCard(id, a, ch.owned.includes(id), abilityCost(a), ch.xp)).join('')}</div>`;
    }
    return `<div class="subtabs">${subs.map(([k, n]) => `<button class="btn sm ${k === sub ? 'on' : ''}" data-sub="${k}">${n}</button>`).join('')}</div>${body}`;
  }
  buy(id) {
    const ch = this.ch;
    const cost = GEAR[id] ? GEAR[id].cost : abilityCost(ABILITIES[id]);
    if (ch.owned.includes(id)) return;
    if (ch.xp < cost) { this.toast('Not enough XP'); return sfx('error'); }
    ch.xp -= cost; ch.spent = (ch.spent || 0) + cost; ch.owned.push(id);
    if (!GEAR[id] && ch.favorites.length < 6) ch.favorites.push(id);
    sfx('buy'); this.toast(`${GEAR[id] ? 'Bought' : 'Learned'} ${GEAR[id] ? GEAR[id].name : ABILITIES[id].name}`);
    this.save(true); this.showMain('spend'); this.refocus(`[data-sub="${this.spendSub || 'stats'}"]`);
  }
  tabEdit() {
    const ch = this.ch, sub = this.editSub || 'abilities';
    const eye = RACES[ch.race].dojutsu;
    const subs = [['abilities', 'Abilities'], ['dojutsu', 'Sharingan / Byakugan'], ['gear', 'Weapons'], ['look', 'Name and body']];
    let body = '';
    if (sub === 'abilities') {
      const owned = ch.owned.filter(id => ABILITIES[id]);
      const groups = {};
      for (const id of owned) (groups[ABILITIES[id].type] ||= []).push(id);
      body = `<p class="note">★ Favorites appear first in the fight wheel and on ◀ ▶. ${ch.favorites.length} favorites.</p>` + (Object.keys(groups).length ? Object.entries(groups).map(([t, ids]) => `<h3>${TYPE_NAMES[t]}</h3><div class="cards">${ids.map(id => { const a = ABILITIES[id], f = ch.favorites.includes(id); return `<button class="btn card ab ${f ? 'sel' : ''}" data-fav="${id}"><b>${f ? '★' : '☆'} ${esc(a.name)}</b><small>G${a.group} · ${a.chakra} chakra · ${a.desc}${a.drawback ? ' · ⚠ ' + a.drawback : ''}</small></button>`; }).join('')}</div>`).join('') : '<p>No abilities yet. Buy some in Spend XP.</p>');
    } else if (sub === 'dojutsu') {
      const trees = eye ? [eye] : [];
      const hasImplant = ch.owned.includes('cyb_sharingan') || ch.owned.includes('cyb_byakugan');
      body = trees.map(e => {
        const lvl = ch.dojutsu[e] || 0;
        return `<h3>${e === 'sharingan' ? 'Sharingan' : 'Byakugan'} · level ${lvl}</h3><div class="tree">${DOJUTSU_TREE[e].map(t => {
          const done = t.lvl <= lvl, next = t.lvl === lvl + 1;
          return `<button class="btn card ${done ? 'sel' : ''}" ${next ? `data-eye="${e}"` : 'disabled'}><b>${done ? '✓ ' : ''}${t.name}</b><small>${t.desc}</small><span class="pay">${done ? 'Unlocked' : t.cost + ' XP'}</span></button>`;
        }).join('')}</div>`;
      }).join('') || `<p>Your clan (${RACES[ch.race].name}) has no dojutsu tree. Only Uchiha get the Sharingan tree and only Hyuga get the Byakugan tree.</p><p class="note">${hasImplant ? 'You have an implanted eye from the Cyborg shop.' : 'You can still use an engineered eye: buy a Sharingan Optic or Byakugan Lens implant in Spend XP → Cyborg.'}</p>`;
    } else if (sub === 'gear') {
      body = `<p class="note">Punch uses your weapon's combo; Kick always kicks. Every punch, kick or swing costs ${MELEE_CHAKRA} chakra (less with Sage Mode, Tailed Beast Mode, Sharingan, Byakugan and a high Max Chakra stat). Swap cycles your weapons in fights.</p><div class="cards">${Object.entries(WEAPONS).map(([k, w]) => { const own = k === 'fist' || ch.owned.includes(k);
        return `<button class="btn card ${ch.weapon === k ? 'sel' : ''}" ${own ? `data-weapon="${k}"` : 'disabled'}><b>${w.name}</b><small>${esc(w.desc)}${k !== 'fist' ? ` · damage ×${w.dmg} · speed ×${w.speed}` : ''}${own ? '' : ` · buy in Spend XP → Gear (${GEAR[k].cost} XP)`}</small></button>`; }).join('')}</div>`;
    } else {
      body = `<label class="field">Name <input type="text" id="nm2" maxlength="18" value="${esc(ch.name)}"></label><button class="btn sm" id="rename">Rename</button>
        <h3>Look</h3>${this.lookCards(ch)}
        <h3>Body type</h3><div class="cards three">${Object.entries(BODIES).map(([k, b]) => `<button class="btn card ${ch.body === k ? 'sel' : ''}" data-body="${k}"><b>${b.name}</b><small>${b.desc}</small></button>`).join('')}</div>`;
    }
    return `<div class="subtabs">${subs.map(([k, n]) => `<button class="btn sm ${k === sub ? 'on' : ''}" data-esub="${k}">${n}</button>`).join('')}</div>${body}`;
  }
  upgradeEye(e) {
    const ch = this.ch, lvl = ch.dojutsu[e] || 0, t = DOJUTSU_TREE[e][lvl];
    if (!t) return;
    if (ch.xp < t.cost) { this.toast('Not enough XP'); return sfx('error'); }
    ch.xp -= t.cost; ch.spent = (ch.spent || 0) + t.cost; ch.dojutsu[e] = t.lvl;
    const before = ch.owned.length; unlockEye(ch);
    sfx('buy'); this.toast(`${t.name} unlocked` + (ch.owned.length > before ? ' · new jutsu learned' : ''));
    this.save(true); this.showMain('edit');
  }
  tabHotel() {
    return `<div class="hotel"><div class="room"><div class="win"></div><div class="bed"></div><div class="tv"><span>GAMES</span></div><div class="lamp"></div></div>
      <div class="col"><h3>Your hotel room</h3>
        <button class="btn primary" data-mini="pacman">Pac-Man</button>
        <button class="btn" data-mini="asteroids">Asteroids</button>
        <button class="btn" data-mini="snake">Snake</button>
        <button class="btn" data-mini="blackjack">Blackjack</button>
        <button class="btn" id="exitHotel">Exit hotel</button></div></div>`;
  }
  playMini(name) {
    const m = $('#mini'); m.style.display = 'flex'; this.ui.style.display = 'none';
    openMinigame(name, $('#miniC'), () => { m.style.display = 'none'; this.showMain('hotel'); this.refocus(`[data-mini="${name}"]`); });
    this.showTouch(true, true);
    $('#miniExit').onclick = () => { setTouch('back', true); setTimeout(() => setTouch('back', false), 80); };
  }
  tabSaves() {
    const s = this.saves(); const n = Object.keys(s.chars).length;
    return `<div class="col narrow"><p>${n} saved character${n === 1 ? '' : 's'} on this device. Fights autosave.</p>
      <button class="btn primary" id="saveNow">Save game</button>
      <button class="btn" id="loadOther">Load a character</button>
      <button class="btn" id="toStart">Back to start (create a new character)</button></div>`;
  }

  // ===== FIGHT =====
  startFight() {
    const ch = this.ch; if (!ch.nextFight) return;
    this.save(true);
    this.ui.style.display = 'none'; this.ui.innerHTML = '';
    if (this.menuFighter) { this.menuFighter.dispose(); this.menuFighter = null; }
    inp.wantPointerLock = true;
    this.fight = new Fight(this, ch, ch.nextFight);
  }
  endFight(won, xp) {
    const ch = this.ch, nf = ch.nextFight;
    this.fight.dispose(); this.fight = null;
    inp.wantPointerLock = false; releasePointer();
    ch.xp += xp; if (won) ch.wins++; else ch.losses++;
    ch.offers = null; ch.nextFight = null;
    this.save(true);
    this.setMenuFighter(ch);
    this.showMain('fight');
    this.openOverlay('ov1', `<h2 class="${won ? 'w' : 'l'}">${won ? 'Victory!' : 'Defeated'}</h2><p>${won ? 'You beat' : 'You lost to'} <b>${esc(nf.ch.name)}</b>.</p><p class="big">+${xp} XP</p><p>Wallet: ${ch.xp} XP · New opponents are ready.</p><button class="btn primary" data-close>Continue</button>`);
  }

  // ===== SETTINGS / HELP =====
  openSettings(onClose) {
    const s = this.settings;
    const sl = (k, n) => `<label class="sl"><span>${n}</span><input type="range" min="0" max="100" step="5" value="${Math.round(vol[k] * 100)}" data-vol="${k}"><em>${Math.round(vol[k] * 100)}</em></label>`;
    const o = this.openOverlay('ov2', `<h2>Audio and settings</h2>
      <p class="note">Spotify can keep playing in the background; these sliders only change game sounds.</p>
      ${sl('master', 'Master')}${sl('sfx', 'Fight effects')}${sl('ui', 'Menus')}${sl('ambient', 'Arena wind')}
      <h3>Graphics</h3>
      <div class="rowb">${['auto', 'low', 'med', 'high'].map(q => `<button class="btn sm ${s.quality === q ? 'on' : ''}" data-q="${q}">${{ auto: 'Auto (holds 60 fps)', low: 'Low (fastest)', med: 'Medium', high: 'High' }[q]}</button>`).join('')}</div>
      <div class="rowb"><button class="btn sm" id="mdlB">Fighter models: ${s.model === 'simple' ? 'Simple shapes (fastest)' : 'Character models'}</button><button class="btn sm ${s.mocap !== false ? 'on' : ''}" id="mocB">Mixamo run/walk: ${s.mocap !== false ? 'On' : 'Off'}</button></div>
      <div class="rowb"><button class="btn sm ${s.lights !== false ? 'on' : ''}" id="ltB">Dynamic spell lights: ${s.lights !== false ? 'On' : 'Off'}</button><button class="btn sm" id="ptB">Particles: ${s.particles === 'low' ? 'Low' : 'High'}</button></div>
      <div class="rowb"><button class="btn sm ${s.shadows ? 'on' : ''}" id="shB">Shadows: ${s.shadows ? 'On' : 'Off'}</button><button class="btn sm ${s.fps ? 'on' : ''}" id="fpsB">FPS counter: ${s.fps ? 'On' : 'Off'}</button><button class="btn sm" id="touchB">Touch buttons: ${s.touch}</button><button class="btn sm" id="fsB">Fullscreen</button></div>
      <h3>Target lock</h3>
      <div class="rowb"><button class="btn sm" id="lmB">Lock button: ${s.lockMode === 'hold' ? 'Hold to lock' : 'Press to toggle'}</button><button class="btn sm ${s.lockStart ? 'on' : ''}" id="lsB">Lock on at fight start: ${s.lockStart ? 'On' : 'Off'}</button></div>
      <label class="sl"><span>Camera speed</span><input type="range" min="0.4" max="2" step="0.1" value="${s.lookSens}" id="sens"><em>${s.lookSens}</em></label>
      <button class="btn primary" data-close>Done</button>`, onClose);
    o.querySelectorAll('[data-vol]').forEach(r => r.oninput = () => { vol[r.dataset.vol] = r.value / 100; r.nextElementSibling.textContent = r.value; applyVolumes(); s.vol = { ...vol }; store.set(SET_KEY, s); sfx('blip'); });
    const sens = o.querySelector('#sens'); sens.oninput = () => { s.lookSens = +sens.value; sens.nextElementSibling.textContent = s.lookSens; store.set(SET_KEY, s); };
    const re = (sel) => { store.set(SET_KEY, s); this.applyQuality(); this.closeOverlayQuiet('ov2'); this.openSettings(onClose); const e = $('#ov2 ' + sel); e && e.focus(); };
    o.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { s.quality = b.dataset.q; re(`[data-q="${s.quality}"]`); });
    o.querySelector('#shB').onclick = () => { s.shadows = !s.shadows; re('#shB'); };
    o.querySelector('#mdlB').onclick = () => { s.model = s.model === 'simple' ? 'manny' : 'simple'; setUseManny(s.model !== 'simple'); if (this.ch && !this.fight) { this.setMenuFighter(this.ch); if (this.tab === 'fight' && this.ui.querySelector('.npc')) this.showMain('fight'); } re('#mdlB'); };
    o.querySelector('#mocB').onclick = () => { s.mocap = s.mocap === false; setUseMocap(s.mocap); if (this.ch && !this.fight) this.setMenuFighter(this.ch); re('#mocB'); };
    o.querySelector('#ltB').onclick = () => { s.lights = s.lights === false; for (const l of this.magic.lights) l.visible = s.lights; this.scene.traverse(x => { if (x.material) x.material.needsUpdate = true; }); re('#ltB'); };
    o.querySelector('#ptB').onclick = () => { s.particles = s.particles === 'low' ? 'high' : 'low'; this.magic.setQuality(s.particles === 'low' ? 0.5 : 1); re('#ptB'); };
    o.querySelector('#lmB').onclick = () => { s.lockMode = s.lockMode === 'hold' ? 'toggle' : 'hold'; if (this.fight) this.fight.lockMode = s.lockMode; re('#lmB'); };
    o.querySelector('#lsB').onclick = () => { s.lockStart = !s.lockStart; re('#lsB'); };
    o.querySelector('#fpsB').onclick = () => { s.fps = !s.fps; $('#fps').style.display = s.fps ? 'block' : 'none'; re('#fpsB'); };
    o.querySelector('#touchB').onclick = () => { s.touch = { auto: 'on', on: 'off', off: 'auto' }[s.touch]; re('#touchB'); };
    o.querySelector('#fsB').onclick = () => { const d = document.documentElement; try { (document.fullscreenElement ? document.exitFullscreen() : d.requestFullscreen({ navigationUI: 'hide' })).catch(() => this.toast('Fullscreen not allowed here')); } catch (e) { this.toast('Fullscreen not allowed here'); } };
  }
  closeOverlayQuiet(id) { const o = $('#' + id); o.classList.remove('open'); }
  openHelp(onClose, focusSel) {
    const chip = (t, pad) => `<span class="chip ${pad ? 'pad' : ''}">${esc(t)}</span>`;
    const rows = FIGHT_ACTIONS.map(a => `<div class="crow"><div class="cinfo"><b>${a.name}</b><small>${a.info}</small></div>
      ${chip(bindLabel(a.id, 'pad'), 1)}${chip(bindLabel(a.id, 'key'))}<button class="btn sm" data-remap="${a.id}">Remap</button></div>`).join('');
    const fixed = [
      ['Move', 'Left stick', 'W A S D', 'Run around the arena. While locked on you strafe around the enemy.'],
      ['Camera', 'Right stick', 'Mouse or arrow keys', 'Look around. Click the arena once to capture the mouse.'],
      ['Mouse buttons', '', 'L / R / Mid click', 'Left click punches, right click kicks, middle click toggles lock-on (always on, in addition to your keys).'],
      ['Menus', 'D-pad, A, B', 'Arrows, Enter', 'Move, select, go back, switch tabs. These stay fixed so you can never lock yourself out.'],
      ['Touch', '', '', 'Left side: drag for the joystick. Right side: drag to look. Buttons on the right for every action. Shown when no controller is connected (change in Settings).'],
    ].map(([n, p, k, i]) => `<div class="crow fixed"><div class="cinfo"><b>${n}</b><small>${i}</small></div>${p ? chip(p, 1) : '<span></span>'}${k ? chip(k) : '<span></span>'}<span class="fx">Fixed</span></div>`).join('');
    const o = this.openOverlay('ov2', `<h2>Controls</h2>
      <p class="note">Choose Remap, then press the key or controller button you want for that action. If another action already uses it, the two swap. Changes save automatically.</p>
      <div class="chead"><span>Action</span><span>Controller</span><span>Keyboard</span><span></span></div>
      <div class="cmap">${rows}${fixed}</div>
      <div class="capmsg" id="capMsg" hidden><p>Press a key or controller button for <b id="capName"></b></p><small>Waits 8 seconds, then cancels.</small><button class="btn sm" id="capCancel">Cancel</button></div>
      <div class="rowb"><button class="btn" id="resetB">Reset to defaults</button><button class="btn primary" data-close>Done</button></div>`, onClose);
    const reopen = (sel) => { this.closeOverlayQuiet('ov2'); this.openHelp(onClose, sel); };
    o.querySelectorAll('[data-remap]').forEach(b => b.onclick = () => {
      const id = b.dataset.remap, a = FIGHT_ACTIONS.find(x => x.id === id);
      $('#capName').textContent = a.name; $('#capMsg').hidden = false;
      startCapture(res => {
        $('#capMsg').hidden = true;
        if (!res) { this.toast('Remap cancelled'); return b.focus(); }
        assignBinding(id, res.dev, res.code);
        this.settings.bindings = getBindings(); store.set(SET_KEY, this.settings);
        sfx('buy'); this.toast(`${a.name}: ${res.dev === 'pad' ? padName(res.code) : keyName(res.code)}`);
        reopen(`[data-remap="${id}"]`);
      });
    });
    o.querySelector('#capCancel').onclick = () => { cancelCapture(); $('#capMsg').hidden = true; };
    o.querySelector('#resetB').onclick = () => { setBindings(defaultBindings()); this.settings.bindings = getBindings(); store.set(SET_KEY, this.settings); this.toast('Controls reset'); reopen('#resetB'); };
    if (focusSel) { const e = o.querySelector(focusSel); if (e) { e.focus(); e.scrollIntoView({ block: 'nearest' }); } }
  }
  lookCards(ch) {
    const keys = Object.keys(SKIN_DEFS).filter(k => skinReady(k));
    if (!keys.length) return '<p class="note">Character models are off or still loading.</p>';
    return `<div class="cards looks">${keys.map(k => { const s = SKIN_DEFS[k], c = { ...ch, skin: k, id: 'look-' + k + ch.gender + ch.race, weapon: 'fist' };
      return `<button class="btn card npc ${ch.skin === k ? 'sel' : ''}" data-skin="${k}"><img class="pt" src="${this.portrait(c)}" alt=""><span class="info"><b>${s.name}</b><small>${s.desc}</small></span></button>`; }).join('')}</div>`;
  }
  // ===== fighter portraits for the fight cards =====
  portrait(ch) {
    this._pc ||= new Map();
    const key = [ch.id, ch.gender, ch.race, ch.body, ch.weapon, ch.skin, this.settings.model].join('|');
    if (this._pc.has(key)) return this._pc.get(key);
    const W = 180, H = 240;
    if (!this.pt) {
      const scene = new THREE.Scene(); scene.environment = this.scene.environment;
      scene.add(new THREE.HemisphereLight(0xb8c4e0, 0x3a2a1a, 1.0));
      const key1 = new THREE.DirectionalLight(0xfff1dc, 2.4); key1.position.set(1.5, 3, 4); scene.add(key1);
      const rim = new THREE.DirectionalLight(0xff7a1a, 2.2); rim.position.set(-3, 2.5, -3); scene.add(rim);
      const cam = new THREE.PerspectiveCamera(26, W / H, 0.1, 50); cam.position.set(0, 1.08, 4.5); cam.lookAt(0, 0.96, 0);
      const rt = new THREE.WebGLRenderTarget(W, H); rt.texture.colorSpace = THREE.SRGBColorSpace;
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      this.pt = { scene, cam, rt, cv, buf: new Uint8Array(W * H * 4) };
    }
    const P = this.pt;
    const f = new Fighter(P.scene, ch, false); f.blob.visible = false; f.yaw = 0.5;
    for (let i = 0; i < 6; i++) f.update(0.05, { x: 0, z: 0 }, null);
    const r = this.renderer, prev = r.getRenderTarget();
    r.setRenderTarget(P.rt); r.setClearColor(0x000000, 0); r.clear(); r.render(P.scene, P.cam);
    r.readRenderTargetPixels(P.rt, 0, 0, W, H, P.buf);
    r.setRenderTarget(prev); r.setClearColor(0x000000, 1);
    const g = P.cv.getContext('2d'), img = g.createImageData(W, H), row = W * 4;
    for (let y = 0; y < H; y++) img.data.set(P.buf.subarray((H - 1 - y) * row, (H - y) * row), y * row);
    g.putImageData(img, 0, 0);
    const url = P.cv.toDataURL('image/png');
    f.dispose(); this._pc.set(key, url);
    if (this._pc.size > 30) this._pc.delete(this._pc.keys().next().value);
    return url;
  }
  // ===== touch controls =====
  setupTouch() {
    const t = $('#touch');
    const isTouch = matchMedia('(pointer: coarse)').matches;
    this.isTouch = isTouch;
    const btns = [['punch', 'Punch'], ['kick', 'Kick'], ['block', 'Block'], ['roll', 'Roll'], ['jump', 'Jump'], ['dash', 'Dash'], ['castR', 'R Jutsu'], ['castL', 'L Jutsu'], ['wheel', 'Wheel'], ['swap', 'Swap'], ['lock', 'Lock'], ['tool', 'Kunai'], ['toolNext', 'Tool▸']];
    t.innerHTML = `<div id="stickZone"><div id="stickBase"><div id="stickKnob"></div></div></div><div id="lookZone"></div><div id="tbtns">${btns.map(([a, n]) => `<button class="tbtn t_${a}" data-a="${a}">${n}</button>`).join('')}</div>`;
    t.querySelectorAll('.tbtn').forEach(b => {
      const a = b.dataset.a;
      b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); setTouch(a, true); b.classList.add('on'); initAudio(); });
      const up = e => { setTouch(a, false); b.classList.remove('on'); };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    });
    const zone = $('#stickZone'), base = $('#stickBase'), knob = $('#stickKnob');
    let sid = null, sx = 0, sy = 0;
    zone.addEventListener('pointerdown', e => { sid = e.pointerId; zone.setPointerCapture(sid); sx = e.clientX; sy = e.clientY; base.style.left = sx + 'px'; base.style.top = sy + 'px'; base.classList.add('on'); initAudio(); });
    zone.addEventListener('pointermove', e => { if (e.pointerId !== sid) return; let dx = e.clientX - sx, dy = e.clientY - sy; const l = Math.hypot(dx, dy), m = 55; if (l > m) { dx *= m / l; dy *= m / l; } knob.style.transform = `translate(${dx}px,${dy}px)`; touchAxes.lx = dx / m; touchAxes.ly = dy / m; });
    const end = e => { if (e.pointerId !== sid) return; sid = null; touchAxes.lx = 0; touchAxes.ly = 0; knob.style.transform = ''; base.classList.remove('on'); };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
    const look = $('#lookZone'); let lid = null, lx = 0, ly = 0;
    look.addEventListener('pointerdown', e => { lid = e.pointerId; look.setPointerCapture(lid); lx = e.clientX; ly = e.clientY; });
    look.addEventListener('pointermove', e => { if (e.pointerId !== lid) return; touchAxes.mx += (e.clientX - lx) * 0.9; touchAxes.my += (e.clientY - ly) * 0.6; lx = e.clientX; ly = e.clientY; });
    look.addEventListener('pointerup', () => lid = null);
  }
  showTouch(on, mini) {
    const s = this.settings.touch;
    const show = on && (s === 'on' || (s === 'auto' && this.isTouch && !inp.padConnected));
    const t = $('#touch'); t.style.display = show ? 'block' : 'none'; t.classList.toggle('mini', !!mini);
  }
  // ===== Android (Capacitor) =====
  setupAndroid() {
    const C = window.Capacitor;
    const App = C?.Plugins?.App;
    if (App && App.addListener) {
      // controller B / phone back = in-game back, never closes the app
      App.addListener('backButton', () => { setTouch('back', true); setTimeout(() => setTouch('back', false), 60); });
      App.addListener('pause', () => { suspendAudio(); if (this.fight && !this.fight.paused) this.fight.togglePause(); this.save(true); });
      App.addListener('resume', () => resumeAudio());
    }
  }
  async checkUpdate() {
    try {
      const r = await fetch(RELEASES_API, { cache: 'no-store' }); if (!r.ok) return;
      const j = await r.json(); const tag = String(j.tag_name || '').replace(/^v/, '');
      if (tag && cmpVer(tag, GAME_VERSION) > 0) { this.updateAvailable = tag; const d = $('#updDot'); if (d) d.className = 'dot'; this.toast(`Update ${tag} available`); }
    } catch (e) { /* offline or blocked: ignore */ }
  }
}
function cmpVer(a, b) { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; }
function treeCost(eye, lvl) { let c = 0; for (const t of DOJUTSU_TREE[eye]) if (t.lvl <= lvl && t.lvl > 1) c += t.cost; return c; } // level 1 is free with the clan
function eyeLabel(eye, lvl) { const t = DOJUTSU_TREE[eye].find(t => t.lvl === lvl); return t ? t.name + ' · ' + t.desc : 'Not awakened'; }
function unlockEye(ch) {
  const eye = RACES[ch.race].dojutsu; if (!eye) return;
  for (const [id, a] of Object.entries(ABILITIES)) if (a.eye === eye && (a.req || 1) <= (ch.dojutsu[eye] || 0) && !ch.owned.includes(id)) { ch.owned.push(id); if (ch.favorites && ch.favorites.length < 6 && !ch.favorites.includes(id)) ch.favorites.push(id); }
}
function abilCard(id, a, owned, cost, xp) {
  return `<button class="btn card ${owned ? 'sel' : ''}" ${owned ? 'disabled' : `data-buy="${id}"`}><b>${owned ? '✓ ' : ''}${esc(a.name)}</b><small>${a.type !== 'gear' ? `G${a.group} · ${a.chakra} chakra · ` : ''}${esc(a.desc)}${a.drawback ? ' · ⚠ ' + esc(a.drawback) : ''}</small><span class="pay ${!owned && xp < cost ? 'no' : ''}">${owned ? 'Owned' : cost + ' XP'}</span></button>`;
}

window.__game = new Game();
