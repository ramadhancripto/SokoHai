import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

// Evaluate the whole call engine; only the DOM, clock, auth, signalling and media are fixtures.
const source = fs.readFileSync(new URL('../js/app/105-calls.js', import.meta.url), 'utf8');
const now = Date.parse('2026-12-21T12:00:00Z');
function fixture(search = '', initialUid = 'callee') {
    let clock = now, resolveMedia, rejectMedia;
    class Clock extends Date {
        constructor(...args) { super(...(args.length ? args : [clock])); }
        static now() { return clock; }
    }
    const elements = new Map(), events = new Map(), lobbies = [], calls = new Map();
    const timers = new Map(), patches = [], requests = [], logs = [];
    let nextTimer = 0, pcCount = 0, updateFailure = null, holdUpdate = null;
    const element = () => ({ hidden: false, style: {}, classList: { toggle() {}, remove() {} },
        addEventListener() {}, closest() { return null; } });
    const document = {
        readyState: 'complete', createElement: element,
        getElementById: id => elements.get(id) || null,
        addEventListener: (type, cb) => events.set(type, cb),
        body: { appendChild: el => elements.set(el.id, el) }
    };
    const skh = {
        db: {}, currentUser: initialUid ? { uid: initialUid } : null,
        doc: (_db, _coll, id) => ({ id }), collection: () => ({}), where: (_k, _op, uid) => uid,
        query: (_coll, uid) => ({ uid }), setDoc() {},
        updateDoc: async (ref, patch) => {
            if (updateFailure) throw updateFailure;
            if (holdUpdate) await new Promise((resolve, reject) => holdUpdate.push({ resolve, reject }));
            patches.push({ id: ref.id, state: patch.state });
        },
        onSnapshot(ref, next, error) {
            if (ref.id) calls.set(ref.id, next);
            else lobbies.push({ uid: ref.uid, next, error });
            return () => { if (ref.id) calls.delete(ref.id); };
        }
    };
    const w = vm.createContext({ document, skh, Date: Clock, URLSearchParams, location: { search },
        CustomEvent: class {}, dispatchEvent() {}, console: {
            log(...args) { logs.push(args.join(' ')); },
            warn(...args) { logs.push(args.join(' ')); }
        },
        setTimeout(fn, delay) { timers.set(++nextTimer, { fn, at: clock + delay }); return nextTimer; },
        clearTimeout: id => timers.delete(id), setInterval() {}, clearInterval() {},
        navigator: { mediaDevices: { getUserMedia: c => { requests.push(c); return new Promise((resolve, reject) => { resolveMedia = resolve; rejectMedia = reject; }); } } },
        RTCPeerConnection: class { constructor() { pcCount++; throw new Error('stale answer reached WebRTC'); } }
    });
    w.window = w;
    vm.runInContext(source, w);
    const offer = (id, to = 'callee', age = 0) => ({ id, to, from: 'caller', fromName: 'Caller',
        offer: { type: 'offer', sdp: 'fixture' }, kind: 'audio', state: 'ringing', createdAt: new Date(clock - age).toISOString() });
    return { w, lobbies, patches, requests, logs, offer, pcs: () => pcCount,
        failUpdates(error) { updateFailure = error; },
        // Keep every update in flight until release(); a rejected release records no patch.
        holdUpdates() { holdUpdate = []; },
        release(error) {
            const held = holdUpdate || []; holdUpdate = null;
            for (const { resolve, reject } of held) error ? reject(error) : resolve();
            return held.length;
        },
        incoming: () => w.skhCall.state().call?.id,
        login(uid) { skh.currentUser = uid ? { uid } : null; events.get('skh:auth-ready')?.(); },
        ring(doc, lobby = lobbies.at(-1)) {
            lobby.next({ docChanges: () => [{ type: 'added', doc: { id: doc.id, data: () => doc } }] });
        },
        change(doc, state) { calls.get(doc.id)?.({ data: () => ({ ...doc, state }) }); },
        flush(ms = 0) {
            clock += ms;
            for (const [id, t] of timers) if (t.at <= clock) { timers.delete(id); t.fn(); }
        },
        grant() { const track = { stopped: false, stop() { this.stopped = true; } }; resolveMedia({ getTracks: () => [track] }); return track; },
        deny() { rejectMedia(Object.assign(new Error('denied'), { name: 'NotAllowedError' })); }
    };
}

test('queued notification decline cannot decline the next incoming call', () => {
    const f = fixture('?callId=first&callAction=decline');
    const first = f.offer('first');
    f.ring(first);
    f.change(first, 'ended');
    f.ring(f.offer('next'));
    f.flush();
    assert.equal(f.incoming(), 'next');
    assert.deepEqual(f.patches, []);
});

test('account switch invalidates a queued callback from the old lobby', () => {
    const f = fixture('?callId=old&callAction=accept');
    const oldLobby = f.lobbies[0];
    f.login('other');
    f.ring(f.offer('old'), oldLobby);
    f.flush();
    assert.equal(f.incoming(), undefined);
    assert.equal(f.requests.length, 0);
    assert.equal(f.lobbies.at(-1).uid, 'other');
    f.ring(f.offer('new', 'other'));
    assert.equal(f.incoming(), 'new');
});

