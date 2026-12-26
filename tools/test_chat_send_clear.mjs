/* ============================================================
 * SOKOHAI â€” E2E JOURNEY: inbox â†’ open â†’ send â†’ negotiate â†’
 * counter â†’ accept â†’ group create â†’ group send (jsdom +
 * in-memory Firestore mock). Moduli HALISI: 37, 34, 38, 69, 39.
 * Endesha: node tools/test_chat_e2e_journey.mjs
 * ============================================================ */
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..');

// --- DOM: fragment halisi ya chat modals ---
const fragment = fs.readFileSync(path.join(ROOT, 'html/06-modals-social.html'), 'utf8');
const dom = new JSDOM('<!doctype html><html><head></head><body>' + fragment + '</body></html>',
  { url: 'http://localhost/', runScripts: 'dangerously' });
const { window } = dom;
globalThis.window = window;
globalThis.document = window.document;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true, writable: true });

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tick = (n = 5) => new Promise((r) => { const f = () => (n-- <= 0 ? r() : setTimeout(f, 0)); f(); });

// --- In-memory Firestore ---
const store = new Map(); // fullPath -> data
let autoId = 0;
const nid = () => 'mockid' + (++autoId) + Date.now().toString(36);
const samePath = (a, b) => a === b;
function getNested(o, p) {
  return String(p).split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
}
function setNested(o, p, v) {
  const ks = String(p).split('.');
  let t = o;
  for (let i = 0; i < ks.length - 1; i++) { if (typeof t[ks[i]] !== 'object' || t[ks[i]] === null) t[ks[i]] = {}; t = t[ks[i]]; }
  if (v && v._skhDel) delete t[ks[ks.length - 1]]; else t[ks[ks.length - 1]] = v;
}
function matchWhere(data, w) {
  const v = getNested(data, w[0]);
  if (w[1] === '==') return v === w[2];
  if (w[1] === 'array-contains') return Array.isArray(v) && v.includes(w[2]);
  if (w[1] === 'in') return Array.isArray(w[2]) && w[2].includes(v);
  if (w[1] === '>=') return v >= w[2];
  if (w[1] === '<=') return v <= w[2];
  return true;
}
function snapFor(colPath, q) {
  let docs = [];
  for (const [p, d] of store.entries()) {
    if (!p.startsWith(colPath + '/')) continue;
    if (p.slice(colPath.length + 1).includes('/')) continue; // direct children only
    docs.push({ id: p.split('/').pop(), _d: d });
  }
  const ws = (q && q._w) || [];
  docs = docs.filter((x) => ws.every((w) => matchWhere(x._d, w)));
  for (const ob of ((q && q._ob) || [])) {
    docs.sort((a, b) => {
      const av = getNested(a._d, ob[0]), bv = getNested(b._d, ob[0]);
      if (av == bv) return 0;
      const c = av > bv ? 1 : -1;
      return ob[1] === 'desc' ? -c : c;
    });
  }
  if (q && q._lim != null) docs = docs.slice(0, q._lim);
  const out = docs.map((x) => ({ id: x.id, exists: () => true, data: () => JSON.parse(JSON.stringify(x._d)) }));
  out.forEach = Array.prototype.forEach.bind(out);
  return { docs: out, size: out.length, empty: out.length === 0, forEach: (fn) => out.forEach(fn) };
}
const listeners = [];
// Firestore semantics: listener fires ONLY when ITS data actually changes.
function docSnap(p) {
  const d = store.get(p);
  return d === undefined ? { exists: () => false, data: () => null, id: p.split('/').pop() }
    : { exists: () => true, id: p.split('/').pop(), data: () => JSON.parse(JSON.stringify(d)) };
}
function snapKeyDoc(p) { const d = store.get(p); return d === undefined ? 'âˆ…' : JSON.stringify(d); }
function snapKeyQuery(path, q) {
  const s = snapFor(path, q);
  return JSON.stringify(s.docs.map((d) => [d.id, d.data()]));
}
function fireListeners(changedPath) {
  for (const L of listeners) {
    try {
      if (L.isDoc) {
        if (L.path !== changedPath) continue;
        const k = snapKeyDoc(L.path);
        if (k === L.last) continue;
        L.last = k;
        L.cb(docSnap(L.path));
      } else {
        // query listener: refire only if a doc in/near its collection changed AND result differs
        if (!changedPath.startsWith(L.path + '/')) continue;
        const k = snapKeyQuery(L.path, L.q);
        if (k === L.last) continue;
        L.last = k;
        L.cb(snapFor(L.path, L.q));
      }
    } catch (e) {}
  }
}
const skh = {
  db: {}, fApp: {},
  currentUser: { uid: 'buyer_1', displayName: 'Buyer', email: 'b@t.co' },
  currentUserData: { fullName: 'Buyer One' },
  requireAuth: () => !!(skh.currentUser && skh.currentUser.uid),
  localStorage: window.localStorage, sessionStorage: window.sessionStorage,
  skhEscape: esc, skhJsEsc: esc,
  T: (k, f) => f,
  collection: (db, ...segs) => ({ _path: segs.join('/') }),
  doc: (db, ...segs) => ({ _path: segs.join('/') }),
  query: (col, ...cs) => {
    const q = { _col: col, _w: [], _ob: [], _lim: null };
    for (const c of cs) {
      if (c && c._w) q._w.push(c._w);
      else if (c && c._ob) q._ob.push(c._ob);
      else if (c && c._lim != null) q._lim = c._lim;
    }
    return q;
  },
  where: (f, op, v) => ({ _w: [f, op, v] }),
  orderBy: (f, d) => ({ _ob: [f, d] }),
  limit: (n) => ({ _lim: n }),
  getDocs: async (q) => snapFor(q._col._path, q),
  getDoc: async (ref) => {
    const d = store.get(ref._path);
    return d === undefined
      ? { exists: () => false, data: () => null, id: ref._path.split('/').pop() }
      : { exists: () => true, id: ref._path.split('/').pop(), data: () => JSON.parse(JSON.stringify(d)) };
  },
  addDoc: async (col, data) => {
    const id = nid();
    const p = col._path + '/' + id;
    store.set(p, JSON.parse(JSON.stringify(data)));
    fireListeners(p);
    return { id };
  },
  setDoc: async (ref, data, opts) => {
    const prev = store.get(ref._path) || {};
    const cp = JSON.parse(JSON.stringify(data));
    store.set(ref._path, (opts && opts.merge) ? Object.assign({}, prev, cp) : cp);
    fireListeners(ref._path);
  },
  updateDoc: async (ref, patch) => {
    const prev = JSON.parse(JSON.stringify(store.get(ref._path) || {}));
    for (const [k, v] of Object.entries(patch)) {
      if (v && v._skhArrUnion) {
        const arr = getNested(prev, k) || [];
        arr.push(v._skhArrUnion);
        setNested(prev, k, arr);
      } else setNested(prev, k, v);
    }
    store.set(ref._path, prev);
    fireListeners(ref._path);
  },
  deleteDoc: async (ref) => { store.delete(ref._path); fireListeners(ref._path); },
  runTransaction: async (db, fn) => {
    const tx = {
      get: (ref) => skh.getDoc(ref),
      update: (ref, patch) => skh.updateDoc(ref, patch),
      set: (ref, data) => skh.setDoc(ref, data),
    };
    return fn(tx);
  },
  deleteField: () => ({ _skhDel: true }),
  arrayUnion: (v) => ({ _skhArrUnion: v }),
  serverTimestamp: () => new Date().toISOString(),
  onSnapshot: (refOrQ, cb) => {
    const isDoc = !!(refOrQ._path && !refOrQ._col);
    const L = isDoc ? { isDoc: true, path: refOrQ._path, cb }
      : { isDoc: false, path: refOrQ._col._path, q: refOrQ, cb };
    L.last = L.isDoc ? snapKeyDoc(L.path) : snapKeyQuery(L.path, L.q);
    listeners.push(L);
    try { if (L.isDoc) cb(docSnap(L.path)); else cb(snapFor(L.path, L.q)); } catch (e) {}
    return () => { const i = listeners.indexOf(L); if (i >= 0) listeners.splice(i, 1); };
  },
  wrapCallable: null, httpsCallable: null, getFunctions: () => ({}),
};
window.skh = skh;
window.T = (k, f) => f;
window.skhToast = () => {};
window.sokohaiToast = () => {};
window.skhNavIcon = (n) => `<svg data-ic="${n}"></svg>`;
window.alert = () => {};
globalThis.alert = window.alert;
window.confirm = () => true;
globalThis.confirm = window.confirm;
window.customPrompt = (t, h, cb) => cb && cb('');
window.closeModals = () => {};
window.skhChatTogglePlusMenu = () => {};
skh._noChatThrottle = true;

