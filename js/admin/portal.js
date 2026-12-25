/* ==== js/admin/portal.js ====                                   [ADMIN PORTAL 2026-11-21]
 * SokoHai Central Admin Portal (served at /admin/, intended host admin.sokohai.com).
 *
 * Architecture: ONE backend. The portal reuses the marketplace's shared layer (js/app/00-bootstrap.js: Firebase
 * project selection, emulator wiring, callable wrapper) and the EXISTING admin tools (js/app/98-admin-control-center.js
 * views backed by the admin Cloud Functions, 130 support, 131 search/SEO). Nothing is duplicated: the portal only
 * gives them their own sign-in page and their own full-screen shell instead of a modal inside the marketplace.
 *
 * Security is enforced by the server, not by this page:
 *   - Firestore rules (isAdmin / isSuperAdmin / isSupportStaff) decide every read and write;
 *   - every admin action goes through a Cloud Function that re-checks the role and writes admin_audit_log;
 *   - the page reads the ID-token claims only to decide what to SHOW. There is no registration here — roles are
 *     granted by a Super Admin (adminSetRole), which also records an audit entry.
 * Roles: superAdmin (everything incl. roles), admin (operations), support (support requests only). */
import { skh } from '../app/00-bootstrap.js';
import { browserSessionPersistence, getMultiFactorResolver, multiFactor, setPersistence, TotpMultiFactorGenerator } from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js';
import '../app/98-admin-control-center.js';
import '../app/130-support-center.js';
import '../app/131-search-insights.js';

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
let ROLE = { admin: false, superAdmin: false, support: false, email: '' };
let CURRENT = '';

/* [I18N 2026-11-22] The portal follows the same language preference as the marketplace (localStorage
 * 'sokohai_language'). Its own interface is translated here; record values (titles, statuses, ids) are data and are
 * shown as stored. Views reused from the Admin Control Center keep the language of that module. */
