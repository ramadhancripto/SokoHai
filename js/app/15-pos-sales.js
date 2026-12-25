/* ==== js/app/15-pos-sales.js ==== */
import { skh } from './00-bootstrap.js';
import { POS_LEVELS, getPosLevel, setPosLevel, getPosCapabilities } from '../../shared/pos-level-core.mjs';

window.POS_LEVELS = POS_LEVELS;
window.getPosLevel = getPosLevel;
window.getPosCapabilities = getPosCapabilities;

window.setPOSLevel = function(level) {
    const selected = setPosLevel(level);
    const select = document.getElementById('posLevelSelect');
    if (select) select.value = selected;
    const label = document.getElementById('posLevelLabel');
    if (label) label.textContent = POS_LEVELS[selected].label;
    const action = document.getElementById('posActionType');
    if (action) {
        const capabilities = POS_LEVELS[selected];
        [...action.options].forEach(option => {
            const required = option.dataset.posCapability || 'sales';
            option.hidden = capabilities[required] !== true;
            option.disabled = capabilities[required] !== true;
        });
        if (action.selectedOptions[0]?.disabled) action.value = 'sale';
        if (typeof window.switchPosActionType === 'function') window.switchPosActionType();
    }
    document.querySelectorAll('[data-pos-level-required]').forEach(el => {
        const required = el.dataset.posLevelRequired;
        const visible = POS_LEVELS[selected][required] === true;
        el.hidden = !visible;
        el.setAttribute('aria-hidden', String(!visible));
    });
    window.dispatchEvent(new CustomEvent('sokohai:pos-level-changed', { detail: { level: selected, capabilities } }));
    return selected;
};
window.initializePOSLevel = function() {
    const select = document.getElementById('posLevelSelect');
    if (select) { select.value = getPosLevel(); window.setPOSLevel(select.value); }
};
window.addEventListener('DOMContentLoaded', window.initializePOSLevel);

// Tafsiri (lugha moja kwa wakati) — LMS ikiwa ipo, la sivyo fallback ya Kiingereza
function T(key, en, vars) {
    var s = null;
    try { if (window.t) s = window.t(key, vars); } catch (e) {}
    if (!s || s === key) {
        s = en;
        if (vars) Object.keys(vars).forEach(function (k) { s = String(s).split('{' + k + '}').join(vars[k]); });
    }
    return s;
}

window.switchSmartChart = function(type) {
    if(!window.mySmartChart) return;
    const btnSales = document.getElementById('btnChSales');
    const btnProfit = document.getElementById('btnChProfit');
    const activeTimeframe = document.querySelector('.time-tab.active')?.getAttribute('data-time') || 'month';

    if(type === 'sales') {
        window.mySmartChart.data.datasets[0].label = `Mauzo kulingana na ${activeTimeframe.toUpperCase()}`;
        window.mySmartChart.data.datasets[0].data = window.salesDataCache || [0,0,0,0,0,0];
        window.mySmartChart.data.datasets[0].borderColor = "#03509d";
        window.mySmartChart.data.datasets[0].backgroundColor = "rgba(3, 80, 157, 0.1)";
        if(btnSales) { btnSales.style.background = "var(--primary-blue)"; btnSales.style.color = "white"; }
        if(btnProfit) { btnProfit.style.background = "#eee"; btnProfit.style.color = "#475569"; }
    } else {
        window.mySmartChart.data.datasets[0].label = `Faida kulingana na ${activeTimeframe.toUpperCase()}`;
        window.mySmartChart.data.datasets[0].data = window.profitDataCache || [0,0,0,0,0,0];
        window.mySmartChart.data.datasets[0].borderColor = "var(--green)";
        window.mySmartChart.data.datasets[0].backgroundColor = "rgba(16, 185, 129, 0.1)";
        if(btnSales) { btnSales.style.background = "#eee"; btnSales.style.color = "#475569"; }
        if(btnProfit) { btnProfit.style.background = "var(--green)"; btnProfit.style.color = "white"; }
    }
    window.mySmartChart.update();
};

window.changeChartTimeframe = function(timeframe, el) {
    document.querySelectorAll('.time-tab').forEach(b => b.classList.remove('active'));
    el.classList.add('active');

    let labels = [];
    let salesData = [];
    let profitData = [];

    if (timeframe === 'hour') {
        labels = ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00'];
        salesData = [50000, 120000, 80000, 240000, 150000, 90000];
        profitData = [15000, 40000, 25000, 85000, 50000, 30000];
    } else if (timeframe === 'day') {
        labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
        salesData = [250000, 320000, 180000, 420000, 550000, 700000, 450000];
        profitData = [80000, 110000, 60000, 150000, 200000, 250000, 140000];
    } else if (timeframe === 'week') {
        labels = ['Wiki 1', 'Wiki 2', 'Wiki 3', 'Wiki 4'];
        salesData = [1200000, 1800000, 1500000, 2200000];
        profitData = [400000, 600000, 500000, 750000];
    } else if (timeframe === 'month') {
        labels = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun'];
        salesData = window.salesDataCache || [5000000, 6200000, 4800000, 7100000, 8500000, 9200000];
        profitData = window.profitDataCache || [1500000, 2100000, 1400000, 2400000, 2900000, 3100000];
    } else {
        labels = ['2023', '2024', '2025', '2026'];
        salesData = [45000000, 62000000, 78000000, 95000000];
        profitData = [15000000, 20000000, 26000000, 32000000];
    }

    window.salesDataCache = salesData;
    window.profitDataCache = profitData;

    if(window.mySmartChart) {
        window.mySmartChart.data.labels = labels;
        const isSales = window.mySmartChart.data.datasets[0].label.includes('Mauzo') || window.mySmartChart.data.datasets[0].label.includes('sales');
        window.switchSmartChart(isSales ? 'sales' : 'profit');
    }
};

window.switchStockTab = function(tab) {
    const sectionNew = document.getElementById('formNewStockSection');
    const sectionAdd = document.getElementById('formAddStockSection');
    const tabNew = document.getElementById('btnTabNewStock');
    const tabAdd = document.getElementById('btnTabAddStock');
    
    if (tab === 'new') {
        sectionNew.style.display = 'block';
        sectionAdd.style.display = 'none';
        tabNew.style.background = 'var(--primary-blue)';
        tabNew.style.color = 'white';
        tabAdd.style.background = '#f1f5f9';
        tabAdd.style.color = '#475569';
    } else {
        sectionNew.style.display = 'none';
        sectionAdd.style.display = 'block';
        tabNew.style.background = '#f1f5f9';
        tabNew.style.color = '#475569';
        tabAdd.style.background = 'var(--primary-blue)';
        tabAdd.style.color = 'white';
    }
};

