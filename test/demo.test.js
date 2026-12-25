'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SafetyStateMachine, STATES } = require('../src/state-machine');
const { SCENARIOS, runScenario } = require('../demo/scenarios');

test('offline demo scenarios exercise all five states', () => {
  const observed = new Set();
  for (const name of Object.keys(SCENARIOS)) {
    const rows = runScenario(SafetyStateMachine, name);
    assert.ok(rows.length > 0);
    for (const row of rows) {
      observed.add(row.state);
      assert.ok(Object.values(STATES).includes(row.state));
      assert.doesNotMatch(row.state, /CLEAR/i);
    }
  }

  assert.deepEqual(observed, new Set(Object.values(STATES)));
});

test('demo failure scenario remains latched until explicit recovery', () => {
  const rows = runScenario(SafetyStateMachine, 'failure_latch');
  assert.equal(rows[1].state, STATES.FAULT);
  assert.equal(rows[2].state, STATES.FAULT);
  assert.equal(rows[3].state, STATES.FAULT);
  assert.equal(rows[4].state, STATES.CAUTION);
});
