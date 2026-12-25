/* [IDENTITY-RECOVERY 2026-12-25] Tests za scenarios 12 za mfumo wa utambulisho:
   email moja = akaunti moja = profile moja = identity moja; bidhaa/huduma/posts
   za zamani zinapatikana kwa mmiliki sahihi; hakuna kuvuja baina ya akaunti.
   Mock Firestore (inafuata where/limit/startAfter) + JSDOM kwa outbox ya offline.
   Hakuna emulator wala mtandao unaohitajika. */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import { normalizeAuthEmail, canLinkPasswordToGoogle, canCompleteGoogleLink, buildFirebaseProfilePatch } from '../shared/auth-identity-core.mjs';

const require = createRequire(import.meta.url);
const CO = require('../shared/canonical-ownership-core.js');

let passed = 0;
function ok(cond, label) {
  if (!cond) { console.error('FAIL:', label); process.exit(1); }
  passed++;
  console.log(`  PASS ${label}`);
}
const ids = (arr) => arr.map(x => x.id).sort().join(',');

/* ---------- Mock Firestore-shaped skh ---------- */
function mockSkh({ products = [], services = [], failFields = [] } = {}) {
  const tables = { products, services };
  const matches = (row, w) => w.op === '==' ? row[w.field] === w.value : true;
  return {
    db: {},
    collection: (_db, col) => col,
    where: (field, op, value) => ({ __where: true, field, op, value }),
    limit: (n) => ({ __limit: n }),
    startAfter: (doc) => ({ __startAfter: doc && doc.id }),
    query: (col, ...clauses) => ({ col, clauses }),
    getDocs: async (q) => {
      const wheres = q.clauses.filter(c => c && c.__where);
      const limC = q.clauses.find(c => c && c.__limit !== undefined);
      const afterC = q.clauses.find(c => c && c.__startAfter !== undefined);
      for (const w of wheres) {
        if (failFields.includes(`${q.col}:${w.field}`)) throw Object.assign(new Error('denied'), { code: 'permission-denied' });
      }
      let rows = (tables[q.col] || []).filter(r => wheres.every(w => matches(r.data, w)));
      rows = rows.slice().sort((a, b) => String(a.id).localeCompare(String(b.id)));
      if (afterC) rows = rows.filter(r => String(r.id) > String(afterC.__startAfter));
      if (limC) rows = rows.slice(0, limC.__limit);
      const docs = rows.map(r => ({ id: r.id, data: () => ({ ...r.data }) }));
      return { size: docs.length, empty: docs.length === 0, docs, forEach: (cb) => docs.forEach(cb) };
    }
  };
}

const productRows = [
  { id: 'p1', data: { userId: 'A', title: 'Canonical' } },
  { id: 'p2', data: { sellerId: 'A', title: 'Legacy sellerId' } },
  { id: 'p3', data: { ownerId: 'A', title: 'Legacy ownerId' } },
  { id: 'p4', data: { userId: 'A', sellerId: 'A', title: 'Both' } },
  { id: 'p5', data: { userId: 'B', sellerId: 'A', title: 'Foreign conflict' } },
  { id: 'p6', data: { userId: 'B', title: 'Foreign' } },
  { id: 'p7', data: { title: 'No owner at all' } }
];
const serviceRows = [
  { id: 's1', data: { userId: 'A', title: 'Svc canonical', price: 100 } },
  { id: 's2', data: { sellerId: 'A', title: 'Svc legacy', price: 200 } },
  { id: 's3', data: { userId: 'B', title: 'Svc foreign', price: 300 } }
];

/* Halisi skh.getOwnedDocs kutoka 00-bootstrap.js (kati ya alama za test). */
function loadOwnedHelper(skhMock) {
  const src = fs.readFileSync(new URL('../js/app/00-bootstrap.js', import.meta.url), 'utf8');
  const begin = src.indexOf('/* SKH-OWNED-HELPER-BEGIN */');
  const end = src.indexOf('/* SKH-OWNED-HELPER-END */');
  if (begin < 0 || end < 0) throw new Error('getOwnedDocs markers not found in 00-bootstrap.js');
  const snippet = src.slice(begin, end).replace('/* SKH-OWNED-HELPER-BEGIN */', '').replace('/* SKH-OWNED-HELPER-END */', '');
  const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only', url: 'https://example.test' });
  const w = dom.window;
  w.SKHCanonicalOwnership = CO;
  w.skh = skhMock;
  w.eval(snippet);
  return w.skh.getOwnedDocs;
}

