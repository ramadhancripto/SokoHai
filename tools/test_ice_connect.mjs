#!/usr/bin/env node
/* tools/test_ice_connect.mjs — [RTC-NAT 2026-12-03]
 *
 * Focused regression suite for the shared ICE layer (js/app/104-ice-connect.js)
 * and for the wiring of the two existing engines (105-calls.js, 125-live-video.js).
 *
 * What it proves (local, deterministic, no network):
 *   • ICE configuration precedence and validation (env-injected, legacy, meta, default)
 *   • TURN entries without credentials are refused unless explicitly allowed
 *   • 'relay' policy without a TURN server is downgraded instead of black-holing calls
 *   • diagnostics never print a credential
 *   • the monitor NEVER reports "connected" while RTP is not flowing
 *   • disconnected → ICE restart → recovered / exhausted → explicit failure
 *   • re-offer / re-answer negotiation helpers
 *   • 125-live-video.js and 105-calls.js are wired to the shared layer, and both
 *     HTML entry points load it BEFORE them
 *   • tools/gen_ice_env.mjs refuses to write TURN config without credentials
 *
 * What it does NOT prove: that a real TURN relay is reachable, or that two devices
 * on different networks can connect. See docs/rtc/TURN-AND-NAT-VERIFICATION.md.
 *
 * Run: node tools/test_ice_connect.mjs
 */
import fs from 'fs';
import vm from 'vm';
import path from 'path';
import os from 'os';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
    if (cond) { pass++; console.log('  ✅ ' + name); }
    else { fail++; console.log('  ❌ ' + name + (extra ? '  → ' + extra : '')); }
};
const SRC = fs.readFileSync(path.join(ROOT, 'js/app/104-ice-connect.js'), 'utf8');

