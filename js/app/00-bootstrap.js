/* ==== js/app/00-bootstrap.js ==== */
// SOKOHAI core runtime (Phase 2 refactor).
// Ina: Firebase imports, config, auth/db, bridges, na SHARED STATE `skh`.
// Faili zote za feature (01..24) zinaimportia `skh` kutoka hapa.
// Mutable state & helpers zote za kiwango cha juu zimehamia kwenye `skh` object.

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getAuth, connectAuthEmulator, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signInWithCustomToken, signOut, updateProfile, updatePassword, signInWithPopup, GoogleAuthProvider, EmailAuthProvider, linkWithCredential, sendPasswordResetEmail, sendEmailVerification, verifyPasswordResetCode, confirmPasswordReset } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { getFirestore, connectFirestoreEmulator, collection, addDoc, onSnapshot, query, orderBy, limit, where, updateDoc, doc, increment, arrayUnion, arrayRemove, getDocs, getDoc, getCountFromServer, startAfter, setDoc, deleteDoc, runTransaction, writeBatch, serverTimestamp, deleteField, documentId } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";
import { getFunctions, httpsCallable, httpsCallableFromURL } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-functions.js";
import { initializeAppCheck, ReCaptchaEnterpriseProvider, getToken } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app-check.js";
import '../../shared/search-dictionary.js'; // [SEARCH-INTEL 2026-11-21] globalThis.SKHSearchDictionary (language data)
import '../../shared/search-tokens.js'; // [SEARCH 2026-11-14] globalThis.SKHSearchTokens
import '../../shared/location-core.js'; // [LOCATION 2026-11-21] globalThis.SKHLocationCore (one set of location rules)
import '../../shared/delivery-destination-core.js'; // [PART 5B-3 2026-11-25] globalThis.SKHDestinationCore (one destination check for every ride writer)

import '../../shared/search-engine.js'; // [SEARCH-INTEL 2026-11-21] globalThis.SKHSearchEngine (understanding + ranking)
import '../../shared/canonical-ownership-core.js'; // [IDENTITY-RECOVERY 2026-12-25] globalThis.SKHCanonicalOwnership (canonical UID ownership + legacy merge)
import '../../shared/seo-paths.js'; // [SEO 2026-11-21] globalThis.SKHSeoPaths (crawlable listing URLs)
import { categoryFilterValues, categoryMatches, canonicalCategoryId, categoryInfo, buyerSubcategories, buyerProductCategories, legacySubcategoriesFor, categoryLabel } from '../../shared/category-filter-core.mjs';
import { buildMarketplaceSections, boostEligibility, MARKET_RANKING_VERSION } from './39-market-ranking.js';
import { psRatingDisplay } from './39-showcase-logic.js';
import { createPublicFeedCache, installMarketplaceNetworkRecovery, readFeedRowsForRefresh } from '../../shared/public-feed-cache.mjs';
import { buildProductWrite, validateProduct, filterProducts, scoreProduct, productEligible, publicationStatus, availabilityStatus, normalizeVariants, normalizeConcreteVariantCombinations, normalizeTaxonomyMetadata, normalizeProductUploadData, resolveVariantImages, PRODUCT_SCHEMA_VERSION } from './39-product-core.js';

const skh = {};
// [REMEDIATION R4] one canonical category identity for feed, filters and images.
skh.categoryFilterValues = categoryFilterValues;
skh.categoryMatches = categoryMatches;
skh.canonicalCategoryId = canonicalCategoryId;
skh.categoryInfo = categoryInfo;
skh.buyerSubcategories = buyerSubcategories;
skh.buyerProductCategories = function () { return buyerProductCategories(Object.keys(skh.advancedCategories || {})); };
skh.legacySubcategoriesFor = function (cat) { return legacySubcategoriesFor(cat, skh.advancedCategories); };
skh.categoryLabel = categoryLabel;
// Canonical Product Foundation service; existing screens reuse this one interface.
skh.buildProductWrite = buildProductWrite;
skh.normalizeTaxonomyMetadata = normalizeTaxonomyMetadata;
skh.validateProduct = validateProduct;
skh.filterProducts = filterProducts;
skh.scoreProduct = scoreProduct;
skh.productEligible = productEligible;
skh.psRatingDisplay = psRatingDisplay;
skh.productPublicationStatus = publicationStatus;
skh.productAvailabilityStatus = availabilityStatus;
skh.normalizeProductVariants = normalizeVariants;
skh.normalizeConcreteVariantCombinations = normalizeConcreteVariantCombinations;
skh.normalizeProductUploadData = normalizeProductUploadData;
skh.resolveVariantImages = resolveVariantImages;
skh.PRODUCT_SCHEMA_VERSION = PRODUCT_SCHEMA_VERSION;

// Mirror ya Firebase imports -> skh (faili za feature zinazifikia kupitia skh)
skh.initializeApp = initializeApp;
skh.getAuth = getAuth;
skh.onAuthStateChanged = onAuthStateChanged;
skh.signInWithEmailAndPassword = signInWithEmailAndPassword;
skh.createUserWithEmailAndPassword = createUserWithEmailAndPassword;
skh.signInWithCustomToken = signInWithCustomToken;
skh.signOut = signOut;
skh.updateProfile = updateProfile;
skh.updatePassword = updatePassword;
skh.signInWithPopup = signInWithPopup;
skh.GoogleAuthProvider = GoogleAuthProvider;
skh.EmailAuthProvider = EmailAuthProvider;
skh.linkWithCredential = linkWithCredential;
skh.sendPasswordResetEmail = sendPasswordResetEmail;
skh.verifyPasswordResetCode = verifyPasswordResetCode;   // [R15] in-app password reset
skh.confirmPasswordReset = confirmPasswordReset;
skh.sendEmailVerification = sendEmailVerification;
skh.getFirestore = getFirestore;
skh.collection = collection;
skh.addDoc = addDoc;
skh.onSnapshot = onSnapshot;
skh.query = query;
skh.orderBy = orderBy;
skh.limit = limit;
skh.where = where;
skh.documentId = documentId;
skh.updateDoc = updateDoc;
skh.doc = doc;
skh.increment = increment;
skh.arrayUnion = arrayUnion;
skh.arrayRemove = arrayRemove;
skh.getDocs = getDocs;
skh.getDoc = getDoc;
skh.getCountFromServer = getCountFromServer;
skh.startAfter = startAfter;
skh.setDoc = setDoc;
skh.deleteDoc = deleteDoc;
skh.runTransaction = runTransaction;
skh.serverTimestamp = serverTimestamp;
skh.deleteField = deleteField;  // [FIX TOGGLE 2026-09-14] kusafisha fields bapa
skh.getFunctions = getFunctions;
skh.httpsCallable = httpsCallable;
skh.httpsCallableFromURL = httpsCallableFromURL;
skh.writeBatch = writeBatch;

/* [REMEDIATION 2026-11 R1] ride_requests privacy.
   Customer contact (name, phone, receiver, email) never sits on the ride
   document that open-board transporters can read. It lives in
   ride_requests/{id}/private/contact, readable only by the customer, the
   assigned driver / custodian / next transporter and admins (firestore.rules).
   createRideRequest writes both documents in ONE batch (offline-safe). */
skh.RIDE_PRIVATE_KEYS = ['customerName', 'customerPhone', 'customerEmail', 'receiverName', 'receiverPhone'];
skh.splitRidePrivate = function splitRidePrivate(data) {
    const pub = {}, priv = {};
    Object.keys(data || {}).forEach(function (k) {
        if (skh.RIDE_PRIVATE_KEYS.indexOf(k) >= 0) { if (data[k] != null && data[k] !== '') priv[k] = String(data[k]); }
        else pub[k] = data[k];
    });
    return { pub: pub, priv: priv };
};
skh.createRideRequest = async function createRideRequest(data, rideId) {
    /* [PART 5B-3 2026-11-25] Kizuizi cha mwisho cha client kwenye KITUO KIMOJA cha
       uandishi: ride yenye anwani ya kufikishiwa tupu haijaandikwa kabisa (hakuna
       hati ya ride_requests wala private/contact). Mamlaka ya mwisho ni server
       (functions/routing-core.js → requireDestination). */
    const destCore = (typeof globalThis !== 'undefined' && globalThis.SKHDestinationCore) ||
        (typeof window !== 'undefined' && window.SKHDestinationCore) || null;
    if (destCore) {
        const chk = destCore.resolve(data && data.toLocation);
        if (!chk.ok) {
            const err = new Error(destCore.messageFor(chk.reason));
            err.code = 'invalid_destination';
            err.reason = chk.reason;
            throw err;
        }
        data = Object.assign({}, data, { toLocation: chk.value });
    }
    const parts = skh.splitRidePrivate(data);
    const ref = rideId ? doc(skh.db, 'ride_requests', String(rideId)) : doc(collection(skh.db, 'ride_requests'));
    const batch = writeBatch(skh.db);
    batch.set(ref, parts.pub);
    if (Object.keys(parts.priv).length) {
        batch.set(doc(skh.db, 'ride_requests', ref.id, 'private', 'contact'),
            Object.assign({ customerId: parts.pub.customerId || '' }, parts.priv));
    }
    await batch.commit();
    return ref;
};
/* Contact for a ride the caller is a party to; {} when not permitted/missing. */
skh.rideContact = async function rideContact(rideId) {
    try {
        const s = await getDoc(doc(skh.db, 'ride_requests', String(rideId || '_'), 'private', 'contact'));
        return s.exists() ? (s.data() || {}) : {};
    } catch (_) { return {}; }
};
/* Render-time placeholder for a contact field; filled by fillRideContacts()
   with textContent (no HTML injection). Legacy rides may still carry the
   field on the main doc, so that value (escaped) is the initial text. */
skh._rideContactCache = {};
skh.rideContactSpan = function rideContactSpan(rideId, field, legacyVal, fallback) {
    const esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
    return '<span data-ride-contact="' + esc(rideId) + '" data-field="' + esc(field) + '">' + esc(legacyVal || fallback || '') + '</span>';
};
skh.fillRideContacts = function fillRideContacts(root) {
    const scope = root || document;
    if (!scope || typeof scope.querySelectorAll !== 'function') return Promise.resolve();
    const els = Array.prototype.slice.call(scope.querySelectorAll('[data-ride-contact]'));
    return Promise.all(els.map(function (el) {
        const id = el.getAttribute('data-ride-contact');
        const p = skh._rideContactCache[id] || (skh._rideContactCache[id] = skh.rideContact(id));
        return p.then(function (c) { const v = c && c[el.getAttribute('data-field')]; if (v) el.textContent = String(v); });
    }));
};
/* Returns a copy of ride data merged with its private contact (party only). */
skh.withRideContact = async function withRideContact(rideId, rd) {
    const c = await skh.rideContact(rideId);
    return Object.assign({}, rd || {}, c);
};

/* [REPAIR 2026-10 C4] Public profile of ANOTHER person (name, photo, shop,
   region, rating, business phone). Reads the server-maintained `userCards`
   projection; `users/{id}` is private to its owner, admins and the managing
   agent. Returns a Firestore snapshot, or an empty snapshot-like object. */
skh.getUserCard = async function getUserCard(uid) {
    uid = String(uid || '');
    const empty = { id: uid, exists: function () { return false; }, data: function () { return null; } };
    if (!uid || uid.indexOf('/') !== -1 || !skh.db) return empty;
    const mine = !!(skh.currentUser && skh.currentUser.uid === uid);
    try {
        const snap = await getDoc(doc(skh.db, mine ? 'users' : 'userCards', uid));
        if (snap && snap.exists()) return snap;
    } catch (e) { /* offline / not found: empty card */ }
    return empty;
};

/* ============================================================
   [FUNCTIONS RESILIENCE 2026-09] Safu MOJA ya kati ya Cloud Functions.
   - Hutambua functions ambazo HAZIJAPELEKWA / hazipatikani (404 ya
     endpoint hurudishwa na SDK kama functions/not-found, na mara nyingi
     ujumbe "INTERNAL"; pia unavailable/deadline/network).
   - Haiandili upya makosa HALISI ya biashara (permission-denied,
     invalid-argument, unauthenticated) — hayana alama ya fnDown.
   - Huhifadhi kosa asili (code + message) ili fallback zilizopo
     (negotiation/comments/agent/routing) ziendelee kufanya kazi, na
     huongeza tu: e.fnDown=true na e.friendlyMessage (Kiswahili).
   - Huweka bendela skh.functionsDown na kutuma tukio 'skh:functions-down'
     na kutoa onyo moja lisilo la kukatiza (toast) — hakuna tena "INTERNAL"
     mbichi inayorushwa kwa mtumiaji.
   ============================================================ */
skh._functionsRegion = 'europe-west1';
// [ADS DELIVERY REGRESSION FIX 2026-09-24] Local dev host SI mazingira ya Cloud
// yaliyodeployiwa. Wito wa callables bado unaelekea endpoint ile ile (wiring
// haijabadilika), lakini features za hiari (mf. ads delivery) zinaweza kuamua
// kutotegemea backend hapa. Kuwasha server delivery locally:
//   localStorage.setItem('skh_ads_delivery_mode','server')
skh.isLocalEnv = (function () {
    try {
        var h = String(window.location.hostname || '').toLowerCase();
        return window.location.protocol === 'file:' || h === 'localhost' || h === '127.0.0.1'
            || h === '0.0.0.0' || h === '[::1]' || h === '::1' || /\.localhost$/.test(h);
    } catch (e) { return false; }
})();
/* [LOCAL FUNCTIONS SERVER 2026-09-24] Njia mbadala ya Cloud Functions bila
   Cloud Billing: `node functions/local-server.js` inaendesha functions ZILEZILE
   (functions/index.js) kwenye kompyuta yako. Callables zinaelekezwa huko pale:
     - ukurasa umefunguliwa kupitia local server (inaweka window.SKH_FUNCTIONS_URL), au
     - localStorage 'skh_functions_url' (skhUseLocalFunctions()) — mf. site ya Netlify
       kwenye kompyuta ileile inayoendesha server.
   Bila mpangilio huo, wiring ya Cloud (europe-west1) haibadiliki. */
skh.functionsBaseUrl = (function () {
    var raw = '';
    try { raw = window.localStorage.getItem('skh_functions_url') || ''; } catch (e) { raw = ''; }
    if (!raw && typeof window.SKH_FUNCTIONS_URL === 'string') raw = window.SKH_FUNCTIONS_URL;
    raw = String(raw || '').trim().replace(/\/+$/, '');
    if (!raw) return '';
    try { return new URL(raw, window.location.href).href.replace(/\/+$/, ''); } catch (e) { return ''; }
})();
window.skhUseLocalFunctions = function (url) {
    var u = String(url || 'http://localhost:5055/__fn').replace(/\/+$/, '');
    try { window.localStorage.setItem('skh_functions_url', u); } catch (e) {}
    console.info('[Functions] Sasa zinaelekezwa: ' + u + ' — ukurasa unapakiwa upya.');
    window.location.reload();
};
window.skhUseCloudFunctions = function () {
    try { window.localStorage.removeItem('skh_functions_url'); } catch (e) {}
    window.location.reload();
};
skh.functionsDown = false;
skh._fnDownToastAt = 0;

function fnErrorCode(e) {
    if (!e) return '';
    return String(e.code || e.errorCode || (e.errorInfo && e.errorInfo.code) || '').toLowerCase();
}
function fnErrorText(e) {
    if (!e) return '';
    var d = e.details;
    var dt = (d && (typeof d === 'string' ? d : (d.message || ''))) || '';
    return String(e.message || dt || '');
}
/* [SRV-02/SRV-03 2026-11-20] One classification for every callable error (docs: SERVER-ERROR-CONTRACT.md).
   kind:
     'unreachable'  the browser got NO readable answer: the SDK reports code 'internal' with the bare message
                    'internal' and no details (fetch failed: offline, CORS-blocked 404 of an undeployed function,
                    DNS...). The cause cannot be known from the browser, so the text names both possibilities.
     'missing'      a readable HTTP 404 without a server body (SDK message 'not-found'): endpoint not deployed.
     'busy'         unavailable / deadline-exceeded without server details (SDK timeout, front-end 503).
     'server'       ANY error that carries a server message or details.requestId (typed HttpsError or a wrapped
                    unexpected failure). These are real answers: shown as-is, never treated as "server down".
   Only unreachable / missing / busy trip the circuit breaker; an HTTP 500 / 'internal' from the server does not. */
function fnErrorKind(e) {
    if (!e) return 'server';
    // [D-08] Kind aliyowekwa na kaboni (syntheticDown) inaongoza: cooldown ya
    // 404 iliyothibitishwa lazima ibaki 'missing' ili fallback salifu iendelee.
    if (e.kind === 'missing' || e.kind === 'unreachable' || e.kind === 'busy' || e.kind === 'server') return e.kind;
    var code = fnErrorCode(e).replace(/^functions\//, '');
    var msg = String(e.message || '').trim();
    var d = e.details;
    var hasServerDetail = !!(d && (typeof d === 'string' || d.requestId || d.message));
    if (code === 'unavailable' && /hazipatikani kwa muda huu \(server haijatumwa/.test(msg)) return 'unreachable'; // synthetic (breaker)
    if (hasServerDetail) return 'server';
    if (/failed to fetch|network ?error|load failed|networkerror/i.test(msg)) return 'unreachable';
    if (code === 'internal' && (msg === 'internal' || msg === 'Response is not valid JSON object.')) return 'unreachable';
    if (code === 'not-found' && (msg === 'not-found' || msg === 'NOT_FOUND' || msg === '')) return 'missing';
    // unavailable / deadline-exceeded WITHOUT server details: produced by the SDK (timeout) or by the Google front end
    // (503 with no callable body). A server-thrown one always carries details.requestId (functions/errors.js) -> 'server'.
    if (code === 'unavailable' || code === 'deadline-exceeded') return 'busy';
    if (/^no_functions$/i.test(msg)) return 'missing';
    return 'server';
}
skh.fnErrorKind = fnErrorKind;
// Kweli PEKEE wakati kosa ni la miundombinu (haifikiki / haipo / imezidiwa), si jibu la server.
skh.isFunctionsDownError = function (e) {
    if (!e) return false;
    var k = fnErrorKind(e);
    return k === 'unreachable' || k === 'missing' || k === 'busy';
};

window.skhFnDownMessage = function (feature, kind) {
    var f = String(feature || '').toLowerCase();
    var offline = (typeof navigator !== 'undefined' && navigator.onLine === false);
    var reach = offline ? 'Hakuna mtandao kwenye kifaa hiki.'
        : (kind === 'missing' ? 'Huduma hii ya server bado haijawashwa.'
        : (kind === 'busy' ? 'Server imechelewa kujibu.'
        : 'Hatukuweza kufikia server (mtandao umekatika, au huduma bado haijawashwa).'));
    if (/pesapal|pesa|pay|malipo|wallet|escrow|sokopay|haipay/.test(f)) {
        return reach + ' Malipo hayajakamilika na pesa yoyote haijatolewa. Jaribu tena baadaye au wasiliana na msaada.';
    }
    return reach + ' Jaribu tena baadaye; ikiendelea, wasiliana na msaada.';
};
/* [SRV-03] Text for a REAL server answer, by code. The server's own message wins when it is meaningful. */
var FN_CODE_TEXT = {
    'unauthenticated': 'Tafadhali ingia (login) kwanza, kisha jaribu tena.',
    'permission-denied': 'Huna ruhusa ya kufanya kitendo hiki.',
    'invalid-argument': 'Taarifa ulizotuma si sahihi au hazijakamilika.',
    'not-found': 'Ulichoomba hakipatikani.',
    'failed-precondition': 'Kitendo hiki hakiwezi kuendelea kwa sasa.',
    'already-exists': 'Taarifa hii tayari ipo.',
    'resource-exhausted': 'Kikomo kimefikiwa. Jaribu tena baadaye.',
    'aborted': 'Ombi limegongana na jingine. Jaribu tena.',
    'unavailable': 'Huduma haipatikani kwa muda huu. Jaribu tena baadaye.',
    'deadline-exceeded': 'Ombi limechukua muda mrefu. Jaribu tena.',
    'internal': 'Hitilafu ya server. Jaribu tena; ikiendelea, wasiliana na msaada.'
};
function fnServerText(e) {
    var code = fnErrorCode(e).replace(/^functions\//, '');
    var d = e && e.details;
    var real = (d && typeof d === 'string') ? d : String((e && (e.rawMessage || e.message)) || '');
    real = real.replace(/^Error:\s*/, '').replace(/^\[.*?\]\s*/, '').trim();
    var generic = !real || real.toLowerCase() === code || real.toUpperCase() === code.toUpperCase().replace(/-/g, '_') || /^internal$/i.test(real);
    var text = generic ? (FN_CODE_TEXT[code] || 'Hitilafu. Jaribu tena.') : real;
    var rid = d && typeof d === 'object' && d.requestId;
    // The reference number is shown for unexpected failures (and when the text was substituted). A meaningful,
    // typed business message (e.g. "mnada_umefungwa", "PRICE_CHANGED: ...") is returned unchanged, because
    // existing UI code parses it (07-product.js placeBid); its id stays available as e.requestId.
    var unexpected = (code === 'internal' || code === 'unknown' || code === 'data-loss' || code === 'unavailable' || code === 'deadline-exceeded');
    if (rid && (generic || unexpected) && text.indexOf(rid) === -1) text += ' (namba ya kumbukumbu: ' + rid + ')';
    return text;
}

function markFunctionsDown(name, e) {
    var first = !skh.functionsDown;
    skh.functionsDown = true;
    skh.functionsDownSince = skh.functionsDownSince || Date.now();
    try {
        window.dispatchEvent(new CustomEvent('skh:functions-down', { detail: { name: name, code: fnErrorCode(e) } }));
    } catch (evtErr) { /* CustomEvent haipo — puuza */ }
    // Onyo MOJA lisilo la kukatiza (kila angalau dakika 10), badala ya
    // kurundika maelfu ya alert zenye "INTERNAL".
    try {
        if (first && Date.now() - skh._fnDownToastAt > 10 * 60 * 1000) {
            skh._fnDownToastAt = Date.now();
            if (typeof window.sokohaiToast === 'function') {
                window.sokohaiToast('Baadhi ya huduma za server (malipo/SokoPay) hazijawashwa kwa sasa. Taarifa za sokoni zinaendelea; jaribu tena baadaye.', 'warn', 7000);
            } else {
                console.warn('[Cloud Functions] haipatikani (' + name + '):', fnErrorCode(e) || fnErrorText(e));
            }
        }
    } catch (tErr) { /* kimya */ }
    return first;
}
window.skhMarkFunctionsDown = function (name, e) { return markFunctionsDown(name, e); };
window.skhIsFunctionsDownError = skh.isFunctionsDownError;

// Fungasha callable yoyote: saini ileile (data, options) => Promise,
// lakini makosa ya miundombinu huwekewa alama + ujumbe wa maana.
skh.wrapCallable = function (name) {
    var raw = null;
    try {
        raw = skh.functionsBaseUrl
            ? skh.httpsCallableFromURL(skh.getFunctions(skh.fApp, skh._functionsRegion), skh.functionsBaseUrl + '/' + name)
            : skh.httpsCallable(skh.getFunctions(skh.fApp, skh._functionsRegion), name);
    } catch (initErr) {
        return function wrapped() { return Promise.reject(normalizeFnCallError(name, initErr)); };
    }
    // [CIRCUIT BREAKER 2026-09] Endpoint zisipokuwepo (404/CORS preflight,
    // km. Cloud Functions hazijatumwa), kila mwito mpya uliozua mwamko wa
    // mtandao uliozuiwa ulijaza console ya kivinjari makosa ya CORS na
    // kupunguza kasi. Baada ya kushindwa mara ya kwanza, tusipige mtandao
    // kwa sekunde 30; wito hurudisha kosa la 'haipatikani' mara moja
    // (fallback za kawaida hufanya kazi). Mwito wowote ukifanikiwa,
    // kizingiti hufunguliwa tena papo hapo.
    /* [FIX 2026-09-15] Cooldown ilikuwa sekunde 30 — fupi mno kwa function
       ambayo HAIPO kabisa (404). Kila sekunde 30 kila mwito ulijaribu tena,
       ukijaza console kwa CORS/ERR_FAILED (mf. deliveryRouteSweep ikirudia).
       Sasa: 30s kwa hitilafu ya muda, LAKINI dakika 10 kwa function
       iliyothibitika kuwa haipo (404/not-found). */
    var FN_COOLDOWN_MS = 30000;
    var FN_MISSING_COOLDOWN_MS = 10 * 60 * 1000;
    skh._fnMissing = skh._fnMissing || {};
    // A failure in one endpoint must not block unrelated operations (e.g. stock).
    skh._fnDownSinceByName = skh._fnDownSinceByName || {};
    function syntheticDown(kind) {
        var e = new Error('Cloud Functions hazipatikani kwa muda huu (server haijatumwa au mtandao umekatika).');
        e.code = 'functions/unavailable';
        // [D-08] 'missing' = 404 iliyothibitishwa kabla (endpoint HAIPO — server
        // haijatekeleza kitendo chochote => fallback ya moja kwa mwa ni salifu).
        // 'unreachable' = hitilafu ya muda/njia (ambigu — HAIJARUDIWI).
        if (kind) e.kind = kind;
        return normalizeFnCallError(name, e);
    }
    function wrapped(data, opts) {
        // Function hii imeshathibitika HAIPO -> usiijaribu tena kwa dakika 10.
        var missAt = skh._fnMissing[name];
        if (missAt && (Date.now() - missAt) < FN_MISSING_COOLDOWN_MS) {
            return Promise.reject(syntheticDown('missing'));
        }
        var downAt = skh._fnDownSinceByName[name];
        if (downAt && (Date.now() - downAt) < FN_COOLDOWN_MS) {
            return Promise.reject(syntheticDown('unreachable'));
        }
        return Promise.resolve()
            .then(function () { return raw(data, opts); })
            .then(function (res) {
                // Fungua kizingiti cha endpoint hii tu.
                delete skh._fnDownSinceByName[name];
                if (skh.functionsDown) {
                    skh.functionsDown = false;
                    skh.functionsDownSince = 0;
                }
                return res;
            })
            .catch(function (e) {
                var normalized = normalizeFnCallError(name, e);
                if (normalized && normalized.fnDown) {
                    skh.functionsDownSince = Date.now();
                    skh._fnDownSinceByName[name] = skh.functionsDownSince;
                    // [SRV-03] only a READABLE 404 proves the endpoint is missing -> long pause (10 min).
                    // A status-0 failure (offline / CORS / undeployed - indistinguishable) keeps the 30 s pause.
                    if (normalized.kind === 'missing') {
                        if (!skh._fnMissing[name]) {
                            console.warn('[Cloud Functions] "' + name + '" haipo (404). Sitaijaribu tena kwa dakika 10. Endesha skhDiagnose() kwa maelezo.');
                        }
                        skh._fnMissing[name] = Date.now();
                    }
                } else {
                    // [SRV-03] the server answered (any typed error, including 'internal' with a request id):
                    // it is reachable, so the breaker must not block the next call.
                    delete skh._fnDownSinceByName[name];
                    delete skh._fnMissing[name];
                }
                throw normalized;
            });
    }
    wrapped.__name = name;
    wrapped.__raw = raw;
    return wrapped;
};
function normalizeFnCallError(name, e) {
    if (!e || e.__skhNormalized) return e;
    var kind = fnErrorKind(e);
    try {
        e.kind = kind;
        e.fnName = name;
        e.requestId = (e.details && typeof e.details === 'object' && e.details.requestId) || null;
        if (e.rawMessage === undefined) e.rawMessage = e.message;
        if (kind === 'server') {
            e.fnDown = false;
            e.friendlyMessage = fnServerText(e);
        } else {
            e.fnDown = true;
            e.friendlyMessage = window.skhFnDownMessage(name, kind);
            markFunctionsDown(name, e);
        }
        // [SRV-03] every `alert(e.message)` in the app now shows the readable text (raw text kept in e.rawMessage;
        // typed server messages such as "PRICE_CHANGED: ..." are unchanged).
        e.message = e.friendlyMessage;
        e.__skhNormalized = true;
    } catch (normErr) { /* frozen error object: leave as is */ }
    return e;
}
skh.normalizeFnError = normalizeFnCallError;
// Rahisisha utumizi wa mara-moja: skh.callFunction('jina', data)
skh.callFunction = function (name, data, opts) {
    return skh.wrapCallable(name)(data, opts);
};
// Ujumbe wa kuonyesha kwa mtumiaji kutoka kosa la callable.
window.skhFnErrText = function (e, feature) {
    if (!e) return (feature ? window.skhFnDownMessage(feature) : 'Hitilafu isiyojulikana.');
    if (e.friendlyMessage) return e.friendlyMessage;
    var kind = fnErrorKind(e);
    if (kind !== 'server') return window.skhFnDownMessage(feature || e.fnName, kind);
    return fnServerText(e);
};

skh.safeLocalStorage = undefined;

try {
    const testKey = '__test_local_storage__';
    window.localStorage.setItem(testKey, '1');
    window.localStorage.removeItem(testKey);
    skh.safeLocalStorage = window.localStorage;
} catch (e) {
    console.warn("localStorage is not accessible due to sandboxing. Using memory fallback.");
    const memoryStorage = {};
    skh.safeLocalStorage = {
        getItem: function(key) {
            return key in memoryStorage ? memoryStorage[key] : null;
        },
        setItem: function(key, value) {
            memoryStorage[key] = String(value);
        },
        removeItem: function(key) {
            delete memoryStorage[key];
        },
        clear: function() {
            for (let key in memoryStorage) {
                delete memoryStorage[key];
            }
        },
        key: function(index) {
            const keys = Object.keys(memoryStorage);
            return keys[index] || null;
        },
        get length() {
            return Object.keys(memoryStorage).length;
        }
    };
}

skh.localStorage = skh.safeLocalStorage;

/* [LOCATION 2026-11-21] ROOT CAUSE of wrong locations, removed: navigator.geolocation was wrapped here so that ANY
 * failure (permission denied, no GPS, timeout) called the SUCCESS callback with Dar es Salaam (-6.7924, 39.2083)
 * and an accuracy of 10 m. Every user outside Dar who denied or lost GPS was therefore placed in Dar es Salaam as a
 * "precise" fix — in the location bar, in distance sorting, in new listings and in tracking. Failures now reach the
 * caller's error callback unchanged; js/app/84-location-fast.js shows "Chagua eneo" and lets the user pick a region. */

document.addEventListener('submit', function(e) {
    e.preventDefault();
}, true);

const OriginalAudio = window.Audio;

window.Audio = function(src) {
    if (src && src.includes('alarm_clock.ogg')) {
        // External alarm audio replaced with local Web Audio synthesizer for file/CSP compatibility.
        return {
            loop: true,
            isPlaying: false,
            ctx: null,
            osc1: null,
            osc2: null,
            gainNode: null,
            play: function() {
                if (this.isPlaying) return Promise.resolve();
                this.isPlaying = true;
                try {
                    const AudioCtx = window.AudioContext || window.webkitAudioContext;
                    this.ctx = new AudioCtx();
                    if (this.ctx.state === 'suspended') {
                        this.ctx.resume();
                    }
                    this.osc1 = this.ctx.createOscillator();
                    this.osc1.type = 'sawtooth';
                    this.osc1.frequency.setValueAtTime(600, this.ctx.currentTime);
                    
                    this.osc2 = this.ctx.createOscillator();
                    this.osc2.type = 'sine';
                    this.osc2.frequency.setValueAtTime(1, this.ctx.currentTime);
                    
                    this.gainNode = this.ctx.createGain();
                    this.gainNode.gain.setValueAtTime(0.1, this.ctx.currentTime);
                    
                    const modGain = this.ctx.createGain();
                    modGain.gain.setValueAtTime(150, this.ctx.currentTime);
                    
                    this.osc2.connect(modGain);
                    modGain.connect(this.osc1.frequency);
                    
                    this.osc1.connect(this.gainNode);
                    this.gainNode.connect(this.ctx.destination);
                    
                    this.osc1.start();
                    this.osc2.start();
                } catch(e) {
                    console.error("Web Audio playback failed:", e);
                }
                return Promise.resolve();
            },
            pause: function() {
                this.isPlaying = false;
                if (this.osc1) {
                    try { this.osc1.stop(); this.osc1.disconnect(); } catch(e){}
                    this.osc1 = null;
                }
                if (this.osc2) {
                    try { this.osc2.stop(); this.osc2.disconnect(); } catch(e){}
                    this.osc2 = null;
                }
                if (this.gainNode) {
                    try { this.gainNode.disconnect(); } catch(e){}
                    this.gainNode = null;
                }
            }
        };
    }
    return new OriginalAudio(src);
};

window.safeCreateChart = function(canvasId, config) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return null;
    // [PERF 2026-09] Chart.js hupakuliwa kwa uvivu; grafu huchorwa punde
    // baada ya maktaba kuwasili (haiuzuii upakiaji wa ukurasa).
    if (typeof window.Chart === 'undefined') {
        if (typeof window.skhLoadChart === 'function') {
            window.skhLoadChart().then(function () {
                const c2 = document.getElementById(canvasId);
                if (!c2) return;
                try { new window.Chart(c2, config); } catch (e) {}
            }).catch(function () {});
        }
        return null;
    }
    const existing = Chart.getChart(canvasId);
    if (existing) existing.destroy();
    return new Chart(ctx, config);
};

window.closeModals = function(forceAll) {
        // [FIX 2026-09-19] Inbox double-hop + dashboard scroll lock regression
        // - Always hide ALL overlay-menus including sidebarMenuModal (z100005) which is > chatListModal (z7750)
        // - Explicit list includes sidebarMenuModal, plusMenu, sokohaiAccountSettingModal, mySokoHaiModal etc.
        // - Reset body overflow to auto (openProduct sets hidden)
        try {
            document.querySelectorAll('.overlay-menu').forEach(ov => {
                try { ov.style.display = 'none'; } catch(e) {}
                try { ov.classList.remove('open'); } catch(e) {}
            });
        } catch(e) {}
        const fomuZote = [ 'sellerForm','serviceForm','deliveryForm','sokopayForm', 'offlineMemberForm','editModal','businessOSForm','rideRequestModal', 'userPaymentModal','buyerOrdersModal', 'authModal', 'productModal', 'cartModal', 'chatModal', 'chatListModal', 'notifModal', 'directHireModal', 'deliveryChoiceModal', 'actionRequestModal', 'logisticsTokenModal', 'deliveriesModal', 'tripsModal', 'savedItemsModal',
            'sidebarMenuModal','plusMenu','mainMenu','sokohaiAccountSettingModal','mySokoHaiModal','advertiserDashboardModal','advertiserBillingSoonModal','companyAdsSoonModal','sellerProfileModal','tokenBoxModal','requestInboxModal','routeMatchModal'
        ];
        fomuZote.forEach(id => {
            const el = document.getElementById(id);
            if(el) {
                try { el.style.display = 'none'; } catch(e) {}
                try { el.classList.remove('open'); } catch(e) {}
            }
        });
        try { document.body.style.overflow = 'auto'; } catch(e) {}
        try { document.documentElement.style.overflow = 'auto'; } catch(e) {}

        // [FIX: bottom nav kupotea] Baada ya kufunga modal yoyote (mf. chujio/kategoria),
        // hakikisha bottom nav na top nav vinarudi ikiwa tupo kwenye soko (buyer mode).
        if (skh.currentMode === 'buyer') {
            const _hdr = document.querySelector('.sticky-top-section');
            const _ftr = document.querySelector('.bottom-area-wrapper');
            const _loc = document.getElementById('locationFilterBar');
            if (_hdr) _hdr.style.display = 'flex';
            if (_ftr) _ftr.style.display = 'flex';
            if (_loc) _loc.style.display = 'flex';
        }
    };

skh.firebaseConfig = {
        apiKey: "AIzaSyB_OQ4TN2ctkAv5EpX8NxrNklGq6T7feR4",
        authDomain: "auth.sokohai.com",
        projectId: "sokonet-3b847",
        storageBucket: "sokonet-3b847.appspot.com",
        appId: "1:950677961118:web:4cd8177bae10dc9f743e8f"
    };
/* [ADS-AUTH FIX 2026-09-25] LOCAL EMULATOR TU. local-server.js (emulator mode)
   huweka window.SKH_EMULATOR. Bila hii, browser ilitumia Auth/Firestore ya
   PRODUCTION wakati functions za local zinatumia emulator → kila callable yenye
   token = 401 (aud mismatch), na creatives/announcements ziliandikwa production
   huku creativePublish/adsRequestDelivery zikisoma emulator. Production hosting
   haiweki SKH_EMULATOR, na tunadai isLocalEnv + SKH_LOCAL_FUNCTIONS_SERVER →
   tabia ya production haibadiliki. */
skh.emulator = (function () {
    try {
        var e = window.SKH_EMULATOR;
        if (!skh.isLocalEnv || window.SKH_LOCAL_FUNCTIONS_SERVER !== true || !e || typeof e !== 'object') return null;
        if (!/^demo-[a-z0-9-]+$/.test(String(e.projectId || ''))) return null; // emulator demo projects tu
        if (!e.firestore || !e.firestore.host || !(Number(e.firestore.port) > 0)) return null;
        return e;
    } catch (err) { return null; }
})();
/* [HARDENING 2026-11-16] ENVIRONMENT GATE (fail-closed). The host decides the Firebase project
   (js/00-config.js FIREBASE_ENVIRONMENTS + skhResolveFirebaseEnv): production hosts -> production,
   staging site (and its Netlify branch/preview deploys) -> the staging project, local emulator ->
   emulator. ANY other host — a Netlify deploy preview of the production site, a copy of the site,
   localhost without the emulator — gets a clear message and Firebase is NEVER initialised. */
skh.firebaseEnv = null;
(function () {
    var cfg = window.SOKOHAI_CONFIG || {};
    var res = (typeof window.skhResolveFirebaseEnv === 'function')
        ? window.skhResolveFirebaseEnv({ hostname: window.location.hostname, emulator: !!skh.emulator, productionConfig: skh.firebaseConfig, environments: cfg.FIREBASE_ENVIRONMENTS })
        : { env: null, reason: 'config-missing' };
    if (res && res.env) {
        skh.firebaseEnv = res.env;
        skh.firebaseConfig = Object.assign({}, res.config);
        skh.firebaseEnvAppCheckKey = res.appCheckSiteKey; // null = use APP_CHECK_SITE_KEY (production)
        try { document.documentElement.setAttribute('data-skh-env', res.env); } catch (e) {}
        return;
    }
    var reason = (res && res.reason) || 'unknown';
    window.SKH_ENV_BLOCKED = { host: window.location.hostname, reason: reason };
    try {
        var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
        document.documentElement.classList.remove('skh-booting');
        var splash = document.getElementById('skhBootSplash'); if (splash) splash.style.display = 'none';
        var box = document.createElement('div');
        box.id = 'skhEnvBlocked'; box.setAttribute('role', 'alert');
        box.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#f8fafc;display:flex;align-items:center;justify-content:center;padding:24px;font-family:Inter,system-ui,sans-serif;';
        box.innerHTML = '<div style="max-width:440px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;box-shadow:0 10px 30px rgba(15,23,42,.08);color:#0f172a;">'
            + '<h1 style="margin:0 0 8px;font-size:20px;">Environment not configured</h1>'
            + '<p style="margin:0 0 12px;color:#334155;font-size:14px;line-height:1.5;">Mazingira haya hayajasanidiwa. Ukurasa huu hauunganishwi na database yoyote, kwa usalama.</p>'
            + '<p style="margin:0 0 4px;font-size:13px;color:#475569;">Host: <code>' + esc(window.location.hostname) + '</code></p>'
            + '<p style="margin:0;font-size:13px;color:#475569;">Sababu: <code>' + esc(reason) + '</code></p>'
            + '<p style="margin:14px 0 0;font-size:12.5px;color:#64748b;">Tumia <b>' + esc(String((window.SOKOHAI_CONFIG && window.SOKOHAI_CONFIG.CANONICAL_ORIGIN) || 'https://sokohai.com').replace(/^https?:\/\//, '')) + '</b>. Msimamizi: ongeza host hii kwenye <code>js/00-config.js → FIREBASE_ENVIRONMENTS</code>.</p></div>';
        (document.body || document.documentElement).appendChild(box);
    } catch (e) {}
    console.error('[SokoHai] Environment not configured for host "' + window.location.hostname + '" (' + reason + '). Firebase NOT initialised.');
    throw new Error('SKH_ENV_NOT_CONFIGURED: ' + reason);
})();

if (skh.emulator) {
    skh.firebaseConfig = Object.assign({}, skh.firebaseConfig, {
        projectId: skh.emulator.projectId,
        authDomain: skh.emulator.projectId + '.firebaseapp.com',
        storageBucket: skh.emulator.projectId + '.appspot.com'
    });
}

skh.fApp = skh.initializeApp(skh.firebaseConfig);

/* [REPAIR 2026-10 M3] Firebase App Check (reCAPTCHA Enterprise). Must start
   before Auth/Firestore/Functions are used. The site key is PUBLIC and lives in
   js/00-config.js (APP_CHECK_SITE_KEY). Empty key = App Check off (local /
   emulator). Enforcement is switched on separately on the server and in the
   Firebase Console, after the metrics show real traffic is verified. */
skh.appCheck = null;
try {
    const acKey = (typeof skh.firebaseEnvAppCheckKey === 'string') ? skh.firebaseEnvAppCheckKey : ((window.SOKOHAI_CONFIG && window.SOKOHAI_CONFIG.APP_CHECK_SITE_KEY) || ''); // [HARDENING 2026-11-16] per-environment key
    if (acKey && !skh.emulator) {
        skh.appCheck = initializeAppCheck(skh.fApp, { provider: new ReCaptchaEnterpriseProvider(acKey), isTokenAutoRefreshEnabled: true });
    }
} catch (acErr) { console.warn('[SokoHai] App Check init failed:', acErr && acErr.message); }
/* [PHASE 9] For the few places that call Google REST APIs with fetch() instead of
   the SDK (offline-member sign-up, admin diagnostics): attach the App Check token
   so they keep working once enforcement is switched on. Empty when App Check is off. */
window.skhAppCheckHeaders = async function () {
    if (!skh.appCheck) return {};
    try { const r = await getToken(skh.appCheck, false); return r && r.token ? { 'X-Firebase-AppCheck': r.token } : {}; }
    catch (e) { return {}; }
};

skh.auth = skh.getAuth(skh.fApp);

skh.db = skh.getFirestore(skh.fApp);

if (skh.emulator) {
    try {
        if (skh.emulator.authUrl) connectAuthEmulator(skh.auth, skh.emulator.authUrl, { disableWarnings: true });
        connectFirestoreEmulator(skh.db, skh.emulator.firestore.host, Number(skh.emulator.firestore.port));
        console.info('[SokoHai] LOCAL EMULATOR: project ' + skh.emulator.projectId + ' — Auth ' + (skh.emulator.authUrl || '(production!)') + ', Firestore ' + skh.emulator.firestore.host + ':' + skh.emulator.firestore.port);
    } catch (err) { console.warn('[SokoHai] emulator connect failed:', err && err.message); }
}

if (window.skhRegisterFirestore) window.skhRegisterFirestore(skh.onSnapshot);

if (window.skhSyncRegisterFirestore) window.skhSyncRegisterFirestore({ db: skh.db, doc: skh.doc, setDoc: skh.setDoc, getDoc: skh.getDoc });

if (window.skhSpLiveRegisterFirestore) window.skhSpLiveRegisterFirestore({ db: skh.db, collection: skh.collection, query: skh.query, where: skh.where, orderBy: skh.orderBy, limit: skh.limit, getDocs: skh.getDocs });

if (window.skhWalletRegisterFirestore) window.skhWalletRegisterFirestore({ doc: skh.doc, updateDoc: skh.updateDoc, increment: skh.increment });

if (window.skhWalletRegisterCallables) window.skhWalletRegisterCallables({
        adjust: skh.wrapCallable("walletAdjust"), // [PHASE 5.3] region inaabana na server
        release: skh.wrapCallable("escrowRelease")
    });

// [PesaPal] handler ya kurudi (17-pesapal-return.js) — Firestore + apiKey
if (window.skhPesaPalReturnRegister) window.skhPesaPalReturnRegister({ db: skh.db, collection: skh.collection, query: skh.query, where: skh.where, limit: skh.limit, getDocs: skh.getDocs, updateDoc: skh.updateDoc, setDoc: skh.setDoc, getDoc: skh.getDoc, doc: skh.doc, addDoc: skh.addDoc, apiKey: (skh.firebaseConfig && skh.firebaseConfig.apiKey) || '' });

try { window.skhServerPaymentsStatus = skh.wrapCallable("pesapalTransactionStatus"); } catch (e) { console.warn("[PesaPal] status callable haikusajiliwa:", e && e.message); }

try { window.skhServerStatsRefresh = skh.wrapCallable("platformStatsRefresh"); } catch (e) { console.warn("[PHASE 5.4] stats callable haikusajiliwa:", e && e.message); }

try {
        window.skhServerPaymentsCheckout = skh.wrapCallable("pesapalCheckout");
    } catch (e) { console.warn("[PesaPal] httpsCallable haikusajiliwa:", e && e.message); }

// [CUSTODY 2026-09] Chain of Custody — server callables (kukubali + token + uthibitisho).
try { window.skhCustodyServerAccept = skh.wrapCallable("deliveryAccept"); } catch (e) { console.warn("[Custody] accept callable haikusajiliwa:", e && e.message); }
try { window.skhCustodyServerGenerateToken = skh.wrapCallable("deliveryGenerateToken"); } catch (e) { console.warn("[Custody] generateToken callable haikusajiliwa:", e && e.message); }
try { window.skhCustodyServerConfirmCustody = skh.wrapCallable("deliveryConfirmCustody"); } catch (e) { console.warn("[Custody] confirmCustody callable haikusajiliwa:", e && e.message); }
// [CUSTODY PHASE B 2026-09] Server-authoritative: kuanza safari, kukamilisha,
// mgogoro, na kuhakiki token (UI ya muuzaji).
try { window.skhCustodyServerStartTransit = skh.wrapCallable("deliveryStartTransit"); } catch (e) { console.warn("[Custody] startTransit callable haikusajiliwa:", e && e.message); }
try { window.skhCustodyServerComplete = skh.wrapCallable("deliveryComplete"); } catch (e) { console.warn("[Custody] complete callable haikusajiliwa:", e && e.message); }
try { window.skhCustodyServerDispute = skh.wrapCallable("deliveryDispute"); } catch (e) { console.warn("[Custody] dispute callable haikusajiliwa:", e && e.message); }
try { window.skhCustodyServerTokenVerify = skh.wrapCallable("deliveryTokenVerify"); } catch (e) { console.warn("[Custody] tokenVerify callable haikusajiliwa:", e && e.message); }
try { window.skhCustodyServerPassengerBoard = skh.wrapCallable("deliveryPassengerBoard"); } catch (e) { console.warn("[Custody] passengerBoard callable haikusajiliwa:", e && e.message); }
// [C-C1 2026-11-10] Kubatilisha tokeni wakati wa kughairi safari.
try { window.skhCustodyServerRevokeTokens = skh.wrapCallable("deliveryRevokeTokens"); } catch (e) { console.warn("[Custody] revoke callable haikusajiliwa:", e && e.message); }
try { window.skhCustodyServerCancel = skh.wrapCallable("deliveryCancel"); } catch (e) { console.warn("[Custody] cancel callable haikusajiliwa:", e && e.message); }

// [REQUEST ROUTING 2026-09] Routing Engine — ofa kwa mawakala waliostahili,
// accept/decline, muda-kuisha/reassignment, na kurudia routing.
try { window.skhRoutingServerRouteBooking = skh.wrapCallable("deliveryRouteBooking"); } catch (e) { console.warn("[Routing] routeBooking callable haikusajiliwa:", e && e.message); }
try { window.skhRoutingServerPlanCorridor = skh.wrapCallable("deliveryPlanCorridor"); } catch (e) { console.warn("[Routing] planCorridor callable haikusajiliwa:", e && e.message); }
try { window.skhRoutingServerOfferAccept = skh.wrapCallable("deliveryOfferAccept"); } catch (e) { console.warn("[Routing] offerAccept callable haikusajiliwa:", e && e.message); }
try { window.skhRoutingServerOfferDecline = skh.wrapCallable("deliveryOfferDecline"); } catch (e) { console.warn("[Routing] offerDecline callable haikusajiliwa:", e && e.message); }
try { window.skhRoutingServerTransportFault = skh.wrapCallable("deliveryReportTransportFault"); } catch (e) { console.warn("[Routing] transportFault callable haikusajiliwa:", e && e.message); }
try { window.skhRoutingServerSweep = skh.wrapCallable("deliveryRouteSweep"); } catch (e) { console.warn("[Routing] sweep callable haikusajiliwa:", e && e.message); }
try { window.skhRoutingServerRetry = skh.wrapCallable("deliveryRouteRetry"); } catch (e) { console.warn("[Routing] retry callable haikusajiliwa:", e && e.message); }

// [DEEP L10N 2026-09] Card labels kupitia engine ya lugha; fallback za zamani hazivunjwi.
var skhTF = function skhTF(key, fb) {
    try { if (window.t) { var s = window.t(key); if (s && s !== key) return s; } } catch (eT) {}
    return fb;
};
skh.skhTF = skhTF;
// Two-arg form: skhTF(key, fallback) — tumikiwa katika blocks ya classic scripts.
window.skhTF = window.skhTF || skhTF;
if (typeof globalThis !== 'undefined') globalThis.skhTF = globalThis.skhTF || skhTF;

window.skhConfirm = window.skhConfirm || function (msg) { return Promise.resolve(typeof window.confirm === 'function' ? window.confirm(msg) : true); };
if (typeof globalThis !== 'undefined') globalThis.skhConfirm = globalThis.skhConfirm || window.skhConfirm;

skh.skhJsEsc = function skhJsEsc(s) { // [PHASE 4.5b] escaper ya onclick="fn('...')" (JS-string-safe)
    var BS = String.fromCharCode(92); // backslash
    var Q = String.fromCharCode(39);  // single quote
    return String(s == null ? '' : s)
        .split(BS).join(BS + BS)      // backslash -> backslash x2
        .split(Q).join(BS + Q)        // quote -> escaped quote
        .split('"').join('&quot;')
        .split('<').join('&lt;');
}

window.skhCopyText = function(t){ try{ navigator.clipboard.writeText(String(t)); alert(' Imenakiliwa: '+t); }catch(e){ alert('Nakili manual: '+t); } };

// [CUSTODY 2026-09] Token SALAMA (crypto-random, 8 hex) kwa mkondo wa mizigo.
// Inachukua nafasi ya tokeni za zamani za tarakimu 4 (Math.random) zilizokuwa
// rahisi kubahatisha (PK-1234, TR-0000 n.k.). Hazina utabiri.
skh.secureToken = function secureToken(prefix) {
    prefix = prefix || 'PK-';
    try {
        if (typeof window.crypto !== 'undefined' && window.crypto.getRandomValues) {
            const b = new window.Uint8Array(4);
            window.crypto.getRandomValues(b);
            let hex = '';
            for (let i = 0; i < 4; i++) hex += (b[i] < 16 ? '0' : '') + b[i].toString(16);
            return prefix + hex.toUpperCase();
        }
    } catch (e) { /* fallback hapa chini */ }
    return prefix + Math.random().toString(16).slice(2, 10).toUpperCase();
};
window.skhSecureToken = skh.secureToken;

skh.skhEscape = function skhEscape(s='') { return String(s).replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c])); }

window.posCart = [];

window.customPrompt = function(message, placeholder, callback) {
    const existing = document.getElementById('customPromptBox');
    if(existing) existing.remove();

    const overlay = document.createElement("div");
    overlay.id = "customPromptBox";
    overlay.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,34,68,0.7); z-index:1000005; display:flex; align-items:center; justify-content:center; backdrop-filter:blur(5px);";
    
    const box = document.createElement("div");
    box.style.cssText = "background:white; padding:30px 25px; border-radius:24px; width:85%; max-width:350px; text-align:center; box-shadow:0 15px 40px rgba(0,0,0,0.4); animation:popIn 0.3s ease-out;";
    
    const msg = document.createElement("p");
    msg.style.cssText = "font-size:15px; color:#1e293b; margin:0 0 15px; line-height:1.6; font-weight:600;";
    msg.innerText = message;

    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = placeholder;
    input.style.cssText = "width:100%; padding:12px; border-radius:12px; border:1px solid #cbd5e1; margin-bottom:20px; outline:none; font-size:14px; text-align:center;";

    const btnContainer = document.createElement("div");
    btnContainer.style.cssText = "display:flex; gap:10px;";

    const btnCancel = document.createElement("button");
    btnCancel.innerText = "Ghairi";
    btnCancel.style.cssText = "background:#cbd5e1; color:#334155; border:none; padding:12px; border-radius:12px; font-weight:bold; font-size:14px; cursor:pointer; flex:1;";
    btnCancel.onclick = () => overlay.remove();

    const btnOk = document.createElement("button");
    btnOk.innerText = "Sawa";
    btnOk.style.cssText = "background:#18A982; color:white; border:none; padding:12px; border-radius:12px; font-weight:bold; font-size:14px; cursor:pointer; flex:1;";
    btnOk.onclick = () => {
        const val = input.value.trim();
        overlay.remove();
        if(val) callback(val);
    };

    box.appendChild(msg);
    box.appendChild(input);
    btnContainer.appendChild(btnCancel);
    btnContainer.appendChild(btnOk);
    box.appendChild(btnContainer);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    input.focus();
};

