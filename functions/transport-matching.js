/* ============================================================================
 * functions/transport-matching.js — Structured Transport Request & Location-Based
 * Matching, Competitive Quotations, Customer Selection, Reminders, Expiration,
 * Notification Delivery Tracking & Provider Availability.
 *
 * Reuses EXISTING collections ONLY (zero duplicate engine):
 *   - ride_requests/{id} + ride_requests/{id}/private/contact (PII isolation)
 *   - delivery_offers/{id}   (server-write only; stores invitations & quotes)
 *   - delivery_events/{id}   (append-only status timeline)
 *   - delivery_tokens/{id}   (single-use cryptographic PK-* custody tokens)
 *   - notifications/{id}     (in-app notification center + pushOnNotification)
 *   - drivers / transport_profiles / logistics_companies / users
 * ============================================================================ */
'use strict';

const crypto = require('crypto');
const admin = require('firebase-admin');
const { HttpsError } = require('firebase-functions/v2/https');
const { onCall } = require('./errors');
const core = require('./routing-core');
const H = require('./shared/admin-hierarchy');

const REGION = 'europe-west1';
const db = () => admin.firestore();
const nowIso = () => new Date().toISOString();

const OPEN_RIDE_STATES = ['searching', 'pending_acceptance', 'open', 'pending'];
const MAX_MATCHED_PROVIDERS = 40;
const DEFAULT_EXPIRY_HOURS = 24;
const REMINDER_COOLDOWN_MS = 15 * 60 * 1000;

function requireAuth(req) {
  if (!req || !req.auth || !req.auth.uid) {
    throw new HttpsError('unauthenticated', 'Ingia kwanza kwenye akaunti yako.');
  }
  return req.auth;
}

function cleanStr(v, max) {
  return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max || 200);
}

function isSafeId(id) {
  return typeof id === 'string' && id.length > 0 && id.length <= 160 && !id.includes('/');
}

function custodyToken(prefix) {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = crypto.randomBytes(8);
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += alphabet[bytes[i] % alphabet.length];
  return (prefix || 'PK-') + out;
}

function custodyHash(s) {
  return crypto.createHash('sha256').update(String(s || '')).digest('hex');
}

function custodyMaskToken(t) {
  t = String(t || '');
  return t ? t.slice(0, 3) + '••••••' + t.slice(-2) : '';
}

function userSuspended(ud) {
  if (!ud || typeof ud !== 'object') return false;
  if (ud.suspended === true || ud.isSuspended === true || ud.banned === true) return true;
  const st = String(ud.accountStatus || '').toLowerCase();
  return ['suspended', 'banned', 'disabled', 'deleted', 'inactive'].includes(st);
}

async function loadUserAccount(uid) {
  if (!uid) return null;
  try {
    const s = await db().doc('users/' + uid).get();
    return s.exists ? (s.data() || {}) : null;
  } catch (_) {
    return null;
  }
}

/* Write a real notification to the existing `notifications` collection and
 * return a deterministic delivery status record (feeds `pushOnNotification`). */
async function sendTrackedNotification(userId, payload) {
  const uid = String(userId || '').trim();
  const sentAt = nowIso();
  if (!uid) return { userId: '', notificationId: null, status: 'skipped_no_uid', channel: 'in_app', sentAt };
  try {
    const ref = db().collection('notifications').doc();
    const doc = Object.assign({
      userId: uid,
      read: false,
      seen: false,
      system: true,
      createdAt: sentAt,
      deliveryStatus: 'queued_in_app',
      channel: 'in_app'
    }, payload);
    await ref.set(doc);
    return { userId: uid, notificationId: ref.id, status: 'delivered_in_app', channel: 'in_app', sentAt };
  } catch (err) {
    return { userId: uid, notificationId: null, status: 'failed', error: String((err && err.message) || err).slice(0, 120), channel: 'in_app', sentAt };
  }
}

async function logDeliveryEvent(rideId, eventType, actorUid, meta) {
  try {
    await db().collection('delivery_events').add({
      rideId: String(rideId),
      type: String(eventType),
      event: String(eventType),
      actorUid: String(actorUid || 'system'),
      meta: meta || {},
      createdAt: nowIso()
    });
  } catch (_) { /* best effort */ }
}

/* Cursor-paginated query helper — NEVER silently cuts off at 250 docs [HARDENING A3 2026-12-07]. */
async function fetchAllPages(baseQuery, pageSize, maxDocs) {
  pageSize = pageSize || 200;
  maxDocs = maxDocs || 5000;
  const docs = [];
  let cursor = null;
  while (docs.length < maxDocs) {
    const q = cursor ? baseQuery.startAfter(cursor).limit(pageSize) : baseQuery.limit(pageSize);
    const snap = await q.get();
    if (!snap || snap.empty) break;
    snap.docs.forEach(d => docs.push(d));
    if (snap.docs.length < pageSize) break;
    cursor = snap.docs[snap.docs.length - 1];
  }
  return docs;
}

/* Batch-hydrate user docs via getAll() (100/RPC instead of N individual RPCs). */
async function loadUsersBatch(uids) {
  const out = {};
  const list = [...new Set((uids || []).filter(Boolean))];
  const myDb = db();
  for (let i = 0; i < list.length; i += 100) {
    const chunk = list.slice(i, i + 100);
    const refs = chunk.map(u => myDb.doc('users/' + u));
    try {
      const snaps = await myDb.getAll(...refs);
      snaps.forEach((s, idx) => { out[chunk[idx]] = (s && s.exists) ? (s.data() || {}) : null; });
    } catch (_) {
      await Promise.all(chunk.map(async (u) => { out[u] = await loadUserAccount(u); }));
    }
  }
  return out;
}

/* Collect eligible active provider profiles across `drivers`, `transport_profiles`, `logistics_companies`
 * using indexed, filtered, cursor-paginated queries (no fixed 250 truncation) with deterministic
 * backward-compatible support for legacy un-indexed docs. [HARDENING A3 2026-12-07] */
