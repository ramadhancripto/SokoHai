/**
 * [HARDENING B3 2026-12-07] Comments & Verified Review Evidence module.
 * Extracted cleanly from functions/index.js with zero contract or behavior change.
 * Exports: commentsEvidence, commentsPublish, commentsLike, commentsModerate.
 */
'use strict';

// [FIX 2026-12-12] Was missing after extraction from index.js: on Node 22 the global `crypto` is WebCrypto
// (no createHash), so commentsPublish threw TypeError -> 'internal' on every call.
const crypto = require('crypto');

module.exports = function registerCommentsReviews(deps) {
  const { onCall, HttpsError, REGION, db, admin, FieldValue, requireAuth, authz, logBestEffort } = deps;
  const exports = {};

/* ============================================================
 * [MAONI USHAHIDI 2026-09] Thibitisha oda/usafirishaji wa mhusika
 * kwa tangazo (bidhaa/huduma/usafiri). SERVER-ONLY kabisa —
 * browser haiwezi kubandika beji za uongo.
 *
 * Hurudi:
 *   { order: {orderId, status, stage, at} | null,
 *     delivery: {orderId, status, stage, at, via} | null }
 *
 * Vyanzo vya ukweli vilivyopo:
 *   - orders (bidhaa: productId/itemId; huduma: serviceId/itemId;
 *     usafiri: transportId/itemId) pamoja na hatua za pipeline
 *     deliveryStatus/serviceStatus/transportStatus (negotiation.js).
 *   - Mfumo wa tokeni za custody (ride_requests + handovers) huandika
 *     orders.status='completed' mlolongo wa delivery ukamilika.
 * ============================================================ */
async function resolveCommentEvidence(uid, targetType, targetId) {
    const out = { order: null, delivery: null };
    if (!uid || !targetId) return out;
    let ordersSnap;
    try {
        ordersSnap = await db.collection('orders').where('buyerId', '==', uid).limit(100).get();
    } catch (e) {
        return out; // hakuna index / makosa — usidanganye uthibitisho
    }
    const PRODUCT_FULFILLED = ['shipped', 'in_transit', 'delivered', 'completed'];
    const PRODUCT_DELIVERED = ['delivered', 'completed'];
    const matchesTarget = (od) => {
        if (targetType === 'service') return od.serviceId === targetId || (od.itemId === targetId && (od.commerceType === 'service' || od.kind === 'service_order'));
        if (targetType === 'transport') return od.transportId === targetId || (od.itemId === targetId && (od.commerceType === 'transport' || od.kind === 'booking'));
        // [R16] SokoCart orders carry their products in items[] (no top-level productId)
        return od.productId === targetId || od.itemId === targetId
            || (Array.isArray(od.items) && od.items.some((it) => it && String(it.productId || it.id || it.itemId || '') === targetId));
    };
    const list = [];
    ordersSnap.forEach((o) => { list.push({ id: o.id, d: o.data() }); });
    list.forEach(({ id, d: od }) => { // [R16] was ({ id, od }): od was always undefined -> TypeError, no review ever got its badge
        if (!matchesTarget(od)) return;
        const status = String(od.status || '');
        const stageField = targetType === 'service' ? 'serviceStatus' : (targetType === 'transport' ? 'transportStatus' : 'deliveryStatus');
        const stage = String(od[stageField] || '');
        const at = od.completedAt || od.deliveredAt || od.handoverAt || od.date || null;
        let hasOrder = false, hasDelivery = false;
        if (targetType === 'service') {
            // Oda ya huduma imethibitishwa pindi kazi imeanza/imewasilishwa/kukamilika.
            hasOrder = status === 'completed' ||
                ['service_in_progress', 'service_submitted', 'revision_requested', 'completed'].indexOf(stage) !== -1;
            // Huduma haina "delivery" ya mizigo — beji ya delivery haitumiki.
            hasDelivery = false;
        } else if (targetType === 'transport') {
            // Booking imethibitishwa pindi imeshikanishwa/ianza safari.
            hasOrder = PRODUCT_DELIVERED.indexOf(status) !== -1 ||
                ['booking_confirmed', 'pickup', 'in_transit', 'handover', 'confirmed'].indexOf(stage) !== -1;
            // Usafirishaji umethibitishwa na MFUMO wa delivery baada ya
            // kukabidhi/kuthibitisha kupokelewa.
            hasDelivery = PRODUCT_DELIVERED.indexOf(status) !== -1 ||
                ['handover', 'confirmed'].indexOf(stage) !== -1;
        } else {
            // Bidhaa: oda imethibitishwa pindi imeshatayarishwa/kusafirishwa.
            hasOrder = PRODUCT_FULFILLED.indexOf(status) !== -1 ||
                ['prepared', 'in_transit', 'delivered', 'confirmed'].indexOf(stage) !== -1;
            // "Delivery Imethibitishwa" inahitaji uthibitisho wa MNUNUZI wa
            // kupokea (stage 'confirmed' au status 'completed' — mtiririko wa
            // tokeni za custody nao huandika status hii).
            hasDelivery = status === 'completed' || stage === 'confirmed';
        }
        if (hasOrder && !out.order) out.order = { orderId: od.orderId || id, status: status, stage: stage, at: at };
        if (hasDelivery && !out.delivery) out.delivery = { orderId: od.orderId || id, status: status, stage: stage, at: at, via: 'orders' };
    });
    // Njia ya ziada ya bidhaa: ride_requests (tokeni za custody) zilizokamilika
    // na ambazo zina orderId/order inayohusisha tangazo hili.
    if (!out.delivery && targetType === 'product') {
        try {
            const rides = await db.collection('ride_requests')
                .where('customerId', '==', uid)
                .where('status', 'in', ['delivered', 'completed']).limit(50).get();
            rides.forEach((r) => {
                if (out.delivery) return;
                const rd = r.data() || {};
                const oid = rd.orderId || null;
                if (!oid) return;
                // Thibitisha oda hiyo inahusisha tangazo hili.
                const linked = list.find((x) => (x.id === oid || x.d.orderId === oid) && matchesTarget(x.d));
                if (linked) {
                    out.delivery = { orderId: linked.d.orderId || linked.id, status: String(rd.status || ''), stage: 'confirmed', at: rd.completedAt || rd.deliveredAt || null, via: 'ride_requests', rideId: r.id };
                    if (!out.order) out.order = { orderId: linked.d.orderId || linked.id, status: String(linked.d.status || ''), stage: '', at: linked.d.date || null };
                }
            });
        } catch (e) { logBestEffort('index:4168', e); /* index kukosa — achana */ }
    }
    return out;
}

/* ============================================================
 * commentsEvidence — [MAONI 2026-09] mwulize server je, mhusika
 * ana oda/usafirishaji uliothibitishwa (kufungua kiambatisho cha
 * ushahidi na kuonyesha beji za kweli tu).
 * ============================================================ */
exports.commentsEvidence = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const targetType = ['product', 'service', 'transport'].indexOf(String(data.targetType || 'product')) !== -1
        ? String(data.targetType || 'product') : 'product';
    const targetId = String(data.targetId || '');
    if (!targetId) throw new HttpsError('invalid-argument', 'targetId inahitajika.');
    const ev = await resolveCommentEvidence(auth.uid, targetType, targetId);
    return { ok: true, targetType: targetType, targetId: targetId, order: ev.order, delivery: ev.delivery, mediaAllowed: !!(ev.order || ev.delivery) };
});

