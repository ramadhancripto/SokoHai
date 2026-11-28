#!/usr/bin/env node
/* [MASTER M1 2026-11-27] tools/finance_reconcile.mjs on the emulator.
 * 1. Real money flows through the REAL callables (PesaPal-paid order + release, wallet-paid order, dispute refund)
 *    -> the reconciliation is CLEAN.
 * 2. Each kind of inconsistency is injected directly (as a bug or a tampered document would) -> detected with the
 *    right code.
 * 3. The reconciliation is read-only: every document is byte-identical before and after it runs.
 *   firebase emulators:exec --only firestore,auth --project demo-sokohai "node tools/test_finance_reconcile_emulator.mjs" */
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
    '  Endesha: firebase emulators:exec --only firestore,auth --project demo-sokohai "node tools/test_finance_reconcile_emulator.mjs"');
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

import { reconcile } from './finance_reconcile.mjs';
async function snapshotAll() {
  const out = {};
  for (const c of ['users', 'wallet_ledger', 'escrow_holds', 'orders']) { const s = await db.collection(c).get(); s.docs.forEach((d) => { out[c + '/' + d.id] = JSON.stringify(d.data()); }); }
  return out;
}
async function delivered(id, seller) {
  const code = await call('orderDeliveryCodeIssue', 'buyer', { orderId: id }); assert(code.ok, code.message);
  const ok = await call('orderConfirmDelivery', seller, { orderId: id, code: code.data.code }); assert(ok.ok, ok.message);
}
async function main() {
  await loadRules();
  group = 'reconciliation'; console.log('\n[' + group + ']');
  await wipe();
  await seedUsers(['buyer', 'sA', 'sB', 'sC']);
  // the buyer's wallet top-up recorded the way the server records deposits (balance + ledger row together)
  await db.doc('users/buyer').set({ walletBalance: 100000 }, { merge: true });
  await db.doc('wallet_ledger/pesapal_deposit_SEED1').set({ userId: 'buyer', callerUid: 'buyer', amountTSh: 100000, type: 'deposit', createdAt: new Date().toISOString() });

  await test('F1 real flows (PesaPal paid + release, wallet paid + release, dispute refund) reconcile CLEAN', async () => {
    await paidOrder('r1', 5000, { sellerId: 'sA' });
    assert((await call('escrowRelease', 'buyer', { orderId: 'r1' })).ok, 'release r1');
    await db.doc('products/item_r2').set({ title: 'Bidhaa r2', price: 7000, stock: 5, userId: 'sB' });
    await db.doc('orders/r2').set({ buyerId: 'buyer', sellerId: 'sB', amount: 7000, status: 'payment_pending', itemId: 'item_r2' });
    const wp = await call('orderWalletPay', 'buyer', { orderIds: ['r2'], expectedTotal: 7000 }); assert(wp.ok, 'wallet pay ' + wp.message);
    assert((await call('escrowRelease', 'buyer', { orderId: 'r2' })).ok, 'release r2');
    await paidOrder('r3', 4000, { sellerId: 'sC' });
    await delivered('r3', 'sC');
    assert((await call('disputeOpen', 'buyer', { orderId: 'r3', reason: 'Bidhaa imefika ikiwa mbovu kabisa' })).ok, 'dispute');
    assert((await call('adminResolveDispute', ADMIN, { orderId: 'r3', outcome: 'refund_buyer', reason: 'Picha zinaonyesha bidhaa imevunjika' })).ok, 'refund');
    const res = await reconcile(db);
    eq(res.findings.length, 0, 'findings: ' + JSON.stringify(res.findings));
    assert(res.counts.ledgerRows >= 5 && res.counts.holds >= 3, 'flows really produced ledger rows and holds ' + JSON.stringify(res.counts));
  });

  await test('F2 the reconciliation is read-only (every document identical before and after)', async () => {
    const before = await snapshotAll(); await reconcile(db); const after = await snapshotAll();
    eq(JSON.stringify(after), JSON.stringify(before), 'documents changed');
  });

  const codes = async () => (await reconcile(db)).byCode;
  await test('F3 tampered balance -> BALANCE_MISMATCH', async () => {
    await db.doc('users/sA').update({ walletBalance: 9999 });
    const c = await codes(); assert(c.BALANCE_MISMATCH === 1, JSON.stringify(c));
    await db.doc('users/sA').update({ walletBalance: 5000 });
  });
  await test('F4 negative balance -> NEGATIVE_BALANCE (+ mismatch)', async () => {
    await db.doc('users/sC').update({ walletBalance: -10 });
    const c = await codes(); assert(c.NEGATIVE_BALANCE === 1, JSON.stringify(c));
    await db.doc('users/sC').update({ walletBalance: 0 });
  });
  await test('F5 hold marked released without the server release marker -> RELEASE_WITHOUT_MARKER', async () => {
    await db.doc('escrow_holds/order_x5').set({ kind: 'escrow_hold', amount: 100, released: true });
    try { const c = await codes(); assert(c.RELEASE_WITHOUT_MARKER === 1, JSON.stringify(c)); } finally { await db.doc('escrow_holds/order_x5').delete(); }
  });
  await test('F6 the same order released AND refunded -> RELEASE_AND_REFUND', async () => {
    await db.doc('wallet_ledger/refund_r1_buyer').set({ userId: 'buyer', amountTSh: 5000, type: 'refund' });
    const c = await codes(); assert(c.RELEASE_AND_REFUND === 1, JSON.stringify(c));
    await db.doc('wallet_ledger/refund_r1_buyer').delete();
  });
  await test('F7 paid order without an escrow hold -> PAID_WITHOUT_HOLD', async () => {
    await db.doc('orders/x7').set({ buyerId: 'buyer', sellerId: 'sA', amount: 100, status: 'held', paymentVerified: true });
    const c = await codes(); assert(c.PAID_WITHOUT_HOLD === 1, JSON.stringify(c));
    await db.doc('orders/x7').delete();
  });
  await test('F8 completed order with an unreleased hold -> COMPLETED_NOT_RELEASED', async () => {
    await db.doc('orders/x8').set({ buyerId: 'buyer', sellerId: 'sA', amount: 100, status: 'completed' });
    await db.doc('escrow_holds/order_x8').set({ kind: 'escrow_hold', amount: 100, released: false });
    const c = await codes(); assert(c.COMPLETED_NOT_RELEASED === 1, JSON.stringify(c));
    await db.doc('orders/x8').delete(); await db.doc('escrow_holds/order_x8').delete();
  });
  await test('F9 wallet payment stuck in "debited" -> WALLET_PAYMENT_STUCK; amount differing from its ledger -> WALLET_PAYMENT_AMOUNT', async () => {
    const old = new Date(Date.now() - 3 * 3600e3).toISOString();
    await db.doc('escrow_holds/wltpay_X9').set({ kind: 'wallet_payment', uid: 'buyer', amount: 300, state: 'debited', createdAt: old, updatedAt: old });
    await db.doc('wallet_ledger/wltpay_X9').set({ userId: 'nobody_x9', amountTSh: -200, type: 'purchase' });
    const c = await codes(); assert(c.WALLET_PAYMENT_STUCK === 1 && c.WALLET_PAYMENT_AMOUNT === 1, JSON.stringify(c));
    await db.doc('escrow_holds/wltpay_X9').delete(); await db.doc('wallet_ledger/wltpay_X9').delete();
  });
  await test('F10 after every injection is removed the books are CLEAN again', async () => {
    const res = await reconcile(db); eq(res.findings.length, 0, JSON.stringify(res.findings));
  });

  const passed = results.filter((r) => r.ok).length, failed = results.length - passed;
  console.log(`\nFINANCE RECONCILIATION (emulator): ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error('FATAL', e); process.exit(1); });
