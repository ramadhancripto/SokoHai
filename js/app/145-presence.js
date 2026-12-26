/* ==== js/app/145-presence.js ====  [PRESENCE 2026-12-25]
 * Online / offline / last-seen kwa SokoHai.
 *
 * KWA NINI MODULE MPYA: hakuna presence engine yoyote iliyokuwepo. Ukaguzi wa
 * 2026-12-25 ulionyesha neno "presence" likitokea mara moja tu kwenye css
 * (maoni, si code) na hakuna `online`/`lastSeen` inayoandikwa au kusomwa
 * mahali popote. Kwa hiyo hii SI mfumo wa pili — ni wa kwanza.
 *
 * MAMBO MATATU YANAYOTOFANISHWA KWA MAKUSUDI:
 *   1. Mtandao wa kifaa umekatika (navigator.onLine === false) — kifaa hakiko
 *      mtandaoni. Hii HAIMAANISHI mtumiaji hayupo; mara nyingi yupo, tu
 *      hana intaneti.
 *   2. App iko background (visibilitychange) — mtumiaji hayupo mbele ya app.
 *      Tunaiandika kama `away`, si `online`.
 *   3. Mtumiaji hayupo kabisa (app imefungwa / simu imezimwa) — hakuna write
 *      inayofika. Hii inatatuliwa kwa TTL: presence inahesabiwa online TU
 *      ikiwa heartbeat ya mwisho iko ndani ya ONLINE_TTL_MS. Hakuna "online
 *      milele" baada ya app kufungwa, hata kama write ya kufunga haikufika.
 *
 * DATA: `presence/{uid}` (collection mpya) — {uid, state, online, lastSeen,
 * lastSeenMs, shareLastSeen, platform}. Sheria za Firestore zinaongezwa kwenye
 * firestore.rules (match /presence/{uid}); bila deploy ya rules, writes
 * zitakataliwa na UI itasema hivyo wazi (haifichi kwa mock).
 */
