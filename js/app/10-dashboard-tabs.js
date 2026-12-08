/* ==== js/app/10-dashboard-tabs.js ==== */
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


/* ============================================================================
   [DATA INTEGRITY 2026-11-03] Wasaidizi wa uadilifu wa data
   ----------------------------------------------------------------------------
   Kanuni: kila namba inayoonyeshwa LAZIMA itokane na data halisi
   (`dashboardCachedData`: products, shop_ledger, shop_staff, purchase_orders).
   Data isipokuwa ipo → `—` au empty state yenye maelezo. Hakuna namba za kubuni.

   Hali tatu zinatenganishwa waziwazi:
     • LOADING → "Inapakia…" (skeleton ya shell)
     • EMPTY   → "Hakuna data" + sababu + kinachofuata
     • ERROR   → "Imeshindikana kupakia" + sababu
   ========================================================================== */
const SKH_NA = '—';
const skhIsNum = (v) => typeof v === 'number' && isFinite(v);

/* Snapshot (Firestore) AU array → array ya data safi. */
function skhDocs(snap) {
    const out = [];
    try {
        if (snap && typeof snap.forEach === 'function' && typeof snap.size === 'number') {
            snap.forEach(d => out.push(Object.assign({ id: d.id }, d.data() || {})));
        } else if (Array.isArray(snap)) {
            snap.forEach(x => out.push(x && x.data ? Object.assign({ id: x.id }, x.data() || {}) : x));
        }
    } catch (e) { }
    return out;
}
function skhHasDocs(snap) { return skhDocs(snap).length > 0; }

function skhMoney(v) { return skhIsNum(v) ? 'TZS ' + Math.round(v).toLocaleString('en-US') : SKH_NA; }
function skhCount(v) { return skhIsNum(v) ? Math.round(v).toLocaleString('en-US') : SKH_NA; }

/* Kadi ya KPI. `hint` huonekana chini ya thamani (mf. "Hakuna data"). */
function skhKpi(label, value, hint, tone) {
    const isNa = String(value) === SKH_NA;
    return '<div style="background:white; border:1px solid #E2E8F0; padding:15px; border-radius:14px;">'
        + '<small style="color:gray; font-size:12px; font-weight:bold;"> ' + label + '</small>'
        + '<b style="font-size:16px; color:' + (isNa ? '#94A3B8' : (tone || '#0f172a')) + '; display:block; margin-top:4px;">' + value + '</b>'
        + (hint ? '<span style="display:block; margin-top:3px; font-size:11px; color:#94A3B8; line-height:1.3;">' + hint + '</span>' : '')
        + '</div>';
}
function skhKpiGrid(cards) {
    return '<div class="bos-kpi-grid">' + cards.join('') + '</div>';
}

/* Sanduku la hali (empty / error / loading). */
function skhStateBox(kind, title, msg, action) {
    const palette = {
        empty: ['#F8FBFA', '#D5E2DE', '#18352D'],
        error: ['#FFF5F5', '#F2D7D5', '#8A2C27'],
        loading: ['#F8FBFA', '#D5E2DE', '#526962'],
        warn: ['#FFF8E6', '#F0DFAE', '#5C4A12']
    }[kind] || ['#F8FBFA', '#D5E2DE', '#18352D'];
    return '<div style="background:' + palette[0] + '; border:1px solid ' + palette[1] + '; border-radius:14px; padding:18px; color:' + palette[2] + '; text-align:center;">'
        + '<b style="display:block; font-size:13.5px; margin-bottom:4px;">' + title + '</b>'
        + '<span style="font-size:12.5px; line-height:1.45; opacity:.9;">' + msg + '</span>'
        + (action || '') + '</div>';
}

/* Sanduku la chart: data ikiwepo → canvas; isipo → maelezo (hakuna namba za kubuni). */
function skhChartCard(title, canvasId, hasData, noDataMsg, height) {
    return '<div style="background:white; border:1px solid #cbd5e1; border-radius:16px; padding:20px;">'
        + '<b style="font-size:12px; text-transform:uppercase; display:block; margin-bottom:12px;"> ' + title + '</b>'
        + (hasData
            ? '<div style="height:' + (height || 150) + 'px;"><canvas id="' + canvasId + '"></canvas></div>'
            : skhStateBox('empty', 'Hakuna data', noDataMsg || 'Hakuna rekodi zilizopakiwa kwa chart hii.'))
        + '</div>';
}

/* Ramani ya rafu/sanduku la jedwali tupu. */
function skhTableEmpty(cols, msg) {
    return '<tr><td colspan="' + cols + '" style="padding:14px 0; color:#7E9A91; font-size:12.5px; text-align:center;">' + msg + '</td></tr>';
}

try {
    window.skhDataStates = { NA: SKH_NA, docs: skhDocs, hasDocs: skhHasDocs, money: skhMoney, count: skhCount };
} catch (e) { }

window.switchDashTab = function(tabName) {
    window.activeDashboardTab = tabName;
    document.querySelectorAll('.side-menu-link').forEach(btn => btn.classList.remove('active'));
    
    const activeBtn = document.getElementById('btnTab_' + tabName);
    if(activeBtn) activeBtn.classList.add('active');

    const ws = document.getElementById('dashWorkspace');
    if (!ws) return;

    // [SELLER MANAGEMENT] Vitenzi vipya vya muuzaji (My Products, Insights, Compare)
    if (typeof window.skhRenderSellerTab === 'function') {
        try {
            if (window.skhRenderSellerTab(tabName)) {
                return;
            }
        } catch (e) {
            console.warn('[switchDashTab] skhRenderSellerTab("' + tabName + '") imeshindikana:', e && e.message);
            var safeTab = (window.skh && skh.skhEscape) ? skh.skhEscape(tabName) : String(tabName || '');
            ws.innerHTML = skhStateBox(
                'error',
                T('bos_tab_err_t', 'Hitilafu ya sehemu'),
                'Sehemu ya "' + safeTab + '" haijafunguka kwa sababu ya hitilafu ya mfumo. Jaribu tena.',
                '<div style="margin-top:10px;"><button type="button" onclick="window.switchDashTab(\'overview\')" style="background:#18A982; color:#fff; border:none; border-radius:10px; padding:9px 16px; font-weight:800; cursor:pointer;">Rudi nyumbani</button></div>'
            );
            return;
        }
    }

    // Kagua kama mtumiaji ni Dereva, mpe kurasa zake, la sivyo mpe za bosi
    try {
        if (skh.currentMode === 'driver') {
            window.renderDriverActiveTabContent();
        } else {
            window.renderActiveTabContent();
        }
    } catch (e) {
        console.warn('[switchDashTab] renderActiveTabContent for "' + tabName + '" imeshindikana:', e && e.message);
        var safeTab2 = (window.skh && skh.skhEscape) ? skh.skhEscape(tabName) : String(tabName || '');
        ws.innerHTML = skhStateBox(
            'error',
            T('bos_tab_err_t', 'Hitilafu ya sehemu'),
            'Sehemu ya "' + safeTab2 + '" haijafunguka kwa sababu ya hitilafu ya mfumo. Jaribu tena.',
            '<div style="margin-top:10px;"><button type="button" onclick="window.switchDashTab(\'overview\')" style="background:#18A982; color:#fff; border:none; border-radius:10px; padding:9px 16px; font-weight:800; cursor:pointer;">Rudi nyumbani</button></div>'
        );
    }
};

/* [REPAIR 2026-11-04] Token Center markup umoja: unatumika na dashibodi ya
   Usafirishaji (dereva) NA Business OS (mmiliki wa biashara). Markup ni ule
   ule uliokuwepo — hakuna UI iliyoongezwa au kuondolewa. */
window.skhTokenCenterHtml = function () {
    const L = (sw, en) => (typeof window.skhL === 'function' ? window.skhL(sw, en) : sw);
    const esc = s => (skh && skh.skhEscape ? skh.skhEscape(String(s == null ? '' : s)) : String(s == null ? '' : s));
    return `
            <div style="text-align:left; animation: fadeIn 0.3s ease;">
              <h3 style="color:var(--primary-dark); margin-top:0;">${esc(L('Kituo cha Tokeni za SokoPay', 'SokoPay Logistics Token Center'))}</h3>
              <p style="color:#5A7069; font-size:13px; margin-bottom:20px;">${esc(L('Dhibiti, hakiki na uwasilishe tokeni za kuchukua na kufikisha mizigo.', 'Manage, verify, and submit pickup and delivery custody tokens.'))}</p>
              <div style="background:#fffbeb; border:1.5px dashed var(--gold); padding:20px; border-radius:16px; margin-bottom:20px;">
                <b style="color:#b45309; font-size:13px; display:block; margin-bottom:8px;">${esc(L('1. Uthibitisho wa Kuchukua Mzigo · Tokeni A', '1. Pickup Verification · Token A'))}</b>
                <p style="font-size:13px; color:#475569; margin-bottom:14px;">${esc(L('Weka Tokeni A uliyopewa na muuzaji au kagua hali yake hapa:', 'Enter Token A provided by the seller or review its status below:'))}</p>
                <div id="pickupVerificationStatus" style="background:white; padding:15px; border-radius:12px; border:1px solid #cbd5e1;">
                  <span style="font-size:12.5px; display:block; color:#5A7069;">${esc(L('Hali', 'Status'))}: <b style="color:#d97706;">${esc(L('Inasubiri Kuchukuliwa', 'Waiting for Pickup'))}</b></span>
                  <span style="font-size:13px; color:#5A7069; display:block; margin-top:5px;">${esc(L('Namba ya Tokeni', 'Token Code'))}: <b style="color:var(--primary-dark);">${esc(L('Hutengenezwa kiotomatiki dereva akifika dukani', 'Auto-generated when driver arrives at store'))}</b></span>
                </div>
              </div>
              <div style="background:#f0fdf4; border:1.5px dashed var(--green); padding:20px; border-radius:16px; margin-bottom:20px;">
                <b style="color:#17604E; font-size:13px; display:block; margin-bottom:8px;">${esc(L('2. Uthibitisho wa Kufikisha Mzigo · Tokeni C', '2. Delivery Verification · Token C'))}</b>
                <p style="font-size:13px; color:#475569; margin-bottom:14px;">${esc(L('Mpokeaji au mnunuzi akikabidhi Tokeni C, iingize hapa chini kumaliza safari na kuachia malipo:', 'When the recipient hands over Token C, enter it below to complete delivery and release payment:'))}</p>
                <div style="display:flex; gap:10px; flex-wrap:wrap;">
                  <input type="text" id="tokenCenterInputDL" placeholder="${esc(L('Weka Tokeni C (mf. DL-XXXX)...', 'Enter Token C (e.g. DL-XXXX)...'))}" style="flex:2; min-width:200px; padding:14px; border-radius:12px; border:1px solid #cbd5e1; outline:none; text-align:center; font-weight:900; font-size:16px; text-transform:uppercase;">
                  <button type="button" onclick="window.verifyTokenCenterDL()" class="skh-dash-btn-primary" style="flex:1; min-width:150px; justify-content:center; padding:14px;">${esc(L('Hakiki na Achia', 'Verify & Release'))}</button>
                </div>
              </div>
            </div>`;
};