/* ============================================================
 * commentsPublish — [MAONI 2026-09] chapisha maoni.
 * - Rate limit (max 5 maoni / dakika 1)
 * - verifiedPurchase/verifiedDelivery ni SERVER-ONLY (browser haiwezi kuiandika)
 * ============================================================ */
exports.commentsPublish = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const targetType = data.targetType == null ? 'product' : String(data.targetType);
    if (!['product', 'service', 'transport'].includes(targetType)) throw new HttpsError('invalid-argument', 'Aina ya tangazo si sahihi.');
    const validId = v => typeof v === 'string' && v.length > 0 && Buffer.byteLength(v, 'utf8') <= 1500 && !v.includes('/') && v !== '.' && v !== '..';
    const targetId = typeof data.targetId === 'string' ? data.targetId.trim() : '';
    const text = typeof data.text === 'string' ? data.text.trim() : '';
    const parentId = data.parentId ? String(data.parentId) : null;
    const requestedRoot = data.rootId ? String(data.rootId) : null;
    const requestId = data.clientRequestId == null ? null : String(data.clientRequestId);
    if (!validId(targetId) || (parentId && !validId(parentId)) || (requestedRoot && !validId(requestedRoot)) || (requestedRoot && !parentId) || (requestId && !/^[A-Za-z0-9_-]{16,100}$/.test(requestId))) throw new HttpsError('invalid-argument', 'Kitambulisho cha maoni si sahihi.');
    if (data.media != null && (!Array.isArray(data.media) || data.media.length > 4 || data.media.some(x => typeof x !== 'string' || x.length > 2000))) throw new HttpsError('invalid-argument', 'Viambatisho si sahihi.');
    const media = Array.isArray(data.media) ? data.media.filter(Boolean) : [];
    const productRef = (data.productRef && data.productRef.id) ? {
        id: String(data.productRef.id),
        collection: String(data.productRef.collection || 'products'),
        title: String(data.productRef.title || '').slice(0, 200),
        price: data.productRef.price != null && Number.isFinite(Number(data.productRef.price)) ? Number(data.productRef.price) : null,
        image: String(data.productRef.image || '').slice(0, 500)
    } : null;
    if ((!text && !media.length) || text.length > 2000 || (data.text != null && typeof data.text !== 'string')) throw new HttpsError('invalid-argument', 'Maoni lazima yawe na maandishi au picha/video (max herufi 2000).');
    const targetRef = db.doc(({product:'products',service:'services',transport:'drivers'})[targetType] + '/' + targetId);
    const parentRef = parentId ? db.doc('comments/' + parentId) : null;
    const requestFingerprint = crypto.createHash('sha256').update(JSON.stringify({targetType,targetId,text,parentId,requestedRoot,media,productRef})).digest('hex');
    const commentRef = requestId ? db.collection('comments').doc('op_' + crypto.createHash('sha256').update(auth.uid + '\0' + requestId).digest('hex')) : db.collection('comments').doc();
    function retryResult(record) {
        if (record.authorId !== auth.uid || record.requestFingerprint !== requestFingerprint) throw new HttpsError('already-exists', 'Kitambulisho hiki tayari kimetumika kwa ombi tofauti.');
        return { ok: true, id: commentRef.id, already: true, verifiedPurchase: record.verifiedPurchase || null, verifiedDelivery: record.verifiedDelivery || null, authorVerified: !!record.authorVerified, authorRole: record.authorRole || 'user', parentAuthorId: record.parentAuthorId || null };
    }
    // A lost response can be retried without consuming another rate-limit slot.
    if (requestId) { const old = await commentRef.get(); if (old.exists) return retryResult(old.data() || {}); }

    // Rate limit ya maoni (anti-spam) — max 5 kwa dakika.
    // [COMMENT FIX 2026-09] Soma-kuandika rahisi (sio transaction): transaction
    // inaweza kushindwa kwa hitilafu ya `internal` (retry) watumiaji wengi
    // wakituma kwa pamoja. Rate-limit ni best-effort — haipaswi kuzuia maoni.
    const nowMs = Date.now();
    const rlRef = db.doc('rateLimits/' + auth.uid);
    try {
        const rlSnap = await rlRef.get();
        const d = rlSnap.exists ? rlSnap.data() : {};
        const c = d.comments || { count: 0, windowStart: nowMs };
        if ((nowMs - c.windowStart) < 60000 && c.count >= 5) {
            throw new HttpsError('resource-exhausted', 'Umetuma maoni mengi sana. Subiri kidogo.');
        }
        const next = (nowMs - c.windowStart >= 60000) ? { count: 1, windowStart: nowMs } : { count: c.count + 1, windowStart: c.windowStart };
        await rlRef.set(Object.assign(d, { comments: next }), { merge: true });
    } catch (e) {
        if (e instanceof HttpsError) throw e; // resource-exhausted → mteja aonywe
        // Hitilafu nyingine (internal/network) isizuie uchapishaji wa maoni.
        console.warn('[commentsPublish] rate-limit imerukwa:', e && e.message);
    }

    // Taarifa za mwandishi (role + verified) — SERVER-ONLY, browser haiwezi kuidanganya.
    let authorRole = 'user';
    let authorVerified = false;
    try {
        const u = await db.doc('users/' + auth.uid).get();
        if (u.exists) { authorRole = u.data().role || 'user'; authorVerified = u.data().verificationStatus === 'verified' || u.data().verified === true; }
    } catch (e) { logBestEffort('index:4254', e); /* fallback */ }

    // [USHAHIDI HALISI] Thibitisha oda/delivery kutoka mifumo ya SokoHai.
    // Hii ni SERVER-ONLY kamwe isibandikwe na browser.
    const evidence = await resolveCommentEvidence(auth.uid, targetType, targetId);
    const verifiedPurchase = evidence.order;
    const verifiedDelivery = evidence.delivery;

    const nowIso = new Date().toISOString();
    let result;
    await db.runTransaction(async t => {
        // Read all documents before any writes. A concurrent retry sees the same comment.
        const target = await t.get(targetRef);
        const prior = requestId ? await t.get(commentRef) : null;
        const parent = parentRef ? await t.get(parentRef) : null;
        if (prior && prior.exists) { result = retryResult(prior.data() || {}); return; }
        if (!target.exists) throw new HttpsError('not-found', 'Tangazo halipatikani.');
        let parentAuthorId = null, rootId = null;
        if (parentRef) {
            if (!parent.exists) throw new HttpsError('not-found', 'Maoni unayojibu hayapatikani.');
            const p = parent.data() || {};
            if (p.targetId !== targetId || p.targetType !== targetType || p.deletedAt || p.moderationStatus === 'hidden' || p.moderationStatus === 'deleted') throw new HttpsError('failed-precondition', 'Maoni unayojibu hayahusiani na tangazo hili.');
            rootId = p.rootId || parentId;
            if (!validId(rootId) || (requestedRoot && requestedRoot !== rootId)) throw new HttpsError('failed-precondition', 'Mlolongo wa maoni si sahihi.');
            parentAuthorId = p.authorId || null;
        }
        const record = {
            targetType, targetId, authorId: auth.uid,
            authorName: String(data.authorName || 'Mteja').slice(0, 80),
            authorPhoto: String(data.authorPhoto || '').slice(0, 500),
            authorRole, authorVerified, parentId, rootId, text, media, productRef,
            likeCount: 0, replyCount: 0, verifiedPurchase, verifiedDelivery,
            moderationStatus: 'visible', createdAt: nowIso, updatedAt: nowIso, deletedAt: null,
            ...(requestId ? { requestFingerprint, parentAuthorId } : {})
        };
        t.create(commentRef, record);
        if (parentRef) t.update(parentRef, { replyCount: FieldValue.increment(1) });
        result = { ok: true, id: commentRef.id, verifiedPurchase, verifiedDelivery, authorVerified, authorRole, parentAuthorId };
    });
    return result;
});