skh.mapInstance = null;

skh.driverMarker = null;

skh.userMarker = null;

skh.currentUser = null;

skh.currentUserData = null;

skh.userLat = null;

skh.userLon = null;

skh.filterNearMe = false;

skh.filterRegion = ""; // [MIKOA] Mkoa uliochaguliwa kwenye chujio la location ("") = Tanzania Nzima

// [MIKOA] Orodha kamili ya mikoa ya Tanzania (+visiwa) pamoja na majina mbadala
// kwa kufananisha na maandishi ya 'location' ya bidhaa.
skh.TZ_REGIONS = [
    { name: "Arusha", aliases: ["arusha"] },
    { name: "Dar es Salaam", aliases: ["dar es salaam", "dar-es-salaam", "dar", "dsm", "ilala", "kinondoni", "temeke", "ubungo", "kigamboni", "kariakoo"] },
    { name: "Dodoma", aliases: ["dodoma"] },
    { name: "Geita", aliases: ["geita"] },
    { name: "Iringa", aliases: ["iringa"] },
    { name: "Kagera", aliases: ["kagera", "bukoba"] },
    { name: "Katavi", aliases: ["katavi", "mpanda"] },
    { name: "Kigoma", aliases: ["kigoma"] },
    { name: "Kilimanjaro", aliases: ["kilimanjaro", "moshi", "kili"] },
    { name: "Lindi", aliases: ["lindi"] },
    { name: "Manyara", aliases: ["manyara", "babati"] },
    { name: "Mara", aliases: ["mara", "musoma"] },
    { name: "Mbeya", aliases: ["mbeya"] },
    { name: "Morogoro", aliases: ["morogoro", "moro"] },
    { name: "Mtwara", aliases: ["mtwara"] },
    { name: "Mwanza", aliases: ["mwanza"] },
    { name: "Njombe", aliases: ["njombe"] },
    { name: "Pwani", aliases: ["pwani", "coast", "kibaha", "bagamoyo"] },
    { name: "Rukwa", aliases: ["rukwa", "sumbawanga"] },
    { name: "Ruvuma", aliases: ["ruvuma", "songea"] },
    { name: "Shinyanga", aliases: ["shinyanga"] },
    { name: "Simiyu", aliases: ["simiyu"] },
    { name: "Singida", aliases: ["singida"] },
    { name: "Songwe", aliases: ["songwe"] },
    { name: "Tabora", aliases: ["tabora"] },
    { name: "Tanga", aliases: ["tanga"] },
    { name: "Unguja Kaskazini", aliases: ["unguja kaskazini", "zanzibar north", "kaskazini"] },
    { name: "Unguja Kusini", aliases: ["unguja kusini", "zanzibar south", "kusini"] },
    { name: "Mjini Magharibi", aliases: ["mjini magharibi", "zanzibar west", "zanzibar", "mjini"] },
    { name: "Pemba Kaskazini", aliases: ["pemba kaskazini", "pemba north"] },
    { name: "Pemba Kusini", aliases: ["pemba kusini", "pemba south", "pemba"] }
];

skh.userRegionName = "";

skh.cachedItems = [];

skh.currentOpenProduct = null;

skh.myCart = JSON.parse(skh.localStorage.getItem('sokohai_cart')) ||[];

skh.chatPartner = "";

skh.currentChatEmail = "";

skh.activeChatProduct = null;
skh.activeChatService = null;
skh.activeChatTransport = null;

// Helper ya kusafisha muktadha wa chat ili biashara moja isichafue nyingine
skh.resetChatContext = function resetChatContext() {
    skh.activeChatProduct = null;
    skh.activeChatService = null;
    skh.activeChatTransport = null;
    skh.currentChatUid = null;
    skh.currentChatEmail = "";
    skh.chatPartner = "";
};

skh.currentFeedCollection = "products";


skh.activeCheckoutAmount = 0;

skh.activeBoostItem = null;

// [FIX 2026-09] Usirudishe mode ya seller/agent/admin kutoka localStorage.
// App inaanza kila mara kwenye Soko la Mnunuzi (buyer) — dashboard inafunguka
// TU wakati mtumiaji ameingia mwenyewe (kupitia switchMode).
skh.currentMode = 'buyer';

skh.userUnsubscribe = null;

skh.notifUnsubscribe = null;

skh.serviceDataMap = {
    "physical": {
        "Home & Personal": {
            "Cleaning Services": { filters: ["Type of cleaning", "House size (rooms)", "Frequency (daily/weekly)", "Cleaning supplies included"] },
            "Beauty & Grooming": { filters: ["Service type", "Gender", "Location (home/salon)", "Products provided"] },
            "Laundry Services": { filters: ["Weight (kg)", "Type of clothes", "Pickup & delivery", "Turnaround time"] },
            "Home Cooking": { filters: ["Number of people", "Menu type", "Cooking location", "Dietary preference"] },
            "Home Maintenance": { filters: ["Problem type", "Urgency level", "Tools required", "Spare parts needed"] },
            "Personal Care": { filters: ["Age group", "Duration", "Special needs", "Location (home/facility)"] },
            "Babysitting & Nanny": { filters: ["Number of children", "Age group", "Live-in / Daily", "Hours per day"] },
            "Elderly & Home Nursing": { filters: ["Care level", "Shift (day/night/24h)", "Medical training needed", "Duration"] },
            "Gardening & Landscaping": { filters: ["Compound size", "Service scope", "Frequency", "Green waste removal"] },
            "Fumigation & Disinfection": { filters: ["Property type", "Area size (rooms/sqm)", "Target pest / germ", "Eco-safe chemical"] },
            "Interior Design & Setup": { filters: ["Space type", "Number of rooms", "Style preference", "Budget range"] }
        },
        "Beauty & Salon": {
            "Hair Braiding & Styling": { filters: ["Style type", "Hair length", "Extensions included", "Location (home/salon)"] },
            "Barbering & Haircut": { filters: ["Cut style", "Beard grooming", "Age group", "Location (home/salon)"] },
            "Makeup & Bridal Glam": { filters: ["Occasion (wedding/party)", "Number of people", "Trial session", "Kit provided"] },
            "Manicure & Pedicure": { filters: ["Treatment (gel/acrylic/spa)", "Nail art", "Location (home/salon)"] },
            "Skincare & Facial Spa": { filters: ["Treatment type", "Skin type", "Duration (mins)", "Products included"] },
            "Massage & Body Therapy": { filters: ["Massage style", "Duration (mins)", "Therapist preference", "Location (home/spa)"] },
            "Wig Installation & Revamp": { filters: ["Wig type (lace/frontal)", "Service (install/wash/tint)", "Location"] },
            "Henna & Body Art": { filters: ["Design complexity", "Occasion", "Coverage (hands/feet)", "Number of guests"] }
        },
        "Tailoring & Fashion": {
            "Custom Tailoring (Mavazi)": { filters: ["Garment type", "Gender", "Fabric provided by", "Completion days"] },
            "Clothing Alterations & Repair": { filters: ["Alteration type", "Number of items", "Fabric type", "Urgency"] },
            "Wedding & Bridal Sewing": { filters: ["Attire (gown/suit/kitenge)", "Number of outfits", "Fittings count", "Event date"] },
            "Uniforms Bulk Tailoring": { filters: ["Uniform type (school/work)", "Quantity", "Embroidery/logo", "Delivery timeline"] },
            "Shoe Repair & Cobbler": { filters: ["Shoe type", "Repair needed (sole/stitch/polish)", "Material", "Pairs count"] },
            "Curtains & Sofa Upholstery": { filters: ["Item type", "Size / Seats", "Fabric supplied by", "Installation included"] }
        },
        "Construction & Handyman": {
            "Building Construction": { filters: ["Project type", "Size of building", "Materials included", "Drawings available"] },
            "Electrical Installation": { filters: ["Type of electrical work", "House size", "Safety inspection needed", "Phase (single/3-phase)"] },
            "Plumbing Services": { filters: ["Problem type", "Water system type", "Materials included", "Urgency level"] },
            "Carpentry & Furniture": { filters: ["Custom design", "Material type", "Size", "Polish / finish"] },
            "Painting & Finishing": { filters: ["Area size (m²)", "Paint type", "Interior/exterior", "Materials included"] },
            "General Repairs": { filters: ["Type of repair", "Urgency level", "Parts required", "Location"] },
            "Welding & Metal Works": { filters: ["Material type", "Design complexity", "Installation needed", "Dimensions"] },
            "Roofing & Mabati Installation": { filters: ["Roof type", "Area size (m²)", "Material (timber/steel)", "Repair or new"] },
            "Tiling, Terrazzo & Flooring": { filters: ["Flooring type", "Area size (m²)", "Indoor/outdoor", "Materials included"] },
            "Gypsum & Ceiling Works": { filters: ["Ceiling design", "Area size (m²)", "Lighting cutouts", "Painting included"] },
            "Aluminium, Glass & Windows": { filters: ["Work type (doors/windows/partition)", "Glass thickness", "Number of units", "Frame colour"] },
            "Solar & Inverter Installation": { filters: ["System capacity (kW)", "Roof/ground mount", "Battery backup", "Equipment provided"] },
            "Borehole Drilling & Pumps": { filters: ["Service (survey/drill/flush/pump)", "Region/soil type", "Estimated depth (m)", "Pump type"] },
            "AC & Refrigeration Installation": { filters: ["Unit type (split/cassette/coldroom)", "BTU / capacity", "Service (install/gas/repair)", "Number of units"] }
        },
        "Automotive & Roadside": {
            "Car Mechanics & Engine Repair": { filters: ["Vehicle make & model", "Problem / service type", "Location (garage/mobile)", "Spare parts provided"] },
            "Auto Electrical & Diagnostics": { filters: ["Vehicle make & model", "OBD scan needed", "Issue (battery/starter/wiring)", "Urgency"] },
            "Tyre Repair, Balancing & Alignment": { filters: ["Vehicle type", "Service type", "Number of tyres", "Mobile service needed"] },
            "Panel Beating & Spray Painting": { filters: ["Vehicle make", "Repair scope (full/spot)", "Paint code / colour", "Insurance claim"] },
            "Car AC Repair & Gas Refill": { filters: ["Vehicle make & model", "Issue (gas/compressor/leak)", "Refrigerant type"] },
            "Motorcycle & Bajaji Repair": { filters: ["Bike/Bajaji model", "Problem type", "Spare parts needed", "Urgency"] },
            "Towing & Breakdown Recovery": { filters: ["Vehicle type", "Pickup location", "Destination garage", "Urgency (24/7)"] },
            "Car Wash & Interior Detailing": { filters: ["Vehicle size", "Package (exterior/full/buffing)", "Location (home/bay)"] },
            "Car Audio, Tint & GPS Install": { filters: ["Vehicle make", "Accessory type", "Equipment supplied by", "Warranty"] }
        },
        "Cleaning & Maintenance": {
            "House Cleaning": { filters: ["Number of rooms", "Frequency", "Deep cleaning", "Materials provided"] },
            "Office Cleaning": { filters: ["Office size", "Number of rooms", "Working hours", "Contract period"] },
            "Vehicle Cleaning": { filters: ["Vehicle type", "Wash type", "Location"] },
            "Deep Cleaning": { filters: ["Area size", "Dirt level", "Chemicals required"] },
            "Pest Control": { filters: ["Type of pest", "Area size", "Frequency", "Safety precautions"] },
            "Outdoor Maintenance": { filters: ["Area size", "Frequency", "Tools provided", "Waste disposal"] },
            "Carpet, Sofa & Mattress Wash": { filters: ["Item type", "Quantity / seats", "Stain treatment", "Drying method"] },
            "Septic Tank & Drainage Exhaust": { filters: ["Tank size / trips", "Property access", "Location", "Urgency"] },
            "Water Tank & Pool Cleaning": { filters: ["Tank/pool capacity (L)", "Sanitization included", "Location", "Frequency"] },
            "Post-Construction Cleaning": { filters: ["Building size (m²)", "Debris removal included", "Number of cleaners", "Timeline"] }
        },
        "Health & Wellness": {
            "Doctor & Clinical Consultation": { filters: ["Specialty", "Visit type (clinic/home/tele)", "Patient age group", "Urgency"] },
            "Dental Care Services": { filters: ["Treatment (checkup/filling/cleaning/braces)", "Patient age", "Insurance accepted"] },
            "Optical & Eye Care": { filters: ["Service (eye test/glasses/contact lens)", "Insurance accepted", "Appointment type"] },
            "Physiotherapy & Rehab": { filters: ["Condition / therapy type", "Sessions count", "Location (clinic/home)"] },
            "Laboratory & Diagnostic Tests": { filters: ["Test category", "Sample collection (lab/home)", "Turnaround time"] },
            "Pharmacy & Prescription Delivery": { filters: ["Prescription required", "Delivery area", "Urgency"] },
            "Mental Health & Counseling": { filters: ["Session type (individual/couples/family)", "Mode (in-person/online)", "Language"] },
            "Fitness & Personal Trainer": { filters: ["Goal (weight loss/strength/rehab)", "Sessions per week", "Location (gym/home/outdoor)"] },
            "Maternal, Antenatal & Midwifery": { filters: ["Care type", "Location (clinic/home)", "Duration / visits"] },
            "Nutrition & Dietetics": { filters: ["Goal / health condition", "Meal plan included", "Follow-up duration"] }
        },
        "Education & Training": {
            "Private Tutoring / Tuition": { filters: ["Subject(s)", "Level (primary/O-level/A-level/uni)", "Mode (home/online)", "Hours per week"] },
            "Language Classes (SW/EN/FR/AR)": { filters: ["Language", "Proficiency level", "Individual / group", "Duration"] },
            "Driving School & License Prep": { filters: ["License class (A/B/C/D)", "Transmission (manual/auto)", "Duration (weeks)", "Vehicle provided"] },
            "Computer & ICT Training": { filters: ["Course (Office/coding/design/networking)", "Level", "Certificate issued", "Duration"] },
            "Vocational & Trade Training": { filters: ["Trade (tailoring/welding/electrical/culinary)", "Duration", "Practical tools included", "Certificate"] },
            "Exam Prep (NECTA/IGCSE/IELTS)": { filters: ["Exam board", "Subjects", "Target exam date", "Mock tests included"] },
            "Music, Art & Dance Lessons": { filters: ["Instrument / discipline", "Age group", "Skill level", "Location"] },
            "Corporate & Staff Training": { filters: ["Topic (sales/safety/leadership/ICT)", "Number of trainees", "Duration (days)", "Venue"] }
        },
        "Business & Professional": {
            "Accounting, Bookkeeping & Audit": { filters: ["Business size", "Service (monthly/annual/audit)", "Software used", "Reporting period"] },
            "Tax Advisory & TRA Filing": { filters: ["Tax type (VAT/PAYE/SDL/Income)", "EFD/VFD setup", "Business type", "Frequency"] },
            "Legal & Advocate Services": { filters: ["Practice area (contracts/land/family/corporate)", "Service (advice/drafting/court)", "Urgency"] },
            "Company Registration (BRELA/TIN)": { filters: ["Entity type (sole/Ltd/NGO)", "Services (name/TIN/license/OSHA)", "Timeline"] },
            "Architecture & Quantity Surveying": { filters: ["Project type", "Drawing scope (2D/3D/BOQ)", "Plot/floor size (m²)", "Permit support"] },
            "Real Estate & Property Brokerage": { filters: ["Transaction (buy/sell/rent/manage)", "Property type", "Location", "Commission/fee model"] },
            "Clearing & Forwarding (Customs)": { filters: ["Port / border (DSM/Tanga/Namanga)", "Cargo type", "Mode (sea/air/road)", "Container/weight"] },
            "HR, Recruitment & Payroll": { filters: ["Service scope", "Number of roles / staff", "Industry", "Timeline"] },
            "Printing, Branding & Signage": { filters: ["Item type (cards/banners/shirts/signs)", "Quantity", "Design included", "Turnaround"] },
            "Business Consulting & Plans": { filters: ["Deliverable (business plan/proposal/feasibility)", "Industry", "Purpose (bank/investor/grant)"] }
        },
        "Finance & Insurance": {
            "Insurance Brokerage (Motor/Health)": { filters: ["Cover type (motor/health/property/life)", "Sum insured / level", "Insurer preference", "Duration"] },
            "Loan & Mortgage Advisory": { filters: ["Loan type (business/personal/mortgage)", "Target amount", "Collateral available"] },
            "Microfinance & SACCOS Setup": { filters: ["Group / institution type", "Service needed", "Member count"] },
            "Mobile Money / Wakala Support": { filters: ["Network(s)", "Service (float/onboarding/POS)", "Location"] },
            "Investment & Wealth Advisory": { filters: ["Asset class (bonds/shares/real estate)", "Goal", "Consultation mode"] },
            "Payroll & Statutory Compliance": { filters: ["Staff count", "Schemes (NSSF/WCF/NHIF/PAYE)", "Frequency"] }
        },
        "Jobs & Staffing": {
            "Domestic Helpers / Househelp": { filters: ["Arrangement (live-in/day)", "Duties (cleaning/cooking/kids)", "Experience", "Location"] },
            "Drivers for Hire": { filters: ["License class", "Vehicle type", "Duration (trip/daily/monthly)", "Route scope"] },
            "Casual Labor & Day Workers": { filters: ["Work type (loading/cleaning/digging)", "Number of workers", "Duration (days)", "Location"] },
            "Construction Fundis / Masons": { filters: ["Specialty (mason/steel/plaster/helper)", "Number of fundis", "Duration", "Site location"] },
            "Event Waiters, Ushers & Stewards": { filters: ["Event type", "Staff count", "Uniform provided", "Hours"] },
            "Farm & Plantation Workers": { filters: ["Task (planting/weeding/harvest/herding)", "Number of workers", "Season/duration", "Accommodation"] },
            "Office Reception & Admin Staff": { filters: ["Contract (temp/full-time)", "Languages", "Software skills", "Location"] },
            "Shop Attendants & Cashiers": { filters: ["Shop type", "POS experience", "Shift hours", "Location"] }
        },
        "Hospitality & Tourism": {
            "Hotels & Resorts Booking": { filters: ["Room type", "Guests count", "Nights", "Meal plan (BB/HB/FB)"] },
            "Serviced Apartments & Short Stays": { filters: ["Bedrooms", "Guests count", "Duration (nights/weeks)", "Wi-Fi & AC"] },
            "Safari & Wildlife Tour Operators": { filters: ["Park(s) (Serengeti/Ngorongoro/Mikumi)", "Days count", "Group size", "Tier (budget/mid/luxury)"] },
            "Zanzibar & Beach Excursions": { filters: ["Activity (diving/Spice tour/boat)", "Group size", "Pickup included", "Duration"] },
            "Mountain Trekking (Kilimanjaro/Meru)": { filters: ["Mountain & route", "Days count", "Group size", "Gear rental included"] },
            "Tour Guides & Translators": { filters: ["Language(s)", "Region / site", "Days count", "License / certification"] },
            "Airport Transfers & Shuttles": { filters: ["Airport", "Destination", "Passengers & luggage", "Vehicle class"] },
            "Conference Halls & Meeting Venues": { filters: ["Capacity (guests)", "Equipment (projector/PA/Wi-Fi)", "Catering included", "Hours/days"] }
        },
        "Security & Safety": {
            "Security Guards & Patrols": { filters: ["Site type (home/office/event/site)", "Number of guards", "Shift (day/night/24h)", "Armed/unarmed"] },
            "Event Bouncers & Crowd Control": { filters: ["Event type", "Guest count", "Number of personnel", "Hours"] },
            "Electric Fence & Alarm Install": { filters: ["Perimeter length (m)", "Property type", "Materials included", "Response link"] },
            "Fire Safety & Extinguisher Service": { filters: ["Service (refill/install/audit/drill)", "Number of units", "Building type"] },
            "VIP & Close Protection": { filters: ["Duration", "Location / itinerary", "Number of officers", "Vehicle needed"] }
        },
        "Logistics & Moving": {
            "House & Office Relocation": { filters: ["Size (rooms / desks)", "From → To area", "Packing & boxes included", "Helpers count"] },
            "Same-Day Local Courier": { filters: ["Parcel size / weight", "Pickup & dropoff", "Vehicle (boda/van)", "Urgency"] },
            "Warehousing & Storage": { filters: ["Space needed (sqm / pallets)", "Goods type", "Cold/dry storage", "Duration"] },
            "Packaging & Crating": { filters: ["Item type (fragile/export)", "Quantity", "Materials supplied", "Location"] },
            "Intercity Freight & Consolidation": { filters: ["Route (from → to)", "Weight / volume", "Cargo type", "Insurance needed"] }
        },
        "Event & Entertainment": {
            "Event Planning": { filters: ["Event type", "Guest count", "Location", "Budget range"] },
            "DJ & Music": { filters: ["Event type", "Duration (hours)", "Music genre", "Equipment provided"] },
            "Sound Systems": { filters: ["Event size", "Indoor/outdoor", "Technician needed"] },
            "Decoration Services": { filters: ["Theme type", "Venue size", "Color scheme", "Flowers (fresh/silk)"] },
            "Photography & Video": { filters: ["Event duration", "Number of photographers", "Editing required", "Drone coverage"] },
            "MC / Host Services": { filters: ["Event type", "Language preference", "Duration"] },
            "Entertainment Performers": { filters: ["Performance type", "Duration", "Audience size"] },
            "Live Band & Traditional Dance": { filters: ["Group style (band/ngoma/taarab/choir)", "Duration", "Sound included", "Event type"] },
            "Kids Party & Bouncing Castle": { filters: ["Activity (clown/face paint/castle)", "Kids count", "Duration (hours)", "Location"] },
            "Stage, Lighting & LED Screens": { filters: ["Event size", "Screen / stage size", "Indoor/outdoor", "Generator needed"] },
            "Wedding Invitation & Card Design": { filters: ["Format (printed/digital/video)", "Quantity", "Theme/colours", "Turnaround"] }
        },
        "Tech & Repair": {
            "Phone Repair": { filters: ["Phone brand/model", "Problem type", "Spare parts needed", "Warranty"] },
            "Computer Repair": { filters: ["Device type", "Problem category", "Onsite/offsite", "Data backup needed"] },
            "Network Setup": { filters: ["Location size", "Number of devices", "Speed requirements", "Hardware provided"] },
            "Electronics Repair": { filters: ["Device type", "Fault description", "Warranty needed"] },
            "Printer Services": { filters: ["Machine type", "Error type", "Replacement parts needed"] },
            "CCTV Systems": { filters: ["Number of cameras", "Indoor/outdoor", "Remote access needed", "Storage (days)"] },
            "TV & Audio System Repair": { filters: ["TV brand & size", "Fault (screen/backlight/power/sound)", "Home visit / shop"] },
            "Fridge, Freezer & Washer Repair": { filters: ["Appliance type & brand", "Fault description", "Home visit needed"] },
            "DSTV, AzamTV & Dish Installation": { filters: ["Provider", "Service (new install/align/decoder)", "Cable length"] },
            "Smart Home & Gate Automation": { filters: ["System (gate motor/smart lock/lights)", "Property type", "Hardware included"] }
        },
        "Industrial Support": {
            "Machine Maintenance": { filters: ["Machine type", "Industry type", "Downtime urgency"] },
            "Industrial Installation": { filters: ["Plant size", "Machine complexity", "Installation timeline"] },
            "Warehouse Support": { filters: ["Warehouse size", "Type of goods", "Staff required"] },
            "Logistics Handling": { filters: ["Load weight", "Transport type", "Distance"] },
            "Quality Control": { filters: ["Product type", "Inspection depth", "Certification needed"] },
            "Heavy Equipment": { filters: ["Equipment type", "Job size", "Operator required"] },
            "Generator Servicing & Repair": { filters: ["Generator kVA & brand", "Service (routine/fault/ATS)", "Location"] },
            "Metal Fabrication & Machining": { filters: ["Material", "Drawing / spec available", "Quantity", "Finish"] },
            "Waste & Scrap Collection": { filters: ["Waste type (metal/plastic/e-waste)", "Estimated weight", "Location"] }
        },
        "Agriculture Support": {
            "Farm Preparation": { filters: ["Farm size", "Type of land", "Equipment needed"] },
            "Crop Production": { filters: ["Crop type", "Growth stage", "Pest type"] },
            "Irrigation Systems": { filters: ["Farm size", "Water source", "System type"] },
            "Livestock Services": { filters: ["Animal type", "Herd size", "Disease issue"] },
            "Agricultural Advisory": { filters: ["Farm goal", "Crop type", "Soil condition"] },
            "Post-Harvest Services": { filters: ["Crop type", "Quantity", "Storage duration"] },
            "Veterinary & Artificial Insemination": { filters: ["Animal type", "Service (vaccine/treatment/AI)", "Herd size", "Location"] },
            "Tractor Ploughing & Harvesting": { filters: ["Farm size (acres)", "Service (plough/harrow/harvest)", "Crop", "Region"] },
            "Soil Testing & Lab Analysis": { filters: ["Number of samples", "Farm size (acres)", "Report type"] },
            "Greenhouse Construction": { filters: ["Dimensions (m)", "Crop type", "Drip kit included", "Location"] },
            "Drone Spraying & Farm Mapping": { filters: ["Farm size (acres)", "Crop type", "Service (spray/NDVI map)", "Location"] }
        }
    },
    "online": {
        "Creative Freelancing": {
            "Graphic Design": { filters: ["Design type", "Purpose", "File format", "Revisions included"] },
            "Video Production": { filters: ["Video length", "Platform", "Style", "Subtitles included"] },
            "Photography": { filters: ["Event type", "Number of photos", "Editing level"] },
            "Content Writing": { filters: ["Topic", "Word count", "Tone", "Language (SW/EN)"] },
            "Web & App Design": { filters: ["Project type", "Number of pages", "Features required"] },
            "Social Media Management": { filters: ["Platform", "Posting frequency", "Ad budget"] },
            "Digital AI Services": { filters: ["Use case", "Platform integration", "Complexity level"] },
            "Logo & Brand Identity": { filters: ["Business industry", "Deliverables (logo/guide/kit)", "Concepts count", "Timeline"] },
            "Motion Graphics & 3D Animation": { filters: ["Duration (seconds)", "Style (2D/3D/explainer)", "Voiceover needed", "Format"] },
            "UI/UX Prototyping (Figma)": { filters: ["Product (mobile/web)", "Number of screens", "Interactive prototype"] }
        },
        "Software & IT": {
            "Web & App Dev": { filters: ["Project type", "Programming language", "Required skills"] },
            "Mobile App Development (iOS/Android)": { filters: ["Platform (Android/iOS/Flutter)", "Key features", "Backend included", "Timeline"] },
            "E-Commerce & Payment Integration": { filters: ["Platform (custom/Shopify/Woo)", "Payments (M-Pesa/cards)", "Product count"] },
            "POS, ERP & Inventory Systems": { filters: ["Business type", "Number of branches", "Cloud / offline", "EFD/VFD ready"] },
            "API & WhatsApp Bot Integration": { filters: ["System / API", "Automation flow", "Hosting included"] },
            "Cybersecurity & Penetration Test": { filters: ["Target (web/app/network)", "Scope", "Report included"] },
            "Database & Cloud DevOps": { filters: ["Cloud provider", "Task (setup/migrate/optimize)", "Support level"] },
            "QA Testing & Bug Fixing": { filters: ["App type", "Test scope", "Issue count", "Urgency"] }
        },
        "Digital Marketing": {
            "Campaigns": { filters: ["Platform", "Campaign duration", "Target audience"] },
            "Facebook, Instagram & TikTok Ads": { filters: ["Platform(s)", "Objective (sales/leads/reach)", "Monthly ad spend", "Creatives included"] },
            "Google Ads & Search Marketing": { filters: ["Campaign type (search/display/YouTube)", "Target region", "Duration"] },
            "SEO & Website Ranking": { filters: ["Website URL / niche", "Scope (audit/on-page/local)", "Duration (months)"] },
            "Influencer & UGC Marketing": { filters: ["Platform", "Niche", "Deliverables (reels/posts)", "Follower tier"] },
            "Email, SMS & WhatsApp Marketing": { filters: ["Channel", "Audience size", "Frequency", "Template design"] },
            "Google Business Profile Setup": { filters: ["Business category", "Locations count", "Verification help"] }
        },
        "Writing & Translation": {
            "Languages": { filters: ["Topic", "Word count", "Languages"] },
            "Swahili ↔ English Translation": { filters: ["Document type", "Word / page count", "Certified / general", "Deadline"] },
            "Copywriting & Sales Pages": { filters: ["Format (ads/web/brochure)", "Language", "Target audience", "Word count"] },
            "CV, Resume & Cover Letters": { filters: ["Career level", "Industry", "LinkedIn optimization", "Turnaround"] },
            "Business Proposals & Grant Writing": { filters: ["Purpose (tender/donor/investor)", "Page count", "Deadline"] },
            "Proofreading & Academic Editing": { filters: ["Document type", "Word count", "Formatting style", "Language"] },
            "Transcription & Subtitling": { filters: ["Audio/video length (mins)", "Language(s)", "Output format (SRT/Doc)"] }
        },
        "Media Production": {
            "Editing": { filters: ["Video length", "Platform", "Style"] },
            "Short-Form Reels / TikTok Editing": { filters: ["Number of clips", "Captions & effects", "Turnaround"] },
            "YouTube Video Editing": { filters: ["Raw footage length", "Final duration", "Thumbnail included"] },
            "Voiceover & Radio Jingles": { filters: ["Language (SW/EN)", "Voice gender/tone", "Script length", "Background music"] },
            "Audio Mixing & Podcast Editing": { filters: ["Track length (mins)", "Service (clean/mix/master)", "Format"] },
            "Photo Retouching & Background Edit": { filters: ["Number of images", "Edit level", "Delivery format"] }
        },
        "AI Services": {
            "Prompt Engineering": { filters: ["Use case", "Platform integration", "Complexity level"] },
            "AI Chatbots & Customer Support": { filters: ["Channel (WhatsApp/Web/IG)", "Languages (SW/EN)", "FAQ size"] },
            "Workflow Automation (Make/Zapier)": { filters: ["Apps to connect", "Number of workflows", "Maintenance included"] },
            "AI Data Analytics & Dashboards": { filters: ["Data source", "Tool (Excel/PowerBI/Python)", "KPIs needed"] },
            "AI Product Photos & Creatives": { filters: ["Number of products", "Style / backdrop", "Output size"] },
            "Custom ML / LLM Solutions": { filters: ["Problem statement", "Dataset availability", "Deployment mode"] }
        },
        "Virtual Business": {
            "Office Support": { filters: ["Task type", "Work hours", "Remote/onsite"] },
            "Virtual Assistant (Executive)": { filters: ["Hours per week", "Tasks (email/calendar/calls)", "Time zone", "Languages"] },
            "Data Entry & Excel Processing": { filters: ["Volume (rows/pages)", "Format (Excel/Sheets/CRM)", "Deadline"] },
            "Customer Care & Live Chat": { filters: ["Channels (phone/WhatsApp/email)", "Hours coverage", "Languages"] },
            "Market Research & Lead Generation": { filters: ["Target industry/country", "Number of leads/pages", "Deliverable format"] },
            "Presentation & Pitch Deck Design": { filters: ["Number of slides", "Tool (PowerPoint/Canva/Keynote)", "Content provided"] }
        },
        "Online Coaching": {
            "Coaching & Lessons": { filters: ["Session Type", "Subject", "Duration"] },
            "Online Academic Tutoring": { filters: ["Subject", "Level", "Platform (Zoom/Meet)", "Sessions per week"] },
            "Business & Startup Mentorship": { filters: ["Business stage", "Focus area", "Sessions count"] },
            "Career & Interview Coaching": { filters: ["Industry", "Mock interview included", "Duration"] },
            "Language Conversation Practice": { filters: ["Language", "Current level", "Sessions count"] },
            "Online Fitness & Nutrition Coach": { filters: ["Goal", "Check-in frequency", "Duration (weeks)"] },
            "Tech & Coding Bootcamps": { filters: ["Stack / tool", "Level", "Live / recorded", "Duration"] }
        },
        "Website Services": {
            "Site Setup": { filters: ["Project type", "Number of pages", "Features required"] },
            "WordPress & WooCommerce Sites": { filters: ["Site type (business/shop/blog)", "Pages count", "Hosting/domain included"] },
            "Landing Pages & Sales Funnels": { filters: ["Goal (leads/product launch)", "Copywriting included", "Turnaround"] },
            "Domain, Hosting & Email Setup": { filters: ["Domain (.co.tz/.com)", "Email accounts count", "SSL included"] },
            "Website Speed & Maintenance": { filters: ["Platform", "Scope (backup/updates/speed)", "Frequency"] },
            "Website Redesign & Fixes": { filters: ["Current site type", "Issues / goals", "Timeline"] }
        },
        "Remote Support": {
            "Tech Help": { filters: ["Technical Support", "Software Troubleshooting", "Device Configuration"] },
            "Software Install & Virus Removal": { filters: ["OS (Windows/Mac/Linux)", "Issue type", "Remote tool"] },
            "Microsoft 365 / Google Workspace": { filters: ["Number of users", "Task (setup/migrate/support)", "Domain ready"] },
            "Remote Accounting Software Help": { filters: ["Software (QuickBooks/Tally/Wave)", "Task", "Urgency"] },
            "Phone & Cloud Backup Setup": { filters: ["Device (Android/iPhone)", "Cloud service", "Data size"] }
        },
        "Finance & Legal Online": {
            "Online Tax & TRA Consultation": { filters: ["Tax category", "Business/individual", "Filing needed"] },
            "Contract Drafting & Review": { filters: ["Contract type", "Jurisdiction (TZ/EA/Intl)", "Turnaround"] },
            "Remote Bookkeeping (Monthly)": { filters: ["Monthly transactions", "Software", "Currency"] },
            "Online Business Valuation": { filters: ["Business size", "Purpose", "Financials ready"] }
        },
        "Travel & Booking Online": {
            "Flight Ticket & Visa Assistance": { filters: ["Destination country", "Passengers", "Travel dates", "Visa type"] },
            "Custom Safari & Trip Itinerary": { filters: ["Destinations", "Days count", "Budget tier", "Group size"] },
            "Hotel & Ferry Reservations": { filters: ["Route / city", "Check-in date", "Guests count"] }
        }
    },
    "food": {
        "Food Services": {
            "Restaurants Food": { filters: ["Restaurant type", "Menu items", "Serving size", "Delivery available"] },
            "Catering Services": { filters: ["Event type", "Number of guests", "Menu selection", "Serving staff included"] },
            "Street Food": { filters: ["Food type", "Portion size", "Location"] },
            "Personal Chef": { filters: ["Service duration", "Meal plan type", "Number of people"] },
            "Food Delivery": { filters: ["Pickup location", "Delivery location", "Urgency"] },
            "Meal Prep Plans": { filters: ["Goal", "Calories target", "Duration plan", "Meals per day"] },
            "Office & Corporate Lunch Plans": { filters: ["Number of staff", "Days per week", "Menu variety", "Delivery time"] },
            "Nyama Choma & BBQ Catering": { filters: ["Meat type (mbuzi/beef/chicken/fish)", "Guest count", "Grill & chef included", "Location"] },
            "Traditional Tanzanian Dishes": { filters: ["Dish (pilau/biriani/ugali/ndizi/wali)", "Portions", "Spice level", "Delivery"] },
            "Swahili Bites & Breakfast Packs": { filters: ["Items (vitumbua/mandazi/chapati/samosa)", "Quantity", "Event / daily", "Delivery time"] },
            "Healthy, Vegan & Keto Meals": { filters: ["Diet type", "Portions / plan", "Allergies / exclusions"] },
            "School & Institutional Catering": { filters: ["Headcount", "Meals per day", "Contract duration", "Location"] }
        },
        "Bakery & Confectionery": {
            "Wedding & Send-Off Cakes": { filters: ["Number of tiers", "Flavour(s)", "Theme / colours", "Guest count"] },
            "Birthday & Custom Cakes": { filters: ["Weight (kg)", "Flavour", "Design / photo cake", "Delivery date"] },
            "Cupcakes, Muffins & Pastries": { filters: ["Item type", "Quantity (dozen/box)", "Flavour(s)", "Custom icing"] },
            "Fresh Bread, Buns & Croissants": { filters: ["Type", "Quantity", "Wholesale / retail", "Pickup/delivery"] },
            "Cookies, Biscuits & Desserts": { filters: ["Assortment", "Pack size", "Dietary (eggless/sugar-free)"] }
        },
        "Beverages & Coffee Bar": {
            "Fresh Juices & Smoothies Bar": { filters: ["Flavours", "Litres / cups", "No added sugar", "Event or daily"] },
            "Mobile Coffee & Tea Station": { filters: ["Event type", "Guest count", "Barista included", "Hours"] },
            "Mocktails & Cocktail Bartending": { filters: ["Event type", "Guest count", "Alcoholic / non-alcoholic", "Glassware included"] },
            "Drinking Water & Ice Supply": { filters: ["Type (dispensers/bottles/ice)", "Quantity", "Delivery area", "Frequency"] }
        }
    },
    "rental": {
        "Rental Services": {
            "Property Rentals": { filters: ["Property type", "Location", "Size", "Duration"] },
            "Vehicle Rentals": { filters: ["Vehicle type", "Fuel policy", "Driver included", "Duration (days)"] },
            "Equipment Rentals": { filters: ["Equipment type", "Power capacity", "Duration"] },
            "Event Rentals": { filters: ["Event type", "Guest size", "Setup needed", "Duration"] },
            "Agricultural Rentals": { filters: ["Farm size", "Crop type", "Duration"] },
            "Furniture Rentals": { filters: ["Item type", "Condition", "Duration"] },
            "Tents, Chairs & Tables Rental": { filters: ["Guest capacity", "Tent style", "Chairs/tables count", "Delivery & setup"] },
            "Generator & Power Backup Rental": { filters: ["Capacity (kVA)", "Fuel included", "Duration (hours/days)", "Operator needed"] },
            "Construction & Scaffolding Rental": { filters: ["Equipment (mixer/vibrator/scaffold)", "Quantity", "Duration (days/weeks)", "Site location"] },
            "Sound, PA & Stage Equipment Rental": { filters: ["Crowd size", "Items needed", "Technician included", "Duration"] },
            "Wedding & VIP Car Hire": { filters: ["Car model(s)", "Number of cars", "Chauffeur & ribbon included", "Hours"] },
            "Safari 4x4 & Tour Vehicle Rental": { filters: ["Vehicle (Land Cruiser/Prado)", "Self-drive / driver-guide", "Days count", "Camping gear"] },
            "Heavy Machinery Rental": { filters: ["Machine (excavator/grader/crane/forklift)", "Operator & fuel", "Duration", "Site"] },
            "Cold Room & Freezer Truck Rental": { filters: ["Capacity", "Temperature range", "Duration", "Location"] }
        },
        "Fashion & Event Wear Rental": {
            "Wedding Gown & Veil Rental": { filters: ["Size", "Style", "Accessories included", "Rental days"] },
            "Men's Suits & Tuxedos Rental": { filters: ["Size", "Colour / style", "Shoes/tie included", "Rental days"] },
            "Bridesmaids & Evening Dresses": { filters: ["Quantity", "Colour theme", "Sizes", "Event date"] },
            "Traditional & Cultural Attire": { filters: ["Culture / style", "Gender", "Quantity", "Duration"] },
            "Graduation Gowns Rental": { filters: ["Level (cert/dip/degree/masters)", "University colour", "Quantity", "Days"] }
        },
        "Electronics & Camera Rental": {
            "Camera, Lens & Gimbal Rental": { filters: ["Equipment model", "Accessories needed", "Rental days", "ID deposit"] },
            "Drone Rental (with/without Pilot)": { filters: ["Drone model", "Pilot included", "Duration", "Location"] },
            "Projector, TV & Screen Rental": { filters: ["Size / brightness", "Stand & cables", "Rental days", "Setup"] },
            "Laptops & Office IT Rental": { filters: ["Quantity", "Specs required", "Duration (days/months)"] },
            "Gaming Console & VR Rental": { filters: ["Console (PS5/Xbox/VR)", "Controllers count", "Duration (days)"] }
        }
    }
};

