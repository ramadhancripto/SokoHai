/* ==== js/app/105-calls.js ==== */
/* =====================================================================
   SokoHai — [CALLS 2026-11]  Simu za mtandao (sauti + video), WebRTC halisi.

   Kile kilichofanyika:
   • RTCPeerConnection halisi (getUserMedia → SDP offer/answer → ICE).
   • Vitufe vya kichwa cha chat (#chatAudioCallBtn / #chatVideoCallBtn)
     vinaita `window.skhChatCall('audio'|'video')`.
   • UI kamili: simu inayoingia (kubali/kataa), inaita, inaunganisha, muda,
     mkrofoni/kamera/spikaa/kata simu, dirisha dogo la kamera yako.

   Usafirishaji wa ishara (signalling) — TABAKA MBILI:
   1) `firestore` — hutumia `calls/{callId}` na `onSnapshot` (vifaa tofauti).
      Inahitaji Firestore rules kwa collection `calls` (mwongozo: README).
   2) `local` — BroadcastChannel (tabo mbili za kivinjari kimoja). Hutumika
      kwa majaribio na wakati Firestore haijaruhusu/kuwa tayari.

   UKWELI WA KIUFAHAMU (hakuna madai ya uongo):
   • Simu inaita tu ikiwa mwenzako YUPO ndani ya app (hakuna push/FCM ring).
   • STUN pekee hupita mitandao rahisi; mitandao ya simu (CGNAT) mara nyingi
     huhitaji TURN relay. Weka `window.SKH_CALL_ICE` kwa TURN yako.
   ===================================================================== */