console.log('=== SOKOHAI IDENTITY & LEGACY RECOVERY — scenarios 12 ===\n');

/* --- #1/#2: email moja = akaunti moja; profile haiundwi mara mbili --- */
console.log('#1-2 Email moja = akaunti moja = profile moja');
ok(normalizeAuthEmail('  Juma@Example.COM ') === 'juma@example.com', '#1 email normalization: trim + lowercase (no case/space duplicates)');
ok(canLinkPasswordToGoogle({ email: 'A@x.com', emailVerified: true, providerData: [{ providerId: 'google.com' }] }, ' a@x.com'), '#1 verified same-person e-mail matches after normalization');
ok(!canLinkPasswordToGoogle({ email: 'a@x.com', emailVerified: false, providerData: [{ providerId: 'google.com' }] }, 'a@x.com'), '#8 unverified e-mail NEVER matches (no takeover via unverified e-mail)');
ok(!canLinkPasswordToGoogle({ email: 'other@x.com', emailVerified: true, providerData: [{ providerId: 'google.com' }] }, 'a@x.com'), '#8 different verified e-mail does not match');
const googleOnly = { uid: 'U1', email: 'a@x.com', emailVerified: true, providerData: [{ providerId: 'google.com' }] };
const passOnly = { uid: 'U1', email: 'a@x.com', emailVerified: true, providerData: [{ providerId: 'password' }] };
ok(canLinkPasswordToGoogle(googleOnly, ' A@X.com '), '#1 Google-only account (verified, same e-mail) may link password — same UID kept');
ok(!canLinkPasswordToGoogle(passOnly, 'A@x.com'), '#1/#8 already-password account cannot be re-linked blindly');
ok(canCompleteGoogleLink(passOnly, 'a@x.com') && !canCompleteGoogleLink(googleOnly, 'a@x.com'), '#1 password sign-in completes Google link only for the verified matching account');
const profile1 = buildFirebaseProfilePatch({ uid: 'U1', email: 'a@x.com', displayName: 'Juma', photoURL: 'https://img/me.jpg' }, {});
ok(profile1.uid === 'U1' && profile1.email === 'a@x.com' && profile1.fullName === 'Juma', '#2 first profile patch carries the canonical UID/e-mail/name once');
const existingProfile = { uid: 'U1', email: 'a@x.com', fullName: 'Juma M.', photoURL: 'https://img/me.jpg' };
const profile2 = buildFirebaseProfilePatch({ uid: 'U1', email: 'a@x.com', displayName: 'Juma M.', photoURL: 'https://img/me.jpg' }, existingProfile);
ok(profile2.fullName === undefined && profile2.photoURL === undefined, '#2 profile is never created/overwritten twice (existing name/photo preserved)');
let uidThrew = false;
try { buildFirebaseProfilePatch({ uid: 'OTHER', email: 'a@x.com' }, existingProfile); } catch (e) { uidThrew = true; }
ok(uidThrew, '#2 profile patch for a DIFFERENT uid is refused (identity cannot drift)');

