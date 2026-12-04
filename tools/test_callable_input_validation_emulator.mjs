#!/usr/bin/env node
/* [C-09 2026-11-28] NEGATIVE-INPUT SUITE over EVERY exported callable (real handlers, shared error wrapper, emulator).
 * Each callable is called by a signed-in, non-admin user with malformed payloads: wrong types, path injection,
 * huge strings, negative / NaN / Infinity / fractional-cent amounts, arrays and objects in place of ids, prototype
 * keys. Pass criteria for every call:
 *   - a TYPED answer: never 'internal' / 'unknown' / 'data-loss' (an unhandled crash), never a hang (> 20 s);
 *   - no money moves: the caller's wallet, wallet_ledger and escrow_holds are unchanged after the whole run.
 * Rate limits are switched off for this synthetic traffic (emulator-only switch). Never touches production. */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) { console.error('BLOCKED: emulators required'); process.exit(2); }
process.env.SKH_RATE_LIMITS = 'off';
const PROJECT = 'demo-sokohai';
process.env.GCLOUD_PROJECT = PROJECT; process.env.GOOGLE_CLOUD_PROJECT = PROJECT; process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: PROJECT });
delete process.env.PESAPAL_CONSUMER_KEY; delete process.env.PESAPAL_CONSUMER_SECRET;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => { const u = String(url); if (/127\.0\.0\.1|localhost/.test(u)) return realFetch(url, opts); throw new Error('network disabled in this test: ' + u.slice(0, 60)); };
const require = createRequire(path.join(ROOT, 'functions', 'index.js'));
const fns = require(path.join(ROOT, 'functions', 'index.js'));
const admin = require('firebase-admin'); const db = admin.firestore();
const U = 'fuzz' + Date.now().toString(36);
await db.doc('users/' + U).set({ uid: U, fullName: 'Fuzz', walletBalance: 50000, shopOwnerUid: U });
await db.doc('wallet_ledger/seed_' + U).set({ userId: U, amountTSh: 50000, type: 'test_seed' });
const BIG = 'x'.repeat(200000);
const PAYLOADS = [
  ['null data', null], ['array data', [1, 2, 3]], ['string data', 'hello'],
  ['path injection', { orderId: '../users/' + U, productId: 'a/b', rideId: 'x/../y', uid: 'users/' + U, id: '/', requestId: '..' }],
  ['wrong types', { orderId: 123, orderIds: 'o1', amount: '1000', productId: { a: 1 }, qty: 'many', role: ['admin'], status: true }],
  ['bad numbers', { amount: -5000, amountTSh: NaN, price: Infinity, qty: -1, quantity: 1e308, delta: 0.0001, bid: -1, total: 1e21 }],
  ['huge strings', { orderId: BIG, note: BIG, text: BIG, reason: BIG, title: BIG }],
  ['prototype keys', JSON.parse('{"__proto__":{"admin":true},"constructor":{"prototype":{"x":1}},"orderId":"o1"}')],
];
const CRASH = new Set(['internal', 'unknown', 'data-loss']);
const names = Object.keys(fns).filter((k) => fns[k] && fns[k].__endpoint && fns[k].__endpoint.callableTrigger).sort();
const ledger0 = (await db.collection('wallet_ledger').get()).size, holds0 = (await db.collection('escrow_holds').get()).size;
const crashes = [], hangs = []; let calls = 0;
for (const name of names) {
  for (const [label, data] of PAYLOADS) {
    calls++;
    const run = fns[name].run({ data, auth: { uid: U, token: { uid: U, email: U + '@u.test', email_verified: true } }, rawRequest: { headers: {} }, acceptsStreaming: false })
      .then(() => ({ ok: true }), (e) => ({ ok: false, code: e && e.code, message: String((e && e.message) || '').slice(0, 120) }));
    const r = await Promise.race([run, new Promise((res) => setTimeout(() => res({ hang: true }), 20000))]);
    if (r.hang) hangs.push(name + ' / ' + label);
    else if (!r.ok && CRASH.has(r.code)) crashes.push(name + ' / ' + label + ' -> ' + r.code + ' ' + r.message);
  }
}
const bal = Number(((await db.doc('users/' + U).get()).data() || {}).walletBalance);
const ledger1 = (await db.collection('wallet_ledger').get()).size, holds1 = (await db.collection('escrow_holds').get()).size;
let pass = 0, fail = 0;
const ok = (c, m, v) => { if (c) { pass++; console.log('  PASS ' + m); } else { fail++; console.log('  FAIL ' + m + (v ? '\n       ' + v : '')); } };
console.log(`\n[${names.length} callables x ${PAYLOADS.length} malformed payloads = ${calls} calls]`);
ok(crashes.length === 0, 'every malformed call gets a typed answer (no internal/unknown crash)', crashes.slice(0, 15).join('\n       '));
ok(hangs.length === 0, 'no call hangs (> 20 s)', hangs.slice(0, 10).join(', '));
ok(bal === 50000, 'caller wallet unchanged (50,000)', String(bal));
ok(ledger1 === ledger0, 'no wallet_ledger row created', ledger0 + ' -> ' + ledger1);
ok(holds1 === holds0, 'no escrow hold created', holds0 + ' -> ' + holds1);
console.log(`\nCALLABLE INPUT VALIDATION (emulator): ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
