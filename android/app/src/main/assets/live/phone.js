'use strict';

const {
  GroundPlaneCalibration,
  TrackManager,
  CollisionRiskEvaluator,
  FreshnessMonitor,
  PeerClockEstimator,
  PeerProtocol,
  LiveSafetyController,
} = window.BlindTurnLiveLogic;
const { PeerPairing } = window.BlindTurnPeer;
const {
  YOLOv8OnnxDetectorAdapter,
  loadLocalRuntime,
  BoundedSingleFlight,
  DetectorLoadLifecycle,
  loadDetectorWithLifecycle,
} = window.BlindTurnDetector;

const elements = Object.fromEntries(
  [
    'overall-card',
    'overall-state',
    'overall-reason',
    'camera-status',
    'camera-reason',
    'peer-status',
    'peer-reason',
    'risk-status',
    'risk-reason',
    'preview',
    'start-camera',
    'stop-camera',
    'enable-sound',
    'detector-status',
    'runtime-url',
    'model-url',
    'model-version',
    'load-detector',
    'detector-load-status',
    'run-generated-test',
    'generated-test-status',
    'calibration-id',
    'camera-height',
    'focal-length',
    'horizon-y',
    'principal-x',
    'principal-y',
    'camera-offset',
    'road-length',
    'road-axis-sign',
    'apply-calibration',
    'calibration-status',
    'detection-json',
    'apply-detection',
    'observation-status',
    'create-offer',
    'offer-json',
    'apply-answer',
    'remote-offer-json',
    'accept-offer',
    'answer-json',
    'enable-exchange',
    'disable-exchange',
    'reset-pairing',
    'confirm-local-recovery',
    'confirm-recovery',
    'exchange-status',
    'pairing-diagnostics',
    'risk-card',
    'risk-display',
    'risk-detail',
    'event-log',
  ].map((id) => [id, document.querySelector(`#${id}`)]),
);

const localSafety = new LiveSafetyController({
  heartbeatTimeoutMs: 2500,
  now: () => performance.now(),
});
const peerSafety = new LiveSafetyController({
  heartbeatTimeoutMs: 2500,
  now: () => performance.now(),
});
const peerFreshness = new FreshnessMonitor({
  timeoutMs: 2500,
  now: () => performance.now(),
});
const peerClockEstimator = new PeerClockEstimator({
  maxRoundTripMs: 5000,
});
const riskEvaluator = new CollisionRiskEvaluator();
let cameraStream = null;
let frameWatchdog = null;
let detectorTimer = null;
let heartbeatTimer = null;
let staleTimer = null;
let lastFrameAt = null;
let frameCallbackId = null;
let calibration = null;
let trackManager = null;
let localObservation = null;
let peerObservation = null;
let peerObservationReceivedAtMs = null;
let peerHeartbeat = null;
let exchangeEnabled = false;
let soundEnabled = false;
let audioContext = null;
let peerRecoveryAvailable = false;
let detectorAdapter = null;
let detectorReady = false;
const detectorLoadLifecycle = new DetectorLoadLifecycle();
const detectorGuard = new BoundedSingleFlight({
  faulted: true,
  reason: 'detector unavailable',
});
let cameraHealthy = false;
let detectorHealthy = false;
let calibrationHealthy = false;
let processingHealthy = false;
let localFaultReason = 'real detector unavailable';
let peerFaultReason = 'manual pairing required';
let cameraReason = 'start camera explicitly';
let peerState = 'unpaired';
let eventRows = [];
let lastRiskStatus = 'unavailable';

function logEvent(message) {
  eventRows.unshift(`${Math.round(performance.now())} ms — ${message}`);
  eventRows = eventRows.slice(0, 20);
  elements['event-log'].replaceChildren();
  for (const row of eventRows) {
    const item = document.createElement('li');
    item.textContent = row;
    elements['event-log'].append(item);
  }
}

function beep() {
  if (!soundEnabled) return;
  if (!audioContext) {
    audioContext = new AudioContext();
  }
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.frequency.value = 880;
  gain.gain.value = 0.08;
  oscillator.connect(gain).connect(audioContext.destination);
  oscillator.start();
  oscillator.stop(audioContext.currentTime + 0.18);
}

