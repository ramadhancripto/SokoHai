#!/usr/bin/env node
/**
 * Part 9 Multi-Leg Logistics, Corridor Stitching & Atomic Multi-Carrier Payout Split Suite
 * Runs against Firebase Auth + Firestore Emulators (demo-sokohai). Never targets production.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
if (!process.env.FIRESTORE_EMULATOR_HOST) process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';
if (!process.env.GCLOUD_PROJECT) process.env.GCLOUD_PROJECT = 'demo-sokohai';

const fns = require('../functions/index');
const L = require('../functions/routing-logic');
const admin = require('../functions/node_modules/firebase-admin');
const db = admin.firestore();

let passed = 0, failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (e) {
    failed++;
    console.error(`  FAIL  ${name}: ${e && (e.stack || e.message || e)}`);
  }
}

function authOf(uid, extra = {}) {
  return { uid, token: Object.assign({ uid, email: `${uid}@sokohai.test`, email_verified: true }, extra) };
}
async function callFn(name, uid, data = {}, extra = {}) {
  return fns[name].run({ data, auth: uid ? authOf(uid, extra) : null, rawRequest: { headers: {} }, acceptsStreaming: false });
}
async function expectErr(fn, code) {
  let err = null;
  try { await fn(); } catch (e) { err = e; }
  assert.ok(err, `expected error ${code || ''}`);
  if (code) assert.equal(err.code, code, `expected ${code}, got ${err.code}: ${err.message}`);
  return err;
}

const T = 'p9_' + Date.now().toString(36);

console.log('\n=== Part 9 Multi-Leg Logistics, Corridor Stitching & Payout Split ===');

// --- 1. Pure unit tests (largest-remainder conservation, modes, corridor BFS) ---
await test('allocateLargestRemainder conserves odd shilling sums across 3 legs (ties favor final carrier)', () => {
  const r1 = L.allocateLargestRemainder(10000, [1, 1, 1]);
  assert.deepEqual(r1, [3333, 3333, 3334]);
  assert.equal(r1.reduce((a, b) => a + b, 0), 10000);

  const r2 = L.allocateLargestRemainder(10001, [1, 1, 1]);
  assert.deepEqual(r2, [3333, 3334, 3334]);
  assert.equal(r2.reduce((a, b) => a + b, 0), 10001);

  const r3 = L.allocateLargestRemainder(60000, [20000, 15000, 25000]);
  assert.deepEqual(r3, [20000, 15000, 25000]);
});

await test('computeCarrierPayoutSplits: single carrier returns single mode without splitting', () => {
  const sp = L.computeCarrierPayoutSplits({ driverId: 'd1', custodyLegs: [] }, 45000, 'buyer', 'seller');
  assert.equal(sp.shareMode, 'single');
  assert.equal(sp.payouts.length, 1);
  assert.equal(sp.payouts[0].uid, 'd1');
  assert.equal(sp.payouts[0].amount, 45000);
});

await test('computeCarrierPayoutSplits: supports agreed_fare, distance_km, equal fallback, & duplicate carrier consolidation', () => {
  const fareRide = {
    driverId: 'd3',
    plannedLegs: [
      { driverUid: 'd1', legFare: 15000, distanceKm: 200 },
      { driverUid: 'd2', legFare: 25000, distanceKm: 300 },
      { driverUid: 'd3', legFare: 20000, distanceKm: 250 }
    ],
    custodyLegs: [
      { leg: 1, fromId: 'd1', toId: 'd2', status: 'completed' },
      { leg: 2, fromId: 'd2', toId: 'd3', status: 'completed' }
    ]
  };
  const spFare = L.computeCarrierPayoutSplits(fareRide, 60000, 'buyer', 'seller');
  assert.equal(spFare.shareMode, 'agreed_fare');
  assert.deepEqual(spFare.payouts.map(p => [p.uid, p.amount]), [['d1', 15000], ['d2', 25000], ['d3', 20000]]);

  const distRide = {
    driverId: 'd3',
    finalLegDistanceKm: 100,
    custodyLegs: [
      { leg: 1, fromId: 'd1', toId: 'd2', status: 'completed', distanceKm: 200 },
      { leg: 2, fromId: 'd2', toId: 'd3', status: 'completed', distanceKm: 300 }
    ]
  };
  const spDist = L.computeCarrierPayoutSplits(distRide, 60000, 'buyer', 'seller');
  assert.equal(spDist.shareMode, 'distance_km');
  assert.deepEqual(spDist.payouts.map(p => [p.uid, p.amount]), [['d1', 20000], ['d2', 30000], ['d3', 10000]]);

  // Equal fallback + consolidating d1 when d1->d2->d1
  const roundTrip = {
    driverId: 'd1',
    custodyLegs: [
      { leg: 1, fromId: 'd1', toId: 'd2', status: 'completed' },
      { leg: 2, fromId: 'd2', toId: 'd1', status: 'completed' }
    ]
  };
  const spEq = L.computeCarrierPayoutSplits(roundTrip, 30000, 'buyer', 'seller');
  assert.equal(spEq.shareMode, 'equal');
  assert.deepEqual(spEq.payouts.map(p => [p.uid, p.amount, p.legs]), [['d1', 20000, [1, 3]], ['d2', 10000, [2]]]);
});

await test('computeCarrierPayoutSplits: excludes buyer & seller from carrier payouts', () => {
  const sp = L.computeCarrierPayoutSplits({
    driverId: 'd2',
    custodyLegs: [
      { leg: 1, fromId: 'seller', toId: 'd1', status: 'completed' },
      { leg: 2, fromId: 'd1', toId: 'buyer', status: 'completed' },
      { leg: 3, fromId: 'buyer', toId: 'd2', status: 'completed' }
    ]
  }, 50000, 'buyer', 'seller');
  assert.deepEqual(sp.payouts.map(p => p.uid), ['d1', 'd2']);
  assert.equal(sp.total, 50000);
});

await test('stitchCorridors: stitches 3-hop DSM -> Moro -> Dom -> Mwanza with TZ aliases, distinct carriers, & cycle avoidance', () => {
  const posts = [
    { id: 'p1', userId: 'da', driverName: 'Carrier A', pickupRegion: 'DSM', destinationRegion: 'Moro', price: 15000, capacity: '500 kg', rating: 4.8 },
    { id: 'p2', userId: 'db', driverName: 'Carrier B', route: 'Morogoro - Dodoma - Singida', price: 30000, capacity: '1000 kg', rating: 4.6 },
    { id: 'p3', userId: 'dc', driverName: 'Carrier C', pickupRegion: 'DOM', destinationRegion: 'MZA', price: 25000, capacity: '800 kg', rating: 4.9 },
    // Cycle edge back to DSM & same-carrier chain (must be rejected)
    { id: 'p4', userId: 'da', driverName: 'Carrier A2', pickupRegion: 'Morogoro', destinationRegion: 'Mwanza', price: 5000, rating: 5.0 },
    { id: 'p5', userId: 'dd', driverName: 'Backtrack D', pickupRegion: 'Dodoma', destinationRegion: 'Dar es Salaam', price: 1000 },
    // Suspended listing (must be ignored)
    { id: 'p6', userId: 'de', driverName: 'Suspended E', pickupRegion: 'Dar', destinationRegion: 'Mwanza', price: 1000, status: 'suspended' }
  ];
  const plans = L.stitchCorridors(posts, 'Dar', 'Mwanza', { maxHops: 3, weightKg: 400 });
  assert.equal(plans.length, 1, 'only distinct-carrier valid 3-hop plan');
  assert.equal(plans[0].hops, 3);
  assert.equal(plans[0].multiCarrier, true);
  assert.deepEqual(plans[0].corridor, ['dar es salaam', 'morogoro', 'dodoma', 'mwanza']);
  assert.deepEqual(plans[0].legs.map(l => l.driverUid), ['da', 'db', 'dc']);
  // Segmented Morogoro->Dodoma is half of 30000 = 15000
  assert.deepEqual(plans[0].legs.map(l => l.legFare), [15000, 15000, 25000]);
  assert.equal(plans[0].totalFare, 55000);
});

// --- 2. Enable delivery + sokopay launch flags on emulator ---
await db.doc('system/launch').set({
  scope: 'full',
  features: { delivery: true, escrow: true, wallet: true, commission: true, sokopay: true }
}, { merge: true });
await db.doc('system/config').set({ fees: { commission: true, escrow: true } }, { merge: true });
const gates = require('../functions/launch-gates');
gates.resetCache();

async function seedUser(uid, name, balance = 0, extra = {}) {
  await db.doc('users/' + uid).set(Object.assign({
    uid, displayName: name, fullName: name, email: `${uid}@sokohai.test`,
    walletBalance: balance, status: 'active', accountStatus: 'active', createdAt: new Date().toISOString()
  }, extra));
}

async function seedFundedOrder(orderId, buyerId, sellerId, amount, rideId) {
  const now = new Date().toISOString();
  const holdId = `order_${orderId}`;
  await db.doc('escrow_holds/' + holdId).set({
    kind: 'escrow_hold', target: 'order', targetId: orderId, amount,
    payerUid: buyerId, payeeUid: sellerId, method: 'wallet', verifiedAt: now, released: false, blocked: false
  });
  await db.doc('orders/' + orderId).set({
    buyerId, sellerId, amount, totalAmount: amount, status: 'held',
    escrowHoldId: holdId, paymentVerified: true, paymentStatus: 'held',
    paymentMethod: 'wallet', rideRequestId: rideId, itemType: 'product',
    productId: `prod_${orderId}`, title: `Item ${orderId}`, createdAt: now
  });
}

// --- 3. Emulator E2E: deliveryPlanCorridor + attachToRideId + authz + suspended account exclusion ---
const seller = `${T}_seller`, buyer = `${T}_buyer`, intruder = `${T}_intruder`;
const drvA = `${T}_drvA`, drvB = `${T}_drvB`, drvC = `${T}_drvC`, drvSusp = `${T}_drvSusp`, drvSolo = `${T}_drvSolo`, drvMiss = `${T}_drvMiss`;
const createdDrivers = [];

await seedUser(seller, 'Seller Asha', 0);
await seedUser(buyer, 'Buyer Juma', 500000);
await seedUser(intruder, 'Intruder X', 0);
await seedUser(drvA, 'Driver Alpha', 0, { role: 'driver' });
await seedUser(drvB, 'Driver Beta', 0, { role: 'driver' });
await seedUser(drvC, 'Driver Gamma', 0, { role: 'driver' });
await seedUser(drvSusp, 'Driver Suspended', 0, { role: 'driver', status: 'suspended', suspended: true });
await seedUser(drvSolo, 'Driver Solo', 0, { role: 'driver' });
// Note: drvMiss deliberately has NO users/{uid} doc for missing-doc reallocation test

const dPosts = [
  { id: `${T}_dpA`, userId: drvA, driverName: 'Driver Alpha', pickupRegion: 'Pwani', destinationRegion: 'Manyara', price: 15000, distanceKm: 195, capacity: '1000 kg', status: 'active' },
  { id: `${T}_dpB`, userId: drvB, driverName: 'Driver Beta', pickupRegion: 'Babati', destinationRegion: 'Simiyu', price: 20000, distanceKm: 260, capacity: '1000 kg', status: 'active' },
  { id: `${T}_dpC`, userId: drvC, driverName: 'Driver Gamma', pickupRegion: 'Bariadi', destinationRegion: 'Katavi', price: 25000, distanceKm: 340, capacity: '1000 kg', status: 'active' },
  { id: `${T}_dpS`, userId: drvSusp, driverName: 'Driver Suspended', pickupRegion: 'Kibaha', destinationRegion: 'Mpanda', price: 5000, capacity: '1000 kg', status: 'active' }
];
for (const dp of dPosts) {
  await db.doc('drivers/' + dp.id).set(dp);
  createdDrivers.push(dp.id);
}

const ride3 = `${T}_ride3`, order3 = `${T}_order3`;
await seedFundedOrder(order3, buyer, seller, 200000, ride3);
await db.doc('ride_requests/' + ride3).set({
  orderId: order3, customerId: buyer, sellerId: seller,
  driverId: drvA, driverName: 'Driver Alpha',
  currentCustodian: drvA, currentCustodianName: 'Driver Alpha',
  pickupLocation: 'Kibaha', destination: 'Mpanda',
  agreedFare: 60000, price: 60000, status: 'accepted',
  custodyStage: 'pickup', acceptedAt: new Date().toISOString(),
  createdAt: new Date().toISOString()
});

await test('deliveryPlanCorridor rejects unauthenticated & intruder attachment, excludes suspended driver, attaches 3-leg plan + audit event', async () => {
  await expectErr(() => callFn('deliveryPlanCorridor', null, { origin: 'Pwani', destination: 'Katavi' }), 'unauthenticated');
  await expectErr(() => callFn('deliveryPlanCorridor', intruder, { origin: 'Pwani', destination: 'Katavi', attachToRideId: ride3 }), 'permission-denied');

  const res = await callFn('deliveryPlanCorridor', buyer, {
    origin: 'Pwani', destination: 'Katavi', maxHops: 3, weightKg: 250, attachToRideId: ride3, selectedPlanIndex: 0
  });
  assert.equal(res.ok, true);
  assert.ok(res.count >= 1, 'found stitched corridor');
  // Suspended direct driver MUST NOT appear
  assert.equal(res.plans.some(p => p.legs.some(l => l.driverUid === drvSusp)), false, 'suspended carrier excluded');
  const chosen = res.attached;
  assert.ok(chosen, 'plan attached to ride');
  assert.equal(chosen.plan.hops, 3);
  assert.equal(chosen.plan.multiCarrier, true);
  assert.deepEqual(chosen.plan.corridor, ['kibaha', 'babati', 'bariadi', 'mpanda']);
  assert.equal(chosen.plan.totalFare, 60000);

  const rs = (await db.doc('ride_requests/' + ride3).get()).data();
  assert.equal(rs.isMultiLeg, true);
  assert.equal(rs.plannedLegs.length, 3);
  const evs = await db.collection('delivery_events').where('rideId', '==', ride3).get();
  assert.ok(evs.docs.some(d => d.data().event === 'CORRIDOR_PLANNED'), 'CORRIDOR_PLANNED event recorded with rideId');
});

// --- 4. Full 6-actor 3-leg lifecycle + mid-transit breakdown fault recovery + atomic agreed_fare payout split ---
await test('6-actor 3-leg custody + breakdown fault recovery + atomic wallet split (15k / 20k / 25k, seller 130k, fee 10k)', async () => {
  // 1) Seller pickup token (PK) + dual confirmation
  const pk = await callFn('deliveryGenerateToken', seller, { rideId: ride3, kind: 'pickup' });
  assert.ok(pk.token && pk.token.startsWith('PK-'));
  await callFn('deliveryConfirmCustody', seller, { rideId: ride3, role: 'seller', token: pk.token, parcelCondition: 'good' });
  // Intruder cannot hijack pickup
  await expectErr(() => callFn('deliveryConfirmCustody', intruder, { rideId: ride3, role: 'transporter', token: pk.token }), 'permission-denied');
  await callFn('deliveryConfirmCustody', drvA, { rideId: ride3, role: 'transporter', token: pk.token, parcelCondition: 'good' });
  await callFn('deliveryStartTransit', drvA, { rideId: ride3 });

  // 2) Leg 1 -> Leg 2 handover (DrvA -> DrvB at Morogoro, explicit legFare metadata)
  const tr1 = await callFn('deliveryGenerateToken', drvA, {
    rideId: ride3, kind: 'handover', nextTransporterId: drvB, location: 'Morogoro Terminal', legFare: 15000, distanceKm: 195
  });
  assert.ok(tr1.token && tr1.token.startsWith('TR-'));
  await callFn('deliveryConfirmCustody', drvA, { rideId: ride3, role: 'handover_from' });
  await callFn('deliveryConfirmCustody', drvB, { rideId: ride3, role: 'transporter', handover: true, token: tr1.token, parcelCondition: 'good' });

  // Verify handover doc has legFare & distanceKm persisted
  const ho1 = (await db.doc('delivery_handovers/' + tr1.handoverId).get()).data();
  assert.equal(ho1.legFare, 15000);
  assert.equal(ho1.distanceKm, 195);
  assert.equal(ho1.status, 'completed');

  // 3) Breakdown fault by DrvB -> custody_preserved -> recovery handover to DrvC at Dodoma!
  await callFn('deliveryReportTransportFault', drvB, {
    rideId: ride3, faultType: 'breakdown', location: 'Dodoma Bypass', reason: 'Axle failure near Dodoma'
  });
  const afterFault = (await db.doc('ride_requests/' + ride3).get()).data();
  assert.equal(afterFault.status, 'reassignment_required');
  assert.equal(afterFault.recoveryStatus, 'custody_preserved');

  const tr2 = await callFn('deliveryGenerateToken', drvB, {
    rideId: ride3, kind: 'handover', nextTransporterId: drvC, location: 'Dodoma Recovery Point', legFare: 20000, distanceKm: 260
  });
  assert.ok(tr2.token && tr2.token.startsWith('TR-'));
  await callFn('deliveryConfirmCustody', drvB, { rideId: ride3, role: 'handover_from' });
  await callFn('deliveryConfirmCustody', drvC, { rideId: ride3, role: 'transporter', handover: true, token: tr2.token, parcelCondition: 'good' });

  // 4) Final buyer delivery token (transfer / DL-) + complete -> ATOMIC 3-carrier payout split!
  const dl = await callFn('deliveryGenerateToken', buyer, { rideId: ride3, kind: 'transfer' });
  assert.ok(dl.token && /^(DL|TR)-/.test(dl.token), `got transfer token ${dl.token}`);
  const done = await callFn('deliveryComplete', drvC, { rideId: ride3, transferCode: dl.token });
  assert.equal(done.ok, true);
  assert.equal(done.payoutStatus, 'paid_from_escrow');
  assert.equal(done.finalPayout, 60000);
  assert.equal(done.carrierShareMode, 'agreed_fare');
  assert.equal(done.carrierPayouts.length, 3);

  // Verify exact Firestore wallet balances (200,000 = 10,000 fee + 130,000 seller + 15k + 20k + 25k)
  const balA = (await db.doc('users/' + drvA).get()).data().walletBalance;
  const balB = (await db.doc('users/' + drvB).get()).data().walletBalance;
  const balC = (await db.doc('users/' + drvC).get()).data().walletBalance;
  const balS = (await db.doc('users/' + seller).get()).data().walletBalance;
  assert.equal(balA, 15000, `DrvA balance expected 15000 got ${balA}`);
  assert.equal(balB, 20000, `DrvB balance expected 20000 got ${balB}`);
  assert.equal(balC, 25000, `DrvC balance expected 25000 got ${balC}`);
  assert.equal(balS, 130000, `Seller balance expected 130000 got ${balS}`);
  assert.equal(balA + balB + balC + balS + 10000, 200000, 'exact TSh conservation');

  // Verify ledger docs & order/ride persistence
  const ord = (await db.doc('orders/' + order3).get()).data();
  assert.equal(ord.status, 'completed');
  assert.equal(ord.carrierEarned, 60000);
  assert.equal(ord.carrierShareMode, 'agreed_fare');
  assert.equal(ord.carrierPayouts.length, 3);
  const legDocs = await Promise.all([
    db.doc(`wallet_ledger/order_${order3}_carrier_leg_1_${drvA}`).get(),
    db.doc(`wallet_ledger/order_${order3}_carrier_leg_2_${drvB}`).get(),
    db.doc(`wallet_ledger/order_${order3}_carrier_leg_3_${drvC}`).get()
  ]);
  assert.deepEqual(legDocs.map(d => d.exists && d.data().amountTSh), [15000, 20000, 25000]);

  // Verify audit event CARRIER_PAYOUTS_SPLIT + notifications for all 3 carriers
  const evs = await db.collection('delivery_events').where('deliveryId', '==', ride3).get();
  assert.ok(evs.docs.some(d => d.data().event === 'CARRIER_PAYOUTS_SPLIT'), 'CARRIER_PAYOUTS_SPLIT logged');
  for (const du of [drvA, drvB, drvC]) {
    const ns = await db.collection('notifications').where('userId', '==', du).get();
    assert.ok(ns.size >= 1, `carrier ${du} notified`);
  }

  // Idempotency: re-calling deliveryComplete returns already-completed and must NOT double-pay any carrier
  const retry = await callFn('deliveryComplete', drvC, { rideId: ride3, transferCode: dl.token });
  assert.equal(retry.ok, true);
  assert.ok(retry.already === true || retry.payoutStatus === 'already_released', `expected idempotent marker, got ${JSON.stringify(retry)}`);
  assert.equal((await db.doc('users/' + drvA).get()).data().walletBalance, 15000);
  assert.equal((await db.doc('users/' + drvB).get()).data().walletBalance, 20000);
  assert.equal((await db.doc('users/' + drvC).get()).data().walletBalance, 25000);
  assert.equal((await db.doc('users/' + seller).get()).data().walletBalance, 130000);
});

// --- 5. Single-carrier backwards compatibility (legacy wallet_ledger/order_${orderId}_carrier) ---
await test('Single-carrier delivery preserves exact legacy wallet_ledger/order_${orderId}_carrier key', async () => {
  const ride1 = `${T}_ride1`, order1 = `${T}_order1`;
  await seedFundedOrder(order1, buyer, seller, 100000, ride1);
  await db.doc('ride_requests/' + ride1).set({
    orderId: order1, customerId: buyer, sellerId: seller,
    driverId: drvSolo, driverName: 'Driver Solo',
    currentCustodian: drvSolo, currentCustodianName: 'Driver Solo',
    agreedFare: 12000, status: 'accepted', custodyStage: 'pickup',
    acceptedAt: new Date().toISOString(), createdAt: new Date().toISOString()
  });
  const pk = await callFn('deliveryGenerateToken', seller, { rideId: ride1, kind: 'pickup' });
  await callFn('deliveryConfirmCustody', seller, { rideId: ride1, role: 'seller', token: pk.token });
  await callFn('deliveryConfirmCustody', drvSolo, { rideId: ride1, role: 'transporter', token: pk.token });
  await callFn('deliveryStartTransit', drvSolo, { rideId: ride1 });
  const dl = await callFn('deliveryGenerateToken', buyer, { rideId: ride1, kind: 'transfer' });
  const done = await callFn('deliveryComplete', drvSolo, { rideId: ride1, transferCode: dl.token });
  assert.equal(done.carrierShareMode, 'single');
  assert.equal(done.finalPayout, 12000);
  const legSnap = await db.doc(`wallet_ledger/order_${order1}_carrier`).get();
  assert.equal(legSnap.exists, true, 'legacy carrier ledger key exists');
  assert.equal(legSnap.data().amountTSh, 12000);
  assert.equal((await db.doc('users/' + drvSolo).get()).data().walletBalance, 12000);
});

// --- 6. Odd-shilling equal split via buyer sokopayReleaseOrder + deleted intermediate carrier conservation ---
await test('Buyer sokopayReleaseOrder triggers multi-leg equal split (10,000 / 3 = 3,333 + 3,333 + 3,334) & missing-doc reallocation conserves 100%', async () => {
  const rOdd = `${T}_rideOdd`, oOdd = `${T}_orderOdd`;
  const a0 = `${T}_eqA`, b0 = `${T}_eqB`, c0 = `${T}_eqC`, s0 = `${T}_eqS`;
  await Promise.all([seedUser(a0, 'EqA'), seedUser(b0, 'EqB'), seedUser(c0, 'EqC'), seedUser(s0, 'EqS')]);
  await seedFundedOrder(oOdd, buyer, s0, 50000, rOdd);
  await db.doc('ride_requests/' + rOdd).set({
    orderId: oOdd, customerId: buyer, sellerId: s0,
    driverId: c0, currentCustodian: c0, agreedFare: 10000,
    status: 'in_transit', custodyStage: 'transit',
    sellerConfirmedBy: s0, sellerConfirmedAt: new Date().toISOString(),
    acceptedAt: new Date().toISOString(),
    custodyLegs: [
      { leg: 1, fromId: a0, toId: b0, status: 'completed' },
      { leg: 2, fromId: b0, toId: c0, status: 'completed' }
    ]
  });
  const rel = await callFn('escrowRelease', buyer, { orderId: oOdd });
  assert.equal(rel.ok, true);
  assert.equal(rel.split.carrierShareMode, 'equal');
  assert.equal((await db.doc('users/' + a0).get()).data().walletBalance, 3333);
  assert.equal((await db.doc('users/' + b0).get()).data().walletBalance, 3333);
  assert.equal((await db.doc('users/' + c0).get()).data().walletBalance, 3334);
  assert.equal((await db.doc('users/' + s0).get()).data().walletBalance, 50000 - 2500 - 10000);

  // Missing intermediate carrier doc reallocation
  const rMis = `${T}_rideMis`, oMis = `${T}_orderMis`;
  const m1 = `${T}_m1`, m2 = `${T}_m2`;
  await Promise.all([seedUser(m1, 'M1'), seedUser(m2, 'M2')]);
  await seedFundedOrder(oMis, buyer, s0, 40000, rMis);
  await db.doc('ride_requests/' + rMis).set({
    orderId: oMis, customerId: buyer, sellerId: s0,
    driverId: m2, currentCustodian: m2, agreedFare: 9000,
    status: 'in_transit', custodyStage: 'transit',
    sellerConfirmedBy: s0, sellerConfirmedAt: new Date().toISOString(),
    acceptedAt: new Date().toISOString(),
    custodyLegs: [
      { leg: 1, fromId: m1, toId: drvMiss, status: 'completed' },
      { leg: 2, fromId: drvMiss, toId: m2, status: 'completed' }
    ]
  });
  const relM = await callFn('escrowRelease', buyer, { orderId: oMis });
  assert.equal(relM.ok, true);
  const bm1 = (await db.doc('users/' + m1).get()).data().walletBalance;
  const bm2 = (await db.doc('users/' + m2).get()).data().walletBalance;
  assert.equal(bm1, 4500);
  assert.equal(bm2, 4500);
  assert.equal(bm1 + bm2, 9000, 'zero shilling lost when intermediate user doc missing');
});

// Cleanup seeded driver docs so review listings stay tidy
await Promise.allSettled(createdDrivers.map(id => db.doc('drivers/' + id).delete()));

console.log(`\nSUMMARY: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
process.exit(0);
