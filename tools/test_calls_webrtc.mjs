/* =====================================================================
   test_calls_webrtc.mjs — simu halisi (WebRTC) kati ya "vifaa" viwili.

   Tabo MBILI za kivinjari kimoja (BroadcastChannel signalling), kamera na
   kipaza sauti vya uongo (fake devices) vya Chromium. Hii inathibitisha
   kwamba injini ya simu inaunganisha watu wawili kikweli — sio UI pekee.

   Matumizi:  source /home/user/pw.sh && node tools/test_calls_webrtc.mjs
   ===================================================================== */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { networkInterfaces } from 'node:os';
import { localSdk } from './e2e-emulator/sdk.cjs';

const BASE = process.env.SKH_URL || 'http://localhost:8080/';
const PROJECT = 'demo-sokohai';
const EMULATORS = { FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8085' };
const SDK_URL = /^https:\/\/www\.gstatic\.com\/firebasejs\/10\.8\.1\/firebase-[\w-]+\.js$/;

function isolatedSdk() {
  if (process.env.SKH_E2E_OFFLINE !== '1' || process.env.GCLOUD_PROJECT !== PROJECT ||
      !['http://localhost:5055/', 'http://127.0.0.1:5055/'].includes(BASE) ||
      Object.entries(EMULATORS).some(([key, value]) => process.env[key] !== value)) {
    throw new Error('Emulator calls require the offline demo project and canonical loopback endpoints');
  }
  return localSdk();
}

async function isolateContext(ctx, sdk) {
  // Permit real UDP only between addresses assigned to this machine. Do not
  // hand Chromium a remote candidate or a STUN/TURN server from test state.
  const addresses = Object.values(networkInterfaces()).flat().map(({ address }) => address);
  await ctx.addInitScript(addresses => {
    const local = new Set(addresses);
    const NativePeer = window.RTCPeerConnection;
    const safeCandidate = line => {
      const fields = line.trim().split(/\s+/);
      return fields[2]?.toLowerCase() === 'udp' && local.has(fields[4]) && fields[6] === 'typ' && fields[7] === 'host';
    };
    const checkConfig = config => {
      if (config?.iceServers?.length || config?.iceTransportPolicy === 'relay') {
        throw new Error('Isolated app call forbids external ICE servers');
      }
      return config;
    };
    let peer;
    let rejected = 0;
    window.__skhTestMedia = async () => {
      if (!peer) return null;
      const stats = await peer.getStats();
      const pairs = [...stats.values()].filter(s => s.type === 'transport' && s.selectedCandidatePairId)
        .map(s => stats.get(s.selectedCandidatePairId)).filter(Boolean);
      return {
        ice: peer.iceConnectionState, connection: peer.connectionState, signaling: peer.signalingState,
        rejected,
        candidateTypes: [...stats.values()].filter(s => /^(local|remote)-candidate$/.test(s.type))
          .map(s => [s.type, s.candidateType, s.protocol]),
        pairs: pairs.map(pair => {
          const localCandidate = stats.get(pair.localCandidateId), remoteCandidate = stats.get(pair.remoteCandidateId);
          return { state: pair.state, nominated: pair.nominated,
            local: localCandidate?.candidateType, remote: remoteCandidate?.candidateType,
            protocol: localCandidate?.protocol, sameMachine: local.has(localCandidate?.address) && local.has(remoteCandidate?.address) };
        }),
        receivers: peer.getReceivers().map(({ track }) => ({ kind: track?.kind, state: track?.readyState })),
        rtp: [...stats.values()].filter(s => /^(inbound|outbound)-rtp$/.test(s.type)).map(s => ({
          id: s.id, type: s.type, kind: s.kind, packets: s.packetsReceived ?? s.packetsSent,
          bytes: s.bytesReceived ?? s.bytesSent
        }))
      };
    };
    window.RTCPeerConnection = class extends NativePeer {
      constructor(config) { super(checkConfig(config)); peer = this; rejected = 0; }
      setConfiguration(config) { return super.setConfiguration(checkConfig(config)); }
      addIceCandidate(candidate) {
        if (candidate?.candidate && !safeCandidate(candidate.candidate)) {
          rejected++;
          return Promise.reject(new Error('Isolated app call rejected a nonlocal ICE candidate'));
        }
        return super.addIceCandidate(candidate);
      }
      setRemoteDescription(description) {
        if (description?.sdp?.split(/\r?\n/).some(line => line.startsWith('a=candidate:') && !safeCandidate(line))) {
          rejected++;
          return Promise.reject(new Error('Isolated app call rejected a nonlocal SDP candidate'));
        }
        return super.setRemoteDescription(description);
      }
    };
  }, addresses);
  await ctx.route(/^https?:\/\//, route => {
    const url = new URL(route.request().url());
    if (SDK_URL.test(url.href)) {
      return route.fulfill({ contentType: 'application/javascript', body: readFileSync(join(sdk, basename(url.pathname))) });
    }
    if (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname) &&
        ['5055', '8085', '9099', '9199'].includes(url.port)) return route.continue();
    return route.abort();
  });
}

