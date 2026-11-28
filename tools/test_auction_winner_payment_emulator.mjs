#!/usr/bin/env node
/* [MASTER L-05 2026-11-27] AUCTION WINNER PAYMENT JOURNEY — real exported handlers + Firestore/Auth emulator + rules.
 * Harness copied from test_module1_escrow_concurrency_emulator.mjs (PesaPal is a local stub; no real money).
 *   bids -> live auction cannot be bought -> finalize -> only the winner, only at the winning bid, may pay ->
 *   wallet payment -> server escrow hold -> auctionConfirmPayment (winner only, once) -> delivery -> release pays
 *   the seller exactly once -> books reconcile (tools/finance_reconcile.mjs) with no findings.
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 node tools/test_auction_winner_payment_emulator.mjs */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { generateKeyPairSync, createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST;
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!FS_HOST || !AUTH_HOST) {
  console.error('BLOCKED: FIRESTORE_EMULATOR_HOST na FIREBASE_AUTH_EMULATOR_HOST zinahitajika.\n' +
    '  Endesha: firebase emulators:exec --only firestore,auth --project demo-sokohai "node tools/test_module1_escrow_concurrency_emulator.mjs"');
  process.exit(2);
}
/* [PHASE K 2026-11-10 T14] Heshimu project ya emulator (battery: demo-sokohai-g1); fallback ni ya awali. */
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-sokohai';
process.env.GCLOUD_PROJECT = PROJECT;
process.env.GOOGLE_CLOUD_PROJECT = PROJECT;
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: PROJECT, storageBucket: PROJECT + '.appspot.com' });
process.env.PESAPAL_CONSUMER_KEY = 'test-key';
process.env.PESAPAL_CONSUMER_SECRET = 'test-secret';
process.env.PESAPAL_BASE_URL = 'https://pesapal.stub/v3';
process.env.ADMIN_EMAILS = 'admin@sokohai.test';

/* ---------- PesaPal stub (mtandao tu) ---------- */
const realFetch = globalThis.fetch;
const PP = new Map(); // trackingId -> { amount, status_code, merchant_reference }
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (u.startsWith('https://pesapal.stub/')) {
    const json = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.includes('/api/Auth/RequestToken')) return json({ token: 'stub-token', expiryDate: new Date(Date.now() + 3e5).toISOString(), status: '200' });
    if (u.includes('/GetTransactionStatus')) {
      const id = new URL(u).searchParams.get('orderTrackingId');
      const t = PP.get(id);
      if (!t) return json({ status_code: 0, payment_status_description: 'INVALID', order_tracking_id: id, amount: 0, currency: 'TZS', status: '200' });
      return json({ status_code: t.status_code ?? 1, payment_status_description: (t.status_code ?? 1) === 1 ? 'Completed' : 'Failed',
        order_tracking_id: id, merchant_reference: t.merchant_reference || '', amount: t.amount, currency: 'TZS', status: '200' });
    }
    return json({ error: { message: 'stub: haijulikani' } });
  }
  return realFetch(url, opts);
};

const require = createRequire(path.join(ROOT, 'functions', 'index.js'));
const fns = require(path.join(ROOT, 'functions', 'index.js'));
const admin = require('firebase-admin');
const db = admin.firestore();

/* ---------- harness ---------- */
const results = [];
let group = '';
async function test(name, fn) {
  try { await fn(); results.push({ group, name, ok: true }); console.log('  PASS ' + name); }
  catch (e) { results.push({ group, name, ok: false, err: e && e.message }); console.log('  FAIL ' + name + '\n       ' + (e && e.stack || e).toString().split('\n').slice(0, 3).join('\n       ')); }
}
function assert(c, msg) { if (!c) throw new Error('assert: ' + msg); }
function eq(a, b, msg) { if (a !== b) throw new Error('assert: ' + msg + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')'); }

