// ===== Arena, fight logic, player controller, NPC AI, camera, HUD =====
import * as THREE from './three.module.min.js';
import { Fighter, HURT_MULT } from './fighter.js';
import { FXPool } from './fx.js';
import { ABILITIES, RACES, TOOLS, WEAPONS } from './data.js';
import { Summon, SUMMONS } from './summons.js';
import { inp, consumeMouse, navPressed, bindLabel, capturing } from './input.js';
import { sfx, startAmbient, stopAmbient } from './audio.js';

const V = () => new THREE.Vector3();
const tmpA = V(), tmpB = V(), tmpC = V();
const rnd = (a, b) => a + Math.random() * (b - a);
const roll10 = () => Math.floor(Math.random() * 11); // 0..10
const GROUP_DMG = { 1: 12, 2: 22, 3: 34 };
const RANGED_KINDS = new Set(['proj', 'sky', 'gaze', 'aoe']);
// element of an ability's effect -> particle palette
function elemOf(a) {
  if (!a) return 'chakra';
  const fx = a.fx;
  if (a.element === 'fire' || fx === 'fire' || fx === 'bigfire') return 'fire';
  if (fx === 'water' || fx === 'dragon') return 'water';
  if (fx === 'wind' || fx === 'rasenshuriken' || fx === 'dome') return 'wind';
  if (fx === 'chidori' || fx === 'bolt' || fx === 'cannon') return 'lightning';
  if (fx === 'gen' || fx === 'feathers') return 'gen';
  if (fx === 'blackfire') return 'dark';
  if (fx === 'spikes' || fx === 'wooddragon') return 'wood';
  if (fx === 'shuriken' || fx === 'kunai') return 'steel';
  if (fx === 'stomp') return 'ember';
  if (a.kind === 'summon') return 'chakra';
  return 'chakra';
}

