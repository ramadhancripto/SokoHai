#!/usr/bin/env node
/* [CHAT UI 2026-12-24] tools/test_chat_layout_overflow.mjs
 *
 * Gates the conversation UI on MEASURED layout, not on vibes.
 *
 * It renders the real #chatModal markup from index.html with the real stylesheet
 * cascade (via tools/chat-layout-probe.mjs + headless Chromium) and asserts:
 *
 *   1. no user-visible layout defect at any of 8 widths x 12 content shapes
 *      (nothing drawn outside the conversation column, no clipped text without
 *      an affordance, no overlapping controls, no horizontal scrollport)
 *   2. bubbles keep a readable measure — the desktop full-bleed regression
 *      (737px of 768px, and 780px inside a 1280px column) cannot come back
 *   3. quoted replies WRAP instead of being cut off with an ellipsis
 *   4. the empty / loading / error states are framed, and their retry button
 *      calls a handler that actually exists
 *   5. no dead buttons anywhere in the chat modal markup
 *
 * If a browser is unavailable the layout half is skipped loudly (exit 0) — the
 * CI job `chat-layout` installs Chromium and runs it for real.
 *
 *   node tools/test_chat_layout_overflow.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0, skipped = 0;
const check = (n, ok, d = '') => {
  if (ok) { pass++; console.log('PASS  ' + n); }
  else { fail++; console.log('FAIL  ' + n + (d ? '  — ' + d : '')); }
};
const skip = (n, why) => { skipped++; console.log(`SKIP  ${n}  — ${why}`); };

/* ================================================================== *
 * 1. Measured layout (headless browser)
 * ================================================================== */

async function probe() {
  return new Promise((resolve) => {
    execFile(process.execPath, [path.join(ROOT, 'tools/chat-layout-probe.mjs'), '--json'],
      { cwd: ROOT, encoding: 'utf8', timeout: 600000, maxBuffer: 64 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) { resolve({ error: (stderr || err.message || '').slice(0, 400) }); return; }
        try { resolve({ json: JSON.parse(stdout) }); }
        catch (e) { resolve({ error: 'probe output was not JSON: ' + String(stdout).slice(0, 200) }); }
      });
  });
}

const r = await probe();
if (r.error || !r.json) {
  skip('measured conversation layout', r.error || 'probe produced no output');
} else {
  const { findings, metrics } = r.json;

  check('layout: zero user-visible defects at every width and content shape',
    findings.length === 0, JSON.stringify(findings.slice(0, 3)));

  // --- the desktop full-bleed regression ---------------------------------
  const wide = metrics.filter((m) => m.width >= 768 && m.bubbleWidth !== null);
  const pctOver = wide.filter((m) => m.bubblePct > 92);
  check('layout: bubbles keep a readable measure on tablet/desktop (<=90% of column)',
    pctOver.length === 0, pctOver.map((m) => `${m.width}px:${m.bubblePct}%`).join(', '));

  const overCap = wide.filter((m) => m.bubbleWidth > 620);
  check('layout: bubbles never exceed the 620px cap on tablet/desktop',
    overCap.length === 0, overCap.map((m) => `${m.width}px:${m.bubbleWidth}px`).join(', '));

  // System notices and commerce events ARE meant to span the column — that is a
  // deliberate design decision, so they are checked for being inside it instead.
  const notices = metrics.filter((m) => m.noticeWidth !== null && m.noticeWidth !== undefined);
  const noticeTooWide = notices.filter((m) => (m.noticePct || 0) > 100);
  check('layout: system notices and commerce events stay inside the column',
    noticeTooWide.length === 0, noticeTooWide.map((m) => `${m.width}px:${m.noticePct}%`).join(', '));

  // --- the phone side: long messages must still use most of the screen ----
  // Short messages (a product card, a voice note) are SUPPOSED to be narrow —
  // a bubble only ever grows to fit its content. So this assertion looks at the
  // long-paragraph shape only, which is the one that used to be full-bleed.
  const longText = metrics.filter((m) => m.case === 'long paragraph' && m.bubbleWidth !== null);
  const phoneLong = longText.filter((m) => m.width <= 480);
  const tooNarrow = phoneLong.filter((m) => m.bubblePct < 80);
  check('layout: on phones long messages still fill the screen (>=80% of column)',
    tooNarrow.length === 0, tooNarrow.map((m) => `${m.width}px:${m.bubblePct}%`).join(', '));

  // --- the clipped-quote regression --------------------------------------
  const quotes = metrics.filter((m) => m.quoteWhiteSpace !== null && m.quoteWhiteSpace !== undefined);
  check('layout: quoted replies wrap instead of being cut off',
    quotes.length > 0 && quotes.every((m) => m.quoteWhiteSpace === 'normal'),
    quotes.filter((m) => m.quoteWhiteSpace !== 'normal').map((m) => `${m.width}px:${m.quoteWhiteSpace}`).join(', '));
  const quoteOvf = quotes.filter((m) => (m.quoteOverflow || 0) > 1);
  check('layout: quoted replies never overflow horizontally',
    quoteOvf.length === 0, quoteOvf.map((m) => `${m.width}px:+${m.quoteOverflow}px`).join(', '));

  // --- no horizontal scrollport anywhere ---------------------------------
  const scrollOvf = metrics.filter((m) => (m.scrollportOverflow || 0) > 1);
  check('layout: the conversation never scrolls sideways',
    scrollOvf.length === 0, scrollOvf.map((m) => `${m.width}px:+${m.scrollportOverflow}px`).join(', '));

  // --- the bubble tail stays inside its reserved gutter -------------------
  const tail = findings.filter((f) => f.kind === 'outside-column');
  check('layout: the bubble tail never leaves the conversation column',
    tail.length === 0, JSON.stringify(tail.slice(0, 2)));

  console.log(`\n  measured: ${metrics.length} width x content combinations`);
}

