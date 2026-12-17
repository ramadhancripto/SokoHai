// Skip-link + main landmark at mobile and desktop. HTML-only; no mocked success.
import { chromium } from 'playwright';

const BASE = process.env.SKH_URL || 'http://127.0.0.1:5055/';
let pass = 0, fail = 0;
const ok = (n, c, extra) => {
  if (c) { pass++; console.log('  PASS ' + n); }
  else { fail++; console.log('  FAIL ' + n + (extra ? ' → ' + extra : '')); }
};

const browser = await chromium.launch({ args: ['--no-sandbox'] });
for (const [tag, vp] of [['mobile', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 800 }]]) {
  const page = await browser.newPage({ viewport: vp });
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 30000 });
  const d = await page.evaluate(() => {
    const skip = document.querySelector('a.skh-skip-link');
    const main = document.getElementById('skhMain');
    const cs = skip ? getComputedStyle(skip) : null;
    return {
      href: skip ? skip.getAttribute('href') : null,
      text: skip ? (skip.textContent || '').trim() : '',
      mainRole: main ? main.getAttribute('role') : null,
      mainTag: main ? main.tagName : null,
      skipTop: cs ? cs.top : null
    };
  });
  ok(tag + ': skip link href #skhMain', d.href === '#skhMain', JSON.stringify(d));
  ok(tag + ': skip link has Swahili text', /Ruka kwenda maudhui/i.test(d.text));
  ok(tag + ': main landmark', d.mainRole === 'main');
  await page.keyboard.press('Tab');
  const focused = await page.evaluate(() => {
    const el = document.activeElement;
    return { cls: el && el.className, href: el && el.getAttribute && el.getAttribute('href') };
  });
  ok(tag + ': first Tab can reach skip or another control', !!(focused.cls || focused.href), JSON.stringify(focused));
  await page.close();
}
await browser.close();
console.log(`\nA11Y BROWSER: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