const LS_LANG = 'sokohai_language';
let LANG = (() => { try { return localStorage.getItem(LS_LANG) === 'en' ? 'en' : 'sw'; } catch (e) { return 'sw'; } })();
const TX = {
  brand_sub: ['Administration Centre', 'Kituo cha Utawala'], login_h: ['Sign in as an administrator', 'Ingia kama msimamizi'],
  login_note: ['Administrator accounts are created by a Super Admin only. There is no registration here.', 'Akaunti za wasimamizi huundwa na Super Admin pekee. Hakuna usajili hapa.'],
  email: ['Email', 'Barua pepe'], password: ['Password', 'Nenosiri'], sign_in: ['Sign in', 'Ingia'], google: ['Sign in with Google', 'Ingia kwa Google'],
  back: ['Back to the marketplace', 'Rudi sokoni'], sign_out: ['Sign out', 'Toka'], loading: ['Loading…', 'Inapakia…'], menu: ['Menu', 'Menyu'], nav: ['Administration sections', 'Sehemu za utawala'],
  lang_other: ['Kiswahili', 'English'],
  role_super: ['Super Admin', 'Super Admin'], role_admin: ['Admin', 'Admin'], role_support: ['Support', 'Msaada'],
  role_finance: ['Finance Admin', 'Msimamizi wa Fedha'], role_marketplace: ['Marketplace Admin', 'Msimamizi wa Soko'],
  role_customer_support: ['Customer Support Admin', 'Msimamizi wa Huduma kwa Wateja'],
  role_moderation: ['Moderation Admin', 'Msimamizi wa Udhibiti'], role_security: ['Security Admin', 'Msimamizi wa Usalama'],
  mfa_unavailable: ['Secure authenticator setup is unavailable. Contact a Super Admin.', 'Usanidi salama wa uthibitishaji haupatikani. Wasiliana na Super Admin.'],
  mfa_enrolled: ['MFA configured. Sign in again to complete MFA verification.', 'MFA imesanidiwa. Ingia tena ili kukamilisha uthibitishaji.'],
  mfa_signin_h: ['Verify administrator sign-in', 'Thibitisha kuingia kwa msimamizi'],
  mfa_signin_note: ['Enter the current six-digit code from your authenticator app.', 'Weka nambari sita ya sasa kutoka kwenye programu yako ya uthibitishaji.'],
  mfa_setup_h: ['Set up administrator MFA', 'Sanidi MFA ya msimamizi'],
  mfa_setup_note: ['Add this key to an authenticator app and enter its current six-digit code to continue.', 'Ongeza ufunguo huu kwenye programu ya uthibitishaji kisha uweke nambari sita ya sasa ili kuendelea.'],
  mfa_manual_key: ['Manual authenticator key', 'Ufunguo wa programu ya uthibitishaji'],
  mfa_code: ['Authenticator code', 'Nambari ya uthibitishaji'], mfa_verify: ['Verify', 'Thibitisha'],
  mfa_cancel: ['Sign out', 'Toka'], mfa_failed: ['MFA verification failed. Check the code and try again.', 'Uthibitishaji wa MFA umeshindikana. Kagua nambari ujaribu tena.'],
  no_access: ['This account has no administration access. Contact a Super Admin.', 'Akaunti hii haina ruhusa ya utawala. Wasiliana na Super Admin.'],
  bad_login: ['Wrong email or password.', 'Barua pepe au nenosiri si sahihi.'], too_many: ['Too many attempts. Wait a little and try again.', 'Majaribio mengi. Subiri kidogo kisha ujaribu tena.'],
  login_fail: ['Sign-in failed. Try again.', 'Imeshindikana kuingia. Jaribu tena.'], google_fail: ['Google sign-in did not complete.', 'Kuingia kwa Google hakukukamilika.'],
  rec_note: ['Latest real records (up to 50), read only.', 'Rekodi halisi za karibuni (hadi 50), kusoma tu.'], rec_latest: ['latest', 'za karibuni'],
  rec_denied: ['The security rules do not allow this account to read this section.', 'Sheria za usalama haziruhusu akaunti hii kusoma sehemu hii.'],
  rec_failed: ['Could not load the records. Try again.', 'Imeshindikana kupakia rekodi. Jaribu tena.'], rec_none: ['No records yet.', 'Hakuna rekodi bado.'],
  tools_missing: ['The administration tools did not load.', 'Zana za utawala hazijapakia.'],
  module_unavailable: ['This section is not available yet. No live data or actions are shown here.', 'Sehemu hii bado haipatikani. Hakuna data au vitendo vya moja kwa moja vinavyoonyeshwa hapa.'],
  fin_h: ['Finance console', 'Dashibodi ya fedha'], fin_pending_wd: ['Pending withdrawals', 'Maombi ya kutoa pesa yanayosubiri'],
  fin_open_disputes: ['Open disputes', 'Migogoro iliyofunguliwa'], fin_recent_tx: ['Recent SokoPay transactions', 'Miamala ya SokoPay ya karibuni'],
  fin_adj_h: ['Admin wallet adjustment (audited; MFA required server-side)', 'Marekebisho ya wallet ya admin (yanaandikwa; MFA inahitajika server)'],
  fin_uid: ['Target user UID', 'UID ya mtumiaji lengwa'], fin_amount: ['Amount TSh (+ credit / - debit)', 'Kiasi TSh (+ ongeza / - punguza)'],
  fin_note: ['Reason (min. 5 chars)', 'Sababu (angalau herufi 5)'], fin_adjust: ['Apply adjustment', 'Tekeleza marekebisho'],
  fin_ok: ['Adjustment applied and audited.', 'Marekebisho yametekelezwa na kuandikwa.'], fin_failed: ['Adjustment failed.', 'Marekebisho yameshindikana.'],
  notif_h: ['Notifications', 'Arifa'], notif_send_h: ['Send a notification (admin)', 'Tuma arifa (admin)'],
  notif_uid: ['Recipient user UID', 'UID ya mpokeaji'], notif_title: ['Title', 'Kichwa'], notif_body: ['Message', 'Ujumbe'],
  notif_send: ['Send notification', 'Tuma arifa'], notif_ok: ['Notification sent.', 'Arifa imetumwa.'], notif_failed: ['Sending failed.', 'Kutuma kumeshindikana.'],
  set_h: ['Settings', 'Mipangilio'],
  set_note: ['Core payment safeguards. Changes are Super-Admin-only, stamped with your UID, and copied to the audit log by a server trigger. Empty pilot limit = no cap.', 'Usalama muhimu wa malipo. Mabadiliko ni ya Super Admin pekee, yanapewa muhuri wa UID yako, na yanasalinishwa kwenye kumbukumbu ya ukaguzi na trigger ya server. Kikomo kitupu = hakuna kikomo.'],
  set_dual: ['Dual approval threshold: withdrawals >= TSh need two admins (0 = off)', 'Kiwango cha idhini mbili: kutoa >= TSh kunahitaji admin wawili (0 = zima)'],
  set_maxpay: ['Pilot max payment per transaction, TSh (empty = no cap)', 'Kikomo cha malipo kwa muamala, TSh (kitupu = hakuna kikomo)'],
  set_maxwd: ['Pilot max withdrawal per transaction, TSh (empty = no cap)', 'Kikomo cha kutoa pesa kwa muamala, TSh (kitupu = hakuna kikomo)'],
  set_save: ['Save settings', 'Hifadhi mipangilio'], set_ok: ['Settings saved and audited.', 'Mipangilio imehifadhiwa na kuandikwa.'],
  set_failed: ['Saving failed.', 'Kuhifadhi kumeshindikana.'], set_super_only: ['Settings are managed by the Super Admin only.', 'Mipangilio inasimamiwa na Super Admin pekee.'],
  act_h: ['Activate administration access', 'Washa ruhusa za utawala'],
  act_note: ['The server has confirmed this account as an administrator. Activate the access on this account to continue. This step is recorded in the audit log.',
    'Server imeithibitisha akaunti hii kuwa msimamizi. Washa ruhusa kwenye akaunti hii ili uingie. Hatua hii inarekodiwa kwenye kumbukumbu za ukaguzi.'],
  act_btn: ['Activate access', 'Washa ruhusa'], act_busy: ['Activating…', 'Inawasha…'],
  act_as_super: ['Account: {e} · role: Super Admin', 'Akaunti: {e} · cheo: Super Admin'], act_as_admin: ['Account: {e} · role: Admin', 'Akaunti: {e} · cheo: Admin'],
  act_failed: ['Activation failed. Try again.', 'Imeshindikana kuwasha ruhusa. Jaribu tena.'],
  act_unverified: ['Verify this account’s email address first, then sign in again.', 'Thibitisha barua pepe ya akaunti hii kwanza, kisha ingia tena.'],
  server_down: ['The server could not be reached to check access. Try again shortly.', 'Server haikupatikana kuthibitisha ruhusa. Jaribu tena baadaye.'],
  server_mode: ['Limited mode: the server confirmed your role, but activation is not available on the server yet. Tools that run through the server work; lists read directly from the database stay locked until access is activated.',
    'Hali ya muda: server imethibitisha cheo chako, lakini kuwasha ruhusa bado hakupatikani kwenye server. Zana zinazopitia server zinafanya kazi; orodha zinazosomwa moja kwa moja kwenye database zitabaki zimefungwa hadi ruhusa iwashwe.']
};
const tr = (k) => { const e = TX[k]; return e ? e[LANG === 'en' ? 0 : 1] : k; };
const L2 = (v) => Array.isArray(v) ? v[LANG === 'en' ? 0 : 1] : v;   // [en, sw] label or a plain string
function applyStatic() {
  document.documentElement.lang = LANG;
  document.querySelectorAll('[data-ap-t]').forEach(el => { el.textContent = tr(el.getAttribute('data-ap-t')); });
  document.querySelectorAll('[data-ap-t-aria]').forEach(el => { el.setAttribute('aria-label', tr(el.getAttribute('data-ap-t-aria'))); });
  document.querySelectorAll('[data-ap-lang]').forEach(el => { el.textContent = tr('lang_other'); });
}
function setLang(l) {
  LANG = l === 'en' ? 'en' : 'sw'; try { localStorage.setItem(LS_LANG, LANG); } catch (e) {}
  applyStatic(); setRoleLabel(); nav();
  if (CURRENT.startsWith('unavailable:')) return open(CURRENT);
  const it = CURRENT && find(CURRENT); if (it && it[2].records) records(it[2].records, L2(it[1]));
}
function setRoleLabel() {
  const labels = { superAdmin: 'role_super', admin: 'role_admin', support: 'role_support', financeAdmin: 'role_finance', marketplaceAdmin: 'role_marketplace', customerSupportAdmin: 'role_customer_support', moderationAdmin: 'role_moderation', securityAdmin: 'role_security' };
  const el = $('apRole');
  if (el) el.textContent = labels[ROLE.role] ? tr(labels[ROLE.role]) : '';
}

