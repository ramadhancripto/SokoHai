import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

// Evaluate the whole call engine; only the DOM, clock, auth, signalling and media are fixtures.
const source = fs.readFileSync(new URL('../js/app/105-calls.js', import.meta.url), 'utf8');
const now = Date.parse('2026-12-21T12:00:00Z');
function fixture(search = '', initialUid = 'callee') {
    let clock = now, resolveMedia;
    class Clock extends Date {
        constructor(...args) { super(...(args.length ? args : [clock])); }
        static now() { return clock; }
    }
    const elements = new Map(), events = new Map(), lobbies = [], calls = new Map();
    const timers = new Map(), patches = [], requests = [];
    let nextTimer = 0, pcCount = 0;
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
        updateDoc: async (ref, patch) => { patches.push({ id: ref.id, state: patch.state }); },
        onSnapshot(ref, next, error) {
            if (ref.id) calls.set(ref.id, next);
            else lobbies.push({ uid: ref.uid, next, error });
            return () => { if (ref.id) calls.delete(ref.id); };
        }
    };
    const w = vm.createContext({ document, skh, Date: Clock, URLSearchParams, location: { search },
        CustomEvent: class {}, dispatchEvent() {}, console: { log() {}, warn() {} },
        setTimeout(fn, delay) { timers.set(++nextTimer, { fn, at: clock + delay }); return nextTimer; },
        clearTimeout: id => timers.delete(id), setInterval() {}, clearInterval() {},
        navigator: { mediaDevices: { getUserMedia: c => { requests.push(c); return new Promise(r => { resolveMedia = r; }); } } },
        RTCPeerConnection: class { constructor() { pcCount++; throw new Error('stale answer reached WebRTC'); } }
    });
    w.window = w;
    vm.runInContext(source, w);
    const offer = (id, to = 'callee', age = 0) => ({ id, to, from: 'caller', fromName: 'Caller',
        offer: { type: 'offer', sdp: 'fixture' }, kind: 'audio', state: 'ringing', createdAt: new Date(clock - age).toISOString() });
    return { w, lobbies, patches, requests, offer, pcs: () => pcCount,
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
        grant() { const track = { stopped: false, stop() { this.stopped = true; } }; resolveMedia({ getTracks: () => [track] }); return track; }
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