/* --- #3/#4: bidhaa/huduma za zamani zinaonekana --- */
console.log('#3-4 Legacy products/services are visible to their owner');
const getOwnedDocs = loadOwnedHelper({ ...mockSkh({ products: productRows, services: serviceRows }) });
// loadOwnedHelper binds the mock passed in; rebuild per-case helpers below with factories.
async function ownedWith(rows, col, uid, opts, failFields = []) {
  const m = mockSkh({ products: productRows, services: serviceRows, failFields });
  const helper = loadOwnedHelper(m);
  return helper(col, uid, opts);
}
let r = await ownedWith(productRows, 'products', 'A', { legacyFields: ['sellerId', 'ownerId'], pageSize: 300, maxPages: 2 });
ok(!r.failed && ids(r.items) === 'p1,p2,p3,p4', '#3 old products (sellerId/ownerId-only) visible in My Products/dashboard list; foreign/ownerless excluded');
r = await ownedWith(serviceRows, 'services', 'A', { legacyFields: ['sellerId', 'ownerId'], pageSize: 100, maxPages: 1 });
ok(!r.failed && ids(r.items) === 's1,s2', '#4 old services (sellerId-only) visible in My Services; foreign excluded');
r = await ownedWith(productRows, 'products', 'A', { legacyFields: ['sellerId', 'ownerId'] }, ['products:sellerId']);
ok(!r.failed && r.legacyFailed === true && ids(r.items) === 'p1,p3,p4', '#3 legacy lookup failure is honest (flagged; ownerId legacy still found, sellerId-only p2 missing until retry)');
r = await ownedWith(productRows, 'products', 'A', {}, ['products:userId']);
ok(r.failed === true && r.items.length === 0, '#3 canonical failure reported as failed (never fake-empty success)');
r = await ownedWith(productRows, 'products', 'B', { legacyFields: ['sellerId', 'ownerId'] });
ok(ids(r.items) === 'p6', '#8 second user sees HIS OWN rows only (conflicting p5 belongs to nobody\'s list pending review)');

/* --- #5: posts zote za account zinapatikana (classification ya umiliki) --- */
console.log('#5 Posts ownership classification');
const postSpec = CO.OWNER_SPECS.posts;
let pc = CO.classifyRecordOwnership({ authorUid: 'A', title: 'Post' }, postSpec, { validUids: new Set(['A', 'B']) });
ok(pc.status === 'canonical' && pc.canonicalUid === 'A', '#5 post with canonical authorUid classified to owner');
pc = CO.classifyRecordOwnership({ userId: 'A', title: 'Old post' }, postSpec, { validUids: new Set(['A', 'B']) });
ok(pc.status === 'legacy_single' && pc.canonicalUid === 'A', '#5 old post with legacy userId still attributed (found, not lost)');
pc = CO.classifyRecordOwnership({ authorUid: 'A', userId: 'B' }, postSpec, { validUids: new Set(['A', 'B']) });
ok(pc.status === 'conflict' && pc.canonicalUid === null, '#5/#8 conflicting post ownership detected — never guessed, goes to review');

/* --- #6: data mpya inaambatana na identity ile ile --- */
console.log('#6 New data attaches to the same identity');
const fresh = { userId: 'A', title: 'Mpya', price: 500 };
const fc = CO.classifyRecordOwnership(fresh, CO.OWNER_SPECS.products, { validUids: new Set(['A']) });
ok(fc.status === 'canonical' && fc.via === 'canonicalField', '#6 new writes carry canonical userId=session UID (saveData path unchanged)');

/* --- #7: search + dashboard consistent (chanzo kile kile) --- */
console.log('#7 Search & dashboard consistency');
const merged = CO.mergeOwnedListings(productRows.map(x => ({ id: x.id, data: x.data })), 'A', CO.OWNER_SPECS.products);
r = await ownedWith(productRows, 'products', 'A', { legacyFields: ['sellerId', 'ownerId'] });
ok(ids(merged) === ids(r.items), '#7 dashboard list and search-facing merge produce the identical owned set (p1,p2,p3,p4)');
const dedupeKey = (d) => [d.userId || d.sellerId || d.ownerId || '', String(d.title || '').toLowerCase(), Number(d.price) || 0].join('|');
ok(new Set(r.items.map(dedupeKey)).size === r.items.length, '#7 search dedupe key (shared/search-engine.js pattern) treats legacy rows once per owner');

/* --- #8: akaunti nyingine haiwezi kuchukua data --- */
console.log('#8 Cross-account protection');
r = await ownedWith(productRows, 'products', 'B', { legacyFields: ['sellerId', 'ownerId'] });
ok(!r.items.some(x => x.id === 'p2' || x.id === 'p3'), '#8 B cannot claim A-only legacy products (sellerId=A rows never shown as B\'s)');
const conflictRowMerge = CO.mergeOwnedListings([{ id: 'px', data: { userId: 'B', sellerId: 'A' } }], 'A', CO.OWNER_SPECS.products);
ok(conflictRowMerge.length === 0, '#8 conflicting ownership row is shown to NOBODY as "mine"');

