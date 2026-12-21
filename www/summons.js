// ===== Summoned animals that fight for their owner. Owner and summon never damage each other. =====
import * as THREE from './three.module.min.js';
import { addRim } from './fighter.js';

export const SUMMONS = {
  ninken: { name: 'Ninja Hound', hp: 45, speed: 9.5, dmg: 6, reach: 1.25, cd: 0.9, life: 25, size: 0.62, kind: 'dog', color: 0x7a6248, eye: 0xffd040 },
  wolf: { name: 'Shadow Wolf', hp: 95, speed: 10.5, dmg: 11, reach: 1.6, cd: 1.15, life: 30, size: 0.95, kind: 'dog', color: 0x2c2c38, eye: 0x7ad8ff },
  snake: { name: 'Giant Snake', hp: 170, speed: 6.8, dmg: 18, reach: 2.7, cd: 1.7, life: 30, size: 1.0, kind: 'snake', color: 0x5a2f8f, eye: 0xffe14a },
};
const geo = {
  body: new THREE.CapsuleGeometry(0.22, 0.55, 4, 10), head: new THREE.SphereGeometry(0.18, 12, 10), snout: new THREE.BoxGeometry(0.13, 0.11, 0.22),
  ear: new THREE.ConeGeometry(0.06, 0.16, 4), leg: new THREE.CapsuleGeometry(0.055, 0.22, 3, 6), tail: new THREE.ConeGeometry(0.06, 0.45, 6),
  eye: new THREE.SphereGeometry(0.028, 8, 6), seg: new THREE.SphereGeometry(0.3, 12, 10), jaw: new THREE.BoxGeometry(0.34, 0.08, 0.42),
  fang: new THREE.ConeGeometry(0.03, 0.12, 4), bar: new THREE.PlaneGeometry(1, 0.08),
};
geo.body.rotateX(Math.PI / 2); geo.tail.rotateX(-Math.PI / 2 - 0.5);
const _v = new THREE.Vector3();

