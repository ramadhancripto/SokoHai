#!/usr/bin/env node
/**
 * [REMEDIATION 2026-11 C1] Firestore security exposure matrix against the LOCAL
 * firestore.rules (repo = production code to be deployed, NOT the live database).
 *
 * Covers the assessment C1 matrix: anonymous / member / seller / admin across
 * read + write + delete + query, cross-user access and privilege escalation,
 * while asserting the public marketplace (product browse for signed-in users)
 * stays open by design.
 *
 * Needs the Firestore emulator (no npm dependencies):
 *   node tools/test_c1_exposure_local.mjs   (FIRESTORE_EMULATOR_HOST set by the runner)
 * Exits 2 (BLOCKED) without an emulator — it never reports a pass it did not run.
 * It reads/writes ONLY synthetic demo documents under demo-sokohai.
 */
const HOST = process.env.FIRESTORE_EMULATOR_HOST;
if (!HOST) {
  console.error('BLOCKED: FIRESTORE_EMULATOR_HOST haijawekwa (emulator inahitajika).');
  process.exit(2);
}
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-sokohai';
if (!/^(127\.0\.0\.1|localhost)$/.test(HOST.split(':')[0])) {
  console.error('BLOCKED: refusing to run against a non-local emulator: ' + HOST);
  process.exit(2);
}
const BASE = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;

function b64(o) { return Buffer.from(JSON.stringify(o)).toString('base64url'); }
function token(uid, extra = {}) {
  const now = Math.floor(Date.now() / 1000);
  return b64({ alg: 'none', typ: 'JWT' }) + '.' + b64(Object.assign({
    iss: 'https://securetoken.google.com/' + PROJECT, aud: PROJECT, auth_time: now,
    user_id: uid, sub: uid, iat: now, exp: now + 3600,
    firebase: { identities: {}, sign_in_provider: 'password' }
  }, extra)) + '.';
}
const OWNER = 'owner';
const ANON = null;
const alice = token('alice', { email: 'alice@c1.test', email_verified: true });
const bob = token('bob', { email: 'bob@c1.test', email_verified: true });
const admin = token('ops', { email: 'ops@c1.test', email_verified: true, admin: true });

function enc(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
}
function fields(o) { return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)])); }
async function call(method, url, tok, body) {
  const res = await fetch(url, {
    method,
    headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}),
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, ok: res.ok, text: await res.text() };
}
const getDoc = (tok, path) => call('GET', `${BASE}/${path}`, tok);
const setDoc = (tok, path, data) => call('PATCH', `${BASE}/${path}`, tok, { fields: fields(data) });
const updDoc = (tok, path, data) => call('PATCH', `${BASE}/${path}?` +
  Object.keys(data).map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&') +
  '&currentDocument.exists=true', tok, { fields: fields(data) });
const delDoc = (tok, path) => call('DELETE', `${BASE}/${path}`, tok);
async function list(tok, collection, where) {
  const sq = { from: [{ collectionId: collection }], limit: 20 };
  if (where) sq.where = { fieldFilter: { field: { fieldPath: where[0] }, op: 'EQUAL', value: enc(where[1]) } };
  return call('POST', `${BASE}:runQuery`, tok, { structuredQuery: sq });
}

let pass = 0, fail = 0; const failures = [];
async function expect(label, want, p) {
  const r = await p;
  const allowed = r.ok || r.status === 404; // 404 = rules allowed the read, document absent
  const good = (want === 'ALLOW') === allowed;
  if (good) { pass++; console.log(`PASS  ${want.padEnd(5)} ${label}`); }
  else { fail++; failures.push(label); console.log(`FAIL  expected ${want} got ${allowed ? 'ALLOW' : 'DENY'} (${r.status}) ${label}\n      ${r.text.slice(0, 180)}`); }
}

const PRODUCT = (uid, title) => ({
  userId: uid, title, price: 1000, stock: 3, status: 'active',
  publicationStatus: 'published', availabilityStatus: 'available',
  createdAt: '2026-11-29T00:00:00Z', updatedAt: '2026-11-29T00:00:00Z'
});

