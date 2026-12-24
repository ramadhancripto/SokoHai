#!/usr/bin/env node
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { chromium } from 'playwright';

const SRC = fs.readFileSync(new URL('../js/10-pwa-install.js', import.meta.url), 'utf8');
const CSS = fs.readFileSync(new URL('../css/10-admin-dash-polish.css', import.meta.url), 'utf8');
const TEST_APK_URL = 'https://sokohai.com/downloads/sokohai-test-fixture.apk';
const TEST_META = `name="skh-android-apk-url" content="${TEST_APK_URL}" data-version="1.0.0-debug" data-size="29837237" data-build="debug"`;
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A165F) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36';
let pass = 0, fail = 0;
const check = (name, condition) => {
  if (condition) { pass++; console.log('PASS  ' + name); }
  else { fail++; console.log('FAIL  ' + name); }
};

async function jsdomPage({ url = 'https://sokohai.com/', apk = TEST_APK_URL, attrs = 'data-version="1.0.0-debug" data-size="29837237" data-build="debug"', ua = ANDROID, dismissed = false } = {}) {
  const meta = apk === null ? '' : `<meta name="skh-android-apk-url" content="${apk}" ${attrs}>`;
  const dom = new JSDOM(`<!doctype html><html><head>${meta}</head><body><header></header><main id="content"></main></body></html>`,
    { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  Object.defineProperty(w.navigator, 'userAgent', { value: ua, configurable: true });
  w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  if (dismissed) w.localStorage.setItem('sokohai_android_download_dismissed_v2', '1');
  w.eval(SRC);
  await new Promise(resolve => setTimeout(resolve, 30));
  return w;
}

async function shown(options) {
  const w = await jsdomPage(options);
  return !!w.document.getElementById('skhApkDownloadWidget');
}

async function runDownload(response, attrs = 'data-version="1.0.0" data-size="4" data-build="release"') {
  const w = await jsdomPage({ attrs });
  let savedAs = '';
  w.fetch = async () => response;
  Object.defineProperty(w.crypto, 'subtle', { configurable: true, value: { digest: async () => new Uint8Array(32).buffer } });
  w.URL.createObjectURL = () => 'blob:apk-fixture';
  w.URL.revokeObjectURL = () => {};
  const nativeClick = w.HTMLAnchorElement.prototype.click;
  w.HTMLAnchorElement.prototype.click = function () {
    if (this.href === 'blob:apk-fixture') savedAs = this.download;
    else nativeClick.call(this);
  };
  const download = w.document.querySelector('.skh-apk-download');
  download.click();
  await new Promise(resolve => setTimeout(resolve, 30));
  return { w, download, savedAs };
}

async function installBrowserWidget(page) {
  await page.addStyleTag({ content: CSS });
  await page.addScriptTag({ content: SRC });
  await page.waitForTimeout(300);
}

const w = await jsdomPage();
const widget = w.document.getElementById('skhApkDownloadWidget');
check('configured HTTPS APK metadata creates the download widget', !!widget);
check('widget includes a user-clicked HTTPS artifact link', widget?.querySelector('a.skh-apk-download')?.href === TEST_APK_URL);
check('version, exact file size conversion, and debug warning are shown', /Toleo 1\.0\.0-debug · 28\.5 MB/.test(widget?.textContent || '') && /majaribio\/debug/i.test(widget?.textContent || ''));
check('move, dismiss, and restore controls are accessible', !!widget?.querySelector('[aria-label="Hamisha kitufe cha kupakua"]') && !!widget?.querySelector('[aria-label="Ficha kitufe cha kupakua"]') && !!widget?.querySelector('[aria-label="Onyesha tena kitufe cha kupakua SokoHai"]'));
const dismiss = widget?.querySelector('.skh-apk-dismiss');
dismiss?.click();
check('dismiss hides the card and presents a restore control', widget?.querySelector('.skh-apk-card')?.hidden === true && widget?.querySelector('.skh-apk-restore')?.hidden === false);
widget?.querySelector('.skh-apk-restore')?.click();
check('restore brings the download card back', widget?.querySelector('.skh-apk-card')?.hidden === false);
check('the current empty site configuration shows no button', !(await shown({ apk: '' })));
check('a missing APK URL meta tag shows no button', !(await shown({ apk: null })));
check('a missing version or size suppresses the button', !(await shown({ attrs: '' })));
check('plain HTTP is refused', !(await shown({ apk: 'http://sokohai.com/downloads/file.apk' })));
check('a foreign host is refused', !(await shown({ apk: 'https://downloads.example/downloads/file.apk' })));
check('a non-download path is refused', !(await shown({ apk: 'https://sokohai.com/file.apk' })));
check('query-string URLs are refused', !(await shown({ apk: TEST_APK_URL + '?redirect=1' })));
check('Android hybrid WebView does not show its own APK offer', !(await shown({ url: 'https://sokohai.com/index.html?source=android-hybrid' })));
check('desktop browser also receives the configured widget', await shown({ ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131' }));
check('a previously dismissed widget offers restore instead of disappearing permanently', (await jsdomPage({ dismissed: true })).document.querySelector('.skh-apk-restore')?.hidden === false);
check('release metadata is not labelled as a debug build', !/debug/i.test((await jsdomPage({ attrs: 'data-version="2.0.0" data-size="5242880" data-build="release"' })).document.querySelector('#skhApkDownloadWidget')?.textContent || ''));
check('metadata is rendered as text and sanitized', !/[<>]/.test((await jsdomPage({ attrs: 'data-version="<img src=x>" data-size="5242880" data-build="release"' })).document.querySelector('#skhApkDownloadWidget')?.textContent || ''));
check('malformed SHA-256 metadata suppresses the download widget', !(await shown({ attrs: 'data-version="1.0.0" data-size="4" data-sha256="not-a-checksum"' })));
const apkBytes = new Uint8Array([80, 75, 3, 4]);
const apkResponse = { ok: true, body: null, arrayBuffer: async () => apkBytes.buffer };
const completeDownload = await runDownload(apkResponse, `data-version="1.0.0" data-size="4" data-build="release" data-sha256="${'0'.repeat(64)}"`);
check('download streams through the configured checksum and saves the APK filename', completeDownload.savedAs === 'sokohai-test-fixture.apk' && /Upakuaji umekamilika/.test(completeDownload.w.document.querySelector('.skh-apk-status')?.textContent || ''));
check('download reports exact completed progress and clears busy state', completeDownload.w.document.querySelector('.skh-apk-progress')?.value === 100 && !completeDownload.download.hasAttribute('aria-busy'));
const failedDownload = await runDownload({ ok: false });
check('HTTP download failures show a retryable error without a false success', /Upakuaji umeshindikana/.test(failedDownload.w.document.querySelector('.skh-apk-status')?.textContent || '') && !failedDownload.download.hasAttribute('aria-busy'));
const wrongSizeDownload = await runDownload({ ok: true, body: null, arrayBuffer: async () => new Uint8Array([65, 80]).buffer });
check('download size mismatches are rejected', /Upakuaji umeshindikana/.test(wrongSizeDownload.w.document.querySelector('.skh-apk-status')?.textContent || '') && !wrongSizeDownload.savedAs);
const wrongFormatDownload = await runDownload({ ok: true, body: null, arrayBuffer: async () => new Uint8Array([65, 80, 75, 33]).buffer });
check('non-APK payloads are rejected even when their size matches', /Upakuaji umeshindikana/.test(wrongFormatDownload.w.document.querySelector('.skh-apk-status')?.textContent || '') && !wrongFormatDownload.savedAs);
const wrongChecksumDownload = await runDownload(apkResponse, `data-version="1.0.0" data-size="4" data-build="release" data-sha256="${'1'.repeat(64)}"`);
check('checksum mismatches are rejected and reported as a security error', /Faili halijapita ukaguzi wa usalama/.test(wrongChecksumDownload.w.document.querySelector('.skh-apk-status')?.textContent || '') && !wrongChecksumDownload.savedAs);

const browser = await chromium.launch({ args: ['--no-sandbox'] });
try {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await page.route('https://sokohai.com/**', async route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/') {
        await route.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><meta ${TEST_META}><header style="height:64px">SokoHai header</header><main id="content" style="height:1500px">Marketplace content</main><nav id="bottom-nav" style="position:fixed;bottom:0;height:64px;width:100%">Navigation</nav>` });
        return;
      }
      if (url.pathname === '/icon-192.png') {
        await route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/WQ0AAAAASUVORK5CYII=', 'base64') });
        return;
      }
      await route.fulfill({ status: 404, body: 'not found' });
    });
    await page.goto('https://sokohai.com/');
    await installBrowserWidget(page);
    const widgetLocator = page.locator('#skhApkDownloadWidget');
    const downloadLocator = page.locator('.skh-apk-download');
    const moveLocator = page.getByRole('button', { name: 'Hamisha kitufe cha kupakua' });
    const restoreLocator = page.getByRole('button', { name: 'Onyesha tena kitufe cha kupakua SokoHai' });
    check(`${viewport.width}px viewport renders the widget`, await widgetLocator.isVisible());
    check(`${viewport.width}px viewport shows the exact configured version and size`, /Toleo 1\.0.0-debug · 28\.5 MB/.test(await widgetLocator.innerText()));
    check(`${viewport.width}px viewport link href matches configured APK`, await downloadLocator.getAttribute('href') === TEST_APK_URL);
    const initial = await widgetLocator.boundingBox();
    const viewportMetrics = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, navTop: document.querySelector('#bottom-nav').getBoundingClientRect().top }));
    check(`${viewport.width}px widget stays within viewport`, !!initial && initial.x >= 0 && initial.y >= 0 && initial.x + initial.width <= viewportMetrics.width && initial.y + initial.height <= viewportMetrics.height);
    check(`${viewport.width}px default widget clears bottom navigation`, !!initial && initial.y + initial.height <= viewportMetrics.navTop);
    await page.locator('.skh-apk-dismiss').click();
    check(`${viewport.width}px dismiss exposes restore control`, await restoreLocator.isVisible() && !(await page.locator('.skh-apk-card').isVisible()));
    await page.reload();
    await installBrowserWidget(page);
    check(`${viewport.width}px dismiss choice persists across reload with restore available`, await restoreLocator.isVisible());
    await restoreLocator.click();
    check(`${viewport.width}px restore shows download action`, await downloadLocator.isVisible());
    const beforeDrag = await widgetLocator.boundingBox();
    const moveHandle = await moveLocator.boundingBox();
    if (!beforeDrag || !moveHandle) throw new Error('APK download widget or move handle is missing before drag test');
    const startX = moveHandle.x + moveHandle.width / 2;
    const startY = moveHandle.y + moveHandle.height / 2;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(Math.max(8, startX - 70), Math.max(8, startY - 50), { steps: 5 });
    await page.mouse.up();
    const afterDrag = await widgetLocator.boundingBox();
    check(`${viewport.width}px drag handle moves the widget`, !!afterDrag && (Math.abs(afterDrag.x - beforeDrag.x) > 20 || Math.abs(afterDrag.y - beforeDrag.y) > 20));
    await page.reload();
    await installBrowserWidget(page);
    const afterReload = await widgetLocator.boundingBox();
    check(`${viewport.width}px moved position persists across reload`, !!afterReload && !!afterDrag && Math.abs(afterReload.x - afterDrag.x) < 3 && Math.abs(afterReload.y - afterDrag.y) < 3);
    await context.close();
  }
} finally {
  await browser.close();
}

console.log(`ANDROID APK DOWNLOAD WIDGET: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
