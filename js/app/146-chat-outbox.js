/* ==== js/app/146-chat-outbox.js ====  [CHAT OUTBOX 2026-12-25]
 * Ujumbe unaotumwa bila mtandao: hifadhi ya kudumu + kutuma upya kwa ID thabiti.
 *
 * HALI ILIYOKUWA: js/app/34-chat-core.js ilikuwa na optimistic send
 * (`core._pendingSends`, bubble `_pending`/`_failed`, na `skhChatRetrySend`),
 * LAKINI zote zilikaa kwenye KUMBUKUMBU pekee:
 *   - ujumbe ulioshindwa ulipotea app ikifungwa au ukurasa ukireload,
 *   - hakuna jaribio la kiotomatiki mtandao uliporudi,
 *   - `skh.addDoc()` ilitumika kwa kila send, yaani ID ya ujumbe ilikuwa ya
 *     bahati nasibu: write iliyofanikiwa lakini jibu lake likapotea kilituma
 *     ujumbe MARA MBILI tukijaribu tena.
 *
 * Hii inaongeza tabaka la kudumu (localStorage) na ID thabiti kwa kila ujumbe.
 * `sendInternal` ilikuwa tayari na msaada wa `opts.docId` (idempotent setDoc) —
 * hivyo hakuna injini ya pili ya kutuma: hii inatumia ile ile iliyopo.
 *
 * Mipaka (kwa uwazi, si kwa kujificha):
 *   - Outbox inatumia `window.skhChatSendMessage` (sendInternal ya 34-chat-core).
 *     Ikiwa haipo (module haijapakiwa), flush inasita na kuripoti.
 *   - Ujumbe wa mfumo (negotiation/order/payment) HAUINGII hapa — wale
 *     wanatakiwa kutoka server/kwa mtiririko wenye state, si retry ya kifaa.
 *   - Hii haitoi "delivered": ✓ inaonyesha backend ilipokea. Delivered/read
 *     zinabaki zikitoka kwenye `deliveredAt`/`lastReadAt` halisi (34-chat-core).
 */
