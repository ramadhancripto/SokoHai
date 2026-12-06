/**
 * SOKOHAI / SokoPay — Cloud Functions (server-authoritative)
 * =========================================================
 * Hizi ndizo functions ambazo client (js/16-wallet.js, js/12-payments.js,
 * js/02-checkout.js, js/04-orders-escrow.js, js/21-sokopay.js) TAYARI
 * anaziita kupitia httpsCallable (region: europe-west1):
 *
 *   walletAdjust            — mabadiliko YOTE ya salio la wallet (atomic + ledger)
 *   escrowRelease           — kutoa escrow ya marketplace (smart-split kamili)
 *   sokopayReleaseLink       — kutoa escrow ya SokoPay payment link
 *   pesapalCheckout         — kuanzisha malipo ya PesaPal (secret iko server pekee)
 *   pesapalTransactionStatus— kuangalia hali ya muamala wa PesaPal
 *   pesapalIpn              — (HTTP) PesaPal anaripoti malipo yalipokamilika (IPN)
 *   pesapalRegisterIpn      — kusajili URL ya IPN (admin pekee)
 *   platformStatsRefresh    — kusasisha platform_stats/current sasa hivi
 *   platformStatsHourly     — scheduler kila saa
 *
 * KANUNI YA MSINGI: Browser HAITHIBITISHI malipo wala salio — server ndiyo
 * mamlaka pekee ya mabadiliko ya fedha. Firestore rules zinazuia browser
 * kuandika walletBalance moja kwa moja.
 */
'use strict';

const { onRequest, HttpsError } = require('firebase-functions/v2/https');
const { onCall, fetchWithTimeout, logBestEffort } = require('./errors'); // [SRV-10] same onCall, wrapped in the shared error contract
const authz = require('./authz'); // [SRV-09] single admin policy
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { setGlobalOptions } = require('firebase-functions/v2');
const admin = require('firebase-admin');
const crypto = require('crypto');

// Region ILIYOFUNGWA: client anaita getFunctions(app, "europe-west1")
// [REPAIR 2026-10 M3] App Check on every callable. Roll-out: deploy with
// APP_CHECK_ENFORCE unset (monitor in Firebase Console -> App Check -> Metrics),
// then set APP_CHECK_ENFORCE=true in functions/.env and deploy again.
// HTTP endpoints (pesapalIpn, sitemapXml) are not callables and stay open.
const APP_CHECK_ENFORCE = String(process.env.APP_CHECK_ENFORCE || '').toLowerCase() === 'true';
setGlobalOptions({ region: 'europe-west1', maxInstances: 10, enforceAppCheck: APP_CHECK_ENFORCE });

admin.initializeApp();
const db = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const REGION = 'europe-west1';

/* ============================================================
 * 1) MAZINGIRA (PesaPal creds zinaishi functions/.env PEKEE)
 *    Live keys → base URL rasmi: https://pay.pesapal.com/v3
 * ========================================================== */
function ppConfig() {
    return {
        consumerKey: process.env.PESAPAL_CONSUMER_KEY || '',
        consumerSecret: process.env.PESAPAL_CONSUMER_SECRET || '',
        baseUrl: (process.env.PESAPAL_BASE_URL || 'https://pay.pesapal.com/v3').replace(/\/+$/, ''),
        defaultCallback: process.env.PESAPAL_REDIRECT_URL || '',
        ipnUrl: process.env.PESAPAL_IPN_URL || '',
        ipnId: process.env.PESAPAL_IPN_ID || ''
    };
}

/* [PHASE 9] Live-money guard. The LIVE PesaPal host is only allowed in the
 * production Firebase project (sokonet-3b847). A staging/emulator project that
 * was given live keys or left PESAPAL_BASE_URL unset (default = live) is refused,
 * unless PESAPAL_ALLOW_LIVE=true is set on purpose. */
const PRODUCTION_PROJECT_ID = 'sokonet-3b847';
function currentProjectId() {
    if (process.env.GCLOUD_PROJECT) return process.env.GCLOUD_PROJECT;
    try { return JSON.parse(process.env.FIREBASE_CONFIG || '{}').projectId || ''; } catch (e) { return ''; }
}
function pesapalLiveGuard(baseUrl) {
    let host = '';
    try { host = new URL(baseUrl).hostname; } catch (e) { throw new HttpsError('failed-precondition', 'PAYMENTS_NOT_CONFIGURED: PESAPAL_BASE_URL si URL halali.'); } // [SRV-06] typed config error
    const live = host === 'pay.pesapal.com';
    if (live && currentProjectId() !== PRODUCTION_PROJECT_ID && String(process.env.PESAPAL_ALLOW_LIVE || '').toLowerCase() !== 'true') {
        throw new HttpsError('failed-precondition', 'PAYMENTS_LIVE_BLOCKED: PesaPal LIVE imezuiwa kwenye project "' + (currentProjectId() || '?') + '". Tumia sandbox (https://cybqa.pesapal.com/pesapalv3) kwenye staging.');
    }
    return { host, live };
}

// Token ya PesaPal inaishi ~dakika 5 — tunacache mpaka inakaribia kuisha
let _ppToken = { value: '', expiresAt: 0 };

async function pesapalToken() {
    const c = ppConfig();
    if (!c.consumerKey || !c.consumerSecret) {
        throw new HttpsError('failed-precondition', 'PAYMENTS_NOT_CONFIGURED: PESAPAL_CONSUMER_KEY / PESAPAL_CONSUMER_SECRET hazijasanidiwa (angalia functions/.env).'); // [SRV-06]
    }
    pesapalLiveGuard(c.baseUrl);
    const now = Date.now();
    if (_ppToken.value && _ppToken.expiresAt > now + 30000) return _ppToken.value;

    const started = Date.now();
    let res;
    try {
        res = await fetchWithTimeout(c.baseUrl + '/api/Auth/RequestToken', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            body: JSON.stringify({ consumer_key: c.consumerKey, consumer_secret: c.consumerSecret })
        }, PP_TIMEOUT_MS);
    } catch (e) { throw ppError('RequestToken', e, null, started); }
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) { data = { _raw: text }; }
    const token = (data && (data.token || (data.data && data.data.token))) || '';
    if (!token) {
        const detail = (data && data.error && (data.error.message || data.error)) || (data && data.message) || text.slice(0, 140);
        // Ujumbe wazi ili iwe rahisi kujua chanzo: funguo / mazingira / mtandao
        // [SRV-06] typed: rejected keys = configuration, provider 5xx = unavailable
        const httpStatus = res.status;
        const msg = (httpStatus === 401 || httpStatus === 403 || (httpStatus < 500 && /invalid|credential|consumer|unauthori/i.test(String(detail))))
            ? 'PAYMENT_PROVIDER_AUTH: Funguo za PesaPal hazikubaliwa (HTTP ' + httpStatus + '). Angalia PESAPAL_CONSUMER_KEY/SECRET na base URL.'
            : 'PesaPal RequestToken imeshindwa (HTTP ' + httpStatus + '): ' + String(detail).slice(0, 140);
        throw ppError('RequestToken', Object.assign(new Error(msg), { ppStatus: httpStatus, auth: /PAYMENT_PROVIDER_AUTH/.test(msg) }), httpStatus, started);
    }
    const expiryTs = Date.parse(data.expiryDate);
    const expiresIn = Number.isFinite(expiryTs) ? (expiryTs - now) : Number(data.expiresIn || 300000);
    _ppToken = {
        value: token,
        expiresAt: now + (Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 300000)
    };
    return token;
}

async function ppFetchJson(url, opts = {}) {
    const method = opts.method || 'GET';
    const token = opts.token || null;
    const body = opts.body;
    const headers = { 'Accept': 'application/json', 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = 'Bearer ' + token;
    const started = Date.now();
    let res;
    try { res = await fetchWithTimeout(url, { method, headers, body: body ? JSON.stringify(body) : undefined }, PP_TIMEOUT_MS); } // [SRV-06] 15 s deadline
    catch (e) { throw ppError(opts.stage || 'request', e, null, started); }
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { json = { _raw: text }; }
    // [SRV-06] provider outage -> 'unavailable' (callers keep handling 2xx/4xx bodies as before)
    if (res.status >= 500) throw ppError(opts.stage || 'request', Object.assign(new Error('PesaPal HTTP ' + res.status), { ppStatus: res.status }), res.status, started);
    return { status: res.status, json, text };
}

/* [SRV-06 2026-11-20] One mapping for PesaPal failures. Never includes keys, tokens or payment bodies.
 *  - configuration problems (missing/invalid keys, blocked live host)  -> failed-precondition PAYMENTS_NOT_CONFIGURED / PAYMENT_PROVIDER_AUTH
 *  - timeout (15 s), network failure, HTTP 5xx                          -> unavailable PAYMENT_PROVIDER_UNAVAILABLE
 *  - an HttpsError passes through unchanged.
 *  The error carries `upstream` {service, stage, status, durationMs} for the structured log (functions/errors.js). */
const PP_TIMEOUT_MS = 15000;
function ppError(stage, e, status, started) {
    const upstream = { service: 'pesapal', stage, status: status || (e && e.ppStatus) || null, durationMs: started ? Date.now() - started : null, timeout: !!(e && e.timeout) };
    let out;
    if (e instanceof HttpsError) out = e;
    else if (e && e.auth) out = new HttpsError('failed-precondition', String(e.message).slice(0, 220));
    else if (e && (e.timeout || !e.ppStatus || e.ppStatus >= 500)) {
        out = new HttpsError('unavailable', 'PAYMENT_PROVIDER_UNAVAILABLE: PesaPal (' + stage + ') ' + (e && e.timeout ? 'haikujibu ndani ya sekunde ' + (PP_TIMEOUT_MS / 1000) : (e && e.ppStatus ? 'imerudisha HTTP ' + e.ppStatus : 'haifikiki')) + '. Hakuna pesa iliyokatwa; jaribu tena baadaye.');
    } else out = new HttpsError('failed-precondition', 'PAYMENT_PROVIDER_REJECTED: PesaPal (' + stage + ') imekataa ombi (HTTP ' + e.ppStatus + ').');
    if (!out.upstream) out.upstream = upstream;
    return out;
}

// Hali "COMPLETED" ya PesaPal → malipo yamethibitishwa
function isPesaPalPaid(data) {
    if (!data) return false;
    if (Number(data.status_code) === 1) return true;
    const desc = String(data.payment_status_description || data.status_description || data.status || '').toLowerCase();
    return ['completed', 'complete', 'paid'].indexOf(desc) !== -1;
}

function requireAuth(context) {
    if (!context || !context.auth) {
        throw new HttpsError('unauthenticated', 'Login inahitajika.');
    }
    return context.auth;
}

// [ADMIN PAYMENTS SWITCH] Je, admin amewasha ADA HUSIKA (per-feature)?
//  system/config → fees.<feature> === true → PAID; vinginevyo FREE (default).
//  [MIGRATION] fees.enabled ya zamani (global) bado inaheshimiwa kwa kila feature.
async function paymentGate(feature) {
    try {
        const s = await db.doc('system/config').get();
        const cfg = s.exists ? s.data() : {};
        const f = (cfg && cfg.fees) || {};
        if (typeof f.enabled === 'boolean') return f.enabled === true; // global ya zamani
        if (feature in f) return f[feature] === true;
        return false; // default: FREE (salama kwa kuanza production)
    } catch (e) {
        return false; // default: FREE
    }
}

const ADMIN_EMAILS = () => String(process.env.ADMIN_EMAILS || '')
    .split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

function isAdmin(context) {
    if (!context || !context.auth) return false;
    // [SRV-09] one policy (functions/authz.js): admin/superAdmin/role claims, verified ADMIN_EMAILS,
    // verified SUPER_ADMIN_EMAILS. Same result as the previous inline checks.
    return authz.isAdmin(context);
}

/* ============================================================
 * [PHASE 1 SECURITY 2026-09] USHAHIDI WA MALIPO WA SERVER (escrow_holds)
 * ------------------------------------------------------------
 *  Kanuni: pesa haitolewi (release/payout) mpaka SERVER iwe na ushahidi
 *  huru wa malipo. Uga za oda/link kama status:'held', paymentStatus:'paid'
 *  au paymentVerified:true zinaweza kuandikwa na kivinjari — HAZIAMINIWI
 *  tena kama uthibitisho wa malipo.
 *
 *  Vyanzo halali vya ushahidi (vilivyopo tayari kwenye mfumo):
 *    1) PesaPal GetTransactionStatus (IPN / pesapalTransactionStatus) —
 *       server inathibitisha COMPLETED + kiasi, kisha inaandika
 *       `escrow_holds/order_<id>` au `escrow_holds/link_<id>`.
 *    2) Wallet ya SokoPay — makato ya server (wallet_ledger) ya mnunuzi:
 *       `sokopayLinkWalletPay` (atomic) au rekodi ya zamani
 *       `wallet_ledger/splink_buy_<linkId>` (legacy, iliyoandikwa na server).
 *  `escrow_holds` haina rule ya client → catch-all deny (server pekee).
 *  Kila hold inaweza kutolewa MARA MOJA (released:true) — inazuia malipo
 *  mara mbili kati ya escrowRelease / deliveryComplete / auto-release.
 * ========================================================== */
const ESCROW_HOLDS = 'escrow_holds';
const MONEY_EPS = 0.5; // TSh — uvumilivu wa rounding tu

function safeKey(s) {
    return String(s || '').replace(/[^A-Za-z0-9_\-]/g, '_').slice(0, 300);
}
function moneyOf(v) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}
function sameMoney(a, b) {
    return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= MONEY_EPS;
}

// users/{uid} au users where uid == uid (mfumo una aina zote mbili za doc id).
async function userDocFor(uid) {
    if (!uid) return null;
    const direct = await db.doc('users/' + uid).get();
    if (direct.exists) return { id: direct.id, data: direct.data() || {} };
    const q = await db.collection('users').where('uid', '==', uid).limit(1).get();
    if (q.empty) return null;
    return { id: q.docs[0].id, data: q.docs[0].data() || {} };
}

// PesaPal: thibitisha muamala kwa GetTransactionStatus (njia ILIYOPO).
async function ppVerifyTransaction(trackingId) {
    const id = String(trackingId || '').trim();
    if (!id) return { paid: false, reason: 'missing_tracking_id' };
    let d = {};
    try {
        const c = ppConfig();
        const token = await pesapalToken();
        const r = await ppFetchJson(c.baseUrl + '/api/Transactions/GetTransactionStatus?orderTrackingId=' + encodeURIComponent(id), { method: 'GET', token, stage: 'GetTransactionStatus' });
        d = r.json || {};
    } catch (e) {
        return { paid: false, reason: 'pesapal_unavailable', message: (e && e.message) || '' };
    }
    return ppTxFromStatus(d, id);
}

function ppTxFromStatus(d, id) {
    d = d || {};
    const amount = moneyOf(d.amount);
    const currency = String(d.currency || '').toUpperCase();
    const paid = isPesaPalPaid(d) && amount > 0 && (!currency || currency === 'TZS');
    return {
        paid: paid,
        reason: paid ? '' : 'not_paid',
        amount: amount,
        currency: currency,
        trackingId: String(d.order_tracking_id || id || ''),
        merchantReference: String(d.merchant_reference || ''),
        raw: d
    };
}

/* Aliyeanzisha malipo (pesapalCheckout huandika escrow_holds/ppinit_<merchantRef>).
 * null = malipo ya zamani bila rekodi (tabia ya awali inabaki). */
async function ppInitiatorUid(tx) {
    const ref = String((tx && tx.merchantReference) || '').trim();
    if (!ref) return null;
    try {
        const s = await db.collection(ESCROW_HOLDS).doc('ppinit_' + safeKey(ref)).get();
        return s.exists ? (String((s.data() || {}).uid || '') || null) : null;
    } catch (e) { return null; }
}

/* ============================================================
 * [REPAIR 2026-10 H2] SERVER PRICE CHECK
 * ------------------------------------------------------------
 * A browser-created order carries a browser-chosen `amount`. Before PesaPal
 * money is attached to an order as escrow, the server recomputes the lowest
 * legitimate price from its own records and refuses to settle an order that
 * was under-priced. Sources (first match wins):
 *   1. pricedByServer orders (negotiation engine, SokoPay link tracking order);
 *   2. negotiationId  -> agreed unit price x quantity in `negotiations`;
 *   3. sokopay link   -> link price;
 *   4. products/{id}  -> base or variant price, adjusted for the commerce mode
 *                        (price drop, group buy, wholesale tier, won auction);
 *   5. services/{id}  -> fixed price only (negotiable services must negotiate);
 *   6. Smart Cart `items[]` -> sum of the above per item.
 * Anything else is held for admin review (status 'price_review'), never paid.
 * ========================================================== */
const { modeUnitPrice, modeEligibility, modeQuantityLimit, variantPrice, boostPrice, SUBSCRIPTION_PRICES } = require('./pricing-core');
const { productUnsellableReason } = require('./product-state'); // [R-18]
const siteDomain = require('./site-domain'); // [R-19]
// [PHASE 3 2026-10-31] Online reservation / stock commit (OFF unless system_config/inventory.mode says otherwise).
const inventoryReservation = require('./inventory-reservation');
const stockCore = require('./shared/inventory-reservation-core');
// [REMEDIATION 2026-11 R5] quantity is validated, never silently truncated:
// whole-unit products need a whole number; decimal (kg/L/m) products opt in with
// product.quantityPrecision and are checked by the shared quantity core.
const quantityCore = require('./shared/quantity-core');
function orderQuantity(item, product) {
    const raw = (item.quantity != null && item.quantity !== '') ? item.quantity : ((item.qty != null && item.qty !== '') ? item.qty : 1);
    const prec = product ? quantityCore.precisionOf(product) : 0;
    if (!quantityCore.isValidQuantity(raw, prec)) return null;
    return Number(raw);
}
exports._orderQuantity = orderQuantity;
async function expectedItemAmount(item, buyerUid, nowMs) {
    let qty = orderQuantity(item, null);
    const pid = String(item.productId || item.itemId || item.id || '');
    if (pid && pid.indexOf('/') === -1) {
        const ps = await db.doc('products/' + pid).get();
        if (ps.exists) {
            const p = ps.data() || {};
            const gone = productUnsellableReason(p); // [R-18]
            if (gone) return { ok: false, reason: gone };
            qty = orderQuantity(item, p);
            if (qty === null) return { ok: false, reason: 'invalid_quantity' };
            if (item.sellerId && String(p.userId || '') !== String(item.sellerId)) return { ok: false, reason: 'seller_mismatch' };
            const elig = modeEligibility(p, buyerUid, nowMs) || modeQuantityLimit(p, qty, buyerUid, nowMs);
            if (elig) return { ok: false, reason: elig };
            const vp = variantPrice(p, item.selectedVariant || item.variant || item.variantId);
            const unit = modeUnitPrice(vp ? Object.assign({}, p, { price: vp }) : p, qty, buyerUid, nowMs);
            return { ok: unit > 0, amount: quantityCore.lineTotal(unit, qty), source: 'products', reason: unit > 0 ? '' : 'no_price' };
        }
        const ss = await db.doc('services/' + pid).get();
        if (ss.exists) {
            const sv = ss.data() || {};
            if (['negotiable', 'quotation_required', 'range', 'starting'].indexOf(String(sv.pricingModel || 'fixed')) !== -1) return { ok: false, reason: 'service_requires_negotiation' };
            const unit = Number(sv.price || 0);
            if (qty === null) return { ok: false, reason: 'invalid_quantity' };
            return { ok: unit > 0, amount: unit * qty, source: 'services', reason: unit > 0 ? '' : 'no_price' };
        }
    }
    return { ok: false, reason: 'unknown_item' };
}
/* [R-18 2026-11-20] Archive enforcement on the server: an order whose product is archived, deleted,
 * suspended or removed by an admin has NO valid price, whatever price source it carries (cart, negotiation,
 * admin approval, server price). Callers then refuse before any money moves (orderWalletPay) or send a
 * captured payment to price_review instead of settling it to the seller (settlePesaPalPayment). */
async function orderProductsGate(o) {
    const ids = [];
    const add = (v) => { const x = String(v || ''); if (x && x.indexOf('/') === -1 && ids.indexOf(x) === -1) ids.push(x); };
    if (String(o.collectionName || '') === 'services' || String(o.commerceType || '') === 'service') return '';
    add(o.productId);
    if (!o.productId && o.itemId) add(o.itemId);
    if (Array.isArray(o.items)) o.items.slice(0, 50).forEach(it => add(it && (it.productId || it.itemId || it.id)));
    for (const pid of ids) {
        const ps = await db.doc('products/' + pid).get();
        if (!ps.exists) continue; // sokopay links / services / legacy ids are priced by their own source
        const why = productUnsellableReason(ps.data() || {});
        if (why) return why;
    }
    return '';
}
async function expectedOrderAmount(o, docId) {
    const nowMs = Date.now();
    const gate = await orderProductsGate(o);
    if (gate) return { ok: false, reason: gate };
    if (o.pricedByServer === true) return { ok: true, amount: moneyOf(o.amount), source: o.priceSource || 'server' };
    if (o.priceApprovedBy && Number(o.priceApprovedAmount) > 0) {
        // [REPAIR 2026-10 B-01] Trust an admin price approval only when the
        // permanent audit record written by adminApproveOrderPrice exists.
        const aid = String(o.priceApprovalAuditId || '');
        if (aid && aid.indexOf('/') === -1) {
            const as = await db.doc('admin_audit_log/' + aid).get();
            const a = as.exists ? (as.data() || {}) : {};
            if (a.action === 'ORDER_PRICE_APPROVED' && a.target && docId && String(a.target.id || '') === String(docId)
                && sameMoney(moneyOf((a.details || {}).amount), moneyOf(o.priceApprovedAmount))) {
                return { ok: true, amount: moneyOf(o.priceApprovedAmount), source: 'admin_review' };
            }
        }
        return { ok: false, reason: 'price_approval_unverified' };
    }
    if (o.negotiationId && String(o.negotiationId).indexOf('/') === -1) {
        const ns = await db.doc('negotiations/' + o.negotiationId).get();
        if (ns.exists) {
            const n = ns.data() || {};
            if (String(n.buyerId) !== String(o.buyerId) || String(n.sellerId) !== String(o.sellerId)) return { ok: false, reason: 'negotiation_parties_mismatch' };
            const agreed = ['AGREEMENT', 'FINAL_AGREEMENT', 'ORDER_CREATED', 'COMPLETED'].indexOf(String(n.currentState || '')) !== -1;
            const unit = Number(n.agreedUnitPrice || n.currentUnitPrice || 0);
            const qty = Math.max(1, Number(n.quantity || 1));
            if (!agreed || !(unit > 0)) return { ok: false, reason: 'negotiation_not_agreed' };
            return { ok: true, amount: Math.round(Number(n.agreedTotal) > 0 ? Number(n.agreedTotal) : unit * qty), source: 'negotiation' };
        }
    }
    const itemId = String(o.itemId || '');
    if (itemId && itemId.indexOf('/') === -1) {
        const ls = await db.doc('sokopay_links/' + itemId).get();
        if (ls.exists) {
            const L = ls.data() || {};
            if (String(L.userId || '') !== String(o.sellerId || '')) return { ok: false, reason: 'seller_mismatch' };
            return { ok: Number(L.price) > 0, amount: moneyOf(L.price), source: 'sokopay_link', reason: Number(L.price) > 0 ? '' : 'no_price' };
        }
    }
    if (Array.isArray(o.items) && o.items.length) {
        let sum = 0;
        for (const it of o.items.slice(0, 50)) {
            const r = await expectedItemAmount(Object.assign({ sellerId: o.sellerId }, it), o.buyerId, nowMs);
            if (!r.ok) return r;
            sum += r.amount;
        }
        return { ok: true, amount: sum, source: 'cart_items' };
    }
    // [I-I1 2026-11-10] Oda ya huduma: chanzo cha bei ni ombi lililokubaliwa
    // (itemId = requestId). Kiasi cha oda lazima kiwe ≤ bajeti ya mteja;
    // vinginevyo settle inaenda price_review (kulinda mteja dhidi ya fundi
    // anayepandisha bei). Hii pia inafungua njia ya PesaPal kwa huduma.
    if (String(o.collectionName || '') === 'services' || String(o.commerceType || '') === 'service') {
        const reqId = String(o.itemId || '');
        if (!reqId || reqId.indexOf('/') !== -1) return { ok: false, reason: 'service_request_missing' };
        const rs = await db.doc('requests/' + reqId).get();
        if (!rs.exists) return { ok: false, reason: 'service_request_missing' };
        const rq = rs.data() || {};
        if (String(rq.senderId || '') !== String(o.buyerId || '') || String(rq.receiverId || '') !== String(o.sellerId || '')) {
            return { ok: false, reason: 'service_parties_mismatch' };
        }
        if (String(rq.status || '') !== 'accepted') return { ok: false, reason: 'service_not_accepted' };
        const budget = Math.round(Number(rq.detail2));
        if (!(budget > 0)) return { ok: false, reason: 'service_budget_invalid' };
        if (moneyOf(o.amount) > budget + MONEY_EPS) return { ok: false, reason: 'service_over_budget' };
        return { ok: true, amount: moneyOf(o.amount), source: 'service_request' };
    }
    if (o.productId || o.itemId || o.serviceId) {
        return expectedItemAmount({ productId: o.productId || o.serviceId || o.itemId, quantity: o.quantity, selectedVariant: o.selectedVariant, sellerId: o.sellerId }, o.buyerId, nowMs);
    }
    return { ok: false, reason: 'no_price_source' };
}

/* Funga oda/link zilizolipwa kwa muamala wa PesaPal ULIOTHIBITISHWA.
 * Rejea (paymentRef ya oda / transactionId ya link) zinalinganishwa na
 * tracking id NA merchant_reference iliyorudishwa na PesaPal yenyewe.
 * Jumla ya oda/link zinazofungwa HAIWEZI kuzidi kiasi kilicholipwa
 * (escrow_holds/pptx_<tracking> huhesabu kilichotumika). */
async function settlePesaPalPayment(tx, source) {
    const out = { ok: false, settled: [], skipped: [] };
    if (!tx || !tx.paid) return out;
    const refs = Array.from(new Set([tx.trackingId, tx.merchantReference].filter(Boolean)));
    const usageRef = db.collection(ESCROW_HOLDS).doc('pptx_' + safeKey(tx.trackingId));
    const now = new Date().toISOString();
    const events = [];
    const linkEvents = [];
    const depositEvents = [];
    const initiatorUid = await ppInitiatorUid(tx);
    // [PHASE 7 F7-1 2026-11-10] Kusudi la malipo kutoka ppinit (checkout) —
    // deposit huwekwa wallet hata mtumiaji asiporudi kutoka PesaPal.
    const WALLET_CAP = Number(process.env.WALLET_MAX_ABS || 50000000);
    let initPurpose = '', initAmount = 0;
    if (initiatorUid && tx.merchantReference) {
        try {
            const inits = await db.collection(ESCROW_HOLDS).doc('ppinit_' + safeKey(String(tx.merchantReference))).get();
            if (inits.exists && String((inits.data() || {}).uid || '') === initiatorUid) {
                initPurpose = String((inits.data() || {}).purpose || '');
                initAmount = moneyOf((inits.data() || {}).amount);
            }
        } catch (e) { logBestEffort('index:468', e); /* best-effort */ }
    }
    // [REPAIR H2] Server price check for every candidate order (outside the
    // transaction: product/negotiation prices are only a lower bound).
    const priceOf = {};
    for (const ref of refs) {
        const pre = await db.collection('orders').where('paymentRef', '==', ref).limit(20).get();
        for (const d of pre.docs) {
            if (priceOf[d.id]) continue;
            try { priceOf[d.id] = await expectedOrderAmount(d.data() || {}, d.id); }
            catch (e) { priceOf[d.id] = { ok: false, reason: 'price_check_error' }; }
        }
    }
    const stockConfig = await inventoryReservation._internal.loadConfig();
    const unmatchedRef = db.collection('payment_reviews').doc(stockCore.ids.unmatchedReview(tx.trackingId));
    await db.runTransaction(async (t) => {
        out.settled = []; out.skipped = []; out.review = []; events.length = 0;
        const usageSnap = await t.get(usageRef);
        const usage = usageSnap.exists ? (usageSnap.data() || {}) : {};
        let used = Number(usage.usedAmount || 0);
        const targets = Array.isArray(usage.targets) ? usage.targets.slice() : [];
        const cands = [];
        for (const ref of refs) {
            const oq = await t.get(db.collection('orders').where('paymentRef', '==', ref).limit(20));
            oq.forEach(d => cands.push({ kind: 'order', id: d.id, ref: d.ref, data: d.data() || {} }));
            const lq = await t.get(db.collection('sokopay_links').where('transactionId', '==', ref).limit(20));
            lq.forEach(d => cands.push({ kind: 'link', id: d.id, ref: d.ref, data: d.data() || {} }));
        }
        const seen = new Set();
        const list = cands.filter(c => {
            const k = c.kind + '_' + c.id;
            if (seen.has(k)) return false;
            seen.add(k); return true;
        }).sort((a, b) => (a.kind + a.id).localeCompare(b.kind + b.id));
        const holds = [];
        for (const c of list) holds.push(await t.get(db.collection(ESCROW_HOLDS).doc(c.kind + '_' + c.id)));
        // [PHASE 3] every stock read happens here, before the first write.
        const fresh = list.filter((c, i) => c.kind === 'order' && !holds[i].exists);
        const stockState = await inventoryReservation._internal.settlementPrepare(t, fresh, stockConfig);
        const unmatchedSnap = list.length ? null : await t.get(unmatchedRef);

        list.forEach((c, i) => {
            const key = c.kind + '_' + c.id;
            if (holds[i].exists) { out.skipped.push({ target: key, reason: 'already_verified' }); return; }
            const amount = moneyOf(c.kind === 'order' ? c.data.amount : c.data.price);
            const payer = String(c.data.buyerId || '');
            const payee = String(c.kind === 'order' ? (c.data.sellerId || '') : (c.data.userId || ''));
            if (!(amount > 0) || !payer || !payee || payer === payee) {
                out.skipped.push({ target: key, reason: 'invalid_amount_or_parties' }); return;
            }
            if (initiatorUid && payer !== initiatorUid) {
                out.skipped.push({ target: key, reason: 'payer_not_initiator' }); return;
            }
            if (used + amount > tx.amount + MONEY_EPS) {
                out.skipped.push({ target: key, reason: 'amount_exceeds_payment' }); return;
            }
            if (c.kind === 'order') {
                const pc = priceOf[c.id];
                if (!pc || !pc.ok || !(amount + MONEY_EPS >= moneyOf(pc.amount))) {
                    const why = !pc ? 'price_unchecked' : (!pc.ok ? pc.reason : 'underpriced');
                    out.skipped.push({ target: key, reason: 'price_' + why });
                    t.update(c.ref, { paymentStatus: 'price_review', priceReviewReason: why,
                        priceExpected: pc && pc.ok ? moneyOf(pc.amount) : null, priceReviewAt: now,
                        pesapalTrackingId: tx.trackingId });
                    return;
                }
            }
            used += amount;
            targets.push(key);
            // [PHASE 3] stock is committed in THIS transaction, together with the
            // escrow hold: a duplicate IPN finds the hold above and never commits twice.
            const stockResult = c.kind === 'order'
                ? inventoryReservation._internal.settlementDecide(stockState, c.id, c.data, now)
                : { action: 'LEGACY', orderPatch: {} };
            const needsReview = stockResult.action === 'NEEDS_REVIEW';
            t.set(db.collection(ESCROW_HOLDS).doc(key), Object.assign({
                kind: 'escrow_hold', target: c.kind, targetId: c.id,
                amount: amount, payerUid: payer, payeeUid: payee,
                method: tx.method || 'pesapal', source: String(source || 'pesapal'), // [R16] 'wallet' for orderWalletPay
                pesapalTrackingId: tx.trackingId, merchantReference: tx.merchantReference || null,
                paidAmount: tx.amount, verifiedAt: now, released: false
            }, needsReview ? { blocked: true, blockedReason: 'INVENTORY_' + stockResult.reason } : {}));
            if (c.kind === 'order') {
                const od = c.data;
                const pcx = priceOf[c.id] || {};
                const patch = {
                    pricedByServer: true, priceSource: pcx.source || 'server_check', priceExpected: moneyOf(pcx.amount),
                    paymentStatus: 'paid', paymentVerified: true, paymentVerifiedBy: tx.method || 'pesapal',
                    verifiedAmount: amount, paymentProtectedAt: now, paidAt: od.paidAt || now,
                    ipnAt: now, updatedAt: now
                };
                // Usirudishe nyuma oda iliyokwisha songa mbele (shipped/in_transit...).
                if (!needsReview && ['shipped', 'awaiting_pickup', 'in_transit', 'delivered', 'completed'].indexOf(String(od.status || '')) === -1) {
                    patch.status = 'held';
                    patch.heldAt = now;
                    if (od.commerceType === 'service') patch.serviceStatus = 'held';
                    else if (od.commerceType === 'transport') patch.transportStatus = 'held';
                    else patch.deliveryStatus = 'held';
                }
                Object.assign(patch, stockResult.orderPatch);
                t.update(c.ref, patch);
                if (needsReview) {
                    // Money is verified but the goods are not secured: no shipping, no
                    // release; admin re-reserves or refunds (adminPaymentReviewResolve).
                    t.set(db.collection('payment_reviews').doc(stockCore.ids.review(c.id)), {
                        kind: 'order_inventory', orderId: c.id, state: 'NEEDS_REVIEW', reason: stockResult.reason,
                        buyerId: payer, sellerId: payee, amount, pesapalTrackingId: tx.trackingId,
                        reviewDeadlineAt: stockResult.orderPatch.reviewDeadlineAt, createdAt: now, updatedAt: now
                    }, { merge: true });
                    out.review.push(key);
                } else {
                    events.push({ id: c.id, data: od });
                }
            } else {
                const L = c.data;
                const patch = { paymentVerified: true, verifiedAmount: amount, updatedAt: now };
                if (!L.status || L.status === 'pending' || L.status === 'held') { patch.status = 'held'; patch.paidAt = now; }
                t.update(c.ref, patch);
                linkEvents.push({ id: c.id, sellerId: L.userId || L.sellerId || '', title: L.title || L.itemTitle || '', amount });
            }
            out.settled.push(key);
        });
        inventoryReservation._internal.settlementFlush(t, stockState, now);
        // [PHASE 7 F7-1 2026-11-10] Deposit ya wallet (top-up): malipo
        // yaliyothibitishwa yasiyofungamana na oda/link — lakini ppinit
        // inasema purpose=deposit — yanawekwa wallet ya mwanzilishi.
        // Idempotency ni SAWA na njia ya kivinjari (walletAdjust deposit):
        // ledgerKey 'pesapal_deposit_<tid>' + usage 'pptx_<tid>' — njia
        // zote haziwezi kulipa mara mbili (yoyote inayotangulia hushinda).
        let depositCredited = false;
        if (!list.length && initPurpose === 'deposit' && initiatorUid) {
            const depAmt = moneyOf(initAmount);
            const depLedgerRef = db.doc('wallet_ledger/pesapal_deposit_' + safeKey(tx.trackingId));
            const depLedgerSnap = await t.get(depLedgerRef);
            const depUserSnap = await t.get(db.doc('users/' + initiatorUid));
            const depKey = 'deposit_' + initiatorUid;
            if (depLedgerSnap.exists) {
                out.skipped.push({ target: depKey, reason: 'already_verified' });
            } else if (!depUserSnap.exists || !(depAmt > 0) || !sameMoney(depAmt, moneyOf(tx.amount))) {
                out.skipped.push({ target: depKey, reason: 'deposit_mismatch' });
            } else if (depAmt > WALLET_CAP || used + depAmt > tx.amount + MONEY_EPS) {
                out.skipped.push({ target: depKey, reason: 'deposit_overuse' });
            } else {
                t.set(depLedgerRef, { userId: initiatorUid, callerUid: 'system', amountTSh: depAmt, type: 'deposit',
                    note: 'Deposit ya wallet (PesaPal, server)', pesapalTrackingId: tx.trackingId, verifiedBy: 'pesapal',
                    merchantReference: tx.merchantReference || null, createdAt: now });
                t.update(db.doc('users/' + initiatorUid), { walletBalance: FieldValue.increment(depAmt) });
                used += depAmt; targets.push(depKey);
                out.settled.push(depKey); depositCredited = true;
                depositEvents.push({ uid: initiatorUid, amount: depAmt });
            }
        }
        // [PHASE 3] A verified payment that matches no order/link is kept for review (never applied).
        if (!list.length && !depositCredited && unmatchedSnap && !unmatchedSnap.exists) {
            t.set(unmatchedRef, { kind: 'unmatched_payment', state: 'UNAPPLIED', pesapalTrackingId: tx.trackingId,
                merchantReference: tx.merchantReference || null, paidAmount: tx.amount, initiatorUid: initiatorUid || null,
                source: String(source || 'pesapal'), createdAt: now, updatedAt: now });
        }
        t.set(usageRef, {
            kind: 'pesapal_tx', trackingId: tx.trackingId, merchantReference: tx.merchantReference || null,
            paidAmount: tx.amount, usedAmount: used, targets: targets, updatedAt: now
        }, { merge: true });
    });
    for (const ev of events) {
        await postOrderPaymentProtectedEvent(db, ev.id, ev.data, tx.trackingId, now);
    }
    for (const le of linkEvents) {
        if (le.sellerId) await notifyLinkEscrowFunded(db, le.id, le.sellerId, le.title, le.amount, 'pesapal');
    }
    for (const de of depositEvents) {
        try { await db.collection('notifications').add({ userId: de.uid, title: 'Deposit Imepokelewa',
            body: 'TSh ' + Number(de.amount).toLocaleString() + ' imewekwa kwenye wallet yako (PesaPal).',
            createdAt: now, read: false, type: 'deposit' }); } catch (e) { logBestEffort('index:640', e); /* hiari */ }
    }
    out.ok = true;
    return out;
}

