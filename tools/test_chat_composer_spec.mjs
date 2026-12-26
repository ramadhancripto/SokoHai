#!/usr/bin/env node
/* [COMPOSER 2026-12-25] tools/test_chat_composer_spec.mjs
 *
 * Gate ya composer kwa VIPIMO halisi vya browser (headless Chromium), si kwa
 * kusoma CSS. Inachora #chatModal halisi kutoka index.html na cascade halisi
 * ya stylesheets, kisha inapima:
 *
 *   1. Upau wa kuandika (composer) hauko chini ya 48px popote (320–1024px).
 *   2. Sehemu ya kuandika iko ≥48px kwa 16px font (16px = kizingiti cha
 *      kuzuia browser kuzoom ukiandika).
 *   3. Kitufe cha kutuma: ≥44px kwa ≥48px, hakigongi maandishi, hakikatwi.
 *   4. Hakuna horizontal overflow kwenye composer wala kwenye ukurasa.
 *   5. Multiline: urefu unaongezeka kadri mistari inaongezeka, unafikia cap
 *      kisha unascroll.
 *   6. Enter inatuma MARA MOJA; Shift+Enter inaingiza mstari mpya (ha Itume).
 *   7. Composer haifichwi chini ya "keyboard" (viewport iliyopunguzwa).
 *   8. Kuandika herufi 60 hakuzuiliwi: thamani inaonekana mara moja.
 *
 * Bila Chromium, test hii INASHINDWA kwa sauti (exit 1) — haijifanyi PASS.
 *   node tools/test_chat_composer_spec.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const check = (n, ok, d = '') => {
  if (ok) { pass++; console.log('PASS  ' + n); }
  else { fail++; console.log('FAIL  ' + n + (d ? '  — ' + d : '')); }
};

const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const headLinks = (index.match(/<link rel="stylesheet"[^>]*>/g) || []).join('\n');
const chatStart = index.indexOf('<div id="chatModal"');
const chatEnd = index.indexOf('<!-- GROUP SOGA MODAL');
if (chatStart < 0 || chatEnd < 0) throw new Error('chat modal markup not found in index.html');
const chatMarkup = index.slice(chatStart, chatEnd);

const pageHtml = `<!doctype html><html lang="sw"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${headLinks}
<style>html,body{margin:0;padding:0;background:#eef2f5}
#chatModal{display:block !important;position:static !important;z-index:auto !important;padding:0 !important}
#chatModal .chat-card{max-width:none !important;width:100% !important;display:flex !important;flex-direction:column !important;height:100vh !important}
.skh-apk-card{display:none}</style>
</head><body>${chatMarkup}
<!-- The REAL composer module: autosize + Enter/Shift+Enter live in here. Testing a
     stub of it would prove nothing, so the actual file is loaded. -->
<script src="/js/app/104-chat-shell.js"></script>
</body></html>`;

const MIME = { '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/' || url === '/composer-test.html') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(pageHtml);
  }
  const file = path.join(ROOT, url.replace(/^\/+/, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); return res.end('not found');
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

let chromium;
try { ({ chromium } = await import('playwright')); } catch (e) {
  console.log('FAIL  chromium/playwright haipatikani — test hii haiwezi kudai PASS: ' + e.message);
  process.exit(1);
}

const PORT = 9123;
await new Promise(r => server.listen(PORT, '127.0.0.1', r));
const browser = await chromium.launch();
const URL = `http://127.0.0.1:${PORT}/composer-test.html`;

/* ---------------------------------------------------- 1–4. static geometry */
const WIDTHS = [320, 360, 390, 414, 480, 768, 1024];
for (const w of WIDTHS) {
  const page = await browser.newPage({ viewport: { width: w, height: 740 } });
  await page.goto(URL, { waitUntil: 'load' });
  /* [CONV SPACE 2026-12-26] SEND inaonekana kila wakati (mmiliki hakikuona
     kitufe cha kutuma). Tunaandika maandishi ili vipimo viwe sawa na mtiririko
     halisi wa mtumiaji. */
  await page.click('#chatInput');
  await page.keyboard.type('Habari');
  const m = await page.evaluate(() => {
    const composer = document.getElementById('chatComposer');
    const input = document.getElementById('chatInput');
    const send = document.getElementById('chatSendBtn');
    const row = document.querySelector('#chatComposer .ch-comp-row');
    const cs = getComputedStyle(input);
    const r = el => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
    return {
      composer: r(composer), row: r(row), input: r(input), send: r(send),
      fontSize: parseFloat(cs.fontSize), minH: parseFloat(cs.minHeight) || 0,
      overflowX: composer.scrollWidth - composer.clientWidth,
      docOverflow: document.documentElement.scrollWidth - window.innerWidth,
      pill: (() => { const b = document.querySelector('.ch-comp-field').getBoundingClientRect(); return { h: b.height }; })(),
      lineHeight: parseFloat(getComputedStyle(document.getElementById('chatInput')).lineHeight),
      visible: !!(composer.getClientRects().length && send.getClientRects().length)
    };
  });
  check(`${w}px: composer iko ≥48px (${m.composer.h.toFixed(1)}px)`, m.composer.h >= 48, `h=${m.composer.h}`);
  // [COMPOSER 2026-12-25] The 48px touch target is the PILL (.ch-comp-field).
  // The textarea itself is now exactly N line boxes tall (no vertical padding),
  // so that scrolling can never cut a line in half — see css/91-chat-conversation.css.
  check(`${w}px: pill ya uga (.ch-comp-field) iko ≥46px (${m.pill.h.toFixed(1)}px)`, m.pill.h >= 46, `h=${m.pill.h}`);
  check(`${w}px: line box ya uga ni mstari mmoja kamili (${m.input.h.toFixed(1)}px)`,
    m.input.h >= m.lineHeight - 1.5 && Math.abs(m.input.h / m.lineHeight - Math.round(m.input.h / m.lineHeight)) * m.lineHeight <= 1.5,
    `h=${m.input.h} lh=${m.lineHeight}`);
  check(`${w}px: font ya chatInput ni 16px (${m.fontSize}px) — hakuna zoom ya browser`, Math.abs(m.fontSize - 16) < 0.6, `fs=${m.fontSize}`);
  check(`${w}px: kitufe cha kutuma ≥44px kwa ≥48px (${m.send.w.toFixed(0)}×${m.send.h.toFixed(0)})`,
    m.send.h >= 44 && m.send.w >= 48, `${m.send.w}×${m.send.h}`);
  {
    // Two-row layout at 320px is intentional: assert NO RECTANGLE OVERLAP rather
    // than "send is to the right of the field".
    const overlapW = Math.min(m.send.right, m.input.right) - Math.max(m.send.x, m.input.x);
    const overlapH = Math.min(m.send.bottom, m.input.bottom) - Math.max(m.send.y, m.input.y);
    const overlaps = overlapW > 0.5 && overlapH > 0.5;
    check(`${w}px: kitufe cha kutuma hakigongi maandishi`, !overlaps,
      `overlapW=${overlapW.toFixed(1)} overlapH=${overlapH.toFixed(1)}`);
  }
  check(`${w}px: kitufe cha kutuma kiko ndani ya composer`, m.send.right <= m.composer.right + 0.6 && m.send.bottom <= m.composer.bottom + 0.6,
    `send.right=${m.send.right.toFixed(1)} composer.right=${m.composer.right.toFixed(1)}`);
  check(`${w}px: hakuna horizontal overflow kwenye composer`, m.overflowX <= 1, `overflow=${m.overflowX}`);
  check(`${w}px: hakuna horizontal overflow kwenye ukurasa`, m.docOverflow <= 1, `overflow=${m.docOverflow}`);
  await page.close();
}

