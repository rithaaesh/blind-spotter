# Handoff: two-phone live road-safety demo

## User goal

Build a practical two-phone proof of concept for a blind bend:

- Each phone observes the opposite road approach through its own live camera.
- Each phone recognizes a vehicle, estimates its position and speed from a calibrated view, and produces a labeled observation.
- The phones exchange only observations, heartbeat status, and fault status over an explicit manual WebRTC data channel.
- Both phones show a collision-risk indication when fresh observations indicate opposing, closing traffic.
- Raw camera frames stay on each phone.
- If a real detector, calibration, input, or link is unavailable or stale, the UI must show unavailable or `FAULT`, never a fabricated safe value.
- CCTV plus a roadside LED is a future pitch only. It is not implemented.

The project is explicitly not validated for road use. Detection, speed accuracy, direction accuracy, collision-risk accuracy, and road safety have not been measured.

## What already works

### Existing offline project

The original offline simulation and tests are preserved:

- `src/state-machine.js`: five-state fail-safe state machine.
- `src/simulator.js`: deterministic CLI simulation and CSV event log.
- `demo/`: offline visual demo with scripted scenarios.
- `src/observation-log.js`: simulated/manual rider-speed log.
- `test/`: existing state, simulation, demo, and observation tests.

The existing state machine starts in `FAULT`, treats unknown/missing health as unhealthy, latches faults, and requires explicit confirmed recovery.

### Live two-phone proof-of-concept files

- `live/phone.html`: symmetric phone-friendly UI.
- `live/live.css`: mobile layout.
- `live/phone.js`: camera controls, status rendering, synthetic/manual input, pairing controls, heartbeat, stale-link handling, and risk display.
- `live/logic.js`: pure calibration, tracking, observation validation, risk, freshness, peer protocol, and safety-controller interfaces.
- `live/peer.js`: manual WebRTC offer/answer and data-channel wrapper.
- `live/check.js`: static resource/content regression check.
- `test/live.test.js`: deterministic geometry, tracking, risk, freshness, protocol, fail-safe, and detector-unavailable tests.
- `live/manual-pairing-test.md`: reproducible two-tab/manual pairing procedure.
- `live/README.md`: detailed setup, limitations, and detector/runtime recommendation.

### Current live behavior

The live page currently:

- Uses the same page on both phones.
- Offers explicit Start/Stop camera controls.
- Prefers the rear camera with `facingMode: environment`.
- Shows a local preview only.
- Keeps raw camera frames on the device.
- Uses manual WebRTC offer/answer JSON with no third-party signaling.
- Uses no ICE servers, STUN, TURN, or external service.
- Sends only heartbeat, observation, and fault status messages.
- Requires explicit exchange enablement.
- Shows `FAULT` for permission denial, track end/mute, stalled frames, hidden/paused page, processing errors, stale/disconnected peer links, invalid peer messages, and unavailable real detection.
- Uses a 2.5-second peer heartbeat timeout.
- Keeps faults latched until explicit recovery with confirmed health.
- Uses optional user-enabled audible alerts.
- Has a synthetic/manual detection input for testing.
- Has a calibrated ground-plane geometry/tracking/risk interface.

The local YOLOv8n ONNX runtime/model files are integrated. The live UI still starts in `FAULT` and does not claim a vehicle, direction, speed, or danger from camera motion alone. The real model has been loaded and run on a generated gray input in the browser, but real camera/road evidence is not present.

### Exact local validation already observed

From the current workspace:

- `npm test`: 50/50 passed.
- `npm run live:check`: passed; verified 6 live-page resources.
- `npm run demo:check`: passed; verified 4 existing offline-demo resources.
- `npm run simulate`: completed and wrote 16 events.
- Browser live-page check: rendered `FAULT`, `UNPAIRED`, and `RISK UNAVAILABLE`.
- Browser model check: local runtime/model loaded and generated 640x640 input returned zero vehicle detections.
- Desktop two-tab browser check: manual offer/answer pairing reached `CONNECTED` on both tabs, heartbeat exchange was observed, and stale-heartbeat `FAULT` was observed.

The browser two-tab test was local desktop loopback only. It was not a physical two-phone test.

## What is only simulated or unverified

### Not implemented

- Real detector accuracy or real camera/road inference.
- Real vehicle recognition from live camera frames.
- Real position, direction, or speed estimation.
- Real camera calibration from a measured phone mounting.
- Real road-coordinate alignment between phones.
- Real two-phone camera permissions.
- Real two-phone WebRTC connectivity across phones, NATs, firewalls, or mobile networks.
- Trusted HTTPS hosting for real phones.
- Real controlled-road or field validation.
- Rider alert hardware.
- CCTV or roadside LED hardware.
- Road-deployment approval or safety certification.

