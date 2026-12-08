/* ==== js/app/110-business-os-shell.js ==== */
/* ============================================================================
   SokoHai BUSINESS OS — Shell (Stage 1A)
   ---------------------------------------------------------------------------
   HUU SI mfumo mpya: ni SHELL ya kuonyesha modules zilizopo. Kila kitufe
   kinaita functions zilezile zilizokuwepo:
     • switchDashTab('<tab>')            — 10-dashboard-tabs.js
     • openStockTransferModal()          — 18-cockpit.js
     • showForm('sellerForm')            — Add Product (top header + Products submenu)
     • showForm('businessOSForm')        — POS (top header primary action only)
     • switchMode('buyer')               — Rudi Soko Kuu
   Dictionary & Notifications live in global app navigation (not Seller sidebar).
   Model ya urambazaji iko shared/business-os-nav-model.mjs.
   ========================================================================== */
import { skh } from './00-bootstrap.js';
import { BUSINESS_OS_NAV, BUSINESS_OS_ACTIONS, BUSINESS_OS_EXIT, BUSINESS_OS_DEFAULT_TAB, SELLER_TOP_ACTIONS, allTabs, groupOfTab, findItem, itemsOfGroup, findAction } from '../../shared/business-os-nav-model.mjs?v=20261207a';

function isEn() {
    try {
        if (typeof window.skhIsEn === 'function') return window.skhIsEn();
        if (window.SokoHaiLMS && window.SokoHaiLMS.lang) return String(window.SokoHaiLMS.lang).toLowerCase() === 'en';
        return (document.documentElement.getAttribute('lang') || '').toLowerCase() === 'en';
    } catch (e) { return false; }
}
function L(sw, en) {
    return isEn() ? String(en == null ? sw : en) : String(sw == null ? en : sw);
}
const CHEVRON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>';

function T(key, fallback, vars) {
    var s = null;
    try { if (window.t) s = window.t(key, vars); } catch (e) { }
    if (!s || s === key) {
        s = fallback;
        if (vars) Object.keys(vars).forEach(function (k) { s = String(s).split('{' + k + '}').join(vars[k]); });
    }
    return s;
}

/* Hali ya urambazaji: KIKUNDI KIMOJA wazi kwa wakati mmoja (accordion).
   `skh_bos_nav_open_v1` = { open: '<groupId>' | null }
   Ufunguo wa zamani (`..._collapsed_v1`) unasomwa mara moja tu kwa uhamisho,
   kisha unasafishwa — hakuna data ya mtumiaji inayohusika (hali ya UI pekee). */
const OPEN_KEY = 'skh_bos_nav_open_v1';
const COLLAPSE_KEY = 'skh_bos_nav_collapsed_v1';   // legacy (migration only)
const ico = (name, size) => (window.skhNavIcon ? window.skhNavIcon(name, size || 18) : '');
const esc = (v) => (skh && skh.skhEscape ? skh.skhEscape(String(v == null ? '' : v)) : String(v == null ? '' : v));

/* ---------- hali ya kikundi kilicho wazi (kifaa hiki) ---------- */
function readOpenGroup() {
    try {
        const raw = window.localStorage.getItem(OPEN_KEY);
        if (raw) {
            const v = JSON.parse(raw);
            if (v && typeof v === 'object' && Object.prototype.hasOwnProperty.call(v, 'open')) {
                const id = v.open;
                // null = mtumiaji amefunga vikundi vyote kwa makusudi (tunaheshimu)
                if (id === null) return { has: true, open: null };
                if (typeof id === 'string' && BUSINESS_OS_NAV.some(g => g.id === id)) return { has: true, open: id };
                return { has: false, open: null };
            }
        }
        // Uhamisho kutoka hali ya zamani (orodha ya vikundi vilivyokunjwa):
        // kikundi cha kwanza kilichokuwa wazi ndicho kinachobaki wazi.
        const legacy = window.localStorage.getItem(COLLAPSE_KEY);
        if (legacy) {
            const arr = JSON.parse(legacy);
            const first = BUSINESS_OS_NAV.find(g => !Array.isArray(arr) || arr.indexOf(g.id) === -1);
            window.localStorage.removeItem(COLLAPSE_KEY);
            return { has: !!first, open: first ? first.id : null };
        }
    } catch (e) { }
    return { has: false, open: null };
}
function writeOpenGroup(id) {
    try { window.localStorage.setItem(OPEN_KEY, JSON.stringify({ open: id || null })); } catch (e) { }
}

/* Kikundi kinachopaswa kuwa wazi: kilichohifadhiwa → kikundi cha tab hai → cha kwanza. */
function resolveOpenGroup() {
    const saved = readOpenGroup();
    if (saved.has) return saved.open;
    const activeGroup = groupOfTab(window.activeDashboardTab || BUSINESS_OS_DEFAULT_TAB);
    if (activeGroup) return activeGroup;
    return BUSINESS_OS_NAV.length ? BUSINESS_OS_NAV[0].id : null;
}

