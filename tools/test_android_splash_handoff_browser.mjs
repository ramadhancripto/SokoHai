import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const native = read('native-app/src/main/java/com/sokohai/app/native/ui/web/WebMarketplaceScreen.kt');
const handoff = native.match(/WEB_STARTUP_HANDOFF = """([\s\S]*?)"""\.trimIndent\(\)/)?.[1];
assert.ok(handoff, 'Test uses the actual WebView document-start script');
const head = read('html/00-head.html').match(/<style id="skhBootCloakCss">[\s\S]*?<\/style>\s*<script>[\s\S]*?<\/script>/)?.[0];
const shell = read('html/01-shell.html').split('<div class="app-layout-wrapper">')[0];
assert.ok(head && shell.includes('skhBootSplash'), 'Use the actual web splash and boot cloak');
const origin = 'http://127.0.0.1:5055';
const fixture = `<!doctype html><html><head>${head}<script type="module" src="/startup.mjs"></script></head>
${shell}<main id="skhMain"><h1>Marketplace</h1><button id="browse">Kategoria zote</button></main>
<img src="/slow-image.svg" alt=""><iframe src="/child" hidden></iframe></body></html>`;
const browser = await chromium.launch();

try {
    const page = await browser.newPage({ viewport: { width: 390, height: 840 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const startup = Promise.withResolvers();
    const image = Promise.withResolvers();
    await page.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: fixture });
        if (url.pathname === '/child') {
            return route.fulfill({ contentType: 'text/html', body: '<div id="skhBootSplash">frame content</div>' });
        }
        if (url.pathname === '/startup.mjs') {
            await startup.promise;
            return route.fulfill({ contentType: 'text/javascript', body: 'window.firstScreenInitialized = true;' });
        }
        if (url.pathname === '/slow-image.svg') {
            await image.promise;
            return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>' });
        }
        return route.fulfill({ status: 404 });
    });
    await page.addInitScript({ content: `
        window.handoffSignals = [];
        window.SokoHaiStartup = { postMessage(signal) {
            window.handoffSignals.push([signal, window.firstScreenInitialized, document.readyState]);
        } };
        ${handoff}` });
    try {
        await page.goto(origin, { waitUntil: 'commit' });
        await page.waitForFunction(() => document.getElementById('browse') && !document.getElementById('skhBootSplash'));
        assert.equal(await page.locator('html').evaluate((el) => el.classList.contains('skh-booting')), false);
        assert.deepEqual(await page.evaluate(() => window.handoffSignals), [], 'No handoff before startup scripts run');
        startup.resolve();
        await page.waitForFunction(() => window.handoffSignals.length === 1);
        assert.deepEqual(await page.evaluate(() => window.handoffSignals), [['first-screen', true, 'interactive']]);
        assert.equal(await page.locator('#browse').isVisible(), true);
        assert.equal(await page.frameLocator('iframe').locator('#skhBootSplash').count(), 1, 'Subframes are left alone');
        image.resolve();
        await page.waitForLoadState('load');
        assert.equal(await page.locator('#skhBootSplash').count(), 0, 'The hosted splash cannot return at load');
        assert.deepEqual(errors, []);
    } finally {
        startup.resolve();
        image.resolve();
    }
    const fallback = await browser.newPage();
    await fallback.setContent('<div id="skhBootSplash">web splash</div><main>Marketplace</main>');
    await fallback.evaluate(() => document.documentElement.classList.add('skh-booting'));
    await fallback.evaluate(handoff);
    assert.equal(await fallback.locator('#skhBootSplash').count(), 0);
    assert.equal(await fallback.locator('html').evaluate((el) => el.classList.contains('skh-booting')), false);
    console.log('PASS: WebView handoff removes only the main-frame web splash, waits for startup scripts, does not wait for images, and works without the message object.');
} finally {
    await browser.close();
}
