// Actual generated markup, CSS, inbox and composer shell in Chromium.
// Run with the loopback product_preview_server.mjs fixture. No cloud traffic.
import { chromium } from 'playwright';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';

const origin = 'http://127.0.0.1:4174';
const index = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const inboxScript = fs.readFileSync(new URL('../js/app/93-chat-inbox-repair.js', import.meta.url), 'utf8');
assert(!/<script[^>]+src=["'][^"']*106-chat-discovery-feed/.test(index));
assert(/js\/app\/68-gundua-soko\.js/.test(index), 'marketplace discovery remains loaded');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE || undefined });

async function prepare(page) {
  await page.addInitScript(() => {
    // Model a keyboard-inset viewport without changing layout viewport dimensions.
    // This exercises geometry, not physical keyboard or IME behavior.
    const native = window.visualViewport;
    const viewport = new EventTarget();
    let inset = null;
    Object.defineProperties(viewport, {
      height: { get: () => inset?.height ?? native.height },
      offsetTop: { get: () => inset?.top ?? native.offsetTop },
      scale: { get: () => native.scale },
    });
    Object.defineProperty(window, 'visualViewport', { value: viewport });
    window.setTestViewport = (value) => {
      inset = value;
      viewport.dispatchEvent(new Event('resize'));
      viewport.dispatchEvent(new Event('scroll'));
    };
  });
  await page.route('**/tools/fixtures/product-preview-start.mjs', route =>
    route.fulfill({ contentType: 'text/javascript', body: '// no unrelated fixture scripts' }));
  await page.goto(origin + '/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    document.querySelector('#skhBootSplash')?.remove();
    document.documentElement.classList.remove('skh-booting');
    const now = new Date().toISOString();
    const rows = [
      { id: 'p1', participants: ['u1', 'u2'],
        participantMeta: { u2: { name: 'Duka la Kariakoo lenye jina refu sana bila kukatika', role: 'seller' } },
        lastMessage: { type: 'text', text: 'Asante, nitakutumia maelezo kesho asubuhi kwa mawasiliano zaidi' },
        lastMessageAt: now, unread: { u1: 3 } },
      { id: 'conv_group_g1', type: 'group', groupId: 'g1', name: 'Kikundi cha Wanunuzi',
        participants: ['u1', 'u2'], lastMessage: { text: 'Hujambo kikundi' }, lastMessageAt: now, unread: { u1: 1 } },
    ];
    const snap = a => ({ docs: a.map(x => ({ id: x.id, data: () => x })), forEach: fn => a.forEach(x => fn({ id: x.id, data: () => x })) });
    window.skh = { currentUser: { uid: 'u1' }, db: {}, requireAuth: () => true,
      collection: (_, name) => ({ name }), where: () => ({}), limit: () => ({}),
      query: c => c, getDocs: async q => snap(q.name === 'conversations' ? rows : []) };
    window.skhUserAvatar = () => '<span>DK</span>';
    window.openChatWithUser = id => {
      window.openedDirect = id;
      document.querySelector('#chatListModal').style.display = 'none';
      document.querySelector('#chatModal').style.display = 'flex';
    };
    window.skhChatOpenGroupRow = id => { window.openedGroup = id; };
    const input = document.querySelector('#chatInput');
    const state = window.composerProbe = { sent: [], edits: 0, actions: [], back: 0 };
    input.addEventListener('input', () => { state.edits++; });
    // Observe I/O dispatch at the app boundary; the real sender/picker is tested in the chat journey.
    window.sendMessage = () => {
      state.sent.push(input.value);
      input.value = '';
      window.skhChatResizeInput();
    };
    const attach = (kind) => {
      window.skhChatPopClose();
      state.actions.push(kind);
    };
    window.skhChatPickMedia = attach;
    window.skhChatAttachLocation = () => attach('location');
    window.skhChatAttachProduct = () => attach('product');
    window.skhChatAttachOrder = () => attach('order');
    window.skhChatMakeOffer = () => attach('offer');
    window.toggleVoiceRecord = () => {
      const start = document.querySelector('#chRecChip').hidden;
      window.skhChatRecChip(start);
      state.actions.push(start ? 'record' : 'stop');
    };
    // Observe the same defaultPrevented contract used by the bubble-phase Back handler.
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !event.defaultPrevented) state.back++;
    });
  });
  await page.addScriptTag({ content: inboxScript });
  await page.addScriptTag({ url: origin + '/js/app/104-chat-shell.js' });
}