window.searchExistingStockForUpdate = async function() {
    const queryStr = document.getElementById('searchStockToUpdate').value.trim().toLowerCase();
    const resultsDiv = document.getElementById('stockSearchResults');
    if (!resultsDiv) return;
    if (queryStr.length < 2) { resultsDiv.innerHTML = ''; return; }

    const ownerUid = skh.currentUserData?.shopOwnerUid || skh.currentUser.uid;
    /* [IDENTITY-RECOVERY 2026-12-25] Bidhaa za zamani (sellerId/ownerId) pia hupatikana hapa. */
    const ownedStock = await skh.getOwnedDocs('products', ownerUid, { legacyFields: ['sellerId', 'ownerId'], pageSize: 300, maxPages: 2, legacyLimit: 300 });

    let html = '';
    ownedStock.items.forEach(d => {
        if (d && d.title && d.title.toLowerCase().includes(queryStr)) {
            html += `
                <div onclick="window.selectStockForUpdate('${d.id}', '${d.title}', ${d.stock || 0})" style="padding:10px; border-bottom:1px solid #eee; cursor:pointer; background:white;"> <b> ${d.title}</b> (Stock ya sasa: ${d.stock || 0} Pcs)
                </div>`;
        }
    });
    resultsDiv.innerHTML = html || '<p style="padding:10px; font-size:13px; color:gray;">Haikupatikana...</p>';
};

window.selectStockForUpdate = function(id, name, currentQty) {
    document.getElementById('updateStockId').value = id;
    document.getElementById('updateStockName').innerText = name;
    document.getElementById('updateStockCurrentQty').innerText = currentQty + " " + T('pos_pcs', 'pcs');
    document.getElementById('selectedStockDetail').style.display = 'block';
    document.getElementById('stockSearchResults').innerHTML = '';
};

window.updateExistingStockAmount = async function() {
    const id = document.getElementById('updateStockId').value;
    const qtyNew = parseInt(document.getElementById('offInvQtyNew').value) || 0;
    const buyPriceNew = parseFloat(document.getElementById('offInvBuyPriceNew').value) || 0;

    if (!id || qtyNew <= 0) {
        alert(T('pos_pick_product_qty', "Select a product and enter the correct quantity."));
        return;
    }

    try {
        const adjust = skh.wrapCallable('inventoryAdjust');
        const response = await adjust({
            productId: id,
            delta: qtyNew,
            reason: 'Stock received via POS',
            idempotencyKey: (window.crypto && window.crypto.randomUUID) ? window.crypto.randomUUID() : ('adjust-' + Date.now() + '-' + Math.random().toString(36).slice(2)),
            businessId: skh.currentUserData?.businessId || undefined,
            storeId: skh.currentUserData?.storeId || undefined
        });
        // Buy price remains a catalogue cost edit and is deliberately separate
        // from the authoritative stock movement.
        if (buyPriceNew > 0) {
            await skh.updateDoc(skh.doc(skh.db, 'products', id), { buyPrice: buyPriceNew });
        }

        alert(T('pos_stock_received', "New stock received and added successfully."));
        document.getElementById('offlineStockModal').style.display = 'none';
        document.getElementById('selectedStockDetail').style.display = 'none';
        document.getElementById('searchStockToUpdate').value = '';
        document.getElementById('offInvQtyNew').value = '';
        document.getElementById('offInvBuyPriceNew').value = '';
        window.loadAndRenderDashboard();
    } catch(e) { alert("Kosa: " + e.message); }
};

window.saveOfflineInventoryItem = async function() {
    const nameEl = document.getElementById('offInvName');
    const catEl = document.getElementById('offInvCategory');
    const unitEl = document.getElementById('offInvUnit');
    const pcsPerUnitEl = document.getElementById('offInvPcsPerUnit');
    const qtyUnitsEl = document.getElementById('offInvQty');
    const buyPriceEl = document.getElementById('offInvBuyPrice');
    const sellPriceEl = document.getElementById('offInvSellPrice');

    const name = nameEl ? nameEl.value.trim() : "";
    const cat = catEl ? catEl.value : "";
    const unit = unitEl ? unitEl.value : "";
    const pcsPerUnit = pcsPerUnitEl ? (parseInt(pcsPerUnitEl.value) || 1) : 1;
    const qtyUnits = qtyUnitsEl ? (parseInt(qtyUnitsEl.value) || 0) : 0;
    const buyPrice = buyPriceEl ? (parseFloat(buyPriceEl.value) || 0) : 0;
    const sellPrice = sellPriceEl ? (parseFloat(sellPriceEl.value) || 0) : 0;

    if (!name || qtyUnits <= 0 || sellPrice <= 0) {
        alert(T('pos_fill_name_stock_price', "Enter the product name, available stock, and a valid price."));
        return;
    }

    try {
        const ownerUid = skh.currentUserData?.shopOwnerUid || skh.currentUser.uid;
        const docId = await skh.saveData('products', {
            title: name,
            price: sellPrice,
            buyPrice: buyPrice,
            category: cat,
            unitType: unit,
            pcsPerUnit: pcsPerUnit,
            // [PHASE 1 2026-10-31] POS quick-add is POS-only by default; the seller
            // publishes it to the marketplace later through Edit.
            isOffline: true,
            isOnline: false,
            salesChannels: ['pos'],
            userId: ownerUid,
            businessId: skh.currentUserData?.businessId || null,
            storeId: skh.currentUserData?.storeId || null,
            stock: 0,
            openingStockPending: true,
            openingStockInitialized: false,
            ownerName: skh.currentUser.displayName || "Duka letu",
            // [SOKOHURU 2026-11-21] no userEmail in a public product document
            createdAt: new Date().toISOString()
        });

        if (docId) {
            await skh.wrapCallable('inventoryAdjust')({
                productId: docId,
                delta: qtyUnits * pcsPerUnit,
                movementType: 'OPENING_BALANCE',
                source: 'PRODUCT_CREATION',
                reason: 'Initial stock at POS product creation',
                businessId: skh.currentUserData?.businessId || undefined,
                storeId: skh.currentUserData?.storeId || undefined,
                idempotencyKey: 'opening-' + docId
            });
            alert(T('pos_product_registered', 'Product "{n}" has been registered in the main database!\nIt is now live on the Online Market and in the POS.', { n: name }));
            const stockModal = document.getElementById('offlineStockModal');
            if (stockModal) stockModal.style.display = 'none';
            if (nameEl) nameEl.value = "";
            if (qtyUnitsEl) qtyUnitsEl.value = "";
            if (buyPriceEl) buyPriceEl.value = "";
            if (sellPriceEl) sellPriceEl.value = "";
            window.loadAndRenderDashboard();
        }
    } catch (e) {
        alert(T('pos_stock_save_error', "Error saving stock: ") + e.message);
    }
};

