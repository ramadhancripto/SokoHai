#!/usr/bin/env node
/* [CALL FIX 2026-12-11] Two-account call signalling test for js/app/105-calls.js (the REAL engine, unmodified).
 *
 * Caller A and callee B each run 104-ice-connect.js + 105-calls.js in their own jsdom window. They share one
 * fake Firestore (calls/{id}, query to==me) with realistic write latency and ordered snapshots, and a fake
 * RTCPeerConnection that connects ONLY when each side really received at least one ICE candidate of the other
 * (and rejects addIceCandidate before the remote description, like browsers do).
 *
 * Timing modelled on real networks: host candidates appear immediately after setLocalDescription, a server-
 * reflexive one ~20 ms later, while a Firestore write takes ~60 ms. That is exactly when the pre-fix engine lost
 * the caller's candidates (written before calls/{id} existed) and dropped the callee's candidates that arrived
 * before the answer — the "receiver answers, call drops" bug.
 *
 * What this proves: offer/answer + ICE exchange + state machine + hang-up/decline/missed wiring through
 * Firestore-shaped signalling. What it does NOT prove: real audio over real networks / NAT / TURN — that needs
 * two physical devices (see docs/rtc/TURN-AND-NAT-VERIFICATION.md).
 *
 * Run: node tools/test_call_signaling_twoparty.mjs            (current engine)
 *      SKH_CALLS_SRC=/path/to/old-105-calls.js node tools/...   (any other copy, e.g. to show the old bug) */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CALLS_SRC = fs.readFileSync(process.env.SKH_CALLS_SRC || path.join(ROOT, 'js/app/105-calls.js'), 'utf8');
const ICE_SRC = fs.readFileSync(path.join(ROOT, 'js/app/104-ice-connect.js'), 'utf8');
const WRITE_MS = 60, SNAP_MS = 15;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + JSON.stringify(extra) : '')); } };

/* ------------------------------------------------------------------ fake Firestore (shared) */
function makeStore() {
  const docs = new Map();            // path -> data
  const docSubs = new Map();         // path -> Set(cb)
  const querySubs = [];              // {field, value, cb, seen:Set}
  const writes = { notFound: 0 };
  const clone = (o) => JSON.parse(JSON.stringify(o));
  function emit(p) {
    const data = docs.get(p);
    setTimeout(() => {
      (docSubs.get(p) || new Set()).forEach((cb) => cb({ data: () => (data ? clone(data) : null) }));
      querySubs.forEach((q) => {
        if (!data || data[q.field] !== q.value || q.seen.has(p)) return;
        q.seen.add(p);
        q.cb({ docChanges: () => [{ type: 'added', doc: { id: p, data: () => clone(data) } }] });
      });
    }, SNAP_MS);
  }
  function applyPatch(cur, patch) {
    const out = Object.assign({}, cur);
    for (const [k, v] of Object.entries(patch)) {
      if (v && v.__arrayUnion) {
        const arr = (out[k] || []).slice();
        v.__arrayUnion.forEach((x) => { if (!arr.some((y) => JSON.stringify(y) === JSON.stringify(x))) arr.push(x); });
        out[k] = arr;
      } else out[k] = v;
    }
    return out;
  }
  const api = {
    writes,
    raw: docs,
    doc: (db, col, id) => ({ path: col + '/' + id }),
    collection: (db, col) => ({ col }),
    where: (field, op, value) => ({ field, op, value }),
    query: (col, w) => ({ col: col.col, field: w.field, value: w.value }),
    arrayUnion: (...v) => ({ __arrayUnion: v }),
    serverTimestamp: () => new Date().toISOString(),
    setDoc: (ref, data) => new Promise((res) => setTimeout(() => { docs.set(ref.path, applyPatch({}, data)); emit(ref.path); res(); }, WRITE_MS)),
    updateDoc: (ref, patch) => new Promise((res, rej) => setTimeout(() => {
      if (!docs.has(ref.path)) { writes.notFound++; return rej(Object.assign(new Error('No document to update'), { code: 'not-found' })); }
      docs.set(ref.path, applyPatch(docs.get(ref.path), patch)); emit(ref.path); res();
    }, WRITE_MS)),
    onSnapshot: (target, cb) => {
      if (target.path) {
        if (!docSubs.has(target.path)) docSubs.set(target.path, new Set());
        docSubs.get(target.path).add(cb);
        if (docs.has(target.path)) emit(target.path);
        return () => docSubs.get(target.path).delete(cb);
      }
      const q = { field: target.field, value: target.value, cb, seen: new Set() };
      querySubs.push(q);
      return () => { const i = querySubs.indexOf(q); if (i >= 0) querySubs.splice(i, 1); };
    }
  };
  return api;
}