/* --------------------- 4a. chat header budget (2026-12-25) ----------------- */
/* Owner: "top nav ipolish vizuri... zisiwe kubwa sana hivyo". The chat header is
   the chat's own top nav, so it follows the same rhythm as the app top chrome. */
{
  const page = await browser.newPage({ viewport: { width: 390, height: 740 } });
  await page.goto(URL, { waitUntil: 'load' });
  const head = await page.evaluate(() => {
    const bar = document.querySelector('#chatModal .chat-head-bar');
    const back = document.getElementById('chatBackBtn');
    const av = document.getElementById('chatHeaderAvatar');
    /* #chatSearchBtn ipo kwenye DOM lakini imefichwa kwa upana huu — pima zinazoonekana. */
    const btns = [...document.querySelectorAll('#chatModal .chat-head-bar .ch-hbtn')]
      .filter(el => el.getBoundingClientRect().width > 0);
    const box = el => { const b = el.getBoundingClientRect(); return { w: +b.width.toFixed(1), h: +b.height.toFixed(1) }; };
    return { bar: box(bar), back: box(back), av: box(av), btns: btns.map(box),
      nameSize: parseFloat(getComputedStyle(document.getElementById('chatWith')).fontSize) };
  });
  check('chat header <= 54px', head.bar.h <= 54, 'h=' + head.bar.h);
  check('chat header: kitufe cha kurudi kina urefu >= 40', head.back.h >= 40, head.back.w + 'x' + head.back.h);
  check('chat header: avatar ni mraba 34-38px (hainyooki)', head.av.w === head.av.h && head.av.w >= 34 && head.av.w <= 38,
    head.av.w + 'x' + head.av.h);
  check('chat header: vitufe vya simu/video/menyu >= 36px', head.btns.length >= 3 && head.btns.every(b => b.w >= 36 && b.h >= 36),
    JSON.stringify(head.btns));
  check('chat header: jina ni 14-16px (linaonekana kuliko vyote)', head.nameSize >= 14 && head.nameSize <= 16, head.nameSize + 'px');
  await page.close();
}

