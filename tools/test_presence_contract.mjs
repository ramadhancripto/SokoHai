#!/usr/bin/env node
/* [PRESENCE 2026-12-25] tools/test_presence_contract.mjs
 *
 * Inapakia js/app/145-presence.js HALISI ndani ya jsdom, pamoja na `window.skh`
 * bandia (db/doc/setDoc/onSnapshot). Haina mock ya presence yenyewe — module
 * halisi ndiyo inaendesha; fake ni backend pekee, kama ilivyo kwenye test
 * nyingine za repo hii.
 *
 * Inathibitisha:
 *   1. online/offline inatokana na heartbeat + TTL (haibaki online milele).
 *   2. `away` (app background) haionyeshwi kama online.
 *   3. Kifaa kikiwa offline HAKUNA write ya "online" ya uongo.
 *   4. Privacy: shareLastSeen=false haionyeshi muda wa mwisho kuonekana.
 *   5. Subscribers hawapigi kelele (hakuna flashing) kwa snapshot ile ile.
 *   6. decorate() haiongezi vitone mara mbili.
 *   node tools/test_presence_contract.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const check = (n, ok, d = '') => {
  if (ok) { pass++; console.log('PASS  ' + n); }
  else { fail++; console.log('FAIL  ' + n + (d ? '  — ' + d : '')); }
};

const code = fs.readFileSync(path.join(ROOT, 'js/app/145-presence.js'), 'utf8');

function makeEnv({ online = true, uid = 'u1', withDb = true } = {}) {
  const dom = new JSDOM(`<!doctype html><html><body>
    <div id="chatModal">
      <div class="ch-head-id"><b id="chatWith">Muuzaji</b><small id="chatSub"></small></div>
      <div class="ch-contact" data-uid="u2"><div class="ch-cc-avatar"></div></div>
      <div class="ch-contact" data-uid="u2"><div class="ch-cc-avatar"></div></div>
    </div></body></html>`, { url: 'https://sokohai.test/', runScripts: 'outside-only', pretendToBeVisual: true });
  const win = dom.window;
  Object.defineProperty(win.navigator, 'onLine', { value: online, configurable: true });

  const writes = [];
  const snapCbs = new Map();
  const unsubs = [];
  win.skh = {
    currentUser: uid ? { uid } : null,
    db: withDb ? { fake: true } : null,
    // Real Firestore: doc(db, 'presence/u1') means the PATH 'presence/u1',
    // doc(db, 'presence', 'u1') means the same path. Model both correctly.
    doc: (db, col, id) => {
      const p = (id === undefined) ? String(col) : (String(col) + '/' + id);
      return { col: String(col), id: (id === undefined) ? String(col).split('/').pop() : id, path: p };
    },
    setDoc: (ref, payload) => { writes.push({ ref, payload }); return Promise.resolve(); },
    updateDoc: () => Promise.resolve(),
    onSnapshot: (ref, cb) => {
      snapCbs.set(ref.path, cb);
      const unsub = () => unsubs.push(ref.path);
      return unsub;
    }
  };
  win.requestAnimationFrame = (fn) => setTimeout(fn, 0);
  win.eval(code);
  return { dom, win, writes, snapCbs, unsubs };
}

/* ---------------------------------------------------- 1. TTL, not forever */
{
  const { win } = makeEnv();
  const P = win.skhPresence;
  const now = Date.now();
  const online = P.stateOf({ online: true, state: 'online', lastSeen: new Date(now).toISOString(), lastSeenMs: now });
  check('presence: heartbeat mpya => online', online.state === 'online', JSON.stringify(online));

  const stale = P.stateOf({ online: true, state: 'online', lastSeenMs: now - 10 * 60 * 1000 });
  check('presence: heartbeat ya dakika 10 iliyopita => offline (TTL, si "online milele")',
    stale.state === 'offline', JSON.stringify(stale));

  const away = P.stateOf({ online: true, state: 'away', lastSeenMs: now });
  check('presence: state=away haionyeshwi kama online', away.state === 'offline', JSON.stringify(away));

  const unknown = P.stateOf(null);
  check('presence: hakuna doc => unknown (hakuna kubuni)', unknown.state === 'unknown', JSON.stringify(unknown));

  const isoOnly = P.stateOf({ online: true, state: 'online', lastSeen: new Date(now - 5000).toISOString() });
  check('presence: doc ya zamani yenye lastSeen (ISO) pekee inahesabiwa', isoOnly.state === 'online' && isoOnly.lastSeenMs > 0,
    JSON.stringify(isoOnly));
}

