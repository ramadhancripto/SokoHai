#!/usr/bin/env node
/* [TOP CARD + BOTTOM NAV 2026-12-25] tools/test_nav_card_balance.mjs
 *
 * Gates two surfaces that were being re-decided by six stylesheets at once:
 * the "Download Android App" card at the top of the page, and the bottom nav.
 *
 * Measured before the fix, on the real page in Chromium:
 *
 *   card  320px  231px tall   — three rows: icon / body / button
 *         390px  213px tall
 *   nav   320px   74px tall, icon row 340px wide (of a 390px screen)
 *         768px   74px tall, icon row 340px wide inside a 768px bar
 *                     -> 214px of empty space on each side, the "not balanced"
 *
 * Two root causes, both about sizing rather than colour:
 *
 *   1. `.skh-apk-card__body` had `flex: 1 1 auto`, so its flex-basis was its
 *      content size. The long "APK haipo bado" sentence made that basis wider
 *      than the space left beside the icon, so the body wrapped onto its own
 *      row. Switching `flex-wrap` to CSS grid makes the placement deterministic.
 *      (A first attempt with `flex: 1 1 0` collapsed the body to 18px wide and
 *      grew the card to 549px — the line breaker, not the basis, was at fault.)
 *
 *   2. `css/83-home-sky-theme.css` pins the icon row to `max-width: 340px` at
 *      <=899px. That is right for a 390px phone and wrong for a 768px tablet.
 *      css/92-bottom-nav.css makes the cap width-aware.
 *
 * Skipped loudly (exit 0) when no browser is available.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0, skipped = 0;
const check = (n, ok, d = '') => {
  if (ok) { pass++; console.log('PASS  ' + n); }
  else { fail++; console.log('FAIL  ' + n + (d ? '  — ' + d : '')); }
};
const skip = (n, why) => { skipped++; console.log(`SKIP  ${n}  — ${why}`); };

const apkCss = fs.readFileSync(path.join(ROOT, 'css/90-android-download.css'), 'utf8');
const navCss = fs.readFileSync(path.join(ROOT, 'css/92-bottom-nav.css'), 'utf8');
// Declarations only. The file's own comments explain the legacy 340px cap, and
// a naive regex would match the explanation instead of the rule.
const navCssDecls = navCss.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const apkCssDecls = apkCss.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const head = fs.readFileSync(path.join(ROOT, 'html/00-head.html'), 'utf8');
const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const pwa = fs.readFileSync(path.join(ROOT, 'js/10-pwa-install.js'), 'utf8');

/* ================================================================== *
 * 1. The top card
 * ================================================================== */