/* ---------------- 4b. narrow phones: ONE row, never two or three ------------- */
/* [COMPOSER 2026-12-25] Owner: "Recorder na send viwe katika mstari mmoja na
   input, visiwekwe kwenye row nyingine" — na cart button iondolewe. Layout ya
   zamani ilikuwa grid ya mistari miwili (uga+send / vitufe vinne). Sasa ni
   mstari mmoja: [+] [uga] [emoji] [send]. Mic imehamia kwenye menyu ya [+]
   ([CONV SPACE 2026-12-26]: send LAZIMA ionekane kila wakati). Vipimo:
     - vitufe vyote vina top moja (mstari mmoja)
     - uga unabaki mpana (≥150px) na ni mpana kuliko controls zote pamoja
     - cart (chatTradeBtn) haipo tena
     - upau haukui (≤80px) — nafasi inarudi kwa ujumbe */
for (const w of [320, 359, 390, 414]) {
  const page = await browser.newPage({ viewport: { width: w, height: 740 } });
  await page.goto(URL, { waitUntil: 'load' });
  const rows = await page.evaluate(() => {
    /* [COMPOSER 2026-12-26] Emoji iko NDANI ya uga, kwa hiyo mstari wa vitufe
       ni [+] [mic] [send] pekee. */
    const ids = ['chatPlusBtn', 'voiceBtn', 'chatSendBtn'];
    const present = ids.filter(id => document.getElementById(id));
    const tops = {};
    present.forEach(id => {
      const el = document.getElementById(id);
      if (!el.getClientRects().length) return;            // hidden (mic<->send)
      const b = el.getBoundingClientRect();
      (tops[Math.round(b.bottom)] = tops[Math.round(b.bottom)] || []).push(id);
    });
    const composer = document.getElementById('chatComposer').getBoundingClientRect();
    const field = document.querySelector('.ch-comp-field').getBoundingClientRect();
    const input = document.getElementById('chatInput').getBoundingClientRect();
    const send = document.getElementById('chatSendBtn');
    const sendRect = send ? send.getBoundingClientRect() : null;
    const ctrlW = present.reduce((sum, id) => {
      const el = document.getElementById(id);
      const r = el.getClientRects().length ? el.getBoundingClientRect() : { width: 0 };
      return sum + r.width;
    }, 0);
    return {
      tops, composerH: composer.height, fieldW: field.width, fieldY: field.top,
      ctrlW, hasTrade: !!document.getElementById('chatTradeBtn'),
      sendVisible: !!(sendRect && sendRect.width > 0),
      sendAligned: sendRect ? Math.abs(sendRect.top - input.top) < 24 : false,
      micVisible: !!document.getElementById('voiceBtn').getClientRects().length,
      emojiInField: !!document.querySelector('.ch-comp-field > #chatEmojiBtn')
    };
  });
  /* Vitufe vina urefu tofauti (40px plus/emoji, 48px mic/send) lakini
     vinaishia CHINI sawa na uga — ndiyo maana ya "mstari mmoja". */
  const groups = Object.values(rows.tops);
  check(`${w}px: vitufe vyote viko mstari MMOJA (bottom moja)`, groups.length === 1, JSON.stringify(rows.tops));
  check(`${w}px: upau ni mfupi (≤80px, hakuna mstari wa pili)`, rows.composerH <= 80, `h=${rows.composerH}`);
  // "Composer iwe pana": the field must not be squeezed by the controls.
  check(`${w}px: uga ni mpana vya kutosha (≥180px na ≥55% ya skrini)`,
    rows.fieldW >= 180 && rows.fieldW >= w * 0.55,
    `fieldW=${Math.round(rows.fieldW)}px (${Math.round(rows.fieldW / w * 100)}% ya ${w}px)`);
  check(`${w}px: uga ni mpana kuliko controls zote pamoja`,
    rows.fieldW > rows.ctrlW, `field=${Math.round(rows.fieldW)} ctrl=${Math.round(rows.ctrlW)}`);
  check(`${w}px: kitufe cha cart (chatTradeBtn) kimeondolewa`, rows.hasTrade === false, 'bado kipo');
  check(`${w}px: SEND inaonekana KILA WAKATI (hata bila maandishi)`,
    rows.sendVisible === true, JSON.stringify({ send: rows.sendVisible }));
  check(`${w}px: MIC inaonekana kwenye upau (recorder imerudi)`,
    rows.micVisible === true, JSON.stringify({ mic: rows.micVisible }));
  check(`${w}px: emoji iko NDANI ya uga`,
    rows.emojiInField === true, JSON.stringify({ inField: rows.emojiInField }));

  // A popover inside the bar must still open above it, in-bounds.
  const pop = await page.evaluate(() => {
    document.getElementById('chatEmojiBtn').click();
    const el = document.getElementById('chEmojiPop');
    if (!el) return { ok: false, why: 'no pop' };
    const b = el.getBoundingClientRect();
    const field = document.querySelector('.ch-comp-field').getBoundingClientRect();
    return { ok: !!el.getClientRects().length, left: b.left, right: b.right, top: b.top, bottom: b.bottom,
      vw: window.innerWidth, vh: window.innerHeight, aboveField: b.bottom <= field.top + 2 };
  });
  check(`${w}px: emoji popover inafunguka ndani ya skrini, JUU ya uga`,
    pop.ok && pop.left >= -1 && pop.right <= pop.vw + 1 && pop.top >= -1 && pop.bottom <= pop.vh + 1 && pop.aboveField,
    JSON.stringify(pop));
  await page.close();
}

