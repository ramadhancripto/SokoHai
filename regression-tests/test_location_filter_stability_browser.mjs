/* [UI-STABILITY 2026-11-29] Location/filter options: choosing a region (or Karibu Nawe)
 * must NOT tear the feed down to skeleton cards ("page refreshing" flicker) and must not
 * trigger loadMainFeed — region/near-me are CLIENT-SIDE filters applied by renderFeedUI.
 * Regression for: js/app/01-market.js filterByRegion -> skh.refilterFeedInPlace(),
 *                 js/app/84-location-fast.js refreshFeedIfNeeded (same in-place path).
 *
 * Requires: emulators (firestore,auth) + `node functions/local-server.js` (:5055)
 * Run:      SKH_FIREBASE_SDK_DIR=<firebase@10.8.1> node tools/test_location_filter_stability_browser.mjs
 * Seeds two local-only products in the EMULATOR via REST (Authorization: Bearer owner),
 * deletes them at the end. Never touches production. */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const APP = process.env.SKH_APP_URL || 'http://127.0.0.1:5055/';
const FS = process.env.FIRESTORE_EMULATOR_HOST
  ? `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/${process.env.GCLOUD_PROJECT || 'demo-sokohai'}/databases/(default)/documents`
  : 'http://127.0.0.1:8085/v1/projects/demo-sokohai/databases/(default)/documents';
const IDS = ['uifixstab-prod-arusha', 'uifixstab-prod-dar'];

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('  PASS ' + m); };

const FIELDS = {
  arusha: { title: { stringValue: 'UifixStab Product Arusha' }, price: { integerValue: '1000' }, stock: { integerValue: '5' }, region: { stringValue: 'Arusha' }, location: { stringValue: 'Arusha' }, salesChannels: { arrayValue: { values: [{ stringValue: 'marketplace' }] } }, isOnline: { booleanValue: true }, userId: { stringValue: 'uifixstab-user1' }, ownerName: { stringValue: 'UifixStab Seller' }, category: { stringValue: 'electronics' }, createdAt: { timestampValue: '2026-11-29T08:00:00Z' } },
  dar: { title: { stringValue: 'UifixStab Product Dar' }, price: { integerValue: '2000' }, stock: { integerValue: '5' }, region: { stringValue: 'Dar es Salaam' }, location: { stringValue: 'Dar es Salaam' }, salesChannels: { arrayValue: { values: [{ stringValue: 'marketplace' }] } }, isOnline: { booleanValue: true }, userId: { stringValue: 'uifixstab-user2' }, ownerName: { stringValue: 'UifixStab Seller 2' }, category: { stringValue: 'electronics' }, createdAt: { timestampValue: '2026-11-29T09:00:00Z' } },
};

