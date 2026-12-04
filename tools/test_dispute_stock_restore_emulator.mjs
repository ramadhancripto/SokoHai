#!/usr/bin/env node
/* [D-07 2026-11] adminResolveDispute restores physical stock — emulator only.
 * Contract:
 *   - valid physical-order refund (COMMITTED reservation) RESTOCKS exactly the
 *     reserved quantity, once; repeated resolution never double-restores
 *   - ACTIVE reservation is RELEASED (reserved back to 0), stock untouched
 *   - digital / non-stock orders get NO artificial stock
 *   - orders with NO server reservation never touch stock (client items ignored)
 *   - release_seller outcome never restocks (goods stay with the seller)
 *   - an already-RELEASED reservation is skipped idempotently
 *   - money semantics (wallet exactly-once) stay green — see also
 *     test_dispute_refund_lifecycle.mjs
 * Run: FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
 *      GCLOUD_PROJECT=demo-sokohai node tools/test_dispute_stock_restore_emulator.mjs
 * Never contacts production. */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  console.error('BLOCKED: emulators zinahitajika.'); process.exit(2);
}
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-sokohai';
if (!PROJECT.startsWith('demo-')) { console.error('BLOCKED: project lazima ianze na demo-.'); process.exit(2); }
process.env.GCLOUD_PROJECT = PROJECT;
process.env.GOOGLE_CLOUD_PROJECT = PROJECT;
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: PROJECT, storageBucket: PROJECT + '.appspot.com' });
const require = createRequire(path.join(ROOT, 'functions', 'index.js'));
const fns = require(path.join(ROOT, 'functions', 'index.js'));
const admin = require('firebase-admin');
const db = admin.firestore();