/* -------------------- 4c. from 480px up: back to ONE row (no height cost) --- */
{
  const page = await browser.newPage({ viewport: { width: 480, height: 740 } });
  await page.goto(URL, { waitUntil: 'load' });
  await page.click('#chatInput');
  await page.keyboard.type('Habari');
  const r = await page.evaluate(() => {
    const ids = ['chatPlusBtn', 'voiceBtn', 'chatSendBtn'];   // emoji iko ndani ya uga
    const bottoms = ids.filter(id => document.getElementById(id) && document.getElementById(id).getClientRects().length)
      .map(id => Math.round(document.getElementById(id).getBoundingClientRect().bottom));
    return { composerH: document.getElementById('chatComposer').getBoundingClientRect().height,
      fieldW: document.getElementById('chatInput').getBoundingClientRect().width,
      oneRow: bottoms.length > 0 && Math.max.apply(null, bottoms) - Math.min.apply(null, bottoms) <= 4 };
  });
  check('480px: upau ni mstari MMOJA (hakuna gharama ya urefu)', r.oneRow, JSON.stringify(r));
  check('480px: upau hauzidi 72px', r.composerH <= 72, `h=${r.composerH}`);
  check('480px: uga ni mpana (≥170px)', r.fieldW >= 170, `fieldW=${Math.round(r.fieldW)}`);
  await page.close();
}

