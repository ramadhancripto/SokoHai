/* ============================================================================
 * functions/services-market.js — Two-Way Services Marketplace Callables
 * ----------------------------------------------------------------------------
 * Allows BOTH ordinary customers AND registered Service Providers (dual-role)
 * to submit service requests (open/broadcast OR direct to a specific provider),
 * providers to publish services & submit competitive quotations, requesters to
 * compare offers & atomically select ONE provider, and participants to update
 * job lifecycle & completion.
 *
 * Reuses EXISTING collections ONLY (ZERO duplicate Services engine):
 *   - services/{id}       (existing published services)
 *   - requests/{id}       (existing service requests)
 *   - offers/{id}         (existing offers — kind: 'service_quote')
 *   - orders/{id}         (existing service orders — collectionName: 'services')
 *   - notifications/{id}  (existing notification center + pushOnNotification)
 * ============================================================================ */
'use strict';

const admin = require('firebase-admin');
const { HttpsError } = require('firebase-functions/v2/https');
const { onCall } = require('./errors');
const H = require('./shared/admin-hierarchy');

const REGION = 'europe-west1';
const db = () => admin.firestore();
const nowIso = () => new Date().toISOString();

const MAX_MATCHED_SERVICE_PROVIDERS = 40;
const OPEN_REQUEST_STATUSES = ['pending', 'quoted'];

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

function userSuspended(ud) {
  if (!ud || typeof ud !== 'object') return false;
  if (ud.suspended === true || ud.isSuspended === true || ud.banned === true) return true;
  return ['suspended', 'banned', 'disabled', 'deleted', 'inactive'].includes(String(ud.accountStatus || '').toLowerCase());
}

async function loadUser(uid) {
  if (!uid) return null;
  try {
    const s = await db().doc('users/' + uid).get();
    return s.exists ? (s.data() || {}) : null;
  } catch (_) { return null; }
}

async function notifyUser(userId, payload) {
  const uid = String(userId || '').trim();
  const sentAt = nowIso();
  if (!uid) return { userId: '', notificationId: null, status: 'skipped_no_uid', sentAt };
  try {
    const ref = db().collection('notifications').doc();
    await ref.set(Object.assign({
      userId: uid,
      read: false,
      seen: false,
      system: true,
      channel: 'in_app',
      deliveryStatus: 'queued_in_app',
      createdAt: sentAt
    }, payload));
    return { userId: uid, notificationId: ref.id, status: 'delivered_in_app', sentAt };
  } catch (err) {
    return { userId: uid, notificationId: null, status: 'failed', error: String((err && err.message) || err).slice(0, 120), sentAt };
  }
}

/* ============================================================================
 * 1. serviceSubmitRequest — Customer OR Service Provider submits direct/open
 *    service request (dual-role enabled; self-request strictly prevented)
 * ============================================================================ */