function render() {
  const localSnapshot = localSafety.snapshot();
  const peerSnapshot = peerSafety.snapshot();
  const overallFault =
    localSnapshot.state === 'FAULT' || peerSnapshot.state === 'FAULT';
  elements['overall-card'].className = overallFault ? 'fault' : 'ready';
  elements['overall-state'].textContent = overallFault ? 'FAULT' : 'CAUTION';
  elements['overall-reason'].textContent =
    localFaultReason || peerFaultReason || 'state unavailable';

  elements['camera-status'].textContent =
    cameraHealthy ? 'CAMERA RUNNING' : 'STOPPED';
  elements['camera-reason'].textContent = cameraReason;
  elements['detector-status'].textContent =
    detectorReady
      ? `Detector: READY (${elements['model-version'].value})`
      : 'Detector: UNAVAILABLE — local runtime/model not loaded';
  elements['detector-load-status'].textContent =
    detectorReady
      ? 'Detector runtime/model: LOADED'
      : 'Detector runtime/model: NOT LOADED';
  elements['peer-status'].textContent =
    peerState === 'connected' ? 'CONNECTED' : peerState.toUpperCase();
  elements['peer-reason'].textContent = peerFaultReason;

  const risk = calculateRisk();
  elements['risk-status'].textContent =
    risk.status === 'collision-risk'
      ? 'COLLISION-RISK'
      : risk.status === 'not-confirmed'
        ? 'NOT CONFIRMED'
        : 'UNAVAILABLE';
  elements['risk-reason'].textContent = risk.reason ?? risk.status;
  elements['risk-card'].className =
    risk.status === 'collision-risk' ? 'risk' : 'fault';
  elements['risk-display'].textContent =
    risk.status === 'collision-risk'
      ? 'COLLISION-RISK'
      : risk.status === 'not-confirmed'
        ? 'RISK NOT CONFIRMED'
        : 'RISK UNAVAILABLE';
  elements['risk-detail'].textContent =
    risk.status === 'collision-risk'
      ? `${risk.provenance === 'real' ? 'REAL' : 'SYNTHETIC/MANUAL'} — distance ${risk.relativeDistanceM.toFixed(1)} m, TTC ${risk.timeToCollisionSec.toFixed(2)} s`
      : risk.reason ?? 'No fresh valid observations.';

  if (
    risk.status === 'collision-risk' &&
    lastRiskStatus !== 'collision-risk'
  ) {
    beep();
  }
  lastRiskStatus = risk.status;

  elements['exchange-status'].textContent =
    `Exchange: ${exchangeEnabled ? 'ENABLED' : 'DISABLED'}`;
  elements['pairing-diagnostics'].textContent =
    `Pairing diagnostics: state=${peerState}; channel=${pairing.channelOpen ? 'open' : 'not-open'}; ice=${pairing.pc?.iceConnectionState ?? 'unknown'}`;
  elements['calibration-status'].textContent =
    calibration
      ? `Calibration: APPLIED (${calibration.calibrationId})`
      : 'Calibration: NOT APPLIED';
  elements['observation-status'].textContent =
    localObservation
      ? `Local observation: ${localObservation.source.toUpperCase()} ${localObservation.vehicleId}`
      : 'Local observation: unavailable';

  elements['confirm-local-recovery'].disabled =
    !(
      cameraHealthy &&
      detectorHealthy &&
      calibrationHealthy &&
      processingHealthy
    );
}

function calculateRisk() {
  if (!localObservation || !peerObservation) {
    return { status: 'unavailable', reason: 'local and peer observations required' };
  }
  const nowMs = Date.now();
  if (
    peerObservationReceivedAtMs === null ||
    nowMs < peerObservationReceivedAtMs
  ) {
    return { status: 'unavailable', reason: 'peer observation age unknown' };
  }
  const peerAge = peerClockEstimator.estimateAge(
    peerObservation.timestampMs,
    peerObservationReceivedAtMs,
  );
  if (!peerAge) {
    return { status: 'unavailable', reason: 'peer observation age unknown' };
  }
  const peerAgeBoundMs =
    peerAge.upperMs + (nowMs - peerObservationReceivedAtMs);
  return riskEvaluator.evaluate(
    localObservation,
    peerObservation,
    nowMs,
    { peerAgeBoundMs },
  );
}

function sendText(message) {
  if (!exchangeEnabled) return;
  try {
    pairing.send(PeerProtocol.encode(message));
  } catch (error) {
    peerFailure(error.message);
  }
}

function sendHeartbeat(echoTimestampMs = null, peerReceivedAtMs = null) {
  const message = {
    type: 'heartbeat',
    timestampMs: Date.now(),
    cameraOk: Boolean(cameraStream),
    detectorOk: detectorHealthy && detectorReady,
    calibrationOk: calibrationHealthy,
    processingOk: processingHealthy && localFaultReason === null,
  };
  if (
    Number.isFinite(echoTimestampMs) &&
    Number.isFinite(peerReceivedAtMs)
  ) {
    message.echoTimestampMs = echoTimestampMs;
    message.peerReceivedAtMs = peerReceivedAtMs;
  }
  sendText(message);
}

function sendFault(reason) {
  sendText({
    type: 'fault',
    timestampMs: Date.now(),
    reason,
  });
}

function sendObservation() {
  if (!localObservation) return;
  sendText({
    type: 'observation',
    timestampMs: Date.now(),
    observation: localObservation,
  });
}

function localFailure(
  reason,
  { cameraFailed = false, detectorFailed = false } = {},
) {
  localFaultReason = reason;
  cameraReason = reason;
  processingHealthy = false;
  if (cameraFailed) cameraHealthy = false;
  if (detectorFailed) {
    detectorHealthy = false;
    detectorReady = false;
  }
  detectorLoadLifecycle.invalidate();
  localSafety.processingFailure(performance.now());
  logEvent(`LOCAL FAULT — ${reason}`);
  sendFault(reason);
  beep();
  render();
}

function peerFailure(reason) {
  peerFaultReason = reason;
  peerSafety.linkFailure(performance.now());
  peerState = 'fault';
  peerRecoveryAvailable = false;
  peerObservation = null;
  peerObservationReceivedAtMs = null;
  peerHeartbeat = null;
  peerClockEstimator.invalidate();
  logEvent(`PEER FAULT — ${reason}`);
  beep();
  render();
}

function confirmLocalRecovery() {
  try {
    if (!cameraHealthy || !cameraStream) {
      throw new Error('camera health is not confirmed');
    }
    if (!detectorHealthy || !detectorReady) {
      throw new Error('real detector health is not confirmed');
    }
    if (!calibrationHealthy || !calibration) {
      throw new Error('calibration health is not confirmed');
    }
    if (!processingHealthy) {
      throw new Error('processing health is not confirmed');
    }
    localSafety.machine.recover({
      timeMs: performance.now(),
      cameraOk: true,
      communicationOk: true,
    });
    localFaultReason = null;
    cameraReason = 'camera, detector, calibration and processing confirmed';
    logEvent('Local recovery explicitly confirmed');
    render();
  } catch (error) {
    localFailure(error.message);
  }
}

function startFrameWatchdog() {
  lastFrameAt = performance.now();
  clearInterval(frameWatchdog);
  frameWatchdog = setInterval(() => {
    if (
      cameraStream &&
      performance.now() - lastFrameAt > 2500
    ) {
      localFailure('stalled camera frames');
    }
  }, 250);

  const schedule = () => {
    if (typeof elements.preview.requestVideoFrameCallback !== 'function') {
      return;
    }
    frameCallbackId = elements.preview.requestVideoFrameCallback(() => {
      lastFrameAt = performance.now();
      schedule();
    });
  };
  schedule();
}

async function startCamera() {
  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('getUserMedia unavailable; secure context required');
    }
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
    elements.preview.srcObject = cameraStream;
    await elements.preview.play();
    const track = cameraStream.getVideoTracks()[0];
    if (!track || track.readyState !== 'live') {
      throw new Error('camera track is not live');
    }
    track.addEventListener('ended', () =>
      localFailure('camera track ended', { cameraFailed: true }),
    );
    track.addEventListener('mute', () =>
      localFailure('camera track muted', { cameraFailed: true }),
    );
    cameraHealthy = true;
    processingHealthy = true;
    if (detectorReady) detectorGuard.arm();
    cameraReason = 'camera preview running; real detector unavailable';
    localFaultReason = 'real detector unavailable';
    localSafety.processingFailure(performance.now());
    startFrameWatchdog();
    logEvent('Camera preview started; detector remains unavailable');
    render();
  } catch (error) {
    cameraHealthy = false;
    if (cameraStream) {
      for (const track of cameraStream.getTracks()) track.stop();
    }
    cameraStream = null;
    elements.preview.srcObject = null;
    localFailure(error.message, { cameraFailed: true });
  }
}

