import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Isolated browser test for the hosted deep-link router. Avoid loading product-preview modules:
// they initialize mock auth asynchronously and made this routing test race-prone.
const browser = await chromium.launch({ headless: true, args: ['--proxy-server=http://127.0.0.1:1'] });
let checks = 0;
try {
  for (const [conversationId, expectedType, expectedId] of [
    ['conv_group_g_test', 'group', 'g_test'],
    ['conv_buyer_seller', 'direct', 'seller']
  ]) {
    const page = await browser.newPage({ offline: true, serviceWorkers: 'block' });
    await page.route('https://sokohai.com/**', route => route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><html><head></head><body></body></html>'
    }));
    const url = new URL('https://sokohai.com/index.html');
    url.searchParams.set('source', 'android-hybrid');
    url.searchParams.set('conversationId', conversationId);
    url.searchParams.set('otherUserId', expectedId);
    await page.goto(url.toString(), { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      window.__openedChat = null;
      window.skh = { currentUser: { uid: 'test-user' } };
      window.openChatWithUser = (uid, name) => { window.__openedChat = { type: 'direct', id: uid, name }; };
      window.skhChatOpenGroupRow = gid => { window.__openedChat = { type: 'group', id: gid }; };
    });
    await page.addScriptTag({ path: path.join(__dirname, '../js/app/126-push.js') });
    await page.waitForFunction(() => window.__openedChat !== null, { timeout: 5000 });
    const actual = await page.evaluate(() => ({ route: window.__openedChat, query: location.search }));
    assert.equal(actual.route.type, expectedType); checks++;
    assert.equal(actual.route.id, expectedId); checks++;
    assert.ok(!actual.query.includes('conversationId') && !actual.query.includes('otherUserId'), 'consume conversation identifiers after routing'); checks++;
    await page.close();
  }
  console.log(`ANDROID WEBVIEW CHAT PUSH ROUTE: ${checks} passed, 0 failed`);
} finally {
  await browser.close();
}
