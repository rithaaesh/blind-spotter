'use strict';

(function exposePeer(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BlindTurnPeer = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createPeer() {
  class PeerPairing {
    constructor({
      onStateChange = () => {},
      onMessage = () => {},
    } = {}) {
      this.onStateChange = onStateChange;
      this.onMessage = onMessage;
      this.pc = null;
      this.channel = null;
      this.state = 'unpaired';
      this.channelOpen = false;
      this.openWaiters = [];
    }

    _newPeerConnection() {
      if (typeof RTCPeerConnection !== 'function') {
        throw new Error('WebRTC is unavailable in this browser');
      }
      const pc = new RTCPeerConnection({ iceServers: [] });
      pc.addEventListener('connectionstatechange', () => {
        if (
          pc.connectionState === 'connected' &&
          (!this.channel || this.channel.readyState !== 'open')
        ) {
          this.state = 'connecting';
          this.onStateChange(this.state);
          return;
        }
        this.state = pc.connectionState;
        this.onStateChange(this.state);
      });
      pc.addEventListener('iceconnectionstatechange', () => {
        if (
          pc.iceConnectionState === 'failed' ||
          pc.iceConnectionState === 'disconnected'
        ) {
          this.state = `ice-${pc.iceConnectionState}`;
          this.onStateChange(this.state);
        }
      });
      pc.addEventListener('datachannel', (event) => {
        this._attachChannel(event.channel);
      });
      return pc;
    }

    _attachChannel(channel) {
      this.channel = channel;
      this.channelOpen = channel.readyState === 'open';
      if (this.channelOpen) this._resolveOpenWaiters();
      channel.addEventListener('open', () => {
        this.channelOpen = true;
        this.state = 'connected';
        this.onStateChange(this.state);
        this._resolveOpenWaiters();
      });
      channel.addEventListener('close', () => {
        this.channelOpen = false;
        this.state = 'closed';
        this.onStateChange(this.state);
      });
      channel.addEventListener('error', () => {
        this.channelOpen = false;
        this.state = 'channel-error';
        this.onStateChange(this.state);
      });
      channel.addEventListener('message', (event) => {
        this.onMessage(event.data);
      });
    }

    _resolveOpenWaiters() {
      for (const waiter of this.openWaiters) {
        clearTimeout(waiter.timer);
        waiter.resolve();
      }
      this.openWaiters = [];
    }

    waitForChannelOpen(timeoutMs = 10000) {
      if (this.channelOpen) return Promise.resolve();
      if (!this.channel) {
        return Promise.reject(new Error('data channel was not created'));
      }
      if (
        this.channel.readyState === 'closed' ||
        this.channel.readyState === 'closing'
      ) {
        return Promise.reject(new Error('data channel is closed'));
      }
      if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
        return Promise.reject(new TypeError('channel timeout must be positive'));
      }

      return new Promise((resolve, reject) => {
        const waiter = {
          resolve,
          reject,
          timer: null,
        };
        waiter.timer = setTimeout(() => {
          this.openWaiters = this.openWaiters.filter((item) => item !== waiter);
          reject(new Error('data channel did not open before timeout'));
        }, timeoutMs);
        this.openWaiters.push(waiter);
      });
    }

    async _waitForIceGathering() {
      if (this.pc.iceGatheringState === 'complete') return;
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 5000);
        this.pc.addEventListener('icegatheringstatechange', () => {
          if (this.pc.iceGatheringState === 'complete') {
            clearTimeout(timer);
            resolve();
          }
        });
      });
    }

    async createOffer() {
      if (this.pc) throw new Error('pairing already started');
      this.pc = this._newPeerConnection();
      this._attachChannel(this.pc.createDataChannel('observations'));
      const offer = await this.pc.createOffer();
      await this.pc.setLocalDescription(offer);
      await this._waitForIceGathering();
      return JSON.stringify(this.pc.localDescription);
    }

    async acceptOffer(offerText) {
      if (this.pc) throw new Error('pairing already started');
      this.pc = this._newPeerConnection();
      const offer = JSON.parse(offerText);
      await this.pc.setRemoteDescription(offer);
      const answer = await this.pc.createAnswer();
      await this.pc.setLocalDescription(answer);
      await this._waitForIceGathering();
      return JSON.stringify(this.pc.localDescription);
    }

    async applyAnswer(answerText) {
      if (!this.pc) throw new Error('create an offer first');
      const answer = JSON.parse(answerText);
      await this.pc.setRemoteDescription(answer);
    }

    send(messageText) {
      if (!this.channel || !this.channelOpen || this.channel.readyState !== 'open') {
        throw new Error('data channel is not open');
      }
      this.channel.send(messageText);
    }

    close({ notify = true } = {}) {
      if (this.channel) this.channel.close();
      if (this.pc) this.pc.close();
      this.channel = null;
      this.pc = null;
      this.channelOpen = false;
      this.state = 'closed';
      for (const waiter of this.openWaiters) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error('pairing was reset'));
      }
      this.openWaiters = [];
      if (notify) this.onStateChange(this.state);
    }

    reset() {
      this.close({ notify: false });
      this.state = 'unpaired';
      this.onStateChange(this.state);
    }
  }

  return { PeerPairing };
});
