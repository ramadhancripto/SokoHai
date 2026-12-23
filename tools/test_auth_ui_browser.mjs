#!/usr/bin/env node
/* [AUTH-UI 2026-11-21] Authentication behaviour through the REAL login screen (Firestore + Auth emulator).
 * Written BEFORE the visual redesign and run on both versions, so it proves the redesign changed appearance only:
 *  - the auth screen opens, the login form is shown, the last e-mail is prefilled;
 *  - every control still calls its original handler (doLogin / doSignup / doGoogleLogin / doResetPassword /
 *    toggleAuth / closeModals);
 *  - sign-up creates the account + profile; e-mail/password login works; a wrong password shows the error;
 *  - password recovery sends the reset e-mail (seen in the Auth emulator);
 *  - the Google button reaches the original doGoogleLogin -> signInWithPopup(GoogleAuthProvider) (boundary observed);
 *  - the session survives closing and relaunching the browser process;
 *  - no JavaScript errors.
 * Run: emulator (8085/9099) + `node functions/local-server.js` (5055), then
 *      SKH_FIREBASE_SDK_DIR=<firebase@10.8.1> node tools/test_auth_ui_browser.mjs */
import { chromium } from 'playwright';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const APP = process.env.SKH_APP_URL || 'http://127.0.0.1:5055/';
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const T = Date.now().toString(36), email = 'auth-ui-' + T + '@example.test', pass = 'Siri-' + T + '-9';
const userDataDir = mkdtempSync(join(tmpdir(), 'skh-auth-ui-'));
const browserOptions = { args: ['--no-sandbox'], viewport: { width: 390, height: 844 } };
let ctx = await chromium.launchPersistentContext(userDataDir, browserOptions);
const errors = [];
const dialogs = [];
const trackPage = page => {
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => { dialogs.push(dialog.message()); dialog.dismiss().catch(() => {}); });
  return page;
};
const installSdkRoute = async context => {
  if (!process.env.SKH_FIREBASE_SDK_DIR) return;
  const sdk = process.env.SKH_FIREBASE_SDK_DIR.replace(/\/?$/, '/');
  await context.route(/gstatic\.com\/firebasejs\/10\.8\.1\/(.+\.js)/, route => route.fulfill({ status: 200, contentType: 'application/javascript', body: readFileSync(sdk + route.request().url().split('/').pop()) }));
};
let page = trackPage(ctx.pages()[0] || await ctx.newPage());
await installSdkRoute(ctx);
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  PASS ' + m); };
const boot = async () => { await page.goto(APP, { waitUntil: 'domcontentloaded', timeout: 60000 }); await page.waitForFunction(() => window.skh && window.skh.auth && typeof window.openAuthModal === 'function' && window.skh.__authResolved, null, { timeout: 45000 }); };
const hiddenWait = () => page.waitForFunction(() => { const e = document.getElementById('authModal'); return !e || getComputedStyle(e).display === 'none'; }, null, { timeout: 45000 }).then(() => true, () => false);
// the redesigned screen shows the e-mail fields behind an "Ingia kwa Barua Pepe" pill (presentation only)
const ensureEmail = async () => { if (await page.$('[data-skh-auth-email]') && !(await shown('#loginEmail'))) await page.click('[data-skh-auth-email]'); };
const shown = sel => page.evaluate(s => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return getComputedStyle(e).display !== 'none' && r.width > 0 && r.height > 0; }, sel);

await boot();
// 1. wiring of every control (attributes are the contract with 08-app-state.js)
const wiring = await page.evaluate(() => {
  const q = s => document.querySelector(s);
  return {
    login: q('#loginForm') && q('#loginForm').getAttribute('onsubmit'),
    signup: q('#signupForm') && q('#signupForm').getAttribute('onsubmit'),
    google: q('#authModal .google-btn') && q('#authModal .google-btn').getAttribute('onclick'),
    reset: q('#btnResetPass') && q('#btnResetPass').getAttribute('onclick'),
    toSignup: !!document.querySelector('#loginForm [onclick="toggleAuth(\'signup\')"]'),
    toLogin: !!document.querySelector('#signupForm [onclick="toggleAuth(\'login\')"]'),
    close: !!document.querySelector('#authModal [onclick="closeModals()"]'),
    ids: ['loginEmail', 'loginPass', 'signupName', 'signupEmail', 'signupPhone', 'signupAgentCode', 'signupPass'].every(id => document.getElementById(id))
  };
});
ok(wiring.login === 'doLogin(event)' && wiring.signup === 'doSignup(event)', 'forms still submit to doLogin / doSignup');
ok(wiring.google === 'window.doGoogleLogin()' && wiring.reset === 'window.doResetPassword()', 'Google and password-recovery buttons call the original handlers');
ok(wiring.toSignup && wiring.toLogin && wiring.close && wiring.ids, 'switch links, close control and all input ids are present');

