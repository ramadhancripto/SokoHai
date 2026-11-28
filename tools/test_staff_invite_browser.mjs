#!/usr/bin/env node
/* [MASTER STAFF-INVITE 2026-11-27] Staff invitation by code in the REAL app (two Chromium sessions) against the
 * emulators and the REAL callables served by functions/local-server.js:
 *   owner creates a code (staffInviteCreate) -> it is listed as pending -> a second user joins with the code from the
 *   "Mfanyakazi wa Duka" entry (skhJoinShopWithCode -> staffInviteAccept) -> users.shopOwnerUid points at the owner and
 *   a shop_staff row is active -> the code cannot be reused -> the owner removes the staff member (staffRemove).
 *   Also: a revoked code is refused; the browser cannot write staff_invites itself.
 * Run: local server on SKH_APP_URL (default http://127.0.0.1:5056/) + emulators + SKH_FIREBASE_SDK_DIR. Else exit 2. */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const APP = process.env.SKH_APP_URL || 'http://127.0.0.1:5056/';
const FS = process.env.FIRESTORE_EMULATOR_HOST, AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, SDK = process.env.SKH_FIREBASE_SDK_DIR;
if (!FS || !AUTH || !SDK) { console.error('BLOCKED: emulators + SKH_FIREBASE_SDK_DIR required'); process.exit(2); }
try { await fetch(APP, { method: 'HEAD' }); } catch (e) { console.error('BLOCKED: app server not reachable at ' + APP); process.exit(2); }
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-sokohai';
let pass = 0, fail = 0; const failures = [];
const ok = (c, m, v) => { if (c) { pass++; console.log('  PASS ' + m); } else { fail++; failures.push(m); console.log('  FAIL ' + m + (v !== undefined ? ' -> ' + JSON.stringify(v).slice(0, 300) : '')); } };
const T = Date.now().toString(36), PW = 'Siri-' + T + '-9';
async function signUp(email) { const r = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PW, returnSecureToken: true }) }); const j = await r.json(); return { uid: j.localId, token: j.idToken, email }; }
const get = async (path) => { const r = await fetch(`http://${FS}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, { headers: { Authorization: 'Bearer owner' } }); return r.ok ? r.json() : null; };
const str = (doc, k) => doc && doc.fields && doc.fields[k] ? (doc.fields[k].stringValue ?? doc.fields[k].nullValue ?? null) : undefined;
const runQuery = async (col, field, value) => { const r = await fetch(`http://${FS}/v1/projects/${PROJECT}/databases/(default)/documents:runQuery`, { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: col }], where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: { stringValue: value } } } } }) }); return (await r.json()).filter((x) => x.document).map((x) => x.document); };

const owner = await signUp('owner-' + T + '@example.test'), staff = await signUp('staff-' + T + '@example.test'), other = await signUp('other-' + T + '@example.test');
const b = await chromium.launch();
async function session(u) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/gstatic\.com\/firebasejs\/10\.8\.1\/(.+\.js)/, (rt) => rt.fulfill({ status: 200, contentType: 'application/javascript', body: readFileSync(SDK.replace(/\/?$/, '/') + rt.request().url().split('/').pop()) }));
  await ctx.route(/nominatim|ui-avatars|res\.cloudinary\.com\/demo/, (rt) => rt.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 160))); p.on('dialog', (d) => d.accept().catch(() => {}));
  await p.addInitScript(() => { try { localStorage.setItem('skh_welcomed_v1', '1'); } catch (e) {} });
  await p.goto(APP); await p.waitForFunction(() => window.skh && window.skh.__authResolved, null, { timeout: 60000 });
  await p.evaluate(async ({ e, pw }) => { await window.skh.signInWithEmailAndPassword(window.skh.auth, e, pw); }, { e: u.email, pw: PW });
  await p.waitForTimeout(2500);
  await p.evaluate(() => { window.skhConfirm = async () => true; window.skhAlert = async () => true; });   // answer app dialogs "yes"
  return { p, errs };
}
const O = await session(owner), S = await session(staff);