(function () {
    'use strict';

    var LS_KEY = 'skh_chat_outbox_v1';
    var MAX_ENTRIES = 100;
    var MAX_AGE_MS = 24 * 60 * 60 * 1000;   // siku 1, kisha ujumbe hauwi halali tena
    var FLUSH_INTERVAL_MS = 20000;

    var flushing = false;
    var flushTimer = null;
    var lastResult = null;

    function store() {
        try { return window.localStorage; } catch (e) { return null; }
    }

    function readAll() {
        var ls = store();
        if (!ls) return [];
        try {
            var raw = ls.getItem(LS_KEY);
            if (!raw) return [];
            var arr = JSON.parse(raw);
            if (!Array.isArray(arr)) return [];
            var cutoff = Date.now() - MAX_AGE_MS;
            return arr.filter(function (e) { return e && e.id && (e.at || 0) > cutoff; });
        } catch (e) { return []; }
    }

    function writeAll(arr) {
        var ls = store();
        if (!ls) return false;
        try { ls.setItem(LS_KEY, JSON.stringify(arr.slice(-MAX_ENTRIES))); return true; }
        catch (e) { return false; }
    }

    function emit() {
        try {
            document.dispatchEvent(new CustomEvent('skh:outbox-changed', { detail: { count: readAll().length, last: lastResult } }));
        } catch (e) {}
    }

    function myUid() {
        try { return (window.skh && window.skh.currentUser && window.skh.currentUser.uid) || null; } catch (e) { return null; }
    }

    /* ID thabiti: ujumbe ule ule ukiandikwa tena unagonga doc ILE ILE
       (setDoc), hivyo retry haiwezi kuzaa nakala ya pili. */
    function stableId() {
        var me = myUid() || 'anon';
        var rand = Math.random().toString(36).slice(2, 8);
        return 'm_' + String(me).slice(0, 12) + '_' + Date.now().toString(36) + '_' + rand;
    }

    /* Makosa yanayostahili kuhifadhiwa: mtandao/write, si makosa ya mantiki
       (blocked, invalid, not_authenticated) — hayo yasirudiwa milele. */
    var RETRYABLE = ['write_failed', 'exception', 'unavailable', 'deadline-exceeded', 'not_ready'];
    function shouldQueue(res) {
        if (!res || res.ok) return false;
        var err = String(res.error || '');
        var code = String(res.code || '');
        if (/RESOURCE_EXHAUSTED|PERMISSION_DENIED/i.test(code)) return false;
        if (/not_ready|CONVERSATION_NOT_READY/.test(code)) return true;  // listener bado haijafika: hifadhi
        return RETRYABLE.indexOf(err) >= 0
            || /unavailable|deadline|network|offline|WRITE_FAILED/i.test(code);
    }

    function enqueue(entry) {
        if (!entry || !entry.text && !entry.opts) return false;
        var arr = readAll();
        // Same id already queued? Replace it (a retry of the same send).
        var id = entry.id || stableId();
        var existing = arr.filter(function (e) { return e.id === id; })[0];
        if (existing) {
            existing.at = Date.now();
            existing.attempts = existing.attempts || 0;
            existing.lastError = entry.error || existing.lastError || '';
        } else {
            arr.push({
                id: id,
                convId: entry.convId || null,
                partnerUid: entry.partnerUid || null,
                text: entry.text == null ? '' : String(entry.text),
                replyToId: entry.replyToId || null,
                at: Date.now(),
                attempts: 0,
                lastError: entry.error || ''
            });
        }
        var ok = writeAll(arr);
        emit();
        return ok;
    }

    function remove(id) {
        var arr = readAll().filter(function (e) { return e.id !== id; });
        writeAll(arr);
        emit();
    }

    function count() { return readAll().length; }

    function flush() {
        if (flushing) return Promise.resolve({ flushed: 0, skipped: 'busy' });
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            emit();
            return Promise.resolve({ flushed: 0, skipped: 'device_offline' });
        }
        if (typeof window.skhChatSendMessage !== 'function') {
            return Promise.resolve({ flushed: 0, skipped: 'no_sender' });
        }
        var arr = readAll();
        if (!arr.length) return Promise.resolve({ flushed: 0, skipped: 'empty' });
        flushing = true;
        var sent = 0, failed = 0;
        var s = window.skh || {};
        var prevThrottle = s._noChatThrottle;
        s._noChatThrottle = true;   // retry ya queue isikataliwe na throttle ya 1s
        function step(i) {
            if (i >= arr.length) {
                s._noChatThrottle = prevThrottle;
                flushing = false;
                lastResult = { at: new Date().toISOString(), flushed: sent, failed: failed };
                emit();
                return Promise.resolve(lastResult);
            }
            var e = arr[i];
            if (!e.convId || !e.partnerUid) { remove(e.id); return step(i + 1); }
            return Promise.resolve(window.skhChatSendMessage(e.text, {
                conversationId: e.convId,
                partnerUid: e.partnerUid,
                replyToId: e.replyToId || null,
                docId: e.id              // idempotent: no duplicate on retry
            })).then(function (res) {
                if (res && res.ok) { sent++; remove(e.id); return step(i + 1); }
                if (res && (res.error === 'duplicate')) { remove(e.id); return step(i + 1); }
                if (res && res.error === 'rate_limited') {
                    // Rudi baadaye; usiendelee kuvuruga queue.
                    s._noChatThrottle = prevThrottle;
                    flushing = false;
                    lastResult = { at: new Date().toISOString(), flushed: sent, failed: failed, stopped: 'rate_limited' };
                    emit();
                    return Promise.resolve(lastResult);
                }
                failed++;
                var cur = readAll();
                cur.forEach(function (x) {
                    if (x.id === e.id) {
                        x.attempts = (x.attempts || 0) + 1;
                        x.lastError = (res && (res.code || res.error)) || 'unknown';
                        x.at = Date.now();
                    }
                });
                writeAll(cur);
                return step(i + 1);
            }).catch(function () {
                failed++;
                return step(i + 1);
            });
        }
        return step(0);
    }

    function startAutoFlush() {
        if (flushTimer) clearInterval(flushTimer);
        flushTimer = setInterval(function () { flush().catch(function () {}); }, FLUSH_INTERVAL_MS);
    }

    window.addEventListener('online', function () { setTimeout(function () { flush().catch(function () {}); }, 1200); });
    document.addEventListener('skh:auth-ready', function () { setTimeout(function () { flush().catch(function () {}); }, 2500); });
    document.addEventListener('visibilitychange', function () {
        try { if (document.visibilityState === 'visible') flush().catch(function () {}); } catch (e) {}
    });
    try { startAutoFlush(); } catch (e) {}

    window.skhChatOutbox = {
        stableId: stableId,
        shouldQueue: shouldQueue,
        enqueue: enqueue,
        remove: remove,
        count: count,
        list: readAll,
        flush: flush,
        diagnostics: function () {
            return {
                count: count(),
                flushing: flushing,
                deviceOnline: (typeof navigator === 'undefined' ? true : navigator.onLine !== false),
                senderAvailable: typeof window.skhChatSendMessage === 'function',
                lastResult: lastResult,
                entries: readAll().map(function (e) {
                    return { id: e.id, convId: e.convId, attempts: e.attempts || 0, lastError: e.lastError || '', at: e.at };
                })
            };
        },
        _config: { LS_KEY: LS_KEY, MAX_ENTRIES: MAX_ENTRIES, MAX_AGE_MS: MAX_AGE_MS, FLUSH_INTERVAL_MS: FLUSH_INTERVAL_MS }
    };
})();
