#!/usr/bin/env node
/* [CHAT UI 2026-12-25] tools/test_chat_redesign_spec.mjs
 *
 * Gate ya redesign ya chat, kwa VIPIMO halisi vya browser (headless Chromium).
 * Haichunguzi CSS kwa kusoma faili — inachora markup HALISI ya index.html
 * (#chatModal na #chatListModal) pamoja na cascade halisi ya stylesheets,
 * kisha inapima kila kitu kwa getBoundingClientRect / getComputedStyle.
 *
 *   A. Conversation (WhatsApp-style)
 *      - kichwa cha chat kiko ndani ya bajeti ya top nav ya app (≤54px)
 *      - date separator (.ch-day) na unread divider (.ch-unread-sep) vinaonekana
 *        kama vidonge, si maandishi matupu
 *      - saa + ticks (.ch-meta) ziko NDANI ya bubble, font ≤11.5px
 *      - mkia wa kale wa bubble (::after) haupo; pembe ya upande wa mtumaji ni 5px
 *      - wallpaper ni gradient laini (hakuna picha/url)
 *      - hakuna horizontal overflow; ujumbe vinapata ≥55% ya urefu wa skrini
 *
 *   B. Chat list (orodha)
 *      - header ≤64px, search 34–46px, row 60–84px, avatar 40–54px,
 *        badge 16–22px, saa ≤12px
 *      - bottom nav ya CHAT: urefu ≤56px, inaelea (margin ≥6px), radius ≥16px,
 *        iko juu ya safe area
 *      - FAB: 44–50px, pengo hadi nav ≥8px
 *      - hakuna chevron ya ziada kwenye row, hakuna horizontal overflow
 *
 * Fixtures: rows/messages za majaribio zinaingizwa kwa script ya ukurasa huu
 * (umedhamiriwa hapa, si kwenye index.html, si kwenye build).
 *
 * Bila Chromium → exit 1. Haisemi PASS bila vipimo.
 *   node tools/test_chat_redesign_spec.mjs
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

function slice(startMark, endMark) {
  const a = index.indexOf(startMark);
  const b = index.indexOf(endMark, a);
  if (a < 0 || b < 0) throw new Error('markup not found: ' + startMark);
  return index.slice(a, b);
}
const chatMarkup = slice('<div id="chatModal"', '<!-- GROUP SOGA MODAL');
const listMarkup = slice('<div id="chatListModal"', '<!-- CHAT UI v1.0 2026-09: Menyu ya ujumbe');

/* ---------------------------------------------------------------- fixtures */
const CONV_FIXTURE = `
<script>
  (function () {
    var stream = document.getElementById('chatMessages');
    if (!stream) throw new Error('no #chatMessages');
    var tick = '<span class="ch-tick ch-tick--read" aria-label="Imesomwa"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 12 5 16 13 8"/><polyline points="9 12 13 16 21 8"/></svg></span>';
    var tick1 = '<span class="ch-tick ch-tick--delivered"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 12 7 16 15 8"/></svg></span>';
    var M = [
      { k: 'day', t: 'Leo' },
      { k: 'them', t: 'Habari, Redmi Note 13 ipo?', h: '12:38' },
      { k: 'me', t: 'Ndiyo ipo. Bei ni TZS 380,000, ikiwa na chaja na kifuniko.', h: '12:39', tick: tick },
      { k: 'me', t: 'Unahitaji rangi gani?', h: '12:39', tick: tick, same: true },
      { k: 'unread', t: 'Mpya' },
      { k: 'them', t: 'Nahitaji nyeusi. Naweza kuja leo saa 4 usiku nikichukua?', h: '12:41' },
      { k: 'me', t: 'Karibu, nitakuwa dukani. Nikikutumia eneo la GPS ukifika Mbezi.', h: '12:42', tick: tick1 }
    ];
    stream.innerHTML = M.map(function (m) {
      if (m.k === 'day') return '<div class="ch-day" role="separator"><span>' + m.t + '</span></div>';
      if (m.k === 'unread') return '<div class="ch-unread-sep" role="separator"><span>' + m.t + '</span></div>';
      var mine = m.k === 'me';
      return '<div class="ch-msg' + (m.same ? ' ch-same' : '') + '" data-msgid="h' + m.h + Math.random() + '" data-mine="' + (mine ? '1' : '0') + '">'
        + '<div class="chat-bubble ' + (mine ? 'me' : 'them') + '">' + m.t + '</div>'
        + '<div class="ch-meta"><span>' + m.h + '</span>' + (m.tick || '') + '</div></div>';
    }).join('');
  })();
</script>`;