// ---------- Arena (built once) ----------
function canvasTex(w, h, draw, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  t.anisotropy = 4; t.userData.canvas = c; return t;
}
// height canvas -> tangent-space normal map
function normalFromHeight(src, strength, rep) {
  const w = src.width, h = src.height, sd = src.getContext('2d').getImageData(0, 0, w, h).data;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), out = g.createImageData(w, h), o = out.data;
  const H = (x, y) => sd[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    o[i] = (-dx / l * 0.5 + 0.5) * 255; o[i + 1] = (dy / l * 0.5 + 0.5) * 255; o[i + 2] = (1 / l * 0.5 + 0.5) * 255; o[i + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (rep) t.repeat.set(rep[0], rep[1]); t.anisotropy = 4; return t;
}
const rand = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(12345);
export function buildArena(scene, R) {
  scene.background = new THREE.Color(0x000000);
  scene.fog = new THREE.Fog(0x000000, 55, 130);
  const ENV = 0.3; // how much the environment reflection lights the arena
  // ---- floor: big flagstone rings, worn sand in the middle, tiled stone detail ----
  const ground = canvasTex(1024, 1024, (g, w, h) => {
    const cx = w / 2, cy = h / 2;
    g.fillStyle = '#3e3328'; g.fillRect(0, 0, w, h);
    // flagstones: rings x segments
    const rings = [0.1, 0.18, 0.26, 0.34, 0.42, 0.5];
    for (let r = 1; r < rings.length; r++) {
      const r0 = rings[r - 1] * w, r1 = rings[r] * w, segs = 10 + r * 8;
      for (let s = 0; s < segs; s++) {
        const a0 = s / segs * Math.PI * 2 + r * 0.3, a1 = (s + 1) / segs * Math.PI * 2 + r * 0.3;
        const v = 92 + rand() * 46; g.fillStyle = `rgb(${v},${v * 0.84},${v * 0.64})`;
        g.beginPath(); g.arc(cx, cy, r1 - 2.5, a0 + 0.006, a1 - 0.006); g.arc(cx, cy, r0 + 2.5, a1 - 0.006, a0 + 0.006, true); g.closePath(); g.fill();
        const ed = g.createRadialGradient(cx, cy, r0, cx, cy, r1); ed.addColorStop(0, 'rgba(0,0,0,0.18)'); ed.addColorStop(0.15, 'rgba(0,0,0,0)'); ed.addColorStop(0.85, 'rgba(0,0,0,0)'); ed.addColorStop(1, 'rgba(0,0,0,0.22)'); g.fillStyle = ed; g.fill();
      }
    }
    g.fillStyle = '#8f7a5c'; g.beginPath(); g.arc(cx, cy, rings[0] * w - 2.5, 0, Math.PI * 2); g.fill();
    // dirt & wear
    for (let i = 0; i < 7000; i++) { g.fillStyle = `rgba(${40 + rand() * 60},${30 + rand() * 40},${20 + rand() * 30},${rand() * 0.18})`; const s = 2 + rand() * 9; g.fillRect(rand() * w, rand() * h, s, s); }
    const sand = g.createRadialGradient(cx, cy, 0, cx, cy, w * 0.2); sand.addColorStop(0, 'rgba(150,122,86,0.6)'); sand.addColorStop(1, 'rgba(150,122,86,0)');
    g.fillStyle = sand; g.fillRect(0, 0, w, h);
    // crest
    g.strokeStyle = 'rgba(130,25,20,0.55)'; g.lineWidth = 9;
    g.beginPath(); g.arc(cx, cy, w * 0.06, 0, Math.PI * 2); g.stroke();
    g.beginPath(); for (let a = 0; a < Math.PI * 5; a += 0.05) { const r = a * 7; g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } g.stroke();
    g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, w * 0.27, 0, Math.PI * 2); g.stroke();
  });
  const detail = document.createElement('canvas'); detail.width = detail.height = 256;
  { const g = detail.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) { const v = 90 + rand() * 80; g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.arc(rand() * 256, rand() * 256, 1 + rand() * 4, 0, 7); g.fill(); }
    g.strokeStyle = '#3a3a3a'; g.lineWidth = 2; for (let i = 0; i < 14; i++) { g.beginPath(); let x = rand() * 256, y = rand() * 256; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (rand() - 0.5) * 40; y += (rand() - 0.5) * 40; g.lineTo(x, y); } g.stroke(); } }
  const floorMat = new THREE.MeshStandardMaterial({ map: ground, normalMap: normalFromHeight(detail, 3, [22, 22]), normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.95, envMapIntensity: 0.15 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(R, 96), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  // ---- wall: big ashlar blocks with mortar and a stained base ----
  const WH = 26;
  const wallH = document.createElement('canvas'); wallH.width = 512; wallH.height = 256;
  const stone = canvasTex(512, 256, (g, w, h) => {
    const hg = wallH.getContext('2d'); hg.fillStyle = '#000'; hg.fillRect(0, 0, w, h);
    g.fillStyle = '#2e2a26'; g.fillRect(0, 0, w, h);
    const bh = 42;
    for (let y = 0; y < h; y += bh) { const off = (y / bh) % 2 ? 48 : 0; for (let x = -off; x < w; x += 96) {
      const v = 78 + rand() * 38; g.fillStyle = `rgb(${v},${v * 0.94},${v * 0.86})`; g.fillRect(x + 3, y + 3, 90, bh - 6);
      for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(0,0,0,${rand() * 0.12})`; g.fillRect(x + 3 + rand() * 86, y + 3 + rand() * (bh - 10), 3 + rand() * 6, 2 + rand() * 4); }
      const hgr = hg.createLinearGradient(0, y, 0, y + bh); hgr.addColorStop(0, '#9a9a9a'); hgr.addColorStop(0.5, '#ffffff'); hgr.addColorStop(1, '#8a8a8a');
      hg.fillStyle = hgr; hg.fillRect(x + 3, y + 3, 90, bh - 6);
    } }
  }, [28, 7]);
  const wallMat = new THREE.MeshStandardMaterial({ map: stone, normalMap: normalFromHeight(wallH, 4, [28, 7]), side: THREE.BackSide, roughness: 0.88, envMapIntensity: ENV });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(R, R, WH, 96, 1, true), wallMat);
  wall.position.y = WH / 2; wall.receiveShadow = true; scene.add(wall);
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x3d3833, roughness: 0.75, envMapIntensity: ENV });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.8, 8, 96), trimMat); rim.rotation.x = Math.PI / 2; rim.position.y = WH; scene.add(rim);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.05, R - 0.05, 1.2, 96, 1, true), new THREE.MeshStandardMaterial({ color: 0x24201c, side: THREE.BackSide, roughness: 0.9, envMapIntensity: ENV }));
  base.position.y = 0.6; scene.add(base);
  const midTrim = new THREE.Mesh(new THREE.TorusGeometry(R - 0.25, 0.3, 6, 96), trimMat); midTrim.rotation.x = Math.PI / 2; midTrim.position.y = 6; scene.add(midTrim);
  // battlements (instanced, one draw call)
  const merlons = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 1.8, 1.2), trimMat, 72);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2; q.setFromAxisAngle(up, -a); m4.compose(new THREE.Vector3(Math.cos(a) * (R + 0.2), WH + 1.2, Math.sin(a) * (R + 0.2)), q, new THREE.Vector3(1, 1, 1)); merlons.setMatrixAt(i, m4); }
  scene.add(merlons);
  // pillars with banners
  const pg = new THREE.BoxGeometry(2, WH + 3, 2), pm = new THREE.MeshStandardMaterial({ color: 0x48423c, roughness: 0.85, envMapIntensity: ENV });
  const bg = new THREE.PlaneGeometry(2.6, 9), bm = new THREE.MeshStandardMaterial({ color: 0x8b1a1a, side: THREE.DoubleSide, roughness: 0.9, envMapIntensity: ENV });
  const crest = canvasTex(128, 128, (g) => { g.strokeStyle = '#e8c070'; g.lineWidth = 7; g.beginPath(); for (let a = 0; a < Math.PI * 5; a += 0.08) { const r = a * 3.5; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } g.stroke(); });
  const cm = new THREE.MeshBasicMaterial({ map: crest, transparent: true, side: THREE.DoubleSide, fog: true });
  const pillars = new THREE.InstancedMesh(pg, pm, 12);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    q.setFromAxisAngle(up, -a); m4.compose(new THREE.Vector3(Math.cos(a) * (R + 0.6), (WH + 3) / 2, Math.sin(a) * (R + 0.6)), q, new THREE.Vector3(1, 1, 1)); pillars.setMatrixAt(i, m4);
    if (i % 2 === 0) {
      const b = new THREE.Mesh(bg, bm); b.position.set(Math.cos(a + 0.13) * (R - 0.15), WH - 6, Math.sin(a + 0.13) * (R - 0.15)); b.lookAt(0, WH - 6, 0); scene.add(b);
      const c = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.8), cm); c.position.copy(b.position).multiplyScalar(0.995); c.position.y = WH - 4.5; c.lookAt(0, c.position.y, 0); scene.add(c);
    }
  }
  scene.add(pillars);
  // torches: flame sprites + a fake warm glow painted on the wall (no extra lights, so no frame cost)
  const flameTex = canvasTex(64, 128, (g) => { const gr = g.createRadialGradient(32, 84, 2, 32, 70, 56); gr.addColorStop(0, 'rgba(255,250,210,1)'); gr.addColorStop(0.25, 'rgba(255,190,70,0.95)'); gr.addColorStop(0.6, 'rgba(255,90,20,0.5)'); gr.addColorStop(1, 'rgba(120,20,0,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(32, 72, 26, 56, 0, 0, Math.PI * 2); g.fill(); });
  const glowTex = canvasTex(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,150,60,0.55)'); gr.addColorStop(1, 'rgba(255,110,40,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
  const torches = [];
  const bracket = new THREE.MeshStandardMaterial({ color: 0x1c1a18, roughness: 0.6, metalness: 0.5 });
  for (let i = 0; i < 12; i++) {
    const a = (i + 0.5) / 12 * Math.PI * 2, x = Math.cos(a) * (R - 0.5), z = Math.sin(a) * (R - 0.5);
    const holder = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.08, 0.7, 6), bracket); holder.position.set(x, 4.6, z); scene.add(holder);
    const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    fl.position.set(x, 5.25, z); fl.scale.set(0.7, 1.4, 1); scene.add(fl);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    glow.position.set(Math.cos(a) * (R - 0.08), 5, Math.sin(a) * (R - 0.08)); glow.lookAt(0, 5, 0); scene.add(glow);
    torches.push({ fl, glow, ph: rand() * 10 });
  }
  // sun: lights the scene from a black sky
  const sunDir = new THREE.Vector3(-0.45, 0.62, -0.62).normalize();
  const sun = new THREE.DirectionalLight(0xfff1dc, 3.0);
  sun.position.copy(sunDir).multiplyScalar(60);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera; sc.left = sc.bottom = -10; sc.right = sc.top = 10; sc.near = 20; sc.far = 110;
  sun.shadow.bias = -0.0015; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  scene.add(new THREE.HemisphereLight(0x8a96b8, 0x4a3522, 0.8));
  const disc = new THREE.Mesh(new THREE.CircleGeometry(9, 32), new THREE.MeshBasicMaterial({ color: 0xfff6dd, fog: false }));
  disc.position.copy(sunDir).multiplyScalar(400); disc.lookAt(0, 0, 0); scene.add(disc);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(256, 256, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,240,200,0.9)'); gr.addColorStop(0.25, 'rgba(255,200,120,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); }), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  halo.position.copy(disc.position); halo.scale.set(110, 110, 1); scene.add(halo);
  // faint stars in the black sky
  const sp = new Float32Array(700 * 3);
  for (let i = 0; i < 700; i++) { const u = rand() * 0.9 + 0.08, a = rand() * Math.PI * 2, r = Math.sqrt(1 - u * u); sp[i * 3] = Math.cos(a) * r * 450; sp[i * 3 + 1] = u * 450; sp[i * 3 + 2] = Math.sin(a) * r * 450; }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xbfc8ff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.7 })));
  // flicker the torches
  const update = (t) => { for (const T of torches) { const f = 0.85 + Math.sin(t * 9 + T.ph) * 0.08 + Math.sin(t * 23 + T.ph * 2) * 0.05; T.fl.scale.set(0.7 * f, 1.4 * (0.9 + (f - 0.85)), 1); T.glow.material.opacity = 0.7 + (f - 0.85) * 2; } };
  return { sun, update };
}

// ---------- Fight ----------
export class Fight {
  constructor(game, playerCh, npcData) {
    this.game = game; this.scene = game.scene; this.fx = game.fx; this.arenaR = game.arenaR;
    this.player = new Fighter(this.scene, playerCh, true);
    this.npc = new Fighter(this.scene, npcData.ch, false);
    this.npcData = npcData;
    this.player.pos.set(0, 0, -8); this.player.yaw = 0;
    this.npc.pos.set(0, 0, 8); this.npc.yaw = Math.PI;
    this.fighters = [this.player, this.npc];
    this.applyShadowSetting();
    this.ai = new NpcAI(this, this.npc, this.player);
    this.projectiles = []; this.pending = []; this.cooldowns = new Map(); this.walls = []; this.domes = []; this.slowmo = 0;
    this.camYaw = 0; this.camPitch = 0.22; this.lockMode = game.settings.lockMode || 'toggle'; this.lock = game.settings.lockStart !== false; this.lockT = null; this.flickArmed = true; this.flickMouse = 0; this.lockFlash = 0; this.autoPitch = 0.22;
    this.paused = false; this.wheelOpen = false; this.over = false; this.endT = 0;
    this.rollHold = 0; this.startT = 1.6;
    this.initHands();
    this.magic = game.magic; this.magic.clear();
    // summons: build each fighter's owned animals once up front (hidden until summoned)
    this.summonPool = new Map();
    for (const f of this.fighters) {
      const list = [];
      for (const id of f.ch.owned) { const a = ABILITIES[id]; if (a && a.kind === 'summon') list.push(new Summon(this.scene, a.summon, f)); }
      this.summonPool.set(f, list);
    }
    // ninja tools: ammo for this fight
    for (const f of this.fighters) {
      const pouch = f.ch.owned.includes('pouch') ? 1.5 : 1;
      f.tools = {}; for (const [k, t] of Object.entries(TOOLS)) if (t.free || f.ch.owned.includes(k)) f.tools[k] = Math.round(t.ammo * pouch);
      f.toolSel = 'kunai';
    }
    this.buildHUD();
    this.banner('FIGHT!', 1.2);
    startAmbient();
  }
  applyShadowSetting() {
    const on = this.game.shadowsOn();
    for (const f of this.fighters) { f.blob.visible = !on; f.root.traverse(o => { if (o.isMesh) o.castShadow = on; }); }
  }
  opponentOf(f) { return f === this.player ? this.npc : this.player; }
  summonsOf(f) { return (this.summonPool.get(f) || []).filter(s => s.active); }
  abilityList() {
    const ch = this.player.ch;
    const owned = ch.owned.filter(id => ABILITIES[id]);
    const fav = (ch.favorites || []).filter(id => owned.includes(id));
    return fav.length ? fav : owned;
  }
  // ===== Skyrim-style hands: one jutsu per hand; a weapon takes the right hand =====
  initHands() {
    const ch = this.player.ch, ok = id => id && ABILITIES[id] && ch.owned.includes(id);
    ch.hands = ch.hands || {};
    const l = this.abilityList();
    if (!ok(ch.hands.L)) ch.hands.L = l[0] || null;
    if (!ok(ch.hands.R)) ch.hands.R = l.find(x => x !== ch.hands.L) || ch.hands.L || null;
  }
  get handsFree() { return this.player.weapon === 'fist'; }
  handJutsu(h) { return h === 'R' && !this.handsFree ? null : this.player.ch.hands[h]; }
  castHand(h) {
    const P = this.player;
    if (h === 'R' && !this.handsFree) { P.tryMelee('punch', this); return; } // weapon in the right hand: RT swings it
    const id = this.handJutsu(h);
    if (!id) { this.toast(`No jutsu in your ${h === 'L' ? 'left' : 'right'} hand: open the wheel (${bindLabel('wheel')})`); sfx('error'); return; }
    this.tryCast(P, id, h);
  }
  cycleHand(h) {
    if (h === 'R' && !this.handsFree) { this.toast('Your right hand holds a weapon'); sfx('error'); return; }
    const l = this.abilityList(); if (!l.length) return;
    const cur = this.player.ch.hands[h]; this.player.ch.hands[h] = l[(l.indexOf(cur) + 1) % l.length];
    sfx('blip'); this._abT = 0;
  }

  // ===== main update =====
  update(dt) {
    if (this.wheelOpen) { this.updateWheel(dt); return; }
    if (this.paused) {
      if (!this.game.overlayOpen() && !capturing() && inp.pressed.pause) { this.togglePause(); return; }
      this.updatePause(dt); return;
    }
    if (inp.pressed.pause && !this.over) { this.togglePause(); return; }
    if (inp.pressed.wheel && !this.over) { this.openWheel(); return; }
    dt = Math.min(dt, 1 / 20);
    if (this.slowmo > 0) { this.slowmo -= dt; dt *= 0.3; } // parry slow-motion
    if (this.startT > 0) this.startT -= dt;
    const P = this.player, N = this.npc;
    // --- player input ---
    let intent = { x: 0, z: 0 };
    const [mdx, mdy] = consumeMouse();
    this.updateLockInput(mdx);
    const LT = this.lockTarget();
    if (!this.over && this.startT <= 0) {
      const fx = Math.sin(this.camYaw), fz = Math.cos(this.camYaw);
      const mvx = fx * -inp.ly + -fz * inp.lx, mvz = fz * -inp.ly + fx * inp.lx;
      intent.x = mvx; intent.z = mvz;
      if (inp.down.roll) this.rollHold += dt;
      intent.sprint = this.rollHold > 0.28;
      if (inp.released.roll) {
        if (this.rollHold < 0.28) P.tryRoll(tmpA.set(mvx, 0, mvz));
        this.rollHold = 0;
      }
      if (this.lock && !intent.sprint) intent.face = Math.atan2(LT.pos.x - P.pos.x, LT.pos.z - P.pos.z);
      if (inp.pressed.punch) P.tryMelee('punch', this);
      if (inp.pressed.kick) P.tryMelee('kick', this);
      if (P.noChakra) { P.noChakra = false; this.toast(`Not enough chakra (attacks cost ${P.meleeCost()})`); sfx('error'); }
      P.setBlock(inp.down.block);
      if (inp.pressed.jump) this.doJump(P);
      if (inp.pressed.tool) this.throwTool(P);
      if (inp.pressed.toolNext) this.cycleTool(P);
      if (inp.pressed.dash) {
        const d = tmpA.set(mvx, 0, mvz); if (d.lengthSq() < 0.01) d.set(N.pos.x - P.pos.x, 0, N.pos.z - P.pos.z);
        P.tryDash(d);
      }
      if (inp.pressed.castL) this.castHand('L');
      if (inp.pressed.castR) this.castHand('R');
      if (inp.pressed.cycleL) this.cycleHand('L');
      if (inp.pressed.cycleR) this.cycleHand('R');
      if (inp.pressed.swap) {
        const list = ['fist', ...Object.keys(WEAPONS).filter(k => k !== 'fist' && P.ch.owned.includes(k))];
        if (list.length > 1) { const nw = list[(list.indexOf(P.weapon) + 1) % list.length]; P.setWeapon(nw); P.ch.weapon = nw; sfx(WEAPONS[nw].metal ? 'clang' : 'blip'); this.toast(WEAPONS[nw].name); }
        else this.toast('No weapons owned - buy them in Spend XP → Gear');
      }
    }
    // camera input
    const sens = this.game.settings.lookSens || 1;
    if (!this.lock) { this.camYaw -= (inp.mx * 2.6 * dt + mdx * 0.0035) * sens; this.camPitch += (inp.my * 1.6 * dt + mdy * 0.0025) * sens; }
    else {
      // locked: camera frames both fighters; pitch rises when close so the target stays in view
      const dd = Math.hypot(LT.pos.x - P.pos.x, LT.pos.z - P.pos.z);
      this.autoPitch = 0.14 + Math.max(0, 5 - dd) * 0.045 + Math.max(0, LT.pos.y - P.pos.y) * 0.08;
      this.camPitch += (this.autoPitch - this.camPitch) * Math.min(1, dt * 3) + (inp.my * 0.6 * dt + mdy * 0.001) * sens;
    }
    this.camPitch = Math.max(-0.15, Math.min(0.9, this.camPitch));

    // --- AI ---
    const npcIntent = this.over ? null : (this.startT > 0 ? { x: 0, z: 0, face: Math.atan2(P.pos.x - N.pos.x, P.pos.z - N.pos.z) } : this.ai.update(dt));
    // --- fighters ---
    P.update(dt, this.over ? null : intent, this);
    N.update(dt, npcIntent, this);
    // keep apart
    tmpA.subVectors(N.pos, P.pos); tmpA.y = 0; const d = tmpA.length();
    if (d < 0.75 && d > 0.0001) { tmpA.multiplyScalar((0.75 - d) / d * 0.5); N.pos.add(tmpA); P.pos.sub(tmpA); }
    for (const f of this.fighters) f.updateHitWorld();
    // --- summons ---
    for (const list of this.summonPool.values()) for (const s of list) {
      if (!s.active) continue;
      s.update(dt, this, this.game.camera);
      for (const f of this.fighters) { tmpA.subVectors(s.pos, f.pos); tmpA.y = 0; const dd = tmpA.length(), r = 0.45 + 0.4 * s.def.size; if (dd < r && dd > 0.001) s.pos.addScaledVector(tmpA, (r - dd) / dd); }
    }
    this.ambientFx(dt);
    this.updateDefense(dt);
    // --- melee hits ---
    this.checkMelee(P, N); this.checkMelee(N, P);
    this.updateLungeFx();
    // --- projectiles & pending sky strikes ---
    this.updateProjectiles(dt);
    this.updatePending(dt);
    this.fx.update(dt);
    this.magic.update(dt);
    for (const [k, v] of this.cooldowns) if (v > 0) this.cooldowns.set(k, v - dt);
    // --- camera ---
    this.updateCamera(dt);
    // --- end ---
    if (this.over) { this.endT += dt; if (this.endT > 3 && !this.endShown) this.showEnd(); }
    this.updateHUD(dt);
  }

  // ===== target lock (Elden Ring style: lock on, flick the right stick to switch targets) =====
  lockValid(e) { return !!e && (e === this.npc ? e.state !== 'ko' : e.active && e.hp > 0) && this.player.pos.distanceTo(e.pos) < LOCK_RANGE; }
  lockCandidates() { return [this.npc, ...this.summonsOf(this.npc)].filter(e => this.lockValid(e)); }
  lockTarget() { return this.lock && this.lockValid(this.lockT) ? this.lockT : this.npc; }
  aimY(e) { return e === this.npc || !e.def ? e.pos.y + 1.15 : e.pos.y + 0.45 * (e.def.size || 1); }
  // screen-space x of a target (-1 left .. 1 right) and whether it's in front of the camera
  screenX(e) { tmpA.set(e.pos.x, this.aimY(e), e.pos.z).project(this.game.camera); return tmpA.z < 1 ? tmpA.x : (tmpA.x < 0 ? -3 : 3); }
  canLock() { return this.lockCandidates().length > 0; }
  // lock onto whatever is nearest the middle of the screen (the enemy shinobi wins ties)
  pickLock() {
    let best = null, bs = 1e9;
    for (const e of this.lockCandidates()) { const sx = Math.abs(this.screenX(e)) + (e === this.npc ? -0.15 : 0); if (sx < bs) { bs = sx; best = e; } }
    return best;
  }
  setLock(on, quiet) {
    if (on && !this.canLock()) { if (!quiet) { this.toast('No target in range'); sfx('error'); } on = false; }
    if (on === this.lock) return;
    this.lock = on;
    if (on) { this.lockT = this.pickLock(); this.lockFlash = 1; if (!quiet) sfx('blip'); }
    else { this.lockT = null; if (!quiet) sfx('move'); }
  }
  // switch to the next target on the left (dir -1) or right (dir 1); dir 0 = cycle to the right and wrap
  switchLock(dir) {
    const list = this.lockCandidates(); if (list.length < 2) return false;
    const cur = this.lockTarget(), cx = this.screenX(cur);
    const others = list.filter(e => e !== cur).map(e => [e, this.screenX(e)]);
    let pick = null;
    if (dir) { let bd = 1e9; for (const [e, x] of others) { const d = (x - cx) * dir; if (d > 0.001 && d < bd) { bd = d; pick = e; } } }
    else { others.sort((a, b) => a[1] - b[1]); pick = (others.find(o => o[1] > cx) || others[0])[0]; }
    if (!pick) return false;
    this.lockT = pick; this.lockFlash = 1; sfx('blip');
    return true;
  }
  updateLockInput(mdx = 0) {
    if (this.over) { this.lock = false; this.lockT = null; return; }
    if (this.lockMode === 'hold') { if (inp.down.lock !== this.lock) this.setLock(inp.down.lock, !inp.pressed.lock && !inp.released.lock); }
    else if (inp.pressed.lock) this.setLock(!this.lock);
    if (this.lock) {
      // right-stick flick (arrow keys count too): switch once per flick, re-arm when the stick returns to center
      const mx = inp.mx;
      if (this.flickArmed && Math.abs(mx) > 0.65) { this.flickArmed = false; this.switchLock(Math.sign(mx)); }
      else if (Math.abs(mx) < 0.3) this.flickArmed = true;
      // mouse flick: a quick sideways swipe
      this.flickMouse = this.flickMouse * 0.8 + mdx;
      if (Math.abs(this.flickMouse) > 140) { this.switchLock(Math.sign(this.flickMouse)); this.flickMouse = 0; }
      if (inp.pressed.lockNext) this.switchLock(0);
      // target beaten or dispelled: jump to the next enemy
      if (!this.lockValid(this.lockT)) {
        const nx = this.pickLock();
        if (nx) { this.lockT = nx; this.lockFlash = 1; }
        else { this.lock = false; this.lockT = null; this.toast('Target lost'); sfx('move'); }
      }
    } else { this.flickArmed = true; this.flickMouse = 0; }
  }
  // what the player's jutsu and tools aim at: the locked target, or the enemy if it's within ~35° of where you face
  aimTarget(f) {
    if (f !== this.player) return this.player;
    if (this.lock) return this.lockTarget();
    const N = this.npc, dx = N.pos.x - f.pos.x, dz = N.pos.z - f.pos.z;
    if (Math.hypot(dx, dz) > LOCK_RANGE) return null;
    return Math.abs(angDiff(Math.atan2(dx, dz), f.yaw)) < 0.6 ? N : null;
  }
  // Sharingan parry helper: a ring closes on the enemy's strike; raise your guard when it turns green
  updateParryHelper() {
    const el = this.el.ph, P = this.player, N = this.npc;
    let show = false;
    if (P.hasBuff('sharingan') && !this.over && N.state === 'attack' && N.clip && N.clip.limbs && N.pos.distanceTo(P.pos) < 4) {
      const tti = N.clip.a[0] - N.ct; // seconds until the strike can land
      if (tti > -0.02 && tti < 0.7) {
        tmpA.set(N.pos.x, N.pos.y + 1.2, N.pos.z).project(this.game.camera);
        if (tmpA.z < 1) {
          show = true;
          const win = P.parryLen(), now = tti <= win;
          el.className = 'on' + (now ? ' now' : '') + (P.blocking && now ? ' hit' : '');
          el.style.transform = `translate(${(tmpA.x * 0.5 + 0.5) * innerWidth}px,${(-tmpA.y * 0.5 + 0.5) * innerHeight}px) translate(-50%,-50%)`;
          el.firstChild.style.transform = `scale(${1 + Math.max(0, tti) * 3.2})`;
        }
      }
    }
    if (!show && el.className) el.className = '';
  }
  updateReticle(dt) {
    const r = this.el.reticle, P = this.player, N = this.lock ? this.lockTarget() : this.npc;
    const soft = !this.lock && !this.over && this.aimTarget(P);
    if ((!this.lock && !soft) || N.state === 'ko') { r.className = ''; return; }
    tmpA.set(N.pos.x, this.aimY(N) + 0.05, N.pos.z).project(this.game.camera);
    if (tmpA.z > 1 || Math.abs(tmpA.x) > 1.1 || Math.abs(tmpA.y) > 1.1) { r.className = ''; return; }
    const d = P.pos.distanceTo(N.pos);
    if (this.lockFlash > 0) this.lockFlash = Math.max(0, this.lockFlash - dt * 4);
    r.className = 'on' + (this.lock ? ' locked' : ' soft') + (this.lock && d < 2.6 ? ' close' : '');
    r.style.transform = `translate(${(tmpA.x * 0.5 + 0.5) * innerWidth}px,${(-tmpA.y * 0.5 + 0.5) * innerHeight}px) translate(-50%,-50%) scale(${1 + this.lockFlash * 1.2})`;
  }

  // ===== camera =====
  updateCamera(dt) {
    const cam = this.game.camera, P = this.player, N = this.lockTarget();
    if (this.lock) {
      const want = Math.atan2(N.pos.x - P.pos.x, N.pos.z - P.pos.z);
      let dd = want - this.camYaw; while (dd > Math.PI) dd -= Math.PI * 2; while (dd < -Math.PI) dd += Math.PI * 2;
      this.camYaw += dd * Math.min(1, dt * 6);
    }
    const dist = 4.6, h = 1.55;
    const fx = Math.sin(this.camYaw), fz = Math.cos(this.camYaw);
    const cp = Math.cos(this.camPitch), sp = Math.sin(this.camPitch);
    const target = tmpB.set(P.pos.x, P.pos.y + h, P.pos.z);
    // shoulder offset to the right
    const rx = -fz * 0.55, rz = fx * 0.55;
    let cx = target.x - fx * dist * cp + rx, cy = target.y + sp * dist + 0.25, cz = target.z - fz * dist * cp + rz;
    const r = Math.hypot(cx, cz), R = this.arenaR - 1.2;
    if (r > R) { cx *= R / r; cz *= R / r; }
    cy = Math.max(0.4, cy);
    cam.position.lerp(tmpC.set(cx, cy, cz), Math.min(1, dt * 14));
    if (this.lock) { const mid = tmpA.set(P.pos.x + (N.pos.x - P.pos.x) * 0.35 + rx, P.pos.y + 1.25, P.pos.z + (N.pos.z - P.pos.z) * 0.35 + rz); cam.lookAt(mid); }
    else cam.lookAt(target.x + rx, target.y, target.z + rz);
    if (this.shake > 0) { this.shake -= dt; cam.position.x += (Math.random() - 0.5) * this.shake * 0.6; cam.position.y += (Math.random() - 0.5) * this.shake * 0.6; }
    const sun = this.game.arena.sun;
    sun.target.position.set(P.pos.x, 0, P.pos.z); sun.position.set(P.pos.x - 27, 37, P.pos.z - 37);
  }

  // ===== combat =====
  onAttackStart(attacker) {
    sfx(attacker.clip.snd || 'whoosh');
    if (attacker === this.player && !this.lock) {
      // soft lock: unlocked swings turn toward an enemy that's close and roughly in front
      const N = this.npc, P = this.player, dx = N.pos.x - P.pos.x, dz = N.pos.z - P.pos.z, d = Math.hypot(dx, dz);
      if (d < 4 && Math.abs(angDiff(Math.atan2(dx, dz), P.yaw)) < 1.2) P.yaw = Math.atan2(dx, dz);
    }
    if (attacker === this.player) this.ai.react('melee');
  }
  meleeDamage(f) {
    const c = f.clip;
    if (f.clipDmg) return f.clipDmg;
    return 6.5 * (c.dmg || 1) * (1 + f.rating('tai') * 0.08) * f.dmgMult() * (f.clipWeapon ? f.wdef.dmg : 1);
  }
  checkMelee(a, t) {
    const limbs = a.activeAttack(); if (!limbs || a.state === 'lunge') return;
    if (a.clip.multi) { a.multiTimer -= 1 / 60; if (a.multiTimer <= 0) { a.hitThisSwing.clear(); a.multiTimer = a.clip.multi; } }
    // enemy summons can be hit too (never your own)
    for (const s of this.summonsOf(t)) {
      if (a.hitThisSwing.has(s)) continue;
      for (const l of limbs) for (const sp of a.atk[l]) {
        sp.o.getWorldPosition(sp.w);
        if (sp.w.distanceTo(s.hurt[0].w) < sp.r + s.hurt[0].r + 0.15) { a.hitThisSwing.add(s); this.damageSummon(s, this.meleeDamage(a), a, sp.w.clone()); break; }
      }
    }
    if (a.hitThisSwing.has(t.id)) return;
    let best = null, bestD = 1e9, at = null;
    for (const l of limbs) for (const s of a.atk[l]) {
      s.o.getWorldPosition(s.w);
      for (const h of t.hurt) {
        const d = s.w.distanceTo(h.w) - (s.r + h.r);
        if (d < 0 && d < bestD) { bestD = d; best = h; at = s.w; }
      }
    }
    if (!best) return;
    a.hitThisSwing.add(t.id);
    const wall = this.wallBetween(a.pos, t.pos);
    if (wall) { this.hitWall(wall, this.meleeDamage(a), at.clone()); return; }
    const dmg = this.meleeDamage(a) * HURT_MULT[best.loc];
    const res = this.applyDamage(t, dmg, a, { loc: best.loc, melee: true, knock: (a.clip.knock || 1.5) * (a.clipWeapon ? a.wdef.knock : 1), at: at.clone(), launch: a.clip.launch });
    if (res === 'hit' && RACES[a.ch.race].buffs.gentle) {
      let drain = 4 * ((a.ch.dojutsu?.byakugan || 0) >= 4 || a.hasBuff('byakugan') ? 2 : 1);
      t.chakra = Math.max(0, t.chakra - drain);
    }
  }
  // returns 'dodge' | 'block' | 'hit'
  applyDamage(t, amt, a, o = {}) {
    if (t.state === 'ko' || this.over) return 'none';
    if (t.invuln > 0) { this.floatText(t, 'DODGE', '#9fe8ff'); return 'dodge'; }
    if (t.hasBuff('sub')) { this.substitute(t, a); return 'dodge'; }
    if (t.shieldHp > 0 && o.blockable !== false || t.shieldHp > 0 && o.melee) {
      t.shieldHp -= amt;
      const c = o.at || tmpC.copy(t.pos).setY(1.2);
      this.magic.burst(c, 'sand', 16, 5, 0.22, 0.5, 6); sfx('block'); this.floatText(t, 'SAND', '#e8c98a');
      if (o.melee && a.ch) { a.blockedCount = (a.blockedCount || 0) + 1; if (a.state === 'attack') a.hitstop = 0.08; }
      if (t.shieldHp <= 0) this.breakShield(t);
      return 'block';
    }
    if (t.hasBuff('susanoo')) amt *= 0.4;
    if (t.hasBuff('rotation')) { this.floatText(t, 'REPELLED', '#9ff0ff'); return 'dodge'; }
    const toA = tmpA.set(a.pos.x - t.pos.x, 0, a.pos.z - t.pos.z).normalize();
    const facing = t.fwd(tmpB).dot(toA) > 0.2;
    if (t.blocking && facing && o.blockable !== false) {
      // timed block = parry; every blocked melee swing counts toward the 3-strike stun
      if (o.melee && a.ch) {
        a.blockedCount = (a.blockedCount || 0) + 1;
        if (t.parryWindow) { this.parry(t, a, o.at); return 'parry'; }
        if (a.blockedCount >= 2) this.floatText(a, `BLOCKED ${Math.min(3, a.blockedCount)}/3`, '#ffd166');
      }
      amt *= o.melee ? 0.12 : 0.4;
      t.stamina -= ((o.melee ? 10 : 18) + amt * 2) * (o.melee && a.clipWeapon && a.wdef.guardBreak ? a.wdef.guardBreak : 1); t.staminaDelay = 0.8;
      const bp = o.at || tmpC.copy(t.pos).setY(1.25);
      this.magic.burst(bp, 'block', 14, 4, 0.16, 0.35, 6); this.magic.flash(bp, 'block', 0.5, 0.12);
      sfx((t.wdef && t.wdef.metal) || (a.wdef && a.clipWeapon && a.wdef.metal) ? 'clang' : 'block');
      if (t.blocking) t.blockImpact();
      t.hp -= amt; this.floatText(t, Math.ceil(amt), '#cccccc');
      if (t.stamina <= 0) { t.blocking = false; t.fx.stun = 0.9; this.floatText(t, 'GUARD BREAK', '#ffb347'); }
      if (o.melee && a.state === 'attack') { a.hitstop = 0.06; }
      if (t.hp <= 0) this.onKO(t);
      return 'block';
    }
    if (o.melee && a.ch) a.blockedCount = 0; // landing a melee hit resets your blocked counter
    t.hp -= amt;
    const big = amt > 18;
    this.floatText(t, Math.ceil(amt) + (o.loc === 'head' ? '!' : ''), o.loc === 'head' ? '#ff6b6b' : '#ffffff');
    const hp = o.at || tmpC.copy(t.pos).setY(1.2);
    this.magic.burst(hp, o.elem || 'spark', big ? 26 : 14, big ? 7 : 5, big ? 0.22 : 0.16, 0.4, 8);
    this.magic.flash(hp, o.elem || 'spark', big ? 1.1 : 0.6, 0.12);
    if (big) this.magic.light(hp, o.elem || 'spark', 6, 0.25);
    sfx(big ? 'hitHeavy' : 'hit');
    // interrupt whatever they were doing (first hit wins)
    if (t.state === 'lunge') this.endLunge(t);
    t.castInfo = null;
    if (!t.hasBuff('susanoo') && t.state !== 'ko') {
      t.takeHitAnim(o.loc);
      const k = o.knock || 1.5;
      t.knockV = toA.clone().multiplyScalar(-k * 2.2);
      if (o.launch) t.vel.y = o.launch;
    }
    if (o.melee) { a.hitstop = 0.05; t.hitstop = 0.05; }
    if (t === this.player) this.shake = Math.min(0.4, 0.1 + amt * 0.01);
    if (t.fx.sleep > 0) t.fx.sleep = 0;
    if (t.hp <= 0) this.onKO(t);
    return 'hit';
  }
  onKO(f) {
    if (this.over) return;
    f.hp = 0; this.over = true; f.play('ko', 'ko'); sfx('ko');
    const w = this.opponentOf(f); w.blocking = false;
    setTimeout(() => { if (w.state !== 'ko') w.play('win', 'win'); }, 900);
    this.won = f === this.npc;
    this.banner(this.won ? 'VICTORY' : 'DEFEATED', 2.5);
    this.fx.releaseAll(); this.projectiles.length = 0; this.pending.length = 0;
    for (const list of this.summonPool.values()) for (const s of list) if (s.active) this.dispelSummon(s);
    for (const w of this.walls) this.fx.release(w.it); this.walls.length = 0; this.domes.length = 0;
    sfx(this.won ? 'win' : 'lose');
  }

  // ===== abilities =====
  canCast(f, id) {
    const a = ABILITIES[id];
    if (!a) return 'Unknown';
    if ((this.cooldowns.get(f.id + id) || 0) > 0) return 'Cooling down';
    if (f.chakra < this.jutsuCost(f, a)) return 'Not enough chakra';
    if (f.fx.seal > 0) return 'Chakra sealed';
    if (f.busy || f.stunned()) return 'Busy';
    if (a.hpcost && f.hp <= a.hpcost) return 'Not enough health';
    return null;
  }
  jutsuCost(f, a) { return Math.max(1, Math.round(a.chakra * f.chakraMult())); }
  tryCast(f, id, hand) {
    const why = this.canCast(f, id);
    if (why) { if (f === this.player) { this.toast(why); sfx('error'); } return false; }
    const a = ABILITIES[id];
    f.chakra -= this.jutsuCost(f, a);
    if (a.hpcost) f.hp -= a.hpcost;
    f.blocking = false;
    f.castInfo = { id }; f.castHandSide = hand || 'R';
    const needsSigns = ['nin', 'gen', 'clan', 'summon'].includes(a.type) && a.kind !== 'buff' || (a.type === 'dojutsu' && a.kind !== 'buff');
    if (needsSigns && !(a.type === 'clan' && a.kind === 'lunge' && a.clan === 'hyuga')) {
      f.play('signs', 'signs'); sfx('sign');
      { const am = this.aimTarget(f); if (am) f.yaw = Math.atan2(am.pos.x - f.pos.x, am.pos.z - f.pos.z); }
      f.castElem = elemOf(a);
      const handP = V(); f.root.updateMatrixWorld(true); f.handR.getWorldPosition(handP);
      this.magic.light(handP, f.castElem, 3.5, 1.0, () => f.state === 'signs' ? f.handR.getWorldPosition(V()) : null);
    } else this.execute(f, id);
    if (f === this.player && a.kind !== 'buff') this.ai.react('jutsu', a);
    return true;
  }
  finishSigns(f) { const c = f.castInfo; f.endAction(); if (c) this.execute(f, c.id); }
  abilityDamage(f, a, stat) {
    const s = stat || ({ nin: 'nin', gen: 'gen', tai: 'tai', cyborg: 'nin' }[a.type] || (a.kind === 'lunge' ? 'tai' : a.kind === 'gaze' ? 'gen' : 'nin'));
    let d = GROUP_DMG[a.group] * (1 + f.rating(s) * 0.07) * f.dmgMult();
    if (a.element === 'fire' && RACES[f.ch.race].buffs.fire) d *= RACES[f.ch.race].buffs.fire;
    return d;
  }
  execute(f, id) {
    const a = ABILITIES[id], t = this.opponentOf(f);
    if (f.state === 'ko' || this.over) return;
    f.castInfo = null;
    const aimed = this.aimTarget(f); // null = player unlocked and not facing the enemy: fire straight ahead
    if (aimed) { const toT = tmpA.set(aimed.pos.x - f.pos.x, 0, aimed.pos.z - f.pos.z); f.yaw = Math.atan2(toT.x, toT.z); }
    const atSummon = aimed && aimed !== t; // locked onto an enemy summon: aim straight at it, no homing on the shinobi
    switch (a.kind) {
      case 'proj': {
        f.play('cast', 'cast');
        f.root.updateMatrixWorld(true);
        const from = V(); (f.castHandSide === 'L' ? f.handL : f.handR).getWorldPosition(from); from.y = Math.max(from.y, 1.1);
        const n = a.count || 1;
        for (let i = 0; i < n; i++) {
          const ang = f.yaw + (n > 1 ? (i - (n - 1) / 2) * (a.spread || 0.15) : 0);
          const aim = aimed ? V().set(aimed.pos.x, this.aimY(aimed), aimed.pos.z).sub(from).normalize() : V(0, -0.02, 0);
          const dir = V().set(Math.sin(ang), aim.y, Math.cos(ang)).normalize();
          this.spawnProjectile(f, t, aimed && !atSummon ? a : { ...a, homing: 0 }, from, dir, this.abilityDamage(f, a) / Math.sqrt(n), i * 0.06);
        }
        sfx({ fire: 'fire', bigfire: 'fire', wind: 'wind', water: 'water', dragon: 'water', rasenshuriken: 'spiral', cannon: 'electric', wooddragon: 'boom', kunai: 'whoosh', shuriken: 'whoosh' }[a.fx] || 'whoosh');
        break;
      }
      case 'gaze': {
        f.play('cast', 'cast');
        const from = V().set(f.pos.x, f.pos.y + 1.6, f.pos.z);
        const dir = aimed ? V().set(aimed.pos.x, this.aimY(aimed), aimed.pos.z).sub(from).normalize() : f.fwd(V()).clone();
        this.spawnProjectile(f, t, { ...a, speed: 30, radius: 0.5, homing: aimed && !atSummon ? 6 : 0 }, from, dir, a.effect === 'bind' || a.effect === 'burn' ? this.abilityDamage(f, a) * 0.6 : 0, 0);
        sfx(a.fx === 'blackfire' ? 'fire' : 'gen');
        break;
      }
      case 'sky': {
        f.play('cast', 'cast');
        const p = aimed ? V().set(t.pos.x + t.vel.x * 0.2, 0.05, t.pos.z + t.vel.z * 0.2) : V().copy(f.pos).addScaledVector(f.fwd(V()), 9).setY(0.05);
        const mk = this.fx.spawn('marker', p, 0.8); mk.obj.scale.setScalar(a.aoe);
        mk.onUpdate = (it) => { it.obj.material.opacity = 0.4 + Math.sin(it.t * 30) * 0.3; };
        this.pending.push({ t: 0.75, f, a, pos: p, dmg: this.abilityDamage(f, a) });
        if (t === this.npc) this.ai.react('sky', a, p);
        sfx('gen');
        break;
      }
      case 'aoe': {
        f.play('powerup', 'powerup');
        const it = this.fx.spawn(a.fx, V().copy(f.pos), 1.2);
        it.onUpdate = (it) => { const k = Math.min(1, it.t * 3); it.obj.scale.setScalar(a.aoe * k); it.obj.rotation.y += 0.25; it.obj.position.copy(f.pos); if (it.t > 0.8) setOp(it.obj, (1.2 - it.t) / 0.4); };
        if (a.fx === 'dome') { f.buffs.rotation = 1.0; f.invuln = 1.0; sfx('wind'); } else sfx('gen');
        const d = t.pos.distanceTo(f.pos);
        if (d < a.aoe + 0.5) setTimeout(() => {
          if (this.over) return;
          if (a.effect) this.applyEffect(t, f, a);
          if (a.knock || a.fx === 'dome') this.applyDamage(t, this.abilityDamage(f, a, 'tai'), f, { knock: 6, blockable: false });
        }, 300);
        for (const s of this.summonsOf(t)) if (s.pos.distanceTo(f.pos) < a.aoe + 0.5) this.damageSummon(s, this.abilityDamage(f, a, 'tai'), f);
        this.magic.burst(V().copy(f.pos).setY(1), elemOf(a), 60, 8, 0.3, 0.8, 0); this.magic.light(V().copy(f.pos).setY(1.2), elemOf(a), 7, 0.9);
        break;
      }
      case 'buff': {
        f.play('powerup', 'powerup'); sfx('powerup');
        let dur = a.dur;
        if (a.buff === 'sharingan' || a.buff === 'byakugan') dur *= 1 + (f.rating('gen') + (f.ch.dojutsu?.[a.buff] || 0)) * 0.05;
        f.buffs[a.buff] = dur;
        if (a.buff === 'sage') this.chakraBoost(f, 'sage', 0.5);
        if (a.buff === 'cloak') this.chakraBoost(f, 'cloak', 0.8);
        if (a.hpdrain) f.buffs._hpdrain = dur;
        if (a.chakradrain) f.buffs._chakradrain = dur;
        if (a.buff === 'heal') sfx('heal');
        const pal = { sage: 'sage', cloak: 'cloak', gates: 'gates', heal: 'heal', susanoo: 'susanoo', sharingan: 'sharingan', byakugan: 'byakugan', will: 'will' }[a.buff] || 'chakra';
        const c = V().copy(f.pos).setY(1);
        this.magic.burst(c, pal, 70, 9, 0.3, 0.8, 1); this.magic.flash(c, pal, 3.5, 0.35);
        for (let i = 0; i < 40; i++) { const an = i / 40 * Math.PI * 2; this.magic.p(V().copy(f.pos).setY(0.1), V(Math.cos(an) * 8, 0.5, Math.sin(an) * 8), pal, 0.35, 0.6, 0, 3); }
        this.magic.light(c, pal, 9, 0.7);
        this.floatText(f, a.name.toUpperCase(), '#ffd166');
        if (f === this.player) { this.banner(a.name.toUpperCase(), 1.0, true); this.screenTint(pal); }
        break;
      }
      case 'defense': {
        f.play('cast', 'cast');
        const c = V().copy(f.pos).setY(1);
        if (a.def === 'sub') {
          f.buffs.sub = a.dur; this.magic.burst(c, 'chakra', 18, 3, 0.18, 0.4, 0); this.floatText(f, 'SUBSTITUTION READY', '#9fe8ff'); sfx('sign');
        } else if (a.def === 'wall') {
          const dir = aimed ? V(t.pos.x - f.pos.x, 0, t.pos.z - f.pos.z).normalize() : f.fwd(V()).clone();
          this.addWall(f, V().copy(f.pos).addScaledVector(dir, 2.0).setY(0), Math.atan2(dir.x, dir.z), a);
        } else if (a.def === 'dome') {
          f.buffs.rotation = a.dur;
          const it = this.fx.spawn(a.fx, V().copy(f.pos), a.dur);
          it.onUpdate = (it) => { const k = Math.min(1, it.t * 5); it.obj.scale.setScalar(a.aoe * k); it.obj.rotation.y += 0.35; it.obj.position.copy(f.pos); if (it.t > a.dur - 0.3) setOp(it.obj, (a.dur - it.t) / 0.3); };
          this.domes.push({ f, a, t: a.dur, it, hit: new Set() });
          sfx(a.fx === 'waterdome' ? 'water' : 'wind'); this.magic.light(c, a.fx === 'waterdome' ? 'water' : 'wind', 5, a.dur);
        } else if (a.def === 'shield') {
          f.shieldHp = a.hp; f.buffs.shield = a.dur;
          if (f.shellIt && f.shellIt.active) this.fx.release(f.shellIt);
          const it = f.shellIt = this.fx.spawn('sandshell', V().copy(f.pos), a.dur + 0.2);
          it.onUpdate = (it) => { it.obj.position.set(f.pos.x, f.pos.y + 0.95, f.pos.z); it.obj.rotation.y += 0.05; if (!(f.shieldHp > 0)) this.fx.release(it); };
          this.magic.burst(c, 'sand', 40, 5, 0.3, 0.7, 2); sfx('wind'); this.floatText(f, 'SAND SHIELD', '#e8c98a');
        }
        break;
      }
      case 'summon': {
        f.play('cast', 'cast');
        const pool = this.summonPool.get(f) || [];
        const s = pool.find(x => x.type === a.summon);
        if (!s) break;
        for (const o of pool) if (o.active) this.dispelSummon(o);
        const side = f === this.player ? 1 : -1;
        const at = V().copy(f.pos).addScaledVector(f.fwd(V()), 1.4).add(V(Math.cos(f.yaw) * 1.2 * side, 0, -Math.sin(f.yaw) * 1.2 * side));
        s.spawn(at, f.yaw);
        this.magic.puff(V().copy(at).setY(0.3), 26, 1.6, 1.2, 0xdddddd, 1.2); this.magic.burst(V().copy(at).setY(0.8), 'chakra', 30, 6, 0.25, 0.5, 2);
        this.magic.light(V().copy(at).setY(1), 'chakra', 6, 0.5);
        sfx('boom'); this.floatText(f, SUMMONS[a.summon].name.toUpperCase(), '#9fe8ff');
        break;
      }
      case 'lunge': {
        const clipName = a.fx === 'none' ? (id === 'dynamicentry' ? 'flykick' : 'palms') : a.fx === 'chidori' ? 'chidori' : 'lunge';
        f.play(clipName, 'lunge');
        let item = null;
        if (a.fx === 'rasengan' || a.fx === 'chidori') { item = this.fx.spawn(a.fx, f.pos, 5); sfx(a.fx === 'chidori' ? 'electric' : 'spiral'); }
        else sfx('whooshBig');
        const ch = a.fx === 'chidori', spd = ch ? 32 : 18, wind = ch ? 0.32 : 0;
        f.lungeInfo = { target: atSummon ? aimed : t, speed: spd, windup: wind, maxT: wind + (a.range || 8) / spd + 0.15, t: 0, a, item, dmg: this.abilityDamage(f, a, a.fx === 'none' ? 'tai' : 'nin'), struck: false };
        break;
      }
      case 'spin': {
        f.play('spin', 'attack', { dmg: this.abilityDamage(f, a, 'tai') * 0.6 });
        sfx('whooshBig');
        if (f === this.player) this.ai.react('melee');
        break;
      }
    }
  }
  updateLungeFx() {
    for (const f of this.fighters) {
      const L = f.lungeInfo; if (!L || f.state !== 'lunge') continue;
      if (L.item && L.item.active) {
        f.handR.getWorldPosition(L.item.obj.position); L.item.obj.rotation.y += 0.4; L.item.obj.rotation.x += 0.3;
        if (L.a.fx === 'chidori') L.item.obj.scale.setScalar(0.8 + Math.random() * 0.6);
        const hp = L.item.obj.position, el = elemOf(L.a);
        for (let k = 0; k < 4; k++) this.magic.p(hp, V((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6), el, 0.14, 0.25, 0, 4);
        if (!L.lit) { L.lit = true; this.magic.light(hp, el, 5, 1.2, () => (f.state === 'lunge' ? L.item.obj.position : null)); }
      }
      if (L.struck && !L.applied) {
        L.applied = true;
        const t = L.target; const d = t.pos.distanceTo(f.pos);
        if (t === this.npc) this.ai.react('melee');
        if (t.def) { // lunged at a summon
          if (d < 1.9 && t.active) { this.damageSummon(t, L.dmg, f); const c = V().copy(t.pos).setY(this.aimY(t)), el = elemOf(L.a); this.magic.burst(c, el === 'steel' ? 'spark' : el, 40, 9, 0.25, 0.6, 3); this.shake = 0.2; }
          else this.floatText(f, 'MISS', '#aaaaaa');
        } else if (d < 1.9) {
          const hit = this.applyDamage(t, L.dmg, f, { knock: 7, at: V().copy(t.pos).setY(1.2) });
          if (hit === 'hit') { const c = V().copy(t.pos).setY(1.1), el = elemOf(L.a); this.fx.burst('explosion', c, 1.4, 0.35, L.a.fx === 'chidori' ? 0xaad8ff : L.a.fx === 'rasengan' ? 0x66ccff : 0xffffff); this.magic.burst(c, el === 'steel' ? 'spark' : el, 50, 10, 0.25, 0.6, 3); this.magic.light(c, el, 8, 0.4); this.shake = 0.3; }
        } else this.floatText(t, 'MISS', '#aaaaaa');
      }
    }
  }
  onLungeLaunch(f) {
    sfx('whooshBig'); sfx('electric');
    const p = V().copy(f.pos).setY(0.15);
    this.magic.puff(p, 18, 1.4, 0.8, 0xbbbbbb, 0.9); this.magic.burst(V().copy(f.pos).setY(1), 'lightning', 40, 9, 0.2, 0.5, 2);
    if (f === this.player) this.shake = Math.max(this.shake, 0.18);
    if (f === this.player) this.ai.react('melee');
  }
  endLunge(f) { const L = f.lungeInfo; if (L && L.item && L.item.active) this.fx.release(L.item); f.lungeInfo = null; }
  spawnProjectile(f, t, a, from, dir, dmg, delay) {
    const it = this.fx.spawn(a.fx, from, 3.2);
    it.obj.visible = delay <= 0;
    const p = { it, f, t, a, pos: V().copy(from), vel: dir.clone().multiplyScalar(a.speed || 20), dmg, delay, radius: a.radius || 0.5, read: false, life: 3, elem: elemOf(a), trailT: 0 };
    this.projectiles.push(p);
    if (!['steel'].includes(p.elem) && (a.group >= 2 || p.elem === 'fire' || p.elem === 'lightning')) this.magic.light(from, p.elem, a.group >= 2 ? 5 : 3, 3.2, () => (this.projectiles.includes(p) ? p.pos : null));
    if (a.fx === 'dragon' || a.fx === 'wooddragon') it.obj.lookAt(tmpA.copy(from).add(dir));
  }
  updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.delay > 0) { p.delay -= dt; p.pos.copy(p.f.pos).setY(1.3); if (p.delay <= 0) p.it.obj.visible = true; continue; }
      p.life -= dt;
      if (p.a.homing && !p.dodged) {
        const want = tmpA.set(p.t.pos.x, p.t.pos.y + 1.1, p.t.pos.z).sub(p.pos).normalize().multiplyScalar(p.vel.length());
        p.vel.lerp(want, Math.min(1, dt * p.a.homing));
      }
      p.pos.addScaledVector(p.vel, dt);
      const o = p.it.obj; o.position.copy(p.pos);
      if (p.a.fx === 'shuriken' || p.a.fx === 'rasenshuriken') o.rotation.y += dt * 25;
      else if (p.a.fx === 'wind') { o.lookAt(tmpA.copy(p.pos).add(p.vel)); o.scale.setScalar(1 + (3 - p.life) * 0.4); }
      else if (p.a.fx === 'dragon' || p.a.fx === 'wooddragon' || p.a.fx === 'kunai') o.lookAt(tmpA.copy(p.pos).add(p.vel));
      else { o.rotation.x += dt * 5; o.rotation.y += dt * 7; }
      this.trail(p, dt);
      // mud walls stop projectiles (from either side); water/wind domes swat them away
      let stopped = false;
      for (const w of this.walls) if (this.inWall(w, p.pos, p.radius * 0.5)) { this.hitWall(w, p.dmg || 6, p.pos.clone()); stopped = true; break; }
      if (!stopped) for (const dm of this.domes) if (dm.f !== p.f && dm.f.pos.distanceTo(p.pos) < dm.a.aoe) { stopped = true; this.magic.burst(p.pos, dm.a.fx === 'waterdome' ? 'water' : 'wind', 18, 6, 0.2, 0.4, 4); }
      if (stopped) { if (p.a.smoke) this.smokeBomb(p); this.impact(p); this.fx.release(p.it); this.projectiles.splice(i, 1); continue; }
      // enemy summons in the way get hit
      let hitSummon = null;
      for (const s of this.summonsOf(p.t)) if (s.hurt[0].w.distanceTo(p.pos) < p.radius + s.hurt[0].r) { hitSummon = s; break; }
      if (hitSummon) { this.damageSummon(hitSummon, Math.max(p.dmg, 4), p.f, p.pos.clone()); this.impact(p); this.fx.release(p.it); this.projectiles.splice(i, 1); continue; }
      // NPC reads incoming projectile
      const t = p.t, dist = tmpB.set(t.pos.x, t.pos.y + 1, t.pos.z).distanceTo(p.pos);
      if (!p.read && t === this.npc && dist < 9.5) { p.read = true; this.ai.react('projectile', p.a); }
      const r = Math.hypot(p.pos.x, p.pos.z);
      let explode = false;
      if (!p.dodged && dist < p.radius + 0.45 && t.state !== 'ko') {
        let res = 'hit';
        if (p.a.effect && p.dmg <= 0) {
          if (t.invuln > 0) { res = 'dodge'; this.floatText(t, 'DODGE', '#9fe8ff'); }
          else if (t.hasBuff('sub')) { res = 'dodge'; this.substitute(t, p.f); }
          else if (t.shieldHp > 0) { res = 'block'; this.magic.burst(p.pos, 'sand', 16, 5, 0.22, 0.5, 6); }
          else this.applyEffect(t, p.f, p.a);
        } else {
          if (p.a.effect && t.invuln <= 0) this.applyEffect(t, p.f, p.a);
          res = this.applyDamage(t, p.dmg, p.f, { knock: p.a.knock ? 5 : 2, at: p.pos.clone(), blockable: true, elem: p.elem });
        }
        if (res !== 'dodge') explode = true; else p.dodged = true;
      }
      if (p.pos.y < 0.1 || r > this.arenaR - 0.5 || p.life <= 0) explode = true;
      if (explode) {
        if (p.a.smoke && !this.over) this.smokeBomb(p);
        else if (p.a.aoe && !this.over) {
          sfx('boom'); this.shake = 0.25;
          if (dist > p.radius + 0.45 && dist < p.a.aoe && t.invuln <= 0) this.applyDamage(t, p.dmg * 0.7, p.f, { knock: 5, blockable: true, elem: p.elem });
          for (const s of this.summonsOf(t)) if (s.pos.distanceTo(p.pos) < p.a.aoe) this.damageSummon(s, p.dmg * 0.7, p.f);
        }
        if (!this.over) this.impact(p);
        this.fx.release(p.it); this.projectiles.splice(i, 1);
      }
    }
  }
  updatePending(dt) {
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const s = this.pending[i]; s.t -= dt;
      if (s.t > 0) continue;
      this.pending.splice(i, 1);
      if (this.over) continue;
      const kind = s.a.fx;
      const it = this.fx.spawn(kind, s.pos, kind === 'stomp' ? 1.0 : 0.6);
      if (kind === 'bolt') { sfx('electric'); sfx('boom'); it.onUpdate = (it) => { it.obj.visible = Math.random() > 0.2; it.obj.scale.set(1 + Math.random(), 1, 1 + Math.random()); }; }
      else if (kind === 'spikes') { sfx('boom'); it.onUpdate = (it) => { const k = Math.min(1, it.t * 8); it.obj.scale.set(s.a.aoe / 2.5, k, s.a.aoe / 2.5); }; }
      else if (kind === 'stomp') { sfx('boom'); it.onUpdate = (it) => { it.obj.position.y = Math.max(0, 25 - it.t * 80); if (it.t > 0.6) it.obj.position.y = -(it.t - 0.6) * 8; }; }
      this.shake = 0.4;
      const t = s.f === this.player ? this.npc : this.player;
      const delay = kind === 'stomp' ? 300 : 0;
      setTimeout(() => {
        if (this.over) return;
        const el = elemOf(s.a), c = V().copy(s.pos).setY(0.4);
        this.fx.burst('explosion', c, s.a.aoe * 0.8, 0.35, kind === 'bolt' ? 0xaad8ff : 0xc08a50);
        this.magic.burst(c, el, 60, 10, 0.3, 0.7, 6); this.magic.flash(c, el, 4, 0.25); this.magic.light(V().copy(s.pos).setY(1.5), el, 12, 0.5);
        if (kind !== 'bolt') this.magic.puff(c, 14, 2.2, 1.4, 0x8a7356, 1);
        const d = Math.hypot(t.pos.x - s.pos.x, t.pos.z - s.pos.z);
        if (d < s.a.aoe + 0.4) this.applyDamage(t, s.dmg, s.f, { knock: 6, blockable: true, launch: 5, elem: el });
        for (const sm of this.summonsOf(t)) if (Math.hypot(sm.pos.x - s.pos.x, sm.pos.z - s.pos.z) < s.a.aoe + 0.4) this.damageSummon(sm, s.dmg, s.f);
      }, delay);
    }
  }
  // ===== parry and defensive jutsu =====
  parry(t, a, at) {
    const c = at || V().copy(t.pos).setY(1.3);
    this.magic.burst(c, 'block', 34, 8, 0.22, 0.45, 4); this.magic.flash(c, 'steel', 2.2, 0.18); this.magic.light(c, 'steel', 7, 0.3);
    sfx('clang'); sfx('block');
    this.slowmo = 0.22; if (t === this.player || a === this.player) this.shake = 0.15;
    t.blockImpact();
    const away = V(a.pos.x - t.pos.x, 0, a.pos.z - t.pos.z).normalize();
    if (a.blockedCount >= 3) {
      a.blockedCount = 0; a.stagger(away); a.fx.stun = 5;
      this.floatText(a, 'STUNNED 5s', '#ff6b6b'); this.banner(a === this.player ? 'YOU\'RE STUNNED' : 'PARRY — STUNNED!', 1.1);
    } else {
      a.stagger(away);
      this.floatText(a, `PARRY! ${a.blockedCount}/3`, '#ffffff');
    }
    if (a === this.npc) this.ai.state = 'think';
  }
  substitute(t, a) {
    t.buffs.sub = 0;
    const c = V().copy(t.pos);
    const log = this.fx.spawn('log', c, 1.6); log.obj.rotation.y = t.yaw;
    log.onUpdate = (it) => { if (it.t > 1.2) it.obj.scale.setScalar(Math.max(0.01, (1.6 - it.t) / 0.4)); };
    this.magic.puff(V().copy(c).setY(0.6), 22, 1.4, 0.9, 0xdddddd, 1);
    // reappear behind the attacker
    const back = V(Math.sin(a.yaw || 0), 0, Math.cos(a.yaw || 0)).multiplyScalar(-1.7);
    t.pos.set(a.pos.x + back.x, 0, a.pos.z + back.z); t.vel.set(0, 0, 0);
    t.yaw = Math.atan2(a.pos.x - t.pos.x, a.pos.z - t.pos.z);
    if (t.state !== 'ko') { t.state = 'idle'; t.clip = null; } t.castInfo = null; t.invuln = 0.35;
    this.magic.puff(V().copy(t.pos).setY(0.8), 14, 1.1, 0.7, 0xdddddd, 1);
    this.floatText(c.setY(0) && { pos: c }, 'SUBSTITUTION', '#9fe8ff'); sfx('wind');
  }
  breakShield(f) {
    f.shieldHp = 0; f.buffs.shield = 0;
    this.magic.burst(V().copy(f.pos).setY(1), 'sand', 50, 7, 0.3, 0.7, 6); this.magic.puff(V().copy(f.pos).setY(0.6), 10, 1.5, 1, 0xc8a870, 0.5);
    if (f.shellIt && f.shellIt.active) this.fx.release(f.shellIt);
  }
  addWall(owner, center, yaw, a) {
    const it = this.fx.spawn('mudwall', center, a.dur + 0.6);
    it.obj.rotation.set(0, yaw, 0); it.obj.scale.set(1, 0.01, 1);
    const w = { it, pos: center.clone(), yaw, cos: Math.cos(yaw), sin: Math.sin(yaw), hp: a.hp, life: a.dur, rise: 0, owner };
    const mat = it.obj.userData.wallMat;
    it.onUpdate = (it, dt) => {
      w.rise = Math.min(1, w.rise + dt * 5); it.obj.scale.y = Math.max(0.01, w.life < 0.4 ? w.life / 0.4 : w.rise);
      // see-through when the wall is between the camera and the fight, so it never hides your enemy
      const cam = this.game.camera.position, P = this.player.pos;
      const between = this.wallBetween(tmpA.copy(cam).setY(1), tmpB.copy(this.npc.pos).setY(1)) === w || cam.distanceTo(w.pos) < 5;
      const op = between ? 0.4 : 1; mat.opacity += (op - mat.opacity) * Math.min(1, dt * 8); mat.depthWrite = mat.opacity > 0.95;
    };
    this.walls.push(w);
    this.magic.puff(V().copy(center).setY(0.2), 16, 2.5, 1.2, 0x8a6a46, 1.2); this.magic.burst(V().copy(center).setY(0.5), 'wood', 24, 6, 0.2, 0.5, 8);
    sfx('boom'); this.shake = Math.max(this.shake || 0, 0.15);
  }
  inWall(w, p, pad) {
    const dx = p.x - w.pos.x, dz = p.z - w.pos.z;
    const lx = dx * w.cos - dz * w.sin, lz = dx * w.sin + dz * w.cos;
    return Math.abs(lx) < 2.1 + pad && Math.abs(lz) < 0.35 + pad && p.y < 2.7 * w.it.obj.scale.y;
  }
  wallBetween(a, b) {
    const s = this._wb || (this._wb = V());
    for (const w of this.walls) for (let k = 1; k < 6; k++) { s.lerpVectors(a, b, k / 6); s.y = 1; if (this.inWall(w, s, 0.05)) return w; }
    return null;
  }
  hitWall(w, dmg, at) { w.hp -= dmg; this.magic.burst(at, 'wood', 14, 4, 0.2, 0.4, 9); this.magic.puff(at, 2, 0.6, 0.6, 0x8a6a46, 0.4); sfx('block'); }
  updateDefense(dt) {
    // walls: expire, crumble, and keep everyone out of them
    for (let i = this.walls.length - 1; i >= 0; i--) {
      const w = this.walls[i]; w.life -= dt;
      if (w.hp <= 0 && w.life > 0.4) { w.life = 0.4; this.magic.burst(V().copy(w.pos).setY(1.2), 'wood', 40, 7, 0.3, 0.6, 9); this.magic.puff(V().copy(w.pos).setY(1), 18, 2.5, 1.3, 0x8a6a46, 0.6); sfx('boom'); }
      if (w.life <= 0) { this.fx.release(w.it); this.walls.splice(i, 1); continue; }
      const ents = [...this.fighters, ...this.summonsOf(this.player), ...this.summonsOf(this.npc)];
      for (const e of ents) {
        const p = e.pos, dx = p.x - w.pos.x, dz = p.z - w.pos.z;
        const lx = dx * w.cos - dz * w.sin, lz = dx * w.sin + dz * w.cos, r = 0.4;
        if (Math.abs(lx) < 2.1 + r && Math.abs(lz) < 0.35 + r && p.y < 2.5) {
          const nz = (lz >= 0 ? 1 : -1) * (0.35 + r);
          // back to world: local (lx, nz)
          p.x = w.pos.x + lx * w.cos + nz * w.sin; p.z = w.pos.z - lx * w.sin + nz * w.cos;
        }
      }
    }
    // domes: push enemies out, damage once if it's the wind rotation
    for (let i = this.domes.length - 1; i >= 0; i--) {
      const d = this.domes[i]; d.t -= dt;
      if (d.t <= 0 || d.f.state === 'ko') { this.domes.splice(i, 1); continue; }
      const foe = this.opponentOf(d.f);
      for (const e of [foe, ...this.summonsOf(foe)]) {
        const v = tmpA.set(e.pos.x - d.f.pos.x, 0, e.pos.z - d.f.pos.z), dist = v.length();
        if (dist < d.a.aoe && dist > 0.01) {
          v.multiplyScalar((d.a.aoe + 0.2 - dist) / dist); e.pos.add(v);
          if (!d.hit.has(e)) {
            d.hit.add(e);
            if (e instanceof Summon) this.damageSummon(e, d.a.dmg ? 18 : 4, d.f);
            else if (d.a.dmg) { d.f.buffs.rotation = 0; this.applyDamage(e, this.abilityDamage(d.f, d.a, 'nin'), d.f, { knock: 7, blockable: false, launch: 5, elem: 'wind' }); d.f.buffs.rotation = d.t; }
            else if (e.state !== 'ko' && !e.busy) { e.knockV = v.clone().normalize().multiplyScalar(6); e.play('hit', 'hit'); }
          }
        }
      }
      if (Math.random() < 0.6) { const an = Math.random() * Math.PI * 2; this.magic.p(V(d.f.pos.x + Math.cos(an) * d.a.aoe * 0.9, 0.2 + Math.random() * 1.5, d.f.pos.z + Math.sin(an) * d.a.aoe * 0.9), V(-Math.sin(an) * 6, 0.5, Math.cos(an) * 6), d.a.fx === 'waterdome' ? 'water' : 'wind', 0.3, 0.4, 0, 1); }
    }
    // sand shield particles orbit while it holds
    for (const f of this.fighters) if (f.shieldHp > 0 && Math.random() < 0.5) {
      const an = performance.now() * 0.004 + Math.random(); this.magic.p(V(f.pos.x + Math.cos(an) * 0.7, f.pos.y + 0.3 + Math.random() * 1.4, f.pos.z + Math.sin(an) * 0.7), V(-Math.sin(an) * 2, 0.2, Math.cos(an) * 2), 'sand', 0.16, 0.5, 0, 0);
    }
  }
  onBuffEnd(f, b) {
    if (b === 'shield' && f.shieldHp > 0) this.breakShield(f);
    if (f.chakraBoost && f.chakraBoost.buff === b) this.endChakraBoost(f);
  }
  // Sage Mode / Tailed Beast Mode: a bigger chakra pool while active, topped up on activation
  chakraBoost(f, buff, frac) {
    if (f.chakraBoost) this.endChakraBoost(f);
    const amt = Math.round(f.maxChakra * frac);
    f.maxChakra += amt; f.chakra = Math.min(f.maxChakra, f.chakra + amt);
    f.chakraBoost = { buff, amt };
    this.floatText({ pos: { x: f.pos.x, y: f.pos.y + 0.4, z: f.pos.z } }, `+${amt} CHAKRA`, '#7fc4ff');
  }
  endChakraBoost(f) {
    const c = f.chakraBoost; if (!c) return;
    f.maxChakra -= c.amt; f.chakra = Math.min(f.chakra, f.maxChakra); f.chakraBoost = null;
  }
  // ===== jumping, ninja tools, summons, effects =====
  doJump(f) {
    const r = f.tryJump();
    if (r === 'double') { const c = V().copy(f.pos).setY(f.pos.y + 0.1); this.magic.burst(c, 'chakra', 24, 4, 0.22, 0.45, 0); for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; this.magic.p(c, V(Math.cos(a) * 4, -0.5, Math.sin(a) * 4), 'chakra', 0.25, 0.4, 0, 4); } }
    return r;
  }
  cycleTool(f) {
    const keys = Object.keys(f.tools); if (!keys.length) return;
    const i = keys.indexOf(f.toolSel); f.toolSel = keys[(i + 1) % keys.length]; if (f === this.player) { sfx('blip'); this._toolT = 0; }
  }
  throwTool(f) {
    const id = f.toolSel, T = TOOLS[id];
    if (!T || !(f.tools[id] > 0)) { if (f === this.player) { this.toast(`Out of ${T ? T.name.toLowerCase() : 'tools'}`); sfx('error'); } return false; }
    if (!f.tryThrow(this)) return false;
    f.tools[id]--; if (f === this.player) this._toolT = 0;
    const t = this.opponentOf(f), aimed = this.aimTarget(f), atSummon = aimed && aimed !== t;
    if (aimed) f.yaw = Math.atan2(aimed.pos.x - f.pos.x, aimed.pos.z - f.pos.z);
    f.root.updateMatrixWorld(true);
    const from = V().copy(f.pos).setY(f.pos.y + 1.45).addScaledVector(f.fwd(V()), 0.4);
    const n = T.count || 1, a = { ...T, kind: 'tool', group: 1, homing: aimed && !atSummon ? (T.homing || 0.6) : 0 };
    for (let i = 0; i < n; i++) {
      const ang = f.yaw + (n > 1 ? (i - (n - 1) / 2) * (T.spread || 0.12) : 0);
      const aimY = aimed ? V().set(aimed.pos.x, this.aimY(aimed), aimed.pos.z).sub(from).normalize().y : -0.03;
      this.spawnProjectile(f, t, a, from, V().set(Math.sin(ang), aimY, Math.cos(ang)).normalize(), T.dmg * (1 + f.rating('tai') * 0.04), 0.1 + i * 0.04);
    }
    sfx('whoosh');
    return true;
  }
  smokeBomb(p) {
    const c = V().copy(p.pos).setY(0.3);
    this.magic.puff(c, 50, 3.2, 3.0, 0xbbbbbb, 0.6);
    const t = p.t, d = Math.hypot(t.pos.x - c.x, t.pos.z - c.z);
    if (d < 4.5) { t.fx.blind = Math.max(t.fx.blind || 0, 3.5); this.floatText(t, 'SMOKED', '#cccccc'); if (t === this.npc) this.ai.lostT = 2.5; }
    sfx('wind');
  }
  // trail particles behind projectiles (Skyrim-style magic)
  trail(p, dt) {
    const el = p.elem, m = this.magic, pos = p.pos, back = tmpC.copy(p.vel).multiplyScalar(-0.12);
    const big = p.a.group >= 2 ? 1.6 : 1;
    if (el === 'steel') { if (Math.random() < 0.5) m.p(pos, back, 'steel', 0.07, 0.15); return; }
    const n = Math.ceil((el === 'fire' ? 3 : 2) * big * m.quality);
    for (let k = 0; k < n; k++) {
      const j = V((Math.random() - 0.5) * 0.3 * big, (Math.random() - 0.5) * 0.3 * big, (Math.random() - 0.5) * 0.3 * big).add(pos);
      if (el === 'fire') m.p(j, V(back.x + (Math.random() - 0.5), back.y + 1 + Math.random(), back.z + (Math.random() - 0.5)), 'fire', 0.35 * big, 0.45, -1, 1.5);
      else if (el === 'water') m.p(j, V(back.x + (Math.random() - 0.5) * 2, back.y + Math.random(), back.z + (Math.random() - 0.5) * 2), 'water', 0.2 * big, 0.5, 9, 0.5);
      else if (el === 'lightning') m.p(j, V((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9), 'lightning', 0.12 * big, 0.15, 0, 6);
      else if (el === 'wind') m.p(j, V(back.x * 2 + (Math.random() - 0.5) * 3, back.y + (Math.random() - 0.5) * 3, back.z * 2 + (Math.random() - 0.5) * 3), 'wind', 0.25 * big, 0.35, 0, 3);
      else if (el === 'dark') m.p(j, V(back.x, back.y + 0.6, back.z), 'dark', 0.35, 0.6, -0.5, 1);
      else m.p(j, V(back.x + (Math.random() - 0.5) * 1.5, back.y + (Math.random() - 0.5) * 1.5, back.z + (Math.random() - 0.5) * 1.5), el, 0.25 * big, 0.45, 0, 2);
    }
    if (el === 'fire' && Math.random() < 0.25 * big) m.puff(pos, 1, 0.5 * big, 0.9, 0x555555, 0.8);
  }
  impact(p) {
    const el = p.elem === 'steel' ? 'spark' : p.elem, big = p.a.aoe ? Math.min(2.5, p.a.aoe / 2) : 0.8;
    this.magic.burst(p.pos, el, Math.round(26 * big), 6 * big, 0.25, 0.55, el === 'water' ? 9 : 3);
    this.magic.flash(p.pos, el, 1.5 * big, 0.2);
    if (p.a.aoe) { this.magic.light(p.pos, el, 10, 0.5); this.fx.burst('explosion', p.pos, p.a.aoe * 0.7, 0.3, el === 'fire' ? 0xff7a2a : 0xbff4ff); if (el === 'fire' || el === 'ember') this.magic.puff(p.pos, 10, 1.6, 1.3, 0x444444, 1); }
  }
  // tint the screen edges when the player powers up
  screenTint(pal) {
    const el = this.el.tint; if (!el) return;
    const col = { sage: '#ff2a10', cloak: '#ff8a00', gates: '#30ff60', susanoo: '#9a5cff', sharingan: '#ff1a1a', byakugan: '#d8ccff', heal: '#40ff90', will: '#ffa020' }[pal] || '#5ab8ff';
    el.style.setProperty('--tc', col); el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
  }
  // continuous effects: power-up auras, hand-sign charging, landings
  ambientFx(dt) {
    const m = this.magic;
    for (const f of this.fighters) {
      if (f.state === 'ko') continue;
      // aura particles for each active power-up
      const auras = [['sage', 'sage', 3], ['cloak', 'cloak', 4], ['gates', 'gates', 3], ['susanoo', 'susanoo', 3], ['will', 'will', 2], ['heal', 'heal', 2], ['sharingan', 'sharingan', 1], ['byakugan', 'byakugan', 1]];
      for (const [b, pal, n] of auras) if (f.hasBuff(b)) {
        for (let k = 0; k < Math.ceil(n * m.quality); k++) {
          const a = Math.random() * Math.PI * 2, r = 0.25 + Math.random() * 0.3;
          m.p(V(f.pos.x + Math.cos(a) * r, f.pos.y + 0.1 + Math.random() * 1.6, f.pos.z + Math.sin(a) * r), V(0, 1.2 + Math.random() * 1.5, 0), pal, b === 'susanoo' ? 0.45 : 0.28, 0.8, -0.5, 0.5, undefined);
        }
        if (b === 'sharingan' || b === 'byakugan') { const e = f.eyeGlows[0]; if (e) { e.getWorldPosition(tmpA); m.p(tmpA, V((Math.random() - 0.5) * 0.4, 0.3, (Math.random() - 0.5) * 0.4), pal, 0.08, 0.3); } }
        break;
      }
      // Skyrim-style: your equipped jutsu glow in your hands
      if (f === this.player && !f.busy && Math.random() < 0.5) {
        for (const h of ['L', 'R']) { const id = this.handJutsu(h); if (!id) continue; const a = ABILITIES[id]; if (f.chakra < this.jutsuCost(f, a)) continue;
          (h === 'L' ? f.handL : f.handR).getWorldPosition(tmpA); m.p(tmpA, V((Math.random() - 0.5) * 0.4, 0.5 + Math.random() * 0.4, (Math.random() - 0.5) * 0.4), elemOf(a), 0.12, 0.35, -0.5, 1); }
      }
      // hand signs: chakra swirls into the hands
      if (f.state === 'signs') { f.handR.getWorldPosition(tmpA); f.handL.getWorldPosition(tmpB); tmpA.add(tmpB).multiplyScalar(0.5); m.converge(tmpA, f.castElem || 'chakra', 3, 0.9); }
      // landing dust
      if (f.landed) {
        const c = V().copy(f.pos).setY(0.1);
        if (f.landed >= 2) m.puff(c, f.landed === 3 ? 18 : 8, f.landed === 3 ? 2.2 : 1.2, 0.9, 0x8a7356, 0.5);
        if (f.landed === 3) { m.burst(c, 'ember', 20, 6, 0.2, 0.4, 8); this.shake = 0.2; for (const t of [this.opponentOf(f)]) if (t.pos.distanceTo(f.pos) < 2.2 && t.onGround) this.applyDamage(t, 5, f, { knock: 4 }); }
        f.landed = 0;
      }
      // sprint dust
      if (f.sprinting && f.onGround && Math.random() < 0.3) m.puff(V().copy(f.pos).setY(0.05), 1, 0.5, 0.6, 0x8a7356, 0.3);
    }
  }
  damageSummon(s, amt, a, at) {
    if (!s.active || this.over) return;
    s.hp -= amt; s.flash = 0.15; s.hitstop = 0.06;
    s.knock = V(s.pos.x - a.pos.x, 0, s.pos.z - a.pos.z).normalize().multiplyScalar(5);
    const c = at || V().copy(s.pos).setY(0.7);
    this.magic.burst(c, 'spark', 14, 5, 0.18, 0.35, 8); sfx('hit');
    this.floatText({ pos: s.pos }, Math.ceil(amt), '#ffd0a0');
    if (s.hp <= 0) this.dispelSummon(s);
  }
  dispelSummon(s) {
    if (!s.active) return;
    const c = V().copy(s.pos).setY(0.5);
    this.magic.puff(c, 24, 1.8, 1.1, 0xdddddd, 1.0); sfx('wind');
    s.dispel();
  }
  summonBite(s, T, dmg) {
    const dmgM = 1 + s.owner.rating('tai') * 0.05;
    if (T instanceof Summon) { this.damageSummon(T, dmg * dmgM, s); return; }
    const res = this.applyDamage(T, dmg * dmgM, s, { knock: 2.5, at: V().copy(s.pos).setY(0.9).lerp(T.pos, 0.6).setY(1.0) });
    if (res === 'hit') sfx('hitHeavy');
  }
  applyEffect(t, f, a) {
    if (!a.effect) return;
    let resist = Math.min(0.7, t.rating('gen') * 0.04 + (t.hasBuff('sharingan') ? 0.1 + (t.ch.dojutsu?.sharingan || 0) * 0.08 : 0));
    const dur = a.dur * (1 + f.rating('gen') * 0.05) * (1 - resist);
    if (a.effect === 'burn') { t.fx.burn = dur; }
    else t.fx[a.effect] = Math.max(t.fx[a.effect] || 0, dur);
    if (a.effect === 'stun' || a.effect === 'bind' || a.effect === 'sleep') { if (t.state === 'lunge') this.endLunge(t); t.castInfo = null; t.blocking = false; }
    const label = { stun: 'STUNNED', blind: 'BLINDED', sleep: 'ASLEEP', slow: 'SLOWED', bind: 'BOUND', seal: 'SEALED', burn: 'BURNING' }[a.effect];
    this.floatText(t, label, '#d58bff'); sfx('gen');
  }

  // ===== HUD =====
  buildHUD() {
    const h = this.hud = document.getElementById('hud');
    const P = this.player.ch, N = this.npc.ch;
    h.innerHTML = `
      <div class="bars left"><div class="nm">${esc(P.name)} <small>Lv ${P.level}</small></div>
        <div class="bar hp"><i></i></div><div class="bar ck"><i></i></div><div class="bar st"><i></i></div><div class="buffs" id="pbuffs"></div></div>
      <div class="bars right"><div class="nm">${esc(N.name)} <small>Lv ${N.level} · ${RACES[N.race].name}</small></div>
        <div class="bar hp"><i></i></div><div class="bar ck"><i></i></div><div class="buffs" id="nbuffs"></div></div>
      <div id="hands"><div class="hand" id="handL"><span class="k"></span><b></b><em></em></div><small id="handHint"></small><div class="hand" id="handR"><b></b><em></em><span class="k"></span></div></div>
      <div id="banner"></div><div id="toast"></div><div id="floats"></div>
      <div id="tools"><span class="k" id="tlKey"></span><b id="tlName"></b><em id="tlAmmo"></em><small id="tlHint"></small></div>
      <div id="blindfx"></div><div id="tint"></div><div id="reticle"><i></i><b></b></div><div id="parryHelp"><i></i><b></b><span>PARRY</span></div>
      <button id="pauseBtn" class="tb" aria-label="Pause">II</button>`;
    this.el = {
      php: h.querySelector('.left .hp i'), pck: h.querySelector('.left .ck i'), pst: h.querySelector('.left .st i'),
      nhp: h.querySelector('.right .hp i'), nck: h.querySelector('.right .ck i'),
      pb: h.querySelector('#pbuffs'), nb: h.querySelector('#nbuffs'), hL: h.querySelector('#handL'), hR: h.querySelector('#handR'), hHint: h.querySelector('#handHint'),
      tint: h.querySelector('#tint'), tlKey: h.querySelector('#tlKey'), tlName: h.querySelector('#tlName'), tlAmmo: h.querySelector('#tlAmmo'), tlHint: h.querySelector('#tlHint'), 
      banner: h.querySelector('#banner'), reticle: h.querySelector('#reticle'), ph: h.querySelector('#parryHelp'), toast: h.querySelector('#toast'), floats: h.querySelector('#floats'), blind: h.querySelector('#blindfx'),
    };
    h.querySelector('#pauseBtn').onclick = () => this.togglePause();
    h.style.display = 'block';
    this.floatPool = [];
    for (let i = 0; i < 16; i++) { const d = document.createElement('div'); d.className = 'flt'; this.el.floats.appendChild(d); this.floatPool.push({ d, t: 0, f: null }); }
    this.game.showTouch(true);
  }
  updateHUD(dt) {
    const P = this.player, N = this.npc, e = this.el;
    e.php.style.width = Math.max(0, P.hp / P.maxHp * 100) + '%';
    e.pck.style.width = (P.chakra / P.maxChakra * 100) + '%';
    e.pck.parentElement.classList.toggle('boost', !!P.chakraBoost); e.nck.parentElement.classList.toggle('boost', !!N.chakraBoost);
    e.pst.style.width = Math.max(0, P.stamina / P.maxStamina * 100) + '%';
    e.nhp.style.width = Math.max(0, N.hp / N.maxHp * 100) + '%';
    e.nck.style.width = (N.chakra / N.maxChakra * 100) + '%';
    if (this._abT === undefined || (this._abT -= dt) < 0) {
      this._abT = 0.2;
      // button labels follow the device you're using (controller glyphs when a controller is connected)
      for (const h of ['L', 'R']) {
        const el = h === 'L' ? e.hL : e.hR, id = this.handJutsu(h);
        glyph(el.querySelector('.k'), h === 'L' ? 'castL' : 'castR');
        if (h === 'R' && !this.handsFree) { el.querySelector('b').textContent = WEAPONS[P.weapon].name; el.querySelector('em').textContent = `melee ${P.meleeCost()}`; el.classList.remove('dim'); el.classList.add('wpn'); continue; }
        el.classList.remove('wpn');
        if (id) { const a = ABILITIES[id], jc = this.jutsuCost(P, a); el.querySelector('b').textContent = a.name; el.querySelector('em').textContent = `${jc} chakra`; el.classList.toggle('dim', P.chakra < jc); }
        else { el.querySelector('b').textContent = 'Empty hand'; el.querySelector('em').textContent = ''; el.classList.add('dim'); }
      }
      e.hHint.textContent = `${bindLabel('wheel')} jutsu wheel · ${bindLabel('cycleL')}/${bindLabel('cycleR')} switch`;
      const T = TOOLS[P.toolSel];
      glyph(e.tlKey, 'tool'); e.tlName.textContent = T ? T.name : 'No tools'; e.tlAmmo.textContent = T ? '×' + (P.tools[P.toolSel] || 0) : '';
      e.tlHint.textContent = `${bindLabel('toolNext')} next tool`;
      e.tlAmmo.classList.toggle('out', !(P.tools[P.toolSel] > 0));
      if (inp.padConnected !== this._pad) { this._pad = inp.padConnected; this.game.showTouch(true); }
      e.pb.innerHTML = buffList(P); e.nb.innerHTML = buffList(N);
    }
    e.blind.style.opacity = P.fx.blind > 0 ? 0.75 : 0;
    this.updateReticle(dt);
    this.updateParryHelper();
    // floating numbers projected to screen
    const cam = this.game.camera, W = innerWidth, H = innerHeight;
    for (const f of this.floatPool) {
      if (f.t <= 0) continue;
      f.t -= dt;
      tmpA.copy(f.pos); tmpA.y += (1.2 - f.t) * 0.8; tmpA.project(cam);
      if (tmpA.z > 1) { f.d.style.opacity = 0; continue; }
      f.d.style.transform = `translate(${(tmpA.x * 0.5 + 0.5) * W}px,${(-tmpA.y * 0.5 + 0.5) * H}px) translate(-50%,-50%)`;
      f.d.style.opacity = Math.min(1, f.t * 3);
    }
  }
  floatText(f, text, color) {
    const s = this.floatPool.find(x => x.t <= 0) || this.floatPool[0];
    s.t = 1.2; s.pos = V().set(f.pos.x + rnd(-0.3, 0.3), f.pos.y + 2.0, f.pos.z); s.d.textContent = text; s.d.style.color = color;
  }
  banner(text, dur) { const b = this.el.banner; b.textContent = text; b.classList.add('show'); clearTimeout(this._bt); this._bt = setTimeout(() => b.classList.remove('show'), dur * 1000); }
  toast(text) { const t = this.el.toast; t.textContent = text; t.classList.add('show'); clearTimeout(this._tt); this._tt = setTimeout(() => t.classList.remove('show'), 1400); }

  // ===== jutsu wheel (time stops): put a jutsu in your left or right hand, Skyrim style =====
  openWheel() {
    this.wheelOpen = true; sfx('click');
    const ch = this.player.ch;
    const owned = ch.owned.filter(id => ABILITIES[id]);
    const fav = (ch.favorites || []).filter(id => owned.includes(id));
    const list = [...fav, ...owned.filter(id => !fav.includes(id))];
    this.wheelList = list;
    const free = this.handsFree, P = this.player;
    const w = document.getElementById('wheel');
    w.innerHTML = `<h2>Time stopped · equip jutsu</h2>
      <p class="hint">${free ? `Highlight a jutsu, then press <b>${bindLabel('castL', 'pad')}</b> for your left hand or <b>${bindLabel('castR', 'pad')}</b> for your right hand (or pick a button).` : `Your right hand holds the ${esc(WEAPONS[P.weapon].name)}: only your left hand can hold a jutsu. Swap to fists for two.`}</p>
      <div class="wgrid">${list.map((id, i) => { const a = ABILITIES[id], inL = ch.hands.L === id, inR = free && ch.hands.R === id;
        return `<div class="wcard ${inL || inR ? 'eq' : ''}"><div class="wi"><b>${fav.includes(id) ? '★ ' : ''}${esc(a.name)}</b><small>${TYPE_LABEL[a.type] || a.type} · G${a.group} · ${this.jutsuCost(P, a)} chakra</small></div>
          <div class="wh"><button class="btn sm ${inL ? 'on' : ''}" data-i="${i}" data-h="L">${inL ? '✓ ' : ''}Left</button><button class="btn sm ${inR ? 'on' : ''}" data-i="${i}" data-h="R" ${free ? '' : 'disabled'}>${inR ? '✓ ' : ''}Right</button></div></div>`; }).join('') || '<p>No jutsu yet. Buy some in Spend XP.</p>'}</div>
      <p class="hint">B or ${bindLabel('wheel')} to resume</p>`;
    w.style.display = 'flex';
    w.querySelectorAll('[data-h]').forEach(b => b.onclick = () => this.equipHand(+b.dataset.i, b.dataset.h));
    this.game.menuNav.focusFirst(w);
  }
  equipHand(i, h) {
    const id = this.wheelList[i]; if (!id) return;
    if (h === 'R' && !this.handsFree) { this.toast('Your right hand holds a weapon'); sfx('error'); return; }
    this.player.ch.hands[h] = id; sfx('buy');
    const keep = `[data-i="${i}"][data-h="${h}"]`;
    this.closeWheel(); this.openWheel();
    const b = document.querySelector('#wheel ' + keep); if (b) b.focus();
    this._abT = 0;
  }
  closeWheel() { this.wheelOpen = false; document.getElementById('wheel').style.display = 'none'; inp.pressed.wheel = false; }
  updateWheel(dt) {
    const w = document.getElementById('wheel');
    if (inp.pressed.back || inp.pressed.wheel) { this.closeWheel(); return; }
    // LT / RT on a highlighted jutsu equips it to that hand
    const foc = document.activeElement;
    if ((inp.pressed.castL || inp.pressed.castR) && foc && foc.dataset.i !== undefined) { this.equipHand(+foc.dataset.i, inp.pressed.castL ? 'L' : 'R'); return; }
    this.game.menuNav.update(dt, w);
  }
  togglePause() {
    this.paused = !this.paused;
    const p = document.getElementById('pause');
    if (this.paused) {
      p.innerHTML = `<h2>Paused</h2><div class="col"><button class="btn" id="pResume">Resume</button><button class="btn" id="pAudio">Audio and settings</button><button class="btn" id="pHelp">Controls</button><button class="btn danger" id="pQuit">Forfeit fight</button></div>`;
      p.style.display = 'flex';
      p.querySelector('#pResume').onclick = () => this.togglePause();
      p.querySelector('#pAudio').onclick = () => this.game.openSettings(() => this.game.menuNav.focusFirst(p));
      p.querySelector('#pHelp').onclick = () => this.game.openHelp(() => this.game.menuNav.focusFirst(p));
      p.querySelector('#pQuit').onclick = () => { this.togglePause(); this.player.hp = 0; this.onKO(this.player); };
      this.game.menuNav.focusFirst(p);
    } else p.style.display = 'none';
  }
  updatePause(dt) {
    const p = document.getElementById('pause');
    if (capturing()) return;
    if (this.game.overlayOpen()) { if (inp.pressed.back) this.game.closeOverlay(); else this.game.menuNav.update(dt, this.game.topOverlay()); return; }
    if (inp.pressed.back) { this.togglePause(); return; }
    this.game.menuNav.update(dt, p);
  }
  showEnd() {
    this.endShown = true;
    const base = this.npcData.xp;
    const xp = this.won ? Math.round(base * (RACES[this.player.ch.race].buffs.xp || 1)) : Math.round(base * 0.3);
    this.game.endFight(this.won, xp);
  }
  dispose() {
    this.fx.releaseAll(); this.magic.clear();
    for (const list of this.summonPool.values()) for (const s of list) s.dispose();
    for (const f of this.fighters) f.dispose();
    this.hud.style.display = 'none'; this.hud.innerHTML = '';
    this.game.showTouch(false);
    stopAmbient();
  }
}
const LOCK_RANGE = 30;
const TYPE_LABEL = { nin: 'Ninjutsu', gen: 'Genjutsu', tai: 'Taijutsu', sage: 'Sage', clan: 'Clan', dojutsu: 'Dojutsu', cyborg: 'Cyborg', summon: 'Summoning', def: 'Defensive' };
function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
function setOp(obj, f) { obj.traverse(o => { if (o.material) o.material.opacity = Math.max(0, f) * 0.5; }); }
function buffList(f) {
  const out = [];
  const names = { sage: 'SAGE', cloak: 'TAILED BEAST', gates: 'GATES', will: 'WILL', sharingan: 'SHARINGAN', byakugan: 'BYAKUGAN', susanoo: 'SUSANOO', heal: 'HEAL', sub: 'SUBSTITUTION', shield: 'SAND' };
  for (const k in f.buffs) if (f.buffs[k] > 0 && names[k]) out.push(`<span class="bf">${names[k]} ${Math.ceil(f.buffs[k])}</span>`);
  const fx = { stun: 'STUN', blind: 'BLIND', sleep: 'SLEEP', slow: 'SLOW', bind: 'BOUND', seal: 'SEALED', burn: 'BURN' };
  for (const k in f.fx) if (f.fx[k] > 0 && fx[k]) out.push(`<span class="bf bad">${fx[k]} ${Math.ceil(f.fx[k])}</span>`);
  return out.join('');
}
export function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ---------- NPC AI: thinks on 0-10 rolls ----------
const NPC_MOVE = 0.8;
class NpcAI {
  constructor(fight, me, foe) {
    this.fight = fight; this.me = me; this.foe = foe;
    // every fight starts with the NPC circling you, sizing you up for 1-5 seconds
    this.state = 'think'; this.t = rnd(1, 5); this.strafeDir = Math.random() < 0.5 ? 1 : -1;
    this.radius = 4; this.comboLeft = 0; this.usedPower = 0; this.plan = null;
    const s = me.ch.stats;
    this.tai = Math.min(10, s.tai / 10); this.nin = Math.min(10, s.nin / 10); this.gen = Math.min(10, s.gen / 10);
  }
  // dodge threshold: tai 10 -> attacker needs >= 8 to hit
  // the NPC needs a moment to read what you're doing before it can respond
  react(kind, a, at, now) {
    if (!now) {
      if (kind === 'jutsu') return;
      const delay = kind === 'melee' ? rnd(0.12, 0.22) : rnd(0.1, 0.18);
      (this.pending || (this.pending = [])).push({ kind, a, at: at ? at.clone() : null, t: delay });
      return;
    }
    const me = this.me, foe = this.foe;
    if (me.state === 'ko' || me.stunned()) return;
    if (this.lostT > 0) return; // lost in smoke: can't read anything
    if (me.busy && me.state !== 'hit') return; // committed to an action: no reading
    if (me.state === 'hit') return;
    const d = me.pos.distanceTo(foe.pos);
    if (kind === 'melee' && d > 4.2) return;
    let thr = Math.round(this.tai * 0.8);
    if (me.hasBuff('byakugan')) thr += 1 + ((me.ch.dojutsu?.byakugan || 0) >= 3 ? 1 : 0);
    if (me.hasBuff('sharingan')) thr += 1;
    if (foe.hasBuff('sharingan')) thr -= Math.max(1, foe.ch.dojutsu?.sharingan || 1);
    if (me.fx.blind > 0) thr -= 3;
    if (kind === 'jutsu') return; // projectiles are read when they get close
    // ninjutsu (projectiles, genjutsu, strikes from the sky): roll 0-10 on the better of taijutsu/ninjutsu,
    // and if the read succeeds pick a dodge roll, a dash, or a defensive ninjutsu
    if (kind === 'projectile' || kind === 'sky') {
      let t2 = Math.round(Math.max(this.tai, this.nin) * 0.8) + (thr - Math.round(this.tai * 0.8));
      t2 = Math.max(0, Math.min(10, t2));
      if (roll10() >= t2) return; // it lands
      const away = tmpA.set(me.pos.x - (at ? at.x : foe.pos.x), 0, me.pos.z - (at ? at.z : foe.pos.z)).normalize();
      const side = tmpB.set(-away.z, 0, away.x).multiplyScalar(Math.random() < 0.5 ? 1 : -1);
      const defId = this.pickAbility(x => x.kind === 'defense' && (kind !== 'sky' || x.def !== 'wall'));
      const opts = ['roll', 'dash']; if (defId) opts.push('def', 'def');
      const pick = opts[Math.floor(Math.random() * opts.length)];
      if (pick === 'def' && this.fight.tryCast(me, defId)) return;
      if (pick === 'dash') me.tryDash(kind === 'sky' ? away.clone() : side.clone().addScaledVector(away, 0.3));
      else me.tryRoll(kind === 'sky' ? away.clone() : side.clone().addScaledVector(away, 0.2));
      return;
    }
    thr = Math.max(0, Math.min(10, thr));
    const r = roll10();
    if (r >= thr) {
      // the attack would land: maybe parry it (melee) or throw up a defensive jutsu
      if (kind === 'melee' && d < 3.5 && Math.random() < Math.min(0.35, this.tai * 0.035)) { me.setBlock(true); this.holdBlock = 0.6; return; }
      if (Math.random() < Math.min(0.45, this.nin * 0.05)) { const id = this.pickAbility(x => x.kind === 'defense' && (kind !== 'melee' || x.def !== 'wall')); if (id) this.fight.tryCast(me, id); }
      return;
    }
    // dodge roll or dash to a safe distance, then come back
    const away = tmpA.set(me.pos.x - foe.pos.x, 0, me.pos.z - foe.pos.z).normalize();
    const side = tmpB.set(-away.z, 0, away.x).multiplyScalar(Math.random() < 0.5 ? 1 : -1);
    if (Math.random() < 0.5 || kind === 'projectile' || kind === 'jutsu') me.tryRoll(side.clone().addScaledVector(away, kind === 'projectile' ? 0.2 : 0.7));
    else me.tryDash(away.clone().addScaledVector(side, 0.4));
    this.state = 'retreat'; this.t = rnd(0.8, 1.4); this.radius = rnd(6, 8);
  }
  pickAbility(filter) {
    const owned = this.me.ch.owned.filter(id => ABILITIES[id] && filter(ABILITIES[id]) && !this.fight.canCast(this.me, id));
    return owned.length ? owned[Math.floor(Math.random() * owned.length)] : null;
  }
  update(dt) {
    const me = this.me, foe = this.foe;
    const to = tmpC.set(foe.pos.x - me.pos.x, 0, foe.pos.z - me.pos.z);
    const d = to.length(); to.normalize();
    const face = Math.atan2(to.x, to.z);
    const intent = { x: 0, z: 0, face };
    if (me.state === 'ko' || foe.state === 'ko') return { x: 0, z: 0 };
    if (this.pending && this.pending.length) for (let i = this.pending.length - 1; i >= 0; i--) { const q = this.pending[i]; q.t -= dt; if (q.t <= 0) { this.pending.splice(i, 1); this.react(q.kind, q.a, q.at, true); } }
    const out = this.decide(dt, me, foe, to, d, face, intent);
    // moves a bit slower than you (80% speed) and only sprints from far away
    if (out) { out.x *= NPC_MOVE; out.z *= NPC_MOVE; if (out.sprint && d < 10) out.sprint = false; }
    return out;
  }
  decide(dt, me, foe, to, d, face, intent) {
    this.t -= dt;
    // blinded by a smoke bomb: wander and swing at nothing
    if (this.lostT > 0) {
      this.lostT -= dt; this.wander = (this.wander || 0) + dt;
      const a = Math.sin(this.wander * 1.3) * 3; return { x: Math.sin(a) * 0.5, z: Math.cos(a) * 0.5 };
    }
    // holding a parry guard
    if (this.holdBlock > 0) { this.holdBlock -= dt; me.setBlock(true); if (this.holdBlock <= 0) me.setBlock(false); return { x: 0, z: 0, face }; }
    // summon an animal if I know how and none is out
    if (!me.busy && this.fight.summonsOf(me).length === 0 && Math.random() < dt * 0.15) {
      const id = this.pickAbility(a => a.kind === 'summon'); if (id && this.fight.tryCast(me, id)) return intent;
    }
    // ninja tools from mid range
    if (!me.busy && d > 4.5 && d < 16 && Math.random() < dt * (0.2 + this.tai * 0.02)) {
      const opts = Object.keys(me.tools || {}).filter(k => me.tools[k] > 0 && (k !== 'smoke' || me.hp < me.maxHp * 0.4));
      if (opts.length) { me.toolSel = opts[Math.floor(Math.random() * opts.length)]; this.fight.throwTool(me); }
    }
    // power up under 50% health
    if (me.hp < me.maxHp * 0.5 && this.usedPower < 2 && !me.busy && Object.keys(me.buffs).every(k => !(me.buffs[k] > 0) || k.startsWith('_'))) {
      const id = this.pickAbility(a => a.kind === 'buff');
      if (id && this.fight.tryCast(me, id)) { this.usedPower++; return intent; }
    }
    const strafe = (radius, speed = 0.75) => {
      const tan = tmpA.set(-to.z, 0, to.x).multiplyScalar(this.strafeDir * speed);
      const radial = (d - radius) * 0.6;
      intent.x = tan.x + to.x * radial; intent.z = tan.z + to.z * radial;
      const l = Math.hypot(intent.x, intent.z); if (l > 1) { intent.x /= l; intent.z /= l; }
    };
    switch (this.state) {
      case 'think': {
        strafe(this.radius, 0.6);
        if (Math.random() < dt * 0.4) this.strafeDir *= -1;
        if (this.t <= 0) {
          // what am I better at? roll 0-10 weighted
          const ranged = Math.max(this.nin, this.gen);
          const pMelee = (this.tai + 1) / (this.tai + ranged + 2);
          const r = roll10() / 10;
          const rangedId = this.pickAbility(a => RANGED_KINDS.has(a.kind) || (a.kind === 'lunge'));
          if (r < pMelee || !rangedId) { this.state = 'approach'; this.comboLeft = 1 + Math.floor(Math.random() * (2 + this.tai / 3)); this.t = 3; }
          else { this.state = 'widen'; this.plan = rangedId; this.radius = ABILITIES[rangedId].kind === 'lunge' ? 7 : rnd(10, 13); this.t = rnd(1.4, 2.6); }
        }
        break;
      }
      case 'approach': {
        if (this.fight.wallBetween(me.pos, foe.pos)) { const s = this.strafeDir; intent.x = -to.z * s + to.x * 0.2; intent.z = to.x * s + to.z * 0.2; break; } // go around mud walls
        if (d > 1.35) { intent.x = to.x; intent.z = to.z; intent.sprint = d > 7; this.hesitate = rnd(0.2, 0.45); }
        else if ((this.hesitate -= dt) > 0) { intent.x = to.x * 0.15; intent.z = to.z * 0.15; }
        else {
          // melee: punch, kick, or a taijutsu move
          const tai = this.pickAbility(a => a.kind === 'spin');
          if (tai && Math.random() < 0.15) this.fight.tryCast(me, tai);
          else if (me.tryMelee(Math.random() < 0.4 ? 'kick' : 'punch', this.fight)) this.comboLeft--;
          else if (me.state === 'attack' && this.comboLeft > 0 && me.ct > me.clip.dur * 0.6 && !me.queued && Math.random() < dt * 6) { me.queued = Math.random() < 0.4 ? 'kick' : 'punch'; this.comboLeft--; }
          if (me.noChakra) { me.noChakra = false; this.comboLeft = 0; }
          if (this.comboLeft <= 0 && !me.busy) { this.state = 'think'; this.t = rnd(1, 5); this.radius = rnd(3, 4.5); if (Math.random() < 0.35) { me.tryRoll(tmpA.set(-to.x, 0, -to.z)); } }
        }
        if (this.t <= 0) { this.state = 'think'; this.t = rnd(1, 5); }
        // block if foe attacking and I'm idle and fairly skilled
        if (foe.state === 'attack' && d < 2.5 && !me.busy && Math.random() < this.tai * 0.01) me.setBlock(true); else if (me.blocking && foe.state !== 'attack') me.setBlock(false);
        break;
      }
      case 'widen': {
        strafe(this.radius, 0.9);
        if (this.t <= 0 && Math.abs(d - this.radius) < 3) {
          if (this.plan && this.fight.tryCast(me, this.plan)) { this.state = 'think'; this.t = rnd(1, 5); this.radius = rnd(4, 9); }
          else { this.state = 'think'; this.t = rnd(1, 3); }
        }
        if (this.t < -3) { this.state = 'think'; this.t = rnd(1, 3); }
        break;
      }
      case 'retreat': {
        if (d < this.radius) { intent.x = -to.x; intent.z = -to.z; } else strafe(this.radius, 0.8);
        if (this.t <= 0) { this.state = 'approach'; this.comboLeft = 1 + Math.floor(Math.random() * 3); this.t = 3; }
        break;
      }
    }
    return intent;
  }
}
// controller-style button glyph (A green, B red, X blue, Y yellow) or key cap
function glyph(el, action) {
  const t = bindLabel(action), pad = inp.padConnected;
  el.textContent = t;
  el.className = 'k ' + (pad ? 'pad g-' + t.replace(/[^A-Za-z0-9]/g, '').toLowerCase() : 'key');
}
