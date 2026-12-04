#!/usr/bin/env node
/* [OD-5 + OD-11 2026-11-28] Unified audit trail + server-side rate limits — REAL exported handlers (through the shared
 * errors.js wrapper every callable uses), REAL trigger handlers (fn.run(event)), Firestore/Auth emulator + rules.
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 node tools/test_audit_rate_limits_emulator.mjs
 * Never touches production. Rate limits are ENFORCED here (SKH_RATE_LIMITS must not be 'off'). */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FS = process.env.FIRESTORE_EMULATOR_HOST;
if (!FS || !process.env.FIREBASE_AUTH_EMULATOR_HOST) { console.error('BLOCKED: emulators required'); process.exit(2); }
delete process.env.SKH_RATE_LIMITS;
const PROJECT = 'demo-sokohai';
process.env.GCLOUD_PROJECT = PROJECT; process.env.GOOGLE_CLOUD_PROJECT = PROJECT; process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: PROJECT });
const require = createRequire(path.join(ROOT, 'functions', 'index.js'));
const fns = require(path.join(ROOT, 'functions', 'index.js'));
const trail = require(path.join(ROOT, 'functions', 'audit-trail.js'));
const admin = require('firebase-admin'); const db = admin.firestore();
let pass = 0, fail = 0;
async function test(n, f) { try { await f(); pass++; console.log('  PASS ' + n); } catch (e) { fail++; console.log('  FAIL ' + n + '\n       ' + (e && e.message)); } }
const assert = (c, m) => { if (!c) throw new Error('assert: ' + m); };
const eq = (a, b, m) => { if (a !== b) throw new Error('assert: ' + m + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')'); };
const tok = (uid, extra) => ({ uid, token: Object.assign({ uid, email: uid + '@u.test', email_verified: true }, extra || {}) });
async function call(name, auth, data) {
  try { return { ok: true, data: await fns[name].run({ data: data || {}, auth: typeof auth === 'string' ? tok(auth) : auth, rawRequest: { headers: {} }, acceptsStreaming: false }) }; }
  catch (e) { return { ok: false, code: e && e.code, message: e && e.message }; }
}
const T = Date.now().toString(36);
const events = async (filter) => (await db.collection('audit_events').get()).docs.map((d) => d.data()).filter(filter);
const DOC = `http://${FS}/v1/projects/${PROJECT}/databases/(default)/documents`;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (uid, claims) => { const n = Math.floor(Date.now() / 1000); return b64({ alg: 'none' }) + '.' + b64(Object.assign({ iss: 'https://securetoken.google.com/' + PROJECT, aud: PROJECT, auth_time: n, user_id: uid, sub: uid, iat: n, exp: n + 3600, email: uid + '@u.test', email_verified: true, firebase: { sign_in_provider: 'password' } }, claims || {})) + '.'; };
const rules = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
const lr = await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}:securityRules`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: rules }] } }) });
if (!lr.ok) { console.error('rules load failed'); process.exit(2); }
async function created(p, d, fn, params) { const ref = db.doc(p); await ref.set(d); await fn.run({ data: await ref.get(), params }); }
async function written(p, patch, fn, params, upd) { const ref = db.doc(p); const before = await ref.get(); if (before.exists) await ref.update(patch); else await ref.set(patch); const after = await ref.get(); await fn.run({ data: { before, after }, params }); }

console.log('\n[OD-5 audit trail]');
const OWNER = 'aud_own' + T, STRANGER = 'aud_x' + T, BUYER = 'aud_b' + T;
for (const u of [OWNER, STRANGER, BUYER]) await db.doc('users/' + u).set({ uid: u, fullName: u, shopOwnerUid: u, isSeller: u === OWNER, walletBalance: 0 });
await test('A1 an audited callable (staff role grant) is recorded server-side: event, category, actor, outcome, whitelisted targets', async () => {
  const r = await call('staffInviteCreate', OWNER, { role: 'Cashier' }); assert(r.ok, r.message);
  const e = await events((x) => x.fn === 'staffInviteCreate' && x.actorUid === OWNER);
  eq(e.length, 1, 'one record'); eq(e[0].category, 'admin_role', 'category'); eq(e[0].outcome, 'ok', 'outcome'); eq(e[0].targets.role, 'Cashier', 'target role');
  assert(e[0].requestId && e[0].at, 'request id + time');
});
await test('A2 a security denial of a money callable is recorded (SECURITY_DENIAL / financial), no money moves', async () => {
  await db.doc('orders/aud_o' + T).set({ buyerId: BUYER, sellerId: OWNER, amount: 5000, status: 'payment_pending', items: [] });
  const r = await call('orderWalletPay', STRANGER, { orderIds: ['aud_o' + T] }); eq(r.code, 'permission-denied', 'denied');
  const e = await events((x) => x.fn === 'orderWalletPay' && x.actorUid === STRANGER);
  eq(e.length, 1, 'one record'); eq(e[0].event, 'SECURITY_DENIAL', 'event'); eq(e[0].outcome, 'permission-denied', 'outcome'); eq(JSON.stringify(e[0].targets.orderIds), JSON.stringify(['aud_o' + T]), 'target');
});
await test('A3 no sensitive data is stored: passwords, PINs, tokens, e-mails, phone numbers and free text are dropped', async () => {
  await call('memberSetPin', STRANGER, { pin: '4321', password: 'Siri123!', token: 'tok_secret', email: 'x@y.z', phone: '+255700000000', note: 'free text', uid: 'm1' + T });
  const e = await events((x) => x.fn === 'memberSetPin' && x.actorUid === STRANGER);
  assert(e.length === 1, 'recorded ' + e.length);
  const s = JSON.stringify(e[0]);
  for (const bad of ['4321', 'Siri123', 'tok_secret', 'x@y.z', '+2557', 'free text']) assert(s.indexOf(bad) === -1, 'leaked ' + bad);
  eq(e[0].targets.uid, 'm1' + T, 'whitelisted id kept');
});
await test('A4 money moved outside callables is recorded by triggers: wallet_ledger row, escrow state, order state', async () => {
  await created('wallet_ledger/aud_l' + T, { userId: BUYER, amountTSh: 7000, type: 'deposit', callerUid: BUYER }, fns.auditWalletLedger, { id: 'aud_l' + T });
  await written('escrow_holds/order_aud' + T, { payerUid: BUYER, amount: 7000, released: false }, fns.auditEscrowHolds, { id: 'order_aud' + T });
  await written('escrow_holds/order_aud' + T, { released: true }, fns.auditEscrowHolds, { id: 'order_aud' + T });
  await db.doc('orders/aud_s' + T).set({ buyerId: BUYER, sellerId: OWNER, status: 'held', paymentVerified: true });
  await written('orders/aud_s' + T, { status: 'completed' }, fns.auditOrderState, { orderId: 'aud_s' + T });
  const l = await events((x) => x.event === 'WALLET_LEDGER' && x.targets.ledgerId === 'aud_l' + T); eq(l.length, 1, 'ledger'); eq(l[0].targets.amount, 7000, 'amount');
  const h = await events((x) => x.event === 'ESCROW_STATE' && x.targets.holdId === 'order_aud' + T); eq(h.length, 2, 'none->held, held->released'); assert(h.some((x) => x.targets.to === 'released'), 'released recorded');
  const o = await events((x) => x.event === 'ORDER_STATE' && x.targets.orderId === 'aud_s' + T); eq(o.length, 1, 'order'); eq(o[0].targets.to, 'completed', 'to');
});
await test('A5 an account-deletion (privacy) request is recorded', async () => {
  const rid = 'SR-AUD' + T.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
  await created('support_requests/' + rid, { reference: rid, uid: BUYER, category: 'privacy', subject: 'Futa akaunti', description: 'Naomba akaunti yangu ifutwe kabisa.', status: 'open', createdAt: new Date().toISOString() }, fns.supportRequestGuard, { rid });
  eq((await events((x) => x.event === 'ACCOUNT_DELETION_REQUEST' && x.targets.requestId === rid)).length, 1, 'deletion request audited');
});
await test('A6 the trail is append-only for clients and readable only by admins (rules)', async () => {
  const one = (await db.collection('audit_events').limit(1).get()).docs[0].id;
  const g = async (t) => (await fetch(`${DOC}/audit_events/${one}`, { headers: { Authorization: 'Bearer ' + t } })).status;
  eq(await g(jwt(BUYER)), 403, 'user cannot read'); eq(await g(jwt('adm' + T, { admin: true })), 200, 'admin reads');
  const w = await fetch(`${DOC}/audit_events?documentId=forged${T}`, { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + jwt('adm' + T, { admin: true }) }, body: JSON.stringify({ fields: { event: { stringValue: 'FAKE' } } }) });
  eq(w.status, 403, 'even an admin client cannot write');
  const d = await fetch(`${DOC}/audit_events/${one}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + jwt('adm' + T, { admin: true }) } });
  eq(d.status, 403, 'nobody deletes from the browser');
  eq((await fetch(`${DOC}/rate_limits/x`, { headers: { Authorization: 'Bearer ' + jwt(BUYER) } })).status, 403, 'counters are server-only');
});

