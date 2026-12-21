// ===== Pooled effects: every effect type is created at start (15 each) and reused =====
import * as THREE from './three.module.min.js';
export const POOL_SIZE = 15;
const add = (color, opacity = 0.9) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending });
const solid = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.4, ...o });

function starGeo() {
  const s = new THREE.Shape(); const n = 4;
  for (let i = 0; i < n * 2; i++) { const r = i % 2 ? 0.07 : 0.22, a = (i / (n * 2)) * Math.PI * 2; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(r, 0); }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: false }); g.rotateX(Math.PI / 2); return g;
}
const GEO = {
  sphere: new THREE.SphereGeometry(1, 14, 10),
  ico: new THREE.IcosahedronGeometry(1, 0),
  star: starGeo(),
  cone: new THREE.ConeGeometry(0.05, 0.4, 6),
  crescent: new THREE.TorusGeometry(1, 0.12, 6, 18, Math.PI),
  torus: new THREE.TorusGeometry(1, 0.08, 6, 20),
  ring: new THREE.RingGeometry(0.85, 1, 32),
  cyl: new THREE.CylinderGeometry(0.25, 0.4, 40, 8, 1, true),
  spike: new THREE.ConeGeometry(0.35, 2.2, 6),
  capsule: new THREE.CapsuleGeometry(0.5, 1.6, 4, 10),
  plane: new THREE.PlaneGeometry(0.15, 0.3),
  blade: new THREE.BoxGeometry(2.2, 0.03, 0.4),
  dome: new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2),
};
GEO.cone.rotateX(Math.PI / 2);
GEO.capsule.rotateX(Math.PI / 2);