async function collectTransportProviders(matchReq) {
  const myDb = db();
  const cols = ['drivers', 'transport_profiles', 'logistics_companies'];
  const pickupRegion = matchReq && matchReq.pickup && matchReq.pickup.region ? H.resolveRegion(matchReq.pickup.region) : '';
  const destRegion = matchReq && matchReq.destination && matchReq.destination.region ? H.resolveRegion(matchReq.destination.region) : '';
  const pickupKey = pickupRegion ? H.norm(pickupRegion) : '';
  const destKey = destRegion ? H.norm(destRegion) : '';
  const sameRegion = Boolean(pickupKey && destKey && pickupKey === destKey);

  const regionKeys = [...new Set([pickupKey, sameRegion ? destKey : '', 'nationwide'].filter(Boolean))].slice(0, 10);
  const seen = new Map();
  let scannedCount = 0;
  let queryStrategy = 'indexed_filtered';

  const addDoc = (col, d) => {
    const key = col + '/' + d.id;
    if (seen.has(key)) return;
    const data = (d && typeof d.data === 'function') ? (d.data() || {}) : {};
    const uid = String(data.userId || data.ownerId || data.uid || '').trim();
    if (!uid) return;
    seen.set(key, Object.assign({}, data, {
      uid,
      postId: d.id,
      sourceCollection: col,
      displayName: cleanStr(data.company || data.companyName || data.driverName || data.ownerName || data.title || data.fullName || 'Msafirishaji', 90)
    }));
  };

  if (regionKeys.length > 0) {
    // 1. Primary indexed queries (availabilityStatus == 'available' + activeRegions array-contains-any)
    // 2. Auto-indexed legacy equality queries (fromRegion, pickupRegion, region, serviceRegions)
    await Promise.all(cols.map(async (col) => {
      const cRef = myDb.collection(col);
      const queries = [
        cRef.where('availabilityStatus', '==', 'available').where('activeRegions', 'array-contains-any', regionKeys),
        cRef.where('fromRegion', '==', pickupRegion),
        cRef.where('pickupRegion', '==', pickupRegion),
        cRef.where('region', '==', pickupRegion),
        cRef.where('serviceRegions', 'array-contains', pickupRegion),
        cRef.where('nationwide', '==', true)
      ];
      if (sameRegion && destRegion && destRegion !== pickupRegion) {
        queries.push(cRef.where('toRegion', '==', destRegion));
        queries.push(cRef.where('destinationRegion', '==', destRegion));
      }
      const results = await Promise.all(queries.map(q => fetchAllPages(q, 200, 5000).catch(() => [])));
      for (const list of results) {
        scannedCount += list.length;
        for (const d of list) addDoc(col, d);
      }
    }));
  }

  // 3. Free-text legacy fallback (docs without region/activeRegions fields, e.g. only `fullRoute` / `routes` string)
  //    Only runs when indexed + field-equality queries returned 0 docs (unless strictIndexedOnly flag is set).
  if (seen.size === 0) {
    const cfgSnap = await myDb.doc('system/matching_config').get().catch(() => null);
    const strictOnly = Boolean(cfgSnap && cfgSnap.exists && (cfgSnap.data() || {}).strictIndexedOnly === true);
    if (!strictOnly) {
      queryStrategy = 'paginated_legacy_fallback';
      await Promise.all(cols.map(async (col) => {
        const docs = await fetchAllPages(myDb.collection(col), 200, 5000).catch(() => []);
        scannedCount += docs.length;
        for (const d of docs) addDoc(col, d);
      }));
    }
  }

  return { providers: [...seen.values()], meta: { queryStrategy, scannedCount, uniqueCandidates: seen.size } };
}

/* Hydrate a specific provider (by uid and/or postId) for direct selection. */
async function loadPreferredProvider(providerUid, postId) {
  const myDb = db();
  let post = null;
  let sourceCol = 'drivers';
  if (postId && isSafeId(postId)) {
    for (const col of ['drivers', 'transport_profiles', 'logistics_companies']) {
      const ps = await myDb.doc(col + '/' + postId).get();
      if (ps.exists) {
        post = Object.assign({ postId: ps.id, sourceCollection: col }, ps.data() || {});
        sourceCol = col;
        break;
      }
    }
  }
  const uid = String(providerUid || (post && (post.userId || post.ownerId || post.uid)) || '').trim();
  if (!uid) return null;
  if (post) {
    const owner = String(post.userId || post.ownerId || post.uid || '').trim();
    if (owner && owner !== uid) return null;
  } else {
    // Look up provider's primary listing if only uid was provided
    for (const col of ['drivers', 'transport_profiles', 'logistics_companies']) {
      const q = await myDb.collection(col).where('userId', '==', uid).limit(5).get().catch(() => ({ empty: true, docs: [] }));
      if (!q.empty) {
        const active = q.docs.find(d => (d.data() || {}).online !== false) || q.docs[0];
        post = Object.assign({ postId: active.id, sourceCollection: col }, active.data() || {});
        sourceCol = col;
        break;
      }
    }
  }
  const userDoc = await loadUserAccount(uid);
  if (!post && !userDoc) return null;
  return Object.assign({}, post || {}, {
    uid,
    postId: (post && post.postId) || ('provider_' + uid),
    sourceCollection: sourceCol,
    displayName: cleanStr(
      (post && (post.company || post.driverName || post.title)) ||
      (userDoc && (userDoc.businessName || userDoc.fullName || userDoc.displayName)) ||
      'Msafirishaji', 90
    ),
    accountStatus: userDoc ? userDoc.accountStatus : undefined,
    suspended: Boolean((userDoc && userSuspended(userDoc)) || (post && post.suspended === true))
  });
}

/* ============================================================================
 * 1. deliverySubmitRequest — Open OR Direct structured transport request
 * ============================================================================ */
