#!/usr/bin/env node
/* Payment fail-closed on the emulator: browser cannot mark paid; PesaPal checkout
 * without sandbox keys is PAYMENTS_NOT_CONFIGURED. No live money.
 * Run: firebase emulators:exec --only firestore,auth --project demo-sokohai "node tools/test_payment_failclosed_emulator.mjs"
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST;
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!FS_HOST || !AUTH_HOST) {
  console.error('BLOCKED: emulators zinahitajika.');
  process.exit(2);
}
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-sokohai';
process.env.GCLOUD_PROJECT = PROJECT;
process.env.GOOGLE_CLOUD_PROJECT = PROJECT;
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: PROJECT, storageBucket: PROJECT + '.appspot.com' });
delete process.env.PESAPAL_CONSUMER_KEY;
delete process.env.PESAPAL_CONSUMER_SECRET;
delete process.env.PESAPAL_ALLOW_LIVE;
process.env.PESAPAL_BASE_URL = 'https://cybqa.pesapal.com/pesapalv3';

const require = createRequire(path.join(ROOT, 'functions', 'index.js'));
const fns = require(path.join(ROOT, 'functions', 'index.js'));
const admin = require('firebase-admin');
const db = admin.firestore();

const HOST = FS_HOST;
const BASE = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;
function b64(o) { return Buffer.from(JSON.stringify(o)).toString('base64url'); }
function token(uid) {
  const now = Math.floor(Date.now() / 1000);
  return b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({
    iss: 'https://securetoken.google.com/' + PROJECT, aud: PROJECT, auth_time: now, user_id: uid, sub: uid,
    iat: now, exp: now + 3600, firebase: { identities: {}, sign_in_provider: 'password' },
    email: uid + '@u.test', email_verified: true
  }) + '.';
}
function enc(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
}
function fields(o) { return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)])); }
async function call(method, url, tok, body) {
  const res = await fetch(url, {
    method,
    headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}),
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  return { status: res.status, ok: res.ok, text };
}
const setDoc = (tok, path, data) => call('PATCH', `${BASE}/${path}`, tok, { fields: fields(data) });
const updDoc = (tok, path, data) => call('PATCH', `${BASE}/${path}?` + Object.keys(data).map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&') + '&currentDocument.exists=true', tok, { fields: fields(data) });

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('  PASS ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + ': ' + (e && e.message)); }
}
const ok = (c, m) => { if (!c) throw new Error(m); };

const T = Date.now().toString(36);
const B = 'pfB' + T, S = 'pfS' + T, P = 'pfP' + T, O = 'pfO' + T;
const tokB = token(B);
await db.doc('users/' + B).set({ walletBalance: 50000, email: B + '@u.test' });
await db.doc('users/' + S).set({ walletBalance: 0, email: S + '@u.test' });
await db.doc('products/' + P).set({ title: 'Redio', userId: S, price: 10000, stock: 3, status: 'active' });

await test('buyer cannot CREATE an order already marked paid/verified', async () => {
  const r = await setDoc(tokB, 'orders/' + O + 'paid', {
    buyerId: B, sellerId: S, amount: 10000, status: 'held', paymentStatus: 'paid', paymentVerified: true,
    items: [{ productId: P, title: 'Redio', price: 10000, qty: 1 }], itemTitle: 'Redio'
  });
  ok(!r.ok, 'create paid order should be denied, got ' + r.status + ' ' + r.text.slice(0, 180));
});

await test('buyer CAN create an unpaid order', async () => {
  const r = await setDoc(tokB, 'orders/' + O, {
    buyerId: B, sellerId: S, amount: 10000, status: 'payment_pending', paymentStatus: 'pending', paymentVerified: false,
    items: [{ productId: P, title: 'Redio', price: 10000, qty: 1 }], itemTitle: 'Redio'
  });
  ok(r.ok, 'unpaid create should be allowed, got ' + r.status + ' ' + r.text.slice(0, 180));
});

await test('buyer cannot UPDATE paymentVerified to true', async () => {
  const r = await updDoc(tokB, 'orders/' + O, { paymentVerified: true, paymentStatus: 'paid', status: 'held' });
  ok(!r.ok, 'paid update should be denied, got ' + r.status + ' ' + r.text.slice(0, 180));
  const snap = await db.doc('orders/' + O).get();
  const d = snap.data() || {};
  ok(d.paymentVerified !== true, 'paymentVerified stayed false');
  ok(d.paymentStatus !== 'paid', 'paymentStatus stayed pending');
  ok(d.status === 'payment_pending', 'status stayed payment_pending');
});

await test('pesapalCheckout without sandbox keys is PAYMENTS_NOT_CONFIGURED', async () => {
  try {
    await fns.pesapalCheckout.run({
      data: { amount: 1000, purpose: 'order', description: 'test' },
      auth: { uid: B, token: { uid: B, email: B + '@u.test', email_verified: true } },
      rawRequest: { headers: {} },
      acceptsStreaming: false
    });
    throw new Error('checkout should have thrown');
  } catch (e) {
    const msg = String((e && e.message) || e);
    const code = String((e && e.code) || '');
    ok(/PAYMENTS_NOT_CONFIGURED/.test(msg) || code === 'failed-precondition', 'got ' + code + ' ' + msg.slice(0, 200));
  }
});

await test('order remains unpaid after refused checkout', async () => {
  const snap = await db.doc('orders/' + O).get();
  const d = snap.data() || {};
  ok(d.paymentVerified !== true && d.status === 'payment_pending', JSON.stringify({ v: d.paymentVerified, s: d.status }));
});

console.log(`\nPAYMENT FAIL-CLOSED EMULATOR: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
