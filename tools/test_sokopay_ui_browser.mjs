// [SOKOPAY UI 2026-12-12] Real index.html markup + all CSS in Chromium (loopback product_preview_server.mjs, which serves
// index.html WITHOUT scripts). Loads the actual toggleSokoPayTab handler from js/app/21-sokopay.js and the shell module.
// Money values are written the way updateSokoPayUIBalances (17-hub.js) writes them; transaction rows use the shape
// renderSokoPayTransactions builds. Nothing here talks to Firebase.
//   node tools/product_preview_server.mjs &  node tools/test_sokopay_ui_browser.mjs   (SOKOPAY_SCREENSHOT_DIR=<dir>)
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const origin = 'http://127.0.0.1:4174';
const shots = process.env.SOKOPAY_SCREENSHOT_DIR || '';
const sokopaySource = fs.readFileSync(new URL('../js/app/21-sokopay.js', import.meta.url), 'utf8');
const toggleStart = sokopaySource.indexOf('window.toggleSokoPayTab = function(tab) {');
const toggleEnd = sokopaySource.indexOf('\n\nwindow.toggleSokoPayInternalSetupFields', toggleStart);
assert(toggleStart >= 0 && toggleEnd > toggleStart, 'real SokoPay tab handler is extractable');
const toggleSource = sokopaySource.slice(toggleStart, toggleEnd);
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE || undefined });
let passed = 0;
const ok = (c, m) => { assert(c, m); passed++; };

async function prepare(page) {
  await page.route('**/tools/fixtures/product-preview-start.mjs', r => r.fulfill({ contentType: 'text/javascript', body: '// none' }));
  await page.goto(origin + '/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    document.querySelector('#skhBootSplash')?.remove();
    document.documentElement.classList.remove('skh-booting');
    window.__calls = [];
    window.skh = {};
    ['syncSokoPayRealtimeData', 'renderSokoPayTransactions', 'spRenderSavedItems', 'loadSokoPayInternalDisputes', 'loadSokoPayInternalSettingsData'].forEach(n => { window[n] = () => {}; });
    ['spScanQr', 'openSokoPayDeposit', 'requestWithdrawal', 'doLogout', 'openNotifications', 'closeModals'].forEach(n => { window[n] = () => window.__calls.push(n); });
    const f = document.getElementById('sokopayForm'); f.style.display = 'block';
    // open the same way the app does: every hidden ancestor (the form-box overlay) becomes visible
    // exactly what window.showForm('sokopayForm') does (13-form-edit / 06-navigation): plusMenu overlay on, mainMenu off
    const pm = document.getElementById('plusMenu'); if (pm) pm.style.display = 'flex';
    const mm = document.getElementById('mainMenu'); if (mm) mm.style.display = 'none';
    for (let el = f.parentElement; el && el !== document.body; el = el.parentElement) { if (getComputedStyle(el).display === 'none') el.style.display = el.classList.contains('overlay-menu') ? 'flex' : 'block'; }
    // what updateSokoPayUIBalances writes (17-hub.js)
    const put = (id, v) => { document.getElementById(id).innerText = v; };
    put('spKpiWallet', 'TZS 1,250,000'); put('spKpiEscrow', 'TZS 480,000'); put('spKpiPending', 'TZS 0'); put('spKpiCompleted', '12');
    put('spSidebarBalanceTop', 'TZS 1,250,000'); put('spSidebarBalance', 'TZS 1,250,000');
  });
  await page.addScriptTag({ url: origin + '/js/app/143-sokopay-shell.js' });
  await page.evaluate(code => { new Function(code)(); window.toggleSokoPayTab('overview'); }, toggleSource);
}

async function overflow(page, label) {
  const r = await page.evaluate(() => {
    const f = document.getElementById('sokopayForm'), w = document.getElementById('sokopayWorkspace');
    const bad = [...document.querySelectorAll('#sokopayWorkspace .sp-btn, #sokopayWorkspace .sp-kpi')].filter(el => el.getClientRects().length && el.scrollWidth > el.clientWidth + 1).map(el => el.textContent.trim().slice(0, 30));
    return { doc: document.documentElement.scrollWidth - innerWidth, form: f.scrollWidth - f.clientWidth, ws: w.scrollWidth - w.clientWidth, bad };
  });
  ok(r.doc <= 1 && r.form <= 1 && r.ws <= 1 && !r.bad.length, label + ' no horizontal overflow / clipped controls ' + JSON.stringify(r));
}

