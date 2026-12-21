import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

const source = fs.readFileSync(new URL('../js/app/105-calls.js', import.meta.url), 'utf8');
const start = source.indexOf('    var cameraSwitches =');
const end = source.indexOf('    async function toggleSpeaker()', start);
assert.ok(start >= 0 && end > start, 'production camera switch must be present');
const flipSource = source.slice(start, end);
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const track = (kind = 'video') => ({ kind, enabled: true, stopped: false, stop() { this.stopped = true; } });
const stream = (...tracks) => ({
    getTracks: () => [...tracks], getVideoTracks: () => tracks.filter(t => t.kind === 'video'),
    addTrack: t => tracks.push(t), removeTrack: t => tracks.splice(tracks.indexOf(t), 1)
});
function fixture() {
    const old = track(), mic = track('audio'), replacement = track();
    const camera = deferred(), requests = [], errors = [];
    const sender = { track: old, async replaceTrack(t) { this.track = t; } };
    const S = { call: { kind: 'video' }, localStream: stream(old, mic), camFacing: 'user', pc: { getSenders: () => [sender] } };
    const context = vm.createContext({ S, ui: () => null, toast: (...a) => errors.push(a),
        navigator: { mediaDevices: { getUserMedia: c => { requests.push(c); return camera.promise; } } } });
    const flip = vm.runInContext(flipSource + '\nflipCam;', context);
    return { flip, S, old, mic, replacement, sender, camera, requests, errors };
}

test('switch is video-only, serialized, and keeps the camera muted', async () => {
    const f = fixture();
    f.old.enabled = false;
    const operation = f.flip();
    await f.flip();
    assert.equal(f.requests.length, 1);
    assert.equal(f.requests[0].audio, false);
    assert.equal(f.requests[0].video.facingMode.exact, 'environment');
    f.camera.resolve(stream(f.replacement));
    await operation;
    assert.equal(f.sender.track, f.replacement);
    assert.equal(f.replacement.enabled, false);
    assert.equal(f.old.stopped, true);
    assert.equal(f.mic.stopped, false);
    assert.equal(f.S.camFacing, 'environment');
});

test('late permission result is released without touching the next call', async () => {
    const f = fixture();
    const operation = f.flip();
    const next = fixture();
    Object.assign(f.S, next.S);
    f.camera.resolve(stream(f.replacement));
    await operation;
    assert.equal(f.replacement.stopped, true);
    assert.equal(f.sender.track, f.old);
    assert.equal(next.sender.track, next.old);
    assert.equal(f.errors.length, 0);
});

test('failed replaceTrack stops replacement and preserves original facing and media', async () => {
    const f = fixture();
    f.sender.replaceTrack = async () => { throw Error('replace rejected'); };
    const operation = f.flip();
    f.camera.resolve(stream(f.replacement));
    await operation;
    assert.equal(f.replacement.stopped, true);
    assert.equal(f.old.stopped, false);
    assert.equal(f.S.camFacing, 'user');
    assert.equal(f.errors.length, 1);
});

test('replacement stays disabled until the current call commits it', async () => {
    const f = fixture(), replacing = deferred(), resume = deferred();
    f.sender.replaceTrack = async t => { replacing.resolve(t); await resume.promise; f.sender.track = t; };
    const operation = f.flip();
    f.camera.resolve(stream(f.replacement));
    assert.equal((await replacing.promise).enabled, false);
    f.old.enabled = false;
    resume.resolve();
    await operation;
    assert.equal(f.replacement.enabled, false);
    assert.equal(f.S.localStream.getVideoTracks()[0], f.replacement);
});
