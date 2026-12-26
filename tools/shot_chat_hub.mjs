/* =====================================================================
   shot_chat_hub.mjs — [CHAT HUB POLISH 2026-12-26]

   Hupima na kupiga picha Chat Listing (Chat Hub) kwenye upana 7:
   320, 360, 390, 414, 480, 768, 1024.

   Matumizi:
     node tools/shot_chat_hub.mjs before     → preview/screenshots/hub-before-<w>.png
     node tools/shot_chat_hub.mjs after      → preview/screenshots/hub-after-<w>.png
     node tools/shot_chat_hub.mjs measure    → JSON tu (bila picha)

   Data: Firestore huzuiwa (stub) — ni data ya VIPIMO, sio mock inayoingia
   kwenye app: skh.getDocs hurudisha mazungumzo ya kupimia (pinned, unread,
   group, order group, transporter) ili tupime mpangilio halisi wa row.
   ===================================================================== */
import { chromium } from 'playwright';
import fs from 'fs';

const MODE = process.argv[2] || 'measure';
const BASE = process.env.SKH_URL || 'http://demo.e2b.app:5055/';
const OUT = 'preview/screenshots';
fs.mkdirSync(OUT, { recursive: true });

const WIDTHS = [320, 360, 390, 414, 480, 768, 1024];

const SEED = () => {
  const now = Date.now();
  const mins = m => new Date(now - m * 60000).toISOString();
  const rows = [
    { id: 'c-pin1', type: 'direct', participants: ['u1', 'p1'], pinned: { u1: true },
      participantMeta: { p1: { name: 'Mama Zawadi', role: 'seller', verified: true } },
      lastMessage: { type: 'text', text: 'Nimepokea malipo, nitatuma kesho asubuhi kabisa' }, lastMessageAt: mins(3), unread: { u1: 2 } },
    { id: 'c-pin2', type: 'group', name: 'Wateja Kariakoo', groupId: 'g-pin', avatar: '🛒',
      participants: ['u1', 'x1', 'x2'], pinned: { u1: true },
      lastMessage: { type: 'text', text: 'Mzigo umefika dukani', senderName: 'Juma' }, lastMessageAt: mins(12), unread: { u1: 0 } },
    { id: 'c1', type: 'direct', participants: ['u1', 'p2'],
      participantMeta: { p2: { name: 'Duka la Viatu', role: 'seller' } },
      lastMessage: { type: 'text', text: 'Bei ni TSh 35,000 kwa jozi moja, naweza kupunguza ukichukua mbili' }, lastMessageAt: mins(25), unread: { u1: 5 } },
    { id: 'c2', type: 'direct', participants: ['u1', 'p3'],
      participantMeta: { p3: { name: 'Baraka Msafirishaji', role: 'transporter' } },
      lastMessage: { type: 'text', text: 'Gari linaondoka saa nne usiku' }, lastMessageAt: mins(60), unread: { u1: 0 } },
    { id: 'c3', type: 'group', name: 'Oda ya Viatu · Kariakoo', groupId: 'g-order', avatar: '📦',
      participants: ['u1', 'x1', 'x2', 'x3'], goHead: { targetQty: 20, totalQty: 12, status: 'in_progress' },
      lastMessage: { type: 'text', text: 'Nimeongeza jozi 3', senderName: 'Asha' }, lastMessageAt: mins(90), unread: { u1: 1 } },
    { id: 'c4', type: 'direct', participants: ['u1', 'p4'],
      participantMeta: { p4: { name: 'Neema Mrembo', role: 'user' } },
      lastMessage: { type: 'text', text: 'Asante sana' }, lastMessageAt: mins(240), unread: { u1: 0 }, muted: { u1: true } }
  ];
  const snapOf = a => ({
    docs: a.map(d => ({ id: d.id, data: () => d })), empty: !a.length, size: a.length,
    exists: () => a.length > 0,
    forEach(f) { a.forEach(d => f({ id: d.id, data: () => d })); }
  });
  window.skh.currentUser = { uid: 'u1', email: 'd@e.t', displayName: 'Mimi' };
  window.skh.currentUserData = { displayName: 'Mimi' };
  window.__authResolved = true;
  window.skh.requireAuth = () => true;
  window.skh.getUserCard = async u => ({ exists: () => true, data: () => ({ displayName: u, role: 'user' }) });
  window.skh.getDoc = async () => ({ exists: () => false, data: () => null });
  window.skh.collection = (db, n) => ({ __skhQuery: { col: n } });
  window.skh.where = (f, o, v) => ({ __skhQuery: { where: f, op: o, val: v } });
  window.skh.limit = n => ({ __skhQuery: { limit: n } });
  window.skh.orderBy = (f, d) => ({ __skhQuery: { orderBy: f } });
  window.skh.query = (c, ...r) => ({ __skhQuery: Object.assign({}, c && c.__skhQuery, ...r.map(x => (x && x.__skhQuery) || {})) });
  window.skh.getDocs = async q => {
    const s = JSON.stringify(q || {});
    if (/conversations/.test(s)) return snapOf(rows);
    return snapOf([]);
  };
  window.skh.onSnapshot = () => () => {};
  try { window.openChatList(); } catch (e) {}
};

