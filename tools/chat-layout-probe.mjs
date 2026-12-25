#!/usr/bin/env node
/* [CHAT UI 2026-12-24] tools/chat-layout-probe.mjs — measure the real chat UI.
 *
 * Renders the ACTUAL #chatModal markup from index.html with the ACTUAL stylesheet
 * cascade, injects conversation content in the exact DOM shape that
 * js/app/34-chat-core.js produces, and measures at real device widths:
 *   - horizontal overflow (scrollWidth > clientWidth) anywhere in the surface
 *   - elements whose right edge leaves the viewport
 *   - bubbles wider than the message column
 *   - overlapping siblings (text colliding with buttons/icons)
 *
 *   node tools/chat-layout-probe.mjs            # report only
 *   node tools/chat-layout-probe.mjs --json     # machine readable
 *
 * This is a measurement tool, not a gate: tools/test_chat_layout_overflow.mjs
 * turns the findings into regression assertions.
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AS_JSON = process.argv.includes('--json');
const WIDTHS = [320, 360, 390, 412, 480, 768, 1024, 1280];

/* ------------------------------------------------------------------ page -- */

const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const headLinks = (index.match(/<link rel="stylesheet"[^>]*>/g) || []).join('\n');
const chatStart = index.indexOf('<div id="chatModal"');
const chatEnd = index.indexOf('<!-- GROUP SOGA MODAL');
if (chatStart < 0 || chatEnd < 0) throw new Error('could not locate the chat modal markup in index.html');
const chatMarkup = index.slice(chatStart, chatEnd);

