'use strict';
/* ============================================================
 * SOKOHAI — REQUEST ROUTING ENGINE (Cloud Functions, 2026-09)
 * ============================================================
 * Wiring wa Routing Engine (server-authoritative). Mantiki ya
 * data iko routing-core.js (inayopimika bila Firebase), kanuni za
 * kulinganisha na state machine ziko routing-logic.js.
 *
 * Mlolongo:
 *   Order (booking) → ride_request → wagombea waliostahili
 *   → delivery_offers (mmoja hai, wengine waiting)
 *   → Agent Request Inbox: Accept / Decline / muda kuisha
 *   → mwingine afunguliwe (reassignment) / failed → sokoni
 *
 * Kukubali + Pickup Token iko index.js (deliveryOfferAccept)
 * ili itumie tena custody helpers zilizopo.
 * ============================================================ */

const { HttpsError } = require('firebase-functions/v2/https');
const { onCall, logBestEffort } = require('./errors'); // [SRV-10] same onCall, wrapped in the shared error contract
const admin = require('firebase-admin');
const core = require('./routing-core');
const L = require('./routing-logic');
const DEST = require('./shared/delivery-destination-core'); // [PART 5B-3] kigezo cha anwani ya kufikishiwa

const REGION = 'europe-west1';
const db = admin.firestore();

function requireAuth(req) {
    if (!req.auth || !req.auth.uid) throw new HttpsError('unauthenticated', 'Ingia kwanza.');
    return req.auth;
}

/* ============================================================
 * CALLABLES
 * ============================================================ */

// Mteja/muuzaji anzisha (au rudia) routing ya booking/order yenye delivery.
// [DELIVERY OPTION 2026-09] Inapokea pia:
//   preferredDriverId — tangazo halisi la usafiri lililochaguliwa na mteja
//   delivery         — snapshot ya chaguo la usafirishaji (njia, post, tarehe)
exports.deliveryRouteBooking = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const orderId = String(data.orderId || '');
    if (!orderId) throw new HttpsError('invalid-argument', 'orderId inahitajika.');
    const os = await db.doc('orders/' + orderId).get();
    if (!os.exists) throw new HttpsError('not-found', 'Order haipatikani.');
    const o = os.data();
    if (o.buyerId !== auth.uid && o.sellerId !== auth.uid) {
        throw new HttpsError('permission-denied', 'Huhusiki na order hii.');
    }

    // [DELIVERY OPTION] Kama mteja amepeleka chaguo, kisha thibitisha tangazo
    // halisi la usafiri na uunganishe order nalo (server-authoritative).
    let preferredDriverId = data.preferredDriverId ? String(data.preferredDriverId) : '';
    if (data.delivery && typeof data.delivery === 'object') {
        const d = data.delivery || {};
        const postId = d.logisticPostId ? String(d.logisticPostId) : '';
        /* [PART 5B-3 2026-11-25] Anwani ya kufikishiwa inakaguliwa KABLA ya kuandika
           oda: ombi lisilo na anwani halibadilishi delivery ya oda wala halitengenezi
           ride/ofa. Server haitegemei uthibitisho wa client. */
        const wantsDelivery = d.required === true || !!postId || (o.delivery && o.delivery.required === true);
        if (wantsDelivery) {
            const probe = core.destinationCheck({ delivery: Object.assign({}, (o.delivery || {}), d) });
            if (!probe.ok) throw new HttpsError('invalid-argument', DEST.messageFor(probe.reason));
        }
        if (postId) {
            const ps = await db.doc('drivers/' + postId).get();
            if (!ps.exists) throw new HttpsError('not-found', 'Tangazo la usafiri halipatikani.');
            const post = ps.data() || {};
            // Tangazo liwe la mtoa usafiri aliyetajwa.
            if (preferredDriverId && post.userId && post.userId !== preferredDriverId) {
                throw new HttpsError('invalid-argument', 'Tangazo na mtoa usafiri havilingani.');
            }
            preferredDriverId = preferredDriverId || String(post.userId || '');
            const safeDelivery = Object.assign({}, (o.delivery || {}), {
                required: true,
                source: 'product_checkout',
                logisticPostId: postId,
                logisticProviderId: preferredDriverId || post.userId || null,
                pickupLocation: String(d.pickupLocation || o.delivery?.pickupLocation || ''),
                destination: String(d.destination || d.destinationLocation || ''),
                vehicleType: String(d.vehicleType || post.vehicleType || ''),
                fare: Number(d.fare || post.price || post.basePrice || 0),
                packageDescription: String(d.packageDescription || o.itemTitle || ''),
                packageQuantity: String(d.packageQuantity || ''),
                packageWeightKg: Number(d.packageWeightKg || 0),
                pickupDate: String(d.pickupDate || ''),
                pickupTime: String(d.pickupTime || ''),
                notes: String(d.notes || ''),
                postSnapshot: {
                    id: postId,
                    driverName: post.driverName || post.company || '',
                    company: post.company || '',
                    vehicleType: post.vehicleType || '',
                    pickupRegion: post.pickupRegion || '',
                    destinationRegion: post.destinationRegion || '',
                    image: post.image || (Array.isArray(post.photos) ? post.photos[0] : '') || '',
                    rating: post.rating || null
                },
                status: 'pending_routing',
                chosenAt: new Date().toISOString()
            });
            await db.doc('orders/' + orderId).update({
                delivery: safeDelivery,
                deliveryRequired: true,
                updatedAt: new Date().toISOString()
            });
        } else if (d.required) {
            // Hakuna mtoa usafiri maalum — ombi la wazi sokoni.
            await db.doc('orders/' + orderId).update({
                delivery: Object.assign({}, (o.delivery || {}), d, { required: true, status: 'pending_routing' }),
                deliveryRequired: true,
                updatedAt: new Date().toISOString()
            }).catch(() => {});
        }
    }

    try {
        return await core.routeBookingFromOrder(db, orderId, {
            actorId: auth.uid,
            force: true,
            preferredDriverId: preferredDriverId || null
        });
    } catch (e) { throw mapError(e); } // [G-1] typed core errors
});