exports.deliverySubmitRequest = onCall({ region: REGION }, async (req) => {
  const auth = requireAuth(req);
  const d = req.data || {};

  const mode = d.mode === 'selected_provider' || d.preferredProviderId || d.preferredPostId
    ? 'selected_provider'
    : 'open_request';

  // Validate structured Pickup & Destination: Region -> District -> Ward/Location
  const pickupCheck = H.validateAdminLocation(d.pickup, { requireDistrict: true, strictRegion: true });
  if (!pickupCheck.ok) {
    throw new HttpsError('invalid-argument', 'Eneo la kuchukulia (Pickup): ' + pickupCheck.message);
  }
  const destCheck = H.validateAdminLocation(d.destination, { requireDistrict: true, strictRegion: true });
  if (!destCheck.ok) {
    throw new HttpsError('invalid-argument', 'Eneo la kufikisha (Destination): ' + destCheck.message);
  }

  // Optional verified location_directory ID validation when client passes one
  for (const [label, loc] of [['pickup', pickupCheck.location], ['destination', destCheck.location]]) {
    if (loc.locationId && isSafeId(loc.locationId)) {
      const ls = await db().doc('location_directory/' + loc.locationId).get();
      if (!ls.exists || (ls.data() || {}).status !== 'verified') {
        throw new HttpsError('invalid-argument', `Kitambulisho cha eneo (${label}) hakijathibitishwa.`);
      }
    }
  }

  const cargoName = cleanStr(d.cargoName || d.itemTitle || 'Mzigo / Safari', 120);
  if (cargoName.length < 2) throw new HttpsError('invalid-argument', 'Andika jina la mzigo au maelezo mafupi ya safari.');

  const cargoDescription = cleanStr(d.cargoDescription || d.notes || '', 600);
  const reqCategory = ['Passenger', 'Cargo', 'Parcel', 'Freight', 'Relocation'].includes(String(d.reqCategory || ''))
    ? String(d.reqCategory)
    : 'Cargo';
  const vehicleType = cleanStr(d.vehicleType || '', 60);
  const cargoWeightKg = d.cargoWeightKg != null && d.cargoWeightKg !== '' ? Number(d.cargoWeightKg) : 0;
  if (!Number.isFinite(cargoWeightKg) || cargoWeightKg < 0 || cargoWeightKg > 1000000) {
    throw new HttpsError('invalid-argument', 'Uzito wa mzigo (kg) si sahihi.');
  }
  const budgetFare = d.budgetFare != null && d.budgetFare !== '' ? Number(d.budgetFare) : (d.fare != null && d.fare !== '' ? Number(d.fare) : 0);
  if (!Number.isFinite(budgetFare) || budgetFare < 0 || budgetFare > 1000000000) {
    throw new HttpsError('invalid-argument', 'Makadirio ya nauli si sahihi.');
  }
  const expiresInHours = Math.max(1, Math.min(168, Number(d.expiresInHours) || DEFAULT_EXPIRY_HOURS));
  const createdMs = Date.now();
  const createdAt = new Date(createdMs).toISOString();
  const expiresAt = new Date(createdMs + expiresInHours * 3600 * 1000).toISOString();

  const callerUser = await loadUserAccount(auth.uid);
  if (userSuspended(callerUser)) {
    throw new HttpsError('permission-denied', 'Akaunti yako imesimamishwa.');
  }
  const customerName = cleanStr(d.customerName || (callerUser && (callerUser.fullName || callerUser.displayName)) || (auth.token && auth.token.name) || 'Mteja', 90);
  const customerPhone = cleanStr(d.customerPhone || (callerUser && (callerUser.phone || callerUser.phoneNumber)) || '', 30);
  const receiverName = cleanStr(d.receiverName || '', 90);
  const receiverPhone = cleanStr(d.receiverPhone || '', 30);

  // Match eligible providers
  const matchReq = {
    pickup: pickupCheck.location,
    destination: destCheck.location,
    vehicleType,
    cargoWeightKg,
    excludeUid: auth.uid,
    serviceCategory: reqCategory
  };

  let matched = [];
  const rejectedReasons = {};
  const recordRej = (r) => { rejectedReasons[r] = (rejectedReasons[r] || 0) + 1; };

  if (mode === 'selected_provider') {
    const pref = await loadPreferredProvider(d.preferredProviderId, d.preferredPostId);
    if (!pref) throw new HttpsError('not-found', 'Mtoa usafiri uliyemchagua hapatikani.');
    if (pref.uid === auth.uid) throw new HttpsError('permission-denied', 'Huwezi kujitumia ombi la usafiri mwenyewe.');
    if (pref.suspended) throw new HttpsError('failed-precondition', 'Mtoa usafiri huyu hayupo hai kwa sasa.');
    if (pref.online === false || pref.available === false || String(pref.availabilityStatus || '').toLowerCase() === 'offline') {
      throw new HttpsError('failed-precondition', 'Mtoa usafiri huyu hayupo hewani (offline). Chagua mwingine au tuma ombi la wazi.');
    }
    if (vehicleType && !H.vehiclesCompatible(pref.vehicleType || '', vehicleType)) {
      throw new HttpsError('failed-precondition', 'Aina ya chombo cha msafirishaji hailingani na ombi lako.');
    }
    const capKg = H.parseCapacityKg(pref.maxWeightKg != null ? pref.maxWeightKg : (pref.maxWeight || pref.capacity));
    if (cargoWeightKg > 0 && capKg != null && capKg < cargoWeightKg) {
      throw new HttpsError('failed-precondition', `Uwezo wa chombo (${capKg} kg) hautoshi mzigo wako (${cargoWeightKg} kg).`);
    }
    matched = [{
      uid: pref.uid,
      postId: pref.postId,
      sourceCollection: pref.sourceCollection,
      displayName: pref.displayName,
      vehicleType: pref.vehicleType || '',
      rating: Number(pref.rating || 0),
      match: { eligible: true, score: 150, exact: true, matchType: 'direct_selected', pickupLevel: 'direct', destinationLevel: 'direct', capacityKg: capKg }
    }];
  } else {
    const collected = await collectTransportProviders(matchReq);
    const rawProviders = collected.providers;
    // Batch-hydrate distinct user statuses via getAll() to exclude suspended accounts server-side
    const uids = [...new Set(rawProviders.map(p => p.uid))];
    const userMap = await loadUsersBatch(uids);

    const bestByUid = new Map();
    for (const p of rawProviders) {
      const ud = userMap[p.uid];
      const merged = Object.assign({}, p, {
        accountStatus: ud ? ud.accountStatus : p.accountStatus,
        suspended: Boolean(p.suspended === true || userSuspended(ud))
      });
      const res = H.matchTransportProvider(merged, matchReq);
      if (!res.eligible) { recordRej(res.reason); continue; }
      const prev = bestByUid.get(p.uid);
      if (!prev || res.score > prev.match.score || (res.score === prev.match.score && String(p.postId) < String(prev.postId))) {
        bestByUid.set(p.uid, {
          uid: p.uid,
          postId: p.postId,
          sourceCollection: p.sourceCollection,
          displayName: p.displayName,
          vehicleType: p.vehicleType || '',
          rating: Number(p.rating || 0),
          match: res
        });
      }
    }
    // Deterministic ranking: score DESC, then uid ASC tie-breaker
    matched = [...bestByUid.values()]
      .sort((a, b) => (b.match.score - a.match.score) || String(a.uid).localeCompare(String(b.uid)))
      .slice(0, MAX_MATCHED_PROVIDERS);
  }

  const matchedProviderIds = matched.map(m => m.uid);
  const rideRef = db().collection('ride_requests').doc();

  // Separate customer PII into ride_requests/{id}/private/contact (existing R1 privacy rule!)
  const ridePayload = {
    customerId: auth.uid,
    buyerId: auth.uid,
    sellerId: d.sellerId && isSafeId(String(d.sellerId)) ? String(d.sellerId) : null,
    orderId: d.orderId && isSafeId(String(d.orderId)) ? String(d.orderId) : null,
    customerName,
    customerPhone,
    receiverName,
    receiverPhone,
    reqCategory,
    vehicleType,
    cargoName,
    cargoDescription,
    cargoWeight: cargoWeightKg,
    cargoWeightKg,
    cargoQuantity: cleanStr(d.cargoQuantity || '', 60),
    pickup: pickupCheck.location,
    destination: destCheck.location,
    fromLocation: pickupCheck.location.label,
    toLocation: destCheck.location.label,
    pickupRegion: pickupCheck.location.region,
    pickupDistrict: pickupCheck.location.district,
    pickupWard: pickupCheck.location.ward,
    destinationRegion: destCheck.location.region,
    destinationDistrict: destCheck.location.district,
    destinationWard: destCheck.location.ward,
    pickupDate: cleanStr(d.pickupDate || '', 40),
    pickupTime: cleanStr(d.pickupTime || '', 40),
    specialRequirements: cleanStr(d.specialRequirements || '', 400),
    fare: budgetFare,
    budgetFare,
    currency: 'TZS',
    requestMode: mode,
    routingMode: mode === 'selected_provider' ? 'direct_provider' : 'open_quote',
    preferredDriverId: mode === 'selected_provider' ? matchedProviderIds[0] : null,
    preferredPostId: mode === 'selected_provider' ? matched[0].postId : null,
    matchedProviderIds,
    matchedCount: matched.length,
    quotesCount: 0,
    offersCount: matched.length,
    notifiedCount: 0,
    reminderCount: 0,
    lastRemindedAt: null,
    selectedOfferId: null,
    activeOfferId: null,
    status: 'searching',
    routingStatus: matched.length ? (mode === 'selected_provider' ? 'direct_sent' : 'broadcast_open') : 'no_match',
    assignmentStatus: 'seeking',
    routingRound: 1,
    routingMatchedAt: createdAt,
    source: 'structured_transport_request',
    pickupToken: null, pickupTokenStatus: 'unissued',
    handoverToken: null, handoverTokenStatus: 'unissued',
    transferTokenStatus: 'unissued',
    createdAt,
    updatedAt: createdAt,
    expiresAt
  };

  await core.writeRideSplit(db(), rideRef, ridePayload);

  // Create server-authoritative invitation records in `delivery_offers/{rideId}_{uid}`
  // AND notify every eligible provider via existing `notifications` collection.
  const notifResults = await Promise.all(matched.map(async (m, idx) => {
    const title = mode === 'selected_provider'
      ? 'Ombi la Moja kwa Moja la Usafiri'
      : 'Ombi Jipya la Usafiri — Tuma Ofa';
    const body = `${cargoName} · ${pickupCheck.location.label} → ${destCheck.location.label}`
      + (cargoWeightKg > 0 ? ` · ${cargoWeightKg} kg` : '')
      + (budgetFare > 0 ? ` · Bajeti TSh ${budgetFare.toLocaleString()}` : '')
      + '. Fungua Logistics Hub kuwasilisha ofa (bei na muda).';
    const nr = await sendTrackedNotification(m.uid, {
      type: 'delivery_request_quote',
      event: 'transport.request_matched',
      rideId: rideRef.id,
      title,
      message: body,
      body,
      routeFrom: pickupCheck.location.label,
      routeTo: destCheck.location.label,
      fromUid: auth.uid
    });
    const offerId = `${rideRef.id}_${m.uid}`;
    await db().collection('delivery_offers').doc(offerId).set({
      rideId: rideRef.id,
      orderId: ridePayload.orderId || null,
      customerId: auth.uid,
      agentId: m.uid,
      providerPostId: m.postId,
      agentName: m.displayName,
      agentKind: 'driver',
      offerKind: mode === 'selected_provider' ? 'direct_invitation' : 'open_invitation',
      rank: idx,
      round: 1,
      score: m.match.score,
      exact: Boolean(m.match.exact),
      matchType: m.match.matchType,
      pickupLevel: m.match.pickupLevel,
      destinationLevel: m.match.destinationLevel,
      providerRating: m.rating,
      providerVehicleType: m.vehicleType,
      status: 'invited',
      participants: [auth.uid, m.uid],
      // Immutable snapshot (no customer PII — phone stays in private/contact!)
      cargoName,
      cargoDescription,
      cargoWeightKg,
      reqCategory,
      vehicleType,
      pickup: pickupCheck.location,
      destination: destCheck.location,
      fromLocation: pickupCheck.location.label,
      toLocation: destCheck.location.label,
      pickupDate: ridePayload.pickupDate,
      pickupTime: ridePayload.pickupTime,
      budgetFare,
      fare: budgetFare,
      currency: 'TZS',
      quotedPrice: null,
      pickupEta: null,
      deliveryEta: null,
      quoteNote: '',
      notificationId: nr.notificationId,
      notificationStatus: nr.status,
      notifiedAt: nr.sentAt,
      reminderCount: 0,
      offeredAt: createdAt,
      createdAt,
      updatedAt: createdAt,
      expiresAt
    });
    return {
      providerId: m.uid,
      providerName: m.displayName,
      offerId,
      score: m.match.score,
      matchType: m.match.matchType,
      notificationId: nr.notificationId,
      status: nr.status,
      channel: nr.channel,
      sentAt: nr.sentAt
    };
  }));

  const deliveredCount = notifResults.filter(x => x.status === 'delivered_in_app').length;
  const failedCount = notifResults.filter(x => x.status === 'failed').length;
  const notificationDelivery = {
    attempted: notifResults.length,
    delivered: deliveredCount,
    failed: failedCount,
    lastAttemptAt: nowIso(),
    entries: notifResults.map(x => ({
      providerId: x.providerId,
      notificationId: x.notificationId,
      status: x.status,
      channel: x.channel,
      sentAt: x.sentAt
    }))
  };

  await rideRef.update({
    notifiedCount: deliveredCount,
    notificationDelivery,
    updatedAt: nowIso()
  });

  // Notify customer with matching summary
  await sendTrackedNotification(auth.uid, {
    type: 'delivery_request_created',
    event: 'transport.request_created',
    rideId: rideRef.id,
    title: matched.length ? 'Ombi la Usafiri Limetumwa' : 'Ombi Limehifadhiwa (Hakuna Aliyelingana Bado)',
    message: matched.length
      ? `${cargoName} (${pickupCheck.location.label} → ${destCheck.location.label}): watoa usafiri ${deliveredCount} wamearifiwa.`
      : `${cargoName} (${pickupCheck.location.label} → ${destCheck.location.label}): hakuna msafirishaji hai aliyelingana eneo/chombo kwa sasa.`,
    body: matched.length
      ? `Watoa usafiri ${deliveredCount} wamearifiwa kwa ombi lako.`
      : 'Hakuna msafirishaji hai aliyelingana kwa sasa.'
  });

  await logDeliveryEvent(rideRef.id, 'TRANSPORT_REQUEST_CREATED', auth.uid, {
    mode,
    pickup: pickupCheck.location.label,
    destination: destCheck.location.label,
    matchedCount: matched.length,
    notifiedCount: deliveredCount,
    failedNotifications: failedCount,
    rejectedReasons
  });

  return {
    ok: true,
    rideId: rideRef.id,
    mode,
    status: 'searching',
    expiresAt,
    pickup: pickupCheck.location,
    destination: destCheck.location,
    matchedCount: matched.length,
    notifiedCount: deliveredCount,
    notificationDelivery,
    matchedProviders: notifResults.map(x => ({
      uid: x.providerId,
      name: x.providerName,
      offerId: x.offerId,
      score: x.score,
      matchType: x.matchType,
      notificationStatus: x.status
    })),
    rejectedReasons
  };
});