/* ---------- maelezo ya mtumiaji (halisi, si ya kubuni) ---------- */
function viewerInfo() {
    const user = skh.currentUser || {};
    const data = skh.currentUserData || {};
    const uid = user.uid || '';
    const ownerUid = data.shopOwnerUid || '';
    const isOwner = !ownerUid || ownerUid === uid;
    let mode = '';
    let level = '';
    try {
        const ctx = (typeof window.skhResolveBusinessContext === 'function') ? window.skhResolveBusinessContext() : null;
        if (ctx) {
            mode = (ctx.sellerMode && ctx.sellerMode.mode) || ctx.sellerMode || '';
            if (typeof mode === 'object') mode = mode.mode || '';
            // Level huonyeshwa TU ikiwa mtumiaji ameiweka mwenyewe (hakuna default ya kubuni)
            const explicitLevel = data.managementLevel
                || (data.management && data.management.level)
                || (typeof mode === 'object' && mode.level)
                || (ctx.management && ctx.management.source && ctx.management.source !== 'canonical-default' ? ctx.management.level : '');
            level = explicitLevel || '';
        }
    } catch (e) { }
    const modeLabel = {
        ONLINE: L('Mtandaoni', 'Online'),
        OFFLINE: L('Dukani', 'In-store'),
        HYBRID: L('Mseto', 'Hybrid'),
        MANAGE_ONLY: L('Usimamizi', 'Management')
    }[mode] || '';
    const levelLabel = {
        BASIC: L('Msingi', 'Basic'),
        PARTIAL: L('Kiasi', 'Partial'),
        FULL: L('Kamili', 'Full')
    }[level] || '';
    return {
        name: data.shopName || data.businessName || user.displayName || data.name || (user.email ? String(user.email).split('@')[0] : L('Mmiliki', 'Owner')),
        email: user.email || '',
        roleLabel: isOwner ? T('bos_role_owner', L('Mmiliki', 'Owner')) : T('bos_role_staff', L('Mfanyakazi', 'Staff')),
        modeLabel,
        levelLabel,
        photoURL: data.photoURL || user.photoURL || ''
    };
}

/* ---------- markup ---------- */
function navItemHtml(item, groupId) {
    const key = item.action ? ('act_' + item.action + (item.arg ? '_' + item.arg : '')) : String(item.tab || '');
    const label = T('bos_nav_' + key, L(item.label, item.labelEn || item.label));
    const title = label;
    const search = (label + ' ' + (item.label || '') + ' ' + (item.labelEn || '')).toLowerCase();
    const icoHtml = '<span class="bos-nav-ico">' + ico(item.icon, 17) + '</span>'
        + '<span class="bos-nav-text"><b>' + esc(label) + '</b></span>';
    if (item.tab) {
        // tab + action (hiari): kwanza switchDashTab, kisha modal/panel.
        const click = item.action
            ? 'window.skhBOSNav(\'' + item.tab + '\',\'' + item.action + '\'' + (item.arg ? ',\'' + item.arg + '\'' : '') + ')'
            : 'window.switchDashTab(\'' + item.tab + '\')';
        return '<button type="button" id="btnTab_' + item.tab + '" class="ct-sidebar-menu-btn side-menu-link bos-nav-item"'
            + ' title="' + esc(title) + '" aria-label="' + esc(title) + '"'
            + ' data-bos-tab="' + esc(item.tab) + '" data-bos-group="' + esc(groupId) + '" data-bos-search="' + esc(search) + '"'
            + ' onclick="' + click + '">' + icoHtml + '</button>';
    }
    return '<button type="button" class="ct-sidebar-menu-btn bos-nav-item bos-nav-action"'
        + ' title="' + esc(title) + '" aria-label="' + esc(title) + '"'
        + ' data-bos-action="' + esc(item.action) + '"' + (item.arg ? ' data-bos-arg="' + esc(item.arg) + '"' : '')
        + ' data-bos-group="' + esc(groupId) + '" data-bos-search="' + esc(search) + '"'
        + ' onclick="window.skhBOSRunAction(\'' + item.action + '\'' + (item.arg ? ',\'' + item.arg + '\'' : '') + ')">'
        + icoHtml + '</button>';
}

function groupHtml(group, openGroupId) {
    /* Direct single-destination Seller sections navigate on click with zero redundant accordion wrapper */
    if (group.directTab && !group.expandable) {
        const label = T('bos_group_' + group.id, L(group.label, group.labelEn || group.label));
        const title = L(group.label, group.labelEn || group.label);
        const search = (label + ' ' + (group.label || '') + ' ' + (group.labelEn || '')).toLowerCase();
        return '<section class="bos-nav-group bos-nav-group--direct" data-bos-group="' + esc(group.id) + '">'
            + '<button type="button" id="btnTab_' + esc(group.directTab) + '" class="ct-sidebar-menu-btn side-menu-link bos-nav-item bos-nav-direct-btn"'
            + ' title="' + esc(title) + '" aria-label="' + esc(title) + '"'
            + ' data-bos-tab="' + esc(group.directTab) + '" data-bos-group="' + esc(group.id) + '" data-bos-search="' + esc(search) + '"'
            + ' onclick="window.switchDashTab(\'' + esc(group.directTab) + '\')">'
            + '<span class="bos-nav-group-num" aria-hidden="true">' + esc(String(group.num || '')) + '</span>'
            + '<span class="bos-nav-ico">' + ico(group.icon, 16) + '</span>'
            + '<span class="bos-nav-text"><b>' + esc(label) + '</b></span>'
            + '</button>'
            + '</section>';
    }

    const collapsed = group.id !== openGroupId;   // ACCORDION: kimoja tu wazi
    const gLabel = T('bos_group_' + group.id, L(group.label, group.labelEn || group.label));
    let itemsHtml;
    if (Array.isArray(group.subgroups) && group.subgroups.length) {
        itemsHtml = group.subgroups.map(sg =>
            '<div class="bos-nav-subgroup" data-bos-subgroup="' + esc(sg.id) + '">'
            + '<div class="bos-nav-sub-title">' + esc(T('bos_sub_' + sg.id, L(sg.label, sg.labelEn || sg.label))) + '</div>'
            + sg.items.map(i => navItemHtml(i, group.id)).join('')
            + '</div>').join('');
    } else {
        itemsHtml = itemsOfGroup(group).map(i => navItemHtml(i, group.id)).join('');
    }
    return '<section class="bos-nav-group' + (collapsed ? ' is-collapsed' : '') + '" data-bos-group="' + esc(group.id) + '">'
        + '<button type="button" class="bos-nav-group-btn" data-bos-group-toggle="' + esc(group.id) + '"'
        + ' aria-expanded="' + (collapsed ? 'false' : 'true') + '" aria-controls="bosGroup_' + esc(group.id) + '"'
        + ' onclick="window.skhBOSToggleGroup(\'' + esc(group.id) + '\', event)">'
        + '<span class="bos-nav-group-num" aria-hidden="true">' + esc(String(group.num || '')) + '</span>'
        + '<span class="bos-nav-group-ico">' + ico(group.icon, 15) + '</span>'
        + '<span class="bos-nav-group-title-text">' + esc(gLabel) + '</span>'
        + '<span class="bos-nav-chevron" aria-hidden="true">' + CHEVRON_SVG + '</span>'
        + '</button>'
        + '<div class="bos-nav-group-items" id="bosGroup_' + esc(group.id) + '" role="group" aria-label="' + esc(gLabel) + '">' + itemsHtml + '</div>'
        + '</section>';
}