exports.serviceSubmitRequest = onCall({ region: REGION }, async (req) => {
  const auth = requireAuth(req);
  const d = req.data || {};

  const callerUser = await loadUser(auth.uid);
  if (userSuspended(callerUser)) {
    throw new HttpsError('permission-denied', 'Akaunti yako imesimamishwa.');
  }

  const title = cleanStr(d.title || d.itemTitle || '', 140);
  if (title.length < 3) throw new HttpsError('invalid-argument', 'Andika kichwa cha huduma unayohitaji (angalau herufi 3).');

  const description = cleanStr(d.description || d.detail1 || '', 1000);
  if (description.length < 5) throw new HttpsError('invalid-argument', 'Eleza mahitaji ya huduma (angalau herufi 5).');

  const budget = d.budget != null && d.budget !== '' ? Number(d.budget) : 0;
  if (!Number.isFinite(budget) || budget < 0 || budget > 1000000000) {
    throw new HttpsError('invalid-argument', 'Bajeti si sahihi.');
  }

  const category = cleanStr(d.category || '', 80);
  const serviceMode = ['physical', 'online', 'flexible'].includes(String(d.serviceMode || '').toLowerCase())
    ? String(d.serviceMode).toLowerCase()
    : 'physical';

  // Structured location required for physical/on-site open requests, optional for purely online
  let locationObj = null;
  if (d.location && typeof d.location === 'object' && d.location.region) {
    const locCheck = H.validateAdminLocation(d.location, { requireDistrict: true, strictRegion: true });
    if (!locCheck.ok) throw new HttpsError('invalid-argument', 'Eneo la huduma: ' + locCheck.message);
    locationObj = locCheck.location;
  } else if (serviceMode === 'physical' && !d.targetProviderId && !d.serviceId) {
    throw new HttpsError('invalid-argument', 'Chagua Mkoa na Wilaya kwa ombi la huduma ya mahali (on-site).');
  }

  const isDirect = Boolean(d.targetProviderId || d.serviceId || d.requestMode === 'direct');
  const requestMode = isDirect ? 'direct' : 'open';
  const senderName = cleanStr(
    d.senderName ||
    (callerUser && (callerUser.fullName || callerUser.displayName || callerUser.businessName)) ||
    (auth.token && auth.token.name) ||
    'Mtumiaji', 90
  );

  // Detect if requester also has published services (dual-role marker — informative only)
  const myServicesSnap = await db().collection('services').where('userId', '==', auth.uid).limit(1).get().catch(() => ({ empty: true }));
  const requesterIsAlsoProvider = !myServicesSnap.empty;

  const createdMs = Date.now();
  const createdAt = new Date(createdMs).toISOString();
  const expiresInHours = Math.max(2, Math.min(336, Number(d.expiresInHours) || 72));
  const expiresAt = new Date(createdMs + expiresInHours * 3600 * 1000).toISOString();

  let targetProviderId = '';
  let targetServiceId = null;
  let matched = [];

  if (requestMode === 'direct') {
    let svcData = null;
    if (d.serviceId && isSafeId(String(d.serviceId))) {
      const ss = await db().doc('services/' + d.serviceId).get();
      if (!ss.exists) throw new HttpsError('not-found', 'Huduma iliyochaguliwa haipatikani.');
      svcData = ss.data() || {};
      if (svcData.adminHidden === true || String(svcData.status || '').toLowerCase() === 'paused') {
        throw new HttpsError('failed-precondition', 'Huduma hii imesimamishwa kwa sasa.');
      }
      targetServiceId = ss.id;
      targetProviderId = String(svcData.userId || d.targetProviderId || '').trim();
    } else {
      targetProviderId = cleanStr(d.targetProviderId || '', 140);
    }
    if (!targetProviderId || !isSafeId(targetProviderId)) {
      throw new HttpsError('invalid-argument', 'Chagua mtoa huduma halali.');
    }
    if (targetProviderId === auth.uid) {
      throw new HttpsError('permission-denied', 'Huwezi kujitumia ombi la huduma mwenyewe.');
    }
    const provUser = await loadUser(targetProviderId);
    if (userSuspended(provUser)) {
      throw new HttpsError('failed-precondition', 'Mtoa huduma huyu hayupo hai kwa sasa.');
    }
    matched = [{
      uid: targetProviderId,
      serviceId: targetServiceId,
      score: 150,
      locLevel: 'direct',
      name: cleanStr((svcData && (svcData.providerName || svcData.sellerName || svcData.title)) || (provUser && (provUser.fullName || provUser.displayName)) || 'Mtoa Huduma', 90)
    }];
  } else {
    // Open request: indexed, cursor-paginated service lookup (NO fixed limit(250) truncation) [HARDENING A3]
    const fetchPages = async (baseQ, pageSize = 200, maxDocs = 5000) => {
      const out = [];
      let cursor = null;
      while (out.length < maxDocs) {
        const q = cursor ? baseQ.startAfter(cursor).limit(pageSize) : baseQ.limit(pageSize);
        const snap = await q.get();
        if (!snap || snap.empty) break;
        snap.docs.forEach(doc => out.push(doc));
        if (snap.docs.length < pageSize) break;
        cursor = snap.docs[snap.docs.length - 1];
      }
      return out;
    };
    const svcCol = db().collection('services');
    const seen = new Map();
    const addSvc = (s) => { if (!seen.has(s.id)) seen.set(s.id, Object.assign({ id: s.id }, s.data() || {})); };
    const reqRegion = locationObj && locationObj.region ? H.resolveRegion(locationObj.region) : '';
    const reqRegionKey = reqRegion ? H.norm(reqRegion) : '';
    const svcKey = H.norm(category || '').slice(0, 80);

    const queries = [];
    if (reqRegionKey) {
      queries.push(svcCol.where('activeRegions', 'array-contains-any', [reqRegionKey, 'nationwide']));
      queries.push(svcCol.where('region', '==', reqRegion));
      queries.push(svcCol.where('serviceRegions', 'array-contains', reqRegion));
    }
    if (serviceMode === 'online' || !reqRegionKey) {
      queries.push(svcCol.where('activeRegions', 'array-contains', 'nationwide'));
      queries.push(svcCol.where('groupType', '==', 'online'));
      if (svcKey && svcKey !== 'all' && svcKey !== 'other' && svcKey !== 'nyingine') {
        queries.push(svcCol.where('serviceKey', '==', svcKey));
        queries.push(svcCol.where('category', '==', category));
      }
    } else if (reqRegionKey && svcKey && svcKey !== 'all' && svcKey !== 'other' && svcKey !== 'nyingine') {
      // Composite-indexed region + category filter avoids scanning other regions
      queries.push(svcCol.where('region', '==', reqRegion).where('category', '==', category));
    }
    if (queries.length > 0) {
      const resLists = await Promise.all(queries.map(q => fetchPages(q, 200, 5000).catch(() => [])));
      for (const l of resLists) for (const s of l) addSvc(s);
    }
    // Legacy free-text fallback ONLY if indexed/equality queries returned zero candidates
    if (seen.size === 0) {
      const cfgSnap = await db().doc('system/matching_config').get().catch(() => null);
      const strictOnly = Boolean(cfgSnap && cfgSnap.exists && (cfgSnap.data() || {}).strictIndexedOnly === true);
      if (!strictOnly) {
        const allDocs = await fetchPages(svcCol, 200, 5000).catch(() => []);
        for (const s of allDocs) addSvc(s);
      }
    }

    const candidates = [...seen.values()];
    const uids = [...new Set(candidates.map(c => String(c.userId || '')).filter(Boolean))];
    const uMap = {};
    for (let i = 0; i < uids.length; i += 100) {
      const chunk = uids.slice(i, i + 100);
      try {
        const snaps = await db().getAll(...chunk.map(u => db().doc('users/' + u)));
        snaps.forEach((s, idx) => { uMap[chunk[idx]] = (s && s.exists) ? (s.data() || {}) : null; });
      } catch (_) {
        await Promise.all(chunk.map(async u => { uMap[u] = await loadUser(u); }));
      }
    }

    const bestByUid = new Map();
    for (const svc of candidates) {
      const uid = String(svc.userId || '');
      if (!uid || uid === auth.uid) continue;
      const merged = Object.assign({}, svc, { suspended: userSuspended(uMap[uid]) });
      const res = H.matchServiceProvider(merged, {
        category,
        title,
        mode: serviceMode,
        location: locationObj,
        excludeUid: auth.uid
      });
      if (!res.eligible) continue;
      const prev = bestByUid.get(uid);
      if (!prev || res.score > prev.score || (res.score === prev.score && String(svc.id) < String(prev.serviceId))) {
        const u = uMap[uid] || {};
        bestByUid.set(uid, {
          uid,
          serviceId: svc.id,
          score: res.score,
          locLevel: res.locLevel,
          name: cleanStr(svc.providerName || svc.sellerName || u.businessName || u.fullName || u.displayName || 'Mtoa Huduma', 90)
        });
      }
    }
    // Deterministic ranking: score DESC, uid ASC tie-breaker
    matched = [...bestByUid.values()]
      .sort((a, b) => (b.score - a.score) || String(a.uid).localeCompare(String(b.uid)))
      .slice(0, MAX_MATCHED_SERVICE_PROVIDERS);
  }

  const matchedProviderIds = matched.map(m => m.uid);
  const reqRef = db().collection('requests').doc();

  await reqRef.set({
    kind: 'service',
    type: 'service_request',
    requestMode,
    senderId: auth.uid,
    senderName,
    requesterIsAlsoProvider,
    receiverId: requestMode === 'direct' ? targetProviderId : '',
    targetServiceId,
    itemId: targetServiceId || reqRef.id,
    itemTitle: title,
    title,
    category,
    serviceMode,
    detail1: description,
    description,
    detail2: budget,
    budget,
    currency: 'TZS',
    preferredDate: cleanStr(d.preferredDate || '', 40),
    location: locationObj,
    locationLabel: locationObj ? locationObj.label : (serviceMode === 'online' ? 'Mtandaoni (Online)' : cleanStr(d.locationLabel || '', 120)),
    region: locationObj ? locationObj.region : '',
    district: locationObj ? locationObj.district : '',
    ward: locationObj ? locationObj.ward : '',
    matchedProviderIds,
    matchedCount: matched.length,
    quotesCount: 0,
    selectedOfferId: null,
    assignedProviderId: null,
    assignedProviderName: null,
    agreedPrice: null,
    orderId: null,
    status: 'pending',
    createdAt,
    updatedAt: createdAt,
    expiresAt
  });

  // Notify all matched providers via existing `notifications` collection
  const notifEntries = await Promise.all(matched.map(async (m) => {
    const locTxt = locationObj ? ` · ${locationObj.label}` : (serviceMode === 'online' ? ' · Online' : '');
    const budTxt = budget > 0 ? ` · Bajeti TSh ${budget.toLocaleString()}` : '';
    const nr = await notifyUser(m.uid, {
      type: 'service_request_new',
      event: 'service.request_created',
      requestId: reqRef.id,
      title: requestMode === 'direct' ? 'Ombi la Moja kwa Moja la Huduma' : 'Ombi Jipya la Huduma — Tuma Ofa',
      message: `${senderName} anahitaji: ${title}${locTxt}${budTxt}. Fungua Huduma Hub kutuma ofa yako.`,
      body: `${title}${locTxt}${budTxt}`,
      fromUid: auth.uid
    });
    return {
      providerId: m.uid,
      providerName: m.name,
      score: m.score,
      notificationId: nr.notificationId,
      status: nr.status,
      sentAt: nr.sentAt
    };
  }));

  const delivered = notifEntries.filter(x => x.status === 'delivered_in_app').length;
  const notificationDelivery = {
    attempted: notifEntries.length,
    delivered,
    failed: notifEntries.length - delivered,
    entries: notifEntries.map(x => ({ providerId: x.providerId, notificationId: x.notificationId, status: x.status, sentAt: x.sentAt }))
  };

  await reqRef.update({ notifiedCount: delivered, notificationDelivery, updatedAt: nowIso() });

  return {
    ok: true,
    requestId: reqRef.id,
    requestMode,
    status: 'pending',
    requesterIsAlsoProvider,
    matchedCount: matched.length,
    notifiedCount: delivered,
    notificationDelivery,
    expiresAt
  };
});