skh.sysConfig = {
        bidhaa: { active: true, boost: true, sub: true, comm: true },
        huduma: { active: true, boost: true, sub: true, comm: true },
        usafiri: { active: true, boost: true, sub: true, comm: true },
        //  Alert System: Inadhibiti kama Announcement Bar inaruhusiwa kuonyesha
        // Mienendo ya Biashara Live (Auction/Price Drop/Group Buy).
        // Ikiwa Admin ameizima, bar inarudi kwenye matangazo ya kawaida (normal) tu.
        alerts: { active: true },
        //  MFUMO WA MALIPO (Payments): Admin-controlled PER-FEATURE switches.
        //   KILA ADA ina kitufe chake — hakuna switch ya jumla tena.
        //   true = LAZIMA ULIPE | false (default) = FREE (bure).
        //   - deposit:              TSh 1,300 deposit ya mnada/group-buy/price-drop
        //   - subscription:         ada ya usajili wa duka (mwezi/mwaka)
        //   - boost:                ada ya kukuza tangazo
        //   - commission:           5% platform fee kwenye escrow/SokoPay
        //   - offline_registration: TSh 2,100 usajili wa mwanachama asiye na simu
        //   - agent_registration:   TSh 3,100 usajili wa wakala
        fees: {
            deposit: false,
            subscription: false,
            boost: false,
            commission: false,
            offline_registration: false,
            agent_registration: false
        }
    };

// [FIX 2026-09] MALIPO KIMOJA-KIMOJA (PER-FEATURE) — hakuna switch ya jumla tena.
// Kila ada ina kitufe chake kwenye admin dashboard (deposit, subscription, boost,
// commission, offline_registration, agent_registration).
//   - paymentGate(feature)  -> je, ada HUSIKA imewashwa?
//   - paymentsEnabled()     -> (compat) true ikiwa ANGALAU ada moja imewashwa.
// [MIGRATION] fees.enabled ya zamani (global) bado inaheshimiwa mpaka admin abonyeze
// toggle mpya yoyote — toggleSys('fees', ...) inaibadilisha kuwa per-feature.
skh.paymentsEnabled = function paymentsEnabled() {
    try {
        const cfg = (window.sysConfig && window.sysConfig.fees) || (skh.sysConfig && skh.sysConfig.fees);
        if (!cfg) return false;
        // [FLIP-FLOP FIX 2026-09-17] Per-feature field IPO = ndiyo authoritative.
        // Legacy `enabled` ni fallback TU kama hakuna per-feature kamwe — vinginevyo
        // legacy `fees.enabled=false` ingeraidi haijauza chuma b(lipa sys toggle).
        const keys = ['deposit','subscription','boost','commission','offline_registration','agent_registration'];
        if (keys.some(function (k) { return k in cfg; })) {
            return keys.some(function (k) { return cfg[k] === true; });
        }
        if (typeof cfg.enabled === 'boolean') return cfg.enabled === true; // global ya zamani
        return false;
    } catch (e) { /* default: free */ }
    return false;
};
window.skhIsPaidMode = skh.paymentsEnabled; // alias kwa sehemu nyingine

skh.paymentGate = function paymentGate(feature) {
    try {
        const cfg = (window.sysConfig && window.sysConfig.fees) || (skh.sysConfig && skh.sysConfig.fees);
        if (!cfg) return false;
        // [FLIP-FLOP FIX 2026-09-17] Angalia per-feature KWANZA; legacy `enabled`
        // inaweza kushika ON/OFF kinyume na badiliko jipya admin alibofanya —
        // hili ndiyo lilikuwa chanzo cha switch "ikarudi OFF baada ya ON".
        if (feature in cfg) return cfg[feature] === true;
        if (typeof cfg.enabled === 'boolean') return cfg.enabled === true; // legacy fallback
        return false; // default: FREE
    } catch (e) { /* default: free */ }
    return false;
};
window.skhPaymentGate = skh.paymentGate; // ipatikane kwenye UI ya admin

skh.advancedCategories = { "Vyakula na Vinywaji (Food)": {
        icon: "",
        subcategories: { "Grains & Cereals": { filters: ["Brand", "Origin", "Grade", "Moisture", "Others"], stockTypes: ["Kg", "Bag", "Sack", "Ton"] }, "Cooking Oils": { filters: ["Brand", "Volume", "Type", "Origin", "Others"], stockTypes: ["Bottle", "Tin", "Drum", "Litre"] }, "Dairy Products": { filters: ["Brand", "Volume", "Fat Content", "Expiry", "Others"], stockTypes: ["Packet", "Bottle", "Box"] }, "Snacks & Confectionery": { filters: ["Brand", "Flavor", "Weight", "Expiry", "Others"], stockTypes: ["Piece", "Pack", "Box"] }, "Sugar & Sweeteners": { filters: ["Brand", "Weight", "Purity", "Others"], stockTypes: ["Kg", "Bag", "Sack"] }, "Salt Products": { filters: ["Brand", "Weight", "Type", "Others"], stockTypes: ["Piece", "Pack", "Bag"] }, "Spices & Seasonings": { filters: ["Brand", "Weight", "Origin", "Others"], stockTypes: ["Pack", "Kg", "Box"] }, "Bakery Products": { filters: ["Brand", "Weight", "Freshness", "Others"], stockTypes: ["Piece", "Pack"] }, "Beverages": { filters: ["Brand", "Volume", "Flavor", "Others"], stockTypes: ["Bottle", "Can", "Crate"] }, "Meat Products": { filters: ["Type", "Weight", "Freshness", "Source", "Others"], stockTypes: ["Kg", "Tray"] }, "Fish & Seafood": { filters: ["Type", "Weight", "Freshness", "Source", "Others"], stockTypes: ["Kg", "Crate", "Piece"] }
        }
    }, "Kilimo (Agriculture)": {
        icon: "",
        subcategories: { "Crop Production": { filters: ["Variety", "Season", "Moisture", "Grade", "Others"], stockTypes: ["Kg", "Bag", "Sack", "Ton"] }, "Seeds & Planting": { filters: ["Variety", "Germination Rate", "Treatment", "Others"], stockTypes: ["Packet", "Kg", "Bag"] }, "Fertilizers": { filters: ["Brand", "NPK Ratio", "Weight", "Form", "Others"], stockTypes: ["Bag", "Kg", "Ton"] }, "Pesticides & Herbicides": { filters: ["Brand", "Active Ingredient", "Volume", "Others"], stockTypes: ["Bottle", "Can", "Pack"] }, "Farm Tools": { filters: ["Brand", "Material", "Size", "Power Type", "Others"], stockTypes: ["Piece", "Set"] }, "Irrigation Supplies": { filters: ["Brand", "Size", "Material", "Capacity", "Others"], stockTypes: ["Piece", "Roll", "Set"] }
        }
    }, "Ufugaji (Livestock)": {
        icon: "",
        subcategories: { "Live Animals": { filters: ["Breed", "Age", "Weight", "Gender", "Health", "Others"], stockTypes: ["Head", "Piece"] }, "Meat & Protein": { filters: ["Cut Type", "Fresh/Frozen", "Weight", "Others"], stockTypes: ["Kg", "Tray"] }, "Dairy & Animal Products": { filters: ["Volume", "Fat Content", "Brand", "Expiry", "Others"], stockTypes: ["Bottle", "Packet", "Tray"] }, "Animal Feed & Nutrition": { filters: ["Brand", "Animal Type", "Form", "Weight", "Others"], stockTypes: ["Bag", "Kg", "Sack"] }, "Poultry Products": { filters: ["Type", "Breed", "Age", "Health", "Others"], stockTypes: ["Bird", "Tray", "Box"] }, "Fish & Aquaculture": { filters: ["Type", "Weight", "Source", "Freshness", "Others"], stockTypes: ["Kg", "Fingerling", "Crate"] }
        }
    }, "Afya na Pharmacy (Health)": {
        icon: "",
        subcategories: { "Medicines": { filters: ["Generic Name", "Brand", "Dosage", "Form", "Prescription", "Others"], stockTypes: ["Tablet", "Bottle", "Box"] }, "Medical Supplies": { filters: ["Brand", "Size", "Sterility", "Disposable", "Others"], stockTypes: ["Piece", "Box", "Pack"] }, "OTC Products": { filters: ["Brand", "Usage", "Form", "Age Group", "Others"], stockTypes: ["Piece", "Bottle", "Box"] }, "Veterinary Medicines": { filters: ["Brand", "Animal Type", "Dosage", "Form", "Others"], stockTypes: ["Tablet", "Bottle", "Pack"] }, "Health Supplements": { filters: ["Brand", "Ingredient", "Form", "Target Group", "Others"], stockTypes: ["Bottle", "Box", "Pack"] }, "Personal Health Care": { filters: ["Brand", "Purpose", "Skin Type", "Others"], stockTypes: ["Piece", "Bottle", "Pack"] }
        }
    }, "Mavazi na Fashoni (Fashion)": {
        icon: "",
        subcategories: { "Men's Wear": { filters: ["Brand", "Size", "Color", "Material", "Fit Type", "Others"], stockTypes: ["Piece", "Pack", "Bale"] }, "Women's Wear": { filters: ["Brand", "Size", "Color", "Material", "Style", "Others"], stockTypes: ["Piece", "Pack", "Bale"] }, "Footwear": { filters: ["Brand", "Shoe Size", "Color", "Material", "Others"], stockTypes: ["Pair", "Box"] }, "Kids & Baby Wear": { filters: ["Age Group", "Size", "Color", "Material", "Gender", "Others"], stockTypes: ["Piece", "Set", "Pack"] }
        }
    }, "Vito na Saa (Luxury)": {
        icon: "",
        subcategories: { "Jewelry": { filters: ["Material", "Purity", "Weight", "Gemstone", "Others"], stockTypes: ["Piece", "Gram", "Set"] }, "Watches": { filters: ["Brand", "Movement", "Water Resistance", "Material", "Others"], stockTypes: ["Piece", "Box"] }, "Luxury Accessories": { filters: ["Brand", "Material", "Gender", "Authenticity", "Others"], stockTypes: ["Piece", "Box"] }, "Precious Materials & Gems": { filters: ["Type", "Carat", "Clarity", "Certification", "Others"], stockTypes: ["Gram", "Piece"] }
        }
    }, "Electronics & Teknoloji (Tech)": {
        icon: "",
        subcategories: { "Mobile Phones": { filters: ["Brand", "Model", "RAM", "Storage", "Battery", "Others"], stockTypes: ["Piece", "Box"] }, "Computers & Laptops": { filters: ["Brand", "Processor", "RAM", "Storage", "Graphics", "Others"], stockTypes: ["Piece", "Box"] }, "TVs & Displays": { filters: ["Brand", "Size", "Resolution", "Smart Features", "Others"], stockTypes: ["Piece", "Box"] }, "Audio Devices": { filters: ["Brand", "Type", "Connectivity", "Battery", "Others"], stockTypes: ["Piece", "Box", "Set"] }, "Gaming Devices": { filters: ["Brand", "Console Type", "Storage", "Condition", "Others"], stockTypes: ["Piece", "Box", "Set"] }, "Office Technology": { filters: ["Brand", "Type", "Connectivity", "Color Support", "Others"], stockTypes: ["Piece", "Box"] }
        }
    }, "Samani na Nyumbani (Home)": {
        icon: "",
        subcategories: { "Furniture": { filters: ["Material", "Size", "Color", "Assembly Type", "Others"], stockTypes: ["Piece", "Set"] }, "Bedroom Essentials": { filters: ["Size", "Material", "Thickness", "Color", "Others"], stockTypes: ["Piece", "Set", "Pack"] }, "Kitchen & Dining": { filters: ["Material", "Capacity", "Set Type", "Brand", "Others"], stockTypes: ["Piece", "Set", "Pack"] }, "Home Appliances": { filters: ["Brand", "Power", "Capacity", "Warranty", "Others"], stockTypes: ["Piece", "Box"] }, "Home Decor": { filters: ["Style", "Color", "Material", "Size", "Others"], stockTypes: ["Piece", "Set"] }, "Storage & Organization": { filters: ["Material", "Size", "Capacity", "Others"], stockTypes: ["Piece", "Pack"] }
        }
    }, "Ujenzi na Hardware (Hardware)": {
        icon: "",
        subcategories: { "Building Materials": { filters: ["Type", "Grade", "Dimensions", "Others"], stockTypes: ["Piece", "Ton", "Truck Load", "Bag", "Cubic Meter"] }, "Cement & Concrete": { filters: ["Brand", "Weight", "Strength Grade", "Others"], stockTypes: ["Bag", "Ton"] }, "Tools & Equipment": { filters: ["Brand", "Power Type", "Size", "Warranty", "Others"], stockTypes: ["Piece", "Set", "Box"] }, "Electrical Supplies": { filters: ["Brand", "Voltage", "Type", "Amperage", "Others"], stockTypes: ["Piece", "Roll", "Box"] }, "Plumbing Supplies": { filters: ["Brand", "Material", "Size", "Pressure", "Others"], stockTypes: ["Piece", "Roll"] }, "Paints & Chemicals": { filters: ["Brand", "Color", "Volume", "Finish", "Others"], stockTypes: ["Can", "Bucket", "Litre"] }
        }
    }, "Magari na Vyombo (Automotive)": {
        icon: "",
        subcategories: { "Vehicles": { filters: ["Brand", "Model", "Year", "Fuel Type", "Transmission", "Others"], stockTypes: ["Unit"] }, "Spare Parts": { filters: ["Car Model", "Part Name", "Part Number", "OEM/Aftermarket", "Others"], stockTypes: ["Piece", "Box", "Set"] }, "Tyres & Wheels": { filters: ["Size", "Width", "Brand", "Vehicle Type", "Others"], stockTypes: ["Piece", "Pair", "Set"] }, "Batteries & Electrical": { filters: ["Brand", "Voltage", "Capacity", "Warranty", "Others"], stockTypes: ["Piece", "Box"] }, "Lubricants & Fluids": { filters: ["Brand", "Viscosity", "Volume", "Engine Type", "Others"], stockTypes: ["Bottle", "Litre", "Can"] }
        }
    }, "Vitabu na Elimu (Education)": {
        icon: "",
        subcategories: { "Books & Publications": { filters: ["Author", "Publisher", "Edition", "Language", "Subject", "Others"], stockTypes: ["Piece", "Box"] }, "School Supplies": { filters: ["Age Group", "Size", "Color", "Material", "Others"], stockTypes: ["Piece", "Set", "Pack"] }, "Office Stationery": { filters: ["Brand", "Type", "Color", "Others"], stockTypes: ["Piece", "Pack", "Box"] }, "Printing & Paper Products": { filters: ["Brand", "Size", "GSM", "Quantity", "Others"], stockTypes: ["Pack", "Box", "Ream"] }, "Educational Tools": { filters: ["Subject", "Material", "Age Group", "Others"], stockTypes: ["Piece", "Set"] }
        }
    }, "Michezo na Mazoezi (Sports)": {
        icon: "",
        subcategories: { "Sports Equipment": { filters: ["Sport Type", "Size", "Material", "Brand", "Others"], stockTypes: ["Piece", "Set"] }, "Fitness & Gym": { filters: ["Weight", "Resistance", "Material", "Brand", "Others"], stockTypes: ["Piece", "Set", "Pair"] }, "Outdoor & Camping": { filters: ["Capacity", "Waterproof", "Material", "Brand", "Others"], stockTypes: ["Piece", "Set"] }, "Sportswear": { filters: ["Size", "Gender", "Material", "Brand", "Sport Type", "Others"], stockTypes: ["Piece", "Set", "Pair"] }, "Accessories": { filters: ["Brand", "Type", "Material", "Others"], stockTypes: ["Piece", "Pack"] }
        }
    }, "Vichezeo na Michezo (Toys)": {
        icon: "",
        subcategories: { "Toys": { filters: ["Age Group", "Material", "Battery Operated", "Brand", "Others"], stockTypes: ["Piece", "Box"] }, "Games": { filters: ["Players Count", "Age Group", "Game Type", "Brand", "Others"], stockTypes: ["Piece", "Box", "Set"] }, "Puzzles & Brain Games": { filters: ["Piece Count", "Difficulty", "Age Group", "Material", "Others"], stockTypes: ["Piece", "Box", "Set"] }, "Collectibles & Models": { filters: ["Scale Size", "Material", "Brand", "Condition", "Others"], stockTypes: ["Piece", "Box"] }, "Creative Kits": { filters: ["Skill Level", "Material", "Age Group", "Others"], stockTypes: ["Piece", "Set"] }
        }
    }, "Sauti na Muziki (Music)": {
        icon: "",
        subcategories: { "Musical Instruments": { filters: ["Type", "Size", "Material", "Brand", "Skill Level", "Others"], stockTypes: ["Piece", "Box", "Set"] }, "Audio Systems": { filters: ["Power Output", "Connectivity", "Channel Type", "Brand", "Others"], stockTypes: ["Piece", "Box", "Set"] }, "Studio & Recording": { filters: ["Type", "Frequency", "Connectivity", "Brand", "Others"], stockTypes: ["Piece", "Box", "Set"] }, "DJ Equipment": { filters: ["Channels", "Connectivity", "Brand", "Others"], stockTypes: ["Piece", "Box", "Set"] }
        }
    }, "Sanaa na Ubunifu (Arts)": {
        icon: "",
        subcategories: { "Drawing & Painting": { filters: ["Medium", "Brand", "Size", "Quality", "Others"], stockTypes: ["Piece", "Set", "Pack"] }, "Craft Materials": { filters: ["Material", "Color", "Size", "Brand", "Others"], stockTypes: ["Piece", "Pack", "Roll"] }, "Art Tools": { filters: ["Tool Type", "Material", "Size", "Brand", "Others"], stockTypes: ["Piece", "Set"] }, "DIY Kits": { filters: ["Skill Level", "Age Group", "Brand", "Others"], stockTypes: ["Piece", "Set"] }, "Decorative": { filters: ["Material", "Size", "Theme", "Handmade", "Others"], stockTypes: ["Piece", "Set"] }
        }
    }, "Dini na Utamaduni (Religion)": {
        icon: "",
        subcategories: { "Religious Books": { filters: ["Religion", "Language", "Publisher", "Others"], stockTypes: ["Piece", "Box"] }, "Worship Items": { filters: ["Religion", "Material", "Size", "Handmade", "Others"], stockTypes: ["Piece", "Set"] }, "Clothing & Accessories": { filters: ["Religion", "Gender", "Size", "Material", "Others"], stockTypes: ["Piece", "Set", "Pair"] }, "Ritual & Ceremonial": { filters: ["Culture", "Material", "Usage", "Handmade", "Others"], stockTypes: ["Piece", "Set"] }, "Cultural Artifacts": { filters: ["Culture", "Material", "Age", "Handmade", "Others"], stockTypes: ["Piece", "Set"] }
        }
    }, "Zawadi na Sherehe (Gifts)": {
        icon: "",
        subcategories: { "Gifts": { filters: ["Occasion", "Gender", "Age Group", "Personalization", "Others"], stockTypes: ["Piece", "Set", "Box"] }, "Flowers": { filters: ["Flower Type", "Color", "Size", "Others"], stockTypes: ["Piece", "Bouquet", "Set"] }, "Party Supplies": { filters: ["Occasion", "Color", "Material", "Quantity", "Others"], stockTypes: ["Piece", "Pack", "Set"] }, "Celebration Decorations": { filters: ["Event Type", "Material", "Size", "Others"], stockTypes: ["Piece", "Set"] }, "Greeting Cards": { filters: ["Occasion", "Language", "Customizable", "Others"], stockTypes: ["Piece", "Pack"] }
        }
    }, "Pet Products (Pet)": {
        icon: "",
        subcategories: { "Pet Food": { filters: ["Animal Type", "Age Stage", "Brand", "Weight", "Others"], stockTypes: ["Kg", "Packet", "Box"] }, "Pet Health": { filters: ["Animal Type", "Usage", "Prescription", "Brand", "Others"], stockTypes: ["Piece", "Bottle", "Pack"] }, "Pet Accessories": { filters: ["Animal Type", "Size", "Material", "Brand", "Others"], stockTypes: ["Piece", "Pack"] }, "Pet Housing": { filters: ["Animal Type", "Size", "Material", "Others"], stockTypes: ["Piece", "Set"] }, "Live Pets": { filters: ["Animal Type", "Breed", "Age", "Gender", "Health", "Others"], stockTypes: ["Piece"] }
        }
    }, "Vifungashio na Printi (Packaging)": {
        icon: "",
        subcategories: { "Packaging Materials": { filters: ["Material", "Size", "Thickness", "Recyclable", "Others"], stockTypes: ["Piece", "Pack", "Box", "Roll"] }, "Printing Materials": { filters: ["Printing Type", "Size", "Brand", "Others"], stockTypes: ["Pack", "Box", "Roll"] }, "Labelling & Branding": { filters: ["Label Type", "Adhesive", "Waterproof", "Customizable", "Others"], stockTypes: ["Piece", "Pack", "Roll"] }, "Packaging Machines": { filters: ["Power Type", "Capacity", "Speed", "Brand", "Others"], stockTypes: ["Piece", "Box"] }, "Industrial Wrapping": { filters: ["Material", "Thickness", "Size", "Others"], stockTypes: ["Piece", "Roll"] }
        }
    }, "Ulinzi na Usalama (Safety)": {
        icon: "",
        subcategories: { "Personal Safety": { filters: ["Protection Level", "Material", "Size", "Certification", "Others"], stockTypes: ["Piece", "Pair", "Pack"] }, "Home Security": { filters: ["System Type", "Connectivity", "Brand", "Others"], stockTypes: ["Piece", "Box", "Set"] }, "Surveillance": { filters: ["Resolution", "Night Vision", "Connectivity", "Brand", "Others"], stockTypes: ["Piece", "Box", "Set"] }, "Fire Safety": { filters: ["Fire Class", "Capacity", "Brand", "Others"], stockTypes: ["Piece", "Box"] }, "Security Tools": { filters: ["Lock Type", "Material", "Brand", "Others"], stockTypes: ["Piece", "Set"] }
        }
    }, "Biashara ya Jumla (Wholesale)": {
        icon: "",
        subcategories: { "Bulk Food": { filters: ["Unit Type", "Weight", "Grade", "Origin", "Others"], stockTypes: ["Sack", "Bag", "Ton"] }, "Industrial Bulk": { filters: ["Measurement", "Weight", "Grade", "Industry", "Others"], stockTypes: ["Ton", "Bag", "Truck Load"] }
        }
    }, "Maagizo ya Nje (Import/Export)": {
        icon: "",
        subcategories: { "Container Goods": { filters: ["Country", "Container Type", "Duty Status", "Others"], stockTypes: ["Container", "Pallet", "Crate"] }
        }
    }, "Vitu vya Kale na Thamani (Antiques)": {
        icon: "",
        subcategories: { "Antiques": { filters: ["Age", "Rarity", "Origin", "Condition", "Others"], stockTypes: ["Piece", "Set"] }
        }
    }, "Mchanganyiko (General Merchandise)": {
        icon: "",
        subcategories: { "Mixed Retail": { filters: ["Category", "Brand", "Usage", "Others"], stockTypes: ["Piece", "Box", "Pack"] }
        }
    }, "Asili na Utamaduni (Traditional)": {
        icon: "",
        subcategories: { "Traditional Furniture": { filters: ["Aina ya Mbao", "Size", "Handmade", "Others"], stockTypes: ["Piece", "Set"] }, "Honey & Bee Products": { filters: ["Aina ya Asali", "Origin", "Weight", "Organic", "Others"], stockTypes: ["Bottle", "Kg", "Tin"] }, "Traditional Farm": { filters: ["Origin", "Msimu", "Organic", "Weight", "Others"], stockTypes: ["Kg", "Bag", "Sack"] }, "Handicrafts": { filters: ["Material", "Origin", "Handmade", "Size", "Others"], stockTypes: ["Piece", "Set"] }, "Building Materials": { filters: ["Length", "Weight", "Origin", "Material", "Others"], stockTypes: ["Piece", "Roll", "Truck Load"] }, "Cultural Wear": { filters: ["Type", "Gender", "Material", "Others"], stockTypes: ["Piece", "Pair", "Set"] }
        }
    }
};

skh.activeMarketMode = "all_modes";

/* [ADMIN 2026-12-11] Admin UI = ID-token custom claims ONLY, exactly like firestore.rules::isAdmin().
 * No administrator e-mail address lives in browser code any more. The owner's address is server-side
 * configuration (SUPER_ADMIN_EMAILS in functions/.env.<project>); the Admin Portal turns it into claims
 * through the audited `adminActivateMyClaims` callable. The UI only decides what to SHOW — every write is
 * re-checked by firestore.rules and the admin Cloud Functions. */
skh.isAdminEmailFallback = function isAdminEmailFallback() { return false; };   // kept for old callers: never grants

skh.isAdminUser = function isAdminUser() {
    var claims = window.SOKOHAI_CLAIMS || {};
    if (claims.isAdmin === true || claims.admin === true || claims.role === 'admin' || claims.superAdmin === true) return true;
    // Server-confirmed role (ensureServerAdmin below), only for the SAME signed-in uid it was confirmed for.
    var c = skh._serverAdmin, u = skh.currentUser;
    return !!(c && c.value === true && u && u.uid && c.uid === u.uid);
};