/**
 * Shell kamili: sidebar + header + workspace (#dashWorkspace).
 * Focused Seller Dashboard:
 *   - Fixed sidebar header + role switcher + independently scrollable 8-section seller-only menu + Exit footer
 *   - NO Dictionary, NO Notifications, NO unrelated general nav, NO duplicate POS in sidebar
 *   - Top header exposes ONLY TWO primary actions: POS & Add Product
 */
function renderShell() {
    const openGroupId = resolveOpenGroup();
    const v = viewerInfo();

    const actions = (BUSINESS_OS_ACTIONS || []).map(a =>
        '<button type="button" class="ct-sidebar-menu-btn bos-nav-item bos-nav-action' + (a.primary ? ' is-primary' : '') + '"'
        + ' data-bos-action="' + esc(a.action) + '" data-bos-search="' + esc((a.label + ' ' + (a.labelEn || '')).toLowerCase()) + '"'
        + ' onclick="window.skhBOSRunAction(\'' + a.action + '\')">'
        + '<span class="bos-nav-ico">' + ico(a.icon, 17) + '</span>'
        + '<span class="bos-nav-text"><b>' + esc(T('bos_action_' + a.action, L(a.label, a.labelEn || a.label))) + '</b></span>'
        + '</button>').join('');

    const topBtns = SELLER_TOP_ACTIONS.map(a => {
        const cls = a.variant === 'primary'
            ? 'ct-pos-btn bos-pos-btn bos-top-primary-action'
            : 'bos-add-prod-btn bos-top-primary-action';
        const lbl = a.id === 'pos' ? 'POS' : T('bos_top_' + a.id, L(a.label, a.labelEn || a.label));
        return '<button type="button" id="bosTopAction_' + esc(a.id) + '" class="' + cls + '" data-bos-top-action="' + esc(a.action) + '" onclick="window.skhBOSRunAction(\'' + esc(a.action) + '\')">'
            + ico(a.icon, 15) + '<span>' + esc(lbl) + '</span></button>';
    }).join('');

    const roleSwitcher = typeof window.skhRoleSwitcherHtml === 'function' ? window.skhRoleSwitcherHtml('seller') : '';

    return ''
        + '<div class="control-tower-wrapper bos-shell">'
        /* ---------------- SIDEBAR (Seller-only, 8 focused workflows) ---------------- */
        + '  <aside class="ct-sidebar bos-nav" id="bosSidebar" aria-label="' + esc(T('bos_nav_label', L('Urambazaji wa Dashibodi ya Muuzaji', 'Seller Dashboard navigation'))) + '">'
        + '    <div class="ct-sidebar-brand bos-nav-brand">'
        + '      <div class="bos-brand-mark">S</div>'
        + '      <div class="ct-sidebar-brand-text">'
        + '        <h3>SOKOHAI</h3>'
        + '        <span>' + esc(T('bos_brand_sub', L('Dashibodi ya Muuzaji', 'Seller Dashboard'))) + '</span>'
        + '      </div>'
        + '      <button type="button" class="bos-nav-close" onclick="window.skhCloseDashboardSidebar()" aria-label="' + esc(T('bos_close', L('Funga menyu', 'Close menu'))) + '">' + ico('x', 18) + '</button>'
        + '    </div>'
        + roleSwitcher
        + '    <div class="bos-nav-scroll-wrap">'
        + '      <div class="bos-nav-scroll" id="bosNavScroll" role="navigation" aria-label="' + esc(T('bos_nav_sections', L('Sehemu za duka', 'Store sections'))) + '">'
        + BUSINESS_OS_NAV.map(g => { try { return groupHtml(g, openGroupId); } catch (e) { console.warn('[BOS] kikundi kimeshindikana:', g && g.id, e && e.message); return ''; } }).join('')
        + '        <div id="bosNavEmpty" class="bos-nav-empty" style="display:none;padding:12px;font-size:12px;color:#65757A;text-align:center;">' + esc(T('bos_nav_empty', L('Hakuna sehemu inayolingana.', 'No matching section.'))) + '</div>'
        + '      </div>'
        + '      <button type="button" class="bos-nav-scroll-hint" id="bosNavScrollHint" aria-label="' + esc(T('bos_more_below', L('Kuna sehemu zaidi chini — sogeza', 'More sections below — scroll'))) + '" title="' + esc(T('bos_more_below', L('Kuna sehemu zaidi chini — sogeza', 'More sections below — scroll'))) + '" onclick="window.skhBOSScrollNav(1, event)">'
        + '        <span>' + esc(T('bos_more_below_short', L('Zaidi', 'More'))) + '</span>' + CHEVRON_SVG
        + '      </button>'
        + '    </div>'
        + '    <div class="bos-nav-footer">'
        + actions
        + '      <button type="button" class="ct-sidebar-menu-btn bos-nav-item bos-nav-exit" data-bos-action="' + BUSINESS_OS_EXIT.action + '" onclick="window.skhBOSRunAction(\'' + BUSINESS_OS_EXIT.action + '\')">'
        + '        <span class="bos-nav-ico">' + ico(BUSINESS_OS_EXIT.icon, 17) + '</span>'
        + '        <span class="bos-nav-text"><b>' + esc(T('bos_exit', L(BUSINESS_OS_EXIT.label, BUSINESS_OS_EXIT.labelEn || 'Back to Market'))) + '</b></span>'
        + '      </button>'
        + '    </div>'
        + '  </aside>'
        /* ---------------- MAIN ---------------- */
        + '  <div class="ct-main-content bos-main">'
        + '    <header class="ct-header-bar bos-header">'
        + '      <div class="bos-header-left">'
        + '        <button type="button" class="ct-menu-toggle-btn bos-menu-btn" onclick="window.toggleDashboardSidebar()" aria-label="' + esc(T('bos_menu', L('Fungua menyu', 'Open menu'))) + '">' + ico('menu', 22) + '</button>'
        + '        <button type="button" class="skh-dash-back-btn" data-skh-top-back="1" onclick="window.skhDashBack(\'seller\')" aria-label="' + esc(T('btn_back', L('Rudi nyuma', 'Go back'))) + '" title="' + esc(T('btn_back', L('Rudi nyuma', 'Go back'))) + '">' + ico('arrow-left', 16) + '<span>' + esc(T('btn_back_short', L('Rudi', 'Back'))) + '</span></button>'
        + '        <div class="bos-header-title">'
        + '          <b id="bosHeaderTitle">' + esc(T('bos_head_overview', L('Muhtasari', 'Overview'))) + '</b>'
        + '          <small id="bosHeaderSub">' + esc(v.name + ' · ' + L('Muhtasari wa duka', 'Store overview')) + '</small>'
        + '        </div>'
        + '        <div class="ct-header-search bos-header-search">'
        + '          ' + ico('search', 15)
        + '          <input type="search" id="bosNavSearch" data-skh-ignore-dirty="1" autocomplete="off" placeholder="' + esc(T('bos_search', L('Tafuta sehemu...', 'Search sections...'))) + '" aria-label="' + esc(T('bos_search', L('Tafuta sehemu...', 'Search sections...'))) + '" oninput="window.skhBOSFilterNav(this.value)">'
        + '        </div>'
        + '      </div>'
        + '      <div class="ct-header-actions bos-header-actions" id="bosTopPrimaryActions">'
        + topBtns
        + '      </div>'
        + '    </header>'
        /* data-skh-ad-protected: badges za matangazo za mfumo wa soko hazimounti
           ndani ya Business OS (mechanism iliyopo kwenye 103-ad-badges.js). */
        + '    <main class="ct-workspace bos-workspace" id="dashWorkspace" data-skh-ad-protected="true" tabindex="-1">'
        + '      <div class="bos-loading">' + esc(T('bos_loading', L('Inapakia dashibodi...', 'Loading dashboard...'))) + '</div>'
        + '    </main>'
        + '  </div>'
        + '</div>';
}

