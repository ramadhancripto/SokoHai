/**
 * SokoHai — Admin Authority (server-only privileged actions)
 * [REPAIR 2026-10] Phase 2 / Phase 6.
 *
 * Every privileged change goes through these callables. Each one:
 *   1. checks the caller's role on the SERVER (custom claims / verified email);
 *   2. requires a written reason where the action affects another person;
 *   3. writes a permanent, append-only record to `admin_audit_log`
 *      (Firestore rules: read admin, write server only).
 *
 * Roles
 *   superAdmin : claim superAdmin:true, or a VERIFIED email in SUPER_ADMIN_EMAILS
 *                (falls back to ADMIN_EMAILS when SUPER_ADMIN_EMAILS is unset).
 *   admin      : claim admin:true / role:'admin', or a VERIFIED email in ADMIN_EMAILS.
 *   Only a superAdmin can grant or remove admin rights.
 */
'use strict';

const { HttpsError } = require('firebase-functions/v2/https');
const { onCall, logBestEffort } = require('./errors'); // [SRV-10] same onCall, wrapped in the shared error contract
const authz = require('./authz'); // [SRV-09] single admin policy
const admin = require('firebase-admin');
const crypto = require('crypto');

const REGION = 'europe-west1';
const db = () => admin.firestore();
const FieldValue = () => admin.firestore.FieldValue;