(function () {
    'use strict';

    var DEFAULT_ICE = [
        { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }
    ];

    var S = {
        mode: 'local',          // 'firestore' | 'local'
        transport: null,
        pc: null,
        localStream: null,
        remoteStream: null,
        call: null,             // { id, from, to, kind, fromName, role }
        timer: null,
        startedAt: 0,
        ringing: null,          // audio context ya mlio
        busy: false,
        appliedRemote: 0,
        pendingRemote: [],
        monitor: null,          // [RTC-NAT] shared media-truth monitor (104-ice-connect.js)
        monitorState: 'new',
        mediaVerified: false,
        lastAnswerSdp: '',
        lastOfferSdp: '',
        lastRemoteOfferSdp: '',
        lobbyUnsub: null,
        lobbyBc: null,
        lobbyGeneration: 0,
        seenIncoming: Object.create(null),
        declinePending: false,
        callHistoryUnsub: null,
        callHistory: [],
        callStateUnsub: null,
        nativeActive: false,
        camFacing: 'user',
        state: 'idle'
    };

    /* ---------------------------------------------------------- 1. NSAIDIZI */
    function me() { try { return (skh.currentUser && skh.currentUser.uid) || ''; } catch (e) { return ''; } }
    function myName() {
        try {
            var u = skh.currentUser || {}, d = skh.currentUserData || {};
            return d.shopName || d.businessName || d.fullName || d.displayName
                || u.displayName || (u.email ? String(u.email).split('@')[0] : 'Mimi');
        } catch (e) { return 'Mimi'; }
    }
    function toast(msg, type, ms) {
        if (typeof window.sokohaiToast === 'function') { window.sokohaiToast(msg, type || 'info', ms || 3200); return; }
        try { console.log('[call]', msg); } catch (e) {}
    }
    function ico(name, size) {
        return (window.skhNavIcon ? window.skhNavIcon(name, size || 22) : '');
    }
    function initials(name) {
        var s = String(name || '').trim();
        if (!s) return '?';
        var p = s.split(/\s+/);
        return (p[0][0] + (p[1] ? p[1][0] : '')).toUpperCase();
    }
    function firestoreReady() {
        try {
            return !!(skh.db && me() && skh.doc && skh.setDoc && skh.updateDoc && skh.onSnapshot && skh.query && skh.where && skh.collection);
        } catch (e) { return false; }
    }

    /* ------------------------------------------------- 2. USAFIRISHAJI */
    // Kila transport inatoa: mode, ring(), update(), watchCall(), watchLobby(),
    // close().

    function makeFirestore(callId) {
        var ref = skh.doc(skh.db, 'calls', callId);
        return {
            mode: 'firestore',
            ref: ref,
            ring: function (payload) { return skh.setDoc(ref, payload); },
            update: function (patch) { return skh.updateDoc(ref, patch); },
            watchCall: function (cb) {
                return skh.onSnapshot(ref, function (snap) {
                    var d = snap && snap.data ? snap.data() : null;
                    if (d) cb(d);
                }, function (error) { console.warn('[SokoHai call signaling] listener failed', error && error.code); });
            },
            close: function () {}
        };
    }

    function makeLocal(callId) {
        var ch = new BroadcastChannel('skh-call-' + callId);
        var listeners = [];
        ch.onmessage = function (ev) {
            var d = ev && ev.data;
            if (!d || d.callId !== callId) return;
            listeners.forEach(function (fn) { try { fn(d.doc || null); } catch (e) {} });
        };
        // "Hifadhidata" ndogo ya ndani kwa hali ya simu (kwa dirisha hili).
        var store = {};
        return {
            mode: 'local',
            ring: function (payload) {
                store = payload;
                ch.postMessage({ callId: callId, doc: payload });
                return Promise.resolve();
            },
            update: function (patch) {
                Object.keys(patch).forEach(function (k) {
                    var v = patch[k];
                    // arrayUnion-like: tumia orodha
                    if (v && typeof v === 'object' && v.__localAppend) {
                        var arr = (store[k] || []).slice();
                        arr.push(v.value);
                        store[k] = arr;
                    } else {
                        store[k] = v;
                    }
                });
                ch.postMessage({ callId: callId, doc: Object.assign({}, store) });
                return Promise.resolve();
            },
            watchCall: function (cb) {
                listeners.push(cb);
                cb(store);
                return function () {
                    listeners = listeners.filter(function (f) { return f !== cb; });
                };
            },
            close: function () { try { ch.close(); } catch (e) {} }
        };
    }

    function createTransportBase(callId) {
        if (firestoreReady()) {
            try { return makeFirestore(callId); } catch (e) {}
        }
        return makeLocal(callId);
    }

    /* ------------------------------------------------------- 3. UI SHELL */
    function ensureUI() {
        if (document.getElementById('skhCallOverlay')) return;

        var ov = document.createElement('div');
        ov.id = 'skhCallOverlay';
        ov.hidden = true;
        ov.innerHTML =
            '<video id="skhCallRemote" playsinline autoplay></video>' +
            '<div class="skh-call-art">' +
              '<div class="skh-call-art-av" id="skhCallArtAv">?</div>' +
              '<div class="skh-call-art-name" id="skhCallArtName">Mawasiliano</div>' +
              '<div class="skh-call-art-state" id="skhCallArtState">Inaita…</div>' +
            '</div>' +
            '<div class="skh-call-top">' +
              '<div class="skh-call-top-t">' +
                '<b id="skhCallName">Mawasiliano</b>' +
                '<span id="skhCallStatus">Inaita…</span>' +
              '</div>' +
              '<span class="skh-call-badge" id="skhCallBadge">Sauti</span>' +
              '<button type="button" class="skh-call-iconbtn" id="skhCallMin" title="Ficha dirisha (simu inaendelea)" aria-label="Ficha">' +
                ico('eye-off', 18) +
              '</button>' +
            '</div>' +
            '<video id="skhCallLocal" playsinline autoplay muted></video>' +
            '<div class="skh-call-ctrl">' +
              '<div class="skh-call-btn-wrap"><button type="button" class="skh-call-btn" id="skhCallMic" aria-label="Mkrofoni">' + ico('mic', 24) + '</button><span class="skh-call-lbl">Mkrofoni</span></div>' +
              '<div class="skh-call-btn-wrap"><button type="button" class="skh-call-btn" id="skhCallCam" aria-label="Kamera">' + ico('video', 24) + '</button><span class="skh-call-lbl">Kamera</span></div>' +
              '<div class="skh-call-btn-wrap"><button type="button" class="skh-call-btn" id="skhCallFlip" aria-label="Geuza kamera">' + ico('refresh', 24) + '</button><span class="skh-call-lbl">Geuza</span></div>' +
              '<div class="skh-call-btn-wrap"><button type="button" class="skh-call-btn" id="skhCallSpk" aria-label="Spikaa">' + ico('speaker', 24) + '</button><span class="skh-call-lbl">Spikaa</span></div>' +
              '<div class="skh-call-btn-wrap"><button type="button" class="skh-call-btn hangup" id="skhCallEnd" aria-label="Kata simu">' +
                '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2.1z"/><line x1="3" y1="21" x2="21" y2="3"/></svg>' +
              '</button><span class="skh-call-lbl">Kata</span></div>' +
            '</div>';
        document.body.appendChild(ov);

        var inc = document.createElement('div');
        inc.id = 'skhCallIncoming';
        inc.hidden = true;
        inc.innerHTML =
            '<div class="skh-ci-av" id="skhCiAv">?</div>' +
            '<div class="skh-ci-name" id="skhCiName">Mawasiliano</div>' +
            '<div class="skh-ci-kind" id="skhCiKind">Simu ya sauti inayoingia…</div>' +
            '<div class="skh-ci-actions">' +
              '<button type="button" class="skh-ci-btn decline" id="skhCiDecline" aria-label="Kataa">' +
                '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2.1z"/><line x1="3" y1="21" x2="21" y2="3"/></svg>' +
                '<span class="skh-ci-lbl">Kataa</span></button>' +
              '<button type="button" class="skh-ci-btn accept" id="skhCiAccept" aria-label="Kubali">' +
                '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2.1z"/></svg>' +
                '<span class="skh-ci-lbl">Kubali</span></button>' +
            '</div>';
        document.body.appendChild(inc);

        // Vitufe
        on('skhCallEnd', function () { hangup('ended'); });
        on('skhCallMic', function () { toggleMic(); });
        on('skhCallCam', function () { toggleCam(); });
        on('skhCallFlip', function () { flipCam(); });
        on('skhCallSpk', function () { toggleSpeaker(); });
        on('skhCallMin', function () { document.getElementById('skhCallOverlay').hidden = true; });
        on('skhCiAccept', function () { acceptIncoming(); });
        on('skhCiDecline', function () { declineIncoming(); });
    }
    function on(id, fn) {
        var el = document.getElementById(id);
        if (el) el.addEventListener('click', fn);
    }

    function ui(el) { return document.getElementById(el); }
    function setAvatar(boxId, name, photo) {
        var el = ui(boxId);
        if (!el) return;
        if (photo) el.innerHTML = '<img src="' + String(photo).replace(/"/g, '&quot;') + '" alt="">';
        else el.textContent = initials(name);
    }
    /* [CALLS 2026-12-12] Android app: keep the call alive in the background (ongoing-call foreground service)
     * only while a call is actually in progress. No-op in normal browsers (window.skhNative is null). */
    var NATIVE_ACTIVE = { outgoing: 1, connecting: 1, connected: 1 };
    function nativeCallState(state) {
        var n = window.skhNative;
        if (!n) return;
        var active = !!(NATIVE_ACTIVE[state] && S.localStream);
        if (S.nativeActive === active) return;
        S.nativeActive = active;
        n.post({ type: 'call:state', state: active ? 'active' : 'ended', kind: (S.call && S.call.kind) === 'video' ? 'video' : 'audio' });
    }
    function setState(state, text) {
        S.state = state;
        nativeCallState(state);
        var st = ui('skhCallStatus'), ast = ui('skhCallArtState');
        if (st) st.textContent = text;
        if (ast) ast.textContent = text;
    }
    function showOverlay(kind) {
        ensureUI();
        var ov = ui('skhCallOverlay');
        ov.hidden = false;
        ov.classList.toggle('is-video', kind === 'video');
        var badge = ui('skhCallBadge');
        if (badge) badge.textContent = kind === 'video' ? 'Video' : 'Sauti';
        var cam = ui('skhCallCam'), flip = ui('skhCallFlip');
        [cam, flip].forEach(function (b) {
            var wrap = b ? b.closest('.skh-call-btn-wrap') : null;
            if (wrap) wrap.style.display = kind === 'video' ? '' : 'none';
        });
    }
    function hideOverlay() {
        var ov = ui('skhCallOverlay');
        if (ov) { ov.hidden = true; ov.classList.remove('has-remote-video'); }
    }
    function showIncoming(info) {
        ensureUI();
        var inc = ui('skhCallIncoming');
        setAvatar('skhCiAv', info.fromName, info.fromPhoto);
        var n = ui('skhCiName'); if (n) n.textContent = info.fromName || 'Mawasiliano';
        var k = ui('skhCiKind');
        if (k) k.textContent = (info.kind === 'video' ? 'Simu ya video' : 'Simu ya sauti') + ' inayoingia…';
        inc.hidden = false;
        startRinging();
    }
    function hideIncoming() {
        var inc = ui('skhCallIncoming');
        if (inc) inc.hidden = true;
        stopRinging();
    }

    /* -------------------------------------------------------- 4. MLIO */
    function startRinging() {
        stopRinging();
        try {
            var AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            var ctx = new AC();
            S.ringing = ctx;
            var beep = function () {
                if (!S.ringing) return;
                var o = ctx.createOscillator(), g = ctx.createGain();
                o.type = 'sine';
                o.frequency.value = 880;
                g.gain.value = 0.0001;
                o.connect(g); g.connect(ctx.destination);
                var t = ctx.currentTime;
                g.gain.exponentialRampToValueAtTime(0.12, t + 0.05);
                g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
                o.start(t); o.stop(t + 0.45);
            };
            beep();
            S.ringTimer = setInterval(beep, 1400);
        } catch (e) {}
        try { if (navigator.vibrate) navigator.vibrate([500, 300, 500, 300, 500]); } catch (e2) {}
    }
    function stopRinging() {
        try { if (S.ringTimer) clearInterval(S.ringTimer); } catch (e) {}
        S.ringTimer = null;
        try { if (S.ringing && S.ringing.close) S.ringing.close(); } catch (e2) {}
        S.ringing = null;
        try { if (navigator.vibrate) navigator.vibrate(0); } catch (e3) {}
    }

    /* --------------------------------------------------- 5. MEDIA + PC */
    function mediaConstraints(kind) {
        var c = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } };
        if (kind === 'video') {
            c.video = { facingMode: S.camFacing, width: { ideal: 1280 }, height: { ideal: 720 } };
        }
        return c;
    }
    async function getMedia(kind) {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            throw new Error('Kivinjari hiki hakitumii simu za mtandao.');
        }
        try {
            return await navigator.mediaDevices.getUserMedia(mediaConstraints(kind));
        } catch (e) {
            var msg = (e && e.name === 'NotAllowedError')
                ? 'Ruhusu kipaza sauti' + (kind === 'video' ? ' na kamera' : '') + ' kwenye kivinjari ili kupiga simu.'
                : (e && e.name === 'NotFoundError')
                    ? 'Hakuna kipaza sauti' + (kind === 'video' ? '/kamera' : '') + ' kwenye kifaa hiki.'
                    : 'Imeshindwa kufungua kipaza sauti/kamera.';
            var err = new Error(msg); err.userMessage = msg; throw err;
        }
    }

    /* --------------------------------------------------- 5b. ICE + NAT */
    // [RTC-NAT 2026-12-03] STUN/TURN come from the shared module
    // js/app/104-ice-connect.js (window.skhRtc). Precedence:
    //   window.SKH_ICE_CONFIG (generated from env by tools/gen_ice_env.mjs)
    //   → window.SKH_ICE → <meta name="skh-ice"> → window.SKH_CALL_ICE → default.
    // No credential is ever hardcoded in this file.
    function rtcConfig() {
        try { if (window.skhRtc && window.skhRtc.config) return window.skhRtc.config(); } catch (e) {}
        return { iceServers: (window.SKH_CALL_ICE || DEFAULT_ICE) };
    }
    function mediaFailReason(info) {
        var r = (info && info.reason) || '';
        if (r === 'no-media') return 'Simu imeunganishwa lakini sauti/kamera haipiti — mtandao huu unahitaji TURN relay.';
        if (r === 'ice-failed') return 'Muunganisho umeshindikana (NAT kali/firewall) — TURN relay inahitajika.';
        return 'Simu imeshindikana — angalia mtandao (TURN inaweza kuhitajika).';
    }

    // Media-truth monitor: "connected" is only reported once RTP actually flows.
    function attachMonitor(pc, role) {
        if (!(window.skhRtc && window.skhRtc.createMonitor)) {
            // Legacy fallback (pre-2026-12 behaviour) so a stale cached module
            // can never leave calls without any state handling.
            pc.onconnectionstatechange = function () {
                var cs = pc.connectionState;
                if (cs === 'connected') { startTimer(); }
                else if (cs === 'failed') {
                    stopTimer();
                    setState('failed', 'Muunganisho umeshindikana');
                    toast(mediaFailReason({ reason: 'ice-failed' }), 'error', 4200);
                    setTimeout(function () { hangup('failed'); }, 1600);
                } else if (cs === 'disconnected') {
                    stopTimer();
                    setState('connecting', 'Muunganisho unadhoofika…');
                }
            };
            return null;
        }
        return window.skhRtc.createMonitor(pc, {
            mode: 'recv',
            onState: function (st, info) {
                S.monitorState = st;
                if (st === 'verifying-media') {
                    setState('connecting', 'Inaangalia sauti/kamera…');
                } else if (st === 'connected') {
                    S.mediaVerified = true;
                    // The monitor can emit connected again. Only the timer writes
                    // connected status so a duplicate event cannot cover elapsed time.
                    startTimer();
                } else if (st === 'reconnecting') {
                    if (S.state === 'connected') stopTimer();
                    setState('connecting', 'Muunganisho unadhoofika…');
                } else if (st === 'failed') {
                    stopTimer();
                    setState('failed', 'Muunganisho umeshindikana');
                    toast(mediaFailReason(info), 'error', 4600);
                    setTimeout(function () { hangup('failed'); }, 1600);
                }
            },
            onRestart: function (attempt, reason) { return requestIceRestart(attempt, reason); }
        });
    }

    // One ICE restart = a new offer through the SAME signalling doc (no new fields,
    // so firestore.rules for `calls` needs no change). Only the caller initiates;
    // the callee answers a re-offer (see the callee watcher below).
    async function requestIceRestart(attempt, reason) {
        if (!S.pc || !S.transport || !S.call) return false;
        if (S.call.role !== 'caller') return false;
        if (S.pc.signalingState !== 'stable') return false;
        try {
            if (typeof S.pc.restartIce === 'function') S.pc.restartIce();
            var offer = await S.pc.createOffer({ iceRestart: true });
            await S.pc.setLocalDescription(offer);
            S.lastOfferSdp = offer.sdp || '';
            var patch = { offer: { type: offer.type, sdp: offer.sdp } };
            if (S.state === 'connected') patch.state = 'accepted';
            await S.transport.update(patch);
            return true;
        } catch (e) { return false; }
    }

    function makePC(callId, transport, role) {
        var pc = new RTCPeerConnection(rtcConfig());
        S.pc = pc;
        S.appliedRemote = 0;

        (S.localStream ? S.localStream.getTracks() : []).forEach(function (t) { pc.addTrack(t, S.localStream); });

        S.remoteStream = new MediaStream();
        var rv = ui('skhCallRemote');
        if (rv) rv.srcObject = S.remoteStream;

        pc.ontrack = function (ev) {
            // a late event from a connection that was already cleaned up must not crash the page
            if (S.pc !== pc || !S.remoteStream) return;
            (ev.streams && ev.streams[0] ? ev.streams[0].getTracks() : [ev.track]).forEach(function (t) {
                if (!S.remoteStream.getTracks().some(function (x) { return x.id === t.id; })) S.remoteStream.addTrack(t);
            });
            if (rv) {
                rv.srcObject = S.remoteStream;
                var ensurePlay = function () { try { rv.play(); } catch (e) {} };
                ensurePlay();
                rv.onloadedmetadata = ensurePlay;
            }
            watchRemoteVideo();
        };

        /* [CALL FIX 2026-12-11] Local candidates are KEPT and only sent once the signalling document exists.
           Before: the caller's first (host) candidates were written with updateDoc() BEFORE ring() created
           calls/{id}; the write failed (not-found), the error was swallowed and ring() then wrote
           fromCandidates: [] — the callee never learned them and ICE often failed ~12 s after "Kubali". */
        S.localCands = [];
        S.remoteCands = [];
        S.candChain = Promise.resolve();
        S.signalReady = role === 'callee';      // the callee answers an EXISTING document
        pc.onicecandidate = function (ev) {
            if (!ev.candidate) return;
            var c = ev.candidate.toJSON();
            S.localCands.push(c);
            if (S.signalReady) sendLocalCandidate(transport, role, c);
        };

        // [RTC-NAT 2026-12-03] connection state is owned by the shared monitor:
        // 'connected' only after media is verified, ICE restart on failure,
        // explicit 'failed' when nothing recovers.
        S.monitor = attachMonitor(pc, role);
        return pc;
    }

    function watchRemoteVideo() {
        var rv = ui('skhCallRemote'), ov = ui('skhCallOverlay');
        if (!rv || !ov) return;
        var mark = function () {
            if (rv.videoWidth > 0 && rv.videoHeight > 0) ov.classList.add('has-remote-video');
        };
        rv.onresize = mark;
        mark();
        if (S.videoWatch) clearInterval(S.videoWatch);
        S.videoWatch = setInterval(function () {
            if (!S.pc || S.state === 'idle') { clearInterval(S.videoWatch); return; }
            mark();
        }, 700);
    }

    function sendLocalCandidate(transport, role, c) {
        var key = role === 'caller' ? 'fromCandidates' : 'toCandidates';
        var patch = {};
        patch[key] = transport.mode === 'firestore' ? skh.arrayUnion(c) : { __localAppend: true, value: c };
        return transport.update(patch).catch(function (e) {
            try { console.warn('[call] ICE candidate not sent', e && (e.code || e.message)); } catch (e2) {}
        });
    }

    /* [CALL FIX 2026-12-11] Remote candidates are BUFFERED until the remote description is set, and applied
       strictly in order (one chain). Before: a candidate arriving before the answer/offer was applied threw
       InvalidStateError, the error was swallowed and the index still advanced, so it was lost for good. */
    function applyRemoteCandidates(list) {
        if (Array.isArray(list)) S.remoteCands = list;
        S.candChain = (S.candChain || Promise.resolve()).then(drainRemoteCandidates, drainRemoteCandidates);
        return S.candChain;
    }
    async function drainRemoteCandidates() {
        var pc = S.pc;
        if (!pc || !pc.remoteDescription) return;          // kept; drained again after setRemoteDescription
        var list = S.remoteCands || [];
        for (var i = S.appliedRemote; i < list.length; i++) {
            if (S.pc !== pc) return;
            try { await pc.addIceCandidate(new RTCIceCandidate(list[i])); }
            catch (e) {
                if (!pc.remoteDescription) return;           // not consumed: retried later
                try { console.warn('[call] remote ICE candidate rejected', e && (e.name || e.message)); } catch (e2) {}
            }
            S.appliedRemote = i + 1;
        }
    }
    /* Snapshots are processed one at a time: an async handler awaiting setRemoteDescription() must not
       overlap the next snapshot (that overlap applied candidates before the answer). */
    function serialSignals(fn) {
        var chain = Promise.resolve();
        return function (d) {
            chain = chain.then(function () { return fn(d); }).catch(function (e) {
                try { console.warn('[call] signalling step failed', e && (e.code || e.message)); } catch (e2) {}
            });
            return chain;
        };
    }
    function failCall(text) {
        stopTimer();
        setState('failed', 'Simu imeshindikana');
        toast(text || 'Simu imeshindikana — angalia mtandao kisha ujaribu tena.', 'error', 4600);
        setTimeout(function () { hangup('failed'); }, 1200);
    }

    function startTimer() {
        if (S.timer) return;
        S.startedAt = Date.now();
        var tick = function () {
            var s = Math.floor((Date.now() - S.startedAt) / 1000);
            var txt = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
            setState('connected', txt);
        };
        tick();
        S.timer = setInterval(tick, 1000);
    }
    function stopTimer() {
        if (S.timer) clearInterval(S.timer);
        S.timer = null;
        S.startedAt = 0;
    }

    /* ---------------------------------------------------- 6. KUPIGA SIMU */
    async function startCall(kind) {
        if (S.call && S.state !== 'idle') { toast('Kuna simu inaendelea.', 'info'); return; }
        var core = (window.skh && skh.chatCore) || {};
        var partnerUid = core.partnerUid || '';
        if (!partnerUid) { toast('Fungua mazungumzo na mtu kwanza, kisha piga simu.', 'error', 3400); return; }
        if (partnerUid === me()) { toast('Huwezi kupiga simu kwako mwenyewe.', 'error'); return; }

        var partnerName = core.partnerName || 'Mawasiliano';
        // [RTC-NAT 2026-12-03] refresh short-lived TURN credentials if a config URL is set
        try { if (window.skhRtc && window.skhRtc.ensureFresh) window.skhRtc.ensureFresh(); } catch (eIce) {}
        if (kind === 'audio') {
            if (!window.__skhNativeAudioCallPermission) {
                toast('SokoHai itaomba ruhusa ya kipaza sauti ili kuunganisha simu.', 'info', 4200);
            }
        }
        var callId = 'call_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
        var call = { id: callId, from: me(), to: partnerUid, fromName: myName(), toName: partnerName, kind: kind, role: 'caller' };
        S.call = call;
        S.busy = true;

        showOverlay(kind);
        setAvatar('skhCallArtAv', partnerName, null);
        var nm = ui('skhCallName'); if (nm) nm.textContent = partnerName;
        var anm = ui('skhCallArtName'); if (anm) anm.textContent = partnerName;
        setState('outgoing', 'Inaita…');

        var stream;
        try {
            stream = await getMedia(kind);
        } catch (e) {
            if (S.call !== call) return;
            toast(e.userMessage || e.message, 'error', 4200);
            cleanup();
            return;
        }
        if (S.call !== call || me() !== call.from) {
            stream.getTracks().forEach(function (track) { track.stop(); });
            if (S.call === call) cleanup();
            return;
        }
        S.localStream = stream;
        nativeCallState(S.state);
        var lv = ui('skhCallLocal');
        if (lv) lv.srcObject = S.localStream;

        S.transport = createTransport(callId);
        var pc = makePC(callId, S.transport, 'caller');

        var offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: kind === 'video' });
        await pc.setLocalDescription(offer);

        var payload = {
            id: callId, from: call.from, to: call.to,
            fromName: call.fromName, toName: call.toName,
            kind: kind, state: 'ringing', role: 'caller',
            offer: { type: pc.localDescription.type, sdp: pc.localDescription.sdp },
            // candidates gathered while the document did not exist yet travel WITH it
            fromCandidates: S.localCands.slice(), toCandidates: [],
            createdAt: (firestoreReady() && skh.serverTimestamp) ? skh.serverTimestamp() : new Date().toISOString()
        };
        var sentWithRing = payload.fromCandidates.length;
        try {
            await S.transport.ring(payload);
            // the document exists now: send what arrived meanwhile, then trickle normally
            S.signalReady = true;
            S.localCands.slice(sentWithRing).forEach(function (c) { sendLocalCandidate(S.transport, 'caller', c); });
        } catch (e) {
            var denied = String((e && (e.code || e.message)) || '').toLowerCase().indexOf('permission') !== -1;
            toast(denied
                ? 'Simu haijawashwa kwenye server bado (Firestore rules za `calls` zinahitajika).'
                : 'Imeshindwa kuunganisha simu. Angalia mtandao.', 'error', 5200);
            cleanup();
            return;
        }
        if (S.transport.mode === 'local') toast('Simu inaita (hali ya majaribio ya kivinjari kimoja).', 'info', 3600);
        // Caller-side no-answer timeout: mark missed (same 45s window as the callee).
        S.outgoingTimeout = setTimeout(function () {
            if (S.call && S.call.id === callId && S.call.role === 'caller' && !S.gotAnswer && S.state !== 'connected') {
                try { S.transport && S.transport.update({ state: 'missed', missedAt: new Date().toISOString() }).catch(function () {}); } catch (eM) {}
                setState('missed', 'Hakujibu simu');
                appendCallHistory({ id: callId, state: 'missed', kind: kind, from: call.from, to: call.to });
                setTimeout(function () { cleanup(); }, 1500);
            }
        }, 45000);

        S.unwatch = S.transport.watchCall(serialSignals(async function (d) {
            if (!d || !S.pc) return;
            if (d.state === 'declined') { setState('declined', 'Amekataa simu'); appendCallHistory(d); setTimeout(function () { cleanup(); }, 1200); return; }
            if (d.state === 'missed') { setState('missed', 'Hakujibu simu'); appendCallHistory(d); setTimeout(function () { cleanup(); }, 1800); return; }
            if (d.state === 'ended' || d.state === 'failed') { setState(d.state, d.state === 'failed' ? 'Simu imeshindikana' : 'Simu imekatika'); appendCallHistory(d); setTimeout(function () { cleanup(); }, 1000); return; }
            // [RTC-NAT 2026-12-03] Accept a first answer AND a re-answer produced by
            // an ICE restart (same signalling fields, new SDP). Replays are ignored.
            if (d.answer && (!window.skhRtc || !window.skhRtc.shouldApplyAnswer
                ? (S.pc.signalingState === 'have-local-offer' && !S.gotAnswer && d.answer.sdp !== S.lastAnswerSdp)
                : window.skhRtc.shouldApplyAnswer(S.pc.signalingState, S.lastAnswerSdp, d.answer))) {
                S.gotAnswer = true;
                S.lastAnswerSdp = d.answer.sdp || '';
                if (S.outgoingTimeout) { clearTimeout(S.outgoingTimeout); S.outgoingTimeout = null; }
                try {
                    await S.pc.setRemoteDescription(new RTCSessionDescription(d.answer));
                    // "accepted" is NOT "connected": the monitor reports connected only when media flows
                    if (S.state !== 'connected') setState('connecting', 'Inaunganisha…');
                } catch (e) {
                    try { console.warn('[call] answer could not be applied', e && (e.name || e.message)); } catch (e2) {}
                    return failCall('Imeshindwa kuunganisha simu (jibu la mpokeaji halikukubalika).');
                }
            }
            await applyRemoteCandidates(d.toCandidates || []);
        }));
    }

    /* ---------------------------------------------- 7. KUPOKEA SIMU */
    var INCOMING_RING_MS = 45000;
    // Android notification actions belong to one page load, call and signed-in account.
    var pendingNotification = (function () {
        try {
            var params = new URLSearchParams(location.search);
            var id = params.get('callId'), action = params.get('callAction');
            if (/^[A-Za-z0-9_-]{1,128}$/.test(id || '') && (action === 'accept' || action === 'decline')) {
                return { id: id, action: action, uid: me(), expiresAt: Date.now() + INCOMING_RING_MS };
            }
        } catch (e) {}
        return null;
    })();

    function ownsIncoming(call) {
        return !!(call && S.call === call && call.role === 'callee' && call.to === me());
    }

    function incomingStillRinging(call) {
        if (!ownsIncoming(call)) return false;
        if (Date.now() < call.ringUntil) return true;
        // Permission or SDP work can resolve before a throttled background timer runs.
        expireIncoming(call);
        return false;
    }

    function expireIncoming(call) {
        if (!ownsIncoming(call)) return;
        // An offline decline may remain pending indefinitely. Release local resources
        // without queuing a competing missed write; the decline may still settle later.
        if (S.declinePending) { cleanup(); return; }
        if (S.accepted) cleanup(); // No missed/declined write from a stale answer attempt.
        else missIncoming();
    }

    function incomingOffer(info, uid) {
        if (!uid || uid !== me() || !info || !info.id || info.to !== uid || info.from === uid || info.state !== 'ringing' || !info.offer) return;
        if (S.seenIncoming[info.id]) return;
        S.seenIncoming[info.id] = true;
        var intent = pendingNotification && pendingNotification.id === info.id ? pendingNotification : null;
        if (intent) pendingNotification = null;
        var now = Date.now();
        var ringUntil = Math.min(now, callCreatedMs(info) || now) + INCOMING_RING_MS;
        if (now >= ringUntil) return;
        if (S.busy || S.call) {
            // Tayari kwenye simu — kataa kwa upole.
            try {
                var t = createTransport(info.id);
                t.update({ state: 'declined' }).catch(function (error) {
                    try { console.warn('[call] unable to decline incoming call while busy', error && (error.code || error.message)); } catch (e) {}
                    toast('Imeshindwa kukataa simu inayoingia. Angalia mtandao kisha ujaribu tena.', 'error', 4200);
                });
                t.close();
            } catch (error) {
                try { console.warn('[call] unable to decline incoming call while busy', error && (error.code || error.message)); } catch (e) {}
                toast('Imeshindwa kukataa simu inayoingia. Angalia mtandao kisha ujaribu tena.', 'error', 4200);
            }
            return;
        }
        var call = S.call = { id: info.id, from: info.from, to: uid, fromName: info.fromName, toName: myName(), kind: info.kind, role: 'callee', ringUntil: ringUntil };
        S.pendingOffer = info.offer;
        S.incomingTransport = createTransport(info.id);
        showIncoming(info);
        S.incomingTimeout = setTimeout(function () { expireIncoming(call); }, ringUntil - now);
        // Keep watching while the permission prompt or answer setup is in progress.
        try {
            var unsubscribe = S.incomingTransport.watchCall(function (d) {
                if (!d || !ownsIncoming(call)) return;
                if (d.state === 'ended' || d.state === 'missed' || d.state === 'failed' || d.state === 'declined' || (d.state === 'accepted' && !S.accepted)) {
                    appendCallHistory(d);
                    if (d.state !== 'accepted' && d.state !== 'declined') {
                        toast(d.state === 'missed' ? 'Simu uliyokosa' : 'Mpigaji amekata simu', 'info', 2600);
                    }
                    cleanup();
                }
            });
            if (ownsIncoming(call)) S.incomingUnwatch = unsubscribe;
            else unsubscribe();
        } catch (e) {}
        if (intent && intent.uid === uid) {
            setTimeout(function () {
                if (Date.now() >= intent.expiresAt || !incomingStillRinging(call) || S.accepted) return;
                if (intent.action === 'accept') acceptIncoming();
                else declineIncoming();
            }, 0);
        }
    }

    function missIncoming() {
        hideIncoming();
        if (S.incomingTimeout) clearTimeout(S.incomingTimeout);
        try {
            if (S.incomingTransport) S.incomingTransport.update({ state: 'missed', missedAt: new Date().toISOString() }).catch(function () {});
        } catch (e) {}
        appendCallHistory({ id: S.call && S.call.id, state: 'missed', kind: S.call && S.call.kind, from: S.call && S.call.from, to: me() });
        cleanup();
    }

    async function acceptIncoming() {
        var call = S.call, offer = S.pendingOffer;
        if (!offer || S.accepted || S.declinePending || !incomingStillRinging(call)) return;
        try { if (window.skhRtc && window.skhRtc.ensureFresh) window.skhRtc.ensureFresh(); } catch (eIce) {}
        hideIncoming();
        S.accepted = true;
        showOverlay(call.kind);
        setAvatar('skhCallArtAv', call.fromName, null);
        var nm = ui('skhCallName'); if (nm) nm.textContent = call.fromName;
        var anm2 = ui('skhCallArtName'); if (anm2) anm2.textContent = call.fromName;
        setState('connecting', 'Inaunganisha…');
        S.busy = true;

        var stream;
        try {
            stream = await getMedia(call.kind);
        } catch (e) {
            if (!incomingStillRinging(call)) return;
            toast(e.userMessage || e.message, 'error', 4200);
            declineIncoming(e.userMessage || '');
            return;
        }
        if (!incomingStillRinging(call)) {
            stream.getTracks().forEach(function (track) { track.stop(); });
            return;
        }
        S.localStream = stream;
        nativeCallState(S.state);
        var lv = ui('skhCallLocal');
        if (lv) lv.srcObject = S.localStream;

        var transport = S.transport = S.incomingTransport;
        var pc;
        try {
            pc = makePC(call.id, transport, 'callee');
            await pc.setRemoteDescription(new RTCSessionDescription(offer));
            if (!incomingStillRinging(call)) return;
            S.lastRemoteOfferSdp = offer.sdp || '';
            var answer = await pc.createAnswer();
            if (!incomingStillRinging(call)) return;
            await pc.setLocalDescription(answer);
        } catch (eSdp) {
            if (!incomingStillRinging(call)) return;
            try { console.warn('[call] offer could not be answered', eSdp && (eSdp.name || eSdp.message)); } catch (e2) {}
            return failCall('Imeshindwa kupokea simu hii (taarifa za simu si sahihi).');
        }
        if (!incomingStillRinging(call)) return;
        if (S.incomingTimeout) clearTimeout(S.incomingTimeout);
        S.incomingTimeout = null;
        try {
            await transport.update({
                state: 'accepted',
                answeredAt: new Date().toISOString(), // [CALLS UI 2026-12-12] real start time -> duration in the Calls tab
                answer: { type: pc.localDescription.type, sdp: pc.localDescription.sdp }
            });
        } catch (eAns) {
            if (!ownsIncoming(call)) return;
            // the caller would never learn the answer: say so instead of "connecting" forever
            return failCall('Imeshindwa kutuma jibu la simu. Angalia mtandao kisha ujaribu tena.');
        }
        if (!ownsIncoming(call)) return;

        S.unwatch = transport.watchCall(serialSignals(async function (d) {
            if (!d || !ownsIncoming(call)) return;
            if (d.state === 'ended' || d.state === 'failed' || d.state === 'missed') { setState(d.state, d.state === 'failed' ? 'Simu imeshindikana' : 'Simu imeisha'); appendCallHistory(d); setTimeout(function () { if (ownsIncoming(call)) cleanup(); }, 900); return; }
            // [RTC-NAT 2026-12-03] A re-offer arrives when the caller restarts ICE
            // after a NAT/firewall failure. Answer it in place — no new call doc.
            var fresh = d.offer && (!window.skhRtc || !window.skhRtc.shouldApplyReoffer
                ? (S.pc && S.pc.signalingState === 'stable' && d.offer.sdp !== S.lastRemoteOfferSdp)
                : window.skhRtc.shouldApplyReoffer(S.pc && S.pc.signalingState, S.lastRemoteOfferSdp, d.offer));
            if (fresh && S.pc) {
                S.lastRemoteOfferSdp = d.offer.sdp || '';
                try {
                    await S.pc.setRemoteDescription(new RTCSessionDescription(d.offer));
                    var reAnswer = await S.pc.createAnswer();
                    await S.pc.setLocalDescription(reAnswer);
                    await S.transport.update({ answer: { type: reAnswer.type, sdp: reAnswer.sdp } });
                } catch (e) {
                    try { console.warn('[call] ICE-restart re-offer failed', e && (e.name || e.message)); } catch (e2) {}
                }
            }
            await applyRemoteCandidates(d.fromCandidates || []);
        }));
        if (S.incomingUnwatch) S.incomingUnwatch();
        S.incomingUnwatch = null;
    }

    async function declineIncoming(msg) {
        var call = S.call;
        var transport = S.incomingTransport;
        if (S.unwatch || S.declinePending || !transport || !incomingStillRinging(call)) return;
        S.declinePending = true;
        hideIncoming();
        try {
            await transport.update({ state: 'declined', declineReason: msg || 'declined' });
            if (ownsIncoming(call)) cleanup();
        } catch (error) {
            if (!ownsIncoming(call)) return;
            S.declinePending = false;
            try { console.warn('[call] unable to decline incoming call', error && (error.code || error.message)); } catch (e) {}
            if (!incomingStillRinging(call)) return; // Ring window ended meanwhile: the call is already recorded as missed.
            toast('Imeshindwa kukataa simu. Angalia mtandao kisha ujaribu tena.', 'error', 4200);
            showIncoming(call);
        }
    }

    /* ------------------------------------------------- 8. VITUFE VYA NDANI */
    function toggleMic() {
        var tr = S.localStream ? S.localStream.getAudioTracks()[0] : null;
        if (!tr) return;
        tr.enabled = !tr.enabled;
        var b = ui('skhCallMic');
        if (b) b.classList.toggle('is-off', !tr.enabled);
        toast(tr.enabled ? 'Mkrofoni umewaka' : 'Mkrofoni umezimwa', 'info', 1600);
    }
    function toggleCam() {
        var tr = S.localStream ? S.localStream.getVideoTracks()[0] : null;
        if (!tr) return;
        tr.enabled = !tr.enabled;
        var b = ui('skhCallCam'), ov = ui('skhCallOverlay');
        if (b) b.classList.toggle('is-off', !tr.enabled);
        if (ov) ov.classList.toggle('is-cam-off', !tr.enabled);
    }
    var cameraSwitches = new WeakMap();
    async function flipCam() {
        var pc = S.pc, call = S.call, local = S.localStream;
        if (!pc || !call || call.kind !== 'video' || !local || cameraSwitches.has(pc)) return;
        var old = local.getVideoTracks()[0];
        var sender = old && pc.getSenders().find(function (s) { return s.track === old; });
        if (!sender) return;
        var facing = S.camFacing === 'user' ? 'environment' : 'user';
        var pending = { stream: null };
        cameraSwitches.set(pc, pending);
        var ownsCamera = function () {
            return S.pc === pc && S.call === call && S.localStream === local && local.getVideoTracks()[0] === old;
        };
        var installed = null;
        try {
            // A camera switch must not request, replace or briefly capture the microphone.
            pending.stream = await navigator.mediaDevices.getUserMedia({
                audio: false, video: { facingMode: { exact: facing }, width: { ideal: 1280 }, height: { ideal: 720 } }
            });
            if (!ownsCamera() || sender.track !== old) return;
            var track = pending.stream.getVideoTracks()[0];
            if (!track) throw new Error('No replacement video track');
            // Do not transmit the new camera while replacement is pending. The current camera
            // toggle remains authoritative, including a mute that occurs during replaceTrack.
            track.enabled = false;
            await sender.replaceTrack(track);
            if (!ownsCamera() || sender.track !== track) return;
            local.addTrack(track);
            local.removeTrack(old);
            track.enabled = old.enabled;
            installed = track;
            old.stop();
            S.camFacing = facing;
            var lv = ui('skhCallLocal');
            if (lv) lv.srcObject = local;
        } catch (e) {
            if (ownsCamera()) toast('Imeshindwa kugeuza kamera.', 'error', 2600);
        } finally {
            if (pending.stream) pending.stream.getTracks().forEach(function (track) {
                if (track !== installed) track.stop();
            });
            cameraSwitches.delete(pc);
        }
    }
    var AUDIO_ROUTES = { auto: 'Otomatiki', speaker: 'Spikaa', earpiece: 'Kisikio', bluetooth: 'Bluetooth', wired: 'Kifaa cha waya' };
    function renderAudioControl() {
        var b = ui('skhCallSpk');
        if (!b) return;
        var label = window.skhNative ? 'Sauti: ' + AUDIO_ROUTES[S.audioRoute || 'auto'] : (S.quietOutput ? 'Sauti: chini' : 'Sauti: kawaida');
        b.setAttribute('aria-label', label);
        if (b.nextElementSibling) b.nextElementSibling.textContent = label;
    }
    async function toggleSpeaker() {
        var rv = ui('skhCallRemote');
        var n = window.skhNative;
        var call = S.call;
        if (!rv || !call) return;
        if (!n || typeof n.ask !== 'function') {
            S.quietOutput = !S.quietOutput;
            rv.volume = S.quietOutput ? 0.55 : 1;
            renderAudioControl();
            return;
        }
        if (!S.nativeActive || S.audioRoutePending) return;
        var request = {};
        S.audioRoutePending = request;
        function ownsRoute() { return S.call === call && S.nativeActive && S.audioRoutePending === request; }
        try {
            var info = await n.ask('call:audio-route', 'call:audio-route', null, 2500);
            if (!ownsRoute()) return;
            var options = info && Array.isArray(info.options) ? info.options.filter(function (route) {
                return Object.prototype.hasOwnProperty.call(AUDIO_ROUTES, route);
            }) : [];
            if (options.length < 2) throw new Error('no_audio_routes');
            var route = options[(options.indexOf(S.audioRoute || 'auto') + 1) % options.length];
            var result = await n.ask('call:audio-route', 'call:audio-route', { route: route }, 2500);
            if (!ownsRoute()) return;
            if (!result || result.accepted !== true) throw new Error('audio_route_rejected');
            S.audioRoute = route;
            renderAudioControl();
            toast('Chaguo la sauti: ' + AUDIO_ROUTES[route], 'info', 1500);
        } catch (e) {
            if (ownsRoute()) toast('Njia ya sauti haipatikani.', 'info', 1800);
        } finally {
            if (S.audioRoutePending === request) S.audioRoutePending = null;
        }
    }

    /* Call history: the calls/{id} document is the persisted record (party-scoped by rules);
       this keeps a short in-session list and emits an event for UI surfaces. */
    function appendCallHistory(d) {
        if (!d || !d.id) return;
        if (S.callHistory.some(function (h) { return h.id === d.id && h.state === d.state; })) return;
        S.callHistory.unshift({ id: d.id, state: d.state, kind: d.kind, from: d.from, to: d.to, at: new Date().toISOString() });
        if (S.callHistory.length > 30) S.callHistory.length = 30;
        try { window.dispatchEvent(new CustomEvent('skh:call-history', { detail: S.callHistory.slice(0, 1)[0] })); } catch (e) {}
    }
    function callCreatedMs(d) {
        var c = d && d.createdAt;
        if (!c) return 0;
        if (typeof c === 'string') return Date.parse(c) || 0;
        if (typeof c.toMillis === 'function') return c.toMillis();
        if (typeof c.seconds === 'number') return c.seconds * 1000;
        return 0;
    }

    /* ------------------------------------------------------ 9. KUFUNGA */
    function hangup(reason) {
        try {
            if (S.transport) S.transport.update({ state: reason || 'ended', endedAt: new Date().toISOString() }).catch(function () {});
        } catch (e) {}
        cleanup();
    }

    function cleanup() {
        nativeCallState('idle');
        stopTimer();
        stopRinging();
        hideIncoming();
        try { if (S.outgoingTimeout) clearTimeout(S.outgoingTimeout); } catch (eOt) {}
        S.outgoingTimeout = null;
        try { if (S.incomingTimeout) clearTimeout(S.incomingTimeout); } catch (eIt) {}
        S.incomingTimeout = null;
        hideOverlay();
        try { if (S.unwatch) S.unwatch(); } catch (e) {}
        try { if (S.incomingUnwatch) S.incomingUnwatch(); } catch (eIu) {}
        S.incomingUnwatch = null;
        try { if (S.monitor) S.monitor.stop(); } catch (e0) {}
        var pendingCamera = S.pc && cameraSwitches.get(S.pc);
        if (pendingCamera && pendingCamera.stream) {
            pendingCamera.stream.getTracks().forEach(function (track) { track.stop(); });
        }
        try { if (S.pc) { S.pc.getSenders().forEach(function (s) { try { s.track && s.track.stop(); } catch (e) {} }); S.pc.close(); } } catch (e2) {}
        try { if (S.localStream) S.localStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e3) {}
        try { if (S.transport) S.transport.close(); } catch (e4) {}
        try { if (S.incomingTransport) S.incomingTransport.close(); } catch (e5) {}
        try { if (S.videoWatch) clearInterval(S.videoWatch); } catch (e6) {}
        var lv = ui('skhCallLocal'), rv = ui('skhCallRemote');
        if (lv) lv.srcObject = null;
        if (rv) { rv.srcObject = null; rv.volume = 1; }
        S.audioRoute = null; S.audioRoutePending = null; S.quietOutput = false;
        renderAudioControl();
        S.pc = null; S.localStream = null; S.remoteStream = null;
        S.call = null; S.transport = null; S.incomingTransport = null;
        S.pendingOffer = null; S.unwatch = null; S.appliedRemote = 0;
        S.localCands = []; S.remoteCands = []; S.candChain = Promise.resolve(); S.signalReady = false;
        S.monitor = null; S.monitorState = 'new'; S.mediaVerified = false;
        S.lastAnswerSdp = ''; S.lastOfferSdp = ''; S.lastRemoteOfferSdp = '';
        S.busy = false; S.state = 'idle'; S.accepted = false; S.declinePending = false; S.gotAnswer = false;
    }

    /* --------------------------------------------- 10. KUSIKILIZA SIMU */
    var incomingLobbyUid = null;
    function watchLobby() {
        var uid = me(), generation = ++S.lobbyGeneration;
        if (incomingLobbyUid !== uid) S.seenIncoming = Object.create(null);
        incomingLobbyUid = uid;
        if (pendingNotification) {
            if ((pendingNotification.uid && pendingNotification.uid !== uid) || Date.now() >= pendingNotification.expiresAt) {
                pendingNotification = null;
            } else if (uid) pendingNotification.uid = uid; // cold start: bind on first auth resolution
        }
        if (S.call && S.call.role === 'callee' && S.call.to !== uid && !S.unwatch) cleanup();
        if (S.lobbyUnsub) { try { S.lobbyUnsub(); } catch (e) {} S.lobbyUnsub = null; }
        if (S.lobbyBc) { try { S.lobbyBc.close(); } catch (e) {} S.lobbyBc = null; }

        function stillListening() { return generation === S.lobbyGeneration && uid === me(); }
        function localLobby() {
            S.mode = 'local';
            if (!uid) return;
            try {
                S.lobbyBc = new BroadcastChannel('skh-calls-lobby');
                S.lobbyBc.onmessage = function (ev) {
                    var d = ev && ev.data;
                    if (stillListening() && d && d.type === 'ring' && d.to === uid) incomingOffer(d.doc, uid);
                };
            } catch (e) {}
        }
        if (firestoreReady()) {
            try {
                var q = skh.query(skh.collection(skh.db, 'calls'), skh.where('to', '==', uid));
                S.mode = 'firestore';
                S.lobbyUnsub = skh.onSnapshot(q, function (snap) {
                    if (!stillListening()) return;
                    snap.docChanges().forEach(function (ch) {
                        if (ch.type === 'added') incomingOffer(ch.doc.data(), uid);
                    });
                }, function (err) {
                    if (!stillListening()) return;
                    var denied = String((err && (err.code || err.message)) || '').toLowerCase().indexOf('permission') !== -1;
                    toast(denied
                        ? 'Simu za wateja zinaita tu ndani ya kifaa hiki — Firestore rules za `calls` zinahitajika kuwashwa.'
                        : 'Usikilizaji wa simu umeshindikana; natumia hali ya kifaa.', 'info', 5200);
                    try { if (S.lobbyUnsub) S.lobbyUnsub(); } catch (e2) {}
                    S.lobbyUnsub = null;
                    localLobby();
                });
                return;
            } catch (e) {}
        }
        localLobby();
    }

    // Caller hutangaza kwenye lobby (kwa hali ya local tu).
    function createTransport(callId) {
        var t = createTransportBase(callId);
        if (t.mode === 'local') {
            var ring0 = t.ring;
            t.ring = function (payload) {
                var p = ring0(payload);
                try {
                    if (S.lobbyBc) S.lobbyBc.postMessage({ type: 'ring', to: payload.to, doc: payload });
                    else {
                        var bc = new BroadcastChannel('skh-calls-lobby');
                        bc.postMessage({ type: 'ring', to: payload.to, doc: payload });
                        setTimeout(function () { try { bc.close(); } catch (e) {} }, 400);
                    }
                } catch (e) {}
                return p;
            };
        }
        return t;
    }

    /* --------------------------------------------------------- 11. API */
    window.skhChatCall = function (kind) {
        ensureUI();
        watchLobbyIfNeeded();
        return startCall(kind === 'video' ? 'video' : 'audio');
    };
    window.skhCall = {
        start: window.skhChatCall,
        hangup: hangup,
        accept: acceptIncoming,
        decline: declineIncoming,
        state: function () { return { state: S.state, mode: S.mode, call: S.call }; },
        history: function () { return S.callHistory.slice(); },
        // [RTC-NAT 2026-12-03] sanitised diagnostics for device testing and bug reports:
        // never contains a TURN credential.
        diagnostics: function () {
            var desc = null;
            try { if (window.skhRtc && window.skhRtc.describe) desc = window.skhRtc.describe(); } catch (e) {}
            return {
                state: S.state,
                mode: S.mode,
                mediaVerified: S.mediaVerified,
                monitor: S.monitorState,
                restarts: S.monitor ? S.monitor.restarts() : 0,
                stats: S.monitor ? S.monitor.stats() : null,
                rtc: desc
            };
        }
    };
    // [RTC-NAT] convenience aliases used by the device-test checklist
    window.skhRtcDiagnostics = function () { return window.skhCall.diagnostics(); };
    window.skhCallWatchLobby = watchLobby;

    var lobbyStarted = false;
    function watchLobbyIfNeeded() {
        if (lobbyStarted) return;
        lobbyStarted = true;
        watchLobby();
    }

    /* --------------------------------------------------------- 12. INIT */
    function init() {
        ensureUI();
        watchLobbyIfNeeded();
        function refreshLobby() {
            if (incomingLobbyUid !== me() || (S.mode === 'local' && firestoreReady())) watchLobby();
        }
        document.addEventListener('skh:auth-ready', refreshLobby);
        // Retry if auth/Firestore was not ready yet, or auth changed without an event.
        setInterval(refreshLobby, 5000);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
