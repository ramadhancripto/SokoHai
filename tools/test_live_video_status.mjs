// Offline facade regression: real provider and monitor; synthetic signaling, media and RTP stats.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const source = file => readFileSync(new URL(`../js/app/${file}`, import.meta.url), 'utf8');
const bootstrapImport = "import { skh } from './00-bootstrap.js';";
const live = source('125-live-video.js');
assert(live.includes(bootstrapImport), 'fixture must replace exactly the bootstrap dependency');
const tick = () => new Promise(resolve => setImmediate(resolve));

async function fixture(t, { failOffer = false, delayCamera = false, delaySdp = false, missingMonitor = false } = {}) {
    const overlay = { hidden: true, textContent: '', onclick: null, classList: new Set() };
    overlay.classList.toggle = (name, on) => on ? overlay.classList.add(name) : overlay.classList.delete(name);
    const box = { querySelector: () => overlay };
    const stage = { querySelector: () => null, appendChild: node => assert.equal(node, box) };
    const document = {
        querySelector: () => null, createElement: () => box,
        getElementById: id => id === 'lv7RtcState' ? overlay : null
    };
    const window = { document, location: { hostname: 'localhost' }, addEventListener() {} };
    let emit, rejectOffer = failOffer;
    const peers = [], writes = [], listeners = [], polls = new Set();
    const mediaCalls = [], replacements = [];
    const media = { enumerateDevices: async () => [], getUserMedia(options) { mediaCalls.push(options); return camera; } };
    const preview = { srcObject: null, async play() {} };
    const getElement = document.getElementById;
    document.getElementById = id => id === 'lv7CamPrev' ? preview : getElement(id);
    const track = { kind: 'video', stopped: false, stop() { this.stopped = true; } };
    const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
    let grantCamera;
    const camera = delayCamera ? new Promise(resolve => { grantCamera = () => resolve(stream); }) : Promise.resolve(stream);
    let finishSdp;
    const sdp = delaySdp ? new Promise(resolve => { finishSdp = resolve; }) : Promise.resolve();
    const skh = {
        collection: (_, ...path) => path,
        doc: (_, ...path) => path,
        onSnapshot(path, onData, onError) {
            if (path.length === 3) { emit = onData; listeners.push({ onData, onError }); }
            return () => {};
        },
        async updateDoc(path, data) { writes.push({ path, data }); }
    };
    class Peer {
        connectionState = 'new';
        packetsSent = 0;
        constructor(config) { assert.equal(config.iceServers.length, 0); peers.push(this); }
        senders = [];
        addTrack(track) { this.senders.push({ track, replaceTrack: next => replacements.push(next) }); }
        getSenders() { return this.senders; }
        async createOffer(options) {
            this.offerOptions = options;
            if (rejectOffer) throw new Error('fixture createOffer failure');
            return { type: 'offer', sdp: 'fixture-sdp' };
        }
        async setLocalDescription() { await sdp; }
        async getStats() { return [{ type: 'outbound-rtp', packetsSent: this.packetsSent }]; }
        close() { this.connectionState = 'closed'; }
    }
    const context = vm.createContext({
        window, document, location: window.location, skh, RTCPeerConnection: Peer,
        navigator: { mediaDevices: media },
        setTimeout, clearTimeout,
        setInterval(fn) { polls.add(fn); return fn; }, clearInterval(fn) { polls.delete(fn); }
    });
    if (!missingMonitor) vm.runInContext(source('104-ice-connect.js'), context, { filename: '104-ice-connect.js' });
    vm.runInContext(live.replace(bootstrapImport, '') + '\nwindow.FixtureSfu = SfuRtcProvider;', context, { filename: '125-live-video.js' });
    const facade = window.skhLiveVideo;
    t.after(() => facade.close());
    const doc = { id: 'viewer-fixture', data: () => ({}) };
    facade.mount(stage, 'room-fixture', 'host');
    await tick();
    assert.equal(facade.state().listening, true, 'facade mounted the default mesh host');
    emit({ docChanges: () => [{ type: 'added', doc }], docs: [doc] });
    assert.equal(facade.state().status, 'waiting-cam');
    return {
        facade, overlay, stage, window, peers, writes, track, grantCamera, finishSdp,
        listeners, doc, media, mediaCalls, replacements, preview,
        allowOffer() { rejectOffer = false; },
        removeViewer() { emit({ docChanges: () => [{ type: 'removed', doc }], docs: [] }); },
        async poll() { for (const fn of polls) fn(); await tick(); }
    };
}