console.log('\n[1. entry points exist in the real app]');
ok(await O.p.evaluate(() => ['skhStaffInviteCreate', 'skhStaffInvitesPaint', 'skhStaffInviteRevoke', 'skhStaffRemove', 'skhJoinShopWithCode'].every((f) => typeof window[f] === 'function')), 'the five staff-invite handlers are loaded');
ok(await S.p.evaluate(() => !!document.getElementById('mode-staffjoin')), '"Mfanyakazi wa Duka" menu entry present');

console.log('\n[2. owner creates a code (server)]');
const c1 = await O.p.evaluate(() => window.skhStaffInviteCreate(null, 'Cashier', 'Asha'));
ok(c1 && c1.ok && /^[A-Z0-9]{4,}$/.test(String(c1.code)), 'invite created with a code', c1);
const inv = c1 && c1.inviteId ? await get('staff_invites/' + c1.inviteId) : null;
ok(str(inv, 'shopOwnerId') === owner.uid && str(inv, 'status') === 'pending' && str(inv, 'role') === 'Cashier', 'staff_invites doc written by the server (owner, pending, Cashier)');
const bad = await O.p.evaluate(() => window.skhStaffInviteCreate(null, 'Mkurugenzi', ''));
ok(bad && bad.ok === false && bad.reason === 'role', 'an unknown role is refused before any call', bad);

console.log('\n[3. staff joins with the code]');
const j = await S.p.evaluate((code) => window.skhJoinShopWithCode(code), c1.code);
ok(j && j.ok && j.shopOwnerId === owner.uid && j.role === 'Cashier', 'staffInviteAccept: joined the owner\'s shop', j);
const su = await get('users/' + staff.uid);
ok(str(su, 'shopOwnerUid') === owner.uid, 'users.shopOwnerUid of the staff member = owner (server-written)');
const rows = await runQuery('shop_staff', 'userId', staff.uid);
ok(rows.length === 1 && str(rows[0], 'shopOwnerId') === owner.uid && str(rows[0], 'status') === 'active', 'one active shop_staff row for the staff member', rows.length);
ok(str(await get('staff_invites/' + c1.inviteId), 'status') === 'accepted', 'invite marked accepted');
const again = await (await session(other)).p.evaluate((code) => window.skhJoinShopWithCode(code), c1.code);
ok(again && again.ok === false, 'the same code cannot be used a second time', again);

console.log('\n[4. revoke + remove]');
const c2 = await O.p.evaluate(() => window.skhStaffInviteCreate(null, 'Storekeeper', ''));
const rv = await O.p.evaluate((id) => window.skhStaffInviteRevoke(id), c2.inviteId);
ok(rv && rv.ok && str(await get('staff_invites/' + c2.inviteId), 'status') === 'revoked', 'owner revokes a pending invite');
const jr = await S.p.evaluate((code) => window.skhJoinShopWithCode(code), c2.code);
ok(jr && jr.ok === false, 'a revoked code is refused', jr);
const rm = await O.p.evaluate((uid) => window.skhStaffRemove(uid), staff.uid);
ok(rm && rm.ok, 'owner removes the staff member (staffRemove)', rm);
ok(str(await get('users/' + staff.uid), 'shopOwnerUid') === staff.uid, 'staff stamp cleared (shopOwnerUid back to own uid)');

console.log('\n[5. rules: the browser cannot forge an invite]');
const forge = await fetch(`http://${FS}/v1/projects/${PROJECT}/databases/(default)/documents/staff_invites?documentId=forged`, { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + owner.token }, body: JSON.stringify({ fields: { shopOwnerId: { stringValue: owner.uid }, code: { stringValue: 'FORGED1' }, status: { stringValue: 'pending' } } }) });
ok(forge.status === 403, 'client create of staff_invites -> 403', forge.status);
ok(O.errs.length === 0 && S.errs.length === 0, 'no JavaScript page errors', O.errs.concat(S.errs));
console.log(`\nSTAFF INVITE (browser + emulator + callables): ${pass} passed, ${fail} failed`);
if (fail) console.log('FAILED: ' + failures.join(' | '));
await b.close();
process.exit(fail ? 1 : 0);
