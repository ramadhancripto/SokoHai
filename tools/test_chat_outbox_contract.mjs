#!/usr/bin/env node
/* [CHAT OUTBOX 2026-12-25] tools/test_chat_outbox_contract.mjs
 *
 * Inapakia js/app/146-chat-outbox.js HALISI ndani ya jsdom, na `skhChatSendMessage`
 * bandia inayohesabu simu (backend pekee ni fake; queue yenyewe ni halisi).
 *
 * Inathibitisha:
 *   1. ID thabiti kwa kila ujumbe.
 *   2. Makosa ya mtandao yanahifadhiwa; makosa ya mantiki (blocked/invalid) hayo.
 *   3. Ujumbe unaendelea kuwepo baada ya "reload" (localStorage).
 *   4. Flush inatumia ID ILE ILE (`docId`) — retry haiwezi kuzaa nakala.
 *   5. `duplicate` inaondoa kwenye queue (write ilikuwa imeshafanikiwa).
 *   6. `rate_limited` inasitisha flush na kuacha ujumbe kwa jaribio la baadaye.
 *   7. Kifaa kikiwa offline, flush inarudi `device_offline` bila kutuma.
 *   node tools/test_chat_outbox_contract.mjs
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

const code = fs.readFileSync(path.join(ROOT, 'js/app/146-chat-outbox.js'), 'utf8');
const LS_KEY = 'skh_chat_outbox_v1';

function makeEnv({ online = true, existing = null, respond = () => ({ ok: true }) } = {}) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>',
    { url: 'https://sokohai.test/', runScripts: 'outside-only', pretendToBeVisual: true });
  const win = dom.window;
  Object.defineProperty(win.navigator, 'onLine', { value: online, configurable: true });
  if (existing) win.localStorage.setItem(LS_KEY, JSON.stringify(existing));
  const calls = [];
  win.skh = { currentUser: { uid: 'u1' } };
  win.skhChatSendMessage = (text, opts) => { calls.push({ text, opts }); return Promise.resolve(respond(text, opts, calls.length)); };
  win.eval(code);
  return { dom, win, calls };
}

/* ------------------------------------------------------------- 1. stable id */
{
  const { win } = makeEnv();
  const a = win.skhChatOutbox.stableId();
  const b = win.skhChatOutbox.stableId();
  check('ID thabiti: umbo ni m_<uid>_<time>_<rand>', /^m_u1_[a-z0-9]+_[a-z0-9]+$/.test(a), a);
  check('ID thabiti: kila ujumbe unapata ID yake', a !== b, `${a} vs ${b}`);
  win.close();
}

/* --------------------------------------------------- 2. queueability rules */
{
  const { win } = makeEnv();
  const O = win.skhChatOutbox;
  check('shouldQueue: write_failed => hifadhi', O.shouldQueue({ ok: false, error: 'write_failed' }) === true);
  check('shouldQueue: exception => hifadhi', O.shouldQueue({ ok: false, error: 'exception' }) === true);
  check('shouldQueue: CONVERSATION_NOT_READY => hifadhi', O.shouldQueue({ ok: false, error: 'not_ready', code: 'CONVERSATION_NOT_READY' }) === true);
  check('shouldQueue: blocked => HAIfadhiwi', O.shouldQueue({ ok: false, error: 'blocked' }) === false);
  check('shouldQueue: invalid_payload => HAIfadhiwi', O.shouldQueue({ ok: false, error: 'invalid_payload' }) === false);
  check('shouldQueue: PERMISSION_DENIED => HAIfadhiwi', O.shouldQueue({ ok: false, error: 'write_failed', code: 'PERMISSION_DENIED' }) === false);
  check('shouldQueue: ok => HAIfadhiwi', O.shouldQueue({ ok: true }) === false);
  win.close();
}

/* --------------------------------------- 3. persistence across a "reload" */
{
  const { win } = makeEnv();
  win.skhChatOutbox.enqueue({ id: 'm_u1_abc', convId: 'c1', partnerUid: 'u2', text: 'habari', error: 'write_failed' });
  const raw = win.localStorage.getItem(LS_KEY);
  check('enqueue: imeandikwa kwenye localStorage', !!raw && raw.indexOf('m_u1_abc') >= 0, String(raw));
  win.close();

  // "Reload": a fresh environment that already has the stored queue.
  const env2 = makeEnv({ existing: JSON.parse(raw) });
  check('reload: queue inaendelea kuwepo', env2.win.skhChatOutbox.count() === 1, String(env2.win.skhChatOutbox.count()));
  check('reload: maudhui bado ni sahihi', env2.win.skhChatOutbox.list()[0].text === 'habari');
  env2.win.close();
}

