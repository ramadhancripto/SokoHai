#!/usr/bin/env node
/* Seller Dashboard (Business OS) contract â€” Focused 8-section sidebar + 2 top actions.
   - Verifies exact 8 seller-only sections:
     1. Overview, 2. Products (expandable submenu: All Products, Add New Product,
     Categories, Inventory / Stock), 3. Orders, 4. Delivery & Fulfillment,
     5. Promotions, 6. Sales & Analytics (existing 5 analytics tabs),
     7. Earnings & Payments, 8. Store Settings.
   - Verifies NO Dictionary, NO Notifications, NO unrelated general nav, and NO
     duplicate POS entry inside the Seller sidebar.
   - Verifies top header exposes ONLY TWO primary actions: POS & Add Product.
   - Verifies global Dictionary & Notifications remain preserved outside Seller sidebar. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUSINESS_OS_NAV,
  BUSINESS_OS_ACTIONS,
  BUSINESS_OS_EXIT,
  SELLER_TOP_ACTIONS,
  allTabs,
  allActions,
  topActions,
  groupOfTab,
  moduleIds
} from '../shared/business-os-nav-model.mjs';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

const shell = read('js/app/110-business-os-shell.js');
const overview = read('js/app/111-business-os-overview.js');
const css = read('css/52-business-os-shell.css');
const dash = read('js/app/03-dashboard.js');
const tabs = read('js/app/10-dashboard-tabs.js');
const head = read('html/00-head.html');
const topnav = read('html/16-topnav.html');
const scripts = read('html/21-scripts.html');
const index = read('index.html');
const dictFile = read('js/app/71-visual-dictionary.js');

let passed = 0;
const fails = [];
const ok = (cond, name, extra) => cond ? passed++ : fails.push(name + (extra !== undefined ? ' â†’ ' + JSON.stringify(extra) : ''));

/* ---------- 1. Focused 8-section Seller sidebar ---------- */
ok(BUSINESS_OS_NAV.length === 8, '8 seller-only sidebar sections', BUSINESS_OS_NAV.length);
ok(JSON.stringify(moduleIds()) === JSON.stringify([
  'overview', 'products', 'orders', 'fulfillment', 'promotions', 'analytics', 'earnings', 'settings'
]), 'exact 8 section order', moduleIds());

const productsGrp = BUSINESS_OS_NAV.find(g => g.id === 'products');
ok(productsGrp && productsGrp.expandable === true, 'Products has expandable submenu');
ok(productsGrp && productsGrp.items.length === 4, 'Products submenu has 4 entries (All Products, Add New Product, Categories, Inventory / Stock)', productsGrp && productsGrp.items.length);
ok(productsGrp.items.some(i => i.tab === 'my_products'), 'Products > All Products');
ok(productsGrp.items.some(i => i.action === 'openAddProduct'), 'Products > Add New Product');
ok(productsGrp.items.some(i => i.tab === 'product_categories'), 'Products > Categories');
ok(productsGrp.items.some(i => i.tab === 'inventory'), 'Products > Inventory / Stock');

const REQUIRED_TABS = [
  'overview', 'my_products', 'product_categories', 'inventory',
  'seller_orders', 'delivery_fulfillment', 'promotions',
  'sales_insights', 'product_analytics', 'product_performance',
  'demand_insights', 'product_compare', 'expenses', 'settings'
];
const tabsInModel = allTabs();
REQUIRED_TABS.forEach(t => ok(tabsInModel.includes(t), 'tab ipo kwenye model: ' + t));
ok(new Set(tabsInModel).size === tabsInModel.length, 'hakuna tab rudufu');
ok(groupOfTab('inventory') === 'products', 'inventory iko chini ya Products');
ok(groupOfTab('expenses') === 'earnings', 'expenses iko chini ya Earnings & Payments');
ok(groupOfTab('seller_orders') === 'orders', 'seller_orders iko chini ya Orders');

/* ---------- 2. Removed from Seller Sidebar (no clutter / no duplicates) ---------- */
const sidebarActions = allActions();
ok(!sidebarActions.includes('openPos'), 'POS is NOT duplicated inside Seller sidebar', sidebarActions);
ok(!tabsInModel.includes('pos_page'), 'pos_page is NOT duplicated inside Seller sidebar');
ok(!sidebarActions.includes('skhOpenKamusi'), 'SokoHai Dictionary removed from Seller sidebar');
ok(!sidebarActions.includes('skhOpenAdminControlCenter'), 'Admin Control Center removed from Seller sidebar');
ok(!tabsInModel.includes('drivers') && !tabsInModel.includes('fleet'), 'Driver fleet tabs removed from Seller sidebar');
ok(BUSINESS_OS_ACTIONS.length === 0, 'no extra general-purpose footer buttons in Seller sidebar');
ok(!shell.includes('openNotifications()') && !shell.includes('openChatList()'), 'Notifications & Chat removed from Seller sidebar markup');
ok(BUSINESS_OS_EXIT.action === 'switchModeBuyer', 'Back to Market exit preserved');

