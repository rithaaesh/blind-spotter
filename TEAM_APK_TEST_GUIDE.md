# Blind Turn Live APK — Team Test Guide

**Purpose:** guide team members through installing and testing the Android proof-of-concept APK.

**Status:** software demonstration only. This APK is **not validated for road use**, real vehicle detection, speed accuracy, direction accuracy, collision-risk accuracy, or safety decisions.

**Repository:** https://github.com/rithaaesh/blind-spotter

**GitHub commit used for this test build:** `7e687bb0ceb474f57b1634387dba233ecea815cf`

**APK file:** `dist/blind-turn-live.apk`

**GitHub file page:** https://github.com/rithaaesh/blind-spotter/blob/main/dist/blind-turn-live.apk

---

## 1. What this project has done

The project currently provides:

- A native Android WebView test app.
- A local live-camera interface with explicit Start and Stop controls.
- Rear-camera preference.
- A local preview; raw camera frames remain on the phone.
- A local YOLOv8n ONNX model and ONNX Runtime Web runtime.
- A real ONNX model-inference path.
- Synthetic/manual detection input for interface testing.
- Calibrated ground-plane geometry and tracking interfaces.
- Position, speed, and direction calculations from labeled detection boxes.
- Manual WebRTC offer/answer pairing with no third-party signaling.
- Heartbeat, stale-link, camera, processing, and peer fault handling.
- A collision-risk indication for fresh, valid, opposing observations.
- A debug APK for Android 8+ testing.

The app is a two-phone proof of concept. It is not a production road warning system.

---

## 2. What the APK does not prove

The APK does **not** prove:

- That real vehicles are detected accurately.
- That speed or direction is accurate.
- That position estimates are accurate.
- That collision-risk thresholds are safe.
- That two phones work reliably in the real world.
- That the app works across NAT/firewall/mobile-network conditions.
- That battery or thermal behavior is acceptable.
- That camera permission works on every phone/model.
- That the app is safe for road use.

The current APK is for controlled demonstration and interface testing only.

---

## 3. Download the APK

### Option A — Download from GitHub

1. Open the GitHub file page:
   https://github.com/rithaaesh/blind-spotter/blob/main/dist/blind-turn-live.apk
2. Sign in if GitHub asks.
3. Tap **Download raw file** or the download arrow.
4. Wait for the approximately 36.8 MB file to download.

### Option B — Transfer from the PC

1. Copy `dist\blind-turn-live.apk` from the project PC.
2. Transfer it to the phone by USB cable, approved file sharing, or another approved method.
3. Keep the original filename:
   `blind-turn-live.apk`

Do not download from an unofficial mirror.

---

## 4. Install on Android

Android 8 or newer is required.

1. Open the downloaded APK with a file manager.
2. If Android asks, allow **Install unknown apps** for that browser or file manager.
3. Tap **Install**.
4. Tap **Open**.
5. If Android asks for camera permission, tap **Allow**.

The APK is signed with the Android debug key. It is a test build, not a production release.

If Android blocks installation:

- Confirm the file is named `blind-turn-live.apk`.
- Use a file manager to open the file.
- Allow installation from that specific file manager.
- Do not disable Play Protect globally.

---

## 5. First launch — expected baseline

On first launch, the app should show:

- Overall safety state: `FAULT`
- Camera / processing: `STOPPED`
- Peer link: `NOT PAIRED`
- Risk interface: `UNAVAILABLE`
- Detector: `UNAVAILABLE`

This is intentional fail-safe behavior. The app does not start in a safe or clear state.

The page is labeled:

> LOCAL PROOF OF CONCEPT — NOT ROAD VALIDATED

---

## 6. Test A — Real local model/runtime loading

This test verifies that the local ONNX runtime and YOLOv8n model can load.

1. Open the app.
2. Scroll to **Camera**.
3. Confirm the local paths are:
   - Runtime: `/live/vendor/onnxruntime/ort.min.js`
   - Model: `/live/models/yolov8n.onnx`
4. Tap **Load local detector**.
5. Wait for:
   - Detector: `READY`
   - Detector runtime/model: `LOADED`

Expected result:

- The runtime and model load successfully.
- The app remains `FAULT` because camera, calibration, and peer health are not yet confirmed.

This test verifies browser/runtime integration only. It does not prove real vehicle detection.

---

## 7. Test B — Real model inference on generated input

This test runs the real local ONNX model on a generated 640x640 gray pattern.

1. After the detector is loaded, tap **Run generated test input**.
2. Read the status under the button.

Expected result:

```text
Generated test: REAL MODEL INFERENCE — 0 vehicle detections
```

The current generated-input test has produced zero detections. This is expected for the gray pattern and is not a failure of the model-loading path.