async function seed() {
  const docs = [[IDS[0], FIELDS.arusha], [IDS[1], FIELDS.dar]];
  for (const [id, fields] of docs) {
    await fetch(`${FS}/products/${id}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } }).catch(() => {});
    const r = await fetch(`${FS}/products?documentId=${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
      body: JSON.stringify({ fields }),
    });
    assert.ok(r.ok, `seed ${id}: HTTP ${r.status} ${await r.text()}`);
  }
}
async function cleanup() {
  for (const id of IDS) {
    await fetch(`${FS}/products/${id}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } }).catch(() => {});
  }
}

await seed();

const b = await chromium.launch();
try {
  const ctx = await b.newContext({
    viewport: { width: 390, height: 844 },
    permissions: ['geolocation'],
    geolocation: { latitude: -3.3869, longitude: 36.6830, accuracy: 20 },
    hasTouch: true, isMobile: true,
  });
  if (process.env.SKH_FIREBASE_SDK_DIR) {
    const sdk = process.env.SKH_FIREBASE_SDK_DIR.replace(/\/?$/, '/');
    await ctx.route(/gstatic\.com\/firebasejs\/10\.8\.1\/(.+\.js)/, r =>
      r.fulfill({ status: 200, contentType: 'application/javascript', body: readFileSync(sdk + r.request().url().split('/').pop()) }));
  }
  await ctx.route(/nominatim\.openstreetmap\.org\/reverse/, r =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ address: { suburb: 'Kaloleni', city: 'Arusha' } }) }));

  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => {
    try { localStorage.setItem('skh_welcomed_v1', '1'); } catch (e) {}
    const S = window.__locstab = { feedLoads: 0, skeletons: 0 };
    const iv = setInterval(() => {
      const s = window.skh;
      if (s && typeof s.loadMainFeed === 'function' && !s.loadMainFeed.__w) {
        const orig = s.loadMainFeed;
        s.loadMainFeed = function (...a) { S.feedLoads++; return orig.apply(this, a); };
        s.loadMainFeed.__w = 1; clearInterval(iv);
      }
    }, 5);
    document.addEventListener('DOMContentLoaded', () => {
      const mf = document.getElementById('mainFeed');
      if (mf) new MutationObserver(ms => {
        for (const m of ms) for (const nd of m.addedNodes) {
          if (nd.nodeType === 1 && nd.classList && nd.classList.contains('skh-skeleton-card')) S.skeletons++;
        }
      }).observe(mf, { childList: true });
    });
  });

  await p.goto(APP, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await p.waitForFunction(() => window.skh && document.getElementById('regionFilterSelect') && document.getElementById('mainFeed'), null, { timeout: 45000 });
  await p.waitForFunction(() => {
    const t = document.getElementById('mainFeed').textContent;
    return t.includes('UifixStab Product Arusha') && t.includes('UifixStab Product Dar');
  }, null, { timeout: 30000 });
  await p.waitForTimeout(600);
  const base = await p.evaluate(() => ({ ...window.__locstab }));
  const snap = () => p.evaluate(() => ({ ...window.__locstab, txt: document.getElementById('mainFeed').textContent, label: document.getElementById('userLocationStatus').textContent.trim(), val: document.getElementById('regionFilterSelect').value }));

  // 1. choose Arusha — in-place re-filter, no reload, no skeleton flash
  await p.selectOption('#regionFilterSelect', 'Arusha');
  await p.waitForTimeout(1000);
  let s = await snap();
  ok(s.feedLoads === base.feedLoads, `Arusha: region change does not call loadMainFeed (loads=${s.feedLoads})`);
  ok(s.skeletons === base.skeletons, `Arusha: no skeleton cards inserted (skeletons=${s.skeletons})`);
  ok(s.txt.includes('UifixStab Product Arusha') && !s.txt.includes('UifixStab Product Dar'), 'Arusha: only the Arusha product is visible');
  ok(s.label === 'Arusha', `Arusha: label shows the chosen region (${s.label})`);

  // 2. switch to Dar es Salaam
  await p.selectOption('#regionFilterSelect', 'Dar es Salaam');
  await p.waitForTimeout(1000);
  s = await snap();
  ok(s.feedLoads === base.feedLoads, `switch to Dar: no loadMainFeed (loads=${s.feedLoads})`);
  ok(s.skeletons === base.skeletons, `switch to Dar: no skeletons (skeletons=${s.skeletons})`);
  ok(s.txt.includes('UifixStab Product Dar') && !s.txt.includes('UifixStab Product Arusha'), 'switch to Dar: only the Dar product is visible');
  ok(s.label === 'Dar es Salaam', `switch to Dar: label updated (${s.label})`);

  // 3. clear the filter
  await p.selectOption('#regionFilterSelect', '');
  await p.waitForTimeout(1000);
  s = await snap();
  ok(s.txt.includes('UifixStab Product Arusha') && s.txt.includes('UifixStab Product Dar'), 'clear: both products visible again');
  ok(s.feedLoads === base.feedLoads, `clear: still no loadMainFeed (loads=${s.feedLoads})`);

  // 4. rapid repeated changes (the reported "repeatedly flashes" stress)
  const before = await snap();
  for (let i = 0; i < 6; i++) { await p.selectOption('#regionFilterSelect', i % 2 ? 'Arusha' : 'Dar es Salaam'); await p.waitForTimeout(150); }
  await p.waitForTimeout(1200);
  s = await snap();
  ok(s.feedLoads === before.feedLoads, `rapid x6 changes: no loadMainFeed (loads=${s.feedLoads})`);
  ok(s.skeletons === before.skeletons, `rapid x6 changes: no skeletons (skeletons=${s.skeletons})`);
  ok(s.txt.includes('UifixStab Product Arusha') && !s.txt.includes('UifixStab Product Dar'), 'rapid x6: final state matches the last chosen region');

  // 5. the select stays usable after the stress
  await p.selectOption('#regionFilterSelect', 'Dar es Salaam');
  await p.waitForTimeout(800);
  s = await snap();
  ok(s.val === 'Dar es Salaam' && s.txt.includes('UifixStab Product Dar'), 'select still responds after rapid changes');

  // 6. Karibu Nawe (GPS present) — label settles, no skeleton flash
  const bm = await snap();
  await p.selectOption('#regionFilterSelect', 'nearme');
  await p.waitForTimeout(2500);
  s = await snap();
  ok(s.skeletons === bm.skeletons, `nearme: no skeleton flash (skeletons=${s.skeletons})`);
  ok(/Karibu nawe|Kaloleni|Arusha/.test(s.label), `nearme: label settles (${s.label})`);

  ok(errs.length === 0, 'no JavaScript errors ' + errs.join(' | '));
  await ctx.close();
} finally {
  await b.close();
  await cleanup();
}
console.log(`\nLOCATION FILTER STABILITY (browser): ${n} passed, 0 failed`);
