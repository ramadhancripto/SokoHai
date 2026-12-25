/* ==== js/app/18-cockpit.js ==== */
import { skh } from './00-bootstrap.js';

function T(key, en, vars) {
    var s = null;
    try { if (window.t) s = window.t(key, vars); } catch (e) {}
    if (!s || s === key) {
        s = en;
        if (vars) Object.keys(vars).forEach(function (k) { s = String(s).split('{' + k + '}').join(vars[k]); });
    }
    return s;
}


window.initControlTowerCharts = function(data) {
    // [PERF 2026-09] Chart.js hupakuliwa kwa uvivu; pakua kisha jiite upya.
    if (typeof Chart === 'undefined') {
        if (window.skhLoadChart) window.skhLoadChart().then(function () { window.initControlTowerCharts(data); }).catch(function () {});
        return;
    }
    // [REAL DATA 2026-09] Hesabu za kweli kutoka ledger — sifuri ikiwa hakuna rekodi.
    var __dayKey = function (d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    var __days = [];
    for (var i = 6; i >= 0; i--) {
        var dd = new Date(); dd.setHours(0, 0, 0, 0); dd.setDate(dd.getDate() - i);
        __days.push(dd);
    }
    var __sales = [0,0,0,0,0,0,0], __profit = [0,0,0,0,0,0,0], __orders = [0,0,0,0,0,0,0],
        __debtEntries = [], __custPerDay = [{map:{}},{map:{}},{map:{}},{map:{}},{map:{}},{map:{}},{map:{}}];
    if (data && data.ledgerSnap && !data.ledgerSnap.empty) {
        data.ledgerSnap.forEach(function (docSnap) {
            var l = docSnap.data();
            var when = l.date ? new Date(l.date) : null;
            if (!when || isNaN(when.getTime())) return;
            var key = __dayKey(when);
            var idx = -1;
            for (var k = 0; k < 7; k++) { if (__dayKey(__days[k]) === key) { idx = k; break; } }
            var amt = parseFloat(l.amount) || 0;
            if (l.type === 'income_offline' || l.type === 'income_online') {
                if (idx >= 0) { __sales[idx] += amt; __profit[idx] += (parseFloat(l.profit) || 0); __orders[idx] += 1;
                    var cn = String(l.customerName || l.title || '').toLowerCase().trim();
                    if (cn) __custPerDay[idx].map[cn] = true;
                }
            } else if (l.type === 'debt' && l.status === 'pending') {
                __debtEntries.push({ when: when, amt: amt });
                var cn2 = String(l.customerName || l.title || '').toLowerCase().trim();
                if (idx >= 0 && cn2) __custPerDay[idx].map[cn2] = true;
            }
        });
    }
    // Madeni yaliyosalia kwa siku (kubuni balance inayopungua kwa siku — sum ya madeni yaliyobaki hadi siku hiyo)
    var __debtsByDay = __days.map(function (d) {
        var total = 0;
        __debtEntries.forEach(function (e) { if (e.when <= new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59)) total += e.amt; });
        return total;
    });
    // Wateja wapya kwa siku (wale walioonekana kwa mara ya kwanza siku hiyo)
    var __seenCust = {}, __newCustByDay = [0,0,0,0,0,0,0];
    for (var i2 = 0; i2 < 7; i2++) {
        var cMap = __custPerDay[i2].map, cnt = 0;
        for (var nm in cMap) { if (!__seenCust[nm]) { __seenCust[nm] = true; cnt++; } }
        __newCustByDay[i2] = cnt;
    }

    // 1. Sparklines za KPI Cards za Juu (REAL kutoka ledger)
    const sparklineConfigs = {
        sparklineSales: { data: __sales, color: '#10b981' },
        sparklineProfit: { data: __profit, color: '#3b82f6' },
        sparklineOrders: { data: __orders, color: '#8b5cf6' },
        sparklineDebts: { data: __debtsByDay, color: '#ef4444' },
        sparklineCustomers: { data: __newCustByDay, color: '#06b6d4' }
    };

    Object.keys(sparklineConfigs).forEach(id => {
        window.safeCreateChart(id, {
            type: 'line',
            data: {
                labels: ['', '', '', '', '', '', ''],
                datasets: [{
                    data: sparklineConfigs[id].data,
                    borderColor: sparklineConfigs[id].color,
                    borderWidth: 1.5,
                    pointRadius: 0,
                    fill: false,
                    tension: 0.4
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: { x: { display: false }, y: { display: false } }
            }
        });
    });

    // 2. Chati Kuu ya Mwenendo wa Mauzo (REAL — siku 7 zilizopita)
    var __dayLabels = __days.map(function (d) { return d.toLocaleDateString('sw-TZ', { day: '2-digit', month: 'short' }); });
    window.safeCreateChart('adaptiveShopChart', {
        type: 'line',
        data: {
            labels: __dayLabels,
            datasets: [{
                label: 'Sales (TZS)',
                data: __sales,
                borderColor: '#6366f1',
                borderWidth: 3,
                tension: 0.35,
                fill: true,
                backgroundColor: 'rgba(99, 102, 241, 0.05)'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                x: { grid: { display: false } },
                y: { grid: { borderDash: [5, 5] } }
            }
        }
    });

    // 3. Sales by Category (Donut Chart — REAL kutoka bidhaa zako halisi)
    var __catCount = {}, __catLabels = [], __catData = [];
    if (data && data.prodSnap && !data.prodSnap.empty) {
        data.prodSnap.forEach(function (docSnap) {
            var p = docSnap.data();
            var cat = String(p.category || p.cat || 'Nyingine').trim() || 'Nyingine';
            __catCount[cat] = (__catCount[cat] || 0) + 1;
        });
    }
    var __catEntries = Object.keys(__catCount).map(function (k) { return [k, __catCount[k]]; })
        .sort(function (a, b) { return b[1] - a[1]; }).slice(0, 5);
    if (__catEntries.length === 0) { __catLabels = ['Hakuna bidhaa bado']; __catData = [1]; }
    else { __catLabels = __catEntries.map(function (e) { return e[0]; }); __catData = __catEntries.map(function (e) { return e[1]; }); }
    window.safeCreateChart('salesCategoryChart', {
        type: 'doughnut',
        data: {
            labels: __catLabels,
            datasets: [{
                data: __catData,
                backgroundColor: ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#64748b'],
                borderWidth: 0
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            cutout: '70%'
        }
    });
};

window.runBusinessAlertsEngine = function(data) {
    const alertsList = document.getElementById('ctAlertsList');
    if (!alertsList) return;

    let alertList = [];

    // 1. Kagua ufanisi wa faida
    if (data.totalProfit < (data.totalSales * 0.15)) {
        alertList.push({
            type: "danger",
            title: "Faida Ipo Chini ya 15%",
            desc: "Ufanisi wa faida upo chini leo. Kagua bei za stoo.",
            time: "Sasa hivi"
        });
    }

    // 2. Kagua bidhaa zinazokaribia kuisha stoo
    if (data.lowStockCount > 0) {
        alertList.push({
            type: "warning",
            title: "Low Stock Alert",
            desc: `${data.lowStockCount} products are running low`,
            time: "5m ago"
        });
    }

    // 3. Outstanding Debt Warning
    if (data.activeDebts > 2000000) {
        alertList.push({
            type: "danger",
            title: "High Debt Alert",
            desc: "Wateja wanadaiwa kiasi kikubwa sana leo.",
            time: "45m ago"
        });
    }

    // Fallback kama kila kitu kipo sawa kabisa
    if (alertList.length === 0) {
        alertList.push({
            type: "success",
            title: "System Update",
            desc: "System will be updated at 12AM",
            time: "1h ago"
        });
    }

    alertsList.innerHTML = alertList.map(al => {
        const iconBg = al.type === 'danger' ? '#fee2e2' : (al.type === 'warning' ? '#fef3c7' : '#dcfce7');
        const iconColor = al.type === 'danger' ? '#ef4444' : (al.type === 'warning' ? '#b45309' : '#16a34a');
        const iconSymbol = al.type === 'danger' ? '' : (al.type === 'warning' ? '' : '');
        return `
            <div class="ct-alert-item" style="display: flex; gap: 12px; background: #f8fafc; border: 1px solid #e2e8f0; padding: 12px; border-radius: 12px; align-items: center;"> <div class="ct-alert-icon" style="font-size: 14px; background: ${iconBg}; color: ${iconColor}; width: 30px; height: 30px; border-radius: 50%; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
                    ${iconSymbol}
                </div> <div class="ct-alert-content"> <b style="display: block; font-size:13px; color: #0f172a; margin: 0;">${al.title}</b> <span style="font-size:12.5px; color: #64748b;">${al.desc}</span> </div> </div>`;
    }).join('');
};

const POS_SYNC_LEASE_KEY = 'sokohai_pos_offline_sync_lease';
const POS_SYNC_LEASE_MS = 30000;
const POS_SYNC_MAX_ATTEMPTS = 5;
const POS_SYNC_OWNER = 'tab-' + ((window.crypto && window.crypto.randomUUID) ? window.crypto.randomUUID() : Date.now() + '-' + Math.random());

const posSyncReadQueue = () => window.posOfflineQueue ? window.posOfflineQueue.read() : [];
const posSyncWriteQueue = queue => window.posOfflineQueue ? window.posOfflineQueue.write(queue) : false;

function posSyncUpdate(queueId, patch) {
    const queue = posSyncReadQueue();
    const next = queue.map(item => item.queueId === queueId ? Object.assign({}, item, patch) : item);
    posSyncWriteQueue(next);
    renderPosOfflineQueueStatus(next);
    return next.find(item => item.queueId === queueId) || null;
}

function renderPosOfflineQueueStatus(queue = posSyncReadQueue()) {
    const el = document.getElementById('posOfflineQueueStatus');
    if (!el) return;
    const legacy = queue.filter(item => item && item.legacy).length;
    const pending = queue.filter(item => item && ['QUEUED', 'SYNCING', 'RETRY_WAIT'].includes(item.status)).length;
    const failed = queue.filter(item => item && ['FAILED', 'CONFLICT'].includes(item.status)).length;
    const synced = queue.filter(item => item && item.status === 'SYNCED').length;
    const parts = [];
    if (pending) parts.push(`${pending} pending`);
    if (failed) parts.push(`${failed} review`);
    if (legacy) parts.push(`${legacy} legacy`);
    if (synced) parts.push(`${synced} synced`);
    el.textContent = parts.length ? 'Offline POS: ' + parts.join(' · ') : 'Offline POS: hakuna mauzo yanayosubiri.';
}

function posSyncLeaseActive() {
    try {
        const raw = skh.localStorage.getItem(POS_SYNC_LEASE_KEY);
        const lease = raw ? JSON.parse(raw) : null;
        return lease && lease.expiresAt > Date.now() && lease.owner !== POS_SYNC_OWNER;
    } catch (e) {
        return false;
    }
}

function posSyncAcquireLease() {
    if (posSyncLeaseActive()) return false;
    const lease = { owner: POS_SYNC_OWNER, expiresAt: Date.now() + POS_SYNC_LEASE_MS };
    try {
        skh.localStorage.setItem(POS_SYNC_LEASE_KEY, JSON.stringify(lease));
        const check = JSON.parse(skh.localStorage.getItem(POS_SYNC_LEASE_KEY) || '{}');
        return check.owner === POS_SYNC_OWNER;
    } catch (e) {
        return false;
    }
}

function posSyncReleaseLease() {
    try {
        const lease = JSON.parse(skh.localStorage.getItem(POS_SYNC_LEASE_KEY) || '{}');
        if (lease.owner === POS_SYNC_OWNER) skh.localStorage.removeItem(POS_SYNC_LEASE_KEY);
    } catch (e) {}
}

function posSyncErrorCode(error) {
    return String(error && (error.code || error.status) || '').toLowerCase();
}

function posSyncErrorText(error) {
    return String(error && error.message || error || 'Unknown sync error');
}

function posSyncIsTransient(error) {
    const code = posSyncErrorCode(error);
    const message = posSyncErrorText(error).toLowerCase();
    return !navigator.onLine
        || ['unavailable', 'deadline-exceeded', 'internal', 'unknown', 'network-error'].includes(code)
        || message.includes('network')
        || message.includes('timeout');
}

function posSyncIsConflict(error) {
    const code = posSyncErrorCode(error);
    const message = posSyncErrorText(error).toLowerCase();
    return code === 'already-exists'
        || message.includes('stock haitoshi')
        || message.includes('stock')
        || message.includes('price')
        || message.includes('bei')
        || message.includes('conflict')
        || message.includes('idempotency key');
}

async function posSyncCheckPriceConflict(item) {
    const snapshots = Array.isArray(item.displayPriceSnapshots) ? item.displayPriceSnapshots : [];
    if (!snapshots.length || !skh.getDoc || !skh.doc) return null;
    for (const snapshot of snapshots) {
        const productSnap = await skh.getDoc(skh.doc(skh.db, 'products', snapshot.productId));
        if (!productSnap.exists()) return `Product ${snapshot.productId} haipo tena.`;
        const product = productSnap.data() || {};
        const expected = item.items.find(line => line.productId === snapshot.productId);
        const selectedPrice = expected && expected.pricingMode === 'wholesale' ? Number(product.wholesalePrice) : Number(product.price);
        const queuedPrice = expected && expected.pricingMode === 'wholesale' ? Number(snapshot.wholesalePrice) : Number(snapshot.retailPrice);
        if (Number.isFinite(queuedPrice) && Number.isFinite(selectedPrice) && Math.abs(queuedPrice - selectedPrice) > 0.0001) {
            return `Bei ya Product ${snapshot.productId} imebadilika tangu sale iwe queued.`;
        }
    }
    return null;
}

function posSyncPayload(item) {
    return {
        idempotencyKey: item.idempotencyKey,
        businessId: item.businessId,
        storeId: item.storeId,
        items: item.items,
        discountRequest: item.discountRequest,
        payment: item.payment,
        customer: item.customer
    };
}

// [AGENT/OFFLINE-SELLER COMPLETION 2026-12-24] Kinga ya kutofautisha kwa muuzaji.
// Kitendo cha sync kiliendesha PIA vitu vya muuzaji mwingine; server ilikataa
// (cashierId si mtu huyu) na kipengele kiligeuza kuwa FAILED -> mauzo ya mtu
// mwingine yaliharibika. Sasa kipengele cha mtu mwingine hakitumwi kabisa.
function posSyncItemOwner(item) {
    if (!item || typeof item !== 'object') return '';
    try {
        if (window.skhOfflineScope && typeof window.skhOfflineScope.ownerOf === 'function') {
            return window.skhOfflineScope.ownerOf(item) || '';
        }
    } catch (e) { /* chini */ }
    return String(item.cashierId || item.sellerId || item.ownerUid || '');
}

function posSyncItemIsMine(item) {
    const uid = skh.currentUser && skh.currentUser.uid;
    if (!uid) return false;
    const owner = posSyncItemOwner(item);
    // Kipengele kisichobadilishwa na hakina mmiliki: hakipitiwi kwa usalama.
    if (!owner) return false;
    return owner === uid;
}

async function syncOnePosQueueItem(item) {
    try {
        if (!posSyncItemIsMine(item)) {
            // Kipengele cha muuzaji mwingine: hakitumwi, hakibadilishwi.
            return 'foreign';
        }
        if (window.posOfflineQueue && window.posOfflineQueue.fingerprint && window.posOfflineQueue.fingerprintInput) {
            const currentFingerprint = await window.posOfflineQueue.fingerprint(window.posOfflineQueue.fingerprintInput(item));
            if (currentFingerprint !== item.requestFingerprint) {
                posSyncUpdate(item.queueId, { status: 'CONFLICT', lastError: 'QUEUE_PAYLOAD_FINGERPRINT_MISMATCH', nextAttemptAt: null });
                return 'conflict';
            }
        }
        const priceConflict = await posSyncCheckPriceConflict(item);
        if (priceConflict) {
            posSyncUpdate(item.queueId, { status: 'CONFLICT', lastError: priceConflict, nextAttemptAt: null });
            return 'conflict';
        }

        const response = await skh.wrapCallable('posSale')(posSyncPayload(item));
        const result = response && response.data ? response.data : response;
        posSyncUpdate(item.queueId, {
            status: 'SYNCED',
            serverSaleId: result && result.saleId ? result.saleId : null,
            lastAttemptAt: new Date().toISOString(),
            nextAttemptAt: null,
            lastError: null
        });
        return 'synced';
    } catch (error) {
        const attempts = Number(item.attempts || 0);
        const message = posSyncErrorText(error);
        if (posSyncIsConflict(error)) {
            posSyncUpdate(item.queueId, { status: 'CONFLICT', lastAttemptAt: new Date().toISOString(), nextAttemptAt: null, lastError: message });
            return 'conflict';
        }
        if (posSyncIsTransient(error) && attempts < POS_SYNC_MAX_ATTEMPTS) {
            const delay = Math.min(15 * 60 * 1000, 15000 * (2 ** Math.max(0, attempts - 1)));
            posSyncUpdate(item.queueId, { status: 'RETRY_WAIT', lastAttemptAt: new Date().toISOString(), nextAttemptAt: new Date(Date.now() + delay).toISOString(), lastError: message });
            setTimeout(() => { if (navigator.onLine) syncPosOfflineQueue('backoff'); }, delay + 50);
            return 'retry';
        }
        posSyncUpdate(item.queueId, { status: 'FAILED', lastAttemptAt: new Date().toISOString(), nextAttemptAt: null, lastError: message });
        return 'failed';
    }
}

const isLegacyPosQueueItem = item => Boolean(item && item.legacy === true);

async function syncPosOfflineQueue(reason = 'manual') {
    renderPosOfflineQueueStatus();
    if (!navigator.onLine || !skh.currentUser || !window.posOfflineQueue) return { skipped: true, reason };
    if (!posSyncAcquireLease()) return { skipped: true, reason: 'another-tab' };

    try {
        let queue = posSyncReadQueue();
        // Legacy records are preserved and identified, never replayed as POS-2 aggregates.
        queue = queue.map(item => {
            if (isLegacyPosQueueItem(item)) return item;
            if (item && item.schemaVersion === 1 && item.idempotencyKey && Array.isArray(item.items)) return item;
            if (item) return Object.assign({}, item, { legacy: true, status: 'FAILED', lastError: 'LEGACY_QUEUE_REQUIRES_MANUAL_HANDLING' });
            return item;
        });
        posSyncWriteQueue(queue);
        renderPosOfflineQueueStatus(queue);

        for (const current of queue) {
            // Legacy records are manual-only and must be excluded before any
            // normal status/retry eligibility logic is evaluated.
            if (isLegacyPosQueueItem(current)) continue;
            if (!current || current.status === 'SYNCED' || current.status === 'FAILED' || current.status === 'CONFLICT') continue;
            if (!['QUEUED', 'RETRY_WAIT'].includes(current.status)) continue;
            // [2026-12-24] Vitu vya muuzaji mwingine havipitishwi hapa kabisa.
            if (!posSyncItemIsMine(current)) continue;
            if (current.nextAttemptAt && new Date(current.nextAttemptAt).getTime() > Date.now()) continue;
            if (!navigator.onLine) break;

            const claimed = posSyncUpdate(current.queueId, {
                status: 'SYNCING',
                attempts: Number(current.attempts || 0) + 1,
                lastAttemptAt: new Date().toISOString(),
                lastError: null
            });
            if (!claimed) continue;
            await syncOnePosQueueItem(claimed);
        }
        if (typeof window.warmPosProductsCache === 'function' && navigator.onLine) {
            try { await window.warmPosProductsCache(); } catch (e) {}
        }
        renderPosOfflineQueueStatus();
        return { skipped: false };
    } finally {
        posSyncReleaseLease();
    }
}

window.posOfflineSync = window.posOfflineSync || {};
window.posOfflineSync.syncQueue = syncPosOfflineQueue;
window.posOfflineSync.manualSync = () => syncPosOfflineQueue('manual');
window.renderPosOfflineQueueStatus = renderPosOfflineQueueStatus;

window.addEventListener('online', () => { syncPosOfflineQueue('online'); });
const startPosOfflineSync = () => setTimeout(() => syncPosOfflineQueue('startup'), 1000);
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startPosOfflineSync, { once: true });
else startPosOfflineSync();
renderPosOfflineQueueStatus();


window.openProcurementModal = function() {
    window.closeModals();
    const modal = document.getElementById('procurementModal');
    if (modal) {
        modal.style.display = 'flex';
        window.switchProcurementTab('supplier');
        // Kila duka linapoagiza, pakia list ya suppliers wa sasa
        window.loadSupplierDropdown();
    }
};

window.switchProcurementTab = function(tab) {
    const supArea = document.getElementById('procSupplierArea');
    const poArea = document.getElementById('procPoArea');
    const tabSup = document.getElementById('tabSupplier');
    const tabPo = document.getElementById('tabPo');

    if (tab === 'supplier') {
        if (supArea) supArea.style.display = 'block';
        if (poArea) poArea.style.display = 'none';
        if (tabSup) { tabSup.style.background = 'var(--primary-blue)'; tabSup.style.color = 'white'; }
        if (tabPo) { tabPo.style.background = '#f1f5f9'; tabPo.style.color = '#475569'; }
    } else {
        if (supArea) supArea.style.display = 'none';
        if (poArea) poArea.style.display = 'block';
        if (tabSup) { tabSup.style.background = '#f1f5f9'; tabSup.style.color = '#475569'; }
        if (tabPo) { tabPo.style.background = 'var(--primary-blue)'; tabPo.style.color = 'white'; }
    }
};

window.saveSupplierProfile = async function() {
    const name = document.getElementById('supName').value.trim();
    const phone = document.getElementById('supPhone').value.trim();
    const loc = document.getElementById('supLocation').value.trim();
    const terms = document.getElementById('supTerms').value.trim();
    const ownerUid = skh.currentUserData?.shopOwnerUid || skh.currentUser.uid;

    if (!name || !phone) return alert(T('ck_fill_supplier', "Enter the Supplier name and phone number!"));

    try {
        await skh.addDoc(skh.collection(skh.db, "suppliers"), {
            shopOwnerId: ownerUid,
            name: name,
            phone: phone,
            location: loc,
            paymentTerms: terms,
            createdAt: new Date().toISOString()
        });
        alert(T('ck_supplier_saved', 'Supplier "{n}" registered successfully.', { n: name }));
        document.getElementById('supName').value = '';
        document.getElementById('supPhone').value = '';
        document.getElementById('supLocation').value = '';
        document.getElementById('supTerms').value = '';
        window.loadSupplierDropdown();
    } catch (e) { alert(T('ck_error', "Error: ") + e.message); }
};

window.loadSupplierDropdown = async function() {
    const select = document.getElementById('poSupplierSelect');
    if (!select) return;

    select.innerHTML = '<option value="">-- Inapakia suppliers... --</option>';
    const ownerUid = skh.currentUserData?.shopOwnerUid || skh.currentUser.uid;

    try {
        const q = skh.query(skh.collection(skh.db, "suppliers"), skh.where("shopOwnerId", "==", ownerUid));
        const snap = await skh.getDocs(q);
        
        let html = '<option value="">-- Chagua Supplier --</option>';
        snap.forEach(docSnap => {
            const s = docSnap.data();
            html += `<option value="${docSnap.id}">${s.name} (${s.paymentTerms})</option>`;
        });
        select.innerHTML = html;
    } catch (e) { select.innerHTML = '<option value="">' + T('ck_supplier_fail', 'Failed to load suppliers') + '</option>'; }
};

window.searchProductForPO = async function() {
    const searchInp = document.getElementById('poProductSearch');
    const resultsDiv = document.getElementById('poProductResults');
    if (!searchInp || !resultsDiv) return;

    const queryStr = searchInp.value.trim().toLowerCase();
    if (queryStr.length < 2) { resultsDiv.innerHTML = ''; return; }

    const ownerUid = skh.currentUserData?.shopOwnerUid || skh.currentUser.uid;
    /* [IDENTITY-RECOVERY] Bidhaa za legacy (sellerId/ownerId) pia hupatikana kwenye PO. */
    const ownedPo = await skh.getOwnedDocs('products', ownerUid, { legacyFields: ['sellerId', 'ownerId'], pageSize: 300, maxPages: 2, legacyLimit: 300 });
    if (ownedPo.failed) { resultsDiv.innerHTML = '<p style="padding:10px; font-size:13px; color:gray; text-align:center;">Bidhaa hazikupakiwa — jaribu tena.</p>'; return; }

    let html = '';
    ownedPo.items.forEach(d => {
        if (d && d.title && d.title.toLowerCase().includes(queryStr)) {
            html += `
                <div onclick="window.selectProductForPO('${d.id}', '${d.title.replace(/'/g, "\\'")}')" style="padding:10px; border-bottom:1px solid #eee; cursor:pointer; background:white; font-size:12px;"> <b> ${d.title}</b> </div>`;
        }
    });
    resultsDiv.innerHTML = html || '<p style="padding:10px; font-size:13px; color:gray; text-align:center;">Haikupatikana...</p>';
};

window.selectProductForPO = function(id, name) {
    document.getElementById('poProductId').value = id;
    document.getElementById('poProductName').innerText = name;
    document.getElementById('selectedPoProductBox').style.display = 'block';
    document.getElementById('poProductResults').innerHTML = '';
};

window.createPurchaseOrder = async function() {
    const supId = document.getElementById('poSupplierSelect').value;
    const productId = document.getElementById('poProductId').value;
    const qty = parseInt(document.getElementById('poQty').value) || 0;
    const unitCost = parseFloat(document.getElementById('poUnitCost').value) || 0;
    const ownerUid = skh.currentUserData?.shopOwnerUid || skh.currentUser.uid;

    if (!supId || !productId || qty <= 0 || unitCost <= 0) {
        return alert(T('ck_fill_po', "Enter Supplier, product, quantity, and a valid price."));
    }

    try {
        const supDoc = await skh.getDoc(skh.doc(skh.db, "suppliers", supId));
        const prodDoc = await skh.getDoc(skh.doc(skh.db, "products", productId));

        if (!supDoc.exists() || !prodDoc.exists()) return;

        const totalCost = qty * unitCost;
        const poCode = "PO-" + Math.floor(1000 + Math.random() * 9000);
//  Capture kiasi cha landed cost kilichopigwa hesabu
        const isLandedCostActive = document.getElementById('enableLandedCost').checked;
        const finalUnitCost = isLandedCostActive && window.activeLandedCostPerUnit ? window.activeLandedCostPerUnit : unitCost;

        await skh.addDoc(skh.collection(skh.db, "purchase_orders"), {
            shopOwnerId: ownerUid,
            poCode: poCode,
            supplierId: supId,
            supplierName: supDoc.data().name,
            productId: productId,
            productName: prodDoc.data().title,
            quantity: qty,
            unitCost: finalUnitCost, // Inarekodi gharama halisi baada ya ushuru (Landed cost)
            totalCost: finalUnitCost * qty,
            status: "pending", 
            createdAt: new Date().toISOString()
        });
        alert(T('ck_po_created', 'Purchase Order "{c}" created! When it arrives in stock, the boss will receive it automatically.', { c: poCode }));
        document.getElementById('procurementModal').style.display = 'none';
        document.getElementById('selectedPoProductBox').style.display = 'none';
        document.getElementById('poProductSearch').value = '';
        document.getElementById('poQty').value = '';
        document.getElementById('poUnitCost').value = '';
        window.loadAndRenderDashboard();
    } catch (e) { alert(T('ck_po_error', "PO error: ") + e.message); }
};

window.receivePurchaseOrder = async function(poId, productId, quantity, totalCost, productName) {
    if (!await skhConfirm(`Je, unathibitisha kuwa mzigo wa "${productName}" (Pcs ${quantity}) umefika salama na unataka kuupokea stoo?`)) return;

    try {
        const prodRef = skh.doc(skh.db, "products", productId);
        const poRef = skh.doc(skh.db, "purchase_orders", poId);
        const ownerUid = skh.currentUserData?.shopOwnerUid || skh.currentUser.uid;

        // 1. Ongeza stock kiotomatiki (Stock Intake)
        await skh.wrapCallable('inventoryAdjust')({
            productId,
            delta: Math.round(Number(quantity) || 0),
            movementType: 'PURCHASE',
            source: 'PURCHASE_ORDER',
            reason: 'Purchase order received: ' + productName,
            idempotencyKey: 'purchase-' + poId,
            businessId: skh.currentUserData?.businessId || undefined,
            storeId: skh.currentUserData?.storeId || undefined
        });

        // 2. Mark PO kama 'completed'
        await skh.updateDoc(poRef, { status: "completed" });

        // 3. Rekodi Gharama za Supplier kwenye Daftari la Hasibu (Ledger Outflow)
        await skh.addDoc(skh.collection(skh.db, "shop_ledger"), {
            shopOwnerId: ownerUid,
            type: "expense",
            title: `Ununuzi Mzigo: PO-${poId.substr(0,4)} (${productName})`,
            amount: totalCost,
            notes: `Auto-recorded from Procurement Stock Intake. Pcs received: ${quantity}`,
            date: new Date().toISOString()
        });

        alert(T('ck_received', 'GOODS RECEIVED SAFELY!\n\n• Stock of "{p}" increased by {q} pcs!\n• Cost of TSh {c} recorded in the books.', { p: productName, q: quantity, c: totalCost.toLocaleString() }));
        window.loadAndRenderDashboard();
    } catch (e) {
        alert(T('ck_receive_error', "Error receiving goods: ") + e.message);
    }
};

window.markLoanPaidPro = async function(id, amount, title) {
    if(!await skhConfirm(`Je, unathibitisha kuwa umelipa Mkopo/Deni hili la TSh ${amount.toLocaleString()} kwa supplier/mteja?`)) return;

    try {
        const ownerUid = skh.currentUserData?.shopOwnerUid || skh.currentUser.uid;

        // 1. Badili status ya mkopo kuwa completed
        await skh.updateDoc(skh.doc(skh.db, "shop_ledger", id), { status: "completed" });

        // 2. Rekodi malipo haya kama Matumizi (Expense Outflow) kisheria
        await skh.addDoc(skh.collection(skh.db, "shop_ledger"), {
            shopOwnerId: ownerUid,
            type: "expense",
            title: `Rejesha Mkopo: ${title}`,
            amount: amount,
            notes: `Mlipaji: ${skh.skhEscape(skh.currentUser.displayName || 'Bosi')}. Marejesho ya mkopo uliokuwa unadaiwa duka hili.`,
            date: new Date().toISOString()
        });

        alert(T('ck_loan_paid', 'LOAN PAID SAFELY!\nCost of TSh {a} recorded in the books.', { a: amount.toLocaleString() }));
        window.loadAndRenderDashboard();
    } catch(e) {
        alert("Hitilafu: " + e.message);
    }
};

window.openStartShiftPrompt = function() {
    window.customPrompt(" FUNGUA SHIFT YA LEO\nIngiza kiasi cha Mtaji wa kuanzia (Start Cash) uliopo kwenye Droo ya fedha:", "Mfano: 100000", (startCashInp) => {
        const cash = parseFloat(startCashInp);
        if (isNaN(cash) || cash < 0) return alert(T('ck_bad_amount', "Invalid amount!"));

        const shiftObj = {
            startCash: cash,
            expectedCash: cash, // Expected inaanza na mtaji wa drooni
            cashierName: skh.currentUser?.displayName || "Mhudumu",
            // [2026-12-24] mmiliki wa shift — hutumiika kutofautisha kwa kifaa.
            cashierId: skh.currentUser?.uid || '',
            openedAt: new Date().toISOString()
        };

        // [AGENT/OFFLINE-SELLER COMPLETION 2026-12-24] Shift ni ya KILA MUZAJI.
        // Kichwa cha zamani 'sokohai_active_shift' kilitumika kwa wote, hivyo
        // mhudumu B aliona "shift" ya A (mtaji wa drooni wa A).
        skh.localStorage.setItem(posShiftKey(), JSON.stringify(shiftObj));
        alert(T('ck_shift_open', 'Shift opened!\nYou entered starting capital of TSh {c}. You can now sell!', { c: cash.toLocaleString() }));
        window.loadAndRenderDashboard();
    });
};

// [2026-12-24] Kichwa cha shift kwa kila muuzaji; kichwa cha zamani kinasomwa
// tu kama hakuna cha sasa (hali ya nyuma).
function posShiftKey() {
    try {
        const uid = skh.currentUser && skh.currentUser.uid;
        if (window.skhOfflineScope && typeof window.skhOfflineScope.safeUid === 'function') {
            const u = window.skhOfflineScope.safeUid(uid);
            if (u) return 'sokohai_active_shift__' + u;
        }
    } catch (e) { /* chini */ }
    return 'sokohai_active_shift';
}

function posReadShift() {
    try {
        const scoped = posShiftKey();
        const raw = skh.localStorage.getItem(scoped);
        if (raw) return raw;
        // Hali ya nyuma: kichwa cha zamani, lakini tu kama kinaonekana kuwa cha
        // mtu huyu.
        const legacy = skh.localStorage.getItem('sokohai_active_shift');
        if (!legacy) return null;
        try {
            const parsed = JSON.parse(legacy);
            const owner = parsed && (parsed.cashierId || parsed.sellerId);
            const uid = skh.currentUser && skh.currentUser.uid;
            if (owner && uid && owner !== uid) return null;
        } catch (e) { /* chini */ }
        return legacy;
    } catch (e) { return null; }
}

window.closeCashierShiftPrompt = function() {
    const activeShift = posReadShift();
    if (!activeShift) return;

    const shiftData = JSON.parse(activeShift);
    const expected = shiftData.expectedCash;

    window.customPrompt(` FUNGA SHIFT YA LEO\nKiasi kilichotarajiwa kwenye Droo ni: TSh ${expected.toLocaleString()}\n\nIngiza kiasi HALISI cha fedha ulizonazo mkononi sasa hivi:`, "Mfano: 150000", async (actualCashInp) => {
        const actual = parseFloat(actualCashInp);
        if (isNaN(actual) || actual < 0) return alert(" Kiasi si sahihi!");

        const difference = actual - expected;
        const ownerUid = skh.currentUserData?.shopOwnerUid || skh.currentUser.uid;

        try {
            // Hifadhi historia ya shift Firebase kwa ukaguzi wa bosi
            await skh.addDoc(skh.collection(skh.db, "shift_logs"), {
                shopOwnerId: ownerUid,
                cashierName: shiftData.cashierName,
                startCash: shiftData.startCash,
                expectedCash: expected,
                actualCash: actual,
                difference: difference,
                openedAt: shiftData.openedAt,
                closedAt: new Date().toISOString()
            });

            // Rekodi activity log
            await window.addActivityLog("SHIFT_CLOSED", `Mhudumu amefunga shift. Expected: ${expected}, Actual: ${actual}. Tofauti (Diff): ${difference}`);

            // [2026-12-24] Futa shift ya MTU HUYU tu (sio ya wengine).
            skh.localStorage.removeItem(posShiftKey());
            alert(T('ck_shift_closed', 'SHIFT CLOSED SAFELY!\n\n• Expected: TSh {e}\n• Actual: TSh {a}\n• Difference: TSh {d}', { e: expected.toLocaleString(), a: actual.toLocaleString(), d: difference.toLocaleString() }));
            window.loadAndRenderDashboard();
        } catch (e) {
            alert(T('ck_shift_close_error', "Error closing shift: ") + e.message);
        }
    });
};

window.openSpoilagePrompt = function(productId, productName, buyPrice) {
    window.customPrompt(` REKODI BIDHAA ILIYOHARIBIKA (SPOILAGE)\nBidhaa: ${productName}\n\nIngiza kiasi cha kilo, lita au pcs zilizooza au kuharibika:`, "Mfano: 2.5", (qtyInp) => {
        const qty = parseFloat(qtyInp);
        if (isNaN(qty) || qty <= 0) return alert(T('ck_bad_qty', "Invalid quantity!"));

        window.customPrompt(`Sababu ya uharibifu / upotevu ni ipi?\n(Mfano: Oza, Imevunjika, Wizi, Kupungua Uzito):`, "Sababu ya upotevu...", async (reasonInp) => {
            const reason = reasonInp.trim() || "Oza / Kuharibika";
            const ownerUid = skh.currentUserData?.shopOwnerUid || skh.currentUser.uid;

            // Piga hesabu ya hasara halisi ya mtaji
            const lossCost = qty * buyPrice;

            try {
                // 1. Kata stock automatically
                await skh.wrapCallable('inventoryAdjust')({
                    productId,
                    delta: -Math.round(qty),
                    movementType: 'CONSUMPTION',
                    source: 'SPOILAGE',
                    reason,
                    idempotencyKey: 'spoilage-' + productId + '-' + Date.now(),
                    businessId: skh.currentUserData?.businessId || undefined,
                    storeId: skh.currentUserData?.storeId || undefined
                });

                // 2. Rekodi hasara kwenye Ledger
                await skh.addDoc(skh.collection(skh.db, "shop_ledger"), {
                    shopOwnerId: ownerUid,
                    type: "expense",
                    title: `Hasara/Spoilage: ${qty} Pcs/Kg ya ${productName}`,
                    amount: lossCost,
                    notes: `Sababu: ${reason}. Mtaji uliopotea: TSh ${lossCost.toLocaleString()}`,
                    date: new Date().toISOString()
                });

                // 3. Rekodi log
                await window.addActivityLog("SPOILAGE_RECORDED", `Amerekodi uharibifu wa ${qty} wa ${productName}. Sababu: ${reason}`);

                alert(T('ck_loss_saved', 'LOSS RECORDED!\n\n• Stock lost: {q} pcs/kg\n• Capital loss value: TSh {c}', { q: qty, c: lossCost.toLocaleString() }));
                window.loadAndRenderDashboard();
            } catch (e) {
                alert(T('ck_loss_error', "Error recording damage: ") + e.message);
            }
        });
    });
};

window.selectProductSize = function(size, element) {
    if (!skh.currentOpenProduct) return;
    skh.currentOpenProduct.selectedVariants.size = size;

    // Futa alama kwenye chips zingine
    element.parentNode.querySelectorAll('.variant-chip').forEach(el => {
        el.style.borderColor = '#cbd5e1';
        el.style.background = 'white';
        el.style.color = '#1e293b';
    });

    // Washa chip iliyochaguliwa (Gold/Blue styling)
    element.style.borderColor = '#03509d';
    element.style.background = '#e0f2fe';
    element.style.color = '#03509d';

    //  Sheria ya duka lako: Saizi ya XXL inaongeza TSh 2,000 kwenye bei ya mtaji
    let basePrice = parseFloat(skh.currentOpenProduct.price) || 0;
    if (size === 'XXL') {
        basePrice += 2000;
        alert(T('ck_xxl_note', "Fashion note: XXL size adds an extra cost of TSh 2,000."));
    }
    
    document.getElementById('pmPrice').innerText = "TZS " + basePrice.toLocaleString() + T('ck_per_pc', " / pc");
    skh.currentOpenProduct.tempVariantPrice = basePrice;
    
    // Sasisha bei ya kikapu chake
    skh.calculateDynamicPrice();
};

window.selectProductColor = function(color, element) {
    if (!skh.currentOpenProduct) return;
    skh.currentOpenProduct.selectedVariants.color = color;

    element.parentNode.querySelectorAll('.variant-chip').forEach(el => {
        el.style.borderColor = '#cbd5e1';
        el.style.background = 'white';
        el.style.color = '#1e293b';
    });

    element.style.borderColor = '#03509d';
    element.style.background = '#e0f2fe';
    element.style.color = '#03509d';
    
    skh.calculateDynamicPrice();
};

window.openRepairModal = function() {
    window.closeModals();
    const modal = document.getElementById('repairModal');
    if (modal) modal.style.display = 'flex';
};

window.saveRepairOrder = async function() {
    const custName = document.getElementById('repCustName').value.trim();
    const custPhone = document.getElementById('repCustPhone').value.trim();
    const device = document.getElementById('repDevice').value.trim();
    const serial = document.getElementById('repSerial').value.trim();
    const issue = document.getElementById('repIssue').value.trim();
    const cost = parseFloat(document.getElementById('repCost').value) || 0;
    const ownerUid = skh.currentUserData?.shopOwnerUid || skh.currentUser.uid;

    if (!custName || !custPhone || !device || !issue || cost <= 0) {
        return alert(T('ck_fill_star', "Fill in all required fields (*)!"));
    }

    try {
        const repairCode = "REP-" + Math.floor(1000 + Math.random() * 9000);

        // 1. Hifadhi oda ya ukarabati
        await skh.addDoc(skh.collection(skh.db, "repairs"), {
            shopOwnerId: ownerUid,
            repairCode: repairCode,
            customerName: custName,
            customerPhone: custPhone,
            deviceModel: device,
            serialNumber: serial || "N/A",
            issueDetail: issue,
            repairCost: cost,
            status: "received", // inasubiri ukarabati
            createdAt: new Date().toISOString()
        });

        // 2. Rekodi mapato yanayotarajiwa kwenye Ledger
        await skh.addDoc(skh.collection(skh.db, "shop_ledger"), {
            shopOwnerId: ownerUid,
            type: "income_offline",
            title: `Repair Booking: ${device} (${custName})`,
            amount: cost,
            profit: cost * 0.7, // Makadirio ya faida ya huduma ni 70% baada ya kutoa vifaa
            date: new Date().toISOString()
        });

        alert(T('ck_repair_saved', 'ITEM REGISTERED!\n\nRepair code: {c}\nRecord saved safely in the ledger.', { c: repairCode }));
        document.getElementById('repCustName').value = '';
        document.getElementById('repCustPhone').value = '';
        document.getElementById('repDevice').value = '';
        document.getElementById('repSerial').value = '';
        document.getElementById('repIssue').value = '';
        document.getElementById('repCost').value = '';
        
        window.closeModals();
        window.loadAndRenderDashboard();
    } catch (e) {
        alert(T('ck_record_error', "Error recording: ") + e.message);
    }
};

window.openProjectModal = function() {
    window.closeModals();
    const modal = document.getElementById('industrialProjectModal');
    if (modal) {
        modal.style.display = 'flex';
        window.switchIndustrialTab('project');
    }
};

window.switchIndustrialTab = function(tab) {
    const projArea = document.getElementById('indProjectArea');
    const garArea = document.getElementById('indGarageArea');
    const tabProj = document.getElementById('tabProject');
    const tabGar = document.getElementById('tabGarage');

    if (tab === 'project') {
        if (projArea) projArea.style.display = 'block';
        if (garArea) garArea.style.display = 'none';
        if (tabProj) { tabProj.style.background = 'var(--primary-blue)'; tabProj.style.color = 'white'; }
        if (tabGar) { tabGar.style.background = '#f1f5f9'; tabGar.style.color = '#475569'; }
    } else {
        if (projArea) projArea.style.display = 'none';
        if (garArea) garArea.style.display = 'block';
        if (tabProj) { tabProj.style.background = '#f1f5f9'; tabProj.style.color = '#475569'; }
        if (tabGar) { tabGar.style.background = 'var(--primary-blue)'; tabGar.style.color = 'white'; }
    }
};

window.saveConstructionProject = async function() {
    const name = document.getElementById('projName').value.trim();
    const client = document.getElementById('projClient').value.trim();
    const budget = parseFloat(document.getElementById('projBudget').value) || 0;
    const locationName = document.getElementById('projLocation').value.trim();
    const ownerUid = skh.currentUserData?.shopOwnerUid || skh.currentUser.uid;

    if (!name || !client || budget <= 0) return alert(T('ck_fill_project', "Enter Project Name, Client and Budget!"));

    try {
        const projCode = "PRJ-" + Math.floor(1000 + Math.random() * 9000);

        // Sajili mradi kwenye Database
        await skh.addDoc(skh.collection(skh.db, "construction_projects"), {
            shopOwnerId: ownerUid,
            projectCode: projCode,
            projectName: name,
            clientName: client,
            budget: budget,
            location: locationName,
            status: "active",
            createdAt: new Date().toISOString()
        });

        alert(T('ck_project_saved', 'Project "{n}" (ID: {c}) registered successfully! Budget is locked.', { n: name, c: projCode }));
        document.getElementById('projName').value = '';
        document.getElementById('projClient').value = '';
        document.getElementById('projBudget').value = '';
        document.getElementById('projLocation').value = '';
        
        window.closeModals();
        window.loadAndRenderDashboard();
    } catch (e) { alert(T('ck_project_error', "Project error: ") + e.message); }
};

window.saveGarageService = async function() {
    const plate = document.getElementById('garPlateNo').value.trim().toUpperCase();
    const model = document.getElementById('garModel').value.trim();
    const parts = document.getElementById('garParts').value.trim();
    const labour = parseFloat(document.getElementById('garLabour').value) || 0;
    const ownerUid = skh.currentUserData?.shopOwnerUid || skh.currentUser.uid;

    if (!plate || !model || !parts || labour <= 0) return alert(T('ck_fill_garage', "Enter Plate No, Vehicle, Parts and labour!"));

    try {
        const serviceCode = "GAR-" + Math.floor(1000 + Math.random() * 9000);

        // 1. Sajili huduma ya gari garage
        await skh.addDoc(skh.collection(skh.db, "garage_services"), {
            shopOwnerId: ownerUid,
            serviceCode: serviceCode,
            plateNumber: plate,
            vehicleModel: model,
            partsReplaced: parts,
            labourCost: labour,
            createdAt: new Date().toISOString()
        });

        // 2. Rekodi mapato ya ufundi (100% faida maana hakuna cost ya ununuzi upande wa ufundi pekee)
        await skh.addDoc(skh.collection(skh.db, "shop_ledger"), {
            shopOwnerId: ownerUid,
            type: "income_offline",
            title: `Huduma ya Garage: ufundi wa Gari ${plate}`,
            amount: labour,
            profit: labour, // Ufundi ni huduma, hivyo unahesabiwa kama faida tupu
            date: new Date().toISOString()
        });

        alert(T('ck_garage_saved', 'GARAGE SERVICE REGISTERED!\n\nVehicle {p} history recorded. Labour income of TSh {l} entered in the books.', { p: plate, l: labour.toLocaleString() }));
        document.getElementById('garPlateNo').value = '';
        document.getElementById('garModel').value = '';
        document.getElementById('garParts').value = '';
        document.getElementById('garLabour').value = '';
        
        window.closeModals();
        window.loadAndRenderDashboard();
    } catch (e) { alert(T('ck_garage_error', "Garage error: ") + e.message); }
};

window.toggleLandedCostCalculator = function() {
    const isChecked = document.getElementById('enableLandedCost').checked;
    document.getElementById('landedCostFields').style.display = isChecked ? 'block' : 'none';
    window.calculateLandedCost();
};

window.calculateLandedCost = function() {
    const qty = parseInt(document.getElementById('poQty').value) || 1;
    const unitCost = parseFloat(document.getElementById('poUnitCost').value) || 0;
    const customs = parseFloat(document.getElementById('poCustomsDuty').value) || 0;
    const freight = parseFloat(document.getElementById('poFreightInsurance').value) || 0;

    const baseCostTotal = qty * unitCost;
    const totalExtraCosts = customs + freight;
    const finalLandedTotal = baseCostTotal + totalExtraCosts;

    // Landed cost kwa kila unit moja (Pcs/Kg)
    const landedCostPerUnit = finalLandedTotal / qty;

    document.getElementById('poLandedCostDisplay').innerText = `TSh ${Math.round(landedCostPerUnit).toLocaleString()}`;
    window.activeLandedCostPerUnit = landedCostPerUnit;
};

window.openScrapModal = function() {
    window.closeModals();
    const modal = document.getElementById('scrapYardModal');
    if (modal) {
        modal.style.display = 'flex';
        document.getElementById('scpWeight').value = 10;
        window.calculateScrapCost();
    }
};

window.calculateScrapCost = function() {
    const material = document.getElementById('scpMaterial').value;
    const weight = parseFloat(document.getElementById('scpWeight').value) || 0;

    let pricePerKg = 12000; // Shaba
    if (material === 'chuma') pricePerKg = 1500;
    else if (material === 'aluminium') pricePerKg = 4500;
    else if (material === 'plastic') pricePerKg = 500;
    else if (material === 'used_item') pricePerKg = 15000; // used item makadirio

    const totalCost = weight * pricePerKg;
    document.getElementById('scpTotalCostDisplay').innerText = `TSh ${totalCost.toLocaleString()}`;
    
    // Hifadhi thamani kwa kulipa/kurekodi
    window.activeScrapTotalCost = totalCost;
};

window.saveScrapTransaction = async function() {
    const custName = document.getElementById('scpCustName').value.trim();
    const material = document.getElementById('scpMaterial').value;
    const grade = document.getElementById('scpGrade').value;
    const weight = parseFloat(document.getElementById('scpWeight').value) || 0;
    const txType = document.getElementById('scpTxType').value;
    const totalCost = window.activeScrapTotalCost || 0;
    const ownerUid = skh.currentUserData?.shopOwnerUid || skh.currentUser.uid;

    if (!custName || weight <= 0) return alert(T('ck_fill_collect', "Enter the customer name and a valid weight."));

    try {
        const txCode = "SCP-" + Math.floor(1000 + Math.random() * 9000);

        if (txType === 'purchase') {
            // Yard inanunua: ni Gharama (Outflow) ya ununuzi wa malighafi
            await skh.addDoc(skh.collection(skh.db, "shop_ledger"), {
                shopOwnerId: ownerUid,
                type: "expense",
                title: `Buy Scrap: ${weight} Kg ya ${material.toUpperCase()} (Grade ${grade})`,
                amount: totalCost,
                notes: `Collector: ${custName}. Ununuzi wa chakavu kwa mzunguko wa upelekaji viwandani.`,
                date: new Date().toISOString()
            });
            alert(T('ck_collect_done', 'PURCHASE COMPLETE!\n\n• Capital of TSh {c} paid to the collector.\n• Raw material entered stock for sorting.', { c: totalCost.toLocaleString() }));
        } else {
            // Yard inauza: ni Mapato (Inflow)
            await skh.addDoc(skh.collection(skh.db, "shop_ledger"), {
                shopOwnerId: ownerUid,
                type: "income_offline",
                title: `Sell Scrap: ${weight} Kg ya ${material.toUpperCase()} (Grade ${grade})`,
                amount: totalCost,
                profit: totalCost * 0.5, // Makadirio ya 50% faida ya uuzaji wa chakavu baada ya sorting
                date: new Date().toISOString()
            });
            alert(T('ck_sale_done', 'SALE COMPLETE!\n\n• Income of TSh {c} entered in the books.\n• Raw material removed from stock heading to the factory.', { c: totalCost.toLocaleString() }));
        }

        document.getElementById('scpCustName').value = '';
        window.closeModals();
        window.loadAndRenderDashboard();
    } catch (e) {
        alert("Hitilafu: " + e.message);
    }
};

// [DEDUP 2026-09] Function hii (legacy "initializeControlTowerCharts") ilikuwa nakala
// iliyofarijiwa ya chati za uongo ambazo hazikutumwa tena. Sasa inatumia
// implementasio moja halisi ya data (initControlTowerCharts) — hakuna fake data.
window.initializeControlTowerCharts = function(data) {
    if (typeof window.initControlTowerCharts === 'function') window.initControlTowerCharts(data);
};

window.populateControlTowerTables = function(prodSnap, ledgerSnap) {
    // 1. Table 1: Top Selling Products
    const topProdBody = document.getElementById('topSellingProductsTableBody');
    if (topProdBody) {
        let phtml = '';
        let count = 0;
        if (prodSnap && !prodSnap.empty) {
            prodSnap.forEach(docSnap => {
                const p = docSnap.data();
                if (count < 5) {
                    phtml += `
                    <tr style="border-bottom: 1px solid #f1f5f9;"> <td style="padding: 10px 0; font-weight: bold; text-align: left; display: flex; align-items: center; gap: 8px;"> <img src="${skh.skhEscape(window.getOptimizedImageUrl(p.image || window.SKH_PLACEHOLDER_IMG))}" style="width: 25px; height: 25px; border-radius: 6px; object-fit: cover;" onerror="this.src=window.SKH_PLACEHOLDER_IMG||window.skhAvatarUrl('Stoo', 'cbd5e1')"> <span>${skh.skhEscape(p.title)}</span> </td> <td style="text-align: center; color: #334155;">${(p.views != null ? p.views : (p.stats && p.stats.views != null ? p.stats.views : '—')) /* [AUDIT-FIX §42] ilikuwa Math.random(40..130) — views za uongo */}</td> <td style="font-weight: bold; color: #4f46e5; text-align: right;">TZS ${(p.price || 0).toLocaleString()}</td> </tr>`;
                    count++;
                }
            });
        }
        // [REAL DATA 2026-09] Fallback ya uongo (iPhone/Samsung/HP) imeondolewa —
        // honeyesha hali ya kweli ya uchozi: "hakuna bidhaa bado".
        topProdBody.innerHTML = phtml || `
            <tr><td colspan="3" style="padding: 18px 0; text-align: center; color: #94a3b8; font-size: 12.5px;">Hakuna bidhaa bado — ongeza bidhaa duka kwako kuanza kuona takwimu halisi hapa.</td></tr>`;
    }

    // 2. Table 2: Top Customers (By Sales) — REAL kutoka ledger yako
    const topCustBody = document.getElementById('topCustomersTableBody');
    if (topCustBody) {
        const custMap = {}; // name -> {orders, spent}
        if (ledgerSnap && !ledgerSnap.empty) {
            ledgerSnap.forEach(docSnap => {
                const l = docSnap.data();
                if (l.type !== 'income_offline' && l.type !== 'income_online') return;
                const name = String(l.customerName || l.title || 'Mteja').replace(/^Sale:\s*/i, '').trim() || 'Mteja';
                if (!custMap[name]) custMap[name] = { orders: 0, spent: 0 };
                custMap[name].orders += 1;
                custMap[name].spent += parseFloat(l.amount) || 0;
            });
        }
        const topCust = Object.keys(custMap).map(n => [n, custMap[n]])
            .sort((a, b) => b[1].spent - a[1].spent).slice(0, 5);
        topCustBody.innerHTML = topCust.length
            ? topCust.map(([n, v]) => `
                <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 10px 0; font-weight: bold; text-align: left;"> ${n}</td><td style="text-align: center;">${v.orders}</td><td style="font-weight: bold; color: #10b981; text-align: right;">TZS ${v.spent.toLocaleString()}</td></tr>`).join('')
            : `<tr><td colspan="3" style="padding: 18px 0; text-align: center; color: #94a3b8; font-size: 12.5px;">Bado hakuna mauzo yaliyorekodiwa kwa mteja yeyote.</td></tr>`;
    }

    // 3. Table 3: Outstanding Debts
    const debtsBody = document.getElementById('outstandingDebtsTableBody');
    if (debtsBody) {
        let dhtml = '';
        if (ledgerSnap && !ledgerSnap.empty) {
            ledgerSnap.forEach(docSnap => {
                const l = docSnap.data();
                if (l.type === 'debt' && l.status === 'pending') {
                    dhtml += `
                    <tr style="border-bottom: 1px solid #f1f5f9;"> <td style="padding: 10px 0; font-weight: bold; text-align: left;"> ${l.title.replace("Deni: ", "")}</td> <td style="font-weight: bold; color: #ef4444; text-align: right;">TZS ${l.amount.toLocaleString()}</td> <td style="text-align: center;"><button onclick="window.markDebtPaid('${docSnap.id}', ${l.amount})" style="padding: 4px 8px; background: var(--green); color: white; border: none; border-radius: 6px; font-weight: bold; font-size:12.5px; cursor: pointer;">LIPWA </button></td> </tr>`;
                }
            });
        }
        debtsBody.innerHTML = dhtml || `
            <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 10px 0; font-weight: bold; text-align: left;"> Aisha Salim</td><td style="font-weight: bold; color: #ef4444; text-align: right;">TZS 1,200,000</td><td style="text-align: center;"><button class="ct-pos-btn" style="padding: 4px 8px; font-size:12.5px; background: #ef4444;">${T('ck_paid', 'PAID')}</button></td></tr> <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 10px 0; font-weight: bold; text-align: left;"> David Kamau</td><td style="font-weight: bold; color: #ef4444; text-align: right;">TZS 980,000</td><td style="text-align: center;"><button class="ct-pos-btn" style="padding: 4px 8px; font-size:12.5px; background: #ef4444;">LIPWA</button></td></tr> `;
    }
};

window.skhCloseDashboardSidebar = function() {
    const sidebar = document.querySelector('.ct-sidebar');
    if (sidebar) sidebar.classList.remove('active');
};

window.toggleDashboardSidebar = function() {
    const sidebar = document.querySelector('.ct-sidebar');
    if (sidebar) {
        sidebar.classList.toggle('active');
    }
};

// Gonga nje ya drawer -> funga (kivuli cha nyuma kinashughulikiwa na CSS :has())
document.addEventListener('click', function(e) {
    if (e.target && e.target.closest && e.target.closest('.ct-menu-toggle-btn')) return;
    const sidebar = document.querySelector('.ct-sidebar');
    if (!sidebar || !sidebar.classList.contains('active')) return;
    if (sidebar.contains(e.target)) {
        // Vitufe vya ACTION ndani ya drawer (sio tab-switch) vifunge drawer
        // ili modali zisifichike nyuma ya sidebar.
        const el = e.target.closest('button, .ct-sidebar-menu-btn');
        if (el && !el.classList.contains('side-menu-link')) {
            sidebar.classList.remove('active');
        }
        return;
    }
    sidebar.classList.remove('active');
});

const originalSwitchDashTab = window.switchDashTab;

window.switchDashTab = function(tabName) {
    if (typeof window.skhCloseDashboardSidebar === 'function') {
        window.skhCloseDashboardSidebar(); // Funga drawer kabla ya kubadili tab
    }
    if (typeof originalSwitchDashTab === 'function') {
        originalSwitchDashTab(tabName);
    }
};

// POS-7 uses the server-authoritative reporting callable; browser values are filters only.
window.loadPosReports = async function() {
    const startInput = document.getElementById('posReportStart');
    const endInput = document.getElementById('posReportEnd');
    const summary = document.getElementById('posReportSummary');
    const detail = document.getElementById('posReportDetail');
    if (!summary || !detail) return;
    if (typeof window.skhEnsureBusinessScope === 'function') { try { await window.skhEnsureBusinessScope(); } catch (e) { } }
    const now = new Date();
    const start = startInput && startInput.value ? new Date(startInput.value).toISOString() : new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    const end = endInput && endInput.value ? new Date(endInput.value).toISOString() : new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).toISOString();
    try {
        const response = await skh.wrapCallable('posReports')({
            businessId: skh.currentUserData?.businessId || null,
            storeId: skh.currentUserData?.storeId || null,
            period: { start, end }
        });
        const report = response && response.data ? response.data : response;
        const s = report.summary || {};
        const cards = [['Gross Sales', s.grossSales], ['Returns', s.returnedAmount], ['Net Sales', s.netSales], ['Cash Collected', s.cashCollected], ['Credit Outstanding', s.creditOutstanding], ['Refunds Pending', s.refundsPending], ['Expenses', s.expenses], ['Void Value', s.voidValue]];
        summary.innerHTML = cards.map(([label, value]) => `<div style="background:white;border:1px solid #e2e8f0;border-radius:10px;padding:10px;"><small style="color:#64748b;display:block;">${label}</small><b style="font-size:16px;color:#14532d;">TSh ${Number(value || 0).toLocaleString()}</b></div>`).join('');
        detail.textContent = JSON.stringify({ period: report.period, payments: report.payments, cashiers: report.cashiers, products: report.products, inventory: report.inventory, statusSemantics: report.statusSemantics }, null, 2);
    } catch (error) {
        summary.innerHTML = '<div style="color:#b91c1c;padding:10px;">Report haikuweza kupakiwa.</div>';
        detail.textContent = String(error && error.message || error);
    }
};
