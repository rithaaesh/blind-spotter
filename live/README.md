# Two-phone live-camera proof of concept

This is a local, symmetric two-phone proof of concept. It is **not validated for road use**.

The page on both phones is the same: `live/phone.html`. Each phone can start its own camera preview, apply calibration, use a synthetic/manual detection input, pair manually through WebRTC, exchange observations, and show a collision-risk indication.

## Current implementation

- Explicit Start/Stop camera controls.
- Rear-camera preference with `facingMode: environment`.
- Local preview only.
- Raw camera frames stay on the phone and are never sent.
- Manual WebRTC offer/answer pairing with no third-party signaling.
- Data-channel open wait, timeout, diagnostics, and explicit pairing reset.
- No ICE servers, STUN, TURN, or external service.
- Explicit exchange enable/disable.
- Heartbeat, stale-link, and fault status.
- Local and peer fault handling.
- Calibrated ground-plane geometry interface.
- Deterministic tracking interface that estimates position/speed/direction from labeled detector boxes.
- Collision-risk interface for fresh, valid, opposing observations.
- Synthetic/manual test input clearly labeled as test-only.
- Optional user-enabled audible alert.
- A real YOLOv8n ONNX adapter with mocked-runtime tests.
- Explicit local runtime/model loading and local recovery confirmation.

## Real detector status

The local YOLOv8n ONNX runtime/model files are integrated. The live page starts in `FAULT` and shows `Detector: UNAVAILABLE` until the local runtime/model is loaded explicitly.

The page does not infer a vehicle, direction, speed, or danger from simple motion. The synthetic/manual input is only for exercising the interfaces.

## Recommended detector/runtime seam

The integration seam is `YOLOv8OnnxDetectorAdapter` in `live/detector.js`, with `TrackManager` in `live/logic.js`.

Recommended pretrained detector:

- **Ultralytics YOLOv8n pretrained COCO**
- Official source: https://github.com/ultralytics/ultralytics
- License: AGPL-3.0
- Approximate ONNX model size: about 12 MB
- The model/runtime is downloaded and installed in this project-local environment only after approval.

Recommended browser runtime:

- **ONNX Runtime Web**
- Official source: https://onnxruntime.ai/docs/tutorials/web/
- Runtime source: https://github.com/microsoft/onnxruntime
- License: MIT
- Runtime bundle size is not measured here.

Integration:

1. Export YOLOv8n to ONNX.
2. Host the model from a trusted HTTPS origin.
3. Implement `DetectorAdapter.detect(imageData)` with ONNX Runtime Web.
4. Parse `car`, `motorcycle`, `bus`, and `truck` detections as explicit vehicle detections.
5. Pass labeled boxes with confidence to `GroundPlaneCalibration` and `TrackManager`.
6. Send only validated observation JSON, never raw frames.
7. Keep the real detector provenance and calibration ID in the observation.

The local model/runtime files are present, and real ONNX model inference was verified on a generated 640x640 gray input. Detection accuracy, phone performance, calibration, speed, direction, and road performance remain unmeasured.

The exact official artifact URLs, hashes, licenses, package integrity, dependency versions, and reproducible export steps are in `ARTIFACTS.md`.

The browser integration is implemented in `live/detector.js`:

- `YOLOv8OnnxDetectorAdapter` accepts an injected ONNX Runtime Web object.
- `loadLocalRuntime()` loads only a same-origin local script path.
- The adapter preprocesses camera frames into YOLOv8's 640x640 RGB CHW tensor.
- It parses `[1,84,N]` or `[1,N,84]` YOLOv8 output.
- It keeps only `car`, `motorcycle`, `bus`, and `truck`.
- It applies confidence filtering and NMS.
- It labels output `source: "real"` only when the local runtime/model has been loaded.

The live page does not load a runtime or model automatically. The **Load local detector** button requires:

- A same-origin runtime URL such as `/live/vendor/onnxruntime/ort.min.js`.
- A same-origin model URL such as `/live/models/yolov8n.onnx`.
- A model/version identifier such as `yolov8n-v8.3.0-ultralytics-8.4.256-opset12`.

No CDN is used.

## Secure context and phone setup

`getUserMedia` requires:

- `https://` on a trusted host, or
- `http://localhost` for a local desktop browser.

Ordinary LAN HTTP does not work on a phone. Do not bypass browser warnings. For real phone use, serve the page from a trusted HTTPS host that you control. This repository does not publish or configure one.

The local server binds only to `127.0.0.1`:

```powershell
npm run live
```

Open `http://127.0.0.1:4173/live/phone.html` on the desktop. For real phones, use a trusted HTTPS host. A trusted host is required before camera permission can be granted.

For trusted HTTPS phone deployment, place the integrated local artifacts on the trusted HTTPS origin:

```text
/live/vendor/onnxruntime/ort.min.js
/live/vendor/onnxruntime/ort-wasm-simd-threaded.jsep.*
/live/vendor/onnxruntime/ort-wasm-simd-threaded.*
/live/models/yolov8n.onnx
```

The exact official artifact URLs and licenses are in `ARTIFACTS.md`.

For real two-phone deployment:

