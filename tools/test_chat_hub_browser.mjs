// [CHAT HUB 2026-12-12] Real index.html + CSS in Chromium (loopback product_preview_server.mjs, no cloud traffic).
// Firebase is replaced by an in-page fixture with the SAME shapes the app reads (conversations, calls/{id},
// orders/{id}); the assertions are about what the UI does with that data — nothing is invented by the UI.
//   node tools/product_preview_server.mjs &  node tools/test_chat_hub_browser.mjs
//   CHAT_HUB_SCREENSHOT_DIR=<dir> saves screenshots.
import { chromium } from 'playwright';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';

const origin = 'http://127.0.0.1:4174';
const inboxScript = fs.readFileSync(new URL('../js/app/93-chat-inbox-repair.js', import.meta.url), 'utf8');
const shots = process.env.CHAT_HUB_SCREENSHOT_DIR || '';
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE || undefined });
let passed = 0;
const ok = (c, m) => { assert(c, m); passed++; };

async function prepare(page) {
  await page.route('**/tools/fixtures/product-preview-start.mjs', r => r.fulfill({ contentType: 'text/javascript', body: '// none' }));
  await page.goto(origin + '/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    document.querySelector('#skhBootSplash')?.remove();
    document.documentElement.classList.remove('skh-booting');
    const now = Date.now(), iso = ms => new Date(ms).toISOString();
    const convs = [
      { id: 'p1', participants: ['u1', 'u2'], participantMeta: { u2: { name: 'Duka la Kariakoo', role: 'seller' } },
        lastMessage: { type: 'text', text: 'Mzigo umefika?' }, lastMessageAt: iso(now - 60000), unread: { u1: 3 }, pinned: { u1: true } },
      { id: 'p2', participants: ['u1', 'u3'], participantMeta: { u3: { name: 'Asha Mnunuzi' } },
        lastMessage: { type: 'product', text: '' }, lastMessageAt: iso(now - 3 * 86400000), unread: { u1: 0 }, related: { productId: 'p9' } },
      { id: 'conv_group_g1', type: 'group', groupId: 'g1', name: 'Kikundi cha Wanunuzi', participants: ['u1', 'u2'],
        lastMessage: { text: 'Hujambo kikundi' }, lastMessageAt: iso(now - 7200000), unread: { u1: 1 } },
    ];
    const calls = [
      { id: 'c1', from: 'u2', to: 'u1', fromName: 'Duka la Kariakoo', toName: 'Mimi', kind: 'audio', state: 'missed', createdAt: iso(now - 3600000) },
      { id: 'c2', from: 'u1', to: 'u3', fromName: 'Mimi', toName: 'Asha Mnunuzi', kind: 'video', state: 'ended',
        createdAt: iso(now - 7200000), answeredAt: iso(now - 7190000), endedAt: iso(now - 7190000 + 125000) },
      { id: 'c3', from: 'u2', to: 'u1', fromName: 'Duka la Kariakoo', toName: 'Mimi', kind: 'audio', state: 'declined', createdAt: iso(now - 2 * 86400000) },
    ];
    const order = { status: 'in_transit', quantity: 2, totalAmount: 50000, paymentStatus: 'paid', orderNumber: 'SKH-1001', productTitle: 'Simu A16' };
    const snap = a => ({ docs: a.map(x => ({ id: x.id, data: () => x })), size: a.length, forEach: fn => a.forEach(x => fn({ id: x.id, data: () => x })) });
    const sk = window.skh || (window.skh = {});
    Object.assign(sk, {
      currentUser: { uid: 'u1' }, db: {}, requireAuth: () => true,
      collection: (_, name) => ({ name }), where: (f, op, v) => ({ f, v }), limit: () => ({ limit: true }),
      query: (c, ...cs) => ({ name: c.name, w: cs.filter(x => x && x.f) }),
      getDocs: async q => {
        if (q.name === 'conversations') return snap(convs);
        if (q.name === 'calls') return snap(calls.filter(c => q.w.every(w => c[w.f] === w.v)));
        return snap([]);
      },
      doc: (_, col, id) => ({ col, id }),
      getDoc: async ref => ({ exists: () => ref.col === 'orders' && ref.id === 'o9', data: () => order }),
    });
    window.skhUserAvatar = (p, n) => '<span>' + String(n || '?').slice(0, 2) + '</span>';
    window.__opened = [];
    window.openChatWithUser = (uid, name) => { window.__opened.push([uid, name]); };
    window.skhChatOpenGroupRow = id => { window.__opened.push(['g', id]); };
  });
  // product_preview_server.mjs serves index.html WITHOUT scripts: load exactly the modules under test.
  await page.addScriptTag({ content: inboxScript });
  await page.addScriptTag({ url: origin + '/js/app/141-chat-hub.js' });
  await page.addScriptTag({ url: origin + '/js/app/142-chat-context-summary.js' });
  await page.evaluate(() => window.skhChatOpenInbox());
  await page.waitForFunction(() => document.querySelectorAll('#inboxList .ch-contact').length === 3);
}