test('a notification action still applies to a fresh matching call once', () => {
    const f = fixture('?callId=target&callAction=decline');
    const doc = f.offer('target');
    f.ring(doc);
    f.flush();
    f.ring(doc);
    f.flush();
    assert.deepEqual(f.patches, [{ id: 'target', state: 'declined' }]);
});

test('a cold-start action waits for the first signed-in account', () => {
    const f = fixture('?callId=target&callAction=decline', null);
    assert.equal(f.lobbies.length, 0);
    f.login('callee');
    f.ring(f.offer('target'));
    f.flush();
    assert.deepEqual(f.patches, [{ id: 'target', state: 'declined' }]);
});

test('sign-out discards an unconsumed intent even when the same user signs back in', () => {
    const f = fixture('?callId=target&callAction=decline');
    f.login(null);
    f.login('callee');
    f.ring(f.offer('target'));
    f.flush();
    assert.equal(f.incoming(), 'target');
    assert.deepEqual(f.patches, []);
});

test('notification cannot start an answer after the original 45-second ring window', () => {
    const f = fixture('?callId=old&callAction=accept');
    f.ring(f.offer('old', 'callee', 46_000));
    f.flush();
    assert.equal(f.incoming(), undefined);
    assert.equal(f.requests.length, 0);
});

test('permission cannot extend the original ring window or start a second answer', async () => {
    const f = fixture();
    f.ring(f.offer('late', 'callee', 44_000));
    const accepted = f.w.skhCall.accept();
    await f.w.skhCall.accept();
    assert.equal(f.requests.length, 1);
    f.flush(1_000);
    const track = f.grant();
    await accepted;
    assert.equal(track.stopped, true);
    assert.equal(f.pcs(), 0);
    assert.deepEqual(f.patches, []);
});

test('terminal snapshot while permission is open releases the late media result', async () => {
    const f = fixture();
    const doc = f.offer('first');
    f.ring(doc);
    const accepted = f.w.skhCall.accept();
    assert.equal(f.requests.length, 1);
    f.change(doc, 'missed');
    const track = f.grant();
    await accepted;
    assert.equal(f.incoming(), undefined);
    assert.equal(track.stopped, true);
    assert.equal(f.pcs(), 0);
    assert.deepEqual(f.patches, []);
});

test('failed automatic decline after media denial restores a usable incoming call', async () => {
    const f = fixture();
    f.ring(f.offer('target'));
    f.failUpdates(new Error('unavailable'));
    const first = f.w.skhCall.accept();
    f.deny();
    await first;
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.incoming(), 'target');
    f.w.skhCall.accept();
    assert.equal(f.requests.length, 2);
    f.change(f.offer('target'), 'ended');
    f.grant();
});

test('decline failure is reported and leaves the incoming call retryable', async () => {
    const f = fixture('?callId=target&callAction=decline');
    f.failUpdates(new Error('permission-denied'));
    f.ring(f.offer('target'));
    f.flush();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.incoming(), 'target');
    assert.ok(f.logs.some(message => message.includes('Imeshindwa kukataa simu.')));
    assert.ok(f.logs.some(message => message.includes('permission-denied')));
    f.failUpdates(null);
    await f.w.skhCall.decline();
    assert.equal(f.incoming(), undefined);
    assert.deepEqual(f.patches, [{ id: 'target', state: 'declined' }]);
});

test('a pending decline releases the local call at expiry and does not affect the next call', async () => {
    const f = fixture();
    f.ring(f.offer('first'));
    f.holdUpdates();
    const declining = f.w.skhCall.decline();
    f.flush(46_000);
    assert.equal(f.incoming(), undefined);
    f.ring(f.offer('next'));
    assert.equal(f.incoming(), 'next');
    assert.equal(f.release(), 1);
    await declining;
    assert.equal(f.incoming(), 'next');
    assert.deepEqual(f.patches, [{ id: 'first', state: 'declined' }]);
});

test('a pending decline cannot also start an answer', async () => {
    const f = fixture();
    f.ring(f.offer('target'));
    f.holdUpdates();
    const declining = f.w.skhCall.decline();
    f.w.skhCall.accept();
    assert.equal(f.requests.length, 0);
    assert.equal(f.release(), 1);
    await declining;
});

test('ring expiry while a decline write is in flight does not add a second terminal write', async () => {
    const f = fixture();
    f.ring(f.offer('target'));
    f.holdUpdates();
    const declining = f.w.skhCall.decline();
    f.flush(46000); // the 45-second ring timer fires while the declined write is pending
    assert.equal(f.release(), 1);
    await declining;
    assert.equal(f.incoming(), undefined);
    assert.deepEqual(f.patches, [{ id: 'target', state: 'declined' }]);
});

test('decline rejected after the ring window does not enqueue a competing terminal write', async () => {
    const f = fixture();
    f.ring(f.offer('target'));
    f.holdUpdates();
    const declining = f.w.skhCall.decline();
    f.flush(46000);
    assert.equal(f.release(new Error('unavailable')), 1);
    await declining;
    assert.equal(f.incoming(), undefined);
    assert.deepEqual(f.patches, []);
    assert.ok(!f.logs.some(message => message.includes('Imeshindwa kukataa simu.')), 'no retry toast once the ring window is over');
});