test('camera and successful offer do not mark mesh live until the real monitor sees outbound RTP', async t => {
    const f = await fixture(t);
    assert.equal(await f.facade.setCam(true), true);
    assert.equal(f.writes.length, 1);
    assert.equal(f.facade.state().pcs, 1);
    assert.notEqual(f.facade.state().status, 'live');
    const [peer] = f.peers;
    peer.connectionState = 'connected';
    peer.onconnectionstatechange();
    await f.poll();
    assert.notEqual(f.facade.state().status, 'live', 'connected ICE without RTP');
    peer.packetsSent = 1;
    await f.poll();
    assert.equal(f.facade.state().status, 'live');
    assert.equal(await f.facade.setCam(true), true);
    assert.equal(f.facade.state().status, 'live', 'camera does not erase a verified state');
});

test('connected transport without a monitor remains unverified', async t => {
    const f = await fixture(t, { missingMonitor: true });
    await f.facade.setCam(true);
    const [peer] = f.peers;
    peer.connectionState = 'connected';
    peer.onconnectionstatechange();
    await f.poll();
    assert.equal(f.facade.state().status, 'media-unverified');
    assert.match(f.overlay.textContent, /haijathibitishwa/);
    assert.equal(f.overlay.onclick, null);
});

test('offer failure remains visible through camera enablement; retry does not imply media', async t => {
    const f = await fixture(t, { failOffer: true });
    await f.facade.setCam(true);
    assert.equal(f.writes.length, 0);
    assert.equal(f.facade.state().status, 'error');
    assert.equal(f.overlay.hidden, false);
    assert.match(f.overlay.textContent, /jaribu tena/);
    assert.equal(typeof f.overlay.onclick, 'function');
    assert.equal(f.overlay.classList.has('is-retryable'), true);
    await f.facade.setPaused(true);
    assert.equal(f.overlay.onclick, null);
    assert.equal(f.overlay.classList.has('is-retryable'), false);
    await f.facade.setPaused(false);
    assert.equal(f.overlay.classList.has('is-retryable'), true);
    await f.facade.setCam(true);
    assert.equal(f.facade.state().status, 'error');
    f.allowOffer();
    await f.facade.retry();
    assert.equal(f.writes.length, 1);
    assert.equal(f.facade.state().status, 'connecting');
    assert.deepEqual(Array.from(f.writes[0].path), ['live_sessions', 'room-fixture', 'rtc', 'viewer-fixture']);
    const [peer] = f.peers;
    assert.equal(peer.offerOptions.iceRestart, true);
    peer.connectionState = 'connected';
    peer.packetsSent = 1;
    peer.onconnectionstatechange();
    await f.poll();
    assert.equal(f.facade.state().status, 'live');
});

test('viewer leaving before camera activation does not get a stale offer', async t => {
    const f = await fixture(t);
    f.removeViewer();
    await f.facade.setCam(true);
    assert.equal(f.facade.state().status, 'idle');
    assert.equal(f.peers.length, 0);
    assert.equal(f.writes.length, 0);
});

test('a camera permission result from a closed room is stopped instead of attaching to another room', async t => {
    const f = await fixture(t, { delayCamera: true });
    const activate = f.facade.setCam(true);
    const settled = Promise.allSettled([activate]);
    await f.facade.close();
    await f.facade.open('next-room', 'host');
    f.grantCamera();
    await settled;
    assert.equal(f.track.stopped, true);
    assert.equal(f.facade.state().sid, 'next-room');
    assert.equal(f.facade.state().hasStream, false);
    assert.equal(f.facade.state().status, 'idle');
    assert.equal(f.writes.length, 0);
});

test('an unfinished host offer cannot publish into a newly opened room', async t => {
    const f = await fixture(t, { delaySdp: true });
    const activate = f.facade.setCam(true);
    await tick();
    assert.equal(f.peers.length, 1);
    assert.equal(f.writes.length, 0);
    await f.facade.close();
    await f.facade.open('next-room', 'host');
    f.finishSdp();
    assert.equal(await activate, false);
    assert.deepEqual(f.writes.map(({ path }) => path), []);
    assert.equal(f.facade.state().status, 'idle');
});