/* ------------------------------------------------------------------ fake WebRTC (shared network) */
const PCS = new Map();
let pcSeq = 0;
function installRtc(w, opts) {
  opts = opts || {};
  class FakeTrack { constructor(kind) { this.kind = kind; this.id = kind + '-' + Math.random().toString(36).slice(2, 8); this.enabled = true; } stop() { this.stopped = true; } }
  class FakeStream {
    constructor(tracks) { this._t = (tracks || []).slice(); }
    getTracks() { return this._t.slice(); } getAudioTracks() { return this._t.filter((t) => t.kind === 'audio'); }
    getVideoTracks() { return this._t.filter((t) => t.kind === 'video'); }
    addTrack(t) { this._t.push(t); } removeTrack(t) { this._t = this._t.filter((x) => x !== t); }
  }
  class FakePC {
    constructor() {
      this.id = 'pc' + (++pcSeq); PCS.set(this.id, this);
      this.localDescription = null; this.remoteDescription = null; this.signalingState = 'stable';
      this.connectionState = 'new'; this.iceConnectionState = 'new'; this.senders = []; this.gotFrom = new Set(); this.peer = null;
    }
    addTrack(t) { this.senders.push({ track: t, replaceTrack: async () => {} }); }
    getSenders() { return this.senders; }
    async createOffer() { return { type: 'offer', sdp: 'sdp:' + this.id + ':' + Date.now() }; }
    async createAnswer() { if (!this.remoteDescription) throw new Error('InvalidStateError'); return { type: 'answer', sdp: 'sdp:' + this.id + ':a' }; }
    async setLocalDescription(d) {
      this.localDescription = d; this.signalingState = d.type === 'offer' ? 'have-local-offer' : 'stable';
      const cand = (n) => ({ candidate: { toJSON: () => ({ candidate: 'cand:' + this.id + ':' + n, sdpMid: '0', sdpMLineIndex: 0 }) } });
      queueMicrotask(() => this.onicecandidate && this.onicecandidate(cand('host')));          // immediate host candidate
      if (!opts.single) setTimeout(() => this.onicecandidate && this.onicecandidate(cand('srflx')), 20);   // STUN reflexive (none on a strict network)
      setTimeout(() => this.onicecandidate && this.onicecandidate({ candidate: null }), 25);   // end of gathering
    }
    async setRemoteDescription(d) {
      await sleep(5);                                           // real browsers resolve asynchronously
      this.remoteDescription = d; this.signalingState = d.type === 'offer' ? 'have-remote-offer' : 'stable';
      if (d.type === 'offer') this.signalingState = 'have-remote-offer';
      this.peer = String(d.sdp).split(':')[1];
      this._maybeConnect();
    }
    async addIceCandidate(c) {
      if (!this.remoteDescription) { const e = new Error('remote description is null'); e.name = 'InvalidStateError'; throw e; }
      const from = String(c.candidate).split(':')[1];
      this.gotFrom.add(from); this._maybeConnect();
    }
    _maybeConnect() {
      const other = this.peer && PCS.get(this.peer);
      if (!other || !this.localDescription || !this.remoteDescription) return;
      if (!this.gotFrom.has(other.id) || !other.gotFrom.has(this.id)) return;   // ICE needs candidates both ways
      [this, other].forEach((pc) => {
        if (pc.connectionState === 'connected') return;
        pc.connectionState = 'connected'; pc.iceConnectionState = 'connected';
        setTimeout(() => {
          pc.ontrack && pc.ontrack({ streams: [new FakeStream([new FakeTrack('audio')])], track: new FakeTrack('audio') });
          pc.onconnectionstatechange && pc.onconnectionstatechange();
          pc.oniceconnectionstatechange && pc.oniceconnectionstatechange();
        }, 5);
      });
    }
    async getStats() {
      const on = this.connectionState === 'connected';
      return new Map([['in', { type: 'inbound-rtp', kind: 'audio', packetsReceived: on ? 120 : 0, bytesReceived: on ? 9000 : 0 }],
                      ['out', { type: 'outbound-rtp', kind: 'audio', packetsSent: on ? 120 : 0, bytesSent: on ? 9000 : 0 }]]);
    }
    restartIce() {}
    close() { this.connectionState = 'closed'; }
  }
  w.RTCPeerConnection = FakePC;
  w.RTCSessionDescription = function (d) { return Object.assign({}, d); };
  w.RTCIceCandidate = function (c) { return Object.assign({}, c); };
  w.MediaStream = FakeStream;
  Object.defineProperty(w.navigator, 'mediaDevices', { configurable: true, value: {
    getUserMedia: async (c) => new FakeStream([new FakeTrack('audio')].concat(c && c.video ? [new FakeTrack('video')] : [])),
    enumerateDevices: async () => []
  } });
}