/* Sections. `cc` = a view of the existing Admin Control Center; `records` = read-only list of real documents. */
const SECTIONS = [
  { group: ['Overview', 'Muhtasari'], items: [['overview', ['System overview', 'Muhtasari wa mfumo'], { cc: 'overview' }]] },
  { group: ['People', 'Watu'], items: [['accounts', ['Accounts', 'Akaunti'], { cc: 'accounts' }], ['roles', ['Roles & permissions', 'Majukumu na ruhusa'], { cc: 'roles' }], ['agents', ['Agents', 'Mawakala'], { cc: 'agents' }], ['verify', ['Verification', 'Uthibitisho'], { cc: 'verify' }], ['trust', ['Trust badges', 'Beji za uaminifu'], { cc: 'trust' }],
    ['users', ['User profiles', 'Wasifu wa watumiaji'], { records: { col: 'userCards', fields: ['displayName', 'businessName', 'region', 'verified', 'updatedAt'] } }]] },
  { group: ['Marketplace', 'Soko'], items: [['listings', ['Listings (hide/restore)', 'Matangazo (ficha/rudisha)'], { cc: 'listings' }],
    ['products', ['Products', 'Bidhaa'], { records: { col: 'products', fields: ['title', 'price', 'publicationStatus', 'availabilityStatus', 'countryCode', 'updatedAt'] } }],
    ['services', ['Services', 'Huduma'], { records: { col: 'services', fields: ['title', 'price', 'location', 'availabilityStatus', 'createdAt'] } }],
    ['drivers', ['Transport', 'Usafiri'], { records: { col: 'drivers', fields: ['driverName', 'vehicleType', 'status', 'createdAt'] } }],
    ['prices', ['Price review', 'Ukaguzi wa bei'], { cc: 'prices' }], ['auctions', ['Auctions', 'Minada'], { cc: 'auctions' }], ['groupbuy', 'Group Buy', { cc: 'groupbuy' }],
    ['live', 'Live commerce', { records: { col: 'live_sessions', fields: ['title', 'status', 'hostUid', 'startedAt'] } }]] },
  { group: ['Orders & SokoPay', 'Oda & SokoPay'], items: [['orders', ['Orders', 'Oda'], { records: { col: 'orders', fields: ['itemTitle', 'amount', 'status', 'createdAt'] } }],
    ['finance', ['Finance console', 'Dashibodi ya fedha'], { finance: true }],
    ['sokopay', ['SokoPay transactions', 'Miamala ya SokoPay'], { records: { col: 'sokopay_core_transactions', fields: ['orderId', 'amount', 'status', 'createdAt'] } }],
    ['disputes', ['Disputes', 'Migogoro'], { cc: 'disputes' }], ['withdrawals', ['Withdrawals', 'Kutoa pesa'], { cc: 'withdrawals' }], ['policy', ['Payment policy', 'Sera ya malipo'], { cc: 'policy', superOnly: true }]] },
  { group: ['Content moderation', 'Usimamizi wa maudhui'], items: [['reports', ['Listing reports', 'Ripoti za matangazo'], { records: { col: 'listing_reports', fields: ['reason', 'listingId', 'status', 'createdAt'] } }],
    ['chatreports', ['Chat reports', 'Ripoti za chat'], { records: { col: 'chatReports', fields: ['reason', 'status', 'createdAt'] } }]] },
  { group: ['Support', 'Msaada'], items: [['support', ['Support requests', 'Maombi ya msaada'], { cc: 'support', support: true }], ['notifications', ['Notifications', 'Arifa'], { notifications: true }]] },
  { group: ['Growth', 'Ukuaji'], items: [['search', ['Search', 'Utafutaji'], { cc: 'search' }], ['seo', ['SEO & links', 'SEO & viungo'], { cc: 'seo' }]] },
  { group: ['Security', 'Usalama'], items: [['security', ['Security events', 'Matukio ya usalama'], { records: { col: 'security_events', fields: ['type', 'uid', 'by', 'at', 'createdAt'] } }],
    ['settings', ['Settings', 'Mipangilio'], { settings: true, superOnly: true }], ['audit', ['Audit log', 'Kumbukumbu za ukaguzi'], { cc: 'audit' }], ['errors', ['Application errors', 'Hitilafu za programu'], { records: { col: 'client_errors', fields: ['message', 'page', 'at', 'createdAt'] } }]] }
];
const SECTION_PERMISSIONS = Object.freeze({
  accounts: 'users.read', agents: 'marketplace.read', verify: 'marketplace.read', trust: 'marketplace.read', users: 'users.read',
  listings: 'marketplace.read', products: 'marketplace.read', services: 'marketplace.read', drivers: 'marketplace.read', prices: 'marketplace.read',
  auctions: 'marketplace.read', groupbuy: 'marketplace.read', live: 'moderation.read', orders: 'orders.read', sokopay: 'finance.read',
  disputes: 'finance.read', withdrawals: 'finance.read', policy: 'finance.read', finance: 'finance.read', reports: 'reports.read', chatreports: 'moderation.read',
  support: 'support.read', notifications: 'support.read', settings: 'finance.read', search: 'marketplace.read', seo: 'marketplace.read', security: 'security.read', audit: 'audit.read', errors: 'security.read'
});
const hasServerPermission = (permission) => ROLE.permissions.includes('*') || ROLE.permissions.includes(permission);
const allowed = (o, key) => {
  if (ROLE.superAdmin) return true;
  if (o.superOnly) return false;
  if (key === 'roles') return ROLE.admin === true; // [ADMIN 2026-12-24] any admin may open the Roles console; granting roles stays server-enforced Super-Admin-only
  if (ROLE.legacyAdmin) return true;
  const permission = SECTION_PERMISSIONS[key];
  return !!permission && hasServerPermission(permission);
};
const ROUTE_SECTIONS = Object.freeze({
  login: 'overview', dashboard: 'overview', users: 'users', sellers: 'accounts', products: 'products',
  orders: 'orders', payments: 'sokopay', finance: 'finance', escrow: 'policy', services: 'services', transport: 'drivers',
  live: 'live', auctions: 'auctions', notifications: 'notifications', reports: 'reports', security: 'security',
  roles: 'roles', 'audit-logs': 'audit', settings: 'settings'
});
const ROUTE_LABELS = {
  finance: ['Finance', 'Fedha'], escrow: ['Escrow', 'Escrow'], notifications: ['Notifications', 'Arifa'],
  roles: ['Roles', 'Majukumu'], settings: ['Settings', 'Mipangilio'], denied: ['Access denied', 'Huna ruhusa']
};
const ROUTE_PERMISSIONS = Object.freeze({
  users: 'users.read', sellers: 'marketplace.read', products: 'marketplace.read', orders: 'orders.read',
  payments: 'finance.read', finance: 'finance.read', escrow: 'finance.read', services: 'marketplace.read',
  transport: 'marketplace.read', live: 'moderation.read', auctions: 'marketplace.read', reports: 'reports.read',
  security: 'security.read', support: 'support.read', 'audit-logs': 'audit.read',
  notifications: 'support.read', roles: 'users.read', settings: 'finance.read'
});
function canOpenRoute(slug) {
  if (ROLE.superAdmin || ROLE.legacyAdmin) return true;
  const permission = ROUTE_PERMISSIONS[slug];
  return !!permission && hasServerPermission(permission);
}
function requestedSection() {
  const slug = location.pathname.split('/').filter(Boolean).pop() || '';
  if (Object.prototype.hasOwnProperty.call(ROUTE_SECTIONS, slug)) {
    return ROUTE_SECTIONS[slug] || 'unavailable:' + slug;
  }
  return (location.hash || '').slice(1);
}
function defaultAdminSection() {
  const defaults = { financeAdmin: 'sokopay', marketplaceAdmin: 'products', customerSupportAdmin: 'support', moderationAdmin: 'reports', securityAdmin: 'security' };
  const preferred = defaults[ROLE.role];
  if (preferred && find(preferred) && allowed(find(preferred)[2], preferred)) return preferred;
  for (const group of SECTIONS) for (const [key, , options] of group.items) if (allowed(options, key)) return key;
  return ROLE.admin || ROLE.superAdmin ? 'unavailable:denied' : 'support';
}
function initialSection() {
  const slug = location.pathname.split('/').filter(Boolean).pop() || '';
  if (ROLE.admin && !ROLE.legacyAdmin && !ROLE.superAdmin) {
    if (slug && Object.prototype.hasOwnProperty.call(ROUTE_SECTIONS, slug)) {
      if (!canOpenRoute(slug)) return 'unavailable:denied';
      const section = ROUTE_SECTIONS[slug];
      if (section && find(section) && allowed(find(section)[2], section)) return section;
      return slug === 'audit-logs' ? 'audit' : 'unavailable:' + slug;
    }
    return defaultAdminSection();
  }
  const key = requestedSection();
  if (key.startsWith('unavailable:')) {
    const route = key.slice(12);
    if (route !== 'denied' && !canOpenRoute(route)) return 'unavailable:denied';
    return ROLE.admin || ROLE.superAdmin ? key : 'support';
  }
  const item = find(key);
  return item && allowed(item[2], key) ? key : defaultAdminSection();
}

