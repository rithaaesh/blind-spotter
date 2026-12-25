# Reproducible two-tab/manual pairing test

This test validates the manual WebRTC data-channel pairing and the synthetic/manual risk interface. It does not validate real vehicle detection, camera accuracy, real phone deployment, or road safety.

## Start

1. Run `npm run live`.
2. Open `http://127.0.0.1:4173/live/phone.html` in two browser tabs.
3. Keep the tabs on the same desktop for this loopback test.

## Pair

1. In tab A, click **Create offer**.
2. Copy the offer JSON from tab A.
3. In tab B, paste the offer JSON into **Paste offer JSON**, then click **Accept offer**.
4. Copy the answer JSON from tab B.
5. In tab A, paste the answer JSON into **Answer JSON**, then click **Apply answer**.
6. Wait for both tabs to show `CONNECTED`.

This uses local host candidates and no third-party signaling, STUN, TURN, or external service.

## Enable exchange

1. In both tabs, click **Enable exchange**.
2. Verify that each tab receives heartbeat status.
3. Do not use camera frames as a vehicle input.

## Apply the same calibration

Use the same calibration ID in both tabs:

- Calibration ID: `shared-road-calibration`
- Camera height: `1.5`
- Focal length: `800`
- Horizon Y: `180`
- Principal X: `320`
- Principal Y: `240`
- Road length: `100`

Tab A:

- Camera offset: `0`
- Road axis sign: `+1`

Tab B:

- Camera offset: `100`
- Road axis sign: `-1`

Click **Apply calibration** in both tabs.

## Apply synthetic/manual detections

The detection JSON is test-only. Apply the first JSON, then the second JSON in each tab.

Tab A, first:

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

Tab A, second:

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

Tab B, first:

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

Tab B, second:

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

## Expected

- Both tabs show `CONNECTED`.
- Both tabs show synthetic/manual observations.
- Both tabs show `COLLISION-RISK` for this synthetic test.
- The UI labels the result `SYNTHETIC/MANUAL`.
- The result is not a measured field result.

## Fault check

1. In one tab, click **Disable exchange**.
2. In the other tab, wait for the heartbeat timeout.
3. The other tab must show `FAULT`.
4. A later heartbeat must not clear the fault automatically.
5. Use **Confirm peer recovery** only after a fresh confirmed healthy heartbeat.

## Limitations

This test validates only the local browser data channel and synthetic interface. It does not validate real cameras, real detector accuracy, calibration accuracy, real phone networking, NAT traversal, or road safety.
