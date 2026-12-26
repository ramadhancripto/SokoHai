/* =====================================================================
   test_chat_hub_polish.mjs — [CHAT HUB POLISH 2026-12-26]

   Hukagua spec §1–§11 kwa vipimo halisi (computed styles + rects) na
   tabia (search, chips, nav, FAB) kwenye Chat Listing.

   node tools/test_chat_hub_polish.mjs
   ===================================================================== */
import { chromium } from 'playwright';

const BASE = process.env.SKH_URL || 'http://demo.e2b.app:5055/';
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log('  ✓ ' + name + (extra ? ' — ' + extra : '')); }
  else { fail++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); }
};

const SEED = () => {
  const now = Date.now(), mins = m => new Date(now - m * 60000).toISOString();
  const rows = [
    { id: 'c-pin1', type: 'direct', participants: ['u1', 'p1'], pinned: { u1: true },
      participantMeta: { p1: { name: 'Mama Zawadi', role: 'seller', verified: true } },
      lastMessage: { type: 'text', text: 'Nimepokea malipo, nitatuma kesho asubuhi kabisa' }, lastMessageAt: mins(3), unread: { u1: 2 } },
    { id: 'c1', type: 'direct', participants: ['u1', 'p2'],
      participantMeta: { p2: { name: 'Duka la Viatu', role: 'seller' } },
      lastMessage: { type: 'text', text: 'Bei ni TSh 35,000 kwa jozi moja, naweza kupunguza ukichukua mbili' }, lastMessageAt: mins(25), unread: { u1: 5 } },
    { id: 'c2', type: 'direct', participants: ['u1', 'p3'],
      participantMeta: { p3: { name: 'Baraka Msafirishaji', role: 'transporter' } },
      related: { deliveryId: 'dl1' },
      lastMessage: { type: 'text', text: 'Gari linaondoka saa nne usiku' }, lastMessageAt: mins(60) },
    { id: 'c4', type: 'direct', participants: ['u1', 'p4'],
      participantMeta: { p4: { name: 'Neema Mrembo', role: 'user' } },
      lastMessage: { type: 'text', text: 'Asante sana' }, lastMessageAt: mins(240) }
  ];
  const snapOf = a => ({ docs: a.map(d => ({ id: d.id, data: () => d })), empty: !a.length, size: a.length,
    exists: () => a.length > 0, forEach(f) { a.forEach(d => f({ id: d.id, data: () => d })); } });
  window.skh.currentUser = { uid: 'u1', email: 'd@e.t', displayName: 'Mimi' };
  window.skh.currentUserData = { displayName: 'Mimi' };
  window.skh.getUserCard = async u => ({ exists: () => true, data: () => ({ displayName: u, role: 'user' }) });
  window.skh.getDoc = async () => ({ exists: () => false, data: () => null });
  window.skh.collection = (db, n) => ({ __q: { col: n } });
  window.skh.where = (f, o, v) => ({ __q: { where: f } });
  window.skh.limit = n => ({ __q: { limit: n } });
  window.skh.orderBy = f => ({ __q: { ob: f } });
  window.skh.query = (c, ...r) => ({ __q: Object.assign({}, c && c.__q, ...r.map(x => (x && x.__q) || {})) });
  window.skh.getDocs = async q => /conversations/.test(JSON.stringify(q || {})) ? snapOf(rows) : snapOf([]);
  window.skh.onSnapshot = () => () => {};
  try { window.openChatList(); } catch (e) {}
};