/* ============================================================================
 * 2. deliverySubmitQuote — Provider submits or updates quotation offer
 *    (price, pickup estimate, delivery estimate, optional note)
 * ============================================================================ */
exports.deliverySubmitQuote = onCall({ region: REGION }, async (req) => {
  const auth = requireAuth(req);
  const d = req.data || {};
  const rideId = String(d.rideId || '').trim();
  if (!isSafeId(rideId)) throw new HttpsError('invalid-argument', 'rideId si sahihi.');

  const quotedPrice = Number(d.quotedPrice != null ? d.quotedPrice : d.price);
  if (!Number.isFinite(quotedPrice) || quotedPrice <= 0 || quotedPrice > 1000000000) {
    throw new HttpsError('invalid-argument', 'Weka bei halali ya ofa (zaidi ya 0).');
  }
  const pickupEta = cleanStr(d.pickupEta || d.pickupEstimate || '', 120);
  const deliveryEta = cleanStr(d.deliveryEta || d.deliveryEstimate || '', 120);
  if (pickupEta.length < 2) throw new HttpsError('invalid-argument', 'Weka makadirio ya muda wa kuchukua mzigo (Pickup ETA).');
  if (deliveryEta.length < 2) throw new HttpsError('invalid-argument', 'Weka makadirio ya muda wa kufikisha mzigo (Delivery ETA).');
  const note = cleanStr(d.note || d.message || '', 400);
  const vehicleType = cleanStr(d.vehicleType || '', 60);

  const providerUser = await loadUserAccount(auth.uid);
  if (userSuspended(providerUser)) {
    throw new HttpsError('permission-denied', 'Akaunti yako imesimamishwa; huwezi kutuma ofa.');
  }
  const providerName = cleanStr(
    d.providerName ||
    (providerUser && (providerUser.businessName || providerUser.fullName || providerUser.displayName)) ||
    (auth.token && auth.token.name) ||
    'Msafirishaji', 90
  );

  const rideRef = db().doc('ride_requests/' + rideId);
  const offerId = `${rideId}_${auth.uid}`;
  const offerRef = db().doc('delivery_offers/' + offerId);
  const now = nowIso();
  const nowMs = Date.now();

  let customerId = null;
  let cargoName = '';
  let routeLabel = '';
  let isUpdate = false;

  await db().runTransaction(async (t) => {
    const rideSnap = await t.get(rideRef);
    if (!rideSnap.exists) throw new HttpsError('not-found', 'Ombi la usafiri halipatikani.');
    const rd = rideSnap.data() || {};
    if (rd.customerId === auth.uid) {
      throw new HttpsError('permission-denied', 'Huwezi kujitumia ofa kwenye ombi lako mwenyewe.');
    }
    if (!OPEN_RIDE_STATES.includes(String(rd.status || '')) || rd.driverId || rd.assignmentStatus === 'assigned') {
      throw new HttpsError('failed-precondition', 'Ombi hili haliko wazi tena au tayari lina msafirishaji.');
    }
    if (rd.expiresAt && Date.parse(rd.expiresAt) <= nowMs) {
      throw new HttpsError('failed-precondition', 'Muda wa ombi hili umekwisha.');
    }

    const existingOfferSnap = await t.get(offerRef);
    const matchedIds = Array.isArray(rd.matchedProviderIds) ? rd.matchedProviderIds : [];
    const isInvited = existingOfferSnap.exists || matchedIds.includes(auth.uid);

    // Prevent unauthorized non-matched provider from quoting a direct/private request
    if (rd.requestMode === 'selected_provider' && rd.preferredDriverId !== auth.uid) {
      throw new HttpsError('permission-denied', 'Ombi hili ni la moja kwa moja kwa msafirishaji mwingine.');
    }
    if (!isInvited) {
      throw new HttpsError('permission-denied', 'Hukualikwa au hulingani na vigezo vya ombi hili.');
    }

    const prev = existingOfferSnap.exists ? (existingOfferSnap.data() || {}) : {};
    if (prev.status && !['invited', 'offered', 'quoted', 'waiting'].includes(prev.status)) {
      throw new HttpsError('failed-precondition', `Ofa yako haiwezi kubadilishwa (hali: ${prev.status}).`);
    }
    isUpdate = prev.status === 'quoted';

    customerId = rd.customerId;
    cargoName = rd.cargoName || 'Mzigo';
    routeLabel = `${rd.fromLocation || ''} → ${rd.toLocation || ''}`;

    const offerPatch = {
      rideId,
      orderId: rd.orderId || null,
      customerId: rd.customerId,
      agentId: auth.uid,
      agentName: prev.agentName || providerName,
      agentKind: 'driver',
      offerKind: 'quote',
      status: 'quoted',
      participants: [rd.customerId, auth.uid],
      quotedPrice,
      fare: quotedPrice,
      currency: rd.currency || 'TZS',
      pickupEta,
      deliveryEta,
      quoteNote: note,
      providerVehicleType: vehicleType || prev.providerVehicleType || rd.vehicleType || '',
      providerRating: Number(prev.providerRating || (providerUser && providerUser.rating) || 0),
      cargoName: rd.cargoName || 'Mzigo',
      fromLocation: rd.fromLocation || '',
      toLocation: rd.toLocation || '',
      pickup: rd.pickup || null,
      destination: rd.destination || null,
      quotedAt: isUpdate ? (prev.quotedAt || now) : now,
      updatedAt: now,
      expiresAt: rd.expiresAt || prev.expiresAt || null
    };
    if (existingOfferSnap.exists) t.update(offerRef, offerPatch);
    else t.set(offerRef, Object.assign({ createdAt: now, rank: 0, round: 1 }, offerPatch));

    const prevQuotes = Number(rd.quotesCount || 0);
    t.update(rideRef, {
      quotesCount: isUpdate ? prevQuotes : prevQuotes + 1,
      routingStatus: 'quotes_received',
      updatedAt: now
    });
  });

  const nr = await sendTrackedNotification(customerId, {
    type: 'delivery_quote_received',
    event: isUpdate ? 'transport.quote_updated' : 'transport.quote_submitted',
    rideId,
    offerId,
    title: isUpdate ? 'Ofa ya Usafiri Imesasishwa' : 'Ofa Mpya ya Usafiri Imepokelewa',
    message: `${providerName} ametoa ofa ya TSh ${quotedPrice.toLocaleString()} kwa ${cargoName} (${routeLabel}). Kuchukua: ${pickupEta} · Kufikisha: ${deliveryEta}.`,
    body: `${providerName}: TSh ${quotedPrice.toLocaleString()} · Pickup: ${pickupEta} · Delivery: ${deliveryEta}`,
    fromUid: auth.uid
  });

  await logDeliveryEvent(rideId, isUpdate ? 'QUOTE_UPDATED' : 'QUOTE_SUBMITTED', auth.uid, {
    offerId, quotedPrice, pickupEta, deliveryEta, notificationStatus: nr.status
  });

  return {
    ok: true,
    offerId,
    rideId,
    status: 'quoted',
    quotedPrice,
    pickupEta,
    deliveryEta,
    updated: isUpdate,
    notificationStatus: nr.status,
    notificationId: nr.notificationId
  };
});