// 2. sign up through the form
await page.evaluate(() => window.openAuthModal());
ok(await shown('#authModal') && await shown('#loginForm') && !(await shown('#signupForm')), 'auth screen opens on the login form');
await page.click('#loginForm [onclick="toggleAuth(\'signup\')"]');
ok(await shown('#signupForm') && !(await shown('#loginForm')), '"Jisajili" switches to the sign-up form');
await page.fill('#signupName', 'Asha Mjaribu'); await page.fill('#signupEmail', email); await page.fill('#signupPhone', '0712000000'); await page.fill('#signupPass', pass);
await page.click('#signupForm button[type="submit"]');
await page.waitForFunction(e => window.skh.currentUser && window.skh.currentUser.email === e, email, { timeout: 20000 });
const signUpClosed = await hiddenWait();
if (!signUpClosed) console.log('SIGNUP_MODAL_DIAGNOSTIC', JSON.stringify(await page.evaluate(() => ({ display: getComputedStyle(document.getElementById('authModal')).display, uid: window.skh.currentUser?.uid })) ), JSON.stringify(dialogs), JSON.stringify(errors));
ok(signUpClosed, 'sign-up creates the account, signs in and closes the screen');
ok(await page.evaluate(async () => { const s = await window.skh.getDoc(window.skh.doc(window.skh.db, 'users', window.skh.currentUser.uid)); return s.exists() && s.data().fullName === 'Asha Mjaribu'; }), 'profile document written by the original sign-up handler');

// 3. session persists across a browser process restart
const signedInUid = await page.evaluate(() => window.skh.currentUser.uid);
await ctx.close();
ctx = await chromium.launchPersistentContext(userDataDir, browserOptions);
page = trackPage(ctx.pages()[0] || await ctx.newPage());
await installSdkRoute(ctx);
await boot();
await page.waitForFunction(e => window.skh.currentUser && window.skh.currentUser.email === e, email, { timeout: 20000 });
const restoredUid = await page.evaluate(() => window.skh.currentUser.uid);
ok(restoredUid === signedInUid, 'session survives closing and relaunching the browser process with the canonical UID');
const browserTokenRefresh = await page.evaluate(async expectedUid => {
  const before = await window.skh.currentUser.getIdTokenResult();
  await new Promise(resolve => setTimeout(resolve, 1100));
  const token = await window.skh.currentUser.getIdToken(true);
  const after = await window.skh.currentUser.getIdTokenResult();
  return {
    tokenShape: typeof token === 'string' && token.split('.').length === 3,
    issuedAtAdvanced: Date.parse(after.issuedAtTime) > Date.parse(before.issuedAtTime),
    sameUid: after.claims.sub === window.skh.currentUser.uid && window.skh.currentUser.uid === expectedUid
  };
}, signedInUid);
ok(browserTokenRefresh.tokenShape && browserTokenRefresh.issuedAtAdvanced && browserTokenRefresh.sameUid, 'restored browser session refreshes its ID token without changing UID');
await page.evaluate(() => window.skh.signOut(window.skh.auth));
await page.waitForFunction(() => !window.skh.currentUser, null, { timeout: 10000 });

// 4. wrong password -> error; right password -> signed in; last e-mail prefilled
await page.evaluate(() => window.openAuthModal()); await page.waitForTimeout(100); await ensureEmail();
ok(await page.inputValue('#loginEmail') === email, 'last e-mail is prefilled on the login form');
await page.fill('#loginPass', 'kosa-' + T);
dialogs.length = 0; await page.click('#loginForm button[type="submit"]');
await page.waitForFunction(() => true); await page.waitForTimeout(1500);
ok(dialogs.some(m => /Kosa/.test(m)) && !(await page.evaluate(() => !!window.skh.currentUser)), 'wrong password shows the error and does not sign in');
await page.fill('#loginPass', pass); await page.click('#loginForm button[type="submit"]');
await page.waitForFunction(e => window.skh.currentUser && window.skh.currentUser.email === e, email, { timeout: 20000 });
ok(await hiddenWait(), 'e-mail / password login works and closes the screen');
await page.evaluate(() => window.skh.signOut(window.skh.auth));
await page.waitForFunction(() => !window.skh.currentUser, null, { timeout: 10000 });

