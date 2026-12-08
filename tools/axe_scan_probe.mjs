/* R-21 exploratory axe scan (not part of npm test yet).
   Usage: SKH_FIREBASE_SDK_DIR=... node tools/axe_scan_probe.mjs
   Scans key guest-visible states with axe-core (wcag2a, wcag2aa, wcag21a, wcag21aa)
   and prints every violation grouped by impact. */
import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';

const BASE = process.env.AXE_BASE || 'http://localhost:8080/';
const SDK = process.env.SKH_FIREBASE_SDK_DIR ? process.env.SKH_FIREBASE_SDK_DIR.replace(/\/?$/, '/') : null;

const states = [
  { name: 'home-guest', setup: async (p) => { await p.waitForTimeout(6500); const w = await p.$('button:has-text("ENDELEA NDANI")'); if (w) { try { await w.click({ timeout: 1500 }); } catch (e) {} } await p.waitForTimeout(800); } },
  { name: 'auth-modal', setup: async (p) => { await p.waitForTimeout(6500); await p.evaluate(() => { try { window.skhOpenAuth && window.skhOpenAuth(); } catch (e) {} const b = document.querySelector('[onclick*="Auth"],[onclick*="auth"]'); if (b) b.click(); }).catch(() => {}); await p.waitForTimeout(1200); } },
  { name: 'search-open', setup: async (p) => { await p.waitForTimeout(6500); await p.evaluate(() => { const i = document.querySelector('input[type="search"],#searchInput,.search-wrap input'); if (i) i.focus(); }).catch(() => {}); await p.waitForTimeout(600); } }
];

const b = await chromium.launch();
let totals = { critical: 0, serious: 0, moderate: 0, minor: 0 };
for (const st of states) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  if (SDK) await p.route(/gstatic\.com\/firebasejs\/10\.8\.1\/(.+\.js)/, async r => {
    const { readFileSync } = await import('node:fs');
    return r.fulfill({ status: 200, contentType: 'application/javascript', body: readFileSync(SDK + r.request().url().split('/').pop()) });
  });
  await p.goto(BASE, { waitUntil: 'domcontentloaded' });
  try { await st.setup(p); } catch (e) { console.log('setup error', st.name, String(e).slice(0, 200)); }
  const res = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  console.log(`\n=== ${st.name}: ${res.violations.length} rule violations ===`);
  for (const v of res.violations) {
    totals[v.impact] = (totals[v.impact] || 0) + 1;
    console.log(` [${v.impact}] ${v.id} — ${v.help} (${v.nodes.length} nodes)`);
    for (const n of v.nodes.slice(0, 3)) console.log(`    ${n.target.join(' ')} :: ${String(n.failureSummary || '').split('\n')[0]}`);
    if (v.nodes.length > 3) console.log(`    … +${v.nodes.length - 3} more`);
  }
  await ctx.close();
}
console.log('\nTOTALS by impact (rule count):', JSON.stringify(totals));
await b.close();
