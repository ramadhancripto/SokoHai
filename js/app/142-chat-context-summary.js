/* ==== js/app/142-chat-context-summary.js ====  [CHAT COMPACT 2026-12-12]
 * One compact product/order summary above the composer instead of stacked blocks.
 *
 * Input (unchanged producers):
 *  - #chatContextBar      (34-chat-core.js renderContextBar: context card + Tazama/Duka/Hali ya Oda/Fuatilia buttons)
 *  - #chatAttachedProduct (07-product.js skhRenderAttachedProduct: "Bidhaa imeambatishwa" + remove ×)
 *  - bar.__skhRelated     (the pair-guarded conversation context: productId / orderId / deliveryId ...)
 * Output:
 *  - Summary row: thumbnail · name · real order status + quantity (when an order exists) · expand chevron.
 *  - Expandable details: every existing action button + fields read from the REAL orders/{orderId} document
 *    (order number, quantity, unit price, total, payment, status, delivery fee, address) — each row only when
 *    that field exists. Nothing is computed or invented; a read failure says so.
 *  - The attached-product strip is folded into the summary only when it is the SAME item (no duplicate title),
 *    keeping its remove action. Different items keep their own strip.
 * No new listeners on Firestore: one getDoc per orderId, cached for the session.
 */
(function () {
    'use strict';
    function skhNow() { return window.skh || {}; }   // looked up at use time (never a stale reference)
    var orderCache = {};          // orderId -> Promise<{ok, data}>
    var expandedByConv = {};      // convId -> bool (per-conversation memory, session only)

    function $(id) { return document.getElementById(id); }
    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
    }
    function money(n) { return (n != null && isFinite(Number(n))) ? 'TSh ' + Math.round(Number(n)).toLocaleString('en-US') : ''; }
    function convId() { return (skhNow().chatCore && skhNow().chatCore.convId) || ''; }

    var STATUS = {
        pending: 'Inasubiri', pending_payment: 'Inasubiri malipo', held: 'Malipo yamehifadhiwa (escrow)', paid: 'Imelipwa',
        accepted: 'Imekubaliwa', confirmed: 'Imethibitishwa', processing: 'Inaandaliwa', seller_confirmed_handover: 'Muuzaji amekabidhi',
        picked_up: 'Imechukuliwa', in_transit: 'Njiani', delivered: 'Imefika', completed: 'Imekamilika',
        cancelled: 'Imeghairiwa', canceled: 'Imeghairiwa', refunded: 'Imerejeshwa', disputed: 'Kuna mgogoro', resolved: 'Mgogoro umetatuliwa'
    };
    var PAY = { paid: 'Imelipwa', unpaid: 'Haijalipwa', pending: 'Inasubiri', failed: 'Imeshindikana', refunded: 'Imerejeshwa' };
    function label(map, v) { var k = String(v || '').toLowerCase(); return map[k] || k.replace(/_/g, ' '); }

    function loadOrder(id) {
        if (!id || !skhNow().db || typeof skhNow().getDoc !== 'function') return Promise.resolve({ ok: false });
        if (!orderCache[id]) {
            orderCache[id] = skhNow().getDoc(skhNow().doc(skhNow().db, 'orders', id)).then(function (s) {
                return (s && s.exists && s.exists()) ? { ok: true, data: s.data() || {} } : { ok: false, missing: true };
            }).catch(function () { delete orderCache[id]; return { ok: false }; });
        }
        return orderCache[id];
    }

    function keepScroll(fn) {
        var m = $('chatMessages');
        var dist = m ? (m.scrollHeight - m.scrollTop - m.clientHeight) : 0;
        fn();
        if (m) requestAnimationFrame(function () { m.scrollTop = Math.max(0, m.scrollHeight - m.clientHeight - dist); });
    }

    function setExpanded(bar, on) {
        bar.classList.toggle('is-expanded', !!on);
        var t = bar.querySelector('.ch-ctx-toggle');
        if (t) { t.setAttribute('aria-expanded', on ? 'true' : 'false'); t.setAttribute('aria-label', on ? 'Ficha maelezo ya bidhaa/oda' : 'Onyesha maelezo ya bidhaa/oda'); }
        var c = convId(); if (c) expandedByConv[c] = !!on;
    }

    function detailRows(o) {
        var rows = [];
        function row(k, v) { if (v !== '' && v != null) rows.push('<div class="ch-ctx-row"><span>' + esc(k) + '</span><b>' + esc(v) + '</b></div>'); }
        row('Namba ya oda', o.orderNumber || '');
        row('Bidhaa', o.productTitle || o.title || '');
        row('Idadi', o.quantity != null ? String(o.quantity) + (o.unit ? ' ' + o.unit : '') : '');
        row('Bei kwa kipande', o.unitPrice != null ? money(o.unitPrice) : '');
        row('Jumla', o.totalAmount != null ? money(o.totalAmount) : (o.total != null ? money(o.total) : ''));
        row('Malipo', o.paymentStatus ? label(PAY, o.paymentStatus) : '');
        row('Hali ya oda', o.status ? label(STATUS, o.status) : '');
        var fee = o.deliveryFee != null ? o.deliveryFee : o.shippingFee;
        row('Ada ya usafirishaji', fee != null && isFinite(Number(fee)) ? money(fee) : '');
        var addr = o.deliveryAddress;
        if (addr && typeof addr === 'object') addr = addr.address || addr.label || addr.text || '';
        row('Anwani ya kufikisha', typeof addr === 'string' ? addr.slice(0, 160) : '');
        return rows.join('');
    }

    function build() {
        var bar = $('chatContextBar');
        var attach = $('chatAttachedProduct');
        if (!bar || bar.style.display === 'none' || !bar.innerHTML.trim()) {
            if (attach) attach.classList.remove('ch-attach-merged');
            return;
        }
        if (bar.__skhBuilding) return;
        bar.__skhBuilding = true;
        try {
            var related = bar.__skhRelated || {};
            var card = bar.querySelector('.ch-ctxcard');
            var actions = bar.querySelector('.ch-ctxbar');
            bar.classList.add('ch-ctx-compact');

            // Summary host: the existing context card, or a minimal order/delivery row when only buttons exist.
            var sum = card;
            if (!sum) {
                sum = bar.querySelector('.ch-ctx-sumrow');
                if (!sum) {
                    sum = document.createElement('div');
                    sum.className = 'ch-ctxcard ch-ctx-sumrow';
                    sum.innerHTML = '<div class="ch-ctx-sumtxt"><b>' + (related.orderId ? 'Oda ya mazungumzo haya' : (related.deliveryId ? 'Usafirishaji' : 'Biashara')) + '</b><small class="ch-ctx-sumsub"></small></div>';
                    bar.insertBefore(sum, bar.firstChild);
                }
            }
            sum.classList.add('ch-ctx-summary');

            // Details panel = every existing action + real order fields.
            var details = bar.querySelector('.ch-ctx-details');
            if (!details) {
                details = document.createElement('div');
                details.className = 'ch-ctx-details';
                details.id = 'chatCtxDetails';
                details.innerHTML = '<div class="ch-ctx-order"></div>';
                bar.appendChild(details);
            }
            if (actions && actions.parentNode !== details) details.appendChild(actions);
            // The card's own "Tazama Bidhaa/Huduma/Usafiri" button is hidden on <=360px screens (CSS):
            // keep the same action reachable inside the details.
            var cardBtn = card && card.querySelector('.ch-ctxbtn');
            if (cardBtn && !details.querySelector('.ch-ctx-viewclone')) {
                var holder = details.querySelector('.ch-ctxbar');
                if (!holder) { holder = document.createElement('div'); holder.className = 'ch-ctxbar'; details.appendChild(holder); }
                var clone = cardBtn.cloneNode(true);           // same onclick attribute = same existing action
                clone.classList.add('ch-ctx-viewclone');
                holder.insertBefore(clone, holder.firstChild);
            }
            var hasViewBtn = !!cardBtn;

            // Same item attached twice -> fold the strip into the summary, keep its remove action.
            var active = skhNow().activeChatProduct || skhNow().activeChatService || skhNow().activeChatTransport;
            var same = !!(card && active && active.id && card.getAttribute('data-ctx-id') === String(active.id) && attach && attach.style.display !== 'none');
            if (attach) attach.classList.toggle('ch-attach-merged', same);
            var pill = sum.querySelector('.ch-ctx-attached');
            if (same && !pill) {
                pill = document.createElement('span');
                pill.className = 'ch-ctx-attached';
                pill.innerHTML = 'Imeambatishwa <button type="button" aria-label="Ondoa bidhaa iliyoambatishwa" title="Ondoa">&times;</button>';
                pill.querySelector('button').addEventListener('click', function (e) { e.stopPropagation(); if (window.skhClearAttachedProduct) window.skhClearAttachedProduct(); });
                (sum.querySelector('div[style*="flex:1"]') || sum).appendChild(pill);
            } else if (!same && pill) pill.remove();

            var hasDetails = !!actions || !!related.orderId || hasViewBtn;
            var tog = sum.querySelector('.ch-ctx-toggle');
            if (hasDetails && !tog) {
                tog = document.createElement('button');
                tog.type = 'button';
                tog.className = 'ch-ctx-toggle';
                tog.setAttribute('aria-controls', 'chatCtxDetails');
                tog.innerHTML = '<span class="ch-ctx-chev" aria-hidden="true"></span>'; // CSS chevron: immune to global svg sizing rules
                tog.addEventListener('click', function (e) { e.stopPropagation(); keepScroll(function () { setExpanded(bar, !bar.classList.contains('is-expanded')); }); });
                sum.appendChild(tog);
            } else if (!hasDetails && tog) tog.remove();

            /* [STICKY PRODUCT CARD 2026-12-26] Kadi iliyofungwa inaonyesha PICHA
               pekee; kubonyeza picha (au mahali popote kwenye kadi) kunafungua
               maelezo — chevron ya 30px pekee ilikuwa ndogo mno kugusa.
               Vitufe halisi (ondoa ×, Tazama Bidhaa) havizingirwi. */
            if (!sum.__skhCtxTap) {
                sum.__skhCtxTap = true;
                sum.addEventListener('click', function (e) {
                    if (bar.classList.contains('is-expanded')) return;
                    var btn = e.target && e.target.closest ? e.target.closest('button') : null;
                    if (btn && !btn.classList.contains('ch-ctx-toggle')) return;
                    e.preventDefault();
                    keepScroll(function () { setExpanded(bar, true); });
                });
            }
            setExpanded(bar, hasDetails && !!expandedByConv[convId()]);

            // Real order data (status + quantity in the summary, full fields in the details).
            var orderHost = details.querySelector('.ch-ctx-order');
            var oid = related.orderId || '';
            if (orderHost.getAttribute('data-order') !== oid) {
                orderHost.setAttribute('data-order', oid);
                orderHost.innerHTML = '';
                var st0 = sum.querySelector('.ch-ctx-status'); if (st0) st0.remove();
                if (oid) {
                    orderHost.innerHTML = '<div class="ch-ctx-row is-muted"><span>Inapakia taarifa za oda…</span></div>';
                    loadOrder(oid).then(function (r) {
                        if (orderHost.getAttribute('data-order') !== oid) return;
                        if (!r.ok) { orderHost.innerHTML = '<div class="ch-ctx-row is-muted"><span>' + (r.missing ? 'Oda hii haipatikani.' : 'Taarifa za oda hazikupatikana sasa.') + '</span></div>'; return; }
                        var o = r.data;
                        orderHost.innerHTML = detailRows(o) || '<div class="ch-ctx-row is-muted"><span>Hakuna maelezo zaidi ya oda.</span></div>';
                        var bits = [];
                        if (o.status) bits.push(label(STATUS, o.status));
                        if (o.quantity != null) bits.push('Idadi ' + o.quantity);
                        if (!bits.length) return;
                        var chip = document.createElement('span');
                        chip.className = 'ch-ctx-status';
                        chip.textContent = bits.join(' · ');
                        var host = sum.querySelector('.ch-ctx-sumsub') || sum.querySelector('div[style*="flex:1"]') || sum;
                        host.appendChild(chip);
                    });
                }
            }
        } finally {
            bar.__skhBuilding = false;
        }
    }

    document.addEventListener('skh:chat-context', function () { requestAnimationFrame(build); });
    function boot() {
        var attach = $('chatAttachedProduct');
        if (attach && typeof MutationObserver === 'function' && !attach.__ctxObs) {
            attach.__ctxObs = new MutationObserver(function () { requestAnimationFrame(build); });
            attach.__ctxObs.observe(attach, { attributes: true, attributeFilter: ['style'], childList: true });
        }
        build();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
    window.skhChatContextSummary = { build: build, _detailRows: detailRows };
})();
