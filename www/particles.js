// ===== Skyrim-style magic: pooled GPU particles (one draw call) + a few pooled dynamic lights =====
import * as THREE from './three.module.min.js';

const softTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
})();
const smokeTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  for (let i = 0; i < 6; i++) { const x = 20 + Math.random() * 24, y = 20 + Math.random() * 24, r = 14 + Math.random() * 14; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }
  return new THREE.CanvasTexture(c);
})();

const VERT = `attribute float size; attribute float alpha; attribute vec3 pcolor; varying float vA; varying vec3 vC; uniform float scale;
void main(){ vA = alpha; vC = pcolor; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * scale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }`;
const FRAG = `uniform sampler2D map; varying float vA; varying vec3 vC; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * t.rgb, t.a * vA); if (gl_FragColor.a < 0.003) discard; }`;

class PointSystem {
  constructor(scene, max, additive, tex) {
    this.max = max; this.next = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3); this.size = new Float32Array(max); this.alpha = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({ uniforms: { map: { value: tex }, scale: { value: 400 } }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = additive ? 3 : 2;
    scene.add(this.points);
    // per particle state
    this.vel = new Float32Array(max * 3); this.life = new Float32Array(max); this.age = new Float32Array(max);
    this.s0 = new Float32Array(max); this.s1 = new Float32Array(max); this.grav = new Float32Array(max); this.drag = new Float32Array(max); this.a0 = new Float32Array(max);
    this.c0 = new Float32Array(max * 3); this.c1 = new Float32Array(max * 3);
    this.live = 0;
  }
  emit(x, y, z, vx, vy, vz, c0, c1, size, size1, life, grav = 0, drag = 0, a0 = 1) {
    const i = this.next; this.next = (this.next + 1) % this.max;
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.c0[i3] = c0.r; this.c0[i3 + 1] = c0.g; this.c0[i3 + 2] = c0.b;
    this.c1[i3] = c1.r; this.c1[i3 + 1] = c1.g; this.c1[i3 + 2] = c1.b;
    this.s0[i] = size; this.s1[i] = size1; this.life[i] = life; this.age[i] = 0; this.grav[i] = grav; this.drag[i] = drag; this.a0[i] = a0;
  }
  update(dt) {
    const { pos, vel, col, size, alpha, life, age, s0, s1, grav, drag, c0, c1, a0 } = this;
    for (let i = 0; i < this.max; i++) {
      if (age[i] >= life[i]) { if (alpha[i] !== 0) { alpha[i] = 0; size[i] = 0; } continue; }
      age[i] += dt;
      const k = Math.min(1, age[i] / life[i]), i3 = i * 3, d = Math.max(0, 1 - drag[i] * dt);
      vel[i3] *= d; vel[i3 + 1] = vel[i3 + 1] * d - grav[i] * dt; vel[i3 + 2] *= d;
      pos[i3] += vel[i3] * dt; pos[i3 + 1] += vel[i3 + 1] * dt; pos[i3 + 2] += vel[i3 + 2] * dt;
      col[i3] = c0[i3] + (c1[i3] - c0[i3]) * k; col[i3 + 1] = c0[i3 + 1] + (c1[i3 + 1] - c0[i3 + 1]) * k; col[i3 + 2] = c0[i3 + 2] + (c1[i3 + 2] - c0[i3 + 2]) * k;
      size[i] = s0[i] + (s1[i] - s0[i]) * k;
      alpha[i] = a0[i] * Math.min(1, k * 8) * (1 - k) * (1 - k * 0.3);
    }
    const g = this.geo.attributes;
    g.position.needsUpdate = g.pcolor.needsUpdate = g.size.needsUpdate = g.alpha.needsUpdate = true;
  }
  clear() { this.life.fill(0); this.alpha.fill(0); this.size.fill(0); }
}

const C = (h) => new THREE.Color(h);
// element palettes: [start color, end color]
export const PAL = {
  fire: [C(0xfff0a0), C(0xff3a00)], ember: [C(0xffc040), C(0xff2000)], water: [C(0xd8f4ff), C(0x1e6cff)], wind: [C(0xffffff), C(0x8fe8ff)],
  lightning: [C(0xffffff), C(0x5aa8ff)], gen: [C(0xff9cff), C(0x6a10ff)], dark: [C(0x9a40ff), C(0x100018)], wood: [C(0xc8ff90), C(0x6b4a2b)],
  chakra: [C(0xbfefff), C(0x2a7bff)], spark: [C(0xffffff), C(0xffb020)], block: [C(0xffffff), C(0x7ac8ff)], heal: [C(0xe0ffe8), C(0x20ff70)],
  sage: [C(0xffd0a0), C(0xff1a00)], cloak: [C(0xffe080), C(0xff5a00)], gates: [C(0xd0ffd8), C(0x20ff50)], susanoo: [C(0xe0c8ff), C(0x6a20ff)],
  sand: [C(0xfff0c8), C(0xa07a40)], sharingan: [C(0xffb0b0), C(0xff0000)], byakugan: [C(0xffffff), C(0xb8a8ff)], will: [C(0xfff0a0), C(0xff8a00)], steel: [C(0xffffff), C(0x8090a0)],
};
const LIGHT_COL = { fire: 0xff7a2a, ember: 0xff6a20, water: 0x4aa0ff, wind: 0xa8f0ff, lightning: 0x9ad0ff, gen: 0xc050ff, dark: 0x8a2aff, wood: 0x9adf60, chakra: 0x5ab8ff, spark: 0xffd070, heal: 0x40ff80, sage: 0xff3a10, cloak: 0xff8a20, gates: 0x40ff60, susanoo: 0x9a5cff, steel: 0xffffff };

export class Magic {
  constructor(scene, opts = {}) {
    this.add = new PointSystem(scene, opts.max || 1800, true, softTex);
    this.smoke = new PointSystem(scene, 260, false, smokeTex);
    this.lights = [];
    for (let i = 0; i < 2; i++) { const l = new THREE.PointLight(0xffffff, 0, 9, 1.6); l.visible = opts.lights !== false; l.userData = { t: 0, dur: 0, peak: 0, follow: null }; scene.add(l); this.lights.push(l); }
    this.quality = 1;
  }
  setScale(h) { this.add.mat.uniforms.scale.value = h * 0.85; this.smoke.mat.uniforms.scale.value = h * 0.85; }
  setQuality(q) { this.quality = q; }
  n(k) { return Math.max(1, Math.round(k * this.quality)); }
  // single particle helper
  p(pos, vel, pal, size, life, grav = 0, drag = 0, size1, a0 = 1) {
    const P = PAL[pal] || PAL.chakra;
    this.add.emit(pos.x, pos.y, pos.z, vel.x, vel.y, vel.z, P[0], P[1], size, size1 === undefined ? size * 0.3 : size1, life, grav, drag, a0);
  }
  // radial burst of sparks (impacts, explosions)
  burst(pos, pal, count, speed, size, life, grav = 4) {
    const P = PAL[pal] || PAL.spark;
    for (let i = 0, n = this.n(count); i < n; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u), s = speed * (0.35 + Math.random() * 0.65);
      this.add.emit(pos.x, pos.y, pos.z, Math.cos(a) * r * s, u * s + speed * 0.2, Math.sin(a) * r * s, P[0], P[1], size * (0.6 + Math.random() * 0.6), size * 0.1, life * (0.6 + Math.random() * 0.6), grav, 2.5);
    }
  }
  // glowing core flash
  flash(pos, pal, size, life) { const P = PAL[pal] || PAL.spark; this.add.emit(pos.x, pos.y, pos.z, 0, 0, 0, P[0], P[1], size, size * 1.6, life, 0, 0); }
  // smoke puff (normal blending)
  puff(pos, count, size, life, color = 0x777777, rise = 0.8) {
    const c = C(color), c1 = C(0x222222);
    for (let i = 0, n = this.n(count); i < n; i++) this.smoke.emit(pos.x + (Math.random() - 0.5) * size * 0.5, pos.y + Math.random() * 0.3, pos.z + (Math.random() - 0.5) * size * 0.5, (Math.random() - 0.5) * 1.5, rise + Math.random() * 0.6, (Math.random() - 0.5) * 1.5, c, c1, size * 0.6, size * 1.8, life * (0.7 + Math.random() * 0.6), -0.2, 1.2, 0.8);
  }
  // swirl of motes converging on a point (hand-sign charging, casting)
  converge(target, pal, count, radius) {
    const P = PAL[pal] || PAL.chakra;
    for (let i = 0, n = this.n(count); i < n; i++) {
      const a = Math.random() * Math.PI * 2, y = (Math.random() - 0.5) * radius;
      const x = target.x + Math.cos(a) * radius, z = target.z + Math.sin(a) * radius;
      const life = 0.35 + Math.random() * 0.2;
      this.add.emit(x, target.y + y, z, (target.x - x) / life + Math.sin(a) * 2, (target.y - (target.y + y)) / life, (target.z - z) / life - Math.cos(a) * 2, P[1], P[0], 0.12, 0.05, life, 0, 0);
    }
  }
  // dynamic light flash, or a light that follows an object while `follow()` returns a position
  light(pos, pal, intensity, dur, follow) {
    if (!this.lights.length || !this.lights[0].visible) return;
    const l = this.lights.reduce((a, b) => (a.userData.t / Math.max(0.01, a.userData.dur) > b.userData.t / Math.max(0.01, b.userData.dur) ? a : b));
    l.color.setHex(LIGHT_COL[pal] || 0xffffff); l.position.copy(pos);
    Object.assign(l.userData, { t: 0, dur, peak: intensity, follow: follow || null });
    l.intensity = intensity;
  }
  update(dt) {
    this.add.update(dt); this.smoke.update(dt);
    for (const l of this.lights) {
      const u = l.userData; if (u.peak <= 0) continue;
      u.t += dt;
      if (u.follow) { const p = u.follow(); if (p) l.position.copy(p); else u.follow = null; }
      const k = u.t / u.dur;
      l.intensity = k >= 1 ? 0 : u.peak * (u.follow ? 1 : (1 - k) * (1 - k)) * (0.85 + Math.random() * 0.3);
      if (k >= 1) u.peak = 0;
    }
  }
  clear() { this.add.clear(); this.smoke.clear(); for (const l of this.lights) { l.intensity = 0; l.userData.peak = 0; l.userData.follow = null; } }
}
