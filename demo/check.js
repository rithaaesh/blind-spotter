'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { SafetyStateMachine, STATES } = require('../src/state-machine');
const { SCENARIOS, runScenario } = require('./scenarios');
const { createDemoServer } = require('./server');

function csvEscape(value) {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function checkDemo() {
  const allRows = [];
  const observedStates = new Set();

  for (const name of Object.keys(SCENARIOS)) {
    const rows = runScenario(SafetyStateMachine, name);
    assert.ok(rows.length > 0);
    for (const row of rows) {
      observedStates.add(row.state);
      allRows.push({ scenario: name, ...row });
      assert.ok(Object.values(STATES).includes(row.state));
      assert.doesNotMatch(row.state, /CLEAR/i);
    }

  }

  assert.equal(observedStates.has(STATES.CAUTION), true);
  assert.equal(observedStates.has(STATES.VEHICLE_COMING), true);
  assert.equal(observedStates.has(STATES.OPPOSING_DANGER), true);
  assert.equal(observedStates.has(STATES.OVERDUE), true);
  assert.equal(observedStates.has(STATES.FAULT), true);

  const output = path.resolve(__dirname, '..', 'logs', 'demo-event-log.csv');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const header = 'scenario,time_ms,event,state,reason\n';
  const lines = allRows.map((row) =>
    [row.scenario, row.timeMs, row.event, row.state, row.reason]
      .map(csvEscape)
      .join(','),
  );
  fs.writeFileSync(output, `${header}${lines.join('\n')}\n`, 'utf8');
  return { output, rows: allRows.length };
}

async function checkDemoResources() {
  const server = createDemoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const origin = `http://127.0.0.1:${address.port}`;

  try {
    const rootHtml = await fetch(`${origin}/`).then((response) => {
      assert.equal(response.status, 200);
      return response.text();
    });
    const resourceUrls = [...rootHtml.matchAll(/(?:href|src)="([^"]+)"/g)]
      .map((match) => match[1])
      .filter((url) => url.startsWith('/'));
    assert.deepEqual(resourceUrls, [
      '/demo/demo.css',
      '/src/state-machine.js',
      '/demo/scenarios.js',
      '/demo/demo.js',
    ]);

    const resources = await Promise.all(
      resourceUrls.map(async (url) => {
        const response = await fetch(`${origin}${url}`);
        assert.equal(response.status, 200, `resource failed: ${url}`);
        return { url, content: await response.text() };
      }),
    );

    assert.match(
      resources.find((item) => item.url.endsWith('.css')).content,
      /\.status-grid/,
    );
    assert.match(
      resources.find((item) => item.url.endsWith('state-machine.js')).content,
      /SafetyStateMachine/,
    );
    assert.match(
      resources.find((item) => item.url.endsWith('scenarios.js')).content,
      /SCENARIOS/,
    );
    assert.match(
      resources.find((item) => item.url.endsWith('demo.js')).content,
      /runScenario/,
    );
    return { rootHtml, resourceUrls };
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

if (require.main === module) {
  Promise.all([checkDemo(), checkDemoResources()])
    .then(([result, resources]) => {
      process.stdout.write(
        `Demo check passed; wrote ${result.rows} rows to ${result.output}; verified ${resources.resourceUrls.length} HTML resources\n`,
      );
    })
    .catch((error) => {
      process.stderr.write(`${error.stack ?? error.message}\n`);
      process.exitCode = 1;
    });
}

module.exports = { checkDemo, checkDemoResources };