async function verifyBrowserEmulators(page) {
  await page.waitForFunction(() => window.skh?.auth && window.skh?.emulator, null, { timeout: 60000 });
  const isolated = await page.evaluate(project => {
    const { fApp, auth, emulator } = window.skh;
    const loopback = host => ['localhost', '127.0.0.1'].includes(host);
    return fApp?.options?.projectId === project && emulator.projectId === project &&
      auth.emulatorConfig?.protocol === 'http' && loopback(auth.emulatorConfig.host) &&
      Number(auth.emulatorConfig.port) === 9099 && loopback(emulator.firestore?.host) &&
      Number(emulator.firestore.port) === 8085;
  }, PROJECT);
  if (!isolated) throw new Error('Browser did not attach to the expected demo emulators');
}

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✅ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (extra ? '  → ' + extra : '')); }
}

const SEED = (uid, partner, partnerName, myName) => {
  if (!(window.skh.currentUser && window.skh.currentUser.uid === uid)) window.skh.currentUser = { uid, email: uid + '@example.test', displayName: myName };
  window.skh.currentUserData = Object.assign({}, window.skh.currentUserData || {}, { displayName: myName, role: 'seller' });
  window.__authResolved = true;
  window.skh.chatCore = Object.assign(window.skh.chatCore || {}, {
    convId: 'c_' + uid, partnerUid: partner, partnerName,
    conv: { id: 'c_' + uid, participants: [uid, partner] }, msgs: []
  });
  const cw = document.getElementById('chatWith'); if (cw) cw.textContent = partnerName;
  const m = document.getElementById('chatModal'); if (m) m.style.display = 'flex';
  const l = document.getElementById('chatListModal'); if (l) l.style.display = 'none';
};

/* [MASTER L-04 2026-11-27] The app now has a real backend (emulator) wherever this test runs, so the call engine
   picks its Firestore transport (js/app/105-calls.js createTransportBase). A FAKE uid seeded into skh.currentUser
   then has no auth token and every write to calls/{id} is refused by the rules — the engine correctly gives up.
   When the Auth emulator is available each "device" is therefore a REAL signed-in user in its own browser context
   and the call is signalled through Firestore + rules (the production path). Without emulators the old
   single-context BroadcastChannel mode is kept. */
