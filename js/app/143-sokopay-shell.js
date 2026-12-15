/* ==== js/app/143-sokopay-shell.js ====  [SOKOPAY UI 2026-12-12]
 * Presentation shell for the EXISTING SokoPay (html/14-sokopay.html, 17-hub.js, 21-sokopay.js).
 * No business logic, no Firebase calls, no money values computed here.
 *  - Mobile/tablet (<= 1024px): the sidebar is an off-canvas drawer (menu button, overlay, close on navigation,
 *    Escape, Android/browser Back, focus returned to the menu button).
 *  - Desktop: optional icon-only sidebar (remembered per viewer in localStorage).
 *  - Active page: aria-current + header page title follow toggleSokoPayTab's own `.active` class.
 *  - Miamala: renders window.__spTxRows (built by renderSokoPayTransactions from real orders / sokopay_links /
 *    shop_ledger) as a table on desktop and compact cards on mobile, with search + type/status/date filters.
 */
(function () {
    'use strict';
    var MQ = window.matchMedia ? window.matchMedia('(max-width: 1024px)') : { matches: false, addEventListener: function () {} };
    var KEY_COLLAPSED = 'skh_sp_sidebar_collapsed';
    var state = { drawerOpen: false, pushed: false, returnFocus: null };

    function $(id) { return document.getElementById(id); }
    function layout() { return $('sokopayMainLayout'); }
    function sidebar() { return $('sokopayLeftSidebar'); }
    function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

    /* ------------------------------------------------------------------ drawer (mobile/tablet) */
    function overlay() {
        var o = $('spDrawerOverlay');
        if (!o && layout()) {
            o = document.createElement('div');
            o.id = 'spDrawerOverlay';
            o.className = 'sp-drawer-overlay';
            o.setAttribute('aria-hidden', 'true');
            o.addEventListener('click', function () { closeDrawer(); });
            // on the form (not the layout box, which does not always fill the form on phones)
            (document.getElementById('sokopayForm') || layout()).appendChild(o);
        }
        return o;
    }
    function openDrawer() {
        if (!MQ.matches || !layout()) return;
        var ov = overlay(); if (ov) ov.classList.add('is-open');   // explicit class: WebViews without :has()
        var active = document.activeElement;
        state.returnFocus = active && active !== document.body ? active : $('spMenuBtn');
        layout().classList.add('sp-drawer-open');
        state.drawerOpen = true;
        window.__skhSpDrawerOpen = true;
        var b = $('spMenuBtn'); if (b) b.setAttribute('aria-expanded', 'true');
        var sb = sidebar(); if (sb) { sb.setAttribute('role', 'dialog'); sb.setAttribute('aria-modal', 'true'); sb.setAttribute('aria-label', 'Menyu ya SokoPay'); }
        // Preserve the app navigator's state. Replacing it with a bare drawer state made
        // its popstate handler interpret Back as leaving SokoPay and return to Home.
        try {
            var current = history.state && typeof history.state === 'object' ? history.state : {};
            history.pushState(Object.assign({}, current, { skhSpDrawer: 1 }), '');
            state.pushed = true;
        } catch (e) {}
        var first = sb && sb.querySelector('.sp-sidebar-link.active') || (sb && sb.querySelector('.sp-sidebar-link'));
        if (first) setTimeout(function () { try { first.focus(); } catch (e) {} }, 60);
    }
    function closeDrawer(opts) {
        opts = opts || {};
        if (!state.drawerOpen) return;
        state.drawerOpen = false;
        window.__skhSpDrawerOpen = false;
        if (layout()) layout().classList.remove('sp-drawer-open');
        var ov = document.getElementById('spDrawerOverlay'); if (ov) ov.classList.remove('is-open');
        var b = $('spMenuBtn'); if (b) b.setAttribute('aria-expanded', 'false');
        var sb = sidebar(); if (sb) { sb.removeAttribute('role'); sb.removeAttribute('aria-modal'); }
        // If navigation closes the drawer, discard only our own history entry. The app
        // navigator must ignore this one pop; otherwise its old Home reconciliation runs.
        if (state.pushed && !opts.fromPop) {
            state.pushed = false;
            try {
                if (history.state && history.state.skhSpDrawer) {
                    window.__skhSpDrawerIgnoreNavPop = true;
                    state.ignorePops = (state.ignorePops || 0) + 1;
                    history.back();
                }
            } catch (e) { window.__skhSpDrawerIgnoreNavPop = false; }
        }
        state.pushed = opts.fromPop ? false : state.pushed;
        if (!opts.noFocus && b && MQ.matches) {
            var target = state.returnFocus && state.returnFocus.isConnected ? state.returnFocus : b;
            try { target.focus(); } catch (e) { try { b.focus(); } catch (e2) {} }
        }
        state.returnFocus = null;
    }
    window.spOpenDrawer = openDrawer;
    window.spCloseDrawer = closeDrawer;
    window.addEventListener('popstate', function () {
        if (state.ignorePops) { state.ignorePops--; return; }
        if (state.drawerOpen) closeDrawer({ fromPop: true });
    });
    document.addEventListener('keydown', function (e) {
        if (!state.drawerOpen) return;
        if (e.key === 'Escape') { e.stopPropagation(); closeDrawer(); return; }
        if (e.key !== 'Tab') return;
        var sb = sidebar();
        if (!sb) return;
        var focusable = Array.prototype.slice.call(sb.querySelectorAll(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )).filter(function (el) {
            return el.getClientRects().length && el.getAttribute('aria-hidden') !== 'true';
        });
        if (!focusable.length) { e.preventDefault(); return; }
        var first = focusable[0], last = focusable[focusable.length - 1];
        if (e.shiftKey && (document.activeElement === first || !sb.contains(document.activeElement))) {
            e.preventDefault(); last.focus();
        } else if (!e.shiftKey && (document.activeElement === last || !sb.contains(document.activeElement))) {
            e.preventDefault(); first.focus();
        }
    }, true);

    /* ------------------------------------------------------------------ collapsed sidebar (desktop) */
    function applyCollapsed(on) {
        var l = layout(); if (!l) return;
        l.classList.toggle('sp-collapsed', !!on && !MQ.matches);
        var b = $('spSidebarCollapse');
        if (b) {
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
            var lbl = on ? 'Panua menyu' : 'Punguza menyu';
            b.setAttribute('aria-label', lbl); b.setAttribute('title', lbl);
        }
    }
    function collapsedPref() { try { return localStorage.getItem(KEY_COLLAPSED) === '1'; } catch (e) { return false; } }

    /* ------------------------------------------------------------------ active page */
    var TITLES = { overview: 'Muhtasari', pay: 'Lipa', lipa: 'Lipa Moja kwa Moja', create: 'Unda Linki', track: 'Fuatilia',
        transactions: 'Miamala', help: 'Msaada', disputes: 'Migogoro', settings: 'Mipangilio' };
    function syncActive() {
        var sb = sidebar(); if (!sb) return;
        var active = null;
        Array.prototype.forEach.call(sb.querySelectorAll('.sp-sidebar-link'), function (btn) {
            var on = btn.classList.contains('active');
            if (on) { btn.setAttribute('aria-current', 'page'); active = btn; } else btn.removeAttribute('aria-current');
        });
        var t = $('spPageTitle');
        if (active) {
            var key = String(active.id || '').replace('spBtn_', '');
            if (t) t.textContent = TITLES[key] || active.textContent.trim();
            if (layout()) layout().setAttribute('data-sp-tab', key);   // CSS: welcome text only on Muhtasari (mobile)
        }
    }

    /* ------------------------------------------------------------------ Miamala list */
    var STATUS = {
        held: ['Escrow imefungwa', 'blue'], locked: ['Escrow imefungwa', 'blue'], pending: ['Inasubiri', 'orange'], pending_payment: ['Inasubiri malipo', 'orange'],
        processing: ['Inashughulikiwa', 'orange'], awaiting_pickup: ['Inasubiri kuchukuliwa', 'orange'], shipped: ['Imesafirishwa', 'blue'],
        in_transit: ['Njiani', 'blue'], delivered: ['Imefika — inasubiri uthibitisho', 'orange'], paid: ['Imelipwa', 'green'],
        released: ['Imeachiliwa', 'green'], completed: ['Imekamilika', 'green'], disputed: ['Imegombaniwa', 'red'],
        refunded: ['Imerudishwa', 'purple'], cancelled: ['Imeghairiwa', 'neutral'], canceled: ['Imeghairiwa', 'neutral'],
        expired: ['Imeisha muda', 'neutral'], active: ['Hai', 'green'], income: ['Mapato', 'green'], expense: ['Matumizi', 'neutral']
    };
    function statusInfo(st) { var k = String(st || '').toLowerCase(); return STATUS[k] || [k ? k.replace(/_/g, ' ') : '—', 'neutral']; }
    var ROLE = { Buyer: 'Nilizolipa', Seller: 'Nilizopokea', Shop: 'Duka (POS)' };
    function money(n) { var v = Math.abs(Number(n) || 0); return 'TZS ' + v.toLocaleString('en-US'); }
    function when(d) {
        if (!d) return '—';
        var t = new Date(d); if (isNaN(t.getTime())) return '—';
        return t.toLocaleString('sw-TZ', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    }
    function fillStatusOptions(rows) {
        var sel = $('spTxStatus'); if (!sel) return;
        var cur = sel.value, seen = {};
        rows.forEach(function (r) { var k = String(r.status || '').toLowerCase(); if (k) seen[k] = 1; });
        sel.innerHTML = '<option value="">Hali zote</option>' + Object.keys(seen).sort().map(function (k) {
            return '<option value="' + esc(k) + '">' + esc(statusInfo(k)[0]) + '</option>';
        }).join('');
        if (cur && seen[cur]) sel.value = cur;
    }
    window.spRenderTxList = function () {
        var host = $('spTransactionsList'); if (!host) return;
        var rows = Array.isArray(window.__spTxRows) ? window.__spTxRows : [];
        fillStatusOptions(rows);
        if (!rows.length) {
            host.innerHTML = '<div class="sp-empty"><span class="skh-ico" data-ico="clipboard" aria-hidden="true"></span><b>Hujafanya muamala wowote bado.</b><span>Malipo, linki na mauzo yako yataonekana hapa.</span></div>';
            return;
        }
        var q = ($('spTxSearch') && $('spTxSearch').value || '').trim().toLowerCase();
        var type = $('spTxType') ? $('spTxType').value : '';
        var st = $('spTxStatus') ? $('spTxStatus').value : '';
        var days = Number($('spTxRange') ? $('spTxRange').value : 0) || 0;
        var since = days ? Date.now() - days * 86400000 : 0;
        var list = rows.filter(function (r) {
            if (type && r.role !== type) return false;
            if (st && String(r.status || '').toLowerCase() !== st) return false;
            if (since) { var t = r.date ? new Date(r.date).getTime() : 0; if (!t || t < since) return false; }
            if (q && (String(r.title || '') + ' ' + String(r.code || '')).toLowerCase().indexOf(q) === -1) return false;
            return true;
        });
        if (!list.length) { host.innerHTML = '<div class="sp-empty"><b>Hakuna muamala unaolingana na vichujio.</b><span>Badilisha utafutaji au vichujio.</span></div>'; return; }
        var html = '<div class="sp-tx-table" role="table" aria-label="Miamala">'
            + '<div class="sp-tx-row sp-tx-head" role="row"><span role="columnheader">Muamala</span><span role="columnheader">Tarehe</span><span role="columnheader">Kumbukumbu</span><span role="columnheader">Hali</span><span role="columnheader" class="sp-num">Kiasi</span></div>';
        list.forEach(function (r) {
            var info = statusInfo(r.status);
            var neg = Number(r.amount) < 0;
            html += '<div class="sp-tx-row" role="row">'
                + '<span role="cell" class="sp-tx-title"><b>' + esc(r.title || '—') + '</b><small>' + esc(ROLE[r.role] || r.role || '') + '</small></span>'
                + '<span role="cell" class="sp-tx-date">' + esc(when(r.date)) + '</span>'
                + '<span role="cell" class="sp-tx-ref' + (r.code ? '' : ' is-empty') + '">' + (r.code ? '<code>' + esc(r.code) + '</code>' : '<span class="sp-muted">—</span>') + '</span>'
                + '<span role="cell"><span class="sp-badge sp-badge--' + info[1] + '">' + esc(info[0]) + '</span></span>'
                + '<span role="cell" class="sp-tx-amt sp-num ' + (neg ? 'is-out' : 'is-in') + '">' + (neg ? '− ' : '+ ') + esc(money(r.amount)) + '</span>'
                + '</div>';
        });
        host.innerHTML = html + '</div><p class="sp-muted sp-tx-count">Inaonyesha ' + list.length + ' kati ya ' + rows.length + ' (rekodi 50 za karibuni kwa kila chanzo).</p>';
    };
    function wireTxFilters() {
        ['spTxSearch', 'spTxType', 'spTxStatus', 'spTxRange'].forEach(function (id) {
            var el = $(id); if (!el || el.__spWired) return; el.__spWired = true;
            var t = null;
            el.addEventListener(id === 'spTxSearch' ? 'input' : 'change', function () { clearTimeout(t); t = setTimeout(window.spRenderTxList, id === 'spTxSearch' ? 150 : 0); });
        });
    }

    /* ------------------------------------------------------------------ boot */
    function boot() {
        var sb = sidebar(); if (!sb || sb.__spShell) return;
        sb.__spShell = true;
        var mb = $('spMenuBtn'); if (mb) mb.addEventListener('click', function () { state.drawerOpen ? closeDrawer() : openDrawer(); });
        var dc = $('spDrawerClose'); if (dc) dc.addEventListener('click', function () { closeDrawer(); });
        var cb = $('spSidebarCollapse');
        if (cb) cb.addEventListener('click', function () {
            var on = !layout().classList.contains('sp-collapsed');
            try { localStorage.setItem(KEY_COLLAPSED, on ? '1' : '0'); } catch (e) {}
            applyCollapsed(on);
        });
        // Navigation inside the drawer closes it (the existing onclick switches the tab first).
        sb.addEventListener('click', function (e) {
            if (!state.drawerOpen) return;
            var b = e.target.closest && e.target.closest('.sp-sidebar-link, .sp-support-link, .sp-account-actions button');
            if (b) setTimeout(function () { closeDrawer({ noFocus: true }); }, 0);
        });
        if (typeof MutationObserver === 'function') {
            new MutationObserver(syncActive).observe(sb, { subtree: true, attributes: true, attributeFilter: ['class'] });
        }
        MQ.addEventListener && MQ.addEventListener('change', function () { if (!MQ.matches) closeDrawer({ noFocus: true }); applyCollapsed(collapsedPref()); });
        // Leaving SokoPay (closeModals) never leaves a stale open drawer.
        var form = $('sokopayForm');
        if (form && typeof MutationObserver === 'function') {
            new MutationObserver(function () {
                var open = getComputedStyle(form).display !== 'none';
                // the app's fixed bottom bar (z-index 4000) sits above the form overlay on phones: hide it while SokoPay is open
                document.body.classList.toggle('skh-sokopay-open', open);
                if (!open) closeDrawer({ noFocus: true });
            })
                .observe(form, { attributes: true, attributeFilter: ['style', 'class'] });
        }
        if (form) document.body.classList.toggle('skh-sokopay-open', getComputedStyle(form).display !== 'none');
        applyCollapsed(collapsedPref());
        syncActive();
        wireTxFilters();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
    window.skhSokoPayShell = { state: state, statusInfo: statusInfo, boot: boot };
})();