function show(el, on) { if (el) el.hidden = !on; }
function nav() {
  $('apNav').innerHTML = SECTIONS.map(g => {
    const items = g.items.filter(([key, , o]) => allowed(o, key));
    if (!items.length) return '';
    return '<div class="ap-nav-g"><span>' + esc(L2(g.group)) + '</span>' + items.map(([k, label]) =>
      '<button type="button" data-ap="' + esc(k) + '"' + (k === CURRENT ? ' aria-current="page"' : '') + '>' + esc(L2(label)) + '</button>').join('') + '</div>';
  }).join('');
}
function find(key) { for (const g of SECTIONS) for (const it of g.items) if (it[0] === key) return it; return null; }

async function records(spec, title) {
  const main = $('apMain');
  main.innerHTML = '<h1 class="ap-h1">' + esc(title) + '</h1><p class="ap-muted">' + esc(tr('rec_note')) + '</p><div class="ap-loading">' + esc(tr('loading')) + '</div>';
  let rows = [], err = '';
  try {
    const q = skh.query(skh.collection(skh.db, spec.col), skh.limit(50));
    const snap = await skh.getDocs(q);
    snap.forEach(d => rows.push(Object.assign({ __id: d.id }, d.data())));
    rows.sort((a, b) => String(b.updatedAt || b.createdAt || b.at || '').localeCompare(String(a.updatedAt || a.createdAt || a.at || '')));
  } catch (e) { err = /permission|insufficient/i.test(String(e && (e.code || e.message))) ? tr('rec_denied') : tr('rec_failed'); }
  const val = (v) => v == null ? '' : (typeof v === 'object' ? (v.seconds ? new Date(v.seconds * 1000).toISOString() : JSON.stringify(v)) : String(v));
  main.innerHTML = '<h1 class="ap-h1">' + esc(title) + '</h1>'
    + (err ? '<div class="ap-empty ap-empty--err">' + esc(err) + '</div>'
      : !rows.length ? '<div class="ap-empty">' + esc(tr('rec_none')) + '</div>'
      : '<p class="ap-muted">' + rows.length + ' ' + esc(tr('rec_latest')) + ' · <code>' + esc(spec.col) + '</code></p><div class="ap-table-wrap"><table class="ap-table"><thead><tr><th>ID</th>'
        + spec.fields.map(f => '<th>' + esc(f) + '</th>').join('') + '</tr></thead><tbody>'
        + rows.map(r => '<tr><td><code>' + esc(r.__id.slice(0, 14)) + '</code></td>' + spec.fields.map(f => '<td>' + esc(val(r[f]).slice(0, 80)) + '</td>').join('') + '</tr>').join('')
        + '</tbody></table></div>');
}


/* [ADMIN 2026-12-24] Finance console: live counts, server-audited wallet adjustment
 * (walletAdjust re-checks admin + MFA + reason server-side), recent SokoPay records. */