### Synthetic/manual test inputs

`live/phone.html` accepts synthetic/manual labeled detection boxes. These are test inputs only. They exercise:

- Ground-plane position conversion.
- Tracking association.
- Speed and direction calculation.
- Collision-risk evaluation.
- Manual WebRTC observation exchange.

They are not real detections and must not be presented as field evidence.

### Current risk logic

`live/logic.js` calculates risk only when:

- Both observations are valid.
- Both observations are fresh.
- Both observations have confidence at least 0.5.
- Calibration IDs match.
- Direction is opposing.
- Relative distance is at most 20 m.
- Time-to-collision is at most 3 seconds.

These thresholds are prototype constants, not validated road thresholds. The current result can be `collision-risk`, `not-confirmed`, or `unavailable`; it is not a safe-road claim.

### Current calibration limitations

`GroundPlaneCalibration` is a simple ground-plane pinhole approximation. It does not yet validate:

- Lens distortion.
- Camera pitch and roll.
- Phone mount variation.
- Road curvature.
- Occlusion.
- Camera-to-road coordinate alignment.
- Real focal length or principal point.
- Real road length or camera offset.

The values in the UI are editable defaults, not measured calibration.

## Exact paths and commands

Run from `D:\iit-hackathon`.

### Tests

```powershell
npm test
```

This runs all Node tests, including `test/live.test.js`, existing offline tests, and observation tests.

### Live resource check

```powershell
npm run live:check
```

This verifies the live HTML's actual CSS and JS resource references and content markers.

### Local live server

```powershell
npm run live
```

The server binds only to `127.0.0.1`:

```text
http://127.0.0.1:4173/live/phone.html
```

This local URL is suitable only for desktop loopback testing. Ordinary LAN HTTP does not meet phone `getUserMedia` secure-context requirements.

### Existing offline demo and simulation

```powershell
npm run demo
npm run demo:check
npm run simulate
```

The existing offline demo is separate from the live proof of concept.

### Reproducible two-tab pairing test

Follow:

```text
D:\iit-hackathon\live\manual-pairing-test.md
```

It describes offer/answer copy/paste, explicit exchange enablement, synthetic/manual observations, and stale-heartbeat fault behavior.

## Detector/runtime recommendation

The current project does not download or install a model/runtime. Downloading or installing them needs explicit user approval.

### Recommended detector

- **Ultralytics YOLOv8n pretrained COCO**
- Official source: https://github.com/ultralytics/ultralytics
- License: AGPL-3.0
- Approximate ONNX model size: about 12 MB
- Model accuracy and phone performance are not measured here.

The detector should identify `car`, `motorcycle`, `bus`, and `truck` as explicit vehicle detections. It must emit labeled boxes and confidence values.

### Recommended browser runtime

- **ONNX Runtime Web**
- Official docs/source: https://onnxruntime.ai/docs/tutorials/web/
- Runtime source: https://github.com/microsoft/onnxruntime
- License: MIT
- Runtime bundle size is not measured here.

### Integration seam

The current seam is:

- `YOLOv8OnnxDetectorAdapter` in `live/detector.js`.
- `TrackManager` in `live/logic.js`.
- `applyDetection()` and `processDetectorFrame()` in `live/phone.js`.

The next integration should:

1. The model/runtime are already integrated locally.
2. Deploy the same local files from a trusted HTTPS origin.
3. Keep real detector outputs explicitly labeled with detector name, model version, confidence, timestamp, and provenance.
4. Pass only those labeled detections to `GroundPlaneCalibration` and `TrackManager`.
5. Keep raw camera frames on the phone.
6. Send only validated observation JSON over the data channel.
7. Mark observations `source: "real"` only after a real detector/runtime is actually active.

Do not use motion alone as a vehicle detector.

## Prioritized checklist

### Priority 0: Approve and prepare the real detector/runtime

- [x] User approved downloading/installing the YOLOv8n ONNX model and ONNX Runtime Web.
- [x] Project-local Python environment created.
- [x] Official YOLOv8n weights downloaded and exported to ONNX.
- [x] ONNX Runtime Web 1.31.1 installed locally.
- [x] Runtime/model files copied into `live/vendor` and `live/models`.
- [ ] Confirm the exact production model-hosting location and trusted HTTPS origin.
- [ ] Record real-device model/runtime validation.

### Priority 1: Integrate real detection without weakening fail-safe behavior

