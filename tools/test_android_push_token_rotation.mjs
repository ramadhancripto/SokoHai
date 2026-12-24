import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

/* FCM token lifecycle of the hybrid Android app (js/app/126-push.js driven through the SokoHaiNative bridge):
 * token rotation while the WebView is open, cold start (session already signed in / sign-in after load),
 * and WebView initialisation order. Pure node:vm; no network, no Firebase. */
const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const flush = async (rounds = 4) => { for (let i = 0; i < rounds; i++) await new Promise(resolve => setImmediate(resolve)); };

function harness({ uid = 'buyer', nativeToken = 'device-token', permission = 'granted', storage = new Map(), autoReply = true } = {}) {
    let listener;
    const pending = [];
    const calls = [];
    const docEvents = {};
    const timers = new Map();
    let nextTimer = 0;
    const window = {
        skh: {
            currentUser: uid ? { uid } : null,
            wrapCallable: name => data => {
                calls.push({ name, data, uid: window.skh.currentUser?.uid });
                return Promise.resolve({ data: {} });
            },
        },
        SokoHaiNative: {
            addEventListener(_, callback) { listener = callback; },
            postMessage(raw) {
                const msg = JSON.parse(raw);
                pending.push(msg);
                if (!autoReply) return;
                if (msg.type === 'hello') listener({ data: JSON.stringify({ type: 'hello', id: msg.id, permission }) });
                else if (msg.type === 'push:token') listener({ data: JSON.stringify({ type: 'push:token', id: msg.id, permission, token: permission === 'granted' ? nativeToken : null }) });
            },
        },
    };
    runInNewContext(source('js/app/126-push.js'), {
        window, location: { search: '' }, URLSearchParams, console,
        document: { addEventListener(name, callback) { docEvents[name] = callback; } },
        setTimeout(fn, delay) { const id = ++nextTimer; timers.set(id, { fn, delay }); return id; },
        clearTimeout(id) { timers.delete(id); },
        localStorage: {
            getItem: key => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, String(value)),
            removeItem: key => storage.delete(key),
        },
    });
    const autoTimers = () => [...timers.values()].filter(t => t.delay === 2500);
    return {
        window, pending, calls, storage, timers, autoTimers,
        receive: message => listener({ data: JSON.stringify(message) }),
        authReady: user => docEvents['skh:auth-ready']({ detail: { user } }),
        async fireAutoRegister() {
            const armed = autoTimers();
            assert.equal(armed.length, 1, 'exactly one auto-register timer is armed');
            armed[0].fn();
            await flush();
        },
    };
}

test('cold start with a signed-in session re-registers the native token after the 2.5 s grace period', async () => {
    const h = harness();
    assert.equal(h.autoTimers().length, 1);
    assert.deepEqual(h.calls, []);
    await h.fireAutoRegister();
    assert.deepEqual(h.pending.map(m => m.type), ['hello', 'push:token']);
    assert.equal(h.calls.length, 1);
    assert.equal(h.calls[0].name, 'pushRegisterToken');
    assert.deepEqual({ ...h.calls[0].data }, { token: 'device-token', platform: 'android', ua: 'SokoHai Android app' });
    assert.equal(h.storage.get('skh_push_token'), 'device-token');
    assert.equal(h.storage.get('skh_push_native_uid'), 'buyer');
});

test('cold start re-registers even when the token saved by an earlier session is stale (rotated while killed)', async () => {
    const storage = new Map([['skh_push_token', 'old-token'], ['skh_push_native_uid', 'buyer']]);
    const h = harness({ storage, nativeToken: 'rotated-while-killed' });
    await h.fireAutoRegister();
    assert.equal(h.calls.length, 1);
    assert.equal(h.calls[0].data.token, 'rotated-while-killed');
    assert.equal(h.storage.get('skh_push_token'), 'rotated-while-killed');
});

test('cold start without a session waits for skh:auth-ready, then registers for that account only', async () => {
    const h = harness({ uid: null });
    assert.equal(h.autoTimers().length, 0);
    h.authReady(null); // signed-out auth-ready must not arm registration
    assert.equal(h.autoTimers().length, 0);
    h.window.skh.currentUser = { uid: 'seller' };
    h.authReady(h.window.skh.currentUser);
    assert.equal(h.autoTimers().length, 1);
    await h.fireAutoRegister();
    assert.equal(h.calls.length, 1);
    assert.equal(h.calls[0].uid, 'seller');
    assert.equal(h.storage.get('skh_push_native_uid'), 'seller');
});

test('a second auth-ready inside the grace period replaces the first timer (one registration, not two)', async () => {
    const h = harness({ uid: null });
    h.window.skh.currentUser = { uid: 'buyer' };
    h.authReady(h.window.skh.currentUser);
    const first = h.autoTimers();
    h.authReady(h.window.skh.currentUser);
    const second = h.autoTimers();
    assert.equal(first.length, 1);
    assert.equal(second.length, 1);
    assert.notEqual(first[0], second[0]);
    await h.fireAutoRegister();
    assert.equal(h.calls.length, 1);
});

test('account switch during the grace period skips registration (no token attached to the new account)', async () => {
    const h = harness();
    h.window.skh.currentUser = { uid: 'seller' };
    await h.fireAutoRegister();
    assert.deepEqual(h.pending, []);
    assert.deepEqual(h.calls, []);
});

