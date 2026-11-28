#!/usr/bin/env node
/* [MASTER DEF-016 2026-11-27] NOTIFICATION PREFERENCES in the REAL app (Chromium) on the Firebase emulators.
 *   open "Taarifa Zako" -> the "Mapendeleo ya taarifa" panel is there -> switch one preference off -> it is stored in
 *   notificationPreferences/{uid} (the document the sending engine reads) -> reload -> still off -> switch back on.
 *   Rules: another signed-in user cannot write my preferences.
 * Run: local server on SKH_APP_URL (default http://127.0.0.1:5056/) + emulators + SKH_FIREBASE_SDK_DIR.
 * Without them: exit 2 (BLOCKED). */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const APP = process.env.SKH_APP_URL || 'http://127.0.0.1:5056/';
const FS = process.env.FIRESTORE_EMULATOR_HOST, AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, SDK = process.env.SKH_FIREBASE_SDK_DIR;
if (!FS || !AUTH || !SDK) { console.error('BLOCKED: emulators + SKH_FIREBASE_SDK_DIR required'); process.exit(2); }
try { await fetch(APP, { method: 'HEAD' }); } catch (e) { console.error('BLOCKED: app server not reachable at ' + APP); process.exit(2); }
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-sokohai';
let pass = 0, fail = 0; const failures = [];
const ok = (c, m, v) => { if (c) { pass++; console.log('  PASS ' + m); } else { fail++; failures.push(m); console.log('  FAIL ' + m + (v !== undefined ? ' -> ' + JSON.stringify(v).slice(0, 300) : '')); } };
const T = Date.now().toString(36);
async function signUp(email) {
  const r = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'Siri-' + T + '-9', returnSecureToken: true }) });
  const j = await r.json(); return { uid: j.localId, token: j.idToken, email };
}
const me = await signUp('prefs-' + T + '@example.test'), other = await signUp('other-' + T + '@example.test');
const prefDoc = async () => { const r = await fetch(`http://${FS}/v1/projects/${PROJECT}/databases/(default)/documents/notificationPreferences/${me.uid}`, { headers: { Authorization: 'Bearer owner' } }); return r.ok ? r.json() : null; };
const field = (doc, g, k) => doc && doc.fields && doc.fields[g] && doc.fields[g].mapValue.fields[k] ? doc.fields[g].mapValue.fields[k].booleanValue : undefined;

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/gstatic\.com\/firebasejs\/10\.8\.1\/(.+\.js)/, (rt) => rt.fulfill({ status: 200, contentType: 'application/javascript', body: readFileSync(SDK.replace(/\/?$/, '/') + rt.request().url().split('/').pop()) }));
await ctx.route(/nominatim|ui-avatars|res\.cloudinary\.com\/demo/, (rt) => rt.abort());
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 160)));
await p.addInitScript(() => { try { localStorage.setItem('skh_welcomed_v1', '1'); } catch (e) {} });
const boot = async () => { await p.waitForFunction(() => window.skh && window.skh.__authResolved, null, { timeout: 60000 }); };
await p.goto(APP); await boot();
await p.evaluate(async ({ e, pw }) => { await window.skh.signInWithEmailAndPassword(window.skh.auth, e, pw); }, { e: me.email, pw: 'Siri-' + T + '-9' });
await p.waitForTimeout(2500);

const openPanel = async () => {
  await p.evaluate(() => window.openNotifications()); await p.waitForTimeout(1500);
  return p.evaluate(() => { const d = document.getElementById('skhNotifPrefsPanel'); if (!d) return null; d.open = true;
    return { visible: !!d.offsetParent, boxes: [...d.querySelectorAll('[data-notif-pref]')].map((c) => [c.getAttribute('data-notif-pref'), c.checked]) }; });
};
console.log('\n[1. panel on the existing notifications page]');
let st = await openPanel();
ok(st && st.visible, 'the preferences panel is shown on "Taarifa Zako"', st);
ok(st && st.boxes.length >= 8, 'it lists the preference switches', st && st.boxes.length);
const before = st ? Object.fromEntries(st.boxes) : {};
ok(before['chat.newMessage'] === true, 'defaults: chat.newMessage on', before);

console.log('\n[2. switch off -> stored for the sending engine]');
await p.click('[data-notif-pref="chat.newMessage"]'); await p.waitForTimeout(1500);
let doc = await prefDoc();
ok(field(doc, 'chat', 'newMessage') === false, 'notificationPreferences/{uid}.chat.newMessage = false', doc && doc.fields && Object.keys(doc.fields));
ok(field(doc, 'seller', 'newProducts') === true, 'other preferences kept (seller.newProducts true)');
ok(await p.evaluate(() => /Imehifadhiwa/.test(document.getElementById('skhNotifPrefsMsg').textContent)), 'the user sees "Imehifadhiwa"');

console.log('\n[3. persistence across a reload (Firestore is the source of truth)]');
await p.evaluate(() => localStorage.removeItem('sokohai_notif_prefs'));
await p.reload(); await boot(); await p.waitForTimeout(2500);
st = await openPanel();
ok(st && Object.fromEntries(st.boxes)['chat.newMessage'] === false, 'after reload (local cache cleared) the switch is still off', st && st.boxes);
await p.click('[data-notif-pref="chat.newMessage"]'); await p.waitForTimeout(1500);
doc = await prefDoc();
ok(field(doc, 'chat', 'newMessage') === true, 'switching back on is stored');

console.log('\n[4. rules: nobody else writes my preferences]');
const r = await fetch(`http://${FS}/v1/projects/${PROJECT}/databases/(default)/documents/notificationPreferences/${me.uid}?updateMask.fieldPaths=chat`, {
  method: 'PATCH', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + other.token },
  body: JSON.stringify({ fields: { chat: { mapValue: { fields: { newMessage: { booleanValue: false } } } } } }) });
ok(r.status === 403, 'another user cannot change my preferences (403)', r.status);
doc = await prefDoc();
ok(field(doc, 'chat', 'newMessage') === true, 'my preference unchanged after the refused write');
ok(errs.length === 0, 'no JavaScript page errors', errs);
console.log(`\nNOTIFICATION PREFERENCES (browser + emulator): ${pass} passed, ${fail} failed`);
if (fail) console.log('FAILED: ' + failures.join(' | '));
await b.close();
process.exit(fail ? 1 : 0);