const tok = (uid, extra) => ({ uid, token: Object.assign({ uid, email: uid + '@u.test', email_verified: true }, extra || {}) });
const ADMIN = { uid: 'admin1', token: { uid: 'admin1', email: 'admin@sokohai.test', email_verified: true } };
async function call(name, auth, data) {
  try {
    const r = await fns[name].run({ data: data || {}, auth: typeof auth === 'string' ? tok(auth) : auth, rawRequest: { headers: {} }, acceptsStreaming: false });
    return { ok: true, data: r };
  } catch (e) { return { ok: false, code: e && e.code, message: e && e.message }; }
}
function denied(r, codes, msg) {
  assert(!r.ok, msg + ' — ilitarajiwa kukataliwa, imekubaliwa: ' + JSON.stringify(r.data));
  if (codes) assert(codes.includes(r.code), msg + ' — code ' + r.code + ' (' + r.message + ')');
}
async function wipe() {
  const r = await realFetch(`http://${FS_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  assert(r.ok, 'wipe emulator');
  PP.clear();
}
const bal = async (uid) => Number(((await db.doc('users/' + uid).get()).data() || {}).walletBalance || 0);
const user = (uid, extra) => db.doc('users/' + uid).set(Object.assign({ uid, fullName: uid, walletBalance: 0 }, extra || {}));
// [REMEDIATION R2] transporters in these fixtures are admin-approved agents
// (deliveryAccept now requires users.isApprovedAgent + agentApprovedBy).
const AGENT = { isApprovedAgent: true, agentApprovedBy: 'admin_test' };
const isTransporterFixture = (u) => /^driver/.test(u) || u === 'eve';
const seedUsers = async (list) => { for (const u of list) await user(u, isTransporterFixture(u) ? AGENT : null); };
const hoursAgo = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const exists = async (p) => (await db.doc(p).get()).exists;
// Malipo ya PesaPal yaliyoanzishwa na `uid` kupitia pesapalCheckout (rekodi ya server)
async function ppPaid(trackingId, amount, uid, merchantRef) {
  const mref = merchantRef || ('M_' + trackingId);
  PP.set(trackingId, { amount, status_code: 1, merchant_reference: mref });
  if (uid) await db.doc('escrow_holds/ppinit_' + mref).set({ kind: 'pesapal_init', uid, amount, merchantReference: mref });
  return mref;
}

/* ---------- Firestore REST (rules, kama kivinjari) ---------- */
async function idToken(uid) {
  const r = await realFetch(`http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: uid + '@rules.test', password: 'secret123', returnSecureToken: true })
  });
  const j = await r.json();
  assert(j.idToken, 'auth emulator signUp: ' + JSON.stringify(j).slice(0, 200));
  return { token: j.idToken, uid: j.localId };
}
function enc(v) {
  if (v === null) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
}
const DOCS = `http://${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;
async function restCreate(tk, col, id, data) {
  const r = await realFetch(`${DOCS}/${col}?documentId=${id}`, { method: 'POST', headers: { authorization: 'Bearer ' + tk, 'content-type': 'application/json' }, body: JSON.stringify({ fields: enc(data).mapValue.fields }) });
  return r.status;
}
async function restPatch(tk, docPath, data) {
  const mask = Object.keys(data).map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
  const r = await realFetch(`${DOCS}/${docPath}?${mask}&currentDocument.exists=true`, { method: 'PATCH', headers: { authorization: 'Bearer ' + tk, 'content-type': 'application/json' }, body: JSON.stringify({ fields: enc(data).mapValue.fields }) });
  return r.status;
}
async function restDelete(tk, docPath) {
  const r = await realFetch(`${DOCS}/${docPath}`, { method: 'DELETE', headers: { authorization: 'Bearer ' + tk } });
  return r.status;
}
async function loadRules() {
  const rules = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
  const r = await realFetch(`http://${FS_HOST}/emulator/v1/projects/${PROJECT}:securityRules`, {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: rules }] } })
  });
  assert(r.ok, 'rules load: ' + r.status + ' ' + (await r.text()).slice(0, 300));
}

