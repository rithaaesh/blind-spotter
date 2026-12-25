'use strict';

const { SafetyStateMachine, STATES } = window.BlindTurnStateMachine;
const { SCENARIOS, applyEvent } = window.BlindTurnDemoScenarios;

const scenarioSelect = document.querySelector('#scenario');
const runButton = document.querySelector('#run');
const downloadButton = document.querySelector('#download');
const timeline = document.querySelector('#timeline');
const eventLog = document.querySelector('#event-log');
const scenarioDescription = document.querySelector('#scenario-description');

let currentRows = [];
let runToken = 0;

function stateClass(state) {
  if (state === STATES.CAUTION) return 'caution';
  if (state === STATES.VEHICLE_COMING) return 'vehicle-coming';
  if (state === STATES.OPPOSING_DANGER) return 'opposing-danger';
  if (state === STATES.OVERDUE) return 'overdue';
  return 'fault';
}

function renderSnapshot(snapshot) {
  const card = document.querySelector('#state-card');
  card.className = `state-card ${stateClass(snapshot.state)}`;
  document.querySelector('#state').textContent = snapshot.state;
  document.querySelector('#reason').textContent = snapshot.reason;
  document.querySelector('#counts').textContent =
    `${snapshot.entries} / ${snapshot.exits}`;
  document.querySelector('#in-bend').textContent =
    `in bend: ${snapshot.inBend}`;
  document.querySelector('#health').textContent =
    `${snapshot.cameraHealthy ?? 'unknown'} / ${snapshot.communicationHealthy ?? 'unknown'}`;
  document.querySelector('#latched').textContent =
    `fault latched: ${snapshot.faultLatched}`;
}

function csvEscape(value) {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function renderLog() {
  eventLog.replaceChildren();
  for (const row of currentRows) {
    const tr = document.createElement('tr');
    for (const value of [row.timeMs, row.event, row.state, row.reason]) {
      const td = document.createElement('td');
      td.textContent = value;
      tr.append(td);
    }
    eventLog.append(tr);
  }
}

function renderTimeline(events) {
  timeline.replaceChildren();
  for (const event of events) {
    const item = document.createElement('div');
    item.className = 'timeline-item';
    item.dataset.time = event.timeMs;
    const time = document.createElement('strong');
    time.textContent = `${event.timeMs} ms`;
    const text = document.createElement('span');
    text.textContent = event.type;
    item.append(time, text);
    timeline.append(item);
  }
}

function markTimeline(timeMs) {
  for (const item of timeline.children) {
    item.classList.toggle('active', Number(item.dataset.time) === timeMs);
  }
}

function initializeScenarioOptions() {
  for (const [key, scenario] of Object.entries(SCENARIOS)) {
    const option = document.createElement('option');
    option.value = key;
    option.textContent = scenario.title;
    scenarioSelect.append(option);
  }
}

async function runScenario() {
  const token = ++runToken;
  const name = scenarioSelect.value;
  const scenario = SCENARIOS[name];
  const machine = new SafetyStateMachine({
    overdueMs: 5000,
    heartbeatTimeoutMs: 1500,
    now: () => 0,
  });

  currentRows = [];
  renderTimeline(scenario.events);
  scenarioDescription.textContent = scenario.description;
  renderSnapshot(machine.snapshot());
  renderLog();

  for (const event of scenario.events) {
    if (token !== runToken) return;
    markTimeline(event.timeMs);
    const snapshot = applyEvent(machine, event);
    currentRows.push({
      timeMs: event.timeMs,
      event: event.type,
      state: snapshot.state,
      reason: snapshot.reason,
    });
    renderSnapshot(snapshot);
    renderLog();
    await new Promise((resolve) => setTimeout(resolve, 450));
  }
}

function downloadCsv() {
  const header = 'time_ms,event,state,reason\n';
  const rows = currentRows.map((row) =>
    [row.timeMs, row.event, row.state, row.reason].map(csvEscape).join(','),
  );
  const blob = new Blob([header, `${rows.join('\n')}\n`], { type: 'text/csv' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `blind-turn-${scenarioSelect.value}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

initializeScenarioOptions();
runButton.addEventListener('click', runScenario);
downloadButton.addEventListener('click', downloadCsv);
runScenario();