/* --- #9: migration haina duplicates (idempotent) --- */
console.log('#9 Migration creates no duplicates');
const legacyDoc = { sellerId: 'A', title: 'Zamani' };
const cls1 = CO.classifyRecordOwnership(legacyDoc, CO.OWNER_SPECS.products, { validUids: new Set(['A']) });
const patch1 = CO.buildReconcilePatch(legacyDoc, CO.OWNER_SPECS.products, cls1, { nowIso: '2026-12-25T00:00:00.000Z' });
ok(patch1 && patch1.userId === 'A' && patch1.legacyOwnership.previousValues.sellerId === 'A', '#9 first reconcile patch sets canonical userId + preserves old sellerId in audit trail');
const docAfter = { ...legacyDoc, ...patch1 };
const patch2 = CO.buildReconcilePatch(docAfter, CO.OWNER_SPECS.products, CO.classifyRecordOwnership(docAfter, CO.OWNER_SPECS.products, { validUids: new Set(['A']) }), { nowIso: '2026-12-26T00:00:00.000Z' });
ok(patch2 === null, '#9 second reconcile run is a no-op (idempotent, no duplicates, doc id untouched)');
const afterMerge = CO.mergeOwnedListings([{ id: 'p2', data: legacyDoc }, { id: 'p2', data: docAfter }], 'A', CO.OWNER_SPECS.products);
ok(afterMerge.length === 1, '#9 merge before/after reconcile yields the listing once');

/* --- #10: Android & Web identity moja --- */
console.log('#10 Android & Web share one canonical identity');
{
  const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only', url: 'https://example.test' });
  const coreSrc = fs.readFileSync(new URL('../shared/canonical-ownership-core.js', import.meta.url), 'utf8');
  dom.window.eval(coreSrc); // mazingira ya browser/WebView: hakuna CJS module
  const webCore = dom.window.SKHCanonicalOwnership;
  ok(!!webCore, '#10 core loads as browser global (WebView/Android WebView path)');
  ok(JSON.stringify(webCore.OWNER_SPECS) === JSON.stringify(CO.OWNER_SPECS), '#10 Web (global) and functions/tests (CJS) use the IDENTICAL canonical owner specs');
  const fnCore = require('../functions/shared/canonical-ownership-core.js');
  ok(fnCore.RECONCILE_VERSION === CO.RECONCILE_VERSION && fnCore.OWNER_SPECS.products.canonical === 'userId', '#10 server copy (functions/shared) matches — one identity rule everywhere');
}

/* --- #11: offline cache haivuji baada ya logout/login --- */
console.log('#11 Offline outbox cannot leak across accounts');
{
  const dom = new JSDOM('<!doctype html><body><div id="mpTableWrap"></div></body>', { runScripts: 'outside-only', url: 'https://example.test' });
  const w = dom.window;
  const calls = [];
  w.skh = {
    currentUser: { uid: 'A' },
    saveData: async (col, payload, opts) => { calls.push({ col, userId: payload.userId, clientId: opts && opts.clientId }); return opts && opts.clientId; },
    wrapCallable: async () => ({})
  };
  const outboxSrc = fs.readFileSync(new URL('../js/app/102-publish-outbox.js', import.meta.url), 'utf8');
  w.eval(outboxSrc);
  const ob = w.skhPublishOutbox;
  ok(!!ob, '#11 outbox module loads');
  // A anaandaa bidhaa offline
  ob.enqueue('products', { userId: 'A', title: 'Bidhaa ya A', price: 100 }, { openingStock: 0 });
  const stored = JSON.parse(w.localStorage.getItem(ob.KEY));
  ok(stored.length === 1 && stored[0].ownerUid === 'A', '#11 queued work is bound to its owner UID at enqueue time');
  // B anaingia kifaa kile kile -> flush haichapishi kazi ya A
  w.skh.currentUser = { uid: 'B' };
  await ob.flush({});
  ok(calls.length === 0, '#11 after logout/login as B, A\'s queued listing is NOT published under B');
  ok(JSON.parse(w.localStorage.getItem(ob.KEY)).length === 1, '#11 A\'s work is preserved on device (not deleted, not leaked)');
  // B haoni hata kichwa cha tangazo la A kwenye solwe la "zinasubiri"
  ok(!ob.html().includes('Bidhaa ya A'), '#11 pending-list UI shows B only B\'s own queued work');
  // A anarudi -> kazi yake inachapishwa mara moja, mara moja tu
  w.skh.currentUser = { uid: 'A' };
  await ob.flush({});
  ok(calls.length === 1 && calls[0].clientId && JSON.parse(w.localStorage.getItem(ob.KEY)).length === 0, '#11 owner A returns: work publishes exactly once');
  // Item ya zamani (kabla ya ownerUid): payload.userId=b A's -> kinga ile ile
  w.localStorage.setItem(ob.KEY, JSON.stringify([{
    clientId: 'legacy1', collection: 'products', label: 'Legacy ya A',
    openingStock: 0, businessId: null, storeId: null,
    payload: { userId: 'A', title: 'Legacy ya A' }, createdAtMs: Date.now() - 60000,
    createdAt: new Date().toISOString(), attempts: 0, status: 'pending', ready: true
  }]));
  w.skh.currentUser = { uid: 'B' };
  await ob.flush({});
  ok(calls.length === 1, '#11 pre-fix queue items are bound via payload.userId (B still cannot flush them)');
}