window.openOfflineSaleForm = function(itemId, name, unit, pcsPerUnit, sellPrice) {
    const existingModal = document.getElementById('quickOfflineSaleModal');
    if (existingModal) existingModal.remove();

    const div = document.createElement('div');
    div.id = 'quickOfflineSaleModal';
    div.className = 'overlay-menu';
    div.style.cssText = 'z-index: 1000002; display:flex;';
    div.innerHTML = `
        <div style="background:white; padding:25px; border-radius:24px; width:90%; max-width:390px; box-shadow: 0 15px 40px rgba(0,0,0,0.3); text-align:center;"> <h3 style="margin-top:0; color:var(--primary-dark); font-size:18px;"> ${T('pos_quick_sale', 'POS: QUICK SALE')}</h3> <b style="font-size:15px; color:#1e293b; display:block; margin-bottom:12px;">${name}</b> <div style="display:flex; gap:10px; margin-bottom:12px;"> <div style="flex:1;"> <label style="font-size:12.5px; font-weight:bold; display:block; text-align:left;">${T('pos_measure', 'MEASURE')}</label> <select id="saleMethod" onchange="calculatePosTotal(${sellPrice}, ${pcsPerUnit})" style="width:100%; padding:12px; border-radius:10px; border:1px solid #cbd5e1; background:white;"> <option value="pc">Piece (Kipande) @ TSh ${sellPrice.toLocaleString()}</option> <option value="unit">${unit} @ TSh ${(sellPrice * pcsPerUnit).toLocaleString()}</option> </select> </div> <div style="flex:1;"> <label style="font-size:12.5px; font-weight:bold; display:block; text-align:left;">${T('pos_qty', 'QUANTITY (QTY)')}</label> <input type="number" id="saleQty" value="1" min="0" step="any" inputmode="decimal" oninput="calculatePosTotal(${sellPrice}, ${pcsPerUnit})" style="width:100%; padding:12px; border-radius:10px; border:1px solid #cbd5e1; text-align:center; font-weight:bold;"> </div> </div> <div style="background:#fffbeb; padding:10px; border-radius:10px; margin-bottom:12px; border:1px solid var(--gold);"> <span style="font-size:13px; color:#64748b;">${T('pos_total_due', 'Total to Pay:')}</span><br> <b id="posTotalDisplay" style="font-size:18px; color:var(--terracotta);">TSh ${sellPrice.toLocaleString()}</b> </div> <label style="font-size:13px; font-weight:bold; display:block; text-align:left; margin-bottom:4px;">${T('pos_payment_method', 'PAYMENT METHOD')}</label> <select id="posPaymentMethod" onchange="togglePosDebtFields()" style="width:100%; padding:12px; margin-bottom:12px; border-radius:10px; border:1px solid #cbd5e1; background:white;"> <option value="Cash"> ${T('pos_cash', 'Cash')}</option> <option value="Mpesa"> ${T('pos_mobile', 'Mobile (Mpesa/Tigo/Airtel)')}</option> <option value="Deni"> ${T('pos_credit', 'Credit (pay later)')}</option> </select> <div id="posDebtFields" style="display:none; background:#fef2f2; padding:12px; border-radius:12px; border:1.5px dashed #ef4444; margin-bottom:12px; text-align:left;"> <label style="font-size:13px; font-weight:bold; color:#ef4444;">${T('pos_debt_customer_name_label', 'Customer Name (Credit) *')}</label> <input type="text" id="posDebtClientName" placeholder="${T('pos_debt_customer_ph', 'e.g. Mama Asha')}" style="width:100%; padding:10px; border-radius:8px; border:1px solid #cbd5e1; margin-bottom:8px;"> <label style="font-size:13px; font-weight:bold; color:#ef4444;">${T('pos_customer_phone', 'Customer Phone Number')}</label> <input type="tel" id="posDebtClientPhone" placeholder="07XXXXXXXX" style="width:100%; padding:10px; border-radius:8px; border:1px solid #cbd5e1; margin-bottom:8px;"> <label style="font-size:13px; font-weight:bold; color:#ef4444;">${T('pos_deposit_paid', 'Amount Paid Upfront (TSh)')}</label> <input type="number" id="posDebtDepositPaid" value="0" placeholder="0" style="width:100%; padding:10px; border-radius:8px; border:1px solid #cbd5e1;"> </div> <button onclick="processSmartOfflineSale('${itemId}', ${pcsPerUnit}, ${sellPrice}, '${name}', '${unit}')" style="width:100%; padding:16px; background:var(--green); color:white; border:none; border-radius:12px; font-weight:900; font-size:14px; cursor:pointer;">${T('pos_record_sale', 'RECORD SALE NOW')} </button> <button onclick="document.getElementById('quickOfflineSaleModal').remove()" style="width:100%; margin-top:8px; padding:10px; background:#e2e8f0; color:#475569; border:none; border-radius:10px; cursor:pointer; font-weight:bold;">${T('pos_close', 'X Close')}</button> </div> `;
    document.body.appendChild(div);
};

window.calculatePosTotal = function(sellPrice, pcsPerUnit) {
    const method = document.getElementById('saleMethod').value;
    // [POS 2026-11-01] decimals (kg/L/m) allowed here; the server accepts them only for products set to decimals.
    const qty = Number(document.getElementById('saleQty').value) || 1;
    const pricePerUnit = (method === 'unit') ? (sellPrice * pcsPerUnit) : sellPrice;
    const total = Math.round(pricePerUnit * qty * 100) / 100;
    document.getElementById('posTotalDisplay').innerText = `TSh ${total.toLocaleString()}`;
};

