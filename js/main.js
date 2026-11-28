// =====================================================
// MAIN: connects the webcam, the math and the robot
//   webcam frame -> tracker (21 points) -> kinematics (angles) -> robot hand
// =====================================================
import * as THREE from "three";
import { OrbitControls } from "three/addons/OrbitControls.js";
import { RobotHand } from "./robotHand.js";
import { toPoints, palmFrame, palmSideFromCurl, jointAngles } from "./kinematics.js";
import { createTracker } from "./tracker.js";

const $ = id => document.getElementById(id);

// ---------- 1. The 3D scene ----------
const box = $("stage");
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
box.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 50);
const HOME = new THREE.Vector3(0, 0.25, 4.6);
camera.position.copy(HOME);

scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x182238, 1.2));
const key = new THREE.DirectionalLight(0xffffff, 2.2);
key.position.set(2.5, 4, 4);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
key.shadow.radius = 6;
scene.add(key);
const rim = new THREE.PointLight(0x5aa0ff, 14, 12);
rim.position.set(-3, 1.5, -2.5);
scene.add(rim);

// soft shadow on an invisible floor + a glowing base disc
const floor = new THREE.Mesh(new THREE.CircleGeometry(3, 64), new THREE.ShadowMaterial({ opacity: 0.28 }));
floor.rotation.x = -Math.PI / 2; floor.position.y = -1.25; floor.receiveShadow = true;
scene.add(floor);
const disc = new THREE.Mesh(new THREE.RingGeometry(0.9, 0.93, 96), new THREE.MeshBasicMaterial({ color: 0x5aa0ff, transparent: true, opacity: 0.35 }));
disc.rotation.x = -Math.PI / 2; disc.position.y = -1.24;
scene.add(disc);

const robot = new RobotHand();
scene.add(robot.group);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.enablePan = false;
controls.minDistance = 2.5;
controls.maxDistance = 9;
controls.target.set(0, 0, 0);

function resize() {
  const w = box.clientWidth, h = box.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(box);
resize();

// ---------- 2. Settings from the buttons ----------
let mirror = true;      // move like a reflection
let flip = 1;           // manual fix if the palm faces the wrong way
let learned = 1;        // automatic fix, learned when you curl your fingers

$("mirrorBtn").addEventListener("click", e => {
  mirror = !mirror;
  e.currentTarget.setAttribute("aria-pressed", String(mirror));
  document.querySelector(".cam-box").classList.toggle("plain", !mirror);
});
$("flipBtn").addEventListener("click", () => { flip *= -1; });
$("viewBtn").addEventListener("click", () => { camera.position.copy(HOME); controls.target.set(0, 0, 0); });

// ---------- 3. Handling one frame of tracking results ----------
const status = (text, live = false) => { $("status").textContent = text; $("status").classList.toggle("live", live); };

export function handleHand(worldLandmarks, handedness) {
  if (!worldLandmarks) { robot.setTarget(null); return; }
  const P = toPoints(worldLandmarks, mirror);
  const frame = palmFrame(P);
  // first guess from which hand it is, then trust the fingers when they curl
  const guess = (handedness === "Right" ? -1 : 1) * (mirror ? 1 : -1);
  const fromCurl = palmSideFromCurl(P, frame);
  if (fromCurl !== 0) learned = fromCurl * guess;
  const side = guess * learned * flip;
  robot.setTarget(jointAngles(P, frame, side), frame, side);
}

// ---------- 4. The webcam overlay (green dots and lines) ----------
const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],
  [9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
const overlay = $("overlay"), octx = overlay.getContext("2d");
function drawOverlay(points) {
  const w = overlay.width = overlay.clientWidth * devicePixelRatio;
  const h = overlay.height = overlay.clientHeight * devicePixelRatio;
  octx.clearRect(0, 0, w, h);
  if (!points) return;
  // the video is "cover"-fitted, so match its crop
  const vw = video.videoWidth || 640, vh = video.videoHeight || 480;
  const s = Math.max(w / vw, h / vh), ox = (w - vw * s) / 2, oy = (h - vh * s) / 2;
  const X = p => ox + p.x * vw * s, Y = p => oy + p.y * vh * s;
  octx.lineWidth = 3 * devicePixelRatio; octx.strokeStyle = "rgba(90,160,255,.9)"; octx.lineCap = "round";
  for (const [a, b] of BONES) { octx.beginPath(); octx.moveTo(X(points[a]), Y(points[a])); octx.lineTo(X(points[b]), Y(points[b])); octx.stroke(); }
  points.forEach((p, i) => {
    octx.beginPath(); octx.arc(X(p), Y(p), (i % 4 === 0 && i ? 6 : 4) * devicePixelRatio, 0, Math.PI * 2);
    octx.fillStyle = i % 4 === 0 && i ? "#ffd60a" : "#ffffff"; octx.fill();
  });
}

// ---------- 5. Starting the camera ----------
const video = $("video");
let tracker = null, lastVideoTime = -1, frames = 0, fpsTime = performance.now();

$("startBtn").addEventListener("click", async () => {
  $("startBtn").disabled = true;
  try {
    status("Asking for the camera…");
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" }, audio: false });
    video.srcObject = stream;
    await video.play();
    $("camStart").classList.add("gone");
    tracker = await createTracker(msg => status(msg));
    status("Show your hand to the camera");
  } catch (e) {
    console.error(e);
    $("startBtn").disabled = false;
    status(e.name === "NotAllowedError" ? "Camera blocked. Allow it in the address bar, then try again."
      : location.protocol === "file:" ? "Open this page with a local server (see README)."
      : /fetch|network/i.test(e.message || "") ? "Couldn't download the hand model. Check your internet, then press Start again."
      : "Couldn't start: " + (e.message || e));
  }
});

// ---------- 6. The loop: runs every screen refresh ----------
const clock = new THREE.Clock();
function loop() {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (tracker && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    const res = tracker.detect(video, performance.now());
    if (res.worldLandmarks?.length) {
      const hand = res.handedness?.[0]?.[0]?.categoryName || "Right";
      handleHand(res.worldLandmarks[0], hand);
      drawOverlay(res.landmarks[0]);
      status(`Tracking your ${hand.toLowerCase()} hand`, true);
    } else {
      handleHand(null);
      drawOverlay(null);
      status("Show your hand to the camera");
    }
    frames++;
  }
  if (performance.now() - fpsTime > 1000) {
    $("fps").textContent = tracker ? `${frames} fps` : "";
    frames = 0; fpsTime = performance.now();
  }
  robot.update(dt);
  disc.material.opacity = 0.25 + 0.15 * Math.sin(performance.now() / 600);
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// For testing without a webcam: window.haath.feed(worldLandmarks, "Right")
window.haath = { feed: handleHand, robot };
