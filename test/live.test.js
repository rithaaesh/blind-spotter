'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  GroundPlaneCalibration,
  TrackManager,
  validateObservation,
  CollisionRiskEvaluator,
  FreshnessMonitor,
  PeerClockEstimator,
  PeerProtocol,
  LiveSafetyController,
  DetectorUnavailableAdapter,
} = require('../live/logic');
const {
  preprocessImageData,
  parseYoloV8Output,
  nonMaxSuppression,
  YOLOv8OnnxDetectorAdapter,
  BoundedSingleFlight,
  DetectorLoadLifecycle,
  loadDetectorWithLifecycle,
  calculateLetterbox,
  YOLOV8_LETTERBOX_FILL,
} = require('../live/detector');
const { STATES } = require('../src/state-machine');

function calibration() {
  return new GroundPlaneCalibration({
    calibrationId: 'test-road',
    cameraHeightM: 1.5,
    focalLengthPx: 800,
    horizonY: 180,
    principalX: 320,
    principalY: 240,
    cameraOffsetM: 0,
    roadAxisSign: 1,
    roadLengthM: 100,
  });
}

test('calibrated ground-plane geometry produces a known position', () => {
  const result = calibration().calibrateDetection(
    {
      source: 'synthetic',
      vehicleId: 'v1',
      label: 'vehicle',
      confidence: 0.9,
      box: { x: 280, y: 220, width: 80, height: 160 },
      detectorName: 'synthetic',
    },
    1000,
  );
  assert.equal(result.positionM, 6);
  assert.equal(result.lateralM, 0);
});

test('tracking estimates speed and direction from calibrated detections', () => {
  const manager = new TrackManager(calibration());
  manager.update(
    [{
      source: 'synthetic',
      vehicleId: 'v1',
      label: 'vehicle',
      confidence: 0.9,
      box: { x: 280, y: 220, width: 80, height: 160 },
      detectorName: 'synthetic',
    }],
    1000,
  );
  manager.update(
    [{
      source: 'synthetic',
      vehicleId: 'v1',
      label: 'vehicle',
      confidence: 0.9,
      box: { x: 280, y: 170, width: 80, height: 160 },
      detectorName: 'synthetic',
    }],
    2000,
  );
  const observation = manager.getObservations()[0];
  assert.equal(observation.speedMps, 2);
  assert.equal(observation.direction, 'positive');
  assert.equal(observation.source, 'synthetic');
});

test('tracking removes stale tracks and rejects out-of-order updates', () => {
  const manager = new TrackManager(calibration(), {
    maximumTrackAgeMs: 1000,
  });
  manager.update(
    [{
      source: 'synthetic',
      vehicleId: 'v1',
      label: 'vehicle',
      confidence: 0.9,
      box: { x: 280, y: 220, width: 80, height: 160 },
      detectorName: 'synthetic',
    }],
    1000,
  );
  manager.update(
    [{
      source: 'synthetic',
      vehicleId: 'v1',
      label: 'vehicle',
      confidence: 0.9,
      box: { x: 280, y: 170, width: 80, height: 160 },
      detectorName: 'synthetic',
    }],
    2000,
  );
  assert.equal(manager.getObservations().length, 1);
  manager.update([], 3500);
  assert.equal(manager.getObservations().length, 0);
  assert.throws(
    () => manager.update([], 3000),
    /out of order/,
  );
});

test('real observation provenance requires detector name and model version', () => {
  const manager = new TrackManager(calibration());
  manager.update(
    [{
      source: 'real',
      vehicleId: 'v1',
      label: 'vehicle',
      confidence: 0.9,
      box: { x: 280, y: 220, width: 80, height: 160 },
      detectorName: 'yolov8n-onnx',
      modelVersion: 'mock-approved',
    }],
    1000,
  );
  manager.update(
    [{
      source: 'real',
      vehicleId: 'v1',
      label: 'vehicle',
      confidence: 0.9,
      box: { x: 280, y: 170, width: 80, height: 160 },
      detectorName: 'yolov8n-onnx',
      modelVersion: 'mock-approved',
    }],
    2000,
  );
  const observation = manager.getObservations()[0];
  assert.equal(observation.modelVersion, 'mock-approved');
  assert.equal(observation.detectorName, 'yolov8n-onnx');
  assert.equal(validateObservation(observation).source, 'real');
  assert.throws(
    () => validateObservation({ ...observation, modelVersion: '' }),
    /modelVersion/,
  );
});

