'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runSimulation, STATES } = require('../src/simulator');

test('simulation demonstrates warning states and writes event CSV', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'blind-turn-test-'));
  const output = path.join(directory, 'events.csv');
  const result = runSimulation({ outputPath: output });

  const stateAt = (event) => result.snapshots.find((item) => item.event === event)?.state;
  assert.equal(stateAt('entry'), STATES.VEHICLE_COMING);
  assert.equal(result.snapshots.find((item) => item.event === 'tick').state, STATES.OVERDUE);
  assert.equal(
    result.snapshots.find((item) => item.event === 'opposing_danger').state,
    STATES.OPPOSING_DANGER,
  );
  assert.equal(
    result.snapshots.filter((item) => item.event === 'camera_failure')[0].state,
    STATES.FAULT,
  );
  assert.equal(
    result.snapshots.filter((item) => item.event === 'communication_failure')[0].state,
    STATES.FAULT,
  );

  const csv = fs.readFileSync(output, 'utf8');
  assert.match(csv, /^time_ms,event,state,/);
  assert.match(csv, /VEHICLE COMING/);
  assert.match(csv, /OVERDUE VEHICLE IN BEND/);
  assert.match(csv, /OPPOSING DANGER/);
  assert.match(csv, /FAULT/);
  fs.rmSync(directory, { recursive: true, force: true });
});