/* [ADMIN 2026-12-11] Lazy server confirmation, called ONLY when an admin feature is opened (zero cost for other
 * users). `adminWhoAmI` applies functions/authz.js — custom claims, or a VERIFIED address listed in the server's
 * SUPER_ADMIN_EMAILS / ADMIN_EMAILS — so an administrator whose token has no claims yet still gets the admin UI
 * without any address in browser code. Display only: every admin action is re-checked by the Cloud Function and by
 * firestore.rules. Cached per uid for the session; a different user never inherits it. */
skh._serverAdmin = { uid: null, value: false };
skh.ensureServerAdmin = async function ensureServerAdmin() {
    if (skh.isAdminUser()) return true;
    var u = skh.currentUser;
    if (!u || !u.uid || u.emailVerified !== true || typeof skh.callFunction !== 'function') return false;
    if (skh._serverAdmin.uid === u.uid) return skh._serverAdmin.value === true;
    var ok = false;
    try {
        var r = await skh.callFunction('adminWhoAmI', {});
        var d = (r && r.data) || {};
        ok = d.admin === true || d.superAdmin === true;
    } catch (e) { ok = false; }
    if (skh.currentUser && skh.currentUser.uid === u.uid) skh._serverAdmin = { uid: u.uid, value: ok };
    return ok;
};

skh.applyModeUI = function applyModeUI() {
    // Invalidate pending renders from the previous dashboard before switching.
    skh._dashboardRenderSeq = (skh._dashboardRenderSeq || 0) + 1;
    if (document.body) document.body.dataset.skhView = skh.currentMode === 'buyer' ? 'buyer' : 'dashboard';
    const buyerView = document.getElementById('buyerView'); 
    const dashView = document.getElementById('dashboardViews');
    
    // Funga drawer ya dashboard (sidebar) ikiwa wazi — ili isikwame kwenye simu
    const openSidebar = document.querySelector('.ct-sidebar.active');
    if (openSidebar) openSidebar.classList.remove('active');
    
    // Mitambo ya kuficha/kuonyesha upau wa juu na chini wa Soko Kuu
    const sokoHeader = document.querySelector('.sticky-top-section');
    const sokoFooter = document.querySelector('.bottom-area-wrapper');
    const locationBar = document.getElementById('locationFilterBar');
    
    if (skh.currentMode === 'buyer') {
        // Onyesha Soko la kawaida na kadi zake zote
        if (buyerView) buyerView.style.display = 'block'; 
        if (dashView) dashView.style.display = 'none'; 
        if (sokoHeader) sokoHeader.style.display = 'flex';
        if (sokoFooter) sokoFooter.style.display = 'flex';
        if (locationBar) locationBar.style.display = 'flex';
        if (typeof window.setSellFab === 'function') window.setSellFab(true);
        skh.loadMainFeed(skh.currentFeedCollection);
    } else {
        // Ficha kabisa soko la kawaida lisianze kuingiliana na Dashboard ya siri
        if (buyerView) buyerView.style.display = 'none'; 
        if (dashView) dashView.style.display = 'block'; 
        if (sokoHeader) sokoHeader.style.display = 'none';
        if (sokoFooter) sokoFooter.style.display = 'none';
        if (locationBar) locationBar.style.display = 'none';
        // Kitufe cha "+" hakiwepo kwenye kurasa zisizo za mbele (Usimamizi n.k.)
        if (typeof window.setSellFab === 'function') window.setSellFab(false);
        
        // Swichi sahihi kuelekea Dashboard husika (kilicho na dashbodi yake maalum)
        if(skh.currentMode === 'admin') { 
            window.loadAdminDashboard(); 
        } else if(skh.currentMode === 'agent') { 
            window.loadAgentDashboard(); 
        } else if(skh.currentMode === 'seller') { 
            window.loadAndRenderDashboard(); // Control Tower ya muuzaji wa duka tu
        } else if(skh.currentMode === 'driver') {
            window.loadDriverDashboard(); // Dashboard maalum ya Dereva
        } else if(skh.currentMode === 'provider') {
            window.loadProviderDashboard(); // Dashboard maalum ya Fundi/Mtoa Huduma
        }
    }
    window.scrollTo({top: 0, behavior: 'smooth'});
}

skh.dashUnsubscribe = null;

skh.appStartTime = Date.now();

skh.dpu = document.getElementById('dpUploadInput');

skh.navMap = { 'home': { dbCollection: 'all', title: ' Uwanja wa Mchanganyiko' }, 'bidhaa': { dbCollection: 'products', title: ' Bidhaa Zote Sokoni' }, 'services': { dbCollection: 'services', title: ' Wataalamu na Huduma' }, 'delivery': { dbCollection: 'drivers', title: ' Vyombo vya Usafiri na Mizigo' }
    };

skh.mm = document.getElementById('mainMenu');

skh.imgWrapper = document.getElementById('pmImgWrapper');

skh.pmImage = document.getElementById('pmImg');

skh.imgScale = 1;
skh.panning = false;
skh.pointX = 0;
skh.pointY = 0;
skh.startX = 0;
skh.startY = 0;
skh.pinchStartDist = 0;
skh.initialScale = 1;

skh.setImgTransform = function setImgTransform() { 
        if(skh.pmImage) skh.pmImage.style.transform = `translate(${skh.pointX}px, ${skh.pointY}px) scale(${skh.imgScale})`; 
    }

skh.activeProductUnsubscribe = null;

/* [2026-11-06] Buyer unit price = the SAME rules the server uses to check an order
   (functions/pricing-core.js modeUnitPrice): variant price as the base, then the
   commerce mode (price drop, group buy for members, won auction) and finally the
   wholesale tiers / wholesalePrice+wholesaleMinQty from shared/wholesale-price-core.js.
   Before: group buy and wholesale used a per-extra-item discount the server never
   applied, so the page and the cart showed a different total from the order check. */
skh.buyerUnitPrice = function buyerUnitPrice(p, qty) {
    if (!p) return 0;
    const q = Math.max(1, parseInt(qty, 10) || 1);
    const base = parseFloat(p.tempVariantPrice) > 0 ? parseFloat(p.tempVariantPrice) : (parseFloat(p.price) || 0);
    const priced = Object.assign({}, p, { price: base });
    const md = p.modeData || {};
    const mode = String(md.mode || p.commerceMode || p.saleMode || '');
    let unit = base;
    try {
        const c = typeof window.skhModesCompute === 'function' ? window.skhModesCompute(priced) : null;
        if (c && mode === 'price_drop' && c.drop) unit = c.drop.currentPrice;
        else if (c && mode === 'group_buy' && c.group) {
            const me = skh.currentUser && skh.currentUser.uid;
            const member = !Array.isArray(md.participants) || (me && md.participants.indexOf(me) !== -1);
            unit = member ? c.group.price : base;
        } else if (c && mode === 'auction' && c.auction && c.auction.ended && me_is(md)) unit = c.auction.currentBid;
    } catch (e) { unit = base; }
    function me_is(m) { const me = skh.currentUser && skh.currentUser.uid; return !!(me && m.maxBidder && String(m.maxBidder) === String(me)); }
    const core = window.SKHWholesalePriceCore;
    if (core) unit = core.unitPriceForQty(priced, q, unit);
    return Math.max(0, Math.round(unit));
};
window.skhBuyerUnitPrice = skh.buyerUnitPrice;

skh.calculateDynamicPrice = function calculateDynamicPrice() {
    if(!skh.currentOpenProduct) return;
    const qtyInput = document.getElementById('pmQty');
    const qty = qtyInput ? (parseInt(qtyInput.value) || 1) : 1;
    const finalPricePerItem = skh.buyerUnitPrice(skh.currentOpenProduct, qty);
    const totalCost = finalPricePerItem * qty;

    const pmPriceEl = document.getElementById('pmPrice');
    // [SHOWCASE 39] Tumia kipimo halisi (kg, lita, pisi, …) cha muuzaji
    const _unit = (skh.currentOpenProduct && skh.currentOpenProduct.baseUnit) ? String(skh.currentOpenProduct.baseUnit) : 'Pc';
    if(pmPriceEl) pmPriceEl.innerText = `TSh ${finalPricePerItem.toLocaleString()} / ${_unit}`;

    const pmTotalEl = document.getElementById('pmTotalPriceCalc');
    if(pmTotalEl) pmTotalEl.innerText = `TSh ${totalCost.toLocaleString()}`;
    if (typeof window.skhPsPaintTierRows === 'function') { try { window.skhPsPaintTierRows(skh.currentOpenProduct, qty); } catch (e) {} }

    skh.currentOpenProduct.calculatedTotalCost = totalCost;
    skh.currentOpenProduct.selectedQty = qty;
}

skh.loadRelatedProducts = async function loadRelatedProducts(category, excludeId, colToUse) {
        // Tengeneza div ya related products kama haipo
        let relContainer = document.getElementById('pmRelatedProducts');
        if(!relContainer) {
            relContainer = document.createElement('div');
            relContainer.id = 'pmRelatedProducts';
            const commentsSec = document.querySelector('#productModal .comments-section');
            if (commentsSec) commentsSec.insertAdjacentElement('beforebegin', relContainer);
            else relContainer = null;
        }
        if(!relContainer) return;

        relContainer.innerHTML = `<h4 style="margin:20px 0 10px; color:var(--primary-dark); font-size:14px; text-transform:uppercase; display:flex; align-items:center; gap:6px;"> Wauzaji Wengine <span style="font-size:12.5px; color:#64748b; font-weight:600; text-transform:none;">(zinaweza kukufaa)</span></h4><div style="display:flex; gap:10px; overflow-x:auto; padding-bottom:10px;" id="pmRelatedScroll"> Inatafuta...</div>`;

        // [WAUZAJI] 1. Tumia cache iliyopo (haraka & bila mtandao) kwanza
        let related = [];
        try {
            const cache = skh.cachedItems || [];
            const col = colToUse || skh.currentFeedCollection || 'products';
            related = cache.filter(it => it && it.id !== excludeId && (it.collectionName || col) === col);
            if (category) {
                const catMatch = related.filter(it => (it.category || '') === category || (it.subCategory || '') === category);
                if (catMatch.length > 0) related = catMatch;
            }
        } catch(e) { related = []; }

        const renderCards = (items) => {
            let html = '';
            items.forEach(d => {
                const img = skh.getOptimizedImageUrl(d.image || d.photo || 'https://via.placeholder.com/150');
                const title = d.title || d.driverName || d.company || 'Tangazo';
                html += `
                    <div onclick="openProduct('${skh.skhEscape(d.id)}', '${skh.skhEscape(d.collectionName || colToUse || 'products')}')" style="min-width:130px; max-width:150px; background:#fff; border-radius:12px; border:1px solid #e2e8f0; overflow:hidden; cursor:pointer; box-shadow:0 2px 6px rgba(0,0,0,0.04);"> <img src="${skh.skhEscape(img)}" style="display:block;width:100%;height:auto;max-width:100%;object-fit:contain;object-position:center;background:#f1f5f9;" onerror="this.src=window.SKH_PLACEHOLDER_IMG||window.skhAvatarUrl('Soko', 'f1f5f9')"> <div style="padding:8px;"> <b style="font-size:13px; display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${skh.skhEscape(title)}</b> <span style="color:var(--terracotta); font-size:12px; font-weight:900;">TSh ${(d.price||0).toLocaleString()}</span> </div> </div> `;
            });
            return html || '<p style="font-size:12px; color:#64748b;">Hakuna matangazo mengine bado.</p>';
        };

        const scrollEl = document.getElementById('pmRelatedScroll');
        if (related.length > 0) { scrollEl.innerHTML = renderCards(related.slice(0, 8)); return; }

        // [WAUZAJI] 2. Fallback: vuta kutoka Firestore (bidhaa za aina hiyo)
        try {
            const col = colToUse || 'products';
            const q = skh.query(skh.collection(skh.db, col), skh.limit(8));
            const snap = await skh.getDocs(q);
            const docs = [];
            snap.forEach(doc => { if(doc.id !== excludeId) docs.push({ id: doc.id, collectionName: col, ...doc.data() }); });
            scrollEl.innerHTML = renderCards(docs);
        } catch(e) {
            scrollEl.innerHTML = '<p style="font-size:12px; color:#64748b;">Hakuna matangazo mengine bado.</p>';
        }
    }

skh.updateInteractionUI = function updateInteractionUI() {
        if (!skh.currentOpenProduct) return; // Ulinzi ili programu isigome mteja akifungua haraka
        const likes = skh.currentOpenProduct.likes ||[]; 
        const comments = skh.currentOpenProduct.comments ||[]; 
        const shares = skh.currentOpenProduct.shares || 0; 
        const views = skh.currentOpenProduct.views || 0;
        
        const pvc = document.getElementById('pmViewsCount');
        if(pvc) pvc.innerText = views; 
        
        const plc = document.getElementById('pmLikesCount');
        if(plc) plc.innerText = likes.length; 
        
        const pcc = document.getElementById('pmCommentsCount');
        if(pcc) pcc.innerText = comments.length; 
        
        const pctc = document.getElementById('pmCommentsTitleCount');
        if(pctc) pctc.innerText = comments.length; 
        
        const psc = document.getElementById('pmSharesCount');
        if(psc) psc.innerText = shares;


        const btnLike = document.getElementById('btnLike');
// Hapa tunatafuta namba ya Likes iliyo sehemu nyingine (Main Counter)
const mainLikesDisplay = document.getElementById('pmLikesCount');

// [BUYER ENGAGEMENT] Mfumo mpya (28) hudhibiti vitufe vya Like/Follow —
// usigombane nao. Tunabakisha tu update ya namba za likes/comments/views.
if(btnLike && !window.skhEngagementState) {
    // 1. Sasisha rangi ya kitufe
    if(skh.currentUser && likes.includes(skh.currentUser.uid)) { 
        btnLike.classList.add('liked'); 
        btnLike.style.color = "#ef4444"; // Rangi nyekundu akilike
    } else { 
        btnLike.classList.remove('liked'); 
        btnLike.style.color = "var(--primary-dark)"; 
    }

    // 2. Sasisha namba ya Likes (Hapa tunatumia ile ID moja tu iliyobaki)
    if(mainLikesDisplay) {
        mainLikesDisplay.innerText = likes.length;
    }
} else if (mainLikesDisplay) {
    mainLikesDisplay.innerText = likes.length;
}

        const clist = document.getElementById('pmCommentsList');
  if(clist) {
            // Ikiwa hakuna maoni (comments) kabisa
            if(comments.length === 0) { 
                clist.innerHTML = '<p style="font-size:12px; color:#94a3b8; text-align:center; padding:10px;">Hakuna tathmini bado. Kuwa wa kwanza kutoa maoni!</p>'; 
            } else {
                // Hapa ndipo tunatengeneza muonekano wa kila tathmini (Review)
                clist.innerHTML = comments.map(c => {
                    const timeStr = new Date(c.timestamp).toLocaleDateString();
                    
                    // Tengeneza nyota kulingana na namba (1-5)
                    const stars = '<span style="color:#f59e0b;letter-spacing:1px;">' + ''.repeat(Number(c.rating || 0) || 5) + '</span>';

                    // [REVIEWS 2026-09] Badge ya "Umenunua" ni ya server pekee.
                    const badgeHtml = c.verifiedPurchase
                        ? '<span style="display:inline-block;margin:4px 0 2px;font-size:12.5px;font-weight:800;color:#047857;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:99px;padding:2px 8px;"> Umenunua (Verified Purchase)</span>'
                        : '';

                    // Picha na/au video (media array mpya, fallback kwa photo ya zamani)
                    const mediaArr = (c.media && c.media.length) ? c.media : (c.photo ? [c.photo] : []);
                    const mediaHtml = mediaArr.map(u => {
                        const eu = skh.skhEscape(u);
                        if (/\.(mp4|webm|ogg|mov)$/i.test(u) || u.indexOf('/video/upload/') !== -1) {
                            return `<div style="margin-top:8px;"><video src="${eu}" controls style="width:190px;max-width:100%;border-radius:10px;border:1px solid #eee;background:#000;"></video></div>`;
                        }
                        return `<div style="margin-top:8px;"><img src="${eu}" style="width:100px; height:100px; border-radius:10px; object-fit:cover; border: 1px solid #eee; cursor:pointer;" onclick="window.open('${skh.skhJsEsc(u)}','_blank')"></div>`;
                    }).join('');
                    
                    return `
                        <div class="comment-box" style="background:#f8fafc; padding:12px; border-radius:12px; margin-bottom:12px; border:1px solid #f1f5f9;"> <div class="comment-head">
                                ${window.skhUserAvatar ? window.skhUserAvatar(c.authorPhoto, c.authorName || 'Mteja', 34) : ''}
                                <div style="flex:1; min-width:0;"> <b style="font-size:13px; color:var(--primary-dark); display:block;">${skh.skhEscape(c.authorName || 'Mteja')}</b> <span style="font-size:12.5px; color:#94a3b8;">${timeStr}</span>
                                    ${badgeHtml}
                                </div> </div> <div style="font-size:12.5px; margin:6px 0 5px;">${stars}</div> <p style="margin:0; font-size:13px; color:#475569; line-height:1.4;">${skh.skhEscape(c.text || c.comment || '')}</p>
                            ${mediaHtml}
                        </div>`;
                }).join('');
                
                // Sukuma list iende chini kabisa maoni mapya yaonekane
                clist.scrollTop = clist.scrollHeight; 
            }
        }
        const btnF = document.getElementById('btnFollow');
        // [BUYER ENGAGEMENT] Follow hudhibitiwa na mfumo mpya (28)
        if(btnF && !window.skhEngagementState) {
            if(skh.currentUser && skh.currentUserData && skh.currentUserData.following && skh.currentUserData.following.includes(skh.currentOpenProduct.userId)) { 
                btnF.innerText = "Following"; 
                btnF.className = "follow-btn btn-following"; 
            } else { 
                btnF.innerText = "Follow"; 
                btnF.className = "follow-btn btn-not-following"; 
            }
            
            if(skh.currentUser && skh.currentUser.uid === skh.currentOpenProduct.userId) { 
                btnF.style.display = 'none'; 
            } else { 
                btnF.style.display = 'flex'; 
            }
        } else if (btnF) {
            if(skh.currentUser && skh.currentUser.uid === skh.currentOpenProduct.userId) btnF.style.display = 'none';
            else btnF.style.display = 'flex';
        }
    }

skh.updateCartUI = function updateCartUI() { 
        const badge = document.getElementById('cartBadge'); 
        if(!badge) return;
        if(skh.myCart.length > 0) { 
            badge.style.display = 'flex'; 
            badge.innerText = skh.myCart.length; 
        } else { 
            badge.style.display = 'none'; 
        } 
    }

skh.chatUnsubscribe = null;

skh.listenToChats = function listenToChats(receiverEmail, receiverUid) {
    const chatDiv = document.getElementById('chatMessages'); 
    if(!chatDiv) return;
    
    // [FIX] Usalama: mtu akiwa hajaingia, onyesha ujumbe mzuri badala ya error
    if(!skh.currentUser || !skh.currentUser.uid) {
        chatDiv.innerHTML = '<p style="text-align:center; color:#64748b; padding:30px 10px; font-size:13px;">ingia kwenye akaunti yako kwanza ili kuona meseji.</p>';
        return;
    }
    // [NEGO DIALOGUE FIX 2026-09] Injini mpya ya chat (34-chat-core, mkusanyiko
    // `conversations`) inamiliki #chatMessages kwa mazungumzo mapya — pamoja na
    // kadi za negotiation zenye vitufe vya upande wa muuzaji. Mzishi wa zamani
    // wa mkusanyiko `chats` USIFUTE mtiririko mpya (ulighushi tatizo la
    // "muuzaji haoni vitufe" baada ya snapshot kuchorwa).
    if (skh.chatCore && skh.chatCore.convId) return;
    const myEmail = (skh.currentUser.email || '').toLowerCase();
    const myUid = skh.currentUser.uid;
    
    const q = skh.query(skh.collection(skh.db, "chats"), skh.orderBy("createdAt", "asc"), skh.limit(80));
    if(skh.chatUnsubscribe) { try { skh.chatUnsubscribe(); } catch(e){} }
    
    chatDiv.innerHTML = '<p style="text-align:center; color:#667781; padding:30px 10px; font-size:13px;">Inapakia meseji...</p>';
    
    skh.chatUnsubscribe = skh.onSnapshot(q, (snapshot) => {
        let html = '<div style="text-align:center; font-size:13px; color:#64748b; margin-bottom:20px; background:white; padding:5px 15px; border-radius:20px; align-self:center; box-shadow:0 1px 3px rgba(0,0,0,0.05);"> Mawasiliano yako yanalindwa na Sokohai E2E.</div>';
        let msgCount = 0;
        
        snapshot.forEach((doc) => {
            const msg = doc.data();
            if(!msg) return;
            // Tunachuja meseji zetu na huyu mtu tu — kwa uid (mpya) au email (za zamani)
            const sUid = msg.senderUid, rUid = msg.receiverUid;
            const sEmail = (msg.sender || '').toLowerCase(), rEmail = (msg.receiver || '').toLowerCase();
            const mineToTheirs = (sUid && rUid) ? (sUid === myUid && rUid === receiverUid)
                : (sEmail === myEmail && rEmail === receiverEmail);
            const theirsToMine = (sUid && rUid) ? (rUid === myUid && sUid === receiverUid)
                : (rEmail === myEmail && sEmail === receiverEmail);
            if(mineToTheirs || theirsToMine) {
                const isMe = (msg.senderUid ? msg.senderUid === myUid : sEmail === myEmail); 
                const rawText = (msg.text == null) ? '' : String(msg.text);
                let displayTxt = skh.skhEscape(rawText); // [PHASE 4.5] XSS-safe
                msgCount++;

                // Tengeneza Kikadi cha bidhaa ndani ya chat — linki la kwenda kwenye bidhaa/stoo
                let productCardHTML = '';
                if(msg.productId) {
                    const pImg = skh.skhEscape(msg.productImg || (window.SKH_PLACEHOLDER_IMG || ''));
                    const pTitle = skh.skhEscape(msg.productTitle || 'Bidhaa');
                    const pIdJs = skh.skhJsEsc(msg.productId || '');
                    const pCollJs = skh.skhJsEsc(msg.productCollection || '');
                    const pSellerJs = skh.skhJsEsc(msg.sellerUid || msg.ownerUid || '');
                    productCardHTML = `
                    <div class="chat-product-card" onclick="window.skhOpenChatProduct('${pIdJs}', '${pCollJs}', '${pSellerJs}')"> <img src="${pImg}" onerror="this.onerror=null;this.src=window.SKH_PLACEHOLDER_IMG||'';"> <div class="cpc-info"> <span class="cpc-title">${pTitle}</span> <span class="cpc-link"> Nenda kwenye bidhaa →</span> </div> </div>`;
                }

                if(rawText.startsWith(" Attachment:")) {
                    // [PHASE 4.5] Sanitizer: linki halali ya https pekee (bila quotes/spaces)
                    const rawUrl = String(rawText.replace(" Attachment: ", ""));
                    const url = /^https:\/\/[^\s"'<>]+$/.test(rawUrl) ? rawUrl : '#';
                    if(url.match(/\.(jpeg|jpg|gif|png)$/i) || url.includes("/image/upload/")) { 
                       displayTxt = `<img src="${url}" style="max-width:100%; max-height:250px; object-fit:cover; border-radius:12px; margin-top:5px; cursor:pointer; border:1px solid rgba(0,0,0,0.1);" onclick="window.open('${url}','_blank')">`; 
                    } else if (url.match(/\.(mp4|webm|ogg)$/i) || url.includes("/video/upload/")) { 
                        displayTxt = `<video src="${url}" controls style="max-width:100%; border-radius:12px; margin-top:5px;"></video>`; 
                    } else { 
                        displayTxt = ` <a href="${url}" target="_blank" style="color:${isMe?'white':'var(--primary-dark)'}; text-decoration:underline; font-weight:bold;">Pakua Faili</a>`; 
                    }
                }
                
                // Unganisha kikadi cha bidhaa na maneno
                html += `<div class="chat-bubble ${isMe ? 'me' : 'them'}">${productCardHTML}${displayTxt}</div>`;
            }
        });
        if(msgCount === 0) {
            html += '<p style="text-align:center; color:#667781; font-size:13px; margin-top:16px;">Hamna meseji bado. Anza mazungumzo hapa chini.</p>';
        }
        chatDiv.innerHTML = html; 
        chatDiv.scrollTop = chatDiv.scrollHeight;
    }, (err) => {
        // [FIX] Error wakati wa kupakia ujumbe — onyesha ujumbe mzuri, usifanye ukurasa ukwame
        console.error('Chat load error:', err && err.message ? err.message : err);
        chatDiv.innerHTML = '<p style="text-align:center; color:#b91c1c; padding:30px 10px; font-size:13px;">Imeshindwa kupakia meseji. jaribu tena au angalia muunganisho wako.</p>';
    });
}

skh.isRecording = false;

// [DUPLICATE FIX 2026-09] skh.updateSliders ya zamani imeondolewa KABISA —
// ilikuwa inachanganya boosted na non-boosted (`filter(d=>d.isBoosted).concat(...)`),
// ikitengeneza kadi MBOJEA (duplicates) kwenye Zinazovuma/Karibu Nawe/Zinazotafutwa.
// Hakuna aliyekuwa anaiita (dead code), hivyo kuiondoa ni salama.

skh.setLoading = function setLoading(btnId, isLoading, defaultText) {
        const btn = document.getElementById(btnId); 
        if(!btn) return;
        if(isLoading) { 
            btn.disabled = true; 
            btn.style.opacity = '0.7'; 
            btn.innerHTML = ' Inapakia...'; 
        } else { 
            btn.disabled = false; 
            btn.style.opacity = '1'; 
            btn.innerHTML = defaultText; 
        }
    }

// [AUTO-LOGIN FIX 2026-09] Weka mtumiaji (currentUser) mara moja punde Firebase inapotambua session
skh.__authResolved = false;
try {
    if (skh.onAuthStateChanged && skh.auth) {
        skh.onAuthStateChanged(skh.auth, function (user) { 
            skh.currentUser = user;
            skh.__authResolved = true; 
            // [NAV-AUTH] endelea na ulichokusudia kabla ya login (dakika 10 za juu)
            if (user && skh.__authIntent && Date.now() - skh.__authIntent.at < 600000) {
                var __intent = skh.__authIntent.fn; skh.__authIntent = null;
                setTimeout(function () { try { __intent(); } catch (e) { console.warn('[auth-intent]', e); } }, 600);
            }
            try {
                document.dispatchEvent(new CustomEvent('skh:auth-ready', { detail: { user: user } }));
            } catch (e) {}
        });
    } else {
        skh.__authResolved = true;
    }
} catch (e) { 
    skh.__authResolved = true; 
}

/* [NAV-AUTH 2026-11-14] Mahali palipolindwa (chat, menyu ya akaunti, live…) panaweza kupitisha
   `resume`: mtumiaji akiingia, anapelekwa moja kwa moja alipokusudia. Akighairi (anafunga
   fomu ya login bila kuingia), nia inafutwa na anabaki kwenye ukurasa wa umma alipokuwa. */
skh.__authIntent = null;
skh.__rememberAuthIntent = function (resume) {
    if (typeof resume !== 'function') return;
    skh.__authIntent = { fn: resume, at: Date.now() };
    try {
        var am = document.getElementById('authModal');
        if (!am || am.__skhIntentWatch) return;
        am.__skhIntentWatch = true;
        new MutationObserver(function () {
            if (getComputedStyle(am).display !== 'none' || !skh.__authIntent) return;
            var at = skh.__authIntent.at;
            // login ikifaulu, onAuthStateChanged huja punde baada ya fomu kufungwa
            setTimeout(function () { if (!skh.currentUser && skh.__authIntent && skh.__authIntent.at === at) skh.__authIntent = null; }, 4000);
        }).observe(am, { attributes: true, attributeFilter: ['style', 'class'] });
    } catch (e) {}
};
skh.requireAuth = function requireAuth(resume) { 
        if(!skh.currentUser) { 
            // [AUTO-LOGIN §16] Usizindue login modal bila mpango kabla Firebase
            // haijamaliza kuponya session iliyohifadhiwa. Subiri resolution;
            // baada yake kumpata null, wito unaofuata utafungua modal.
            if (skh.__authResolved === false) {
                if (typeof window.skhToast === 'function') {
                    window.skhToast('Inathibitisha akaunti yako… jaribu tena baada ya sekunde chache.', 'info', 2600);
                }
                return false; 
            }
            openAuthModal(); 
            skh.__rememberAuthIntent(resume);
            alert(" Ingia (Login) au Jisajili kwanza!"); 
            return false; 
        } 
        return true; 
    }

skh.getOptimizedImageUrl = function getOptimizedImageUrl(url) { 
        if(!url || !url.includes("cloudinary.com")) return url; 
        return url.replace("/upload/", "/upload/w_600,h_600,c_fit,q_auto,f_auto/"); // [PHASE 6.0] c_fit: picha NZIMA (c_fill ilikuwa inakata)
    }

// ============================================================
// [DP-EVERYWHERE] Avatari za watumiaji — zionekane KILA MAHALI
// (chat, inbox, maoni, SokoPay...), si kwenye bidhaa tu.
// Picha halisi ikiwepo; la sivyo tile ya herufi ya kwanza (SVG,
// haihitaji mtandao — haivunji kwenye mitandao ya kawaida ya TZ).
// ============================================================
/* [DP FIX 2026-11] DP safi: hakuna picha → aikoni ya Mtu/akaunti kwenye
   rangi za mfumo (#E7F4EE mandhari, #18A982 mtu) — ile buluu (#00509d→#0ea5e9)
   ilikuwa haiko kwenye palette ya SokoHai. Herufi ya kwanza imeachwa kama
   chaguo la akiba tu kwa majina ya vikundi (skhInitialAvatar(name, true)). */
window.skhInitialAvatar = function(name, asLetter) {
    var ch = ((name && String(name).trim().charAt(0)) || 'S').toUpperCase();
    var personIcon = '<circle cx="50" cy="38" r="16.5" fill="#18A982"/>'
        + '<path d="M19 86c0-17.1 13.9-31 31-31s31 13.9 31 31z" fill="#18A982"/>';
    var glyph = asLetter
        ? '<text x="50" y="50" dy="0.36em" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="44" font-weight="bold" fill="#0F6E55">' + ch + '</text>'
        : personIcon;
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">'
        + '<rect width="100" height="100" fill="#E7F4EE"/>'
        + glyph
        + '</svg>';
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
};

window.skhUserAvatar = function(url, name, size) {
    size = size || 40;
    const clean = url && !/ui-avatars\.com/.test(String(url)) ? String(url) : '';
    const src = clean ? skh.getOptimizedImageUrl(clean) : window.skhInitialAvatar(name);
    const fb = window.skhInitialAvatar(name);
    return '<img src="' + skh.skhEscape(src) + '" alt="" loading="lazy" referrerpolicy="no-referrer" '
        + 'style="width:' + size + 'px;height:' + size + 'px;border-radius:50%;object-fit:cover;background:#E7F4EE;flex-shrink:0;display:inline-block;border:1px solid #D5EBE1;" '
        + 'onerror="this.onerror=null;this.src=\'' + fb + '\';"/>';
};

// Wakati mfupi wa mazungumzo kwenye orodha ya mawasiliano ("09:41", "Jana", "12 Mei").
window.skhChatTime = function(iso) {
    try {
        const d = new Date(iso);
        if (isNaN(d.getTime())) return '';
        const now = new Date();
        if (d.toDateString() === now.toDateString()) {
            const h = d.getHours(), m = d.getMinutes();
            return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
        }
        const yest = new Date(now); yest.setDate(now.getDate() - 1);
        if (d.toDateString() === yest.toDateString()) return 'Jana';
        return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    } catch (e) { return ''; }
};

skh.uploadImage = async function uploadImage(inputId) { 
        return window.skhUploadFromInput(inputId); 
    }

skh.uploadMultipleImages = async function uploadMultipleImages(inputId) {
        return window.skhUploadManyFromInput(inputId, 4);
    }

skh.saveData = async function saveData(col, data, opts) { 
    opts = opts || {};
    if(!skh.requireAuth()) return null; 
    /* [FIX 2026-09-15] Kinga ya jumla: Firestore hukataa `undefined`.
       Ondoa funguo zenye undefined kabla ya kuandika — hii inazuia
       "Unsupported field value" kwenye KILA fomu ya kupakia. */
    function stripUndefined(obj) {
        if (!obj || typeof obj !== 'object') return obj;
        if (Array.isArray(obj)) return obj.map(stripUndefined);
        var out = {};
        Object.keys(obj).forEach(function (k) {
            var v = obj[k];
            if (v === undefined) return;                 // ruka
            out[k] = (v && typeof v === 'object' && !(v instanceof Date)) ? stripUndefined(v) : v;
        });
        return out;
    }

    let queuePayload = null;
    try { 
        // Angalia kama kuna usimamizi wa offline user ulio hai
        const managedUid = sessionStorage.getItem('currently_managed_offline_uid');
        const managedName = sessionStorage.getItem('currently_managed_offline_name');
        const managedShop = sessionStorage.getItem('currently_managed_offline_shop');

        /* [FIX OWNERSHIP 2026-09-15]
           Mabug mawili yaliyokuwepo hapa:
           1) `userEmail: offline_xxx@sokohai.com` — EMAIL YA UONGO. Spec §5
              inakataza waziwazi. Offline member anaweza kukosa email;
              utambulisho wake wa msingi ni NAMBA YA SIMU.
           2) `ownerName: managedShop || currentUser.displayName` — ikiwa jina
              la duka halijawekwa, jina la WAKALA lilikuwa linakuwa mmiliki.
              Spec §3/§9/§22: mmiliki ni MWANACHAMA, wakala ni facilitator.

           Sasa: mmiliki ni mwanachama daima; wakala ni metadata pekee. */
        const ownerIsManaged = !!managedUid;
        // Products pass through one canonical compatibility layer. Other entities
        // retain their existing schemas and flows.
        let canonicalData;
        if (col === 'products') {
            try {
                canonicalData = skh.buildProductWrite(data);
            } catch (e) {
                throw new Error('Kosa kwenye data ya bidhaa kabla ya kuandika: ' + (e && e.message ? e.message : e));
            }
            const check = skh.validateProduct(canonicalData);
            if (!check.ok) throw new Error(check.errors.join(' '));
        } else {
            canonicalData = data;
        }
        const docData = { 
            ...canonicalData,
            userId: managedUid || skh.currentUser.uid, 
            // [SOKOHURU 2026-11-21] userEmail IMEONDOLEWA: tangazo ni PUBLIC; mnunuzi anamfikia muuzaji kwa chat (userId).
            // [LAUNCH-FIX 2026-11-09] ownerPhone IMEONDOLEWA: namba ya mwanachama
            // wa offline iliandikwa kwenye tangazo la PUBLIC bila msomaji yeyote.
            // Wakala amfikie mwanachama kupitia agentMembers/memberSecrets (private).
            ownerName: ownerIsManaged
                ? (managedName || managedShop || 'Mwanachama')
                : (managedShop || skh.currentUser.displayName || (skh.currentUser.email || '').split('@')[0]),
            // Uhusiano wa wakala — SI umiliki (§13)
            registeredThroughAgentId: ownerIsManaged ? (skh.currentUser.uid || null) : null,
            /* [FIX 2026-09-15] `undefined` HAIKUBALIKI na Firestore —
               ilikuwa inatupa "Unsupported field value: undefined" na
               kuzuia KUPAKIA huduma/usafiri/bidhaa kabisa.
               Tumia `null` (inakubalika) badala yake. */
            accountType: ownerIsManaged ? 'offline_member' : null,
            createdAt: new Date().toISOString(), 
            status: col === 'products' ? (canonicalData.status || 'active') : "active",
            itemCollection: col,
            ...(typeof window.skhAssistMeta === 'function' ? window.skhAssistMeta() : {})
        }; 
        
        // Kama anasimamiwa na agent, mfumo unafunga code ya wakala kwenye bidhaa pia
        if (managedUid && skh.currentUserData?.myAgentCode) {
            docData.agentCode = skh.currentUserData.myAgentCode;
            docData.managedByAgentUid = skh.currentUser.uid;
        }

        /* [PUBLISH OUTBOX 2026-11-01] Kama mtandao haupo, tangazo/bidhaa
           haipaswi kupotea: tunaandika kwa kifaa na kusambaza baadaye.
           (shauri: ops.skipQueue hutumika wakati foleni yenyewe inasambaza). */
        const QUEUEABLE = { products:1, services:1, drivers:1 };
        queuePayload = stripUndefined(docData);
        if (!opts.skipQueue && QUEUEABLE[col] && typeof window.skhPublishOutbox === 'object' && navigator.onLine === false) {
            return window.skhPublishOutbox.enqueue(col, queuePayload, opts);
        }
        let docRef;
        /* [REMEDIATION 2026-11-20] Queueable listings get their document id BEFORE the first write. If the
           network fails after Firestore accepted the write (ambiguous), the outbox retries with the SAME id
           (setDoc) instead of a new random one — no second copy of the listing. */
        if (!opts.clientId && QUEUEABLE[col]) {
            let rnd = '';
            try { const a = new Uint8Array(8); crypto.getRandomValues(a); rnd = Array.from(a, b => (b % 36).toString(36)).join(''); }
            catch (re) { rnd = Math.random().toString(36).slice(2, 10); }
            opts = Object.assign({}, opts, { clientId: 'ob' + Date.now().toString(36) + rnd });
        }
        if (opts.clientId) {
            /* Kusambaza foleni kwa usalama: kitambulisho kilekile => hakuna nakala mbili. */
            await skh.setDoc(skh.doc(skh.db, col, opts.clientId), queuePayload);
            docRef = { id: opts.clientId };
        } else {
            docRef = await skh.addDoc(skh.collection(skh.db, col), queuePayload);
        }
        // [PERF 2026-09] Kitu kipya kimehifadhiwa -> futa cache ya feed ili
        // tangazo jipya lionekane mara moja (badala ya kusubiri TTL).
        if (skh._feedCache) skh._feedCache.clear();
        // [BUYER ENGAGEMENT] Bidhaa mpya -> price history + arifu followers (fire-and-forget)
        if (col === 'products' && typeof window.skhOnProductPublished === 'function') {
            window.skhOnProductPublished(Object.assign({}, docData, { id: docRef.id }), 'products', docRef.id).catch(() => {});
        }
        return docRef.id;
    } catch(e) { 
        var code = String((e && e.code) || '');
        var msg = String((e && e.message) || e);
        var isNetwork = code === 'unavailable' || code === 'deadline-exceeded' ||
            /offline|network|failed to fetch|load failed|timeout|unavailable/i.test(msg);
        /* [PUBLISH OUTBOX 2026-11-01] Mtandao umekatika wakati wa kuandika:
           hifadhi kwa kifaa, usimwambie mtumiaji kazi yake imepotea. */
        if (isNetwork && !opts.skipQueue && typeof window.skhPublishOutbox === 'object'
            && ({ products:1, services:1, drivers:1 })[col]) {
            try {
                if (queuePayload) return window.skhPublishOutbox.enqueue(col, queuePayload, opts);
            } catch (qe) { console.warn('[publish-outbox] enqueue imeshindwa:', qe && qe.message); }
        }
        if (code === 'permission-denied' || /insufficient permissions|not authorized/i.test(msg)) {
            alert('Hauna ruhusa ya kuhifadhi ' + (col === 'products' ? 'bidhaa' : col === 'services' ? 'huduma' : 'taarifa') + ' kwa akaunti hii.\n\n' +
                'Hakikisha umeingia kwa akaunti yako ya muuzaji na wasifu wako umekamilika.\n' +
                'Bidhaa yako bado ipo kwenye fomu — haikupotea.');
        } else if (isNetwork) {
            alert('Mtandao umekatika wakati wa kuhifadhi.\n\nBidhaa yako bado ipo kwenye fomu.\nJaribu tena mtandao ukipatikana.');
        } else {
            alert("Kosa wakati wa kuhifadhi data: " + msg);
        }
        return null; 
    }
}

/* SKH-OWNED-HELPER-BEGIN */
/* [IDENTITY-RECOVERY 2026-12-25] skh.getOwnedDocs(col, uid, opts)
   "Bidhaa/huduma ZANGU" kwa mtumiaji mmoja wa sasa: canonical owner field kwanza
   (imepaginwa), kisha legacy owner fields (sellerId/ownerId...) kama best-effort,
   yote yakichanganywa na kuondolewa duplicate kwa doc id (canonical row inashinda).
   Rekodi za mtu mwingine au zenye umiliki unaopingana HAZIONYESHWI kamwe kama za
   sasa (mergeOwnedListings). READ-ONLY: hakuna migration wala uandikaji hapa —
   marekebisho ya kudumu hufanywa na tools/legacy-ownership-reconcile.mjs baada ya
   kuidhinishwa. Kurudisha: { items, failed, legacyFailed, capped }.
   failed=true kunamaanisha canonical query imeshindwa (orodha si ya kweli);
   legacyFailed=true kunamaanisha lookup ya legacy imeshindwa (orodha inaweza
   kukosa rekodi za zamani) — mwonyeshe mtumiaji ukweli, usifiche. */
skh.getOwnedDocs = async function getOwnedDocs(col, uid, opts) {
    opts = opts || {};
    var CO = (typeof globalThis !== 'undefined' && globalThis.SKHCanonicalOwnership) || null;
    var spec = (CO && CO.OWNER_SPECS && CO.OWNER_SPECS[String(col || '')])
        ? CO.OWNER_SPECS[String(col)]
        : { canonical: 'userId', aliases: ['sellerId', 'ownerId'] };
    var legacyFields = CO ? CO.legacyReadFieldsFor(spec, opts.legacyFields) : ['sellerId', 'ownerId'];
    var pageSize = Math.max(1, Math.min(500, Number(opts.pageSize) || 100));
    var maxPages = Math.max(1, Number(opts.maxPages) || 10);
    var legacyLimit = Math.max(1, Math.min(500, Number(opts.legacyLimit) || 300));
    if (!uid) return { items: [], failed: false, legacyFailed: false, capped: false };
    var rows = [], failed = false, legacyFailed = false, capped = false;
    try {
        var cursor = null, pages = 0;
        while (pages < maxPages) {
            var clauses = [skh.where(spec.canonical, '==', uid)];
            if (cursor) clauses.push(skh.startAfter(cursor));
            clauses.push(skh.limit(pageSize));
            var q = skh.query.apply(null, [skh.collection(skh.db, col)].concat(clauses));
            var snap = await skh.getDocs(q);
            snap.forEach(function (d) { rows.push({ id: d.id, data: d.data() || {} }); });
            var docs = (snap && snap.docs) || [];
            cursor = docs.length ? docs[docs.length - 1] : null;
            pages++;
            if (!snap || !(snap.size >= pageSize) || !cursor) break;
            if (pages >= maxPages) capped = true;
        }
    } catch (e) {
        failed = true;
        console.warn('[owned-docs] canonical query imeshindwa:', col, e && (e.code || e.message) ? (e.code || e.message) : 'unknown');
    }
    if (!failed) {
        for (var li = 0; li < legacyFields.length; li++) {
            try {
                var lq = skh.query(skh.collection(skh.db, col), skh.where(legacyFields[li], '==', uid), skh.limit(legacyLimit));
                var ls = await skh.getDocs(lq);
                ls.forEach(function (d) { rows.push({ id: d.id, data: d.data() || {} }); });
            } catch (e) { legacyFailed = true; }
        }
    }
    var items;
    if (CO && typeof CO.mergeOwnedListings === 'function') {
        items = CO.mergeOwnedListings(rows, uid, spec);
    } else {
        // Fallback (core haikupakiwa): dedupe kwa id, tenga rekodi zenye canonical field ya mtu mwingine
        var seenIds = {};
        items = [];
        rows.forEach(function (r) {
            if (!r || !r.id || seenIds[r.id]) return;
            var d = r.data || {};
            if (d[spec.canonical] && d[spec.canonical] !== uid) return;
            seenIds[r.id] = true;
            items.push(Object.assign({}, d, { id: r.id }));
        });
    }
    return { items: items, failed: failed, legacyFailed: legacyFailed, capped: capped };
};
/* SKH-OWNED-HELPER-END */

skh.activeSubCategory = "Zote";

skh.activeFilterValues = {};

skh.activeServiceSection = "all";

skh.activeDeliverySection = "all";

skh.currentLimit = 20;

skh.unsubscribeFeed = null;

skh.activeCategory = "Zote";

skh.searchQuery = "";

skh.searchTimeout = null;

skh.setupLazyLoad = function setupLazyLoad() { 
        const observer = new IntersectionObserver((entries) => { 
            if (entries[0].isIntersecting) { 
                skh.currentLimit += 20; 
                skh.loadMainFeed(skh.currentFeedCollection); 
            } 
        }, { threshold: 0.5 }); 
        
        const trigger = document.getElementById('bottomTrigger'); 
        if(trigger) observer.observe(trigger); 
    }

skh.lastScrollY = window.scrollY;

skh.listenToUnreadNotifications = function listenToUnreadNotifications() {
    if(!skh.currentUser) return;
    const badge = document.getElementById('notifBadge');
    if(!badge) return;

    // Zima listener ya zamani ya notif
    if (skh.notifUnsubscribe) {
        try { skh.notifUnsubscribe(); } catch (e) {}
        skh.notifUnsubscribe = null;
    }

    function showCount(n) {
        if (!n) { badge.style.display = 'none'; badge.innerText = '0'; return; }
        badge.style.display = 'flex';
        badge.innerText = n > 99 ? '99+' : String(n);
    }
    function announceNew(docs) {
        // Mlio mwepesi wa ndani ya programu kwa arifa MPYA zisizosomwa
        // (hupitwa kwenye upakiaji wa kwanza — _notifSeeded hubandika baadae).
        try {
            const ids = docs.map(d => d.id);
            const prev = skh._notifKnownIds || null;
            skh._notifKnownIds = ids;
            if (!prev) return;
            const fresh = docs.filter(d => prev.indexOf(d.id) === -1);
            if (!fresh.length) return;
            const d0 = fresh[0].data() || {};
            const extra = fresh.length > 1 ? ' (+' + (fresh.length - 1) + ' nyingine)' : '';
            if (typeof window.sokohaiToast === 'function') {
                window.sokohaiToast((d0.title || 'Taarifa mpya') + extra, 'info', 4200);
            }
        } catch (e) {}
    }

    function paint(snap) {
        const unread = [];
        snap.forEach(function (d) {
            var data = d.data() || {};
            if (data.read === false) unread.push({ id: d.id, data: data });
        });
        showCount(unread.length);
        announceNew(unread);
    }

    // Swali la msingi: equality+equality haihitaji composite index.
    const q = skh.query(skh.collection(skh.db, "notifications"),
        skh.where("userId", "==", skh.currentUser.uid),
        skh.where("read", "==", false));

    skh.notifUnsubscribe = skh.onSnapshot(q, paint, function (err) {
        // [RESILIENCE 2026-09] Kama index/rule imekataa, angukia swali la
        // usawa MOJA (userId) na chuja kisomaji — beji isikose kamwe.
        console.warn('[notif] listener ya beji imeanguka, fallback:', err && err.code);
        try {
            const q2 = skh.query(skh.collection(skh.db, "notifications"),
                skh.where("userId", "==", skh.currentUser.uid), skh.limit(100));
            skh.notifUnsubscribe = skh.onSnapshot(q2, paint, function () {});
        } catch (e) {}
    });
}

// [PERF 2026-09] Cache fupi (LRU) ya mlisho wa soko. Inazuia kupakua tena
// kila kitu kila wakati mtumiaji anabadili tab (Home->Bidhaa->Home), kuchuja, au
// kila auth-state inapobadilika. Inaisha baada ya dakika 2 na inabebwa kwenye
// kumbukumbu pekee (si disk) — data iko upya kwa kutembelea tena.
skh._feedCache = new Map();       // key -> { data, expiresAt }
skh._feedCacheMax = 24;            // idadi ya juu ya funguo za kuhifadhiwa
skh._feedCacheTTL = 120000;        // ms (dakika 2)
skh._feedCacheKey = function _feedCacheKey(col) {
    const c = col || 'all';
    const mode = skh.activeMarketMode || 'all_modes';
    const cat = (skh.activeCategory && skh.activeCategory !== 'Zote') ? skh.activeCategory : '';
    const sub = (skh.activeSubCategory && skh.activeSubCategory !== 'Zote') ? skh.activeSubCategory : '';
    const sec = (c === 'services') ? (skh.activeServiceSection || 'all')
              : (c === 'drivers') ? (skh.activeDeliverySection || 'all') : 'all';
    /* [PERF 2026-09-21] Weka limit kwenye key ya tabs (si 'all' ambayo huvuta
       kiasi kimoja kila wakati): "Onyesha zaidi"/infinite-scroll lazima
       ivute data MPYA badala ya kurudisha cache ya limit ya zamani. */
    const lim = (c === 'all') ? '' : ('|lim' + (skh.currentLimit || 20));
    return c + '|' + mode + '|' + cat + '|' + sub + '|' + sec + lim;
};
skh._feedPersistentCache = createPublicFeedCache(skh.safeLocalStorage, { maxAgeMs: 24 * 60 * 60 * 1000, maxEntries: 12, maxItems: 120, maxCharacters: 900000 });
skh._marketNetworkOverride = null;
skh._marketIsOnline = function _marketIsOnline() {
    return typeof skh._marketNetworkOverride === 'boolean' ? skh._marketNetworkOverride : navigator.onLine !== false;
};
skh._feedPersistentEligible = function _feedPersistentEligible(item) {
    if (!item || !item.id || ['products', 'services', 'drivers'].indexOf(item.collectionName) === -1) return false;
    if (item.collectionName === 'products') return typeof skh.productEligible !== 'function' || skh.productEligible(item);
    if (item.collectionName === 'services') return typeof skh.serviceEligible !== 'function' || skh.serviceEligible(item);
    if (item.deleted === true || item.archived === true || item.adminHidden === true || item.deletedAt || item.archivedAt || item.suspendedAt) return false;
    return !['deleted', 'archived', 'suspended', 'blocked', 'rejected', 'removed', 'inactive', 'draft'].includes(String(item.publicationStatus || item.status || item.listingStatus || '').toLowerCase());
};
skh._feedPersistentGet = function _feedPersistentGet(key) {
    return skh._feedPersistentCache.get(key, { isEligible: skh._feedPersistentEligible });
};
skh._feedPersistentSet = function _feedPersistentSet(key, rows) {
    return skh._feedPersistentCache.set(key, rows, { isEligible: skh._feedPersistentEligible });
};
skh._feedPersistentClearKey = function _feedPersistentClearKey(key) {
    return skh._feedPersistentCache.remove(key);
};
skh._feedPersistentRemove = function _feedPersistentRemove(id) {
    return skh._feedPersistentCache.removeListing(id);
};
skh._feedCacheGet = function _feedCacheGet(key) {
    const e = skh._feedCache.get(key);
    if (!e) return null;
    if (Date.now() > e.expiresAt) { skh._feedCache.delete(key); return null; }
    return e.data;
};
/* [LIFECYCLE 2026-11-21] Forget a listing everywhere in this browser the moment we learn it is no longer public
 * (opened through an old link, refused by the cart, removed by its seller). Before, the 2-minute feed cache and
 * skh.cachedItems (which the search panel and related rails read) could show it again until the cache expired. */
skh.forgetListing = function forgetListing(id) {
    if (!id) return;
    const drop = (arr) => Array.isArray(arr) ? arr.filter(it => !it || String(it.id) !== String(id)) : arr;
    try {
        skh.cachedItems = drop(skh.cachedItems); skh._visibleFeedItems = drop(skh._visibleFeedItems); skh._feedSourceItems = drop(skh._feedSourceItems);
        if (skh._feedCache) skh._feedCache.forEach((e) => { if (e && Array.isArray(e.data)) e.data = drop(e.data); });
        if (skh._feedPersistentRemove) skh._feedPersistentRemove(id);
        // every card that opens this listing (feed, Home rails, related rails, storefront)
        const sid = String(id).replace(/[^A-Za-z0-9_-]/g, '');
        if (sid) document.querySelectorAll('[onclick*="openProduct(\'' + sid + '\'"]').forEach(el => el.remove());
    } catch (e) {}
};
/* [LIFECYCLE 2026-11-22] Stale Home rows: a buyer who keeps SokoHai open never re-fetched the Home rails, so a listing
 * the seller deleted stayed visible (and clickable) until the app reloaded. When the tab comes back after being hidden
 * for >= 2 minutes, or Home is tapped, the product cards on screen are re-checked in one batched query
 * (documentId() in [...], up to 30 per query) and every card whose listing is gone or no longer eligible is removed
 * with forgetListing. Spark-friendly: at most 40 cards (= at most 40 document reads) and at most once every 3 minutes;
 * no listener stays open and nothing runs while the tab is hidden. Opening a stale card was already refused
 * (07-product.js, 23-smart-cart.js); this only removes it from view sooner. */
(function () {
    const MIN_GAP = 3 * 60 * 1000, HIDDEN_MIN = 2 * 60 * 1000, MAX_IDS = 40;
    let last = Date.now(), busy = false, hiddenAt = 0;
    const ID_RE = /openProduct\(\s*'([A-Za-z0-9_-]{1,128})'\s*,\s*'products'\s*\)/;
    skh.revalidateVisibleListings = async function revalidateVisibleListings(opts) {
        const force = !!(opts && opts.force);
        if (busy || (!force && Date.now() - last < MIN_GAP)) return { skipped: true };
        if (!skh.db || typeof skh.getDocs !== 'function' || typeof skh.documentId !== 'function') return { skipped: true };
        busy = true; last = Date.now();
        let checked = 0, removed = 0;
        try {
            const ids = [];
            document.querySelectorAll('[onclick*="openProduct("]').forEach(el => {
                const m = ID_RE.exec(el.getAttribute('onclick') || ''); if (m && !ids.includes(m[1]) && ids.length < MAX_IDS) ids.push(m[1]);
            });
            for (let i = 0; i < ids.length; i += 30) {
                const chunk = ids.slice(i, i + 30);
                const snap = await skh.getDocs(skh.query(skh.collection(skh.db, 'products'), skh.where(skh.documentId(), 'in', chunk)));
                const live = new Map(); snap.forEach(d => live.set(d.id, Object.assign({ id: d.id, collectionName: 'products' }, d.data())));
                chunk.forEach(id => {
                    checked++;
                    const d = live.get(id);
                    if (!d || (typeof skh.productEligible === 'function' && !skh.productEligible(d))) { skh.forgetListing(id); removed++; }
                });
            }
            return { checked, removed };
        } catch (e) { return { checked, removed, error: String((e && (e.code || e.message)) || e) }; }
        finally { busy = false; }
    };
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
        if (hiddenAt && Date.now() - hiddenAt >= HIDDEN_MIN) skh.revalidateVisibleListings();
    });
    document.addEventListener('click', (e) => { if (e.target && e.target.closest && e.target.closest('#navTabHome')) setTimeout(() => skh.revalidateVisibleListings(), 400); }, true);
})();
skh._feedCacheSet = function _feedCacheSet(key, data, options = {}) {
    if (!Array.isArray(data) || data.length === 0) return;
    skh._feedCache.delete(key);
    skh._feedCache.set(key, { data: data, expiresAt: Date.now() + skh._feedCacheTTL });
    while (skh._feedCache.size > skh._feedCacheMax) {
        const oldest = skh._feedCache.keys().next().value;
        if (oldest === undefined) break;
        skh._feedCache.delete(oldest);
    }
    if (options.persist === true) skh._feedPersistentSet(key, data);
};

