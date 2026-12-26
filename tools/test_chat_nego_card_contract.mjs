/* =====================================================================
   test_chat_nego_card_contract.mjs — [CARDS 2026-12-26]

   Ombi la mmiliki: "hayo maelezo / details zilizofunguliwa za oda, hizo nazo
   zifichwe, kisha ndio ukipanua zinatokea ili UI iwe safi zaidi".

   Kadi ya majadiliano ("Oda Imefungwa · Viatu", renderNegotiationEvent):

     KINAONEKANA kwa default: kichwa (hali + bidhaa) + bango la zamu +
     vitufe vya hatua muhimu (Lipia / Kubali ...).

     KIMEFICHWA hadi chevron ibonyezwe: masharti (kiasi/bei/jumla), namba ya
     oda, tracker ya usafirishaji, vitendo vya oda, historia — vyote ndani ya
     `.ch-nego-more`.

   Sehemu A: mkataba wa source (haitegemei browser/server).
   Sehemu B: ukurasa HALISI (section inaendesha tu kama server inapatikana).
   ===================================================================== */
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
let pass = 0, fail = 0;
const ok = (n, c, ex) => {
  if (c) { pass++; console.log('  ✅ ' + n); }
  else { fail++; console.log('  ❌ ' + n + (ex ? '  → ' + ex : '')); }
};