/* Ushahidi wa escrow wa oda au link. Hurudisha { ok, amount, holdId, hold,
 * payerUid, payeeUid, legacy } au { ok:false, reason }. */
async function getEscrowEvidence(kind, id, doc, opts) {
    opts = opts || {};
    doc = doc || {};
    const holdsCol = db.collection(ESCROW_HOLDS);
    async function readHold(holdId) {
        const s = await holdsCol.doc(holdId).get();
        return s.exists ? Object.assign({ holdId: holdId }, s.data() || {}) : null;
    }
    async function legacyWalletLink(linkId, buyerUid, price) {
        // Rekodi ya zamani ya server: walletAdjust(-price, ledgerKey splink_buy_<linkId>).
        if (!linkId) return null;
        const s = await db.doc('wallet_ledger/splink_buy_' + linkId).get();
        if (!s.exists) return null;
        const L = s.data() || {};
        if (!buyerUid || String(L.callerUid || '') !== buyerUid) return null;
        if (!sameMoney(-moneyOf(L.amountTSh), moneyOf(price))) return null;
        return { holdId: 'link_' + linkId, amount: moneyOf(price), payerUid: buyerUid, method: 'wallet_legacy', legacy: true, released: false, verifiedAt: L.createdAt || null };
    }

    let hold = await readHold(kind + '_' + id);
    if (!hold && kind === 'order' && doc.itemId) {
        // Oda ya kufuatilia ya SokoPay link (itemId = linkId) — chanzo ni link.
        hold = await readHold('link_' + doc.itemId);
        if (!hold) {
            const ls = await db.doc('sokopay_links/' + doc.itemId).get();
            if (ls.exists) hold = await legacyWalletLink(doc.itemId, String(doc.buyerId || ''), (ls.data() || {}).price);
        }
    }
    if (!hold && kind === 'link') hold = await legacyWalletLink(id, String(doc.buyerId || ''), doc.price);

    if (!hold && opts.recheckPesaPal) {
        // Malipo yanaweza kuwa yamekamilika kabla IPN kufika — thibitisha
        // tena kwa PesaPal (njia iliyopo), kisha funga kwa settlePesaPalPayment.
        const refs = Array.from(new Set([doc.transactionId, doc.paymentRef].map(x => String(x || '').trim()).filter(Boolean)));
        for (const r of refs) {
            const tx = await ppVerifyTransaction(r);
            if (tx.paid) {
                await settlePesaPalPayment(tx, 'recheck');
                hold = await readHold(kind + '_' + id);
                if (hold) break;
            }
        }
    }
    if (!hold) return { ok: false, reason: 'payment_not_verified' };
    const payer = String(hold.payerUid || '');
    if (payer && String(doc.buyerId || '') !== payer) return { ok: false, reason: 'buyer_mismatch', hold };
    if (hold.payeeUid) {
        const payeeNow = String(kind === 'link' ? (doc.userId || '') : (doc.sellerId || ''));
        // Oda ya kufuatilia ya link: muuzaji wa oda lazima alingane na mmiliki wa link.
        if (payeeNow !== String(hold.payeeUid)) return { ok: false, reason: 'seller_mismatch', hold };
    }
    return { ok: true, amount: moneyOf(hold.amount), holdId: hold.holdId, hold, payerUid: payer, legacy: !!hold.legacy };
}

function evidenceError(ev) {
    const why = {
        payment_not_verified: 'Malipo hayajathibitishwa na server (PesaPal/Wallet). Escrow haiwezi kutolewa.',
        buyer_mismatch: 'Mnunuzi wa oda hailingani na aliyelipa.',
        seller_mismatch: 'Muuzaji wa oda hailingani na aliyelipwa kwenye escrow.',
        amount_mismatch: 'Kiasi cha oda hakilingani na kiasi kilicholipwa na kuthibitishwa.',
        self_trade: 'Mnunuzi na muuzaji hawawezi kuwa mtu mmoja.'
    };
    return new HttpsError('failed-precondition', why[ev && ev.reason] || 'Escrow haikubaliki.');
}

// Funguo za ledger za suluhu ya mgogoro ya admin (21-sokopay.js) → id ya oda/link.
function adminDisputeTarget(key) {
    key = String(key || '');
    let m = /^dispwin_(.+)_(buyer|seller)$/.exec(key);
    let id = m ? m[1] : null, role = m ? m[2] : null;
    if (!id) { m = /^splitref_(buyer|seller)_(.+)$/.exec(key); id = m ? m[2] : null; role = m ? m[1] : null; }
    return (id && id.indexOf('/') === -1) ? { id, role } : null;
}
function adminDisputeTargetId(key) {
    const t = adminDisputeTarget(key);
    return t ? t.id : null;
}

/* [PHASE 2 P1] Safari inastahili malipo ya carrier kutoka escrow ya oda TU ikiwa:
 *  • nauli imegandishwa na server (agreedFare) wakati wa kukubali;
 *  • dereva si mnunuzi wala muuzaji;
 *  • oda ya bidhaa/huduma: makabidhiano ya mwanzo yamethibitishwa na muuzaji
 *    HALISI wa oda (sellerConfirmedBy — huandikwa na deliveryConfirmCustody). */
function carrierRideEligible(rd, o) {
    rd = rd || {}; o = o || {};
    const drv = String(rd.driverId || '');
    if (!drv || !(Number(rd.agreedFare || 0) > 0)) return false;
    if (drv === String(o.buyerId || '') || drv === String(o.sellerId || '')) return false;
    if ((o.commerceType || 'product') !== 'transport' && String(rd.sellerConfirmedBy || '') !== String(o.sellerId || '')) return false;
    return true;
}

/* [PHASE 2 P6] Oda ina uwasilishaji unaoendelea (dereva amekubaliwa na server,
 * safari bado haijakamilika/kughairiwa)? Auto-release ya muuzaji pekee
 * inasubiri — malipo ya muuzaji + carrier yatafanywa na deliveryComplete. */
async function orderHasActiveDelivery(orderId, od) {
    const seen = new Set();
    const rides = [];
    for (const rid of [od && od.rideRequestId, od && od.deliveryId]) {
        const id = String(rid || '');
        if (id && id.indexOf('/') === -1 && !seen.has(id)) {
            seen.add(id);
            const s = await db.doc('ride_requests/' + id).get();
            if (s.exists) rides.push(s.data() || {});
        }
    }
    const q = await db.collection('ride_requests').where('orderId', '==', orderId).limit(10).get();
    q.forEach(d => { if (!seen.has(d.id)) { seen.add(d.id); rides.push(d.data() || {}); } });
    return rides.some(rd => rd.driverId && rd.acceptedAt
        && ['completed', 'cancelled'].indexOf(String(rd.status || '')) === -1
        && String(rd.custodyStage || '') !== 'completed');
}

/* ============================================================
 * 2) walletAdjust — kituo kimoja cha mabadiliko ya salio
 *    (atomic + idempotent + wallet_ledger audit trail)
 * ========================================================== */
exports.walletAdjust = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const docId = String(data.docId || '');
    const amountTSh = Number(data.amountTSh);
    const type = String(data.type || 'adjustment');
    const rawLedgerKey = String(data.ledgerKey || ('auto_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8)));
    const note = String(data.note || '').slice(0, 300);

    if (!docId || docId.indexOf('/') !== -1) throw new HttpsError('invalid-argument', 'docId inahitajika.');
    if (!Number.isFinite(amountTSh) || amountTSh === 0) {
        throw new HttpsError('invalid-argument', 'amountTSh lazima iwe namba isiyo sifuri.');
    }
    const CAP = Number(process.env.WALLET_MAX_ABS || 50000000);
    if (Math.abs(amountTSh) > CAP) {
        throw new HttpsError('out-of-range', 'Kiasi kinazidi kikomo cha muamala mmoja (' + CAP + ').');
    }

    const userRef = db.doc('users/' + docId);
    const userSnap = await userRef.get();
    if (!userSnap.exists) throw new HttpsError('not-found', 'Akaunti ya mtumiaji haipatikani (users/' + docId + ').');
    const ud = userSnap.data() || {};

    /* [PHASE 1 SECURITY 2026-09] Uidhinishaji wa SERVER:
     *  • Admin (custom claim `admin` au ADMIN_EMAILS iliyothibitishwa) — anaweza
     *    kurekebisha wallet yoyote (mf. suluhu ya migogoro / split refund).
     *  • Mtumiaji wa kawaida — wallet YAKE TU:
     *      - kutoa (amount < 0): ruhusa (anatumia salio lake mwenyewe);
     *      - kuongeza (amount > 0): TU kwa ushahidi wa server:
     *          'deposit'/'wallet_topup' → muamala wa PesaPal uliothibitishwa;
     *          'commission' (purpose offline_registration) → ada ya usajili
     *          iliyolipwa PesaPal + mwanachama aliyesajiliwa na wakala huyu.
     *    Aina nyingine zote za kuongeza (payout, escrow_release, refund...)
     *    zinafanyika NDANI ya server (escrowRelease/deliveryComplete/...).
     *  • ledgerKey ya mtumiaji wa kawaida inawekwa namespace yake (u_<uid>_…)
     *    ili asiweze "kukalia" funguo za server (order_*_released, splink_buy_*). */
    const admin_ = isAdmin(req);
    const ownsWallet = (docId === auth.uid) || (String(ud.uid || '') === auth.uid);
    let ledgerKey = rawLedgerKey;
    let pesapalUse = null;      // { tx, amount } — matumizi ya muamala wa PesaPal
    let ledgerExtra = {};

    if (!admin_) {
        if (!ownsWallet) {
            throw new HttpsError('permission-denied', 'Huwezi kubadilisha wallet ya mtumiaji mwingine.');
        }
        if (amountTSh > 0) {
            if (type === 'deposit' || type === 'wallet_topup') {
                const tid = String(data.orderTrackingId || '').trim()
                    || (rawLedgerKey.indexOf('deposit_') === 0 ? rawLedgerKey.slice('deposit_'.length) : '');
                if (!tid) throw new HttpsError('failed-precondition', 'Deposit inahitaji muamala wa PesaPal (orderTrackingId).');
                const tx = await ppVerifyTransaction(tid);
                if (!tx.paid) throw new HttpsError('failed-precondition', 'Malipo ya PesaPal hayajathibitishwa (' + (tx.reason || 'not_paid') + ').');
                if (!sameMoney(moneyOf(amountTSh), tx.amount)) {
                    throw new HttpsError('failed-precondition', 'Kiasi cha deposit hakilingani na kilicholipwa PesaPal.');
                }
                const initUid = await ppInitiatorUid(tx);
                if (initUid && initUid !== auth.uid) throw new HttpsError('permission-denied', 'Muamala huu wa PesaPal si wako.');
                pesapalUse = { tx, amount: moneyOf(amountTSh), target: 'deposit_' + docId };
                ledgerKey = 'pesapal_deposit_' + safeKey(tx.trackingId); // muamala mmoja = deposit moja
                ledgerExtra = { pesapalTrackingId: tx.trackingId, verifiedBy: 'pesapal' };
            } else if (type === 'commission' && String(data.purpose || '') === 'offline_registration') {
                const COMMISSION = Number(process.env.OFFLINE_REG_COMMISSION || 1260);
                const FEE = Number(process.env.OFFLINE_REG_FEE || 2100);
                const memberUid = String(data.memberUid || '').trim();
                const tid = String(data.orderTrackingId || '').trim();
                if (!memberUid || !tid) throw new HttpsError('failed-precondition', 'Kamisheni inahitaji memberUid na muamala wa PesaPal.');
                if (!sameMoney(moneyOf(amountTSh), COMMISSION)) throw new HttpsError('failed-precondition', 'Kiasi cha kamisheni si sahihi.');
                const ms = await db.doc('users/' + memberUid).get();
                const md = ms.exists ? (ms.data() || {}) : {};
                if (!ms.exists || String(md.registeredThroughAgentId || md.managedByAgentUid || '') !== auth.uid) {
                    throw new HttpsError('permission-denied', 'Mwanachama huyu hakusajiliwa na wewe.');
                }
                const tx = await ppVerifyTransaction(tid);
                if (!tx.paid || tx.amount + MONEY_EPS < FEE) throw new HttpsError('failed-precondition', 'Ada ya usajili haijathibitishwa na PesaPal.');
                const initUid = await ppInitiatorUid(tx);
                if (initUid && initUid !== auth.uid) throw new HttpsError('permission-denied', 'Muamala huu wa PesaPal si wako.');
                pesapalUse = { tx, amount: tx.amount, target: 'offreg_' + memberUid };
                ledgerKey = 'offreg_' + safeKey(memberUid); // mwanachama mmoja = kamisheni moja
                ledgerExtra = { pesapalTrackingId: tx.trackingId, verifiedBy: 'pesapal', memberUid };
            } else {
                throw new HttpsError('permission-denied', 'Huwezi kujiongezea salio mwenyewe (type: ' + type + ').');
            }
        } else {
            ledgerKey = 'u_' + safeKey(auth.uid) + '_' + safeKey(rawLedgerKey);
        }
    }
    const ledgerRef = db.doc('wallet_ledger/' + ledgerKey);
    const usageRef = pesapalUse ? db.collection(ESCROW_HOLDS).doc('pptx_' + safeKey(pesapalUse.tx.trackingId)) : null;
    // [PHASE 1 VERIFY 2026-09] Suluhu ya mgogoro ya ADMIN (21-sokopay.js:
    // 'dispwin_<id>_<winner>' na 'splitref_<buyer|seller>_<id>') hulipa pesa ya
    // escrow — hivyo ushahidi wa escrow wa oda/link hiyo UNATUMIKA (released).
    // Bila hili, hali ya oda (client-writable) ingerudishwa 'held'/'shipped'
    // na escrowRelease/auto-release zingelipa MARA YA PILI.
    // [REPAIR 2026-10 §4] An admin cannot change a balance silently: a written
    // reason is required and an audit record is written in the same transaction.
    const adminActing = admin_ && !(ownsWallet && amountTSh < 0);
    if (adminActing && note.trim().length < 5) {
        throw new HttpsError('invalid-argument', 'Admin: andika sababu (note) ya mabadiliko haya ya wallet (angalau herufi 5).');
    }
    const disputeTarget = admin_ ? adminDisputeTarget(rawLedgerKey) : null;
    const disputeId = disputeTarget ? disputeTarget.id : null;
    if (disputeId && !(amountTSh > 0)) {
        throw new HttpsError('invalid-argument', 'Suluhu ya mgogoro lazima iwe kiasi chanya.');
    }

    let applied = false;
    await db.runTransaction(async (t) => {
        applied = false;
        const ls = await t.get(ledgerRef);
        if (ls.exists) return; // idempotent — tayari imetekelezwa
        const us = await t.get(userRef);
        if (!us.exists) throw new HttpsError('failed-precondition', 'USER_MISSING: akaunti hii haina wasifu (users) bado. Kamilisha usajili kisha jaribu tena.'); // [SRV-05] was a plain Error -> INTERNAL
        let usage = null;
        if (usageRef) {
            const u = await t.get(usageRef);
            usage = u.exists ? (u.data() || {}) : {};
            const used = Number(usage.usedAmount || 0);
            if (used + pesapalUse.amount > pesapalUse.tx.amount + MONEY_EPS) {
                throw new HttpsError('failed-precondition', 'Muamala huu wa PesaPal tayari umetumika.');
            }
        }
        /* [PHASE 2 P5] Suluhu ya mgogoro ya admin imefungwa kwenye ushahidi
         * HALISI wa escrow (escrow_holds / ledger ya server ya wallet-link) —
         * si order.amount/status ya kivinjari:
         *  • hold lazima iwepo;
         *  • hold iliyotolewa na njia ya kawaida (release/auto/delivery) → KATAA;
         *  • jumla ya malipo ya mgogoro (disputePaid) ≤ hold.amount (split = sehemu);
         *  • mpokeaji: 'buyer' = aliyelipa (payer), 'seller' = muuzaji wa oda/link. */
        const disputeHolds = [];       // holds nyingine zinazowakilisha fedha hiyo hiyo
        let dispHold = null;           // { id, data, synth }
        if (disputeId) {
            const os = await t.get(db.doc('orders/' + disputeId));
            const ls2 = await t.get(db.doc('sokopay_links/' + disputeId));
            const od = os.exists ? (os.data() || {}) : null;
            const ld = ls2.exists ? (ls2.data() || {}) : null;
            const cands = [];
            if (od) cands.push('order_' + disputeId);
            const itemId = od ? String(od.itemId || '') : '';
            let itemLink = null;
            if (itemId && itemId.indexOf('/') === -1 && itemId !== disputeId) {
                const li = await t.get(db.doc('sokopay_links/' + itemId));
                if (li.exists) { cands.push('link_' + itemId); itemLink = { id: itemId, data: li.data() || {} }; }
            }
            if (ld) cands.push('link_' + disputeId);
            const snaps = [];
            for (const h of cands) snaps.push(await t.get(db.collection(ESCROW_HOLDS).doc(h)));
            snaps.forEach((hs, i) => {
                if (!hs.exists) return;
                const hd = hs.data() || {};
                if (hd.released === true && hd.releasedFor !== 'admin_dispute') {
                    throw new HttpsError('failed-precondition', 'Escrow hii tayari imetolewa (' + (hd.releasedFor || 'release') + '). Suluhu ya mgogoro haiwezi kulipa mara ya pili.');
                }
                if (!dispHold && Number(hd.amount || 0) > 0) dispHold = { id: cands[i], data: hd };
                else disputeHolds.push(cands[i]);
            });
            if (!dispHold) {
                // Link ya zamani iliyolipwa kwa wallet (ledger ya server splink_buy_<id>).
                const legacyLink = ld ? { id: disputeId, data: ld } : itemLink;
                if (legacyLink) {
                    const lg = await t.get(db.doc('wallet_ledger/splink_buy_' + legacyLink.id));
                    const L = lg.exists ? (lg.data() || {}) : null;
                    if (L && String(L.callerUid || '') === String(legacyLink.data.buyerId || '')
                        && sameMoney(-moneyOf(L.amountTSh), moneyOf(legacyLink.data.price))) {
                        dispHold = { id: 'link_' + legacyLink.id, synth: true, data: {
                            kind: 'escrow_hold', target: 'link', targetId: legacyLink.id, amount: moneyOf(legacyLink.data.price),
                            payerUid: String(legacyLink.data.buyerId || ''), payeeUid: String(legacyLink.data.userId || ''),
                            method: 'wallet_legacy', released: false } };
                    }
                }
            }
            if (!dispHold) throw new HttpsError('failed-precondition', 'Hakuna escrow iliyothibitishwa na server kwa mgogoro huu.');
            const hd = dispHold.data;
            const paidSoFar = Number(hd.disputePaid || 0);
            const remaining = moneyOf(hd.amount) - paidSoFar;
            if (!(remaining > MONEY_EPS)) throw new HttpsError('failed-precondition', 'Escrow ya mgogoro huu imeshatumika yote.');
            if (moneyOf(amountTSh) > remaining + MONEY_EPS) {
                throw new HttpsError('failed-precondition', 'Kiasi kinazidi escrow iliyobaki (TSh ' + remaining + ').');
            }
            const src = od || ld || {};
            const buyerUid = String(hd.payerUid || src.buyerId || '');
            const sellerUid = String(hd.payeeUid || (od ? od.sellerId : (ld ? ld.userId : '')) || '');
            const want = disputeTarget.role === 'buyer' ? buyerUid : sellerUid;
            const who = String(us.data().uid || docId);
            if (!want || (who !== want && docId !== want)) {
                throw new HttpsError('permission-denied', 'Mpokeaji si ' + (disputeTarget.role === 'buyer' ? 'mnunuzi' : 'muuzaji') + ' wa escrow hii.');
            }
            dispHold.newPaid = paidSoFar + moneyOf(amountTSh);
        }
        const cur = Number(us.data().walletBalance || 0);
        const next = cur + amountTSh;
        if (next < 0) throw new HttpsError('failed-precondition', 'INSUFFICIENT_BALANCE: Salio halitoshi.');

        t.set(ledgerRef, Object.assign({
            userId: docId,
            callerUid: auth.uid,
            amountTSh,
            type,
            note,
            byAdmin: admin_,
            createdAt: new Date().toISOString()
        }, ledgerExtra));
        t.update(userRef, { walletBalance: FieldValue.increment(amountTSh) });
        if (adminActing) {
            t.set(db.collection('admin_audit_log').doc(), {
                action: disputeTarget ? 'DISPUTE_PAYOUT' : 'WALLET_ADJUST',
                actorUid: auth.uid, actorEmail: (auth.token && auth.token.email) || null, actorRole: 'admin',
                target: { kind: 'wallet', userDocId: docId }, details: { amountTSh, type, ledgerKey, note, balanceBefore: cur },
                createdAt: new Date().toISOString()
            });
        }
        if (dispHold) {
            const nowIso = new Date().toISOString();
            t.set(db.collection(ESCROW_HOLDS).doc(dispHold.id), Object.assign(dispHold.synth ? dispHold.data : {}, {
                released: true, releasedAt: dispHold.data.releasedAt || nowIso, releasedFor: 'admin_dispute',
                releaseTrigger: 'admin_dispute', resolutionLedgerId: ledgerKey,
                disputePaid: dispHold.newPaid,
                disputeLedgerIds: FieldValue.arrayUnion(ledgerKey)
            }), { merge: true });
        }
        disputeHolds.filter(h => !dispHold || h !== dispHold.id).forEach(h => t.set(db.collection(ESCROW_HOLDS).doc(h), {
            released: true, releasedAt: new Date().toISOString(), releasedFor: 'admin_dispute',
            releaseTrigger: 'admin_dispute', resolutionLedgerId: ledgerKey
        }, { merge: true }));
        if (usageRef) {
            const targets = Array.isArray(usage.targets) ? usage.targets.slice() : [];
            targets.push(pesapalUse.target);
            t.set(usageRef, {
                kind: 'pesapal_tx', trackingId: pesapalUse.tx.trackingId,
                merchantReference: pesapalUse.tx.merchantReference || null,
                paidAmount: pesapalUse.tx.amount,
                usedAmount: Number(usage.usedAmount || 0) + pesapalUse.amount,
                targets, updatedAt: new Date().toISOString()
            }, { merge: true });
        }
        applied = true;
    });

    if (!applied) {
        const existing = await ledgerRef.get();
        return {
            ok: true, already: true, ledgerId: ledgerKey,
            amountTSh: (existing.data() && existing.data().amountTSh) || 0
        };
    }
    return { ok: true, docId, amountTSh, type, ledgerId: ledgerKey };
});

/* ============================================================
 * 2b) withdrawalRequest — ombi la kutoa pesa (wallet -> mobile/bank)
 * [PHASE 5 P5-1 2026-11-10] Kuchukua nafasi ya alert bandia ya
 * 04-orders-escrow.js (iliahidi "admin atakutumia" bila kuandika chochote).
 * Atomiki: salio linatengwa (debit + withdrawal_hold ledger) NA ombi
 * linaundwa kwenye withdrawal_requests katika transaction MOJA — mtumiaji
 * hawezi kutumia salio hilo tena, admin anaona ombi halisi.
 * Idempotent: requestKey ya client (namespaced wdr_<uid>_<key>).
 * Malipo ya nje (M-Pesa/bank) ni MWONGOZO wa admin; withdrawalResolve
 * ndiyo inayofunga ombi (paid) au kurudisha salio (rejected).
 * ========================================================== */
exports.withdrawalRequest = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const amountTSh = moneyOf(data.amountTSh);
    const channel = String(data.channel || 'mobile');
    const account = String(data.account || '').trim();
    const rawKey = String(data.requestKey || '');
    if (!Number.isFinite(amountTSh) || amountTSh < 5000 || Math.round(amountTSh) !== amountTSh) {
        throw new HttpsError('invalid-argument', 'Kiasi lazima kiwe TSh 5,000 au zaidi (namba kamili).');
    }
    const wdCap = await pilotCap('maxWithdrawalTSh');
    if (wdCap && amountTSh > wdCap) {
        throw new HttpsError('failed-precondition', 'Kipindi cha majaribio: kutoa pesa mara moja kusizidi TSh ' + wdCap.toLocaleString() + '.');
    }
    if (channel !== 'mobile' && channel !== 'bank') {
        throw new HttpsError('invalid-argument', 'channel lazima iwe mobile au bank.');
    }
    const digits = account.replace(/[^0-9]/g, '');
    if (digits.length < 9 || digits.length > 20 || account.length > 40) {
        throw new HttpsError('invalid-argument', 'Namba ya kupokelea si sahihi.');
    }
    if (!rawKey || rawKey.length > 64) {
        throw new HttpsError('invalid-argument', 'requestKey inahitajika (idempotency).');
    }
    const ledgerKey = 'wdr_' + safeKey(auth.uid) + '_' + safeKey(rawKey);
    const userRef = db.doc('users/' + auth.uid);
    const ledgerRef = db.doc('wallet_ledger/' + ledgerKey);
    const reqRef = db.doc('withdrawal_requests/' + ledgerKey);
    let applied = false, balanceBefore = 0;
    await db.runTransaction(async (t) => {
        applied = false;
        const ls = await t.get(ledgerRef);
        if (ls.exists) return; // tayari — idempotent
        const us = await t.get(userRef);
        if (!us.exists) throw new HttpsError('failed-precondition', 'USER_MISSING: akaunti hii haina wasifu (users) bado. Kamilisha usajili kisha jaribu tena.'); // [SRV-05] was a plain Error -> INTERNAL
        const cur = Number(us.data().walletBalance || 0);
        balanceBefore = cur;
        if (cur + MONEY_EPS < amountTSh) {
            throw new HttpsError('failed-precondition', 'INSUFFICIENT_BALANCE: Salio halitoshi.');
        }
        const nowIso = new Date().toISOString();
        t.set(ledgerRef, {
            userId: auth.uid, callerUid: auth.uid, amountTSh: -amountTSh,
            type: 'withdrawal_hold', note: 'Ombi la kutoa ' + channel + ' ' + digits,
            byAdmin: false, withdrawalRequestId: ledgerKey, createdAt: nowIso
        });
        t.update(userRef, { walletBalance: FieldValue.increment(-amountTSh) });
        t.set(reqRef, {
            userId: auth.uid, amount: amountTSh, channel, account: digits,
            status: 'pending', ledgerKey, balanceBefore: cur, createdAt: nowIso
        });
        applied = true;
    });
    if (!applied) {
        const existing = await reqRef.get();
        const ed = existing.exists ? (existing.data() || {}) : {};
        return { ok: true, already: true, requestId: ledgerKey, amount: Number(ed.amount || 0), status: ed.status || 'pending' };
    }
    return { ok: true, requestId: ledgerKey, amount: amountTSh, status: 'pending', balanceBefore };
});

/* ============================================================
 * 2c) withdrawalResolve — admin hufunga ombi la kutoa pesa.
 * 'paid': admin ameshatuma pesa NJE (M-Pesa/bank mwongozo) — ombi linafungwa
 *         tu (salio lilishakatwa wakati wa request; hakuna debit ya pili).
 * 'rejected': salio linarudishwa kwa mtumiaji (withdrawal_refund ledger).
 * Idempotent: ombi lisilo-pending linarudisha {already:true} bila kugusa pesa.
 * ========================================================== */
exports.withdrawalResolve = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    if (!isAdmin(req)) throw new HttpsError('permission-denied', 'Ni admin tu anayeweza kufunga maombi ya kutoa pesa.');
    const data = req.data || {};
    const requestId = String(data.requestId || '');
    const decision = String(data.decision || '');
    const note = String(data.note || '').slice(0, 300);
    if (!requestId || requestId.indexOf('/') !== -1) throw new HttpsError('invalid-argument', 'requestId inahitajika.');
    if (decision !== 'paid' && decision !== 'rejected') {
        throw new HttpsError('invalid-argument', 'decision lazima iwe paid au rejected.');
    }
    if (note.trim().length < 5) {
        throw new HttpsError('invalid-argument', 'Admin: andika sababu (note, angalau herufi 5).');
    }
    const reqRef = db.doc('withdrawal_requests/' + requestId);
    // [DUAL-APPROVAL 2026-11-14] Kiwango kinawekwa na mmiliki: system/config.withdrawals.dualApprovalMin
    // (TSh). Kisipowekwa, tabia ni ya zamani (admin mmoja). Kikiwekwa, "paid" ya kiasi >= kiwango
    // inahitaji admin WAWILI tofauti; wa kwanza anaweka idhini ya kwanza tu, pesa haijaguswa.
    let dualMin = null;
    try {
        const cfgSnap = await db.doc('system/config').get();
        const w = ((cfgSnap.exists ? cfgSnap.data() : {}) || {}).withdrawals || {};
        const n = Number(w.dualApprovalMin);
        if (Number.isFinite(n) && n > 0) dualMin = n;
    } catch (e) { logBestEffort('index:1116', e); /* config isiposomeka: tabia ya zamani */ }
    const externalRef = String(data.externalRef || '').trim().slice(0, 80);
    let outcome = null;
    await db.runTransaction(async (t) => {
        const rs = await t.get(reqRef);
        if (!rs.exists) throw new HttpsError('not-found', 'Ombi halikupatikana.');
        const rd = rs.data() || {};
        if (rd.status !== 'pending') { outcome = { already: true, status: rd.status }; return; }
        const amt = moneyOf(rd.amount);
        if (!(amt > 0)) throw new HttpsError('failed-precondition', 'Ombi halina kiasi sahihi.');
        const nowIso = new Date().toISOString();
        if (decision === 'paid' && dualMin !== null && amt >= dualMin) {
            if (!rd.firstApprovedBy) {
                t.update(reqRef, { firstApprovedBy: auth.uid, firstApprovedAt: nowIso, firstApprovalNote: note, firstExternalRef: externalRef || null, awaitingSecondApproval: true });
                t.set(db.collection('admin_audit_log').doc(), {
                    action: 'WITHDRAWAL_FIRST_APPROVAL', actorUid: auth.uid, actorEmail: (auth.token && auth.token.email) || null, actorRole: 'admin',
                    target: { kind: 'withdrawal_request', requestId }, details: { amount: amt, userId: rd.userId, note, dualApprovalMin: dualMin }, createdAt: nowIso
                });
                outcome = { already: false, status: 'pending', needsSecondApproval: true };
                return;
            }
            if (rd.firstApprovedBy === auth.uid) {
                throw new HttpsError('failed-precondition', 'Idhini ya pili lazima itoke kwa admin MWINGINE.');
            }
        }
        if (decision === 'rejected') {
            const refundKey = 'wdr_refund_' + safeKey(requestId);
            const rl = await t.get(db.doc('wallet_ledger/' + refundKey));
            if (!rl.exists) {
                t.set(db.doc('wallet_ledger/' + refundKey), {
                    userId: rd.userId, callerUid: auth.uid, amountTSh: amt,
                    type: 'withdrawal_refund', note: 'Kurudisha: ' + note,
                    byAdmin: true, withdrawalRequestId: requestId, createdAt: nowIso
                });
                t.update(db.doc('users/' + rd.userId), { walletBalance: FieldValue.increment(amt) });
            }
        }
        t.update(reqRef, Object.assign({ status: decision, resolvedAt: nowIso, resolvedBy: auth.uid, resolutionNote: note, awaitingSecondApproval: false },
            externalRef ? { externalRef } : {}));
        t.set(db.collection('admin_audit_log').doc(), {
            action: decision === 'paid' ? 'WITHDRAWAL_PAID' : 'WITHDRAWAL_REJECTED',
            actorUid: auth.uid, actorEmail: (auth.token && auth.token.email) || null, actorRole: 'admin',
            target: { kind: 'withdrawal_request', requestId },
            details: { amount: amt, userId: rd.userId, note }, createdAt: nowIso
        });
        outcome = { already: false, status: decision };
    });
    return { ok: true, requestId, status: outcome.status, already: outcome.already, needsSecondApproval: !!outcome.needsSecondApproval };
});

/* ============================================================
 * 3) escrowRelease — kutoa escrow ya marketplace ODA
 *    (smart-split atomic: muuzaji + carrier + wakala + platform)
 * ========================================================== */
exports.escrowRelease = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const orderId = String((req.data || {}).orderId || '');
    if (!orderId || orderId.indexOf('/') !== -1) throw new HttpsError('invalid-argument', 'orderId inahitajika.');

    const orderSnap = await db.doc('orders/' + orderId).get();
    if (!orderSnap.exists) throw new HttpsError('not-found', 'Oda haipatikani.');
    const o = orderSnap.data() || {};

    // [PHASE 1 SECURITY 2026-09] Mnunuzi wa oda (kutoka hali ya server) au admin PEKEE.
    const admin_ = isAdmin(req);
    const isBuyer = String(o.buyerId || '') === auth.uid;
    if (!admin_ && !isBuyer) {
        throw new HttpsError('permission-denied', 'Ni mnunuzi wa oda hii (au admin) pekee anayeweza kutoa escrow.');
    }
    if (o.status === 'disputed' || await hasOpenDispute('order', orderId)) {
        throw new HttpsError('failed-precondition', 'Kuna mgogoro ulio wazi. Uamuzi wa Admin (adminResolveDispute) unahitajika.');
    }
    // [REPAIR 2026-10 §4] Admin override (not the buyer) needs a written reason
    // and leaves a permanent audit record.
    if (admin_ && !isBuyer) {
        const reason = String((req.data || {}).reason || '').trim();
        if (reason.length < 10) throw new HttpsError('invalid-argument', 'Admin: andika sababu ya kutoa escrow kwa niaba ya mnunuzi (angalau herufi 10).');
        const r = await releaseOrderEscrow(orderId, { callerUid: auth.uid, trigger: 'admin' });
        await adminAuth.writeAudit(req, 'ESCROW_RELEASE_OVERRIDE', { kind: 'order', id: orderId }, { reason, already: !!(r && r.already) });
        return r;
    }
    const r = await releaseOrderEscrow(orderId, { callerUid: auth.uid, trigger: 'buyer' });
    if (r && r.ok && !r.already) { try { await db.doc('orders/' + orderId).update({ buyerConfirmedAt: new Date().toISOString() }); } catch (e) { logBestEffort('escrowRelease.buyerConfirmedAt', e); } }
    return r;
});

/* Utoaji wa escrow ya ODA — smart-split atomic (muuzaji + carrier + wakala +
 * platform). Inatumiwa na escrowRelease, deliveryComplete na auto-release.
 * Uidhinishaji wa MPIGAJI unafanywa na function inayoita; hapa tunathibitisha
 * hali ya server: wahusika, hali ya oda, ushahidi wa malipo na kiasi.
 *   ctx.trigger:  'buyer' | 'admin' | 'delivery_complete' | 'auto_release'
 *   ctx.carrier:  { rideId, driverUid, amount } — (deliveryComplete) au null
 *   ctx.noCarrier: true → usitafute carrier (auto-release: tabia ya awali)
 *   ctx.requireStatus: hali pekee inayokubalika (auto-release: 'shipped') */