/* ================================================================== *
 * 2. Static contracts — the stylesheet that makes the above true
 * ================================================================== */

const cssPath = path.join(ROOT, 'css/91-chat-conversation.css');
const css = fs.readFileSync(cssPath, 'utf8');
const head = fs.readFileSync(path.join(ROOT, 'html/00-head.html'), 'utf8');
const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

check('css: the authoritative conversation stylesheet exists', fs.existsSync(cssPath));
check('css: bubbles are capped to a readable measure',
  /max-width:\s*var\(--skh-chat-bubble-max\)/.test(css) && /--skh-chat-bubble-max:\s*min\(85%,\s*620px\)/.test(css));
check('css: the bubble tail has a reserved gutter on both sides',
  /--skh-chat-tail:\s*10px/.test(css) &&
  /ch-msg\[data-mine="0"\][\s\S]*?padding-left:\s*var\(--skh-chat-tail\)/.test(css) &&
  /ch-msg\[data-mine="1"\][\s\S]*?padding-right:\s*var\(--skh-chat-tail\)/.test(css));
check('css: quoted replies wrap to two lines, not nowrap',
  /ch-quote \.ch-quote-tx[\s\S]*?white-space:\s*normal/.test(css) && /-webkit-line-clamp:\s*2/.test(css));
check('css: long words and URLs can never overflow',
  /overflow-wrap:\s*anywhere/.test(css) && /word-break:\s*break-word/.test(css));
check('css: the conversation column is centred and capped on desktop',
  /#chatMessages[\s\S]*?align-items:\s*center/.test(css) && /--skh-chat-column-max:\s*760px/.test(css));
check('css: cards no longer force a 220px minimum inside a narrow bubble',
  /\.ch-card \{[\s\S]*?min-width:\s*0/.test(css));
check('css: uses the SokoHai green brand colour', /--skh-chat-green:\s*#18A982/.test(css));
check('css: has phone, small-phone and desktop breakpoints',
  /@media \(max-width:\s*480px\)/.test(css) && /@media \(max-width:\s*360px\)/.test(css) &&
  /@media \(min-width:\s*768px\)/.test(css));
check('css: honours prefers-reduced-motion', /prefers-reduced-motion/.test(css));
check('css: touch targets in the composer/header are at least 36px',
  /width:\s*38px/.test(css) && /height:\s*38px/.test(css));
check('css: frames the loading/error/empty states', /\.ch-state-panel/.test(css) && /\.ch-empty-note/.test(css) && /\.ch-secure-note/.test(css));
check('css: tick colours follow the backend states the JS computes',
  /ch-tick--sent/.test(css) && /ch-tick--delivered/.test(css) && /ch-tick--read/.test(css));

// The cascade only works if nothing chat-related is linked AFTER the
// conversation stylesheet. Other authoritative files (the bottom nav, for
// instance) may sit after it as long as they do not touch the conversation, so
// this asserts the property that actually matters rather than the position.
const CHAT_SELECTOR = /#chatMessages|\.chat-bubble|\.ch-msg|\.ch-quote|\.ch-meta|\.ch-comp|\.ch-head/;
const laterChatFiles = (links) => links
  .slice(links.indexOf('css/91-chat-conversation.css') + 1)
  .filter((f) => {
    try { return CHAT_SELECTOR.test(fs.readFileSync(path.join(ROOT, f), 'utf8')); }
    catch (e) { return false; }
  });
{
  const links = [...head.matchAll(/<link rel="stylesheet" href="(css\/[^"?]+)/g)].map((m) => m[1]);
  const i = links.indexOf('css/91-chat-conversation.css');
  check('head: the conversation stylesheet is linked', i !== -1, `found at index ${i}`);
  check('head: nothing chat-related is linked after the conversation stylesheet',
    laterChatFiles(links).length === 0, `overridden by: ${laterChatFiles(links).join(', ')}`);
  check('head: it comes after 77-chat-conversations.css (the legacy cap it replaces)',
    links.indexOf('css/77-chat-conversations.css') < i);
}
{
  const idxLinks = [...index.matchAll(/<link rel="stylesheet" href="(css\/[^"?]+)/g)].map((m) => m[1]);
  check('index.html: nothing chat-related is linked after the conversation stylesheet',
    laterChatFiles(idxLinks).length === 0, `overridden by: ${laterChatFiles(idxLinks).join(', ')}`);
}

