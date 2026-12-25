'use strict';

(function exposeStateMachine(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BlindTurnStateMachine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createStateMachine() {
  const STATES = Object.freeze({
    CAUTION: 'CAUTION',
    VEHICLE_COMING: 'VEHICLE COMING',
    OPPOSING_DANGER: 'OPPOSING DANGER',
    OVERDUE: 'OVERDUE VEHICLE IN BEND',
    FAULT: 'FAULT',
  });

  class SafetyStateMachine {
    constructor({
      overdueMs = 5000,
      heartbeatTimeoutMs = 1500,
      now = () => Date.now(),
    } = {}) {
      if (!Number.isFinite(overdueMs) || overdueMs < 0) {
        throw new TypeError('overdueMs must be a non-negative number');
      }
      if (!Number.isFinite(heartbeatTimeoutMs) || heartbeatTimeoutMs < 0) {
        throw new TypeError('heartbeatTimeoutMs must be a non-negative number');
      }

      this.overdueMs = overdueMs;
      this.heartbeatTimeoutMs = heartbeatTimeoutMs;
      this.now = now;
      this.state = STATES.FAULT;
      this.entries = 0;
      this.exits = 0;
      this.inBend = 0;
      this.entryTimesMs = [];
      this.opposingDanger = false;
      this.cameraHealthy = null;
      this.communicationHealthy = null;
      this.lastHeartbeatMs = null;
      this.lastEventTimeMs = null;
      this.lastEvent = 'initialized';
      this.reason = 'startup requires explicit confirmed recovery';
      this.faultLatched = true;
      this.latchedReason = this.reason;
    }

    handle(event) {
      if (!event || typeof event !== 'object') {
        throw new TypeError('event must be an object');
      }

      const timeMs = event.timeMs ?? this.now();
      if (!Number.isFinite(timeMs)) {
        throw new TypeError('event.timeMs must be a finite number');
      }

      if (
        this.lastEventTimeMs !== null &&
        timeMs < this.lastEventTimeMs
      ) {
        this._latchFault('out-of-order input');
        this.lastEvent = event.type ?? 'unknown';
        this._recompute(timeMs);
        return this.snapshot();
      }

      this.lastEventTimeMs = timeMs;

      switch (event.type) {
        case 'heartbeat':
          this.cameraHealthy = this._healthValue(event.cameraOk);
          this.communicationHealthy = this._healthValue(event.communicationOk);
          this.lastHeartbeatMs = timeMs;
          this.lastEvent = 'heartbeat';
          if (
            this.cameraHealthy !== true ||
            this.communicationHealthy !== true
          ) {
            this._latchFault(this._healthFailureReason());
          }
          break;
        case 'camera_failure':
          this.cameraHealthy = false;
          this._latchFault('camera failure');
          this.lastEvent = 'camera_failure';
          break;
        case 'communication_failure':
          this.communicationHealthy = false;
          this._latchFault('communication failure');
          this.lastEvent = 'communication_failure';
          break;
        case 'entry':
          this.entries += 1;
          this.inBend += 1;
          this.entryTimesMs.push(timeMs);
          this.lastEvent = 'entry';
          break;
        case 'exit':
          this.exits += 1;
          this.inBend = Math.max(0, this.inBend - 1);
          if (this.entryTimesMs.length > 0) this.entryTimesMs.shift();
          this.lastEvent = 'exit';
          break;
        case 'opposing_danger':
          this.opposingDanger = event.active === true;
          this.lastEvent = 'opposing_danger';
          break;
        case 'tick':
          this.lastEvent = 'tick';
          break;
        default:
          this._latchFault(`unknown event type: ${event.type}`);
          this.lastEvent = event.type ?? 'unknown';
      }

      this._recompute(timeMs);
      return this.snapshot();
    }

    recover({
      timeMs = this.now(),
      cameraOk,
      communicationOk,
    } = {}) {
      if (!Number.isFinite(timeMs)) {
        throw new TypeError('timeMs must be a finite number');
      }

      if (
        this.lastEventTimeMs !== null &&
        timeMs < this.lastEventTimeMs
      ) {
        this._latchFault('out-of-order recovery');
        this.lastEvent = 'recovery_rejected';
        this._recompute(timeMs);
        return this.snapshot();
      }

      this.lastEventTimeMs = timeMs;
      this.lastEvent = 'recovery_attempted';

      if (cameraOk !== true || communicationOk !== true) {
        this.cameraHealthy = this._healthValue(cameraOk);
        this.communicationHealthy = this._healthValue(communicationOk);
        this._latchFault(this._healthFailureReason());
        this._recompute(timeMs);
        return this.snapshot();
      }

      this.cameraHealthy = true;
      this.communicationHealthy = true;
      this.lastHeartbeatMs = timeMs;
      this.faultLatched = false;
      this.latchedReason = null;
      this.lastEvent = 'recovered';
      this._recompute(timeMs);
      return this.snapshot();
    }

    snapshot() {
      return {
        state: this.state,
        entries: this.entries,
        exits: this.exits,
        inBend: this.inBend,
        opposingDanger: this.opposingDanger,
        cameraHealthy: this.cameraHealthy,
        communicationHealthy: this.communicationHealthy,
        faultLatched: this.faultLatched,
        lastEvent: this.lastEvent,
        reason: this.reason,
      };
    }

    _healthValue(value) {
      return value === true ? true : value === false ? false : null;
    }

    _healthFailureReason() {
      if (this.cameraHealthy === false) return 'camera failure';
      if (this.communicationHealthy === false) return 'communication failure';
      if (this.cameraHealthy === null) return 'camera health unknown';
      return 'communication health unknown';
    }

    _latchFault(reason) {
      this.faultLatched = true;
      this.latchedReason = reason;
    }

    _recompute(timeMs) {
      if (this.faultLatched) {
        this.state = STATES.FAULT;
        this.reason = this.latchedReason;
        return;
      }

      if (
        this.cameraHealthy !== true ||
        this.communicationHealthy !== true
      ) {
        this.state = STATES.FAULT;
        this.reason = this._healthFailureReason();
        return;
      }

      if (this.lastHeartbeatMs === null) {
        this._latchFault('startup heartbeat missing');
        this.state = STATES.FAULT;
        this.reason = this.latchedReason;
        return;
      }

      if (timeMs - this.lastHeartbeatMs > this.heartbeatTimeoutMs) {
        this._latchFault('heartbeat timeout');
        this.state = STATES.FAULT;
        this.reason = this.latchedReason;
        return;
      }

      if (this.inBend > 0 && this._isOverdue(timeMs)) {
        this.state = STATES.OVERDUE;
        this.reason = 'vehicle exceeded overdue threshold';
        return;
      }

      if (this.opposingDanger) {
        this.state = STATES.OPPOSING_DANGER;
        this.reason = 'opposing danger active';
        return;
      }

      if (this.inBend > 0) {
        this.state = STATES.VEHICLE_COMING;
        this.reason = 'vehicle in bend';
        return;
      }

      this.state = STATES.CAUTION;
      this.reason = 'no vehicle in bend';
    }

    _isOverdue(timeMs) {
      return (
        this.entryTimesMs.length > 0 &&
        timeMs - this.entryTimesMs[0] >= this.overdueMs
      );
    }
  }

  return { SafetyStateMachine, STATES };
});