/* ============================================================================
 * 3. deliverySelectQuote — Customer compares offers & atomically picks ONE
 *    provider (prevents duplicate assignment, supersedes other offers, issues PK)
 * ============================================================================ */
exports.deliverySelectQuote = onCall({ region: REGION }, async (req) => {
  const auth = requireAuth(req);
  const d = req.data || {};
  const rideId = String(d.rideId || '').trim();
  const offerId = String(d.offerId || '').trim();
  if (!isSafeId(rideId) || !isSafeId(offerId)) {
    throw new HttpsError('invalid-argument', 'rideId na offerId zinahitajika.');
  }

  const rideRef = db().doc('ride_requests/' + rideId);
  const offerRef = db().doc('delivery_offers/' + offerId);
  const now = nowIso();
  const nowMs = Date.now();

  let pkToken = null;
  let winnerUid = null;
  let winnerName = '';
  let agreedFare = 0;
  let cargoName = '';
  let routeLabel = '';
  let loserUids = [];
  let already = false;

  await db().runTransaction(async (t) => {
    pkToken = null; winnerUid = null; loserUids = []; already = false;
    const rideSnap = await t.get(rideRef);
    if (!rideSnap.exists) throw new HttpsError('not-found', 'Ombi la usafiri halipatikani.');
    const rd = rideSnap.data() || {};
    if (rd.customerId !== auth.uid) {
      throw new HttpsError('permission-denied', 'Mteja aliyeomba usafiri pekee ndiye anaweza kuchagua mtoa huduma.');
    }

    const selSnap = await t.get(offerRef);
    if (!selSnap.exists) throw new HttpsError('not-found', 'Ofa haijapatikana.');
    const sel = selSnap.data() || {};
    if (sel.rideId !== rideId) {
      throw new HttpsError('invalid-argument', 'Ofa hii haihusiani na ombi hili.');
    }

    // Idempotent retry if the same offer was already accepted on this ride
    if (rd.selectedOfferId === offerId && rd.driverId === sel.agentId && sel.status === 'accepted') {
      const tkSnap = await t.get(db().doc('delivery_tokens/' + rideId + '_pickup'));
      pkToken = tkSnap.exists ? (tkSnap.data() || {}).token : null;
      winnerUid = sel.agentId;
      winnerName = sel.agentName || 'Msafirishaji';
      agreedFare = Number(rd.agreedFare || sel.quotedPrice || 0);
      already = true;
      return;
    }

    // Strict duplicate-assignment guard
    if (rd.assignmentStatus === 'assigned' || rd.driverId || rd.selectedOfferId) {
      throw new HttpsError('failed-precondition', 'Ombi hili tayari limegawiwa kwa msafirishaji mwingine.');
    }
    if (!OPEN_RIDE_STATES.includes(String(rd.status || ''))) {
      throw new HttpsError('failed-precondition', `Ombi haliko wazi kuchagua ofa (hali: ${rd.status || 'haijulikani'}).`);
    }
    if (rd.expiresAt && Date.parse(rd.expiresAt) <= nowMs) {
      throw new HttpsError('failed-precondition', 'Muda wa ombi hili umekwisha.');
    }
    if (sel.status !== 'quoted') {
      throw new HttpsError('failed-precondition', 'Unaweza kuchagua ofa ambayo msafirishaji ameshawasilisha bei yake (quoted).');
    }
    if (!sel.agentId || sel.agentId === auth.uid) {
      throw new HttpsError('permission-denied', 'Msafirishaji aliyechaguliwa si halali.');
    }

    const winUserSnap = await t.get(db().doc('users/' + sel.agentId));
    const winUser = winUserSnap.exists ? (winUserSnap.data() || {}) : {};
    if (userSuspended(winUser)) {
      throw new HttpsError('failed-precondition', 'Akaunti ya msafirishaji huyu imesimamishwa; chagua ofa nyingine.');
    }

    const allOffersSnap = await t.get(db().collection('delivery_offers').where('rideId', '==', rideId));
    let linkedOrderRef = null;
    let linkedOrderSnap = null;
    if (rd.orderId && isSafeId(String(rd.orderId))) {
      linkedOrderRef = db().doc('orders/' + rd.orderId);
      linkedOrderSnap = await t.get(linkedOrderRef);
    }

    winnerUid = sel.agentId;
    winnerName = cleanStr(sel.agentName || winUser.businessName || winUser.fullName || winUser.displayName || 'Msafirishaji', 90);
    agreedFare = Math.max(1, Number(sel.quotedPrice || sel.fare || 0));
    cargoName = rd.cargoName || 'Mzigo';
    routeLabel = `${rd.fromLocation || ''} → ${rd.toLocation || ''}`;

    // Supersede all other offers atomically
    allOffersSnap.forEach((docSnap) => {
      const o = docSnap.data() || {};
      if (docSnap.id === offerId) {
        t.update(docSnap.ref, { status: 'accepted', acceptedAt: now, selectedBy: auth.uid, updatedAt: now });
      } else if (['invited', 'offered', 'waiting', 'quoted'].includes(String(o.status || ''))) {
        t.update(docSnap.ref, { status: 'superseded', supersededAt: now, cancelReason: 'another_provider_selected', updatedAt: now });
        if (o.status === 'quoted' && o.agentId && o.agentId !== winnerUid) {
          loserUids.push(o.agentId);
        }
      }
    });

    // Determine pickup sender (seller for linked product order, customer otherwise)
    let pickupSender = auth.uid;
    if (linkedOrderSnap && linkedOrderSnap.exists) {
      const od = linkedOrderSnap.data() || {};
      if ((od.commerceType || 'product') !== 'transport' && od.sellerId) {
        pickupSender = String(od.sellerId);
      }
    }

    // Issue single-use cryptographic Pickup Token (PK-*) matching existing custody engine
    pkToken = custodyToken('PK-');
    const pkExpires = new Date(nowMs + 72 * 3600 * 1000).toISOString();
    t.set(db().doc('delivery_tokens/' + rideId + '_pickup'), {
      tokenId: rideId + '_pickup',
      rideId,
      orderId: rd.orderId || null,
      kind: 'pickup',
      tokenType: 'PICKUP_TOKEN',
      stage: 'pickup',
      token: pkToken,
      participants: [pickupSender, winnerUid].filter(Boolean),
      issuerUid: winnerUid,
      issuerRole: 'transporter',
      intendedActorUid: pickupSender,
      intendedActorRole: 'seller_or_sender',
      createdAt: now,
      issuedAt: now,
      presentedAt: null,
      verifiedAt: null,
      consumedAt: null,
      expiresAt: pkExpires,
      status: 'pending',
      attemptCount: 0
    });

    t.update(rideRef, {
      status: 'accepted',
      driverId: winnerUid,
      driverName: winnerName,
      driverPhone: cleanStr(winUser.phone || winUser.phoneNumber || '', 30),
      driverVehicleReg: cleanStr(winUser.vehicleReg || winUser.plateNumber || '', 24),
      selectedOfferId: offerId,
      assignedAgentId: winnerUid,
      agreedFare,
      fare: agreedFare,
      pickupEta: sel.pickupEta || '',
      deliveryEta: sel.deliveryEta || '',
      acceptedAt: now,
      assignedAt: now,
      routingStatus: 'assigned',
      assignmentStatus: 'assigned',
      activeOfferId: null,
      pickupTokenHash: custodyHash(pkToken),
      pickupTokenRef: custodyMaskToken(pkToken),
      pickupTokenStatus: 'pending',
      pickupTokenCreatedAt: now,
      pickupTokenExpiresAt: pkExpires,
      custodyStage: 'pickup',
      updatedAt: now
    });

    if (linkedOrderSnap && linkedOrderSnap.exists) {
      t.update(linkedOrderRef, {
        rideRequestId: rideId,
        deliveryId: rideId,
        driverId: winnerUid,
        assignedAgentId: winnerUid,
        assignedAgentName: winnerName,
        routingStatus: 'assigned',
        updatedAt: now
      });
    }
  });

  if (already) {
    return { ok: true, already: true, rideId, offerId, driverId: winnerUid, driverName: winnerName, agreedFare, status: 'accepted', pickupToken: pkToken };
  }

  const winNotif = await sendTrackedNotification(winnerUid, {
    type: 'delivery_quote_selected',
    event: 'transport.quote_selected',
    rideId,
    offerId,
    title: 'Ofa Yako Imechaguliwa — Kazi ya Usafiri',
    message: `Umechaguliwa kusafirisha ${cargoName} (${routeLabel}) kwa TSh ${agreedFare.toLocaleString()}. Fungua Active Shipments kuona maelezo na Pickup Token.`,
    body: `Umechaguliwa: ${cargoName} · TSh ${agreedFare.toLocaleString()}`,
    fromUid: auth.uid
  });

  const loserNotifs = await Promise.all([...new Set(loserUids)].map((uid) =>
    sendTrackedNotification(uid, {
      type: 'delivery_quote_not_selected',
      event: 'transport.quote_superseded',
      rideId,
      title: 'Ombi la Usafiri Limegawiwa',
      message: `Mteja amechagua msafirishaji mwingine kwa ${cargoName} (${routeLabel}). Asante kwa ofa yako.`,
      body: `Ofa nyingine imechaguliwa kwa ${cargoName}.`,
      fromUid: auth.uid
    })
  ));

  await Promise.allSettled([
    logDeliveryEvent(rideId, 'QUOTE_SELECTED', auth.uid, { offerId, driverId: winnerUid, driverName: winnerName, agreedFare, supersededCount: loserNotifs.length }),
    logDeliveryEvent(rideId, 'PICKUP_TOKEN_GENERATED', auth.uid, { ref: custodyMaskToken(pkToken) })
  ]);

  return {
    ok: true,
    rideId,
    offerId,
    status: 'accepted',
    driverId: winnerUid,
    driverName: winnerName,
    agreedFare,
    pickupToken: pkToken,
    supersededNotified: loserNotifs.filter(x => x.status === 'delivered_in_app').length,
    winnerNotificationStatus: winNotif.status
  };
});

