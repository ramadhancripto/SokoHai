#!/usr/bin/env node
/* [MASTER L-09 2026-11-27] BUYER WORKSPACE ("My SokoHai") JOURNEY — REAL app, REAL signed-in buyer, emulator data + rules.
 *   orders tab lists MY orders only (not another buyer's) -> save a product from the product page (skhToggleSave)
 *   -> it is stored in savedProducts under my uid and appears in the "saved" tab -> unsave removes it -> another user
 *   cannot read my saved list (rules) -> no page errors. Phone and desktop.
 * Run: emulators + functions/local-server.js on SKH_APP_URL (default http://127.0.0.1:5056/) + SKH_FIREBASE_SDK_DIR. */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const APP = process.env.SKH_APP_URL || 'http://127.0.0.1:5056/';
const FS = process.env.FIRESTORE_EMULATOR_HOST, AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, SDK = process.env.SKH_FIREBASE_SDK_DIR;
if (!FS || !AUTH || !SDK) { console.error('BLOCKED: emulators + SKH_FIREBASE_SDK_DIR required'); process.exit(2); }
try { await fetch(APP, { method: 'HEAD' }); } catch (e) { console.error('BLOCKED: app server not reachable at ' + APP); process.exit(2); }
const P = process.env.GCLOUD_PROJECT || 'demo-sokohai';
const DOC = `http://${FS}/v1/projects/${P}/databases/(default)/documents`;
let pass = 0, fail = 0; const failures = [];
const ok = (c, m, v) => { if (c) { pass++; console.log('  PASS ' + m); } else { fail++; failures.push(m); console.log('  FAIL ' + m + (v !== undefined ? ' -> ' + JSON.stringify(v).slice(0, 300) : '')); } };
const T = Date.now().toString(36), PW = 'Siri-' + T + '-9';
async function signUp(tag) { const email = tag + '-' + T + '@example.test'; const j = await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PW, returnSecureToken: true }) })).json(); return { uid: j.localId, token: j.idToken, email }; }
const v = (x) => typeof x === 'number' ? { integerValue: String(x) } : typeof x === 'boolean' ? { booleanValue: x } : Array.isArray(x) ? { arrayValue: { values: x.map(v) } } : (x && typeof x === 'object') ? { mapValue: { fields: Object.fromEntries(Object.entries(x).map(([k, y]) => [k, v(y)])) } } : { stringValue: String(x) };
const seed = (p, o) => fetch(`${DOC}/${p}`, { method: 'PATCH', headers: { 'content-type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ fields: v(o).mapValue.fields }) });
const runQuery = async (col, field, value, tok) => { const r = await fetch(`${DOC}:runQuery`, { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + (tok || 'owner') }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: col }], where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: { stringValue: value } } } } }) }); return { status: r.status, docs: r.ok ? (await r.json()).filter((x) => x.document) : [] }; };

const buyer = await signUp('wsbuyer'), other = await signUp('wsother'), seller = await signUp('wsseller');
const now = new Date().toISOString();
await seed(`users/${seller.uid}`, { uid: seller.uid, name: 'Duka la Mfano', isSeller: true });
await seed(`users/${buyer.uid}`, { uid: buyer.uid, name: 'Mnunuzi Halisi' });
await seed(`products/wsP${T}`, { title: 'Taa ya Sola ' + T, price: 25000, stock: 5, userId: seller.uid, publicationStatus: 'published', status: 'active', createdAt: now });
await seed(`orders/wsO1${T}`, { buyerId: buyer.uid, sellerId: seller.uid, amount: 25000, status: 'held', paymentVerified: true, itemTitle: 'Oda Yangu ' + T, items: [{ productId: 'wsP' + T, title: 'Taa ya Sola ' + T, price: 25000, qty: 1 }], date: now, createdAt: now });
await seed(`orders/wsO2${T}`, { buyerId: other.uid, sellerId: seller.uid, amount: 9000, status: 'held', paymentVerified: true, itemTitle: 'Oda ya Mwingine ' + T, items: [{ productId: 'x', title: 'Kitu Kingine', price: 9000, qty: 1 }], date: now, createdAt: now });