async function noHorizontalOverflow(page, label) {
  const r = await page.evaluate(() => {
    const vis = el => el && getComputedStyle(el).display !== 'none';
    const over = el => el ? el.scrollWidth - el.clientWidth : 0;
    return { doc: document.documentElement.scrollWidth - innerWidth,
      list: vis(document.querySelector('#chatListModal')) ? over(document.querySelector('#chatListModal .ch-hub')) : 0,
      chat: vis(document.querySelector('#chatModal')) ? over(document.querySelector('#chatModal .chat-card')) : 0 };
  });
  ok(r.doc <= 1 && r.list <= 1 && r.chat <= 1, label + ' no horizontal overflow ' + JSON.stringify(r));
}

for (const [width, height] of [[320, 640], [360, 760], [375, 812], [390, 844], [430, 932], [1280, 800]]) {
  const page = await browser.newPage({ viewport: { width, height } });
  await prepare(page);
  const L = width + 'px';

  // ---- header + chips + FAB + bottom nav
  const g = await page.evaluate(() => {
    const box = s => document.querySelector(s)?.getBoundingClientRect().toJSON();
    return { back: box('#chatHubBack'), title: document.querySelector('#chatHubTitle').textContent, sub: document.querySelector('#chatHubSub').textContent,
      headPlus: !!document.querySelector('.ch-hub-head #sogaPlusBtn'), fab: box('#sogaPlusBtn'), nav: box('.ch-hub-nav'),
      navBtns: [...document.querySelectorAll('[data-hub-nav]')].map(b => b.textContent.trim()), chips: [...document.querySelectorAll('#inboxChips .ch-tab')].map(b => b.textContent),
      activeChipBg: getComputedStyle(document.querySelector('#inboxChips .ch-tab.active')).backgroundColor,
      secs: [...document.querySelectorAll('#inboxList .ch-inbox-sec')].map(s => s.textContent.trim()),
      badge: document.querySelector('#chatHubNavUnread').hidden ? '' : document.querySelector('#chatHubNavUnread').textContent };
  });
  ok(g.back && g.back.width >= 38 && g.back.left >= 8, L + ' visible Back button inside the header padding');
  ok(g.title === 'Chat' && g.sub === 'Mazungumzo yako ya biashara', L + ' title + subtitle');
  ok(!g.headPlus, L + ' the + is no longer in the header');
  ok(g.fab && g.nav && g.fab.bottom <= g.nav.top - 4 && g.fab.right <= width - 8, L + ' FAB sits above the bottom nav, inside the screen ' + JSON.stringify([g.fab, g.nav]));
  ok(JSON.stringify(g.navBtns) === JSON.stringify(['Chat4', 'Simu', 'Historia']), L + ' three nav items; unread badge = real unread total (3+1) ' + JSON.stringify(g.navBtns));
  ok(g.badge === '4', L + ' badge 4');
  ok(['Zote', 'Watu', 'Makundi', 'Oda za Makundi', 'Zisizosomwa', 'Wanunuzi', 'Wauzaji', 'Wasafirishaji'].every(c => g.chips.includes(c)), L + ' category chips present');
  { const [r, gg, b] = (g.activeChipBg.match(/\d+/g) || []).map(Number); ok(gg > r + 40 && gg > b + 10, L + ' active chip is a SokoHai green (' + g.activeChipBg + ')'); }
  ok(g.secs[0].includes('Iliyobandikwa'), L + ' pinned section first ' + JSON.stringify(g.secs));
  await noHorizontalOverflow(page, L + ' chat tab');
  if (shots) await page.screenshot({ path: path.join(shots, `chat-hub-${width}-chat.png`) });

  // filter actually changes results
  await page.locator('#inboxChips .ch-tab', { hasText: 'Makundi' }).first().click();
  ok(await page.locator('#inboxList .ch-contact').count() === 1, L + ' Makundi filter shows only the group');
  await page.locator('#inboxChips .ch-tab', { hasText: 'Zote' }).click();

  // ---- Simu: real call records, filters, duration only when real
  await page.locator('[data-hub-nav="calls"]').click();
  await page.waitForFunction(() => document.querySelectorAll('#chatHubCallsList .ch-hub-row').length === 3);
  const calls = await page.evaluate(() => ({
    title: document.querySelector('#chatHubTitle').textContent, chatHidden: document.querySelector('#chatHubPaneChat').hidden,
    fabShown: getComputedStyle(document.querySelector('#sogaPlusBtn')).display !== 'none',
    rows: [...document.querySelectorAll('#chatHubCallsList .ch-hub-row')].map(r => r.querySelector('.ch-hub-row-sub').textContent),
  }));
  ok(calls.title === 'Simu' && calls.chatHidden && !calls.fabShown, L + ' Simu tab replaces the Chat pane, no FAB');
  ok(calls.rows.some(t => t.includes('Video') && t.includes('2:05')), L + ' real duration from answeredAt/endedAt (2:05) ' + JSON.stringify(calls.rows));
  ok(calls.rows.filter(t => /\d+:\d\d$/.test(t)).length === 1, L + ' no duration invented for unanswered calls');
  await page.locator('[data-call-filter="missed"]').click();
  ok(await page.locator('#chatHubCallsList .ch-hub-row').count() === 1, L + ' missed filter');
  await page.locator('[data-call-filter="outgoing"]').click();
  ok(await page.locator('#chatHubCallsList .ch-hub-row').count() === 1, L + ' outgoing filter');
  await page.locator('[data-call-filter="incoming"]').click();
  ok(await page.locator('#chatHubCallsList .ch-hub-row').count() === 2, L + ' incoming filter');
  await noHorizontalOverflow(page, L + ' calls tab');
  if (shots) await page.screenshot({ path: path.join(shots, `chat-hub-${width}-calls.png`) });
  // Browser Back/Forward traverses the tagged in-chat states, never closing the inbox.
  await page.evaluate(() => history.back());
  await page.waitForFunction(() => document.querySelector('#chatHubTitle').textContent === 'Chat');
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('#chatListModal')).display !== 'none'), L + ' browser Back from Simu stays inside Chat');
  await page.evaluate(() => history.forward());
  await page.waitForFunction(() => document.querySelector('#chatHubTitle').textContent === 'Simu');
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('#chatListModal')).display !== 'none'), L + ' browser Forward restores Simu without leaving Chat');
  // Back returns to Chat (not closing the module)
  await page.locator('#chatHubBack').click();
  ok(await page.evaluate(() => document.querySelector('#chatHubTitle').textContent === 'Chat' && !document.querySelector('#chatHubPaneChat').hidden
    && getComputedStyle(document.querySelector('#chatListModal')).display !== 'none'), L + ' Back from Simu -> Chat');

  // ---- Historia: merged timeline of real conversations + calls, filters + open
  await page.locator('[data-hub-nav="history"]').click();
  await page.waitForFunction(() => document.querySelectorAll('#chatHubHistoryList .ch-hub-row').length === 6);
  await page.locator('[data-hist-range="business"]').click();
  ok(await page.locator('#chatHubHistoryList .ch-hub-row').count() === 1, L + ' Bidhaa & Oda = the conversation with a shared product');
  await page.locator('[data-hist-range="today"]').click();
  const today = await page.locator('#chatHubHistoryList .ch-hub-row').count();
  ok(today >= 3 && today <= 4, L + ' Leo filter by real dates (' + today + ')');
  await page.locator('[data-hist-range="all"]').click();
  await page.locator('#chatHubHistorySearch').fill('kikundi');
  await page.waitForFunction(() => document.querySelectorAll('#chatHubHistoryList .ch-hub-row').length === 1);
  await page.locator('#chatHubHistoryList [data-hist-open]').click();
  ok(await page.evaluate(() => JSON.stringify(window.__opened.at(-1)) === JSON.stringify(['g', 'g1'])), L + ' history row opens the real group conversation');
  await noHorizontalOverflow(page, L + ' history tab');
  if (shots) await page.screenshot({ path: path.join(shots, `chat-hub-${width}-history.png`) });
  await page.evaluate(() => window.skhChatHubTab('chat'));

  // ---- Back from Chat closes the module only after clearing search / filter
  await page.locator('#inboxSearchInput').fill('asha');
  await page.waitForFunction(() => document.querySelectorAll('#inboxList .ch-contact').length === 1);
  await page.locator('#chatHubBack').click();
  ok(await page.locator('#inboxSearchInput').inputValue() === '', L + ' Back clears the search first');
  await page.waitForFunction(() => document.querySelectorAll('#inboxList .ch-contact').length === 3);

  // ---- Compact product/order summary (fixture order o9) above the composer
  await page.evaluate(() => {
    document.querySelector('#chatListModal').style.display = 'none';
    const m = document.querySelector('#chatModal'); m.style.display = 'flex';
    window.skh.chatCore = { convId: 'p2', partnerUid: 'u3' };
    window.skh.activeChatProduct = { id: 'p9', title: 'Simu A16' };
    const host = document.querySelector('#chatAttachedProduct');
    host.style.display = 'block';
    host.innerHTML = '<div class="chat-attached"><b>Simu A16</b><small>Bidhaa imeambatishwa</small><button class="ca-remove">&times;</button></div>';
    let bar = document.querySelector('#chatContextBar');
    if (!bar) { bar = document.createElement('div'); bar.id = 'chatContextBar'; host.parentElement.insertBefore(bar, host); }
    bar.style.display = 'block';
    bar.__skhRelated = { productId: 'p9', orderId: 'o9' };
    bar.innerHTML = '<div class="ch-ctxcard" data-ctx-kind="product" data-ctx-id="p9" style="display:flex;align-items:center;gap:8px;">'
      + '<div style="flex:1;min-width:0;"><div>Simu A16</div><div>TSh 25,000</div></div>'
      + '<button type="button" class="ch-ctxbtn" onclick="window.__view=1">Tazama Bidhaa</button></div>'
      + '<div class="ch-ctxbar"><button type="button" class="ch-ctxbtn" onclick="window.__orders=1">Hali ya Oda</button></div>';
    document.dispatchEvent(new CustomEvent('skh:chat-context'));
  });
  await page.waitForFunction(() => document.querySelector('#chatContextBar .ch-ctx-status'));
  const s1 = await page.evaluate(() => ({
    status: document.querySelector('#chatContextBar .ch-ctx-status').textContent,
    detailsShown: getComputedStyle(document.querySelector('#chatContextBar .ch-ctx-details')).display !== 'none',
    stripHidden: getComputedStyle(document.querySelector('#chatAttachedProduct')).display === 'none',
    pill: !!document.querySelector('#chatContextBar .ch-ctx-attached button'),
    summaries: document.querySelectorAll('#chatContextBar .ch-ctx-summary').length,
  }));
  ok(s1.status === 'Njiani · Idadi 2', L + ' summary shows the real order status + quantity ' + s1.status);
  ok(!s1.detailsShown, L + ' details collapsed by default');
  ok(s1.stripHidden && s1.pill && s1.summaries === 1, L + ' same product not shown twice; remove action kept in the summary');
  await page.locator('#chatContextBar .ch-ctx-toggle').click();
  const s2 = await page.evaluate(() => ({
    shown: getComputedStyle(document.querySelector('#chatContextBar .ch-ctx-details')).display !== 'none',
    rows: [...document.querySelectorAll('#chatContextBar .ch-ctx-row span')].map(x => x.textContent),
    expanded: document.querySelector('#chatContextBar .ch-ctx-toggle').getAttribute('aria-expanded'),
    actions: [...document.querySelectorAll('#chatContextBar .ch-ctx-details .ch-ctxbtn')].map(b => b.textContent),
  }));
  ok(s2.shown && s2.expanded === 'true', L + ' expand reveals details');
  ok(JSON.stringify(s2.rows) === JSON.stringify(['Namba ya oda', 'Bidhaa', 'Idadi', 'Jumla', 'Malipo', 'Hali ya oda']), L + ' only real order fields (no shipping fee / address invented) ' + JSON.stringify(s2.rows));
  ok(s2.actions.includes('Hali ya Oda'), L + ' order action reachable in details ' + JSON.stringify(s2.actions));
  const viewBtns = await page.evaluate(() => [...document.querySelectorAll('#chatContextBar .ch-ctxbtn')]
    .filter(b => b.textContent === 'Tazama Bidhaa' && b.getBoundingClientRect().width > 0).length);
  ok(viewBtns === 1, L + ' exactly one VISIBLE "Tazama Bidhaa" (summary, or details on <=360px) — never lost, never doubled: ' + viewBtns);
  await noHorizontalOverflow(page, L + ' conversation with summary');
  if (shots) await page.screenshot({ path: path.join(shots, `chat-hub-${width}-order.png`) });
  await page.locator('#chatContextBar .ch-ctx-toggle').click();
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('#chatContextBar .ch-ctx-details')).display === 'none'), L + ' collapse again');

  console.log('PASS ' + L);
  await page.close();
}
await browser.close();
console.log(`CHAT HUB BROWSER: ${passed} passed, 0 failed`);