const AUTH_EMU = process.env.FIREBASE_AUTH_EMULATOR_HOST || '';
const REAL = !!AUTH_EMU;
const sdk = REAL ? isolatedSdk() : null;
const PW = 'Siri-' + Date.now().toString(36) + '-9';
async function realUser(tag, displayName) {
  const email = tag + '-' + Date.now().toString(36) + '@example.test';
  const r = await fetch(`http://${AUTH_EMU}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PW, returnSecureToken: true }) });
  if (!r.ok) throw new Error(`Disposable Auth signup failed: ${r.status}`);
  const { localId, idToken } = await r.json();
  if (!localId || !idToken) throw new Error('Disposable Auth signup did not return an identity');
  const profile = await fetch(`http://${AUTH_EMU}/identitytoolkit.googleapis.com/v1/accounts:update?key=demo`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000), headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ idToken, displayName })
  });
  if (!profile.ok || (await profile.json()).displayName !== displayName) {
    throw new Error(`Disposable Auth display name was not saved: ${profile.status}`);
  }
  return { uid: localId, email };
}
async function boot(ctx, uid, partner, partnerName, myName, email) {
  const p = await ctx.newPage();
  if (email) {
    await p.goto(BASE, { waitUntil: 'domcontentloaded' });
    await verifyBrowserEmulators(p);
    await p.evaluate(async ([e, pw, expectedUid, expectedName]) => {
      const result = await window.skh.signInWithEmailAndPassword(window.skh.auth, e, pw);
      if (result.user.uid !== expectedUid || result.user.displayName !== expectedName) {
        throw new Error('Unexpected signed-in emulator identity');
      }
    }, [email, PW, uid, myName]);
  }
  p.on('pageerror', e => console.log('[pageerror]', uid, e.message.slice(0, 140)));
  await p.goto(BASE, { waitUntil: 'domcontentloaded' });
  if (email) {
    await verifyBrowserEmulators(p);
    await p.waitForFunction(expected => window.skh.auth.currentUser?.uid === expected && window.skh.currentUser?.uid === expected, uid, { timeout: 30000 });
  } else await p.waitForTimeout(6500);
  const w = p.locator('#welcomeModal .welcome-cta');
  if (await w.isVisible()) {
    await w.click({ timeout: 3000 });
    await w.waitFor({ state: 'hidden', timeout: 3000 });
    console.log('  welcome: visible CTA dismissed onboarding');
  } else {
    console.log('  welcome: onboarding not visible; no click');
  }
  await p.waitForTimeout(800);
  await p.evaluate(`(${SEED.toString()})(${JSON.stringify(uid)}, ${JSON.stringify(partner)}, ${JSON.stringify(partnerName)}, ${JSON.stringify(myName)})`);
  await p.waitForTimeout(600);
  return p;
}

async function waitState(page, want, ms = 25000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const s = await page.evaluate(() => (window.skhCall ? window.skhCall.state() : null));
    if (s && s.state === want) return s;
    await page.waitForTimeout(400);
  }
  return await page.evaluate(() => (window.skhCall ? window.skhCall.state() : null));
}