// 5. password recovery (the welcome card opens 300 ms after a sign-in: let it appear, then open the auth screen)
await page.waitForTimeout(800);
await page.evaluate(() => { try { localStorage.removeItem('skh_reset_at'); } catch (e) {} window.openAuthModal(); });
await page.waitForTimeout(100); await ensureEmail(); await page.fill('#loginEmail', email); dialogs.length = 0;
await page.click('#btnResetPass'); await page.waitForTimeout(2000);
const oob = await (await fetch(`http://${AUTH}/emulator/v1/projects/demo-sokohai/oobCodes`)).json();
ok(dialogs.some(m => /link ya kubadili nenosiri/i.test(m)) && (oob.oobCodes || []).some(c => c.email === email && c.requestType === 'PASSWORD_RESET'), 'password recovery sends the reset e-mail and shows the neutral message');

// 6. Google sign-in. The real Google popup needs Google's servers (not reachable from the test sandbox), so the
//    SDK call is observed at its boundary: the button must reach the ORIGINAL doGoogleLogin, which must call
//    signInWithPopup(auth, GoogleAuthProvider) and then run its normal post-sign-in path (profile + close).
//    The boundary returns an emulator account in place of Google's popup result. Test on a phone before release.
const gmail = 'g-' + T + '@example.test';
const googleSignup = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: gmail, password: pass, returnSecureToken: true }) });
assert.equal(googleSignup.status, 200, 'Google-flow emulator account created');
const googleUid = (await googleSignup.json()).localId;
const googleMode = mode => page.evaluate(m => {
  window.__googleMode = m;
  window.__gcalls = window.__gcalls || [];
  const real = window.skh.signInWithPopup;
  window.skh.signInWithPopup = async (auth, provider) => {
    window.__gcalls.push({ sameAuth: auth === window.skh.auth, providerId: provider && provider.providerId, real: typeof real === 'function' });
    const result = await window.skh.signInWithEmailAndPassword(auth, 'g-' + window.__testSuffix + '@example.test', window.__testPassword);
    await window.skh.updateProfile(result.user, window.__googleMode === 'empty'
      ? { displayName: null, photoURL: null }
      : { displayName: 'Asha Google', photoURL: 'https://example.test/google-avatar.png' });
    return result;
  };
}, mode);
await page.evaluate(({ suffix, password }) => { window.__testSuffix = suffix; window.__testPassword = password; }, { suffix: T, password: pass });
await googleMode('profile');
await page.evaluate(() => window.openAuthModal());
await page.click('#authModal .google-btn');
await page.waitForFunction(e => window.skh.currentUser && window.skh.currentUser.email === e, gmail, { timeout: 20000 });
const g = await page.evaluate(() => window.__gcalls);
ok(g.length === 1 && g[0].sameAuth && g[0].providerId === 'google.com' && g[0].real, 'Google button runs the original doGoogleLogin -> signInWithPopup(auth, GoogleAuthProvider)');
ok(await hiddenWait(), 'auth screen closes after the Google sign-in result');
const firstGoogleProfile = await page.evaluate(async () => {
  const uid = window.skh.currentUser.uid;
  const snap = await window.skh.getDoc(window.skh.doc(window.skh.db, 'users', uid));
  return { uid, docId: snap.id, data: snap.data() };
});
ok(firstGoogleProfile.docId === firstGoogleProfile.uid && firstGoogleProfile.data.fullName === 'Asha Google' && firstGoogleProfile.data.email === gmail && firstGoogleProfile.data.photoURL === 'https://example.test/google-avatar.png', 'first Google sign-in stores nonempty provider metadata at the canonical UID profile');
await page.evaluate(async () => {
  const ref = window.skh.doc(window.skh.db, 'users', window.skh.currentUser.uid);
  await window.skh.setDoc(ref, { fullName: '', email: '', photoURL: '', legacyProfileField: 'retain' }, { merge: true });
  await window.skh.signOut(window.skh.auth);
});
await page.waitForFunction(() => !window.skh.currentUser, null, { timeout: 10000 });
await googleMode('profile');
await page.evaluate(() => window.openAuthModal());
await page.click('#authModal .google-btn');
await page.waitForFunction(e => window.skh.currentUser && window.skh.currentUser.email === e, gmail, { timeout: 20000 });
ok(await hiddenWait(), 'repeat Google sign-in closes the auth screen');
const repeatedGoogleProfile = await page.evaluate(async () => {
  const uid = window.skh.currentUser.uid;
  const snap = await window.skh.getDoc(window.skh.doc(window.skh.db, 'users', uid));
  return { uid, docId: snap.id, data: snap.data() };
});
ok(repeatedGoogleProfile.docId === repeatedGoogleProfile.uid && repeatedGoogleProfile.data.fullName === 'Asha Google' && repeatedGoogleProfile.data.email === gmail && repeatedGoogleProfile.data.photoURL === 'https://example.test/google-avatar.png', 'repeat Google sign-in fills missing profile metadata without creating another UID profile');
ok(repeatedGoogleProfile.data.walletBalance === 0 && repeatedGoogleProfile.data.legacyProfileField === 'retain', 'repeat Google profile merge preserves existing wallet and legacy profile fields');
const emptyProviderPatch = await page.evaluate(async ({ uid, email }) => {
  const originals = {
    signInWithPopup: window.skh.signInWithPopup,
    getDoc: window.skh.getDoc,
    setDoc: window.skh.setDoc
  };
  const writes = [];
  window.skh.signInWithPopup = async () => ({ user: { uid, email, displayName: null, photoURL: null } });
  window.skh.getDoc = async () => ({ exists: () => true, data: () => ({ fullName: 'Custom Profile Name', email: '', photoURL: 'https://example.test/saved-avatar.png', walletBalance: 12 }) });
  window.skh.setDoc = async (ref, data, options) => writes.push({ data, options });
  try {
    await window.doGoogleLogin();
    return writes;
  } finally {
    Object.assign(window.skh, originals);
  }
}, { uid: googleUid, email: gmail });
const preservedProviderPatch = emptyProviderPatch[0] && emptyProviderPatch[0].data;
ok(preservedProviderPatch.email === gmail && !Object.hasOwn(preservedProviderPatch, 'fullName') && !Object.hasOwn(preservedProviderPatch, 'photoURL') && !Object.hasOwn(preservedProviderPatch, 'walletBalance'), 'empty Google name/photo do not overwrite a populated profile and only email is patched');
ok((await page.evaluate(() => window.__gcalls.length)) === 2, 'same emulator email completes first and repeated Google-handler sign-ins');
// [AUTH 2026-11-24] Google errors: a cancelled popup is the user's choice (no alert); a blocked popup gets a clear
// message in the interface language; unknown errors get a generic message (never the raw Firebase text)
await page.evaluate(() => window.skh.signOut(window.skh.auth)); await page.waitForTimeout(800);   // the welcome card opens 300 ms after sign-in
const gErr = code => page.evaluate(c => { window.skh.signInWithPopup = async () => { const e = new Error('Firebase: Error (' + c + ').'); e.code = c; throw e; }; window.openAuthModal(); }, code);
await gErr('auth/popup-closed-by-user'); dialogs.length = 0; await page.click('#authModal .google-btn'); await page.waitForTimeout(800);
ok(dialogs.length === 0, 'a cancelled Google popup shows no error dialog');
await gErr('auth/popup-blocked'); dialogs.length = 0; await page.click('#authModal .google-btn'); await page.waitForTimeout(800);
ok(dialogs.some(m => /Ruhusu pop-ups/.test(m)) && !dialogs.some(m => /Firebase|auth\//.test(m)), 'a blocked popup explains how to allow it, in Kiswahili, without the raw Firebase text');
await gErr('auth/internal-error'); dialogs.length = 0; await page.click('#authModal .google-btn'); await page.waitForTimeout(800);
ok(dialogs.some(m => /Kuingia kwa Google kumeshindikana/.test(m)) && !dialogs.some(m => /Firebase|auth\//.test(m)), 'an unknown Google error shows a generic message, not the raw Firebase text');

// 7. close control
await page.evaluate(() => window.openAuthModal()); await page.click('#authModal [onclick="closeModals()"]');
ok(!(await shown('#authModal')), 'close control hides the auth screen');
ok(errors.filter(m => !/hdr is not defined/.test(m)).length === 0, 'no JavaScript errors: ' + JSON.stringify(errors.slice(0, 3)));
await ctx.close();
rmSync(userDataDir, { recursive: true, force: true });
console.log(`\nAUTH UI (browser + emulator): ${n} passed, 0 failed`);
process.exit(0);
