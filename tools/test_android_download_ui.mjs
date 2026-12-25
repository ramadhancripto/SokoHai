#!/usr/bin/env node
/* [APK DOWNLOAD UI 2026-12-24] tools/test_android_download_ui.mjs
 *
 * The "Download Android App" card must be honest in every state:
 *   published  -> one real link to the exact APK in downloads/sokohai-android.json,
 *                 with version / size / checksum shown
 *   unpublished-> an explicit message and a DISABLED control, never a dead link
 *   bad manifest-> treated as unpublished (fail-closed), never partially trusted
 *
 * Also asserts the static contracts: the card is in normal document flow (it can
 * never cover content), uses SokoHai green/white, and the built index.html is in
 * sync with the html/ fragments.
 *
 *   node tools/test_android_download_ui.mjs
 */
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = fs.readFileSync(path.join(ROOT, 'js/10-pwa-install.js'), 'utf8');
// The real card markup, taken from the fragment that builds index.html — the test
// exercises the shipped DOM, not a copy of it.
const CARD_HTML = (() => {
  const src = fs.readFileSync(path.join(ROOT, 'html/17-sliders.html'), 'utf8');
  const m = src.match(/<section class="skh-apk-card"[\s\S]*?<\/section>/);
  if (!m) throw new Error('the skh-apk-card markup was not found in html/17-sliders.html');
  return m[0];
})();

let pass = 0, fail = 0;
const check = (n, c, d = '') => {
  if (c) { pass++; console.log('PASS  ' + n); }
  else { fail++; console.log('FAIL  ' + n + (d ? '  — ' + d : '')); }
};

const SHA = 'a'.repeat(64);
const GOOD = {
  packageName: 'com.sokohai.app', versionName: '1.0.1', versionCode: 2, buildType: 'release',
  debuggable: false, file: 'downloads/sokohai-1.0.1-2.apk',
  url: 'https://sokohai.com/downloads/sokohai-1.0.1-2.apk',
  sizeBytes: 4867680, sha256: SHA, signerSha256: 'b'.repeat(64), signerDn: 'CN=SokoHai Release Key',
  signingSchemes: ['v2', 'v3'], preparedAt: '2026-12-24T00:00:00.000Z', releaseDate: '2026-12-24'
};

/**
 * Load the page with a stubbed fetch.
 * @param {object|null} manifest  response body (null => HTTP 404)
 */