async function financeConsole() {
  const main = $('apMain');
  main.innerHTML = '<h1 class="ap-h1">' + esc(tr('fin_h')) + '</h1>'
    + '<section class="ap-card"><h3>' + esc(tr('fin_pending_wd')) + ': <span id="apFinWd">…</span></h3>'
    + '<h3>' + esc(tr('fin_open_disputes')) + ': <span id="apFinDisputes">…</span></h3></section>'
    + '<section class="ap-card"><h3>' + esc(tr('fin_adj_h')) + '</h3>'
    + '<label>' + esc(tr('fin_uid')) + ' <input id="apFinUid" autocomplete="off"></label>'
    + '<label>' + esc(tr('fin_amount')) + ' <input id="apFinAmount" inputmode="numeric"></label>'
    + '<label>' + esc(tr('fin_note')) + ' <input id="apFinNote" autocomplete="off"></label>'
    + '<button type="button" class="ap-btn" id="apFinBtn">' + esc(tr('fin_adjust')) + '</button>'
    + '<p class="ap-msg" id="apFinMsg" role="alert"></p></section>'
    + '<section class="ap-card"><h3>' + esc(tr('fin_recent_tx')) + '</h3><div id="apFinTx">' + esc(tr('loading')) + '</div></section>';
  const count = async (col, field, value) => {
    try { return String((await skh.getDocs(skh.query(skh.collection(skh.db, col), skh.where(field, '==', value), skh.limit(200)))).size); }
    catch (e) { return '—'; }
  };
  $('apFinWd').textContent = await count('withdrawal_requests', 'status', 'pending');
  $('apFinDisputes').textContent = await count('disputes', 'status', 'open');
  try {
    const snap = await skh.getDocs(skh.query(skh.collection(skh.db, 'sokopay_core_transactions'), skh.limit(20)));
    const rows = [];
    snap.forEach(d => rows.push(Object.assign({ __id: d.id }, d.data())));
    $('apFinTx').innerHTML = rows.length ? '<div class="ap-table-wrap"><table class="ap-table"><thead><tr><th>ID</th><th>orderId</th><th>amount</th><th>status</th><th>createdAt</th></tr></thead><tbody>'
      + rows.map(r => '<tr><td><code>' + esc(r.__id.slice(0, 14)) + '</code></td><td>' + esc(r.orderId || '') + '</td><td>' + esc(r.amount == null ? '' : r.amount) + '</td><td>' + esc(r.status || '') + '</td><td>' + esc(r.createdAt || '') + '</td></tr>').join('')
      + '</tbody></table></div>' : '<div class="ap-empty">' + esc(tr('rec_none')) + '</div>';
  } catch (e) { $('apFinTx').innerHTML = '<div class="ap-empty ap-empty--err">' + esc(/permission|insufficient/i.test(String(e && (e.code || e.message))) ? tr('rec_denied') : tr('rec_failed')) + '</div>'; }
  $('apFinBtn').addEventListener('click', async () => {
    const btn = $('apFinBtn'), msg = $('apFinMsg');
    const uid = $('apFinUid').value.trim(), amount = Number($('apFinAmount').value), note = $('apFinNote').value.trim();
    btn.disabled = true; msg.textContent = '';
    try {
      if (!uid) throw new Error('uid required');
      if (!Number.isFinite(amount) || amount === 0) throw new Error('amount required');
      if (note.length < 5) throw new Error('reason min. 5 chars');
      await skh.callFunction('walletAdjust', { docId: uid, amountTSh: amount, type: 'adjustment', note, ledgerKey: 'admin_adj_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8) });
      msg.textContent = tr('fin_ok');
      $('apFinAmount').value = ''; $('apFinNote').value = '';
    } catch (e) { msg.textContent = tr('fin_failed') + ' (' + ((e && (e.code || e.message)) || '') + ')'; }
    finally { btn.disabled = false; }
  });
}

/* [ADMIN 2026-12-24] Notifications: admins read recent notifications (rules: admins
 * only) and may send one (rules reserve admin_-prefixed ids/types to admins). */
async function notificationsConsole() {
  const main = $('apMain');
  const canSend = ROLE.admin === true || ROLE.superAdmin === true;
  main.innerHTML = '<h1 class="ap-h1">' + esc(tr('notif_h')) + '</h1>'
    + (canSend ? '<section class="ap-card"><h3>' + esc(tr('notif_send_h')) + '</h3>'
      + '<label>' + esc(tr('notif_uid')) + ' <input id="apNotifUid" autocomplete="off"></label>'
      + '<label>' + esc(tr('notif_title')) + ' <input id="apNotifTitle" autocomplete="off"></label>'
      + '<label>' + esc(tr('notif_body')) + ' <input id="apNotifBody" autocomplete="off"></label>'
      + '<button type="button" class="ap-btn" id="apNotifBtn">' + esc(tr('notif_send')) + '</button>'
      + '<p class="ap-msg" id="apNotifMsg" role="alert"></p></section>' : '')
    + '<section class="ap-card"><h3>' + esc(tr('notif_h')) + '</h3><div id="apNotifList">' + esc(tr('loading')) + '</div></section>';
  const load = async () => {
    try {
      const snap = await skh.getDocs(skh.query(skh.collection(skh.db, 'notifications'), skh.limit(50)));
      const rows = [];
      snap.forEach(d => rows.push(Object.assign({ __id: d.id }, d.data())));
      rows.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      $('apNotifList').innerHTML = rows.length ? '<div class="ap-table-wrap"><table class="ap-table"><thead><tr><th>userId</th><th>type</th><th>title</th><th>createdAt</th><th>read</th></tr></thead><tbody>'
        + rows.map(r => '<tr><td><code>' + esc(String(r.userId || '').slice(0, 18)) + '</code></td><td>' + esc(r.type || '') + '</td><td>' + esc(String(r.title || '').slice(0, 60)) + '</td><td>' + esc(r.createdAt || '') + '</td><td>' + (r.read ? '✓' : '—') + '</td></tr>').join('')
        + '</tbody></table></div>' : '<div class="ap-empty">' + esc(tr('rec_none')) + '</div>';
    } catch (e) { $('apNotifList').innerHTML = '<div class="ap-empty ap-empty--err">' + esc(/permission|insufficient/i.test(String(e && (e.code || e.message))) ? tr('rec_denied') : tr('rec_failed')) + '</div>'; }
  };
  await load();
  if (canSend) $('apNotifBtn').addEventListener('click', async () => {
    const btn = $('apNotifBtn'), msg = $('apNotifMsg');
    const uid = $('apNotifUid').value.trim(), title = $('apNotifTitle').value.trim(), body = $('apNotifBody').value.trim();
    btn.disabled = true; msg.textContent = '';
    try {
      if (!uid || !title || body.length < 3) throw new Error('fields required');
      await skh.addDoc(skh.collection(skh.db, 'notifications'), { userId: uid, title: title.slice(0, 120), body: body.slice(0, 500), type: 'admin', createdAt: new Date().toISOString(), read: false, fromUid: skh.auth.currentUser.uid });
      msg.textContent = tr('notif_ok');
      $('apNotifTitle').value = ''; $('apNotifBody').value = '';
      await load();
    } catch (e) { msg.textContent = tr('notif_failed') + ' (' + ((e && (e.code || e.message)) || '') + ')'; }
    finally { btn.disabled = false; }
  });
}

/* [ADMIN 2026-12-24] Settings: Super-Admin-only editor for the core payment
 * safeguards in system/config. Rules require lastChangedBy/lastChangedVia/
 * lastChangedAt stamps on browser writes; the systemConfigAudit trigger copies
 * every change into admin_audit_log. Server rules remain the enforcement. */
async function settingsConsole() {
  const main = $('apMain');
  main.innerHTML = '<h1 class="ap-h1">' + esc(tr('set_h')) + '</h1><div class="ap-loading">' + esc(tr('loading')) + '</div>';
  if (!ROLE.superAdmin) { main.innerHTML = '<h1 class="ap-h1">' + esc(tr('set_h')) + '</h1><div class="ap-empty">' + esc(tr('set_super_only')) + '</div>'; return; }
  let cfg = {};
  try { const snap = await skh.getDoc(skh.doc(skh.db, 'system', 'config')); cfg = (snap.exists() ? snap.data() : {}) || {}; }
  catch (e) { main.innerHTML = '<h1 class="ap-h1">' + esc(tr('set_h')) + '</h1><div class="ap-empty ap-empty--err">' + esc(tr('rec_denied')) + '</div>'; return; }
  const num = (v) => (v == null || v === '') ? '' : String(v);
  main.innerHTML = '<h1 class="ap-h1">' + esc(tr('set_h')) + '</h1><p class="ap-muted">' + esc(tr('set_note')) + '</p>'
    + '<section class="ap-card">'
    + '<label>' + esc(tr('set_dual')) + ' <input id="apSetDual" inputmode="numeric" value="' + esc(num(cfg.withdrawals && cfg.withdrawals.dualApprovalMin)) + '"></label>'
    + '<label>' + esc(tr('set_maxpay')) + ' <input id="apSetMaxPay" inputmode="numeric" value="' + esc(num(cfg.pilotLimits && cfg.pilotLimits.maxPaymentTSh)) + '"></label>'
    + '<label>' + esc(tr('set_maxwd')) + ' <input id="apSetMaxWd" inputmode="numeric" value="' + esc(num(cfg.pilotLimits && cfg.pilotLimits.maxWithdrawalTSh)) + '"></label>'
    + '<button type="button" class="ap-btn" id="apSetBtn">' + esc(tr('set_save')) + '</button>'
    + '<p class="ap-msg" id="apSetMsg" role="alert"></p></section>';
  $('apSetBtn').addEventListener('click', async () => {
    const btn = $('apSetBtn'), msg = $('apSetMsg');
    const dual = Number($('apSetDual').value || 0);
    const maxPayRaw = $('apSetMaxPay').value.trim(), maxWdRaw = $('apSetMaxWd').value.trim();
    btn.disabled = true; msg.textContent = '';
    try {
      if (!Number.isFinite(dual) || dual < 0) throw new Error('dual approval threshold invalid');
      const merged = Object.assign({}, cfg, {
        withdrawals: Object.assign({}, cfg.withdrawals || {}, { dualApprovalMin: Math.round(dual) }),
        pilotLimits: Object.assign({}, cfg.pilotLimits || {}),
        lastChangedBy: skh.auth.currentUser.uid, lastChangedVia: 'browser', lastChangedAt: new Date().toISOString(),
      });
      if (maxPayRaw === '') delete merged.pilotLimits.maxPaymentTSh;
      else { const n = Number(maxPayRaw); if (!Number.isFinite(n) || n <= 0) throw new Error('max payment invalid'); merged.pilotLimits.maxPaymentTSh = Math.round(n); }
      if (maxWdRaw === '') delete merged.pilotLimits.maxWithdrawalTSh;
      else { const n2 = Number(maxWdRaw); if (!Number.isFinite(n2) || n2 <= 0) throw new Error('max withdrawal invalid'); merged.pilotLimits.maxWithdrawalTSh = Math.round(n2); }
      await skh.setDoc(skh.doc(skh.db, 'system', 'config'), merged);
      cfg = merged;
      msg.textContent = tr('set_ok');
    } catch (e) { msg.textContent = tr('set_failed') + ' (' + ((e && (e.code || e.message)) || '') + ')'; }
    finally { btn.disabled = false; }
  });
}

async function open(key) {
  if (typeof key === 'string' && key.startsWith('unavailable:')) {
    if (!ROLE.admin && !ROLE.superAdmin) return;
    const slug = key.slice(12);
    if (slug !== 'denied' && !canOpenRoute(slug)) return;
    const label = L2(ROUTE_LABELS[slug] || slug), main = $('apMain');
    CURRENT = key; nav();
    try { history.replaceState(null, '', '/' + slug); } catch (e) {}
    main.innerHTML = '<h1 class="ap-h1">' + esc(label) + '</h1><div class="ap-empty">' + esc(tr('module_unavailable')) + '</div>';
    main.focus({ preventScroll: true });
    return;
  }
  const it = find(key); if (!it || !allowed(it[2], key)) return;
  CURRENT = key; nav();
  const o = it[2], main = $('apMain');
  try { history.replaceState(null, '', '#' + key); } catch (e) {}
  document.body.classList.remove('ap-nav-open'); $('apMenuBtn').setAttribute('aria-expanded', 'false');
  if (o.records) return records(o.records, L2(it[1]));
  if (o.finance) return financeConsole();
  if (o.notifications) return notificationsConsole();
  if (o.settings) return settingsConsole();
  // existing Admin Control Center view, rendered inside the portal (its own modal is re-parented and shown inline)
  main.innerHTML = '';
  if (typeof window.skhOpenAdminControlCenter !== 'function') { main.innerHTML = '<div class="ap-empty ap-empty--err">' + esc(tr('tools_missing')) + '</div>'; return; }
  await window.skhOpenAdminControlCenter(o.cc);
  const cc = document.getElementById('skhAdminCC');
  if (cc) { main.appendChild(cc); cc.classList.add('ap-cc'); }
  main.focus({ preventScroll: true });
}

async function claims(user) {
  const token = await user.getIdTokenResult(true);
  const claims = token.claims || {};
  const who = ((await skh.callFunction('adminWhoAmI', {})) || {}).data || {};
  if (who.uid !== user.uid) throw new Error('Server identity did not match the signed-in account.');
  const role = who.role || '';
  return {
    admin: who.admin === true,
    superAdmin: who.superAdmin === true,
    support: role === 'support' || role === 'customerSupportAdmin',
    legacyAdmin: role === 'admin',
    role,
    permissions: Array.isArray(who.permissions) ? who.permissions : [],
    tokenAdmin: claims.admin === true || claims.superAdmin === true || claims.role === 'admin' || claims.role === 'superAdmin',
    email: user.email || ''
  };
}

const ADMIN_SESSION_STARTED = 'sokohai_admin_session_started';
const ADMIN_SESSION_ACTIVITY = 'sokohai_admin_session_activity';
const ADMIN_SESSION_MAX_AGE = 8 * 60 * 60 * 1000;
const ADMIN_SESSION_IDLE = 20 * 60 * 1000;
let adminSessionTimer = null;
let sessionListenersInstalled = false;
let endingAdminSession = null;
let memorySessionStarted = 0;
let memorySessionActivity = 0;
let mfaResolver = null;
let mfaEnrollmentSecret = null;
let mfaEnrolledNotice = false;
function sessionStorageValue(key) {
  try { return sessionStorage.getItem(key); } catch (e) {
    return key === ADMIN_SESSION_STARTED ? memorySessionStarted : memorySessionActivity;
  }
}
function setSessionStorageValue(key, value) {
  if (key === ADMIN_SESSION_STARTED) memorySessionStarted = Number(value) || 0;
  else memorySessionActivity = Number(value) || 0;
  try { sessionStorage.setItem(key, String(value)); } catch (e) {}
}
function removeSessionStorageValue(key) {
  if (key === ADMIN_SESSION_STARTED) memorySessionStarted = 0;
  else memorySessionActivity = 0;
  try { sessionStorage.removeItem(key); } catch (e) {}
}
function clearAdminSessionState() {
  removeSessionStorageValue(ADMIN_SESSION_STARTED);
  removeSessionStorageValue(ADMIN_SESSION_ACTIVITY);
  if (adminSessionTimer) window.clearInterval(adminSessionTimer);
  adminSessionTimer = null;
  mfaResolver = null;
  mfaEnrollmentSecret = null;
}
function sessionIsExpired(now) {
  const started = Number(sessionStorageValue(ADMIN_SESSION_STARTED)) || 0;
  const activity = Number(sessionStorageValue(ADMIN_SESSION_ACTIVITY)) || started;
  return !!started && (now - started >= ADMIN_SESSION_MAX_AGE || now - activity >= ADMIN_SESSION_IDLE);
}
async function checkAdminSessionExpiry() {
  if (!skh.auth.currentUser || !sessionIsExpired(Date.now())) return false;
  await endAdminSession();
  return true;
}
function recordAdminActivity() {
  if (!skh.auth.currentUser || !Number(sessionStorageValue(ADMIN_SESSION_STARTED))) return;
  if (sessionIsExpired(Date.now())) { endAdminSession(); return; }
  setSessionStorageValue(ADMIN_SESSION_ACTIVITY, Date.now());
}
async function startAdminSession(user) {
  if (!user) return false;
  const now = Date.now();
  const existingStart = Number(sessionStorageValue(ADMIN_SESSION_STARTED)) || 0;
  const started = existingStart || now;
  if (existingStart && sessionIsExpired(now)) {
    await endAdminSession();
    return false;
  }
  setSessionStorageValue(ADMIN_SESSION_STARTED, started);
  setSessionStorageValue(ADMIN_SESSION_ACTIVITY, now);
  if (!sessionListenersInstalled) {
    sessionListenersInstalled = true;
    ['pointerdown', 'keydown', 'touchstart'].forEach(type => window.addEventListener(type, recordAdminActivity, { passive: true }));
    window.addEventListener('focus', checkAdminSessionExpiry);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkAdminSessionExpiry(); });
  }
  if (!adminSessionTimer) {
    adminSessionTimer = window.setInterval(checkAdminSessionExpiry, 30000);
  }
  return true;
}
async function endAdminSession() {
  if (endingAdminSession) return endingAdminSession;
  clearAdminSessionState();
  endingAdminSession = (async () => {
    try { await skh.signOut(skh.auth); } catch (e) {}
    endingAdminSession = null;
  })();
  return endingAdminSession;
}
function showMfaCard(titleKey, messageKey, secret) {
  show($('apLoginForm'), false); show($('apActivate'), false); show($('apApp'), false); show($('apLogin'), true);
  let card = $('apMfaCard');
  if (!card) { card = document.createElement('section'); card.id = 'apMfaCard'; card.className = 'ap-card'; $('apLogin').appendChild(card); }
  card.innerHTML = '<h1></h1><p class="ap-muted"></p>' + (secret ? '<p class="ap-muted ap-mfa-label"></p><code class="ap-mfa-secret"></code>' : '') + '<form><label for="apMfaCode"></label><input id="apMfaCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required><button type="submit" class="ap-btn"></button><p class="ap-msg" role="alert"></p></form><button type="button" class="ap-btn ap-btn--ghost ap-mfa-cancel"></button>';
  card.querySelector('h1').textContent = tr(titleKey);
  card.querySelector('p').textContent = tr(messageKey);
  if (secret) {
    card.querySelector('.ap-mfa-label').textContent = tr('mfa_manual_key');
    card.querySelector('.ap-mfa-secret').textContent = secret;
  }
  card.querySelector('label').textContent = tr('mfa_code');
  card.querySelector('form button').textContent = tr('mfa_verify');
  card.querySelector('.ap-mfa-cancel').textContent = tr('mfa_cancel');
  card.querySelector('form').addEventListener('submit', async event => {
    event.preventDefault();
    const input = card.querySelector('#apMfaCode');
    const code = input.value.trim();
    const error = card.querySelector('.ap-msg');
    const button = card.querySelector('form button');
    button.disabled = true;
    try {
      if (mfaResolver) {
        const hint = mfaResolver.hints.find(item => item.factorId === TotpMultiFactorGenerator.FACTOR_ID);
        if (!hint) throw new Error('Unsupported MFA factor.');
        const assertion = TotpMultiFactorGenerator.assertionForSignIn(hint.uid, code);
        await mfaResolver.resolveSignIn(assertion);
        mfaResolver = null;
        return;
      }
      const user = skh.auth.currentUser;
      if (!user || !mfaEnrollmentSecret) throw new Error('MFA enrollment is no longer available.');
      const assertion = TotpMultiFactorGenerator.assertionForEnrollment(mfaEnrollmentSecret, code);
      await multiFactor(user).enroll(assertion, 'SokoHai Admin Portal');
      mfaEnrollmentSecret = null;
      mfaEnrolledNotice = true;
      await endAdminSession();
    } catch (e) { error.textContent = tr('mfa_failed'); input.select(); }
    finally { button.disabled = false; }
  });
  card.querySelector('.ap-mfa-cancel').addEventListener('click', endAdminSession);
}
async function requireMfaEnrollment(user) {
  if (multiFactor(user).enrolledFactors.some(factor => factor.factorId === TotpMultiFactorGenerator.FACTOR_ID)) return false;
  const session = await multiFactor(user).getSession();
  mfaEnrollmentSecret = await TotpMultiFactorGenerator.generateSecret(session);
  showMfaCard('mfa_setup_h', 'mfa_setup_note', mfaEnrollmentSecret.secretKey);
  return true;
}
function showLoginForm(msg) {
  const card = $('apMfaCard'); if (card) card.remove();
  show($('apActivate'), false); show($('apLoginForm'), true);
  show($('apApp'), false); show($('apLogin'), true);
  $('apLoginMsg').textContent = msg || '';
}
async function deny(msg) {
  await endAdminSession();
  showLoginForm(msg);
}
/* [ADMIN 2026-12-11] No claims on the token: ask the SERVER (adminWhoAmI). If its policy (functions/.env
 * SUPER_ADMIN_EMAILS / ADMIN_EMAILS, verified e-mail only) grants this account a role, offer to activate it as
 * claims (adminActivateMyClaims, audited). The page never decides the role itself and holds no address. */
