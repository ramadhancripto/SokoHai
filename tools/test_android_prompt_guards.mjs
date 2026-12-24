import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext, createContext, runInContext } from 'node:vm';

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('rotated FCM token is persisted and reused by the WebView bridge', () => {
    const service = source('native-app/src/main/java/com/sokohai/app/native/notifications/SokoHaiFirebaseMessagingService.kt');
    const bridge = source('native-app/src/main/java/com/sokohai/app/native/ui/web/SokoHaiWebBridge.kt');
    assert.match(service, /putString\("latest_fcm_token", token\)\.apply\(\)/);
    assert.match(bridge, /getString\("latest_fcm_token", null\)/);
    assert.ok(bridge.indexOf('if (!savedToken.isNullOrBlank())') < bridge.indexOf('FirebaseMessaging.getInstance().token'));
});

test('location renders at startup and does not request GPS until an explicit action', () => {
    let requests = 0;
    const events = {};
    const label = {
        removeAttribute() {}, setAttribute() {}, getAttribute() {},
        addEventListener(name, callback) { events[name] = callback; }, classList: { toggle() {} },
    };
    const ctx = createContext({
        window: { skh: {} },
        document: { readyState: 'complete', getElementById: id => id === 'userLocationStatus' ? label : null },
        navigator: { geolocation: { getCurrentPosition() { requests++; } } },
        localStorage: { getItem: () => null }, setTimeout: () => 1, clearTimeout() {},
    });
    runInContext(source('shared/location-core.js'), ctx);
    runInContext(source('js/app/84-location-fast.js').replace(/^import .*;$/m, ''), ctx);
    ctx.window.requestUserLocation();
    assert.equal(requests, 0);
    assert.equal(label.textContent, 'Chagua eneo');
    events.click();
    assert.equal(requests, 1);
});

test('native sign-in checks permission without requesting it; explicit enable can ask', async () => {
    let listener;
    const sent = [];
    const timers = new Map();
    let nextTimer = 0;
    const window = {
        skh: { currentUser: { uid: 'fixture' } },
        SokoHaiNative: {
            addEventListener(_, callback) { listener = callback; },
            postMessage(raw) {
                const { type } = JSON.parse(raw);
                sent.push(type);
                const reply = type === 'hello' ? { type, permission: 'default' }
                    : { type: 'push:permission', permission: 'denied' };
                listener({ data: JSON.stringify(reply) });
            },
        },
    };
    runInNewContext(source('js/app/126-push.js'), {
        window, document: { addEventListener() {} }, location: { search: '' }, URLSearchParams,
        setTimeout(fn, delay) { const id = ++nextTimer; timers.set(id, { fn, delay }); return id; },
        clearTimeout(id) { timers.delete(id); }, console,
    });
    const timer = [...timers.values()].find(t => t.delay === 2500);
    assert.ok(timer);
    timer.fn();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(sent, ['hello']);
    await assert.rejects(window.skhPush.enable(), /Ruhusa ya arifa haikutolewa/);
    assert.deepEqual(sent, ['hello', 'hello', 'push:request-permission']);
});

function pushHarness() {
    let listener;
    const pending = [];
    const calls = [];
    const storage = new Map();
    const window = {
        skh: {
            currentUser: { uid: 'buyer' },
            wrapCallable: name => data => {
                calls.push({ name, data, uid: window.skh.currentUser.uid });
                return Promise.resolve({ data: {} });
            },
        },
        SokoHaiNative: {
            addEventListener(_, callback) { listener = callback; },
            postMessage(raw) { pending.push(JSON.parse(raw)); },
        },
    };
    runInNewContext(source('js/app/126-push.js'), {
        window, document: { addEventListener() {} }, location: { search: '' }, URLSearchParams,
        setTimeout: () => 1, clearTimeout() {}, console,
        localStorage: {
            getItem: key => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, value),
            removeItem: key => storage.delete(key),
        },
    });
    return { window, pending, calls, storage, receive: message => listener({ data: JSON.stringify(message) }) };
}

const flush = () => new Promise(resolve => setImmediate(resolve));

test('uncorrelated and rotated tokens cannot settle a native token request', async () => {
    const h = pushHarness();
    const enabling = h.window.skhPush.enable();
    h.receive({ type: 'hello', id: h.pending.shift().id, permission: 'granted' });
    await flush();
    const request = h.pending.shift();
    assert.equal(request.type, 'push:token');
    h.receive({ type: 'push:token', rotated: true, token: 'rotation' });
    h.receive({ type: 'push:token', id: 'an-old-request', token: 'late' });
    h.receive({ type: 'push:token', token: 'uncorrelated' });
    await flush();
    assert.deepEqual(h.calls, []);
    h.receive({ type: 'push:token', id: request.id, token: 'requested' });
    assert.equal(await enabling, true);
    assert.equal(h.calls[0].data.token, 'requested');
});

test('account switch during token retrieval prevents registration under the new account', async () => {
    const h = pushHarness();
    const enabling = h.window.skhPush.enable();
    h.receive({ type: 'hello', id: h.pending.shift().id, permission: 'granted' });
    await flush();
    const request = h.pending.shift();
    h.window.skh.currentUser = { uid: 'seller' };
    h.receive({ type: 'push:token', id: request.id, token: 'requested' });
    assert.equal(await enabling, false);
    assert.deepEqual(h.calls, []);
});

test('explicit native disable detaches only the current account and ignores token rotation', async () => {
    const h = pushHarness();
    h.storage.set('skh_push_token', 'stored');
    h.storage.set('skh_push_native_uid', 'buyer');
    await h.window.skhPush.disable();
    assert.equal(h.calls.length, 1);
    assert.equal(h.calls[0].name, 'pushUnregisterToken');
    assert.equal(h.calls[0].data.token, 'stored');
    assert.equal(h.storage.get('skh_push_native_disabled_buyer'), '1');
    assert.equal(h.storage.has('skh_push_token'), false);
    h.receive({ type: 'push:token', rotated: true, token: 'rotation' });
    await flush();
    assert.equal(h.calls.length, 1);
});