async function page({ manifest = null, status = null, url = 'https://sokohai.com/', ua = null, search = '', throwFetch = false } = {}) {
  const dom = new JSDOM(
    `<!doctype html><html><head></head><body>` +
    `<div class="sticky-top-section"><div id="hdr"></div></div>` +
    `<main id="content">${CARD_HTML}</main></body></html>`,
    { url: url + search, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  if (ua) Object.defineProperty(w.navigator, 'userAgent', { value: ua, configurable: true });
  w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  w.fetch = async (u, o) => {
    if (throwFetch) throw new Error('offline');
    if (o && o.method === 'HEAD') return { ok: true, status: 200, json: async () => ({}) };
    const code = status !== null ? status : (manifest ? 200 : 404);
    return {
      ok: code >= 200 && code < 300, status: code,
      json: async () => { if (!manifest) throw new Error('no body'); return manifest; }
    };
  };
  w.eval(SRC);
  await new Promise((r) => setTimeout(r, 60));
  return w;
}

const cardOf = (w) => w.document.getElementById('skhApkCard');
const ctaOf = (w) => w.document.getElementById('skhApkCardCta');
const textOf = (w, id) => (w.document.getElementById(id) || {}).textContent || '';

/* ---------------------------------------------------------------- states -- */

{
  const w = await page({ manifest: GOOD });
  const card = cardOf(w);
  check('published: card leaves the loading state', card.getAttribute('data-skh-apk-state') === 'available');
  const cta = ctaOf(w);
  check('published: the CTA is a real link (not a disabled button)', cta && cta.tagName === 'A');
  check('published: href is exactly the published APK URL',
    cta && cta.getAttribute('href') === GOOD.url, cta && cta.getAttribute('href'));
  check('published: the link does not auto-download (user-initiated only)',
    cta && !cta.hasAttribute('download'));
  check('published: the link is a plain navigation, no javascript: scheme',
    cta && /^https:\/\//.test(cta.getAttribute('href') || ''));
  check('published: version is shown', textOf(w, 'skhApkCardMeta').includes('Toleo 1.0.1'), textOf(w, 'skhApkCardMeta'));
  check('published: file size is shown', textOf(w, 'skhApkCardMeta').includes('4.6 MB'), textOf(w, 'skhApkCardMeta'));
  check('published: versionCode is shown', textOf(w, 'skhApkCardMeta').includes('versionCode 2'));
  check('published: checksum is shown (short form)', textOf(w, 'skhApkCardMeta').includes('SHA-256 aaaaaaaaaaaa'));
  check('published: release date is shown as dd/mm/yyyy', textOf(w, 'skhApkCardMeta').includes('24/12/2026'));
  check('published: signing schemes are shown', textOf(w, 'skhApkCardMeta').includes('saini v2 + v3'));
  check('published: the card is not hidden', !card.hidden);
}

{
  const w = await page({ manifest: null });
  const card = cardOf(w);
  check('unpublished: state is explicit', card.getAttribute('data-skh-apk-state') === 'unavailable');
  check('unpublished: the message says the APK is not available yet',
    /halijatolewa/i.test(textOf(w, 'skhApkCardTitle')) && /haipo bado/i.test(textOf(w, 'skhApkCardText')),
    textOf(w, 'skhApkCardTitle') + ' / ' + textOf(w, 'skhApkCardText'));
  const cta = ctaOf(w);
  check('unpublished: the control is a disabled button, never a link', cta && cta.tagName === 'BUTTON' && cta.disabled);
  check('unpublished: no href anywhere on the card', !card.querySelector('a[href]'));
  check('unpublished: no placeholder/dead URL is invented', !/https?:\/\//.test(card.outerHTML));
}

{
  const w = await page({ manifest: null, status: 500 });
  check('server error: treated as unpublished, not as a crash',
    cardOf(w).getAttribute('data-skh-apk-state') === 'unavailable' && ctaOf(w).disabled);
}

{
  const w = await page({ throwFetch: true });
  check('network failure: treated as unpublished, not as a crash',
    cardOf(w).getAttribute('data-skh-apk-state') === 'unavailable' && ctaOf(w).disabled);
}

/* ------------------------------------------------- fail-closed validation -- */

const badManifests = [
  ['wrong package id', { ...GOOD, packageName: 'com.evil.app' }],
  ['debug buildType', { ...GOOD, buildType: 'debug' }],
  ['debuggable true', { ...GOOD, debuggable: true }],
  ['missing versionName', { ...GOOD, versionName: '' }],
  ['malformed versionName', { ...GOOD, versionName: '<img src=x onerror=1>' }],
  ['versionCode 0', { ...GOOD, versionCode: 0 }],
  ['fractional versionCode', { ...GOOD, versionCode: 1.5 }],
  ['missing size', { ...GOOD, sizeBytes: 0 }],
  ['short checksum', { ...GOOD, sha256: 'abc' }],
  ['non-hex checksum', { ...GOOD, sha256: 'z'.repeat(64) }],
  ['plain http APK url', { ...GOOD, url: 'http://sokohai.com/x.apk' }],
  ['foreign host', { ...GOOD, url: 'https://evil.example/x.apk' }],
  ['not an APK path', { ...GOOD, url: 'https://sokohai.com/x.exe' }],
  ['url with credentials', { ...GOOD, url: 'https://user:pw@sokohai.com/x.apk' }],
  ['javascript: url', { ...GOOD, url: 'javascript:alert(1)' }],
  ['manifest is an array', [GOOD]],
  ['manifest is a string', 'not an object']
];

for (const [label, bad] of badManifests) {
  const w = await page({ manifest: bad });
  const card = cardOf(w);
  check(`fail-closed: ${label} -> unpublished, disabled control`,
    card.getAttribute('data-skh-apk-state') === 'unavailable' && ctaOf(w) && ctaOf(w).disabled && !card.querySelector('a[href]'));
}

{
  const w = await page({ manifest: { ...GOOD, url: '', file: 'downloads/sokohai-1.0.1-2.apk' } });
  check('relative file fallback resolves against the site origin',
    ctaOf(w).getAttribute('href') === 'https://sokohai.com/downloads/sokohai-1.0.1-2.apk');
}
{
  const w = await page({ manifest: { ...GOOD,
    url: 'https://github.com/ramadhancripto/SokoHai/releases/download/v1.0.1/sokohai-1.0.1-2.apk' } });
  check('GitHub release asset URLs are accepted',
    ctaOf(w).getAttribute('href').startsWith('https://github.com/ramadhancripto/SokoHai/releases/download/'));
}

/* ------------------------------------------------------------- contexts -- */

{
  const w = await page({ manifest: GOOD, search: '?source=android-hybrid' });
  check('inside the Android app WebView the card is hidden (no self-download)',
    cardOf(w).hidden === true && !ctaOf(w).getAttribute('href'));
}
{
  const w = await page({ manifest: GOOD, ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131' });
  check('desktop browser still gets the download button',
    cardOf(w).getAttribute('data-skh-apk-state') === 'available' && ctaOf(w).tagName === 'A');
}
{
  const w = await page({ manifest: GOOD, ua: 'Mozilla/5.0 (Linux; Android 14; SM-A165F) Chrome/131 Mobile Safari/537.36' });
  check('Android browser gets the download button',
    cardOf(w).getAttribute('data-skh-apk-state') === 'available' && ctaOf(w).tagName === 'A');
}

/* ------------------------------------------------------------------- XSS -- */

{
  const w = await page({ manifest: { ...GOOD, versionName: '1.0.1', signerDn: '<img src=x onerror=alert(1)>',
    releaseDate: '<script>alert(1)</script>' } });
  const card = cardOf(w);
  check('manifest strings are inserted as text, never as markup',
    !card.querySelector('img') && !card.querySelector('script'));
  check('a hostile releaseDate is dropped rather than rendered',
    !/<script/.test(textOf(w, 'skhApkCardMeta')));
}

/* ------------------------------------------------------- static contracts -- */

{
  const css = fs.readFileSync(path.join(ROOT, 'css/90-android-download.css'), 'utf8');
  check('css: uses the SokoHai green brand colour', /--skh-apk-green:\s*#18A982/i.test(css));
  check('css: the card is never a fixed overlay', !/\.skh-apk-card\s*\{[^}]*position:\s*fixed/.test(css));
  check('css: the card resets position so it cannot cover content',
    /\.skh-apk-card,\s*\.skh-apk-card \*\s*\{\s*position:\s*static/.test(css));
  check('css: touch target is at least 44px tall', /min-height:\s*44px/.test(css));
  check('css: has a mobile breakpoint', /@media \(max-width:\s*720px\)/.test(css));
  check('css: has a small-phone breakpoint', /@media \(max-width:\s*420px\)/.test(css));
  check('css: honours prefers-reduced-motion', /prefers-reduced-motion/.test(css));
  check('css: long text can wrap instead of overflowing', /overflow-wrap:\s*anywhere/.test(css));
}

{
  const head = fs.readFileSync(path.join(ROOT, 'html/00-head.html'), 'utf8');
  check('head: links the download stylesheet', /css\/90-android-download\.css/.test(head));
  const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  check('index.html: contains the download card (fragments are in sync)',
    /id="skhApkCard"/.test(index));
  check('index.html: links the download stylesheet (fragments are in sync)',
    /css\/90-android-download\.css/.test(index));
  check('index.html: no hard-coded APK URL baked into the page',
    !/https?:\/\/[^"'\s<>]+\.apk/.test(index));
}

{
  const js = SRC;
  check('js: reads the release manifest, not a hard-coded URL',
    /downloads\/sokohai-android\.json/.test(js) && !/https?:\/\/[^"'\s]+\.apk/.test(js));
  check('js: refuses non-https APK URLs', /protocol === 'https:'/.test(js));
  check('js: inserts manifest values with textContent (no innerHTML from data)',
    !/innerHTML\s*=\s*(rel|raw|manifest|j)\b/.test(js));
  const handlerStart = js.indexOf("download.addEventListener('click', async function (event)");
  const handlerEnd = handlerStart >= 0
    ? js.indexOf("var move = document.createElement('button')", handlerStart)
    : -1;
  const handler = handlerEnd > handlerStart ? js.slice(handlerStart, handlerEnd) : '';
  const outsideHandler = handlerEnd > handlerStart
    ? js.slice(0, handlerStart) + js.slice(handlerEnd)
    : js;

  check('js: APK save click is restricted to explicit user-initiated download handler',
    handlerStart >= 0 &&
    handlerEnd > handlerStart &&
    /event\.preventDefault\(\)/.test(handler) &&
    /save\.click\(\)/.test(handler) &&
    !/\.click\(\)/.test(outsideHandler) &&
    !/location\.href\s*=/.test(js));
}

console.log(`\nANDROID DOWNLOAD UI: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
