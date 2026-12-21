import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const hubCss = read('css/88-chat-hub.css');
const compactCss = read('css/44-chat-compact.css');
const fullCss = read('css/46-fullscreen-pages.css');
const shellCss = read('css/48-chat-shell.css');
const modalHtml = read('html/06-modals-social.html');

function rule(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  const re = new RegExp(escaped + '\\s*\\{([^}]*)\\}', 'g');
  const bodies = [];
  let m;
  while ((m = re.exec(css))) bodies.push(m[1]);
  return bodies.join('\n');
}

// --- FIX ONE: Chat inbox list must be a real scrollport -----------------
// Older layers size #inboxList to its content (`flex: 1 1 auto !important`).
// The hub pane then clips that content (overflow:hidden), so Chat cannot
// scroll while Calls/History — same class, different ids — can.
assert.match(compactCss, /#chatListModal #inboxList[^}]*flex:\s*1 1 auto\s*!important/);
assert.match(fullCss, /#chatListModal #inboxList[^}]*flex:\s*1 1 auto\s*!important/);

const paneScroll = rule(hubCss, 'html body #chatListModal .ch-hub-pane .ch-inbox-scroll');
assert.match(paneScroll, /overflow-y:\s*auto\s*!important/);
assert.match(paneScroll, /flex:\s*1 1 0%/);
assert.match(paneScroll, /min-height:\s*0\s*!important/);
assert.match(paneScroll, /height:\s*0\s*!important/);
assert.match(paneScroll, /touch-action:\s*pan-y/);
assert.match(paneScroll, /-webkit-overflow-scrolling:\s*touch/);
assert.doesNotMatch(paneScroll, /padding-bottom:\s*96px/);

const inboxScroll = rule(hubCss, 'html body #chatListModal .ch-hub-pane #inboxList');
assert.match(inboxScroll, /flex:\s*1 1 0%\s*!important/);
assert.match(inboxScroll, /height:\s*0\s*!important/);
assert.match(inboxScroll, /overflow-y:\s*auto\s*!important/);
assert.match(inboxScroll, /touch-action:\s*pan-y/);

const pane = rule(hubCss, 'html body #chatListModal .ch-hub-pane');
assert.match(pane, /flex:\s*1 1 0%\s*!important/);
assert.match(pane, /min-height:\s*0\s*!important/);
assert.match(pane, /display:\s*flex\s*!important/);
assert.match(pane, /flex-direction:\s*column\s*!important/);
assert.match(hubCss, /\.ch-hub-pane\[hidden\]\s*\{\s*display:\s*none\s*!important/);

const nav = rule(hubCss, 'html body #chatListModal .ch-hub-nav');
assert.match(nav, /flex:\s*0 0 auto/);
assert.match(hubCss, /#chatListModal\s*\{[^}]*align-items:\s*stretch/s);

for (const id of ['chatHubPaneChat', 'chatHubPaneCalls', 'chatHubPaneHistory']) {
  assert.ok(modalHtml.includes(`id="${id}"`), `missing Chat hub pane ${id}`);
}
assert.match(modalHtml, /id="inboxList" class="ch-inbox-scroll"/);
assert.match(modalHtml, /id="chatHubCallsList" class="ch-inbox-scroll/);
assert.match(modalHtml, /id="chatHubHistoryList" class="ch-inbox-scroll/);
assert.match(modalHtml, /<nav class="ch-hub-nav"/);
assert.match(modalHtml, /class="ch-inbox-head ch-hub-head"/);

// Chat-tab FAB clearance is on #inboxList only — do not pad Calls/History.
assert.match(hubCss, /\.ch-hub\[data-hub-tab="chat"\] #inboxList\s*\{[^}]*padding-bottom:\s*calc\(72px/s);
assert.doesNotMatch(hubCss, /#chatHubCallsList[^}]*padding-bottom:\s*calc\(72px/);
assert.doesNotMatch(hubCss, /#chatHubHistoryList[^}]*padding-bottom:\s*calc\(72px/);

// --- FIX TWO: mobile composer uses remaining width, 16px, 48px send ------
assert.match(shellCss, /#chatComposer\s*\{[^}]*--ch-send:\s*40px/s);
assert.match(shellCss, /#chatInput\s*\{[^}]*font-size:\s*14px\s*!important/s);

assert.match(hubCss, /#chatComposer\s*\{[^}]*--ch-send:\s*48px\s*!important/s);
assert.match(hubCss, /\.ch-comp-field #chatInput\s*\{[^}]*font-size:\s*16px\s*!important/s);
assert.match(hubCss, /@media \(max-width:\s*480px\)/);
assert.match(hubCss, /\.ch-comp-row\s*\{[^}]*flex-wrap:\s*wrap\s*!important/s);
assert.match(hubCss, /\.ch-comp-row > \.ch-comp-field\s*\{[^}]*flex:\s*1 1 calc\(100% - var\(--ch-send, 48px\) - 8px\)\s*!important/s);
assert.match(hubCss, /#chatPlusBtn[\s\S]*#chatEmojiBtn[\s\S]*#voiceBtn[\s\S]*#chatTradeBtn[\s\S]*height:\s*40px\s*!important/);
assert.match(modalHtml, /id="chatComposer"/);
assert.match(modalHtml, /id="chatInput"/);
assert.match(modalHtml, /id="chatSendBtn"/);
assert.match(modalHtml, /id="chatPlusBtn"/);
assert.match(modalHtml, /id="chatEmojiBtn"/);
assert.match(modalHtml, /id="voiceBtn"/);

console.log('PASS: Chat inbox scrollport and mobile composer CSS contracts');

// --- Layout: computed scrollport vs Calls/History (Playwright, no server) -
const runLayout = process.env.SKH_SKIP_CHAT_LAYOUT !== '1';
if (!runLayout) {
  console.log('SKIP: Chat hub layout (SKH_SKIP_CHAT_LAYOUT=1)');
  process.exit(0);
}

const { chromium } = await import('playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE || undefined, args: ['--proxy-server=http://127.0.0.1:1'] });
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 700 },
    hasTouch: true,
    isMobile: true,
    offline: true,
    serviceWorkers: 'block',
  });
  const rows = Array.from({ length: 40 }, (_, i) =>
    `<div class="ch-contact" style="min-height:64px;padding:12px 14px;border-bottom:1px solid #eee;">Conversation ${i + 1}</div>`
  ).join('');
  const callRows = Array.from({ length: 40 }, (_, i) =>
    `<div class="ch-hub-row" style="min-height:64px;padding:8px 14px;border-bottom:1px solid #eee;">Call ${i + 1}</div>`
  ).join('');
  const histRows = Array.from({ length: 40 }, (_, i) =>
    `<div class="ch-hub-row" style="min-height:64px;padding:8px 14px;border-bottom:1px solid #eee;">History ${i + 1}</div>`
  ).join('');
  await page.setContent(`<!doctype html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
html, body { margin: 0; height: 100%; }
.overlay-menu { position: fixed; inset: 0; display: flex; width: 100%; height: 100%; }
</style>
</head>
<body>
<div id="chatListModal" class="overlay-menu" style="display:flex; z-index:7750; padding:0;">
  <div class="ch-inbox-shell ch-hub" data-hub-tab="chat">
    <div class="ch-inbox-head ch-hub-head" style="flex:0 0 auto; min-height:56px;">Header</div>
    <section id="chatHubPaneChat" class="ch-hub-pane" aria-label="Mazungumzo">
      <div class="ch-inbox-search" style="height:40px;">Search</div>
      <div id="inboxChips" class="ch-inbox-chips" style="height:40px;">Chips</div>
      <div id="inboxList" class="ch-inbox-scroll">${rows}</div>
    </section>
    <section id="chatHubPaneCalls" class="ch-hub-pane" aria-label="Simu" hidden>
      <div class="ch-inbox-chips ch-hub-chips" style="height:40px;">Filters</div>
      <div id="chatHubCallsList" class="ch-inbox-scroll ch-hub-list">${callRows}</div>
    </section>
    <section id="chatHubPaneHistory" class="ch-hub-pane" aria-label="Historia" hidden>
      <div class="ch-inbox-search" style="height:40px;">Search</div>
      <div class="ch-inbox-chips ch-hub-chips" style="height:40px;">Range</div>
      <div id="chatHubHistoryList" class="ch-inbox-scroll ch-hub-list">${histRows}</div>
    </section>
    <nav class="ch-hub-nav" aria-label="Sehemu za Chat" style="min-height:54px;">Chat · Simu · Historia</nav>
  </div>
</div>
<div id="chatModal" style="display:flex; flex-direction:column; position:fixed; inset:0;">
  <div class="chat-card" style="display:flex; flex-direction:column; height:100%;">
    <div class="chat-head-bar" style="flex:0 0 auto; min-height:54px;">Head</div>
    <div id="chatMainSurface" style="flex:1; min-height:0; display:flex; flex-direction:column;">
      <div id="chatMessages" style="flex:1; min-height:0;"></div>
      <div id="chatComposer">
        <div class="ch-comp-row">
          <button type="button" id="chatPlusBtn" class="ch-cbtn">+</button>
          <button type="button" id="chatEmojiBtn" class="ch-cbtn">e</button>
          <div class="ch-comp-field"><textarea id="chatInput" rows="1">Habari</textarea></div>
          <button type="button" id="voiceBtn" class="ch-cbtn">m</button>
          <button type="button" id="chatTradeBtn" class="ch-cbtn">t</button>
          <button type="button" id="chatSendBtn">S</button>
        </div>
      </div>
    </div>
  </div>
</div>
</body></html>`);
  for (const rel of ['css/44-chat-compact.css', 'css/46-fullscreen-pages.css', 'css/48-chat-shell.css', 'css/88-chat-hub.css']) {
    await page.addStyleTag({ path: path.join(root, rel) });
  }

  const measure = (sel) => page.$eval(sel, (el) => {
    const cs = getComputedStyle(el);
    return {
      overflowY: cs.overflowY,
      flex: `${cs.flexGrow} ${cs.flexShrink} ${cs.flexBasis}`,
      height: el.clientHeight,
      scroll: el.scrollHeight,
      canScroll: el.scrollHeight - el.clientHeight > 20,
      top: el.getBoundingClientRect().top,
      bottom: el.getBoundingClientRect().bottom,
    };
  });

  const chat = await measure('#inboxList');
  assert.equal(chat.overflowY, 'auto', 'Chat list overflow-y ' + JSON.stringify(chat));
  assert.ok(chat.canScroll, 'Chat list must scroll a long inbox ' + JSON.stringify(chat));
  await page.$eval('#inboxList', (el) => { el.scrollTop = el.scrollHeight; });
  const chatEnd = await page.$eval('#inboxList', (el) => Math.abs(el.scrollHeight - el.clientHeight - el.scrollTop) < 2);
  assert.ok(chatEnd, 'Chat list can reach the last conversation');

  const head = await page.$eval('.ch-hub-head', (el) => el.getBoundingClientRect().toJSON());
  const navBox = await page.$eval('.ch-hub-nav', (el) => el.getBoundingClientRect().toJSON());
  assert.ok(head.top <= 1, 'header stays at the top');
  assert.ok(Math.abs(navBox.bottom - 700) <= 2, 'bottom nav stays at the bottom ' + navBox.bottom);
  assert.ok(chat.top >= head.bottom - 1 && chat.bottom <= navBox.top + 1, 'list sits between header and nav');

  await page.$eval('.ch-hub', (el) => el.setAttribute('data-hub-tab', 'calls'));
  await page.$eval('#chatHubPaneChat', (el) => { el.hidden = true; });
  await page.$eval('#chatHubPaneCalls', (el) => { el.hidden = false; });
  const calls = await measure('#chatHubCallsList');
  assert.equal(calls.overflowY, 'auto', 'Calls overflow-y ' + JSON.stringify(calls));
  assert.ok(calls.canScroll, 'Calls list still scrolls ' + JSON.stringify(calls));

  await page.$eval('.ch-hub', (el) => el.setAttribute('data-hub-tab', 'history'));
  await page.$eval('#chatHubPaneCalls', (el) => { el.hidden = true; });
  await page.$eval('#chatHubPaneHistory', (el) => { el.hidden = false; });
  const hist = await measure('#chatHubHistoryList');
  assert.equal(hist.overflowY, 'auto', 'History overflow-y ' + JSON.stringify(hist));
  assert.ok(hist.canScroll, 'History list still scrolls ' + JSON.stringify(hist));

  const pageScroll = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  assert.ok(pageScroll <= 1, 'no page-level scroll regression ' + pageScroll);

  const composer = await page.evaluate(() => {
    const box = (s) => document.querySelector(s).getBoundingClientRect().toJSON();
    const input = box('#chatInput');
    const field = box('.ch-comp-field');
    const send = box('#chatSendBtn');
    const plus = box('#chatPlusBtn');
    const emoji = box('#chatEmojiBtn');
    const mic = box('#voiceBtn');
    const fs = parseFloat(getComputedStyle(document.querySelector('#chatInput')).fontSize);
    return { input, field, send, plus, emoji, mic, fs, vw: innerWidth };
  });
  assert.ok(composer.fs >= 16, 'mobile input is at least 16px ' + composer.fs);
  assert.ok(composer.field.width >= 0.7 * (composer.send.right - composer.field.left), 'input uses most of row 1 ' + JSON.stringify(composer));
  assert.ok(composer.field.height >= 47.5, 'comfortable input height ' + composer.field.height);
  assert.ok(composer.send.width >= 44 && composer.send.right <= 390 + 1, 'send stays on-screen ' + JSON.stringify(composer.send));
  assert.ok(composer.plus.width >= 40 && composer.emoji.width >= 40 && composer.mic.width >= 40, 'attach/emoji/mic remain tappable');
  assert.ok(composer.plus.top >= composer.field.bottom - 1, 'phones use two-row composer ' + JSON.stringify(composer));
  assert.ok(composer.input.left >= 0 && composer.send.right <= 390 + 1, 'no horizontal overflow');

  console.log('PASS: Chat inbox/Calls/History scroll layout and mobile composer geometry');
} finally {
  await browser.close();
}
