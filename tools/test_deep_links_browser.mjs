#!/usr/bin/env node
/* [DEEP LINKS 2026-11-28] /?fungua=<action> from the public SEO pages (js/app/134-deep-links.js), REAL app + emulators.
 *   anonymous: a protected action (ongeza-bidhaa) opens the login form, does NOT open the form, and the ?fungua= parameter
 *   is removed from the address bar -> after a real login the user is taken to that function (existing auth intent)
 *   -> public actions (huduma, jisajili) work without login -> an unknown action falls back to Home -> signed-in user:
 *   ongeza-huduma / ongeza-usafiri open the real forms -> no page errors. Phone and desktop.
 * Run: emulators + functions/local-server.js on SKH_APP_URL (default http://127.0.0.1:5056/) + SKH_FIREBASE_SDK_DIR. */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const APP = (process.env.SKH_APP_URL || 'http://127.0.0.1:5056/').replace(/\/?$/, '/');
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST, SDK = process.env.SKH_FIREBASE_SDK_DIR;
if (!process.env.FIRESTORE_EMULATOR_HOST || !AUTH || !SDK) { console.error('BLOCKED: emulators + SKH_FIREBASE_SDK_DIR required'); process.exit(2); }
try { await fetch(APP, { method: 'HEAD' }); } catch (e) { console.error('BLOCKED: app server not reachable at ' + APP); process.exit(2); }
let pass = 0, fail = 0; const failures = [];
const ok = (c, m, v) => { if (c) { pass++; console.log('  PASS ' + m); } else { fail++; failures.push(m); console.log('  FAIL ' + m + (v !== undefined ? ' -> ' + JSON.stringify(v).slice(0, 300) : '')); } };
const T = Date.now().toString(36), PW = 'Siri-' + T + '-9';
async function signUp(tag) {
  const email = tag + '-' + T + '@example.test';
  const j = await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PW, returnSecureToken: true }) })).json();
  return { email, uid: j.localId };
}
const shown = (id) => { const el = document.getElementById(id); if (!el) return false; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };

