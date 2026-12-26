/* =====================================================================
   shot_sticky_card.mjs — [STICKY PRODUCT CARD 2026-12-26]

   Kadi ya bidhaa inayobanwa juu ya typing bar (muktadha wa mazungumzo):
   `#chatContextBar` → inajengwa na 34-chat-core.renderContextBar() kisha
   kufupishwa na 142-chat-context-summary.js (.ch-ctx-compact).

   node tools/shot_sticky_card.mjs before|after [--open]
     before/after → preview/screenshots/sticky-<mode>-390.png (+ -open)
   ===================================================================== */
import { chromium } from 'playwright';

const MODE = process.argv[2] || 'measure';
const OPEN_TOO = process.argv.includes('--open');
const BASE = process.env.SKH_URL || 'http://demo.e2b.app:5055/';
const IMG = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#E8F3EE"/><text x="60" y="74" font-size="46" text-anchor="middle" font-family="sans-serif">👟</text></svg>`);

const b = await chromium.launch({ args: ['--no-sandbox', '--host-resolver-rules=MAP demo.e2b.app 127.0.0.1'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message.slice(0, 140)));
await p.goto(BASE, { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(5200);
const w = await p.$('button:has-text("ENDELEA NDANI")'); if (w) { try { await w.click({ timeout: 1000 }); } catch (e) {} }
await p.waitForTimeout(400);

await p.evaluate((img) => {
  const IMGREF = img;
  window.skh.currentUser = { uid: 'u1', email: 'd@e.t', displayName: 'Mimi' };
  window.skh.currentUserData = { displayName: 'Mimi' };
  window.__authResolved = true;
  window.skh.requireAuth = () => true;
  window.skh.getUserCard = async u => ({ exists: () => true, data: () => ({ displayName: u, role: 'seller' }) });
  window.skh.db = { app: 'stub' };
  window.skh.doc = (db, col, id) => ({ __doc: col + '/' + id });
  window.skh.serverTimestamp = () => new Date().toISOString();
  window.skh.setDoc = async () => {};
  window.skh.updateDoc = async () => {};
  window.skh.addDoc = async () => ({ id: 'cA' });
  window.skh.runTransaction = undefined;
  window.skh.getDoc = async (ref) => {
    if (ref && /orders/.test(String(ref.__doc))) {
      return { exists: () => true, data: () => ({
        orderNumber: 'SH-2026-0912', productTitle: 'Viatu vya ngozi', quantity: 2, unitPrice: 35000,
        totalAmount: 70000, paymentStatus: 'paid', status: 'in_transit', deliveryFee: 5000,
        deliveryAddress: 'Kariakoo, Dar es Salaam'
      }) };
    }
    if (ref && /^conversations\//.test(String(ref.__doc))) {
      return { exists: () => true, data: () => CONV };
    }
    return { exists: () => false, data: () => null };
  };
  const snapOf = a => ({ docs: a.map(d => ({ id: d.id, data: () => d })), empty: !a.length, size: a.length,
    exists: () => a.length > 0, forEach(f) { a.forEach(d => f({ id: d.id, data: () => d })); } });
  window.skh.collection = (db, n) => ({ __skhQuery: { col: n } });
  window.skh.where = (f, o, v) => ({ __skhQuery: { where: f } });
  window.skh.limit = n => ({ __skhQuery: { limit: n } });
  window.skh.orderBy = f => ({ __skhQuery: { orderBy: f } });
  window.skh.query = (c, ...r) => ({ __skhQuery: Object.assign({}, c && c.__skhQuery, ...r.map(x => (x && x.__skhQuery) || {})) });
  const CONV = {
    id: 'cA', participants: ['seller1', 'u1'], type: 'direct', status: 'active',
    participantMeta: { seller1: { name: 'Duka la Viatu', role: 'seller' }, u1: { name: 'Mimi', role: 'user' } },
    related: {
      productId: 'p1', productTitle: 'Viatu vya ngozi', productPrice: 35000, productImage: IMGREF,
      productCollection: 'products', sellerId: 'seller1', orderId: 'ord_sticky_1'
    },
    unread: { u1: 0, seller1: 0 }
  };
  const rows = [{
    id: 'cA', participants: ['u1', 'seller1'], type: 'direct',
    participantMeta: { seller1: { name: 'Duka la Viatu', role: 'seller' } },
    related: {
      productId: 'p1', productTitle: 'Viatu vya ngozi', productPrice: 35000, productImage: img,
      productCollection: 'products', sellerId: 'seller1', orderId: 'ord_sticky_1'
    },
    lastMessage: { type: 'text', text: 'Habari' }, lastMessageAt: new Date().toISOString(), unread: { u1: 0 }
  }];
  window.skh.getDocs = async q => /conversations/.test(JSON.stringify(q || {})) ? snapOf(rows) : snapOf([]);
  /* Subscription ya oda: ile ile ya app (34-chat-core:6451) inaweka
     skh.negoOrder, kisha renderCommerceAnchor + renderChatStream. */
  window.skh.onSnapshot = (ref, cb) => {
    if (typeof cb === 'function' && ref && /orders\//.test(String(ref.__doc))) {
      setTimeout(function () {
        cb({ id: 'ord_mw0aefwj_vylsj4bz', exists: () => true, data: () => ({
          orderId: 'ord_mw0aefwj_vylsj4bz', paymentStatus: 'pending', status: 'payment_pending',
          totalAmount: 35000, quantity: 1, unitPrice: 35000, source: 'negotiation'
        }) });
      }, 60);
    }
    return () => {};
  };
  /* Hali ya majadiliano + oda iliyofungwa -> #chatCommerceAnchor .ch-anchor */
  window.skh.negoCurrent = {
    negotiationId: 'nego-sticky', currentState: 'ORDER_CREATED', version: 4,
    buyerId: 'u1', sellerId: 'seller1', sellerName: 'Duka la Viatu',
    productId: 'p1', productTitle: 'Viatu', commerceType: 'product',
    quantity: 1, currentUnitPrice: 35000, currentTotal: 35000, orderId: 'ord_mw0aefwj_vylsj4bz',
    updatedAt: new Date().toISOString()
  };
  window.skh.negoOrder = {
    id: 'ord_mw0aefwj_vylsj4bz', orderId: 'ord_mw0aefwj_vylsj4bz',
    paymentStatus: 'pending', status: 'payment_pending', deliveryStatus: '', totalAmount: 35000
  };
  try { window.openChatList(); } catch (e) {}
}, IMG);
await p.waitForTimeout(1500);
try { await p.click('#inboxList [data-uid="seller1"]', { timeout: 3000 }); } catch (e) {}
await p.waitForTimeout(2000);
/* Rejenga kadi kwa mkono (listener wa stub anaweza kuifuta) */
await p.evaluate((img) => {
  const m = document.getElementById('chatModal');
  if (m) { m.style.display = 'flex'; m.classList.add('open'); }
  /* Ujumbe wa majadiliano + oda iliyofungwa -> strip ya "Oda Imefungwa · Viatu" */
  const t0 = Date.now();
  try {
    window.skh.chatCore.msgs = [{
      id: 'm-nego', senderId: 'u1', type: 'negotiation', system: true, _negoActive: true,
      negotiationId: 'nego-sticky', createdAt: new Date(t0 - 60000).toISOString(),
      negotiationSnapshot: {
        negotiationId: 'nego-sticky', currentState: 'ORDER_CREATED', version: 4,
        buyerId: 'u1', sellerId: 'seller1', sellerName: 'Duka la Viatu',
        productId: 'p1', productTitle: 'Viatu', productImage: img, commerceType: 'product',
        quantity: 1, currentUnitPrice: 35000, currentTotal: 35000,
        orderId: 'ord_mw0aefwj_vylsj4bz', updatedAt: new Date().toISOString()
      }
    }];
    window.skhChatRenderStream();
    window.skh.negoOrder = { id: 'ord_mw0aefwj_vylsj4bz', orderId: 'ord_mw0aefwj_vylsj4bz',
      paymentStatus: 'pending', status: 'payment_pending', totalAmount: 35000 };
    window.skhChatRenderStream();
  } catch (e) {}
  if (window.skhChatContextSummary) window.skhChatContextSummary.build();
}, IMG);
await p.waitForTimeout(1200);

const M = () => {
  const bar = document.getElementById('chatContextBar');
  if (!bar) return { err: 'hakuna #chatContextBar' };
  const vis = el => !!(el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' && el.getBoundingClientRect().height > 0);
  const card = bar.querySelector('.ch-ctxcard');
  const img = bar.querySelector('.ch-ctxcard img');
  const txt = bar.querySelector('.ch-ctxcard > div');
  const btn = bar.querySelector('.ch-ctxcard .ch-ctxbtn');
  const tog = bar.querySelector('.ch-ctx-toggle');
  const det = bar.querySelector('.ch-ctx-details');
  const st = bar.querySelector('.ch-ctx-status');
  const pill = bar.querySelector('.ch-ctx-attached');
  const R = e => { if (!e) return null; const b = e.getBoundingClientRect(); return { w: +b.width.toFixed(1), h: +b.height.toFixed(1) }; };
  const anchor = document.querySelector('#chatCommerceAnchor .ch-anchor');
  const start = document.querySelector('#chatCommerceAnchor .ch-startnego');
  const composer = document.getElementById('chatComposer');
  const anchorHost = document.getElementById('chatCommerceAnchor');
  const boundaryY = composer ? Math.round(composer.getBoundingClientRect().top - 1) : 0;
  const atBoundary = (composer && composer.getBoundingClientRect().height > 0)
    ? [...document.elementsFromPoint(Math.round(innerWidth / 2), boundaryY)].slice(0, 4).map(e => (e.id || e.className || e.tagName) + ':' + getComputedStyle(e).borderTopWidth)
    : null;
  const barR = bar.getBoundingClientRect(), compR = composer ? composer.getBoundingClientRect() : null;
  return {
    anchorVisible: vis(anchor),
    anchorText: anchor ? anchor.textContent.replace(/\s+/g, ' ').trim().slice(0, 90) : null,
    startCardVisible: vis(start),
    gapBarToComposer: compR ? +(compR.top - barR.bottom).toFixed(1) : null,
    composerBorderTop: composer ? getComputedStyle(composer).borderTopWidth : null,
    barBorderTop: getComputedStyle(bar).borderTopWidth,
    barBorderBottom: getComputedStyle(bar).borderBottomWidth,
    anchorHostDisplay: anchorHost ? getComputedStyle(anchorHost).display : null,
    atBoundary: atBoundary,
    barBg: getComputedStyle(bar).backgroundColor,
    compact: bar.classList.contains('ch-ctx-compact'),
    expanded: bar.classList.contains('is-expanded'),
    barH: +bar.getBoundingClientRect().height.toFixed(1),
    cardH: card ? +card.getBoundingClientRect().height.toFixed(1) : null,
    cardText: card ? card.textContent.replace(/\s+/g, ' ').trim().slice(0, 80) : null,
    thumb: R(img), thumbVisible: vis(img),
    titleVisible: vis(txt), titleText: txt ? txt.textContent.replace(/\s+/g, ' ').trim().slice(0, 46) : null,
    viewBtnVisible: vis(btn),
    toggleVisible: vis(tog), toggleSize: R(tog),
    detailsVisible: vis(det),
    statusChipVisible: vis(st),
    attachedPill: vis(pill),
    ariaExpanded: tog ? tog.getAttribute('aria-expanded') : null,
    composerH: (() => { const c = document.querySelector('#chatModal .ch-composer, #chatModal #chatComposer'); return c ? +c.getBoundingClientRect().height.toFixed(1) : null; })()
  };
};

const collapsed = await p.evaluate(`(${M.toString()})()`);
console.log('imefungwa :', JSON.stringify(collapsed));
if (MODE !== 'measure') {
  await p.locator('#chatContextBar').screenshot({ path: `preview/screenshots/sticky-${MODE}-closed-390.png` }).catch(() => {});
  await p.locator('#chatModal').screenshot({ path: `preview/screenshots/sticky-${MODE}-closed-thread-390.png` }).catch(() => {});
  /* Mstari wa kadi + composer pamoja (ili muunganiko uonekane kwenye picha) */
  const clipC = await p.evaluate(() => {
    const bar = document.getElementById('chatContextBar').getBoundingClientRect();
    return { x: 0, y: Math.max(0, bar.top - 10), width: innerWidth, height: Math.min(innerHeight - Math.max(0, bar.top - 10), 260) };
  });
  await p.screenshot({ path: `preview/screenshots/sticky-${MODE}-composer-390.png`, clip: clipC }).catch(() => {});
}

if (OPEN_TOO) {
  await p.locator('#chatContextBar .ch-ctx-toggle').first().click({ timeout: 4000 }).catch(async () => {
    await p.evaluate(() => { const bar = document.getElementById('chatContextBar'); bar.classList.add('is-expanded'); });
  });
  await p.waitForTimeout(700);
  const open = await p.evaluate(`(${M.toString()})()`);
  console.log('imefunguliwa:', JSON.stringify(open));
  if (MODE !== 'measure') {
    await p.locator('#chatContextBar').screenshot({ path: `preview/screenshots/sticky-${MODE}-open-390.png` }).catch(() => {});
    const clipO = await p.evaluate(() => {
      const bar = document.getElementById('chatContextBar').getBoundingClientRect();
      return { x: 0, y: Math.max(0, bar.top - 10), width: innerWidth, height: Math.min(innerHeight - Math.max(0, bar.top - 10), 320) };
    });
    await p.screenshot({ path: `preview/screenshots/sticky-${MODE}-composer-open-390.png`, clip: clipO }).catch(() => {});
  }
}
console.log('page errors:', errs.length ? errs.slice(0, 2) : 'hakuna');
await b.close();
