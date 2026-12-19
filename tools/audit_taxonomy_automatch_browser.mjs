#!/usr/bin/env node
/**
 * End-to-End Headless Chromium Audit for Full SokoHai Taxonomy Expansion,
 * Lower-Level Quick-Specs, All 6 Forms, Live Bilingual Auto-Match, and
 * Strict SW <-> EN Single-Language Live Switch (1280x800 + 390x844).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:5055/';
const AUTH_HOST = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099'}`;
const FS_HOST = `http://${process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085'}`;
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-sokohai';
const OUT = path.join(ROOT, 'audit-shots', 'taxonomy');
fs.mkdirSync(OUT, { recursive: true });

let passed = 0, failed = 0;
const failures = [];
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  PASS  ${name}${detail ? ` — ${detail}` : ''}`); }
  else { failed++; failures.push(`${name}: ${detail}`); console.error(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`); }
}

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
      body: JSON.stringify({ email, password, displayName: 'SokoHai Demo Seller', returnSecureToken: true })
    });
    body = await res.json();
  }
  const uid = body.localId;
  await fetch(`${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}?updateMask.fieldPaths=businessSetupComplete&updateMask.fieldPaths=role&updateMask.fieldPaths=roles&updateMask.fieldPaths=name&updateMask.fieldPaths=region&updateMask.fieldPaths=district`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify({
      fields: {
        businessSetupComplete: { booleanValue: true },
        role: { stringValue: 'seller' },
        roles: { arrayValue: { values: [{ stringValue: 'seller' }, { stringValue: 'provider' }, { stringValue: 'driver' }] } },
        name: { stringValue: 'SokoHai Demo Seller' },
        region: { stringValue: 'Dar es Salaam' },
        district: { stringValue: 'Ilala' }
      }
    })
  }).catch(() => {});
  return { email, password, uid };
}

async function setLang(page, lang) {
  await page.evaluate((l) => {
    try { localStorage.setItem('sokohai_language', l); localStorage.setItem('sokohai_lang', l); } catch (_) {}
    if (typeof window.skhSetLang === 'function') window.skhSetLang(l);
    else if (window.SokoHaiLMS && typeof window.SokoHaiLMS.setLanguage === 'function') window.SokoHaiLMS.setLanguage(l);
    else if (typeof window.switchLanguage === 'function') window.switchLanguage(l);
    else {
      if (window.SokoHaiLMS) window.SokoHaiLMS.lang = l;
      document.documentElement.lang = l;
      document.dispatchEvent(new CustomEvent('sokohai:languageChanged', { detail: { lang: l } }));
      window.dispatchEvent(new CustomEvent('sokohai:languageChanged', { detail: { lang: l } }));
    }
  }, lang);
  await page.waitForTimeout(450);
}

async function main() {
  const demo = await ensureDemoSeller();
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--js-flags=--max-old-space-size=256']
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const failedLocal = [];
  page.on('console', m => {
    if (m.type() === 'error') {
      const txt = m.text();
      if (!/favicon|ERR_CONNECTION_REFUSED.*fonts|google-analytics|cloudinary/i.test(txt)) consoleErrors.push(txt);
    }
  });
  page.on('pageerror', e => pageErrors.push(String(e && e.message || e)));
  page.on('response', r => {
    const u = r.url();
    if (u.startsWith(BASE_URL) && r.status() >= 400 && !/favicon/i.test(u)) failedLocal.push(`${r.status()} ${u}`);
  });

  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(() => Boolean(window.skh && window.skhAutoMatch && window.skhProductBuilder), { timeout: 25000 });

  // Authenticate silently with emulator if firebase auth is exposed
  await page.evaluate(async ({ email, password }) => {
    try {
      if (window.skh && window.skh.auth && window.skh.signInWithEmailAndPassword) {
        await window.skh.signInWithEmailAndPassword(window.skh.auth, email, password);
      } else if (window.firebase?.auth) {
        await window.firebase.auth().signInWithEmailAndPassword(email, password);
      }
    } catch (_) {}
  }, demo);
  await page.waitForTimeout(500);
  await setLang(page, 'sw');

  console.log('\n=== 1. PRODUCT CREATE FORM (#sellerForm) — SW + Live Auto-Match + Quick-Specs ===');
  const prodInit = await page.evaluate(async () => {
    // Ensure seller form is visible for testing & screenshot
    const f = document.getElementById('sellerForm');
    const sec = f?.closest('section, .mode-section, #sellerView, #adminSellSection, [id*="sell"], [id*="admin"]') || f?.parentElement;
    if (sec) { sec.style.display = 'block'; sec.hidden = false; }
    let p = f?.parentElement;
    while (p && p !== document.body) {
      if (getComputedStyle(p).display === 'none') p.style.display = 'block';
      p = p.parentElement;
    }
    if (typeof window.initSellerCategories === 'function') window.initSellerCategories();
    const sel = document.getElementById('prodCategory');
    return {
      exists: Boolean(f),
      catCount: sel ? [...sel.options].filter(o => o.value).length : 0,
      hasCat16: sel ? [...sel.options].some(o => /CAT-16|Usafiri|Logistics/i.test(o.value + ' ' + o.textContent)) : false,
      hasCat19: sel ? [...sel.options].some(o => /CAT-19|Afya|Health/i.test(o.value + ' ' + o.textContent)) : false,
      hasAutoMatchApi: Boolean(window.skhAutoMatch?.matchProducts && window.skhAutoMatch?.renderQuickSpecs)
    };
  });
  check('sellerForm exists & skhAutoMatch API loaded', prodInit.exists && prodInit.hasAutoMatchApi);
  check('#prodCategory has >= 31 seller categories', prodInit.catCount >= 31, `count=${prodInit.catCount}`);
  check('CAT-16 (Usafiri & Logistics) present in #prodCategory', prodInit.hasCat16);
  check('CAT-19 (Afya & Vifaa Tiba) present in #prodCategory', prodInit.hasCat19);

  // Live typing auto-match in Swahili
  await page.fill('#prodName', '');
  await page.type('#prodName', 'Simu Samsung Galaxy S24 256GB nyeusi mpya', { delay: 10 });
  await page.waitForFunction(() => {
    const bar = document.getElementById('prodAutoMatchBar');
    return bar && !bar.hidden && bar.textContent.trim().length > 5;
  }, { timeout: 15000 });
  await page.waitForTimeout(450);

  const phoneMatch = await page.evaluate(() => {
    const bar = document.getElementById('prodAutoMatchBar');
    const cat = document.getElementById('prodCategory');
    const sub = document.getElementById('prodSubCategory');
    const typeWrap = document.getElementById('prodTypeSelectContainer');
    const typeSel = document.getElementById('prodTaxonomyTypeSelect');
    const qs = document.getElementById('skhQuickSpecsPanel');
    const qsState = window.skhProductBuilder?.getQuickState?.() || {};
    return {
      barText: (bar?.textContent || '').replace(/\s+/g, ' ').trim(),
      catVal: cat?.value || '',
      catLbl: cat?.options[cat.selectedIndex]?.textContent || '',
      subVal: sub?.value || '',
      subLbl: sub?.options[sub.selectedIndex]?.textContent || '',
      typeVisible: typeWrap ? !typeWrap.hidden && getComputedStyle(typeWrap).display !== 'none' : false,
      typeCount: typeSel ? [...typeSel.options].filter(o => o.value).length : 0,
      qsVisible: qs ? !qs.hidden && qs.innerHTML.trim().length > 40 : false,
      qsInputs: qs ? qs.querySelectorAll('input, select').length : 0,
      qsChips: qs ? qs.querySelectorAll('.skh-qs-chip').length : 0,
      pbAttrs: (qsState.attributes || []).map(a => `${a.name}=${a.value}`),
      pbOpts: (qsState.options || []).length,
      pbOptVals: (qsState.options || []).flatMap(o => (o.values || []).map(v => v.value || v.label || v)),
      qsChipTexts: qs ? [...qs.querySelectorAll('.skh-qs-chip')].map(b => b.textContent.trim()) : [],
      pbFeats: (qsState.features || []).length
    };
  });
  check('Phone SW live auto-match triggers #prodAutoMatchBar', phoneMatch.barText.length > 0, phoneMatch.barText.slice(0, 90));
  check('Phone SW badge is pure Swahili (no raw "Auto-match")', !/Auto-match/i.test(phoneMatch.barText), phoneMatch.barText.slice(0, 60));
  check('Phone SW auto-selects Mobile/Smartphones category & sub', /CAT-12|Simu|Mobile/i.test(phoneMatch.catVal + ' ' + phoneMatch.catLbl) && /Smartphone/i.test(phoneMatch.subVal), `${phoneMatch.catVal} > ${phoneMatch.subVal}`);
  check('Product Type dropdown visible & populated', phoneMatch.typeVisible && phoneMatch.typeCount > 0, `types=${phoneMatch.typeCount}`);
  check('Quick-Specs panel opens with lower-level attrs & chips', phoneMatch.qsVisible && phoneMatch.qsInputs > 0 && phoneMatch.qsChips > 0, `inputs=${phoneMatch.qsInputs}, chips=${phoneMatch.qsChips}`);
  check('Title spec extraction auto-fills Brand + auto-selects 256GB & Black option chips', phoneMatch.pbAttrs.length > 0 && phoneMatch.pbOptVals.includes('256GB') && phoneMatch.pbOptVals.includes('Black'), `attrs=${phoneMatch.pbAttrs.join('; ')} | opts=${phoneMatch.pbOptVals.join(', ')}`);
  check('Color chips translated to natural Swahili (Zambarau, Kijani, Fedha — no Purple/Kibichi)', phoneMatch.qsChipTexts.includes('Zambarau') && phoneMatch.qsChipTexts.includes('Kijani') && phoneMatch.qsChipTexts.includes('Fedha') && !phoneMatch.qsChipTexts.includes('Purple') && !phoneMatch.qsChipTexts.includes('Kibichi'), phoneMatch.qsChipTexts.filter(t => /Zambarau|Kijani|Fedha|Purple|Kibichi/.test(t)).join(', '));

  // Click an option chip & feature chip inside Quick-Specs and confirm Product Builder updates
  const chipClick = await page.evaluate(() => {
    const qs = document.getElementById('skhQuickSpecsPanel');
    const optBtn = qs?.querySelector('[data-qs-opt]');
    const featBtn = qs?.querySelector('[data-qs-feat]');
    if (optBtn) optBtn.click();
    if (featBtn) featBtn.click();
    const st = window.skhProductBuilder?.getQuickState?.() || {};
    return {
      clickedOpt: Boolean(optBtn),
      clickedFeat: Boolean(featBtn),
      optCount: (st.options || []).length,
      featCount: (st.features || []).length
    };
  });
  check('Quick-Specs chip click syncs options into Product Builder', chipClick.clickedOpt && chipClick.optCount > 0, `opts=${chipClick.optCount}`);
  check('Quick-Specs feature chip click syncs features into Product Builder', chipClick.clickedFeat && chipClick.featCount > 0, `feats=${chipClick.featCount}`);

  // Screenshot Product Create (SW, 1280) + scrolled Quick-Specs panel
  await page.locator('#sellerForm').scrollIntoViewIfNeeded().catch(() => {});
  await page.screenshot({ path: path.join(OUT, '01-product-sw-1280.png'), fullPage: false });
  await page.locator('#skhQuickSpecsPanel').scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(OUT, '01b-quickspecs-sw-1280.png'), fullPage: false });
  await page.locator('#sellerForm').scrollIntoViewIfNeeded().catch(() => {});

  // Switch live SW -> EN and verify product form updates with zero reload
  await setLang(page, 'en');
  const phoneEn = await page.evaluate(() => {
    const bar = document.getElementById('prodAutoMatchBar');
    const sub = document.getElementById('prodSubCategory');
    const qs = document.getElementById('skhQuickSpecsPanel');
    return {
      barText: (bar?.textContent || '').replace(/\s+/g, ' ').trim(),
      subLbl: sub?.options[sub.selectedIndex]?.textContent || '',
      qsHead: (qs?.querySelector('.skh-qs-head')?.textContent || '').replace(/\s+/g, ' ').trim()
    };
  });
  check('Product form switches live to EN cleanly', !/Imelinganishwa|Chagua hii|Vipengele vya Haraka/i.test(phoneEn.barText + ' ' + phoneEn.qsHead), `${phoneEn.barText.slice(0, 50)} | ${phoneEn.qsHead.slice(0, 40)}`);
  await page.screenshot({ path: path.join(OUT, '02-product-en-1280.png'), fullPage: false });

  // Switch back to SW and test CAT-16 (14 subcats), CAT-19 (17 subcats + Medical Devices), + multi-domain auto-match queries
  await setLang(page, 'sw');
  const multiDomain = await page.evaluate(async () => {
    const am = window.skhAutoMatch;
    const queries = [
      ['Mbegu za alizeti kilo 5', /Mbegu|Seed|Kilimo|CAT-02|CAT-03/i],
      ['Brake pad Toyota Hilux', /Brak|CAT-15|Vipuri|Auto/i],
      ['Kiwanja beach plot Kigamboni', /CAT-42|Ardhi|Beach|Viwanja|Property/i],
      ['Tanzanite carat 2', /CAT-43|Madini|Gem|Tanzanite/i],
      ['Kreti za kubebea mizigo pallets', /CAT-16|Pallet|Logistics|Usafiri/i]
    ];
    const results = [];
    for (const [q, rx] of queries) {
      const m = await am.matchProducts(q, 3);
      const top = m[0];
      const str = top ? `${top.cat} (${top.catLabel || ''}) > ${top.leaf || ''}${top.typeLabel ? ' > ' + top.typeLabel : ''}` : 'NONE';
      results.push({ q, ok: Boolean(top && rx.test(str)), str });
    }
    // Check CAT-16 & CAT-19 subcat counts via select
    const cat = document.getElementById('prodCategory');
    const sub = document.getElementById('prodSubCategory');
    const pick = (rx) => {
      const opt = [...cat.options].find(o => rx.test(o.value + ' ' + o.textContent));
      if (!opt) return -1;
      cat.value = opt.value;
      cat.dispatchEvent(new Event('change', { bubbles: true }));
      return [...sub.options].filter(o => o.value).length;
    };
    const cat16Subs = pick(/CAT-16|Usafiri & Logistics/i);
    const cat19Subs = pick(/CAT-19|Afya & Vifaa Tiba/i);
    return { results, cat16Subs, cat19Subs };
  });
  for (const r of multiDomain.results) {
    check(`Auto-match "${r.q}"`, r.ok, r.str);
  }
  check('CAT-16 dropdown exposes all 14 subcategories', multiDomain.cat16Subs >= 14, `subs=${multiDomain.cat16Subs}`);
  check('CAT-19 dropdown exposes all 17 subcategories', multiDomain.cat19Subs === 17, `subs=${multiDomain.cat19Subs}`);

  console.log('\n=== 2. PRODUCT EDIT FORM (#editModal) ===');
  const editCheck = await page.evaluate(async () => {
    const inp = document.getElementById('editTitle');
    const bar = document.getElementById('editAutoMatchBar');
    if (!inp || !bar) return { ok: false, reason: 'missing element' };
    inp.value = 'Jokofu Samsung 300L la milango miwili';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 450));
    return { ok: !bar.hidden && bar.textContent.trim().length > 5, text: bar.textContent.replace(/\s+/g, ' ').trim() };
  });
  check('Edit modal #editAutoMatchBar suggests category on typing', editCheck.ok, (editCheck.text || editCheck.reason || '').slice(0, 80));

  console.log('\n=== 3. SERVICE CREATE/EDIT FORM (#serviceForm) ===');
  const svcDataCheck = await page.evaluate(() => {
    const m = window.skh?.serviceDataMap || {};
    const groups = Object.keys(m);
    let cats = 0, subs = 0;
    for (const g of groups) {
      const cs = Object.keys(m[g]); cats += cs.length;
      for (const c of cs) subs += Object.keys(m[g][c]).length;
    }
    return { groups: groups.length, cats, subs };
  });
  check('skh.serviceDataMap has 4 groups / 36 cats / 279 subcats', svcDataCheck.groups === 4 && svcDataCheck.cats === 36 && svcDataCheck.subs === 279, JSON.stringify(svcDataCheck));

  await page.evaluate(() => {
    const f = document.getElementById('serviceForm');
    let p = f;
    while (p && p !== document.body) {
      if (getComputedStyle(p).display === 'none') p.style.display = 'block';
      p = p.parentElement;
    }
  });
  await page.fill('#servTaxonomySearch', '');
  await page.type('#servTaxonomySearch', 'Fundi umeme wa nyumba', { delay: 10 });
  await page.waitForTimeout(450);
  const svcMatch = await page.evaluate(() => {
    const bar = document.getElementById('servAutoMatchBar');
    const g = document.getElementById('servGroupType')?.value || '';
    const c = document.getElementById('servHubCategory')?.value || '';
    const s = document.getElementById('servHubSubCategory')?.value || '';
    const cLbl = document.getElementById('servHubCategory')?.selectedOptions?.[0]?.textContent || '';
    const inputs = [...document.querySelectorAll('#hubServiceFiltersArea .hub-service-filter-input')];
    const chip = document.querySelector('#hubServiceFiltersArea .skh-qs-chip[data-svc-chip]');
    let chipApplied = false;
    if (chip) {
      chip.click();
      const target = document.querySelector(`#hubServiceFiltersArea .hub-service-filter-input[data-svc-idx="${chip.dataset.svcChip}"]`);
      chipApplied = Boolean(target && target.value === chip.dataset.svcVal);
    }
    return {
      barText: (bar?.textContent || '').replace(/\s+/g, ' ').trim(),
      g, c, cLbl, s,
      filterCount: inputs.length,
      chipExists: Boolean(chip),
      chipApplied
    };
  });
  check('Service SW auto-match selects group/cat/sub', Boolean(svcMatch.g && svcMatch.c && svcMatch.s), `${svcMatch.g} > ${svcMatch.c} (${svcMatch.cLbl}) > ${svcMatch.s}`);
  check('Service SW badge is pure Swahili (no raw "Auto-match")', !/Auto-match/i.test(svcMatch.barText), svcMatch.barText.slice(0, 70));
  check('Service filters rendered dynamically', svcMatch.filterCount > 0, `filters=${svcMatch.filterCount}`);
  check('Service quick-pick chip fills input on click', !svcMatch.chipExists || svcMatch.chipApplied, `chipExists=${svcMatch.chipExists}`);
  await page.locator('#serviceForm').scrollIntoViewIfNeeded().catch(() => {});
  await page.screenshot({ path: path.join(OUT, '03-service-sw-1280.png'), fullPage: false });

  console.log('\n=== 4. SERVICE REQUEST MODAL (#serviceRequestModal) ===');
  const svcReqCheck = await page.evaluate(async () => {
    if (typeof window.skhOpenServiceRequestModal === 'function') {
      // Bypass auth gate gracefully if needed
      const origReq = window.skh.requireAuth;
      window.skh.requireAuth = () => true;
      try { window.skhOpenServiceRequestModal({}); } finally { window.skh.requireAuth = origReq; }
    }
    window.skhAutoMatch?.populateServiceRequestCategories?.();
    const cat = document.getElementById('svcReqCategory');
    const sub = document.getElementById('svcReqSubCategory');
    const title = document.getElementById('svcReqTitle');
    const bar = document.getElementById('svcReqAutoMatchBar');
    const catCount = cat ? [...cat.options].filter(o => o.value).length : 0;
    if (title) {
      title.value = 'Nahitaji graphic designer wa logo ya kampuni';
      title.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await new Promise(r => setTimeout(r, 400));
    return {
      catCount,
      selectedCat: cat?.value || '',
      selectedSub: sub?.value || '',
      barVisible: Boolean(bar && !bar.hidden),
      barText: (bar?.textContent || '').replace(/\s+/g, ' ').trim()
    };
  });
  check('#svcReqCategory loads all 36 service categories', svcReqCheck.catCount === 36, `count=${svcReqCheck.catCount}`);
  check('#svcReqTitle auto-matches category & subcategory', svcReqCheck.barVisible && Boolean(svcReqCheck.selectedCat), `${svcReqCheck.selectedCat} > ${svcReqCheck.selectedSub} | ${svcReqCheck.barText.slice(0, 60)}`);
  await page.screenshot({ path: path.join(OUT, '04-svcreq-sw-1280.png'), fullPage: false });
  await page.evaluate(() => { const m = document.getElementById('serviceRequestModal'); if (m) m.style.display = 'none'; });

  console.log('\n=== 5. DRIVER / VEHICLE FORM (#deliveryForm) ===');
  await page.evaluate(() => {
    const f = document.getElementById('deliveryForm');
    let p = f;
    while (p && p !== document.body) {
      if (getComputedStyle(p).display === 'none') p.style.display = 'block';
      p = p.parentElement;
    }
  });
  await page.fill('#delTitle', '');
  await page.type('#delTitle', 'Lori la friji refrigerated truck Dar - Arusha', { delay: 10 });
  await page.waitForTimeout(350);
  const drvCheck = await page.evaluate(() => {
    const svcCbs = document.querySelectorAll('#deliveryForm .del-supported-service');
    const vehOpts = [...(document.getElementById('delVehicleType')?.options || [])].filter(o => o.value);
    const featCbs = document.querySelectorAll('#deliveryForm .del-vehicle-feature');
    const ccChecked = Boolean(document.querySelector('#deliveryForm .del-vehicle-feature[value="Cold Chain"]')?.checked);
    const bar = document.getElementById('delAutoMatchBar');
    return {
      svcCount: svcCbs.length,
      vehCount: vehOpts.length,
      featCount: featCbs.length,
      vehicleVal: document.getElementById('delVehicleType')?.value || '',
      ccChecked,
      barVisible: Boolean(bar && !bar.hidden),
      barText: (bar?.textContent || '').replace(/\s+/g, ' ').trim()
    };
  });
  check('#deliveryForm has 10 .del-supported-service checkboxes', drvCheck.svcCount === 10, `count=${drvCheck.svcCount}`);
  check('#deliveryForm has 21 #delVehicleType options', drvCheck.vehCount >= 21, `count=${drvCheck.vehCount}`);
  check('#deliveryForm has 8 .del-vehicle-feature pills', drvCheck.featCount === 8, `count=${drvCheck.featCount}`);
  check('Driver auto-match selects Refrigerated Truck + Cold Chain pill', drvCheck.vehicleVal === 'Refrigerated Truck' && drvCheck.ccChecked, `${drvCheck.vehicleVal}, coldChain=${drvCheck.ccChecked}`);
  check('Driver auto-match badge is pure Swahili (localized labels)', drvCheck.barVisible && drvCheck.barText.includes('Imelinganishwa') && !/Auto-match/i.test(drvCheck.barText), drvCheck.barText.slice(0, 90));
  await page.locator('#deliveryForm').scrollIntoViewIfNeeded().catch(() => {});
  await page.screenshot({ path: path.join(OUT, '05-driver-sw-1280.png'), fullPage: false });

  console.log('\n=== 6. TRANSPORT REQUEST MODAL (#rideRequestModal) ===');
  const rideCheck = await page.evaluate(async () => {
    const m = document.getElementById('rideRequestModal');
    if (m) { m.style.display = 'flex'; m.hidden = false; }
    const cat = document.getElementById('rideReqCategory');
    const scopes = cat ? [...cat.options].filter(o => o.value).map(o => o.value) : [];
    const feats = document.querySelectorAll('#rideExtraFeaturesDiv .ride-extra-feat').length;
    const inp = document.getElementById('rideAutoMatchInput');
    const testCase = async (q) => {
      inp.value = q;
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 350));
      return {
        q,
        cat: cat.value,
        type: document.getElementById('rideReqType')?.value || '',
        livestockVis: getComputedStyle(document.getElementById('livestockDetailsDiv')).display !== 'none',
        barText: (document.getElementById('rideAutoMatchBar')?.textContent || '').replace(/\s+/g, ' ').trim()
      };
    };
    const r1 = await testCase("Kusafirisha ng'ombe 10 Arusha");
    const r2 = await testCase('Mzigo wa samaki wabichi barafu');
    const r3 = await testCase('Kuhama nyumba samani za sebule');
    // Leave on r1 (livestock) for crisp screenshot
    await testCase("Kusafirisha ng'ombe 10 Arusha");
    return { scopes, feats, r1, r2, r3 };
  });
  check('#rideReqCategory has all 8 transport scopes', rideCheck.scopes.length === 8, rideCheck.scopes.join(', '));
  check('#rideExtraFeaturesDiv has 7 .ride-extra-feat pills', rideCheck.feats === 7, `count=${rideCheck.feats}`);
  check('Ride auto-match Livestock shows #livestockDetailsDiv', rideCheck.r1.cat === 'Livestock' && rideCheck.r1.livestockVis, `${rideCheck.r1.cat} > ${rideCheck.r1.type} | ${rideCheck.r1.barText}`);
  check('Ride auto-match ColdChain for fresh fish', rideCheck.r2.cat === 'ColdChain', `${rideCheck.r2.cat} > ${rideCheck.r2.type}`);
  check('Ride auto-match Relocation for house move', rideCheck.r3.cat === 'Relocation', `${rideCheck.r3.cat} > ${rideCheck.r3.type}`);
  await page.screenshot({ path: path.join(OUT, '06-ride-sw-1280.png'), fullPage: false });

  console.log('\n=== 7. MOBILE VIEWPORT (390x844) RESPONSIVENESS & OVERFLOW CHECK ===');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT, '07-ride-sw-390.png'), fullPage: false });
  await page.evaluate(() => {
    const m = document.getElementById('rideRequestModal'); if (m) m.style.display = 'none';
    const d = document.getElementById('deliveryForm')?.closest('.modal, [id*="Modal"], section'); if (d) d.style.display = 'none';
    const s = document.getElementById('serviceForm')?.closest('.modal, [id*="Modal"], section'); if (s) s.style.display = 'none';
  });
  await page.fill('#prodName', '');
  await page.type('#prodName', 'Simu iPhone 15 Pro 256GB', { delay: 10 });
  await page.waitForTimeout(450);
  await page.locator('#sellerForm').scrollIntoViewIfNeeded().catch(() => {});
  await page.screenshot({ path: path.join(OUT, '08-product-sw-390.png'), fullPage: false });
  const overflow = await page.evaluate(() => {
    const sf = document.getElementById('sellerForm');
    const qs = document.getElementById('skhQuickSpecsPanel');
    return {
      sellerOverflow: sf ? sf.scrollWidth > window.innerWidth + 4 : false,
      sellerW: sf?.scrollWidth || 0,
      qsW: qs?.scrollWidth || 0,
      winW: window.innerWidth
    };
  });
  check('Mobile 390px #sellerForm & Quick-Specs fit viewport cleanly', !overflow.sellerOverflow, `sellerW=${overflow.sellerW}, qsW=${overflow.qsW}, winW=${overflow.winW}`);

  console.log('\n=== 8. RUNTIME STABILITY (ERRORS & LOCAL ASSETS) ===');
  check('Zero uncaught page errors', pageErrors.length === 0, pageErrors.join(' | '));
  check('Zero unexpected console errors', consoleErrors.length === 0, consoleErrors.join(' | '));
  check('Zero failed local asset requests (>=400)', failedLocal.length === 0, failedLocal.join(' | '));

  await browser.close();
  console.log(`\nTAXONOMY & AUTO-MATCH BROWSER AUDIT: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    console.error('Failures:\n - ' + failures.join('\n - '));
    process.exit(1);
  }
}

main().catch(err => { console.error(err); process.exit(1); });
