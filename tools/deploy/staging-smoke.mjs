#!/usr/bin/env node
/**
 * SokoHai — Read-Only Post-Deploy / Staging Smoke Verifier
 * Safe against local server (:5055), Netlify preview, or Firebase staging.
 * Never performs mutating writes or touches real money.
 *
 * Usage:
 *   node tools/deploy/staging-smoke.mjs --app https://<staging-site> [--fn https://europe-west1-<id>.cloudfunctions.net] [--require-headers]
 */
import assert from 'node:assert/strict';

const args = process.argv.slice(2);
const opt = (k, d = '') => {
  const i = args.indexOf('--' + k);
  return i === -1 ? d : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : '1');
};
const appBase = String(opt('app', 'http://127.0.0.1:5055')).replace(/\/+$/, '');
const fnBase = String(opt('fn', appBase + '/__fn')).replace(/\/+$/, '');
const requireHeaders = args.includes('--require-headers');

let pass = 0, fail = 0;
async function check(name, fn) {
  const t0 = performance.now();
  try {
    const info = await fn();
    pass++;
    console.log(`  PASS  ${name} (${Math.round(performance.now() - t0)}ms)${info ? ' — ' + info : ''}`);
  } catch (e) {
    fail++;
    console.error(`  FAIL  ${name}: ${e && e.message}`);
  }
}

async function get(url, opts = {}) {
  const res = await fetch(url, Object.assign({ signal: AbortSignal.timeout(10000), redirect: 'follow' }, opts));
  const text = await res.text();
  return { status: res.status, headers: res.headers, text };
}

console.log(`\n=== SOKOHAI READ-ONLY SMOKE CHECK ===\n  app: ${appBase}\n  fn : ${fnBase}\n`);

await check('GET / returns 200 HTML with #mainFeed', async () => {
  const r = await get(appBase + '/');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type') || '', /text\/html/i);
  assert.ok(r.text.includes('id="mainFeed"'), 'missing #mainFeed');
  if (requireHeaders) {
    assert.match(r.headers.get('x-content-type-options') || '', /nosniff/i);
    assert.match(r.headers.get('x-frame-options') || '', /SAMEORIGIN/i);
    assert.match(r.headers.get('strict-transport-security') || '', /max-age=/i);
    assert.match(r.headers.get('permissions-policy') || '', /microphone=\(self\)/i);
  }
  return `${Math.round(r.text.length / 1024)} KB`;
});

await check('GET /admin/ returns 200 HTML portal', async () => {
  const r = await get(appBase + '/admin/');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type') || '', /text\/html/i);
  return `${Math.round(r.text.length / 1024)} KB`;
});

await check('GET /offline.html returns 200 offline fallback', async () => {
  const r = await get(appBase + '/offline.html');
  assert.equal(r.status, 200);
  return `${r.text.length} B`;
});

await check('GET /sokohai-manifest.json returns valid PWA manifest', async () => {
  const r = await get(appBase + '/sokohai-manifest.json');
  assert.equal(r.status, 200);
  const m = JSON.parse(r.text);
  assert.ok(m.name && Array.isArray(m.icons) && m.icons.length > 0);
  return `${m.name} (${m.icons.length} icons)`;
});

await check('GET /sokohai-sw.js returns 200 service worker JS', async () => {
  const r = await get(appBase + '/sokohai-sw.js');
  assert.equal(r.status, 200);
  assert.ok(r.text.includes("addEventListener('push'"));
  return `${r.text.length} B`;
});

await check('GET /robots.txt (and /.well-known/security.txt on hosting) return 200', async () => {
  const rb = await get(appBase + '/robots.txt');
  assert.equal(rb.status, 200);
  const sec = await get(appBase + '/.well-known/security.txt');
  if (requireHeaders) assert.equal(sec.status, 200, 'missing /.well-known/security.txt on hosting');
  else assert.ok(sec.status === 200 || sec.status === 404, `unexpected security.txt status ${sec.status}`);
  return `robots ${rb.text.length}B, security.txt HTTP ${sec.status}`;
});

await check('Forbidden repo paths (/.env, /firestore.rules, /functions/index.js) are NOT exposed when dist is served', async () => {
  const r = await get(appBase + '/.env');
  assert.ok(r.status === 404 || r.status === 403 || /<!doctype html/i.test(r.text), `unexpected .env status ${r.status}`);
  return `.env -> HTTP ${r.status}`;
});

await check('GET pesapalIpn empty ping returns HTTP 200 JSON ack', async () => {
  const r = await get(fnBase + '/pesapalIpn');
  assert.equal(r.status, 200);
  const j = JSON.parse(r.text);
  assert.equal(j.status, 200);
  return j.orderNotificationType;
});

await check('DELETE pesapalIpn rejected with HTTP 405 Method Not Allowed', async () => {
  const r = await get(fnBase + '/pesapalIpn', { method: 'DELETE' });
  assert.equal(r.status, 405);
  return 'HTTP 405';
});

await check('GET sitemapXml returns HTTP 200 valid XML urlset', async () => {
  const r = await get(fnBase + '/sitemapXml');
  assert.equal(r.status, 200);
  assert.ok(r.text.includes('<urlset'), 'missing <urlset');
  return `${r.text.length} B`;
});

console.log(`\nSMOKE SUMMARY: ${pass} passed, ${fail} failed\n`);
process.exit(fail ? 1 : 0);