const core = fs.readFileSync(path.join(ROOT, 'js/app/34-chat-core.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'css/91-chat-conversation.css'), 'utf8');

/* ---------------------------------------------------------------- A. source */
console.log('\n[source]');

const negoStart = core.indexOf('function renderNegotiationEvent(msg)');
ok('renderNegotiationEvent ipo', negoStart > -1);
const negoEnd = core.indexOf('function renderLocationCard', negoStart);
const nego = negoStart > -1 && negoEnd > negoStart ? core.slice(negoStart, negoEnd) : '';

ok('kadi ina `.ch-nego-more` (bloku ya maelezo)', /ch-nego-more/.test(nego));
ok('bloku ya maelezo inachapishwa kwa sharti (bango + vitufe + maelezo)',
  /if \(bannerHtml \|\| actHtml \|\| moreHtml\) \{\s*html \+= '<div class="ch-nego-more">'/.test(nego));
ok('bango la zamu NA vitufe vya hatua viko ndani ya maelezo (kadi imefungwa)',
  /if \(turnBanner\) bannerHtml \+=/.test(nego) && /if \(btns\) actHtml \+= btns;/.test(nego));
ok('picha ya bidhaa imeunganishwa kwenye kichwa (thumb, sio kadi ya pekee)',
  /var thumb = nego\.productImage/.test(nego) && /ch-nego-ico' \+ \(thumb \? ' has-img'/.test(nego));
ok('kiungo cha "Tazama Bidhaa" kiko ndani ya maelezo',
  /ch-nego-prodlink/.test(nego));
ok('mstari uliofungwa una BEI (kama kadi ya bidhaa)', /ch-nego-price/.test(nego) && /headPriceTxt/.test(nego));
ok('"Oda Imefungwa" ni HALI HALISI (orderCreated), sio lebo ya kadi',
  /var orderCreated = !!\(nego\.orderId/.test(nego) && /orderCreated \? '<span class="ch-nego-flag">'/.test(nego));
ok('hali kamili (label) imehamia kwenye maelezo, sio kwenye mstari uliofungwa',
  /ch-nego-staterow/.test(nego));
ok('beji ya hali haiko kwenye kichwa cha kadi kilichofungwa',
  !/<div class="ch-nego-head-t">[\s\S]{0,400}?ch-nego-state/.test(nego));
ok('masharti (terms) yanaenda kwenye maelezo',
  /moreHtml \+= '<div class="ch-nego-terms">/.test(nego));
ok('pill ya oda (Oda #...) inaenda kwenye maelezo',
  /moreHtml \+= '<div class="ch-nego-order/.test(nego));
ok('vitendo vya oda (Tazama Oda / Fuatilia) vinaenda kwenye maelezo',
  /if \(oActs\) moreHtml \+= oActs;/.test(nego));
ok('historia inaenda kwenye maelezo', /if \(hist\) moreHtml \+= hist;/.test(nego));

ok('kichwa kina chevron `.ch-nego-toggle` (aria-expanded=false kwa default)',
  /class="ch-nego-toggle" aria-expanded="false"/.test(nego));
ok('kichwa ni kitufe kinachoweza kubonyezwa (role=button + keydown Enter/Space)',
  /role="button"/.test(nego) && /event\.key===.{0,2}Enter/.test(nego));
ok('chevron inaita window.skhChatCardToggle',
  /onclick="event\.stopPropagation\(\);window\.skhChatCardToggle\(this\)"/.test(nego));

ok('skhChatCardToggle inafanya kazi kwa .ch-card NA .ch-nego-event',
  /closest\('\.ch-card, \.ch-nego-event'\)/.test(core), 'bado .ch-card pekee');

ok('CSS: `.ch-nego-more` imefichwa kwa default',
  /\.ch-nego-event \.ch-nego-more \{\s*display: none;/.test(css));
ok('CSS: `.is-open` inaonyesha maelezo',
  /\.ch-nego-event\.is-open \.ch-nego-more \{\s*display: flex;/.test(css));
ok('CSS: chevron inazunguka ikifunguliwa',
  /\.ch-nego-event\.is-open \.ch-nego-toggle::before \{ transform: rotate\(180deg\); \}/.test(css));

/* ------------------------------------------------------- B. ukurasa halisi */
const BASE = process.env.SKH_URL || 'http://demo.e2b.app:5055/';
let chromium;
try { ({ chromium } = await import('playwright')); } catch (e) {
  console.log('\n[browser] playwright haipatikani — sehemu B imerukwa: ' + e.message);
  console.log('\nNEGO CARD CONTRACT: ' + pass + '/' + (pass + fail) + ' passed (source only)');
  process.exit(fail ? 1 : 0);
}
const args = ['--no-sandbox'];
if (process.env.SKH_CHROME_ARGS_JSON) args.push(...JSON.parse(process.env.SKH_CHROME_ARGS_JSON));
else if (/demo\.e2b\.app/.test(BASE)) args.push('--host-resolver-rules=MAP demo.e2b.app 127.0.0.1');

const b = await chromium.launch({ args });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', e => errs.push(e.message.slice(0, 130)));
let reachable = true;
try { await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 25000 }); }
catch (e) { reachable = false; }
if (!reachable) {
  console.log('\n[browser] server haipatikani (' + BASE + ') — sehemu B imerukwa');
  await b.close();
  console.log('\nNEGO CARD CONTRACT: ' + pass + '/' + (pass + fail) + ' passed (source only)');
  process.exit(fail ? 1 : 0);
}

console.log('\n[browser 390]');
await p.waitForTimeout(5000);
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

const rendered = await p.evaluate(() => {
  const modal = document.getElementById('chatModal');
  if (modal) { modal.style.display = 'flex'; modal.classList.add('open'); }
  const core = window.skh && window.skh.chatCore;
  if (!core) return { err: 'no chatCore' };
  core.msgs = [{
    id: 'gate-nego-1', senderId: 'seller1', type: 'negotiation', _negoActive: true,
    negotiationId: 'nego-gate-1',
    negotiationSnapshot: {
      negotiationId: 'nego-gate-1', currentState: 'ORDER_CREATED', version: 3,
      buyerId: 'u1', sellerId: 'seller1', sellerName: 'Duka la Viatu',
      productId: 'p1', productTitle: 'Viatu', commerceType: 'product',
      quantity: 2, currentUnitPrice: 35000, currentTotal: 70000,
      orderId: 'ord_gate_1', updatedAt: new Date().toISOString()
    }
  }];
  if (typeof window.skhChatRenderStream === 'function') window.skhChatRenderStream();
  const card = document.querySelector('#chatMessages .ch-nego-event');
  if (!card) return { err: 'hakuna kadi' };
  const more = card.querySelector('.ch-nego-more');
  const pill = card.querySelector('.ch-nego-order');
  return {
    cardH: +card.getBoundingClientRect().height.toFixed(1),
    moreDisplay: more ? getComputedStyle(more).display : 'missing',
    moreVisible: !!(more && more.getClientRects().length),
    pillVisible: !!(pill && pill.getClientRects().length),
    toggle: !!card.querySelector('.ch-nego-toggle'),
    aria: (card.querySelector('.ch-nego-toggle') || {}).getAttribute
      ? card.querySelector('.ch-nego-toggle').getAttribute('aria-expanded') : null,
    hasHead: /ODA IMEFUNGWA/i.test(card.textContent),
    title: /Viatu/i.test(card.textContent)
  };
});

ok('kadi halisi imechorwa kutoka renderer (sio markup ya kuiga)',
  rendered && !rendered.err, rendered && rendered.err);
if (rendered && !rendered.err) {
  ok('kichwa kinaonekana (Oda Imefungwa + bidhaa)', rendered.hasHead && rendered.title, JSON.stringify(rendered));
  ok('chevron ipo kwenye kichwa', rendered.toggle === true);
  ok('maelezo yamefichwa kwa DEFAULT', rendered.moreDisplay === 'none' && rendered.moreVisible === false,
    rendered.moreDisplay);
  ok('namba ya oda (pill) haionekani kabla ya kupanua', rendered.pillVisible === false);
  ok('aria-expanded=false kwa default', rendered.aria === 'false', rendered.aria);

  const head0 = await p.evaluate(() => {
    const card = document.querySelector('#chatMessages .ch-nego-event');
    const head = card.querySelector('.ch-nego-head');
    const pr = card.querySelector('.ch-nego-price');
    const fl = card.querySelector('.ch-nego-flag');
    return {
      price: pr ? pr.textContent : null,
      priceVisible: !!(pr && pr.getClientRects().length > 0),
      flag: fl ? fl.textContent : null,
      flagVisible: !!(fl && fl.getClientRects().length > 0),
      headH: +head.getBoundingClientRect().height.toFixed(1),
      stateInHead: !!head.querySelector('.ch-nego-state')
    };
  });
  ok('bei inaonekana kwenye mstari uliofungwa (kama kadi ya bidhaa)',
    head0.priceVisible && /35,000/.test(head0.price || ''), JSON.stringify(head0));
  ok('"Oda Imefungwa" inaonekana kwa sababu oda ipo kweli',
    head0.flagVisible && /Oda Imefungwa/i.test(head0.flag || ''), String(head0.flag));
  ok('beji ya hali haiko kwenye kichwa (iko kwenye maelezo)', head0.stateInHead === false);
  ok('mstari uliofungwa ni mfupi (≤70px)', head0.headH <= 70, String(head0.headH));

  await p.locator('#chatMessages .ch-nego-event .ch-nego-head').first().click();
  await p.waitForTimeout(350);
  const opened = await p.evaluate(() => {
    const card = document.querySelector('#chatMessages .ch-nego-event');
    const more = card.querySelector('.ch-nego-more');
    const pill = card.querySelector('.ch-nego-order');
    return {
      isOpen: card.classList.contains('is-open'),
      moreVisible: !!(more && more.getClientRects().length),
      pillVisible: !!(pill && pill.getClientRects().length),
      aria: card.querySelector('.ch-nego-toggle').getAttribute('aria-expanded'),
      cardH: +card.getBoundingClientRect().height.toFixed(1),
      moreH: more ? +more.getBoundingClientRect().height.toFixed(1) : 0
    };
  });
  ok('kubonyeza kichwa kunapanua maelezo', opened.isOpen && opened.moreVisible, JSON.stringify(opened));
  ok('namba ya oda inaonekana baada ya kupanua', opened.pillVisible === true);
  ok('aria-expanded=true baada ya kupanua', opened.aria === 'true', opened.aria);
  ok('kadi inakua kwa maana (maelezo ≥ 80px)', opened.moreH >= 80, String(opened.moreH));

  await p.locator('#chatMessages .ch-nego-event .ch-nego-head').first().click();
  await p.waitForTimeout(300);
  const reclosed = await p.evaluate(() => {
    const card = document.querySelector('#chatMessages .ch-nego-event');
    const more = card.querySelector('.ch-nego-more');
    return { isOpen: card.classList.contains('is-open'),
      moreVisible: !!(more && more.getClientRects().length) };
  });
  ok('kubonyeza tena kunaficha maelezo', reclosed.isOpen === false && reclosed.moreVisible === false,
    JSON.stringify(reclosed));
}
/* --- Kadi isiyo na oda (bado majadiliano): HAKUNA "Oda Imefungwa" --- */
const noOrder = await p.evaluate(() => {
  const core = window.skh.chatCore;
  core.msgs = [{
    id: 'gate-nego-2', senderId: 'seller1', type: 'negotiation', _negoActive: true,
    negotiationId: 'nego-gate-2',
    negotiationSnapshot: {
      negotiationId: 'nego-gate-2', currentState: 'COUNTER_OFFER', version: 2,
      buyerId: 'u1', sellerId: 'seller1', sellerName: 'Duka la Viatu',
      productId: 'p1', productTitle: 'Viatu', commerceType: 'product',
      quantity: 2, currentUnitPrice: 35000, currentTotal: 70000,
      waitingForUserId: 'u1', updatedAt: new Date().toISOString()
    }
  }];
  try { window.skhChatRenderStream(); } catch (e) {}
  const card = document.querySelector('#chatMessages .ch-nego-event');
  if (!card) return { err: 'hakuna kadi' };
  const head = card.querySelector('.ch-nego-head');
  const pr = card.querySelector('.ch-nego-price');
  const more = card.querySelector('.ch-nego-more');
  return {
    text: (head.textContent || '').replace(/\s+/g, ' ').trim(),
    hasFlag: !!card.querySelector('.ch-nego-flag'),
    hasPrice: !!(pr && pr.getClientRects().length > 0),
    moreHidden: !(more && more.getClientRects().length),
    headH: +head.getBoundingClientRect().height.toFixed(1)
  };
});
ok('kadi isiyo na oda: HAKUNA "Oda Imefungwa"', !!noOrder && !/Oda Imefungwa/i.test(noOrder.text || ''),
  noOrder && noOrder.text);
ok('kadi isiyo na oda: picha/jina/bei bado vinaonekana', !!noOrder && noOrder.hasPrice === true && noOrder.hasFlag === false,
  JSON.stringify(noOrder));
ok('kadi isiyo na oda: maelezo bado yamefichwa', !!noOrder && noOrder.moreHidden === true, JSON.stringify(noOrder));

ok('hakuna page error', errs.length === 0, errs.slice(0, 2).join(' | '));

await b.close();
console.log('\nNEGO CARD CONTRACT: ' + pass + '/' + (pass + fail) + ' passed');
process.exit(fail ? 1 : 0);