const b = await chromium.launch();
for (const [tag, vp] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1366, height: 900 }]]) {
  console.log(`\n[${tag}]`);
  const ctx = await b.newContext({ viewport: vp });
  await ctx.route(/gstatic\.com\/firebasejs\/10\.8\.1\/(.+\.js)/, (rt) => rt.fulfill({ status: 200, contentType: 'application/javascript', body: readFileSync(SDK.replace(/\/?$/, '/') + rt.request().url().split('/').pop()) }));
  await ctx.route(/nominatim|ui-avatars|res\.cloudinary\.com\/demo/, (rt) => rt.abort());
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 160)));
  await p.addInitScript(() => { try { localStorage.setItem('skh_welcomed_v1', '1'); } catch (e) {} });
  await p.goto(APP); await p.waitForFunction(() => window.skh && window.skh.__authResolved, null, { timeout: 60000 });
  await p.evaluate(async ([e, w]) => { await window.skh.signInWithEmailAndPassword(window.skh.auth, e, w); }, [buyer.email, PW]);
  await p.waitForTimeout(2500);

  await p.evaluate(() => window.skhOpenMySokoHai('orders')); await p.waitForTimeout(3500);
  const ordersTxt = await p.evaluate(() => (document.getElementById('mySokoHaiContent') || {}).innerText || '');
  ok(ordersTxt.includes('Oda Yangu ' + T) || ordersTxt.includes('Taa ya Sola ' + T), `${tag}: the orders tab lists MY order`, ordersTxt.slice(0, 200));
  ok(!ordersTxt.includes('Oda ya Mwingine ' + T), `${tag}: another buyer's order is not shown`);

  const saved = await p.evaluate(async (pid) => { const s = await window.skh.getDoc(window.skh.doc(window.skh.db, 'products', pid)); const prod = Object.assign({ id: pid, collectionName: 'products' }, s.data()); await window.skhToggleSave(prod, null); return true; }, 'wsP' + T);
  await p.waitForTimeout(1500);
  let rows = await runQuery('savedProducts', 'userId', buyer.uid);
  ok(saved && rows.docs.length === 1 && rows.docs[0].document.fields.productId.stringValue === 'wsP' + T, `${tag}: saving stores savedProducts under my uid`, rows.docs.length);
  await p.evaluate(() => window.skhOpenMySokoHai('saved')); await p.waitForTimeout(3000);
  const savedTxt = await p.evaluate(() => (document.getElementById('mySokoHaiContent') || {}).innerText || '');
  ok(savedTxt.includes('Taa ya Sola ' + T), `${tag}: the saved tab shows the product`, savedTxt.slice(0, 200));
  const denied = await runQuery('savedProducts', 'userId', buyer.uid, other.token);
  ok(denied.status === 403, `${tag}: another user cannot list my saved items (rules)`, denied.status);
  await p.evaluate(async (pid) => { const s = await window.skh.getDoc(window.skh.doc(window.skh.db, 'products', pid)); await window.skhToggleSave(Object.assign({ id: pid, collectionName: 'products' }, s.data()), null); }, 'wsP' + T);
  await p.waitForTimeout(1500);
  rows = await runQuery('savedProducts', 'userId', buyer.uid);
  ok(rows.docs.length === 0, `${tag}: unsaving removes it`, rows.docs.length);
  const like = async () => p.evaluate(async (pid) => { const s = await window.skh.getDoc(window.skh.doc(window.skh.db, 'products', pid)); await window.skhToggleLike(Object.assign({ id: pid, collectionName: 'products' }, s.data()), null); }, 'wsP' + T);
  await like(); await p.waitForTimeout(1200);
  ok((await runQuery('productLikes', 'userId', buyer.uid)).docs.length === 1, `${tag}: like stores productLikes under my uid`);
  await p.evaluate(() => window.skhOpenMySokoHai('liked')); await p.waitForTimeout(2500);
  ok(!/relCard|Imeshindwa kupakia/.test(await p.evaluate(() => (document.getElementById('mySokoHaiContent') || {}).innerText || '')), `${tag}: liked tab has no error`);
  await like(); await p.waitForTimeout(1200);
  ok((await runQuery('productLikes', 'userId', buyer.uid)).docs.length === 0, `${tag}: unlike removes it`);
  ok(errs.length === 0, `${tag}: no JavaScript page errors`, errs);
  await ctx.close();
}
await b.close();
console.log(`\nBUYER WORKSPACE (browser + emulator): ${pass} passed, ${fail} failed`);
if (fail) console.log('FAILED: ' + failures.join(' | '));
process.exit(fail ? 1 : 0);
