// ===== Mannequin fighter: model, procedural animation, hitboxes, movement =====
import * as THREE from './three.module.min.js';
import { BODIES, RACES, WEAPONS, MELEE_CHAKRA } from './data.js';
import { sfx } from './audio.js';
import { GLTFLoader } from './lib/loaders/GLTFLoader.js';
import * as SkeletonUtils from './lib/utils/SkeletonUtils.js';
import { MocapRig, mocapReady } from './mocap.js';
import { loadModelData } from './assets.js';
let useMocap = true;
export function setUseMocap(v) { useMocap = !!v; }

// ---------- Character skins (Unreal Manny + free Mixamo-rigged characters) driven by the procedural rig ----------
export const SKIN_DEFS = {
  manny: { name: 'Unreal Manny', url: 'models/manny.json', rig: 'ue5', gender: 'any', eyes: true, desc: 'Unreal Engine 5 mannequin' },
  xbot: { name: 'X Bot', url: 'models/xbot.json', rig: 'mixamo', gender: 'any', eyes: true, desc: 'Mixamo robot mannequin' },
  soldier: { name: 'Soldier', url: 'models/soldier.json', rig: 'mixamo', gender: 'male', eyes: false, band: false, desc: 'Mixamo soldier' },
  michelle: { name: 'Michelle', url: 'models/michelle.json', rig: 'mixamo', gender: 'female', eyes: false, hair: true, desc: 'Mixamo fighter (female)' },
};
const RIGS = {
  ue5: { pelvis: 'pelvis', spine: 'spine_01', chest: 'spine_03', neck: 'neck_01', head: 'head', uaL: 'upperarm_l', faL: 'lowerarm_l', hL: 'hand_l', uaR: 'upperarm_r', faR: 'lowerarm_r', hR: 'hand_r', thL: 'thigh_l', caL: 'calf_l', ftL: 'foot_l', toeL: 'ball_l', thR: 'thigh_r', caR: 'calf_r', ftR: 'foot_r', toeR: 'ball_r' },
  mixamo: { pelvis: 'Hips', spine: 'Spine', chest: 'Spine2', neck: 'Neck', head: 'Head', uaL: 'LeftArm', faL: 'LeftForeArm', hL: 'LeftHand', uaR: 'RightArm', faR: 'RightForeArm', hR: 'RightHand', thL: 'LeftUpLeg', caL: 'LeftLeg', ftL: 'LeftFoot', toeL: 'LeftToeBase', thR: 'RightUpLeg', caR: 'RightLeg', ftR: 'RightFoot', toeR: 'RightToeBase' },
};
const SKINS = {};
let useManny = true;
export function setUseManny(v) { useManny = !!v; }
export function mannyReady() { return Object.keys(SKINS).length > 0; }
export function skinReady(id) { return !!SKINS[id]; }
export function defaultSkin(ch) { return ch.gender === 'female' ? 'michelle' : 'manny'; }
function boneMap(root) { const B = {}; root.traverse(o => { if (o.isBone) { const n = o.name.replace(/^mixamorig[:_]?/, '').replace(/_\d+$/, ''); if (!B[n]) B[n] = o; } }); return B; }
async function loadSkin(id) {
  const def = SKIN_DEFS[id], R = RIGS[def.rig];
  const gltf = await new GLTFLoader().parseAsync(await loadModelData(id), '');
  const model = gltf.scene;
  const box = new THREE.Group(); box.add(model);
  box.updateMatrixWorld(true);
  const B = boneMap(model), w = n => B[R[n]].getWorldPosition(new THREE.Vector3());
  // turn the model so it stands Y-up and faces +Z like the rig
  const fl = w('ftL'), fr = w('ftR'), mid = fl.clone().add(fr).multiplyScalar(0.5);
  const up = w('head').sub(mid).normalize();
  const fwd = w('toeL').add(w('toeR')).multiplyScalar(0.5).sub(mid); fwd.addScaledVector(up, -fwd.dot(up)).normalize();
  const x = new THREE.Vector3().crossVectors(up, fwd).normalize();
  box.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, fwd)).invert();
  box.updateMatrixWorld(true);
  // scale so the pelvis sits at the rig's hip height, then stand it on the floor centered under the pelvis
  let bb = new THREE.Box3().setFromObject(box);
  const s = 0.95 / (w('pelvis').y - bb.min.y);
  box.scale.setScalar(s); box.updateMatrixWorld(true);
  bb = new THREE.Box3().setFromObject(box);
  const p = w('pelvis');
  box.position.set(-p.x, -bb.min.y, -p.z); box.updateMatrixWorld(true);
  model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; if (o.material) { o.material.side = THREE.FrontSide; if (o.material.metalness > 0.6) o.material.metalness = 0.6; o.material.envMapIntensity = 0.85; } } });
  SKINS[id] = { template: box, def };
}
// loads every character model; resolves even if some fail
export async function loadManny() {
  const res = await Promise.allSettled(Object.keys(SKIN_DEFS).map(loadSkin));
  res.forEach((r, i) => { if (r.status === 'rejected') console.warn('skin failed', Object.keys(SKIN_DEFS)[i], r.reason); });
  if (!mannyReady()) throw new Error('no character models loaded');
}
// my joint -> rig role, parent-first order
const RETARGET = [['hips', 'pelvis'], ['spine', 'spine'], ['chest', 'chest'], ['neck', 'neck'], ['head', 'head'],
  ['shL', 'uaL'], ['elL', 'faL'], ['shR', 'uaR'], ['elR', 'faR'], ['wrR', 'hR'],
  ['hipL', 'thL'], ['knL', 'caL'], ['ftL', 'ftL'], ['hipR', 'thR'], ['knR', 'caR'], ['ftR', 'ftR']];
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();

// ---------- shared geometry ----------
const G = {
  head: new THREE.SphereGeometry(0.13, 16, 12),
  neck: new THREE.CylinderGeometry(0.05, 0.06, 0.1, 8),
  chest: new THREE.CapsuleGeometry(0.17, 0.2, 4, 12),
  belly: new THREE.CapsuleGeometry(0.14, 0.1, 4, 12),
  pelvis: new THREE.CapsuleGeometry(0.15, 0.08, 4, 12),
  upperArm: new THREE.CapsuleGeometry(0.055, 0.22, 4, 8),
  foreArm: new THREE.CapsuleGeometry(0.047, 0.2, 4, 8),
  hand: new THREE.SphereGeometry(0.06, 10, 8),
  thigh: new THREE.CapsuleGeometry(0.08, 0.3, 4, 10),
  shin: new THREE.CapsuleGeometry(0.06, 0.32, 4, 8),
  foot: new THREE.BoxGeometry(0.1, 0.07, 0.24),
  joint: new THREE.SphereGeometry(0.06, 8, 6),
  band: new THREE.CylinderGeometry(0.135, 0.135, 0.045, 16, 1, true),
  plate: new THREE.BoxGeometry(0.1, 0.045, 0.02),
  eye: new THREE.SphereGeometry(0.018, 8, 6),
  hairM: new THREE.ConeGeometry(0.05, 0.16, 5),
  ponytail: new THREE.CapsuleGeometry(0.045, 0.22, 3, 6),
  sash: new THREE.CylinderGeometry(0.165, 0.165, 0.06, 16, 1, true),
  blade: new THREE.BoxGeometry(0.03, 0.9, 0.012),
  staff: new THREE.CylinderGeometry(0.025, 0.025, 1.9, 8), cap: new THREE.CylinderGeometry(0.032, 0.032, 0.08, 8),
  cleaver: new THREE.BoxGeometry(0.3, 1.25, 0.018), hole: new THREE.CylinderGeometry(0.05, 0.05, 0.03, 12),
  kunaiBlade: new THREE.ConeGeometry(0.035, 0.3, 4).rotateX(Math.PI), ring: new THREE.TorusGeometry(0.03, 0.008, 4, 10),
  hilt: new THREE.CylinderGeometry(0.022, 0.022, 0.2, 8),
  guard: new THREE.BoxGeometry(0.12, 0.02, 0.05),
  aura: new THREE.SphereGeometry(1, 16, 12),
  shadow: new THREE.CircleGeometry(0.5, 16),
};
const blackMat = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.5 });
const steelMat = new THREE.MeshStandardMaterial({ color: 0xd7dde3, metalness: 0.9, roughness: 0.25 });
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false });

// ---------- poses ----------
const JOINTS = ['hips', 'spine', 'chest', 'neck', 'head', 'shL', 'elL', 'shR', 'elR', 'hipL', 'knL', 'hipR', 'knR', 'ftL', 'ftR', 'wrR'];
function P(o = {}) { const p = {}; for (const j of JOINTS) p[j] = o[j] || [0, 0, 0]; p.lift = o.lift || 0; p.yaw = o.yaw || 0; p.flip = o.flip || 0; p.tilt = o.tilt || 0; p.fwd = o.fwd || 0; return p; }
// kung-fu fighting stance: lead hand out, rear fist at the chin, low wide base
const GUARD = { spine: [0.08, -0.32, 0], chest: [0, -0.08, 0], head: [0, 0.38, 0], shL: [-1.2, 0, 0.2], elL: [-1.15, 0, 0], shR: [-0.55, 0, -0.3], elR: [-2.25, 0, 0], hipL: [-0.5, 0, 0.14], knL: [0.62, 0, 0], ftL: [-0.1, 0, 0], hipR: [0.32, 0, -0.2], knR: [0.62, 0, 0], ftR: [-0.3, 0, 0], lift: -0.11 };
const SWORDGUARD = { ...GUARD, shR: [-0.9, 0.3, -0.2], elR: [-1.0, 0, 0], wrR: [-1.0, 0, 0], shL: [-0.8, 0, 0.3], elL: [-1.2, 0, 0] };
// blocks: crossed forearms in front of the face / sword held level across the body
const BLOCK = { ...GUARD, spine: [0.28, -0.1, 0], head: [0.3, 0.1, 0], shL: [-1.4, 0, -0.15], elL: [-1.95, 0, 0], shR: [-1.4, 0, 0.15], elR: [-1.95, 0, 0], hipL: [-0.55, 0, 0.22], knL: [0.85, 0, 0], hipR: [0.25, 0, -0.25], knR: [0.8, 0, 0], lift: -0.18 };
const SWORDBLOCK = { ...BLOCK, shR: [-1.55, 0.35, -0.25], elR: [-0.95, 0, 0], wrR: [0, 0, 1.55], shL: [-1.55, -0.3, 0.45], elL: [-0.95, 0, 0] };
const IDLE = P({ shL: [0.05, 0, 0.12], elL: [-0.25, 0, 0], shR: [0.05, 0, -0.12], elR: [-0.25, 0, 0], knL: [0.08, 0, 0], knR: [0.08, 0, 0], hipL: [-0.04, 0, 0.04], hipR: [-0.04, 0, -0.04] });
const POSES = { guard: P(GUARD), swordGuard: P(SWORDGUARD), block: P(BLOCK), swordBlock: P(SWORDBLOCK), idle: IDLE };

