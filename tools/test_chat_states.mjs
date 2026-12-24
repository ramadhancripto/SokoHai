#!/usr/bin/env node
/* [CHAT UI 2026-12-24] tools/test_chat_states.mjs
 *
 * Runs the REAL state-panel code from js/app/34-chat-core.js and the REAL inbox
 * loading code from js/app/93-chat-inbox-repair.js inside jsdom, and asserts the
 * observable behaviour:
 *
 *   * loading state shows a spinner + localised label
 *   * ready/empty state removes it
 *   * it never appears on top of messages already on screen
 *   * it never wipes the conversation
 *   * the inbox uses the same renderer
 *   * the open-failure panel exposes a retry button bound to a real handler
 *
 * The functions are extracted from the shipped source (not re-typed here), so a
 * regression in the real file fails this test.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const check = (n, ok, d = '') => {
  if (ok) { pass++; console.log('PASS  ' + n); }
  else { fail++; console.log('FAIL  ' + n + (d ? '  — ' + d : '')); }
};

const core = fs.readFileSync(path.join(ROOT, 'js/app/34-chat-core.js'), 'utf8');
const inbox = fs.readFileSync(path.join(ROOT, 'js/app/93-chat-inbox-repair.js'), 'utf8');

/* --- extract the real function bodies ----------------------------------- */
function extract(src, startMarker, endMarker) {
  const i = src.indexOf(startMarker);
  if (i < 0) return null;
  const j = src.indexOf(endMarker, i);
  if (j < 0) return null;
  return src.slice(i, j + endMarker.length);
}

const loadingFn = extract(core, 'window.skhChatRenderLoading = function (host, opts) {', '\n    };');
const stateFn = extract(core, 'function renderChatStatePanel(state) {', '\n    }');

check('source: the shared loading renderer exists in the shipped code', !!loadingFn);
check('source: the conversation state panel function exists in the shipped code', !!stateFn);
if (!loadingFn || !stateFn) {
  console.log('\nCHAT STATES: 2 passed, 2 failed (cannot continue)');
  process.exit(1);
}

/* --- jsdom harness ------------------------------------------------------ */
const dom = new JSDOM(`<!doctype html><html><body>
  <div id="chatModal" data-state="idle">
    <div id="chatMessages"></div>
    <div id="chatComposer"><textarea id="chatInput"></textarea></div>
  </div>
  <div id="chatListModal"><div id="inboxList"></div></div>
</body></html>`, { runScripts: 'outside-only', pretendToBeVisual: true });

const { window } = dom;
const document = window.document;
const host = document.getElementById('chatMessages');

// Minimal stubs the real code expects.
const T = (k, fallback) => fallback;
const skh = { chatCore: {} };
const CHAT_STATES = { IDLE: 'IDLE', CONNECTING: 'CONNECTING', RETRYING: 'RETRYING', READY: 'READY', EMPTY: 'EMPTY', ERROR: 'ERROR' };

// Evaluate the real functions in the window context.
const ctx = new window.Function('T', 'skh', 'CHAT_STATES', 'document', 'window',
  loadingFn + '\n' + stateFn + '\nreturn { renderLoading: window.skhChatRenderLoading, renderPanel: renderChatStatePanel };');
const api = ctx(T, skh, CHAT_STATES, document, window);

/* --- 1. loading shows a spinner and a label ---------------------------- */
api.renderPanel(CHAT_STATES.CONNECTING);
const panel = host.querySelector('.ch-state-panel--loading');
check('loading: a state panel appears', !!panel);
check('loading: it has a spinner', !!(panel && panel.querySelector('.ch-state-spin')));
check('loading: it has a readable label', !!(panel && /Inapakia mazungumzo/.test(panel.textContent)));
check('loading: it is announced politely to screen readers',
  panel && panel.getAttribute('role') === 'status' && panel.getAttribute('aria-live') === 'polite');

/* --- 2. ready removes it ----------------------------------------------- */
api.renderPanel(CHAT_STATES.READY);
check('loading: the panel disappears when the conversation is ready',
  !host.querySelector('.ch-state-panel--loading'));

/* --- 3. it never covers messages already on screen --------------------- */
host.innerHTML = '<div class="ch-msg" data-mine="0">Hodi</div>';
api.renderPanel(CHAT_STATES.CONNECTING);
check('loading: it is suppressed when messages are already visible',
  !host.querySelector('.ch-state-panel--loading'));
check('loading: existing messages are untouched', host.querySelectorAll('.ch-msg').length === 1);

/* --- 4. it never wipes the conversation -------------------------------- */
host.textContent = '';
api.renderLoading(host, { label: 'Inapakia...' });
api.renderLoading(host, { label: 'Inapakia...' });
check('loading: calling it twice does not duplicate the panel',
  host.querySelectorAll('.ch-state-panel--loading').length === 1);

/* --- 5. the inbox uses the same renderer ------------------------------- */
const inboxList = document.getElementById('inboxList');
inboxList.innerHTML = '<div>old row</div>';
api.renderLoading(inboxList, { label: 'Inapakia mazungumzo...' });
check('inbox: the shared renderer works on the inbox list',
  !!inboxList.querySelector('.ch-state-panel--loading'));
check('inbox: the renderer is additive and leaves the caller to clear rows',
  inboxList.textContent.indexOf('old row') >= 0);

/* --- 6. the failure panel keeps a real retry handler ------------------- */
check('source: the open-failure panel carries the framed class and a retry handler',
  /class="ch-state-panel ch-state-panel--error"/.test(core) &&
  /onclick="window\.skhChatRetryOpen\(\)"/.test(core) &&
  /window\.skhChatRetryOpen = function/.test(core));

/* --- 7. the inbox no longer duplicates the loading markup -------------- */
// The old inbox built a spinner as raw inline HTML with a hard-coded label.
// It must now delegate to the shared renderer, and any fallback must be text
// only (textContent), never an HTML string that could carry data.
const inboxNoComments = inbox.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
check('source: the inbox no longer builds the spinner as inline HTML',
  !/skhSpin 0\.8s linear infinite/.test(inboxNoComments));
check('source: the inbox delegates to the shared loading renderer',
  /window\.skhChatRenderLoading\(list/.test(inboxNoComments));
check('source: the inbox fallback writes text only, never innerHTML',
  /spin\.textContent = label93/.test(inboxNoComments) &&
  !/spin\.innerHTML/.test(inboxNoComments));
const coreNoComments = core.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
check('source: the conversation no longer builds a spinner as inline HTML either',
  !/skhSpin 0\.8s linear infinite/.test(coreNoComments));

console.log(`\nCHAT STATES: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
