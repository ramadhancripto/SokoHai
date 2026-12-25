/* [IDENTITY-RECOVERY 2026-12-25] Canonical ownership core — one pure module for the
 * browser, Cloud Functions (copied to functions/shared by build-shared.js), tools and tests.
 *
 * Kanuni ya mfumo (the user's rule): EMAIL MOJA = ACCOUNT MOJA = PROFILE MOJA = IDENTITY MOJA.
 *  - Firebase UID ndio msingi wa UMILIKI wa rekodi (products/services/posts/...).
 *  - Email ni kitambulisho cha KUINGIA/kurejeshiwa tu — SI sahihi ya umiliki, na kamwe
 *    haitumiki badala ya UID kwenye authorization (firestore.rules inakataza).
 *  - Rekodi za zamani (legacy) zinaweza kubeba umiliki kwenye fields tofauti:
 *    `sellerId`, `sellerUid`, `ownerId`, `ownerUid`, `uid` (badala ya canonical `userId`),
 *    au hata email ya zamani. Moduli hii huzigawa (classify), kuzichanganya salama kwenye
 *    orodha za mmiliki (mergeOwnedListings), na kujenga patch ya reconciliation
 *    IDEMPOTENT na yenye audit trail (legacyOwnership) — bila kamwe KUFUTA rekodi,
 *    bila kubadilisha doc ID, na bila kukisia pale umiliki unapingana (conflict -> review).
 *
 * Hakuna ujuzi wa Firestore/Node hapa: functions safi (pure), zinazoweza kupimwa na
 * kutumiwa na Web na Android (WebView) vivyo hivyo.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SKHCanonicalOwnership = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var RECONCILE_VERSION = 'legacy-ownership-reconcile-v1';

  function txt(v) { return typeof v === 'string' ? v.trim() : ''; }

  /* Normalization ya email: trim + lowercase. Hii inazuia akaunti "mara mbili"
     kutoka `A@x.com` na ` a@x.com ` (test #1/#2). */
  function normalizeOwnerEmail(v) {
    return txt(v).toLowerCase();
  }

  /* Spec kwa kila collection: canonical owner field (ya sasa, inayoungwa mkono na
     firestore.rules) + legacy aliases zinazotafutwa kwenye rekodi za zamani.
     `reconcile: true` = backfill salama inaruhusiwa (set canonical field + audit stamp).
     `reconcile: false` = ripoti tu: schema ya umiliki haijathibitishwa (posts) au rekodi
     ni za kifedha (orders) — haziguziwi kiotomatiki kamwe. */
  var OWNER_SPECS = {
    products:            { canonical: 'userId',    aliases: ['sellerId', 'sellerUid', 'ownerId', 'ownerUid', 'uid'], reconcile: true },
    services:            { canonical: 'userId',    aliases: ['sellerId', 'sellerUid', 'ownerId', 'ownerUid', 'uid'], reconcile: true },
    drivers:             { canonical: 'userId',    aliases: ['sellerId', 'ownerId', 'ownerUid', 'uid'],               reconcile: true },
    transport_profiles:  { canonical: 'userId',    aliases: ['ownerId', 'ownerUid', 'uid'],                            reconcile: true },
    logistics_companies: { canonical: 'userId',    aliases: ['ownerId', 'ownerUid', 'uid'],                            reconcile: true },
    businesses:          { canonical: 'ownerUid',  aliases: ['userId', 'ownerId', 'uid'],                              reconcile: true },
    stores:              { canonical: 'ownerUid',  aliases: ['userId', 'ownerId', 'uid'],                              reconcile: true },
    stories:             { canonical: 'authorUid', aliases: ['userId', 'ownerId', 'ownerUid', 'uid'],                  reconcile: true },
    posts:               { canonical: 'authorUid', aliases: ['userId', 'sellerId', 'sellerUid', 'ownerId', 'ownerUid', 'providerId', 'uid'], reconcile: false },
    orders:              { canonical: 'sellerId',  aliases: ['sellerUid', 'ownerId', 'ownerUid', 'uid'],               reconcile: false }
  };

  /* Alias fields zinazotafutwah kwenye READS za mmiliki (query za pili). Ni chache
     kwa makusudi: sellerId ndio legacy ya kweli iliyoonekana; ownerId ya pili. */
  var DEFAULT_LEGACY_READ_FIELDS = ['sellerId', 'ownerId'];

  /* Fields za umiliki wa zamani zilizokuwa email — HAZITOLEWI ruhusa kamwe peke
     yake: hupelekwa kwa review, au kuunganishwa TU kama email iliyothibitishwa
     (emailVerified) ya Auth user inalingana na akaunti moja hasa (ctx.emailToUid
     hujengwa na server/tool kutoka akaunti zilizothibitishwa tu). */
  var EMAIL_OWNER_FIELDS = ['userEmail', 'sellerEmail', 'ownerEmail'];

  function ownerCandidates(data, spec) {
    var out = [];
    if (!data || typeof data !== 'object' || !spec) return out;
    var fields = [spec.canonical].concat(spec.aliases || []);
    // de-dupe fields (canonical rep eats in aliases occasionally)
    var seen = {};
    fields.forEach(function (field) {
      if (seen[field]) return; seen[field] = true;
      var v = txt(data[field]);
      if (v) out.push({ field: field, uid: v });
    });
    return out;
  }

  function distinctOwnerUids(data, spec) {
    var seen = {}, out = [];
    ownerCandidates(data, spec).forEach(function (c) {
      if (!seen[c.uid]) { seen[c.uid] = true; out.push(c.uid); }
    });
    return out;
  }

  function emailCandidates(data) {
    var out = [];
    if (!data || typeof data !== 'object') return out;
    EMAIL_OWNER_FIELDS.forEach(function (field) {
      var e = normalizeOwnerEmail(data[field]);
      if (e) out.push({ field: field, email: e });
    });
    return out;
  }

  /* classifyRecordOwnership(data, spec, ctx)
     ctx: { validUids: Set/array|null (Auth UIDs zilizopo), emailToUid: {normEmail: uid}|null }
     Returns: { status, canonicalUid, via, candidates, distinctUids, emailCandidates }
     status: 'canonical' | 'legacy_single' | 'email_single' | 'conflict' | 'unknown_uid' | 'missing'
     - conflict: fields mbili+ za umiliki zinasema watu tofauti -> REVIEW ya kibinadamu, kamwe usiguze.
     - unknown_uid: UID moja tu lakini haipo tena kwenye Auth -> haiwezi kuthibitishwa -> REVIEW.
     - missing: hakuna UID yoyote; email (kama ipo) haijathibitishwa/haijulikani -> REVIEW.
     - email_single: hakuna UID, lakini email ILIOBITISHA ya Auth = akaunti moja hasa. */
  function classifyRecordOwnership(data, spec, ctx) {
    ctx = ctx || {};
    var candidates = ownerCandidates(data, spec);
    var distinct = [];
    var seen = {};
    candidates.forEach(function (c) { if (!seen[c.uid]) { seen[c.uid] = true; distinct.push(c.uid); } });
    var emails = emailCandidates(data);
    var result = {
      status: 'missing', canonicalUid: null, via: null,
      candidates: candidates, distinctUids: distinct, emailCandidates: emails
    };
    if (distinct.length > 1) { result.status = 'conflict'; return result; }
    if (distinct.length === 1) {
      var uid = distinct[0];
      var valid = ctx.validUids ? (typeof ctx.validUids.has === 'function' ? ctx.validUids.has(uid) : ctx.validUids.indexOf(uid) !== -1) : true;
      if (!valid) { result.status = 'unknown_uid'; return result; }
      result.canonicalUid = uid;
      if (txt(data[spec.canonical]) === uid) { result.status = 'canonical'; result.via = 'canonicalField'; }
      else { result.status = 'legacy_single'; result.via = 'legacyField'; }
      return result;
    }
    // Hakuna UID kabisa — angalia email zilizothibitishwa (server hujenga ramani hii)
    if (emails.length && ctx.emailToUid) {
      var resolvedSeen = {}, resolved = [];
      emails.forEach(function (ec) {
        var u = ctx.emailToUid[ec.email];
        if (u && !resolvedSeen[u]) { resolvedSeen[u] = true; resolved.push(u); }
      });
      if (resolved.length === 1) {
        result.status = 'email_single'; result.canonicalUid = resolved[0]; result.via = 'verifiedEmail';
        return result;
      }
      if (resolved.length > 1) { result.status = 'conflict'; result.via = 'verifiedEmail'; return result; }
    }
    return result;
  }

  /* buildReconcilePatch(data, spec, classification, meta) -> patch (merge update) au null.
     IDEMPOTENT: rekodi iliyokwisharekebishwa (canonical field tayari = canonicalUid NA
     legacyOwnership yenyewe inakutana) inarudisha null — kuendesha mara mbili hakuzalishi
     nakala wala hakubadilisha chochote (test #9). Asili ya fields za zamani huhifadhiwa
     ndani ya legacyOwnership.previousValues (audit trail); doc ID haibadiliki kamwe.
     Conflict/unknown/missing -> null (lazima iende review queue, kamwe usikisie). */
  function buildReconcilePatch(data, spec, classification, meta) {
    meta = meta || {};
    if (!spec || !classification || !classification.canonicalUid) return null;
    var uid = classification.canonicalUid;
    var alreadyStamped = data && data.legacyOwnership && typeof data.legacyOwnership === 'object'
      && txt(data.legacyOwnership.canonicalUid) === uid
      && txt(data[spec.canonical]) === uid;
    if (alreadyStamped) return null;

    var previousValues = {};
    (classification.candidates || []).forEach(function (c) {
      if (c.field !== spec.canonical) previousValues[c.field] = c.uid;
    });
    (classification.emailCandidates || []).forEach(function (ec) {
      previousValues[ec.field] = ec.email;
    });
    if (data && txt(data[spec.canonical]) && txt(data[spec.canonical]) !== uid) return null; // ulinzi wa ziada

    var patch = {};
    if (txt(data && data[spec.canonical]) !== uid) patch[spec.canonical] = uid;
    patch.legacyOwnership = {
      canonicalUid: uid,
      canonicalField: spec.canonical,
      via: classification.via || null,
      sourceFields: (classification.candidates || []).map(function (c) { return c.field; }),
      previousValues: previousValues,
      reconciledAt: meta.nowIso || new Date().toISOString(),
      reconciledBy: meta.by || RECONCILE_VERSION
    };
    return patch;
  }

  /* mergeOwnedListings(rows, uid, spec)
     rows: [{id, data}] kutoka maswali ya fields tofauti (canonical + legacy aliases).
     Inarudisha orodha ya mmiliki: imeondolewa duplicate kwa id (canonical row
     inashinda), rekodi za mtu mwingine au zenye umiliki unaopingana ZINATENGA
     (hazionekani kamwe kama "zangu" — test #8), na rekodi zisizo na kitambulisho
     chochote cha umiliki hazidhaniwi kuwa za mtu yeyote. READ-ONLY: hakuna uandikaji. */
  function mergeOwnedListings(rows, uid, spec) {
    var me = txt(uid);
    if (!me || !spec || !Array.isArray(rows)) return [];
    var byId = {};
    rows.forEach(function (row) {
      if (!row || !row.id) return;
      var data = row.data && typeof row.data === 'object' ? row.data : {};
      var cands = ownerCandidates(data, spec);
      if (!cands.length) return;
      for (var i = 0; i < cands.length; i++) { if (cands[i].uid !== me) return; }
      var clean = Object.assign({}, data, { id: row.id });
      var existing = byId[row.id];
      if (!existing) { byId[row.id] = clean; return; }
      // canonical row inashinda legacy row ya hati ileile
      if (txt(data[spec.canonical]) === me && txt(existing[spec.canonical]) !== me) {
        byId[row.id] = clean;
      }
    });
    return Object.keys(byId).map(function (k) { return byId[k]; });
  }

  /* mergeListingsForOwners(rows, ownerUids, spec)
     Rows kutoka maswali ya 'in' ya wamiliki WENGI (kikundi, followed sellers):
     dedupe kwa id, na rekodi hukubaliwa TU kama watambulishi wake wote wa umiliki
     wako ndani ya seti ya wamiliki wanaotarajiwa — rekodi yenye umiliki unaopingana
     au wa mtu nje ya seti hutengwa. ownerUids: array au Set. */
  function mergeListingsForOwners(rows, ownerUids, spec) {
    if (!spec || !Array.isArray(rows)) return [];
    var owners = {};
    (ownerUids && typeof ownerUids.forEach === 'function' ? ownerUids : []).forEach(function (u) {
      var t = txt(u); if (t) owners[t] = true;
    });
    if (!Object.keys(owners).length) return [];
    var byId = {};
    rows.forEach(function (row) {
      if (!row || !row.id) return;
      var data = row.data && typeof row.data === 'object' ? row.data : {};
      var cands = ownerCandidates(data, spec);
      if (!cands.length) return;
      for (var i = 0; i < cands.length; i++) { if (!owners[cands[i].uid]) return; }
      var clean = Object.assign({}, data, { id: row.id });
      var existing = byId[row.id];
      if (!existing) { byId[row.id] = clean; return; }
      if (txt(data[spec.canonical]) && txt(existing[spec.canonical]) !== txt(data[spec.canonical])) {
        byId[row.id] = clean;
      }
    });
    return Object.keys(byId).map(function (k) { return byId[k]; });
  }

  /* legacyReadFieldsFor(spec, requested): fields za legacy zinazofaa kuulizwa kwenye
     reads za "bidhaa/huduma zangu". Chaguo-msingi: sellerId + ownerId (zilizopo kwenye spec). */
  function legacyReadFieldsFor(spec, requested) {
    if (!spec) return [];
    var base = Array.isArray(requested) && requested.length ? requested : DEFAULT_LEGACY_READ_FIELDS;
    return base.filter(function (f) { return f !== spec.canonical && (spec.aliases || []).indexOf(f) !== -1; });
  }

  return {
    RECONCILE_VERSION: RECONCILE_VERSION,
    OWNER_SPECS: OWNER_SPECS,
    DEFAULT_LEGACY_READ_FIELDS: DEFAULT_LEGACY_READ_FIELDS,
    EMAIL_OWNER_FIELDS: EMAIL_OWNER_FIELDS,
    normalizeOwnerEmail: normalizeOwnerEmail,
    ownerCandidates: ownerCandidates,
    distinctOwnerUids: distinctOwnerUids,
    emailCandidates: emailCandidates,
    classifyRecordOwnership: classifyRecordOwnership,
    buildReconcilePatch: buildReconcilePatch,
    mergeOwnedListings: mergeOwnedListings,
    mergeListingsForOwners: mergeListingsForOwners,
    legacyReadFieldsFor: legacyReadFieldsFor
  };
});