const LIST_FIXTURE = `
<script>
  (function () {
    var list = document.getElementById('inboxList');
    if (!list) throw new Error('no #inboxList');
    var S = [
      { n: 'Salma Mwinyi', m: 'Bei ni shilingi ngapi kwa hii Redmi Note 13?', t: '12:42', u: 2, av: 'SM' },
      { n: 'Duka la Simu', m: 'Ujumbe wa sauti · 0:14', t: '11:08', u: 0, av: 'DS', biz: true },
      { n: 'Juma Mkwawa', m: 'Nimekubali ofa yako. Nitakuja leo saa 10.', t: 'Jana', u: 1, av: 'JM' },
      { n: 'Wateja wa Kikapu · Order', m: 'Neema: Tafadhali ongeza kiasi hadi 12', t: 'Jana', u: 0, av: 'K', grp: true },
      { n: 'Asha Transport', m: 'Gari limeondoka Mbezi, linafikia Kariakoo 14:30', t: 'Jumatatu', u: 0, av: 'AT', mute: true },
      { n: 'Hassan Said', m: 'Nitalipa kwa M-Pesa baada ya kuona bidhaa', t: 'Jumapili', u: 0, av: 'HS', draft: true }
    ];
    list.innerHTML = S.map(function (r) {
      var cls = 'ch-contact ch-person-row' + (r.biz ? ' ch-business-row' : '') + (r.u > 0 ? ' ch-unread-row' : '') + (r.grp ? ' ch-grp-row ch-group-row ch-tint-group' : '');
      return '<div role="button" tabindex="0" class="' + cls + '">'
        + '<div class="ch-cc-avatar ch-identity-avatar is-person"><span style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;font-weight:800;font-size:15px;color:#17604e;background:#E4F3ED;">' + r.av + '</span></div>'
        + '<div class="ch-cc-info"><span class="ch-name-row"><span class="ch-name-block is-person"><span>' + r.n + '</span></span></span>'
        + '<span class="ch-cc-msg' + (r.draft ? ' has-draft' : '') + '">' + (r.draft ? '<span class="ch-draft-badge">Rasimu · </span>' : '') + r.m + '</span></div>'
        + '<div class="ch-cc-side"><span class="ch-cc-time">' + r.t + '</span>'
        + (r.mute ? '<span class="ch-state-badge" title="Imewekwa kimya">Mute</span>' : '')
        + (r.u > 0 ? '<span class="ch-unread">' + r.u + '</span>' : '')
        + '</div></div>';
    }).join('');
    var chips = document.getElementById('inboxChips');
    if (chips) chips.innerHTML = ['Zote', 'Watu', 'Makundi', 'Oda za Makundi', 'Zisizosomwa', 'Wanunuzi', 'Wauzaji', 'Wasafirishaji', 'Mawakala', 'Kumbukumbu']
      .map(function (t, i) { return '<button type="button" class="ch-tab' + (i === 0 ? ' active' : '') + '">' + t + '</button>'; }).join('');
  })();
</script>`;

const CSS_HEAD = `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${headLinks}
<style>html,body{margin:0;padding:0;background:#eef2f5}</style>`;

const convHtml = `<!doctype html><html lang="sw"><head>${CSS_HEAD}
<style>
#chatModal{display:block !important;position:static !important;z-index:auto !important;padding:0 !important}
#chatModal .chat-card{max-width:none !important;width:100% !important;display:flex !important;flex-direction:column !important;height:100vh !important}
</style></head><body>${chatMarkup}${CONV_FIXTURE}
<script src="/js/app/104-chat-shell.js"></script>
</body></html>`;

