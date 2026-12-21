#!/usr/bin/env node
/** Auth session helpers: list/logout-other without touching payments. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, 'js/app/138-a11y-sessions.js'), 'utf8')
  .replace("import { skh } from './00-bootstrap.js';", 'const skh = window.skh;');

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
const { window } = dom;
globalThis.window = window;
globalThis.document = window.document;
globalThis.localStorage = window.localStorage;
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: window.navigator });

const store = new Map();
const deleted = [];
window.skh = {
  db: {},
  auth: {},
  currentUser: { uid: 'u1', email: 'u1@example.test' },
  sendPasswordResetEmail: async () => {},
  collection: (_db, a, uid, b) => ({ _path: [a, uid, b] }),
  doc: (_db, a, uid, b, sid) => ({ _path: [a, uid, b, sid], id: sid }),
  setDoc: async (ref, data) => { store.set(ref.id, Object.assign({ id: ref.id }, data)); },
  getDocs: async () => ({
    forEach(fn) { for (const [id, data] of store) fn({ id, data: () => data }); }
  }),
  deleteDoc: async (ref) => { store.delete(ref.id); deleted.push(ref.id); },
  onSnapshot: () => () => {}
};
window.skhToast = () => {};

const tmp = path.join('/tmp', 'skh_a11y_sessions_' + Date.now() + '.mjs');
fs.writeFileSync(tmp, src);
await import(pathToFileURL(tmp).href + '?t=' + Date.now());
try { fs.unlinkSync(tmp); } catch (e) {}

let pass = 0, fail = 0;
const ok = (n, c, extra) => {
  if (c) { pass++; console.log('  PASS ' + n); }
  else { fail++; console.log('  FAIL ' + n + (extra ? ' → ' + extra : '')); }
};

window.skhA11ySet({ highContrast: true, largeText: true });
ok('high contrast class applied', document.documentElement.classList.contains('skh-a11y-contrast'));
ok('large text class applied', document.documentElement.classList.contains('skh-a11y-large'));
window.skhA11ySet({ highContrast: false, largeText: false });
ok('classes can be cleared', !document.documentElement.classList.contains('skh-a11y-contrast') && !document.documentElement.classList.contains('skh-a11y-large'));

const mine = localStorage.getItem('skh_auth_session_id');
await window.skh.setDoc(window.skh.doc(null, 'users', 'u1', 'auth_sessions', mine), { ua: 'this', createdAt: 'a', lastSeen: 'a', platform: 'computer' });
await window.skh.setDoc(window.skh.doc(null, 'users', 'u1', 'auth_sessions', 'other-phone'), { ua: 'other', createdAt: 'b', lastSeen: 'b', platform: 'phone' });
const listed = await window.skhListAuthSessions();
ok('lists both sessions', listed.length === 2);
ok('marks current session', listed.some((r) => r.current && r.id === mine));
const res = await window.skhLogoutOtherDevices();
ok('removes only the other session', res.ok && res.removed === 1 && deleted.includes('other-phone'));
ok('keeps this device', store.has(mine) && !store.has('other-phone'));

window.skhSetDarkMode(true);
ok('dark mode class applied', document.documentElement.classList.contains('skh-theme-dark'));
window.skhSetDarkMode(false);
ok('dark mode can be cleared', !document.documentElement.classList.contains('skh-theme-dark'));

localStorage.setItem('junk', '1');
localStorage.setItem('skh_welcomed_v1', '1');
const cacheRes = await window.skhClearLocalCache();
ok('clear cache reports ok', cacheRes && cacheRes.ok);
ok('welcome flag kept after cache clear', localStorage.getItem('skh_welcomed_v1') === '1');
ok('junk cache key removed', localStorage.getItem('junk') == null);

const backup = window.skhExplainBackup();
ok('backup does not fake success', backup && backup.ok === false && backup.ownerOnly === true);

console.log(`\nAUTH SESSIONS: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
