// Builds fake hands with KNOWN joint angles, then checks kinematics.js gets them back.
import { palmFrame, jointAngles, palmSideFromCurl, add, scale, deg } from "../js/kinematics.js";

const rand = (a, b) => a + Math.random() * (b - a);
function randomRotation() {               // random 3D rotation from a random unit quaternion
  let [w, x, y, z] = [rand(-1,1), rand(-1,1), rand(-1,1), rand(-1,1)];
  const L = Math.hypot(w, x, y, z); w/=L; x/=L; y/=L; z/=L;
  return [[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)],
          [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)],
          [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]];
}
const mul = (R, v) => R.map(r => r[0]*v[0] + r[1]*v[1] + r[2]*v[2]);

function fakeHand(truth, side) {
  const X = [1,0,0], Y = [0,1,0], N = [0,0,side];         // N = palm-side normal
  const L = [];
  L[0] = [0,0,0]; L[1] = [-0.025,0.02,0.01*side]; L[2] = [-0.045,0.045,0.02*side];
  L[3] = [-0.06,0.065,0.025*side]; L[4] = [-0.07,0.085,0.03*side];
  const bases = { index:[-0.022,0.09,0], middle:[0,0.095,0], ring:[0.02,0.088,0], pinky:[0.038,0.078,0] };
  const ids = { index:5, middle:9, ring:13, pinky:17 };
  const lens = [0.04, 0.025, 0.02];
  for (const f of Object.keys(bases)) {
    const t = truth[f], u = add(scale(Y, Math.cos(t.spread)), scale(X, Math.sin(t.spread)));
    let p = bases[f], a = 0; L[ids[f]] = p;
    [t.mcp, t.pip, t.dip].forEach((ang, k) => {
      a += ang;
      const d = add(scale(u, Math.cos(a)), scale(N, Math.sin(a)));
      p = add(p, scale(d, lens[k])); L[ids[f] + k + 1] = p;
    });
  }
  const R = randomRotation(), T = [rand(-.1,.1), rand(-.1,.1), rand(-.1,.1)];
  return { P: L.map(v => add(mul(R, v), T)), trueN: mul(R, N) };
}

let worst = 0, sideOK = 0, sideTests = 0;
for (let trial = 0; trial < 2000; trial++) {
  const side = Math.random() < 0.5 ? 1 : -1;
  const truth = {};
  for (const f of ["index","middle","ring","pinky"])
    truth[f] = { mcp: rand(-0.3, 1.4), pip: rand(0, 1.7), dip: rand(0, 1.2), spread: rand(-0.3, 0.3) };
  const { P, trueN } = fakeHand(truth, side);
  const frame = palmFrame(P);
  const trueSide = Math.sign(frame.z[0]*trueN[0] + frame.z[1]*trueN[1] + frame.z[2]*trueN[2]);
  const guess = palmSideFromCurl(P, frame);
  if (guess !== 0) { sideTests++; if (guess === trueSide) sideOK++; }
  const angles = jointAngles(P, frame, trueSide);
  for (const f of Object.keys(truth)) for (const k of ["mcp","pip","dip","spread"])
    worst = Math.max(worst, Math.abs(angles[f][k] - truth[f][k]));
  for (const v of Object.values(angles.thumb)) if (!Number.isFinite(v)) throw new Error("thumb NaN");
}
console.log(`2000 random hands: biggest angle error = ${(worst*180/Math.PI).toFixed(6)} degrees`);
console.log(`palm-side detection correct: ${sideOK}/${sideTests} (when fingers are bent enough to tell)`);
if (worst > 1e-6 || sideOK !== sideTests) process.exit(1);
console.log("ALL PASS");
