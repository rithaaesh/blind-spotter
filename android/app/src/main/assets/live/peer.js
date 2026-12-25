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
    }

    _newPeerConnection() {
      if (typeof RTCPeerConnection !== 'function') {
        throw new Error('WebRTC is unavailable in this browser');
      }
      const pc = new RTCPeerConnection({ iceServers: [] });
      pc.addEventListener('connectionstatechange', () => {
        this.state = pc.connectionState;
        this.onStateChange(this.state);
      });
      pc.addEventListener('datachannel', (event) => {
        this._attachChannel(event.channel);
      });
      return pc;
    }

    _attachChannel(channel) {
      this.channel = channel;
      channel.addEventListener('open', () => {
        this.state = 'connected';
        this.onStateChange(this.state);
      });
      channel.addEventListener('close', () => {
        this.state = 'closed';
        this.onStateChange(this.state);
      });
      channel.addEventListener('message', (event) => {
        this.onMessage(event.data);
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
      if (!this.channel || this.channel.readyState !== 'open') {
        throw new Error('data channel is not open');
      }
      this.channel.send(messageText);
    }

    close() {
      if (this.channel) this.channel.close();
      if (this.pc) this.pc.close();
      this.channel = null;
      this.pc = null;
      this.state = 'closed';
      this.onStateChange(this.state);
    }
  }

  return { PeerPairing };
});
