// ===== Mixamo motion capture: plays Mixamo clips on a hidden skeleton and copies them onto the fighter rig =====
// Ships with Mixamo's idle / walk / run (from the three.js "Xbot" sample). More Mixamo clips can be added with addMocapClips().
import * as THREE from './three.module.min.js';
import { GLTFLoader } from './lib/loaders/GLTFLoader.js';
import * as SkeletonUtils from './lib/utils/SkeletonUtils.js';
import { loadModelData } from './assets.js';

let MOCAP = null;
export function mocapReady() { return !!MOCAP; }
const norm = n => n.replace(/^mixamorig[:_]?/, '');
function nodeMap(root) { const B = {}; root.traverse(o => { const n = norm(o.name); if (n && !B[n]) B[n] = o; }); return B; }

export async function loadMocap() {
  const gltf = await new GLTFLoader().parseAsync(await loadModelData('mocap'), '');
  const model = gltf.scene, box = new THREE.Group(); box.add(model);
  box.updateMatrixWorld(true);
  const B = nodeMap(model), w = n => B[n].getWorldPosition(new THREE.Vector3());
  // stand it Y-up, facing +Z
  const mid = w('LeftFoot').add(w('RightFoot')).multiplyScalar(0.5);
  const up = w('Head').sub(mid).normalize();
  const fwd = w('LeftToeBase').add(w('RightToeBase')).multiplyScalar(0.5).sub(mid); fwd.addScaledVector(up, -fwd.dot(up)).normalize();
  const x = new THREE.Vector3().crossVectors(up, fwd).normalize();
  box.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, fwd)).invert();
  box.updateMatrixWorld(true);
  const hipH = w('Hips').y - Math.min(w('LeftFoot').y, w('RightFoot').y);
  const clips = {};
  for (const c of gltf.animations) clips[c.name] = c;
  MOCAP = { template: box, clips, hipH };
}
// register more Mixamo clips later (e.g. from FBX files converted to glTF)
export function addMocapClips(list) { if (MOCAP) for (const c of list) MOCAP.clips[c.name] = c; }

// my joint <- Mixamo bone (parent-first order). parent = index of my parent joint in this list (-1 = rig flip node)
const MAP = [['hips', 'Hips', -1], ['spine', 'Spine', 0], ['chest', 'Spine2', 1], ['neck', 'Neck', 2], ['head', 'Head', 3],
  ['shL', 'LeftArm', 2], ['elL', 'LeftForeArm', 5], ['shR', 'RightArm', 2], ['elR', 'RightForeArm', 7],
  ['hipL', 'LeftUpLeg', 0], ['knL', 'LeftLeg', 9], ['ftL', 'LeftFoot', 10], ['hipR', 'RightUpLeg', 0], ['knR', 'RightLeg', 12], ['ftR', 'RightFoot', 13]];
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();

export class MocapRig {
  constructor(fighter) {
    this.f = fighter;
    this.inst = SkeletonUtils.clone(MOCAP.template);
    fighter.root.add(this.inst);
    this.B = nodeMap(this.inst);
    this.mixer = new THREE.AnimationMixer(this.inst);
    this.actions = {};
    for (const n of ['walk', 'run', 'idle']) if (MOCAP.clips[n]) { const a = this.mixer.clipAction(MOCAP.clips[n]); a.play(); a.setEffectiveWeight(0); this.actions[n] = a; }
    this.w = 0;
    this.targets = MAP.map(() => new THREE.Quaternion());
    this.calibrate();
  }
  calibrate() {
    const F = this.f, J = F.j, B = this.B, root = F.root;
    const keepPos = root.position.clone(), keepYaw = root.rotation.y;
    root.position.set(0, 0, 0); root.rotation.set(0, 0, 0);
    for (const k in J) if (J[k].isObject3D && k !== 'flip') J[k].rotation.set(0, 0, 0);
    J.flip.rotation.set(0, 0, 0); J.flip.position.set(0, 0.55, 0);
    root.updateMatrixWorld(true);
    // line the rig's limbs up with the Mixamo T-pose
    const segs = [[J.shL, J.elL, B.LeftArm, B.LeftForeArm], [J.elL, F.handL, B.LeftForeArm, B.LeftHand], [J.shR, J.elR, B.RightArm, B.RightForeArm], [J.elR, F.handR, B.RightForeArm, B.RightHand],
      [J.hipL, J.knL, B.LeftUpLeg, B.LeftLeg], [J.knL, J.ftL, B.LeftLeg, B.LeftFoot], [J.hipR, J.knR, B.RightUpLeg, B.RightLeg], [J.knR, J.ftR, B.RightLeg, B.RightFoot]];
    for (const [ja, jb, ba, bb] of segs) {
      const dMy = jb.getWorldPosition(_v).sub(ja.getWorldPosition(_v2)).normalize();
      const dB = bb.getWorldPosition(_v3).sub(ba.getWorldPosition(_v2)).normalize();
      const world = ja.getWorldQuaternion(_q2).premultiply(_q.setFromUnitVectors(dMy, dB));
      ja.quaternion.copy(ja.parent.getWorldQuaternion(_q).invert().multiply(world));
      ja.updateMatrixWorld(true);
    }
    root.updateMatrixWorld(true);
    // offset: my joint's orientation relative to the Mixamo bone
    this.map = MAP.map(([j, b, parent]) => {
      const qb = B[b].getWorldQuaternion(new THREE.Quaternion()), qj = J[j].getWorldQuaternion(new THREE.Quaternion());
      return { joint: J[j], bone: B[b], parent, off: qb.invert().multiply(qj) };
    });
    this.hipY0 = B.Hips.getWorldPosition(new THREE.Vector3()).y;
    this.hipScale = 0.95 / (MOCAP.hipH || 1);
    root.position.copy(keepPos); root.rotation.set(0, keepYaw, 0);
  }
  // blend the Mixamo pose over the rig (weight eases toward `want`)
  apply(dt, want, F) {
    this.w += (want - this.w) * Math.min(1, dt * 9);
    if (this.w < 0.01) return;
    const amt = F.moveAmt, run = Math.max(0, Math.min(1, (amt - 0.45) / 0.45));
    const A = this.actions;
    if (A.walk) { A.walk.setEffectiveWeight(1 - run); A.walk.timeScale = 0.9 + amt * 0.6; }
    if (A.run) { A.run.setEffectiveWeight(run); A.run.timeScale = 0.8 + Math.max(0, amt - 0.6) * 0.7; }
    this.mixer.update(dt);
    this.inst.updateMatrixWorld(true);
    const J = F.j, w = this.w;
    const flipQ = J.flip.getWorldQuaternion(_q2);
    for (let i = 0; i < this.map.length; i++) {
      const m = this.map[i], T = this.targets[i];
      m.bone.matrixWorld.decompose(_v, T, _v2); T.multiply(m.off);
      const parentQ = m.parent < 0 ? flipQ : this.targets[m.parent];
      _q.copy(parentQ).invert().multiply(T);
      m.joint.quaternion.slerp(_q, w);
    }
    // hip bob from the capture
    const dy = (this.B.Hips.getWorldPosition(_v).y - this.hipY0) * this.hipScale;
    J.flip.position.y += Math.max(-0.12, Math.min(0.08, dy)) * w;
  }
  dispose() { this.mixer.stopAllAction(); this.f.root.remove(this.inst); }
}