window.renderDriverActiveTabContent = async function() {
    const ws = document.getElementById('dashWorkspace');
    if(!ws || !skh.currentUser) return;
    const L = (sw, en) => (typeof window.skhL === 'function' ? window.skhL(sw, en) : sw);
    const esc = s => (skh && skh.skhEscape ? skh.skhEscape(String(s == null ? '' : s)) : String(s == null ? '' : s));
    const skel = (n) => (typeof window.skhSkeletonHtml === 'function' ? window.skhSkeletonHtml(n) : esc(L('Inapakia...', 'Loading...')));

    const tab = window.activeDashboardTab;
    const dMeta = {
        overview: ['Kituo cha Usafirishaji', 'Logistics Hub'],
        quotes: ['Maombi & Ofa', 'Incoming Quotes'],
        bookings: ['Soko la Maombi', 'Requests Marketplace'],
        trips: ['Safari Zinazoendelea', 'Active Shipments'],
        cargo: ['Kituo cha Tokeni', 'Token Center'],
        fleet: ['Hali ya Vyombo', 'Fleet Status'],
        drivers: ['Orodha ya Madereva', 'Drivers Directory'],
        tracking: ['Ufuatiliaji', 'Live Tracking'],
        finance: ['Mapato & Gharama', 'Revenue & Costs'],
        analytics: ['Takwimu za Utendaji', 'Performance Analytics']
    };
    const dTitleEl = document.getElementById('drvHubTitle');
    if (dTitleEl && dMeta[tab]) dTitleEl.textContent = L(dMeta[tab][0], dMeta[tab][1]);
    if (typeof window.skhSyncDashHash === 'function') window.skhSyncDashHash('driver', tab);

    const vehicleType = skh.currentUserData?.vehicleType || "Bodaboda";
    const plateNo = skh.currentUserData?.vehicleReg || "N/A";

    // ==========================================
    // 1.  ROW 1 - 5: THE CORE LOGISTICS DASHBOARD
    // ==========================================
    if (tab === 'overview') {
        ws.innerHTML = `
            <div style="text-align:left; animation: fadeIn 0.3s ease;">
              <div id="driverLiveBanner" style="background:#fff; border:1px solid #D5E2DE; border-radius:16px; padding:16px 18px; margin-bottom:20px; color:#18352D; box-shadow:0 3px 14px rgba(24,53,45,.06); display:flex; flex-wrap:wrap; gap:12px; align-items:center; justify-content:space-between;">
                <div style="display:flex; gap:24px; flex-wrap:wrap;">
                  <div><small style="color:#5A7069; display:block; font-size:12px; font-weight:700;">${esc(L('Safari Zangu Hai', 'My Active Trips'))}</small><b id="drvLiveActive" style="font-size:24px; color:#18352D;">—</b></div>
                  <div><small style="color:#5A7069; display:block; font-size:12px; font-weight:700;">${esc(L('Maombi Mapya Sokoni', 'Open Market Requests'))}</small><b id="drvLiveAvailable" style="font-size:24px; color:#17604E;">—</b></div>
                </div>
                <button type="button" class="skh-dash-btn-primary" onclick="window.switchDashTab('bookings')">${esc(L('Ona Maombi Mapya', 'View New Requests'))}</button>
              </div>
              <div id="driverOverviewStatsArea" style="min-height:120px;">${skel(2)}</div>
            </div>`;

        if (typeof window.skhDriverOverviewStats === 'function') window.skhDriverOverviewStats();
        if (typeof window.skhLiveDriverStats === 'function') window.skhLiveDriverStats();
        return;
    }

    else if (tab === 'quotes') {
        if (typeof window.skhRenderDriverQuotesPanel === 'function') {
            window.skhRenderDriverQuotesPanel('dashWorkspace');
        } else {
            ws.innerHTML = skel(3);
        }
        return;
    }

    // ==========================================
    // 2.  REQUESTS MARKETPLACE — SOKO LA MAOMBI YA USAFIRISHAJI
    // [REDESIGN 2026-09] Hapa ni MAOMBI WALAZI tu (bado si safari, si
    // mazungumzo, si kumbukumbu). Kanda za juu zamtenganisha kila dhana:
    // yaliyotumwa kwako · maombi sokoni · yanayoendelea · kumbukumbu.
    // ==========================================
    else if (tab === 'bookings') {
        const lmIco = (n, s) => (window.skhNavIcon ? window.skhNavIcon(n, s || 16) : '');
        ws.innerHTML = `
            <div class="lm-wrap" style="text-align:left; animation: fadeIn 0.25s ease;"> <!-- BANGO KUU --> <div class="lm-hero"> <div class="lm-hero-ico">${lmIco('truck', 25)}</div> <div class="lm-hero-txt"> <h3>Soko la Maombi ya Usafirishaji</h3> <p>Hapa kuna MAOMBI WALAZI yanayotafuta chombo/msafirishaji. Bado si safari wala makubaliano — ukikubali, ombi linahamia “Yanaendelea”.</p> </div> <div class="lm-hero-count"><b id="lmTotalCount">—</b><small>maombi<br>wazi</small></div> </div> <!-- TENGANISHO LA DHANA: kwako / sokoni / yanaendelea / kumbukumbu --> <div class="lm-quicknav"> <button type="button" class="lm-qn" onclick="if(window.skhOpenRequestInbox) window.skhOpenRequestInbox()"> <span class="lm-qn-ico">${lmIco('target', 18)}</span> <b>Yaliyotumwa Kwako</b> <small>Ofa binafsi (routing)</small> </button> <button type="button" class="lm-qn is-primary is-active" onclick="window.skhMarketGoto('bookings')"> <span class="lm-qn-ico">${lmIco('truck', 18)}</span> <b>Maombi Sokoni</b> <small>Wazi kwa vyombo</small> </button> <button type="button" class="lm-qn" onclick="window.skhMarketGoto('trips')"> <span class="lm-qn-ico">${lmIco('map', 18)}</span> <b>Yanaendelea</b> <small>Safari ulizokubali</small> </button> <button type="button" class="lm-qn" onclick="window.skhMarketGoto('fleet')"> <span class="lm-qn-ico">${lmIco('clipboard', 18)}</span> <b>Kumbukumbu</b> <small>Safari zilizokwisha</small> </button> </div> <!-- TAHADHARI YA TENGANISHO --> <div class="lm-sep-note">
                    ${lmIco('alert', 15)}
                    <span><b>Maelewano ya bei ni tofauti na ombi.</b> Majadiliano ya nauli/masharti huendeshwa kwenye <b>Gumzo</b> na kadi za ofa; rekodi rasmi ya usafirishaji (na msimbo wa kuchukulia) hutengenezwa BAADA ya makubaliano na kukubali ombi.</span> </div> <!-- VICHUPO VYA AINA YA KAZI --> <div class="lm-tabs" id="lmTabs" role="tablist"> <button type="button" class="lm-tab active" data-lm-filter="all_types" onclick="window.filterMarketplace('all_types', this)">${lmIco('briefcase', 14)} <span>Kazi Zote</span> <span class="lm-tab-n" id="lmN_all_types">—</span></button> <button type="button" class="lm-tab" data-lm-filter="Cargo" onclick="window.filterMarketplace('Cargo', this)">${lmIco('package', 14)} <span>Mizigo</span> <span class="lm-tab-n" id="lmN_Cargo">—</span></button> <button type="button" class="lm-tab" data-lm-filter="Passengers" onclick="window.filterMarketplace('Passengers', this)">${lmIco('users', 14)} <span>Watu</span> <span class="lm-tab-n" id="lmN_Passengers">—</span></button> <button type="button" class="lm-tab" data-lm-filter="Livestock" onclick="window.filterMarketplace('Livestock', this)">${lmIco('tag', 14)} <span>Mifugo/Kandarasi</span> <span class="lm-tab-n" id="lmN_Livestock">—</span></button> </div> <div id="liveBookingsList" class="lm-list"></div> </div>`;

        // Mifupa ya upakiaji — orodha ionekane mara moja (milliseconds) kabla ya data.
        const _lmList = document.getElementById('liveBookingsList');
        if (_lmList) _lmList.innerHTML = window.skhMarketSkeleton ? window.skhMarketSkeleton(4) : '';

        window.loadMarketplaceRequests('all_types');
        return;
    }

    // ==========================================
    // 3.  ACTIVE SHIPMENTS & TRIPS
    // ==========================================
    else if (tab === 'trips') {
        const lmIco2 = (n, s) => (window.skhNavIcon ? window.skhNavIcon(n, s || 16) : '');
        ws.innerHTML = `
            <div style="text-align:left; animation: fadeIn 0.3s ease;"> <!-- BANGO: utengano wa dhana --> <div class="lm-hero" style="background:#F0F7FA;"> <div class="lm-hero-ico">${lmIco2('map', 25)}</div> <div class="lm-hero-txt"> <h3>Safari Zinazoendelea</h3> <p>Hii ni REKODI RASMI za usafirishaji ulioshakubali: kuchukua mzigo -> njiani -> kufikishwa -> kuthibitishwa kupokea. Maombi mapya yapo kwenye “Soko la Maombi”, yaliyokwisha yapo “Kumbukumbu”.</p> </div> </div> <div class="lm-quicknav" style="grid-template-columns:repeat(3,1fr);"> <button type="button" class="lm-qn" onclick="window.skhMarketGoto('bookings')"> <span class="lm-qn-ico">${lmIco2('truck', 18)}</span> <b>Soko la Maombi</b><small>Maombi walazi</small> </button> <button type="button" class="lm-qn is-primary is-active"> <span class="lm-qn-ico">${lmIco2('map', 18)}</span> <b>Yanaendelea</b><small>Safari za sasa</small> </button> <button type="button" class="lm-qn" onclick="window.skhMarketGoto('fleet')"> <span class="lm-qn-ico">${lmIco2('clipboard', 18)}</span> <b>Kumbukumbu</b><small>Safari zilizokwisha</small> </button> </div> <div id="driverActiveJobsArea" class="lm-list" style="min-height:80px;"> <div class="lm-skel"><div class="lm-skel-row"><div class="lm-skel-ico"></div><div style="flex:1;"><div class="lm-skel-bar w70"></div><div class="lm-skel-bar w40"></div></div></div></div> </div> </div>`;

        window.setupDriverActiveJobsQuery();
        return;
    }

    // ==========================================
    // 4.  SOKOPAY LOGISTICS TOKEN CENTER
    // ==========================================
    else if (tab === 'cargo') {
        /* Markup ileile, sasa inatumika pia na Business OS (seller). */
        ws.innerHTML = window.skhTokenCenterHtml();
        return;
    }

    // 5. OTHER STATIC PRE-EXISTING TABS
    else if (tab === 'tracking') {
        ws.innerHTML = `
            <div style="text-align:left; animation: fadeIn 0.3s ease-out; display:flex; flex-direction:column; height:80vh; gap:12px;">
              <div class="skh-ws-toolbar">
                <div class="skh-ws-toolbar-meta">${esc(L('Fuatilia mahali gari lako au mzigo unavyosogea moja kwa moja kwenye ramani.', 'Track your vehicle or active shipment live on the map.'))}</div>
              </div>
              <div style="flex:1; width:100%; height:320px; border-radius:16px; overflow:hidden; border:1px solid #CBDCD6; position:relative;">
                <div id="liveLandedMap" style="height:100%; width:100%;"></div>
              </div>
            </div>`;

        setTimeout(() => {
            // [PERF 2026-09] Leaflet hupakuliwa kwa uvivu wakati wa kufungua ramani.
            const mapContainer = document.getElementById('liveLandedMap');
            if (!mapContainer || typeof window.skhWithLeaflet !== 'function') return;
            window.skhWithLeaflet((Leaf) => {
                if (!document.getElementById('liveLandedMap')) return;
                const liveMap = Leaf.map('liveLandedMap', { zoomControl: true }).setView([-6.7924, 39.2723], 13);
                Leaf.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}').addTo(liveMap);
                navigator.geolocation.getCurrentPosition((pos) => {
                    Leaf.marker([pos.coords.latitude, pos.coords.longitude]).addTo(liveMap).bindPopup(`<b>${esc(L('Nipo Hapa', 'My Location'))}</b><br>${esc(skh.currentUser && skh.currentUser.displayName ? skh.currentUser.displayName : L('Dereva', 'Driver'))}`).openPopup();
                    liveMap.setView([pos.coords.latitude, pos.coords.longitude], 14);
                });
            });
        }, 150);
    }


    else if (tab === 'finance') {
        ws.innerHTML = `
            <div style="text-align:left; animation: fadeIn 0.2s ease-out; display:flex; flex-direction:column; gap:14px;">
              <div class="skh-ws-toolbar">
                <div class="skh-ws-toolbar-meta">${esc(L('Rekodi matumizi halisi ya mafuta au ukarabati wa chombo chako.', 'Record actual fuel or maintenance expenses for your vehicle.'))}</div>
              </div>
              <div style="background:white; border:1px solid #E1ECE8; border-radius:16px; padding:20px; max-width:440px;">
                <b style="color:#18352D; font-size:13.5px; display:block; margin-bottom:12px;">${esc(L('Rekodi Gharama ya Safari', 'Record Trip Expense'))}</b>
                <select id="expTypeTrans" style="width:100%; padding:12px; border-radius:10px; border:1px solid #CBDCD6; background:white; margin-bottom:10px; color:#18352D;">
                  <option value="Fuel">${esc(L('Mafuta', 'Fuel'))}</option>
                  <option value="Maintenance">${esc(L('Matengenezo na Ukarabati', 'Maintenance & Repair'))}</option>
                </select>
                <input type="number" id="expAmountTrans" placeholder="${esc(L('Kiasi cha gharama (TSh)...', 'Expense amount (TSh)...'))}" style="width:100%; padding:12px; border-radius:10px; border:1px solid #CBDCD6; margin-bottom:12px; box-sizing:border-box;">
                <button type="button" class="skh-dash-btn-primary" onclick="window.skhDriverSaveExpense()" style="width:100%; justify-content:center; padding:13px;">${esc(L('Hifadhi Gharama', 'Save Expense'))}</button>
              </div>
            </div>`;
    }

    // ==========================================
    // 6.  FLEET STATUS (Hali ya Vyombo)
    // ==========================================
    else if (tab === 'fleet') {
        ws.innerHTML = `
            <div style="text-align:left; animation: fadeIn 0.2s ease-out;">
              <p style="color:#5A7069; font-size:13px; margin:0 0 16px;">${esc(L('Taarifa halisi ya chombo chako na utendaji kutoka safari zilizorekodiwa.', 'Live details of your vehicle and recorded trip performance.'))}</p>
              <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:14px;">
                <div style="background:white; border:1px solid #E1ECE8; border-radius:15px; padding:18px;">
                  <b style="font-size:12.5px; color:#18352D; display:block;">${esc(L('Chombo Chako', 'Your Vehicle'))}</b>
                  <span style="font-size:12.5px; color:#5A7069; display:block; margin-top:6px;">${esc(L('Aina', 'Type'))}: <b style="color:#18352D;">${esc(vehicleType)}</b></span>
                  <span style="font-size:12.5px; color:#5A7069; display:block; margin-top:4px;">${esc(L('Namba', 'Plate'))}: <b style="color:#18352D;">${esc(plateNo)}</b></span>
                </div>
                <div style="background:white; border:1px solid #E1ECE8; border-radius:15px; padding:18px;">
                  <b style="font-size:12.5px; color:#18352D; display:block;">${esc(L('Safari Zilizokamilika', 'Completed Trips'))}</b>
                  <span id="drvFleetCompleted" style="font-size:22px; color:#18A982; font-weight:900; display:block; margin-top:6px;">—</span>
                  <span style="font-size:12.5px; color:#5A7069; display:block; margin-top:2px;">${esc(L('Jumla ya safari zilizokamilika.', 'Total completed deliveries.'))}</span>
                </div>
                <div style="background:white; border:1px solid #E1ECE8; border-radius:15px; padding:18px;">
                  <b style="font-size:12.5px; color:#18352D; display:block;">${esc(L('Mapato ya Leo', 'Today’s Earnings'))}</b>
                  <span id="drvFleetEarnings" style="font-size:22px; color:#17604E; font-weight:900; display:block; margin-top:6px;">—</span>
                  <span style="font-size:12.5px; color:#5A7069; display:block; margin-top:2px;">${esc(L('Kutoka safari za leo.', 'From trips completed today.'))}</span>
                </div>
              </div>
              <div style="margin-top:22px;">
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
                  <span style="color:var(--primary-dark);">${(window.skhNavIcon ? window.skhNavIcon('clipboard', 18) : '')}</span>
                  <h3 style="color:var(--primary-dark); margin:0; font-size:14.5px;">${esc(L('Kumbukumbu ya Usafirishaji', 'Transport Log'))}</h3>
                </div>
                <p style="color:#5A7069; font-size:13px; margin:0 0 12px;">${esc(L('Rekodi rasmi za safari zilizokamilika. Bonyeza rekodi kuona maelezo.', 'Official records of completed trips. Click any record for details.'))}</p>
                <div id="driverTripHistoryArea" class="lm-list" data-drc-bulk-scope>${skel(2)}</div>
              </div>
            </div>`;

        if (typeof window.skhDriverFleetStats === 'function') window.skhDriverFleetStats();
        if (typeof window.skhRenderTripHistory === 'function') window.skhRenderTripHistory();
    }

    // ==========================================
    // 7.  DRIVERS DIRECTORY (Orodha ya Madereva)
    // ==========================================
    else if (tab === 'drivers') {
        ws.innerHTML = `
            <div style="text-align:left; animation: fadeIn 0.2s ease-out; display:flex; flex-direction:column; gap:14px;">
              <div class="skh-ws-toolbar">
                <div class="skh-ws-toolbar-meta">${esc(L('Orodha halisi ya wasafirishaji waliosajiliwa kwenye SokoHai.', 'Verified drivers and carriers registered on SokoHai.'))}</div>
              </div>
              <div id="driverDirectoryArea" style="display:flex; flex-direction:column; gap:12px;">${skel(3)}</div>
            </div>`;
        window.loadDriverDirectoryList();
    }

    // ==========================================
    // 8.  PERFORMANCE ANALYTICS (Takwimu za Utendaji)
    // ==========================================
    else if (tab === 'analytics') {
        ws.innerHTML = `
            <div style="text-align:left; animation: fadeIn 0.2s ease-out;"> <h3 style="color:var(--primary-dark); margin-top:0;"> PERFORMANCE ANALYTICS — TAKWIMU ZA UTENDAJI</h3> <p style="color:gray; font-size:12px; margin-bottom:20px;">Takwimu halisi za safari zako kulingana na rekodi za SokoHai.</p> <div id="driverAnalyticsArea" style="min-height:120px;">${T('dt_loading', 'Inapakia takwimu...')}</div> </div>`;
        if (typeof window.skhDriverAnalytics === 'function') window.skhDriverAnalytics();
    }
};