test('YOLOv8 output parser accepts mocked car output and rejects person-only output', () => {
  const data = new Float32Array(84 * 2);
  for (let candidate = 0; candidate < 2; candidate += 1) {
    const offset = candidate;
    data[0 * 2 + offset] = 320;
    data[1 * 2 + offset] = 400;
    data[2 * 2 + offset] = 80;
    data[3 * 2 + offset] = 80;
  }
  data[4 * 2 + 0] = 0.1;
  data[(4 + 2) * 2 + 0] = 0.9;
  data[4 * 2 + 1] = 0.95;
  const parsed = parseYoloV8Output(
    { data, dims: [1, 84, 2] },
    {
      sourceWidth: 640,
      sourceHeight: 640,
      timestampMs: 1000,
      modelVersion: 'mock',
    },
  );
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].vehicleClass, 'car');
  assert.equal(parsed[0].source, 'real');
  assert.deepEqual(parsed[0].box, {
    x: 280,
    y: 360,
    width: 80,
    height: 80,
  });

});

test('YOLOv8 non-square letterbox inverse mapping uses standard 114 fill', () => {
  const letterbox = calculateLetterbox(320, 180, 640, 640);
  assert.equal(letterbox.scale, 2);
  assert.equal(letterbox.offsetX, 0);
  assert.equal(letterbox.offsetY, 140);
  assert.equal(YOLOV8_LETTERBOX_FILL, 114);

  const data = new Float32Array(84);
  data[0] = 120;
  data[1] = 240;
  data[2] = 40;
  data[3] = 40;
  data[4 + 2] = 0.9;
  const parsed = parseYoloV8Output(
    { data, dims: [1, 84, 1] },
    {
      sourceWidth: 320,
      sourceHeight: 180,
      letterbox,
      timestampMs: 1000,
      modelVersion: 'mock',
    },
  );
  assert.deepEqual(parsed[0].box, {
    x: 50,
    y: 40,
    width: 20,
    height: 20,
  });
});

test('YOLOv8 parser accepts 8400 channel-major candidates', () => {
  const candidateCount = 8400;
  const data = new Float32Array(84 * candidateCount);
  const candidate = candidateCount - 1;
  data[0 * candidateCount + candidate] = 320;
  data[1 * candidateCount + candidate] = 400;
  data[2 * candidateCount + candidate] = 80;
  data[3 * candidateCount + candidate] = 80;
  data[(4 + 2) * candidateCount + candidate] = 0.9;
  const parsed = parseYoloV8Output(
    { data, dims: [1, 84, 8400] },
    {
      sourceWidth: 640,
      sourceHeight: 640,
      timestampMs: 1000,
      modelVersion: 'mock',
    },
  );
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].vehicleClass, 'car');
});

test('YOLOv8 parser accepts 8400 row-major candidates', () => {
  const candidateCount = 8400;
  const data = new Float32Array(candidateCount * 84);
  const candidate = candidateCount - 1;
  data[candidate * 84 + 0] = 320;
  data[candidate * 84 + 1] = 400;
  data[candidate * 84 + 2] = 80;
  data[candidate * 84 + 3] = 80;
  data[candidate * 84 + 4 + 2] = 0.9;
  const parsed = parseYoloV8Output(
    { data, dims: [1, 8400, 84] },
    {
      sourceWidth: 640,
      sourceHeight: 640,
      timestampMs: 1000,
      modelVersion: 'mock',
    },
  );
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].vehicleClass, 'car');
});

test('preprocessing produces CHW normalized RGB data', () => {
  const imageData = {
    width: 2,
    height: 1,
    data: new Uint8ClampedArray([
      255, 0, 0, 255,
      0, 255, 0, 255,
    ]),
  };
  const result = preprocessImageData(imageData, 2, 1);
  assert.deepEqual(
    [...result],
    [1, 0, 0, 1, 0, 0],
  );
});