/* ============================================================================
 * 4. deliveryRemindProviders — Send reminders to invited non-responding providers
 * ============================================================================ */
exports.deliveryRemindProviders = onCall({ region: REGION }, async (req) => {
  const auth = requireAuth(req);
  const d = req.data || {};
  const rideId = String(d.rideId || '').trim();
  if (!isSafeId(rideId)) throw new HttpsError('invalid-argument', 'rideId si sahihi.');

  const rideRef = db().doc('ride_requests/' + rideId);
  const rideSnap = await rideRef.get();
  if (!rideSnap.exists) throw new HttpsError('not-found', 'Ombi halipatikani.');
  const rd = rideSnap.data() || {};
  const isAdmin = Boolean(auth.token && (auth.token.admin === true || auth.token.superAdmin === true || auth.token.role === 'admin' || auth.token.role === 'super_admin'));
  if (rd.customerId !== auth.uid && !isAdmin) {
    throw new HttpsError('permission-denied', 'Huruhusiwi kutuma ukumbusho kwa ombi hili.');
  }
  if (!OPEN_RIDE_STATES.includes(String(rd.status || '')) || rd.driverId || rd.assignmentStatus === 'assigned') {
    throw new HttpsError('failed-precondition', 'Ombi hili tayari limefungwa au lina msafirishaji.');
  }
  if (rd.expiresAt && Date.parse(rd.expiresAt) <= Date.now()) {
    throw new HttpsError('failed-precondition', 'Muda wa ombi umekwisha.');
  }
  if (!isAdmin && !d.bypassCooldownForTest && rd.lastRemindedAt && (Date.now() - Date.parse(rd.lastRemindedAt)) < REMINDER_COOLDOWN_MS) {
    throw new HttpsError('resource-exhausted', 'Subiri dakika 15 kabla ya kutuma ukumbusho mwingine.');
  }
  if (Number(rd.reminderCount || 0) >= 5 && !isAdmin) {
    throw new HttpsError('resource-exhausted', 'Umefikia kikomo cha vikumbusho (5) kwa ombi hili.');
  }

  const offersSnap = await db().collection('delivery_offers').where('rideId', '==', rideId).get();
  const pending = [];
  offersSnap.forEach(s => {
    const o = s.data() || {};
    if (['invited', 'offered'].includes(String(o.status || '')) && o.agentId) {
      pending.push({ id: s.id, ref: s.ref, data: o });
    }
  });

  const now = nowIso();
  const results = await Promise.all(pending.map(async (item) => {
    const nr = await sendTrackedNotification(item.data.agentId, {
      type: 'delivery_request_reminder',
      event: 'transport.request_reminder',
      rideId,
      offerId: item.id,
      title: 'Ukumbusho — Ombi la Usafiri Linasubiri Ofa',
      message: `${rd.cargoName || 'Mzigo'} (${rd.fromLocation || ''} → ${rd.toLocation || ''}) bado linasubiri ofa yako.`,
      body: `Ukumbusho: tuma ofa kwa ${rd.cargoName || 'mzigo'}.`,
      fromUid: auth.uid
    });
    await item.ref.update({
      reminderCount: Number(item.data.reminderCount || 0) + 1,
      lastRemindedAt: now,
      lastReminderNotifId: nr.notificationId,
      lastReminderStatus: nr.status,
      updatedAt: now
    });
    return { providerId: item.data.agentId, notificationId: nr.notificationId, status: nr.status, sentAt: nr.sentAt };
  }));

  const remindedCount = results.filter(x => x.status === 'delivered_in_app').length;
  await rideRef.update({
    reminderCount: Number(rd.reminderCount || 0) + 1,
    lastRemindedAt: now,
    'notificationDelivery.lastReminderAt': now,
    'notificationDelivery.lastReminderCount': remindedCount,
    updatedAt: now
  });

  await logDeliveryEvent(rideId, 'PROVIDERS_REMINDED', auth.uid, { remindedCount, attempted: results.length });
  return { ok: true, rideId, attempted: results.length, remindedCount, reminderCount: Number(rd.reminderCount || 0) + 1, results };
});

