'use strict';

const assert = require('node:assert/strict');
const { createDemoServer } = require('../demo/server');

async function checkLiveResources() {
  const server = createDemoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;

  try {
    const html = await fetch(`${origin}/live/phone.html`).then((response) => {
      assert.equal(response.status, 200);
      return response.text();
    });
    const urls = [...html.matchAll(/(?:href|src)="([^"]+)"/g)]
      .map((match) => match[1])
      .filter((url) => url.startsWith('/'));
    assert.deepEqual(urls, [
      '/live/live.css',
      '/src/state-machine.js',
      '/live/logic.js',
      '/live/detector.js',
      '/live/peer.js',
      '/live/phone.js',
    ]);

    const resources = await Promise.all(
      urls.map(async (url) => {
        const response = await fetch(`${origin}${url}`);
        assert.equal(response.status, 200, `resource failed: ${url}`);
        return { url, content: await response.text() };
      }),
    );

    assert.match(
      resources.find((item) => item.url.endsWith('live.css')).content,
      /\.camera-layout/,
    );
    assert.match(
      resources.find((item) => item.url.endsWith('logic.js')).content,
      /CollisionRiskEvaluator/,
    );
    assert.match(
      resources.find((item) => item.url.endsWith('detector.js')).content,
      /YOLOv8OnnxDetectorAdapter/,
    );
    assert.match(
      resources.find((item) => item.url.endsWith('peer.js')).content,
      /PeerPairing/,
    );
    assert.match(
      resources.find((item) => item.url.endsWith('phone.js')).content,
      /createOffer/,
    );
    assert.match(html, /Local YOLOv8n ONNX runtime\/model files are integrated/);
    assert.match(html, /Raw frames stay on each phone/);
    assert.doesNotMatch(html, /road is clear/i);

    const runtime = await fetch(
      `${origin}/live/vendor/onnxruntime/ort.min.js`,
    );
    assert.equal(runtime.status, 200);
    assert.match(runtime.headers.get('content-type'), /^text\/javascript/);
    assert.match(await runtime.text(), /onnxruntime/i);

    const wasmModule = await fetch(
      `${origin}/live/vendor/onnxruntime/ort-wasm-simd-threaded.jsep.mjs`,
    );
    assert.equal(wasmModule.status, 200);
    assert.match(wasmModule.headers.get('content-type'), /^text\/javascript/);

    const wasm = await fetch(
      `${origin}/live/vendor/onnxruntime/ort-wasm-simd-threaded.jsep.wasm`,
    );
    assert.equal(wasm.status, 200);
    assert.equal(wasm.headers.get('content-type'), 'application/wasm');
    assert.ok((await wasm.arrayBuffer()).byteLength > 1000000);

    const model = await fetch(`${origin}/live/models/yolov8n.onnx`);
    assert.equal(model.status, 200);
    assert.ok((await model.arrayBuffer()).byteLength > 10000000);

    return { urls };
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

if (require.main === module) {
  checkLiveResources()
    .then(({ urls }) =>
      process.stdout.write(
        `Live resource check passed; verified ${urls.length} HTML resources\n`,
      ),
    )
    .catch((error) => {
      process.stderr.write(`${error.stack ?? error.message}\n`);
      process.exitCode = 1;
    });
}

module.exports = { checkLiveResources };