/* ---------- Phase 2 helpers ---------- */
const H = (s) => createHash('sha256').update(String(s)).digest('hex');
const later = (h) => new Date(Date.now() + h * 3600e3).toISOString();
const get = async (p) => (await db.doc(p).get()).data() || {};
// Oda iliyolipwa KWELI (PesaPal stub + hold ya server kupitia pesapalTransactionStatus).
async function paidOrder(id, amount, o) {
  o = o || {};
  const buyer = o.buyerId || 'buyer';
  await ppPaid('TX-' + id, amount, buyer);
  const od = Object.assign({ buyerId: buyer, sellerId: 'seller', amount, status: 'held', paymentRef: 'TX-' + id, itemId: 'item_' + id }, o);
  // [REPAIR 2026-10 H2] chanzo cha bei cha server: bidhaa halisi yenye bei = kiasi.
  if (!od.negotiationId && !od.pricedByServer) await db.doc('products/' + od.itemId).set({ title: 'Bidhaa ' + od.itemId, price: Number(od.amount || 0), stock: 5, userId: od.sellerId });
  await db.doc('orders/' + id).set(od);
  const st = await call('pesapalTransactionStatus', buyer, { orderTrackingId: 'TX-' + id });
  assert(st.ok, 'settle ' + id + ': ' + st.message);
  assert(await exists('escrow_holds/order_' + id), 'hold ya server ' + id);
}
// Safari ya oda ya bidhaa iliyoundwa na mnunuzi (kama 43-delivery-choice).
const newRide = (id, o) => db.doc('ride_requests/' + id).set(Object.assign({ customerId: 'buyer', status: 'searching', fare: 3000, price: 3000 }, o || {}));
// Mnyororo kamili wa custody wa server: accept → seller handover → pickup → transit.
async function custodyChain(rideId, driver, sellerUid) {
  const a = await call('deliveryAccept', driver, { rideId });
  assert(a.ok, 'accept: ' + a.message);
  const s = await call('deliveryConfirmCustody', sellerUid, { rideId, role: 'seller', token: a.data.token });
  assert(s.ok, 'seller handover: ' + s.message);
  const p = await call('deliveryConfirmCustody', driver, { rideId, role: 'transporter', token: a.data.token });
  assert(p.ok, 'pickup: ' + p.message);
  const t = await call('deliveryStartTransit', driver, { rideId });
  assert(t.ok, 'transit: ' + t.message);
  return a.data.token;
}
async function signUp(email) {
  const r = await realFetch(`http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'secret123', returnSecureToken: true })
  });
  const j = await r.json(); assert(j.idToken, 'signUp ' + email);
  return { token: j.idToken, uid: j.localId };
}
async function signIn(email) {
  const r = await realFetch(`http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'secret123', returnSecureToken: true })
  });
  const j = await r.json(); assert(j.idToken, 'signIn ' + email);
  return { token: j.idToken, uid: j.localId };
}
const autoRelease = (hoursAhead) => fns.sokopayAutoRelease.run({ scheduleTime: later(hoursAhead || 0) });

/* ============================================================ */
const ledgerFor = async (orderId) => {
  const s = await db.collection('wallet_ledger').get();
  return s.docs.filter((d) => JSON.stringify(d.data()).indexOf('"' + orderId + '"') !== -1 || d.id.indexOf(orderId) !== -1);
};
async function delivered(id, seller) {
  const code = await call('orderDeliveryCodeIssue', 'buyer', { orderId: id }); assert(code.ok, code.message);
  const ok = await call('orderConfirmDelivery', seller, { orderId: id, code: code.data.code }); assert(ok.ok, ok.message);
}

const { reconcile } = await import('./finance_reconcile.mjs');
const seedWallet = async (uid, amount) => {   // consistent books: balance == sum of the user's ledger rows
  await db.doc('users/' + uid).set({ uid, fullName: uid, walletBalance: amount }, { merge: true });
  await db.doc('wallet_ledger/seed_' + uid).set({ userId: uid, amountTSh: amount, type: 'test_seed', createdAt: new Date().toISOString() });
};
const aucOrder = (id, buyer, amount) => db.doc('orders/' + id).set({ buyerId: buyer, sellerId: 'seller', amount, status: 'payment_pending', paymentStatus: 'pending', commerceMode: 'auction',
  productId: 'AUC1', items: [{ productId: 'AUC1', id: 'AUC1', title: 'Saa ya Mkononi', price: amount, qty: 1, quantity: 1, sellerId: 'seller', commerceMode: 'auction' }], itemTitle: 'Saa ya Mkononi', date: new Date().toISOString() });
