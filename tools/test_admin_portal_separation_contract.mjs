import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const customerMenu = read('html/03-modals-core.html');
const customerIndex = read('index.html');
const market = read('js/app/01-market.js');
const lazyManifest = read('js/app/lazy-features-manifest.js');
const portal = read('js/admin/portal.js');
const portalHtml = read('admin/index.html');
const netlify = read('netlify.toml');
const customerFragments = [
  '00-head.html', '01-shell.html', '02-inputs.html', '03-modals-core.html', '04-modal-auth.html',
  '05-modals-market.html', '06-modals-social.html', '07-modal-payment.html', '08-modal-transport.html',
  '09-admin-sell.html', '10-form-agent.html', '11-form-driver.html', '12-form-offline.html', '13-form-edit.html',
  '14-sokopay.html', '15-main-menu.html', '16-topnav.html', '17-sliders.html', '18-buyer-view.html',
  '19-bottomnav.html', '20-modal-rating.html', '21-scripts.html'
].map((name) => read(path.join('html', name))).join('');
const normalizeNewlines = (text) => text.replace(/\r\n/g, '\n');

assert.equal(normalizeNewlines(customerFragments), normalizeNewlines(customerIndex), 'HTML fragments rebuild the served marketplace shell byte-for-byte after universal-newline normalization');
assert.doesNotMatch(customerMenu, /id="mode-admin"|switchMode\('admin'\)/);
assert.doesNotMatch(customerIndex, /id="mode-admin"|switchMode\('admin'\)/);
assert.match(market, /if \(mode === 'admin'\) \{\s*window\.location\.assign\('https:\/\/admin\.sokohai\.com\/login'\);\s*return;/);
assert.doesNotMatch(lazyManifest, /skhAdminCCBtn|wrappedAdmin|__skhLazyAdminBtn/);
assert.match(lazyManifest, /installProxy\('skhOpenAdminControlCenter', 'admin_cc'\)/);

for (const rule of [
  'https://admin.sokohai.com/*',
  'https://sokohai.com/admin',
  'https://sokohai.com/admin/*',
  'https://www.sokohai.com/admin',
  'https://www.sokohai.com/admin/*'
]) assert.ok(netlify.includes(`from = "${rule}"`), `missing hosting rule: ${rule}`);
assert.match(netlify, /from = "https:\/\/admin\.sokohai\.com\/\*"\s+to = "\/admin\/index\.html"\s+status = 200/);
assert.match(netlify, /from = "https:\/\/sokohai\.com\/admin\/\*"\s+to = "\/404\.html"\s+status = 404\s+force = true/);

const routeBlock = portal.match(/const ROUTE_SECTIONS = Object\.freeze\(\{([\s\S]*?)\}\);/);
assert.ok(routeBlock, 'admin route map exists');
for (const route of ['login', 'dashboard', 'users', 'sellers', 'products', 'orders', 'payments', 'finance', 'escrow', 'services', 'transport', 'live', 'auctions', 'notifications', 'reports', 'security', 'roles', 'audit-logs', 'settings']) {
  assert.ok(routeBlock[1].includes(`${route}:`) || routeBlock[1].includes(`'${route}':`), `missing admin route: ${route}`);
}
for (const [route, section] of [['finance', 'finance'], ['escrow', 'policy'], ['notifications', 'notifications'], ['roles', 'roles'], ['settings', 'settings']]) {
  assert.match(routeBlock[1], new RegExp(`${route}: '${section}'`), `${route} route is wired to the real ${section} section`);
}
assert.match(portal, /async function financeConsole\(\)/, 'finance console renderer exists (real queries/callable only)');
assert.match(portal, /async function notificationsConsole\(\)/, 'notifications renderer exists');
assert.match(portal, /async function settingsConsole\(\)/, 'settings renderer exists');
assert.match(portal, /module_unavailable/); // still used for genuinely denied routes (e.g. /settings for non-super)
assert.match(portalHtml, /href="https:\/\/sokohai\.com\/"/);
assert.match(portal, /browserSessionPersistence[\s\S]*setPersistence\(skh\.auth, browserSessionPersistence\)/);
assert.match(portal, /getMultiFactorResolver\(skh\.auth, error\)/);
assert.match(portal, /TotpMultiFactorGenerator\.assertionForSignIn\(hint\.uid, code\)/);
assert.match(portal, /TotpMultiFactorGenerator\.assertionForEnrollment\(mfaEnrollmentSecret, code\)/);
assert.match(portal, /multiFactor\(user\)\.enroll\(assertion, 'SokoHai Admin Portal'\)/);
assert.match(portal, /ADMIN_SESSION_MAX_AGE = 8 \* 60 \* 60 \* 1000/);
assert.match(portal, /ADMIN_SESSION_IDLE = 20 \* 60 \* 1000/);
assert.match(portal, /sessionIsExpired\(Date\.now\(\)\)/);
assert.match(portal, /document\.addEventListener\('visibilitychange'/);
assert.match(portal, /window\.addEventListener\('focus', checkAdminSessionExpiry\)/);
assert.match(portal, /adminWhoAmI/);
assert.match(portal, /who\.uid !== user\.uid/);
assert.match(portal, /hasServerPermission = \(permission\) => ROLE\.permissions\.includes\('\*'\) \|\| ROLE\.permissions\.includes\(permission\)/);
assert.match(portal, /SECTION_PERMISSIONS = Object\.freeze/);
assert.doesNotMatch(portal, /localStorage\.setItem\(['"]sokohai_admin_session_/);
assert.doesNotMatch(portalHtml, /register|sign up|create account/i);

console.log('ADMIN PORTAL SEPARATION CONTRACT: 0 failures');
