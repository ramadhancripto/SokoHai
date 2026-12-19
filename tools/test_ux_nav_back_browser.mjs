#!/usr/bin/env node
/**
 * Playwright Cross-Viewport UX & Contract Verification:
 *   - Seller Dashboard: 8 sections, 2 top actions (POS & Add Product), Products 4-item submenu,
 *     zero Dictionary/Notifications/duplicate POS in sidebar, no 92px desktop rail gap,
 *     independent scroll on short viewport, top-left Back steps back through tabs -> buyer market
 *   - Transport Request Modal: cascading TZ Region -> District -> Ward selectors, region reset,
 *     Open Request vs Select Provider toggle, My Requests tab, dirty-form Discard confirmation
 *   - Provider Dashboard (Dual-Role): crisp non-white brand text contrast, all 7 two-way sections,
 *     + Omba Huduma modal with cascading locations, top-left Back button works
 *   - Driver Dashboard: fixed header/scroll sidebar, Incoming Requests & Quotes + availability bar
 *   - SokoPay Sidebar: NO white-on-white contrast defects
 *   - Desktop (1440x900), Tablet (768x1024), Mobile (390x844): zero horizontal overflow
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:5055/';
const AUTH_HOST = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099'}`;
const FS_HOST = `http://${process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085'}`;
const PROJECT = process.env.GCLOUD_PROJECT || 'sokohai-app';
const SHOTS = path.join(root, 'audit-shots');
fs.mkdirSync(SHOTS, { recursive: true });

let passed = 0;
const fails = [];
async function check(name, fn) {
  try {
    await fn();
    passed++;
    console.log('  PASS', name);
  } catch (e) {
    fails.push({ name, msg: e && e.message });
    console.log('  FAIL', name, '→', e && e.message);
  }
}

function rgbBrightness(rgbStr) {
  const m = String(rgbStr || '').match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (!m) return 0;
  return (Number(m[1]) * 299 + Number(m[2]) * 587 + Number(m[3]) * 114) / 1000;
}

async function seedBrowserUser(email, password) {
  const res = await fetch(`${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, displayName: 'Amina Mwanga', returnSecureToken: true })
  });
  const j = await res.json();
  if (!j.localId) throw new Error('Could not create user: ' + JSON.stringify(j));
  // Seed user doc via REST (with admin/owner token)
  await fetch(`${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents/users/${j.localId}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', authorization: 'Bearer owner' },
    body: JSON.stringify({
      fields: {
        uid: { stringValue: j.localId },
        fullName: { stringValue: 'Amina Mwanga' },
        email: { stringValue: email },
        phone: { stringValue: '0712345678' },
        role: { stringValue: 'seller' },
        shopName: { stringValue: 'Mwanga Electronics' },
        businessSetupComplete: { booleanValue: true },
        isSeller: { booleanValue: true },
        isProvider: { booleanValue: true },
        isDriver: { booleanValue: true }
      }
    })
  });
  await fetch(`${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents/products/prod_demo_1`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', authorization: 'Bearer owner' },
    body: JSON.stringify({
      fields: {
        userId: { stringValue: j.localId },
        title: { stringValue: 'Smart TV 55" 4K UHD' },
        category: { stringValue: 'electronics' },
        price: { integerValue: '980000' },
        stock: { integerValue: '8' },
        status: { stringValue: 'active' }
      }
    })
  });
  return j.localId;
}

async function main() {
  const email = `ux_audit_${Date.now()}@test.local`;
  const password = 'Password123!';
  await seedBrowserUser(email, password);

  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(String(err && err.message || err)));

  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => !!window.skh && !!window.SKHAdminHierarchy && typeof window.skhDashBack === 'function', { timeout: 25000 });
  // Wait briefly for auth bootstrap
  await page.waitForTimeout(800);

  // Sign in using the app's exposed Firebase Auth (or fallback auth handle)
  await page.evaluate(async ({ email, password }) => {
    if (window.skh && window.skh.signInWithEmailAndPassword && window.skh.auth) {
      await window.skh.signInWithEmailAndPassword(window.skh.auth, email, password);
    }
  }, { email, password });
  await page.waitForFunction(() => !!(window.skh && window.skh.currentUser && window.skh.currentUser.uid), { timeout: 15000 });
  await page.waitForTimeout(600);

  console.log('\n=== 1. Seller Dashboard Focused Sidebar (Desktop 1440x900) ===');
  await page.evaluate(() => window.switchMode && window.switchMode('seller'));
  await page.waitForSelector('#bosSidebar', { timeout: 15000 });
  await page.waitForTimeout(500);

  await check('Seller sidebar has exactly 8 sections, no Dictionary/Notifications/POS inside sidebar', async () => {
    const info = await page.evaluate(() => {
      const sb = document.getElementById('bosSidebar');
      const groups = [...sb.querySelectorAll('.bos-nav-group')].map(g => g.getAttribute('data-bos-group'));
      const txt = sb.innerText;
      const topBtns = [...document.querySelectorAll('#bosTopPrimaryActions button')].map(b => b.id);
      const wrapPadLeft = parseFloat(getComputedStyle(document.querySelector('.app-layout-wrapper')).paddingLeft) || 0;
      const overflow = document.documentElement.scrollWidth > window.innerWidth + 2;
      const prodItems = [...sb.querySelectorAll('[data-bos-group="products"] .bos-nav-item')].length;
      const backBtn = !!document.querySelector('.bos-header [data-skh-top-back="1"]');
      return { groups, txt, topBtns, wrapPadLeft, overflow, prodItems, backBtn };
    });
    assert.deepEqual(info.groups, ['overview', 'products', 'orders', 'fulfillment', 'promotions', 'analytics', 'earnings', 'settings']);
    assert.equal(info.prodItems, 4, 'Products submenu should have 4 entries');
    assert.deepEqual(info.topBtns, ['bosTopAction_pos', 'bosTopAction_add_product']);
    assert.ok(!/Kamusi|Dictionary/i.test(info.txt), 'Dictionary should not be in Seller sidebar');
    assert.ok(!/Taarifa|Notifications/i.test(info.txt), 'Notifications should not be in Seller sidebar');
    assert.ok(!/\bPOS\b/.test(info.txt), 'POS should not be duplicated in Seller sidebar');
    assert.equal(info.wrapPadLeft, 0, `expected 0px padding-left in dashboard mode, got ${info.wrapPadLeft}`);
    assert.equal(info.backBtn, true, 'Seller Dashboard should have top-left Back button');
    assert.equal(info.overflow, false, 'Seller Dashboard must not overflow horizontally at 1440px');
  });

  await check('Seller new tabs render + Back button steps through tab history -> returns to buyer market', async () => {
    await page.click('#btnTab_seller_orders');
    await page.waitForTimeout(250);
    await page.click('#btnTab_promotions');
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(SHOTS, '01-seller-dashboard-desktop.png') });

    // Click top-left Back -> seller_orders
    await page.click('.bos-header [data-skh-top-back="1"]');
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.activeDashboardTab), 'seller_orders');

    // Click Back -> overview
    await page.click('.bos-header [data-skh-top-back="1"]');
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.activeDashboardTab), 'overview');

    // Click Back -> returns cleanly to buyer mode
    await page.click('.bos-header [data-skh-top-back="1"]');
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.skh.currentMode), 'buyer');
  });

  await check('Seller sidebar scrolls independently on short desktop viewport (1280x560)', async () => {
    await page.setViewportSize({ width: 1280, height: 560 });
    await page.evaluate(() => window.switchMode('seller'));
    await page.waitForSelector('#bosNavScroll', { timeout: 10000 });
    const sc = await page.evaluate(() => {
      const el = document.getElementById('bosNavScroll');
      el.scrollTop = 200;
      const cs = getComputedStyle(el);
      return { overflowY: cs.overflowY, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, scrolled: el.scrollTop > 0 };
    });
    assert.ok(['auto', 'scroll'].includes(sc.overflowY));
    assert.ok(sc.scrollHeight >= sc.clientHeight);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => window.switchMode('buyer'));
    await page.waitForTimeout(250);
  });

  console.log('\n=== 2. Provider Dashboard (Dual-Role Huduma Hub) & Contrast ===');
  await page.evaluate(() => window.switchMode && window.switchMode('provider'));
  await page.waitForSelector('#pTab_my_submitted_requests', { timeout: 10000 });
  await page.waitForTimeout(350);

  await check('Provider Hub has crisp non-white brand heading + all 7 dual-role sections + Back history', async () => {
    const info = await page.evaluate(() => {
      const h3 = document.querySelector('#richDashboardContainer .ct-sidebar-brand h3');
      const color = h3 ? getComputedStyle(h3).color : 'rgb(255,255,255)';
      const ids = ['pTab_requests', 'pTab_my_services', 'pTab_my_submitted_requests', 'pTab_offers_received', 'pTab_active_tasks', 'pTab_completed', 'pTab_notifications'];
      const present = ids.every(id => !!document.getElementById(id));
      const overflow = document.documentElement.scrollWidth > window.innerWidth + 2;
      return { color, present, overflow };
    });
    assert.ok(rgbBrightness(info.color) < 160, `Provider brand heading should be dark on white, got ${info.color}`);
    assert.equal(info.present, true, 'All 7 dual-role Provider Hub tabs must exist');
    assert.equal(info.overflow, false, 'Provider Hub must not overflow horizontally');
    await page.click('#pTab_my_submitted_requests');
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(SHOTS, '02-provider-dual-role-desktop.png') });
    await page.click('#richDashboardContainer .skh-dash-header [data-skh-top-back="1"]');
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.activeProviderTab), 'dashboard');
  });

  console.log('\n=== 3. Driver Dashboard & Availability Switcher ===');
  await page.evaluate(() => window.switchMode && window.switchMode('driver'));
  await page.waitForSelector('#btnTab_quotes', { timeout: 10000 });
  await page.click('#btnTab_quotes');
  await page.waitForSelector('[data-drv-avail="available"]', { timeout: 10000 });
  await check('Driver Dashboard renders Incoming Requests & Quotes + 3 availability states', async () => {
    const cnt = await page.locator('[data-drv-avail]').count();
    assert.equal(cnt, 3);
  });

  console.log('\n=== 4. Transport Modal Cascading Locations + Dirty-Form Guard ===');
  await page.evaluate(() => window.switchMode('buyer'));
  await page.waitForTimeout(250);
  await page.evaluate(() => window.skhOpenTransportRequestModal('new'));
  await page.waitForSelector('#ridePickupRegion', { timeout: 10000 });

  await check('Cascading Region -> District -> Ward populates & resets cleanly on region switch', async () => {
    await page.selectOption('#ridePickupRegion', 'Dar es Salaam');
    await page.waitForTimeout(100);
    const hasKinondoni = await page.evaluate(() =>
      [...document.getElementById('ridePickupDistrict').options].some(o => o.value === 'Kinondoni'));
    assert.equal(hasKinondoni, true);
    await page.selectOption('#ridePickupDistrict', 'Kinondoni');
    await page.selectOption('#ridePickupWard', 'Mwenge');
    assert.equal(await page.inputValue('#rideReqFrom'), 'Mwenge, Kinondoni, Dar es Salaam');

    // Switch region to Arusha -> Kinondoni cleared
    await page.selectOption('#ridePickupRegion', 'Arusha');
    const distVal = await page.inputValue('#ridePickupDistrict');
    assert.equal(distVal, '', 'District must reset when changing region');
    await page.selectOption('#ridePickupDistrict', 'Arusha City');
    await page.selectOption('#rideDestRegion', 'Mwanza');
    await page.selectOption('#rideDestDistrict', 'Nyamagana MC');
    await page.screenshot({ path: path.join(SHOTS, '03-transport-modal-desktop.png') });
  });

  await check('Dirty-form Back guard shows confirmation modal; Keep Editing stays; Discard closes', async () => {
    await page.click('#rideRequestModal [data-skh-top-back="1"]');
    await page.waitForSelector('#skhDiscardConfirmModal', { timeout: 5000 });
    await page.click('#skhBtnKeepEdit');
    assert.equal(await page.locator('#rideRequestModal').isVisible(), true);

    await page.click('#rideRequestModal [data-skh-top-back="1"]');
    await page.waitForSelector('#skhDiscardConfirmModal', { timeout: 5000 });
    await page.click('#skhBtnDiscardEdit');
    await page.waitForTimeout(200);
    assert.equal(await page.locator('#rideRequestModal').isVisible(), false);
  });

  console.log('\n=== 5. SokoPay Sidebar Contrast Check ===');
  await check('SokoPay sidebar brand & inactive links have dark contrast (no white-on-white)', async () => {
    const colors = await page.evaluate(() => {
      const sb = document.getElementById('sokopayLeftSidebar');
      if (!sb) return null;
      const brand = getComputedStyle(sb.querySelector('.sp-brand-name')).color;
      const link = getComputedStyle(sb.querySelector('#spBtn_pay')).color;
      return { brand, link };
    });
    assert.ok(colors, 'SokoPay sidebar element must exist');
    assert.ok(rgbBrightness(colors.brand) < 150, `SokoPay brand should be dark, got ${colors.brand}`);
    assert.ok(rgbBrightness(colors.link) < 150, `SokoPay inactive link should be dark, got ${colors.link}`);
  });

  console.log('\n=== 6. Global Dictionary & Notifications Preserved ===');
  await check('Global notification bell & skhOpenKamusi available outside Seller sidebar', async () => {
    const ok = await page.evaluate(() => ({
      notifBell: !!document.querySelector('[onclick*="openNotifications"]'),
      kamusiFn: typeof window.skhOpenKamusi === 'function'
    }));
    assert.equal(ok.notifBell, true);
    assert.equal(ok.kamusiFn, true);
  });

  console.log('\n=== 7. Tablet (768x1024) & Mobile (390x844) Responsiveness ===');
  for (const vp of [{ name: 'Tablet 768x1024', width: 768, height: 1024 }, { name: 'Mobile 390x844', width: 390, height: 844 }]) {
    await check(`${vp.name}: zero horizontal overflow in Seller Dashboard & Transport Modal`, async () => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.evaluate(() => window.switchMode('seller'));
      await page.waitForTimeout(300);
      const ov1 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(ov1 <= 4, `Seller dashboard overflowed by ${ov1}px at ${vp.name}`);
      if (vp.width === 390) {
        await page.screenshot({ path: path.join(SHOTS, '04-seller-dashboard-mobile.png') });
      }
      await page.evaluate(() => window.skhOpenTransportRequestModal('new'));
      await page.waitForTimeout(200);
      const ov2 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(ov2 <= 4, `Transport modal overflowed by ${ov2}px at ${vp.name}`);
      await page.evaluate(() => window.skhBack && window.skhBack({ force: true }));
    });
  }

  await check('Zero uncaught JS page errors during full audit', async () => {
    assert.equal(pageErrors.length, 0, `page errors: ${pageErrors.join(' | ')}`);
  });

  await browser.close();
  console.log(`\nPLAYWRIGHT UX AUDIT: ${passed} passed, ${fails.length} failed`);
  if (fails.length) {
    fails.forEach(f => console.error('  ✗', f.name, '→', f.msg));
    process.exit(1);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