const MEASURE = () => {
  const q = s => document.querySelector(s);
  const R = s => { const e = q(s); if (!e) return null; const b = e.getBoundingClientRect();
    return { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1), bottom: +b.bottom.toFixed(1) }; };
  const cs = s => { const e = q(s); return e ? getComputedStyle(e) : null; };
  const nav = q('.ch-hub-nav');
  const list = q('#inboxList');
  const rows = [...document.querySelectorAll('#inboxList .ch-contact')];
  const last = rows[rows.length - 1];
  const fab = q('#sogaPlusBtn');
  const chipRow = q('#inboxChips');
  const head = q('.ch-hub-head');
  const search = q('.ch-inbox-search');
  const firstRow = rows[0];
  const listRect = list ? list.getBoundingClientRect() : null;
  const navRect = nav ? nav.getBoundingClientRect() : null;
  const fabRect = fab ? fab.getBoundingClientRect() : null;
  return {
    vw: innerWidth, vh: innerHeight,
    header: R('.ch-hub-head'),
    headerStyle: (() => { const c = cs('.ch-hub-head'); return c ? { bg: c.backgroundColor, img: c.backgroundImage.slice(0, 30), padTop: c.paddingTop, padBottom: c.paddingBottom } : null; })(),
    titleFont: (() => { const c = cs('.ch-hub-title b'); return c ? { size: c.fontSize, weight: c.fontWeight, color: c.color } : null; })(),
    subFont: (() => { const c = cs('.ch-hub-title small'); return c ? { size: c.fontSize, color: c.color } : null; })(),
    back: R('.ch-hub-back'),
    iconBtn: R('.ch-hub-iconbtn'),
    search: R('.ch-inbox-search'),
    searchStyle: (() => { const c = cs('.ch-inbox-search'); return c ? { bg: c.backgroundColor, radius: c.borderRadius, border: c.borderTopColor } : null; })(),
    chips: R('#inboxChips'),
    chipsH: chipRow ? +chipRow.scrollHeight.toFixed(1) : null,
    chipCount: chipRow ? chipRow.querySelectorAll('.ch-tab').length : 0,
    chipScrollW: chipRow ? chipRow.scrollWidth : 0,
    chipClientW: chipRow ? chipRow.clientWidth : 0,
    chipFirst: (() => { const c = chipRow && chipRow.querySelector('.ch-tab'); if (!c) return null;
      const b = c.getBoundingClientRect(); const s = getComputedStyle(c);
      return { h: +b.height.toFixed(1), font: s.fontSize, radius: s.borderRadius, pad: s.paddingLeft }; })(),
    rows: rows.length,
    rowH: firstRow ? +firstRow.getBoundingClientRect().height.toFixed(1) : null,
    rowPad: (() => { const c = cs('#inboxList .ch-contact'); return c ? c.paddingLeft + '/' + c.paddingRight : null; })(),
    avatar: (() => { const a = q('#inboxList .ch-cc-avatar'); if (!a) return null; const b = a.getBoundingClientRect(); return +b.width.toFixed(1); })(),
    name: (() => { const c = cs('#inboxList .ch-name-block span') || cs('#inboxList .ch-name-block'); return c ? { size: c.fontSize, weight: c.fontWeight } : null; })(),
    preview: (() => { const c = cs('#inboxList .ch-cc-msg'); return c ? { size: c.fontSize, color: c.color } : null; })(),
    time: (() => { const c = cs('#inboxList .ch-cc-time'); return c ? { size: c.fontSize } : null; })(),
    unread: (() => { const u = q('#inboxList .ch-unread'); if (!u) return null; const b = u.getBoundingClientRect(); return { w: +b.width.toFixed(1), h: +b.height.toFixed(1) }; })(),
    secHeading: (() => { const c = cs('.ch-inbox-sec'); return c ? { size: c.fontSize, pad: c.paddingTop + ' ' + c.paddingBottom, transform: c.textTransform } : null; })(),
    nav: R('.ch-hub-nav'),
    navBtn: R('.ch-hub-nav-btn'),
    navFont: (() => { const c = cs('.ch-hub-nav-btn'); return c ? { size: c.fontSize, gap: c.gap } : null; })(),
    navActiveBg: (() => { const c = cs('.ch-hub-nav-btn.is-active'); return c ? c.backgroundColor : null; })(),
    navMarginX: navRect ? +(navRect.left).toFixed(1) : null,
    fab: R('#sogaPlusBtn'),
    fabIcon: (() => { const s = q('#sogaPlusBtn svg'); if (!s) return null; const b = s.getBoundingClientRect(); return +b.width.toFixed(1); })(),
    listBottomGap: (listRect && navRect) ? +(navRect.top - listRect.bottom).toFixed(1) : null,
    fabOverlapsNav: !!(fabRect && navRect && fabRect.bottom > navRect.top + 1),
    fabOverlapsLastRow: !!(fabRect && last && (() => {
      const b = last.getBoundingClientRect();
      return !(fabRect.bottom < b.top || fabRect.top > b.bottom || fabRect.right < b.left || fabRect.left > b.right);
    })()),
    hOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    listScrollable: list ? list.scrollHeight > list.clientHeight + 1 : null
  };
};