window.togglePosDebtFields = function() {
    const method = document.getElementById('posPaymentMethod').value;
    const debtDiv = document.getElementById('posDebtFields');
    if (method === 'Deni') {
        debtDiv.style.display = 'block';
    } else {
        debtDiv.style.display = 'none';
    }
};

window.processSmartOfflineSale = async function(itemId, pcsPerUnit, sellPrice, name, unitName) {
    const method = document.getElementById('saleMethod').value;
    // [POS 2026-11-01] up to 3 decimals (e.g. 1.25 kg); never silently truncated.
    const rawQty = Number(document.getElementById('saleQty').value);
    const qty = Number.isFinite(rawQty) && rawQty > 0 && Math.abs(Math.round(rawQty * 1000) - rawQty * 1000) < 1e-6 ? rawQty : 0;
    const payMethod = document.getElementById('posPaymentMethod').value;

    if (qty <= 0) { alert(T('pos_valid_qty', "Enter a valid quantity.")); return; }

    const creditName = document.getElementById('posDebtClientName')?.value.trim() || '';
    const creditPhone = document.getElementById('posDebtClientPhone')?.value.trim() || '';
    const deposit = parseFloat(document.getElementById('posDebtDepositPaid')?.value) || 0;
    if (payMethod === 'Deni' && !creditName) {
        alert(T('pos_debt_client_name', "Enter the name of the customer being credited."));
        return;
    }

    const idempotencyKey = (window.crypto && window.crypto.randomUUID)
        ? window.crypto.randomUUID()
        : ('pos-' + Date.now() + '-' + Math.random().toString(36).slice(2));

    if (!navigator.onLine) {
        const quickCashInput = document.getElementById('posQuickCashReceived') || document.getElementById('posCashReceived');
        const quickCashReceived = quickCashInput && quickCashInput.value !== '' ? parseFloat(quickCashInput.value) : null;
        if (payMethod === 'Cash' && (!Number.isFinite(quickCashReceived) || quickCashReceived < 0)) {
            alert('Ingiza kiasi cha cash kilichopokelewa ili kuhifadhi mauzo offline.');
            return;
        }
        try {
            if (!window.posOfflineQueue || typeof window.posOfflineQueue.queueAggregate !== 'function') {
                throw new Error('Offline queue haijapakiwa.');
            }
            const queued = await window.posOfflineQueue.queueAggregate({
                businessId: skh.currentUserData?.businessId || null,
                storeId: skh.currentUserData?.storeId || null,
                sellerId: skh.currentUser?.uid || null,
                cashierId: skh.currentUser?.uid || null,
                items: [{ productId: itemId, quantity: qty, unitMode: method, pricingMode: 'retail' }],
                displayPriceSnapshots: [{ productId: itemId, retailPrice: Number(sellPrice) || null, wholesalePrice: null }],
                discountRequest: { type: 'none' },
                payment: {
                    method: payMethod,
                    reference: null,
                    cashReceived: payMethod === 'Cash' ? quickCashReceived : null,
                    deposit: payMethod === 'Deni' ? deposit : null
                },
                customer: creditName ? { name: creditName, phone: creditPhone || null } : null
            });
            window.posOfflineQueue.decrementCachedStock(queued.items);
            alert(T('pos_offline_queued', 'Sale imewekwa kwenye offline queue: {id}.', { id: queued.queueId }));
            document.getElementById('quickOfflineSaleModal')?.remove();
        } catch (offlineError) {
            alert('Offline queue error: ' + (offlineError && offlineError.message ? offlineError.message : 'hitilafu.'));
        }
        return;
    }

    try {
        const sell = skh.wrapCallable('posSale');
        const response = await sell({
            productId: itemId,
            quantity: qty,
            unitMode: method,
            // The server resolves the authoritative catalogue price. This value
            // is retained only for diagnostics and is never trusted for totals.
            unitPrice: sellPrice,
            paymentMethod: payMethod,
            customerName: creditName || undefined,
            customerPhone: creditPhone || undefined,
            deposit: payMethod === 'Deni' ? deposit : 0,
            businessId: skh.currentUserData?.businessId || undefined,
            storeId: skh.currentUserData?.storeId || undefined,
            idempotencyKey
        });
        const result = response && response.data ? response.data : response;
        alert(T('pos_sale_done', 'Sale recorded: TSh {t} via {m}.', {
            t: Number(result && result.total || 0).toLocaleString(), m: payMethod
        }));
        document.getElementById('quickOfflineSaleModal')?.remove();
        window.loadAndRenderDashboard();
    } catch (e) {
        const msg = e && e.message ? e.message : 'Sale haikuweza kuhifadhiwa.';
        alert('Kosa: ' + msg);
    }
};

window.saveLedgerEntry = async function() {
    const type = document.getElementById('ledgerType').value;
    const title = document.getElementById('ledgerTitle').value.trim();
    const amount = parseFloat(document.getElementById('ledgerAmount').value) || 0;
    const dueDate = document.getElementById('ledgerDueDate').value;
    const notes = document.getElementById('ledgerNotes').value.trim();

    if (!title || amount <= 0) return alert(T('pos_valid_desc_amount', "Enter a description and a valid amount."));

    const ownerUid = skh.currentUserData?.shopOwnerUid || skh.currentUser.uid;

    try {
        await skh.addDoc(skh.collection(skh.db, "shop_ledger"), {
            shopOwnerId: ownerUid,
            type: type,
            title: title,
            amount: amount,
            dueDate: dueDate || null,
            notes: notes,
            status: "pending",
            recordedBy: skh.currentUser.displayName || "Admin",
            date: new Date().toISOString()
        });

        alert(T('pos_txn_saved', "Transaction recorded successfully in the Ledger."));
        document.getElementById('shopLedgerModal').style.display = 'none';
        window.loadAndRenderDashboard();
    } catch(e) { alert("Kosa: " + e.message); }
};

window.toggleLedgerInputs = function() {
    const type = document.getElementById('ledgerType').value;
    const div = document.getElementById('debtDueDateDiv');
    if (type === 'debt') {
        div.style.display = 'block';
    } else {
        div.style.display = 'none';
    }
};