// attack clips. limbs active during [a0,a1] (fraction of dur). lunge = forward move speed during active
function clip(dur, keys, extra) { return { dur, keys: keys.map(([t, o]) => ({ t, p: P(o) })), ...extra }; }
const G2 = (o) => ({ ...GUARD, ...o });
const S2 = (o) => ({ ...SWORDGUARD, ...o });
const TAU = Math.PI * 2;
const TUCK = { knL: [2.1, 0, 0], knR: [2.1, 0, 0], hipL: [-1.9, 0, 0], hipR: [-1.9, 0, 0], shL: [-1.1, 0, 0.3], shR: [-1.1, 0, -0.3], elL: [-1.6, 0, 0], elR: [-1.6, 0, 0], spine: [0.7, 0, 0], head: [0.5, 0, 0] };
export const CLIPS = {
  // ---- 4 punches: jab, cross, spinning backfist, jumping uppercut ----
  jab: clip(0.34, [[0, G2({})], [0.1, G2({ shL: [-1.58, 0, 0.05], elL: [-0.05, 0, 0], spine: [0.08, -0.55, 0], head: [0, 0.5, 0], hipL: [-0.65, 0, 0.14], fwd: 0.08 })], [0.22, G2({ shL: [-1.52, 0, 0.05], elL: [-0.1, 0, 0], spine: [0.08, -0.55, 0] })], [0.34, G2({})]], { a: [0.08, 0.24], limbs: ['handL'], dmg: 0.8, lunge: 3, cancel: 0.2, snd: 'whoosh' }),
  cross: clip(0.4, [[0, G2({})], [0.13, G2({ shR: [-1.62, 0, -0.02], elR: [-0.04, 0, 0], spine: [0.12, 0.55, 0], head: [0, -0.3, 0], hipR: [0.45, 0, -0.1], knR: [0.3, 0, 0], ftR: [-0.6, 0, 0], fwd: 0.1 })], [0.26, G2({ shR: [-1.55, 0, -0.05], elR: [-0.1, 0, 0], spine: [0.1, 0.55, 0] })], [0.4, G2({})]], { a: [0.11, 0.27], limbs: ['handR'], dmg: 1.0, lunge: 3.5, cancel: 0.25, snd: 'whoosh' }),
  backfist: clip(0.56, [[0, G2({})], [0.14, G2({ yaw: Math.PI * 0.75, lift: -0.18, shR: [-0.6, 0, 0.6], elR: [-2.2, 0, 0], spine: [0.2, 0, 0] })], [0.3, G2({ yaw: Math.PI * 1.55, lift: -0.05, shR: [-0.15, 0, -1.55], elR: [-0.2, 0, 0], shL: [-0.3, 0, 0.9], spine: [0.05, 0, 0.15] })], [0.42, G2({ yaw: Math.PI * 1.9, shR: [-0.6, 0, -1.1], elR: [-0.6, 0, 0] })], [0.56, G2({ yaw: TAU })]], { a: [0.22, 0.42], limbs: ['handR'], dmg: 1.35, lunge: 2.5, cancel: 0.42, snd: 'whooshBig', knock: 3 }),
  uppercut: clip(0.62, [[0, G2({})], [0.14, G2({ shR: [0.3, 0, -0.2], elR: [-1.9, 0, 0], spine: [0.4, 0.25, 0], lift: -0.28, knL: [1.1, 0, 0], knR: [1.1, 0, 0], hipL: [-0.8, 0, 0], hipR: [-0.4, 0, 0] })], [0.3, G2({ shR: [-2.85, 0, -0.1], elR: [-0.5, 0, 0], spine: [-0.2, 0.35, 0], lift: 0.5, hipL: [-1.4, 0, 0], knL: [1.8, 0, 0], hipR: [0.2, 0, 0], knR: [0.4, 0, 0], ftR: [0.5, 0, 0] })], [0.44, G2({ shR: [-2.7, 0, -0.1], elR: [-0.6, 0, 0], lift: 0.3, hipL: [-0.9, 0, 0], knL: [1.2, 0, 0] })], [0.62, G2({})]], { a: [0.2, 0.4], limbs: ['handR'], dmg: 1.6, lunge: 2.5, cancel: 0.5, snd: 'whooshBig', launch: 6 }),
  // ---- 3 kicks: snap kick, tornado kick, flash (backflip) kick ----
  snapkick: clip(0.44, [[0, G2({})], [0.1, G2({ hipR: [-1.5, 0, 0], knR: [2.1, 0, 0], spine: [-0.15, 0, 0], shL: [-0.5, 0, 0.5], shR: [-0.3, 0, -0.6] })], [0.2, G2({ hipR: [-1.7, 0, 0], knR: [0.05, 0, 0], ftR: [0.7, 0, 0], spine: [-0.3, 0, 0], shL: [-0.4, 0, 0.6], shR: [-0.2, 0, -0.7], lift: 0.02 })], [0.32, G2({ hipR: [-1.3, 0, 0], knR: [1.6, 0, 0] })], [0.44, G2({})]], { a: [0.15, 0.3], limbs: ['footR'], dmg: 1.15, lunge: 3.5, cancel: 0.32, snd: 'whoosh', knock: 3 }),
  tornado: clip(0.8, [[0, G2({})], [0.14, G2({ lift: -0.25, yaw: -0.5, knL: [1.2, 0, 0], knR: [1.2, 0, 0], hipL: [-0.9, 0, 0], hipR: [-0.6, 0, 0], shL: [0.6, 0, 1.0], shR: [0.6, 0, -1.0] })], [0.32, G2({ lift: 0.5, yaw: Math.PI, hipL: [-1.6, 0, 0], knL: [2.0, 0, 0], hipR: [-0.6, 0, 0], knR: [1.4, 0, 0], shL: [-0.3, 0, 1.3], shR: [-0.3, 0, -1.3] })], [0.48, G2({ lift: 0.6, yaw: Math.PI * 1.55, hipR: [-0.35, 0, -1.65], knR: [0.05, 0, 0], ftR: [0.4, 0, 0], hipL: [-1.0, 0, 0.3], knL: [1.8, 0, 0], spine: [0.1, 0, 0.55], shL: [-0.2, 0, 1.4], shR: [0.2, 0, -0.9] })], [0.62, G2({ lift: 0.25, yaw: Math.PI * 1.9, hipR: [-0.6, 0, -1.0], knR: [0.9, 0, 0] })], [0.8, G2({ yaw: TAU })]], { a: [0.4, 0.62], limbs: ['footR', 'footL'], dmg: 1.6, lunge: 3.5, cancel: 0.62, snd: 'whooshBig', knock: 5 }),
  flashkick: clip(0.86, [[0, G2({})], [0.14, G2({ lift: -0.3, knL: [1.3, 0, 0], knR: [1.3, 0, 0], hipL: [-1.0, 0, 0], hipR: [-0.9, 0, 0], shL: [0.9, 0, 0.3], shR: [0.9, 0, -0.3], spine: [0.4, 0, 0] })], [0.32, G2({ flip: -Math.PI * 0.55, lift: 0.75, hipR: [-2.7, 0, 0], knR: [0.05, 0, 0], ftR: [0.6, 0, 0], hipL: [-0.3, 0, 0], knL: [1.3, 0, 0], shL: [-2.6, 0, 0.4], shR: [-2.6, 0, -0.4], spine: [-0.3, 0, 0] })], [0.5, G2({ flip: -Math.PI * 1.25, lift: 0.85, ...TUCK })], [0.68, G2({ flip: -Math.PI * 1.85, lift: 0.35, hipL: [-0.6, 0, 0], knL: [0.8, 0, 0], hipR: [-0.4, 0, 0], knR: [0.7, 0, 0] })], [0.86, G2({ flip: -TAU })]], { a: [0.24, 0.48], limbs: ['footR', 'footL'], dmg: 1.9, lunge: 1.5, cancel: 0.7, snd: 'whooshBig', launch: 8, knock: 3 }),
  // ---- air attacks ----
  divekick: clip(0.6, [[0, G2({ hipR: [-0.9, 0, 0], knR: [2.0, 0, 0], hipL: [-1.4, 0, 0], knL: [2.0, 0, 0], spine: [0.3, 0, 0], lift: 0.2 })], [0.12, G2({ hipR: [-1.0, 0, 0], knR: [0.05, 0, 0], ftR: [0.5, 0, 0], hipL: [0.4, 0, 0], knL: [1.6, 0, 0], spine: [-0.5, 0, 0], shL: [-2.4, 0, 0.5], shR: [0.4, 0, -0.6], lift: 0.2 })], [0.6, G2({ hipR: [-1.0, 0, 0], knR: [0.05, 0, 0], hipL: [0.4, 0, 0], knL: [1.6, 0, 0], spine: [-0.5, 0, 0], lift: 0.1 })]], { a: [0.1, 0.9], limbs: ['footR'], dmg: 1.5, lunge: 11, cancel: 0.9, snd: 'whooshBig', knock: 5, air: -7 }),
  axekick: clip(0.6, [[0, G2({})], [0.2, G2({ hipR: [-2.9, 0, -0.2], knR: [0.05, 0, 0], ftR: [0.4, 0, 0], spine: [-0.35, 0, 0], shL: [-1.0, 0, 0.8], shR: [-0.6, 0, -0.9] })], [0.36, G2({ hipR: [-0.5, 0, 0], knR: [0.05, 0, 0], spine: [0.35, 0, 0], lift: -0.1 })], [0.6, G2({})]], { a: [0.2, 0.42], limbs: ['footR'], dmg: 1.8, lunge: 3, cancel: 0.5, snd: 'whooshBig', knock: 2, air: -12 }),
  // ---- 4 sword ----
  slash1: clip(0.45, [[0, S2({})], [0.1, S2({ shR: [-1.8, 0, -1.2], elR: [-0.6, 0, 0], wrR: [-0.6, 0, 0], spine: [0, 0.6, 0] })], [0.26, S2({ shR: [-1.3, 0, 0.6], elR: [-0.2, 0, 0], wrR: [-1.3, 0, 0], spine: [0, -0.6, 0] })], [0.45, S2({})]], { a: [0.12, 0.28], limbs: ['sword'], dmg: 1.25, lunge: 3.5, cancel: 0.28, snd: 'slash' }),
  slash2: clip(0.62, [[0, S2({})], [0.14, S2({ yaw: Math.PI * 0.8, lift: -0.15, shR: [-1.3, 0, 0.7], elR: [-0.3, 0, 0], wrR: [-1.4, 0, 0] })], [0.34, S2({ yaw: Math.PI * 1.7, lift: 0.05, shR: [-1.5, 0, -1.5], elR: [-0.1, 0, 0], wrR: [-0.6, 0, 0], shL: [-0.2, 0, 1.2] })], [0.62, S2({ yaw: TAU })]], { a: [0.24, 0.46], limbs: ['sword'], dmg: 1.45, lunge: 3, cancel: 0.45, snd: 'slash', knock: 3 }),
  overhead: clip(0.66, [[0, S2({})], [0.2, S2({ lift: 0.45, shR: [-3.0, 0, -0.2], elR: [-0.5, 0, 0], wrR: [0.4, 0, 0], shL: [-3.0, 0, 0.2], elL: [-0.6, 0, 0], spine: [-0.25, 0, 0], hipL: [-1.3, 0, 0], knL: [1.9, 0, 0], hipR: [-0.4, 0, 0], knR: [1.2, 0, 0] })], [0.36, S2({ shR: [-1.1, 0, -0.1], elR: [0, 0, 0], wrR: [-1.0, 0, 0], shL: [-1.1, 0, 0.1], elL: [-0.2, 0, 0], spine: [0.45, 0, 0], lift: -0.2 })], [0.66, S2({})]], { a: [0.26, 0.42], limbs: ['sword'], dmg: 1.85, lunge: 3.5, cancel: 0.5, snd: 'slash', knock: 4 }),
  thrust: clip(0.52, [[0, S2({})], [0.14, S2({ shR: [-0.9, 0, -0.3], elR: [-1.8, 0, 0], wrR: [-1.5, 0, 0], spine: [0, 0.4, 0] })], [0.28, S2({ shR: [-1.55, 0, -0.05], elR: [0, 0, 0], wrR: [-1.55, 0, 0], spine: [0.2, 0.3, 0], hipR: [0.5, 0, 0], hipL: [-0.6, 0, 0], knL: [0.6, 0, 0], lift: -0.12 })], [0.52, S2({})]], { a: [0.16, 0.34], limbs: ['sword'], dmg: 1.5, lunge: 7, cancel: 0.38, snd: 'slash' }),
  // ---- specials ----
  spin: clip(0.9, [[0, G2({})], [0.15, G2({ lift: -0.25, knL: [1.2, 0, 0], knR: [1.2, 0, 0], hipL: [-0.8, 0, 0], hipR: [-0.6, 0, 0] })], [0.35, G2({ yaw: Math.PI, hipR: [0, 0, -1.5], hipL: [0, 0, 1.4], knR: [0.1, 0, 0], knL: [0.1, 0, 0], lift: 0.35, shL: [0, 0, 1.3], shR: [0, 0, -1.3] })], [0.6, G2({ yaw: TAU, hipR: [0, 0, -1.5], hipL: [0, 0, 1.4], lift: 0.3, shL: [0, 0, 1.3], shR: [0, 0, -1.3] })], [0.9, G2({ yaw: TAU })]], { a: [0.3, 0.7], limbs: ['footL', 'footR'], dmg: 1, lunge: 1, snd: 'whooshBig', knock: 5 }),
  lunge: clip(0.5, [[0, G2({ shR: [-1.6, 0, -0.1], elR: [0, 0, 0], spine: [0.4, 0.3, 0], lift: -0.15, hipL: [-0.9, 0, 0], knL: [0.9, 0, 0], hipR: [0.6, 0, 0] })], [0.5, G2({ shR: [-1.6, 0, -0.1], elR: [0, 0, 0], spine: [0.4, 0.3, 0], lift: -0.15 })]], { a: [0, 1], limbs: ['handR'], dmg: 1, lunge: 0 }),
  // Chidori: crouch and charge with the hand low, then launch body-first with the arm spearing out
  chidori: clip(1.6, [[0, G2({ shR: [0.55, 0, -0.35], elR: [-0.35, 0, 0], wrR: [0.3, 0, 0], shL: [-0.7, 0, 0.75], elL: [-1.3, 0, 0], spine: [0.5, 0.55, 0], head: [-0.2, -0.4, 0], lift: -0.32, hipL: [-1.1, 0, 0.1], knL: [1.4, 0, 0], hipR: [0.35, 0, -0.1], knR: [1.1, 0, 0] })], [0.3, G2({ shR: [0.7, 0, -0.4], elR: [-0.25, 0, 0], wrR: [0.3, 0, 0], shL: [-0.75, 0, 0.8], elL: [-1.35, 0, 0], spine: [0.6, 0.6, 0], head: [-0.3, -0.45, 0], lift: -0.4, hipL: [-1.25, 0, 0.1], knL: [1.6, 0, 0], hipR: [0.4, 0, -0.1], knR: [1.3, 0, 0] })], [0.4, G2({ shR: [-1.62, 0, -0.04], elR: [0, 0, 0], wrR: [0, 0, 0], shL: [0.95, 0, 0.55], elL: [-0.2, 0, 0], spine: [0.8, 0.12, 0], head: [-0.55, -0.1, 0], lift: 0.32, hipL: [-1.2, 0, 0], knL: [1.5, 0, 0], hipR: [0.75, 0, 0], knR: [0.5, 0, 0], ftR: [0.6, 0, 0] })], [1.6, G2({ shR: [-1.62, 0, -0.04], elR: [0, 0, 0], shL: [1.0, 0, 0.6], elL: [-0.15, 0, 0], spine: [0.8, 0.12, 0], head: [-0.55, -0.1, 0], lift: 0.3, hipL: [-1.1, 0, 0], knL: [1.4, 0, 0], hipR: [0.8, 0, 0], knR: [0.45, 0, 0], ftR: [0.6, 0, 0] })]], { a: [0, 1], limbs: ['handR'], dmg: 1, lunge: 0 }),
  flykick: clip(0.5, [[0, G2({ hipR: [-1.5, 0, 0], knR: [0, 0, 0], hipL: [0.3, 0, 0], knL: [1.8, 0, 0], spine: [-0.3, 0, 0], lift: 0.4 })], [0.5, G2({ hipR: [-1.5, 0, 0], knR: [0, 0, 0], hipL: [0.3, 0, 0], knL: [1.8, 0, 0], spine: [-0.3, 0, 0], lift: 0.4 })]], { a: [0, 1], limbs: ['footR'], dmg: 1, lunge: 0 }),
  palms: clip(0.9, [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8].map((t, i) => [t, G2(i % 2 ? { shL: [-1.55, 0, 0], elL: [0, 0, 0], spine: [0.15, -0.3, 0], lift: -0.2 } : { shR: [-1.55, 0, 0], elR: [0, 0, 0], spine: [0.15, 0.3, 0], lift: -0.2 })]).concat([[0.9, G2({})]]), { a: [0.05, 0.85], limbs: ['handL', 'handR'], dmg: 1, lunge: 2, multi: 0.1 }),
  // ninja tool throw
  throw: clip(0.34, [[0, G2({})], [0.09, G2({ shR: [-2.6, 0, -0.35], elR: [-1.4, 0, 0], spine: [0, 0.45, 0], head: [0, -0.2, 0] })], [0.17, G2({ shR: [-1.35, 0, -0.05], elR: [-0.05, 0, 0], spine: [0.15, -0.35, 0], head: [0, 0.3, 0], fwd: 0.06 })], [0.34, G2({})]]),
  // hand signs (0.6s)
  signs: clip(0.6, [[0, G2({})], [0.09, P({ shL: [-1.1, 0, -0.5], elL: [-1.5, 0, 0], shR: [-1.1, 0, 0.5], elR: [-1.5, 0, 0], spine: [0.1, 0, 0], lift: -0.06, knL: [0.3, 0, 0], knR: [0.3, 0, 0], hipL: [-0.2, 0, 0.1], hipR: [-0.1, 0, -0.1] })], [0.21, P({ shL: [-1.2, 0, -0.6], elL: [-1.8, 0, 0], shR: [-1.2, 0, 0.6], elR: [-1.8, 0, 0], spine: [0.1, 0, 0], lift: -0.06 })], [0.33, P({ shL: [-1.0, 0, -0.4], elL: [-1.4, 0, 0], shR: [-1.0, 0, 0.4], elR: [-1.4, 0, 0], spine: [0.12, 0, 0], lift: -0.06 })], [0.48, P({ shL: [-1.3, 0, -0.55], elL: [-1.9, 0, 0], shR: [-1.3, 0, 0.55], elR: [-1.9, 0, 0], spine: [0.05, 0, 0], lift: -0.06 })], [0.6, P({ shL: [-1.3, 0, -0.55], elL: [-1.9, 0, 0], shR: [-1.3, 0, 0.55], elR: [-1.9, 0, 0] })]]),
  cast: clip(0.3, [[0, P({ shR: [-1.55, 0, 0], elR: [0, 0, 0], shL: [-1.5, 0, 0.2], elL: [-0.3, 0, 0], spine: [0.05, 0.2, 0], hipL: [-0.5, 0, 0], knL: [0.6, 0, 0], hipR: [0.3, 0, 0], knR: [0.4, 0, 0], lift: -0.1 })], [0.3, G2({})]]),
  powerup: clip(0.8, [[0, G2({})], [0.25, P({ shL: [0.3, 0, 0.9], elL: [-1.6, 0, 0], shR: [0.3, 0, -0.9], elR: [-1.6, 0, 0], lift: -0.25, knL: [0.9, 0, 0], knR: [0.9, 0, 0], hipL: [-0.5, 0, 0.35], hipR: [-0.5, 0, -0.35], spine: [0.35, 0, 0] })], [0.6, P({ shL: [0, 0, 1.6], elL: [-0.3, 0, 0], shR: [0, 0, -1.6], elR: [-0.3, 0, 0], spine: [-0.3, 0, 0], head: [-0.3, 0, 0], lift: 0.05 })], [0.8, G2({})]]),
  // ---- defense / movement ----
  roll: clip(0.62, [[0, P({ lift: -0.3, spine: [0.6, 0, 0], knL: [1.5, 0, 0], knR: [1.5, 0, 0], hipL: [-1.4, 0, 0], hipR: [-1.4, 0, 0], shL: [-1, 0, 0.2], shR: [-1, 0, -0.2], elL: [-1.5, 0, 0], elR: [-1.5, 0, 0] })], [0.45, P({ flip: TAU, lift: -0.45, ...TUCK })], [0.62, P({ flip: TAU, ...GUARD })]]),
  backflip: clip(0.62, [[0, G2({ lift: -0.25, knL: [1.2, 0, 0], knR: [1.2, 0, 0], hipL: [-0.8, 0, 0], hipR: [-0.8, 0, 0], shL: [0.9, 0, 0.3], shR: [0.9, 0, -0.3] })], [0.18, P({ flip: -Math.PI * 0.5, lift: 0.55, shL: [-2.8, 0, 0.3], shR: [-2.8, 0, -0.3], spine: [-0.4, 0, 0], head: [-0.5, 0, 0], knL: [0.6, 0, 0], knR: [0.6, 0, 0] })], [0.36, P({ flip: -Math.PI * 1.3, lift: 0.65, ...TUCK })], [0.5, P({ flip: -Math.PI * 1.85, lift: 0.2, hipL: [-0.6, 0, 0], knL: [0.9, 0, 0], hipR: [-0.6, 0, 0], knR: [0.9, 0, 0] })], [0.62, G2({ flip: -TAU })]]),
  cartL: clip(0.62, [[0, G2({ lift: -0.15 })], [0.2, P({ tilt: Math.PI * 0.6, lift: 0.35, shL: [0, 0, 2.6], shR: [0, 0, -2.6], hipL: [0, 0, 0.9], hipR: [0, 0, -0.9] })], [0.4, P({ tilt: Math.PI * 1.4, lift: 0.4, shL: [0, 0, 2.6], shR: [0, 0, -2.6], hipL: [0, 0, 0.9], hipR: [0, 0, -0.9] })], [0.62, G2({ tilt: TAU })]]),
  cartR: clip(0.62, [[0, G2({ lift: -0.15 })], [0.2, P({ tilt: -Math.PI * 0.6, lift: 0.35, shL: [0, 0, 2.6], shR: [0, 0, -2.6], hipL: [0, 0, 0.9], hipR: [0, 0, -0.9] })], [0.4, P({ tilt: -Math.PI * 1.4, lift: 0.4, shL: [0, 0, 2.6], shR: [0, 0, -2.6], hipL: [0, 0, 0.9], hipR: [0, 0, -0.9] })], [0.62, G2({ tilt: -TAU })]]),
  dash: clip(0.32, [[0, P({ spine: [0.6, 0, 0], shL: [1.0, 0, 0.3], shR: [1.0, 0, -0.3], hipL: [-0.6, 0, 0], knL: [0.9, 0, 0], hipR: [0.5, 0, 0], knR: [0.6, 0, 0], lift: -0.15 })], [0.32, P(GUARD)]]),
  blockHit: clip(0.26, [[0, P({ ...BLOCK, spine: [0.05, -0.1, 0], head: [0.05, 0.1, 0], lift: -0.24, knL: [1.0, 0, 0], knR: [0.95, 0, 0] })], [0.26, P(BLOCK)]]),
  swordBlockHit: clip(0.26, [[0, P({ ...SWORDBLOCK, spine: [0.05, -0.1, 0], lift: -0.24 })], [0.26, P(SWORDBLOCK)]]),
  stagger: clip(0.9, [[0, P({ spine: [-0.45, 0.2, 0], head: [-0.4, 0, 0], shL: [0.6, 0, 1.2], elL: [-0.4, 0, 0], shR: [0.4, 0, -1.4], elR: [-0.3, 0, 0], hipL: [0.3, 0, 0], knL: [0.3, 0, 0], hipR: [-0.5, 0, 0], knR: [0.7, 0, 0], lift: -0.05 })], [0.3, P({ spine: [-0.3, -0.25, 0.1], head: [-0.2, 0, 0], shL: [0.2, 0, 1.5], shR: [0.8, 0, -1.0], hipL: [-0.6, 0, 0], knL: [0.9, 0, 0], hipR: [0.4, 0, 0], knR: [0.4, 0, 0], lift: -0.12 })], [0.6, P({ spine: [0.25, 0.1, 0], head: [0.3, 0, 0], shL: [0.4, 0, 0.5], shR: [0.4, 0, -0.5], knL: [0.7, 0, 0], knR: [0.7, 0, 0], hipL: [-0.4, 0, 0], hipR: [-0.3, 0, 0], lift: -0.15 })], [0.9, P(GUARD)]]),
  hit: clip(0.38, [[0, P({ spine: [-0.4, 0, 0.1], head: [-0.4, 0, 0], shL: [0.3, 0, 0.6], shR: [0.3, 0, -0.6], lift: -0.05 })], [0.38, P(GUARD)]]),
  hitHead: clip(0.42, [[0, P({ spine: [-0.5, 0.3, 0], head: [-0.7, 0.4, 0], shL: [0.4, 0, 0.8], shR: [0.4, 0, -0.8] })], [0.42, P(GUARD)]]),
  ko: clip(1.0, [[0, P({ spine: [-0.5, 0, 0], head: [-0.5, 0, 0] })], [0.5, P({ flip: -Math.PI / 2, lift: -0.8, shL: [-2.8, 0, 0.3], shR: [-2.8, 0, -0.3], knL: [0.3, 0, 0], knR: [0.5, 0, 0] })], [1.0, P({ flip: -Math.PI / 2, lift: -0.85, shL: [-2.8, 0, 0.5], shR: [-2.8, 0, -0.5], knL: [0.3, 0, 0], knR: [0.5, 0, 0] })]]),
  stunned: clip(1.2, [[0, P({ spine: [0.3, 0, 0], head: [0.5, 0, 0], shL: [0.1, 0, 0.2], shR: [0.1, 0, -0.2], knL: [0.3, 0, 0], knR: [0.3, 0, 0], lift: -0.05 })], [0.6, P({ spine: [0.3, 0.2, 0.1], head: [0.5, 0.3, 0], shL: [0.1, 0, 0.2], shR: [0.1, 0, -0.2], knL: [0.3, 0, 0], knR: [0.3, 0, 0], lift: -0.05 })], [1.2, P({ spine: [0.3, 0, 0], head: [0.5, 0, 0], shL: [0.1, 0, 0.2], shR: [0.1, 0, -0.2], knL: [0.3, 0, 0], knR: [0.3, 0, 0], lift: -0.05 })]], { loop: true }),
  win: clip(1.2, [[0, P(GUARD)], [0.4, P({ shR: [-3.0, 0, -0.2], elR: [-0.3, 0, 0], shL: [0.2, 0, 0.3], spine: [-0.1, 0, 0] })], [1.2, P({ shR: [-3.0, 0, -0.2], elR: [-0.3, 0, 0], shL: [0.2, 0, 0.3], spine: [-0.1, 0, 0] })]]),
};
export const PUNCHES = ['jab', 'cross', 'backfist', 'uppercut'];
export const KICKS = ['snapkick', 'tornado', 'flashkick'];
export const SWORDS = ['slash1', 'slash2', 'overhead', 'thrust'];
const MELEE = new Set([...PUNCHES, ...KICKS, ...SWORDS, 'spin', 'lunge', 'flykick', 'palms', 'divekick', 'axekick']);

