'use strict';

(function exposeScenarios(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BlindTurnDemoScenarios = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createScenarios() {
  const SCENARIOS = Object.freeze({
    startup: {
      title: 'Startup fault',
      description: 'No confirmed heartbeat: the system remains in FAULT.',
      events: [{ timeMs: 1000, type: 'tick' }],
    },
    warning: {
      title: 'Warning sequence',
      description: 'Confirmed recovery, entry, opposing danger, and exit.',
      events: [
        { timeMs: 0, type: 'recover', cameraOk: true, communicationOk: true },
        { timeMs: 1000, type: 'entry' },
        { timeMs: 2000, type: 'heartbeat', cameraOk: true, communicationOk: true },
        { timeMs: 3000, type: 'heartbeat', cameraOk: true, communicationOk: true },
        { timeMs: 3000, type: 'opposing_danger', active: true },
        { timeMs: 4000, type: 'heartbeat', cameraOk: true, communicationOk: true },
        { timeMs: 4000, type: 'opposing_danger', active: false },
        { timeMs: 5000, type: 'heartbeat', cameraOk: true, communicationOk: true },
        { timeMs: 5000, type: 'exit' },
      ],
    },
    failure_latch: {
      title: 'Latched camera failure',
      description: 'A healthy heartbeat does not clear a fault; explicit recovery does.',
      events: [
        { timeMs: 0, type: 'recover', cameraOk: true, communicationOk: true },
        { timeMs: 1000, type: 'camera_failure' },
        { timeMs: 2000, type: 'heartbeat', cameraOk: true, communicationOk: true },
        { timeMs: 3000, type: 'tick' },
        { timeMs: 4000, type: 'recover', cameraOk: true, communicationOk: true },
      ],
    },
    timeout: {
      title: 'Heartbeat timeout',
      description: 'A vehicle entry is followed by a missing heartbeat.',
      events: [
        { timeMs: 0, type: 'recover', cameraOk: true, communicationOk: true },
        { timeMs: 1000, type: 'entry' },
        { timeMs: 2501, type: 'tick' },
      ],
    },
    overdue: {
      title: 'Overdue vehicle',
      description: 'An entry remains in the bend beyond the configured threshold.',
      events: [
        { timeMs: 0, type: 'recover', cameraOk: true, communicationOk: true },
        { timeMs: 1000, type: 'entry' },
        { timeMs: 5000, type: 'heartbeat', cameraOk: true, communicationOk: true },
        { timeMs: 6000, type: 'tick' },
      ],
    },
  });

  function applyEvent(machine, event) {
    if (event.type === 'recover') {
      return machine.recover({
        timeMs: event.timeMs,
        cameraOk: event.cameraOk,
        communicationOk: event.communicationOk,
      });
    }
    return machine.handle(event);
  }

  function runScenario(SafetyStateMachine, name, options = {}) {
    const scenario = SCENARIOS[name];
    if (!scenario) throw new Error(`unknown scenario: ${name}`);
    const machine = new SafetyStateMachine({
      overdueMs: options.overdueMs ?? 5000,
      heartbeatTimeoutMs: options.heartbeatTimeoutMs ?? 1500,
      now: () => 0,
    });
    const snapshots = [];
    for (const event of scenario.events) {
      const snapshot = applyEvent(machine, event);
      snapshots.push({ timeMs: event.timeMs, event: event.type, ...snapshot });
    }
    return snapshots;
  }

  return { SCENARIOS, applyEvent, runScenario };
});