window.markDebtPaid = async function(id, amount) {
    if(await skhConfirm("Je, unathibitisha kuwa mteja huyu ameshalipa deni hili la " + amount.toLocaleString() + "?")) {
        try {
            await skh.updateDoc(skh.doc(skh.db, "shop_ledger", id), { status: "completed" });
            const ownerUid = skh.currentUserData?.shopOwnerUid || skh.currentUser.uid;
            await skh.addDoc(skh.collection(skh.db, "shop_ledger"), {
                shopOwnerId: ownerUid,
                type: "income_offline",
                title: "Deni lililolipwa - " + amount.toLocaleString(),
                amount: amount,
                recordedBy: skh.currentUser.displayName,
                date: new Date().toISOString()
            });
            alert(T('pos_debt_received', "Debt marked as RECEIVED."));
            window.loadAndRenderDashboard();
        } catch(e) { alert(e.message); }
    }
};

window.markLoanPaid = async function(id) {
    if(await skhConfirm("Je, unathibitisha kuwa umelipa mkopo huu?")) {
        try {
            await skh.updateDoc(skh.doc(skh.db, "shop_ledger", id), { status: "completed" });
            alert(T('pos_loan_paid', "Loan marked as PAID."));
            window.loadAndRenderDashboard();
        } catch(e) { alert(e.message); }
    }
};

window.switchOsTab = function(tab) {
    const areas = { pos: 'osPosArea', expenses: 'osExpArea', staff: 'osStaffArea' };
    const tabs = { pos: 'tabOsPos', expenses: 'tabOsExp', staff: 'tabOsStaff' };

    Object.keys(areas).forEach(key => {
        document.getElementById(areas[key]).style.display = (key === tab) ? 'block' : 'none';
        
        const btn = document.getElementById(tabs[key]);
        if (key === tab) {
            btn.style.background = 'var(--primary-blue)';
            btn.style.color = 'white';
        } else {
            btn.style.background = 'transparent';
            btn.style.color = '#475569';
        }
    });

    if (tab === 'pos' && typeof window.renderRecentProducts === 'function') window.renderRecentProducts();
    if (tab === 'expenses') window.loadDebtsListInLedger(); // Badiliko: Inaita madeni live!
    if (tab === 'staff' && typeof window.renderStaffList === 'function') window.renderStaffList();
};

window.openOfflineStockModal = function() {
    window.closeModals(); 
    const modal = document.getElementById('offlineStockModal');
    if (modal) {
        modal.style.display = 'flex'; 
        window.switchStockTab('new'); 
    }
};

window.simulateBarcodeScan = function() {
    window.customPrompt(" [Real Scanner]\nScan au andika namba ya Barcode ya bidhaa:", "Weka Barcode hapa...", async (barcodeInput) => {
        if (!barcodeInput) return;
        const code = String(barcodeInput).trim();
        if (!code) return;

        const shopOwnerId = skh.currentUserData?.shopOwnerUid || (skh.currentUser ? skh.currentUser.uid : null);
        if (!shopOwnerId) { alert(T('pos_login_shop_first', "Please log into your shop first.")); return; }

        const tryAdd = (d) => {
            if (!d) return false;
            window.addPosCartItem(d.id, d.title || 'Bidhaa', Number(d.price || 0), Number(d.stock || 0), Number(d.wholesalePrice || 0));
            alert(T('pos_barcode_added', 'Barcode scanned: "{t}" added to cart.', { t: d.title }));
            return true;
        };

        // 1) Tafuta kwenye cache ya ndani kwanza (inafanya kazi OFFLINE)
        try {
            const cached = (skh.cachedItems || []).concat(JSON.parse(skh.localStorage.getItem('sokohai_pos_products_' + shopOwnerId) || '[]'));
            for (const d of cached) {
                if (d && d.id && (String(d.barcode || '').trim() === code || String(d.sku || '').trim() === code)) {
                    tryAdd(d);
                    return;
                }
            }
        } catch(e) {}

        // 2) Mtandaoni: vuta bidhaa za muuzaji (canonical + legacy, epuka composite index) kisha chuja barcode
        try {
            const ownedBarcode = await skh.getOwnedDocs('products', shopOwnerId, { legacyFields: ['sellerId', 'ownerId'], pageSize: 300, maxPages: 2, legacyLimit: 300 });
            if (ownedBarcode.failed) throw new Error('products-unavailable');
            let found = null;
            ownedBarcode.items.forEach(d => {
                if (!found && d && (String(d.barcode || '').trim() === code || String(d.sku || '').trim() === code)) {
                    found = d;
                }
            });
            if (found) { tryAdd(found); }
            else alert(T('pos_barcode_not_found', "No product with that barcode in your stock."));
        } catch(e) {
            alert(T('pos_barcode_offline', "Could not read the barcode online. Try typing the product name in the search box."));
        }
    });
};

window.togglePosPaymentDetails = function() {
    const payMethod = (document.getElementById('posPayType') || {}).value || 'Cash';
    const cashArea = document.getElementById('posCashArea');
    const mnoArea = document.getElementById('posMnoArea');
    const debtArea = document.getElementById('posDebtFieldsArea');

    // Ficha zote kwanza
    if(cashArea) cashArea.style.display = 'none';
    if(mnoArea) mnoArea.style.display = 'none';
    if(debtArea) debtArea.style.display = 'none';

    if (payMethod === 'Cash') {
        if(cashArea) cashArea.style.display = 'block';
        window.calculatePosChange();
    } else if (payMethod === 'Deni' || payMethod === 'Awamu') {
        //  MPYA: Huwasha mazingira ya deni au malipo ya awamu/deposit ya samani
        if(debtArea) debtArea.style.display = 'block';
    } else if (['Mpesa', 'Tigo', 'Airtel', 'Bank'].includes(payMethod)) {
        if(mnoArea) mnoArea.style.display = 'block';
    }
};