/* ============================================================
 * commentsLike — [MAONI 2026-09] like/unlike (server-authoritative).
 * Hudumisha `likeCount` kwenye comment bila kuruhusu browser kuihariri.
 * ============================================================ */
exports.commentsLike = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const commentId = String(data.commentId || '');
    if (!commentId) throw new HttpsError('invalid-argument', 'commentId inahitajika.');
    // [D-06 2026-11] Toggle ya kihistoria (bila uga `liked`) inabaki ikitumika;
    // mteja anaweza kutuma `liked` (nia halisi) ili duplicate za kwa wakati mmoja
    // zisiongeze likeCount mara mbili — set IDEMPOTENT ndani ya transaction.
    const intent = data.liked;
    const hasIntent = intent === true || intent === false;
    const cRef = db.doc('comments/' + commentId);
    const likeId = commentId + '__' + auth.uid;
    const likeRef = db.doc('commentLikes/' + likeId);
    let out = null;
    await db.runTransaction(async (t) => {
        const snap = await t.get(cRef);
        if (!snap.exists) throw new HttpsError('not-found', 'Maoni hayapo.');
        const ls = await t.get(likeRef);
        const exists = ls.exists;
        const wantLike = hasIntent ? (intent === true) : !exists;
        const base = Number((snap.data() || {}).likeCount || 0);
        if (wantLike && !exists) {
            t.set(likeRef, { commentId: commentId, userId: auth.uid, createdAt: new Date().toISOString() });
            t.update(cRef, { likeCount: FieldValue.increment(1) });
            out = { ok: true, liked: true, likeCount: base + 1 };
        } else if (!wantLike && exists) {
            t.delete(likeRef);
            t.update(cRef, { likeCount: FieldValue.increment(-1) });
            out = { ok: true, liked: false, likeCount: Math.max(0, base - 1) };
        } else {
            // Hali tayari ipo sawa: duplicate ya wakati mmoja / replay — hakuna kuandika.
            out = { ok: true, liked: exists, likeCount: base, already: true };
        }
    });
    return out;
});