const smooth = t => t * t * (3 - 2 * t);
const BUSY = new Set(['attack', 'roll', 'dash', 'hit', 'cast', 'signs', 'stun', 'ko', 'lunge', 'powerup', 'throw', 'blockstun', 'stagger']);
export const PARRY_WINDOW = 0.22;
function wrapA(x) { x = (x + Math.PI) % TAU; if (x < 0) x += TAU; return x - Math.PI; }
function wrapPose(p) { p.yaw = wrapA(p.yaw); p.flip = wrapA(p.flip); p.tilt = wrapA(p.tilt); return p; }
// buff -> rim glow color (first match wins)
const BUFF_RIM = [['sage', 0xff2a10], ['cloak', 0xff8a00], ['gates', 0x30ff60], ['susanoo', 0x9a5cff], ['will', 0xffa020], ['heal', 0x40ff90], ['sharingan', 0xff1a1a], ['byakugan', 0xc8bcff]];
// soft round glow texture shared by sprites
export const GLOW_TEX = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t; })();
// adds a view-angle rim glow (fresnel) to a standard material; color comes from a per-fighter uniform
export function addRim(mat, uni) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.rimColor = uni;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 rimColor;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float rimF = 1.0 - abs(dot(normal, normalize(vViewPosition))); totalEmissiveRadiance += rimColor * pow(rimF, 2.2); }');
  };
  mat.customProgramCacheKey = () => 'nf-rim';
}
function sampleClip(c, t, out) {
  const k = c.keys;
  if (t <= k[0].t) return copyPose(k[0].p, out);
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i].t) { const a = k[i - 1], b = k[i]; return lerpPose(a.p, b.p, smooth((t - a.t) / (b.t - a.t)), out); }
  }
  return copyPose(k[k.length - 1].p, out);
}
function copyPose(a, out) { for (const j of JOINTS) { const o = out[j], s = a[j]; o[0] = s[0]; o[1] = s[1]; o[2] = s[2]; } out.lift = a.lift; out.yaw = a.yaw; out.flip = a.flip; out.tilt = a.tilt; out.fwd = a.fwd; return out; }
function lerpPose(a, b, t, out) {
  for (const j of JOINTS) { const o = out[j], x = a[j], y = b[j]; o[0] = x[0] + (y[0] - x[0]) * t; o[1] = x[1] + (y[1] - x[1]) * t; o[2] = x[2] + (y[2] - x[2]) * t; }
  out.lift = a.lift + (b.lift - a.lift) * t; out.yaw = a.yaw + (b.yaw - a.yaw) * t; out.flip = a.flip + (b.flip - a.flip) * t; out.tilt = a.tilt + (b.tilt - a.tilt) * t; out.fwd = a.fwd + (b.fwd - a.fwd) * t; return out;
}