function emailsFrom(name) {
    return String(process.env[name] || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
}
function tokenOf(req) { return (req && req.auth && req.auth.token) || {}; }
function verifiedEmail(req) {
    const t = tokenOf(req);
    return (t.email && t.email_verified === true) ? String(t.email).toLowerCase() : '';
}
// [SRV-09] the policy lives in authz.js (same rules as before); kept as local names for this module.
function isSuperAdmin(req) { return !!(req && req.auth) && authz.isSuperAdmin(req); }
function isAdmin(req) { return !!(req && req.auth) && authz.isAdmin(req); }
async function requireAdmin(req, permission, action, target) {
    if (!req || !req.auth) throw new HttpsError('unauthenticated', 'Login inahitajika.');
    const allowed = permission ? authz.hasPermission(req, permission) : isAdmin(req);
    if (!allowed) {
        await recordDenied(req, action || 'ADMIN_ACTION_DENIED', target, permission || 'admin');
        throw new HttpsError('permission-denied', 'Admin pekee.');
    }
    return req.auth;
}
async function recordDenied(req, action, target, permission) {
    if (!req || !req.auth) return;
    const details = { permission, reason: 'Ruhusa haitoshi.' };
    await writeAudit(req, action, target, details, null, 'denied');
    await securityEvent('ADMIN_PERMISSION_DENIED', { uid: req.auth.uid, action, target: target || null, permission });
}
async function requirePermission(req, permission, action, target) {
    if (!req || !req.auth) throw new HttpsError('unauthenticated', 'Login inahitajika.');
    if (!authz.hasPermission(req, permission)) {
        await recordDenied(req, action || 'ADMIN_ACTION_DENIED', target, permission);
        throw new HttpsError('permission-denied', 'Huna ruhusa ya kufanya hatua hii.');
    }
    return req.auth;
}
async function requireSuperAdmin(req, action, target) {
    if (!req || !req.auth) throw new HttpsError('unauthenticated', 'Login inahitajika.');
    if (!isSuperAdmin(req)) {
        await recordDenied(req, action || 'SUPER_ADMIN_ACTION_DENIED', target, 'superAdmin');
        throw new HttpsError('permission-denied', 'Super Admin pekee.');
    }
    return req.auth;
}
async function requireMfa(req, action, target) {
    const secondFactor = tokenOf(req).firebase && tokenOf(req).firebase.sign_in_second_factor;
    if (typeof secondFactor === 'string' && secondFactor.length > 0) return req.auth;
    await recordDenied(req, action || 'ADMIN_MFA_REQUIRED', target, 'mfa');
    throw new HttpsError('failed-precondition', 'Thibitisha kuingia kwa MFA kabla ya hatua hii.');
}
function cleanId(v, name) {
    const s = String(v || '').trim();
    if (!s || s.indexOf('/') !== -1 || s.length > 200) throw new HttpsError('invalid-argument', (name || 'id') + ' si sahihi.');
    return s;
}
function requireReason(v, min) {
    const r = String(v || '').trim();
    if (r.length < (min || 5)) throw new HttpsError('invalid-argument', 'Andika sababu (angalau herufi ' + (min || 5) + ').');
    return r.slice(0, 500);
}

/* Append-only audit record. `t` = transaction (optional). */
function auditEntry(req, action, target, details, result) {
    const t = tokenOf(req);
    return {
        action: String(action),
        actorUid: (req && req.auth && req.auth.uid) || 'system',
        actorEmail: t.email || null,
        actorRole: authz.roleOf(req) || 'user',
        target: target || null,
        details: details || {},
        result: result || 'success',
        createdAt: new Date().toISOString()
    };
}
async function writeAudit(req, action, target, details, t, result) {
    const ref = db().collection('admin_audit_log').doc();
    const entry = auditEntry(req, action, target, details, result);
    if (t) t.set(ref, entry); else await ref.set(entry);
    return ref.id;
}
async function securityEvent(kind, details) {
    try {
        await db().collection('security_events').add({ kind: String(kind), details: details || {}, createdAt: new Date().toISOString() });
    } catch (e) { logBestEffort('admin-authority:83', e); /* never block the main action */ }
}

// users/{uid} or the legacy doc where uid == uid.
async function userDocFor(uid) {
    if (!uid) return null;
    const direct = await db().doc('users/' + uid).get();
    if (direct.exists) return { id: direct.id, ref: direct.ref, data: direct.data() || {} };
    const q = await db().collection('users').where('uid', '==', uid).limit(1).get();
    if (q.empty) return null;
    return { id: q.docs[0].id, ref: q.docs[0].ref, data: q.docs[0].data() || {} };
}
async function mergeClaims(uid, patch) {
    const u = await admin.auth().getUser(uid);
    const claims = Object.assign({}, u.customClaims || {}, patch);
    Object.keys(claims).forEach(k => { if (claims[k] === null || claims[k] === undefined || claims[k] === false) delete claims[k]; });
    await admin.auth().setCustomUserClaims(uid, claims);
    return claims;
}
async function notify(userId, title, body, type) {
    try {
        await db().collection('notifications').add({ userId, title, body, type: type || 'admin', createdAt: new Date().toISOString(), read: false });
    } catch (e) { logBestEffort('admin-authority:105', e); /* optional */ }
}

/* ------------------------------------------------------------------
 * AGENTS
 * ---------------------------------------------------------------- */
async function newAgentCode() {
    for (let i = 0; i < 8; i++) {
        const code = 'AGT-' + crypto.randomInt(100000, 999999);
        const q = await db().collection('users').where('myAgentCode', '==', code).limit(1).get();
        if (q.empty) return code;
    }
    throw new HttpsError('internal', 'Imeshindwa kutengeneza namba ya wakala ya kipekee.');
}

const adminApproveAgent = onCall({ region: REGION }, async (req) => {
    await requireAdmin(req, 'marketplace.manage', 'AGENT_APPROVE', req.data && req.data.agentDocId);
    await requireMfa(req, 'AGENT_APPROVE', req.data && req.data.agentDocId);
    const d = req.data || {};
    const agentDocId = cleanId(d.agentDocId, 'agentDocId');
    const agentRef = db().doc('agents/' + agentDocId);
    const snap = await agentRef.get();
    if (!snap.exists) throw new HttpsError('not-found', 'Ombi la wakala halipo.');
    const ag = snap.data() || {};
    const applicantUid = String(ag.userId || '');
    if (!applicantUid) throw new HttpsError('failed-precondition', 'Ombi halina mwombaji (userId).');
    if (applicantUid === req.auth.uid && !isSuperAdmin(req)) {
        await recordDenied(req, 'AGENT_SELF_APPROVAL_DENIED', { kind: 'agent', agentDocId, uid: applicantUid }, 'marketplace.manage');
        throw new HttpsError('permission-denied', 'Admin hawezi kujiidhinisha mwenyewe kuwa wakala.');
    }
    const feeRequired = d.feeWaived === true ? false : (await feeRequiredFor('agent_registration'));
    // isPaid is server-written (paymentFulfill verifies PesaPal); a browser-set
    // feeWaived/paymentStatus is ignored. Only an admin may waive (d.feeWaived).
    if (feeRequired && !(ag.isPaid === true && ag.verifiedPaymentRef)) {
        throw new HttpsError('failed-precondition', 'Ada ya usajili wa wakala haijathibitishwa na server.');
    }
    const user = await userDocFor(applicantUid);
    if (!user) throw new HttpsError('not-found', 'Akaunti ya mwombaji haipatikani.');
    // A legacy approval without approvedBy is re-stamped (admin re-verification, B-03).
    if (ag.status === 'approved' && ag.approvedBy && user.data.isApprovedAgent === true && user.data.agentApprovedBy) {
        return { ok: true, already: true, agentCode: ag.agentCode || user.data.myAgentCode || null };
    }
    const code = ag.agentCode || user.data.myAgentCode || await newAgentCode();
    const now = new Date().toISOString();
    await db().runTransaction(async (t) => {
        t.update(agentRef, {
            status: 'approved', agentCode: code, approvedAt: now, approvedBy: req.auth.uid,
            feeWaived: d.feeWaived === true
        });
        t.update(user.ref, {
            isApprovedAgent: true, myAgentCode: code, agentStatus: 'approved',
            agentApprovedAt: now, agentApprovedBy: req.auth.uid
        });
        await writeAudit(req, 'AGENT_APPROVED', { kind: 'agent', agentDocId, uid: applicantUid },
            { agentCode: code, feeWaived: d.feeWaived === true, note: String(d.note || '').slice(0, 300) }, t);
    });
    try { await mergeClaims(applicantUid, { agent: true }); } catch (e) { logBestEffort('admin-authority:159', e); /* claim optional; Firestore flag is authoritative */ }
    await notify(applicantUid, 'Hongera! Umeidhinishwa kuwa Wakala',
        'Sasa wewe ni Wakala Rasmi wa SokoHai. Namba yako ni ' + code + '.', 'agent');
    return { ok: true, agentCode: code };
});

const adminRejectAgent = onCall({ region: REGION }, async (req) => {
    await requireAdmin(req, 'marketplace.manage', 'AGENT_REJECT', req.data && req.data.agentDocId);
    await requireMfa(req, 'AGENT_REJECT', req.data && req.data.agentDocId);
    const d = req.data || {};
    const agentDocId = cleanId(d.agentDocId, 'agentDocId');
    const reason = requireReason(d.reason, 5);
    const agentRef = db().doc('agents/' + agentDocId);
    const snap = await agentRef.get();
    if (!snap.exists) throw new HttpsError('not-found', 'Ombi la wakala halipo.');
    const ag = snap.data() || {};
    const now = new Date().toISOString();
    await db().runTransaction(async (t) => {
        t.update(agentRef, { status: 'rejected', rejectReason: reason, rejectedAt: now, rejectedBy: req.auth.uid });
        await writeAudit(req, 'AGENT_REJECTED', { kind: 'agent', agentDocId, uid: ag.userId || null }, { reason }, t);
    });
    if (ag.userId) await notify(ag.userId, 'Ombi la uwakala halikukubaliwa', 'Sababu: ' + reason, 'agent');
    return { ok: true };
});

/* Suspend or reinstate an approved agent (keeps the history). */
const adminSetAgentStatus = onCall({ region: REGION }, async (req) => {
    await requireAdmin(req, 'marketplace.manage', 'AGENT_STATUS_CHANGE', req.data && req.data.uid);
    await requireMfa(req, 'AGENT_STATUS_CHANGE', req.data && req.data.uid);
    const d = req.data || {};
    const uid = cleanId(d.uid, 'uid');
    const status = String(d.status || '');
    if (['approved', 'suspended', 'revoked'].indexOf(status) === -1) throw new HttpsError('invalid-argument', 'Hali si sahihi.');
    const reason = requireReason(d.reason, 5);
    const user = await userDocFor(uid);
    if (!user) throw new HttpsError('not-found', 'Mtumiaji hapatikani.');
    const now = new Date().toISOString();
    const agentsQ = await db().collection('agents').where('userId', '==', uid).limit(20).get();
    await db().runTransaction(async (t) => {
        const up = { isApprovedAgent: status === 'approved', agentStatus: status, agentStatusAt: now, agentStatusBy: req.auth.uid };
        // [REPAIR 2026-10 B-03] a (re)approval is stamped by the acting admin.
        if (status === 'approved') { up.agentApprovedBy = req.auth.uid; up.agentApprovedAt = now; }
        t.update(user.ref, up);
        agentsQ.forEach(a => t.update(a.ref, Object.assign({ status: status === 'approved' ? 'approved' : status, statusReason: reason, statusAt: now },
            status === 'approved' ? { approvedBy: req.auth.uid, approvedAt: now } : {})));
        await writeAudit(req, 'AGENT_STATUS_' + status.toUpperCase(), { kind: 'agent', uid }, { reason }, t);
    });
    try { await mergeClaims(uid, { agent: status === 'approved' ? true : null }); } catch (e) { logBestEffort('adminSetAgentStatus.mergeClaims', e); }
    await notify(uid, 'Hali ya uwakala imebadilika', 'Hali mpya: ' + status + '. Sababu: ' + reason, 'agent');
    return { ok: true };
});

/* ------------------------------------------------------------------
 * ACCOUNTS AND ROLES
 * ---------------------------------------------------------------- */
const adminSetAccountStatus = onCall({ region: REGION }, async (req) => {
    await requireAdmin(req, 'security.manage', 'ACCOUNT_STATUS_CHANGE', req.data && req.data.uid);
    await requireMfa(req, 'ACCOUNT_STATUS_CHANGE', req.data && req.data.uid);
    const d = req.data || {};
    const uid = cleanId(d.uid, 'uid');
    const status = String(d.status || '');
    if (['active', 'suspended'].indexOf(status) === -1) throw new HttpsError('invalid-argument', 'Hali si sahihi (active/suspended).');
    const reason = requireReason(d.reason, 5);
    if (uid === req.auth.uid) {
        await recordDenied(req, 'ACCOUNT_SELF_STATUS_CHANGE_DENIED', { kind: 'user', uid }, 'security.manage');
        throw new HttpsError('failed-precondition', 'Huwezi kusimamisha akaunti yako mwenyewe.');
    }
    // Only a super admin may suspend another admin.
    let target = null;
    try { target = await admin.auth().getUser(uid); } catch (e) { target = null; }
    const tc = (target && target.customClaims) || {};
    if ((tc.admin || tc.superAdmin || authz.ADMIN_ROLE_PERMISSIONS[tc.role] || tc.role === 'admin') && !isSuperAdmin(req)) {
        await recordDenied(req, 'ADMIN_ACCOUNT_STATUS_CHANGE_DENIED', { kind: 'user', uid }, 'superAdmin');
        throw new HttpsError('permission-denied', 'Super Admin pekee anaweza kusimamisha admin.');
    }
    if (target) {
        await admin.auth().updateUser(uid, { disabled: status === 'suspended' });
        if (status === 'suspended') await admin.auth().revokeRefreshTokens(uid);
    }
    const user = await userDocFor(uid);
    const now = new Date().toISOString();
    await db().runTransaction(async (t) => {
        if (user) t.update(user.ref, {
            accountStatus: status, isSuspended: status === 'suspended',
            suspendReason: status === 'suspended' ? reason : null,
            suspendedAt: status === 'suspended' ? now : null, suspendedBy: status === 'suspended' ? req.auth.uid : null
        });
        await writeAudit(req, status === 'suspended' ? 'ACCOUNT_SUSPENDED' : 'ACCOUNT_RESTORED', { kind: 'user', uid }, { reason }, t);
    });
    return { ok: true, authUpdated: !!target };
});

/* Grant/remove admin rights. Super admin only. */
const adminSetRole = onCall({ region: REGION }, async (req) => {
    await requireSuperAdmin(req, 'ROLE_SET', req.data && req.data.uid);
    await requireMfa(req, 'ROLE_SET', req.data && req.data.uid);
    const d = req.data || {};
    const uid = cleanId(d.uid, 'uid');
    const role = String(d.role || '');
    const validRoles = ['superAdmin', 'financeAdmin', 'marketplaceAdmin', 'customerSupportAdmin', 'moderationAdmin', 'securityAdmin', 'admin', 'none'];
    if (!validRoles.includes(role)) throw new HttpsError('invalid-argument', 'role si sahihi.');
    const reason = requireReason(d.reason, 5);
    if (uid === req.auth.uid && role === 'none') {
        await recordDenied(req, 'ROLE_SELF_REMOVAL_DENIED', { kind: 'user', uid }, 'roles.manage');
        throw new HttpsError('failed-precondition', 'Huwezi kujiondolea cheo mwenyewe.');
    }
    let target;
    try { target = await admin.auth().getUser(uid); } catch (e) { throw new HttpsError('not-found', 'Akaunti ya Auth haipatikani.'); }
    if (role !== 'none' && target.emailVerified !== true) {
        await recordDenied(req, 'ROLE_UNVERIFIED_ACCOUNT_DENIED', { kind: 'user', uid }, 'verified-email');
        throw new HttpsError('failed-precondition', 'Email ya akaunti hii haijathibitishwa. Admin lazima awe na email iliyothibitishwa.');
    }
    const claims = await mergeClaims(uid, {
        admin: role === 'admin' || role === 'superAdmin' ? true : null,
        superAdmin: role === 'superAdmin' ? true : null,
        role: role === 'none' ? null : role
    });
    await admin.auth().revokeRefreshTokens(uid); // the new role applies at next sign-in
    await writeAudit(req, 'ROLE_SET', { kind: 'user', uid, email: target.email || null }, { role, reason });
    await securityEvent('ROLE_CHANGED', { uid, role, by: req.auth.uid });
    return { ok: true, claims };
});

/* Verification of sellers, drivers, service and transport providers. */
const VERIFY_TARGETS = {
    seller:   { collection: 'users', field: 'sellerVerified' },
    driver:   { collection: 'drivers', field: 'verified' },
    transport:{ collection: 'transport_profiles', field: 'verified' },
    logistics:{ collection: 'logistics_companies', field: 'verified' },
    service:  { collection: 'services', field: 'providerVerified' }
};
const adminSetVerification = onCall({ region: REGION }, async (req) => {
    await requireAdmin(req, 'marketplace.manage', 'SELLER_PROVIDER_VERIFICATION', req.data && req.data.id);
    await requireMfa(req, 'SELLER_PROVIDER_VERIFICATION', req.data && req.data.id);
    const d = req.data || {};
    const kind = String(d.kind || '');
    const spec = VERIFY_TARGETS[kind];
    if (!spec) throw new HttpsError('invalid-argument', 'kind: ' + Object.keys(VERIFY_TARGETS).join(' | '));
    const id = cleanId(d.id, 'id');
    const verified = d.verified === true;
    const reason = requireReason(d.reason, 3);
    let ref = db().doc(spec.collection + '/' + id);
    if (spec.collection === 'users') {
        const u = await userDocFor(id);
        if (!u) throw new HttpsError('not-found', 'Mtumiaji hapatikani.');
        ref = u.ref;
    }
    const snap = await ref.get();
    if (!snap.exists) throw new HttpsError('not-found', 'Rekodi haipatikani.');
    const now = new Date().toISOString();
    await db().runTransaction(async (t) => {
        const patch = { [spec.field]: verified, verificationStatus: verified ? 'verified' : 'rejected', verifiedAt: now, verifiedBy: req.auth.uid, verificationNote: reason };
        if (spec.collection === 'users') patch.isVerified = verified;
        t.update(ref, patch);
        await writeAudit(req, verified ? 'VERIFIED' : 'VERIFICATION_REMOVED', { kind, id }, { reason }, t);
    });
    const owner = (snap.data() || {}).userId || (snap.data() || {}).uid || (spec.collection === 'users' ? id : null);
    if (owner) await notify(owner, verified ? 'Umethibitishwa' : 'Uthibitisho umeondolewa', 'Aina: ' + kind + '. ' + reason, 'verification');
    return { ok: true };
});

/* [REMEDIATION 2026-11 R9] Trust badges — four DISTINCT badges, never mixed.
 *   account            Verified Account / Business   users/{uid} | businesses/{id}
 *   supplier           Verified Supplier             users/{uid}
 *   product_inspection Inspected Product             products/{id}
 *   transaction        Verified Transaction          orders/{id} (completed orders only)
 * Every change is server-only, needs a written reason, and grant/reinstate need an
 * evidence reference. The badge record (trust_badges/{id}) keeps status, evidence,
 * verifier and timestamps; trust_badges/{id}/history is append-only; admin_audit_log
 * records the action. The target only carries a public projection
 * trust.<badge> = { status, since, badgeId } — no evidence in public. An account or
 * supplier badge says nothing about every product of that seller being genuine.
 */
const TRUST_BADGES = Object.freeze({
    account: { label: 'Akaunti / Biashara imethibitishwa', targets: { user: 'users', business: 'businesses' } },
    supplier: { label: 'Supplier aliyethibitishwa', targets: { user: 'users' } },
    product_inspection: { label: 'Bidhaa imekaguliwa', targets: { product: 'products' } },
    transaction: { label: 'Muamala umethibitishwa', targets: { order: 'orders' } }
});
const TRUST_STATUS_AFTER = Object.freeze({ grant: 'active', suspend: 'suspended', reinstate: 'active', revoke: 'revoked' });
/* Pure: allowed transitions. null = nothing yet. */
function trustTransition(current, action) {
    const cur = current || null;
    if (action === 'grant') return (cur === null || cur === 'revoked') ? 'active' : null;
    if (action === 'suspend') return cur === 'active' ? 'suspended' : null;
    if (action === 'reinstate') return cur === 'suspended' ? 'active' : null;
    if (action === 'revoke') return (cur === 'active' || cur === 'suspended') ? 'revoked' : null;
    return null;
}
const adminSetTrustBadge = onCall({ region: REGION }, async (req) => {
    await requireAdmin(req, 'moderation.manage', 'TRUST_BADGE_CHANGE', req.data && req.data.targetId);
    await requireMfa(req, 'TRUST_BADGE_CHANGE', req.data && req.data.targetId);
    const d = req.data || {};
    const badge = String(d.badge || '');
    const spec = TRUST_BADGES[badge];
    if (!spec) throw new HttpsError('invalid-argument', 'badge: ' + Object.keys(TRUST_BADGES).join(' | '));
    const targetType = String(d.targetType || Object.keys(spec.targets)[0]);
    const col = spec.targets[targetType];
    if (!col) throw new HttpsError('invalid-argument', 'targetType kwa ' + badge + ': ' + Object.keys(spec.targets).join(' | '));
    const action = String(d.action || '');
    if (!TRUST_STATUS_AFTER[action]) throw new HttpsError('invalid-argument', 'action: grant | suspend | reinstate | revoke');
    const reason = requireReason(d.reason, 5);
    const evidenceRef = String(d.evidenceRef || '').trim().slice(0, 300);
    if ((action === 'grant' || action === 'reinstate') && evidenceRef.length < 3) {
        throw new HttpsError('invalid-argument', 'Weka evidenceRef (kumbukumbu ya ushahidi: namba ya ukaguzi, faili, ripoti).');
    }
    let ref, data, targetId = cleanId(d.targetId, 'targetId');
    if (col === 'users') {
        const u = await userDocFor(targetId);
        if (!u) throw new HttpsError('not-found', 'Mtumiaji hapatikani.');
        ref = u.ref; data = u.data; targetId = String(u.data.uid || u.id);
    } else {
        ref = db().doc(col + '/' + targetId);
        const snap = await ref.get();
        if (!snap.exists) throw new HttpsError('not-found', 'Rekodi haipatikani.');
        data = snap.data() || {};
    }
    if (badge === 'transaction' && action === 'grant' && String(data.status || '').toLowerCase() !== 'completed') {
        throw new HttpsError('failed-precondition', 'Muamala unathibitishwa tu baada ya oda kukamilika.');
    }
    const ownerUid = col === 'users' ? targetId : String(data.userId || data.ownerUid || data.sellerId || '');
    const badgeId = badge + '__' + targetType + '__' + targetId;
    const badgeRef = db().doc('trust_badges/' + badgeId);
    const now = new Date().toISOString();
    let next = null;
    await db().runTransaction(async (t) => {
        const bs = await t.get(badgeRef);
        const cur = bs.exists ? (bs.data() || {}).status : null;
        next = trustTransition(cur, action);
        if (!next) throw new HttpsError('failed-precondition', 'Hatua "' + action + '" hairuhusiwi kutoka hali "' + (cur || 'hakuna') + '".');
        const rec = {
            badge, label: spec.label, targetCollection: col, targetType, targetId, ownerUid,
            status: next, updatedAt: now, updatedBy: req.auth.uid, lastReason: reason
        };
        if (action === 'grant' || action === 'reinstate') Object.assign(rec, { evidenceRef, verifiedBy: req.auth.uid, verifiedAt: now });
        if (!bs.exists) rec.createdAt = now;
        t.set(badgeRef, rec, { merge: true });
        t.set(badgeRef.collection('history').doc(), { action, status: next, from: cur, evidenceRef: evidenceRef || null, reason, by: req.auth.uid, at: now });
        t.update(ref, { ['trust.' + badge]: { status: next, since: now, badgeId } });
        await writeAudit(req, 'TRUST_BADGE_' + action.toUpperCase(), { kind: badge, collection: col, id: targetId }, { reason, evidenceRef: evidenceRef || null, status: next }, t);
    });
    if (ownerUid) await notify(ownerUid, spec.label + ': ' + next, reason, 'verification').catch(() => {});
    return { ok: true, badgeId, status: next };
});

/* Hide or restore a listing (product/service) — moderation. */
const adminModerateListing = onCall({ region: REGION }, async (req) => {
    await requireAdmin(req, 'moderation.manage', 'LISTING_MODERATION', req.data && req.data.id);
    await requireMfa(req, 'LISTING_MODERATION', req.data && req.data.id);
    const d = req.data || {};
    const col = String(d.collection || '');
    if (['products', 'services'].indexOf(col) === -1) throw new HttpsError('invalid-argument', 'collection: products | services');
    const id = cleanId(d.id, 'id');
    const action = String(d.action || '');
    if (['hide', 'restore'].indexOf(action) === -1) throw new HttpsError('invalid-argument', 'action: hide | restore');
    const reason = requireReason(d.reason, 5);
    const ref = db().doc(col + '/' + id);
    const snap = await ref.get();
    if (!snap.exists) throw new HttpsError('not-found', 'Tangazo halipo.');
    const now = new Date().toISOString();
    await db().runTransaction(async (t) => {
        t.update(ref, { adminHidden: action === 'hide', moderationStatus: action === 'hide' ? 'hidden' : 'active', moderatedAt: now, moderatedBy: req.auth.uid,
            publicationStatus: action === 'hide' ? 'archived' : ((snap.data() || {}).publicationStatus === 'archived' ? 'published' : ((snap.data() || {}).publicationStatus || 'published')) });
        await writeAudit(req, 'LISTING_' + action.toUpperCase(), { kind: col, id }, { reason }, t);
    });
    const owner = (snap.data() || {}).userId;
    if (owner) await notify(owner, action === 'hide' ? 'Tangazo lako limefichwa' : 'Tangazo lako limerudishwa', 'Sababu: ' + reason, 'moderation');
    return { ok: true };
});

/* [REPAIR 2026-10 Phase 6] Escrow release policy + feature flags.
 * Super admin only, written reason, permanent audit record (before/after).
 * Numbers are hours; null/0 switches that automatic step OFF (manual only). */
const ESCROW_KEYS = { autoReleaseAfterDeliveryHours: [1, 720], linkAutoReleaseHours: [1, 720], disputeWindowHours: [1, 720], deliveryCodeTtlHours: [1, 720] };
const FEATURE_KEYS = ['chatGroupOrders'];
const adminSetEscrowPolicy = onCall({ region: REGION }, async (req) => {
    await requireSuperAdmin(req, 'ESCROW_POLICY_SET', 'system/config');
    await requireMfa(req, 'ESCROW_POLICY_SET', 'system/config');
    const d = req.data || {};
    const reason = requireReason(d.reason, 10);
    const escrowIn = d.escrow || {}, featuresIn = d.features || {};
    const patch = {}, after = {};
    for (const k of Object.keys(escrowIn)) {
        if (!ESCROW_KEYS[k]) throw new HttpsError('invalid-argument', 'Mpangilio usiojulikana: ' + k);
        const v = escrowIn[k];
        if (v === null || v === 0 || v === '') { patch['escrow.' + k] = null; after[k] = null; continue; }
        const n = Number(v); const [lo, hi] = ESCROW_KEYS[k];
        if (!Number.isFinite(n) || n < lo || n > hi) throw new HttpsError('invalid-argument', k + ' lazima iwe kati ya ' + lo + ' na ' + hi + ' (saa).');
        patch['escrow.' + k] = Math.round(n); after[k] = Math.round(n);
    }
    for (const k of Object.keys(featuresIn)) {
        if (FEATURE_KEYS.indexOf(k) === -1) throw new HttpsError('invalid-argument', 'Feature isiyojulikana: ' + k);
        // Chat-group orders have no server engine yet: they cannot be switched on.
        if (k === 'chatGroupOrders' && featuresIn[k] === true) throw new HttpsError('failed-precondition', 'Oda za Pamoja za makundi bado hazina injini ya server; haziwezi kuwashwa.');
        patch['features.' + k] = featuresIn[k] === true; after['features.' + k] = featuresIn[k] === true;
    }
    if (!Object.keys(patch).length) throw new HttpsError('invalid-argument', 'Hakuna mabadiliko.');
    const ref = db().doc('system/config');
    await db().runTransaction(async (t) => {
        const s = await t.get(ref);
        const cur = s.exists ? (s.data() || {}) : {};
        const nested = {};
        Object.keys(patch).forEach(k => { const [g, f] = k.split('.'); (nested[g] = nested[g] || {})[f] = patch[k]; });
        // Already audited below; the config-audit trigger skips this writer.
        nested.lastChangedBy = req.auth.uid; nested.lastChangedAt = new Date().toISOString(); nested.lastChangedVia = 'adminSetEscrowPolicy';
        t.set(ref, nested, { merge: true });
        await writeAudit(req, 'ESCROW_POLICY_SET', { kind: 'system', id: 'config' },
            { reason, before: { escrow: cur.escrow || {}, features: cur.features || {} }, after }, t);
    });
    await securityEvent('POLICY_CHANGED', { by: req.auth.uid, after });
    return { ok: true, after };
});

/* Read-only audit log query for the admin dashboard. */
const adminAuditQuery = onCall({ region: REGION }, async (req) => {
    await requireAdmin(req, 'audit.read', 'ADMIN_AUDIT_QUERY');
    const d = req.data || {};
    const limit = Math.min(200, Math.max(1, Number(d.limit) || 50));
    let q = db().collection('admin_audit_log').orderBy('createdAt', 'desc').limit(limit);
    if (d.action) q = db().collection('admin_audit_log').where('action', '==', String(d.action)).limit(limit);
    const snap = await q.get();
    const rows = [];
    snap.forEach(s => rows.push(Object.assign({ id: s.id }, s.data())));
    rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return { ok: true, rows };
});

/* Which admin custom claims the caller's ID token ALREADY carries (what firestore.rules sees). */
function tokenClaims(req) {
    const t = tokenOf(req);
    const superAdmin = t.superAdmin === true || t.role === 'superAdmin';
    return { admin: superAdmin || t.admin === true || t.role === 'admin', superAdmin, role: authz.roleOf(req) || null };
}

/* Who am I (role as the SERVER sees it) — used by the admin UI to show/hide tools.
 * `claims` = what the ID token carries; when the server grants a role the token lacks, the portal
 * offers adminActivateMyClaims so Firestore rules (claims only) agree with the server. */
const adminWhoAmI = onCall({ region: REGION }, async (req) => {
    if (!req || !req.auth) throw new HttpsError('unauthenticated', 'Login inahitajika.');
    const role = authz.roleOf(req) || null;
    return { ok: true, uid: req.auth.uid, admin: !!role, superAdmin: role === 'superAdmin', role, permissions: authz.permissionsFor(req), emailVerified: tokenOf(req).email_verified === true, claims: tokenClaims(req) };
});

/* [ADMIN 2026-12-11] Self-activation of the role the SERVER POLICY already grants the caller.
 * No administrator e-mail is hard-coded anywhere: the owner's address is server configuration
 * (SUPER_ADMIN_EMAILS / ADMIN_EMAILS in functions/.env.<project>, see authz.js). Those addresses already
 * pass every admin Cloud Function; this callable writes the matching custom claims so that
 * firestore.rules (claims only, by design) agree. Safety:
 *   - takes NO input: the caller cannot choose a role, only receive what authz.js already decides;
 *   - requires a VERIFIED e-mail (authz.js ignores unverified addresses);
 *   - never removes or downgrades claims, idempotent, audited (admin_audit_log + security_events);
 *   - a denied attempt is recorded as a security event. Removing a role is still adminSetRole('none'). */
const adminActivateMyClaims = onCall({ region: REGION }, async (req) => {
    if (!req || !req.auth) throw new HttpsError('unauthenticated', 'Login inahitajika.');
    const uid = req.auth.uid;
    if (tokenOf(req).email_verified !== true) {
        throw new HttpsError('failed-precondition', 'Thibitisha barua pepe ya akaunti hii kwanza, kisha ingia tena.');
    }
    const role = authz.roleOf(req);
    if (!role) {
        await securityEvent('ADMIN_SELF_ACTIVATE_DENIED', { uid });
        throw new HttpsError('permission-denied', 'Akaunti hii haina ruhusa ya utawala.');
    }
    const superAdmin = role === 'superAdmin';
    const have = tokenClaims(req);
    if (role !== 'admin' && role !== 'superAdmin') return { ok: true, changed: false, role };
    if (have.admin && (!superAdmin || have.superAdmin)) return { ok: true, changed: false, role };
    const claims = await mergeClaims(uid, { admin: true, role, superAdmin: superAdmin ? true : null });
    await writeAudit(req, 'ROLE_SELF_ACTIVATED', { kind: 'user', uid, email: tokenOf(req).email || null }, { role, source: 'server-config' });
    await securityEvent('ROLE_SELF_ACTIVATED', { uid, role });
    return { ok: true, changed: true, role, claims };
});

/* Fees switch helper shared with payments (system/config.fees.<feature>). */
async function feeRequiredFor(feature) {
    try {
        const s = await db().doc('system/config').get();
        const f = (s.exists && (s.data() || {}).fees) || {};
        if (typeof f.enabled === 'boolean') return f.enabled === true;
        return f[feature] === true;
    } catch (e) { return false; }
}

/* [ADMIN 2026-12-24] Read one account's EFFECTIVE admin role from its server-side
 * custom claims (Super Admin + MFA only). Powers the Roles console so a Super Admin
 * can see the current role before changing it. Returns claim booleans only —
 * never tokens, passwords, or other secrets. Read-only: writes nothing. */
const adminUserRole = onCall({ region: REGION }, async (req) => {
    await requireSuperAdmin(req, 'ROLE_READ', req.data && req.data.uid);
    await requireMfa(req, 'ROLE_READ', req.data && req.data.uid);
    const uid = cleanId(req.data && req.data.uid, 'uid');
    let target;
    try { target = await admin.auth().getUser(uid); } catch (e) { throw new HttpsError('not-found', 'Akaunti ya Auth haipatikani.'); }
    const c = target.customClaims || {};
    return {
        ok: true, uid,
        emailVerified: target.emailVerified === true,
        disabled: target.disabled === true,
        role: c.role || null,
        admin: c.admin === true || c.role === 'admin' || c.superAdmin === true || c.role === 'superAdmin',
        superAdmin: c.superAdmin === true || c.role === 'superAdmin',
    };
});

module.exports = {
    adminApproveAgent, adminRejectAgent, adminSetAgentStatus, adminSetEscrowPolicy,
    adminSetAccountStatus, adminSetRole, adminSetVerification, adminModerateListing,
    adminAuditQuery, adminWhoAmI, adminSetTrustBadge, adminActivateMyClaims, adminUserRole,
    _internal: { trustTransition, TRUST_BADGES, isAdmin, isSuperAdmin, writeAudit, auditEntry, securityEvent, userDocFor, requireReason, requireMfa, feeRequiredFor }
};