/* ============================================================
 * reviewsPublish — [TATHMINI 2026-09] review (rating + text + media).
 * verifiedPurchase ni SERVER-ONLY: inatokana na oda ILIYOKAMILIKA.
 * Inaandika kwenye product.comments (compat na 29-seller-store).
 * ============================================================ */
exports.reviewsPublish = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const targetId = String(data.targetId || '');
    const targetType = String(data.targetType || 'product');
    const rating = Number(data.rating || 0);
    const text = String(data.text || '').trim();
    const media = Array.isArray(data.media) ? data.media.slice(0, 6).map(String).filter(Boolean) : [];
    if (!targetId) throw new HttpsError('invalid-argument', 'targetId inahitajika.');
    if (rating < 1 || rating > 5) throw new HttpsError('invalid-argument', 'Rating lazima iwe kati ya 1 na 5.');
    if (text.length > 2000) throw new HttpsError('invalid-argument', 'Maoni marefu sana.');

    // Rate limit (anti-spam) — max 3 reviews kwa dakika.
    // [REVIEW FIX 2026-09] Soma-kuandika rahisi (sio transaction): transaction
    // inaweza kushindwa kwa hitilafu ya `internal` (retry) watumiaji wengi
    // wakituma kwa pamoja. Rate-limit ni best-effort — haipaswi kuzuia tathmini.
    const nowMs = Date.now();
    const rlRef = db.doc('rateLimits/' + auth.uid);
    try {
        const rlSnap = await rlRef.get();
        const d = rlSnap.exists ? rlSnap.data() : {};
        const c = d.reviews || { count: 0, windowStart: nowMs };
        if ((nowMs - c.windowStart) < 60000 && c.count >= 3) {
            throw new HttpsError('resource-exhausted', 'Umetuma tathmini nyingi sana. Subiri kidogo.');
        }
        const next = (nowMs - c.windowStart >= 60000) ? { count: 1, windowStart: nowMs } : { count: c.count + 1, windowStart: c.windowStart };
        await rlRef.set(Object.assign(d, { reviews: next }), { merge: true });
    } catch (e) {
        if (e instanceof HttpsError) throw e; // resource-exhausted → mteja aonywe
        // Hitilafu nyingine (internal/network) isizuie uchapishaji wa tathmini.
        console.warn('[reviewsPublish] rate-limit imerukwa:', e && e.message);
    }

    // [USHAHIDI HALISI] Thibitisha oda/delivery kutoka mifumo ya SokoHai.
    const rType = ['product', 'service', 'transport'].indexOf(targetType) !== -1 ? targetType : 'product';
    const rEv = await resolveCommentEvidence(auth.uid, rType, targetId);
    const verifiedPurchase = rEv.order;
    const verifiedDelivery = rEv.delivery;

    const reviewObj = {
        id: auth.uid + '_' + Date.now(),
        authorId: auth.uid,
        authorName: String(data.authorName || 'Mteja').slice(0, 80),
        rating: rating,
        text: text,
        media: media,
        photo: media[0] || '',
        verifiedPurchase: verifiedPurchase,
        verifiedDelivery: verifiedDelivery,
        timestamp: new Date().toISOString()
    };
    const coll = rType === 'service' ? 'services' : (rType === 'transport' ? 'drivers' : 'products');
    await db.doc(coll + '/' + targetId).update({ comments: FieldValue.arrayUnion(reviewObj) });
    return { ok: true, verifiedPurchase: verifiedPurchase, verifiedDelivery: verifiedDelivery };
});

