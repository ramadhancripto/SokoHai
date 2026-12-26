/* =====================================================================
   test_sticky_card_contract.mjs — [STICKY PRODUCT CARD 2026-12-26 r2]

   Kadi ya bidhaa juu ya typing bar (#chatContextBar) + strip ya oda ya app
   (#chatCommerceAnchor .ch-anchor):

     · KABLA ya kupanua : picha + jina + bei + chevron PEKEE.
       Strip ya "Oda Imefungwa · Viatu / Tazama Oda / Fuatilia Usafirishaji"
       imefichwa, na kadi imeunganishwa moja kwa moja na typing bar
       (hakuna pengo, hakuna mstari wa pili).
     · BAADA ya kupanua : kadi + strip ile HALISI ya oda + vitendo halisi.
     · Kubonyeza picha au chevron kunafungua/kufunga.

   node tools/test_sticky_card_contract.mjs
   ===================================================================== */
import { chromium } from 'playwright';

const BASE = process.env.SKH_URL || 'http://demo.e2b.app:5055/';
let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { pass++; console.log('  ✓ ' + n + (d ? ' — ' + d : '')); } else { fail++; console.log('  ✗ ' + n + (d ? ' — ' + d : '')); } };

const IMG = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#E8F3EE"/><text x="60" y="74" font-size="46" text-anchor="middle" font-family="sans-serif">👟</text></svg>`);

