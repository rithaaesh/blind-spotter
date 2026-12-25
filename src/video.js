'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function parseArgs(argv) {
  const args = {
    input: null,
    output: path.resolve('logs', 'video-observations.csv'),
    fps: 4,
    roi: null,
    threshold: 20,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const value = argv[i + 1];
    if (key === '--input') args.input = value;
    if (key === '--output') args.output = path.resolve(value);
    if (key === '--fps') args.fps = Number(value);
    if (key === '--roi') args.roi = value;
    if (key === '--threshold') args.threshold = Number(value);
  }

  if (!args.input) {
    throw new Error('Missing --input <roadside-video>');
  }
  if (!Number.isFinite(args.fps) || args.fps <= 0) {
    throw new Error('--fps must be positive');
  }
  if (!Number.isFinite(args.threshold) || args.threshold < 0) {
    throw new Error('--threshold must be non-negative');
  }
  return args;
}

function parsePgm(buffer) {
  let offset = 0;
  const tokens = [];
  while (tokens.length < 4) {
    while (offset < buffer.length && /\s/.test(String.fromCharCode(buffer[offset]))) {
      offset += 1;
    }
    if (buffer[offset] === 35) {
      while (offset < buffer.length && buffer[offset] !== 10) offset += 1;
      continue;
    }
    const start = offset;
    while (offset < buffer.length && !/\s/.test(String.fromCharCode(buffer[offset]))) {
      offset += 1;
    }
    tokens.push(buffer.toString('ascii', start, offset));
  }
  if (tokens[0] !== 'P5') throw new Error('Expected binary PGM (P5)');
  const width = Number(tokens[1]);
  const height = Number(tokens[2]);
  const maxValue = Number(tokens[3]);
  if (maxValue !== 255) throw new Error('Only 8-bit PGM is supported');
  if (buffer[offset] === 13 && buffer[offset + 1] === 10) {
    offset += 2;
  } else if (offset < buffer.length) {
    offset += 1;
  }
  const pixels = buffer.subarray(offset);
  if (pixels.length !== width * height) {
    throw new Error(`Malformed PGM: expected ${width * height} pixels`);
  }
  return { width, height, pixels };
}

function motionRatio(previous, current, threshold) {
  if (previous.width !== current.width || previous.height !== current.height) {
    throw new Error('Frame dimensions changed');
  }
  let changed = 0;
  for (let i = 0; i < current.pixels.length; i += 1) {
    if (Math.abs(current.pixels[i] - previous.pixels[i]) > threshold) {
      changed += 1;
    }
  }
  return { changed, total: current.pixels.length };
}

function processVideo(args) {
  const input = path.resolve(args.input);
  const output = path.resolve(args.output);
  if (!fs.existsSync(input)) throw new Error(`Input video not found: ${input}`);

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'blind-turn-video-'));
  let crop = null;
  if (args.roi) {
    const values = args.roi.split(',').map(Number);
    if (
      values.length !== 4 ||
      values.some((value) => !Number.isFinite(value)) ||
      values[2] <= 0 ||
      values[3] <= 0
    ) {
      throw new Error('--roi must be x,y,width,height with positive dimensions');
    }
    const [x, y, width, height] = values;
    crop = `crop=${width}:${height}:${x}:${y}`;
  }
  const vf = [crop, `fps=${args.fps}`, 'format=gray'].filter(Boolean).join(',');
  const ffmpeg = spawnSync(
    'ffmpeg',
    ['-hide_banner', '-loglevel', 'error', '-i', input, '-vf', vf, '-f', 'image2', '-c:v', 'pgm', path.join(tempDir, 'frame-%06d.pgm')],
    { encoding: 'utf8' },
  );

  if (ffmpeg.status !== 0) {
    fs.rmSync(tempDir, { recursive: true, force: true });
    throw new Error(`FFmpeg failed: ${ffmpeg.stderr.trim()}`);
  }

  const frames = fs.readdirSync(tempDir)
    .filter((name) => name.endsWith('.pgm'))
    .sort();
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, 'frame,timestamp_seconds,motion_ratio,changed_pixels,total_pixels\n', 'utf8');

  let previous = null;
  for (let i = 0; i < frames.length; i += 1) {
    const current = parsePgm(fs.readFileSync(path.join(tempDir, frames[i])));
    let changed = 0;
    let ratio = 0;
    if (previous) {
      const result = motionRatio(previous, current, args.threshold);
      changed = result.changed;
      ratio = changed / result.total;
    }
    fs.appendFileSync(
      output,
      `${i + 1},${((i + 1) / args.fps).toFixed(3)},${ratio.toFixed(6)},${changed},${current.pixels.length}\n`,
      'utf8',
    );
    previous = current;
  }

  fs.rmSync(tempDir, { recursive: true, force: true });
  return { output, frames: frames.length };
}

function main() {
  try {
    const args = parseArgs(process.argv.slice(2));
    const result = processVideo(args);
    process.stdout.write(`Wrote ${result.frames} frame observations to ${result.output}\n`);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}

if (require.main === module) main();

module.exports = { parsePgm, motionRatio, processVideo, parseArgs };