async function loadApp(rel, outName, logicRewrite) {
  const SRC = process.env.E2E_SRC || ROOT;
  let src = fs.readFileSync(path.join(SRC, rel), 'utf8')
    .replace("import { skh } from './00-bootstrap.js';", 'const skh = window.skh;')
    .replace("import { skh as _skh } from './00-bootstrap.js';", 'const _skh = window.skh;');
  if (logicRewrite) {
    for (const [from, to] of logicRewrite) src = src.split(from).join(to);
  }
  const tmp = path.join(ROOT, 'js/app', outName);
  fs.writeFileSync(tmp, src);
  await import(pathToFileURL(tmp).href + '?t=' + Date.now() + Math.random());
  fs.unlinkSync(tmp);
}
const logicURL = (f) => pathToFileURL(path.join(ROOT, 'js/app', f)).href;
await loadApp('js/app/37-negotiation.js', '_tmp_e2e_eng.mjs');
await loadApp('js/app/34-chat-core.js', '_tmp_e2e_chat.mjs');
await loadApp('js/app/38-negotiation-form.js', '_tmp_e2e_form.mjs', [['./38-nego-form-logic.js', logicURL('38-nego-form-logic.js')]]);
await loadApp('js/app/69-chat-groups.js', '_tmp_e2e_grp.mjs');
await loadApp('js/app/39-product-showcase.js', '_tmp_e2e_ps.mjs', [['./39-showcase-logic.js', logicURL('39-showcase-logic.js')]]);