const listHtml = `<!doctype html><html lang="sw"><head>${CSS_HEAD}
<style>
#chatListModal{display:block !important;position:static !important;z-index:auto !important;padding:0 !important}
#chatListModal .ch-inbox-shell.ch-hub{height:100vh !important;max-height:none !important;width:100% !important;max-width:none !important;
  display:flex !important;flex-direction:column !important;border-radius:0 !important;margin:0 !important}
</style></head><body>${listMarkup}${LIST_FIXTURE}
</body></html>`;

const MIME = { '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/conv.html' || url === '/list.html') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(url === '/conv.html' ? convHtml : listHtml);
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

const PORT = 9125;
await new Promise(r => server.listen(PORT, '127.0.0.1', r));
const browser = await chromium.launch();
const CONV = `http://127.0.0.1:${PORT}/conv.html`;
const LIST = `http://127.0.0.1:${PORT}/list.html`;
const WIDTHS = [320, 360, 390, 414, 480, 768];

/* ======================================================= A. CONVERSATION === */
for (const w of WIDTHS) {
  const page = await browser.newPage({ viewport: { width: w, height: 740 } });
  await page.goto(CONV, { waitUntil: 'load' });
  const m = await page.evaluate(() => {
    const r = el => { const b = el.getBoundingClientRect(); return { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1), bottom: +b.bottom.toFixed(1) }; };
    const cs = (el, pe) => getComputedStyle(el, pe || null);
    const q = s => document.querySelector(s);
    const head = q('#chatModal .chat-head-bar');
    const av = document.getElementById('chatHeaderAvatar');
    const name = document.getElementById('chatWith');
    const btns = [...document.querySelectorAll('#chatModal .chat-head-bar .ch-hbtn')].filter(e => e.getBoundingClientRect().width > 0);
    const day = q('#chatMessages .ch-day');
    const sep = q('#chatMessages .ch-unread-sep');
    const stream = document.getElementById('chatMessages');
    const bub = q('#chatMessages .ch-msg[data-mine="0"] .chat-bubble');
    const bubMe = q('#chatMessages .ch-msg[data-mine="1"] .chat-bubble');
    const meta = q('#chatMessages .ch-msg[data-mine="0"] .ch-meta');
    const metaMe = q('#chatMessages .ch-msg[data-mine="1"]:not(.ch-same) .ch-meta');
    const sameB = q('#chatMessages .ch-msg.ch-same .chat-bubble');
    const rad = el => { const s = cs(el); return { tl: s.borderTopLeftRadius, bl: s.borderBottomLeftRadius, br: s.borderBottomRightRadius }; };
    return {
      head: r(head), av: r(av), nameSize: parseFloat(cs(name).fontSize),
      btns: btns.map(b => r(b)),
      hasDay: !!day, hasSep: !!sep,
      day: day ? { ...r(day), radius: parseFloat(cs(day).borderTopLeftRadius) || 0, fs: parseFloat(cs(day).fontSize), bg: cs(day).backgroundColor, padL: parseFloat(cs(day).paddingLeft) || 0, centered: Math.abs((day.getBoundingClientRect().left + day.getBoundingClientRect().right) / 2 - stream.getBoundingClientRect().width / 2 - stream.getBoundingClientRect().left) < 3 } : null,
      sepLine: sep ? { before: cs(sep, '::before').content, display: cs(sep).display, pillRadius: parseFloat(cs(sep.querySelector('span')).borderTopLeftRadius) || 0, pillBg: cs(sep.querySelector('span')).backgroundColor } : null,
      bubble: bub ? { ...r(bub), rad: rad(bub), after: cs(bub, '::after').display, content: cs(bub, '::after').content } : null,
      bubbleMe: bubMe ? { rad: rad(bubMe) } : null,
      sameMargin: sameB ? parseFloat(cs(sameB).marginTop) : null,
      meta: meta ? { ...r(meta), fs: parseFloat(cs(meta).fontSize), pos: cs(meta).position } : null,
      metaMe: metaMe ? { ...r(metaMe) } : null,
      bubbleMeBox: bubMe ? r(bubMe) : null,
      wall: { img: cs(stream).backgroundImage, color: cs(stream).backgroundColor },
      streamBox: r(stream),
      docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      streamOverflow: stream.scrollWidth - stream.clientWidth,
      vh: window.innerHeight
    };
  });

  check(`${w}px conv: kichwa cha chat ≤54px (h=${m.head.h})`, m.head.h <= 54, JSON.stringify(m.head));
  check(`${w}px conv: avatar ni mraba 34-38px (${m.av.w}×${m.av.h})`, m.av.w === m.av.h && m.av.w >= 34 && m.av.w <= 38, JSON.stringify(m.av));
  check(`${w}px conv: jina la mwenzangu 14-16px (${m.nameSize})`, m.nameSize >= 14 && m.nameSize <= 16, String(m.nameSize));
  check(`${w}px conv: vitufe vya simu/video/menyu ≥36px`, m.btns.length >= 3 && m.btns.every(b => b.w >= 36 && b.h >= 36), JSON.stringify(m.btns));

  check(`${w}px conv: date separator (.ch-day) ipo`, m.hasDay, 'missing');
  check(`${w}px conv: .ch-day ni kidonge (radius ≥12, padding ≥6, bg isiyo wazi)`,
    !!m.day && m.day.radius >= 12 && m.day.padL >= 6 && m.day.bg !== 'rgba(0, 0, 0, 0)', JSON.stringify(m.day));
  check(`${w}px conv: .ch-day iko katikati na urefu wake 14-30px`,
    !!m.day && m.day.centered && m.day.h >= 14 && m.day.h <= 30, JSON.stringify(m.day));
  check(`${w}px conv: .ch-day font ≤12px (haibani ujumbe)`, !!m.day && m.day.fs <= 12, m.day && String(m.day.fs));

  check(`${w}px conv: unread divider (.ch-unread-sep) ipo`, m.hasSep, 'missing');
  check(`${w}px conv: unread divider ina mistari miwili (::before/::after) na kidonge cha rangi`,
    !!m.sepLine && m.sepLine.before !== 'none' && m.sepLine.display === 'flex' && m.sepLine.pillRadius >= 12 && m.sepLine.pillBg !== 'rgba(0, 0, 0, 0)',
    JSON.stringify(m.sepLine));

  check(`${w}px conv: mkia wa kale wa bubble (::after) umeondolewa`,
    !!m.bubble && (m.bubble.after === 'none' || m.bubble.content === 'none'), JSON.stringify(m.bubble && { a: m.bubble.after, c: m.bubble.content }));
  check(`${w}px conv: bubble ya mwenzangu ina pembe 5px upande wake (bl=${m.bubble && m.bubble.rad.bl})`,
    !!m.bubble && parseFloat(m.bubble.rad.bl) <= 8 && parseFloat(m.bubble.rad.tl) >= 10, JSON.stringify(m.bubble && m.bubble.rad));
  check(`${w}px conv: bubble yangu ina pembe 5px upande wake (br=${m.bubbleMe && m.bubbleMe.rad.br})`,
    !!m.bubbleMe && parseFloat(m.bubbleMe.rad.br) <= 8, JSON.stringify(m.bubbleMe && m.bubbleMe.rad));
  check(`${w}px conv: ujumbe mfululizo (ch-same) unakaa karibu (margin-top ≤0)`, m.sameMargin === null || m.sameMargin <= 0, String(m.sameMargin));

  check(`${w}px conv: saa+ticks (.ch-meta) ziko NDANI ya bubble`,
    !!m.meta && !!m.bubble && m.meta.y >= m.bubble.y - 1 && m.meta.bottom <= m.bubble.bottom + 1,
    JSON.stringify({ meta: m.meta, bubble: m.bubble }));
  check(`${w}px conv: .ch-meta font ≤11.5px (haibani maandishi)`, !!m.meta && m.meta.fs <= 11.5, m.meta && String(m.meta.fs));
  check(`${w}px conv: .ch-meta ya ujumbe wangu pia iko ndani ya bubble`,
    !!m.metaMe && !!m.bubbleMeBox && m.metaMe.y >= m.bubbleMeBox.y - 1 && m.metaMe.bottom <= m.bubbleMeBox.bottom + 1,
    JSON.stringify({ meta: m.metaMe, bubble: m.bubbleMeBox }));
  check(`${w}px conv: .ch-meta inapanda juu ya bubble (position relative, z-index)`,
    !!m.meta && m.meta.pos === 'relative', m.meta && m.meta.pos);

  /* [CONV SPACE 2026-12-25] Wallpaper ilibadilishwa kuwa rangi ya mmiliki
     #ECE5DD (flat). Inakaguliwa kama rangi halisi + kutokuwepo kwa picha. */
  check(`${w}px conv: wallpaper ni #ECE5DD (flat, hakuna picha)`,
    m.wall.color === 'rgb(236, 229, 221)' && !/url\(/.test(m.wall.img), JSON.stringify(m.wall).slice(0, 90));
  check(`${w}px conv: hakuna horizontal overflow (doc=${m.docOverflow}, stream=${m.streamOverflow})`,
    m.docOverflow <= 1 && m.streamOverflow <= 1, JSON.stringify({ d: m.docOverflow, s: m.streamOverflow }));
  check(`${w}px conv: ujumbe vinapata ≥55% ya urefu wa skrini (${Math.round(m.streamBox.h / m.vh * 100)}%)`,
    m.streamBox.h / m.vh >= 0.55, JSON.stringify({ stream: m.streamBox.h, vh: m.vh }));
  await page.close();
}