// Recovery/breakdown is server-authoritative. Before pickup the assignment may
// be released; after pickup custody is preserved and the ride is flagged for a
// controlled transfer/reassignment rather than silently moving the cargo.
exports.deliveryReportTransportFault = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const rideId = String((req.data || {}).rideId || '');
    const reason = String((req.data || {}).reason || 'transport_fault').slice(0, 240);
    if (!rideId) throw new HttpsError('invalid-argument', 'rideId inahitajika.');
    const rideRef = db.doc('ride_requests/' + rideId);
    let result;
    await db.runTransaction(async (t) => {
        const snap = await t.get(rideRef);
        if (!snap.exists) throw new HttpsError('not-found', 'Safari haipatikani.');
        const rd = snap.data() || {};
        const owner = String(rd.currentCustodian || rd.driverId || '');
        if (owner !== auth.uid) throw new HttpsError('permission-denied', 'Ni msafirishaji aliyepewa/custodian pekee.');
        if (['completed', 'cancelled', 'disputed'].indexOf(String(rd.status || '')) !== -1) {
            throw new HttpsError('failed-precondition', 'Safari imefungwa tayari.');
        }
        const activeCustody = ['picked_up', 'in_transit', 'awaiting_handover'].indexOf(String(rd.status || '')) !== -1
            || String(rd.custodyStage || '') === 'transit';
        if (activeCustody) {
            t.update(rideRef, { status: 'reassignment_required', recoveryStatus: 'custody_preserved', transportFaultAt: new Date().toISOString(), transportFaultReason: reason });
            result = { status: 'reassignment_required', custodyPreserved: true };
        } else {
            const tokenRef = db.doc('delivery_tokens/' + rideId + '_pickup');
            const tokenSnap = await t.get(tokenRef);
            if (tokenSnap.exists) t.update(tokenRef, { status: 'revoked' });
            t.update(rideRef, { status: 'searching', routingStatus: 'recovery', assignmentStatus: 'seeking', assignedAgentId: null, activeOfferId: null, acceptedAt: null, sellerConfirmedAt: null, sellerConfirmedBy: null, pickupTokenStatus: 'revoked', driverId: null, driverName: null, driverPhone: null, driverVehicleReg: null, recoveryStatus: 'pre_pickup_released', transportFaultAt: new Date().toISOString(), transportFaultReason: reason });
            result = { status: 'searching', custodyPreserved: false };
        }
    });
    await core.routingEvent(db, rideId, 'TRANSPORT_FAULT_REPORTED', auth.uid, { reason: reason, custodyPreserved: !!(result && result.custodyPreserved) }).catch(() => {});
    return Object.assign({ ok: true, rideId: rideId }, result || {});
});