// Search activity ya kweli kwa "Zinazotafutwa Sana". Hifadhi event moja
// iliyodebounceiwa; UI haitunzi counters za kubuni kwenye bidhaa.
skh._marketSearchTerms = [];
skh._lastMarketSearch = { q: '', at: 0 };
skh.recordMarketSearch = function recordMarketSearch(queryText, source) {
    const q = String(queryText || '').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 100);
    if (!skh.currentUser || q.length < 2) return;
    const now = Date.now();
    if (skh._lastMarketSearch.q === q && now - skh._lastMarketSearch.at < 30000) return;
    skh._lastMarketSearch = { q: q, at: now };
    skh.addDoc(skh.collection(skh.db, 'recommendationEvents'), {
        userId: skh.currentUser.uid,
        type: 'search', query: q, source: source || 'market', at: new Date(now).toISOString()
    }).catch(function () {});
};
skh.loadMarketSearchSignals = function loadMarketSearchSignals() {
    if (!skh.currentUser || skh._marketSearchLoading) return Promise.resolve(skh._marketSearchTerms);
    if (skh._marketSearchLoadedAt && Date.now() - skh._marketSearchLoadedAt < 120000) return Promise.resolve(skh._marketSearchTerms);
    skh._marketSearchLoading = true;
    // Query moja yenye orderBy pekee huepuka composite index; chuja type/time client-side.
    // Rules expose only non-private search signals across users; personal activity
    // remains owner-only. The where clause lets Firestore prove that boundary.
    const q = skh.query(skh.collection(skh.db, 'recommendationEvents'), skh.where('type', '==', 'search'), skh.limit(250));
    return skh.getDocs(q).then(function (snap) {
        const cutoff = Date.now() - 14 * 86400000;
        const terms = [];
        snap.forEach(function (d) {
            const x = d.data() || {};
            if (x.type !== 'search' || !x.query || Date.parse(x.at || 0) < cutoff) return;
            terms.push({ query: String(x.query).slice(0, 100), at: x.at });
        });
        skh._marketSearchTerms = terms;
        skh._marketSearchLoadedAt = Date.now();
        return terms;
    }).catch(function () { return skh._marketSearchTerms; }).finally(function () { skh._marketSearchLoading = false; });
};

skh._catalogSearchAugment = async function (base, collectionToFetch, gen, feedGrid, paintVersion) {
    const ST = globalThis.SKHSearchTokens;
    const q = String(skh.searchQuery || '').trim();
    if (!ST || !q) return;
    const toks = ST.queryTokens(q);
    if (!toks.length) return;
    const cols = collectionToFetch === 'all' ? ['products', 'services'] : (['products', 'services'].indexOf(collectionToFetch) !== -1 ? [collectionToFetch] : []);
    if (!cols.length) return;
    const have = {}; (base || []).forEach(d => { have[(d.collectionName || '') + '/' + d.id] = 1; });
    const extra = [];
    for (const col of cols) {
        try {
            const snap = await skh.getDocs(skh.query(skh.collection(skh.db, col), skh.where('searchTokens', 'array-contains-any', toks), skh.limit(60)));
            snap.forEach(d => {
                const it = Object.assign({ id: d.id, collectionName: col }, d.data());
                if (have[col + '/' + it.id]) return;
                if (col === 'products' && typeof skh.productEligible === 'function' && !skh.productEligible(it)) return;
                if (col === 'services' && typeof skh.serviceEligible === 'function' && !skh.serviceEligible(it)) return;   // [PART 4]
                extra.push(it);
            });
        } catch (e) { console.warn('[search] catalogue query', (e && e.code) || e); }
    }
    // ukurasa mwingine / swali jingine limeshaanza — usichore juu yake
    if (!extra.length || gen !== skh._feedGen || paintVersion !== skh._feedPaintVersion || String(skh.searchQuery || '').trim() !== q) return;
    skh._catalogSearchExtra = extra.length;
    skh.renderFeedUI((base || []).concat(extra), feedGrid);
};

skh.loadMainFeed = function loadMainFeed(collectionToFetch = 'products') {
    const feedGrid = document.getElementById('mainFeed');
    if (!feedGrid) return;
    if (collectionToFetch === 'all') skh.currentFeedCollection = 'all';
    if (!skh._marketIsOnline()) {
        skh._feedGen = (skh._feedGen || 0) + 1;
        if (skh._tabFeed) skh._tabFeed.active = false;
        if (window.unsubscribeFeed) {
            try { window.unsubscribeFeed(); } catch (e) {}
            window.unsubscribeFeed = null;
            skh._feedKey = null;
        }
        const saved = skh._feedCacheGet(skh._feedCacheKey(collectionToFetch)) || skh._feedPersistentGet(skh._feedCacheKey(collectionToFetch));
        if (saved && saved.length) {
            skh.cachedItems = saved;
            skh.renderFeedUI(saved, feedGrid);
            const note = document.createElement('div');
            note.className = 'skh-feed-cache-note';
            note.setAttribute('role', 'status');
            note.textContent = 'Unaonyesha bidhaa na huduma zilizohifadhiwa. Zitasasishwa mtandao ukirejea.';
            feedGrid.insertBefore(note, feedGrid.firstChild);
        } else {
            feedGrid.innerHTML = '<div class="skh-empty skh-empty--error" style="grid-column:1/-1;"><b>Hakuna bidhaa zilizohifadhiwa kwenye kifaa hiki</b><p>Unganisha intaneti ili kupakia soko. Hakuna data iliyofutwa.</p><button type="button" class="skh-empty-btn">Jaribu tena</button></div>';
            const retry = feedGrid.querySelector('button');
            if (retry) retry.addEventListener('click', () => skh.loadMainFeed(collectionToFetch));
        }
        return;
    }
    skh.loadMarketSearchSignals().then(function () {
        if (skh._visibleFeedItems && skh._visibleFeedItems.length) skh.renderMarketplaceSections(skh._visibleFeedItems);
    });
    
    // [FIX: bottom nav kupotea] Ukitazama soko (buyer mode), hakikisha upau wa juu,
    // upau wa chini (bottom nav) na upau wa eneo vinabaki vinaonekana — hata wakati
    // wa kuchuja (category/filter), kuchuja haipaswi kuficha bottom nav.
    if (skh.currentMode === 'buyer') {
        const _hdr = document.querySelector('.sticky-top-section');
        const _ftr = document.querySelector('.bottom-area-wrapper');
        const _loc = document.getElementById('locationFilterBar');
        if (_hdr) _hdr.style.display = 'flex';
        if (_ftr) _ftr.style.display = 'flex';
        if (_loc) _loc.style.display = 'flex';
    }
    
    // [BUYER ENGAGEMENT] Pakia hali ya likes/saves + sehemu ya "Recommended for You"
    if (typeof window.skhLoadMyEngagementMap === 'function') window.skhLoadMyEngagementMap();
    if (typeof window.skhRenderPersonalizedFeed === 'function') window.skhRenderPersonalizedFeed();

    /* [PERF 2026-09-21] Cache KWANZA: tab-rudi / "Onyesha zaidi" isionyeshe
       skeleton flash wala kusogeza scroll — chora data iliyopo papo hapo.
       (currentFeedCollection tayari imewekwa na updateApp kabla ya hapa.) */
    /* [NAV 2026-11-13] Mbio za tabs: ukibonyeza Home -> Bidhaa -> Huduma haraka,
       majibu ya ombi la zamani (Promise ya 'all' au listener ya collection nyingine)
       yalikuwa yanachora juu ya ukurasa mpya. Sasa ukurasa ulioonyeshwa ndio pekee
       unaochorwa; listener ya collection nyingine inazimwa. */
    // A tab loads fixed-size cursor pages. Reuse the active session for scroll,
    // but never let a pending response paint a different tab or filter.
    const __tabKey = skh._feedCacheKey(collectionToFetch).replace(/\|lim\d+$/, '');
    const __tab = skh._tabFeed;
    if (collectionToFetch !== 'all' && __tab && __tab.key === __tabKey && __tab.active && skh.currentFeedCollection === collectionToFetch && skh.currentLimit > __tab.renderLimit) {
        __tab.renderLimit = skh.currentLimit;
        __tab.more();
        return;
    }
    if (__tab) __tab.active = false;
    skh._tabFeed = null;
    var __feedGen = skh._feedGen = (skh._feedGen || 0) + 1;
    /* [SEARCH 2026-11-14] Utafutaji wa katalogi NZIMA: kuchora kwanza kilichopo (haraka), kisha
       kuuliza Firestore kwa `searchTokens` (array-contains-any) na kuongeza matangazo ya zamani
       yanayolingana — si 20–100 za karibuni pekee. */
    const __paint = (arr) => {
        const paintVersion = skh._feedPaintVersion = (skh._feedPaintVersion || 0) + 1;
        skh.renderFeedUI(arr, feedGrid);
        try { skh._catalogSearchAugment(arr, collectionToFetch, __feedGen, feedGrid, paintVersion); } catch (eS) {}
    };
    try {
        var __shownKey = skh._feedCacheKey(collectionToFetch);
        skh._feedShownKey = __shownKey;
        if (window.unsubscribeFeed && skh._feedKey && skh._feedKey !== __shownKey) {
            try { window.unsubscribeFeed(); } catch (eU) {}
            window.unsubscribeFeed = null; skh._feedKey = null;
        }
    } catch (eK) {}
    try {
        var __earlyKey = skh._feedCacheKey(collectionToFetch);
        var __early = skh._feedCacheGet(__earlyKey);
        if (collectionToFetch === 'all' && __early && __early.length) {
            skh.cachedItems = __early;
            __paint(__early);
            return;
        }
    } catch (eCache) {}

    // [COMMERCE CARDS 2026-09] Skeleton inayolingana na muundo wa kadi (si spinner tu)
    feedGrid.innerHTML = Array.from({ length: 6 }, () => `
        <div class="feed-card-box skh-card skh-skeleton-card" aria-hidden="true"> <div class="feed-img-box skh-img skeleton"></div> <div class="feed-info-box skh-body"> <div class="skh-sk skh-sk--chip"></div> <div class="skh-sk skh-sk--line" style="width:88%"></div> <div class="skh-sk skh-sk--line" style="width:58%"></div> <div class="skh-sk skh-sk--line" style="width:68%"></div> </div> </div>`).join('');
    
    if(window.unsubscribeFeed) window.unsubscribeFeed();

    // Msaidizi: panga matokeo yaliyopatikana kwa createdAt (mpya kwanza).
    // Firestore orderBy hairejeshi rekodi zisizo na createdAt.
    const tsOf = (v) => {
        if (!v) return 0;
        if (typeof v.toMillis === 'function') return v.toMillis();
        if (typeof v === 'object' && typeof v.seconds === 'number') return v.seconds * 1000;
        const t = Date.parse(v);
        return isNaN(t) ? 0 : t;
    };
    const sortByCreated = (arr) => arr.slice().sort((a, b) => tsOf(b.createdAt) - tsOf(a.createdAt));
    const persistentKey = skh._feedCacheKey(collectionToFetch);
    const showFeedNotice = (message) => {
        const notice = document.createElement('div');
        notice.className = 'skh-feed-cache-note';
        notice.setAttribute('role', 'status');
        const text = document.createElement('span');
        text.textContent = message;
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = 'Jaribu tena';
        retry.addEventListener('click', () => {
            skh._feedCache.clear();
            skh.loadMainFeed(collectionToFetch);
        });
        notice.appendChild(text);
        notice.appendChild(retry);
        feedGrid.insertBefore(notice, feedGrid.firstChild);
    };
    const showFeedError = (msg) => {
        console.warn('[loadMainFeed] hitilafu ya kupakia soko:', msg);
        const saved = skh._feedCacheGet(persistentKey) || skh._feedPersistentGet(persistentKey);
        if (saved && saved.length) {
            skh.cachedItems = saved;
            __paint(saved);
            showFeedNotice('Taarifa zilizohifadhiwa zinaonyeshwa; seva bado haijathibitishwa kuwa inapatikana.');
            return;
        }
        feedGrid.innerHTML = `<div class="skh-empty skh-empty--error" style="grid-column:1/-1;"> <span class="skh-empty-icon">${window.skhNavIcon ? window.skhNavIcon('refresh', 26) : ''}</span> <b>Imeshindikana kupakia soko</b> <p>Angalia muunganisho wako wa mtandao kisha ujaribu tena.</p> <button type="button" class="skh-empty-btn">Jaribu Tena</button> </div>`;
        const retry = feedGrid.querySelector('button');
        if (retry) retry.addEventListener('click', () => {
            skh._feedCache.clear();
            skh.loadMainFeed(collectionToFetch);
        });
    };

    // Kama ni "ALL" (HOME PAGE)
    if (collectionToFetch === 'all') {
        // [FIX 2026-09: BIDHAA MPYA ZILIPOTEA] orderBy("createdAt","desc") ni index ya
        // msingi (auto-index) — haihitaji composite index. Hakikisha MPYA zinaonekana juu.
        // Kila query ina fallback yake (safeSnap) ili kosa la collection MOJA lisifute
        // Home nzima (mf. drivers bila ruhusa zamani ilikuwa inabomoa Promise.all).
        skh.currentFeedCollection = 'all'; // home = mchanganyiko (bidhaa+huduma+usafiri)
        // [PERF 2026-09] Cache: ukurasa tayari umepakuliwa ndani ya dakika 2 —
        // chora mara moja bila kugusa mtandao tena (kasi + offline-friendly).
        const cacheKey = skh._feedCacheKey('all');
        const cachedResult = readFeedRowsForRefresh(
            skh._feedCacheGet,
            skh._feedPersistentGet,
            cacheKey
        );
        const cached = cachedResult.rows;
        if (cached) {
            skh.cachedItems = cached;
            __paint(cached);
            if (cachedResult.isFresh) return;
        }
        const safeSnap = q => skh.getDocs(q).then(snapshot => ({ snapshot })).catch(error => ({ error }));
        Promise.all([
            safeSnap(skh.query(skh.collection(skh.db, 'products'), skh.orderBy('createdAt', 'desc'), skh.limit(100))),
            safeSnap(skh.query(skh.collection(skh.db, 'services'), skh.orderBy('createdAt', 'desc'), skh.limit(30))),
            safeSnap(skh.query(skh.collection(skh.db, 'drivers'), skh.orderBy('createdAt', 'desc'), skh.limit(30)))
        ]).then(results => {
            let combinedData = [];
            const colNames = ['products', 'services', 'drivers'];
            results.forEach((result, index) => {
                if (!result.snapshot) return;
                result.snapshot.forEach(doc => {
                    combinedData.push({ id: doc.id, collectionName: colNames[index], ...doc.data() });
                });
            });
            combinedData = combinedData.filter(skh._feedPersistentEligible);
            combinedData = sortByCreated(combinedData);
            const complete = results.every(result => result.snapshot);
            const serverConfirmed = complete && results.every(result => result.snapshot.metadata && result.snapshot.metadata.fromCache === false);
            if (serverConfirmed && combinedData.length) skh._feedPersistentSet(cacheKey, combinedData);
            if (serverConfirmed && !combinedData.length) skh._feedPersistentClearKey(cacheKey);
            if (results.some(result => result.error) && !combinedData.length) {
                showFeedError(results.find(result => result.error).error);
                return;
            }
            if (!serverConfirmed && !combinedData.length) {
                showFeedError('Server has not confirmed a marketplace response.');
                return;
            }
            let visibleData = combinedData;
            if (!serverConfirmed && cached && cached.length) {
                const merged = new Map();
                combinedData.forEach(row => merged.set(`${row.collectionName}/${row.id}`, row));
                cached.forEach(row => {
                    const key = `${row.collectionName}/${row.id}`;
                    if (!merged.has(key)) merged.set(key, row);
                });
                visibleData = sortByCreated(Array.from(merged.values()));
            }
            skh._feedCacheSet(cacheKey, visibleData);
            if (__feedGen !== skh._feedGen || skh._feedShownKey !== cacheKey) return;
            skh.cachedItems = visibleData;
            __paint(visibleData);
            if (!serverConfirmed) showFeedNotice('Soko limeonyesha data ya kifaa; bado linasubiri uthibitisho wa seva.');
            else if (results.some(result => result.error)) showFeedNotice('Baadhi ya sehemu hazijapakiwa. Jaribu tena ukiwa na mtandao.');
        }).catch((err) => {
            showFeedError((err && err.message) ? err.message : 'Angalia muunganisho wa mtandao.');
        });
        return;
    }
    // [PERF 2026-09] Cache: rudi kwenye data iliyopo bila kupakua tena.
    const cacheKey = skh._feedCacheKey(collectionToFetch);
    const cached = skh._feedCacheGet(cacheKey);

let qNormal;
    const currentActiveMode = skh.activeMarketMode; 

    // [FIX 2026-09: VICHUJIO VYA TAB VILIVOVUNJIKA]
    // 1) "saleMode" ni ya BIDHAA pekee — huduma/usafiri hawana sehemu hiyo, hivyo
    //    kichujio hicho kilikuwa kinafuta orodha nzima ya Huduma/Usafirishaji.
    // 2) orderBy + vichujio hutumia index zilizopo; kila ukurasa una limit ya 20
    //    na cursor ili rekodi za zamani zifikiwe bila kuvuta collection nzima.
    const isModeFilter = (currentActiveMode && currentActiveMode !== "all_modes" && collectionToFetch === 'products');
    const isCategoryFilter = (!isModeFilter && skh.activeCategory && skh.activeCategory !== "Zote" && skh.activeCategory !== "");

    if (isModeFilter) {
        // 1. Kama amebonyeza tab ya "Mnada", toa bidhaa za mode hiyo tu.
        // [LIVE-FIX 2026-09] Ongeza orderBy+limit — bila hivyo listener ilikuwa
        // inavuta bidhaa ZOTE za mode (unbounded) kwa kila mtumiaji (ghali kwa
        // watumiaji wengi). Index tayari ipo (products saleMode+createdAt DESC).
        qNormal = skh.query(skh.collection(skh.db, collectionToFetch), 
                  skh.where("saleMode", "==", currentActiveMode),
                  skh.orderBy("createdAt", "desc"));
    } 
    else if (collectionToFetch === 'drivers') {
        // USAFIRI: haina `category` wala `saleMode` — "kategoria" yake ni aina ya
        // huduma (Passenger/Product/Cargo/Emergency) iliyohifadhiwa kwenye
        // `supportedServices` (array). Kama hakuna kichujio cha sehemu, chukua MPYA.
        if (skh.activeDeliverySection && skh.activeDeliverySection !== 'all') {
            // [LIVE-FIX 2026-09] orderBy+limit (index: drivers supportedServices+createdAt DESC).
            qNormal = skh.query(skh.collection(skh.db, collectionToFetch),
                      skh.where("supportedServices", "array-contains", skh.activeDeliverySection),
                      skh.orderBy("createdAt", "desc"));
        } else {
            qNormal = skh.query(skh.collection(skh.db, collectionToFetch), 
                      skh.orderBy("createdAt", "desc"));
        }
    }
    else if (isCategoryFilter) {
        // 2. Kama yupo kwenye "Vyote" lakini amechagua Category (mf: Simu).
        // [LIVE-FIX 2026-09] orderBy+limit — index tayari ipo
        // (products category+createdAt DESC).
        // [REMEDIATION R4] canonical id + its reviewed legacy labels (one identity).
        const _cv = (collectionToFetch === 'products') ? categoryFilterValues(skh.activeCategory).values : [skh.activeCategory];
        qNormal = skh.query(skh.collection(skh.db, collectionToFetch), 
                  _cv.length > 1 ? skh.where("category", "in", _cv) : skh.where("category", "==", skh.activeCategory),
                  skh.orderBy("createdAt", "desc"));
    } 
    else {
        // 3. Kama hajaweka filter yoyote, onyesha MPYA kwanza — orderBy createdAt
        //    ni index ya msingi ambayo Firestore inajitengenezea yenyewe.
        qNormal = skh.query(skh.collection(skh.db, collectionToFetch), 
                  skh.orderBy("createdAt", "desc"));
    }

    // The first page remains live; later pages are fetched once via cursor.
    // A first-page update resets the cursor chain, so deletes/moves cannot
    // silently create gaps. Each read is at most 20 documents.
    const state = skh._tabFeed = { key: __tabKey, active: true, renderLimit: skh.currentLimit,
        docs: [], cursor: null, hasMore: false, loading: false, version: 0, error: false };
    const active = () => state.active && skh._tabFeed === state && __feedGen === skh._feedGen && skh.currentFeedCollection === collectionToFetch;
    const rowsFromState = () => {
        let rows = state.docs.map(doc => ({ id: doc.id, collectionName: collectionToFetch, ...doc.data() }));
        if (collectionToFetch === 'products') rows = rows.filter(skh.productEligible);
        if (collectionToFetch === 'services') rows = rows.filter(skh.serviceEligible);
        return sortByCreated(rows);
    };
    const paint = () => {
        if (!active()) return;
        const rows = rowsFromState();
        skh.cachedItems = rows;
        __paint(rows);
    };
    state.more = async () => {
        if (!active() || state.loading) return;
        if (!state.hasMore) { paint(); return; }
        state.loading = true; state.error = false;
        const version = state.version, cursor = state.cursor;
        try {
            const snapshot = await skh.getDocs(skh.query(qNormal, skh.startAfter(cursor), skh.limit(20)));
            if (!active() || version !== state.version) return;
            const docs = snapshot.docs;
            const knownIds = new Set(state.docs.map(doc => doc.id));
            docs.forEach(doc => {
                if (!knownIds.has(doc.id)) {
                    knownIds.add(doc.id);
                    state.docs.push(doc);
                }
            });
            if (docs.length) state.cursor = docs[docs.length - 1];
            state.hasMore = docs.length === 20;
            const rows = rowsFromState();
            if (snapshot.metadata && snapshot.metadata.fromCache === false && rows.length) skh._feedPersistentSet(cacheKey, rows);
            paint();
        } catch (err) {
            if (!active() || version !== state.version) return;
            state.error = true;
            console.warn('[loadMainFeed] ukurasa zaidi umeshindikana:', err);
            paint();
        } finally {
            if (version === state.version) state.loading = false;
        }
    };
    const initialRows = cached || skh._feedPersistentGet(cacheKey);
    if (initialRows && initialRows.length) {
        skh.cachedItems = initialRows;
        __paint(initialRows);
    }
    skh._feedKey = cacheKey;
    window.unsubscribeFeed = skh.onSnapshot(skh.query(qNormal, skh.limit(20)), { includeMetadataChanges: true }, (snapshot) => {
        if (!active()) return;
        state.version++; state.loading = false; state.error = false;
        state.docs = snapshot.docs.slice();
        state.cursor = state.docs.length ? state.docs[state.docs.length - 1] : null;
        state.hasMore = state.docs.length === 20;
        const rows = rowsFromState();
        const serverConfirmed = snapshot.metadata && snapshot.metadata.fromCache === false;
        if (serverConfirmed && rows.length) skh._feedPersistentSet(cacheKey, rows);
        if (serverConfirmed && !rows.length) skh._feedPersistentClearKey(cacheKey);
        if (!serverConfirmed && !rows.length) {
            const saved = skh._feedPersistentGet(cacheKey);
            if (saved && saved.length) {
                skh.cachedItems = saved;
                __paint(saved);
                showFeedNotice('Taarifa zilizohifadhiwa zinaonyeshwa wakati soko linasawazishwa.');
                return;
            }
        }
        paint();
    }, (err) => {
        if (!active()) return;
        state.hasMore = false;
        showFeedError((err && err.message) ? err.message : 'Angalia muunganisho wa mtandao.');
    });
}

