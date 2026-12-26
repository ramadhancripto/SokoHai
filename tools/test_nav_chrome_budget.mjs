/* ============================================================
 * SOKOHAI — TOP CHROME BUDGET (2026-12-25)
 *
 * Owner: "top nav ipolish vizuri kuendana na sokohai ilivyo mfano top nav na
 * bottom nav, zisiwe kubwa sana hivyo."
 *
 * Gate hii inalinda vipimo vya juu vya app VILIVYOPUNGUA, na pia inalinda
 * kwamba BOTTOM NAV HAIJAGUSWA (idadi ya tab na urefu wake ni ule ule).
 *
 * Inaendesha markup/CSS HALISI kupitia fixture ya mock-cloud (hakuna
 * production, hakuna auth, hakuna data):
 *     node tools/product_preview_server.mjs     # port 4174
 *     node tools/test_nav_chrome_budget.mjs
 * ============================================================ */
import { chromium } from 'playwright';

const URL = process.env.NAV_URL || 'http://127.0.0.1:4174/';
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  PASS ' + name + (extra ? '  (' + extra + ')' : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  — ' + extra : '')); }
};

const browser = await chromium.launch();
try {
  for (const width of [320, 360, 390, 414, 480]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForFunction(() => window.previewReady, null, { timeout: 20000 });
    await page.waitForTimeout(400);

    const m = await page.evaluate(() => {
      const rect = el => { const b = el.getBoundingClientRect(); return { w: +b.width.toFixed(1), h: +b.height.toFixed(1), l: +b.left.toFixed(1), r: +b.right.toFixed(1) }; };
      const q = s => document.querySelector(s);
      const top = q('.sticky-top-section');
      const rows = top ? [...top.children].filter(el => el.getBoundingClientRect().height > 0) : [];
      const actions = [...document.querySelectorAll('.top-nav-row .top-nav-icons .skh-icon-btn')]
        .filter(el => getComputedStyle(el).display !== 'none').map(el => Object.assign({ id: el.id }, rect(el)));
      const tabs = [...document.querySelectorAll('.main-nav-icons .nav-tab')]
        .filter(el => el.getBoundingClientRect().width > 0);
      return {
        /* Chrome = padding ya juu (utepe) + safu zinazoonekana. Box ya .sticky-top-section
           haiwezi kutumika moja kwa moja: fixture ina watoto wasio na urefu (mega-menu,
           announcement) wanaoipa box kubwa bila kuwa chrome inayoonekana. */
        chromeTotal: top ? +(parseFloat(getComputedStyle(top).paddingTop) +
          [...top.children].reduce((n, el) => n + el.getBoundingClientRect().height, 0)).toFixed(1) : 0,
        bandPad: top ? parseFloat(getComputedStyle(top).paddingTop) : 0,
        rowHeights: rows.map(el => +el.getBoundingClientRect().height.toFixed(1)),
        topRow: q('.top-nav-row') ? rect(q('.top-nav-row')) : null,
        searchRow: q('.search-nav-row') ? rect(q('.search-nav-row')) : null,
        pill: q('.search-wrap') ? rect(q('.search-wrap')) : null,
        locBar: q('#locationFilterBar') ? rect(q('#locationFilterBar')) : null,
        menu: q('.top-nav-row .menu-btn') ? rect(q('.top-nav-row .menu-btn')) : null,
        post: q('#skhPostBtn') ? rect(q('#skhPostBtn')) : null,
        logo: q('.top-nav-row .skh-brand-logo') ? rect(q('.top-nav-row .skh-brand-logo')) : null,
        actions,
        bottomBar: q('.main-nav-icons') ? rect(q('.main-nav-icons')) : null,
        tabCount: tabs.length,
        tabH: tabs[0] ? +tabs[0].getBoundingClientRect().height.toFixed(1) : 0,
        overflow: document.documentElement.scrollWidth - window.innerWidth
      };
    });

    console.log('\n[' + width + 'px]  rows=' + JSON.stringify(m.rowHeights));
    /* 1. Bajeti ya jumla: 227px ilikuwa nyingi; 170 ni dari. */
    ok('top chrome (utepe + safu 3) <= 170px', m.chromeTotal <= 170, m.chromeTotal + 'px (band ' + m.bandPad + ')');
    ok('hakuna horizontal overflow', m.overflow <= 0, m.overflow + 'px');
    /* 2. Kila safu ndani ya kikomo chake. */
    ok('safu ya 1 (brand/actions) <= 52px', m.topRow && m.topRow.h <= 52, m.topRow && m.topRow.h + 'px');
    ok('safu ya 2 (search) 48-58px', m.searchRow && m.searchRow.h >= 48 && m.searchRow.h <= 58, m.searchRow && m.searchRow.h + 'px');
    ok('search pill 38-44px', m.pill && m.pill.h >= 38 && m.pill.h <= 44, m.pill && m.pill.h + 'px');
    ok('upau wa eneo 36-46px', m.locBar && m.locBar.h >= 36 && m.locBar.h <= 46, m.locBar && m.locBar.h + 'px');
    /* 3. Targets hazijapunguzwa chini ya kiwango cha project (40px kwa urefu). */
    for (const a of m.actions) ok('kitufe ' + (a.id || 'action') + ' urefu >= 40', a.h >= 40, a.w + 'x' + a.h);
    ok('hamburger urefu >= 40', m.menu && m.menu.h >= 40, m.menu && m.menu.w + 'x' + m.menu.h);
    ok('Chapisha urefu >= 40', m.post && m.post.h >= 40, m.post && m.post.w + 'x' + m.post.h);
    ok('brand logo 22-30px', m.logo && m.logo.w >= 22 && m.logo.w <= 30, m.logo && m.logo.w + 'px');
    /* 4. Bottom nav HAIFANYIWI kitu na faili hii. */
    ok('bottom nav urefu 50-58px (haijagusa)', m.bottomBar && m.bottomBar.h >= 50 && m.bottomBar.h <= 58, m.bottomBar && m.bottomBar.h + 'px');
    ok('bottom nav ina tab 5 (haijagusa)', m.tabCount === 5, 'tabs=' + m.tabCount);
    ok('bottom tab urefu 44-52px', m.tabH >= 44 && m.tabH <= 52, m.tabH + 'px');

    await page.close();
  }
} finally {
  await browser.close();
}

console.log('\nNAV CHROME BUDGET: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