const b = await chromium.launch({
  args: [
    '--no-sandbox',
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
    ...(REAL ? ['--proxy-server=http://127.0.0.1:1', '--disable-features=WebRtcHideLocalIpsWithMdns'] : [])
  ]
});
try {
const ctxOptions = { viewport: { width: 1280, height: 900 }, permissions: ['microphone', 'camera'], ...(REAL ? { serviceWorkers: 'block' } : {}) };
const ctx = await b.newContext(ctxOptions);
const ctxB = REAL ? await b.newContext(ctxOptions) : ctx;
if (REAL) await Promise.all([isolateContext(ctx, sdk), isolateContext(ctxB, sdk)]);
const callerName = 'Duka la Kariakoo', calleeName = 'Amina Mwikwabe';
const UA = REAL ? await realUser('calla', callerName) : { uid: 'userA' };
const UB = REAL ? await realUser('callb', calleeName) : { uid: 'userB' };

console.log('\n[1] Vifaa viwili: A (mwigizaji) na B (mpokeaji)');
const A = await boot(ctx, UA.uid, UB.uid, calleeName, callerName, UA.email);
const B = await boot(ctxB, UB.uid, UA.uid, callerName, calleeName, UB.email);
console.log('  transport: ' + (REAL ? 'firestore (real users, emulator rules)' : 'local BroadcastChannel'));

await A.bringToFront();
console.log('\n[2] A anapiga SIMU YA VIDEO');
await A.evaluate(() => window.skhChatCall('video'));
await A.waitForTimeout(2500);

const incVisible = await B.evaluate(() => {
  const el = document.getElementById('skhCallIncoming');
  return !!el && !el.hidden;
});
ok('B anaona simu inayoingia', incVisible);
const incName = await B.evaluate(() => (document.getElementById('skhCiName') || {}).textContent || '');
ok('jina la mpigaji linaonekana kwa B', incName.trim() === callerName, incName);

await B.screenshot({ path: 'audit-shots/call-incoming-desktop.png' });

const ovA = await A.evaluate(() => {
  const el = document.getElementById('skhCallOverlay');
  return { hidden: el.hidden, video: el.classList.contains('is-video') };
});
ok('A anaona skrini ya simu (video)', ovA.hidden === false && ovA.video === true, JSON.stringify(ovA));

console.log('\n[3] B anakubali');
await B.bringToFront();
await B.evaluate(() => window.skhCall.accept());

const sA = await waitState(A, 'connected');
const sB = await waitState(B, 'connected');
ok('A ameunganishwa (connected)', sA && sA.state === 'connected', JSON.stringify(sA));
ok('B ameunganishwa (connected)', sB && sB.state === 'connected', JSON.stringify(sB));

const media = async (page) => page.evaluate(() => {
  const rv = document.getElementById('skhCallRemote');
  const lv = document.getElementById('skhCallLocal');
  return {
    remoteVideo: rv ? [rv.videoWidth, rv.videoHeight] : null,
    localVideo: lv ? [lv.videoWidth, lv.videoHeight] : null,
    hasRemoteClass: document.getElementById('skhCallOverlay').classList.contains('has-remote-video'),
    status: (document.getElementById('skhCallStatus') || {}).textContent
  };
});
async function verifyMedia(label, kinds) {
  if (!REAL) return;
  const sample = () => Promise.all([A, B].map(page => page.evaluate(() => window.__skhTestMedia())));
  const before = await sample();
  await A.waitForTimeout(2000);
  const after = await sample();
  const endpoints = after.map((current, i) => {
    if (!current) return null;
    const previous = new Map((before[i]?.rtp || []).map(row => [row.id, row]));
    const deltas = current.rtp.flatMap(row => {
      const old = previous.get(row.id);
      return old ? [{ type: row.type, kind: row.kind, packets: row.packets - old.packets, bytes: row.bytes - old.bytes }] : [];
    });
    const { rtp, ...state } = current;
    return { ...state, deltas };
  });
  ok(label + ': same-machine UDP host pairs and bidirectional RTP', endpoints.every(s =>
    s && ['connected', 'completed'].includes(s.ice) && s.pairs.length > 0 &&
    s.pairs.every(p => p.state === 'succeeded' && p.nominated && p.local === 'host' && p.remote === 'host' && p.protocol === 'udp' && p.sameMachine) &&
    kinds.every(kind => s.receivers.some(t => t.kind === kind && t.state === 'live') &&
      ['inbound-rtp', 'outbound-rtp'].every(type => s.deltas.some(r => r.type === type && r.kind === kind && r.packets > 0 && r.bytes > 0)))),
    JSON.stringify(endpoints));
  console.log('  media evidence ' + label + ': ' + JSON.stringify(endpoints));
}
const mA = await media(A), mB = await media(B);
ok('A anapokea video halisi ya B', mA.remoteVideo && mA.remoteVideo[0] > 0, JSON.stringify(mA.remoteVideo));
ok('B anapokea video halisi ya A', mB.remoteVideo && mB.remoteVideo[0] > 0, JSON.stringify(mB.remoteVideo));
ok('video ya mbali inaonekana (full screen)', mA.hasRemoteClass && mB.hasRemoteClass);
ok('muda wa simu unahesabiwa', /^\d+:\d\d$/.test(String(mA.status || '')), mA.status);
if (REAL) {
  const names = await Promise.all([A, B].map(page => page.locator('#skhCallName').textContent()));
  ok('both active overlays name the other authenticated participant', names[0]?.trim() === calleeName && names[1]?.trim() === callerName, JSON.stringify(names));
  ok('both endpoints agree on call identity and opposite roles', !!sA?.call?.id && sA.call.id === sB?.call?.id &&
    [sA.call, sB.call].every(c => c.from === UA.uid && c.to === UB.uid) && sA.call.role === 'caller' && sB.call.role === 'callee');
}

await verifyMedia('desktop video', ['audio', 'video']);
await A.waitForTimeout(2200);
if (REAL) {
  const seconds = text => /^\d+:\d{2}$/.test(text || '') ? text.split(':').reduce((m, s) => +m * 60 + +s) : NaN;
  const later = await Promise.all([A, B].map(media));
  ok('elapsed time advances on both connected overlays', later.every((sample, i) => seconds(sample.status) > seconds([mA, mB][i].status)),
    JSON.stringify([[mA.status, mB.status], later.map(s => s.status)]));
}
await A.bringToFront();
await A.screenshot({ path: 'audit-shots/call-video-desktop.png' });
await B.bringToFront();
await B.screenshot({ path: 'audit-shots/call-video-receiver.png' });

console.log('\n[4] Mkrofoni: kuzima na kuwasha');
await A.evaluate(() => document.getElementById('skhCallMic').click());
const micOff = await A.evaluate(() => document.getElementById('skhCallMic').classList.contains('is-off'));
ok('mkrofoni unazimika', micOff === true);
await A.evaluate(() => document.getElementById('skhCallMic').click());

console.log('\n[5] Kukata simu');
await A.evaluate(() => window.skhCall.hangup('ended'));
const stA = await waitState(A, 'idle', 8000);
const stB = await waitState(B, 'idle', 8000);
ok('A amemaliza simu (hakuna media inayoendelea)', stA && stA.state === 'idle', JSON.stringify(stA));
ok('B amepokea kukatwa', stB && stB.state === 'idle', JSON.stringify(stB));
const camReleased = await A.evaluate(() => {
  const rv = document.getElementById('skhCallRemote');
  return !rv || !rv.srcObject;
});
ok('kamera/mic zimeachiliwa', camReleased === true);

console.log('\n[6] Simu YA SAUTI (bila video)');
await A.evaluate(() => window.skhChatCall('audio'));
await A.waitForTimeout(2200);
const inc2 = await B.evaluate(() => !document.getElementById('skhCallIncoming').hidden);
ok('B anaona simu ya sauti inayoingia', inc2);
const kindB = await B.evaluate(() => (document.getElementById('skhCiKind') || {}).textContent || '');
ok('B anaona aina ya simu (sauti)', /sauti/i.test(kindB), kindB);
await B.evaluate(() => window.skhCall.accept());
const s2A = await waitState(A, 'connected');
ok('simu ya sauti inaunganishwa', s2A && s2A.state === 'connected', JSON.stringify(s2A));
const audioOnly = await A.evaluate(() => {
  const ov = document.getElementById('skhCallOverlay');
  return { video: ov.classList.contains('is-video'), badge: (document.getElementById('skhCallBadge') || {}).textContent };
});
ok('skrini ya sauti haina video (avatar pekee)', audioOnly.video === false && /Sauti/.test(audioOnly.badge || ''), JSON.stringify(audioOnly));
await verifyMedia('desktop audio', ['audio']);
await A.screenshot({ path: 'audit-shots/call-audio-desktop.png' });

await A.evaluate(() => window.skhCall.hangup('ended'));
await A.waitForTimeout(1200);

console.log('\n[7] Kukataa simu');
await A.evaluate(() => window.skhChatCall('audio'));
await A.waitForTimeout(2000);
await B.evaluate(() => window.skhCall.decline());
const decA = await waitState(A, 'idle', 8000);
ok('A anaona simu imekataliwa/imefungwa', decA && decA.state === 'idle', JSON.stringify(decA));

console.log('\n[8] Simu kwenye SIMU (390x844) — picha ya uthibitisho');
await A.setViewportSize({ width: 390, height: 844 });
await B.setViewportSize({ width: 390, height: 844 });
await A.evaluate(() => window.skhChatCall('video'));
await A.waitForTimeout(2400);
await B.screenshot({ path: 'audit-shots/call-incoming-mobile.png' });
await B.evaluate(() => window.skhCall.accept());
const sM = await waitState(A, 'connected');
const sM2 = await waitState(B, 'connected');
ok('simu ya video inaunganishwa kwenye simu', !!sM && sM.state === 'connected' && !!sM2 && sM2.state === 'connected',
   JSON.stringify([sM, sM2]));
await verifyMedia('mobile viewport video', ['audio', 'video']);
await A.waitForTimeout(1500);
await A.screenshot({ path: 'audit-shots/call-video-mobile.png' });
const ctrlFits = await A.evaluate(() => {
  const c = document.querySelector('.skh-call-ctrl');
  if (!c) return null;
  const r = c.getBoundingClientRect();
  const btns = [...c.querySelectorAll('.skh-call-btn')].filter(b => b.getBoundingClientRect().width > 0);
  return { overflow: c.scrollWidth > c.clientWidth + 1, inside: btns.every(x => x.getBoundingClientRect().right <= innerWidth + 1), n: btns.length };
});
ok('vitufe vya simu vinaingia kwenye skrini ya simu', ctrlFits && !ctrlFits.overflow && ctrlFits.inside, JSON.stringify(ctrlFits));
await A.evaluate(() => window.skhCall.hangup('ended'));
await A.waitForTimeout(800);

console.log('\nCALLS (WebRTC): ' + pass + '/' + (pass + fail) + ' passed');
process.exitCode = fail ? 1 : 0;
} finally {
  await b.close();
}