// factories build an Object3D for each type
const FACTORY = {
  fire: () => { const g = new THREE.Group(); g.add(new THREE.Mesh(GEO.sphere, add(0xff6a00))); const c = new THREE.Mesh(GEO.sphere, add(0xffe066)); c.scale.setScalar(0.55); g.add(c); g.userData.base = 0.5; return g; },
  bigfire: () => { const g = new THREE.Group(); g.add(new THREE.Mesh(GEO.sphere, add(0xff4400, 0.85))); const c = new THREE.Mesh(GEO.sphere, add(0xffcc33)); c.scale.setScalar(0.6); g.add(c); g.userData.base = 1.2; return g; },
  shuriken: () => { const m = new THREE.Mesh(GEO.star, solid(0xcfd6dd, { metalness: 0.9, roughness: 0.2 })); m.scale.setScalar(1.2); return m; },
  kunai: () => { const g = new THREE.Group(); g.add(new THREE.Mesh(GEO.cone, solid(0xc0c8d0, { metalness: 0.9 }))); const tag = new THREE.Mesh(GEO.plane, solid(0xf2e2b0)); tag.position.z = -0.25; g.add(tag); return g; },
  wind: () => { const m = new THREE.Mesh(GEO.crescent, add(0xbff6ff, 0.55)); m.rotation.x = Math.PI / 2; const g = new THREE.Group(); g.add(m); g.userData.base = 1; return g; },
  water: () => { const m = new THREE.Mesh(GEO.sphere, add(0x3aa0ff, 0.8)); const g = new THREE.Group(); g.add(m); g.userData.base = 0.55; return g; },
  dragon: () => { const g = new THREE.Group(); g.add(new THREE.Mesh(GEO.capsule, add(0x2b8cff, 0.75))); const h = new THREE.Mesh(GEO.sphere, add(0x9fd6ff)); h.scale.setScalar(0.55); h.position.z = 1.2; g.add(h); return g; },
  wooddragon: () => { const g = new THREE.Group(); g.add(new THREE.Mesh(GEO.capsule, solid(0x7a5230))); const h = new THREE.Mesh(GEO.ico, solid(0x5e3d22)); h.scale.set(0.7, 0.6, 0.9); h.position.z = 1.3; g.add(h); g.scale.setScalar(1.3); return g; },
  rasengan: () => { const g = new THREE.Group(); g.add(new THREE.Mesh(GEO.sphere, add(0x6fc8ff, 0.8))); const t1 = new THREE.Mesh(GEO.torus, add(0xffffff, 0.7)); const t2 = t1.clone(); t2.rotation.x = Math.PI / 2; g.add(t1, t2); g.scale.setScalar(0.22); return g; },
  chidori: () => { const g = new THREE.Group(); for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(GEO.ico, add(i ? 0x9fdcff : 0xffffff, 0.8)); m.scale.setScalar(0.18 + i * 0.08); g.add(m); } return g; },
  rasenshuriken: () => { const g = new THREE.Group(); g.add(new THREE.Mesh(GEO.sphere, add(0x8fe3ff, 0.85))); const b1 = new THREE.Mesh(GEO.blade, add(0xe8fbff, 0.6)); const b2 = b1.clone(); b2.rotation.y = Math.PI / 2; g.add(b1, b2); g.userData.base = 0.6; return g; },
  bolt: () => { const g = new THREE.Group(); const m = new THREE.Mesh(GEO.cyl, add(0xcfe8ff, 0.95)); m.position.y = 20; g.add(m); const m2 = new THREE.Mesh(GEO.cyl, add(0x5aa0ff, 0.6)); m2.scale.set(2.5, 1, 2.5); m2.position.y = 20; g.add(m2); return g; },
  spikes: () => { const g = new THREE.Group(); const mat = solid(0x6b4a2b); for (let i = 0; i < 7; i++) { const s = new THREE.Mesh(GEO.spike, mat); const a = i / 7 * Math.PI * 2, r = i ? 1.0 : 0; s.position.set(Math.cos(a) * r, 1.1, Math.sin(a) * r); s.rotation.set(Math.sin(a) * 0.3 * (i ? 1 : 0), 0, Math.cos(a) * 0.3 * (i ? 1 : 0)); g.add(s); } return g; },
  stomp: () => { const g = new THREE.Group(); const b = new THREE.Mesh(GEO.sphere, solid(0x8e4b2a)); b.scale.set(3.2, 2.4, 3.6); g.add(b); const e1 = new THREE.Mesh(GEO.sphere, solid(0xfff2a0)); e1.scale.setScalar(0.6); e1.position.set(1.2, 1.9, 2.2); const e2 = e1.clone(); e2.position.x = -1.2; g.add(e1, e2); return g; },
  gen: () => { const g = new THREE.Group(); g.add(new THREE.Mesh(GEO.ico, add(0xb44dff, 0.75))); const c = new THREE.Mesh(GEO.sphere, add(0xff66ff, 0.5)); c.scale.setScalar(0.5); g.add(c); g.scale.setScalar(0.35); return g; },
  blackfire: () => { const g = new THREE.Group(); g.add(new THREE.Mesh(GEO.ico, new THREE.MeshBasicMaterial({ color: 0x050008, transparent: true, opacity: 0.9 }))); const c = new THREE.Mesh(GEO.sphere, add(0x7a00ff, 0.4)); c.scale.setScalar(1.3); g.add(c); g.scale.setScalar(0.45); return g; },
  feathers: () => { const g = new THREE.Group(); const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide }); for (let i = 0; i < 24; i++) { const p = new THREE.Mesh(GEO.plane, mat); const a = i / 24 * Math.PI * 2; p.position.set(Math.cos(a), Math.random() * 3, Math.sin(a)); p.rotation.set(Math.random() * 3, Math.random() * 3, 0); g.add(p); } return g; },
  dome: () => { const m = new THREE.Mesh(GEO.dome, add(0x9ff0ff, 0.2)); return m; },
  cannon: () => { const g = new THREE.Group(); g.add(new THREE.Mesh(GEO.sphere, add(0x22ffd5, 0.85))); const c = new THREE.Mesh(GEO.sphere, add(0xffffff)); c.scale.setScalar(0.5); g.add(c); g.userData.base = 0.45; return g; },
  bomb: () => { const g = new THREE.Group(); g.add(new THREE.Mesh(GEO.sphere, solid(0x2a2a2a))); const f = new THREE.Mesh(GEO.sphere, add(0xffb040)); f.scale.setScalar(0.35); f.position.y = 0.9; g.add(f); g.userData.base = 0.16; return g; },
  mudwall: () => { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, 0.7), solid(0x6a4a2e, { roughness: 1, transparent: true, opacity: 1 })); g.userData.wallMat = m.material; m.position.y = 1.3; m.castShadow = true; m.receiveShadow = true; g.add(m); for (let i = 0; i < 7; i++) { const r = new THREE.Mesh(GEO.ico, solid(0x5a3d24, { roughness: 1 })); r.scale.set(0.45, 0.35, 0.45); r.position.set(-1.8 + i * 0.6, 2.6 + Math.random() * 0.15, (Math.random() - 0.5) * 0.3); g.add(r); } return g; },
  waterdome: () => { const m = new THREE.Mesh(GEO.dome, add(0x3aa0ff, 0.28)); return m; },
  sandshell: () => { const m = new THREE.Mesh(GEO.sphere, new THREE.MeshStandardMaterial({ color: 0xd8b26a, transparent: true, opacity: 0.32, roughness: 1, depthWrite: false })); m.scale.set(0.9, 1.25, 0.9); return m; },
  log: () => { const g = new THREE.Group(); const l = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 1.6, 10), solid(0x7a5230)); l.position.y = 0.8; g.add(l); return g; },
  explosion: () => new THREE.Mesh(GEO.sphere, add(0xff8a30, 0.8)),
  spark: () => new THREE.Mesh(GEO.ico, add(0xfff2a8, 0.95)),
  marker: () => { const m = new THREE.Mesh(GEO.ring, add(0xff3333, 0.7)); m.rotation.x = -Math.PI / 2; return m; },
  chakra: () => new THREE.Mesh(GEO.ico, add(0x55c8ff, 0.8)),
};

