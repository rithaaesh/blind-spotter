'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '..');

function sha256(filePath) {
  return crypto
    .createHash('sha256')
    .update(fs.readFileSync(filePath))
    .digest('hex');
}

test('integrated model and runtime artifacts match recorded hashes', () => {
  const weights = path.join(root, 'live', 'models', 'yolov8n.pt');
  const model = path.join(root, 'live', 'models', 'yolov8n.onnx');
  const runtime = path.join(
    root,
    'live',
    'vendor',
    'onnxruntime',
    'ort.min.js',
  );

  assert.equal(
    sha256(weights),
    'f59b3d833e2ff32e194b5bb8e08d211dc7c5bdf144b90d2c8412c47ccfc83b36',
  );
  assert.equal(
    sha256(model),
    'd480272180906ec0ebf56c54932d6784eeaea42282c0374a0ed03cd918eec62a',
  );
  assert.equal(
    sha256(runtime),
    'cb76ed9827dd1f2c96fcf902f04aa5a8eb0958b7c6bf8a244b362d06e9104797',
  );
});

test('browser runtime dependency is exact and model files are substantial', () => {
  const packageJson = JSON.parse(
    fs.readFileSync(path.join(root, 'package.json'), 'utf8'),
  );
  assert.equal(
    packageJson.dependencies['onnxruntime-web'],
    '1.31.1',
  );
  assert.ok(
    fs.statSync(path.join(root, 'live', 'models', 'yolov8n.onnx')).size >
      10000000,
  );
  assert.ok(
    fs.statSync(
      path.join(
        root,
        'live',
        'vendor',
        'onnxruntime',
        'ort-wasm-simd-threaded.jsep.wasm',
      ),
    ).size > 1000000,
  );
});