/* ============================================================
 * commentsModerate — [USIMAMIZI 2026-09] admin: hide/unhide/delete
 * ============================================================ */
exports.commentsModerate = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const commentId = String(data.commentId || '');
    const action = String(data.action || '');
    // [SRV-09] shared admin policy; users.role === 'admin' (server/admin-set, protected by rules) still accepted
    let isAdminUser = authz.isAdmin(req);
    if (!isAdminUser) { const u = await db.doc('users/' + auth.uid).get(); isAdminUser = u.exists && u.data().role === 'admin'; }
    if (!isAdminUser) throw new HttpsError('permission-denied', 'Ni admin pekee anayeweza kusimamia maoni.');
    if (!commentId || ['hide', 'unhide', 'delete'].indexOf(action) === -1) {
        throw new HttpsError('invalid-argument', 'commentId na action sahihi zinahitajika.');
    }
    const ref = db.doc('comments/' + commentId);
    const snap = await ref.get();
    if (!snap.exists) throw new HttpsError('not-found', 'Maoni hayapo.');
    const patch = { moderatedBy: auth.uid, moderatedAt: new Date().toISOString() };
    if (action === 'hide') patch.moderationStatus = 'hidden';
    else if (action === 'unhide') patch.moderationStatus = 'visible';
    else patch.deletedAt = new Date().toISOString();
    await ref.update(patch);
    return { ok: true };
});


  return exports;
};
