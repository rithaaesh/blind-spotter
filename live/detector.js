'use strict';

(function exposeDetector(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BlindTurnDetector = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createDetector() {
  const YOLOV8_INPUT_SIZE = 640;
  const YOLOV8_LETTERBOX_FILL = 114;
  const YOLOV8_COCO_LABELS = Object.freeze([
    'person', 'bicycle', 'car', 'motorcycle', 'airplane', 'bus',
    'train', 'truck', 'boat', 'traffic light', 'fire hydrant',
    'stop sign', 'parking meter', 'bench', 'bird', 'cat', 'dog',
    'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe',
    'backpack', 'umbrella', 'handbag', 'tie', 'suitcase', 'frisbee',
    'skis', 'snowboard', 'sports ball', 'kite', 'baseball bat',
    'baseball glove', 'skateboard', 'surfboard', 'tennis racket',
    'bottle', 'wine glass', 'cup', 'fork', 'knife', 'spoon', 'bowl',
    'banana', 'apple', 'sandwich', 'orange', 'broccoli', 'carrot',
    'hot dog', 'pizza', 'donut', 'cake', 'chair', 'couch',
    'potted plant', 'bed', 'dining table', 'toilet', 'tv', 'laptop',
    'mouse', 'remote', 'keyboard', 'cell phone', 'microwave', 'oven',
    'toaster', 'sink', 'refrigerator', 'book', 'clock', 'vase',
    'scissors', 'teddy bear', 'hair drier', 'toothbrush',
  ]);
  const VEHICLE_CLASS_IDS = Object.freeze([2, 3, 5, 7]);
  const VEHICLE_CLASS_NAMES = Object.freeze({
    2: 'car',
    3: 'motorcycle',
    5: 'bus',
    7: 'truck',
  });

  function finite(value, name) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new TypeError(`${name} must be a finite number`);
    }
    return value;
  }

  function preprocessImageData(imageData, inputWidth, inputHeight) {
    if (
      !imageData ||
      !imageData.data ||
      !Number.isFinite(imageData.width) ||
      !Number.isFinite(imageData.height)
    ) {
      throw new TypeError('imageData is incomplete');
    }
    if (
      imageData.width !== inputWidth ||
      imageData.height !== inputHeight
    ) {
      throw new TypeError('imageData dimensions do not match detector input');
    }
    const pixelCount = inputWidth * inputHeight;
    const output = new Float32Array(pixelCount * 3);
    for (let i = 0; i < pixelCount; i += 1) {
      const source = i * 4;
      output[i] = imageData.data[source] / 255;
      output[pixelCount + i] = imageData.data[source + 1] / 255;
      output[pixelCount * 2 + i] = imageData.data[source + 2] / 255;
    }
    return output;
  }

  function normalizedDims(dims) {
    if (!Array.isArray(dims) || dims.length < 2) {
      throw new TypeError('detector output dimensions are invalid');
    }
    return dims.map(Number);
  }

  function calculateLetterbox(
    sourceWidth,
    sourceHeight,
    inputWidth = YOLOV8_INPUT_SIZE,
    inputHeight = YOLOV8_INPUT_SIZE,
  ) {
    finite(sourceWidth, 'sourceWidth');
    finite(sourceHeight, 'sourceHeight');
    if (sourceWidth <= 0 || sourceHeight <= 0) {
      throw new TypeError('source dimensions must be positive');
    }
    const scale = Math.min(
      inputWidth / sourceWidth,
      inputHeight / sourceHeight,
    );
    const scaledWidth = sourceWidth * scale;
    const scaledHeight = sourceHeight * scale;
    return {
      scale,
      offsetX: (inputWidth - scaledWidth) / 2,
      offsetY: (inputHeight - scaledHeight) / 2,
      scaledWidth,
      scaledHeight,
    };
  }

  function parseYoloV8Output(
    output,
    {
      sourceWidth,
      sourceHeight,
      inputWidth = YOLOV8_INPUT_SIZE,
      inputHeight = YOLOV8_INPUT_SIZE,
      letterbox = { offsetX: 0, offsetY: 0, scale: 1 },
      confidenceThreshold = 0.25,
      timestampMs,
      modelVersion = 'unversioned',
    } = {},
  ) {
    finite(sourceWidth, 'sourceWidth');
    finite(sourceHeight, 'sourceHeight');
    finite(timestampMs, 'timestampMs');
    if (!output || !output.data || !output.dims) {
      throw new TypeError('detector output is incomplete');
    }

    const dims = normalizedDims(output.dims);
    const squeezed =
      dims.length === 3 && dims[0] === 1 ? dims.slice(1) : dims;
    if (squeezed.length !== 2) {
      throw new TypeError('detector output must have two dimensions');
    }

    let rowCount;
    let candidateCount;
    let channelMajor;
    if (squeezed[0] === 84) {
      rowCount = 84;
      candidateCount = squeezed[1];
      channelMajor = true;
    } else if (squeezed[1] === 84) {
      rowCount = 84;
      candidateCount = squeezed[0];
      channelMajor = false;
    } else {
      throw new TypeError('detector output must contain 84 YOLOv8 channels');
    }

    const data = output.data;
    const expected = rowCount * candidateCount;
    if (data.length !== expected) {
      throw new TypeError('detector output data length does not match dimensions');
    }

    const candidates = [];
    for (let candidate = 0; candidate < candidateCount; candidate += 1) {
      const value = (row, column) =>
        channelMajor
          ? data[row * candidateCount + column]
          : data[column * rowCount + row];
      const cx = value(0, candidate);
      const cy = value(1, candidate);
      const width = value(2, candidate);
      const height = value(3, candidate);
      let bestClassId = -1;
      let bestConfidence = 0;
      for (let classId = 0; classId < 80; classId += 1) {
        const confidence = value(classId + 4, candidate);
        if (confidence > bestConfidence) {
          bestConfidence = confidence;
          bestClassId = classId;
        }
      }
      if (
        !VEHICLE_CLASS_IDS.includes(bestClassId) ||
        bestConfidence < confidenceThreshold
      ) {
        continue;
      }

      const inputX = cx - width / 2;
      const inputY = cy - height / 2;
      const sourceX =
        (inputX - letterbox.offsetX) / letterbox.scale;
      const sourceY =
        (inputY - letterbox.offsetY) / letterbox.scale;
      const sourceW = width / letterbox.scale;
      const sourceH = height / letterbox.scale;
      const clippedX = Math.max(0, Math.min(sourceWidth, sourceX));
      const clippedY = Math.max(0, Math.min(sourceHeight, sourceY));
      const clippedRight = Math.max(0, Math.min(sourceWidth, sourceX + sourceW));
      const clippedBottom = Math.max(0, Math.min(sourceHeight, sourceY + sourceH));

      if (clippedRight <= clippedX || clippedBottom <= clippedY) continue;
      candidates.push({
        source: 'real',
        vehicleId: '',
        label: 'vehicle',
        vehicleClass: VEHICLE_CLASS_NAMES[bestClassId],
        confidence: bestConfidence,
        box: {
          x: clippedX,
          y: clippedY,
          width: clippedRight - clippedX,
          height: clippedBottom - clippedY,
        },
        timestampMs,
        detectorName: 'yolov8n-onnx',
        modelVersion,
      });
    }

    return candidates;
  }

  function intersectionOverUnion(a, b) {
    const x1 = Math.max(a.box.x, b.box.x);
    const y1 = Math.max(a.box.y, b.box.y);
    const x2 = Math.min(a.box.x + a.box.width, b.box.x + b.box.width);
    const y2 = Math.min(a.box.y + a.box.height, b.box.y + b.box.height);
    const intersection = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
    const areaA = a.box.width * a.box.height;
    const areaB = b.box.width * b.box.height;
    return intersection / (areaA + areaB - intersection);
  }

  function nonMaxSuppression(detections, iouThreshold = 0.45) {
    const sorted = [...detections].sort(
      (a, b) => b.confidence - a.confidence,
    );
    const kept = [];
    while (sorted.length > 0) {
      const selected = sorted.shift();
      kept.push(selected);
      for (let i = sorted.length - 1; i >= 0; i -= 1) {
        if (
          sorted[i].vehicleClass === selected.vehicleClass &&
          intersectionOverUnion(selected, sorted[i]) > iouThreshold
        ) {
          sorted.splice(i, 1);
        }
      }
    }
    return kept;
  }

  function extractVideoFrame(
    video,
    canvas,
    inputWidth = YOLOV8_INPUT_SIZE,
    inputHeight = YOLOV8_INPUT_SIZE,
  ) {
    if (!video || !video.videoWidth || !video.videoHeight) {
      throw new TypeError('camera frame dimensions are unavailable');
    }
    if (!canvas || typeof canvas.getContext !== 'function') {
      throw new TypeError('canvas is unavailable');
    }
    const sourceWidth = video.videoWidth;
    const sourceHeight = video.videoHeight;
    const letterbox = calculateLetterbox(
      sourceWidth,
      sourceHeight,
      inputWidth,
      inputHeight,
    );
    canvas.width = inputWidth;
    canvas.height = inputHeight;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.fillStyle = `rgb(${YOLOV8_LETTERBOX_FILL}, ${YOLOV8_LETTERBOX_FILL}, ${YOLOV8_LETTERBOX_FILL})`;
    context.fillRect(0, 0, inputWidth, inputHeight);
    context.drawImage(
      video,
      letterbox.offsetX,
      letterbox.offsetY,
      letterbox.scaledWidth,
      letterbox.scaledHeight,
    );
    return {
      imageData: context.getImageData(0, 0, inputWidth, inputHeight),
      sourceWidth,
      sourceHeight,
      letterbox,
    };
  }

  class YOLOv8OnnxDetectorAdapter {
    constructor({
      runtime,
      modelUrl,
      inputWidth = YOLOV8_INPUT_SIZE,
      inputHeight = YOLOV8_INPUT_SIZE,
      confidenceThreshold = 0.25,
      iouThreshold = 0.45,
      modelVersion = 'unversioned',
      canvas = null,
    } = {}) {
      this.runtime = runtime ?? null;
      this.modelUrl = modelUrl ?? '';
      this.inputWidth = inputWidth;
      this.inputHeight = inputHeight;
      this.confidenceThreshold = confidenceThreshold;
      this.iouThreshold = iouThreshold;
      this.modelVersion = modelVersion;
      this.canvas = canvas;
      this.session = null;
      this.ready = false;
    }

    async initialize() {
      if (!this.runtime || !this.runtime.InferenceSession) {
        throw new Error('ONNX Runtime Web is unavailable');
      }
      if (!this.modelUrl) {
        throw new Error('detector model URL is missing');
      }
      this.session = await this.runtime.InferenceSession.create(
        this.modelUrl,
        { executionProviders: ['wasm'] },
      );
      if (
        !this.session ||
        !Array.isArray(this.session.inputNames) ||
        !Array.isArray(this.session.outputNames)
      ) {
        throw new Error('detector session metadata is incomplete');
      }
      this.ready = true;
      return this;
    }

    async dispose() {
      if (this.session && typeof this.session.close === 'function') {
        await this.session.close();
      }
      this.session = null;
      this.ready = false;
    }

    async detectFromImageData(imageData, timestampMs) {
      if (!this.ready || !this.session) {
        throw new Error('detector is not initialized');
      }
      const inputData = preprocessImageData(
        imageData,
        this.inputWidth,
        this.inputHeight,
      );
      const tensor = new this.runtime.Tensor(
        'float32',
        inputData,
        [1, 3, this.inputHeight, this.inputWidth],
      );
      const feeds = { [this.session.inputNames[0]]: tensor };
      const results = await this.session.run(feeds);
      const output = results[this.session.outputNames[0]];
      const candidates = parseYoloV8Output(output, {
        sourceWidth: imageData.width,
        sourceHeight: imageData.height,
        inputWidth: this.inputWidth,
        inputHeight: this.inputHeight,
        confidenceThreshold: this.confidenceThreshold,
        timestampMs,
        modelVersion: this.modelVersion,
      });
      return nonMaxSuppression(candidates, this.iouThreshold);
    }

    async detectFromVideo(video, timestampMs) {
      if (!this.canvas) {
        this.canvas = document.createElement('canvas');
      }
      const frame = extractVideoFrame(
        video,
        this.canvas,
        this.inputWidth,
        this.inputHeight,
      );
      const inputData = preprocessImageData(
        frame.imageData,
        this.inputWidth,
        this.inputHeight,
      );
      const tensor = new this.runtime.Tensor(
        'float32',
        inputData,
        [1, 3, this.inputHeight, this.inputWidth],
      );
      const feeds = { [this.session.inputNames[0]]: tensor };
      const results = await this.session.run(feeds);
      const output = results[this.session.outputNames[0]];
      const candidates = parseYoloV8Output(output, {
        sourceWidth: frame.sourceWidth,
        sourceHeight: frame.sourceHeight,
        inputWidth: this.inputWidth,
        inputHeight: this.inputHeight,
        letterbox: frame.letterbox,
        confidenceThreshold: this.confidenceThreshold,
        timestampMs,
        modelVersion: this.modelVersion,
      });
      return nonMaxSuppression(candidates, this.iouThreshold);
    }
  }

  function loadLocalRuntime(url) {
    if (typeof document === 'undefined') {
      throw new Error('local runtime loader requires a browser');
    }
    if (globalThis.ort) return Promise.resolve(globalThis.ort);
    if (
      typeof url !== 'string' ||
      !url.startsWith('/') ||
      url.includes('://')
    ) {
      return Promise.reject(
        new Error('runtime URL must be a same-origin absolute path'),
      );
    }
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = url;
      script.async = true;
      script.onload = () => {
        if (globalThis.ort) resolve(globalThis.ort);
        else reject(new Error('local runtime did not expose window.ort'));
      };
      script.onerror = () =>
        reject(new Error('proposed local runtime script failed to load'));
      document.head.append(script);
    });
  }

  class BoundedSingleFlight {
    constructor({
      faulted = true,
      reason = 'detector unavailable',
    } = {}) {
      this.generation = 0;
      this.running = false;
      this.faulted = faulted;
      this.reason = reason;
    }

    arm() {
      this.generation += 1;
      this.running = false;
      this.faulted = false;
      this.reason = null;
    }

    invalidate(reason = 'detector invalidated') {
      this.generation += 1;
      this.running = false;
      this.faulted = true;
      this.reason = reason;
    }

    async run(task, timeoutMs) {
      if (this.faulted) {
        return { status: 'faulted', reason: this.reason };
      }
      if (this.running) {
        return { status: 'busy' };
      }
      if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
        throw new TypeError('timeoutMs must be positive');
      }

      const generation = this.generation;
      this.running = true;
      let timeoutId;
      const timeoutPromise = new Promise((resolve) => {
        timeoutId = setTimeout(() => {
          if (generation !== this.generation) {
            resolve({ status: 'invalidated', reason: 'generation invalidated' });
            return;
          }
          this.running = false;
          this.faulted = true;
          this.reason = 'detector inference timeout';
          resolve({
            status: 'faulted',
            reason: this.reason,
          });
        }, timeoutMs);
      });

      const taskPromise = Promise.resolve()
        .then(task)
        .then(
          (value) => ({ status: 'ok', value }),
          (error) => ({
            status: 'faulted',
            reason: error?.message ?? 'detector task failed',
          }),
        );

      const result = await Promise.race([taskPromise, timeoutPromise]);
      clearTimeout(timeoutId);

      if (generation !== this.generation) {
        return { status: 'invalidated', reason: 'generation invalidated' };
      }
      if (result.status === 'ok') {
        this.running = false;
        return result;
      }
      if (result.status === 'faulted') {
        this.running = false;
        this.faulted = true;
        this.reason = result.reason;
      }
      return result;
    }
  }

  async function disposeAdapter(adapter) {
    if (!adapter || typeof adapter.dispose !== 'function') return;
    try {
      await adapter.dispose();
    } catch {
      // A stale adapter cannot be made active; disposal failure is non-fatal.
    }
  }

  class DetectorLoadLifecycle {
    constructor() {
      this.generation = 0;
      this.activeAdapter = null;
    }

    begin() {
      this.generation += 1;
      const previous = this.activeAdapter;
      this.activeAdapter = null;
      void disposeAdapter(previous);
      return this.generation;
    }

    isCurrent(token) {
      return token === this.generation;
    }

    commit(token, adapter) {
      if (!this.isCurrent(token)) {
        void disposeAdapter(adapter);
        return false;
      }
      const previous = this.activeAdapter;
      this.activeAdapter = adapter;
      void disposeAdapter(previous);
      return true;
    }

    invalidate() {
      this.generation += 1;
      const previous = this.activeAdapter;
      this.activeAdapter = null;
      void disposeAdapter(previous);
    }

    getActive() {
      return this.activeAdapter;
    }
  }

  async function loadDetectorWithLifecycle({
    lifecycle,
    token,
    runtimeUrl,
    modelUrl,
    modelVersion,
    loadRuntime,
    createAdapter,
  }) {
    const runtime = await loadRuntime(runtimeUrl);
    if (!lifecycle.isCurrent(token)) {
      return { status: 'stale' };
    }
    const adapter = createAdapter({
      runtime,
      modelUrl,
      modelVersion,
    });
    try {
      await adapter.initialize();
    } catch (error) {
      await disposeAdapter(adapter);
      throw error;
    }
    if (!lifecycle.isCurrent(token)) {
      await disposeAdapter(adapter);
      return { status: 'stale' };
    }
    if (!lifecycle.commit(token, adapter)) {
      await disposeAdapter(adapter);
      return { status: 'stale' };
    }
    return { status: 'ok', adapter };
  }

  return {
    YOLOV8_INPUT_SIZE,
    YOLOV8_LETTERBOX_FILL,
    YOLOV8_COCO_LABELS,
    VEHICLE_CLASS_IDS,
    VEHICLE_CLASS_NAMES,
    preprocessImageData,
    parseYoloV8Output,
    nonMaxSuppression,
    extractVideoFrame,
    calculateLetterbox,
    YOLOv8OnnxDetectorAdapter,
    loadLocalRuntime,
    BoundedSingleFlight,
    DetectorLoadLifecycle,
    loadDetectorWithLifecycle,
  };
});
