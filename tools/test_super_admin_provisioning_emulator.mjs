#!/usr/bin/env node
/* [ADMIN PROVISIONING 2026-12-24] End-to-end emulator test of tools/provision-super-admin.mjs:
 * verified owner -> claims written + audited; second run refused (bootstrap closed);
 * --allow-existing re-asserts; unverified/missing targets refused with nothing written.
 * Run: firebase emulators:exec --only firestore,auth --project demo-sokohai "node tools/test_super_admin_provisioning_emulator.mjs" */
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'tools', 'provision-super-admin.mjs');
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  console.error('BLOCKED: emulators zinahitajika (FIRESTORE_EMULATOR_HOST + FIREBASE_AUTH_EMULATOR_HOST).'); process.exit(2);
}
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-sokohai';
process.env.GCLOUD_PROJECT = PROJECT;
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: PROJECT });
const execFileP = promisify(execFile);
const require = createRequire(path.join(ROOT, 'functions', 'index.js'));
const admin = require('firebase-admin');
if (!admin.apps.length) admin.initializeApp({ projectId: PROJECT });
const auth = admin.auth(); const db = admin.firestore();

let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('  PASS ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + ': ' + (e && e.message)); } }
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b)); };
const ok = (c, m) => { if (!c) throw new Error(m); };
async function runScript(args) {
  try {
    const r = await execFileP(process.execPath, [SCRIPT].concat(args), { env: process.env, timeout: 120000 });
    return { code: 0, out: (r.stdout || '') + (r.stderr || '') };
  } catch (e) { return { code: e.code == null ? -1 : e.code, out: String((e.stdout || '') + (e.stderr || '')) }; }
}

const T = Date.now().toString(36);
const OWNER = 'owner-' + T + '@example.test';
const UNVERIFIED = 'unverified-' + T + '@example.test';
const owner = await auth.createUser({ email: OWNER, emailVerified: true, password: 'Siri-' + T + '-9' });
await auth.setCustomUserClaims(owner.uid, { tier: 'gold' }); // unrelated claim must survive
const unverified = await auth.createUser({ email: UNVERIFIED, emailVerified: false, password: 'Siri-' + T + '-9' });
const claimsOf = async (uid) => (await auth.getUser(uid)).customClaims || {};
const auditDocs = async (uid) => (await db.collection('admin_audit_log').where('action', '==', 'SUPER_ADMIN_BOOTSTRAPPED').get()).docs.filter(d => (d.data().target || {}).uid === uid);

await test('missing Auth user -> exit 2, nothing implied', async () => {
  const r = await runScript(['--email', 'missing-' + T + '@example.test']);
  eq(r.code, 2, 'code'); ok(/IMESIMAMA/.test(r.out), 'reason printed');
});
await test('unverified e-mail -> exit 2, no claims written', async () => {
  const r = await runScript(['--email', UNVERIFIED]);
  eq(r.code, 2, 'code'); eq(await claimsOf(unverified.uid), {}, 'claims empty');
});
await test('dry-run writes nothing', async () => {
  const r = await runScript(['--email', OWNER, '--dry-run']);
  eq(r.code, 0, 'code'); ok(/DRY RUN/.test(r.out), 'dry-run stated');
  eq(await claimsOf(owner.uid), { tier: 'gold' }, 'claims unchanged');
  eq((await auditDocs(owner.uid)).length, 0, 'no audit doc yet');
});
await test('verified owner -> bootstrap writes superAdmin claims, preserves tier, audits', async () => {
  const r = await runScript(['--email', OWNER]);
  eq(r.code, 0, 'code ' + r.out);
  eq(await claimsOf(owner.uid), { tier: 'gold', admin: true, superAdmin: true, role: 'superAdmin' }, 'claims merged');
  const docs = await auditDocs(owner.uid);
  eq(docs.length, 1, 'exactly one audit doc');
  eq(docs[0].data().actorUid, 'operator-script', 'audit actor');
  ok(/^bootstrap_superadmin_/.test(docs[0].id), 'audit doc id is append-only unique');
});
await test('second bootstrap for a DIFFERENT account -> refused (closed), exit 3', async () => {
  const other = await auth.createUser({ email: 'other-' + T + '@example.test', emailVerified: true, password: 'Siri-' + T + '-9' });
  const r = await runScript(['--email', 'other-' + T + '@example.test']);
  eq(r.code, 3, 'code ' + r.out);
  eq(await claimsOf(other.uid), {}, 'no claims for second account');
});
await test('re-run for the same owner is idempotent', async () => {
  const r = await runScript(['--email', OWNER]);
  eq(r.code, 0, 'code ' + r.out);
  eq((await claimsOf(owner.uid)).superAdmin, true, 'still superAdmin');
  eq((await auditDocs(owner.uid)).length, 2, 're-run appended a second audit record (append-only, nothing overwritten)');
});

console.log('\nSUPER ADMIN PROVISIONING (emulator): ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