/* ---------- 3. Global Dictionary & Notifications still exist globally ---------- */
ok(topnav.includes('openNotifications'), 'global header bell (Notifications) preserved');
ok(dictFile.includes('window.skhOpenKamusi = function'), 'global SokoHai Dictionary preserved');

/* ---------- 4. Top Seller Dashboard Actions: ONLY TWO (POS + Add Product) ---------- */
ok(SELLER_TOP_ACTIONS.length === 2, 'exactly 2 top primary Seller actions', SELLER_TOP_ACTIONS.length);
ok(JSON.stringify(topActions()) === JSON.stringify(['openPos', 'openAddProduct']), 'top actions are POS & Add Product', topActions());
ok(shell.includes('bosTopPrimaryActions') && shell.includes('SELLER_TOP_ACTIONS'), 'shell renders SELLER_TOP_ACTIONS in header');
ok(!shell.includes('id="bosRecycleBin"'), 'Recycle Bin removed from top action bar clutter (moved inside Products)');
ok(shell.includes('data-skh-top-back="1"'), 'Seller Dashboard header has top-left Back button');

/* ---------- 5. Shell scroll, accordion & legacy handlers ---------- */
ok(/id="btnTab_' \+ (?:item\.tab|esc\(group\.directTab\))/.test(shell), 'kila tab ina id btnTab_<tab>');
ok(/side-menu-link/.test(shell), 'class side-menu-link imehifadhiwa');
ok(/ct-sidebar/.test(shell) && /id="dashWorkspace"/.test(shell), 'containers za awali zimehifadhiwa');
ok(/ct-menu-toggle-btn/.test(shell), 'kitufe cha menyu (simu) kipo');
ok(/skhBOSToggleGroup/.test(shell) && /aria-expanded/.test(shell), 'vikundi vinakunjwa kwa ARIA');
ok(/skhBOSFilterNav/.test(shell), 'tafuta moduli inafanya kazi');
ok(/OPEN_KEY/.test(shell) && /resolveOpenGroup/.test(shell), 'accordion: kikundi kimoja huhifadhiwa kifaa');
ok(/function applyOpenGroup[\s\S]{0,500}is-collapsed/.test(shell), 'accordion: kikundi kimoja hufungwa kingine kifungukapo');
ok(/window\.skhBOSScrollNav|skhBOSScrollNav = scrollNav/.test(shell), 'kitufe cha ishara ya scroll kipo');
ok(/bosNavScrollHint/.test(shell) && /bos-nav-scroll-wrap/.test(shell), 'DOM: wrap + ishara ya scroll vipo');
ok(/function toggleGroup\(id, ev\)[\s\S]{0,600}stopPropagation/.test(shell), 'toggleGroup stops propagation on mobile drawer');
ok(/\.bos-nav-scroll\s*\{[^}]*overflow-y:\s*auto/.test(css), 'CSS: sidebar nav scrolls independently');
ok(/\.bos-nav-scroll\s*\{[^}]*min-height:\s*0/.test(css), 'CSS: scroller has min-height:0');
ok(!/#0F172A|#0f172a/.test(shell + css), 'hakuna background nyeusi (#0F172A) kwenye shell/css');

/* ---------- 6. Authoritative overview + fallback preserved ---------- */
ok(/wrapCallable\('posReports'\)/.test(overview), 'overview inatumia posReports (server)');
ok(!/Math\.random/.test(overview) && !/Math\.random/.test(shell), 'hakuna Math.random');
ok(/try \{ __bosShellHtml = window\.skhBOS\.renderShell\(\); \}/.test(dash), 'renderShell protected by try/catch');
ok(/52-business-os-shell\.css/.test(head) && /52-business-os-shell\.css/.test(index), 'CSS imesajiliwa');
ok(/110-business-os-shell\.js/.test(scripts) && /111-business-os-overview\.js/.test(scripts), 'modules zimesajiliwa');

if (fails.length) {
  console.log('BUSINESS OS SELLER CONTRACT: ' + passed + ' passed, ' + fails.length + ' FAILED');
  fails.forEach(f => console.log('  âœ— ' + f));
  process.exit(1);
}
console.log('BUSINESS OS SELLER CONTRACT: ' + passed + ' passed, 0 failed');

