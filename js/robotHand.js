// =====================================================
// ROBOT HAND: a 3D hand made of joints and segments
// -----------------------------------------------------
// This is FORWARD KINEMATICS, the opposite of kinematics.js:
// we GIVE each joint an angle, and the shape of the hand follows.
//
// The trick: every joint is a "group" nested inside the joint before it.
//   palm -> knuckle joint -> bone 1 -> middle joint -> bone 2 -> top joint -> bone 3
// Rotating a joint rotates everything after it, just like a real finger.
// =====================================================
import * as THREE from "three";

// Sizes in "units" (1 unit is about 10 cm). x = index -> pinky, y = up the hand.
const FINGER_SPECS = {
  index:  { base: [-0.22, 0.90], lengths: [0.40, 0.25, 0.20], radius: 0.075 },
  middle: { base: [ 0.00, 0.95], lengths: [0.45, 0.28, 0.21], radius: 0.078 },
  ring:   { base: [ 0.20, 0.88], lengths: [0.42, 0.27, 0.20], radius: 0.072 },
  pinky:  { base: [ 0.38, 0.78], lengths: [0.32, 0.21, 0.18], radius: 0.062 },
};
const THUMB_SPEC = { base: [-0.27, 0.22, 0.04], lengths: [0.36, 0.28, 0.23], radius: 0.082 };

// Materials: a white shell, glowing blue joints, yellow fingertips (Pardh colors)
const shell = new THREE.MeshPhysicalMaterial({ color: 0xe9eef5, metalness: 0.25, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.2 });
const core = new THREE.MeshStandardMaterial({ color: 0x1b2230, metalness: 0.75, roughness: 0.3 });
const glow = new THREE.MeshStandardMaterial({ color: 0x0a6cff, emissive: 0x0a6cff, emissiveIntensity: 0.9, metalness: 0.2, roughness: 0.3 });
const tipMat = new THREE.MeshStandardMaterial({ color: 0xffd60a, emissive: 0xffb800, emissiveIntensity: 0.35, metalness: 0.2, roughness: 0.35 });

// One joint + one bone. Returns { joint, end } where end is where the next joint attaches.
function makeSegment(parent, length, radius, isTip) {
  const joint = new THREE.Group();
  parent.add(joint);
  const knuckle = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.08, 24, 16), glow);
  joint.add(knuckle);
  const boneLen = Math.max(0.01, length - radius * 1.1);
  const bone = new THREE.Mesh(new THREE.CapsuleGeometry(radius * 0.92, boneLen - radius * 0.6, 8, 20), shell);
  bone.position.y = length / 2;
  joint.add(bone);
  // a thin dark band in the middle of each bone, for a "machined" look
  const band = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.95, radius * 0.95, length * 0.12, 20), core);
  band.position.y = length / 2;
  joint.add(band);
  if (isTip) {
    const tip = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.8, 20, 14), tipMat);
    tip.position.y = length;
    joint.add(tip);
  }
  const end = new THREE.Group();
  end.position.y = length;
  joint.add(end);
  return { joint, end };
}

function makeFinger(parent, spec) {
  const root = new THREE.Group();
  root.position.set(spec.base[0], spec.base[1], spec.base[2] || 0);
  root.rotation.order = "ZXY";            // spread first (Z), then bend (X)
  parent.add(root);
  let attach = root;
  const joints = [];
  spec.lengths.forEach((len, i) => {
    const seg = makeSegment(attach, len, spec.radius * (1 - i * 0.07), i === spec.lengths.length - 1);
    joints.push(seg.joint);
    attach = seg.end;
  });
  return { root, joints };
}

function makePalm() {
  const s = new THREE.Shape();
  s.moveTo(-0.20, 0.00);
  s.quadraticCurveTo(0.02, -0.06, 0.24, 0.02);
  s.quadraticCurveTo(0.44, 0.30, 0.44, 0.74);
  s.quadraticCurveTo(0.20, 0.96, -0.02, 0.97);
  s.quadraticCurveTo(-0.30, 0.94, -0.31, 0.80);
  s.quadraticCurveTo(-0.34, 0.35, -0.20, 0.00);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.035, bevelSegments: 4, curveSegments: 24 });
  geo.translate(0, 0, -0.07);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(geo, shell));
  // palm pad (on the palm side, +z) and a glowing wrist ring
  const padMat = new THREE.MeshStandardMaterial({ color: 0x5b6b85, metalness: 0.6, roughness: 0.35 });
  const pad = new THREE.Mesh(new THREE.SphereGeometry(0.22, 32, 16), padMat);
  pad.scale.set(1.05, 1.15, 0.14); pad.position.set(0.06, 0.48, 0.10);
  g.add(pad);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.025, 12, 48), glow);
  ring.rotation.x = Math.PI / 2; ring.position.y = -0.02;
  g.add(ring);
  const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.2, 0.32, 32), core);
  wrist.position.y = -0.19;
  g.add(wrist);
  return g;
}

