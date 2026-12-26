/* ==== js/app/34-chat-core.js ====
   SOKOHAI — COMMERCE CHAT CORE (Phase 2–4)
   ------------------------------------------------------------
   Mkakati (ADDITIVE, haubadili mifumo iliyopo):
   - Tunatumia collection MPYA `conversations` (na subcollection `messages`)
     yenye mfano wa conversation halisi (participants, related, unread,
     lastReadAt, typing) — badala ya kuendelea kutegemea meseji tambarare
     za `chats` pekee.
   - Backward-compatible: kila ujumbe mpya unaandikwa PIA kwenye `chats`
     (dual-write) ili UI ya zamani / wateja wa zamani waendelee kuona.
   - `sendMessage`, `openChatList`, `openChatWithUser`, `resumeChat`, `startChat` zina-override hapa ili kutoa uzoefu mpya (reply/edit/
     delete/copy, read receipts, typing, inbox yenye tabs, kadi za
     bidhaa/oda/usafirishaji) BILA kugusa faili za zamani.
   - Arifa: tunatumia mfumo ULIOPO wa `notifications` (skhEngageSendNotif
     ikiwa ipo; la sivyo andika moja kwa moja) — hakuna mfumo mpya.
   - Malipo/Uwasilishaji: chat HAIBADILISHI payment/delivery state —
     kadi za oda/usafirishaji zinafungua UI halisi iliyopo.
   - Tokeni za Pickup/Handover HAZIANDIKWI kwenye chat kamwe.
   ============================================================ */
import { skh } from './00-bootstrap.js';

(function () { 'use strict';

    // ---------- Tafsiri (lugha moja kwa wakati) ----------
    function T(key, en, vars) {
        var s = null;
        try { if (window.t) s = window.t(key, vars); } catch (e) {}
        if (!s || s === key) {
            s = en;
            if (vars) Object.keys(vars).forEach(function (k) { s = String(s).split('{' + k + '}').join(vars[k]); });
        }
        return s;
    }

    function nowIso() { return new Date().toISOString(); }
    var skhConfirm = function (msg, opts) {
        if (typeof window !== 'undefined' && typeof window.skhConfirm === 'function') return window.skhConfirm(msg, opts);
        if (typeof globalThis !== 'undefined' && typeof globalThis.skhConfirm === 'function') return globalThis.skhConfirm(msg, opts);
        return Promise.resolve(typeof confirm === 'function' ? confirm(msg) : true);
    };
    function esc(s) { return skh.skhEscape(s == null ? '' : String(s)); }
    function jsEsc(s) { return skh.skhJsEsc(s == null ? '' : String(s)); }
    function myUid() { return (skh.currentUser && skh.currentUser.uid) || null; }

    /* [CHAT AUTHORITY 2026-09-22]
       Lifecycle moja ya direct chat. Repair layers hazipaswi tena kubadilisha
       loader/composer kwa timers zao. State hii ndiyo source of truth ya UI. */
    var CHAT_STATES = { IDLE: 'IDLE', CONNECTING: 'CONNECTING', READY: 'READY', EMPTY: 'EMPTY', ERROR: 'ERROR', RETRYING: 'RETRYING' };
    var chatOpenSeq = 0;
    /* [NAV 2026-11-13] Back/Esc/tab ikifunga chat wakati mazungumzo bado yanafunguliwa (async),
       sehemu ya mwisho ya kufungua ilikuwa inafunga ukurasa uliorudiwa (inbox/bidhaa) na kuonyesha
       chat tena. 56-nav-back inaita hii ili ufunguaji huo wa zamani ujikatae wenyewe. */
    window.skhChatCancelPendingOpen = function () { chatOpenSeq++; };
    function chatErrorCode(err, area) {
        var raw = String((err && (err.code || err.message)) || '').toLowerCase();
        if (raw.indexOf('permission-denied') !== -1 || raw.indexOf('insufficient permission') !== -1) return 'PERMISSION_DENIED';
        if (raw.indexOf('unauth') !== -1) return 'AUTH_FAILURE';
        if (raw.indexOf('unavailable') !== -1 || raw.indexOf('network') !== -1 || raw.indexOf('offline') !== -1) return 'FIREBASE_UNAVAILABLE';
        if (raw.indexOf('partner') !== -1) return 'PARTNER_MISSING';
        if (raw.indexOf('conversation') !== -1) return 'CONVERSATION_MISSING';
        return area || 'CHAT_UNKNOWN';
    }
    function chatLog(area, err, meta) {
        try { console.error('[SOKOHAI][' + area + ']', { code: chatErrorCode(err, area), error: err, meta: meta || null }); } catch (e) {}
    }
    function setChatState(state, detail) {
        var core = skh.chatCore || (skh.chatCore = {});
        core.state = state;
        core.error = detail || null;
        var modal = document.getElementById('chatModal');
        var host = document.getElementById('chatMessages');
        var composer = document.getElementById('chatComposer');
        if (modal) modal.setAttribute('data-state', String(state || '').toLowerCase());
        if (composer) {
            var enabled = state === CHAT_STATES.READY || state === CHAT_STATES.EMPTY;
            composer.style.opacity = enabled ? '1' : '.72';
            composer.style.pointerEvents = enabled ? 'auto' : 'none';
            var input = document.getElementById('chatInput');
            if (input) input.disabled = !enabled;
        }
        if (!host) return;
        host.classList.remove('ch-loading', 'ch-empty', 'ch-error');
        if (state === CHAT_STATES.CONNECTING || state === CHAT_STATES.RETRYING) host.classList.add('ch-loading');
        else if (state === CHAT_STATES.EMPTY) host.classList.add('ch-empty');
        else if (state === CHAT_STATES.ERROR) host.classList.add('ch-error');
        renderChatStatePanel(state);
    }

    // [CHAT UI 2026-12-24] Shared loading state for EVERY chat surface.
    // The inbox loading spinner used to be duplicated as raw inline HTML in
    // js/app/93-chat-inbox-repair.js with a hard-coded label, while the
    // conversation had no loading state at all. One renderer, one place.
    // It only ever writes a spinner and a localised label — no data, no state,
    // no network claim.
    window.skhChatRenderLoading = function (host, opts) {
        if (!host) return null;
        var o = opts || {};
        var existing = host.querySelector('.ch-state-panel--loading');
        if (existing) return existing;
        var panel = document.createElement('div');
        panel.className = 'ch-state-panel ch-state-panel--loading';
        panel.setAttribute('role', 'status');
        panel.setAttribute('aria-live', 'polite');
        var spin = document.createElement('div');
        spin.className = 'ch-state-spin';
        spin.setAttribute('aria-hidden', 'true');
        var txt = document.createElement('p');
        txt.textContent = o.label || T('ch_state_loading', 'Inapakia mazungumzo...');
        panel.appendChild(spin);
        panel.appendChild(txt);
        // Ongeza tu — usifute chochote kilichoandikwa. Wazungumzaji wanaangalia
        // kabla (renderChatStatePanel) kabla ya kuita hii.
        host.appendChild(panel);
        return panel;
    };

    // [CHAT UI 2026-12-24] Loading-state panel.
    // Kabla ya hii, hali ya "inapakia" ilionyesha background pekee (#chatMessages
    // .ch-loading) bila ujumbe wowote kwa mtumiaji — mtumiaji aliona uso wazi.
    // Sasa kuna panel yenye maandishi yanayotafsiriwa (T) na spinner.
    // Haina data yoyote: haielezi sentasi, hali ya mtandao, wala ujumbe.
    // Inaondoka mara tu hali inapoisha READY/EMPTY, na renderMessageList
    // inaichanganya nje yake wakati mazungumzo yanapowasili.
    function renderChatStatePanel(state) {
        var host = document.getElementById('chatMessages');
        if (!host) return;
        var existing = host.querySelector('.ch-state-panel--loading');
        var loading = state === CHAT_STATES.CONNECTING || state === CHAT_STATES.RETRYING;
        if (!loading) { if (existing) existing.remove(); return; }
        if (existing) return;
        // Usifunike mazungumzo yaliyopo tayari kwenye skrini.
        if (host.querySelector('.ch-msg')) return;
        // The renderer lives in this same file, so it is always available here.
        window.skhChatRenderLoading(host, { label: T('ch_state_loading', 'Inapakia mazungumzo...') });
    }
    window.skhChatState = CHAT_STATES;
    window.skhChatGetState = function () { return (skh.chatCore && skh.chatCore.state) || CHAT_STATES.IDLE; };

    function waitForChatAuth() {
        if (skh.currentUser && skh.currentUser.uid) return Promise.resolve(skh.currentUser);
        try {
            if (skh.auth && skh.auth.currentUser) {
                skh.currentUser = skh.auth.currentUser;
                return Promise.resolve(skh.currentUser);
            }
        } catch (e) {}
        if (skh.__authResolved === true) return Promise.resolve(null);
        return new Promise(function (resolve) {
            var done = false;
            var timer = null;
            function finish(user) {
                if (done) return;
                done = true;
                if (timer) clearTimeout(timer);
                document.removeEventListener('skh:auth-ready', onReady);
                resolve(user || skh.currentUser || (skh.auth && skh.auth.currentUser) || null);
            }
            function onReady(ev) { finish(ev && ev.detail && ev.detail.user); }
            document.addEventListener('skh:auth-ready', onReady);
            timer = setTimeout(function () { finish(null); }, 10000);
        });
    }

    function stopDirectChatListeners() {
        if (skh.chatCoreUnsub) { try { skh.chatCoreUnsub(); } catch (e) {} skh.chatCoreUnsub = null; }
        if (skh.chatCoreConvUnsub) { try { skh.chatCoreConvUnsub(); } catch (e) {} skh.chatCoreConvUnsub = null; }
        if (listenWatch) { try { clearTimeout(listenWatch); } catch (e) {} listenWatch = null; }
        try { if (typeof window.skhNegoUnsubscribeAll === 'function') window.skhNegoUnsubscribeAll(); } catch (e) {}
    }

    function myName() {
        if (skh.currentUser && skh.currentUser.displayName) return skh.currentUser.displayName;
        if (skh.currentUser && skh.currentUser.email) return skh.currentUser.email.split('@')[0];
        return 'Mimi';
    }
    function truncate(s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
    function fmtTime(iso) {
        if (typeof window.skhChatTime === 'function') return window.skhChatTime(iso);
        try { var d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleTimeString(); } catch (e) { return ''; }
    }

    // ---------- Arifa (reuse) ----------
    function notify(uid, title, body, type, meta) {
        if (!uid) return Promise.resolve();
        if (typeof window.skhEngageSendNotif === 'function') {
            try { return window.skhEngageSendNotif(uid, title, body, type || 'chat', meta || {}); } catch (e) {}
        }
        try {
            return skh.addDoc(skh.collection(skh.db, 'notifications'), Object.assign({
                userId: uid, title: title, body: body, createdAt: nowIso(), read: false, type: type || 'chat'
            }, meta || {}));
        } catch (e) { return Promise.resolve(); }
    }

    // ---------- ID ya conversation (deterministic & canonical) ----------
    function sanitizeCtx(c) { return String(c || '').replace(/[^A-Za-z0-9_-]/g, ''); }
    function convIdFor(partnerUid, ctx) {
        var me = myUid();
        partnerUid = partnerUid == null ? '' : String(partnerUid).trim();
        if (!me || !partnerUid || partnerUid === 'undefined' || partnerUid === 'null' || partnerUid === me) return null;
        var sorted = [String(me), partnerUid].sort().join('_');
        return 'conv_' + sorted;
    }
    window.skhChatConvId = convIdFor;

    // ---------- Meta ya mshiriki (snapshot ndogo) ----------
    async function participantMeta(uid) {
        // [NAME FIX 2026-11] Tumia mlolongo mzima wa vyanzo (kadi -> users -> tangazo)
        var name = '', photo = '', role = 'user', verified = false;
        try {
            var s = await skh.getUserCard(uid);
            if (s && s.exists && s.exists()) {
                var u = s.data() || {};
                name = pickPersonName(u);
                photo = pickPersonPhoto(u);
                role = u.role || 'user';
                verified = !!(u.verificationStatus === 'verified' || u.verified === true);
            }
        } catch (e) { /* fallback */ }
        if (!name) {
            try {
                var resolved = await window.skhChatPersonName(uid, true);
                if (resolved) name = resolved;
            } catch (e2) {}
        }
        if (!name) name = 'Mwanachama SokoHai';
        return { uid: uid, name: name, photo: photo, role: role, verified: verified };
    }

    /* =====================================================================
       [NAME FIX 2026-11] Jina HALISI la mtu — si "Mawasiliano".
       Zamani jina lilinunuliwa kutoka `participantMeta` pekee, ambayo
       hujazwa kutoka `userCards` (projection inayohitaji backfill ya admin).
       Kadi zikiwa hazijajazwa, KILA mazungumzo yalionyesha "Mawasiliano".
       Sasa tuna mlolongo wa vyanzo, kwa gharama ndogo na cache:
         1) meta ya conversation iliyopo kwenye orodha
         2) kadi ya umma  userCards/{uid}
         3) hati ya mtumiaji users/{uid}      (ikikataliwa — endelea)
         4) tangazo la mtu: products/services/drivers (jina la mmiliki)
       ===================================================================== */
    var GENERIC_PERSON_NAMES = {
        '': 1, 'mawasiliano': 1, 'mwanachama': 1, 'mwanachama sokohai': 1, 'mtu': 1,
        'mteja': 1, 'mgeni': 1, 'user': 1, 'unknown': 1, 'undefined': 1, 'null': 1,
        'seller': 1, 'buyer': 1, 'muuzaji': 1, 'mnunuzi': 1, 'msafirishaji': 1,
        'contact': 1, 'mawasiliano ya biashara': 1
    };
    function isGenericName(name, uid) {
        var s = String(name == null ? '' : name).trim().toLowerCase();
        if (!s) return true;
        if (uid && s === String(uid).trim().toLowerCase()) return true;
        return Object.prototype.hasOwnProperty.call(GENERIC_PERSON_NAMES, s);
    }
    window.skhChatIsGenericName = isGenericName;
    var PERSON_NAME_KEYS = ['displayName', 'fullName', 'name', 'storeName', 'shopName',
        'businessName', 'sellerName', 'providerName', 'driverName', 'ownerName', 'companyName', 'username'];
    function pickPersonName(d) {
        if (!d || typeof d !== 'object') return '';
        for (var i = 0; i < PERSON_NAME_KEYS.length; i++) {
            var v = d[PERSON_NAME_KEYS[i]];
            if (typeof v === 'string' && v.trim() && !isGenericName(v)) return v.trim();
        }
        return '';
    }
    function pickPersonPhoto(d) {
        if (!d || typeof d !== 'object') return '';
        return String(d.photoURL || d.profileImage || d.photo || d.logo || d.avatar || d.image || '');
    }
    var personCache = {};
    var personInflight = {};
    function cachedPersonName(uid) {
        var c = personCache[uid];
        if (c && c.name && !isGenericName(c.name, uid)) return c.name;
        try {
            var hit = (inboxItems || []).filter(function (x) { return x && x.otherUid === uid; })[0];
            if (hit && !isGenericName(hit.name, uid)) return hit.name;
        } catch (e) {}
        return '';
    }
    async function lookupListingOwnerName(uid) {
        var tries = [['products', 'userId'], ['products', 'sellerId'],
                     ['services', 'userId'], ['drivers', 'userId'], ['drivers', 'driverId']];
        for (var i = 0; i < tries.length; i++) {
            try {
                var q = skh.query(skh.collection(skh.db, tries[i][0]), skh.where(tries[i][1], '==', uid), skh.limit(1));
                var snap = await skh.getDocs(q);
                var found = '';
                if (snap && snap.forEach) {
                    snap.forEach(function (d) { if (!found) found = pickPersonName(d.data() || {}); });
                }
                if (found) return found;
            } catch (e) { /* index/permission — jaribu inayofuata */ }
        }
        return '';
    }
    function applyPersonToUI(uid, person) {
        if (!uid || !person || !person.name) return;
        var core = skh.chatCore || {};
        var changed = false;
        if (core.partnerUid === uid && isGenericName(core.partnerName, uid)) {
            core.partnerName = person.name; changed = true;
        }
        var cw = document.getElementById('chatWith');
        if (cw && (core.partnerUid === uid) && isGenericName(cw.textContent, uid)) {
            cw.textContent = person.name; changed = true;
        }
        if (changed) {
            skh.chatPartner = person.name;
            try {
                if (typeof window.skhSetChatHeaderAvatar === 'function') {
                    window.skhSetChatHeaderAvatar(uid, person.photo || null, person.name);
                }
            } catch (e0) {}
        }
        // Sasisha safu ya orodha ikiwa jina lake lilikuwa la jumla
        var touched = false;
        try {
            (inboxItems || []).forEach(function (it) {
                if (it && it.otherUid === uid && isGenericName(it.name, uid)) {
                    it.name = person.name; if (person.photo) it.photo = person.photo; touched = true;
                }
            });
        } catch (e1) {}
        if (touched) scheduleInboxRefresh();
        try {
            if (typeof window.__skhInbox93ApplyName === 'function') {
                window.__skhInbox93ApplyName(uid, person.name, person.photo || '');
            }
        } catch (e93) {}
    }
    var inboxRefreshTimer = null;
    function scheduleInboxRefresh() {
        if (inboxRefreshTimer) return;
        inboxRefreshTimer = setTimeout(function () {
            inboxRefreshTimer = null;
            try {
                var cl = document.getElementById('chatListModal');
                if (cl && getComputedStyle(cl).display !== 'none') renderInbox();
                if (typeof window.skhChatRenderSidePane === 'function') window.skhChatRenderSidePane();
            } catch (e) {}
        }, 220);
    }
    window.skhChatPersonName = function (uid, force) {
        uid = String(uid || '').trim();
        if (!uid) return Promise.resolve('');
        if (!force) {
            var hit = cachedPersonName(uid);
            if (hit) return Promise.resolve(hit);
        }
        if (personInflight[uid]) return personInflight[uid];
        personInflight[uid] = (async function () {
            var name = '', photo = '';
            // 2) kadi ya umma
            try {
                var card = await skh.getUserCard(uid);
                if (card && card.exists && card.exists()) {
                    var d = card.data() || {};
                    name = pickPersonName(d); photo = pickPersonPhoto(d);
                }
            } catch (e2) {}
            // 3) hati ya mtumiaji — [2026-11-06 privacy] ni hati YAKO tu; ya mtu
            //    mwingine ni ya faragha (users/{id}) na hutumii kadi ya umma badala yake.
            if (!name && uid === myUid()) {
                try {
                    var us = await skh.getDoc(skh.doc(skh.db, 'users', uid)); // own profile only
                    if (us && us.exists && us.exists()) {
                        var ud = us.data() || {};
                        name = pickPersonName(ud); photo = photo || pickPersonPhoto(ud);
                    }
                } catch (e3) {}
            }
            // 4) tangazo la mtu (mmiliki wa bidhaa/huduma/usafiri)
            if (!name) { try { name = await lookupListingOwnerName(uid); } catch (e4) {} }
            if (name) {
                personCache[uid] = { name: name, photo: photo, at: Date.now() };
                try { applyPersonToUI(uid, personCache[uid]); } catch (e5) {}
            }
            delete personInflight[uid];
            return name;
        })();
        return personInflight[uid];
    };
    // Jaza majina yaliyokosekana chinichini (bila kuzuia orodha).
    function fillInboxNamesInBackground(items) {
        var todo = (items || []).filter(function (it) {
            return it && it.otherUid && it.kind !== 'group' && isGenericName(it.name, it.otherUid);
        }).slice(0, 25);
        if (!todo.length) return;
        var i = 0;
        function next() {
            if (i >= todo.length) return;
            var it = todo[i++];
            window.skhChatPersonName(it.otherUid).catch(function () {}).then(function () {
                setTimeout(next, 60);
            });
        }
        for (var k = 0; k < 3; k++) next();   // concurrency ndogo
    }

    // ---------- Hakikisha conversation ipo ----------
    async function ensureConversation(partnerUid, opts) {
        opts = opts || {};
        var me = myUid();
        var id = convIdFor(partnerUid, opts.ctx || '');
        if (!me) throw Object.assign(new Error('CHAT_AUTH: current user UID missing'), { code: 'chat/auth-missing' });
        if (!partnerUid || !id) throw Object.assign(new Error('CHAT_PARTNER: partner UID invalid'), { code: 'chat/partner-missing' });
        var ref = skh.doc(skh.db, 'conversations', id);
        try {
            var snap = await skh.getDoc(ref);
            if (snap && snap.exists && snap.exists()) {
                var existing = snap.data() || {};
                if (!Array.isArray(existing.participants) || existing.participants.indexOf(me) === -1 || existing.participants.indexOf(partnerUid) === -1) {
                    throw Object.assign(new Error('CHAT_CONVERSATION: participant contract mismatch'), { code: 'chat/conversation-participants' });
                }
                return { id: id, ref: ref, data: existing, created: false };
            }
            var metas = await Promise.all([participantMeta(me), participantMeta(partnerUid)]);
            var meta = {}; meta[metas[0].uid] = metas[0]; meta[metas[1].uid] = metas[1];
            var related = opts.related || scopedRelatedForPartner(partnerUid) || null;
            var unread = {}; unread[me] = 0; unread[partnerUid] = 0;
            var createdDoc = {
                type: opts.type || 'direct', participants: [me, partnerUid].sort(), participantMeta: meta,
                related: related, lastMessage: null, lastMessageAt: null, unread: unread,
                lastReadAt: {}, typing: null, createdAt: nowIso(), updatedAt: nowIso(), status: 'active'
            };
            var finalData = createdDoc;
            var created = true;
            if (typeof skh.runTransaction === 'function') {
                await skh.runTransaction(skh.db, async function (tx) {
                    var current = await tx.get(ref);
                    if (current && current.exists && current.exists()) {
                        finalData = current.data() || {};
                        created = false;
                    } else {
                        tx.set(ref, createdDoc);
                    }
                });
            } else {
                // Compatibility environments bila transaction: setDoc promise
                // yenyewe ndiyo confirmation; failure hairuhusiwi kumezwa.
                await skh.setDoc(ref, createdDoc);
                finalData = createdDoc;
            }
            if (!Array.isArray(finalData.participants) || finalData.participants.indexOf(me) === -1 || finalData.participants.indexOf(partnerUid) === -1) {
                throw Object.assign(new Error('CHAT_CONVERSATION: participant contract mismatch'), { code: 'chat/conversation-participants' });
            }
            return { id: id, ref: ref, data: finalData, created: created };
        } catch (e) {
            chatLog('CHAT_CONVERSATION', e, { conversationId: id, partnerUid: partnerUid });
            throw e;
        }
    }

    // ---------- Dual-write kwenye `chats` (legacy compat) ----------
    function writeLegacy(msg, preview, partnerUid, partnerName) {
        var me = myUid();
        var myEmail = (skh.currentUser && skh.currentUser.email || '').toLowerCase();
        var theirEmail = (skh.currentChatEmail || '').toLowerCase();
        try {
            var refId = (msg.productRef && msg.productRef.id) || (msg.serviceRef && msg.serviceRef.id) || (msg.transportRef && msg.transportRef.id) || msg.productId || msg.serviceId || msg.transportId || null;
            var snapTitle = (msg.productSnapshot && msg.productSnapshot.title) || (msg.serviceSnapshot && msg.serviceSnapshot.title) || (msg.transportSnapshot && msg.transportSnapshot.title) || msg.productTitle || msg.serviceTitle || msg.transportTitle || null;
            var snapImg = (msg.productSnapshot && msg.productSnapshot.image) || (msg.serviceSnapshot && msg.serviceSnapshot.image) || msg.productImg || null;
            var refCol = (msg.productRef && msg.productRef.collection) || (msg.serviceRef && msg.serviceRef.collection) || (msg.transportRef && msg.transportRef.collection) || msg.productCollection || null;
            var snapSeller = (msg.productSnapshot && msg.productSnapshot.sellerId) || (msg.serviceSnapshot && msg.serviceSnapshot.sellerId) || (msg.transportSnapshot && msg.transportSnapshot.sellerId) || msg.sellerUid || null;
            return skh.addDoc(skh.collection(skh.db, 'chats'), {
                text: msg.mediaReference ? (' Attachment: ' + msg.mediaReference) : preview,
                sender: myEmail,
                receiver: theirEmail,
                senderUid: me,
                receiverUid: partnerUid,
                senderName: msg.senderName || myName(),
                receiverName: partnerName || 'Mawasiliano',
                createdAt: msg.createdAt || nowIso(),
                productId: refId,
                productTitle: snapTitle,
                productImg: snapImg,
                productCollection: refCol,
                sellerUid: snapSeller,
                conversationId: (skh.chatCore && skh.chatCore.convId) || null
            });
        } catch (e) { return Promise.resolve(); }
    }

    // ---------- Block ----------
    async function blockedByMe(uid) {
        var me = myUid();
        if (!me || !uid) return false;
        try {
            var s = await skh.getDoc(skh.doc(skh.db, 'chatBlocks', me + '__' + uid));
            return !!(s && s.exists && s.exists());
        } catch (e) { return false; }
    }
    async function blockedByThem(uid) {
        var me = myUid();
        if (!me || !uid) return false;
        try {
            var s = await skh.getDoc(skh.doc(skh.db, 'chatBlocks', uid + '__' + me));
            return !!(s && s.exists && s.exists());
        } catch (e) { return false; }
    }
    window.skhChatBlockedByMe = blockedByMe;
    async function isBlockedEither(uid) {
        return (await blockedByMe(uid)) || (await blockedByThem(uid));
    }

    // ---------- Tuma ujumbe ----------
    async function sendInternal(text, opts) {
        opts = opts || {};
        var me = myUid();
        var core = skh.chatCore || {};
        
        // [PHASE 5 EMERGENCY REPAIR] Fallback recovery ya partnerUid na convId
        var partnerUid = opts.partnerUid || core.partnerUid || skh.currentChatUid;
        var convId = opts.conversationId || core.convId || (partnerUid ? convIdFor(partnerUid, '') : null);

        // Hakikisha core inarekebishwa ikiwa ilikosa fields
        if (partnerUid && (!core.partnerUid || !core.convId)) {
            skh.chatCore = Object.assign(core, { partnerUid: partnerUid, convId: convId });
        }

        if (!me) { chatLog('CHAT_AUTH', new Error('Current user missing')); return { ok: false, error: 'not_authenticated', code: 'AUTH_FAILURE' }; }
        if (!partnerUid || !convId) {
            chatLog('CHAT_PARTNER', new Error('Partner or conversation missing'), { partnerUid: partnerUid, conversationId: convId });
            return { ok: false, error: 'no_partner', code: !partnerUid ? 'PARTNER_MISSING' : 'CONVERSATION_MISSING' };
        }
        // Composer ya mtumiaji husubiri first snapshot; matukio ya mfumo
        // (negotiation/order) yanaweza kuandikwa mara parent conversation
        // imethibitishwa — mtumiaji asilazimishwe kutuma ujumbe wa kawaida kwanza.
        if (core.state === CHAT_STATES.ERROR
            || (!opts.system && (core.state === CHAT_STATES.CONNECTING || core.state === CHAT_STATES.RETRYING))) {
            return { ok: false, error: 'not_ready', code: 'CONVERSATION_NOT_READY' };
        }
        text = text == null ? '' : String(text);
        if (!opts.system && !opts.type && !text.trim()) return { ok: false, error: 'invalid_payload', code: 'INVALID_PAYLOAD' };
        if (text.length > 10000) return { ok: false, error: 'invalid_payload', code: 'INVALID_PAYLOAD' };

        /* [SEND-FIX 2026-09-21] Block-check (getDocs 2x) IMEHAMISHWA chini:
           kwanza onyesha ujumbe (optimistic), kisha thibitisha block kwa
           cache ya 60s — mtumaji asingoje mtandao kuona alichotuma. */

        // [ANTI-SPAM 2026-09] Rate limit (1 ujumbe / sekunde) + duplicate (3s).
        // [COMMERCE] Matukio ya MFUMO (ofa/oda/malipo) hayapitiwi kizingiti —
        // huandaliwa na programu kwa mlolongo (k.m. oda mara baada ya makubaliano).
        var nowTs = Date.now();
        if (!skh._noChatThrottle && !opts.system) {
            var last = core._lastSend || 0;
            if (nowTs - last < 1000) { alert(T('ch_slow_down', 'Unatuma haraka sana. Subiri kidogo.')); return { ok: false, error: 'rate_limited' }; }
            if (opts.type !== 'image' && opts.type !== 'video' && opts.type !== 'audio' && opts.type !== 'file') {
                var dupKey = String(text || '').trim();
                if (dupKey && core._lastText === dupKey && nowTs - (core._lastTextAt || 0) < 3000) {
                    alert(T('ch_duplicate', 'Ujumbe unaorudiwa umerukwa.')); return { ok: false, error: 'duplicate' };
                }
                core._lastText = dupKey; core._lastTextAt = nowTs;
            }
        }
        if (!opts.system) core._lastSend = nowTs;

        var type = opts.type || 'text';
        var msg = { senderId: me, type: type, createdAt: nowIso(), readBy: [me], replyToId: opts.replyToId || null, system: !!opts.system };
        var previewText = text;

        // Bidhaa / Huduma / Usafiri iliyoambatishwa (product/service/transport chat) inakuwa ujumbe wa aina husika.
        // [CTX-LEAK FIX] Ambatisha TU ikiwa partner au mimi ndiye mmiliki wa kipengele —
        // pande zote (mnunuzi na muuzaji) zinaona na kutuma kadi sahihi.
        var pOwner = (skh.activeChatProduct && ctxOwnerOf(skh.activeChatProduct)) || null;
        var sOwner = (skh.activeChatService && ctxOwnerOf(skh.activeChatService)) || null;
        var tOwner = (skh.activeChatTransport && ctxOwnerOf(skh.activeChatTransport)) || null;

        var commercePatch = null;

        if (skh.activeChatProduct && skh.activeChatProduct.id && !opts.type
            && (pOwner === partnerUid || pOwner === me || !pOwner)) {
            type = 'product';
            msg.type = type;
            var prodCol = skh.activeChatProduct.collectionName || skh.currentFeedCollection || 'products';
            msg.productRef = { id: skh.activeChatProduct.id, collection: prodCol };
            msg.productSnapshot = {
                title: skh.activeChatProduct.title || skh.activeChatProduct.itemTitle || 'Bidhaa',
                price: skh.activeChatProduct.price != null ? skh.activeChatProduct.price : null,
                image: skh.activeChatProduct.image || (skh.activeChatProduct.images && skh.activeChatProduct.images[0]) || skh.activeChatProduct.photo || '',
                sellerId: skh.activeChatProduct.userId || pOwner || null,
                sellerName: skh.activeChatProduct.ownerName || ''
            };
            msg.text = text || '';
            previewText = 'Bidhaa: ' + (msg.productSnapshot.title || 'Bidhaa');
            commercePatch = {
                productId: skh.activeChatProduct.id,
                productCollection: prodCol,
                productTitle: msg.productSnapshot.title,
                productPrice: msg.productSnapshot.price,
                productImage: msg.productSnapshot.image,
                sellerId: msg.productSnapshot.sellerId,
                buyerId: (msg.productSnapshot.sellerId === me ? partnerUid : me)
            };
        } else if (skh.activeChatService && skh.activeChatService.id && !opts.type
            && (sOwner === partnerUid || sOwner === me || !sOwner)) {
            type = 'service';
            msg.type = type;
            var servCol = skh.activeChatService.collectionName || 'services';
            msg.serviceRef = { id: skh.activeChatService.id, collection: servCol };
            msg.serviceSnapshot = {
                title: skh.activeChatService.title || skh.activeChatService.itemTitle || skh.activeChatService.serviceName || 'Huduma',
                price: skh.activeChatService.price != null ? skh.activeChatService.price : null,
                image: skh.activeChatService.image || (skh.activeChatService.images && skh.activeChatService.images[0]) || skh.activeChatService.photo || '',
                scope: skh.activeChatService.scope || skh.activeChatService.description || '',
                sellerId: skh.activeChatService.userId || skh.activeChatService.providerId || sOwner || null,
                sellerName: skh.activeChatService.ownerName || ''
            };
            msg.text = text || '';
            previewText = 'Huduma: ' + (msg.serviceSnapshot.title || 'Huduma');
            commercePatch = {
                serviceId: skh.activeChatService.id,
                serviceCollection: servCol,
                serviceTitle: msg.serviceSnapshot.title,
                servicePrice: msg.serviceSnapshot.price,
                serviceImage: msg.serviceSnapshot.image,
                serviceScope: msg.serviceSnapshot.scope,
                sellerId: msg.serviceSnapshot.sellerId,
                buyerId: (msg.serviceSnapshot.sellerId === me ? partnerUid : me)
            };
        } else if (skh.activeChatTransport && skh.activeChatTransport.id && !opts.type
            && (tOwner === partnerUid || tOwner === me || !tOwner)) {
            type = 'transport';
            msg.type = type;
            var tCol = skh.activeChatTransport.collectionName || skh.activeChatTransport.collection || 'ride_requests';
            msg.transportRef = { id: skh.activeChatTransport.id, collection: tCol };
            msg.transportSnapshot = {
                title: skh.activeChatTransport.title || skh.activeChatTransport.cargoName || 'Usafiri',
                price: skh.activeChatTransport.price != null ? skh.activeChatTransport.price : (skh.activeChatTransport.fare != null ? skh.activeChatTransport.fare : null),
                fare: skh.activeChatTransport.fare != null ? skh.activeChatTransport.fare : (skh.activeChatTransport.price != null ? skh.activeChatTransport.price : null),
                route: skh.activeChatTransport.route || { from: skh.activeChatTransport.fromLocation || skh.activeChatTransport.pickupRegion || '', to: skh.activeChatTransport.toLocation || skh.activeChatTransport.destinationRegion || '' },
                fromLocation: skh.activeChatTransport.fromLocation || skh.activeChatTransport.pickupRegion || '',
                toLocation: skh.activeChatTransport.toLocation || skh.activeChatTransport.destinationRegion || '',
                packageDescription: skh.activeChatTransport.packageDescription || '',
                vehicleType: skh.activeChatTransport.vehicleType || '',
                sellerId: skh.activeChatTransport.userId || skh.activeChatTransport.providerId || skh.activeChatTransport.driverId || tOwner || null,
                sellerName: skh.activeChatTransport.driverName || skh.activeChatTransport.ownerName || ''
            };
            msg.text = text || '';
            previewText = 'Usafiri: ' + (msg.transportSnapshot.title || 'Usafiri');
            commercePatch = {
                transportId: skh.activeChatTransport.id,
                transportCollection: tCol,
                transportTitle: msg.transportSnapshot.title,
                transportFare: msg.transportSnapshot.fare,
                transportFrom: msg.transportSnapshot.fromLocation,
                transportTo: msg.transportSnapshot.toLocation,
                sellerId: msg.transportSnapshot.sellerId,
                buyerId: (msg.transportSnapshot.sellerId === me ? partnerUid : me)
            };
        } else if (type === 'text') {
            msg.text = text;
        } else {
            msg.text = text || '';
            if (opts.product) { msg.productRef = opts.product.ref; msg.productSnapshot = opts.product.snapshot; previewText = 'Bidhaa: ' + (opts.product.snapshot && opts.product.snapshot.title || 'Bidhaa'); }
            if (opts.service) { msg.serviceRef = opts.service.ref; msg.serviceSnapshot = opts.service.snapshot; previewText = 'Huduma: ' + ((opts.service.snapshot && opts.service.snapshot.title) || 'Huduma'); }
            if (opts.transport) { msg.transportRef = opts.transport.ref; msg.transportSnapshot = opts.transport.snapshot; previewText = 'Usafiri: ' + ((opts.transport.snapshot && opts.transport.snapshot.title) || 'Usafiri'); }
            if (opts.order) { msg.orderRef = { orderId: opts.order.orderId }; msg.orderSnapshot = opts.order.snapshot; previewText = 'Oda: ' + ((opts.order.snapshot && opts.order.snapshot.orderId) || 'Oda'); }
            if (opts.delivery) { msg.deliveryRef = { deliveryId: opts.delivery.deliveryId }; msg.deliverySnapshot = opts.delivery.snapshot; previewText = 'Usafirishaji: ' + ((opts.delivery.snapshot && opts.delivery.snapshot.cargoName) || 'Usafirishaji'); }
            if (opts.offerId) { msg.offerId = opts.offerId; if (opts.offer) msg.offerSnapshot = opts.offer.snapshot; previewText = 'Ofa: ' + ((opts.offer && opts.offer.snapshot && opts.offer.snapshot.productTitle) || T('ch_offer', 'Ofa')); }
            if (opts.negotiationId) {
                msg.negotiationId = opts.negotiationId;
                if (opts.nego) msg.negotiationSnapshot = opts.nego.snapshot;
                // [COMMERCE 2026-09] Preview type-aware (spec §6/§10/§12).
                var _ns = opts.nego && opts.nego.snapshot;
                var _nt = (window.skhNego && window.skhNego.commerceTitleOf) ? window.skhNego.commerceTitleOf(_ns || {}) : ((_ns && (_ns.productTitle || _ns.serviceTitle || _ns.transportTitle)) || '');
                previewText = 'Majadiliano: ' + (_nt || T('ch_offer', 'Majadiliano'));
            }
            if (opts.location) { msg.location = opts.location; previewText = '' + (window.skhNavIcon?window.skhNavIcon('map',14):'') + '' + (opts.location.name || T('ch_location', 'Mahali')); }
        }
        if (opts.mediaReference) { msg.mediaReference = opts.mediaReference; previewText = mediaPreviewLabel(type, opts.mediaMeta); }
        // [FILE TYPES 2026-09-17] Hifadhi meta (jina/size/mime) ili kadi ya
        // faili ionyeshe AINA HALISI — hakuna fake data: chanzo ni File halisi.
        if (opts.mediaMeta) msg.mediaMeta = opts.mediaMeta;
        msg.senderName = myName();
        msg.senderPhoto = (skh.currentUserData && skh.currentUserData.photoURL) || (skh.currentUser && skh.currentUser.photoURL) || null;

        /* [SEND-FIX 2026-09-21] OPTIMISTIC UI: mtumaji anaona ujumbe wake
           PAPO (bila kusubiri mtandao). System events hazipati bubble ya
           muda — zina-render zikifika tu (kuepuka status events mbili). */
        var tempId = null;
        var wantOptimistic = !opts.system && core.convId === convId && Array.isArray(core.msgs);
        if (wantOptimistic) {
            tempId = 'tmp_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1e6).toString(36);
            msg.clientTempId = tempId;
            core._pendingSends = core._pendingSends || {};
            core._pendingSends[tempId] = { text: text, opts: Object.assign({}, opts, { conversationId: convId, partnerUid: partnerUid }) };
            core.msgs.push(Object.assign({ id: tempId, _pending: true }, msg));
            try { renderChatStream(); } catch (eOpt) {}
        }

        /* [SEND-FIX 2026-09-21] Block-check yenye cache (60s kwa conversation).
           Ikigoma: ondoa bubble ya muda, onyesha ujumbe wa kawaida. */
        try {
            if (!core._blockCache || core._blockCache.uid !== partnerUid || (Date.now() - (core._blockCache.at || 0)) > 60000) {
                core._blockCache = { uid: partnerUid, blocked: !!(await isBlockedEither(partnerUid)), at: Date.now() };
            }
        } catch (eBlk) { core._blockCache = { uid: partnerUid, blocked: false, at: Date.now() }; }
        if (core._blockCache.blocked) {
            if (tempId) { dropPendingSend(core, tempId); try { renderChatStream(); } catch (eRB) {} }
            return { ok: false, error: 'blocked' };
        }

        var convRef = skh.doc(skh.db, 'conversations', convId);
        // [COMMERCE 2026-09] opts.docId → kitambulisho THABITI cha ujumbe
        // (idempotent): tukio la 'payment_protected' liandikwe mara moja tu
        // hata kama mteja na server (IPN) wote wakijaribu kulituma.
        var msgCol = skh.collection(skh.db, 'conversations/' + convId + '/messages');
        var added = null;
        try {
            added = opts.docId
                ? await skh.setDoc(skh.doc(skh.db, 'conversations/' + convId + '/messages', opts.docId), msg)
                : await skh.addDoc(msgCol, msg);
        } catch (eWrite) {
            /* [SEND-FIX 2026-09-22] Hifadhi sababu ya ndani; UI inabaki rafiki. */
            if (tempId) { markPendingFailed(core, tempId); try { renderChatStream(); } catch (eRF) {} }
            var writeCode = chatErrorCode(eWrite, 'WRITE_FAILED');
            chatLog('CHAT_WRITE', eWrite, { code: writeCode, conversationId: convId, partnerUid: partnerUid });
            try { skhToast(T('ch_send_fail', 'Imeshindwa kutuma. Angalia mtandao kisha gusa "Jaribu tena".'), 'error', 4200); } catch (eT) {}
            return { ok: false, error: 'write_failed', code: writeCode };
        }
        /* [SEND-FIX 2026-09-21] Reconcile: ondoa bubble ya muda, weka umbo
           la ujumbe halisi (id ya server) ili UI isiblink — listener
           itakapoleta echo, id ni ileile (hakuna duplicate). */
        if (tempId) {
            var realId = (added && added.id) || opts.docId || null;
            dropPendingSend(core, tempId);
            if (realId && !core.msgs.some(function (m) { return m && m.id === realId; })) {
                var confirmed = Object.assign({}, msg, { id: realId });
                delete confirmed._pending;
                core.msgs.push(confirmed);
            }
            try { renderChatStream(); } catch (eRC) {}
        }

        // [MUTE 2026-09] Kama mwenzake ameweka conversation KIMYA, usimtumie arifa.
        var partnerMuted = !!(core.conv && core.conv.muted && core.conv.muted[partnerUid]);
        // Metadata ni field-level atomic update: increment haiwezi kupotea wakati
        // sends mbili zinafanyika pamoja, na hakuna read-modify-write round trip.
        try {
            var metaPatch = {
                lastMessage: { text: truncate(previewText, 120), senderId: me, at: nowIso(), type: type },
                lastMessageAt: nowIso(), updatedAt: nowIso()
            };
            metaPatch['unread.' + partnerUid] = typeof skh.increment === 'function' ? skh.increment(1) : Number((((core.conv || {}).unread || {})[partnerUid]) || 0) + 1;
            metaPatch['deletedForUser.' + partnerUid] = false;
            metaPatch['deletedForUser.' + me] = false;
            if (typeof skh.deleteField === 'function') metaPatch['drafts.' + me] = skh.deleteField();
            if (commercePatch) Object.keys(commercePatch).forEach(function (k) { metaPatch['related.' + k] = commercePatch[k]; });
            await skh.updateDoc(convRef, metaPatch);
        } catch (eMeta) {
            chatLog('CHAT_CONVERSATION', eMeta, { conversationId: convId, phase: 'message_metadata' });
        }

        // Dual-write kwa legacy `chats` (backward compatible).
        // [DELIVERY/INTERNAL FIX 2026-09] Ujumbe wa MFUMO (ofa/oda/delivery)
        // hauandikwi kwenye legacy `chats` — server ndiye chanzo cha kweli,
        // na migrateLegacyChats ingeurudisha kama ujumbe wa pili (duplicate).
        /* [SEND-FIX 2026-09-21] Legacy dual-write isiharibu send iliyofanikiwa:
           ujumbe mkuu tayari umeandikwa — kushindwa huku ni best-effort. */
        if (!opts.system) { try { await writeLegacy(msg, previewText, partnerUid, core.partnerName); } catch (eWL) {} }

        // Arifa kupitia mfumo uliopo.
        // [DELIVERY/INTERNAL FIX 2026-09] Ujumbe wa MFUMO hauarifu tena kupitia
        // chat — server tayari inatuma arifa maalum ("' + (window.skhNavIcon?window.skhNavIcon('wallet',14):'') + 'Ofa Mpya", "' + (window.skhNavIcon?window.skhNavIcon('handshake',14):'') + 'Ofa
        // Imekubaliwa", n.k.) ili mwenzake asipate arifa MBILI kwa kitendo kimoja.
        if (!opts.system && !partnerMuted) {
            notify(partnerUid, T('ch_new_msg_title', 'Ujumbe Mpya', { name: core.partnerName || '' }),
                previewText, 'chat', { conversationId: convId });
        }

        // Futa muktadha ulioambatishwa baada ya ujumbe wa kwanza kutumwa.
        if (skh.activeChatProduct) {
            skh.activeChatProduct = null;
            if (typeof window.skhRenderAttachedProduct === 'function') window.skhRenderAttachedProduct();
        }
        if (skh.activeChatService) {
            skh.activeChatService = null;
            if (typeof window.skhRenderAttachedProduct === 'function') window.skhRenderAttachedProduct();
        }
        if (skh.activeChatTransport) {
            skh.activeChatTransport = null;
            if (typeof window.skhRenderAttachedProduct === 'function') window.skhRenderAttachedProduct();
        }
        return { ok: true, id: added && added.id, conversationId: convId };
    }
    function mediaPreviewLabel(type, meta) {
        if (type === 'image') return '' + (window.skhNavIcon?window.skhNavIcon('camera',14):'') + '' + T('ch_image', 'Picha');
        if (type === 'video') return '🎬 ' + T('ch_video', 'Video');
        if (type === 'audio') return '' + T('ch_audio', 'Sauti');
        // [FILE TYPES 2026-09-17] preview ya inbox ijionyeshe aina + jina la faili
        var nm = (meta && meta.name) ? String(meta.name) : '';
        var ex = nm ? fileExtOf(nm, '') : '';
        if (ex) return '' + T('ch_file', 'Faili') + ' ' + ex + (nm ? ': ' + nm : '');
        return '' + (window.skhNavIcon?window.skhNavIcon('tag',14):'') + '' + T('ch_file', 'Faili') + (nm ? ': ' + nm : '');
    }

    /* [SEND-FIX 2026-09-21] Helpers za optimistic sends (pending/failed/retry). */
    function dropPendingSend(core, tempId) {
        if (!core || !tempId) return;
        try {
            core.msgs = (core.msgs || []).filter(function (m) { return !m || m.id !== tempId; });
            if (core._pendingSends) delete core._pendingSends[tempId];
        } catch (e) {}
    }
    function markPendingFailed(core, tempId) {
        if (!core || !tempId) return;
        try {
            (core.msgs || []).forEach(function (m) {
                if (m && m.id === tempId) { m._pending = false; m._failed = true; }
            });
        } catch (e) {}
    }

    // API ya moja kwa moja ya kutuma (pia inatumika kwenye share cards + tests).
    window.skhChatSendMessage = function (text, opts) { return sendInternal(text, opts || {}); };

    /* [SEND-FIX 2026-09-21] Jaribu tena ujumbe ulioshindwa (kutoka bubble nyekundu). */
    window.skhChatRetrySend = async function (tempId) {
        var core = skh.chatCore || {};
        var saved = (core._pendingSends || {})[tempId];
        if (!saved) return;
        dropPendingSend(core, tempId);
        try { renderChatStream(); } catch (e) {}
        return sendInternal(saved.text, saved.opts || {});
    };

    /* ---------- UCHORAJI (render) ---------- */
    // [FILE TYPES 2026-09-17] "zip file harafu hatofautish" — aina ya faili
    // sasa inaonekana wazi: kipini cha extension + jina + ukubwa.
    // Hakuna fake: zote hutoka File halisi (mediaMeta) au URL path.
    function fileExtOf(name, url) {
        var src = String(name || '') || String(url || '');
        if (!src) return '';
        // defer madirisha ya query/hash kutoka URL kabla ya kutafuta dot ya mwisho
        src = src.split('#')[0].split('?')[0];
        var m = src.match(/\.([A-Za-z0-9]{1,5})$/);
        return m ? m[1].toUpperCase() : '';
    }
    function fileKindOf(ext, mime) {
        ext = String(ext || '').toLowerCase();
        mime = String(mime || '').toLowerCase();
        if (/^(zip|rar|7z|tar|gz|bz2)$/.test(ext) || /zip|compressed/.test(mime)) return 'archive';
        if (ext === 'pdf' || mime === 'application/pdf') return 'pdf';
        if (/^(doc|docx|odt)$/.test(ext) || /word|officedocument\.word/.test(mime)) return 'doc';
        if (/^(xls|xlsx|csv|ods)$/.test(ext) || /excel|spreadsheet|csv/.test(mime)) return 'sheet';
        if (/^(ppt|pptx|odp)$/.test(ext)) return 'slide';
        if (/^(txt|md|rtf|log)$/.test(ext) || /^text\//.test(mime)) return 'text';
        if (/^(apk|aab)$/i.test(ext)) return 'apk';
        return 'file';
    }
    var FILE_KIND_STYLE = {
        archive: { bg: '#7c2d12', fg: '#fff7ed', label: 'ZIP' },
        pdf:     { bg: '#b91c1c', fg: '#fef2f2', label: 'PDF' },
        doc:     { bg: '#1d4ed8', fg: '#eff6ff', label: 'DOC' },
        sheet:   { bg: '#15803d', fg: '#f0fdf4', label: 'XLS' },
        slide:   { bg: '#c2410c', fg: '#fff7ed', label: 'PPT' },
        text:    { bg: '#334155', fg: '#f1f5f9', label: 'TXT' },
        apk:     { bg: '#065f46', fg: '#ecfdf5', label: 'APK' },
        file:    { bg: '#475569', fg: '#f8fafc', label: 'FILE' }
    };
    function renderMedia(type, url, meta) {
        var u = /^https:\/\/[^\s"'<>]+$/.test(String(url || '')) ? String(url) : '';
        if (!u) return '';
        if (type === 'image') return '<img src="' + esc(u) + '" style="max-width:100%;max-height:250px;object-fit:cover;border-radius:12px;margin-top:5px;cursor:pointer;border:1px solid rgba(0,0,0,0.1);" onclick="window.open(\'' + jsEsc(u) + '\',\'_blank\')">';
        if (type === 'video') return '<video src="' + esc(u) + '" controls style="max-width:100%;border-radius:12px;margin-top:5px;"></video>';
        if (type === 'audio') return '<audio src="' + esc(u) + '" controls style="max-width:100%;margin-top:5px;"></audio>';
        // KADI YA FAILI (zip/pdf/doc/xls/...) — aina inajitofautisha kabisa.
        meta = meta || {};
        var name = String(meta.name || '').trim();
        var ext = fileExtOf(name, u) || '';
        var kind = fileKindOf(ext, meta.mime || '');
        var st = FILE_KIND_STYLE[kind] || FILE_KIND_STYLE.file;
        var badgeLabel = ext || st.label;
        var sizeTxt = '';
        if (meta.size && Number(meta.size) > 0) {
            var kb = Number(meta.size) / 1024;
            sizeTxt = kb >= 1024 ? (Math.round(kb / 102.4) / 10) + ' MB' : Math.ceil(kb) + ' KB';
        }
        var dlIco = window.skhNavIcon ? window.skhNavIcon('download', 16) : '';
        return '<a href="' + esc(u) + '" target="_blank" rel="noopener" download '
            + 'style="display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:12px;'
            + 'background:rgba(15,23,42,0.06);border:1px solid rgba(15,23,42,0.10);color:#0f172a;'
            + 'text-decoration:none;max-width:300px;margin-top:5px;">'
            + '<span style="flex:0 0 auto;background:' + st.bg + ';color:' + st.fg + ';font-size:10px;'
            + 'font-weight:900;letter-spacing:.04em;padding:6px 7px;border-radius:8px;min-width:38px;'
            + 'text-align:center;">' + esc(badgeLabel) + '</span>'
            + '<span style="min-width:0;flex:1;">'
            + '<b style="font-size:13px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">'
            + esc(name || (T('ch_download', 'Pakua Faili'))) + '</b>'
            + '<span style="font-size:12px;color:#64748b;">' + esc(st.label)
            + (sizeTxt ? ' · ' + esc(sizeTxt) : '') + '</span>'
            + '</span>'
            + '<span style="flex:0 0 auto;color:#0369a1;">' + dlIco + '</span>'
            + '</a>';
    }

    function renderProductCard(msg) {
        var ref = msg.productRef || (msg.productId ? { id: msg.productId, collection: msg.productCollection || 'products' } : null);
        var s = msg.productSnapshot || {};
        if (!ref && !msg.productId && !s.title && !msg.productTitle) return '';
        var pid = jsEsc((ref && ref.id) || msg.productId || '');
        var coll = jsEsc((ref && ref.collection) || msg.productCollection || 'products');
        var seller = jsEsc(s.sellerId || msg.sellerUid || '');
        var img = s.image || msg.productImg || (window.SKH_PLACEHOLDER_IMG || '');
        var title = s.title || msg.productTitle || 'Bidhaa';
        var priceVal = s.price != null ? s.price : msg.productPrice;
        var price = (priceVal != null && priceVal !== '') ? ('TSh ' + Number(priceVal).toLocaleString()) : '';
        // [NEGO ENGINE 2026-09] Vitendo vya mnunuzi na muuzaji ndani ya kadi ya chat
        var isBuyer = !seller || seller !== myUid();
        var actions = isBuyer
            ? '<div class="ch-nego-actions" style="margin-top:6px;">'
                + '<button type="button" class="ch-nego-btn accept" onclick="event.stopPropagation();window.skhChatBuy()">' + (window.skhNavIcon ? window.skhNavIcon('cart', 14) : '') + '<span>' + T('ch_buy', 'Oda') + '</span></button>'
                + '<button type="button" class="ch-nego-btn outline" onclick="event.stopPropagation();window.skhChatMakeOffer()">' + (window.skhNavIcon ? window.skhNavIcon('tag', 14) : '') + '<span>' + T('ch_make_offer', 'Pendekeza Bei') + '</span></button>'
                + '<button type="button" class="ch-nego-btn ch-nego-icon" aria-label="' + T('ch_add_cart', 'Weka Kikapu') + '" title="' + T('ch_add_cart', 'Weka Kikapu') + '" onclick="event.stopPropagation();window.skhChatAddToCart(\'' + pid + '\')">' + (window.skhNavIcon ? window.skhNavIcon('cart_plus', 16) : '') + '</button>'
                + '</div>'
            : '<div class="ch-nego-actions" style="margin-top:6px;">'
                + '<button type="button" class="ch-nego-btn outline" onclick="event.stopPropagation();window.skhChatMakeOffer()">' + (window.skhNavIcon ? window.skhNavIcon('tag', 14) : '') + '<span>' + T('ch_send_offer', 'Tuma Ofa') + '</span></button>'
                + '</div>';
        return '<div class="ch-card" onclick="window.openProduct(\'' + pid + '\', \'' + coll + '\')">'
            + (img ? '<img src="' + esc(img) + '" onerror="this.onerror=null;this.src=window.SKH_PLACEHOLDER_IMG||\'\';">' : '')
            + '<div class="ch-card-info"><span class="ch-card-title">' + esc(title) + '</span>'
            + (price ? '<span class="ch-card-price">' + esc(price) + '</span>' : '')
            + '<span class="ch-card-link">' + (window.skhNavIcon ? window.skhNavIcon('search', 13) : '') + ' ' + T('ch_view_product', 'Tazama Bidhaa') + ' →</span>'
            + actions + '</div></div>';
    }

    // [COMMERCE 2026-09] Kadi ya HUDUMA (spec §6) — reference, si backend mpya.
    function renderServiceCard(msg) {
        var ref = msg.serviceRef || (msg.serviceId ? { id: msg.serviceId, collection: msg.serviceCollection || 'services' } : null);
        var s = msg.serviceSnapshot || {};
        if (!ref && !msg.serviceId && !s.title && !msg.serviceTitle) return '';
        var sid = jsEsc((ref && ref.id) || msg.serviceId || '');
        var coll = jsEsc((ref && ref.collection) || msg.serviceCollection || 'services');
        var img = s.image || msg.serviceImage || '';
        var title = s.title || msg.serviceTitle || 'Huduma';
        var priceVal = s.price != null ? s.price : msg.servicePrice;
        var price = (priceVal != null && priceVal !== '') ? ('TSh ' + Number(priceVal).toLocaleString()) : '';
        var sOwner = s.sellerId || s.providerId || msg.sellerId || msg.providerId || '';
        var isBuyer = !sOwner || sOwner !== myUid();
        var actions = isBuyer
            ? '<div class="ch-nego-actions" style="margin-top:6px;">'
                + '<button type="button" class="ch-nego-btn outline" onclick="event.stopPropagation();window.skhChatOpenServiceOffer()">' + (window.skhNavIcon ? window.skhNavIcon('wrench', 14) : '') + '<span>' + T('ch_make_offer', 'Pendekeza Ofa') + '</span></button>'
                + '</div>'
            : '<div class="ch-nego-actions" style="margin-top:6px;">'
                + '<button type="button" class="ch-nego-btn outline" onclick="event.stopPropagation();window.skhChatOpenServiceOffer()">' + (window.skhNavIcon ? window.skhNavIcon('wrench', 14) : '') + '<span>' + T('ch_send_offer', 'Tuma Ofa') + '</span></button>'
                + '</div>';
        var scope = s.scope || msg.serviceScope || '';
        var sHeadIcon = window.skhNavIcon ? window.skhNavIcon('wrench', 14) : '';
        return '<div class="ch-card" onclick="window.openProduct(\'' + sid + '\', \'' + coll + '\')">'
            + (img ? '<img src="' + esc(img) + '" onerror="this.onerror=null;this.src=window.SKH_PLACEHOLDER_IMG||\'\';">' : '')
            + '<div class="ch-card-info"><span class="ch-card-title">' + sHeadIcon + ' ' + esc(title) + '</span>'
            + (scope ? '<span class="ch-card-sub">' + esc(scope) + '</span>' : '')
            + (price ? '<span class="ch-card-price">' + esc(price) + '</span>' : '')
            + '<span class="ch-card-link">' + (window.skhNavIcon ? window.skhNavIcon('search', 13) : '') + ' ' + T('ch_view_service', 'Tazama Huduma') + ' →</span>'
            + actions + '</div></div>';
    }

    // [COMMERCE 2026-09] Kadi ya USAFIRI (spec §10) — reference kwenye ride_requests.
    function renderTransportCard(msg) {
        var ref = msg.transportRef || (msg.transportId ? { id: msg.transportId, collection: msg.transportCollection || 'ride_requests' } : null);
        var s = msg.transportSnapshot || {};
        if (!ref && !msg.transportId && !s.title && !msg.transportTitle) return '';
        var tid = jsEsc((ref && ref.id) || msg.transportId || '');
        var title = s.title || msg.transportTitle || 'Usafiri';
        var from = s.fromLocation || (s.route && s.route.from) || msg.transportFrom || '';
        var to = s.toLocation || (s.route && s.route.to) || msg.transportTo || '';
        var priceVal = s.price != null ? s.price : (s.fare != null ? s.fare : (msg.transportFare != null ? msg.transportFare : msg.transportPrice));
        var price = (priceVal != null && priceVal !== '') ? ('TSh ' + Number(priceVal).toLocaleString()) : '';
        var tOwner = s.providerId || s.sellerId || s.userId || msg.sellerId || msg.driverId || '';
        var isBuyer = !tOwner || tOwner !== myUid();
        var actions = isBuyer
            ? '<div class="ch-nego-actions" style="margin-top:6px;">'
                + '<button type="button" class="ch-nego-btn outline" onclick="event.stopPropagation();window.skhChatOpenTransportOffer()">' + (window.skhNavIcon ? window.skhNavIcon('truck', 14) : '') + '<span>' + T('ch_make_offer', 'Pendekeza Ofa') + '</span></button>'
                + '</div>'
            : '<div class="ch-nego-actions" style="margin-top:6px;">'
                + '<button type="button" class="ch-nego-btn outline" onclick="event.stopPropagation();window.skhChatOpenTransportOffer()">' + (window.skhNavIcon ? window.skhNavIcon('truck', 14) : '') + '<span>' + T('ch_send_offer', 'Tuma Ofa') + '</span></button>'
                + '</div>';
        var route = (from || to) ? (from || '?') + ' → ' + (to || '?') : '';
        var tHeadIcon = window.skhNavIcon ? window.skhNavIcon('truck', 14) : '';
        return '<div class="ch-card ch-card-delivery" onclick="if(window.openRideTracking)window.openRideTracking(\'' + tid + '\');else if(window.openProduct)window.openProduct(\'' + tid + '\',\'drivers\');">'
            + '<div class="ch-card-info"><span class="ch-card-title">' + tHeadIcon + ' ' + esc(title) + '</span>'
            + (route ? '<span class="ch-card-sub">' + esc(route) + '</span>' : '')
            + (s.packageDescription ? '<span class="ch-card-sub">' + esc(s.packageDescription) + '</span>' : '')
            + (price ? '<span class="ch-card-price">' + esc(price) + '</span>' : '')
            + '<span class="ch-card-link">' + (window.skhNavIcon ? window.skhNavIcon('search', 13) : '') + ' ' + T('ch_view_transport', 'Tazama Safari') + ' →</span>'
            + actions + '</div></div>';
    }

    // [COMMERCE 2026-09] Snapshot ya tukio la oda (order_created / payment_protected)
    // hutengenezwa KUTOKA MAKUBALIANO yaliyogandishwa — kamwe si bei ya sasa ya katalogi.
    function orderEventSnapshotFromNego(orderId, nego, isPaid, extra) {
        nego = nego || {};
        var qty = Number(nego.quantity || nego.agreedQuantity || 1);
        var unit = Number(nego.currentUnitPrice != null ? nego.currentUnitPrice : (nego.agreedUnitPrice || 0));
        var total = Math.round(unit * qty);
        var kind = nego.commerceType === 'service' ? 'service' : nego.commerceType === 'transport' ? 'transport' : 'product';
        var title = (window.skhNego && window.skhNego.commerceTitleOf) ? window.skhNego.commerceTitleOf(nego)
            : (nego.productTitle || nego.serviceTitle || nego.transportTitle || (kind === 'service' ? 'Huduma' : kind === 'transport' ? 'Usafiri' : 'Bidhaa'));
        var snap = {
            orderId: orderId,
            orderNumber: nego.orderNumber || null,
            commerceType: kind,
            itemsSummary: { kind: kind, title: title, quantity: qty, unitPrice: unit, amount: total },
            amount: total,
            totalAmount: total,
            currency: nego.currency || 'TSh',
            paymentStatus: isPaid ? 'paid' : 'pending',
            status: isPaid ? 'held' : 'awaiting_payment',
            protected: !!isPaid,
            negotiationId: nego.negotiationId || null,
            conversationId: nego.conversationId || null,
            sellerId: nego.sellerId || null,
            buyerId: nego.buyerId || null
        };
        if (extra) Object.assign(snap, extra);
        return snap;
    }

    function chMoney(n) { return 'TSh ' + Number(n || 0).toLocaleString(); }
    /* [CARDS 2026-12-25] Kadi za oda/usafirishaji: muhtasari mfupi + maelezo
       yanayofunguka kwa kubonyeza chevron. Hakuna data mpya — vitu vilivyopo
       (title/qty/unit/tracker/links) vinahamishwa ndani ya panel. */
    window.skhChatCardToggle = function (btn) {
        /* [CARDS 2026-12-26] Mmiliki: "hayo maelezo ya oda yafichwe, ukipanua
           yanatokea". Kadi ya majadiliano (.ch-nego-event) sasa inafuata
           utaratibu ule ule wa .ch-card — chevron moja, class `is-open`. */
        var card = btn && btn.closest ? btn.closest('.ch-card, .ch-nego-event') : null;
        if (!card) return;
        var open = card.classList.toggle('is-open');
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        var label = open ? (T('ch_hide_details', 'Ficha maelezo')) : (T('ch_show_details', 'Onyesha maelezo'));
        btn.setAttribute('aria-label', label);
        btn.setAttribute('title', label);
    };

    function renderOrderCard(msg) {
        var s = msg.orderSnapshot || {};
        if (!msg.orderRef || !msg.orderRef.orderId) return '';
        var id = s.orderId || msg.orderRef.orderId;
        var num = s.orderNumber || ('SH' + String(id).slice(-5));
        var is = s.itemsSummary;
        // itemsSummary inaweza kuwa kitu (mpya) au maandishi (zamani).
        var isObj = is && typeof is === 'object';
        var amount = s.amount != null ? s.amount : (isObj && is.amount != null ? is.amount : null);
        var unit = isObj ? is.unitPrice : null;
        var qty = isObj ? is.quantity : null;
        var kind = s.commerceType || (isObj ? is.kind : null);
        var title = isObj ? (is.title || '') : (is || s.productTitle || '');
        var iconName = kind === 'service' ? 'wrench' : kind === 'transport' ? 'truck' : 'package';
        var iconSvg = window.skhNavIcon ? window.skhNavIcon(iconName, 15) : '';
        var isProtected = s.protected === true || s.paymentStatus === 'paid' || s.paymentStatus === 'held' || s.status === 'held';
        var badge = isProtected
            ? '<span class="ch-order-badge ch-order-badge--ok">' + (window.skhNavIcon ? window.skhNavIcon('shield-check', 13) : '') + ' ' + T('ch_pay_protected', 'SokoPay Imelindwa') + '</span>'
            : '<span class="ch-order-badge ch-order-badge--wait">' + (window.skhNavIcon ? window.skhNavIcon('clock', 13) : '') + ' ' + T('ch_pay_waiting', 'Inasubiri Malipo') + '</span>';
        /* [CARDS 2026-12-25] Muhtasari mfupi: namba ya oda + kiasi + hali.
           Maelezo (bidhaa, idadi, bei ya kipande, kiungo cha Tazama Oda)
           yanafichwa hadi mtumiaji abonyeze chevron — chat ipate nafasi.
           Kubonyeza kadi yenyewe bado kunafungua oda (tabia ya zamani). */
        return '<div class="ch-card ch-card-order ' + (isProtected ? 'ch-card-order--paid' : '') + '" data-ch-card="order"'
            + ' onclick="window.skhChatViewOrder(\'' + jsEsc(s.sellerId || '') + '\')">'
            + '<button type="button" class="ch-order-toggle" aria-expanded="false" aria-controls="chOrderMore_' + esc(id) + '"'
            + ' aria-label="' + esc(T('ch_show_details', 'Onyesha maelezo')) + '" title="' + esc(T('ch_show_details', 'Onyesha maelezo')) + '"'
            + ' onclick="event.stopPropagation();window.skhChatCardToggle(this)"></button>'
            + '<div class="ch-card-ico">' + (isProtected ? (window.skhNavIcon ? window.skhNavIcon('shield-check', 18) : '') : iconSvg) + '</div>'
            + '<div class="ch-card-info"><span class="ch-card-title">' + (isProtected ? (window.skhNavIcon ? window.skhNavIcon('shield-check', 15) : '') : iconSvg) + ' ' + esc(num) + '</span>'
            + (amount != null ? '<span class="ch-card-price ' + (isProtected ? 'ch-card-price--ok' : '') + '">' + chMoney(amount) + '</span>' : '')
            + badge
            + '<div class="ch-card-more ch-order-more" id="chOrderMore_' + esc(id) + '">'
            + (title ? '<span class="ch-card-sub">' + esc(title) + (qty ? ' × ' + esc(qty) : '') + '</span>' : '')
            + (unit ? '<span class="ch-card-sub">' + T('ch_unit_price', 'Bei ya makubaliano') + ': <b>' + chMoney(unit) + '</b></span>' : '')
            + '<span class="ch-card-link">' + T('ch_view_order', 'Tazama Oda') + ' →</span>'
            + '</div></div></div>';
    }

    function renderDeliveryCard(msg) {
        var s = msg.deliverySnapshot || {};
        if (!msg.deliveryRef || !msg.deliveryRef.deliveryId) return '';
        // [DELIVERY FLOW 2026-09] Tukio la uwasilishaji wa oda ya MAJADILIANO
        // (paid→prepared→in_transit→delivered→confirmed) — kadi ya hatua.
        var isNegoOrder = !!(s.orderId || s.kind === 'negotiation_order');
        if (isNegoOrder) {
            var N = window.skhNego;
            var st2 = s.deliveryStatus || s.status || 'held';
            var lbl = skhGlossLabel(st2, 'delivery', (N && N.ORDER_STATUS_LABELS && N.ORDER_STATUS_LABELS[st2]) ? N.ORDER_STATUS_LABELS[st2] : String(st2).toUpperCase());
            var ordHeadIco = window.skhNavIcon ? window.skhNavIcon('cart', 14) : '';
            return '<div class="ch-card ch-card-delivery" data-ch-card="delivery" onclick="window.skhChatViewOrder(\'' + jsEsc(s.sellerId || '') + '\')">'
                + '<button type="button" class="ch-order-toggle" aria-expanded="false"'
                + ' aria-label="' + esc(T('ch_show_details', 'Onyesha maelezo')) + '" title="' + esc(T('ch_show_details', 'Onyesha maelezo')) + '"'
                + ' onclick="event.stopPropagation();window.skhChatCardToggle(this)"></button>'
                + '<div class="ch-card-info"><span class="ch-card-title">' + ordHeadIco + ' Oda #' + esc(s.orderId || msg.deliveryRef.deliveryId) + '</span>'
                + '<span class="ch-card-sub">' + T('ch_status', 'Hali') + ': <b>' + esc(lbl) + '</b></span>'
                + '<div class="ch-card-more ch-order-more">'
                + (s.cargoName ? '<span class="ch-card-sub">' + esc(s.cargoName) + '</span>' : '')
                + (N && N.orderTrackerHtml ? N.orderTrackerHtml({ deliveryStatus: st2, status: st2 }) : '')
                + '<span class="ch-card-link">' + (window.skhNavIcon ? window.skhNavIcon('clipboard', 13) : '') + ' ' + T('ch_view_order', 'Tazama Oda') + ' →</span>'
                + '</div></div></div>';
        }
        var status = (typeof window.skhCustodyStatusLabel === 'function' && s.status) ? window.skhCustodyStatusLabel(s.status) : (s.status || '').toUpperCase();
        var delHeadIco = window.skhNavIcon ? window.skhNavIcon('truck', 14) : '';
        return '<div class="ch-card ch-card-delivery" data-ch-card="custody" onclick="if(window.openMyDeliveries)window.openMyDeliveries()">'
            + '<button type="button" class="ch-order-toggle" aria-expanded="false"'
            + ' aria-label="' + esc(T('ch_show_details', 'Onyesha maelezo')) + '" title="' + esc(T('ch_show_details', 'Onyesha maelezo')) + '"'
            + ' onclick="event.stopPropagation();window.skhChatCardToggle(this)"></button>'
            + '<div class="ch-card-info"><span class="ch-card-title">' + delHeadIco + ' ' + esc(s.cargoName || msg.deliveryRef.deliveryId) + '</span>'
            + '<span class="ch-card-sub">' + T('ch_status', 'Hali') + ': <b>' + esc(status) + '</b></span>'
            + '<div class="ch-card-more ch-order-more">'
            + (s.currentCustodianName ? '<span class="ch-card-sub">' + T('ch_custodian', 'Mshika Mzigo') + ': <b>' + esc(s.currentCustodianName) + '</b></span>' : '')
            + (s.toLocation ? '<span class="ch-card-sub">' + T('ch_to', 'Kwenda') + ': ' + esc(s.toLocation) + '</span>' : '')
            + '<span class="ch-card-link">' + (window.skhNavIcon ? window.skhNavIcon('map', 13) : '') + ' ' + T('ch_track', 'Fuatilia') + ' →</span>'
            + '</div></div></div>';
    }


    // [GLOSS EXT 2026-09] Label ya status iitokane glossary ya i18n (enum haibadilishi).
    function skhGlossLabel(status, family, fallback) {
        try { if (window.skhGloss) return window.skhGloss(status, family, fallback); } catch (eG) {}
        return fallback;
    }
    function renderOfferCard(msg) {
        var s = msg.offerSnapshot || {};
        var status = s.status || 'pending';
        var price = (s.proposedPrice != null) ? Number(s.proposedPrice).toLocaleString() : '';
        var cur = (s.currentPrice != null) ? Number(s.currentPrice).toLocaleString() : '';
        var title = s.productTitle || (msg.productSnapshot && msg.productSnapshot.title) || 'Bidhaa';
        var statusLabel = ({
            accepted: T('ch_offer_status_accepted', 'Imekubaliwa'),
            rejected: T('ch_offer_status_rejected', 'Imekataliwa'),
            countered: T('ch_offer_status_countered', 'Counter imetolewa'),
            expired: T('ch_offer_status_expired', 'Imeisha muda')
        })[status] || T('ch_offer_status_pending', 'Inasubiri Jibu');
        // [I18N CORE 2026-09] Namespace glossary (status.*) — backend enum haibadilishi,
        // label ya presentation inatoka kwenye i18n. Fallback iliyopo hapo juu inabaki.
        if (window.tStatus) {
            try { var gl = tStatus(status, 'offer'); if (gl) statusLabel = gl; } catch (eSt) {}
        }
        // [CARD BALANCE 2026-11] Muundo wa vigae (tiles) badala ya mstari mmoja
        // mrefu: kiasi | bei, kisha jumla. Unasomeka haraka na haubani UI.
        var qtyN = Number(s.quantity || 1);
        var priceN = (s.proposedPrice != null) ? Number(s.proposedPrice) : 0;
        var totalN = (priceN > 0 && qtyN > 0) ? priceN * qtyN : 0;
        var oIco = function (n, sz) { return window.skhNavIcon ? window.skhNavIcon(n, sz || 12) : ''; };
        var html = '<div class="ch-offer-msg">'
            + '<div class="ch-offer-msg-top">' + oIco('tag', 13)
            + '<span class="ch-offer-msg-kicker">' + T('ch_offer', 'Ofa ya Bei') + '</span>'
            + '<b>' + esc(title) + '</b></div>'
            + '<div class="ch-offer-grid">'
            + '<div class="ch-offer-term">'
            + '<span class="ch-offer-term-l">' + oIco('hash') + ' ' + T('ch_offer_qty', 'Idadi') + '</span>'
            + '<b>' + esc(qtyN) + '</b></div>'
            + '<div class="ch-offer-term">'
            + '<span class="ch-offer-term-l">' + oIco('wallet') + ' ' + T('ch_offer_price_short', 'Bei') + '</span>'
            + '<b>TSh ' + esc(price || '—') + '</b>'
            + (cur ? '<span class="ch-offer-was">' + T('ch_offer_was', 'ilikuwa') + ' TSh ' + esc(cur) + '</span>' : '')
            + '</div>'
            + (totalN > 0
                ? '<div class="ch-offer-term is-total">'
                  + '<span class="ch-offer-term-l">' + oIco('calculator') + ' ' + T('ch_offer_total', 'Jumla') + '</span>'
                  + '<b>TSh ' + esc(totalN.toLocaleString()) + '</b></div>'
                : '')
            + '</div>'
            + '<div class="ch-offer-msg-status ' + esc(status) + '">' + esc(statusLabel) + '</div>';
        // [NEGO ENGINE 2026-09] Ikiwa ofa ina negotiationId, vitendo vyake
        // vinaonyeshwa kwenye Commerce Anchor (juu ya composer) — si hapa.
        const hasNego = !!(msg.negotiationId || s.negotiationId || msg.negotiationSnapshot);
        if (status === 'pending' && msg.offerId && !hasNego) {
            var me = myUid();
            var rel = relatedCtx();
            var iAmSeller = !!(rel && rel.sellerId === me);
            var partnerIsSender = !!(skh.chatCore && skh.chatCore.partnerUid && msg.senderId === skh.chatCore.partnerUid);
            if (partnerIsSender) {
                var lIc = function (n) { return window.skhNavIcon ? window.skhNavIcon(n, 14) : ''; };
                html += '<div class="ch-offer-msg-actions">'
                    + '<button type="button" class="is-accept" onclick="window.skhChatOfferReply(\'' + jsEsc(msg.offerId) + '\',\'accept\')">' + lIc('check') + ' ' + T('ch_accept', 'Kubali') + '</button>'
                    + (iAmSeller ? '<button type="button" onclick="window.skhChatOfferReply(\'' + jsEsc(msg.offerId) + '\',\'counter\')">' + lIc('refresh') + ' ' + T('ch_counter', 'Counter') + '</button>' : '')
                    + '<button type="button" class="is-reject" onclick="window.skhChatOfferReply(\'' + jsEsc(msg.offerId) + '\',\'reject\')">' + lIc('x') + ' ' + T('ch_reject', 'Kataa') + '</button>'
                    + '</div>';
            }
        }
        return html + '</div>';
    }

    function renderMessageBody(msg, isMe) {
        var card = '';
        if (msg.type === 'product' || msg.productRef || msg.productId) {
            card = renderProductCard(msg);
        } else if (msg.type === 'service' || msg.serviceRef || msg.serviceId) {
            card = renderServiceCard(msg);
        } else if (msg.type === 'transport' || msg.transportRef || msg.transportId) {
            card = renderTransportCard(msg);
        } else if (msg.type === 'order') {
            card = renderOrderCard(msg);
        } else if (msg.type === 'delivery') {
            card = renderDeliveryCard(msg);
        } else if (msg.type === 'negotiation') {
            card = renderNegotiationEvent(msg);
        } else if (msg.type === 'offer') {
            card = renderOfferCard(msg);
        } else if (msg.type === 'image' || msg.type === 'video' || msg.type === 'audio' || msg.type === 'file') {
            return renderMedia(msg.type, msg.mediaReference, msg.mediaMeta || {}) + (msg.text ? '<div style="margin-top:6px;white-space:pre-wrap;">' + esc(msg.text) + '</div>' : '');
        } else if (msg.type === 'location') {
            return renderLocationCard(msg);
        }
        if (card) {
            return card + (msg.text ? '<div style="margin-top:6px;white-space:pre-wrap;">' + esc(msg.text) + '</div>' : '');
        }
        return '<span style="white-space:pre-wrap;">' + esc(msg.text || '') + '</span>';
    }

    // [DELIVERY FLOW 2026-09] Vitendo halali vya ODA (spec §9) kulingana na
    // hali ya malipo + uwasilishaji + nafasi. Server ndiye anathibitisha.
    function renderOrderActions(order, nego) {
        if (!order || !window.skhNego || !window.skhNego.getAvailableOrderActions) return '';
        var me = myUid();
        var ctx = { iAmBuyer: !!(nego && nego.buyerId === me), iAmSeller: !!(nego && nego.sellerId === me) };
        var acts = window.skhNego.getAvailableOrderActions(order, ctx);
        if (!acts || !acts.length) return '';
        var oid = order.orderId || order.id;
        var html = '';
        acts.forEach(function (a) {
            var onclick = '';
            if (a.command === 'PAY_ORDER') onclick = 'window.skhChatPay()';
            else if (a.command === 'REVIEW_ORDER') onclick = "if(window.skhCommentsOpen){window.skhCommentsOpen({id:'" + jsEsc((nego && nego.productId) || '') + "',title:'" + jsEsc((nego && nego.productTitle) || '') + "'});}else if(window.openBuyerOrdersModal){window.openBuyerOrdersModal();}";
            else onclick = "window.skhNegoOrderCommand('" + a.command + "', { orderId: '" + jsEsc(oid) + "' })";
            html += '<button type="button" class="ch-nego-btn ' + (a.primary ? 'primary' : '') + '" onclick="' + onclick + '">' + a.label + '</button>';
        });
        return '<div class="ch-nego-actions">' + html + '</div>';
    }

    // [NEGO DIALOGUE FIX 2026-09] Ufreshi wa majadiliano: snapshot mpya zaidi
    // (version, kisha updatedAt) ndiyo chanzo cha kweli. Hii huzuia KADI
    // KUKWAMA upande wa mpokeaji wakati msikilizaji wa `negotiations`
    // amekosa/achelewa (mf. composite index isiyopelekwa) — kila jibu la
    // muuzaji/mnunuzi huja kama TUKIO la mfumo lenye snapshot kamili.
    function negoNewer(a, b) {
        if (!a) return false;
        if (!b) return true;
        var av = Number(a.version || 0), bv = Number(b.version || 0);
        if (av !== bv) return av > bv;
        var at = Date.parse(a.updatedAt || '') || 0;
        var bt = Date.parse(b.updatedAt || '') || 0;
        if (at !== bt) return at > bt;
        return false;
    }
    function negotiationMatchesActiveCommerce(nego) {
        if (!nego) return false;
        var active = (skh.chatCore || {}).activeCommerce || null;
        if (!active || !active.kind || !active.id) return true;
        var kind = nego.commerceType || 'product';
        var id = kind === 'service' ? (nego.serviceId || nego.productId)
            : (kind === 'transport' ? (nego.transportId || nego.productId) : nego.productId);
        return kind === active.kind && String(id || '') === String(active.id);
    }
    function nIcon(name, size) { return (typeof window !== 'undefined' && window.skhNavIcon) ? window.skhNavIcon(name, size || 15) : ''; }
    function negoTypeIcon(nego) {
        var t = (nego && nego.commerceType) || 'product';
        return t === 'service' ? 'wrench' : (t === 'transport' ? 'truck' : 'package');
    }

    // [NEGO DIALOGUE FIX] Kumeza snapshot ya hivi karibuni kutoka kwenye UKURASA
    // wa ujumbe — hufanya kazi hata kama msikilizaji wa negotiations haupo.
    // Haianzishi render mpya (inayoitwa NDANI ya render) kuepuka mizunguko.
    function ingestLatestNegoFromMsgs(msgs) {
        if (!msgs || !msgs.length) return;
        for (var i = msgs.length - 1; i >= 0; i--) {
            var m = msgs[i];
            if (m.type !== 'negotiation' || !m.negotiationId || !m.negotiationSnapshot) continue;
            var snap = m.negotiationSnapshot;
            if (!negotiationMatchesActiveCommerce(snap)) continue;
            var live = skh.negoCurrent;
            if (!live || live.negotiationId !== snap.negotiationId || negoNewer(snap, live)) {
                skh.negoCurrent = snap;
                try { negoMaybeAddToCart(snap); } catch (e) {}
                try { ensureOrderSubscription(snap); } catch (e) {}
                try { renderCommerceAnchor(); } catch (e) {}
            }
            return;
        }
    }

    // [NEGO ENGINE 2026-09] Tukio la mfumo (spec §35) — kadi RICHI ya negotiation
    // NDANI ya mtiririko wa chat. Inaendelea HATUA KWA HATUA (ofa → counter →
    // makubaliano → ombi la kiasi → oda), na VITUFE halali vya hali ya SASA
    // (spec §8) vinaonyeshwa kwenye kadi ya MWISHO ya negotiation — si vitufe
    // vilivyokwama kwenye sehemu ya kuandikia.
    function renderNegotiationEvent(msg) {
        var N = window.skhNego;
        var live0 = skh.negoCurrent || null;
        var snap0 = msg.negotiationSnapshot || null;
        // [FIX] Chagua snapshot ILIYO MPYA zaidi kati ya msikilizaji wa moja
        // kwa moja na tukio la ujumbe — jibu la mwenzako lisikwame kamwe.
        var nego = snap0 || live0 || {};
        if (live0 && live0.negotiationId === msg.negotiationId && negoNewer(live0, snap0)) nego = live0;
        var st = nego.currentState || 'DRAFT';
        var label = skhGlossLabel(st, 'nego', (N && N.STATE_LABELS && N.STATE_LABELS[st]) ? N.STATE_LABELS[st] : st);
        var qty = nego.quantity || 1;
        var unit = (nego.currentUnitPrice != null) ? Number(nego.currentUnitPrice) : null;
        var total = (nego.currentTotal != null) ? Number(nego.currentTotal) : (unit != null ? unit * qty : null);
        // [COMMERCE 2026-09] Type-aware (spec §6/§10/§12): title + terms za
        // bidhaa/huduma/usafiri kutoka kwa injini moja (commerceTitleOf/terms).
        var title = (N && N.commerceTitleOf) ? N.commerceTitleOf(nego) : (nego.productTitle || nego.serviceTitle || nego.transportTitle || 'Bidhaa');

        // [REMBA 2026-09] Kadi iliyopambwa upya: kichwa chenye ikoni + beji ya
        // hali, gridi ya masharti, bango la zamu lenye rangi, na jumla kuu.
        var stCls = 'st-' + String(st).toLowerCase().replace(/_/g, '-');
        /* [CARDS 2026-12-26 · round 4] Mmiliki: "ifichwe, sio kubadilishwa —
           ibaki picha ya bidhaa na bei, kisha chevron ya kupanua; 'Oda
           Imefungwa' ionekane TU kama oda imefungwa kweli". Kwa hiyo kadi
           imefungwa hadi MSTARI MMOJA unaofanana na kadi ya bidhaa:
             [picha] Viatu                     [chevron]
                     TSh 35,000  (Oda Imefungwa*)
           (*beji hii inaonekana pale tu orderId ipo — majadiliano ambayo
           hayajafikia oda hayaonyeshi "Oda Imefungwa" kabisa.)
           Kila kitu kingine (bango la zamu, vitufe vya hatua, masharti, namba
           ya oda, tracker, historia, hali kamili, kiungo cha bidhaa) kiko
           ndani ya `.ch-nego-more` na kinafunuka kwa chevron pekee.
           Kipimo: tools/test_chat_nego_card_contract.mjs */
        var moreHtml = '';    // maelezo ya kina
        var bannerHtml = '';  // bango la zamu
        var actHtml = '';     // vitufe vya hatua (Lipia/Kubali...)
        var thumb = nego.productImage || (msg.productSnapshot && msg.productSnapshot.image)
            || msg.productImg || (nego.serviceImage || '') || '';
        var showLbl = esc(T('ch_show_details', 'Onyesha maelezo'));
        /* Bei inayotakiwa na mmiliki kwenye mstari uliofungwa (kama kadi ya
           bidhaa): bei ya makubaliano (kipande), la sivyo jumla. */
        var headPrice = (unit != null) ? unit : (total != null ? total : null);
        var headPriceTxt = headPrice != null ? chMoney(headPrice) : '';
        /* "Oda Imefungwa" ni HALI HALISI ya oda, sio lebo ya kadi: inaonekana
           tu kama oda ipo. */
        var orderCreated = !!(nego.orderId || (msg.orderRef && msg.orderRef.orderId));
        var html = '<div class="ch-nego-event ' + stCls + '">'
            + '<div class="ch-nego-head" role="button" tabindex="0" aria-label="' + showLbl + '"'
            + ' onclick="var t=this.querySelector(\'.ch-nego-toggle\');if(t)window.skhChatCardToggle(t)"'
            + ' onkeydown="if(event.key===\'Enter\'||event.key=== \' \'){event.preventDefault();this.click();}">'
            + '<span class="ch-nego-ico' + (thumb ? ' has-img' : '') + '">'
            + (thumb
                ? '<img src="' + esc(thumb) + '" alt="' + esc(title) + '" loading="lazy"'
                    + ' onerror="this.onerror=null;this.parentNode.classList.remove(\'has-img\');this.parentNode.innerHTML=window.skhNavIcon?window.skhNavIcon(\'package\',17):\'\';">'
                : nIcon(negoTypeIcon(nego), 17))
            + '</span>'
            + '<div class="ch-nego-head-t"><b class="ch-nego-title">' + esc(title) + '</b>'
            + '<span class="ch-nego-sub">'
            + (headPriceTxt ? '<b class="ch-nego-price">' + esc(headPriceTxt) + '</b>' : '')
            + (orderCreated ? '<span class="ch-nego-flag">' + esc(T('st_nego_ORDER_CREATED', 'Oda Imefungwa')) + '</span>' : '')
            + '</span></div>'
            + '<button type="button" class="ch-nego-toggle" aria-expanded="false"'
            + ' aria-label="' + showLbl + '" title="' + showLbl + '"'
            + ' onclick="event.stopPropagation();window.skhChatCardToggle(this)"></button>'
            + '</div>';

        // [DIALOGUE TURN FIX] Bango la hali linalojua UPANDE (spec §7):
        // "Jibu lako linahitajika" kwa mhusika wa zamu; "Inasubiri X" kwa mwingine.
        if (msg._negoActive && N && !N.isTerminal(st)) {
            var me = myUid();
            var waitingId = nego.waitingForUserId || nego.currentActorId || null;
            var iAmBuyer = nego.buyerId === me, iAmSeller = nego.sellerId === me;
            var turnBanner = '', turnCls = 'wait', turnIco = 'clock';
            if (st === 'AGREEMENT' || st === 'FINAL_AGREEMENT') {
                // [COMMERCE 2026-09] Baada ya makubaliano, MPIRA uko kwa mnunuzi:
                // yeye huunda oda; muuzaji haoni kitufe cha kukubali/kupinga tena.
                if (iAmBuyer) { turnBanner = T('ch_agreed_buyer', 'Mmekubaliana — fungua oda ili kulipa'); turnCls = 'ok'; turnIco = 'handshake'; }
                else if (iAmSeller) { turnBanner = T('ch_wait_buyer_order', 'Inasubiri mnunuzi kutengeneza oda'); turnCls = 'wait'; turnIco = 'clock'; }
                else { turnBanner = T('ch_agreed', 'Mmekubaliana'); turnCls = 'ok'; turnIco = 'handshake'; }
            } else if (st === 'ORDER_CREATED') {
                // Oda imefungwa — mnunuzi akiwa bado hajalipa, kila upande
                // wao unaona jukumu lake (kadi ya oda nayo ina beji sahihi).
                var _ordPaid = skh.negoOrder && window.skhNego && window.skhNego.orderIsPaid
                    && window.skhNego.orderIsPaid(skh.negoOrder);
                if (_ordPaid) { turnBanner = T('ch_pay_protected', 'SokoPay Imelindwa'); turnCls = 'paid'; turnIco = 'shield-check'; }
                else if (iAmBuyer) { turnBanner = T('ch_wait_payment_buyer', 'Lipa oda kupitia SokoPay ili mzigo utayarishwe'); turnCls = 'pay-wait'; turnIco = 'wallet'; }
                else if (iAmSeller) { turnBanner = T('ch_wait_payment_seller', 'Inasubiri malipo ya mnunuzi (Escrow)'); turnCls = 'pay-wait'; turnIco = 'clock'; }
            } else if (waitingId && (iAmBuyer || iAmSeller)) {
                if (waitingId === me) { turnBanner = T('ch_your_turn', 'Jibu lako linahitajika'); turnCls = 'you'; turnIco = 'bell'; }
                else if (waitingId === nego.sellerId) { turnBanner = T('ch_wait_seller', 'Inasubiri muuzaji'); turnCls = 'wait'; turnIco = 'clock'; }
                else if (waitingId === nego.buyerId) { turnBanner = T('ch_wait_buyer', 'Inasubiri mnunuzi'); turnCls = 'wait'; turnIco = 'clock'; }
            } else if (nego.turn) {
                // Fallback kwa role token
                var iAmSide = iAmSeller ? 'seller' : (iAmBuyer ? 'buyer' : null);
                if (iAmSide && nego.turn === iAmSide) { turnBanner = T('ch_your_turn', 'Jibu lako linahitajika'); turnCls = 'you'; turnIco = 'bell'; }
            }
            if (turnBanner) bannerHtml += '<div class="ch-nego-turnbanner ' + turnCls + '"><span class="ch-nb-ico">' + nIcon(turnIco, 14) + '</span><span>' + esc(turnBanner) + '</span></div>';
        }

        // [REMBA] Gridi ya masharti (thamani GHAFI kutoka injini → huchambuliwa
        // hapa kwa esc() kamili) — idadi/masharti kwanza, bei na jumla mwisho.
        var termParts = (N && N.commerceTermParts) ? N.commerceTermParts(nego) : [];
        if (termParts.length) {
            moreHtml += '<div class="ch-nego-terms">';
            termParts.forEach(function (p) {
                var strong = (p.label === 'Jumla' || p.label === 'Nauli') ? ' is-total' : '';
                var ic = p.label === 'Idadi' || p.label === 'Kiasi' ? 'hash'
                    : (p.label.indexOf('Bei') === 0 || p.label === 'Nauli') ? 'wallet'
                    : (p.label === 'Jumla') ? 'calculator' : '';
                moreHtml += '<div class="ch-nego-term' + strong + '">'
                    + '<span class="ch-nego-term-l">' + (ic ? nIcon(ic, 13) + ' ' : '') + esc(p.label) + '</span>'
                    + '<b>' + esc(p.value) + (p.suffix ? ' ' + esc(p.suffix) : '') + '</b></div>';
            });
            moreHtml += '</div>';
        } else if (unit != null) {
            moreHtml += '<div class="ch-nego-terms"><div class="ch-nego-term">'
                + '<span class="ch-nego-term-l">' + esc(String(qty)) + ' × TSh ' + esc(unit.toLocaleString()) + '</span>'
                + (total != null ? '<b>TSh ' + esc(total.toLocaleString()) + '</b>' : '')
                + '</div></div>';
        }
        // [DIALOGUE §17] Ombi la mabadiliko (kiasi/scope/njia) kwenye kadi hai.
        if (msg._negoActive && N && N.pendingChangeHtml) {
            N.pendingChangeHtml(nego).forEach(function (ln) {
                moreHtml += '<div class="ch-nego-event-row ch-nego-pending">' + ln + '</div>';
            });
        }
        // [ORDER CARD] Kwenye kadi hai yenye orderId: hydrate + sikiliza oda.
        // Kama live order haijarudi bado, jenga muhtasari kutoka snapshot ya
        // negotiation (ili "Lipia" lisionekane kuchelewa upande wa mnunuzi).
        var orderShown = null;
        if (msg._negoActive && nego.orderId) {
            if (!live0 || live0.negotiationId !== nego.negotiationId) {
                skh.negoCurrent = nego;
            }
            ensureOrderSubscription(nego);
            orderShown = (skh.negoOrder && (skh.negoOrder.orderId === nego.orderId || skh.negoOrder.id === nego.orderId))
                ? skh.negoOrder
                : {
                    id: nego.orderId, orderId: nego.orderId, negotiationId: nego.negotiationId,
                    commerceType: nego.commerceType || 'product', buyerId: nego.buyerId, sellerId: nego.sellerId,
                    itemTitle: title, quantity: qty, unitPrice: unit, amount: total,
                    status: 'payment_pending', paymentStatus: 'pending',
                    deliveryStatus: 'payment_pending', serviceStatus: 'payment_pending', transportStatus: 'payment_pending'
                };
        }
        if (orderShown) {
            var o = orderShown;
            var pay = o.paymentStatus || 'pending';
            var paidNow = pay === 'paid';
            moreHtml += '<div class="ch-nego-order ' + (paidNow ? 'is-paid' : '') + '">'
                + '<span class="ch-nego-order-ico">' + nIcon(paidNow ? 'shield-check' : 'cart', 15) + '</span>'
                + '<div class="ch-nego-order-t"><b>Oda #' + esc(String(o.orderId || o.id)) + '</b>'
                + '<span>' + (paidNow ? 'Imelipwa (SokoPay Protected)' : 'Inasubiri Malipo') + '</span></div></div>';
            // [DELIVERY FLOW 2026-09] Pipeline ya uwasilishaji (paid→prepared→
            // in_transit→delivered→confirmed) + vitendo halali vya hali ya sasa.
            if (N && N.orderTrackerHtml) moreHtml += N.orderTrackerHtml(o);
            var oActs = renderOrderActions(o, nego);
            if (oActs) moreHtml += oActs;
        }
        // VITUFE halali — kwenye kadi ya MWISHO tu ya negotiation hai.
        // [SELLER FIX 2026-09] Kama live listener haijarudi (index/race/
        // conversation ya zamani), tumia negotiationSnapshot iliyo ndani ya
        // ujumbe — ili upande wa pili USIKOSE vitufe vya Accept/Counter/Decline.
        if (N && msg._negoActive && nego.negotiationId) {
            var me2 = myUid();
            var ctx = { iAmBuyer: nego.buyerId === me2, iAmSeller: nego.sellerId === me2, order: skh.negoOrder };
            // [DIALOGUE FIX] buildButtons' default handler hubeba
            // negotiationId ya kadi hii wazi — vitufe vya pande zote
            // (hata muuzaji asiye na live snapshot) hufanya kazi.
            var btns = N.buildButtons(nego, ctx);
            if (btns) actHtml += btns;
            var hist = N.historyLines(nego);
            if (hist) moreHtml += hist;
        }
        /* Hali kamili ya majadiliano (label) inaonekana ndani ya maelezo —
           hivyo mstari uliofungwa unabaki safi (picha + jina + bei). */
        moreHtml = '<div class="ch-nego-staterow"><span class="ch-nego-state">' + esc(label) + '</span></div>' + moreHtml;
        /* [CARDS 2026-12-26] Kiungo cha bidhaa: kadi ya bidhaa iliyotangulia
           kadi hii inafichwa (bidhaa ni ile ile inayojadiliwa), kwa hiyo njia
           ya kufika kwenye bidhaa inabaki hapa ndani ya maelezo. */
        if (nego.productId) {
            moreHtml += '<button type="button" class="ch-card-link ch-nego-prodlink"'
                + ' onclick="event.stopPropagation();window.openProduct(\'' + jsEsc(nego.productId) + '\',\''
                + jsEsc(nego.productCollection || 'products') + '\')">'
                + (window.skhNavIcon ? window.skhNavIcon('search', 13) : '') + ' '
                + esc(T('ch_view_product', 'Tazama Bidhaa')) + ' →</button>';
        }
        if (bannerHtml || actHtml || moreHtml) {
            html += '<div class="ch-nego-more">' + bannerHtml + actHtml + moreHtml + '</div>';
        }
        return html + '</div>';
    }

    function renderLocationCard(msg) {
        var loc = msg.location || {};
        var name = loc.name || T('ch_location', 'Mahali');
        var q = encodeURIComponent((loc.name || '') + (loc.lat ? ' ' + loc.lat + ',' + loc.lng : ''));
        var maps = 'https://maps.google.com/?q=' + q;
        return '<div class="ch-loc-card">'
            + '<div class="ch-loc-pin">' + (window.skhNavIcon?window.skhNavIcon('map',14):'') + '</div>'
            + '<div class="ch-loc-info"><b>' + esc(name) + '</b>'
            + (loc.lat ? '<span>' + Number(loc.lat).toFixed(5) + ', ' + Number(loc.lng).toFixed(5) + '</span>' : '')
            + '</div>'
            + '<a class="ch-loc-open" href="' + maps + '" target="_blank" rel="noopener">↗</a>'
            + '</div>'
            + (msg.text ? '<div style="margin-top:6px;white-space:pre-wrap;">' + esc(msg.text) + '</div>' : '');
    }

    // [CHAT UI v1.0 2026-09] Menyu ya ujumbe (spec §16): vitendo HALALI tu,
    // kulingana na hali/mhusika. Sio "ukuta wa vitufe" — vya haraka ni Jibu +
    // Nakili + More (⋯) tu; vingine vinafunguka kwenye menyu (long-press / right-click).
    /* [ACTIONS 2026-12-25] Owner: "Ondoa maandishi ya actions yanayoonekana
       chini ya kila ujumbe (Jibu · Nakili · Zaidi). Long press/right-click
       ifungue contextual menu." Kwa hiyo markup hii haitengenezwi tena —
       lakini action ZOTE zinaendelea kupatikana kupitia sheet ile ile
       (window.skhChatActions → actionDefsFor): Jibu · React · Nakili ·
       Sambaza (forward) · Hifadhi · Shiriki · Hariri · Futa · Ripoti, pamoja
       na vitendo vya aina ya ujumbe (bidhaa/oda/media). Long-press na
       right-click zinafungua sheet hiyo (js/app/104-chat-shell.js §6).
       Function inabakiwepo kwa sababu wito wake upo kwenye renderer mbalimbali. */
    function renderActions() {
        return '';
    }

    // [COMMERCE SIDES 2026-09] Tambua upande wa tukio la biashara: kadi za
    // ofa/majadiliano/oda huonyeshwa upande wa ALIYETENDA (mtoaji ujumbe),
    // ili mnunuzi na muuzaji/msafirishaji watofautiane kama kwenye chat ya
    // kawaida. Matukio tupu (bila mtendaji) hurudi null → huonekana katikati.
    function eventSnapshotOf(msg) {
        if (msg.negotiationSnapshot) return msg.negotiationSnapshot;
        if (msg.nego && msg.nego.snapshot) return msg.nego.snapshot;
        if (msg.orderSnapshot) return msg.orderSnapshot;
        if (msg.deliverySnapshot) return msg.deliverySnapshot;
        if (msg.offerSnapshot) return msg.offerSnapshot;
        return null;
    }
    function eventSideOf(msg, isMe) {
        // Kadi tu (si ukumbusho wa maandishi wa mfumo).
        var cardTypes = ['negotiation', 'offer', 'order', 'delivery', 'product', 'service', 'transport'];
        if (cardTypes.indexOf(msg.type) === -1) return null;
        var snap = eventSnapshotOf(msg);
        var actorId = msg.senderId || null;
        if (!actorId && snap) {
            actorId = snap.lastActorId || snap.currentActorId
                || (Array.isArray(snap.history) && snap.history.length ? snap.history[snap.history.length - 1].actorId : null)
                || null;
        }
        if (!actorId) return null;
        return actorId === myUid() ? 'mine' : 'theirs';
    }
    // Jina dogo la juu ya kadi: "Wewe · Mnunuzi" / "Jina · Muuzaji".
    function eventCaption(msg, side) {
        var snap = eventSnapshotOf(msg) || {};
        var ctype = snap.commerceType || msg.type;
        var me = myUid();
        var roleFor = function (uid) {
            if (!uid) return '';
            if (snap.buyerId === uid) return ctype === 'service' ? 'Mteja' : 'Mnunuzi';
            if (snap.sellerId === uid) {
                if (ctype === 'transport') return 'Msafirishaji';
                if (ctype === 'service') return 'Mtoa huduma';
                return 'Muuzaji';
            }
            return '';
        };
        var who, role;
        if (side === 'mine') {
            who = 'Wewe'; role = roleFor(me);
        } else {
            var core = skh.chatCore || {};
            who = core.partnerName || (msg.senderName || '');
            var senderId = msg.senderId || (snap.lastActorId) || core.partnerUid;
            role = roleFor(senderId);
        }
        var dotIc = side === 'mine' ? (window.skhNavIcon ? window.skhNavIcon('check', 11) : '')
                                    : (window.skhNavIcon ? window.skhNavIcon('chat', 11) : '');
        return dotIc + ' ' + esc(who || (side === 'mine' ? 'Wewe' : 'Mwanza biashara')) + (role ? ' · ' + esc(role) : '');
    }

    function renderMessageList(msgs, conv) {
        var me = myUid();
        // [NEGO DIALOGUE FIX] Kumeza snapshot ya majadiliano iliyo kwenye ujumbe
        // wa hivi karibuni — huhakikisha jibu la mwenzaji (muuzaji→mnunuzi)
        // lionekane papo hata kama msikilizaji wa negotiations amekosa.
        ingestLatestNegoFromMsgs(msgs);
        var byId = {}; msgs.forEach(function (m) { byId[m.id] = m; });
        var lastMeIdx = -1;
        for (var i = msgs.length - 1; i >= 0; i--) { if (msgs[i].senderId === me && !msgs[i].system) { lastMeIdx = i; break; } }
        // [MSG STATUS UNIFY 2026-09] Tazama pia ni ujumbe wa mwisho wangu wa AINA
        // YOYOTE (normal // negotiation // offer // counter) — mtiririko huo
        // unahitaji hali ileile ya Sent/Delivered/Read kama meseji ya kawaida.
        var lastMineAnyIdx = -1;
        for (var i3 = msgs.length - 1; i3 >= 0; i3--) { if (msgs[i3].senderId === me) { lastMineAnyIdx = i3; break; } }

        // [§26-§28 R8 TICKS — TRIPLE STATE 2026-09] BACKEND-BASED:
        //   ✓  SENT     = ujumbe umethibitishwa Firestore (createdAt)
        //   ✓✓ DELIVERED = `deliveredAt[partner] >= createdAt` (receiver-device)
        //   ✓✓ READ     = `lastReadAt[partner] >= createdAt` (alifungua chat)
        // Hakuna fake state: deliveredAt huandikwa na receiver (deliverAck),
        // lastReadAt kwa markRead() — wote backend-truth. Ilioje ungwa juu.
        var __msgTick = function (msg) {
            var partner = (skh.chatCore && skh.chatCore.partnerUid) || null;
            if (!partner || !msg) return '';
            var read = conv.lastReadAt && conv.lastReadAt[partner] && conv.lastReadAt[partner] >= msg.createdAt;
            var delivered = false;
            try {
                var dda = (conv && conv.deliveredAt) || {};
                delivered = !!(dda[partner] && dda[partner] >= msg.createdAt);
            } catch (e) {}
            var singleTick = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
            var doubleTick = '<svg width="17" height="14" viewBox="0 0 30 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" style="margin-left:-9px;"><polyline points="28 6 17 17 12 12"/><polyline points="20 6 9 17 4 12"/></svg>';
            var kind = read ? 'read' : (delivered ? 'delivered' : 'sent');
            var title = read ? T('ch_seen', 'Imesomwa') : (delivered ? T('ch_delivered', 'Imefikia') : T('ch_sent', 'Imetumwa'));
            var bodySvg = kind === 'sent' ? singleTick : (singleTick + doubleTick);
            return '<span class="ch-tick ch-tick--' + kind + '" title="' + title + '">' + bodySvg + '</span>';
        };

        // [NEGO ENGINE 2026-09] Kadi ya MWISHO ya negotiation inayoishi kwenye
        // mtiririko ndiyo inayobeba VITUFE vya hali ya sasa (spec §8, §28).
        // [SELLER FIX] Kama live listener haijarudi (index haijatumwa, race,
        // au negotiation ya conversation ya zamani iliyounganishwa), tumia
        // kadi ya mwisho ya negotiation pamoja na snapshot yake — ili upande
        // wa pili (mara nyingi muuzaji) usikose vitufe vya kujibu.
        var activeNegoId = (skh.negoCurrent && skh.negoCurrent.negotiationId) || null;
        var lastNegoMsgId = null;
        for (var i2 = msgs.length - 1; i2 >= 0; i2--) {
            if (msgs[i2].type !== 'negotiation' || !msgs[i2].negotiationId) continue;
            if (activeNegoId) {
                if (msgs[i2].negotiationId === activeNegoId) { lastNegoMsgId = msgs[i2].id; break; }
            } else {
                lastNegoMsgId = msgs[i2].id;
                activeNegoId = msgs[i2].negotiationId;
                break;
            }
        }

        var partnerName = (skh.chatCore && skh.chatCore.partnerName) || '';
        // [CHAT UI 2026-12-24] Classes added so css/91-chat-conversation.css can frame
        // these notes coherently. The inline styles stay as a no-CSS fallback; the
        // stylesheet overrides them. No behaviour or data changed.
        // [CHAT UI 2026-12-24] Dokezo la "telezesha" ni maelezo ya mgongono —
        // linafaa kwa mazungumzo mapya, lakini kwa mazungumzo matamu ni kelele
        // ya kila sekunde. Linaonekana tu kwa mazungumzo yenye ujumbe chache.
        var swipeHint = (msgs.length <= 3)
            ? '<div class="ch-swipe-hint">↔ ' + T('ch_swipe_hint', 'Telezesha ujumbe kando ili kujibu (reply)') + '</div>'
            : '';
        var html = '<div class="ch-secure-note" style="text-align:center;font-size:13px;color:#667781;margin-bottom:16px;background:#fff;padding:6px 14px;border-radius:8px;align-self:center;box-shadow:0 1px 1px rgba(0,0,0,0.08);">' + T('ch_secure', 'Mawasiliano yanalindwa') + '</div>'
            + swipeHint;
        if (!msgs.length) {
            html += '<p class="ch-empty-note" style="text-align:center;color:#667781;font-size:13px;margin-top:16px;">' + T('ch_empty', 'Hamna meseji bado. Anza mazungumzo!') + '</p>';
        }
        /* [CHAT UI 2026-12-25] Date separators + "Mpya" (unread) divider.
           Zote mbili zilikuwa HAZIPO: mtiririko ulikuwa bulklati ya mawingu bila
           kiolezo cha siku, na ujumbe usiosomwa haukuwa na alama ya mwanzo.
           Zinatokana na data iliyopo tayari (`createdAt`, `conv.lastReadAt[me]`,
           `conv.unread[me]`) — hakuna field mpya, hakuna backend iliyoguswa. */
        var __me = me;
        var __lastReadMine = (conv && conv.lastReadAt && conv.lastReadAt[__me]) || null;
        var __hasUnread = !!((conv && conv.unread && conv.unread[__me]) > 0);
        var __unreadId = null;
        if (__hasUnread) {
            for (var __u = 0; __u < msgs.length; __u++) {
                var __m = msgs[__u];
                if (__m && __m.senderId !== __me && !__m.system && __m.createdAt
                    && (!__lastReadMine || __m.createdAt > __lastReadMine)) { __unreadId = __m.id; break; }
            }
        }
        function __dayKey(iso) {
            var d = iso ? new Date(iso) : null;
            if (!d || isNaN(d.getTime())) return '';
            return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
        }
        function __dayLabel(iso) {
            var d = new Date(iso);
            if (isNaN(d.getTime())) return '';
            var today = new Date();
            var k = __dayKey(iso), kt = __dayKey(today.toISOString());
            if (k === kt) return T('ch_day_today', 'Leo');
            var y = new Date(today.getTime() - 86400000);
            if (k === __dayKey(y.toISOString())) return T('ch_day_yesterday', 'Jana');
            var miezi = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ago', 'Sep', 'Okt', 'Nov', 'Des'];
            var sameYear = d.getFullYear() === today.getFullYear();
            return d.getDate() + ' ' + miezi[d.getMonth()] + (sameYear ? '' : ' ' + d.getFullYear());
        }
        var __lastDayKey = '';

        msgs.forEach(function (msg, idx) {
            /* [CARDS 2026-12-26] Kadi ya bidhaa ikifuatiwa MARA MOJA na kadi ya
               majadiliano ya bidhaa HIYO HIYO, haionyeshwi kama kadi ya pekee:
               picha/jina/bei vinaonekana ndani ya kichwa cha kadi ya
               majadiliano, na kiungo cha "Tazama Bidhaa" kiko kwenye maelezo
               yake. Hii ni ile "bidhaa inayojadiliwa", sio nakala ya pili. */
            /* Maandishi (caption) yakiwepo, ujumbe hauondolewi — maandishi ni
               maudhui ya mtumiaji, hayafichwi kamwe. */
            var __isProdCard = (msg.type === 'product' || msg.productRef || msg.productId)
                && !msg.system && !msg.text;
            if (__isProdCard) {
                var __nxt = msgs[idx + 1];
                if (__nxt && __nxt.type === 'negotiation' && !__nxt.deletedAt) {
                    var __ns = __nxt.negotiationSnapshot || (__nxt.nego && __nxt.nego.snapshot) || {};
                    var __np = __ns.productId || __nxt.productId || null;
                    var __mp = (msg.productRef && msg.productRef.id) || msg.productId
                        || (msg.productSnapshot && msg.productSnapshot.id) || null;
                    if (__np && __mp && String(__np) === String(__mp)) return;   // ni kadi ile ile ya bidhaa
                }
            }
            /* Kiolezo cha siku: kinabadilika tu siku ikibadilika. */
            var __k = __dayKey(msg.createdAt);
            if (__k && __k !== __lastDayKey) {
                __lastDayKey = __k;
                html += '<div class="ch-day" role="separator" aria-label="' + esc(__dayLabel(msg.createdAt)) + '"><span>'
                    + esc(__dayLabel(msg.createdAt)) + '</span></div>';
            }
            /* "Mpya": mstari mmoja tu, kabla ya ujumbe wa kwanza ambao haujasomwa. */
            if (__unreadId && msg.id === __unreadId) {
                html += '<div class="ch-unread-sep" role="separator" aria-label="' + esc(T('ch_unread_from_here', 'Ujumbe mpya kuanzia hapa')) + '"><span>'
                    + esc(T('ch_new_msgs', 'Mpya')) + '</span></div>';
            }
            msg._negoActive = (msg.type === 'negotiation' && lastNegoMsgId && msg.id === lastNegoMsgId) ? true : false;
            var isMe = msg.senderId === me;
            var deleted = !!msg.deletedAt;
            var body = deleted
                ? '<span style="font-style:italic;opacity:.6;">' + (window.skhNavIcon?window.skhNavIcon('trash',14):'') + '' + T('ch_deleted', 'Ujumbe umefutwa') + '</span>'
                : renderMessageBody(msg, isMe);
            // [COMMERCE SIDES 2026-09] Kadi za biashara/majadiliano zinafuata
            // UPANDE wa aliyetenda (kijani kulia = wewe, buluu kushoto = mwenzako)
            // kama mawingu ya kawaida; matukio tupu ya mfumo husalia katikati.
            if (msg.system) {
                var side = eventSideOf(msg, isMe);
                if (side === 'mine' || side === 'theirs') {
                    var roleCap = eventCaption(msg, side);
                    // [MSG STATUS UNIFY 2026-09] Tukio la mwisho la matumizi
                    // (offer/negotiation/counter) lionekane na tick — Sent/
                    // Delivered/Read — kama ujumbe wa kawaida. Root cause ilikuwa
                    // hii branch ikaacha tick kabisa kabla ya fix hii.
                    var evTick = (idx === lastMineAnyIdx) ? __msgTick(msg) : '';
                    html += '<div class="ch-msg ch-msg-event" data-msgid="' + esc(msg.id) + '" data-system="1" data-mine="' + (side === 'mine' ? '1' : '0') + '">'
                        + '<div class="ch-event-wrap">'
                        + (roleCap ? '<span class="ch-event-cap">' + roleCap + '</span>' : '')
                        + '<div class="ch-event-card">' + body + '</div>'
                        + '<div class="ch-meta ch-system-meta"><span>' + fmtTime(msg.createdAt) + '</span>' + evTick + '</div>'
                        + '</div></div>';
                    return;
                }
                html += '<div class="ch-msg ch-msg-system" data-msgid="' + esc(msg.id) + '" data-system="1">'
                    + '<div class="ch-system-body">' + body + '</div>'
                    + '<div class="ch-meta ch-system-meta"><span>' + fmtTime(msg.createdAt) + '</span></div>'
                    + '</div>';
                return;
            }
            var quote = '';
            if (msg.replyToId && !deleted) {
                var p = byId[msg.replyToId];
                if (p) {
                    // [REPLY JUMP 2026-11] Bofya kile kilichojibiwa → rukia
                    // ujumbe halisi (unakolezwa kwa sekunde moja).
                    var qBy = p.senderName || nameOfSender(p.senderId);
                    quote = '<div class="ch-quote" data-quote-id="' + esc(p.id) + '" role="button" tabindex="0"'
                        + ' onclick="event.stopPropagation();window.skhChatJumpToMessage(\'' + esc(p.id) + '\')"'
                        + ' title="' + esc(T('ch_jump_original', 'Nenda kwenye ujumbe uliojibiwa')) + '">'
                        + (qBy ? '<b class="ch-quote-by">' + esc(qBy) + '</b>' : '')
                        + '<span class="ch-quote-tx">' + esc(truncate(quotePreviewText(p), 90)) + '</span>'
                        + '</div>';
                } else {
                    quote = '<div class="ch-quote ch-quote--gone">' + esc(T('ch_quote_gone', 'Ujumbe uliojibiwa haupatikani')) + '</div>';
                }
            }
            var readStat = '';
            /* [SEND-FIX 2026-09-21] Hali za optimistic: saa ya "inatuma" na
               kitufe chekundu cha "jaribu tena" — badala ya kimya. */
            if (msg._pending) {
                readStat = '<span class="ch-tick ch-tick--pending" title="' + T('ch_sending', 'Inatuma...') + '">◷</span>';
            } else if (msg._failed) {
                readStat = '<button type="button" class="ch-retry" onclick="event.stopPropagation();window.skhChatRetrySend(\'' + esc(msg.id) + '\')">↻ ' + T('ch_retry', 'Jaribu Tena') + '</button>';
            } else if (isMe && idx === lastMeIdx) {
                // [DEDUP 2026-09] Builder moja __msgTick (mlipuko wa codebase):
                // haijachezwa kwa nafasi zote — logic ya tick ni MOJA.
                readStat = __msgTick(msg);
            }
            // [CHAT FIX 2026-09] Jina la mtumaji kwenye ujumbe wa MWENZAKE (si wangu).
            var senderLabel = (!isMe && partnerName) ? '<span class="ch-sender">' + esc(partnerName) + '</span>' : '';
            // [CHAT UI 2026-12-24] `ch-same` ilikuwa kwenye CSS tangu 24-chat-ui-v2.css
            // lakini hakuna JS ilipoongeza — mkia mmoja kwa mfululizo na jina la mtumiaji
            // lilirudi kila ujumbe. Sasa tunaitambua hapa: ujumbe unaofuata ule wa mtu
            // mmoja hupata `ch-same`, hivyo CSS inaweza kuweka jina MOJA tu kwa mfululizo
            // na mkia mmoja tu. Hii ni ya kuonekana tu — data, senderId na ticks havijagawa.
            var prevMsg = idx > 0 ? msgs[idx - 1] : null;
            var sameAsPrev = !!(prevMsg && !prevMsg.system && !msg.system
                && prevMsg.senderId && prevMsg.senderId === msg.senderId);
            var __pendCls = msg._pending ? ' ch-msg--pending' : (msg._failed ? ' ch-msg--failed' : '');
            if (sameAsPrev) __pendCls += ' ch-same';
            if (flashMsgId && Date.now() < flashUntil && String(msg.id) === flashMsgId) __pendCls += ' ch-msg--flash';
            html += '<div class="ch-msg' + __pendCls + '" data-msgid="' + esc(msg.id) + '" data-mine="' + (isMe ? '1' : '0') + '"'
                + (msg._failed ? ' onclick="window.skhChatRetrySend(\'' + esc(msg.id) + '\')"' : '') + '>'
                + '<div class="chat-bubble ' + (isMe ? 'me' : 'them') + '">' + senderLabel + quote + body + '</div>'
                + renderReactions(msg, me)
                + '<div class="ch-meta"><span>' + fmtTime(msg.createdAt) + (msg.editedAt ? ' · ' + T('ch_edited', 'imehaririwa') : '') + '</span>' + readStat + '</div>'
                + renderActions(msg, isMe)
                + '</div>';
        });
        return html;
    }

    // [REPLY JUMP 2026-11] Majina, muhtasari na kuruka hadi ujumbe husika.
    function nameOfSender(uid) {
        try {
            var core = skh.chatCore || {};
            var conv = core.conv || {};
            var meta = (conv.participantMeta || {})[uid];
            if (meta && meta.name) return meta.name;
            if (uid && uid === core.partnerUid && core.partnerName) return core.partnerName;
            if (uid && skh.currentUser && uid === skh.currentUser.uid) return (skh.currentUserData && skh.currentUserData.displayName) || T('ch_you', 'Wewe');
        } catch (e) {}
        return '';
    }
    function quotePreviewText(m) {
        if (!m) return '';
        if (m.deletedAt) return T('ch_deleted', 'Ujumbe umefutwa');
        var t = m.text || '';
        if (!t) {
            if (m.type === 'product' || m.productId) t = (m.productTitle || T('card_product_def', 'Bidhaa'));
            else if (m.type === 'image' || m.imageUrl) t = T('ch_photo', 'Picha');
            else if (m.type === 'audio' || m.audioUrl) t = T('ch_voice', 'Ujumbe wa sauti');
            else if (m.type === 'negotiation') t = T('ch_nego_card', 'Ofa / majadiliano');
            else if (m.type === 'order') t = T('ch_order_card', 'Oda');
            else t = '…';
        }
        return t;
    }
    /* [REPLY JUMP 2026-11] Stream inaweza kuchorwa upya (scroll/typing/live) —
       hivyo kikolezo huhifadhiwa kwa id na kurejeshwa na renderer. */
    var flashMsgId = null, flashUntil = 0;
    window.skhChatJumpToMessage = function (msgId) {
        if (!msgId) return false;
        flashMsgId = String(msgId);
        flashUntil = Date.now() + 1800;
        var sel = '[data-msgid="' + String(msgId).replace(/"/g, '\\"') + '"], [data-mid="' + String(msgId).replace(/"/g, '\\"') + '"]';
        var el = null;
        try { el = document.querySelector('#chatMessages ' + sel) || document.querySelector(sel); } catch (e) {}
        if (!el) {
            // Ujumbe wa zamani haupo kwenye skrini — jaribu kupakia zaidi.
            try { if (typeof window.skhChatLoadOlder === 'function') window.skhChatLoadOlder(); } catch (e2) {}
            try { if (typeof window.skhToast === 'function') window.skhToast(T('ch_quote_older', 'Ujumbe huu uko juu — pakia zaidi ili kuuona'), 'info'); } catch (e3) {}
            return false;
        }
        try {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.classList.add('ch-msg--flash');
            setTimeout(function () {
                try {
                    if (Date.now() >= flashUntil) {
                        var cur = document.querySelector('[data-msgid="' + flashMsgId + '"]');
                        if (cur) cur.classList.remove('ch-msg--flash');
                        flashMsgId = null;
                    }
                } catch (e) {}
            }, 1800);
        } catch (e4) {}
        return true;
    };

    // [NEGO ENGINE 2026-09] Rejesha mtiririko wa chat (kadi za negotiation
    // hubadilika hali/vitufe mara injini inapobadilisha state) bila kupoteza
    // nafasi ya kusogeza.
    function renderChatStream() {
        var chatDiv = document.getElementById('chatMessages');
        var core = skh.chatCore || {};
        if (!chatDiv || !core.convId) return;
        var msgs = filteredMsgs(core.msgs || []);
        var html = renderMessageList(msgs, core.conv || {});
        if (msgs.length >= msgLimit) html += '<div style="text-align:center;margin-top:8px;"><button type="button" class="ch-ctxbtn" onclick="window.skhChatLoadOlder()">' + T('ch_load_older', 'Pakia ujumbe wa zamani') + '</button></div>';
        renderIntoStream(chatDiv, html);
        try { chatNoteArrival(msgs); } catch (e1) {}
        try { updateChatPills(); } catch (e2) {}
    }

    window.skhChatRenderStream = renderChatStream;

    function markRead(convId, conv) {
        var me = myUid();
        if (!convId || !me) return;
        var unread = Object.assign({}, (conv && conv.unread) || {});
        var lastReadAt = Object.assign({}, (conv && conv.lastReadAt) || {});
        
        // Ikiwa tayari ni 0, hakuna haja ya kuandika tena Firestore
        if ((unread[me] || 0) === 0 && lastReadAt[me]) return;
        
        /* [CHAT READ FIX 2026-12-11] Field paths za uid YANGU tu. Kuandika map nzima ya unread/lastReadAt kutoka
           snapshot iliyopitwa na wakati kungerudisha thamani ya zamani ya mwenzangu — na rules (convUnreadOk /
           convSelfMapsOk) zingekataa write nzima, kwa hiyo "nimesoma" (✓✓ za bluu) isingefika kimya kimya. */
        var readPatch = {};
        readPatch['unread.' + me] = 0;
        readPatch['lastReadAt.' + me] = nowIso();
        skh.updateDoc(skh.doc(skh.db, 'conversations', convId), readPatch).catch(function () {});

        // Sasisha mara moja beji ya chini au ya juu ya chat
        var badge = document.getElementById('chatBadge');
        if (badge) {
            var cur = parseInt(badge.textContent || '0', 10);
            if (cur > 0) {
                cur = Math.max(0, cur - 1);
                badge.textContent = cur > 0 ? String(cur) : '';
                badge.style.display = cur > 0 ? 'flex' : 'none';
            }
        }
    }

    var partnerSubtitleState = '';
    var partnerRoleCache = {};
    function roleSubtitleFrom(roleRaw0) {
        var roleRaw = String(roleRaw0 || '').toLowerCase();
        if (roleRaw === 'seller' || roleRaw === 'muuzaji') return T('role_seller', 'Muuzaji');
        if (roleRaw === 'transport' || roleRaw === 'transporter' || roleRaw === 'driver' || roleRaw === 'msafirishaji') return T('role_transporter', 'Msafirishaji');
        if (roleRaw === 'service' || roleRaw === 'provider') return T('role_provider', 'Mtoa huduma');
        if (roleRaw === 'agent' || roleRaw === 'wakala') return T('role_agent', 'Wakala');
        if (roleRaw === 'buyer' || roleRaw === 'mnunuzi') return T('role_buyer', 'Mnunuzi');
        return '';
    }
    window.skhChatSetPartnerRole = function (uid, role) { if (uid && role) partnerRoleCache[uid] = role; };
    function updateHeaderSub(conv) {
        var core = skh.chatCore || {};
        // [NAME FIX 2026-11] Baadhi ya modules (78/81/93) huunda upya
        // skh.chatCore, hivyo subEl hupotea. Tafuta kipengele moja kwa moja.
        var el = core.subEl || document.getElementById('chatSub');
        if (!el) return;
        core.subEl = el;
        // [CHAT HEADER v2] Jina tu kawaida; "anaandika…" huonekana kwa maandishi
        // madogo tu wakati mwenzawe anaandika (km. sekunde 8 za mwisho).
        var typingAge = conv.typing && conv.typing.at ? (Date.now() - new Date(conv.typing.at).getTime()) : Infinity;
        var typingFresh = typingAge < 8000;
        clearTimeout(core.typingExpire);
        if (conv.typing && conv.typing.uid && conv.typing.uid === core.partnerUid && typingFresh) {
            el.innerHTML = '<span class="ch-typing-dots"><i></i><i></i><i></i></span> ' + T('ch_typing', 'anaandika…');
            // [CHAT FIX 2026-12-11] "anaandika…" isibaki milele kama write ya kusafisha ya mwenzangu ilipotea
            // (mtandao/app kufungwa): kagua upya alama inapopitwa na wakati.
            var convIdNow = core.convId;
            core.typingExpire = setTimeout(function () {
                var c2 = skh.chatCore || {};
                if (c2.convId === convIdNow && c2.conv) updateHeaderSub(c2.conv);
            }, Math.max(250, 8000 - Math.max(0, typingAge)) + 50);
            return;
        }
        el.textContent = partnerSubtitleState || core.partnerSubtitle || '';
    }

    /* [VERTICAL NAV 2026-11] Chora stream bila kupoteza nafasi ya msomaji.
       - Ukiwa chini → enda chini (ujumbe mpya unaonekana kawaida).
       - Ukiwa juu  → dumisha ujumbe wa kwanza unaoonekana pale pale
         (anchor halisi, sio makisio ya scrollHeight — hayo yalikuwa
         yanasababisha kuruka kwa mara mbili). */
    function renderIntoStream(chatDiv, html) {
        if (!chatDiv) return;
        var atBottom = (chatDiv.scrollHeight - chatDiv.scrollTop - chatDiv.clientHeight) < 90;
        var anchor = null;
        if (!atBottom) {
            try {
                var box = chatDiv.getBoundingClientRect();
                var rows = chatDiv.querySelectorAll('[data-msgid]');
                for (var i = 0; i < rows.length; i++) {
                    var r = rows[i].getBoundingClientRect();
                    if (r.bottom > box.top + 6) {
                        anchor = { id: rows[i].getAttribute('data-msgid'), top: r.top - box.top };
                        break;
                    }
                }
            } catch (e) {}
        }
        chatDiv.innerHTML = html;
        if (atBottom) { chatDiv.scrollTop = chatDiv.scrollHeight; return; }
        if (anchor && anchor.id) {
            try {
                var el2 = chatDiv.querySelector('[data-msgid="' + (window.CSS && CSS.escape ? CSS.escape(anchor.id) : anchor.id) + '"]');
                if (el2) {
                    var box2 = chatDiv.getBoundingClientRect();
                    var diff = (el2.getBoundingClientRect().top - box2.top) - anchor.top;
                    if (Math.abs(diff) > 1) chatDiv.scrollTop += diff;
                }
            } catch (e2) {}
        }
    }

    /* ==========================================================================
       [VERTICAL NAV 2026-11] Kusogeza ndani ya mazungumzo.
       - "Rudi chini" pill ukiwa juu sana.
       - "Ujumbe mpya (n)" pill ujumbe ukifika wakati unnasoma zamani.
       - Auto-load ujumbe wa zamani ufikapo ukingo wa juu (guarded).
       ========================================================================== */
    var lastSeenMsgId = null;
    var pendingNewCount = 0;
    var olderLoadAt = 0;

    function chatIsAtBottom() {
        var el = document.getElementById('chatMessages');
        if (!el) return true;
        return (el.scrollHeight - el.scrollTop - el.clientHeight) < 90;
    }
    function chatNoteArrival(msgs) {
        var arr = msgs || (skh.chatCore || {}).msgs || [];
        var last = arr.length ? arr[arr.length - 1] : null;
        var id = last ? last.id : null;
        if (!id || id === lastSeenMsgId) return;
        var first = !lastSeenMsgId;
        lastSeenMsgId = id;
        if (first) return;                       // render ya kwanza si "mpya"
        if (chatIsAtBottom()) { pendingNewCount = 0; return; }
        pendingNewCount++;
    }
    function ensurePillHost() {
        var host = document.getElementById('skhChatPills');
        if (host) return host;
        var list = document.getElementById('chatMessages');
        if (!list || !list.parentElement) return null;
        host = document.createElement('div');
        host.id = 'skhChatPills';
        host.innerHTML = '<button type="button" class="skh-pill skh-pill--new" onclick="window.skhChatScrollToLatest()" hidden>'
            + '<span class="skh-pill-dot"></span><span class="skh-pill-txt"></span></button>'
            + '<button type="button" class="skh-pill skh-pill--down" onclick="window.skhChatScrollToLatest()" hidden aria-label="Rudi chini">'
            + '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="m6 13 6 6 6-6"/></svg></button>';
        var parent = list.parentElement;
        try { if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative'; } catch (e) {}
        parent.insertBefore(host, list.nextSibling);
        return host;
    }
    function updateChatPills() {
        var host = ensurePillHost();
        if (!host) return;
        var el = document.getElementById('chatMessages');
        var far = el ? (el.scrollHeight - el.scrollTop - el.clientHeight) > 260 : false;
        var newBtn = host.querySelector('.skh-pill--new');
        var downBtn = host.querySelector('.skh-pill--down');
        if (newBtn) {
            var showNew = pendingNewCount > 0;
            newBtn.hidden = !showNew;
            var txt = newBtn.querySelector('.skh-pill-txt');
            if (txt) txt.textContent = pendingNewCount > 1
                ? (T('ch_new_msgs_n', 'Ujumbe mpya') + ' (' + pendingNewCount + ')')
                : T('ch_new_msg', 'Ujumbe mpya');
        }
        if (downBtn) downBtn.hidden = !(far && !pendingNewCount);
    }
    window.skhChatScrollToLatest = function () {
        var el = document.getElementById('chatMessages');
        pendingNewCount = 0;
        if (el) {
            try { el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }); }
            catch (e) { el.scrollTop = el.scrollHeight; }
        }
        updateChatPills();
    };
    window.skhChatUpdatePills = updateChatPills;

    function bindChatScroll() {
        var el = document.getElementById('chatMessages');
        if (!el || el._skhScrollBound) return;
        el._skhScrollBound = true;
        el.addEventListener('scroll', function () {
            if (pendingNewCount && chatIsAtBottom()) pendingNewCount = 0;
            updateChatPills();
            // Ukingo wa juu: pakia ujumbe wa zamani (mara moja kwa sekunde 4).
            if (el.scrollTop < 80) {
                var core = skh.chatCore || {};
                var count = (core.msgs || []).length;
                if (count >= msgLimit && Date.now() - olderLoadAt > 4000) {
                    olderLoadAt = Date.now();
                    try { window.skhChatLoadOlder(); } catch (e) {}
                }
            }
        }, { passive: true });
        updateChatPills();
    }

    var listenWatch = null;
    function clearChatSyncWarning() {
        var warning = document.getElementById('skhChatSyncWarning');
        if (warning && warning.parentNode) warning.parentNode.removeChild(warning);
    }
    function showChatSyncWarning(convId, openToken, err) {
        var active = skh.chatCore || {};
        if (active.convId !== convId || active.openToken !== openToken) return;
        var surface = document.getElementById('chatMainSurface');
        if (!surface) return;
        var warning = document.getElementById('skhChatSyncWarning');
        if (!warning) {
            warning = document.createElement('div');
            warning.id = 'skhChatSyncWarning';
            warning.className = 'skh-chat-sync-warning';
            warning.setAttribute('role', 'status');
            warning.setAttribute('aria-live', 'polite');
            var text = document.createElement('span');
            text.textContent = T('ch_sync_warning', 'Baadhi ya taarifa za mazungumzo hazijasawazishwa. Ujumbe bado unaweza kuonekana.');
            var retry = document.createElement('button');
            retry.type = 'button';
            retry.className = 'skh-chat-sync-retry';
            retry.textContent = T('ch_reconnect', 'Unganisha tena');
            retry.addEventListener('click', function () { window.skhChatRetryHistory(); });
            warning.appendChild(text);
            warning.appendChild(retry);
            surface.insertBefore(warning, document.getElementById('chatMessages') || null);
        }
        warning.setAttribute('data-error-code', chatErrorCode(err, 'CHAT_CONVERSATION_LISTENER'));
    }
    window.skhChatRetryHistory = function () {
        try {
            var c = skh.chatCore || {};
            if (c.convId) listen(c.convId);
        } catch (e) {}
    };
    function listen(convId, openToken) {
        var chatDiv = document.getElementById('chatMessages');
        if (!chatDiv) return;
        clearChatSyncWarning();
        if (skh.chatCoreUnsub) { try { skh.chatCoreUnsub(); } catch (e) {} skh.chatCoreUnsub = null; }
        if (skh.chatCoreConvUnsub) { try { skh.chatCoreConvUnsub(); } catch (e) {} skh.chatCoreConvUnsub = null; }
        if (listenWatch) { try { clearTimeout(listenWatch); } catch (e) {} listenWatch = null; }
        openToken = openToken || ((skh.chatCore || {}).openToken);
        setChatState(CHAT_STATES.CONNECTING);
        chatDiv.innerHTML = '<p style="text-align:center;color:#667781;padding:30px 10px;font-size:13px;">' + T('ch_loading', 'Inapakia meseji...') + '</p>';

        /* [HISTORY-WATCHDOG 2026-09-21] "Inapakia..." milele hairuhusiwi:
           snapshot ya kwanza isipofika ndani ya 12s (mtandao/listener
           issue), onyesha retry badala ya spinner ya milele. */
        var firstSnapDone = false;
        listenWatch = setTimeout(function () {
            listenWatch = null;
            if (firstSnapDone) return;
            var active = skh.chatCore || {};
            if (active.convId !== convId || active.openToken !== openToken) return;
            setChatState(CHAT_STATES.ERROR, { code: 'LISTENER_TIMEOUT' });
            try {
                chatDiv.innerHTML = '<div class="skh-chat-state"><b>' + T('ch_connect_fail', 'Chat haikuweza kuunganishwa.') + '</b>'
                    + '<span>' + T('ch_history_slow', 'Ujumbe wa zamani unachukua muda kupakia.') + '</span>'
                    + '<button type="button" class="skh-chat-btn" onclick="window.skhChatRetryHistory()">' + T('ch_retry', 'Jaribu Tena') + '</button></div>';
            } catch (e) {}
        }, 10000);

        var q = skh.query(skh.collection(skh.db, 'conversations/' + convId + '/messages'), skh.orderBy('createdAt', 'asc'), skh.limit(msgLimit));
        skh.chatCoreUnsub = skh.onSnapshot(q, function (snap) {
            var activeCore = skh.chatCore || {};
            if (activeCore.convId !== convId || activeCore.openToken !== openToken) return;
            firstSnapDone = true;
            if (listenWatch) { try { clearTimeout(listenWatch); } catch (e) {} listenWatch = null; }
            var msgs = [];
            if (snap && snap.forEach) snap.forEach(function (d) { msgs.push(Object.assign({ id: d.id }, d.data())); });
            activeCore.msgs = msgs;
            setChatState(msgs.length ? CHAT_STATES.READY : CHAT_STATES.EMPTY);
            /* [HISTORY-WATCHDOG 2026-09-21] Render isiangushe kimya — data
               ya zamani isiyotarajiwa ikivunja render, onyesha retry. */
            var html = '';
            try {
                html = renderMessageList(filteredMsgs(msgs), (skh.chatCore || {}).conv || {});
            } catch (eRender) {
                try { console.error('[chat render]', eRender); } catch (e2) {}
                html = '<div style="text-align:center;padding:30px 16px;">'
                    + '<p style="color:#b91c1c;font-size:13px;">' + T('ch_render_fail', 'Imeshindwa kuonyesha ujumbe.') + '</p>'
                    + '<button type="button" onclick="window.skhChatRetryHistory()" style="margin-top:10px;padding:8px 16px;background:#17604E;color:#fff;border:none;border-radius:8px;cursor:pointer;font-weight:700;">' + T('ch_retry', 'Jaribu Tena') + '</button>'
                    + '</div>';
            }
            if (msgs.length >= msgLimit) html += '<div style="text-align:center;margin-top:8px;"><button type="button" class="ch-ctxbtn" onclick="window.skhChatLoadOlder()">' + T('ch_load_older', 'Pakia ujumbe wa zamani') + '</button></div>';
            /* [VERTICAL NAV 2026-11] Nafasi ya kusogeza inadumishwa:
               1. Ukiwa chini → ujumbe mpya unaonekana kawaida (enda chini).
               2. Ukiwa juu ukisoma zamani → HAKUNA kurushwa chini; nafasi
                  yako inadumishwa kwa anchor (scrollHeight/scrollTop).
               3. Ujumbe mpya ukifika ukiwa juu → pill "Ujumbe mpya (n)". */
            if (!chatDiv.__skhHasRows) { chatDiv.innerHTML = html; chatDiv.scrollTop = chatDiv.scrollHeight; }
            else { renderIntoStream(chatDiv, html); }
            chatDiv.__skhHasRows = true;
            try { chatNoteArrival(msgs); } catch (eNA) {}
            try { updateChatPills(); } catch (eUP) {}

            // [§27 R8 DELIVERED-ACK 2026-09] Ujumbe umeikawa DEVICE/session ya
            // mwenzangu — andika `deliveredAt[me]` backend (si timestamp ya client
            // pekee). SINGLE write per latest (ref-count throttled kwa `skh._lastDeliv`).
            try {
                var me0 = myUid();
                var core0 = skh.chatCore || {};
                var dlv0 = ((core0.conv && core0.conv.deliveredAt) || {});
                var myCurrent = dlv0[me0] || '';
                var latestPartner = null;
                for (var ki = msgs.length - 1; ki >= 0; ki--) {
                    if (msgs[ki] && msgs[ki].senderId && msgs[ki].senderId !== me0 && msgs[ki].createdAt) { latestPartner = msgs[ki].createdAt; break; }
                }
                if (latestPartner && (!myCurrent || latestPartner > myCurrent) && skh._lastDelivAck !== latestPartner) {
                    skh._lastDelivAck = latestPartner;
                    var nextDlv = Object.assign({}, dlv0); nextDlv[me0] = latestPartner;
                    skh.updateDoc(skh.doc(skh.db, 'conversations', convId), { deliveredAt: nextDlv }).catch(function () { skh._lastDelivAck = null; });
                }
            } catch (e) {}
        }, function (err) {
            var activeCore = skh.chatCore || {};
            if (activeCore.convId !== convId || activeCore.openToken !== openToken) return;
            if (listenWatch) { try { clearTimeout(listenWatch); } catch (e) {} listenWatch = null; }
            chatLog('CHAT_LISTENER', err, { conversationId: convId });
            setChatState(CHAT_STATES.ERROR, { code: chatErrorCode(err, 'CHAT_LISTENER') });
            chatDiv.innerHTML = '<div class="skh-chat-state"><b>' + T('ch_load_fail', 'Imeshindwa kupakia meseji.') + '</b>'
                + '<span>' + T('ch_retry_sub', 'Angalia mtandao kisha jaribu tena.') + '</span>'
                + '<button type="button" class="skh-chat-btn" onclick="window.skhChatRetryHistory()">' + T('ch_retry', 'Jaribu Tena') + '</button></div>';
        });

        // Msimamizi wa conversation (typing + read receipts + unread).
        var convRef = skh.doc(skh.db, 'conversations', convId);
        skh.chatCoreConvUnsub = skh.onSnapshot(convRef, function (snap) {
            var core = skh.chatCore || {};
            if (core.convId !== convId || core.openToken !== openToken) return;
            if (!snap || !snap.exists || !snap.exists()) return;
            clearChatSyncWarning();
            var conv = snap.data();
            var oldConv = core.conv || {};
            core.conv = conv;
            updateHeaderSub(conv);
            markRead(convId, conv);
            // [§26-§28 R8 TICKS] partner lastReadAt imebadilika → re-render
            // stream (scroll inabaki) ili tick iwapo --read moja kwa moja —
            // backend-truth, si client e-mail.
            var partner = core.partnerUid;
            var oldLra = partner && oldConv.lastReadAt ? oldConv.lastReadAt[partner] : null;
            var newLra = partner && conv.lastReadAt ? conv.lastReadAt[partner] : null;
            if (oldLra !== newLra) { try { renderChatStream(); } catch (e) {} }
            // [§27 R8 DELIVERED] daliz-prototaga za deliveredAt zikibadilika kwa mwenzake —
            // re-render (scroll-stable) ili ✓✓ iwite-native-tumplet-yauna-nyesh-siv.
            try {
                var oldDlv = partner && oldConv.deliveredAt ? oldConv.deliveredAt[partner] : null;
                var newDlv = partner && conv.deliveredAt ? conv.deliveredAt[partner] : null;
                if (oldDlv !== newDlv) renderChatStream();
            } catch (e) {}
        }, function (err) {
            var core = skh.chatCore || {};
            if (core.convId !== convId || core.openToken !== openToken) return;
            chatLog('CHAT_CONVERSATION_LISTENER', err, { conversationId: convId });
            showChatSyncWarning(convId, openToken, err);
        });
    }

    // ---------- Chip ya kujibu (reply) ----------
    function renderReplyChip() {
        var host = document.getElementById('chatReplyChip');
        var composer = document.getElementById('chatComposer');
        if (!composer) return;
        if (!host) {
            host = document.createElement('div');
            host.id = 'chatReplyChip';
            composer.parentElement.insertBefore(host, composer);
        }
        var core = skh.chatCore || {};
        if (!core.replyTo) { host.style.display = 'none'; host.innerHTML = ''; return; }
        host.style.display = 'block';
        // [REPLY UX 2026-11] Onyesha NANI unamjibu + aina ya maudhui + kitufe cha
        // kughairi kinachoeleweka (awali kilikuwa icon tupu).
        var rt = core.replyTo;
        var byName = rt.senderName || nameOfSender(rt.senderId) || T('ch_partner', 'Mteja');
        var preview = quotePreviewText(rt) || '';
        host.innerHTML = '<div class="ch-replychip">'
            + '<span class="ch-rc-bar" aria-hidden="true"></span>'
            + '<span class="ch-rc-body">'
            +   '<b class="ch-rc-by">' + esc(T('ch_replying_to', 'Unajibu') + ' ' + byName) + '</b>'
            +   '<span class="ch-rc-tx">' + esc(truncate(preview, 90)) + '</span>'
            + '</span>'
            + '<button type="button" class="ch-rc-x" onclick="window.skhChatCancelReply()" aria-label="' + esc(T('ch_cancel', 'Ghairi')) + '" title="' + esc(T('ch_cancel', 'Ghairi')) + '">'
            + (window.skhNavIcon ? window.skhNavIcon('x', 15) : '&times;') + '</button>'
            + '</div>';
    }

    // [CHAT HEADER v2 2026-09] Vitendo vya mazungumzo viko ndani ya menyu
    // ya nukta tatu (juu kulia): Nyamazisha, Hifadhi (Archive), Zuia, Ripoti.
    var headMenuState = { convId: null, partnerUid: null };
    function hIco(name, size) {
        return window.skhNavIcon ? window.skhNavIcon(name, size || 15) : '';
    }
    function closeHeadMenu() {
        var menu = document.getElementById('chatHeadMenu');
        var btn = document.getElementById('chatMenuBtn');
        if (menu) {
            menu.hidden = true;
            menu.setAttribute('hidden', '');
            menu.style.display = 'none';
        }
        if (btn) btn.setAttribute('aria-expanded', 'false');
    }
    window.skhChatHeadMenuClose = closeHeadMenu;

    window.skhChatToggleHeadMenu = function (e) {
        if (e) {
            if (e.stopPropagation) e.stopPropagation();
            if (e.preventDefault) e.preventDefault();
        }
        var menu = document.getElementById('chatHeadMenu');
        var btn = document.getElementById('chatMenuBtn');
        if (!menu) return;
        var core = skh.chatCore || {};
        var partnerUid = core.partnerUid || skh.currentChatUid;
        var convId = core.convId;
        if (partnerUid && convId) {
            wireHeadMenu(partnerUid, convId);
        }
        var isHidden = menu.hidden || menu.hasAttribute('hidden') || menu.style.display === 'none';
        if (isHidden) {
            menu.removeAttribute('hidden');
            menu.hidden = false;
            menu.style.display = 'flex';
            if (btn) btn.setAttribute('aria-expanded', 'true');
        } else {
            closeHeadMenu();
        }
    };

    function wireHeadMenu(partnerUid, convId) {
        headMenuState = { convId: convId, partnerUid: partnerUid };
        var btn = document.getElementById('chatMenuBtn');
        var menu = document.getElementById('chatHeadMenu');
        if (!btn || !menu) return;
        // Weka icons za SVG (sheria ya icons — hakuna emoji).
        var setIc = function (id, name) { var el = document.getElementById(id); if (el) el.innerHTML = hIco(name, 15); };
        setIc('chatMenuViewProfileIc', 'user');
        setIc('chatMenuMuteIc', 'bell');
        setIc('chatMenuArchiveIc', 'folder');
        /* [FIX 2026-09-21] Kipengele "Futa kwangu" kilikosa icon (span
           haina id, haikuhudhurishwa) — sasa trash kama vitendo vingine. */
        setIc('chatMenuDeleteMeIc', 'trash');
        setIc('chatMenuBlockIc', 'x');
        setIc('chatMenuReportIc', 'alert');
        btn.onclick = function (e) {
            window.skhChatToggleHeadMenu(e);
        };
        var bind = function (id, fn) {
            var el = document.getElementById(id);
            if (el) el.onclick = function (e) {
                if (e) e.stopPropagation();
                closeHeadMenu();
                try { fn(); } catch (err) {}
            };
        };
        bind('chatMenuViewProfile', function () { if (partnerUid && window.openSellerProfile) window.openSellerProfile(partnerUid); });
        bind('chatMenuMute', function () { if (convId) window.skhChatToggleMute(convId); });
        bind('chatMenuArchive', function () { if (convId) window.skhChatToggleArchive(convId); });
        bind('chatMenuDeleteMe', function () { if (convId) window.skhChatDeleteForMe(convId); });
        bind('chatMenuBlock', function () { if (partnerUid) window.skhChatToggleBlock(partnerUid); });
        bind('chatMenuReport', function () { window.skhChatReport(convId); });
        // Funga menyu kubofya kando au kufungua mazungumzo mengine.
        if (!btn._skhDocBound) {
            btn._skhDocBound = true;
            document.addEventListener('click', function (e) {
                var menuEl = document.getElementById('chatHeadMenu');
                if (!menuEl || menuEl.hidden || menuEl.style.display === 'none') return;
                if (menuEl.contains(e.target) || (e.target.closest && e.target.closest('#chatMenuBtn'))) return;
                closeHeadMenu();
            });
        }
        refreshBlockMenu(partnerUid);
        refreshChatFlagsMenu(convId);
    }

    // Onyesha upya maandiko/hali za menyu (zuia, nyamazisha, hifadhi).
    function refreshBlockMenu(partnerUid) {
        var lbl = document.getElementById('chatMenuBlockLbl');
        var ic = document.getElementById('chatMenuBlockIc');
        var btn = document.getElementById('chatMenuBlock');
        if (!lbl || !partnerUid) return;
        blockedByMe(partnerUid).then(function (b) {
            lbl.textContent = b ? T('ch_unblock', 'Ondoa Mzuio (Unblock)') : T('ch_block', 'Zuia mwasiliani');
            if (btn) btn.classList.toggle('is-on', !!b);
            if (ic) ic.innerHTML = hIco(b ? 'refresh' : 'x', 15);
        }).catch(function () {});
    }

    function refreshChatFlagsMenu(convId) {
        if (!convId) return;
        try {
            skh.getDoc(skh.doc(skh.db, 'conversations', convId)).then(function (s) {
                var d = (s && s.exists && s.exists()) ? s.data() : {};
                var me = myUid();
                var muted = !!(d.muted && d.muted[me]);
                var archived = !!(d.archived && d.archived[me]);
                var mLbl = document.getElementById('chatMenuMuteLbl');
                var mIc = document.getElementById('chatMenuMuteIc');
                var aLbl = document.getElementById('chatMenuArchiveLbl');
                var aIc = document.getElementById('chatMenuArchiveIc');
                var mBtn = document.getElementById('chatMenuMute');
                var aBtn = document.getElementById('chatMenuArchive');
                if (mLbl) mLbl.textContent = muted ? 'Ondoa kunyamazisha' : T('ch_mute', 'Nyamazisha');
                if (mIc) mIc.innerHTML = hIco(muted ? 'bell' : 'bell', 15);
                if (mBtn) mBtn.classList.toggle('is-on', muted);
                if (aLbl) aLbl.textContent = archived ? 'Toa kwenye kumbukumbu' : 'Hifadhi (Archive)';
                if (aIc) aIc.innerHTML = hIco('folder', 15);
                if (aBtn) aBtn.classList.toggle('is-on', archived);
            }).catch(function () {});
        } catch (e) { /* ignore */ }
    }

    function renderContextBar(related, ctx) {
        var host = document.getElementById('chatAttachedProduct');
        var parent = host ? host.parentElement : null;
        if (!parent) return;
        var bar = document.getElementById('chatContextBar');
        if (!bar) { bar = document.createElement('div'); bar.id = 'chatContextBar'; parent.insertBefore(bar, host); }
        var btns = [];
        function b(label, onclick) { return '<button type="button" onclick="' + onclick + '" class="ch-ctxbtn">' + label + '</button>'; }
        // [§5/§6 CONTEXT CARD] Muktadha wa bidhaa/huduma/usafiri unaogombea kubaki
        // jukwaani kwenye chat header (sio tu kwenye vitufe vya 'p_'). CONTEXT:
        // aina + kichwa + bei/route + [Tazama X] → kufungua Details sahihi.
        // related hapa imeshapita pair-guard + leak-scrub, kwa hiyo ni salama.
        var card = '';
        if (related) {
            var ck = related.transportId ? 'transport' : related.serviceId ? 'service' : (related.productId ? 'product' : null);
            if (ck) {
                var cid    = ck === 'transport' ? related.transportId : ck === 'service' ? related.serviceId : related.productId;
                var ctitle = ck === 'transport' ? (related.transportTitle || 'Usafiri')
                           : ck === 'service' ? (related.serviceTitle || 'Huduma')
                           : (related.productTitle || 'Bidhaa');
                var cprice = ck === 'transport' ? related.transportFare : ck === 'service' ? related.servicePrice : related.productPrice;
                var csub   = ck === 'transport'
                    ? ((related.transportFrom || '—') + ' → ' + (related.transportTo || '—'))
                    : (ck === 'service' ? (related.serviceScope || '') : '');
                var cimg   = ck === 'product' ? (related.productImage || '') : (ck === 'service' ? (related.serviceImage || '') : '');
                var ccoll  = ck === 'transport' ? (related.transportCollection || 'ride_requests')
                           : ck === 'service' ? 'services' : (related.productCollection || 'products');
                var cicon  = ck === 'transport' ? 'truck' : ck === 'service' ? 'wrench' : 'cart';
                var clabel = ck === 'transport' ? T('ch_view_transport', 'Tazama Usafiri')
                           : ck === 'service' ? T('ch_view_service', 'Tazama Huduma')
                           : T('ch_view_product', 'Tazama Bidhaa');
                var money2 = (cprice != null && isFinite(Number(cprice)) && Number(cprice) > 0)
                    ? 'TSh ' + Math.round(Number(cprice)).toLocaleString('en-US') : '';
                // [§28 MODE CHIP] Chat ijue kama muktadha huu ni mnada/group/
                // price_drop/wholesale (related.productSaleMode iliyoandikwa
                // wakati conversation ikifunguzwa) — halisi, si placeholder.
                var modeChip = '';
                if (ck === 'product' && related.productSaleMode && related.productSaleMode !== 'free_market') {
                    var modeLbl = { auction: 'Mnada', group_buy: 'Group Buy', price_drop: 'Bei Kushuka', wholesale: 'Jumla' }[related.productSaleMode];
                    if (modeLbl) modeChip = ' <span style="background:#fff3cd;color:#8a6d00;border-radius:6px;padding:1px 6px;font-size:10px;font-weight:900;">' + esc(modeLbl) + '</span>';
                }
                card = '<div class="ch-ctxcard" data-ctx-kind="' + ck + '" data-ctx-id="' + esc(cid) + '" style="display:flex;align-items:center;gap:8px;background:#f0f7fc;border:1px solid #d7e9f5;border-radius:10px;padding:6px 10px;margin-bottom:4px;">'
                    + (cimg ? '<img src="' + esc(cimg) + '" alt="" style="width:34px;height:34px;border-radius:8px;object-fit:cover;">' : '')
                    + '<div style="flex:1;min-width:0;">'
                    + '<div style="font-weight:800;font-size:12px;color:var(--primary-dark,#0B4F7A);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">'
                    +  (window.skhNavIcon ? window.skhNavIcon(cicon, 12) : '') + ' ' + esc(ctitle) + modeChip + '</div>'
                    + '<div style="font-size:11px;color:#475569;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">'
                    +  esc(money2) + (money2 && csub ? ' · ' : '') + esc(csub) + '</div>'
                    + '</div>'
                    + '<button type="button" class="ch-ctxbtn" onclick="window.openProduct(\'' + jsEsc(cid) + '\',\'' + jsEsc(ccoll) + '\')" style="flex-shrink:0;">' + esc(clabel) + '</button>'
                    + '</div>';
            }
        }
        if (ctx && ctx.indexOf('p_') === 0 && !card) {
            var pid = jsEsc(ctx.slice(2));
            btns.push(b('' + (window.skhNavIcon?window.skhNavIcon('cart',14):'') + ' ' + T('ch_view_product', 'Tazama Bidhaa'), 'window.openProduct(\'' + pid + '\')'));
            if (related && related.sellerId) btns.push(b('' + (window.skhNavIcon?window.skhNavIcon('shop',14):'') + '' + T('ch_view_store', 'Duka'), 'if(window.openSellerProfile)window.openSellerProfile(\'' + jsEsc(related.sellerId) + '\')'));
        }
        if (related && related.orderId) btns.push(b('' + (window.skhNavIcon?window.skhNavIcon('package',14):'') + '' + T('ch_order_status', 'Hali ya Oda'), 'if(window.openBuyerOrdersModal)window.openBuyerOrdersModal()'));
        if (related && related.deliveryId) btns.push(b('' + (window.skhNavIcon?window.skhNavIcon('truck',14):'') + '' + T('ch_track', 'Fuatilia'), 'if(window.openMyDeliveries)window.openMyDeliveries()'));
        // [CHAT COMPACT 2026-12-12] pair-guarded context for the compact summary (142-chat-context-summary.js).
        bar.__skhRelated = (card || btns.length) ? (related || null) : null;
        if (!card && !btns.length) { bar.style.display = 'none'; bar.innerHTML = ''; try { document.dispatchEvent(new CustomEvent('skh:chat-context')); } catch (eCx) {} return; }
        bar.style.display = 'block';
        bar.innerHTML = card + (btns.length ? '<div class="ch-ctxbar">' + btns.join('') + '</div>' : '');
        try { document.dispatchEvent(new CustomEvent('skh:chat-context')); } catch (eCx2) {}
    }

    function attachConversation(conv, partnerUid, partnerName, opts) {
        opts = opts || {};
        // [BACK-TO-INBOX FIX 2026-11] Mtumiaji akiwa amerudi kwenye inbox wakati
        // `skhChatOpen` bado inaendelea (await ya conversation), token yake
        // inakuwa ya zamani. Bila ukaguzi huu, attach hii ilifufua mazungumzo
        // na kufunga inbox — ndiyo ilikuwa "kurudi kunashindwa".
        if (opts.openToken != null && opts.openToken !== chatOpenSeq) return null;
        if (!conv || !conv.id || !conv.data) throw Object.assign(new Error('CHAT_CONVERSATION: conversation was not confirmed'), { code: 'chat/conversation-missing' });
        var previousCore = skh.chatCore || {};
        // [NAME FIX 2026-11] Jina lisipotumwa/kuwa la jumla, tumia meta ya
        // conversation yenyewe (inaweza kuwa na jina halisi) kabla ya kuandika.
        try {
            if (isGenericName(partnerName, partnerUid)) {
                var metaOther = (conv.data && conv.data.participantMeta || {})[partnerUid] || {};
                var metaName = pickPersonName(metaOther) || String(metaOther.name || '').trim();
                if (metaName && !isGenericName(metaName, partnerUid)) partnerName = metaName;
                else { var cName = cachedPersonName(partnerUid); if (cName) partnerName = cName; }
                if (!partnerName || isGenericName(partnerName, partnerUid)) {
                    (function (u) { window.skhChatPersonName(u).catch(function () {}); })(partnerUid);
                }
            }
        } catch (eName) {}
        if (previousCore.convId !== conv.id) cancelVoiceSession();
        var core = skh.chatCore = {
            convId: conv.id,
            partnerUid: partnerUid,
            partnerName: partnerName,
            replyTo: null,
            editingMessage: null,
            msgs: [],
            conv: conv.data,
            subEl: null,
            openToken: opts.openToken || chatOpenSeq,
            state: CHAT_STATES.CONNECTING,
            error: null,
            activeCommerce: opts.activeCommerce || previousCore.activeCommerce || null,
            openRequest: previousCore.openRequest || { uid: partnerUid, name: partnerName, opts: {} }
        };
        var cw = document.getElementById('chatWith');
        if (cw) cw.textContent = partnerName;
        var cm0 = document.getElementById('chatModal');
        var card0 = cm0 ? cm0.querySelector('.chat-card') : null;
        if (card0 && isDesktopChat()) card0.classList.add('chat-two-pane');
        var sub = cw && cw.parentElement ? cw.parentElement.querySelector('small') : null;
        core.subEl = sub;
        // [CHAT HEADER v3] Mstari mdogo chini ya jina: nafasi ya mwenzako
        // (Muuzaji / Mnunuzi / Msafirishaji) — sio tupu.
        try {
            var roleRaw = String(((conv.data && conv.data.participantMeta || {})[partnerUid] || {}).role || '').toLowerCase();
            if (roleRaw) partnerRoleCache[partnerUid] = roleRaw;
            partnerSubtitleState = roleSubtitleFrom(partnerRoleCache[partnerUid] || roleRaw);
            core.partnerSubtitle = partnerSubtitleState;
            if (sub && partnerSubtitleState) sub.textContent = partnerSubtitleState;
        } catch (eSub) {}
        // [CTX-LEAK FIX] Chat hii inapoanzishwa, ondoa globals za activeChat*
        // ambazo hazimuhusu partner — zisidondoke kama "bidhaa imeambatishwa"
        // au kadi ya negotiation kwa mtu asiyehusika.
        try {
            if (skh.activeChatProduct && ctxOwnerOf(skh.activeChatProduct) !== partnerUid) skh.activeChatProduct = null;
            if (skh.activeChatService && ctxOwnerOf(skh.activeChatService) !== partnerUid) skh.activeChatService = null;
            if (skh.activeChatTransport && ctxOwnerOf(skh.activeChatTransport) !== partnerUid) skh.activeChatTransport = null;
        } catch (eCtx) {}
        if (typeof window.skhSetChatHeaderAvatar === 'function') window.skhSetChatHeaderAvatar(partnerUid, null, partnerName);
        if (typeof window.skhRenderAttachedProduct === 'function') window.skhRenderAttachedProduct();
        // [CTX-LEAK FIX] related za zamani zilizoharibika kwenye docs
        // zisizidi kuonyesha context bar ya bidhaa kwa mtu mwingine.
        // [CTX-LEAK CLEAN] Doc inayobeba related ya MTU asiye partner
        // (umiliki mbaya kwa jozi hii — haiwezi kuwa sahihi): futa FIELDS
        // mbaya tu (muktadha + umiliki), ACHa related.commerce (nego/oda
        // link) na fields nyingine. Huu ni scrub wa on-read, si migration.
        try {
            var _rel0 = (conv.data && conv.data.related) || null;
            if (_rel0 && pairRelatedOrNull(_rel0, partnerUid) === null && typeof skh.deleteField === 'function') {
                var _del = skh.deleteField();
                var _scrub = {};
                ['productId','productTitle','productPrice','productImage','productCollection','productSaleMode',
                 'serviceId','serviceTitle','servicePrice','serviceImage','serviceScope',
                 'transportId','transportTitle','transportFare','transportFrom','transportTo',
                 'transportRoute','transportPackage','transportCollection',
                 'sellerId','buyerId'].forEach(function (k) {
                    if (_rel0[k] !== undefined) _scrub['related.' + k] = _del;
                });
                if (Object.keys(_scrub).length) {
                    skh.updateDoc(skh.doc(skh.db, 'conversations', conv.id), _scrub).catch(function () {});
                }
            }
        } catch (eScrub) { /* usafi si kikwazo */ }
        renderContextBar(pairRelatedOrNull(opts.related || (conv.data && conv.data.related) || null, partnerUid), opts.ctx || '');
        // [NEGO ENGINE 2026-09] Vitendo vya biashara vinaishi NDANI ya UI ya chat
        // (kadi za negotiation + kadi ya bidhaa), si vitufe vilivyokwama kwenye
        // sehemu ya kuandikia. Anchor hapa ni STRIP TULIVU tu (hali + oda).
        skh.negoCurrent = null; skh.negoOrder = null;
        ensureCommerceAnchor();
        renderCommerceAnchor();
        window.skhNegoListen(conv.id);
        renderReplyChip();
        renderEditMode();
        closeHeadMenu();
        wireHeadMenu(partnerUid, conv.id);
        // [NAV §23 2026-09-16] Kumbuka modal ya tangazo iliyokuwa WAZI kabla
        // ya chat kufunguka (closeModals inaificha) — "Back" kutoka chat
        // iirejeshe Product Details, si Home moja kwa moja.
        core.reopenOnCloseId = null;
        try {
            ['productModal'].forEach(function (id) {
                var el = document.getElementById(id);
                if (el && getComputedStyle(el).display !== 'none') core.reopenOnCloseId = id;
            });
        } catch (eOpen) {}
        // [FIX 2026-09-19 ONE-CLICK NO BLINK] — no redundant closeModals if instant open already hid inbox
        try {
            var __isInstant = !!(window.__skhOpening && window.__skhOpening.uid === partnerUid && (Date.now() - window.__skhOpening.at) < 1200);
            if (__isInstant) {
                // already hid chatListModal in 78 patch — keep chatModal visible, no blink
                var cmInstant = document.getElementById('chatModal');
                if (cmInstant) {
                    cmInstant.style.display = 'flex';
                    cmInstant.style.opacity = '1';
                    cmInstant.style.transform = 'none';
                }
                var inboxInstant = document.getElementById('chatListModal');
                if (inboxInstant) { inboxInstant.style.display = 'none'; inboxInstant.classList.remove('open'); }
            } else {
                // desktop two-pane: chatModal already open → don't hide it, just hide inbox list
                var cmExist = document.getElementById('chatModal');
                var isDesk = (typeof isDesktopChat === 'function' && isDesktopChat()) || (window.innerWidth >= 900);
                if (cmExist && cmExist.style.display !== 'none' && isDesk) {
                    var inboxDesk = document.getElementById('chatListModal');
                    if (inboxDesk) { inboxDesk.style.display = 'none'; inboxDesk.classList.remove('open'); }
                } else {
                    // mobile or no chat open: close only inbox, not all modals, to avoid UI→inbox double-hop
                    var inboxEl = document.getElementById('chatListModal');
                    if (inboxEl && inboxEl.style.display !== 'none') {
                        inboxEl.style.display = 'none';
                        inboxEl.classList.remove('open');
                        try { if (window.skhNavDepth && window.skhNavDepth() > 0) { /* let nav stack prune */ } } catch(e){}
                    } else if (typeof window.skhHideAllOverlaysExcept === 'function') {
                        /* [MASTER CHAT-01 2026-11-27] The inbox was already hidden by the opener (skhChatOpen ->
                           skhHideAllOverlaysExcept). closeModals() here went through the Back stack (skhCloseTop), whose
                           reveal() re-displayed the entry UNDER the top one — the inbox — on top of the chat that had just
                           opened: on phones a signed-in user saw the messages but could not reach the input
                           (CDP trace: reveal < skhCloseTop < closeModals < attachConversation). Hide the other overlays
                           without popping/revealing the stack instead. */
                        window.skhHideAllOverlaysExcept('chatModal');
                    } else {
                        closeModals();
                    }
                }
            }
        } catch(eBlink){ try{ closeModals(); }catch(e2){} }
        var cm = document.getElementById('chatModal');
        if (cm) cm.style.display = 'flex';
        // [NAV §23] Sajili chatModal kwenye rundo la 56-nav-back (dedupe ya
        // 56 huzuia nakala mbili) — restore ukitumwa itarejesha modal ya
        // mmelezi (Product Details) inapofungwa chat.
        try {
            if (typeof window.skhNavPush === 'function') {
                window.skhNavPush({ type: 'modal', id: 'chatModal', restore: function () {
                    // 56-skhaCloseTop: modal yenye restore haifungwi kiotomatiki
                    // — kifunge wewe (au restoration uliyokusudia).
                    var cmSelf = document.getElementById('chatModal');
                    var rid = null;
                    try { rid = (skh.chatCore && skh.chatCore.reopenOnCloseId) || null; } catch (e0) {}
                    if (!rid) { if (cmSelf) cmSelf.style.display = 'none'; return; }
                    try {
                        if (cmSelf) cmSelf.style.display = 'none';
                        var rel = document.getElementById(rid);
                        if (rel && skh.currentOpenProduct && skh.currentOpenProduct.id) {
                            rel.style.display = 'flex';
                            document.body.style.overflow = 'hidden';
                        }
                    } catch (eR) { /* navigation si kikwazo */ }
                } });
            }
        } catch (eNav) {}
        var inp = document.getElementById('chatInput');
        if (inp) {
            // [DRAFT 2026-09] Rejesha rasimu yangu ya mazungumzo haya (spec §12).
            try {
                var myDraft = (conv.data && conv.data.drafts && conv.data.drafts[myUid()]) || null;
                if (myDraft && myDraft.text && !core._draftRestored) { inp.value = myDraft.text; core._draftRestored = true; }
            } catch (e) { /* ignore */ }
            window.skhChatResizeInput?.();
            /* [TYPING 2026-12-25] Local echo first, remote/derived work later.
               `skhNegoIntentHint` builds a chip ABOVE the composer (DOM insert +
               innerHTML + a layout pass above the field). Running that inside the
               keystroke handler is what made typing feel heavy and made the bar
               jump while a message was being typed. The hint is a suggestion, so
               it is debounced; the typed character is never gated on it. */
            inp.oninput = function () {
                window.skhChatTyping();                 // remote typing flag: already throttled to 3s
                window.skhChatSaveDraft(inp.value);     // remote draft write: already debounced 600ms
                if (typeof window.skhNegoIntentHint === 'function') {
                    clearTimeout(inp.__skhHintTimer);
                    inp.__skhHintTimer = setTimeout(function () {
                        if (!inp.isConnected) return;
                        try { window.skhNegoIntentHint(inp.value); } catch (e) {}
                    }, 200);
                }
            };
            setTimeout(function () { try { inp.focus(); } catch (e) {} }, 250);
        }
        listen(conv.id, core.openToken);
        // [PRESENCE 2026-12-25] Hali ya mwenza kwenye kichwa cha mazungumzo.
        try {
            if (window.skhPresence && partnerUid) window.skhPresence.watchConversation(partnerUid);
        } catch (ePresence) {}
        bindSwipeReply();
        bindMessageMenu();
        bindChatScroll();
        // [BLOCK FIX 2026-09] Onyesha hali ya block na usajili msikilizaji wa
        // muda halisi wa chatBlocks — hali haibaki "imefungwa" baada ya mabadiliko.
        window.skhChatRenderBlockedState();
        refreshBlockIcon(partnerUid);
        setupBlockListener(partnerUid);
        window.skhChatRenderSidePane();
    }

    /* ==========================================================================
       [GESTURES 2026-11] Miondoko kwenye ujumbe mmoja (si skrini nzima):
         • Telezesha KULIA  → jibu ujumbe huo (reply) — incoming & outgoing.
         • Telezesha KUSHOTO → paneli ya vitendo vya ujumbe huo.
         • Kuvuta wima = kusogeza kawaida (HAKAMATWI).
       Threshold + resistance + visual feedback; inaheshimu reduced-motion na
       inaweza kuzimwa (window.skhChatSetGestures(false)).
       ========================================================================== */
    function gestureCfg() {
        var cfg = { enabled: true, threshold: 56, max: 96 };
        try {
            var raw = localStorage.getItem('skh_chat_gestures');
            if (raw === 'off') cfg.enabled = false;
            var t = parseInt(localStorage.getItem('skh_chat_gesture_threshold') || '', 10);
            if (t >= 32 && t <= 120) cfg.threshold = t;
        } catch (e) {}
        return cfg;
    }
    window.skhChatSetGestures = function (on) {
        try { localStorage.setItem('skh_chat_gestures', on ? 'on' : 'off'); } catch (e) {}
        if (typeof window.skhToast === 'function') {
            window.skhToast(on ? T('ch_gestures_on', 'Miondoko imewashwa') : T('ch_gestures_off', 'Miondoko imezimwa'), 'success', 2200);
        }
    };
    window.skhChatGetGestures = function () { return gestureCfg().enabled; };

    function bubbleOf(msgEl) {
        return msgEl ? (msgEl.querySelector('.chat-bubble') || msgEl.querySelector('.ch-event-card') || msgEl) : null;
    }

    /* Binder ya jumla: container + rowSelector + callbacks. Inatumika kwa chat
       ya kawaida (#chatMessages) NA vikundi / group order (#gsgMsgs). */
    window.skhBindRowGestures = function (cfg) {
        cfg = cfg || {};
        var list = typeof cfg.container === 'string' ? document.getElementById(cfg.container) : cfg.container;
        if (!list || list._skhGesturesBound) return false;
        list._skhGesturesBound = true;
        var ROW_SEL = cfg.rowSel || '.ch-msg[data-msgid], .ch-msg-event[data-msgid]';
        var ID_ATTR = cfg.idAttr || 'data-msgid';
        var onReply = cfg.onReply || function () {};
        var onActions = cfg.onActions || function () {};
        var reduced = false;
        try { reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

        var startX = 0, startY = 0, dx = 0, dir = null, msgEl = null, target = null, active = false;

        function reset(animate) {
            if (target) {
                var dur = (animate === false || reduced) ? 0 : 190;
                target.style.transition = dur ? ('transform ' + dur + 'ms cubic-bezier(.2,.9,.3,1)') : 'none';
                target.style.transform = '';
                (function (t) { setTimeout(function () { try { t.style.transition = ''; } catch (e) {} }, dur + 30); })(target);
            }
            if (msgEl) msgEl.classList.remove('ch-swiping-left', 'ch-swiping-right');
            startX = startY = dx = 0; dir = null; msgEl = null; target = null; active = false;
        }

        function msgFrom(el) {
            return el && el.closest ? el.closest(ROW_SEL) : null;
        }
        function isInteractive(el) {
            return !!(el && el.closest && el.closest('a,button,input,textarea,video,audio,img,.ch-quote,.ch-nego-actions,.ch-card'));
        }

        function onStart(x, y, el) {
            var cfg = gestureCfg();
            if (!cfg.enabled) return;
            if (isInteractive(el)) return;
            msgEl = msgFrom(el);
            if (!msgEl) return;
            if (msgEl.hasAttribute('data-system') || msgEl.classList.contains('ch-msg-system')) { msgEl = null; return; }
            target = bubbleOf(msgEl);
            if (!target) { msgEl = null; return; }
            startX = x; startY = y; dx = 0; dir = null; active = true;
        }

        function onMove(x, y, ev) {
            if (!active || !msgEl) return;
            var mx = x - startX, my = y - startY;
            if (!dir) {
                if (Math.abs(mx) < 12 && Math.abs(my) < 12) return;
                // Kuvuta wima = kusogeza kawaida; tuache kabisa.
                if (Math.abs(my) > Math.abs(mx) * 1.2) { active = false; reset(); return; }
                dir = mx > 0 ? 'right' : 'left';
                msgEl.classList.add(dir === 'right' ? 'ch-swiping-right' : 'ch-swiping-left');
                // Zima long-press timer ya menyu ili isigongane na swipe.
                try { window.__skhCancelLongPress && window.__skhCancelLongPress(); } catch (e) {}
            }
            if (ev && ev.cancelable) ev.preventDefault();
            var cfg = gestureCfg();
            dx = mx;
            var capped = Math.max(-cfg.max, Math.min(cfg.max, dx));
            // resistance nyepesi baada ya threshold
            if (Math.abs(capped) > cfg.threshold) {
                var over = Math.abs(capped) - cfg.threshold;
                capped = Math.sign(capped) * (cfg.threshold + over * 0.35);
            }
            target.style.transition = 'none';
            target.style.transform = 'translateX(' + capped.toFixed(1) + 'px)';
        }

        function onEnd() {
            if (!active || !msgEl) { reset(); return; }
            var cfg = gestureCfg();
            var mid = msgEl.getAttribute(ID_ATTR);
            var fire = Math.abs(dx) >= cfg.threshold;
            var went = dir;
            msgEl.classList.add('ch-swipe-release');
            setTimeout(function () { try { if (msgEl) msgEl.classList.remove('ch-swipe-release'); } catch (e) {} }, 220);
            reset();
            if (!fire || !mid) return;
            try { if (went === 'right') onReply(mid, msgEl); else onActions(mid, msgEl); } catch (eCb) {}
        }

        // ---- Touch ----
        list.addEventListener('touchstart', function (e) {
            var t = e.touches && e.touches[0]; if (!t) return;
            onStart(t.clientX, t.clientY, e.target);
        }, { passive: true });
        list.addEventListener('touchmove', function (e) {
            var t = e.touches && e.touches[0]; if (!t) return;
            onMove(t.clientX, t.clientY, e);
        }, { passive: false });
        list.addEventListener('touchend', onEnd);
        list.addEventListener('touchcancel', function () { reset(); });

        // ---- Mouse (desktop drag) ----
        var dragging = false;
        list.addEventListener('mousedown', function (e) {
            if (e.button !== 0) return;
            dragging = true;
            onStart(e.clientX, e.clientY, e.target);
        });
        window.addEventListener('mousemove', function (e) {
            if (!dragging) return;
            onMove(e.clientX, e.clientY, e);
        });
        window.addEventListener('mouseup', function () {
            if (!dragging) return;
            dragging = false;
            onEnd();
        });
        // Usivute maandishi ukiwa unatelezesha
        list.addEventListener('dragstart', function (e) { if (active) e.preventDefault(); });

        /* [NO-GESTURE PATH 2026-11] Gusa ujumbe (bila kutelezesha, bila
           kubonyeza kwa muda mrefu) → safu ya vitendo inajitokeza kwa ujumbe
           huo: Jibu · Nakili · ⋯ (Zaidi → action sheet). Hii inahakikisha
           mtumiaji ASILAZIMISHWE kutumia gestures. */
        list.addEventListener('click', function (e) {
            if (isInteractive(e.target)) return;
            var m = msgFrom(e.target);
            if (!m) return;
            var wasActive = m.classList.contains('ch-msg--active');
            Array.prototype.forEach.call(list.querySelectorAll('.ch-msg--active'), function (el) { el.classList.remove('ch-msg--active'); });
            if (!wasActive) {
                m.classList.add('ch-msg--active');
                setTimeout(function () { try { m.classList.remove('ch-msg--active'); } catch (er) {} }, 6000);
            }
        });
    }

    // Chat ya kawaida (direct) — gestures kamili kwenye stream yake.
    function bindSwipeReply() {
        window.skhBindRowGestures({
            container: 'chatMessages',
            rowSel: '.ch-msg[data-msgid], .ch-msg-event[data-msgid]',
            idAttr: 'data-msgid',
            onReply: function (mid) { if (typeof window.skhChatReply === 'function') window.skhChatReply(mid); },
            onActions: function (mid) { if (typeof window.skhChatActions === 'function') window.skhChatActions(mid); }
        });
    }

    // ---------- TAFUTA conversation ya watu hawa Wawili (identity MOJA) ----------
    // [CHAT FIX 2026-09] Sababu ya "mazungumzo kupotea": kila njia ya kufungua
    // chat ilikuwa inatumia ID tofauti (conv_..._p_xyz kwa bidhaa, conv_... kwa
    // inbox) → ujumbe ukiandikwa kwenye doc moja, halafu ukifungua nyingine
    // ukaona TUPU. Sasa: watu wawili = conversation MOJA daima (base id, bila
    // context). Context (bidhaa/oda) inaishi kwenye `related` — si kwenye ID.
    // [CHAT FIX 2026-09] Watu wawili = conversation MOJA (base id). Zile za zamani
    // zilizogawanyika kwa context kwenye ID zinachanganywa (merge) ndani ya base
    // (idempotent, dedup kwa id ya ujumbe) — ili historia ISIPOTEE kamwe.
    // HURUDISHA orodha ya IDs za zamani za jozi (kwa fallback ya skhNegoListen).
    var lastMergedConvIds = [];
    async function mergePairConversations(baseId, partnerUid) {
        var me = myUid();
        lastMergedConvIds = [];
        if (!me || !partnerUid || !baseId) return [];
        try {
            var q = skh.query(skh.collection(skh.db, 'conversations'), skh.where('participants', 'array-contains', me), skh.limit(100));
            var snap = await skh.getDocs(q);
            var others = [];
            if (snap && snap.forEach) snap.forEach(function (d) {
                if (d.id === baseId) return;
                var c = d.data() || {};
                if (c.type === 'group' || String(d.id).indexOf('conv_group_') === 0) return; // [NEVER TOUCH GROUPS]
                if (c.mergedInto) return;
                var oth = (c.participants || []).filter(function (u) { return u !== me; });
                if (oth.indexOf(partnerUid) !== -1) others.push(d.id);
            });
            lastMergedConvIds = others.slice();
            for (var i = 0; i < others.length; i++) {
                var srcId = others[i];
                try {
                    var mq = skh.query(skh.collection(skh.db, 'conversations/' + srcId + '/messages'), skh.orderBy('createdAt', 'asc'), skh.limit(500));
                    var ms = await skh.getDocs(mq);
                    var writes = [];
                    if (ms && ms.forEach) ms.forEach(function (d) {
                        writes.push(skh.setDoc(skh.doc(skh.db, 'conversations/' + baseId + '/messages', d.id), d.data()));
                    });
                    if (writes.length) await Promise.all(writes);
                    await skh.updateDoc(skh.doc(skh.db, 'conversations', srcId), { mergedInto: baseId }).catch(function () {});
                } catch (e2) { /* skip hii */ }
            }
        } catch (e) { /* best-effort */ }
        return others;
    }

    // ---------- HAMISHA ujumbe wa zamani (chats → conversations) mara MOJA ----------
    // [CHAT FIX 2026-09] Mazungumzo ya zamani yaliandikwa kwenye `chats` (legacy).
    // Tunayahamisha kwenye conversation husika (idempotent, dedup kwa
    // createdAt+text+senderUid) ili historia isipotee.
    async function migrateLegacyChats(convId, partnerUid) {
        if (!convId || !partnerUid || !skh.db) return;
        var me = myUid();
        if (!me) return;
        try {
            var s = await skh.getDoc(skh.doc(skh.db, 'conversations', convId));
            if (!s || !s.exists || !s.exists()) return;
            var conv = s.data() || {};
            if (conv.migratedLegacy) return;
            var q1 = skh.query(skh.collection(skh.db, 'chats'), skh.where('senderUid', '==', me), skh.limit(200));
            var q2 = skh.query(skh.collection(skh.db, 'chats'), skh.where('receiverUid', '==', me), skh.limit(200));
            var snaps = await Promise.all([skh.getDocs(q1), skh.getDocs(q2)]);
            var legacy = [], seen = {};
            snaps.forEach(function (sn) {
                if (!sn || !sn.forEach) return;
                sn.forEach(function (d) {
                    var c = d.data() || {};
                    var other = c.senderUid === me ? c.receiverUid : c.senderUid;
                    if (other !== partnerUid || seen[d.id]) return;
                    seen[d.id] = 1;
                    legacy.push({ id: d.id, data: c });
                });
            });
            if (!legacy.length) { await skh.updateDoc(skh.doc(skh.db, 'conversations', convId), { migratedLegacy: true }).catch(function () {}); return; }
            // Dedup dhidi ya ujumbe uliopo kwenye conversation (dual-write).
            var existing = {};
            try {
                var mq = skh.query(skh.collection(skh.db, 'conversations/' + convId + '/messages'), skh.orderBy('createdAt', 'asc'), skh.limit(400));
                var ms = await skh.getDocs(mq);
                if (ms && ms.forEach) ms.forEach(function (d) {
                    var m = d.data() || {};
                    existing[String(m.createdAt || '') + '|' + String(m.senderId || '') + '|' + String(m.text || '').slice(0, 80)] = 1;
                });
            } catch (e) { /* ignore */ }
            legacy.sort(function (a, b) { return String(a.data.createdAt || '').localeCompare(String(b.data.createdAt || '')); });
            var writes = [];
            legacy.forEach(function (l) {
                var c = l.data;
                var key = String(c.createdAt || '') + '|' + String(c.senderUid || '') + '|' + String(c.text || '').slice(0, 80);
                if (existing[key]) return;
                var m = { text: c.text || '', senderId: c.senderUid || '', receiverId: c.receiverUid || '', senderName: c.senderName || '', receiverName: c.receiverName || '', createdAt: c.createdAt || nowIso(), type: 'text', legacy: true };
                if (c.text && c.text.indexOf(' Attachment:') === 0) {
                    var url = String(c.text).replace(' Attachment:', '').trim();
                    if (/^https:\/\/[^\s"'<>]+$/.test(url)) {
                        var mt = /\.(mp4|webm|ogg)$/i.test(url) || url.indexOf('/video/upload/') !== -1 ? 'video'
                            : (/\.(jpeg|jpg|png|gif|webp)$/i.test(url) || url.indexOf('/image/upload/') !== -1 ? 'image' : 'file');
                        m.type = mt; m.mediaReference = url; m.text = '';
                    }
                }
                if (c.productId) {
                    m.type = 'product';
                    m.productRef = { id: c.productId, collection: c.productCollection || 'products' };
                    m.productSnapshot = { title: c.productTitle || '', image: c.productImg || '', sellerId: c.sellerUid || null };
                }
                writes.push(skh.setDoc(skh.doc(skh.db, 'conversations/' + convId + '/messages', l.id), m));
            });
            if (writes.length) await Promise.all(writes);
            await skh.updateDoc(skh.doc(skh.db, 'conversations', convId), { migratedLegacy: true }).catch(function () {});
        } catch (e) { /* best-effort */ }
    }

    // ---------- KUFUNGUA CHAT ----------
    // [INSTANT OPEN FIX 2026-09] Chat inafunguka MARA MOJA — UI inaonyeshwa
    // papo hapo na loading indicator, kisha queries za background zinafanyika
    // baadaye. Zamani ilikuwa inasubiri queries 10-20 SEQUENTIALLY (5-15s).
    window.skhChatOpen = async function (uid, name, opts) {
        opts = opts || {};
        var openToken = ++chatOpenSeq;
        uid = uid == null ? '' : String(uid).trim();
        var user = await waitForChatAuth();
        if (openToken !== chatOpenSeq) return null;
        if (!user || !user.uid) {
            chatLog('CHAT_AUTH', new Error('Authentication was not resolved'));
            try { if (typeof window.openAuthModal === 'function') window.openAuthModal(); } catch (e) {}
            return null;
        }
        skh.currentUser = user;
        if (!uid || uid === 'undefined' || uid === 'null') {
            chatLog('CHAT_PARTNER', new Error('Partner UID missing'), { uid: uid });
            alert('Hitilafu: Mpokeaji hajatambulika kwenye tangazo hili.');
            return null;
        }
        if (uid === myUid()) { alert(T('ch_self', 'Huwezi kujitumia ujumbe mwenyewe.')); return null; }
        stopDirectChatListeners();
        var email = opts.email || skh.currentChatEmail || '';
        var partnerName = name || opts.name || '';
        // [NAME FIX 2026-11] Usibakie na "Mawasiliano": tumia cache/meta iliyopo
        // PAPO HAPO, kisha tafuta jina halisi chinichini na uboreshe kichwa.
        if (isGenericName(partnerName, uid)) {
            var cachedName = cachedPersonName(uid);
            if (cachedName) {
                partnerName = cachedName;
            } else {
                (function (uidSnap) {
                    window.skhChatPersonName(uidSnap).then(function (realName) {
                        if (!realName) return;
                        try {
                            var c = skh.chatCore || {};
                            if (c.partnerUid !== uidSnap) return;
                            if (isGenericName(c.partnerName, uidSnap)) c.partnerName = realName;
                            var cw = document.getElementById('chatWith');
                            if (cw && isGenericName(cw.textContent, uidSnap)) cw.textContent = realName;
                            skh.chatPartner = realName;
                            if (typeof window.skhSetChatHeaderAvatar === 'function') {
                                window.skhSetChatHeaderAvatar(uidSnap, (personCache[uidSnap] || {}).photo || null, realName);
                            }
                        } catch (eUp) {}
                    }).catch(function () {});
                })(uid);
            }
        }
        var me = myUid();
        // [CHAT HEADER v3] Onyesha nafasi ya mwenzako PAPO HAPO (kutoka role
        // iliyokwisha julikana kwenye inbox), badala ya kusubiri conversation.
        try {
            var roleHint = partnerRoleCache[uid] || (typeof window.__skhInbox93Role === 'function' ? window.__skhInbox93Role(uid) : '');
            partnerSubtitleState = roleSubtitleFrom(roleHint);
            var subNow = document.getElementById('chatSub');
            if (subNow && partnerSubtitleState) subNow.textContent = partnerSubtitleState;
        } catch (eRh) {}

        // 1. [AUTHORITATIVE STATE INITIALIZATION - MAPEMA SANA]
        // Weka skh.currentChatUid na skh.chatCore PAPO HAPO ili sendInternal isipate 'no_partner' kamwe
        var deterministicConvId = convIdFor(uid, '');
        if (skh.chatCore?.convId !== deterministicConvId) cancelVoiceSession();
        skh.currentChatUid = uid;
        skh.currentChatEmail = email || '';
        skh.chatPartner = partnerName || (email ? email.split('@')[0] : 'Mawasiliano');

        // Hakikisha skh.chatCore inaundwa na partnerUid na convId mara moja!
        skh.chatCore = {
            convId: deterministicConvId,
            partnerUid: uid,
            partnerName: skh.chatPartner,
            replyTo: null,
            editingMessage: null,
            msgs: [],
            conv: {},
            subEl: null,
            openToken: openToken,
            state: CHAT_STATES.CONNECTING,
            error: null,
            activeCommerce: (opts.commerceKind && opts.commerceId) ? { kind: opts.commerceKind, id: opts.commerceId } : null,
            openRequest: { uid: uid, name: name || '', opts: Object.assign({}, opts) }
        };
        setChatState(opts.retry ? CHAT_STATES.RETRYING : CHAT_STATES.CONNECTING);

        // 2. FUNGUA UI MARA MOJA NA WEKA SPINNER (mamlaka ya core; hakuna wrapper)
        try { if (typeof window.skhAbsoluteShowOnly === 'function') window.skhAbsoluteShowOnly('chatModal', 'flex', true); } catch (eShow) {}
        var cmEarly = document.getElementById('chatModal');
        if (cmEarly) {
            cmEarly.style.display = 'flex';
            cmEarly.style.opacity = '1';
            cmEarly.style.transform = 'none';
        }
        var cwEarly = document.getElementById('chatWith');
        if (cwEarly) cwEarly.textContent = skh.chatPartner || '...';
        var chatDivEarly = document.getElementById('chatMessages');
        if (chatDivEarly) {
            // [CHAT UI 2026-12-24] Same shared renderer as every other chat
            // surface — no third copy of the spinner markup.
            chatDivEarly.textContent = '';
            window.skhChatRenderLoading(chatDivEarly, { label: T('ch_connecting', 'Inaunganisha mazungumzo...') });
            chatDivEarly.__skhHasRows = false;
        }
        if (!document.getElementById('skhSpinStyle')) {
            var spinStyle = document.createElement('style');
            spinStyle.id = 'skhSpinStyle';
            spinStyle.textContent = '@keyframes skhSpin{to{transform:rotate(360deg)}}';
            document.head.appendChild(spinStyle);
        }

        // Funga inbox mara moja
        try {
            var inboxEl = document.getElementById('chatListModal');
            if (inboxEl && inboxEl.style.display !== 'none') {
                inboxEl.style.display = 'none';
                inboxEl.classList.remove('open');
            }
        } catch(e){}

        // Timeout moja authoritative inaanza ndani ya listen() baada ya parent
        // conversation kuthibitishwa; hatutafsiri profile/create latency kuwa EMPTY.
        try {
            // Background resolution ya User profile
            if (!email || !partnerName) {
                try {
                    var s = await skh.getUserCard(uid);
                    if (s && s.exists && s.exists()) {
                        var u = s.data();
                        email = email || u.email || u.userEmail || '';
                        partnerName = partnerName || u.displayName || u.fullName || u.storeName || '';
                    }
                } catch (e) { /* ignore */ }
            }
            if (openToken !== chatOpenSeq) return null;
            partnerName = partnerName || (email ? email.split('@')[0] : 'Mawasiliano');
            skh.currentChatEmail = email || '';
            skh.chatPartner = partnerName;
            if (skh.chatCore) { skh.chatCore.partnerName = partnerName; }
            if (cwEarly) cwEarly.textContent = partnerName;

            var scopedRel = opts.related || scopedRelatedForPartner(uid);
            var ctx = opts.ctx || (scopedRel && scopedRel.productId ? 'p_' + scopedRel.productId : '');
            var related = scopedRel;
            var type = opts.type || ((ctx && ctx.indexOf('o_') === 0) ? 'order' : ((ctx && ctx.indexOf('d_') === 0) ? 'delivery' : 'direct'));

            // Unda au thibitisha conversation
            var conv = await ensureConversation(uid, { ctx: '', related: related, type: type });
            if (openToken !== chatOpenSeq) return null;

            // Unganisha conversation kikamilifu
            attachConversation(conv, uid, partnerName, {
                ctx: ctx, related: related, openToken: openToken,
                activeCommerce: (opts.commerceKind && opts.commerceId) ? { kind: opts.commerceKind, id: opts.commerceId } : null
            });

            // Run merge na legacy bila kuzuia mtumiaji kuanza kuandika
            Promise.allSettled([
                mergePairConversations(conv.id, uid),
                migrateLegacyChats(conv.id, uid),
                related ? skh.updateDoc(skh.doc(skh.db, 'conversations', conv.id), { related: related }) : Promise.resolve()
            ]).then(function(results) {
                var mergedIds = (results[0] && results[0].status === 'fulfilled') ? results[0].value : [];
                if (skh.chatCore) skh.chatCore.extraConvIds = (mergedIds || lastMergedConvIds || []).slice();
            }).catch(function(){});

            return conv;
        } catch(e) {
            if (openToken !== chatOpenSeq) return null;
            chatLog('CHAT_OPEN', e, { partnerUid: uid, conversationId: deterministicConvId });
            setChatState(CHAT_STATES.ERROR, { code: chatErrorCode(e, 'CHAT_OPEN') });
            var chatDiv = document.getElementById('chatMessages');
            if (chatDiv) {
                // [CHAT UI 2026-12-24] Class added so the failure state is framed by
                // css/91-chat-conversation.css like every other state. The retry button
                // calls skhChatRetryOpen(), which is the same real handler it always was.
                chatDiv.innerHTML = '<div class="ch-state-panel ch-state-panel--error" role="alert" style="text-align:center;padding:30px 16px;">'
                    + '<p style="color:#b91c1c;font-size:13px;">' + T('ch_open_fail', 'Imeshindwa kufungua mazungumzo.') + '</p>'
                    + '<button type="button" onclick="window.skhChatRetryOpen()" style="margin-top:10px;padding:9px 18px;background:#17604E;color:#fff;border:none;border-radius:10px;cursor:pointer;font-weight:700;">' + T('ch_retry', 'Jaribu Tena') + '</button>'
                    + '</div>';
            }
            return null;
        }
    };

    window.skhChatRetryOpen = function () {
        var req = (skh.chatCore && skh.chatCore.openRequest) || null;
        if (!req || !req.uid) return;
        var nextOpts = Object.assign({}, req.opts || {}, { retry: true });
        return window.skhChatOpen(req.uid, req.name || '', nextOpts);
    };

    /* ---------- ACTIONS ZA UJUMBE ---------- */
    async function getMsg(msgId) {
        var core = skh.chatCore || {};
        var m = (core.msgs || []).filter(function (x) { return x.id === msgId; })[0];
        if (m) return m;
        var convId = core.convId;
        if (!convId || !msgId) return null;
        try {
            var s = await skh.getDoc(skh.doc(skh.db, 'conversations/' + convId + '/messages', msgId));
            if (s && s.exists && s.exists()) return Object.assign({ id: msgId }, s.data());
        } catch (e) { /* ignore */ }
        return null;
    }
    window.skhChatReply = async function (msgId) {
        var core = skh.chatCore; if (!core) return;
        var m = await getMsg(msgId);
        core.replyTo = m || { id: msgId, text: '' };
        renderReplyChip();
        var inp = document.getElementById('chatInput'); if (inp) inp.focus();
    };
    window.skhChatCancelReply = function () {
        if (skh.chatCore) skh.chatCore.replyTo = null;
        renderReplyChip();
    };
    window.skhChatCopy = async function (msgId) {
        var m = await getMsg(msgId);
        if (!m) return;
        var txt = m.text || (m.productSnapshot && m.productSnapshot.title) || '';
        if (typeof window.skhCopyText === 'function') window.skhCopyText(txt); else alert(txt);
    };
    function renderEditMode() {
        var core = skh.chatCore || {};
        var composer = document.getElementById('chatComposer');
        var input = document.getElementById('chatInput');
        var send = document.getElementById('chatSendBtn');
        if (!composer || !input) return;
        window.skhChatResizeInput?.();
        var host = document.getElementById('chatEditChip');
        if (!host) {
            host = document.createElement('div');
            host.id = 'chatEditChip';
            host.setAttribute('aria-live', 'polite');
            composer.parentElement.insertBefore(host, composer);
        }
        var editing = core.editingMessage || null;
        if (!editing) {
            host.hidden = true;
            host.innerHTML = '';
            composer.classList.remove('is-editing');
            input.placeholder = T('ch_write', 'Andika ujumbe...');
            if (send) {
                send.disabled = false;
                send.setAttribute('aria-label', T('ch_send', 'Tuma ujumbe'));
                var si = send.querySelector('.ch-send-icon');
                var sv = send.querySelector('.ch-save-icon');
                // SVG elements have no .hidden property (HTMLElement only) — toggle the ATTRIBUTE, which CSS hides.
                if (si) si.removeAttribute('hidden');
                if (sv) sv.setAttribute('hidden', '');
            }
            return;
        }
        host.hidden = false;
        host.innerHTML = '<div class="ch-editchip"><span><b>' + esc(T('ch_editing', 'Unahariri ujumbe')) + '</b><small>'
            + esc(truncate(editing.originalText || '', 90)) + '</small></span>'
            + '<button type="button" onclick="window.skhChatCancelEdit()" aria-label="' + esc(T('ch_cancel', 'Ghairi')) + '">'
            + (window.skhNavIcon ? window.skhNavIcon('x', 17) : '×') + '</button></div>';
        composer.classList.add('is-editing');
        input.placeholder = T('ch_edit_msg', 'Hariri ujumbe');
        if (send) {
            send.setAttribute('aria-label', T('ch_save', 'Hifadhi'));
            var sendIcon = send.querySelector('.ch-send-icon');
            var saveIcon = send.querySelector('.ch-save-icon');
            if (sendIcon) sendIcon.setAttribute('hidden', '');
            if (saveIcon) saveIcon.removeAttribute('hidden');
        }
    }

    window.skhChatCancelEdit = function () {
        var core = skh.chatCore || {};
        var editing = core.editingMessage;
        core.editingMessage = null;
        var input = document.getElementById('chatInput');
        if (input && editing && input.value === editing.draftText) input.value = '';
        renderEditMode();
        if (input) input.focus();
    };

    window.skhChatEdit = async function (msgId) {
        var m = await getMsg(msgId);
        var core = skh.chatCore || {};
        if (!m || !core.convId || m.senderId !== myUid() || (m.type || 'text') !== 'text' || m.deletedAt) return;
        var oldText = String(m.text || '');
        if (!oldText.trim()) return;
        core.replyTo = null;
        renderReplyChip();
        core.editingMessage = { id: msgId, originalText: oldText, draftText: oldText };
        var input = document.getElementById('chatInput');
        if (input) {
            input.value = oldText;
            input.setSelectionRange(oldText.length, oldText.length);
        }
        renderEditMode();
        if (input) input.focus();
    };
    window.skhChatDelete = async function (msgId) {
        var convId = (skh.chatCore || {}).convId;
        if (!convId) return;
        var m = await getMsg(msgId);
        if (!m) return;
        if (!await skhConfirm(T('ch_delete_confirm', 'Futa ujumbe huu?'))) return;
        skh.updateDoc(skh.doc(skh.db, 'conversations/' + convId + '/messages', msgId), { deletedAt: nowIso(), text: '' }).catch(function () {});
    };
    window.skhChatReportMsg = function (msgId) {
        var convId = (skh.chatCore || {}).convId || null;
        window.skhChatReport(convId, msgId);
    };

    /* ---------- BLOCK / REPORT ---------- */
    // [BLOCK FIX 2026-09] Ikon ya block kwenye header lazima ilingane na hali HALISI
    // ya Firestore kila wakati (' + (window.skhNavIcon?window.skhNavIcon('lock',14):'') + '= hajazuiwa, 🔓 = amezuia) — si kubahatisha.
    // [CHAT HEADER v2] Hali ya block huonyeshwa ndani ya menyu ya nukta tatu.
    function refreshBlockIcon(partnerUid) {
        refreshBlockMenu(partnerUid);
    }

    // [BLOCK FIX 2026-09] Onyesha upya KILA sehemu inayoonyesha hali ya block,
    // ili UI isibaki "imefungwa/zimezuiliwa" baada ya block/unblock.
    window.skhChatRefreshBlockUi = async function (uid) {
        var partnerUid = uid || ((skh.chatCore || {}).partnerUid) || null;
        try { await window.skhChatRenderBlockedState(); } catch (e) {}
        if (partnerUid) refreshBlockIcon(partnerUid);
        // Orodha ya waliozuiwa (ikiwa paneli imefunguliwa) — irejeshe upya.
        var wrap = document.getElementById('chatBlockedUsersWrap');
        var host = document.getElementById('chatBlockedUsersList');
        if (wrap && host && wrap.style.display === 'block') renderBlockedUsers(host);
        // Side pane (desktop) — irejeshe upya ili hali iwianishe.
        if (typeof window.skhChatRenderSidePane === 'function') { try { window.skhChatRenderSidePane(); } catch (e) {} }
    };

    // [BLOCK FIX 2026-09] Msikilizaji wa muda halisi wa chatBlocks za mazungumzo
    // yaliyofunguliwa — hali inajirekebisha yenyewe hata kama block/unblock
    // inafanywa kutoka sehemu nyingine au mwenzako anakufungia.
    function setupBlockListener(partnerUid) {
        var me = myUid();
        if (!me || !partnerUid || typeof window.skhOnSnapshot !== 'function') return;
        try { if (typeof window.skhCancelListenersByPrefix === 'function') window.skhCancelListenersByPrefix('chat-block-'); } catch (e) {}
        var onBlockChange = function () {
            try { window.skhChatRenderBlockedState(); } catch (e) {}
            refreshBlockIcon(partnerUid);
        };
        try {
            window.skhOnSnapshot('chat-block-a-' + partnerUid, skh.doc(skh.db, 'chatBlocks', me + '__' + partnerUid), onBlockChange);
            window.skhOnSnapshot('chat-block-b-' + partnerUid, skh.doc(skh.db, 'chatBlocks', partnerUid + '__' + me), onBlockChange);
        } catch (e) { /* listener si wa kusitisha */ }
    }

    // Hali ya block kwenye chat iliyofunguliwa: composer inabadilishwa na
    // paneli ya "Umemzuia / Unblock" (au "Huwezi kumtumia") — sio kuficha tu.
    window.skhChatRenderBlockedState = async function () {
        var core = skh.chatCore; if (!core || !core.partnerUid) return;
        var composer = document.getElementById('chatComposer');
        if (!composer) return;
        var host = document.getElementById('chatBlockedState');
        if (!host) {
            host = document.createElement('div');
            host.id = 'chatBlockedState';
            composer.parentElement.insertBefore(host, composer);
        }
        var byMe = await blockedByMe(core.partnerUid);
        var byThem = await blockedByThem(core.partnerUid);
        var isBlocked = byMe || byThem;
        composer.style.display = isBlocked ? 'none' : 'flex';
        var ctxbar = document.getElementById('chatContextBar');
        if (ctxbar) ctxbar.style.display = isBlocked ? 'none' : '';
        var commerce = document.getElementById('chatCommerceBar');
        if (commerce) commerce.style.display = isBlocked ? 'none' : '';
        var reply = document.getElementById('chatReplyChip');
        if (reply) reply.style.display = isBlocked ? 'none' : '';
        if (!isBlocked) { host.style.display = 'none'; host.innerHTML = ''; return; }
        host.style.display = 'block';
        var blockIcoSvg = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#b91c1c" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><line x1="5.6" y1="5.6" x2="18.4" y2="18.4"/></svg>';
        if (byMe) {
            host.innerHTML = '<div class="ch-blocked-state">'
                + '<div class="ch-blocked-ico">' + blockIcoSvg + '</div>'
                + '<b>' + T('ch_you_blocked', 'Umemzuia mtumiaji huyu.') + '</b>'
                + '<span>' + T('ch_cant_send', 'Huwezi kutuma ujumbe kwa sasa.') + '</span>'
                + '<button type="button" class="ch-unblock-btn" onclick="window.skhChatUnblock(\'' + jsEsc(core.partnerUid) + '\', true)">' + T('ch_unblock', 'Ondoa Mzuio (Unblock)') + '</button>'
                + '</div>';
        } else {
            host.innerHTML = '<div class="ch-blocked-state">'
                + '<div class="ch-blocked-ico">' + blockIcoSvg + '</div>'
                + '<b>' + T('ch_they_blocked', 'Huwezi kutumia ujumbe kwa mtu huyu.') + '</b>'
                + '<span>' + T('ch_cant_send_them', 'Mawasiliano haya hayapo kwa sasa.') + '</span>'
                + '</div>';
        }
    };

    window.skhChatBlock = async function (uid) {
        var me = myUid(); if (!me || !uid || uid === me) return;
        if (!await skhConfirm(T('ch_block_confirm', 'Zuia mtu huyu? Hataweza kukutumia ujumbe.'))) return;
        await skh.setDoc(skh.doc(skh.db, 'chatBlocks', me + '__' + uid), { blockerId: me, blockedId: uid, createdAt: nowIso() });
        // [BLOCK FIX 2026-09] Onyesha upya hali YOTE (composer + icon + list + side pane).
        await window.skhChatRefreshBlockUi(uid);
        alert(T('ch_blocked_ok', 'Mtu huyu amezuiwa.'));
    };

    window.skhChatUnblock = async function (uid, noConfirm) {
        var me = myUid(); if (!me || !uid) return;
        if (noConfirm !== true && !await skhConfirm(T('ch_unblock_confirm', 'Ondoa mzuio? Mtaweza kuwasiliana tena.'))) return;
        await skh.deleteDoc(skh.doc(skh.db, 'chatBlocks', me + '__' + uid));
        // [BLOCK FIX 2026-09] Onyesha upya hali YOTE — composer irudi, icon ibadilike,
        // na orodha ya waliozuiwa ipunguke mara moja.
        await window.skhChatRefreshBlockUi(uid);
        alert(T('ch_unblocked_ok', 'Mzuio umeondolewa.'));
    };

    window.skhChatToggleBlock = async function (uid) {
        if (!uid) return;
        var byMe = await blockedByMe(uid);
        if (byMe) await window.skhChatUnblock(uid, false);
        else await window.skhChatBlock(uid);
    };

    // Orodha ya waliozuiwa (na kitufe cha Unblock) — Option B ya spec.
    async function loadBlockedUsers() {
        var me = myUid(); var items = [];
        try {
            var q = skh.query(skh.collection(skh.db, 'chatBlocks'), skh.where('blockerId', '==', me), skh.limit(200));
            var snap = await skh.getDocs(q);
            if (snap && snap.forEach) snap.forEach(function (d) {
                var b = d.data();
                items.push({ blockedId: b.blockedId, at: b.createdAt });
            });
        } catch (e) { /* ruhusa au tupu */ }
        for (var i = 0; i < items.length; i++) {
            var meta = await participantMeta(items[i].blockedId);
            items[i].name = meta.name; items[i].photo = meta.photo;
        }
        return items;
    }
    async function renderBlockedUsers(host) {
        var items = await loadBlockedUsers();
        if (!host) return;
        if (!items.length) {
            host.innerHTML = '<p class="skh-cm-empty">' + T('ch_no_blocked', 'Hujamzuia mtu yeyote.') + '</p>';
            return;
        }
        host.innerHTML = items.map(function (it) {
            var dp = (typeof window.skhUserAvatar === 'function') ? window.skhUserAvatar(it.photo || null, it.name, 40) : '';
            return '<div class="ch-blocked-row">' + dp
                + '<div class="ch-cc-info"><span class="ch-cc-name">' + esc(it.name) + '</span><span class="ch-cc-msg">' + T('ch_blocked_label', 'Amezuiwa') + '</span></div>'
                + '<button type="button" class="ch-unblock-btn small" onclick="window.skhChatUnblock(\'' + jsEsc(it.blockedId) + '\', false)">' + T('ch_unblock', 'Unblock') + '</button>'
                + '</div>';
        }).join('');
    }
    window.skhChatOpenBlockedUsers = function () {
        var wrap = document.getElementById('chatBlockedUsersWrap');
        if (!wrap) return;
        var open = (wrap.style.display === 'none' || wrap.style.display === '');
        wrap.style.display = open ? 'block' : 'none';
        if (open) {
            var host = document.getElementById('chatBlockedUsersList');
            if (host) renderBlockedUsers(host);
        }
    };

    window.skhChatReport = async function (convId, msgId) {
        var reason = 'other';
        if (typeof window.customPrompt === 'function') {
            window.customPrompt(T('ch_report_prompt', 'Sababu ya ripoti (scam, harassment, spam, fraud, fake product, n.k.):'), T('ch_report_ph', 'Mfano: spam'), async function (r) {
                if (r) await skh.addDoc(skh.collection(skh.db, 'chatReports'), { reportedBy: myUid(), conversationId: convId || null, messageId: msgId || null, reason: r, createdAt: nowIso(), status: 'open' });
                alert(T('ch_reported_ok', 'Ripoti imepokelewa.'));
            });
            return;
        }
        var v = await skhPrompt(T('ch_report_prompt', 'Sababu ya ripoti:'), 'spam');
        if (v) await skh.addDoc(skh.collection(skh.db, 'chatReports'), { reportedBy: myUid(), conversationId: convId || null, messageId: msgId || null, reason: v, createdAt: nowIso(), status: 'open' });
        alert(T('ch_reported_ok', 'Ripoti imepokelewa.'));
    };

    /* ---------- TYPING ---------- */
    /* [CHAT PERF 2026-12-11] Hapo awali KILA herufi iliandika conversations/{id} (typing) — Firestore write moja kwa
       kila mguso wa kibodi, na kila write ilizindua snapshot ya conversation (header + markRead) kwa pande ZOTE mbili.
       Hiyo ndiyo ilifanya uandishi kuwa mzito (lag) na kula quota. Sasa: "anaandika" huandikwa mara moja kila
       TYPING_SEND_MS kwa mazungumzo, na husafishwa baada ya TYPING_IDLE_MS ya kimya, uga ukiwa mtupu, au ujumbe
       ukitumwa — na husafishwa TU kama alama iliyopo ni YANGU (sifuti "anaandika" ya mwenzangu). */
    var TYPING_SEND_MS = 3000, TYPING_IDLE_MS = 4000;
    function typingStop(core) {
        core = core || skh.chatCore;
        if (!core) return;
        clearTimeout(core.typingClear);
        core.typingClear = null;
        var convId = core.typingConv;
        core.typingConv = null;
        core.typingSentAt = 0;
        if (!convId) return;
        var cur = core.convId === convId && core.conv ? core.conv.typing : null;
        if (cur && cur.uid && cur.uid !== myUid()) return;        // mwenzangu anaandika sasa — usimfute
        skh.updateDoc(skh.doc(skh.db, 'conversations', convId), { typing: null }).catch(function () {});
    }
    window.skhChatTypingStop = function () { typingStop(skh.chatCore); };
    window.skhChatTyping = function () {
        var core = skh.chatCore; if (!core || !core.convId) return;
        var me = myUid(); if (!me) return;
        var inp = document.getElementById('chatInput');
        if (inp && !String(inp.value || '').trim()) { typingStop(core); return; }
        if (core.typingConv && core.typingConv !== core.convId) typingStop(core);
        var now = Date.now();
        if (core.typingConv !== core.convId || now - (core.typingSentAt || 0) >= TYPING_SEND_MS) {
            core.typingConv = core.convId;
            core.typingSentAt = now;
            skh.updateDoc(skh.doc(skh.db, 'conversations', core.convId), { typing: { uid: me, at: nowIso() } }).catch(function () {});
        }
        clearTimeout(core.typingClear);
        core.typingClear = setTimeout(function () { typingStop(core); }, TYPING_IDLE_MS);
    };

    /* ---------- INBOX (override) ---------- */
    var inboxItems = [];
    var inboxTab = 'all';

    // [CHAT UI v1.0 2026-09] Desktop (>=900px) hutumia two-pane (spec §12):
    // orodha kushoto + eneo la mazungumzo kulia; mobile hutumia ukurasa kamili.
    function isDesktopChat() {
        try { if (window.matchMedia) return !!(window.matchMedia('(min-width: 900px)').matches); } catch (e) {}
        return (typeof window.innerWidth === 'number') && window.innerWidth >= 900;
    }

    // [R22] Group row click → Group Soga (73). Hakuna direct-chat mix tena.
    window.skhChatOpenGroupRow = function (gid) {
        if (!gid) return;
        gid = String(gid).trim().replace(/^conv_group_/, '');
        try { closeModals(); } catch (e) {}
        if (typeof window.skhOpenGroupSoga === 'function') window.skhOpenGroupSoga(gid);
    };
    // [R22] Reload inbox (69/73 wanahitaji baada ya join/leave/create/invite-accept).
    window.skhChatReloadInbox = async function () {
        try { await loadInbox(); } catch (e) {}
        renderInbox();
        // [R24] vialio block/announce: event-driven refresh kama R22 ilivyokusudia
        try { if (window.skhSyncInvitesUI) window.skhSyncInvitesUI(); } catch (eI) {}
    };

    window.skhChatOpenInbox = async function () {
        if (!skh.requireAuth()) return;

        // [FIX 2026-09-20] Usifanye closeModals() hapa — 81-absolute-one-ui-live.js
        // inaweza kuwa imeshafungua inbox na skhAbsoluteShowOnly. Kuita closeModals()
        // hapa kunafunga inbox tena → "Inapakia..." milele. Badala yake, funga
        // modals za ziada TU (sidebar, plus menu) bila kugusa inbox wenyewe.
        try {
            ['sidebarMenuModal','plusMenu','sokohaiAccountSettingModal','productModal','mySokoHaiModal','sellerProfileModal'].forEach(function(id){
                var el=document.getElementById(id); if(el){ el.style.display='none'; el.classList.remove('open'); }
            });
        } catch(e){}

        // Inject spinner animation kama haipo
        if (!document.getElementById('skhSpinStyle')) {
            var spinStyle = document.createElement('style');
            spinStyle.id = 'skhSpinStyle';
            spinStyle.textContent = '@keyframes skhSpin{to{transform:rotate(360deg)}}';
            document.head.appendChild(spinStyle);
        }

        cancelVoiceSession();
        if (isDesktopChat()) {
            skh.chatCore = null;
            skh.currentChatUid = null;
            var cm = document.getElementById('chatModal');
            if (cm) cm.style.display = 'flex';
            var card = cm ? cm.querySelector('.chat-card') : null;
            if (card) card.classList.add('chat-two-pane');
            window.skhChatShowSelectPlaceholder();
            window.skhChatRenderSidePane();
            // Pakia inbox background (non-blocking)
            loadInbox().then(function() {
                window.skhChatRenderSidePane();
            }).catch(function(e) { console.warn('[inbox load]', e); });
            return;
        }

        // [INSTANT INBOX] Hakikisha chatListModal iko wazi
        var cl = document.getElementById('chatListModal');
        if (cl) { cl.style.display = 'flex'; cl.classList.add('open'); }

        var list = document.getElementById('inboxList');
        if (!list) return;

        // Onyesha loading mara moja
        // [CHAT UI 2026-12-24] One renderer for every chat surface — no more
        // inline spinner HTML duplicated across files.
        list.textContent = '';
        window.skhChatRenderLoading(list, { label: T('ch_loading_inbox', 'Inapakia mazungumzo...') });

        // Pakia inbox na timeout (sekunde 15) — kama loadInbox inachukua muda mrefu sana
        var loadTimeout = null;
        var loaded = false;
        loadTimeout = setTimeout(function() {
            if (!loaded) {
                loaded = true;
                // Timeout — jaribu kuonyesha chochote kilichopatikana
                if (inboxItems && inboxItems.length > 0) {
                    renderInbox();
                } else {
                    var listEl = document.getElementById('inboxList');
                    if (listEl) listEl.innerHTML = '<div style="text-align:center;padding:20px;">'
                        + '<p style="color:#64748b;font-size:13px;">' + T('ch_inbox_slow', 'Mazungumzo yanachukua muda kupakia.') + '</p>'
                        + '<button onclick="window.skhChatOpenInbox()" style="margin-top:10px;padding:8px 16px;background:#17604E;color:#fff;border:none;border-radius:8px;cursor:pointer;font-weight:700;">' + T('ch_retry', 'Jaribu Tena') + '</button>'
                        + '</div>';
                }
            }
        }, 15000);

        loadInbox().then(function() {
            if (loaded) return; // timeout imeshachukua
            loaded = true;
            clearTimeout(loadTimeout);
            renderInbox();
            try { if (window.skhSyncInvitesUI) window.skhSyncInvitesUI(); } catch (eI) {}
        }).catch(function(e) {
            if (loaded) return;
            loaded = true;
            clearTimeout(loadTimeout);
            console.warn('[inbox load error]', e);
            var listEl = document.getElementById('inboxList');
            if (listEl) listEl.innerHTML = '<div style="text-align:center;padding:20px;">'
                + '<p style="color:#b91c1c;font-size:13px;">' + T('ch_inbox_fail', 'Imeshindwa kupakia mazungumzo.') + '</p>'
                + '<button onclick="window.skhChatOpenInbox()" style="margin-top:10px;padding:8px 16px;background:#17604E;color:#fff;border:none;border-radius:8px;cursor:pointer;font-weight:700;">' + T('ch_retry', 'Jaribu Tena') + '</button>'
                + '</div>';
        });
    };

    /* [FIX IDENTITY 2026-09-15] Utambulisho ukibadilika (mwanachama
       ameingia kwa msaada wa wakala, au ametoka), KILA kitu cha mtumiaji
       wa awali lazima kifutwe. Vinginevyo mwanachama anaona INBOX YA WAKALA
       — ndicho kilichokuwa kikitokea. */
    function wipeChatStateForIdentity() {
        cancelVoiceSession();
        try {
            inboxItems = [];
            inboxQuery = '';
            inboxTab = 'all';
            skh.chatCore = {};
            skh.negoCurrent = null;
            skh.negoOrder = null;
            skh.activeChatProduct = null;
            skh.activeChatService = null;
            skh.activeChatTransport = null;
            skh.chatRelated = null;
            window.skhChatInboxCache = null;
            if (typeof skhNegoUnsubscribeAll === 'function') skhNegoUnsubscribeAll(); // [PHASE 5 FIX]
            // Funga listeners za mtumiaji wa awali
            if (typeof unsubMsgs === 'function') { try { unsubMsgs(); } catch (e) {} }
            var list = document.getElementById('inboxList');
            if (list) list.innerHTML = '';
            var msgs = document.getElementById('chatMessages');
            if (msgs) msgs.innerHTML = '';
        } catch (e) { console.warn('[chat wipe]', e && e.message); }
    }
    window.skhChatWipeState = wipeChatStateForIdentity;

    document.addEventListener('skh:identity-changed', function () {
        wipeChatStateForIdentity();
        // Pakia upya kwa UID MPYA
        setTimeout(function () {
            try {
                if (document.getElementById('chatListModal') &&
                    getComputedStyle(document.getElementById('chatListModal')).display !== 'none') {
                    loadInbox().then(function () { renderInbox(); });
                }
            } catch (e) {}
        }, 300);
    });

    async function loadInbox() {
        var me = myUid();
        if (!me) { console.warn('[inbox] loadInbox: no uid — user not logged in?'); inboxItems = []; return; }
        var items = [];
        try {
            var q = skh.query(skh.collection(skh.db, 'conversations'), skh.where('participants', 'array-contains', me), skh.limit(100));
            var snap = await skh.getDocs(q);
            console.log('[inbox] conversations found:', snap.size || 0);
            if (snap && snap.forEach) snap.forEach(function (d) {
                var c = d.data();
                // [R22 GROUP-ROW FIX] Group conversation NI row ya kikundi (WhatsApp-like
                // one list: humo chats humo groups) — SIYO "other member". Fungua Group Soga.
                if (c && (c.type === 'group' || String(d.id).indexOf('conv_group_') === 0)) {
                    items.push({
                        kind: 'conversation', type: 'group', id: d.id, convId: d.id,
                        gid: c.groupId || String(d.id).replace(/^conv_group_/, ''),
                        otherUid: null, name: c.name || T('grp_kikundi', 'Kikundi'), photo: '',
                        verified: false, role: 'group', type2: c.type,
                        related: c.sharedContext || null, lastMessage: c.lastMessage || null,
                        lastMessageAt: c.lastMessageAt, unread: (c.unread || {})[me] || 0,
                        status: c.status, pinned: !!(c.pinned && c.pinned[me]),
                        memberCount: (c.participants || []).length,
                        goHead: c.goHead || null,   // [FULL-SPEC PHASE 2 §4] active ORDER snippet (69 syncs)
                        avatar: c.avatar || '#',   // [R25] alama ya kikundi (engine SetAvatar inai-sync pia kwenye conv)
                        drafts: c.drafts || null, archived: !!(c.archived && c.archived[me]),
                        hiddenForMe: !!(c.deletedForUser && c.deletedForUser[me]),
                        muted: !!(c.muted && c.muted[me])
                    });
                    return;
                }
                var other = (c.participants || []).filter(function (u) { return u !== me; })[0];
                var meta = (c.participantMeta || {})[other] || { name: 'Mawasiliano', photo: '', verified: false, role: 'user' };
                items.push({
                    kind: 'conversation', id: d.id, convId: d.id, otherUid: other, name: meta.name, photo: meta.photo,
                    verified: meta.verified, role: meta.role, type: c.type || 'direct',
                    related: c.related || null, lastMessage: c.lastMessage || null, lastMessageAt: c.lastMessageAt,
                    unread: (c.unread || {})[me] || 0, status: c.status,
                    pinned: !!(c.pinned && c.pinned[me]),
                    drafts: c.drafts || null,
                    archived: !!(c.archived && c.archived[me]),
                    hiddenForMe: !!(c.deletedForUser && c.deletedForUser[me]),
                    muted: !!(c.muted && c.muted[me])
                });
            });
        } catch (e) { console.warn('[inbox] conversations query failed:', e && e.message); }

        // Legacy `chats` (kwa contacts za zamani zisizo na conversation bado).
        try {
            var q2 = skh.query(skh.collection(skh.db, 'chats'), skh.where('senderUid', '==', me), skh.limit(100));
            var q3 = skh.query(skh.collection(skh.db, 'chats'), skh.where('receiverUid', '==', me), skh.limit(100));
            var snaps = await Promise.all([skh.getDocs(q2), skh.getDocs(q3)]);
            var seen = {};
            items.forEach(function (it) { if (it.otherUid) seen[it.otherUid] = true; });
            snaps.forEach(function (sn) {
                if (sn && sn.forEach) sn.forEach(function (d) {
                    var c = d.data();
                    var other = c.senderUid === me ? c.receiverUid : c.senderUid;
                    if (!other || other === me || seen[other]) return;
                    seen[other] = true;
                    items.push({
                        kind: 'legacy', id: d.id, convId: null, otherUid: other,
                        name: (other === c.receiverUid ? c.receiverName : c.senderName) || 'Mawasiliano',
                        photo: '', verified: false, role: 'user', type: 'direct',
                        related: c.productId ? { productId: c.productId } : null,
                        lastMessage: { text: c.text || '', type: 'text' }, lastMessageAt: c.createdAt, unread: 0, status: 'active',
                        pinned: false, drafts: null, archived: false, muted: false
                    });
                });
            });
        } catch (e) { /* ignore */ }

        // [CHAT FIX 2026-09] Mtu MMOJA = chat MOJA kwenye orodha.
        // Ongea na mwenzako kwenye conversation moja hata kama kuna contexts
        // (direct / product / order) au legacy chats za zamani — tunachukua
        // iliyo bora zaidi (conversation ya hivi karibuni).
        var best = {};
        items.forEach(function (it) {
            // [R22] group rows: key = gid (si otherUid — haina mmoja "mwingine")
            var k = (it.type === 'group') ? ('grp:' + (it.gid || it.convId)) : it.otherUid;
            if (!k) return;
            var cur = best[k];
            if (!cur) { best[k] = it; return; }
            // [PIN 2026-09] Iliyo PINNED inashinda kila wakati — mtumiaji
            // ameichagua kwa makusudi, isipotezwe na dedupe (context mpya n.k.).
            if (!!it.pinned !== !!cur.pinned) { if (it.pinned) best[k] = it; return; }
            var curIsConv = cur.kind === 'conversation';
            var itIsConv = it.kind === 'conversation';
            if (itIsConv && !curIsConv) { best[k] = it; return; }
            if (curIsConv && !itIsConv) return;
            if (String(it.lastMessageAt || '') > String(cur.lastMessageAt || '')) best[k] = it;
        });
        items = Object.keys(best).map(function (k) { return best[k]; });

        // Pinned kwanza, kisha mpya zaidi.
        items.sort(function (a, b) {
            if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
            return String(b.lastMessageAt || '').localeCompare(String(a.lastMessageAt || ''));
        });
        inboxItems = items;
        console.log('[inbox] loadInbox complete: total items =', items.length);
        // [NAME FIX 2026-11] Majina yaliyokosekana yajazwe chinichini (hakuna kuzuia)
        try { fillInboxNamesInBackground(items); } catch (eFN) {}
    }

    // [CHAT UI v1.0 2026-09] Njia ya nafasi ya mawasiliano (transporter/agent/seller).
    function accountRole(it) {
        var r = String((it && it.role) || '').toLowerCase();
        if (r) return r;
        if (it && it.type === 'delivery') return 'transporter';
        if (it && it.type === 'order') return 'seller';
        return 'user';
    }

    function inboxMatches(it) {
        var me = myUid();
        // [LIFECYCLE] Zilizofutwa KWANGU hazionekani popote (upande wa
        // mwenzangu hauguswi).
        if (it.hiddenForMe) return false;
        // [ARCHIVE 2026-09] Kumbukumbu imefichwa kwenye vichujio vya kawaida;
        // inaonekana tu kwenye tab yake ("archive").
        if (inboxTab === 'archive') return !!it.archived;
        if (it.archived) return false;
        if (inboxTab === 'all') return true;
        if (inboxTab === 'unread') return (it.unread || 0) > 0;
        if (inboxTab === 'buyers') return !!(it.related && it.related.sellerId && it.related.sellerId === me);
        if (inboxTab === 'sellers') return !!(it.related && it.related.buyerId && it.related.buyerId === me);
        if (inboxTab === 'transport') return it.type === 'delivery' || (it.related && it.related.deliveryId) || accountRole(it) === 'transporter';
        if (inboxTab === 'agents') return accountRole(it) === 'agent' || it.type === 'agent';
        // (vikokotoo vya zamani bado vinafanya kazi kama vichujio vya hiari)
        if (inboxTab === 'orders') return it.type === 'order' || (it.related && it.related.orderId);
        if (inboxTab === 'delivery') return it.type === 'delivery' || (it.related && it.related.deliveryId);
        if (inboxTab === 'offers') return !!(it.related && it.related.negotiationId);
        return true;
    }

    function accountTypeBadge(it) {
        var r = accountRole(it);
        var label = '';
        if (r === 'seller' || r === 'store' || r === 'merchant') label = '' + (window.skhNavIcon?window.skhNavIcon('shop',14):'') + 'Muuzaji';
        else if (r === 'transporter' || r === 'driver') label = '' + (window.skhNavIcon?window.skhNavIcon('truck',14):'') + 'Msafirishaji';
        else if (r === 'agent') label = '' + (window.skhNavIcon?window.skhNavIcon('handshake',14):'') + 'Wakala';
        else if (r === 'buyer') label = '🛒 Mnunuzi';
        if (!label) return '';
        return '<span class="ch-acct-badge">' + label + '</span>';
    }

    function inboxRowHtml(it, activeUid) {
        // [R22 GROUP-ROW] Kikundi kama row halisi — WhatsApp-like: # tile,
        // jina la kikundi, N wanachama, muhtasari wa ujumbe, time, pin btn.
        // Click → Group Soga (73), SIYO direct chat.
        // [PHASE 1 §5] ORDER GROUP / TRANSACTION WORKSPACE card: #F0FAF6 +
        // ORDER #id + product preview + status (text+dot — si rangi pekee §42).
        // Click-destination HAIJABADILIKA (bado inafungua mazungumzo hayohayo —
        // workspace kamili ni PHASE 8). Fields huchukuliwa tu zilizopo halisi.
        if (it && (it.type === 'order' || (it.related && it.related.orderId))) {
            var oCls = 'ch-contact ch-tint-order' + (it.pinned ? ' ch-pinned' : '') + (it.unread > 0 ? ' ch-unread-row' : '');
            var oTime = it.lastMessageAt ? fmtTime(it.lastMessageAt) : '';
            var oUnb = (it.unread > 0) ? '<span class="ch-unread">' + (it.unread > 99 ? '99+' : it.unread) + '</span>' : '';
            var oId = String(it.related.orderId || it.id || '').replace(/[#\s]/g, '');
            var oProd = (it.related.title || it.related.productName || '') || (it.lastMessage ? truncate(it.lastMessage.text || '', 48) : '');
            var oStRaw = String(it.related.status || '').trim();
            var oSt = oStRaw ? '<span class="ch-ord-status"><i class="dot"></i>' + esc(oStRaw.replace(/_/g, ' ')) + '</span>' : '';
            return '<div class="' + oCls + '" data-uid="' + esc(it.otherUid || '') + '" data-conv="' + esc(it.convId || it.id) + '" onclick="window.skhChatOpen(\'' + jsEsc(it.otherUid || '') + '\', \'' + jsEsc(isGenericName(it.name, it.otherUid) ? '' : it.name) + '\', {})">'
                + '<div class="ch-cc-avatar"><span style="display:inline-flex;width:48px;height:48px;border-radius:14px;background:linear-gradient(135deg,#18A982,#0e7a5f);color:#fff;align-items:center;justify-content:center;">' + (window.skhNavIcon ? window.skhNavIcon('package', 20) : '') + '</span></div>'
                + '<div class="ch-cc-info">'
                + '<span class="ch-cc-name"><span class="ch-ord-kind">ORDER</span> #' + esc(oId.toUpperCase()) + '</span>'
                + '<span class="ch-cc-time">' + esc(oTime) + '</span>'
                + '<div class="ch-cc-sub" title="' + esc(oProd) + '">' + (it.name ? esc(it.name) + (oProd ? ' · ' : '') : '') + esc(oProd) + '</div>'
                + (oSt ? '<div style="margin-top:3px;">' + oSt + '</div>' : '')
                + '</div>'
                + oUnb
                + '</div>';
        }

        if (it && it.type === 'group') {
            var gLast = it.lastMessage ? truncate(it.lastMessage.text || '', 60) : '';
            var gTime = it.lastMessageAt ? fmtTime(it.lastMessageAt) : '';
            // [R26] mention badge: mimi nikita'wa na lastMessage + unread>0 → 🔔 Umetajwa
            var meG = myUid();
            if (gLast && it.unread > 0 && it.lastMessage && Array.isArray(it.lastMessage.mentions) && it.lastMessage.mentions.indexOf(meG) >= 0) {
                gLast = '\uD83D\uDD14 ' + T('grp_mentioned', 'Umetajwa') + ': ' + gLast;
            }
            // [R23] unread badge ya group row (73 huisawazisha; ukiwa unafungua inafutika)
            var gUnr = (it.unread > 0) ? '<span class="ch-unread">' + (it.unread > 99 ? '99+' : it.unread) + '</span>' : '';
            // [FINAL SPEC 3 VISUAL DISTINCTION]
            // Normal Discussion Group = #F1F7FC (ch-tint-group)
            // Group Order = #FFF9E8 with gold accent (ch-tint-group-order has-go)
            // goHead present => this group row is commerce workspace
            var hasActiveGO = !!(it.goHead && (it.goHead.targetQty || it.goHead.status));
            var gCls = 'ch-contact ch-grp-row ' + (hasActiveGO ? 'ch-tint-group-order has-go' : 'ch-tint-group') + (it.pinned ? ' ch-pinned' : '') + (it.unread > 0 ? ' ch-unread-row' : '');  // [§3] #F1F7FC
            var gPin = '';
            if (it.convId) {
                gPin = (inboxTab === 'archive')
                    ? '<button type="button" class="ch-pin-btn" title="' + T('ch_unarchive', 'Rejesha (Unarchive)') + '" onclick="event.stopPropagation();window.skhChatToggleArchive(\'' + jsEsc(it.convId) + '\')">↩</button>'
                    : '<button type="button" class="ch-pin-btn' + (it.pinned ? ' on' : '') + '" title="' + T('ch_pin', 'Bandika juu (Pin)') + '" onclick="event.stopPropagation();window.skhChatTogglePin(\'' + jsEsc(it.convId) + '\')">' + (it.pinned ? '' : (window.skhNavIcon ? window.skhNavIcon('map', 14) : '')) + '</button>';
            }
            return '<div class="' + gCls + '" data-gid="' + esc(it.gid) + '" data-conv="' + esc(it.convId || '') + '" onclick="window.skhChatOpenGroupRow(\'' + jsEsc(it.gid) + '\')">'
                + '<div class="ch-cc-avatar"><span style="display:inline-flex;width:48px;height:48px;border-radius:14px;background:linear-gradient(135deg,#1268A8,#18A982);color:#fff;align-items:center;justify-content:center;font-weight:900;font-size:19px;">' + esc(it.avatar || '#') + '</span></div>'
                + '<div class="ch-cc-info">'
                + '<span class="ch-cc-name">' + esc(it.name || T('grp_kikundi', 'Kikundi')) + '</span>'
                + '<span class="ch-cc-msg">' + (gLast ? esc(gLast) : ('👥 ' + T('grp_tap_open', 'Gusa kufungua kikundi'))) + '</span>'
                + '<span class="ch-cc-meta"><span class="ch-acct-badge">👥 ' + T('grp_kikundi', 'Kikundi') + (it.memberCount ? ' · ' + it.memberCount : '') + '</span></span>'
                + (it.goHead && it.goHead.targetQty
                    ? '<span class="ch-cc-meta"><span style="display:inline-flex;align-items:center;gap:4px;font-size:9.5px;font-weight:800;color:#8a6d00;background:#FFF9E8;border:1px solid #ead98a;border-radius:6px;padding:2px 7px;margin-right:4px;">🛍 ORDER ' + esc(it.goHead.totalQty + '/' + it.goHead.targetQty) + ' • ' + esc(String(it.goHead.status || '').replace(/_/g, ' ')) + '</span></span>'
                    : '')   // [§4] commerce-status snippet (details ziko workspace; hapa kiashiria tu)
                + '</div>'
                + '<div class="ch-cc-side">' + (gTime ? '<span class="ch-cc-time">' + esc(gTime) + '</span>' : '') + gUnr + '</div>'
                + gPin
                + '</div>';
        }
        var me = myUid();
        var dp = (typeof window.skhUserAvatar === 'function') ? window.skhUserAvatar(it.photo || null, it.name, 48) : '';
        var verified = it.verified ? '<span class="ch-verified"></span>' : '';
        var timeStr = it.lastMessageAt ? fmtTime(it.lastMessageAt) : '';
        var lastText = it.lastMessage ? truncate(it.lastMessage.text || '', 60) : '';
        var unreadBadge = (it.unread > 0) ? '<span class="ch-unread">' + (it.unread > 99 ? '99+' : it.unread) + '</span>' : '';
        // [CHAT UI v1.0 2026-09] Kiashiria cha biashara kwenye muhtasari (spec §5–§6).
        var ltype = (it.lastMessage && it.lastMessage.type) || 'text';
        // [COMMERCE 2026-09] Aina zote za biashara zinaonekana kwenye muhtasari.
        var isCommerce = ['offer','negotiation','order','delivery','payment','product','service','transport'].indexOf(ltype) !== -1;
        var acct = accountTypeBadge(it);
        // [DRAFT/MUTE 2026-09] Rasimu + alama ya kimya kwenye orodha (spec §12, §28).
        var draftText = (it.drafts && it.drafts[me] && it.drafts[me].text) || '';
        var muteIco = it.muted ? '<span class="ch-mute-ico" title="' + T('ch_muted', 'Imewekwa kimya (Muted)') + '">🔕</span>' : '';
        var draftBadge = draftText ? '<span class="ch-draft-badge">📝 ' + T('ch_draft', 'Rasimu') + '</span>' : '';
        var sideBtn = '';
        if (it.convId) {
            if (inboxTab === 'archive') {
                sideBtn = '<button type="button" class="ch-pin-btn" title="' + T('ch_unarchive', 'Rejesha (Unarchive)') + '" onclick="event.stopPropagation();window.skhChatToggleArchive(\'' + jsEsc(it.convId) + '\')">↩</button>';
            } else {
                sideBtn = '<button type="button" class="ch-pin-btn' + (it.pinned ? ' on' : '') + '" title="' + T('ch_pin', 'Bandika juu (Pin)') + '" onclick="event.stopPropagation();window.skhChatTogglePin(\'' + jsEsc(it.convId) + '\')">' + (it.pinned ? '' + (window.skhNavIcon?window.skhNavIcon('tag',14):'') + '' : '' + (window.skhNavIcon?window.skhNavIcon('map',14):'') + '') + '</button>';
            }
        }
        var cls = 'ch-contact' + (it.pinned ? ' ch-pinned' : '') + (it.unread > 0 ? ' ch-unread-row' : '') + (activeUid && activeUid === it.otherUid ? ' active' : '');
        return '<div class="' + cls + '" onclick="window.skhChatOpen(\'' + jsEsc(it.otherUid) + '\', \'' + jsEsc(it.name) + '\', {})">'
            + '<div class="ch-cc-avatar">' + dp + (it.unread > 0 ? '<i class="ch-dot"></i>' : '') + '</div>'
            + '<div class="ch-cc-info">'
            + '<span class="ch-cc-name">' + esc(it.name) + ' ' + verified + muteIco + '</span>'
            + '<span class="ch-cc-msg' + (isCommerce ? ' commerce' : '') + '">' + (draftText ? ('📝 ' + esc(truncate(draftText, 50))) : (lastText ? esc(lastText) : '👋 Anza mazungumzo')) + '</span>'
            + '<span class="ch-cc-meta">' + acct + draftBadge + '</span>'
            + '</div>'
            + '<div class="ch-cc-side">' + (timeStr ? '<span class="ch-cc-time">' + esc(timeStr) + '</span>' : '') + unreadBadge + '</div>'
            + sideBtn
            + '</div>';
    }

    // [CHAT UI v1.0 2026-09] Paneli ya pembeni (desktop two-pane, spec §12):
    // orodha ya mazungumzo (na utafutaji + vichujio) upande wa kushoto.
    window.skhChatRenderSidePane = async function () {
        var pane = document.getElementById('chatSidePane');
        if (!pane) return;
        if (!inboxItems.length) { await loadInbox(); }
        var core = skh.chatCore || {};
        pane.innerHTML = '<div class="ch-side-head">' + (window.skhNavIcon?window.skhNavIcon('chat',14):'') + '' + T('ch_chats', 'Chats') + '</div>'
            + '<div class="ch-side-search"><span>' + (window.skhNavIcon?window.skhNavIcon('search',14):'') + '</span><input type="text" id="sideSearchInput" placeholder="' + T('ch_search_ph', 'Tafuta...') + '" value="' + esc(inboxQuery) + '" oninput="window.skhChatInboxSearch(this.value)"></div>'
            + '<div class="ch-inbox-chips side">' + inboxChipsHtml() + '</div>'
            + '<div class="ch-side-list">' + inboxBodyHtml(core.partnerUid) + '</div>';
    };

    // [CHAT UI v1.0 2026-09] Hali ya "hakuna uteuzi" (spec §12).
    window.skhChatShowSelectPlaceholder = function () {
        var host = document.getElementById('chatMessages');
        if (host) host.innerHTML = '<div class="ch-select-empty">'
            + '<div class="ch-select-ico">' + (window.skhNavIcon?window.skhNavIcon('chat',14):'') + '</div>'
            + '<b>' + T('ch_select_conv', 'Chagua mazungumzo kuanza kupiga soga') + '</b>'
            + '<span>' + T('ch_select_conv_sub', 'Orodha ya mazungumzo yako iko kushoto.') + '</span>'
            + '</div>';
    };

    // Rudi kwenye orodha ya mazungumzo (mobile back button - LEAK FREE)
    window.skhChatBackToList = function () {
        cancelVoiceSession();
        // [BACK-TO-INBOX FIX 2026-11] Zuia `skhChatOpen` yoyote iliyo njiani:
        // token ikibadilika, attach yake itajikataa yenyewe (ona attachConversation)
        // badala ya kufufua mazungumzo na kufunga inbox baada ya mtumiaji kurudi.
        chatOpenSeq++;

        // Zima listeners za mazungumzo ya sasa ili kuzuia data kuvutwa chinichini bila sababu
        if (skh.chatCoreUnsub) { try { skh.chatCoreUnsub(); } catch (e) {} skh.chatCoreUnsub = null; }
        if (skh.chatCoreConvUnsub) { try { skh.chatCoreConvUnsub(); } catch (e) {} skh.chatCoreConvUnsub = null; }
        if (typeof skhNegoUnsubscribeAll === 'function') skhNegoUnsubscribeAll(); // [PHASE 5 FIX]

        var cm = document.getElementById('chatModal');
        var pane = document.getElementById('chatSidePane');
        var paneVisible = !!(pane && getComputedStyle(pane).display !== 'none');

        // [BACK-TO-INBOX FIX] Pane ya kando ikiwa haionekani (chat ni ukurasa
        // mmoja kwenye skrini zote), "Rudi" LAZIMA irudi kwenye inbox — sio
        // kubaki kwenye shell ya chat ikiwa na placeholder tupu.
        if (isDesktopChat() && paneVisible) {
            skh.chatCore = null;
            skh.currentChatUid = null;
            window.skhChatShowSelectPlaceholder();
            window.skhChatRenderSidePane();
            return;
        }

        if (cm) {
            cm.style.display = 'none';
            var card = cm.querySelector('.chat-card');
            if (card) card.classList.remove('chat-two-pane');
        }
        try { if (skh.chatCore) skh.chatCore.reopenOnCloseId = null; } catch (eRC) {}
        skh.chatCore = null;
        skh.currentChatUid = null;

        // Funga chips/popovers za composer zilizofunguliwa (emoji/biashara/rekodi)
        try { if (window.skhChatPopClose) window.skhChatPopClose(); } catch (ePop) {}
        try { if (window.skhChatRecChip) window.skhChatRecChip(false); } catch (eRec) {}

        window.skhChatOpenInbox();
    };

    // [CHAT UI v1.0 2026-09] Vichujio (chips) — All/Unread/Buyers/Sellers/Transport/Agents.
    function inboxChipsHtml() {
        var tabs = [
            ['all', 'All'], ['unread', 'Unread'], ['buyers', 'Wanunuzi'], ['sellers', 'Wauzaji'],
            ['transport', 'Wasafirishaji'], ['agents', 'Mawakala'], ['archive', 'Kumbukumbu']
        ];
        return tabs.map(function (t) {
            return '<button type="button" class="ch-tab' + (inboxTab === t[0] ? ' active' : '') + '" onclick="window.skhChatInboxTab(\'' + t[0] + '\')">' + t[1] + '</button>';
        }).join('');
    }

    // Hali tupu ya BRAND (spec §8–§9): eneo LOTE la chat linakuwa onyesho la SokoHai.
    function inboxBrandedEmptyHtml() {
        return '<div class="ch-inbox-onboard">'
            + '<i class="ch-ob-blob b1"></i><i class="ch-ob-blob b2"></i><i class="ch-ob-blob b3"></i>'
            + '<div class="ch-ob-card">'
            + '<div class="ch-ob-mark">'
            + '<svg viewBox="0 0 64 64" width="76" height="76" role="img" aria-label="SokoHai Chat">'
            + '<defs><linearGradient id="chobg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2B82BD"/><stop offset="1" stop-color="#0B4F7A"/></linearGradient></defs>'
            + '<rect x="4" y="4" width="56" height="56" rx="18" fill="url(#chobg)"/>'
            + '<circle cx="46" cy="17" r="3.4" fill="#d4af37"/>'
            + '<path d="M32 15c-8 0-14.5 5.6-14.5 12.5 0 3.8 2 7.2 5.2 9.5-.2 1.8-.9 3.4-1.9 4.9 2.4-.6 4.6-1.6 6.4-2.9 1.5.4 3.1.6 4.8.6 8 0 14.5-5.6 14.5-12.5S40 15 32 15z" fill="#ffffff"/>'
            + '<path d="M24.5 27.5h15M24.5 32h9.5" stroke="#1268A8" stroke-width="2.4" stroke-linecap="round"/>'
            + '<path d="M43.5 40.5c2.9 0 5.2-2.1 5.2-4.7s-2.3-4.7-5.2-4.7-5.2 2.1-5.2 4.7 2.3 4.7 5.2 4.7z" fill="#18A982"/>'
            + '<path d="M43.5 45.2V48" stroke="#18A982" stroke-width="2.2" stroke-linecap="round"/>'
            + '</svg>'
            + '</div>'
            + '<h2>' + T('ch_welcome_title', 'Karibu SokoHai Chat') + '</h2>'
            + '<p>' + T('ch_welcome_sub', 'Anza mazungumzo na wauzaji, wanunuzi, mawakala au wasafirishaji.') + '</p>'
            + '<button type="button" class="ch-ob-cta" onclick="window.skhChatStartEmpty()">' + (window.skhNavIcon?window.skhNavIcon('chat',14):'') + '' + T('ch_start_chat', 'Anza Chat') + '</button>'
            + '</div></div>';
    }

    // Hali ya utafutaji bila matokeo (spec §10) — tofauti na hali tupu ya brand.
    function inboxSearchEmptyHtml() {
        return '<div class="ch-inbox-search-empty">'
            + '<div class="ch-se-ico">' + (window.skhNavIcon?window.skhNavIcon('search',14):'') + '</div>'
            + '<b>' + T('ch_no_chat_found', 'Hakuna chat iliyopatikana') + '</b>'
            + '<span>' + T('ch_try_other', 'Jaribu jina au neno jingine.') + '</span>'
            + '</div>';
    }

    // Mwili wa orodha (PINNED + RECENT) au hali tupu.
    function inboxBodyHtml(activeUid) {
        var rows = inboxItems.filter(inboxMatches).filter(filterInbox);
        rows = rows.slice().sort(function (a, b) {
            if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
            return String(b.lastMessageAt || '').localeCompare(String(a.lastMessageAt || ''));
        });
        var hasAny = inboxItems.length > 0;
        if (!hasAny) return inboxBrandedEmptyHtml();
        if (!rows.length) return inboxSearchEmptyHtml();
        var pinned = rows.filter(function (r) { return r.pinned; });
        var recent = rows.filter(function (r) { return !r.pinned; });
        var html = '';
        if (pinned.length) html += '<div class="ch-inbox-sec">' + (window.skhNavIcon?window.skhNavIcon('tag',14):'') + '' + T('ch_pinned_sec', 'Iliyobandikwa') + '</div>' + pinned.map(function (it) { return inboxRowHtml(it, activeUid); }).join('');
        if (recent.length) {
            if (pinned.length) html += '<div class="ch-inbox-sec">' + T('ch_recent_sec', 'Hivi Karibuni') + '</div>';
            html += recent.map(function (it) { return inboxRowHtml(it, activeUid); }).join('');
        }
        return html;
    }

    function renderInbox() {
        var list = document.getElementById('inboxList');
        var chipsHost = document.getElementById('inboxChips');
        var clearBtn = document.getElementById('inboxSearchClear');
        if (chipsHost) chipsHost.innerHTML = inboxChipsHtml();
        if (clearBtn) clearBtn.style.display = inboxQuery ? 'flex' : 'none';
        if (list) list.innerHTML = inboxBodyHtml(null);
        if (typeof window.skhChatRenderSidePane === 'function') window.skhChatRenderSidePane();
    }

    // [CHAT UI v1.0 2026-09] "Anza Chat" kwenye hali tupu → nenda sokoni kutafuta muuzaji.
    window.skhChatStartEmpty = function () {
        closeModals();
        var tab = document.getElementById('navTabMarket') || document.getElementById('navTabHome');
        if (tab && typeof window.updateApp === 'function') window.updateApp('market', tab);
    };

    window.skhChatClearInboxSearch = function () {
        inboxQuery = '';
        var i = document.getElementById('inboxSearchInput');
        if (i) i.value = '';
        renderInbox();
    };

    window.skhChatInboxTab = function (tab) {
        inboxTab = tab;
        renderInbox();
    };

    // [PIN 2026-09] Bandika/unbandika mazungumzo ili kupatikana kwa haraka.
    // Hifadhiwa kwenye doc ya conversation (pinned: {uid: true}) — per-user.
    window.skhChatTogglePin = async function (convId) {
        if (!convId || !skh.currentUser) return;
        var me = skh.currentUser.uid;
        try {
            var ref = skh.doc(skh.db, 'conversations', convId);
            var s = await skh.getDoc(ref);
            if (!s || !s.exists || !s.exists()) return;
            var data = s.data() || {};
            var pinned = Object.assign({}, data.pinned || {});
            if (pinned[me]) delete pinned[me]; else pinned[me] = true;
            await skh.updateDoc(ref, { pinned: pinned });
            await loadInbox();
            renderInbox();
        } catch (e) { console.warn('[chat-pin]', e && e.message); }
    };

    // [ARCHIVE 2026-09] Kumbukumbu (spec §13): conversation inafichwa kwenye
    // orodha bila kufutwa. Tab "Kumbukumbu" inairudisha.
    /* [LIFECYCLE] FUTA CHAT KWANGU (participant-specific).
       Mazungumzo yenye order/payment/transport/negotiation ni rekodi ya
       biashara — hayafutwi, yanapendekezwa kuwekwa Kumbukumbu. */
    function convHasCommerce(d) {
        if (!d) return false;
        if (d.orderId || d.negotiationId || d.transportId || d.serviceOrderId
            || d.escrowId || d.sokopayCode || d.disputeId) return true;
        var c = d.relatedContext || d.related || {};
        return !!(c.orderId || c.negotiationId || c.transportId || c.serviceId);
    }

    window.skhChatDeleteForMe = async function (convId) {
        if (!convId || !skh.currentUser) return;
        var me = skh.currentUser.uid;
        try {
            var ref = skh.doc(skh.db, 'conversations', convId);
            var s = await skh.getDoc(ref);
            if (!s || !s.exists || !s.exists()) return;
            var data = s.data() || {};
            if (convHasCommerce(data)) {
                var go = await skhConfirm('Mazungumzo haya yanahusiana na oda au malipo, hivyo ni rekodi ya biashara.\n\nUnaweza kuyaweka kwenye Kumbukumbu badala yake.',
                    { title: 'Rekodi ya biashara', okText: 'Weka kwenye Kumbukumbu', cancelText: 'Ghairi' });
                if (go) await window.skhChatToggleArchive(convId);
                return;
            }
            var ok = await skhConfirm('Yataondoka kwenye orodha yako. Upande wa mwenzako hautaguswa.',
                { title: 'Futa kwangu?', okText: 'Futa', cancelText: 'Ghairi' });
            if (!ok) return;
            var hidden = Object.assign({}, data.deletedForUser || {});
            hidden[me] = true;
            await skh.updateDoc(ref, { deletedForUser: hidden, deletedAt: nowIso() });
            try { window.skhLifecycle && window.skhLifecycle.writeAudit('conversations', convId, 'soft_delete', {}); } catch (e) {}
            skhToast('Yameondolewa kwenye orodha yako.', 'success');
            if ((skh.chatCore || {}).convId === convId && typeof window.skhChatBackToList === 'function') window.skhChatBackToList();
            await loadInbox(); renderInbox();
        } catch (e) { console.warn('[chat-delete-me]', e && e.message); }
    };

    window.skhChatToggleArchive = async function (convId) {
        if (!convId || !skh.currentUser) return;
        var me = skh.currentUser.uid;
        try {
            var ref = skh.doc(skh.db, 'conversations', convId);
            var s = await skh.getDoc(ref);
            if (!s || !s.exists || !s.exists()) return;
            var data = s.data() || {};
            var archived = Object.assign({}, data.archived || {});
            var wasArchived = !!archived[me];
            if (archived[me]) delete archived[me]; else archived[me] = true;
            await skh.updateDoc(ref, { archived: archived });
            refreshChatFlags(convId);
            await loadInbox();
            renderInbox();
            if (typeof window.skhChatRenderSidePane === 'function') window.skhChatRenderSidePane();
            // Ikiwa tunaweka kumbukumbu kwenye mazungumzo yaliyofunguliwa,
            // rudi kwenye orodha (mobile) au hali ya uteuzi (desktop).
            if (!wasArchived && ((skh.chatCore || {}).convId === convId)) {
                if (typeof window.skhChatBackToList === 'function') window.skhChatBackToList();
            }
        } catch (e) { console.warn('[chat-archive]', e && e.message); }
    };

    // [MUTE 2026-09] Kimya (spec §28): arifa za conversation hii hazitumwi.
    window.skhChatToggleMute = async function (convId) {
        if (!convId || !skh.currentUser) return;
        var me = skh.currentUser.uid;
        try {
            var ref = skh.doc(skh.db, 'conversations', convId);
            var s = await skh.getDoc(ref);
            if (!s || !s.exists || !s.exists()) return;
            var data = s.data() || {};
            var muted = Object.assign({}, data.muted || {});
            if (muted[me]) delete muted[me]; else muted[me] = true;
            await skh.updateDoc(ref, { muted: muted });
            refreshChatFlags(convId);
            await loadInbox();
            renderInbox();
            if (typeof window.skhChatRenderSidePane === 'function') window.skhChatRenderSidePane();
        } catch (e) { console.warn('[chat-mute]', e && e.message); }
    };

    // [ARCHIVE/MUTE 2026-09] Menyu ya header ilingane na hali halisi.
    function refreshChatFlags(convId) { refreshChatFlagsMenu(convId); }

    // [DRAFT 2026-09] Rasimu (spec §12): huhifadhiwa per-conversation per-user.
    var draftTimer = null;
    window.skhChatSaveDraft = function (text) {
        var core = skh.chatCore || {};
        var me = myUid();
        if (!core.convId || !me) return;
        clearTimeout(draftTimer);
        var convId = core.convId;
        /* [CHAT DRAFT FIX 2026-12-11] (1) Field-path update ya drafts.<uid> yangu tu — hakuna getDoc kabla ya kila
           rasimu, wala kuandika upya map nzima (ambayo ingeweza kufuta rasimu ya mwenzangu au kukataliwa na rules).
           (2) Timer husoma thamani ya SASA ya uga: ujumbe ukitumwa ndani ya 600 ms, rasimu ya zamani haifufuki tena
           (awali ilifufuka na kurudi kwenye uga mazungumzo yakifunguliwa — hatari ya kutuma mara mbili). */
        draftTimer = setTimeout(function () {
            draftTimer = null;
            var live = skh.chatCore || {};
            if (live.convId !== convId || myUid() !== me) return;
            var inp = document.getElementById('chatInput');
            var t = String(inp ? inp.value : (text == null ? '' : text)).trim() ? String(inp ? inp.value : text) : '';
            if (live._draftSavedConv === convId && live._draftSaved === t) return;
            var patch = {};
            if (t) patch['drafts.' + me] = { text: t.slice(0, 2000), updatedAt: nowIso() };
            else if (typeof skh.deleteField === 'function') patch['drafts.' + me] = skh.deleteField();
            else return;
            live._draftSavedConv = convId;
            live._draftSaved = t;
            try {
                skh.updateDoc(skh.doc(skh.db, 'conversations', convId), patch).catch(function () { live._draftSaved = null; });
            } catch (e) { /* ignore */ }
        }, 600);
    };
    // Ujumbe umetumwa: rasimu imefutwa na send yenyewe (drafts.<uid> = deleteField) — zuia timer isiifufue.
    window.skhChatDraftSent = function () {
        clearTimeout(draftTimer);
        draftTimer = null;
        var core = skh.chatCore || {};
        core._draftSavedConv = core.convId;
        core._draftSaved = '';
    };

    // [REACTIONS 2026-12] Normalize legacy emoji->[uids] and secure direct-chat uid->[emoji] maps.
    // Direct Firestore rules can safely permit a user to update only their own top-level uid key.
    function reactionsForMessage(msg) {
        var legacy = msg && msg.reactions && typeof msg.reactions === 'object' ? msg.reactions : {};
        var byUser = msg && msg.reactionByUser && typeof msg.reactionByUser === 'object' ? msg.reactionByUser : null;
        if (!byUser) return legacy;
        var out = {};
        Object.keys(legacy).forEach(function (emoji) {
            var users = Array.isArray(legacy[emoji]) ? legacy[emoji] : [];
            out[emoji] = users.filter(function (who) { return !Object.prototype.hasOwnProperty.call(byUser, who); });
            if (!out[emoji].length) delete out[emoji];
        });
        Object.keys(byUser).forEach(function (who) {
            (Array.isArray(byUser[who]) ? byUser[who] : []).forEach(function (emoji) {
                if (!out[emoji]) out[emoji] = [];
                if (out[emoji].indexOf(who) < 0) out[emoji].push(who);
            });
        });
        return out;
    }

    // [REACTIONS 2026-09] Kipande cha reactions kwenye bubble (spec §4).
    function renderReactions(msg, me) {
        var r = reactionsForMessage(msg);
        var emojis = Object.keys(r);
        if (!emojis.length) return '';
        var html = '';
        emojis.forEach(function (emoji) {
            var uids = r[emoji] || [];
            var mine = uids.indexOf(me) !== -1;
            html += '<button type="button" class="ch-react-chip' + (mine ? ' on' : '') + '" onclick="event.stopPropagation();window.skhChatReactEmoji(\'' + esc(msg.id) + '\', \'' + esc(emoji) + '\')">' + emoji + '<span>' + uids.length + '</span></button>';
        });
        return '<div class="ch-reactions">' + html + '</div>';
    }

    // [REACTIONS 2026-09] Ongeza/ondoa emoji YAKO (map ya reactions kwenye msg).
    window.skhChatReactEmoji = async function (msgId, emoji) {
        if (!emoji) return;
        var m = await getMsg(msgId);
        if (!m) return;
        var me = myUid();
        var convId = (skh.chatCore || {}).convId;
        if (!convId) return;
        var byUser = Object.assign({}, m.reactionByUser || {});
        var mine = Array.isArray(byUser[me]) ? byUser[me].slice() : [];
        if (!Object.prototype.hasOwnProperty.call(byUser, me)) {
            Object.keys(m.reactions || {}).forEach(function (oldEmoji) {
                if (Array.isArray(m.reactions[oldEmoji]) && m.reactions[oldEmoji].indexOf(me) !== -1) mine.push(oldEmoji);
            });
        }
        var i = mine.indexOf(emoji);
        if (i === -1) mine.push(emoji); else mine.splice(i, 1);
        byUser[me] = mine; // keep an empty tombstone so the old legacy value is not resurrected in the UI.
        try {
            await skh.updateDoc(skh.doc(skh.db, 'conversations/' + convId + '/messages', msgId), { reactionByUser: byUser });
            var core = skh.chatCore;
            if (core) { (core.msgs || []).forEach(function (x) { if (x.id === msgId) x.reactionByUser = byUser; }); }
            if (typeof window.skhChatRenderStream === 'function') window.skhChatRenderStream();
        } catch (e) { alert('Imeshindwa: ' + (e && e.message)); }
        window.skhChatReactClose();
    };

    /* ---------- OVERRIDES (additive; legacy bado ipo) ---------- */
    if (typeof window.sendMessage === 'function') window._skhLegacySendMessage = window.sendMessage;
    if (typeof window.openChatList === 'function') window._skhLegacyOpenChatList = window.openChatList;

    /* [SEND-CLEAR 2026-12-25] "Maandishi yanapishana": the message bubble appeared in
       the chat stream while the words were STILL in the typing bar. Root cause:
       sendInternal renders the optimistic bubble (34-chat-core.js renderChatStream
       call inside the send path) before the network write, but the composer was
       only cleared AFTER `await sendInternal(...)` resolved — so on a slow link the
       same text was visible twice: in the bar and in the stream. The composer is
       now emptied the moment the user commits, and the text is put back only when
       nothing was sent and nothing was queued (so a failure never eats the words). */
    function clearComposerNow(input) {
        if (!input) return '';
        var snapshot = input.value;
        input.value = '';
        try { window.skhChatDraftSent?.(); } catch (e) {}
        try { window.skhChatTypingStop?.(); } catch (e) {}
        try { window.skhChatResizeInput?.(true); } catch (e) {}
        try { input.focus(); } catch (e) {}
        return snapshot;
    }
    function restoreComposerText(input, snapshot) {
        if (!input || !snapshot) return;
        if (input.value) return;   // the user already typed something new — never clobber it
        input.value = snapshot;
        try { window.skhChatResizeInput?.(true); } catch (e) {}
        try { input.focus(); } catch (e) {}
    }

    window.sendMessage = async function () {
        var input = document.getElementById('chatInput');
        if (!input) return;
        var text = input.value.trim();
        if (!text) return;
        var core = skh.chatCore || {};
        if (!core.convId || !core.partnerUid) {
            if (typeof window._skhLegacySendMessage === 'function') return window._skhLegacySendMessage();
            return;
        }

        // Edit mode hubadilisha ujumbe uleule; HAITENGENEZI message mpya.
        // Ownership inakaguliwa hapa na Firestore rules pia.
        if (core.editingMessage) {
            var editing = core.editingMessage;
            var live = await getMsg(editing.id);
            if (!live || live.senderId !== myUid() || (live.type || 'text') !== 'text' || live.deletedAt) {
                core.editingMessage = null;
                renderEditMode();
                if (typeof window.skhToast === 'function') window.skhToast(T('ch_edit_not_allowed', 'Ujumbe huu hauwezi kuhaririwa.'), 'error', 3200);
                return;
            }
            if (text === String(live.text || '').trim()) {
                core.editingMessage = null;
                input.value = '';
                renderEditMode();
                return;
            }
            var sendBtn = document.getElementById('chatSendBtn');
            if (sendBtn && sendBtn.disabled) return;
            if (sendBtn) { sendBtn.disabled = true; sendBtn.classList.add('is-busy'); }
            /* [SEND-CLEAR 2026-12-25] Same rule as a new message: the composer is
               emptied at commit time, not after the round-trip. */
            var editSnapshot = clearComposerNow(input);
            input.disabled = true;
            try {
                await skh.updateDoc(skh.doc(skh.db, 'conversations/' + core.convId + '/messages', editing.id), {
                    text: text,
                    editedAt: nowIso()
                });
                (core.msgs || []).forEach(function (m) {
                    if (m.id === editing.id) { m.text = text; m.editedAt = nowIso(); }
                });
                core.editingMessage = null;
                input.value = '';
                renderEditMode();
                renderChatStream();
                if (typeof window.skhToast === 'function') window.skhToast(T('ch_edited_ok', 'Ujumbe umehaririwa.'), 'success', 2200);
            } catch (eEdit) {
                restoreComposerText(input, editSnapshot);
                if (typeof window.skhToast === 'function') window.skhToast(T('ch_edit_fail', 'Imeshindwa kuhariri. Jaribu tena.'), 'error', 3500);
            } finally {
                input.disabled = false;
                if (sendBtn) { sendBtn.disabled = false; sendBtn.classList.remove('is-busy'); }
                if (input) input.focus();
            }
            return;
        }
        /* [SEND-FIX 2026-09-21] Kutuma kusinyamaze kimya — kila kushindwa
           kuna ujumbe kwa mtumiaji, na bubble nyekundu ya kujaribu tena. */
        /* [OUTBOX 2026-12-25] Kila ujumbe wa mtumiaji unapata ID THABITI kabla ya
           kuandikwa. sendInternal ilikuwa tayari na `opts.docId` (setDoc), hivyo
           kutuma upya hakuwezi kuzaa nakala ya pili — hata kama write ya kwanza
           ilifanikiwa na jibu lake likapotea njiani. */
        var outboxId = null;
        var queued = false;
        try { if (window.skhChatOutbox) outboxId = window.skhChatOutbox.stableId(); } catch (eOb) {}
        var sendOpts = { conversationId: core.convId, partnerUid: core.partnerUid, replyToId: (core.replyTo && core.replyTo.id) || null };
        if (outboxId) sendOpts.docId = outboxId;
        /* Composer is emptied here — BEFORE the optimistic bubble is rendered. */
        var sentSnapshot = clearComposerNow(input);
        var res = null;
        try {
            res = await sendInternal(text, sendOpts);
        } catch (eSend) {
            res = { ok: false, error: 'exception' };
        }
        /* Write iliyoshindwa kwa mtandao: hifadhi kwenye outbox ya kudumu ili
           ujumbe usipoteze app ikifungwa, na utumwe mtandao unaporudi. */
        try {
            if (!res.ok && window.skhChatOutbox && window.skhChatOutbox.shouldQueue(res)) {
                queued = window.skhChatOutbox.enqueue({
                    id: outboxId, convId: core.convId, partnerUid: core.partnerUid,
                    text: text, replyToId: sendOpts.replyToId, error: res.code || res.error
                });
            }
        } catch (eQ) { queued = false; }
        if (res.ok) {
            // Already cleared at commit time; keep it empty and drop the draft.
            input.value = '';
            window.skhChatDraftSent?.();
            core.replyTo = null;
            renderReplyChip();
        } else if (res.error === 'blocked') {
            restoreComposerText(input, sentSnapshot);
            alert(T('ch_blocked', 'Huwezi kutumia ujumbe — umefungiwa au umemfunga mtu huyu.'));
        } else if (res.error === 'no_partner' && typeof window._skhLegacySendMessage === 'function') {
            window._skhLegacySendMessage();
        } else if (queued) {
            // Ukweli: bado HAijatumwa. Imehifadhiwa na itatumwa yenyewe.
            try { skhToast(T('ch_send_queued', 'Hakuna mtandao. Ujumbe umehifadhiwa na utatumwa mtandao ukirudi.'), 'info', 4200); } catch (eT2) {}
        } else if (res.error !== 'rate_limited' && res.error !== 'duplicate') {
            restoreComposerText(input, sentSnapshot);
            try { skhToast(T('ch_send_fail', 'Imeshindwa kutuma. Angalia mtandao kisha jaribu tena.'), 'error', 3500); } catch (eT2) {}
        }
        /* Rate-limited / duplicate: nothing was written, so give the words back too. */
        if (res.error === 'rate_limited' || res.error === 'duplicate') restoreComposerText(input, sentSnapshot);
    };

    window.openChatList = function () { window.skhChatOpenInbox(); };

    window.openChatWithUser = function (uid, displayName) {
        if (!skh.requireAuth()) return;
        if (!uid) { alert(T('ch_unknown_person', 'Hatujui mtu huyu bado.')); return; }
        skh.currentChatUid = uid;
        skh.chatPartner = displayName || '';
        // [CTX-LEAK FIX] Futa TELE zote za context — DM safi haina tangazo.
        skh.activeChatProduct = null;
        skh.activeChatService = null;
        skh.activeChatTransport = null;
        window.skhChatOpen(uid, displayName || '', {});
    };

    window.resumeChat = function (uid, email, name) {
        skh.currentChatUid = uid || '';
        skh.currentChatEmail = email || '';
        skh.chatPartner = name || 'Mawasiliano';
        // [CTX-LEAK FIX] Futa TELE zote za context — resume safi haina tangazo.
        skh.activeChatProduct = null;
        skh.activeChatService = null;
        skh.activeChatTransport = null;
        if (typeof window.skhRenderAttachedProduct === 'function') window.skhRenderAttachedProduct();
        window.skhChatOpen(uid || '', name || '', { email: email || '' });
    };

    window.startChat = function (openOpts) {
        if (!skh.requireAuth() || !skh.currentOpenProduct) return;
        openOpts = openOpts || {};
        var p = skh.currentOpenProduct || {};
        var myId = myUid();
        
        // [PHASE 5 FIX] Pata sellerUid kutoka kwenye fields zote
        var sellerUid = p.sellerId || p.userId || p.sellerUid || p.ownerUid || p.ownerId || p.providerId || p.driverId || null;
        
        if (!sellerUid || sellerUid === 'undefined' || sellerUid === 'null') {
            alert('Muuzaji huyu bado hana taarifa za mawasiliano kwenye tangazo hili.');
            return;
        }
        if (sellerUid === myId) {
            alert(T('pr_chat_self', 'Huwezi kujitumia meseji kwenye tangazo lako mwenyewe.'));
            return;
        }

        var sellerName = p.sellerName || p.ownerName || p.storeName || p.shopName || p.businessName || p.fullName || p.displayName || p.company || 'Mawasiliano';
        var sellerEmail = p.sellerEmail || p.userEmail || p.email || '';

        skh.currentChatUid = sellerUid;
        skh.currentChatEmail = sellerEmail;
        skh.chatPartner = sellerName;

        var pCol = String(p.collectionName || p.itemCollection || skh.currentFeedCollection || 'products').toLowerCase();
        var requestedKind = String(openOpts.commerceKind || '').toLowerCase();
        var commerceKind = requestedKind === 'service' || requestedKind === 'transport' || requestedKind === 'product'
            ? requestedKind
            : (pCol === 'services' ? 'service'
                : ((pCol === 'drivers' || pCol === 'ride_requests' || pCol === 'transport_profiles') ? 'transport' : 'product'));
        skh.activeChatProduct = null;
        skh.activeChatService = null;
        skh.activeChatTransport = null;
        var greetRef = 'tangazo hili';
        if (commerceKind === 'transport') {
            skh.activeChatTransport = Object.assign({}, p, { collectionName: pCol, sellerId: sellerUid, sellerName: sellerName });
            greetRef = 'tangazo lenu la usafiri';
        } else if (commerceKind === 'service') {
            skh.activeChatService = Object.assign({}, p, { collectionName: 'services', sellerId: sellerUid, sellerName: sellerName });
            greetRef = 'huduma yenu';
        } else {
            skh.activeChatProduct = Object.assign({}, p, { collectionName: pCol || 'products', sellerId: sellerUid, sellerName: sellerName });
            greetRef = 'bidhaa hii';
        }
        var input = document.getElementById('chatInput');
        if (input) {
            input.value = openOpts.prefill === false ? '' : 'Habari, nimevutiwa na ' + greetRef + ': ' + (p.title || '');
            window.skhChatResizeInput?.();
        }

        return window.skhChatOpen(sellerUid, sellerName, {
            ctx: 'p_' + p.id, type: 'direct', email: sellerEmail,
            commerceKind: commerceKind, commerceId: p.id || null
        });
    };

    /* ---------- Kadi za kushiriki (share) — Phase 4 ---------- */
    window.skhChatShareProduct = async function (product) {
        if (!product || !product.id) return;
        var partner = (skh.chatCore || {}).partnerUid || skh.currentChatUid;
        if (!partner) { alert(T('ch_open_first', 'Fungua chat kwanza.')); return; }
        var snap = {
            title: product.title || product.itemTitle || 'Bidhaa',
            price: product.price != null ? product.price : null,
            image: product.image || (product.images && product.images[0]) || product.photo || '',
            sellerId: product.userId || null,
            sellerName: product.ownerName || ''
        };
        await sendInternal('', {
            conversationId: (skh.chatCore || {}).convId, partnerUid: partner, type: 'product',
            product: { ref: { id: product.id, collection: product.collectionName || skh.currentFeedCollection || 'products' }, snapshot: snap }
        });
    };

    // [COMMERCE 2026-09] Shirikisha HUDUMA kwenye chat (spec §6, §14).
    window.skhChatShareService = async function (service) {
        if (!service || !service.id) return;
        var partner = (skh.chatCore || {}).partnerUid || skh.currentChatUid;
        if (!partner) { alert(T('ch_open_first', 'Fungua chat kwanza.')); return; }
        var snap = {
            title: service.title || service.serviceName || service.itemTitle || 'Huduma',
            price: service.price != null ? service.price : null,
            image: service.image || (service.images && service.images[0]) || service.photo || '',
            scope: service.scope || service.description || '',
            sellerId: service.userId || service.providerId || null,
            sellerName: service.ownerName || ''
        };
        await sendInternal('', {
            conversationId: (skh.chatCore || {}).convId, partnerUid: partner, type: 'service',
            service: { ref: { id: service.id, collection: service.collectionName || 'services' }, snapshot: snap }
        });
    };

    // [COMMERCE 2026-09] Shirikisha USAFIRI (ride request) kwenye chat (spec §10).
    window.skhChatShareTransport = async function (transport) {
        if (!transport || !transport.id) return;
        var partner = (skh.chatCore || {}).partnerUid || skh.currentChatUid;
        if (!partner) { alert(T('ch_open_first', 'Fungua chat kwanza.')); return; }
        var snap = {
            title: transport.title || transport.cargoName || 'Usafiri',
            price: transport.price != null ? transport.price : (transport.fare != null ? transport.fare : null),
            route: transport.route || { from: transport.fromLocation || '', to: transport.toLocation || '' },
            fromLocation: transport.fromLocation || '',
            toLocation: transport.toLocation || '',
            packageDescription: transport.packageDescription || transport.cargoName || '',
            providerId: transport.providerId || transport.driverId || null,
            providerName: transport.driverName || ''
        };
        await sendInternal('', {
            conversationId: (skh.chatCore || {}).convId, partnerUid: partner, type: 'transport',
            transport: { ref: { id: transport.id, collection: 'ride_requests' }, snapshot: snap }
        });
    };

    window.skhChatShareOrder = async function (orderId) {
        if (!orderId) return;
        var partner = (skh.chatCore || {}).partnerUid || skh.currentChatUid;
        if (!partner) { alert(T('ch_open_first', 'Fungua chat kwanza.')); return; }
        var snap = {};
        try {
            var s = await skh.getDoc(skh.doc(skh.db, 'orders', orderId));
            if (s && s.exists && s.exists()) {
                var o = s.data();
                snap = { orderId: o.orderId || orderId, itemsSummary: o.itemsSummary || o.productTitle || '', paymentStatus: o.paymentStatus, deliveryStatus: o.deliveryStatus || o.status };
            } else snap = { orderId: orderId };
        } catch (e) { snap = { orderId: orderId }; }
        await sendInternal('', { conversationId: (skh.chatCore || {}).convId, partnerUid: partner, type: 'order', order: { orderId: orderId, snapshot: snap } });
    };

    window.skhChatShareDelivery = async function (deliveryId) {
        if (!deliveryId) return;
        var partner = (skh.chatCore || {}).partnerUid || skh.currentChatUid;
        if (!partner) { alert(T('ch_open_first', 'Fungua chat kwanza.')); return; }
        var snap = {};
        try {
            var s = await skh.getDoc(skh.doc(skh.db, 'ride_requests', deliveryId));
            if (s && s.exists && s.exists()) {
                var r = s.data();
                snap = { cargoName: r.cargoName || '', status: r.status, currentCustodianName: r.currentCustodianName || r.driverName || '', toLocation: r.toLocation || '' };
            } else snap = { cargoName: '' };
        } catch (e) { snap = { cargoName: '' }; }
        await sendInternal('', { conversationId: (skh.chatCore || {}).convId, partnerUid: partner, type: 'delivery', delivery: { deliveryId: deliveryId, snapshot: snap } });
    };

    /* ============================================================
       [CHAT UI v1.0 2026-09] Menyu ya + (composer) + menyu ya ujumbe.
       Spec §15 (composer) na §16 (message actions). Hakuna ukuta wa vitufe:
       chaguzi zinaonekana tu baada ya kubonyeza + au long-press/right-click.
       ============================================================ */
    // Camera / Gallery / Document → dirisha la faili (native picker).
    window.skhChatPickMedia = function (kind) {
        var inp = document.getElementById('chatFileInput');
        if (!inp) return;
        try { inp.removeAttribute('capture'); } catch (e) {}
        if (kind === 'camera') { inp.setAttribute('capture', 'environment'); inp.setAttribute('accept', 'image/*,video/*'); }
        else if (kind === 'gallery') { inp.setAttribute('accept', 'image/*,video/*'); }
        else if (kind === 'document') { inp.setAttribute('accept', '.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,image/*'); }
        window.skhChatPopClose?.();
        inp.click();
    };

    // Location → geolocation (au andika jina la mahali).
    window.skhChatAttachLocation = async function () {
        window.skhChatPopClose?.();
        var core = skh.chatCore || {};
        if (!core.convId || !core.partnerUid) { alert(T('ch_open_first', 'Fungua chat kwanza.')); return; }
        var sendLoc = function (loc) {
            sendInternal('', { conversationId: core.convId, partnerUid: core.partnerUid, type: 'location', location: loc });
        };
        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(function (pos) {
                sendLoc({ name: T('ch_my_location', 'Mahali pangu'), lat: pos.coords.latitude, lng: pos.coords.longitude });
            }, async function () {
                var v = await skhPrompt(T('ch_loc_name', 'Andika jina la mahali (mf. Kariakoo):'), '');
                if (v) sendLoc({ name: v.trim() });
            }, { timeout: 8000 });
        } else {
            var v2 = await skhPrompt(T('ch_loc_name', 'Andika jina la mahali (mf. Kariakoo):'), '');
            if (v2) sendLoc({ name: v2.trim() });
        }
    };

    // Product → orodha ya bidhaa zako (muuzaji) kushiriki kwenye chat.
    window.skhChatAttachProduct = async function () {
        window.skhChatPopClose?.();
        var host = document.getElementById('chatAttachProductList');
        var modal = document.getElementById('chatAttachProductModal');
        if (!host || !modal) { alert(T('ch_open_first', 'Fungua chat kwanza.')); return; }
        modal.style.display = 'flex';
        host.innerHTML = '<p style="color:#64748b;font-size:12px;text-align:center;padding:16px;">' + T('ch_loading', 'Inapakia...') + '</p>';
        var me = myUid();
        var rows = [];
        try {
            /* [IDENTITY-RECOVERY] Bidhaa za muuzaji huyu — canonical + legacy (sellerId/ownerId). */
            var ownedAttach = await skh.getOwnedDocs('products', me, { legacyFields: ['sellerId', 'ownerId'], pageSize: 30, maxPages: 1, legacyLimit: 30 });
            if (!ownedAttach.failed) ownedAttach.items.forEach(function (it) { rows.push({ id: it.id, title: it.title || it.itemTitle || 'Bidhaa', price: it.price, image: it.image || (it.images && it.images[0]) || '' }); });
        } catch (e) { /* ignore */ }
        if (!rows.length) {
            host.innerHTML = '<p style="color:#64748b;font-size:12px;text-align:center;padding:16px;">' + T('ch_no_products', 'Huna bidhaa bado. Ongeza bidhaa kwenye duka lako.') + '</p>';
            return;
        }
        host.innerHTML = rows.map(function (it) {
            var img = it.image ? '<img src="' + esc(it.image) + '" alt="">' : '<span class="ch-attach-ph">' + (window.skhNavIcon?window.skhNavIcon('cart',14):'') + '️</span>';
            var price = it.price != null ? '<b>TSh ' + Number(it.price).toLocaleString() + '</b>' : '';
            return '<button type="button" class="ch-attach-row" onclick="window.skhChatShareProduct({id:\'' + jsEsc(it.id) + '\',title:\'' + jsEsc(it.title) + '\',price:' + (it.price == null ? 'null' : JSON.stringify(it.price)) + ',image:\'' + jsEsc(it.image) + '\'});document.getElementById(\'chatAttachProductModal\').style.display=\'none\';">'
                + img + '<span class="ch-attach-t"><b>' + esc(it.title) + '</b>' + price + '</span><span class="ch-attach-send"></span></button>';
        }).join('');
    };

    // Order → orodha ya oda zako (mnunuzi) kushiriki kwenye chat.
    window.skhChatAttachOrder = async function () {
        window.skhChatPopClose?.();
        var host = document.getElementById('chatAttachOrderList');
        var modal = document.getElementById('chatAttachOrderModal');
        if (!host || !modal) { alert(T('ch_open_first', 'Fungua chat kwanza.')); return; }
        modal.style.display = 'flex';
        host.innerHTML = '<p style="color:#64748b;font-size:12px;text-align:center;padding:16px;">' + T('ch_loading', 'Inapakia...') + '</p>';
        var me = myUid();
        var rows = [];
        try {
            var q = skh.query(skh.collection(skh.db, 'orders'), skh.where('buyerId', '==', me), skh.limit(30));
            var snap = await skh.getDocs(q);
            if (snap && snap.forEach) snap.forEach(function (d) { var it = d.data(); rows.push({ id: d.id, orderId: it.orderId || d.id, summary: it.itemsSummary || it.productTitle || '', pay: it.paymentStatus || 'pending', del: it.deliveryStatus || it.status || '' }); });
        } catch (e) { /* ignore */ }
        if (!rows.length) {
            host.innerHTML = '<p style="color:#64748b;font-size:12px;text-align:center;padding:16px;">' + T('ch_no_orders', 'Huna oda bado za kushiriki.') + '</p>';
            return;
        }
        host.innerHTML = rows.map(function (it) {
            var pay = it.pay === 'paid' ? '🟢 Imelipwa' : '🟡 Malipo yanasubiri';
            return '<button type="button" class="ch-attach-row" onclick="window.skhChatShareOrder(\'' + jsEsc(it.id) + '\');document.getElementById(\'chatAttachOrderModal\').style.display=\'none\';">'
                + '<span class="ch-attach-ph">' + (window.skhNavIcon?window.skhNavIcon('package',14):'') + '</span>'
                + '<span class="ch-attach-t"><b>Oda #' + esc(String(it.orderId || '')) + '</b><span>' + esc(it.summary || '') + ' · ' + pay + '</span></span>'
                + '<span class="ch-attach-send"></span></button>';
        }).join('');
    };

    /* ==========================================================================
       [ACTION SHEET 2026-11] Menyu MOJA ya vitendo vya ujumbe (reusable):
       swipe-kushoto · long-press · right-click · kitufe ⋯ · keyboard.
       Inategemea aina ya ujumbe na RUHUSA; handler zote ni zile zilizopo
       (hakuna logic ya pili ya kutuma/kuhariri/kufuta).
       ========================================================================== */
    /* Ikoni za sheet (SVG safi — hazitegemei icon-font) */
    var SHEET_ICONS = {
        reply: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12H9"/>',
        copy: '<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M6 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1"/>',
        forward: '<path d="m15 17 5-5-5-5"/><path d="M4 18v-2a4 4 0 0 1 4-4h12"/>',
        save: '<path d="M6 4h12v16l-6-4-6 4z"/>',
        share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>',
        edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
        trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/>',
        report: '<path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
        open: '<path d="M14 3h7v7"/><path d="M21 3l-9 9"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/>',
        download: '<path d="M12 3v12"/><path d="m7 11 5 5 5-5"/><path d="M4 21h16"/>',
        play: '<circle cx="12" cy="12" r="9"/><path d="m10 8.5 6 3.5-6 3.5z"/>',
        image: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="m4 17 5-5 4 4 3-2 4 3"/>',
        cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="17" cy="20" r="1.5"/><path d="M3 4h2l2.5 11h11l2-8H6"/>',
        package: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5"/><path d="M12 13v8"/>',
        tag: '<path d="M20.6 13.4 12 22l-9-9 8.6-8.6a2 2 0 0 1 1.4-.6H20a2 2 0 0 1 2 2v6.2a2 2 0 0 1-.6 1.4z"/><circle cx="17" cy="7" r="1.2"/>'
    };
    function sheetIconSvg(name) {
        var d = SHEET_ICONS[name] || SHEET_ICONS.open;
        return '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
    }
    window.skhSheetIcon = sheetIconSvg;

    function sheetHost() {
        var host = document.getElementById('skhMsgSheet');
        if (host) return host;
        host = document.createElement('div');
        host.id = 'skhMsgSheet';
        host.className = 'skh-sheet';
        host.setAttribute('role', 'dialog');
        host.setAttribute('aria-modal', 'true');
        host.setAttribute('aria-label', T('ch_msg_actions', 'Vitendo vya ujumbe'));
        host.hidden = true;
        host.innerHTML = '<div class="skh-sheet-bg" onclick="window.skhChatActionsOverlayClose()"></div>'
            + '<div class="skh-sheet-card" role="document">'
            +   '<div class="skh-sheet-grip" aria-hidden="true"></div>'
            +   '<div class="skh-sheet-head"><b id="skhSheetTitle"></b><button type="button" class="skh-sheet-x" onclick="window.skhChatActionsClose()" aria-label="Funga">&times;</button></div>'
            +   '<div class="skh-sheet-prev" id="skhSheetPrev"></div>'
            +   '<div class="skh-sheet-react" id="skhSheetReact"></div>'
            +   '<div class="skh-sheet-list" id="skhSheetList" role="menu"></div>'
            + '</div>';
        document.body.appendChild(host);
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') window.skhChatActionsClose();
        });
        return host;
    }
    /* Guard: baada ya long-press/swipe, klick ya kizazi (synthetic click)
       huangukia overlay na kufunga sheet mara moja. Tunapuuza kwa 400ms. */
    window.skhChatActionsOverlayClose = function () {
        if (Date.now() - (window.__skhSheetOpenedAt || 0) < 400) return;
        window.skhChatActionsClose();
    };
    window.skhChatActionsClose = function () {
        var host = document.getElementById('skhMsgSheet');
        if (!host) return;
        host.classList.remove('is-open');
        setTimeout(function () { if (host && !host.classList.contains('is-open')) host.hidden = true; }, 160);
        window.__skhSheetMsgId = null;
    };

    function mediaUrlOf(m) {
        return (m && (m.mediaReference || (m.mediaMeta && m.mediaMeta.url) || '')) || '';
    }
    function actionDefsFor(msg, isMe) {
        var t = msg.type || 'text';
        var acts = [];
        var url = mediaUrlOf(msg);
        var mid = msg.id;
        var add = function (id, label, icon, run, danger) { acts.push({ id: id, label: label, icon: icon, run: run, danger: !!danger }); };
        var call = function (name) {
            var args = Array.prototype.slice.call(arguments, 1);
            return function () { try { if (typeof window[name] === 'function') window[name].apply(null, args); } catch (e) {} };
        };
        var openUrl = function (u) { return function () { try { window.open(u, '_blank', 'noopener'); } catch (e) {} }; };
        var msgEl = function () { return document.querySelector('[data-msgid="' + (window.CSS && CSS.escape ? CSS.escape(mid) : mid) + '"]'); };

        // ---- Kufungua/kupakua kulingana na aina ----
        if (t === 'image' && url) add('open', T('ch_open_image', 'Fungua picha'), 'image', openUrl(url));
        if (t === 'video' && url) add('play', T('ch_play_video', 'Cheza video'), 'play', openUrl(url));
        if (t === 'audio' && url) add('play', T('ch_play_audio', 'Cheza / simamisha'), 'play', function () {
            var a = (msgEl() || document).querySelector('audio');
            if (!a) { try { window.open(url, '_blank'); } catch (e) {} return; }
            try { if (a.paused) a.play(); else a.pause(); } catch (e2) {}
        });
        if (t === 'file' && url) add('open', T('ch_open_file', 'Fungua faili'), 'download', openUrl(url));
        if (url && (t === 'image' || t === 'video' || t === 'file')) {
            add('download', T('ch_download_file', 'Pakua'), 'download', function () {
                try {
                    var a = document.createElement('a');
                    a.href = url; a.download = (msg.mediaMeta && msg.mediaMeta.name) || ''; a.rel = 'noopener';
                    document.body.appendChild(a); a.click(); a.remove();
                } catch (e) {}
            });
        }
        // ---- Bidhaa ----
        if (t === 'product' || msg.productRef || msg.productId) {
            var pid = (msg.productRef && (msg.productRef.id || msg.productRef.productId)) || msg.productId || (msg.productSnapshot && msg.productSnapshot.id) || '';
            var sellerUid = (msg.productRef && msg.productRef.sellerId) || (msg.productSnapshot && msg.productSnapshot.sellerId) || msg.senderId || '';
            if (pid) add('product', T('ch_open_product', 'Fungua bidhaa'), 'cart',
                function () { if (typeof window.skhOpenChatProduct === 'function') window.skhOpenChatProduct(pid, 'products', sellerUid); });
            if (pid) add('share_product', T('ch_share_product', 'Shiriki bidhaa'), 'tag',
                function () { if (typeof window.skhChatShareProduct === 'function') window.skhChatShareProduct({ id: pid, title: (msg.productSnapshot && msg.productSnapshot.title) || '' }); });
        }
        // ---- Oda ----
        if (t === 'order' || msg.orderRef || msg.orderSnapshot) {
            add('order', T('ch_open_order', 'Fungua oda'), 'package', call('skhChatViewOrder'));
            add('track', T('ch_track_order', 'Fuatilia oda'), 'package', call('skhChatTrackOrder'));
        }
        // ---- Majadiliano / ofa ----
        if (t === 'negotiation' || t === 'offer' || msg.negotiationId) {
            var negoId = msg.negotiationId || (msg.negotiationSnapshot && msg.negotiationSnapshot.negotiationId) || '';
            add('nego', T('ch_nego_history', 'Historia ya majadiliano'), 'tag',
                function () { if (typeof window.skhNegoHistory === 'function') window.skhNegoHistory(negoId); });
            if (negoId) add('counter', T('ch_counter', 'Toa ofa mpya'), 'tag',
                function () { if (typeof window.skhNegoOpenCounter === 'function') window.skhNegoOpenCounter({ negotiationId: negoId }); });
        }
        // ---- Vitendo vya jumla ----
        if (!msg.deletedAt) {
            add('reply', T('ch_reply', 'Jibu'), 'reply', call('skhChatReply', mid));
            if (t === 'text' || String(msg.text || '').trim()) add('copy', T('ch_copy', 'Nakili'), 'copy', call('skhChatCopy', mid));
            add('forward', T('ch_forward', 'Sambaza'), 'forward', call('skhChatForward', mid));
            add('save', T('ch_save', 'Hifadhi'), 'save', call('skhChatSave', mid));
            add('share', T('ch_share', 'Shiriki'), 'share', call('skhChatShareMsg', mid));
        }
        if (isMe && !msg.deletedAt) {
            if (t === 'text' && String(msg.text || '').trim()) add('edit', T('ch_edit', 'Hariri'), 'edit', call('skhChatEdit', mid));
            add('delete', T('ch_delete', 'Futa'), 'trash', call('skhChatDelete', mid), true);
        }
        if (!isMe && !msg.deletedAt) add('report', T('ch_report', 'Ripoti'), 'report', call('skhChatReportMsg', mid), true);
        return acts;
    }

    /* API ya jumla ya sheet: { title, preview, typeTag, reactions:[emoji…],
       actions:[{id,label,icon,fn,danger}] } — inatumika kwa direct NA vikundi. */
    window.skhSheetOpen = function (cfg) {
        cfg = cfg || {};
        var host = sheetHost();
        window.__skhSheetMsgId = cfg.msgId || null;
        var title = host.querySelector('#skhSheetTitle');
        var prev = host.querySelector('#skhSheetPrev');
        var list = host.querySelector('#skhSheetList');
        var react = host.querySelector('#skhSheetReact');
        if (title) title.textContent = cfg.title || '';
        if (prev) {
            prev.innerHTML = (cfg.typeTag ? '<span class="skh-sheet-tag">' + esc(cfg.typeTag) + '</span>' : '')
                + '<span>' + esc(cfg.preview || '') + '</span>';
        }
        if (react) {
            var rs = cfg.reactions || [];
            react.innerHTML = rs.length ? rs.map(function (em) {
                return '<button type="button" data-emoji="' + esc(em) + '" aria-label="' + esc(em) + '">' + em + '</button>';
            }).join('') : '';
            Array.prototype.forEach.call(react.querySelectorAll('button'), function (b) {
                b.onclick = function () {
                    window.skhChatActionsClose();
                    if (typeof cfg.onReact === 'function') cfg.onReact(b.getAttribute('data-emoji'));
                };
            });
        }
        var acts = cfg.actions || [];
        if (list) {
            if (!acts.length) {
                list.innerHTML = '<div class="skh-sheet-empty">' + esc(T('ch_no_actions', 'Hakuna vitendo vinavyopatikana kwa ujumbe huu.')) + '</div>';
            } else {
                list.innerHTML = acts.map(function (a) {
                    return '<button type="button" role="menuitem" class="skh-sheet-item' + (a.danger ? ' is-danger' : '') + '" data-act="' + esc(a.id) + '">'
                        + '<span class="skh-sheet-ic">' + sheetIconSvg(a.icon || 'open') + '</span>'
                        + '<span>' + esc(a.label) + '</span></button>';
                }).join('');
                Array.prototype.forEach.call(list.querySelectorAll('button'), function (b, i) {
                    b.onclick = function () {
                        window.skhChatActionsClose();
                        var a = acts[i];
                        if (a && typeof a.run === 'function') { try { a.run(); } catch (e) {} }
                    };
                });
            }
        }
        host.hidden = false;
        window.__skhSheetOpenedAt = Date.now();
        requestAnimationFrame(function () { host.classList.add('is-open'); });
        var first = list ? list.querySelector('button') : null;
        if (first) { try { first.focus({ preventScroll: true }); } catch (e) {} }
    };

    window.skhChatActions = async function (msgId) {
        var msg = await getMsg(msgId);
        if (!msg) return;
        var isMe = msg.senderId === myUid();
        var typeTag = ({ image: T('ch_photo', 'Picha'), video: T('ch_video', 'Video'), audio: T('ch_voice', 'Sauti'), file: T('ch_file', 'Faili'), product: T('card_product_def', 'Bidhaa'), order: T('ch_order_card', 'Oda'), negotiation: T('ch_nego_card', 'Majadiliano') })[msg.type] || '';
        window.skhSheetOpen({
            msgId: msgId,
            title: isMe ? T('ch_you', 'Wewe') : (msg.senderName || (skh.chatCore || {}).partnerName || T('ch_partner', 'Mteja')),
            preview: truncate(quotePreviewText(msg) || '', 110),
            typeTag: typeTag,
            reactions: msg.deletedAt ? [] : ['👍', '❤️', '😂', '😮', '😢', '🙏'],
            onReact: function (em) { window.skhChatReactEmoji(msgId, em); },
            actions: actionDefsFor(msg, isMe)
        });
    };

    // Shiriki ujumbe: Web Share API ikiwepo, la sivyo kunakili kiungo/maudhui.
    window.skhChatShareMsg = async function (msgId) {
        var m = await getMsg(msgId);
        if (!m) return;
        var text = m.text || quotePreviewText(m) || '';
        var url = mediaUrlOf(m) || location.origin + location.pathname + '#chat';
        try {
            if (navigator.share) {
                await navigator.share({ title: 'SokoHai', text: text, url: url });
                return;
            }
        } catch (e) {
            // Cancellation is not consent to copy a private message or attachment URL.
            if (e?.name !== 'AbortError' && typeof window.skhToast === 'function') {
                window.skhToast(T('ch_share_fail', 'Imeshindwa kushiriki'), 'error', 2400);
            }
            return;
        }
        try {
            await navigator.clipboard.writeText(text ? (text + ' ' + url) : url);
            if (typeof window.skhToast === 'function') window.skhToast(T('ch_copied', 'Imenakiliwa'), 'success', 2000);
        } catch (e2) {
            if (typeof window.skhToast === 'function') window.skhToast(T('ch_share_fail', 'Imeshindwa kushiriki'), 'error', 2400);
        }
    };

    // ---------- Menyu ya ujumbe (long-press / right-click / ⋯) ----------
    window.skhChatMsgMenuClose = function () {
        var m = document.getElementById('chMsgMenu');
        if (m) m.style.display = 'none';
    };

    window.skhChatMsgMenu = async function (msgId, ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        window.skhChatMsgMenuClose();
        // [ACTION SHEET 2026-11] Menyu moja tu: long-press/right-click/⋯ zote
        // zinafungua sheet ile ile (ina aina-ya-ujumbe + ruhusa).
        if (typeof window.skhChatActions === 'function') {
            try { await window.skhChatActions(msgId); return; } catch (eSheet) {}
        }
        var msg = await getMsg(msgId);
        if (!msg) return;
        var isMe = msg.senderId === myUid();
        var deleted = !!msg.deletedAt;
        var core = skh.chatCore || {};
        var menu = document.getElementById('chMsgMenu');
        if (!menu) return;
        var html = '';
        function item(icon, label, fn) { return '<button type="button" onclick="' + fn + '">' + icon + ' ' + label + '</button>'; }
        if (!deleted) {
            html += item('↩', T('ch_reply', 'Jibu'), "window.skhChatMsgMenuClose();window.skhChatReply('" + esc(msgId) + "')");
            html += item('😀', T('ch_react', 'React'), "window.skhChatMsgMenuClose();window.skhChatReact('" + esc(msgId) + "')");
            html += item('⧉', T('ch_copy', 'Nakili'), "window.skhChatMsgMenuClose();window.skhChatCopy('" + esc(msgId) + "')");
            html += item('', T('ch_forward', 'Sambaza'), "window.skhChatMsgMenuClose();window.skhChatForward('" + esc(msgId) + "')");
            html += item('🔖', T('ch_save', 'Hifadhi'), "window.skhChatMsgMenuClose();window.skhChatSave('" + esc(msgId) + "')");
        }
        if (isMe && !deleted) {
            if ((msg.type || 'text') === 'text' && String(msg.text || '').trim()) {
                html += item('✏️', T('ch_edit', 'Hariri'), "window.skhChatMsgMenuClose();window.skhChatEdit('" + esc(msgId) + "')");
            }
            html += item('' + (window.skhNavIcon?window.skhNavIcon('trash',14):'') + '', T('ch_delete', 'Futa'), "window.skhChatMsgMenuClose();window.skhChatDelete('" + esc(msgId) + "')");
        }
        if (!isMe && !deleted) html += item('' + (window.skhNavIcon?window.skhNavIcon('alert',14):'') + '️', T('ch_report', 'Ripoti'), "window.skhChatMsgMenuClose();window.skhChatReportMsg('" + esc(msgId) + "')");
        if (!html) { window.skhChatMsgMenuClose(); return; }
        menu.innerHTML = html;
        menu.style.display = 'flex';
        // Eneo la menyu: karibu na kishale (desktop) au katikati (mobile).
        var x = 16, y = 16;
        if (ev && ev.clientX) { x = ev.clientX; y = ev.clientY; }
        else {
            var el = document.querySelector('.ch-msg[data-msgid="' + esc(msgId) + '"]');
            if (el && el.getBoundingClientRect) { var r = el.getBoundingClientRect(); x = r.left; y = r.top; }
        }
        var vw = (typeof window.innerWidth === 'number') ? window.innerWidth : 360;
        var vh = (typeof window.innerHeight === 'number') ? window.innerHeight : 640;
        menu.style.left = Math.min(Math.max(8, x), Math.max(8, vw - 220)) + 'px';
        menu.style.top = Math.min(Math.max(8, y), Math.max(8, vh - 260)) + 'px';
        setTimeout(function () { document.addEventListener('click', window.skhChatMsgMenuClose); }, 0);
    };

    // [REACTIONS 2026-09] React: fungua picker halisi ya emoji (spec §4) —
    // sio prompt. Kwenye vifaa bila #chEmojiMenu, rudi kwenye prompt rahisi.
    window.skhChatReact = async function (msgId, ev) {
        window.skhChatMsgMenuClose();
        var menu = document.getElementById('chEmojiMenu');
        if (!menu) {
            var emoji = await skhPrompt(T('ch_react_ph', 'Emoji (mf. 👍, ❤️, 😂):'), '👍');
            if (emoji) window.skhChatReactEmoji(msgId, emoji.trim().slice(0, 4));
            return;
        }
        menu.setAttribute('data-msgid', msgId);
        menu.style.display = 'flex';
        var x = 16, y = 16;
        if (ev && ev.clientX) { x = ev.clientX; y = ev.clientY; }
        var vw = (typeof window.innerWidth === 'number') ? window.innerWidth : 360;
        var vh = (typeof window.innerHeight === 'number') ? window.innerHeight : 640;
        menu.style.left = Math.min(Math.max(8, x - 90), Math.max(8, vw - 260)) + 'px';
        menu.style.top = Math.min(Math.max(8, y - 60), Math.max(8, vh - 120)) + 'px';
        setTimeout(function () { document.addEventListener('click', window.skhChatReactClose); }, 0);
    };

    window.skhChatReactClose = function () {
        var m = document.getElementById('chEmojiMenu');
        if (m) m.style.display = 'none';
        document.removeEventListener('click', window.skhChatReactClose);
    };

    // Save: hifadhi ujumbe kwa ajili yako (savedMessages).
    window.skhChatSave = async function (msgId) {
        var m = await getMsg(msgId);
        if (!m) return;
        var me = myUid();
        try {
            await skh.addDoc(skh.collection(skh.db, 'savedMessages'), {
                uid: me, msgId: msgId, text: m.text || '', type: m.type || 'text',
                productSnapshot: m.productSnapshot || null, savedAt: nowIso()
            });
            alert(T('ch_saved', 'Ujumbe umehifadhiwa.'));
        } catch (e) { alert('Imeshindwa: ' + e.message); }
    };

    // Forward: sambaza ujumbe kwenye mazungumzo mengine.
    window.skhChatForward = async function (msgId) {
        var m = await getMsg(msgId);
        if (!m) return;
        var host = document.getElementById('chatForwardList');
        var modal = document.getElementById('chatForwardModal');
        if (!host || !modal) return;
        modal.style.display = 'flex';
        host.innerHTML = '<p style="color:#64748b;font-size:12px;text-align:center;padding:16px;">' + T('ch_loading', 'Inapakia...') + '</p>';
        if (!inboxItems.length) { try { await loadInbox(); } catch (e) {} }
        var items = inboxItems.filter(function (it) { return it.otherUid; });
        if (!items.length) { host.innerHTML = '<p style="color:#64748b;font-size:12px;text-align:center;padding:16px;">' + T('ch_no_chats', 'Hakuna mazungumzo bado.') + '</p>'; return; }
        host.innerHTML = items.map(function (it) {
            return '<button type="button" class="ch-attach-row" onclick="window.skhChatDoForward(\'' + esc(msgId) + '\', \'' + jsEsc(it.otherUid) + '\', \'' + jsEsc(it.name) + '\')">'
                + '<span class="ch-attach-ph">' + (window.skhNavIcon?window.skhNavIcon('user',14):'') + '</span>'
                + '<span class="ch-attach-t"><b>' + esc(it.name) + '</b></span>'
                + '<span class="ch-attach-send"></span></button>';
        }).join('');
    };

    window.skhChatDoForward = async function (msgId, targetUid, targetName) {
        var modal = document.getElementById('chatForwardModal');
        if (modal) modal.style.display = 'none';
        var m = await getMsg(msgId);
        if (!m || !targetUid) return;
        var core = skh.chatCore || {};
        if (!core.convId) return;
        try {
            var target = await ensureConversation(targetUid, { ctx: '' });
            var body = '';
            if (m.type === 'text') body = m.text || '';
            var opts = { conversationId: target.id, partnerUid: targetUid, type: 'text' };
            if (m.type === 'product' && m.productSnapshot) opts = { conversationId: target.id, partnerUid: targetUid, type: 'product', product: { ref: m.productRef || {}, snapshot: m.productSnapshot } };
            else if (m.type === 'order') opts = { conversationId: target.id, partnerUid: targetUid, type: 'order', order: { orderId: (m.orderRef && m.orderRef.orderId) || '', snapshot: m.orderSnapshot || {} } };
            else if (m.type === 'delivery') opts = { conversationId: target.id, partnerUid: targetUid, type: 'delivery', delivery: { deliveryId: (m.deliveryRef && m.deliveryRef.deliveryId) || '', snapshot: m.deliverySnapshot || {} } };
            else if (m.type === 'location') opts = { conversationId: target.id, partnerUid: targetUid, type: 'location', location: m.location || { name: 'Mahali' } };
            await sendInternal(body, opts);
            alert(T('ch_forwarded', 'Ujumbe umesambazwa.'));
        } catch (e) { alert('Imeshindwa: ' + e.message); }
    };

    // Long-press (touch) + right-click (mouse) → menyu ya ujumbe (spec §16).
    function bindMessageMenu() {
        var list = document.getElementById('chatMessages');
        if (!list || list._skhMsgMenuBound) return;
        list._skhMsgMenuBound = true;
        var pressTimer = null, pressX = 0, pressY = 0;
        function msgOf(el) { return el && el.closest ? el.closest('.ch-msg[data-msgid]') : null; }
        list.addEventListener('contextmenu', function (e) {
            var m = msgOf(e.target);
            if (!m) return;
            e.preventDefault();
            window.skhChatMsgMenu(m.getAttribute('data-msgid'), e);
        });
        window.__skhCancelLongPress = function () { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } };
        list.addEventListener('touchstart', function (e) {
            var t = e.touches && e.touches[0]; if (!t) return;
            var m = msgOf(e.target); if (!m) return;
            pressX = t.clientX; pressY = t.clientY;
            if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
            pressTimer = setTimeout(function () {
                pressTimer = null;
                var el = msgOf(document.elementFromPoint(pressX, pressY)) || m;
                window.skhChatMsgMenu(el.getAttribute('data-msgid'), { clientX: pressX, clientY: pressY });
            }, 500);
        }, { passive: true });
        ['touchmove', 'touchend', 'touchcancel'].forEach(function (t) {
            list.addEventListener(t, function () { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } }, { passive: true });
        });
    }

    /* ============================================================
       PHASE 5 — COMMERCE QUICK ACTIONS.
       Buy / Make Offer / Ask Delivery / Payment / Track Order /
       View Products — zote zinaelekeza kwenye mifumo ILIYOPO
       (smart cart, checkout, tracking, seller store). Chat HAIBADILISHI
       payment/delivery state moja kwa moja.
       ============================================================ */
    function cfCallable(name) {
        // [FUNCTIONS RESILIENCE] wrapper wa bootstrap (alama ya fnDown + ujumbe
        // wa Kiswahili); kwenye stub/majaribio tumia callable ya moja kwa moja.
        try {
            if (typeof skh.wrapCallable === 'function') return skh.wrapCallable(name);
            return skh.httpsCallable(skh.getFunctions(skh.fApp, 'europe-west1'), name);
        } catch (e) { return null; }
    }

    // [FIREBASE-NATIVE 2026-09] Kama Cloud Functions HAZIPO (Firestore + RTDB
    // pekee, bila billing/deploy), client inatumia njia ya Firestore-native.
    // Tunapotambua functions hazipatikani, tunabadili hadi transaction ya
    // Firestore (rules ndiye anathibitisha version/transition/roles).
    function isFunctionsDown(e) {
        if (!e) return true;
        // [FUNCTIONS RESILIENCE] wrapper wa bootstrap huweka alama hii wazi.
        if (e.fnDown === true || skh.functionsDown === true) return true;
        var code = String((e && (e.code || (e.errorInfo && e.errorInfo.code))) || '').toLowerCase();
        if (code.indexOf('not') !== -1 && code.indexOf('found') !== -1) return true;
        if (code === 'fndown' || code.indexOf('unavailable') !== -1 || code.indexOf('internal') !== -1 || code.indexOf('deadline') !== -1) return true;
        var m = String((e && (e.message || e.details)) || '');
        if (/NO_FUNCTIONS|not[-_ ]?found|unavailable|^internal$|hazipatikani/i.test(m)) return true;
        return true;
    }

    // Kuunda negotiation + ofa + event ya SEND_OFFER MOJA KWA MOJA (bila functions).
    window.skhNegoNativeCreate = async function (offerData) {
        var me = myUid();
        var now = nowIso();
        var stableCommand = String(offerData.commandId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 96);
        var negoId = stableCommand ? ('nego_' + stableCommand)
            : ('nego_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10));
        var negotiation = {
            negotiationId: negoId,
            conversationId: offerData.conversationId || null,
            productId: offerData.productId || '',
            productCollection: offerData.productCollection || 'products',
            productTitle: offerData.productTitle || 'Bidhaa',
            productImage: offerData.productImage || '',
            commerceType: offerData.commerceType || 'product',
            sellerId: offerData.sellerId,
            buyerId: me,
            buyerName: myName(),
            sellerName: offerData.sellerName || offerData.sellerId,
            currency: 'TZS',
            currentState: 'OFFER_SENT',
            turn: 'seller',
            quantity: offerData.quantity || 1,
            originalUnitPrice: (offerData.originalUnitPrice != null ? offerData.originalUnitPrice
                : (offerData.catalogPrice != null ? offerData.catalogPrice : null)),
            currentUnitPrice: offerData.price,
            // [NEGO MODULE 01] Jumla la mamlaka huja kutoka fomu (qty × bei);
            // kwa usafiri nauli ni ya safari nzima (qty 1).
            currentTotal: (offerData.currentTotal != null ? offerData.currentTotal
                : (offerData.quantity || 1) * offerData.price),
            notes: offerData.notes || offerData.note || '',
            currentProposedBy: 'buyer',
            agreementVersion: 0,
            agreements: [],
            // [COMMERCE 2026-09] Actor model + Turn (spec §4/§6/§21/§32) — native path.
            initiatorId: me,
            demandSideUserId: me,
            supplySideUserId: offerData.sellerId,
            currentActorId: offerData.sellerId,
            waitingForUserId: offerData.sellerId,
            lastActorId: me,
            proposalVersion: 1,
            turns: [{ turnId: negoId + '_t1', actorId: me, actorRole: 'buyer', action: 'SEND_OFFER', proposalVersion: 1, createdAt: now, respondedAt: null, status: 'open' }],
            history: [{ kind: 'offer_sent', actorId: me, actorRole: 'buyer', price: offerData.price, quantity: offerData.quantity || 1, at: now }],
            version: 1,
            expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
            createdAt: now,
            updatedAt: now
        };
        // [COMMERCE 2026-09] Terms za Service / Transport (spec §6, §10, §12).
        if (negotiation.commerceType === 'service') {
            negotiation.serviceId = offerData.serviceId || offerData.productId || '';
            negotiation.serviceTitle = offerData.serviceTitle || offerData.productTitle || 'Huduma';
            negotiation.serviceCollection = offerData.serviceCollection || 'services';
            negotiation.scope = offerData.scope || '';
            negotiation.scopeUnit = offerData.scopeUnit || '';
            negotiation.deadline = offerData.deadline || '';
            negotiation.deadlineDate = offerData.deadlineDate || '';
            negotiation.location = offerData.location || '';
            negotiation.requirements = offerData.requirements || '';
        } else if (negotiation.commerceType === 'transport') {
            negotiation.transportId = offerData.transportId || offerData.productId || '';
            negotiation.transportTitle = offerData.transportTitle || offerData.productTitle || 'Usafiri';
            negotiation.transportCollection = offerData.transportCollection || 'ride_requests';
            negotiation.route = offerData.route || {};
            negotiation.packageDescription = offerData.packageDescription || '';
            negotiation.packageQuantity = offerData.packageQuantity || '';
            negotiation.weight = (offerData.weight != null && offerData.weight !== '') ? Number(offerData.weight) || null : null;
            negotiation.pickupDate = offerData.pickupDate || '';
            negotiation.pickupTime = offerData.pickupTime || '';
            negotiation.deliveryDeadline = offerData.deliveryDeadline || '';
            negotiation.vehicleType = offerData.vehicleType || '';
            negotiation.specialRequirements = offerData.specialRequirements || '';
            // Nauli ni ya safari nzima — jumla = nauli.
            negotiation.currentTotal = offerData.currentTotal != null ? offerData.currentTotal : offerData.price;
        } else {
            // [NEGO MODULE 01] Product-only foundation fields.
            negotiation.variants = offerData.variants || null;
            negotiation.deliveryLocation = offerData.deliveryLocation || '';
            negotiation.preferredDate = offerData.preferredDate || '';
        }
        // [NEGO LOCK §21/§22 — BACKEND GATE] Hii ni hatua ya kuunda doc mpya la
        // negotiation — ukurasa wowote (chat card, route matcher, forma ya moja kwa
        // moja) lazima upite hapa. Kabla ya kuandika, soma doc LA MWAMBAJIKO la
        // tangazo; kama mrekebisha (transporter/provider) amezima negotiation → kataa.
        // Hakuna upenyezaji wa UI unaoweza kuipitisha hii — ikishindwa kusoma,
        // tunafail-closed KWA SILIMIA ya usalama wa mpangilio (si fail-open).
        if (negotiation.commerceType === 'service' || negotiation.commerceType === 'transport') {
            try {
                var lockColl = negotiation.commerceType === 'service'
                    ? (negotiation.serviceCollection || 'services')
                    : (negotiation.transportCollection || 'ride_requests');
                var lockId = negotiation.commerceType === 'service' ? negotiation.serviceId : negotiation.transportId;
                if (lockId) {
                    var lockSnap = await skh.getDoc(skh.doc(skh.db, lockColl, lockId));
                    var lockExists = lockSnap && (typeof lockSnap.exists === 'function' ? lockSnap.exists() : !!lockSnap.exists);
                    if (lockExists) {
                        var lockData = lockSnap.data() || {};
                        if (lockData.negotiationAllowed === false) {
                            return { ok: false, error: 'Negotiation haijaruhusiwa na mmiliki wa tangazo hili. Bei iliyotangazwa ndiyo sahihi — unaweza kuzungumza nae bado.' };
                        }
                    }
                }
            } catch (lockErr) {
                return { ok: false, error: 'Imeshindwa kuthibitisha uwekaji wa negotiation. Tafadhali jaribu tena.' };
            }
        }
        try {
            await skh.setDoc(skh.doc(skh.db, 'negotiations', negoId), negotiation);
            await skh.addDoc(skh.collection(skh.db, 'offers'), {
                negotiationId: negoId, conversationId: negotiation.conversationId,
                productId: negotiation.productId, productTitle: negotiation.productTitle, productCollection: negotiation.productCollection,
                commerceType: negotiation.commerceType,
                buyerId: me, sellerId: negotiation.sellerId, quantity: negotiation.quantity,
                currentPrice: negotiation.originalUnitPrice, proposedPrice: negotiation.currentUnitPrice,
                message: offerData.note || offerData.notes || '', counterOf: null, status: 'pending',
                expiresAt: negotiation.expiresAt, createdAt: now, updatedAt: now
            });
            await skh.addDoc(skh.collection(skh.db, 'negotiation_events'), {
                negotiationId: negoId, actorId: me, actorRole: 'buyer', command: 'SEND_OFFER',
                previousState: 'DRAFT', newState: 'OFFER_SENT',
                previousQuantity: null, newQuantity: negotiation.quantity, previousPrice: null, newPrice: negotiation.currentUnitPrice,
                commandId: offerData.commandId || '', version: 1, createdAt: now
            });
            notify(negotiation.sellerId, 'Ofa Mpya', (negotiation.serviceTitle || negotiation.transportTitle || negotiation.productTitle || 'Bidhaa') + ' · TSh ' + Number(negotiation.currentUnitPrice).toLocaleString(), 'negotiation', { negotiationId: negoId, conversationId: negotiation.conversationId, partnerUid: me });
            return { ok: true, negotiationId: negoId, negotiation: negotiation, native: true };
        } catch (e) {
            return { ok: false, error: (e && e.message) || 'Imeshindwa kuunda ofa.' };
        }
    };

    // Amri ya negotiation kupitia TRANSACTION ya Firestore (bila functions).
    // Transaction inathibitisha version (concurrency) + hali sahihi; rules
    // zinathibitisha roles + transitions kwenye server-side ya Firestore.
    window.skhNegoNativeCommand = async function (cmd, payload) {
        if (!skh.requireAuth()) return { ok: false, error: 'auth' };
        var N = window.skhNego;
        var me = myUid();
        var nego = skh.negoCurrent || null;
        var negoId = payload.negotiationId || (nego && nego.negotiationId) || null;
        if (!negoId) { alert(T('ch_no_product', 'Hakuna majadiliano bado.')); return { ok: false, error: 'no_nego' }; }
        if (!skh.runTransaction || !N || !N.applyCommandLocally) { alert(T('ch_offer_server_unavailable', 'Huduma ya ofa haipatikani sasa hivi.')); return { ok: false, error: 'no_tx' }; }
        var now = nowIso();
        var commandId = cmd + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
        var newOrderId = (cmd === 'CREATE_ORDER' || cmd === 'CREATE_BOOKING') ? ('ord_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10)) : null;
        var orderPaid = false;
        if (cmd === 'REQUEST_ADDITIONAL_ITEMS' || cmd === 'ACCEPT_QUANTITY_CHANGE') {
            var oid = payload.orderId || (nego && nego.orderId) || null;
            if (oid) { try { var os2 = await skh.getDoc(skh.doc(skh.db, 'orders', oid)); if (os2 && os2.exists && os2.exists()) orderPaid = (os2.data().paymentStatus === 'paid'); } catch (e) {} }
        }
        try {
            var out = null;
            await skh.runTransaction(skh.db, async function (tx) {
                var ref = skh.doc(skh.db, 'negotiations', negoId);
                var snap = await tx.get(ref);
                if (!snap || !snap.exists || !snap.exists()) throw new Error('Majadiliano hayapo.');
                var cur = snap.data();
                var res = N.applyCommandLocally(cur, cmd, {
                    quantity: payload.quantity, price: payload.price, note: payload.note,
                    scope: payload.scope, scopeUnit: payload.scopeUnit, deadline: payload.deadline,
                    location: payload.location, requirements: payload.requirements,
                    route: payload.route, pickupDate: payload.pickupDate, pickupTime: payload.pickupTime,
                    vehicleType: payload.vehicleType, packageDescription: payload.packageDescription,
                    packageQuantity: payload.packageQuantity, specialRequirements: payload.specialRequirements,
                    commandId: commandId, newOrderId: newOrderId, orderPaid: orderPaid
                }, me, now);
                if (!res || !res.ok) throw new Error((res && res.error) || 'Imeshindwa.');
                tx.update(ref, res.patch);
                if (res.event) tx.set(skh.doc(skh.db, 'negotiation_events', negoId + '_' + commandId), res.event);
                out = res; out.base = cur;
            });
            if (!out) return { ok: false, error: 'Imeshindwa.' };
            var merged = Object.assign({}, out.base || {}, out.patch);
            if (out.order) { try { await skh.setDoc(skh.doc(skh.db, 'orders', out.order.id), out.order.doc); } catch (e) {} }
            if (out.adjustment) {
                try {
                    await skh.setDoc(skh.doc(skh.db, 'order_adjustments', out.adjustment.id), out.adjustment.doc);
                    await skh.updateDoc(skh.doc(skh.db, 'orders', out.adjustment.doc.parentOrderId), { adjustments: skh.arrayUnion(out.adjustment.orderAdjustment) });
                } catch (e) { /* hiari */ }
            }
            if (out.notification && out.notification.to) notify(out.notification.to, out.notification.title, out.notification.body, 'negotiation', { negotiationId: negoId, command: cmd, event: out.notification.event || null, params: out.notification.params || null });
            return { ok: true, status: out.status, negotiationId: negoId, orderId: (out.order && out.order.id) || null, negotiation: merged, native: true };
        } catch (e) {
            // [QUOTA GUARD] Quota hit: toast yenye maana, bila refresh-loop.
            if (quotaGuardHit(e)) {
                quotaNotice();
                return { ok: false, error: 'quota' };
            }
            var m = (e && e.message) || 'Imeshindwa.';
            alert(m);
            if (typeof window.skhNegoRefresh === 'function') { try { window.skhNegoRefresh(); } catch (e2) {} }
            return { ok: false, error: m };
        }
    };

    /* ================================================================
       [CTX-LEAK FIX 2026-09-16] ROOT CAUSE: "negotiation/product cards
       zilionekana KILA INBOX hata kwa muuzaji asiyehusika."

       Chanzo: `skh.activeChatProduct/Service/Transport` ni GLOBALS
       zinazowekwa mara zote mtumiaji anapofungua tangazo (07-product).
       `ensureConversation`/`skhChatOpen` zilichukua related kutoka kwazo
       BILA kuangalia kuwa MWENZIO ni mmiliki wa tangazo — kisha
       related hiyo mbaya iliandikwa HATA kwenye doc ya Firestore
       (milele!) na kadi kunyeshewa popote.

       Kanuni: muktadha wa biashara unaruhusiwa TU ikiwa mmiliki wake ni
       partner wa mazungumzo haya.
       ================================================================ */
    function ctxPartner() {
        var core = skh.chatCore || {};
        return core.partnerUid || skh.currentChatUid || null;
    }
    function ctxOwnerOf(x) {
        return x ? (x.userId || x.providerId || x.driverId || x.sellerId || null) : null;
    }
    /** [PHASE 5 FIX] related ya doc ya mazungumzo: kataza TU ikitaja mtu asiyehusika na pande zote mbili. */
    function pairRelatedOrNull(rel, partnerUid) {
        if (!rel || !partnerUid) return rel || null;
        var me = myUid();
        var owner = rel.sellerId || rel.providerId || rel.driverId || null;
        var other = rel.buyerId || null;
        
        // Ikiwa mmiliki ni mimi (muuzaji) AU ni mwenzangu (mnunuzi), muktadha ni halali kabisa!
        if (owner && (owner === partnerUid || owner === me)) return rel;
        if (other && (other === partnerUid || other === me)) return rel;
        
        // Ikiwa haihusiani na yeyote kati yetu wawili, ndipo inapokataliwa kama leak
        if (owner && owner !== partnerUid && owner !== me && other && other !== partnerUid && other !== me) {
            return null;
        }
        return rel;
    }
    /** related MBORA kutoka globals za activeChat* — ikiwa partner au mimi ndiye mmiliki. */
    function scopedRelatedForPartner(uid) {
        if (!uid) return null;
        var me = myUid();
        var p = skh.activeChatProduct;
        if (p && p.id && (ctxOwnerOf(p) === uid || ctxOwnerOf(p) === me || !ctxOwnerOf(p))) {
            var pOwner = ctxOwnerOf(p) || uid;
            return { productId: p.id, sellerId: pOwner, buyerId: (pOwner === me ? uid : me),
                     productTitle: p.title || p.itemTitle || null, productPrice: p.price != null ? p.price : null,
                     productImage: p.image || (p.images && p.images[0]) || p.photo || null,
                     productCollection: p.collectionName || 'products',
                     productSaleMode: p.saleMode || 'free_market' };
        }
        var s = skh.activeChatService;
        if (s && s.id && (ctxOwnerOf(s) === uid || ctxOwnerOf(s) === me || !ctxOwnerOf(s))) {
            var sOwner = ctxOwnerOf(s) || uid;
            return { serviceId: s.id, sellerId: sOwner, buyerId: (sOwner === me ? uid : me),
                     serviceTitle: s.title || s.itemTitle || s.serviceName || null, servicePrice: s.price != null ? s.price : null,
                     serviceImage: s.image || (s.images && s.images[0]) || s.photo || null,
                     serviceScope: s.scope || s.description || null };
        }
        var t = skh.activeChatTransport;
        if (t && t.id && (ctxOwnerOf(t) === uid || ctxOwnerOf(t) === me || !ctxOwnerOf(t))) {
            var tOwner = ctxOwnerOf(t) || uid;
            return { transportId: t.id, sellerId: tOwner, buyerId: (tOwner === me ? uid : me),
                     transportTitle: t.title || t.cargoName || null, transportFare: t.price != null ? t.price : (t.fare != null ? t.fare : null),
                     transportFrom: t.fromLocation || t.pickupRegion || null, transportTo: t.toLocation || t.destinationRegion || null,
                     transportCollection: t.collectionName || t.collection || (t.rideRequest ? 'ride_requests' : (t.pickupRegion || t.destinationRegion ? 'drivers' : 'ride_requests')) };
        }
        return null;
    }
    function relatedCtx() {
        var core = skh.chatCore || {};
        // [CTX-LEAK FIX] related iliyoharibika (iliyoandikwa kwa mtu mwingine)
        // isionekane tena — guard hii inafanya mageuzi ya majaribio yeye tu.
        return pairRelatedOrNull((core.conv && core.conv.related) || skh.chatRelated || null, core.partnerUid);
    }

    // Bidhaa bora inayojulikana: activeChatProduct > conversation.related > ujumbe wa bidhaa wa mwisho.
    function productCtx() {
        var core = skh.chatCore || {};
        var me = myUid();
        // Global ya activeChatProduct inatumiwa na partner au mimi mmiliki
        if (skh.activeChatProduct && skh.activeChatProduct.id && (ctxOwnerOf(skh.activeChatProduct) === ctxPartner() || ctxOwnerOf(skh.activeChatProduct) === me || !ctxOwnerOf(skh.activeChatProduct))) {
            var p = skh.activeChatProduct;
            return {
                id: p.id, collection: p.collectionName || skh.currentFeedCollection || 'products',
                title: p.title || p.itemTitle || 'Bidhaa',
                price: p.price != null ? p.price : null,
                image: p.image || (p.images && p.images[0]) || p.photo || '',
                sellerId: p.userId || p.sellerId || null, sellerName: p.ownerName || p.sellerName || ''
            };
        }
        var rel = relatedCtx();
        if (rel && rel.productId) {
            return {
                id: rel.productId, collection: rel.productCollection || 'products',
                title: rel.productTitle || 'Bidhaa',
                price: rel.productPrice != null ? rel.productPrice : null,
                image: rel.productImage || '', sellerId: rel.sellerId || null, sellerName: rel.sellerName || ''
            };
        }
        var msgs = core.msgs || [];
        for (var i = msgs.length - 1; i >= 0; i--) {
            var m = msgs[i];
            if ((m.productRef && m.productRef.id) || m.productId) {
                var s = m.productSnapshot || {};
                return {
                    id: (m.productRef && m.productRef.id) || m.productId,
                    collection: (m.productRef && m.productRef.collection) || m.productCollection || 'products',
                    title: s.title || m.productTitle || 'Bidhaa',
                    price: s.price != null ? s.price : m.productPrice,
                    image: s.image || m.productImg || '',
                    sellerId: s.sellerId || m.sellerUid || null,
                    sellerName: s.sellerName || ''
                };
            }
        }
        return null;
    }

    // [COMMERCE 2026-09] Huduma bora inayojulikana kwenye chat (kama productCtx).
    function serviceCtx() {
        var core = skh.chatCore || {};
        var me = myUid();
        if (skh.activeChatService && skh.activeChatService.id && (ctxOwnerOf(skh.activeChatService) === ctxPartner() || ctxOwnerOf(skh.activeChatService) === me || !ctxOwnerOf(skh.activeChatService))) {
            var s = skh.activeChatService;
            return {
                id: s.id, collection: s.collectionName || 'services',
                title: s.title || s.itemTitle || s.serviceName || 'Huduma',
                price: s.price != null ? s.price : null,
                image: s.image || (s.images && s.images[0]) || s.photo || '',
                scope: s.scope || s.description || '',
                sellerId: s.userId || s.providerId || s.sellerId || null, sellerName: s.ownerName || s.sellerName || ''
            };
        }
        var rel = relatedCtx();
        if (rel && rel.serviceId) {
            return {
                id: rel.serviceId, collection: 'services', title: rel.serviceTitle || 'Huduma',
                price: rel.servicePrice != null ? rel.servicePrice : null, image: rel.serviceImage || '',
                scope: rel.serviceScope || '', sellerId: rel.sellerId || null, sellerName: rel.sellerName || ''
            };
        }
        var msgs = core.msgs || [];
        for (var i = msgs.length - 1; i >= 0; i--) {
            var m = msgs[i];
            if ((m.serviceRef && m.serviceRef.id) || m.serviceId) {
                var sn = m.serviceSnapshot || {};
                return {
                    id: (m.serviceRef && m.serviceRef.id) || m.serviceId,
                    collection: (m.serviceRef && m.serviceRef.collection) || m.serviceCollection || 'services',
                    title: sn.title || m.serviceTitle || 'Huduma',
                    price: sn.price != null ? sn.price : m.servicePrice,
                    image: sn.image || m.serviceImage || '',
                    scope: sn.scope || m.serviceScope || '',
                    sellerId: sn.sellerId || m.sellerId || null,
                    sellerName: sn.sellerName || ''
                };
            }
        }
        return null;
    }

    // [COMMERCE 2026-09] Usafiri bora unaojulikana kwenye chat (spec §10).
    function transportCtx() {
        var core = skh.chatCore || {};
        var me = myUid();
        if (skh.activeChatTransport && skh.activeChatTransport.id && (ctxOwnerOf(skh.activeChatTransport) === ctxPartner() || ctxOwnerOf(skh.activeChatTransport) === me || !ctxOwnerOf(skh.activeChatTransport))) {
            var t = skh.activeChatTransport;
            var tCol = t.collectionName || t.collection || 'ride_requests';
            return {
                id: t.id, collection: tCol, collectionName: tCol,
                title: t.title || t.cargoName || 'Usafiri',
                fare: t.price != null ? t.price : (t.fare != null ? t.fare : null),
                route: t.route || { from: t.fromLocation || t.pickupRegion || '', to: t.toLocation || t.destinationRegion || '' },
                fromLocation: t.fromLocation || t.pickupRegion || '', toLocation: t.toLocation || t.destinationRegion || '',
                packageDescription: t.packageDescription || '', vehicleType: t.vehicleType || '',
                providerId: t.userId || t.providerId || t.driverId || t.sellerId || null,
                providerName: t.driverName || t.ownerName || t.sellerName || ''
            };
        }
        var rel = relatedCtx();
        if (rel && rel.transportId) {
            var relCol = rel.transportCollection || rel.productCollection || 'ride_requests';
            return {
                id: rel.transportId, collection: relCol, collectionName: relCol, title: rel.transportTitle || 'Usafiri',
                fare: rel.transportFare != null ? rel.transportFare : null,
                route: rel.transportRoute || { from: rel.transportFrom || '', to: rel.transportTo || '' },
                fromLocation: rel.transportFrom || '', toLocation: rel.transportTo || '',
                packageDescription: rel.transportPackage || '',
                providerId: rel.sellerId || null, providerName: rel.sellerName || ''
            };
        }
        var msgs = core.msgs || [];
        for (var i = msgs.length - 1; i >= 0; i--) {
            var m = msgs[i];
            if ((m.transportRef && m.transportRef.id) || m.transportId) {
                var sn2 = m.transportSnapshot || {};
                var tCol2 = (m.transportRef && m.transportRef.collection) || sn2.collection || 'ride_requests';
                return {
                    id: (m.transportRef && m.transportRef.id) || m.transportId,
                    collection: tCol2, collectionName: tCol2,
                    title: sn2.title || m.transportTitle || 'Usafiri',
                    fare: sn2.price != null ? sn2.price : (sn2.fare != null ? sn2.fare : (m.transportFare != null ? m.transportFare : m.transportPrice)),
                    route: sn2.route || { from: sn2.fromLocation || (sn2.route && sn2.route.from) || m.transportFrom || '', to: sn2.toLocation || (sn2.route && sn2.route.to) || m.transportTo || '' },
                    fromLocation: sn2.fromLocation || (sn2.route && sn2.route.from) || m.transportFrom || '',
                    toLocation: sn2.toLocation || (sn2.route && sn2.route.to) || m.transportTo || '',
                    packageDescription: sn2.packageDescription || '', vehicleType: sn2.vehicleType || '',
                    providerId: sn2.providerId || sn2.sellerId || sn2.userId || null,
                    providerName: sn2.providerName || sn2.sellerName || sn2.driverName || ''
                };
            }
        }
        return null;
    }

    function setCurrentOpenProduct(p) {
        if (!p) return false;
        skh.currentOpenProduct = Object.assign({}, skh.currentOpenProduct || {}, {
            id: p.id, title: p.title, price: p.price, image: p.image,
            userId: p.sellerId, sellerId: p.sellerId, sellerName: p.sellerName || '',
            collectionName: p.collection || 'products'
        });
        return true;
    }

    window.skhChatBuy = async function () {
        if (!skh.requireAuth()) return;
        var p = productCtx();
        if (!p) { if (typeof window.openCart === 'function') window.openCart(); else alert(T('ch_no_product', 'Hakuna bidhaa kwenye chat hii.')); return; }
        setCurrentOpenProduct(p);
        if (typeof window.addToCart === 'function') await window.addToCart(false);
        if (typeof window.openCart === 'function') window.openCart();
    };

    window.skhChatMakeOffer = function () {
        if (!skh.requireAuth()) return;
        var p = productCtx();
        if (!p) { alert(T('ch_no_product', 'Hakuna bidhaa kwenye chat hii.')); return; }
        window.skhChatOpenOffer(p);
    };

    window.skhChatAddToCart = async function (overridePid) {
        if (!skh.requireAuth()) return;
        var p = productCtx();
        if (!p) { alert(T('ch_no_product', 'Hakuna bidhaa kwenye chat hii.')); return; }
        setCurrentOpenProduct(p);
        if (typeof window.addToCart === 'function') await window.addToCart(false);
    };

    window.skhChatAskDelivery = function () {
        if (!skh.requireAuth()) return;
        var p = productCtx();
        if (p && p.id) {
            try { sessionStorage.setItem('pending_order_product', JSON.stringify({ id: p.id, title: p.title, price: p.price, location: p.sellerName || '' })); } catch (e) {}
        }
        var tab = document.getElementById('navTabDelivery');
        if (tab && typeof window.updateApp === 'function') window.updateApp('delivery', tab);
        else if (typeof window.openMyDeliveries === 'function') window.openMyDeliveries();
        else alert(T('ch_open_delivery', 'Fungua kichupo cha Usafiri.'));
    };

    // [COMMERCE 2026-09] Lipa ODA YA MAJADILIANO kwa bei ILIYOGANDISHWA.
    // Hutumia njia ya PesaPal iliyopo (skhPesaPalPay); kwa DEMO MODE hufunga
    // oda moja kwa moja ('held'/escrow). HAIUNDWI oda mpya ya kikapu.
    window.skhChatPayNegoOrder = async function (order, nego) {
        order = order || skh.negoOrder || null;
        nego = nego || skh.negoCurrent || null;
        if (!order || !(order.orderId || order.id)) { alert(T('ch_no_order', 'Oda haijapatikana.')); return; }
        if (window.skhNego && window.skhNego.orderIsPaid && window.skhNego.orderIsPaid(order)) {
            if (typeof window.openBuyerOrdersModal === 'function') window.openBuyerOrdersModal();
            return;
        }
        var oid = order.orderId || order.id;
        var amount = Number(order.amount != null ? order.amount
            : (Number(order.unitPrice || 0) * Number(order.quantity || 1)));
        if (!(amount > 0)) { alert(T('ch_pay_no_amount', 'Bei ya oda haijapatikana.')); return; }
        var title = order.itemTitle
            || ((window.skhNego && window.skhNego.commerceTitleOf) ? window.skhNego.commerceTitleOf(nego) : 'Oda');
        var context = {
            orderId: oid,
            negotiationId: (nego && nego.negotiationId) || order.negotiationId || null,
            conversationId: (nego && nego.conversationId) || order.conversationId
                || (skh.chatCore && skh.chatCore.convId) || null,
            sellerId: order.sellerId || (nego && nego.sellerId) || null,
            amount: amount
        };

        // [DEMO MODE] backend ya malipo haipo — funga escrow moja kwa moja.
        if (window.SOKOHAI_CONFIG && window.SOKOHAI_CONFIG.DEMO_MODE) {
            if (!window.confirm(T('ch_pay_confirm', 'Thibitisha kulipa oda hii kupitia SokoPay Escrow?') + '\n\n'
                + title + '\nTSh ' + amount.toLocaleString())) return;
            var txRef = 'SKH_NEGO_' + Date.now();
            var pending = {
                kind: 'negotiation_order', txRef: txRef, orderTrackingId: txRef,
                amount: amount, provider: 'DEMO', demo: true,
                savedAt: new Date().toISOString(), context: context
            };
            try {
                if (typeof window.skhPesaPalFinishNegotiationOrder === 'function') {
                    var r = await window.skhPesaPalFinishNegotiationOrder(pending, { state: 'success', transactionId: 'DEMO_' + Date.now() });
                    if (!r || r.ok === false) throw new Error((r && r.error) || 'imeshindikana');
                    if (typeof window.skhNegoListen === 'function' && context.conversationId) window.skhNegoListen(context.conversationId);
                    alert(T('ch_pay_protected', '🛡 Malipo yamelindwa na SokoPay Escrow! Muuzaji amearifiwa atayarishe oda.'));
                    renderChatStream();
                } else {
                    throw new Error('malipo hayapatikani');
                }
            } catch (e) {
                alert(T('ch_pay_failed', 'Malipo yameshindikana: ') + (e && e.message));
            }
            return;
        }

        // [LIVE] PesaPal hosted checkout — kurudi kwake (17-pesapal-return)
        // huthibitisha na kuweka oda hii 'held' (si oda mpya ya kikapu).
        if (typeof window.skhPesaPalPay !== 'function') {
            alert(T('ch_pay_unavailable', 'Njia ya malipo haijapatikani.'));
            if (typeof window.openBuyerOrdersModal === 'function') window.openBuyerOrdersModal();
            return;
        }
        // Weka paymentRef KWENYE oda kabla ya redirect — ili IPN ya PesaPal
        // (inayotafuta orders.where('paymentRef','==',ref)) iweze kuifunga escrow.
        var txRef = 'SKH_NEGO_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
        context.txRef = txRef;
        try {
            await skh.updateDoc(skh.doc(skh.db, 'orders', oid), {
                paymentRef: txRef,
                paymentType: 'PesaPal',
                paymentInitiatedAt: nowIso(),
                updatedAt: nowIso()
            });
        } catch (e) { console.warn('[chat] kuweka paymentRef kumeshindikana', e); }
        var r = await window.skhPesaPalPay({
            amount: amount,
            kind: 'negotiation_order',
            txRef: txRef,
            description: 'Oda ya majadiliano #' + oid + ' — ' + title,
            context: context
        });
        if (!r.ok && r.error) alert(T('ch_pay_failed', 'Malipo yameshindikana: ') + r.error);
    };

    window.skhChatPay = function () {
        if (!skh.requireAuth()) return;
        var nego = skh.negoCurrent || null;
        var o = skh.negoOrder || null;
        // Kama live listener haijarudi, jenga oda ya muda kutoka MAKUBALIANO
        // yaliyogandishwa (bei ya makubaliano, si ya sasa ya katalogi).
        if ((!o || !(o.orderId || o.id)) && nego && nego.orderId) {
            var _q = Number(nego.quantity || 1), _u = Number(nego.currentUnitPrice || 0);
            o = {
                orderId: nego.orderId, id: nego.orderId, negotiationId: nego.negotiationId,
                conversationId: nego.conversationId || null,
                commerceType: nego.commerceType || 'product',
                buyerId: nego.buyerId, sellerId: nego.sellerId,
                itemTitle: (window.skhNego && window.skhNego.commerceTitleOf) ? window.skhNego.commerceTitleOf(nego)
                    : (nego.productTitle || nego.serviceTitle || nego.transportTitle || 'Oda'),
                quantity: _q, unitPrice: _u, amount: Math.round(_q * _u),
                status: 'payment_pending', paymentStatus: 'pending'
            };
        }
        var orderUnpaid = o && (o.orderId || o.id)
            && !(window.skhNego && window.skhNego.orderIsPaid && window.skhNego.orderIsPaid(o));
        // [ORDER FLOW] Oda ya majadiliano bado haijalipwa → anzisha malipo ya
        // SokoPay/PesaPal kwa bei iliyogandishwa (si tena cart huru).
        if (orderUnpaid) { window.skhChatPayNegoOrder(o, nego); return; }
        // Oda tayari imelindwa / mlango wa jumla wa oda za mnunuzi.
        if ((nego && nego.orderId) || (o && (o.orderId || o.id))) {
            if (typeof window.openBuyerOrdersModal === 'function') { window.openBuyerOrdersModal(); return; }
        }
        var rel = relatedCtx();
        if (rel && rel.orderId) { if (typeof window.openBuyerOrdersModal === 'function') { window.openBuyerOrdersModal(); return; } }
        var p = productCtx();
        if (p) setCurrentOpenProduct(p);
        if (typeof window.openCheckout === 'function') window.openCheckout(p ? 'direct' : 'cart');
        else if (typeof window.openCart === 'function') window.openCart();
    };

    window.skhChatTrackOrder = function () {
        if (!skh.requireAuth()) return;
        var rel = relatedCtx();
        if (rel && rel.orderId && typeof window.openOrderTracking === 'function') { window.openOrderTracking(rel.orderId); return; }
        if (rel && rel.deliveryId && typeof window.openRideTracking === 'function') { window.openRideTracking(rel.deliveryId); return; }
        if (typeof window.openBuyerOrdersModal === 'function') window.openBuyerOrdersModal();
        else if (typeof window.openTrackingTokenLookup === 'function') window.openTrackingTokenLookup();
    };

    // [COMMERCE 2026-09] Fuatilia booking ya usafiri (ride_requests) — reference, sio duplication (spec §9).
    window.skhChatTrackBooking = function () {
        if (!skh.requireAuth()) return;
        var rel = relatedCtx();
        var trackId = (rel && (rel.transportId || rel.rideRequestId)) || (rel && rel.orderId) || '';
        if (trackId && typeof window.openRideTracking === 'function') { window.openRideTracking(trackId); return; }
        if (typeof window.openBuyerOrdersModal === 'function') window.openBuyerOrdersModal();
    };

    // [AUDIT 2026-09] Kifungua-oda kinachojua NAFASI: muuzaji → Seller Order Inbox,
    // mnunuzi → Buyer Orders (tracking). Rekebisha fallback ya "openSellerOrders"
    // (haikuwepo) — mtazamo sahihi kwa kila upande.
    window.skhChatViewOrder = function (sellerIdHint) {
        if (!skh.requireAuth()) return;
        var rel = relatedCtx();
        var nego = skh.negoCurrent || {};
        var sellerId = sellerIdHint || (rel && rel.sellerId) || nego.sellerId || null;
        if (sellerId && sellerId === myUid() && typeof window.openSellerOrderInbox === 'function') {
            window.openSellerOrderInbox(); return;
        }
        if (typeof window.openBuyerOrdersModal === 'function') { window.openBuyerOrdersModal(); return; }
    };


    window.skhChatViewProducts = function () {
        if (!skh.requireAuth()) return;
        var rel = relatedCtx();
        var p = productCtx();
        var sellerId = (rel && rel.sellerId) || (p && p.sellerId) || (skh.chatCore && skh.chatCore.partnerUid);
        var sellerName = (p && p.sellerName) || (skh.chatCore && skh.chatCore.partnerName) || '';
        if (sellerId && typeof window.openSellerProfile === 'function') { window.openSellerProfile(sellerId, sellerName); return; }
        var tab = document.getElementById('navTabMarket') || document.getElementById('navTabHome');
        if (tab && typeof window.updateApp === 'function') window.updateApp('market', tab);
    };

    function renderCommerceBar() {
        // [NEGO ENGINE 2026-09] Vitendo vya biashara (Nunua/Ofa/Lipa/Fuatilia)
        // vimehamishwa KWENYE kadi za NDANI ya chat (bidhaa / negotiation) —
        // si vitufe vilivyokwama juu ya sehemu ya kuandikia.
        var host = document.getElementById('chatCommerceBar');
        if (host) { host.style.display = 'none'; host.innerHTML = ''; }
    }

    /* ============================================================
       PHASE 6 — OFA (price negotiation).
       Browser inaunda ofa tu (create-only). Accept/reject/counter
       hupitia Cloud Function `chatOfferAction` (server-authoritative).
       Kukubali ofa ≠ kuthibitisha malipo.
       ============================================================ */
    window.skhChatOfferClose = function () {
        var s = document.getElementById('skhOfferModalShell');
        if (s) s.remove();
    };

    window.skhChatOpenOffer = function (p) {
        if (!skh.requireAuth()) return;
        p = p || productCtx();
        if (!p || !p.id) { alert(T('ch_no_product', 'Hakuna bidhaa kwenye chat hii.')); return; }
        // [NEGO MODULE 01 2026-09] Fomu mpya inayojua muktadha (38-negotiation-form).
        window.skhNegoFormOpen({ type: 'product', entity: p });
    };

    /* ============================================================
       [NEGO MODULE 01 — DYNAMIC NEGOTIATION FORM, 2026-09]
       Njia MOJA ya kutuma PROPOSAL iliyopangiliwa na fomu mpya
       (38-negotiation-form.js). Inaheshimu sheria zote zilizopo:
       - server negotiationSendOffer (mamlaka), fallback Firestore-native
       - haibadilishi bei ya sokoni/inventory/oda/malipo
       - huandaa ofa ya kwanza (OFFER_SENT) + tukio la mfumo kwenye chat
       ============================================================ */
    window.skhChatSubmitNegotiationProposal = async function (p) {
        if (!p) return { ok: false, error: 'Proposal haipo.' };
        var core = skh.chatCore || {};
        var convId = p.conversationId || core.convId;
        var partnerUid = core.partnerUid || (p.sellerId || null);
        if (!myUid() || !partnerUid || !convId) {
            return { ok: false, error: 'Mazungumzo na mmiliki wa tangazo hayajaandaliwa. Jaribu tena.' };
        }
        var commandId = p.commandId || ('send_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8));
        var ctype = p.commerceType || 'product';
        var sellerId = p.sellerId || partnerUid;
        var sellerName = p.sellerName || core.partnerName || '';

        // Mzigo wa kawaida (server huupokea tayari) + fields mpya za foundation.
        var payload = {
            conversationId: convId,
            commerceType: ctype,
            productId: p.productId || p.serviceId || p.transportId || '',
            productCollection: p.productCollection || (ctype === 'service' ? 'services' : (ctype === 'transport' ? 'ride_requests' : 'products')),
            productTitle: p.productTitle || p.serviceTitle || p.transportTitle || '',
            productImage: p.productImage || '',
            sellerId: sellerId,
            sellerName: sellerName,
            quantity: p.quantity || 1,
            price: p.unitPrice,
            currentTotal: p.total,
            catalogPrice: p.catalogPrice,
            originalUnitPrice: p.originalUnitPrice,
            note: p.notes || '',
            notes: p.notes || '',
            commandId: commandId
        };
        if (ctype === 'service') {
            Object.assign(payload, {
                serviceId: p.serviceId || p.productId,
                serviceTitle: p.serviceTitle || p.productTitle,
                serviceCollection: p.serviceCollection || p.productCollection,
                scope: p.scope || '', scopeUnit: p.scopeUnit || '',
                deadline: p.deadline || '', deadlineDate: p.deadlineDate || '',
                location: p.location || '', requirements: p.requirements || ''
            });
        } else if (ctype === 'transport') {
            Object.assign(payload, {
                transportId: p.transportId || p.productId,
                transportTitle: p.transportTitle || p.productTitle,
                transportCollection: p.transportCollection || p.productCollection,
                route: p.route || {}, packageDescription: p.packageDescription || '',
                packageQuantity: p.packageQuantity || '', weight: p.weight,
                pickupDate: p.pickupDate || '', pickupTime: p.pickupTime || '',
                deliveryDeadline: p.deliveryDeadline || '', vehicleType: p.vehicleType || '',
                specialRequirements: p.specialRequirements || ''
            });
        } else {
            Object.assign(payload, { variants: p.variants || null });
        }

        var fn = cfCallable('negotiationSendOffer');
        var snap = null, negoId = null;
        try {
            if (!fn) throw Object.assign(new Error('NO_FUNCTIONS'), { code: 'unavailable' });
            var res = await fn(payload);
            var r = res && res.data;
            if (!r || !r.ok) throw Object.assign(new Error((r && r.error) || 'Imeshindwa.'), { code: (r && r.code) || null });
            snap = r.negotiation || null;
            negoId = r.negotiationId;
        } catch (e) {
            console.warn('[negotiationSendOffer] Falling back to Firestore-native:', e);
            // FIREBASE-NATIVE fallback (bila Cloud Functions) — huunda negotiation + offer + event mara moja.
            var nr = await window.skhNegoNativeCreate(payload);
            if (!nr || !nr.ok) return { ok: false, error: (nr && nr.error) || 'Imeshindwa kutuma ofa.' };
            snap = nr.negotiation;
            negoId = nr.negotiationId;
        }

        // Tukio la mfumo kwenye chat (kadi ya negotiation) — si ujumbe wa kawaida.
        var messageResult = await sendInternal(p.notes || '', {
            conversationId: convId, partnerUid: partnerUid, type: 'negotiation',
            negotiationId: negoId, nego: { snapshot: snap }, system: true,
            docId: 'negoevent_' + String(commandId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 96)
        });
        if (!messageResult || !messageResult.ok) {
            return { ok: false, error: 'Ofa imeandaliwa lakini haijaingia kwenye Chat. Bonyeza Jaribu tena.', negotiationId: negoId };
        }
        skh.negoCurrent = snap;
        updateConvCommerce(convId, {
            negotiationId: negoId,
            commerceType: ctype,
            productId: p.productId || null,
            serviceId: p.serviceId || null,
            transportId: p.transportId || null,
            sellerId: sellerId
        });
        renderCommerceAnchor();
        return { ok: true, negotiationId: negoId, negotiation: snap };
    };

    // [COMMERCE 2026-09] Fomu ya ofa ya HUDUMA (spec §6) — price + scope + deadline.
    window.skhChatOpenServiceOffer = function (s) {
        if (!skh.requireAuth()) return;
        s = s || serviceCtx();
        if (!s || !s.id) { alert(T('ch_no_service', 'Hakuna huduma kwenye chat hii.')); return; }
        // [NEGO MODULE 01 2026-09] Fomu mpya inayojua muktadha (38-negotiation-form).
        window.skhNegoFormOpen({ type: 'service', entity: s });
    };

    // [COMMERCE 2026-09] Fomu ya ofa ya USAFIRI (spec §10) — nauli + njia.
    window.skhChatOpenTransportOffer = function (t) {
        if (!skh.requireAuth()) return;
        t = t || transportCtx();
        if (!t || !t.id) { alert(T('ch_no_transport', 'Hakuna safari kwenye chat hii.')); return; }
        // [NEGO MODULE 01 2026-09] Fomu mpya inayojua muktadha (38-negotiation-form).
        window.skhNegoFormOpen({ type: 'transport', entity: t });
    };

    window.skhChatOfferReply = async function (offerId, action) {
        if (!skh.requireAuth()) return;
        var core = skh.chatCore || {};
        // Tafuta negotiationId kutoka kwenye ujumbe wa ofa.
        var negoId = null;
        (core.msgs || []).forEach(function (m) {
            if (!negoId && m.offerId === offerId) negoId = m.negotiationId || (m.offerSnapshot && m.offerSnapshot.negotiationId) || null;
        });
        if (negoId) {
            // [NEGO ENGINE 2026-09] Injini moja — amri zinapita negotiationAction.
            if (action === 'counter') return window.skhNegoOpenCounter({ negotiationId: negoId });
            var cmdMap = { accept: 'ACCEPT_OFFER', reject: 'REJECT_OFFER' };
            return window.skhNegoCommand(cmdMap[action] || action, { negotiationId: negoId, offerId: offerId });
        }
        // Legacy ofa (bila negotiationId) — njia ya zamani (chatOfferAction).
        var fn = cfCallable('chatOfferAction');
        if (!fn) { alert(T('ch_offer_server_unavailable', 'Huduma ya ofa haipatikani sasa hivi.')); return; }
        if (action === 'counter') {
            var cur = null;
            (core.msgs || []).forEach(function (m) { if (m.offerId === offerId && m.offerSnapshot) cur = m.offerSnapshot; });
            var base = cur && cur.proposedPrice ? cur.proposedPrice : '';
            var counterPrice = await skhPrompt(T('ch_counter_prompt', 'Weka bei ya counter (TSh):'), base);
            if (counterPrice == null) return;
            counterPrice = parseFloat(counterPrice);
            if (!(counterPrice > 0)) { alert(T('ch_offer_price_req', 'Weka bei sahihi.')); return; }
            try {
                var res = await fn({ offerId: offerId, action: 'counter', counterPrice: counterPrice });
                var r = res && res.data;
                if (r && r.status === 'countered') alert(T('ch_counter_sent', 'Counter ofa imetumwa.'));
            } catch (e) { alert((e && e.message) || T('ch_offer_fail', 'Imeshindwa.')); }
            return;
        }
        try {
            var res2 = await fn({ offerId: offerId, action: action });
            var r2 = res2 && res2.data;
            if (r2 && r2.status === 'accepted') {
                alert(T('ch_offer_accepted', 'Ofa imekubaliwa.'));
                if (typeof window.skhNegoListen === 'function') { try { window.skhNegoListen(core.convId); } catch (e) {} }
            } else if (r2 && r2.status === 'rejected') {
                alert(T('ch_offer_rejected', 'Ofa imekataliwa.'));
            }
        } catch (e) {
            alert((e && e.message) || T('ch_offer_fail', 'Imeshindwa.'));
        }
    };

    /* [ODA RELATIONAL 2026-09] Sync ya mnunuzi: server anapokubali ofa,
       inaunda oda na kuandika `orderId` kwenye ofa. Mlisikilizaji huu (kwa
       upande wa mnunuzi) anapokea mabadiliko hayo na kuweka bei ILIYOKUBALIWA
       moja kwa moja kwenye Smart Cart — ikiwa haijaongezwa bado. Idempotent:
       ofa moja = kipengee kimoja (tracked kwenye localStorage). */
    var offerCartDone = {};
    try { offerCartDone = JSON.parse(skh.localStorage.getItem('sokohai_offer_cart_done') || '{}') || {}; } catch (e) {}
    function offerCartPersist() { try { skh.localStorage.setItem('sokohai_offer_cart_done', JSON.stringify(offerCartDone)); } catch (e) {} }
    var skhOfferCartUnsub = null;
    window.skhOfferCartSync = function (uid) {
        if (!uid || !skh.db || !skh.collection) return;
        if (skhOfferCartUnsub) { try { skhOfferCartUnsub(); } catch (e) {} skhOfferCartUnsub = null; }
        try {
            var q = skh.query(skh.collection(skh.db, 'offers'),
                skh.where('buyerId', '==', uid),
                skh.where('status', '==', 'accepted'));
            skhOfferCartUnsub = skh.onSnapshot(q, function (snap) {
                var addedAny = false;
                if (snap && snap.forEach) snap.forEach(function (d) {
                    var of = d.data() || {};
                    var offerId = d.id;
                    if (!offerId || !of.orderId) return;          // lazima iwe na oda
                    if (offerCartDone[offerId]) return;           // tayari imewekwa
                    var item = {
                        id: of.productId, title: of.productTitle || 'Bidhaa',
                        price: Number(of.proposedPrice), image: '',
                        qty: Math.max(1, parseInt(of.quantity, 10) || 1),
                        sellerId: of.sellerId, sellerName: '',
                        offerId: offerId, orderId: of.orderId,
                        escrowEligible: true, fromOffer: true, addedAt: new Date().toISOString()
                    };
                    try {
                        skh.myCart = (typeof skh.smartCartItems === 'function') ? skh.smartCartItems() : (skh.myCart || []);
                        var exists = skh.myCart.some(function (x) {
                            return (x.orderId && x.orderId === of.orderId) || (x.offerId && x.offerId === offerId);
                        });
                        if (!exists) { skh.myCart.push(item); if (typeof skh.smartCartSave === 'function') skh.smartCartSave(); addedAny = true; }
                        offerCartDone[offerId] = true;
                    } catch (e2) { /* ignore */ }
                });
                if (addedAny) {
                    offerCartPersist();
                    var badge = document.getElementById('cartBadge');
                    if (badge) { badge.style.display = 'flex'; badge.innerText = (skh.myCart || []).length; }
                }
            }, function () { /* kimya — mtandao ukirudi onSnapshot itarudia */ });
        } catch (e) { /* ignore */ }
    };

    /* ============================================================
       [NEGO ENGINE 2026-09] COMMERCE CONTEXT ANCHOR + injini ya amri.
       Anchor ndiyo sehemu MOJA inayoonyesha hali ya biashara na vitendo
       halali (spec §27, §28, §38). Inasikiliza `negotiations` za mazungumzo
       haya na oda husika — na inajirekebisha yenyewe.
       ============================================================ */
    skh.negoCurrent = null;   // negotiation ya mazungumzo yaliyofunguliwa
    skh.negoOrder = null;     // oda ya negotiation (authoritative state)
    var negoUnsub = null, negoOrderUnsub = null, negoOrderUnsubFor = null;

    // [PHASE 5 FIX] Usafishaji wa listeners zote za negotiation na order kuzuia memory leaks
    function skhNegoUnsubscribeAll() {
        if (negoUnsub) { try { negoUnsub(); } catch (e) {} negoUnsub = null; }
        if (negoOrderUnsub) { try { negoOrderUnsub(); } catch (e) {} negoOrderUnsub = null; }
        if (typeof negoFallbackStop === 'function') negoFallbackStop();
        negoOrderUnsubFor = null;
    }
    window.skhNegoUnsubscribeAll = skhNegoUnsubscribeAll;

    /* [NEGO START CARD 2026-09-15]
       Kadi inayoonekana kabla ya majadiliano kuanza. Inatumia muktadha
       ULIOPO (productCtx/serviceCtx/transportCtx) na kufungua fomu
       ILIYOPO (skhNegoFormOpen). Hakuna negotiation system mpya. */
    /* [NEGO LOCK §21/§22] Cache ya uwekaji wa negotiation wa tangazo (kwa msimu
       huu tu). Kweli iko kwenye doc la tangazo; tunasoma mara moja kwa msimu,
       kisha kadi ya "Bado hamjajadiliana" huonyesha hali ya kufungwa kama
       mmiliki amezima negotiation. Fail-open kwa makosa ya mtandao hapa (kadi
       tu — gate halisi iko MBELE kwenye fomu na kwenye create). */
    var negoAllowedCache = {};
    function negoAllowed(kind, t, cb) {
        var key = kind + ':' + ((t && t.id) || '');
        if (!t || !t.id) { cb(true); return; }
        if (negoAllowedCache[key] !== undefined) { cb(negoAllowedCache[key]); return; }
        if (t.negotiationAllowed !== undefined) {
            negoAllowedCache[key] = t.negotiationAllowed !== false;
            cb(negoAllowedCache[key]); return;
        }
        var col = t.collection || t.collectionName || (kind === 'service' ? 'services' : (kind === 'product' ? 'products' : 'ride_requests'));
        try {
            skh.getDoc(skh.doc(skh.db, col, t.id)).then(function (snap) {
                var allow = true;
                try { allow = !(snap && snap.exists && snap.exists() && (snap.data() || {}).negotiationAllowed === false); } catch (e2) {}
                negoAllowedCache[key] = allow;
                cb(allow);
            }).catch(function () { negoAllowedCache[key] = true; cb(true); });
        } catch (e) { negoAllowedCache[key] = true; cb(true); }
    }
    /* Locked-state: hakuna negotiation, lakini CHAT inabaki inayotumika (§23). */
    function negoIsLocked(kind, t) {
        if (kind === 'product') return false;
        if (!t || !t.id) return false;
        var v = negoAllowedCache[kind + ':' + t.id];
        return v === false;
    }

    /* [TASK K 2026-11] Kadi ya "Bidhaa ... Toa Ofa" inaweza KUONDOLEWA na
       mtumiaji (✕) — inahifadhiwa kwa kipindi cha kikao, na kurudishwa
       ikiwa ataambatanisha bidhaa tena. Hii ni UI-cache tu, hakuna data
       ya backend inayobadilishwa. */
    var negoCardDismissed = {};
    try { negoCardDismissed = JSON.parse(sessionStorage.getItem('skh_nego_card_dismissed') || '{}') || {}; } catch (e) { negoCardDismissed = {}; }
    function saveNegoCardDismissed() {
        try { sessionStorage.setItem('skh_nego_card_dismissed', JSON.stringify(negoCardDismissed)); } catch (e) {}
    }
    function negoCardKey(kind, id) { return kind && id ? (kind + ':' + String(id)) : ''; }
    window.skhChatDismissNegoCard = function (kind, id) {
        var k = negoCardKey(kind, id);
        if (!k) return;
        negoCardDismissed[k] = Date.now();
        saveNegoCardDismissed();
        try { renderCommerceAnchor(); } catch (e) {}
        try {
            skhToast(T('ch_card_removed', 'Kadi imeondolewa. Ambatanisha bidhaa tena kuirudisha.'), 'success', 3200);
        } catch (e2) {}
    };
    window.skhChatRestoreNegoCard = function (kind, id) {
        var k = negoCardKey(kind, id);
        if (!k) return;
        delete negoCardDismissed[k];
        saveNegoCardDismissed();
        try { renderCommerceAnchor(); } catch (e) {}
    };

    function renderStartNegoCard(host) {
        var t = null, kind = null;
        var active = (skh.chatCore || {}).activeCommerce || null;

        // Tangazo lililofungua chat ndiyo authority. Conversation ya jozi moja
        // inaweza kuwa na historia ya product/service/transport zote; priority ya
        // aina ya zamani haipaswi kubadili "Toa Ofa" ya tangazo la sasa.
        if (active && active.kind) {
            kind = active.kind;
            try {
                t = kind === 'transport' ? transportCtx()
                  : kind === 'service' ? serviceCtx()
                  : productCtx();
            } catch (e) { t = null; }
            if (!t || !t.id || (active.id && String(t.id) !== String(active.id))) { t = null; kind = null; }
        }
        if (!kind) {
            try { t = transportCtx(); if (t && t.id) kind = 'transport'; } catch (e2) {}
            if (!kind) { try { t = serviceCtx(); if (t && t.id) kind = 'service'; } catch (e3) {} }
            if (!kind) { try { t = productCtx(); if (t && t.id) kind = 'product'; } catch (e4) {} }
        }

        if (!kind || !t) { host.style.display = 'none'; host.innerHTML = ''; return; }
        if (negoCardDismissed[negoCardKey(kind, t.id)]) { host.style.display = 'none'; host.innerHTML = ''; return; }

        var me = myUid();
        var owner = t.sellerId || t.providerId || null;
        var iAmOwner = !!(me && owner && me === owner);

        var ico = function (n, sz) { return window.skhNavIcon ? window.skhNavIcon(n, sz || 14) : ''; };
        var money = function (v) {
            var n = Number(v);
            if (!isFinite(n) || n <= 0) return 'Maelewano';
            return 'TSh ' + Math.round(n).toLocaleString('en-US');
        };

        var meta = {
            product:   { ic: 'cart',   lbl: 'Bidhaa',  cta: 'Toa Ofa ya Bei' },
            service:   { ic: 'wrench', lbl: 'Huduma',  cta: 'Omba Kadirio / Toa Ofa' },
            transport: { ic: 'truck',  lbl: 'Usafiri', cta: 'Jadili Nauli' }
        }[kind];

        var price = kind === 'transport' ? t.fare : t.price;
        var sub = '';
        if (kind === 'transport' && (t.fromLocation || t.toLocation)) {
            sub = esc(t.fromLocation || '—') + ' &rarr; ' + esc(t.toLocation || '—');
        } else if (t.scope) {
            sub = esc(String(t.scope).slice(0, 60));
        }

        var html = '<div class="ch-startnego">'
            + '<div class="ch-sn-head">' + ico(meta.ic, 13) + ' ' + esc(meta.lbl)
            +   '<span class="ch-sn-tag">Bado hamjajadiliana</span>'
            +   '<button type="button" class="ch-sn-x" title="' + esc(T('ch_remove_card', 'Ondoa kadi hii')) + '" aria-label="' + esc(T('ch_remove_card', 'Ondoa kadi hii')) + '"'
            +     ' onclick="window.skhChatDismissNegoCard(\'' + esc(kind) + '\',\'' + esc(String(t.id)) + '\')">&times;</button>'
            + '</div>'
            + '<div class="ch-sn-title">' + esc(t.title || meta.lbl) + '</div>'
            + (sub ? '<div class="ch-sn-sub">' + sub + '</div>' : '')
            + '<div class="ch-sn-price">' + esc(money(price)) + '</div>';

        // [NEGO LOCK] Soma hali ya kufungwa BOOL sasa (cache), na usahihisha kwa
        // doc-la-tangazo na re-render kama hali imebadilika — usiozigong workflow.
        var lockedNow = (kind !== 'product') && negoIsLocked(kind, t);
        if (kind !== 'product' && t && t.id) {
            var wasLocked = lockedNow;
            negoAllowed(kind, t, function (allow) {
                // Re-render TU kama kusoma doc kumebadilisha uamuzi (epuka
                // infinite loop — cached callback hufika synchronously).
                try { if ((allow === false) !== wasLocked) renderCommerceAnchor(); } catch (e) {}
            });
        }

        if (lockedNow) {
            html += '<div class="ch-sn-note" data-nego-locked="1">🔒 '
                 +  'Negotiation haijaruhusiwa na mmiliki wa tangazo hili. '
                 +  'Bei iliyotangazwa ndiyo sahihi. Chat inafanya kazi bado.</div>';
        } else if (iAmOwner) {
            // [PHASE 5 FIX] Muuzaji hapaswi kujinadi mwenyewe; anasubiri ofa ya mteja au anamwandikia ujumbe kawaida
            html += '<div class="ch-sn-note">' + ico('shop', 13)
                 +  ' Hili ni tangazo lako. Mteja akituma ofa ya bei, utaiona hapa ikiwa na vitufe vya Kubali, Kataa au Counter.</div>';
        } else {
            html += '<div class="ch-sn-note">' + ico('shield-check', 12)
                 +  ' Bei ikikubaliwa hapa, inagandishwa na kulindwa na SokoPay.</div>'
                 +  '<button type="button" class="ch-sn-btn" onclick="window.skhChatStartNego(\'' + kind + '\',this)">'
                 +  ico('tag', 14) + ' ' + esc(meta.cta) + '</button>';
        }
        html += '</div>';

        host.innerHTML = html;
        host.style.display = 'block';
    }

    /* Fichua render ili kadi isasishwe muktadha unapobadilika
       (mf. baada ya startChat kuweka activeChatService/Transport). */
    window.skhChatRefreshNegoCard = function () {
        try { renderCommerceAnchor(); } catch (e) {}
    };

    /** Fungua fomu ya ofa kwa muktadha wa mazungumzo haya */
    window.skhChatStartNego = async function (kind, triggerBtn) {
        var oldHtml = triggerBtn ? triggerBtn.innerHTML : '';
        function finish(ok) {
            if (!triggerBtn) return;
            triggerBtn.disabled = false;
            triggerBtn.removeAttribute('aria-busy');
            triggerBtn.classList.remove('skh-nego-busy', 'skh-nego-error');
            triggerBtn.innerHTML = oldHtml;
            if (!ok) triggerBtn.classList.add('skh-nego-error');
        }
        if (triggerBtn) {
            triggerBtn.disabled = true; triggerBtn.setAttribute('aria-busy', 'true');
            triggerBtn.classList.add('skh-nego-busy'); triggerBtn.textContent = 'Inafungua…';
        }
        var t = null;
        try {
            t = kind === 'transport' ? transportCtx()
              : kind === 'service' ? serviceCtx()
              : productCtx();
        } catch (e) {}
        if (!t || !t.id) { skhToast('Hatujapata bidhaa/huduma ya kujadili.', 'info', 3000); finish(false); return; }
        if (kind !== 'product' && negoIsLocked(kind, t)) {
            skhToast('Negotiation haijaruhusiwa kwa tangazo hili. Bei ni ile iliyotangazwa — unaweza kuzungumza bado.', 'info', 4200);
            finish(false); return;
        }
        if (typeof window.skhNegoFormOpen !== 'function') {
            skhToast('Fomu ya majadiliano haipatikani kwa sasa.', 'error');
            finish(false); return;
        }
        var entity = Object.assign({}, t, {
            collection: t.collection || t.collectionName ||
                        (kind === 'service' ? 'services' : kind === 'transport' ? 'ride_requests' : 'products'),
            sellerId: t.sellerId || t.providerId || null,
            sellerName: t.sellerName || t.providerName || ''
        });
        var result = await window.skhNegoFormOpen({ type: kind, entity: entity });
        finish(!!(result && result.ok));
        return result;
    };

    function ensureCommerceAnchor() {
        var composer = document.getElementById('chatComposer');
        if (!composer) return null;
        var host = document.getElementById('chatCommerceAnchor');
        if (!host) {
            host = document.createElement('div');
            host.id = 'chatCommerceAnchor';
            host.style.display = 'none';
            composer.parentElement.insertBefore(host, composer);
        }
        return host;
    }
    window.skhEnsureCommerceAnchor = ensureCommerceAnchor;
    window.skhIngestLatestNegoFromMsgs = ingestLatestNegoFromMsgs;

    function updateConvCommerce(convId, patch) {
        if (!convId) return;
        try {
            skh.getDoc(skh.doc(skh.db, 'conversations', convId)).then(function (cs) {
                var rel = (cs && cs.exists && cs.exists()) ? cs.data().related || {} : {};
                var commerce = Object.assign({}, rel.commerce || {}, patch);
                skh.updateDoc(skh.doc(skh.db, 'conversations', convId), { 'related.commerce': commerce }).catch(function () {});
            }).catch(function () {});
        } catch (e) { /* best-effort */ }
    }

    // Mnunuzi: makubaliano yaliyofikiwa → weka kipengee kwenye cart (idempotent).
    var negoCartDone = {};
    try { negoCartDone = JSON.parse(skh.localStorage.getItem('sokohai_nego_cart_done') || '{}') || {}; } catch (e) {}
    function negoCartPersist() { try { skh.localStorage.setItem('sokohai_nego_cart_done', JSON.stringify(negoCartDone)); } catch (e) {} }
    function negoMaybeAddToCart(nego) {
        if (!nego || !nego.negotiationId) return;
        var st = nego.currentState;
        if (st !== 'AGREEMENT' && st !== 'FINAL_AGREEMENT') return;
        if (nego.orderId) return; // oda tayari imefungwa
        if (nego.buyerId !== myUid()) return;
        // [COMMERCE 2026-09] Huduma/usafiri huenda kwenye order/booking yao,
        // SI kwenye cart ya bidhaa (spec §6/§12 — sio Product workflow).
        if (nego.commerceType && nego.commerceType !== 'product') return;
        var ver = nego.agreementVersion || 1;
        var key = nego.negotiationId + '_' + ver;
        if (negoCartDone[key]) return;
        var item = {
            id: nego.productId, title: nego.productTitle || 'Bidhaa',
            price: Number(nego.currentUnitPrice || 0), image: nego.productImage || '',
            qty: Math.max(1, parseInt(nego.quantity, 10) || 1),
            sellerId: nego.sellerId, sellerName: nego.sellerName || '',
            negotiationId: nego.negotiationId, agreementVersion: ver,
            escrowEligible: true, fromOffer: true, addedAt: new Date().toISOString()
        };
        try {
            skh.myCart = (typeof skh.smartCartItems === 'function') ? skh.smartCartItems() : (skh.myCart || []);
            var exists = skh.myCart.some(function (x) {
                return (x.negotiationId && x.negotiationId === nego.negotiationId && x.agreementVersion === ver)
                    || (x.orderId && x.orderId === nego.orderId);
            });
            if (!exists) { skh.myCart.push(item); if (typeof skh.smartCartSave === 'function') skh.smartCartSave(); }
            negoCartDone[key] = true;
            negoCartPersist();
            var badge = document.getElementById('cartBadge');
            if (badge) { badge.style.display = 'flex'; badge.innerText = skh.myCart.length; }
        } catch (e) { /* ignore */ }
    }

    function negoCtx() {
        var nego = skh.negoCurrent || null;
        var me = myUid();
        return {
            iAmBuyer: !!(nego && nego.buyerId === me),
            iAmSeller: !!(nego && nego.sellerId === me),
            order: skh.negoOrder || null
        };
    }

    function renderCommerceAnchor() {
        var host = ensureCommerceAnchor();
        if (!host) return;
        var nego = skh.negoCurrent;
        /* [FIX 2026-09-15] TATIZO LILILOKUWEPO:
           Bila negotiation, anchor ilifichwa KABISA — hivyo mtumiaji
           akichati na mtoa huduma/msafirishaji aliona ujumbe wa kawaida tu
           ("Habari, nimevutiwa na huduma yenu"), bila njia yoyote ya
           kuanzisha majadiliano rasmi.

           Sasa: hakuna negotiation LAKINI kuna muktadha (bidhaa/huduma/
           usafiri) -> onyesha kadi ya KUANZISHA majadiliano. */
        if (!nego) { renderStartNegoCard(host); return; }
        var N = (window.skhNego && window.skhNego) || null;
        var st = nego.currentState || 'DRAFT';
        var label = skhGlossLabel(st, 'nego', (N && N.STATE_LABELS && N.STATE_LABELS[st]) ? N.STATE_LABELS[st] : st);
        var order = skh.negoOrder;
        var ctype = nego.commerceType || 'product';
        var title = (N && N.commerceTitleOf) ? N.commerceTitleOf(nego) : (nego.productTitle || nego.serviceTitle || nego.transportTitle || 'Bidhaa');
        var prefixIco = ctype === 'service' ? 'wrench' : (ctype === 'transport' ? 'truck' : 'cart');
        var prefix = (window.skhNavIcon ? window.skhNavIcon(prefixIco, 13) + ' ' : '') + (ctype === 'service' ? T('anchor_service', 'Huduma #') : (ctype === 'transport' ? T('anchor_trip', 'Safari #') : T('anchor_order', 'Oda #')));
        // [NEGO ENGINE 2026-09] Anchor ni STRIP TULIVU (spec §27–28): hali +
        // oda + malipo + usafirishaji + viungo vya kuangalia/kufuatilia.
        // VITUFE vya majadiliano vinaishi KWENYE kadi ya negotiation NDANI ya chat.
        var html = '<div class="ch-anchor">'
            + '<div class="ch-anchor-head">' + label + ' <span class="ch-anchor-prod">· ' + esc(title) + '</span></div>';
        if (order && order.id) {
            var pay = order.paymentStatus || 'pending';
            var payLabel = (window.skhNavIcon ? window.skhNavIcon(pay === 'paid' ? 'shield-check' : 'clock', 13) + ' ' : '')
                + (pay === 'paid' ? T('anchor_paid', 'Imelipwa (SokoPay Protected)') : T('st_del_PAYMENT_PENDING', 'Inasubiri Malipo'));
            // [COMMERCE 2026-09] Hali ya uwasilishaji/utekelezaji inategemea aina.
            var delLabel = '';
            var del;
            if (ctype === 'service') {
                del = order.serviceStatus || '';
                var sdl = skhGlossLabel(del, 'delivery', (N && N.SERVICE_STATUS_LABELS && N.SERVICE_STATUS_LABELS[del]) ? N.SERVICE_STATUS_LABELS[del] : del);
                delLabel = del ? esc(String(sdl)) : '';
            } else if (ctype === 'transport') {
                del = order.transportStatus || '';
                var tdl = skhGlossLabel(del, 'delivery', (N && N.TRANSPORT_STATUS_LABELS && N.TRANSPORT_STATUS_LABELS[del]) ? N.TRANSPORT_STATUS_LABELS[del] : del);
                delLabel = del ? esc(String(tdl)) : '';
            } else {
                del = order.deliveryStatus || order.status || '';
                if (del && del !== 'payment_pending') {
                    var dl = skhGlossLabel(del, 'delivery', (N && N.ORDER_STATUS_LABELS && N.ORDER_STATUS_LABELS[del]) ? N.ORDER_STATUS_LABELS[del] : del);
                    delLabel = esc(String(dl));
                }
            }
            var oid = String(order.orderId || order.id);
            html += '<div class="ch-anchor-order">' + prefix + esc(oid) + ' · ' + payLabel + (delLabel ? ' · ' + delLabel : '') + '</div>';
            var aIc = function (n) { return window.skhNavIcon ? window.skhNavIcon(n, 14) : ''; };
            html += '<div class="ch-anchor-links">'
                + '<button type="button" class="ch-nego-btn" onclick="window.skhChatViewOrder()">' + aIc('clipboard') + '<span>' + T('ch_view_order', 'Fikia Oda') + '</span></button>'
                + (ctype === 'transport' ? '<button type="button" class="ch-nego-btn" onclick="window.skhChatTrackBooking()">' + aIc('map') + '<span>' + T('ch_track', 'Fuatilia') + '</span></button>' : '')
                + (ctype === 'product' ? '<button type="button" class="ch-nego-btn" onclick="window.skhChatTrackOrder()">' + aIc('map') + '<span>' + T('ch_track', 'Fuatilia') + '</span></button>' : '')
                + '</div>';
            if (order.adjustments && order.adjustments.length) {
                order.adjustments.forEach(function (a) {
                    html += '<div class="ch-anchor-adj">' + aIc('plus') + ' ' + esc(a.productTitle || 'Bidhaa') + ' +' + esc(String(a.quantity || 0))
                        + ' · TSh ' + esc(Number(a.amount || 0).toLocaleString()) + ' · ' + (a.paymentStatus === 'paid' ? (aIc('shield-check') + ' imelipwa') : (aIc('clock') + ' inasubiri malipo')) + '</div>';
                });
            }
        } else if (nego.currentState && N && N.STATE_LABELS) {
            // Bado hakuna oda — onyesha terms za majadiliano kwa ufupi (type-aware).
            // [FIX] commerceTermsHtml = HTML salama (values zimeachiliwa).
            var thtml = (N && N.commerceTermsHtml) ? N.commerceTermsHtml(nego) : [];
            if (thtml.length) {
                html += '<div class="ch-anchor-terms">' + thtml.join(' · ') + '</div>';
            } else {
                var qty = nego.quantity || 1;
                var unit = nego.currentUnitPrice != null ? Number(nego.currentUnitPrice) : null;
                if (unit != null) {
                    html += '<div class="ch-anchor-terms">Kiasi: <b>' + esc(String(qty)) + '</b>'
                        + ' · Bei: <b>TSh ' + esc(unit.toLocaleString()) + '</b>/pc</div>';
                }
            }
        }
        html += '</div>';
        host.style.display = 'block';
        host.innerHTML = html;
    }

    // [SELLER FIX 2026-09] Vuta negotiation kwa IDs za conversation NA kwa jozi ya washiriki
    // ili hata mazungumzo yakianza kwenye muktadha tofauti, ofa ya mnunuzi ifike kwa muuzaji mara moja.
    async function negoFallbackFetch(convId) {
        try {
            var docs = await negoFallbackQuery(convId);
            docs = docs.filter(negotiationMatchesActiveCommerce);
            if (!docs.length) return null;
            docs.sort(negoDocsCmp);
            return docs[0];
        } catch (e) { return null; }
    }
    function negoDocsCmp(a, b) { return String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')); }
    async function negoFallbackQuery(convId) {
        var me = myUid();
        var partner = (skh.chatCore || {}).partnerUid || skh.currentChatUid;
        var extras = ((skh.chatCore || {}).extraConvIds || lastMergedConvIds || []).slice(0, 9);
        var ids = [convId].concat(extras.filter(function (x) { return x && x !== convId; }));
        var docs = [];
        var seen = {};

        function addDoc(d) {
            if (d && !seen[d.id]) {
                seen[d.id] = true;
                docs.push(Object.assign({}, d.data(), { id: d.id }));
            }
        }

        try {
            var q = skh.query(skh.collection(skh.db, 'negotiations'), skh.where('conversationId', 'in', ids), skh.limit(30));
            var snap = await skh.getDocs(q);
            if (snap && snap.forEach) snap.forEach(addDoc);
        } catch (e) {}

        /* Pair-wide fallback imeondolewa: ilikuwa inaweza kuleta negotiation ya
           bidhaa/huduma nyingine ya watu hawa hawa. Legacy recovery inatumia
           conversation IDs zilizothibitishwa pekee. */
        return docs;
    }

    // [NEGO DIALOGUE FIX 2026-09] MSIKILIZAJI wa muda halisi:
    // Husikiliza negotiation kupitia conversationId na washiriki (buyer/seller).
    var negoFallbackUnsubs = [];
    function negoFallbackSubscribe(convId) {
        negoFallbackStop();
        try {
            var me = myUid();
            var partner = (skh.chatCore || {}).partnerUid || skh.currentChatUid;
            var extras = ((skh.chatCore || {}).extraConvIds || lastMergedConvIds || []).slice(0, 9);
            var ids = [convId].concat(extras.filter(function (x) { return x && x !== convId; }));

            var handleSnap = function (snap) {
                if ((skh.chatCore || {}).convId !== convId) return;
                var docs = [];
                if (snap && snap.forEach) snap.forEach(function (d) { docs.push(Object.assign({}, d.data(), { id: d.id })); });
                docs = docs.filter(negotiationMatchesActiveCommerce);
                if (!docs.length) return;
                docs.sort(negoDocsCmp);
                var n = docs[0];
                var cur = skh.negoCurrent;
                if (!cur || cur.negotiationId !== n.negotiationId || negoNewer(n, cur)) {
                    adoptNego(n, convId);
                }
            };

            var q = skh.query(skh.collection(skh.db, 'negotiations'), skh.where('conversationId', 'in', ids), skh.limit(30));
            var unsub = skh.onSnapshot(q, handleSnap, function (err) { chatLog('CHAT_NEGOTIATION', err, { conversationId: convId, phase: 'fallback_listener' }); });
            negoFallbackUnsubs.push(unsub);

            // Hakuna listeners za pair-wide; query hii moja ndiyo legacy authority.
        } catch (e) { chatLog('CHAT_NEGOTIATION', e, { conversationId: convId, phase: 'fallback_subscribe' }); }
    }
    function negoFallbackStop() {
        if (negoFallbackUnsubs && negoFallbackUnsubs.length) {
            negoFallbackUnsubs.forEach(function (u) { try { if (typeof u === 'function') u(); } catch (e) {} });
            negoFallbackUnsubs = [];
        }
    }

    // [ORDER FIX] Hakikisha tunasikiliza oda ya majadiliano (huundwa baada ya
    // makubaliano, hivyo listener ya zamani inaweza kukosa orderId). Inaitwa
    // na adoptNego NA na renderer ya kadi (upande wa muuzaji, snapshot pekee).
    // [COMMERCE 2026-09] Oda inapohamia 'held' (malipo yamelindwa escrow),
    // tuma tukio la mfumo kwenye thread ili Pande ZOTE zione hatua. Mnunuzi
    // ndiye hutuma (ndiye mlipaji); server IPN hufanya kazi ikiwa hayuko mtandaoni.
    var negoPayEventsSent = {};
    function orderPaidSnapshot(order, nego) {
        order = order || {};
        nego = nego || {};
        var kind = order.commerceType || nego.commerceType || 'product';
        var qty = Number(order.quantity != null ? order.quantity : (nego.quantity || 1));
        var unit = Number(order.unitPrice != null ? order.unitPrice
            : (nego.currentUnitPrice != null ? nego.currentUnitPrice : 0));
        var amount = Number(order.amount != null ? order.amount : Math.round(unit * qty));
        var title = order.itemTitle
            || ((window.skhNego && window.skhNego.commerceTitleOf) ? window.skhNego.commerceTitleOf(nego) : 'Oda');
        return {
            orderId: order.orderId || order.id,
            orderNumber: order.orderNumber || null,
            commerceType: kind,
            itemsSummary: { kind: kind, title: title, quantity: qty, unitPrice: unit, amount: amount },
            amount: amount,
            totalAmount: amount,
            currency: order.currency || nego.currency || 'TSh',
            paymentStatus: 'paid',
            status: 'held',
            protected: true,
            paymentProtectedAt: order.paidAt || order.heldAt || nowIso(),
            negotiationId: order.negotiationId || nego.negotiationId || null,
            conversationId: order.conversationId || nego.conversationId || null,
            sellerId: order.sellerId || nego.sellerId || null,
            buyerId: order.buyerId || nego.buyerId || null
        };
    }

    async function maybePostPaymentProtected(order, nego) {
        /* [REPAIR 2026-10 H6] Tukio la "SokoPay Imelindwa" ni la SERVER pekee
           (postOrderPaymentProtectedEvent, likiandikwa na settlePesaPalPayment
           au sokopayLinkWalletPay). Firestore rules zinakataa kadi hii kutoka
           kwa kivinjari, kwa hiyo hapa hatutumi kitu. */
        return;
        if (!order || !(order.orderId || order.id)) return;
        var oid = String(order.orderId || order.id);
        if (negoPayEventsSent[oid]) return;
        var me = myUid();
        // Mnunuzi (mlipaji) ndiye hutuma tukio hili kutoka upande wa client.
        if (!nego || nego.buyerId !== me) return;
        var convId = nego.conversationId || (skh.chatCore && skh.chatCore.convId) || order.conversationId;
        if (!convId) return;
        try {
            // Dup-check: server IPN au kifaa kingine kinaweza kuwa keshatuma.
            var existing = false;
            var q = skh.query(skh.collection(skh.db, 'conversations/' + convId + '/messages'),
                skh.where('orderRef.orderId', '==', oid), skh.limit(20));
            var qs = await skh.getDocs(q);
            qs.forEach(function (d) {
                var m = d.data() || {};
                if (m.type === 'order' && m.orderSnapshot && m.orderSnapshot.protected === true) existing = true;
            });
            if (existing) { negoPayEventsSent[oid] = true; return; }
            negoPayEventsSent[oid] = true;
            await sendInternal('', {
                conversationId: convId, partnerUid: nego.sellerId, type: 'order', system: true,
                docId: 'payprot_' + oid,
                order: { orderId: oid, snapshot: orderPaidSnapshot(order, nego) }
            });
        } catch (e) { console.warn('[chat] payment_protected event failed', e); }
    }

    function ensureOrderSubscription(nego) {
        if (!nego || !nego.orderId || !skh.db) return;
        if (negoOrderUnsubFor === nego.orderId && negoOrderUnsub) return;
        if (negoOrderUnsub) { try { negoOrderUnsub(); } catch (e) {} negoOrderUnsub = null; }
        try {
            var oid = nego.orderId;
            // Anza 'false': snapshot ya kwanza ikiwa tayari 'held', hook ya
            // tukio hufanya dup-check yenyewe (server IPN huenda ikeshafunga).
            var wasPaid = false;
            negoOrderUnsubFor = oid;
            negoOrderUnsub = skh.onSnapshot(skh.doc(skh.db, 'orders', oid), function (os) {
                var live = (os && os.exists && os.exists()) ? Object.assign({ id: os.id }, os.data()) : null;
                skh.negoOrder = live;
                if (live && window.skhNego && window.skhNego.orderIsPaid && window.skhNego.orderIsPaid(live)) {
                    // Mara ya KWANZA tu inapoingia 'held' — tuma tukio escrow.
                    if (!wasPaid) maybePostPaymentProtected(live, nego);
                    wasPaid = true;
                } else {
                    wasPaid = !!(live && window.skhNego && window.skhNego.orderIsPaid && window.skhNego.orderIsPaid(live));
                }
                renderCommerceAnchor();
                renderChatStream();
            }, function () { /* ruhusu snapshot ya kadi ibaki */ });
        } catch (e) { /* bila db ya moja kwa moja, snapshot ya kadi inatosha */ }
    }

    function adoptNego(nego, convId) {
        skh.negoCurrent = nego;
        if (nego) {
            negoMaybeAddToCart(nego);
            updateConvCommerce(convId, { negotiationId: nego.negotiationId, productId: nego.productId || null, serviceId: nego.serviceId || null, transportId: nego.transportId || null, commerceType: nego.commerceType || 'product', sellerId: nego.sellerId });
            ensureOrderSubscription(nego);
        }
        renderCommerceAnchor();
        renderChatStream();
        skhNegoMaybeRemind(convId);
    }

    window.skhNegoListen = function (convId) {
        if (!convId || !skh.db) return;
        if (typeof skhNegoUnsubscribeAll === 'function') skhNegoUnsubscribeAll();
        var triedFallback = false;
        var startFallback = function () {
            if (triedFallback) return;
            triedFallback = true;
            if (negoUnsub) { try { negoUnsub(); } catch (e) {} negoUnsub = null; }
            negoFallbackSubscribe(convId);
            negoFallbackFetch(convId).then(function (n) {
                if (n) {
                    var cur = skh.negoCurrent;
                    if (!cur || cur.negotiationId !== n.negotiationId || negoNewer(n, cur)) adoptNego(n, convId);
                }
            }).catch(function () {});
        };
        try {
            // [PHASE 5 FIX] Query ya single-field index kwenye conversationId haihitaji composite index!
            // Kupanga (sort) kunafanyika client-side kupitia negoDocsCmp ili kuzuia Firestore error ya missing index.
            var q = skh.query(skh.collection(skh.db, 'negotiations'), skh.where('conversationId', '==', convId), skh.limit(10));
            negoUnsub = skh.onSnapshot(q, function (snap) {
                if ((skh.chatCore || {}).convId !== convId) return;
                var docs = [];
                if (snap && snap.forEach) snap.forEach(function (d) { docs.push(Object.assign({}, d.data(), { id: d.id })); });
                docs = docs.filter(negotiationMatchesActiveCommerce);
                if (docs.length > 0) {
                    docs.sort(negoDocsCmp);
                    adoptNego(docs[0], convId);
                } else if (!triedFallback && (skh.chatCore || {}).extraConvIds && (skh.chatCore.extraConvIds || []).length) {
                    adoptNego(null, convId);
                    startFallback();
                } else {
                    adoptNego(null, convId);
                }
            }, function (err) {
                if ((skh.chatCore || {}).convId !== convId) return;
                chatLog('CHAT_NEGOTIATION', err, { conversationId: convId, phase: 'primary_listener' });
                renderCommerceAnchor();
                renderChatStream();
                startFallback();
            });
        } catch (e) { startFallback(); }
    };

    // [REMINDER §35] Kumbusha mhusika anayesubiriwa (spec §35) — Firestore-native
    // (hakuna functions): mshiriki yeyote anaweza kugundua majadiliano yamekaa
    // na kumkumbusha mwenzake. Idempotent kupitia `lastReminderAt` + guard ya ndani.
    var negoRemindAttempt = {};
    function skhNegoMaybeRemind(convId) {
        try {
            var N = window.skhNego;
            var nego = skh.negoCurrent;
            if (!N || !nego || !nego.negotiationId || !nego.waitingForUserId) return;
            if (!N.reminderDue || !N.reminderDue(nego, nowIso())) return;
            var lastAttempt = negoRemindAttempt[nego.negotiationId] || 0;
            if (Date.now() - lastAttempt < 60000) return;
            negoRemindAttempt[nego.negotiationId] = Date.now();
            var waitingId = nego.waitingForUserId;
            var core = skh.chatCore || {};
            var cid = convId || core.convId;
            if (!cid || !core.partnerUid) return;
            var lines = N.reminderLines ? N.reminderLines(nego) : ('⏰ Kumbusho — una zamu ya kujibu.');
            // 1) idempotency — andika lastReminderAt (best-effort).
            try {
                skh.updateDoc(skh.doc(skh.db, 'negotiations', nego.negotiationId), {
                    lastReminderAt: nowIso(), lastReminderActorId: myUid()
                }).catch(function () {});
            } catch (e) {}
            // 2) arifa kwa anayesubiriwa (reuse `notifications`) — si kujiarifu mwenyewe.
            if (waitingId !== myUid()) {
                notify(waitingId, '⏰ Kumbusho la Majadiliano', lines, 'negotiation', {
                    negotiationId: nego.negotiationId, conversationId: cid
                });
            }
            // 3) tukio la mfumo kwenye chat (sio ujumbe wa kawaida).
            sendInternal(lines, { conversationId: cid, partnerUid: core.partnerUid, system: true, reminder: true });
        } catch (e) { /* ignore */ }
    }

    /* ================================================================
       [NEGO CLICK FIX 2026-09-17] Root cause: click za majadiliano zilikuwa
       "zikikwama" — mtumiaji anabonyeza Kubali/Counter/Badilisha njia na
       kitafanya chochote kwa sekunde 4-15 (mtandao wa simu: callable ina-
       subiriwa kabisa kabla native fallback; hakuna busy state; na after
       success kadi haichorwi hadi ujumbe wa mfumo umalize kuongezwa).
       1) BUSY GUARD: amri 1 kwa wakati — vitufe vyote vya nego vina-
          disabled mara moja (kuzuia mara-mbili: version conflicts/oda mbili).
       2) TIMEOUT RACE: callable isipojibu ndani ya sekunde 4.5 → native
          fallback papo hapo + _fnMissing[name] ifatiwe ili clicks zinazo-
          fuata ziende native MARA MOJA (bila kusubiri tena).
       3) RENDER-FIRST: mabadiliko yanapoingia, kadi + anchor hutawazwa
          KWANZE — si baada ya rundi la Firestore.
       ================================================================ */
    var _negoCmdBusy = {};
    function negoButtonsDisable(on) {
        try {
            document.querySelectorAll('.ch-nego-btn').forEach(function (b) {
                b.disabled = !!on;
                b.classList.toggle('skh-nego-busy', !!on);
            });
        } catch (e) { /* DOM haipo */ }
    }
    function negoGuardAcquire(key) {
        var at = _negoCmdBusy[key] || 0;
        // Hakikisha guard za zamani (crash ya async) hazifungi milele.
        if (at && (Date.now() - at) < 30000) return false;
        _negoCmdBusy[key] = Date.now();
        negoButtonsDisable(true);
        return true;
    }
    function negoGuardRelease(key) {
        delete _negoCmdBusy[key];
        negoButtonsDisable(false);
    }
    function cfCallRace(name, fn, data) {
        return new Promise(function (resolve, reject) {
            var settled = false;
            var timer = setTimeout(function () {
                if (settled) return;
                settled = true;
                // Function haijajibu — itibu kama 'haipo' kwa dakika 10
                // (native path ni mioo kamili ya function).
                try { skh._fnMissing = skh._fnMissing || {}; skh._fnMissing[name] = Date.now(); } catch (e) {}
                try { skh.functionsDown = true; skh.functionsDownSince = skh.functionsDownSince || Date.now(); } catch (e) {}
                var err = new Error('Cloud Functions hazipatikani kwa muda huu (timeout).');
                err.code = 'unavailable';
                err.fnDown = true;
                reject(err);
            }, 4500);
            Promise.resolve(fn(data)).then(
                function (v) { if (settled) return; settled = true; clearTimeout(timer); resolve(v); },
                function (err) { if (settled) return; settled = true; clearTimeout(timer); reject(err); }
            );
        });
    }

    /* ================================================================
       [QUOTA GUARD 2026-09-17] "Quota exceeded" Firestore (free plan sindano)
       ilikuwa ikitimuliwa kama alert("Quota exceeded.") kavu — na click
       inaendelea kugonga server tena (refresh-loop kusogea kwenye zaidi).
       Sasa:
       1) Quota hit → andika `skh._fsQuotaUntil` (backoff 45s), onyesha
          taarifa ya pendo kwa Kiswahili (toast si alert).
       2) Click zote za negotiation kwa muda huo hushindwa MARA MOJA bila
          kugusa network kabisa (hazirudii quota).
       3) Listener refresh HAIJAWASHWA baada ya quota — itasogea kurudi
          lake mara moja quota irudi (hadina haja).
       ================================================================ */
    function isQuotaError(e) {
        if (!e) return false;
        var code = (e.code || '') + ' ' + (e.message || '');
        return /resource-exhausted|quota[_-]?exceeded|quota\s*exceeded|daily\s*limit|beyond\s*limit/i.test(code);
    }
    function quotaGuardHit(e) {
        if (!isQuotaError(e)) return false;
        try { skh._fsQuotaUntil = Date.now() + 45000; } catch (er) {}
        return true;
    }
    function skhQuotaActive() {
        return !!(skh._fsQuotaUntil && Date.now() < skh._fsQuotaUntil);
    }
    function quotaNotice() {
        var msg = T('ch_quota', 'Huduma za server zimepunguzwa kwa muda (quota ya kisasa imefika kikomo). Jaribu tena baada ya dk 1-2.');
        try {
            if (typeof window.sokohaiToast === 'function') window.sokohaiToast(msg, 'warn', 6000);
            else alert(msg);
        } catch (e) {}
    }

    // Amri moja kutoka anchor/vitufe → negotiationAction (server-authoritative).
    window.skhNegoCommand = async function (cmd, payload, actionBtn) {
        if (!skh.requireAuth()) return { ok: false, error: 'auth' };
        payload = payload || {};
        function actionState(kind, text) {
            if (!actionBtn) return;
            var label = actionBtn.querySelector ? actionBtn.querySelector('span') : null;
            if (!actionBtn.dataset.skhLabel) actionBtn.dataset.skhLabel = label ? label.textContent : actionBtn.textContent;
            actionBtn.classList.remove('skh-nego-busy', 'skh-nego-success', 'skh-nego-error');
            actionBtn.removeAttribute('aria-busy');
            if (kind === 'loading') { actionBtn.disabled = true; actionBtn.classList.add('skh-nego-busy'); actionBtn.setAttribute('aria-busy', 'true'); }
            if (kind === 'success') { actionBtn.disabled = true; actionBtn.classList.add('skh-nego-success'); }
            if (kind === 'error') { actionBtn.disabled = false; actionBtn.classList.add('skh-nego-error'); }
            var out = text || actionBtn.dataset.skhLabel;
            if (label) label.textContent = out; else actionBtn.textContent = out;
        }
        var N = window.skhNego || null;
        var nego = skh.negoCurrent || null;
        var negoId = payload.negotiationId || (nego && nego.negotiationId) || null;
        if (!negoId) { alert(T('ch_no_product', 'Hakuna majadiliano ya biashara bado.')); return; }

        // Vitendo vinavyohitaji maelezo zaidi kabla ya kupelekwa server.
        // [_DIRECT FIX 2026-09] `_direct: true` inamaanisha data tayari
        // imekusanywa na fomu/modal — usirudi kwenye modal (kuzuia mzunguko).
        if (!payload._direct) {
            if (cmd === 'COUNTER_OFFER' || cmd === 'COUNTER_QUANTITY_CHANGE') return window.skhNegoOpenCounter({ negotiationId: negoId, mode: cmd === 'COUNTER_QUANTITY_CHANGE' ? 'quantity' : 'offer' });
            if (cmd === 'REQUEST_QUANTITY_CHANGE' || cmd === 'REQUEST_ADDITIONAL_ITEMS') return window.skhNegoOpenQuantity({ negotiationId: negoId, isAdditional: (cmd === 'REQUEST_ADDITIONAL_ITEMS') });
            if (cmd === 'CHANGE_SCOPE' || cmd === 'REQUEST_SCOPE_CHANGE' || cmd === 'COUNTER_SCOPE_CHANGE') return window.skhNegoOpenScope({ negotiationId: negoId, isRequest: (cmd === 'REQUEST_SCOPE_CHANGE'), isCounter: (cmd === 'COUNTER_SCOPE_CHANGE') });
            if (cmd === 'CHANGE_ROUTE' || cmd === 'REQUEST_ROUTE_CHANGE' || cmd === 'COUNTER_ROUTE_CHANGE') return window.skhNegoOpenRoute({ negotiationId: negoId, isRequest: (cmd === 'REQUEST_ROUTE_CHANGE'), isCounter: (cmd === 'COUNTER_ROUTE_CHANGE') });
            if (cmd === 'CREATE_ORDER' || cmd === 'CREATE_BOOKING') return window.skhNegoCreateOrder({ negotiationId: negoId });
        }
        if (cmd === 'SEND_OFFER') return window.skhChatMakeOffer();

        // [NEGO CLICK FIX] amri 1 kwa wakati + busy state la papo hapo.
        var _guardKey = negoId + '::' + cmd;
        if (!negoGuardAcquire(_guardKey)) return { ok: false, error: 'busy' };
        actionState('loading', 'Inashughulikia…');
        // [QUOTA GUARD] Quota imeshika? shindwa MARA moja — usigusi network.
        if (skhQuotaActive()) { negoGuardRelease(_guardKey); actionState('error', 'Jaribu tena'); quotaNotice(); return { ok: false, error: 'quota' }; }
        var fn = cfCallable('negotiationAction');
        var core = skh.chatCore || {};
        var commandId = cmd + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
        var commandOk = false;
        try {
            var r = null;
            if (!fn) throw Object.assign(new Error('NO_FUNCTIONS'), { code: 'unavailable' });
            var res = await cfCallRace('negotiationAction', fn, {
                negotiationId: negoId,
                command: cmd,
                price: payload.price,
                quantity: payload.quantity,
                scope: payload.scope,
                scopeUnit: payload.scopeUnit,
                deadline: payload.deadline,
                location: payload.location,
                requirements: payload.requirements,
                route: payload.route,
                pickupDate: payload.pickupDate,
                pickupTime: payload.pickupTime,
                vehicleType: payload.vehicleType,
                packageDescription: payload.packageDescription,
                packageQuantity: payload.packageQuantity,
                specialRequirements: payload.specialRequirements,
                expectedVersion: payload.expectedVersion != null ? payload.expectedVersion : (nego ? nego.version : null),
                commandId: commandId
            });
            r = res && res.data;
            if (!r || !r.ok) throw Object.assign(new Error((r && r.error) || 'Imeshindwa.'), { code: (r && r.code) || null });
            await negoApplySuccess(r, core);
            commandOk = true;
            return { ok: true, status: r.status };
        } catch (e) {
            if (isFunctionsDown(e)) {
                // FIREBASE-NATIVE fallback — hakuna Cloud Functions.
                var nr = await window.skhNegoNativeCommand(cmd, {
                    negotiationId: negoId, quantity: payload.quantity, price: payload.price,
                    scope: payload.scope, scopeUnit: payload.scopeUnit, deadline: payload.deadline,
                    location: payload.location, requirements: payload.requirements,
                    route: payload.route, pickupDate: payload.pickupDate, pickupTime: payload.pickupTime,
                    vehicleType: payload.vehicleType, packageDescription: payload.packageDescription,
                    packageQuantity: payload.packageQuantity, specialRequirements: payload.specialRequirements
                });
                if (nr && nr.ok) {
                    await negoApplySuccess(nr, core);
                    commandOk = true;
                    return { ok: true, status: nr.status };
                }
                actionState('error', 'Jaribu tena');
                return { ok: false, error: (nr && nr.error) || 'failed' };
            }
            // [QUOTA GUARD] Quota hit: toast yenye maana, bila refresh-loop.
            if (quotaGuardHit(e)) { quotaNotice(); return; }
            var m = (e && e.message) || '';
            // [§19 GENERIC-ALERT FIX 2026-09] Ripoti kiufundi kwa console +
            // ujumbe wa kueleweka wa mtumiaji (si raw Firebase error).
            if (/refresh|imebadilika/i.test(m)) {
                alert(T('ch_offer_stale', 'Ofa hii imebadilika. refresh.'));
            } else if (/^(Imeshindwa|Unknown|Internal error|UNAVAILABLE|FAILED_PRECONDITION|PERMISSION_DENIED)/i.test(m)) {
                if (typeof window.skhReportError === 'function') {
                    window.skhReportError('negotiationAction', e, { cmd: cmd, negotiationId: negoId, commandId: commandId, conversationId: core.convId });
                }
                alert(T('nego_send_fail', 'Ombi hili halikuweza kutumwa. Jaribu tena.'));
            } else {
                alert(m || T('ch_offer_fail', 'Imeshindwa.'));
            }
            if (typeof window.skhNegoListen === 'function') { try { window.skhNegoListen((skh.chatCore || {}).convId); } catch (e2) {} }
        } finally {
            negoGuardRelease(_guardKey);
            if (commandOk) actionState('success', '✓ Imekamilika');
            else actionState('error', 'Jaribu tena');
        }
    };

    // Ujumuishaji wa matokeo ya amri (function au native) — kadi + anchor + chat.
    async function negoApplySuccess(r, core) {
        skh.negoCurrent = r.negotiation || skh.negoCurrent;
        // [NEGO CLICK FIX] Chorwgza kadi + anchor KWANZE (mabadiliko tayari
        // yameingia kutoka function/native); kurushi ujumbe wa mfumo hutawazwa
        // baadaye bila kufanya click ionekane imekufa.
        renderCommerceAnchor();
        renderChatStream();
        if (r.status === 'AGREEMENT' || r.status === 'FINAL_AGREEMENT') negoMaybeAddToCart(r.negotiation || skh.negoCurrent);
        await sendInternal('', {
            conversationId: core.convId, partnerUid: core.partnerUid, type: 'negotiation',
            negotiationId: r.negotiationId || (skh.negoCurrent && skh.negoCurrent.negotiationId),
            nego: { snapshot: r.negotiation || skh.negoCurrent },
            system: true
        });
        renderCommerceAnchor();
        renderChatStream();
        if (r.status === 'ORDER_CREATED') {
            alert(T('ch_order_created', 'Oda imefungwa! Lipia sasa kupitia SokoPay.'));
            if (r.orderId) {
                // [COMMERCE 2026-09] reference type-aware → tracking + oda modal sahihi (spec §9).
                var _n = r.negotiation || skh.negoCurrent || {};
                updateConvCommerce(core.convId, {
                    orderId: r.orderId,
                    commerceType: _n.commerceType || 'product',
                    serviceId: _n.serviceId || null,
                    transportId: _n.transportId || null
                });
                // [COMMERCE 2026-09] Tukio la mfumo: "Oda imefungwa — inasubiri malipo"
                // hutumwa kwenye thread ili pande zote zione hatua (bei iliyogandishwa).
                var _snap = orderEventSnapshotFromNego(r.orderId, _n, false);
                sendInternal('', {
                    conversationId: core.convId, partnerUid: core.partnerUid, type: 'order', system: true,
                    order: { orderId: r.orderId, snapshot: _snap }
                }).catch(function (e) { console.warn('[chat] order_created event failed', e); });
            }
            if (typeof window.skhNegoListen === 'function') window.skhNegoListen(core.convId);
        } else if (r.status === 'REJECTED') {
            alert(T('ch_offer_rejected', 'Ofa imekataliwa.'));
        } else if (r.status === 'EXPIRED') {
            alert(T('ch_offer_expired', 'Ofa imeisha muda wake.'));
        }
    }

    // [NEGO DIALOGUE FIX 2026-09] Counter modal — badala ya prompt mbili
    // zilizokatika, fomu MOJA nzuri inayofuata kanuni: IDADI KWANZA, KISHA
    // BEI, na jumla huhesabiwa papo hapo. Kwa usafiri nauli ni ya safari nzima
    // (bila idadi). Inafunguliwa na muuzaji AU mnunuzi.
    // mode: 'offer' (COUNTER_OFFER) au 'quantity' (COUNTER_QUANTITY_CHANGE).
    window.skhNegoOpenCounter = function (negoRef) {
        if (!skh.requireAuth()) return;
        var nego = skh.negoCurrent || null;
        var negoId = (negoRef && negoRef.negotiationId) || (nego && nego.negotiationId) || null;
        if (!negoId) { alert(T('ch_no_product', 'Hakuna majadiliano bado.')); return; }
        var mode = (negoRef && negoRef.mode) || 'offer';
        var isQty = mode === 'quantity';
        var ctype = (nego && nego.commerceType) || 'product';
        var isTransport = ctype === 'transport';
        // Counter ya ombi la kiasi: chaguo-msingi ni kiasi ALICHOOMBA mnunuzi
        // (pendingQuantity), si cha zamani — server nayo hufanya vivyo hivyo.
        var curQty = (nego && (isQty ? (nego.pendingQuantity != null ? nego.pendingQuantity : nego.quantity) : nego.quantity)) || 1;
        var curPrice = (nego && nego.currentUnitPrice != null) ? nego.currentUnitPrice : '';
        var title = (window.skhNego && window.skhNego.commerceTitleOf)
            ? window.skhNego.commerceTitleOf(nego || {})
            : ((nego && (nego.productTitle || nego.serviceTitle || nego.transportTitle)) || 'Bidhaa');
        var cmd = isQty ? 'COUNTER_QUANTITY_CHANGE' : 'COUNTER_OFFER';
        var ico = function (n, s) { return (window.skhNavIcon ? window.skhNavIcon(n, s || 16) : ''); };
        var headIco = isTransport ? 'truck' : (ctype === 'service' ? 'wrench' : 'package');
        var qtyLabel = ctype === 'service' ? 'Idadi / Vitengo vya kazi' : 'Idadi (Quantity)';

        function counterShell() {
            var old = document.getElementById('skhCounterShell');
            if (old) old.remove();
            var qtyField = isTransport ? ''
                : '<div class="skh-cn-field">'
                + '<label for="skhCnQty">' + ico('hash', 14) + ' ' + esc(T('ch_qty_lbl', qtyLabel)) + ' <span class="skh-cn-req">*</span></label>'
                + '<input id="skhCnQty" type="number" inputmode="numeric" min="1" step="1" value="' + esc(String(curQty || 1)) + '" placeholder="2">'
                + '<div class="skh-cn-err" id="skhCnQtyErr"></div></div>';
            var priceLabel = isTransport ? 'Nauli unayopendekeza (TSh)' : 'Bei unayopendekeza kwa kipande (TSh)';
            var host = document.createElement('div');
            host.innerHTML = '<div class="ch-offer-shell skh-cn-shell" id="skhCounterShell">'
                + '<div class="ch-offer-card skh-cn-card">'
                + '<div class="ch-offer-head skh-cn-head"><b>' + ico(headIco, 17) + ' '
                + esc(isQty ? T('ch_counter_qty', 'Counter ya Kiasi') : T('ch_counter', 'Counter Ofa')) + '</b>'
                + '<button type="button" class="ch-offer-x" aria-label="Funga" onclick="window.skhCounterClose()">' + ico('x', 17) + '</button></div>'
                + '<div class="ch-offer-body skh-cn-body">'
                + '<div class="ch-offer-prod">' + esc(title) + '</div>'
                + qtyField
                + '<div class="skh-cn-field">'
                + '<label for="skhCnPrice">' + ico('wallet', 14) + ' ' + esc(priceLabel) + ' <span class="skh-cn-req">*</span></label>'
                + '<div class="skh-cn-money"><span>TSh</span><input id="skhCnPrice" type="number" inputmode="numeric" min="1" step="100" value="' + esc(String(curPrice || '')) + '" placeholder="68,000"></div>'
                + '<div class="skh-cn-err" id="skhCnPriceErr"></div></div>'
                + (isTransport ? ''
                    : '<div class="skh-cn-total"><span>' + ico('calculator', 14) + ' Jumla</span><b id="skhCnTotal">—</b></div>')
                + '<div class="ch-offer-actions">'
                + '<button type="button" class="ch-offer-btn primary" id="skhCnSend">' + ico('send', 15) + ' ' + esc(T('ch_send', 'Tuma')) + '</button>'
                + '<button type="button" class="ch-offer-btn light" onclick="window.skhCounterClose()">' + esc(T('ch_cancel', 'Ghairi')) + '</button>'
                + '</div></div></div></div>';
            document.body.appendChild(host.firstChild);
        }
        function refreshTotal() {
            var tel = document.getElementById('skhCnTotal');
            if (!tel || isTransport) return;
            var q = parseInt((document.getElementById('skhCnQty') || {}).value, 10);
            var p = parseFloat((document.getElementById('skhCnPrice') || {}).value);
            tel.textContent = (q > 0 && p > 0) ? ('TSh ' + Math.round(q * p).toLocaleString()) : '—';
        }
        function setErr(id, msg) {
            var el = document.getElementById(id);
            if (el) el.textContent = msg || '';
        }
        function submit() {
            var p = parseFloat((document.getElementById('skhCnPrice') || {}).value);
            var q = isTransport ? 1 : parseInt((document.getElementById('skhCnQty') || {}).value, 10);
            var bad = false;
            if (!(p > 0)) { setErr('skhCnPriceErr', T('ch_offer_price_req', 'Weka bei sahihi.')); bad = true; } else setErr('skhCnPriceErr', '');
            if (!isTransport && (!(q > 0) || !Number.isInteger(q) || q < 1)) {
                setErr('skhCnQtyErr', T('ch_qty_req', 'Weka kiasi sahihi (nambari kamili ya 1 au zaidi).')); bad = true;
            } else setErr('skhCnQtyErr', '');
            if (bad) return;
            window.skhCounterClose();
            window.skhNegoCommand(cmd, { negotiationId: negoId, price: p, quantity: q, _direct: true });
        }

        counterShell();
        var qtyEl = document.getElementById('skhCnQty');
        var priceEl = document.getElementById('skhCnPrice');
        if (qtyEl) qtyEl.addEventListener('input', refreshTotal);
        if (priceEl) priceEl.addEventListener('input', refreshTotal);
        var sendBtn = document.getElementById('skhCnSend');
        if (sendBtn) sendBtn.addEventListener('click', submit);
        setTimeout(function () { try { (qtyEl || priceEl).focus(); } catch (e) {} }, 120);
    };
    window.skhCounterClose = function () {
        var s = document.getElementById('skhCounterShell');
        if (s) s.remove();
    };

    // Ombi la kubadilisha kiasi (mnunuzi) — spec §17.
    window.skhNegoOpenQuantity = function (negoRef) {
        if (!skh.requireAuth()) return;
        var nego = skh.negoCurrent || null;
        var negoId = (negoRef && negoRef.negotiationId) || (nego && nego.negotiationId) || null;
        if (!negoId) { alert(T('ch_no_product', 'Hakuna majadiliano bado.')); return; }
        var cur = (nego && nego.quantity) || 1;
        var unit = (nego && nego.currentUnitPrice) || 0;
        window.customPrompt(
            T('ch_qty_change', 'Ongeza Kiasi') + ' — ' + (nego ? (nego.productTitle || 'Bidhaa') : '') + ' (sasa: ' + cur + ')', 'Kiasi kipya, mf. ' + (cur + 1),
            function (val) {
                var q = parseInt(val, 10);
                if (!(q > 0)) { alert(T('ch_qty_req', 'Weka kiasi sahihi.')); return; }
                var cmd = (negoRef && negoRef.isAdditional) ? 'REQUEST_ADDITIONAL_ITEMS' : 'REQUEST_QUANTITY_CHANGE';
                window.skhNegoCommand(cmd, { negotiationId: negoId, quantity: q, _direct: true });
            }
        );
    };

    // Tengeneza oda/booking kutoka makubaliano ya mwisho (spec §23, §12).
    window.skhNegoCreateOrder = async function (negoRef) {
        if (!skh.requireAuth()) return;
        var nego = skh.negoCurrent || null;
        var negoId = (negoRef && negoRef.negotiationId) || (nego && nego.negotiationId) || null;
        if (!negoId) { alert(T('ch_no_product', 'Hakuna majadiliano bado.')); return; }
        var cmd = (nego && nego.commerceType === 'transport') ? 'CREATE_BOOKING' : 'CREATE_ORDER';
        await window.skhNegoCommand(cmd, { negotiationId: negoId, _direct: true });
        // [REQUEST ROUTING 2026-09] Booking hupitia Routing Engine (server):
        // mteja aelekezwe kwenye Token Box/Request flow.
        if (cmd === 'CREATE_BOOKING' && window.sokohaiToast) {
            window.sokohaiToast('Booking imefungwa — SokoHai anatafuta mawakala wanaofaa route yako. Utaona hali kwenye Token Box.', 'success', 4200);
        }
    };

    // [COMMERCE 2026-09] Fomu ya kubadilisha SCOPE ya huduma (spec §8).
    window.skhNegoOpenScope = function (negoRef) {
        if (!skh.requireAuth()) return;
        var nego = skh.negoCurrent || null;
        var negoId = (negoRef && negoRef.negotiationId) || (nego && nego.negotiationId) || null;
        if (!negoId) { alert(T('ch_no_product', 'Hakuna majadiliano bado.')); return; }
        var title = (window.skhNego && window.skhNego.commerceTitleOf) ? window.skhNego.commerceTitleOf(nego) : ((nego && (nego.serviceTitle || nego.productTitle)) || 'Huduma');
        var curScope = (nego && nego.scope) || '';
        var curDeadline = (nego && nego.deadline) || '';
        var curPrice = (nego && nego.currentUnitPrice) || '';
        var isRequest = !!(negoRef && negoRef.isRequest);
        var isCounter = !!(negoRef && negoRef.isCounter);
        window.skhChatOfferClose();
        var host = document.createElement('div');
        host.innerHTML = '<div class="ch-offer-shell" id="skhOfferModalShell">'
            + '<div class="ch-offer-card">'
            + '<div class="ch-offer-head"><b>' + (window.skhNavIcon ? window.skhNavIcon('wrench', 16) : '') + ' ' + T('ch_change_scope', 'Badili Scope') + '</b>'
            + '<button type="button" class="ch-offer-x" aria-label="Funga" onclick="window.skhChatOfferClose()">' + (window.skhNavIcon ? window.skhNavIcon('x', 16) : '') + '</button></div>'
            + '<div class="ch-offer-body">'
            + '<div class="ch-offer-prod">' + esc(title) + '</div>'
            + '<label>' + T('ch_scope_lbl', 'Scope mpya (mf. posters 5)') + '</label>'
            + '<input id="skhScopeField" type="text" maxlength="120" placeholder="' + esc(curScope || 'mf. posters 5') + '">'
            + '<label>' + T('ch_deadline_lbl', 'Mwisho wa kazi (mf. siku 2)') + '</label>'
            + '<input id="skhDeadlineField" type="text" maxlength="60" placeholder="' + esc(curDeadline || 'mf. siku 2') + '">'
            + '<label>' + T('ch_offer_price', 'Bei (TSh)') + '</label>'
            + '<input id="skhScopePrice" type="number" min="1" value="' + esc(String(curPrice || '')) + '">'
            + '<div class="ch-offer-actions">'
            + '<button type="button" class="ch-offer-btn primary" onclick="window.skhNegoScopeSend(' + JSON.stringify(negoId) + ',' + (isCounter ? 1 : 0) + ',' + (isRequest ? 1 : 0) + ')">' + T('ch_send', 'Tuma') + '</button>'
            + '<button type="button" class="ch-offer-btn light" onclick="window.skhChatOfferClose()">' + T('ch_cancel', 'Ghairi') + '</button></div>'
            + '</div></div></div>';
        document.body.appendChild(host.firstChild);
    };

    window.skhNegoScopeSend = function (negoId, isCounter, isRequest) {
        var scopeEl = document.getElementById('skhScopeField');
        var deadlineEl = document.getElementById('skhDeadlineField');
        var priceEl = document.getElementById('skhScopePrice');
        var scope = (scopeEl && scopeEl.value || '').trim();
        var deadline = (deadlineEl && deadlineEl.value || '').trim();
        var price = parseFloat(priceEl && priceEl.value);
        if (!scope && !deadline && !(price > 0)) { alert(T('ch_scope_req', 'Weka scope, deadline au bei.')); return; }
        window.skhChatOfferClose();
        var cmd = isCounter ? 'COUNTER_SCOPE_CHANGE' : (isRequest ? 'REQUEST_SCOPE_CHANGE' : 'CHANGE_SCOPE');
        var payload = { negotiationId: negoId, _direct: true };
        if (scope) payload.scope = scope;
        if (deadline) payload.deadline = deadline;
        if (price > 0) payload.price = price;
        window.skhNegoCommand(cmd, payload);
    };

    // [COMMERCE 2026-09] Fomu ya kubadilisha NJIA ya usafiri (spec §12).
    window.skhNegoOpenRoute = function (negoRef) {
        if (!skh.requireAuth()) return;
        var nego = skh.negoCurrent || null;
        var negoId = (negoRef && negoRef.negotiationId) || (nego && nego.negotiationId) || null;
        if (!negoId) { alert(T('ch_no_product', 'Hakuna majadiliano bado.')); return; }
        var title = (window.skhNego && window.skhNego.commerceTitleOf) ? window.skhNego.commerceTitleOf(nego) : ((nego && (nego.transportTitle || nego.productTitle)) || 'Usafiri');
        var r0 = (nego && nego.route) || {};
        var isRequest = !!(negoRef && negoRef.isRequest);
        var isCounter = !!(negoRef && negoRef.isCounter);
        window.skhChatOfferClose();
        var host = document.createElement('div');
        host.innerHTML = '<div class="ch-offer-shell" id="skhOfferModalShell">'
            + '<div class="ch-offer-card">'
            + '<div class="ch-offer-head"><b>' + (window.skhNavIcon ? window.skhNavIcon('truck', 16) : '') + ' ' + T('ch_change_route', 'Badili Njia') + '</b>'
            + '<button type="button" class="ch-offer-x" aria-label="Funga" onclick="window.skhChatOfferClose()">' + (window.skhNavIcon ? window.skhNavIcon('x', 16) : '') + '</button></div>'
            + '<div class="ch-offer-body">'
            + '<div class="ch-offer-prod">' + esc(title) + '</div>'
            + '<label>' + T('ch_route_from', 'Kutoka (Pickup)') + '</label>'
            + '<input id="skhRouteFrom" type="text" maxlength="80" placeholder="' + esc(r0.from || 'mf. Tabora') + '">'
            + '<label>' + T('ch_route_to', 'Kwenda (Destination)') + '</label>'
            + '<input id="skhRouteTo" type="text" maxlength="80" placeholder="' + esc(r0.to || 'mf. Pangale') + '">'
            + '<label>' + T('ch_route_time', 'Saa ya pickup (mf. 10:00)') + '</label>'
            + '<input id="skhRouteTime" type="text" maxlength="30" placeholder="' + esc((nego && nego.pickupTime) || '') + '">'
            + '<label>' + T('ch_offer_price', 'Nauli (TSh)') + '</label>'
            + '<input id="skhRouteFare" type="number" min="1" value="' + esc(String((nego && nego.currentUnitPrice) || '')) + '">'
            + '<div class="ch-offer-actions">'
            + '<button type="button" class="ch-offer-btn primary" onclick="window.skhNegoRouteSend(' + JSON.stringify(negoId) + ',' + (isCounter ? 1 : 0) + ',' + (isRequest ? 1 : 0) + ')">' + T('ch_send', 'Tuma') + '</button>'
            + '<button type="button" class="ch-offer-btn light" onclick="window.skhChatOfferClose()">' + T('ch_cancel', 'Ghairi') + '</button></div>'
            + '</div></div></div>';
        document.body.appendChild(host.firstChild);
    };

    window.skhNegoRouteSend = function (negoId, isCounter, isRequest) {
        var fromEl = document.getElementById('skhRouteFrom');
        var toEl = document.getElementById('skhRouteTo');
        var timeEl = document.getElementById('skhRouteTime');
        var fareEl = document.getElementById('skhRouteFare');
        var from = (fromEl && fromEl.value || '').trim();
        var to = (toEl && toEl.value || '').trim();
        var time = (timeEl && timeEl.value || '').trim();
        var fare = parseFloat(fareEl && fareEl.value);
        if (!from && !to && !time && !(fare > 0)) { alert(T('ch_route_req', 'Weka njia, saa au nauli.')); return; }
        window.skhChatOfferClose();
        var cmd = isCounter ? 'COUNTER_ROUTE_CHANGE' : (isRequest ? 'REQUEST_ROUTE_CHANGE' : 'CHANGE_ROUTE');
        var payload = { negotiationId: negoId, _direct: true };
        if (from || to) payload.route = { from: from, to: to };
        if (time) payload.pickupTime = time;
        if (fare > 0) payload.price = fare;
        window.skhNegoCommand(cmd, payload);
    };

    // [DELIVERY FLOW 2026-09] Amri ya uwasilishaji (server-authoritative):
    // PREPARE_ORDER (muuzaji) → START_TRANSIT → MARK_DELIVERED →
    // CONFIRM_RECEIPT (mnunuzi). Chat HAIBADILISHI delivery state — inatuma
    // amri kwa negotiationOrderAction na kuonyesha tukio la mfumo tu.
    // [ORDER FALLBACK] Tekeleza amri ya oda kwa Firestore-native transaction
    // Cloud Functions zisipopatikana. Mioo kamili ya negotiationOrderAction
    // kwa kutumia N.applyOrderCommandLocally (logic tupu ya 37-negotiation).
    async function negoOrderCommandNative(cmd, payload, orderId) {
        var N = window.skhNego;
        var me = myUid();
        var now = nowIso();
        var commandId = cmd + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
        var out = null;
        await skh.runTransaction(skh.db, async function (tx) {
            var ref = skh.doc(skh.db, 'orders', orderId);
            var snap = await tx.get(ref);
            if (!snap || !snap.exists || !snap.exists()) throw new Error('Oda haipatikani.');
            var cur = snap.data();
            if (cur.source !== 'negotiation') throw new Error('Mtiririko huu ni wa oda za majadiliano pekee.');
            var res = N.applyOrderCommandLocally(cur, cmd, me, now);
            if (!res.ok) throw new Error(res.error);
            tx.update(ref, res.patch);
            var evId = (cur.negotiationId || ('order_' + orderId)) + '_' + commandId;
            tx.set(skh.doc(skh.db, 'negotiation_events', evId), Object.assign({
                negotiationId: cur.negotiationId || ('order_' + orderId),
                orderId: orderId, version: (cur.version || 0) + 1, commandId: commandId
            }, res.event));
            out = res; out.base = cur;
        });
        var merged = Object.assign({}, out.base || {}, out.patch);
        skh.negoOrder = Object.assign({ id: orderId }, merged);
        if (out.notification && out.notification.to) {
            notify(out.notification.to, out.notification.title, out.notification.body, 'delivery', { orderId: orderId, command: cmd, event: out.notification.event || null, params: out.notification.params || null });
        }
        return { ok: true, order: skh.negoOrder, stage: out.stage, native: true };
    }

    window.skhNegoOrderCommand = async function (cmd, payload) {
        if (!skh.requireAuth()) return;
        payload = payload || {};
        var order = skh.negoOrder || null;
        var orderId = payload.orderId || (order && (order.orderId || order.id)) || null;
        if (!orderId) { alert(T('ch_no_order', 'Hakuna oda iliyopo kwenye majadiliano haya.')); return; }
        var fn = cfCallable('negotiationOrderAction');
        // [NEGO CLICK FIX] amri 1 kwa wakati + busy state la papo hapo.
        var _guardKey = orderId + '::' + cmd;
        if (!negoGuardAcquire(_guardKey)) return;
        // [QUOTA GUARD] Quota imeshika? shindwa MARA moja — usigusi network.
        if (skhQuotaActive()) { negoGuardRelease(_guardKey); quotaNotice(); return; }
        var commandId = cmd + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
        // [FALLBACK] Hakuna Cloud Functions kabisa → njia ya asili moja kwa moja.
        if (!fn) {
            try {
                var nr = await negoOrderCommandNative(cmd, payload, orderId);
                await negoOrderApplied(nr, orderId);
            } catch (e) { alert((e && e.message) || T('ch_offer_fail', 'Imeshindwa.')); }
            finally { negoGuardRelease(_guardKey); }
            return;
        }
        try {
            var res = await cfCallRace('negotiationOrderAction', fn, { orderId: orderId, command: cmd, commandId: commandId });
            var r = res && res.data;
            if (!r || !r.ok) throw new Error((r && r.error) || 'Imeshindwa.');
            skh.negoOrder = r.order || Object.assign({}, skh.negoOrder, { deliveryStatus: r.deliveryStatus, serviceStatus: r.serviceStatus, transportStatus: r.transportStatus, status: r.status });
            await negoOrderApplied({ stage: r.deliveryStatus || r.transportStatus || r.serviceStatus }, orderId);
        } catch (e) {
            if (isFunctionsDown(e)) {
                // Cloud Functions hazijapandikizwa — fallback ya asili.
                try {
                    var nr2 = await negoOrderCommandNative(cmd, payload, orderId);
                    await negoOrderApplied(nr2, orderId);
                    return;
                } catch (e2) { alert((e2 && e2.message) || T('ch_offer_fail', 'Imeshindwa.')); return; }
            }
            // [QUOTA GUARD] Quota hit: toast yenye maana, bila refresh-loop.
            if (quotaGuardHit(e)) { quotaNotice(); return; }
            var m = (e && e.message) || '';
            if (/hairuhusiwi|hali|haijalipwa/i.test(m)) { alert(m); if (typeof window.skhNegoRefresh === 'function') window.skhNegoRefresh(); }
            else alert(m || T('ch_offer_fail', 'Imeshindwa.'));
        } finally {
            negoGuardRelease(_guardKey);
        }
    };

    // Baada ya amri ya oda kufanikiwa (server au native): tukio la mfumo
    // kwenye chat + uchoraji upya + ujumbe wa mwisho.
    async function negoOrderApplied(r, orderId) {
        var core = skh.chatCore || {};
        var nego = skh.negoCurrent || {};
        var o = skh.negoOrder || {};
        var prodTitle = nego.productTitle || nego.serviceTitle || nego.transportTitle || o.itemTitle || 'Bidhaa';
        var stage = r.stage || o.deliveryStatus || o.serviceStatus || o.transportStatus || o.status;
        // [NEGO CLICK FIX] Chorwga mara moja kabla ya rundi la ujumbe wa mfumo.
        renderCommerceAnchor();
        renderChatStream();
        await sendInternal('', {
            conversationId: core.convId, partnerUid: core.partnerUid, type: 'delivery',
            delivery: { deliveryId: orderId, snapshot: { orderId: orderId, kind: 'negotiation_order', cargoName: prodTitle, status: stage, deliveryStatus: stage, commerceType: o.commerceType || nego.commerceType } },
            system: true
        });
        renderCommerceAnchor();
        renderChatStream();
        if (stage === 'confirmed' || stage === 'completed') alert(T('ch_delivery_confirmed', 'Umethibitisha kupokea. Asante!'));
        else if (stage === 'delivered' || stage === 'handover') alert(T('ch_delivered', 'Umewasilisha/kabidhi — mnunuzi athibitishe kupokea.'));
    }

    // AI/NLU ya ndani (spec §29) — inapendekeza TU; haitekelezi.
    window.skhNegoIntentHint = function (text) {
        var host = document.getElementById('chatNegoHint');
        var composer = document.getElementById('chatComposer');
        if (!composer) return;
        if (!host) {
            host = document.createElement('div');
            host.id = 'chatNegoHint';
            composer.parentElement.insertBefore(host, composer);
        }
        var N = window.skhNego;
        var nego = skh.negoCurrent;
        if (!N || !nego || !N.detectIntent) { host.style.display = 'none'; host.innerHTML = ''; return; }
        var ctx = { quantity: nego.quantity, state: nego.currentState, price: nego.currentUnitPrice };
        var intent = N.detectIntent(text, ctx);
        if (!intent) { host.style.display = 'none'; host.innerHTML = ''; return; }
        var label, onclick;
        if (intent.command === 'REQUEST_QUANTITY_CHANGE') {
            label = '➕ Ombi la kiasi: ' + (nego.quantity || 1) + ' → ' + intent.quantity;
            onclick = "window.skhNegoCommand('REQUEST_QUANTITY_CHANGE', { negotiationId: '" + jsEsc(nego.negotiationId) + "', quantity: " + intent.quantity + " })";
        } else if (intent.command === 'COUNTER_OFFER') {
            label = '' + (window.skhNavIcon?window.skhNavIcon('wallet',14):'') + 'Pendekeza bei: TSh ' + Number(intent.price).toLocaleString();
            onclick = "window.skhNegoCommand('COUNTER_OFFER', { negotiationId: '" + jsEsc(nego.negotiationId) + "', price: " + intent.price + " })";
        } else if (intent.command === 'ACCEPT_OFFER') {
            label = '' + (window.skhNavIcon?window.skhNavIcon('handshake',14):'') + 'Kubali ofa iliyopo';
            onclick = "window.skhNegoCommand('ACCEPT_OFFER', { negotiationId: '" + jsEsc(nego.negotiationId) + "' })";
        } else { host.style.display = 'none'; host.innerHTML = ''; return; }
        host.style.display = 'block';
        host.innerHTML = '<div class="ch-nego-hint"><span>💡 ' + T('ch_nego_detected', 'Nimegundua') + ':</span>'
            + '<button type="button" onclick="' + onclick + '">' + label + '</button>'
            + '<button type="button" class="x" onclick="document.getElementById(\'chatNegoHint\').style.display=\'none\'" aria-label="Funga">' + (window.skhNavIcon ? window.skhNavIcon('x',16) : '') + '</button></div>';
    };

    window.skhNegoRefresh = function () {
        // [QUOTA GUARD] Quota ikiwa haijarudi, usifungue listener mpya —
        // ingeongeza reads dhidi ya quota ambayo imeshaka kikomo.
        if (skhQuotaActive()) return;
        var core = skh.chatCore || {};
        if (core.convId) window.skhNegoListen(core.convId);
    };

    /* ============================================================
       PHASE 9 — MEDIA (image / video / voice / docs).
       Inatumia Cloudinary ILIYOPO (skhUploadFromFile) — hakuna mpya.
       Ukubwa/aina huthibitishwa; kushindwa → retry kwa kugonga tena.
       ============================================================ */
    function mediaTypeOf(file) {
        var t = String(file.type || '').toLowerCase();
        var n = String(file.name || '').toLowerCase();
        if (t.indexOf('image/') === 0) return 'image';
        if (t.indexOf('video/') === 0 || /\.(mp4|webm|ogg|mov)$/i.test(n)) return 'video';
        if (t.indexOf('audio/') === 0 || /\.(m4a|mp3|wav|webm|ogg)$/i.test(n)) return 'audio';
        return 'file';
    }

    window.skhChatAttachMedia = async function (url, type, meta) {
        if (!url) return { ok: false };
        var core = skh.chatCore || {};
        var partnerUid = core.partnerUid || skh.currentChatUid;
        var convId = core.convId;
        if (convId && partnerUid) {
            return sendInternal('', { type: type || 'file', mediaReference: url, mediaMeta: meta || {} });
        }
        // Fallback: legacy chats (bila conversation iliyofunguliwa)
        try {
            await skh.addDoc(skh.collection(skh.db, 'chats'), {
                text: ' Attachment: ' + url,
                sender: (skh.currentUser && skh.currentUser.email) || '',
                receiver: skh.currentChatEmail || '',
                senderUid: myUid(), receiverUid: partnerUid || null,
                createdAt: nowIso()
            });
        } catch (e) { /* ignore */ }
        return { ok: true, legacy: true };
    };

    window.skhChatAttachFile = async function (file) {
        if (!file) return;
        var type = mediaTypeOf(file);
        var MAX = { image: 8 * 1024 * 1024, video: 25 * 1024 * 1024, audio: 15 * 1024 * 1024, file: 10 * 1024 * 1024 };
        var max = MAX[type] || MAX.file;
        if (file.size > max) {
            alert(T('ch_media_too_big', 'Faili kubwa sana.', { size: Math.round(max / 1024 / 1024) }));
            return;
        }
        alert(T('ch_uploading', 'Inapakia...'));
        try {
            var opts = (type === 'audio' || type === 'video') ? { resourceType: 'video' } : undefined;
            var up = await window.skhUploadFromFile(file, opts);
            var url = up && up.data && up.data.secure_url;
            if (!url) throw new Error('no url');
            await window.skhChatAttachMedia(url, type, { kind: type, size: file.size, mime: file.type, name: file.name });
        } catch (e) {
            alert(T('ch_media_fail', 'Imeshindwa kupakia. Jaribu tena.'));
        }
    };

    // [PHASE 9] File attach ya zamani inaelekezwa kwenye mfumo mpya.
    const _legacyHandleChatFileUpload = window.handleChatFileUpload;
    window.handleChatFileUpload = async function (e) {
        var file = e && e.target && e.target.files && e.target.files[0];
        if (file && skh.chatCore && skh.chatCore.convId) {
            await window.skhChatAttachFile(file);
            if (e && e.target) e.target.value = '';
            return;
        }
        if (_legacyHandleChatFileUpload) return _legacyHandleChatFileUpload(e);
    };

    // A recording belongs to one account and conversation, not to the current composer.
    let voiceSession = null;
    let voicePermissionPending = false;
    function ownsVoiceSession(session) {
        return voiceSession === session && myUid() === session.uid && skh.chatCore?.convId === session.convId;
    }
    function stopVoiceTracks(session) {
        const stream = session.stream;
        session.stream = null;
        stream?.getTracks().forEach(track => track.stop());
    }
    function clearVoiceSession(session) {
        if (voiceSession !== session) return;
        voiceSession = null;
        window.skhChatRecChip?.(false);
    }
    function cancelVoiceSession() {
        const session = voiceSession;
        if (!session) return;
        clearVoiceSession(session);
        try {
            if (session.rec?.state === 'recording') session.rec.stop();
        } catch (error) {
            console.warn('[chat voice] Could not stop canceled recorder', error);
        } finally { stopVoiceTracks(session); }
    }
    window.addEventListener('pagehide', cancelVoiceSession);
    document.addEventListener('skh:auth-ready', () => {
        if (voiceSession && !ownsVoiceSession(voiceSession)) cancelVoiceSession();
    });
    window.toggleVoiceRecord = async function () {
        if (!document.getElementById('voiceBtn') || voicePermissionPending) return;
        if (voiceSession && !ownsVoiceSession(voiceSession)) cancelVoiceSession();
        if (voiceSession) {
            const session = voiceSession;
            if (session.rec?.state !== 'recording') return;
            try { session.rec.stop(); }
            catch (_) { clearVoiceSession(session); }
            finally { stopVoiceTracks(session); }
            return;
        }
        const uid = myUid();
        const convId = skh.chatCore?.convId;
        if (!uid || !convId) return;
        const session = { uid, convId, stream: null, rec: null, chunks: [] };
        voiceSession = session;
        const warn = text => typeof window.sokohaiToast === 'function' ? window.sokohaiToast(text, 'error', 3200) : alert(text);
        try {
            voicePermissionPending = true;
            try { session.stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
            finally { voicePermissionPending = false; }
            if (!ownsVoiceSession(session)) {
                clearVoiceSession(session);
                stopVoiceTracks(session);
                return;
            }
            const rec = session.rec = new MediaRecorder(session.stream);
            rec.ondataavailable = ev => { if (ev.data.size > 0) session.chunks.push(ev.data); };
            rec.onerror = () => {
                stopVoiceTracks(session);
                if (ownsVoiceSession(session)) warn(T('ch_voice_fail', 'Imeshindwa kutuma sauti.'));
                clearVoiceSession(session);
            };
            rec.onstop = async () => {
                stopVoiceTracks(session);
                if (!ownsVoiceSession(session)) { clearVoiceSession(session); return; }
                window.skhChatRecChip?.(false);
                try {
                    const blob = new Blob(session.chunks, { type: rec.mimeType || session.chunks[0]?.type || 'audio/webm' });
                    if (!blob.size) throw new Error('empty recording');
                    const up = await window.skhUploadFromFile(blob, { resourceType: 'video' });
                    if (!ownsVoiceSession(session)) return;
                    const url = up?.data?.secure_url;
                    if (!url) throw new Error('no url');
                    await window.skhChatAttachMedia(url, 'audio', { kind: 'audio', size: blob.size, mime: blob.type });
                } catch (_) {
                    if (ownsVoiceSession(session)) warn(T('ch_voice_fail', 'Imeshindwa kutuma sauti.'));
                } finally { clearVoiceSession(session); }
            };
            rec.start();
            window.skhChatRecChip?.(true);
        } catch (_) {
            stopVoiceTracks(session);
            if (ownsVoiceSession(session)) warn(T('ch_mic', 'Imeshindwa kuanza kurekodi sauti.'));
            clearVoiceSession(session);
        }
    };

    /* ============================================================
       PHASE 10 — SEARCH + PAGINATION (inbox + ujumbe).
       ============================================================ */
    var inboxQuery = '';
    window.skhChatInboxSearch = function (q) {
        inboxQuery = String(q || '').trim().toLowerCase();
        /* [CHAT HUB POLISH 2026-12-26] Kwenye Chat Hub, 93-chat-inbox-repair.js
           ndiyo inayomiliki #inboxList + #inboxChips. Renderer hii ya kale
           ilichukua nafasi yake kwa sekunde (chips za Kiingereza + hali tupu).
           Pia `filterInbox` ilikuwa ikiitwa kama predicate na kupata kipengele
           kimoja badala ya safu — "items.filter is not a function". */
        if (typeof window.__skhInbox93Search === 'function') { window.__skhInbox93Search(q); return; }
        renderInbox();
    };
    function filterInbox(items) {
        if (!inboxQuery) return items;
        return items.filter(function (it) {
            var hay = String((it.name || '') + ' ' + (it.preview || '') + ' ' + (it.type || '')).toLowerCase();
            return hay.indexOf(inboxQuery) !== -1;
        });
    }

    var msgSearch = '';
    window.skhChatOpenPartnerProfile = function () {
        var core = skh.chatCore || {};
        if (!core.partnerUid) return;
        if (typeof window.openSellerProfile === 'function') {
            window.openSellerProfile(core.partnerUid, core.partnerName || '');
            return;
        }
        if (typeof window.openUserProfile === 'function') window.openUserProfile(core.partnerUid);
    };

    window.skhChatToggleSearch = function (force) {
        var bar = document.getElementById('chatSearchBar');
        var input = document.getElementById('chatSearchInput');
        var btn = document.getElementById('chatSearchBtn');
        if (!bar) return;
        var open = (typeof force === 'boolean') ? force : bar.hidden;
        bar.hidden = !open;
        if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) {
            if (input) { input.value = msgSearch; setTimeout(function () { input.focus(); }, 0); }
        } else {
            msgSearch = '';
            if (input) input.value = '';
            window.skhChatSearchMessages('');
        }
    };

    window.skhChatSearchMessages = function (q) {
        msgSearch = String(q || '').trim().toLowerCase();
        var core = skh.chatCore; if (!core) return;
        var chatDiv = document.getElementById('chatMessages');
        if (chatDiv) chatDiv.innerHTML = renderMessageList(filteredMsgs(core.msgs || []), core.conv || {});
    };
    function filteredMsgs(msgs) {
        if (!msgSearch) return msgs;
        return msgs.filter(function (m) {
            if (m.deletedAt) return false;
            var hay = String((m.text || '') + ' ' + (m.senderName || '')).toLowerCase();
            if (m.productSnapshot) hay += ' ' + String(m.productSnapshot.title || '').toLowerCase();
            if (m.orderSnapshot) hay += ' ' + String(m.orderSnapshot.orderId || '').toLowerCase();
            if (m.deliverySnapshot) hay += ' ' + String(m.deliverySnapshot.cargoName || '').toLowerCase();
            if (m.offerSnapshot) hay += ' ' + String(m.offerSnapshot.productTitle || '').toLowerCase();
            return hay.indexOf(msgSearch) !== -1;
        });
    }

    var msgLimit = 300;
    window.skhChatLoadOlder = function () {
        msgLimit += 200;
        var core = skh.chatCore; if (!core || !core.convId) return;
        listen(core.convId);
    };
})();
