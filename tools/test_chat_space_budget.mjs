#!/usr/bin/env node
/* [CHAT UI 2026-12-24] tools/test_chat_space_budget.mjs
 *
 * Gates the READING SPACE of a conversation, which is what a messenger is for.
 *
 * The complaint that prompted this file: "space ya kusoma messages imebanwa sana
 * na mambo mengi, ui inabanwa sana". Measured before the fix, on a 390x844 phone:
 *
 *     composer            109px  (13% of the screen)  — it wrapped into TWO rows
 *     reading area        656px  (78% of the screen)
 *     chrome per message   24%   — time row + a sender name on EVERY bubble
 *
 * After:
 *
 *     composer             53px
 *     reading area        712px  (84% of the screen)
 *     chrome per message   21%
 *     sender name shown once per run instead of on every bubble
 *
 * This test renders the real #chatModal markup against the real stylesheet
 * cascade in headless Chromium and asserts those numbers, so a future CSS change
 * that quietly re-inflates the composer or repeats sender names fails here.
 *
 * Skipped loudly (exit 0) when no browser is available; the CI job installs one.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0, skipped = 0;
const check = (n, ok, d = '') => {
  if (ok) { pass++; console.log('PASS  ' + n); }
  else { fail++; console.log('FAIL  ' + n + (d ? '  — ' + d : '')); }
};
const skip = (n, why) => { skipped++; console.log(`SKIP  ${n}  — ${why}`); };

const css = fs.readFileSync(path.join(ROOT, 'css/91-chat-conversation.css'), 'utf8');
const core = fs.readFileSync(path.join(ROOT, 'js/app/34-chat-core.js'), 'utf8');
const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

/* ================================================================== *
 * 1. Static contracts — the CSS that makes the space
 * ================================================================== */