/* ---------- tab measures (pure single-language sw / en) ---------- */
const TAB_META = {
    overview: { title: 'Muhtasari', titleEn: 'Overview', sub: 'Muhtasari wa biashara kwa muda halisi', subEn: 'Real-time business summary' },
    my_products: { title: 'Bidhaa Zote', titleEn: 'All Products', sub: 'Orodha na udhibiti wa bidhaa zako', subEn: 'List and manage your products' },
    product_categories: { title: 'Kategoria za Bidhaa', titleEn: 'Product Categories', sub: 'Panga na chuja bidhaa zako kwa kategoria', subEn: 'Organize and filter products by category' },
    product_recycle_bin: { title: 'Kikapu cha Muda', titleEn: 'Recycle Bin', sub: 'Bidhaa zilizohamishwa kwa muda', subEn: 'Temporarily removed products' },
    seller_orders: { title: 'Oda za Duka', titleEn: 'Store Orders', sub: 'Fuatilia na shughulikia oda za wateja wako', subEn: 'Track and fulfill customer orders' },
    delivery_fulfillment: { title: 'Usafirishaji na Uwasilishaji', titleEn: 'Delivery & Fulfillment', sub: 'Mizigo, uhamisho wa stoo na tokeni za makabidhiano', subEn: 'Shipments, stock transfers, and handover tokens' },
    promotions: { title: 'Matangazo na Ofa', titleEn: 'Promotions', sub: 'Kuza bidhaa zako na dhibiti kampeni', subEn: 'Promote products and manage campaigns' },
    product_analytics: { title: 'Uchambuzi wa Bidhaa', titleEn: 'Product Analytics', sub: 'Takwimu za kina za bidhaa zako', subEn: 'Detailed product metrics' },
    product_performance: { title: 'Utendaji wa Bidhaa', titleEn: 'Product Performance', sub: 'Bidhaa zinazouzwa zaidi', subEn: 'Top-selling products' },
    sales_insights: { title: 'Maarifa ya Mauzo', titleEn: 'Sales Insights', sub: 'Mwenendo wa mauzo', subEn: 'Sales trends' },
    demand_insights: { title: 'Mahitaji ya Soko', titleEn: 'Demand Insights', sub: 'Kile soko linahitaji', subEn: 'What customers are looking for' },
    product_compare: { title: 'Linganisha Bidhaa', titleEn: 'Compare Products', sub: 'Fananisha bidhaa kwa takwimu', subEn: 'Compare products side by side' },
    inventory: { title: 'Stoo na Hifadhi', titleEn: 'Inventory & Stock', sub: 'Hali ya stoo na uhamishaji', subEn: 'Stock levels and transfers' },
    expenses: { title: 'Mapato na Malipo', titleEn: 'Earnings & Payments', sub: 'Mapato, matumizi, madeni na SokoPay', subEn: 'Revenue, expenses, debts, and SokoPay' },
    staff: { title: 'Wafanyakazi na Ruhusa', titleEn: 'Staff & Permissions', sub: 'Timu, mahudhurio na mishahara', subEn: 'Team, attendance, and payroll' },
    settings: { title: 'Mipangilio ya Duka', titleEn: 'Store Settings', sub: 'Usanidi wa duka, sheria za stoo na timu', subEn: 'Store setup, stock rules, and team' },
    bookings: { title: 'Maombi ya Usafirishaji', titleEn: 'Transport Requests', sub: 'Maombi mapya ya usafirishaji', subEn: 'New transport requests' },
    trips: { title: 'Safari Zinazoendelea', titleEn: 'Active Shipments', sub: 'Safari zilizo hai', subEn: 'Live shipments' },
    tracking: { title: 'Ufuatiliaji', titleEn: 'Live Tracking', sub: 'Ramani ya moja kwa moja', subEn: 'Live map tracking' },
    drivers: { title: 'Orodha ya Madereva', titleEn: 'Drivers Directory', sub: 'Orodha ya wasafirishaji', subEn: 'Drivers and dispatch agents' },
    fleet: { title: 'Hali ya Vyombo', titleEn: 'Fleet Status', sub: 'Hali ya magari na vyombo', subEn: 'Vehicles and fleet status' },
    cargo: { title: 'Kituo cha Tokeni', titleEn: 'Token Center', sub: 'Tokeni za mizigo za SokoPay', subEn: 'SokoPay cargo tokens' },
    finance: { title: 'Mapato na Gharama', titleEn: 'Revenue & Costs', sub: 'Mafuta, ukarabati na gharama', subEn: 'Fuel, maintenance, and costs' },
    analytics: { title: 'Takwimu za Utendaji', titleEn: 'Performance Analytics', sub: 'Utendaji wa safari', subEn: 'Shipment performance' },
    pos_page: { title: 'POS — Mauzo ya Dukani', titleEn: 'POS — In-Store Sales', sub: 'Kituo cha miamala cha duka', subEn: 'Store checkout terminal' }
};