// Wakala akatae ofa.
exports.deliveryOfferDecline = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const offerId = String((req.data || {}).offerId || '');
    if (!offerId) throw new HttpsError('invalid-argument', 'offerId inahitajika.');
    try {
        return await core.declineOffer(db, offerId, auth.uid);
    } catch (e) {
        throw mapError(e);
    }
});

// Lazy expiry: mteja/agent akiinua inbox au ufuatiliaji, safisha zilizoisha.
exports.deliveryRouteSweep = onCall({ region: REGION }, async (req) => {
    requireAuth(req);
    const data = req.data || {};
    if (data.rideId) return core.sweepRide(db, String(data.rideId));
    // Bila rideId: safisha safari za ofa ZA MGOMBEAJI huyu aliye bado active.
    const uid = req.auth.uid;
    const mine = await db.collection('delivery_offers')
        .where('agentId', '==', uid).where('status', '==', L.OFFER.OFFERED).limit(20).get();
    const ids = new Set();
    mine.forEach(d => ids.add(d.data().rideId));
    const results = [];
    for (const rideId of ids) {
        try { results.push(await core.sweepRide(db, rideId)); } catch (e) { logBestEffort('routing:181', e); /* ruhusa/haipo */ }
    }
    return { ok: true, swept: ids.size, results: results };
});

/* [SLA 2026-11-14] Ofa iliyoisha muda ilipitishwa kwa mgombea anayefuata TU mtu akifungua inbox
 * (lazy). Usiku au wakala akiwa nje ya mtandao, safari ilikwama. Sasa server inapitia kila dk 5
 * ofa 'offered' zilizopita expiresAt na kuziendesha kwa core.sweepRide ileile (iliyojaribiwa). */
const { onSchedule } = require('firebase-functions/v2/scheduler');
async function runOfferExpirySweep(nowMs) {
    nowMs = nowMs || Date.now();
    const snap = await db.collection('delivery_offers').where('status', '==', L.OFFER.OFFERED).limit(300).get();
    const rides = new Set();
    snap.forEach(d => { const o = d.data() || {}; const exp = Date.parse(o.expiresAt || ''); if (exp && exp <= nowMs && o.rideId) rides.add(String(o.rideId)); });
    let swept = 0, errors = 0;
    for (const rideId of rides) { try { await core.sweepRide(db, rideId); swept++; } catch (e) { errors++; } }
    let expiredOpenRides = 0;
    try {
        const tm = require('./transport-matching');
        if (typeof tm._sweepExpiredOpenRides === 'function') {
            const r = await tm._sweepExpiredOpenRides(nowMs);
            expiredOpenRides = Number((r && r.expiredCount) || 0);
        }
    } catch (e) { errors++; }
    let expiredOpenServiceRequests = 0;
    try {
        const sm = require('./services-market');
        if (typeof sm._sweepExpiredOpenServiceRequests === 'function') {
            const sr = await sm._sweepExpiredOpenServiceRequests(nowMs);
            expiredOpenServiceRequests = Number((sr && sr.expiredCount) || 0);
        }
    } catch (e) { errors++; }
    await db.doc('system_jobs/deliveryOfferExpiry').set({
        lastRunAt: new Date(nowMs).toISOString(),
        expiredRides: rides.size,
        swept,
        expiredOpenRides,
        expiredOpenServiceRequests,
        errors
    }, { merge: true }).catch(() => {});
    return { expiredRides: rides.size, swept, expiredOpenRides, expiredOpenServiceRequests, errors };
}
exports.deliveryOfferExpirySweep = onSchedule({ region: REGION, schedule: 'every 5 minutes', timeZone: 'Africa/Dar_es_Salaam' }, async () => { await runOfferExpirySweep(); });
Object.defineProperty(exports, '_offerExpirySweepForTest', { enumerable: false, value: runOfferExpirySweep });