async function releaseOrderEscrow(orderId, ctx) {
    ctx = ctx || {};
    const orderRef = db.doc('orders/' + orderId);
    const orderSnap = await orderRef.get();
    if (!orderSnap.exists) throw new HttpsError('not-found', 'Oda haipatikani.');
    const o = orderSnap.data() || {};

    const alreadyResult = () => ({
        ok: true, already: true, orderId,
        split: {
            sellerEarned: Number(o.sellerEarned || 0),
            carrierShare: Number(o.carrierEarned || 0),
            platformFee: Number(o.commission || 0)
        }
    });
    // [PHASE 2 P3] 'completed' ya oda PEKEE si ushahidi wa malipo (status ilikuwa
    // client-writable). "already" TU ikiwa marker ya release ipo au hold
    // imeshatumika; vinginevyo escrow iliyokwama bado inaweza kutolewa.
    let stuckCompleted = false;
    if (o.status === 'completed') {
        if (ctx.requireStatus) return alreadyResult();
        const mk = await db.doc('wallet_ledger/order_' + orderId + '_released').get();
        if (mk.exists) return alreadyResult();
        const ev0 = await getEscrowEvidence('order', orderId, o, { recheckPesaPal: false });
        if (!ev0.ok || !ev0.hold || ev0.hold.released === true) return alreadyResult();
        stuckCompleted = true;
    }
    // [PHASE 2 P4] 'delivered' (MARK_DELIVERED / CONFIRM_HANDOVER) inakubalika kwa
    // uthibitisho ulioidhinishwa (mnunuzi/admin/uwasilishaji) — si auto-release.
    const okStatuses = ctx.requireStatus ? [ctx.requireStatus]
        : ['held', 'shipped', 'awaiting_pickup', 'in_transit', 'delivered'].concat(stuckCompleted ? ['completed'] : []);
    if (okStatuses.indexOf(o.status) === -1) {
        throw new HttpsError('failed-precondition', 'Oda si kwenye escrow (status: ' + o.status + ').');
    }
    // [PHASE 3] A paid order whose goods were not secured (late payment, no stock)
    // is under review: its escrow can only be refunded or re-reserved by admin.
    if (stockCore.escrowReleaseBlocked(o)) {
        throw new HttpsError('failed-precondition', 'Oda iko kwenye ukaguzi wa stock/refund (' + o.inventoryReviewState + '); escrow haiwezi kutolewa.');
    }

    const sellerId = String(o.sellerId || '');
    const buyerId = String(o.buyerId || '');
    const itemId = String(o.itemId || '');
    if (!sellerId || !buyerId) throw new HttpsError('failed-precondition', 'Oda haina mnunuzi/muuzaji halali.');
    if (sellerId === buyerId) throw evidenceError({ reason: 'self_trade' });

    // Ushahidi wa malipo wa SERVER (si status ya kivinjari).
    const ev = await getEscrowEvidence('order', orderId, o, { recheckPesaPal: true });
    if (!ev.ok) throw evidenceError(ev);
    const orderAmount = moneyOf(o.amount);
    if (!(orderAmount > 0) || !sameMoney(orderAmount, ev.amount)) throw evidenceError({ reason: 'amount_mismatch' });
    const totalAmount = ev.amount;

    // [ADMIN PAYMENTS SWITCH] Global OFF = FREE → kamisheni 0.
    const platformFee = (await paymentGate('commission')) ? Math.round(totalAmount * 0.05) : 0;
    const maxCarrier = Math.max(0, totalAmount - platformFee);

    // Carrier: safari ILIYOUNGANISHWA na oda hii, iliyokubaliwa na SERVER
    // (acceptedAt) na iliyobeba mzigo (custodyStage transit/completed).
    // [PHASE 2 P1] Nauli ya carrier = agreedFare iliyogandishwa na SERVER wakati
    // wa kukubali (deliveryAccept/deliveryOfferAccept) PEKEE — hakuna fallback kwa
    // fare/price (client-editable) wala 15%. Kwa oda ya bidhaa, makabidhiano ya
    // mwanzo lazima yamethibitishwa na MUUZAJI HALISI (sellerConfirmedBy).
    let carrierShare = 0, driverId = null, rideDocId = null;
    if (ctx.carrier && ctx.carrier.driverUid) {
        driverId = String(ctx.carrier.driverUid);
        rideDocId = ctx.carrier.rideId || null;
        const want = Number(ctx.carrier.amount) > 0 ? Number(ctx.carrier.amount) : 0;
        carrierShare = Math.min(Math.max(0, want), maxCarrier);
    } else if (!ctx.noCarrier) {
        try {
            const cands = [];
            const linkedId = String(o.rideRequestId || o.deliveryId || '');
            if (linkedId && linkedId.indexOf('/') === -1) {
                const s = await db.doc('ride_requests/' + linkedId).get();
                if (s.exists) cands.push(s);
            }
            const q = await db.collection('ride_requests').where('orderId', '==', orderId).limit(5).get();
            q.forEach(d => cands.push(d));
            const match = cands.find(d => {
                const rd = d.data() || {};
                return rd.driverId && rd.acceptedAt && String(rd.customerId || '') === buyerId
                    && String(rd.orderId || '') === orderId
                    && ['transit', 'handover', 'completed'].indexOf(String(rd.custodyStage || '')) !== -1
                    && carrierRideEligible(rd, o);
            });
            if (match) {
                const rd = match.data();
                rideDocId = match.id;
                driverId = rd.driverId;
                carrierShare = Math.min(Math.max(0, Number(rd.agreedFare || 0)), maxCarrier);
            }
        } catch (e) { logBestEffort('index:1302', e); /* carrier ni hiari */ }
    }
    if (driverId && driverId === buyerId) { driverId = null; carrierShare = 0; } // mnunuzi hajilipi mwenyewe
    if (driverId && driverId === sellerId) { driverId = null; carrierShare = 0; } // [PHASE 2 P1] muuzaji hapati "nauli" juu ya mauzo
    if (!driverId) carrierShare = 0;
    const sellerEarned = Math.max(0, totalAmount - platformFee - carrierShare);

    // tafuta docs za wahusika
    let sellerDocId = null, sellerAgentCode = null;
    const sdoc = await userDocFor(sellerId);
    if (sdoc) { sellerDocId = sdoc.id; sellerAgentCode = sdoc.data.agentCode || null; }
    let driverDocId = null;
    if (driverId) { const ddoc = await userDocFor(driverId); if (ddoc) driverDocId = ddoc.id; }
    let agentDocId = null, agentUid = null, agentShare = 0, adminShare = platformFee;
    if (sellerAgentCode) {
        const aq = await db.collection('users').where('myAgentCode', '==', sellerAgentCode).limit(1).get();
        if (!aq.empty) {
            const au = aq.docs[0].data();
            if (String(au.uid || '') !== sellerId && String(au.uid || '') !== buyerId) {
                agentDocId = aq.docs[0].id;
                agentUid = au.uid || null;
                agentShare = Math.round(platformFee * 0.60);
                adminShare = platformFee - agentShare;
            }
        }
    }

    const releaseKey = 'order_' + orderId + '_released';
    const sellerKey = 'order_' + orderId + '_seller';
    const carrierKey = 'order_' + orderId + '_carrier';
    const agentKey = 'order_' + orderId + '_agent';
    const holdRef = db.collection(ESCROW_HOLDS).doc(ev.holdId);
    const now = new Date().toISOString();
    const callerUid = String(ctx.callerUid || 'system');

    let applied = false, alreadyReleased = false;
    await db.runTransaction(async (t) => {
        applied = false; alreadyReleased = false;
        const rel = await t.get(db.doc('wallet_ledger/' + releaseKey));
        if (rel.exists) { alreadyReleased = true; return; } // tayari ilitolewa (idempotent)
        const cur = await t.get(orderRef);
        const co = cur.data() || {};
        if (okStatuses.indexOf(co.status) === -1 || !sameMoney(moneyOf(co.amount), totalAmount)
            || String(co.buyerId || '') !== buyerId || String(co.sellerId || '') !== sellerId) {
            throw new HttpsError('aborted', 'Oda imebadilika wakati wa kutoa escrow. Jaribu tena.');
        }
        const hs = await t.get(holdRef);
        if (hs.exists && hs.data().released === true) { alreadyReleased = true; return; } // chanzo kimeshatumika
        if ((hs.exists && hs.data().blocked === true) || stockCore.escrowReleaseBlocked(co)) {
            throw new HttpsError('failed-precondition', 'Escrow imezuiwa kwa ukaguzi wa stock/refund.');
        }
        let linkRef = null, linkSnap = null;
        if (itemId && itemId.indexOf('/') === -1) {
            linkRef = db.doc('sokopay_links/' + itemId);
            linkSnap = await t.get(linkRef);
        }

        t.set(holdRef, Object.assign(hs.exists ? {} : {
            kind: 'escrow_hold', target: ev.holdId.split('_')[0], targetId: ev.holdId.slice(ev.holdId.indexOf('_') + 1),
            amount: totalAmount, payerUid: buyerId, method: (ev.hold && ev.hold.method) || 'wallet_legacy', verifiedAt: now
        }, { released: true, releasedAt: now, releasedFor: 'order_' + orderId, releaseTrigger: ctx.trigger || 'buyer' }), { merge: true });
        t.set(db.doc('wallet_ledger/' + releaseKey), {
            orderId, type: 'escrow_release_marker', callerUid, trigger: ctx.trigger || 'buyer',
            holdId: ev.holdId, amount: totalAmount, createdAt: now
        });
        const orderPatch = {
            status: 'completed', commission: platformFee,
            carrierEarned: carrierShare, sellerEarned, completedAt: now
        };
        if (ctx.trigger === 'auto_release') { orderPatch.autoReleased = true; orderPatch.autoReleasedAt = now; }
        t.update(orderRef, orderPatch);
        if (rideDocId && !ctx.carrier) t.update(db.doc('ride_requests/' + rideDocId), { status: 'completed' });
        if (linkSnap && linkSnap.exists) t.update(linkRef, { status: 'completed', completedAt: now });

        if (sellerDocId && sellerEarned > 0) {
            t.set(db.doc('wallet_ledger/' + sellerKey), {
                userId: sellerDocId, callerUid, amountTSh: sellerEarned,
                type: 'escrow_release', note: 'Escrow release — muuzaji', createdAt: now
            });
            t.update(db.doc('users/' + sellerDocId), { walletBalance: FieldValue.increment(sellerEarned) });
        }
        if (driverDocId && carrierShare > 0) {
            t.set(db.doc('wallet_ledger/' + carrierKey), {
                userId: driverDocId, callerUid, amountTSh: carrierShare,
                type: 'escrow_release', note: 'Escrow release — carrier', rideId: rideDocId || null, createdAt: now
            });
            t.update(db.doc('users/' + driverDocId), { walletBalance: FieldValue.increment(carrierShare) });
        }
        if (agentDocId && agentShare > 0) {
            t.set(db.doc('wallet_ledger/' + agentKey), {
                userId: agentDocId, callerUid, amountTSh: agentShare,
                type: 'escrow_release', note: 'Escrow release — kamisheni ya wakala', createdAt: now
            });
            t.update(db.doc('users/' + agentDocId), { walletBalance: FieldValue.increment(agentShare) });
        }

        t.set(db.collection('adminRevenue').doc(), {
            type: 'commission', amount: adminShare, orderId, date: now
        });
        applied = true;
    });

    if (alreadyReleased) {
        const fresh = (await orderRef.get()).data() || {};
        return {
            ok: true, already: true, orderId,
            split: { sellerEarned: Number(fresh.sellerEarned || 0), carrierShare: Number(fresh.carrierEarned || 0), platformFee: Number(fresh.commission || 0) }
        };
    }

    // taarifa (baada ya transaction — si muhimu kuwa atomic)
    try {
        if (sellerId) {
            await db.collection('notifications').add({
                userId: sellerId, title: ' SokoPay: Mauzo Yamekamilika!',
                body: 'Mnunuzi amethibitisha mapokezi. TSh ' + sellerEarned.toLocaleString() + ' imeingizwa kwenye wallet yako.',
                createdAt: now, read: false
            });
        }
        if (driverId && carrierShare > 0) {
            await db.collection('notifications').add({
                userId: driverId, title: ' SokoPay: Malipo ya Usafiri Yamepokelewa!',
                body: 'Mteja amethibitisha kupokea mzigo. TSh ' + carrierShare.toLocaleString() + ' imeingizwa kwenye wallet yako.',
                createdAt: now, read: false
            });
        }
        if (agentUid && agentShare > 0) {
            await db.collection('notifications').add({
                userId: agentUid, title: ' SokoPay: Kamisheni Mpya ya Uwakala!',
                body: 'Mteja wako amefanya mauzo. Umepata TSh ' + agentShare.toLocaleString() + '.',
                createdAt: now, read: false
            });
        }
    } catch (e) { logBestEffort('index:1435', e); /* notifications si muhimu ku-crash */ }

    return {
        ok: true, orderId, ledgerId: releaseKey, applied,
        split: { sellerEarned, carrierShare, platformFee }
    };
}

/* ============================================================
 * 4) sokopayReleaseLink — kutoa escrow ya SokoPay payment link
 * ========================================================== */
exports.sokopayReleaseLink = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const linkId = String((req.data || {}).linkId || '');
    if (!linkId || linkId.indexOf('/') !== -1) throw new HttpsError('invalid-argument', 'linkId inahitajika.');
    const linkSnap = await db.doc('sokopay_links/' + linkId).get();
    if (!linkSnap.exists) throw new HttpsError('not-found', 'Link haipatikani.');
    const L = linkSnap.data() || {};
    // [PHASE 1 SECURITY 2026-09] Mnunuzi wa link (aliyelipa) au admin PEKEE.
    const admin_ = isAdmin(req);
    const isBuyer = String(L.buyerId || '') === auth.uid;
    if (!admin_ && !isBuyer) {
        throw new HttpsError('permission-denied', 'Ni mnunuzi aliyelipia link hii (au admin) pekee anayeweza kuitoa.');
    }
    if (admin_ && !isBuyer) {
        const reason = String((req.data || {}).reason || '').trim();
        if (reason.length < 10) throw new HttpsError('invalid-argument', 'Admin: andika sababu ya kutoa escrow ya link (angalau herufi 10).');
        const r = await releaseLinkEscrow(linkId, { callerUid: auth.uid, trigger: 'admin' });
        await adminAuth.writeAudit(req, 'LINK_RELEASE_OVERRIDE', { kind: 'link', id: linkId }, { reason });
        return r;
    }
    return releaseLinkEscrow(linkId, { callerUid: auth.uid, trigger: 'buyer' });
});

async function releaseLinkEscrow(linkId, ctx) {
    ctx = ctx || {};
    const linkRef = db.doc('sokopay_links/' + linkId);
    const linkSnap = await linkRef.get();
    if (!linkSnap.exists) throw new HttpsError('not-found', 'Link haipatikani.');
    const L = linkSnap.data() || {};

    if (L.status === 'completed') return { ok: true, already: true, linkId };
    if (L.status !== 'held') {
        throw new HttpsError('failed-precondition', 'Link si kwenye escrow (status: ' + L.status + ').');
    }
    const sellerId = String(L.userId || '');
    const buyerId = String(L.buyerId || '');
    if (!sellerId || !buyerId) throw new HttpsError('failed-precondition', 'Link haina mnunuzi/muuzaji halali.');
    if (sellerId === buyerId) throw evidenceError({ reason: 'self_trade' });

    const ev = await getEscrowEvidence('link', linkId, L, { recheckPesaPal: true });
    if (!ev.ok) throw evidenceError(ev);
    const price = moneyOf(L.price);
    if (!(price > 0) || !sameMoney(price, ev.amount)) throw evidenceError({ reason: 'amount_mismatch' });
    const totalAmount = ev.amount;

    // [ADMIN PAYMENTS SWITCH] Global OFF = FREE → kamisheni 0.
    const platformFee = (await paymentGate('commission')) ? Math.round(totalAmount * 0.05) : 0;
    // [PHASE 7 F7-2 2026-11-10] Link haina carrier (hakuna dereva wala delivery
    // kwenye mkataba): L.carrierShare ya kivinjari (estimate ya 17-hub, default
    // 15%) ILIPOTEZA pesa — ilikatwa kwa muuzaji bila kulipwa kwa mtu yeyote.
    // carrierShare = 0; uwasilishaji hulipwa kupitia ODA (releaseOrderEscrow).
    const carrierShare = 0;
    const sellerEarned = Math.max(0, totalAmount - platformFee - carrierShare);

    let sellerDocId = null;
    const sdoc = await userDocFor(sellerId);
    if (sdoc) sellerDocId = sdoc.id;

    const releaseKey = ctx.trigger === 'auto_release' ? ('spauto_link_' + linkId) : ('spman_link_' + linkId);
    const holdRef = db.collection(ESCROW_HOLDS).doc(ev.holdId);
    const now = new Date().toISOString();
    const callerUid = String(ctx.callerUid || 'system');

    let applied = false;
    await db.runTransaction(async (t) => {
        applied = false;
        const hs = await t.get(holdRef);
        if (hs.exists && hs.data().released === true) return; // chanzo kimeshatumika (oda au link)
        const rel = await t.get(db.doc('wallet_ledger/' + releaseKey));
        if (rel.exists) return;
        const cur = await t.get(linkRef);
        const cl = cur.data() || {};
        if (cl.status !== 'held' || !sameMoney(moneyOf(cl.price), totalAmount)
            || String(cl.buyerId || '') !== buyerId || String(cl.userId || '') !== sellerId) return;

        t.set(holdRef, Object.assign(hs.exists ? {} : {
            kind: 'escrow_hold', target: 'link', targetId: linkId, amount: totalAmount,
            payerUid: buyerId, payeeUid: sellerId, method: (ev.hold && ev.hold.method) || 'wallet_legacy', verifiedAt: now
        }, { released: true, releasedAt: now, releasedFor: 'link_' + linkId, releaseTrigger: ctx.trigger || 'buyer' }), { merge: true });
        t.set(db.doc('wallet_ledger/' + releaseKey), {
            linkId, type: ctx.trigger === 'auto_release' ? 'sokopay_auto_release' : 'sokopay_release',
            callerUid, holdId: ev.holdId, amount: totalAmount, createdAt: now
        });
        const patch = { status: 'completed', sellerEarned, platformFee, completedAt: now };
        if (ctx.trigger === 'auto_release') { patch.autoReleased = true; patch.autoReleasedAt = now; }
        t.update(linkRef, patch);

        if (sellerDocId && sellerEarned > 0) {
            t.set(db.doc('wallet_ledger/' + releaseKey + '_seller'), {
                userId: sellerDocId, callerUid, amountTSh: sellerEarned,
                type: 'escrow_release', note: ctx.trigger === 'auto_release' ? 'SokoPay auto-release (saa 24) - mkataba' : 'SokoPay link release', createdAt: now
            });
            t.update(db.doc('users/' + sellerDocId), { walletBalance: FieldValue.increment(sellerEarned) });
        }
        t.set(db.collection('adminRevenue').doc(), {
            type: 'sokopay_commission', amount: platformFee, linkId, contractCode: L.code || null, date: now
        });
        applied = true;
    });
    if (!applied) return { ok: true, already: true, linkId };

    try {
        if (sellerId) {
            await db.collection('notifications').add({
                userId: sellerId, title: ' SokoPay: Link Imekamilika!',
                body: 'Mteja amethibitisha. TSh ' + sellerEarned.toLocaleString() + ' imewekwa kwenye wallet yako.',
                createdAt: now, read: false
            });
        }
        if (buyerId) {
            await db.collection('notifications').add({
                userId: buyerId, title: ' SokoPay: Escrow Imetolewa!',
                body: 'Uthibitisho umepokelewa; pesa imetumwa kwa muuzaji.',
                createdAt: now, read: false
            });
        }
    } catch (e) { logBestEffort('index:1562', e); /* hiari */ }

    return {
        ok: true, linkId, ledgerId: releaseKey,
        split: { sellerEarned, carrierShare, platformFee }
    };
}

/* ============================================================
 * 4b) sokopayLinkWalletPay — [PHASE 1 SECURITY 2026-09] kulipia SokoPay
 *     link kwa salio la wallet. ATOMIC: makato ya mnunuzi + link 'held' +
 *     ushahidi wa escrow (escrow_holds/link_<id>) katika transaction MOJA.
 *     Inachukua nafasi ya: walletAdjust(-price) + updateDoc(link 'held')
 *     ya kivinjari (hatua mbili zisizo za atomic, 'held' ya client).
 *     Inatumia wallet ILE ILE (users.walletBalance + wallet_ledger).
 * ========================================================== */
exports.sokopayLinkWalletPay = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const linkId = String(data.linkId || '');
    if (!linkId || linkId.indexOf('/') !== -1) throw new HttpsError('invalid-argument', 'linkId inahitajika.');
    const buyer = await userDocFor(auth.uid);
    if (!buyer) throw new HttpsError('not-found', 'Akaunti yako haipatikani.');
    const linkRef = db.doc('sokopay_links/' + linkId);
    const buyerRef = db.doc('users/' + buyer.id);
    const holdRef = db.collection(ESCROW_HOLDS).doc('link_' + linkId);
    const ledgerRef = db.doc('wallet_ledger/splink_buy_' + linkId);
    const CAP = Number(process.env.WALLET_MAX_ABS || 50000000);
    const now = new Date().toISOString();
    let result = null;
    await db.runTransaction(async (t) => {
        const ls = await t.get(linkRef);
        if (!ls.exists) throw new HttpsError('not-found', 'Link haipatikani.');
        const L = ls.data() || {};
        const hs = await t.get(holdRef);
        if (hs.exists) {
            if (String(hs.data().payerUid || '') === auth.uid) { result = { ok: true, already: true, linkId }; return; }
            throw new HttpsError('failed-precondition', 'Link hii tayari imelipiwa.');
        }
        const led = await t.get(ledgerRef);
        if (led.exists) throw new HttpsError('failed-precondition', 'Link hii tayari imelipiwa.');
        if ((L.status || 'pending') !== 'pending') throw new HttpsError('failed-precondition', 'Link hii haiko wazi kwa malipo (status: ' + L.status + ').');
        const sellerId = String(L.userId || '');
        if (!sellerId) throw new HttpsError('failed-precondition', 'Link haina muuzaji.');
        if (sellerId === auth.uid) throw evidenceError({ reason: 'self_trade' });
        const price = moneyOf(L.price);
        if (!(price > 0) || price > CAP) throw new HttpsError('failed-precondition', 'Bei ya link si sahihi.');
        if (data.expectedPrice != null && !sameMoney(moneyOf(data.expectedPrice), price)) {
            throw new HttpsError('failed-precondition', 'Bei ya link imebadilika. Hakiki tena kabla ya kulipa.');
        }
        const bs = await t.get(buyerRef);
        const bal = Number((bs.data() || {}).walletBalance || 0);
        if (bal < price) throw new HttpsError('failed-precondition', 'INSUFFICIENT_BALANCE: Salio halitoshi.');

        t.set(ledgerRef, {
            userId: buyer.id, callerUid: auth.uid, amountTSh: -price, type: 'purchase',
            note: 'Ununuzi wa mkataba wa SokoPay kutoka wallet', linkId, createdAt: now
        });
        t.update(buyerRef, { walletBalance: FieldValue.increment(-price) });
        t.set(holdRef, {
            kind: 'escrow_hold', target: 'link', targetId: linkId, amount: price,
            payerUid: auth.uid, payeeUid: sellerId, method: 'wallet', source: 'sokopayLinkWalletPay',
            verifiedAt: now, released: false
        });
        const buyerName = String(data.buyerName || (bs.data() || {}).fullName || 'Mwanachama').slice(0, 120);
        t.update(linkRef, {
            status: 'held', buyerId: auth.uid,
            buyerName,
            paidAt: now, paymentType: 'Wallet Payout', paymentVerified: true, verifiedAmount: price
        });
        // [REPAIR 2026-10 C2] Tracking order is created by the SERVER in the same
        // transaction (the browser may no longer create 'held' orders). Its escrow
        // evidence is the link hold (getEscrowEvidence follows order.itemId).
        const trackRef = db.doc('orders/splink_' + safeKey(linkId));
        t.set(trackRef, {
            buyerId: auth.uid, buyerName,
            sellerId, sellerName: String(L.sellerName || L.ownerName || '').slice(0, 120),
            itemId: linkId, itemTitle: String(L.title || L.itemTitle || 'SokoPay').slice(0, 180),
            amount: price, quantity: 1, unitPrice: price, currency: 'TZS',
            status: 'held', paymentStatus: 'paid', paymentVerified: true, paymentVerifiedBy: 'wallet',
            verifiedAmount: price, paidAt: now, heldAt: now, paymentProtectedAt: now,
            paymentRef: String(L.code || linkId), paymentType: 'Wallet Payout',
            pricedByServer: true, priceSource: 'sokopay_link',
            commerceType: L.commerceType || 'product', source: 'sokopayLinkWalletPay',
            date: now, createdAt: now
        }, { merge: true });
        result = { ok: true, linkId, amount: price, sellerId, orderId: trackRef.id, title: String(L.title || 'SokoPay') };
    });
    // [PHASE 9 B-16] The seller learns about the payment from the SERVER (the
    // browser may no longer send "escrow funded" notices to other users).
    if (result && result.ok && result.sellerId) await notifyLinkEscrowFunded(db, linkId, result.sellerId, result.title, result.amount, 'wallet');
    return result;
});

/* [I-I1 2026-11-10] serviceOrderWalletPay — mteja analipa oda ya HUDUMA kutoka
 * wallet moja kwa moja kwenye escrow (atomic: debit + hold + held/paid).
 * Kabla ya hii, oda za huduma ziliundwa 'held' BILA malipo — fundi aliambiwa
 * "pesa iko escrow" (uongo), na flow ilikufa (shipError/code-issue zinakataa
 * unpaid). Chanzo cha bei: ombi lililokubaliwa — oda haiwezi kuzidi bajeti
 * ya mteja (detail2). Idempotent kwa ledger+hold (malipo mara mbili hayawezi). */
exports.serviceOrderWalletPay = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const orderId = String(data.orderId || '');
    if (!orderId || orderId.indexOf('/') !== -1) throw new HttpsError('invalid-argument', 'orderId inahitajika.');
    const buyer = await userDocFor(auth.uid);
    if (!buyer) throw new HttpsError('not-found', 'Akaunti yako haipatikani.');
    const orderRef = db.doc('orders/' + orderId);
    const buyerRef = db.doc('users/' + buyer.id);
    const holdRef = db.collection(ESCROW_HOLDS).doc('order_' + orderId);
    const ledgerRef = db.doc('wallet_ledger/svcbuy_' + safeKey(orderId));
    const CAP = Number(process.env.WALLET_MAX_ABS || 50000000);
    const now = new Date().toISOString();
    let result = null;
    await db.runTransaction(async (t) => {
        const os = await t.get(orderRef);
        if (!os.exists) throw new HttpsError('not-found', 'Oda haipatikani.');
        const o = os.data() || {};
        if (String(o.collectionName || '') !== 'services') throw new HttpsError('failed-precondition', 'Hii si oda ya huduma.');
        if (String(o.buyerId || '') !== auth.uid) throw new HttpsError('permission-denied', 'Mnunuzi wa oda hii pekee ndiye anayelipa.');
        const sellerId = String(o.sellerId || '');
        if (!sellerId || sellerId === auth.uid) throw new HttpsError('failed-precondition', 'Muuzaji si sahihi.');
        const hs = await t.get(holdRef);
        if (hs.exists) {
            if (String(hs.data().payerUid || '') === auth.uid) { result = { ok: true, already: true, orderId }; return; }
            throw new HttpsError('failed-precondition', 'Oda hii tayari imelipiwa.');
        }
        const led = await t.get(ledgerRef);
        if (led.exists) throw new HttpsError('failed-precondition', 'Oda hii tayari imelipiwa.');
        const st = String(o.status || '');
        const paid = o.paymentVerified === true || String(o.paymentStatus || '') === 'paid';
        if (paid) throw new HttpsError('failed-precondition', 'Oda hii tayari imelipiwa.');
        // Hali ya uaminifu: 'awaiting_payment' (mpya) au 'held' isiyolipwa (legacy).
        if (st !== 'awaiting_payment' && !(st === 'held' && !paid)) {
            throw new HttpsError('failed-precondition', 'Oda haiko kwenye hali ya kulipiwa (status: ' + st + ').');
        }
        const amount = moneyOf(o.amount);
        if (!(amount > 0) || amount > CAP) throw new HttpsError('failed-precondition', 'Kiasi cha oda si sahihi.');
        if (data.expectedAmount != null && !sameMoney(moneyOf(data.expectedAmount), amount)) {
            throw new HttpsError('failed-precondition', 'Kiasi cha oda kimebadilika. Hakiki tena kabla ya kulipa.');
        }
        // Chanzo cha bei cha server: ombi lililokubaliwa (kiasi kisizidi bajeti).
        const reqId = String(o.itemId || '');
        if (!reqId || reqId.indexOf('/') !== -1) throw new HttpsError('failed-precondition', 'Oda haina ombi la kazi.');
        const rs = await t.get(db.doc('requests/' + reqId));
        if (!rs.exists) throw new HttpsError('failed-precondition', 'Ombi la kazi halipo.');
        const rq = rs.data() || {};
        if (String(rq.senderId || '') !== auth.uid || String(rq.receiverId || '') !== sellerId || String(rq.status || '') !== 'accepted') {
            throw new HttpsError('failed-precondition', 'Ombi la kazi halikukubaliwa na fundi huyu.');
        }
        const budget = Math.round(Number(rq.detail2));
        if (!(budget > 0)) throw new HttpsError('failed-precondition', 'Bajeti ya ombi si sahihi.');
        if (amount > budget + MONEY_EPS) throw new HttpsError('failed-precondition', 'Kiasi kinazidi bajeti ya ombi lako (TSh ' + budget.toLocaleString() + ').');
        const bs = await t.get(buyerRef);
        const bal = Number((bs.data() || {}).walletBalance || 0);
        if (bal < amount) throw new HttpsError('failed-precondition', 'INSUFFICIENT_BALANCE: Salio halitoshi.');
        t.set(ledgerRef, { userId: buyer.id, callerUid: auth.uid, amountTSh: -amount, type: 'purchase',
            note: 'Malipo ya huduma kutoka wallet (escrow)', orderId, createdAt: now });
        t.update(buyerRef, { walletBalance: FieldValue.increment(-amount) });
        t.set(holdRef, { kind: 'escrow_hold', target: 'order', targetId: orderId, amount,
            payerUid: auth.uid, payeeUid: sellerId, method: 'wallet', source: 'serviceOrderWalletPay',
            verifiedAt: now, released: false });
        t.update(orderRef, { status: 'held', heldAt: now, paymentStatus: 'paid', paymentVerified: true,
            paymentVerifiedBy: 'wallet', verifiedAmount: amount, paymentProtectedAt: now, paidAt: now,
            pricedByServer: true, priceSource: 'service_request', commerceType: 'service', serviceStatus: 'held', updatedAt: now });
        result = { ok: true, orderId, amount, sellerId };
    });
    if (result && result.ok && !result.already && result.sellerId) {
        try {
            await db.collection('notifications').doc('escrow_svc_' + safeKey(orderId)).set({
                userId: String(result.sellerId), type: 'escrow', system: true,
                event: 'wallet.escrowFunded', params: { amount: result.amount.toLocaleString() },
                title: 'SokoPay: Mteja Amelipa Huduma!',
                body: 'Mteja amelipa TSh ' + result.amount.toLocaleString() + ' kwa wallet. Pesa imethibitishwa na server na iko salama kwenye Escrow. Anza kazi sasa.',
                orderId, createdAt: now, read: false
            }, { merge: true });
        } catch (e) { logBestEffort('index:1738', e); /* taarifa si kikwazo cha malipo */ }
    }
    return result;
});

/* ============================================================
 * [R16] orderWalletPay — buyer pays cart / buy-now ORDERS from the SokoPay wallet.
 * Same guarantees as a verified PesaPal payment, because the money is applied by the
 * SAME audited settlement (settlePesaPalPayment with method 'wallet'):
 *   server price check, stock reservation/commit, escrow hold, 'held', events.
 * Flow: (1) checks: caller is the buyer of every order, unpaid, no hold, server price
 *       <= order amount (refuses BEFORE debiting); (2) ONE transaction: balance >= total,
 *       debit + ledger + wallet_payment record + orders.paymentRef = WLT_<id>;
 *       (3) settle; (4) anything not settled is refunded to the wallet in a second
 *       transaction (ledger 'refund'), so the wallet always reconciles.
 * A crash between (2) and (3) is resumed by calling again with the same orders.
 * ========================================================== */
exports.orderWalletPay = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const ids = Array.from(new Set((Array.isArray(data.orderIds) ? data.orderIds : [data.orderId]).map(x => String(x || '')).filter(Boolean)));
    if (!ids.length || ids.length > 20 || ids.some(x => x.indexOf('/') !== -1)) throw new HttpsError('invalid-argument', 'orderIds 1-20 zinahitajika.');
    const buyer = await userDocFor(auth.uid);
    if (!buyer) throw new HttpsError('not-found', 'Akaunti yako haipatikani.');
    const PAYABLE = ['payment_pending', 'pending', 'pending_choice', 'new_order'];
    const snaps = await Promise.all(ids.map(id => db.doc('orders/' + id).get()));
    let resumeRef = null;
    for (let i = 0; i < ids.length; i++) {
        const s = snaps[i];
        if (!s.exists) throw new HttpsError('not-found', 'Oda haipatikani: ' + ids[i]);
        const o = s.data() || {};
        if (String(o.buyerId || '') !== auth.uid) throw new HttpsError('permission-denied', 'Mnunuzi wa oda pekee ndiye anayelipa.');
        if (String(o.collectionName || '') === 'services') throw new HttpsError('failed-precondition', 'Oda ya huduma hulipwa kwa serviceOrderWalletPay.');
        const pr = String(o.paymentRef || '');
        if (pr.indexOf('WLT_') === 0) { resumeRef = resumeRef || pr; continue; }
        if (o.paymentVerified === true || String(o.paymentStatus || '') === 'paid') throw new HttpsError('failed-precondition', 'Oda tayari imelipiwa.');
        if (PAYABLE.indexOf(String(o.status || 'payment_pending')) === -1) throw new HttpsError('failed-precondition', 'Oda haiko kwenye hali ya kulipiwa (status: ' + o.status + ').');
    }
    let ref = resumeRef, total = 0;
    if (!resumeRef) {
        // (1) server price check BEFORE any money moves
        for (let i = 0; i < ids.length; i++) {
            const o = snaps[i].data() || {};
            const amt = moneyOf(o.amount);
            if (!(amt > 0)) throw new HttpsError('failed-precondition', 'Kiasi cha oda si sahihi.');
            const pc = await expectedOrderAmount(o, ids[i]);
            if (!pc.ok || !(amt + MONEY_EPS >= moneyOf(pc.amount))) throw new HttpsError('failed-precondition', 'PRICE_CHANGED: Bei ya bidhaa imebadilika (' + (pc.ok ? 'TSh ' + moneyOf(pc.amount).toLocaleString() : pc.reason) + '). Hakiki kikapu tena.');
            total += amt;
        }
        total = moneyOf(total);
        if (data.expectedTotal != null && !sameMoney(moneyOf(data.expectedTotal), total)) throw new HttpsError('failed-precondition', 'Jumla imebadilika. Hakiki tena kabla ya kulipa.');
        const CAP = Number(process.env.WALLET_MAX_ABS || 50000000);
        if (total > CAP) throw new HttpsError('failed-precondition', 'Kiasi kinazidi kikomo cha wallet.');
        ref = 'WLT_' + crypto.randomBytes(9).toString('hex');
        const now = new Date().toISOString();
        const buyerRef = db.doc('users/' + buyer.id);
        await db.runTransaction(async (t) => {
            const os = await Promise.all(ids.map(id => t.get(db.doc('orders/' + id))));
            const bs = await t.get(buyerRef);
            os.forEach(s => {
                const o = s.data() || {};
                if (String(o.paymentRef || '').indexOf('WLT_') === 0 || o.paymentVerified === true) throw new HttpsError('failed-precondition', 'Oda tayari inalipiwa.');
            });
            const bal = Number((bs.data() || {}).walletBalance || 0);
            if (bal + MONEY_EPS < total) throw new HttpsError('failed-precondition', 'INSUFFICIENT_BALANCE: Salio halitoshi.');
            t.update(buyerRef, { walletBalance: FieldValue.increment(-total) });
            t.set(db.doc('wallet_ledger/wltpay_' + ref), { userId: buyer.id, callerUid: auth.uid, amountTSh: -total, type: 'purchase',
                note: 'Malipo ya oda kutoka wallet (escrow)', orderIds: ids, paymentRef: ref, createdAt: now });
            t.set(db.collection(ESCROW_HOLDS).doc('wltpay_' + ref), { kind: 'wallet_payment', uid: auth.uid, amount: total, orderIds: ids, state: 'debited', createdAt: now, updatedAt: now });
            ids.forEach(id => t.update(db.doc('orders/' + id), { paymentRef: ref, paymentMethod: 'sokopay_wallet', updatedAt: now }));
        });
    }
    const wpRef = db.collection(ESCROW_HOLDS).doc('wltpay_' + ref);
    const wp = (await wpRef.get()).data() || {};
    if (String(wp.uid || '') !== auth.uid) throw new HttpsError('permission-denied', 'Malipo haya si yako.');
    if (wp.state === 'settled' || wp.state === 'partially_refunded') return { ok: true, already: true, paymentRef: ref, settled: wp.settled || [], refunded: wp.refunded || 0 };
    total = moneyOf(wp.amount);
    // (3) the audited settlement path
    const res = await settlePesaPalPayment({ paid: true, trackingId: ref, merchantReference: ref, amount: total, method: 'wallet' }, 'wallet');
    // (4) refund whatever was not applied (e.g. a price changed between check and settle)
    const holds = await Promise.all((wp.orderIds || []).map(id => db.collection(ESCROW_HOLDS).doc('order_' + id).get()));
    const applied = moneyOf(holds.filter(h => h.exists && String((h.data() || {}).pesapalTrackingId || '') === ref).reduce((sum, h) => sum + Number((h.data() || {}).amount || 0), 0));
    const refund = moneyOf(Math.max(0, total - applied));
    const now2 = new Date().toISOString();
    await db.runTransaction(async (t) => {
        const cur = (await t.get(wpRef)).data() || {};
        if (cur.state !== 'debited') return;
        const unpaid = [];
        for (let i = 0; i < holds.length; i++) if (!(holds[i].exists && String((holds[i].data() || {}).pesapalTrackingId || '') === ref)) unpaid.push(wp.orderIds[i]);
        const us = await Promise.all(unpaid.map(id => t.get(db.doc('orders/' + id))));
        // orders whose money came back are payable again (no stale WLT ref / price_review)
        us.forEach((s, i) => { if (s.exists && String((s.data() || {}).paymentRef || '') === ref) t.update(s.ref, { paymentRef: null, paymentStatus: 'pending', walletPayRefunded: ref, updatedAt: now2 }); });
        if (refund > 0) {
            t.update(db.doc('users/' + buyer.id), { walletBalance: FieldValue.increment(refund) });
            t.set(db.doc('wallet_ledger/wltrefund_' + ref), { userId: buyer.id, callerUid: 'system', amountTSh: refund, type: 'refund',
                note: 'Sehemu ya malipo ya wallet haikutumika (bei/stock) — imerudishwa', paymentRef: ref, createdAt: now2 });
        }
        t.update(wpRef, { state: refund > 0 ? 'partially_refunded' : 'settled', applied, refunded: refund, settled: res.settled || [], skipped: res.skipped || [], updatedAt: now2 });
    });
    return { ok: true, paymentRef: ref, total, applied, refunded: refund, settled: res.settled || [], review: res.review || [] };
});

/* [PHASE 9 B-16] Idempotent "escrow funded" notice for a SokoPay link
 * (server-only id prefix "escrow_", which the rules refuse to clients). */
async function notifyLinkEscrowFunded(db, linkId, sellerId, title, amount, method) {
    try {
        const amt = Number(amount || 0);
        await db.collection('notifications').doc('escrow_link_' + safeKey(linkId)).set({
            userId: String(sellerId), type: 'escrow', system: true,
            event: 'wallet.escrowFunded', params: { title: String(title || ''), amount: amt.toLocaleString() },
            title: ' SokoPay: Malipo ya Escrow Yamefungwa!',
            body: 'Mteja amelipia "' + String(title || 'mkataba') + '" (TSh ' + amt.toLocaleString() + ') kwa ' + (method === 'wallet' ? 'Wallet' : 'PesaPal')
                + '. Pesa imethibitishwa na server na iko salama kwenye Escrow ya SokoPay. Unaweza kuanza kazi/kusafirisha sasa.',
            linkId: String(linkId), createdAt: new Date().toISOString(), read: false
        }, { merge: true });
    } catch (e) { logBestEffort('index:1853', e); /* taarifa si kikwazo cha malipo */ }
}

/* ============================================================
 * 5) pesapalCheckout — kuanzisha malipo ya PesaPal (secret server-side)
 *    PesaPal haina USSD/mno push kama AzamPay: kila malipo hutumia
 *    redirect/iframe ya PesaPal → SubmitOrderRequest.
 * ========================================================== */