installMarketplaceNetworkRecovery(window, {
    getOnline: () => skh._marketIsOnline(),
    setOnline: online => { skh._marketNetworkOverride = online; },
    onTransition: online => {
        if (skh.currentMode && skh.currentMode !== 'buyer') return;
        if (!document.getElementById('mainFeed')) return;
        if (online) skh._feedCache.clear();
        skh.loadMainFeed(skh.currentFeedCollection || 'products');
    }
});

// ============================================================
// [COMMERCE CARDS 2026-09] Shared post-card architecture.
// Bidhaa / Huduma / Usafiri zinajengwa kutoka vipande vinavyotumika
// tena (PostImage, PostActions, SellerMiniProfile, VerificationBadge,
// RatingDisplay, LocationDisplay, ProtectionBadge, PostMetrics, PostCTA).
// Inatumia mifumo ILIYOPO: skhCardIndex, skhEngagementState,
// skhCardToggle, openProduct, openSellerProfile, SKH_PLACEHOLDER_IMG.
// ============================================================

// Ikoni ndogo ya SVG (stroke) — maktaba iliyopo ya 18-icons.js
var skhTF = (typeof window !== 'undefined' && window.skhTF) || (typeof skhTF !== 'undefined' ? skhTF : function (k, fb) { return fb; });
skh.cardIcon = function cardIcon(name, size) {
    return (window.skhNavIcon ? window.skhNavIcon(name, size) : '');
};

// [SOKOHAI BRAND LOGO] Cart logo (kama image ya mtumiaji) — itumika sehemu zote
// za dashboard na UI ili muonekano wawe sawa kama kweny browser.
skh.skohaiLogo = function skohaiLogo(size) {
    var s = Math.max(12, Math.min(256, Number(size) || 32));
    return '<img src="assets/img/sokohai-cart-mark-192.webp" width="' + s + '" height="' + s + '" alt="SokoHai" style="object-fit:contain">';
};

// [PostActions] Like + Save — zinatumia skhCardToggle iliyopo (bila nakala)
skh.cardEngage = function cardEngage(data, colName) {
    if (window.skhCardIndex) {
        window.skhCardIndex[data.id] = {
            id: data.id, collectionName: colName, title: data.title,
            image: data.image, price: data.price, userId: data.userId,
            ownerName: data.ownerName || data.driverName || data.fullName || data.storeName
        };
    }
    const _eng = window.skhEngagementState || {};
    const _ekey = colName + '__' + data.id;
    const _liked = !!((_eng.liked || {})[_ekey]);
    const _saved = !!((_eng.saved || {})[_ekey]);
    const _icLike = (window.SKH_ICONS && window.SKH_ICONS.like) ? window.SKH_ICONS.like : '';
    const _icSave = (window.SKH_ICONS && window.SKH_ICONS.save) ? window.SKH_ICONS.save : '';
    return `<div class="skh-actions"> <span data-card-like="${skh.skhJsEsc(data.id)}" onclick="event.stopPropagation(); window.skhCardToggle('like','${skh.skhJsEsc(data.id)}',this)" title="Like" aria-label="Like" role="button" tabindex="0" class="skh-eng-btn card-eng-like ${_liked ? 'skh-eng-on' : ''}">${_icLike}</span> <span data-card-save="${skh.skhJsEsc(data.id)}" onclick="event.stopPropagation(); window.skhCardToggle('save','${skh.skhJsEsc(data.id)}',this)" title="Save" aria-label="Save" role="button" tabindex="0" class="skh-eng-btn card-eng-save ${_saved ? 'skh-eng-on' : ''}">${_icSave}</span> </div>`;
};

// [PostImage] Picha thabiti (cover) + placeholder + idadi ya picha
skh.cardImage = function cardImage(data, overlayHTML, extraClass) {
    let rawImg = data.image || data.photo;
    if (!rawImg && data.imagesArray && data.imagesArray.length > 0) rawImg = data.imagesArray[0];
    if (rawImg && /ui-avatars\.com/.test(String(rawImg))) rawImg = null;
    const optImg = skh.getOptimizedImageUrl(rawImg || window.SKH_PLACEHOLDER_IMG || '');
    const photoCount = (data.imagesArray && data.imagesArray.length > 1)
        ? `<span class="skh-photo-count">${skh.cardIcon('image', 11)} ${data.imagesArray.length}</span>` : '';
    return `<div class="feed-img-box skh-img${extraClass || ''}"> <img src="${skh.skhEscape(optImg)}" loading="lazy" alt="${skh.skhEscape(data.title || '')}" onerror="this.onerror=null;this.src=window.SKH_PLACEHOLDER_IMG||'';">
        ${photoCount}
        ${overlayHTML || ''}
    </div>`;
};

// [VerificationBadge] Tiki ya kijani — IKIWA imethibitishwa KWELI tu
/* [REMEDIATION 2026-11 R9] Four distinct trust badges; each comes only from the
   server (adminSetTrustBadge / adminSetVerification) and they are never mixed:
     account            → seller/business account verified (userCards.trust.account)
     supplier           → verified supplier (userCards.trust.supplier)
     product_inspection → this listing was inspected (products.trust.product_inspection)
     transaction        → this order completed and was verified (orders.trust.transaction)
   Legacy product flags (verified / ownerVerified / verificationStatus) were
   self-settable before the rules fix and are NOT shown as trust any more. */
skh.TRUST_LABELS = { account: 'Akaunti imethibitishwa', supplier: 'Supplier aliyethibitishwa',
    product_inspection: 'Bidhaa imekaguliwa', transaction: 'Muamala umethibitishwa', provider: 'Mtoa huduma amethibitishwa', carrier: 'Msafirishaji amethibitishwa' };
skh.trustActive = function trustActive(data, key) {
    const b = data && data.trust && data.trust[key];
    return !!(b && b.status === 'active');
};
skh.listingTrust = function listingTrust(data, colName) {
    const col = colName || (data && data.collectionName) || 'products';
    if (col === 'services') return data && data.providerVerified === true ? 'provider' : (skh.trustActive(data, 'account') ? 'account' : '');
    if (col === 'drivers' || col === 'transport_profiles' || col === 'logistics_companies') return data && data.verified === true ? 'carrier' : '';
    return skh.trustActive(data, 'product_inspection') ? 'product_inspection' : '';
};
skh.cardVerified = function cardVerified(data, colName) {
    const k = skh.listingTrust(data, colName);
    if (!k) return '';
    return '<span class="skh-verified" title="' + skh.TRUST_LABELS[k] + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" width="10" height="10" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg></span>';
};
/* Seller-level badges from the public card (account / supplier), as chips. */
skh.sellerTrustChips = function sellerTrustChips(card) {
    const out = [];
    ['account', 'supplier'].forEach(function (k) {
        if (skh.trustActive(card, k)) out.push('<span class="skh-trust-chip skh-trust-' + k + '">' + skh.TRUST_LABELS[k] + '</span>');
    });
    return out.join('');
};

// [RatingDisplay] Nyota + wastani (+ idadi ya mapokezi) + mauzo — ikiwa ipo tu
// (hatubandiki). [AUDIT 2026-09-16] Muonekano mmoja kwa BIDHAA/HUDUMA/USAFIRI:
// spec: ⭐rating (+ idadi ya comment) · Imeuzwa X. Taarifa zote ni za DB tu.
skh.cardRating = function cardRating(data) {
    const bits = [];
    const summary = skh.psRatingDisplay ? skh.psRatingDisplay(data) : { avg: Number(data.rating), count: Number(data.reviewCount || data.totalReviews || data.ratingCount) || 0 };
    const r = summary && summary.avg;
    if (Number.isFinite(r) && r >= 1 && r <= 5) {
        const count = summary.count;
        bits.push(`${skh.cardIcon('star', 11)}<b>${r.toFixed(1)}</b>${count ? '<small>(' + Number(count).toLocaleString() + ')</small>' : ''}`);
    }
    const sold = Number(data.soldCount || data.sold || data.salesCount || 0);
    if (Number.isFinite(sold) && sold > 0) {
        bits.push('<small class="skh-sold">Imeuzwa ' + sold.toLocaleString() + '</small>');
    }
    if (!summary || !Number.isFinite(r) || r < 1 || r > 5) bits.unshift('<span class="skh-unrated">Bado tathmini</span>');
    return `<span class="skh-rating">${bits.join('')}</span>`;
};

// [OWNER CARD STYLE 2026-11-20] Tathmini ndogo ya kadi (kulia mwa bei): ⭐ wastani HALISI tu.
// Hakuna "Bado tathmini" wala mauzo mbele ya kadi — taarifa hizo ziko ndani ya ukurasa wa tangazo.
skh.cardRatingCompact = function cardRatingCompact(data) {
    const summary = skh.psRatingDisplay ? skh.psRatingDisplay(data) : { avg: Number(data && data.rating) };
    const r = summary && Number(summary.avg);
    if (!Number.isFinite(r) || r < 1 || r > 5) return '';
    return '<span class="skh-rating skh-rating--card" title="Tathmini ' + r.toFixed(1) + ' kati ya 5">' + skh.cardIcon('star', 12) + '<b>' + r.toFixed(1) + '</b></span>';
};

// [LocationDisplay] Eneo — bidhaa/huduma: location; usafiri: njia
skh.cardLocation = function cardLocation(data, colName) {
    let loc = data.location || data.region || '';
    if (!loc && colName === 'drivers') {
        loc = ((data.pickupRegion || '') + (data.destinationRegion ? ' ' + data.destinationRegion : '')).trim();
        return `<span class="skh-loc">${skh.cardIcon('map', 11)} ${skh.skhEscape(data.pickupRegion || '')}${data.destinationRegion ? '<span class="skh-title-arrow">' + skh.cardIcon('arrow-right', 11) + '</span>' + skh.skhEscape(data.destinationRegion) : ''}</span>`;
    }
    if (!loc) loc = 'Tanzania';
    return `<span class="skh-loc">${skh.cardIcon('map', 11)} ${skh.skhEscape(loc)}</span>`;
};

// [SellerMiniProfile] Avatar + jina + tiki; inafungua duka lililopo (openSellerProfile)
skh.cardSeller = function cardSeller(data) {
    const name = data.ownerName || data.driverName || data.fullName || data.storeName || '';
    if (!name) return '';
    const uid = data.userId || data.sellerId || '';
    const avatar = (typeof window.skhUserAvatar === 'function')
        ? window.skhUserAvatar(data.ownerPhotoURL || data.ownerAvatar || data.ownerLogo || null, name, 22) : '';
    const onClick = uid ? `onclick="event.stopPropagation(); if(window.openSellerProfile){window.openSellerProfile('${skh.skhJsEsc(uid)}','${skh.skhJsEsc(name)}');}"` : '';
    const a11y = uid ? 'role="link" tabindex="0" title="Tazama duka la muuzaji"' : '';
    return `<div class="skh-seller" ${onClick} ${a11y}>${avatar}<span class="skh-seller-name">${skh.skhEscape(name)}</span>${skh.cardVerified(data, colName)}</div>`;
};

// [ProtectionBadge] Ulinzi wa miamala (escrow) — kwa usiri
skh.cardProtection = function cardProtection() {
    return '<span class="skh-protect"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="11" height="11" style="vertical-align:middle;" aria-hidden="true"><path d="M12 22s8-3.5 8-10V5l-8-3-8 3v7c0 6.5 8 10 8 10z"/><path d="M9 12l2 2 4-4"/></svg> Imelindwa</span>';
};

// [PostMetrics] Mara iliyotazamwa — ikiwa ina maana tu
skh.cardMetrics = function cardMetrics(data) {
    const views = Number(data.views || 0);
    if (!views) return '';
    return `<span class="skh-views">${skh.cardIcon('search', 11)} ${views.toLocaleString()}</span>`;
};

// [PostCTA] Lebo ya kitendo — kitendo chenyewe ni openProduct (kadi yote)
skh.cardCtaLabel = function cardCtaLabel(colName) {
    if (colName === 'services') return 'Tazama Huduma';
    if (colName === 'drivers') return 'Tazama Safari';
    return 'Tazama Bidhaa';
};

// [Availability] Zipo (kijani) / zimebaki chache (kahawia) / zimeisha (nyekundu)
// — INAONYESHWA IKIWA IMEJULIKANA TU (hatubandiki uwepo wa bidhaa).
skh.cardAvail = function cardAvail(data, colName) {
    if (colName === 'products') {
        const stock = skh.stockNumber(data);   // [PART 3] '' / null = haijulikani, si 0
        if (stock !== null) {
            if (stock <= 0) return '<span class="skh-badge skh-badge--out">Zimeisha</span>';
            if (stock <= 5) return `<span class="skh-badge skh-badge--low">Zimebaki ${stock}</span>`;
            return `<span class="skh-badge skh-badge--in">Zipo (${stock})</span>`;
        }
        return '';
    }
    if (colName === 'services') {
        return `<span class="skh-badge skh-badge--in">${skh.cardIcon('refresh', 10)} Inapatikana leo</span>`;
    }
    if (data.online === true || data.status === 'available') {
        return `<span class="skh-badge skh-badge--in">${skh.cardIcon('refresh', 10)} Inapatikana</span>`;
    }
    return '';
};

// [Mode badge] Mnada / Bei inashuka / Group Buy — za pekee pekee
skh.cardModeBadge = function cardModeBadge(data) {
    if (data.saleMode === 'auction') return `<span class="skh-badge skh-badge--auction">${skh.cardIcon('trophy', 10)} ${skhTF('card_badge_auction', 'Live Mnada')}</span>`;
    if (data.saleMode === 'price_drop') return `<span class="skh-badge skh-badge--drop">${skh.cardIcon('refresh', 10)} ${skhTF('card_badge_drop', 'Bei Inashuka')}</span>`;
    if (data.saleMode === 'group_buy') return `<span class="skh-badge skh-badge--group">${skh.cardIcon('users', 10)} Group Buy</span>`;
    // [§21] Wholesale ina badge yake yenyewe — inawezekana kupatikana
    // kutoka modeData.minQty/tiers (halisi, si placeholder).
    if (data.saleMode === 'wholesale') return `<span class="skh-badge skh-badge--wholesale">${skh.cardIcon('package', 10)} ${skhTF('card_badge_wholesale', 'Jumla')}</span>`;
    return '';
};

/* [§6/§8/§13/§17/§21 CARD SIGNAL LINE] Mstari mmoja chini ya bei —
 * namba HALISI toka modeData (zabuni/wamejiunga/bei hai/halalizima),
 * si maelezo ya staili. Habaed, kwa teaser (§44 — uongoza kwa undani
 * utakao kusoma Product Details). */
skh.cardModeSignalLine = function cardModeSignalLine(data) {
    try {
        if (typeof window.skhModesCompute !== 'function') return '';
        const c = window.skhModesCompute(data);
        if (c.mode === 'auction') {
            const t = c.auction.ended ? skhTF('card_auction_ended', 'Mnada umefungwa') : skhTF('card_auction_live', 'Mnada live');
            return `<div class="skh-mode-line skh-mode-line--auction">${skh.cardIcon('trophy', 10)} ${skhTF('card_bid', 'Dau')}: TSh ${Number(c.auction.currentBid).toLocaleString()} · ${c.auction.totalBids.toLocaleString()} ${skhTF('card_bids', 'zabuni')} · ${t}</div>`;
        }
        if (c.mode === 'group_buy') {
            const s = (c.group.status === 'successful' ? '🎉 ' + skhTF('card_group_success', 'kundi limekamilika') : (c.group.status === 'failed' ? skhTF('card_group_failed', 'deal imekwisha') : skhTF('card_group_active', 'inavyuma')));
            return `<div class="skh-mode-line skh-mode-line--group">${skh.cardIcon('users', 10)} ${c.group.joined}/${c.group.target} ${skhTF('card_joined', 'wamejiunga')} · TSh ${c.group.price.toLocaleString()} · ${s}</div>`;
        }
        if (c.mode === 'price_drop') {
            const baseN = Number(data.price) || 0;
            const curN = c.drop.currentPrice;
            const pct = baseN > 0 ? Math.max(0, Math.round((1 - curN / baseN) * 100)) : 0;
            return `<div class="skh-mode-line skh-mode-line--drop">${skh.cardIcon('refresh', 10)} TSh ${baseN.toLocaleString()} → <b>TSh ${curN.toLocaleString()}</b>${pct > 0 ? ' · −' + pct + '%' : ''}</div>`;
        }
        if (c.mode === 'wholesale') {
            return `<div class="skh-mode-line skh-mode-line--wholesale">${skh.cardIcon('package', 10)} ${skhTF('card_wholesale_from', 'Jumla kuanzia')} TSh ${Number(c.wholesale.lowest).toLocaleString()}</div>`;
        }
    } catch (e) { /* kadi ibaki teaser — line ikipuuzwa kadi haipaswi kuvunja */ }
    return '';
};

// [Type badge] Huduma / Usafiri (bidhaa hazihitaji)
skh.cardTypeBadge = function cardTypeBadge(colName) {
    if (colName === 'services') return `<span class="skh-badge skh-badge--service">${skh.cardIcon('wrench', 10)} ${skhTF('nav_services', 'Huduma')}</span>`;
    if (colName === 'drivers') return `<span class="skh-badge skh-badge--transport">${skh.cardIcon('truck', 10)} ${skhTF('nav_transport', 'Usafiri')}</span>`;
    return '';
};

// [CategoryBadge] Badge ya kijani juu-kushoto mwa picha — anaisimia kategori (mf. Kilimo, IT & Tech, Taxi)
/* [OWNER CARD STYLE 2026-11-20] Kibandiko cha kategoria juu-kushoto mwa picha: JINA la kategoria
   (kamwe si code kama "CAT-09"). Uthibitisho unaonyeshwa kando na kibandiko "Imethibitishwa"
   (cardVerifiedPill) chini-kulia — ni wa kweli tu (listingTrust, kutoka server). */
skh.cardCategoryName = function cardCategoryName(data) {
    const raw = data && (data.category || data.subCategory || data.serviceCategory || '');
    if (!raw) return { short: '', full: '' };
    let full = String(raw);
    try { if (typeof skh.categoryLabel === 'function') full = skh.categoryLabel(raw) || full; } catch (e) {}
    if (/^CAT-\d+$/i.test(full)) full = String(data.subCategory || '');
    const short = full.split(/\s+(?:&|na|and)\s+|,|\//i)[0].trim() || full;
    return { short, full };
};
skh.cardCategoryBadge = function cardCategoryBadge(data, colName) {
    const n = skh.cardCategoryName(data);
    if (!n.short) return '';
    return '<span class="skh-badge skh-badge--category" title="' + skh.skhEscape(n.full) + '">' + skh.skhEscape(n.short) + '</span>';
};

// Aina ya gari iliyochapishwa na msafirishaji, si lebo ya kubuni.
skh.cardTransportBadge = function cardTransportBadge(data) {
    const kind = data && (data.vehicleType || data.vehicle || data.category || data.subCategory || '');
    if (!kind) return skh.cardTypeBadge('drivers');
    const verified = ''; // [OWNER CARD STYLE 2026-11-20] uthibitisho = cardVerifiedPill (chini-kulia)
    const mark = verified
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" width="10" height="10" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>'
        : '';
    const title = verified ? ' title="' + skh.skhEscape(skh.TRUST_LABELS[verified] || 'Imethibitishwa') + '"' : '';
    return '<span class="skh-badge skh-badge--transport"' + title + '>' + mark + skh.skhEscape(kind) + '</span>';
};

// [HeartIcon] Ikoni ya moya juu-kulia mwa picha — kuwega/ kuondoa like
skh.cardHeartIcon = function cardHeartIcon(data, colName) {
    if (!data || !data.id) return '';
    const id = skh.skhJsEsc(data.id);
    const collectionName = colName || data.collectionName || data._collection || 'products';
    // Register exact collection before the heart is used, avoiding the legacy products fallback.
    if (window.skhCardIndex) window.skhCardIndex[data.id] = {
        id: data.id, collectionName, title: data.title || data.name || '',
        image: data.image || data.photo || '', price: data.price || 0,
        userId: data.userId || data.sellerId || '', ownerName: data.ownerName || data.driverName || data.fullName || data.storeName || ''
    };
    const key = collectionName + '__' + data.id;
    const liked = !!((((window.skhEngagementState || {}).liked || {})[key]));
    const on = liked ? ' skh-eng-on' : '';
    return `<button type="button" data-card-like="${id}" class="skh-card-heart${on}" onclick="event.stopPropagation(); window.skhCardToggle(&quot;like&quot;,&quot;${id}&quot;,this)" title="Penda" aria-label="Penda" aria-pressed="${liked ? 'true' : 'false'}">${skh.cardIcon('heart', 14)}</button>`;
};

// ============================================================
// [CARD TEASER 2026-09] Kadi ya discovery ni TEASER safi (tazama
// reference): picha ndiyo shujaa, taarifa chache muhimu tu.
// Verifi/mode/njia/zimeisha huwekwa kama OVERLAY juu ya picha;
// mwili wa kadi unabaki: jina -> bei -> muuzaji  -> eneo.
// ============================================================

// [VerifiedPill] Kibandiko cha kijani chini-kushoto mwa picha — [R9] badge ya tangazo husika tu
skh.cardVerifiedPill = function cardVerifiedPill(data, colName) {
    const k = skh.listingTrust(data, colName);
    if (!k) return '';
    const short = 'Imethibitishwa'; // [OWNER CARD STYLE 2026-11-20] neno moja kwa kila aina; maelezo kamili kwenye title
    return '<span class="skh-verified-pill" title="' + skh.TRUST_LABELS[k] + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" width="10" height="10" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>' + short + '</span>';
};

// [OutPill] Bidhaa zikiwa zimeisha — kibandiko wazi juu ya picha
skh.cardOutPill = function cardOutPill(data, colName) {
    if (colName !== 'products') return '';
    if (skh.isSoldOut(data)) return '<span class="skh-out-pill">' + skhTF('card_out', 'Zimeisha') + '</span>';   // [PART 3] stock ''/null si "imeisha"
    return '';
};

// [RouteOverlay] Njia ya usafiri chini mwa picha (gradient)
skh.cardRouteOverlay = function cardRouteOverlay(data) {
    const from = data.pickupRegion || data.location || '';
    const to = data.destinationRegion || '';
    if (!from && !to) return '';
    return '<div class="skh-route-overlay"><span class="skh-ro-pin">' + skh.cardIcon('map', 11) + '</span>'
        + '<span class="skh-ro-name">' + skh.skhEscape(from || '?') + '</span>'
        + '<span class="skh-ro-arrow">' + skh.cardIcon('arrow-right', 12) + '</span>'
        + '<span class="skh-ro-name">' + skh.skhEscape(to || '?') + '</span></div>';
};

// [PriceHtml] Bei ya kijani, hierarchy ya wazi; "Kuanzia" kwa huduma/usafiri
skh.cardPriceHtml = function cardPriceHtml(data, colName) {
    const hasPrice = Number(data.price) > 0;
    const model = String(data.pricingModel || data.priceType || '').toLowerCase();
    if (colName === 'services' && model === 'quotation_required') return '<span class="price skh-price skh-price--muted">Kadirio linahitajika</span>';
    if (!hasPrice) return '<span class="price skh-price skh-price--muted">' + skhTF('card_negotiable', model === 'negotiable' ? 'Maelewano' : 'Bei haijaainishwa') + '</span>';
    const amount = 'TSh ' + Number(data.price).toLocaleString();
    if (colName === 'services') {
        if (model === 'range' && Number(data.minPrice) > 0 && Number(data.maxPrice) >= Number(data.minPrice)) return '<span class="price skh-price">TSh ' + Number(data.minPrice).toLocaleString() + '–' + Number(data.maxPrice).toLocaleString() + '</span>';
        const labels = { starting: skhTF('card_from', 'Kuanzia'), hourly: 'Kwa saa', per_job: 'Kwa kazi', per_day: 'Kwa siku', per_unit: 'Kwa kipimo', negotiable: 'Inajadiliwa' };
        return '<span class="price skh-price">' + (labels[model] ? '<span class="skh-price-prefix">' + labels[model] + ' </span>' : '') + '<span class="skh-amt">' + amount + '</span></span>';
    }
    if (colName === 'drivers') return '<span class="price skh-price"><span class="skh-price-prefix">' + skhTF('card_from', 'Kuanzia') + ' </span><span class="skh-amt">' + amount + '</span></span>';
    // [UI REFINEMENT 2026-11-03] Kipimo halisi (Kg/Lita/Kipande) chini ya bei.
    const unitRaw = (data && data.baseUnit ? String(data.baseUnit).trim() : '');
    const unitHtml = unitRaw ? '<small class="skh-unit">' + skhTF('card_per', 'kwa') + ' ' + skh.skhEscape(unitRaw) + '</small>' : '';
    // [PHASE 0 — 2026-11-08] Bei ya awali: ndani ya .skh-price ili mpangilio
    // wa .skh-body (jina -> bei) usibadilike; haionekani bila punguzo halisi.
    const wasHtml = skh.cardWasPrice(data);
    /* [PHASE 0] .skh-amt + .skh-unit + .skh-was: mpangilio wa grid kwenye
       css/70 — bei mstari wa kwanza, kipimo mstari wa pili, bei ya awali
       kulia. Hii inahakikisha kadi zote zina urefu sawa (hakuna bei
       inayovunjika mistari tofauti kati ya kadi). */
    return '<span class="price skh-price"><span class="skh-amt">' + amount + '</span>' + unitHtml + wasHtml + '</span>';
};

// [ImageOverlays] Mkusanyiko wa overlays za picha (bila Like/Save)
skh.cardImageOverlays = function cardImageOverlays(data, colName, extra) {
    let topLeft = skh.cardModeBadge(data) ? '<div class="skh-overlay-stack">' + skh.cardModeBadge(data) + '</div>' : '';
    let bottom = '';
    if (colName === 'drivers') {
        bottom = skh.cardRouteOverlay(data);
    } else {
        bottom = skh.cardVerifiedPill(data, colName);
    }
    const out = skh.cardOutPill(data, colName);
    return (extra || '') + topLeft + bottom + out;
};

// [ImageClass] Darasa la ziada la picha (mfano grayscale zikiisha)
skh.cardImageClass = function cardImageClass(data, colName) {
    if (colName === 'products' && skh.isSoldOut(data)) {   // [PART 3] greyscale = imeisha PEKEE
        return ' skh-img--out';
    }
    return '';
};

// Sifa za kufungua kadi (a11y + kitendo kilichopo cha openProduct)
skh.cardOpenAttrs = function cardOpenAttrs(id, colName, label) {
    const iid = skh.skhJsEsc(id);
    const icol = skh.skhJsEsc(colName);
    const iLabel = skh.skhEscape(label || '');
    return `role="link" tabindex="0" aria-label="${iLabel}" onclick="openProduct('${iid}', '${icol}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openProduct('${iid}', '${icol}');}"`;
};

// [SellerMini] Mstari MWEMBE wa muuzaji/mtoa/dereva: ikoni ya duka +
// jina + tiki (hufungua duka lililopo). Reference: kadi ni teaser, hivyo
// habari ya muuzaji inabana (bila avatar kubwa wala footer).
skh.cardSellerMini = function cardSellerMini(data, iconName, colName) {
    const name = data.ownerName || data.driverName || data.fullName || data.storeName || '';
    if (!name) return '';
    const uid = data.userId || data.sellerId || '';
    const onClick = uid ? `onclick="event.stopPropagation(); if(window.openSellerProfile){window.openSellerProfile('${skh.skhJsEsc(uid)}','${skh.skhJsEsc(name)}');}"` : '';
    const a11y = uid ? 'role="link" tabindex="0" title="' + skhTF('tt_view_shop', 'Tazama duka') + '"' : '';
    // [AUDIT 2026-09-16] Wafuasi wa muuzaji (data halisi ya DB tu — hatubandiki;
    // ikiwa muuzaji anao wafuasi, hesabu inasafirishwa kwenye doc ya bidhaa/
    // huduma/chombo (ownerFollowers) na itaonekana hapa moja kwa moja).
    // [§12-§13 R8 FOLLOWERS: NO FAKE NUMBERS] Product/docs hazina count iliyo-
    // hifadhiwa; hesabu inaHYDRATE KWENDA live (skhHydrateFollowerCounts).
    // Font hii ni slot tu — data halisi itapopatikana itaingia hapa.
    const fAttr = uid ? ` data-fowner="${skh.skhJsEsc(uid)}"` : '';
    const followersHtml = uid
        ? ` <small class="skh-followers" data-fowner-count="${skh.skhJsEsc(uid)}" title="${skhTF('tt_followers', 'Wafuasi wa muuzaji')}" style="opacity:0;"></small>` : '';
    return `<div class="skh-seller-mini"${fAttr} ${onClick} ${a11y}> <span class="skh-seller-ic">${skh.cardIcon(iconName || 'shop', 11)}</span> <span class="skh-seller-name">${skh.skhEscape(name)}</span>${skh.cardVerified(data, colName)}${followersHtml}
    </div>`;
};

/* [§12-§13 R8 HYDRATE FOLLOWERS] Baada ya feed/card kuonekana, vuta LIVE
 * hesabu za wafuasi kwa wamiliki wote wa kadi zinazoonekana (batch live).
 * Chanzo = users[].followers array (yenyewee inatumika kwenye follow followe
 * (28-buyer-engagement + openProduct follow-btn)), errors zikosekerewa (zero). */
skh.hydrateFollowerCounts = async function hydrateFollowerCounts(rootEl) {
    try {
        const root = rootEl || document.getElementById('mainFeed');
        if (!root || !skh.db) return;
        const slots = Array.from(root.querySelectorAll('[data-fowner-count]'));
        if (!slots.length) return;
        const uids = Array.from(new Set(slots.map(s => s.getAttribute('data-fowner-count')).filter(Boolean)));
        if (!uids.length) return;
        const counts = {};
        // Firestore 'in' query — aisha ya 10 - fallback ya kukijaduzima.
        const batches = [];
        for (let i = 0; i < uids.length; i += 10) batches.push(uids.slice(i, i + 10));
        await Promise.all(batches.map(async (batch) => {
            try {
                const q = skh.query(skh.collection(skh.db, 'userCards'), skh.where('uid', 'in', batch), skh.limit(10));
                const snap = await skh.getDocs(q);
                snap.forEach(function (d) {
                    const x = d.data() || {};
                    counts[x.uid] = Number(x.followersCount || x.followerCount || 0);
                });
            } catch (e) { /* batch flieptask — mashushe haitakuza */ }
        }));
        slots.forEach(function (s) {
            const uid = s.getAttribute('data-fowner-count');
            const c = counts[uid];
            if (typeof c !== 'number') return;   // haijapatikana — acha opacity:0
            if (c > 0) { s.textContent = '· ' + c.toLocaleString() + ' ' + skhTF('card_followers', 'wafuasi'); s.style.opacity = '1'; }
            else { s.textContent = '· 0 ' + skhTF('card_followers', 'wafuasi'); s.style.opacity = '0.55'; } // hakuna wafuasi: HASHA visible-lakini haughti — zero ni namba halisi
        });
    } catch (e) { /* kadi ionekane bila count — hassu */ }
};

// [PinLocation] Mstari wa eneo mwembamba (pini + jina)
skh.cardPinLocation = function cardPinLocation(data, colName) {
    let loc = data.location || data.region || '';
    if (!loc && colName === 'drivers') loc = data.pickupRegion || '';
    if (!loc) return '';
    return `<span class="skh-pinloc">${skh.cardIcon('map', 11)}<span>${skh.skhEscape(loc)}</span></span>`;
};

skh.marketRankingVersion = (typeof MARKET_RANKING_VERSION !== 'undefined') ? MARKET_RANKING_VERSION : 'card-test';
skh.boostEligibility = (typeof boostEligibility === 'function') ? boostEligibility : function (data) { return { eligible: !!(data && data._boostEligible) }; };
skh.activeBoostBadge = function activeBoostBadge(data) {
    const active = data && (data._boostEligible === true || skh.boostEligibility(data).eligible);
    return active ? '<div class="boost-badge" aria-label="Tangazo lililoboostiwa">Boosted</div>' : '';
};

// [ProductPostCard] TEASER: picha -> jina -> bei -> duka  -> eneo.
// Taarifa kamili (stock, ulinzi, maoni) zipo kwenye ukurasa wa bidhaa.
// [STOCK CHIP 2026-11-03] Hali halisi ya stock kwa kadi (data.stock pekee).
/* [PART 3 2026-11-24] UKWELI WA STOCK — chanzo KIMOJA cha kusoma stock ya bidhaa.
 * Kasoro iliyokuwa imeenea: `Number(data.stock)` inarudisha 0 kwa `''` na `null`, hivyo
 * bidhaa ambayo muuzaji hakuweka stock (form ikiachwa tupu) ilionyeshwa "Zimeisha" na
 * picha ikawa greyscale. Hapa tunatofautisha "haijulikani" (null) na "imeisha" (0).
 * `cardStockChip` ilikuwa sahihi tayari; helpers hizi zinaunganisha sehemu zilizobaki. */
skh.stockNumber = function stockNumber(data) {
    const raw = (data && typeof data === 'object') ? data.stock : data;
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'boolean') return null;
    let v = raw;
    if (typeof v === 'string') { v = v.trim().replace(/,/g, ''); if (v === '') return null; }
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
};
skh.stockOutStatus = function stockOutStatus(data) {
    if (!data || typeof data !== 'object') return false;
    const a = String(data.availabilityStatus || data.availability || data.stockStatus || '').toLowerCase();
    return a === 'out_of_stock' || a === 'out-of-stock' || a === 'outofstock' || a === 'out';
};
/* Bidhaa imeisha? stock halisi kwanza; bila stock, tu ikiwa data inasema wazi imeisha. */
skh.isSoldOut = function isSoldOut(data) {
    const n = skh.stockNumber(data);
    if (n !== null) return n <= 0;
    return skh.stockOutStatus(data);
};

/* [PHASE 0 — 2026-11-08] Hali ya upatikanaji: lebo TATU pekee kama
   ilivyoainishwa (Inapatikana / Stock ndogo / Imeisha). Namba hazibuniwi:
   lebo hutolewa kutoka `stock` halisi; `stock` isipokuwepo hakuna lebo. */
skh.cardStockChip = function cardStockChip(data) {
    const stock = skh.stockNumber(data);   // [PART 3] chanzo kimoja
    if (stock === null) return '';
    if (stock <= 0) return '<span class="skh-stock-chip skh-stock-chip--out">' + skhTF('card_out', 'Zimeisha') + '</span>';
    if (stock <= 5) return '<span class="skh-stock-chip skh-stock-chip--low">' + skhTF('card_stock_low', 'Stock ndogo') + '</span>';
    return '<span class="skh-stock-chip skh-stock-chip--in">' + skhTF('card_in_stock', 'Inapatikana') + '</span>';
};

/* [PHASE 0 — 2026-11-08] BEI YA AWALI — inaonyeshwa PEKEE ikiwa ni HALISI.
   Vyanzo vilivyopo kwenye data (mpangilio ule ule wa 123-home-layout.js):
   originalPrice | oldPrice | compareAtPrice. Ikiwa hakuna, au si kubwa
   kuliko bei ya sasa, HAKUNA kitu kinachoonyeshwa (hakuna punguzo la kubuni). */
skh.cardWasPrice = function cardWasPrice(data) {
    const price = Number(data && data.price);
    if (!Number.isFinite(price) || price <= 0) return '';
    const was = Number((data && (data.originalPrice || data.oldPrice || data.compareAtPrice)) || 0);
    if (!Number.isFinite(was) || was <= price) return '';
    const pct = Math.round(((was - price) / was) * 100);
    const chip = (pct >= 1 && pct <= 99)
        ? '<span class="skh-off" title="' + skhTF('card_off_title', 'Punguzo la bei') + '">-' + pct + '%</span>' : '';
    return '<span class="skh-was"><del>TSh ' + was.toLocaleString() + '</del>' + chip + '</span>';
};

/* [PHASE 0 — 2026-11-08] MSTARI WA MUUZAJI kwa kadi ya bidhaa: jina fupi
   (mstari mmoja) + tiki YA HALISI pekee (skh.cardVerified inasoma
   products.trust.product_inspection iliyotolewa na server). */
skh.cardSellerLine = function cardSellerLine(data, colName) {
    const name = data.ownerName || data.storeName || data.sellerName || data.fullName || '';
    if (!name) return '';
    const uid = data.userId || data.sellerId || '';
    const inner = '<span class="skh-cs-name">' + skh.skhEscape(name) + '</span>' + skh.cardVerified(data, colName || 'products');
    if (!uid) return '<span class="skh-card-seller">' + inner + '</span>';
    return '<span class="skh-card-seller" role="link" tabindex="0" title="' + skhTF('tt_view_shop', 'Tazama duka') + '"'
        + ' onclick="event.stopPropagation(); if(window.openSellerProfile){window.openSellerProfile(\''
        + skh.skhJsEsc(uid) + '\',\'' + skh.skhJsEsc(name) + '\');}"'
        + ' onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();event.stopPropagation();if(window.openSellerProfile){window.openSellerProfile(\''
        + skh.skhJsEsc(uid) + '\',\'' + skh.skhJsEsc(name) + '\');}}">' + inner + '</span>';
};

/* ==================================================================
   [PHASE 0 — 2026-11-08] VITENDO VYA KADI YA BIDHAA
   ------------------------------------------------------------------
   Vitufe vitatu vinavyoita HANDLERS ZILIZOPO — hakuna biashara mpya:
     Weka Oda   -> addToCart(false)        [js/app/07-product.js]
     Patana Bei -> skhPsNegotiate('product')[js/app/39-product-showcase.js]
     Chat       -> openChatWithUser(uid)    [js/app/34-chat-core.js]
   Kikwazo halisi: addToCart() na skhPsNegotiate() zinahitaji Product
   Details iliyofunguliwa (skh.currentOpenProduct, #pmQty, variants).
   Hivyo kitufe (1) hufungua bidhaa kwa openProduct() iliyopo, (2)
   husubiri muktadha ukomaa kwa kikomo cha muda, (3) huwasilisha ombi.
   Ikiwa muktadha haukomaa, mtumiaji anabaki kwenye ukurasa wa bidhaa —
   hakuna kosa, hakuna kitufe kinachodai kimefanya kazi.
   Uhakiki wa bei/stock/variants/uthibitishaji unabaki ndani ya
   addToCart() na skhPsNegotiate() — UI haigusi sheria zozote.
   ================================================================== */
skh.whenProductReady = function whenProductReady(id, cb) {
    let tries = 0;
    const max = 50;                      // ~6s (Firestore cache kawaida < 1s)
    const tick = function () {
        const p = skh.currentOpenProduct;
        if (p && String(p.id) === String(id)) { cb(true); return; }
        if (++tries >= max) { cb(false); return; }
        setTimeout(tick, 120);
    };
    setTimeout(tick, 80);
};

skh.cardAction = function cardAction(kind, id, col, uid, name) {
    const colName = col || 'products';
    try {
        // Share: nakili kiungo cha umma — haijataki maelezo ya bidhaa.
        if (kind === 'share') {
            if (typeof window.skhShareCard === 'function') window.skhShareCard(id, colName);
            return;
        }
        // Chat haihitaji Product Details — handler ipo tayari popote.
        if (kind === 'chat') {
            if (uid && typeof window.openChatWithUser === 'function') { window.openChatWithUser(uid, name || ''); return; }
            if (typeof window.openProduct === 'function') window.openProduct(id, colName);
            return;
        }
        // Weka Oda / Patana Bei: fungua bidhaa kwanza (route iliyopo)…
        if (typeof window.openProduct === 'function') window.openProduct(id, colName);
        skh.whenProductReady(id, function (ready) {
            if (!ready) return;             // mtumiaji abaki kwenye bidhaa
            try {
                if (kind === 'order' && typeof window.addToCart === 'function') { window.addToCart(false); return; }
                if (kind === 'nego' && typeof window.skhPsNegotiate === 'function') { window.skhPsNegotiate('product'); return; }
            } catch (e) { console.warn('[skhCardAction]', e && e.message); }
        });
    } catch (e) { console.warn('[skhCardAction]', e && e.message); }
};
window.skhCardAction = skh.cardAction;