- Both phones need camera permission.
- Both phones need a working trusted HTTPS origin.
- Both phones need the same calibration approach and shared road coordinate.
- The phones need a direct WebRTC path. Host candidates may work on a local network, but NAT/firewall traversal is not provided.
- No third-party signaling, STUN, TURN, or external service is included.
- A real detector/runtime and calibration are required before real observations can be claimed.

## Manual pairing

The same page is used on both phones:

1. Start the local server or open the trusted HTTPS host.
2. Open `/live/phone.html` on both phones.
3. On phone A, click **Create offer**.
4. Copy the offer JSON to phone B.
5. On phone B, paste the offer and click **Accept offer**.
6. Copy the answer JSON to phone A.
7. On phone A, paste the answer and click **Apply answer**.
8. Verify `CONNECTED` on both.
9. Click **Enable exchange** on both.

The data channel sends only heartbeat, observation, and fault status messages. It never sends raw frames.

The app waits up to 10 seconds for the data channel to open. If it does not open, the peer is marked `FAULT` with `data channel did not open`.

Use **Reset pairing** after a failed attempt, then create a fresh offer.

For physical phones:

- Put both phones on the same Wi-Fi network.
- Disable VPNs and guest-network isolation.
- Keep both phones on the same local network.
- If the data channel does not open, the current host-candidate-only design cannot cross NAT or different networks.
- No STUN/TURN or external signaling service is included.

See `manual-pairing-test.md` for a reproducible two-tab test with synthetic/manual observations.

## Calibration

The current geometry is a simple ground-plane pinhole approximation:

- Camera height
- Focal length
- Horizon
- Principal point
- Camera offset
- Road axis sign
- Road length

The calibration is not inferred from motion. It must be measured and recorded. The same calibration ID is used for a shared road coordinate. Real camera calibration, lens distortion, pitch, roll, road curvature, occlusion, and phone mounting remain unvalidated.

## Fault behavior

The prototype starts in `FAULT`. It shows `FAULT` for:

- Permission denial
- Track end or mute
- Stalled frames
- Hidden or paused page
- Processing errors
- Missing or stale heartbeat
- Disconnected or failed link
- Invalid peer message
- Real detector unavailable
- Detector runtime/model load failure
- Detector inference timeout or processing error
- Missing calibration
- Missing camera frame

Faults remain latched until explicit recovery with confirmed health. A later healthy heartbeat does not automatically clear a fault.

The live page has separate **Confirm local recovery** and **Confirm peer recovery** actions. Local recovery requires confirmed camera, detector, calibration, and processing health. Peer recovery requires a fresh confirmed healthy peer heartbeat.

## Peer clock and observation freshness

The peer protocol uses a heartbeat echo to estimate clock offset:

- Local send time
- Peer receive time
- Peer send time
- Local receive time

The implementation uses the midpoint offset and an RTT/2 uncertainty bound. It also adds a conservative drift allowance and rejects:

- Clock jumps over 500 ms
- Drift over 1000 ppm
- Estimates older than 5 seconds
- Missing, negative, out-of-order, or unbounded age

Peer observations are gated with the conservative upper age bound, not only the midpoint age. A fast peer clock cannot make an old observation look fresh. Unknown age is `UNAVAILABLE`; it is never converted to a safe/clear result.

These assumptions are not a network-time protocol and are not validated across physical phones. Asymmetric delay, clock drift, network scheduling, page suspension, and phone clock changes can make the bound invalid. When the bound cannot be justified, the UI returns unavailable or `FAULT`.

## Future pitch only

CCTV plus roadside LED is a future pitch. It is not implemented in this repository.

## Tests and limitations

Exact local results from the current workspace:

- `npm test`: 50/50 passed.
- `npm run live:check`: passed; verified 6 live-page resources.
- Browser check: the live page rendered with `FAULT`, `UNPAIRED`, and `RISK UNAVAILABLE`.
- Browser model check: the local runtime and YOLOv8n ONNX model loaded; a generated 640x640 gray input produced real model inference with zero vehicle detections.
- Browser two-tab check: manual offer/answer pairing produced `CONNECTED` on both tabs and heartbeat exchange was observed. A stale-heartbeat fault was also observed.
- Deterministic peer tests cover data-channel open wait, timeout, send gating, and pairing reset.

Local tests cover:

- Ground-plane calibration
- Tracking speed/direction estimation from labeled calibrated detections
- Fresh, stale, and out-of-order observation handling
- Collision-risk calculation
- Peer protocol validation
- Heartbeat timeout
- Latched processing failure
- Detector unavailable behavior
- Mocked YOLOv8 output parsing and vehicle-class filtering
- Mocked ONNX Runtime Web session initialization and inference
- Real ONNX model inference on a generated input in the local Python environment
- Browser runtime/model loading and generated-input inference
- CHW preprocessing and NMS
- Stale track removal and out-of-order track updates
- Live page resource references
- Integrated model/runtime artifact hashes and exact browser dependency version

Not tested here:

- Real two-phone camera permissions
- Real two-phone WebRTC pairing across physical phones
- Real phone network traversal
- Real detector accuracy
- Real calibration accuracy
- Speed/direction accuracy
- Collision-risk accuracy
- Road safety
- Battery, thermal, or environmental reliability

The browser two-tab check was on desktop loopback. It did not test physical phones, trusted HTTPS, real camera permissions, real detection, or real road conditions.

The prototype is explicitly not validated for road use.
