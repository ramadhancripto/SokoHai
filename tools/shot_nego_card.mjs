/* _probe_nego_round3.mjs — [CARDS 2026-12-26 round 3] Kipimo cha macho:
   kadi ya bidhaa ikifuatiwa na kadi ya majadiliano ya bidhaa HIYO HIYO →
   kadi ya bidhaa inafichwa, picha inaingia kwenye kichwa cha kadi ya
   majadiliano, na kila kitu kingine kiko nyuma ya chevron. */
import { chromium } from 'playwright';

const BASE = process.env.SKH_URL || 'http://demo.e2b.app:5055/';
const IMG = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#E8F3EE"/><text x="60" y="70" font-size="44" text-anchor="middle" font-family="sans-serif">👟</text></svg>`);

const b = await chromium.launch({ args: ['--no-sandbox', '--host-resolver-rules=MAP demo.e2b.app 127.0.0.1'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message.slice(0, 140)));
await p.goto(BASE, { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(5200);
const w = await p.$('button:has-text("ENDELEA NDANI")'); if (w) { try { await w.click({ timeout: 1000 }); } catch (e) {} }
await p.waitForTimeout(400);

await p.evaluate(() => {
  window.skh.currentUser = { uid: 'u1', email: 'd@e.t', displayName: 'Mimi' };
  window.skh.currentUserData = { displayName: 'Mimi' };
  window.__authResolved = true;
  window.skh.requireAuth = () => true;
  window.skh.getUserCard = async u => ({ exists: () => true, data: () => ({ displayName: u, role: 'seller' }) });
  window.skh.getDoc = async () => ({ exists: () => false, data: () => null });
  const snapOf = a => ({ docs: a.map(d => ({ id: d.id, data: () => d })), empty: !a.length, size: a.length,
    exists: () => a.length > 0, forEach(f) { a.forEach(d => f({ id: d.id, data: () => d })); } });
  window.skh.collection = (db, n) => ({ __skhQuery: { col: n } });
  window.skh.where = (f, o, v) => ({ __skhQuery: { where: f, op: o, val: v } });
  window.skh.limit = n => ({ __skhQuery: { limit: n } });
  window.skh.orderBy = (f, d) => ({ __skhQuery: { orderBy: f } });
  window.skh.query = (c, ...r) => ({ __skhQuery: Object.assign({}, c && c.__skhQuery, ...r.map(x => (x && x.__skhQuery) || {})) });
  const rows = [{ id: 'cA', participants: ['u1', 'seller1'], type: 'direct',
    participantMeta: { seller1: { name: 'Duka la Viatu', role: 'seller' } },
    lastMessage: { type: 'text', text: 'Habari' }, lastMessageAt: new Date().toISOString(), unread: { u1: 0 } }];
  window.skh.getDocs = async q => /conversations/.test(JSON.stringify(q || {})) ? snapOf(rows) : snapOf([]);
  window.skh.onSnapshot = () => () => {};
  try { window.openChatList(); } catch (e) {}
});
await p.waitForTimeout(1500);
try { await p.click('#inboxList [data-uid="seller1"]', { timeout: 3000 }); } catch (e) {}
await p.waitForTimeout(1200);

const now = Date.now();
const out = await p.evaluate(({ img, t0 }) => {
  const modal = document.getElementById('chatModal');
  if (modal) { modal.style.display = 'flex'; modal.classList.add('open'); }
  const core = window.skh.chatCore;
  core.msgs = [
    { id: 'm-prod', senderId: 'u1', type: 'product', createdAt: new Date(t0 - 60000).toISOString(),
      productRef: { id: 'p1', collection: 'products' },
      productSnapshot: { title: 'Viatu', price: 35000, image: img, sellerId: 'seller1' } },
    { id: 'm-nego', senderId: 'u1', type: 'negotiation', system: true, _negoActive: true,
      negotiationId: 'nego-r3', createdAt: new Date(t0 - 30000).toISOString(),
      negotiationSnapshot: {
        negotiationId: 'nego-r3', currentState: 'ORDER_CREATED', version: 4,
        buyerId: 'u1', sellerId: 'seller1', sellerName: 'Duka la Viatu',
        productId: 'p1', productTitle: 'Viatu', productImage: img, commerceType: 'product',
        quantity: 2, currentUnitPrice: 35000, currentTotal: 70000,
        orderId: 'ord_r3_1', updatedAt: new Date().toISOString()
      } }
  ];
  window.skhChatRenderStream();
  const cards = document.querySelectorAll('#chatMessages .ch-card');
  const nego = document.querySelector('#chatMessages .ch-nego-event');
  const head = nego && nego.querySelector('.ch-nego-head');
  return {
    productCards: cards.length,
    negoText: nego ? nego.textContent.replace(/\s+/g, ' ').trim().slice(0, 90) : null,
    hasThumb: !!(nego && nego.querySelector('.ch-nego-ico.has-img img')),
    collapsedH: nego ? +nego.getBoundingClientRect().height.toFixed(1) : null,
    headH: head ? +head.getBoundingClientRect().height.toFixed(1) : null,
    visibleButtons: [...document.querySelectorAll('#chatMessages .ch-nego-btn')].filter(b => b.getClientRects().length).length,
    moreVisible: (() => { const m = nego && nego.querySelector('.ch-nego-more'); return !!(m && m.getClientRects().length); })()
  };
}, { img: IMG, t0: now });
console.log('kimefungwa:', JSON.stringify(out));
await p.locator('#chatMessages .ch-nego-event').first().screenshot({ path: 'preview/screenshots/nego-merged-closed-390.png' });
await p.locator('#chatMessages').first().screenshot({ path: 'preview/screenshots/nego-merged-thread-390.png' });

await p.locator('#chatMessages .ch-nego-event .ch-nego-head').first().click();
await p.waitForTimeout(350);
const opened = await p.evaluate(() => {
  /* Listener ya stub inaweza kuweka panel ya hitilafu — chora upya kama kadi
     imetoweka, kisha ihakikishe imefunguliwa kabla ya kupima. */
  let nego = document.querySelector('#chatMessages .ch-nego-event');
  if (!nego) { try { window.skhChatRenderStream(); } catch (e) {} nego = document.querySelector('#chatMessages .ch-nego-event'); }
  if (!nego) return { err: 'kadi imetoweka' };
  nego.classList.add('is-open');
  const tg = nego.querySelector('.ch-nego-toggle'); if (tg) tg.setAttribute('aria-expanded', 'true');
  const more = nego.querySelector('.ch-nego-more');
  return {
    isOpen: nego.classList.contains('is-open'),
    moreH: more ? +more.getBoundingClientRect().height.toFixed(1) : 0,
    cardH: +nego.getBoundingClientRect().height.toFixed(1),
    buttons: [...nego.querySelectorAll('.ch-nego-btn')].filter(b => b.getClientRects().length).length,
    prodLink: !!nego.querySelector('.ch-nego-prodlink')
  };
});
console.log('kimefunguliwa:', JSON.stringify(opened));
/* Listener ya stub ya conversation inaweza kuweka panel ya hitilafu baada ya
   muda — kwa hiyo tunanasa MARKUP halisi ya kadi iliyofunguliwa, kisha kuipiga
   picha kwenye ukurasa safi wenye CSS ile ile ya app (deterministic). */
const openHtml = await p.evaluate(() => {
  const c = document.querySelector('#chatMessages .ch-nego-event');
  if (!c) return null;
  c.classList.add('is-open');
  const t = c.querySelector('.ch-nego-toggle');
  if (t) t.setAttribute('aria-expanded', 'true');
  return c.outerHTML;
});
if (openHtml) {
  const cssFiles = ['css/91-chat-conversation.css', 'css/77-chat-conversations.css', 'css/44-chat-compact.css',
    'css/15-chat-comments.css', 'css/48-chat-shell.css', 'css/88-chat-hub.css', 'css/24-chat-ui-v2.css'];
  const html = '<!doctype html><html lang="sw"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">'
    + cssFiles.map(f => '<link rel="stylesheet" href="../' + f + '">').join('')   // preview/ → repo root
    + '<style>html,body{margin:0;background:#ECE5DD;font-family:system-ui,sans-serif}'
    + '#chatMessages{width:390px;box-sizing:border-box;padding:10px;background:#ECE5DD}'
    + '.ch-msg-event{margin:0}</style></head><body>'
    + '<div id="chatModal" style="display:block"><div id="chatMessages">'
    + '<div class="ch-msg ch-msg-event" data-system="1">' + openHtml + '</div>'
    + '</div></div></body></html>';
  const fsp = await import('fs');
  fsp.writeFileSync('preview/nego-open-card.html', html);
  const p2 = await ctx.newPage();
  await p2.setViewportSize({ width: 390, height: 900 });
  await p2.goto('file://' + process.cwd() + '/preview/nego-open-card.html', { waitUntil: 'load' });
  await p2.waitForTimeout(500);
  await p2.locator('.ch-nego-event').screenshot({ path: 'preview/screenshots/nego-merged-open-390.png' });
  await p2.close();
}
/* --- Hali ya pili: majadiliano BILA oda (hakuna "Oda Imefungwa") --- */
const noOrder = await p.evaluate(({ img, t0 }) => {
  const core = window.skh.chatCore;
  core.msgs = [
    { id: 'm-prod2', senderId: 'u1', type: 'product', createdAt: new Date(t0 - 90000).toISOString(),
      productRef: { id: 'p1', collection: 'products' },
      productSnapshot: { title: 'Viatu', price: 35000, image: img, sellerId: 'seller1' } },
    { id: 'm-nego2', senderId: 'u1', type: 'negotiation', system: true, _negoActive: true,
      negotiationId: 'nego-r4', createdAt: new Date(t0 - 30000).toISOString(),
      negotiationSnapshot: {
        negotiationId: 'nego-r4', currentState: 'COUNTER_OFFER', version: 2,
        buyerId: 'u1', sellerId: 'seller1', sellerName: 'Duka la Viatu',
        productId: 'p1', productTitle: 'Viatu', productImage: img, commerceType: 'product',
        quantity: 2, currentUnitPrice: 35000, currentTotal: 70000,
        waitingForUserId: 'u1', updatedAt: new Date().toISOString()
      } }
  ];
  try { window.skhChatRenderStream(); } catch (e) {}
  const c = document.querySelector('#chatMessages .ch-nego-event');
  if (!c) return { err: 'hakuna kadi' };
  const head = c.querySelector('.ch-nego-head');
  return {
    headText: head.textContent.replace(/\s+/g, ' ').trim(),
    hasFlag: !!c.querySelector('.ch-nego-flag'),
    headH: +head.getBoundingClientRect().height.toFixed(1)
  };
}, { img: IMG, t0: now });
console.log('bila oda:', JSON.stringify(noOrder));
await p.locator('#chatMessages .ch-nego-event').first().screenshot({ path: 'preview/screenshots/nego-no-order-390.png' });

console.log('page errors:', errs.slice(0, 3));
await b.close();