window.loadDriverDirectoryList = function() {
    const area = document.getElementById('driverDirectoryArea');
    if(!area) return;
    // Data HALISI kutoka Firestore (collection: drivers). Hakuna majina ya kudhaniwa.
    try {
        const q = skh.query(skh.collection(skh.db, "drivers"), skh.limit(60));
        skh.getDocs(q).then(function(snap) {
            const items = [];
            if (snap && snap.forEach) snap.forEach(function(d) {
                const dr = d.data() || {};
                // Chuja: mwenyewe asionekane kwenye directory yake mwenyewe.
                if (dr.userId && dr.userId === (skh.currentUser && skh.currentUser.uid)) return;
                items.push({
                    name: dr.driverName || dr.name || dr.fullName || 'Msafirishaji',
                    vehicle: dr.vehicleType || dr.vehicle || 'Chombo',
                    plate: dr.vehicleReg || dr.plateNo || dr.plate || '—',
                    rating: (dr.rating != null) ? Number(dr.rating) : null,
                    region: dr.region || dr.route || dr.baseLocation || '',
                    userId: dr.userId || null
                });
            });
            if (!items.length) {
                area.innerHTML = '<p style="text-align:center; color:#64748b; font-size:12px; padding:20px;">' + T('dt_no_drivers', 'Bado hakuna wasafirishaji waliosajiliwa.') + '</p>';
                return;
            }
            area.innerHTML = items.map(function(d) {
                const name = skh.skhEscape(d.name);
                const meta = skh.skhEscape(d.vehicle + (d.plate !== '—' ? ' · ' + d.plate : '') + (d.region ? ' · ' + d.region : ''));
                const rating = (d.rating != null) ? '<b style="color:var(--gold); font-size:12px;"> ' + skh.skhEscape(String(d.rating)) + '</b>' : '';
                const action = d.userId
                    ? '<button onclick="window.openChatWithUser(\'' + skh.skhJsEsc(d.userId) + '\', \'' + skh.skhJsEsc(d.name) + '\')" style="margin-top:8px; padding:6px 12px; background:var(--green); color:white; border:none; border-radius:8px; font-weight:bold; font-size:13px; cursor:pointer;">WASILIANA</button>'
                    : '';
                return '<div style="background:white; border:1px solid #e2e8f0; padding:15px; border-radius:14px; display:flex; justify-content:space-between; align-items:center;">'
                    + '<div><b style="font-size:13px; color:#0f172a; display:block;">' + name + '</b>'
                    + '<small style="color:#64748b;">' + meta + '</small></div>'
                    + '<div style="text-align:right;">' + rating + action + '</div></div>';
            }).join('');
        }).catch(function() {
            area.innerHTML = '<p style="text-align:center; color:#64748b; font-size:12px; padding:20px;">' + T('dt_dir_fail', 'Imeshindwa kupakia orodha ya madereva.') + '</p>';
        });
    } catch (e) {
        area.innerHTML = '<p style="text-align:center; color:#64748b; font-size:12px; padding:20px;">' + T('dt_dir_fail', 'Imeshindwa kupakia orodha ya madereva.') + '</p>';
    }
};

function skhEsc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }

/* ============================================================================
   [REPAIR 2026-11-04] TRANSPORT-LINKED TABS kwenye Business OS (seller)
   ----------------------------------------------------------------------------
   TABS hizi zilikuwa kwenye sidebar lakini `renderActiveTabContent` hakuwa na
   branch yao: iliruka kimya, workspace ikabaki na maudhui ya tab ILIYOPITA.
   Hivyo "Kituo cha Tokeni" ilionyesha Stoo, "Maombi ya Usafirishaji" ilionyesha
   Stoo, n.k. (maudhui ya zamani chini ya jina jipya).

   Sasa:
     • `cargo`  → Token Center HALISI (window.skhTokenCenterHtml — markup uleule
                  unaotumika kwenye dashibodi ya Usafirishaji).
     • nyingine → daraja la ukweli: jina la moduli, maelezo, na njia ya kweli ya
                  kufungua mfumo wa Usafirishaji. HAKUNA data ya kubuni.
   ========================================================================== */
/* Jina la kichwa = jina HALISI la kipengele kwenye sidebar (chanzo kimoja:
   shared/business-os-nav-model.mjs), ili kichwa kilingane na alichokibonyeza
   mtumiaji. Fallback: funguo ya i18n. */
function skhNavLabel(tab, fallback) {
    try {
        var model = (window.skhBOS && window.skhBOS.navModel) || [];
        for (var i = 0; i < model.length; i++) {
            var g = model[i] || {};
            var lists = [g.items || []];
            (g.subgroups || []).forEach(function (sg) { lists.push(sg.items || []); });
            for (var l = 0; l < lists.length; l++) {
                for (var j = 0; j < lists[l].length; j++) {
                    var it = lists[l][j];
                    if (it && it.tab === tab && it.label) return it.label;
                }
            }
        }
    } catch (e) { }
    return fallback;
}

/* Taarifa ya utegemezi kwa Token Center inayoonekana kwenye Business OS.
   HAIZUII kitufe chochote — inaeleza tokeni zinahusiana na safari zipi. */
window.skhTokenCenterNoticeHtml = function () {
    return ''
        + '<div class="bos-token-notice">'
        + '  <div class="bos-token-notice-ico">' + (window.skhNavIcon ? window.skhNavIcon('key', 18) : '') + '</div>'
        + '  <div class="bos-token-notice-txt">'
        + '    <b>' + T('bos_tc_notice_t', 'Logistics tokens belong to transport trips') + '</b>'
        + '    <span>' + T('bos_tc_notice_d', 'Token A (pickup) is generated when the driver arrives at your store and Token C (delivery) is verified on the specific trip. On a business account, verification applies only to trips linked to your transport account — no code or balance is invented here.') + '</span>'
        + '  </div>'
        + '  <button type="button" class="bos-btn is-ghost" onclick="if(window.openModeMenu) window.openModeMenu();">'
        + T('bos_tr_open', 'Open Transport System') + '</button>'
        + '</div>';
};

window.skhTransportBridgeHtml = function (tab) {
    /* MAP: [jina, maelezo] — funguo za i18n (32-i18n.js), default ni Kiingereza
       kama kanuni ya faili hii; Kiswahili kinatoka kwenye kamusi. */
    var MAP = {
        bookings:  { t: T('bos_tr_bookings', 'Transport Requests'), d: T('bos_tr_bookings_d', 'New transport requests offered on the market to drivers and agents.') },
        trips:     { t: T('bos_tr_trips', 'Active Trips'), d: T('bos_tr_trips_d', 'Accepted trips: pickup, in transit, delivered and verified.') },
        tracking:  { t: T('bos_tr_tracking', 'Live Tracking'), d: T('bos_tr_tracking_d', 'Live map tracking of the vehicle or cargo while a trip is running.') },
        drivers:   { t: T('bos_tr_drivers', 'Drivers & Agents'), d: T('bos_tr_drivers_d', 'List of drivers, agents and their transport vehicles.') },
        fleet:     { t: T('bos_tr_fleet', 'Fleet Status'), d: T('bos_tr_fleet_d', 'Vehicles that are ready, working or under repair.') },
        finance:   { t: T('bos_tr_finance', 'Trip Costs'), d: T('bos_tr_finance_d', 'Fuel, repairs and other trip costs.') },
        analytics: { t: T('bos_tr_analytics', 'Transport Analytics'), d: T('bos_tr_analytics_d', 'Transport performance: trips, revenue and efficiency.') }
    };
    var m = MAP[tab] || { t: tab, d: '' };
    m.t = skhNavLabel(tab, m.t);
    return ''
        + '<div class="bos-transport-bridge">'
        + '  <div class="bos-ov-head">'
        + '    <div>'
        + '      <h2>' + skhEsc(m.t) + '</h2>'
        + '      <p>' + T('bos_tr_subsys', 'Transport System module') + '</p>'
        + '    </div>'
        + '    <span class="bos-tag">' + T('bos_tr_tag', 'Separate system') + '</span>'
        + '  </div>'
        + '  <div class="bos-panel">'
        + '    <div class="bos-panel-body">'
        + '      <p class="bos-tr-lead">' + skhEsc(m.d) + '</p>'
        + '      <p class="bos-tr-note">' + T('bos_tr_dep',
            'Safari, mizigo, madereva na tokens zinahifadhiwa kwenye <b>Mfumo wa Usafiri</b>, ambao ni tofauti na akaunti ya biashara. Akaunti hii ya biashara haina rekodi za usafiri zilizounganishwa, kwa hiyo hakuna takwimu zinazobuniwa hapa.') + '</p>'
        + '      <div class="bos-tr-actions">'
        + '        <button type="button" class="bos-btn" onclick="if(window.openModeMenu) window.openModeMenu();">'
                   + T('bos_tr_open', 'Open Transport System') + '</button>'
        + '        <button type="button" class="bos-btn is-ghost" onclick="window.switchDashTab(\'overview\')">'
                   + T('bos_back_home', 'Back to Main Dashboard') + '</button>'
        + '      </div>'
        + '    </div>'
        + '  </div>'
        + '</div>';
};

/* Fallback: tab isiyo na renderer — USIONYESHE maudhui ya tab iliyopita. */
window.skhTabNotFoundHtml = function (tab) {
    return skhStateBox(
        'empty',
        T('bos_tab_missing_t', 'This section is not built yet'),
        T('bos_tab_missing_d', 'The "{t}" module has no renderer yet. No previous content is shown to avoid confusion.', { t: String(tab || '') }),
        '<div style="margin-top:10px;"><button type="button" class="bos-btn" onclick="window.switchDashTab(\'overview\')">'
        + T('bos_back_home', 'Back to Main Dashboard') + '</button></div>'
    );
};

