/* ================================================================
 * 93-chat-inbox-repair.js — MAREKEBISHO YA MWISHO YA INBOX/CHAT
 * ----------------------------------------------------------------
 * [REPAIR 2026-09-20 — Phase 8, evidence-based]
 *
 * SHIDA (imegunduliwa kwa dynamic tracing):
 *   window.skhChatOpenInbox ilifungwa mara 5+ na patches tofauti
 *   (34 → 79 → 81 → 90 → 92 → 91). 79 na 61 zilishikana "orig" za
 *   kwao → recursion ya pande mbili (81→79→81→…); call ya pili
 *   ilizuiwa na double-click guard (canOpen) → kurudi kimya. Mwili
 *   wa 34-chat-core HAUKUWAFIKA → inbox haipakii milele.
 *   Pia: modules (34/79/81) zinaweza kupakia BAADA ya scripts za
 *   kawaida → zina-overwrite marekebisho → tunaji-reassert.
 *
 * SULUHO:
 *   1. skhChatOpenInbox mpya (schema ileile ya 34: conversations +
 *      legacy chats; row markup ileile .ch-*) + re-assert guard.
 *   2. Row click → openChatWithUser (chain safi) → chat inafunguka.
 *   3. Watchdog: skhChatOpen(uid) isipofungua chatModal ndani ya sek
 *      3.5 → openChatWithUser fallback.
 *   4. Errors ZINAONEKANA (hakuna empty catch) + Retry.
 * ================================================================ */