test('mock ONNX runtime adapter initializes and produces real detections', async () => {
  const data = new Float32Array(84);
  data[0] = 320;
  data[1] = 400;
  data[2] = 80;
  data[3] = 80;
  data[4 + 2] = 0.9;
  const session = {
    inputNames: ['images'],
    outputNames: ['output0'],
    run: async () => ({
      output0: { data, dims: [1, 84, 1] },
    }),
  };
  class MockTensor {
    constructor(type, values, dims) {
      this.type = type;
      this.values = values;
      this.dims = dims;
    }
  }
  const runtime = {
    Tensor: MockTensor,
    InferenceSession: {
      create: async () => session,
    },
  };
  const adapter = new YOLOv8OnnxDetectorAdapter({
    runtime,
    modelUrl: '/models/yolov8n.onnx',
    modelVersion: 'mock-approved',
  });
  await adapter.initialize();
  const detections = await adapter.detectFromImageData(
    {
      width: 640,
      height: 640,
      data: new Uint8ClampedArray(640 * 640 * 4),
    },
    1000,
  );
  assert.equal(detections.length, 1);
  assert.equal(detections[0].source, 'real');
  assert.equal(detections[0].vehicleClass, 'car');
  assert.equal(detections[0].modelVersion, 'mock-approved');
});

test('NMS removes duplicate vehicle boxes', () => {
  const detections = [
    {
      vehicleClass: 'car',
      confidence: 0.9,
      box: { x: 0, y: 0, width: 20, height: 20 },
    },
    {
      vehicleClass: 'car',
      confidence: 0.8,
      box: { x: 1, y: 1, width: 20, height: 20 },
    },
  ];
  assert.equal(nonMaxSuppression(detections, 0.5).length, 1);
});

test('bounded single-flight remains faulted after a hung run', async () => {
  const guard = new BoundedSingleFlight({ faulted: false });
  let resolveLate;
  const hung = guard.run(
    () => new Promise((resolve) => {
      resolveLate = resolve;
    }),
    5,
  );
  assert.equal((await hung).status, 'faulted');
  resolveLate('late');
  await new Promise((resolve) => setTimeout(resolve, 0));
  let taskCalls = 0;
  const blocked = await guard.run(() => {
    taskCalls += 1;
    return 'unexpected';
  }, 5);
  assert.equal(blocked.status, 'faulted');
  assert.equal(taskCalls, 0);
});

test('stop/reload invalidates late work and permits explicit re-arm', async () => {
  const guard = new BoundedSingleFlight({ faulted: false });
  let resolveLate;
  let markStarted;
  const started = new Promise((resolve) => {
    markStarted = resolve;
  });
  const pending = guard.run(
    () => new Promise((resolve) => {
      markStarted();
      resolveLate = resolve;
    }),
    100,
  );
  await started;
  guard.invalidate('camera stopped');
  resolveLate('late');
  assert.equal((await pending).status, 'invalidated');
  assert.equal((await guard.run(() => 'blocked', 100)).status, 'faulted');

  guard.arm();
  assert.deepEqual(
    await guard.run(() => 'new run', 100),
    { status: 'ok', value: 'new run' },
  );
});

test('deferred detector load is discarded after stop', async () => {
  const lifecycle = new DetectorLoadLifecycle();
  const token = lifecycle.begin();
  let resolveRuntime;
  let createCalls = 0;
  const pending = loadDetectorWithLifecycle({
    lifecycle,
    token,
    runtimeUrl: '/runtime',
    modelUrl: '/model',
    modelVersion: 'mock',
    loadRuntime: () => new Promise((resolve) => {
      resolveRuntime = resolve;
    }),
    createAdapter: () => {
      createCalls += 1;
      return null;
    },
  });
  lifecycle.invalidate();
  resolveRuntime({ name: 'runtime' });
  assert.equal((await pending).status, 'stale');
  assert.equal(createCalls, 0);
  assert.equal(lifecycle.getActive(), null);
});