/* [PILOT 2026-11-14] Owner-set per-transaction caps for a monitored pilot.
 * system/config.pilotLimits = { maxPaymentTSh, maxWithdrawalTSh } (admin-only doc).
 * Unset / 0 = no cap (behaviour before this change). Read fresh on every call. */
async function pilotCap(field) {
    try {
        const c = ((await admin.firestore().doc('system/config').get()).data() || {}).pilotLimits || {};
        const v = Number(c[field]);
        return Number.isFinite(v) && v > 0 ? v : 0;
    } catch (e) { return 0; }
}

exports.pesapalCheckout = onCall({ region: REGION }, async (req) => {
    requireAuth(req);
    const d = req.data || {};
    const c = ppConfig();
    const amount = Number(d.amount);
    const orderTrackingId = String(d.orderTrackingId || ('SKH_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8)));
    const description = String(d.description || 'SokoHai Purchase').slice(0, 180);
    const merchantReference = String(d.merchantReference || d.externalId || orderTrackingId);
    // [PHASE 7 F7-1 2026-11-10] Kusudi la malipo (settlePesaPalPayment hulitumia
    // kuweka deposit kwenye wallet hata mtumiaji asiporudi kutoka PesaPal).
    const _pur = String(d.purpose || '').toLowerCase().trim();
    const payPurpose = ['deposit', 'order', 'link'].indexOf(_pur) !== -1 ? _pur : 'other';
    const payKind = String(d.kind || payPurpose || 'generic').slice(0, 32);
    const payTargetId = String(d.targetId || '').replace(/[^A-Za-z0-9_\-]/g, '').slice(0, 128);
    // [R-18 2026-11-20] Refuse BEFORE redirecting to PesaPal when a product in the checkout is archived /
    // deleted / suspended / removed. (Settlement repeats the check through expectedOrderAmount, so a
    // client that skips this list still cannot get an archived product settled to the seller.)
    const preIds = Array.from(new Set((Array.isArray(d.productIds) ? d.productIds : []).map(x => String(x || '')).filter(x => x && x.indexOf('/') === -1))).slice(0, 50);
    for (const pid of preIds) {
        const ps = await db.doc('products/' + pid).get();
        const why = ps.exists ? productUnsellableReason(ps.data() || {}) : '';
        if (why) throw new HttpsError('failed-precondition', 'PRODUCT_UNAVAILABLE: Bidhaa hii haipatikani tena (' + why + '). Ondoa kwenye kikapu.');
    }
    // [REPAIR 2026-10 M5] Only return to SokoHai's own origins (no open redirect).
    const allowedOrigins = String(process.env.PESAPAL_ALLOWED_RETURN_ORIGINS
        // [R-19] every production origin (sokohai.com / www were missing: a payment started there returned to the default callback)
        || siteDomain.PRODUCTION_ORIGINS.join(',') + (process.env.FUNCTIONS_EMULATOR === 'true' ? ',http://localhost:5000,http://127.0.0.1:5000' : ''))
        .split(',').map(x => x.trim().replace(/\/+$/, '')).filter(Boolean);
    let redirectUrl = String(d.redirectUrl || c.defaultCallback);
    try {
        const ru = new URL(redirectUrl);
        if (allowedOrigins.indexOf(ru.origin) === -1) redirectUrl = c.defaultCallback || allowedOrigins[0];
    } catch (e) { redirectUrl = c.defaultCallback || allowedOrigins[0]; }
    const email = String(d.email || '');
    const phone = String(d.phone || '').replace(/^0/, '255');
    const names = String(d.customerName || 'Mteja').split(/\s+/).filter(Boolean);
    const firstName = names[0] || 'Mteja';
    const lastName = names.slice(1).join(' ') || '-';

    if (!Number.isFinite(amount) || amount <= 0) {
        throw new HttpsError('invalid-argument', 'Kiasi cha malipo si sahihi.');
    }
    const payCap = await pilotCap('maxPaymentTSh');
    if (payCap && amount > payCap) {
        throw new HttpsError('failed-precondition', 'Kipindi cha majaribio: malipo moja yasizidi TSh ' + payCap.toLocaleString() + '.');
    }

    const token = await pesapalToken().catch(e => { throw ppError('RequestToken', e); }); // [SRV-06] typed

    const body = {
        id: orderTrackingId,
        currency: 'TZS',
        amount: Math.round(amount * 100) / 100,
        description,
        callback_url: redirectUrl,
        billing_address: {
            email_address: email || undefined,
            phone_number: phone || undefined,
            first_name: firstName,
            last_name: lastName
        }
    };
    if (c.ipnId) body.notification_id = c.ipnId;

    let data = {};
    try {
        const r = await ppFetchJson(c.baseUrl + '/api/Transactions/SubmitOrderRequest', { method: 'POST', token, body, stage: 'SubmitOrderRequest' });
        data = r.json || {};
    } catch (e) {
        throw ppError('SubmitOrderRequest', e); // [SRV-06] typed (was internal)
    }
    if (data.error && !data.redirect_url) {
        const msg = (data.error && (data.error.message || data.error)) || 'PesaPal imekataa ombi la malipo.';
        throw new HttpsError('failed-precondition', 'PAYMENT_PROVIDER_REJECTED: PesaPal (SubmitOrderRequest): ' + String(msg).slice(0, 200)); // [SRV-06] provider refused the request
    }
    // [PHASE 1 SECURITY 2026-09] Rekodi ya server: nani alianzisha malipo haya
    // (merchant reference). settlePesaPalPayment/walletAdjust hukataa kufunga
    // oda/link/deposit ya mtu mwingine kwa muamala huu.
    try {
        await db.collection(ESCROW_HOLDS).doc('ppinit_' + safeKey(orderTrackingId)).create({
            kind: 'pesapal_init', uid: req.auth.uid, amount: body.amount, merchantReference: orderTrackingId,
            pesapalTrackingId: String(data.order_tracking_id || ''), createdAt: new Date().toISOString(),
            reconcileState: 'open', reconcileAttempts: 0,   // [RECONCILE 2026-11-14] pesapalReconcileSweep
            purpose: payPurpose, payKind: payKind, targetId: payTargetId || null
        });
    } catch (e) {
        const ex = await db.collection(ESCROW_HOLDS).doc('ppinit_' + safeKey(orderTrackingId)).get().catch(() => null);
        if (ex && ex.exists && String((ex.data() || {}).uid || '') !== req.auth.uid) {
            throw new HttpsError('already-exists', 'Rejea hii ya malipo tayari inatumika.');
        }
    }
    const redirectUrlOut = data.redirect_url || data.redirectUrl || null;
    if (!redirectUrlOut) {
        throw new HttpsError('unavailable', 'PAYMENT_PROVIDER_UNAVAILABLE: PesaPal haikurudisha URL ya malipo. Hakuna pesa iliyokatwa; jaribu tena.'); // [SRV-06]
    }
    return { ok: true, redirectUrl: redirectUrlOut, orderTrackingId, merchantReference };
});

/* ============================================================
 * 6) pesapalTransactionStatus — hali ya muamala wa PesaPal
 * ========================================================== */
exports.pesapalTransactionStatus = onCall({ region: REGION }, async (req) => {
    requireAuth(req);
    const d = req.data || {};
    const c = ppConfig();
    const orderTrackingId = String(d.orderTrackingId || d.externalId || '');
    if (!orderTrackingId) throw new HttpsError('invalid-argument', 'orderTrackingId inahitajika.');

    const token = await pesapalToken().catch(e => { throw ppError('RequestToken', e); }); // [SRV-06] typed
    let data = {};
    try {
        const r = await ppFetchJson(c.baseUrl + '/api/Transactions/GetTransactionStatus?orderTrackingId=' + encodeURIComponent(orderTrackingId), { method: 'GET', token, stage: 'GetTransactionStatus' });
        data = r.json || {};
    } catch (e) {
        throw ppError('GetTransactionStatus', e); // [SRV-06] typed (was internal)
    }
    // [PHASE 1 SECURITY 2026-09] Ikiwa PesaPal inathibitisha COMPLETED, SERVER
    // inafunga oda/link zenye rejea hii (paymentRef / transactionId) —
    // kivinjari hakiandiki tena uthibitisho wa malipo kinachoaminiwa.
    let settled = [];
    const tx = ppTxFromStatus(data, orderTrackingId);
    if (tx.paid) {
        try { settled = (await settlePesaPalPayment(tx, 'status_check')).settled; }
        catch (e) { console.warn('[pesapalTransactionStatus] settle:', e && e.message); }
    }
    return { ok: true, raw: data, paid: isPesaPalPaid(data), settled };
});

/* ============================================================
 * 6b) postOrderPaymentProtectedEvent — oda ya majadiliano inapofungwa
 *     escrow ('held'), tuma tukio la mfumo NDANI ya chat (pande zote).
 *     Idempotent: tukio la 'protected' la oda hii lisirudiwe.
 * ========================================================== */
async function postOrderPaymentProtectedEvent(db, orderId, od, refKey, now) {
    const conversationId = od.conversationId;
    if (!conversationId) return; // oda za kikapu/legacy hazina thread ya chat
    try {
        const kind = od.commerceType || 'product';
        const qty = Number(od.quantity || 1);
        const unit = Number(od.unitPrice || 0);
        const amount = Number(od.amount != null ? od.amount : unit * qty);
        const snapshot = {
            orderId: String(orderId),
            orderNumber: od.orderNumber || null,
            commerceType: kind,
            itemsSummary: { kind: kind, title: od.itemTitle || 'Oda', quantity: qty, unitPrice: unit, amount: amount },
            amount: amount,
            totalAmount: amount,
            currency: od.currency || 'TZS',
            paymentStatus: 'paid',
            status: 'held',
            protected: true,
            paymentProtectedAt: now,
            paymentRef: refKey || null,
            negotiationId: od.negotiationId || null,
            conversationId: conversationId,
            sellerId: od.sellerId || null,
            buyerId: od.buyerId || null
        };
        // Kitambulisho THABITI (payprot_<oid>) + merge → tukio haliwezi kurudiwa
        // hata kama IPN inarudiwa au mteja naye alituma tukio lilelile.
        const protectedMsg = {
            senderId: 'system',
            senderName: 'SokoPay',
            system: true,
            type: 'order',
            eventKind: 'payment_protected',
            createdAt: now,
            readBy: [],
            replyToId: null,
            orderRef: { orderId: String(orderId) },
            orderSnapshot: snapshot,
            negotiationId: od.negotiationId || null,
            text: ''
        };
        await db.collection('conversations/' + conversationId + '/messages')
            .doc('payprot_' + String(orderId)).set(protectedMsg, { merge: true });
        await db.doc('conversations/' + conversationId).update({
            lastMessage: { text: '🛡 SokoPay Imelindwa · ' + (od.itemTitle || 'Oda'), senderId: 'system', at: now, type: 'order' },
            lastMessageAt: now,
            updatedAt: now
        }).catch(() => {});

        if (od.sellerId) {
            // Nayo idempotent (kitambulisho thabiti).
            await db.collection('notifications').doc('payprot_' + String(orderId)).set({
                userId: od.sellerId,
                title: '🛡 SokoPay: Malipo Yamelindwa',
                body: 'Oda #' + orderId + ' imelipwa na fedha zimehifadhiwa Escrow. Tayarisha oda.',
                createdAt: now, read: false, type: 'order',
                orderId: String(orderId), negotiationId: od.negotiationId || null
            }, { merge: true }).catch(() => {});
        }
    } catch (e) { logBestEffort('index:2065', e); /* tukio la chat si kikwazo cha IPN */ }
}

/* ============================================================
 * 7) pesapalIpn — (HTTP GET) PesaPal anaripoti malipo yalipokamilika
 *    URL: https://europe-west1-sokonet-3b847.cloudfunctions.net/pesapalIpn
 * ========================================================== */
exports.pesapalIpn = onRequest({ region: REGION }, async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    if (req.method === 'OPTIONS') { res.set('Access-Control-Allow-Headers', 'Content-Type'); return res.status(204).send(''); }

    const q = req.query || {};
    const orderTrackingId = String(q.OrderTrackingId || q.orderTrackingId || q.order_tracking_id || '');
    const merchantReference = String(q.OrderMerchantReference || q.orderMerchantReference || '');
    const notificationType = String(q.OrderNotificationType || q.orderNotificationType || '');

    // Jibu la lazima kwa PesaPal: HTTP 200 + mwili huu
    const ackBody = {
        orderNotificationType: notificationType || 'IPNCHANGE',
        orderTrackingId,
        orderMerchantReference: merchantReference,
        status: 200
    };

    if (orderTrackingId || merchantReference) {
        try {
            // Kamwe usiamini IPN pekee — thibitisha hali halisi kwa GetTransactionStatus
            // [PHASE 1 SECURITY 2026-09] Uthibitisho + kiasi vinatoka PesaPal;
            // settlePesaPalPayment hufunga oda/link kwa rejea (tracking id AU
            // merchant_reference ya PesaPal) bila kuzidi kiasi kilicholipwa.
            // (Awali oda iliyowekwa 'held' na kivinjari iliachwa bila
            // uthibitisho wa server — sasa ushahidi ni escrow_holds.)
            const key = orderTrackingId || merchantReference;
            const tx = await ppVerifyTransaction(key);
            if (tx.paid) await settlePesaPalPayment(tx, 'ipn');
        } catch (e) { logBestEffort('pesapalIpn.settle', e); /* [SRV-10] PesaPal still gets its 200 ack; pesapalReconcileSweep retries */ }
    }

    return res.status(200).type('application/json').send(JSON.stringify(ackBody));
});

/* ============================================================
 * 7a) pesapalReconcileSweep — [RECONCILE 2026-11-14]
 *     Mteja akilipa PesaPal kisha asirudi kwenye app NA IPN ikapotea, malipo yalibaki
 *     bila kufungwa (oda 'payment_pending' ingawa pesa imekatwa). Kila dakika 10 server
 *     inauliza PesaPal hali ya kila malipo yaliyoanzishwa (ppinit) yaliyo wazi zaidi ya
 *     dakika 10, na yakithibitishwa inayafunga kwa njia ILEILE (settlePesaPalPayment —
 *     idempotent, pptx_<id> moja tu). Baada ya saa 48 bila malipo: 'expired_unpaid'.
 *     Hakuna pesa inayoundwa hapa; ushahidi ni GetTransactionStatus ya PesaPal pekee.
 * ========================================================== */
async function runPesapalReconcile(nowMs) {
    nowMs = nowMs || Date.now();
    const MIN_AGE = 10 * 60 * 1000, MAX_AGE = 48 * 60 * 60 * 1000;
    const out = { checked: 0, settled: 0, alreadySettled: 0, expired: 0, unavailable: 0, stillOpen: 0 };
    const snap = await db.collection(ESCROW_HOLDS).where('reconcileState', '==', 'open').limit(100).get();
    for (const d of snap.docs) {
        const h = d.data() || {};
        const age = nowMs - (Date.parse(h.createdAt || '') || nowMs);
        if (age < MIN_AGE) continue;
        out.checked++;
        const tid = String(h.pesapalTrackingId || '');
        const nowIso = new Date(nowMs).toISOString();
        const upd = { reconcileAttempts: FieldValue.increment(1), reconcileLastAt: nowIso };
        try {
            if (!tid) { upd.reconcileState = 'no_tracking_id'; await d.ref.update(upd); continue; }
            const used = await db.collection(ESCROW_HOLDS).doc('pptx_' + safeKey(tid)).get();
            if (used.exists) { upd.reconcileState = 'settled'; out.alreadySettled++; await d.ref.update(upd); continue; }
            const tx = await ppVerifyTransaction(tid);
            if (tx.paid) {
                await settlePesaPalPayment(tx, 'reconcile');
                const nowUsed = await db.collection(ESCROW_HOLDS).doc('pptx_' + safeKey(tid)).get();
                upd.reconcileState = nowUsed.exists ? 'settled' : 'paid_unmatched';
                if (nowUsed.exists) out.settled++;
            } else if (tx.reason === 'pesapal_unavailable') {
                out.unavailable++;
            } else if (age > MAX_AGE) {
                upd.reconcileState = 'expired_unpaid'; out.expired++;
            } else { out.stillOpen++; }
            await d.ref.update(upd);
        } catch (e) {
            console.warn('[pesapalReconcile]', d.id, e && e.message);
            await d.ref.update({ reconcileLastAt: nowIso, reconcileLastError: String((e && e.message) || e).slice(0, 200) }).catch(() => {});
        }
    }
    await db.doc('system_jobs/pesapalReconcile').set(Object.assign({ lastRunAt: new Date(nowMs).toISOString() }, out), { merge: true }).catch(() => {});
    return out;
}
exports.pesapalReconcileSweep = onSchedule(
    { region: REGION, schedule: 'every 10 minutes', timeZone: 'Africa/Dar_es_Salaam' },
    async () => { await runPesapalReconcile(); }
);
Object.defineProperty(exports, '_pesapalReconcileForTest', { enumerable: false, value: runPesapalReconcile });

/* ============================================================
 * 7b) pesapalRegisterIpn — kusajili URL ya IPN (admin pekee)
 * ========================================================== */
exports.pesapalRegisterIpn = onCall({ region: REGION }, async (req) => {
    requireAuth(req);
    if (!isAdmin(req)) throw new HttpsError('permission-denied', 'Admin pekee anaweza kusajili IPN.');
    const d = req.data || {};
    const c = ppConfig();
    const url = String(d.url || c.ipnUrl || '');
    if (!url) throw new HttpsError('invalid-argument', 'URL ya IPN inahitajika.');

    const token = await pesapalToken().catch(e => { throw ppError('RequestToken', e); }); // [SRV-06] typed
    let raw = null;
    try {
        const r = await ppFetchJson(c.baseUrl + '/api/URLSetup/RegisterIPN', {
            method: 'POST', token, body: { url, ipn_notification_type: 'GET' }, stage: 'RegisterIPN'
        });
        raw = r.json;
    } catch (e) {
        throw ppError('RegisterIPN', e); // [SRV-06] typed (was internal)
    }
    return { ok: true, raw };
});

/* ============================================================
 * 8) platformStatsRefresh / platformStatsHourly
 * ========================================================== */
async function recomputePlatformStats() {
    const snap = await db.collection('adminRevenue').get();
    let totalRevenue = 0;
    snap.forEach(d => { totalRevenue += Number(d.data().amount || 0); });
    await db.doc('platform_stats/current').set({
        totalRevenue,
        eventCount: snap.size,
        generatedAt: new Date().toISOString()
    });
    return { totalRevenue, eventCount: snap.size };
}

exports.platformStatsRefresh = onCall({ region: REGION }, async (req) => {
    requireAuth(req);
    if (!isAdmin(req)) throw new HttpsError('permission-denied', 'Wakala/admin pekee anaweza kusasisha stats.');
    const s = await recomputePlatformStats();
    return { ok: true, totalRevenue: s.totalRevenue, eventCount: s.eventCount };
});

exports.platformStatsHourly = onSchedule(
    { region: REGION, schedule: '0 * * * *', timeZone: 'Africa/Dar_es_Salaam' },
    async () => { await recomputePlatformStats(); }
);

/* ============================================================
 * [LIVE-FIX 2026-09] SokoPay Auto-Release — CRON YA SERVER
 *    Kabla: kila kivinjari kilikuwa kinaendesha runSokoPayTimeLockChronJob
 *    kila dakika 5 (setInterval) — kwa watumiaji 5000 hii ni mzigo mkubwa
 *    wa kusoma orders/sokopay_links zote + hatari ya double-release.
 *    Sasa: Cloud Scheduler inaendesha kila dakika 5 (server-side),
 *    atomic (transaction) + idempotent (wallet_ledger). Browser huendesha
 *    njia ya legacy TU wakati CRON_VIA_SERVER == false (fallback).
 * ========================================================== */
exports.sokopayAutoRelease = onSchedule(
    { region: REGION, schedule: '*/5 * * * *', timeZone: 'Africa/Dar_es_Salaam' },
    async (evt) => { await runSokoPayAutoRelease(evt); }
);

async function runSokoPayAutoRelease(evt) {
    // [PHASE 2 P3] Saa ya majaribio: kwenye EMULATOR PEKEE scheduleTime ya tukio
    // inaweza kusogeza saa (kuiga saa 24 zimepita). Production: Date.now() daima.
    const emuNow = process.env.FIRESTORE_EMULATOR_HOST && evt && evt.scheduleTime ? Date.parse(evt.scheduleTime) : 0;
    const nowMs = emuNow > 0 ? emuNow : Date.now();
    const timeLimitMs = 24 * 60 * 60 * 1000; // saa 24 za usalama
    const out = { orders: { released: 0, skipped: 0 }, links: { released: 0, skipped: 0 } };

    /* [PHASE 1 SECURITY 2026-09] Auto-release hutoa pesa TU pale server ina
     * ushahidi huru wa malipo (escrow_holds / ledger ya wallet ya server).
     * Rekodi zilizoandikwa na kivinjari (status 'held'/'shipped', paidAt,
     * shippedAt) pekee HAZITOSHI. Muda wa saa 24 unahesabiwa pia kuanzia
     * wakati SERVER ilipothibitisha malipo — tarehe ya client (shippedAt /
     * paidAt) haiwezi kurudishwa nyuma ili kuharakisha malipo. Utoaji
     * unatumia njia ZILEZILE za escrowRelease/sokopayReleaseLink (atomic +
     * idempotent + hold moja = release moja). */
    function heldLongEnough(clientIso, ev) {
        const clientMs = clientIso ? Date.parse(clientIso) : 0;
        if (!(clientMs > 0 && (nowMs - clientMs) >= timeLimitMs)) return false;
        const verifiedMs = Date.parse((ev && ev.hold && ev.hold.verifiedAt) || '') || 0;
        return !(verifiedMs > 0 && (nowMs - verifiedMs) < timeLimitMs);
    }

    // [REPAIR 2026-10 H3] Policy-driven fallback release (see PHASE 3 header).
    // The old rule ("seller marks shipped, money moves 24h later") is removed:
    // a seller can no longer collect escrow without independent delivery proof.
    const cfg = await escrowConfig();
    out.config = cfg;
    // --- A. Orders with SERVER delivery proof, past the configured wait ---
    if (cfg.autoReleaseAfterDeliveryHours) {
        try {
            const delivered = await db.collection('orders').where('status', '==', 'delivered').limit(500).get();
            for (const snap of delivered.docs) {
                const od = snap.data() || {};
                const proofMs = Date.parse(od.deliveryProofAt || '') || 0;
                if (!proofMs || ['buyer_code', 'courier_token_c'].indexOf(String(od.deliveryProofBy || '')) === -1) { out.orders.skipped++; continue; }
                if (nowMs - proofMs < cfg.autoReleaseAfterDeliveryHours * 3600000) continue;
                if (await hasOpenDispute('order', snap.id)) { out.orders.skipped++; continue; }
                const ev = await getEscrowEvidence('order', snap.id, od, { recheckPesaPal: false });
                if (!ev.ok) { out.orders.skipped++; continue; }
                if (await orderHasActiveDelivery(snap.id, od)) { out.orders.skipped++; continue; }
                try {
                    const r = await releaseOrderEscrow(snap.id, { trigger: 'auto_release', callerUid: 'system', noCarrier: true, requireStatus: 'delivered' });
                    if (r && r.ok && !r.already) out.orders.released++; else out.orders.skipped++;
                } catch (e) { out.orders.skipped++; console.warn('sokopayAutoRelease (order ' + snap.id + '):', e && e.message); }
            }
        } catch (e) { console.error('sokopayAutoRelease (orders):', e && e.message); }
    }

    // --- B. SokoPay links: only when an admin configured linkAutoReleaseHours ---
    if (cfg.linkAutoReleaseHours) {
        const linkLimitMs = cfg.linkAutoReleaseHours * 3600000;
        try {
            const held = await db.collection('sokopay_links').where('status', '==', 'held').limit(500).get();
            for (const snap of held.docs) {
                const ld = snap.data() || {};
                const ev = await getEscrowEvidence('link', snap.id, ld, { recheckPesaPal: false });
                if (!ev.ok) { out.links.skipped++; continue; }
                const verifiedMs = Date.parse((ev.hold && ev.hold.verifiedAt) || '') || 0;
                if (!(verifiedMs > 0 && (nowMs - verifiedMs) >= linkLimitMs)) continue;
                if (await hasOpenDispute('link', snap.id)) { out.links.skipped++; continue; }
                try {
                    const r = await releaseLinkEscrow(snap.id, { trigger: 'auto_release', callerUid: 'system' });
                    if (r && r.ok && !r.already) out.links.released++; else out.links.skipped++;
                } catch (e) { out.links.skipped++; console.warn('sokopayAutoRelease (link ' + snap.id + '):', e && e.message); }
            }
        } catch (e) { console.error('sokopayAutoRelease (links):', e && e.message); }
    }
    return out;
}

/* ============================================================
 * 9) SOKOHAI AGENT ASSISTED ACCESS SYSTEM
 *    =========================================================
 *    Kanuni: Wakala ni NJIA YA KUFIKIA (access point) tu — HAWAHI
 *    kumiliki au kujifanya mwanachama. PIN/password ya mwanachama
 *    huishi SERVER pekee (hash) — wakala hawezi kuiona wala kuihifadhi.
 *
 *    memberRegister        — sajili mwanachama (bila simu) + PIN hash
 *    memberAuthenticate    — thibitisha PIN ya mwanachama (server) →
 *                            custom token + assistedSessions
 *    assistedSessionValidate — hakiki kipindi cha msaada kiko hai
 *    assistedSessionEnd    — funga kipindi + audit
 *    memberSetPin          — mwanachama abadilishe PIN yake mwenyewe
 *    agentMemberStatus     — wakala abadilishe uhusiano (ACTIVE/SUSPENDED/ENDED)
 *    agentListMembers      — orodha salama ya wanachama wa wakala
 * ============================================================ */

const ASSIST_PB2_ITERS = 12000;
const ASSIST_SESSION_MIN = Number(process.env.ASSISTED_SESSION_TIMEOUT_MINUTES || 30);
const ASSIST_MAX_PIN_ATTEMPTS = 5;
const ASSIST_LOCK_MINUTES = 30;

function assistHashPin(salt, pin) {
    return crypto.pbkdf2Sync(String(pin), String(salt), ASSIST_PB2_ITERS, 32, 'sha256').toString('hex');
}

function assistSafeEqual(a, b) {
    const ba = Buffer.from(String(a), 'utf8');
    const bb = Buffer.from(String(b), 'utf8');
    if (ba.length !== bb.length) return false;
    return crypto.timingSafeEqual(ba, bb);
}

// Wakala lazima awe APPROVED ndio atumie mfumo wa msaada.
async function requireApprovedAgent(context) {
    const auth = requireAuth(context);
    // [FIX 2026-09] Query ya field MOJA (userId) — haihitaji composite index
    // (zamani where userId+status ilipiga "internal" bila index kwenye production).
    const q = await db.collection('agents')
        .where('userId', '==', auth.uid)
        .limit(50).get();
    let approved = false;
    // [REPAIR 2026-10 B-03] Before the C1 fix anyone could write agents.status /
    // users.isApprovedAgent, so a bare 'approved' flag cannot be trusted. Only an
    // approval stamped by the server for an admin (approvedBy / agentApprovedBy,
    // written by adminApproveAgent) or the custom claim `agent` counts.
    const tk = (auth && auth.token) || {};
    if (tk.agent === true) approved = true;
    q.forEach(d => { const a = d.data() || {}; if (a.status === 'approved' && a.approvedBy) approved = true; });
    // [FIX 2026-09] Kama agents bado haionyeshi approved, angalia alama ya
    // mtumiaji (users.isApprovedAgent) — approveAgent inaweka zote mbili,
    // lakini data ya zamani inaweza kuwa imekosa moja. Usimzuie wakala
    // aliyekwisha idhinishwa na Admin kwa sababu ya alama moja kupotea.
    if (!approved) {
        try {
            const uq = await db.collection('users')
                .where('uid', '==', auth.uid)
                .limit(5).get();
            uq.forEach(d => { const u = d.data() || {}; if (u.isApprovedAgent === true && u.agentApprovedBy) approved = true; });
        } catch (e) { logBestEffort('index:2353', e); /* hiari — agents ndiyo chanzo kikuu */ }
    }
    // [REPAIR 2026-10 C1] Both signals are now admin/server-only (rules). A
    // suspended/revoked agent or a suspended account is refused.
    if (approved) {
        try {
            const ud = await userDocFor(auth.uid);
            const u = (ud && ud.data) || {};
            if (u.isSuspended === true || u.accountStatus === 'suspended'
                || ['suspended', 'revoked'].indexOf(String(u.agentStatus || '')) !== -1) approved = false;
        } catch (e) { logBestEffort('index:2363', e); /* keep decision */ }
    }
    if (!approved) throw new HttpsError('permission-denied', 'Wakala wako hajaidhinishwa kutumia Msaada wa Mwanachama. Subiri Admin akubali ombi lako.');
    return auth;
}

function validPin(pin) {
    const p = String(pin || '');
    return /^\d{4,6}$/.test(p);
}

async function assistLog(userId, agentId, action, referenceId, sessionId) {
    try {
        await db.collection('assistedActivity').add({
            userId: userId || '',
            agentId: agentId || '',
            action: String(action || ''),
            timestamp: new Date().toISOString(),
            referenceId: referenceId || '',
            sessionId: sessionId || ''
        });
    } catch (e) { logBestEffort('index:2384', e); /* audit haiwezi kuzuia operesheni kuu */ }
}

function nextMemberCode(n) { return 'SKH-' + String(n).padStart(8, '0'); }

exports.memberRegister = onCall({ region: REGION }, async (req) => {
    const auth = await requireApprovedAgent(req);
    const d = req.data || {};
    const fullName = String(d.fullName || '').trim();
    const region = String(d.region || '').trim();
    const district = String(d.district || '').trim();
    const businessType = String(d.businessType || '').trim();
    const pin = String(d.pin || '');

    if (!fullName || !region) throw new HttpsError('invalid-argument', 'Jina na Mkoa vinahitajika.');
    if (!validPin(pin)) throw new HttpsError('invalid-argument', 'PIN lazima iwe tarakimu 4 hadi 6.');

    try {
        // Namba ya mwanachama (Member ID) — unique, atomic counter.
        const counterRef = db.collection('meta').doc('member_counter');
        const seq = await db.runTransaction(async (t) => {
            const snap = await t.get(counterRef);
            const n = snap.exists ? (Number(snap.data().n) || 0) : 0;
            t.set(counterRef, { n: n + 1 }, { merge: true });
            return n + 1;
        });
        const memberCode = nextMemberCode(seq);

        // Akaunti ya Auth ya mwanachama — HAKUNA password/email: anapata kuingia
        // kwa custom token baada ya kuthibitisha PIN yake mwenyewe (server).
        // [FIX 2026-09] HATUUITI admin.auth().createUser() wakati wa USAJILI
        // tena. createCustomToken(uid) kwenye memberAuthenticate inaunda akaunti
        // ya Auth LAZIMA wakati wa kuingia (Firebase huunda user kiotomatiki).
        // Hii iliondoa hitilafu "internal" (Auth API ikishindikana / uid
        // ikijirudia / permission) iliyokuwa ikizuia usajili wa mwanachama.
        const uid = 'skhm_' + crypto.randomBytes(16).toString('hex');

        const salt = crypto.randomBytes(16).toString('hex');
        const pinHash = assistHashPin(salt, pin);

        const now = new Date().toISOString();

        await db.collection('users').doc(uid).set({
            uid,
            fullName,
            memberId: memberCode,
            region,
            district,
            businessType,
            hasPhone: false,
            hasPin: true,
            isOfflineUser: true,
            createdByAgentId: auth.uid,
            photoURL: 'https://ui-avatars.com/api/?name=' + encodeURIComponent(fullName) + '&background=f1f5f9&color=64748b',
            walletBalance: 0,
            createdAt: now
        });

        // SIRI ya mwanachama: hash tu (browser/wakala HAIWEZI kuisoma — rules).
        await db.collection('memberSecrets').doc(uid).set({
            uid,
            pinSalt: salt,
            pinHash,
            pinAttempts: 0,
            lockedUntil: null,
            updatedAt: now
        });

        await db.collection('agentMembers').add({
            agentId: auth.uid,
            memberId: uid,
            memberCode,
            status: 'ACTIVE',
            createdAt: now,
            lastAssistedAt: null
        });

        await assistLog(uid, auth.uid, 'MEMBER_REGISTERED', memberCode, '');

        // Kamisheni ya wakala (hiari) — inabaki server-authoritative.
        return { ok: true, memberId: memberCode, uid };
    } catch (e) {
        // [FIX 2026-09] Hakuna "internal" tupu — kila hitilafu inarudi na ujumbe wazi.
        if (e && e.code && typeof e.code === 'string' && /^(invalid-argument|permission-denied|unauthenticated|not-found|already-exists|failed-precondition|out-of-range|aborted|internal|data-loss|resource-exhausted|cancelled|deadline-exceeded|unknown)$/.test(e.code) && e.message) {
            throw e; // tayari HttpsError yenye ujumbe wazi
        }
        // [SRV-10] the shared wrapper logs it with a request id and returns a typed code (raw text is not sent to the browser)
        throw e;
    }
});

/* [SRV-07] IAM signBlob / custom-token signing failures (code or message forms used by firebase-admin). */
function isSigningPermissionError(e) {
    const code = String((e && (e.code || (e.errorInfo && e.errorInfo.code))) || '');
    const msg = String((e && e.message) || '');
    return /insufficient-permission|invalid-credential/.test(code) || /signBlob|iam\.serviceAccounts|Service Account Token Creator|serviceAccountTokenCreator|Permission .*denied.*service account/i.test(msg);
}
Object.defineProperty(exports, '_isSigningPermissionErrorForTest', { enumerable: false, value: isSigningPermissionError });
exports.memberAuthenticate = onCall({ region: REGION }, async (req) => {
    const auth = await requireApprovedAgent(req);
    const d = req.data || {};
    const memberCode = String(d.memberId || '').trim().toUpperCase();
    const pin = String(d.pin || '');

    if (!memberCode) throw new HttpsError('invalid-argument', 'Weka Member ID ya mwanachama.');
    if (!validPin(pin)) throw new HttpsError('invalid-argument', 'PIN lazima iwe tarakimu 4 hadi 6.');

    const uq = await db.collection('users').where('memberId', '==', memberCode).limit(1).get();
    if (uq.empty) throw new HttpsError('not-found', 'Mwanachama mwenye ID hiyo hajapatikana.');
    const uDoc = uq.docs[0];
    const uid = uDoc.id;

    // Uhusiano ACTIVE kati ya wakala na mwanachama unahitajika (no impersonation).
    // [FIX 2026-09] Query ya field MOJA (memberId) + uchujaji kwenye memory —
    // haihitaji composite index (hapo awali ilirusha "internal" kwenye production).
    const relq = await db.collection('agentMembers')
        .where('memberId', '==', uid)
        .limit(20).get();
    let relOk = false;
    relq.forEach(d => { const r = d.data(); if (r.agentId === auth.uid && r.status === 'ACTIVE') relOk = true; });
    if (!relOk) {
        throw new HttpsError('permission-denied', 'Huna uhusiano wa kumhudumia mwanachama huyu.');
    }

    const secSnap = await db.collection('memberSecrets').doc(uid).get();
    if (!secSnap.exists) throw new HttpsError('not-found', 'Mwanachama hana PIN iliyosajiliwa.');

    const sec = secSnap.data();
    if (sec.lockedUntil && Date.parse(sec.lockedUntil) > Date.now()) {
        throw new HttpsError('failed-precondition', 'Akaunti imefungiwa kwa muda. Jaribu tena baadaye.');
    }

    const hash = assistHashPin(sec.pinSalt, pin);
    if (!assistSafeEqual(hash, sec.pinHash)) {
        const attempts = (Number(sec.pinAttempts) || 0) + 1;
        const lockedUntil = attempts >= ASSIST_MAX_PIN_ATTEMPTS
            ? new Date(Date.now() + ASSIST_LOCK_MINUTES * 60000).toISOString() : null;
        await db.collection('memberSecrets').doc(uid).set({
            pinAttempts: lockedUntil ? 0 : attempts,
            lockedUntil,
            updatedAt: new Date().toISOString()
        }, { merge: true });
        await assistLog(uid, auth.uid, 'AUTH_FAILED', memberCode, '');
        throw new HttpsError('invalid-argument', 'PIN si sahihi.');
    }

    // PIN sahihi → reset attempts + fungua kipindi cha msaada.
    await db.collection('memberSecrets').doc(uid).set({ pinAttempts: 0, lockedUntil: null }, { merge: true });

    const startedAt = Date.now();
    const expiresAt = new Date(startedAt + ASSIST_SESSION_MIN * 60000).toISOString();
    const sessionRef = await db.collection('assistedSessions').add({
        sessionType: 'ASSISTED_USER',
        userId: uid,
        agentId: auth.uid,
        startedAt: new Date(startedAt).toISOString(),
        lastActiveAt: new Date(startedAt).toISOString(),
        expiresAt,
        active: true,
        permissions: ['marketplace', 'buy', 'sell', 'chat', 'orders', 'profile', 'transport']
    });
    const sessionId = sessionRef.id;

    // [FIX 2026-09] Field moja (memberId) + uchujaji kwenye memory (hakuna composite index).
    let relDocId = null;
    const lr = await db.collection('agentMembers').where('memberId', '==', uid).limit(20).get();
    lr.forEach(r => { if (r.data().agentId === auth.uid) relDocId = r.id; });
    if (relDocId) await db.collection('agentMembers').doc(relDocId).update({ lastAssistedAt: new Date().toISOString() });

    await assistLog(uid, auth.uid, 'AUTH_SUCCESS', memberCode, sessionId);

    try {
        const customToken = await admin.auth().createCustomToken(uid, { assisted: true });
        return { ok: true, customToken, sessionId, memberId: memberCode, uid, expiresAt };
    } catch (e) {
        // [SRV-07 2026-11-20] createCustomToken signs through IAM signBlob in Cloud Functions. Without the
        // "Service Account Token Creator" role on the runtime service account it fails: say so (typed), and
        // close the session that was just opened so no active session exists without a token.
        await sessionRef.update({ active: false, endedAt: new Date().toISOString(), endReason: 'TOKEN_FAILED' }).catch(() => {});
        if (isSigningPermissionError(e)) {
            const err = new HttpsError('failed-precondition', 'SIGNING_NOT_CONFIGURED: server haina ruhusa ya kusaini kikao (IAM: Service Account Token Creator). Msimamizi arekebishe, kisha jaribu tena.');
            err.upstream = { service: 'iam.signBlob', status: null };
            throw err;
        }
        throw e;
    }
});

exports.assistedSessionValidate = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const d = req.data || {};
    const sessionId = String(d.sessionId || '');
    if (!sessionId) throw new HttpsError('invalid-argument', 'sessionId inahitajika.');

    const snap = await db.collection('assistedSessions').doc(sessionId).get();
    if (!snap.exists) throw new HttpsError('not-found', 'Kipindi hakipo.');
    const s = snap.data();
    if (s.userId !== auth.uid) throw new HttpsError('permission-denied', 'Kipindi sio chako.');
    if (s.active !== true) throw new HttpsError('failed-precondition', 'Kipindi kimefungwa.');
    if (Date.parse(s.expiresAt) <= Date.now()) {
        await db.collection('assistedSessions').doc(sessionId).update({ active: false });
        throw new HttpsError('failed-precondition', 'Kipindi kimeisha muda — ingia tena.');
    }
    await db.collection('assistedSessions').doc(sessionId).update({ lastActiveAt: new Date().toISOString() });
    return { ok: true, expiresAt: s.expiresAt };
});

