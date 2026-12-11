#!/usr/bin/env node
/**
 * [NATIVE CHAT 2026-12-11] Contract test: the exact document shapes written by the Android app
 * (native-app/.../data/repository/ChatRepository.kt) must pass the UNMODIFIED firestore.rules,
 * and a non-participant must stay locked out. REST + emulator tokens, no production access.
 *   firebase emulators:exec --only firestore,auth --project demo-sokohai "node tools/test_native_chat_contract_emulator.mjs"
 * Without the emulator it exits 2 (BLOCKED) and never reports a pass.
 */
const HOST = process.env.FIRESTORE_EMULATOR_HOST;
if (!HOST) { console.error('BLOCKED: FIRESTORE_EMULATOR_HOST haijawekwa.'); process.exit(2); }
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-sokohai';
const BASE = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function token(uid) {
  const now = Math.floor(Date.now() / 1000);
  return b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({ iss: 'https://securetoken.google.com/' + PROJECT, aud: PROJECT, auth_time: now,
    user_id: uid, sub: uid, iat: now, exp: now + 3600, email: uid + '@test.tz', email_verified: true,
    firebase: { identities: {}, sign_in_provider: 'password' } }) + '.';
}
function enc(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
}
// Dotted keys ("unread.bob") become nested maps + an updateMask, like the Android SDK's update().
function nest(flat) {
  const out = {};
  for (const [k, v] of Object.entries(flat)) {
    const parts = k.split('.'); let o = out;
    parts.slice(0, -1).forEach(p => { o[p] = o[p] || {}; o = o[p]; });
    o[parts[parts.length - 1]] = v;
  }
  return out;
}
async function req(method, url, tok, body) {
  const r = await fetch(url, { method, headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}), body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ok: r.ok };
}
const create = (uid, path, data) => req('PATCH', `${BASE}/${path}?currentDocument.exists=false`, token(uid), { fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, enc(v)])) });
const update = (uid, path, flat) => req('PATCH', `${BASE}/${path}?` + Object.keys(flat).map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&') + '&currentDocument.exists=true', token(uid),
  { fields: Object.fromEntries(Object.entries(nest(flat)).map(([k, v]) => [k, enc(v)])) });
const get = (uid, path) => req('GET', `${BASE}/${path}`, token(uid));

let pass = 0, fail = 0;
const check = (name, cond) => { if (cond) { pass++; console.log('PASS  ' + name); } else { fail++; console.log('FAIL  ' + name); } };

const T = Date.now().toString(36);
const A = 'nca' + T, B = 'ncb' + T, EVE = 'nce' + T;
const parts = [A, B].sort();
const CONV = 'conversations/conv_' + parts.join('_');
const now = () => new Date().toISOString();

// 1. Conversation creation exactly as ChatRepository.getOrStartConversation writes it.
const created = await create(A, CONV, {
  type: 'direct', participants: parts, related: {}, lastMessageAt: now(), lastReadAt: {},
  unread: { [parts[0]]: 0, [parts[1]]: 0 }, typing: null, status: 'active', createdAt: now(), updatedAt: now()
});
check('ALLOW native creates 1:1 conversation (website schema)', created.ok);
check('DENY  outsider cannot create a conversation for two other users',
  !(await create(EVE, 'conversations/conv_' + [B, 'x' + T].sort().join('_'), { type: 'direct', participants: [B, 'x' + T].sort(), unread: {}, status: 'active', createdAt: now(), updatedAt: now() })).ok);

// 2. Message + metadata update exactly as ChatRepository.sendMessage writes them.
const MSG = CONV + '/messages/m1' + T;
const sent = await create(A, MSG, { senderId: A, text: 'Habari kutoka Android', createdAt: now(), type: 'text', readBy: [A], senderName: 'Asha' });
check('ALLOW participant sends message (native field shape)', sent.ok);
const meta = await update(A, CONV, {
  lastMessage: { text: 'Habari kutoka Android', senderId: A, at: now(), type: 'text' }, lastMessageAt: now(), updatedAt: now(),
  ['unread.' + B]: 1, ['deletedForUser.' + A]: false, ['deletedForUser.' + B]: false
});
check('ALLOW conversation metadata update (unread +1 for partner only)', meta.ok);
check('DENY  forging partner unread by +5',
  !(await update(A, CONV, { lastMessage: { text: 'x', senderId: A, at: now(), type: 'text' }, ['unread.' + B]: 6 })).ok);

// 2b. Notification-centre entry exactly as ChatRepository.sendMessage writes it (best-effort, after commit).
// The Android SDK's collection().add() generates the document id CLIENT-side (like the web's addDoc),
// so it is a create at a concrete path — not a REST POST with a server-generated id.
const notif = await create(A, 'notifications/n1' + T, {
  userId: B, title: 'Ujumbe Mpya', body: 'Habari kutoka Android', createdAt: now(), read: false, type: 'chat', conversationId: 'conv_' + parts.join('_'), fromUid: A
});
check('ALLOW native writes recipient notification-centre entry', notif.ok);
check('DENY  native cannot forge a notification as another sender (fromUid)', !(await create(A, 'notifications/n2' + T, {
  userId: B, title: 'Ujumbe Mpya', body: 'x', createdAt: now(), read: false, type: 'chat', fromUid: EVE })).ok);

// 3. Recipient reads and marks read exactly as ChatRepository.markMessagesRead writes it.
check('ALLOW recipient reads the message', (await get(B, MSG)).ok);
check('ALLOW recipient marks read (lastReadAt.me + unread.me = 0)', (await update(B, CONV, { ['lastReadAt.' + B]: now(), ['unread.' + B]: 0 })).ok);
check('DENY  recipient cannot reset the OTHER user\'s unread', !(await update(B, CONV, { ['unread.' + A]: 0, ['lastReadAt.' + A]: now() })).ok);

// 4. Privacy: an authenticated outsider is locked out of conversation + messages.
check('DENY  outsider reads conversation', !(await get(EVE, CONV)).ok);
check('DENY  outsider reads message', !(await get(EVE, MSG)).ok);
check('DENY  outsider sends message into conversation', !(await create(EVE, CONV + '/messages/e1' + T, { senderId: EVE, text: 'spam', createdAt: now(), type: 'text', readBy: [EVE] })).ok);
check('DENY  impersonation: A writes a message as B', !(await create(A, CONV + '/messages/i1' + T, { senderId: B, text: 'fake', createdAt: now(), type: 'text', readBy: [B] })).ok);

console.log(`NATIVE CHAT CONTRACT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