function setHeader(tab) {
    const meta = TAB_META[tab];
    const title = document.getElementById('bosHeaderTitle');
    const sub = document.getElementById('bosHeaderSub');
    if (title && meta) title.textContent = T('bos_head_' + tab, L(meta.title, meta.titleEn || meta.title));
    if (sub && meta) sub.textContent = T('bos_sub_' + tab, L(meta.sub, meta.subEn || meta.sub));
}

/* ---------- accordion: weka kikundi kimoja wazi (au hakuna) ---------- */
function applyOpenGroup(id) {
    const nav = document.getElementById('bosSidebar');
    if (!nav) return;
    try { watchBuyerChrome(); } catch (e) { }
    nav.querySelectorAll('.bos-nav-group').forEach(g => {
        if (g.classList.contains('bos-nav-group--direct')) {
            g.classList.remove('is-collapsed');
            return;
        }
        const open = !!id && g.getAttribute('data-bos-group') === id;
        g.classList.toggle('is-collapsed', !open);
        const toggle = g.querySelector('[data-bos-group-toggle]');
        if (toggle) toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    updateScrollHint();
}

/* ---------- ishara ya scroll (inapohitajika tu) ---------- */
function updateScrollHint() {
    const nav = document.getElementById('bosSidebar');
    const sc = document.getElementById('bosNavScroll');
    if (!nav || !sc) return;
    const max = sc.scrollHeight - sc.clientHeight;
    const scrollable = max > 4;
    const atBottom = sc.scrollTop >= max - 4;
    const atTop = sc.scrollTop <= 4;
    nav.classList.toggle('is-scrollable', scrollable);
    nav.classList.toggle('has-more-below', scrollable && !atBottom);
    nav.classList.toggle('has-more-above', scrollable && !atTop);
}

/* Skroli ya menyu kwa mwelekeo: +1 chini, -1 juu (kitufe cha ishara na keyboard). */
function scrollNav(dir, ev) {
    // Vivyo hivyo: ishara ya scroll haifungui drawer ya simu.
    if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
    const sc = document.getElementById('bosNavScroll');
    if (!sc) return;
    const step = Math.max(120, Math.round(sc.clientHeight * 0.6));
    try { sc.scrollBy({ top: dir * step, behavior: 'smooth' }); }
    catch (e) { sc.scrollTop = sc.scrollTop + dir * step; }
}

/* ---------- active state (vikundi + kitufe) ---------- */
let __bosLastActiveTab = null;

function currentOpenGroupId(nav) {
    const open = nav.querySelector('.bos-nav-group:not(.bos-nav-group--direct):not(.is-collapsed)');
    return open ? open.getAttribute('data-bos-group') : null;
}

/* Ondoa alama zote za "active" (tab na action) kabla ya kuweka mpya. */
function clearActiveMarks(nav) {
    nav.querySelectorAll('.bos-nav-item.is-active').forEach(el => {
        el.classList.remove('is-active');
        el.removeAttribute('aria-current');
    });
}

/* `autoOpen` (default true): kikundi cha ukurasa unaotumika kinafunguka.
   Wakati wa kuchora upya (re-render) tunaipitisha false ili uchaguzi wa
   mtumiaji (kikundi alichokifungua mwenyewe) usifutwe. */
function syncActive(tab, autoOpen) {
    const nav = document.getElementById('bosSidebar');
    if (!nav) return;
    const allowOpen = autoOpen !== false;
    clearActiveMarks(nav);
    const btn = document.getElementById('btnTab_' + tab);
    if (btn) {
        btn.classList.add('is-active');
        btn.setAttribute('aria-current', 'page');
        const groupId = groupOfTab(tab);
        if (groupId) {
            const openNow = currentOpenGroupId(nav);
            const navigating = allowOpen && tab !== __bosLastActiveTab;
            // Fungua kikundi cha ukurasa huu: (a) hakuna kilichowazi,
            // (b) mtumiaji amebadilisha ukurasa (navigation halisi).
            if (!openNow || navigating) {
                applyOpenGroup(groupId);
                writeOpenGroup(groupId);
            }
            const group = nav.querySelector('[data-bos-group="' + groupId + '"]');
            if (group) group.classList.add('has-active');
        }
        try { btn.scrollIntoView({ block: 'nearest' }); } catch (e) { }
    }
    nav.querySelectorAll('.bos-nav-group.has-active').forEach(g => {
        if (!g.querySelector('.bos-nav-item.is-active')) g.classList.remove('has-active');
    });
    __bosLastActiveTab = tab;
    setHeader(tab);
    updateScrollHint();
}

/* ---------- actions ---------- */
/* Kila action inaita function ILIYOKUWEPO. `arg` ni hiari (mf. tab ya kituo
   cha udhibiti) — haiathiri wito wa zamani ambao haukuwa na arg. */
const ACTIONS = {
    openAddProduct: () => {
        if (typeof window.skhCloseDashboardSidebar === 'function') window.skhCloseDashboardSidebar();
        if (typeof window.showForm === 'function') return window.showForm('sellerForm');
        throw new Error('showForm haipo');
    },
    openStockTransferModal: () => { if (typeof window.openStockTransferModal === 'function') return window.openStockTransferModal(); throw new Error('openStockTransferModal haipo'); },
    openOfflineStockModal: () => { if (typeof window.openOfflineStockModal === 'function') return window.openOfflineStockModal(); throw new Error('openOfflineStockModal haipo'); },
    openProcurementModal: () => { if (typeof window.openProcurementModal === 'function') return window.openProcurementModal(); throw new Error('openProcurementModal haipo'); },
    skhOpenAdminControlCenter: (arg) => { if (typeof window.skhOpenAdminControlCenter === 'function') return window.skhOpenAdminControlCenter(arg || 'overview'); throw new Error('skhOpenAdminControlCenter haipo'); },
    skhOpenKamusi: () => { if (typeof window.skhOpenKamusi === 'function') return window.skhOpenKamusi(); throw new Error('skhOpenKamusi haipo'); },
    openPos: () => { if (typeof window.showForm === 'function') return window.showForm('businessOSForm'); throw new Error('showForm haipo'); },
    switchModeBuyer: () => { if (typeof window.switchMode === 'function') return window.switchMode('buyer'); throw new Error('switchMode haipo'); }
};

/* Alama ya "umegusa" kwa kitufe cha action (hali ya UI pekee). */
function markActionActive(name, arg, el) {
    const nav = document.getElementById('bosSidebar');
    if (!nav) return;
    nav.querySelectorAll('.bos-nav-action.is-active').forEach(x => { x.classList.remove('is-active'); x.removeAttribute('aria-current'); });
    let btn = el;
    if (!btn) {
        btn = arg
            ? nav.querySelector('.bos-nav-action[data-bos-action="' + name + '"][data-bos-arg="' + arg + '"]')
            : nav.querySelector('.bos-nav-action[data-bos-action="' + name + '"]');
    }
    if (btn) {
        btn.classList.add('is-active');
        btn.setAttribute('aria-current', 'true');
        const gid = btn.getAttribute('data-bos-group');
        if (gid) {
            const group = nav.querySelector('[data-bos-group="' + gid + '"]');
            if (group) group.classList.add('has-active');
        }
    }
}

/* [REPAIR 2026-11-04] Kosa la action LISIONEKANE KIMYA.
   Kabla: `catch (e) { console.warn(...) }` — mtumiaji hakiona chochote na
   promise rejection (switchMode ni async) haikamatwi kabisa. Sasa: console +
   toast inayoonekana, na makosa ya async yanakamatwa. */
function reportActionError(name, e) {
    const msg = (e && (e.message || e.code)) || String(e || '');
    console.warn('[BOS] action imeshindikana:', name, msg);
    const text = T('bos_action_failed', 'Kitendo hiki hakikufanikiwa') + (msg ? ': ' + msg : '');
    try {
        if (typeof window.skhToast === 'function') { window.skhToast(text, 'error', 6000); return; }
    } catch (err) { }
    try { alert(text); } catch (err2) { }
}

function runAction(name, arg) {
    const fn = ACTIONS[name];
    if (!fn) { console.warn('[BOS] action isiyojulikana:', name); return; }
    // Kikundi cha action kifunguke (hali ya sidebar).
    try {
        const item = findAction(name, arg);
        let gid = null;
        if (item) {
            const g = BUSINESS_OS_NAV.find(x => itemsOfGroup(x).indexOf(item) !== -1);
            gid = g ? g.id : null;
        }
        if (gid) {
            const nav = document.getElementById('bosSidebar');
            if (nav) {
                const openNow = currentOpenGroupId(nav);
                if (!openNow || openNow !== gid) { applyOpenGroup(gid); writeOpenGroup(gid); }
            }
        }
    } catch (e) { }
    try { markActionActive(name, arg); } catch (e) { }
    let out;
    try { out = fn(arg); }
    catch (e) { return reportActionError(name, e); }
    if (out && typeof out.then === 'function') return out.catch(e => reportActionError(name, e));
    return out;
}

/* tab + action kwa mpigo (item yenye zote mbili). */
function navGo(tab, action, arg) {
    try { if (typeof window.switchDashTab === 'function') window.switchDashTab(tab); } catch (e) { }
    if (action) return runAction(action, arg);
}

/* ---------- kikundi: kufungua / kufunga (ACCORDION — kimoja tu wazi) ----------
   Kubonyeza kichwa cha kikundi HAKUNA navigation: kinaonyesha au kinaficha
   sub-buttons zake pekee. Sub-button ndiyo inayobadilisha ukurasa. */
function toggleGroup(id, ev) {
    // MUHIMU (simu/tablet): 18-cockpit.js ina click listener kwenye `document`
    // unaofunga drawer kwa KILA kitufe kisicho na class `side-menu-link`.
    // Kichwa cha kikundi ni kitufe cha kufungua sub-buttons — si navigation —
    // hivyo kinazuia tukio lisifike kwenye listener huyo; la sivyo drawer
    // inafungwa na mtumiaji haoni sub-buttons zilizofunguliwa.
    if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
    const nav = document.getElementById('bosSidebar');
    if (!nav) return;
    const group = nav.querySelector('[data-bos-group="' + id + '"]');
    if (!group) return;
    const willOpen = group.classList.contains('is-collapsed');
    applyOpenGroup(willOpen ? id : null);
    writeOpenGroup(willOpen ? id : null);
    // Kitufe kilichogusa kikundi kionekane (mf. kikundi cha mwisho)
    if (willOpen) {
        try {
            const sc = document.getElementById('bosNavScroll');
            const gb = group.getBoundingClientRect();
            const sb = sc.getBoundingClientRect();
            if (gb.bottom > sb.bottom) sc.scrollTop += (gb.bottom - sb.bottom) + 8;
            else if (gb.top < sb.top) sc.scrollTop -= (sb.top - gb.top) + 8;
        } catch (e) { }
    }
    updateScrollHint();
}

/* ---------- tafuta moduli ---------- */
function filterNav(query) {
    const q = String(query || '').trim().toLowerCase();
    const nav = document.getElementById('bosSidebar');
    if (!nav) return;
    let visible = 0;
    nav.querySelectorAll('.bos-nav-group').forEach(group => {
        let groupHits = 0;
        group.querySelectorAll('.bos-nav-item').forEach(item => {
            const hay = item.getAttribute('data-bos-search') || item.textContent.toLowerCase();
            const hit = !q || hay.indexOf(q) !== -1;
            item.classList.toggle('is-filtered-out', !hit);
            if (hit) groupHits++;
        });
        const groupTitle = (group.querySelector('.bos-nav-group-title-text') || {}).textContent || '';
        const titleHit = !!q && groupTitle.toLowerCase().indexOf(q) !== -1;
        group.classList.toggle('is-filtered-out', q ? (groupHits === 0 && !titleHit) : false);
        if (q && (groupHits > 0 || titleHit)) {
            group.classList.remove('is-collapsed');
            const toggle = group.querySelector('[data-bos-group-toggle]');
            if (toggle) toggle.setAttribute('aria-expanded', 'true');
        }
        visible += groupHits;
    });
    nav.classList.toggle('is-searching', !!q);
    // Baada ya kutafuta: rudi kwenye accordion (kikundi kimoja wazi)
    if (!q) applyOpenGroup(resolveOpenGroup());
    const empty = document.getElementById('bosNavEmpty');
    if (empty) empty.style.display = (q && visible === 0) ? 'block' : 'none';
    updateScrollHint();
}

/* ---------- init ---------- */
/* ============================================================================
   [REPAIR 2026-11-04] CHROME YA SOKO KUU ISIINGILIANE NA BUSINESS OS
   ----------------------------------------------------------------------------
   `81-absolute-one-ui-live.css` + `61-full-system-repair.js` hurudisha upau wa
   chini wa mnunuzi (`.bottom-area-wrapper` pamoja na FAB ya "+") kila baada ya
   muda. Upau huo ni `position:fixed` (z-index 4000–6900), hivyo ulifunika
   sehemu ya chini ya workspace ya Business OS — vitufe na mistari ya majedwali
   vilifichwa.

   Hapa tunausimamia kwa HALI HALISI: unaonekana tu pale dashboardViews
   inavyoonekana. `61-full-system-repair.js` ina latch kwenye `isDashboardMode()`
   (`body.classList.contains('skh-mode-dashboard')`) hivyo `body.skh-mode-buyer`
   hairejelei baada ya kuingia dashboard; kwa kupima kuonekana kwa dashboardViews
   badala ya class ya body, Soko Kuu (buyer) HAUATHIRIKI.
   ========================================================================== */
function syncBuyerChrome() {
    try {
        const ftr = document.querySelector('.bottom-area-wrapper');
        const dv = document.getElementById('dashboardViews');
        if (!ftr || !dv) return;
        const dashVisible = getComputedStyle(dv).display !== 'none';
        const bosMounted = !!document.querySelector('.bos-shell');
        /* `css/01-core.css` ina `.bottom-area-wrapper { display:flex !important }`,
           hivyo inline style haitoshi — tunaweka alama kwenye body na CSS yetu
           (52-business-os-shell.css §4.9) ndiyo inayoficha kwa specificity kubwa. */
        const body = document.body;
        if (dashVisible && bosMounted) {
            if (body.dataset.bosChrome !== 'hide') body.dataset.bosChrome = 'hide';
        } else if (body.dataset.bosChrome === 'hide') {
            delete body.dataset.bosChrome;
        }
    } catch (e) { }
}

function watchBuyerChrome() {
    syncBuyerChrome();
    if (window.__bosChromeObs) return;
    try {
        const obs = new MutationObserver(function () { syncBuyerChrome(); });
        const dv = document.getElementById('dashboardViews');
        if (dv) obs.observe(dv, { attributes: true, attributeFilter: ['style', 'class'] });
        // Upau wenyewe: modules nyingine huuweka `display:flex` upya (style attribute),
        // hivyo tunausikiliza pia ili usiingiliane na Business OS.
        const ftr = document.querySelector('.bottom-area-wrapper');
        if (ftr) obs.observe(ftr, { attributes: true, attributeFilter: ['style', 'class'] });
        obs.observe(document.body, { attributes: true, attributeFilter: ['class', 'data-mode'] });
        window.__bosChromeObs = obs;
    } catch (e) { }
}

function initShell() {
    // Huitwa kila shell inapochorwa upya (mf. baada ya kuhifadhi mipangilio),
    // kwa hiyo hakuna flag ya "mara moja" hapa — ni idempotent.
    const nav = document.getElementById('bosSidebar');
    if (!nav) return;

    // Skroli: ishara ya scroll + kuhakikisha eneo la menyu linaskroli kikamilifu.
    const sc = document.getElementById('bosNavScroll');
    if (sc && !sc.dataset.bosScrollBound) {
        sc.addEventListener('scroll', updateScrollHint, { passive: true });
        sc.dataset.bosScrollBound = '1';
        // Ukubwa hubadilika (drawer ya simu, rotation, accordion) — husasisha ishara.
        if (typeof ResizeObserver === 'function') {
            try {
                if (window.__bosScrollRO) { try { window.__bosScrollRO.disconnect(); } catch (e) { } }
                window.__bosScrollRO = new ResizeObserver(function () { updateScrollHint(); });
                window.__bosScrollRO.observe(sc);
                const wrap = sc.parentElement;
                if (wrap) window.__bosScrollRO.observe(wrap);
            } catch (e) { }
        }
    }
    if (!window.__bosResizeBound) {
        window.addEventListener('resize', function () { try { updateScrollHint(); } catch (e) { } });
        window.__bosResizeBound = true;
    }
    // Vikundi vyote: accordion (kimoja wazi) — huwekwa upya kila render.
    applyOpenGroup(resolveOpenGroup());
    updateScrollHint();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(updateScrollHint);

    // Tab ya kwanza: ile iliyokuwa hai, la sivyo `overview`.
    // autoOpen=false → kikundi alichokifungua mtumiaji mwenyewe kinabaki wazi.
    const active = window.activeDashboardTab || BUSINESS_OS_DEFAULT_TAB;
    syncActive(active, false);

    // switchDashTab ileile ya mfumo — tunaifunika (additive) ili hali ya sidebar
    // na kichwa cha ukurasa vibaki sawa. Hakuna tab logic inayobadilishwa.
    if (typeof window.switchDashTab === 'function' && !window.__bosSwitchWrapped) {
        const previous = window.switchDashTab;
        window.switchDashTab = function (tabName) {
            const from = window.activeDashboardTab;
            const out = previous.apply(this, arguments);
            try { syncActive(tabName); } catch (e) { }
            try {
                if (typeof window.skhSyncDashHash === 'function') {
                    window.skhSyncDashHash(skh.currentMode === 'driver' ? 'driver' : 'seller', tabName);
                }
            } catch (e) { }
            // [2026-11-06] Kitufe cha nyuma (simu/kivinjari) kirudi tab iliyotangulia
            // ndani ya Business OS, badala ya kutoka kwenye app. Tunatumia rundo
            // lililopo la 56-nav-back (skhNavPush) — hakuna mfumo mpya wa historia.
            try { pushTabHistory(from, tabName); } catch (e) { }
            return out;
        };
        window.__bosSwitchWrapped = true;
    }

    if (typeof window.skhRefreshDashBadges === 'function') {
        setTimeout(function () { window.skhRefreshDashBadges('seller'); }, 120);
    }

    // Esc hufunga drawer kwenye simu (accessibility)
    if (!window.__bosEscBound) {
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') window.skhCloseDashboardSidebar();
        });
        window.__bosEscBound = true;
    }
}