async function assertGeometry(page, width, top, height) {
  const rects = await page.evaluate(() => {
    const measure = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
    const send = measure('#chatSendBtn');
    const hit = document.elementFromPoint(send.x + send.width / 2, send.y + send.height / 2);
    return {
      modal: measure('#chatModal'), messages: measure('#chatMessages'),
      input: measure('#chatInput'), send, sendHit: !!hit?.closest('#chatSendBtn'),
    };
  });
  const { modal, messages, input, send, sendHit } = rects;
  assert(Math.abs(modal.top - top) <= 1 && Math.abs(modal.bottom - top - height) <= 1, JSON.stringify(rects));
  assert(messages.height >= 45, 'message area must remain usable: ' + JSON.stringify(rects));
  assert(input.width >= 100 && input.left >= 0 && input.right <= width + 1, JSON.stringify(rects));
  assert(send.right <= width + 1 && send.bottom <= top + height + 1 && sendHit, JSON.stringify(rects));
}

// [CHAT COMPOSER 2026-12-11] One control height: a single-line field is exactly as tall as the send button, every
// control is vertically centred on it, and with several lines the controls stay on the LAST line (field bottom).
async function assertComposerAlignment(page, label) {
  const r = await page.evaluate(() => {
    const box = s => document.querySelector(s).getBoundingClientRect().toJSON();
    return { field: box('.ch-comp-field'), send: box('#chatSendBtn'),
      buttons: ['#chatPlusBtn', '#chatEmojiBtn', '#voiceBtn', '#chatTradeBtn'].map(box).filter(b => b.width > 0) };
  });
  const mid = b => b.top + b.height / 2;
  // [MOBILE COMPOSER 2026-12-12] Narrow phones (<= 400px): row 1 = input + send, row 2 = attach/emoji/mic/business.
  const twoRow = r.buttons.length && r.buttons.every(b => b.top >= r.field.bottom - 1);
  if (twoRow) {
    const vw = await page.evaluate(() => innerWidth);
    assert(vw <= 400, label + ' two-row composer only on narrow phones (' + vw + 'px) ' + JSON.stringify(r));
    assert.equal(r.buttons.length, 4, label + ' all four secondary controls are visible');
    assert(Math.abs(r.send.bottom - r.field.bottom) <= 1 && r.send.left >= r.field.right, label + ' send sits beside the input on row 1 ' + JSON.stringify(r));
    assert(r.field.width >= 0.7 * (r.send.right - r.field.left), label + ' the input gets most of row 1 ' + JSON.stringify(r));
    assert(r.field.height >= 48 - 0.5 && r.send.width >= 44, label + ' comfortable input height and send target ' + JSON.stringify(r));
    const top0 = r.buttons[0].top;
    r.buttons.forEach((b, i) => {
      assert(Math.abs(b.top - top0) <= 1 && b.height >= 40 && b.width >= 40, label + ' row-2 control ' + i + ' is a comfortable target on one line ' + JSON.stringify(r));
      if (i) assert(b.left >= r.buttons[i - 1].right - 0.5, label + ' row-2 controls do not overlap ' + JSON.stringify(r));
      assert(b.left >= r.field.left - 0.5 && b.right <= r.send.right + 0.5, label + ' row-2 controls stay inside the composer ' + JSON.stringify(r));
    });
    const icons2 = await page.evaluate(() => [...document.querySelectorAll('#chatSendBtn svg')].filter(s => s.getBoundingClientRect().width > 0).length);
    assert.equal(icons2, 1, label + ' send button draws ONE icon');
    return r;
  }
  const single = r.field.height <= r.send.height + 1;
  if (single) assert(Math.abs(r.field.height - r.send.height) <= 1, label + ' single-line field == send height ' + JSON.stringify(r));
  assert(Math.abs(r.send.bottom - r.field.bottom) <= 1, label + ' send button sits on the last line of the field ' + JSON.stringify(r));
  const lastLine = { top: r.field.bottom - r.send.height, height: r.send.height };
  for (const b of r.buttons) assert(Math.abs(mid(b) - mid(lastLine)) <= 1.5, label + ' button centred on the last line ' + JSON.stringify(r));
  const icons = await page.evaluate(() => [...document.querySelectorAll('#chatSendBtn svg')].filter(s => s.getBoundingClientRect().width > 0).length);
  assert.equal(icons, 1, label + ' send button draws ONE icon (send arrow and edit check were overlapping)');
  for (const b of r.buttons.concat([r.send])) assert(Math.abs(b.width - b.height) <= 1, label + ' round buttons are circles, not ovals ' + JSON.stringify(r));
  return r;
}

