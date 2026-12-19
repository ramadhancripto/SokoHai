#!/usr/bin/env node
/**
 * End-to-End Multi-User Emulator Test:
 *   1. Shared Admin Hierarchy & Deterministic Matching (shared/admin-hierarchy.js)
 *   2. Transport Request & Location-Based Matching (5 Cloud Functions + expiry sweep + rules)
 *   3. Two-Way Services Marketplace (4 Cloud Functions + dual-role provider-as-seeker + rules)
 *
 * Requires Firestore emulator on 127.0.0.1:8085 and Auth emulator on 127.0.0.1:9099.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');

process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085';
process.env.FIREBASE_AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
process.env.GCLOUD_PROJECT = process.env.GCLOUD_PROJECT || 'sokohai-app';

const hier = require(path.join(root, 'shared/admin-hierarchy.js'));
const funcs = require(path.join(root, 'functions/index.js'));
const transportMod = require(path.join(root, 'functions/transport-matching.js'));
const admin = require(path.join(root, 'functions/node_modules/firebase-admin'));
const db = admin.firestore();

const AUTH_HOST = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`;
const FS_HOST = `http://${process.env.FIRESTORE_EMULATOR_HOST}`;
const PROJECT = process.env.GCLOUD_PROJECT;

let passed = 0;
const fails = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log('  PASS', name);
  } catch (e) {
    fails.push({ name, err: e && (e.stack || e.message || String(e)) });
    console.log('  FAIL', name, '→', e && e.message);
  }
}

/* Helper: invoke Firebase Functions v2 callable handler directly with auth context */
async function callFn(fnExport, data, uid, tokenExtra = {}) {
  const req = {
    data,
    auth: uid ? { uid, token: { uid, email: `${uid}@test.local`, ...tokenExtra } } : null
  };
  return await fnExport.run(req);
}

/* Helper: sign up / get ID token from Auth emulator for real Firestore Rules checks */
async function getIdToken(email, password = 'Password123!') {
  const res = await fetch(`${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true })
  });
  const j = await res.json();
  if (j.idToken) return { uid: j.localId, token: j.idToken };
  const res2 = await fetch(`${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true })
  });
  const j2 = await res2.json();
  if (!j2.idToken) throw new Error('Auth emulator failed: ' + JSON.stringify(j2));
  return { uid: j2.localId, token: j2.idToken };
}

async function fsGet(docPath, idToken) {
  const r = await fetch(`${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents/${docPath}`, {
    headers: idToken ? { authorization: `Bearer ${idToken}` } : {}
  });
  return { status: r.status, ok: r.ok, body: await r.json().catch(() => ({})) };
}

async function fsPatch(docPath, fields, maskPaths, idToken) {
  const qs = maskPaths.map(p => `updateMask.fieldPaths=${encodeURIComponent(p)}`).join('&');
  const r = await fetch(`${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents/${docPath}?${qs}`, {
    method: 'PATCH',
    headers: {
      'content-type': 'application/json',
      ...(idToken ? { authorization: `Bearer ${idToken}` } : {})
    },
    body: JSON.stringify({ fields })
  });
  return { status: r.status, ok: r.ok, body: await r.json().catch(() => ({})) };
}

