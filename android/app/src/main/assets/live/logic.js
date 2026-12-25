'use strict';

(function exposeLiveLogic(root, factory) {
  const stateApi =
    root && root.BlindTurnStateMachine
      ? root.BlindTurnStateMachine
      : typeof require === 'function'
        ? require('../src/state-machine')
        : null;
  const api = factory(stateApi);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BlindTurnLiveLogic = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createLiveLogic(stateApi) {
  const { SafetyStateMachine, STATES } = stateApi;

  function finite(value, name) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new TypeError(`${name} must be a finite number`);
    }
    return value;
  }

  function validateCalibration(input) {
    if (!input || typeof input !== 'object') {
      throw new TypeError('calibration must be an object');
    }
    const calibration = {
      calibrationId: String(input.calibrationId ?? ''),
      cameraHeightM: finite(input.cameraHeightM, 'cameraHeightM'),
      focalLengthPx: finite(input.focalLengthPx, 'focalLengthPx'),
      horizonY: finite(input.horizonY, 'horizonY'),
      principalX: finite(input.principalX, 'principalX'),
      principalY: finite(input.principalY, 'principalY'),
      cameraOffsetM: finite(input.cameraOffsetM ?? 0, 'cameraOffsetM'),
      roadAxisSign: input.roadAxisSign === -1 ? -1 : 1,
      roadLengthM: finite(input.roadLengthM, 'roadLengthM'),
    };
    if (!calibration.calibrationId) {
      throw new TypeError('calibrationId is required');
    }
    if (
      calibration.cameraHeightM <= 0 ||
      calibration.focalLengthPx <= 0 ||
      calibration.roadLengthM <= 0
    ) {
      throw new TypeError('calibration dimensions must be positive');
    }
    return calibration;
  }

  class GroundPlaneCalibration {
    constructor(input) {
      Object.assign(this, validateCalibration(input));
    }

    calibrateDetection(detection, timestampMs) {
      if (!detection || detection.label !== 'vehicle') {
        throw new TypeError('detection must explicitly label a vehicle');
      }
      if (
        typeof detection.confidence !== 'number' ||
        !Number.isFinite(detection.confidence) ||
        detection.confidence < 0 ||
        detection.confidence > 1
      ) {
        throw new TypeError('detection confidence must be between 0 and 1');
      }
      const box = detection.box;
      if (
        !box ||
        !['x', 'y', 'width', 'height'].every((key) => Number.isFinite(box[key]))
      ) {
        throw new TypeError('detection box is incomplete');
      }
      const bottomY = box.y + box.height;
      const groundDelta = bottomY - this.horizonY;
      if (groundDelta <= 0) {
        throw new TypeError('detection ground point is not below the horizon');
      }
      const centerX = box.x + box.width / 2;
      const distanceM =
        (this.cameraHeightM * this.focalLengthPx) / groundDelta;
      const lateralM =
        ((centerX - this.principalX) * distanceM) / this.focalLengthPx;
      const positionM =
        this.cameraOffsetM + this.roadAxisSign * distanceM;
      if (positionM < 0 || positionM > this.roadLengthM) {
        throw new TypeError('calibrated position is outside the road length');
      }
      return {
        source: detection.source ?? 'real',
        vehicleId: String(detection.vehicleId ?? ''),
        label: 'vehicle',
        positionM,
        lateralM,
        distanceM,
        confidence: detection.confidence,
        timestampMs: finite(timestampMs, 'timestampMs'),
        calibrationId: this.calibrationId,
        detectorName: String(detection.detectorName ?? ''),
        modelVersion: String(detection.modelVersion ?? ''),
      };
    }
  }

  class TrackManager {
    constructor(
      calibration,
      {
        maximumAssociationDistancePx = 120,
        maximumTrackAgeMs = 1500,
        minimumConfidence = 0.5,
      } = {},
    ) {
      if (!(calibration instanceof GroundPlaneCalibration)) {
        throw new TypeError('calibration must be a GroundPlaneCalibration');
      }
      this.calibration = calibration;
      this.maximumAssociationDistancePx = maximumAssociationDistancePx;
      this.maximumTrackAgeMs = maximumTrackAgeMs;
      this.minimumConfidence = minimumConfidence;
      this.tracks = new Map();
      this.nextTrackId = 1;
    }

    update(detections, timestampMs) {
      if (!Array.isArray(detections)) {
        throw new TypeError('detections must be an array');
      }
      const nowMs = finite(timestampMs, 'timestampMs');
      if (
        this.lastUpdateMs !== undefined &&
        nowMs < this.lastUpdateMs
      ) {
        throw new TypeError('track update is out of order');
      }
      this.lastUpdateMs = nowMs;
      for (const [id, track] of this.tracks) {
        if (nowMs - track.timestampMs > this.maximumTrackAgeMs) {
          this.tracks.delete(id);
        }
      }
      const candidates = detections.map((detection) => ({
        detection,
        calibrated: this.calibration.calibrateDetection(detection, nowMs),
      }));

      for (const candidate of candidates) {
        let bestTrack = null;
        let bestDistance = Infinity;
        for (const track of this.tracks.values()) {
          const distance = this._centerDistance(
            candidate.detection.box,
            track.lastBox,
          );
          if (distance < bestDistance) {
            bestDistance = distance;
            bestTrack = track;
          }
        }

        if (
          !bestTrack ||
          bestDistance > this.maximumAssociationDistancePx
        ) {
          bestTrack = {
            id: `track-${this.nextTrackId++}`,
            lastBox: candidate.detection.box,
            positionM: candidate.calibrated.positionM,
            timestampMs: nowMs,
            speedMps: 0,
            direction: 'unknown',
            lateralM: candidate.calibrated.lateralM,
            confidence: candidate.calibrated.confidence,
            source: candidate.calibrated.source,
            detectorName: candidate.calibrated.detectorName,
            modelVersion: candidate.calibrated.modelVersion,
          };
          this.tracks.set(bestTrack.id, bestTrack);
        } else {
          const dt = (nowMs - bestTrack.timestampMs) / 1000;
          if (dt > 0) {
            const delta = candidate.calibrated.positionM - bestTrack.positionM;
            bestTrack.speedMps = Math.abs(delta) / dt;
            bestTrack.direction =
              delta > 0 ? 'positive' : delta < 0 ? 'negative' : 'unknown';
          }
          bestTrack.lastBox = candidate.detection.box;
          bestTrack.positionM = candidate.calibrated.positionM;
          bestTrack.lateralM = candidate.calibrated.lateralM;
          bestTrack.timestampMs = nowMs;
          bestTrack.confidence = candidate.calibrated.confidence;
          bestTrack.source = candidate.calibrated.source;
          bestTrack.detectorName = candidate.calibrated.detectorName;
          bestTrack.modelVersion = candidate.calibrated.modelVersion;
        }
      }

      return this.getObservations();
    }

    getObservations() {
      return [...this.tracks.values()]
        .filter(
          (track) =>
            track.confidence >= this.minimumConfidence &&
            track.speedMps > 0 &&
            ['positive', 'negative'].includes(track.direction),
        )
        .map((track) => ({
          source: track.source,
          vehicleId: `track-${track.id}`,
          label: 'vehicle',
          positionM: track.positionM,
          lateralM: track.lateralM,
          speedMps: track.speedMps,
          direction: track.direction,
          confidence: track.confidence,
          timestampMs: track.timestampMs,
          calibrationId: this.calibration.calibrationId,
          detectorName: track.detectorName || 'tracked-calibrated-detection',
          modelVersion: track.modelVersion || '',
        }));
    }

    _centerDistance(a, b) {
      const ax = a.x + a.width / 2;
      const ay = a.y + a.height / 2;
      const bx = b.x + b.width / 2;
      const by = b.y + b.height / 2;
      return Math.hypot(ax - bx, ay - by);
    }
  }

  function validateObservation(input) {
    if (!input || typeof input !== 'object') {
      throw new TypeError('observation must be an object');
    }
    if (!['real', 'manual', 'synthetic'].includes(input.source)) {
      throw new TypeError('observation source must be real, manual, or synthetic');
    }
    if (!['positive', 'negative'].includes(input.direction)) {
      throw new TypeError('observation direction must be positive or negative');
    }
    const observation = {
      source: input.source,
      vehicleId: String(input.vehicleId ?? ''),
      label: 'vehicle',
      positionM: finite(input.positionM, 'positionM'),
      lateralM: finite(input.lateralM ?? 0, 'lateralM'),
      speedMps: finite(input.speedMps, 'speedMps'),
      direction: input.direction,
      confidence: finite(input.confidence, 'confidence'),
      timestampMs: finite(input.timestampMs, 'timestampMs'),
      calibrationId: String(input.calibrationId ?? ''),
      detectorName: String(input.detectorName ?? ''),
      modelVersion: String(input.modelVersion ?? ''),
    };
    if (!observation.vehicleId || !observation.calibrationId) {
      throw new TypeError('vehicleId and calibrationId are required');
    }
    if (
      observation.speedMps < 0 ||
      observation.confidence < 0 ||
      observation.confidence > 1
    ) {
      throw new TypeError('speed and confidence values are invalid');
    }
    if (
      observation.source === 'real' &&
      (!observation.detectorName || !observation.modelVersion)
    ) {
      throw new TypeError(
        'real observations require detectorName and modelVersion',
      );
    }
    return observation;
  }

  class CollisionRiskEvaluator {
    constructor({
      maximumAgeMs = 1500,
      minimumConfidence = 0.5,
      maximumDistanceM = 20,
      maximumTimeToCollisionSec = 3,
    } = {}) {
      this.maximumAgeMs = maximumAgeMs;
      this.minimumConfidence = minimumConfidence;
      this.maximumDistanceM = maximumDistanceM;
      this.maximumTimeToCollisionSec = maximumTimeToCollisionSec;
    }

    evaluate(localInput, peerInput, nowMs, options = {}) {
      const now = finite(nowMs, 'nowMs');
      let local;
      let peer;
      try {
        local = validateObservation(localInput);
        peer = validateObservation(peerInput);
      } catch (error) {
        return { status: 'unavailable', reason: error.message };
      }

      if (now - local.timestampMs > this.maximumAgeMs) {
        return { status: 'unavailable', reason: 'observation stale' };
      }
      if (local.timestampMs > now) {
        return { status: 'unavailable', reason: 'observation out of order' };
      }
      if (options.peerAgeBoundMs === undefined) {
        if (now - peer.timestampMs > this.maximumAgeMs) {
          return { status: 'unavailable', reason: 'observation stale' };
        }
        if (peer.timestampMs > now) {
          return { status: 'unavailable', reason: 'observation out of order' };
        }
      } else {
        if (
          typeof options.peerAgeBoundMs !== 'number' ||
          !Number.isFinite(options.peerAgeBoundMs) ||
          options.peerAgeBoundMs < 0
        ) {
          return { status: 'unavailable', reason: 'peer age bound unknown' };
        }
        if (options.peerAgeBoundMs > this.maximumAgeMs) {
          return { status: 'unavailable', reason: 'observation stale' };
        }
      }
      if (
        local.confidence < this.minimumConfidence ||
        peer.confidence < this.minimumConfidence
      ) {
        return { status: 'unavailable', reason: 'confidence too low' };
      }
      if (
        local.calibrationId !== peer.calibrationId
      ) {
        return { status: 'unavailable', reason: 'calibration mismatch' };
      }

      const relativeDistanceM = Math.abs(
        local.positionM - peer.positionM,
      );
      const opposing =
        local.direction !== peer.direction;
      const closingSpeedMps = opposing
        ? local.speedMps + peer.speedMps
        : 0;
      const timeToCollisionSec =
        closingSpeedMps > 0
          ? relativeDistanceM / closingSpeedMps
          : null;
      const collisionRisk =
        opposing &&
        relativeDistanceM <= this.maximumDistanceM &&
        timeToCollisionSec !== null &&
        timeToCollisionSec <= this.maximumTimeToCollisionSec;

      return {
        status: collisionRisk ? 'collision-risk' : 'not-confirmed',
        collisionRisk,
        relativeDistanceM,
        closingSpeedMps,
        timeToCollisionSec,
        provenance:
          local.source === 'real' && peer.source === 'real'
            ? 'real'
            : 'synthetic-or-manual',
      };
    }
  }

  class FreshnessMonitor {
    constructor({ timeoutMs = 2500, now = () => Date.now() } = {}) {
      this.timeoutMs = timeoutMs;
      this.now = now;
      this.lastHeartbeatMs = null;
      this.startedAtMs = null;
    }

    start(timeMs = this.now()) {
      this.startedAtMs = finite(timeMs, 'timeMs');
      this.lastHeartbeatMs = null;
      this.lastHeartbeatReceivedMs = undefined;
      this.lastHeartbeatLowerAgeMs = undefined;
      this.lastHeartbeatUpperAgeMs = undefined;
    }

    heartbeat(timeMs = this.now()) {
      const options =
        arguments.length > 1 && typeof arguments[1] === 'object'
          ? arguments[1]
          : {};
      const next = finite(timeMs, 'timeMs');
      let clockOffsetMs = 0;
      let uncertaintyMs = 0;
      let receivedAtMs = next;
      if (arguments.length > 1) {
        if (
          typeof options.clockOffsetMs !== 'number' ||
          !Number.isFinite(options.clockOffsetMs) ||
          typeof options.uncertaintyMs !== 'number' ||
          !Number.isFinite(options.uncertaintyMs) ||
          typeof options.receivedAtMs !== 'number' ||
          !Number.isFinite(options.receivedAtMs)
        ) {
          return false;
        }
        clockOffsetMs = options.clockOffsetMs;
        uncertaintyMs = options.uncertaintyMs;
        receivedAtMs = options.receivedAtMs;
      }
      if (uncertaintyMs < 0) {
        return false;
      }
      const estimatedLocalMs = next - clockOffsetMs;
      if (
        this.lastHeartbeatMs !== null &&
        estimatedLocalMs < this.lastHeartbeatMs
      ) {
        return false;
      }
      const ageMs = receivedAtMs - estimatedLocalMs;
      const lowerAgeMs = ageMs - uncertaintyMs;
      const upperAgeMs = ageMs + uncertaintyMs;
      if (lowerAgeMs < 0 || upperAgeMs < 0) {
        return false;
      }
      this.lastHeartbeatMs = estimatedLocalMs;
      this.lastHeartbeatReceivedMs = receivedAtMs;
      this.lastHeartbeatLowerAgeMs = lowerAgeMs;
      this.lastHeartbeatUpperAgeMs = upperAgeMs;
      return true;
    }

    check(timeMs = this.now()) {
      const now = finite(timeMs, 'timeMs');
      if (this.startedAtMs === null) {
        return { fresh: false, reason: 'link not started' };
      }
      if (this.lastHeartbeatMs === null) {
        return { fresh: false, reason: 'heartbeat missing' };
      }
      if (
        this.lastHeartbeatReceivedMs === undefined ||
        this.lastHeartbeatLowerAgeMs === undefined ||
        this.lastHeartbeatUpperAgeMs === undefined
      ) {
        return { fresh: false, reason: 'heartbeat age unknown' };
      }
      if (now - this.lastHeartbeatReceivedMs < 0) {
        return { fresh: false, reason: 'heartbeat out of order' };
      }
      const elapsedMs = now - this.lastHeartbeatReceivedMs;
      const lowerAgeMs = this.lastHeartbeatLowerAgeMs + elapsedMs;
      const upperAgeMs = this.lastHeartbeatUpperAgeMs + elapsedMs;
      if (lowerAgeMs < 0 || upperAgeMs < 0) {
        return { fresh: false, reason: 'heartbeat age unknown' };
      }
      if (upperAgeMs > this.timeoutMs) {
        return { fresh: false, reason: 'heartbeat stale' };
      }
      return { fresh: true, reason: 'heartbeat fresh' };
    }
  }

  class PeerClockEstimator {
    constructor({
      maxRoundTripMs = 5000,
      maxOffsetJumpMs = 500,
      maxDriftPpm = 1000,
      maxEstimateAgeMs = 5000,
    } = {}) {
      this.maxRoundTripMs = maxRoundTripMs;
      this.maxOffsetJumpMs = maxOffsetJumpMs;
      this.maxDriftPpm = maxDriftPpm;
      this.maxEstimateAgeMs = maxEstimateAgeMs;
      this.offsetMs = null;
      this.uncertaintyMs = null;
      this.roundTripMs = null;
      this.lastSyncLocalReceivedMs = null;
      this.lastOffsetMs = null;
      this.baseUncertaintyMs = null;
    }

    observe({
      localSentMs,
      peerReceivedMs,
      peerSentMs,
      localReceivedMs,
    }) {
      const values = [
        localSentMs,
        peerReceivedMs,
        peerSentMs,
        localReceivedMs,
      ];
      if (values.some((value) => !Number.isFinite(value))) {
        this.invalidate();
        return false;
      }
      if (
        localReceivedMs < localSentMs ||
        peerSentMs < peerReceivedMs
      ) {
        this.invalidate();
        return false;
      }
      const roundTripMs =
        (localReceivedMs - localSentMs) -
        (peerSentMs - peerReceivedMs);
      if (
        roundTripMs < 0 ||
        roundTripMs > this.maxRoundTripMs
      ) {
        this.invalidate();
        return false;
      }
      const offsetMs =
        ((peerReceivedMs - localSentMs) +
          (peerSentMs - localReceivedMs)) /
        2;
      if (
        this.lastOffsetMs !== null &&
        Math.abs(offsetMs - this.lastOffsetMs) > this.maxOffsetJumpMs
      ) {
        this.invalidate();
        return false;
      }
      if (this.lastSyncLocalReceivedMs !== null) {
        const elapsedMs =
          localReceivedMs - this.lastSyncLocalReceivedMs;
        if (elapsedMs <= 0) {
          this.invalidate();
          return false;
        }
        const driftPpm =
          Math.abs(offsetMs - this.lastOffsetMs) /
          elapsedMs *
          1000000;
        if (driftPpm > this.maxDriftPpm) {
          this.invalidate();
          return false;
        }
      }
      this.offsetMs = offsetMs;
      this.roundTripMs = roundTripMs;
      this.baseUncertaintyMs = roundTripMs / 2;
      this.uncertaintyMs = this.baseUncertaintyMs;
      this.lastOffsetMs = offsetMs;
      this.lastSyncLocalReceivedMs = localReceivedMs;
      return true;
    }

    estimateAge(peerTimestampMs, localReceivedMs) {
      if (
        this.offsetMs === null ||
        this.baseUncertaintyMs === null ||
        this.lastSyncLocalReceivedMs === null ||
        !Number.isFinite(peerTimestampMs) ||
        !Number.isFinite(localReceivedMs)
      ) {
        return null;
      }
      const elapsedSinceSyncMs =
        localReceivedMs - this.lastSyncLocalReceivedMs;
      if (
        elapsedSinceSyncMs < 0 ||
        elapsedSinceSyncMs > this.maxEstimateAgeMs
      ) {
        return null;
      }
      const uncertaintyMs =
        this.baseUncertaintyMs +
        (this.maxDriftPpm / 1000000) * elapsedSinceSyncMs;
      const estimatedLocalMs = peerTimestampMs - this.offsetMs;
      const ageMs = localReceivedMs - estimatedLocalMs;
      const lowerMs = ageMs - uncertaintyMs;
      const upperMs = ageMs + uncertaintyMs;
      if (lowerMs < 0 || upperMs < 0) {
        return null;
      }
      return {
        ageMs,
        uncertaintyMs,
        lowerMs,
        upperMs,
      };
    }

    invalidate() {
      this.offsetMs = null;
      this.uncertaintyMs = null;
      this.roundTripMs = null;
      this.lastSyncLocalReceivedMs = null;
      this.lastOffsetMs = null;
      this.baseUncertaintyMs = null;
    }
  }

  class PeerProtocol {
    static encode(message) {
      this.validate(message);
      return JSON.stringify(message);
    }

    static decode(text) {
      let message;
      try {
        message = JSON.parse(text);
      } catch {
        throw new TypeError('peer message is not valid JSON');
      }
      return this.validate(message);
    }

    static validate(message) {
      if (!message || typeof message !== 'object') {
        throw new TypeError('peer message must be an object');
      }
      if (!['heartbeat', 'observation', 'fault'].includes(message.type)) {
        throw new TypeError('peer message type is unsupported');
      }
      finite(message.timestampMs, 'timestampMs');
      if (message.type === 'heartbeat') {
        for (const key of [
          'cameraOk',
          'detectorOk',
          'calibrationOk',
          'processingOk',
        ]) {
          if (typeof message[key] !== 'boolean') {
            throw new TypeError(`heartbeat ${key} must be boolean`);
          }
          if (
            message.echoTimestampMs !== undefined &&
            message.peerReceivedAtMs === undefined
          ) {
            throw new TypeError('heartbeat echo requires peerReceivedAtMs');
          }
          if (
            message.peerReceivedAtMs !== undefined &&
            message.echoTimestampMs === undefined
          ) {
            throw new TypeError('heartbeat peerReceivedAtMs requires echoTimestampMs');
          }
          if (message.echoTimestampMs !== undefined) {
            finite(message.echoTimestampMs, 'echoTimestampMs');
            finite(message.peerReceivedAtMs, 'peerReceivedAtMs');
          }
        }
      }
      if (message.type === 'observation') {
        validateObservation(message.observation);
      }
      if (message.type === 'fault') {
        if (typeof message.reason !== 'string' || !message.reason) {
          throw new TypeError('fault reason is required');
        }
      }
      return message;
    }
  }

  class LiveSafetyController {
    constructor({
      heartbeatTimeoutMs = 2500,
      now = () => Date.now(),
    } = {}) {
      this.machine = new SafetyStateMachine({
        heartbeatTimeoutMs,
        now,
      });
      this.now = now;
    }

    start(timeMs = this.now()) {
      return this.machine.recover({
        timeMs,
        cameraOk: true,
        communicationOk: true,
      });
    }

    cameraFailure(timeMs = this.now()) {
      return this.machine.handle({ type: 'camera_failure', timeMs });
    }

    processingFailure(timeMs = this.now()) {
      return this.machine.handle({ type: 'camera_failure', timeMs });
    }

    linkFailure(timeMs = this.now()) {
      return this.machine.handle({ type: 'communication_failure', timeMs });
    }

    heartbeat({
      timeMs = this.now(),
      cameraOk,
      communicationOk,
    } = {}) {
      return this.machine.handle({
        type: 'heartbeat',
        timeMs,
        cameraOk,
        communicationOk,
      });
    }

    tick(timeMs = this.now()) {
      return this.machine.handle({ type: 'tick', timeMs });
    }

    snapshot() {
      return this.machine.snapshot();
    }
  }

  class DetectorUnavailableAdapter {
    async detect() {
      throw new Error('real detector runtime is not installed');
    }
  }

  return {
    STATES,
    GroundPlaneCalibration,
    TrackManager,
    validateObservation,
    CollisionRiskEvaluator,
    FreshnessMonitor,
    PeerClockEstimator,
    PeerProtocol,
    LiveSafetyController,
    DetectorUnavailableAdapter,
  };
});