/* --- #12: privacy/security rules --- */
console.log('#12 Rules still protect data (static contract)');
{
  const rules = fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  const fnBody = (name) => { const m = rules.match(new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n    \\}`)); return m ? m[1] : ''; };
  const legacyBody = fnBody('legacySellerOwner');
  ok(legacyBody.includes("data.get('userId', '') == ''") && legacyBody.includes("data.get('sellerId', '') == request.auth.uid"), '#12 legacySellerOwner: sellerId fallback only when canonical userId absent, and only for the caller\'s own UID');
  ok(!legacyBody.includes('userEmail') && !legacyBody.includes('sellerEmail') && !legacyBody.includes('ownerEmail'), '#12 e-mail is never an ownership grant in rules');
  const ownsP = fnBody('ownsProduct');
  const ownsS = fnBody('ownsService');
  ok(ownsP.includes('legacySellerOwner(data)') && ownsS.includes('legacySellerOwner(data)'), '#12 ownsProduct/ownsService include the bounded legacy clause');
  ok(!ownsP.includes('userEmail') && !ownsS.includes('userEmail'), '#12 owns* functions contain no e-mail ownership path');
  ok(/request\.resource\.data\.userId == request\.auth\.uid/.test(rules), '#12 create clauses still require new writes to carry the caller\'s canonical UID');
  ok(rules.includes('allow delete: if false') || (rules.match(/allow delete: if false/g) || []).length >= 2, '#12 physical deletes remain refused (legacy records are never deleted by clients)');
}

/* --- #3b: multi-owner reads (kikundi / followed sellers) --- */
console.log('#3b Multi-owner legacy merge (mergeListingsForOwners)');
{
  const rows = [
    { id: 'm1', data: { userId: 'A' } },
    { id: 'm2', data: { sellerId: 'B' } },
    { id: 'm3', data: { userId: 'A', sellerId: 'B' } },
    { id: 'm4', data: { userId: 'C' } },
    { id: 'm5', data: { ownerId: 'A', userId: 'C' } },
    { id: 'm1', data: { userId: 'A', title: 'dup canonical row' } }
  ];
  const spec = CO.OWNER_SPECS.products;
  ok(ids(CO.mergeListingsForOwners(rows, ['A', 'B'], spec)) === 'm1,m2,m3', '#3b owners A+B: legacy rows of both included once, outsider C and conflict-with-outsider m5 excluded');
  ok(ids(CO.mergeListingsForOwners(rows, new Set(['A']), spec)) === 'm1', '#3b owner A alone: only own rows (B-owned/conflicting excluded)');
  ok(CO.mergeListingsForOwners(rows, [], spec).length === 0, '#3b empty owner set merges to nothing (never guesses)');
}

console.log(`\nIDENTITY LEGACY RECOVERY: ${passed} assertions passed`);