// hurt boxes: location -> damage multiplier
export const HURT_MULT = { head: 1.5, body: 1.0, arms: 0.7, upperLegs: 0.9, lowerLegs: 0.8 };

// ---------- Fighter ----------
let FID = 0;
export class Fighter {
  constructor(scene, ch, isPlayer) {
    this.id = FID++;
    this.ch = ch; this.isPlayer = isPlayer;
    this.scene = scene;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.vel = new THREE.Vector3();
    this.yaw = 0; this.onGround = true;
    this.pose = P(); this.blend = P(); this.prevPose = P(); this.blendT = 1;
    this.state = 'idle'; this.clip = null; this.ct = 0; this.combo = 0; this.queued = null;
    this.hitThisSwing = new Set(); this.multiTimer = 0;
    this.invuln = 0; this.blocking = false; this.sprinting = false;
    this.buffs = {}; this.fx = {}; this.runPhase = 0; this.moveAmt = 0;
    this.castInfo = null; this.lungeInfo = null;
    this.hitstop = 0; this.koDone = false;
    this.weapon = ch.weapon || 'fist';
    this._tmp = new THREE.Vector3();
    this.computeStats();
    this.build();
  }
  rating(s) { return (this.ch.stats[s] || 0) / 10; }
  computeStats() {
    const ch = this.ch, race = RACES[ch.race], body = BODIES[ch.body];
    let hp = (120 + ch.stats.tai * 0.9) * body.hp * (race.buffs.hp || 1);
    let ck = (60 + ch.stats.chakra * 1.3) * (race.buffs.chakra || 1);
    if ((ch.owned || []).includes('cyb_wood')) ck *= 0.85;
    this.maxHp = Math.round(hp); this.hp = this.maxHp;
    this.maxChakra = Math.round(ck); this.chakra = this.maxChakra;
    this.maxStamina = 100; this.stamina = 100; this.staminaDelay = 0;
    this.speed = 6.2 * body.speed;
  }
  build() {
    const ch = this.ch;
    const skin = ch.gender === 'female' ? 0xd9d6d0 : 0xc9ccd1;
    this.mat = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.38, metalness: 0.15 });
    this.jointMat = new THREE.MeshStandardMaterial({ color: 0x6f747c, roughness: 0.45, metalness: 0.3 });
    this.clanMat = new THREE.MeshStandardMaterial({ color: RACES[ch.race].color, roughness: 0.6 });
    this.mat.envMapIntensity = 0.7; this.jointMat.envMapIntensity = 0.7; this.clanMat.envMapIntensity = 0.5;
    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0x222222 });
    const mats = [this.mat, this.jointMat, this.clanMat];
    this.allMats = mats;
    this.rim = { value: new THREE.Color(0, 0, 0) };
    for (const mm of mats) addRim(mm, this.rim);
    this.eyeGlows = [];
    const fem = ch.gender === 'female';
    const bs = BODIES[ch.body].scale;
    const m = (geo, mat, parent, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
      const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.scale.set(sx, sy, sz);
      o.castShadow = true; parent.add(o); return o;
    };
    const g = (parent, x = 0, y = 0, z = 0) => { const o = new THREE.Group(); o.position.set(x, y, z); parent.add(o); return o; };
    const J = this.j = {};
    const body = this.body = g(this.root); // roll/flip pivot
    body.position.y = 0;
    J.flip = g(body, 0, 0.55, 0);
    J.hips = g(J.flip, 0, 0.4, 0);
    const hipW = fem ? 1.12 : 1.0, shW = fem ? 0.88 : 1.08;
    m(G.pelvis, this.mat, J.hips, 0, 0, 0, bs[0] * hipW, 1, bs[2] * 0.9);
    m(G.sash, this.clanMat, J.hips, 0, 0.08, 0, bs[0] * hipW, 1, bs[2] * 0.85);
    J.spine = g(J.hips, 0, 0.1, 0);
    m(G.belly, this.mat, J.spine, 0, 0.1, 0, bs[0] * 0.95, 1, bs[2] * 0.85);
    J.chest = g(J.spine, 0, 0.22, 0);
    m(G.chest, this.mat, J.chest, 0, 0.12, 0, bs[0] * shW, 1, bs[2] * (fem ? 0.82 : 0.8));
    J.neck = g(J.chest, 0, 0.32, 0);
    m(G.neck, this.jointMat, J.neck, 0, 0.03, 0);
    J.head = g(J.neck, 0, 0.1, 0);
    m(G.head, this.mat, J.head, 0, 0.1, 0, 0.95, 1.08, 1.02);
    m(G.band, this.clanMat, J.head, 0, 0.15, 0, 1.02, 1, 1.05);
    m(G.plate, steelMat, J.head, 0, 0.15, 0.137);
    this.eyes = [m(G.eye, this.eyeMat, J.head, 0.045, 0.1, 0.12), m(G.eye, this.eyeMat, J.head, -0.045, 0.1, 0.12)];
    this.eyes.forEach(e => e.castShadow = false);
    const eg = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_TEX, color: 0xff0000, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    eg.position.set(0, 0.1, 0.14); eg.visible = false; J.head.add(eg); this.eyeGlows.push(eg);
    if (fem) {
      const pt = m(G.ponytail, blackMat, J.head, 0, 0.16, -0.15); pt.rotation.x = 0.6;
      m(G.head, blackMat, J.head, 0, 0.14, -0.02, 1.0, 0.85, 1.0).scale.set(1.0, 0.82, 1.02);
    } else {
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 1.4 - Math.PI * 0.2;
        const h = m(G.hairM, blackMat, J.head, Math.cos(a) * 0.08, 0.22, -Math.sin(a) * 0.07 - 0.03);
        h.rotation.set(-0.5 - Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.6);
      }
    }
    const shX = 0.21 * bs[0] * shW;
    const arm = (side) => {
      const s = side === 'L' ? 1 : -1;
      const sh = J['sh' + side] = g(J.chest, s * shX, 0.24, 0);
      m(G.joint, this.jointMat, sh, 0, 0, 0, bs[0], bs[0], bs[0]);
      m(G.upperArm, this.mat, sh, 0, -0.15, 0, bs[0], 1, bs[0]);
      const el = J['el' + side] = g(sh, 0, -0.31, 0);
      m(G.foreArm, this.mat, el, 0, -0.14, 0, bs[0], 1, bs[0]);
      const hand = g(el, 0, -0.3, 0);
      m(G.hand, this.jointMat, hand, 0, 0, 0, 1, 1.1, 0.9);
      return { sh, el, hand };
    };
    const aL = arm('L'), aR = arm('R');
    J.wrR = g(aR.hand, 0, 0, 0);
    // sword
    this.sword = g(J.wrR, 0, 0, 0);
    this.sword.rotation.x = Math.PI / 2;
    m(G.hilt, blackMat, this.sword, 0, 0, 0);
    m(G.guard, blackMat, this.sword, 0, -0.1, 0);
    const blade = m(G.blade, steelMat, this.sword, 0, -0.56, 0);
    this.sword.rotation.set(-Math.PI / 2, 0, 0);
    // more melee weapons share the sword's hand mount
    const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.7 });
    this.staff = g(J.wrR, 0, 0, 0); this.staff.rotation.set(-Math.PI / 2, 0, 0);
    m(G.staff, wood, this.staff, 0, -0.45, 0); m(G.cap, steelMat, this.staff, 0, -1.4, 0); m(G.cap, steelMat, this.staff, 0, 0.5, 0);
    this.cleaver = g(J.wrR, 0, 0, 0); this.cleaver.rotation.set(-Math.PI / 2, 0, 0);
    m(G.hilt, blackMat, this.cleaver, 0, 0.05, 0).scale.set(1.3, 1.5, 1.3);
    m(G.cleaver, steelMat, this.cleaver, 0.06, -0.78, 0); const hole = m(G.hole, blackMat, this.cleaver, 0.12, -1.2, 0); hole.rotation.x = Math.PI / 2;
    this.kunaiR = g(J.wrR, 0, 0, 0); this.kunaiR.rotation.set(-Math.PI / 2, 0, 0);
    m(G.kunaiBlade, steelMat, this.kunaiR, 0, -0.2, 0); m(G.ring, blackMat, this.kunaiR, 0, 0.08, 0);
    this.kunaiL = g(aL.hand, 0, 0, 0); this.kunaiL.rotation.set(-Math.PI / 2, 0, 0);
    m(G.kunaiBlade, steelMat, this.kunaiL, 0, -0.2, 0); m(G.ring, blackMat, this.kunaiL, 0, 0.08, 0);
    this.weaponModels = { sword: [this.sword], staff: [this.staff], cleaver: [this.cleaver], kunai: [this.kunaiR, this.kunaiL] };
    for (const k in this.weaponModels) for (const o of this.weaponModels[k]) o.visible = this.weapon === k;
    const leg = (side) => {
      const s = side === 'L' ? 1 : -1;
      const hip = J['hip' + side] = g(J.hips, s * 0.1 * bs[0] * hipW, -0.04, 0);
      m(G.thigh, this.mat, hip, 0, -0.22, 0, bs[0], 1, bs[2]);
      const kn = J['kn' + side] = g(hip, 0, -0.45, 0);
      m(G.joint, this.jointMat, kn, 0, 0, 0, 0.9, 0.9, 0.9);
      m(G.shin, this.mat, kn, 0, -0.22, 0, bs[0], 1, bs[2]);
      const ft = J['ft' + side] = g(kn, 0, -0.45, 0);
      m(G.foot, this.jointMat, ft, 0, -0.02, 0.05);
      return { hip, kn, ft };
    };
    const lL = leg('L'), lR = leg('R');
    // hit markers
    const mk = (parent, x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); return o; };
    const r = (bs[0] + bs[2]) / 2;
    this.hurt = [
      { loc: 'head', o: mk(J.head, 0, 0.1, 0), r: 0.16 },
      { loc: 'body', o: mk(J.chest, 0, 0.12, 0), r: 0.24 * r },
      { loc: 'body', o: mk(J.spine, 0, 0.08, 0), r: 0.2 * r },
      { loc: 'body', o: mk(J.hips, 0, 0, 0), r: 0.2 * r },
      { loc: 'arms', o: mk(aL.sh, 0, -0.15, 0), r: 0.09 }, { loc: 'arms', o: mk(aR.sh, 0, -0.15, 0), r: 0.09 },
      { loc: 'arms', o: mk(aL.el, 0, -0.14, 0), r: 0.08 }, { loc: 'arms', o: mk(aR.el, 0, -0.14, 0), r: 0.08 },
      { loc: 'upperLegs', o: mk(lL.hip, 0, -0.22, 0), r: 0.12 * r }, { loc: 'upperLegs', o: mk(lR.hip, 0, -0.22, 0), r: 0.12 * r },
      { loc: 'lowerLegs', o: mk(lL.kn, 0, -0.22, 0), r: 0.09 }, { loc: 'lowerLegs', o: mk(lR.kn, 0, -0.22, 0), r: 0.09 },
    ];
    this.atk = {
      handL: [{ o: aL.hand, r: 0.16 }], handR: [{ o: aR.hand, r: 0.16 }],
      footL: [{ o: lL.ft, r: 0.18 }], footR: [{ o: lR.ft, r: 0.18 }],
      sword: [0.1, 0.3, 0.5, 0.7, 0.9].map(d => ({ o: mk(this.sword, 0, -0.1 - d * 0.85, 0), r: 0.09 })).concat([{ o: aR.hand, r: 0.1 }]),
      staff: [-1.38, -1.1, -0.8, -0.5, -0.2, 0.2, 0.45].map(y => ({ o: mk(this.staff, 0, y, 0), r: 0.14 })),
      cleaver: [0.15, 0.4, 0.65, 0.9, 1.15].map(d => ({ o: mk(this.cleaver, 0.06, -d, 0), r: 0.16 })),
      kunaiR: [{ o: mk(this.kunaiR, 0, -0.28, 0), r: 0.1 }, { o: aR.hand, r: 0.15 }],
      kunaiL: [{ o: mk(this.kunaiL, 0, -0.28, 0), r: 0.1 }, { o: aL.hand, r: 0.15 }],
    };
    this.handR = aR.hand; this.handL = aL.hand;
    for (const h of this.hurt) h.w = new THREE.Vector3();
    for (const k in this.atk) for (const h of this.atk[k]) h.w = new THREE.Vector3();
    // aura (sage / powerups)
    this.auraMat = new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide });
    this.aura = new THREE.Mesh(G.aura, this.auraMat); this.aura.scale.set(0.55, 1.05, 0.55); this.aura.position.y = 0.95;
    this.aura.visible = false; this.root.add(this.aura);
    this.susanooMat = new THREE.MeshBasicMaterial({ color: 0x8a4dff, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending });
    this.susanoo = new THREE.Mesh(G.aura, this.susanooMat); this.susanoo.scale.set(1.0, 1.6, 1.0); this.susanoo.position.y = 1.3;
    this.susanoo.visible = false; this.root.add(this.susanoo);
    // blob shadow (cheap, when real shadows off)
    this.blob = new THREE.Mesh(G.shadow, shadowMat); this.blob.rotation.x = -Math.PI / 2; this.blob.position.y = 0.02;
    this.scene.add(this.blob);
    this.root.scale.setScalar(1.0);
    this.skinId = this.ch.skin && SKINS[this.ch.skin] ? this.ch.skin : (SKINS[defaultSkin(this.ch)] ? defaultSkin(this.ch) : Object.keys(SKINS)[0]);
    if (useManny && this.skinId && SKINS[this.skinId]) this.buildManny();
    if (useMocap && mocapReady()) this.mocap = new MocapRig(this);
  }
  setWeapon(w) { if (!WEAPONS[w]) w = 'fist'; this.weapon = w; for (const k in this.weaponModels) for (const o of this.weaponModels[k]) o.visible = w === k; }
  get wdef() { return WEAPONS[this.weapon] || WEAPONS.fist; }
  get bladed() { return this.wdef.block === 'sword'; }
  // chakra cost multiplier: Sage / Tailed Beast / Byakugan / Sharingan and a high chakra stat make everything cheaper
  chakraMult() {
    let m = 1;
    if (this.hasBuff('sage')) m *= 0.7;
    if (this.hasBuff('cloak')) m *= 0.6;
    if (this.hasBuff('byakugan')) m *= 0.8;
    if (this.hasBuff('sharingan')) m *= 0.8;
    return m * (1 - Math.min(0.4, (this.ch.stats.chakra || 0) / 250));
  }
  meleeCost() { return Math.max(1, Math.round(MELEE_CHAKRA * this.chakraMult())); }
  buildManny() {
    const skin = SKINS[this.skinId], def = skin.def;
    const inst = SkeletonUtils.clone(skin.template);
    this.root.add(inst); this.manny = inst;
    const fem = this.ch.gender === 'female';
    // hide the simple mannequin's meshes (except the sword); its joints still animate and carry the hitboxes
    const keep = new Set(Object.values(this.weaponModels).flat());
    this.j.flip.traverse(o => { if (o.isMesh) { let p = o, inW = false; while (p) { if (keep.has(p)) { inW = true; break; } p = p.parent; } if (!inW) o.visible = false; } });
    this.mannyMats = [];
    inst.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); addRim(o.material, this.rim); this.mannyMats.push(o.material); } });
    this.allMats = [...this.allMats, ...this.mannyMats];
    const raw = boneMap(inst), R = RIGS[def.rig];
    const B = this.bones = {}; for (const k in R) B[k] = raw[R[k]];
    const J = this.j;
    // gear that follows Manny's bones: headband + eyes (+ ponytail), clan sash, sword
    const headGear = new THREE.Group(), sashG = new THREE.Group(), swordG = new THREE.Group(), leftG = new THREE.Group();
    this.root.add(headGear, sashG, swordG, leftG);
    const mk = (geo, mat, parent, x, y, z, sx = 1, sy = 1, sz = 1) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; parent.add(o); return o; };
    if (def.band !== false) { mk(G.band, this.clanMat, headGear, 0, 0.115, 0.012, 0.82, 1, 0.9); mk(G.plate, steelMat, headGear, 0, 0.115, 0.122, 0.9, 1, 1); }
    if (def.eyes) for (const x of [0.034, -0.034]) mk(G.eye, this.eyeMat, headGear, x, 0.075, 0.098, 0.8, 0.8, 0.8).castShadow = false;
    if (fem && !def.hair) { const pt = mk(G.ponytail, blackMat, headGear, 0, 0.13, -0.11); pt.rotation.x = 0.55; }
    const eg = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_TEX, color: 0xff0000, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    eg.position.set(0, 0.075, 0.11); eg.visible = false; headGear.add(eg); this.eyeGlows = [eg];
    mk(G.sash, this.clanMat, sashG, 0, 0.06, 0, 0.98, 1, 0.82);
    swordG.add(this.sword, this.staff, this.cleaver, this.kunaiR); leftG.add(this.kunaiL);
    this.followers = [
      { obj: headGear, joint: J.head, bone: B.head },
      { obj: sashG, joint: J.hips, bone: B.pelvis },
      { obj: swordG, joint: J.wrR, bone: B.hR, keepJointRot: true },
      { obj: leftG, joint: this.handL, bone: B.hL, keepJointRot: true },
    ];
    this.calibrateManny();
  }
  // Line the rig up with Manny's bind pose (A-pose), then remember each bone's offset from its rig joint.
  calibrateManny() {
    const J = this.j, B = this.bones, root = this.root;
    const keepPos = root.position.clone(), keepYaw = root.rotation.y;
    root.position.set(0, 0, 0); root.rotation.set(0, 0, 0);
    for (const j of JOINTS) J[j].rotation.set(0, 0, 0);
    J.flip.rotation.set(0, 0, 0); J.flip.position.set(0, 0.55, 0);
    root.updateMatrixWorld(true);
    const segs = [[J.shL, J.elL, B.uaL, B.faL], [J.elL, this.handL, B.faL, B.hL], [J.shR, J.elR, B.uaR, B.faR], [J.elR, this.handR, B.faR, B.hR],
      [J.hipL, J.knL, B.thL, B.caL], [J.knL, J.ftL, B.caL, B.ftL], [J.hipR, J.knR, B.thR, B.caR], [J.knR, J.ftR, B.caR, B.ftR]];
    for (const [ja, jb, ba, bb] of segs) {
      const dMy = jb.getWorldPosition(_v1).sub(ja.getWorldPosition(_v2)).normalize();
      const dB = bb.getWorldPosition(_v3).sub(ba.getWorldPosition(_v2)).normalize();
      const swing = _q1.setFromUnitVectors(dMy, dB);
      const world = ja.getWorldQuaternion(_q2).premultiply(swing);
      ja.quaternion.copy(ja.parent.getWorldQuaternion(_q3).invert().multiply(world));
      ja.updateMatrixWorld(true);
    }
    root.updateMatrixWorld(true);
    this.rt = RETARGET.map(([j, b]) => {
      const joint = J[j], bone = B[b];
      const qj = joint.getWorldQuaternion(new THREE.Quaternion()), qb = bone.getWorldQuaternion(new THREE.Quaternion());
      return { joint, bone, off: qj.clone().invert().multiply(qb) };
    });
    // pelvis position relative to the rig hips (in hip space)
    const hq = J.hips.getWorldQuaternion(new THREE.Quaternion());
    this.pelvisOff = B.pelvis.getWorldPosition(new THREE.Vector3()).sub(J.hips.getWorldPosition(new THREE.Vector3())).applyQuaternion(hq.invert());
    for (const f of this.followers) {
      const qb = f.bone.getWorldQuaternion(new THREE.Quaternion()), qj = f.joint.getWorldQuaternion(new THREE.Quaternion());
      f.qOff = qb.clone().invert().multiply(qj);
      // hand: keep the sword where the rig's hand is relative to Manny's wrist
      f.pOff = f.keepJointRot ? f.joint.getWorldPosition(new THREE.Vector3()).sub(f.bone.getWorldPosition(new THREE.Vector3())).applyQuaternion(qb.clone().invert()).multiplyScalar(0.6) : new THREE.Vector3();
    }
    root.position.copy(keepPos); root.rotation.set(0, keepYaw, 0);
  }
  // copy the rig's pose onto Manny's bones
  driveManny() {
    // fast path: rotations are chained by hand instead of re-walking the bone matrices for every bone
    const root = this.root, J = this.j;
    root.updateMatrix(); root.matrixWorld.copy(root.matrix);
    J.flip.updateMatrixWorld(true);
    const cache = this._wq || (this._wq = new Map()); cache.clear();
    const inst = this.manny;
    inst.updateWorldMatrix(false, false);
    const qi = this._qi || (this._qi = new THREE.Quaternion()); inst.matrixWorld.decompose(_v1, qi, _v2); cache.set(inst, qi);
    const pool = this._qp || (this._qp = Array.from({ length: 48 }, () => new THREE.Quaternion())); let pi = 0;
    const wq = (o) => { let q = cache.get(o); if (q) return q; q = pool[pi++].copy(wq(o.parent)).multiply(o.quaternion); cache.set(o, q); return q; };
    for (const r of this.rt) {
      const target = pool[pi++].setFromRotationMatrix(r.joint.matrixWorld).multiply(r.off);
      r.bone.quaternion.copy(_q2.copy(wq(r.bone.parent)).invert().multiply(target));
      cache.set(r.bone, target);
      if (r.bone === this.bones.pelvis) {
        _q3.setFromRotationMatrix(J.hips.matrixWorld);
        const wp = _v1.setFromMatrixPosition(J.hips.matrixWorld).add(_v2.copy(this.pelvisOff).applyQuaternion(_q3));
        r.bone.parent.updateWorldMatrix(true, false);
        r.bone.position.copy(r.bone.parent.worldToLocal(wp));
      }
    }
    inst.updateMatrixWorld(true);
    const rq = _q3.copy(root.quaternion).invert();
    for (const f of this.followers) {
      f.bone.matrixWorld.decompose(_v1, _q1, _v3);
      _v1.add(_v2.copy(f.pOff).applyQuaternion(_q1));
      f.obj.position.copy(root.worldToLocal(_v1));
      f.obj.quaternion.copy(rq).multiply(_q1).multiply(f.qOff);
    }
  }
  dispose() { this.scene.remove(this.root); this.scene.remove(this.blob); for (const m of [...this.allMats, this.eyeMat, this.auraMat, this.susanooMat]) m.dispose(); if (this.manny) this.manny.traverse(o => { if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose(); }); if (this.mocap) this.mocap.dispose(); }

  get pos() { return this.root.position; }
  get busy() { return BUSY.has(this.state); }
  get canAct() { return !this.busy || (this.state === 'attack' && this.clip && this.ct >= this.clip.dur * (this.clip.cancel || 1) / this.clip.dur * 1); }
  fwd(out = this._tmp) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  hasBuff(b) { return (this.buffs[b] || 0) > 0; }
  dmgMult() {
    let m = BODIES[this.ch.body].dmg;
    if (this.hasBuff('sage')) m *= 1.3;
    if (this.hasBuff('gates')) m *= 1.5;
    if (this.hasBuff('cloak')) m *= 1.35;
    if (this.hasBuff('will')) m *= 1.2;
    if (this.hasBuff('sharingan') && (this.ch.dojutsu?.sharingan || 0) >= 3) m *= 1.1;
    return m;
  }
  speedMult() {
    let m = 1;
    if (this.hasBuff('gates')) m *= 1.4;
    if (this.hasBuff('cloak')) m *= 1.25;
    if (this.hasBuff('sage') && this.ch.owned?.includes('snakesage')) m *= 1.15;
    if (this.fx.slow > 0) m *= 0.5;
    return m;
  }
  stunned() { return this.fx.stun > 0 || this.fx.bind > 0 || this.fx.sleep > 0; }

  play(name, state, opts = {}) {
    wrapPose(copyPose(this.pose, this.prevPose)); this.blendT = 0;
    this.clip = CLIPS[name]; this.clipName = name; this.ct = 0; this.state = state; this.clipSpeed = 1; this.clipWeapon = false;
    this.hitThisSwing.clear(); this.multiTimer = 0;
    if (opts.dmg) this.clipDmg = opts.dmg; else this.clipDmg = null;
  }
  useStamina(n) { if (this.stamina < 1) return false; this.stamina -= n; this.staminaDelay = 0.7; return true; }

  // ---- actions (shared by player and AI) ----
  tryMelee(kind, game) {
    if (this.stunned() || this.state === 'ko') return false;
    if (this.state === 'attack') {
      if (this.ct > this.clip.dur * 0.35) this.queued = kind;
      return false;
    }
    if (this.busy) return false;
    const cost = this.meleeCost();
    if (this.chakra < cost) { this.noChakra = true; return false; }
    this.chakra -= cost;
    // in the air: punch = diving kick, kick = axe kick
    if (!this.onGround) {
      const name = kind === 'kick' ? 'axekick' : 'divekick';
      this.blocking = false; this.play(name, 'attack'); this.vel.y = Math.min(this.vel.y, CLIPS[name].air);
      if (game) game.onAttackStart(this);
      return true;
    }
    this.startMelee(kind, game);
    return true;
  }
  startMelee(kind, game) {
    let name;
    const W = this.wdef;
    if (kind === 'kick') name = KICKS[this.combo % 3];
    else if (W.combo === 'sword') name = SWORDS[this.combo % 4];
    else name = PUNCHES[this.combo % 4];
    this.combo++;
    this.blocking = false;
    this.play(name, 'attack');
    this.clipWeapon = kind !== 'kick' && this.weapon !== 'fist';
    this.clipSpeed = kind === 'kick' ? 1 : W.speed;
    if (game) game.onAttackStart(this);
  }
  tryRoll(dir) {
    if (this.stunned() || this.state === 'ko') return false;
    if (this.busy && !(this.state === 'attack' && this.ct > this.clip.dur * 0.5)) return false;
    if (!this.useStamina(22)) return false;
    if (dir.lengthSq() < 0.01) this.fwd(dir).multiplyScalar(-1); // backflip if no direction
    dir.normalize();
    this.rollDir = dir.clone();
    // pick the move from the direction relative to where you face: roll forward, backflip, or cartwheel sideways
    const f = this.fwd(_v3), side = f.x * dir.z - f.z * dir.x, along = f.dot(dir);
    let name = 'roll';
    if (along < -0.55) name = 'backflip';
    else if (Math.abs(side) > 0.6 && along < 0.55) name = side > 0 ? 'cartR' : 'cartL';
    else this.yaw = Math.atan2(dir.x, dir.z);
    this.play(name, 'roll'); this.invuln = name === 'roll' ? 0.38 : 0.42; this.combo = 0;
    sfx('roll'); return true;
  }
  tryDash(dir) {
    if (this.stunned() || this.state === 'ko' || this.busy) return false;
    if (!this.useStamina(18)) return false;
    if (dir.lengthSq() < 0.01) this.fwd(dir);
    dir.normalize(); this.rollDir = dir.clone();
    this.play('dash', 'dash'); this.invuln = 0.15;
    sfx('whooshBig'); return true;
  }
  tryJump() {
    if (this.busy || this.stunned()) return false;
    if (this.onGround) { this.vel.y = 8.5; this.onGround = false; this.doubleJumped = false; sfx('jump'); return 'jump'; }
    // double jump: kick off a burst of chakra, front flip
    if (this.doubleJumped || this.stamina < 8) return false;
    this.useStamina(8); this.vel.y = 8.2; this.doubleJumped = true; this.airFlipT = 0.001; sfx('whooshBig');
    return 'double';
  }
  tryThrow(game) {
    if (this.stunned() || this.state === 'ko' || this.busy) return false;
    if (!this.useStamina(6)) return false;
    this.blocking = false; this.play('throw', 'throw'); return true;
  }
  blockImpact() {
    if (this.state === 'ko') return;
    this.play(this.bladed ? 'swordBlockHit' : 'blockHit', 'blockstun');
  }
  setBlock(on) {
    if (on && (this.busy || this.stunned())) return;
    const was = this.blocking;
    this.blocking = on && this.stamina > 0;
    const now = performance.now() / 1000;
    if (this.blocking && !was) {
      // parry window opens when you raise your guard (not if you're mashing block)
      this.blockStart = now - (this.lastBlockEnd && now - this.lastBlockEnd < 0.35 ? 10 : 0);
    }
    if (!this.blocking && was) this.lastBlockEnd = now;
  }
  // the Sharingan reads attacks: wider parry window (more with each tomoe level)
  parryLen() { return PARRY_WINDOW + (this.hasBuff('sharingan') ? 0.08 + 0.02 * Math.min(5, this.ch.dojutsu?.sharingan || 0) : 0); }
  get parryWindow() { return this.blocking && performance.now() / 1000 - (this.blockStart || 0) < this.parryLen(); }
  stagger(dir) { this.blocking = false; this.combo = 0; this.queued = null; this.castInfo = null; this.play('stagger', 'stagger'); this.knockV = dir.clone().multiplyScalar(4.5); }
  takeHitAnim(loc) { this.combo = 0; this.queued = null; this.play(loc === 'head' ? 'hitHead' : 'hit', 'hit'); }

  // ---- per-frame update ----
  update(dt, intent, game) {
    // timers
    if (this.invuln > 0) this.invuln -= dt;
    for (const k in this.fx) if (this.fx[k] > 0) this.fx[k] -= dt;
    for (const k in this.buffs) if (this.buffs[k] > 0) { this.buffs[k] -= dt; if (this.buffs[k] <= 0) game?.onBuffEnd(this, k); }
    // regen
    const race = RACES[this.ch.race];
    if (this.state !== 'ko') {
      let creg = 3 + this.rating('chakra') * 0.6;
      if (this.hasBuff('sage') && this.ch.owned?.includes('toadsage')) creg *= 2.5;
      if (this.hasBuff('cloak')) creg *= 1.8;
      if (this.buffs._chakradrain > 0) creg *= 0.5;
      if (this.fx.seal > 0) creg = 0;
      this.chakra = Math.min(this.maxChakra, this.chakra + creg * dt);
      let hreg = race.buffs.regen ? 0.8 : 0;
      if (this.hasBuff('heal')) hreg += 9;
      if (this.hasBuff('cloak')) hreg += 2;
      if (this.hasBuff('sage') && this.ch.owned?.includes('slugsage')) hreg += 3;
      if (this.hasBuff('gates')) hreg -= 2.5;
      if (this.buffs._hpdrain > 0) hreg -= 2;
      if (this.fx.burn > 0) { hreg -= 6; }
      this.hp = Math.min(this.maxHp, this.hp + hreg * dt);
      if (this.hp <= 0 && game) game.onKO(this);
      if (this.staminaDelay > 0) this.staminaDelay -= dt;
      else this.stamina = Math.min(this.maxStamina, this.stamina + (this.blocking ? 12 : 38) * dt);
    }
    if (this.hitstop > 0) { this.hitstop -= dt; this.applyPose(dt * 0.1); return; }

    const sp = this.speed * this.speedMult();
    let moveX = 0, moveZ = 0;
    if (this.state === 'ko') {
      // nothing
    } else if (this.stunned()) {
      if (this.state !== 'stun') { this.play('stunned', 'stun'); }
      this.blocking = false;
    } else if (this.state === 'stun') { this.state = 'idle'; this.clip = null; }

    // state machine
    if (this.clip && this.state !== 'idle' && this.state !== 'move') {
      this.ct += dt * (this.state === 'attack' ? (this.clipSpeed || 1) : 1);
      const c = this.clip, f = this.ct / c.dur;
      if (this.state === 'attack') {
        if (c.lunge && this.ct > c.a[0] * 0.6 && this.ct < c.a[1]) {
          let push = c.lunge;
          // don't push into the opponent
          if (game) { const o = game.opponentOf(this); if (o) { const dd = o.pos.distanceTo(this.pos); if (dd < 0.85) push = 0; else if (dd < 2.4) push = Math.max(push, Math.min(14, (dd - 0.85) / Math.max(0.05, c.a[1] - c.a[0] * 0.6) * 0.9)); } }
          moveX += Math.sin(this.yaw) * push; moveZ += Math.cos(this.yaw) * push;
        }
        if (f >= 1) {
          if (this.queued) { const q = this.queued; this.queued = null; const c = this.meleeCost(); if (this.chakra >= c) { this.chakra -= c; this.startMelee(q, game); } else { this.noChakra = true; this.endAction(); } }
          else this.endAction();
        }
      } else if (this.state === 'roll') {
        const s = f < 0.75 ? 9.5 : 3;
        moveX += this.rollDir.x * s; moveZ += this.rollDir.z * s;
        if (f >= 1) this.endAction();
      } else if (this.state === 'dash') {
        moveX += this.rollDir.x * 22; moveZ += this.rollDir.z * 22;
        if (f >= 1) this.endAction();
      } else if (this.state === 'hit' || this.state === 'stagger') {
        moveX += this.knockV ? this.knockV.x : 0; moveZ += this.knockV ? this.knockV.z : 0;
        if (this.knockV) this.knockV.multiplyScalar(Math.max(0, 1 - dt * 6));
        if (f >= 1) this.endAction();
      } else if (this.state === 'signs') {
        if (f >= 1) game?.finishSigns(this);
      } else if (this.state === 'cast' || this.state === 'powerup' || this.state === 'throw') {
        if (f >= 1) this.endAction();
      } else if (this.state === 'blockstun') {
        moveX -= Math.sin(this.yaw) * 2.5 * (1 - f); moveZ -= Math.cos(this.yaw) * 2.5 * (1 - f);
        if (f >= 1) this.endAction();
      } else if (this.state === 'lunge') {
        const L = this.lungeInfo;
        if (L) {
          L.t += dt;
          const tgt = L.target;
          if (L.windup && L.t < L.windup) { this.yaw = Math.atan2(tgt.pos.x - this.pos.x, tgt.pos.z - this.pos.z); }
          else {
          if (L.windup && !L.launched) { L.launched = true; game?.onLungeLaunch?.(this); }
          const to = this._tmp.set(tgt.pos.x - this.pos.x, 0, tgt.pos.z - this.pos.z);
          const d = to.length();
          this.yaw = Math.atan2(to.x, to.z);
          if (d > 1.1 && L.t < L.maxT) { to.normalize(); moveX += to.x * L.speed; moveZ += to.z * L.speed; }
          else if (!L.struck) { L.struck = true; L.endT = L.t + 0.25; }
          if (L.struck && L.t > L.endT) { game?.endLunge(this); this.endAction(); }
          }
        } else this.endAction();
      } else if (this.state === 'stun') {
        if (this.ct > c.dur) this.ct = 0;
      } else if (this.state === 'ko') {
        if (this.ct > c.dur) this.ct = c.dur;
      } else if (this.state === 'win') {
        if (this.ct > c.dur) this.ct = c.dur;
      }
    }
    // free movement
    if (!this.busy && this.state !== 'win' && intent) {
      const ix = intent.x || 0, iz = intent.z || 0;
      const amt = Math.min(1, Math.hypot(ix, iz));
      this.sprinting = !!intent.sprint && amt > 0.5 && this.stamina > 1;
      let s = sp * (this.blocking ? 0.4 : this.sprinting ? 1.55 : 1);
      if (this.sprinting) { this.stamina -= 14 * dt; this.staminaDelay = 0.4; }
      moveX += ix * s; moveZ += iz * s;
      this.moveAmt += ((amt * (this.sprinting ? 1.5 : 1)) - this.moveAmt) * Math.min(1, dt * 10);
      if (intent.face !== undefined) this.turnTo(intent.face, dt, 14);
      else if (amt > 0.1) this.turnTo(Math.atan2(ix, iz), dt, 12);
      this.moveFwdDot = amt > 0.1 ? (Math.sin(this.yaw) * ix + Math.cos(this.yaw) * iz) / amt : 0;
      this.state = amt > 0.1 ? 'move' : 'idle';
    } else this.moveAmt *= Math.max(0, 1 - dt * 8);
    if (this.state === 'attack' && intent && intent.face !== undefined && this.ct < this.clip.a[0]) this.turnTo(intent.face, dt, 10);

    // physics
    this.vel.y -= 24 * dt;
    this.pos.x += moveX * dt; this.pos.z += moveZ * dt;
    this.pos.y += this.vel.y * dt;
    if (this.pos.y <= 0) {
      if (!this.onGround) {
        if (this.vel.y < -4) sfx('land');
        this.landed = this.vel.y < -6 ? 2 : 1; // read by the fight for dust
        if (this.state === 'attack' && this.clip && this.clip.air) { this.landed = 3; this.endAction(); }
      }
      this.pos.y = 0; this.vel.y = 0; this.onGround = true; this.doubleJumped = false; this.airFlipT = 0;
    }
    if (this.airFlipT > 0) this.airFlipT += dt;
    // track how "forward" we're moving, for the Mixamo run blend
    this.mocapWant = this.state === 'move' && this.onGround && !this.blocking && this.moveFwdDot > 0.55 ? 1 : 0;
    // arena wall
    const R = game ? game.arenaR - 0.8 : 38, d = Math.hypot(this.pos.x, this.pos.z);
    if (d > R) { this.pos.x *= R / d; this.pos.z *= R / d; }
    this.root.rotation.y = this.yaw;
    this.blob.position.x = this.pos.x; this.blob.position.z = this.pos.z;
    this.blob.scale.setScalar(Math.max(0.4, 1 - this.pos.y * 0.15));
    this.applyPose(dt);
  }
  endAction() {
    this.state = 'idle'; this.clip = null; this.ct = 0;
    wrapPose(copyPose(this.pose, this.prevPose)); this.blendT = 0;
    if (!this.queued) this.comboResetT = 0.8;
  }
  turnTo(target, dt, rate) {
    let d = target - this.yaw;
    while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    this.yaw += d * Math.min(1, dt * rate);
  }
  applyPose(dt) {
    const p = this.blend, t = performance.now() * 0.001;
    if (this.clip && this.state !== 'idle' && this.state !== 'move') {
      sampleClip(this.clip, Math.min(this.ct, this.clip.dur), p);
    } else {
      // locomotion
      if (this.comboResetT > 0) { this.comboResetT -= dt; if (this.comboResetT <= 0) this.combo = 0; }
      const sw = this.bladed;
      copyPose(this.blocking ? (sw ? POSES.swordBlock : POSES.block) : (sw ? POSES.swordGuard : POSES.guard), p);
      this.runPhase += dt * (6 + this.moveAmt * 7);
      const s = Math.sin(this.runPhase), c = Math.cos(this.runPhase), a = Math.min(1.3, this.moveAmt);
      if (a > 0.05) {
        p.hipL[0] = -s * 0.75 * a - 0.1; p.hipR[0] = s * 0.75 * a - 0.1;
        p.hipL[2] = 0.05; p.hipR[2] = -0.05;
        p.knL[0] = Math.max(0, c) * 1.3 * a + 0.15; p.knR[0] = Math.max(0, -c) * 1.3 * a + 0.15;
        if (!this.blocking && !sw) { p.shL[0] += s * 0.5 * a; p.shR[0] -= s * 0.5 * a; }
        p.spine[0] += 0.12 * a; p.lift = -0.05 + Math.abs(c) * 0.05 * a;
        p.spine[1] = p.spine[1] * (1 - Math.min(1, a)) + s * 0.1 * a;
        p.head[1] = p.head[1] * (1 - Math.min(1, a));
      } else if (!this.blocking) {
        // fighter's bounce: light on the balls of the feet, lead hand circling
        const b = Math.sin(t * 6.5 + this.id);
        p.lift += b * 0.022; p.knL[0] += b * 0.07; p.knR[0] += b * 0.07; p.hipL[0] -= b * 0.035; p.hipR[0] -= b * 0.035;
        p.shL[0] += Math.sin(t * 3.1) * 0.06; p.elL[0] += Math.cos(t * 3.1) * 0.08;
      }
      if (!this.onGround) {
        if (this.airFlipT > 0 && this.airFlipT < 0.5) {
          const k = smooth(this.airFlipT / 0.5);
          p.flip = k * TAU; const tk = Math.sin(k * Math.PI);
          p.knL[0] = 0.6 + tk * 1.5; p.knR[0] = 0.6 + tk * 1.5; p.hipL[0] = -0.5 - tk * 1.4; p.hipR[0] = -0.5 - tk * 1.4; p.spine[0] = 0.2 + tk * 0.5;
        } else { p.knL[0] = 1.3; p.knR[0] = 0.5; p.hipL[0] = -1.0; p.hipR[0] = -0.2; p.ftR[0] = 0.3; }
      }
    }
    // blend from previous pose for smooth transitions
    if (this.blendT < 1) { this.blendT = Math.min(1, this.blendT + dt / 0.08); lerpPose(this.prevPose, p, this.blendT, this.pose); }
    else copyPose(p, this.pose);
    const q = this.pose, J = this.j;
    for (const j of JOINTS) { const r = q[j]; J[j].rotation.set(r[0], r[1], r[2]); }
    J.flip.rotation.set(q.flip, q.yaw, q.tilt);
    J.flip.position.y = 0.55 + q.lift; J.flip.position.z = q.fwd;
    // Mixamo run/walk cycle blended in while running forward
    if (this.mocap) this.mocap.apply(dt, this.mocapWant || 0, this);
    // ---- power-up visuals: colored rim glow, aura, glowing eyes ----
    let rim = null;
    for (const [b, col] of BUFF_RIM) if (this.hasBuff(b)) { rim = col; break; }
    const pulse = 0.85 + Math.sin(t * 6) * 0.25;
    const eyeOnly = rim && !['sage', 'cloak', 'gates', 'susanoo', 'will', 'heal'].some(b => this.hasBuff(b));
    if (rim) this.rim.value.setHex(rim).multiplyScalar(pulse * (eyeOnly ? 0.55 : 1.6)); else this.rim.value.setRGB(0, 0, 0);
    const big = this.hasBuff('sage') || this.hasBuff('cloak') || this.hasBuff('gates');
    this.aura.visible = big;
    if (big) {
      this.auraMat.color.setHex(this.hasBuff('cloak') ? 0xff7a00 : this.hasBuff('gates') ? 0x33ff77 : 0xff1a1a);
      this.auraMat.opacity = 0.12 + Math.sin(t * 6) * 0.04;
      const e = this.hasBuff('gates') ? 0x0a4016 : this.hasBuff('cloak') ? 0x4a1c00 : 0x5a0000;
      for (const m of this.allMats) { m.emissive.setHex(e); m.emissiveIntensity = pulse; }
    } else if (this._glow) { for (const m of this.allMats) m.emissive.setHex(0x000000); }
    this._glow = big;
    this.susanoo.visible = this.hasBuff('susanoo');
    if (this.susanoo.visible) this.susanooMat.opacity = 0.18 + Math.sin(t * 4) * 0.06;
    const eye = this.hasBuff('sharingan') ? 0xff1010 : this.hasBuff('byakugan') ? 0xe8e0ff : this.hasBuff('sage') ? 0xffb000 : null;
    this.eyeMat.color.setHex(eye || 0x222222);
    for (const g of this.eyeGlows) { g.visible = !!eye; if (eye) { g.material.color.setHex(eye); g.scale.setScalar(0.09 + Math.sin(t * 9) * 0.012); } }
    if (this.manny) this.driveManny();
  }
  updateHitWorld() {
    this.root.updateMatrixWorld(true);
    for (const h of this.hurt) h.o.getWorldPosition(h.w);
  }
  activeAttack() {
    if (!(this.state === 'attack' || this.state === 'lunge') || !this.clip || !this.clip.limbs) return null;
    if (this.state === 'lunge') return this.lungeInfo && this.lungeInfo.struck ? this.clip.limbs : null;
    const f = this.ct / this.clip.dur;
    if (this.ct < this.clip.a[0] || this.ct > this.clip.a[1]) return null; // windows are in seconds
    const w = this.weapon, L = this.clip.limbs;
    if (w === 'staff' || w === 'cleaver') return L.map(l => (l === 'sword' ? w : l));
    if (w === 'kunai' && this.clipWeapon) return L.map(l => (l === 'handL' ? 'kunaiL' : l === 'handR' ? 'kunaiR' : l));
    return L;
  }
}