async function main() {
  await call('DELETE', `http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, null);

  await setDoc(OWNER, 'users/alice', { uid: 'alice', fullName: 'Alice', phone: '0711111111', walletBalance: 0, followers: [], following: [] });
  await setDoc(OWNER, 'users/bob', { uid: 'bob', fullName: 'Bob', phone: '0722222222', walletBalance: 0, followers: [], following: [] });
  await setDoc(OWNER, 'products/p1', PRODUCT('bob', 'Simu ya Bob'));
  await setDoc(OWNER, 'products/p2', PRODUCT('alice', 'Nguo ya Alice'));
  await setDoc(OWNER, 'orders/o1', { buyerId: 'alice', sellerId: 'bob', amount: 1000, status: 'held', paymentStatus: 'paid' });
  await setDoc(OWNER, 'orders/o2', { buyerId: 'mallory', sellerId: 'bob', amount: 700, status: 'held', paymentStatus: 'paid' });
  await setDoc(OWNER, 'orders/o3', { buyerId: 'mallory', sellerId: 'carol', amount: 400, status: 'held', paymentStatus: 'paid' });
  await setDoc(OWNER, 'admin_audit_log/audit1', { actor: 'ops', action: 'moderate', at: '2026-11-29T01:00:00Z' });
  await setDoc(OWNER, 'system/config', { fees: { enabled: false } });

  console.log('\n-- A. ANONYMOUS (no token): private data must not leak');
  await expect('A1 anon get users/alice', 'DENY', getDoc(ANON, 'users/alice'));
  await expect('A2 anon list users', 'DENY', list(ANON, 'users'));
  /* Product catalog is PUBLIC by design: `allow read: if true` (guest browsing on
     sokohai.com). The exposure boundary is people/orders/money, not listings. */
  await expect('A3 anon get products/p1 (public catalog by design)', 'ALLOW', getDoc(ANON, 'products/p1'));
  await expect('A4 anon list products (public catalog by design)', 'ALLOW', list(ANON, 'products'));
  await expect('A5 anon get orders/o1', 'DENY', getDoc(ANON, 'orders/o1'));
  await expect('A6 anon list orders', 'DENY', list(ANON, 'orders'));
  await expect('A7 anon get system/config', 'DENY', getDoc(ANON, 'system/config'));
  await expect('A8 anon create product', 'DENY', setDoc(ANON, 'products/anon1', PRODUCT('bob', 'Haramu')));
  await expect('A9 anon delete products/p1', 'DENY', delDoc(ANON, 'products/p1'));

  console.log('\n-- M. MEMBER alice: marketplace open, private records closed');
  await expect('M1 member list products (public marketplace preserved)', 'ALLOW', list(alice, 'products'));
  await expect('M2 member get another seller product', 'ALLOW', getDoc(alice, 'products/p1'));
  await expect('M3 member query products by own userId', 'ALLOW', list(alice, 'products', ['userId', 'alice']));
  await expect('M4 member get own private profile', 'ALLOW', getDoc(alice, 'users/alice'));
  await expect('M5 member get other member private profile', 'DENY', getDoc(alice, 'users/bob'));
  await expect('M6 member get order they are not party to', 'DENY', getDoc(alice, 'orders/o2'));
  await expect('M7 member list all orders (query cannot satisfy per-doc rule)', 'DENY', list(alice, 'orders'));
  await expect('M8 cross-user: alice updates bobs product title', 'DENY', updDoc(alice, 'products/p1', { title: 'Nimeibiwa' }));
  await expect('M9 owner edits own product title', 'ALLOW', updDoc(alice, 'products/p2', { title: 'Nguo mpya', updatedAt: '2026-11-29T01:00:00Z' }));
  await expect('M10 escalation: owner sets own moderationStatus', 'DENY', updDoc(alice, 'products/p2', { moderationStatus: 'approved', updatedAt: '2026-11-29T01:00:00Z' }));
  await expect('M11 escalation: owner reassigns product userId', 'DENY', updDoc(alice, 'products/p2', { userId: 'bob', updatedAt: '2026-11-29T01:00:00Z' }));
  await expect('M12 escalation: owner flags own product boosted', 'DENY', updDoc(alice, 'products/p2', { isBoosted: true, updatedAt: '2026-11-29T01:00:00Z' }));
  await expect('M13 inventory is server-only: owner direct stock edit', 'DENY', updDoc(alice, 'products/p2', { stock: 999, updatedAt: '2026-11-29T01:00:00Z' }));
  await expect('M14 escalation: self-grant isApprovedAgent on own profile', 'DENY', updDoc(alice, 'users/alice', { isApprovedAgent: true }));
  await expect('M15 escalation: create product owned by someone else', 'DENY', setDoc(alice, 'products/x1', PRODUCT('bob', 'Mipango')));
  await expect('M16 hard delete disabled for everyone (flag/archive instead)', 'DENY', delDoc(alice, 'products/p2'));

  console.log('\n-- S. SELLER bob: own-product edits allowed, privileged fields denied');
  await expect('S1 seller edits own product title', 'ALLOW', updDoc(bob, 'products/p1', { title: 'Simu bei nafuu', updatedAt: '2026-11-29T01:00:00Z' }));
  await expect('S2 seller cannot set moderationStatus', 'DENY', updDoc(bob, 'products/p1', { moderationStatus: 'approved', updatedAt: '2026-11-29T01:00:00Z' }));
  await expect('S3 seller cannot boost own product', 'DENY', updDoc(bob, 'products/p1', { isBoosted: true, updatedAt: '2026-11-29T01:00:00Z' }));
  await expect('S4 seller archives own listing first (recycle-bin precondition)', 'ALLOW',
    updDoc(bob, 'products/p1', { publicationStatus: 'archived', status: 'archived', archivedAt: '2026-11-29T01:00:00Z', updatedAt: '2026-11-29T01:00:00Z' }));
  await expect('S5 seller recycle-bin purge of archived listing (flag only, record kept)', 'ALLOW',
    updDoc(bob, 'products/p1', { permanentlyDeleted: true, permanentlyDeletedAt: '2026-11-29T01:30:00Z', updatedAt: '2026-11-29T01:30:00Z' }));
  await expect('S6 purged record is frozen (no further seller edit)', 'DENY', updDoc(bob, 'products/p1', { title: 'Baada ya futa', updatedAt: '2026-11-29T02:00:00Z' }));
  await expect('S7 seller reads an order they sell (party to it)', 'ALLOW', getDoc(bob, 'orders/o2'));
  await expect('S8 seller cannot read orders they are not party to', 'DENY', getDoc(bob, 'orders/o3'));

  console.log('\n-- D. ADMIN (verified admin claim): moderation powers, still bounded');
  await expect('D1 admin reads an order they are not party to', 'ALLOW', getDoc(admin, 'orders/o2'));
  await expect('D2 admin reads a member private profile', 'ALLOW', getDoc(admin, 'users/bob'));
  await expect('D3 admin moderates product (audit log + stamps present)', 'ALLOW',
    updDoc(admin, 'products/p2', {
      moderationStatus: 'approved', moderatedBy: 'ops', moderatedAt: '2026-11-29T01:00:00Z',
      moderationAuditId: 'audit1',
      lastChangedBy: 'ops', lastChangedAt: '2026-11-29T01:00:00Z', updatedAt: '2026-11-29T01:00:00Z'
    }));
  await expect('D4 admin edits any product title (audit stamp pair present)', 'ALLOW',
    updDoc(admin, 'products/p1', { title: 'Simu (imehakikiwa)', lastChangedBy: 'ops', lastChangedAt: '2026-11-29T01:00:00Z', updatedAt: '2026-11-29T01:00:00Z' }));
  await expect('D5 admin cannot mint walletBalance via profile write', 'DENY', updDoc(admin, 'users/alice', { walletBalance: 999999 }));
  await expect('D6 admin moderation without audit stamp denied', 'DENY', updDoc(admin, 'products/p2', { moderationStatus: 'rejected' }));

  console.log(`\nC1 EXPOSURE MATRIX (local rules): ${pass} passed, ${fail} failed`);
  if (fail) { console.log('FAILED: ' + failures.join(' | ')); process.exitCode = 1; }
}
main().catch(e => { console.error(e); process.exit(1); });