/* -------------------------------- 4. flush uses the SAME id (no duplicates) */
{
  const { win, calls } = makeEnv();
  win.skhChatOutbox.enqueue({ id: 'm_u1_fixed', convId: 'c1', partnerUid: 'u2', text: 'ujumbe' });
  const res = await win.skhChatOutbox.flush();
  check('flush: ujumbe umetumwa', calls.length === 1 && res.flushed === 1, JSON.stringify(res));
  check('flush: docId ni ID ile ile ya queue (idempotent)', calls[0].opts.docId === 'm_u1_fixed', JSON.stringify(calls[0].opts));
  check('flush: conversationId/partnerUid zimehifadhiwa', calls[0].opts.conversationId === 'c1' && calls[0].opts.partnerUid === 'u2');
  check('flush: queue imefutwa baada ya mafanikio', win.skhChatOutbox.count() === 0, String(win.skhChatOutbox.count()));
  win.close();
}

/* ------------------------------------ 5. duplicate => written already, drop */
{
  const { win } = makeEnv({ respond: () => ({ ok: false, error: 'duplicate' }) });
  win.skhChatOutbox.enqueue({ id: 'm_u1_dup', convId: 'c1', partnerUid: 'u2', text: 'x' });
  await win.skhChatOutbox.flush();
  check('duplicate: ujumbe unaondolewa (write ilikuwa imeshafika)', win.skhChatOutbox.count() === 0,
    String(win.skhChatOutbox.count()));
  win.close();
}

/* ------------------------------------------- 6. rate_limited stops flushing */
{
  const { win, calls } = makeEnv({ respond: () => ({ ok: false, error: 'rate_limited' }) });
  win.skhChatOutbox.enqueue({ id: 'm_u1_r1', convId: 'c1', partnerUid: 'u2', text: 'a' });
  win.skhChatOutbox.enqueue({ id: 'm_u1_r2', convId: 'c1', partnerUid: 'u2', text: 'b' });
  const res = await win.skhChatOutbox.flush();
  check('rate_limited: flush inasita mara moja', calls.length === 1 && res.stopped === 'rate_limited', JSON.stringify(res));
  check('rate_limited: ujumbe unabaki kwa jaribio la baadaye', win.skhChatOutbox.count() === 2,
    String(win.skhChatOutbox.count()));
  win.close();
}

/* --------------------------------------------------- 7. device offline skip */
{
  const { win, calls } = makeEnv({ online: false });
  win.skhChatOutbox.enqueue({ id: 'm_u1_off', convId: 'c1', partnerUid: 'u2', text: 'later' });
  const res = await win.skhChatOutbox.flush();
  check('device offline: hakuna kutuma', calls.length === 0 && res.skipped === 'device_offline', JSON.stringify(res));
  check('device offline: ujumbe unabaki kwenye queue', win.skhChatOutbox.count() === 1);
  win.close();
}

/* ------------------------------------------------- 8. expired + cap safety */
{
  const old = { id: 'm_u1_old', convId: 'c1', partnerUid: 'u2', text: 'x', at: Date.now() - 25 * 60 * 60 * 1000 };
  const fresh = { id: 'm_u1_new', convId: 'c1', partnerUid: 'u2', text: 'y', at: Date.now() };
  const { win } = makeEnv({ existing: [old, fresh] });
  check('expiry: ujumbe wa zaidi ya saa 24 unaondolewa', win.skhChatOutbox.count() === 1 && win.skhChatOutbox.list()[0].id === 'm_u1_new',
    JSON.stringify(win.skhChatOutbox.list().map(e => e.id)));
  win.close();
}

/* ------------------------------------------ 9. failed attempts are recorded */
{
  const { win } = makeEnv({ respond: () => ({ ok: false, error: 'write_failed', code: 'WRITE_FAILED' }) });
  win.skhChatOutbox.enqueue({ id: 'm_u1_f', convId: 'c1', partnerUid: 'u2', text: 'z' });
  await win.skhChatOutbox.flush();
  const e = win.skhChatOutbox.list()[0];
  check('attempts: jaribio limehesabiwa na sababu imehifadhiwa', e.attempts === 1 && e.lastError === 'WRITE_FAILED',
    JSON.stringify(e));
  win.close();
}

console.log(`\nOUTBOX CONTRACT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