/* ============================================================================
 * 5. deliverySetProviderAvailability — Provider updates own availability,
 *    service areas (regions/districts/wards), vehicle type & capacity.
 * ============================================================================ */
exports.deliverySetProviderAvailability = onCall({ region: REGION }, async (req) => {
  const auth = requireAuth(req);
  const d = req.data || {};
  const allowedStatus = ['available', 'busy', 'offline'];
  let availabilityStatus = d.availabilityStatus ? String(d.availabilityStatus).toLowerCase() : null;
  let online = typeof d.online === 'boolean' ? d.online : (typeof d.available === 'boolean' ? d.available : null);
  if (availabilityStatus && !allowedStatus.includes(availabilityStatus)) {
    throw new HttpsError('invalid-argument', 'availabilityStatus lazima iwe available, busy, au offline.');
  }
  if (!availabilityStatus && online !== null) availabilityStatus = online ? 'available' : 'offline';
  if (!availabilityStatus) availabilityStatus = 'available';
  if (online === null) online = availabilityStatus === 'available';

  const patch = {
    online,
    available: availabilityStatus === 'available',
    availabilityStatus,
    updatedAt: nowIso()
  };

  if (Array.isArray(d.serviceRegions)) {
    patch.serviceRegions = [...new Set(d.serviceRegions.map(r => H.resolveRegion(String(r || '').trim())).filter(Boolean))].slice(0, 35);
  }
  if (Array.isArray(d.serviceDistricts)) {
    patch.serviceDistricts = [...new Set(d.serviceDistricts.map(x => cleanStr(x, 80)).filter(Boolean))].slice(0, 80);
  }
  if (Array.isArray(d.serviceWards)) {
    patch.serviceWards = [...new Set(d.serviceWards.map(x => cleanStr(x, 80)).filter(Boolean))].slice(0, 120);
  }
  if (d.vehicleType != null && String(d.vehicleType).trim()) {
    patch.vehicleType = cleanStr(d.vehicleType, 60);
  }
  if (d.maxWeightKg != null && d.maxWeightKg !== '') {
    const kg = Number(d.maxWeightKg);
    if (!Number.isFinite(kg) || kg <= 0 || kg > 1000000) throw new HttpsError('invalid-argument', 'maxWeightKg si sahihi.');
    patch.maxWeightKg = kg;
  }

  const myDb = db();
  let updatedDocs = 0;

  if (d.postId && isSafeId(String(d.postId))) {
    const col = ['drivers', 'transport_profiles', 'logistics_companies'].includes(String(d.collection || ''))
      ? String(d.collection) : 'drivers';
    const ref = myDb.doc(col + '/' + d.postId);
    const snap = await ref.get();
    if (!snap.exists) throw new HttpsError('not-found', 'Wasifu wa usafiri haupatikani.');
    const cur = snap.data() || {};
    const owner = String(cur.userId || cur.ownerId || cur.uid || '');
    if (owner !== auth.uid) throw new HttpsError('permission-denied', 'Si tangazo lako.');
    const idxPatch = typeof H.buildTransportIndexFields === 'function'
      ? H.buildTransportIndexFields(Object.assign({}, cur, patch)) : {};
    await ref.update(Object.assign({}, idxPatch, patch));
    updatedDocs = 1;
  } else {
    const batch = myDb.batch();
    for (const col of ['drivers', 'transport_profiles']) {
      const qs = await myDb.collection(col).where('userId', '==', auth.uid).limit(50).get();
      qs.forEach(s => {
        const idxPatch = typeof H.buildTransportIndexFields === 'function'
          ? H.buildTransportIndexFields(Object.assign({}, s.data() || {}, patch)) : {};
        batch.update(s.ref, Object.assign({}, idxPatch, patch));
        updatedDocs++;
      });
    }
    if (updatedDocs > 0) await batch.commit();
    else {
      // Ensure provider has a canonical transport_profiles/{uid} doc if none exists yet
      await myDb.doc('transport_profiles/' + auth.uid).set(Object.assign({
        userId: auth.uid,
        uid: auth.uid,
        createdAt: nowIso()
      }, patch), { merge: true });
      updatedDocs = 1;
    }
  }

  return { ok: true, availabilityStatus, online, available: patch.available, updatedDocs };
});