const SEED = (img) => {
  const IMGREF = img;
  window.skh.currentUser = { uid: 'u1', email: 'd@e.t', displayName: 'Mimi' };
  window.skh.currentUserData = { displayName: 'Mimi' };
  window.__authResolved = true;
  window.skh.requireAuth = () => true;
  window.skh.db = { app: 'stub' };
  window.skh.getUserCard = async u => ({ exists: () => true, data: () => ({ displayName: u, role: 'seller' }) });
  window.skh.doc = (db, col, id) => ({ __doc: col + '/' + id });
  window.skh.serverTimestamp = () => new Date().toISOString();
  window.skh.setDoc = async () => {};
  window.skh.updateDoc = async () => {};
  window.skh.addDoc = async () => ({ id: 'cA' });
  window.skh.runTransaction = undefined;
  window.skh.getDoc = async (ref) => {
    if (ref && /orders/.test(String(ref.__doc))) {
      return { exists: () => true, data: () => ({
        orderNumber: 'SH-2026-0912', productTitle: 'Viatu', quantity: 1, unitPrice: 35000,
        totalAmount: 35000, paymentStatus: 'pending', status: 'payment_pending', source: 'negotiation'
      }) };
    }
    if (ref && /^conversations\//.test(String(ref.__doc))) return { exists: () => true, data: () => CONV };
    return { exists: () => false, data: () => null };
  };
  const CONV = {
    id: 'cA', participants: ['seller1', 'u1'], type: 'direct', status: 'active',
    participantMeta: { seller1: { name: 'Duka la Viatu', role: 'seller' }, u1: { name: 'Mimi', role: 'user' } },
    related: { productId: 'p1', productTitle: 'Viatu', productPrice: 35000, productImage: IMGREF,
      productCollection: 'products', sellerId: 'seller1', orderId: 'ord_mw0aefwj_vylsj4bz' },
    unread: { u1: 0, seller1: 0 }
  };
  const snapOf = a => ({ docs: a.map(d => ({ id: d.id, data: () => d })), empty: !a.length, size: a.length,
    exists: () => a.length > 0, forEach(f) { a.forEach(d => f({ id: d.id, data: () => d })); } });
  window.skh.collection = (db, n) => ({ __skhQuery: { col: n } });
  window.skh.where = (f) => ({ __skhQuery: { where: f } });
  window.skh.limit = n => ({ __skhQuery: { limit: n } });
  window.skh.orderBy = f => ({ __skhQuery: { orderBy: f } });
  window.skh.query = (c, ...r) => ({ __skhQuery: Object.assign({}, c && c.__skhQuery, ...r.map(x => (x && x.__skhQuery) || {})) });
  const rows = [{ id: 'cA', participants: ['u1', 'seller1'], type: 'direct',
    participantMeta: { seller1: { name: 'Duka la Viatu', role: 'seller' } },
    related: CONV.related, lastMessage: { type: 'text', text: 'Habari' },
    lastMessageAt: new Date().toISOString(), unread: { u1: 0 } }];
  window.skh.getDocs = async q => /conversations/.test(JSON.stringify(q || {})) ? snapOf(rows) : snapOf([]);
  /* Subscription ya oda (34-chat-core:6451) inaweka skh.negoOrder -> strip halisi */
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
  try { window.openChatList(); } catch (e) {}
};

const M = () => {
  const bar = document.getElementById('chatContextBar');
  if (!bar) return { err: 'no bar' };
  const vis = el => !!(el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' && el.getBoundingClientRect().height > 0);
  const card = bar.querySelector('.ch-ctxcard');
  const anchor = document.querySelector('#chatCommerceAnchor .ch-anchor');
  const composer = document.getElementById('chatComposer');
  const barR = bar.getBoundingClientRect();
  const compR = composer ? composer.getBoundingClientRect() : null;
  return {
    expanded: bar.classList.contains('is-expanded'),
    thumbVisible: vis(bar.querySelector('.ch-ctxcard img')),
    textVisible: vis(bar.querySelector('.ch-ctxcard > div:not(.ch-ctx-toggle)')),
    titleText: ((bar.querySelector('.ch-ctxcard > div:not(.ch-ctx-toggle)') || {}).textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40),
    viewBtnVisible: vis(bar.querySelector('.ch-ctxcard .ch-ctxbtn')),
    detailsVisible: vis(bar.querySelector('.ch-ctx-details')),
    cardH: card ? +card.getBoundingClientRect().height.toFixed(1) : null,
    anchorVisible: vis(anchor),
    anchorText: anchor ? anchor.textContent.replace(/\s+/g, ' ').trim().slice(0, 240) : '',
    gapToComposer: compR ? +(compR.top - barR.bottom).toFixed(1) : null,
    composerBorderTop: composer ? getComputedStyle(composer).borderTopWidth : null,
    barBg: getComputedStyle(bar).backgroundColor,
    aria: (bar.querySelector('.ch-ctx-toggle') || { getAttribute: () => null }).getAttribute('aria-expanded')
  };
};

const b = await chromium.launch({ args: ['--no-sandbox', '--host-resolver-rules=MAP demo.e2b.app 127.0.0.1'] });
for (const vp of [{ width: 390, height: 844 }, { width: 320, height: 780 }]) {
  const ctx = await b.newContext({ viewport: vp, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message.slice(0, 120)));
  await p.goto(BASE, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(5200);
  const w = await p.$('button:has-text("ENDELEA NDANI")'); if (w) { try { await w.click({ timeout: 1000 }); } catch (e) {} }
  await p.evaluate(`(${SEED.toString()})(${JSON.stringify(IMG)})`);
  await p.waitForTimeout(1500);
  try { await p.click('#inboxList [data-uid="seller1"]', { timeout: 3000 }); } catch (e) {}
  await p.waitForTimeout(2000);
  await p.evaluate((img) => {
    const m = document.getElementById('chatModal');
    if (m) { m.style.display = 'flex'; m.classList.add('open'); }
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
      window.skhChatRenderStream();
    } catch (e) {}
    if (window.skhChatContextSummary) window.skhChatContextSummary.build();
  }, IMG);
  await p.waitForTimeout(1200);

  console.log(`\n── ${vp.width}px ──`);
  const c0 = await p.evaluate(`(${M.toString()})()`);
  ok('kabla ya kupanua: picha inaonekana', c0.thumbVisible === true);
  ok('kabla ya kupanua: jina + bei vinaonekana', c0.textVisible === true && /TSh/.test(c0.titleText), c0.titleText);
  ok('kabla ya kupanua: strip ya oda imefichwa', c0.anchorVisible === false);
  ok('kabla ya kupanua: maelezo ya ziada yamefichwa', c0.detailsVisible === false && c0.viewBtnVisible === false);
  ok('kadi ni ndogo (40–60px)', c0.cardH != null && c0.cardH >= 40 && c0.cardH <= 60, c0.cardH + 'px');
  ok('IMEUNGANISHWA na typing bar (pengo ≤ 2px, hakuna border ya composer)',
    c0.gapToComposer != null && Math.abs(c0.gapToComposer) <= 2 && c0.composerBorderTop === '0px',
    'pengo=' + c0.gapToComposer + ' border=' + c0.composerBorderTop);
  ok('uso wa bar ni mweupe kama composer', /255,\s*255,\s*255/.test(c0.barBg), c0.barBg);
  ok('chevron inasema imefungwa', c0.aria === 'false', String(c0.aria));

  /* Kubonyeza PICHA kunafungua */
  await p.locator('#chatContextBar .ch-ctxcard img').first().click({ timeout: 4000 }).catch(() => {});
  await p.waitForTimeout(700);
  const c1 = await p.evaluate(`(${M.toString()})()`);
  ok('kubonyeza picha kunafungua', c1.expanded === true);
  ok('baada ya kupanua: strip ya "Oda Imefungwa" inaonekana', c1.anchorVisible === true && /Oda Imefungwa/.test(c1.anchorText), c1.anchorText.slice(0, 40));
  ok('baada ya kupanua: vitendo halisi vya oda vinaonekana', /Tazama Oda/.test(c1.anchorText) && /Fuatilia/.test(c1.anchorText));
  ok('baada ya kupanua: jina/bei/bei ya kando zinabaki', c1.textVisible === true);

  /* Chevron inafunga tena */
  await p.locator('#chatContextBar .ch-ctx-toggle').first().click({ timeout: 4000 }).catch(() => {});
  await p.waitForTimeout(700);
  const c2 = await p.evaluate(`(${M.toString()})()`);
  ok('chevron inafunga tena hadi kadi + typing bar', c2.expanded === false && c2.anchorVisible === false && c2.thumbVisible === true);
  ok('hakuna page error', errs.length === 0, errs.slice(0, 1).join(''));
  await ctx.close();
}
await b.close();
console.log(`\n=== STICKY PRODUCT CARD: ${pass} pass / ${fail} fail ===`);
process.exit(fail ? 1 : 0);