test('older detector initialization cannot replace a newer load', async () => {
  const lifecycle = new DetectorLoadLifecycle();
  const oldToken = lifecycle.begin();
  let resolveOldInitialize;
  let markOldInitializeStarted;
  const oldInitializeStarted = new Promise((resolve) => {
    markOldInitializeStarted = resolve;
  });
  let oldDisposed = false;
  const oldAdapter = {
    initialize: () => new Promise((resolve) => {
      markOldInitializeStarted();
      resolveOldInitialize = resolve;
    }),
    dispose: async () => {
      oldDisposed = true;
    },
  };
  const oldLoad = loadDetectorWithLifecycle({
    lifecycle,
    token: oldToken,
    runtimeUrl: '/old-runtime',
    modelUrl: '/old-model',
    modelVersion: 'old',
    loadRuntime: async () => ({ name: 'old-runtime' }),
    createAdapter: () => oldAdapter,
  });
  await oldInitializeStarted;

  const newToken = lifecycle.begin();
  const newAdapter = {
    initialize: async () => {},
    dispose: async () => {},
  };
  const newLoad = loadDetectorWithLifecycle({
    lifecycle,
    token: newToken,
    runtimeUrl: '/new-runtime',
    modelUrl: '/new-model',
    modelVersion: 'new',
    loadRuntime: async () => ({ name: 'new-runtime' }),
    createAdapter: () => newAdapter,
  });
  assert.equal((await newLoad).status, 'ok');
  assert.equal(lifecycle.getActive(), newAdapter);

  resolveOldInitialize();
  assert.equal((await oldLoad).status, 'stale');
  assert.equal(oldDisposed, true);
  assert.equal(lifecycle.getActive(), newAdapter);
});

test('stop then reload keeps only the reloaded adapter active', async () => {
  const lifecycle = new DetectorLoadLifecycle();
  const stoppedToken = lifecycle.begin();
  let resolveStoppedRuntime;
  const stoppedLoad = loadDetectorWithLifecycle({
    lifecycle,
    token: stoppedToken,
    runtimeUrl: '/stopped-runtime',
    modelUrl: '/stopped-model',
    modelVersion: 'stopped',
    loadRuntime: () => new Promise((resolve) => {
      resolveStoppedRuntime = resolve;
    }),
    createAdapter: () => ({
      initialize: async () => {},
      dispose: async () => {},
    }),
  });
  lifecycle.invalidate();
  const reloadToken = lifecycle.begin();
  const activeAdapter = {
    initialize: async () => {},
    dispose: async () => {},
  };
  const reload = loadDetectorWithLifecycle({
    lifecycle,
    token: reloadToken,
    runtimeUrl: '/reload-runtime',
    modelUrl: '/reload-model',
    modelVersion: 'reload',
    loadRuntime: async () => ({ name: 'reload-runtime' }),
    createAdapter: () => activeAdapter,
  });
  assert.equal((await reload).status, 'ok');
  resolveStoppedRuntime({ name: 'stopped-runtime' });
  assert.equal((await stoppedLoad).status, 'stale');
  assert.equal(lifecycle.getActive(), activeAdapter);
});

test('risk evaluator requires fresh, valid, opposing observations', () => {
  const evaluator = new CollisionRiskEvaluator();
  const local = {
    source: 'synthetic',
    vehicleId: 'local',
    label: 'vehicle',
    positionM: 10,
    lateralM: 0,
    speedMps: 5,
    direction: 'positive',
    confidence: 0.9,
    timestampMs: 1000,
    calibrationId: 'test-road',
    detectorName: 'synthetic',
  };
  const peer = {
    ...local,
    vehicleId: 'peer',
    positionM: 0,
    direction: 'negative',
  };
  assert.equal(evaluator.evaluate(local, peer, 1100).status, 'collision-risk');
  assert.equal(
    evaluator.evaluate(local, { ...peer, timestampMs: 0 }, 2000).status,
    'unavailable',
  );
  assert.equal(
    evaluator.evaluate(local, { ...peer, timestampMs: 1200 }, 1100).status,
    'unavailable',
  );
  assert.equal(
    evaluator.evaluate(local, { ...peer, direction: 'positive' }, 1100).status,
    'not-confirmed',
  );
});

