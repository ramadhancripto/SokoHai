import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const authz = require(path.join(ROOT, 'functions', 'authz.js'));
process.env.SUPER_ADMIN_EMAILS = 'super@sokohai.test';
process.env.ADMIN_EMAILS = 'legacy@sokohai.test';

const identity = (role, claims = {}) => ({ auth: { uid: role, token: { role, ...claims } } });
const matrix = {
  superAdmin: ['finance.manage', 'marketplace.manage', 'support.manage', 'moderation.manage', 'security.manage', 'roles.manage'],
  financeAdmin: ['finance.read', 'finance.manage', 'audit.read'],
  marketplaceAdmin: ['marketplace.read', 'marketplace.manage'],
  customerSupportAdmin: ['support.read', 'support.manage', 'users.read', 'orders.read'],
  moderationAdmin: ['moderation.read', 'moderation.manage', 'reports.read'],
  securityAdmin: ['security.read', 'security.manage', 'users.read', 'audit.read']
};

for (const [role, allowed] of Object.entries(matrix)) {
  const caller = identity(role, role === 'superAdmin' || role === 'financeAdmin' ? { admin: true } : {});
  assert.equal(authz.hasAdminAccess(caller), true, `${role} should be recognized as an admin identity`);
  for (const permission of new Set(Object.values(matrix).flat().concat(['roles.manage']))) {
    assert.equal(authz.hasPermission(caller, permission), allowed.includes(permission) || role === 'superAdmin', `${role}: ${permission}`);
  }
}

const finance = identity('financeAdmin', { admin: true, superAdmin: false });
assert.equal(authz.isAdmin(finance), false);
assert.equal(authz.isSuperAdmin(finance), false);
assert.equal(authz.hasPermission(finance, 'roles.manage'), false);
assert.equal(authz.hasPermission(finance, 'security.manage'), false);
assert.equal(authz.hasPermission(identity('admin', { admin: true }), 'roles.manage'), true);
assert.equal(authz.hasPermission(identity('support'), 'support.manage'), true);
assert.equal(authz.hasAdminAccess(identity('seller', { agent: true })), false);
assert.equal(authz.hasAdminAccess({ auth: null }), false);
assert.equal(authz.roleOf({ auth: { uid: 'super', token: { email: 'super@sokohai.test', email_verified: true } } }), 'superAdmin');
assert.equal(authz.roleOf({ auth: { uid: 'legacy', token: { email: 'legacy@sokohai.test', email_verified: true } } }), 'admin');

console.log('ADMIN ROLE PERMISSIONS: 0 failures');
