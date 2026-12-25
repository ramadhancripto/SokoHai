#!/usr/bin/env node
/* [ADMIN 2026-12-24] adminUserRole + new MFA gates — emulator test (Auth + Firestore emulators).
 *  - adminUserRole: superAdmin+MFA reads effective claims; no-MFA refused; non-super refused.
 *  - walletAdjust (admin on other user) and withdrawalResolve now require a second factor.
 * Run: firebase emulators:exec --only firestore,auth --project demo-sokohai "node tools/test_admin_user_role_emulator.mjs" */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) { console.error('BLOCKED: emulators zinahitajika.'); process.exit(2); }
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-sokohai';
process.env.GCLOUD_PROJECT = PROJECT; process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: PROJECT });
process.env.SKH_RATE_LIMITS = 'off';
const require = createRequire(path.join(ROOT, 'functions', 'index.js'));
const fns = require(path.join(ROOT, 'functions', 'index.js'));
const admin = require('firebase-admin'); const db = admin.firestore();
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('  PASS ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + ': ' + (e && e.message)); } }
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b)); };
const ok = (c, m) => { if (!c) throw new Error(m); };
async function mkUser(email, claims) {
  const u = await admin.auth().createUser({ email, emailVerified: true, password: 'Siri-' + Date.now().toString(36) + '-9' });
  if (claims) await admin.auth().setCustomUserClaims(u.uid, claims);
  return u.uid;
}
const T = Date.now().toString(36);
const BOSS = 'boss-' + T + '@example.test', OPS = 'ops-' + T + '@example.test', TARGET = 'target-' + T + '@example.test';
const TOKEN_CLAIMS = {}; // uid -> custom claims mirrored into the ID token (authz reads claims from the token)
async function call(name, uid, email, mfa, data) {
  const token = Object.assign({ uid, email, email_verified: true }, TOKEN_CLAIMS[uid] || {}, mfa ? { firebase: { sign_in_second_factor: 'totp' } } : {});
  try { return { ok: true, data: await fns[name].run({ data: data || {}, auth: uid ? { uid, token } : undefined, rawRequest: { headers: {} }, acceptsStreaming: false }) }; }
  catch (e) { return { ok: false, code: e && e.code }; }
}

const boss = await mkUser(BOSS, { admin: true, superAdmin: true, role: 'superAdmin' });
const ops = await mkUser(OPS, { admin: true, role: 'admin' });
TOKEN_CLAIMS[boss] = { admin: true, superAdmin: true, role: 'superAdmin' };
TOKEN_CLAIMS[ops] = { admin: true, role: 'admin' };
const target = await mkUser(TARGET, null);
await db.doc('users/' + target).set({ uid: target, email: TARGET, walletBalanceTSh: 0 });

await test('signed-out adminUserRole is refused', async () => {
  eq((await call('adminUserRole', null, null, false, { uid: ops })).code, 'unauthenticated', 'code');
});
await test('non-superAdmin+MFA cannot read roles', async () => {
  eq((await call('adminUserRole', ops, OPS, true, { uid: boss })).code, 'permission-denied', 'code');
});
await test('superAdmin WITHOUT second factor is refused (MFA required)', async () => {
  eq((await call('adminUserRole', boss, BOSS, false, { uid: ops })).code, 'failed-precondition', 'code');
});
await test('superAdmin+MFA reads effective claims of an admin account', async () => {
  const r = await call('adminUserRole', boss, BOSS, true, { uid: ops });
  ok(r.ok, 'call ok ' + r.code);
  eq([r.data.role, r.data.admin, r.data.superAdmin, r.data.emailVerified], ['admin', true, false, true], 'role info');
});
await test('superAdmin+MFA on unknown uid -> not-found', async () => {
  eq((await call('adminUserRole', boss, BOSS, true, { uid: 'no-such-' + T })).code, 'not-found', 'code');
});
await test('walletAdjust by admin on ANOTHER user without MFA is refused', async () => {
  const r = await call('walletAdjust', boss, BOSS, false, { docId: target, amountTSh: 500, type: 'adjustment', note: 'marekebisho ya majaribio', ledgerKey: 'test_nomfa_' + T });
  eq(r.code, 'failed-precondition', 'code');
  eq((await db.doc('wallet_ledger/test_nomfa_' + T).get()).exists, false, 'no ledger written');
});
await test('walletAdjust by admin+MFA on another user succeeds and ledgers', async () => {
  const r = await call('walletAdjust', boss, BOSS, true, { docId: target, amountTSh: 500, type: 'adjustment', note: 'marekebisho ya majaribio', ledgerKey: 'test_mfa_' + T });
  ok(r.ok, 'call ok ' + r.code + ' ' + JSON.stringify(r.data));
  ok((await db.doc('wallet_ledger/test_mfa_' + T).get()).exists, 'ledger exists');
});
await test('withdrawalResolve without MFA is refused before touching money', async () => {
  const wid = 'wd_nomfa_' + T;
  await db.doc('withdrawal_requests/' + wid).set({ userId: target, amount: 100, status: 'pending', createdAt: new Date().toISOString() });
  eq((await call('withdrawalResolve', boss, BOSS, false, { requestId: wid, decision: 'rejected', note: 'imekataliwa kwenye test' })).code, 'failed-precondition', 'code');
  eq((await db.doc('withdrawal_requests/' + wid).get()).data().status, 'pending', 'status unchanged');
});
await test('withdrawalResolve with MFA proceeds', async () => {
  const wid = 'wd_mfa_' + T;
  await db.doc('withdrawal_requests/' + wid).set({ userId: target, amount: 100, status: 'pending', createdAt: new Date().toISOString() });
  const r = await call('withdrawalResolve', boss, BOSS, true, { requestId: wid, decision: 'rejected', note: 'imekataliwa kwenye test' });
  ok(r.ok, 'call ok ' + r.code + ' ' + JSON.stringify(r.data));
  eq((await db.doc('withdrawal_requests/' + wid).get()).data().status, 'rejected', 'status updated');
});

console.log('\nADMIN USER ROLE + MFA GATES (emulator): ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