for (const [width, height] of [[320, 640], [360, 760], [375, 812], [390, 844], [430, 932], [768, 1024], [1024, 768], [1280, 800], [1440, 900], [1920, 1080]]) {
  const page = await browser.newPage({ viewport: { width, height } });
  await prepare(page);
  const L = width + 'px', mobile = width <= 1024;
  await overflow(page, L + ' overview');
  const tabs = ['overview', 'pay', 'lipa', 'create', 'track', 'transactions', 'help', 'disputes', 'settings'];
  for (const tab of tabs) {
    const state = await page.evaluate(t => {
      const ok = window.toggleSokoPayTab(t);
      const target = document.getElementById('sp' + t[0].toUpperCase() + t.slice(1) + 'Area');
      const visible = [...document.querySelectorAll('#sokopayWorkspace > [id^="sp"][id$="Area"]')].filter(e => getComputedStyle(e).display !== 'none');
      return { ok, targetVisible: !!target && getComputedStyle(target).display !== 'none', visible: visible.map(e => e.id), active: document.getElementById('spBtn_' + t)?.getAttribute('aria-current') };
    }, tab);
    ok(state.ok && state.targetVisible && state.visible.length === 1, L + ' real handler opens only ' + tab + ' area: ' + JSON.stringify(state));
    ok(state.active === 'page', L + ' sidebar announces active ' + tab);
  }
  const beforeInvalid = await page.evaluate(() => document.getElementById('spSettingsArea').style.display);
  ok(await page.evaluate(() => window.toggleSokoPayTab('not-a-tab')) === false
    && await page.evaluate(() => document.getElementById('spSettingsArea').style.display) === beforeInvalid,
    L + ' unknown tab does not blank the current screen');
  await page.evaluate(() => window.toggleSokoPayTab('overview'));
  const beforeAnchor = page.url();
  await page.evaluate(() => document.querySelector('#sokopayRightSidebar .sp-section-action-link').click());
  await page.waitForTimeout(80);
  ok(page.url() === beforeAnchor && await page.evaluate(() => getComputedStyle(document.getElementById('spTrackArea')).display !== 'none'),
    L + ' View all switches to Track without following a home/reload link');
  await page.evaluate(() => window.toggleSokoPayTab('overview'));
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#spBtn_overview')).backgroundColor === 'rgb(18, 148, 111)', null, { timeout: 2500 });
  const bottomHit = await page.evaluate(([w, h]) => { const el = document.elementFromPoint(w / 2, h - 20); return !!(el && el.closest('#sokopayForm')); }, [width, height]);
  if (mobile) ok(bottomHit, L + ' the bottom of the screen belongs to SokoPay (app navigation bar does not cover it)');

  const g = await page.evaluate(() => {
    const box = s => document.querySelector(s)?.getBoundingClientRect().toJSON();
    const kpis = [...document.querySelectorAll('.sp-kpi')].map(k => k.getBoundingClientRect().toJSON());
    return { menu: box('#spMenuBtn'), side: box('#sokopayLeftSidebar'), sideVis: getComputedStyle(document.querySelector('#sokopayLeftSidebar')).visibility,
      kpis, kpiVals: [...document.querySelectorAll('.sp-kpi-value')].map(v => v.textContent),
      active: document.querySelector('#spBtn_overview').getAttribute('aria-current'), activeBg: getComputedStyle(document.querySelector('#spBtn_overview')).backgroundColor,
      title: document.getElementById('spPageTitle').textContent, btnH: [...document.querySelectorAll('#spOverviewArea .sp-btn')].filter(b => b.getClientRects().length).map(b => b.getBoundingClientRect().height) };
  });
  ok(g.active === 'page' && g.title === 'Muhtasari', L + ' active page marked + title');
  ok(g.activeBg === 'rgb(18, 148, 111)', L + ' active item solid SokoPay green despite the inline colour ' + g.activeBg);
  ok(JSON.stringify(g.kpiVals) === JSON.stringify(['TZS 1,250,000', 'TZS 480,000', 'TZS 0', '12']), L + ' KPI values are exactly what the data layer wrote');
  const rows = new Set(g.kpis.map(k => Math.round(k.top))).size;
  const wsW = await page.evaluate(() => { const w = document.getElementById('sokopayWorkspace'), cs = getComputedStyle(w); return w.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); }); // container queries use the content box
  ok(width <= 340 ? rows === 4 : (wsW >= 860 ? rows === 1 : rows === 2), L + ' KPI grid follows the workspace width (' + Math.round(wsW) + 'px) rows=' + rows);
  ok(g.kpis.every(k => k.height <= 150), L + ' KPI cards stay compact ' + g.kpis.map(k => Math.round(k.height)));
  ok(g.btnH.every(h => h >= 36 && h <= 96), L + ' button heights in range ' + g.btnH.map(Math.round));

  if (mobile) {
    ok(g.menu && g.menu.width >= 36, L + ' menu button shown on mobile/tablet');
    ok(g.sideVis === 'hidden' || g.side.right <= 1, L + ' sidebar is off-canvas until opened (no pill top-bar)');
    await page.locator('#spMenuBtn').click();
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#sokopayLeftSidebar')).visibility === 'visible');
    await page.waitForFunction(() => document.querySelector('#sokopayLeftSidebar').getBoundingClientRect().left >= -1, null, { timeout: 3000 });
    const o = await page.evaluate(() => ({ side: document.querySelector('#sokopayLeftSidebar').getBoundingClientRect().toJSON(), ov: getComputedStyle(document.querySelector('#spDrawerOverlay')).opacity,
      exp: document.querySelector('#spMenuBtn').getAttribute('aria-expanded'), links: [...document.querySelectorAll('#sokopayLeftSidebar .sp-sidebar-link')].map(b => b.textContent.trim()),
      logout: !!document.querySelector('#spLogoutBtn')?.getClientRects().length }));
    ok(o.side.left >= -1 && o.side.width <= Math.min(300, width * 0.86) + 1 && o.ov === '1' && o.exp === 'true', L + ' drawer slides in with overlay ' + JSON.stringify(o.side));
    ok(['Muhtasari', 'Lipa', 'Lipa Moja kwa Moja', 'Unda Linki', 'Fuatilia', 'Miamala', 'Msaada', 'Migogoro', 'Mipangilio'].every(t => o.links.includes(t)) && o.logout, L + ' all nav items + logout in the drawer');
    const trap = await page.evaluate(() => {
      const root = document.querySelector('#sokopayLeftSidebar');
      const nodes = [...root.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
        .filter(el => el.getClientRects().length && el.getAttribute('aria-hidden') !== 'true');
      nodes.at(-1)?.focus();
      return { first: nodes[0]?.id || nodes[0]?.textContent.trim(), last: nodes.at(-1)?.id || nodes.at(-1)?.textContent.trim() };
    });
    await page.keyboard.press('Tab');
    ok(await page.evaluate(() => {
      const root = document.querySelector('#sokopayLeftSidebar');
      const nodes = [...root.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
        .filter(el => el.getClientRects().length && el.getAttribute('aria-hidden') !== 'true');
      return document.activeElement === nodes[0];
    }), L + ' Tab wraps to first focusable inside the modal drawer (' + JSON.stringify(trap) + ')');
    await page.keyboard.press('Shift+Tab');
    ok(await page.evaluate(() => document.activeElement === [...document.querySelectorAll('#sokopayLeftSidebar a[href], #sokopayLeftSidebar button:not([disabled]), #sokopayLeftSidebar input:not([disabled]), #sokopayLeftSidebar select:not([disabled]), #sokopayLeftSidebar textarea:not([disabled]), #sokopayLeftSidebar [tabindex]:not([tabindex="-1"])')].filter(el => el.getClientRects().length && el.getAttribute('aria-hidden') !== 'true').at(-1)), L + ' Shift+Tab wraps to last focusable');
    if (shots) await page.screenshot({ path: path.join(shots, `sokopay-${width}-drawer.png`) });
    await page.locator('#spBtn_transactions').click();
    await page.waitForFunction(() => !document.querySelector('#sokopayMainLayout').classList.contains('sp-drawer-open'));
    ok(await page.evaluate(() => document.getElementById('spPageTitle').textContent === 'Miamala' && document.querySelector('#spBtn_transactions').getAttribute('aria-current') === 'page'), L + ' navigating closes the drawer and updates the title');
    await page.locator('#spMenuBtn').click();
    await page.keyboard.press('Escape');
    ok(await page.evaluate(() => !document.querySelector('#sokopayMainLayout').classList.contains('sp-drawer-open')), L + ' Escape closes');
    await page.locator('#spMenuBtn').click();
    await page.mouse.click(width - 10, height / 2);
    ok(await page.evaluate(() => !document.querySelector('#sokopayMainLayout').classList.contains('sp-drawer-open')), L + ' tapping outside closes');
    await page.locator('#spMenuBtn').click();
    await page.evaluate(() => history.back());
    await page.waitForFunction(() => !document.querySelector('#sokopayMainLayout').classList.contains('sp-drawer-open'));
    ok(true, L + ' Back (Android/browser) closes the drawer');
  } else {
    ok(!g.menu || g.menu.width === 0, L + ' no menu button on desktop');
    ok(g.side.width >= 240 && g.sideVis === 'visible', L + ' sidebar shown');
    await page.locator('#spSidebarCollapse').click();
    await page.waitForTimeout(320); // width transition
    const c = await page.evaluate(() => ({ w: document.querySelector('#sokopayLeftSidebar').getBoundingClientRect().width,
      labelHidden: [...document.querySelectorAll('#sokopayLeftSidebar .sp-sidebar-link > span:not(.skh-ico)')].every(s => !s.getClientRects().length),
      titles: [...document.querySelectorAll('#sokopayLeftSidebar .sp-sidebar-link')].every(b => !!b.title), pressed: document.querySelector('#spSidebarCollapse').getAttribute('aria-pressed') }));
    ok(c.w <= 80 && c.labelHidden && c.titles && c.pressed === 'true', L + ' collapsed icon-only sidebar with tooltips ' + JSON.stringify(c));
    if (shots) await page.screenshot({ path: path.join(shots, `sokopay-${width}-collapsed.png`) });
    await page.locator('#spSidebarCollapse').click();
    await page.waitForTimeout(320);
    ok(await page.evaluate(() => document.querySelector('#sokopayLeftSidebar').getBoundingClientRect().width >= 240), L + ' expands again');
    await page.locator('#spBtn_transactions').click();
  }
  if (shots && !mobile) await page.screenshot({ path: path.join(shots, `sokopay-${width}-overview.png`) });

  // ---- Miamala: real-shaped rows -> table (desktop) / cards (<= 700px), filters
  await page.evaluate(() => {
    window.toggleSokoPayTab('transactions');
    window.__spTxRows = [
      { title: 'Simu A16', amount: -450000, status: 'held', date: new Date(Date.now() - 40 * 86400000).toISOString(), code: 'SP-82KF91', role: 'Buyer' },
      { title: 'Mauzo: Viatu', amount: 60000, status: 'completed', date: new Date(Date.now() - 2 * 86400000).toISOString(), code: '', role: 'Seller' },
      { title: 'POS Transaction', amount: 15000, status: 'pending', date: null, code: '', role: 'Shop' },
    ];
    window.spRenderTxList();
  });
  const t = await page.evaluate(() => ({
    head: !!document.querySelector('.sp-tx-head')?.getClientRects().length,
    rows: document.querySelectorAll('.sp-tx-row:not(.sp-tx-head)').length,
    badges: [...document.querySelectorAll('.sp-tx-row .sp-badge')].map(b => b.textContent),
    undated: [...document.querySelectorAll('.sp-tx-row')].some(r => r.textContent.includes('POS Transaction') && r.querySelector('.sp-tx-date').textContent === '—'),
    statusOpts: [...document.querySelectorAll('#spTxStatus option')].map(o => o.textContent),
  }));
  ok(t.rows === 3 && t.head === (width > 700), L + ' table on desktop, cards on mobile (head ' + t.head + ')');
  ok(JSON.stringify(t.badges) === JSON.stringify(['Escrow imefungwa', 'Imekamilika', 'Inasubiri']), L + ' Swahili status labels from real statuses ' + JSON.stringify(t.badges));
  ok(t.undated, L + ' undated record shows — (no invented "now")');
  ok(t.statusOpts.length === 4, L + ' status filter lists only statuses present ' + JSON.stringify(t.statusOpts));
  await page.locator('#spTxType').selectOption('Buyer');
  ok(await page.locator('.sp-tx-row:not(.sp-tx-head)').count() === 1, L + ' type filter');
  await page.locator('#spTxType').selectOption('');
  await page.locator('#spTxSearch').fill('sp-82');
  await page.waitForFunction(() => document.querySelectorAll('.sp-tx-row:not(.sp-tx-head)').length === 1);
  await page.locator('#spTxSearch').fill('');
  await page.locator('#spTxRange').selectOption('7');
  await page.waitForFunction(() => document.querySelectorAll('.sp-tx-row:not(.sp-tx-head)').length === 1);
  ok(true, L + ' search + date filters');
  await overflow(page, L + ' transactions');
  if (shots) await page.screenshot({ path: path.join(shots, `sokopay-${width}-transactions.png`) });

  // ---- buttons call the SAME existing handlers
  await page.evaluate(() => { window.toggleSokoPayTab('overview'); window.__calls = []; });
  for (const name of ['Weka Pesa', 'Toa Pesa']) await page.locator('#spOverviewArea .sp-btn', { hasText: name }).click();
  await page.locator('#spOverviewArea .sp-action-grid .sp-btn', { hasText: 'Skani QR' }).click();
  ok(JSON.stringify(await page.evaluate(() => window.__calls)) === JSON.stringify(['openSokoPayDeposit', 'requestWithdrawal', 'spScanQr']), L + ' action buttons keep their handlers');
  if (shots && mobile) await page.screenshot({ path: path.join(shots, `sokopay-${width}-overview.png`) });
  console.log('PASS ' + L);
  await page.close();
}
await browser.close();
console.log(`SOKOPAY UI BROWSER: ${passed} passed, 0 failed`);