const M = () => {
  const q = s => document.querySelector(s);
  const R = s => { const e = q(s); if (!e) return null; const b = e.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height, bottom: b.bottom, top: b.top, right: b.right, left: b.left }; };
  const C = s => { const e = q(s); return e ? getComputedStyle(e) : null; };
  const head = C('.ch-hub-head'), search = R('.ch-inbox-search');
  const chipRow = q('#inboxChips'), actChip = q('#inboxChips .ch-tab.active');
  const rows = [...document.querySelectorAll('#inboxList .ch-contact')];
  const nav = R('.ch-hub-nav'); const fab = R('#sogaPlusBtn');
  const list = q('#inboxList');
  const cr = chipRow ? chipRow.getBoundingClientRect() : null;
  const ar = actChip ? actChip.getBoundingClientRect() : null;
  return {
    headBg: head ? head.backgroundImage : '', headH: head ? parseFloat(head.minHeight) : 0,
    back: R('.ch-hub-back'), iconBtn: R('.ch-hub-iconbtn'),
    backSvg: R('.ch-hub-back svg'), iconSvg: R('.ch-hub-iconbtn svg'),
    title: C('.ch-hub-title b') ? { fs: C('.ch-hub-title b').fontSize, fw: C('.ch-hub-title b').fontWeight, color: C('.ch-hub-title b').color } : null,
    sub: C('.ch-hub-title small') ? { fs: C('.ch-hub-title small').fontSize, color: C('.ch-hub-title small').color } : null,
    searchH: search ? search.h : 0, searchBg: C('.ch-inbox-search') ? C('.ch-inbox-search').backgroundColor : '',
    searchRadius: C('.ch-inbox-search') ? C('.ch-inbox-search').borderRadius : '',
    searchIco: R('.ch-inbox-search-ico svg') || R('.ch-inbox-search-ico'),
    chip: actChip ? (() => { const c = getComputedStyle(actChip); const b = actChip.getBoundingClientRect();
      return { h: b.height, fs: c.fontSize, bg: c.backgroundColor, color: c.color, radius: c.borderRadius }; })() : null,
    chipInactive: (() => { const el = [...document.querySelectorAll('#inboxChips .ch-tab')].find(x => !x.classList.contains('active'));
      return el ? { bg: getComputedStyle(el).backgroundColor, color: getComputedStyle(el).color } : null; })(),
    chipScrollable: chipRow ? chipRow.scrollWidth > chipRow.clientWidth + 1 : false,
    chipsOverflowX: chipRow ? getComputedStyle(chipRow).overflowX : '',
    activeChipVisible: !!(cr && ar && ar.left >= cr.left - 1 && ar.right <= cr.right + 1),
    rows: rows.length,
    rowH: rows[0] ? rows[0].getBoundingClientRect().height : 0,
    avatar: (() => { const a = q('#inboxList .ch-cc-avatar'); return a ? a.getBoundingClientRect().width : 0; })(),
    name: C('#inboxList .ch-name-block') ? { fs: C('#inboxList .ch-name-block').fontSize, fw: C('#inboxList .ch-name-block').fontWeight } : null,
    preview: C('#inboxList .ch-cc-msg') ? { fs: C('#inboxList .ch-cc-msg').fontSize, color: C('#inboxList .ch-cc-msg').color, ell: C('#inboxList .ch-cc-msg').textOverflow } : null,
    time: C('#inboxList .ch-cc-time') ? C('#inboxList .ch-cc-time').fontSize : '',
    unread: (() => { const u = q('#inboxList .ch-unread'); return u ? (() => { const b = u.getBoundingClientRect(); return { w: b.width, h: b.height }; })() : null; })(),
    timeUnreadCollide: (() => {
      const r = q('#inboxList .ch-unread-row');
      if (!r) return false;
      const t = r.querySelector('.ch-cc-time'), u = r.querySelector('.ch-unread');
      if (!t || !u) return false;
      const a = t.getBoundingClientRect(), b = u.getBoundingClientRect();
      return !(a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5 || a.right <= b.left + 0.5 || b.right <= a.left + 0.5);
    })(),
    sec: C('.ch-inbox-sec') ? { fs: C('.ch-inbox-sec').fontSize, pad: C('.ch-inbox-sec').paddingTop, tt: C('.ch-inbox-sec').textTransform, bg: C('.ch-inbox-sec').backgroundColor } : null,
    shellBg: C('.ch-hub') ? C('.ch-hub').backgroundColor : '',
    nav: nav ? { h: nav.h, w: nav.w, left: nav.left, radius: C('.ch-hub-nav').borderRadius } : null,
    navBtn: R('.ch-hub-nav-btn'),
    navFont: C('.ch-hub-nav-btn') ? C('.ch-hub-nav-btn').fontSize : '',
    navSvg: R('.ch-hub-nav-btn svg'),
    navActiveBg: C('.ch-hub-nav-btn.is-active') ? C('.ch-hub-nav-btn.is-active').backgroundColor : '',
    navInactiveBg: (() => { const el = [...document.querySelectorAll('.ch-hub-nav-btn')].find(b => !b.classList.contains('is-active'));
      return el ? getComputedStyle(el).backgroundColor : ''; })(),
    fab: fab ? { w: fab.w, h: fab.h, bottom: fab.bottom, right: fab.right } : null,
    fabSvg: R('#sogaPlusBtn svg'),
    fabBg: C('#sogaPlusBtn') ? C('#sogaPlusBtn').backgroundColor : '',
    fabOverNav: !!(fab && nav && fab.bottom > nav.top + 0.5),
    navOverList: !!(nav && list && nav.top < list.getBoundingClientRect().bottom - 0.5),
    listPadBottom: list ? getComputedStyle(list).paddingBottom : '',
    hOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    rowNames: rows.map(r => (r.querySelector('.ch-name-block span') || {}).textContent || '')
  };
};