- [ ] Extract frames locally from the video element/canvas.
- [ ] Run inference on-device through ONNX Runtime Web.
- [ ] Validate detector outputs and confidence.
- [ ] Map only `car`, `motorcycle`, `bus`, and `truck` to explicit vehicle labels.
- [ ] Preserve detector name, model version, confidence, timestamp, and provenance.
- [ ] Show `FAULT` for detector load failure, inference error, timeout, invalid output, or missing calibration.
- [ ] Keep raw frames local.
- [ ] Add deterministic tests for valid, invalid, missing, stale, and out-of-order detector output.

### Priority 2: Calibrate geometry and speed estimation

- [ ] Use a measured camera height, focal length, horizon, principal point, camera offset, road-axis sign, and road length.
- [ ] Record a calibration ID and calibration date/version.
- [ ] Use the same shared road coordinate and calibration ID on both phones.
- [ ] Validate phone mount repeatability.
- [ ] Measure lens distortion, pitch, roll, and road curvature.
- [ ] Validate position against ground-truth reference points.
- [ ] Validate speed against independent ground truth.
- [ ] Validate direction against labeled trajectories.
- [ ] Decide whether current 20 m and 3-second risk thresholds remain appropriate.
- [ ] Add tests using known geometry and labeled ground-truth trajectories.

### Priority 3: Make phone connectivity reliable

- [ ] Deploy to a trusted HTTPS host for real phone camera permission.
- [ ] Test both phones with camera permission granted.
- [ ] Test manual offer/answer exchange on physical phones.
- [ ] Determine whether host candidates work on the target LAN.
- [ ] If needed, obtain user approval for a STUN/TURN design and external service.
- [ ] Add a controlled connectivity fallback or explicit `FAULT` if no viable path exists.
- [ ] Ensure pairing is explicit and no automatic data is sent before enablement.
- [ ] Test page backgrounding, network loss, and reconnect behavior.

### Priority 4: Complete fail-safe and explicit recovery

- [ ] Expose an explicit local recovery action after confirmed camera, detector, calibration, processing, and link health.
- [ ] Keep faults latched until that recovery action.
- [ ] Confirm that a healthy heartbeat never automatically clears a fault.
- [ ] Show local and peer fault status to both phones.
- [ ] Add explicit handling for detector unavailable, detector timeout, calibration mismatch, invalid observation, stale observation, and out-of-order observation.
- [ ] Add tests for every failure and recovery transition.
- [ ] Reassess the live UI's current `FAULT`/`CAUTION` overall-state display. It should not present a safe-looking state merely because a fault is not currently shown.

### Priority 5: Controlled two-device validation

- [ ] Use two phones at opposite ends of a controlled, closed test area.
- [ ] Use a marked road/route and measured reference points.
- [ ] Record labeled vehicle trajectories and independent speed/direction ground truth.
- [ ] Run repeated two-phone pairing and exchange tests.
- [ ] Measure detector precision/recall, false positives, false negatives, position error, speed error, direction error, end-to-end latency, stale-link behavior, and battery/thermal behavior.
- [ ] Test permission denial, camera track end, hidden page, stalled frames, processing failure, peer disconnect, and peer stale heartbeat.
- [ ] Record all results as test evidence.
- [ ] Do not claim road readiness until real controlled validation and a separate road-safety review are complete.

## Secure-context and deployment requirements

`getUserMedia` requires:

- `https://` on a trusted host, or
- `http://localhost` for a local desktop browser.

Ordinary LAN HTTP will not work on a phone. Do not bypass browser warnings.

The current local server is for loopback testing only:

```text
127.0.0.1:4173
```

Real phone deployment requires a trusted HTTPS host controlled by the user/team. This repository does not publish or configure that host.

The current manual WebRTC pairing uses host candidates and no STUN/TURN. Real phone connectivity may require a separate approved NAT/firewall strategy.

## Git status and commit state

At the time of this handoff:

- Repository: `D:\iit-hackathon`
- Branch: `main`
- Local branch tracking: `main...origin/main`
- Local `HEAD`: `aaa8662` (`Build blind-turn warning prototype`)
- `origin/main` also points to `aaa8662` in the local remote-tracking state.

The existing baseline commit is already represented by `origin/main`. The current work described in this handoff is local and uncommitted:

- Modified tracked files:
  - `README.md`
  - `package.json`
- Untracked local work:
  - `live/`
  - `test/live.test.js`
  - `HANDOFF.md`

No commit or push was created by this handoff. Before a new assistant commits or pushes anything, the user must explicitly request it.

## Final caution

The current project is a software proof of concept with deterministic tests and a desktop two-tab pairing check. It does not yet have:

- A validated real detector on a phone or road.
- Validated real-camera calibration.
- Validated speed or direction.
- Validated collision-risk thresholds.
- Physical two-phone deployment.
- Road-safety validation.

Do not describe the current system as road-ready or as measured real-world performance.
