/* ============================================================================
   shared/business-os-nav-model.mjs — SokoHai Seller Dashboard (Business OS)
   ---------------------------------------------------------------------------
   Single source of truth for the focused 8-section Seller Dashboard sidebar.

   1. Overview                 → tab: overview
   2. Products (submenu)       → All Products (my_products),
                                 Add New Product (openAddProduct),
                                 Categories (product_categories),
                                 Inventory / Stock (inventory)
   3. Orders                   → tab: seller_orders
   4. Delivery & Fulfillment   → tab: delivery_fulfillment
   5. Promotions               → tab: promotions
   6. Sales & Analytics        → submenu of existing analytics tabs
                                 (sales_insights, product_analytics,
                                  product_performance, demand_insights,
                                  product_compare)
   7. Earnings & Payments      → tab: expenses (reuses ledger + SokoPay)
   8. Store Settings           → tab: settings (+ Staff inside Settings)

   Top Dashboard Header Primary Actions (ONLY 2 — never duplicated in sidebar):
     • POS          → action: openPos
     • Add Product  → action: openAddProduct

   Excluded from Seller Sidebar (preserved globally via topnav/account menu):
     • SokoHai Dictionary (Kamusi ya SokoHai) — global Language Center & Account Menu
     • Notifications (Taarifa)                — global header bell (#skhNotifBtn)
     • Chat / Admin Control / Driver Fleet    — their dedicated global/role surfaces
     • POS                                    — top header primary action only
   ========================================================================== */

export const SELLER_TOP_ACTIONS = [
  { id: 'pos', action: 'openPos', label: 'POS', labelEn: 'POS', icon: 'calculator', variant: 'primary' },
  { id: 'add_product', action: 'openAddProduct', label: 'Ongeza Bidhaa', labelEn: 'Add Product', icon: 'plus', variant: 'secondary' }
];

export const BUSINESS_OS_NAV = [
  /* ------------------------------------------------------------------ 1 */
  {
    id: 'overview',
    num: 1,
    directTab: 'overview',
    label: 'Muhtasari',
    labelEn: 'Overview',
    icon: 'home',
    items: [
      { tab: 'overview', label: 'Muhtasari', labelEn: 'Overview', icon: 'home' }
    ]
  },

  /* ------------------------------------------------------------------ 2 */
  {
    id: 'products',
    num: 2,
    expandable: true,
    label: 'Bidhaa',
    labelEn: 'Products',
    icon: 'package',
    items: [
      { tab: 'my_products', label: 'Bidhaa Zote', labelEn: 'All Products', icon: 'package' },
      { action: 'openAddProduct', label: 'Ongeza Bidhaa Mpya', labelEn: 'Add New Product', icon: 'plus' },
      { tab: 'product_categories', label: 'Kategoria', labelEn: 'Categories', icon: 'tag' },
      { tab: 'inventory', label: 'Stoo / Hifadhi', labelEn: 'Inventory / Stock', icon: 'archive' }
    ]
  },

  /* ------------------------------------------------------------------ 3 */
  {
    id: 'orders',
    num: 3,
    directTab: 'seller_orders',
    label: 'Oda',
    labelEn: 'Orders',
    icon: 'inbox',
    items: [
      { tab: 'seller_orders', label: 'Oda', labelEn: 'Orders', icon: 'inbox' }
    ]
  },

  /* ------------------------------------------------------------------ 4 */
  {
    id: 'fulfillment',
    num: 4,
    directTab: 'delivery_fulfillment',
    label: 'Usafirishaji & Uwasilishaji',
    labelEn: 'Delivery & Fulfillment',
    icon: 'truck',
    items: [
      { tab: 'delivery_fulfillment', label: 'Usafirishaji & Uwasilishaji', labelEn: 'Delivery & Fulfillment', icon: 'truck' }
    ]
  },

  /* ------------------------------------------------------------------ 5 */
  {
    id: 'promotions',
    num: 5,
    directTab: 'promotions',
    label: 'Matangazo & Ofa',
    labelEn: 'Promotions',
    icon: 'bolt',
    items: [
      { tab: 'promotions', label: 'Matangazo & Ofa', labelEn: 'Promotions', icon: 'bolt' }
    ]
  },

  /* ------------------------------------------------------------------ 6 */
  {
    id: 'analytics',
    num: 6,
    expandable: true,
    label: 'Mauzo & Takwimu',
    labelEn: 'Sales & Analytics',
    icon: 'chart',
    items: [
      { tab: 'sales_insights', label: 'Maarifa ya Mauzo', labelEn: 'Sales Insights', icon: 'bolt' },
      { tab: 'product_analytics', label: 'Uchambuzi wa Bidhaa', labelEn: 'Product Analytics', icon: 'target' },
      { tab: 'product_performance', label: 'Utendaji wa Bidhaa', labelEn: 'Product Performance', icon: 'trophy' },
      { tab: 'demand_insights', label: 'Mahitaji ya Soko', labelEn: 'Demand Insights', icon: 'search' },
      { tab: 'product_compare', label: 'Linganisha Bidhaa', labelEn: 'Compare Products', icon: 'scales' }
    ]
  },

  /* ------------------------------------------------------------------ 7 */
  {
    id: 'earnings',
    num: 7,
    directTab: 'expenses',
    label: 'Mapato & Malipo',
    labelEn: 'Earnings & Payments',
    icon: 'bank',
    items: [
      { tab: 'expenses', label: 'Mapato & Malipo', labelEn: 'Earnings & Payments', icon: 'bank' }
    ]
  },

  /* ------------------------------------------------------------------ 8 */
  {
    id: 'settings',
    num: 8,
    directTab: 'settings',
    label: 'Mipangilio ya Duka',
    labelEn: 'Store Settings',
    icon: 'settings',
    items: [
      { tab: 'settings', label: 'Mipangilio ya Duka', labelEn: 'Store Settings', icon: 'settings' }
    ]
  }
];