/* Load the module into a fresh sandbox. `win` becomes the module's `window`. */
function load(win) {
    const sandbox = { console, Promise, Date, Number, Array, Object, String, JSON, isFinite, setTimeout, clearTimeout, setInterval, clearInterval };
    sandbox.window = win;
    sandbox.globalThis = sandbox;
    if (!win.location) win.location = { hostname: '127.0.0.1' };
    vm.createContext(sandbox);
    vm.runInContext(SRC, sandbox, { filename: '104-ice-connect.js' });
    return sandbox.window.skhRtc;
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/* Fake RTCPeerConnection whose stats are scripted. */
function fakePc(opts = {}) {
    const pc = {
        connectionState: 'new',
        iceConnectionState: 'new',
        receiveBytes: 0,
        sentPackets: 0,
        getStatsCalls: 0,
        async getStats() {
            this.getStatsCalls++;
            const rows = [];
            if (this.receiveBytes > 0) rows.push({ type: 'inbound-rtp', kind: 'audio', packetsReceived: this.receiveBytes, bytesReceived: this.receiveBytes * 100 });
            if (this.sentPackets > 0) rows.push({ type: 'outbound-rtp', kind: 'video', packetsSent: this.sentPackets, bytesSent: this.sentPackets * 120 });
            return new Map(rows.map((r, i) => [String(i), r]));
        },
        restartIce() { this.restarted = (this.restarted || 0) + 1; },
        close() { this.connectionState = 'closed'; }
    };
    if (opts.noStats) delete pc.getStats;
    return pc;
}
function fire(pc, cs, ice) {
    if (cs) pc.connectionState = cs;
    if (ice) pc.iceConnectionState = ice;
    if (pc.onconnectionstatechange) pc.onconnectionstatechange();
    if (pc.oniceconnectionstatechange) pc.oniceconnectionstatechange();
}

(async () => {
    /* ------------------------------------------------ 1. ICE CONFIGURATION */
    console.log('\n[1] ICE configuration precedence + validation');

    let rtc = load({ location: { hostname: '127.0.0.1' } });
    ok('localhost default = no external STUN (offline-safe)', JSON.stringify(rtc.iceServers()) === '[]', JSON.stringify(rtc.iceServers()));

    rtc = load({ location: { hostname: 'sokohai.example.com' } });
    const pub = rtc.iceServers();
    ok('public host default = Google STUN', pub.length === 2 && /^stun:/.test(pub[0].urls), JSON.stringify(pub));

    rtc = load({ location: { hostname: 'sokohai.example.com' }, SKH_RTC_DEFAULT_STUN: 'never' });
    ok('SKH_RTC_DEFAULT_STUN=never disables the default STUN', rtc.iceServers().length === 0);

    // env-generated config wins over everything
    rtc = load({
        location: { hostname: '127.0.0.1' },
        SKH_ICE_CONFIG: { iceServers: [{ urls: 'turn:turn.example.com:3478', username: 'u1', credential: 'c1' }] },
        SKH_ICE: [{ urls: 'stun:legacy.example.com:19302' }],
        SKH_CALL_ICE: [{ urls: 'stun:calls.example.com:19302' }]
    });
    let cfg = rtc.config();
    ok('SKH_ICE_CONFIG beats legacy SKH_ICE / SKH_CALL_ICE', cfg.iceServers.length === 1 && /^turn:/.test(cfg.iceServers[0].urls), JSON.stringify(cfg.iceServers));
    ok('credentials pass through untouched', cfg.iceServers[0].username === 'u1' && cfg.iceServers[0].credential === 'c1');

    // legacy live path
    rtc = load({ location: { hostname: 'x.example.com' }, SKH_ICE: [{ urls: 'stun:legacy.example.com:19302' }] });
    ok('legacy window.SKH_ICE still honoured', rtc.iceServers()[0].urls === 'stun:legacy.example.com:19302');

    // legacy meta tag
    rtc = load({
        location: { hostname: 'x.example.com' },
        document: { querySelector: (sel) => sel === 'meta[name="skh-ice"]' ? { content: JSON.stringify([{ urls: 'stun:meta.example.com:19302' }]) } : null }
    });
    ok('<meta name="skh-ice"> still honoured', rtc.iceServers()[0].urls === 'stun:meta.example.com:19302');

    // legacy calls path
    rtc = load({ location: { hostname: 'x.example.com' }, SKH_CALL_ICE: [{ urls: 'stun:calls.example.com:19302' }] });
    ok('legacy window.SKH_CALL_ICE still honoured', rtc.iceServers()[0].urls === 'stun:calls.example.com:19302');

    // validation
    rtc = load({
        location: { hostname: 'x.example.com' },
        SKH_ICE_CONFIG: {
            iceServers: [
                { urls: 'turn:turn.example.com:3478' },                 // no credentials → dropped
                { urls: 'http://not-an-ice-url' },                      // bad scheme → dropped
                { urls: 'stun:ok.example.com:19302', extra: 'strip me' }, // unknown field → stripped
                { urls: 'turns:secure.example.com:5349', username: 'u', credential: 'c' }
            ]
        }
    });
    cfg = rtc.config();
    ok('TURN without credentials is dropped by default', !cfg.iceServers.some(s => String(s.urls) === 'turn:turn.example.com:3478'), JSON.stringify(cfg.iceServers));
    ok('non-ICE scheme is dropped', !cfg.iceServers.some(s => /not-an-ice-url/.test(String(s.urls))));
    ok('unknown fields are stripped from servers', !('extra' in (cfg.iceServers.find(s => /ok\.example\.com/.test(String(s.urls))) || {})));
    ok('authenticated TURN (turns:) is kept', cfg.iceServers.some(s => /^turns:/.test(String(s.urls))));

    rtc = load({ location: { hostname: 'x' }, SKH_ICE_CONFIG: { iceServers: [{ urls: 'turn:t.example.com:3478' }] } });
    ok('anonymous TURN allowed only when asked', rtc.iceServers({ allowAnonymousTurn: true }).length === 1 && rtc.iceServers().length === 0);
    ok('an unusable explicit config does not silently become Google STUN', rtc.iceServers().length === 0, JSON.stringify(rtc.iceServers()));
    rtc = load({ location: { hostname: 'x' }, SKH_ICE: [] });
    ok('an empty legacy array counts as "no config" (default policy applies)', rtc.iceServers().length === 2, JSON.stringify(rtc.iceServers()));

    // transport policy safety
    rtc = load({ location: { hostname: 'x' }, SKH_ICE_CONFIG: { iceServers: [{ urls: 'stun:s.example.com:19302' }], iceTransportPolicy: 'relay' } });
    ok("policy 'relay' without TURN is downgraded to 'all'", rtc.config().iceTransportPolicy === 'all', rtc.config().iceTransportPolicy);
    rtc = load({ location: { hostname: 'x' }, SKH_ICE_CONFIG: { iceServers: [{ urls: 'turn:t.example.com:3478', username: 'u', credential: 'c' }], iceTransportPolicy: 'relay' } });
    ok("policy 'relay' kept when a TURN server exists", rtc.config().iceTransportPolicy === 'relay');

    // diagnostics must not leak the credential
    rtc = load({ location: { hostname: 'x' }, SKH_ICE_CONFIG: { iceServers: [{ urls: 'turn:turn.example.com:3478', username: 'myuser', credential: 'SUPER-SECRET-VALUE' }] } });
    const desc = rtc.describe();
    ok('describe() reports TURN + cross-network capability', desc.turnUrls === 1 && desc.crossNetworkCapable === true, JSON.stringify(desc));
    ok('describe() never contains the credential', !JSON.stringify(desc).includes('SUPER-SECRET-VALUE'), JSON.stringify(desc));
    ok('describe() does not leak the username either', !JSON.stringify(desc).includes('myuser'));

    /* --------------------------------------------------- 2. MEDIA PROBE */
    console.log('\n[2] Media probe (getStats)');
    rtc = load({ location: { hostname: 'x' } });
    let pc = fakePc(); pc.receiveBytes = 0;
    let r1 = await rtc.probeMedia(pc, { mode: 'recv' });
    ok('no inbound RTP → ok:false', r1.ok === false, JSON.stringify(r1));
    pc.receiveBytes = 12;
    r1 = await rtc.probeMedia(pc, { mode: 'recv' });
    ok('inbound RTP → ok:true', r1.ok === true && r1.inbound === 12, JSON.stringify(r1));
    pc.sentPackets = 5;
    let r2 = await rtc.probeMedia(pc, { mode: 'send' });
    ok("mode 'send' reads outbound-rtp", r2.ok === true && r2.outbound === 5, JSON.stringify(r2));
    const plain = { a: { type: 'inbound-rtp', kind: 'video', packetsReceived: 3, bytesReceived: 900 } };
    ok('plain-object stats reports are supported', (await rtc.probeMedia({ getStats: async () => plain }, {})).ok === true);
    ok('missing getStats → ok:false, no throw', (await rtc.probeMedia({}, {})).ok === false);

    /* --------------------------------------- 3. "CONNECTED" NEEDS MEDIA */
    console.log('\n[3] The monitor never reports "connected" without media');
    rtc = load({ location: { hostname: 'x' } });
    pc = fakePc(); pc.receiveBytes = 0;
    const states = [];
    let mon = rtc.createMonitor(pc, {
        mediaReadyTimeoutMs: 60, statsIntervalMs: 10, maxRestarts: 0,
        onState: (s, i) => states.push(s + (i && i.reason ? ':' + i.reason : ''))
    });
    fire(pc, 'connected', 'connected');
    await sleep(160);
    ok('connectionState connected + zero RTP → NOT connected', !states.includes('connected'), states.join(','));
    ok('… it ends in failed:no-media', states.includes('failed:no-media'), states.join(','));
    ok('… and the UI state was never reported as connected', mon.state() === 'failed', mon.state());

    pc = fakePc(); pc.receiveBytes = 40;
    const states2 = [];
    mon = rtc.createMonitor(pc, { mediaReadyTimeoutMs: 500, statsIntervalMs: 10, onState: (s) => states2.push(s) });
    fire(pc, 'connected', 'connected');
    await sleep(80);
    ok('media flowing → connected', mon.state() === 'connected' && mon.mediaVerified() === true, states2.join(','));
    ok("'verifying-media' is emitted before 'connected'", states2.indexOf('verifying-media') !== -1 && states2.indexOf('connected') > states2.indexOf('verifying-media'), states2.join(','));
    mon.stop();

    /* ------------------------------------------- 4. DISCONNECT / RESTART */
    console.log('\n[4] Disconnected → ICE restart → recovery / exhaustion');
    pc = fakePc(); pc.receiveBytes = 30;
    const seen = [];
    let restartsAsked = 0;
    mon = rtc.createMonitor(pc, {
        disconnectGraceMs: 30, restartBackoffMs: 10, statsIntervalMs: 10,
        mediaReadyTimeoutMs: 400, maxRestarts: 2,
        onState: (s, i) => seen.push(s),
        onRestart: (attempt, reason) => { restartsAsked++; lastReason = reason; return true; }
    });
    let lastReason = '';
    fire(pc, 'connected', 'connected');
    await sleep(60);
    ok('connected with media first', mon.state() === 'connected');
    fire(pc, 'disconnected', 'disconnected');
    ok("disconnected → 'reconnecting' immediately", mon.state() === 'reconnecting', mon.state());
    await sleep(60);
    ok('grace elapsed → exactly one ICE restart requested', restartsAsked === 1 && lastReason === 'disconnected', 'asked=' + restartsAsked + ' reason=' + lastReason);
    fire(pc, 'connected', 'connected');
    await sleep(40);
    ok('after the restart, media again → connected', mon.state() === 'connected', mon.state());
    ok('restart counter is 1', mon.restarts() === 1, String(mon.restarts()));
    mon.stop();

    // exhaustion path: connection keeps failing
    pc = fakePc(); pc.receiveBytes = 0;
    const seen2 = [];
    let asked2 = 0;
    mon = rtc.createMonitor(pc, {
        maxRestarts: 2, mediaReadyTimeoutMs: 40, statsIntervalMs: 10, restartBackoffMs: 10, disconnectGraceMs: 20,
        onState: (s, i) => seen2.push(s + (i && i.reason ? ':' + i.reason : '')),
        onRestart: () => { asked2++; return true; }
    });
    fire(pc, 'connected', 'connected');
    await sleep(400);
    ok('keeps retrying while restarts remain', asked2 === 2, 'asked=' + asked2);
    ok('gives up with failed:no-media after the budget', mon.state() === 'failed' && seen2.some(s => s === 'failed:no-media'), seen2.join(','));
    ok('stop() ends timers (state becomes closed)', (mon.stop(), mon.state() === 'closed'));

    // onRestart returns false (callee side cannot restart) → no silent hang
    pc = fakePc(); pc.receiveBytes = 0;
    const seen3 = [];
    mon = rtc.createMonitor(pc, {
        maxRestarts: 1, mediaReadyTimeoutMs: 30, statsIntervalMs: 10, restartBackoffMs: 10,
        onState: (s, i) => seen3.push(s + (i && i.reason ? ':' + i.reason : '')),
        onRestart: () => false
    });
    fire(pc, 'failed', 'failed');
    await sleep(120);
    ok("restart refused → explicit 'failed', never a stuck 'connecting'", mon.state() === 'failed' && seen3.filter(s => s.startsWith('failed')).length >= 1, seen3.join(','));
    mon.stop();

    /* ------------------------------------------------ 5. NEGOTIATION */
    console.log('\n[5] Re-offer / re-answer helpers');
    rtc = load({ location: { hostname: 'x' } });
    ok('answer applied only while holding a local offer', rtc.shouldApplyAnswer('have-local-offer', 'SDP1', { sdp: 'SDP2' }) === true);
    ok('replayed answer ignored', rtc.shouldApplyAnswer('have-local-offer', 'SDP2', { sdp: 'SDP2' }) === false);
    ok('answer ignored in stable state', rtc.shouldApplyAnswer('stable', 'SDP1', { sdp: 'SDP2' }) === false);
    ok('re-offer applied in stable state', rtc.shouldApplyReoffer('stable', 'SDP1', { sdp: 'SDP2' }) === true);
    ok('replayed offer ignored', rtc.shouldApplyReoffer('stable', 'SDP2', { sdp: 'SDP2' }) === false);
    ok('offer ignored mid-negotiation', rtc.shouldApplyReoffer('have-local-offer', 'SDP1', { sdp: 'SDP2' }) === false);

    /* ---------------------------------------------------- 6. WIRING */
    console.log('\n[6] Both existing engines use the shared layer (no duplicate engine)');
    const calls = fs.readFileSync(path.join(ROOT, 'js/app/105-calls.js'), 'utf8');
    const live = fs.readFileSync(path.join(ROOT, 'js/app/125-live-video.js'), 'utf8');
    ok('105-calls.js builds its RTCConfiguration from skhRtc', /skhRtc\.config\(\)/.test(calls));
    ok('105-calls.js uses the shared media-truth monitor', /skhRtc\.createMonitor/.test(calls));
    ok('105-calls.js still exposes its original API', /window\.skhChatCall\s*=/.test(calls) && /window\.skhCall\s*=\s*\{/.test(calls));
    ok('105-calls.js has no hardcoded TURN credentials', !/credential\s*:\s*['"][^'"]{4,}/.test(calls));
    ok('125-live-video.js builds its RTCConfiguration from skhRtc', /skhRtc\.config\(\)/.test(live));
    ok('125-live-video.js uses the shared monitor', /skhRtc\.createMonitor/.test(live));
    ok('125-live-video.js keeps the provider abstraction', /MeshRtcProvider/.test(live) && /SfuRtcProvider/.test(live));
    ok('125-live-video.js keeps the legacy ICE escape hatch (window.skhLiveIceConfig)', /window\.skhLiveIceConfig\s*=\s*iceConfig/.test(live));
    ok('no third WebRTC engine was introduced', !fs.existsSync(path.join(ROOT, 'js/app/104-ice-engine.js')));
    ok('caller ICE restart re-offers through the existing signalling doc',
        /createOffer\(\{\s*iceRestart:\s*true\s*\}\)/.test(calls) && /transport\.update\(patch\)/.test(calls));
    ok('callee answers a re-offer in place (no new call document)',
        /shouldApplyReoffer/.test(calls) && /var reAnswer = await S\.pc\.createAnswer\(\)/.test(calls));
    ok('ICE restart is caller-initiated only (the callee answers)',
        /if \(S\.call\.role !== 'caller'\) return false;/.test(calls));
    ok('live host ICE restart re-offers to the viewer doc',
        /createOffer\(\{ iceRestart: true \}\)/.test(live) && /updateDoc\(this\.rtcDoc\(vid\), \{ offer:/.test(live));
    ok('live viewer applies a host re-offer', /isReoffer/.test(live));

    for (const page of ['index.html', 'html/21-scripts.html']) {
        const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
        // match <script src=...> tags only: the file names also appear in comments
        const tag = (f) => html.search(new RegExp('<script[^>]+src="js/app/' + f.replace('.', '\\.') + ''));
        const iIce = tag('104-ice-connect.js');
        const iCalls = tag('105-calls.js');
        const iLive = tag('125-live-video.js');
        ok(page + ' loads 104-ice-connect.js', iIce !== -1);
        ok(page + ' loads it before 105-calls.js', iIce !== -1 && iIce < iCalls, iIce + ' vs ' + iCalls);
        ok(page + ' loads it before 125-live-video.js', iIce !== -1 && iIce < iLive, iIce + ' vs ' + iLive);
    }

    /* ---------------------------------------------- 7. ENV GENERATOR */
    console.log('\n[7] tools/gen_ice_env.mjs (credentials never committed)');
    const gen = path.join(ROOT, 'tools/gen_ice_env.mjs');
    const tmp = path.join(os.tmpdir(), 'skh-ice-' + Date.now() + '.js');
    let refused = null;
    try {
        execFileSync('node', [gen, '--out', tmp], { env: { ...process.env, SKH_TURN_URLS: 'turn:t.example.com:3478', SKH_TURN_USERNAME: '', SKH_TURN_CREDENTIAL: '' }, stdio: 'pipe' });
    } catch (e) { refused = e.status; }
    ok('refuses TURN urls without credentials (exit 1)', refused === 1, String(refused));
    ok('… and writes nothing in that case', !fs.existsSync(tmp));

    const out = execFileSync('node', [gen, '--out', tmp], {
        env: { ...process.env, SKH_TURN_URLS: 'turn:t.example.com:3478,turns:t.example.com:5349', SKH_TURN_USERNAME: 'u', SKH_TURN_CREDENTIAL: 'C0NDIDENTIAL' },
        encoding: 'utf8'
    });
    ok('generates the env file', fs.existsSync(tmp));
    ok('generated file contains the TURN urls', /turn:t\.example\.com:3478/.test(fs.readFileSync(tmp, 'utf8')));
    ok('stdout summary never prints the credential', !out.includes('C0NDIDENTIAL'));
    ok('file mode is 0600', (fs.statSync(tmp).mode & 0o777) === 0o600, (fs.statSync(tmp).mode & 0o777).toString(8));
    try { fs.unlinkSync(tmp); } catch (e) {}

    const gi = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
    ok('.gitignore excludes js/app/104-ice.env.js', /js\/app\/104-ice\.env\.js/.test(gi));

    console.log(`\nRTC/ICE: ${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e && e.stack || e); process.exit(2); });