function stopCamera() {
  if (cameraStream) {
    for (const track of cameraStream.getTracks()) track.stop();
  }
  cameraStream = null;
  cameraHealthy = false;
  detectorReady = false;
  detectorHealthy = false;
  detectorAdapter = null;
  detectorLoadLifecycle.invalidate();
  detectorGuard.invalidate('camera stopped');
  elements.preview.srcObject = null;
  clearInterval(frameWatchdog);
  if (frameCallbackId && elements.preview.cancelVideoFrameCallback) {
    elements.preview.cancelVideoFrameCallback(frameCallbackId);
  }
  localFailure('camera stopped explicitly', { cameraFailed: true });
  logEvent('Camera stopped');
}

function applyCalibration() {
  try {
    calibration = new GroundPlaneCalibration({
      calibrationId: elements['calibration-id'].value,
      cameraHeightM: Number(elements['camera-height'].value),
      focalLengthPx: Number(elements['focal-length'].value),
      horizonY: Number(elements['horizon-y'].value),
      principalX: Number(elements['principal-x'].value),
      principalY: Number(elements['principal-y'].value),
      cameraOffsetM: Number(elements['camera-offset'].value),
      roadLengthM: Number(elements['road-length'].value),
      roadAxisSign: Number(elements['road-axis-sign'].value),
    });
    trackManager = new TrackManager(calibration);
    calibrationHealthy = true;
    logEvent(`Calibration applied: ${calibration.calibrationId}`);
    render();
  } catch (error) {
    calibrationHealthy = false;
    localFailure(`calibration error: ${error.message}`);
  }
}

async function loadDetector() {
  const loadToken = detectorLoadLifecycle.begin();
  try {
    detectorGuard.invalidate('detector reload');
    detectorReady = false;
    detectorHealthy = false;
    const runtimeUrl = elements['runtime-url'].value;
    const modelUrl = elements['model-url'].value;
    const modelVersion = elements['model-version'].value;
    if (
      typeof runtimeUrl !== 'string' ||
      !runtimeUrl.startsWith('/') ||
      runtimeUrl.includes('://')
    ) {
      throw new Error('runtime URL must be a same-origin local path');
    }

    if (
      typeof modelUrl !== 'string' ||
      !modelUrl.startsWith('/') ||
      modelUrl.includes('://')
    ) {
      throw new Error('model URL must be a same-origin local path');
    }
    if (
      !modelVersion ||
      modelVersion === 'yolov8n-pending-approval'
    ) {
      throw new Error('model/version identifier is not usable');
    }

    const result = await loadDetectorWithLifecycle({
      lifecycle: detectorLoadLifecycle,
      token: loadToken,
      runtimeUrl,
      modelUrl,
      modelVersion,
      loadRuntime: loadLocalRuntime,
      createAdapter: (options) =>
        new YOLOv8OnnxDetectorAdapter({
          ...options,
          confidenceThreshold: 0.25,
          iouThreshold: 0.45,
        }),
    });
    if (
      result.status === 'stale' ||
      !detectorLoadLifecycle.isCurrent(loadToken)
    ) {
      return;
    }
    detectorAdapter = result.adapter;
    detectorGuard.arm();
    detectorReady = true;
    detectorHealthy = true;
    processingHealthy = true;
    startDetectorLoop();
    logEvent(`Local detector loaded: ${modelVersion}`);
    render();
  } catch (error) {
    if (!detectorLoadLifecycle.isCurrent(loadToken)) {
      return;
    }
    detectorReady = false;
    detectorHealthy = false;
    localFailure(
      `detector load error: ${error.message}`,
      { detectorFailed: true },
    );
  }
}

async function runGeneratedTest() {
  try {
    if (!detectorReady || !detectorAdapter) {
      throw new Error('load the local detector first');
    }
    const width = 640;
    const height = 640;
    const pixels = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i += 1) {
      const offset = i * 4;
      pixels[offset] = 114;
      pixels[offset + 1] = 114;
      pixels[offset + 2] = 114;
      pixels[offset + 3] = 255;
    }
    const detections = await detectorAdapter.detectFromImageData(
      { width, height, data: pixels },
      Date.now(),
    );
    elements['generated-test-status'].textContent =
      `Generated test: REAL MODEL INFERENCE — ${detections.length} vehicle detections`;
    logEvent(
      `Real model generated-input inference: ${detections.length} vehicle detections`,
    );
    render();
  } catch (error) {
    elements['generated-test-status'].textContent =
      `Generated test: FAILED — ${error.message}`;
    localFailure(
      `generated model test error: ${error.message}`,
      { detectorFailed: true },
    );
  }
}