window.calculatePosChange = function() {
    let baseTotal = 0;
    window.posCart.forEach(item => {
        const currentActivePrice = item.isWholesale ? item.wholesalePrice : item.retailPrice;
        baseTotal += currentActivePrice * item.qty;
    });

    //  MPYA: Piga hesabu ya Punguzo kulingana na Promosheni iliyochaguliwa
    let discountAmount = 0;
    const promoType = document.getElementById('posPromoType') ? document.getElementById('posPromoType').value : 'none';

    if (promoType === '10') {
        discountAmount = baseTotal * 0.10; // Punguzo la 10%
    } else if (promoType === 'weekend' && baseTotal > 10000) {
        discountAmount = 2000; // Punguza elfu 2 kama mzigo umezidi elfu 10
    } else if (promoType === 'buy2get1') {
        // Kununua 2 na kupewa 1 bure kwa kila bidhaa
        window.posCart.forEach(item => {
            if (item.qty >= 2) {
                const currentActivePrice = item.isWholesale ? item.wholesalePrice : item.retailPrice;
                const freeCount = Math.floor(item.qty / 2);
                discountAmount += freeCount * currentActivePrice;
            }
        });
    }

    const finalTotal = Math.max(0, baseTotal - discountAmount);

    // Sasisha kioo cha kikapu kuonyesha kiasi cha punguzo kilivyofyekwa
    const totalDisplay = document.getElementById('posCartTotal');
    if (totalDisplay) {
        if (discountAmount > 0) {
            totalDisplay.innerHTML = `
                <span style="text-decoration: line-through; color:gray; font-size:14px;">TSh ${baseTotal.toLocaleString()}</span><br> <b style="color:var(--terracotta); font-size:22px;">TSh ${finalTotal.toLocaleString()}</b><br> <small style="color:var(--green); font-weight:bold; font-size:13px;">Punguzo (Discount): - TSh ${discountAmount.toLocaleString()}</small> `;
        } else {
            totalDisplay.innerText = `TSh ${finalTotal.toLocaleString()}`;
        }
    }

    const cashReceivedInput = document.getElementById('posCashReceived');
    const changeDisplay = document.getElementById('posCashChange');
    if (!cashReceivedInput || !changeDisplay) return;

    const cashReceived = parseFloat(cashReceivedInput.value) || 0;
    const change = cashReceived - finalTotal;

    if (change < 0) {
        changeDisplay.innerHTML = `<span style="color:#ef4444;">Bado anadaiwa TSh ${Math.abs(change).toLocaleString()}</span>`;
    } else {
        changeDisplay.innerHTML = `<span style="color:#10b981;">TSh ${change.toLocaleString()}</span>`;
    }

    // Hifadhi data hizi kwa kusafirisha kwenye Ledger (submitPosSale)
    window.activePosFinalTotal = finalTotal;
    window.activePosDiscountApplied = discountAmount;
};

window.submitPredefinedExpense = async function() {
    const catSelect = document.getElementById('expCategorySelectOS') || document.getElementById('expCategorySelect');
    const amtInp = document.getElementById('expAmountInpOS') || document.getElementById('expAmountInp');

    const category = catSelect ? catSelect.value : '';
    const amount = amtInp ? (parseFloat(amtInp.value) || 0) : 0;
    const ownerUid = skh.currentUserData?.shopOwnerUid || skh.currentUser.uid;

    if (amount <= 0) { 
        alert(T('pos_valid_cash', "Enter a valid cash amount.")); 
        return; 
    }

    try {
        await skh.addDoc(skh.collection(skh.db, "shop_ledger"), {
            shopOwnerId: ownerUid,
            type: "expense",
            title: `Matumizi: ${category}`,
            amount: amount,
            recordedBy: skh.currentUser.displayName || "POS",
            date: new Date().toISOString()
        });

        alert(T('pos_expense_saved', 'Expense "{c}" of TSh {a} saved.', { c: category, a: amount.toLocaleString() }));
        if(amtInp) amtInp.value = '';
        closeModals();
        loadAndRenderDashboard();
    } catch(e) { alert("Kosa: " + e.message); }
};

/* [PHASE3-DEEP 2026-11-04] Nafasi za kazi zinazotumika tayari kwenye mfumo
   (chanzo: 14-map-onboarding.js seeder + 21-sokopay.js role checks). Hakuna orodha ya pili. */
window.SKH_STAFF_ROLES = window.SKH_STAFF_ROLES || ["Manager", "Cashier", "Storekeeper", "Pharmacist"];

window.submitAddNewStaff = async function() {
    /* [PHASE3-DEEP 2026-11-04] Uthibitisho kamili + kinga ya double-click.
       Collection (`shop_staff`) na fields hazijabadilishwa. */
    const nameEl = document.getElementById('staffNewName');
    const salaryEl = document.getElementById('staffSalary');
    const roleEl = document.getElementById('staffNewRole');
    const btn = document.getElementById('staffSaveBtn');
    const msg = document.getElementById('staffFormMsg');
    const setMsg = (text, kind) => {
        if (!msg) return;
        msg.textContent = text || '';
        msg.style.color = kind === 'error' ? '#b91c1c' : (kind === 'success' ? '#15803d' : '#526962');
    };
    const fail = (text) => { setMsg(text, 'error'); alert(text); return false; };

    if (!nameEl || !salaryEl || !roleEl) {
        return fail(T('pos_staff_form_missing', "Fomu ya mfanyakazi haijapakiwa. Fungua ukurasa wa Wafanyakazi & Mishahara."));
    }
    if (window.__skhStaffSaving) return false;              /* double-click guard */

    const sName = String(nameEl.value || '').trim();
    const rawSalary = String(salaryEl.value || '').trim();
    const sSalary = Number(rawSalary);
    const sRole = String(roleEl.value || '').trim();
    const ownerUid = skh.currentUserData?.shopOwnerUid || skh.currentUser?.uid;
    const allowedRoles = Array.isArray(window.SKH_STAFF_ROLES) ? window.SKH_STAFF_ROLES : [];

    if (!sName) return fail(T('pos_staff_name_required', "Weka jina la mfanyakazi."));
    if (rawSalary === '') return fail(T('pos_staff_salary_required', "Weka mshahara wa mfanyakazi."));
    if (!isFinite(sSalary) || isNaN(sSalary)) return fail(T('pos_staff_salary_number', "Mshahara lazima uwe namba."));
    if (sSalary <= 0) return fail(T('pos_staff_salary_positive', "Mshahara lazima uwe zaidi ya sifuri."));
    if (!allowedRoles.length || allowedRoles.indexOf(sRole) === -1) {
        return fail(T('pos_staff_role_invalid', "Chagua nafasi halali ya mfanyakazi."));
    }
    if (!ownerUid) return fail(T('pos_staff_no_owner', "Hakuna akaunti ya duka iliyothibitishwa."));

    window.__skhStaffSaving = true;
    const prevLabel = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Inahifadhi…'; }
    setMsg('Inahifadhi…', 'info');

    try {
        await skh.addDoc(skh.collection(skh.db, "shop_staff"), {
            shopOwnerId: ownerUid,
            name: sName,
            salary: sSalary,
            role: sRole,
            paidSalary: 0,
            pendingSalary: sSalary,
            performanceScore: 100,
            performanceLevel: "Bronze",
            tasks: [],
            status: "active",
            createdAt: new Date().toISOString()
        });

        const okText = T('pos_staff_registered', 'Staff "{n}" registered and added to Payroll.', { n: sName });
        setMsg(okText, 'success');
        nameEl.value = '';
        salaryEl.value = '';
        if (typeof loadAndRenderDashboard === 'function') loadAndRenderDashboard();
        /* Business OS: sasisha orodha papo hapo bila kuacha ukurasa */
        if (window.activeDashboardTab === 'staff' && typeof window.switchDashTab === 'function') {
            setTimeout(() => { try { window.switchDashTab('staff'); } catch (e) {} }, 60);
        }
        alert(okText);
        return true;
    } catch(e) {
        const errText = "Kosa: " + (e && e.message ? e.message : e);
        setMsg(errText, 'error');
        alert(errText);
        return false;
    } finally {
        window.__skhStaffSaving = false;
        if (btn) { btn.disabled = false; btn.textContent = prevLabel || 'Hifadhi Mfanyakazi'; }
    }
};