test('cold start does not register when the user disabled native push for this account', async () => {
    const storage = new Map([['skh_push_native_disabled_buyer', '1']]);
    const h = harness({ storage });
    await h.fireAutoRegister();
    assert.deepEqual(h.pending, []);
    assert.deepEqual(h.calls, []);
});

test('cold start without notification permission neither requests permission nor registers', async () => {
    const h = harness({ permission: 'default' });
    await h.fireAutoRegister();
    assert.deepEqual(h.pending.map(m => m.type), ['hello']);
    assert.deepEqual(h.calls, []);
});

test('cold start tolerates a native layer that never answers hello (WebView bridge not ready)', async () => {
    const h = harness({ autoReply: false });
    await h.fireAutoRegister();
    assert.deepEqual(h.pending.map(m => m.type), ['hello']);
    const helloTimeout = [...h.timers.values()].find(t => t.delay === 5000);
    assert.ok(helloTimeout, 'hello request has a 5 s timeout');
    helloTimeout.fn();
    await flush();
    assert.deepEqual(h.calls, []);
});

test('rotation while the WebView is open re-registers only once this account holds a native token', async () => {
    const h = harness();
    h.receive({ type: 'push:token', rotated: true, token: 'rotated-1' });
    await flush();
    assert.deepEqual(h.calls, [], 'nothing saved yet: rotation waits for the grace-period registration');
    await h.fireAutoRegister();
    assert.equal(h.calls.length, 1);
    h.receive({ type: 'push:token', rotated: true, token: 'rotated-2' });
    await flush();
    assert.equal(h.calls.length, 2);
    assert.equal(h.calls[1].name, 'pushRegisterToken');
    assert.equal(h.calls[1].data.token, 'rotated-2');
    assert.equal(h.calls[1].data.platform, 'android');
    assert.equal(h.storage.get('skh_push_token'), 'rotated-2');
});

test('rotation is ignored when the saved native token belongs to a different account', async () => {
    const storage = new Map([['skh_push_token', 'seller-token'], ['skh_push_native_uid', 'seller']]);
    const h = harness({ storage });
    h.receive({ type: 'push:token', rotated: true, token: 'rotated' });
    await flush();
    assert.deepEqual(h.calls, []);
    assert.equal(h.storage.get('skh_push_token'), 'seller-token');
});

test('rotation without a token, or while signed out, never calls the server', async () => {
    const storage = new Map([['skh_push_token', 'buyer-token'], ['skh_push_native_uid', 'buyer']]);
    const h = harness({ storage });
    h.receive({ type: 'push:token', rotated: true, token: null });
    h.receive({ type: 'push:token', rotated: true });
    await flush();
    assert.deepEqual(h.calls, []);
    h.window.skh.currentUser = null;
    h.receive({ type: 'push:token', rotated: true, token: 'rotated' });
    await flush();
    assert.deepEqual(h.calls, []);
});

test('two rotations during an in-flight registration are serialised and the newest token is stored last', async () => {
    const storage = new Map([['skh_push_token', 'buyer-token'], ['skh_push_native_uid', 'buyer']]);
    const settle = [];
    const h = harness({ storage });
    h.window.skh.wrapCallable = name => data => new Promise(resolve => settle.push(() => { h.calls.push({ name, data }); resolve({ data: {} }); }));
    h.receive({ type: 'push:token', rotated: true, token: 'rotated-1' });
    h.receive({ type: 'push:token', rotated: true, token: 'rotated-2' });
    await flush();
    assert.equal(settle.length, 1, 'second registration waits for the first');
    settle.shift()();
    await flush();
    assert.equal(settle.length, 1);
    settle.shift()();
    await flush();
    assert.deepEqual(h.calls.map(c => c.data.token), ['rotated-1', 'rotated-2']);
    assert.equal(h.storage.get('skh_push_token'), 'rotated-2');
});

test('logout unregisters the native token, keeps auto-registration allowed, and later rotation is ignored', async () => {
    const storage = new Map([['skh_push_token', 'buyer-token'], ['skh_push_native_uid', 'buyer']]);
    const h = harness({ storage });
    await h.window.skhPushOnLogout();
    await flush();
    assert.equal(h.calls.length, 1);
    assert.equal(h.calls[0].name, 'pushUnregisterToken');
    assert.equal(h.calls[0].data.token, 'buyer-token');
    assert.equal(h.storage.has('skh_push_token'), false);
    assert.equal(h.storage.has('skh_push_native_disabled_buyer'), false, 'logout is not an explicit opt-out');
    h.window.skh.currentUser = null;
    h.receive({ type: 'push:token', rotated: true, token: 'rotated' });
    await flush();
    assert.equal(h.calls.length, 1);
});

test('a page without SokoHaiNative (ordinary browser) never arms native auto-registration', () => {
    const window = { skh: { currentUser: { uid: 'buyer' } } };
    const delays = [];
    runInNewContext(source('js/app/126-push.js'), {
        window, location: { search: '' }, URLSearchParams, console,
        document: { addEventListener() {} },
        setTimeout(fn, delay) { delays.push(delay); return 1; }, clearTimeout() {},
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    });
    assert.equal(window.skhNative, null);
    assert.equal(delays.includes(2500), false);
});