/* ------------------------------------------------------------------ one party */
function party(store, uid, name, partner, opts) {
  const vc = new VirtualConsole();                       // jsdom "not implemented" noise (media play) is irrelevant
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://sokohai.test/', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc });
  const w = dom.window;
  w.console.log = () => {}; w.console.warn = () => {};
  installRtc(w, opts);
  w.skh = Object.assign({ db: {}, currentUser: { uid, email: uid + '@x.test', displayName: name }, currentUserData: { displayName: name },
    chatCore: { partnerUid: partner, partnerName: partner } }, store);
  w.SKH_RTC_DEFAULT_STUN = 'never';
  w.eval(ICE_SRC);
  w.eval(CALLS_SRC);
  return w;
}
async function waitState(w, want, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (w.skhCall.state().state === want) return true; await sleep(25); }
  return w.skhCall.state().state === want;
}
async function waitIncoming(w, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const el = w.document.getElementById('skhCallIncoming'); if (el && !el.hidden) return true; await sleep(25); }
  return false;
}

/* ------------------------------------------------------------------ scenarios */
console.log('CALL SIGNALLING (two accounts, Firestore-shaped transport, real 105-calls.js)');
{
  const store = makeStore();
  const A = party(store, 'uA', 'Asha', 'uB'), B = party(store, 'uB', 'Baraka', 'uA');
  await sleep(50);
  A.skhChatCall('audio');
  ok('B sees the incoming call', await waitIncoming(B, 3000));
  await sleep(200);                                     // B looks at the screen for a moment, then answers
  B.skhCall.accept();
  const bc = await waitState(B, 'connected', 6000), ac = await waitState(A, 'connected', 6000);
  ok('callee B reaches CONNECTED (media verified) after answering', bc, B.skhCall.diagnostics && B.skhCall.diagnostics().monitor);
  ok('caller A reaches CONNECTED', ac, A.skhCall.diagnostics && A.skhCall.diagnostics().monitor);
  const doc = [...store.raw.values()][0] || {};
  ok('caller candidates reached the signalling document', (doc.fromCandidates || []).length >= 2, (doc.fromCandidates || []).length);
  ok('no candidate write hit a missing document (no lost candidates)', store.writes.notFound === 0, store.writes.notFound);
  ok("signalling state is 'accepted', never 'ended' while the call runs", doc.state === 'accepted', doc.state);
  await sleep(1500);
  ok('call is still CONNECTED 1.5 s later on both sides (no sudden drop)', A.skhCall.state().state === 'connected' && B.skhCall.state().state === 'connected', [A.skhCall.state().state, B.skhCall.state().state]);
  A.skhCall.hangup('ended');
  ok('hang-up by A returns A to idle', await waitState(A, 'idle', 3000));
  ok('hang-up by A ends the call for B', await waitState(B, 'idle', 4000));
  ok("document records the hang-up ('ended')", ([...store.raw.values()][0] || {}).state === 'ended');
}
{
  const store = makeStore();
  const A = party(store, 'uC', 'Chausiku', 'uD'), B = party(store, 'uD', 'Daudi', 'uC');
  await sleep(50);
  A.skhChatCall('audio');
  ok('decline: B sees the call', await waitIncoming(B, 3000));
  B.skhCall.decline();
  ok('decline: B back to idle', await waitState(B, 'idle', 2000));
  ok('decline: A is told and returns to idle', await waitState(A, 'idle', 4000));
  ok("decline: document state 'declined'", ([...store.raw.values()][0] || {}).state === 'declined');
}
{
  const store = makeStore();
  const A = party(store, 'uE', 'Eliya', 'uF'), B = party(store, 'uF', 'Fatma', 'uE');
  await sleep(50);
  A.skhChatCall('video');
  ok('video: B sees the call', await waitIncoming(B, 3000));
  B.skhCall.accept();
  ok('video: both sides CONNECTED', (await waitState(B, 'connected', 6000)) && (await waitState(A, 'connected', 6000)));
  B.skhCall.hangup('ended');
  ok('video: hang-up by the CALLEE ends it for the caller', await waitState(A, 'idle', 4000));
}
{
  // STRICT network: ONE usable candidate per side (no reflexive fallback), as behind carrier NAT. Losing that
  // single candidate (written before calls/{id} existed, or applied before the answer) means no connection at all.
  const store = makeStore();
  const A = party(store, 'uG', 'Gift', 'uH', { single: true }), B = party(store, 'uH', 'Halima', 'uG', { single: true });
  await sleep(50);
  A.skhChatCall('audio');
  ok('strict network: B sees the call', await waitIncoming(B, 3000));
  B.skhCall.accept();
  ok('strict network: callee CONNECTED with a single candidate each way', await waitState(B, 'connected', 6000), B.skhCall.diagnostics().monitor);
  ok('strict network: caller CONNECTED', await waitState(A, 'connected', 6000), A.skhCall.diagnostics().monitor);
  A.skhCall.hangup('ended'); await waitState(B, 'idle', 4000);
}
console.log(`CALL SIGNALLING (two-party): ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