(function () {
    'use strict';

    var COLLECTION = 'presence';
    var HEARTBEAT_MS = 25000;   // write ya online kila sekunde 25
    var ONLINE_TTL_MS = 70000;  // heartbeat mbili zilizokosekana => offline
    var SWEEP_MS = 15000;       // tathmini upya ya TTL (bila kuandika)
    var LS_SHARE = 'skh_presence_share_last_seen';

    var started = false;
    var uid = null;
    var heartbeatTimer = null;
    var sweepTimer = null;
    var lastWritten = { state: null, at: 0 };
    var deviceOffline = false;
    var lastError = null;
    var subs = new Map();      // uid -> { unsub, doc, state, cb }
    var ownState = { state: 'offline', lastSeenMs: 0 };

    function skhRef() { return window.skh || {}; }
    function db() { return skhRef().db || null; }
    function canWrite() {
        var s = skhRef();
        return !!(s.db && s.doc && s.setDoc);
    }
    function myUid() {
        var s = skhRef();
        return (s.currentUser && s.currentUser.uid) || null;
    }
    function nowMs() { return Date.now(); }
    function iso(ms) { try { return new Date(ms || nowMs()).toISOString(); } catch (e) { return ''; } }

    /* ------------------------------------------------------------ privacy */
    function shareLastSeen() {
        try {
            var v = localStorage.getItem(LS_SHARE);
            return v === null ? true : v === '1';
        } catch (e) { return true; }
    }
    function setShareLastSeen(on) {
        try { localStorage.setItem(LS_SHARE, on ? '1' : '0'); } catch (e) {}
        // Sasisha doc yangu ili wengine waone uamuzi huo mara moja.
        write('online');
    }

    /* -------------------------------------------------------------- state */
    /* Presence halisi ya mtumiaji mwingine, kutoka data ya backend + TTL.
       Hakuna kubuni: doc ikiwa haipo, jibu ni "haijulikani" (unknown). */
    function stateOf(doc) {
        if (!doc || typeof doc !== 'object') return { state: 'unknown', lastSeenMs: 0 };
        var seen = Number(doc.lastSeenMs || 0);
        if (!seen && doc.lastSeen) {
            var t = Date.parse(doc.lastSeen);
            if (!isNaN(t)) seen = t;
        }
        var fresh = seen > 0 && (nowMs() - seen) <= ONLINE_TTL_MS;
        var state = (doc.online === true && doc.state !== 'away' && fresh) ? 'online' : 'offline';
        return {
            state: state,
            lastSeenMs: seen,
            away: doc.state === 'away',
            shareLastSeen: doc.shareLastSeen !== false,
            platform: doc.platform || ''
        };
    }

    function relTime(ms) {
        if (!ms) return '';
        var d = nowMs() - ms;
        if (d < 0) d = 0;
        var m = Math.floor(d / 60000);
        if (m < 1) return 'sasa hivi';
        if (m < 60) return 'dakika ' + m + (m === 1 ? '' : '') + ' zilizopita';
        var h = Math.floor(m / 60);
        if (h < 24) return 'saa ' + h + ' zilizopita';
        var days = Math.floor(h / 24);
        if (days === 1) return 'jana';
        if (days < 7) return 'siku ' + days + ' zilizopita';
        try { return new Date(ms).toLocaleDateString(); } catch (e) { return ''; }
    }

    /* Lebo moja, inayotumika kila mahali (header, orodha, wasifu). */
    function label(info, opts) {
        opts = opts || {};
        if (!info || info.state === 'unknown') return opts.unknownText || '';
        if (info.state === 'online') return 'Yupo mtandaoni';
        if (info.shareLastSeen === false) return 'Hayupo mtandaoni';
        if (!info.lastSeenMs) return 'Hayupo mtandaoni';
        if (info.away) return 'Mwisho kuwa hai ' + relTime(info.lastSeenMs);
        return 'Mwisho kuonekana ' + relTime(info.lastSeenMs);
    }

    /* -------------------------------------------------------- self writes */
    function write(state) {
        var me = myUid();
        if (!me || !canWrite()) return Promise.resolve(false);
        if (deviceOffline) {
            // Kifaa hakiko mtandaoni: hatujifanyi kuwa online kwa uongo.
            lastError = { code: 'DEVICE_OFFLINE', at: iso() };
            return Promise.resolve(false);
        }
        var ms = nowMs();
        // Zuia write zinazorudiwa zisizo na maana (state ile ile ndani ya 20s).
        if (state === lastWritten.state && (ms - lastWritten.at) < 20000) return Promise.resolve(false);
        var payload = {
            uid: me,
            state: state,
            online: state === 'online',
            lastSeen: iso(ms),
            lastSeenMs: ms,
            shareLastSeen: shareLastSeen(),
            platform: nativeOrWeb()
        };
        lastWritten = { state: state, at: ms };
        ownState = { state: state === 'online' ? 'online' : 'offline', lastSeenMs: ms };
        var s = skhRef();
        try {
            return Promise.resolve(s.setDoc(s.doc(s.db, COLLECTION + '/' + me), payload, { merge: true }))
                .then(function () { lastError = null; return true; })
                .catch(function (err) {
                    lastError = { code: (err && err.code) || 'WRITE_FAILED', message: (err && err.message) || '', at: iso() };
                    // [RULES] permission-denied inamaanisha rules hazijadeploywa —
                    // tunaripoti hilo wazi, hatubuni presence ya uongo.
                    return false;
                });
        } catch (e) {
            lastError = { code: 'WRITE_THREW', message: e && e.message, at: iso() };
            return Promise.resolve(false);
        }
    }

    function nativeOrWeb() {
        try {
            if (window.SokoHaiNative && typeof window.SokoHaiNative.postMessage === 'function') return 'android';
        } catch (e) {}
        return 'web';
    }

    function visible() {
        try { return document.visibilityState !== 'hidden'; } catch (e) { return true; }
    }

    function tick() {
        if (!uid) return;
        if (deviceOffline) return;                 // kifaa offline: hakuna write
        write(visible() ? 'online' : 'away');
    }

    function startHeartbeat() {
        stopHeartbeat();
        heartbeatTimer = setInterval(tick, HEARTBEAT_MS);
    }
    function stopHeartbeat() {
        if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
    }

    /* --------------------------------------------------------- listeners */
    function onVisibility() {
        if (!uid) return;
        tick();                                   // visible → online, hidden → away
    }
    function onOnline() {
        deviceOffline = false;
        lastWritten = { state: null, at: 0 };     // online tena: write ya haraka
        tick();
    }
    function onOffline() {
        deviceOffline = true;
        lastError = { code: 'DEVICE_OFFLINE', at: iso() };
        notifySubs();                             // UI ionyeshe ukweli wa kifaa
    }
    function onPageHide() {
        // Best effort: haitategemewa (TTL ndiyo inayohakikisha offline).
        try {
            var me = myUid();
            if (!me || !canWrite() || deviceOffline) return;
            var s = skhRef();
            s.setDoc(s.doc(s.db, COLLECTION + '/' + me), {
                uid: me, state: 'offline', online: false,
                lastSeen: iso(), lastSeenMs: nowMs(), shareLastSeen: shareLastSeen()
            }, { merge: true }).catch(function () {});
        } catch (e) {}
    }
    function onLogout() {
        try { onPageHide(); } catch (e) {}
        stop();
    }

    /* ------------------------------------------------------ read / subs */
    function notifySubs() {
        subs.forEach(function (entry) {
            if (!entry.cb) return;
            var info = stateOf(entry.doc);
            var sig = info.state + '|' + (info.shareLastSeen ? '1' : '0') + '|' + Math.floor((info.lastSeenMs || 0) / 60000);
            if (sig === entry.sig) return;         // hakuna flashing / updates za bure
            entry.sig = sig;
            try { entry.cb(info, entry); } catch (e) {}
        });
    }

    function subscribe(uidTarget, cb) {
        if (!uidTarget) return function () {};
        var existing = subs.get(uidTarget);
        if (existing) {
            if (cb) existing.cb = cb;
            if (existing.doc) { try { cb && cb(stateOf(existing.doc), existing); } catch (e) {} }
            return function () { /* shared listener stays; ref-counted below */ };
        }
        var entry = { unsub: null, doc: null, cb: cb || null, sig: '' };
        subs.set(uidTarget, entry);
        var s = skhRef();
        if (s.db && s.doc && s.onSnapshot) {
            try {
                entry.unsub = s.onSnapshot(s.doc(s.db, COLLECTION + '/' + uidTarget), function (snap) {
                    entry.doc = (snap && snap.exists && snap.exists()) ? snap.data() : null;
                    notifySubs();
                }, function (err) {
                    // Rules hazijadeploywa / hakuna ruhusa: hakuna kubuni state.
                    lastError = { code: (err && err.code) || 'READ_FAILED', at: iso(), uid: uidTarget };
                    entry.doc = null;
                    notifySubs();
                });
            } catch (e) { lastError = { code: 'SUBSCRIBE_THREW', at: iso() }; }
        }
        return function () {
            var cur = subs.get(uidTarget);
            if (!cur) return;
            try { if (cur.unsub) cur.unsub(); } catch (e) {}
            subs.delete(uidTarget);
        };
    }

    /* ------------------------------------------------------------- render */
    function dot(state) {
        var cls = 'ch-presence-dot ch-presence-dot--' + state;
        return '<i class="' + cls + '" aria-hidden="true"></i>';
    }

    /* Header ya mazungumzo: kitone + lebo, ndani ya .ch-head-id.
       HATUANDIKI #chatSub — updateHeaderSub() inamiliki hilo kwa "anaandika…". */
    function renderHeader(uidTarget) {
        var host = document.querySelector('#chatModal .ch-head-id');
        if (!host) return;
        var el = host.querySelector('.ch-presence');
        if (!el) {
            el = document.createElement('span');
            el.className = 'ch-presence';
            el.setAttribute('aria-live', 'polite');
            host.appendChild(el);
        }
        el.setAttribute('data-uid', uidTarget || '');
    }

    function paintHeader(info) {
        var el = document.querySelector('#chatModal .ch-presence');
        if (!el) return;
        var state = info ? info.state : 'unknown';
        if (el.getAttribute('data-state') === state) {
            // Sasisha lebo tu (muda hubadilika) bila kubadilisha muundo.
            var t = el.querySelector('.ch-presence-tx');
            if (t) t.textContent = label(info);
            return;
        }
        el.setAttribute('data-state', state);
        var text = label(info);
        el.innerHTML = dot(state) + '<span class="ch-presence-tx">' + escapeHtml(text) + '</span>';
        el.style.display = text ? '' : 'none';
    }

    function escapeHtml(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    /* Orodha ya mazungumzo: kitone kwenye avatar ya kila mstari wenye data-uid.
       Inaitwa baada ya render yoyote ya inbox; ni idempotent (haiweki mara mbili). */
    function decorate(root) {
        var scope = root || document.getElementById('chatModal') || document;
        if (!scope || !scope.querySelectorAll) return;
        var rows = scope.querySelectorAll('.ch-contact[data-uid], .ch-person-row[data-uid]');
        for (var i = 0; i < rows.length; i++) {
            var row = rows[i];
            var targetUid = row.getAttribute('data-uid');
            if (!targetUid) continue;
            var av = row.querySelector('.ch-cc-avatar');
            if (!av) continue;
            var dotEl = av.querySelector('.ch-presence-dot');
            if (!dotEl) {
                dotEl = document.createElement('i');
                dotEl.className = 'ch-presence-dot ch-presence-dot--unknown';
                av.appendChild(dotEl);
            }
            (function (uidTarget) {
                subscribe(uidTarget, function (info) {
                    var current = av.querySelector('.ch-presence-dot');
                    if (!current) return;
                    current.className = 'ch-presence-dot ch-presence-dot--' + (info ? info.state : 'unknown');
                    current.title = label(info);
                });
            })(targetUid);
        }
    }

    /* --------------------------------------------------------------- life */
    function start() {
        var me = myUid();
        if (!me || !canWrite()) { started = false; return false; }
        if (started && uid === me) return true;
        uid = me;
        started = true;
        deviceOffline = (typeof navigator !== 'undefined' && navigator.onLine === false);
        write(visible() ? 'online' : 'away');
        startHeartbeat();
        if (sweepTimer) clearInterval(sweepTimer);
        // TTL sweep: presence ya mtu iliyoacha ku-update inakuwa offline bila write yoyote.
        sweepTimer = setInterval(notifySubs, SWEEP_MS);
        return true;
    }

    function stop() {
        stopHeartbeat();
        if (sweepTimer) { clearInterval(sweepTimer); sweepTimer = null; }
        subs.forEach(function (entry) { try { if (entry.unsub) entry.unsub(); } catch (e) {} });
        subs.clear();
        started = false;
        uid = null;
    }

    /* Hook ya header: inaitwa na chat shell kila mazungumzo yakifunguliwa. */
    function watchConversation(partnerUid, name) {
        if (!partnerUid) return;
        renderHeader(partnerUid);
        subscribe(partnerUid, paintHeader);
        var nm = document.getElementById('chatWith');
        if (nm && name) nm.textContent = name;
    }

    /* ------------------------------------------------------------ wiring */
    document.addEventListener('skh:auth-ready', function () { start(); });
    window.addEventListener('skh:auth-logout', onLogout);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onPageHide);
    try { if (myUid()) setTimeout(start, 800); } catch (e) {}

    /* Inbox inachorwa upya mara nyingi (93/141); hii inaongeza vitone bila
       kuingia kwenye render ya mtu mwingine. MutationObserver + throttle. */
    var decorateFrame = 0;
    function scheduleDecorate() {
        if (decorateFrame) return;
        decorateFrame = (window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); })(function () {
            decorateFrame = 0;
            try { decorate(); } catch (e) {}
        });
    }
    if (window.MutationObserver) {
        try {
            var mo = new MutationObserver(function () { scheduleDecorate(); });
            var root = document.getElementById('chatModal');
            if (root) mo.observe(root, { childList: true, subtree: true });
        } catch (e) {}
    }

    window.skhPresence = {
        start: start,
        stop: stop,
        subscribe: subscribe,
        stateOf: stateOf,
        label: label,
        decorate: decorate,
        watchConversation: watchConversation,
        setShareLastSeen: setShareLastSeen,
        shareLastSeen: shareLastSeen,
        selfState: function () {
            return {
                state: deviceOffline ? 'offline' : ownState.state,
                deviceOffline: deviceOffline,
                visible: visible(),
                lastSeenMs: ownState.lastSeenMs,
                uid: uid
            };
        },
        diagnostics: function () {
            return {
                started: started,
                uid: uid,
                deviceOnline: (typeof navigator === 'undefined' ? true : navigator.onLine !== false),
                visible: visible(),
                heartbeatMs: HEARTBEAT_MS,
                ttlMs: ONLINE_TTL_MS,
                subscriptions: subs.size,
                shareLastSeen: shareLastSeen(),
                lastError: lastError
            };
        },
        _config: { COLLECTION: COLLECTION, HEARTBEAT_MS: HEARTBEAT_MS, ONLINE_TTL_MS: ONLINE_TTL_MS }
    };
})();