/* [SOKOHURU CARD #1 2026-11] Share ya kadi: nakili kiungo cha umma cha kila entity.
   Kama skhShareProduct, lakini kwa id ya kadi (haihitaji currentOpenProduct).
   type: 'products' | 'services' | 'drivers' | 'posts' (default 'products') */
skh.shareCard = function shareCard(id, type) {
    if (!id) return;
    const t = String(type || 'products').toLowerCase();
    const link = (typeof window.skhEntityPublicUrl === 'function')
        ? window.skhEntityPublicUrl(id, t)
        : (window.location.origin + window.location.pathname + '/' + (t === 'services' ? 's' : t === 'drivers' ? 'd' : t === 'posts' ? 'post' : 'p') + '/' + encodeURIComponent(id));
    const done = function () {
        if (typeof window.sokohaiToast === 'function') window.sokohaiToast('Kiungo kimenakiliwa', 'success');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).then(done, function () { window.prompt('Nakili kiungo:', link); });
    } else { window.prompt('Nakili kiungo:', link); }
};
window.skhShareCard = skh.shareCard;

skh.cardActions = function cardActions(data, colName) {
    const id = skh.skhJsEsc(data.id);
    const uid = String(data.userId || data.sellerId || '');
    const name = String(data.ownerName || data.storeName || data.sellerName || '');
    const soldOut = skh.isSoldOut(data);   // [PART 3] [DETAIL PARITY] kama Product Details
    const idArg = "'" + id + "'";
    const colArg = "'" + skh.skhJsEsc(colName || 'products') + "'";
    const uidArg = uid ? "'" + skh.skhJsEsc(uid) + "'" : 'null';
    const nameArg = name ? "'" + skh.skhJsEsc(name) + "'" : 'null';
    const mk = function (kind, cls, iconName, labelKey, labelFb) {
        const label = skhTF(labelKey, labelFb);
        const off = soldOut && kind !== 'chat';
        // [CART-ICON 2026-11] kitufe cha kuweka kikapuni ni ICON TU (cart+plus),
        // bila maneno — title/aria-label zinabaki kwa accessibility.
        const iconOnly = (kind === 'order');
        const icn = iconOnly ? 'cart_plus' : iconName;
        return '<button type="button" class="skh-act ' + cls + (off ? ' is-off' : '') + (iconOnly ? ' skh-act--icon' : '') + '"'
            + ' onclick="event.stopPropagation(); window.skhCardAction(\'' + kind + '\',' + idArg + ',' + colArg + ',' + uidArg + ',' + nameArg + ')"'
            + (off ? ' disabled aria-disabled="true"' : '')
            + ' title="' + label + '" aria-label="' + label + '">'
            + '<span class="skh-act-ic" aria-hidden="true">' + skh.cardIcon(icn, iconOnly ? 16 : 13) + '</span>'
            + (iconOnly ? '' : '<span class="skh-act-lbl">' + label + '</span>') + '</button>';
    };
    const chat = uid ? mk('chat', 'skh-act--chat', 'chat', 'card_action_chat', 'Chat') : '';
    return '<div class="skh-card-actions" role="group" aria-label="' + skhTF('card_actions_label', 'Vitendo vya bidhaa') + '">'
        // Kadi yenyewe ni kiungo cha maelezo; oda huanzishwa kutoka Product Details.
        // Hii huzuia kikapu kuonekana kama kitufe kwenye uso wa kadi.
        + mk('nego', 'skh-act--nego', 'scales', 'card_action_nego', 'Patana Bei')
        + chat
        + mk('share', 'skh-act--share', 'share', 'card_action_share', 'Shiriki')
        + '</div>';
};

/* [PHASE 0 — 2026-11-08] Beji ya punguzo juu ya PICHA (-16%).
   Inaonekana PEKEE ikiwa `originalPrice`/`oldPrice`/`compareAtPrice` ni
   kubwa kuliko `price` — hakuna punguzo la kubuni. */
skh.cardDiscountBadge = function cardDiscountBadge(data) {
    const price = Number(data && data.price);
    const was = Number((data && (data.originalPrice || data.oldPrice || data.compareAtPrice)) || 0);
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(was) || was <= price) return '';
    const pct = Math.round(((was - price) / was) * 100);
    if (pct < 1 || pct > 99) return '';
    return '<span class="skh-disc-badge" title="' + skhTF('card_off_title', 'Punguzo la bei') + '">-' + pct + '%</span>';
};

// [OPEN CHEVRON 2026-11-03] Affordance ndogo: kadi inafunguka
skh.cardOpenChevron = function cardOpenChevron() {
    return '<span class="skh-open-chevron" aria-hidden="true"><span>' + skhTF('card_open', 'Fungua') + '</span>'
        + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" width="11" height="11"><path d="m9 18 6-6-6-6"/></svg></span>';
};

skh.ProductPostCard = function ProductPostCard(data, colName) {
    // [CARD POLICY 2026-09] Like/Save havionekani mbele ya kadi — vipo
    // ndani ya ukurasa wa maelezo (detail) tu.
    // [PHASE 0 — 2026-11-08 · PRODUCT CARD VISUAL REFINEMENT]
    // Muundo: PICHA (1:1, haikatwi) -> jina -> bei (+ unit, + bei ya awali
    // ikiwa ni halisi) -> muuzaji (+ tiki halisi) | tathmini halisi ->
    // stock · eneo -> vitendo vitatu (Weka Oda · Patana Bei · Chat).
    // Kila kipengele kinasoma data HALISI pekee; hakuna beji/bei ya kubuni.
    const overlays = [
        skh.activeBoostBadge(data),
        skh.cardModeBadge(data),
        skh.cardDiscountBadge(data),
        skh.cardCategoryBadge(data),
        skh.cardVerifiedPill(data, 'products'),
        skh.cardOutPill(data, 'products'),
        skh.cardHeartIcon(data, 'products') // [2026-11-20] was `col` (undefined here -> ReferenceError)
    ].join('');
    // [PHASE 0] "Imeisha" inaonyeshwa MARA MOJA tu — pill juu ya picha
    // (cardOutPill). Chip ya meta haijirudii; nafasi yake inabaki kwa eneo.
    const isSoldOut = skh.isSoldOut(data);   // [PART 3]
    const stockChip = isSoldOut ? '' : skh.cardStockChip(data);
    // [R16 D7 — uamuzi wa mmiliki] Jina la muuzaji / tathmini HAVIONEKANI mbele ya kadi ya bidhaa
    // (sawa na SokoHuruCard #1). Taarifa za muuzaji ziko kwenye ukurasa wa bidhaa (openProduct).
    const cardRating = skh.cardRatingCompact(data); // [OWNER CARD STYLE 2026-11-20] tathmini halisi tu, kulia mwa bei
    const foot = '';
    // DOM: jina -> bei -> rating (right-aligned) -> meta -> vitendo.
    // (Contract tools/test_commerce_cards.mjs inalinda mpangilio huu.)
    return `<div class="feed-card-box skh-card skh-card--product" ${skh.cardOpenAttrs(data.id, 'products', data.title)}>
        ${skh.cardImage(data, overlays, skh.cardImageClass(data, 'products'))}
        <div class="feed-info-box skh-body"> <h3 class="skh-title">${skh.skhEscape(((window.skhLocField ? window.skhLocField(data, 'title') : null) || data.title || data.name) || skhTF('card_product_def', 'Bidhaa'))}</h3>
            ${skh.cardPriceHtml(data, 'products')}
            ${cardRating}
            ${foot}
            <div class="skh-meta-row">${stockChip}${skh.cardPinLocation(data, 'products')}${skh.cardOpenChevron()}</div>
            ${skh.cardActions(data, 'products')}
        </div> </div>`;
};

/* [SOKOHURU REDESIGN 2026-11 — CARD #1, imeidhinishwa na mmiliki]
   Portrait 80/20: PICHA (contain, 80%) -> r1 jina+bei -> r2 unit/spec·condition·stock.
   Hakuna mstari wa muuzaji, hakuna icons mbele ya kadi.
   [2026-11-10 mmiliki: like/save/share KISHA cart pia zimeondolewa mbele —
   zinachafua muonekano; details muhimu pekee. Vitendo vyote (oda/like/save/share)
   vinabaki kwenye ukurasa wa taarifa za bidhaa (kubofya kadi).
   Data HALISI pekee; isiyopatikana haionyeshwi (haibuniwi).
   Handler: openProduct (kadi nzima). */
skh.SokoHuruCard = function SokoHuruCard(data, colName) {
    /* [OWNER CARD STYLE 2026-11-20 — mfano wa mmiliki, kwa post ZOTE (bidhaa/huduma/usafiri)]
       PICHA: kategoria (juu-kushoto) · ♡ (juu-kulia) · Imethibitishwa (chini-kulia, kweli tu)
              · Zimeisha (chini-kushoto, bidhaa zilizoisha tu).
       MAELEZO: jina (mstari 1) -> bei kushoto | ⭐ tathmini kulia (halisi tu).
       Kipimo/hali/stock/eneo/muuzaji HAVIONEKANI mbele ya kadi — viko ndani ya ukurasa wa tangazo. */
    const col = colName || 'products';
    const overlays = [
        skh.activeBoostBadge(data),
        skh.cardModeBadge(data),
        skh.cardDiscountBadge(data),
        skh.cardCategoryBadge(data, col),
        skh.cardHeartIcon(data, col),
        skh.cardVerifiedPill(data, col),
        skh.cardOutPill(data, col)
    ].join('');
    const name = skh.skhEscape(((window.skhLocField ? window.skhLocField(data, 'title') : null) || data.title || data.name) || skhTF('card_product_def', 'Bidhaa'));
    // kipimo (kwa Kg/Lita) hakionekani mbele ya kadi — kiko ndani ya ukurasa wa bidhaa
    const price = skh.cardPriceHtml(data, col).replace(/<small class="skh-unit">[\s\S]*?<\/small>/, '');
    const rating = skh.cardRatingCompact(data);
    return `<div class="skh-huru skh-oc" ${skh.cardOpenAttrs(data.id, col, data.title)}>
        ${skh.cardImage(data, overlays, ' skh-huru-ph skh-oc-img' + skh.cardImageClass(data, col))}
        <div class="skh-huru-body skh-oc-body">
            <div class="skh-huru-r1"><h3 class="skh-huru-name skh-oc-title">${name}</h3></div>
            <div class="skh-huru-price-row skh-oc-row"><span class="skh-huru-price skh-oc-price">${price}</span>${rating}</div>
        </div></div>`;
};

// [HOME SKY 2026-11-21] Safu ya kijani ya taarifa ndani ya kadi (muonekano tu; data iliyopo pekee).
//   Huduma:  [📍 eneo] ━━━ [aina ya huduma: ana kwa ana / mtandaoni]   (sehemu isiyo na data inaachwa)
//   Usafiri: [● kutoka] ━━ 🚗 ━━ [kwenda ●]; bila njia maalum -> eneo la huduma.
const SKH_PIN_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.6A2.6 2.6 0 1 1 12 6.4a2.6 2.6 0 0 1 0 5.2z"/></svg>';
/* [PART 4 2026-11-24] MODE YA HUDUMA — chanzo KIMOJA.
 * Kasoro: fomu halisi ya kuchapisha huduma (19-roles.js submitSokohaiService) huhifadhi
 * `groupType` (physical/online/food/rental), lakini kadi na ukurasa wa huduma zilisoma
 * `section` pekee — hivyo huduma mpya zilikuwa hazionyeshi "Mtandaoni"/"Ana kwa ana".
 * Data ya zamani (`section`) inaendelea kutumika kwanza; hatubuni mode isiyojulikana. */
skh.serviceMode = function serviceMode(data) {
    if (!data) return '';
    var raw = String(data.section || data.groupType || '').toLowerCase().trim();
    if (raw === 'online') return 'online';
    if (raw === 'physical') return 'physical';
    if (data.online === true) return 'online';
    return '';
};

/* [PART 4 2026-11-24] HUDUMA INAWEZA KUONEKANA SOKONI?
 * Kanuni MOJA kwa huduma. `productEligible` haitumiki hapa kwa makusudi: inahitaji
 * `saleMode`/`channels` za bidhaa na ingefuta huduma ZOTE. Kanuni hii inakataa tu hati
 * zilizoondolewa/ zilizosimamishwa; hati za zamani zisizo na `status` zinaendelea kuonekana. */
skh.serviceEligible = function serviceEligible(data) {
    if (!data) return false;
    if (data.deleted === true || data.archived === true || data.adminHidden === true) return false;
    if (data.deletedAt || data.suspendedAt || data.archivedAt) return false;
    const st = String(data.publicationStatus || data.status || data.listingStatus || '').toLowerCase();
    if (['deleted', 'archived', 'suspended', 'blocked', 'rejected', 'removed', 'inactive', 'draft'].indexOf(st) !== -1) return false;
    return true;
};

skh.cardServiceInfoRow = function cardServiceInfoRow(data) {
    if (!data) return '';
    const loc = String(data.location || data.region || data.serviceArea || '').trim();
    const sec = String(data.section || '').toLowerCase();
    const m = typeof skh.serviceMode === 'function' ? skh.serviceMode(data) : sec;
    const mode = m === 'online' ? ['globe', skhTF('card_mode_online', 'Mtandaoni')] : (m === 'physical' ? ['home', skhTF('card_mode_physical', 'Ana kwa ana')] : null);
    if (!loc && !mode) return '';
    const a = loc ? '<span class="skh-oc-info-a" title="' + skh.skhEscape(loc) + '">' + SKH_PIN_SVG + '<b>' + skh.skhEscape(loc) + '</b></span>' : '';
    const b = mode ? '<span class="skh-oc-info-b">' + skh.cardIcon(mode[0], 13) + '<b>' + mode[1] + '</b></span>' : '';
    return '<div class="skh-oc-info skh-oc-info--svc">' + a + (a && b ? '<i class="skh-oc-info-line" aria-hidden="true"></i>' : '') + b + '</div>';
};
skh.cardRouteRow = function cardRouteRow(data) {
    if (!data) return '';
    const from = String(data.pickupRegion || data.location || data.region || '').trim();
    const to = String(data.destinationRegion || '').trim();
    if (from && to) {
        return '<div class="skh-oc-info skh-oc-info--route" title="' + skh.skhEscape(from + ' → ' + to) + '">'
            + '<span class="skh-oc-info-a"><i class="skh-oc-dot" aria-hidden="true"></i><b>' + skh.skhEscape(from) + '</b></span>'
            + '<i class="skh-oc-info-line" aria-hidden="true"></i><span class="skh-oc-info-car" aria-label="' + skhTF('card_route_to', 'hadi') + '">' + skh.cardIcon('car', 14) + '</span><i class="skh-oc-info-line" aria-hidden="true"></i>'
            + '<span class="skh-oc-info-b"><b>' + skh.skhEscape(to) + '</b><i class="skh-oc-dot" aria-hidden="true"></i></span></div>';
    }
    if (from) return '<div class="skh-oc-info skh-oc-info--route"><span class="skh-oc-info-a">' + SKH_PIN_SVG + '<b>' + skh.skhEscape(from) + '</b></span></div>';
    return '';
};

// [ServicePostCard] Mtindo mmoja na bidhaa: picha (kategoria/♡/Imethibitishwa) -> jina -> bei | ⭐.
skh.ServicePostCard = function ServicePostCard(data, colName) {
    const tag = skh.cardCategoryBadge(data, 'services') || skh.cardTypeBadge('services');
    const overlays = [
        skh.activeBoostBadge(data),
        skh.cardModeBadge(data),
        tag,
        skh.cardHeartIcon(data, 'services'),
        skh.cardVerifiedPill(data, 'services')
    ].join('');
    const title = ((window.skhLocField ? window.skhLocField(data, 'title') : null) || data.title) || skhTF('card_service_def', 'Huduma');
    const rating = skh.cardRatingCompact(data);
    return `<div class="feed-card-box skh-card skh-card--service skh-oc" ${skh.cardOpenAttrs(data.id, 'services', title)}>
        ${skh.cardImage(data, overlays, ' skh-oc-img')}
        <div class="feed-info-box skh-body skh-market-card-body skh-oc-body">
            <h3 class="skh-title skh-oc-title">${skh.skhEscape(title)}</h3>
            ${skh.cardServiceInfoRow(data)}
            <div class="skh-market-price-rating skh-oc-row"><span class="skh-market-card-price skh-oc-price">${skh.cardPriceHtml(data, 'services')}</span>${rating}</div>
        </div>
    </div>`;
};

// [TransportPostCard] Mtindo mmoja: aina ya chombo (juu-kushoto) · ♡ · Imethibitishwa -> jina/njia -> bei | ⭐.
skh.TransportPostCard = function TransportPostCard(data, colName) {
    const overlays = [
        skh.activeBoostBadge(data),
        skh.cardModeBadge(data),
        skh.cardTransportBadge(data),
        skh.cardHeartIcon(data, 'drivers'),
        skh.cardVerifiedPill(data, 'drivers')
    ].join('');
    const routeFrom = data.pickupRegion || data.location || data.region || '';
    const routeTo = data.destinationRegion || '';
    const routeText = [routeFrom, routeTo].filter(Boolean).join(' → ');
    const title = ((window.skhLocField ? window.skhLocField(data, 'title') : null) || data.title || routeText) || skhTF('card_transport_def', 'Usafiri');
    const rating = skh.cardRatingCompact(data);
    return `<div class="feed-card-box skh-card skh-card--transport skh-oc" ${skh.cardOpenAttrs(data.id, 'drivers', title)}>
        ${skh.cardImage(data, overlays, ' skh-oc-img')}
        <div class="feed-info-box skh-body skh-market-card-body skh-oc-body">
            <h3 class="skh-title skh-oc-title">${skh.skhEscape(title)}</h3>
            ${skh.cardRouteRow(data)}
            <div class="skh-market-price-rating skh-oc-row"><span class="skh-market-card-price skh-oc-price">${skh.cardPriceHtml(data, 'drivers')}</span>${rating}</div>
        </div>
    </div>`;
};

// [CommercePostCard] Kichaguzi cha aina ya kadi
skh.CommercePostCard = function CommercePostCard(data, colName) {
    if (colName === 'services') return skh.ServicePostCard(data, colName);
    if (colName === 'drivers') return skh.TransportPostCard(data, colName);
    // [SOKOHURU REDESIGN 2026-11] kadi za bidhaa ni CARD #1 (80/20).
    // ProductPostCard ya zamani inabaki (haitumiki tena sokoni).
    return skh.SokoHuruCard(data, colName);
};

skh.renderMarketplaceSections = function renderMarketplaceSections(items) {
    const context = {
        userLat: skh.userLat,
        userLon: skh.userLon,
        region: skh.filterRegion || (skh.currentUserData && skh.currentUserData.region) || '',
        query: skh.searchQuery || '',
        category: skh.activeCategory || '',
        searchTerms: skh._marketSearchTerms || [],
        limit: 8
    };
    const sections = buildMarketplaceSections(items || [], context);
    skh.marketplaceSections = sections;
    const targets = [
        ['slider1', sections.trending, 'Hakuna mwenendo halisi wa hivi karibuni bado.'],
        ['slider2', sections.nearby, 'Ruhusu eneo au ongeza eneo kwenye matangazo ili kuona yaliyo karibu.'],
        ['slider3', sections.searched, 'Hakuna takwimu za utafutaji za kipindi hiki bado.'],
        ['slider4', sections.boosted, 'Hakuna tangazo lenye boost hai na linalostahili sasa.']
    ];
    const render = function (arr, empty) {
        if (!arr || !arr.length) return '<div class="skh-market-empty"><span>' + skh.cardIcon('search', 18) + '</span><small>' + skh.skhEscape(empty) + '</small></div>';
        return arr.map(function (data) {
            const col = data.collectionName || 'products';
            return '<div class="skh-market-slide-card">' + skh.CommercePostCard(data, col)
                + (Number.isFinite(data.computedDistance) ? '<small class="skh-market-distance">' + skh.cardIcon('map', 11) + ' ' + data.computedDistance.toFixed(1) + ' km</small>' : '')
                + '</div>';
        }).join('');
    };
    // [2026-11-01] Empty rails no longer render as three grey "Hakuna…" boxes that
    // make the home page look unfinished. Each rail now keeps its empty-state
    // markup (so tests/helpers can still read it) but its SECTION is collapsed
    // until it has at least one item.
    targets.forEach(function (entry) {
        const host = document.getElementById(entry[0]);
        if (!host) return;
        host.innerHTML = render(entry[1], entry[2]);
        const section = host.closest('section');
        if (section) section.hidden = !(entry[1] && entry[1].length);
    });
    // If every rail is empty, show one calm explanation instead of nothing.
    const railsHost = targets.map(function (t) { return document.getElementById(t[0]); }).filter(Boolean)
        .map(function (h) { return h.closest('section'); }).filter(Boolean);
    let allEmptyNote = document.getElementById('skhRailsAllEmpty');
    if (railsHost.length && railsHost.every(function (s) { return s.hidden; })) {
        if (!allEmptyNote) {
            allEmptyNote = document.createElement('div');
            allEmptyNote.id = 'skhRailsAllEmpty';
            allEmptyNote.className = 'skh-state';
            const first = railsHost[0];
            if (first && first.parentNode) first.parentNode.insertBefore(allEmptyNote, first);
        }
        // [REMEDIATION R5] wording follows the open section; block layout (no "hapaBidhaa").
        const _svc = skh.currentFeedCollection === 'services', _tr = skh.currentFeedCollection === 'drivers';
        const _what = _svc ? 'huduma' : (_tr ? 'huduma za usafiri' : 'bidhaa');
        const _who = _svc ? 'Huduma mpya zitaonekana mara tu watoa huduma watakapozichapisha.'
            : (_tr ? 'Matangazo ya usafiri yataonekana mara tu wasafirishaji watakapoyachapisha.' : 'Bidhaa mpya zitaonekana mara tu wauzaji watakapozichapisha.');
        allEmptyNote.innerHTML = (items && items.length)
            ? '<b style="display:block">Hakuna matokeo kwenye safu hizi kwa sasa.</b><span style="display:block">Angalia matangazo kwenye soko hapa chini.</span>'
            : '<b style="display:block">Bado hakuna ' + _what + ' za kuonyesha hapa.</b> <span style="display:block">' + _who + '</span>';
        allEmptyNote.hidden = false;
    } else if (allEmptyNote) {
        allEmptyNote.hidden = true;
    }
    return sections;
};

// Continuous shortest-lane placement on the existing feed and its existing cards.
// DOM order is never changed, so links, keyboard order, ads and lazy loading keep
// their original handlers. Images without known dimensions reserve a temporary
// square until their intrinsic dimensions arrive; the image itself is never cropped.
skh.setupAdaptiveFeed = function setupAdaptiveFeed(feed) {
    if (!feed || typeof ResizeObserver === 'undefined' || typeof MutationObserver === 'undefined') return;
    if (feed.__skhAdaptiveRefresh) { feed.__skhAdaptiveRefresh(); return; }
    const tracked = new Set();
    let pending = false;
    const resize = new ResizeObserver(schedule);
    function setVar(el, key, value) {
        if (el.style.getPropertyValue(key) !== value) el.style.setProperty(key, value);
    }
    function isFullWidth(child) {
        return child.matches('.skh-empty, .skh-route-cta, .skh-lazy, [data-skh-lazy]') ||
            /1\s*\/\s*-1/.test(child.style.gridColumn || '');
    }
    function imageState(img) {
        if (!img || img.tagName !== 'IMG') return;
        // No hard-coded dimensions once the browser knows the real ratio.
        img.classList.toggle('skh-waterfall-image-pending', !!img.getAttribute('src') && !img.complete);
    }
    function layout() {
        pending = false;
        const width = feed.clientWidth;
        if (!width) return; // hidden tab: retry when its observed size changes
        const style = getComputedStyle(feed);
        const gap = parseFloat(style.columnGap) || 0;
        const vGap = parseFloat(style.rowGap) || 0;
        const screen = window.innerWidth;
        const columns = screen <= 600 ? (width < 240 ? 1 : 2) :
            Math.max(1, Math.floor((width + gap) / ((screen < 1100 ? 196 : 244) + gap)));
        const laneWidth = (width - gap * (columns - 1)) / columns;
        const children = Array.from(feed.children);
        // Width is set before measurement; cached/loaded images then establish
        // the card's real natural height. Full-width banners separate sections.
        children.forEach(function (child) {
            setVar(child, '--wf-width', (isFullWidth(child) ? width : laneWidth) + 'px');
        });
        // Read all heights together before writing positions (avoid one forced
        // layout per item); hidden ad cells do not consume a lane or a gap.
        const measurements = children.map(function (child) {
            return { child: child, height: getComputedStyle(child).display === 'none' ? 0 : child.offsetHeight };
        });
        const lanes = Array(columns).fill(0);
        const rtl = style.direction === 'rtl';
        measurements.forEach(function (item) {
            const child = item.child, height = item.height;
            if (!height) return;
            let x = 0, y = 0;
            if (isFullWidth(child)) {
                y = Math.max.apply(null, lanes);
                lanes.fill(y + height + vGap);
            } else {
                let lane = 0;
                for (let i = 1; i < columns; i++) if (lanes[i] < lanes[lane]) lane = i;
                y = lanes[lane];
                x = (rtl ? columns - 1 - lane : lane) * (laneWidth + gap);
                lanes[lane] = y + height + vGap;
            }
            setVar(child, '--wf-x', x + 'px');
            setVar(child, '--wf-y', y + 'px');
        });
        setVar(feed, '--wf-height', Math.max(0, Math.max.apply(null, lanes) - vGap) + 'px');
    }
    function schedule() {
        if (!pending) { pending = true; requestAnimationFrame(layout); }
    }
    function refresh() {
        const children = new Set(Array.from(feed.children));
        tracked.forEach(function (child) {
            if (!children.has(child)) { resize.unobserve(child); tracked.delete(child); }
        });
        children.forEach(function (child) {
            if (!tracked.has(child)) { tracked.add(child); resize.observe(child); }
            child.querySelectorAll('img').forEach(imageState);
        });
        // Position synchronously before the lazy-feed observer can see its
        // sentinel at the origin after the existing renderer replaces children.
        layout();
    }
    feed.addEventListener('load', function (event) { imageState(event.target); schedule(); }, true);
    feed.addEventListener('error', function (event) { imageState(event.target); schedule(); }, true);
    feed.classList.add('skh-waterfall');
    resize.observe(feed);
    new MutationObserver(function (records) {
        if (records.some(function (record) { return record.type === 'childList' && record.target === feed; })) refresh();
        records.forEach(function (record) { if (record.type === 'attributes') imageState(record.target); });
        schedule();
    }).observe(feed, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
    feed.__skhAdaptiveRefresh = refresh;
    refresh();
};

skh.renderFeedUI = function renderFeedUI(dataArray, feedGrid) {
    if (!feedGrid) return;
    
    let filteredData = dataArray;
    skh._feedSourceItems = Array.isArray(dataArray) ? dataArray : []; // [SEARCH-INTEL 2026-11-21] unfiltered source for the search panel

    // [RECYCLE 2026-11-21] Bidhaa iliyo kwenye Recycle Bin (archived / deleted / draft / hidden) haionekani
    // sokoni mpaka muuzaji airejeshe. Kabla: njia ya Home ('all') na cache hazikuchuja, hivyo bidhaa
    // zilizoondolewa zilibaki kwenye #mainFeed. Kichujio kimoja hapa kinahusu njia zote za kuchora feed.
    filteredData = (filteredData || []).filter(d => !d || d.collectionName !== 'products' || typeof skh.productEligible !== 'function' || skh.productEligible(d));

    // 1. Kuzuia muingiliano wa collection kwenye all-feed
    if (skh.currentFeedCollection !== 'all') {
        filteredData = filteredData.filter(d => d.collectionName === skh.currentFeedCollection);
    }

    // 1b. [FIX 2026-09] Chujio la SEHEMU (Section)
    //     HUDUMA: physical/online/food/rental (hifadhiwa kwenye `section` au `groupType`)
    if (skh.currentFeedCollection === 'services' && skh.activeServiceSection && skh.activeServiceSection !== 'all') {
        filteredData = filteredData.filter(data => {
            const sec = ((data.section || data.groupType) || '').toLowerCase();
            return sec === String(skh.activeServiceSection).toLowerCase();
        });
    }
    //     USAFIRI: Passenger/Product/Cargo/Emergency (hifadhiwa kwenye `supportedServices`)
    if (skh.currentFeedCollection === 'drivers' && skh.activeDeliverySection && skh.activeDeliverySection !== 'all') {
        filteredData = filteredData.filter(data => {
            const ss = data.supportedServices || [];
            return ss.some(s => String(s).toLowerCase() === String(skh.activeDeliverySection).toLowerCase());
        });
    }

    // 2. Chujio la Kategoria Kuu
    if (skh.activeCategory && skh.activeCategory !== "Zote") {
        filteredData = filteredData.filter(data => {
            // USAFIRI: kategoria yake inahifadhiwa kwenye supportedServices (array)
            if (skh.currentFeedCollection === 'drivers') {
                const ss = data.supportedServices || [];
                return ss.some(s => String(s).toLowerCase() === skh.activeCategory.toLowerCase());
            }
            const itemCat = data.category || '';
            // [R4] canonical id ↔ reviewed legacy labels; unmapped values match only themselves
            return categoryMatches(itemCat, skh.activeCategory);
        });
    }

    // 3. Chujio la Sub-category
    if (skh.activeSubCategory && skh.activeSubCategory !== "Zote") {
        filteredData = filteredData.filter(data => {
            // USAFIRI: subcategory = aina ya chombo (vehicleType)
            if (skh.currentFeedCollection === 'drivers') {
                const vt = data.vehicleType || '';
                return vt.toLowerCase() === skh.activeSubCategory.toLowerCase();
            }
            const itemSub = data.subCategory || '';
            return itemSub.toLowerCase() === skh.activeSubCategory.toLowerCase();
        });
    }

    // 4. Chujio la Vigezo Maalum (Attributes/Filters)
    if (skh.activeFilterValues && Object.keys(skh.activeFilterValues).length > 0) {
        filteredData = filteredData.filter(data => {
            if (!data.filters) return false;
            for (let [fKey, fVal] of Object.entries(skh.activeFilterValues)) {
                const itemVal = data.filters[fKey];
                if (!itemVal || itemVal.toLowerCase() !== fVal.toLowerCase()) {
                    return false;
                }
            }
            return true;
        });
    }

    // 5. Chujio la Search Query
    if (skh.searchQuery && skh.searchQuery.trim() !== "") {
        let query = skh.searchQuery.toLowerCase().replace(/\s+/g, ' ').trim();
        // [§26 MODE-AWARE SEARCH] "simu mnada" / "bei jumla" / "group buy kundi"
        // / "bei kushuka" — neno la mode linatolewa nje ya swali na kuwa filter.
        let forcedMode = null;
        const MODE_WORDS = [
            { mode: 'auction',    re: /\b(mnada|auction|zabuni|bid)\b/g },
            { mode: 'group_buy',  re: /\b(group buy|groupbuy|group_buy|kundi|kubatizana)\b/g },
            { mode: 'price_drop', re: /\b(bei kushuka|price drop|price_drop|kushuka)\b/g },
            { mode: 'wholesale',  re: /\b(jumla|wholesale|bei ya jumla|bei jumla)\b/g }
        ];
        MODE_WORDS.forEach(function (mw) {
            if (mw.re.test(query)) { forcedMode = mw.mode; query = query.replace(mw.re, ' ').replace(/\s+/g, ' ').trim(); }
        });
        if (forcedMode) {
            filteredData = filteredData.filter(function (d) { return d.saleMode === forcedMode; });
            // Ikiwa swali lilibaki tupu baada ya mode-word, onyesha zote za mode
            // (si "hakuna matokeo") — mfano: user aandika tu "mnada".
        }
        const __sxA = (query && globalThis.SKHSearchEngine) ? globalThis.SKHSearchEngine.analyze(query) : null;
        filteredData = filteredData.filter(data => {
            if (!query) return true; // msingi baada ya mode-only search
            const title = (data.title || data.name || data.driverName || data.company || '').toLowerCase();
            const desc = (data.description || '').toLowerCase();
            const cat = ((data.category || '') + ' ' + (skh.categoryLabel ? (skh.categoryLabel(data.category) || '') : '') + ' ' + (data.subCategory || '') + ' ' + (data.productTypeLabel || '') + ' ' + (data.brand || '')).toLowerCase();
            // [FIX 2026-09] USAFIRI: tafuta pia kwa chombo na huduma anazobeba
            const extra = (data.vehicleType || '') + ' ' + (Array.isArray(data.supportedServices) ? data.supportedServices.join(' ') : '');
            // [R10] every word must match (any order): "samsung tv" finds "Samsung Smart TV 55".
            const hay = title + ' ' + desc + ' ' + cat + ' ' + extra.toLowerCase();
            if (hay.includes(query) || query.split(' ').every(w => hay.includes(w))) return true;
            // [SEARCH 2026-11-14] maneno sawa (simu = phone) na mwanzo wa neno kupitia searchTokens
            if (globalThis.SKHSearchTokens && globalThis.SKHSearchTokens.matches(data, query, hay)) return true;
            // [SEARCH-INTEL 2026-11-21] makosa ya tahajia, umoja/wingi, misemo ya kamusi ("nguo za watoto")
            return !!(__sxA && globalThis.SKHSearchEngine.matchDoc(data, __sxA).relevance > 0);
        });
        // [SEARCH-INTEL 2026-11-21] matokeo ya utafutaji yanapangwa kwa umuhimu (relevance + ubora), si kwa tarehe tu.
        // "Karibu nami" (hatua 7) bado inapanga kwa umbali; boost haiongezi alama ya kikaboni.
        if (__sxA && !skh.filterNearMe && filteredData.length > 1) {
            try {
                const __r = globalThis.SKHSearchEngine.rank(filteredData, __sxA, { userLat: skh.userLat, userLon: skh.userLon, region: skh.filterRegion || null });
                const __order = new Map(__r.results.filter(x => !x.sponsored).map((x, i) => [x.item, i]));
                filteredData = filteredData.slice().sort((a, b) => (__order.has(a) ? __order.get(a) : 1e6) - (__order.has(b) ? __order.get(b) : 1e6));
                skh._lastSearchRank = { q: query, total: __r.total, duplicates: __r.duplicates };
            } catch (eRank) { console.warn('[search] rank', eRank && eRank.message); }
        }
    }

    // 6. Chujio la Mkoa (Location) — moja kati ya mikoa yote ya Tanzania
    if (skh.filterRegion && skh.filterRegion.trim() !== "") {
        const region = skh.filterRegion.trim().toLowerCase();
        const regionDef = (skh.TZ_REGIONS || []).find(r => r.name.toLowerCase() === region);
        const aliases = regionDef ? regionDef.aliases : [region];
        filteredData = filteredData.filter(data => {
            const locText = ((data.location || '') + ' ' + (data.region || '') + ' ' + (data.pickupRegion || '') + ' ' + (data.destinationRegion || '')).toLowerCase();
            return aliases.some(a => locText.includes(a));
        });
    }

    // 7. Chujio la GPS/Ukaribu (Near Me)
    if (skh.filterNearMe && skh.userLat && skh.userLon) {
        filteredData.forEach(item => {
            if (item.coords && typeof item.coords.lat === 'number' && typeof item.coords.lon === 'number') {
                item.computedDistance = skh.calculateDistance(skh.userLat, skh.userLon, item.coords.lat, item.coords.lon);
            } else {
                item.computedDistance = 9999.0; 
            }
        });
        filteredData.sort((a, b) => (a.computedDistance || 9999) - (b.computedDistance || 9999));
    }

    // Centralized marketplace ranking: sliders zote hutumia records hizi hizi
    // halisi baada ya filters, si arrays za mfano/hardcoded.
    skh.renderMarketplaceSections(filteredData);

    skh.cachedItems = filteredData; 
    // [§1-§5 R8 FILTERS] HIFADHI YA SOURCE: cachedItems ni state ya SOURCE
    // toka Firestore. Kuhandika hafuta filtra-emtsc (filtered) basi ya
    // algorithm nyingine (mfadhiri omega kupotea feed baada ya search).
    skh._visibleFeedItems = filteredData;

    // [ROUTE MATCHER 2026-09] Kwenye ukurasa wa USAFIRI mteja aanze kwa
    // kuweka njia/vigezo — SokoHai humwonesha magari yanayopitia route yake
    // (kisha majadiliano), badala ya kutangaza ombi kwa upofu.
    const matcherBanner = (skh.currentFeedCollection === 'drivers')
        ? `<div class="skh-route-cta" style="grid-column: 1/-1;"> <span class="skh-route-cta-ic">${skh.cardIcon('filter', 22)}</span> <div class="skh-route-cta-txt"> <b>Unatafuta chombo cha kusafirisha?</b> <span>Weka njia yako (kutoka -> kwenda) na vigezo vya mzigo/abiria — utaona magari yanayopitia route hiyo.</span> </div> <button type="button" class="skh-route-cta-btn" onclick="if(window.openRideRequestModal){window.openRideRequestModal();}">${skh.cardIcon('search', 15)} <span>Tafuta gari kwa njia</span></button> </div>` : '';

    const __hasServerMore = !!(skh._tabFeed && skh._tabFeed.active && skh._tabFeed.hasMore);
    const __pageError = !!(skh._tabFeed && skh._tabFeed.active && skh._tabFeed.error);
    if (filteredData.length === 0 && !__hasServerMore && !__pageError) {
        feedGrid.innerHTML = matcherBanner + `
            <div class="skh-empty" style="grid-column: 1/-1;"> <span class="skh-empty-icon">${skh.cardIcon('search', 30)}</span> <b>Hatujapata matokeo</b> <p>${skh.currentFeedCollection === 'drivers' ? 'Jaribu neno lingine au badilisha kategoria — au tafuta gari kwa njia yako.' : (skh.currentFeedCollection === 'services' ? 'Jaribu neno lingine au chagua sehemu nyingine ya huduma.' : 'Jaribu neno lingine au badilisha kategoria.')}</p> <button class="skh-empty-btn" onclick="resetAppState(); loadMainFeed('all');">Onyesha Vyote</button> </div>`;
        skh.setupAdaptiveFeed(feedGrid);
        return;
    }

    /* [PERF 2026-09-21] Paginate render: awali kadi ZOTE (hadi 160 kwenye
       Home) zilichorwa mara moja — DOM nzito + scroll ya kwanza polepole.
       Sasa chora currentLimit (20) kwanza; zilizobaki kwa "Onyesha zaidi"
       au infinite-scroll iliyopo (#bottomTrigger → currentLimit += 20). */
    const __total = filteredData.length;
    const __lim = Math.max(1, skh.currentLimit || 20);
    const __visible = filteredData.slice(0, __lim);
    let html = matcherBanner;
    __visible.forEach(data => {
        try {
            const colName = data.collectionName || skh.currentFeedCollection;
            html += skh.CommercePostCard(data, colName);
        } catch (cardErr) {
            // [FIX 2026-09] Data mbovu ya kadi MOJA isifute feed NZIMA.
            console.warn('[renderFeedUI] kadi imerukwa (data mbovu):', cardErr && cardErr.message);
        }
    });
    if (__pageError) {
        html += `<div class="skh-empty skh-empty--error" style="grid-column:1/-1;"><b>Imeshindikana kupakia zaidi</b> <button class="skh-empty-btn" type="button" onclick="window.skhRetryFeedPage()">Jaribu tena</button></div>`;
    } else if (__total > __visible.length || __hasServerMore) {
        /* [LAZY 2026-11-04] Kitufe cha "Onyesha zaidi" KIMEONDOLEWA.
           Badala yake sentinel isiyoonekana: js/app/60-lazy-feed.js huipima kwa
           IntersectionObserver (900px kabla ya mwisho) na kuongeza bidhaa
           kiotomatiki mteja anapokaribia kuscroll. */
        const __left = __total - __visible.length;
        html += `<div class="skh-lazy" data-skh-lazy="1" data-left="${__left}" style="grid-column:1/-1;">`
            + `<span class="skh-lazy-spin" aria-hidden="true"></span>`
            + `<small>Inapakia bidhaa zaidi…</small></div>`;
    }
    feedGrid.innerHTML = html;
    skh.setupAdaptiveFeed(feedGrid);

    // [§12-§13 R8] HYDRATE hesabu HALISI za wafuasi (fire-and-forget —
    // haitazuia render: kadi zinaonekana mara moja, counts zinaingia baadaye).
    try { skh.hydrateFollowerCounts(feedGrid).catch(function () {}); } catch (e) {}
}

/* Ongeza kikomo cha render; Home hutumia cache, tabs husoma ukurasa unaofuata
   wa rekodi 20 kupitia cursor. Scroll position inabaki. */
window.skhRetryFeedPage = function () { if (skh._tabFeed && skh._tabFeed.active) skh._tabFeed.more(); };
window.skhFeedShowMore = function () {
    try {
        if (skh._tabFeed && skh._tabFeed.active && skh._tabFeed.loading) return;
        skh.currentLimit = (skh.currentLimit || 20) + 20;
        skh.loadMainFeed(skh.currentFeedCollection || 'all');
    } catch (e) {}
};

skh.calculateDistance = function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371; // Radius ya dunia
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
              Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c; 
}