/* ============================================================================
 * 2. serviceSubmitOffer — Service Provider submits/updates a quote on a request
 *    Written to existing `offers/{requestId}_{providerUid}` collection.
 * ============================================================================ */
exports.serviceSubmitOffer = onCall({ region: REGION }, async (req) => {
  const auth = requireAuth(req);
  const d = req.data || {};
  const requestId = String(d.requestId || '').trim();
  if (!isSafeId(requestId)) throw new HttpsError('invalid-argument', 'requestId si sahihi.');

  const proposedPrice = Number(d.proposedPrice != null ? d.proposedPrice : d.price);
  if (!Number.isFinite(proposedPrice) || proposedPrice <= 0 || proposedPrice > 1000000000) {
    throw new HttpsError('invalid-argument', 'Weka bei halali ya ofa (zaidi ya 0).');
  }
  const startEstimate = cleanStr(d.startEstimate || d.availability || '', 120);
  const estimatedDuration = cleanStr(d.estimatedDuration || d.duration || '', 120);
  const message = cleanStr(d.message || d.note || '', 600);
  if (message.length < 2 && !startEstimate && !estimatedDuration) {
    throw new HttpsError('invalid-argument', 'Weka maelezo mafupi ya ofa au muda wa kuanza/kukamilisha.');
  }

  const provUser = await loadUser(auth.uid);
  if (userSuspended(provUser)) {
    throw new HttpsError('permission-denied', 'Akaunti yako imesimamishwa.');
  }
  const providerName = cleanStr(
    d.providerName ||
    (provUser && (provUser.businessName || provUser.fullName || provUser.displayName)) ||
    (auth.token && auth.token.name) ||
    'Mtoa Huduma', 90
  );

  const reqRef = db().doc('requests/' + requestId);
  const offerId = `${requestId}_${auth.uid}`;
  const offerRef = db().doc('offers/' + offerId);
  const now = nowIso();
  const nowMs = Date.now();

  let requesterUid = null;
  let reqTitle = '';
  let isUpdate = false;

  await db().runTransaction(async (t) => {
    const rs = await t.get(reqRef);
    if (!rs.exists) throw new HttpsError('not-found', 'Ombi la huduma halipatikani.');
    const rd = rs.data() || {};
    if (rd.senderId === auth.uid) {
      throw new HttpsError('permission-denied', 'Huwezi kujitolea ofa kwenye ombi lako mwenyewe.');
    }
    if (!OPEN_REQUEST_STATUSES.includes(String(rd.status || '')) || rd.assignedProviderId || rd.selectedOfferId) {
      throw new HttpsError('failed-precondition', 'Ombi hili tayari limegawiwa au limefungwa.');
    }
    if (rd.expiresAt && Date.parse(rd.expiresAt) <= nowMs) {
      throw new HttpsError('failed-precondition', 'Muda wa ombi hili umekwisha.');
    }

    const mode = rd.requestMode || (rd.receiverId ? 'direct' : 'open');
    const matchedIds = Array.isArray(rd.matchedProviderIds) ? rd.matchedProviderIds : [];
    if (mode === 'direct' && rd.receiverId && rd.receiverId !== auth.uid) {
      throw new HttpsError('permission-denied', 'Ombi hili ni la moja kwa moja kwa mtoa huduma mwingine.');
    }
    if (mode === 'open' && !matchedIds.includes(auth.uid)) {
      throw new HttpsError('permission-denied', 'Hukulinganishwa na ombi hili la huduma.');
    }

    const existing = await t.get(offerRef);
    const prev = existing.exists ? (existing.data() || {}) : {};
    if (existing.exists && prev.status && prev.status !== 'pending') {
      throw new HttpsError('failed-precondition', `Ofa haiwezi kubadilishwa (hali: ${prev.status}).`);
    }
    isUpdate = existing.exists;

    requesterUid = rd.senderId;
    reqTitle = rd.title || rd.itemTitle || 'Huduma';

    const payload = {
      kind: 'service_quote',
      collectionName: 'services',
      requestId,
      requestTitle: reqTitle,
      serviceId: d.serviceId && isSafeId(String(d.serviceId)) ? String(d.serviceId) : (rd.targetServiceId || null),
      buyerId: rd.senderId,
      buyerName: rd.senderName || 'Mteja',
      sellerId: auth.uid,
      providerId: auth.uid,
      providerName,
      proposedPrice,
      currentPrice: proposedPrice,
      currency: rd.currency || 'TZS',
      startEstimate,
      estimatedDuration,
      message,
      locationLabel: rd.locationLabel || '',
      status: 'pending',
      createdAt: isUpdate ? (prev.createdAt || now) : now,
      updatedAt: now,
      expiresAt: rd.expiresAt || null
    };
    if (existing.exists) t.update(offerRef, payload);
    else t.set(offerRef, payload);

    const nextCount = isUpdate ? Number(rd.quotesCount || 1) : Number(rd.quotesCount || 0) + 1;
    t.update(reqRef, { status: 'quoted', quotesCount: nextCount, updatedAt: now });
  });

  const nr = await notifyUser(requesterUid, {
    type: 'service_offer_received',
    event: isUpdate ? 'service.offer_updated' : 'service.offer_submitted',
    requestId,
    offerId,
    title: isUpdate ? 'Ofa ya Huduma Imesasishwa' : 'Ofa Mpya ya Huduma Imepokelewa',
    message: `${providerName} ametoa ofa ya TSh ${proposedPrice.toLocaleString()} kwa "${reqTitle}"${startEstimate ? ' · Kuanza: ' + startEstimate : ''}${estimatedDuration ? ' · Muda: ' + estimatedDuration : ''}.`,
    body: `${providerName}: TSh ${proposedPrice.toLocaleString()} kwa ${reqTitle}`,
    fromUid: auth.uid
  });

  return {
    ok: true,
    offerId,
    requestId,
    status: 'pending',
    proposedPrice,
    startEstimate,
    estimatedDuration,
    updated: isUpdate,
    notificationId: nr.notificationId,
    notificationStatus: nr.status
  };
});