let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('  PASS ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + ': ' + (e && e.message)); } }
const eq = (a, b, m) => { if (a !== b) throw new Error(m + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')'); };
const ok = (c, m) => { if (!c) throw new Error(m); };
async function call(name, uid, data, extra) {
  try { return { ok: true, data: await fns[name].run({ data: data || {}, auth: uid ? { uid, token: Object.assign({ uid, email: uid + '@u.test', email_verified: true }, extra || {}) } : undefined, rawRequest: { headers: {} }, acceptsStreaming: false }) }; }
  catch (e) { return { ok: false, code: e && e.code, message: e && e.message }; }
}
const ADM = { admin: true };
const AMT = 20000;
let seq = 0;

async function seedCase(opts) {
  const n = ++seq;
  const O = 'dsr' + n, B = 'dsrBuyer' + n, S = 'dsrSeller' + n, P = 'dsrPrd' + n;
  await db.doc('users/' + B).set({ uid: B, walletBalance: 0 });
  await db.doc('users/' + S).set({ uid: S, walletBalance: 0 });
  // reservedStock is the CANONICAL field (stockOf/applyDelta read it).
  const product = { userId: S, title: 'Bidhaa ' + n, price: AMT, stock: opts.stock, reservedStock: opts.reserved };
  await db.doc('products/' + P).set(product);
  const order = Object.assign({
    buyerId: B, sellerId: S, amount: AMT, status: 'held', paymentStatus: 'paid',
    paymentMethod: 'wallet', productId: P, quantity: 2, createdAt: new Date().toISOString()
  }, opts.order || {});
  if (opts.reservationId) order.reservationId = opts.reservationId;
  await db.doc('orders/' + O).set(order);
  await db.doc('escrow_holds/order_' + O).set({
    kind: 'escrow_hold', target: 'order', targetId: O, amount: AMT,
    payerUid: B, payeeUid: S, method: 'wallet', released: false, verifiedAt: new Date().toISOString()
  });
  if (opts.reservation) {
    await db.doc('inventory_reservations/' + opts.reservationId).set(Object.assign({
      reservationId: opts.reservationId, orderId: O, attempt: 0, buyerId: B, sellerId: S,
      lines: [{ productId: P, quantity: 2, variantId: null, unitId: null }],
      ttlMinutes: 15, expiresAt: '2099-01-01T00:00:00.000Z', createdAt: new Date().toISOString(), source: 'test'
    }, opts.reservation));
  }
  return { O, B, S, P };
}
const bal = async u => Number(((await db.doc('users/' + u).get()).data() || {}).walletBalance || 0);
const stockOf = async p => { const d = (await db.doc('products/' + p).get()).data() || {}; return { stock: d.stock, reserved: d.reservedStock }; };
const orderOf = async o => (await db.doc('orders/' + o).get()).data() || {};
async function openDispute(B, O) {
  const r = await call('disputeOpen', B, { orderId: O, reason: 'Bidhaa haifai, nahitaji marejesho kamili' });
  ok(r.ok, 'disputeOpen: ' + JSON.stringify(r));
}
async function resolve(adminUid, O, outcome) {
  return call('adminResolveDispute', adminUid, { orderId: O, outcome, reason: 'Uamuzi wa mgogoro: bidhaa imefunguliwa na hakirudi' }, ADM);
}

console.log('\n[D-07] dispute refund stock restore');
await test('COMMITTED physical refund RESTOCKS exactly once (repeat is a no-op)', async () => {
  const { O, B, S, P } = await seedCase({ stock: 8, reserved: 0, reservationId: 'dsrRes1', reservation: { status: 'COMMITTED', committedAt: '2026-11-01T00:00:00.000Z', endedBy: 'payment' }, order: { stockCommitted: true, stockCommittedAt: '2026-11-01T00:00:00.000Z' } });
  await openDispute(B, O);
  const r = await resolve('dsrAdmin', O, 'refund_buyer');
  ok(r.ok, JSON.stringify(r));
  eq(r.data.stockAction, 'RESTOCKED', 'stockAction');
  const s = await stockOf(P);
  eq(s.stock, 10, 'stock restored 8+2');
  eq(s.reserved, 0, 'reserved untouched');
  const res = (await db.doc('inventory_reservations/dsrRes1').get()).data();
  eq(res.status, 'COMMITTED', 'reservation stays terminal COMMITTED');
  eq(res.disputeRefundedAt != null, true, 'reservation stamped');
  const moves = await db.collection('inventory_movements').where('orderId', '==', O).where('type', '==', 'ONLINE_REFUND').get();
  eq(moves.size, 1, 'exactly one ONLINE_REFUND movement');
  const o = await orderOf(O);
  eq(o.stockRestoredAction, 'RESTOCKED', 'order marker');
  ok(o.stockRestoredAt, 'marker time');
  eq(await bal(B), AMT, 'buyer refunded');
  eq(await bal(S), 0, 'seller nothing');
  // repeat — any outcome — must not touch stock or money again
  const r2 = await resolve('dsrAdmin', O, 'refund_buyer');
  ok(r2.ok && r2.data.already === true, JSON.stringify(r2));
  eq((await stockOf(P)).stock, 10, 'stock still 10 after repeat');
  eq(await bal(B), AMT, 'buyer balance unchanged');
  const moves2 = await db.collection('inventory_movements').where('orderId', '==', O).where('type', '==', 'ONLINE_REFUND').get();
  eq(moves2.size, 1, 'still one movement');
});
await test('ACTIVE reservation is RELEASED (reserved->0), stock untouched', async () => {
  const { O, B, P } = await seedCase({ stock: 10, reserved: 2, reservationId: 'dsrRes2', reservation: { status: 'ACTIVE', expiresAt: '2099-01-01T00:00:00.000Z' } });
  await openDispute(B, O);
  const r = await resolve('dsrAdmin', O, 'refund_buyer');
  ok(r.ok, JSON.stringify(r));
  eq(r.data.stockAction, 'RELEASED', 'stockAction');
  const s = await stockOf(P);
  eq(s.stock, 10, 'stock untouched (never committed)');
  eq(s.reserved, 0, 'reservation released');
  const res = (await db.doc('inventory_reservations/dsrRes2').get()).data();
  eq(res.status, 'RELEASED', 'reservation RELEASED');
  eq((await orderOf(O)).stockRestoredAction, 'RELEASED', 'order marker');
});
await test('digital (non-stock) order gets NO artificial stock', async () => {
  const { O, B } = await seedCase({ stock: 5, reserved: 0, order: { commerceType: 'service', productId: null, quantity: null } });
  await openDispute(B, O);
  const r = await resolve('dsrAdmin', O, 'refund_buyer');
  ok(r.ok, JSON.stringify(r));
  eq(r.data.stockAction, 'SKIPPED_NON_STOCK_COMMERCE_TYPE', 'stockAction');
  eq((await orderOf(O)).stockRestoredAction, 'SKIPPED_NON_STOCK_COMMERCE_TYPE', 'marker');
  eq(await bal(B), AMT, 'money still refunded');
});
await test('order WITHOUT server reservation never touches stock', async () => {
  const { O, B, P } = await seedCase({ stock: 7, reserved: 0 }); // physical, but no reservationId
  await openDispute(B, O);
  const r = await resolve('dsrAdmin', O, 'refund_buyer');
  ok(r.ok, JSON.stringify(r));
  eq(r.data.stockAction, 'SKIPPED_NO_RESERVATION', 'stockAction');
  const s = await stockOf(P);
  eq(s.stock, 7, 'stock unchanged');
  eq(s.reserved, 0, 'reserved unchanged');
  eq((await orderOf(O)).stockRestoredAction, 'SKIPPED_NO_RESERVATION', 'marker');
});
await test('release_seller outcome never restocks', async () => {
  const { O, B, S, P } = await seedCase({ stock: 8, reserved: 0, reservationId: 'dsrRes5', reservation: { status: 'COMMITTED', committedAt: '2026-11-01T00:00:00.000Z' }, order: { stockCommitted: true } });
  await openDispute(B, O);
  const r = await resolve('dsrAdmin', O, 'release_seller');
  ok(r.ok, JSON.stringify(r));
  eq(r.data.stockAction, 'SKIPPED_OUTCOME', 'no stock action for release_seller (goods stay with seller)');
  eq((await stockOf(P)).stock, 8, 'stock unchanged');
  eq((await orderOf(O)).stockRestoredAt, undefined, 'no marker for release_seller');
  eq(await bal(S), AMT, 'seller paid');
  eq(await bal(B), 0, 'buyer nothing');
});
await test('already-RELEASED reservation is skipped idempotently', async () => {
  const { O, B, P } = await seedCase({ stock: 10, reserved: 0, reservationId: 'dsrRes6', reservation: { status: 'RELEASED', endedAt: '2026-11-01T00:00:00.000Z', endedBy: 'order_cancelled' } });
  await openDispute(B, O);
  const r = await resolve('dsrAdmin', O, 'refund_buyer');
  ok(r.ok, JSON.stringify(r));
  eq(r.data.stockAction, 'SKIPPED_RELEASED', 'stockAction');
  const s = await stockOf(P);
  eq(s.stock, 10, 'stock unchanged');
  eq(s.reserved, 0, 'reserved unchanged');
});
await test('non-admin still cannot resolve (money path untouched)', async () => {
  const { O, B, S } = await seedCase({ stock: 4, reserved: 0 });
  await openDispute(B, O);
  const r = await call('adminResolveDispute', S, { orderId: O, outcome: 'release_seller', reason: 'nijilipe mimi bila ruhusa yoyote' });
  eq(r.code, 'permission-denied', 'seller denied');
  eq(await bal(B), 0, 'no money moved');
});

console.log(`\nDISPUTE STOCK RESTORE (D-07): ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
