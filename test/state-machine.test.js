'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SafetyStateMachine, STATES } = require('../src/state-machine');

function healthyMachine() {
  const machine = new SafetyStateMachine({
    overdueMs: 5000,
    heartbeatTimeoutMs: 1500,
    now: () => 0,
  });
  machine.recover({
    timeMs: 0,
    cameraOk: true,
    communicationOk: true,
  });
  return machine;
}

test('startup without a confirmed heartbeat remains FAULT', () => {
  const machine = new SafetyStateMachine();
  assert.equal(machine.snapshot().state, STATES.FAULT);
  assert.equal(machine.snapshot().cameraHealthy, null);
  assert.equal(machine.snapshot().communicationHealthy, null);
  assert.equal(machine.handle({ type: 'tick', timeMs: 1000 }).state, STATES.FAULT);
});

test('incomplete heartbeat cannot count as healthy', () => {
  const machine = healthyMachine();
  const snapshot = machine.handle({
    type: 'heartbeat',
    timeMs: 1000,
    cameraOk: true,
  });
  assert.equal(snapshot.state, STATES.FAULT);
  assert.equal(snapshot.communicationHealthy, null);
  assert.match(snapshot.reason, /communication health unknown/);
});

test('unknown camera health cannot count as healthy', () => {
  const machine = healthyMachine();
  const snapshot = machine.handle({
    type: 'heartbeat',
    timeMs: 1000,
    cameraOk: 'unknown',
    communicationOk: true,
  });
  assert.equal(snapshot.state, STATES.FAULT);
  assert.equal(snapshot.cameraHealthy, null);
});

test('entry and exit counting drives warning states', () => {
  const machine = healthyMachine();
  assert.equal(machine.handle({ type: 'entry', timeMs: 1000 }).state, STATES.VEHICLE_COMING);
  assert.equal(machine.snapshot().inBend, 1);
  machine.handle({
    type: 'heartbeat',
    timeMs: 2000,
    cameraOk: true,
    communicationOk: true,
  });
  assert.equal(machine.handle({ type: 'exit', timeMs: 2000 }).state, STATES.CAUTION);
  assert.equal(machine.snapshot().entries, 1);
  assert.equal(machine.snapshot().exits, 1);
  assert.equal(machine.snapshot().inBend, 0);
});

test('overdue detection occurs after the configured threshold', () => {
  const machine = healthyMachine();
  machine.handle({ type: 'entry', timeMs: 1000 });
  machine.handle({
    type: 'heartbeat',
    timeMs: 5000,
    cameraOk: true,
    communicationOk: true,
  });
  assert.equal(machine.handle({ type: 'tick', timeMs: 5999 }).state, STATES.VEHICLE_COMING);
  assert.equal(machine.handle({ type: 'tick', timeMs: 6000 }).state, STATES.OVERDUE);
});

test('opposing danger is a distinct warning state', () => {
  const machine = healthyMachine();
  machine.handle({ type: 'entry', timeMs: 1000 });
  machine.handle({
    type: 'heartbeat',
    timeMs: 2000,
    cameraOk: true,
    communicationOk: true,
  });
  assert.equal(
    machine.handle({ type: 'opposing_danger', timeMs: 2000, active: true }).state,
    STATES.OPPOSING_DANGER,
  );
});

test('camera failure always transitions to FAULT', () => {
  const machine = healthyMachine();
  assert.equal(
    machine.handle({ type: 'camera_failure', timeMs: 1000 }).state,
    STATES.FAULT,
  );
});

test('communication failure always transitions to FAULT', () => {
  const machine = healthyMachine();
  assert.equal(
    machine.handle({ type: 'communication_failure', timeMs: 1000 }).state,
    STATES.FAULT,
  );
});

test('heartbeat timeout transitions to FAULT', () => {
  const machine = healthyMachine();
  assert.equal(machine.handle({ type: 'tick', timeMs: 1501 }).state, STATES.FAULT);
});

test('failure priority is camera before communication', () => {
  const machine = healthyMachine();
  machine.handle({ type: 'communication_failure', timeMs: 1000 });
  const snapshot = machine.handle({ type: 'camera_failure', timeMs: 1000 });
  assert.equal(snapshot.state, STATES.FAULT);
  assert.match(snapshot.reason, /camera failure/);
});

test('fault remains latched after a later healthy heartbeat', () => {
  const machine = healthyMachine();
  machine.handle({ type: 'camera_failure', timeMs: 1000 });
  const snapshot = machine.handle({
    type: 'heartbeat',
    timeMs: 2000,
    cameraOk: true,
    communicationOk: true,
  });
  assert.equal(snapshot.state, STATES.FAULT);
  assert.equal(snapshot.faultLatched, true);
});

test('recovery requires explicit confirmed health', () => {
  const machine = healthyMachine();
  machine.handle({ type: 'camera_failure', timeMs: 1000 });
  assert.equal(
    machine.recover({
      timeMs: 2000,
      cameraOk: true,
      communicationOk: undefined,
    }).state,
    STATES.FAULT,
  );
  assert.equal(
    machine.recover({
      timeMs: 3000,
      cameraOk: true,
      communicationOk: true,
    }).state,
    STATES.CAUTION,
  );
});

test('out-of-order input latches FAULT until confirmed recovery', () => {
  const machine = healthyMachine();
  assert.equal(machine.handle({ type: 'tick', timeMs: 1500 }).state, STATES.CAUTION);
  const stale = machine.handle({ type: 'tick', timeMs: 1000 });
  assert.equal(stale.state, STATES.FAULT);
  assert.match(stale.reason, /out-of-order/);
  assert.equal(
    machine.recover({
      timeMs: 2000,
      cameraOk: true,
      communicationOk: true,
    }).state,
    STATES.CAUTION,
  );
});

test('explicit recovery restores a safe baseline', () => {
  const machine = healthyMachine();
  machine.handle({ type: 'camera_failure', timeMs: 1000 });
  assert.equal(
    machine.recover({
      timeMs: 2000,
      cameraOk: true,
      communicationOk: true,
    }).state,
    STATES.CAUTION,
  );
});