/* ============================================================================
 * 3. serviceSelectOffer — Requester atomically selects ONE provider offer;
 *    supersedes all other offers & creates canonical `orders/{id}` service job.
 * ============================================================================ */
exports.serviceSelectOffer = onCall({ region: REGION }, async (req) => {
  const auth = requireAuth(req);
  const d = req.data || {};
  const requestId = String(d.requestId || '').trim();
  const offerId = String(d.offerId || '').trim();
  if (!isSafeId(requestId) || !isSafeId(offerId)) {
    throw new HttpsError('invalid-argument', 'requestId na offerId zinahitajika.');
  }

  const reqRef = db().doc('requests/' + requestId);
  const offerRef = db().doc('offers/' + offerId);
  const orderRef = db().collection('orders').doc();
  const now = nowIso();
  const nowMs = Date.now();

  let winnerUid = null;
  let winnerName = '';
  let agreedPrice = 0;
  let reqTitle = '';
  let createdOrderId = null;
  let loserUids = [];
  let already = false;

  await db().runTransaction(async (t) => {
    winnerUid = null; loserUids = []; already = false; createdOrderId = null;
    const rs = await t.get(reqRef);
    if (!rs.exists) throw new HttpsError('not-found', 'Ombi la huduma halipatikani.');
    const rd = rs.data() || {};
    if (rd.senderId !== auth.uid) {
      throw new HttpsError('permission-denied', 'Mwenye ombi pekee ndiye anaweza kuchagua mtoa huduma.');
    }

    const os = await t.get(offerRef);
    if (!os.exists) throw new HttpsError('not-found', 'Ofa haijapatikana.');
    const od = os.data() || {};
    if (od.requestId !== requestId) {
      throw new HttpsError('invalid-argument', 'Ofa hii haihusiani na ombi hili.');
    }

    if (rd.selectedOfferId === offerId && rd.assignedProviderId === od.sellerId && od.status === 'accepted') {
      winnerUid = od.sellerId;
      winnerName = od.providerName || 'Mtoa Huduma';
      agreedPrice = Number(rd.agreedPrice || od.proposedPrice || 0);
      createdOrderId = rd.orderId || od.acceptedOrderId || null;
      already = true;
      return;
    }

    if (rd.assignedProviderId || rd.selectedOfferId || !OPEN_REQUEST_STATUSES.includes(String(rd.status || ''))) {
      throw new HttpsError('failed-precondition', 'Ombi hili tayari limegawiwa kwa mtoa huduma mwingine au limefungwa.');
    }
    if (rd.expiresAt && Date.parse(rd.expiresAt) <= nowMs) {
      throw new HttpsError('failed-precondition', 'Muda wa ombi umekwisha.');
    }
    if (od.status !== 'pending') {
      throw new HttpsError('failed-precondition', 'Ofa hii haipo wazi tena.');
    }
    if (!od.sellerId || od.sellerId === auth.uid) {
      throw new HttpsError('permission-denied', 'Mtoa huduma si halali.');
    }

    const provSnap = await t.get(db().doc('users/' + od.sellerId));
    const provUser = provSnap.exists ? (provSnap.data() || {}) : {};
    if (userSuspended(provUser)) {
      throw new HttpsError('failed-precondition', 'Akaunti ya mtoa huduma huyu imesimamishwa; chagua ofa nyingine.');
    }

    const allOffers = await t.get(db().collection('offers').where('requestId', '==', requestId));
    winnerUid = od.sellerId;
    winnerName = cleanStr(od.providerName || provUser.businessName || provUser.fullName || provUser.displayName || 'Mtoa Huduma', 90);
    agreedPrice = Math.max(1, Number(od.proposedPrice || od.currentPrice || 0));
    reqTitle = rd.title || rd.itemTitle || 'Huduma';
    createdOrderId = orderRef.id;

    allOffers.forEach(s => {
      const x = s.data() || {};
      if (s.id === offerId) {
        t.update(s.ref, { status: 'accepted', acceptedAt: now, acceptedOrderId: createdOrderId, updatedAt: now });
      } else if (x.status === 'pending') {
        t.update(s.ref, { status: 'superseded', supersededAt: now, updatedAt: now });
        if (x.sellerId && x.sellerId !== winnerUid) loserUids.push(x.sellerId);
      }
    });

    // Canonical unpaid service order (matches existing firestore.rules & I-I1 invariant:
    // NEVER claims 'held'/paid before server-verified wallet/PesaPal settlement!)
    t.set(orderRef, {
      orderId: createdOrderId,
      collectionName: 'services',
      commerceType: 'service',
      kind: 'service_job',
      requestId,
      offerId,
      itemId: od.serviceId || rd.targetServiceId || requestId,
      itemTitle: reqTitle,
      category: rd.category || '',
      description: rd.description || rd.detail1 || '',
      locationLabel: rd.locationLabel || '',
      location: rd.location || null,
      buyerId: auth.uid,
      buyerName: rd.senderName || 'Mteja',
      sellerId: winnerUid,
      providerId: winnerUid,
      sellerName: winnerName,
      amount: agreedPrice,
      currency: rd.currency || 'TZS',
      startEstimate: od.startEstimate || '',
      estimatedDuration: od.estimatedDuration || '',
      status: 'awaiting_payment',
      jobStatus: 'accepted',
      paymentStatus: 'unpaid',
      paymentVerified: false,
      createdAt: now,
      updatedAt: now
    });

    t.update(reqRef, {
      status: 'accepted',
      receiverId: winnerUid,
      assignedProviderId: winnerUid,
      assignedProviderName: winnerName,
      selectedOfferId: offerId,
      agreedPrice,
      orderId: createdOrderId,
      acceptedAt: now,
      updatedAt: now
    });
  });

  if (already) {
    return { ok: true, already: true, requestId, offerId, orderId: createdOrderId, providerId: winnerUid, providerName: winnerName, agreedPrice, status: 'accepted' };
  }

  const winNotif = await notifyUser(winnerUid, {
    type: 'service_offer_selected',
    event: 'service.offer_selected',
    requestId,
    offerId,
    orderId: createdOrderId,
    title: 'Ofa Yako ya Huduma Imechaguliwa!',
    message: `Umechaguliwa kufanya "${reqTitle}" kwa TSh ${agreedPrice.toLocaleString()}. Fungua Active Service Jobs kuendelea.`,
    body: `Umechaguliwa: ${reqTitle} · TSh ${agreedPrice.toLocaleString()}`,
    fromUid: auth.uid
  });

  const loserNotifs = await Promise.all([...new Set(loserUids)].map(uid =>
    notifyUser(uid, {
      type: 'service_offer_not_selected',
      event: 'service.offer_superseded',
      requestId,
      title: 'Ombi la Huduma Limegawiwa',
      message: `Mwombaji amechagua mtoa huduma mwingine kwa "${reqTitle}". Asante kwa ofa yako.`,
      body: `Ofa nyingine imechaguliwa kwa ${reqTitle}.`,
      fromUid: auth.uid
    })
  ));

  return {
    ok: true,
    requestId,
    offerId,
    orderId: createdOrderId,
    status: 'accepted',
    providerId: winnerUid,
    providerName: winnerName,
    agreedPrice,
    winnerNotificationStatus: winNotif.status,
    supersededNotified: loserNotifs.filter(x => x.status === 'delivered_in_app').length
  };
});

