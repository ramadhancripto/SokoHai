/* SOKOHAI — LEGACY OWNERSHIP RECONCILE (IDENTITY-RECOVERY 2026-12-25)
   ============================================================================
   Inasoma rekodi za zamani (products/services/drivers/...), inazigawa kwa
   canonical-ownership-core, na (KWA IDHINI YA MAKINI TU) inaweka canonical
   owner field + audit stamp `legacyOwnership` — bila kufuta chochote, bila
   kubadilisha doc ID, bila nakala (idempotent: kuendesha mara mbili = no-op).

   Kanuni (za mtumiaji):
   - Umiliki wa kweli ni Firebase UID. Email ni ya kuingia/kurejesha TU.
   - Rekodi yenye umiliki unaopingana (conflict), UID isiyojulikana, au email
     isiyothibitishwa HAIGUZIWI — inaenda kwenye `legacy_ownership_review`
     kwa ukaguzi wa kibinadamu. Kamwe usikisie.
   - Email inatumika kuunganisha TU kama Auth user mwenye email hiyo ameithibitisha
     (emailVerified) na ni akaunti MOJA hasa yenye email iliyosawazishwa (trim/lowercase).
   - Nyaraka asili za fields za zamani huhifadhiwa ndani ya
     legacyOwnership.previousValues (audit trail).

   Usalama wa uendeshaji:
   - Chaguo-msingi: DRY-RUN (hakuna uandikaji wowote).
   - --apply inahitaji: emulator zote mbili, AU --project <id> pamoja na
     --confirm-project <id> (lazima zilingane) — na IDHINI MAALUMU ya msimamizi.
     Zana hii haidhinishi uzalishaji (production) yenyewe.
   - Hakuna hati inayofutwa kamwe na zana hii.

   Matumizi:
     node tools/legacy-ownership-reconcile.mjs --self-test
     FIRESTORE_EMULATOR_HOST=localhost:8080 FIREBASE_AUTH_EMULATOR_HOST=localhost:9099 \
       node tools/legacy-ownership-reconcile.mjs --report /tmp/report.json
     ... --apply --limit 200   (emulator kwanza!)
     node tools/legacy-ownership-reconcile.mjs --project demo-x --allow-production-read --report /tmp/report.json  (dry-run tu)
     Ramani ya UID za zamani zilizothibitishwa na admin: --map-file map.json
       {"oldUid": "newUid", ...}  (zote lazima ziwe Auth UIDs halisi)
   ============================================================================ */
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const CO = require('../shared/canonical-ownership-core.js'); // UMD: CJS exports (shared/package.json: commonjs); browser = globalThis.SKHCanonicalOwnership

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const value = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };

function assert(cond, msg) { if (!cond) throw new Error(`SELF-TEST FAILED: ${msg}`); }

/* Badilisha UID za zamani (map ya admin iliyothibitishwa) kwenye nakala ya data
   kabla ya classify. Asili hubaki kwenye previousValues/waraka wa review. */
function applyUidMap(data, spec, uidMap) {
  if (!uidMap || !Object.keys(uidMap).length) return { data, mapped: [] };
  const copy = { ...data };
  const mapped = [];
  const fields = [spec.canonical, ...(spec.aliases || [])];
  for (const field of fields) {
    const v = typeof copy[field] === 'string' ? copy[field].trim() : '';
    if (v && uidMap[v]) { copy[field] = uidMap[v]; mapped.push({ field, from: v, to: uidMap[v] }); }
  }
  return { data: copy, mapped };
}

