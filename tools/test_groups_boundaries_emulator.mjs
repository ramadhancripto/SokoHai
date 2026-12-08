#!/usr/bin/env node
/**
 * Part 7 — Groups & Communities Architectural Boundary Verification (Firestore Emulator)
 * Verifies strict separation across:
 *   1) chatGroups/{id} (social/business chat — no financial/treasury/verified/hub field forgery)
 *   2) chatGroups/{id}/soko/{lid} (moderated member listings — no outsider/self-approve/sponsor, clean null sellerUid)
 *   3) chatGroups/{id}/groupOrders/{goid} (legacy chat group orders — write:false, feature flag stays OFF)
 *   4) group_soko/{g} (cooperative joint buying — write:false, cross-group read isolation)
 *   5) group_buy_commits/{id} (marketplace Group Buy — owner-only get, no list, write:false)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
if (!process.env.FIRESTORE_EMULATOR_HOST) process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';
if (!process.env.GCLOUD_PROJECT) process.env.GCLOUD_PROJECT = 'demo-sokohai';

const fns = require('../functions/index');
const admin = require('../functions/node_modules/firebase-admin');
const db = admin.firestore();
const FS = `http://${process.env.FIRESTORE_EMULATOR_HOST}`;
const PROJECT = process.env.GCLOUD_PROJECT;

function b64(o) { return Buffer.from(JSON.stringify(o)).toString('base64url'); }
function jwt(uid, extra = {}) {
  const n = Math.floor(Date.now() / 1000);
  return b64({ alg: 'none' }) + '.' + b64(Object.assign({
    iss: 'https://securetoken.google.com/' + PROJECT, aud: PROJECT, auth_time: n,
    user_id: uid, sub: uid, iat: n, exp: n + 3600, email: `${uid}@sokohai.test`,
    email_verified: true, firebase: { sign_in_provider: 'password' }
  }, extra)) + '.';
}
function encVal(v) {
  if (v === null) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encVal) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encVal(x)])) } };
}
function encDoc(obj) { return { fields: Object.fromEntries(Object.entries(obj).map(([k, x]) => [k, encVal(x)])) }; }

async function restWrite(uid, method, docPath, obj, extra = {}) {
  const isCreate = method === 'CREATE';
  const url = isCreate
    ? `${FS}/v1/projects/${PROJECT}/databases/(default)/documents/${docPath.split('/').slice(0, -1).join('/')}?documentId=${encodeURIComponent(docPath.split('/').pop())}`
    : `${FS}/v1/projects/${PROJECT}/databases/(default)/documents/${docPath}`;
  const res = await fetch(url, {
    method: isCreate ? 'POST' : 'PATCH',
    headers: { 'Content-Type': 'application/json', ...(uid ? { Authorization: 'Bearer ' + jwt(uid, extra) } : {}) },
    body: JSON.stringify(encDoc(obj))
  });
  return res.status;
}
async function restGet(uid, docPath, extra = {}) {
  const res = await fetch(`${FS}/v1/projects/${PROJECT}/databases/(default)/documents/${docPath}`, {
    headers: uid ? { Authorization: 'Bearer ' + jwt(uid, extra) } : {}
  });
  return res.status;
}

// Reload latest firestore.rules into emulator
const rulesSrc = fs.readFileSync('firestore.rules', 'utf8');
const rr = await fetch(`${FS}/emulator/v1/projects/${PROJECT}:securityRules`, {
  method: 'PUT', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: rulesSrc }] } })
});
assert.equal(rr.ok, true, 'rules load failed: ' + rr.status);

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log(`  PASS  ${name}`); }
  catch (e) { fail++; console.error(`  FAIL  ${name}: ${e.message}`); }
}

const T = 'p7b_' + Date.now().toString(36);
const owner = `${T}_owner`, member = `${T}_member`, outsider = `${T}_outsider`;
const gid = `${T}_grp`, gsId = `${T}_gs`, gbcId = `${T}_gbc`;

console.log('\n=== Part 7 Groups & Communities Architectural Boundaries ===');

await test('chatGroups create allows clean group doc and rejects forged financial/verified/hub fields', async () => {
  assert.equal(await restWrite(owner, 'CREATE', `chatGroups/${gid}`, {
    name: 'Wafanyabiashara Kariakoo', createdBy: owner, ownerId: owner, visibility: 'private',
    soko: { membersOnly: true, allowedCategories: ['CAT-01'] }
  }), 200);
  for (const badField of ['walletBalance', 'escrowBalance', 'treasury', 'verified', 'official', 'sponsored', 'hubEnabled', 'hubId']) {
    const st = await restWrite(owner, 'CREATE', `chatGroups/${gid}_${badField}`, {
      name: 'Fake', createdBy: owner, [badField]: badField === 'hubId' ? 'hub1' : (badField.includes('Balance') || badField === 'treasury' ? 999999 : true)
    });
    assert.equal(st, 403, `expected 403 creating chatGroup with ${badField}, got ${st}`);
  }
});

await test('chatGroups update blocks owner from injecting financial/verified/hub fields (admin still allowed)', async () => {
  await db.doc(`chatGroups/${gid}/members/${owner}`).set({ uid: owner, role: 'owner', status: 'active' });
  await db.doc(`chatGroups/${gid}/members/${member}`).set({ uid: member, role: 'member', status: 'active' });
  const stOwn = await restWrite(owner, 'PATCH', `chatGroups/${gid}`, {
    name: 'Updated Name', createdBy: owner, ownerId: owner, visibility: 'private', treasury: 500000
  });
  assert.equal(stOwn, 403, 'owner cannot forge treasury');
  const stHub = await restWrite(owner, 'PATCH', `chatGroups/${gid}`, {
    name: 'Updated Name', createdBy: owner, ownerId: owner, visibility: 'private', hubEnabled: true
  });
  assert.equal(stHub, 403, 'owner cannot enable excluded Hub flag');
  const stClean = await restWrite(owner, 'PATCH', `chatGroups/${gid}`, {
    name: 'Wafanyabiashara DSM', createdBy: owner, ownerId: owner, visibility: 'private',
    soko: { membersOnly: true, allowedCategories: ['CAT-01'] }
  });
  assert.equal(stClean, 200, 'legitimate owner rename works');
});

await test('chatGroups/soko denies empty sellerUid under membersOnly cleanly (no crash), self-approval, & outsider', async () => {
  const stEmpty = await restWrite(member, 'CREATE', `chatGroups/${gid}/soko/s1`, {
    submittedBy: member, kind: 'product', category: 'CAT-01', title: 'Bidhaa nzuri', status: 'pending', sellerUid: ''
  });
  assert.equal(stEmpty, 403);
  const stSelf = await restWrite(member, 'CREATE', `chatGroups/${gid}/soko/s2`, {
    submittedBy: member, kind: 'product', category: 'CAT-01', title: 'Bidhaa nzuri', status: 'approved', decidedBy: member, sellerUid: member
  });
  assert.equal(stSelf, 403);
  const stOut = await restWrite(outsider, 'CREATE', `chatGroups/${gid}/soko/s3`, {
    submittedBy: outsider, kind: 'product', category: 'CAT-01', title: 'Bidhaa nzuri', status: 'pending', sellerUid: outsider
  });
  assert.equal(stOut, 403);
  const stOk = await restWrite(member, 'CREATE', `chatGroups/${gid}/soko/s4`, {
    submittedBy: member, kind: 'product', category: 'CAT-01', title: 'Bidhaa halali', status: 'pending', sellerUid: member
  });
  assert.equal(stOk, 200);
});

await test('chatGroups/groupOrders stays strictly write:false and server refuses enabling chatGroupOrders=true', async () => {
  assert.equal(await restWrite(owner, 'CREATE', `chatGroups/${gid}/groupOrders/go1`, { total: 10000 }), 403);
  assert.equal(await restWrite(member, 'CREATE', `chatGroups/${gid}/groupOrders/go2`, { total: 10000 }), 403);
  let err = null;
  try {
    await fns.adminSetEscrowPolicy.run({
      data: { features: { chatGroupOrders: true }, reason: 'boundary verification attempt' },
      auth: { uid: 'super1', token: { uid: 'super1', email: 'super@sokohai.test', email_verified: true, admin: true, role: 'super_admin', superAdmin: true } },
      rawRequest: { headers: {} }
    });
  } catch (e) { err = e; }
  assert.ok(err && (err.code === 'failed-precondition' || err.code === 'permission-denied'), `expected refusal, got ${err && err.code}`);
});

await test('group_soko (cooperative joint buying) is strictly server-written & isolated from non-members', async () => {
  await db.doc(`group_soko/${gsId}`).set({ title: 'Ushirika Mchele', memberUids: [owner, member], status: 'open' });
  await db.doc(`group_soko/${gsId}/members/${owner}`).set({ uid: owner, status: 'active', role: 'leader' });
  await db.doc(`group_soko/${gsId}/capital/c1`).set({ uid: owner, amount: 50000 });
  assert.equal(await restGet(owner, `group_soko/${gsId}`), 200);
  assert.equal(await restGet(outsider, `group_soko/${gsId}`), 403);
  assert.equal(await restGet(outsider, `group_soko/${gsId}/capital/c1`), 403);
  assert.equal(await restGet(null, `group_soko/${gsId}`), 403);
  assert.equal(await restWrite(owner, 'PATCH', `group_soko/${gsId}`, { title: 'Tampered', memberUids: [owner] }), 403);
  assert.equal(await restWrite(owner, 'CREATE', `group_soko/${gsId}/capital/c2`, { uid: owner, amount: 999999 }), 403);
});

await test('group_buy_commits enforces owner-only get, denies list, & denies all client writes', async () => {
  await db.doc(`group_buy_commits/${gbcId}`).set({ uid: member, productId: 'prod1', amount: 42000, status: 'committed' });
  assert.equal(await restGet(member, `group_buy_commits/${gbcId}`), 200);
  assert.equal(await restGet(outsider, `group_buy_commits/${gbcId}`), 403);
  assert.equal(await restGet(owner, `group_buy_commits/${gbcId}`), 403);
  assert.equal(await restGet(member, 'group_buy_commits'), 403);
  assert.equal(await restWrite(member, 'PATCH', `group_buy_commits/${gbcId}`, { uid: member, amount: 1 }), 403);
});

console.log(`\nGROUP BOUNDARIES SUMMARY: ${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
