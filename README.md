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
- cybersecurity, environmental, regulatory, or road-deployment validation

These remain unverified.