/* ---------- historia ya tabs (kitufe cha nyuma) ---------- */
let __bosRestoringTab = false;
let __bosTabSeq = 0;
function pushTabHistory(from, to) {
    if (__bosRestoringTab || !from || from === to) return;
    if (!document.getElementById('bosSidebar') || typeof window.skhNavPush !== 'function') return;
    window.skhNavPush({
        type: 'bostab', id: 'bostab:' + (++__bosTabSeq), raise: true,
        restore: function () {
            /* [REMEDIATION 2026-11-20] showForm() starts with closeModals(), and the overlay layers (79/81) close
               the TOP history step — which can be this tab step. Opening a form must never switch the tab. */
            if (window.__bosSuppressTabRestore) return;
            if (!document.getElementById('bosSidebar') || typeof window.switchDashTab !== 'function') return;
            __bosRestoringTab = true;
            try { window.switchDashTab(from); } finally { __bosRestoringTab = false; }
        }
    });
}

/* ---------- public API ---------- */
window.skhBOS = {
    build: '2026-11-03b',
    renderShell,
    initShell,
    syncActive,
    setHeader,
    runAction,
    toggleGroup,
    applyOpenGroup,
    scrollNav,
    updateScrollHint,
    filterNav,
    navModel: BUSINESS_OS_NAV,
    meta: TAB_META,
    tabs: allTabs()
};
window.skhBOSsyncBuyerChrome = syncBuyerChrome; /* kwa vipimo/tests */
window.skhBOSToggleGroup = toggleGroup;
window.skhBOSScrollNav = scrollNav;
window.skhBOSRunAction = runAction;
window.skhBOSNav = navGo;
window.skhBOSFilterNav = filterNav;

window.skhRenderBusinessOSShell = function (container) {
    if (!container) return false;
    container.innerHTML = renderShell();
    initShell();
    return true;
};

/* Live SW <-> EN shell re-render preserving active tab without page reload */
window.skhRerenderSellerShell = function () {
    const sb = document.getElementById('bosSidebar');
    if (!sb) return false;
    const host = document.getElementById('richDashboardContainer') || sb.closest('.bos-shell')?.parentElement;
    if (!host) return false;
    const curTab = window.activeDashboardTab || BUSINESS_OS_DEFAULT_TAB;
    const wasOpen = sb.classList.contains('active');
    __bosRestoringTab = true;
    try {
        host.innerHTML = renderShell();
        initShell();
        if (wasOpen) {
            const nextSb = document.getElementById('bosSidebar');
            if (nextSb) nextSb.classList.add('active');
        }
        if (typeof window.switchDashTab === 'function') {
            window.switchDashTab(curTab);
        }
    } finally {
        __bosRestoringTab = false;
    }
    return true;
};

// Kama shell itawekwa baadaye (mf. re-render), sync inaendelea kufanya kazi.
window.addEventListener('skh:bos-shell-ready', function () { try { initShell(); } catch (e) { } });
