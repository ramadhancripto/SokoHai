#!/usr/bin/env node
/**
 * [HARDENING A3 2026-12-07] Backfill normalized matching index fields
 * (`availabilityStatus`, `activeRegions`, `vehicleFamily`, `maxWeightKg`, `serviceKey`)
 * and optionally audit legacy public contact PII on:
 *   - drivers
 *   - transport_profiles
 *   - logistics_companies
 *   - services
 *
 * Usage (emulator, dry-run by default):
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 GCLOUD_PROJECT=demo-sokohai node tools/backfill_matching_indexes.mjs [--apply] [--strip-pii]
 * Production requires explicit `--production-approved` with owner credentials.
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(ROOT, 'functions', 'index.js'));
const H = require(path.join(ROOT, 'shared', 'admin-hierarchy.js'));

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const STRIP_PII = args.includes('--strip-pii');
const PROD_OK = args.includes('--production-approved');
const emu = process.env.FIRESTORE_EMULATOR_HOST;

if (!emu && !PROD_OK) {
  console.error('REFUSED: FIRESTORE_EMULATOR_HOST not set. Pass --production-approved only after explicit owner authorization.');
  process.exit(2);
}

const admin = require('firebase-admin');
if (!admin.apps.length) admin.initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-sokohai' });
const db = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const PII_KEYS = ['userEmail','sellerEmail','ownerEmail','email','ownerPhone','sellerPhone','phone','phoneNumber','whatsapp','contact','contactPhone','contactEmail','driverPhone','providerPhone'];

async function processCollection(col, builder) {
  let scanned = 0, updated = 0, piiFound = 0;
  let cursor = null;
  while (true) {
    const q = cursor ? db.collection(col).startAfter(cursor).limit(200) : db.collection(col).limit(200);
    const snap = await q.get();
    if (snap.empty) break;
    const batch = db.batch();
    let ops = 0;
    for (const docSnap of snap.docs) {
      scanned++;
      const d = docSnap.data() || {};
      const idx = builder(d);
      const patch = {};
      for (const [k, v] of Object.entries(idx)) {
        if (JSON.stringify(d[k]) !== JSON.stringify(v)) patch[k] = v;
      }
      const leaked = PII_KEYS.filter(k => k in d && d[k] !== undefined && d[k] !== '');
      if (leaked.length > 0) {
        piiFound++;
        if (APPLY && STRIP_PII) {
          const priv = { ownerUid: String(d.userId || d.ownerId || d.uid || ''), updatedAt: new Date().toISOString() };
          if (d.contact || d.phone || d.phoneNumber || d.driverPhone || d.providerPhone) {
            priv.phone = String(d.contact || d.phone || d.phoneNumber || d.driverPhone || d.providerPhone).slice(0, 40);
          }
          if (d.whatsapp) priv.whatsapp = String(d.whatsapp).slice(0, 40);
          if (d.email || d.contactEmail || d.ownerEmail || d.sellerEmail || d.userEmail) {
            priv.email = String(d.email || d.contactEmail || d.ownerEmail || d.sellerEmail || d.userEmail).slice(0, 160);
          }
          batch.set(docSnap.ref.collection('private').doc('contact'), priv, { merge: true });
          for (const k of leaked) patch[k] = FieldValue.delete();
        }
      }
      if (Object.keys(patch).length > 0) {
        updated++;
        if (APPLY) {
          batch.update(docSnap.ref, patch);
          ops++;
        }
      }
    }
    if (APPLY && ops > 0) await batch.commit();
    if (snap.docs.length < 200) break;
    cursor = snap.docs[snap.docs.length - 1];
  }
  return { col, scanned, wouldUpdateOrUpdated: updated, piiFound };
}

const stats = [];
for (const c of ['drivers', 'transport_profiles', 'logistics_companies']) {
  stats.push(await processCollection(c, H.buildTransportIndexFields));
}
stats.push(await processCollection('services', H.buildServiceIndexFields));
console.log(`BACKFILL (${APPLY ? 'APPLIED' : 'DRY-RUN'}${STRIP_PII ? ' + STRIP_PII' : ''}):`);
for (const s of stats) console.log(' ', JSON.stringify(s));