export class Summon {
  constructor(scene, type, owner) {
    this.type = type; this.def = SUMMONS[type]; this.owner = owner; this.scene = scene;
    this.root = new THREE.Group(); this.root.visible = false; scene.add(this.root);
    this.rim = { value: new THREE.Color(0, 0, 0) };
    this.mat = new THREE.MeshStandardMaterial({ color: this.def.color, roughness: 0.6, metalness: 0.05 }); addRim(this.mat, this.rim);
    this.dark = new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.5 });
    this.eyeMat = new THREE.MeshBasicMaterial({ color: this.def.eye });
    this.hurt = [{ loc: 'body', w: new THREE.Vector3(), r: 0.45 * this.def.size }];
    this.active = false; this.hp = 0; this.vel = new THREE.Vector3(); this.phase = 0; this.yaw = 0;
    this.state = 'idle'; this.t = 0; this.cd = 0; this.weapon = 'fist'; this.hitstop = 0; this.flash = 0;
    if (this.def.kind === 'dog') this.buildDog(); else this.buildSnake();
    // floating health bar
    this.bar = new THREE.Group();
    const bg = new THREE.Mesh(geo.bar, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false }));
    this.fill = new THREE.Mesh(geo.bar, new THREE.MeshBasicMaterial({ color: owner.isPlayer ? 0x58e070 : 0xff5050, depthWrite: false }));
    this.fill.position.z = 0.001; this.bar.add(bg, this.fill); this.bar.scale.setScalar(0.9);
    scene.add(this.bar); this.bar.visible = false;
  }
  mesh(g, m, parent, x, y, z) { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; }
  buildDog() {
    const s = this.def.size, b = this.body = new THREE.Group(); b.scale.setScalar(s); this.root.add(b);
    this.mesh(geo.body, this.mat, b, 0, 0.62, 0);
    const hd = this.headG = new THREE.Group(); hd.position.set(0, 0.85, 0.5); b.add(hd);
    this.mesh(geo.head, this.mat, hd, 0, 0, 0); this.mesh(geo.snout, this.mat, hd, 0, -0.04, 0.18);
    this.mesh(geo.eye, this.dark, hd, 0, -0.01, 0.3);
    for (const x of [-0.08, 0.08]) { this.mesh(geo.ear, this.mat, hd, x, 0.17, -0.02); this.mesh(geo.eye, this.eyeMat, hd, x, 0.05, 0.15); }
    const tail = this.tail = new THREE.Group(); tail.position.set(0, 0.72, -0.42); b.add(tail); this.mesh(geo.tail, this.mat, tail, 0, 0.1, -0.15);
    this.legs = [];
    for (const [x, z] of [[0.13, 0.3], [-0.13, 0.3], [0.13, -0.3], [-0.13, -0.3]]) {
      const up = new THREE.Group(); up.position.set(x, 0.55, z); b.add(up); this.mesh(geo.leg, this.mat, up, 0, -0.14, 0);
      const lo = new THREE.Group(); lo.position.set(0, -0.28, 0); up.add(lo); this.mesh(geo.leg, this.dark, lo, 0, -0.12, 0);
      this.legs.push({ up, lo, z });
    }
    // ninja headband on the hound
    this.mesh(new THREE.TorusGeometry(0.17, 0.025, 4, 14), new THREE.MeshStandardMaterial({ color: this.owner.clanMat.color }), hd, 0, 0.04, -0.02).rotation.x = Math.PI / 2;
  }
  buildSnake() {
    const s = this.def.size;
    this.segs = []; this.trail = [];
    for (let i = 0; i < 14; i++) {
      const m = this.mesh(geo.seg, i % 3 ? this.mat : this.dark, this.root, 0, 0.3, -i * 0.42);
      const k = 1.25 - i * 0.06; m.scale.setScalar(k * s); this.segs.push(m);
    }
    const hd = this.headG = new THREE.Group(); this.root.add(hd);
    this.mesh(geo.seg, this.mat, hd, 0, 0, 0).scale.set(1.25 * s, 0.9 * s, 1.5 * s);
    this.jaw = this.mesh(geo.jaw, this.dark, hd, 0, -0.18 * s, 0.25 * s); this.jaw.scale.setScalar(s * 1.2);
    for (const x of [-0.17, 0.17]) { this.mesh(geo.eye, this.eyeMat, hd, x * s, 0.17 * s, 0.32 * s).scale.setScalar(1.8); this.mesh(geo.fang, new THREE.MeshStandardMaterial({ color: 0xffffff }), hd, x * 0.5 * s, -0.12 * s, 0.55 * s).rotation.x = Math.PI; }
  }
  get pos() { return this.root.position; }
  spawn(at, yaw) {
    this.active = true; this.root.visible = true; this.bar.visible = true;
    this.hp = this.maxHp = this.def.hp; this.life = this.def.life; this.cd = 0.6; this.state = 'chase'; this.t = 0;
    this.root.position.copy(at); this.yaw = yaw; this.vel.set(0, 0, 0);
    if (this.segs) { this.trail.length = 0; for (let i = 0; i < 80; i++) this.trail.push(at.clone().addScaledVector(_v.set(-Math.sin(yaw), 0, -Math.cos(yaw)), i * 0.1)); }
  }
  dispel() { this.active = false; this.root.visible = false; this.bar.visible = false; }
  dispose() { this.scene.remove(this.root); this.scene.remove(this.bar); this.mat.dispose(); this.dark.dispose(); this.eyeMat.dispose(); }
  pickTarget(fight) {
    const foe = fight.opponentOf(this.owner);
    let best = foe.state !== 'ko' ? foe : null, bd = best ? best.pos.distanceTo(this.pos) : 1e9;
    for (const s of fight.summonsOf(foe)) { const d = s.pos.distanceTo(this.pos); if (d < 3 && d < bd) { best = s; bd = d; } }
    return best;
  }
  update(dt, fight, cam) {
    if (!this.active) return;
    this.life -= dt; this.cd -= dt; this.t += dt;
    if (this.flash > 0) this.flash -= dt;
    this.rim.value.setRGB(this.flash > 0 ? 1.5 : 0, this.flash > 0 ? 1.5 : 0, this.flash > 0 ? 1.5 : 0);
    if (this.life <= 0 || fight.over) { fight.dispelSummon(this); return; }
    const d = this.def, tgt = this.pickTarget(fight);
    let speed = 0;
    if (this.hitstop > 0) this.hitstop -= dt;
    else if (this.state === 'chase' && tgt) {
      const dx = tgt.pos.x - this.pos.x, dz = tgt.pos.z - this.pos.z, dist = Math.hypot(dx, dz);
      const want = Math.atan2(dx, dz); let dy = want - this.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      this.yaw += dy * Math.min(1, dt * 8);
      if (dist > d.reach * 0.9) speed = d.speed * Math.min(1, (dist - d.reach * 0.8) / 1.5 + 0.3);
      if (dist < d.reach + 0.5 && this.cd <= 0) { this.state = 'attack'; this.t = 0; this.target = tgt; this.bit = false; }
    } else if (this.state === 'attack') {
      // pounce / strike, bite at the peak
      const k = this.t / 0.45;
      speed = k < 0.6 ? d.speed * 0.9 : 0;
      if (!this.bit && k > 0.55) {
        this.bit = true;
        const T = this.target;
        if (T && (T.active !== false) && T.pos.distanceTo(this.pos) < d.reach + 0.7) fight.summonBite(this, T, d.dmg);
      }
      if (k >= 1) { this.state = 'chase'; this.cd = d.cd * (0.8 + Math.random() * 0.4); }
    }
    // move
    this.pos.x += Math.sin(this.yaw) * speed * dt; this.pos.z += Math.cos(this.yaw) * speed * dt;
    const R = fight.arenaR - 1, r = Math.hypot(this.pos.x, this.pos.z); if (r > R) { this.pos.x *= R / r; this.pos.z *= R / r; }
    if (this.knock) { this.pos.addScaledVector(this.knock, dt); this.knock.multiplyScalar(Math.max(0, 1 - dt * 6)); if (this.knock.lengthSq() < 0.01) this.knock = null; }
    this.root.rotation.y = this.yaw;
    this.phase += dt * (4 + speed * 1.6);
    this.animate(speed, dt);
    this.hurt[0].w.set(this.pos.x, this.pos.y + (d.kind === 'snake' ? 0.5 : 0.62 * d.size), this.pos.z);
    // health bar faces the camera
    this.bar.position.set(this.pos.x, this.pos.y + (d.kind === 'snake' ? 1.9 : 1.25 * d.size + 0.3), this.pos.z);
    this.bar.quaternion.copy(cam.quaternion);
    this.fill.scale.x = Math.max(0.001, this.hp / this.maxHp); this.fill.position.x = -(1 - this.fill.scale.x) / 2;
  }
  animate(speed, dt) {
    const s = Math.sin(this.phase), c = Math.cos(this.phase);
    if (this.def.kind === 'dog') {
      const a = Math.min(1, speed / 6);
      this.legs.forEach((L, i) => { const ph = (i === 0 || i === 3) ? s : -s; L.up.rotation.x = ph * 0.8 * a; L.lo.rotation.x = Math.max(0, (i < 2 ? -1 : 1) * (i === 0 || i === 3 ? c : -c)) * 0.9 * a; });
      let hop = Math.abs(c) * 0.06 * a, pitch = 0;
      if (this.state === 'attack') { const k = this.t / 0.45; hop = Math.sin(Math.min(1, k) * Math.PI) * 0.45 * this.def.size; pitch = -Math.sin(k * Math.PI) * 0.35; this.legs.forEach(L => L.up.rotation.x = (L.z > 0 ? -1.1 : 0.9) * Math.sin(k * Math.PI)); }
      this.body.position.y = hop; this.body.rotation.x = pitch;
      this.tail.rotation.y = Math.sin(this.phase * 1.7) * 0.5; this.tail.rotation.x = -0.3;
      this.headG.rotation.x = this.state === 'attack' ? -0.3 : Math.sin(this.phase * 0.5) * 0.05;
    } else {
      // snake: head leads, body segments follow its trail with a slither
      const hd = this.headG, sz = this.def.size;
      let rise = 0.55 * sz + Math.sin(this.phase * 0.4) * 0.05, lunge = 0;
      if (this.state === 'attack') { const k = this.t / 0.45; rise += Math.sin(k * Math.PI) * 0.6; lunge = Math.sin(k * Math.PI) * 0.9; this.jaw.rotation.x = Math.sin(k * Math.PI) * 0.7; } else this.jaw.rotation.x = 0.05;
      hd.position.set(Math.sin(this.yaw) * (0.4 + lunge), rise, Math.cos(this.yaw) * (0.4 + lunge)).applyAxisAngle(_v.set(0, 1, 0), -this.yaw);
      hd.rotation.set(-0.15, 0, 0);
      const head = this.pos.clone();
      if (!this.trail.length || this.trail[0].distanceTo(head) > 0.08) { this.trail.unshift(head); if (this.trail.length > 90) this.trail.pop(); }
      this.segs.forEach((m, i) => {
        const p = this.trail[Math.min(this.trail.length - 1, i * 5)] || head;
        const side = Math.sin(this.phase - i * 0.7) * 0.18 * Math.min(1, speed / 3 + 0.2);
        _v.set(p.x - this.pos.x + Math.cos(this.yaw) * side, 0.3 * sz * (1 - i * 0.04), p.z - this.pos.z - Math.sin(this.yaw) * side).applyAxisAngle(new THREE.Vector3(0, 1, 0), -this.yaw);
        m.position.copy(_v);
      });
    }
  }
}