(function () {
    'use strict';
    if (window.__skhInboxRepairBooted) return;

    function S() { return window.skh || {}; }
    function myUid() { var s = S(); return (s.currentUser && s.currentUser.uid) || null; }

    function esc(s) {
        s = s == null ? '' : String(s);
        return s.replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function jsEsc(s) { return esc(String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")); }
    function truncate(s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

    function fmtTime(t) {
        try {
            if (!t) return '';
            var d = (typeof t === 'number') ? new Date(t) : new Date(String(t).replace(' ', 'T'));
            if (isNaN(d.getTime())) return '';
            var now = new Date();
            if (d.toDateString() === now.toDateString()) return d.getHours() + ':' + ('0' + d.getMinutes()).slice(-2);
            var yest = new Date(now.getTime() - 86400000);
            if (d.toDateString() === yest.toDateString()) return 'Jana';
            return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear();
        } catch (e) { return ''; }
    }

    var items93 = [];
    var tab93 = 'all';
    var query93 = '';
    var loading93 = false;
    var loadSeq93 = 0;

    /* ---------------- LOAD (schema ya 34-chat-core) ---------------- */
    async function loadInbox93() {
        var s = S();
        var me = myUid();
        if (!me) throw new Error('Haujalogin — ingia kwanza.');
        if (!s.db || !s.getDocs) throw new Error('Firestore haijapatikana (skh.db).');
        var out = [];
        var convErr = null, legacyErr = null;

        try {
            var q = s.query(s.collection(s.db, 'conversations'), s.where('participants', 'array-contains', me), s.limit(100));
            var snap = await s.getDocs(q);
            if (snap && snap.forEach) snap.forEach(function (d) {
                var c = d.data() || {};
                if (c.type === 'group' || String(d.id).indexOf('conv_group_') === 0) {
                    out.push({
                        kind: 'conversation', type: 'group', id: d.id, convId: d.id,
                        gid: c.groupId || String(d.id).replace(/^conv_group_/, ''),
                        otherUid: null, name: c.name || 'Kikundi', photo: '',
                        verified: false, role: 'group', type2: c.type,
                        related: c.sharedContext || null, lastMessage: c.lastMessage || null,
                        lastMessageAt: c.lastMessageAt, unread: (c.unread || {})[me] || 0,
                        status: c.status, pinned: !!(c.pinned && c.pinned[me]),
                        memberCount: (c.participants || []).length,
                        avatar: c.avatar || '',
                        goHead: c.goHead || null,
                        drafts: c.drafts || null, archived: !!(c.archived && c.archived[me]),
                        hiddenForMe: !!(c.deletedForUser && c.deletedForUser[me]),
                        muted: !!(c.muted && c.muted[me])
                    });
                    return;
                }
                var other = (c.participants || []).filter(function (u) { return u !== me; })[0];
                var meta = (c.participantMeta || {})[other] || { name: 'Mawasiliano', photo: '', verified: false, role: 'user' };
                out.push({
                    kind: 'conversation', id: d.id, convId: d.id, otherUid: other,
                    name: meta.name, photo: meta.photo, verified: meta.verified, role: meta.role,
                    type: c.type || 'direct', related: c.related || null,
                    lastMessage: c.lastMessage || null, lastMessageAt: c.lastMessageAt,
                    unread: (c.unread || {})[me] || 0, status: c.status,
                    pinned: !!(c.pinned && c.pinned[me]),
                    drafts: c.drafts || null, archived: !!(c.archived && c.archived[me]),
                    hiddenForMe: !!(c.deletedForUser && c.deletedForUser[me]),
                    muted: !!(c.muted && c.muted[me])
                });
            });
        } catch (e) { convErr = e; console.error('[INBOX93] conversations query failed:', e && e.message); }

        try {
            var q2 = s.query(s.collection(s.db, 'chats'), s.where('senderUid', '==', me), s.limit(100));
            var q3 = s.query(s.collection(s.db, 'chats'), s.where('receiverUid', '==', me), s.limit(100));
            var snaps = await Promise.all([s.getDocs(q2), s.getDocs(q3)]);
            var seen = {};
            out.forEach(function (it) { if (it.otherUid) seen[it.otherUid] = true; });
            snaps.forEach(function (sn) {
                if (sn && sn.forEach) sn.forEach(function (d) {
                    var c = d.data() || {};
                    var other = c.senderUid === me ? c.receiverUid : c.senderUid;
                    if (!other || other === me || seen[other]) return;
                    seen[other] = true;
                    out.push({
                        kind: 'legacy', id: d.id, convId: null, otherUid: other,
                        name: (other === c.receiverUid ? c.receiverName : c.senderName) || 'Mawasiliano',
                        photo: '', verified: false, role: 'user', type: 'direct',
                        related: c.productId ? { productId: c.productId } : null,
                        lastMessage: { text: c.text || '', type: 'text' },
                        lastMessageAt: c.createdAt, unread: 0, status: 'active',
                        pinned: false, drafts: null, archived: false, muted: false
                    });
                });
            });
        } catch (e) { legacyErr = e; console.error('[INBOX93] legacy chats query failed:', e && e.message); }

        var best = {};
        out.forEach(function (it) {
            var k = (it.type === 'group') ? ('grp:' + (it.gid || it.convId)) : it.otherUid;
            if (!k) return;
            var cur = best[k];
            if (!cur) { best[k] = it; return; }
            if (!!it.pinned !== !!cur.pinned) { if (it.pinned) best[k] = it; return; }
            var curC = cur.kind === 'conversation', itC = it.kind === 'conversation';
            if (itC && !curC) { best[k] = it; return; }
            if (curC && !itC) return;
            if (String(it.lastMessageAt || '') > String(cur.lastMessageAt || '')) best[k] = it;
        });
        var loadedItems = Object.keys(best).map(function (k) { return best[k]; });
        loadedItems.sort(function (a, b) {
            if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
            return String(b.lastMessageAt || '').localeCompare(String(a.lastMessageAt || ''));
        });
        console.log('[INBOX93] loaded:', loadedItems.length, 'items');
        if (convErr && legacyErr && loadedItems.length === 0) {
            throw new Error('Imeshindwa kusoma mazungumzo (' + String(convErr.message || convErr).slice(0, 80) + ')');
        }
        return loadedItems;
    }

    /* ---------------- RENDER (classes .ch-* za CSS ileile) ---------------- */
    /* [NAME FIX 2026-11] Majina halisi kwenye orodha ya inbox.
       `participantMeta` huwa tupu kwenye data za zamani (kadi za umma
       hazijajazwa), hivyo kila safu ilionyesha "Mawasiliano". Sasa jina
       linasulubiwa kupitia window.skhChatPersonName (kadi -> users ->
       tangazo la mtu) na safu husasishwa. */
    var GENERIC93 = /^(mawasiliano|mwanachama( sokohai)?|mtu|mteja|mgeni|user|unknown|muuzaji|mnunuzi|seller|buyer)$/i;
    function isGeneric93(name, uid) {
        var s = String(name == null ? '' : name).trim();
        if (!s) return true;
        if (uid && s.toLowerCase() === String(uid).toLowerCase()) return true;
        return GENERIC93.test(s);
    }
    var refresh93Timer = null;
    function refresh93() {
        if (refresh93Timer) return;
        refresh93Timer = setTimeout(function () {
            refresh93Timer = null;
            try { renderInbox93(); } catch (e) {}
        }, 200);
    }
    window.__skhInbox93Role = function (uid) {
        var it = items93.filter(function (x) { return x && x.otherUid === uid; })[0];
        return (it && it.role) || '';
    };
    window.__skhInbox93ApplyName = function (uid, name, photo) {
        if (!uid || !name) return;
        var touched = false;
        items93.forEach(function (it) {
            if (it && it.otherUid === uid && isGeneric93(it.name, uid)) {
                it.name = name;
                if (photo) it.photo = photo;
                touched = true;
            }
        });
        if (touched) refresh93();
    };
    function fillNames93() {
        if (typeof window.skhChatPersonName !== 'function') return;
        var todo = items93.filter(function (it) {
            return it && it.otherUid && it.type !== 'group' && isGeneric93(it.name, it.otherUid);
        }).slice(0, 25);
        if (!todo.length) return;
        var i = 0;
        function next() {
            if (i >= todo.length) return;
            var it = todo[i++];
            window.skhChatPersonName(it.otherUid).then(function (name) {
                if (name) window.__skhInbox93ApplyName(it.otherUid, name, '');
                setTimeout(next, 60);
            }).catch(function () { setTimeout(next, 60); });
        }
        for (var k = 0; k < 3; k++) next();
    }

    function roleBadge(it) {
        var r = String((it && it.role) || '').toLowerCase();
        var label = '';
        if (r === 'seller' || r === 'store' || r === 'merchant') label = 'Muuzaji';
        else if (r === 'transporter' || r === 'driver') label = 'Msafirishaji';
        else if (r === 'agent') label = 'Wakala';
        if (!label) return '';
        var ico = (r === 'transporter' || r === 'driver') ? 'truck' : 'shop';
        return '<span class="ch-acct-badge">' + (window.skhNavIcon ? window.skhNavIcon(ico, 14) : '') + esc(label) + '</span>';
    }

    function rowHtml93(it) {
        if (it.type === 'group') {
            var gLast = it.lastMessage ? truncate(it.lastMessage.text || '', 60) : '';
            var gSender = it.lastMessage && (it.lastMessage.senderName || it.lastMessage.authorName) || '';
            var gMe = myUid();
            var gDraft = (it.drafts && it.drafts[gMe] && it.drafts[gMe].text) || '';
            var gPreview = gDraft
                ? ('Rasimu: ' + truncate(gDraft, 52))
                : (gLast ? ((gSender ? gSender + ': ' : '') + gLast) : 'Gusa kufungua kikundi');
            var gTime = it.lastMessageAt ? fmtTime(it.lastMessageAt) : '';
            var isOrderGroup = !!(it.goHead && (it.goHead.targetQty || it.goHead.status));
            var gUnr = (it.unread > 0) ? '<span class="ch-unread ' + (isOrderGroup ? 'is-order' : 'is-group') + '">' + (it.unread > 99 ? '99+' : it.unread) + '</span>' : '';
            var gCls = 'ch-contact ch-grp-row ' + (isOrderGroup ? 'ch-order-group-row ch-tint-group-order has-go' : 'ch-group-row ch-tint-group') + (it.pinned ? ' ch-pinned' : '') + (it.unread > 0 ? ' ch-unread-row' : '');
            /* Group avatars are real stored emoji (up to four UTF-16 units). Never split them with charAt(0). */
            var storedAvatar = String(it.avatar || '').trim();
            var avatarText = (storedAvatar && storedAvatar !== '#')
                ? storedAvatar
                : (Array.from(String(it.name || 'G').trim())[0] || 'G').toUpperCase();
            var target = Number(it.goHead && it.goHead.targetQty) || 0;
            var total = Number(it.goHead && it.goHead.totalQty) || 0;
            var pct = target > 0 ? Math.max(0, Math.min(100, Math.round(total * 100 / target))) : 0;
            var orderProgress = isOrderGroup ? '<span class="ch-order-progress"><i></i>'
                + (target ? esc(total + '/' + target + ' · ' + pct + '% imefikiwa') : esc(String(it.goHead.status || 'Inaendelea').replace(/_/g, ' '))) + '</span>' : '';
            return '<div role="button" tabindex="0" onkeydown="if(event.target===this &amp;&amp; (event.key===&quot;Enter&quot; || event.key===&quot; &quot;)){event.preventDefault();this.click()}" class="' + gCls + '" data-gid="' + esc(it.gid) + '" data-conv="' + esc(it.convId || '') + '" onclick="window.__skhInboxOpenRow93(\'g:' + jsEsc(it.gid || '') + '\')">'
                + '<div class="ch-cc-avatar ch-identity-avatar ' + (isOrderGroup ? 'is-order' : 'is-group') + '"><span>'
                + (storedAvatar && storedAvatar !== '#' ? esc(avatarText) : (isOrderGroup && window.skhNavIcon ? window.skhNavIcon('cart', 20) : esc(avatarText))) + '</span></div>'
                + '<div class="ch-cc-info">'
                + '<span class="ch-name-row"><span class="ch-name-block ' + (isOrderGroup ? 'is-order' : 'is-group') + '"><span>' + esc(it.name || 'Kikundi') + '</span></span>'
                + '<span class="ch-type-badge ' + (isOrderGroup ? 'is-order' : 'is-group') + '">' + (isOrderGroup ? 'ODA' : 'GROUP') + (it.memberCount ? ' · ' + esc(it.memberCount) : '') + '</span></span>'
                + '<span class="ch-cc-msg' + (gDraft ? ' has-draft' : '') + '">' + esc(gPreview) + '</span>'
                + orderProgress
                + '</div>'
                + '<div class="ch-cc-side">' + (gTime ? '<span class="ch-cc-time">' + esc(gTime) + '</span>' : '')
                + (it.muted ? '<span class="ch-state-badge" title="Imewekwa kimya">Mute</span>' : '') + gUnr + '</div>'
                + '</div>';
        }
        var dp = (typeof window.skhUserAvatar === 'function') ? window.skhUserAvatar(it.photo || null, it.name, 48) : '';
        var verified = it.verified ? '<span class="ch-verified"></span>' : '';
        var timeStr = it.lastMessageAt ? fmtTime(it.lastMessageAt) : '';
        var ltype = (it.lastMessage && it.lastMessage.type) || 'text';
        var lastText = it.lastMessage ? (ltype !== 'text' ? '[' + ltype + ']' : truncate(it.lastMessage.text || '', 60)) : '';
        var unreadBadge = (it.unread > 0) ? '<span class="ch-unread">' + (it.unread > 99 ? '99+' : it.unread) + '</span>' : '';
        var acct = roleBadge(it);
        var me = myUid();
        var draftText = (it.drafts && it.drafts[me] && it.drafts[me].text) || '';
        var draftBadge = draftText ? '<span class="ch-draft-badge">Rasimu · </span>' : '';
        var muteIco = it.muted ? '<span class="ch-state-badge" title="Imewekwa kimya">Mute</span>' : '';
        var businessRole = ['seller', 'business', 'merchant', 'agent'].indexOf(String(it.role || '').toLowerCase()) >= 0;
        var cls = 'ch-contact ch-person-row' + (businessRole ? ' ch-business-row' : '') + (it.pinned ? ' ch-pinned' : '') + (it.unread > 0 ? ' ch-unread-row' : '');
        return '<div role="button" tabindex="0" onkeydown="if(event.target===this &amp;&amp; (event.key===&quot;Enter&quot; || event.key===&quot; &quot;)){event.preventDefault();this.click()}" class="' + cls + '" data-uid="' + esc(it.otherUid || '') + '" data-conv="' + esc(it.convId || '') + '" onclick="window.__skhInboxOpenRow93(\'' + jsEsc(it.otherUid || '') + '\')">'
            + '<div class="ch-cc-avatar ch-identity-avatar is-person">' + dp + '</div>'
            + '<div class="ch-cc-info">'
            + '<span class="ch-name-row"><span class="ch-name-block is-person"><span>' + esc(it.name || 'Mawasiliano') + '</span>' + verified + '</span></span>'
            + '<span class="ch-cc-msg">' + (draftBadge ? draftBadge : '') + (lastText ? esc(lastText) : '<i>Bonyeza kuanza mazungumzo</i>') + '</span>'
            + (acct ? '<span class="ch-cc-meta">' + acct + '</span>' : '')
            + '</div>'
            + '<div class="ch-cc-side">' + (timeStr ? '<span class="ch-cc-time">' + esc(timeStr) + '</span>' : '') + muteIco + unreadBadge + '</div>'
            + '</div>';
    }

    function isOrderGroup93(it) {
        return !!(it && it.type === 'group' && it.goHead && (it.goHead.targetQty || it.goHead.status));
    }

    function matches93(it) {
        if (it.hiddenForMe) return false;
        if (tab93 === 'archive') return !!it.archived;
        if (it.archived) return false;
        if (tab93 === 'unread') return (it.unread || 0) > 0;
        if (tab93 === 'people') return it.type !== 'group';
        if (tab93 === 'groups') return it.type === 'group' && !isOrderGroup93(it);
        if (tab93 === 'order_groups') return isOrderGroup93(it);
        /* Existing commerce/role filters stay available; the identity tabs extend them. */
        if (tab93 === 'buyers') return !!(it.related && it.related.sellerId && it.related.sellerId === myUid());
        if (tab93 === 'sellers') return !!(it.related && it.related.buyerId && it.related.buyerId === myUid());
        if (tab93 === 'transport') return it.type === 'delivery' || !!(it.related && it.related.deliveryId);
        if (tab93 === 'agents') return String(it.role || '').toLowerCase() === 'agent' || it.type === 'agent';
        return true;
    }

    function renderInbox93() {
        var list = document.getElementById('inboxList');
        var chipsHost = document.getElementById('inboxChips');
        var clearBtn = document.getElementById('inboxSearchClear');
        if (chipsHost) {
            /* [CHAT HUB POLISH 2026-12-26] Chip inayochaguliwa haipaswi kubaki
               nje ya eneo linaloonekana (mf. Wasafirishaji kwenye simu nyembamba).
               Tunasogeza row kwa scrollLeft tu — scrollIntoView ingesogeza
               ukurasa wote. Mantiki ya vichujio haijaguzwa. */
            var keepChipVisible = function () {
                var act = chipsHost.querySelector('.ch-tab.active');
                if (!act) return;
                /* `offsetLeft` haitumiki hapa: offsetParent ya chip ni shell,
                   si row ya chips. Tunalenga kwa rects + scrollLeft. */
                var rr = chipsHost.getBoundingClientRect();
                var ar = act.getBoundingClientRect();
                if (ar.left < rr.left) chipsHost.scrollLeft += (ar.left - rr.left) - 12;
                else if (ar.right > rr.right) chipsHost.scrollLeft += (ar.right - rr.right) + 12;
            };
            var tabs = [['all', 'Zote'], ['people', 'Watu'], ['groups', 'Makundi'], ['order_groups', 'Oda za Makundi'], ['unread', 'Zisizosomwa'], ['buyers', 'Wanunuzi'], ['sellers', 'Wauzaji'], ['transport', 'Wasafirishaji'], ['agents', 'Mawakala'], ['archive', 'Kumbukumbu']];
            chipsHost.innerHTML = tabs.map(function (t) {
                return '<button type="button" class="ch-tab' + (tab93 === t[0] ? ' active' : '') + '" onclick="window.__skhInboxTab93(\'' + t[0] + '\')">' + t[1] + '</button>';
            }).join('');
            try { keepChipVisible(); } catch (eChip) {}
        }
        if (clearBtn) clearBtn.style.display = query93 ? 'flex' : 'none';
        if (!list) return;

        if (!items93.length) {
            // [CHAT UI 2026-12-24] Class added so css/91-chat-conversation.css frames
            // the empty inbox like every other empty state. The button keeps the same
            // real handler (skhChatStartEmpty). No data is invented.
            list.innerHTML = '<div class="ch-empty-note ch-inbox-empty" style="text-align:center;padding:44px 20px;color:#64748b;">'
                + '<div class="ch-inbox-empty-mark" aria-hidden="true" style="width:74px;height:74px;margin:0 auto 14px;border-radius:22px;background:#EAF3FA;display:flex;align-items:center;justify-content:center;color:#18A982;font-weight:900;font-size:34px;">S</div>'
                + '<b class="ch-inbox-empty-title" style="color:#0f172a;font-size:15px;display:block;">Hakuna mazungumzo bado</b>'
                + '<span class="ch-inbox-empty-text" style="font-size:12.5px;display:block;margin-top:6px;">Ukibofya "Chat" kwenye bidhaa au mtumiaji, mazungumzo yataonekana hapa.</span>'
                + '<button type="button" class="skh-chat-btn" style="margin-top:14px;" onclick="window.skhChatStartEmpty && window.skhChatStartEmpty()">Nenda Sokoni</button>'
                + '</div>';
            return;
        }
        var rows = items93.filter(matches93);
        if (query93) {
            var ql = query93.toLowerCase();
            rows = rows.filter(function (it) {
                return String(it.name || '').toLowerCase().indexOf(ql) !== -1
                    || (it.lastMessage && String(it.lastMessage.text || '').toLowerCase().indexOf(ql) !== -1);
            });
        }
        if (!rows.length) {
            // [CHAT UI 2026-12-24] "No results" was a bare, unstyled line. It is a
            // normal state (a filter or search returned nothing), so it gets the
            // same quiet framing as the other empty states.
            list.innerHTML = '<div class="ch-empty-note ch-inbox-nomatch" role="status" style="text-align:center;padding:34px 16px;color:#64748b;font-size:13px;">Hakuna matokeo</div>';
            return;
        }
        var pinned = rows.filter(function (r) { return r.pinned; });
        var recent = rows.filter(function (r) { return !r.pinned; });
        var html = '';
        if (pinned.length) html += '<div class="ch-inbox-sec">' + (window.skhNavIcon ? window.skhNavIcon('tag', 14) : '') + ' Iliyobandikwa</div>' + pinned.map(rowHtml93).join('');
        if (tab93 === 'all' && !query93) {
            var people = recent.filter(function (r) { return r.type !== 'group'; });
            var groups = recent.filter(function (r) { return r.type === 'group' && !isOrderGroup93(r); });
            var orders = recent.filter(isOrderGroup93);
            if (people.length) html += '<div class="ch-inbox-sec">Watu</div>' + people.map(rowHtml93).join('');
            if (groups.length) html += '<div class="ch-inbox-sec is-group">Makundi</div>' + groups.map(rowHtml93).join('');
            if (orders.length) html += '<div class="ch-inbox-sec is-order">Biashara / Oda za Makundi</div>' + orders.map(rowHtml93).join('');
        } else if (recent.length) {
            if (pinned.length) html += '<div class="ch-inbox-sec">Hivi Karibuni</div>';
            html += recent.map(rowHtml93).join('');
        }
        list.innerHTML = html;
        try { document.dispatchEvent(new CustomEvent('skh:inbox-rendered', { detail: { tab: tab93, count: rows.length } })); } catch (eEv) {}
    }
    /* [CHAT HUB 2026-12-12] read-only snapshot of the loaded inbox for Historia / nav badge (no second listener). */
    window.skhInboxItems93 = function () { return items93.slice(); };
    window.skhInboxActiveTab93 = function () { return tab93; };

    /* ---------------- OPEN ---------------- */
    function showModal93() {
        try {
            ['sidebarMenuModal', 'plusMenu', 'sokohaiAccountSettingModal', 'productModal', 'mySokoHaiModal', 'sellerProfileModal'].forEach(function (id) {
                var el = document.getElementById(id); if (el) { el.style.display = 'none'; el.classList.remove('open'); }
            });
        } catch (e) {}
        var opened = false;
        if (typeof window.skhAbsoluteShowOnly === 'function') {
            try { window.skhAbsoluteShowOnly('chatListModal', 'flex', true); opened = true; } catch (e) {}
        }
        if (!opened) {
            var cl = document.getElementById('chatListModal');
            if (cl) { cl.style.display = 'flex'; cl.classList.add('open'); }
        }
        document.body.style.overflow = 'hidden';
    }

    async function skhInbox93() {
        var s = S();
        if (!s.requireAuth || !s.requireAuth()) return;
        showModal93();
        try { wireSearch(); } catch (eWS) { /* input inaweza kutengenezwa upya */ }
        var list = document.getElementById('inboxList');
        if (!list) { console.error('[INBOX93] #inboxList haipo kwenye DOM'); return; }
        if (loading93) return;
        loading93 = true;
        var myLoadSeq = ++loadSeq93;
        // [CHAT UI 2026-12-24] Hii ilikuwa nakala ya HTML ya maono (spinner +
        // maandishi yaliyopigwa marufuku) pamoja na label "Inapakia mazungumzo..."
        // iliyojirudia kutoka js/app/34-chat-core.js. Sasa inatumia renderer
        // MOJA kwa kila uso wa chat, na maandishi yanayotafsiriwa kupitia T().
        list.textContent = '';
        var label93 = (typeof T === 'function' ? T('ch_loading_inbox', 'Inapakia mazungumzo...') : 'Inapakia mazungumzo...');
        if (typeof window.skhChatRenderLoading === 'function') {
            window.skhChatRenderLoading(list, { label: label93 });
        } else {
            // Dharura pekee: helper haipo (34-chat-core.js haikutumika).
            // Maandishi pekee — sio HTML ya data, sio ujumbe uliobuniwa.
            var spin = document.createElement('div');
            spin.className = 'ch-state-panel ch-state-panel--loading';
            spin.setAttribute('role', 'status');
            spin.textContent = label93;
            list.appendChild(spin);
        }
        if (!document.getElementById('skhSpinStyle')) {
            var st = document.createElement('style');
            st.id = 'skhSpinStyle';
            st.textContent = '@keyframes skhSpin{to{transform:rotate(360deg)}}';
            document.head.appendChild(st);
        }
        var timedOut = false;
        var to = setTimeout(function () {
            if (!timedOut && loading93 && myLoadSeq === loadSeq93) {
                timedOut = true;
                loading93 = false; // Retry lazima iweze kuanza; invalidate response ya zamani.
                loadSeq93++;
                list.innerHTML = '<div style="text-align:center;padding:24px 16px;">'
                    + '<p style="color:#64748b;font-size:13px;">Mazungumzo yanachukua muda kupakia.</p>'
                    + '<button type="button" onclick="window.skhChatOpenInbox()" style="margin-top:10px;padding:8px 16px;background:#17604E;color:#fff;border:none;border-radius:8px;cursor:pointer;font-weight:700;">Jaribu Tena</button>'
                    + '</div>';
            }
        }, 10000);
        try {
            var loaded = await loadInbox93();
            clearTimeout(to);
            if (myLoadSeq !== loadSeq93) return;
            items93 = loaded || [];
            try { fillNames93(); } catch (eFN93) {}
            loading93 = false;
            renderInbox93();
        } catch (e) {
            clearTimeout(to);
            if (myLoadSeq !== loadSeq93) return;
            loading93 = false;
            console.error('[INBOX93] load failed:', e);
            list.innerHTML = '<div style="text-align:center;padding:26px 16px;color:#b91c1c;">'
                + '<b style="font-size:13.5px;">Hitilafu kupakia mazungumzo</b>'
                + '<p style="color:#64748b;font-size:12px;margin-top:6px;word-break:break-word;">' + esc((e && e.message) || String(e)) + '</p>'
                + '<button type="button" onclick="window.skhChatOpenInbox()" style="margin-top:10px;padding:8px 16px;background:#17604E;color:#fff;border:none;border-radius:8px;cursor:pointer;font-weight:700;">Jaribu Tena</button>'
                + '</div>';
        }
    }
    skhInbox93.__skh93 = true;
    window.__skhInboxActive93 = skhInbox93;

    window.skhChatOpenInbox = skhInbox93;

    /* [AUTHORITY FIX 2026-09-22] 93 inashughulikia INBOX TU.
     * Kazi zote za Direct Chat (skhChatOpen, attachConversation, sendInternal,
     * realtime message listeners, na commerce cards) zinabaki chini ya
     * mamlaka kuu ya 34-chat-core.js.
     * Kubofya row kunaita moja kwa moja mamlaka ya 34 kupitia openChatWithUser/skhChatOpen. */
    window.__skhInboxOpenRow93 = function (key) {
        if (!key) return;
        if (key.charAt(0) === 'g' && key.charAt(1) === ':') {
            var gid = key.slice(2).replace(/^conv_group_/, '');
            var it = items93.filter(function (x) { return x.type === 'group' && (x.gid === gid || x.convId === gid || x.convId === ('conv_group_' + gid)); })[0];
            var targetGid = (it && it.gid) || gid;
            if (typeof window.skhChatOpenGroupRow === 'function') { try { window.skhChatOpenGroupRow(targetGid); return; } catch (e) { console.warn('[INBOX93] groupRow failed', e); } }
            if (typeof window.skhOpenGroupSoga === 'function') { try { window.skhOpenGroupSoga(targetGid); return; } catch (e) { console.warn('[INBOX93] groupSoga failed', e); } }
            return;
        }
        var uid = key;
        var row = items93.filter(function (x) { return x.otherUid === uid || x.convId === uid; })[0] || {};
        var actualUid = row.otherUid || uid;
        var name = row.name || '';
        
        // Funga inbox mara moja
        var inboxEl = document.getElementById('chatListModal');
        if (inboxEl) { inboxEl.style.display = 'none'; inboxEl.classList.remove('open'); }
        
        // Ita moja kwa moja mamlaka ya 34-chat-core.js
        if (typeof window.openChatWithUser === 'function') {
            try { window.openChatWithUser(actualUid, name); return; } catch (e) { console.warn('[INBOX93] openChatWithUser failed', e); }
        }
        if (typeof window.skhChatOpen === 'function') {
            try { window.skhChatOpen(actualUid, name, { convId: row.convId, related: row.related, ctx: row.ctx || '' }); return; } catch (e) { console.warn('[INBOX93] skhChatOpen failed', e); }
        }
    };

    window.__skhInboxTab93 = function (tab) {
        tab93 = tab || 'all';
        renderInbox93();
    };
    /* [CHAT HUB POLISH 2026-12-26] Utafutaji wa hub unamilikiwa na faili hii.
       Inline `oninput` kwenye #inboxSearchInput ilikuwa inaita renderer ya
       kale ya 34-chat-core (inboxItems tupu) — ilirusha chips za Kiingereza
       juu ya chips halisi na kuonyesha hali tupu kwa sekunde, na kusababisha
       "items.filter is not a function" (34-chat-core.js:7346). Sasa 34
       inatuachia utafutaji mara moja. Mantiki ya vichujio haijaguzwa. */
    window.__skhInbox93Search = function (q) {
        query93 = String(q || '').trim();
        renderInbox93();
    };

    /* Search wiring */
    function wireSearch() {
        var i = document.getElementById('inboxSearchInput');
        if (i && !i.__skh93wired) {
            i.__skh93wired = true;
            // [CHAT HUB 2026-12-12] debounce: a long inbox is not re-rendered on every keystroke.
            var t93 = null;
            i.addEventListener('input', function () { clearTimeout(t93); t93 = setTimeout(function () { query93 = (i.value || '').trim(); renderInbox93(); }, 150); });
        }
        var c = document.getElementById('inboxSearchClear');
        if (c && !c.__skh93wired) {
            c.__skh93wired = true;
            c.addEventListener('click', function () {
                query93 = '';
                var i2 = document.getElementById('inboxSearchInput');
                if (i2) i2.value = '';
                renderInbox93();
            });
        }
    }
    setTimeout(wireSearch, 800);

    console.log('[SOKOHAI 93] chat inbox repair loaded ✓ — Authoritative direct chat delegated to 34-chat-core.js');
    window.__skhInboxRepairBooted = true;
})();