test('freshness monitor detects missing and stale heartbeats', () => {
  const monitor = new FreshnessMonitor({ timeoutMs: 1000, now: () => 0 });
  monitor.start(0);
  assert.equal(monitor.check(500).fresh, false);
  monitor.heartbeat(500);
  assert.equal(monitor.check(1000).fresh, true);
  assert.equal(monitor.check(1501).fresh, false);
  assert.equal(monitor.check(400).fresh, false);
});

test('peer clock estimator bounds age under asymmetric delay', () => {
  const estimator = new PeerClockEstimator({ maxRoundTripMs: 1000 });
  assert.equal(
    estimator.observe({
      localSentMs: 1000,
      peerReceivedMs: 1300,
      peerSentMs: 1500,
      localReceivedMs: 1700,
    }),
    true,
  );
  assert.equal(estimator.offsetMs, 50);
  assert.equal(estimator.uncertaintyMs, 250);
  assert.deepEqual(estimator.estimateAge(1500, 1700), {
    ageMs: 250,
    uncertaintyMs: 250,
    lowerMs: 0,
    upperMs: 500,
  });
});

test('peer observation age uses conservative upper bounds for fast clocks', () => {
    const estimator = new PeerClockEstimator({ maxRoundTripMs: 5000 });
    assert.equal(
      estimator.observe({
        localSentMs: 1000,
        peerReceivedMs: 2000,
        peerSentMs: 2000,
        localReceivedMs: 2000,
      }),
      true,
    );
    const age = estimator.estimateAge(1000, 2000);
    assert.equal(age.upperMs, 2000);

    const evaluator = new CollisionRiskEvaluator();
    const local = {
      source: 'synthetic',
      vehicleId: 'local',
      label: 'vehicle',
      positionM: 10,
      lateralM: 0,
      speedMps: 5,
      direction: 'positive',
      confidence: 0.9,
      timestampMs: 1000,
      calibrationId: 'test-road',
      detectorName: 'synthetic',
    };
    const peer = {
      ...local,
      vehicleId: 'peer',
      positionM: 0,
      direction: 'negative',
    };
    assert.equal(
      evaluator.evaluate(local, peer, 2000, {
        peerAgeBoundMs: age.upperMs,
      }).status,
      'unavailable',
    );
});

test('peer observation age handles slow clocks without a false fast age', () => {
    const estimator = new PeerClockEstimator({ maxRoundTripMs: 5000 });
    assert.equal(
      estimator.observe({
        localSentMs: 1000,
        peerReceivedMs: 0,
        peerSentMs: 1000,
        localReceivedMs: 2000,
      }),
      true,
    );
    const age = estimator.estimateAge(1000, 2000);
    assert.equal(age.lowerMs, 0);
    assert.equal(age.upperMs, 0);
});

test('peer clock jumps and unbounded drift invalidate estimates', () => {
    const jump = new PeerClockEstimator();
    assert.equal(
      jump.observe({
        localSentMs: 1000,
        peerReceivedMs: 1000,
        peerSentMs: 1000,
        localReceivedMs: 1000,
      }),
      true,
    );
    assert.equal(
      jump.observe({
        localSentMs: 2000,
        peerReceivedMs: 2600,
        peerSentMs: 2600,
        localReceivedMs: 2000,
      }),
      false,
    );
    assert.equal(jump.estimateAge(2000, 2000), null);

    const drift = new PeerClockEstimator();
    assert.equal(
      drift.observe({
        localSentMs: 1000,
        peerReceivedMs: 1000,
        peerSentMs: 1000,
        localReceivedMs: 1000,
      }),
      true,
    );
    assert.equal(
      drift.observe({
        localSentMs: 2000,
        peerReceivedMs: 2100,
        peerSentMs: 2100,
        localReceivedMs: 2000,
      }),
      false,
    );
    assert.equal(drift.estimateAge(2000, 2000), null);
});