const cameras = ['front', 'rear'].map(deviceId => ({ kind: 'videoinput', deviceId }));
const makeStream = () => {
    const track = { kind: 'video', stopped: false, stop() { this.stopped = true; } };
    return { track, getTracks: () => [track], getVideoTracks: () => [track] };
};
const added = doc => ({ docChanges: () => [{ type: 'added', doc }], docs: [doc] });

test('late camera enumeration cannot stop or replace the current room camera', async t => {
    const f = await fixture(t);
    let enumerate;
    f.media.enumerateDevices = () => new Promise(resolve => { enumerate = resolve; });
    const switching = f.facade.switchCamera();
    await f.facade.open('next-room', 'host');
    const current = makeStream();
    f.media.getUserMedia = async options => { f.mediaCalls.push(options); return current; };
    f.listeners.at(-1).onData(added(f.doc));
    await f.facade.setCam(true);
    enumerate(cameras);
    assert.equal(await switching, null);
    assert.equal(current.track.stopped, false);
    assert.equal(f.preview.srcObject, current);
    assert.equal(f.mediaCalls.length, 1);
    assert.deepEqual(f.replacements, []);
    assert.equal(f.writes.length, 1);

    // A switch initiated in the current room still works.
    const replacement = makeStream();
    f.media.enumerateDevices = async () => cameras;
    f.media.getUserMedia = async () => replacement;
    assert.equal(await f.facade.switchCamera(), 'rear');
    assert.equal(current.track.stopped, true);
    assert.equal(f.preview.srcObject, replacement);
    assert.deepEqual(f.replacements, [replacement.track]);
});

test('late acquisition during camera switch cannot replace next-room sender tracks', async t => {
    const f = await fixture(t);
    await f.facade.setCam(true);
    const stale = makeStream();
    let grant;
    f.media.enumerateDevices = async () => cameras;
    f.media.getUserMedia = () => new Promise(resolve => { grant = () => resolve(stale); });
    const switching = f.facade.switchCamera();
    await tick();
    await f.facade.open('next-room', 'host');
    const current = makeStream();
    f.media.getUserMedia = async () => current;
    f.listeners.at(-1).onData(added(f.doc));
    await f.facade.setCam(true);
    grant();
    assert.equal(await switching, null);
    assert.equal(stale.track.stopped, true);
    assert.equal(current.track.stopped, false);
    assert.equal(f.preview.srcObject, current);
    assert.deepEqual(f.replacements, []);
});

test('queued host snapshots and errors cannot affect a reopened room with the same ID', async t => {
    const f = await fixture(t);
    const previous = f.listeners[0];
    await f.facade.open('room-fixture', 'host');
    const current = f.listeners.at(-1);
    const staleDoc = { ...f.doc, id: 'previous-viewer' };
    previous.onData(added(staleDoc));
    assert.equal(f.facade.state().status, 'idle');
    assert.equal(f.mediaCalls.length, 0);
    previous.onError(new Error('previous listener'));
    assert.equal(f.facade.state().status, 'idle');
    current.onData(added(f.doc));
    await f.facade.setCam(true);
    previous.onData({ docChanges: () => [{ type: 'removed', doc: f.doc }], docs: [staleDoc] });
    previous.onError(new Error('previous listener'));
    await tick();
    assert.equal(f.peers.length, 1);
    assert.equal(f.peers[0].connectionState, 'new');
    assert.equal(f.facade.state().status, 'connecting');
    assert.deepEqual(f.writes.map(w => w.path.at(-1)), [f.doc.id]);
    current.onError(new Error('current listener'));
    assert.equal(f.facade.state().status, 'error');
});

test('unconfigured SFU is unavailable with no retry affordance', async t => {
    const f = await fixture(t);
    const sfu = new f.window.FixtureSfu();
    f.facade.useProvider(sfu);
    f.facade.mount(f.stage, 'room-fixture', 'host');
    await tick();
    assert.equal(f.facade.state().status, 'unavailable');
    assert.equal(f.facade.state().sfu, false);
    assert.equal(f.overlay.hidden, false);
    assert.match(f.overlay.textContent, /haijasanidiwa/);
    assert.doesNotMatch(f.overlay.textContent, /jaribu tena/);
    assert.equal(f.overlay.onclick, null);
    assert.equal(f.overlay.classList.has('is-retryable'), false);
    assert.equal(f.peers.length, 0);
    assert.equal(f.writes.length, 0);
});
