#!/usr/bin/env node
/* [CONV SPACE 2026-12-25] tools/test_chat_conversation_space_spec.mjs
 *
 * Gate ya marekebisho ya nafasi ya mazungumzo + composer, kwa VIPIMO halisi
 * vya browser (headless Chromium) juu ya markup HALISI kutoka index.html.
 *
 * Inathibitisha:
 *   A. Composer ni MSTARI MMOJA: [+] [uga] [emoji] [send] kwa 320–768
 *      [CONV SPACE 2026-12-26] Mmiliki: "sijaona send button" + "typing bar
 *      inatakiwa iwe ndefu". Kwa hiyo:
 *      - SEND inaonekana KILA WAKATI (hata uga ukiwa tupu)
 *      - mic haiko kwenye upau; rekodi ya sauti iko kwenye menyu ya [+]
 *      - uga ni mpana kuliko controls zote pamoja, hakuna overflow
 *   B. Multiline: uga unakua, controls zinabaki chini kwenye mstari mmoja
 *   C. Keyboard (viewport 420px): composer haifichwi, iko chini kabisa
 *   D. Emoji picker: makundi ≥4, grid ina emoji, kuchagua kunaingiza mahali pa
 *      cursor na kujifunga
 *   E. Vitendo: hakuna `.ch-actions` chini ya ujumbe; long-press/right-click
 *      inafungua sheet ile ile ya vitendo
 *   F. Kadi ya oda: maelezo yamefichwa kwa default, chevron inafungua
 *   G. Sticky product card: collapsed = picha pekee; expanded = maelezo
 *   H. Background ya mazungumzo ni #ECE5DD
 *
 * Fixtures ni za jaribio pekee (zinadhamiriwa hapa, hazijaunganishwa kwenye app).
 *   node tools/test_chat_conversation_space_spec.mjs
 *   SHOTS=1 node tools/test_chat_conversation_space_spec.mjs   # + picha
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
const a = index.indexOf('<div id="chatModal"'), b = index.indexOf('<!-- GROUP SOGA MODAL');
if (a < 0 || b < 0) throw new Error('chat modal markup haipatikani');
const chatMarkup = index.slice(a, b);

const FIXTURE = `
<script>
(function () {
  window.__seed = function () {
    var stream = document.getElementById('chatMessages');
    if (!stream) return false;
    stream.innerHTML =
      '<div class="ch-msg" data-msgid="m1" data-mine="0"><div class="chat-bubble them">Habari, Redmi Note 13 ipo?</div><div class="ch-meta"><span>12:38</span></div></div>'
      + '<div class="ch-msg" data-msgid="m2" data-mine="1"><div class="chat-bubble me">Ndiyo ipo. Bei ni TZS 380,000.</div><div class="ch-meta"><span>12:39</span></div></div>'
      /* Kadi ya oda — markup ile ile ya renderOrderCard (2026-12-25) */
      + '<div class="ch-msg" data-msgid="m3" data-mine="0"><div class="chat-bubble them">'
      +   '<div class="ch-card ch-card-order" data-ch-card="order" onclick="void 0">'
      +     '<button type="button" class="ch-order-toggle" aria-expanded="false" aria-label="Onyesha maelezo" onclick="event.stopPropagation();window.skhChatCardToggle(this)"></button>'
      +     '<div class="ch-card-ico"></div>'
      +     '<div class="ch-card-info"><span class="ch-card-title">Oda #SH48213</span>'
      +       '<span class="ch-card-price">TSh 380,000</span>'
      +       '<span class="ch-order-badge ch-order-badge--ok">SokoPay Imelindwa</span>'
      +       '<div class="ch-card-more ch-order-more"><span class="ch-card-sub">Redmi Note 13 × 1</span>'
      +         '<span class="ch-card-sub">Bei ya makubaliano: <b>TSh 380,000</b></span>'
      +         '<span class="ch-card-link">Tazama Oda →</span></div>'
      +     '</div></div></div><div class="ch-meta"><span>12:40</span></div></div>';
    return true;
  };
  /* Sticky product summary kama inavyoonekana baada ya 142-chat-context-summary:
     .ch-ctxcard.ch-ctx-summary (picha + jina) + .ch-ctx-toggle */
  window.__seedCtx = function () {
    var host = document.getElementById('chatContextBar');
    if (!host) {
      /* renderContextBar (34-chat-core.js) huunda host hii juu ya composer;
         hapa tunaiga mahali pale pale ili CSS ipimwe kwenye nafasi halisi. */
      host = document.createElement('div');
      host.id = 'chatContextBar';
      var comp = document.getElementById('chatComposer');
      if (comp && comp.parentNode) comp.parentNode.insertBefore(host, comp);
      else document.getElementById('chatMainSurface').appendChild(host);
    }
    host.className = 'ch-ctx-compact';
    host.style.display = 'block';
    host.innerHTML = '<div class="ch-ctxcard ch-ctx-summary" data-ctx-id="p1">'
      + '<img src="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0NCIgaGVpZ2h0PSI0NCI+PHJlY3Qgd2lkdGg9IjQ0IiBoZWlnaHQ9IjQ0IiBmaWxsPSIjZTBmMmU5Ii8+PC9zdmc+" alt="">'
      + '<div class="ch-ctx-sumtxt"><b>Redmi Note 13</b><small class="ch-ctx-sumsub">Duka la Simu</small></div>'
      + '<span class="ch-ctx-status">Imelipwa</span>'
      + '<button type="button" class="ch-ctx-toggle" aria-expanded="false" aria-label="Onyesha maelezo"><span class="ch-ctx-chev"></span></button>'
      + '</div><div class="ch-ctx-details" id="chatCtxDetails"><div class="ch-ctx-order"><div class="ch-ctx-row"><span>Jumla</span><b>TSh 380,000</b></div></div>'
      + '<div class="ch-ctxbar"><button type="button" class="ch-ctxbtn">Tazama Bidhaa</button><button type="button" class="ch-ctxbtn">Nunua</button></div></div>';
    host.querySelector('.ch-ctx-toggle').addEventListener('click', function (e) {
      e.stopPropagation();
      var open = host.classList.toggle('is-expanded');
      this.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    return true;
  };
})();
</script>`;

const pageHtml = `<!doctype html><html lang="sw"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${headLinks}
<style>html,body{margin:0;padding:0;background:#eef2f5}
#chatModal{display:block !important;position:static !important;z-index:auto !important;padding:0 !important}
#chatModal .chat-card{max-width:none !important;width:100% !important;display:flex !important;flex-direction:column !important;height:100vh !important}</style>
</head><body>${chatMarkup}${FIXTURE}
<script src="/js/app/104-chat-shell.js"></script>
</body></html>`;

const MIME = { '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/space.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(pageHtml); }
  const file = path.join(ROOT, url.replace(/^\/+/, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

let chromium;
try { ({ chromium } = await import('playwright')); } catch (e) {
  console.log('FAIL  chromium/playwright haipatikani — test hii haiwezi kudai PASS: ' + e.message);
  process.exit(1);
}
const PORT = 9126;
await new Promise(r => server.listen(PORT, '127.0.0.1', r));
const browser = await chromium.launch();
const URL = `http://127.0.0.1:${PORT}/space.html`;

async function open(w, h = 740) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  const errs = [];
  page.on('pageerror', e => errs.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(URL, { waitUntil: 'load' });
  await page.evaluate(() => { window.__seed(); window.__seedCtx(); });
  return { page, errs };
}

/* ============================ A. COMPOSER MSTARI MMOJA =================== */
const WIDTHS = [320, 360, 390, 414, 480, 768];
for (const w of WIDTHS) {
  const { page, errs } = await open(w);
  const empty = await page.evaluate(() => {
    const R = s => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1), bottom: +b.bottom.toFixed(1) }; };
    const vis = s => { const e = document.querySelector(s); return !!(e && e.getClientRects().length); };
    return {
      row: R('.ch-comp-row'), field: R('.ch-comp-field'), input: R('#chatInput'),
      plus: R('#chatPlusBtn'), emoji: R('#chatEmojiBtn'), mic: R('#voiceBtn'), send: R('#chatSendBtn'),
      micVis: vis('#voiceBtn'), sendVis: vis('#chatSendBtn'), trade: !!document.getElementById('chatTradeBtn'),
      emojiInField: !!document.querySelector('.ch-comp-field > #chatEmojiBtn'),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      bg: getComputedStyle(document.getElementById('chatMessages')).backgroundColor,
      composer: R('#chatComposer')
    };
  });
  /* [COMPOSER 2026-12-26] Upau ni [+] [uga] [mic] [send]; emoji iko NDANI ya
     uga (haipimwi kwenye mstari wa vitufe). */
  const ctrls = [empty.plus, empty.mic, empty.send].filter(c => c && c.w > 0);
  const ctrlWidth = ctrls.reduce((s, c) => s + c.w, 0);
  check(`${w}px: composer ni mstari MMOJA (vitufe/uga vyote vina top moja ±10px)`,
    ctrls.every(c => Math.abs(c.y - empty.field.y) < 14) && empty.field.w > 0,
    JSON.stringify({ fieldY: empty.field.y, ys: ctrls.map(c => c.y) }));
  check(`${w}px: uga ni MPANA kuliko controls zote pamoja (${Math.round(empty.field.w)} > ${Math.round(ctrlWidth)})`,
    empty.field.w > ctrlWidth, `field=${empty.field.w} controls=${ctrlWidth}`);
  check(`${w}px: uga ni MPANA kwa uandishi halisi (≥180px, ≥55% ya skrini)`,
    empty.field.w >= 180 && empty.field.w >= w * 0.55,
    `field=${empty.field.w} screen=${w} (${Math.round(empty.field.w / w * 100)}%)`);
  check(`${w}px: kitufe cha cart (chatTradeBtn) kimeondolewa`, empty.trade === false, 'bado kipo');
  check(`${w}px: uga ukiwa tupu → SEND na MIC vinaonekana KILA WAKATI`,
    empty.sendVis === true && empty.micVis === true,
    JSON.stringify({ send: empty.sendVis, mic: empty.micVis }));
  check(`${w}px: emoji iko NDANI ya uga (upau: [+] [uga] [mic] [send])`,
    empty.emojiInField === true, JSON.stringify({ inField: empty.emojiInField }));
  check(`${w}px: hakuna horizontal overflow (${empty.overflow}px)`, empty.overflow <= 1, String(empty.overflow));

  // Andika → send inaonekana, mic inatoweka, uga haubadiliki upana
  await page.click('#chatInput');
  await page.keyboard.type('Habari ');
  const typed = await page.evaluate(() => {
    const R = s => { const e = document.querySelector(s); const b = e.getBoundingClientRect(); return { x: +b.x.toFixed(1), w: +b.width.toFixed(1), y: +b.y.toFixed(1) }; };
    const vis = s => { const e = document.querySelector(s); return !!(e && e.getClientRects().length); };
    return { field: R('.ch-comp-field'), micVis: vis('#voiceBtn'), sendVis: vis('#chatSendBtn'), send: R('#chatSendBtn') };
  });
  check(`${w}px: ukiandika → SEND na MIC zinabaki zinaonekana`,
    typed.sendVis === true && typed.micVis === true, JSON.stringify(typed));
  check(`${w}px: send ni ≥44×44 (touch target)`, typed.send.w >= 44, JSON.stringify(typed.send));
  check(`${w}px: uga haupungui upana ukiandika (${empty.field.w} → ${typed.field.w})`,
    typed.field.w >= empty.field.w - 1, `${empty.field.w} vs ${typed.field.w}`);

  // B. Multiline: mistari mitatu, controls zinabaki chini mstari mmoja
  /* [COMPOSER 2026-12-26] Maandishi yatoshe kuvunja mstari kwenye SKRINI PANA
     pia (768px: uga ~586px, herufi ~80 kwa mstari) — vinginevyo kipimo hiki
     kinategemea bahati ya herufi moja. */
  await page.keyboard.type('Habari yako, nihitaji kujua kama Redmi Note 13 bado ipo dukani kwako leo hii. Bei ni ile ile ya jana? Na uhakika wa usafirishaji hadi Dar es Salaam ukoje?');
  /* [COMPOSER 2026-12-26] Autosize ni rAF-coalesced — bila kusubiri frame moja
     kipimo hiki hupima kimo cha MSTARI MMOJA (race, sio bug ya layout). */
  await page.waitForTimeout(120);
  const multi = await page.evaluate(() => {
    const R = s => { const e = document.querySelector(s); const b = e.getBoundingClientRect(); return { y: +b.y.toFixed(1), bottom: +b.bottom.toFixed(1), h: +b.height.toFixed(1) }; };
    const c = document.querySelector('#chatComposer').getBoundingClientRect();
    return { input: R('#chatInput'), field: R('.ch-comp-field'), send: R('#chatSendBtn'), composer: { h: +c.height.toFixed(1) }, vh: window.innerHeight };
  });
  check(`${w}px: uga unakua kwa mistari (${Math.round(multi.field.h)}px) na composer inafuata`,
    multi.field.h > 48 && multi.composer.h < 160, JSON.stringify(multi));
  check(`${w}px: send inabaki karibu na chini ya uga (alignment)`,
    Math.abs(multi.send.bottom - multi.field.bottom) <= 8, JSON.stringify({ send: multi.send, field: multi.field }));
  check(`${w}px: composer haifichi ujumbe (composer < 40% ya skrini)`,
    multi.composer.h / multi.vh < 0.4, `${multi.composer.h}/${multi.vh}`);

  check(`${w}px: hakuna console/page errors`, errs.length === 0, errs.slice(0, 2).join(' | '));
  await page.close();
}