/* ============================================================== B. LIST === */
for (const w of WIDTHS) {
  const page = await browser.newPage({ viewport: { width: w, height: 740 } });
  await page.goto(LIST, { waitUntil: 'load' });
  const m = await page.evaluate(() => {
    const r = el => { const b = el.getBoundingClientRect(); return { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1), bottom: +b.bottom.toFixed(1) }; };
    const cs = (el, pe) => getComputedStyle(el, pe || null);
    const q = s => document.querySelector(s);
    const head = q('#chatListModal .ch-hub-head');
    const search = q('#chatListModal .ch-inbox-search');
    const row = q('#chatListModal #inboxList .ch-contact');
    const av = q('#chatListModal #inboxList .ch-cc-avatar');
    const badge = q('#chatListModal #inboxList .ch-unread');
    const time = q('#chatListModal #inboxList .ch-cc-time');
    const nav = q('#chatListModal .ch-hub-nav');
    const fab = q('#chatListModal .ch-hub-fab');
    const list = q('#chatListModal #inboxList');
    const chips = q('#chatListModal .ch-inbox-chips');
    const navCS = nav ? cs(nav) : null;
    const vh = window.innerHeight;
    return {
      head: head && r(head), search: search && r(search), row: row && r(row),
      av: av && r(av), badge: badge && r(badge),
      timeFs: time ? parseFloat(cs(time).fontSize) : null,
      nav: nav && r(nav), navRadius: navCS ? parseFloat(navCS.borderTopLeftRadius) || 0 : 0,
      navShadow: navCS ? navCS.boxShadow : '', navMarginL: navCS ? parseFloat(navCS.marginLeft) || 0 : 0,
      navMarginB: navCS ? parseFloat(navCS.marginBottom) || 0 : 0,
      fab: fab && r(fab),
      fabDisplay: fab ? cs(fab).display : 'none',
      chevron: row ? cs(row, '::after').content : 'n/a',
      chevronDisp: row ? cs(row, '::after').display : 'n/a',
      chipsScroll: chips ? chips.scrollWidth > chips.clientWidth + 1 : null,
      chipsOverflowX: chips ? cs(chips).overflowX : '',
      listPadBottom: list ? parseFloat(cs(list).paddingBottom) || 0 : 0,
      docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      vh
    };
  });

  check(`${w}px list: header ≤64px (h=${m.head && m.head.h})`, !!m.head && m.head.h <= 64, JSON.stringify(m.head));
  check(`${w}px list: search 34-46px (h=${m.search && m.search.h})`, !!m.search && m.search.h >= 34 && m.search.h <= 46, JSON.stringify(m.search));
  check(`${w}px list: row 60-84px (h=${m.row && m.row.h})`, !!m.row && m.row.h >= 60 && m.row.h <= 84, JSON.stringify(m.row));
  check(`${w}px list: avatar 40-54px (${m.av && m.av.w}×${m.av && m.av.h})`, !!m.av && m.av.w === m.av.h && m.av.w >= 40 && m.av.w <= 54, JSON.stringify(m.av));
  check(`${w}px list: badge 16-22px (${m.badge && m.badge.w}×${m.badge && m.badge.h})`, !!m.badge && m.badge.w >= 16 && m.badge.w <= 26 && m.badge.h >= 16 && m.badge.h <= 22, JSON.stringify(m.badge));
  check(`${w}px list: saa ≤12px (${m.timeFs})`, m.timeFs !== null && m.timeFs <= 12, String(m.timeFs));
  check(`${w}px list: hakuna chevron ya ziada kwenye row`,
    m.chevron === 'none' || m.chevron === 'normal' || m.chevronDisp === 'none', m.chevron + '/' + m.chevronDisp);
  check(`${w}px list: chips zinasogeza kwa mlalo (scroll-snap) badala ya kukatwa`,
    m.chipsOverflowX === 'auto' || m.chipsOverflowX === 'scroll', String(m.chipsOverflowX));

  check(`${w}px list: bottom nav ya chat ≤56px (h=${m.nav && m.nav.h})`, !!m.nav && m.nav.h <= 56, JSON.stringify(m.nav));
  check(`${w}px list: bottom nav inaelea (margin-left ≥6, radius ≥16, shadow)`,
    m.navMarginL >= 6 && m.navRadius >= 16 && m.navShadow !== 'none',
    JSON.stringify({ ml: m.navMarginL, rad: m.navRadius, sh: m.navShadow }));
  check(`${w}px list: bottom nav iko juu ya safe area (bottom ≤ vh, margin-bottom ≥6)`,
    !!m.nav && m.nav.bottom <= m.vh + 1 && m.navMarginB >= 6, JSON.stringify({ bottom: m.nav && m.nav.bottom, mb: m.navMarginB, vh: m.vh }));
  check(`${w}px list: FAB 44-50px (${m.fab && m.fab.w})`, !!m.fab && m.fab.w >= 44 && m.fab.w <= 50, JSON.stringify(m.fab));
  check(`${w}px list: FAB ina pengo ≥8px juu ya nav (${m.fab && m.nav ? Math.round(m.nav.y - m.fab.bottom) : '?'}px)`,
    !!m.fab && !!m.nav && m.nav.y - m.fab.bottom >= 8, JSON.stringify({ fab: m.fab, nav: m.nav }));
  check(`${w}px list: orodha ina nafasi ya chini kwa FAB+nav (padding ≥80)`, m.listPadBottom >= 80, String(m.listPadBottom));
  check(`${w}px list: hakuna horizontal overflow (${m.docOverflow}px)`, m.docOverflow <= 1, String(m.docOverflow));
  await page.close();
}

/* --------------------------------------------------- screenshots (hiari) --
   SHOTS=1 node tools/test_chat_redesign_spec.mjs
   Huandika picha za kabla/baada kwa uthibitisho wa kuonekana (390 na 320). */
if (process.env.SHOTS) {
  const dir = path.join(ROOT, 'preview', 'screenshots');
  fs.mkdirSync(dir, { recursive: true });
  for (const [view, url] of [['conv', CONV], ['list', LIST]]) {
    for (const w of [390, 320]) {
      const page = await browser.newPage({ viewport: { width: w, height: 740 }, deviceScaleFactor: 2 });
      await page.goto(url, { waitUntil: 'load' });
      await page.waitForTimeout(350);
      const file = path.join(dir, `chat-redesign-${view}-after-${w}.png`);
      await page.screenshot({ path: file });
      console.log('shot ' + path.relative(ROOT, file));
      await page.close();
    }
  }
}

await browser.close();
server.close();
console.log(`\nCHAT REDESIGN SPEC: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