exports.assistedSessionEnd = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const d = req.data || {};
    const sessionId = String(d.sessionId || '');
    if (!sessionId) throw new HttpsError('invalid-argument', 'sessionId inahitajika.');

    const snap = await db.collection('assistedSessions').doc(sessionId).get();
    if (!snap.exists) return { ok: true };
    const s = snap.data();
    if (s.userId !== auth.uid && s.agentId !== auth.uid) {
        throw new HttpsError('permission-denied', 'Hauwezi kufunga kipindi hiki.');
    }
    await db.collection('assistedSessions').doc(sessionId).update({
        active: false,
        endedAt: new Date().toISOString(),
        endedBy: auth.uid
    });
    await assistLog(s.userId, s.agentId, 'SESSION_ENDED', '', sessionId);
    return { ok: true };
});

exports.memberSetPin = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const d = req.data || {};
    const newPin = String(d.newPin || '');
    const oldPin = String(d.oldPin || '');
    if (!validPin(newPin)) throw new HttpsError('invalid-argument', 'PIN mpya lazima iwe tarakimu 4 hadi 6.');

    const uid = auth.uid;
    const secSnap = await db.collection('memberSecrets').doc(uid).get();
    if (!secSnap.exists) throw new HttpsError('not-found', 'Huna PIN iliyosajiliwa.');

    const sec = secSnap.data();
    if (sec.pinHash) {
        // Kubadilisha PIN kunahitaji PIN ya sasa (mwanachama mwenyewe).
        if (!validPin(oldPin) || !assistSafeEqual(assistHashPin(sec.pinSalt, oldPin), sec.pinHash)) {
            throw new HttpsError('invalid-argument', 'PIN ya sasa si sahihi.');
        }
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const pinHash = assistHashPin(salt, newPin);
    await db.collection('memberSecrets').doc(uid).set({
        uid, pinSalt: salt, pinHash, pinAttempts: 0, lockedUntil: null, updatedAt: new Date().toISOString()
    }, { merge: true });
    await assistLog(uid, uid, 'PIN_CHANGED', '', '');
    return { ok: true };
});

exports.agentMemberStatus = onCall({ region: REGION }, async (req) => {
    const auth = await requireApprovedAgent(req);
    const d = req.data || {};
    const memberId = String(d.memberId || '').trim();
    const status = String(d.status || '').toUpperCase();
    if (!['ACTIVE', 'SUSPENDED', 'ENDED'].includes(status)) {
        throw new HttpsError('invalid-argument', 'Status si sahihi.');
    }
    // [FIX 2026-09] Field moja (memberId) + uchujaji kwenye memory (hakuna composite index).
    const relq = await db.collection('agentMembers')
        .where('memberId', '==', memberId)
        .limit(20).get();
    let relDoc = null;
    relq.forEach(r => { if (r.data().agentId === auth.uid) relDoc = r; });
    if (!relDoc) throw new HttpsError('not-found', 'Uhusiano haupo.');
    await db.collection('agentMembers').doc(relDoc.id).update({ status });
    await assistLog(memberId, auth.uid, 'RELATIONSHIP_' + status, '', '');
    return { ok: true };
});

exports.agentListMembers = onCall({ region: REGION }, async (req) => {
    const auth = await requireApprovedAgent(req);
    const d = req.data || {};
    const pageSize = Math.min(50, Math.max(1, Number(d.pageSize) || 20));
    const startAfterId = d.startAfterId || null;

    // [FIX 2026-09] Query ya field MOJA (agentId) bila orderBy — hakuna composite index.
    // Tunapanga kwenye memory (createdAt desc) na kugawa kurasa hapa hapa.
    const snap = await db.collection('agentMembers')
        .where('agentId', '==', auth.uid)
        .limit(200).get();
    const docs = [];
    snap.forEach(docSnap => docs.push(docSnap));
    docs.sort((a, b) => {
        const ta = Date.parse(a.data().createdAt) || 0;
        const tb = Date.parse(b.data().createdAt) || 0;
        return tb - ta;
    });
    let startIdx = 0;
    if (startAfterId) {
        const i = docs.findIndex(x => x.id === startAfterId);
        if (i !== -1) startIdx = i + 1;
    }
    const page = docs.slice(startIdx, startIdx + pageSize);
    const members = [];
    for (const docSnap of page) {
        const r = docSnap.data();
        const us = await db.collection('users').doc(r.memberId).get();
        const u = us.exists ? us.data() : {};
        members.push({
            agentMemberDocId: docSnap.id,
            memberId: r.memberId,
            memberCode: r.memberCode || u.memberId || '',
            fullName: u.fullName || '',
            region: u.region || '',
            district: u.district || '',
            businessType: u.businessType || '',
            hasPhone: !!u.hasPhone,
            status: r.status,
            createdAt: r.createdAt || null,
            lastAssistedAt: r.lastAssistedAt || null
        });
    }
    return { ok: true, members, hasMore: startIdx + pageSize < docs.length, lastDocId: page.length ? page[page.length - 1].id : null };
});

/* ============================================================
 * CHAIN OF CUSTODY — Uwasilishaji Salama wa Mzigo (2026-09)
 * ------------------------------------------------------------
 * deliveryGenerateToken   — token SALAMA (crypto) baada ya dereva
 *                           kukubali; PK (pickup) au TR (handover).
 * deliveryConfirmCustody  — uthibitisho wa makabidhiano/upokeaji
 *                           (seller | handover_from | transporter)
 *                           wenye validation KAMILI SERVER-SIDE
 *                           (umiliki, hatua, token single-use, muda
 *                           wa kuisha, dereva sahihi, pandembili).
 *
 * KANUNI: "ACCEPTED ≠ PICKED UP". Browser HAITHIBITISHI custody —
 * server ndiyo mamlaka. Arifa zinatumia collection ILIYOPO ya
 * `notifications` (hakuna mfumo mpya). Malipo yanabaki kwa engine
 * iliyopo (walletAdjust/escrowRelease) — hakuna mechanism mpya.
 * ========================================================== */
function custodyToken(prefix) {
    return (prefix || 'PK-') + crypto.randomBytes(prefix === 'PK-' || prefix === 'TR-' ? 12 : 4).toString('hex').toUpperCase();
}

// Rejea ya token isiyo ya siri (kamwe usihifadhi token kamili kwenye handover record).
function custodyMaskToken(t) {
    t = String(t || '');
    if (!t) return '';
    return t.slice(0, 3) + '\u2022\u2022\u2022\u2022' + t.slice(-2);
}

async function custodyGetRide(rideId) {
    if (!rideId) throw new HttpsError('invalid-argument', 'rideId inahitajika.');
    if (rideId.indexOf('/') !== -1 || rideId.length > 200) throw new HttpsError('invalid-argument', 'INVALID_ID: rideId si sahihi.');   // [C-09]
    const ref = db.doc('ride_requests/' + rideId);
    const snap = await ref.get();
    if (!snap.exists) throw new HttpsError('not-found', 'Safari haipatikani.');
    return { ref, data: snap.data() };
}

// [REMEDIATION 2026-11 R1] Customer contact lives in ride_requests/{id}/private/contact.
async function custodyContact(rideId) {
    try { const s = await db.doc('ride_requests/' + rideId + '/private/contact').get(); return s.exists ? (s.data() || {}) : {}; }
    catch (_) { return {}; }
}

function custodyExpired(rd) {
    const exp = rd && (rd.pickupTokenExpiresAt || rd.handoverTokenExpiresAt);
    if (!exp) return false;
    return Date.parse(exp) < Date.now();
}

function custodyEvent(deliveryId, event, auth, extra) {
    return db.collection('delivery_events').add(Object.assign({
        deliveryId, event,
        actorId: auth.uid,
        timestamp: new Date().toISOString()
    }, extra || {}));
}

async function custodyNotify(userId, title, body) {
    if (!userId) return;
    try {
        await db.collection('notifications').add({
            userId, title, body,
            createdAt: new Date().toISOString(), read: false, type: 'delivery'
        });
    } catch (e) { logBestEffort('index:2768', e); /* notifications si muhimu ku-crash */ }
}

// Weka leg ya mwisho ya custodyLegs kuwa completed (kwa handover).
async function custodyCompleteLeg(rideId, parcelCondition, evidence) {
    try {
        const snap = await db.doc('ride_requests/' + rideId).get();
        const rd = snap.data() || {};
        const legs = Array.isArray(rd.custodyLegs) ? rd.custodyLegs.slice() : [];
        if (!legs.length) return;
        const last = legs[legs.length - 1];
        if (last && last.status === 'pending') {
            legs[legs.length - 1] = Object.assign({}, last, {
                status: 'completed',
                completedAt: new Date().toISOString(),
                parcelCondition: parcelCondition || last.parcelCondition || null,
                evidence: evidence || ''
            });
            await db.doc('ride_requests/' + rideId).update({ custodyLegs: legs });
        }
    } catch (e) { logBestEffort('index:2788', e); /* hiari */ }
}

/* ============================================================
 * [CUSTODY PHASE B 2026-09] Token salama: hash + private delivery_tokens.
 * Token HALISI haihifadhiwi kwenye ride_requests (inayosomeka na wote) —
 * inaishi kwenye collection PRIVATE `delivery_tokens` inayosomeka na
 * wahusika pekee. ride doc hubeba hash + rejea (masked) tu.
 * ========================================================== */
function custodyHash(s) {
    return crypto.createHash('sha256').update(String(s || '')).digest('hex');
}

// Rejea ya token isiyo ya siri (kamwe usihifadhi token kamili kwenye ride doc).
function custodyMaskToken(t) {
    t = String(t || '');
    if (!t) return '';
    return t.slice(0, 3) + '••••••' + t.slice(-2);
}

/* [R16] Who hands the parcel to the transporter (and so may hold the Pickup Token):
 * for a product/service ORDER ride it is the order's seller, never the buyer (the buyer
 * knowing PK could have a third party collect the goods and then dispute non-delivery).
 * Same rule as deliveryConfirmCustody role 'seller' (handoverOwner). `t` = transaction or DIRECT_READ. */
const DIRECT_READ = { get: (ref) => ref.get() };
async function pickupSenderUid(t, rd) {
    let owner = String((rd && rd.customerId) || '');
    if (rd && rd.orderId) {
        if (String(rd.orderId).includes('/')) throw new HttpsError('failed-precondition', 'Kiungo cha oda si sahihi.');
        const os = await t.get(db.doc('orders/' + rd.orderId));
        if (!os.exists) throw new HttpsError('failed-precondition', 'Oda iliyounganishwa haipatikani.');
        const od = os.data() || {};
        if (!rd.customerId || ![od.buyerId, od.sellerId].filter(Boolean).includes(rd.customerId)) throw new HttpsError('failed-precondition', 'Oda haihusiani na mwombaji wa safari.');
        if ((od.commerceType || 'product') !== 'transport') {
            if (!od.sellerId) throw new HttpsError('failed-precondition', 'Muuzaji wa oda hajulikani.');
            owner = String(od.sellerId);
        }
    }
    return owner;
}
async function custodySetToken(rideId, kind, token, participants, opts) {
    opts = opts || {};
    const now = new Date().toISOString();
    let ride = {};
    try {
        const rs = await db.doc('ride_requests/' + rideId).get();
        ride = rs.exists ? (rs.data() || {}) : {};
    } catch (e) { throw e; /* [SRV-10] was swallowed: a token must not be written from an unread ride (typed by the wrapper) */ }
    const tokenId = rideId + '_' + kind + (opts.legId ? '_' + String(opts.legId) : '');
    await db.collection('delivery_tokens').doc(tokenId).set({
        tokenId: tokenId,
        rideId: rideId,
        shipmentId: opts.shipmentId || ride.shipmentId || (ride.cargoManifest && ride.cargoManifest.shipmentId) || null,
        orderId: opts.orderId || ride.orderId || null,
        kind: kind,
        tokenType: kind === 'pickup' ? 'PICKUP_TOKEN' : (kind === 'handover' ? 'TRANSFER_TOKEN' : 'DELIVERY_TOKEN'),
        stage: kind === 'pickup' ? 'pickup' : (kind === 'handover' ? 'transfer' : 'delivery'),
        legId: opts.legId || null,
        token: token,
        participants: participants || [],
        issuerUid: opts.issuerUid || null,
        issuerRole: opts.issuerRole || null,
        intendedActorUid: opts.intendedActorUid || null,
        intendedActorRole: opts.intendedActorRole || null,
        fromPartyUid: opts.fromPartyUid || null,
        fromPartyRole: opts.fromPartyRole || null,
        toPartyUid: opts.toPartyUid || null,
        toPartyRole: opts.toPartyRole || null,
        createdAt: now,
        issuedAt: now,
        presentedAt: null,
        verifiedAt: null,
        consumedAt: null,
        expiresAt: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
        status: 'issued',
        attemptCount: 0
    }, { merge: true });
    return tokenId;
}

async function custodyGetToken(rideId, kind) {
    try {
        const s = await db.doc('delivery_tokens/' + rideId + '_' + kind).get();
        return (s.exists && s.data().token) ? s.data().token : null;
    } catch (e) { return null; }
}

async function custodyMarkTokenStatus(rideId, kind, status) {
    try {
        const patch = { status: status };
        const now = new Date().toISOString();
        if (status === 'presented') patch.presentedAt = now;
        if (status === 'verified') patch.verifiedAt = now;
        if (status === 'used' || status === 'consumed') patch.consumedAt = now;
        if (status === 'expired') patch.expiredAt = now;
        if (status === 'revoked') patch.revokedAt = now;
        await db.doc('delivery_tokens/' + rideId + '_' + kind).update(patch);
    } catch (e) { logBestEffort('index:2885', e); /* hiari */ }
}

// Uthibitisho wa token: hash ya sasa (PHASE B) au plaintext ya zamani (legacy).
function custodyTokenOk(rd, kind, token) {
    const key = kind === 'handover' ? 'handoverToken' : (kind === 'transfer' ? 'transferCode' : 'pickupToken');
    const hash = rd[key + 'Hash'] || null;
    const legacy = rd[key] || null;
    if (hash) return custodyHash(token) === hash;
    if (legacy) return token === String(legacy).toUpperCase();
    return false;
}

// [PHASE B] Rate-limit ya majaribio ya token (server-side, 15-dakika dirisha).
const CUSTODY_MAX_ATTEMPTS = 6;
const CUSTODY_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
async function custodyAttemptsExceeded(rideId, role) {
    try {
        const snap = await db.collection('custody_attempts').doc(rideId + '_' + role).get();
        if (!snap.exists) return false;
        const d = snap.data() || {};
        if (Date.now() - Number(d.windowStart || 0) > CUSTODY_ATTEMPT_WINDOW_MS) return false;
        return Number(d.count || 0) >= CUSTODY_MAX_ATTEMPTS;
    } catch (e) { return false; }
}
async function custodyAttemptFail(rideId, role) {
    try {
        const ref = db.collection('custody_attempts').doc(rideId + '_' + role);
        const snap = await ref.get();
        const now = Date.now();
        const fresh = !snap.exists || (now - Number((snap.data() || {}).windowStart || 0) > CUSTODY_ATTEMPT_WINDOW_MS);
        await ref.set({
            count: fresh ? 1 : (Number((snap.data() || {}).count || 0) + 1),
            windowStart: fresh ? now : Number((snap.data() || {}).windowStart || now),
            lastAt: new Date().toISOString()
        });
    } catch (e) { logBestEffort('index:2921', e); /* hiari */ }
}
async function custodyAttemptClear(rideId, role) {
    try { await db.collection('custody_attempts').doc(rideId + '_' + role).delete(); } catch (e) { logBestEffort('index:2924', e); /* hiari */ }
}

/* [CUSTODY 2026-09] Kukubali kazi (accept) ni ya SERVER — browser haiwezi
 * kujipanga mwenyewe kama dereva. Hii inaweka accepted + driverId + inazalisha
 * token ya kuchukua (PK) + inaandika TRANSPORTER_ACCEPTED/PICKUP_TOKEN_GENERATED
 * + inaarifu muuzaji. KANUNI: "ACCEPTED ≠ PICKED UP". */
// [PHASE 2 P6] Hali za safari zinazoweza kukubaliwa (zinazotumiwa na waundaji
// waliopo: routing/43-delivery-choice/08-app-state = 'searching';
// 57-checkout-bridge/16-pos = 'pending_acceptance' yenye driverId aliyechaguliwa).
const RIDE_OPEN_STATES = ['searching', 'pending_acceptance'];

/* [REMEDIATION 2026-11 R2] Who may take a delivery job.
 *  - The account must exist and must not be suspended.
 *  - Open marketplace jobs: only an APPROVED agent (users.isApprovedAgent with
 *    the admin stamp agentApprovedBy written by adminApproveAgent).
 *  - Direct bookings (customer already named this driver in driverId /
 *    preferredDriverId): the named driver may accept without agent approval,
 *    but still must be an active (not suspended) account.
 * Pure function so it is unit-tested without Firebase. */
function transporterAccountProblem(u, opts) {
    opts = opts || {};
    if (!u) return 'not_registered';
    if (u.suspended === true || u.isSuspended === true || u.accountStatus === 'suspended'
        || u.accountStatus === 'banned' || u.agentStatus === 'suspended') return 'suspended';
    if (opts.directBooking) return null;
    if (u.isApprovedAgent !== true || !String(u.agentApprovedBy || '')) return 'not_approved_agent';
    return null;
}
const TRANSPORTER_PROBLEM_MSG = {
    not_registered: 'Akaunti yako haijasajiliwa kikamilifu. Kamilisha usajili kwanza.',
    suspended: 'Akaunti yako imesimamishwa; huwezi kukubali kazi za usafiri.',
    not_approved_agent: 'Ni wakala/msafirishaji aliyeidhinishwa na SokoHai pekee anayeweza kukubali kazi hii.'
};
exports._transporterAccountProblem = transporterAccountProblem;
// Hali baada ya kukubali lakini kabla ya pickup (kukubali tena = idempotent).
const RIDE_ACCEPTED_PREPICKUP = ['accepted', 'pickup_pending', 'awaiting_pickup'];

exports.deliveryAccept = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const rideId = String(data.rideId || '');
    if (!rideId || rideId.indexOf('/') !== -1) throw new HttpsError('invalid-argument', 'rideId inahitajika.');
    const ref = db.doc('ride_requests/' + rideId);
    const now = new Date().toISOString();

    /* [PHASE 2 P6] ATOMIC (transaction): madereva wawili hawawezi kukubali wote;
     * safari iliyo kwenye custody/imekamilika/imeghairiwa haiwezi kutekwa wala
     * kurudishwa nyuma; mteja hawezi kujifanya dereva; nauli inagandishwa
     * (agreedFare) — malipo ya carrier yanatumia agreedFare PEKEE. */
    let out = null, rd = null, pickupSender = null;
    await db.runTransaction(async (t) => {
        out = null;
        const snap = await t.get(ref);
        if (!snap.exists) throw new HttpsError('not-found', 'Safari haipatikani.');
        rd = snap.data() || {};
        const st = String(rd.status || '');
        // [R2] caller authorisation is read INSIDE the transaction (users/{uid}).
        const uSnap = await t.get(db.doc('users/' + auth.uid));
        const me = uSnap.exists ? (uSnap.data() || {}) : null;
        const direct = (rd.driverId === auth.uid) || (rd.preferredDriverId === auth.uid);
        const problem = transporterAccountProblem(me, { directBooking: direct });
        if (problem) throw new HttpsError('permission-denied', TRANSPORTER_PROBLEM_MSG[problem]);
        if (rd.customerId && rd.customerId === auth.uid) {
            throw new HttpsError('permission-denied', 'Mteja hawezi kukubali safari yake mwenyewe kama dereva.');
        }
        if (rd.driverId === auth.uid && rd.acceptedAt && RIDE_ACCEPTED_PREPICKUP.concat(['seller_confirmed_handover']).indexOf(st) !== -1) {
            const tkSnap = await t.get(db.doc('delivery_tokens/' + rideId + '_pickup'));
            const tk = tkSnap.exists ? tkSnap.data() : null;
            if (!tk || tk.status !== 'pending' || !(tk.participants || []).includes(auth.uid) || rd.pickupTokenStatus !== 'pending' || custodyExpired(rd) || !custodyTokenOk(rd, 'pickup', tk.token)) throw new HttpsError('failed-precondition', 'Token hai ya assignment haipatikani; wasiliana na msaada.');
            out = { already: true, token: tk.token }; return;
        }
        if (RIDE_OPEN_STATES.indexOf(st) === -1) {
            throw new HttpsError('failed-precondition', 'Safari hii haiko wazi kukubaliwa (status: ' + (st || 'haijulikani') + ').');
        }
        if (rd.driverId && rd.driverId !== auth.uid) {
            throw new HttpsError('failed-precondition', 'Safari tayari imekabidhiwa kwa dereva mwingine.');
        }
        if (rd.assignmentStatus === 'assigned' && rd.assignedAgentId && rd.assignedAgentId !== auth.uid) {
            throw new HttpsError('failed-precondition', 'Ombi tayari limegawiwa kwa msafirishaji mwingine.');
        }
        const sender = await pickupSenderUid(t, rd); // [R16] read before any write
        if (sender === auth.uid) throw new HttpsError('permission-denied', 'Mwenye mzigo hawezi kujikabidhi kama msafirishaji.');
        pickupSender = sender;
        const pk = custodyToken('PK-');
        t.set(db.collection('delivery_tokens').doc(rideId + '_pickup'), {
            rideId: rideId, kind: 'pickup', token: pk,
            participants: [sender, auth.uid].filter(Boolean),
            createdAt: now, expiresAt: new Date(Date.now() + 72 * 3600 * 1000).toISOString(), status: 'pending'
        });
        t.update(ref, {
            status: 'accepted',
            ...(sender && sender !== rd.customerId ? { sellerId: sender } : {}),
            driverId: auth.uid,
            // [R2] identity comes from the caller's own account, not the request body.
            driverName: String(me.displayName || me.name || me.fullName || rd.driverName || 'Dereva').slice(0, 80),
            driverPhone: String(me.phone || me.phoneNumber || '').slice(0, 30),
            driverVehicleReg: String(me.vehicleReg || me.plateNumber || data.driverVehicleReg || '').slice(0, 20),
            acceptedAt: now,
            agreedFare: Math.max(0, Number(rd.fare || 0) || Number(rd.price || 0) || 0),
            pickupTokenHash: custodyHash(pk),
            pickupTokenRef: custodyMaskToken(pk),
            pickupTokenStatus: 'pending',
            pickupTokenCreatedAt: now,
            pickupTokenExpiresAt: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
            custodyStage: 'pickup'
        });
        out = { token: pk };
    });
    if (out && out.already) {
        return { ok: true, already: true, token: out.token, status: rd.status, driverId: auth.uid };
    }
    // Transaction has committed; a notification or audit outage must not report a false failed acceptance.
    await Promise.allSettled([
        custodyEvent(rideId, 'TRANSPORTER_ACCEPTED', auth, { actorRole: 'transporter' }),
        custodyEvent(rideId, 'PICKUP_TOKEN_GENERATED', auth, {}),
        custodyNotify(pickupSender, 'Usafiri umekubaliwa — Pickup Token',
            'Msafirishaji amekubali. Fungua Token Box au maelezo ya usafiri kuona token ya kuchukua mzigo.')
    ]);
    return { ok: true, token: out.token, status: 'accepted', driverId: auth.uid };
});

/* ============================================================
 * [REQUEST ROUTING 2026-09] Kukubali OFA ya routing (Agent Request
 * Inbox). Tofauti na deliveryAccept (marketplace ya jumla), hapa
 * msafirishaji amechambuliwa na Routing Engine na kupokea ofa binafsi
 * (delivery_offers). Accept ni ya SERVER na ni ya atomiki: ofa lazima
 * iwe yake, iwe 'offered' na bado iwe ndani ya muda; ofa zingine
 * zote za safari hughairiwa, safari hugawiwa kwake, na Pickup Token
 * (PK) inatengenezwa mara moja (tena, helpers za custody zilizopo).
 * ========================================================== */
exports.deliveryOfferAccept = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const offerId = String(data.offerId || '');
    if (!offerId) throw new HttpsError('invalid-argument', 'offerId inahitajika.');
    const offerRef = db.collection('delivery_offers').doc(offerId);
    const now = new Date().toISOString();
    let pk = null;
    let rideId = null;
    let customerId = null;
    let orderId = null;
    let agentName = '';
    let pickupSender = null, already = false;

    await db.runTransaction(async (t) => {
        pk = null; already = false;
        const ofSnap = await t.get(offerRef);
        if (!ofSnap.exists) throw new HttpsError('not-found', 'Ofa haipatikani.');
        const offer = ofSnap.data();
        if (offer.agentId !== auth.uid) throw new HttpsError('permission-denied', 'Si ofa yako.');
        // [R2] a server-routed offer still requires an active (not suspended) account.
        const uSnapO = await t.get(db.doc('users/' + auth.uid));
        const offerUser = uSnapO.exists ? (uSnapO.data() || {}) : null;
        const problemO = transporterAccountProblem(offerUser, { directBooking: true });
        if (problemO) throw new HttpsError('permission-denied', TRANSPORTER_PROBLEM_MSG[problemO]);
        if (offer.status !== 'offered' && offer.status !== 'accepted') throw new HttpsError('failed-precondition', 'Ofa hii si hai tena.');
        if (offer.status === 'offered' && offer.expiresAt && Date.parse(offer.expiresAt) <= Date.now()) {
            throw new HttpsError('failed-precondition', 'Muda wa ofa umeisha; ombi limehamishiwa kwa mwingine.');
        }
        rideId = offer.rideId;
        customerId = offer.customerId;
        orderId = offer.orderId;
        agentName = String(offerUser.displayName || offerUser.name || offerUser.fullName || offer.agentName || auth.uid).slice(0, 80);
        const rideRef = db.doc('ride_requests/' + rideId);
        const rideSnap = await t.get(rideRef);
        if (!rideSnap.exists) throw new HttpsError('not-found', 'Safari haipatikani.');
        const rd = rideSnap.data();
        pickupSender = await pickupSenderUid(t, rd); // [R16]
        if (pickupSender === auth.uid) throw new HttpsError('permission-denied', 'Mwenye mzigo hawezi kujikabidhi kama msafirishaji.');
        if (offer.status === 'accepted') {
            if (rd.driverId !== auth.uid || !rd.acceptedAt || !['accepted','awaiting_pickup','pickup_pending','seller_confirmed_handover'].includes(String(rd.status || '')) || rd.pickupTokenStatus !== 'pending' || custodyExpired(rd)) {
                throw new HttpsError('failed-precondition', 'Assignment hii haipo hai tena.');
            }
            const tokenSnap = await t.get(db.doc('delivery_tokens/' + rideId + '_pickup'));
            const td = tokenSnap.exists ? tokenSnap.data() : null;
            if (!td || td.status !== 'pending' || !td.token || !(td.participants || []).includes(auth.uid) || !custodyTokenOk(rd, 'pickup', td.token)) {
                throw new HttpsError('failed-precondition', 'Token ya assignment haipatikani; wasiliana na msaada.');
            }
            pk = td.token; already = true; return;
        }
        if (rd.assignmentStatus === 'assigned' || (rd.driverId && rd.driverId !== auth.uid)) {
            throw new HttpsError('failed-precondition', 'Ombi tayari limegawiwa kwa msafirishaji mwingine.');
        }
        // [PHASE 2 P6] mteja hawezi kuwa msafirishaji wa safari yake; safari lazima iwe wazi.
        if (rd.customerId && rd.customerId === auth.uid) {
            throw new HttpsError('permission-denied', 'Mteja hawezi kukubali safari yake mwenyewe kama msafirishaji.');
        }
        if (RIDE_OPEN_STATES.indexOf(String(rd.status || '')) === -1) {
            throw new HttpsError('failed-precondition', 'Safari hii haiko wazi kukubaliwa (status: ' + (rd.status || 'haijulikani') + ').');
        }

        // Chota ofa zote za safari na utumie state machine ya routing.
        const linkedOrderRef = orderId && orderId === rd.orderId && !String(orderId).includes('/') ? db.doc('orders/' + orderId) : null;
        const linkedOrderSnap = linkedOrderRef ? await t.get(linkedOrderRef) : null;
        const qSnap = await t.get(db.collection('delivery_offers').where('rideId', '==', rideId));
        const offers = [];
        qSnap.forEach(d => offers.push(Object.assign({ id: d.id }, d.data())));
        const routingLogic = require('./routing-logic');
        let tr;
        try {
            tr = routingLogic.transitionOffers(offers, {
                type: 'accept', offerId: offerId, agentId: auth.uid
            });
        } catch (e2) {
            const m = String((e2 && e2.message) || e2);
            if (m === 'not_your_offer') throw new HttpsError('permission-denied', 'Si ofa yako.');
            if (m === 'offer_not_active') throw new HttpsError('failed-precondition', 'Ofa hii si hai tena.');
            if (m === 'offer_expired') throw new HttpsError('failed-precondition', 'Muda wa ofa umeisha.');
            if (m === 'ride_already_assigned') throw new HttpsError('failed-precondition', 'Ombi tayari limegawiwa kwa mwingine.');
            if (m === 'offer_not_found') throw new HttpsError('not-found', 'Ofa haipatikani.');
            throw e2;
        }
        Object.keys(tr.updates || {}).forEach(oid => {
            t.update(db.collection('delivery_offers').doc(oid), tr.updates[oid]);
        });

        // Pickup Token (PK) — crypto-random, single-use, 72h (kama deliveryAccept).
        pk = custodyToken('PK-');
        t.set(db.collection('delivery_tokens').doc(rideId + '_pickup'), {
            tokenId: rideId + '_pickup',
            rideId: rideId,
            orderId: orderId || null,
            shipmentId: rd.shipmentId || (rd.cargoManifest && rd.cargoManifest.shipmentId) || null,
            kind: 'pickup', tokenType: 'PICKUP_TOKEN', stage: 'pickup',
            token: pk, participants: [pickupSender, auth.uid].filter(Boolean),
            issuerUid: auth.uid, issuerRole: 'transporter',
            intendedActorUid: pickupSender || null, intendedActorRole: 'seller_or_sender',
            createdAt: now, issuedAt: now, presentedAt: null, verifiedAt: null, consumedAt: null,
            expiresAt: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
            status: 'pending', attemptCount: 0
        });
        t.update(rideRef, {
            status: 'accepted',
            ...(pickupSender && pickupSender !== rd.customerId ? { sellerId: pickupSender } : {}),
            driverId: auth.uid,
            driverName: agentName,
            driverPhone: String(offerUser.phone || offerUser.phoneNumber || '').slice(0, 30),
            driverVehicleReg: String(offerUser.vehicleReg || offerUser.plateNumber || '').slice(0, 20),
            acceptedAt: now,
            agreedFare: Math.max(0, Number(rd.fare || 0) || Number(rd.price || 0) || 0), // [PHASE 2 P1]
            routingStatus: 'assigned',
            assignmentStatus: 'assigned',
            assignedAgentId: auth.uid,
            activeOfferId: null,
            pickupTokenHash: custodyHash(pk),
            pickupTokenRef: custodyMaskToken(pk),
            pickupTokenStatus: 'pending',
            pickupTokenCreatedAt: now,
            pickupTokenExpiresAt: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
            custodyStage: 'pickup'
        });
        if (linkedOrderSnap && linkedOrderSnap.exists) t.update(linkedOrderRef, {
            rideRequestId: rideId, deliveryId: rideId, driverId: auth.uid,
            assignedAgentId: auth.uid, assignedAgentName: agentName, routingStatus: 'assigned', updatedAt: now
        });
    });

    if (already) return { ok: true, already: true, token: pk, status: 'accepted', rideId, driverId: auth.uid };
    // Never rewrite the private token after commit: a retry or reassignment could otherwise restore an old token.
    await Promise.allSettled([
        custodyEvent(rideId, 'OFFER_ACCEPTED', auth, { offerId, actorRole: 'transporter', agentName }),
        custodyEvent(rideId, 'TRANSPORTER_ACCEPTED', auth, { actorRole: 'transporter', via: 'routing' }),
        custodyEvent(rideId, 'PICKUP_TOKEN_GENERATED', auth, {}),
        custodyNotify(pickupSender, 'Usafiri umekubaliwa — Pickup Token',
            'Msafirishaji amekubali. Fungua Token Box au maelezo ya usafiri kuona token ya kuchukua mzigo.')
    ]);
    return { ok: true, token: pk, status: 'accepted', rideId, driverId: auth.uid };
});