// Smoothly move a number toward a target. k = speed. This is what makes motion "buttery".
const approach = (cur, target, dt, k) => cur + (target - cur) * (1 - Math.exp(-dt * k));

export class RobotHand {
  constructor() {
    this.group = new THREE.Group();     // positioned in the scene
    this.mirrorBox = new THREE.Group(); // flips the model when the palm is on the other side
    this.group.add(this.mirrorBox);
    this.mirrorBox.position.y = -0.5;    // center the hand around its middle
    this.palm = makePalm();
    this.mirrorBox.add(this.palm);
    this.fingers = {};
    for (const [name, spec] of Object.entries(FINGER_SPECS)) this.fingers[name] = makeFinger(this.mirrorBox, spec);
    this.thumb = makeFinger(this.mirrorBox, THUMB_SPEC);
    this.group.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

    // current (smoothed) values and targets
    const zero = () => ({ mcp: 0, pip: 0, dip: 0, spread: 0 });
    this.cur = { index: zero(), middle: zero(), ring: zero(), pinky: zero(), thumb: { cmc: 0.2, mcp: 0.1, ip: 0.1, oppose: 0.4 } };
    this.target = structuredClone(this.cur);
    this.side = 1;                       // +1 or -1: which way the palm faces
    this.curSide = 1;
    this.targetQuat = new THREE.Quaternion();
    this.tracking = false;
    this.time = 0;
    this.apply();
  }

  // Called with fresh angles from the camera (or null when no hand is visible)
  setTarget(angles, frame, side) {
    this.tracking = !!angles;
    if (!angles) return;
    for (const f of Object.keys(FINGER_SPECS)) this.target[f] = { ...angles[f] };
    this.target.thumb = { ...angles.thumb };
    this.side = side;
    // Turn the whole hand to match your palm: build a rotation from the palm's x, y, z directions
    const m = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(...frame.x), new THREE.Vector3(...frame.y), new THREE.Vector3(...frame.z));
    this.targetQuat.setFromRotationMatrix(m);
  }

  // A gentle "breathing" pose while waiting for your hand
  idle(dt) {
    this.time += dt;
    const t = this.time;
    ["index", "middle", "ring", "pinky"].forEach((f, i) => {
      const w = 0.35 + 0.3 * Math.sin(t * 1.6 - i * 0.6);
      this.target[f] = { mcp: w * 0.6, pip: w, dip: w * 0.7, spread: (i - 1.5) * 0.06 };
    });
    this.target.thumb = { cmc: 0.25, mcp: 0.2 + 0.1 * Math.sin(t * 1.6), ip: 0.2, oppose: 0.45 };
    this.side = 1;
    this.targetQuat.setFromEuler(new THREE.Euler(-0.15 + 0.05 * Math.sin(t * 0.7), 0.35 * Math.sin(t * 0.4), 0.05));
  }

  update(dt) {
    if (!this.tracking) this.idle(dt);
    const k = this.tracking ? 18 : 6;
    for (const f of [...Object.keys(FINGER_SPECS), "thumb"])
      for (const key of Object.keys(this.target[f]))
        this.cur[f][key] = approach(this.cur[f][key], this.target[f][key], dt, k);
    this.group.quaternion.slerp(this.targetQuat, 1 - Math.exp(-dt * (this.tracking ? 14 : 4)));
    this.curSide = approach(this.curSide, this.side, dt, 10);
    this.apply();
  }

  // Put the current angles onto the joints
  apply() {
    // keep scale away from exactly 0 so the model never disappears mid-flip
    const s = Math.abs(this.curSide) < 0.05 ? Math.sign(this.curSide || 1) * 0.05 : this.curSide;
    this.mirrorBox.scale.z = s;
    for (const [name, { root, joints }] of Object.entries(this.fingers)) {
      const a = this.cur[name];
      root.rotation.z = -a.spread * 0.9;          // spread toward the pinky side is +x
      root.rotation.x = clamp(a.mcp, -0.5, 1.7);  // knuckle bend toward the palm
      joints[1].rotation.x = clamp(a.pip, 0, 1.9);
      joints[2].rotation.x = clamp(a.dip, 0, 1.5);
    }
    const t = this.cur.thumb;
    this.thumb.root.rotation.z = 0.95 - clamp(t.cmc, 0, 1.2) * 0.5;   // thumb leans out to the side
    this.thumb.root.rotation.x = clamp(t.oppose, -0.3, 1.4) * 0.9;    // swings over the palm
    this.thumb.joints[1].rotation.x = clamp(t.mcp, 0, 1.3);
    this.thumb.joints[2].rotation.x = clamp(t.ip, 0, 1.5);
  }
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
