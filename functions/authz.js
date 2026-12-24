'use strict';
/* [SRV-09 2026-11-20] The ONE administrator policy for every Cloud Functions module.
 *
 *  admin       : custom claim admin:true, role:'admin' or superAdmin:true,
 *                or a VERIFIED e-mail listed in ADMIN_EMAILS,
 *                or a super admin (below).
 *  super admin : custom claim superAdmin:true,
 *                or a VERIFIED e-mail listed in SUPER_ADMIN_EMAILS
 *                (falls back to ADMIN_EMAILS only when SUPER_ADMIN_EMAILS is not set).
 *  An e-mail only counts when the ID token says email_verified === true.
 *  No address is hard-coded in source: the owner's address belongs in SUPER_ADMIN_EMAILS (functions/.env.<project>).
 *
 *  Accepts either a callable request ({auth:{uid, token}}), an auth object ({uid, token}) or a bare token.
 *  admin-authority.js re-exports these functions unchanged, so every module now agrees. */
function emailsFrom(name) {
    return String(process.env[name] || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
}
function tokenFrom(x) {
    if (!x) return null;
    if (x.auth && typeof x.auth === 'object') return x.auth.token || {};   // callable request
    if (x.token && typeof x.token === 'object') return x.token;            // auth object
    if (typeof x === 'object' && ('uid' in x || 'email' in x || 'admin' in x || 'role' in x || 'superAdmin' in x || 'email_verified' in x)) return x; // token
    return null;
}
function signedIn(x) {
    if (!x) return false;
    if (x.auth !== undefined) return !!(x.auth && x.auth.uid);
    if (x.token !== undefined) return !!x.uid || !!(x.token && x.token.uid);
    return !!tokenFrom(x);
}
function verifiedEmail(t) {
    return (t && t.email && t.email_verified === true) ? String(t.email).toLowerCase() : '';
}
const ADMIN_ROLE_PERMISSIONS = Object.freeze({
    superAdmin: Object.freeze(['*']),
    financeAdmin: Object.freeze(['finance.read', 'finance.manage', 'audit.read']),
    marketplaceAdmin: Object.freeze(['marketplace.read', 'marketplace.manage']),
    customerSupportAdmin: Object.freeze(['support.read', 'support.manage', 'users.read', 'orders.read']),
    moderationAdmin: Object.freeze(['moderation.read', 'moderation.manage', 'reports.read']),
    securityAdmin: Object.freeze(['security.read', 'security.manage', 'users.read', 'audit.read'])
});
const SCOPED_ADMIN_ROLES = new Set(Object.keys(ADMIN_ROLE_PERMISSIONS).filter(role => role !== 'superAdmin'));
function roleOf(x) {
    if (!signedIn(x)) return '';
    const t = tokenFrom(x) || {};
    if (t.superAdmin === true || t.role === 'superAdmin') return 'superAdmin';
    const email = verifiedEmail(t);
    const superEmails = emailsFrom('SUPER_ADMIN_EMAILS');
    if (email && superEmails.includes(email)) return 'superAdmin';
    if (SCOPED_ADMIN_ROLES.has(t.role)) return t.role;
    if (t.role === 'support') return 'customerSupportAdmin';
    const adminEmails = emailsFrom('ADMIN_EMAILS');
    if (!superEmails.length && email && adminEmails.includes(email)) return 'superAdmin';
    if (t.admin === true || t.role === 'admin' || (email && adminEmails.includes(email))) return 'admin';
    return '';
}
function isSuperAdmin(x) {
    return roleOf(x) === 'superAdmin';
}
function isAdmin(x) {
    const role = roleOf(x);
    return role === 'admin' || role === 'superAdmin';
}
function hasAdminAccess(x) {
    return roleOf(x) !== '';
}
function hasPermission(x, permission) {
    const role = roleOf(x);
    if (role === 'admin' || role === 'superAdmin') return true;
    return !!role && (ADMIN_ROLE_PERMISSIONS[role] || []).includes(permission);
}
function permissionsFor(x) {
    const role = roleOf(x);
    if (role === 'admin' || role === 'superAdmin') return ['*'];
    return role ? [...(ADMIN_ROLE_PERMISSIONS[role] || [])] : [];
}
module.exports = { ADMIN_ROLE_PERMISSIONS, hasAdminAccess, hasPermission, isAdmin, isSuperAdmin, permissionsFor, roleOf, verifiedEmail, emailsFrom, tokenFrom };
