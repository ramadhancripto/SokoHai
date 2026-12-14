/* ==== js/app/141-chat-hub.js ====  [CHAT HUB 2026-12-12]
 * Chat · Simu · Historia navigation around the EXISTING inbox (93-chat-inbox-repair.js).
 *
 * Sources of truth (no new database, no copies of messages, no second chat engine):
 *  - Chat     : the existing inbox renderer + its loaded conversations (window.skhInboxItems93()).
 *  - Simu     : calls/{id} documents where from == me OR to == me (firestore.rules: party-scoped list),
 *               one-shot reads when the tab opens / a call changes (no extra realtime listener).
 *  - Historia : the same conversations + the same call records, merged into one dated timeline.
 * Call-back uses the existing flow: open the conversation (openChatWithUser) then window.skhChatCall(kind).
 * Nothing is invented: no fake contacts, durations, statuses or unread counts.
 */
(function () {
    'use strict';
    function skhNow() { return window.skh || {}; }   // looked up at use time (never a stale reference)
    var state = { tab: 'chat', callFilter: 'all', histRange: 'all', histQuery: '', calls: [], callsLoadedAt: 0, loadingCalls: null, pushed: false };

    function $(id) { return document.getElementById(id); }
    function me() { return (skhNow().currentUser && skhNow().currentUser.uid) || ''; }
    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
    }
    function toMs(v) {
        if (!v) return 0;
        if (typeof v === 'number') return v;
        if (typeof v === 'string') return Date.parse(v) || 0;
        if (typeof v.toMillis === 'function') return v.toMillis();
        if (typeof v.seconds === 'number') return v.seconds * 1000;
        return 0;
    }
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    function dayLabel(ms) {
        var d = new Date(ms), now = new Date();
        var start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        if (ms >= start) return 'Leo';
        if (ms >= start - 86400000) return 'Jana';
        return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
    }
    function timeLabel(ms) { var d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
    function avatar(name, photo, size) {
        if (typeof window.skhUserAvatar === 'function') { try { return window.skhUserAvatar(photo || null, name, size || 44); } catch (e) {} }
        return '<span class="ch-hub-initial">' + esc((Array.from(String(name || '?').trim())[0] || '?').toUpperCase()) + '</span>';
    }
    function ico(path, size) {
        return '<svg viewBox="0 0 24 24" width="' + (size || 16) + '" height="' + (size || 16) + '" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg>';
    }
    var P = {
        phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2.1z"/>',
        video: '<polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/>',
        inArrow: '<line x1="17" y1="7" x2="7" y2="17"/><polyline points="17 17 7 17 7 7"/>',
        outArrow: '<line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/>',
        chat: '<path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9 9 0 0 1-3.9-.9L3 21l1.9-4.6a8.4 8.4 0 0 1-1.4-4.9 8.4 8.4 0 0 1 8.5-8.4 8.4 8.4 0 0 1 9 8.4z"/>',
        cart: '<circle cx="9" cy="21" r="1.6"/><circle cx="19" cy="21" r="1.6"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/>',
        group: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/>'
    };

    /* ---------------------------------------------------------------- tabs + back */
    var TITLES = {
        chat: ['Chat', 'Mazungumzo yako ya biashara'],
        calls: ['Simu', 'Simu za sauti na video'],
        history: ['Historia', 'Shughuli za mawasiliano yako']
    };
    function setTab(tab, opts) {
        opts = opts || {};
        if (!TITLES[tab]) tab = 'chat';
        var shell = document.querySelector('#chatListModal .ch-hub');
        if (!shell) return;
        var prev = state.tab;
        state.tab = tab;
        shell.setAttribute('data-hub-tab', tab);
        [['chat', 'chatHubPaneChat'], ['calls', 'chatHubPaneCalls'], ['history', 'chatHubPaneHistory']].forEach(function (p) {
            var el = $(p[1]); if (el) el.hidden = p[0] !== tab;
        });
        Array.prototype.forEach.call(shell.querySelectorAll('[data-hub-nav]'), function (b) {
            var on = b.getAttribute('data-hub-nav') === tab;
            b.classList.toggle('is-active', on);
            if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
        });
        var t = $('chatHubTitle'), s = $('chatHubSub');
        if (t) t.textContent = TITLES[tab][0];
        if (s) s.textContent = TITLES[tab][1];
        // Browser / Android Back: keep hub entries inside the shared app navigation state.
        // A bare pushState used to be treated as an external page by 56-nav-back.js,
        // so Back closed the whole inbox (or skipped to Home) instead of changing tabs.
        if (!opts.fromPop) {
            try {
                var current = history.state && typeof history.state === 'object' ? history.state : {};
                if (tab !== 'chat' && prev === 'chat') {
                    // Preserve the current skhNav overlay snapshot as the Chat-tab parent.
                    history.replaceState(Object.assign({}, current, { skhChatHub: 'chat' }), '');
                    history.pushState(Object.assign({}, current, { skhChatHub: tab }), '');
                    state.pushed = true;
                } else if (tab !== 'chat' && prev !== 'chat' && state.pushed) {
                    // Calls <-> History is a single level inside Chat; Forward restores latest tab.
                    history.replaceState(Object.assign({}, current, { skhChatHub: tab }), '');
                } else if (tab === 'chat' && state.pushed && current.skhChatHub) {
                    state.pushed = false;
                    history.back();
                } else if (tab === 'chat' && !current.skhChatHub) {
                    // Tag the existing Chat inbox entry so Back from a child tab is recognized
                    // by the shared navigator, without creating an extra history step.
                    history.replaceState(Object.assign({}, current, { skhChatHub: 'chat' }), '');
                }
            } catch (e) {}
        }
        if (tab === 'calls') loadCalls(false).then(renderCalls);
        if (tab === 'history') loadCalls(false).then(renderHistory);
    }
    window.skhChatHubTab = setTab;
    window.addEventListener('popstate', function (ev) {
        var modal = $('chatListModal');
        if (!modal || getComputedStyle(modal).display === 'none') return;
        var nextTab = ev.state && ev.state.skhChatHub;
        if (nextTab && TITLES[nextTab]) {
            state.pushed = nextTab !== 'chat';
            if (state.tab !== nextTab) setTab(nextTab, { fromPop: true });
            return;
        }
        if (state.tab !== 'chat') { state.pushed = false; setTab('chat', { fromPop: true }); }
    });

    window.skhChatHubBack = function () {
        var menu = $('chatHubMoreMenu');
        if (menu && !menu.hidden) { window.skhChatHubMore(); return; }
        if (state.tab !== 'chat') { setTab('chat'); return; }
        var q = $('inboxSearchInput');
        if (q && q.value) { q.value = ''; var clr = $('inboxSearchClear'); if (clr) clr.click(); else q.dispatchEvent(new Event('input')); return; }
        if (typeof window.skhInboxActiveTab93 === 'function' && window.skhInboxActiveTab93() !== 'all' && window.__skhInboxTab93) { window.__skhInboxTab93('all'); return; }
        // Parent screen: close the Chat module (the app page underneath stays as it was).
        if (typeof window.closeModals === 'function') window.closeModals();
        else { var m = $('chatListModal'); if (m) m.style.display = 'none'; document.body.style.overflow = ''; }
    };

    window.skhChatHubMore = function (ev) {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        var menu = $('chatHubMoreMenu'), btn = $('chatHubMoreBtn');
        if (!menu) return;
        var open = menu.hidden;
        menu.hidden = !open;
        if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) { var f = menu.querySelector('button'); if (f) try { f.focus(); } catch (e) {} }
    };
    document.addEventListener('click', function (e) {
        var menu = $('chatHubMoreMenu');
        if (!menu || menu.hidden) return;
        if (menu.contains(e.target) || (e.target.closest && e.target.closest('#chatHubMoreBtn'))) return;
        menu.hidden = true;
        var btn = $('chatHubMoreBtn'); if (btn) btn.setAttribute('aria-expanded', 'false');
    });
    document.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape') return;
        var menu = $('chatHubMoreMenu');
        if (menu && !menu.hidden) { e.stopPropagation(); window.skhChatHubMore(); }
    }, true);

    /* ---------------------------------------------------------------- calls (real records) */
    function loadCalls(force) {
        var uid = me();
        if (!uid || !skhNow().db || typeof skhNow().getDocs !== 'function') return Promise.resolve(state.calls);
        if (!force && state.calls.length && Date.now() - state.callsLoadedAt < 15000) return Promise.resolve(state.calls);
        if (state.loadingCalls) return state.loadingCalls;
        var col = skhNow().collection(skhNow().db, 'calls');
        var lim = function (q) { return typeof skhNow().limit === 'function' ? skhNow().query(q, skhNow().limit(60)) : q; };
        var qa = lim(skhNow().query(col, skhNow().where('from', '==', uid)));
        var qb = lim(skhNow().query(col, skhNow().where('to', '==', uid)));
        state.loadingCalls = Promise.all([skhNow().getDocs(qa), skhNow().getDocs(qb)]).then(function (snaps) {
            var seen = {}, rows = [];
            snaps.forEach(function (snap) {
                snap.forEach(function (d) {
                    if (seen[d.id]) return; seen[d.id] = 1;
                    var c = d.data() || {};
                    rows.push(Object.assign({ id: d.id }, c));
                });
            });
            rows.sort(function (a, b) { return callMs(b) - callMs(a); });
            state.calls = rows; state.callsLoadedAt = Date.now(); state.callsError = null;
            return rows;
        }).catch(function (e) {
            state.callsError = (e && (e.code || e.message)) || 'error';
            return state.calls;
        }).then(function (r) { state.loadingCalls = null; return r; });
        return state.loadingCalls;
    }
    function callMs(c) { return toMs(c.createdAt) || toMs(c.missedAt) || toMs(c.endedAt) || 0; }
    function callInfo(c) {
        var uid = me();
        var outgoing = c.from === uid;
        var otherUid = outgoing ? c.to : c.from;
        var name = (outgoing ? c.toName : c.fromName) || 'Mawasiliano';
        var st = String(c.state || '');
        var answered = !!c.answeredAt || st === 'accepted' || st === 'connected';
        var startMs = callMs(c);
        var missed = !outgoing && (st === 'missed' || (st === 'ringing' && startMs && Date.now() - startMs > 60000));
        var label;
        if (st === 'declined') label = outgoing ? 'Amekataa' : 'Uliikataa';
        else if (st === 'missed' || (st === 'ringing' && startMs && Date.now() - startMs > 60000)) label = outgoing ? 'Haikupokelewa' : 'Uliikosa';
        else if (st === 'failed') label = 'Imeshindikana';
        else if (st === 'ringing') label = 'Inaita';
        else if (answered) label = 'Imeunganishwa';
        else if (st === 'ended') label = outgoing ? 'Ulikata kabla ya kupokelewa' : 'Mpigaji alikata';
        else label = st || '—';
        var dur = '';
        var a = toMs(c.answeredAt), e = toMs(c.endedAt);
        if (a && e && e > a) { var sec = Math.round((e - a) / 1000); dur = Math.floor(sec / 60) + ':' + pad(sec % 60); }
        return { outgoing: outgoing, otherUid: otherUid, name: name, missed: missed, label: label, duration: dur, kind: c.kind === 'video' ? 'video' : 'audio', ms: startMs };
    }
    function renderCalls() {
        var host = $('chatHubCallsList');
        if (!host) return;
        if (!me()) { host.innerHTML = '<div class="ch-hub-empty"><b>Ingia kwanza</b><span>Simu zako zitaonekana hapa.</span></div>'; return; }
        var rows = state.calls.map(function (c) { return { c: c, i: callInfo(c) }; }).filter(function (r) {
            if (state.callFilter === 'incoming') return !r.i.outgoing;
            if (state.callFilter === 'outgoing') return r.i.outgoing;
            if (state.callFilter === 'missed') return r.i.missed;
            return true;
        });
        if (state.callsError && !state.calls.length) {
            host.innerHTML = '<div class="ch-hub-empty"><b>Imeshindikana kupakia simu</b><span>Angalia mtandao kisha ujaribu tena.</span><button type="button" class="ch-hub-retry" onclick="window.skhChatHubReloadCalls()">Jaribu tena</button></div>';
            return;
        }
        if (!rows.length) {
            host.innerHTML = '<div class="ch-hub-empty"><b>' + (state.calls.length ? 'Hakuna simu kwenye kichujio hiki' : 'Hakuna simu bado') + '</b><span>Piga simu ya sauti au video kutoka kwenye mazungumzo.</span></div>';
            return;
        }
        var html = '', lastDay = '';
        rows.forEach(function (r) {
            var i = r.i, day = i.ms ? dayLabel(i.ms) : '—';
            if (day !== lastDay) { html += '<div class="ch-inbox-sec">' + esc(day) + '</div>'; lastDay = day; }
            html += '<div class="ch-hub-row' + (i.missed ? ' is-missed' : '') + '" data-call-id="' + esc(r.c.id) + '">'
                + '<div class="ch-cc-avatar">' + avatar(i.name, null, 44) + '</div>'
                + '<div class="ch-hub-row-main">'
                + '<b class="ch-hub-row-name">' + esc(i.name) + '</b>'
                + '<span class="ch-hub-row-sub"><span class="ch-hub-dir ' + (i.missed ? 'is-missed' : (i.outgoing ? 'is-out' : 'is-in')) + '" title="' + (i.outgoing ? 'Inayotoka' : 'Inayoingia') + '">' + ico(i.outgoing ? P.outArrow : P.inArrow, 14) + '</span>'
                + esc((i.kind === 'video' ? 'Video' : 'Sauti') + ' · ' + i.label + (i.duration ? ' · ' + i.duration : '')) + '</span>'
                + '</div>'
                + '<div class="ch-hub-row-side"><span class="ch-cc-time">' + (i.ms ? esc(timeLabel(i.ms)) : '') + '</span>'
                + (i.otherUid ? '<button type="button" class="ch-hub-callback" data-callback-uid="' + esc(i.otherUid) + '" data-callback-name="' + esc(i.name) + '" data-callback-kind="' + i.kind + '" aria-label="Mpigie tena ' + esc(i.name) + '" title="Piga tena">' + ico(i.kind === 'video' ? P.video : P.phone, 17) + '</button>' : '')
                + '</div></div>';
        });
        host.innerHTML = html;
    }
    window.skhChatHubReloadCalls = function () { loadCalls(true).then(function () { renderCalls(); if (state.tab === 'history') renderHistory(); }); };
    window.addEventListener('skh:call-history', function () { if (state.tab !== 'chat') window.skhChatHubReloadCalls(); else state.callsLoadedAt = 0; });

    function callBack(uid, name, kind) {
        if (!uid || typeof window.openChatWithUser !== 'function') return;
        try { window.openChatWithUser(uid, name || ''); } catch (e) { return; }
        var tries = 0;
        var t = setInterval(function () {
            tries++;
            var core = skhNow().chatCore || {};
            if (core.partnerUid === uid && core.convId && typeof window.skhChatCall === 'function') {
                clearInterval(t);
                window.skhChatCall(kind === 'video' ? 'video' : 'audio');
            } else if (tries > 40) {
                clearInterval(t);
                if (typeof window.showToast === 'function') window.showToast('Mazungumzo yamefunguliwa — bonyeza kitufe cha simu kupiga.', 'info');
            }
        }, 200);
    }

    /* ---------------------------------------------------------------- historia (merged timeline) */
    var BUSINESS_TYPES = { product: 1, order: 1, offer: 1, negotiation: 1, commerce: 1, product_card: 1, order_card: 1, nego: 1 };
    function historyEntries() {
        var out = [];
        var items = typeof window.skhInboxItems93 === 'function' ? window.skhInboxItems93() : [];
        items.forEach(function (it) {
            if (it.hiddenForMe) return;
            var ms = toMs(it.lastMessageAt);
            if (!ms) return;
            var lm = it.lastMessage || {};
            var t = String(lm.type || 'text');
            var isGroup = it.type === 'group';
            var isOrderGroup = !!(isGroup && it.goHead && (it.goHead.targetQty || it.goHead.status));
            var business = !!BUSINESS_TYPES[t] || isOrderGroup || !!(it.related && (it.related.orderId || it.related.productId));
            var preview = t === 'text' ? String(lm.text || '') : ({ product: 'Bidhaa iliyoshirikiwa', order: 'Oda iliyoshirikiwa', offer: 'Ofa ya bei', image: 'Picha', audio: 'Ujumbe wa sauti', voice: 'Ujumbe wa sauti', location: 'Mahali', document: 'Hati' }[t] || ('[' + t + ']'));
            out.push({
                ms: ms, kind: 'conversation', business: business,
                title: it.name || (isGroup ? 'Kikundi' : 'Mawasiliano'),
                sub: preview, icon: isOrderGroup ? P.cart : (isGroup ? P.group : (business ? P.cart : P.chat)),
                open: isGroup ? ('g:' + (it.gid || '')) : (it.otherUid || '')
            });
        });
        state.calls.forEach(function (c) {
            var i = callInfo(c);
            if (!i.ms) return;
            out.push({ ms: i.ms, kind: 'call', business: false, title: i.name, sub: (i.outgoing ? 'Simu uliyopiga' : 'Simu iliyoingia') + ' · ' + (i.kind === 'video' ? 'Video' : 'Sauti') + ' · ' + i.label + (i.duration ? ' · ' + i.duration : ''), icon: i.kind === 'video' ? P.video : P.phone, missed: i.missed, open: '' });
        });
        out.sort(function (a, b) { return b.ms - a.ms; });
        return out;
    }
    function inRange(ms) {
        var now = new Date();
        var today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        if (state.histRange === 'today') return ms >= today;
        if (state.histRange === 'week') return ms >= today - 6 * 86400000;
        if (state.histRange === 'month') return ms >= new Date(now.getFullYear(), now.getMonth(), 1).getTime();
        return true;
    }
    function renderHistory() {
        var host = $('chatHubHistoryList');
        if (!host) return;
        var q = state.histQuery.toLowerCase();
        var rows = historyEntries().filter(function (e) {
            if (state.histRange === 'business' && !e.business) return false;
            if (state.histRange !== 'business' && !inRange(e.ms)) return false;
            if (q && (e.title + ' ' + e.sub).toLowerCase().indexOf(q) === -1) return false;
            return true;
        });
        if (!rows.length) {
            var loaded = typeof window.skhInboxItems93 === 'function' && window.skhInboxItems93().length;
            host.innerHTML = '<div class="ch-hub-empty"><b>Hakuna shughuli</b><span>' + (loaded || state.calls.length ? 'Hakuna kinacholingana na kichujio hiki.' : 'Mazungumzo na simu zako zitaonekana hapa.') + '</span></div>';
            return;
        }
        var html = '', lastDay = '';
        rows.forEach(function (e) {
            var day = dayLabel(e.ms);
            if (day !== lastDay) { html += '<div class="ch-inbox-sec">' + esc(day) + '</div>'; lastDay = day; }
            var tag = e.open ? 'button type="button" data-hist-open="' + esc(e.open) + '"' : 'div';
            html += '<' + tag + ' class="ch-hub-row ch-hub-hist' + (e.missed ? ' is-missed' : '') + (e.business ? ' is-business' : '') + '">'
                + '<span class="ch-hub-hist-ico">' + ico(e.icon, 18) + '</span>'
                + '<span class="ch-hub-row-main"><b class="ch-hub-row-name">' + esc(e.title) + '</b><span class="ch-hub-row-sub">' + esc(e.sub) + '</span></span>'
                + '<span class="ch-hub-row-side"><span class="ch-cc-time">' + esc(timeLabel(e.ms)) + '</span></span>'
                + '</' + (e.open ? 'button' : 'div') + '>';
        });
        host.innerHTML = html;
    }

    /* ---------------------------------------------------------------- wiring */
    function wire() {
        var shell = document.querySelector('#chatListModal .ch-hub');
        if (!shell || shell.__hubWired) return;
        shell.__hubWired = true;
        shell.addEventListener('click', function (e) {
            var f = e.target.closest && e.target.closest('[data-call-filter]');
            if (f) {
                state.callFilter = f.getAttribute('data-call-filter');
                Array.prototype.forEach.call(shell.querySelectorAll('[data-call-filter]'), function (b) { var on = b === f; b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
                renderCalls(); return;
            }
            var r = e.target.closest && e.target.closest('[data-hist-range]');
            if (r) {
                state.histRange = r.getAttribute('data-hist-range');
                Array.prototype.forEach.call(shell.querySelectorAll('[data-hist-range]'), function (b) { var on = b === r; b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
                renderHistory(); return;
            }
            var cb = e.target.closest && e.target.closest('[data-callback-uid]');
            if (cb) { state.returnTab = state.tab; callBack(cb.getAttribute('data-callback-uid'), cb.getAttribute('data-callback-name'), cb.getAttribute('data-callback-kind')); return; }
            var ho = e.target.closest && e.target.closest('[data-hist-open]');
            if (ho && typeof window.__skhInboxOpenRow93 === 'function') { state.returnTab = state.tab; window.__skhInboxOpenRow93(ho.getAttribute('data-hist-open')); }
        });
        var hs = $('chatHubHistorySearch');
        if (hs) {
            var t = null;
            hs.addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { state.histQuery = (hs.value || '').trim(); renderHistory(); }, 150); });
        }
    }
    function updateUnreadBadge() {
        var b = $('chatHubNavUnread');
        if (!b || typeof window.skhInboxItems93 !== 'function') return;
        var n = 0;
        window.skhInboxItems93().forEach(function (it) { if (!it.archived && !it.hiddenForMe) n += Number(it.unread) || 0; });
        b.hidden = n <= 0;
        b.textContent = n > 99 ? '99+' : String(n);
    }
    document.addEventListener('skh:inbox-rendered', function () { wire(); updateUnreadBadge(); if (state.tab === 'history') renderHistory(); });
    // Re-opening the inbox always lands on Chat: when the inbox is hidden (closeModals, opening a conversation,
    // one-UI-at-a-time layers) the hub silently returns to the Chat tab. skhChatOpenInbox is NOT wrapped
    // (79/81/91 chain-wrap it and track flags on it).
    function watchVisibility() {
        var modal = $('chatListModal');
        if (!modal || modal.__hubObs || typeof MutationObserver !== 'function') return;
        modal.__hubObs = new MutationObserver(function () {
            var hidden = getComputedStyle(modal).display === 'none';
            if (hidden && state.tab !== 'chat' && !state.returnTab) {
                state.pushed = false;
                setTab('chat', { fromPop: true });
            } else if (!hidden && state.returnTab) {
                // Back from a conversation opened in Simu/Historia returns to that tab.
                var back = state.returnTab; state.returnTab = null;
                if (state.tab !== back) setTab(back, { fromPop: true });
            }
        });
        modal.__hubObs.observe(modal, { attributes: true, attributeFilter: ['style', 'class'] });
    }
    function boot() { wire(); watchVisibility(); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
    window.skhChatHub = { state: state, loadCalls: loadCalls, renderCalls: renderCalls, renderHistory: renderHistory, callInfo: callInfo, historyEntries: historyEntries };
})();