/* ============================================================
 * SEND-CLEAR 2026-12-25: "maandishi yanapishana" regression gate.
 * Reproduces the owner's report — the message appears in the chat
 * stream while the words are STILL in the typing bar — against the
 * REAL js/app/34-chat-core.js with a mock Firestore that is slowed
 * down on purpose. Fails if the composer is emptied only after the
 * network write resolves.
 * Endesha: node tools/test_chat_send_clear.mjs
 * ============================================================ */
let pass = 0, fail = 0;
const ok = (n, c, extra) => {
  if (c) { pass++; console.log('  OK   ' + n); }
  else { fail++; console.log('  FAIL ' + n + (extra ? '  — ' + extra : '')); }
};
const inputEl = () => document.getElementById('chatInput');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// --- Fungua chat halisi kupitia startChat (kama mtumiaji anavyofanya) ---
window.skh.currentOpenProduct = { id: 'p_sendclear', title: 'Redmi Note 13', price: 380000, image: '', userId: 'seller_sc', collectionName: 'products', ownerName: 'Duka la Simu', userEmail: 'sc@t.co' };
await window.startChat();
await sleep(60);
const convId = window.skh.chatCore && window.skh.chatCore.convId;
ok('chat imefunguliwa (convId)', !!convId, String(convId));

// --- Slow network: kila write inachelewa 400ms ---
const origWrite = { setDoc: window.skh.setDoc, addDoc: window.skh.addDoc };
window.skh.setDoc = async function () { await sleep(400); return origWrite.setDoc.apply(null, arguments); };
window.skh.addDoc = async function () { await sleep(400); return origWrite.addDoc.apply(null, arguments); };

const MSG = 'Habari, hii ni jaribio la send-clear';
inputEl().value = MSG;

const sentPromise = window.sendMessage();      // HAITUMIWI await kwa makusudi
// (1) Synchronously — kabla write haijamalizika — typing bar LAZIMA iwe tupu.
const valueAtCommit = inputEl().value;
const bubbleYet = (document.querySelector('#chatStream, #chatMessages, .ch-stream') || {}).textContent || '';
ok('typing bar inafutwa MARA MOJA (kabla ya mtandao haujamaliza)', valueAtCommit === '', 'value="' + valueAtCommit + '"');

await sentPromise;
await sleep(80);
// (2) Baada ya kukamilika: bado tupu, ujumbe mmoja kwenye hifadhi, hakuna marudio.
const stored = [...store.entries()].filter(([p]) => p.startsWith('conversations/' + convId + '/messages/'));
ok('ujumbe mmoja tu umeandikwa', stored.length === 1, 'count=' + stored.length);
ok('typing bar inabaki tupu baada ya kutuma', inputEl().value === '', 'value="' + inputEl().value + '"');
ok('hakuna nakala inayobaki kwenye typing bar na stream kwa wakati mmoja',
  !(inputEl().value && (document.body.textContent || '').includes(MSG)), 'both places');

// --- Kushindwa kwa mtandao: maneno LAZIMA yarudi kwenye typing bar ---
const breakWrites = function () {
  const boom = async function () { const e = new Error('network down'); e.code = 'unavailable'; throw e; };
  window.skh.setDoc = boom; window.skh.addDoc = boom;
};
breakWrites();
await sleep(1100);                            // ruhusu rate-limit ya sekunde 1 ipite

const MSG2 = 'Ujumbe huu haukuenda';
inputEl().value = MSG2;
await window.sendMessage();
window.skh.setDoc = origWrite.setDoc; window.skh.addDoc = origWrite.addDoc;
ok('kushindwa: maneno yanarudishwa kwenye typing bar (hayapotei)', inputEl().value === MSG2, 'value="' + inputEl().value + '"');

// --- Mtumiaji akiwa ameshaanza kuandika kitu kingine, restore haifuti ---
breakWrites();
await sleep(1100);
inputEl().value = 'Ujumbe wa tatu';
const p3 = window.sendMessage();
inputEl().value = 'Ninaandika mwingine';       // mtumiaji anaendelea kuandika
await p3;
window.skh.setDoc = origWrite.setDoc; window.skh.addDoc = origWrite.addDoc;
ok('restore haifuti maandishi mapya ya mtumiaji', inputEl().value === 'Ninaandika mwingine', 'value="' + inputEl().value + '"');

console.log('\nSEND-CLEAR: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
