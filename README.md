# Blind-turn warning prototype

This repository is a **software-only hackathon prototype** for fail-safe warning logic for two-wheeler riders. It is **not for actual road deployment**.

## Implemented now

- Deterministic five-state state machine:
  `CAUTION`, `VEHICLE COMING`, `OPPOSING DANGER`,
  `OVERDUE VEHICLE IN BEND`, and `FAULT`.
- Entry/exit counting and overdue detection.
- Startup fault, missing/incomplete heartbeat handling, unknown camera/link health handling.
- Latched faults that remain `FAULT` until explicit recovery with confirmed health.
- Failure priority and out-of-order input latching.
- Deterministic CLI simulation and event CSV.
- Offline browser visual demo using the same state-machine module.
- Automated state-transition, failure, recovery, and demo tests.
- Simulated/manual rider-speed observation log with CSV export and descriptive per-state summaries.
- Two-phone live-camera proof-of-concept UI with manual WebRTC pairing, calibrated geometry/tracking/risk interfaces, and fault-safe heartbeat behavior.
- Local-only YOLOv8n ONNX detector adapter seam with mocked-runtime tests; no model/runtime is downloaded.
- Optional FFmpeg motion-observation utility for calibration only.

No all-clear state is emitted.

## Not implemented or measured

The project does **not** currently provide real vehicle detection, real camera acquisition, real communication transport, rider hardware, or road deployment.

Detection accuracy, false-positive/false-negative rates, warning latency, rider response, crash reduction, field reliability, power use, range, and cost are **not measured**.

No real roadside footage or hardware evidence was supplied. The optional FFmpeg path only emits frame-motion observations and does not identify vehicles.

Existing blind-curve systems include roadside radar, lidar, camera-based detection, and infrastructure-to-vehicle warning systems. This prototype does not claim to be the first or to outperform prior art.

## Run the tests

No package installation is required. Node.js 20 or later is expected.

```powershell
npm test
```

The suite covers startup, incomplete/unknown heartbeats, timeout, failure priority, latched faults, explicit recovery, and out-of-order inputs.

## Run the deterministic simulation

```powershell
npm run simulate
```

This prints the scenario and writes `logs/simulation.csv`.

## Run the offline visual demo

```powershell
npm run demo
```

Open `http://127.0.0.1:4173/`. The server binds only to the local machine and serves files from this folder. The demo is clearly labeled **simulation only**.

The demo has scripted startup, warning, failure-latch, timeout, and overdue scenarios. It displays the current state, counters, health, reason, timeline, and event log. It can download a scenario CSV.

Run the demo scenario checks without starting the server:

```powershell
npm run demo:check
```

This writes `logs/demo-event-log.csv`.

The demo check also reads the root HTML, extracts its actual CSS/JS resources, fetches them, and verifies resource-specific content. It does not treat HTTP 200 alone as sufficient.

## Two-phone live-camera proof of concept

Run the local server:

```powershell
npm run live
```

Open `http://127.0.0.1:4173/live/phone.html` on desktop. The same page is used on both phones.

The live page:

- uses each phone's own camera preview;
- prefers the rear camera;
- uses explicit Start/Stop;
- keeps raw frames on the device;
- pairs manually using WebRTC offer/answer JSON;
- sends only heartbeat, observation, and fault status;
- requires explicit exchange enablement;
- shows stale/disconnected `FAULT`;
- has a calibrated geometry/tracking/risk interface;
- accepts synthetic/manual detection input for testing.
- has a local-only runtime/model load path.

The local YOLOv8n ONNX runtime/model files are integrated. The live page remains `FAULT` until the camera, calibration, detector, processing, and link health are confirmed. It does not infer a vehicle, direction, speed, or danger from camera motion alone.

Real model inference was verified on a generated 640x640 gray input in the browser: the model loaded and returned zero vehicle detections. This is not real camera/road evidence.

`getUserMedia` needs HTTPS or localhost. Ordinary LAN HTTP will not work on a phone. A trusted HTTPS host is required for real phone use. Do not bypass browser warnings. The local server binds only to `127.0.0.1`.

The detailed setup, model/runtime recommendation, calibration, two-tab pairing test, and limitations are in [live/README.md](/iit-hackathon/live/README.md) and [manual-pairing-test.md](/iit-hackathon/live/manual-pairing-test.md).

The exact official model/runtime artifact URLs, hashes, licenses, dependency versions, and export steps are in [live/ARTIFACTS.md](/iit-hackathon/live/ARTIFACTS.md). The model/runtime files are local project assets; no CDN is used.

Run the live resource check:

```powershell
npm run live:check
```

CCTV plus roadside LED is a future pitch only and is not implemented.

## Android test APK

A signed debug APK is available at:

```text
D:\iit-hackathon\dist\blind-turn-live.apk
```