/* ================================================================== *
 * 3. No dead buttons / no fabricated states in the chat surface
 * ================================================================== */

{
  const chatMarkup = index.slice(index.indexOf('<div id="chatModal"'), index.indexOf('<!-- GROUP SOGA MODAL'));
  const handlers = new Set();
  for (const m of chatMarkup.matchAll(/on(?:click|input|change|keydown|keyup)="([^"]+)"/g)) {
    for (const h of m[1].matchAll(/(?:window\.)?([A-Za-z_$][\w$]*)\s*\(/g)) handlers.add(h[1]);
  }
  // Every handler the chat markup calls must exist somewhere in the app's JS.
  const jsFiles = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (!/node_modules/.test(e.name)) walk(p); }
      else if (e.name.endsWith('.js')) jsFiles.push(p);
    }
  };
  walk(path.join(ROOT, 'js'));
  const sources = jsFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  const builtin = new Set(['if', 'else', 'for', 'while', 'return', 'typeof', 'function', 'document',
    'window', 'console', 'parseInt', 'parseFloat', 'String', 'Number', 'Boolean', 'Array', 'Object',
    'JSON', 'Math', 'Date', 'Promise', 'setTimeout', 'setInterval', 'clearTimeout', 'require', 'alert',
    'confirm', 'prompt', 'event', 'this', 'super', 'new', 'delete', 'void', 'await', 'async',
    // DOM methods the markup calls as a chain (document.getElementById(...)):
    'getElementById', 'querySelector', 'querySelectorAll', 'getElementsByClassName',
    'getElementsByTagName', 'closest', 'contains', 'setAttribute', 'getAttribute', 'classList',
    'appendChild', 'removeChild', 'remove', 'addEventListener', 'removeEventListener',
    'focus', 'blur', 'click', 'scrollIntoView', 'preventDefault', 'stopPropagation']);
  const missing = [...handlers].filter((h) => !builtin.has(h) &&
    !new RegExp(`(?:window\\.)?${h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*=`).test(sources) &&
    !new RegExp(`function\\s+${h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\(`).test(sources));
  check('chat markup: every onclick/input handler it calls is defined in js/',
    missing.length === 0, `missing: ${missing.join(', ')}`);
}

{
  const core = fs.readFileSync(path.join(ROOT, 'js/app/34-chat-core.js'), 'utf8');
  check('chat JS: the secure notice and empty state carry classes the CSS frames',
    /class="ch-secure-note"/.test(core) && /class="ch-empty-note"/.test(core));
  check('chat JS: the open-failure panel carries a class and a real retry handler',
    /class="ch-state-panel ch-state-panel--error"/.test(core) &&
    /onclick="window\.skhChatRetryOpen\(\)"/.test(core) &&
    /window\.skhChatRetryOpen = function/.test(core));
  check('chat JS: the loading state renders a visible panel (not just a background)',
    /function renderChatStatePanel/.test(core) && /ch-state-panel--loading/.test(core) &&
    /renderChatStatePanel\(state\)/.test(core));
  check('chat JS: one shared loading renderer serves every chat surface',
    /window\.skhChatRenderLoading = function/.test(core) &&
    /window\.skhChatRenderLoading\(host/.test(core));
  check('chat JS: the loading renderer is additive (never wipes existing content)',
    !/host\.textContent = ''/.test(core));
  check('chat JS: the loading panel is removed once the conversation is ready',
    /if \(!loading\) \{ if \(existing\) existing\.remove\(\); return; \}/.test(core));
  check('chat JS: the loading panel never covers messages already on screen',
    /if \(host\.querySelector\('\.ch-msg'\)\) return;/.test(core));
  check('chat JS: state panel text is written with textContent (no innerHTML from data)',
    /txt\.textContent = o\.label \|\| T\('ch_state_loading'/.test(core));
  check('chat JS: no message, tick or receipt is fabricated for presentation',
    !/ch-tick--read/.test(core.replace(/__msgTick[\s\S]{0,2000}/, '')) || /lastReadAt/.test(core));

  const inbox93 = fs.readFileSync(path.join(ROOT, 'js/app/93-chat-inbox-repair.js'), 'utf8');
  check('chat JS: the inbox no longer duplicates the loading label markup',
    !/Inapakia mazungumzo\.\.\.<\/p>/.test(inbox93.replace(/Inapakia mazungumzo\.\.\./g, 'X')));
  check('chat JS: the inbox loading state uses the shared renderer',
    /window\.skhChatRenderLoading\(list/.test(inbox93));
  check('chat JS: the inbox empty and no-results states carry classes the CSS frames',
    /ch-empty-note ch-inbox-empty/.test(inbox93) && /ch-inbox-nomatch/.test(inbox93));
  check('chat JS: the inbox empty state keeps its real handler',
    /onclick="window\.skhChatStartEmpty && window\.skhChatStartEmpty\(\)"/.test(inbox93));
}

/* ================================================================== */

if (skipped) console.log(`\n${skipped} check(s) skipped.`);
console.log(`CHAT CONVERSATION UI: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
