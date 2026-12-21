import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

const source = fs.readFileSync(new URL('../js/app/105-calls.js', import.meta.url), 'utf8');
const start = source.indexOf('    var AUDIO_ROUTES =');
const end = source.indexOf('    /* Call history:', start);
assert.ok(start >= 0 && end > start);
const routeSource = source.slice(start, end);
const options = ['auto', 'speaker', 'earpiece', 'bluetooth'];
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };

function fixture(ask) {
    const S = { call: { id: 'a' }, nativeActive: true };
    const video = { volume: 1 };
    const label = { textContent: '' };
    const button = { nextElementSibling: label, setAttribute() {} };
    const notices = [];
    const window = { skhNative: ask ? { ask } : null };
    const toggle = vm.runInNewContext(routeSource + '\ntoggleSpeaker;', {
        S, window, ui: id => id === 'skhCallRemote' ? video : button,
        toast: text => notices.push(text)
    });
    return { S, video, label, notices, toggle };
}

test('native route changes only after positive reply and includes available Bluetooth', async () => {
    const selections = [];
    const f = fixture(async (type, expected, request) => {
        assert.equal(type, 'call:audio-route');
        assert.equal(type, expected);
        if (!request) return { options };
        selections.push(request.route);
        return { accepted: true };
    });
    for (let index = 0; index < options.length; index++) await f.toggle();
    assert.deepEqual(selections, ['speaker', 'earpiece', 'bluetooth', 'auto']);
    assert.equal(f.S.audioRoute, 'auto');
    assert.equal(f.video.volume, 1);
});

test('rejected route leaves the prior preference unchanged', async () => {
    const f = fixture(async (_type, _expected, request) => request ? { accepted: false } : { options });
    f.S.audioRoute = 'speaker';
    await f.toggle();
    assert.equal(f.S.audioRoute, 'speaker');
    assert.equal(f.notices.length, 1);
});

test('late route reply cannot alter the replacement call or request', async () => {
    const reply = deferred(), queries = deferred();
    const f = fixture(async (_type, _expected, request) => {
        if (!request) return { options };
        queries.resolve();
        return reply.promise;
    });
    const pending = f.toggle();
    await queries.promise;
    f.S.call = { id: 'b' };
    f.S.audioRoutePending = { replacement: true };
    reply.resolve({ accepted: true });
    await pending;
    assert.equal(f.S.audioRoute, undefined);
    assert.equal(f.S.audioRoutePending.replacement, true);
    assert.deepEqual(f.notices, []);
});

test('browser control changes level without claiming speaker selection', async () => {
    const f = fixture();
    await f.toggle();
    assert.equal(f.video.volume, 0.55);
    assert.equal(f.label.textContent, 'Sauti: chini');
    await f.toggle();
    assert.equal(f.video.volume, 1);
    assert.equal(f.S.audioRoute, undefined);
});
