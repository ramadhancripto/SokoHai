#!/usr/bin/env node
/* [D-06 2026-11] commentsLike — atomic transactional like/unlike, emulator only.
 * Covers the remediation contract:
 *   - one like increments once
 *   - a repeated like (same intent) does NOT double-increment (idempotent set)
 *   - unlike returns the count to baseline
 *   - concurrent duplicate likes produce ONE logical like
 *   - concurrent like/unlike keeps likeCount consistent with the like document
 *   - legacy toggle (no `liked` field) still behaves as before (staging adapter contract)
 *   - missing comment -> not-found; unauthenticated -> unauthenticated
 * Run: FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
 *      GCLOUD_PROJECT=demo-sokohai node tools/test_comments_like_tx_emulator.mjs
 * Never contacts production. */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  console.error('BLOCKED: emulators zinahitajika (FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST).');
  process.exit(2);
}
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-sokohai';
if (!PROJECT.startsWith('demo-')) { console.error('BLOCKED: project lazima ianze na demo- (si production).'); process.exit(2); }
process.env.GCLOUD_PROJECT = PROJECT;
process.env.GOOGLE_CLOUD_PROJECT = PROJECT;
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: PROJECT, storageBucket: PROJECT + '.appspot.com' });
const require = createRequire(path.join(ROOT, 'functions', 'index.js'));
const fns = require(path.join(ROOT, 'functions', 'index.js'));
const admin = require('firebase-admin');
const db = admin.firestore();

let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('  PASS ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + ': ' + (e && e.message)); } }
const eq = (a, b, m) => { if (a !== b) throw new Error(m + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')'); };
const ok = (c, m) => { if (!c) throw new Error(m); };

async function like(uid, commentId, liked, extra) {
  const data = { commentId };
  if (liked !== undefined) data.liked = liked;
  try {
    return { ok: true, data: await fns.commentsLike.run({
      data,
      auth: uid ? { uid, token: Object.assign({ uid, email: uid + '@u.test', email_verified: true }, extra || {}) } : undefined,
      rawRequest: { headers: {} }, acceptsStreaming: false
    }) };
  } catch (e) { return { ok: false, code: e && e.code, message: e && e.message }; }
}
const cDoc = id => db.doc('comments/' + id).get();
const likeDoc = (cid, uid) => db.doc('commentLikes/' + cid + '__' + uid).get();
async function seed(id, n) {
  await db.doc('comments/' + id).set({ targetType: 'product', targetId: 'p_like', authorId: 'author1', authorName: 'Asha', text: 'maoni ' + id, likeCount: n || 0, createdAt: new Date().toISOString() });
}
const U1 = 'likeU1', U2 = 'likeU2';

console.log('\n[D-06] commentsLike transactional toggle/set');
await test('one like increments once', async () => {
  await seed('c_one');
  const r = await like(U1, 'c_one', true);
  ok(r.ok, JSON.stringify(r));
  eq(r.data.liked, true, 'liked');
  eq(r.data.likeCount, 1, 'returned count');
  eq((await cDoc('c_one')).data().likeCount, 1, 'stored count');
  ok((await likeDoc('c_one', U1)).exists, 'like doc exists');
});
await test('repeated like (same intent) does not double-increment', async () => {
  const r = await like(U1, 'c_one', true);
  ok(r.ok, JSON.stringify(r));
  eq(r.data.liked, true, 'still liked');
  eq(r.data.already, true, 'idempotent replay flagged');
  eq((await cDoc('c_one')).data().likeCount, 1, 'stored count still 1');
  ok((await likeDoc('c_one', U1)).exists, 'like doc still exists');
});
await test('unlike returns count to baseline', async () => {
  const r = await like(U1, 'c_one', false);
  ok(r.ok, JSON.stringify(r));
  eq(r.data.liked, false, 'unliked');
  eq(r.data.likeCount, 0, 'returned 0');
  eq((await cDoc('c_one')).data().likeCount, 0, 'stored 0');
  ok(!(await likeDoc('c_one', U1)).exists, 'like doc gone');
});
await test('concurrent duplicate likes produce one logical like', async () => {
  await seed('c_dup');
  const [a, b] = await Promise.all([like(U1, 'c_dup', true), like(U1, 'c_dup', true)]);
  ok(a.ok && b.ok, JSON.stringify([a, b]));
  eq((await cDoc('c_dup')).data().likeCount, 1, 'exactly one increment');
  ok((await likeDoc('c_dup', U1)).exists, 'one like doc');
});
await test('concurrent like + unlike stays consistent (count matches doc)', async () => {
  await seed('c_mix');
  const [a, b] = await Promise.all([like(U1, 'c_mix', true), like(U1, 'c_mix', false)]);
  ok(a.ok && b.ok, JSON.stringify([a, b]));
  const count = (await cDoc('c_mix')).data().likeCount;
  const docExists = (await likeDoc('c_mix', U1)).exists;
  ok(count === 0 || count === 1, 'count in {0,1}: ' + count);
  eq(count, docExists ? 1 : 0, 'count matches like-doc presence');
});
await test('legacy toggle (no liked field) preserved: like then unlike', async () => {
  await seed('c_toggle');
  const a = await like(U1, 'c_toggle');
  ok(a.ok && a.data.liked === true && a.data.likeCount === 1, JSON.stringify(a));
  const b = await like(U1, 'c_toggle');
  ok(b.ok && b.data.liked === false && b.data.likeCount === 0, JSON.stringify(b));
});
await test('second user likes independently (counts add up)', async () => {
  const r = await like(U2, 'c_dup', true);
  ok(r.ok, JSON.stringify(r));
  eq((await cDoc('c_dup')).data().likeCount, 2, 'two users, two likes');
  ok((await likeDoc('c_dup', U2)).exists, 'u2 doc');
});
await test('missing comment is safely rejected (not-found)', async () => {
  const r = await like(U1, 'c_missing_xyz', true);
  eq(r.ok, false, 'must fail');
  eq(r.code, 'not-found', 'code');
});
await test('unauthenticated request is rejected', async () => {
  const r = await like(null, 'c_one', true);
  eq(r.ok, false, 'must fail');
  eq(r.code, 'unauthenticated', 'code');
});

console.log(`\nCOMMENTS LIKE TX (D-06): ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