async function exerciseComposer(page, width, height) {
  const input = page.locator('#chatInput');
  const send = page.locator('#chatSendBtn');
  const plus = page.locator('#chatPlusBtn');
  const emoji = page.locator('#chatEmojiBtn');
  const trade = page.locator('#chatTradeBtn');
  const pop = page.locator('#chPlusMenu');
  const singleLineHeight = (await input.boundingBox()).height;
  await input.fill('Mstari moja');
  await input.press('Shift+Enter');
  await page.keyboard.insertText('Mstari mbili');
  assert.equal(await input.inputValue(), 'Mstari moja\nMstari mbili');
  assert((await input.boundingBox()).height > singleLineHeight + 10, 'second line grows composer');
  await assertComposerAlignment(page, 'multiline');
  assert.deepEqual(await page.evaluate(() => composerProbe.sent), []);
  await input.evaluate(el => {
    const key = options => el.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter', bubbles: true, cancelable: true, ...options,
    }));
    el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    key({});
    el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    key({ isComposing: true });
    key({ keyCode: 229 });
    key({ repeat: true });
    key({ ctrlKey: true });
  });
  assert.deepEqual(await page.evaluate(() => composerProbe.sent), [], 'IME and modified/repeated Enter must not send');
  await input.press('Enter');
  assert.deepEqual(await page.evaluate(() => composerProbe.sent), ['Mstari moja\nMstari mbili']);
  assert.equal(await input.inputValue(), '');
  assert(Math.abs((await input.boundingBox()).height - singleLineHeight) <= 1, 'send shrinks to one line');

  await input.fill('one MID\nend');
  await input.evaluate(el => el.setSelectionRange(4, 7));
  await plus.click();
  assert(await pop.isVisible());
  assert.equal(await plus.getAttribute('aria-expanded'), 'true');
  await trade.click();
  assert(await pop.isHidden() && await page.locator('#chTradePop').isVisible());
  assert.equal(await plus.getAttribute('aria-expanded'), 'false');
  await emoji.click();
  assert(await page.locator('#chTradePop').isHidden());
  assert.equal(await trade.getAttribute('aria-expanded'), 'false');
  assert.equal(await emoji.getAttribute('aria-expanded'), 'true');
  const beforeEmoji = await page.evaluate(() => composerProbe.edits);
  await page.locator('#chEmojiGrid button[data-emoji="😀"]').click();
  assert.equal(await input.inputValue(), 'one 😀\nend');
  assert.deepEqual(await input.evaluate(el => [el.selectionStart, el.selectionEnd, el === document.activeElement]), [6, 6, true]);
  assert.equal(await page.evaluate(() => composerProbe.edits), beforeEmoji + 1, 'one bubbling input for emoji');
  await page.keyboard.press('Escape');
  assert(await page.locator('#chEmojiPop').isHidden());
  assert.equal(await emoji.getAttribute('aria-expanded'), 'false');
  assert.equal(await page.evaluate(() => composerProbe.back), 0);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => composerProbe.back), 1, 'escape outside popover remains Back');
  await plus.click();
  await pop.getByRole('button', { name: 'Kamera' }).focus();
  await page.keyboard.press('Escape');
  assert(await pop.isHidden());
  assert(await plus.evaluate(el => el === document.activeElement), 'Escape restores menu trigger focus');
  await plus.click();
  await page.locator('#chatMessages').click({ position: { x: 20, y: 20 } });
  assert(await pop.isHidden());

  for (const label of ['Kamera', 'Picha & Video', 'Hati (Document)', 'Mahali (Location)', 'Bidhaa (Product)', 'Oda (Order)']) {
    await plus.click();
    await pop.getByRole('button', { name: label, exact: true }).click();
    assert(await pop.isHidden());
  }
  await trade.click();
  await page.locator('#chTradePop').getByRole('button', { name: 'Toa Ofa / Pendekeza Bei' }).click();
  await page.locator('#voiceBtn').click();
  assert(await page.locator('#chRecChip').isVisible());
  await page.locator('#chRecChip .ch-rec-stop').click();
  assert(await page.locator('#chRecChip').isHidden());
  assert.deepEqual(await page.evaluate(() => composerProbe.actions), ['camera', 'gallery', 'document', 'location', 'product', 'order', 'offer', 'record', 'stop']);

  // Tall input gets its own scroll rather than growing over the message list.
  const long = Array.from({ length: 16 }, (_, i) => `Mstari ${i + 1}`).join('\n');
  await input.fill(long);
  const scroll = await input.evaluate(el => {
    el.scrollTop = 0;
    return { content: el.scrollHeight, visible: el.clientHeight, maxHeight: getComputedStyle(el).maxHeight };
  });
  assert(scroll.content > scroll.visible && scroll.visible <= 115, 'textarea stays at its height cap: ' + JSON.stringify(scroll));
  await input.hover();
  await page.mouse.wheel(0, 120);
  await page.waitForFunction(() => document.querySelector('#chatInput').scrollTop > 0);
  await page.evaluate(() => setTestViewport({ height: 250, top: 30 }));
  await page.waitForFunction(() => document.querySelector('#chatModal').style.getPropertyValue('--ch-vh') === '250px');
  await assertGeometry(page, width, 30, 250);
  if (process.env.CHAT_UI_SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(process.env.CHAT_UI_SCREENSHOT_DIR, `chat-composer-${width}-inset.png`), animations: 'disabled' });
  }
  await plus.click();
  const popRect = await pop.boundingBox();
  const composerRect = await page.locator('#chatComposer').boundingBox();
  assert(popRect.y >= 29 && popRect.y + popRect.height <= composerRect.y + 5, JSON.stringify({ popRect, composerRect }));
  assert(await pop.evaluate(el => el.scrollHeight > el.clientHeight), 'short viewport clips menu into a scroll container');
  await pop.getByRole('button', { name: 'Oda (Order)' }).click();
  assert.equal(await page.evaluate(() => composerProbe.actions.at(-1)), 'order', 'last attachment entry remains clickable');
  await send.click();
  assert.deepEqual(await page.evaluate(() => composerProbe.sent), ['Mstari moja\nMstari mbili', long]);
  await page.evaluate(() => setTestViewport(null));
  await page.waitForFunction(h => document.querySelector('#chatModal').style.getPropertyValue('--ch-vh') === `${h}px`, height);
  await assertGeometry(page, width, 0, height);
  assert(Math.abs((await input.boundingBox()).height - singleLineHeight) <= 1, 'composer recovers on viewport expansion');
}