async function processDetectorFrame() {
  if (
    !detectorReady ||
    !detectorAdapter ||
    !cameraHealthy ||
    !cameraStream ||
    !trackManager
  ) {
    return;
  }
  const result = await detectorGuard.run(
    () =>
      detectorAdapter.detectFromVideo(
        elements.preview,
        Date.now(),
      ),
    2500,
  );
  if (result.status === 'busy' || result.status === 'invalidated') {
    return;
  }
  if (result.status === 'faulted') {
    if (localFaultReason !== result.reason) {
      localFailure(result.reason, { detectorFailed: true });
    }
    return;
  }

  const nowMs = Date.now();
  const observations = trackManager.update(result.value, nowMs);
  localObservation = observations[0] ?? null;
  processingHealthy = true;
  if (localObservation) sendObservation();
  render();
}

function startDetectorLoop() {
  clearInterval(detectorTimer);
  detectorTimer = setInterval(() => {
    processDetectorFrame();
  }, 250);
}

function applyDetection() {
  try {
    if (!trackManager) throw new Error('apply calibration first');
    const detection = JSON.parse(elements['detection-json'].value);
    if (!['manual', 'synthetic'].includes(detection.source)) {
      throw new Error('source must be manual or synthetic');
    }
    detection.detectorName = 'manual-synthetic-test';
    trackManager.update([detection], Date.now());
    const observations = trackManager.getObservations();
    localObservation = observations[0] ?? null;
    if (!localObservation) {
      logEvent('Waiting for a second labeled frame to estimate direction/speed');
      render();
      return;
    }
    sendObservation();
    logEvent(`Synthetic/manual observation applied: ${localObservation.vehicleId}`);
    render();
  } catch (error) {
    localFailure(`manual/synthetic input error: ${error.message}`);
  }
}

function handlePeerMessage(text) {
  try {
    const message = PeerProtocol.decode(text);
    if (message.type === 'heartbeat') {
      peerHeartbeat = message;
      const localReceivedAtMs = Date.now();
      if (
        message.echoTimestampMs !== undefined &&
        message.peerReceivedAtMs !== undefined
      ) {
        const observed = peerClockEstimator.observe({
          localSentMs: message.echoTimestampMs,
          peerReceivedMs: message.peerReceivedAtMs,
          peerSentMs: message.timestampMs,
          localReceivedMs: localReceivedAtMs,
        });
        const age = observed
          ? peerClockEstimator.estimateAge(
            message.timestampMs,
            localReceivedAtMs,
          )
          : null;
        if (
          !age ||
          !peerFreshness.heartbeat(message.timestampMs, {
            clockOffsetMs: peerClockEstimator.offsetMs,
            uncertaintyMs: age.uncertaintyMs,
            receivedAtMs: localReceivedAtMs,
          })
        ) {
          peerFailure('peer clock age unknown or heartbeat out of order');
          return;
        }
      } else {
        sendHeartbeat(message.timestampMs, localReceivedAtMs);
        logEvent('Peer heartbeat echoed for clock estimation');
      }

      peerRecoveryAvailable =
        message.cameraOk &&
        message.detectorOk &&
        message.calibrationOk &&
        message.processingOk;
      peerSafety.heartbeat({
        timeMs: performance.now(),
        cameraOk: peerRecoveryAvailable,
        communicationOk: true,
      });
      if (message.echoTimestampMs === undefined) {
        render();
        return;
      }
      logEvent('Peer heartbeat received');
    } else if (message.type === 'observation') {
      peerObservation = message.observation;
      peerObservationReceivedAtMs = Date.now();
      logEvent(`Peer observation received: ${peerObservation.vehicleId}`);
    } else if (message.type === 'fault') {
      peerFailure(message.reason);
    }
    render();
  } catch (error) {
    peerFailure(`invalid peer message: ${error.message}`);
  }
}

function confirmPeerRecovery() {
  try {
    if (!peerHeartbeat || !peerRecoveryAvailable) {
      throw new Error('confirmed healthy peer heartbeat unavailable');
    }
    if (!peerFreshness.check(Date.now()).fresh) {
      throw new Error('peer heartbeat is stale');
    }
    peerSafety.machine.recover({
      timeMs: performance.now(),
      cameraOk: true,
      communicationOk: true,
    });
    peerFaultReason = 'peer recovery confirmed';
    peerState = 'connected';
    logEvent('Peer recovery explicitly confirmed');
    render();
  } catch (error) {
    peerFailure(error.message);
  }
}