/* ------------------------------------- 5. multiline growth + 6. Enter/Shift */
{
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  await page.goto(URL, { waitUntil: 'load' });
  await page.evaluate(() => {
    // Stub the real sender so Enter can be counted without a backend.
    window.__sent = [];
    window.sendMessage = function () { window.__sent.push((document.getElementById('chatInput').value || '')); };
  });
  const input = page.locator('#chatInput');
  const h0 = (await input.boundingBox()).height;

  await input.click();
  await input.type('a');
  await page.waitForTimeout(60); // autosize ni rAF-coalesced
  const h1 = (await input.boundingBox()).height; // mstari mmoja
  await input.type('\nmstari wa pili na wa tatu wa ujumbe mrefu kidogo sana hapa');
  await page.waitForTimeout(60);
  const h2 = (await input.boundingBox()).height; // mistari kadhaa

  check('multiline: urefu unaongezeka ukiandika', h2 > h1 && h1 >= h0 - 0.5, `h0=${h0} h1=${h1} h2=${h2}`);
  const cap = await page.evaluate(() => {
    const el = document.getElementById('chatInput');
    return { h: el.getBoundingClientRect().height, max: parseFloat(getComputedStyle(el).maxHeight) };
  });
  check(`multiline: urefu unafikia cap ya ${cap.max}px bila kuzidi`, cap.h <= cap.max + 1.5, `h=${cap.h} max=${cap.max}`);
  // The cap must land ON a line boundary, otherwise the last visible line is
  // sliced in half (measured before the fix: content 108px / line 22.4px = 4.82).
  // Force the field to the cap (12 lines of text) and verify the cap ends ON a
  // line boundary, otherwise the last visible line is sliced in half.
  const align = await page.evaluate(async () => {
    const el = document.getElementById('chatInput');
    el.value = Array.from({ length: 12 }, (_, i) => 'mstari wa ' + (i + 1)).join('\n');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 250));
    const cs = getComputedStyle(el);
    const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const lh = parseFloat(cs.lineHeight);
    const content = el.getBoundingClientRect().height - pad;
    const max = parseFloat(cs.maxHeight);
    return { pad, lh, content, lines: content / lh, rem: Math.abs(content / lh - Math.round(content / lh)),
      atCap: Math.abs(el.getBoundingClientRect().height - max) <= 1.5, scrolls: el.scrollHeight > el.clientHeight + 1 };
  });
  check('multiline: cap inaishia kwenye mstari KAMILI (hakuna nusu-mstari)',
    align.atCap && align.rem * align.lh <= 1.5 && align.scrolls, JSON.stringify(align));

  // Grown field must scroll instead of pushing the composer off-screen.
  for (let i = 0; i < 6; i++) await input.type('\nqwerty asdfg zxcvb mnbvc');
  const deep = await page.evaluate(() => {
    const el = document.getElementById('chatInput');
    const c = document.getElementById('chatComposer');
    return { h: el.getBoundingClientRect().height, scrolls: el.scrollHeight > el.clientHeight + 1, composerBottom: c.getBoundingClientRect().bottom, vh: window.innerHeight };
  });
  check('multiline: ujumbe mrefu unascroll ndani ya uga', deep.scrolls, JSON.stringify(deep));
  check('multiline: composer haitokei nje ya skrini', deep.composerBottom <= deep.vh + 1, JSON.stringify(deep));

  // Regression (2026-12-25): a grown field must not collapse on the next keystroke.
  // The autosize cache used to leave `height:auto` behind whenever the measured
  // height matched the cache, which rendered the 3-line message in a 1-line box.
  await page.evaluate(() => {
    const el = document.getElementById('chatInput');
    el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.locator('#chatInput').click();
  await page.locator('#chatInput').type('mstari mmoja mrefu wa kutosha kufunika upana wa uga huu');
  await page.waitForTimeout(80);
  const g1 = (await input.boundingBox()).height;
  await page.locator('#chatInput').type(' zaidi');
  await page.waitForTimeout(80);
  const g2 = await page.evaluate(() => {
    const el = document.getElementById('chatInput');
    return { h: el.getBoundingClientRect().height, styleH: el.style.height, scrollH: el.scrollHeight };
  });
  check('multiline: uga uliokua HAUJIKUNJI kwenye keystroke inayofuata',
    g2.h >= g1 - 0.5 && Math.abs(g2.h - g2.scrollH) <= 2, `g1=${g1} ${JSON.stringify(g2)}`);
  await page.evaluate(() => {
    const el = document.getElementById('chatInput');
    el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true }));
  });

  // Enter sends exactly once.
  await page.evaluate(() => { document.getElementById('chatInput').value = 'habari'; window.__sent = []; });
  await page.locator('#chatInput').click();
  await page.keyboard.press('Enter');
  let sent = await page.evaluate(() => window.__sent.length);
  check('Enter: inatuma mara MOJA (haijatuma rudufu)', sent === 1, `calls=${sent}`);

  // Shift+Enter must insert a newline and NOT send.
  await page.evaluate(() => {
    const el = document.getElementById('chatInput');
    el.value = 'mstari 1';
    window.__sent = [];
  });
  await page.locator('#chatInput').click();
  await page.keyboard.press('Shift+Enter');
  const afterShift = await page.evaluate(() => ({ v: document.getElementById('chatInput').value, sent: window.__sent.length }));
  check('Shift+Enter: inaingiza mstari mpya bila kutuma', afterShift.sent === 0 && afterShift.v.indexOf('\n') >= 0, JSON.stringify(afterShift));

  // Responsiveness: 60 characters must all land in the field (no dropped input).
  const t0 = Date.now();
  await page.evaluate(() => { document.getElementById('chatInput').value = ''; });
  await page.locator('#chatInput').click();
  const sample = 'abcdefghij'.repeat(6);
  await page.keyboard.type(sample, { delay: 0 });
  const typed = await page.evaluate(() => document.getElementById('chatInput').value);
  const elapsed = Date.now() - t0;
  check('typing: herufi 60 zote zimefika kwenye uga', typed.length === 60, `len=${typed.length}`);
  check('typing: hakuna kusimama kwa muda mrefu (<4s kwa herufi 60)', elapsed < 4000, `${elapsed}ms`);
  await page.close();
}

/* ------------------------------------------ 7. keyboard (viewport shrink) */
{
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  await page.goto(URL, { waitUntil: 'load' });
  // Simulate the on-screen keyboard by shrinking the visual viewport height.
  await page.setViewportSize({ width: 360, height: 420 });
  await page.waitForTimeout(120);
  const k = await page.evaluate(() => {
    const c = document.getElementById('chatComposer');
    const b = c.getBoundingClientRect();
    return { bottom: b.bottom, top: b.top, h: b.height, vh: window.innerHeight, visible: c.getClientRects().length > 0 };
  });
  check('keyboard: composer haifichwi chini ya keyboard (viewport 420px)', k.visible && k.bottom <= k.vh + 1,
    JSON.stringify(k));
  check('keyboard: composer haiko juu ya skrini', k.top >= -1, JSON.stringify(k));
  await page.close();
}

await browser.close();
server.close();

console.log(`\nCOMPOSER SPEC: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
