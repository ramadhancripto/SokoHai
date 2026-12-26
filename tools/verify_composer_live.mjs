/* verify_composer_live.mjs — [CONV SPACE 2026-12-26]
   Kipimo cha mwisho kwenye app HALISI (index.html) kwa 320–414px:
   send inaonekana kila wakati, uga ni mpana, mandhari = #ECE5DD tambarare.
   Pia inachukua screenshots: composer tupu, composer na maandishi,
   menyu ya [+] ikiwa wazi (kipengele cha sauti).
   Matumizi:
     node tools/verify_composer_live.mjs
*/
import { chromium } from 'playwright';
import fs from 'fs';

const BASE = process.env.SKH_URL || 'http://demo.e2b.app:5055/';
const OUT = process.env.SHOT_DIR || 'preview/screenshots';
fs.mkdirSync(OUT, { recursive: true });

const b = await chromium.launch({ args: ['--no-sandbox', '--host-resolver-rules=MAP demo.e2b.app 127.0.0.1'] });

const rows = [];
for (const w of [320, 360, 390, 414]) {
  const ctx = await b.newContext({ viewport: { width: w, height: 780 }, isMobile: w < 500, hasTouch: w < 500, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message.slice(0, 120)));
  await p.goto(BASE, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(5000);
  const w2 = await p.$('button:has-text("ENDELEA NDANI")'); if (w2) { try { await w2.click({ timeout: 1000 }); } catch (e) {} }
  await p.waitForTimeout(400);
  const m = await p.evaluate(() => {
    // Kipimo pekee: fungua chat modal vizuri bila backend.
    const modal = document.getElementById('chatModal');
    if (modal) { modal.style.display = 'flex'; modal.classList.add('open'); }
    const R = s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect();
      return { w: +r.width.toFixed(1), h: +r.height.toFixed(1), x: +r.x.toFixed(1) }; };
    const vis = s => { const e = document.querySelector(s); return !!(e && e.getClientRects().length && e.getBoundingClientRect().width > 0); };
    const bg = document.getElementById('chatMessages') ? getComputedStyle(document.getElementById('chatMessages')) : null;
    return {
      composer: R('#chatComposer'), field: R('.ch-comp-field'),
      plus: R('#chatPlusBtn'), emoji: R('#chatEmojiBtn'), send: R('#chatSendBtn'),
      sendVis: vis('#chatSendBtn'), micVis: vis('#voiceBtn'),
      bg: bg && bg.backgroundColor, bgImg: bg && bg.backgroundImage,
      voiceItem: !!document.getElementById('chPlusVoice'), /* imeondolewa: mic iko kwenye upau */
      emojiInField: !!document.querySelector('.ch-comp-field > #chatEmojiBtn'),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });
  rows.push({ w, ...m });

  await p.screenshot({ path: `${OUT}/live-${w}-a-empty.png`, clip: { x: 0, y: 780 - 160, width: w, height: 160 } });
  await p.click('#chatInput');
  await p.keyboard.type('Habari, naitaji kujua bei ya kitanda');
  await p.waitForTimeout(250);
  await p.screenshot({ path: `${OUT}/live-${w}-b-typed.png`, clip: { x: 0, y: 780 - 200, width: w, height: 200 } });
  await p.evaluate(() => { document.getElementById('chatInput').value = ''; document.getElementById('chatPlusBtn').click(); });
  await p.waitForTimeout(350);
  await p.screenshot({ path: `${OUT}/live-${w}-c-plusmenu.png`, clip: { x: 0, y: 780 - 480, width: w, height: 480 } });
  await p.click('#chatInput');
  await p.keyboard.type('Habari');
  await p.evaluate(() => { document.getElementById('chatInput').value = ''; document.getElementById('chatInput').dispatchEvent(new Event('input', { bubbles: true })); });
  await p.waitForTimeout(200);
  await p.screenshot({ path: `${OUT}/live-${w}-d-empty-send.png`, clip: { x: 0, y: 780 - 140, width: w, height: 140 } });
  await p.evaluate(() => { try { window.skhChatPopClose && window.skhChatPopClose(); } catch (e) {} });
  if (errs.length) console.log(w + 'px page errors:', errs.slice(0, 2));
  await ctx.close();
}
await b.close();

console.log('\nwidth | composer | field  | %screen | plus | emoji(ndani) | send        | mic | bg                | img  | overflow');
for (const r of rows) {
  console.log([
    r.w, r.composer.w, r.field.w, Math.round(r.field.w / r.w * 100) + '%',
    r.plus && r.plus.w, r.emoji && r.emoji.w,
    (r.send ? r.send.w + 'x' + r.send.h : 'x') + (r.sendVis ? ' ✓' : ' ✗'),
    r.micVis ? 'yes ✓' : 'HIDDEN ✗', r.bg, r.bgImg, r.overflow
  ].join(' | '));
}
/* [COMPOSER 2026-12-26] Mikono miwili sasa inaonekana: mic NA send kwenye upau;
   emoji iko ndani ya uga; menyu ya + haina tena kipengele cha sauti. */
const bad = rows.filter(r => !r.sendVis || !r.micVis || !r.emojiInField || r.overflow > 1
  || r.bg !== 'rgb(236, 229, 221)' || r.bgImg !== 'none');
console.log('\n' + (bad.length ? 'FAIL: ' + bad.length + ' width(s) hazikidhi makubaliano' : 'OK: makubaliano yote yamekidhiwa kwa upana wote 320–414px'));
process.exit(bad.length ? 1 : 0);
