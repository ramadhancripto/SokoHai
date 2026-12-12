#!/usr/bin/env node
/* [DOWNLOAD BANNER 2026-12-11] js/10-pwa-install.js — Android APK offer.
 * Requirements: shown only with an owner-configured https://sokohai.com URL; inline (not a fixed overlay);
 * Download is a plain link (no auto-download); X removes it and it stays gone for the session;
 * never shown inside the Android app's own WebView (?source=android-hybrid) or with no/unsafe URL. */
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
const SRC = fs.readFileSync(new URL('../js/10-pwa-install.js', import.meta.url), 'utf8');
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A165F) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36';
let pass = 0, fail = 0;
const check = (n, c) => { if (c) { pass++; console.log('PASS  ' + n); } else { fail++; console.log('FAIL  ' + n); } };

async function page({ url = 'https://sokohai.com/', apk = 'https://sokohai.com/downloads/sokohai.apk', ua = ANDROID, session = null, attrs = '' } = {}) {
  const meta = apk === null ? '' : `<meta name="skh-android-apk-url" content="${apk}"${attrs ? ' ' + attrs : ''}>`;
  const dom = new JSDOM(`<!doctype html><html><head>${meta}</head><body><div class="sticky-top-section"><div id="hdr"></div></div><main id="content"></main></body></html>`,
    { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  Object.defineProperty(w.navigator, 'userAgent', { value: ua, configurable: true });
  w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  if (session) w.sessionStorage.setItem(session[0], session[1]);
  w.eval(SRC);
  // The script waits for DOMContentLoaded (as in a real page); let the jsdom load cycle finish.
  await new Promise(r => setTimeout(r, 30));
  return w;
}
const shown = async (o) => !!(await page(o)).document.getElementById('skhPwaInstallBanner');

let w = await page();
const b = w.document.getElementById('skhPwaInstallBanner');
check('Android + configured HTTPS URL -> banner shown', !!b);
check('banner is inline inside the header section (not a fixed overlay on content)', b && b.parentElement.classList.contains('sticky-top-section'));
const link = b && b.querySelector('a.skh-inst-go');
check('"Download SokoHai App" is a user-clicked link to the exact APK URL (no auto-download)', link && link.textContent === 'Download SokoHai App' && link.href === 'https://sokohai.com/downloads/sokohai.apk' && !link.hasAttribute('download'));
check('honest labelling: marked as debug/test build, not release', /debug/i.test(b.textContent));
const x = b && b.querySelector('button.skh-inst-no');
check('X/close button present with accessible label', x && /Ondoa/.test(x.getAttribute('aria-label') || ''));
x.click();
check('X removes the banner', !w.document.getElementById('skhPwaInstallBanner'));
check('dismissal saved for the session', w.sessionStorage.getItem('sokohai_android_download_dismissed_session') === '1');
check('website content still present and usable after dismiss', !!w.document.getElementById('content'));

check('after dismiss, navigation/reload in same session does NOT re-show', !(await shown({ session: ['sokohai_android_download_dismissed_session', '1'] })));
check('empty URL (current repo default) -> nothing shown, no invented link', !(await shown({ apk: '' })));
check('no meta tag -> nothing shown', !(await shown({ apk: null })));
check('plain http URL refused', !(await shown({ apk: 'http://sokohai.com/x.apk' })));
check('foreign host refused (e.g. old TWA mirror)', !(await shown({ apk: 'https://evil.example/x.apk' })));
check('inside the Android app WebView (?source=android-hybrid) -> not shown', !(await shown({ url: 'https://sokohai.com/index.html?source=android-hybrid' })));
check('desktop browser -> not shown', !(await shown({ ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131' })));

// [APK DOWNLOAD 2026-12-12] version / size / build labelling from the manifest-derived meta attributes.
{
  const note = async (attrs) => (await page({ attrs })).document.querySelector('#skhPwaInstallBanner small')?.textContent || '';
  check('no build metadata -> labelled as test/debug APK', /majaribio\/debug/.test(await note('')));
  const rel = await note('data-version="1.0.0" data-size="4867680" data-build="release"');
  check('release metadata -> version + size shown, no debug label', rel === 'Toleo 1.0.0 · 4.6 MB');
  const dbg = await note('data-version="1.0.0-debug" data-size="29837051" data-build="debug"');
  check('debug metadata -> still labelled debug, plus version + size', /majaribio\/debug/.test(dbg) && dbg.includes('Toleo 1.0.0-debug') && dbg.includes('28.5 MB'));
  const dated = await note('data-version="1.0.0" data-size="4867680" data-build="release" data-date="2026-12-12"');
  check('release date shown (dd/mm/yyyy)', dated === 'Toleo 1.0.0 · 4.6 MB · 12/12/2026');
  check('malformed date ignored', (await note('data-build="release" data-version="1.0.0" data-date="<b>x</b>"')) === 'Toleo 1.0.0');
  const inj = await note('data-version="<img src=x onerror=1>" data-build="release"');
  check('version attribute is sanitised (text only, no markup)', !/[<>]/.test(inj));
}

console.log(`ANDROID DOWNLOAD BANNER: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