let SERVER_WHO = null;   // last adminWhoAmI answer for the signed-in account (server truth)
async function offerActivation(user) {
  if (user.emailVerified !== true) return deny(tr('act_unverified'));
  let who = null;
  try { who = ((await skh.callFunction('adminWhoAmI', {})) || {}).data || null; }
  catch (e) { return deny(tr('server_down')); }
  if (!who || !(who.admin || who.superAdmin)) return deny(tr('no_access'));
  SERVER_WHO = Object.assign({ uid: user.uid }, who);
  show($('apLoginForm'), false); show($('apApp'), false); show($('apLogin'), true); show($('apActivate'), true);
  $('apActivateMsg').textContent = '';
  $('apActivateWho').textContent = tr(who.superAdmin ? 'act_as_super' : 'act_as_admin').replace('{e}', user.email || '');
}
async function activate() {
  const user = skh.auth && skh.auth.currentUser; if (!user) return showLoginForm('');
  const btn = $('apActivateBtn'), msg = $('apActivateMsg');
  btn.disabled = true; btn.textContent = tr('act_busy'); msg.textContent = '';
  try {
    await skh.callFunction('adminActivateMyClaims', {});
    await user.getIdToken(true);            // pick up the new claims now (no sign-out needed)
    await onUser(user);
  } catch (e) {
    // The activation callable is not deployed yet (endpoint missing / unreachable) but the server already
    // confirmed the role: open the portal in limited mode instead of locking the administrator out.
    const notDeployed = !!(e && (e.fnDown === true || e.kind === 'missing' || /not-found|unimplemented/.test(String(e.code || ''))));
    if (notDeployed && SERVER_WHO && SERVER_WHO.uid === user.uid && (SERVER_WHO.admin || SERVER_WHO.superAdmin)) {
      return enterServerMode(user, SERVER_WHO);
    }
    msg.textContent = (e && e.friendlyMessage) || tr('act_failed');
  } finally { btn.disabled = false; btn.textContent = tr('act_btn'); }
}
function enterServerMode(user, who) {
  ROLE = { admin: who.admin === true || who.superAdmin === true, superAdmin: who.superAdmin === true, legacyAdmin: who.role === 'admin', support: who.role === 'support', role: who.role || '', permissions: who.permissions || [], email: user.email || '', serverOnly: true };
  show($('apActivate'), false); show($('apLoginForm'), true);
  $('apWho').textContent = ROLE.email; setRoleLabel();
  let note = $('apServerNote');
  if (!note) { note = document.createElement('p'); note.id = 'apServerNote'; note.className = 'ap-msg'; note.setAttribute('role', 'status'); $('apApp').insertBefore(note, $('apApp').children[1] || null); }
  note.textContent = tr('server_mode');
  show($('apLogin'), false); show($('apApp'), true);
  open(initialSection());
}

