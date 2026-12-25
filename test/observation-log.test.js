'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  validateObservation,
  exportCsv,
  summarize,
} = require('../src/observation-log');
const { STATES } = require('../src/state-machine');

const observations = [
  {
    speed: 30,
    unit: 'km/h',
    signState: STATES.CAUTION,
    timestamp: '2026-12-25T12:00:00Z',
    provenance: 'simulated',
  },
  {
    speed: 40,
    unit: 'km/h',
    signState: STATES.CAUTION,
    timestamp: '2026-12-25T12:01:00Z',
    provenance: 'manually entered',
  },
  {
    speed: 20,
    unit: 'km/h',
    signState: STATES.FAULT,
    timestamp: '2026-12-25T12:02:00Z',
    provenance: 'simulated',
  },
];

test('observation validation accepts numeric speed and approved metadata', () => {
  assert.deepEqual(validateObservation(observations[0]), observations[0]);
});

test('observation validation rejects invalid or unknown values', () => {
  assert.throws(
    () => validateObservation({ ...observations[0], speed: '30' }),
    /speed/,
  );
  assert.throws(
    () => validateObservation({ ...observations[0], signState: 'CLEAR' }),
    /signState/,
  );
  assert.throws(
    () => validateObservation({ ...observations[0], provenance: 'field' }),
    /provenance/,
  );
});

test('CSV export and descriptive summaries are per state and unit', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'observation-test-'));
  const output = path.join(directory, 'observations.csv');
  exportCsv(observations, output);
  const csv = fs.readFileSync(output, 'utf8');
  assert.match(csv, /^speed,unit,sign_state,timestamp,provenance/);
  assert.match(csv, /CAUTION/);
  assert.match(csv, /manually entered/);

  assert.deepEqual(summarize(observations), [
    {
      signState: STATES.CAUTION,
      unit: 'km/h',
      count: 2,
      meanSpeed: 35,
    },
    {
      signState: STATES.FAULT,
      unit: 'km/h',
      count: 1,
      meanSpeed: 20,
    },
  ]);
  fs.rmSync(directory, { recursive: true, force: true });
});
