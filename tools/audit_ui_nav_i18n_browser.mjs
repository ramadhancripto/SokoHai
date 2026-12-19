#!/usr/bin/env node
/**
 * Deep Live Single-Language-at-a-Time (SW <-> EN) + UI/Nav Browser Audit
 * Runs ONE Chromium instance with low-RAM flags against live local server + emulators.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:5055/';
const AUTH_HOST = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099'}`;
const FS_HOST = `http://${process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085'}`;
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-sokohai';
const OUT = path.join(root, 'audit-shots', 'v2');
fs.mkdirSync(OUT, { recursive: true });

// Known English UI words that MUST NOT leak when active language is 'sw'
// (Excludes proper brands/acronyms: SokoHai, SokoPay, POS, Escrow, URIS, TSh, TZS, QR, CVV, M-Pesa, CRDB, NMB, NBC, PBZ, Visa, Mastercard, OK, GPS, ID, TV, WhatsApp, SMS)
const EN_LEAK_RE = /\b(Add Product|Seller Dashboard|Logistics Hub|Operations|Cockpit|Incoming Requests|Requests Marketplace|Request Inbox|Active Shipments|Custody|Token Center|My Token Box|Fleet Status|Drivers Directory|Live Tracking|Revenue Trend|Performance Analytics|Booking Calendar|Escrow Summary|Reviews|Analytics|Dual Role|Active Jobs|Completed Jobs|Requests I Submitted|Offers Received|Notifications|Pickup Location|Destination Location|Available Balance|Escrow Locked|Live Tracking Feed|Quick Actions|Wallet Summary|Total Assets|Send Payment|Create Contract|Generate Token|Track Package|Go to Wallet|Verified Node|Welcome back!|Offline|Busy|Flexible|On-Site|Remote|Pickup ETA|Delivery ETA|Waiting For Pickup|VERIFY & RELEASE|TOTAL SALES|TOTAL PROFIT|TOTAL ORDERS|OUTSTANDING DEBT|TOTAL CUSTOMERS|FOLLOWERS|PROMOTED|Advertiser Studio|Recycle Bin|Direct Money|Merchant Pay|Quick Lipa|Request Money|Top Up Wallet|Code Search|Payout Account|ACCOUNT NUMBER|ACCOUNT NAME|RELEASE FUNDS|DISPUTE|Welcome, Executive|Stock Mode|Permissions|Instant Transfers|Total Received|Average Payout|INVENTORY VALUE|EXPECTED SALES VALUE|JOURNAL ENTRIES|RECEIVABLES|PAYABLES|NET PROFIT|UNRECONCILED|TOTAL SKUs|TOTAL STOCK UNITS|TOTAL STAFF|PRESENT TODAY|MONTHLY PAYROLL|TOP PERFORMER|Attendance Trend|Staff & Payroll|Active Disputes|Pending Review|Rejected Claims|Dispute Categories|High Risk Cases|Dispute Intelligence|Dispute Lifecycle|SokoPay Disputes Center|Back to Main Market|Back to Market|Select Region|Select District|Region first)\b/g;

// Known Swahili UI words that MUST NOT leak when active language is 'en'
const SW_LEAK_RE = /\b(Muhtasari|Bidhaa Zote|Ongeza Bidhaa|Oda za Duka|Usafirishaji|Matangazo|Mauzo & Takwimu|Mapato & Malipo|Mipangilio ya Duka|Rudi Soko Kuu|Dashibodi ya Muuzaji|Dashibodi ya Huduma|Kituo cha Huduma|Kituo cha Usafirishaji|Maombi Yanayoingia|Huduma Zangu|Kazi Zinazoendelea|Kazi Zilizokamilika|Maombi Niliyotuma|Ofa Zilizopokelewa|Taarifa & Arifa|Zana za Biashara|Kalenda ya Miadi|Mikataba|Migogoro|Omba Huduma|Chapisha Huduma|SokoPay Malipo|Kama Mtoa Huduma|Kama Mwombaji|Ombi Jipya|Maombi & Ofa|Eneo la kuchukulia|Eneo la kufikisha|Chagua Mkoa|Chagua Wilaya|Chagua Kata|Chagua mkoa|Kutokea wapi|Kufika wapi|Bajeti ya makadirio|Muda wa ombi|Tarehe ya kuchukua|Namba ya simu|Maelezo ya ziada|Ghairi na rudi|Tuma Ombi|Onyesha Upya|Inapakia|Hakuna oda|Hujatuma ombi|Hewani|Nina Kazi|Uendeshaji|Soko la Maombi|Kikasha cha Maombi|Sanduku la Tokeni|Hali ya Vyombo|Orodha ya Madereva|Ufuatiliaji|Sheria za Stoo|Ruhusa za Keshia|Hifadhi Usanidi|Karibu,|Karibu tena!|Rudi nyuma|Salio Linalopatikana|Escrow Iliyofungwa|Hatua za Haraka|Muhtasari wa Pochi|Jumla ya Mali|Fungua Pochi|Tuma Malipo|Unda Mkataba|Zalisha Tokeni|Fuatilia Mzigo|Unda Linki|Miamala Yangu|Kituo cha Migogoro|Hatua za Usuluhishi|Makundi ya Migogoro|Kitabu cha Miamala|Madeni ya Wateja|Udhibiti wa Stoo|Wafanyakazi & Mishahara|07 Des|Mtoa & Mwombaji|Mkoa \*|Wilaya \*|Kata \(hiari\))\b/g;

// Mixed bilingual parentheticals like "(Orders)", "(Clients)", "(Gross)", "(Coast)"
const BILINGUAL_PAREN_RE = /\((Orders|Promotions|Clients|Contracts|Earnings|Disputes|Notifications|Available|Busy|Offline|Flexible|On-Site|Remote \/ Online|Pickup Location|Destination Location|Requests I Submitted|Offers Received|Dual Role|Coast|Gross|Net|Followers|RETURNED|void|pending|units|Profit|Sales|Low stock|Debts|PERMISSIONS|SHERIA ZA STOO|NOTES|DISPUTE|Payout Account|ACCOUNT NUMBER|ACCOUNT NAME|Code Search|Merchant Pay|SEND DIRECT MONEY|Provider & Seeker|MATEJA|SUPPLIERS|KITABU CHA MIAMALA|Earnings & Costs|EDIT|Mlolongo wa Mahakama|Kesi Zako Halisi|Mfano wa Kesi)\)/gi;

async function ensureDemoSeller() {
  const email = 'seller@demo.local';
  const password = 'Password123!';
  let res = await fetch(`${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true })
  });
  let body = await res.json();
  if (!res.ok) {
    res = await fetch(`${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, displayName: 'SokoHai Demo Store', returnSecureToken: true })
    });
    body = await res.json();
  }
  const uid = body.localId;
  await fetch(`${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer owner' },
    body: JSON.stringify({
      fields: {
        uid: { stringValue: uid },
        name: { stringValue: 'Amani Traders' },
        shopName: { stringValue: 'Amani Traders' },
        email: { stringValue: email },
        role: { stringValue: 'seller' },
        businessSetupComplete: { booleanValue: true },
        vehicleType: { stringValue: 'Kirikuu' },
        vehicleReg: { stringValue: 'T 421 DKA' }
      }
    })
  });
  return { email, password, uid };
}

async function collectVisibleText(page, rootSel = 'body') {
  return page.evaluate((sel) => {
    const rootEl = document.querySelector(sel) || document.body;
    const parts = [];
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let node;
    const isHidden = (el) => {
      if (!el || el.nodeType !== 1) return false;
      const tag = el.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'SVG' || tag === 'TEMPLATE') return true;
      if (el.hidden || el.getAttribute('aria-hidden') === 'true') return true;
      const st = window.getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) return true;
      return false;
    };
    while ((node = walker.nextNode())) {
      if (node.nodeType === 1) {
        if (isHidden(node)) {
          // Skip subtree? TreeWalker still visits children unless filtered — check ancestors below
          continue;
        }
        if (node.tagName === 'SELECT') {
          const opt = node.options[node.selectedIndex];
          if (opt && opt.text) parts.push(opt.text.trim());
        }
        if (node.tagName === 'INPUT' || node.tagName === 'TEXTAREA') {
          const ph = node.getAttribute('placeholder');
          if (ph && ph.trim()) parts.push(ph.trim());
        }
      } else if (node.nodeType === 3) {
        const txt = (node.nodeValue || '').trim();
        if (!txt) continue;
        let p = node.parentElement;
        let skip = false;
        while (p && p !== document.documentElement) {
          if (isHidden(p) || p.tagName === 'OPTION' || p.hasAttribute('data-user-content')) { skip = true; break; }
          p = p.parentElement;
        }
        if (!skip) parts.push(txt);
      }
    }
    return parts.join(' | ');
  }, rootSel);
}

function scanLeaks(screenName, lang, text) {
  const issues = [];
  const parens = [...new Set((text.match(BILINGUAL_PAREN_RE) || []))];
  if (parens.length) issues.push(`BILINGUAL_PAREN: ${parens.join(', ')}`);
  if (lang === 'sw') {
    const enHits = [...new Set((text.match(EN_LEAK_RE) || []))];
    if (enHits.length) issues.push(`EN_LEAK_IN_SW: ${enHits.join(', ')}`);
  } else {
    const swHits = [...new Set((text.match(SW_LEAK_RE) || []))];
    if (swHits.length) issues.push(`SW_LEAK_IN_EN: ${swHits.join(', ')}`);
  }
  return { screenName, lang, issues, sampleLen: text.length };
}

async function setLangLive(page, lang) {
  await page.evaluate((l) => {
    if (typeof window.skhSetLang === 'function') window.skhSetLang(l);
    else if (window.SokoHaiLMS && typeof window.SokoHaiLMS.setLang === 'function') window.SokoHaiLMS.setLang(l);
  }, lang);
  await page.waitForTimeout(450);
}

async function checkOverflow(page) {
  return page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
  }));
}

async function main() {
  const user = await ensureDemoSeller();
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--js-flags=--max-old-space-size=256']
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e && e.message || e)));

  const report = [];
  const structural = [];
  const shot = async (name) => page.screenshot({ path: path.join(OUT, name), fullPage: false });

  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => !!window.skh && typeof window.skhSetLang === 'function' && typeof window.skhL === 'function', { timeout: 25000 });
  await page.waitForTimeout(700);

  await page.evaluate(async ({ email, password }) => {
    await window.skh.signInWithEmailAndPassword(window.skh.auth, email, password);
  }, user);
  await page.waitForFunction(() => !!(window.skh && window.skh.currentUser && window.skh.currentUser.uid), { timeout: 15000 });
  await page.waitForTimeout(600);

  // --- 1. SELLER DASHBOARD (Desktop 1440x900) in SW and EN ---
  await setLangLive(page, 'sw');
  await page.evaluate(() => window.switchMode('seller'));
  await page.waitForSelector('#bosSidebar', { timeout: 15000 });
  await page.waitForTimeout(700);
  await shot('01-seller-desktop-sw.png');

  for (const tab of ['overview', 'seller_orders', 'delivery_fulfillment', 'promotions', 'settings', 'product_categories', 'inventory', 'ledger', 'payroll']) {
    await page.evaluate((t) => window.switchDashTab(t), tab);
    await page.waitForTimeout(400);
    const txt = await collectVisibleText(page, '#richDashboardContainer');
    report.push(scanLeaks(`seller:${tab}`, 'sw', txt));
  }
  await page.evaluate(() => window.switchDashTab('overview'));
  await page.waitForTimeout(300);

  // Live switch SW -> EN on Seller Dashboard (NO reload!)
  await setLangLive(page, 'en');
  await page.waitForTimeout(600);
  await shot('02-seller-desktop-en.png');
  const enOverviewMonth = await page.evaluate(() => (document.getElementById('richDashboardContainer') || {}).innerText || '');
  structural.push({ name: 'Seller EN overview date uses Dec (not Des)', ok: !/\b07 Des\b/.test(enOverviewMonth), detail: (enOverviewMonth.match(/\b07 [A-Za-z]+\b/) || ['none'])[0] });
  const sellerExitEn = await page.evaluate(() => (document.querySelector('#bosSidebar .bos-nav-exit') || {}).innerText?.trim() || '');
  structural.push({ name: 'Seller exit button unified as Back to Market', ok: /Back to Market$/i.test(sellerExitEn), detail: sellerExitEn });

  for (const tab of ['overview', 'seller_orders', 'delivery_fulfillment', 'promotions', 'settings', 'product_categories', 'inventory', 'ledger', 'payroll']) {
    await page.evaluate((t) => window.switchDashTab(t), tab);
    await page.waitForTimeout(400);
    const txt = await collectVisibleText(page, '#richDashboardContainer');
    report.push(scanLeaks(`seller:${tab}`, 'en', txt));
  }
  const sellerHash = await page.evaluate(() => location.hash);
  structural.push({ name: 'Seller hash route synced', ok: sellerHash === '#/seller/payroll', detail: sellerHash });

  // Verify Seller sidebar has role switcher & single-line Title Case & Add Product secondary style
  const sellerStyle = await page.evaluate(() => {
    const grp = document.querySelector('#bosSidebar .bos-nav-group-btn');
    const addBtn = document.getElementById('bosTopAction_add_product');
    const posBtn = document.getElementById('bosTopAction_pos');
    const exitBtn = document.querySelector('#bosSidebar .bos-nav-exit');
    const rs = document.querySelector('#bosSidebar .skh-role-switch-select');
    return {
      groupTextTransform: grp ? getComputedStyle(grp).textTransform : null,
      addBg: addBtn ? getComputedStyle(addBtn).backgroundColor : null,
      posBg: posBtn ? getComputedStyle(posBtn).backgroundColor : null,
      exitColor: exitBtn ? getComputedStyle(exitBtn).color : null,
      hasRoleSwitcher: !!rs,
      addLabelEn: addBtn ? addBtn.innerText.trim() : ''
    };
  });
  structural.push({ name: 'Seller group Title Case (no uppercase)', ok: sellerStyle.groupTextTransform === 'none', detail: sellerStyle.groupTextTransform });
  structural.push({ name: 'Seller POS primary vs Add Product secondary distinct', ok: sellerStyle.posBg !== sellerStyle.addBg, detail: `${sellerStyle.posBg} vs ${sellerStyle.addBg}` });
  structural.push({ name: 'Seller role switcher present', ok: sellerStyle.hasRoleSwitcher, detail: String(sellerStyle.hasRoleSwitcher) });

  // Live switch back EN -> SW and verify Add Product flips back to Swahili!
  await setLangLive(page, 'sw');
  await page.waitForTimeout(350);
  const addLabelSw = await page.evaluate(() => (document.getElementById('bosTopAction_add_product') || {}).innerText?.trim() || '');
  structural.push({ name: 'Live EN->SW flips Add Product button', ok: /Ongeza Bidhaa/i.test(addLabelSw), detail: addLabelSw });

  // --- 2. PROVIDER DASHBOARD (Dual Role) in SW and EN ---
  await page.evaluate(() => window.switchMode('provider'));
  await page.waitForSelector('#pTab_my_submitted_requests', { timeout: 10000 });
  await page.waitForTimeout(500);
  await page.evaluate(() => window.switchProviderDashTab('my_submitted_requests'));
  await page.waitForTimeout(550);
  await shot('03-provider-submitted-sw.png');

  // Privacy check: raw email NOT in sidebar profile chip
  const provChecks = await page.evaluate(() => {
    const sb = document.querySelector('.skh-fixed-sidebar');
    const sbText = sb ? sb.innerText : '';
    const iconCount = sb ? sb.querySelectorAll('.skh-sb-ico svg').length : 0;
    const wsCtas = [...document.querySelectorAll('#providerWorkspace .skh-ws-toolbar button')].map(b => b.innerText.trim());
    return {
      emailLeakedInSidebar: sbText.includes('@demo.local'),
      sidebarIconCount: iconCount,
      hasDuplicateToolbarCta: wsCtas.some(t => /Omba Huduma/i.test(t)),
      hasRoleSwitcher: !!(sb && sb.querySelector('.skh-role-switch-select'))
    };
  });
  structural.push({ name: 'Provider sidebar hides raw email', ok: !provChecks.emailLeakedInSidebar, detail: String(provChecks.emailLeakedInSidebar) });
  structural.push({ name: 'Provider sidebar has icons on links', ok: provChecks.sidebarIconCount >= 14, detail: `${provChecks.sidebarIconCount} icons` });
  structural.push({ name: 'Provider submitted tab has no duplicate toolbar CTA', ok: !provChecks.hasDuplicateToolbarCta, detail: String(provChecks.hasDuplicateToolbarCta) });

  for (const tab of ['dashboard', 'requests', 'my_submitted_requests', 'offers_received', 'notifications', 'active_tasks']) {
    await page.evaluate((t) => window.switchProviderDashTab(t), tab);
    await page.waitForTimeout(450);
    const txt = await collectVisibleText(page, '#richDashboardContainer');
    report.push(scanLeaks(`provider:${tab}`, 'sw', txt));
  }

  // Open Business Tools accordion and inspect SW + EN
  await page.evaluate(() => { const d = document.querySelector('.skh-fixed-sidebar details'); if (d) d.open = true; });
  await setLangLive(page, 'en');
  await page.evaluate(() => { const d = document.querySelector('.skh-fixed-sidebar details'); if (d) d.open = true; });
  await page.waitForTimeout(500);
  await page.evaluate(() => window.switchProviderDashTab('my_submitted_requests'));
  await page.waitForTimeout(500);
  await shot('04-provider-submitted-en.png');
  for (const tab of ['dashboard', 'requests', 'my_submitted_requests', 'offers_received', 'notifications', 'active_tasks']) {
    await page.evaluate((t) => window.switchProviderDashTab(t), tab);
    await page.waitForTimeout(450);
    const txt = await collectVisibleText(page, '#richDashboardContainer');
    report.push(scanLeaks(`provider:${tab}`, 'en', txt));
  }

  // Service Request Modal SW & EN
  await setLangLive(page, 'sw');
  await page.evaluate(() => window.skhOpenServiceRequestModal && window.skhOpenServiceRequestModal());
  await page.waitForSelector('#serviceRequestModal', { state: 'visible', timeout: 5000 });
  await page.waitForTimeout(300);
  report.push(scanLeaks('modal:service_request', 'sw', await collectVisibleText(page, '#serviceRequestModal')));
  await setLangLive(page, 'en');
  await page.waitForTimeout(300);
  report.push(scanLeaks('modal:service_request', 'en', await collectVisibleText(page, '#serviceRequestModal')));
  await shot('05-service-modal-en.png');
  await page.evaluate(() => { const m = document.getElementById('serviceRequestModal'); if (m) m.style.display = 'none'; });

  // --- 3. DRIVER / LOGISTICS DASHBOARD in SW and EN ---
  await setLangLive(page, 'sw');
  await page.evaluate(() => window.switchMode('driver'));
  await page.waitForSelector('#drvHubTitle', { timeout: 10000 });
  await page.waitForTimeout(500);
  await page.evaluate(() => window.switchDashTab('quotes'));
  await page.waitForTimeout(500);
  await shot('06-driver-quotes-sw.png');

  // Diagnostic: check if any stray close 'x' element sits near top-right of #dashWorkspace (1422, 108)
  const strayX = await page.evaluate(() => {
    const hits = [];
    for (const y of [96, 102, 108, 114, 120]) {
      const el = document.elementFromPoint(1422, y);
      if (el && el.textContent && el.textContent.trim().length <= 2 && /[×✕xX]/.test(el.textContent.trim())) {
        hits.push(`${el.tagName}#${el.id}.${el.className}="${el.textContent.trim()}"`);
      }
    }
    return [...new Set(hits)];
  });
  structural.push({ name: 'Driver quotes has no stray empty ad-badge close x', ok: strayX.length === 0, detail: strayX.length ? strayX.join(', ') : 'clean' });

  const drvIcons = await page.evaluate(() => document.querySelectorAll('.skh-fixed-sidebar .skh-sb-ico svg').length);
  structural.push({ name: 'Driver sidebar has icons on links', ok: drvIcons >= 10, detail: `${drvIcons} icons` });

  for (const tab of ['overview', 'quotes', 'cargo', 'fleet', 'finance']) {
    await page.evaluate((t) => window.switchDashTab(t), tab);
    await page.waitForTimeout(450);
    const txt = await collectVisibleText(page, '#richDashboardContainer');
    report.push(scanLeaks(`driver:${tab}`, 'sw', txt));
  }
  await setLangLive(page, 'en');
  await page.waitForTimeout(500);
  await page.evaluate(() => window.switchDashTab('quotes'));
  await page.waitForTimeout(500);
  await shot('07-driver-quotes-en.png');
  for (const tab of ['overview', 'quotes', 'cargo', 'fleet', 'finance']) {
    await page.evaluate((t) => window.switchDashTab(t), tab);
    await page.waitForTimeout(450);
    const txt = await collectVisibleText(page, '#richDashboardContainer');
    report.push(scanLeaks(`driver:${tab}`, 'en', txt));
  }

  // --- 4. TRANSPORT REQUEST MODAL in SW and EN ---
  await setLangLive(page, 'sw');
  await page.evaluate(() => window.skhOpenTransportRequestModal && window.skhOpenTransportRequestModal('new'));
  await page.waitForSelector('#rideRequestModal', { state: 'visible', timeout: 5000 });
  await page.waitForTimeout(350);
  await shot('08-transport-modal-sw.png');
  report.push(scanLeaks('modal:transport', 'sw', await collectVisibleText(page, '#rideRequestModal')));

  await setLangLive(page, 'en');
  await page.waitForTimeout(350);
  await shot('09-transport-modal-en.png');
  report.push(scanLeaks('modal:transport', 'en', await collectVisibleText(page, '#rideRequestModal')));
  await page.evaluate(() => { const m = document.getElementById('rideRequestModal'); if (m) m.style.display = 'none'; });

  // --- 4B. SOKOPAY MODAL in SW and EN ---
  await setLangLive(page, 'sw');
  await page.evaluate(() => window.openSokoPay && window.openSokoPay());
  await page.waitForSelector('#sokopayLeftSidebar', { state: 'visible', timeout: 8000 });
  await page.waitForTimeout(450);
  await shot('12-sokopay-sw.png');
  for (const spTab of ['overview', 'pay', 'create', 'track', 'transactions', 'help', 'disputes', 'settings', 'lipa']) {
    await page.evaluate((t) => window.toggleSokoPayTab && window.toggleSokoPayTab(t), spTab);
    await page.waitForTimeout(250);
    const txt = await collectVisibleText(page, '#sokopayForm, #sokopayModal');
    report.push(scanLeaks(`sokopay:${spTab}`, 'sw', txt));
  }
  await page.evaluate(() => window.toggleSokoPayTab && window.toggleSokoPayTab('overview'));
  await setLangLive(page, 'en');
  await page.waitForTimeout(450);
  await shot('13-sokopay-en.png');
  for (const spTab of ['overview', 'pay', 'create', 'track', 'transactions', 'help', 'disputes', 'settings', 'lipa']) {
    await page.evaluate((t) => window.toggleSokoPayTab && window.toggleSokoPayTab(t), spTab);
    await page.waitForTimeout(250);
    const txt = await collectVisibleText(page, '#sokopayForm, #sokopayModal');
    report.push(scanLeaks(`sokopay:${spTab}`, 'en', txt));
  }
  // Verify SokoPay profile name is visible dark ink (not white-on-white!)
  const spNameColor = await page.evaluate(() => {
    const el = document.getElementById('spSidebarUserName');
    return el ? getComputedStyle(el).color : '';
  });
  structural.push({ name: 'SokoPay sidebar username high contrast (not white)', ok: spNameColor !== 'rgb(255, 255, 255)', detail: spNameColor });
  await page.evaluate(() => window.closeModals && window.closeModals());
  await page.waitForTimeout(250);

  // --- 4C. BUYER MARKETPLACE NAV LABELS in SW and EN ---
  await setLangLive(page, 'sw');
  await page.evaluate(() => window.switchMode('buyer'));
  await page.waitForTimeout(500);
  const buyerNavSw = await page.evaluate(() => [...document.querySelectorAll('.bottom-nav-main .nav-tab')].slice(0, 5).map(e => e.innerText.trim()).join(' | '));
  structural.push({ name: 'Buyer nav pure Swahili (no Home/Chat)', ok: /Nyumbani/.test(buyerNavSw) && /Ujumbe/.test(buyerNavSw) && !/\bHome\b|\bChat\b/.test(buyerNavSw), detail: buyerNavSw });
  await shot('14-buyer-desktop-sw.png');

  await setLangLive(page, 'en');
  await page.waitForTimeout(450);
  const buyerNavEn = await page.evaluate(() => [...document.querySelectorAll('.bottom-nav-main .nav-tab')].slice(0, 5).map(e => e.innerText.trim()).join(' | '));
  structural.push({ name: 'Buyer nav pure English (Home + Chat)', ok: /Home/.test(buyerNavEn) && /Chat/.test(buyerNavEn), detail: buyerNavEn });
  const buyerHomeEnTxt = await collectVisibleText(page, '#buyerViews, .app-layout-wrapper');
  structural.push({ name: 'Buyer EN home has no "kupitia Escrow" leak', ok: !/kupitia Escrow/i.test(buyerHomeEnTxt), detail: /via Escrow/i.test(buyerHomeEnTxt) ? 'via Escrow' : 'checked' });
  await shot('15-buyer-desktop-en.png');

  // --- 5. MOBILE VIEWPORT (390x844) + DRAWER + ESCAPE CLOSE ---
  await page.setViewportSize({ width: 390, height: 844 });
  await setLangLive(page, 'sw');
  await page.evaluate(() => window.switchMode('provider'));
  await page.waitForTimeout(450);
  await page.evaluate(() => window.toggleDashboardSidebar && window.toggleDashboardSidebar());
  await page.waitForTimeout(350);
  await shot('10-provider-drawer-mobile-sw.png');
  const mobProvOv = await checkOverflow(page);
  structural.push({ name: 'Mobile 390x844 Provider no overflow', ok: !mobProvOv.overflow, detail: `${mobProvOv.sw}/${mobProvOv.cw}` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  const escClosed = await page.evaluate(() => !document.querySelector('.ct-sidebar.active'));
  structural.push({ name: 'Escape key closes mobile drawer', ok: escClosed, detail: String(escClosed) });

  await page.evaluate(() => window.switchMode('seller'));
  await page.waitForTimeout(450);
  await page.evaluate(() => window.toggleDashboardSidebar && window.toggleDashboardSidebar());
  await page.waitForTimeout(350);
  await shot('11-seller-drawer-mobile-sw.png');
  const mobSelOv = await checkOverflow(page);
  structural.push({ name: 'Mobile 390x844 Seller no overflow', ok: !mobSelOv.overflow, detail: `${mobSelOv.sw}/${mobSelOv.cw}` });
  await page.keyboard.press('Escape');

  // --- 6. TABLET VIEWPORT (768x1024) ---
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.waitForTimeout(300);
  const tabOv = await checkOverflow(page);
  structural.push({ name: 'Tablet 768x1024 Seller no overflow', ok: !tabOv.overflow, detail: `${tabOv.sw}/${tabOv.cw}` });

  // --- 7. SUMMARY ---
  const leakScreens = report.filter(r => r.issues.length > 0);
  const failedStruct = structural.filter(s => !s.ok);

  console.log('\n=== STRUCTURAL & UI CHECKS ===');
  for (const s of structural) console.log(`  ${s.ok ? 'PASS' : 'FAIL'} ${s.name} (${s.detail})`);

  console.log(`\n=== SINGLE-LANGUAGE AUDIT (${report.length} views checked across SW & EN) ===`);
  for (const r of report) {
    if (r.issues.length === 0) console.log(`  PASS [${r.lang.toUpperCase()}] ${r.screenName}`);
    else console.log(`  LEAK [${r.lang.toUpperCase()}] ${r.screenName} -> ${r.issues.join(' | ')}`);
  }

  console.log(`\n=== PAGE ERRORS: ${pageErrors.length} ===`);
  pageErrors.forEach(e => console.log('  ERR:', e));

  console.log(`\nSUMMARY: structural=${structural.length - failedStruct.length}/${structural.length}, clean_lang_views=${report.length - leakScreens.length}/${report.length}, pageErrors=${pageErrors.length}`);
  await browser.close();
  if (failedStruct.length || leakScreens.length || pageErrors.length) process.exit(1);
}

main().catch(e => { console.error(e); process.exit(1); });