/* ============================================================================
 * 4. serviceUpdateJobStatus — Authorized participant advances service job status:
 *    start (provider) | mark_done (provider) | confirm_complete (requester)
 *    | cancel (requester, pre-work) | reject (direct provider)
 * ============================================================================ */
exports.serviceUpdateJobStatus = onCall({ region: REGION }, async (req) => {
  const auth = requireAuth(req);
  const d = req.data || {};
  const requestId = String(d.requestId || '').trim();
  const action = String(d.action || '').trim().toLowerCase();
  const note = cleanStr(d.note || d.reason || '', 400);

  if (!isSafeId(requestId)) throw new HttpsError('invalid-argument', 'requestId si sahihi.');
  if (!['start', 'mark_done', 'confirm_complete', 'cancel', 'reject'].includes(action)) {
    throw new HttpsError('invalid-argument', 'action lazima iwe: start, mark_done, confirm_complete, cancel, au reject.');
  }

  const reqRef = db().doc('requests/' + requestId);
  const now = nowIso();
  let newStatus = '';
  let otherUid = null;
  let reqTitle = '';
  let orderId = null;

  await db().runTransaction(async (t) => {
    const rs = await t.get(reqRef);
    if (!rs.exists) throw new HttpsError('not-found', 'Ombi la huduma halipatikani.');
    const rd = rs.data() || {};
    const cur = String(rd.status || 'pending');
    const isRequester = rd.senderId === auth.uid;
    const isProvider = (rd.assignedProviderId && rd.assignedProviderId === auth.uid)
      || (rd.receiverId && rd.receiverId === auth.uid);

    if (!isRequester && !isProvider) {
      throw new HttpsError('permission-denied', 'Huruhusiwi kubadili hali ya ombi hili.');
    }

    reqTitle = rd.title || rd.itemTitle || 'Huduma';
    orderId = rd.orderId && isSafeId(String(rd.orderId)) ? String(rd.orderId) : null;
    const ordRef = orderId ? db().doc('orders/' + orderId) : null;
    const ordSnap = ordRef ? await t.get(ordRef) : null;

    if (action === 'start') {
      if (!isProvider) throw new HttpsError('permission-denied', 'Mtoa huduma pekee ndiye anayeanza kazi.');
      if (!['accepted', 'awaiting_payment', 'held'].includes(cur)) {
        throw new HttpsError('failed-precondition', `Kazi haiwezi kuanzishwa kutoka hali "${cur}".`);
      }
      newStatus = 'in_progress';
      otherUid = rd.senderId;
      t.update(reqRef, { status: newStatus, startedAt: now, updatedAt: now, ...(note ? { providerNote: note } : {}) });
      if (ordSnap && ordSnap.exists) {
        t.update(ordRef, { status: 'in_progress', jobStatus: 'in_progress', startedAt: now, updatedAt: now });
      }
    } else if (action === 'mark_done') {
      if (!isProvider) throw new HttpsError('permission-denied', 'Mtoa huduma pekee ndiye anayetangaza kumaliza kazi.');
      if (!['accepted', 'in_progress'].includes(cur)) {
        throw new HttpsError('failed-precondition', `Kazi haiwezi kuwekwa tayari kutoka hali "${cur}".`);
      }
      newStatus = 'provider_completed';
      otherUid = rd.senderId;
      t.update(reqRef, { status: newStatus, providerCompletedAt: now, updatedAt: now, ...(note ? { completionNote: note } : {}) });
      if (ordSnap && ordSnap.exists) {
        t.update(ordRef, { status: 'delivered', jobStatus: 'provider_completed', providerCompletedAt: now, updatedAt: now });
      }
    } else if (action === 'confirm_complete') {
      if (!isRequester) throw new HttpsError('permission-denied', 'Mwombaji wa huduma pekee ndiye anayethibitisha kukamilika.');
      if (!['accepted', 'in_progress', 'provider_completed'].includes(cur)) {
        throw new HttpsError('failed-precondition', `Kazi haiwezi kuthibitishwa kutoka hali "${cur}".`);
      }
      newStatus = 'completed';
      otherUid = rd.assignedProviderId || rd.receiverId;
      t.update(reqRef, { status: newStatus, completedAt: now, confirmedBy: auth.uid, updatedAt: now, ...(note ? { buyerNote: note } : {}) });
      if (ordSnap && ordSnap.exists) {
        // NOTE: Never touch escrow money/payout fields here; paid escrow releases via existing confirmOrderReceived/sokopayRelease.
        const od = ordSnap.data() || {};
        const ordPatch = { jobStatus: 'completed', completedAt: now, updatedAt: now };
        if (!od.paymentVerified) ordPatch.status = 'completed';
        t.update(ordRef, ordPatch);
      }
    } else if (action === 'cancel') {
      if (!isRequester) throw new HttpsError('permission-denied', 'Mwombaji pekee ndiye anayeweza kughairi ombi.');
      if (!['pending', 'quoted', 'accepted'].includes(cur)) {
        throw new HttpsError('failed-precondition', 'Ombi haliwezi kughairiwa baada ya kazi kuanza.');
      }
      newStatus = 'cancelled';
      otherUid = rd.assignedProviderId || rd.receiverId || null;
      const offs = await t.get(db().collection('offers').where('requestId', '==', requestId));
      offs.forEach(s => {
        if (['pending', 'accepted'].includes((s.data() || {}).status)) {
          t.update(s.ref, { status: 'cancelled', cancelledAt: now, updatedAt: now });
        }
      });
      t.update(reqRef, { status: newStatus, cancelledAt: now, cancelReason: note, updatedAt: now });
      if (ordSnap && ordSnap.exists && !(ordSnap.data() || {}).paymentVerified) {
        t.update(ordRef, { status: 'cancelled', jobStatus: 'cancelled', cancelledAt: now, updatedAt: now });
      }
    } else if (action === 'reject') {
      if (!isProvider) throw new HttpsError('permission-denied', 'Mtoa huduma pekee ndiye anayeweza kukataa ombi.');
      if (cur !== 'pending' || (rd.requestMode && rd.requestMode !== 'direct')) {
        throw new HttpsError('failed-precondition', 'Unaweza kukataa ombi la moja kwa moja lililo pending pekee.');
      }
      newStatus = 'rejected';
      otherUid = rd.senderId;
      t.update(reqRef, { status: newStatus, rejectedAt: now, rejectReason: note, updatedAt: now });
    }
  });

  const labelMap = {
    in_progress: ['Kazi ya Huduma Imeanza', `Mtoa huduma ameanza kazi: "${reqTitle}".`],
    provider_completed: ['Kazi Imekamilika — Thibitisha', `Mtoa huduma ametangaza kumaliza "${reqTitle}". Tafadhali kagua na uthibitishe.`],
    completed: ['Huduma Imethibitishwa Kukamilika', `Mwombaji amethibitisha kukamilika kwa "${reqTitle}".`],
    cancelled: ['Ombi la Huduma Limeghairiwa', `Mwombaji ameghairi ombi la "${reqTitle}".`],
    rejected: ['Ombi la Huduma Limekataliwa', `Mtoa huduma amekataa ombi la "${reqTitle}".`]
  };
  let notifStatus = 'skipped';
  if (otherUid && labelMap[newStatus]) {
    const nr = await notifyUser(otherUid, {
      type: 'service_job_' + newStatus,
      event: 'service.job_' + newStatus,
      requestId,
      orderId,
      title: labelMap[newStatus][0],
      message: labelMap[newStatus][1] + (note ? ` (${note})` : ''),
      body: labelMap[newStatus][1],
      fromUid: auth.uid
    });
    notifStatus = nr.status;
  }

  return { ok: true, requestId, orderId, status: newStatus, notificationStatus: notifStatus };
});