const b = await chromium.launch({
  args: ['--no-sandbox', ...(process.env.SKH_CHROME_ARGS_JSON ? JSON.parse(process.env.SKH_CHROME_ARGS_JSON)
    : (/demo\.e2b\.app/.test(BASE) ? ['--host-resolver-rules=MAP demo.e2b.app 127.0.0.1'] : []))]
});

const results = [];
for (const w of WIDTHS) {
  const ctx = await b.newContext({
    viewport: { width: w, height: w >= 768 ? 900 : 780 },
    isMobile: w < 500, hasTouch: w < 500, deviceScaleFactor: 2
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message.slice(0, 130)));
  await p.goto(BASE, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(5000);
  const wl = await p.$('button:has-text("ENDELEA NDANI")'); if (wl) { try { await wl.click({ timeout: 1000 }); } catch (e) {} }
  await p.waitForTimeout(300);
  await p.evaluate(`(${SEED.toString()})()`);
  await p.waitForTimeout(2500);
  const m = await p.evaluate(`(${MEASURE.toString()})()`);
  results.push({ w, ...m, errs: errs.slice(0, 2) });
  if (MODE !== 'measure') {
    await p.screenshot({ path: `${OUT}/hub-${MODE}-${w}.png` });
  }
  await ctx.close();
}
await b.close();

fs.writeFileSync(`/tmp/hub-${MODE}.json`, JSON.stringify(results, null, 1));

const pick = r => `${r.chipCount} chips`;
console.log('\nw    | header h | title fs | back  | icon  | search h | chip h/fs | row h | av | name fs | prev fs | time fs | unread | sec fs | nav h | navBtn h | fab  | fab↔nav | fab↔row | overflow');
for (const r of results) {
  console.log([
    String(r.w).padEnd(4),
    String(r.header && r.header.h).padEnd(8),
    String(r.titleFont && r.titleFont.size).padEnd(8),
    String(r.back && r.back.w).padEnd(5),
    String(r.iconBtn && r.iconBtn.w).padEnd(5),
    String(r.search && r.search.h).padEnd(8),
    (r.chipFirst ? r.chipFirst.h + '/' + r.chipFirst.font : '-').padEnd(9),
    String(r.rowH).padEnd(5),
    String(r.avatar).padEnd(4),
    String(r.name && r.name.size).padEnd(7),
    String(r.preview && r.preview.size).padEnd(7),
    String(r.time && r.time.size).padEnd(7),
    (r.unread ? r.unread.w + 'x' + r.unread.h : '-').padEnd(6),
    String(r.secHeading && r.secHeading.size).padEnd(6),
    String(r.nav && r.nav.h).padEnd(5),
    String(r.navBtn && r.navBtn.h).padEnd(8),
    String(r.fab && (r.fab.w + 'x' + r.fab.h)).padEnd(4),
    (r.fabOverlapsNav ? 'YES' : 'no').padEnd(7),
    (r.fabOverlapsLastRow ? 'YES' : 'no').padEnd(7),
    r.hOverflow
  ].join(' | '));
}
const bad = results.filter(r => r.hOverflow > 1 || r.fabOverlapsNav || (r.errs && r.errs.length));
console.log('\n' + (bad.length ? 'ISSUES: ' + bad.length + ' width(s)' : 'OK: hakuna overflow / mgongano wa FAB'));
console.log('rows per width: ' + results.map(r => r.w + ':' + r.rows).join(' '));