window.renderActiveTabContent = function() {
    const ws = document.getElementById('dashWorkspace');
    if (!ws) return;

    /* [DATA INTEGRITY 2026-11-03] Hali tatu zinatenganishwa:
       loading (skeleton ya shell) · empty (kila ukurasa) · error (hapa). */
    const skhTabNeedsCache = ['product_analytics', 'inventory', 'expenses', 'staff'].indexOf(window.activeDashboardTab) !== -1;
    if (!window.dashboardCachedData && skhTabNeedsCache) {
        ws.innerHTML = skhStateBox(
            'error',
            'Data ya dashibodi haijapakiwa',
            'Dashibodi bado haijapakia data kutoka Firestore. Hii si “hakuna data” — ni hitilafu au kupakia kusijakamilika.',
            '<div style="margin-top:10px;"><button type="button" onclick="window.loadAndRenderDashboard()" '
            + 'style="background:#18A982; color:#fff; border:none; border-radius:10px; padding:9px 16px; font-weight:800; cursor:pointer;">Jaribu tena</button></div>'
        );
        return;
    }

    const data = window.dashboardCachedData || {};
    const tab = window.activeDashboardTab;

    // ==========================================
    // 1.  OVERVIEW - EXECUTIVE TOWER (Renders Real Dashboard Indicators)
    // ==========================================
    if (tab === 'overview') {
        // [BUSINESS OS 1A] Dashboard overview kutoka vyanzo rasmi (posReports/sales).
        // Renderer ya awali IMEHIFADHIWA chini kama fallback — hakuna kitu kilichoondolewa.
        if (window.skhBusinessOverview && typeof window.skhBusinessOverview.render === 'function') {
            try { window.skhBusinessOverview.render(ws); return; }
            catch (e) { console.warn('[BOS] overview imeshindikana, tunatumia ya awali:', e && e.message); }
        }
        const L = (sw, en) => (typeof window.skhL === 'function' ? window.skhL(sw, en) : sw);
        const esc = s => (skh && skh.skhEscape ? skh.skhEscape(String(s == null ? '' : s)) : String(s == null ? '' : s));
        const locale = (typeof window.skhIsEn === 'function' && window.skhIsEn()) ? 'en-US' : 'sw-TZ';
        ws.innerHTML = `
        <div style="text-align: left; animation: fadeIn 0.3s ease-out;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap:wrap; gap:10px;">
            <div>
              <h2 style="margin: 0; font-size: 19px; font-weight: 800; color: #18352D;">${esc(L('Muhtasari wa Biashara', 'Business Overview'))}</h2>
              <p style="margin: 4px 0 0; color: #5A7069; font-size: 13px;">${esc(L('Mauzo, uhasibu na usafirishaji kwa muda halisi.', 'Real-time sales, accounting, and fulfillment overview.'))}</p>
            </div>
            <div style="background: white; padding: 8px 15px; border-radius: 12px; border: 1px solid #E1ECE8; font-size:12.5px; font-weight: 700; color: #3D564E;">
              ${new Date().toLocaleDateString(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            </div>
          </div>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 25px;">
            <div style="background: white; border: 1px solid #E1ECE8; padding: 15px; border-radius: 16px;">
              <small style="color: #5A7069; font-size:12px; font-weight: 700;">${esc(L('Jumla ya Mauzo', 'Total Sales'))}</small>
              <b style="font-size: 18px; color: #18352D; display: block; margin: 4px 0;">TSh ${Number(data.totalSales || 0).toLocaleString()}</b>
              <small style="color: #5A7069;">${esc(L('Kutoka daftari lako', 'From your ledger'))}</small>
              <div style="height: 45px; margin-top: 10px;"><canvas id="sparklineSales"></canvas></div>
            </div>
            <div style="background: white; border: 1px solid #E1ECE8; padding: 15px; border-radius: 16px;">
              <small style="color: #5A7069; font-size:12px; font-weight: 700;">${esc(L('Jumla ya Faida', 'Total Profit'))}</small>
              <b style="font-size: 18px; color: #17604E; display: block; margin: 4px 0;">TSh ${Number(data.totalProfit || 0).toLocaleString()}</b>
              <small style="color: #5A7069;">${esc(L('Kutoka daftari lako', 'From your ledger'))}</small>
              <div style="height: 45px; margin-top: 10px;"><canvas id="sparklineProfit"></canvas></div>
            </div>
            <div style="background: white; border: 1px solid #E1ECE8; padding: 15px; border-radius: 16px;">
              <small style="color: #5A7069; font-size:12px; font-weight: 700;">${esc(L('Jumla ya Oda', 'Total Orders'))}</small>
              <b style="font-size: 18px; color: #18352D; display: block; margin: 4px 0;">${Number(data.totalOrders || 0).toLocaleString()}</b>
              <small style="color: #5A7069;">${esc(L('Oda zilizorekodiwa', 'Recorded orders'))}</small>
              <div style="height: 45px; margin-top: 10px;"><canvas id="sparklineOrders"></canvas></div>
            </div>
            <div style="background: white; border: 1px solid #E1ECE8; padding: 15px; border-radius: 16px;">
              <small style="color: #5A7069; font-size:12px; font-weight: 700;">${esc(L('Madeni Yanayosubiri', 'Outstanding Debt'))}</small>
              <b style="font-size: 18px; color: #B43E3B; display: block; margin: 4px 0;">TSh ${Number(data.activeDebts || 0).toLocaleString()}</b>
              <small style="color: #5A7069;">${esc(L('Bado hayajalipwa', 'Pending balance'))}</small>
              <div style="height: 45px; margin-top: 10px;"><canvas id="sparklineDebts"></canvas></div>
            </div>
            <div style="background: white; border: 1px solid #E1ECE8; padding: 15px; border-radius: 16px;">
              <small style="color: #5A7069; font-size:12px; font-weight: 700;">${esc(L('Jumla ya Wateja', 'Total Customers'))}</small>
              <b style="font-size: 18px; color: #17604E; display: block; margin: 4px 0;">${Number(data.totalCustomersCount || 0).toLocaleString()}</b>
              <small style="color: #5A7069;">${esc(L('Kutoka daftari lako', 'From your ledger'))}</small>
              <div style="height: 45px; margin-top: 10px;"><canvas id="sparklineCustomers"></canvas></div>
            </div>
            <div style="background: white; border: 1px solid #E1ECE8; padding: 15px; border-radius: 16px;">
              <small style="color: #5A7069; font-size:12px; font-weight: 700;">${esc(L('Wafuasi', 'Followers'))}</small>
              <b id="kpiFollowersTotal" style="font-size: 18px; color: #18A982; display: block; margin: 4px 0;">…</b>
              <small style="color: #17604E; font-weight: 700;"><span id="kpiFollowersNew">+0</span> ${esc(L('wiki hii', 'this week'))}</small>
              <div style="margin-top: 8px; font-size:12px; color: #5A7069; line-height: 1.6;">
                ${esc(L('Walio hai', 'Active'))}: <b id="kpiFollowersActive">0</b> · ${esc(L('Waliokamilisha manunuzi', 'Conversion'))}: <b id="kpiFollowersConversion">0%</b><br>
                ${esc(L('Wanaorudia', 'Repeat buyers'))}: <b id="kpiFollowersRepeat">0</b>
              </div>
            </div>
          </div>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 15px; margin-bottom: 25px;">
            <div style="background: white; border: 1px solid #E1ECE8; border-radius: 18px; padding: 20px; box-sizing: border-box;">
              <b style="font-size: 13px; color: #18352D;">${esc(L('Mwenendo wa Mauzo', 'Sales Overview'))}</b>
              <div style="height: 180px; position: relative; margin-top: 15px;"><canvas id="adaptiveShopChart"></canvas></div>
            </div>
            <div style="background: white; border: 1px solid #E1ECE8; border-radius: 18px; padding: 20px; box-sizing: border-box; display: flex; flex-direction: column; justify-content: space-between;">
              <b style="font-size: 13px; color: #18352D; margin-bottom: 10px; display: block;">${esc(L('Mauzo kwa Kategoria', 'Sales by Category'))}</b>
              <div style="height: 140px; position: relative;"><canvas id="salesCategoryChart"></canvas></div>
            </div>
          </div>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 15px;">
            <div style="background: white; border: 1px solid #E1ECE8; border-radius: 18px; padding: 20px;">
              <b style="font-size: 12.5px; color: #18352D; margin-bottom: 12px; display: block;">${esc(L('Bidhaa Zinazouzwa Zaidi', 'Top Selling Products'))}</b>
              <table class="ct-table"><thead><tr><th>${esc(L('Bidhaa', 'Product'))}</th><th>${esc(L('Idadi', 'Sold'))}</th><th>${esc(L('Mapato', 'Revenue'))}</th></tr></thead><tbody id="topSellingProductsTableBody"></tbody></table>
            </div>
            <div style="background: white; border: 1px solid #E1ECE8; border-radius: 18px; padding: 20px;">
              <b style="font-size: 12.5px; color: #18352D; margin-bottom: 12px; display: block;">${esc(L('Wateja Wakuu', 'Top Customers'))}</b>
              <table class="ct-table"><thead><tr><th>${esc(L('Mteja', 'Customer'))}</th><th>${esc(L('Oda', 'Orders'))}</th><th>${esc(L('Jumla', 'Total Spent'))}</th></tr></thead><tbody id="topCustomersTableBody"></tbody></table>
            </div>
            <div style="background: white; border: 1px solid #E1ECE8; border-radius: 18px; padding: 20px;">
              <b style="font-size: 12.5px; color: #18352D; margin-bottom: 12px; display: block;">${esc(L('Madeni Yanayosubiri', 'Outstanding Debts'))}</b>
              <table class="ct-table"><thead><tr><th>${esc(L('Jina la Mteja', 'Customer Name'))}</th><th>${esc(L('Kiasi', 'Amount'))}</th><th>${esc(L('Hatua', 'Action'))}</th></tr></thead><tbody id="outstandingDebtsTableBody"></tbody></table>
            </div>
          </div>
        </div>`;
        
        setTimeout(() => {
            if (!window.dashboardCachedData) return;   /* fallback isiyo na data: usichore charts za kubuni */
            window.initControlTowerCharts(data);
            window.populateControlTowerTables(data.prodSnap, data.ledgerSnap);
            if (typeof window.skhPopulateSellerFollowerKpi === 'function') window.skhPopulateSellerFollowerKpi();
        }, 100);
        return;
    }

    // ==========================================
    // 2.  DETAILED PRODUCT ANALYTICS MODULE (15 Rows)
    // ==========================================
    if (tab === 'product_analytics') {
        /* [DATA INTEGRITY 2026-11-03] Namba zote kutoka `products` halisi.
           KPI zote zimehifadhiwa; zisizo na chanzo zinaonyesha `—` + sababu. */
        const prods = skhDocs(data.prodSnap);
        const hasAny = prods.length > 0;
        const num = (v) => parseFloat(v) || 0;
        const outStock = prods.filter(p => num(p.stock) <= 0);
        const lowStock = prods.filter(p => { const s = num(p.stock); const l = parseInt(p.lowStockAlert, 10) || 5; return s > 0 && s <= l; });
        const hasPubField = prods.some(p => p.status != null || p.publicationStatus != null);
        const isDraft = p => String(p.status || p.publicationStatus || '').toLowerCase() === 'draft';
        const isActive = p => { const s = String(p.status || p.publicationStatus || '').toLowerCase(); return s === 'active' || s === 'published'; };
        const invValue = hasAny ? prods.reduce((t, p) => t + num(p.stock) * num(p.price), 0) : null;
        const noImage = prods.filter(p => !p.imageUrl && !p.image && !(Array.isArray(p.images) && p.images.length));
        const noDesc = prods.filter(p => !String(p.description || '').trim());
        const label = p => String(p.title || p.name || 'Bidhaa').slice(0, 60);

        const insights = [];
        if (outStock.length) insights.push(['#ef4444', 'Bidhaa zimeisha stoo (' + outStock.length + '): ' + outStock.slice(0, 4).map(label).join(', ') + (outStock.length > 4 ? ' +' + (outStock.length - 4) : '')]);
        if (lowStock.length) insights.push(['#f59e0b', 'Bidhaa zinakaribia kuisha (' + lowStock.length + '): ' + lowStock.slice(0, 4).map(label).join(', ') + (lowStock.length > 4 ? ' +' + (lowStock.length - 4) : '')]);
        if (noImage.length) insights.push(['#4D91AA', 'Bidhaa hazina picha (' + noImage.length + '): ' + noImage.slice(0, 4).map(label).join(', ') + (noImage.length > 4 ? ' +' + (noImage.length - 4) : '')]);
        if (noDesc.length) insights.push(['#4D91AA', 'Bidhaa hazina maelezo (' + noDesc.length + '): ' + noDesc.slice(0, 4).map(label).join(', ') + (noDesc.length > 4 ? ' +' + (noDesc.length - 4) : '')]);

        const kpiCards = [
            skhKpi(T('an_total_products', 'BIDHAA ZOTE'), hasAny ? skhCount(prods.length) : SKH_NA),
            /* [STAGE B] Lebo = hali ya UCHAPISHAJI pekee; haisemi upatikanaji wa stoo.
               Hesabu haijabadilishwa (bado `isActive`), stoo inaonekana kwenye kadi zake. */
            skhKpi(T('an_active_products', 'BIDHAA ZILIZOCHAPISHWA'), hasPubField ? skhCount(prods.filter(isActive).length) : SKH_NA, hasPubField ? 'Hali ya uchapishaji · haihakikishi stoo (stoo inaonekana kwenye kadi za Stoo)' : 'Sehemu ya hali haijawekwa kwenye bidhaa'),
            skhKpi(T('an_draft_products', 'BIDHAA ZA RASIMU'), hasPubField ? skhCount(prods.filter(isDraft).length) : SKH_NA, hasPubField ? '' : 'Sehemu ya hali haijawekwa kwenye bidhaa'),
            skhKpi(T('an_out_of_stock', 'IMESHA STOO'), hasAny ? skhCount(outStock.length) : SKH_NA, '', '#ef4444'),
            skhKpi(T('an_low_stock', 'STOO CHINI'), hasAny ? skhCount(lowStock.length) : SKH_NA, '', '#f59e0b'),
            skhKpi(T('an_top_selling', 'BIDHAA INAYOONGOZA KWA MAUZO'), SKH_NA, 'Chanzo: ripoti za mauzo (posReports) — hazipakiwi kwenye ukurasa huu'),
            skhKpi(T('an_inventory_value', 'THAMANI YA STOO'), invValue != null ? skhMoney(invValue) : SKH_NA, 'Stoo × bei ya mauzo', '#0284c7'),
            skhKpi(T('an_product_growth', 'UKUAJI WA BIDHAA'), SKH_NA, 'Inahitaji historia ya vipindi (haipo)')
        ];

        ws.innerHTML = `
        <div style="animation: fadeIn 0.3s ease; display: flex; flex-direction: column; gap: 20px; text-align:left;">
            <h2 style="margin:0; font-size:20px; color:#0f172a; font-weight:800;"> ${T('pa_title', 'Uchambuzi wa Bidhaa')}</h2>
            <p style="margin:0; color:#64748b; font-size:12px; margin-top:-15px;">Uchambuzi wa bidhaa zako kutoka data halisi (products). Sehemu zisizo na chanzo zinaonyesha ${SKH_NA}.</p>
            ${skhKpiGrid(kpiCards)}

            <div class="bos-grid-2">
                ${skhChartCard(T('an_chart_categories', 'Kategoria za Bidhaa'), 'chart_pCategories', hasAny && prods.some(p => p.category), 'Hakuna bidhaa zenye kategoria zilizopakiwa.')}
                ${skhChartCard(T('an_chart_health', 'Hali ya Stoo'), 'chart_pHealth', hasAny, 'Hakuna bidhaa zilizopakiwa.')}
            </div>
            <div class="bos-grid-2">
                ${skhChartCard(T('an_chart_revenue', 'Mapato kwa Bidhaa'), 'chart_pProfit', false, 'Inahitaji ripoti za mauzo (posReports) — hazipakiwi hapa.')}
                ${skhChartCard(T('an_chart_demand', 'Mwenendo wa Mahitaji'), 'chart_pDemand', false, 'Inahitaji historia ya mauzo kwa kipindi (haipo kwenye ukurasa huu).')}
            </div>
            <div class="bos-grid-2">
                ${skhChartCard(T('an_chart_returns', 'Marejesho'), 'chart_pReturns', false, 'Inahitaji rekodi za marejesho ya bidhaa — hazipakiwi hapa.')}
                ${skhChartCard(T('an_chart_conversion', 'Kiwango cha Ubadilishaji'), 'chart_pConversion', false, 'Inahitaji data ya wageni/wanaoangalia — haipo.')}
            </div>

            <div style="background:white; border:1px solid #cbd5e1; border-radius:16px; padding:20px;">
                <b style="font-size:12px; text-transform:uppercase; display:block; margin-bottom:12px;"> Maoni ya Bidhaa (kutoka data halisi)</b>
                ${insights.length
                    ? insights.map(([tone, text]) => '<div style="background:#F8FBFA; padding:10px; border-radius:10px; border-left:4px solid ' + tone + '; margin-bottom:8px; font-size:12.5px; color:#18352D;">' + text + '</div>').join('')
                    : skhStateBox('empty', 'Hakuna maoni', hasAny ? 'Bidhaa zote zina stoo ya kutosha, picha na maelezo.' : 'Hakuna bidhaa zilizopakiwa, kwa hiyo hakuna maoni.')}
            </div>
        </div>`;

        setTimeout(() => {
            if (typeof window.initProductAnalyticsCharts === 'function') {
                try { window.initProductAnalyticsCharts(data); } catch (e) { console.warn('[BOS] product analytics charts:', e && e.message); }
            }
        }, 100);
        return;
    }

    // ==========================================
    // 3.  INVENTORY & STOCK - THE COMPLETE LIFE-CYCLE (With conversion & warehouse valuation)
    // ==========================================
    if (tab === 'inventory') {
        /* [DATA INTEGRITY 2026-11-03] Stoo: namba zote kutoka `products` halisi
           (+ `purchase_orders` kwa risiti zinazosubiri). Charts zisizo na chanzo
           zinaonyesha "Hakuna data" — hakuna mfululizo wa kubuni. */
        const prods = skhDocs(data.prodSnap);
        const hasAny = prods.length > 0;
        const num = (v) => parseFloat(v) || 0;

        let totalCostValue = 0;
        let totalSellingValue = 0;
        let totalUnits = 0;
        const reorderList = [];
        const stockItemsRows = [];
        const warehouseMap = {};
        let damagedQty = 0, expiredQty = 0, lostQty = 0;
        let hasDamageData = false;

        prods.forEach(p => {
            const stock = num(p.stock);
            const buyPrice = num(p.buyPrice);
            const sellPrice = num(p.price);
            const reorderLevel = parseInt(p.lowStockAlert, 10) || 5;

            totalUnits += stock;
            totalCostValue += stock * buyPrice;
            totalSellingValue += stock * sellPrice;

            if (stock <= reorderLevel) {
                reorderList.push({ title: p.title || p.name || 'Bidhaa', currentStock: stock, reorderLevel, suggestedQty: Math.max(0, (reorderLevel * 4) - stock) });
            }

            let multiUnitText = `${skhCount(stock)} ${p.baseUnit || 'Pcs'}`;
            if (p.hasBulkPackaging && num(p.conversionRatio) > 1) {
                const bulkCount = Math.floor(stock / num(p.conversionRatio));
                const remainingUnits = stock % num(p.conversionRatio);
                multiUnitText = `<b>${bulkCount} ${p.bulkUnit || 'Boxes'}</b> (${remainingUnits} ${p.baseUnit || 'Pcs'})`;
            }
            const isLow = stock <= reorderLevel;
            stockItemsRows.push(`
                <tr style="border-bottom:1px solid #f1f5f9; font-size:12px; text-align:left;">
                    <td style="padding:10px 0; font-weight:bold;"> ${p.title || p.name || 'Bidhaa'}</td>
                    <td style="color:#475569;">${p.barcode || SKH_NA}</td>
                    <td>${multiUnitText}</td>
                    <td>${p.baseUnit || 'Pcs'}</td>
                    <td><span style="background:${stock <= 0 ? '#fee2e2' : (isLow ? '#fef3c7' : '#dcfce7')}; color:${stock <= 0 ? '#ef4444' : (isLow ? '#b45309' : '#16a34a')}; padding:2px 8px; border-radius:6px; font-size:12.5px; font-weight:bold;">
                        ${stock <= 0 ? 'OUT OF STOCK' : (isLow ? 'LOW STOCK' : 'HEALTHY')}
                    </span></td>
                </tr>`);

            const wh = String(p.warehouse || p.branchName || p.branch || p.location || '').trim();
            if (wh) warehouseMap[wh] = (warehouseMap[wh] || 0) + (stock * sellPrice);

            const dq = num(p.damagedQty), eq = num(p.expiredQty), lq = num(p.lostQty);
            if (dq || eq || lq) { hasDamageData = true; damagedQty += dq; expiredQty += eq; lostQty += lq; }
        });

        const outCount = prods.filter(p => num(p.stock) <= 0).length;
        const lowCount = reorderList.filter(r => r.currentStock > 0).length;
        const warehouseNames = Object.keys(warehouseMap);

        /* Risiti zinazosubiri: kutoka `purchase_orders` (status pending) */
        const L = (sw, en) => (typeof window.skhL === 'function' ? window.skhL(sw, en) : sw);
        const pos = skhDocs(data.poSnap);
        const pendingReceipts = pos.length ? pos.filter(po => String(po.status || 'pending') === 'pending').length : null;

        const kpiCards = [
            skhKpi(L('JUMLA YA BIDHAA', 'TOTAL SKUs'), hasAny ? skhCount(prods.length) : SKH_NA, hasAny ? '' : L('Hakuna bidhaa zilizopakiwa', 'No products loaded')),
            skhKpi(L('JUMLA YA VIPANDE', 'TOTAL STOCK UNITS'), hasAny ? skhCount(totalUnits) : SKH_NA, '', '#10b981'),
            skhKpi(L('THAMANI YA STOO (GHARAMA)', 'INVENTORY VALUE (COST)'), hasAny ? skhMoney(totalCostValue) : SKH_NA, L('Stoo × bei ya kununua', 'Stock × unit cost'), '#0284c7'),
            skhKpi(L('STOO CHINI', 'LOW STOCK'), hasAny ? skhCount(lowCount) : SKH_NA, '', '#f59e0b'),
            skhKpi(L('ZIMEISHA STOO', 'OUT OF STOCK'), hasAny ? skhCount(outCount) : SKH_NA, '', '#ef4444'),
            skhKpi(L('RISITI ZINAZOSUBIRI', 'PENDING RECEIPTS'), pendingReceipts == null ? SKH_NA : skhCount(pendingReceipts), pendingReceipts == null ? L('Hakuna oda za manunuzi zilizopakiwa', 'No purchase orders loaded') : '', '#6366f1'),
            skhKpi(L('MAGHALA / MATAWI', 'WAREHOUSES'), warehouseNames.length ? skhCount(warehouseNames.length) : SKH_NA, warehouseNames.length ? '' : L('Hakuna tawi lililowekwa kwenye bidhaa', 'No warehouse field on products')),
            skhKpi(L('MZUNGUKO WA STOO', 'STOCK TURNOVER'), SKH_NA, L('Inahitaji historia ya mauzo', 'Requires sales history')),
            skhKpi(L('THAMANI YA MAUZO', 'EXPECTED SALES VALUE'), hasAny ? skhMoney(totalSellingValue) : SKH_NA, L('Stoo × bei ya mauzo', 'Stock × selling price'), '#22c55e'),
            skhKpi(L('FAIDA INAYOTARAJIWA', 'EXPECTED STOCK PROFIT'), hasAny ? skhMoney(totalSellingValue - totalCostValue) : SKH_NA, L('Mauzo − gharama ya stoo', 'Sales − inventory cost'))
        ];

        ws.innerHTML = `
        <div style="animation: fadeIn 0.3s ease; display:flex; flex-direction:column; gap:20px; text-align:left;">
            <h2 style="margin:0; font-size:20px; color:#0f172a; font-weight:800;">${L('Udhibiti wa Stoo & Bidhaa', 'Inventory & Stock Control')}</h2>
            <p style="margin:0; color:#64748b; font-size:12px; margin-top:-15px;">${L('Namba zote zinatoka kwenye bidhaa zako halisi. Sehemu zisizo na data zinaonyesha', 'All metrics come from your live catalog. Missing sources show')} ${SKH_NA}.</p>
            ${skhKpiGrid(kpiCards)}

            <div class="bos-grid-2">
                ${skhChartCard(L('Mwenendo wa Stoo (Ingia na Toka)', 'Stock Movement Trend'), 'invMovementLine', false, L('Hakuna rekodi za mwendo wa stoo zilizopakiwa hapa.', 'No stock movement records loaded yet.'))}
                ${skhChartCard(L('Thamani kwa Ghala', 'Valuation by Warehouse'), 'invWarehouseValuationBar', warehouseNames.length > 0, L('Bidhaa hazina sehemu ya ghala au tawi, hivyo thamani kwa ghala haiwezi kuhesabiwa.', 'Products have no warehouse assigned, so branch valuation is unavailable.'))}
            </div>

            <div style="background:white; border:1px solid #cbd5e1; border-radius:16px; padding:20px;">
                <b style="font-size:12px; text-transform:uppercase; display:block; margin-bottom:15px; border-bottom:2px solid #f1f5f9; padding-bottom:8px;">${L('Muhtasari wa Stoo', 'Stock Overview')}</b>
                <table style="width:100%; border-collapse:collapse; font-size:12px; text-align:left;">
                    <thead>
                        <tr style="border-bottom:1px solid #e2e8f0; color:gray;"><th style="padding:6px 0;">${L('Bidhaa', 'Product')}</th><th>${L('Msimbo', 'Barcode')}</th><th>${L('Stoo ya Sasa', 'Current Stock')}</th><th>${L('Kipimo', 'Base Unit')}</th><th>${L('Hali', 'Status')}</th></tr>
                    </thead>
                    <tbody>
                        ${stockItemsRows.length
                            ? stockItemsRows.join('')
                            : skhTableEmpty(5, L('Hakuna bidhaa zilizopakiwa. Bidhaa zitaonekana hapa ukiziongeza.', 'No products loaded yet. Items will appear once added to your catalog.'))}
                    </tbody>
                </table>
            </div>

            <div class="bos-grid-2">
                <div style="background:white; border:1px solid #cbd5e1; border-radius:16px; padding:20px;">
                    <b style="font-size:12px; text-transform:uppercase; display:block; margin-bottom:12px; color:#d97706;">${L('Tahadhari za Kuagiza Upya', 'Reorder Alerts')}</b>
                    <div style="display:flex; flex-direction:column; gap:8px; font-size:13px;">
                        ${reorderList.length > 0
                            ? reorderList.map(p => `
                                <div style="background:#fffbeb; padding:10px; border-radius:8px; border-left:4px solid #d97706; margin-bottom:6px;">
                                    <b>${p.title}</b> — ${L('Stoo', 'Stock')}: <b>${skhCount(p.currentStock)}</b> (${L('kiwango cha chini', 'min')} ${skhCount(p.reorderLevel)}). ${L('Agiza', 'Suggested')}: <b style="color:green;">+${skhCount(p.suggestedQty)}</b>
                                </div>`).join('')
                            : (hasAny
                                ? `<p style="color:gray; font-style:italic;">${L('Stoo ipo salama! Hakuna bidhaa inayokaribia kuisha.', 'Stock levels look healthy! No items below reorder point.')}</p>`
                                : skhStateBox('empty', L('Hakuna data ya stoo', 'No stock data'), L('Hakuna bidhaa zilizopakiwa kwa sasa.', 'No products loaded, so no reorder alerts apply.')))}
                    </div>
                </div>
                <div style="background:white; border:1px solid #cbd5e1; border-radius:16px; padding:20px;">
                    <b style="font-size:12px; text-transform:uppercase; display:block; margin-bottom:12px;">${L('Uharibifu & Mwisho wa Muda', 'Damages & Expiry')}</b>
                    ${hasDamageData
                        ? '<div style="display:flex; gap:15px; align-items:center;"><div style="flex:1; height:120px; position:relative;"><canvas id="invDamagesChart"></canvas></div>'
                          + '<div style="flex:1; font-size:13px; display:flex; flex-direction:column; gap:6px;"><span>' + L('Zilizoharibika', 'Damaged') + ': <b>' + skhCount(damagedQty) + '</b></span><span>' + L('Zilizokwisha muda', 'Expired') + ': <b>' + skhCount(expiredQty) + '</b></span><span>' + L('Zilizopotea', 'Lost') + ': <b>' + skhCount(lostQty) + '</b></span></div></div>'
                        : skhStateBox('empty', L('Hakuna data', 'No data'), L('Hakuna rekodi za uharibifu au mwisho wa matumizi bado.', 'No damaged, expired, or lost item records available yet.'))}
                </div>
            </div>
        </div>`;

        setTimeout(() => {
            try {
                if (warehouseNames.length > 0) {
                    window.safeCreateChart('invWarehouseValuationBar', {
                        type: 'bar',
                        data: {
                            labels: warehouseNames,
                            datasets: [{ label: L('Thamani ya Stoo (TSh)', 'Stock Value (TSh)'), data: warehouseNames.map(w => Math.round(warehouseMap[w])), backgroundColor: ['#6366f1', '#10b981', '#f59e0b', '#4D91AA'] }]
                        },
                        options: { responsive: true, maintainAspectRatio: false }
                    });
                }
                if (hasDamageData) {
                    window.safeCreateChart('invDamagesChart', {
                        type: 'doughnut',
                        data: {
                            labels: [L('Zilizoharibika', 'Damaged'), L('Muda umeisha', 'Expired'), L('Zilizopotea', 'Lost')],
                            datasets: [{ data: [damagedQty, expiredQty, lostQty], backgroundColor: ['#ef4444', '#f59e0b', '#3b82f6'], borderWidth: 0 }]
                        },
                        options: { responsive: true, maintainAspectRatio: false, cutout: '70%', plugins: { legend: { display: false } } }
                    });
                }
            } catch (e) { console.warn('[BOS] inventory charts:', e && e.message); }
        }, 100);
        return;
    }

    // ==========================================
    // 4.  GENERAL LEDGER (DAFTARI KUU LA HASIBU)
    // ==========================================
    if (tab === 'expenses') {
        /* [DATA INTEGRITY 2026-11-03] Ukurasa huu ni MATUMIZI & GHARAMA, si General
           Ledger. Namba zote kutoka `shop_ledger` halisi. Salio la fedha taslimu/benki,
           AP na reconciliation hazipo kwenye data inayopakiwa → `—` + sababu. */
        const rows = skhDocs(data.ledgerSnap);
        const hasAny = rows.length > 0;
        const amt = (l) => parseFloat(l.amount) || 0;

        const incomeRows = rows.filter(l => l && (l.type === 'income_offline' || l.type === 'income_online'));
        const expenseRows = rows.filter(l => l && l.type === 'expense');
        const debtRows = rows.filter(l => l && l.type === 'debt' && String(l.status || 'pending') === 'pending');

        const revenue = hasAny ? incomeRows.reduce((t, l) => t + amt(l), 0) : null;
        const expenses = hasAny ? expenseRows.reduce((t, l) => t + amt(l), 0) : null;
        const profit = (revenue != null && expenses != null) ? revenue - expenses : null;
        const receivables = hasAny ? debtRows.reduce((t, l) => t + amt(l), 0) : null;
        const realDebts = skhIsNum(parseFloat(data.activeDebts)) ? parseFloat(data.activeDebts) : null;

        const dateOf = (l) => { const d = l.date ? new Date(l.date) : null; return d && !isNaN(d) ? d.toLocaleDateString('sw-TZ') : SKH_NA; };
        const journalRows = rows
            .filter(l => l && (l.type === 'expense' || l.type === 'income_offline' || l.type === 'income_online'))
            .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))
            .map(l => {
                const isIncome = l.type !== 'expense';
                return `<tr style="border-bottom:1px solid #f1f5f9; font-size:12px; text-align:left;">
                    <td style="padding:9px 0;">${dateOf(l)}</td>
                    <td>${l.title || l.category || SKH_NA}</td>
                    <td style="font-weight:bold; color:${isIncome ? '#178864' : '#94A3B8'};">${isIncome ? skhMoney(amt(l)) : SKH_NA}</td>
                    <td style="font-weight:bold; color:${isIncome ? '#94A3B8' : '#ef4444'};">${isIncome ? SKH_NA : skhMoney(amt(l))}</td>
                </tr>`;
            });

        const L = (sw, en) => (typeof window.skhL === 'function' ? window.skhL(sw, en) : sw);
        const kpiCards = [
            skhKpi(L('SALIO TASLIMU', 'CASH BALANCE'), SKH_NA, L('Hakuna rekodi ya fedha taslimu', 'No cash balance record loaded')),
            skhKpi(L('SALIO LA BENKI', 'BANK BALANCE'), SKH_NA, L('Hakuna rekodi ya benki', 'No bank balance record loaded')),
            skhKpi(L('MADENI YA WATEJA', 'RECEIVABLES'), revenue == null ? SKH_NA : skhMoney(realDebts != null ? realDebts : receivables), L('Madeni yanayodaiwa', 'Outstanding customer debts'), '#f59e0b'),
            skhKpi(L('MADENI YA WASAMBAZAJI', 'PAYABLES'), SKH_NA, L('Hakuna rekodi za madeni ya wasambazaji', 'No supplier payable records')),
            skhKpi(L('MAPATO', 'REVENUE'), revenue == null ? SKH_NA : skhMoney(revenue), incomeRows.length ? incomeRows.length + ' ' + L('miamala', 'entries') : '', '#0284c7'),
            skhKpi(L('MATUMIZI', 'EXPENSES'), expenses == null ? SKH_NA : skhMoney(expenses), expenseRows.length ? expenseRows.length + ' ' + L('matumizi', 'expenses') : '', '#f97316'),
            skhKpi(L('FAIDA HALISI', 'NET PROFIT'), profit == null ? SKH_NA : skhMoney(profit), L('Mapato − matumizi', 'Revenue − expenses'), '#178864'),
            skhKpi(L('HAYAJALINGANISHWA', 'UNRECONCILED'), SKH_NA, L('Ulinganisho wa benki unakuja', 'Bank reconciliation pending'))
        ];

        ws.innerHTML = `
        <div style="animation: fadeIn 0.3s ease; display:flex; flex-direction:column; gap:20px; text-align:left;">
            <div style="background:#FFF8E6; border:1px solid #F0DFAE; border-radius:12px; padding:12px 14px; color:#5C4A12; font-size:12.5px; line-height:1.45;">
                <b style="display:block; font-size:13px; margin-bottom:2px;">${L('Leja kuu kamili bado inaboreshwa', 'Full General Ledger coming soon')}</b>
                ${L('Ukurasa huu unaonyesha matumizi, mapato na madeni yako halisi yaliyorekodiwa kwenye daftari la duka.', 'This view displays your recorded income, expenses, and customer debts from your store ledger.')}
            </div>

            <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;background:#EAF8F2;border:1px solid #CFE9DF;border-radius:14px;padding:14px 16px;">
                <div><b style="color:#17604E;font-size:14px;display:block;">${L('Mapato, Malipo & SokoPay', 'Earnings, Payouts & SokoPay')}</b><small style="color:#526962;">${L('Angalia salio la pochi, historia ya malipo au omba kutoa pesa.', 'Check wallet balance, payout history, or request a withdrawal.')}</small></div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" onclick="window.openSokoPay && window.openSokoPay()" style="padding:8px 13px;border-radius:9px;border:none;background:#18A982;color:#fff;font-weight:800;font-size:12px;cursor:pointer;">${L('Fungua SokoPay', 'Open SokoPay')}</button>
                    <button type="button" onclick="window.openUserPaymentModal && window.openUserPaymentModal()" style="padding:8px 13px;border-radius:9px;border:1px solid #CFE9DF;background:#fff;color:#17604E;font-weight:800;font-size:12px;cursor:pointer;">${L('Mipangilio ya Malipo', 'Payout Settings')}</button>
                </div>
            </div>
            <h2 style="margin:0; font-size:20px; color:#18352D; font-weight:800;">${L('Mapato & Matumizi', 'Earnings & Expenses')}</h2>
            <p style="margin:0; color:#64748b; font-size:12px; margin-top:-15px;">${L('Namba zote zinatoka kwenye rekodi zako halisi. Sehemu zisizo na data zinaonyesha', 'All figures come from your recorded store entries. Missing sources show')} ${SKH_NA}.</p>
            ${skhKpiGrid(kpiCards)}

            <div class="bos-grid-2">
                ${skhChartCard(L('Mwenendo wa Mapato', 'Revenue Trend'), 'ledgerRevenueLine', hasAny && incomeRows.length > 0, L('Hakuna rekodi za mapato zilizopakiwa bado.', 'No income records loaded yet.'))}
                ${skhChartCard(L('Matumizi kwa Kategoria', 'Expenses by Category'), 'ledgerExpenseDonut', hasAny && expenseRows.some(l => l.category), L('Matumizi hayana kategoria kwenye rekodi.', 'Expenses have no category assigned yet.'))}
            </div>

            <div style="background:white; border:1px solid #cbd5e1; border-radius:16px; padding:20px;">
                <b style="font-size:12px; text-transform:uppercase; display:block; margin-bottom:15px; border-bottom:2px solid #f1f5f9; padding-bottom:8px;">${L('Kitabu cha Miamala', 'Journal Entries')}</b>
                <table style="width:100%; border-collapse:collapse; font-size:12px; text-align:left;">
                    <thead>
                        <tr style="border-bottom:1px solid #e2e8f0; color:gray;"><th style="padding:6px 0;">${L('Tarehe', 'Date')}</th><th>${L('Maelezo', 'Description')}</th><th>${L('Kuingia', 'Debit')}</th><th>${L('Kutoka', 'Credit')}</th></tr>
                    </thead>
                    <tbody>
                        ${journalRows.length ? journalRows.join('') : skhTableEmpty(4, L('Hakuna miamala ya mapato au matumizi iliyorekodiwa bado.', 'No income or expense entries recorded yet.'))}
                    </tbody>
                </table>
            </div>

            <div style="background:white; border:1px solid #cbd5e1; border-radius:16px; padding:20px;">
                <b style="font-size:12px; text-transform:uppercase; display:block; margin-bottom:12px;">${L('Madeni ya Wateja', 'Customer Receivables')}</b>
                ${debtRows.length
                    ? debtRows.map(l => `<div style="padding:10px; border-bottom:1px solid #f1f5f9; display:flex; justify-content:space-between; font-size:12.5px;"><span><b>${l.title || L('Deni', 'Debt')}</b> · ${dateOf(l)}</span><b>${skhMoney(amt(l))}</b></div>`).join('')
                    : skhStateBox('empty', L('Hakuna madeni', 'No outstanding debts'), L('Hakuna madeni ya wateja yanayosubiri malipo.', 'No pending customer debts in your store ledger.'))}
            </div>
        </div>`;

        setTimeout(() => {
            try {
                if (incomeRows.length > 0) {
                    /* Mwenendo halisi: jumla ya mapato kwa mwezi kutoka shop_ledger */
                    const byMonth = {};
                    incomeRows.forEach(l => {
                        const d = l.date ? new Date(l.date) : null;
                        if (!d || isNaN(d)) return;
                        const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
                        byMonth[key] = (byMonth[key] || 0) + amt(l);
                    });
                    const labels = Object.keys(byMonth).sort();
                    if (labels.length) {
                        window.safeCreateChart('ledgerRevenueLine', {
                            type: 'line',
                            data: {
                                labels: labels,
                                datasets: [{ label: L('Mapato (TSh)', 'Revenue (TSh)'), data: labels.map(k => Math.round(byMonth[k])), borderColor: '#10b981', fill: false }]
                            },
                            options: { responsive: true, maintainAspectRatio: false }
                        });
                    }
                }
                const cats = {};
                expenseRows.forEach(l => {
                    const c = String(l.category || '').trim();
                    if (c) cats[c] = (cats[c] || 0) + amt(l);
                });
                const catKeys = Object.keys(cats);
                if (catKeys.length) {
                    window.safeCreateChart('ledgerExpenseDonut', {
                        type: 'doughnut',
                        data: {
                            labels: catKeys,
                            datasets: [{ data: catKeys.map(k => Math.round(cats[k])), backgroundColor: ['#ef4444', '#f59e0b', '#3b82f6', '#18A982', '#cbd5e1'], borderWidth: 0 }]
                        },
                        options: { responsive: true, maintainAspectRatio: false, cutout: '70%' }
                    });
                }
            } catch (e) { console.warn('[BOS] ledger charts:', e && e.message); }
        }, 100);
        return;
    }

    // ==========================================
    // 5.  STAFF & PAYROLL MODULE (Kazi, Mahudhurio na Mipangilio Maalum ya Mhudumu)
    // ==========================================
    if (tab === 'staff') {
        /* [DATA INTEGRITY 2026-11-03] Wafanyakazi/mishahara kutoka `shop_staff` halisi.
           Mahudhurio na "top performer" hazina chanzo kwenye ukurasa huu → `—`. */
        const staff = skhDocs(data.staffSnap);
        const hasAny = staff.length > 0;
        const num = (v) => parseFloat(v) || 0;

        const payrollTotal = hasAny ? staff.reduce((t, s) => t + num(s.salary), 0) : null;
        const paidTotal = hasAny ? staff.reduce((t, s) => t + num(s.paidSalary), 0) : null;
        const withSalary = staff.filter(s => s.salary != null && s.salary !== '');

        const roleMap = {};
        staff.forEach(s => { const r = String(s.role || '').trim(); if (r) roleMap[r] = (roleMap[r] || 0) + 1; });
        const roleKeys = Object.keys(roleMap);
        const hasRoleData = roleKeys.length > 0;

        const staffRows = staff.map(s => {
            const salary = (s.salary != null && s.salary !== '') ? num(s.salary) : null;
            const paid = (s.paidSalary != null && s.paidSalary !== '') ? num(s.paidSalary) : 0;
            const pending = salary == null ? null : salary - paid;
            return `<tr style="border-bottom:1px solid #f1f5f9; font-size:12px; text-align:left;">
                <td style="padding:9px 0; font-weight:bold;"> ${s.name || s.fullName || s.staffName || SKH_NA}</td>
                <td>${s.role || SKH_NA}</td>
                <td>${s.status || SKH_NA}</td>
                <td>${salary == null ? SKH_NA : skhMoney(salary)}</td>
                <td style="color:green; font-weight:bold;">${skhMoney(paid)}</td>
                <td style="color:red; font-weight:bold;">${pending == null ? SKH_NA : skhMoney(pending)}</td>
                <td>${(s.userId && s.status === 'active')
                    ? `<span style="color:#0a6b4f; font-weight:800;">Imeunganishwa</span> <button type="button" data-staff-uid="${skh.skhEscape(String(s.userId))}" onclick="window.skhStaffRemove && window.skhStaffRemove(this.dataset.staffUid)" style="margin-left:4px; padding:4px 8px; border:1px solid #fecaca; background:#fff; color:#b91c1c; border-radius:8px; font-size:11px; font-weight:800; cursor:pointer;">Ondoa</button>`
                    : `<button type="button" data-staff-row="${skh.skhEscape(String(s.id || ''))}" data-staff-role="${skh.skhEscape(String(s.role || ''))}" data-staff-name="${skh.skhEscape(String(s.name || s.fullName || ''))}" onclick="window.skhStaffInviteCreate && window.skhStaffInviteCreate(this.dataset.staffRow, this.dataset.staffRole, this.dataset.staffName)" style="padding:4px 8px; border:1px solid #cbd5e1; background:#fff; color:#18352D; border-radius:8px; font-size:11px; font-weight:800; cursor:pointer;">Tuma kodi</button>`}</td>
            </tr>`;
        });

        /* [PHASE3-DEEP 2026-11-04] Fomu ya kusajili mfanyakazi (ADD-ONLY).
           Markup pekee — handler ni ile ile iliyopo: window.submitAddNewStaff (15-pos-sales.js).
           Nafasi (roles) zinatoka kwenye orodha moja: window.SKH_STAFF_ROLES. */
        const staffRoleList = (Array.isArray(window.SKH_STAFF_ROLES) && window.SKH_STAFF_ROLES.length)
            ? window.SKH_STAFF_ROLES
            : ['Manager', 'Cashier', 'Storekeeper', 'Pharmacist'];
        const staffRoleOptions = staffRoleList.map((r, i) =>
            `<option value="${skh.skhEscape(r)}">${skh.skhEscape(r)}</option>`).join('');

        const L = (sw, en) => (typeof window.skhL === 'function' ? window.skhL(sw, en) : sw);
        const kpiCards = [
            skhKpi(L('JUMLA YA WAFANYAKAZI', 'TOTAL STAFF'), hasAny ? skhCount(staff.length) : SKH_NA, hasAny ? '' : L('Hakuna wafanyakazi waliosajiliwa', 'No staff registered yet')),
            skhKpi(L('WALIOHUDHURIA LEO', 'PRESENT TODAY'), SKH_NA, L('Mahudhurio hayajapakiwa hapa', 'Attendance records not loaded')),
            skhKpi(L('MISHAHARA YA MWEZI', 'MONTHLY PAYROLL'), payrollTotal == null ? SKH_NA : skhMoney(payrollTotal), withSalary.length ? withSalary.length + ' ' + L('wenye mshahara', 'with salary set') : L('Hakuna mishahara iliyowekwa', 'No salaries configured'), '#178864'),
            skhKpi(L('MFANYAKAZI BORA', 'TOP PERFORMER'), SKH_NA, L('Inahitaji data ya mauzo kwa mfanyakazi', 'Requires sales-by-staff data'))
        ];

        ws.innerHTML = `
        <div style="animation: fadeIn 0.3s ease; display:flex; flex-direction:column; gap:20px; text-align:left;">
            <h2 style="margin:0; font-size:20px; color:#0f172a; font-weight:800;">${L('Wafanyakazi & Mishahara', 'Staff & Payroll Management')}</h2>
            <p style="margin:0; color:#64748b; font-size:12px; margin-top:-15px;">${L('Wafanyakazi na mishahara kutoka rekodi zako halisi. Sehemu zisizo na data zinaonyesha', 'Staff and payroll from your live records. Missing sources show')} ${SKH_NA}.</p>
            ${skhKpiGrid(kpiCards)}

            <div class="bos-grid-2">
                ${skhChartCard(L('Mwenendo wa Mahudhurio', 'Weekly Attendance Trend'), 'chart_pAttendanceLine', false, L('Hakuna rekodi za mahudhurio zilizopakiwa bado.', 'No attendance records loaded yet.'))}
                ${skhChartCard(L('Mgawanyo wa Wafanyakazi', 'Staff Distribution'), 'chart_pStaffDistributionDonut', hasRoleData, L('Wafanyakazi hawana nafasi iliyowekwa kwenye rekodi.', 'Staff members have no role assigned yet.'))}
            </div>

            <!-- [PHASE3-DEEP 2026-11-04] SAJILI MFANYAKAZI — markup mpya inayounganisha handler iliyopo -->
            <div id="staffRegisterCard" style="background:white; border:1px solid #E1EDE8; border-radius:16px; padding:20px;">
                <b style="font-size:12px; text-transform:uppercase; display:block; margin-bottom:12px; border-bottom:2px solid #f1f5f9; padding-bottom:8px; color:#18352D;">${L('Sajili Mfanyakazi Mpya', 'Register New Staff Member')}</b>
                <form id="staffRegisterForm" onsubmit="event.preventDefault(); if (window.submitAddNewStaff) window.submitAddNewStaff();" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:12px; align-items:end;">
                    <label style="display:flex; flex-direction:column; gap:4px; font-size:11.5px; font-weight:800; color:#526962;">${L('Jina la mfanyakazi', 'Staff name')}
                        <input id="staffNewName" name="staffNewName" type="text" maxlength="80" autocomplete="off" placeholder="${L('mf. Asha Juma', 'e.g. Asha Juma')}" required aria-label="${L('Jina la mfanyakazi', 'Staff name')}" style="padding:9px 10px; border:1px solid #cbd5e1; border-radius:8px; font-size:13px; font-weight:600; color:#0f172a; background:#fff;">
                    </label>
                    <label style="display:flex; flex-direction:column; gap:4px; font-size:11.5px; font-weight:800; color:#526962;">${L('Mshahara (TSh)', 'Salary (TSh)')}
                        <input id="staffSalary" name="staffSalary" type="number" min="1" step="1" inputmode="numeric" autocomplete="off" placeholder="${L('mf. 350000', 'e.g. 350000')}" required aria-label="${L('Mshahara kwa TSh', 'Salary in TSh')}" style="padding:9px 10px; border:1px solid #cbd5e1; border-radius:8px; font-size:13px; font-weight:600; color:#0f172a; background:#fff;">
                    </label>
                    <label style="display:flex; flex-direction:column; gap:4px; font-size:11.5px; font-weight:800; color:#526962;">${L('Nafasi', 'Role')}
                        <select id="staffNewRole" name="staffNewRole" aria-label="${L('Nafasi ya mfanyakazi', 'Staff role')}" style="padding:9px 10px; border:1px solid #cbd5e1; border-radius:8px; font-size:13px; font-weight:600; color:#0f172a; background:#fff;">${staffRoleOptions}</select>
                    </label>
                    <div style="display:flex; gap:8px; align-items:center;">
                        <button id="staffSaveBtn" type="submit" style="flex:1; padding:10px 14px; background:#18A982; color:#fff; border:none; border-radius:9px; font-weight:800; font-size:13px; cursor:pointer;">Hifadhi Mfanyakazi</button>
                        <button id="staffCancelBtn" type="button" onclick="var f=document.getElementById('staffRegisterForm'); if(f){f.reset();} var m=document.getElementById('staffFormMsg'); if(m){m.textContent='';}" style="padding:10px 14px; background:#fff; color:#526962; border:1px solid #D5E2DE; border-radius:9px; font-weight:800; font-size:13px; cursor:pointer;">Ghairi</button>
                    </div>
                    <div id="staffFormMsg" role="status" aria-live="polite" style="grid-column:1 / -1; min-height:16px; font-size:12px; font-weight:700; color:#526962;"></div>
                </form>
            </div>

            <!-- [MASTER STAFF-INVITE 2026-11-27] Mwaliko wa mfanyakazi kwa kodi (server: staffInviteCreate / Accept / Revoke / staffRemove).
                 Mfanyakazi anaingiza kodi kupitia "Mfanyakazi wa Duka" kwenye menyu ya modes (skhJoinShopWithCode). -->
            <div id="staffInviteCard" style="background:white; border:1px solid #E1EDE8; border-radius:16px; padding:20px;">
                <b style="font-size:12px; text-transform:uppercase; display:block; margin-bottom:12px; border-bottom:2px solid #f1f5f9; padding-bottom:8px; color:#18352D;"> ALIKA MFANYAKAZI KWA KODI</b>
                <div style="display:flex; flex-wrap:wrap; gap:10px; align-items:flex-end;">
                    <label style="display:flex; flex-direction:column; gap:4px; font-size:11.5px; font-weight:800; color:#526962;">Nafasi / Role
                        <select id="staffInviteRole" aria-label="Nafasi ya mfanyakazi anayealikwa" style="padding:9px 10px; border:1px solid #cbd5e1; border-radius:8px; font-size:13px; font-weight:600; color:#0f172a; background:#fff;">${staffRoleOptions}</select>
                    </label>
                    <button type="button" onclick="window.skhStaffInviteCreate && window.skhStaffInviteCreate()" style="padding:10px 14px; background:#18A982; color:#fff; border:none; border-radius:9px; font-weight:800; font-size:13px; cursor:pointer;">Tengeneza kodi ya mwaliko</button>
                </div>
                <p style="margin:8px 0 0; font-size:12px; color:#526962;">Mpe mfanyakazi kodi hii. Ataiingiza kwenye "Mfanyakazi wa Duka". Kodi inatumika mara moja na inaisha muda wake.</p>
                <div id="staffInviteMsg" role="status" aria-live="polite" style="min-height:16px; font-size:12px; font-weight:700; color:#526962; margin-top:6px;"></div>
                <div id="staffInviteRow" style="display:flex; flex-direction:column; gap:6px; margin-top:8px;"></div>
            </div>

            <div style="background:white; border:1px solid #cbd5e1; border-radius:16px; padding:20px;">
                <b style="font-size:12px; text-transform:uppercase; display:block; margin-bottom:15px; border-bottom:2px solid #f1f5f9; padding-bottom:8px;"> EMPLOYEES DIRECTORY &amp; PAYROLL DETAILS</b>
                <div class="bos-grid-2" style="margin-bottom:14px;">
                    <div style="background:#F8FBFA; border:1px solid #E1EDE8; border-radius:10px; padding:10px;"><small style="color:#7E9A91; font-weight:800; font-size:11px;">JUMLA ILIYOLIPWA</small><b style="display:block; color:#178864; font-size:14px;">${paidTotal == null ? SKH_NA : skhMoney(paidTotal)}</b></div>
                    <div style="background:#F8FBFA; border:1px solid #E1EDE8; border-radius:10px; padding:10px;"><small style="color:#7E9A91; font-weight:800; font-size:11px;">INASUBIRI KULIPWA</small><b style="display:block; color:#D9534F; font-size:14px;">${(payrollTotal != null && paidTotal != null) ? skhMoney(payrollTotal - paidTotal) : SKH_NA}</b></div>
                    <div style="background:#F8FBFA; border:1px solid #E1EDE8; border-radius:10px; padding:10px;"><small style="color:#7E9A91; font-weight:800; font-size:11px;">WENYE NAFASI</small><b style="display:block; color:#18352D; font-size:14px;">${hasRoleData ? skhCount(staff.filter(s => String(s.role || '').trim()).length) : SKH_NA}</b></div>
                </div>
                <table style="width:100%; border-collapse:collapse; font-size:12px; text-align:left;">
                    <thead>
                        <tr style="border-bottom:1px solid #e2e8f0; color:gray;"><th style="padding:6px 0;">Name</th><th>Role</th><th>Status</th><th>Salary</th><th>Paid</th><th>Pending</th><th>Akaunti</th></tr>
                    </thead>
                    <tbody>
                        ${staffRows.length ? staffRows.join('') : skhTableEmpty(7, 'Hakuna wafanyakazi waliosajiliwa bado. Ongeza mfanyakazi kwenye mipangilio ya duka ili aanze kuonekana hapa.')}
                    </tbody>
                </table>
            </div>
        </div>`;

        setTimeout(() => { try { if (window.skhStaffInvitesPaint) window.skhStaffInvitesPaint(); } catch (e) {} }, 0);
        setTimeout(() => {
            try {
                if (hasRoleData) {
                    window.safeCreateChart('chart_pStaffDistributionDonut', {
                        type: 'doughnut',
                        data: {
                            labels: roleKeys,
                            datasets: [{ data: roleKeys.map(r => roleMap[r]), backgroundColor: ['#3b82f6', '#10b981', '#f59e0b', '#4D91AA', '#cbd5e1'], borderWidth: 0 }]
                        },
                        options: { responsive: true, maintainAspectRatio: false, cutout: '65%' }
                    });
                }
            } catch (e) { console.warn('[BOS] staff charts:', e && e.message); }
        }, 100);
        return;
    }

    // ==========================================
    // 5a. FOCUSED SELLER WORKFLOW TABS (reuse existing collections & modals)
    // ==========================================
    if (tab === 'product_categories') {
        const L = (sw, en) => (typeof window.skhL === 'function' ? window.skhL(sw, en) : sw);
        const prods = (data.prodSnap && Array.isArray(data.prodSnap.docs)) ? data.prodSnap.docs.map(d => Object.assign({ id: d.id }, d.data() || {})) : [];
        const groups = new Map();
        prods.forEach(p => {
            if (p.archived || p.deleted || p.status === 'deleted') return;
            const rawCat = String(p.category || 'nyingine');
            const label = (skh.categoryLabel && skh.categoryLabel(rawCat)) || rawCat;
            const entry = groups.get(rawCat) || { id: rawCat, label, count: 0, stock: 0, value: 0 };
            entry.count++;
            const qty = Number(p.stock != null ? p.stock : (p.quantity != null ? p.quantity : 0)) || 0;
            entry.stock += qty;
            entry.value += qty * (Number(p.price || 0) || 0);
            groups.set(rawCat, entry);
        });
        const rows = [...groups.values()].sort((a, b) => b.count - a.count);
        const esc = s => skh.skhEscape ? skh.skhEscape(String(s == null ? '' : s)) : String(s == null ? '' : s);
        const emptyCats = typeof window.skhEmptyStateHtml === 'function'
            ? window.skhEmptyStateHtml({
                icon: 'tag',
                title: L('Bado huna bidhaa zenye kategoria', 'No product categories yet'),
                desc: L('Ongeza bidhaa yako ya kwanza kuona mgawanyo wa kategoria hapa.', 'Add your first product to see your category breakdown here.'),
                ctaLabel: '+ ' + L('Ongeza Bidhaa', 'Add Product'),
                ctaAttr: `onclick="window.showForm && window.showForm('sellerForm')"`
              })
            : `<div class="skh-empty-state"><b>${esc(L('Bado huna bidhaa zenye kategoria', 'No product categories yet'))}</b></div>`;
        ws.innerHTML = `<div style="text-align:left;display:flex;flex-direction:column;gap:14px;">
            <div class="skh-ws-toolbar">
                <div class="skh-ws-toolbar-meta"><b>${rows.length}</b> ${esc(L('kategoria zinazotumika dukani mwako.', 'active categories in your store.'))}</div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" class="skh-dash-btn-secondary" onclick="window.switchDashTab('my_products')">${esc(L('Bidhaa Zote', 'All Products'))}</button>
                    <button type="button" onclick="if(window.skhOpenProductRecycleBin)window.skhOpenProductRecycleBin()" style="padding:8px 13px;border-radius:11px;border:1px solid #CBDCD6;background:#fff;color:#5A7069;font-weight:800;font-size:12.5px;cursor:pointer;">${esc(L('Kikapu cha Muda', 'Recycle Bin'))}</button>
                </div>
            </div>
            ${rows.length ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px;">${rows.map(r => `
                <article style="background:#fff;border:1px solid #E1ECE8;border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:6px;">
                    <b style="color:#18352D;font-size:14px;">${esc(r.label)}</b>
                    <small style="color:#5A7069;">${r.count} ${esc(L('bidhaa', 'items'))} · ${esc(L('Stoo', 'Stock'))}: ${r.stock.toLocaleString()}</small>
                    <div style="font-size:12.5px;font-weight:800;color:#17604E;">${esc(L('Thamani', 'Value'))}: TSh ${Math.round(r.value).toLocaleString()}</div>
                    <button type="button" class="skh-dash-btn-secondary" style="margin-top:6px;justify-content:center;" onclick="window.switchDashTab('my_products')">${esc(L('Angalia Bidhaa', 'View Products'))}</button>
                </article>`).join('')}</div>`
            : emptyCats}
        </div>`;
        return;
    }

    if (tab === 'seller_orders') {
        const L = (sw, en) => (typeof window.skhL === 'function' ? window.skhL(sw, en) : sw);
        const skel = (n) => (typeof window.skhSkeletonHtml === 'function' ? window.skhSkeletonHtml(n) : L('Inapakia...', 'Loading...'));
        const ownerUid = (skh.currentUserData && skh.currentUserData.shopOwnerUid) || (skh.currentUser && skh.currentUser.uid) || '';
        const esc = s => skh.skhEscape ? skh.skhEscape(String(s == null ? '' : s)) : String(s == null ? '' : s);
        ws.innerHTML = `<div style="text-align:left;display:flex;flex-direction:column;gap:14px;">
            <div class="skh-ws-toolbar">
                <div class="skh-ws-toolbar-meta">${esc(L('Fuatilia, kubali na shughulikia oda za wateja wako kwa muda halisi.', 'Track, accept, and fulfill customer orders in real time.'))}</div>
                <button type="button" class="skh-dash-btn-secondary" onclick="window.openSokoPay && window.openSokoPay()">${esc(L('Fungua SokoPay', 'Open SokoPay'))}</button>
            </div>
            <div id="sellerOrdersTabHost">${skel(3)}</div>
        </div>`;
        (async () => {
            const host = document.getElementById('sellerOrdersTabHost');
            if (!host || !ownerUid) return;
            try {
                const snap = await skh.getDocs(skh.query(skh.collection(skh.db, 'orders'), skh.where('sellerId', '==', ownerUid), skh.limit(80)));
                const list = snap.docs.map(d => Object.assign({ id: d.id }, d.data() || {}))
                    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
                if (!document.getElementById('sellerOrdersTabHost')) return;
                if (!list.length) {
                    host.innerHTML = typeof window.skhEmptyStateHtml === 'function'
                        ? window.skhEmptyStateHtml({
                            icon: 'shopping-bag',
                            title: L('Hakuna oda bado', 'No orders yet'),
                            desc: L('Oda mpya za wateja wako zitaonekana hapa moja kwa moja.', 'New customer orders will appear here automatically.')
                          })
                        : `<div class="skh-empty-state"><b>${esc(L('Hakuna oda bado', 'No orders yet'))}</b></div>`;
                    return;
                }
                const statusMap = {
                    pending: L('Inasubiri', 'Pending'),
                    awaiting_payment: L('Inasubiri Malipo', 'Awaiting Payment'),
                    paid: L('Imelipiwa', 'Paid'),
                    held: L('Imeshikiliwa', 'In Escrow'),
                    processing: L('Inaandaliwa', 'Processing'),
                    shipped: L('Imetumwa', 'Shipped'),
                    delivered: L('Imefikishwa', 'Delivered'),
                    completed: L('Imekamilika', 'Completed'),
                    cancelled: L('Imeghairiwa', 'Cancelled')
                };
                host.innerHTML = `<div style="display:flex;flex-direction:column;gap:10px;">${list.map(o => {
                    const amt = Number(o.amount || o.total || 0);
                    const rawSt = String(o.status || o.orderStatus || 'pending').toLowerCase();
                    const stLbl = statusMap[rawSt] || rawSt;
                    const rawPay = String(o.paymentStatus || 'pending').toLowerCase();
                    const payLbl = statusMap[rawPay] || rawPay;
                    return `<article style="background:#fff;border:1px solid #E1ECE8;border-radius:14px;padding:14px 16px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
                        <div>
                            <b style="color:#18352D;font-size:14px;">${esc(o.itemTitle || o.productTitle || L('Oda', 'Order') + ' #' + o.id.slice(0, 8))}</b>
                            <small style="display:block;color:#5A7069;">${esc(L('Mteja', 'Customer'))}: ${esc(o.buyerName || o.buyerId || '—')} · ${esc(String(o.createdAt || '').slice(0, 16).replace('T', ' '))}</small>
                            <small style="display:block;color:#17604E;font-weight:800;margin-top:2px;">TSh ${amt.toLocaleString()} · ${esc(L('Malipo', 'Payment'))}: ${esc(payLbl)}</small>
                        </div>
                        <div style="display:flex;align-items:center;gap:8px;">
                            <span style="padding:4px 10px;border-radius:999px;background:#EAF8F2;color:#17604E;font-size:11.5px;font-weight:800;">${esc(stLbl)}</span>
                            <button type="button" onclick="window.openSokoPayOrderDetail && window.openSokoPayOrderDetail('${skh.skhJsEsc(o.id)}')" style="padding:7px 12px;border-radius:9px;border:1px solid #CBDCD6;background:#fff;color:#18352D;font-weight:800;font-size:12px;cursor:pointer;">${esc(L('Angalia', 'View'))}</button>
                        </div>
                    </article>`;
                }).join('')}</div>`;
            } catch (err) {
                if (host) host.innerHTML = `<div style="background:#FEF2F2;border:1px solid #FECACA;border-radius:12px;padding:14px;color:#B43E3B;">${esc(L('Imeshindwa kupakia oda', 'Failed to load orders'))}: ${esc(err && err.message)}</div>`;
            }
        })();
        return;
    }

    if (tab === 'delivery_fulfillment') {
        const L = (sw, en) => (typeof window.skhL === 'function' ? window.skhL(sw, en) : sw);
        const skel = (n) => (typeof window.skhSkeletonHtml === 'function' ? window.skhSkeletonHtml(n) : L('Inapakia...', 'Loading...'));
        const ownerUid = (skh.currentUserData && skh.currentUserData.shopOwnerUid) || (skh.currentUser && skh.currentUser.uid) || '';
        const esc = s => skh.skhEscape ? skh.skhEscape(String(s == null ? '' : s)) : String(s == null ? '' : s);
        ws.innerHTML = `<div style="text-align:left;display:flex;flex-direction:column;gap:14px;">
            <div class="skh-ws-toolbar">
                <div class="skh-ws-toolbar-meta">${esc(L('Tuma mzigo wa mteja, hamisha stoo kati ya matawi au hakiki tokeni.', 'Dispatch customer shipments, transfer branch stock, or verify handover tokens.'))}</div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" class="skh-dash-btn-primary" onclick="window.skhOpenTransportRequestModal ? window.skhOpenTransportRequestModal() : (document.getElementById('rideRequestModal') && (document.getElementById('rideRequestModal').style.display='flex'))">+ ${esc(L('Omba Usafiri', 'Request Delivery'))}</button>
                    <button type="button" onclick="window.openStockTransferModal && window.openStockTransferModal()" style="padding:8px 13px;border-radius:11px;border:1px solid #CBDCD6;background:#fff;color:#18352D;font-weight:800;font-size:12.5px;cursor:pointer;">${esc(L('Uhamisho wa Matawi', 'Branch Transfers'))}</button>
                    <button type="button" class="skh-dash-btn-secondary" onclick="window.openLogisticsTokenModal && window.openLogisticsTokenModal()">${esc(L('Kituo cha Tokeni', 'Token Center'))}</button>
                </div>
            </div>
            <div id="sellerFulfillHost">${skel(3)}</div>
        </div>`;
        (async () => {
            const host = document.getElementById('sellerFulfillHost');
            if (!host || !ownerUid) return;
            try {
                const [bySeller, byCust] = await Promise.all([
                    skh.getDocs(skh.query(skh.collection(skh.db, 'ride_requests'), skh.where('sellerId', '==', ownerUid), skh.limit(40))).catch(() => ({ docs: [] })),
                    skh.getDocs(skh.query(skh.collection(skh.db, 'ride_requests'), skh.where('customerId', '==', ownerUid), skh.limit(40))).catch(() => ({ docs: [] }))
                ]);
                const seen = new Map();
                bySeller.docs.concat(byCust.docs).forEach(d => seen.set(d.id, Object.assign({ id: d.id }, d.data() || {})));
                const rides = [...seen.values()].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
                if (!document.getElementById('sellerFulfillHost')) return;
                if (!rides.length) {
                    host.innerHTML = typeof window.skhEmptyStateHtml === 'function'
                        ? window.skhEmptyStateHtml({
                            icon: 'truck',
                            title: L('Hakuna usafirishaji ulioanzishwa bado', 'No shipments dispatched yet'),
                            desc: L('Anzisha ombi la usafiri kutuma mzigo na kulinganisha ofa za madereva.', 'Submit a transport request to compare carrier quotes and track delivery.'),
                            ctaLabel: '+ ' + L('Omba Usafiri', 'Request Delivery'),
                            ctaAttr: `onclick="window.skhOpenTransportRequestModal && window.skhOpenTransportRequestModal()"`
                          })
                        : `<div class="skh-empty-state"><b>${esc(L('Hakuna usafirishaji ulioanzishwa bado', 'No shipments dispatched yet'))}</b></div>`;
                    return;
                }
                host.innerHTML = `<div style="display:flex;flex-direction:column;gap:10px;">${rides.map(r => `
                    <article style="background:#fff;border:1px solid #E1ECE8;border-radius:14px;padding:14px 16px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
                        <div>
                            <b style="color:#18352D;font-size:14px;">${esc(r.cargoName || L('Mzigo', 'Cargo'))}</b>
                            <small style="display:block;color:#5A7069;">${esc(r.fromLocation || '—')} &rarr; ${esc(r.toLocation || '—')}</small>
                            <small style="display:block;color:#17604E;font-weight:700;">${esc(L('Msafirishaji', 'Carrier'))}: ${esc(r.driverName || (r.quotesCount ? r.quotesCount + ' ' + L('ofa zimepokelewa', 'quotes received') : L('Inasubiri ofa', 'Awaiting quotes')))} · TSh ${Number(r.agreedFare || r.fare || 0).toLocaleString()}</small>
                        </div>
                        <div style="display:flex;align-items:center;gap:8px;">
                            <span style="padding:4px 10px;border-radius:999px;background:#EAF8F2;color:#17604E;font-size:11.5px;font-weight:800;">${esc(r.status || L('Inatafuta', 'Searching'))}</span>
                            <button type="button" onclick="window.skhOpenTransportRequestModal && window.skhOpenTransportRequestModal('my_requests')" style="padding:7px 12px;border-radius:9px;border:1px solid #CBDCD6;background:#fff;color:#18352D;font-weight:800;font-size:12px;cursor:pointer;">${esc(L('Fuatilia Ofa', 'Track Quotes'))}</button>
                        </div>
                    </article>`).join('')}</div>`;
            } catch (err) {
                if (host) host.innerHTML = `<div style="background:#FEF2F2;border:1px solid #FECACA;border-radius:12px;padding:14px;color:#B43E3B;">${esc(L('Imeshindwa kupakia usafirishaji', 'Failed to load shipments'))}: ${esc(err && err.message)}</div>`;
            }
        })();
        return;
    }

    if (tab === 'promotions') {
        const L = (sw, en) => (typeof window.skhL === 'function' ? window.skhL(sw, en) : sw);
        const prods = (data.prodSnap && Array.isArray(data.prodSnap.docs)) ? data.prodSnap.docs.map(d => Object.assign({ id: d.id }, d.data() || {})).filter(p => !p.archived && !p.deleted) : [];
        const boosted = prods.filter(p => p.isBoosted === true);
        const esc = s => skh.skhEscape ? skh.skhEscape(String(s == null ? '' : s)) : String(s == null ? '' : s);
        const emptyPromo = typeof window.skhEmptyStateHtml === 'function'
            ? window.skhEmptyStateHtml({
                icon: 'star',
                title: L('Huna bidhaa za kutangaza bado', 'No products to promote yet'),
                desc: L('Ongeza bidhaa yako ya kwanza kisha uianzishie tangazo la kuongeza mauzo.', 'Add your first product, then promote it to reach more buyers.'),
                ctaLabel: '+ ' + L('Ongeza Bidhaa', 'Add Product'),
                ctaAttr: `onclick="window.showForm && window.showForm('sellerForm')"`
              })
            : `<div class="skh-empty-state"><b>${esc(L('Huna bidhaa za kutangaza bado', 'No products to promote yet'))}</b></div>`;
        ws.innerHTML = `<div style="text-align:left;display:flex;flex-direction:column;gap:14px;">
            <div class="skh-ws-toolbar">
                <div class="skh-ws-toolbar-meta">${esc(L('Bidhaa zinazotangazwa', 'Promoted products'))}: <b>${boosted.length}</b> / ${prods.length}</div>
                <button type="button" class="skh-dash-btn-secondary" onclick="window.skhOpenAdvertiserDashboard && window.skhOpenAdvertiserDashboard()">${esc(L('Studio ya Matangazo', 'Ads Studio'))}</button>
            </div>
            ${prods.length ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px;">${prods.slice(0, 30).map(p => `
                <article style="background:#fff;border:1px solid #E1ECE8;border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:6px;">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                        <b style="color:#18352D;font-size:13.5px;">${esc(p.title || p.name || L('Bidhaa', 'Product'))}</b>
                        ${p.isBoosted ? `<span style="padding:2px 8px;border-radius:999px;background:#fef3c7;color:#92400e;font-size:10.5px;font-weight:900;">${esc(L('INATANGAZWA', 'PROMOTED'))}</span>` : ''}
                    </div>
                    <small style="color:#5A7069;">TSh ${Number(p.price || 0).toLocaleString()}</small>
                    <button type="button" class="skh-dash-btn-primary" style="margin-top:4px;justify-content:center;" onclick="window.openBoostModal && window.openBoostModal('${skh.skhJsEsc(p.id)}','products')">${esc(p.isBoosted ? L('Simamia Tangazo', 'Manage Promotion') : L('Tangaza Bidhaa', 'Promote Product'))}</button>
                </article>`).join('')}</div>`
            : emptyPromo}
        </div>`;
        return;
    }

    // ==========================================
    // 5b. TRANSPORT-LINKED MODULES (repair 2026-11-04)
    // ==========================================
    if (tab === 'cargo') {
        /* Token Center HALISI (markup uleule wa mfumo wa Usafirishaji) + taarifa
           ya utegemezi. Vitufe vyote vinabaki kama vilivyo. */
        ws.innerHTML = window.skhTokenCenterNoticeHtml() + window.skhTokenCenterHtml();
        return;
    }
    if (['bookings', 'trips', 'tracking', 'drivers', 'fleet', 'finance', 'analytics'].indexOf(tab) !== -1) {
        ws.innerHTML = window.skhTransportBridgeHtml(tab);
        return;
    }

    // ==========================================
    // 6.  SYSTEM SETTINGS
    // ==========================================
    if (tab === 'settings') {
        const L = (sw, en) => (typeof window.skhL === 'function' ? window.skhL(sw, en) : sw);
        const esc = s => skh.skhEscape ? skh.skhEscape(String(s == null ? '' : s)) : String(s == null ? '' : s);
        const s = skh.currentUserData?.shopSettings || {
            stockMode: 'strict',
            showSales: true,
            showProfit: true,
            showLowStock: true,
            showDebts: true,
            cashierCanViewProfit: false,
            cashierCanEditStock: false
        };

        ws.innerHTML = `
            <div style="text-align: left; animation: fadeIn 0.3s ease; display:flex; flex-direction:column; gap:16px;">
              <div style="background:#fff; padding:18px 20px; border-radius:15px; border:1px solid #E1ECE8;">
                <label for="setStockMode" style="font-size:12.5px; font-weight:800; color:var(--primary-dark); display:block; margin-bottom:8px;">${esc(L('Sheria za Stoo', 'Stock Mode'))} *</label>
                <select id="setStockMode" style="width:100%; padding:11px 12px; border-radius:10px; border:1px solid #CBDCD6; background:#fff; color:#18352D; font-weight:600;">
                  <option value="strict" ${s.stockMode === 'strict' ? 'selected' : ''}>${esc(L('Kali — Zuia kuuza stoo ikiisha', 'Strict — Block sales when out of stock'))}</option>
                  <option value="flexible" ${s.stockMode === 'flexible' ? 'selected' : ''}>${esc(L('Nyumbufu — Ruhusu kuuza stoo ikiisha', 'Flexible — Allow sales when out of stock'))}</option>
                </select>
              </div>
              <div style="background:#fff; border:1px solid #E1ECE8; padding:18px 20px; border-radius:15px;">
                <b style="font-size:12.5px; color:var(--primary-dark); display:block; margin-bottom:12px;">${esc(L('Ruhusa za Keshia', 'Cashier Permissions'))}</b>
                <label style="display:flex; align-items:center; gap:10px; cursor:pointer; font-size:13px; color:#18352D; margin-bottom:10px;">
                  <input type="checkbox" id="setCashierViewProfit" ${s.cashierCanViewProfit ? 'checked':''} style="width:18px; height:18px;">
                  <span>${esc(L('Ruhusu keshia kuona ripoti ya faida', 'Allow cashier to view profit reports'))}</span>
                </label>
                <label style="display:flex; align-items:center; gap:10px; cursor:pointer; font-size:13px; color:#18352D;">
                  <input type="checkbox" id="setCashierEditStock" ${s.cashierCanEditStock ? 'checked':''} style="width:18px; height:18px;">
                  <span>${esc(L('Ruhusu keshia kuhariri au kuongeza stoo', 'Allow cashier to edit or add stock'))}</span>
                </label>
              </div>
              <div style="background:#fff; border:1px solid #E1ECE8; padding:18px 20px; border-radius:15px;">
                <b style="font-size:12.5px; color:var(--primary-dark); display:block; margin-bottom:12px;">${esc(L('Ripoti Zinazoonekana Kwenye Dashibodi', 'Visible Dashboard Reports'))}</b>
                <label style="display:flex; align-items:center; gap:10px; cursor:pointer; font-size:13px; color:#18352D; margin-bottom:10px;">
                  <input type="checkbox" id="setRepSales" ${s.showSales !== false ? 'checked' : ''} style="width:18px; height:18px;">
                  <span>${esc(L('Onyesha ripoti ya mauzo', 'Show sales report'))}</span>
                </label>
                <label style="display:flex; align-items:center; gap:10px; cursor:pointer; font-size:13px; color:#18352D; margin-bottom:10px;">
                  <input type="checkbox" id="setRepProfit" ${s.showProfit !== false ? 'checked' : ''} style="width:18px; height:18px;">
                  <span>${esc(L('Onyesha ripoti ya faida', 'Show profit report'))}</span>
                </label>
                <label style="display:flex; align-items:center; gap:10px; cursor:pointer; font-size:13px; color:#18352D; margin-bottom:10px;">
                  <input type="checkbox" id="setRepLowStock" ${s.showLowStock !== false ? 'checked' : ''} style="width:18px; height:18px;">
                  <span>${esc(L('Onyesha tahadhari ya stoo ndogo', 'Show low-stock alerts'))}</span>
                </label>
                <label style="display:flex; align-items:center; gap:10px; cursor:pointer; font-size:13px; color:#18352D;">
                  <input type="checkbox" id="setRepDebts" ${s.showDebts !== false ? 'checked' : ''} style="width:18px; height:18px;">
                  <span>${esc(L('Onyesha madeni ya wateja', 'Show customer debts'))}</span>
                </label>
              </div>
              <div style="background:#fff; border:1px solid #E1ECE8; padding:16px 20px; border-radius:15px; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:10px;">
                <div>
                  <b style="font-size:13px; color:var(--primary-dark); display:block;">${esc(L('Timu na Wafanyakazi', 'Team & Staff'))}</b>
                  <small style="color:#5A7069;">${esc(L('Simamia keshia, ruhusa za duka na mishahara.', 'Manage cashiers, store permissions, and payroll.'))}</small>
                </div>
                <button type="button" class="skh-dash-btn-secondary" onclick="window.switchDashTab('staff')">${esc(L('Fungua Wafanyakazi', 'Open Staff'))}</button>
              </div>
              <button type="button" onclick="window.saveShopSettings()" id="btnSaveShopSettings" class="skh-dash-btn-primary" style="width:100%; justify-content:center; padding:14px; font-size:14px;">${esc(L('Hifadhi Usanidi', 'Save Settings'))}</button>
            </div>`;
        return;
    }

    /* Fallback: tab isiyojulikana — hii ndiyo ilikuwa sababu ya "maudhui ya
       zamani chini ya jina jipya". Sasa inaonyesha hali ya ukweli. */
    ws.innerHTML = window.skhTabNotFoundHtml(tab);

};