// a REAL client write through the security rules (emulator ID token with alg:none, as the auction suite does)
function b64(o) { return Buffer.from(JSON.stringify(o)).toString('base64url'); }
function jwt(uid) { const n = Math.floor(Date.now() / 1000); return b64({ alg: 'none' }) + '.' + b64({ iss: 'https://securetoken.google.com/' + PROJECT, aud: PROJECT, auth_time: n, user_id: uid, sub: uid, iat: n, exp: n + 3600, email: uid + '@u.test', email_verified: true, firebase: { sign_in_provider: 'password' } }) + '.'; }
async function clientCreate(uid, col, id, data) { const r = await realFetch(`http://${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents/${col}?documentId=${id}`, { method: 'POST', headers: { authorization: 'Bearer ' + jwt(uid), 'content-type': 'application/json' }, body: JSON.stringify({ fields: enc(data).mapValue.fields }) }); return r.status; }
async function deliveredBy(id, buyer, seller) {
  const code = await call('orderDeliveryCodeIssue', buyer, { orderId: id }); assert(code.ok, code.message);
  const ok = await call('orderConfirmDelivery', seller, { orderId: id, code: code.data.code }); assert(ok.ok, ok.message);
}
const notifFor = async (uid, type) => (await db.collection('notifications').where('userId', '==', uid).get()).docs.map((d) => d.data()).filter((n) => !type || n.type === type || (n.data && n.data.type === type));
async function main() {
  await loadRules();
  group = 'L-05 auction winner payment'; console.log('\n[' + group + ']');
  await wipe();
  await seedUsers(['seller']);
  for (const u of ['b1', 'b2', 'x1']) await seedWallet(u, 100000);
  await db.doc('users/seller').set({ isSeller: true, businessSetupComplete: true }, { merge: true });
  await db.doc('products/AUC1').set({ title: 'Saa ya Mkononi', price: 30000, stock: 1, userId: 'seller', publicationStatus: 'published', saleMode: 'auction',
    modeData: { mode: 'auction', endTime: Date.now() + 2 * 3600e3 } });

  await test('J1 bids: b1 32,000 then b2 35,000 -> b2 leads at 35,000', async () => {
    const r1 = await call('auctionPlaceBid', 'b1', { productId: 'AUC1', amount: 32000, clientBidId: 'j1a' }); assert(r1.ok, r1.message);
    const r2 = await call('auctionPlaceBid', 'b2', { productId: 'AUC1', amount: 35000, clientBidId: 'j1b' }); assert(r2.ok, r2.message);
    const m = (await get('products/AUC1')).modeData; eq(m.maxBidder, 'b2', 'leader'); eq(m.currentBid, 35000, 'current bid');
  });
  await test('J2 while the auction is live nobody can pay for it (no money moves)', async () => {
    await aucOrder('live_x1', 'x1', 35000);
    denied(await call('orderWalletPay', 'x1', { orderIds: ['live_x1'] }), ['failed-precondition'], 'pay during live auction');
    eq(await bal('x1'), 100000, 'x1 untouched');
    assert(!(await exists('escrow_holds/order_live_x1')), 'no hold');
  });
  await test('J3 finalize: winner b2 at 35,000 (idempotent)', async () => {
    await db.doc('products/AUC1').update({ 'modeData.endTime': Date.now() - 5000 });
    const f = await call('auctionFinalize', 'b1', { productId: 'AUC1' });
    assert(f.ok && f.data.winnerId === 'b2' && f.data.winnerBid === 35000, JSON.stringify(f));
    eq((await call('auctionFinalize', 'b2', { productId: 'AUC1' })).data.closed, false, 'second finalize no-op');
  });
  await test('J4 after the end: a stranger and the losing bidder cannot buy it; the winner cannot underpay', async () => {
    await aucOrder('x1_o', 'x1', 30000); await aucOrder('b1_o', 'b1', 32000); await aucOrder('b2_low', 'b2', 30000);
    denied(await call('orderWalletPay', 'x1', { orderIds: ['x1_o'] }), ['failed-precondition'], 'stranger');
    denied(await call('orderWalletPay', 'b1', { orderIds: ['b1_o'] }), ['failed-precondition'], 'loser');
    denied(await call('orderWalletPay', 'b2', { orderIds: ['b2_low'] }), ['failed-precondition'], 'winner underpays');
    eq(await bal('x1'), 100000, 'x1'); eq(await bal('b1'), 100000, 'b1'); eq(await bal('b2'), 100000, 'b2');
    denied(await call('auctionConfirmPayment', 'b2', { productId: 'AUC1' }), ['failed-precondition'], 'confirm before paying');
  });
  await test('J4b ATTACK: the winner creates an UNPAID order through the rules and calls auctionConfirmPayment -> refused, not marked paid', async () => {
    const st = await clientCreate('b2', 'orders', 'b2_unpaid', { buyerId: 'b2', sellerId: 'seller', amount: 35000, status: 'payment_pending', paymentStatus: 'pending', commerceMode: 'auction', productId: 'AUC1',
      items: [{ productId: 'AUC1', id: 'AUC1', title: 'Saa ya Mkononi', price: 35000, qty: 1, quantity: 1, sellerId: 'seller', commerceMode: 'auction' }], itemTitle: 'Saa ya Mkononi', date: new Date().toISOString() });
    eq(st, 200, 'the rules let a buyer create a payable (unpaid) order — expected, payment happens later');
    const c = await call('auctionConfirmPayment', 'b2', { productId: 'AUC1' });
    denied(c, ['failed-precondition'], 'unpaid order accepted as payment proof');
    const m = (await get('products/AUC1')).modeData; assert(m.winnerPaid !== true, 'winnerPaid must stay false');
    eq((await notifFor('seller', 'auction_winner_paid')).length, 0, 'no false "winner paid" notice to the seller');
    eq(await bal('b2'), 100000, 'b2 paid nothing');
  });
  await test('J5 winner pays 35,000 from the wallet -> server escrow hold, order verified, seller not paid yet', async () => {
    await aucOrder('b2_win', 'b2', 35000);
    const p = await call('orderWalletPay', 'b2', { orderIds: ['b2_win'], expectedTotal: 35000 }); assert(p.ok, p.message);
    eq(await bal('b2'), 65000, 'b2 debited exactly the winning bid');
    eq(await bal('seller'), 0, 'seller not paid before delivery');
    const o = await get('orders/b2_win'); assert(o.paymentVerified === true, 'order verified ' + JSON.stringify({ s: o.status, v: o.paymentVerified }));
    assert(await exists('escrow_holds/order_b2_win'), 'escrow hold');
  });
  await test('J6 auctionConfirmPayment: loser refused; winner marks paid once; seller notified', async () => {
    denied(await call('auctionConfirmPayment', 'b1', { productId: 'AUC1' }), ['permission-denied'], 'loser confirm');
    const c = await call('auctionConfirmPayment', 'b2', { productId: 'AUC1' }); assert(c.ok && c.data.orderId === 'b2_win', JSON.stringify(c));
    const m = (await get('products/AUC1')).modeData; eq(m.winnerPaid, true, 'winnerPaid'); eq(m.paidOrderId, 'b2_win', 'paid order');
    const again = await call('auctionConfirmPayment', 'b2', { productId: 'AUC1' }); assert(again.ok && again.data.already === true, JSON.stringify(again));
    assert((await notifFor('seller', 'auction_winner_paid')).length === 1, 'exactly one seller notice');
  });
  await test('J7 delivery + buyer release pays the seller exactly the winning bid, once (parallel releases)', async () => {
    await deliveredBy('b2_win', 'b2', 'seller');
    const rs = await Promise.all([1, 2, 3].map(() => call('escrowRelease', 'b2', { orderId: 'b2_win' })));
    assert(rs.some((r) => r.ok), JSON.stringify(rs.map((r) => r.message)));
    const commissionOn = !!(((await get('system/config')).fees || {}).commissionEnabled);
    eq(await bal('seller'), commissionOn ? 33250 : 35000, 'seller paid once');
    assert(await exists('wallet_ledger/order_b2_win_released'), 'release marker');
  });
  await test('J8 the books reconcile: no findings after the whole journey (read-only checker)', async () => {
    const r = await reconcile(db, { stuckMinutes: 60 });
    eq(r.findings.length, 0, JSON.stringify(r.findings.slice(0, 5)));
  });
  const pass = results.filter((r) => r.ok).length, fail = results.length - pass;
  console.log(`\nAUCTION WINNER PAYMENT JOURNEY: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error('FATAL', e); process.exit(1); });