exports.deliveryGenerateToken = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const rideId = String(data.rideId || '');
    const kind = (data.kind === 'handover' || data.kind === 'transfer') ? data.kind : 'pickup';
    const { ref, data: rd } = await custodyGetRide(rideId);
    const now = new Date().toISOString();

    // [CUSTODY PHASE B 2026-09] Token C (DL) ya mpokeaji wa mwisho.
    // Imetolewa na SERVER kwa ombi la mmiliki wa mzigo (customerId) pekee.
    // Token halisi inaishi kwenye delivery_tokens (private); ride doc hubeba
    // transferCodeHash + transferCodeRef (masked) tu — hakuna plaintext.
    if (kind === 'transfer') {
        if (rd.customerId !== auth.uid) {
            throw new HttpsError('permission-denied', 'Ni mmiliki wa mzigo pekee anayeweza kuzalisha Token ya mwisho (Token C).');
        }
        if (rd.transferTokenStatus === 'pending' && rd.transferCodeHash) {
            const existing = await custodyGetToken(rideId, 'transfer');
            if (existing) return { ok: true, token: existing, kind, status: rd.status };
        }
        const dl = custodyToken('DL-');
        await custodySetToken(rideId, 'transfer', dl, [rd.customerId].filter(Boolean));
        await ref.update({
            transferCodeHash: custodyHash(dl),
            transferCodeRef: custodyMaskToken(dl),
            transferTokenStatus: 'pending',
            transferTokenCreatedAt: now,
            transferTokenExpiresAt: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
            // Ondoa plaintext ya zamani (legacy) — token kamili haihifadhiwi kwenye ride doc tena.
            transferCode: null
        });
        await custodyEvent(rideId, 'TRANSFER_TOKEN_GENERATED', auth, {});
        return { ok: true, token: dl, kind, status: rd.status };
    }

    if (kind === 'handover') {
        // The next authenticated transporter and the current custodian share
        // one stage-scoped secret, handover record and ride transition atomically.
        let out, fromName, nextId, changed = false;
        const handoverRef = db.collection('delivery_handovers').doc();
        const tokenRef = db.doc('delivery_tokens/' + rideId + '_handover');
        await db.runTransaction(async (t) => {
            changed = false;
            const rs = await t.get(ref);
            if (!rs.exists) throw new HttpsError('not-found', 'Safari haipatikani.');
            const r = rs.data() || {};
            const custodian = r.currentCustodian || r.driverId;
            if (custodian !== auth.uid) throw new HttpsError('permission-denied', 'Ni mshika mzigo wa sasa pekee anayeweza kuanzisha handover.');
            nextId = String(data.nextTransporterId || r.nextTransporterId || '').trim();
            if (!nextId || nextId.includes('/') || nextId === custodian) throw new HttpsError('invalid-argument', 'Msafirishaji anayepokea si sahihi.');
            const nextSnap = await t.get(db.doc('users/' + nextId));
            const nextUser = nextSnap.exists ? nextSnap.data() : null;
            if (transporterAccountProblem(nextUser, { directBooking: true })) throw new HttpsError('failed-precondition', 'Akaunti ya msafirishaji anayepokea haipo au imesimamishwa.');
            const ts = await t.get(tokenRef);
            const old = ts.exists ? ts.data() : null;
            const expiry = Date.parse(r.handoverTokenExpiresAt || '');
            if (r.status === 'awaiting_handover') {
                if (r.nextTransporterId !== nextId || r.handoverTokenStatus !== 'pending' || !Number.isFinite(expiry) || expiry <= Date.now() || !old || !['issued','pending'].includes(old.status) || !(old.participants || []).includes(custodian) || !(old.participants || []).includes(nextId) || !custodyTokenOk(r, 'handover', old.token)) throw new HttpsError('failed-precondition', 'Handover iliyopo si hai au ni ya msafirishaji mwingine.');
                out = { ok: true, already: true, token: old.token, kind, status: r.status, handoverId: r.activeHandoverId || null }; return;
            }
            if (!['picked_up','in_transit'].includes(r.status)) throw new HttpsError('failed-precondition', 'Handover inaweza kuanza tu baada ya mzigo kuchukuliwa.');
            const tr = custodyToken('TR-');
            const nextName = String(nextUser.displayName || nextUser.fullName || nextUser.name || nextId).slice(0,80);
            fromName = r.currentCustodianName || r.driverName || 'Transporter A';
            const legNumber = (Array.isArray(r.custodyLegs) ? r.custodyLegs.length : 0) + 1;
            const legId = 'leg_' + legNumber;
            const exp = new Date(Date.now() + 72 * 3600 * 1000).toISOString();
            const leg = { leg: legNumber, fromId: custodian, from: fromName, toId: nextId, to: nextName, status: 'pending', location: String(data.location || '').slice(0,200) };
            t.set(handoverRef, { deliveryId: rideId, rideId, shipmentId: r.shipmentId || (r.cargoManifest && r.cargoManifest.shipmentId) || null, deliveryLegId: legId, fromTransporterId: custodian, fromTransporterName: fromName, toTransporterId: nextId, toTransporterName: nextName, handoverLocation: leg.location, initiatedAt: now, completedAt: null, verificationMethod: 'token', pickupTokenReference: custodyMaskToken(tr), fromPartyConfirmed: false, toPartyConfirmed: false, status: 'pending', parcelCondition: null, evidence: '' });
            t.set(tokenRef, { tokenId: rideId + '_handover', rideId, shipmentId: r.shipmentId || (r.cargoManifest && r.cargoManifest.shipmentId) || null, kind: 'handover', tokenType: 'TRANSFER_TOKEN', stage: 'handover', legId, handoverId: handoverRef.id, token: tr, participants: [custodian,nextId], createdAt: now, expiresAt: exp, status: 'pending' });
            t.update(ref, { handoverTokenHash: custodyHash(tr), handoverTokenRef: custodyMaskToken(tr), handoverTokenStatus: 'pending', handoverTokenCreatedAt: now, handoverTokenExpiresAt: exp, status: 'awaiting_handover', custodyStage: 'handover', nextTransporterId: nextId, nextTransporterName: nextName, handoverFromConfirmed: false, activeHandoverId: handoverRef.id, custodyLegs: FieldValue.arrayUnion(leg) });
            changed = true; out = { ok: true, token: tr, kind, status: 'awaiting_handover', handoverId: handoverRef.id };
        });
        if (changed) await Promise.allSettled([
            custodyEvent(rideId, 'HANDOVER_TOKEN_GENERATED', auth, {}),
            custodyEvent(rideId, 'HANDOVER_INITIATED', auth, { actorRole: 'transporter', handoverId: out.handoverId, location: String(data.location || '') }),
            custodyNotify(nextId, 'Intermediate Pickup Required', 'Umepewa mkono wa usafirishaji. Thibitisha upokeaji kwa token ya TR.')
        ]);
        return out;
    }

    // A legacy regeneration request must not race cancellation or reassignment.
    let issued;
    await db.runTransaction(async (t) => {
        const rs = await t.get(ref);
        if (!rs.exists) throw new HttpsError('not-found', 'Safari haipatikani.');
        const r = rs.data() || {};
        const sender = await pickupSenderUid(t, r);
        const tokenRef = db.doc('delivery_tokens/' + rideId + '_pickup');
        const ts = await t.get(tokenRef);
        const old = ts.exists ? ts.data() : null;
        if (auth.uid !== sender && auth.uid !== r.driverId) throw new HttpsError('permission-denied', 'Huna haki ya token ya safari hii.');
        const allowed = RIDE_ACCEPTED_PREPICKUP.concat(['seller_confirmed_handover']);
        if (!r.driverId || !r.acceptedAt || !allowed.includes(String(r.status || ''))) throw new HttpsError('failed-precondition', 'Token haiwezi kutolewa katika hatua hii.');
        if (r.pickupTokenStatus === 'pending' && !custodyExpired(r) && old && old.status === 'pending' && custodyTokenOk(r, 'pickup', old.token)) {
            issued = { ok: true, token: old.token, kind, status: r.status }; return;
        }
        if (r.pickupTokenStatus === 'revoked' || r.status === 'seller_confirmed_handover') throw new HttpsError('failed-precondition', 'Token imebatilishwa au makabidhiano yameanza.');
        const pk = custodyToken('PK-');
        const expiresAt = new Date(Date.now() + 72 * 3600 * 1000).toISOString();
        t.set(tokenRef, { rideId, kind: 'pickup', token: pk, participants: [sender, r.driverId].filter(Boolean), createdAt: now, expiresAt, status: 'pending' });
        t.update(ref, { pickupTokenHash: custodyHash(pk), pickupTokenRef: custodyMaskToken(pk), pickupTokenStatus: 'pending', pickupTokenCreatedAt: now, pickupTokenExpiresAt: expiresAt, status: 'pickup_pending', custodyStage: 'pickup' });
        issued = { ok: true, token: pk, kind, status: 'pickup_pending' };
    });
    return issued;
});

exports.deliveryConfirmCustody = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const rideId = String(data.rideId || '');
    const role = String(data.role || '');
    const token = String(data.token || '').trim().toUpperCase();
    const direct = data.direct === true;
    const parcelCondition = String(data.parcelCondition || 'good');
    const parcelConditionNote = String(data.parcelConditionNote || '');
    const location = String(data.location || '');
    const isHandover = data.handover === true;
    const pickupCount = (data.pickupCount != null && !isNaN(Number(data.pickupCount))) ? Number(data.pickupCount) : null;

    if (!rideId || !role) {
        throw new HttpsError('invalid-argument', 'rideId na role zinahitajika.');
    }
    if (!token && !(role === 'handover_from' || (role === 'seller' && direct))) {
        throw new HttpsError('invalid-argument', 'token inahitajika.');
    }
    const { ref, data: rd } = await custodyGetRide(rideId);
    const rc = await custodyContact(rideId); // [R1] private contact (server-only read)
    const now = new Date().toISOString();


    // [PHASE B] Rate-limit ya majaribio mabaya (server-side).
    if (await custodyAttemptsExceeded(rideId, role + (isHandover ? '_handover' : ''))) {
        throw new HttpsError('resource-exhausted', 'Majaribio mengi sana. Subiri dakika 15 kisha ujaribu tena.');
    }

    if (role === 'handover_from' || (role === 'transporter' && isHandover)) {
        let status, changed = false, peer = '', handoverId = '';
        try {
            await db.runTransaction(async (t) => {
                changed = false;
                const rs = await t.get(ref);
                if (!rs.exists) throw new HttpsError('not-found', 'Safari haipatikani.');
                const r = rs.data() || {};
                handoverId = String(r.activeHandoverId || '');
                if (!handoverId || handoverId.includes('/')) throw new HttpsError('failed-precondition', 'Rekodi ya handover haipatikani.');
                const hRef = db.doc('delivery_handovers/' + handoverId);
                const tokenRef = db.doc('delivery_tokens/' + rideId + '_handover');
                const hs = await t.get(hRef), ts = await t.get(tokenRef);
                const h = hs.exists ? hs.data() : null, tk = ts.exists ? ts.data() : null;
                if (!h || h.deliveryId !== rideId) throw new HttpsError('failed-precondition', 'Handover haihusiani na safari hii.');
                if (role === 'transporter' && r.status === 'in_transit' && r.currentCustodian === auth.uid && h.toTransporterId === auth.uid && h.status === 'completed' && custodyTokenOk(r, 'handover', token)) { status = r.status; return; }
                const sender = r.currentCustodian || r.driverId;
                if ((role === 'handover_from' ? sender : r.nextTransporterId) !== auth.uid) throw new HttpsError('permission-denied', 'Si mhusika sahihi wa handover.');
                const expiry = Date.parse(r.handoverTokenExpiresAt || '');
                if (r.status !== 'awaiting_handover' || r.handoverTokenStatus !== 'pending' || !Number.isFinite(expiry) || expiry <= Date.now() || !tk || !['issued','pending'].includes(tk.status) || !(tk.participants || []).includes(auth.uid) || h.fromTransporterId !== sender || h.toTransporterId !== r.nextTransporterId || h.status !== 'pending') throw new HttpsError('failed-precondition', 'Handover haipo hai au token imeisha muda.');
                if (role === 'handover_from') {
                    status = 'awaiting_handover'; peer = r.nextTransporterId;
                    if (r.handoverFromConfirmed === true) return;
                    t.update(ref, { handoverFromConfirmed: true, handoverFromConfirmedAt: now });
                    t.update(hRef, { fromPartyConfirmed: true, fromConfirmedAt: now });
                } else {
                    if (!r.handoverFromConfirmed || !h.fromPartyConfirmed) throw new HttpsError('failed-precondition', 'Subiri dereva wa awali athibitishe makabidhiano.');
                    if (tk.token !== token || !custodyTokenOk(r, 'handover', token)) throw new HttpsError('failed-precondition', 'Token ya handover si sahihi.');
                    const legs = Array.isArray(r.custodyLegs) ? r.custodyLegs.slice() : [];
                    if (legs.length && legs[legs.length-1].status === 'pending') legs[legs.length-1] = Object.assign({}, legs[legs.length-1], { status: 'completed', completedAt: now, parcelCondition, evidence: parcelConditionNote });
                    status = 'in_transit'; peer = sender;
                    t.update(ref, { status, handoverTokenStatus: 'used', currentCustodian: auth.uid, currentCustodianName: r.nextTransporterName || 'Dereva', driverId: auth.uid, driverName: r.nextTransporterName || 'Dereva', nextTransporterId: null, nextTransporterName: null, custodyStage: 'transit', custodyLegs: legs });
                    t.update(tokenRef, { status: 'used', consumedAt: now });
                    t.update(hRef, { toPartyConfirmed: true, completedAt: now, status: 'completed', parcelCondition, evidence: parcelConditionNote });
                }
                changed = true;
            });
        } catch(e) {
            if (role === 'transporter' && e && e.code === 'failed-precondition') await custodyAttemptFail(rideId, role + '_handover');
            throw e;
        }
        if (changed) await Promise.allSettled([
            custodyAttemptClear(rideId, role + (role === 'transporter' ? '_handover' : '')),
            custodyEvent(rideId, role === 'handover_from' ? 'HANDOVER_CONFIRMED' : 'NEXT_TRANSPORTER_PICKUP_CONFIRMED', auth, { actorRole: 'transporter', handoverId, location }),
            custodyNotify(peer, role === 'handover_from' ? 'Handover Imethibitishwa' : 'Handover Imekamilika', role === 'handover_from' ? 'Dereva wa awali amethibitisha makabidhiano.' : 'Transporter mpya amepokea mzigo.')
        ]);
        return { ok: true, status };
    }

    // Pickup is a single transaction: cancellation/reassignment and either confirmation
    // cannot race a stale read. Intermediate handovers keep their existing flow below.
    if (!isHandover && (role === 'seller' || role === 'transporter')) {
        let finalRide, finalStatus, changed = false;
        try {
            await db.runTransaction(async (t) => {
                changed = false;
                const rideSnap = await t.get(ref);
                if (!rideSnap.exists) throw new HttpsError('not-found', 'Safari haipatikani.');
                const r = rideSnap.data() || {};
                const tokenRef = db.doc('delivery_tokens/' + rideId + '_pickup');
                const ts = await t.get(tokenRef);
                const tk = ts.exists ? ts.data() : null;
                const sender = await pickupSenderUid(t, r);
                if ((role === 'seller' ? sender : r.driverId) !== auth.uid) throw new HttpsError('permission-denied', 'Si mhusika sahihi wa makabidhiano.');
                // Idempotent retry for the same confirmed party, not an invitation to reuse a token.
                if (role === 'seller' && r.status === 'seller_confirmed_handover' && r.sellerConfirmedBy === auth.uid) { finalRide = r; finalStatus = r.status; return; }
                if (role === 'transporter' && ['picked_up', 'in_transit'].includes(r.status) && r.driverId === auth.uid && custodyTokenOk(r, 'pickup', token)) { finalRide = r; finalStatus = r.status; return; }
                const exp = Date.parse(r.pickupTokenExpiresAt || '');
                if (!r.driverId || !r.acceptedAt || !Number.isFinite(exp) || exp <= Date.now() || r.pickupTokenStatus !== 'pending' || !tk || tk.status !== 'pending' || !(tk.participants || []).includes(auth.uid) || tk.token !== token && !(role === 'seller' && direct)) throw new HttpsError('failed-precondition', 'Token haipo hai, imeisha muda au imebatilishwa.');
                if (!(role === 'seller' && direct) && !custodyTokenOk(r, 'pickup', token)) throw new HttpsError('failed-precondition', 'Token ya kuchukua mzigo si sahihi.');
                if (role === 'seller') {
                    if (!['accepted', 'awaiting_pickup', 'pickup_pending'].includes(r.status)) throw new HttpsError('failed-precondition', 'Hali ya safari hairuhusu uthibitisho wa muuzaji.');
                    finalStatus = 'seller_confirmed_handover';
                    t.update(ref, { status: finalStatus, sellerConfirmedAt: now, sellerConfirmedBy: auth.uid, parcelCondition, parcelConditionNote, custodyStage: 'pickup' });
                } else {
                    if (r.status !== 'seller_confirmed_handover') throw new HttpsError('failed-precondition', 'Subiri muuzaji athibitishe makabidhiano kwanza.');
                    finalStatus = 'picked_up';
                    const patch = { status: finalStatus, pickupTokenStatus: 'used', currentCustodian: auth.uid, currentCustodianName: r.driverName || 'Dereva', transporterConfirmedAt: now, parcelCondition, parcelConditionNote, dispatchedAt: now, custodyStage: 'transit', custodyLegs: FieldValue.arrayUnion({ leg: 1, fromId: sender || null, from: r.customerName || rc.customerName || 'Muuzaji', toId: auth.uid, to: r.driverName || 'Dereva', status: 'completed', completedAt: now, location: String(r.fromLocation || ''), parcelCondition }) };
                    if (pickupCount != null) patch.verifiedPickupCount = pickupCount;
                    t.update(ref, patch);
                    t.update(tokenRef, { status: 'used' });
                }
                changed = true; finalRide = r;
            });
        } catch (e) {
            if (e && e.code === 'failed-precondition' && token) await custodyAttemptFail(rideId, role);
            throw e;
        }
        if (changed) await Promise.allSettled([
            custodyAttemptClear(rideId, role),
            custodyEvent(rideId, role === 'seller' ? 'SELLER_HANDOVER_CONFIRMED' : 'TRANSPORTER_PICKUP_CONFIRMED', auth, { actorRole: role, parcelCondition, parcelConditionNote, location, verificationMethod: direct ? 'direct' : 'token' }),
            custodyNotify(role === 'seller' ? finalRide.driverId : finalRide.customerId, role === 'seller' ? 'Pickup Confirmation Required' : 'Mzigo Umechukuliwa', role === 'seller' ? 'Muuzaji amethibitisha. Thibitisha upokeaji kwa token.' : 'Dereva amethibitisha kupokea mzigo.')
        ]);
        return { ok: true, status: finalStatus };
    }

    /* ---------- MUUZAJI (mmiliki wa mzigo) ---------- */
    if (role === 'seller') {
        /* [PHASE 2 P1] Safari ya ODA YA BIDHAA/HUDUMA (rd.orderId → oda isiyo ya
         * usafiri): makabidhiano ya mwanzo ni ya MUUZAJI HALISI wa oda
         * (orders.sellerId — haibadiliki kwa rules), si mteja aliyeomba safari
         * (ambaye ni mnunuzi). Safari za kawaida/booking za usafiri: kama zamani. */
        let handoverOwner = String(rd.customerId || '');
        if (rd.orderId && String(rd.orderId).indexOf('/') === -1) {
            const os = await db.doc('orders/' + rd.orderId).get();
            if (os.exists) {
                const od = os.data() || {};
                if ((od.commerceType || 'product') !== 'transport') handoverOwner = String(od.sellerId || '');
            }
        }
        if (!handoverOwner || handoverOwner !== auth.uid) {
            throw new HttpsError('permission-denied', 'Ni muuzaji/mmiliki halisi wa mzigo pekee anayeweza kuthibitisha makabidhiano.');
        }
        if (!rd.driverId) throw new HttpsError('failed-precondition', 'Dereva hajakubali safari bado.');
        if (rd.status === 'seller_confirmed_handover') return { ok: true, status: rd.status };
        if (['accepted', 'awaiting_pickup', 'pickup_pending'].indexOf(rd.status) === -1) {
            throw new HttpsError('failed-precondition', 'Hali ya safari hairuhusu uthibitisho wa muuzaji.');
        }
        // OPTION A: kwa token | OPTION B: direct (bila token) — zote bado zinahakikiwa hapa.
        // [DL-FIX2 2026-11-10] Token iliyotumika/kuisha muda wake/kubatilishwa
        // haikubaliki (tawi la transporter lilikuwa na ukaguzi huu; la muuzaji
        // halikuwa nalo — revoked PK ingekubaliwa).
        if (!direct && String(rd.pickupTokenStatus || '') !== 'pending') {
            throw new HttpsError('failed-precondition', 'Token ya kuchukua mzigo tayari imetumika au imebatilishwa.');
        }
        if (!direct && !custodyTokenOk(rd, 'pickup', token)) {
            await custodyAttemptFail(rideId, role);
            throw new HttpsError('failed-precondition', 'Token ya kuchukua mzigo si sahihi.');
        }
        await ref.update({
            status: 'seller_confirmed_handover',
            sellerConfirmedAt: now,
            sellerConfirmedBy: auth.uid, // [PHASE 2 P1] rekodi ya server (rules: server-only)
            parcelCondition,
            parcelConditionNote,
            custodyStage: 'pickup'
        });
        await custodyAttemptClear(rideId, role);
        await custodyEvent(rideId, 'SELLER_HANDOVER_CONFIRMED', auth, { actorRole: 'seller', parcelCondition, parcelConditionNote, location, verificationMethod: direct ? 'direct' : 'token' });
        await custodyNotify(rd.driverId, 'Pickup Confirmation Required', 'Muuzaji amethibitisha makabidhiano. Thibitisha upokeaji wa mzigo kwa token yako.');
        return { ok: true, status: 'seller_confirmed_handover' };
    }

    /* ---------- HANDOVER_FROM (dereva wa awali anakabidhi) ---------- */
    if (role === 'handover_from') {
        const custodian = rd.currentCustodian || rd.driverId;
        if (custodian !== auth.uid) {
            throw new HttpsError('permission-denied', 'Ni mshika mzigo wa sasa pekee anayeweza kuthibitisha makabidhiano.');
        }
        if (rd.status !== 'awaiting_handover') {
            throw new HttpsError('failed-precondition', 'Handover haijaanzishwa bado.');
        }
        await ref.update({ handoverFromConfirmed: true, handoverFromConfirmedAt: now });
        const hoId = rd.activeHandoverId;
        if (hoId) {
            await db.collection('delivery_handovers').doc(hoId).update({ fromPartyConfirmed: true, fromConfirmedAt: now }).catch(() => {});
        }
        await custodyEvent(rideId, 'HANDOVER_CONFIRMED', auth, { actorRole: 'transporter', handoverId: hoId || null, location });
        await custodyNotify(rd.nextTransporterId, 'Handover Imethibitishwa', 'Dereva wa awali amethibitisha makabidhiano. Thibitisha upokeaji kwa token ya TR.');
        return { ok: true, status: 'awaiting_handover' };
    }

    /* ---------- DEREVA (transporter) ---------- */
    if (role === 'transporter') {
        if (isHandover) {
            if (rd.nextTransporterId !== auth.uid) {
                throw new HttpsError('permission-denied', 'Safari hii haijakabidhiwa kwako (dereva sahihi tu).');
            }
            if (rd.status === 'in_transit') return { ok: true, status: rd.status };
            if (rd.status !== 'awaiting_handover') {
                throw new HttpsError('failed-precondition', 'Handover haijaanzishwa bado.');
            }
            if (rd.handoverFromConfirmed !== true) {
                throw new HttpsError('failed-precondition', 'Subiri dereva wa awali athibitishe makabidhiano.');
            }
            if (rd.handoverTokenStatus !== 'pending') {
                throw new HttpsError('failed-precondition', 'Token ya handover tayari imetumika.');
            }
            if (!custodyTokenOk(rd, 'handover', token)) {
                await custodyAttemptFail(rideId, role + '_handover');
                throw new HttpsError('failed-precondition', 'Invalid pickup confirmation. Please verify the token and try again.');
            }
            await ref.update({
                status: 'in_transit',
                handoverTokenStatus: 'used',
                currentCustodian: auth.uid,
                currentCustodianName: rd.nextTransporterName || 'Dereva',
                driverId: auth.uid,
                driverName: rd.nextTransporterName || 'Dereva',
                nextTransporterId: null,
                nextTransporterName: null,
                custodyStage: 'transit'
            });
            await custodyMarkTokenStatus(rideId, 'handover', 'used');
            await custodyAttemptClear(rideId, role + '_handover');
            const hoId = rd.activeHandoverId;
            if (hoId) {
                await db.collection('delivery_handovers').doc(hoId).update({ toPartyConfirmed: true, completedAt: now, status: 'completed', parcelCondition, evidence: parcelConditionNote }).catch(() => {});
            }
            await custodyCompleteLeg(rideId, parcelCondition, parcelConditionNote);
            await custodyEvent(rideId, 'NEXT_TRANSPORTER_PICKUP_CONFIRMED', auth, { actorRole: 'transporter', handoverId: hoId || null, parcelCondition, parcelConditionNote, location });
            if (rd.currentCustodian) {
                await custodyNotify(rd.currentCustodian, 'Handover Imekamilika', 'Transporter mpya amepokea mzigo. Custody imehamia kwake.');
            }
            return { ok: true, status: 'in_transit' };
        }

        if (rd.driverId !== auth.uid) {
            throw new HttpsError('permission-denied', 'Dereva aliyekabidhiwa safari pekee ndiye anayeweza kuthibitisha upokeaji.');
        }
        if (rd.status === 'picked_up' || rd.status === 'in_transit') return { ok: true, status: rd.status };
        if (rd.status !== 'seller_confirmed_handover') {
            throw new HttpsError('failed-precondition', 'Subiri muuzaji athibitishe makabidhiano kwanza.');
        }
        if (rd.pickupTokenStatus !== 'pending') {
            throw new HttpsError('failed-precondition', 'Token tayari imetumika.');
        }
        if (!custodyTokenOk(rd, 'pickup', token)) {
            await custodyAttemptFail(rideId, role);
            throw new HttpsError('failed-precondition', 'Invalid pickup confirmation. Please verify the token and try again.');
        }
        const pickupPatch = {
            status: 'picked_up',
            pickupTokenStatus: 'used',
            currentCustodian: auth.uid,
            currentCustodianName: rd.driverName || 'Dereva',
            transporterConfirmedAt: now,
            parcelCondition,
            parcelConditionNote,
            dispatchedAt: now,
            custodyStage: 'transit',
            custodyLegs: FieldValue.arrayUnion({
                leg: 1,
                fromId: rd.customerId || null,
                from: rd.customerName || rc.customerName || 'Muuzaji',
                toId: auth.uid,
                to: rd.driverName || 'Dereva',
                status: 'completed',
                completedAt: now,
                location: String(rd.fromLocation || ''),
                parcelCondition
            })
        };
        if (pickupCount != null) pickupPatch.verifiedPickupCount = pickupCount;
        await ref.update(pickupPatch);
        await custodyMarkTokenStatus(rideId, 'pickup', 'used');
        await custodyAttemptClear(rideId, role);
        await custodyEvent(rideId, 'TRANSPORTER_PICKUP_CONFIRMED', auth, { actorRole: 'transporter', parcelCondition, parcelConditionNote, location });
        await custodyNotify(rd.customerId, 'Mzigo Umechukuliwa (Picked Up)', 'Dereva amethibitisha kupokea mzigo. Mzigo sasa uko chini ya ulinzi wake.');
        return { ok: true, status: 'picked_up' };
    }

    throw new HttpsError('invalid-argument', 'role lazima iwe "seller", "handover_from" au "transporter".');
});

/* ============================================================
 * deliveryRevokeTokens — [CUSTODY 2026-09] batilisha tokeni
 * zinazosubiri (pending) wakati safari inaghairiwa. Single-use tokeni
 * huwa 'revoked' (hazitumiki tena; historia haifutwi).
 * ============================================================ */
exports.deliveryRevokeTokens = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const rideId = String(data.rideId || '');
    if (!rideId) throw new HttpsError('invalid-argument', 'rideId inahitajika.');

    const ref = db.doc('ride_requests/' + rideId);
    let revoked = [], owner = false;
    await db.runTransaction(async (t) => {
        revoked = [];
        const rs = await t.get(ref);
        if (!rs.exists) throw new HttpsError('not-found', 'Safari haipatikani.');
        const rd = rs.data() || {};
        owner = rd.customerId === auth.uid;
        if (!owner && rd.currentCustodian !== auth.uid && rd.driverId !== auth.uid) throw new HttpsError('permission-denied', 'Huna ruhusa ya kubatilisha tokeni za safari hii.');
        const refs = ['pickup', 'handover'].map(k => db.doc('delivery_tokens/' + rideId + '_' + k));
        const snaps = await Promise.all(refs.map(r => t.get(r)));
        const patch = {};
        ['pickup', 'handover'].forEach((k, i) => {
            const field = k + 'TokenStatus';
            if (rd[field] === 'pending') {
                patch[field] = 'revoked'; revoked.push(field);
                if (snaps[i].exists) t.update(refs[i], { status: 'revoked' });
            }
        });
        if (revoked.length) t.update(ref, patch);
    });
    if (revoked.length) await Promise.allSettled([custodyEvent(rideId, 'TOKEN_REVOKED', auth, { actorRole: owner ? 'seller' : 'transporter' })]);
    return { ok: true, revoked };
});

/* Cancellation is one server transaction, never revoke first and cancel later.
 * Payment/order state is intentionally unchanged. */
exports.deliveryCancel = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req), rideId = String((req.data || {}).rideId || '').trim();
    if (!rideId || rideId.includes('/')) throw new HttpsError('invalid-argument', 'rideId si sahihi.');
    const ref = db.doc('ride_requests/' + rideId), now = new Date().toISOString();
    let previousDriver = null, already = false;
    await db.runTransaction(async (t) => {
        already = false;
        const rs = await t.get(ref);
        if (!rs.exists) throw new HttpsError('not-found', 'Safari haipatikani.');
        const rd = rs.data() || {};
        if (rd.customerId !== auth.uid) throw new HttpsError('permission-denied', 'Mteja aliyeomba safari pekee ndiye anaweza kughairi.');
        if (rd.status === 'cancelled') { already = true; return; }
        if (!['searching','pending_acceptance','open','pending','accepted','pickup_pending','awaiting_pickup'].includes(rd.status)) throw new HttpsError('failed-precondition', 'Safari haiwezi kughairiwa baada ya makabidhiano kuanza.');
        const keys = ['pickup','handover','transfer'];
        const tokenRefs = keys.map(k => db.doc('delivery_tokens/' + rideId + '_' + k));
        const tokens = await Promise.all(tokenRefs.map(r => t.get(r)));
        const offers = await t.get(db.collection('delivery_offers').where('rideId', '==', rideId));
        if (offers.size > 400) throw new HttpsError('resource-exhausted', 'Ombi lina ofa nyingi; wasiliana na msaada.');
        const patch = { status: 'cancelled', cancelledAt: now, updatedAt: now, activeOfferId: null, routingStatus: 'cancelled', assignmentStatus: 'cancelled' };
        keys.forEach((key, i) => {
            const field = key + 'TokenStatus';
            if (rd[field] === 'pending') {
                patch[field] = 'revoked';
                if (tokens[i].exists) t.update(tokenRefs[i], { status: 'revoked', revokedAt: now });
            }
        });
        offers.forEach(d => { if (['offered','waiting'].includes((d.data() || {}).status)) t.update(d.ref, { status: 'cancelled', cancelledAt: now, cancelReason: 'ride_cancelled' }); });
        previousDriver = rd.driverId || null;
        t.update(ref, patch);
    });
    if (!already) await Promise.allSettled([
        custodyEvent(rideId, 'RIDE_CANCELLED', auth, { actorRole: 'customer' }),
        custodyNotify(previousDriver, 'Ombi la usafiri limeghairiwa', 'Mteja ameghairi ombi kabla ya makabidhiano.')
    ]);
    return { ok: true, already, status: 'cancelled' };
});

/* Canonical administrative location directory. Data is published only after
 * an authorised administrator supplies a source; it is not a provider coverage claim. */
const LOCATION_PARENT_TYPES = {
    country: [], region: ['country'], district: ['region'], council: ['district'],
    ward: ['district','council'], shehia: ['district','council'],
    village: ['ward','shehia'], mtaa: ['ward','shehia'], kitongoji: ['village']
};
function locationId(value) {
    const id = String(value || '').trim();
    if (!/^[A-Za-z0-9_-]{1,120}$/.test(id)) throw new HttpsError('invalid-argument', 'Kitambulisho cha eneo si sahihi.');
    return id;
}
exports.locationAdminUpsert = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    if (!isAdmin(req)) throw new HttpsError('permission-denied', 'Msimamizi pekee anaweza kuthibitisha eneo.');
    const data = req.data || {}, id = locationId(data.id), type = String(data.type || ''), name = String(data.name || '').trim();
    const parentId = type === 'country' ? null : locationId(data.parentId);
    const sourceUrl = String(data.sourceUrl || '').trim(), sourceDate = String(data.sourceDate || '').trim(), reason = String(data.reason || '').trim();
    if (!Object.hasOwn(LOCATION_PARENT_TYPES, type) || name.length < 2 || name.length > 120 || !/^https:\/\//i.test(sourceUrl) || sourceUrl.length > 500 || !/^\d{4}-\d{2}-\d{2}$/.test(sourceDate) || !Number.isFinite(Date.parse(sourceDate)) || reason.length < 5 || reason.length > 500 || (type === 'country' && id !== 'tz')) throw new HttpsError('invalid-argument', 'Jaza aina, jina, chanzo rasmi, tarehe na sababu sahihi.');
    const ref = db.doc('location_directory/' + id), auditRef = db.collection('admin_audit_log').doc(), now = new Date().toISOString();
    await db.runTransaction(async t => {
        const existing = await t.get(ref);
        const parentSnap = parentId ? await t.get(db.doc('location_directory/' + parentId)) : null;
        if (parentId && (!parentSnap.exists || !LOCATION_PARENT_TYPES[type].includes((parentSnap.data() || {}).type) || (parentSnap.data() || {}).status !== 'verified')) throw new HttpsError('failed-precondition', 'Eneo kuu halipo au aina yake haifanani.');
        if (existing.exists) {
            const old = existing.data() || {};
            if (old.type !== type || (old.parentId || null) !== parentId) throw new HttpsError('failed-precondition', 'Aina au eneo kuu haviwezi kubadilishwa; tumia rekodi mpya na migration.');
        }
        t.set(ref, { id, type, name, parentId, status: 'verified', sourceUrl, sourceDate, reviewedBy: auth.uid, reviewedAt: now }, { merge: true });
        t.set(auditRef, { action: 'location_verify_or_correct', target: id, actorUid: auth.uid, reason, sourceUrl, sourceDate, createdAt: now });
    });
    return { ok: true, id, type, parentId };
});
exports.locationSuggest = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req), data = req.data || {};
    const parentId = locationId(data.parentId), type = String(data.type || ''), name = String(data.name || '').trim();
    if (!['village','mtaa','kitongoji','shehia','ward'].includes(type) || name.length < 2 || name.length > 120) throw new HttpsError('invalid-argument', 'Jaza jina na aina ya eneo.');
    const id = crypto.createHash('sha256').update(auth.uid + '\0' + parentId + '\0' + type + '\0' + name.toLowerCase()).digest('hex');
    const ref = db.doc('location_suggestions/' + id), now = new Date().toISOString();
    let already = false;
    await db.runTransaction(async t => {
        const parent = await t.get(db.doc('location_directory/' + parentId));
        const existing = await t.get(ref);
        if (!parent.exists || (parent.data() || {}).status !== 'verified' || !LOCATION_PARENT_TYPES[type].includes((parent.data() || {}).type)) throw new HttpsError('failed-precondition', 'Chagua eneo kuu lililothibitishwa.');
        if (existing.exists) { already = true; return; }
        t.set(ref, { parentId, type, name, status: 'pending', submittedBy: auth.uid, submittedAt: now });
    });
    return { ok: true, already, status: 'pending' };
});

exports.locationSuggestionResolve = onCall({ region: REGION }, async req => {
    const auth = requireAuth(req);
    if (!isAdmin(req)) throw new HttpsError('permission-denied', 'Msimamizi pekee.');
    const data = req.data || {}, suggestionId = locationId(data.suggestionId), decision = String(data.decision || ''), reason = String(data.reason || '').trim();
    if (!['approved','rejected'].includes(decision) || reason.length < 5 || reason.length > 500) throw new HttpsError('invalid-argument', 'Uamuzi au sababu si sahihi.');
    const location = decision === 'approved' ? locationId(data.locationId) : null;
    const ref = db.doc('location_suggestions/' + suggestionId), audit = db.collection('admin_audit_log').doc(), now = new Date().toISOString();
    await db.runTransaction(async t => {
        const sug = await t.get(ref), loc = location ? await t.get(db.doc('location_directory/' + location)) : null;
        if (!sug.exists || sug.data().status !== 'pending') throw new HttpsError('failed-precondition', 'Pendekezo halipo au tayari limeshughulikiwa.');
        if (location && (!loc.exists || loc.data().status !== 'verified' || loc.data().parentId !== sug.data().parentId || loc.data().type !== sug.data().type)) throw new HttpsError('failed-precondition', 'Eneo lililothibitishwa halilingani na eneo kuu/aina ya pendekezo.');
        t.update(ref, { status: decision, locationId: location, reviewedBy: auth.uid, reviewedAt: now, reviewReason: reason });
        t.set(audit, { action: 'location_suggestion_' + decision, target: suggestionId, actorUid: auth.uid, reason, createdAt: now });
    });
    return { ok: true, status: decision };
});

/* ============================================================
 * deliveryStartTransit — [CUSTODY PHASE B 2026-09] picked_up → in_transit
 * (dereva wa sasa pekee; server-authoritative).
 * ============================================================ */
exports.deliveryStartTransit = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const rideId = String(data.rideId || '');
    if (!rideId) throw new HttpsError('invalid-argument', 'rideId inahitajika.');
    if (rideId.includes('/')) throw new HttpsError('invalid-argument', 'rideId si sahihi.');
    const ref = db.doc('ride_requests/' + rideId);
    let customerId = null, already = false;
    await db.runTransaction(async t => {
        already = false;
        const snap = await t.get(ref);
        if (!snap.exists) throw new HttpsError('not-found', 'Safari haipatikani.');
        const rd = snap.data() || {}, custodian = rd.currentCustodian || rd.driverId;
        if (custodian !== auth.uid) throw new HttpsError('permission-denied', 'Ni mshika mzigo wa sasa pekee anayeweza kuanza safari.');
        if (rd.status === 'in_transit') { already = true; return; }
        if (rd.status !== 'picked_up') throw new HttpsError('failed-precondition', 'Mzigo lazima uwe umethibitishwa (picked_up) kabla ya kuanza safari.');
        const patch = { status: 'in_transit', custodyStage: 'transit' };
        if (data.pickupCount != null && Number.isFinite(Number(data.pickupCount)) && Number(data.pickupCount) >= 0) patch.verifiedPickupCount = Number(data.pickupCount);
        customerId = rd.customerId || null;
        t.update(ref, patch);
    });
    if (!already) await Promise.allSettled([
        custodyEvent(rideId, 'DELIVERY_STARTED', auth, { actorRole: 'transporter' }),
        custodyNotify(customerId, 'Safari Imeanza', 'Dereva ameanza safari. Mzigo uko njiani.')
    ]);
    return { ok: true, already, status: 'in_transit' };
});

/* ============================================================
 * deliveryPassengerBoard — [CUSTODY PHASE B 2026-09] tiketi/OTP ya abiria.
 * Dereva anaingiza OTP ya abiria; SERVER huihakiki (hash-first + legacy
 * fallback) kabla ya kuhamisha safari hadi in_transit. Hakuna query ya
 * plaintext transferCode kwenye browser tena.
 * ============================================================ */
exports.deliveryPassengerBoard = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const rideId = String(data.rideId || '');
    const otp = String(data.otp || '').trim().toUpperCase();
    if (!rideId || !otp) throw new HttpsError('invalid-argument', 'rideId na OTP zinahitajika.');
    const { ref, data: rd } = await custodyGetRide(rideId);
    if (rd.driverId !== auth.uid) {
        throw new HttpsError('permission-denied', 'Ni dereva aliyekabidhiwa safari pekee anayeweza kuthibitisha kupanda kwa abiria.');
    }
    if (rd.status === 'in_transit') return { ok: true, status: 'in_transit' };
    if (await custodyAttemptsExceeded(rideId, 'boarding')) {
        throw new HttpsError('resource-exhausted', 'Majaribio mengi sana. Subiri dakika 15 kisha ujaribu tena.');
    }
    if (!custodyTokenOk(rd, 'transfer', otp)) {
        await custodyAttemptFail(rideId, 'boarding');
        throw new HttpsError('failed-precondition', 'Invalid pickup confirmation. Please verify the token and try again.');
    }
    await custodyAttemptClear(rideId, 'boarding');
    await custodyMarkTokenStatus(rideId, 'transfer', 'used');
    await ref.update({ status: 'in_transit', custodyStage: 'transit' });
    await custodyEvent(rideId, 'PASSENGER_BOARDED', auth, { actorRole: 'transporter' });
    if (rd.customerId) {
        await custodyNotify(rd.customerId, 'Abiria Amepanda — Safari Imeanza',
            'Dereva amethibitisha kupanda kwa abiria. Safari imeanza rasmi.');
    }
    return { ok: true, status: 'in_transit' };
});