try {
  for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1280, 800]]) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    try {
      // Leave production traffic blocked even if a new remote asset is added to index.html.
      await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await prepare(page);
      await page.evaluate(() => window.skhChatOpenInbox());
      const row = page.locator('#inboxList .ch-person-row');
      await row.waitFor();
      assert.equal(await page.locator('#skhDiscoverFeed, #skhHxRail, #skhDfHali').count(), 0);
      assert.equal(await page.locator('#inboxList .ch-unread').count(), 2);
      const inbox = await row.evaluate(r => {
        const shell = r.closest('.ch-inbox-shell');
        return { scroll: shell.scrollWidth, client: shell.clientWidth,
          row: r.getBoundingClientRect().toJSON(), shell: shell.getBoundingClientRect().toJSON(),
          preview: !!r.querySelector('.ch-cc-msg'), time: !!r.querySelector('.ch-cc-time') };
      });
      assert(inbox.scroll <= inbox.client + 1 && inbox.preview && inbox.time && inbox.row.right <= inbox.shell.right + 1, JSON.stringify(inbox));
      await row.focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.evaluate(() => window.openedDirect), 'u2');
      await page.evaluate(() => {
        document.querySelector('#chatMessages').innerHTML = '<div class="ch-msg" data-mine="0"><div class="chat-bubble them">' +
          'longunbrokenmessage'.repeat(20) + '</div></div><div class="ch-msg" data-mine="1"><div class="chat-bubble me">Habari, asante!</div></div>';
      });
      const stream = await page.locator('#chatMessages').evaluate(el => ({
        scroll: el.scrollWidth, client: el.clientWidth,
        mine: getComputedStyle(el.querySelector('.chat-bubble.me')).backgroundColor,
        theirs: getComputedStyle(el.querySelector('.chat-bubble.them')).backgroundColor,
      }));
      assert(stream.scroll <= stream.client + 1 && stream.mine !== stream.theirs, JSON.stringify(stream));
      await assertGeometry(page, width, 0, height);
      await assertComposerAlignment(page, width + 'px');
      if (width === 320) await exerciseComposer(page, width, height);
      await page.evaluate(() => {
        document.querySelector('#chatModal').style.display = 'none';
        document.querySelector('#chatListModal').style.display = 'flex';
      });
      await page.locator('#inboxList .ch-grp-row').focus();
      await page.keyboard.press('Space');
      assert.equal(await page.evaluate(() => window.openedGroup), 'g1');
      assert.deepEqual(errors, []);
      console.log(`PASS ${width}x${height}: inbox, keyboard direct/group, wrapping, composer hit targets${width === 320 ? ', multiline, menus, and keyboard-inset geometry' : ''}`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
