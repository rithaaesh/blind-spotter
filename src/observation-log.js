'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { STATES } = require('./state-machine');

const UNITS = Object.freeze(['km/h', 'mph']);
const PROVENANCE = Object.freeze(['simulated', 'manually entered']);
const SIGN_STATES = Object.freeze(Object.values(STATES));

function validateObservation(input) {
  if (!input || typeof input !== 'object') {
    throw new TypeError('observation must be an object');
  }
  if (
    typeof input.speed !== 'number' ||
    !Number.isFinite(input.speed) ||
    input.speed < 0
  ) {
    throw new TypeError('speed must be a finite non-negative number');
  }
  if (!UNITS.includes(input.unit)) {
    throw new TypeError(`unit must be one of: ${UNITS.join(', ')}`);
  }
  if (!SIGN_STATES.includes(input.signState)) {
    throw new TypeError(`signState must be one of: ${SIGN_STATES.join(', ')}`);
  }
  if (
    typeof input.timestamp !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T/.test(input.timestamp) ||
    Number.isNaN(Date.parse(input.timestamp))
  ) {
    throw new TypeError('timestamp must be an ISO-8601 date-time string');
  }
  if (!PROVENANCE.includes(input.provenance)) {
    throw new TypeError(`provenance must be one of: ${PROVENANCE.join(', ')}`);
  }

  return {
    speed: input.speed,
    unit: input.unit,
    signState: input.signState,
    timestamp: input.timestamp,
    provenance: input.provenance,
  };
}

function csvEscape(value) {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function exportCsv(observations, outputPath) {
  const rows = observations.map(validateObservation);
  const header = 'speed,unit,sign_state,timestamp,provenance\n';
  const lines = rows.map((row) =>
    [row.speed, row.unit, row.signState, row.timestamp, row.provenance]
      .map(csvEscape)
      .join(','),
  );
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, `${header}${lines.join('\n')}${lines.length ? '\n' : ''}`, 'utf8');
  return outputPath;
}

function summarize(observations) {
  const groups = new Map();
  for (const observation of observations.map(validateObservation)) {
    const key = `${observation.signState}\u0000${observation.unit}`;
    const group = groups.get(key) ?? {
      signState: observation.signState,
      unit: observation.unit,
      count: 0,
      sum: 0,
    };
    group.count += 1;
    group.sum += observation.speed;
    groups.set(key, group);
  }

  return [...groups.values()]
    .map((group) => ({
      signState: group.signState,
      unit: group.unit,
      count: group.count,
      meanSpeed: group.sum / group.count,
    }))
    .sort((a, b) =>
      a.signState.localeCompare(b.signState) ||
      a.unit.localeCompare(b.unit),
    );
}

function parseArgs(argv) {
  const args = { input: null, output: path.resolve('logs', 'observations.csv') };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const value = argv[i + 1];
    if (key === '--input') args.input = value;
    if (key === '--output') args.output = path.resolve(value);
    if (key === '--speed') args.speed = Number(value);
    if (key === '--unit') args.unit = value;
    if (key === '--sign-state') args.signState = value;
    if (key === '--timestamp') args.timestamp = value;
    if (key === '--provenance') args.provenance = value;
  }
  return args;
}

function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  let observations;
  if (args.input) {
    observations = JSON.parse(fs.readFileSync(path.resolve(args.input), 'utf8'));
  } else {
    observations = [{
      speed: args.speed,
      unit: args.unit,
      signState: args.signState,
      timestamp: args.timestamp,
      provenance: args.provenance,
    }];
  }
  if (!Array.isArray(observations)) {
    throw new TypeError('--input JSON must be an array');
  }

  exportCsv(observations, args.output);
  const summary = summarize(observations);
  process.stdout.write(
    `Wrote ${observations.length} simulated/manual observations to ${args.output}\n`,
  );
  process.stdout.write(
    `${JSON.stringify({ descriptiveSummary: summary, caution: 'Descriptive only; no causal claim.' }, null, 2)}\n`,
  );
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}

module.exports = {
  validateObservation,
  exportCsv,
  summarize,
  parseArgs,
  UNITS,
  PROVENANCE,
  SIGN_STATES,
};