async function onUser(user) {
  show($('apBoot'), false);
  if (!user) {
    ROLE = { admin: false, superAdmin: false, support: false, role: '', permissions: [] };
    clearAdminSessionState();
    const message = mfaEnrolledNotice ? tr('mfa_enrolled') : '';
    mfaEnrolledNotice = false;
    showLoginForm(message);
    return;
  }
  if (!await startAdminSession(user)) return;
  try { ROLE = await claims(user); } catch (e) { return deny(tr('server_down')); }
  if (!ROLE.admin && !ROLE.support) return deny(tr('no_access'));
  if (user.emailVerified !== true) return deny(tr('act_unverified'));
  if ((ROLE.role === 'admin' || ROLE.role === 'superAdmin') && !ROLE.tokenAdmin) return offerActivation(user);
  try { if (await requireMfaEnrollment(user)) return; }
  catch (e) { return deny(tr('mfa_unavailable')); }
  show($('apActivate'), false); show($('apLoginForm'), true);
  $('apWho').textContent = ROLE.email; setRoleLabel();
  show($('apLogin'), false); show($('apApp'), true);
  open(initialSection());
}

function showMfaSignIn(error) {
  try {
    mfaResolver = getMultiFactorResolver(skh.auth, error);
    const hasTotp = mfaResolver.hints.some(hint => hint.factorId === TotpMultiFactorGenerator.FACTOR_ID);
    if (!hasTotp) throw new Error('This account does not have a supported TOTP factor enrolled.');
    showMfaCard('mfa_signin_h', 'mfa_signin_note', null);
  } catch (e) {
    mfaResolver = null;
    showLoginForm(e.message || tr('login_fail'));
  }
}
function wire() {
  $('apLoginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('apLoginMsg'); msg.textContent = '';
    const btn = $('apSignIn'); btn.disabled = true;
    try {
      await setPersistence(skh.auth, browserSessionPersistence);
      await skh.signInWithEmailAndPassword(skh.auth, $('apEmail').value.trim(), $('apPass').value);
    } catch (err) {
      if (err && err.code === 'auth/multi-factor-auth-required') showMfaSignIn(err);
      else msg.textContent = /wrong-password|invalid-credential|user-not-found|invalid-email/.test(String(err && err.code)) ? tr('bad_login') : /too-many/.test(String(err && err.code)) ? tr('too_many') : tr('login_fail');
    } finally { btn.disabled = false; }
  });
  $('apGoogle').addEventListener('click', async () => {
    try {
      await setPersistence(skh.auth, browserSessionPersistence);
      const provider = new skh.GoogleAuthProvider();
      await skh.signInWithPopup(skh.auth, provider);
    } catch (error) {
      if (error && error.code === 'auth/multi-factor-auth-required') showMfaSignIn(error);
      else $('apLoginMsg').textContent = tr('google_fail');
    }
  });
  $('apSignOut').addEventListener('click', endAdminSession);
  $('apActivateBtn').addEventListener('click', activate);
  $('apActivateCancel').addEventListener('click', endAdminSession);
  $('apNav').addEventListener('click', (e) => { const b = e.target.closest('[data-ap]'); if (b) open(b.getAttribute('data-ap')); });
  $('apMenuBtn').addEventListener('click', () => { const on = document.body.classList.toggle('ap-nav-open'); $('apMenuBtn').setAttribute('aria-expanded', String(on)); });
  document.querySelectorAll('[data-ap-lang]').forEach(b => b.addEventListener('click', () => setLang(LANG === 'en' ? 'sw' : 'en')));
  applyStatic();
  setPersistence(skh.auth, browserSessionPersistence)
    .then(() => skh.onAuthStateChanged(skh.auth, onUser))
    .catch(() => showLoginForm(tr('login_fail')));
}
window.skhAdminPortal = { open, role: () => Object.assign({}, ROLE), setLang, lang: () => LANG };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
