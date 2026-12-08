/* [UI-STABILITY 2026-11-29] Search suggestions panel must never block the location bar
 * and must close when the query is cleared.
 * Verified defects fixed in js/23-smart-search.js:
 *   1) the panel dropped over #locationFilterBar (search row sits directly above it),
 *      so taps aimed at the location selector/region select landed on the panel;
 *   2) clearing the input left the empty panel open, covering the location bar.
 * Requires: `node functions/local-server.js` (:5055) (+ emulators, SKH_FIREBASE_SDK_DIR).
 * Run:      SKH_FIREBASE_SDK_DIR=<firebase@10.8.1> node tools/test_search_panel_location_stability_browser.mjs */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const APP = process.env.SKH_APP_URL || 'http://127.0.0.1:5055/';
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('  PASS ' + m); };

const b = await chromium.launch();
try {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  if (process.env.SKH_FIREBASE_SDK_DIR) {
    const sdk = process.env.SKH_FIREBASE_SDK_DIR.replace(/\/?$/, '/');
    await ctx.route(/gstatic\.com\/firebasejs\/10\.8\.1\/(.+\.js)/, r =>
      r.fulfill({ status: 200, contentType: 'application/javascript', body: readFileSync(sdk + r.request().url().split('/').pop()) }));
  }
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => {
    try { localStorage.setItem('skh_welcomed_v1', '1'); } catch (e) {}
    const S = window.__spl = { locTaps: 0 };
    document.addEventListener('DOMContentLoaded', () => {
      const el = document.getElementById('userLocationStatus');
      if (el) el.addEventListener('click', () => { S.locTaps++; });
    });
  });
  await p.goto(APP, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await p.waitForFunction(() => window.skh && document.getElementById('searchInput') && document.getElementById('userLocationStatus'), null, { timeout: 45000 });
  await p.waitForTimeout(1200);

  const panelState = () => p.evaluate(() => {
    const el = document.getElementById('skhSmartSearch');
    const bar = document.getElementById('locationFilterBar');
    const wrap = document.querySelector('.search-wrap');
    const pr = el && el.classList.contains('open') ? el.getBoundingClientRect() : null;
    const br = bar ? bar.getBoundingClientRect() : null;
    return {
      open: !!el && el.classList.contains('open'),
      panelTop: pr ? Math.round(pr.top) : null,
      barBottom: br ? Math.round(br.bottom) : null,
      wrapBottom: wrap ? Math.round(wrap.getBoundingClientRect().bottom) : null,
      topStyle: el ? el.style.top : '',
    };
  });

  // 1. focus opens the panel (search landing preserved)
  await p.click('#searchInput');
  await p.waitForTimeout(500);
  let s = await panelState();
  ok(s.open, 'focusing search still opens the suggestions panel (landing preserved)');

  // 2. while open, the panel sits BELOW the location bar and does not cover it
  ok(s.panelTop != null && s.barBottom != null && s.panelTop >= s.barBottom,
    `panel starts below the location bar (panelTop=${s.panelTop} >= barBottom=${s.barBottom})`);
  const hit = await p.evaluate(() => {
    const el = document.getElementById('userLocationStatus');
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return top === el || el.contains(top);
  });
  ok(hit, 'location status is the topmost element at its own centre while the panel is open');
  const hitSel = await p.evaluate(() => {
    const el = document.getElementById('regionFilterSelect');
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return top === el || el.contains(top);
  });
  ok(hitSel, 'region select is the topmost element at its own centre while the panel is open');

  // 3. FIRST tap on the location bar works while the panel is open
  const t0 = await p.evaluate(() => window.__spl.locTaps);
  await p.click('#userLocationStatus', { timeout: 5000 });
  await p.waitForTimeout(400);
  const t1 = await p.evaluate(() => window.__spl.locTaps);
  ok(t1 > t0, `first tap reaches the location handler with the panel open (taps ${t0}->${t1})`);

  // 4. typing keeps the panel open (below the bar)
  await p.click('#searchInput');
  await p.type('#searchInput', 'suti', { delay: 40 });
  await p.waitForTimeout(500);
  s = await panelState();
  ok(s.open, 'panel open while a query is typed');
  ok(s.panelTop >= s.barBottom, `panel still below the location bar with a query (panelTop=${s.panelTop} >= barBottom=${s.barBottom})`);

  // 5. clearing the input CLOSES the panel (was: stayed open covering the bar)
  await p.evaluate(() => { const i = document.getElementById('searchInput'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); });
  await p.waitForTimeout(600);
  s = await panelState();
  ok(!s.open, 'clearing the search input closes the panel');
  ok(s.topStyle === '', 'panel top offset reset on close (' + JSON.stringify(s.topStyle) + ')');

  // 6. location bar usable right after clearing
  const t2 = await p.evaluate(() => window.__spl.locTaps);
  await p.click('#userLocationStatus', { timeout: 5000 });
  await p.waitForTimeout(300);
  const t3 = await p.evaluate(() => window.__spl.locTaps);
  ok(t3 > t2, 'location bar responds immediately after the panel closes');

  // 7. Enter still closes the panel with a query (existing behaviour preserved)
  await p.click('#searchInput');
  await p.type('#searchInput', 'suti kali', { delay: 30 });
  await p.keyboard.press('Enter');
  await p.waitForTimeout(500);
  s = await panelState();
  ok(!s.open, 'Enter with a query still closes the panel');

  // 8. tap outside still closes the panel
  await p.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
  await p.waitForTimeout(150);
  await p.click('#searchInput');
  await p.waitForTimeout(400);
  ok((await panelState()).open, 'panel reopens on focus');
  await p.mouse.click(195, 760);
  await p.waitForTimeout(400);
  ok(!(await panelState()).open, 'tap outside the search row still closes the panel');

  ok(errs.length === 0, 'no JavaScript errors ' + errs.join(' | '));
  await ctx.close();
} finally {
  await b.close();
}
console.log(`\nSEARCH PANEL / LOCATION STABILITY (browser): ${n} passed, 0 failed`);