test('peer clock estimate expires on disconnect or max age', () => {
    const estimator = new PeerClockEstimator({
      maxEstimateAgeMs: 5000,
    });
    assert.equal(
      estimator.observe({
        localSentMs: 1000,
        peerReceivedMs: 1000,
        peerSentMs: 1000,
        localReceivedMs: 1000,
      }),
      true,
    );
    assert.equal(estimator.estimateAge(1000, 6001), null);
    estimator.invalidate();
    assert.equal(estimator.estimateAge(1000, 1000), null);
});

test('late peer observation is unavailable when upper age exceeds limit', () => {
    const evaluator = new CollisionRiskEvaluator();
    const local = {
      source: 'synthetic',
      vehicleId: 'local',
      label: 'vehicle',
      positionM: 10,
      lateralM: 0,
      speedMps: 5,
      direction: 'positive',
      confidence: 0.9,
      timestampMs: 1000,
      calibrationId: 'test-road',
      detectorName: 'synthetic',
    };
    const peer = {
      ...local,
      vehicleId: 'peer',
      positionM: 0,
      direction: 'negative',
    };
    assert.equal(
      evaluator.evaluate(local, peer, 2000, {
        peerAgeBoundMs: 1600,
      }).status,
      'unavailable',
    );
});

test('freshness fails closed for unknown age and clock jumps', () => {
  const monitor = new FreshnessMonitor({ timeoutMs: 1000, now: () => 0 });
  monitor.start(0);
  assert.equal(
    monitor.heartbeat(500, {
      clockOffsetMs: 50,
      uncertaintyMs: 250,
      receivedAtMs: 1000,
    }),
    true,
  );
  assert.equal(monitor.check(1100).fresh, true);
  assert.equal(monitor.check(1501).fresh, false);

  const unknown = new FreshnessMonitor({ timeoutMs: 1000, now: () => 0 });
  unknown.start(0);
  assert.equal(
    unknown.heartbeat(500, {
      clockOffsetMs: undefined,
      uncertaintyMs: 0,
      receivedAtMs: 500,
    }),
    false,
  );
  assert.equal(unknown.check(500).fresh, false);

  const jump = new FreshnessMonitor({ timeoutMs: 1000, now: () => 0 });
  jump.start(0);
  assert.equal(
    jump.heartbeat(1000, {
      clockOffsetMs: 0,
      uncertaintyMs: 0,
      receivedAtMs: 1000,
    }),
    true,
  );
  assert.equal(
    jump.heartbeat(900, {
      clockOffsetMs: 0,
      uncertaintyMs: 0,
      receivedAtMs: 1100,
    }),
    false,
  );
});

test('peer protocol accepts only supported status messages', () => {
  const heartbeat = {
    type: 'heartbeat',
    timestampMs: 1000,
    cameraOk: true,
    detectorOk: false,
    calibrationOk: true,
    processingOk: false,
  };
  assert.deepEqual(PeerProtocol.decode(PeerProtocol.encode(heartbeat)), heartbeat);
  assert.throws(
    () => PeerProtocol.decode(JSON.stringify({ type: 'frame', timestampMs: 1000 })),
    /unsupported/,
  );
});

test('local processing failure remains latched until explicit recovery', () => {
  const safety = new LiveSafetyController({
    heartbeatTimeoutMs: 2500,
    now: () => 0,
  });
  safety.processingFailure(1000);
  assert.equal(safety.snapshot().state, STATES.FAULT);
  assert.equal(
    safety.heartbeat({
      timeMs: 2000,
      cameraOk: true,
      communicationOk: true,
    }).state,
    STATES.FAULT,
  );
  assert.equal(
    safety.machine.recover({
      timeMs: 3000,
      cameraOk: true,
      communicationOk: true,
    }).state,
    STATES.CAUTION,
  );
});

test('detector adapter is unavailable without a real runtime', async () => {
  await assert.rejects(
    new DetectorUnavailableAdapter().detect(),
    /real detector runtime/,
  );
});