/* ============================================================
 * deliveryComplete — [CUSTODY PHASE B 2026-09] uwasilishaji wa mwisho.
 * Auth: mshika mzigo wa sasa (dereva) AU mpokeaji (mteja). Token C (DL)
 * inathibitishwa SERVER-SIDE. Malipo ya dereva + auto-release ya bidhaa
 * yanafanyika hapa (server), si kwenye browser.
 * ============================================================ */
exports.deliveryComplete = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const rideId = String(data.rideId || '');
    if (!rideId) throw new HttpsError('invalid-argument', 'rideId inahitajika.');
    const { ref, data: rd } = await custodyGetRide(rideId);
    const rc = await custodyContact(rideId); // [R1] private contact (server-only read)
    const now = new Date().toISOString();

    const isCustodian = ((rd.currentCustodian || rd.driverId) === auth.uid);
    const isReceiver = (rd.customerId === auth.uid);
    // [DL-FIX 2026-11-10] Baada ya kukamilika, custody huhamia kwa mpokeaji —
    // dereva aliyekamilisha (driverId) hukataliwa (permission-denied) akijaribu
    // tena, badala ya already:true. Ruhusu dereva/chama kwa already-check TU
    // (watu wa nje bado wamezuiwa; njia ya malipo haijafunguliwa).
    if (rd.status === 'completed') {
        if (!isCustodian && !isReceiver && rd.driverId !== auth.uid) {
            throw new HttpsError('permission-denied', 'Ni mshika mzigo au mpokeaji pekee anayeweza kukamilisha uwasilishaji.');
        }
        return { ok: true, already: true, status: 'completed', finalPayout: Number(rd.finalPayout || 0) };
    }
    if (!isCustodian && !isReceiver) {
        throw new HttpsError('permission-denied', 'Ni mshika mzigo au mpokeaji pekee anayeweza kukamilisha uwasilishaji.');
    }
    if (['picked_up', 'in_transit', 'delivered'].indexOf(rd.status) === -1) {
        throw new HttpsError('failed-precondition', 'Safari haiko kwenye hatua ya uwasilishaji (status: ' + rd.status + ').');
    }
    /* [PHASE 1 SECURITY 2026-09] Mnyororo wa custody lazima uwe wa SERVER:
     *  • dereva amekabidhiwa na server (acceptedAt — deliveryAccept/OfferAccept);
     *  • mzigo umepita pickup/handover/boarding ya server (custodyStage 'transit').
     *  `status` ya ride inaweza kuandikwa na kivinjari — haitoshi peke yake. */
    if (!rd.driverId || !rd.acceptedAt) {
        throw new HttpsError('failed-precondition', 'Safari hii haijakabidhiwa dereva na server (deliveryAccept).');
    }
    if (String(rd.custodyStage || '') !== 'transit') {
        throw new HttpsError('failed-precondition', 'Mnyororo wa custody haujakamilika (pickup token / handover ya server haijathibitishwa).');
    }
    // Token C (DL) — mpokeaji wa mwisho. Ikiwa imewekwa, lazima ilingane.
    // [PHASE B] Uthibitisho wa hash-first (transferCodeHash) na fallback ya
    // legacy plaintext (transferCode) kwa safari za zamani.
    // [PHASE 1] Mshika mzigo (si mpokeaji) HAWEZI kukamilisha bila Token C:
    // Token C ndiyo uthibitisho kwamba mpokeaji amepokea.
    const hasTokenC = !!(rd.transferCode || rd.transferCodeHash);
    if (!hasTokenC && !isReceiver) {
        throw new HttpsError('failed-precondition', 'Token C (DL) inahitajika: mwombe mpokeaji aizalishe kisha aikupe wakati wa kupokea mzigo.');
    }
    if (hasTokenC) {
        if (await custodyAttemptsExceeded(rideId, 'delivery')) {
            throw new HttpsError('resource-exhausted', 'Majaribio mengi sana. Subiri dakika 15 kisha ujaribu tena.');
        }
        const given = String(data.transferCode || '').trim().toUpperCase();
        if (!custodyTokenOk(rd, 'transfer', given)) {
            await custodyAttemptFail(rideId, 'delivery');
            throw new HttpsError('failed-precondition', 'Invalid pickup confirmation. Please verify the token and try again.');
        }
    }
    await custodyAttemptClear(rideId, 'delivery');
    await custodyMarkTokenStatus(rideId, 'transfer', 'used');

    /* Nauli ya dereva (pamoja na faini ya mifugo kama inatumika).
     * [PHASE 1] Kiasi hiki ni MAKADIRIO tu — malipo halisi hutoka kwenye
     * escrow iliyothibitishwa ya oda iliyounganishwa (tazama chini) na
     * yamefungwa ndani ya kiasi hicho. Bei ya ride (cargoPrice/price) ni
     * data ya kivinjari — haitengenezi pesa tena. `cargoPrice` ya oda za
     * bidhaa ni THAMANI ya bidhaa, si nauli, hivyo haitumiki. */
    // [PHASE 2 P1] Nauli iliyogandishwa na server wakati wa kukubali (agreedFare)
    // PEKEE — fare/price za ride doc hazitumiki tena kwa malipo.
    const fareBase = Math.max(0, Number(rd.agreedFare || 0));
    let finalPayout = fareBase;
    let arrivalCount = null;
    if (rd.reqCategory === 'Livestock') {
        const pickupCount = Number(rd.verifiedPickupCount || rd.animalCount || 0);
        arrivalCount = Number(data.arrivalCount);
        if (isNaN(arrivalCount)) arrivalCount = pickupCount;
        if (arrivalCount < pickupCount && finalPayout > 0) {
            const lost = pickupCount - arrivalCount;
            const penalty = Math.round(finalPayout * 0.15) * lost;
            finalPayout = Math.max(0, finalPayout - penalty);
        }
    }

    await ref.update({
        status: 'completed',
        completedAt: now,
        currentCustodian: rd.customerId || null,
        currentCustodianName: rd.customerName || rc.customerName || 'Mnunuzi',
        finalPayout: 0,
        payoutStatus: 'pending',
        verifiedArrivalCount: arrivalCount,
        custodyStage: 'completed'
    });
    await custodyEvent(rideId, 'DELIVERY_CONFIRMED', auth, { actorRole: isReceiver ? 'receiver' : 'transporter' });
    await custodyEvent(rideId, 'DELIVERY_COMPLETED', auth, { actorRole: isReceiver ? 'receiver' : 'transporter' });

    /* [PHASE 1 SECURITY 2026-09] MALIPO — kutoka escrow iliyothibitishwa PEKEE.
     * Oda iliyounganishwa: rd.orderId (routing ya server) au mnyororo wa zamani
     * (orders.itemId/productId == parentRideId). Mnunuzi wa oda LAZIMA awe
     * mpokeaji (customerId) wa safari. Utoaji unatumia releaseOrderEscrow
     * (ushahidi wa malipo + kiasi + hold moja = release moja):
     *   • oda ya bidhaa → muuzaji + nauli ya dereva (≤ escrow);
     *   • oda ya usafiri (booking) ambayo muuzaji NDIYE dereva → dereva analipwa kama muuzaji.
     * Hakuna oda iliyothibitishwa → hakuna malipo ya wallet (payoutStatus 'unfunded'). */
    let paidToDriver = 0;
    let payoutStatus = 'unfunded';
    let releaseInfo = null;
    if (data.skipPayout !== true && rd.customerId) {
        try {
            let orderId = null;
            if (rd.orderId && String(rd.orderId).indexOf('/') === -1) {
                const os = await db.doc('orders/' + rd.orderId).get();
                if (os.exists && String((os.data() || {}).buyerId || '') === rd.customerId) orderId = os.id;
            }
            if (!orderId && rd.parentRideId) {
                // [FIX 2026-09] Field MOJA (buyerId) + uchujaji itemId/status kwenye
                // memory — haiitaji composite index.
                const orderSnap = await db.collection('orders').where('buyerId', '==', rd.customerId).limit(50).get();
                orderSnap.forEach(function (dd) {
                    if (orderId) return;
                    const od2 = dd.data();
                    if (od2.status === 'held' && (od2.itemId === rd.parentRideId || od2.productId === rd.parentRideId)) orderId = dd.id;
                });
            }
            if (orderId) {
                const od = (await db.doc('orders/' + orderId).get()).data() || {};
                const driverIsSeller = String(od.sellerId || '') === String(rd.driverId || '');
                // [PHASE 2 P1] carrier: agreedFare + dereva ≠ mnunuzi/muuzaji + (bidhaa)
                // makabidhiano yamethibitishwa na muuzaji halisi. Vinginevyo hakuna
                // sehemu ya carrier (muuzaji analipwa kama kawaida).
                const carrierOk = !driverIsSeller && finalPayout > 0 && carrierRideEligible(rd, od);
                releaseInfo = await releaseOrderEscrow(orderId, {
                    callerUid: auth.uid,
                    trigger: 'delivery_complete',
                    carrier: carrierOk ? { rideId, driverUid: rd.driverId, amount: finalPayout } : null,
                    noCarrier: true
                });
                if (releaseInfo && releaseInfo.ok) {
                    const sp = releaseInfo.split || {};
                    paidToDriver = driverIsSeller ? Number(sp.sellerEarned || 0) : Number(sp.carrierShare || 0);
                    payoutStatus = releaseInfo.already ? 'already_released' : 'paid_from_escrow';
                }
            }
        } catch (e) {
            payoutStatus = 'unfunded';
            console.warn('[deliveryComplete] escrow haikutolewa:', rideId, e && e.message);
        }
    } else if (data.skipPayout === true) {
        payoutStatus = 'skipped';
    }
    try { await ref.update({ finalPayout: paidToDriver, payoutStatus: payoutStatus }); } catch (e) { logBestEffort('index:3948', e); /* hiari */ }

    if (rd.driverId && paidToDriver > 0 && payoutStatus === 'paid_from_escrow') {
        await custodyNotify(rd.driverId, 'SokoPay: Malipo ya Safari Yamepokelewa!',
            'Mteja amethibitisha kupokea mzigo. TSh ' + Number(paidToDriver).toLocaleString() + ' imeingizwa kwenye wallet yako.');
    } else if (rd.driverId && payoutStatus === 'unfunded') {
        await custodyNotify(rd.driverId, 'Uwasilishaji Umekamilika',
            'Safari imekamilika. Hakuna malipo ya escrow yaliyothibitishwa kwa safari hii, hivyo hakuna kiasi kilichoingizwa kwenye wallet.');
    }
    if (rd.customerId) {
        await custodyNotify(rd.customerId, 'Uwasilishaji Umekamilika', 'Mzigo wako umewasilishwa na kuthibitishwa. Asante kwa kutumia SokoHai.');
    }

    return { ok: true, status: 'completed', finalPayout: paidToDriver, payoutStatus: payoutStatus };
});

/* ============================================================
 * deliveryDispute — [CUSTODY PHASE B 2026-09] kusajili mgogoro
 * (mshika mzigo au mpokeaji). Server-authoritative.
 * ============================================================ */
exports.deliveryDispute = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const rideId = String(data.rideId || '');
    const reason = String(data.reason || '').slice(0, 500);
    if (!rideId || !reason) throw new HttpsError('invalid-argument', 'rideId na reason zinahitajika.');
    const { ref, data: rd } = await custodyGetRide(rideId);
    const isCustodian = ((rd.currentCustodian || rd.driverId) === auth.uid);
    const isReceiver = (rd.customerId === auth.uid);
    if (!isCustodian && !isReceiver) {
        throw new HttpsError('permission-denied', 'Ni mshika mzigo au mpokeaji pekee anayeweza kusajili mgogoro.');
    }
    await ref.update({ status: 'disputed', disputeReason: reason, disputedAt: new Date().toISOString() });
    await custodyEvent(rideId, 'DELIVERY_DISPUTED', auth, { actorRole: isReceiver ? 'receiver' : 'transporter', reason: reason });
    if (rd.customerId && rd.customerId !== auth.uid) {
        await custodyNotify(rd.customerId, 'Mgogoro wa Usafirishaji', reason);
    }
    if (rd.driverId && rd.driverId !== auth.uid) {
        await custodyNotify(rd.driverId, 'Mgogoro wa Usafirishaji', reason);
    }
    return { ok: true, status: 'disputed' };
});

/* ============================================================
 * deliveryTokenVerify — [CUSTODY PHASE B 2026-09] kuhakiki token
 * (kwa UI ya muuzaji) BILA kufichua data ya safari kwa watu wasiohusika.
 * ============================================================ */
exports.deliveryTokenVerify = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const token = String(data.token || '').trim().toUpperCase();
    const kind = data.kind === 'handover' ? 'handover' : 'pickup';
    let rideId = String(data.rideId || '');
    if (!token || rideId.includes('/')) throw new HttpsError('invalid-argument', 'Token au rideId si sahihi.');
    if (await custodyAttemptsExceeded('verify', auth.uid)) throw new HttpsError('resource-exhausted', 'Majaribio mengi mno. Subiri dakika 15 kisha ujaribu tena.');
    let tk = null;
    if (rideId) {
        const snap = await db.doc('delivery_tokens/' + rideId + '_' + kind).get();
        tk = snap.exists ? snap.data() : null;
    } else {
        const hits = await db.collection('delivery_tokens').where('token', '==', token).limit(10).get();
        hits.forEach(d => { const v = d.data(); if (!tk && v.kind === kind && (v.participants || []).includes(auth.uid)) tk = v; });
        rideId = tk && tk.rideId || '';
    }
    const deny = async () => {
        await custodyAttemptFail('verify', auth.uid);
        throw new HttpsError('not-found', 'Token si sahihi au haihusiani na safari yako.');
    };
    if (!tk || tk.token !== token || tk.kind !== kind || tk.rideId !== rideId || (kind === 'pickup' ? tk.status !== 'pending' : !['pending','issued'].includes(tk.status)) || !(tk.participants || []).includes(auth.uid)) return deny();
    const snap = await db.doc('ride_requests/' + rideId).get();
    if (!snap.exists) return deny();
    const rd = snap.data() || {};
    const expiry = kind === 'pickup' ? rd.pickupTokenExpiresAt : rd.handoverTokenExpiresAt;
    const activeStates = kind === 'pickup' ? ['accepted', 'awaiting_pickup', 'pickup_pending', 'seller_confirmed_handover'] : ['awaiting_handover'];
    const status = kind === 'pickup' ? rd.pickupTokenStatus : rd.handoverTokenStatus;
    const validParty = kind === 'pickup'
        ? (auth.uid === rd.driverId || auth.uid === await pickupSenderUid(DIRECT_READ, rd))
        : (auth.uid === (rd.currentCustodian || rd.driverId) || auth.uid === rd.nextTransporterId);
    if (!validParty || !activeStates.includes(rd.status) || status !== 'pending' || !expiry || !Number.isFinite(Date.parse(expiry)) || Date.parse(expiry) <= Date.now() || !custodyTokenOk(rd, kind, token)) return deny();
    await custodyAttemptClear('verify', auth.uid);
    const rc = await custodyContact(rideId);
    return { ok: true, rideId, kind, cargoName: rd.cargoName || '', customerName: rd.customerName || rc.customerName || '', driverName: rd.driverName || '', vehicleType: rd.vehicleType || '', fromLocation: rd.fromLocation || '', toLocation: rd.toLocation || '', status: rd.status };
});

/* ============================================================
 * chatOfferAction — [OFERI 2026-09] accept/reject/counter ofa.
 * [NEGO ENGINE 2026-09] Sasa ni DARAJA kwa Injini ya Majadiliano
 * (functions/negotiation.js). accept/reject/counter zote hupitia
 * injini MOJA (spec §1, §46) — hakuna logic rudufu. Ofa za zamani
 * bila negotiationId huhamishwa kwa njia ya uvivu.
 * ============================================================ */
exports.chatOfferAction = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const data = req.data || {};
    const offerId = String(data.offerId || '');
    const action = String(data.action || '');
    if (!offerId || ['accept', 'reject', 'counter'].indexOf(action) === -1) {
        throw new HttpsError('invalid-argument', 'offerId na action sahihi zinahitajika.');
    }
    const nego = require('./negotiation');
    const res = await nego.applyCommandByOffer(db, auth, {
        offerId: offerId,
        action: action,
        counterPrice: data.counterPrice,
        quantity: data.quantity,
        commandId: data.commandId || '',
        expectedVersion: data.expectedVersion
    });
    const st = res.status || 'unknown';
    const legacyStatus = (st === 'AGREEMENT' || st === 'FINAL_AGREEMENT') ? 'accepted'
        : (st === 'REJECTED') ? 'rejected'
        : (st === 'COUNTER_OFFER' || st === 'RE_NEGOTIATION') ? 'countered'
        : st;
    const n = res.negotiation || {};
    return {
        ok: true,
        status: legacyStatus,
        orderId: res.orderId || null,
        negotiationId: res.negotiationId || null,
        offer: {
            offerId: offerId,
            negotiationId: res.negotiationId || null,
            productId: n.productId || null,
            productTitle: n.productTitle || '',
            quantity: n.quantity || 1,
            acceptedPrice: n.currentUnitPrice != null ? n.currentUnitPrice : null,
            sellerId: n.sellerId || null,
            buyerId: n.buyerId || null
        }
    };
});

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

/* ============================================================
 * sitemapXml — (HTTP) orodha ya bidhaa/huduma/usafiri za umma
 * kwa ajili ya Google (SEO). Inajibu XML halisi ya sitemap.
 * Weka PUBLIC_BASE_URL kwenye functions/.env (mfano:
 *   PUBLIC_BASE_URL=https://sokohai.com   (bila hii: functions/site-domain.js CANONICAL_ORIGIN)
 * ). Kisha unaweza kufanya hosting rewrite ya /sitemap.xml
 * kwenda kwenye function hii, au kuwasilisha URL ya function
 * moja kwa moja kwenye Google Search Console.
 * ========================================================== */
exports.sitemapXml = onRequest({ region: REGION }, async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Content-Type', 'application/xml; charset=utf-8');
    // [R-19] fallback is the real canonical origin (was the placeholder sokohai.example.com)
    const base = (process.env.PUBLIC_BASE_URL || siteDomain.CANONICAL_ORIGIN).replace(/\/+$/, '');
    const urls = [base + '/'];
    const PATH = { products: '/p/', services: '/s/', drivers: '/d/' }; // same routes as skhEntityPublicUrl
    try {
        const colls = ['products', 'services', 'drivers'];
        for (const c of colls) {
            const snap = await db.collection(c).limit(5000).get();
            snap.forEach(d => {
                // Ziandike zile zenye jina halisi tu (sio drafts tupu)
                const dd = d.data() || {};
                // [R-18/R-19] archived / deleted / removed listings are not advertised to search engines;
                // services and transport use their own public routes (were all written as /p/).
                if ((dd.title || dd.itemTitle || dd.name) && !productUnsellableReason(dd) && !(c === 'products' && dd.isOnline === false)) {
                    urls.push(base + PATH[c] + encodeURIComponent(d.id));
                }
            });
        }
    } catch (e) { logBestEffort('sitemapXml.read', e); /* ikishindikana, rudisha ukurasa wa kwanza tu */ }
    const body = '<?xml version="1.0" encoding="UTF-8"?>\n'
        + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + urls.map(u => '  <url><loc>' + u.replace(/&/g, '&amp;') + '</loc></url>').join('\n')
        + '\n</urlset>';
    return res.status(200).send(body);
});

/* ============================================================
 * [NEGO ENGINE 2026-09] Injini ya Majadiliano ya Biashara.
 * Functions zake zinamilikiwa na functions/negotiation.js (injini MOJA,
 * spec §1, §46). Zinatolewa hapa ili Firebase Functions izideploy.
 * chatOfferAction (juu) sasa ni daraJA linaloelekeza kwenye injini hiyo hiyo.
 * ============================================================ */
// [BUSINESS/STORE FOUNDATION] Owner-scoped canonical context bridge. It creates
// only the authenticated owner's Business/Store pair and preserves legacy fields.
const businessEngine = require('./business');
exports.businessEnsureContext = businessEngine.businessEnsureContext;
// [J-J1 2026-11-10] Mialiko ya wafanyakazi (owner self-service).
exports.staffInviteCreate = businessEngine.staffInviteCreate;
exports.staffInviteAccept = businessEngine.staffInviteAccept;
exports.staffInviteRevoke = businessEngine.staffInviteRevoke;
exports.staffRemove = businessEngine.staffRemove;

// [STEP 3A-0] One server-authoritative POS sale and inventory adjustment path.
// Product.stock is mutated here only, inside Firestore transactions; the client
// receives an idempotent result and never writes transactional stock directly.
const inventoryAuthority = require('./inventory-authority');
exports.posSale = inventoryAuthority.posSale;
exports.posReturn = inventoryAuthority.posReturn;
exports.posRefund = inventoryAuthority.posRefund;
exports.posCreditAdjustment = inventoryAuthority.posCreditAdjustment;
exports.posVoid = inventoryAuthority.posVoid;
exports.posReceipt = inventoryAuthority.posReceipt;
exports.posReconcile = inventoryAuthority.posReconcile;
exports.inventoryAdjust = inventoryAuthority.inventoryAdjust;
exports.productVariantsSave = inventoryAuthority.productVariantsSave;
// [PHASE 3 2026-10-31] Online reservation (OFF by default; system_config/inventory).
exports.inventoryReserve = inventoryReservation.inventoryReserve;
exports.inventoryReleaseReservation = inventoryReservation.inventoryReleaseReservation;
exports.inventoryReconcile = inventoryReservation.inventoryReconcile;
exports.inventoryOrderCreated = inventoryReservation.inventoryOrderCreated;
exports.inventoryOrderUpdated = inventoryReservation.inventoryOrderUpdated;
exports.inventoryReservationSweep = inventoryReservation.inventoryReservationSweep;
Object.defineProperty(exports, '_inventoryReservationForTest', { enumerable: false, value: Object.assign({}, inventoryReservation._internal, { settlePesaPalPayment }) });

// POS-7 server-authoritative reports; projections are derived from existing POS authorities.
const reportingAuthority = require('./reporting-authority');
exports.posReports = reportingAuthority.posReports;

// [CREATIVE STUDIO] Server-authoritative ownership, immutable versions,
// publication moderation and privacy-bounded event aggregation.
const creativeEngine = require('./creative');
exports.creativeSaveDraft = creativeEngine.creativeSaveDraft;
exports.creativePublish = creativeEngine.creativePublish;

/* [2026-11-01] Idhini ya matangazo: admin pekee. Bila hizi, kila tangazo
   linabaki 'pending' na haliingii sokoni (MODERATION_NOT_APPROVED). */
exports.creativeModerationQueue = creativeEngine.creativeModerationQueue;
exports.creativeModerate = creativeEngine.creativeModerate;
exports.creativeTrackEvent = creativeEngine.creativeTrackEvent;

// Canonical campaign selection, temporary slot leases, frequency/cooldown
// enforcement and distinct delivery analytics for every placement.
const adsDeliveryEngine = require('./ads-delivery');
exports.adsRequestDelivery = adsDeliveryEngine.adsRequestDelivery;
exports.adsTrackDeliveryEvent = adsDeliveryEngine.adsTrackDeliveryEvent;
exports.adsUpdateCampaignDelivery = adsDeliveryEngine.adsUpdateCampaignDelivery;
exports.adsDeliverySweep = adsDeliveryEngine.adsDeliverySweep;

const negotiationEngine = require('./negotiation');
// [PHASE 2 P4] negotiationOrderAction hutumia injini ILIYOPO ya escrow (setter tu).
negotiationEngine.setEscrowEngine({ releaseOrderEscrow, getEscrowEvidence });
// [REQUEST ROUTING 2026-09] Injini ya kupeleka booking kwa mawakala
// waliostahili (offers + reassignment). Accept imo hapa index.js.
const routingEngine = require('./routing');
exports.deliveryRouteBooking = routingEngine.deliveryRouteBooking;
exports.deliveryOfferDecline = routingEngine.deliveryOfferDecline;
exports.deliveryRouteSweep = routingEngine.deliveryRouteSweep;
exports.deliveryOfferExpirySweep = routingEngine.deliveryOfferExpirySweep;
Object.defineProperty(exports, '_offerExpirySweepForTest', { enumerable: false, value: routingEngine._offerExpirySweepForTest });
exports.deliveryRouteRetry = routingEngine.deliveryRouteRetry;
exports.deliveryReportTransportFault = routingEngine.deliveryReportTransportFault;
exports.negotiationSendOffer = negotiationEngine.negotiationSendOffer;
exports.negotiationAction = negotiationEngine.negotiationAction;
// [DELIVERY FLOW 2026-09] Mtiririko wa uwasilishaji wa oda za majadiliano
// (paid → prepared → in_transit → delivered → confirmed). Server-authoritative.
exports.negotiationOrderAction = negotiationEngine.negotiationOrderAction;

// [REPAIR 2026-10] Server-only privileged admin actions with a permanent audit
// trail (admin_audit_log). Agent approval, account suspension, role grants,
// provider verification and listing moderation are no longer browser writes.
// [REPAIR 2026-10 Phase 5] Auction bids and Group Buy joins are server-authoritative.
const commerceModes = require('./commerce-modes');
exports.auctionPlaceBid = commerceModes.auctionPlaceBid;
exports.groupBuyJoin = commerceModes.groupBuyJoin;
exports.commerceModesSweep = commerceModes.commerceModesSweep;
exports.auctionFinalize = commerceModes.auctionFinalize;
// [FULL-AUCTION 2026-11] cancel + winner payment confirmation
exports.auctionCancel = commerceModes.auctionCancel;
exports.auctionConfirmPayment = commerceModes.auctionConfirmPayment;
// [R14] admin auction dashboard (admin-only callables, audited)
const auctionAdmin = require('./auction-admin');
exports.adminAuctionsList = auctionAdmin.adminAuctionsList;
exports.adminAuctionDetail = auctionAdmin.adminAuctionDetail;
exports.adminAuctionAction = auctionAdmin.adminAuctionAction;
// [R13-B] Live / Live Commerce / Mnada Live / Bei Kushuka Live, Stories, Group Soko
const liveCommerce = require('./live-commerce');
['liveCreate','liveStart','liveEnd','livePin','liveSetProducts','liveJoin','liveLeave','liveComment','liveModerate','liveReport','adminLiveRemove','liveLike','liveRemind','livePause','liveResume','liveSetVideo','livePing'].forEach(n => { exports[n] = liveCommerce[n]; });
// [R13-D] Bei Kushuka buyer queue (refs 1 & 2)
const priceDropQueue = require('./price-drop-queue');
['priceDropSubmit','priceDropMyRank','priceDropSettle'].forEach(n => { exports[n] = priceDropQueue[n]; });
const stories = require('./stories');
['storyCreate','storyView','storyReport','storyRemove','storyReact'].forEach(n => { exports[n] = stories[n]; });
const groupSoko = require('./group-soko');
['groupSokoCreate','groupSokoInvite','groupSokoAccept','groupSokoCapitalRecord','groupSokoCapitalConfirm','groupSokoPropose','groupSokoVote','groupSokoExecute','groupSokoPurchaseStep','groupSokoAttachProduct','groupSokoReport'].forEach(n => { exports[n] = groupSoko[n]; });
// [R16] owner setup checklist (booleans only, never secrets)
exports.adminSetupStatus = require('./setup-status').adminSetupStatus;
// [SEARCH 2026-11-14] catalogue search index (triggers + admin backfill)
const __searchIndex = require('./search-index');
exports.catalogSearchIndexProducts = __searchIndex.catalogSearchIndexProducts;
exports.catalogSearchIndexServices = __searchIndex.catalogSearchIndexServices;
exports.adminSearchBackfill = __searchIndex.adminSearchBackfill;
// [PILOT OPS 2026-11-14] money watch for admins + client error reports
const __ops = require('./pilot-ops');
exports.adminMoneyWatch = __ops.adminMoneyWatch;
exports.clientErrorReport = __ops.clientErrorReport;
// [R16] identity / business document verification (private documents, admin review, audit)
const verificationEngine = require('./verification');
['verificationSubmit','adminVerificationQueue','adminVerificationDocUrls','adminVerificationDecide'].forEach(n => { exports[n] = verificationEngine[n]; });
// [R16] Group Buy lifecycle + owner-selectable money policy (escrow_commit needs realMoneyApproved)
const groupBuyEngine = require('./group-buy');
['groupBuyCommitJoin','groupBuyLeave','groupBuyCancel','groupBuySettleNow','groupBuySweep','adminGroupBuyList','adminSetGroupBuyPolicy'].forEach(n => { exports[n] = groupBuyEngine[n]; });
// [R15] web push (FCM) on top of the in-app notification centre; sends only when SKH_PUSH_ENABLED=1
const pushEngine = require('./push');
['pushRegisterToken','pushUnregisterToken','pushSetPrefs','pushOnNotification'].forEach(n => { exports[n] = pushEngine[n]; });
// Test hook (emulator only): run the auction sweep now. Not a deployed function (not an onCall/onSchedule).
Object.defineProperty(exports, '_commerceSweepForTest', { enumerable: false, value: () => commerceModes._testing.sweepAuctions() });
const adminAuthority = require('./admin-authority');
exports.adminApproveAgent = adminAuthority.adminApproveAgent;
exports.adminRejectAgent = adminAuthority.adminRejectAgent;
exports.adminSetAgentStatus = adminAuthority.adminSetAgentStatus;
exports.adminSetAccountStatus = adminAuthority.adminSetAccountStatus;
exports.adminSetRole = adminAuthority.adminSetRole;
exports.adminSetVerification = adminAuthority.adminSetVerification;
exports.adminSetTrustBadge = adminAuthority.adminSetTrustBadge; // [R9] four distinct trust badges
exports.adminModerateListing = adminAuthority.adminModerateListing;
exports.adminAuditQuery = adminAuthority.adminAuditQuery;
exports.adminWhoAmI = adminAuthority.adminWhoAmI;
exports.adminSetEscrowPolicy = adminAuthority.adminSetEscrowPolicy;
// [REPAIR 2026-10 C4] Public user cards: other people are read from userCards,
// never from users/{id} (which now holds private data only for its owner).
const userCards = require('./user-cards');
exports.userCardSync = userCards.userCardSync;
exports.adminBackfillUserCards = userCards.adminBackfillUserCards;
Object.defineProperty(exports, '_userCardsForTest', { enumerable: false, value: userCards._testing });
// [REPAIR 2026-10 M7] Every change to system/* settings is copied to admin_audit_log.
const systemAudit = require('./system-audit');
/* [OD-5 + OD-11 2026-11-28] unified audit trail + rate-limit triggers (functions/audit-triggers.js) */
const auditTriggers = require('./audit-triggers');
exports.auditWalletLedger = auditTriggers.auditWalletLedger;
exports.auditEscrowHolds = auditTriggers.auditEscrowHolds;
exports.auditOrderState = auditTriggers.auditOrderState;
exports.supportRequestGuard = auditTriggers.supportRequestGuard;
exports.chatMessageRateGuard = auditTriggers.chatMessageRateGuard;
exports.systemConfigAudit = systemAudit.systemConfigAudit;
exports.announcementsAudit = systemAudit.announcementsAudit;
exports.adminMediaAudit = systemAudit.adminMediaAudit;
// [PHASE 9 B-18] signed admin edits of orders / products / users
exports.ordersAdminAudit = systemAudit.ordersAdminAudit;
exports.productsAdminAudit = systemAudit.productsAdminAudit;
exports.usersAdminAudit = systemAudit.usersAdminAudit;
// [REPAIR 2026-10 H7] Signed Cloudinary uploads (secret stays on the server).
const uploadSigning = require('./upload-signing');
exports.uploadSignature = uploadSigning.uploadSignature;
exports._pesapalGuardForTest = { pesapalLiveGuard, currentProjectId };
Object.defineProperty(exports, '_uploadSigningForTest', { enumerable: false, value: uploadSigning._testing });
Object.defineProperty(exports, '_systemAuditForTest', { enumerable: false, value: systemAudit._testing });

/* =====================================================================
 * [REPAIR 2026-10] PHASE 3 — SOKOPAY ESCROW POLICY, DELIVERY PROOF,
 * DISPUTES, PRICE REVIEW AND PAID ENTITLEMENTS
 * ---------------------------------------------------------------------
 * Escrow release policy (system/config.escrow — set by a Super Admin):
 *   1. Preferred: the BUYER confirms receipt (escrowRelease).
 *   2. Courier deliveries: deliveryComplete (Token C from the receiver).
 *   3. Seller/self delivery: the buyer gets a one-time delivery code
 *      (orderDeliveryCodeIssue) and gives it to the seller only on hand-over;
 *      the seller submits it (orderConfirmDelivery). The seller can never
 *      generate or view that code.
 *   4. Fallback auto-release only when `escrow.autoReleaseAfterDeliveryHours`
 *      is a positive number AND server delivery proof exists AND no dispute
 *      is open. If the setting is absent, there is NO automatic release.
 *   5. SokoPay links (no delivery tracking) auto-release only when
 *      `escrow.linkAutoReleaseHours` is set. Absent = buyer/admin release only.
 *   6. An open dispute freezes the funds until adminResolveDispute.
 * ===================================================================== */
const adminAuth = require('./admin-authority')._internal;

async function escrowConfig() {
    let e = {};
    try { const s = await db.doc('system/config').get(); e = (s.exists && (s.data() || {}).escrow) || {}; } catch (x) { e = {}; }
    const num = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
    return {
        autoReleaseAfterDeliveryHours: num(e.autoReleaseAfterDeliveryHours),
        linkAutoReleaseHours: num(e.linkAutoReleaseHours),
        disputeWindowHours: num(e.disputeWindowHours),
        deliveryCodeTtlHours: num(e.deliveryCodeTtlHours) || 168
    };
}
async function hasOpenDispute(kind, id) {
    const q = await db.collection('disputes').where('targetKey', '==', kind + '_' + id).limit(10).get();
    let open = false;
    q.forEach(d => { if (['open', 'under_review'].indexOf(String((d.data() || {}).status || '')) !== -1) open = true; });
    return open;
}

/* Buyer: get (or re-issue) the one-time delivery code for a paid order. */
exports.orderDeliveryCodeIssue = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const orderId = String((req.data || {}).orderId || '');
    if (!orderId || orderId.indexOf('/') !== -1) throw new HttpsError('invalid-argument', 'orderId inahitajika.');
    const snap = await db.doc('orders/' + orderId).get();
    if (!snap.exists) throw new HttpsError('not-found', 'Oda haipatikani.');
    const o = snap.data() || {};
    if (String(o.buyerId || '') !== auth.uid) throw new HttpsError('permission-denied', 'Mnunuzi pekee ndiye anapata namba ya kupokea.');
    if (['held', 'shipped', 'awaiting_pickup', 'in_transit'].indexOf(String(o.status || '')) === -1 || o.paymentVerified !== true) {
        throw new HttpsError('failed-precondition', 'Oda hii haiko kwenye escrow iliyothibitishwa (status: ' + o.status + ').');
    }
    const cfg = await escrowConfig();
    const code = custodyToken('DL-');
    const now = new Date();
    await db.doc('delivery_tokens/order_' + safeKey(orderId)).set({
        kind: 'order_delivery', orderId, participants: [auth.uid],
        tokenHash: custodyHash(code), tokenRef: custodyMaskToken(code), status: 'pending',
        createdAt: now.toISOString(), expiresAt: new Date(now.getTime() + cfg.deliveryCodeTtlHours * 3600000).toISOString(), attempts: 0
    });
    return { ok: true, code, expiresInHours: cfg.deliveryCodeTtlHours };
});

/* Seller/provider: confirm hand-over with the buyer's code (= delivery proof). */
exports.orderConfirmDelivery = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const d = req.data || {};
    const orderId = String(d.orderId || '');
    const code = String(d.code || '').trim().toUpperCase();
    if (!orderId || orderId.indexOf('/') !== -1 || !code) throw new HttpsError('invalid-argument', 'orderId na code zinahitajika.');
    const orderRef = db.doc('orders/' + orderId);
    const tokRef = db.doc('delivery_tokens/order_' + safeKey(orderId));
    const cfg = await escrowConfig();
    let result = null;
    await db.runTransaction(async (t) => {
        const os = await t.get(orderRef);
        if (!os.exists) throw new HttpsError('not-found', 'Oda haipatikani.');
        const o = os.data() || {};
        const isSeller = String(o.sellerId || '') === auth.uid || String(o.providerId || '') === auth.uid;
        if (!isSeller) throw new HttpsError('permission-denied', 'Muuzaji/mtoa huduma wa oda hii pekee.');
        if (String(o.buyerId || '') === auth.uid) throw new HttpsError('permission-denied', 'Mnunuzi hawezi kuthibitisha upande wa muuzaji.');
        if (['held', 'shipped', 'awaiting_pickup', 'in_transit'].indexOf(String(o.status || '')) === -1) {
            throw new HttpsError('failed-precondition', 'Oda haiko tayari kwa makabidhiano (status: ' + o.status + ').');
        }
        const ts = await t.get(tokRef);
        if (!ts.exists) throw new HttpsError('failed-precondition', 'Mnunuzi bado hajapata namba ya kupokea. Mwombe aifungue kwenye oda yake.');
        const tk = ts.data() || {};
        if (Number(tk.attempts || 0) >= 5) throw new HttpsError('resource-exhausted', 'Majaribio mengi mno. Mnunuzi atoe namba mpya.');
        if (tk.expiresAt && Date.parse(tk.expiresAt) < Date.now()) throw new HttpsError('deadline-exceeded', 'Namba imeisha muda. Mnunuzi atoe mpya.');
        if (tk.status !== 'pending' || custodyHash(code) !== tk.tokenHash) {
            t.update(tokRef, { attempts: FieldValue.increment(1), lastFailAt: new Date().toISOString() });
            result = { ok: false, reason: 'wrong_code' };
            return;
        }
        const now = new Date().toISOString();
        const eligible = cfg.autoReleaseAfterDeliveryHours ? new Date(Date.now() + cfg.autoReleaseAfterDeliveryHours * 3600000).toISOString() : null;
        t.update(tokRef, { status: 'used', usedAt: now, usedBy: auth.uid });
        t.update(orderRef, {
            status: 'delivered', deliveredAt: now, deliveryProofAt: now, deliveryProofBy: 'buyer_code',
            releaseEligibleAt: eligible, updatedAt: now
        });
        result = { ok: true, status: 'delivered', releaseEligibleAt: eligible };
    });
    if (!result.ok) throw new HttpsError('permission-denied', 'Namba ya kupokea si sahihi.');
    const o = (await orderRef.get()).data() || {};
    try {
        await db.collection('notifications').add({ userId: o.buyerId, title: 'Mzigo umekabidhiwa',
            body: 'Muuzaji amethibitisha makabidhiano kwa namba yako. Thibitisha kupokea au fungua mgogoro ikiwa kuna tatizo.',
            createdAt: new Date().toISOString(), read: false, type: 'order', orderId });
    } catch (e) { logBestEffort('orderConfirmDelivery.notify', e); }
    return result;
});