// Rudia routing baada ya failed_assignment (mteja pekee).
exports.deliveryRouteRetry = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const rideId = String((req.data || {}).rideId || '');
    if (!rideId) throw new HttpsError('invalid-argument', 'rideId inahitajika.');
    const rs = await db.doc('ride_requests/' + rideId).get();
    if (!rs.exists) throw new HttpsError('not-found', 'Safari haipatikani.');
    const rd = rs.data();
    if (rd.customerId !== auth.uid) throw new HttpsError('permission-denied', 'Si ombi lako.');
    if (rd.driverId || rd.assignmentStatus === 'assigned') {
        throw new HttpsError('failed-precondition', 'Ombi tayari lina msafirishaji.');
    }
    const orderId = rd.orderId;
    if (!orderId) throw new HttpsError('failed-precondition', 'Order halijulikani; tangaza upya ombi.');
    try {
        return await core.routeBookingFromOrder(db, orderId, {
            actorId: auth.uid, round: Number(rd.routingRound || 1) + 1, force: true
        });
    } catch (e) { throw mapError(e); } // [G-1] typed core errors
});

/* ============================================================
 * deliveryPlanCorridor — Automated multi-carrier corridor stitching
 * (1..4 hops over active `drivers` listings, distinct verified carriers).
 * Optional `attachToRideId` persists server-validated `plannedLegs` +
 * `corridorPlan` on `ride_requests/{id}` (authorized party or admin only)
 * so handovers and `deliveryComplete` split escrow proportionally.
 * ========================================================== */