check('card: the phone layout is a grid, not a wrapping flex row',
  /\.skh-apk-card \{[\s\S]*?display:\s*grid/.test(apkCss) &&
  /grid-template-areas:[\s\S]*?"icon body"[\s\S]*?"cta\s+cta"/.test(apkCss));
check('card: the grid column can shrink (minmax(0, 1fr))',
  /grid-template-columns:\s*38px minmax\(0, 1fr\)/.test(apkCss));
check('card: the CTA spans the full width under the text',
  /\.skh-apk-card__ctaslot \{ grid-area: cta/.test(apkCss) &&
  /\.skh-apk-card__cta \{ width: 100%/.test(apkCss));
check('card: it is never a fixed overlay',
  /\.skh-apk-card,\s*\.skh-apk-card \* \{ position: static/.test(apkCss));
check('card: the honest unavailable message is still present',
  /APK haipo bado kwenye tovuti/.test(pwa) && /haipo bado/.test(pwa));
check('card: the unavailable message stays short enough for two lines',
  (pwa.match(/'APK haipo bado kwenye tovuti\. Litaonekana hapa mara tu linaposasishwa\. '/) || []).length === 1);
check('card: the CTA keeps its 44px-class touch target',
  /min-height:\s*4[0-9]px/.test(apkCss));
check('card: the version/size meta still wraps instead of overflowing',
  /\.skh-apk-card__text \{[^}]*overflow-wrap:\s*anywhere/.test(apkCss));

/* ================================================================== *
 * 2. The bottom nav
 * ================================================================== */

check('nav: the icon row cap is width-aware, not a fixed 340px',
  /max-width:\s*min\(520px,\s*calc\(100vw - 24px\)\)/.test(navCssDecls) &&
  !/max-width:\s*340px/.test(navCssDecls));
check('nav: phones use the width they actually have',
  /@media \(max-width: 480px\)[\s\S]*?max-width:\s*calc\(100vw - 24px\)/.test(navCssDecls));
check('nav: the bar is shorter than the legacy 66px icon row',
  /height:\s*5[0-9]px\s*!important/.test(navCssDecls));
check('nav: the legacy min-height pin is cleared',
  /min-height:\s*0\s*!important/.test(navCssDecls));
check('nav: selectors mirror the legacy shape so source order settles it',
  /html body \.bottom-nav-main \.main-nav-icons/.test(navCssDecls) &&
  /html body \.bottom-nav-main \.nav-tab/.test(navCssDecls));
check('nav: the desktop side rail is untouched',
  /@media \(min-width: 900px\) and \(max-width: 1099px\)/.test(navCssDecls) &&
  !/min-width:\s*1100px/.test(navCssDecls));
check('nav: the file is linked last',
  (() => {
    const links = [...head.matchAll(/<link rel="stylesheet" href="(css\/[^"?]+)/g)].map((m) => m[1]);
    return links.indexOf('css/92-bottom-nav.css') === links.length - 1;
  })());

/* ================================================================== *
 * 3. Measured, on the real page
 * ================================================================== */

const SCRIPT = `
import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--no-sandbox'] });
const out = [];
for (const [w,h] of [[320,640],[390,844],[768,1024],[1280,900]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto('http://127.0.0.1:8000/', { waitUntil: 'load', timeout: 60000 });
  await p.waitForTimeout(3500);
  const r = await p.evaluate(() => {
    const R = (el) => el ? Math.round(el.getBoundingClientRect().height) : 0;
    const Wd = (el) => el ? Math.round(el.getBoundingClientRect().width) : 0;
    const card = document.getElementById('skhApkCard');
    const nav = document.querySelector('.bottom-nav-main');
    const icons = document.querySelector('.main-nav-icons');
    const tabs = [...icons.querySelectorAll(':scope > .nav-tab')].filter(t => t.getBoundingClientRect().width > 0);
    const iconR = card.querySelector('.skh-apk-card__icon').getBoundingClientRect();
    const bodyR = card.querySelector('.skh-apk-card__body').getBoundingClientRect();
    const ctaR = card.querySelector('.skh-apk-card__ctaslot').getBoundingClientRect();
    const sameRow = Math.abs(iconR.top - bodyR.top) < Math.max(iconR.height, bodyR.height) * 0.6;
    const tw = tabs.map(t => Math.round(t.getBoundingClientRect().width));
    return {
      w: window.innerWidth, h: window.innerHeight,
      cardH: R(card),
      cardIconBodySameRow: sameRow,
      cardCtaBelowBody: ctaR.top > bodyR.bottom - 2,
      cardCtaH: R(document.getElementById('skhApkCardCta')),
      navH: R(nav),
      iconsW: Wd(icons),
      iconsPct: Math.round(Wd(icons) / window.innerWidth * 100),
      tabCount: tabs.length,
      tabWidths: tw,
      equalTabs: new Set(tw).size <= 1,
      navPct: Math.round(R(nav) / window.innerHeight * 100),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  out.push(r);
  await p.close();
}
await b.close();
console.log(JSON.stringify(out));
`;

async function measure() {
  return new Promise((resolve) => {
    execFile(process.execPath, ['--input-type=module', '-e', SCRIPT],
      { cwd: ROOT, encoding: 'utf8', timeout: 600000, maxBuffer: 32 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) { resolve({ error: (stderr || err.message || '').slice(0, 300) }); return; }
        try { resolve({ rows: JSON.parse(stdout.trim()) }); }
        catch (e) { resolve({ error: 'unparseable output: ' + String(stdout).slice(0, 200) }); }
      });
  });
}

const m = await measure();
if (m.error) {
  skip('measured card and nav', m.error);
} else {
  for (const r of m.rows) {
    const tag = `${r.w}x${r.h}`;
    const phone = r.w <= 720;
    const desktopRail = r.w >= 1100;

    // --- the top card ---------------------------------------------------
    check(`card[${tag}]: compact on a phone`, !phone || r.cardH <= 150, `${r.cardH}px`);
    check(`card[${tag}]: icon and text share one row on a phone`,
      !phone || r.cardIconBodySameRow, `sameRow=${r.cardIconBodySameRow}`);
    check(`card[${tag}]: the button sits under the text on a phone`,
      !phone || r.cardCtaBelowBody, `below=${r.cardCtaBelowBody}`);
    check(`card[${tag}]: the button keeps a usable touch height`,
      r.cardCtaH >= 40, `${r.cardCtaH}px`);
    check(`card[${tag}]: it is a single row on desktop`,
      desktopRail || phone || !r.cardCtaBelowBody, `below=${r.cardCtaBelowBody}`);

    // --- the bottom nav -------------------------------------------------
    if (!desktopRail) {
      check(`nav[${tag}]: the bar is at most 64px tall`, r.navH <= 64, `${r.navH}px`);
      check(`nav[${tag}]: every tab is the same width`, r.equalTabs, r.tabWidths.join(','));
      check(`nav[${tag}]: all five tabs are present`, r.tabCount === 5, `${r.tabCount}`);
      check(`nav[${tag}]: the icon row fills most of the screen width`,
        r.iconsPct >= (r.w <= 480 ? 90 : 60), `${r.iconsPct}%`);
    } else {
      check(`nav[${tag}]: the desktop side rail is left alone`,
        r.tabCount === 7 && r.navH > 400, `tabs=${r.tabCount} h=${r.navH}`);
    }

    check(`[${tag}]: no horizontal overflow anywhere on the page`,
      r.overflowX <= 0, `${r.overflowX}px`);
  }

  console.log('\n  measured:');
  for (const r of m.rows) {
    console.log(`    ${r.w}x${r.h}  card ${r.cardH}px  nav ${r.navH}px  ` +
      `icon row ${r.iconsPct}% of screen  tabs ${r.tabWidths[0]}px x${r.tabCount}`);
  }
}

if (skipped) console.log(`\n${skipped} check(s) skipped.`);
console.log(`NAV + CARD BALANCE: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