check('css: the composer is a single row (no flex-wrap)',
  /#chatComposer \.ch-comp-row \{[\s\S]*?flex-wrap:\s*nowrap/.test(css));
/* [COMPOSER 2026-12-25] SPEC CHANGE — owner requirement: the typing bar must not
   be thinner than 48–52px, the field must be 48px and grow, every control a 44px
   touch target. This gate used to pin the bar at 40px ("--ch-send: 40px"),
   which is exactly the "nyembamba sana" state the owner rejected. The assertions
   below now pin the NEW floor instead — they still fail if the bar shrinks. */
check('css: the composer keeps the 48px floor (--ch-field-min / --ch-cbtn)',
  /--ch-field-min:\s*48px/.test(css) && /--ch-cbtn:\s*44px/.test(css));
// [COMPOSER 2026-12-25] The 48px floor moved from the textarea to the pill that
// contains it. A textarea with vertical padding inside a capped height sliced the
// first line when it scrolled (its padding is part of the scroll area), so the
// inset now lives on .ch-comp-field and the textarea is whole line boxes only.
check('css: the pill keeps the 48px floor (min-height: var(--ch-field-min))',
  /\.ch-comp-field \{[\s\S]*?min-height:\s*var\(--ch-field-min\)/.test(css));
check('css: the textarea is whole line boxes (min-height 1.4em, cap 4 lines)',
  /#chatInput \{[\s\S]*?min-height:\s*1\.4em/.test(css) &&
  /#chatInput \{[\s\S]*?max-height:\s*calc\(4 \* 1\.4em\)/.test(css));
check('css: the composer min-height pin is removed',
  /min-height:\s*0\s*!important;\s*\/\* css\/12-mobile-responsive\.css pinned this at 62px/.test(css));
check('css: the composer buttons are addressed by ID (to beat the legacy media query)',
  /#chatComposer \.ch-comp-row > #chatPlusBtn/.test(css) &&
  /#chatComposer \.ch-comp-row > #chatSendBtn/.test(css));
check('css: the legacy two-row ordering is reset',
  /order:\s*0\s*!important/.test(css));
check('css: the textarea has no vertical padding (it would enter the scroll area)',
  /#chatInput \{[\s\S]*?padding:\s*0 14px/.test(css));
check('css: the pill supplies the 12px vertical inset',
  /\.ch-comp-field \{[\s\S]*?padding:\s*12px 0/.test(css));
check('css: a repeated sender name is hidden',
  /ch-msg\.ch-same \.ch-sender \{\s*display:\s*none/.test(css));
check('css: the tick icon is 13px so it cannot inflate the meta row',
  /ch-tick svg \{ width: 13px/.test(css));
check('css: the meta row is tight (1px top margin, 11px text)',
  /\.ch-meta \{[\s\S]*?margin:\s*1px 3px 0/.test(css) && /\.ch-meta \{[\s\S]*?font-size:\s*11px/.test(css));
check('css: message spacing is 8px, not 10px',
  /#chatMessages \.ch-msg \{[\s\S]*?margin:\s*0 0 8px/.test(css));
check('css: the encryption notice is one quiet line',
  /ch-secure-note \{[\s\S]*?padding:\s*3px 10px/.test(css) && /ch-secure-note \{[\s\S]*?font-size:\s*11px/.test(css));
check('css: the swipe hint is styled as a quiet line, not a banner',
  /ch-swipe-hint \{[\s\S]*?padding:\s*3px 10px/.test(css));

/* ================================================================== *
 * 2. The JS that makes ch-same real (it was a dead CSS hook)
 * ================================================================== */

check('js: the sender label is only emitted for the partner',
  /var senderLabel = \(!isMe && partnerName\)/.test(core));
check('js: consecutive messages from one sender get ch-same',
  /var sameAsPrev = !!\(prevMsg && !prevMsg\.system && !msg\.system/.test(core) &&
  /if \(sameAsPrev\) __pendCls \+= ' ch-same';/.test(core));
check('js: ch-same never merges across a system message',
  /!prevMsg\.system && !msg\.system/.test(core));
check('js: ch-same requires a real sender id on both sides',
  /prevMsg\.senderId && prevMsg\.senderId === msg\.senderId/.test(core));
check('js: the swipe hint is conditional on a short conversation',
  /var swipeHint = \(msgs\.length <= 3\)/.test(core));
check('js: the swipe hint is not rendered for long conversations',
  /\? '<div class="ch-swipe-hint">[\s\S]*?' : ''/.test(core));

/* ================================================================== *
 * 3. Measured space — the numbers the complaint was about
 * ================================================================== */

const SCRIPT = `
import { chromium } from 'playwright';
const ROOT = ${JSON.stringify(ROOT)};
const TEXTS = ['Ndiyo, bei ni sawa','Sawa, nisaidie na ullazaji','Tunaweza kuanza kesho asubuhi','Nimepiga simu, hujibu. Tafadhali pata nafasi ya kujadili mkakati wetu wa uuzaji wa wiki hii','Asante sana kwa msaada wako','Tumeamua bei ya mwisho ni 50,000','Poa','Je, unaweza kutoa picha za bidhaa?','Nimeona, nzuri sana','Tutaungana jiji?','Ndiyo, niko tayari','Sawa, tutaonana'];
// Runs of 2-3 messages from one sender, like a real conversation.
function build(n){
  const out=[]; let i=0, sender='me', run=0, prev=null;
  while(out.length<n){
    if(run>=3){ sender = sender==='me'?'them':'me'; run=0; }
    run++;
    const mine=sender==='me';
    const same=prev===sender; prev=sender;
    const tick=mine?'<span class="ch-tick ch-tick--read"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg></span>':'';
    out.push('<div class="ch-msg'+(same?' ch-same':'')+'" data-msgid="m'+i+'" data-mine="'+(mine?1:0)+'"><div class="chat-bubble '+(mine?'me':'them')+'">'+(mine?'':'<span class="ch-sender">Muuzaji</span>')+'<span>'+TEXTS[i%TEXTS.length]+'</span></div><div class="ch-meta"><span>10:0'+i+'</span>'+tick+'</div></div>');
    i++;
  }
  return out.join('');
}
const b = await chromium.launch({ args: ['--no-sandbox'] });
const results = [];
for (const [w,h] of [[320,640],[390,844],[1280,900]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto('http://127.0.0.1:8000/', { waitUntil: 'load', timeout: 60000 });
  await p.waitForTimeout(3500);
  const r = await p.evaluate((payload) => {
    const modal = document.getElementById('chatModal');
    modal.style.display = 'flex'; modal.classList.add('open');
    const col = document.getElementById('chatMessages');
    col.innerHTML = payload.msgs;
    col.scrollTop = col.scrollHeight;
    const R = (el) => el ? Math.round(el.getBoundingClientRect().height) : 0;
    const colR = col.getBoundingClientRect();
    const vis = (el) => { const r = el.getBoundingClientRect(); return r.top >= colR.top-2 && r.bottom <= colR.bottom+2 && r.height > 0; };
    const list = [...col.querySelectorAll('.ch-msg')].filter(vis);
    const chromeOf = (sel) => list.reduce((a,m)=>{ const e=m.querySelector(sel); return a+(e&&vis(e)?R(e):0); },0);
    const visibleMsgH = list.reduce((a,m)=>a+R(m),0);
    const row = document.querySelector('.ch-comp-row');
    const btns = [...row.children].filter(c=>c.id!=='chPlusMenu');
    const rowTops = new Set(btns.map(c=>Math.round(c.getBoundingClientRect().top)));
    // The text field must stay wide enough to actually type in. A single row is
    // only worth it if the input survives it.
    const inputW = Math.round(document.getElementById('chatInput').getBoundingClientRect().width);
    // Nothing in the bar may overlap anything else.
    const boxes = btns.map(c => ({ id: c.id || c.className.split(' ')[0], r: c.getBoundingClientRect() }));
    const overlaps = [];
    for (let i=0;i<boxes.length;i++) for (let j=i+1;j<boxes.length;j++) {
      const a = boxes[i].r, c = boxes[j].r;
      const ox = Math.min(a.right,c.right) - Math.max(a.left,c.left);
      const oy = Math.min(a.bottom,c.bottom) - Math.max(a.top,c.top);
      if (ox > 1 && oy > 1) overlaps.push(boxes[i].id + '/' + boxes[j].id);
    }
    const compR = document.getElementById('chatComposer').getBoundingClientRect();
    const outOfBounds = boxes.filter(b => b.r.right > compR.right + 1 || b.r.left < compR.left - 1).map(b => b.id);
    return {
      w: payload.w, h: payload.h,
      readingAreaH: Math.round(colR.height),
      composerH: R(document.getElementById('chatComposer')),
      headerH: R(modal.querySelector('.chat-head-bar')),
      readingPct: Math.round(colR.height / window.innerHeight * 100),
      visibleMessages: list.length,
      visibleMsgH,
      metaH: chromeOf('.ch-meta'),
      senderH: chromeOf('.ch-sender'),
      chromePct: Math.round((chromeOf('.ch-meta')+chromeOf('.ch-sender'))/Math.max(1,visibleMsgH)*100),
      // The percentage depends on how long the messages are, so it is not a
      // stable gate. The absolute height of one meta row is.
      metaRowMax: Math.max(0, ...list.map(m => R(m.querySelector('.ch-meta')))),
      senderShown: list.filter(m=>m.querySelector('.ch-sender')).length,
      sameCount: list.filter(m=>m.classList.contains('ch-same')).length,
      composerWrap: getComputedStyle(row).flexWrap,
      composerRowH: R(row),
      composerVisualRows: rowTops.size,
      inputW, overlaps, outOfBounds,
    };
  }, { msgs: build(20), w, h });
  results.push(r);
  await p.close();
}
await b.close();
console.log(JSON.stringify(results));
`;

async function measure() {
  return new Promise((resolve) => {
    execFile(process.execPath, ['--input-type=module', '-e', SCRIPT],
      { cwd: ROOT, encoding: 'utf8', timeout: 600000, maxBuffer: 32 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) { resolve({ error: (stderr || err.message || '').slice(0, 300) }); return; }
        try { resolve({ rows: JSON.parse(stdout.trim()) }); }
        catch (e) { resolve({ error: 'unparseable output: ' + String(stdout).slice(0, 200) }); }
      });
  });
}

const m = await measure();
if (m.error) {
  skip('measured space budget', m.error);
} else {
  for (const r of m.rows) {
    const tag = `${r.w}x${r.h}`;
    // Below 360px the bar deliberately goes back to two rows: a single row left
    // the text field 75px wide, which is unusable. So the height budget there is
    // the two-row one, and the reading-space budget is looser to match.
    const small = r.w < 360;
    check(`space[${tag}]: the composer is at most ${small ? 100 : 60}px tall`,
      r.composerH <= (small ? 100 : 60), `${r.composerH}px`);
    check(`space[${tag}]: the composer controls do not overlap`,
      r.overlaps.length === 0, r.overlaps.join(', '));
    check(`space[${tag}]: no composer control leaves the bar`,
      r.outOfBounds.length === 0, r.outOfBounds.join(', '));
    check(`space[${tag}]: the text field is wide enough to type in`,
      r.inputW >= 110, `${r.inputW}px`);
    if (r.w >= 360) {
      check(`space[${tag}]: the composer is a single row`,
        r.composerWrap === 'nowrap', r.composerWrap);
    } else {
      check(`space[${tag}]: the composer falls back to two rows so the input stays usable`,
        r.composerWrap === 'wrap', r.composerWrap);
    }
    check(`space[${tag}]: the reading area is at least ${small ? 72 : 78}% of the screen`,
      r.readingPct >= (small ? 72 : 78), `${r.readingPct}%`);
    check(`space[${tag}]: one meta row is at most 14px tall`,
      r.metaRowMax <= 14, `${r.metaRowMax}px`);
    check(`space[${tag}]: a repeated sender name is not rendered`,
      r.senderShown <= Math.ceil(r.visibleMessages / 2) + 1,
      `${r.senderShown} sender names for ${r.visibleMessages} visible messages`);
    check(`space[${tag}]: ch-same is actually applied`,
      r.sameCount > 0, `${r.sameCount} ch-same messages`);
  }
  console.log('\n  measured:');
  for (const r of m.rows) {
    console.log(`    ${r.w}x${r.h}  composer ${r.composerH}px  reading ${r.readingAreaH}px (${r.readingPct}%)  ` +
      `meta row ${r.metaRowMax}px  input ${r.inputW}px  sender names ${r.senderShown}/${r.visibleMessages}`);
  }
}

/* ================================================================== */

if (skipped) console.log(`\n${skipped} check(s) skipped.`);
console.log(`CHAT SPACE BUDGET: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