window.payStaffSalary = async function(staffDocId, fullSalary) {
    let payAmountPrompt = await skhPrompt(` INALIPA KWA SOKOPAY:\nMshahara Kamili: TSh ${fullSalary.toLocaleString()}\n\nIngiza kiasi unachotaka kumlipa (Unaweza kumlipa nusu au wote):`, fullSalary);
    if (!payAmountPrompt) return;

    const amountToPay = parseFloat(payAmountPrompt);
    if (isNaN(amountToPay) || amountToPay <= 0 || amountToPay > fullSalary) {
        alert(T('pos_invalid_payment', "Payment amount is invalid or exceeds the salary."));
        return;
    }

    const payPhone = skh.currentUserData.paymentAccount || skh.currentUserData.phone;
    if (!payPhone) {
        alert(T('pos_register_payment_number', "Register your receiving/paying number in the payment menu first."));
        return;
    }

    alert(T('pos_redirect_pesapal', 'Redirecting to PesaPal to safely pay TSh {a}...', { a: amountToPay.toLocaleString() }));

    try {
        const ownerUid = skh.currentUserData?.shopOwnerUid || skh.currentUser.uid;
        // [PesaPal] Hosted checkout — payroll itakamilika baada ya kurudi (17-pesapal-return)
        const pay = await window.skhPesaPalPay({
            amount: amountToPay,
            kind: 'payroll',
            phone: payPhone,
            provider: 'PesaPal',
            description: 'Malipo ya mshahara wa mfanyakazi (SokoPay)',
            context: { staffDocId: staffDocId, fullSalary: fullSalary, ownerUid: ownerUid }
        });
        if (!pay.ok) {
            alert(T('pos_payment_error', "Payment error: ") + (pay.error || T('pos_payment_failed', "Payment request failed.")));
        }
        // Payroll itakamilika baada ya kurudi kutoka PesaPal

    } catch (e) {
        alert(T('pos_payment_error', "Payment error: ") + e.message);
    }
};

window.assignStaffTaskPrompt = async function(staffDocId) {
    const taskName = await skhPrompt("Andika kazi unayotaka kumpa leo (Mfano: Restock Rice, Safisha Kaunta):");
    if (!taskName) return;

    try {
        const staffRef = skh.doc(skh.db, "shop_staff", staffDocId);
        await skh.updateDoc(staffRef, {
            tasks: skh.arrayUnion(taskName)
        });
        alert(T('pos_task_assigned', 'Task "{t}" assigned to them.', { t: taskName }));
        loadAndRenderDashboard();
    } catch(e) { alert(e.message); }
};

window.completeStaffTask = async function(staffDocId, taskIndex) {
    try {
        const staffRef = skh.doc(skh.db, "shop_staff", staffDocId);
        const staffSnap = await skh.getDoc(staffRef);
        if (staffSnap.exists()) {
            let activeTasks = staffSnap.data().tasks || [];
            activeTasks.splice(taskIndex, 1); 

            let currentScore = parseInt(staffSnap.data().performanceScore || 100);
            currentScore = Math.min(100, currentScore + 10);

            let level = "Bronze";
            if(currentScore >= 95) level = "Diamond";
            else if(currentScore >= 85) level = "Platinum";
            else if(currentScore >= 70) level = "Gold";
            else if(currentScore >= 50) level = "Silver";

            await skh.updateDoc(staffRef, {
                tasks: activeTasks,
                performanceScore: currentScore,
                performanceLevel: level
            });

            alert(T('pos_task_complete', 'Great! Task completed. Score rose to {s}% ({l} Level).', { s: currentScore, l: level }));
            loadAndRenderDashboard();
        }
    } catch(e) { alert(e.message); }
};

/* =====================================================================================================================
 * [MASTER STAFF-INVITE 2026-11-27] Staff invitation by code — browser side of the EXISTING server callables
 * (functions/business.js: staffInviteCreate, staffInviteAccept, staffInviteRevoke, staffRemove). The server owns every
 * write (staff_invites is write:false in firestore.rules; users.shopOwnerUid is set only by staffInviteAccept).
 * Before this, the "Mfanyakazi wa Duka" menu item called an undefined skhJoinShopWithCode (dead entry, V-C5/B4.3).
 * ===================================================================================================================== */