skh.getAddressName = async function getAddressName(lat, lon) {
    try {
        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}`);
        const data = await res.json();
        return data.display_name || "Eneo lisilojulikana";
    } catch (e) { return "Eneo la Tukio"; }
}

skh.startMasterMonitoring = function startMasterMonitoring() {
    // [SOKOHAI] Live Business Ticker: minada, bei kushuka, group buy.
    // Alert System ya Admin (sysConfig.alerts) inadhibiti bar nzima.
    const alertSystemOn = skh.sysConfig?.alerts?.active !== false;
    if (!alertSystemOn) {
        window.updateLiveTicker('normal', '');
        return;
    }

// D. Kagua mienendo ya minada, bei kushuka, au group buy zilizo hai (ambazo muda wake haujaisha bado)
                const qActivities = skh.query(skh.collection(skh.db, "products"), skh.where("saleMode", "in", ["auction", "price_drop", "group_buy"]));
                skh.getDocs(qActivities).then(actSnap => {
                    let activeActivityFound = false;
                    const nowMs = Date.now();

                    if (!actSnap.empty) {
                        // Pitia bidhaa kupata ile ambayo muda wa mnada wake bado haujaisha
                        for (let doc of actSnap.docs) {
                            const act = doc.data();
                            const mData = act.modeData || {};
                            const endTime = mData.endTime || 0;

                            // Ikiwa muda wa kuisha upo mbele (haujaisha bado), ionyeshe live kwenye upau wa juu
                            if (nowMs < endTime) {
                                window.updateLiveTicker(act.saleMode, '', act.title);
                                activeActivityFound = true;
                                break; // Komesha loop baada ya kupata ya kwanza iliyo hai sokoni
                            }
                        }
                    }

                    // Ikiwa hakuna mnada, price drop au group buy iliyo hai kwa sasa, weka tangazo la kawaida
                    if (!activeActivityFound) {
                        window.updateLiveTicker('normal', '');
                    }
                }).catch(() => {
                    window.updateLiveTicker('normal', '');
                });
}

skh.togglePlusMenu = function togglePlusMenu() {
        const plusMenu = document.getElementById('plusMenu');
        const mainMenu = document.getElementById('mainMenu');
        if (!plusMenu) return;

        if (plusMenu.style.display === 'flex') {
            closeModals();
        } else {
            closeModals();
            plusMenu.style.display = 'flex';
            if(mainMenu) mainMenu.style.display = 'flex';
        }
    }

skh.mapRotationDeg = 0;

skh.markers = {};

skh.userGPSWatcher = null;

skh.mediaRecorder = undefined;

skh.audioChunks = [];

skh.getKmDistance = function getKmDistance(lat1, lon1, lat2, lon2) {
    const R = 6371; 
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
              Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return (R * c).toFixed(2);
}

skh.saveRealUserPaymentInfo = async function saveRealUserPaymentInfo() {
    if(!skh.currentUser) return;
    const type = document.getElementById('paySetupType').value;
    const accountNum = document.getElementById('setupMobileNumber').value || document.getElementById('setupBankNumber').value || document.getElementById('setupCardNumber').value;
    const name = document.getElementById('setupMobileName').value || document.getElementById('setupBankName').value || document.getElementById('setupCardName').value;

    if(!type || !accountNum || !name) { alert(" Jaza taarifa zote muhimu."); return; }

    try {
        await skh.updateDoc(skh.doc(skh.db, "users", skh.currentUser.uid), {
            paymentType: type,
            paymentAccount: accountNum,
            paymentName: name,
            paymentSetupComplete: true
        });
        alert(" Akaunti yako imehifadhiwa salama!");
        window.closeModals();
    } catch(e) { alert("Kosa: " + e.message); }
}

skh.fetchAddress = async function fetchAddress(lat, lon) {
    try {
        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&addressdetails=1`);
        const data = await res.json();
        const a = data.address;
        let locationName = a.building || a.amenity || a.shop || a.office || a.road || a.suburb || a.neighbourhood || '';
        let city = a.city || a.town || a.village || '';
        let finalName = `${locationName}, ${city}`.trim();
        return finalName.length > 5 ? finalName : data.display_name;
    } catch (e) { 
        return "Eneo la Tukio"; 
    }
}

skh.masterCommands = {
     updateSokoPayFormFields: window.updateSokoPayFormFields,
    calculateSokoPaySplit: window.calculateSokoPaySplit,
    adjustSokoPaySplitManual: window.adjustSokoPaySplitManual,
    runSokoPayTimeLockChronJob: window.runSokoPayTimeLockChronJob,

      submitSokohaiService: window.submitSokohaiService,
    updateHubSubcategories: window.updateHubSubcategories,
    updateHubCategories: window.updateHubCategories,
    // Ongeza hizi ndani ya masterCommands ili zitambulike
submitSokohaiService: window.submitSokohaiService,
updateHubSubcategories: window.updateHubSubcategories,
generateHubServiceFilters: window.generateHubServiceFilters,
initHubOverviewCharts: window.initHubOverviewCharts,
switchProviderDashTab: window.switchProviderDashTab,
loadProviderDashboard: window.loadProviderDashboard,
    loadMarketplaceRequests: window.loadMarketplaceRequests,
    filterMarketplace: window.filterMarketplace,
    setupDriverActiveJobsQuery: window.setupDriverActiveJobsQuery,
    initLogisticsHubOverviewCharts: window.initLogisticsHubOverviewCharts,
    verifyTokenCenterDL: window.verifyTokenCenterDL,
    setupDriverRealtimeQuery: window.setupDriverRealtimeQuery,
    renderSellerLogisticsTab: window.renderSellerLogisticsTab,
    verifySellerDispatchToken: window.verifySellerDispatchToken,
    confirmSellerDispatch: window.confirmSellerDispatch,
    boardPassengerByOtp: window.boardPassengerByOtp,
    triggerVehicleBreakdown: window.triggerVehicleBreakdown,
    // Hakikisha functions hizi zipo ndani ya masterCommands
    initExecutiveControlTowerCharts: window.initExecutiveControlTowerCharts,
    initProductAnalyticsCharts: window.initProductAnalyticsCharts,
    openScrapModal: window.openScrapModal,
    calculateScrapCost: window.calculateScrapCost,
    saveScrapTransaction: window.saveScrapTransaction,
    toggleLandedCostCalculator: window.toggleLandedCostCalculator,
    calculateLandedCost: window.calculateLandedCost,
    openPrintingModal: window.openPrintingModal,
    calculatePrintingCost: window.calculatePrintingCost,
    savePrintingJob: window.savePrintingJob,
    openProjectModal: window.openProjectModal,
    switchIndustrialTab: window.switchIndustrialTab,
    saveConstructionProject: window.saveConstructionProject,
    saveGarageService: window.saveGarageService,
    openRepairModal: window.openRepairModal,
    saveRepairOrder: window.saveRepairOrder,
    selectProductSize: window.selectProductSize,
    selectProductColor: window.selectProductColor,
    openSpoilagePrompt: window.openSpoilagePrompt,
    openStartShiftPrompt: window.openStartShiftPrompt,
    closeCashierShiftPrompt: window.closeCashierShiftPrompt,
    markLoanPaidPro: window.markLoanPaidPro,
    receivePurchaseOrder: window.receivePurchaseOrder,
    openProcurementModal: window.openProcurementModal,
    switchProcurementTab: window.switchProcurementTab,
    saveSupplierProfile: window.saveSupplierProfile,
    searchProductForPO: window.searchProductForPO,
    selectProductForPO: window.selectProductForPO,
    createPurchaseOrder: window.createPurchaseOrder,
    initControlTowerCharts: window.initControlTowerCharts,
    populateControlTowerTables: window.populateControlTowerTables,
  switchPosActionType: window.switchPosActionType,
    searchDebtorsLive: window.searchDebtorsLive,
    selectDebtorForPayment: window.selectDebtorForPayment,
    submitCollectDebtPayment: window.submitCollectDebtPayment,
    searchProductsForReturnLive: window.searchProductsForReturnLive,
    selectProductForReturn: window.selectProductForReturn,
    submitReturnSale: window.submitReturnSale,
    submitSupplierPaymentOS: window.submitSupplierPaymentOS,
    saveShopSettings: window.saveShopSettings,
     openStockTransferModal: window.openStockTransferModal,
    searchProductForTransfer: window.searchProductForTransfer,
    selectProductForTransfer: window.selectProductForTransfer,
    submitStockTransfer: window.submitStockTransfer,
    verifyLogisticsToken: window.verifyLogisticsToken,
    releaseCargoWithToken: window.releaseCargoWithToken,
       addActivityLog: window.addActivityLog,
    addPosCartItem: window.addPosCartItem,
    renderPosCart: window.renderPosCart,
    toggleCartItemPriceMode: window.toggleCartItemPriceMode,
    updatePosCartQty: window.updatePosCartQty,
    removePosCartItem: window.removePosCartItem,
    submitPosSale: window.submitPosSale,
    searchPosProductsLive: window.searchPosProductsLive,
    loadDebtsListInLedger: window.loadDebtsListInLedger,
    recordStaffAttendance: window.recordStaffAttendance,
    switchOsTab: window.switchOsTab,
     toggleProductFormFields: window.toggleProductFormFields,
    toggleBulkPackagingFields: window.toggleBulkPackagingFields,
    updateFormSubcats: window.updateFormSubcats,
    submitSeller: window.submitSeller,
    loadAdminDashboard: window.loadAdminDashboard,
    resolvePlatformDispute: window.resolvePlatformDispute,
    loadAgentDashboard: window.loadAgentDashboard,
    submitAgentFromDash: window.submitAgentFromDash,
    openOfflineStockModal: window.openOfflineStockModal,
    switchStockTab: window.switchStockTab,
    searchExistingStockForUpdate: window.searchExistingStockForUpdate,
    updateExistingStockAmount: window.updateExistingStockAmount,
    calculatePosTotal: window.calculatePosTotal,
    togglePosDebtFields: window.togglePosDebtFields,
    changeChartTimeframe: window.changeChartTimeframe,
    switchOsTab: window.switchOsTab,
    searchPosProductsLive: window.searchPosProductsLive,
    addPosCartItem: window.addPosCartItem,
    updatePosCartQty: window.updatePosCartQty,
    removePosCartItem: window.removePosCartItem,
    simulateBarcodeScan: window.simulateBarcodeScan,
    togglePosDebtArea: window.togglePosDebtArea,
    submitPosSale: window.submitPosSale,
    submitPredefinedExpense: window.submitPredefinedExpense,
    submitAddNewStaff: window.submitAddNewStaff,
    recordStaffAttendance: window.recordStaffAttendance,
    openLogisticsTokenModal: window.openLogisticsTokenModal,
    openMyDeliveries: window.openMyDeliveries,
    openMyTrips: window.openMyTrips,
    openSavedItems: window.openSavedItems,
    submitRating: window.submitRating,
    showForm: window.showForm,
    openDirectHire: window.openDirectHire,
    submitDirectHire: window.submitDirectHire, 
    closeModals: window.closeModals,
    openSokoPay: window.openSokoPay,
    selectSellerType: window.selectSellerType,
    toggleClaimFields: window.toggleClaimFields,
    submitDeviceClaim: window.submitDeviceClaim,
    triggerDeviceCommand: window.triggerDeviceCommand,
    simulateStolenPhoneAction: window.simulateStolenPhoneAction,
    openSidebarMenu: window.openSidebarMenu,
    openProfile: window.openProfile,
    openUserPaymentModal: window.openUserPaymentModal,
    openBuyerOrdersModal: window.openBuyerOrdersModal,
    openCart: window.openCart,
    openNotifications: window.openNotifications,
    openChatList: window.openChatList,
    switchMode: window.switchMode,
    toggleSellerType: window.toggleSellerType,
    updateApp: window.updateApp,
    handleSearch: window.handleSearch, 
    openCategoryModal: window.openCategoryModal,
    setMarketMode: window.setMarketMode,
    setServiceSection: window.setServiceSection,
    setDeliverySection: window.setDeliverySection,

   
  
  
    doLogout: window.doLogout,
    openProduct: window.openProduct,
    addToCart: window.addToCart,
    startChat: window.startChat,
    saveRealUserPaymentInfo: window.saveRealUserPaymentInfo,
    registerOfflineMember: window.registerOfflineMember,
    checkAgentAndShowForm: window.checkAgentAndShowForm,
    togglePlusMenu: window.togglePlusMenu,
    toggleSokoPayTab: window.toggleSokoPayTab,
    generateSokoPayCode: window.generateSokoPayCode,
    verifyAndPreviewSokoPay: window.verifyAndPreviewSokoPay,
    proceedToPaySokoPay: window.proceedToPaySokoPay,
    trackSokoPayTransaction: window.trackSokoPayTransaction,
    loadAndRenderDashboard: window.loadAndRenderDashboard,
    directRequestTransporter: window.directRequestTransporter,
    cancelCurrentOrder: window.cancelCurrentOrder,
    deleteRideOrder: window.deleteRideOrder,
    chainNextLeg: window.chainNextLeg,
    openLiveMap: window.openLiveMap,
    
    // Nyongeza za kuendesha POS mpya bila makosa
    togglePosPaymentDetails: window.togglePosPaymentDetails,
    calculatePosChange: window.calculatePosChange,
    
    deleteAd: window.deleteAd,
    openEditModal: window.openEditModal,
    toggleEditModeFields: window.toggleEditModeFields,
    submitEditForm: window.submitEditForm,
    deleteOfflineItem: window.deleteOfflineItem,
    
    saveShopSetup: window.saveShopSetup,
    saveOfflineInventoryItem: window.saveOfflineInventoryItem,
    openOfflineSaleForm: window.openOfflineSaleForm,
    saveLedgerEntry: window.saveLedgerEntry,
    toggleLedgerInputs: window.toggleLedgerInputs,
    markDebtPaid: window.markDebtPaid,
    markLoanPaid: window.markLoanPaid,
    payStaffSalary: window.payStaffSalary,
    assignStaffTaskPrompt: window.assignStaffTaskPrompt,
    completeStaffTask: window.completeStaffTask,
    completeStaffTask: window.completeStaffTask,
    updateDeliveryFilters: window.updateDeliveryFilters,
    deleteOrderLog: window.deleteOrderLog,
    deleteDriverTrip: window.deleteDriverTrip,
    saveShopSettings: window.saveShopSettings
};

skh.hb = document.querySelector('.nav-tab');

skh.qSenderOrdersWorkaround = function qSenderOrdersWorkaround(uid, fieldName) {
    return skh.query(skh.collection(skh.db, "orders"), skh.where(fieldName, "==", uid), skh.orderBy("date", "desc"), skh.limit(10));
}

skh.activeContractsListFilter = function activeContractsListFilter(uid, snapB, snapS, snapLBuyer, snapLOwner) {
    let list = [];
    const pushItem = (doc) => {
        const d = doc.data();
        if (d.status === 'held' || d.status === 'shipped' || d.status === 'disputed' || d.status === 'in_transit') {
            list.push({ id: doc.id, ...d });
        }
    };
    snapB.forEach(pushItem);
    snapS.forEach(pushItem);
    snapLBuyer.forEach(pushItem);
    snapLOwner.forEach(pushItem);
    return list;
}

skh.uploadPrintingFileIfAny = async function uploadPrintingFileIfAny(){
    const file=document.getElementById('prFileInput')?.files?.[0]; if(!file) return null;
    // [PHASE 4.2] Uploader mmoja wa pamoja (folder: sokohai_printing_jobs)
    try{ const r=await window.skhUploadFromFile(file,{folder:'sokohai_printing_jobs'}); return (r && r.url) ? { url:r.url, name:file.name, type:file.type, size:file.size, provider:'cloudinary' } : { name:file.name, type:file.type, size:file.size, provider:'local_only' }; }catch(e){ return { name:file.name, type:file.type, size:file.size, provider:'upload_failed', error:e.message }; }
}

skh.smartCartItems = function smartCartItems(){ try { skh.myCart = JSON.parse(skh.localStorage.getItem('sokohai_cart')) || skh.myCart || []; } catch(e) {} return skh.myCart || []; }

skh.smartCartPrice = function smartCartPrice(x){ return parseFloat(String(x.price||0).replace(/,/g,'')) || 0; }

skh.smartCartQty = function smartCartQty(x){ return Math.max(1, parseInt(x.qty || x.quantity || 1)); }

/* [PART 3 2026-11-24] Kikomo cha stock kwa mstari wa cart: namba, au null = hakijulikani.
 * Chanzo kimoja na ukurasa wa bidhaa (`skh.stockNumber`). Variant iliyochaguliwa
 * ikiwa na stock yake, hiyo inatumika kwanza. */
skh.smartCartStockLimit = function smartCartStockLimit(x){
    if (!x) return null;
    var v = x.chosenVariant || x.selectedVariant || null;
    var n = skh.stockNumber(v && (v.stock !== undefined ? v : null));
    if (n !== null) return Math.max(0, Math.trunc(n));
    n = skh.stockNumber(x);
    if (n !== null) return Math.max(0, Math.trunc(n));
    if (skh.stockOutStatus && skh.stockOutStatus(x)) return 0;
    return null;
};

skh.smartCartSellerId = function smartCartSellerId(x){ return x.sellerId || x.userId || x.ownerId || 'unknown_seller'; }

skh.smartCartSellerName = function smartCartSellerName(x){ return x.sellerName || x.ownerName || x.seller || 'Seller'; }

skh.smartCartImg = function smartCartImg(x){ try { return skh.getOptimizedImageUrl(x.image || x.images?.[0] || ''); } catch(e) { return x.image || x.images?.[0] || ''; } }

skh.smartCartToken = function smartCartToken(){ return 'SPC-' + Date.now() + '-' + Math.random().toString(36).slice(2,7).toUpperCase(); }

skh.smartCartSave = function smartCartSave(){ skh.localStorage.setItem('sokohai_cart', JSON.stringify(skh.myCart || [])); try { if(skh.currentUserData?.docId) skh.updateDoc(skh.doc(skh.db,'users',skh.currentUserData.docId), { cart: skh.myCart || [] }); } catch(e) {} }

skh.spStatusClass = function spStatusClass(s=''){ const x=String(s).toLowerCase(); if(x.includes('delivered')||x.includes('complete')||x.includes('verified')||x.includes('protected')||x.includes('secured')) return 'green'; if(x.includes('pending')||x.includes('waiting')||x.includes('preparing')||x.includes('transit')) return 'amber'; if(x.includes('dispute')||x.includes('refund')) return 'red'; return ''; }

skh.spDocText = function spDocText(title, tx){ return `${title}\n\nOrder: ${tx.orderId}\nTransaction Token: ${tx.transactionToken}\nSeller: ${skh.skhEscape(tx.sellerName || tx.sellerId)}\nBuyer: ${skh.skhEscape(tx.buyerName || tx.buyerId)}\nAmount: TSh ${(tx.amount || tx.totals?.grandTotal || 0).toLocaleString()}\nPayment: ${tx.paymentStatus}\nEscrow: ${tx.escrowStatus}\nShipment: ${tx.shipmentStatus}\nDate: ${tx.createdAt}`; }

skh.spDownloadText = function spDownloadText(filename, text){ const blob=new Blob([text],{type:'text/plain'}); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=filename; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1000); }

skh.spTimelineBase = function spTimelineBase(){ return [
    ['Order Created','Order created in SokoPay Core'],
    ['Payment Received','Payment captured/awaiting verification'],
    ['Escrow Protected','Money secured by SokoPay Escrow'],
    ['Seller Confirmed','Seller has confirmed the order'],
    ['Packed','Seller packed the order'],
    ['Courier Picked','Courier collected shipment'],
    ['Delivered','Buyer received order'],
    ['Completed','Escrow released / contract completed']
]; }

skh.spTokens = function spTokens(orderId){ return { paymentToken:'PAY-'+orderId, shipmentToken:'SHP-'+orderId, escrowToken:'ESC-'+orderId, verificationToken:'VER-'+orderId }; }

skh.buildSokoPayCoreTx = function buildSokoPayCoreTx({ orderId, transactionToken, sellerId, sellerItems, calc, sellerProfile=null }){
    const subtotal=sellerItems.reduce((s,x)=>s+skh.smartCartPrice(x)*skh.smartCartQty(x),0);
    const tokens=skh.spTokens(orderId+'-'+String(sellerId).slice(0,6));
    const outsideSeller = !sellerId || sellerId === 'unknown_seller' || sellerItems.some(x=>x.outsideSeller || x.isExternalSeller);
    const sellerPortalToken = 'SEL-' + Math.random().toString(36).slice(2,10).toUpperCase();
    return {
        orderId, transactionToken, ...tokens,
        buyerId:skh.currentUser.uid, buyerName:skh.currentUser.displayName||skh.currentUserData?.fullName||'Buyer',
        sellerId:sellerId || 'outside_seller', sellerName:sellerItems[0]?.sellerName || sellerItems[0]?.ownerName || 'Seller', sellerVerified:!!sellerProfile?.verified || !outsideSeller,
        outsideSeller, sellerPortalToken, sellerPortalLink:`sokohai://seller-portal/${sellerPortalToken}`,
        items:sellerItems, amount:subtotal, totals:calc,
        paymentStatus:'Payment Pending', escrowStatus:'Waiting Payment', shipmentStatus:'Preparing', contractStatus:'Contract Active', orderStatus:'Pending', tokenStatus:'Tokens Ready',
        courier:{ name:'Not assigned', phone:'', vehicle:'', currentLocation:null, eta:'—', distance:'—' },
        sellerDetails:{ rating:sellerProfile?.rating || '—', businessName:sellerProfile?.shopName || sellerItems[0]?.sellerName || 'Seller', supportContact:(sellerProfile?.phone || sellerProfile?.businessPhone) || sellerItems[0]?.sellerPhone || '' },
        contract:{ warranty:'Warranty Active', returnPolicy:'Return Policy Available', protectionEnds:new Date(Date.now()+7*86400000).toISOString(), digitalAgreement:'Generated' },
        documents:{ receipt:true, invoice:true, deliveryNote:true, warranty:true, contract:true },
        timeline:skh.spTimelineBase().map((x,idx)=>({ title:x[0], description:x[1], at: idx===0?new Date().toISOString():null, done:idx===0 })),
        createdAt:new Date().toISOString(), updatedAt:new Date().toISOString(), source:'smart_cart_sokopay_core'
    };
}

skh.updatePendingSokoPayAfterPayment = async function updatePendingSokoPayAfterPayment(paymentRef='', provider=''){
    let ids=[]; try{ ids=JSON.parse(sessionStorage.getItem('pending_sokopay_core_ids')||'[]'); }catch(e){}
    if(!ids.length) return;
    for(const id of ids){
        try{
            await skh.updateDoc(skh.doc(skh.db,'sokopay_core_transactions',id), { paymentStatus:'Payment Protected', escrowStatus:'Money Secured', orderStatus:'Confirmed', paymentProvider:provider, paymentRef, updatedAt:new Date().toISOString(), timeline:skh.arrayUnion({ title:'Payment Verified', description:'Payment received and protected by SokoPay Escrow', at:new Date().toISOString(), done:true }) });
        }catch(e){ console.log('pending core update failed', id, e); }
    }
}

skh.orchNum = function orchNum(v, fallback=0){ const n=parseFloat(String(v ?? '').replace(/,/g,'')); return Number.isFinite(n)?n:fallback; }

skh.orchProductMeta = function orchProductMeta(p={}){
    const weightKg = skh.orchNum(p.weightKg ?? p.weight ?? p.productWeight, 1);
    const lengthCm = skh.orchNum(p.lengthCm ?? p.length ?? p.dimL, 20);
    const widthCm = skh.orchNum(p.widthCm ?? p.width ?? p.dimW, 20);
    const heightCm = skh.orchNum(p.heightCm ?? p.height ?? p.dimH, 10);
    return {
        productId:p.id || p.productId || '', productName:p.title || p.name || 'Product', productImages:p.images || (p.image?[p.image]:[]),
        sellerId:p.userId || p.sellerId || '', sellerName:p.ownerName || p.sellerName || p.seller || 'Seller', storeName:p.shopName || p.storeName || p.ownerName || 'Store',
        category:p.category || p.productCategory || 'General', sku:p.sku || p.SKU || ('SKU-'+(p.id||Date.now()).toString().slice(-6)),
        unitPrice:skh.smartCartPrice ? skh.smartCartPrice(p) : skh.orchNum(p.price), discount:skh.orchNum(p.discount,0), tax:skh.orchNum(p.tax,0),
        weightKg, dimensions:{ lengthCm,widthCm,heightCm }, fragile:!!(p.fragile || p.isFragile), hazardous:!!(p.hazardous || p.isHazardous),
        warranty:p.warranty || 'Seller Warranty', returnPolicy:p.returnPolicy || 'SokoHai/Seller return policy', availableStock:p.stock ?? p.quantity ?? p.availableStock ?? '—',
        verificationStatus:p.productVerificationStatus || p.verificationStatus || 'marketplace_listed', preferredShipping:p.preferredShipping || p.shippingRequirements || (p.fragile?'fragile':'standard')
    };
}

skh.orchPackageSummary = function orchPackageSummary(items=skh.smartCartItems()){
    let weight=0, volume=0, fragile=false, hazardous=false, sellers=new Set();
    items.forEach(x=>{ const q=skh.smartCartQty(x); const m=x.cartMeta || skh.orchProductMeta(x); weight += (m.weightKg||1)*q; volume += ((m.dimensions?.lengthCm||20)*(m.dimensions?.widthCm||20)*(m.dimensions?.heightCm||10))*q; fragile = fragile || !!m.fragile; hazardous = hazardous || !!m.hazardous; sellers.add(skh.smartCartSellerId(x)); });
    const sizeClass = weight <= 25 ? 'small' : weight <= 500 ? 'medium' : 'large';
    return { weightKg:Math.round(weight*100)/100, volumeCm3:Math.round(volume), fragile, hazardous, sellersCount:sellers.size, sizeClass };
}

skh.orchCarrierSuitable = function orchCarrierSuitable(c, pkg, service){
    if(service && c.service !== service) return false;
    if(pkg.weightKg > (c.capacityKg || 0)) return false;
    if(pkg.fragile && !c.insurance && c.service !== 'customer_pickup') return false;
    return true;
}

skh.orchBuildShipment = function orchBuildShipment(core, carrier, calc){
    const shipmentId='SHPID-'+Date.now()+'-'+Math.random().toString(36).slice(2,5).toUpperCase();
    const trackingId='TRK-'+Math.random().toString(36).slice(2,10).toUpperCase();
    return {
        shipmentId, trackingId, shipmentToken:core.shipmentToken, orderId:core.orderId, transactionToken:core.transactionToken, sokopayCoreId:core.sokopayCoreId || '',
        buyerId:core.buyerId, sellerId:core.sellerId, courierId:carrier?.id || 'not_selected', courierName:carrier?.name || 'Not selected', courierCompany:carrier?.company || '',
        driverName:carrier?.driverName || 'After assignment', driverPhone:carrier?.driverPhone || '', vehicleType:carrier?.vehicleType || '', vehiclePlate:carrier?.plate || 'After assignment', capacity:carrier?.capacity || '', insuranceStatus:carrier?.insurance?'insured':'not_insured', verificationBadge:carrier?.verified?'verified':'pending', rating:carrier?.rating || '—',
        pickupLocation:core.items?.[0]?.sellerLocation || core.items?.[0]?.location || 'Seller location', deliveryAddress:document.getElementById('smartShippingAddress')?.value || window.smartCartState.address || '', specialInstructions:document.getElementById('smartOrderNotes')?.value || window.smartCartState.notes || '', package:calc.package, escrowStatus:core.escrowStatus, shippingCost:carrier?.price || calc.shipping, status:'Courier Assigned', timeline:[{title:'Shipment Created',at:new Date().toISOString(),done:true},{title:'Courier Assigned',at:new Date().toISOString(),done:true},{title:'Collected',at:null,done:false},{title:'In Transit',at:null,done:false},{title:'Delivered',at:null,done:false}], createdAt:new Date().toISOString(), updatedAt:new Date().toISOString()
    };
}

skh.lgxPackage = function lgxPackage(){ return typeof skh.orchPackageSummary==='function' ? skh.orchPackageSummary(skh.smartCartItems()) : { weightKg:1, volumeCm3:4000, fragile:false, hazardous:false, sellersCount:1, sizeClass:'small' }; }

skh.lgxDestination = function lgxDestination(){ return window.smartCartState?.address || document.getElementById('smartShippingAddress')?.value || ''; }

skh.lgxPickup = function lgxPickup(){ const items=skh.smartCartItems(); return items[0]?.sellerLocation || items[0]?.location || items[0]?.cartMeta?.pickupAddress || 'Seller pickup location'; }

skh.lgxRouteText = function lgxRouteText(){ return `${skh.lgxPickup()} -> ${skh.lgxDestination() || 'Delivery address pending'}`; }

skh.lgxVehicleOptions = function lgxVehicleOptions(company, pkg){
    const all = [
        { type:'Motorcycle', icon:'', capacityKg:25, priceAdj:0, etaAdj:'Fast', goodFor:['small','express'] },
        { type:'Bajaj', icon:'', capacityKg:80, priceAdj:1500, etaAdj:'Fast', goodFor:['small'] },
        { type:'Car', icon:'', capacityKg:150, priceAdj:2500, etaAdj:'Same Day', goodFor:['small','fragile'] },
        { type:'Pickup', icon:'', capacityKg:800, priceAdj:5000, etaAdj:'Same/Next Day', goodFor:['medium','fragile'] },
        { type:'Van', icon:'', capacityKg:2000, priceAdj:8000, etaAdj:'1 Day', goodFor:['medium'] },
        { type:'Truck', icon:'', capacityKg:8000, priceAdj:25000, etaAdj:'1-3 Days', goodFor:['large','heavy'] },
        { type:'Trailer', icon:'', capacityKg:24000, priceAdj:60000, etaAdj:'2-5 Days', goodFor:['heavy'] },
        { type:'Container', icon:'', capacityKg:28000, priceAdj:90000, etaAdj:'3-7 Days', goodFor:['heavy','long_distance'] },
        { type:'Refrigerated Truck', icon:'', capacityKg:5000, priceAdj:45000, etaAdj:'1-3 Days', goodFor:['cold_chain'] }
    ];
    const preferred = (skh.smartCartItems().some(x => String(x.cartMeta?.preferredShipping||x.preferredShipping||'').includes('cold')));
    return all.filter(v => v.capacityKg >= pkg.weightKg && (!preferred || v.type==='Refrigerated Truck')).map((v,idx)=>({ id:(company.id||'co')+'_'+v.type.toLowerCase().replace(/\s+/g,'_'), ...v, plate: idx<3 ? 'After assignment' : 'N/A', insurance: company.insurance || pkg.fragile, driverRating: company.rating || 4.3, status:'Available', cost: Math.max(0, (company.price||0) + v.priceAdj), eta: v.etaAdj }));
}

skh.lgxScoreCarrier = function lgxScoreCarrier(c,pkg,state){
    let score=50;
    if(c.verified) score+=12; if(c.insurance && pkg.fragile) score+=12; if((c.capacityKg||0)>=pkg.weightKg) score+=15;
    const price=Number(c.price||0); if(price<=7000) score+=10; else if(price<=15000) score+=6; else score+=2;
    const rating=parseFloat(c.rating); if(Number.isFinite(rating)) score += Math.min(10, rating*2);
    if(c.sponsored) score += 6;
    if(c.service===state.service) score += 10;
    if(pkg.sizeClass==='small' && /moto|motor/i.test(c.name+' '+c.vehicleType)) score+=8;
    if(pkg.sizeClass!=='small' && /van|truck|pickup/i.test(c.vehicleType+' '+c.vehicle)) score+=8;
    return Math.min(99, Math.round(score));
}

skh.lgxLoadCompanies = async function lgxLoadCompanies(){
    const pkg=skh.lgxPackage();
    let carriers = typeof window.loadSokoHaiCarriers==='function' ? await window.loadSokoHaiCarriers() : (window.sokohaiCarrierFallbacks||[]);
    // Add sponsored/premium examples without replacing existing.
    carriers = carriers.map((c,i)=>({ ...c, sponsored: c.sponsored ?? (i===1), premium: c.premium ?? (c.verified && (parseFloat(c.rating)||0)>=4.5), coverageArea:c.coverageArea||'Local/Regional routes', completedDeliveries:(c.completedDeliveries != null ? c.completedDeliveries : '—') /* [AUDIT-FIX §42] ilikuwa Math.random(80..980) */, activeVehicles:(c.activeVehicles != null ? c.activeVehicles : '—') /* [AUDIT-FIX §42] ilikuwa Math.random(2..42) */, branches:c.branches||'Main branch', warehouses:c.warehouses||'Available on request', operatingHours:c.operatingHours||'08:00 - 20:00', coldChain: /refrigerated|cold/i.test(c.vehicleType||''), heavyCargo:(c.capacityKg||0)>2000, fragileCargo:!!c.insurance, expressDelivery:/moto|express|fast/i.test(c.name+' '+c.eta) }));
    carriers = carriers.filter(c => (c.capacityKg||0)>=pkg.weightKg || c.service==='customer_pickup');
    carriers.forEach(c=>c.matchScore=skh.lgxScoreCarrier(c,pkg,window.logisticsMarketplaceState));
    window.logisticsMarketplaceState.carriers=carriers;
    return carriers;
}

skh.lgxApplyFilters = function lgxApplyFilters(list){
    const s=window.logisticsMarketplaceState; const q=String(s.query||'').toLowerCase();
    let out=list.filter(c => !q || String(c.name+' '+c.company+' '+c.coverageArea+' '+c.vehicleType).toLowerCase().includes(q));
    if(s.filter==='sponsored') out=out.filter(c=>c.sponsored);
    if(s.filter==='nearby') out=out.filter(c=>c.source==='transport_profiles' || c.service==='sokohai_logistics');
    if(s.filter==='verified') out=out.filter(c=>c.verified);
    if(s.filter==='premium') out=out.filter(c=>c.premium);
    if(s.filter==='standard') out=out.filter(c=>!c.premium && c.verified);
    if(s.filter==='economy') out=out.sort((a,b)=>(a.price||0)-(b.price||0)).slice(0,8);
    if(s.filter==='suggested') out=out.filter(c=>c.matchScore>=70);
    if(s.sort==='price') out=out.sort((a,b)=>(a.price||0)-(b.price||0));
    else if(s.sort==='eta') out=out.sort((a,b)=>String(a.eta).localeCompare(String(b.eta)));
    else if(s.sort==='rating') out=out.sort((a,b)=>(parseFloat(b.rating)||0)-(parseFloat(a.rating)||0));
    else out=out.sort((a,b)=>(b.matchScore||0)-(a.matchScore||0));
    return out;
}

// [FIX 6] `skh` ipatikane kwa scripts za kawaida (si module tu).
try { window.skh = skh; } catch (e) {}

export { skh };

// [§19 GENERIC-ALERT FIX 2026-09] Ripoti kamili ya kiufundi kwa console
// (function, collection, docId, requestId, timestamp) bila kumfanyia
// mtumiaji "raw Firebase error". Hutumika na vitendo vya majadiliano/SokoPay.
window.skhReportError = function skhReportError(scope, err, ctx) {
    try {
        var rec = {
            scope: scope || 'unknown',
            message: (err && err.message) || String(err || ''),
            code: (err && err.code) || null,
            stackFirst: (err && err.stack ? String(err.stack).split('\n').slice(0, 4).join(' | ') : null),
            ctx: ctx || {},
            ts: new Date().toISOString()
        };
        console.error('[skh:err]', rec);
        return rec;
    } catch (e) { return null; }
};

/* ================= [R24] GLOBAL TOAST (window.showToast) =================
 * Chat groups/discover zilitumia window.showToast kwa arifa fupi (success/info)
 * lakini hakukuwa na implimentesheni — guarded calls zote zilikuwa no-op.
 * Hii ni toast ndogo isiyozuia UI: fixed-bottom, auto-dismiss, ARIA-live.
 * Si modal; si fake state; halina effect yoyote kwenye store/screens. */
(function () {
    if (window.showToast) return;      // usibadilshwe iwapo tayari ipo (tests hu-spy)
    var host = null;
    function ensureHost() {
        if (host && document.body.contains(host)) return host;
        host = document.createElement('div');
        host.id = 'skhToastHost';
        host.setAttribute('aria-live', 'polite');
        host.style.cssText = 'position:fixed;left:50%;bottom:64px;transform:translateX(-50%);z-index:110000;display:flex;flex-direction:column;gap:8px;align-items:center;pointer-events:none;max-width:92vw;';
        document.body.appendChild(host);
        return host;
    }
    window.showToast = function (msg, kind) {
        try {
            var h = ensureHost();
            var t = document.createElement('div');
            var bg = kind === 'success' ? '#18A982' : kind === 'error' ? '#dc2626' : '#0f172a';
            t.style.cssText = 'background:' + bg + ';color:#fff;font-size:13px;font-weight:700;padding:10px 16px;border-radius:99px;box-shadow:0 8px 24px rgba(15,23,42,.28);opacity:0;transform:translateY(8px);transition:opacity .18s ease,transform .18s ease;max-width:100%;text-align:center;';
            t.textContent = String(msg || '');
            h.appendChild(t);
            requestAnimationFrame(function () { t.style.opacity = '1'; t.style.transform = 'translateY(0)'; });
            setTimeout(function () {
                t.style.opacity = '0'; t.style.transform = 'translateY(8px)';
                setTimeout(function () { try { t.remove(); } catch (e) {} }, 240);
            }, 2800);
        } catch (e) {}
    };
})();
