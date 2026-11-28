// =====================================================
// TRACKER: finds your hand in the webcam using Google's MediaPipe
// It returns 21 points for your hand, about 30 times per second.
// =====================================================
import { FilesetResolver, HandLandmarker } from "../lib/mediapipe/vision_bundle.mjs";

// The trained AI model that recognizes hands (about 7 MB).
// If you download it into the models/ folder, Haath works without internet.
const LOCAL_MODEL = "./models/hand_landmarker.task";
const REMOTE_MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

async function pickModel() {
  try {
    const r = await fetch(LOCAL_MODEL, { method: "HEAD" });
    if (r.ok) return LOCAL_MODEL;
  } catch (e) { /* not there, use the online one */ }
  return REMOTE_MODEL;
}

export async function createTracker(onStatus = () => {}) {
  onStatus("Loading the hand-tracking engine…");
  const vision = await FilesetResolver.forVisionTasks("./lib/mediapipe/wasm");
  const modelAssetPath = await pickModel();
  onStatus("Loading the hand model…");

  const options = delegate => ({
    baseOptions: { modelAssetPath, delegate },
    runningMode: "VIDEO",
    numHands: 1,
    minHandDetectionConfidence: 0.6,
    minHandPresenceConfidence: 0.6,
    minTrackingConfidence: 0.5,
  });

  let landmarker;
  try {
    landmarker = await HandLandmarker.createFromOptions(vision, options("GPU"));   // fast: uses the graphics card
  } catch (e) {
    landmarker = await HandLandmarker.createFromOptions(vision, options("CPU"));   // backup for older computers
  }
  return {
    // video: the <video> element, time: a timestamp in ms that keeps increasing
    detect: (video, time) => landmarker.detectForVideo(video, time),
  };
}