console.log('\n[OD-11 rate limits]');
await test('R1 general 60/min/UID: 60 calls pass, the 61st is refused (RATE_LIMITED, audited); another user is unaffected', async () => {
  const U = 'rl_g' + T;
  const rs = []; for (let i = 0; i < 60; i++) rs.push(await call('adminWhoAmI', U, {}));
  assert(rs.every((r) => r.code !== 'resource-exhausted'), 'first 60 not limited');
  const r61 = await call('adminWhoAmI', U, {}); eq(r61.code, 'resource-exhausted', '61st'); assert(/^RATE_LIMITED/.test(r61.message), r61.message);
  assert((await call('adminWhoAmI', 'rl_other' + T, {})).code !== 'resource-exhausted', 'other uid fine');
  assert((await events((x) => x.event === 'RATE_LIMITED' && x.actorUid === U)).length >= 1, 'violation audited');
});
await test('R2 financial 10/min/UID: the 11th money call is refused before its handler runs (no side effect)', async () => {
  const U = 'rl_f' + T; await db.doc('users/' + U).set({ uid: U, walletBalance: 50000 });
  const rs = []; for (let i = 0; i < 10; i++) rs.push(await call('orderWalletPay', U, { orderIds: ['nope' + i + T] }));
  assert(rs.every((r) => r.code === 'not-found'), 'first 10 reach the handler: ' + JSON.stringify(rs.map((r) => r.code)));
  const r11 = await call('orderWalletPay', U, { orderIds: ['nope11' + T] }); eq(r11.code, 'resource-exhausted', '11th limited');
  eq(Number((await db.doc('users/' + U).get()).data().walletBalance), 50000, 'balance untouched');
  assert((await call('adminWhoAmI', U, {})).code !== 'resource-exhausted', 'non-financial calls still allowed (general quota)');
});
await test('R3 auction bids 20/min/UID/auction: the 21st bid on one auction is refused; a bid on another auction is accepted', async () => {
  const U = 'rl_a' + T; await db.doc('users/' + U).set({ uid: U, fullName: U });
  await db.doc('users/seller' + T).set({ uid: 'seller' + T, isSeller: true });
  for (const p of ['rlA' + T, 'rlB' + T]) await db.doc('products/' + p).set({ title: p, price: 1000, stock: 1, userId: 'seller' + T, saleMode: 'auction', publicationStatus: 'published', modeData: { mode: 'auction', endTime: Date.now() + 3600e3 } });
  let last = null; for (let i = 0; i < 20; i++) { last = await call('auctionPlaceBid', U, { productId: 'rlA' + T, amount: 1100 + i * 100, clientBidId: 'b' + i }); assert(last.code !== 'resource-exhausted', 'bid ' + (i + 1) + ' limited too early'); }
  const b21 = await call('auctionPlaceBid', U, { productId: 'rlA' + T, amount: 9000, clientBidId: 'b21' }); eq(b21.code, 'resource-exhausted', '21st bid');
  const other = await call('auctionPlaceBid', U, { productId: 'rlB' + T, amount: 1100, clientBidId: 'ob' }); assert(other.ok, 'other auction: ' + other.message);
});
await test('R4 chat 30/min/UID: the 31st message is removed server-side and audited; the first 30 stay', async () => {
  const U = 'rl_c' + T, conv = 'conv_rl' + T;
  for (let i = 1; i <= 31; i++) await created(`conversations/${conv}/messages/m${i}`, { senderId: U, type: 'text', text: 'ujumbe ' + i, createdAt: new Date().toISOString() }, fns.chatMessageRateGuard, { convId: conv, msgId: 'm' + i });
  const left = await db.collection(`conversations/${conv}/messages`).get(); eq(left.size, 30, 'messages kept');
  assert(!(await db.doc(`conversations/${conv}/messages/m31`).get()).exists, '31st removed');
  assert((await events((x) => x.fn === 'chat_message' && x.actorUid === U)).length === 1, 'audited');
});
await test('R5 support requests 5/hour/UID: the 6th request is closed as rate-limited; the first 5 stay open', async () => {
  const U = 'rl_s' + T, ids = [];
  for (let i = 1; i <= 6; i++) { const rid = 'SR-RL' + T.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) + i; ids.push(rid);
    await created('support_requests/' + rid, { reference: rid, uid: U, category: 'technical', subject: 'Tatizo ' + i, description: 'Maelezo ya tatizo la majaribio namba ' + i, status: 'open', createdAt: new Date().toISOString() }, fns.supportRequestGuard, { rid }); }
  const st = []; for (const id of ids) st.push((await db.doc('support_requests/' + id).get()).data().status);
  eq(JSON.stringify(st), JSON.stringify(['open', 'open', 'open', 'open', 'open', 'closed']), 'statuses');
});
await test('R6 after the window a limited user can retry successfully (safe retry, nothing was half-done)', async () => {
  const U = 'rl_f' + T;   // limited in R2
  const wait = 60000 - (Date.now() % 60000) + 300; console.log('       waiting ' + Math.round(wait / 1000) + 's for the next window');
  await new Promise((r) => setTimeout(r, wait));
  const r = await call('orderWalletPay', U, { orderIds: ['again' + T] }); eq(r.code, 'not-found', 'handler reached again (not rate limited)');
});
console.log(`\nAUDIT TRAIL + RATE LIMITS: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
