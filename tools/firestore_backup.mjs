#!/usr/bin/env node
/* [DEF-015 2026-11-28] FIRESTORE BACKUP / RESTORE (logical, JSON) — every collection and sub-collection, type-preserving
 * (Timestamp, GeoPoint, DocumentReference, Bytes, nested maps/arrays). Used for the emulator backup/restore drill and as
 * a portable fallback; the PRODUCTION backup of record is the managed export (gcloud firestore export → GCS bucket, OD-4).
 *
 *   export : node tools/firestore_backup.mjs export  --out backup.json          (emulator)
 *            node tools/firestore_backup.mjs export  --out backup.json --production-readonly   (owner credentials; READ-ONLY)
 *   restore: node tools/firestore_backup.mjs restore --in backup.json           (EMULATOR ONLY — refused otherwise)
 *   digest : node tools/firestore_backup.mjs digest                              (sha256 of the whole database, emulator)
 * Exit: 0 ok · 2 refused. Restore never runs against production from this tool. */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(ROOT, 'functions', 'index.js'));

function enc(v, admin) {
  const F = admin.firestore;
  if (v === null || v === undefined) return null;
  if (v instanceof F.Timestamp) return { __t: 'ts', s: v.seconds, n: v.nanoseconds };
  if (v instanceof F.GeoPoint) return { __t: 'geo', lat: v.latitude, lng: v.longitude };
  if (v instanceof F.DocumentReference) return { __t: 'ref', p: v.path };
  if (Buffer.isBuffer(v) || v instanceof Uint8Array) return { __t: 'bytes', b64: Buffer.from(v).toString('base64') };
  if (Array.isArray(v)) return v.map((x) => enc(x, admin));
  if (typeof v === 'object') { const o = {}; for (const k of Object.keys(v).sort()) o[k] = enc(v[k], admin); return o; }
  return v;
}
function dec(v, admin, db) {
  const F = admin.firestore;
  if (v === null) return null;
  if (Array.isArray(v)) return v.map((x) => dec(x, admin, db));
  if (typeof v === 'object') {
    if (v.__t === 'ts') return new F.Timestamp(v.s, v.n);
    if (v.__t === 'geo') return new F.GeoPoint(v.lat, v.lng);
    if (v.__t === 'ref') return db.doc(v.p);
    if (v.__t === 'bytes') return Buffer.from(v.b64, 'base64');
    const o = {}; for (const k of Object.keys(v)) o[k] = dec(v[k], admin, db); return o;
  }
  return v;
}
export async function exportAll(db, admin) {
  const docs = [];
  async function walk(cols) {
    for (const c of cols) {
      const snap = await c.get();
      for (const d of snap.docs) { docs.push({ path: d.ref.path, data: enc(d.data(), admin) }); await walk(await d.ref.listCollections()); }
      // documents that only hold sub-collections (no fields) are reached through listDocuments
      const refs = await c.listDocuments();
      for (const r of refs) if (!snap.docs.some((d) => d.id === r.id)) await walk(await r.listCollections());
    }
  }
  await walk(await db.listCollections());
  docs.sort((a, b) => (a.path < b.path ? -1 : 1));
  return { format: 'sokohai-firestore-backup/1', at: new Date().toISOString(), count: docs.length, docs };
}
export async function restoreAll(db, admin, backup) {
  let n = 0, batch = db.batch(), inBatch = 0;
  for (const d of backup.docs) {
    batch.set(db.doc(d.path), dec(d.data, admin, db)); n++; inBatch++;
    if (inBatch >= 400) { await batch.commit(); batch = db.batch(); inBatch = 0; }
  }
  if (inBatch) await batch.commit();
  return n;
}
export function digest(backup) { return crypto.createHash('sha256').update(JSON.stringify(backup.docs)).digest('hex'); }

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const [cmd, ...args] = process.argv.slice(2);
  const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
  const emu = process.env.FIRESTORE_EMULATOR_HOST;
  if (!emu && !(cmd === 'export' && args.includes('--production-readonly'))) { console.error('REFUSED: emulator only (export may use --production-readonly; restore never runs against production here).'); process.exit(2); }
  if (emu && !/^(127\.0\.0\.1|localhost):\d+$/.test(emu)) { console.error('REFUSED: non-local emulator'); process.exit(2); }
  const admin = require('firebase-admin');
  if (!admin.apps.length) admin.initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-sokohai' });
  const db = admin.firestore();
  if (cmd === 'export') { const b = await exportAll(db, admin); fs.writeFileSync(opt('--out') || 'firestore-backup.json', JSON.stringify(b)); console.log(`EXPORT ${b.count} documents sha256=${digest(b)}`); }
  else if (cmd === 'restore') { const b = JSON.parse(fs.readFileSync(opt('--in'), 'utf8')); const n = await restoreAll(db, admin, b); console.log(`RESTORE ${n} documents`); }
  else if (cmd === 'digest') { const b = await exportAll(db, admin); console.log(`DIGEST ${b.count} documents sha256=${digest(b)}`); }
  else { console.error('usage: export|restore|digest'); process.exit(2); }
  process.exit(0);
}
