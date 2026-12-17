#!/usr/bin/env node
/** Owner-only users/{uid}/auth_sessions rules. Emulator only. No payments. */
const HOST = process.env.FIRESTORE_EMULATOR_HOST;
if (!HOST) { console.error('BLOCKED: FIRESTORE_EMULATOR_HOST haijawekwa.'); process.exit(2); }
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-sokohai';
const BASE = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;

function b64(o) { return Buffer.from(JSON.stringify(o)).toString('base64url'); }
function token(uid) {
  const now = Math.floor(Date.now() / 1000);
  return b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({
    iss: 'https://securetoken.google.com/' + PROJECT, aud: PROJECT, auth_time: now, user_id: uid, sub: uid,
    iat: now, exp: now + 3600, firebase: { identities: {}, sign_in_provider: 'password' }
  }) + '.';
}
const alice = token('alice');
const bob = token('bob');
function enc(v) {
  if (typeof v === 'string') return { stringValue: v };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
}
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
async function call(method, url, tok, body) {
  const res = await fetch(url, {
    method,
    headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}),
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, ok: res.ok, text: await res.text() };
}
const pathOf = (uid, sid) => `users/${uid}/auth_sessions/${sid}`;
const put = (tok, uid, sid, data) => call('PATCH', `${BASE}/${pathOf(uid, sid)}`, tok, { fields: fields(data) });
const get = (tok, uid, sid) => call('GET', `${BASE}/${pathOf(uid, sid)}`, tok);
const del = (tok, uid, sid) => call('DELETE', `${BASE}/${pathOf(uid, sid)}`, tok);

const session = { ua: 'Mozilla/5.0 test', createdAt: '2026-12-16T00:00:00.000Z', lastSeen: '2026-12-16T00:00:00.000Z', platform: 'computer' };
let pass = 0, fail = 0;
async function expect(label, wantOk, p) {
  const r = await p;
  const ok = r.ok;
  if (ok === wantOk) { pass++; console.log('PASS  ' + label); }
  else { fail++; console.log('FAIL  ' + label + ' status=' + r.status + ' ' + r.text.slice(0, 120)); }
}

await expect('ALLOW alice creates own session', true, put(alice, 'alice', 's1', session));
await expect('ALLOW alice reads own session', true, get(alice, 'alice', 's1'));
await expect('DENY  bob reads alice session', false, get(bob, 'alice', 's1'));
await expect('DENY  anon reads alice session', false, get(null, 'alice', 's1'));
await expect('DENY  bob creates session under alice', false, put(bob, 'alice', 's2', session));
await expect('DENY  extra wallet field on session', false, put(alice, 'alice', 's3', Object.assign({}, session, { walletBalance: '1' })));
await expect('DENY  bad platform', false, put(alice, 'alice', 's4', Object.assign({}, session, { platform: 'admin' })));
await expect('ALLOW alice deletes own session', true, del(alice, 'alice', 's1'));
await expect('DENY  bob deletes alice leftover', false, del(bob, 'alice', 's1'));

console.log(`\nAUTH SESSION RULES: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