Important:

- This is real ONNX model inference.
- It is not a real vehicle.
- It is not a real camera image.
- It is not evidence of detection accuracy.

---

## 8. Test C — Camera permission and preview

Perform this test on each phone.

1. Tap **Start camera**.
2. Allow camera permission if Android asks.
3. Confirm a live preview appears.
4. Confirm the camera status is `CAMERA RUNNING`.
5. Rotate the phone or change the view slightly.
6. Tap **Stop camera**.
7. Confirm the camera status becomes `STOPPED`.

Expected:

- Camera permission denial results in `FAULT`.
- A stopped camera results in `FAULT`.
- A camera track ending or muting results in `FAULT`.
- A hidden/paused page results in `FAULT`.

Record:

- Phone model.
- Android version.
- Front/rear camera used.
- Whether the preview appeared.
- Whether camera permission was denied or granted.
- Any errors shown in the event log.

---

## 9. Test D — Apply a test calibration

The current calibration values are editable defaults. They are **not measured field calibration**.

For a local interface test, use:

- Calibration ID: `shared-road-calibration`
- Camera height: `1.5`
- Focal length: `800`
- Horizon Y: `180`
- Principal X: `320`
- Principal Y: `240`
- Road length: `100`

On phone A:

- Camera offset: `0`
- Road axis sign: `+1`

On phone B:

- Camera offset: `100`
- Road axis sign: `-1`

Tap **Apply calibration** on both phones.

Expected:

- Calibration status becomes `APPLIED`.
- The calibration ID is shown.

This only tests the geometry interface. It does not validate real camera calibration.

---

## 10. Test E — Local recovery

On a single phone, after:

- Camera is running.
- Detector is loaded.
- Calibration is applied.
- Processing is healthy.

Tap **Confirm local recovery**.

Expected:

- The local health is explicitly confirmed.
- The app can leave the latched local fault.
- The overall app may remain `FAULT` because no peer is connected/recovered.

Do not assume that a healthy heartbeat automatically clears a fault. Recovery is explicit.

---

## 11. Test F — Manual two-phone pairing

This test uses no third-party signaling, STUN, TURN, or external service.

Use two phones with the APK installed.

### Phone A

1. Tap **Create offer**.
2. Copy the offer JSON.
3. Send it to Phone B through a team chat or another approved local method.

### Phone B

1. Paste the offer JSON into **Paste offer JSON**.
2. Tap **Accept offer**.
3. Copy the answer JSON.
4. Send it to Phone A.

### Phone A

1. Paste the answer JSON into **Answer JSON**.
2. Tap **Apply answer**.

Expected:

- Both phones show `CONNECTED`.
- Both phones show a data-channel connected event.

If the data channel does not open:

1. Keep both phones on the same Wi-Fi network.
2. Disable VPNs.
3. Disable guest-network isolation or AP/client isolation.
4. Tap **Reset pairing** on both phones.
5. Create a fresh offer and answer.
6. Wait for `CONNECTED`.

The current APK uses host candidates only. It does not include STUN/TURN. It cannot reliably connect across different networks or NATs.

If the peer status shows `FAULT` with `data channel did not open`:

1. Confirm both phones are on the same Wi-Fi.
2. Tap **Reset pairing** on both phones.
3. Create a new offer and answer.
4. After `CONNECTED`, tap **Enable exchange**.
5. Wait up to 10 seconds for the data channel.

The app now waits for the data channel before sending heartbeats. It does not silently send before the channel opens.

No data is sent until both phones tap **Enable exchange**.

The app waits up to 10 seconds for the data channel to open. If it does not open, the peer is marked `FAULT` with `data channel did not open`.

---

## 12. Test G — Enable exchange and heartbeat

On both phones:

1. Tap **Enable exchange**.
2. Watch the event log.

Expected:

- `Exchange: ENABLED`
- Peer heartbeat messages are received.
- The peer status is connected.
- A stale heartbeat eventually produces `FAULT`.

The app sends only:

- Heartbeat status
- Observation status
- Fault status

It does not send raw camera frames.

---

## 13. Test H — Synthetic/manual collision-risk interface

This test uses synthetic/manual labeled detections. It does not use real vehicle detection.

Apply the same calibration from Test D first.

### Phone A — first detection

Paste this JSON into **Synthetic/manual detection input**:

```json
{
  "source": "synthetic",
  "vehicleId": "test-vehicle",
  "label": "vehicle",
  "confidence": 0.9,
  "box": {"x": 280, "y": 200, "width": 80, "height": 4},
  "detectorName": "synthetic-test"
}
```

Tap **Apply synthetic/manual detection**.

### Phone A — second detection

