import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const read = name => readFileSync(new URL(`../js/app/${name}`, import.meta.url), 'utf8');
const section = (source, start, end) => {
    const from = source.indexOf(start);
    const to = source.indexOf(end, from + start.length);
    assert.ok(from >= 0 && to > from, `source boundaries: ${start}`);
    return source.slice(from, to);
};
const browser = await chromium.launch({ args: ['--proxy-server=http://127.0.0.1:1'] });
const context = await browser.newContext({ serviceWorkers: 'block', offline: true });
try {
    const page = await context.newPage();
    await page.setContent('<button id="voiceBtn">Voice</button><input id="spCodeInputPay">');
    await page.evaluate(() => {
        window.alert = () => {};
        window.skh = { currentUser: { uid: 'seller' }, chatCore: { convId: 'original' } };
        window.myUid = () => skh.currentUser.uid;
        window.T = (_, text) => text;
    });
    const voice = section(read('34-chat-core.js'), '    let voiceSession = null;', '    /* ============================================================\n       PHASE 10');
    await page.addScriptTag({ content: voice });
    const back = section(read('34-chat-core.js'), '    window.skhChatBackToList = function () {', '    // [CHAT UI v1.0');
    await page.addScriptTag({ content: `let chatOpenSeq = 0;\nconst isDesktopChat = () => false;\n${back}` });
    const voiceResults = await page.evaluate(async () => {
        let grants = 0, stopped = 0, upload, attached = 0, lastMime;
        const stream = { getTracks: () => [{ stop: () => stopped++ }] };
        Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia() {
            grants++;
            return new Promise(resolve => { window.grant = () => resolve(stream); });
        } }, configurable: true });
        window.MediaRecorder = class {
            mimeType = 'audio/ogg'; state = 'inactive';
            start() { this.state = 'recording'; }
            stop() {
                this.state = 'inactive';
                this.ondataavailable({ data: new Blob(['voice']) });
                window.finishing = this.onstop();
            }
        };
        window.skhUploadFromFile = blob => {
            lastMime = blob.type;
            return new Promise(resolve => { upload = () => resolve({ data: { secure_url: 'https://fixture.invalid/voice' } }); });
        };
        window.skhChatAttachMedia = async () => { attached++; };
        const pending = window.toggleVoiceRecord();
        await window.toggleVoiceRecord();
        window.dispatchEvent(new Event('pagehide'));
        window.grant();
        await pending;
        const late = { grants, stopped, attached };
        const recording = window.toggleVoiceRecord();
        window.grant();
        await recording;
        await window.toggleVoiceRecord();
        const stoppedBeforeUpload = stopped;
        skh.chatCore = { convId: 'different' };
        upload();
        await window.finishing;
        const wrongChatAttachments = attached;
        const sameChat = window.toggleVoiceRecord();
        window.grant();
        await sameChat;
        await window.toggleVoiceRecord();
        upload();
        await window.finishing;
        window.MediaRecorder = class { constructor() { throw new Error('unsupported'); } };
        const broken = window.toggleVoiceRecord();
        window.grant();
        await broken;
        return { late, stoppedBeforeUpload, wrongChatAttachments, attached, lastMime, stopped };
    });
    assert.deepEqual(voiceResults, { late: { grants: 1, stopped: 1, attached: 0 }, stoppedBeforeUpload: 2, wrongChatAttachments: 0, attached: 1, lastMime: 'audio/ogg', stopped: 4 });
    console.log('PASS voice: single permission request, late grant cleanup, immediate track release, no cross-chat attachment, correct MIME, failed-recorder cleanup');

    const transitions = await page.evaluate(async () => {
        let stopped = 0, attached = 0, inboxOpened = 0, uploads = 0, finishUpload;
        Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
            async getUserMedia() { return { getTracks: () => [{ stop: () => stopped++ }] }; }
        } });
        window.skhUploadFromFile = () => {
            uploads++;
            return new Promise(resolve => { finishUpload = () => resolve({ data: { secure_url: 'https://fixture.invalid/voice' } }); });
        };
        window.skhChatAttachMedia = async () => { attached++; };
        window.MediaRecorder = class {
            state = 'inactive';
            start() { this.state = 'recording'; }
            stop() {
                this.state = 'inactive';
                this.ondataavailable({ data: new Blob(['voice']) });
                window.finishing = this.onstop();
            }
        };
        skh.chatCore = { convId: 'shared' };
        await window.toggleVoiceRecord();
        await window.toggleVoiceRecord();
        skh.currentUser = { uid: 'switched' };
        document.dispatchEvent(new Event('skh:auth-ready'));
        finishUpload();
        await window.finishing;
        const afterAccountChange = { attached, uploads, stopped };
        window.MediaRecorder = class {
            state = 'inactive';
            start() { this.state = 'recording'; }
            stop() { throw new Error('fixture recorder stop failure'); }
        };
        window.skhChatOpenInbox = () => { inboxOpened++; };
        await window.toggleVoiceRecord();
        window.skhChatBackToList();
        const afterNavigation = { attached, uploads, stopped, inboxOpened, core: skh.chatCore };
        skh.currentUser = { uid: 'seller' };
        return { afterAccountChange, afterNavigation };
    });
    assert.deepEqual(transitions.afterAccountChange, { attached: 0, uploads: 1, stopped: 1 });
    console.log('PASS voice: account switch during upload does not attach to the shared conversation');
    assert.deepEqual(transitions.afterNavigation, { attached: 0, uploads: 1, stopped: 2, inboxOpened: 1, core: null });
    console.log('PASS voice: thrown recorder stop still releases tracks and returns to the inbox');

    const track = read('25-tracking-hub.js').replace(/^import .*;$/m, '');
    await page.addScriptTag({ content: track });
    const tracking = await page.evaluate(async () => {
        const cleared = [], writes = [], watches = [], geocodes = [];
        Object.defineProperty(navigator, 'geolocation', { value: {
            watchPosition(fn) { watches.push(fn); return watches.length - 1; },
            clearWatch(id) { cleared.push(id); }
        } });
        skh.doc = (_, c, id) => c + '/' + id;
        skh.updateDoc = async (path, data) => { writes.push([path, data.driverLat]); };
        skh.getAddressName = () => new Promise(resolve => geocodes.push(resolve));
        const pos = latitude => ({ coords: { latitude, longitude: 39 }, timestamp: 1000 });
        window.shareMyLocation('old');
        const old = watches[0](pos(1));
        window.shareMyLocation('new');
        geocodes.shift()('late');
        await old;
        const earlier = watches[1](pos(2));
        const later = watches[1](pos(3));
        geocodes.pop()('newer'); await later;
        geocodes.pop()('older'); await earlier;
        const switched = watches[1](pos(4));
        skh.currentUser = { uid: 'other' };
        document.dispatchEvent(new Event('skh:auth-ready'));
        geocodes.pop()('old account'); await switched;
        return { cleared, writes };
    });
    assert.deepEqual(tracking, { cleared: [0, 1], writes: [['ride_requests/new', 3]] });
    console.log('PASS tracking: watch ID 0 cleared, replaced and old-account results dropped, newest position wins');

    const qr = section(read('17-hub.js'), 'let stopActiveQrScan = null;', '// Tumia thamani iliyosomwa');
    await page.addScriptTag({ content: qr });
    const qrResults = await page.evaluate(async () => {
        let requests = 0, stopped = 0, manual = 0;
        window.toggleSokoPayTab = () => {};
        window.alert = () => manual++;
        window.BarcodeDetector = undefined;
        Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia() {
            requests++;
            return new Promise(resolve => { window.grantQr = () => resolve({ getTracks: () => [{ stop: () => stopped++ }] }); });
        } } });
        await window.spScanQr();
        const missing = { requests, manual, focused: document.activeElement.id };
        window.BarcodeDetector = class {};
        const scan = window.spScanQr();
        await Promise.resolve();
        window.dispatchEvent(new Event('pagehide'));
        window.grantQr();
        await scan;
        return { missing, requests, stopped, video: !!document.querySelector('video') };
    });
    assert.deepEqual(qrResults, { missing: { requests: 0, manual: 1, focused: 'spCodeInputPay' }, requests: 1, stopped: 1, video: false });
    console.log('PASS QR: unsupported detector focuses manual input without camera, canceled scan releases late stream');

    const share = section(read('34-chat-core.js'), '    window.skhChatShareMsg =', '    // ---------- Menyu ya ujumbe');
    await page.addScriptTag({ content: `
        const getMsg = async () => ({ text: 'private fixture', media: 'https://fixture.invalid/attachment' });
        const mediaUrlOf = m => m.media;
        ${share}` });
    const sharing = await page.evaluate(async () => {
        const copies = [], toasts = [], modes = [];
        window.skhToast = (_, severity) => toasts.push(severity);
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => copies.push(text) } });
        for (const name of ['AbortError', 'NotAllowedError']) {
            Object.defineProperty(navigator, 'share', { configurable: true, value: async () => {
                modes.push(name);
                throw new DOMException('fixture', name);
            } });
            await window.skhChatShareMsg('fixture');
        }
        const beforeFallback = { copies: copies.slice(), toasts: toasts.slice() };
        Object.defineProperty(navigator, 'share', { value: undefined });
        await window.skhChatShareMsg('fixture');
        return { beforeFallback, copies, toasts, modes };
    });
    assert.deepEqual(sharing, {
        beforeFallback: { copies: [], toasts: ['error'] },
        copies: ['private fixture https://fixture.invalid/attachment'],
        toasts: ['error', 'success'], modes: ['AbortError', 'NotAllowedError']
    });
    console.log('PASS sharing: cancel and rejection never copy private content; unsupported Web Share retains the explicit fallback');
} finally { await browser.close(); }