if (flag('--self-test')) {
  const validUids = new Set(['uid-a', 'uid-b']);
  const spec = CO.OWNER_SPECS.products;
  // legacy sellerId-only -> patch moja yenye userId + audit; ya pili ni no-op
  const legacy = { sellerId: 'uid-a', title: 'Zamani' };
  const c1 = CO.classifyRecordOwnership(legacy, spec, { validUids });
  assert(c1.status === 'legacy_single' && c1.canonicalUid === 'uid-a', 'legacy single owner classified');
  const p1 = CO.buildReconcilePatch(legacy, spec, c1, { nowIso: '2026-12-25T00:00:00Z' });
  assert(p1 && p1.userId === 'uid-a' && p1.legacyOwnership.previousValues.sellerId === 'uid-a', 'legacy patch preserves previous values');
  const after = { ...legacy, ...p1 };
  assert(CO.buildReconcilePatch(after, spec, CO.classifyRecordOwnership(after, spec, { validUids }), { nowIso: '2026-12-26T00:00:00Z' }) === null, 'second run is idempotent no-op (no duplicates)');
  // conflict -> hakuna patch kamwe
  const conflict = { userId: 'uid-a', sellerId: 'uid-b' };
  const cc = CO.classifyRecordOwnership(conflict, spec, { validUids });
  assert(cc.status === 'conflict' && CO.buildReconcilePatch(conflict, spec, cc, {}) === null, 'conflict never patched');
  // email isiyothibitishwa (haipo kwenye ramani) -> missing, hakuna patch
  const emailOnly = { ownerEmail: ' LEGACY@Example.com ' };
  const ce = CO.classifyRecordOwnership(emailOnly, spec, { validUids, emailToUid: {} });
  assert(ce.status === 'missing' && CO.buildReconcilePatch(emailOnly, spec, ce, {}) === null, 'unverified e-mail never grants ownership');
  // email iliyothibitishwa ya akaunti moja -> email_single na patch salama
  const cv = CO.classifyRecordOwnership(emailOnly, spec, { validUids, emailToUid: { 'legacy@example.com': 'uid-b' } });
  assert(cv.status === 'email_single' && cv.canonicalUid === 'uid-b', 'verified e-mail of exactly one account resolves');
  // UID isiyopo tena kwenye Auth -> unknown_uid, hakuna patch
  const gone = { userId: 'uid-gone' };
  const cg = CO.classifyRecordOwnership(gone, spec, { validUids });
  assert(cg.status === 'unknown_uid' && CO.buildReconcilePatch(gone, spec, cg, {}) === null, 'unknown UID goes to review');
  // ramani ya UID ya zamani iliyothibitishwa na admin
  const mappedIn = { sellerId: 'uid-old', title: 'X' };
  const { data: mappedData, mapped } = applyUidMap(mappedIn, spec, { 'uid-old': 'uid-a' });
  assert(mapped.length === 1 && mappedData.sellerId === 'uid-a', 'admin uid map applied to copy only');
  assert(mappedIn.sellerId === 'uid-old', 'original data untouched by mapping');
  console.log('LEGACY OWNERSHIP RECONCILE: self-test passed');
  process.exit(0);
}

const firestoreEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const authEmulator = Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST);
if (firestoreEmulator !== authEmulator) {
  console.error('BLOCKED: Auth and Firestore must both use emulators or both use the explicitly authorized project.');
  process.exit(2);
}
const emulator = firestoreEmulator && authEmulator;
const projectId = value('--project') || process.env.GCLOUD_PROJECT || (emulator ? 'demo-sokohai' : null);
const apply = flag('--apply');
if (!projectId) { console.error('BLOCKED: Firebase project ID is unavailable (--project).'); process.exit(2); }
if (!emulator && !flag('--allow-production-read')) {
  console.error('BLOCKED: use emulators, or pass --allow-production-read --project <id> for a dry-run read.');
  process.exit(2);
}
if (apply && !emulator && value('--confirm-project') !== projectId) {
  console.error('BLOCKED: --apply on a real project requires --confirm-project <same project id> AND explicit operator approval.');
  process.exit(2);
}

let uidMap = {};
if (value('--map-file')) {
  uidMap = JSON.parse(fs.readFileSync(value('--map-file'), 'utf8'));
  for (const [oldUid, newUid] of Object.entries(uidMap)) {
    if (!oldUid || !newUid || oldUid === newUid) { console.error(`BLOCKED: invalid --map-file entry ${oldUid} -> ${newUid}`); process.exit(2); }
  }
}

const admin = require('../functions/node_modules/firebase-admin');
admin.initializeApp({ projectId });
const db = admin.firestore();
const auth = admin.auth();
const nowIso = new Date().toISOString();
const limitPerCollection = Number(value('--limit')) || 0; // 0 = all

// Auth users: valid UIDs + ramani ya email ILIYOTHIBITISHWA TU (normalized).
const authUsers = [];
let pageToken;
do {
  const page = await auth.listUsers(1000, pageToken);
  authUsers.push(...page.users);
  pageToken = page.pageToken;
} while (pageToken);
const validUids = new Set(authUsers.map(u => u.uid));
/* [IDENTITY-RECOVERY] Wanachama wa offline (wakala-assisted) wana profile docs
   `users/skhm_...` bila Auth account — bidhaa zao zimeandikwa na userId ya
   mwanachama (saveData managedUid). Hizo ni UIDs halisi za umiliki: ziongezwe
   kwenye valid set, vinginevyo kila bidhaa ya mwanachama ingeenda review kimakosa. */