/* ============================================================================
 * [HARDENING B7 2026-12-07] Automatic idempotent expiry sweep for open
 * Service Requests (`requests` with `status in ['pending', 'quoted']`).
 * Invoked from `functions/routing.js` `runOfferExpirySweep` (every 5 min) —
 * zero duplicate scheduler.
 *   - NEVER touches accepted / in_progress / provider_completed / completed / cancelled jobs
 *   - Marks stale pending/quoted offers as 'expired'
 *   - Notifies the requester once so they can re-post if still needed
 * ============================================================================ */
async function sweepExpiredOpenServiceRequests(nowMs) {
  nowMs = nowMs || Date.now();
  const nowIsoStr = new Date(nowMs).toISOString();
  const [pendSnap, quotSnap] = await Promise.all([
    db().collection('requests').where('status', '==', 'pending').limit(200).get().catch(() => ({ docs: [] })),
    db().collection('requests').where('status', '==', 'quoted').limit(200).get().catch(() => ({ docs: [] }))
  ]);
  const docs = pendSnap.docs.concat(quotSnap.docs);
  let expiredCount = 0;
  let expiredOffersCount = 0;
  for (const docSnap of docs) {
    const rd = docSnap.data() || {};
    if (rd.kind && rd.kind !== 'service') continue;
    if (!rd.expiresAt) continue;
    const expMs = Date.parse(String(rd.expiresAt));
    if (!Number.isFinite(expMs) || expMs > nowMs) continue;
    if (rd.assignedProviderId) continue; // safety: never expire assigned job

    let didExpire = false;
    let senderId = '';
    let reqTitle = '';
    let offersChanged = 0;
    await db().runTransaction(async (t) => {
      const fresh = await t.get(docSnap.ref);
      if (!fresh.exists) return;
      const cur = fresh.data() || {};
      const st = String(cur.status || '');
      if (!['pending', 'quoted'].includes(st) || cur.assignedProviderId) return;
      const freshExp = Date.parse(String(cur.expiresAt || ''));
      if (!Number.isFinite(freshExp) || freshExp > nowMs) return;

      const offsSnap = await t.get(db().collection('offers').where('requestId', '==', docSnap.id));
      offsSnap.docs.forEach(od => {
        const o = od.data() || {};
        if (['pending', 'quoted', 'offered'].includes(String(o.status || ''))) {
          t.update(od.ref, { status: 'expired', expiredAt: nowIsoStr, updatedAt: nowIsoStr });
          offersChanged++;
        }
      });
      t.update(docSnap.ref, {
        status: 'expired',
        expiredAt: nowIsoStr,
        updatedAt: nowIsoStr,
        canRepost: true
      });
      didExpire = true;
      senderId = String(cur.senderId || '');
      reqTitle = String(cur.title || cur.itemTitle || 'Ombi la Huduma');
    });

    if (didExpire) {
      expiredCount++;
      expiredOffersCount += offersChanged;
      if (senderId) {
        await notifyUser(senderId, {
          type: 'service_request_expired',
          event: 'service.request_expired',
          requestId: docSnap.id,
          title: 'Ombi la Huduma Limeisha Muda',
          message: `Ombi lako "${reqTitle}" limeisha muda bila kuchagua mtoa huduma. Unaweza kutuma ombi jipya wakati wowote.`,
          body: `"${reqTitle}" limeisha muda. Tuma ombi jipya ukihitaji bado.`,
          fromUid: 'system'
        });
      }
    }
  }
  return { expiredCount, expiredOffersCount };
}

exports._sweepExpiredOpenServiceRequests = sweepExpiredOpenServiceRequests;