// soft glow halos on magic projectiles (fake bloom)
const GLOW = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const HALO = { fire: [0xff7a20, 5], bigfire: [0xff5a10, 4.5], water: [0x4aa0ff, 4], dragon: [0x3a90ff, 3.5], rasengan: [0x7ad0ff, 9], chidori: [0xbfe4ff, 8], rasenshuriken: [0xa8f0ff, 5], gen: [0xc050ff, 6], cannon: [0x30ffd0, 5], blackfire: [0x7a20ff, 5], wind: [0xc8f8ff, 2.2] };
for (const [type, [col, size]] of Object.entries(HALO)) {
  const make = FACTORY[type];
  FACTORY[type] = () => {
    const o = make();
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: col, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.85 }));
    s.scale.setScalar(size * 0.5); s.userData.halo = true;
    if (o.isMesh) { const g = new THREE.Group(); g.add(o); g.add(s); g.userData.base = o.userData.base; return g; }
    o.add(s); return o;
  };
}

export class FXPool {
  constructor(scene) {
    this.scene = scene; this.pools = {};
    for (const type in FACTORY) {
      const arr = [];
      for (let i = 0; i < POOL_SIZE; i++) {
        const obj = FACTORY[type]();
        obj.visible = false; obj.frustumCulled = true; scene.add(obj);
        arr.push({ obj, type, active: false, t: 0, life: 1, born: 0 });
      }
      this.pools[type] = arr;
    }
  }
  // returns a free item (recycles the oldest if all 15 are busy)
  spawn(type, pos, life = 1) {
    const arr = this.pools[type];
    let it = arr.find(i => !i.active);
    if (!it) { it = arr.reduce((a, b) => (a.born < b.born ? a : b)); this.release(it); }
    it.active = true; it.t = 0; it.life = life; it.born = performance.now();
    it.obj.visible = true; it.obj.position.copy(pos); it.obj.rotation.set(0, 0, 0);
    it.obj.scale.setScalar(it.obj.userData.base || (type === 'rasengan' ? 0.22 : type === 'gen' ? 0.35 : type === 'blackfire' ? 0.45 : type === 'wooddragon' ? 1.3 : 1));
    if (type === 'sandshell') it.obj.scale.set(0.9, 1.25, 0.9);
    setOpacity(it.obj, 1);
    it.data = {};
    return it;
  }
  release(it) { it.active = false; it.obj.visible = false; it.data = null; it.onUpdate = null; }
  releaseAll() { for (const t in this.pools) for (const it of this.pools[t]) if (it.active) this.release(it); }
  // simple visual-only effects
  burst(type, pos, size, life, color) {
    const it = this.spawn(type, pos, life);
    it.data.size = size;
    if (color !== undefined) it.obj.material?.color?.setHex(color);
    it.onUpdate = (it, dt) => {
      const f = it.t / it.life;
      it.obj.scale.setScalar(it.data.size * (0.3 + f * 0.9));
      setOpacity(it.obj, 1 - f);
    };
    return it;
  }
  update(dt) {
    for (const t in this.pools) for (const it of this.pools[t]) {
      if (!it.active) continue;
      it.t += dt;
      if (it.onUpdate) it.onUpdate(it, dt);
      if (it.active && it.t >= it.life) this.release(it);
    }
  }
}
const OP = new WeakMap();
export function setOpacity(obj, f) {
  obj.traverse(o => {
    if (o.material && o.material.transparent) {
      if (!OP.has(o.material)) OP.set(o.material, o.material.opacity);
      o.material.opacity = OP.get(o.material) * f;
    }
  });
}