Paste:

```json
{
  "source": "synthetic",
  "vehicleId": "test-vehicle",
  "label": "vehicle",
  "confidence": 0.9,
  "box": {"x": 280, "y": 196, "width": 80, "height": 4},
  "detectorName": "synthetic-test"
}
```

Tap **Apply synthetic/manual detection** again.

### Phone B — first detection

Use the same first JSON above.

### Phone B — second detection

Use the same second JSON above.

Expected:

- Each phone produces a synthetic/manual local observation.
- Both phones exchange the observations.
- Both phones show `COLLISION-RISK`.
- The risk detail labels the result `SYNTHETIC/MANUAL`.

This is an interface test only. It is not a measured collision-risk result.

---

## 14. Test I — Stale-link fault

On one phone:

1. Tap **Disable exchange**.
2. On the other phone, wait for the heartbeat timeout.

Expected:

- The other phone shows `FAULT`.
- The reason is a stale heartbeat or link fault.
- A later heartbeat does not automatically clear the fault.

Use **Confirm peer recovery** only after a fresh confirmed healthy heartbeat.

---

## 15. Test J — Camera stop and processing fault

On a phone with camera running:

1. Tap **Stop camera**.

Expected:

- Camera status becomes `STOPPED`.
- The app enters `FAULT`.
- The fault remains latched.

To recover:

1. Start the camera again.
2. Load the detector again if required.
3. Apply calibration.
4. Tap **Confirm local recovery**.

No recovery should be considered automatic.

---

## 16. Test K — Hidden-page/paused-page behavior

1. Start the camera.
2. Move the app to the background or switch to another app.
3. Return to the app.

Expected:

- A hidden or paused page should show `FAULT`.
- The app should not silently resume as a safe state.

This test is important for fail-safe behavior.

---

## 17. What to record for every test

Create a simple team test log with:

- Test date/time.
- Tester name.
- Phone model.
- Android version.
- App version: `1.0`.
- APK SHA-256:
  `E4BDAEC878FFFB6F32D74265D841F50F1F8E3352054E88CA4737542509FB7CDF`
- Test name.
- Camera permission result.
- Detector load result.
- Pairing result.
- Expected result.
- Actual result.
- Screenshot/video.
- Error/event-log text.
- Pass/fail.
- Notes.

Do not record private camera frames or personal user data in the shared test log.

---

## 18. Current verified results

The current workspace has verified:

- `npm test`: 53/53 passed.
- `npm run live:check`: passed.
- `npm run demo:check`: passed.
- APK build: successful.
- APK signature verification: passed.
- APK contains the model, runtime, WASM, and live app assets.
- Browser runtime/model loading: passed.
- Browser generated-input real model inference: passed.
- Generated gray input result: zero vehicle detections.
- Desktop two-tab WebRTC pairing: connected and heartbeat exchange observed.
- Desktop stale-heartbeat fault: observed.
- Deterministic data-channel open, timeout, send gating, and reset tests: passed.

These are local software checks only.

---

## 19. Not yet verified

The following require physical team testing:

- Camera permission on the target phone models.
- Rear-camera behavior.
- Real camera preview and frame processing.
- Real vehicle detection accuracy.
- Real calibration accuracy.
- Position, speed, and direction accuracy.
- Collision-risk threshold accuracy.
- Two-phone pairing across physical phones.
- Mobile network/NAT/firewall behavior.
- Battery and thermal behavior.
- Background-page behavior.
- Road performance and safety.

Do not claim that any of these are validated until evidence is collected.

---

## 20. Team sign-off

For a test round to be considered complete:

- [ ] APK installed on each test phone.
- [ ] Camera permission test recorded.
- [ ] Detector load test passed.
- [ ] Generated-input model test recorded.
- [ ] Calibration test completed.
- [ ] Two-phone pairing completed.
- [ ] Heartbeat exchange completed.
- [ ] Synthetic collision-risk test completed.
- [ ] Stale-link fault test completed.
- [ ] Camera stop fault test completed.
- [ ] Screenshots/logs attached.
- [ ] Known limitations reviewed.
- [ ] No road-safety claim made.

---

## 21. Short team summary

The current APK demonstrates:

- Local YOLOv8n ONNX model loading.
- Real model inference on generated input.
- Camera preview and explicit camera controls.
- Calibrated geometry/tracking interfaces.
- Manual two-phone WebRTC pairing.
- Heartbeat/fault behavior.
- Synthetic/manual collision-risk interface.

It does not yet demonstrate:

- Real vehicle detection accuracy.
- Real calibrated speed/direction accuracy.
- Real two-phone field performance.
- Road safety.

The app must remain labeled a **prototype, not for road use**.
