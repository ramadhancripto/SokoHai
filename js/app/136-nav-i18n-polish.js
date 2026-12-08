/* ============================================================================
 * js/app/136-nav-i18n-polish.js
 * ----------------------------------------------------------------------------
 * [NAV & I18N POLISH 2026-12-07]
 * Extends existing SokoHaiLMS (32-i18n.js / 64-i18n-core.js) — zero duplicate
 * dictionary or navigation engine:
 *   1. Pure single-language helpers: window.skhIsEn(), window.skhL(sw, en)
 *   2. Static [data-skh-sw][data-skh-en] live attribute & text translator
 *   3. Live SW <-> EN re-render hooks for Seller, Provider, Driver dashboards
 *      and open Transport/Services panels (zero reload required)
 *   4. One-click Role Switcher widget shared across Seller, Provider & Driver
 *   5. Real Firestore live sidebar badge counts (zero fabricated data)
 *   6. Clean shimmer skeleton & actionable empty-state HTML helpers
 *   7. Non-breaking hash route sync (#/seller/<tab>, #/provider/<tab>, #/driver/<tab>)
 *   8. Escape-key drawer close + mobile location-bar scroll-collapse
 * ============================================================================ */
import { skh } from './00-bootstrap.js';

(function () {
  'use strict';
  if (window.__skhNavI18nPolishInit) return;
  window.__skhNavI18nPolishInit = true;

  /* ---------- 1. Single-Language Helpers (delegating to SokoHaiLMS) ---------- */
  window.skhIsEn = function () {
    try {
      if (window.SokoHaiLMS && window.SokoHaiLMS.lang) {
        return String(window.SokoHaiLMS.lang).toLowerCase() === 'en';
      }
      const htmlLang = (document.documentElement.getAttribute('lang') || '').toLowerCase();
      if (htmlLang === 'en' || htmlLang.startsWith('en-')) return true;
      if (htmlLang === 'sw' || htmlLang.startsWith('sw-')) return false;
      return window.localStorage.getItem('sokohai_lang') === 'en';
    } catch (_) {
      return false;
    }
  };

  window.skhL = function (swText, enText) {
    return window.skhIsEn() ? String(enText == null ? swText : enText) : String(swText == null ? enText : swText);
  };

  const esc = (v) => (skh && skh.skhEscape
    ? skh.skhEscape(String(v == null ? '' : v))
    : String(v == null ? '' : v)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'));

  /* Seed missing Seller/Dashboard keys into existing SokoHaiLMS dictionary */
  function registerI18nKeys() {
    const LMS = window.SokoHaiLMS;
    if (!LMS || !LMS.dict || !LMS.dict.sw || !LMS.dict.en) return;
    const pairs = {
      bos_brand_sub: ['Dashibodi ya Muuzaji', 'Seller Dashboard'],
      bos_nav_label: ['Urambazaji wa Dashibodi ya Muuzaji', 'Seller Dashboard navigation'],
      bos_nav_sections: ['Sehemu za duka', 'Store sections'],
      bos_top_pos: ['POS', 'POS'],
      bos_top_add_product: ['Ongeza Bidhaa', 'Add Product'],
      bos_exit: ['Rudi Soko Kuu', 'Back to Market'],
      bos_close: ['Funga menyu', 'Close menu'],
      bos_menu: ['Fungua menyu', 'Open menu'],
      bos_search: ['Tafuta sehemu...', 'Search sections...'],
      bos_nav_empty: ['Hakuna sehemu inayolingana.', 'No matching section.'],
      bos_loading: ['Inapakia dashibodi...', 'Loading dashboard...'],
      bos_more_below: ['Kuna sehemu zaidi chini — sogeza', 'More sections below — scroll'],
      bos_more_below_short: ['Zaidi', 'More'],
      bos_role_owner: ['Mmiliki', 'Owner'],
      bos_role_staff: ['Mfanyakazi', 'Staff'],
      btn_back: ['Rudi nyuma', 'Go back'],
      btn_back_short: ['Rudi', 'Back'],
      bos_group_overview: ['Muhtasari', 'Overview'],
      bos_group_products: ['Bidhaa', 'Products'],
      bos_group_orders: ['Oda', 'Orders'],
      bos_group_fulfillment: ['Usafirishaji', 'Fulfillment'],
      bos_group_promotions: ['Matangazo & Ofa', 'Promotions'],
      bos_group_analytics: ['Mauzo & Takwimu', 'Sales & Analytics'],
      bos_group_earnings: ['Mapato & Malipo', 'Earnings & Payments'],
      bos_group_settings: ['Mipangilio ya Duka', 'Store Settings'],
      bos_nav_overview: ['Muhtasari', 'Overview'],
      bos_nav_my_products: ['Bidhaa Zote', 'All Products'],
      bos_nav_act_openAddProduct: ['Ongeza Bidhaa Mpya', 'Add New Product'],
      bos_nav_product_categories: ['Kategoria', 'Categories'],
      bos_nav_inventory: ['Stoo / Hifadhi', 'Inventory / Stock'],
      bos_nav_seller_orders: ['Oda', 'Orders'],
      bos_nav_delivery_fulfillment: ['Usafirishaji', 'Fulfillment'],
      bos_nav_promotions: ['Matangazo & Ofa', 'Promotions'],
      bos_nav_sales_insights: ['Maarifa ya Mauzo', 'Sales Insights'],
      bos_nav_product_analytics: ['Uchambuzi wa Bidhaa', 'Product Analytics'],
      bos_nav_product_performance: ['Utendaji wa Bidhaa', 'Product Performance'],
      bos_nav_demand_insights: ['Mahitaji ya Soko', 'Demand Insights'],
      bos_nav_product_compare: ['Linganisha Bidhaa', 'Compare Products'],
      bos_nav_expenses: ['Mapato & Malipo', 'Earnings & Payments'],
      bos_nav_settings: ['Mipangilio ya Duka', 'Store Settings'],
      bos_head_overview: ['Muhtasari', 'Overview'],
      bos_sub_overview: ['Muhtasari wa biashara kwa muda halisi', 'Real-time business summary'],
      bos_head_my_products: ['Bidhaa Zote', 'All Products'],
      bos_sub_my_products: ['Orodha na udhibiti wa bidhaa zako', 'List and manage your products'],
      bos_head_product_categories: ['Kategoria za Bidhaa', 'Product Categories'],
      bos_sub_product_categories: ['Panga na chuja bidhaa zako kwa kategoria', 'Organize and filter products by category'],
      bos_head_product_recycle_bin: ['Kikapu cha Muda', 'Recycle Bin'],
      bos_sub_product_recycle_bin: ['Bidhaa zilizohamishwa kwa muda', 'Temporarily removed products'],
      bos_head_seller_orders: ['Oda za Duka', 'Store Orders'],
      bos_sub_seller_orders: ['Fuatilia na shughulikia oda za wateja wako', 'Track and fulfill customer orders'],
      bos_head_delivery_fulfillment: ['Usafirishaji na Uwasilishaji', 'Delivery & Fulfillment'],
      bos_sub_delivery_fulfillment: ['Mizigo, uhamisho wa stoo na tokeni za makabidhiano', 'Shipments, stock transfers, and handover tokens'],
      bos_head_promotions: ['Matangazo na Ofa', 'Promotions'],
      bos_sub_promotions: ['Kuza bidhaa zako na dhibiti kampeni', 'Promote products and manage campaigns'],
      bos_head_product_analytics: ['Uchambuzi wa Bidhaa', 'Product Analytics'],
      bos_sub_product_analytics: ['Takwimu za kina za bidhaa zako', 'Detailed product metrics'],
      bos_head_product_performance: ['Utendaji wa Bidhaa', 'Product Performance'],
      bos_sub_product_performance: ['Bidhaa zinazouzwa zaidi', 'Top-selling products'],
      bos_head_sales_insights: ['Maarifa ya Mauzo', 'Sales Insights'],
      bos_sub_sales_insights: ['Mwenendo wa mauzo', 'Sales trends'],
      bos_head_demand_insights: ['Mahitaji ya Soko', 'Demand Insights'],
      bos_sub_demand_insights: ['Kile soko linahitaji', 'What customers are looking for'],
      bos_head_product_compare: ['Linganisha Bidhaa', 'Compare Products'],
      bos_sub_product_compare: ['Fananisha bidhaa kwa takwimu', 'Compare products side by side'],
      bos_head_inventory: ['Stoo na Hifadhi', 'Inventory & Stock'],
      bos_sub_inventory: ['Hali ya stoo na uhamishaji', 'Stock levels and transfers'],
      bos_head_expenses: ['Mapato na Malipo', 'Earnings & Payments'],
      bos_sub_expenses: ['Mapato, matumizi, madeni na SokoPay', 'Revenue, expenses, debts, and SokoPay'],
      bos_head_staff: ['Wafanyakazi na Ruhusa', 'Staff & Permissions'],
      bos_sub_staff: ['Timu, mahudhurio na mishahara', 'Team, attendance, and payroll'],
      bos_head_settings: ['Mipangilio ya Duka', 'Store Settings'],
      bos_sub_settings: ['Usanidi wa duka, sheria za stoo na timu', 'Store setup, stock rules, and team'],
      dt_waiting_pickup: ['Inasubiri Kuchukuliwa', 'Waiting for Pickup'],
      dt_auto_token: ['Hutengenezwa kiotomatiki dereva akifika dukani', 'Auto-generated when driver arrives at store'],
      dt_token_c_ph: ['Weka Tokeni C (mf. DL-XXXX)...', 'Enter Token C (e.g. DL-XXXX)...'],
      dt_verify_release: ['Hakiki na Achia', 'Verify & Release'],
      ov_title: ['Muhtasari wa Duka', 'Store Overview'],
      ov_sub: ['Takwimu zilizothibitishwa kutoka kwenye mfumo kwa muda halisi.', 'Verified real-time store metrics from your official records.'],
      ov_refresh: ['Sasisha', 'Refresh'],
      ov_retry: ['Jaribu tena', 'Try again'],
      ov_range_today: ['Leo', 'Today'],
      ov_range_week: ['Wiki hii', 'This week'],
      ov_range_month: ['Mwezi huu', 'This month'],
      ov_prev_day: ['jana', 'yesterday'],
      ov_prev_week: ['wiki iliyopita', 'last week'],
      ov_prev_month: ['mwezi uliopita', 'last month'],
      ov_kpi_gross: ['Jumla ya Mauzo', 'Gross Sales'],
      ov_kpi_net: ['Mauzo Halisi', 'Net Sales'],
      ov_kpi_orders: ['Oda Zilizokamilika', 'Completed Orders'],
      ov_kpi_cash: ['Fedha Taslimu', 'Cash Received'],
      ov_kpi_debt: ['Madeni ya Wateja', 'Customer Debts'],
      ov_kpi_expenses: ['Matumizi', 'Expenses'],
      ov_cash_sub: ['Malipo ya fedha taslimu', 'Received in cash'],
      ov_debt_sub: ['Deni na malipo ya awamu', 'Credit and installments'],
      ov_exp_sub: ['Kutoka daftari la duka', 'From store ledger'],
      ov_net_sub: ['Baada ya marejesho na kufutwa', 'After returns and voids'],
      ov_profit: ['Faida halisi', 'Net profit'],
      ov_profit_na: ['Haipatikani kwa uhakika kwa sasa.', 'Not reliably available yet.'],
      ov_profit_reason: ['Sababu: rekodi za mauzo hazina bei ya manunuzi ya wakati wa mauzo, hivyo faida haikadiriwi.', 'Reason: recorded sales do not include historical unit cost at time of sale, so profit is not guessed.'],
      ov_panel_alerts: ['Tahadhari za kipaumbele', 'Priority alerts'],
      ov_panel_cashiers: ['Mauzo kwa mfanyakazi', 'Sales by staff'],
      ov_panel_daily: ['Mauzo ya kila siku', 'Daily sales'],
      ov_panel_followers: ['Wafuasi', 'Followers'],
      ov_panel_inventory: ['Tahadhari za stoo', 'Inventory alerts'],
      ov_panel_pay: ['Mchanganyiko wa malipo', 'Payment mix'],
      ov_panel_pending: ['Kazi zinazosubiri', 'Pending items'],
      ov_panel_recent: ['Shughuli za hivi karibuni', 'Recent activity'],
      ov_panel_returns: ['Marejesho na madeni', 'Returns, refunds & debts'],
      ov_panel_slow: ['Bidhaa zisizouza', 'Slow-moving products'],
      ov_panel_top: ['Bidhaa zinazoongoza', 'Top products'],
      ov_panel_trend: ['Mwenendo wa biashara', 'Business trend'],
      ov_al_credit: ['Madeni ya wateja yanayodaiwa', 'Outstanding customer debts'],
      ov_al_offline: ['Mauzo ya POS yanayosubiri mtandao', 'Offline POS sales pending sync'],
      ov_al_ok: ['Hakuna tahadhari inayohitaji uangalizi kwa kipindi hiki.', 'No alerts need attention for this period.'],
      ov_al_open_ledger: ['Fungua Leja', 'Open Ledger'],
      ov_al_open_pos: ['Fungua POS', 'Open POS'],
      ov_al_open_stock: ['Fungua Stoo', 'Open Stock'],
      ov_al_pending_pay: ['Mauzo yanayosubiri uthibitisho wa malipo', 'Sales awaiting payment confirmation'],
      ov_al_po: ['Oda za manunuzi zinazosubiri', 'Pending purchase orders'],
      ov_al_refund: ['Marejesho ya fedha yanayosubiri', 'Pending refunds'],
      ov_al_stock: ['Bidhaa zilizo chini ya kiwango', 'Low-stock products'],
      ov_amount: ['Mauzo', 'Sales'],
      ov_qty: ['Idadi', 'Qty'],
      ov_product: ['Bidhaa', 'Product'],
      ov_new: ['mpya', 'new'],
      ov_cashiers_empty: ['Hakuna mauzo kwa mfanyakazi katika kipindi hiki.', 'No staff sales recorded in this period.'],
      ov_chart_aria: ['Chati ya mauzo kwa siku', 'Daily sales chart'],
      ov_chart_avg: ['Wastani kwa siku', 'Daily average'],
      ov_chart_best: ['Siku bora', 'Best day'],
      ov_chart_empty: ['Mfululizo wa kila siku haupatikani', 'Daily series unavailable'],
      ov_chart_empty_hint: ['Hakuna data ya kila siku iliyorekodiwa kwa kipindi hiki.', 'No daily breakdown was returned for this period.'],
      ov_chart_key: ['Jumla ya mauzo kwa siku', 'Gross sales per day'],
      ov_chart_orders: ['oda', 'orders'],
      ov_chart_total: ['Jumla', 'Total'],
      ov_error: ['Ripoti haikuweza kupakiwa', 'Could not load report'],
      ov_error_hint_safe: ['Hakuna namba iliyoonyeshwa kwa sababu ripoti halisi haijathibitishwa.', 'No numbers are shown because the verified report could not be reached.'],
      ov_followers: ['Wafuasi', 'Followers'],
      ov_followers_active: ['Hai', 'Active'],
      ov_followers_conv: ['Wanaonunua', 'Buyers'],
      ov_followers_new: ['wiki hii', 'this week'],
      ov_followers_repeat: ['Wanaorudia', 'Repeat'],
      ov_footnote: ['Kila kipimo kinatoka kwenye rekodi rasmi za mauzo, bidhaa na manunuzi; hakuna namba ya kubuni.', 'All metrics come from verified sales, inventory, and purchase records; no estimates are fabricated.'],
      ov_inv_empty: ['Hakuna bidhaa bado', 'No products yet'],
      ov_inv_empty_hint: ['Ongeza bidhaa ili tahadhari za stoo zianze kuonekana.', 'Add products to start tracking stock alerts.'],
      ov_inv_nocache: ['Orodha ya bidhaa haijapakiwa', 'Product list not loaded'],
      ov_inv_ok: ['Hakuna bidhaa iliyo chini ya kiwango cha tahadhari.', 'No products are below the low-stock threshold.'],
      ov_moves_adj: ['Marekebisho', 'Adjustments'],
      ov_moves_return: ['Marejesho', 'Returns'],
      ov_moves_sale: ['Idadi zilizouzwa', 'Units sold'],
      ov_pay_amount: ['Kiasi', 'Amount'],
      ov_pay_count: ['Idadi', 'Count'],
      ov_pay_empty: ['Hakuna malipo katika kipindi hiki.', 'No payments in this period.'],
      ov_pay_method: ['Njia', 'Method'],
      ov_pend_credit: ['Madeni ya wateja', 'Customer debts'],
      ov_pend_offline: ['Mauzo ya POS yaliyosubiri mtandao', 'Offline POS sales'],
      ov_pend_ok: ['Hakuna kazi inayosubiri kwa sasa.', 'No pending tasks right now.'],
      ov_pend_payments: ['Mauzo yanayosubiri malipo', 'Sales awaiting payment'],
      ov_pend_po: ['Oda za manunuzi zinazosubiri', 'Pending purchase orders'],
      ov_pend_refunds: ['Marejesho yanayosubiri kulipwa', 'Pending refunds'],
      ov_products_empty: ['Hakuna mauzo ya bidhaa katika kipindi hiki.', 'No product sales in this period.'],
      ov_qa_label: ['Vitendo vya haraka', 'Quick actions'],
      ov_qa_ledger: ['Leja Kuu', 'Ledger'],
      ov_qa_pos: ['POS — Uza', 'POS — Sell'],
      ov_qa_products: ['Bidhaa Zangu', 'My Products'],
      ov_qa_staff: ['Wafanyakazi', 'Staff'],
      ov_qa_stock: ['Stoo', 'Inventory'],
      ov_qa_transfer: ['Uhamisho wa Matawi', 'Branch Transfer'],
      ov_ret_amount: ['Kiasi', 'Amount'],
      ov_ret_credit: ['Marejesho yaliyowekwa kwa deni', 'Returns credited'],
      ov_ret_debt: ['Madeni yanayodaiwa', 'Outstanding debts'],
      ov_ret_refund_pending: ['Marejesho yanayosubiri', 'Pending refunds'],
      ov_ret_refunded: ['Marejesho yaliyolipwa', 'Refunded'],
      ov_ret_returned: ['Bidhaa zilizorejeshwa', 'Returned orders'],
      ov_ret_type: ['Aina', 'Type'],
      ov_ret_void: ['Mauzo yaliyofutwa', 'Voided sales'],
      ov_sale_all: ['Zote', 'All'],
      ov_sale_filter: ['Malipo', 'Payment'],
      ov_sale_filter_aria: ['Chuja mauzo kwa njia ya malipo', 'Filter sales by payment method'],
      ov_sale_id: ['Namba', 'ID'],
      ov_sale_pay: ['Malipo', 'Payment'],
      ov_sale_time: ['Muda', 'Time'],
      ov_sale_total: ['Kiasi', 'Amount'],
      ov_sales_empty: ['Hakuna mauzo yaliyorekodiwa bado', 'No sales recorded yet'],
      ov_sales_empty_hint: ['Mauzo ya POS yataonekana hapa mara tu utakapoanza kuuza.', 'POS sales will appear here once you make your first sale.'],
      ov_sales_error: ['Mauzo ya hivi karibuni hayakuweza kupakiwa', 'Recent sales could not be loaded'],
      ov_sales_filter_empty: ['Hakuna mauzo kwa chaguo hili la malipo', 'No sales for this payment filter'],
      ov_sales_filter_empty_hint: ['Badilisha chaguo la malipo kuona mauzo mengine.', 'Switch the payment filter to view other sales.'],
      ov_slow_empty: ['Hakuna bidhaa bado', 'No products yet'],
      ov_slow_nocache: ['Orodha ya bidhaa haijapakiwa', 'Product list not loaded'],
      ov_slow_none: ['mauzo 0', '0 sales'],
      ov_slow_ok: ['Kila bidhaa iliyo na stoo imeuza angalau mara moja katika kipindi hiki.', 'Every stocked product sold at least once in this period.'],
      ov_slow_stock: ['stoo', 'in stock'],
      ov_stock_left: ['zimebaki', 'left'],
      ov_trend_cash: ['Fedha taslimu', 'Cash'],
      ov_trend_net: ['Mauzo halisi', 'Net sales'],
      ov_trend_note: ['Ulinganisho: {cur} dhidi ya {prev}.', 'Comparison: {cur} vs {prev}.'],
      ov_trend_orders: ['Oda', 'Orders'],
      ov_trend_sales: ['Mauzo', 'Sales'],
      ov_unknown_cashier: ['Haijulikani', 'Unknown']
    };
    Object.keys(pairs).forEach((k) => {
      if (!LMS.dict.sw[k]) LMS.dict.sw[k] = pairs[k][0];
      if (!LMS.dict.en[k]) LMS.dict.en[k] = pairs[k][1];
    });
  }

  /* ---------- 2. Live [data-skh-sw][data-skh-en] Translator ---------- */
  window.skhApplyBiAttrs = function (root) {
    const en = window.skhIsEn();
    const scope = root || document;
    scope.querySelectorAll('[data-skh-sw][data-skh-en]').forEach((el) => {
      const val = el.getAttribute(en ? 'data-skh-en' : 'data-skh-sw');
      if (val != null) el.textContent = val;
    });
    scope.querySelectorAll('[data-skh-ph-sw][data-skh-ph-en]').forEach((el) => {
      const val = el.getAttribute(en ? 'data-skh-ph-en' : 'data-skh-ph-sw');
      if (val != null) el.setAttribute('placeholder', val);
    });
    scope.querySelectorAll('[data-skh-aria-sw][data-skh-aria-en]').forEach((el) => {
      const val = el.getAttribute(en ? 'data-skh-aria-en' : 'data-skh-aria-sw');
      if (val != null) el.setAttribute('aria-label', val);
    });
    scope.querySelectorAll('[data-skh-title-sw][data-skh-title-en]').forEach((el) => {
      const val = el.getAttribute(en ? 'data-skh-title-en' : 'data-skh-title-sw');
      if (val != null) el.setAttribute('title', val);
    });
  };

  /* ---------- 3. Shared Shimmer Skeleton & Empty-State Builders ---------- */
  window.skhSkeletonHtml = function (count) {
    const n = Math.max(1, Math.min(6, Number(count) || 3));
    let html = '<div class="skh-skel-list" role="status" aria-busy="true" aria-label="' + esc(window.skhL('Inapakia...', 'Loading...')) + '">';
    for (let i = 0; i < n; i++) {
      html += '<div class="skh-skel-card">'
        + '<div class="skh-skel-line w-60"></div>'
        + '<div class="skh-skel-line w-85"></div>'
        + '<div class="skh-skel-line w-40"></div>'
        + '</div>';
    }
    return html + '</div>';
  };

  window.skhEmptyStateHtml = function (opts) {
    opts = opts || {};
    const iconSvg = (window.skhNavIcon && opts.icon)
      ? window.skhNavIcon(opts.icon, 22)
      : '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 10h18"/></svg>';
    const cta = opts.ctaLabel
      ? `<button type="button" class="skh-dash-btn-primary skh-empty-cta" ${opts.ctaAttr || ''}>${esc(opts.ctaLabel)}</button>`
      : '';
    return `<div class="skh-empty-state">
      <div class="skh-empty-ico" aria-hidden="true">${iconSvg}</div>
      <b>${esc(opts.title || '')}</b>
      ${opts.desc ? `<p>${esc(opts.desc)}</p>` : ''}
      ${cta}
    </div>`;
  };

  /* ---------- 4. Unified One-Click Role Switcher ---------- */
  window.skhRoleSwitcherHtml = function (activeRole) {
    const L = window.skhL;
    const role = String(activeRole || 'seller');
    const items = [
      { id: 'buyer',    label: L('Soko Kuu', 'Marketplace') },
      { id: 'seller',   label: L('Muuzaji', 'Seller') },
      { id: 'provider', label: L('Huduma', 'Services') },
      { id: 'driver',   label: L('Usafiri', 'Transport') }
    ];
    const aria = L('Badili dashibodi haraka', 'Quick switch dashboard');
    return `<div class="skh-role-switch-wrap">
      <select class="skh-role-switch-select" aria-label="${esc(aria)}" data-skh-ignore-dirty="1" onchange="window.skhSwitchRoleQuick(this.value, '${esc(role)}', this)">
        ${items.map((it) => `<option value="${it.id}"${it.id === role ? ' selected' : ''}>${esc(it.label)}</option>`).join('')}
      </select>
    </div>`;
  };

  window.skhSwitchRoleQuick = function (nextRole, curRole, selEl) {
    if (!nextRole || nextRole === curRole) return;
    if (typeof window.skhCloseDashboardSidebar === 'function') window.skhCloseDashboardSidebar();
    if (typeof window.switchMode === 'function') {
      const res = window.switchMode(nextRole);
      Promise.resolve(res).finally(() => {
        // If switchMode was gated (e.g. seller setup incomplete), reset select back to actual mode
        if (selEl && skh && skh.currentMode && skh.currentMode !== nextRole) {
          selEl.value = skh.currentMode;
        }
      });
    }
  };

  /* ---------- 5. Real Firestore Live Sidebar Badge Counts ---------- */
  function setBadge(btnId, count) {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    let badge = btn.querySelector('.skh-sb-badge');
    const n = Number(count) || 0;
    if (n <= 0) {
      if (badge) badge.remove();
      return;
    }
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'skh-sb-badge';
      btn.appendChild(badge);
    }
    badge.textContent = n > 99 ? '99+' : String(n);
    badge.setAttribute('aria-label', String(n));
  }

  let _badgeSeq = 0;
  window.skhRefreshDashBadges = async function (role) {
    const uid = (skh && skh.currentUser && skh.currentUser.uid) || '';
    if (!uid || !skh.db || !skh.getDocs || !skh.collection || !skh.query || !skh.where) return;
    const seq = ++_badgeSeq;
    try {
      if (role === 'seller') {
        const ownerUid = (skh.currentUserData && skh.currentUserData.shopOwnerUid) || uid;
        const snap = await skh.getDocs(skh.query(
          skh.collection(skh.db, 'orders'),
          skh.where('sellerId', '==', ownerUid),
          skh.limit(60)
        )).catch(() => ({ docs: [] }));
        if (seq !== _badgeSeq) return;
        const openOrders = snap.docs.filter((d) => {
          const st = String((d.data() || {}).status || 'pending').toLowerCase();
          return ['pending', 'awaiting_payment', 'paid', 'held', 'processing', 'confirmed'].includes(st);
        }).length;
        setBadge('btnTab_seller_orders', openOrders);
      } else if (role === 'provider') {
        const [directSnap, openSnap, recOffSnap, notifSnap] = await Promise.all([
          skh.getDocs(skh.query(skh.collection(skh.db, 'requests'), skh.where('receiverId', '==', uid), skh.limit(40))).catch(() => ({ docs: [] })),
          skh.getDocs(skh.query(skh.collection(skh.db, 'requests'), skh.where('matchedProviderIds', 'array-contains', uid), skh.limit(40))).catch(() => ({ docs: [] })),
          skh.getDocs(skh.query(skh.collection(skh.db, 'offers'), skh.where('buyerId', '==', uid), skh.limit(60))).catch(() => ({ docs: [] })),
          skh.getDocs(skh.query(skh.collection(skh.db, 'notifications'), skh.where('userId', '==', uid), skh.limit(50))).catch(() => ({ docs: [] }))
        ]);
        if (seq !== _badgeSeq) return;
        const seenReq = new Set();
        directSnap.docs.concat(openSnap.docs).forEach((d) => {
          const r = d.data() || {};
          if (r.senderId !== uid && ['pending', 'quoted'].includes(String(r.status || 'pending'))) seenReq.add(d.id);
        });
        const pendingOffers = recOffSnap.docs.filter((d) => String((d.data() || {}).status || '') === 'pending').length;
        const unreadNotifs = notifSnap.docs.filter((d) => !(d.data() || {}).read).length;
        setBadge('pTab_requests', seenReq.size);
        setBadge('pTab_offers_received', pendingOffers);
        setBadge('pTab_notifications', unreadNotifs);
      } else if (role === 'driver') {
        const snap = await skh.getDocs(skh.query(
          skh.collection(skh.db, 'delivery_offers'),
          skh.where('agentId', '==', uid),
          skh.limit(60)
        )).catch(() => ({ docs: [] }));
        if (seq !== _badgeSeq) return;
        const openInv = snap.docs.filter((d) => ['invited', 'offered'].includes(String((d.data() || {}).status || ''))).length;
        setBadge('btnTab_quotes', openInv);
      }
    } catch (_) { /* silent: badges are non-blocking */ }
  };

  /* ---------- 6. Non-Breaking Hash Route Sync ---------- */
  window.skhSyncDashHash = function (role, tab) {
    try {
      if (!window.history || !window.history.replaceState) return;
      // Never disturb public entity deep links (/p/, /s/, /d/, /post/)
      if (/^\/(p|s|d|post)\//.test(location.pathname)) return;
      const next = role === 'buyer'
        ? (location.hash.startsWith('#/') ? '' : location.hash)
        : `#/${encodeURIComponent(role)}${tab ? '/' + encodeURIComponent(tab) : ''}`;
      if (next !== location.hash) {
        window.history.replaceState(window.history.state, '', location.pathname + location.search + next);
      }
    } catch (_) {}
  };

  /* ---------- 7. Live SW <-> EN Dashboard & Modal Re-render ---------- */
  let _rerenderBusy = false;
  function rerenderActiveViews() {
    if (_rerenderBusy) return;
    _rerenderBusy = true;
    try {
      registerI18nKeys();
      window.skhApplyBiAttrs(document);
      const mode = skh && skh.currentMode;
      const dashVis = (() => {
        const dv = document.getElementById('dashboardViews') || document.getElementById('richDashboardContainer');
        return !!(dv && dv.offsetParent !== null);
      })();
      if (dashVis && mode === 'seller' && typeof window.skhRerenderSellerShell === 'function') {
        window.skhRerenderSellerShell();
      } else if (dashVis && mode === 'provider' && typeof window.loadProviderDashboard === 'function') {
        const curTab = window.activeProviderTab || 'dashboard';
        window.loadProviderDashboard({ initialTab: curTab, preserveHistory: true });
      } else if (dashVis && mode === 'driver' && typeof window.loadDriverDashboard === 'function') {
        const curTab = window.activeDashboardTab || 'overview';
        window.loadDriverDashboard({ initialTab: curTab });
      }
      // Always refresh administrative location <select> placeholder labels (Transport + Service modals)
      if (typeof window.skhRefreshRideLocLabels === 'function') window.skhRefreshRideLocLabels();
      // Refresh Transport request modal tab list if open
      const rm = document.getElementById('rideRequestModal');
      if (rm && rm.style.display && rm.style.display !== 'none') {
        const myPane = document.getElementById('ridePaneMyRequests');
        if (myPane && myPane.style.display !== 'none' && typeof window.skhLoadMyTransportRequests === 'function') {
          window.skhLoadMyTransportRequests();
        }
      }
      // Refresh main account sidebar drawer if currently open
      const am = document.getElementById('sidebarMenuModal');
      if (am && am.style.display && am.style.display !== 'none' && typeof window.renderSokoHaiAccountMenu === 'function') {
        window.renderSokoHaiAccountMenu();
      }
      // Keep SokoPay profile chip name synced with signed-in display name or localized fallback
      const spName = document.getElementById('spSidebarUserName');
      if (spName) {
        const realName = skh && skh.currentUser && skh.currentUser.displayName;
        if (realName && String(realName).trim()) {
          spName.textContent = String(realName).trim();
          spName.setAttribute('data-user-content', '');
        }
      }
      // Rebuild Service request modal shell in new language if hidden, or refresh attrs + selects if visible
      const sm = document.getElementById('serviceRequestModal');
      if (sm && sm.style.display === 'none') {
        sm.remove(); // will rebuild cleanly in current language on next open
      } else if (sm && typeof window.skhApplyBiAttrs === 'function') {
        window.skhApplyBiAttrs(sm);
      }
    } catch (err) {
      console.warn('[nav-i18n-polish] rerender skipped:', err && err.message);
    } finally {
      setTimeout(() => { _rerenderBusy = false; }, 80);
    }
  }

  function wireLanguageHooks() {
    registerI18nKeys();
    window.skhApplyBiAttrs(document);
    window.skhI18nRerender = window.skhI18nRerender || [];
    if (!window.skhI18nRerender.some((h) => h && h._skhNavPolish)) {
      window.skhI18nRerender.push({ _skhNavPolish: true, sel: 'body', fn: rerenderActiveViews });
    }
    // Also observe <html lang="..."> changes so ANY language switch path triggers clean refresh
    if (!window.__skhLangObs && typeof MutationObserver === 'function') {
      let lastLang = document.documentElement.getAttribute('lang') || '';
      window.__skhLangObs = new MutationObserver(() => {
        const cur = document.documentElement.getAttribute('lang') || '';
        if (cur && cur !== lastLang) {
          lastLang = cur;
          setTimeout(rerenderActiveViews, 15);
        }
      });
      window.__skhLangObs.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    }
  }

  /* ---------- 8. Escape Key Drawer Close & Mobile Location Scroll-Collapse ---------- */
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const openSb = document.querySelector('.ct-sidebar.active');
    if (openSb && typeof window.skhCloseDashboardSidebar === 'function') {
      window.skhCloseDashboardSidebar();
    }
  });

  let _lastY = 0;
  let _scrollTick = false;
  window.addEventListener('scroll', () => {
    if (_scrollTick) return;
    _scrollTick = true;
    window.requestAnimationFrame(() => {
      _scrollTick = false;
      const locBar = document.getElementById('locationFilterBar');
      if (!locBar) return;
      if (window.innerWidth > 768 || (skh && skh.currentMode && skh.currentMode !== 'buyer')) {
        locBar.classList.remove('skh-loc-collapsed');
        return;
      }
      const y = window.scrollY || window.pageYOffset || 0;
      if (y > 90 && y > _lastY + 12) {
        locBar.classList.add('skh-loc-collapsed');
      } else if (y < 40 || y < _lastY - 12) {
        locBar.classList.remove('skh-loc-collapsed');
      }
      _lastY = y;
    });
  }, { passive: true });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wireLanguageHooks);
  } else {
    wireLanguageHooks();
  }
  // Re-register after 32-i18n settles if loaded asynchronously
  setTimeout(wireLanguageHooks, 350);
})();