const b = await chromium.launch(); const errs = [];
for (const [tag, vp] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1366, height: 900 }]]) {
  console.log(`\n[${tag}]`);
  const user = await signUp('dl' + tag);
  const ctx = await b.newContext({ viewport: vp });
  await ctx.route(/gstatic\.com\/firebasejs\/10\.8\.1\/(.+\.js)/, (rt) => rt.fulfill({ status: 200, contentType: 'application/javascript', body: readFileSync(SDK.replace(/\/?$/, '/') + rt.request().url().split('/').pop()) }));
  await ctx.route(/nominatim|ui-avatars|res\.cloudinary\.com\/demo/, (rt) => rt.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('skh_welcomed_v1', '1'); } catch (e) {} });
  const open = async (action) => {
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(action + ': ' + e.message.slice(0, 160))); p.on('dialog', (d) => d.dismiss().catch(() => {}));
    await p.goto(APP + '?fungua=' + action);
    await p.waitForFunction(() => window.__skhDeepLink, null, { timeout: 60000 });
    await p.waitForTimeout(1800);
    return p;
  };

  // 1. anonymous + protected action -> login, not the form; parameter removed
  let p = await open('ongeza-bidhaa');
  let st = await p.evaluate((src) => { const shown = new Function('id', 'return (' + src + ')(id)'); return { dl: window.__skhDeepLink, auth: shown('authModal'), form: shown('sellerForm'), search: location.search }; }, shown.toString());
  ok(st.dl.result === 'login' && st.auth && !st.form, `${tag}: anonymous ?fungua=ongeza-bidhaa opens the login form, not the product form`, st);
  ok(!/fungua=/.test(st.search), `${tag}: the ?fungua= parameter is removed from the address bar (a refresh does not repeat it)`, st.search);
  // 2. real login -> resumes to the product form (existing auth intent)
  await p.evaluate(async ([e, w]) => { await window.skh.signInWithEmailAndPassword(window.skh.auth, e, w); const am = document.getElementById('authModal'); if (am) am.style.display = 'none'; }, [user.email, PW]);
  await p.waitForTimeout(3500);
  st = await p.evaluate((src) => { const shown = new Function('id', 'return (' + src + ')(id)'); return { form: shown('sellerForm'), uid: window.skh.currentUser && window.skh.currentUser.uid }; }, shown.toString());
  ok(st.uid === user.uid && st.form, `${tag}: after a real login the user is taken straight to Add Product`, st);
  await p.close();

  // 3. signed-in (persisted session in this context): service and transport publishing forms
  for (const [act, form] of [['ongeza-huduma', 'serviceForm'], ['ongeza-usafiri', 'deliveryForm']]) {
    p = await open(act);
    st = await p.evaluate(([src, f]) => { const shown = new Function('id', 'return (' + src + ')(id)'); return { dl: window.__skhDeepLink, form: shown(f), signed: !!(window.skh.currentUser) }; }, [shown.toString(), form]);
    ok(st.signed && st.dl.result === 'run' && st.form, `${tag}: signed-in ?fungua=${act} opens ${form}`, st);
    await p.close();
  }
  await ctx.close();

  // 4. fresh anonymous context: public actions and an unknown action
  const ctx2 = await b.newContext({ viewport: vp });
  await ctx2.route(/gstatic\.com\/firebasejs\/10\.8\.1\/(.+\.js)/, (rt) => rt.fulfill({ status: 200, contentType: 'application/javascript', body: readFileSync(SDK.replace(/\/?$/, '/') + rt.request().url().split('/').pop()) }));
  await ctx2.route(/nominatim|ui-avatars|res\.cloudinary\.com\/demo/, (rt) => rt.abort());
  await ctx2.addInitScript(() => { try { localStorage.setItem('skh_welcomed_v1', '1'); } catch (e) {} });
  const open2 = async (action) => { const q = await ctx2.newPage(); q.on('pageerror', (e) => errs.push(action + ': ' + e.message.slice(0, 160))); q.on('dialog', (d) => d.dismiss().catch(() => {})); await q.goto(APP + '?fungua=' + action); await q.waitForFunction(() => window.__skhDeepLink, null, { timeout: 60000 }); await q.waitForTimeout(1800); return q; };
  p = await open2('jisajili');
  st = await p.evaluate((src) => { const shown = new Function('id', 'return (' + src + ')(id)'); return { dl: window.__skhDeepLink, auth: shown('authModal') }; }, shown.toString());
  ok(st.dl.result === 'run' && st.auth, `${tag}: ?fungua=jisajili opens registration without a login`, st);
  await p.close();
  p = await open2('huduma');
  st = await p.evaluate(() => ({ dl: window.__skhDeepLink, signed: !!(window.skh.currentUser), mode: window.skh.currentMode, tab: window.currentTab || window.skh.currentTab || null }));
  ok(st.dl.result === 'run' && !st.signed, `${tag}: ?fungua=huduma opens the public services view anonymously`, st);
  await p.close();
  p = await open2('xyz-haipo');
  st = await p.evaluate(() => ({ dl: window.__skhDeepLink, search: location.search }));
  ok(st.dl.result === 'unknown' && !/fungua/.test(st.search), `${tag}: an unknown action falls back to Home and clears the parameter`, st);
  p = await open2('bidhaa-zangu');
  st = await p.evaluate((src) => { const shown = new Function('id', 'return (' + src + ')(id)'); return { dl: window.__skhDeepLink, auth: shown('authModal'), mode: window.skh.currentMode }; }, shown.toString());
  ok(st.dl.result === 'login' && st.auth && st.mode !== 'seller', `${tag}: anonymous ?fungua=bidhaa-zangu asks for login and shows no seller dashboard`, st);
  await p.close();
  await ctx2.close();
}
ok(errs.length === 0, 'no JavaScript page errors on any deep link', errs);
await b.close();
console.log(`\nDEEP LINKS (browser): ${pass} passed, ${fail} failed`);
if (fail) { console.log('Failures:\n - ' + failures.join('\n - ')); process.exit(1); }