async function main() {
  console.log('\n=== A. Shared Admin Hierarchy & Matcher ===');
  await test('31 TZ regions, DSM alias, cascading districts & wards', () => {
    const regions = hier.listRegions('TZ');
    assert.equal(regions.length, 31, `expected 31 regions, got ${regions.length}`);
    assert.equal(hier.resolveRegion('dsm'), 'Dar es Salaam');
    const dists = hier.listDistricts('Dar es Salaam');
    assert.ok(dists.includes('Kinondoni') && dists.includes('Ilala'));
    const wards = hier.listWards('Kinondoni');
    assert.ok(wards.includes('Mwenge'));
  });

  await test('validateAdminLocation rejects invalid region & mismatched district', () => {
    const badR = hier.validateAdminLocation({ region: 'Atlantis', district: 'Foo' }, { strictRegion: true });
    assert.equal(badR.ok, false);
    const badD = hier.validateAdminLocation({ region: 'Dar es Salaam', district: 'Arusha City' }, { strictRegion: true, requireDistrict: true });
    assert.equal(badD.ok, false);
    const okLoc = hier.validateAdminLocation({ region: 'dsm', district: 'kinondoni', ward: 'Mwenge' }, { strictRegion: true, requireDistrict: true });
    assert.equal(okLoc.ok, true);
    assert.equal(okLoc.location.region, 'Dar es Salaam');
    assert.equal(okLoc.location.district, 'Kinondoni');
    assert.equal(okLoc.location.ward, 'Mwenge');
  });

  await test('parseCapacityKg & vehicle compatibility matrix', () => {
    assert.equal(hier.parseCapacityKg('2.5 tons'), 2500);
    assert.equal(hier.parseCapacityKg('500 kg'), 500);
    assert.equal(hier.vehiclesCompatible('Truck', 'Canter'), true);
    assert.equal(hier.vehiclesCompatible('Truck', 'Bodaboda'), false);
    assert.equal(hier.vehiclesCompatible('Motorcycle', 'Bajaj'), false);
  });

  // Clear emulator Firestore before multi-user seed
  await fetch(`${FS_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  // Ensure delivery feature flag is enabled for full transport tests
  await db.doc('system/launch').set({ delivery: true, escrow: true, checkout: true, scope: 'full' });

  const cust = await getIdToken(`cust_${Date.now()}@test.local`);
  const p1 = await getIdToken(`drv1_${Date.now()}@test.local`);
  const p2 = await getIdToken(`drv2_${Date.now()}@test.local`);
  const p3 = await getIdToken(`drv3_${Date.now()}@test.local`);
  const p4 = await getIdToken(`drv4_${Date.now()}@test.local`);
  const p5 = await getIdToken(`drv5_${Date.now()}@test.local`);

  // Seed user docs + drivers
  await Promise.all([
    db.doc(`users/${cust.uid}`).set({ fullName: 'Mteja Halisi', phone: '0711000001' }),
    db.doc(`users/${p1.uid}`).set({ fullName: 'Dereva P1 Canter', phone: '0711000002' }),
    db.doc(`users/${p2.uid}`).set({ fullName: 'Dereva P2 Fuso', phone: '0711000003' }),
    db.doc(`users/${p3.uid}`).set({ fullName: 'Dereva P3 Mwanza', phone: '0711000004' }),
    db.doc(`users/${p4.uid}`).set({ fullName: 'Dereva P4 Bajaj', phone: '0711000005' }),
    db.doc(`users/${p5.uid}`).set({ fullName: 'Dereva P5 Offline', phone: '0711000006' }),
    // P1: matches Dar->Arusha, Canter 3000kg, available
    db.collection('drivers').doc('drv_p1').set({
      userId: p1.uid, driverName: 'Dereva P1 Canter', company: 'Kilimanjaro Cargo',
      fromRegion: 'Dar es Salaam', toRegion: 'Arusha', fromDistrict: 'Kinondoni', toDistrict: 'Arusha City',
      vehicleType: 'Canter', maxWeight: '3000 kg', capacityKg: 3000,
      serviceCategories: ['Cargo', 'Freight'], availabilityStatus: 'available', online: true, available: true, rating: 4.8
    }),
    // P2: matches Dar->Arusha, Fuso 5000kg, available
    db.collection('drivers').doc('drv_p2').set({
      userId: p2.uid, driverName: 'Dereva P2 Fuso', company: 'Arusha Express',
      fromRegion: 'Dar es Salaam', toRegion: 'Arusha',
      vehicleType: 'Fuso', maxWeight: '5 tons', capacityKg: 5000,
      serviceCategories: ['Cargo', 'Freight'], availabilityStatus: 'available', online: true, available: true, rating: 4.6
    }),
    // P3: WRONG corridor (Mwanza->Mbeya)
    db.collection('drivers').doc('drv_p3').set({
      userId: p3.uid, driverName: 'Dereva P3 Mwanza',
      fromRegion: 'Mwanza', toRegion: 'Mbeya',
      vehicleType: 'Canter', capacityKg: 4000,
      serviceCategories: ['Cargo'], availabilityStatus: 'available', online: true, available: true
    }),
    // P4: WRONG capacity & vehicle (Bajaj 200kg)
    db.collection('drivers').doc('drv_p4').set({
      userId: p4.uid, driverName: 'Dereva P4 Bajaj',
      fromRegion: 'Dar es Salaam', toRegion: 'Arusha',
      vehicleType: 'Bajaj', capacityKg: 200,
      serviceCategories: ['Cargo'], availabilityStatus: 'available', online: true, available: true
    }),
    // P5: OFFLINE
    db.collection('drivers').doc('drv_p5').set({
      userId: p5.uid, driverName: 'Dereva P5 Offline',
      fromRegion: 'Dar es Salaam', toRegion: 'Arusha',
      vehicleType: 'Canter', capacityKg: 3500,
      serviceCategories: ['Cargo'], availabilityStatus: 'offline', online: false, available: false
    })
  ]);

  console.log('\n=== B. Transport Request & Location-Based Matching ===');
  let openRideId = '';
  let offerP1Id = '';
  let offerP2Id = '';

  await test('Open request matches ONLY eligible available providers (P1 & P2) and logs notification delivery', async () => {
    const res = await callFn(funcs.deliverySubmitRequest, {
      mode: 'open_request',
      pickup: { region: 'Dar es Salaam', district: 'Kinondoni', ward: 'Mwenge', addressNote: 'Mlimani gate' },
      destination: { region: 'Arusha', district: 'Arusha City', ward: 'Sekei' },
      reqCategory: 'Cargo',
      vehicleType: 'Truck',
      cargoName: 'Mashine za kusaga 3',
      cargoWeightKg: 1500,
      budgetFare: 260000,
      expiresInHours: 24,
      receiverPhone: '0755123456'
    }, cust.uid);

    assert.equal(res.ok, true);
    assert.equal(res.matchedCount, 2, `expected 2 matched (P1,P2), got ${res.matchedCount}`);
    assert.equal(res.notifiedCount, 2);
    assert.equal(res.notificationDelivery.delivered, 2);
    openRideId = res.rideId;

    const ride = (await db.doc(`ride_requests/${openRideId}`).get()).data();
    assert.deepEqual([...ride.matchedProviderIds].sort(), [p1.uid, p2.uid].sort());
    assert.equal(ride.status, 'searching');
    assert.equal(ride.pickup.region, 'Dar es Salaam');
    assert.equal(ride.destination.district, 'Arusha City');

    // Notifications persisted in Firestore for P1 & P2 only
    const n1 = await db.collection('notifications').where('userId', '==', p1.uid).where('rideId', '==', openRideId).get();
    const n2 = await db.collection('notifications').where('userId', '==', p2.uid).where('rideId', '==', openRideId).get();
    const n3 = await db.collection('notifications').where('userId', '==', p3.uid).where('rideId', '==', openRideId).get();
    assert.equal(n1.size, 1);
    assert.equal(n2.size, 1);
    assert.equal(n3.size, 0);
  });

  await test('Firestore Rules: matched providers read open ride; unmatched & private/contact blocked; server fields locked', async () => {
    const rP1 = await fsGet(`ride_requests/${openRideId}`, p1.token);
    assert.equal(rP1.status, 200, 'matched P1 should read open ride');
    const rP3 = await fsGet(`ride_requests/${openRideId}`, p3.token);
    assert.equal(rP3.status, 403, 'unmatched P3 must be blocked from reading open ride');

    // private/contact MUST be blocked for P1 before selection!
    const cP1 = await fsGet(`ride_requests/${openRideId}/private/contact`, p1.token);
    assert.equal(cP1.status, 403, 'private/contact must remain blocked before assignment');

    // Customer cannot tamper server-authoritative matchedProviderIds / selectedOfferId / quotesCount
    const tamper = await fsPatch(`ride_requests/${openRideId}`, {
      quotesCount: { integerValue: '99' }
    }, ['quotesCount'], cust.token);
    assert.equal(tamper.status, 403, 'client tamper of quotesCount must be rejected');
  });

  await test('Multiple providers submit quotes; unmatched P3 blocked; customer compares & atomically selects P2', async () => {
    const q1 = await callFn(funcs.deliverySubmitQuote, {
      rideId: openRideId, quotedPrice: 280000, pickupEta: 'Saa 2', deliveryEta: 'Kesho 14:00', note: 'Turubai ipo'
    }, p1.uid);
    assert.equal(q1.ok, true);
    offerP1Id = q1.offerId;

    const q2 = await callFn(funcs.deliverySubmitQuote, {
      rideId: openRideId, quotedPrice: 245000, pickupEta: 'Saa 1', deliveryEta: 'Kesho 12:00', note: 'Bei rafiki, nipo Mwenge'
    }, p2.uid);
    assert.equal(q2.ok, true);
    offerP2Id = q2.offerId;

    // Unmatched P3 rejected
    await assert.rejects(
      () => callFn(funcs.deliverySubmitQuote, { rideId: openRideId, quotedPrice: 100000, pickupEta: 'Now', deliveryEta: 'Later' }, p3.uid),
      /hukualikwa|not invited|permission/i
    );

    // Atomic selection of P2
    const sel = await callFn(funcs.deliverySelectQuote, { rideId: openRideId, offerId: offerP2Id }, cust.uid);
    assert.equal(sel.ok, true);
    assert.equal(sel.driverId, p2.uid);
    assert.equal(sel.agreedFare, 245000);
    assert.ok(sel.pickupToken && sel.pickupToken.startsWith('PK-'), 'expected PK-* pickupToken');

    const rideAfter = (await db.doc(`ride_requests/${openRideId}`).get()).data();
    assert.equal(rideAfter.status, 'accepted');
    assert.equal(rideAfter.driverId, p2.uid);
    assert.equal(rideAfter.selectedOfferId, offerP2Id);

    const o1 = (await db.doc(`delivery_offers/${offerP1Id}`).get()).data();
    const o2 = (await db.doc(`delivery_offers/${offerP2Id}`).get()).data();
    assert.equal(o2.status, 'accepted');
    assert.equal(o1.status, 'superseded');

    // Pickup custody token stored as SHA-256 hash
    // Pickup custody token matches existing deliveryAccept schema (hash on ride_requests + delivery_tokens doc)
    const tokDoc = (await db.doc(`delivery_tokens/${openRideId}_pickup`).get()).data();
    assert.ok(tokDoc && tokDoc.token === sel.pickupToken && tokDoc.tokenType === 'PICKUP_TOKEN' && tokDoc.status === 'pending', 'expected pending PICKUP_TOKEN doc');
    assert.ok(rideAfter.pickupTokenHash && rideAfter.pickupTokenHash.length === 64, 'expected 64-char SHA-256 pickupTokenHash on ride_requests');

    // Double-selection prevented atomically
    await assert.rejects(
      () => callFn(funcs.deliverySelectQuote, { rideId: openRideId, offerId: offerP1Id }, cust.uid),
      /tayari|already|accepted/i
    );

    // Post-assignment: P2 reads private/contact; P1 still blocked!
    const cP2 = await fsGet(`ride_requests/${openRideId}/private/contact`, p2.token);
    assert.equal(cP2.status, 200, 'assigned P2 should now read private/contact');
    const cP1After = await fsGet(`ride_requests/${openRideId}/private/contact`, p1.token);
    assert.equal(cP1After.status, 403, 'superseded P1 must remain blocked from private/contact');
  });

  await test('Direct request + reminder cooldown + availability toggle + expiry sweep + cancel', async () => {
    const dir = await callFn(funcs.deliverySubmitRequest, {
      mode: 'selected_provider',
      preferredProviderId: p1.uid,
      pickup: { region: 'Dar es Salaam', district: 'Ilala', ward: 'Kariakoo' },
      destination: { region: 'Arusha', district: 'Arusha City' },
      reqCategory: 'Parcel',
      cargoName: 'Bokisi la dawa',
      receiverPhone: '0755000999'
    }, cust.uid);
    assert.equal(dir.matchedCount, 1);
    assert.equal(dir.notifiedCount, 1);

    // First reminder succeeds
    const rem = await callFn(funcs.deliveryRemindProviders, { rideId: dir.rideId }, cust.uid);
    assert.equal(rem.remindedCount, 1);

    // Immediate second reminder blocked by cooldown
    await assert.rejects(
      () => callFn(funcs.deliveryRemindProviders, { rideId: dir.rideId }, cust.uid),
      /dakika|subiri|cooldown/i
    );

    // Availability switcher persists across drivers doc
    const av = await callFn(funcs.deliverySetProviderAvailability, { availabilityStatus: 'busy' }, p1.uid);
    assert.equal(av.availabilityStatus, 'busy');
    const d1 = (await db.doc('drivers/drv_p1').get()).data();
    assert.equal(d1.availabilityStatus, 'busy');
    await callFn(funcs.deliverySetProviderAvailability, { availabilityStatus: 'available' }, p1.uid);

    // Expiry sweep expires backdated open ride & offer
    const pastIso = new Date(Date.now() - 60_000).toISOString();
    await db.doc(`ride_requests/${dir.rideId}`).update({ expiresAt: pastIso });
    const swept = await transportMod._sweepExpiredOpenRides(Date.now());
    assert.ok(swept && swept.expiredCount >= 1, 'expected at least 1 expired ride swept');
    const dirAfter = (await db.doc(`ride_requests/${dir.rideId}`).get()).data();
    assert.equal(dirAfter.status, 'expired');

    // Cancellation cancels invited offers cleanly
    const toCancel = await callFn(funcs.deliverySubmitRequest, {
      mode: 'selected_provider', preferredProviderId: p1.uid,
      pickup: { region: 'Dar es Salaam', district: 'Ilala' },
      destination: { region: 'Arusha', district: 'Arusha City' },
      cargoName: 'Sanduku', receiverPhone: '0755111222'
    }, cust.uid);
    await callFn(funcs.deliveryCancel, { rideId: toCancel.rideId }, cust.uid);
    const cRide = (await db.doc(`ride_requests/${toCancel.rideId}`).get()).data();
    assert.equal(cRide.status, 'cancelled');
    const cOff = (await db.doc(`delivery_offers/${toCancel.rideId}_${p1.uid}`).get()).data();
    assert.equal(cOff.status, 'cancelled');
  });

  console.log('\n=== C. Two-Way Services Marketplace (Dual-Role) ===');
  const provA = await getIdToken(`svcA_${Date.now()}@test.local`);
  const provB = await getIdToken(`svcB_${Date.now()}@test.local`);
  const provC = await getIdToken(`svcC_${Date.now()}@test.local`);
  const buyerD = await getIdToken(`buyD_${Date.now()}@test.local`);

  await Promise.all([
    db.doc(`users/${provA.uid}`).set({ fullName: 'Fundi A Umeme', phone: '0722000001' }),
    db.doc(`users/${provB.uid}`).set({ fullName: 'Fundi B Bomba', phone: '0722000002' }),
    db.doc(`users/${provC.uid}`).set({ fullName: 'Fundi C Bomba', phone: '0722000003' }),
    db.doc(`users/${buyerD.uid}`).set({ fullName: 'Mteja D', phone: '0722000004' }),
    db.collection('services').doc('svc_a').set({
      userId: provA.uid, sellerName: 'Fundi A Umeme', title: 'Ufundi Umeme Majumbani',
      category: 'Fundi Umeme', region: 'Dar es Salaam', district: 'Kinondoni', status: 'active', serviceMode: 'physical'
    }),
    db.collection('services').doc('svc_b').set({
      userId: provB.uid, sellerName: 'Fundi B Bomba', title: 'Fundi Bomba Ilala & DSM',
      category: 'Fundi Bomba', region: 'Dar es Salaam', district: 'Ilala', status: 'active', serviceMode: 'physical'
    }),
    db.collection('services').doc('svc_c').set({
      userId: provC.uid, sellerName: 'Fundi C Bomba', title: 'Fundi Bomba Kinondoni',
      category: 'Fundi Bomba', region: 'Dar es Salaam', district: 'Kinondoni', status: 'active', serviceMode: 'physical'
    })
  ]);

  let dualReqId = '';
  let svcOffB = '';
  let svcOffC = '';
  let createdOrderId = '';

  await test('Dual-Role: Provider A submits open Fundi Bomba request; self excluded; B & C matched + notified', async () => {
    const res = await callFn(funcs.serviceSubmitRequest, {
      requestMode: 'open',
      title: 'Kurekebisha bomba linalovuja bafuni',
      category: 'Fundi Bomba',
      serviceMode: 'physical',
      location: { region: 'Dar es Salaam', district: 'Kinondoni', ward: 'Mwenge' },
      description: 'Bomba kuu linavuja chini ya sinki, nahitaji fundi leo.',
      budget: 60000,
      preferredDate: '2026-12-08'
    }, provA.uid);

    assert.equal(res.ok, true);
    dualReqId = res.requestId;
    const reqDoc = (await db.doc(`requests/${dualReqId}`).get()).data();
    assert.ok(!reqDoc.matchedProviderIds.includes(provA.uid), 'provider must NEVER match own request');
    assert.ok(reqDoc.matchedProviderIds.includes(provC.uid), 'Kinondoni Fundi Bomba C must match');
    assert.ok(reqDoc.matchedProviderIds.includes(provB.uid), 'Dar es Salaam Fundi Bomba B must match');
    assert.equal(res.notifiedCount, 2);

    // Self-offer rejected
    await assert.rejects(
      () => callFn(funcs.serviceSubmitOffer, { requestId: dualReqId, proposedPrice: 40000, message: 'Ofa binafsi' }, provA.uid),
      /mwenyewe|own/i
    );
  });

  await test('B & C submit service offers; Provider A selects C; atomic order created; B superseded', async () => {
    const ob = await callFn(funcs.serviceSubmitOffer, {
      requestId: dualReqId, proposedPrice: 55000, startEstimate: 'Leo 16:00', estimatedDuration: 'Saa 2', message: 'Niko Ilala naweza fika'
    }, provB.uid);
    svcOffB = ob.offerId;

    const oc = await callFn(funcs.serviceSubmitOffer, {
      requestId: dualReqId, proposedPrice: 48000, startEstimate: 'Leo 14:00', estimatedDuration: 'Saa 1.5', message: 'Niko karibu Mwenge'
    }, provC.uid);
    svcOffC = oc.offerId;

    const sel = await callFn(funcs.serviceSelectOffer, { requestId: dualReqId, offerId: svcOffC }, provA.uid);
    assert.equal(sel.ok, true);
    assert.equal(sel.providerId, provC.uid);
    assert.equal(sel.agreedPrice, 48000);
    assert.ok(sel.orderId);
    createdOrderId = sel.orderId;

    const reqAfter = (await db.doc(`requests/${dualReqId}`).get()).data();
    assert.equal(reqAfter.status, 'accepted');
    assert.equal(reqAfter.assignedProviderId, provC.uid);
    assert.equal(reqAfter.agreedPrice, 48000);

    const ord = (await db.doc(`orders/${createdOrderId}`).get()).data();
    assert.equal(ord.status, 'awaiting_payment');
    assert.equal(ord.collectionName, 'services');
    assert.equal(ord.buyerId, provA.uid);
    assert.equal(ord.sellerId, provC.uid);
    assert.equal(ord.amount, 48000);

    assert.equal((await db.doc(`offers/${svcOffC}`).get()).data().status, 'accepted');
    assert.equal((await db.doc(`offers/${svcOffB}`).get()).data().status, 'superseded');
  });

  await test('Service job lifecycle: start -> mark_done -> confirm_complete (unauthorized user blocked)', async () => {
    await callFn(funcs.serviceUpdateJobStatus, { requestId: dualReqId, action: 'start' }, provC.uid);
    assert.equal((await db.doc(`requests/${dualReqId}`).get()).data().status, 'in_progress');

    // Unauthorized Buyer D blocked
    await assert.rejects(
      () => callFn(funcs.serviceUpdateJobStatus, { requestId: dualReqId, action: 'mark_done' }, buyerD.uid),
      /huruhusiwi|ruhusa|permission|mtoa huduma/i
    );

    await callFn(funcs.serviceUpdateJobStatus, { requestId: dualReqId, action: 'mark_done' }, provC.uid);
    assert.equal((await db.doc(`requests/${dualReqId}`).get()).data().status, 'provider_completed');

    await callFn(funcs.serviceUpdateJobStatus, { requestId: dualReqId, action: 'confirm_complete' }, provA.uid);
    assert.equal((await db.doc(`requests/${dualReqId}`).get()).data().status, 'completed');
    assert.equal((await db.doc(`orders/${createdOrderId}`).get()).data().status, 'completed');
  });

  await test('Firestore Rules protect requests server fields + direct request reject flow', async () => {
    const dirSvc = await callFn(funcs.serviceSubmitRequest, {
      requestMode: 'direct',
      targetProviderId: provA.uid,
      serviceId: 'svc_a',
      title: 'Kufunga soketi 4',
      description: 'Nyumba mpya Sinza',
      budget: 35000
    }, buyerD.uid);
    assert.equal(dirSvc.notifiedCount, 1);

    // Buyer cannot tamper assignedProviderId directly via client Firestore update
    const tamper = await fsPatch(`requests/${dirSvc.requestId}`, {
      assignedProviderId: { stringValue: provB.uid }
    }, ['assignedProviderId'], buyerD.token);
    assert.equal(tamper.status, 403, 'client tamper of requests.assignedProviderId must be rejected');

    await callFn(funcs.serviceUpdateJobStatus, { requestId: dirSvc.requestId, action: 'reject' }, provA.uid);
    assert.equal((await db.doc(`requests/${dirSvc.requestId}`).get()).data().status, 'rejected');
  });

  console.log(`\nSUMMARY: ${passed} passed, ${fails.length} failed`);
  if (fails.length) {
    fails.forEach(f => console.error('\n--- FAIL:', f.name, '---\n', f.err));
    process.exit(1);
  }
  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });
