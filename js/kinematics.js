// =====================================================
// KINEMATICS: turning 21 hand points into joint angles
// -----------------------------------------------------
// MediaPipe gives us 21 points (landmarks) on your hand, each with x, y, z.
// A robot hand doesn't understand points. It understands JOINT ANGLES
// ("bend the index knuckle 40 degrees"). This file does that conversion.
//
// The main tool is the DOT PRODUCT from Calc 3:
//      a · b = |a| |b| cos(theta)
// so  theta = acos( (a · b) / (|a| |b|) )
// That gives the angle between two bones = how much the joint is bent.
//
//  Landmark numbers (MediaPipe):
//
//            8   12  16  20      <- fingertips
//            |   |   |   |
//            7   11  15  19      <- DIP joints (closest to tip)
//            |   |   |   |
//       4    6   10  14  18      <- PIP joints (middle)
//       |    |   |   |   |
//       3    5---9---13--17      <- MCP joints (knuckles)
//        \   |           /
//         2   \         /
//          \   \       /
//           1   \     /
//             \  \   /
//              0 (wrist)
// =====================================================

// ---------- tiny vector toolkit (3D vectors as [x, y, z]) ----------
export const sub   = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add   = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot   = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = a => Math.hypot(a[0], a[1], a[2]);
export const normalize = a => { const L = length(a) || 1; return [a[0] / L, a[1] / L, a[2] / L]; };

// Angle between two vectors, in radians (0 = pointing the same way = joint is straight)
export function angleBetween(a, b) {
  const c = dot(a, b) / ((length(a) * length(b)) || 1);
  return Math.acos(Math.min(1, Math.max(-1, c)));   // clamp: rounding can give 1.0000001
}

// Which landmarks make up each finger: [knuckle, middle, top, tip]
export const FINGERS = {
  index:  [5, 6, 7, 8],
  middle: [9, 10, 11, 12],
  ring:   [13, 14, 15, 16],
  pinky:  [17, 18, 19, 20],
};
export const THUMB = [1, 2, 3, 4];

// ---------- Step 1: convert MediaPipe's coordinates ----------
// MediaPipe world landmarks are in meters with y pointing DOWN (like a screen).
// 3D graphics use y pointing UP. We flip y and z.
// mirror = true also flips x, so the robot moves like your reflection in a mirror.
export function toPoints(worldLandmarks, mirror = true) {
  return worldLandmarks.map(p => [mirror ? -p.x : p.x, -p.y, -p.z]);
}

// ---------- Step 2: the palm's own coordinate frame ----------
// To describe finger angles we need directions that move WITH the hand:
//   y = "up the hand"      wrist (0) -> middle knuckle (9)
//   x = "across the hand"  index knuckle (5) -> pinky knuckle (17)
//   z = x cross y          sticks straight out of the palm (or the back)
export function palmFrame(P) {
  const y = normalize(sub(P[9], P[0]));
  let x = sub(P[17], P[5]);
  x = normalize(sub(x, scale(y, dot(x, y))));   // make x exactly perpendicular to y (Gram-Schmidt)
  const z = cross(x, y);
  return { x, y, z };
}

// Which side of z is the palm? Fingers always curl TOWARD the palm,
// so when fingers are bent, the fingertips move to the palm side.
// Returns +1 (palm is +z), -1 (palm is -z), or 0 (fingers too straight to tell).
export function palmSideFromCurl(P, frame) {
  let sum = 0, bend = 0;
  for (const [mcp, , , tip] of Object.values(FINGERS)) {
    sum += dot(sub(P[tip], P[mcp]), frame.z);
    bend += angleBetween(sub(P[mcp + 1], P[mcp]), sub(P[mcp + 2], P[mcp + 1]));
  }
  if (bend / 4 < 0.5) return 0;   // average middle-joint bend under ~29 degrees: not sure yet
  return Math.sign(sum) || 0;
}

// ---------- Step 3: joint angles ----------
// palmSide: +1 or -1 (see above). Returns angles in radians.
export function jointAngles(P, frame, palmSide) {
  const n = scale(frame.z, palmSide);           // unit vector pointing out of the PALM
  const out = {};

  for (const [name, [mcp, pip, dip, tip]] of Object.entries(FINGERS)) {
    const bone1 = sub(P[pip], P[mcp]);           // first finger bone
    const bone2 = sub(P[dip], P[pip]);
    const bone3 = sub(P[tip], P[dip]);
    const b1 = normalize(bone1);

    // Split the bone into two parts: the part lying flat in the palm plane,
    // and the part sticking out of the palm (along n).
    const flat = sub(b1, scale(frame.z, dot(b1, frame.z)));

    // Spread (abduction): side-to-side angle, measured flat in the palm plane.
    const spread = Math.atan2(dot(flat, frame.x), dot(flat, frame.y));

    // Knuckle bend (MCP flex): how far the bone tips out of the palm plane toward the palm.
    // atan2 keeps the sign, so bending backward gives a negative angle.
    const mcpFlex = Math.atan2(dot(b1, n), length(flat));

    out[name] = {
      mcp: mcpFlex,
      pip: angleBetween(bone1, bone2),           // middle joint
      dip: angleBetween(bone2, bone3),           // top joint
      spread,
    };
  }

  // Thumb: three bends, plus how far it swings over the palm (opposition)
  const t0 = sub(P[2], P[1]), t1 = sub(P[3], P[2]), t2 = sub(P[4], P[3]);
  const meta = sub(P[1], P[0]);
  const tb = normalize(t0);
  out.thumb = {
    cmc: angleBetween(meta, t0),
    mcp: angleBetween(t0, t1),
    ip: angleBetween(t1, t2),
    // positive = thumb tips toward the palm side
    oppose: Math.atan2(dot(tb, n), dot(tb, scale(frame.x, -1))),
  };
  return out;
}

// How closed the hand is, 0 (open) to 1 (fist). Average of the middle joints.
export function gripAmount(angles) {
  const fingers = ["index", "middle", "ring", "pinky"];
  const avg = fingers.reduce((s, f) => s + angles[f].pip + angles[f].mcp * 0.6, 0) / fingers.length;
  return Math.min(1, Math.max(0, avg / 2.4));
}

export const deg = rad => Math.round(rad * 180 / Math.PI);
