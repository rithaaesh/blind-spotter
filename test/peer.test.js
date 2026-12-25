'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { PeerPairing } = require('../live/peer');

class FakeChannel {
  constructor() {
    this.readyState = 'connecting';
    this.listeners = new Map();
    this.sent = [];
  }

  addEventListener(type, handler) {
    const handlers = this.listeners.get(type) ?? [];
    handlers.push(handler);
    this.listeners.set(type, handlers);
  }

  emit(type, event = {}) {
    for (const handler of this.listeners.get(type) ?? []) {
      handler(event);
    }
  }

  send(message) {
    this.sent.push(message);
  }

  close() {
    this.readyState = 'closed';
    this.emit('close');
  }
}

class FakePeerConnection {
  constructor() {
    this.connectionState = 'new';
    this.iceConnectionState = 'new';
    this.iceGatheringState = 'complete';
    this.listeners = new Map();
    this.channel = new FakeChannel();
  }

  addEventListener(type, handler) {
    const handlers = this.listeners.get(type) ?? [];
    handlers.push(handler);
    this.listeners.set(type, handlers);
  }

  emit(type, event = {}) {
    for (const handler of this.listeners.get(type) ?? []) {
      handler(event);
    }
  }

  createDataChannel() {
    return this.channel;
  }

  async createOffer() {
    return { type: 'offer', sdp: 'offer-sdp' };
  }

  async setLocalDescription(description) {
    this.localDescription = description;
  }

  async setRemoteDescription(description) {
    this.remoteDescription = description;
  }

  async createAnswer() {
    return { type: 'answer', sdp: 'answer-sdp' };
  }

  close() {
    this.connectionState = 'closed';
  }
}

test('waits for data channel open before sending', async () => {
  globalThis.RTCPeerConnection = FakePeerConnection;
  const pairing = new PeerPairing();
  const offer = JSON.parse(await pairing.createOffer());
  assert.equal(offer.type, 'offer');

  let opened = false;
  const waiting = pairing.waitForChannelOpen(100).then(() => {
    opened = true;
  });
  assert.equal(opened, false);
  pairing.channel.readyState = 'open';
  pairing.channel.emit('open');
  await waiting;
  assert.equal(opened, true);

  pairing.send('heartbeat');
  assert.deepEqual(pairing.channel.sent, ['heartbeat']);
});

test('data channel open timeout fails closed', async () => {
  globalThis.RTCPeerConnection = FakePeerConnection;
  const pairing = new PeerPairing();
  await pairing.createOffer();
  await assert.rejects(
    pairing.waitForChannelOpen(5),
    /did not open/,
  );
  assert.throws(
    () => pairing.send('heartbeat'),
    /data channel is not open/,
  );
});

test('reset rejects pending channel waiters and clears pairing', async () => {
  globalThis.RTCPeerConnection = FakePeerConnection;
  const pairing = new PeerPairing();
  await pairing.createOffer();
  const waiting = pairing.waitForChannelOpen(100);
  pairing.reset();
  await assert.rejects(waiting, /pairing was reset/);
  assert.equal(pairing.state, 'unpaired');
  assert.equal(pairing.channel, null);
  assert.equal(pairing.pc, null);
});