exports.deliveryPlanCorridor = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const authz = require('./authz');
    const data = req.data || {};
    const origin = String(data.origin || data.originRegion || data.pickupLocation || '').trim();
    const destination = String(data.destination || data.destinationRegion || '').trim();
    if (!origin || !destination) {
        throw new HttpsError('invalid-argument', 'origin na destination zinahitajika kupanga njia ya usafiri.');
    }
    const maxHops = Math.min(4, Math.max(1, Number(data.maxHops) || 3));
    const weightKg = Math.max(0, Number(data.weightKg) || 0);
    const limit = Math.min(15, Math.max(1, Number(data.limit) || 8));
    const attachToRideId = String(data.attachToRideId || '').trim();
    const selectedPlanIndex = Math.max(0, Math.floor(Number(data.selectedPlanIndex) || 0));

    let rideRef = null, rideData = null;
    const excludeUids = [];
    if (attachToRideId) {
        if (attachToRideId.indexOf('/') !== -1) throw new HttpsError('invalid-argument', 'attachToRideId si sahihi.');
        rideRef = db.doc('ride_requests/' + attachToRideId);
        const rs = await rideRef.get();
        if (!rs.exists) throw new HttpsError('not-found', 'Safari haipatikani.');
        rideData = rs.data() || {};
        const parties = [rideData.customerId, rideData.sellerId, rideData.driverId, rideData.currentCustodian].map(x => String(x || ''));
        if (!parties.includes(auth.uid) && !authz.isAdmin(req)) {
            throw new HttpsError('permission-denied', 'Huhusiki na safari hii kupanga njia ya multi-leg.');
        }
        if (rideData.customerId) excludeUids.push(String(rideData.customerId));
        if (rideData.sellerId) excludeUids.push(String(rideData.sellerId));
    }

    const snap = await db.collection('drivers').limit(300).get();
    const rawPosts = snap.docs.map(d => Object.assign({ id: d.id }, d.data() || {}));
    const candidateUids = Array.from(new Set(rawPosts.map(p => String(p.userId || p.driverId || '').trim()).filter(Boolean)));
    const blockedUids = new Set(excludeUids);
    const chunkSize = 50;
    for (let i = 0; i < candidateUids.length; i += chunkSize) {
        const chunk = candidateUids.slice(i, i + chunkSize);
        const snaps = await Promise.all(chunk.map(u => db.doc('users/' + u).get().catch(() => null)));
        snaps.forEach((us, idx) => {
            if (!us || !us.exists) return;
            const uData = us.data() || {};
            if (L.accountProblem(uData, { directBooking: true })) blockedUids.add(chunk[idx]);
        });
    }

    const plans = L.stitchCorridors(rawPosts, origin, destination, {
        maxHops, weightKg, limit, excludeUids: Array.from(blockedUids)
    });

    let attached = null;
    if (rideRef && plans.length > 0) {
        if (selectedPlanIndex >= plans.length) {
            throw new HttpsError('invalid-argument', 'selectedPlanIndex haipo kwenye mipango ya njia.');
        }
        const chosen = plans[selectedPlanIndex];
        const now = new Date().toISOString();
        const plannedLegs = chosen.legs.map(l => ({
            legIndex: l.legIndex,
            driverPostId: l.driverPostId,
            driverUid: l.driverUid,
            driverName: l.driverName,
            vehicleType: l.vehicleType,
            fromRegion: l.fromRegion,
            toRegion: l.toRegion,
            legFare: l.legFare,
            distanceKm: l.distanceKm || null
        }));
        const corridorPlan = {
            origin: L.canonPlace(origin),
            destination: L.canonPlace(destination),
            hops: chosen.hops,
            multiCarrier: chosen.multiCarrier,
            totalFare: chosen.totalFare,
            totalDistanceKm: chosen.totalDistanceKm,
            corridor: chosen.corridor,
            plannedAt: now,
            plannedBy: auth.uid
        };
        await rideRef.update({ plannedLegs, corridorPlan, isMultiLeg: chosen.multiCarrier, updatedAt: now });
        await db.collection('delivery_events').add({
            deliveryId: attachToRideId,
            rideId: attachToRideId,
            event: 'CORRIDOR_PLANNED',
            actorId: auth.uid,
            hops: chosen.hops,
            corridor: chosen.corridor,
            totalFare: chosen.totalFare,
            timestamp: now
        }).catch(() => {});
        attached = { rideId: attachToRideId, plan: corridorPlan, plannedLegs };
    }

    return {
        ok: true,
        origin: L.canonPlace(origin),
        destination: L.canonPlace(destination),
        count: plans.length,
        plans,
        attached
    };
});

/* ---- makosa ya core (strings) → HttpsError zenye kanuni ---- */
function mapError(e) {
    if (e instanceof HttpsError) return e;
    const m = String((e && e.message) || e || '');
    const code = ({
        offer_not_found: 'not-found',
        not_your_offer: 'permission-denied',
        offer_not_active: 'failed-precondition',
        offer_expired: 'failed-precondition',
        ride_already_assigned: 'failed-precondition',
        // [G-1 2026-11-20] found by tools/test_callables_g1_emulator.mjs: these core errors reached the browser as INTERNAL
        not_a_booking: 'failed-precondition',
        order_not_found: 'not-found',
        ride_not_found: 'not-found',
        orderId_required: 'invalid-argument',
        // [PART 5B-3] ombi lisilo na anwani halali ya kufikishiwa
        invalid_destination: 'invalid-argument',
        unknown_action: 'invalid-argument'
    })[m];
    if (!code) return e; // unknown: the shared wrapper (functions/errors.js) returns internal + request id and logs it
    const text = {
        not_a_booking: 'not_a_booking: oda hii haina usafiri ulioombwa (delivery.required) - chagua usafiri kwanza.',
        invalid_destination: 'Anwani ya kufikishiwa (destination) haijajazwa au si sahihi. Ombi la usafiri halijatumwa — jaza anwani halali kisha ujaribu tena.'
    }[m] || m;
    return new HttpsError(code, text);
}

/* ---- exports kwa ajili ya majaribio / kuunganisha tena ---- */
exports._logic = L;
exports._core = core;
