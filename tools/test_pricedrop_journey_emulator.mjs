#!/usr/bin/env node
/* [MASTER L-06 2026-11-27] PRICE DROP (Bei Kushuka) JOURNEY — same harness as the auction winner journey.
 *   a buyer watches the offer -> the server price drops on schedule -> ONE notice per real drop (sweep) ->
 *   paying below the server price is refused -> over the per-buyer limit is refused -> paying the current price
 *   works (escrow hold) -> after the offer stops nobody can buy at the old price -> delivery + release pays the
 *   seller once -> books reconcile. Real exported handlers, emulator rules for the client writes.
 * (Original header follows for the shared harness.)
 * [L-05 base] AUCTION WINNER PAYMENT JOURNEY — real exported handlers + Firestore/Auth emulator + rules.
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
const pdOrder = (id, buyer, amount, qty) => db.doc('orders/' + id).set({ buyerId: buyer, sellerId: 'seller', amount, status: 'payment_pending', paymentStatus: 'pending', commerceMode: 'price_drop',
  productId: 'PD1', items: [{ productId: 'PD1', id: 'PD1', title: 'Pasi ya Umeme', price: Math.round(amount / (qty || 1)), qty: qty || 1, quantity: qty || 1, sellerId: 'seller', commerceMode: 'price_drop' }], itemTitle: 'Pasi ya Umeme', date: new Date().toISOString() });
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
  group = 'L-06 price drop'; console.log('\n[' + group + ']');
  await wipe();
  await seedUsers(['seller']);
  for (const u of ['w1', 'w2']) await seedWallet(u, 100000);
  const cm = fns.commerceModesSweep ? require(path.join(ROOT, 'functions', 'commerce-modes.js'))._testing : null;
  assert(cm && cm.sweepPriceDrops, 'sweepPriceDrops exported for tests');
  const start = Date.now() - 185 * 1000;   // 3 drops of 1,000 so far (interval 60 s): 10,000 -> 7,000
  await db.doc('products/PD1').set({ title: 'Pasi ya Umeme', price: 10000, stock: 10, userId: 'seller', publicationStatus: 'published', saleMode: 'price_drop',
    modeData: { mode: 'price_drop', dropAmount: 1000, intervalMs: 60000, minPrice: 6000, startTime: start, endTime: Date.now() + 3600e3, maxPerBuyer: 2 } });

  await test('P1 a buyer watches the offer (own watch only, through the rules)', async () => {
    eq(await clientCreate('w1', 'productWatches', 'w1_PD1', { userId: 'w1', productId: 'PD1', sellerId: 'seller', createdAt: new Date().toISOString() }), 200, 'own watch');
    eq(await clientCreate('w2', 'productWatches', 'w2_fake', { userId: 'w1', productId: 'PD1', sellerId: 'seller', createdAt: new Date().toISOString() }), 403, 'watch for someone else refused');
  });
  await test('P2 the sweep sends ONE notice for the real drop; a second sweep at the same price sends none', async () => {
    const a = await cm.sweepPriceDrops(Date.now()); eq(a.notified, 1, 'one watcher notified');
    const b = await cm.sweepPriceDrops(Date.now()); eq(b.notified, 0, 'no duplicate');
    const n = await notifFor('w1', 'price_drop'); eq(n.length, 1, 'w1 has one notice');
  });
  await test('P3 paying below the server price (6,000 < 7,000) is refused; no money moves', async () => {
    await pdOrder('low', 'w1', 6000);
    denied(await call('orderWalletPay', 'w1', { orderIds: ['low'] }), ['failed-precondition'], 'underpay');
    eq(await bal('w1'), 100000, 'w1 untouched');
  });
  await test('P4 more than the per-buyer limit (3 > 2) is refused', async () => {
    await pdOrder('over', 'w1', 21000, 3);
    denied(await call('orderWalletPay', 'w1', { orderIds: ['over'] }), ['failed-precondition'], 'over limit');
    eq(await bal('w1'), 100000, 'w1 untouched');
  });
  await test('P5 paying the current price works: 2 x 7,000 -> escrow hold, buyer debited 14,000', async () => {
    await pdOrder('ok1', 'w1', 14000, 2);
    const p = await call('orderWalletPay', 'w1', { orderIds: ['ok1'], expectedTotal: 14000 }); assert(p.ok, p.message);
    eq(await bal('w1'), 86000, 'w1 debited'); eq(await bal('seller'), 0, 'seller not paid yet');
    assert(await exists('escrow_holds/order_ok1'), 'hold');
  });
  await test('P6 after the seller stops the offer the drop price cannot be bought any more', async () => {
    await db.doc('products/PD1').update({ 'modeData.stopped': true });
    await pdOrder('late', 'w2', 7000);
    denied(await call('orderWalletPay', 'w2', { orderIds: ['late'] }), ['failed-precondition'], 'stopped offer');
    eq(await bal('w2'), 100000, 'w2 untouched');
  });
  await test('P7 delivery + buyer release pays the seller once (parallel releases)', async () => {
    await deliveredBy('ok1', 'w1', 'seller');
    const rs = await Promise.all([1, 2, 3].map(() => call('escrowRelease', 'w1', { orderId: 'ok1' })));
    assert(rs.some((r) => r.ok), JSON.stringify(rs.map((r) => r.message)));
    const commissionOn = !!(((await get('system/config')).fees || {}).commissionEnabled);
    eq(await bal('seller'), commissionOn ? 13300 : 14000, 'seller paid once');
  });
  await test('P8 the books reconcile with no findings', async () => {
    const r = await reconcile(db, { stuckMinutes: 60 }); eq(r.findings.length, 0, JSON.stringify(r.findings.slice(0, 5)));
  });
  const pass = results.filter((r) => r.ok).length, fail = results.length - pass;
  console.log(`\nPRICE DROP JOURNEY: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error('FATAL', e); process.exit(1); });