const b = await chromium.launch({ args: ['--no-sandbox', '--host-resolver-rules=MAP demo.e2b.app 127.0.0.1'] });

/* ---------------- 1. Static spec kwa upana 5 ---------------- */
for (const w of [320, 360, 390, 414, 480]) {
  const ctx = await b.newContext({ viewport: { width: w, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push((e.message || '') + ' @ ' + String((e.stack || '').split('\n')[1] || '').trim().slice(0, 90)));
  await p.goto(BASE, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(5000);
  const wl = await p.$('button:has-text("ENDELEA NDANI")'); if (wl) { try { await wl.click({ timeout: 1000 }); } catch (e) {} }
  await p.waitForTimeout(300);
  await p.evaluate(`(${SEED.toString()})()`);
  await p.waitForTimeout(2200);
  const m = await p.evaluate(`(${M.toString()})()`);
  console.log(`\n── ${w}px ──`);
  ok('§1 header gradient mint #E7F7F1→#D5F0E8', /231,\s*247,\s*241/.test(m.headBg) && /213,\s*240,\s*232/.test(m.headBg), m.headBg.slice(0, 60));
  ok('§1 header haina urefu kupita 56px', m.headH <= 56, m.headH + 'px');
  ok('§1 vitufe 36–40px', m.back && m.back.w >= 36 && m.back.w <= 40 && m.iconBtn && m.iconBtn.w >= 36 && m.iconBtn.w <= 40,
    (m.back && m.back.w) + '/' + (m.iconBtn && m.iconBtn.w));
  ok('§1 ikoni 19–21px', m.backSvg && m.backSvg.w >= 19 && m.backSvg.w <= 21 && m.iconSvg && m.iconSvg.w >= 19 && m.iconSvg.w <= 21,
    (m.backSvg && m.backSvg.w) + '/' + (m.iconSvg && m.iconSvg.w));
  ok('§1 title 16–18px bold, rangi ya kijani#075E4D', m.title && parseFloat(m.title.fs) >= 16 && parseFloat(m.title.fs) <= 18 && /7,\s*94,\s*77/.test(m.title.color), JSON.stringify(m.title));
  ok('§2 search 40–44px, pill, nyeupe', m.searchH >= 40 && m.searchH <= 44 && m.searchRadius === '999px' && /255,\s*255,\s*255/.test(m.searchBg), m.searchH + 'px ' + m.searchRadius);
  ok('§2 ikoni ya search 16–18px', m.searchIco && m.searchIco.w >= 16 && m.searchIco.w <= 18, m.searchIco && m.searchIco.w);
  ok('§3 chip 32–36px, font 11.5–12.5', m.chip && m.chip.h >= 32 && m.chip.h <= 36 && parseFloat(m.chip.fs) >= 11.5 && parseFloat(m.chip.fs) <= 12.5, m.chip && m.chip.h + 'px ' + m.chip.fs);
  ok('§3 chip active #00866A + maandishi meupe', m.chip && /0,\s*134,\s*106/.test(m.chip.bg) && /255,\s*255,\s*255/.test(m.chip.color), m.chip && m.chip.bg);
  ok('§3 chip inactive nyeupe/nyepesi', m.chipInactive && /255,\s*255,\s*255/.test(m.chipInactive.bg), m.chipInactive && m.chipInactive.bg);
  ok('§3 chips husogea kwa mlalo bila scrollbar', m.chipsOverflowX === 'auto' || m.chipsOverflowX === 'scroll', m.chipsOverflowX);
  ok('§4 heading ya pinned 10–11.5px uppercase', m.sec && parseFloat(m.sec.fs) >= 10 && parseFloat(m.sec.fs) <= 11.5 && m.sec.tt === 'uppercase',
    m.sec && m.sec.fs + ' ' + m.sec.tt);
  ok('§5 row 66–72px', m.rowH >= 66 && m.rowH <= 72, m.rowH + 'px');
  ok('§5 avatar 42–46px', m.avatar >= 42 && m.avatar <= 46, m.avatar + 'px');
  ok('§5 jina 14–15px semibold', m.name && parseFloat(m.name.fs) >= 14 && parseFloat(m.name.fs) <= 15 && +m.name.fw >= 600, m.name && m.name.fs + '/' + m.name.fw);
  ok('§5 preview 12–13px + ellipsis', m.preview && parseFloat(m.preview.fs) >= 12 && parseFloat(m.preview.fs) <= 13 && m.preview.ell === 'ellipsis', m.preview && m.preview.fs);
  ok('§5 timestamp 10–11px', parseFloat(m.time) >= 10 && parseFloat(m.time) <= 11, m.time);
  ok('§5 unread badge 17–19px', m.unread && m.unread.w >= 17 && m.unread.w <= 19 && m.unread.h >= 17 && m.unread.h <= 19, m.unread && m.unread.w + 'x' + m.unread.h);
  ok('§5 timestamp/unread hazigongani', m.timeUnreadCollide === false);
  ok('§6 nav chombo ≤ 48px', m.nav && m.nav.h <= 48, m.nav && m.nav.h.toFixed(1) + 'px');
  ok('§6 nav radius 18–20px', m.nav && (m.nav.radius === '18px' || m.nav.radius === '20px'), m.nav && m.nav.radius);
  ok('§6 nav haina margins kubwa', m.nav && m.nav.left <= 10, m.nav && m.nav.left);
  ok('§6 labels 10–11px, ikoni 18–20px', parseFloat(m.navFont) >= 10 && parseFloat(m.navFont) <= 11 && m.navSvg && m.navSvg.w >= 18 && m.navSvg.w <= 20,
    m.navFont + ' / ' + (m.navSvg && m.navSvg.w));
  ok('§6 tab active = mint laini, inactive = transparent', /231,\s*247,\s*241/.test(m.navActiveBg) && /rgba\(0,\s*0,\s*0,\s*0\)/.test(m.navInactiveBg),
    m.navActiveBg + ' / ' + m.navInactiveBg);
  ok('§6 nav haifichi rows', m.navOverList === false);
  ok('§7 FAB 44–48px, ikoni 21–23px, kijani #00866A', m.fab && m.fab.w >= 44 && m.fab.w <= 48 && m.fabSvg && m.fabSvg.w >= 21 && m.fabSvg.w <= 23 && /0,\s*134,\s*106/.test(m.fabBg),
    m.fab && m.fab.w + 'px / ' + (m.fabSvg && m.fabSvg.w) + ' / ' + m.fabBg);
  ok('§7 FAB iko juu ya nav, haigongi', m.fabOverNav === false);
  ok('§9 hakuna beige ya ukuta (#ECE5DD) kwenye orodha', !/236,\s*229,\s*221/.test(m.shellBg) && !/236,\s*229,\s*221/.test(m.sec && m.sec.bg ? m.sec.bg : ''),
    m.shellBg);
  ok('§10 hakuna overflow ya mlalo', m.hOverflow <= 1, m.hOverflow + 'px');
  ok('§11 rows zimepakiwa (hakuna mock)', m.rows >= 4, m.rows + ' rows');

  /* ---- tabia halisi ---- */
  // chip ya mwisho: active ibaki ionekana
  await p.evaluate(() => window.__skhInboxTab93 && window.__skhInboxTab93('transport'));
  await p.waitForTimeout(400);
  const chipAfter = await p.evaluate(() => {
    const row = document.getElementById('inboxChips');
    const act = row.querySelector('.ch-tab.active');
    const a = act.getBoundingClientRect(), c = row.getBoundingClientRect();
    return { label: act.textContent.trim(), visible: a.left >= c.left - 1 && a.right <= c.right + 1, rows: document.querySelectorAll('#inboxList .ch-contact').length };
  });
  ok('§3 chip ya mwisho ibaki ionekana baada ya kuchagua', chipAfter.visible, chipAfter.label + ' rows=' + chipAfter.rows);
  ok('§11 chujio la Wasafirishaji linachuja data halisi', chipAfter.rows === 1, chipAfter.rows + ' row');

  // search
  await p.evaluate(() => window.__skhInboxTab93 && window.__skhInboxTab93('all'));
  await p.waitForTimeout(300);
  await p.click('#inboxSearchInput');
  await p.type('#inboxSearchInput', 'Neema', { delay: 20 });
  await p.waitForTimeout(500);
  const searched = await p.evaluate(() => ({
    rows: document.querySelectorAll('#inboxList .ch-contact').length,
    clear: getComputedStyle(document.getElementById('inboxSearchClear')).display
  }));
  ok('§11 search inachuja na clear inaonekana', searched.rows === 1 && searched.clear !== 'none', JSON.stringify(searched));
  await p.click('#inboxSearchClear');
  await p.waitForTimeout(500);
  const cleared = await p.evaluate(() => document.querySelectorAll('#inboxList .ch-contact').length);
  ok('§11 clear inarudisha orodha yote', cleared >= 4, cleared + ' rows');

  // nav tab
  await p.click('.ch-hub-nav-btn[data-hub-nav="calls"]');
  await p.waitForTimeout(500);
  const calls = await p.evaluate(() => ({
    pane: !document.getElementById('chatHubPaneCalls').hidden,
    chat: document.getElementById('chatHubPaneChat').hidden,
    fab: getComputedStyle(document.getElementById('sogaPlusBtn')).display
  }));
  ok('§11 nav ya Simu inafungua pane halisi, FAB inafichwa', calls.pane === true && calls.chat === true && calls.fab === 'none', JSON.stringify(calls));
  await p.click('.ch-hub-nav-btn[data-hub-nav="chat"]');
  await p.waitForTimeout(400);

  // FAB handler
  const fabHandlers = await p.evaluate(() => {
    const el = document.getElementById('sogaPlusBtn');
    return { onclick: !!el.getAttribute('onclick'), real: typeof window.skhChatNewChat === 'function' || typeof window.openChatList === 'function' };
  });
  ok('§7 FAB ina kitendo halisi cha chat mpya', fabHandlers.onclick && fabHandlers.real, JSON.stringify(fabHandlers));
  ok('§11 hakuna page error', errs.length === 0, errs.slice(0, 1).join(''));
  await ctx.close();
}

/* ---------------- 2. Tablet/desktop: overflow + nav ndogo ---------------- */
for (const w of [768, 1024]) {
  const ctx = await b.newContext({ viewport: { width: w, height: 900 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push((e.message || '') + ' @ ' + String((e.stack || '').split('\n')[1] || '').trim().slice(0, 90)));
  await p.goto(BASE, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(5000);
  await p.evaluate(`(${SEED.toString()})()`);
  await p.waitForTimeout(2200);
  const m = await p.evaluate(`(${M.toString()})()`);
  console.log(`\n── ${w}px ──`);
  ok('§10 hakuna overflow ya mlalo', m.hOverflow <= 1, m.hOverflow + 'px');
  ok('§10 rows zinasomeka (66–72px)', m.rowH >= 66 && m.rowH <= 72, m.rowH + 'px');
  ok('§6 nav pill haijanyoshwa upana wote', m.nav && m.nav.w <= 430, m.nav && m.nav.w.toFixed(0) + 'px');
  ok('§7 FAB haigongi nav', m.fabOverNav === false);
  ok('§11 hakuna page error', errs.length === 0, errs.slice(0, 1).join(''));
  await ctx.close();
}

await b.close();
console.log(`\n=== CHAT HUB POLISH: ${pass} pass / ${fail} fail ===`);
process.exit(fail ? 1 : 0);