(function () {
    const call = (name, data) => skh.wrapCallable(name)(data).then((r) => (r && r.data) || r);
    const errText = (e) => String((e && e.message) || e || '').replace(/^[a-z-]+\//, '') || 'Imeshindikana. Jaribu tena.';
    const say = (text, kind) => {
        const m = document.getElementById('staffInviteMsg');
        if (m) { m.textContent = text; m.style.color = kind === 'error' ? '#b91c1c' : (kind === 'success' ? '#0a6b4f' : '#526962'); }
        else if (typeof window.skhAlert === 'function') window.skhAlert(text); else alert(text);
    };
    const esc = (v) => (typeof skh.skhEscape === 'function' ? skh.skhEscape(String(v == null ? '' : v)) : String(v == null ? '' : v));

    window.skhStaffInviteCreate = async function (staffRowId, rowRole, staffName) {
        if (typeof skh.requireAuth === 'function' && !skh.requireAuth()) return { ok: false, reason: 'auth' };
        if (window.__skhStaffInviting) return { ok: false, reason: 'busy' };
        const sel = document.getElementById('staffInviteRole');
        const role = String(rowRole || (sel && sel.value) || '').trim();
        const roles = Array.isArray(window.SKH_STAFF_ROLES) ? window.SKH_STAFF_ROLES : [];
        if (roles.indexOf(role) === -1) { say(T('pos_staff_role_invalid', 'Chagua nafasi halali ya mfanyakazi.'), 'error'); return { ok: false, reason: 'role' }; }
        window.__skhStaffInviting = true;
        say('Inatengeneza kodi…', 'info');
        try {
            const r = await call('staffInviteCreate', { role, staffRowId: staffRowId || null, staffName: staffName || null });
            const until = r.expiresAt ? new Date(r.expiresAt).toLocaleString() : '';
            say('Kodi ya mwaliko: ' + r.code + (staffName ? ' (' + staffName + ')' : '') + ' · ' + role + (until ? ' · inaisha ' + until : ''), 'success');
            try { await window.skhStaffInvitesPaint(); } catch (e) {}
            return { ok: true, code: r.code, inviteId: r.inviteId };
        } catch (e) { say(errText(e), 'error'); return { ok: false, reason: 'server', message: errText(e) }; }
        finally { window.__skhStaffInviting = false; }
    };

    window.skhStaffInvitesPaint = async function () {
        const host = document.getElementById('staffInviteRow');
        if (!host || !skh.currentUser) return;
        try {
            const snap = await skh.getDocs(skh.query(skh.collection(skh.db, 'staff_invites'),
                skh.where('shopOwnerId', '==', skh.currentUser.uid), skh.where('status', '==', 'pending'), skh.limit(50)));
            const rows = []; snap.forEach((d) => rows.push(Object.assign({ id: d.id }, d.data() || {})));
            host.innerHTML = rows.length ? rows.map((x) => '<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 10px; border:1px solid #e2e8f0; border-radius:10px; font-size:12px;">'
                + '<span><b style="letter-spacing:.08em;">' + esc(x.code) + '</b> · ' + esc(x.role) + (x.staffName ? ' · ' + esc(x.staffName) : '')
                + (x.expiresAt ? ' · inaisha ' + esc(new Date(x.expiresAt).toLocaleDateString()) : '') + '</span>'
                + '<button type="button" data-invite-id="' + esc(x.id) + '" onclick="window.skhStaffInviteRevoke && window.skhStaffInviteRevoke(this.dataset.inviteId)" style="padding:4px 8px; border:1px solid #fecaca; background:#fff; color:#b91c1c; border-radius:8px; font-size:11px; font-weight:800; cursor:pointer;">Batilisha</button></div>').join('')
                : '<small style="color:#526962;">Hakuna mwaliko unaosubiri.</small>';
        } catch (e) { host.innerHTML = '<small style="color:#526962;">Mialiko haikuweza kupakiwa sasa.</small>'; }
    };

    window.skhStaffInviteRevoke = async function (inviteId) {
        if (!inviteId) return { ok: false };
        const sure = typeof window.skhConfirm === 'function' ? await window.skhConfirm('Batilisha mwaliko huu? Kodi haitatumika tena.') : confirm('Batilisha mwaliko huu?');
        if (!sure) return { ok: false, reason: 'cancelled' };
        try { await call('staffInviteRevoke', { inviteId }); say('Mwaliko umebatilishwa.', 'success'); await window.skhStaffInvitesPaint(); return { ok: true }; }
        catch (e) { say(errText(e), 'error'); return { ok: false, message: errText(e) }; }
    };

    window.skhStaffRemove = async function (staffUid) {
        if (!staffUid) return { ok: false };
        const sure = typeof window.skhConfirm === 'function' ? await window.skhConfirm('Mwondoe mfanyakazi huyu kwenye duka? Mishahara iliyolipwa haiguswi.') : confirm('Mwondoe mfanyakazi huyu?');
        if (!sure) return { ok: false, reason: 'cancelled' };
        try {
            await call('staffRemove', { staffUid });
            say('Mfanyakazi ameondolewa kwenye duka.', 'success');
            if (window.activeDashboardTab === 'staff' && typeof window.switchDashTab === 'function') setTimeout(() => { try { window.switchDashTab('staff'); } catch (e) {} }, 60);
            return { ok: true };
        } catch (e) { say(errText(e), 'error'); return { ok: false, message: errText(e) }; }
    };

    window.skhJoinShopWithCode = async function (codeArg) {
        if (typeof skh.requireAuth === 'function' && !skh.requireAuth()) return { ok: false, reason: 'auth' };
        let code = codeArg;
        if (!code) code = typeof window.skhPrompt === 'function' ? await window.skhPrompt('Weka kodi ya mwaliko uliyopewa na mmiliki wa duka:', '') : prompt('Weka kodi ya mwaliko:');
        code = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!code) return { ok: false, reason: 'empty' };
        try {
            const r = await call('staffInviteAccept', { code });
            const text = 'Umejiunga na duka kama ' + (r.role || 'mfanyakazi') + '. Fungua "Muuzaji / Biashara" kuanza kazi.';
            if (typeof window.skhAlert === 'function') await window.skhAlert(text); else alert(text);
            try { if (skh.currentUserData) skh.currentUserData = Object.assign({}, skh.currentUserData, { shopOwnerUid: r.shopOwnerId, staffRole: r.role || null }); } catch (e) {}
            return { ok: true, shopOwnerId: r.shopOwnerId, role: r.role || null };
        } catch (e) {
            const t = errText(e);
            if (typeof window.skhAlert === 'function') await window.skhAlert(t); else alert(t);
            return { ok: false, message: t };
        }
    };
})();
