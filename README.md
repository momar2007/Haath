# Haath
A 3D robot hand that copies your hand in real time through the webcam. Built with MediaPipe hand tracking, vector math (joint angles from dot products) and three.js forward kinematics. Haath (ہاتھ) means "hand" in Urdu.
<p>
  <img width="49%" alt="Haath: the robot hand copying a peace sign through the webcam" src="https://github.com/user-attachments/assets/537088cf-a6cf-4b0c-9e22-801c3f25be20" />
  <img width="49%" alt="Haath: front view of the robot hand following my hand through the webcam" src="https://github.com/user-attachments/assets/6819ea44-7e98-4053-9733-d6e837fbbb18" />
</p>

**Try it live:** https://momar2007.github.io/haath (Chrome, with a webcam)

Made by Muhammad Mahmood.

---

## How it works

```
webcam frame → tracker.js → 21 points → kinematics.js → joint angles → robotHand.js → 3D robot
```

1. **Find** (`js/tracker.js`): Google's MediaPipe AI model finds 21 points on your hand, about 30 times per second.
2. **Measure** (`js/kinematics.js`): vector math turns the points into joint angles.
   - Each bone is a vector: `bone = point B − point A`
   - The bend between two bones comes from the **dot product**: `angle = acos( (a · b) / (|a| |b|) )`
   - The palm gets its own x, y, z directions (built with the **cross product**), so the angles stay correct when you turn your hand.
3. **Move** (`js/robotHand.js`): **forward kinematics**. Each joint is nested inside the one before it, so bending a knuckle moves the whole finger after it.
4. **Smooth:** every angle eases toward its target (`1 − e^(−k·dt)`), so the motion is smooth instead of jittery.

The joint-angle math is checked by `tests/kinematics.test.mjs`, which builds 2,000 fake hands with known angles and confirms the code recovers them (`node tests/kinematics.test.mjs`).

## Known limitations

- **Thumb:** a real thumb's base joint (the CMC) is a saddle joint that tilts two ways and also twists to face the fingers. The robot uses a simpler thumb, so some thumb poses aren't reproduced accurately.
- **Hidden fingers (occlusion):** a webcam is a single 2D camera, so MediaPipe has to estimate depth. When fingers block each other or the hand turns sideways, the estimate can be wrong and the robot copies the error.
- **Lighting:** tracking gets worse in dim light, when the edges of the fingers are hard to see.
- **Smooth vs. responsive:** the webcam runs at about 30 frames per second, and the smoothing that removes jitter also adds a small delay. Making it both smooth and snappy is the next improvement.

## Run it on your own computer

Pages that use the camera must be opened through a local server (double-clicking `index.html` won't work).

1. Download or clone this repository.
2. Open a terminal in the folder and run `py -m http.server 8000` (Windows) or `python3 -m http.server 8000` (Mac).
3. In Chrome, go to **http://localhost:8000** and press **Start camera**.

The hand-tracking model (about 7 MB) downloads from Google the first time. To work offline, create a `models` folder and save
[hand_landmarker.task](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) inside it.

If the robot shows the back of its hand, make a fist once (it learns which side is your palm) or press **Flip palm**.

## Files

| File | What it does |
|---|---|
| `index.html`, `style.css` | The page and its design |
| `js/main.js` | Connects everything: camera, 3D scene, buttons, the main loop |
| `js/tracker.js` | Runs MediaPipe hand tracking on the webcam |
| `js/kinematics.js` | The math: 21 points → palm frame → joint angles |
| `js/robotHand.js` | The 3D robot hand and its joints |
| `tests/kinematics.test.mjs` | Checks the joint-angle math on 2,000 fake hands |
| `lib/` | three.js and MediaPipe, included so the project runs anywhere |

## Credits
- Hand tracking: [MediaPipe](https://developers.google.com/mediapipe) by Google (Apache 2.0)
- 3D graphics: [three.js](https://threejs.org) (MIT)
- Urdu lettering: Noto Nastaliq Urdu (SIL Open Font License)