async function createOffer() {
  try {
    elements['offer-json'].value = await pairing.createOffer();
    logEvent('Offer created; copy it to the other phone');
  } catch (error) {
    peerFailure(error.message);
  }
}

async function acceptOffer() {
  try {
    elements['answer-json'].value = await pairing.acceptOffer(
      elements['remote-offer-json'].value,
    );
    logEvent('Offer accepted; copy answer to the other phone');
  } catch (error) {
    peerFailure(error.message);
  }
}

async function applyAnswer() {
  try {
    await pairing.applyAnswer(elements['answer-json'].value);
    logEvent('Answer applied');
  } catch (error) {
    peerFailure(error.message);
  }
}

async function enableExchange() {
  try {
    await pairing.waitForChannelOpen(10000);
    exchangeEnabled = true;
    peerFreshness.start(Date.now());
    clearInterval(heartbeatTimer);
    heartbeatTimer = setInterval(sendHeartbeat, 750);
    sendHeartbeat();
    logEvent('Exchange explicitly enabled');
    render();
  } catch (error) {
    exchangeEnabled = false;
    peerFailure(error.message);
  }
}

function disableExchange() {
  exchangeEnabled = false;
  clearInterval(heartbeatTimer);
  peerFailure('exchange disabled explicitly');
  logEvent('Exchange explicitly disabled');
  render();
}

function resetPairing() {
  exchangeEnabled = false;
  clearInterval(heartbeatTimer);
  pairing.reset();
  peerFailure('manual pairing required');
  peerState = 'unpaired';
  peerFaultReason = 'manual pairing required';
  peerObservation = null;
  peerObservationReceivedAtMs = null;
  peerHeartbeat = null;
  peerRecoveryAvailable = false;
  peerClockEstimator.invalidate();
  logEvent('Pairing reset');
  render();
}

const pairing = new PeerPairing({
  onStateChange(state) {
    peerState = state;
    if (state === 'connected') {
      peerFaultReason = 'connected; waiting for heartbeat';
      peerFreshness.start(Date.now());
      logEvent('Data channel connected');
    } else if (
      state === 'failed' ||
      state === 'disconnected' ||
      state === 'closed' ||
      state === 'ice-failed' ||
      state === 'ice-disconnected' ||
      state === 'channel-error'
    ) {
      peerFailure(`link ${state}`);
    } else {
      peerState = state;
      peerFaultReason =
        state === 'connecting'
          ? 'waiting for data channel'
          : `link ${state}`;
    }
    render();
  },
  onMessage: handlePeerMessage,
});

elements['start-camera'].addEventListener('click', startCamera);
elements['stop-camera'].addEventListener('click', stopCamera);
elements['enable-sound'].addEventListener('click', async () => {
  soundEnabled = true;
  audioContext = new AudioContext();
  await audioContext.resume();
  logEvent('Sound enabled by user');
});
elements['apply-calibration'].addEventListener('click', applyCalibration);
elements['load-detector'].addEventListener('click', loadDetector);
elements['run-generated-test'].addEventListener(
  'click',
  runGeneratedTest,
);
elements['apply-detection'].addEventListener('click', applyDetection);
elements['create-offer'].addEventListener('click', createOffer);
elements['accept-offer'].addEventListener('click', acceptOffer);
elements['apply-answer'].addEventListener('click', applyAnswer);
elements['enable-exchange'].addEventListener('click', enableExchange);
elements['disable-exchange'].addEventListener('click', disableExchange);
elements['reset-pairing'].addEventListener('click', resetPairing);
elements['confirm-local-recovery'].addEventListener(
  'click',
  confirmLocalRecovery,
);
elements['confirm-recovery'].addEventListener('click', confirmPeerRecovery);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    localFailure('page hidden or paused');
  }
});
window.addEventListener('pagehide', () => localFailure('page hidden or paused'));
elements.preview.addEventListener('pause', () => {
  if (cameraStream) localFailure('preview paused');
});
elements.preview.addEventListener('waiting', () =>
  localFailure('preview stalled'),
);
elements.preview.addEventListener('error', () =>
  localFailure('preview processing error'),
);

clearInterval(staleTimer);
staleTimer = setInterval(() => {
  if (
    exchangeEnabled &&
    peerState === 'connected' &&
    !peerFreshness.check(Date.now()).fresh
  ) {
    peerFailure('peer heartbeat stale');
  }
  if (localObservation && peerObservation) {
    render();
  }
}, 250);

render();
