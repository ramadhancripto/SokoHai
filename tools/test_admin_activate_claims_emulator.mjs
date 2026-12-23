#!/usr/bin/env node
/* [ADMIN 2026-12-11] adminActivateMyClaims + adminWhoAmI.claims — emulator test (Auth + Firestore emulators).
 * The callable may only materialise, as custom claims, the role functions/authz.js ALREADY grants the caller from
 * server configuration (SUPER_ADMIN_EMAILS / ADMIN_EMAILS, verified e-mail). No address lives in client code.
 * Run: firebase emulators:exec --only firestore,auth --project demo-sokohai "node tools/test_admin_activate_claims_emulator.mjs" */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) { console.error('BLOCKED: emulators zinahitajika.'); process.exit(2); }
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-sokohai';
process.env.GCLOUD_PROJECT = PROJECT; process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: PROJECT });
const T = Date.now().toString(36);
const OWNER = `owner-${T}@example.test`, OPS = `ops-${T}@example.test`, STRANGER = `stranger-${T}@example.test`;
process.env.SUPER_ADMIN_EMAILS = OWNER;          // server-side configuration, never client code
process.env.ADMIN_EMAILS = OPS;
const require = createRequire(path.join(ROOT, 'functions', 'index.js'));
const fns = require(path.join(ROOT, 'functions', 'index.js'));
const admin = require('firebase-admin'); const db = admin.firestore();
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('  PASS ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + ': ' + (e && e.message)); } }
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(m + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')'); };
const ok = (c, m) => { if (!c) throw new Error(m); };
async function mkUser(email, verified, claims) {
  const u = await admin.auth().createUser({ email, emailVerified: verified, password: 'Siri-' + T + '-9' });
  if (claims) await admin.auth().setCustomUserClaims(u.uid, claims);
  return u.uid;
}
async function call(name, uid, email, verified, extraToken, data) {
  const token = Object.assign({ uid, email, email_verified: verified }, extraToken || {});
  try { return { ok: true, data: await fns[name].run({ data: data || {}, auth: uid ? { uid, token } : undefined, rawRequest: { headers: {} }, acceptsStreaming: false }) }; }
  catch (e) { return { ok: false, code: e && e.code }; }
}
const claimsOf = async (uid) => (await admin.auth().getUser(uid)).customClaims || {};
const auditCount = async (uid) => (await db.collection('admin_audit_log').where('action', '==', 'ROLE_SELF_ACTIVATED').get()).docs.filter(d => (d.data().target || {}).uid === uid).length;

const uOwner = await mkUser(OWNER, true, { tier: 'gold' });
const uOwnerUnverified = await mkUser(`u-${OWNER}`, false);
const uOps = await mkUser(OPS, true);
const uStranger = await mkUser(STRANGER, true);
const uVictim = await mkUser(`victim-${T}@example.test`, true);

await test('signed-out caller is refused', async () => {
  eq((await call('adminActivateMyClaims', null)).code, 'unauthenticated', 'anon');
});
await test('UNVERIFIED e-mail is refused even if the address is configured (authz ignores unverified addresses)', async () => {
  const r = await call('adminActivateMyClaims', uOwnerUnverified, OWNER, false);
  eq(r.code, 'failed-precondition', 'code'); eq(await claimsOf(uOwnerUnverified), {}, 'no claims written');
});
await test('verified e-mail NOT in server config is refused, recorded as a security event, no claims', async () => {
  const r = await call('adminActivateMyClaims', uStranger, STRANGER, true);
  eq(r.code, 'permission-denied', 'code'); eq(await claimsOf(uStranger), {}, 'no claims');
  const ev = await db.collection('security_events').where('kind', '==', 'ADMIN_SELF_ACTIVATE_DENIED').get();
  ok(ev.docs.some(d => (d.data().details || {}).uid === uStranger), 'security event recorded');
});
await test('owner in SUPER_ADMIN_EMAILS -> superAdmin claims; unrelated claims preserved; audited', async () => {
  const r = await call('adminActivateMyClaims', uOwner, OWNER, true);
  ok(r.ok, 'call ok ' + r.code); eq([r.data.role, r.data.changed], ['superAdmin', true], 'result');
  eq(await claimsOf(uOwner), { tier: 'gold', admin: true, role: 'superAdmin', superAdmin: true }, 'claims');
  eq(await auditCount(uOwner), 1, 'one audit entry');
});
await test('idempotent: a token that already carries the claims changes nothing and writes no new audit entry', async () => {
  const r = await call('adminActivateMyClaims', uOwner, OWNER, true, { admin: true, role: 'admin', superAdmin: true });
  ok(r.ok && r.data.changed === false, 'unchanged ' + JSON.stringify(r)); eq(await auditCount(uOwner), 1, 'still one audit entry');
});
await test('address in ADMIN_EMAILS -> admin only (never superAdmin); request data cannot pick a role or a target uid', async () => {
  const r = await call('adminActivateMyClaims', uOps, OPS, true, null, { role: 'superAdmin', uid: uVictim });
  ok(r.ok, 'call ok ' + r.code); eq(r.data.role, 'admin', 'role from server config only');
  eq(await claimsOf(uOps), { admin: true, role: 'admin' }, 'no superAdmin');
  eq(await claimsOf(uVictim), {}, 'the uid in the request was ignored');
});
await test('adminWhoAmI exposes server role AND token claims so the portal knows when activation is needed', async () => {
  const before = await call('adminWhoAmI', uOwner, OWNER, true);
  ok(before.ok && before.data.superAdmin === true && before.data.claims.superAdmin === false, 'server yes, token no: ' + JSON.stringify(before.data));
  const after = await call('adminWhoAmI', uOwner, OWNER, true, { admin: true, role: 'admin', superAdmin: true });
  ok(after.data.claims.superAdmin === true && after.data.claims.admin === true, 'claims reported: ' + JSON.stringify(after.data));
  const nobody = await call('adminWhoAmI', uStranger, STRANGER, true);
  ok(nobody.data.admin === false && nobody.data.superAdmin === false, 'stranger not admin');
});
console.log(`ADMIN ACTIVATE CLAIMS (emulator): ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