let offlineMemberUids = 0;
{
  const profileSnap = await db.collection('users').select('accountType', 'isOfflineUser').get();
  for (const doc of profileSnap.docs) {
    const d = doc.data() || {};
    if (doc.id.startsWith('skhm_') || d.accountType === 'offline_member' || d.isOfflineUser === true) {
      if (!validUids.has(doc.id)) { validUids.add(doc.id); offlineMemberUids++; }
    }
  }
}
const emailCounts = new Map();
for (const u of authUsers) {
  if (u.emailVerified !== true) continue; // email isiyothibitishwa: kamwe haitumiki
  const e = CO.normalizeOwnerEmail(u.email);
  if (e) emailCounts.set(e, (emailCounts.get(e) || 0) + 1);
}
const emailToUid = {};
let ambiguousVerifiedEmails = 0;
for (const u of authUsers) {
  if (u.emailVerified !== true) continue;
  const e = CO.normalizeOwnerEmail(u.email);
  if (e && emailCounts.get(e) === 1) emailToUid[e] = u.uid;
  else if (e) ambiguousVerifiedEmails++;
}
// Ramani ya admin: UIDs zote lazima ziwe Auth UIDs halisi
for (const [oldUid, newUid] of Object.entries(uidMap)) {
  if (!validUids.has(oldUid) || !validUids.has(newUid)) {
    console.error(`BLOCKED: --map-file entry ${oldUid} -> ${newUid} is not a pair of real Auth UIDs.`);
    process.exit(2);
  }
}

const wanted = value('--collections') ? value('--collections').split(',').map(s => s.trim()).filter(Boolean) : null;
const includeReportOnly = flag('--include-report-only');
const collectionNames = Object.keys(CO.OWNER_SPECS).filter(name => {
  if (wanted && !wanted.includes(name)) return false;
  return CO.OWNER_SPECS[name].reconcile !== false || includeReportOnly;
});

const report = {
  target: emulator ? 'firebase-emulator' : `firebase-project:${projectId}`,
  mode: apply ? 'apply' : 'dry-run',
  generatedAt: nowIso,
  auth: { users: authUsers.length, offlineMemberUids, validOwnerUids: validUids.size, verifiedEmailMap: Object.keys(emailToUid).length, ambiguousDuplicateVerifiedEmails: ambiguousVerifiedEmails },
  uidMapEntries: Object.keys(uidMap).length,
  collections: {},
  reviewQueue: 'legacy_ownership_review (idempotent ids: <collection>__<docId>)',
  applied: { patched: 0, reviewWritten: 0 }
};
const patchesByCollection = new Map();
const reviewEntries = [];

for (const name of collectionNames) {
  const spec = CO.OWNER_SPECS[name];
  const fields = [...new Set([spec.canonical, ...spec.aliases, ...CO.EMAIL_OWNER_FIELDS, 'legacyOwnership'])];
  let query = db.collection(name).select(...fields);
  if (limitPerCollection > 0) query = query.limit(limitPerCollection);
  const snap = await query.get();
  const stats = { total: snap.size, toPatch: 0, alreadyOk: 0, review: 0, byStatus: {}, patchSample: [], reviewSample: [] };
  const patches = [];
  for (const doc of snap.docs) {
    const raw = doc.data() || {};
    const { data, mapped } = applyUidMap(raw, spec, uidMap);
    const cls = CO.classifyRecordOwnership(data, spec, { validUids, emailToUid });
    stats.byStatus[cls.status] = (stats.byStatus[cls.status] || 0) + 1;
    const patch = CO.buildReconcilePatch(data, spec, cls, { nowIso, by: CO.RECONCILE_VERSION });
    if (patch) {
      stats.toPatch++;
      patches.push({ id: doc.id, patch });
      if (stats.patchSample.length < 5) stats.patchSample.push({ id: doc.id, from: cls.status, via: cls.via, patchKeys: Object.keys(patch), uidMapApplied: mapped });
    } else if (cls.status === 'canonical') {
      stats.alreadyOk++;
    } else {
      stats.review++;
      const entry = {
        collection: name, docId: doc.id, status: cls.status,
        candidates: cls.candidates, emails: cls.emailCandidates,
        uidMapApplied: mapped, detectedAt: nowIso
      };
      reviewEntries.push(entry);
      if (stats.reviewSample.length < 5) stats.reviewSample.push(entry);
    }
  }
  patchesByCollection.set(name, patches);
  report.collections[name] = stats;
}

if (apply) {
  let batch = db.batch();
  let ops = 0;
  const flushBatch = async () => { if (ops > 0) { await batch.commit(); batch = db.batch(); ops = 0; } };
  for (const [name, patches] of patchesByCollection) {
    for (const { id, patch } of patches) {
      batch.set(db.collection(name).doc(id), patch, { merge: true }); // merge: kamwe kufuta fields nyingine
      report.applied.patched++;
      if (++ops >= 400) await flushBatch();
    }
  }
  for (const entry of reviewEntries) {
    const ref = db.collection('legacy_ownership_review').doc(`${entry.collection}__${entry.docId}`);
    batch.set(ref, entry); // idempotent: doc id imetulia, kuendesha tena ni set ile ile
    report.applied.reviewWritten++;
    if (++ops >= 400) await flushBatch();
  }
  await flushBatch();
} else {
  console.error('DRY-RUN: hakuna kilichoandikwa. Kuandika kunahitaji --apply (na idhini maalum kwenye production).');
}

const output = JSON.stringify(report, null, 2);
if (value('--report')) fs.writeFileSync(value('--report'), output);
console.log(output);