/* --------------------------------------------------------------- 2. labels */
{
  const { win } = makeEnv();
  const P = win.skhPresence;
  const now = Date.now();
  check('label: online', P.label({ state: 'online' }) === 'Yupo mtandaoni', P.label({ state: 'online' }));
  const off = P.label({ state: 'offline', lastSeenMs: now - 3 * 60 * 1000, shareLastSeen: true });
  check('label: offline inaonyesha "Mwisho kuonekana"', /Mwisho kuonekana/.test(off), off);
  const priv = P.label({ state: 'offline', lastSeenMs: now - 3 * 60 * 1000, shareLastSeen: false });
  check('label: privacy shareLastSeen=false haitoi muda', priv === 'Hayupo mtandaoni', priv);
  check('label: unknown => tupu', P.label({ state: 'unknown' }) === '', P.label({ state: 'unknown' }));
}

/* --------------------------------------------- 3. device offline => no lie */
{
  const { win, writes } = makeEnv({ online: false });
  const P = win.skhPresence;
  const started = P.start();
  // start() sets deviceOffline from navigator.onLine, so no write may happen.
  check('device offline: start() haitoi "online" ya uongo', started === true && writes.length === 0,
    `writes=${writes.length}`);
  const diag = P.diagnostics();
  check('device offline: diagnostics inasema deviceOnline=false', diag.deviceOnline === false, JSON.stringify(diag));
}

/* --------------------------------------------- 4. heartbeat writes are real */
{
  const { win, writes } = makeEnv();
  const P = win.skhPresence;
  P.start();
  check('heartbeat: start() inaandika presence/{uid}', writes.length === 1 && writes[0].ref.path === 'presence/u1',
    JSON.stringify(writes.map(w => w.ref.path)));
  check('heartbeat: payload ni wa collection iliyofungwa', writes.length > 0
    && writes[0].payload.state === 'online'
    && writes[0].payload.online === true
    && typeof writes[0].payload.lastSeenMs === 'number'
    && typeof writes[0].payload.shareLastSeen === 'boolean',
    JSON.stringify(writes[0] && writes[0].payload));

  // Backgrounding the app must publish `away`, never `online`.
  Object.defineProperty(win.document, 'visibilityState', { value: 'hidden', configurable: true });
  win.document.dispatchEvent(new win.Event('visibilitychange'));
  await Promise.resolve();
  const last = writes[writes.length - 1];
  check('visibility hidden: inaandika `away` (si online)', last.payload.state === 'away' && last.payload.online === false,
    JSON.stringify(last.payload));
  P.stop();
}

/* -------------------------------------- 5. subscribers: no duplicate noise */
{
  const { win, snapCbs } = makeEnv();
  const P = win.skhPresence;
  let calls = 0;
  P.subscribe('u2', () => { calls++; });
  const cb = snapCbs.get('presence/u2');
  check('subscribe: listener imefungwa kwenye presence/u2', typeof cb === 'function');
  const now = Date.now();
  const doc = { online: true, state: 'online', lastSeenMs: now, shareLastSeen: true };
  cb({ exists: () => true, data: () => doc });
  const after1 = calls;
  cb({ exists: () => true, data: () => doc });
  cb({ exists: () => true, data: () => doc });
  check('subscribe: snapshot ile ile haipigi kelele (no flashing)', calls === after1 && after1 === 1,
    `calls=${calls} after1=${after1}`);
}

/* -------------------------------------------------------- 6. decorate once */
{
  const { win } = makeEnv();
  const P = win.skhPresence;
  P.decorate();
  P.decorate();
  const dots = win.document.querySelectorAll('.ch-cc-avatar .ch-presence-dot').length;
  check('decorate: kitone kimoja kwa avatar (idempotent)', dots === 2, `dots=${dots}`);
  P.watchConversation('u2', 'Muuzaji');
  check('header: chombo cha presence kimewekwa ndani ya .ch-head-id',
    !!win.document.querySelector('#chatModal .ch-head-id .ch-presence'));
}

/* ------------------------------------------- 7. no DB => graceful, no crash */
{
  const { win } = makeEnv({ withDb: false });
  const P = win.skhPresence;
  const started = P.start();
  check('hakuna DB: start() inarudi false bila crash', started === false, String(started));
  check('hakuna DB: diagnostics inaonyesha hali halisi', P.diagnostics().started === false);
}

console.log(`\nPRESENCE CONTRACT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