const pageHtml = `<!doctype html><html lang="sw"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${headLinks}
<style>html,body{margin:0;padding:0;background:#eef2f5}
#chatModal{display:block !important;position:static !important;z-index:auto !important;padding:0 !important}
#chatModal .chat-card{max-width:none !important;width:100% !important;height:100vh !important}
.skh-apk-card{display:none}</style>
</head><body>${chatMarkup}</body></html>`;

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/' || url === '/chat-probe.html') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(pageHtml);
    return;
  }
  const file = path.join(ROOT, url.replace(/^\//, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('nf'); return;
  }
  const ext = path.extname(file);
  const types = { '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
  res.writeHead(200, { 'content-type': types[ext] || 'application/octet-stream' });
  res.end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/chat-probe.html`;

/* ------------------------------------------------------- conversation data -- */

const LONG_URL = 'https://sokohai.com/market/product/' + 'a'.repeat(90) + '-bidhaa-nzuri-sana-la-kununuliwa-leo';
const LONG_WORD = 'Supercalifragilisticexpialidocious'.repeat(4);
const LONG_TEXT = 'Ninaona bidhaa hii ni nzuri sana na ningependa kununua nakala mbili. ' +
  'Je, unaweza kuongeza bei ya usafirishaji hadi Dar es Salaam, Ilala, jiji? ' +
  'Nifanye hivi: nitumie SokoPay na uweke fedha kwenye escrow hadi nikipokea. ' +
  'Asante sana kwa huduma yako. '.repeat(2);

/** The exact DOM shape renderMessageList() emits. */
function bubble(mine, inner, opts = {}) {
  const tick = mine
    ? '<span class="ch-tick ch-tick--read" title="Imesomwa"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><polyline points="20 6 9 17 4 12"/></svg></span>'
    : '';
  const meta = `<div class="ch-meta"><span>${opts.time || '14:32'}${opts.edited ? ' · imehaririwa' : ''}</span>${tick}</div>`;
  const sender = !mine ? '<span class="ch-sender">Amina Juma Mwinyi Bakari</span>' : '';
  const quote = opts.quote
    ? `<div class="ch-quote" data-quote-id="q1"><b class="ch-quote-by">Mzee Mwalimu Hassan Omary</b><span class="ch-quote-tx">${opts.quote}</span></div>`
    : '';
  const actions = opts.actions
    ? '<div class="ch-actions"><button type="button">Jibu</button><button type="button">Hifadhi</button><button type="button">Futa</button></div>'
    : '';
  return `<div class="ch-msg" data-mine="${mine ? 1 : 0}" data-msgid="m${Math.random().toString(36).slice(2)}">` +
    `<div class="chat-bubble ${mine ? 'me' : 'them'}">${sender}${quote}${inner}</div>` +
    meta + actions + '</div>';
}

const CASES = {
  'plain short': (mine) => bubble(mine, '<span style="white-space:pre-wrap;">Sawa, asante!</span>'),
  'long paragraph': (mine) => bubble(mine, `<span style="white-space:pre-wrap;">${LONG_TEXT}</span>`),
  'long URL': (mine) => bubble(mine, `<span style="white-space:pre-wrap;">${LONG_URL}</span>`),
  'long unbroken word': (mine) => bubble(mine, `<span style="white-space:pre-wrap;">${LONG_WORD}</span>`),
  'quote + long reply': (mine) => bubble(mine,
    `<span style="white-space:pre-wrap;">Ndiyo, nimeshaona wazazi wangu wakifuatilia sokoni leo asubuhi.</span>`,
    { quote: LONG_TEXT.slice(0, 200) }),
  'product card': (mine) => bubble(mine,
    `<div class="ch-card"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="">` +
    `<div class="ch-card-info"><b class="ch-card-title">P COMPUTER DAISY DAISY ${'X'.repeat(60)}</b>` +
    `<span class="ch-card-sub">TZS 450,000 · Dar es Salaam</span><span class="ch-card-link">Tazama bidhaa</span></div></div>`),
  'image + caption': (mine) => bubble(mine,
    `<div class="ch-media" style="max-width:100%"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="picha" style="max-width:100%;height:auto"></div>` +
    `<div style="margin-top:6px;white-space:pre-wrap;">Hii ndiyo picha ya dala nyingine kabisa.</div>`),
  'file attachment': (mine) => bubble(mine,
    `<div class="ch-file"><span>Hati</span><b>${'nyaraka-'.repeat(12)}.pdf</b></div>`),
  'voice note': (mine) => bubble(mine, '<div class="ch-voice">0:14 ▶</div>'),
  'reactions + actions': (mine) => bubble(mine,
    '<span style="white-space:pre-wrap;">Nitarudi baadaye, nisubiri.</span>',
    { actions: true, edited: true }),
  'system notice': () => '<div class="ch-msg ch-msg-system" data-system="1"><div class="ch-system-body">' +
    '<span style="white-space:pre-wrap;">Amina Juma ameleta mazungumzo haya kwenye hifadhi ya muda mrefu sana.</span></div>' +
    '<div class="ch-meta ch-system-meta"><span>14:33</span></div></div>',
  'negotiation event': (mine) => '<div class="ch-msg ch-msg-event" data-system="1" data-mine="' + (mine ? 1 : 0) + '">' +
    '<div class="ch-event-wrap"><span class="ch-event-cap">Ofa mpya</span>' +
    '<div class="ch-event-card"><div class="ch-nego-event"><div class="ch-nego-body">' +
    '<b>TZS ' + '1'.repeat(9) + '</b><span>' + LONG_TEXT.slice(0, 160) + '</span></div></div></div>' +
    '<div class="ch-meta ch-system-meta"><span>14:34</span></div></div></div>'
};

/* --------------------------------------------------------------- measure -- */

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const findings = [];
const metrics = [];
const page = await browser.newPage();

for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 820 });
  await page.goto(base, { waitUntil: 'load' });
  // Let every stylesheet (including the late ones) settle.
  await page.waitForTimeout(150);

  for (const [name, build] of Object.entries(CASES)) {
    for (const mine of [false, true]) {
      await page.evaluate(([html]) => {
        const box = document.getElementById('chatMessages');
        box.innerHTML = html;
        box.style.overflowY = 'auto';
      }, [[build(mine)].join('')]);
      await page.waitForTimeout(30);

      const res = await page.evaluate(() => {
        const vw = window.innerWidth;
        const col = document.getElementById('chatMessages');
        const colRect = col.getBoundingClientRect();
        const cs = getComputedStyle(col);
        const padL = parseFloat(cs.paddingLeft) || 0;
        const padR = parseFloat(cs.paddingRight) || 0;
        const inner = { left: colRect.left + padL, right: colRect.right - padR, width: colRect.width - padL - padR };
        const bad = [];

        // 1. The scrollport itself: a real horizontal scrollbar / clipped content.
        if (col.scrollWidth > col.clientWidth + 1) {
          bad.push({ kind: 'scrollport-h-overflow', cls: '#chatMessages',
            scrollWidth: col.scrollWidth, clientWidth: col.clientWidth });
        }

        const all = col.querySelectorAll('*');
        for (const el of all) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) continue;
          const s = getComputedStyle(el);
          const cls = (el.className && typeof el.className === 'string')
            ? el.className.split(/\s+/).slice(0, 2).join('.') : el.tagName;

          // 2. Anything drawn outside the conversation's content box.
          if (r.right > inner.right + 1.5 || r.left < inner.left - 1.5) {
            bad.push({ kind: 'outside-column', cls, left: Math.round(r.left), right: Math.round(r.right),
              colLeft: Math.round(inner.left), colRight: Math.round(inner.right) });
          }

          // 3. Text clipped with NO visual affordance (no ellipsis, no line-clamp)
          //    => the content is simply lost. Ellipsis/clamp is a deliberate design.
          const intentionallyClipped = s.textOverflow === 'ellipsis' || s.webkitLineClamp !== 'none' ||
            (s.webkitLineClamp && s.webkitLineClamp !== 'auto' && s.webkitLineClamp !== '');
          if (!intentionallyClipped && s.overflow !== 'visible' && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) {
            bad.push({ kind: 'clipped-text', cls, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth });
          }
        }

        // 4. Overlap: a text-bearing element colliding with a sibling control.
        const controls = [...col.querySelectorAll('button, a, input, .ch-tick, .ch-retry, .ch-card')];
        for (const c of controls) {
          const cr = c.getBoundingClientRect();
          if (cr.width === 0) continue;
          for (const el of col.querySelectorAll('.ch-meta > span, .ch-sender, .chat-bubble > span, .ch-quote-tx')) {
            if (el.contains(c) || c.contains(el)) continue;
            const tr = el.getBoundingClientRect();
            if (tr.width === 0) continue;
            const ox = Math.min(cr.right, tr.right) - Math.max(cr.left, tr.left);
            const oy = Math.min(cr.bottom, tr.bottom) - Math.max(cr.top, tr.top);
            if (ox > 2 && oy > 2) {
              const cls = (el.className && typeof el.className === 'string') ? el.className.split(/\s+/)[0] : el.tagName;
              bad.push({ kind: 'overlap', cls, over: ox.toFixed(1) + 'x' + oy.toFixed(1),
                vs: (c.className && typeof c.className === 'string') ? c.className.split(/\s+/)[0] : c.tagName });
            }
          }
        }

        // The measure that matters is the actual message BUBBLE. System notices
        // and commerce events are deliberately full-column by design, so they
        // are measured separately and never mixed into the bubble figure.
        // --- header + composer: they live outside #chatMessages, so they are
        // --- measured against the viewport (they must never be clipped or overlap).
        const shell = document.getElementById('chatModal');
        const head = shell.querySelector('.chat-head-bar');
        const composer = document.getElementById('chatComposer');
        const shellBad = [];
        if (head) {
          const kids = [...head.children].filter((k) => k.getBoundingClientRect().width > 0);
          for (let i = 0; i < kids.length; i++) {
            const a = kids[i].getBoundingClientRect();
            if (a.right > vw + 0.5 || a.left < -0.5) {
              shellBad.push({ kind: 'header-clipped', cls: (kids[i].className || '').split(/\s+/)[0],
                left: Math.round(a.left), right: Math.round(a.right), vw });
            }
            for (let j = i + 1; j < kids.length; j++) {
              const b = kids[j].getBoundingClientRect();
              const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
              if (ox > 1) {
                shellBad.push({ kind: 'header-overlap',
                  cls: (kids[i].className || '').split(/\s+/)[0],
                  vs: (kids[j].className || '').split(/\s+/)[0], overlap: Math.round(ox) });
              }
            }
          }
          if (head.scrollWidth > head.clientWidth + 1) {
            shellBad.push({ kind: 'header-h-overflow', cls: 'chat-head-bar',
              scrollWidth: head.scrollWidth, clientWidth: head.clientWidth });
          }
        }
        if (composer) {
          const cr = composer.getBoundingClientRect();
          if (cr.right > vw + 0.5 || cr.left < -0.5) {
            shellBad.push({ kind: 'composer-clipped', cls: 'chatComposer',
              left: Math.round(cr.left), right: Math.round(cr.right), vw });
          }
          if (composer.scrollWidth > composer.clientWidth + 1) {
            shellBad.push({ kind: 'composer-h-overflow', cls: 'chatComposer',
              scrollWidth: composer.scrollWidth, clientWidth: composer.clientWidth });
          }
          for (const btn of composer.querySelectorAll('button')) {
            const br = btn.getBoundingClientRect();
            if (br.width > 0 && br.height > 0 && (br.width < 24 || br.height < 24)) {
              shellBad.push({ kind: 'composer-tiny-target', cls: (btn.className || '').split(/\s+/)[0],
                w: Math.round(br.width), h: Math.round(br.height) });
            }
          }
        }

        const bubble = col.querySelector('.chat-bubble');
        const bRect = bubble ? bubble.getBoundingClientRect() : null;
        const notice = col.querySelector('.ch-system-body, .ch-event-wrap');
        const nRect = notice ? notice.getBoundingClientRect() : null;
        const quote = col.querySelector('.ch-quote-tx');
        const qcs = quote ? getComputedStyle(quote) : null;
        return {
          colWidth: Math.round(colRect.width),
          innerWidth: Math.round(inner.width),
          bubbleWidth: bRect ? Math.round(bRect.width) : null,
          bubblePct: bRect ? Math.round((bRect.width / inner.width) * 100) : null,
          noticeWidth: nRect ? Math.round(nRect.width) : null,
          noticePct: nRect ? Math.round((nRect.width / inner.width) * 100) : null,
          quoteWhiteSpace: qcs ? qcs.whiteSpace : null,
          quoteOverflow: quote ? quote.scrollWidth - quote.clientWidth : null,
          scrollportOverflow: col.scrollWidth - col.clientWidth,
          bad: bad.concat(shellBad)
        };
      });

      metrics.push({
        width, case: name, mine,
        colWidth: res.colWidth, innerWidth: res.innerWidth,
        bubbleWidth: res.bubbleWidth, bubblePct: res.bubblePct,
        quoteWhiteSpace: res.quoteWhiteSpace, quoteOverflow: res.quoteOverflow,
        scrollportOverflow: res.scrollportOverflow
      });
      for (const b of res.bad) {
        findings.push({ width, case: name, mine, ...b, colWidth: res.colWidth, bubbleWidth: res.bubbleWidth });
      }
    }
  }
}

await browser.close();
server.close();

/* ---------------------------------------------------------------- report -- */

if (AS_JSON) {
  console.log(JSON.stringify({ findings, metrics }, null, 2));
} else {
  const byCase = new Map();
  for (const f of findings) {
    const k = `${f.case} | ${f.kind} | ${f.cls}`;
    if (!byCase.has(k)) byCase.set(k, []);
    byCase.get(k).push(f);
  }
  console.log(`CHAT LAYOUT PROBE — ${findings.length} findings across ${WIDTHS.length} widths\n`);
  for (const [k, list] of [...byCase.entries()].sort()) {
    const widths = [...new Set(list.map((f) => f.width))].join(',');
    const sample = list[0];
    const detail = sample.scrollWidth !== undefined
      ? { scrollWidth: sample.scrollWidth, clientWidth: sample.clientWidth }
      : sample.left !== undefined
        ? { left: sample.left, right: sample.right, colLeft: sample.colLeft, colRight: sample.colRight }
        : { over: sample.over, vs: sample.vs };
    console.log(`  ${k}`);
    console.log(`      widths: ${widths}  mine:${[...new Set(list.map((f) => f.mine))].join('/')}` +
      `  e.g. ${JSON.stringify(detail)}  col=${sample.innerWidth} bubble=${sample.bubbleWidth} (${sample.bubblePct}%)`);
  }
  if (!findings.length) console.log('  no user-visible layout defects found');
}
