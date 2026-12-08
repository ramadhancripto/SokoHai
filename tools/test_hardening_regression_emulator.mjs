/**
 * [HARDENING 2026-12-07] Comprehensive Emulator Integration Regression Suite.
 *
 * Tests against the REAL Firebase Firestore & Auth emulators (no mocked DB):
 *   1. A1/A2 — Listing contact PII protection + private/contact subcollections + tightened validService
 *              + finance_reconcile_reports admin read-only rule.
 *   2. A3    — Scalable >260 transport provider & >260 service provider matching (beyond old limit(250)),
 *              deterministic sort tie-breaks, batched user hydration.
 *   3. A4    — Transport & Services rate-limit buckets + native Timestamp ttlAt + clientErrorReport
 *              viewportBucket/isMobile/ttlAt/PII scrubbing.
 *   4. B4    — Manual ward fallback (`__other__` + validated `wardCustom`) & rejection of URLs/emails/phones.
 *   5. B7    — Automated expiry sweep of stale open service requests (via existing routing.js sweep).
 *   6. B8    — `'services'` web push notification category mapping & preference update.
 *   7. D1    — Daily read-only financial reconciliation (clean + discrepancy detection + ZERO balance
 *              mutation + idempotent same-day retry with no duplicate admin alerts).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.GCLOUD_PROJECT = process.env.GCLOUD_PROJECT || 'demo-sokohai';
process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085';
process.env.FIREBASE_AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
process.env.SUPER_ADMIN_EMAILS = process.env.SUPER_ADMIN_EMAILS || 'admin@sokohai.test';

const req = createRequire(path.join(ROOT, 'functions', 'index.js'));
// IMPORTANT: require functions/index.js BEFORE admin.initializeApp() to avoid duplicate-app
const fns = req(path.join(ROOT, 'functions', 'index.js'));
const admin = req('firebase-admin');
const { _testing: tmTest } = req(path.join(ROOT, 'functions', 'transport-matching.js'));
const { _testing: smTest } = req(path.join(ROOT, 'functions', 'services-market.js'));
const routingMod = req(path.join(ROOT, 'functions', 'routing.js'));
const pushMod = req(path.join(ROOT, 'functions', 'push.js'));
const H = req(path.join(ROOT, 'functions', 'shared', 'admin-hierarchy.js'));

const db = admin.firestore();
const FS_BASE = `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/${process.env.GCLOUD_PROJECT}/databases/(default)/documents`;
const AUTH_BASE = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1`;

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log('  PASS', name);
  } catch (e) {
    failed++;
    console.error('  FAIL', name, '->', e && e.message ? e.message : e);
  }
}

async function clearDb() {
  const r = await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${process.env.GCLOUD_PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  assert.equal(r.ok, true, 'clear firestore emulator');
}

async function makeAuthToken(email, claims = {}) {
  const signUp = await fetch(`${AUTH_BASE}/accounts:signUp?key=fake-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'Password123!', returnSecureToken: true })
  }).then((r) => r.json());
  let uid = signUp.localId;
  if (!uid) {
    const signIn = await fetch(`${AUTH_BASE}/accounts:signInWithPassword?key=fake-key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'Password123!', returnSecureToken: true })
    }).then((r) => r.json());
    uid = signIn.localId;
  }
  await admin.auth().updateUser(uid, { emailVerified: true });
  if (Object.keys(claims).length) await admin.auth().setCustomUserClaims(uid, claims);
  const fresh = await fetch(`${AUTH_BASE}/accounts:signInWithPassword?key=fake-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'Password123!', returnSecureToken: true })
  }).then((r) => r.json());
  return { uid, idToken: fresh.idToken, email };
}

function toFsVal(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFsVal) } };
  if (typeof v === 'object') {
    const fields = {};
    for (const [k, val] of Object.entries(v)) fields[k] = toFsVal(val);
    return { mapValue: { fields } };
  }
  return { stringValue: String(v) };
}

async function restCreate(colPath, docId, data, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const fields = {};
  for (const [k, v] of Object.entries(data)) fields[k] = toFsVal(v);
  return fetch(`${FS_BASE}/${colPath}?documentId=${encodeURIComponent(docId)}`, {
    method: 'POST', headers, body: JSON.stringify({ fields })
  });
}

async function restPatch(docPath, data, maskKeys, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const fields = {};
  for (const [k, v] of Object.entries(data)) fields[k] = toFsVal(v);
  const qs = maskKeys.map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
  return fetch(`${FS_BASE}/${docPath}?${qs}`, {
    method: 'PATCH', headers, body: JSON.stringify({ fields })
  });
}

async function restGet(docPath, token) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(`${FS_BASE}/${docPath}`, { method: 'GET', headers });
}

const callFn = (fn, data, auth) => fn.run({ data, auth: auth ? { uid: auth.uid, token: { email: auth.email, email_verified: true } } : undefined });

console.log('=== SOKOHAI HARDENING REGRESSION SUITE (EMULATOR) ===');
await clearDb();

// Ensure system/launch is open for delivery & escrow
await db.doc('system/launch').set({ delivery: true, escrow: true, checkout: true, wallet: true, scope: 'full' });

const ts = Date.now();
const owner = await makeAuthToken(`owner_${ts}@sokohai.test`);
const other = await makeAuthToken(`other_${ts}@sokohai.test`);
const adminU = await makeAuthToken(`admin_${ts}@sokohai.test`, { admin: true, isAdmin: true });
await db.doc(`users/${owner.uid}`).set({ name: 'Owner Demo', role: 'user', walletBalance: 0 });
await db.doc(`users/${other.uid}`).set({ name: 'Other Demo', role: 'user', walletBalance: 0 });
await db.doc(`users/${adminU.uid}`).set({ name: 'Admin Demo', role: 'admin', walletBalance: 0 });

// ---------- 1. A1/A2 FIRESTORE RULES ----------
await test('A1: public services/drivers/transport_profiles/logistics_companies reject contact PII on create', async () => {
  for (const [col, extra] of [
    ['services', { title: 'Fundi Bomba', price: 25000, userId: owner.uid, phone: '+255712000111' }],
    ['drivers', { name: 'Canter Mwanza', userId: owner.uid, contact: '+255712000222' }],
    ['transport_profiles', { name: 'Fast Cargo', userId: owner.uid, whatsapp: '+255712000333' }],
    ['logistics_companies', { name: 'TZ Freight', userId: owner.uid, email: 'leak@company.tz' }]
  ]) {
    const r = await restCreate(col, `pii_${col}_${ts}`, extra, owner.idToken);
    assert.equal(r.status, 403, `${col} should deny PII on create (got ${r.status})`);
  }
});

await test('A1: clean listings succeed + private/contact is owner/admin-only', async () => {
  const rSvc = await restCreate('services', `svc_ok_${ts}`, {
    userId: owner.uid, title: 'Fundi Umeme Dar', price: 30000, category: 'CAT-SVC-1', region: 'Dar es Salaam'
  }, owner.idToken);
  assert.equal(rSvc.status, 200, `clean service create (${rSvc.status})`);

  const rDrv = await restCreate('drivers', `drv_ok_${ts}`, {
    userId: owner.uid, name: 'Bajaji Kinondoni', fromRegion: 'Dar es Salaam', availabilityStatus: 'available'
  }, owner.idToken);
  assert.equal(rDrv.status, 200, `clean driver create (${rDrv.status})`);

  const rPriv = await restCreate(`drivers/drv_ok_${ts}/private`, 'contact', {
    phone: '+255712999888', updatedAt: new Date().toISOString()
  }, owner.idToken);
  assert.equal(rPriv.status, 200, `owner writes private/contact (${rPriv.status})`);

  assert.equal((await restGet(`drivers/drv_ok_${ts}/private/contact`, owner.idToken)).status, 200, 'owner reads own private/contact');
  assert.equal((await restGet(`drivers/drv_ok_${ts}/private/contact`, adminU.idToken)).status, 200, 'admin reads private/contact');
  assert.equal((await restGet(`drivers/drv_ok_${ts}/private/contact`, other.idToken)).status, 403, 'other user DENIED private/contact');
  assert.equal((await restGet(`drivers/drv_ok_${ts}/private/contact`, null)).status, 403, 'anon DENIED private/contact');
});

await test('A1: legacy doc update can keep/strip old contact, cannot add new phone', async () => {
  await db.doc(`drivers/legacy_${ts}`).set({ userId: owner.uid, name: 'Legacy Truck', contact: '+255700111222' });
  const addPhone = await restPatch(`drivers/legacy_${ts}`, { phone: '+255799000111' }, ['phone'], owner.idToken);
  assert.equal(addPhone.status, 403, 'adding new phone on update denied');
  const rename = await restPatch(`drivers/legacy_${ts}`, { name: 'Legacy Truck Updated' }, ['name'], owner.idToken);
  assert.equal(rename.status, 200, 'updating non-contact field on legacy doc allowed');
});

await test('A2: tightened validService rejects blank title, >140-char title, negative/zero price', async () => {
  assert.equal((await restCreate('services', `bad1_${ts}`, { userId: owner.uid, title: '   ', price: 100 }, owner.idToken)).status, 403, 'blank whitespace title');
  assert.equal((await restCreate('services', `bad2_${ts}`, { userId: owner.uid, title: 'A'.repeat(141), price: 100 }, owner.idToken)).status, 403, 'title > 140');
  assert.equal((await restCreate('services', `bad3_${ts}`, { userId: owner.uid, title: 'Valid', price: -5 }, owner.idToken)).status, 403, 'negative price');
  assert.equal((await restCreate('services', `bad4_${ts}`, { userId: owner.uid, title: 'Valid', price: 0 }, owner.idToken)).status, 403, 'zero price');
});

await test('D1-rule: finance_reconcile_reports is admin read-only', async () => {
  await db.doc('finance_reconcile_reports/2026-12-07').set({ status: 'clean', findingsCount: 0 });
  assert.equal((await restGet('finance_reconcile_reports/2026-12-07', null)).status, 403, 'anon denied');
  assert.equal((await restGet('finance_reconcile_reports/2026-12-07', owner.idToken)).status, 403, 'user denied');
  assert.equal((await restGet('finance_reconcile_reports/2026-12-07', adminU.idToken)).status, 200, 'admin allowed read');
  assert.equal((await restCreate('finance_reconcile_reports', '2026-12-08', { status: 'fake' }, adminU.idToken)).status, 403, 'admin denied client write');
});

// ---------- 2. A3 SCALABLE MATCHING (>260 DOCS) ----------
await test('A3: transport matching finds ALL 5 matching Mwanza providers beyond 265 earlier non-matching docs (270 total)', async () => {
  // Batch-insert 265 Dar/Arusha drivers + 5 Mwanza drivers using deterministic IDs sorted AFTER the 265
  const writer = db.bulkWriter();
  for (let i = 0; i < 265; i++) {
    const id = `a_filler_${String(i).padStart(4, '0')}`;
    const uid = `u_fill_${i}`;
    const idx = H.buildTransportIndexFields({
      fromRegion: i % 2 === 0 ? 'Arusha' : 'Dodoma',
      toRegion: 'Tanga',
      vehicleType: 'Truck',
      availabilityStatus: 'available',
      capacityKg: 3000
    });
    writer.set(db.doc(`drivers/${id}`), Object.assign({ userId: uid, name: `Filler ${i}`, fromRegion: i % 2 === 0 ? 'Arusha' : 'Dodoma', vehicleType: 'Truck', capacityKg: 3000 }, idx));
  }
  const targetIds = [];
  for (let j = 0; j < 5; j++) {
    const id = `z_mwanza_${String(j).padStart(2, '0')}`;
    const uid = `u_mwz_${j}`;
    targetIds.push(id);
    const idx = H.buildTransportIndexFields({
      fromRegion: 'Mwanza',
      fromDistrict: 'Nyamagana MC',
      toRegion: 'Shinyanga',
      vehicleType: 'Truck',
      availabilityStatus: 'available',
      capacityKg: 5000
    });
    writer.set(db.doc(`users/${uid}`), { name: `Mwanza Driver ${j}`, rating: 4.5, isVerified: true });
    writer.set(db.doc(`drivers/${id}`), Object.assign({ userId: uid, name: `Mwanza Truck ${j}`, fromRegion: 'Mwanza', fromDistrict: 'Nyamagana MC', toRegion: 'Shinyanga', vehicleType: 'Truck', capacityKg: 5000 }, idx));
  }
  await writer.close();

  const res = await callFn(fns.deliverySubmitRequest, {
    requestMode: 'open_request',
    cargoName: 'Mchele Magunia 10',
    cargoDescription: 'Mizigo ya chakula kutoka Mwanza kwenda Shinyanga',
    cargoWeightKg: 1000,
    vehicleType: 'Truck',
    fare: 150000,
    pickup: { country: 'TZ', region: 'Mwanza', district: 'Nyamagana MC', ward: '' },
    destination: { country: 'TZ', region: 'Shinyanga', district: 'Shinyanga MC', ward: '' }
  }, owner);
  assert.equal(res.matchedCount, 5, `expected all 5 Mwanza providers matched beyond 250 cap (got ${res.matchedCount})`);
  assert.equal(res.notifiedCount, 5, 'all 5 matched Mwanza drivers notified');
  const offersSnap = await db.collection('delivery_offers').where('rideId', '==', res.rideId).get();
  const matchedPostIds = new Set(offersSnap.docs.map((d) => d.data().providerPostId || d.data().postId || d.data().agentId));
  for (let j = 0; j < 5; j++) {
    assert.equal(matchedPostIds.has(`z_mwanza_0${j}`) || matchedPostIds.has(`u_mwz_${j}`), true, `missing Mwanza driver ${j} beyond 250 cap`);
  }
});

await test('A3: service matching finds ALL 4 matching Mbeya plumbing providers beyond 262 filler services (266 total)', async () => {
  const writer = db.bulkWriter();
  for (let i = 0; i < 262; i++) {
    const id = `a_sfill_${String(i).padStart(4, '0')}`;
    const idx = H.buildServiceIndexFields({ region: 'Arusha', category: 'catering', availabilityStatus: 'available' });
    writer.set(db.doc(`services/${id}`), Object.assign({ userId: `us_f_${i}`, title: `Catering ${i}`, region: 'Arusha', category: 'catering', price: 50000 }, idx));
  }
  const targetSvcIds = [];
  for (let j = 0; j < 4; j++) {
    const id = `z_mbeya_plumb_${j}`;
    const uid = `us_mbeya_${j}`;
    targetSvcIds.push(id);
    const idx = H.buildServiceIndexFields({ region: 'Mbeya', district: 'Mbeya CC', category: 'plumbing', availabilityStatus: 'available' });
    writer.set(db.doc(`users/${uid}`), { name: `Fundi Mbeya ${j}`, rating: 4.8 });
    writer.set(db.doc(`services/${id}`), Object.assign({ userId: uid, title: `Fundi Bomba Mbeya ${j}`, region: 'Mbeya', district: 'Mbeya CC', category: 'plumbing', price: 35000 }, idx));
  }
  await writer.close();

  const res = await callFn(fns.serviceSubmitRequest, {
    title: 'Kurekebisha bomba Mbeya',
    category: 'plumbing',
    description: 'Bomba la jikoni linavuja',
    budget: 40000,
    requestMode: 'open',
    location: { country: 'TZ', region: 'Mbeya', district: 'Mbeya CC', ward: '' }
  }, owner);
  assert.equal(res.matchedCount, 4, `expected all 4 Mbeya plumbers matched (got ${res.matchedCount})`);
  assert.equal(res.notifiedCount, 4, 'all 4 matched providers notified');
});

// ---------- 3. B4 MANUAL WARD FALLBACK ----------
await test('B4: manual ward (__other__ + validated wardCustom) accepted; URL/email/phone rejected', async () => {
  const okLoc = H.validateAdminLocation({
    country: 'TZ', region: 'Dar es Salaam', district: 'Ubungo MC', ward: '__other__', wardCustom: 'Kibamba Juu'
  });
  assert.equal(okLoc.ok, true, 'valid manual ward');
  assert.equal(okLoc.location.ward, 'Kibamba Juu');
  assert.equal(okLoc.location.wardSource, 'manual');

  for (const bad of ['https://spam.tz', 'me@evil.com', '+255712345678', 'X', 'A'.repeat(65)]) {
    const r = H.validateAdminLocation({
      country: 'TZ', region: 'Dar es Salaam', district: 'Ubungo MC', ward: '__other__', wardCustom: bad
    });
    assert.equal(r.ok, false, `should reject unsafe manual ward: ${bad}`);
  }

  // End-to-end through serviceSubmitRequest callable
  const res = await callFn(fns.serviceSubmitRequest, {
    title: 'Umeme Kibamba Juu',
    category: 'electrical',
    description: 'Marekebisho ya soketi',
    budget: 25000,
    requestMode: 'open',
    location: { country: 'TZ', region: 'Dar es Salaam', district: 'Ubungo MC', ward: '__other__', wardCustom: 'Kibamba Juu' }
  }, other);
  const saved = (await db.doc(`requests/${res.requestId}`).get()).data();
  assert.equal(saved.location.ward, 'Kibamba Juu');
  assert.equal(saved.location.wardSource, 'manual');
});

// ---------- 4. B7 EXPIRED OPEN SERVICE REQUEST SWEEP ----------
await test('B7: runOfferExpirySweep expires stale open service requests, marks canRepost, keeps accepted intact', async () => {
  const pastIso = new Date(Date.now() - 3600 * 1000).toISOString();
  const reqOpenId = `req_exp_${ts}`;
  const reqAccId = `req_acc_${ts}`;
  await db.doc(`requests/${reqOpenId}`).set({
    kind: 'service', senderId: owner.uid, title: 'Fundi Rangi', status: 'quoted',
    assignedProviderId: null, expiresAt: pastIso, createdAt: pastIso
  });
  await db.doc(`offers/off_exp_${ts}`).set({
    requestId: reqOpenId, buyerId: owner.uid, providerId: other.uid, status: 'pending', proposedPrice: 50000
  });
  await db.doc(`requests/${reqAccId}`).set({
    kind: 'service', senderId: owner.uid, title: 'Fundi Kazi Inaendelea', status: 'accepted',
    assignedProviderId: other.uid, expiresAt: pastIso, createdAt: pastIso
  });

  await fns.deliveryOfferExpirySweep.run({});
  const openAfter = (await db.doc(`requests/${reqOpenId}`).get()).data();
  assert.equal(openAfter.status, 'expired');
  assert.equal(openAfter.canRepost, true);
  assert.equal((await db.doc(`offers/off_exp_${ts}`).get()).data().status, 'expired');
  assert.equal((await db.doc(`requests/${reqAccId}`).get()).data().status, 'accepted', 'accepted request untouched');

  const notifSnap = await db.collection('notifications').where('userId', '==', owner.uid).where('type', '==', 'service_request_expired').get();
  assert.ok(notifSnap.size >= 1, 'service_request_expired notification emitted');
});

// ---------- 5. A4 RATE LIMITS & TTL + CLIENT ERROR TELEMETRY ----------
await test('A4: rate_limits writes native Timestamp ttlAt and enforces per-user cap on service_request', async () => {
  const spammer = await makeAuthToken(`spam_${ts}@sokohai.test`);
  await db.doc(`users/${spammer.uid}`).set({ name: 'Spammer', role: 'user', walletBalance: 0 });
  let hitLimit = false;
  for (let i = 0; i < 12; i++) {
    try {
      await callFn(fns.serviceSubmitRequest, {
        title: `Test Usafi ${i}`, category: 'cleaning', description: 'Nahitaji usafi wa nyumba nzima', budget: 10000, requestMode: 'open',
        location: { country: 'TZ', region: 'Tanga', district: 'Tanga CC', ward: '' }
      }, spammer);
    } catch (e) {
      if (e && (e.code === 'resource-exhausted' || /resource-exhausted/i.test(String(e.message)))) {
        hitLimit = true;
        break;
      }
      throw e;
    }
  }
  assert.equal(hitLimit, true, 'service_request should hit rate limit by attempt 11');
  const rlSnap = await db.collection('rate_limits').limit(20).get();
  assert.ok(rlSnap.size >= 1, 'rate_limits collection populated');
  const rlMatch = rlSnap.docs.find((d) => String(d.data().bucket || d.id).includes('service_request') && Number(d.data().count || 0) >= 11) || rlSnap.docs[0];
  assert.ok(rlMatch, 'rate_limits doc found');
  const rlDoc = rlMatch.data();
  assert.ok(Number(rlDoc.count || 0) >= 11, `expected count >= 11 (got ${rlDoc.count})`);
  assert.ok(rlDoc.ttlAt && typeof rlDoc.ttlAt.toDate === 'function', 'ttlAt is a Firestore Timestamp');
  assert.ok(typeof rlDoc.expiresAt === 'string', 'expiresAt ISO string preserved');
});

await test('A4/D2: clientErrorReport stores viewportBucket, isMobile, ttlAt Timestamp and scrubs PII', async () => {
  const r = await fns.clientErrorReport.run({
    data: {
      kind: 'error',
      message: 'Failed for user secret@example.tz phone +255712345678',
      source: 'js/app/01-market.js',
      line: 42,
      page: '/',
      viewportWidth: 390,
      appVersion: '2026-12-07',
      userAgent: 'Mozilla/5.0 Mobile'
    },
    auth: { uid: owner.uid, token: { email: owner.email, email_verified: true } },
    rawRequest: { ip: '127.0.0.1' }
  });
  assert.equal(r.ok, true);
  const ceSnap = await db.collection('client_errors').limit(10).get();
  assert.ok(ceSnap.size >= 1, 'client_errors doc stored');
  const ce = ceSnap.docs[0].data();
  assert.equal(ce.isMobile, true);
  assert.equal(ce.viewportBucket, 'xs_phone');
  assert.ok(ce.ttlAt && typeof ce.ttlAt.toDate === 'function', 'client_errors.ttlAt is Timestamp');
  assert.ok(!String(ce.message || '').includes('secret@example.tz'), 'email scrubbed');
});

// ---------- 6. B8 PUSH SERVICES CATEGORY ----------
await test('B8: push module recognizes services category & pushSetPrefs toggles it', async () => {
  const res = await callFn(fns.pushSetPrefs, { categories: { services: false } }, owner);
  assert.equal(res.ok, true);
  assert.equal(res.prefs.categories.services, false, 'services category persisted false in response');
  assert.equal(res.prefs.categories.orders, true, 'other categories stay default true');
  const prefSnap = await db.doc(`push_prefs/${owner.uid}`).get();
  assert.equal(prefSnap.data().categories.services, false, 'push_prefs/{uid} persisted false');
  if (pushMod._testing && typeof pushMod._testing.categoryOf === 'function') {
    assert.equal(pushMod._testing.categoryOf({ type: 'service_offer_received' }), 'services');
    assert.equal(pushMod._testing.categoryOf({ type: 'service_request_expired' }), 'services');
  }
});

// ---------- 7. D1 DAILY READ-ONLY FINANCIAL RECONCILIATION ----------
await test('D1: financeReconcileDaily clean run + discrepancy run (read-only, zero mutation, idempotent alert)', async () => {
  const dateKeyClean = '2026-12-06';
  const cleanRep = await fns._financeReconcileForTest.runDailyReconcile({ db, dateKey: dateKeyClean });
  assert.equal(cleanRep.status, 'clean');
  assert.equal(cleanRep.findingsCount, 0);
  assert.equal(cleanRep.readOnly, true);

  // Inject deliberate walletBalance mismatch: 50,000 TSh with NO ledger rows
  await db.doc(`users/${owner.uid}`).update({ walletBalance: 50000 });
  const dateKeyBad = '2026-12-07';
  const bad1 = await fns._financeReconcileForTest.runDailyReconcile({ db, dateKey: dateKeyBad });
  assert.equal(bad1.status, 'discrepancies_found');
  assert.equal(bad1.byCode.BALANCE_MISMATCH, 1);
  assert.equal(bad1.alertsCreated, 1, 'exactly 1 admin notified');
  // STRICT READ-ONLY CHECK: balance MUST still be 50000
  assert.equal((await db.doc(`users/${owner.uid}`).get()).data().walletBalance, 50000, 'balance MUST NOT be auto-adjusted');

  // Re-run same day -> strictly idempotent, ZERO duplicate notifications
  const bad2 = await fns._financeReconcileForTest.runDailyReconcile({ db, dateKey: dateKeyBad });
  assert.equal(bad2.runCount, 2);
  assert.equal(bad2.alertsCreated, 0, 'no duplicate admin alert on same-day retry');
  const alerts = await db.collection('notifications').where('type', '==', 'payment_reconcile_alert').where('reportId', '==', dateKeyBad).get();
  assert.equal(alerts.size, 1, 'exactly 1 alert doc exists in Firestore');

  // Heartbeat in system_jobs/financeReconcile
  const hb = (await db.doc('system_jobs/financeReconcile').get()).data();
  assert.equal(hb.lastStatus, 'discrepancies_found');
  assert.equal(hb.lastDateKey, dateKeyBad);

  // Restore clean balance
  await db.doc(`users/${owner.uid}`).update({ walletBalance: 0 });
});

console.log(`\nHARDENING REGRESSION SUITE: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