/* Buyer: confirm delivery with the code they received = release escrow. */
exports.confirmDelivery = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const d = req.data || {};
    const orderId = String(d.orderId || '');
    const code = String(d.code || '').trim().toUpperCase();
    if (!orderId || orderId.indexOf('/') !== -1 || !code) throw new HttpsError('invalid-argument', 'orderId na code zinahitajika.');
    const orderRef = db.doc('orders/' + orderId);
    const tokRef = db.doc('delivery_tokens/order_' + safeKey(orderId));
    const cfg = await escrowConfig();
    let result = null;
    await db.runTransaction(async (t) => {
        const os = await t.get(orderRef);
        if (!os.exists) throw new HttpsError('not-found', 'Oda haipatikani.');
        const o = os.data() || {};
        if (String(o.buyerId || '') !== auth.uid) throw new HttpsError('permission-denied', 'Mnunuzi pekee anayethibitisha kupokea.');
        if (['held', 'shipped', 'awaiting_pickup', 'in_transit'].indexOf(String(o.status || '')) === -1) {
            throw new HttpsError('failed-precondition', 'Oda haiko tayari kwa makabidhiano (status: ' + o.status + ').');
        }
        if (o.paymentVerified !== true) {
            throw new HttpsError('failed-precondition', 'Malipo hayajathibitishwa na server. Subiri uthibitisho wa malipo.');
        }
        const ts = await t.get(tokRef);
        if (!ts.exists) throw new HttpsError('failed-precondition', 'Namba ya kupokea haikupatikani. Omba mpya kwenye oda yako.');
        const tk = ts.data() || {};
        if (Number(tk.attempts || 0) >= 5) throw new HttpsError('resource-exhausted', 'Majaribio mengi mno. Omba namba mpya.');
        if (tk.expiresAt && Date.parse(tk.expiresAt) < Date.now()) throw new HttpsError('deadline-exceeded', 'Namba imeisha muda. Omba mpya.');
        if (tk.kind !== 'order_delivery' || tk.status !== 'pending' || custodyHash(code) !== tk.tokenHash) {
            t.update(tokRef, { attempts: FieldValue.increment(1), lastFailAt: new Date().toISOString() });
            result = { ok: false, reason: 'wrong_code' };
            return;
        }
        const now = new Date().toISOString();
        const eligible = cfg.autoReleaseAfterDeliveryHours ? new Date(Date.now() + cfg.autoReleaseAfterDeliveryHours * 3600000).toISOString() : null;
        t.update(tokRef, { status: 'used', usedAt: now, usedBy: auth.uid });
        t.update(orderRef, {
            status: 'delivered', deliveredAt: now, deliveryProofAt: now, deliveryProofBy: 'buyer_code',
            releaseEligibleAt: eligible, updatedAt: now
        });
        result = { ok: true, status: 'delivered', releaseEligibleAt: eligible };
    });
    if (!result.ok) throw new HttpsError('permission-denied', 'Namba ya kupokea si sahihi.');
    const o = (await orderRef.get()).data() || {};
    try {
        await db.collection('notifications').add({ userId: o.sellerId, title: 'Mteja amekabidhisha',
            body: 'Mnunuzi amethibitisha kupokea mzigo kwa namba yake. Fedha zitatolewa kwa mujibu wa sera.',
            createdAt: new Date().toISOString(), read: false, type: 'order', orderId });
    } catch (e) { logBestEffort('confirmDelivery.notify', e); }
    return result;
});

/* Buyer or seller opens a dispute: freezes escrow until an admin decides. */
exports.disputeOpen = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const d = req.data || {};
    const kind = d.linkId ? 'link' : 'order';
    const id = String(d.linkId || d.orderId || '');
    const reason = String(d.reason || '').trim().slice(0, 1000);
    if (!id || id.indexOf('/') !== -1) throw new HttpsError('invalid-argument', 'orderId au linkId inahitajika.');
    if (reason.length < 5) throw new HttpsError('invalid-argument', 'Eleza tatizo (angalau herufi 5).');
    const ref = db.doc((kind === 'order' ? 'orders/' : 'sokopay_links/') + id);
    const snap = await ref.get();
    if (!snap.exists) throw new HttpsError('not-found', 'Muamala haupatikani.');
    const x = snap.data() || {};
    const buyerId = String(x.buyerId || '');
    const sellerId = String(kind === 'order' ? (x.sellerId || '') : (x.userId || ''));
    if (auth.uid !== buyerId && auth.uid !== sellerId) throw new HttpsError('permission-denied', 'Mhusika wa muamala pekee.');
    const okStates = kind === 'order' ? ['held', 'shipped', 'awaiting_pickup', 'in_transit', 'delivered'] : ['held'];
    if (okStates.indexOf(String(x.status || '')) === -1) throw new HttpsError('failed-precondition', 'Mgogoro unafunguliwa tu fedha zikiwa escrow (status: ' + x.status + ').');
    const cfg = await escrowConfig();
    if (cfg.disputeWindowHours && x.deliveryProofAt && Date.now() - Date.parse(x.deliveryProofAt) > cfg.disputeWindowHours * 3600000) {
        throw new HttpsError('deadline-exceeded', 'Muda wa kufungua mgogoro umepita (saa ' + cfg.disputeWindowHours + ' baada ya makabidhiano).');
    }
    const disputeRef = db.collection('disputes').doc(kind + '_' + safeKey(id));
    const now = new Date().toISOString();
    await db.runTransaction(async (t) => {
        const ds = await t.get(disputeRef);
        if (ds.exists && ['open', 'under_review'].indexOf(String((ds.data() || {}).status)) !== -1) return;
        t.set(disputeRef, {
            targetKind: kind, targetId: id, targetKey: kind + '_' + id, buyerId, sellerId,
            openedBy: auth.uid, openedByRole: auth.uid === buyerId ? 'buyer' : 'seller', reason,
            amount: moneyOf(kind === 'order' ? x.amount : x.price), status: 'open', previousStatus: x.status || null,
            createdAt: now, updatedAt: now
        });
        t.update(ref, { status: 'disputed', disputeReason: reason, disputedAt: now, disputeId: disputeRef.id });
    });
    const other = auth.uid === buyerId ? sellerId : buyerId;
    try { await db.collection('notifications').add({ userId: other, title: 'Mgogoro umefunguliwa', body: 'Fedha zimesimamishwa kwenye escrow mpaka Admin atoe uamuzi. Sababu: ' + reason, createdAt: now, read: false, type: 'dispute' }); } catch (e) { logBestEffort('notify', e); }
    return { ok: true, disputeId: disputeRef.id };
});

/* Admin decision on a dispute — atomic payout from the server escrow hold. */
exports.adminResolveDispute = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    if (!isAdmin(req)) throw new HttpsError('permission-denied', 'Admin pekee.');
    const d = req.data || {};
    const kind = d.linkId ? 'link' : 'order';
    const id = String(d.linkId || d.orderId || '');
    const outcome = String(d.outcome || '');
    const reason = String(d.reason || '').trim();
    if (!id || id.indexOf('/') !== -1) throw new HttpsError('invalid-argument', 'orderId au linkId inahitajika.');
    if (['release_seller', 'refund_buyer', 'split'].indexOf(outcome) === -1) throw new HttpsError('invalid-argument', 'outcome: release_seller | refund_buyer | split');
    if (reason.length < 10) throw new HttpsError('invalid-argument', 'Andika sababu ya uamuzi (angalau herufi 10).');
    const ref = db.doc((kind === 'order' ? 'orders/' : 'sokopay_links/') + id);
    const snap = await ref.get();
    if (!snap.exists) throw new HttpsError('not-found', 'Muamala haupatikani.');
    const x = snap.data() || {};
    const ev = await getEscrowEvidence(kind, id, x, { recheckPesaPal: true });
    if (!ev.ok) throw evidenceError(ev);
    const total = moneyOf(ev.amount);
    let buyerAmt = outcome === 'refund_buyer' ? total : (outcome === 'release_seller' ? 0 : moneyOf(d.buyerAmount));
    if (!(buyerAmt >= 0) || buyerAmt > total + MONEY_EPS) throw new HttpsError('invalid-argument', 'Kiasi cha mnunuzi si sahihi (0 - ' + total + ').');
    const sellerAmt = Math.max(0, moneyOf(total - buyerAmt));
    const buyerUid = String(x.buyerId || '');
    const sellerUid = String(kind === 'order' ? x.sellerId : x.userId);
    const bdoc = await userDocFor(buyerUid);
    const sdoc = await userDocFor(sellerUid);
    if ((buyerAmt > 0 && !bdoc) || (sellerAmt > 0 && !sdoc)) throw new HttpsError('failed-precondition', 'Akaunti ya mhusika haipatikani.');
    const holdRef = db.collection(ESCROW_HOLDS).doc(ev.holdId);
    const disputeRef = db.collection('disputes').doc(kind + '_' + safeKey(id));
    const now = new Date().toISOString();
    let applied = false;
    let stockAction = null;
    await db.runTransaction(async (t) => {
        const hs = await t.get(holdRef);
        if (hs.exists && hs.data().released === true) return; // already paid out
        const cur = (await t.get(ref)).data() || {};
        if (['completed', 'refunded_by_admin', 'split_refund_resolved'].indexOf(String(cur.status || '')) !== -1) return;
        // [D-07 2026-11] Rudisha stoo kwa refund kamili ya bidhaa za kimwili — NDANI
        // ya tx hii na KABLA ya kuandika pesa (reads zote zilizotangulia). Guard ya
        // status hapo juu + stockRestoredAt ndani ya helper = mara MOJA tu.
        const stockRes = kind === 'order'
            ? await inventoryReservation._internal.disputeRefundStock(t, id, cur, { now, actorUid: auth.uid, outcome })
            : null;
        stockAction = stockRes ? stockRes.action : null;
        if (buyerAmt > 0) {
            t.set(db.doc('wallet_ledger/dispute_' + kind + '_' + safeKey(id) + '_buyer'), { userId: bdoc.id, callerUid: auth.uid, amountTSh: buyerAmt, type: 'refund', note: 'Uamuzi wa mgogoro: ' + reason.slice(0, 200), byAdmin: true, createdAt: now });
            t.update(db.doc('users/' + bdoc.id), { walletBalance: FieldValue.increment(buyerAmt) });
        }
        if (sellerAmt > 0) {
            t.set(db.doc('wallet_ledger/dispute_' + kind + '_' + safeKey(id) + '_seller'), { userId: sdoc.id, callerUid: auth.uid, amountTSh: sellerAmt, type: 'escrow_release', note: 'Uamuzi wa mgogoro: ' + reason.slice(0, 200), byAdmin: true, createdAt: now });
            t.update(db.doc('users/' + sdoc.id), { walletBalance: FieldValue.increment(sellerAmt) });
        }
        t.set(holdRef, Object.assign(hs.exists ? {} : (ev.hold || {}), { released: true, releasedAt: now, releasedFor: 'admin_dispute', releaseTrigger: 'admin_dispute', disputePaid: total }), { merge: true });
        const status = outcome === 'refund_buyer' ? 'refunded_by_admin' : (outcome === 'release_seller' ? 'completed' : 'split_refund_resolved');
        t.update(ref, { status, disputeResolvedAt: now, disputeWinner: outcome === 'split' ? 'split' : (outcome === 'refund_buyer' ? 'buyer' : 'seller'),
            buyerRefund: buyerAmt, sellerEarned: sellerAmt, completedAt: now, refundStatus: buyerAmt > 0 ? 'refunded_to_wallet' : null,
            // [D-07] alama ya stoo (RESTOCKED / RELEASED / SKIPPED_*) kutoka helper.
            ...(stockRes && stockRes.orderPatch ? stockRes.orderPatch : {}) });
        t.set(disputeRef, { targetKind: kind, targetId: id, targetKey: kind + '_' + id, buyerId: buyerUid, sellerId: sellerUid,
            status: 'resolved', outcome, buyerAmount: buyerAmt, sellerAmount: sellerAmt, resolvedBy: auth.uid, resolvedAt: now, resolutionReason: reason, updatedAt: now }, { merge: true });
        t.set(db.collection('admin_audit_log').doc(), adminAuth.auditEntry(req, 'DISPUTE_RESOLVED', { kind, id }, { outcome, buyerAmt, sellerAmt, total, reason }));
        applied = true;
    });
    if (!applied) return { ok: true, already: true };
    for (const [uid, amt, who] of [[buyerUid, buyerAmt, 'mnunuzi'], [sellerUid, sellerAmt, 'muuzaji']]) {
        try { await db.collection('notifications').add({ userId: uid, title: 'Uamuzi wa mgogoro', body: 'Admin ametoa uamuzi. Kiasi kwako (' + who + '): TSh ' + amt.toLocaleString() + '. Sababu: ' + reason.slice(0, 200), createdAt: now, read: false, type: 'dispute' }); } catch (e) { logBestEffort('notify', e); }
    }
    return { ok: true, outcome, buyerAmount: buyerAmt, sellerAmount: sellerAmt, stockAction };
});

/* [PHASE 3 2026-10-31] T6 — admin decision on a PAID order whose goods were not
 * secured (late payment without stock, unresolved variant...). Exactly one of:
 *   fulfil: stock is back -> reserve+commit atomically, order goes to 'held'.
 *   refund: escrow hold -> buyer wallet ONCE (deterministic wallet_ledger id,
 *           refunds/online_<id> record, hold marked released, audit entry).
 * A provider (PesaPal / mobile money) refund API is NOT used: none is
 * integrated or verified; that decision belongs to the owner. */
exports.adminPaymentReviewResolve = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    if (!isAdmin(req)) throw new HttpsError('permission-denied', 'Admin pekee.');
    const d = req.data || {};
    const orderId = String(d.orderId || '');
    const action = String(d.action || '');
    const reason = String(d.reason || '').trim();
    if (!orderId || orderId.indexOf('/') !== -1) throw new HttpsError('invalid-argument', 'orderId inahitajika.');
    if (['refund', 'fulfil'].indexOf(action) === -1) throw new HttpsError('invalid-argument', 'action: refund | fulfil');
    if (reason.length < 10) throw new HttpsError('invalid-argument', 'Andika sababu (angalau herufi 10).');
    const ref = db.doc('orders/' + orderId);
    const first = await ref.get();
    if (!first.exists) throw new HttpsError('not-found', 'Oda haipo.');
    const o0 = first.data() || {};
    if (o0.inventoryReviewState === 'REFUNDED' || o0.inventoryReviewState === 'RESOLVED_FULFILLED') return { ok: true, already: true, state: o0.inventoryReviewState };
    if (!stockCore.escrowReleaseBlocked(o0)) throw new HttpsError('failed-precondition', 'Oda haiko kwenye ukaguzi.');
    const holdRef = db.collection(ESCROW_HOLDS).doc('order_' + orderId);
    const reviewRef = db.collection('payment_reviews').doc(stockCore.ids.review(orderId));
    const now = new Date().toISOString();
    let result = null;
    if (action === 'fulfil') {
        const cfg = Object.assign({}, await inventoryReservation._internal.loadConfig(), { mode: 'all' });
        await db.runTransaction(async (t) => {
            const cur = (await t.get(ref)).data() || {};
            if (['NEEDS_REVIEW', 'REFUND_PENDING'].indexOf(cur.inventoryReviewState) === -1) { result = { ok: true, already: true, state: cur.inventoryReviewState }; return; }
            const hs = await t.get(holdRef);
            if (!hs.exists || hs.data().released === true) throw new HttpsError('failed-precondition', 'Hakuna escrow hai ya oda hii.');
            const state = await inventoryReservation._internal.settlementPrepare(t, [{ id: orderId, data: cur }], cfg);
            const r = inventoryReservation._internal.settlementDecide(state, orderId, cur, now);
            if (r.action !== 'COMMITTED') throw new HttpsError('failed-precondition', 'Stock bado haitoshi (' + (r.reason || r.action) + ').');
            inventoryReservation._internal.settlementFlush(t, state, now);
            stockCore.assertTransition('review', cur.inventoryReviewState, 'RESOLVED_FULFILLED');
            t.update(ref, Object.assign({}, r.orderPatch, { status: 'held', heldAt: now, deliveryStatus: 'held', inventoryReviewState: 'RESOLVED_FULFILLED', reviewResolvedAt: now, reviewResolvedBy: auth.uid, updatedAt: now }));
            t.set(holdRef, { blocked: false, unblockedAt: now, unblockedBy: auth.uid }, { merge: true });
            t.set(reviewRef, { state: 'RESOLVED_FULFILLED', resolvedBy: auth.uid, resolvedAt: now, resolutionReason: reason, updatedAt: now }, { merge: true });
            t.set(db.collection('admin_audit_log').doc(), adminAuth.auditEntry(req, 'PAYMENT_REVIEW_FULFILLED', { kind: 'order', id: orderId }, { reason }));
            result = { ok: true, state: 'RESOLVED_FULFILLED' };
        });
        return result;
    }
    const buyerUid = String(o0.buyerId || '');
    const bdoc = await userDocFor(buyerUid);
    if (!bdoc) throw new HttpsError('failed-precondition', 'Akaunti ya mnunuzi haipatikani.');
    const refundRef = db.collection('refunds').doc(stockCore.ids.refund(orderId));
    const ledgerRef = db.doc('wallet_ledger/' + stockCore.ids.refundLedger(orderId));
    await db.runTransaction(async (t) => {
        const cur = (await t.get(ref)).data() || {};
        const ls = await t.get(ledgerRef);
        const rs = await t.get(refundRef);
        const hs = await t.get(holdRef);
        if (ls.exists || (rs.exists && rs.data().status === 'COMPLETED') || cur.inventoryReviewState === 'REFUNDED') { result = { ok: true, already: true, state: 'REFUNDED' }; return; }
        if (['NEEDS_REVIEW', 'REFUND_PENDING', 'REFUND_FAILED'].indexOf(cur.inventoryReviewState) === -1) throw new HttpsError('failed-precondition', 'Oda haiko kwenye ukaguzi.');
        if (!hs.exists || hs.data().released === true) throw new HttpsError('failed-precondition', 'Hakuna escrow hai ya kurudisha.');
        const hold = hs.data() || {};
        if (String(hold.payerUid || '') !== buyerUid) throw new HttpsError('failed-precondition', 'Mlipaji wa escrow si mnunuzi wa oda.');
        const amount = moneyOf(hold.amount);
        if (!(amount > 0)) throw new HttpsError('failed-precondition', 'Kiasi cha escrow si sahihi.');
        let from = cur.inventoryReviewState;
        if (from === 'NEEDS_REVIEW') from = stockCore.assertTransition('review', 'NEEDS_REVIEW', 'REFUND_PENDING');
        if (from === 'REFUND_FAILED') from = stockCore.assertTransition('review', 'REFUND_FAILED', 'REFUND_PENDING');
        stockCore.assertTransition('review', from, 'REFUNDED');
        t.create(ledgerRef, { userId: bdoc.id, callerUid: auth.uid, amountTSh: amount, type: 'refund', orderId,
            note: 'Refund: oda ililipwa bila stock (' + String(cur.inventoryReviewReason || '') + '). ' + reason.slice(0, 160), byAdmin: true, createdAt: now });
        t.update(db.doc('users/' + bdoc.id), { walletBalance: FieldValue.increment(amount) });
        t.set(holdRef, { released: true, releasedAt: now, releasedFor: 'late_payment_refund', releaseTrigger: 'admin_payment_review', refundedAmount: amount }, { merge: true });
        t.set(refundRef, { refundId: refundRef.id, orderId, buyerId: buyerUid, amount, method: 'wallet', status: 'COMPLETED',
            ledgerId: ledgerRef.id, reason, createdBy: auth.uid, createdAt: rs.exists ? (rs.data().createdAt || now) : now, completedAt: now });
        t.update(ref, { status: 'cancelled_not_fulfilled', inventoryReviewState: 'REFUNDED', refundStatus: 'refunded_to_wallet',
            refundedAt: now, buyerRefund: amount, refundId: refundRef.id, reviewResolvedAt: now, reviewResolvedBy: auth.uid, updatedAt: now });
        t.set(reviewRef, { state: 'REFUNDED', refundId: refundRef.id, resolvedBy: auth.uid, resolvedAt: now, resolutionReason: reason, updatedAt: now }, { merge: true });
        t.set(db.collection('admin_audit_log').doc(), adminAuth.auditEntry(req, 'PAYMENT_REVIEW_REFUNDED', { kind: 'order', id: orderId }, { amount, reason }));
        result = { ok: true, state: 'REFUNDED', amount };
    });
    if (result && result.ok && !result.already) {
        try { await db.collection('notifications').doc('refund_late_' + safeKey(orderId)).set({ userId: buyerUid, type: 'refund', system: true, title: 'Refund ya oda', body: 'Oda yako haikuweza kutimizwa kwa sababu ya stock. TSh ' + Number(result.amount).toLocaleString() + ' zimerudishwa kwenye wallet yako.', createdAt: now, read: false }); } catch (e) { logBestEffort('refund.notify', e); }
    }
    return result;
});

/* Admin approves the price of an order held in 'price_review', then settles. */
exports.adminApproveOrderPrice = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    if (!isAdmin(req)) throw new HttpsError('permission-denied', 'Admin pekee.');
    const d = req.data || {};
    const orderId = String(d.orderId || '');
    const reason = String(d.reason || '').trim();
    if (!orderId || orderId.indexOf('/') !== -1) throw new HttpsError('invalid-argument', 'orderId inahitajika.');
    if (reason.length < 10) throw new HttpsError('invalid-argument', 'Andika sababu (angalau herufi 10).');
    const ref = db.doc('orders/' + orderId);
    const s = await ref.get();
    if (!s.exists) throw new HttpsError('not-found', 'Oda haipatikani.');
    const o = s.data() || {};
    if (o.paymentStatus !== 'price_review') throw new HttpsError('failed-precondition', 'Oda haiko kwenye ukaguzi wa bei.');
    const now = new Date().toISOString();
    const auditId = await adminAuth.writeAudit(req, 'ORDER_PRICE_APPROVED', { kind: 'order', id: orderId }, { amount: moneyOf(o.amount), reason });
    await ref.update({ priceApprovedBy: auth.uid, priceApprovedAt: now, priceApprovedAmount: moneyOf(o.amount), priceApprovalReason: reason,
        priceApprovalAuditId: auditId, paymentStatus: 'verification_pending' });
    let settled = [];
    const tid = String(o.pesapalTrackingId || o.transactionId || o.paymentRef || '');
    if (tid) {
        const tx = await ppVerifyTransaction(tid);
        if (tx.paid) settled = (await settlePesaPalPayment(tx, 'admin_price_review')).settled;
    }
    return { ok: true, settled });
});

/* Generic admin refund for a paid order — releases escrow to buyer wallet. */
exports.refundOrder = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    if (!isAdmin(req)) throw new HttpsError('permission-denied', 'Admin pekee.');
    const d = req.data || {};
    const orderId = String(d.orderId || '');
    const reason = String(d.reason || '').trim();
    if (!orderId || orderId.indexOf('/') !== -1) throw new HttpsError('invalid-argument', 'orderId inahitajika.');
    if (reason.length < 10) throw new HttpsError('invalid-argument', 'Andika sababu (angalau herufi 10).');
    const ref = db.doc('orders/' + orderId);
    const s = await ref.get();
    if (!s.exists) throw new HttpsError('not-found', 'Oda haipatikani.');
    const o = s.data() || {};
    if (o.paymentVerified !== true) throw new HttpsError('failed-precondition', 'Malipo hayajathibitishwa — haiwezi kurudishwa.');
    const holdRef = db.collection(ESCROW_HOLDS).doc('order_' + orderId);
    const hs = await holdRef.get();
    if (!hs.exists) throw new HttpsError('failed-precondition', 'Hakuna escrow hold ya oda hii.');
    const hold = hs.data() || {};
    if (hold.released === true) throw new HttpsError('failed-precondition', 'Escrow hii tayari imetolewa; haiwezi kurudishwa tena.');
    const buyerUid = String(o.buyerId || '');
    if (String(hold.payerUid || '') !== buyerUid) throw new HttpsError('failed-precondition', 'Mlipaji wa escrow si mnunuzi wa oda.');
    const amount = moneyOf(hold.amount);
    if (!(amount > 0)) throw new HttpsError('failed-precondition', 'Kiasi cha escrow si sahihi.');
    const bdoc = await userDocFor(buyerUid);
    if (!bdoc) throw new HttpsError('failed-precondition', 'Akaunti ya mnunuzi haipatikani.');
    const now = new Date().toISOString();
    const refundRef = db.collection('refunds').doc(stockCore.ids.refund(orderId));
    const ledgerRef = db.doc('wallet_ledger/' + stockCore.ids.refundLedger(orderId));
    let result = null;
    await db.runTransaction(async (t) => {
        const ls = await t.get(ledgerRef);
        const rs = await t.get(refundRef);
        const curHold = await t.get(holdRef);
        if (ls.exists || (rs.exists && rs.data().status === 'COMPLETED') || curHold.data()?.released === true) {
            result = { ok: true, already: true, state: 'REFUNDED' };
            return;
        }
        if (curHold.data()?.released === true) throw new HttpsError('failed-precondition', 'Escrow hii tayari imetolewa.');
        t.create(ledgerRef, { userId: bdoc.id, callerUid: auth.uid, amountTSh: amount, type: 'refund', orderId,
            note: 'Admin refund: ' + reason.slice(0, 200), byAdmin: true, createdAt: now });
        t.update(db.doc('users/' + bdoc.id), { walletBalance: FieldValue.increment(amount) });
        t.set(holdRef, { released: true, releasedAt: now, releasedFor: 'admin_refund', releaseTrigger: 'admin_refund', refundedAmount: amount }, { merge: true });
        t.set(refundRef, { refundId: refundRef.id, orderId, buyerId: buyerUid, amount, method: 'wallet', status: 'COMPLETED',
            ledgerId: ledgerRef.id, reason, createdBy: auth.uid, createdAt: now, completedAt: now });
        t.update(ref, { status: 'cancelled_not_fulfilled', refundStatus: 'refunded_to_wallet',
            refundedAt: now, buyerRefund: amount, refundId: refundRef.id, updatedAt: now });
        t.set(db.collection('admin_audit_log').doc(), adminAuth.auditEntry(req, 'ORDER_REFUNDED', { kind: 'order', id: orderId }, { amount, reason }));
        result = { ok: true, state: 'REFUNDED', amount };
    });
    if (result && result.ok && !result.already) {
        try { await db.collection('notifications').doc('refund_admin_' + safeKey(orderId)).set({ userId: buyerUid, type: 'refund', system: true, title: 'Refund ya oda', body: 'Admin ametoa uamuzi wa kurudisha TSh ' + Number(result.amount).toLocaleString() + ' kwenye wallet yako. Sababu: ' + reason.slice(0, 160), createdAt: now, read: false }); } catch (e) { logBestEffort('refund.notify', e); }
    }
    return result;
});

/* ---------------------------------------------------------------------
 * PAID ENTITLEMENTS — boost, subscription, agent fee, serious deposit.
 * The server checks the admin fee switch; when a fee applies it verifies the
 * PesaPal transaction (paid, caller started it, amount >= server price, not
 * reused) before granting. The browser no longer writes these flags.
 * ------------------------------------------------------------------- */
async function consumePesaPal(tid, uid, minAmount, target) {
    const tx = await ppVerifyTransaction(tid);
    if (!tx.paid) throw new HttpsError('failed-precondition', 'Malipo ya PesaPal hayajathibitishwa (' + (tx.reason || 'not_paid') + ').');
    const initUid = await ppInitiatorUid(tx);
    if (initUid && initUid !== uid) throw new HttpsError('permission-denied', 'Muamala huu wa PesaPal si wako.');
    if (tx.amount + MONEY_EPS < minAmount) throw new HttpsError('failed-precondition', 'Kiasi kilicholipwa (TSh ' + tx.amount + ') ni pungufu ya bei (TSh ' + minAmount + ').');
    const usageRef = db.collection(ESCROW_HOLDS).doc('pptx_' + safeKey(tx.trackingId));
    await db.runTransaction(async (t) => {
        const u = await t.get(usageRef);
        const usage = u.exists ? (u.data() || {}) : {};
        const targets = Array.isArray(usage.targets) ? usage.targets : [];
        if (targets.indexOf(target) !== -1) return; // idempotent re-grant
        if (Number(usage.usedAmount || 0) + minAmount > tx.amount + MONEY_EPS) throw new HttpsError('failed-precondition', 'Muamala huu wa PesaPal tayari umetumika.');
        t.set(usageRef, { kind: 'pesapal_tx', trackingId: tx.trackingId, paidAmount: tx.amount, usedAmount: Number(usage.usedAmount || 0) + minAmount,
            targets: targets.concat([target]), updatedAt: new Date().toISOString() }, { merge: true });
    });
    return tx;
}
/* [2026-10-31] Seller account lifecycle: temporary <-> permanent on the SAME account.
 * Server-only (rules stop the browser from self-promoting). The uid, businessId,
 * storeId, products, services, inventory, orders, reviews and wallet are untouched;
 * only sellerType/productLimit change, with a status history entry and an audit row.
 * Requirement enforced: an active subscription when the subscription fee is ON
 * (paymentGate('subscription')) - the rule the UI already states. Identity
 * verification is reported (pendingVerification) but not invented as a legal rule. */
const businessCore = require('./shared/business-context-core');
exports.sellerLifecycleChange = onCall({ region: REGION }, async (req) => {
    if (!req.auth) throw new HttpsError('unauthenticated', 'Ingia kwanza.');
    const target = String((req.data || {}).target || '').toLowerCase();
    const u = await userDocFor(req.auth.uid);
    if (!u) throw new HttpsError('not-found', 'Akaunti haipatikani.');
    const subscriptionRequired = await paymentGate('subscription');
    // Configurable verification (server-only doc; absent = nothing required, gaps only reported).
    const vcSnap = await db.doc('system_config/seller_verification').get();
    const verificationConfig = vcSnap.exists ? (vcSnap.data() || {}) : null;
    const nowIso = new Date().toISOString();
    let result;
    await db.runTransaction(async t => {
        const ref = db.doc('users/' + u.id);
        const snap = await t.get(ref);
        const profile = snap.data() || {};
        const subscriptionActive = profile.isSubscribed === true && String(profile.subscriptionValidUntil || '') > nowIso;
        const plan = businessCore.planSellerLifecycleChange({ profile, target, subscriptionRequired, subscriptionActive, verificationConfig });
        if (!plan.ok) throw new HttpsError('failed-precondition', plan.error + (plan.verificationUnmet && plan.verificationUnmet.length ? ': ' + plan.verificationUnmet.join(',') : ''));
        if (plan.noop) { result = { ok: true, already: true, sellerType: plan.to }; return; }
        const entry = { from: plan.from, to: plan.to, at: nowIso, by: req.auth.uid, reason: 'self_service', subscriptionRequired, subscriptionActive };
        const history = (Array.isArray(profile.sellerStatusHistory) ? profile.sellerStatusHistory : []).slice(-49).concat([entry]);
        t.update(ref, {
            sellerType: plan.to,
            isTemporaryStore: plan.to === 'temporary',
            productLimit: plan.limits.productLimit,
            sellerStatusHistory: history,
            sellerLifecycleUpdatedAt: nowIso
        });
        t.set(db.collection('seller_lifecycle_log').doc(), Object.assign({ uid: req.auth.uid, userDocId: u.id }, entry, { pendingVerification: plan.pendingVerification || [] }));
        result = { ok: true, from: plan.from, sellerType: plan.to, productLimit: plan.limits.productLimit, pendingVerification: plan.pendingVerification || [] };
    });
    return result;
});

exports.entitlementGrant = onCall({ region: REGION }, async (req) => {
    const auth = requireAuth(req);
    const d = req.data || {};
    const kind = String(d.kind || '');
    const tid = String(d.orderTrackingId || '').trim();
    const now = new Date();
    const nowIso = now.toISOString();
    if (kind === 'boost') {
        const col = String(d.collectionName || '');
        if (['products', 'services'].indexOf(col) === -1) throw new HttpsError('invalid-argument', 'collectionName: products | services');
        const id = String(d.itemId || '');
        if (!id || id.indexOf('/') !== -1) throw new HttpsError('invalid-argument', 'itemId inahitajika.');
        const ref = db.doc(col + '/' + id);
        const s = await ref.get();
        if (!s.exists) throw new HttpsError('not-found', 'Tangazo halipo.');
        const it = s.data() || {};
        if (String(it.userId || '') !== auth.uid && String(it.managedByAgentUid || '') !== auth.uid) throw new HttpsError('permission-denied', 'Unaweza ku-boost tangazo lako tu.');
        const views = Math.min(1000000, Math.max(100, parseInt(d.targetViews, 10) || 1000));
        const days = Math.min(90, Math.max(1, parseInt(d.boostDays, 10) || (col === 'products' ? 3 : 7)));
        const price = boostPrice(col, views, days);
        if (await paymentGate('boost')) {
            if (!tid) throw new HttpsError('failed-precondition', 'Boost inahitaji malipo ya PesaPal (orderTrackingId).');
            await consumePesaPal(tid, auth.uid, price, 'boost_' + col + '_' + id + '_' + safeKey(tid));
        }
        await ref.update({ isBoosted: true, boostTargetViews: views, boostedViewsCount: 0, boostDays: days, boostedAt: nowIso,
            boostExpiresAt: new Date(now.getTime() + days * 86400000).toISOString(), boostPaidRef: tid || null, boostPrice: price });
        return { ok: true, price, views, days };
    }
    if (kind === 'subscription') {
        const title = String(d.title || '').toUpperCase();
        const price = SUBSCRIPTION_PRICES[title];
        if (!price) throw new HttpsError('invalid-argument', 'Kifurushi hakijulikani.');
        if (await paymentGate('subscription')) {
            if (!tid) throw new HttpsError('failed-precondition', 'Kifurushi kinahitaji malipo ya PesaPal.');
            await consumePesaPal(tid, auth.uid, price, 'sub_' + auth.uid + '_' + safeKey(tid));
        }
        const until = new Date(now.getTime());
        if (title.indexOf('YEAR') !== -1) until.setFullYear(until.getFullYear() + 1); else until.setMonth(until.getMonth() + 1);
        const u = await userDocFor(auth.uid);
        if (!u) throw new HttpsError('not-found', 'Akaunti haipatikani.');
        await db.doc('users/' + u.id).update({ isSubscribed: true, subscriptionType: title, subscriptionValidUntil: until.toISOString(), subStatus: 'Active', subscriptionPaidRef: tid || null });
        return { ok: true, title, validUntil: until.toISOString() };
    }
    if (kind === 'agent_registration') {
        const agentDocId = String(d.agentDocId || '');
        if (!agentDocId || agentDocId.indexOf('/') !== -1) throw new HttpsError('invalid-argument', 'agentDocId inahitajika.');
        const ref = db.doc('agents/' + agentDocId);
        const s = await ref.get();
        if (!s.exists || String((s.data() || {}).userId || '') !== auth.uid) throw new HttpsError('permission-denied', 'Ombi hili si lako.');
        const fee = Number(process.env.AGENT_REG_FEE || 3100);
        if (!(await paymentGate('agent_registration'))) return { ok: true, free: true };
        if (!tid) throw new HttpsError('failed-precondition', 'Ada ya wakala inahitaji malipo ya PesaPal.');
        await consumePesaPal(tid, auth.uid, fee, 'agentfee_' + agentDocId);
        await ref.update({ isPaid: true, paymentStatus: 'paid', paidAt: nowIso, paymentRef: tid, verifiedPaymentRef: tid });
        return { ok: true, paid: true };
    }
    if (kind === 'deposit_item') {
        const itemId = String(d.itemId || '');
        if (!itemId || itemId.indexOf('/') !== -1) throw new HttpsError('invalid-argument', 'itemId inahitajika.');
        const fee = Number(process.env.SERIOUS_DEPOSIT_FEE || 1300);
        const depId = auth.uid + '_' + itemId;
        if (!(await paymentGate('deposit'))) {
            await db.doc('serious_deposits/' + depId).set({ uid: auth.uid, itemId, hasActiveDeposit: true, verified: true, verifiedBy: 'free_mode', amountPaid: 0, verifiedAt: nowIso }, { merge: true });
            return { ok: true, free: true };
        }
        if (!tid) throw new HttpsError('failed-precondition', 'Deposit inahitaji malipo ya PesaPal.');
        const tx = await consumePesaPal(tid, auth.uid, fee, 'deposit_' + depId);
        await db.doc('serious_deposits/' + depId).set({ uid: auth.uid, itemId, hasActiveDeposit: true, verified: true, verifiedBy: 'pesapal', amountPaid: fee,
            verifiedAmount: tx.amount, transactionId: tid, verifiedAt: nowIso, date: nowIso }, { merge: true });
        return { ok: true, paid: true };
    }
    throw new HttpsError('invalid-argument', 'kind: boost | subscription | agent_registration | deposit_item');
});

// [SRV-10] give every wrapped callable its export name for structured logs (no behaviour change).
require('./errors').labelCallables(exports);

// [SOKOHURU 2026-11-21] Launch scope: money-moving features answer FEATURE_DISABLED on the server while
// system/launch (or SKH_LAUNCH_SCOPE=sokohuru) keeps them off. Original handlers run unchanged when on.
require('./launch-gates').applyLaunchGates(exports);