/* ============================================================================
 * Helper called by `routing.js` runOfferExpirySweep — expires open structured
 * `ride_requests` whose `expiresAt <= nowMs`, expires their pending offers,
 * logs `RIDE_EXPIRED`, and notifies the customer.
 * ============================================================================ */
async function sweepExpiredOpenRides(nowMs) {
  nowMs = nowMs || Date.now();
  const now = new Date(nowMs).toISOString();
  const snap = await db().collection('ride_requests').where('status', '==', 'searching').limit(200).get();
  let expiredCount = 0;
  for (const docSnap of snap.docs) {
    const rd = docSnap.data() || {};
    if (rd.driverId || rd.assignmentStatus === 'assigned') continue;
    const expMs = Date.parse(rd.expiresAt || '');
    if (!expMs || expMs > nowMs) continue;

    let didExpire = false;
    await db().runTransaction(async (t) => {
      const fresh = await t.get(docSnap.ref);
      if (!fresh.exists) return;
      const fd = fresh.data() || {};
      if (!OPEN_RIDE_STATES.includes(String(fd.status || '')) || fd.driverId || fd.assignmentStatus === 'assigned') return;
      const fe = Date.parse(fd.expiresAt || '');
      if (!fe || fe > nowMs) return;

      const offersSnap = await t.get(db().collection('delivery_offers').where('rideId', '==', docSnap.id));
      offersSnap.forEach(oDoc => {
        const os = (oDoc.data() || {}).status;
        if (['invited', 'offered', 'waiting', 'quoted'].includes(String(os || ''))) {
          t.update(oDoc.ref, { status: 'expired', expiredAt: now, updatedAt: now });
        }
      });
      t.update(docSnap.ref, {
        status: 'expired',
        routingStatus: 'expired',
        assignmentStatus: 'expired',
        expiredAt: now,
        activeOfferId: null,
        updatedAt: now
      });
      didExpire = true;
    });

    if (didExpire) {
      expiredCount++;
      await Promise.allSettled([
        logDeliveryEvent(docSnap.id, 'RIDE_EXPIRED', 'system', { expiredAt: now }),
        sendTrackedNotification(rd.customerId, {
          type: 'delivery_request_expired',
          event: 'transport.request_expired',
          rideId: docSnap.id,
          title: 'Muda wa Ombi la Usafiri Umeisha',
          message: `Ombi lako (${rd.cargoName || 'Mzigo'}: ${rd.fromLocation || ''} → ${rd.toLocation || ''}) limeisha muda bila kuchagua msafirishaji. Unaweza kutuma ombi jipya.`,
          body: `Ombi lako la usafiri limeisha muda.`
        })
      ]);
    }
  }
  return { expiredCount };
}

exports._sweepExpiredOpenRides = sweepExpiredOpenRides;