The APK is a test build for Android 8+ (`minSdk 26`). It is signed with the Android debug key and is not a production release.

It contains the live web app, the local YOLOv8n ONNX model, and the local ONNX Runtime Web runtime/WASM files. It does not start an exposed server; the app serves its own assets through an in-app `https://app.local` WebView origin.

Install on a test phone:

1. Copy `dist\blind-turn-live.apk` to the phone.
2. Open it with a file manager.
3. Allow installation from that file manager if Android asks.
4. Open **Blind Turn Live**.
5. Grant camera permission when asked.
6. Tap **Load local detector**.
7. Tap **Run generated test input** to verify real ONNX model inference on synthetic input.

The app remains an unvalidated demonstration:

- Camera permission and real camera behavior are not tested on a phone here.
- Real vehicle detection, calibration, position, speed, direction, collision-risk, and road safety are unvalidated.
- The generated test input is not a real vehicle or road result.
- Two-phone WebRTC, physical phone networking, trusted HTTPS deployment, and battery/thermal behavior remain untested.

To rebuild locally from the project:

```powershell
$env:JAVA_HOME='C:\Users\ADMIN\AppData\Local\Programs\OpenJDK\jdk-21'
$env:ANDROID_HOME='C:\Users\ADMIN\AppData\Local\Android\Sdk'
& 'C:\Users\ADMIN\.gradle\wrapper\dists\gradle-8.7-bin\bhs2wmbdwecv87pi65oeuq5iu\gradle-8.7\bin\gradle.bat' -p android --offline clean assembleDebug
```

The current build used Android SDK platform `android-34`, build-tools `34.0.0`, Gradle `8.7`, Android Gradle Plugin `8.5.2`, and JDK 21.

## Simulated/manual rider-speed observation log

This tool supports the proposed rider-speed-by-sign-state study. It accepts a numeric speed, unit, sign state, ISO timestamp, and provenance (`simulated` or `manually entered`). It exports CSV and prints descriptive counts and means grouped by sign state and unit.

```powershell
npm run observation -- --speed 35 --unit km/h --sign-state CAUTION --timestamp 2026-12-25T12:00:00Z --provenance simulated --output logs\observations.csv
```

For multiple observations, create a JSON array and pass `--input`:

```powershell
npm run observation -- --input observations.json --output logs\observations.csv
```

The log does **not** claim field measurement, causal effect, or road performance. It is a simulation/manual-entry study aid only. Means and counts are descriptive; no causal claim is made.

Accepted sign states are the five prototype states. Accepted units are `km/h` and `mph`. Values are not converted between units.

## Optional roadside-video observation path

FFmpeg 9 was available when this prototype was created. The path extracts calibrated grayscale frames and emits per-frame motion ratios. It does not identify vehicles or generate safety states.

```powershell
npm run video -- --input C:\path\to\roadside.mp4 --output logs\video-observations.csv --fps 4 --roi 0,0,640,360 --threshold 20
```

`--roi` is `x,y,width,height`. `--threshold` is the grayscale pixel-difference threshold. `--fps` controls extraction rate.

### Calibration instructions

1. Select representative roadside video captured from the planned camera position.
2. Identify an ROI covering the bend approach, excluding sky and unrelated movement.
3. Try several threshold values.
4. Compare motion ratios with visible vehicle motion at matching timestamps.
5. Record selected parameters and validation footage in a separate experiment log.

The path remains unvalidated on real footage.

## Hackathon drafts

Editable Markdown drafts are in `drafts/`:

- `hackathon-idea.md`: eight-part idea submission.
- `video-script.md`: 60–90 second video script.
- `deck-outline.md`: 10-slide presentation outline.

Team details and costs remain `[PLACEHOLDER]` values. The drafts explicitly separate implemented simulation from planned detection and hardware.

## Safety model

The state machine starts in `FAULT` until explicit recovery confirms camera and communication health.

- A heartbeat is healthy only when both values are exactly `true`.
- Missing or unknown health is a fault.
- A timeout is latched.
- A later healthy heartbeat does not clear a latched fault.
- Recovery requires explicit confirmed health and a non-stale timestamp.
- Camera failure takes priority over communication failure.
- Out-of-order input latches fault.
- Entry and exit counting is deterministic.
- Overdue detection uses the oldest active entry time.

The state machine is a software logic prototype, not a safety-certified controller.

## Limitations

The current project does not include:

- real camera or radar/lidar acquisition
- real communication transport
- production watchdog or hardware failover
- vehicle detection/classification/tracking
- rider interface or alert hardware
- real-world calibration or accuracy measurement
- rider-speed field study or causal evaluation
- real vehicle detector/runtime or real two-phone deployment
- cybersecurity, environmental, regulatory, or road-deployment validation

These remain unverified.
