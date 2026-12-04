#!/usr/bin/env node
/* [DEF-015 2026-11-28] BACKUP / RESTORE + RULES ROLLBACK DRILL — Firestore/Auth emulator only.
 *  D1 build real state with a real money journey (price-drop journey: wallet, orders, escrow, ledger, notifications)
 *     plus documents with Timestamp / GeoPoint / reference / bytes values and a sub-collection under a field-less doc
 *  D2 the books reconcile before the backup
 *  D3 export -> wipe the database (it is empty) -> restore
 *  D4 the restored database is byte-identical (same sha256 digest over every document) and the books still reconcile
 *  D5 rules rollback drill: load the previous rules (ac22ddc) -> the Oct-30 attacks succeed again (proves the rollback
 *     really changed the rules) -> roll forward to the current rules -> every attack refused again (26/0)
 * This is NOT production evidence: the production backup of record is the managed export (OD-4). */
import { createRequire } from 'node:module';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FS = process.env.FIRESTORE_EMULATOR_HOST;
if (!FS || !process.env.FIREBASE_AUTH_EMULATOR_HOST) { console.error('BLOCKED: emulators required'); process.exit(2); }
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(FS)) { console.error('REFUSED: non-local emulator'); process.exit(2); }
const PROJECT = 'demo-sokohai'; process.env.GCLOUD_PROJECT = PROJECT;
const require = createRequire(path.join(ROOT, 'functions', 'index.js'));
const admin = require('firebase-admin'); if (!admin.apps.length) admin.initializeApp({ projectId: PROJECT });
const db = admin.firestore();
const { exportAll, restoreAll, digest } = await import('./firestore_backup.mjs');
const { reconcile } = await import('./finance_reconcile.mjs');
let pass = 0, fail = 0;
async function test(n, f) { try { await f(); pass++; console.log('  PASS ' + n); } catch (e) { fail++; console.log('  FAIL ' + n + '\n       ' + (e && e.message)); } }
const assert = (c, m) => { if (!c) throw new Error('assert: ' + m); };
const node = (args, env) => spawnSync(process.execPath, args, { cwd: ROOT, env: Object.assign({}, process.env, env || {}), encoding: 'utf8', timeout: 300000 });
let backup = null, d0 = null;

console.log('\n[backup / restore drill]');
await test('D1 real state: the price-drop money journey runs (8/0) and typed values are added', async () => {
  const r = node(['tools/test_pricedrop_journey_emulator.mjs']);
  assert(r.status === 0 && /PRICE DROP JOURNEY: 8 passed, 0 failed/.test(r.stdout), 'journey: ' + (r.stdout || '').split('\n').slice(-3).join(' | '));
  const F = admin.firestore;
  await db.doc('drill_types/t1').set({ at: F.Timestamp.fromMillis(1795000000123), where: new F.GeoPoint(-6.7924, 39.2083), ref: db.doc('products/PD1'), raw: Buffer.from('sokohai'), nested: { list: [1, 'a', { b: true }] } });
  await db.doc('drill_parent/onlychildren/kids/k1').set({ n: 1 });   // parent doc has no fields
});
await test('D2 the books reconcile before the backup', async () => {
  const r = await reconcile(db, {}); assert(r.findings.length === 0, JSON.stringify(r.findings.slice(0, 3)));
});
await test('D3 export -> wipe (database empty) -> restore', async () => {
  backup = await exportAll(db, admin); d0 = digest(backup);
  assert(backup.count > 20, 'documents exported: ' + backup.count);
  assert(backup.docs.some((d) => d.path === 'drill_parent/onlychildren/kids/k1'), 'sub-collection under a field-less doc exported');
  const file = path.join(os.tmpdir(), 'skh-drill-backup.json'); fs.writeFileSync(file, JSON.stringify(backup));
  const w = await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' }); assert(w.ok, 'wipe');
  assert((await exportAll(db, admin)).count === 0, 'database empty after the wipe');
  const n = await restoreAll(db, admin, JSON.parse(fs.readFileSync(file, 'utf8'))); assert(n === backup.count, 'restored ' + n);
});
await test('D4 restored database is identical (sha256 over every document) and the books still reconcile', async () => {
  const after = await exportAll(db, admin);
  assert(after.count === backup.count, 'count ' + after.count + ' vs ' + backup.count);
  assert(digest(after) === d0, 'digest differs');
  const t = (await db.doc('drill_types/t1').get()).data();
  assert(t.at.toMillis() === 1795000000123 && t.where.latitude === -6.7924 && t.ref.path === 'products/PD1' && Buffer.from(t.raw).toString() === 'sokohai', 'typed values round-trip');
  const r = await reconcile(db, {}); assert(r.findings.length === 0, JSON.stringify(r.findings.slice(0, 3)));
});

console.log('\n[rules rollback drill]');
const OLD = path.join(os.tmpdir(), 'skh-rules-ac22ddc.rules');
await test('D5a roll back to the previous rules (ac22ddc): the Oct-30 attacks succeed again', async () => {
  fs.writeFileSync(OLD, execFileSync('git', ['show', 'ac22ddc:firestore.rules'], { cwd: ROOT, encoding: 'utf8' }));
  const r = node(['tools/test_security_oct30_regression_emulator.mjs', '--rules', OLD, '--expect-vulnerable']);
  const m = /BEFORE: (\d+) of (\d+) attacks succeed/.exec(r.stdout || ''); assert(m && Number(m[1]) >= 10, 'old rules active: ' + (m ? m[0] : r.stdout.slice(-200)));
});
await test('D5b roll forward to the current rules: every attack refused, legitimate flows work', async () => {
  const r = node(['tools/test_security_oct30_regression_emulator.mjs']);
  assert(r.status === 0 && /OCT-30 SECURITY REGRESSION: \d+ passed, 0 failed/.test(r.stdout), (r.stdout || '').split('\n').slice(-2).join(' | '));
});
console.log(`\nBACKUP/RESTORE + ROLLBACK DRILL (emulator): ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
