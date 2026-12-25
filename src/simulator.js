'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { SafetyStateMachine, STATES } = require('./state-machine');

function csvEscape(value) {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

class CsvEventLog {
  constructor(filePath) {
    this.filePath = filePath;
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(
      filePath,
      'time_ms,event,state,entries,exits,in_bend,opposing_danger,camera_healthy,communication_healthy,reason\n',
      'utf8',
    );
  }

  append(timeMs, event, snapshot) {
    const row = [
      timeMs,
      event,
      snapshot.state,
      snapshot.entries,
      snapshot.exits,
      snapshot.inBend,
      snapshot.opposingDanger,
      snapshot.cameraHealthy,
      snapshot.communicationHealthy,
      snapshot.reason,
    ];
    fs.appendFileSync(
      this.filePath,
      `${row.map(csvEscape).join(',')}\n`,
      'utf8',
    );
  }
}

function scenarioEvents() {
  return [
    { timeMs: 0, type: 'recover', cameraOk: true, communicationOk: true },
    { timeMs: 1000, type: 'entry' },
    { timeMs: 2000, type: 'heartbeat', cameraOk: true, communicationOk: true },
    { timeMs: 2000, type: 'exit' },
    { timeMs: 3000, type: 'entry' },
    { timeMs: 8000, type: 'heartbeat', cameraOk: true, communicationOk: true },
    { timeMs: 8000, type: 'tick' },
    { timeMs: 9000, type: 'heartbeat', cameraOk: true, communicationOk: true },
    { timeMs: 9000, type: 'exit' },
    { timeMs: 10000, type: 'heartbeat', cameraOk: true, communicationOk: true },
    { timeMs: 10000, type: 'entry' },
    { timeMs: 11000, type: 'heartbeat', cameraOk: true, communicationOk: true },
    { timeMs: 11000, type: 'opposing_danger', active: true },
    { timeMs: 12000, type: 'camera_failure' },
    {
      timeMs: 12000,
      type: 'recover',
      cameraOk: true,
      communicationOk: true,
    },
    { timeMs: 13000, type: 'communication_failure' },
  ];
}

function runSimulation({ outputPath, events = scenarioEvents(), options = {} } = {}) {
  const machine = new SafetyStateMachine({
    overdueMs: options.overdueMs ?? 5000,
    heartbeatTimeoutMs: options.heartbeatTimeoutMs ?? 1500,
    now: () => 0,
  });
  const log = new CsvEventLog(outputPath);
  const snapshots = [];

  for (const event of events) {
    let snapshot;
    if (event.type === 'recover') {
      snapshot = machine.recover({
        timeMs: event.timeMs,
        cameraOk: event.cameraOk,
        communicationOk: event.communicationOk,
      });
    } else {
      snapshot = machine.handle(event);
    }
    log.append(event.timeMs, event.type, snapshot);
    snapshots.push({ timeMs: event.timeMs, event: event.type, ...snapshot });
  }

  return { snapshots, outputPath };
}

function main() {
  const outputPath = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.resolve(__dirname, '..', 'logs', 'simulation.csv');
  const result = runSimulation({ outputPath });
  process.stdout.write(
    `Wrote ${result.snapshots.length} events to ${outputPath}\n`,
  );
  for (const item of result.snapshots) {
    process.stdout.write(
      `${item.timeMs}ms ${item.event}: ${item.state} (in bend ${item.inBend})\n`,
    );
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  CsvEventLog,
  runSimulation,
  scenarioEvents,
  STATES,
};