/* Intentionally empty: POS lives strictly in SELLER_TOP_ACTIONS (no sidebar duplicate);
 * Dictionary & Notifications stay in global app navigation, not Seller sidebar. */
export const BUSINESS_OS_ACTIONS = [];

/* Sidebar exit control — returns to Soko Kuu (buyer marketplace). */
export const BUSINESS_OS_EXIT = {
  action: 'switchModeBuyer',
  label: 'Rudi Soko Kuu',
  labelEn: 'Back to Market',
  icon: 'arrow-left'
};

export const BUSINESS_OS_DEFAULT_TAB = 'overview';

/* ---------- helpers ---------- */
export function itemsOfGroup(group) {
  if (!group) return [];
  if (Array.isArray(group.subgroups) && group.subgroups.length) {
    return group.subgroups.reduce((list, sg) => list.concat(sg.items || []), []);
  }
  return group.items || [];
}

export function allTabs() {
  return BUSINESS_OS_NAV.reduce((list, group) => {
    itemsOfGroup(group).forEach(item => { if (item.tab && list.indexOf(item.tab) === -1) list.push(item.tab); });
    return list;
  }, []);
}

export function allItems() {
  const out = [];
  BUSINESS_OS_NAV.forEach(group => itemsOfGroup(group).forEach(item => out.push({ group: group.id, item })));
  return out;
}

export function groupOfTab(tab) {
  const group = BUSINESS_OS_NAV.find(g => g.directTab === tab || itemsOfGroup(g).some(i => i.tab === tab));
  return group ? group.id : null;
}

export function findItem(tab) {
  for (const group of BUSINESS_OS_NAV) {
    const hit = itemsOfGroup(group).find(i => i.tab === tab);
    if (hit) return hit;
  }
  return null;
}

export function findAction(action, arg) {
  for (const group of BUSINESS_OS_NAV) {
    const hit = itemsOfGroup(group).find(i => i.action === action && (arg === undefined || i.arg === arg));
    if (hit) return hit;
  }
  return null;
}

export function allActions() {
  const list = [];
  BUSINESS_OS_NAV.forEach(g => itemsOfGroup(g).forEach(i => { if (i.action) list.push(i.action); }));
  BUSINESS_OS_ACTIONS.forEach(a => list.push(a.action));
  list.push(BUSINESS_OS_EXIT.action);
  return list.filter((v, i, a) => a.indexOf(v) === i);
}

export function topActions() {
  return SELLER_TOP_ACTIONS.map(a => a.action);
}

export function moduleIds() {
  return BUSINESS_OS_NAV.map(g => g.id);
}