/* ============================ C. KEYBOARD ================================ */
{
  const { page } = await open(360, 420);
  await page.evaluate(() => { document.getElementById('chatInput').focus(); });
  const r = await page.evaluate(() => {
    const c = document.getElementById('chatComposer').getBoundingClientRect();
    return { bottom: +c.bottom.toFixed(1), vh: window.innerHeight, vis: !!document.getElementById('chatComposer').getClientRects().length };
  });
  check('keyboard (420px): composer inaonekana na iko chini ndani ya skrini',
    r.vis && r.bottom <= r.vh + 1, JSON.stringify(r));
  await page.close();
}

/* ============================ D. EMOJI PICKER ============================ */
{
  const { page, errs } = await open(390);
  await page.click('#chatEmojiBtn');
  const openState = await page.evaluate(() => {
    const pop = document.getElementById('chEmojiPop');
    const rect = pop.getBoundingClientRect();
    const cats = [...document.querySelectorAll('#chEmojiCats button')].map(b => b.textContent);
    const grid = [...document.querySelectorAll('#chEmojiGrid button')].map(b => b.getAttribute('data-emoji'));
    return { hidden: pop.hidden, cats, gridCount: grid.length, first: grid[0],
      top: +rect.top.toFixed(1), bottom: +rect.bottom.toFixed(1), vh: window.innerHeight,
      inputTop: +document.querySelector('.ch-comp-field').getBoundingClientRect().top.toFixed(1) };
  });
  check('emoji: picker inafunguka', openState.hidden === false, JSON.stringify(openState.hidden));
  check('emoji: kuna makundi ≥4', openState.cats.length >= 4, JSON.stringify(openState.cats));
  check('emoji: grid ina emoji (≥20)', openState.gridCount >= 20, String(openState.gridCount));
  check('emoji: picker haifuniki uga (iko juu ya composer)',
    openState.bottom <= openState.inputTop + 2, JSON.stringify({ bottom: openState.bottom, inputTop: openState.inputTop }));
  check('emoji: picker iko ndani ya skrini', openState.top >= 0 && openState.bottom <= openState.vh + 1,
    JSON.stringify({ top: openState.top, bottom: openState.bottom, vh: openState.vh }));

  // Chagua emoji: inaingizwa kwenye cursor, picker inajifunga, recents zinakumbukwa
  await page.evaluate(() => {
    const inp = document.getElementById('chatInput');
    inp.value = 'Bei ';
    inp.setSelectionRange(4, 4);
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const chosen = openState.first;
  await page.click(`#chEmojiGrid button[data-emoji="${chosen}"]`);
  const after = await page.evaluate(() => ({
    value: document.getElementById('chatInput').value,
    hidden: document.getElementById('chEmojiPop').hidden,
    recent: [...document.querySelectorAll('#chEmojiRecent button')].map(b => b.getAttribute('data-emoji')),
    typing: document.getElementById('chatComposer').classList.contains('is-typing')
  }));
  check('emoji: inaingizwa mahali pa cursor', after.value === 'Bei ' + chosen, JSON.stringify(after.value));
  check('emoji: picker inajifunga baada ya kuchagua', after.hidden === true, String(after.hidden));
  check('emoji: "za hivi karibuni" zinakumbukwa', after.recent.includes(chosen), JSON.stringify(after.recent));
  check('emoji: kuingiza emoji kunaweka composer kwenye hali ya kuandika', after.typing === true, String(after.typing));

  // Kategoria inabadilisha grid
  await page.click('#chatEmojiBtn');
  const switched = await page.evaluate(() => {
    const catBtns = [...document.querySelectorAll('#chEmojiCats button')];
    catBtns[2].click();
    const grid = [...document.querySelectorAll('#chEmojiGrid button')].map(b => b.getAttribute('data-emoji'));
    return { active: document.querySelector('#chEmojiCats button.is-active').textContent, grid: grid.slice(0, 4), n: grid.length };
  });
  check('emoji: kubonyeza kategoria kunabadilisha emoji (si tupu)', switched.n >= 8, JSON.stringify(switched));
  check('emoji: hakuna console/page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
  await page.close();
}

/* ============================ D2. PLUS / ATTACHMENTS MENU ================ */
/* Cart (biashara) imeingizwa hapa — hakuna kitufe cha cart kwenye upau tena. */
for (const w of [320, 390]) {
  const { page, errs } = await open(w);
  await page.click('#chatPlusBtn');
  const menu = await page.evaluate(() => {
    const pop = document.getElementById('chPlusMenu');
    const items = [...pop.querySelectorAll('.ch-plus-item')].map(b => b.textContent.trim());
    const b = pop.getBoundingClientRect();
    const field = document.querySelector('.ch-comp-field').getBoundingClientRect();
    return { hidden: pop.hidden, items, count: items.length,
      left: +b.left.toFixed(0), right: +b.right.toFixed(0), top: +b.top.toFixed(0), bottom: +b.bottom.toFixed(0),
      vw: window.innerWidth, vh: window.innerHeight, aboveField: b.bottom <= field.top + 2 };
  });
  check(`${w}px plus: menyu inafunguka`, menu.hidden === false, JSON.stringify(menu.hidden));
  check(`${w}px plus: ina kamera/picha/hati/mahali/bidhaa/oda/ofa (≥7)`,
    menu.count >= 7 && menu.items.some(t => /Toa Ofa/.test(t))
      && menu.items.some(t => /Bidhaa/.test(t)) && menu.items.some(t => /Oda/.test(t)),
    JSON.stringify(menu.items));
  check(`${w}px plus: menyu iko ndani ya skrini, juu ya uga`,
    menu.left >= -1 && menu.right <= menu.vw + 1 && menu.top >= -1 && menu.bottom <= menu.vh + 1 && menu.aboveField,
    JSON.stringify(menu));
  check(`${w}px plus: hakuna console/page errors`, errs.length === 0, errs.slice(0, 2).join(' | '));
  await page.close();
}

/* ============================ E. MESSAGE ACTIONS ========================= */
{
  const { page, errs } = await open(390);
  const noLabels = await page.evaluate(() => ({
    actions: document.querySelectorAll('#chatMessages .ch-actions').length,
    labels: (document.getElementById('chatMessages').textContent.match(/Jibu|Nakili|Zaidi/g) || []).length
  }));
  check('actions: hakuna .ch-actions (Jibu/Nakili/Zaidi) chini ya ujumbe',
    noLabels.actions === 0, JSON.stringify(noLabels));

  /* Long-press imejaribiwa kwa touch event HALISI. Menyu ya ujumbe
     (window.skhChatMsgMenu) inahitaji Firestore kupata ujumbe, kwa hiyo hapa
     tunanasa WITO wake: msgid + mahali. Hii ndiyo sehemu yetu ya wiring;
     sheet yenyewe ni component iliyopo (actionDefsFor) — source contract yake
     inakaguliwa hapa chini. */
  await page.evaluate(() => {
    window.__lp = null;
    window.skhChatMsgMenu = function (id, ev) { window.__lp = { id: id, x: ev && ev.clientX, y: ev && ev.clientY }; };
    const el = document.querySelector('#chatMessages .ch-msg[data-msgid="m1"] .chat-bubble');
    const t = new Touch({ identifier: 1, target: el, clientX: 60, clientY: 200 });
    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [t], targetTouches: [t], changedTouches: [t] }));
  });
  await page.waitForTimeout(700);
  const lp = await page.evaluate(() => window.__lp);
  check('actions: long-press inafungua menyu ya ujumbe kwa msgid SAHIHI',
    !!lp && lp.id === 'm1' && lp.x === 60 && lp.y === 200, JSON.stringify(lp));

  // Kusogeza kidole (scroll) hakuamshi menyu
  await page.evaluate(() => { window.__lp = null; });
  await page.evaluate(() => {
    const el = document.querySelector('#chatMessages .ch-msg[data-msgid="m2"] .chat-bubble');
    const t1 = new Touch({ identifier: 2, target: el, clientX: 60, clientY: 200 });
    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [t1], targetTouches: [t1], changedTouches: [t1] }));
    const t2 = new Touch({ identifier: 2, target: el, clientX: 60, clientY: 260 });
    el.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [t2], targetTouches: [t2], changedTouches: [t2] }));
  });
  await page.waitForTimeout(700);
  const scrollLP = await page.evaluate(() => window.__lp);
  check('actions: kusogeza kidole (scroll) hakuamshi menyu', scrollLP === null, JSON.stringify(scrollLP));

  // Right-click (desktop)
  await page.evaluate(() => { window.__lp = null; });
  await page.click('#chatMessages .ch-msg[data-msgid="m2"] .chat-bubble', { button: 'right' });
  await page.waitForTimeout(300);
  const ctx = await page.evaluate(() => window.__lp);
  check('actions: right-click (desktop) inafungua menyu ile ile kwa msgid sahihi',
    !!ctx && ctx.id === 'm2', JSON.stringify(ctx));

  /* Source contract: hatukuondoa uwezo — actionDefsFor bado ina Jibu, Nakili
     na Sambaza (forward), na skhChatMsgMenu inaelekeza kwenye sheet ile ile
     inayotumiwa na menyu ya "⋯" kabla ya mabadiliko haya. */
  const coreSrc = fs.readFileSync(path.join(ROOT, 'js/app/34-chat-core.js'), 'utf8');
  check('actions: actionDefsFor bado ina Jibu / Nakili / Sambaza',
    /add\('reply',[^\n]*ch_reply/.test(coreSrc) && /add\('copy',[^\n]*ch_copy/.test(coreSrc) && /add\('forward',[^\n]*ch_forward/.test(coreSrc),
    'actionDefsFor imepoteza action');
  check('actions: skhChatMsgMenu → skhChatActions (sheet moja)',
    /window\.skhChatMsgMenu = async function[\s\S]{0,400}skhChatActions/.test(coreSrc), 'delegation imepotea');
  check('actions: renderActions haitengenezi markup tena',
    /function renderActions\(\) \{\s*return '';/.test(coreSrc), 'renderActions bado ina markup');
  check('actions: hakuna console/page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
  await page.close();
}

/* ============================ F. ORDER CARD ============================== */
{
  const { page } = await open(390);
  const before = await page.evaluate(() => {
    const card = document.querySelector('#chatMessages .ch-card-order');
    const more = card.querySelector('.ch-order-more');
    return { moreVisible: more.getClientRects().length > 0, aria: card.querySelector('.ch-order-toggle').getAttribute('aria-expanded') };
  });
  check('order card: maelezo yamefichwa kwa DEFAULT', before.moreVisible === false && before.aria === 'false', JSON.stringify(before));
  /* Toggle halisi (`window.skhChatCardToggle`) iko js/app/34-chat-core.js —
     faili ambayo haiwezi kupakiwa hapa bila Firebase. Kwa hiyo: CSS inajaribiwa
     kwa kubadili class halisi, na wiring inakaguliwa kwenye markup + source. */
  const markupContract = await page.evaluate(() => {
    const btn = document.querySelector('#chatMessages .ch-card-order .ch-order-toggle');
    return { onclick: btn ? btn.getAttribute('onclick') || '' : '', aria: btn ? btn.getAttribute('aria-expanded') : null };
  });
  check('order card: chevron inaita window.skhChatCardToggle (markup)',
    /skhChatCardToggle/.test(markupContract.onclick) && markupContract.aria === 'false', JSON.stringify(markupContract));
  const coreSrcF = fs.readFileSync(path.join(ROOT, 'js/app/34-chat-core.js'), 'utf8');
  check('order card: skhChatCardToggle imefafanuliwa kwenye source',
    /window\.skhChatCardToggle = function/.test(coreSrcF), 'haipo');

  const after = await page.evaluate(() => {
    const card = document.querySelector('#chatMessages .ch-card-order');
    card.classList.add('is-open');
    const more = card.querySelector('.ch-order-more');
    return { moreVisible: more.getClientRects().length > 0 };
  });
  check('order card: .is-open inaonyesha maelezo', after.moreVisible === true, JSON.stringify(after));
  const closed = await page.evaluate(() => {
    const card = document.querySelector('#chatMessages .ch-card-order');
    card.classList.remove('is-open');
    const more = card.querySelector('.ch-order-more');
    return { moreVisible: more.getClientRects().length > 0 };
  });
  check('order card: inajifunga tena', closed.moreVisible === false, JSON.stringify(closed));
  await page.close();
}

/* ============================ G. STICKY PRODUCT CARD ===================== */
for (const w of [320, 390]) {
  const { page } = await open(w);
  const collapsed = await page.evaluate(() => {
    const bar = document.getElementById('chatContextBar');
    const sum = bar.querySelector('.ch-ctx-summary');
    const img = sum.querySelector('img');
    const txt = sum.querySelector('.ch-ctx-sumtxt');
    const details = bar.querySelector('.ch-ctx-details');
    const r = sum.getBoundingClientRect();
    return {
      expanded: bar.classList.contains('is-expanded'),
      txtVisible: txt.getClientRects().length > 0,
      img: img ? { w: +img.getBoundingClientRect().width.toFixed(0), h: +img.getBoundingClientRect().height.toFixed(0) } : null,
      detailsVisible: details.getClientRects().length > 0,
      pillW: +r.width.toFixed(0), pillH: +r.height.toFixed(0)
    };
  });
  check(`${w}px sticky: collapsed = PICHA PEKEE (jina/maelezo vimefichwa)`,
    collapsed.txtVisible === false && collapsed.detailsVisible === false && !!collapsed.img,
    JSON.stringify(collapsed));
  check(`${w}px sticky: collapsed ni compact (≤64px kimo, si paneli kubwa)`,
    collapsed.pillH <= 64, JSON.stringify(collapsed));
  await page.click('#chatContextBar .ch-ctx-toggle');
  const expanded = await page.evaluate(() => {
    const bar = document.getElementById('chatContextBar');
    const txt = bar.querySelector('.ch-ctx-sumtxt');
    const details = bar.querySelector('.ch-ctx-details');
    return { expanded: bar.classList.contains('is-expanded'), txtVisible: txt.getClientRects().length > 0, detailsVisible: details.getClientRects().length > 0,
      btns: [...bar.querySelectorAll('.ch-ctxbtn')].length };
  });
  check(`${w}px sticky: expanded = jina + maelezo + vitufe (Tazama Bidhaa/Nunua)`,
    expanded.expanded && expanded.txtVisible && expanded.detailsVisible && expanded.btns >= 2, JSON.stringify(expanded));
  await page.close();
}

/* ============================ H. BACKGROUND ============================== */
{
  const { page } = await open(390);
  const bg = await page.evaluate(() => {
    const cs = getComputedStyle(document.getElementById('chatMessages'));
    const bub = getComputedStyle(document.querySelector('.chat-bubble.them'));
    return { color: cs.backgroundColor, image: cs.backgroundImage, bubble: bub.backgroundColor, text: bub.color };
  });
  check('background: eneo la mazungumzo ni #ECE5DD = rgb(236, 229, 221)',
    bg.color === 'rgb(236, 229, 221)', bg.color);
  check('background: hakuna picha/pattern (background-image: none)', bg.image === 'none', bg.image);
  check('background: bubble nyeupe ina contrast (bg nyeupe, maandishi ya koyokoyo)',
    bg.bubble === 'rgb(255, 255, 255)' && bg.text !== bg.bubble, JSON.stringify(bg));
  await page.close();
}

/* ---------------------------------------------------------- screenshots -- */
if (process.env.SHOTS) {
  const dir = path.join(ROOT, 'preview', 'screenshots');
  fs.mkdirSync(dir, { recursive: true });
  for (const w of [390, 320]) {
    const { page } = await open(w);
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(dir, `refine-space-${w}.png`) });
    await page.click('#chatEmojiBtn');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(dir, `refine-emoji-${w}.png`) });
    await page.keyboard.press('Escape');
    // Hali zilizofunguliwa: sticky product card + order card
    await page.evaluate(() => {
      document.getElementById('chatContextBar').classList.add('is-expanded');
      document.querySelector('#chatMessages .ch-card-order').classList.add('is-open');
    });
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(dir, `refine-expanded-${w}.png`) });
    await page.close();
  }
  console.log('shots → preview/screenshots/refine-space-*.png, refine-emoji-*.png');
}

await browser.close();
server.close();
console.log(`\nCONVERSATION SPACE SPEC: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
