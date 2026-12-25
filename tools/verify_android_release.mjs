#!/usr/bin/env node
/* [APK RELEASE 2026-12-24] tools/verify_android_release.mjs — verify a PUBLISHED SokoHai APK.
 *
 * This is the "final test" of the release pipeline: it goes and gets the file that
 * the website's Download button points at, and proves that file is really our app,
 * really signed with our release key, and really the version we advertise.
 *
 *   node tools/verify_android_release.mjs --site https://sokohai.com
 *   node tools/verify_android_release.mjs --apk downloads/sokohai-1.0.0-2.apk --manifest downloads/sokohai-android.json
 *   node tools/verify_android_release.mjs --site https://sokohai.com --json
 *
 * FAIL-CLOSED: every check must pass or the exit code is non-zero. Nothing is
 * "warned about and ignored". Exit codes:
 *   0  verified — the published APK is a signed release build of com.sokohai.app
 *   1  verification FAILED (identity / signature / checksum mismatch, debug build, …)
 *   2  NO RELEASE IS PUBLISHED (manifest missing, or it does not advertise an APK)
 *      — this is the honest state before the owner runs the signing step. It is
 *      reported as "not published", never as "verified".
 *
 * It never uploads, never deploys, never touches Firestore and never writes to
 * the repository. Read-only by design.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { inspectApk, describeApk, PACKAGE_ID } from './apk_inspect.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAX_APK_BYTES = 200 * 1024 * 1024;

const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const opt = (k, d = null) => { const i = args.indexOf(k); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const AS_JSON = has('--json');
const SITE = opt('--site', 'https://sokohai.com');
const LOCAL_APK = opt('--apk');
const LOCAL_MANIFEST = opt('--manifest');
const APK_URL_OVERRIDE = opt('--apk-url');
const EXPECT_SIGNER = opt('--expect-signer-sha256');
const TIMEOUT_MS = Number(opt('--timeout', '120000')) || 120000;

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: String(detail) });
  return !!ok;
};
const out = (s) => { if (!AS_JSON) console.log(s); };

/* ------------------------------------------------------------------ *
 * 1. Load the release manifest (the single source of truth for version,
 *    size, checksum and signer — written by tools/release_android.mjs)
 * ------------------------------------------------------------------ */

async function getText(url, accept) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ac.signal, redirect: 'follow', headers: { accept: accept || 'application/json' } });
    return { status: res.status, ok: res.ok, url: res.url, text: res.ok ? await res.text() : '' };
  } finally { clearTimeout(timer); }
}

async function loadManifest() {
  if (LOCAL_MANIFEST) {
    const p = path.resolve(LOCAL_MANIFEST);
    if (!fs.existsSync(p)) return { error: `manifest not found: ${LOCAL_MANIFEST}` };
    try { return { manifest: JSON.parse(fs.readFileSync(p, 'utf8')), source: p }; }
    catch (e) { return { error: `manifest is not valid JSON: ${e.message}` }; }
  }
  const url = SITE.replace(/\/$/, '') + '/downloads/sokohai-android.json';
  let r;
  try { r = await getText(url); }
  catch (e) { return { error: `could not reach ${url}: ${e.message}` }; }
  if (r.status === 404) return { unpublished: `no release manifest at ${url} (HTTP 404)` };
  if (!r.ok) return { error: `${url} returned HTTP ${r.status}` };
  let manifest;
  try { manifest = JSON.parse(r.text); }
  catch (e) { return { error: `${url} is not valid JSON: ${e.message}` }; }
  return { manifest, source: url };
}

/* ------------------------------------------------------------------ *
 * 2. Get the APK bytes (published URL by default, local file for --apk)
 * ------------------------------------------------------------------ */

async function loadApk(manifest) {
  if (LOCAL_APK) {
    const p = path.resolve(LOCAL_APK);
    if (!fs.existsSync(p)) return { error: `APK not found: ${LOCAL_APK}` };
    return { buf: fs.readFileSync(p), url: `file://${p}`, from: 'local file' };
  }
  let url = APK_URL_OVERRIDE;
  if (!url) {
    if (manifest && manifest.url) url = manifest.url;
    else if (manifest && manifest.file) url = SITE.replace(/\/$/, '') + '/' + String(manifest.file).replace(/^\//, '');
  }
  if (!url) return { unpublished: 'the manifest does not advertise any APK URL' };
  let parsed;
  try { parsed = new URL(url); }
  catch (e) { return { error: `APK URL is not a valid URL: ${url}` }; }
  // A published release must be served over https. The single exception is the
  // loopback interface, so the pipeline can be exercised end-to-end locally and
  // in CI against a throwaway server without weakening the published-URL rule.
  const loopback = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' ||
    parsed.hostname === '::1' || parsed.hostname === '[::1]';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && loopback)) {
    return { error: `APK URL must be https (got ${parsed.protocol}${loopback ? ' on a non-loopback host' : ''})` };
  }

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(parsed.href, { signal: ac.signal, redirect: 'follow' });
    if (!res.ok) return { error: `downloading ${parsed.href} returned HTTP ${res.status}` };
    const final = new URL(res.url);
    const finalLoopback = final.hostname === 'localhost' || final.hostname === '127.0.0.1' ||
      final.hostname === '::1' || final.hostname === '[::1]';
    if (final.protocol !== 'https:' && !(final.protocol === 'http:' && finalLoopback)) {
      return { error: `download redirected to a non-https URL (${res.url})` };
    }
    const declared = Number(res.headers.get('content-length') || 0);
    if (declared > MAX_APK_BYTES) return { error: `APK declares ${declared} bytes, over the ${MAX_APK_BYTES} byte cap` };
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_APK_BYTES) return { error: `APK is ${buf.length} bytes, over the ${MAX_APK_BYTES} byte cap` };
    return { buf, url: res.url, from: 'published URL' };
  } finally { clearTimeout(timer); }
}

/* ------------------------------------------------------------------ *
 * 3. Verify. Every rule below is a hard gate.
 * ------------------------------------------------------------------ */

function verify(manifest, apk) {
  const buf = apk.buf;
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  let info;
  try { info = inspectApk(buf); }
  catch (e) { check('APK is a readable ZIP/APK container', false, e.message); return; }

  check('APK is a readable ZIP/APK container', info.zipMagic, `${buf.length} bytes`);

  // --- identity -------------------------------------------------------
  check(`package id is ${PACKAGE_ID}`, info.packageName === PACKAGE_ID,
    info.packageName ? `found ${info.packageName}` : 'no package attribute in AndroidManifest.xml');

  // --- release build, never debug -------------------------------------
  check('application is not debuggable', info.debuggable === false, `debuggable=${info.debuggable}`);
  const debugCerts = info.certificates.filter((c) => c.isAndroidDebugKey);
  check('not signed with the Android debug key', debugCerts.length === 0,
    debugCerts.length ? 'signer certificate is "CN=Android Debug"' : 'no debug-key signer');

  // --- signature ------------------------------------------------------
  check('signed with APK Signature Scheme v2/v3', info.signed,
    info.signed ? info.certificates.map((c) => c.scheme).join(' + ') : `no signing block (v1 jarSigned=${!!info.jarSigned})`);

  // --- checksum / size, the values the website advertises -------------
  if (manifest && manifest.sha256) {
    check('SHA-256 matches the published manifest', sha256 === String(manifest.sha256).toLowerCase(),
      sha256 === String(manifest.sha256).toLowerCase() ? sha256 : `file ${sha256} != manifest ${manifest.sha256}`);
  } else {
    check('manifest carries a SHA-256 checksum', false, 'no sha256 in the manifest — nothing to verify against');
  }
  if (manifest && Number(manifest.sizeBytes) > 0) {
    check('file size matches the published manifest', buf.length === Number(manifest.sizeBytes),
      buf.length === Number(manifest.sizeBytes) ? `${buf.length} bytes` : `file ${buf.length} != manifest ${manifest.sizeBytes}`);
  } else {
    check('manifest carries the file size', false, 'no sizeBytes in the manifest');
  }

  // --- version, the values the website advertises ---------------------
  if (manifest && manifest.versionCode !== undefined) {
    check('versionCode matches the published manifest', Number(info.versionCode) === Number(manifest.versionCode),
      `apk ${info.versionCode} vs manifest ${manifest.versionCode}`);
  } else {
    check('manifest carries a versionCode', false, 'no versionCode in the manifest');
  }
  if (manifest && manifest.versionName) {
    check('versionName matches the published manifest', info.versionName === manifest.versionName,
      `apk ${info.versionName} vs manifest ${manifest.versionName}`);
  } else {
    check('manifest carries a versionName', false, 'no versionName in the manifest');
  }

  // --- signer identity: the same certificate as every earlier release --
  const expectedSigner = (EXPECT_SIGNER || (manifest && manifest.signerSha256) || '').toLowerCase();
  if (expectedSigner) {
    const match = info.certificates.some((c) => c.sha256.toLowerCase() === expectedSigner);
    check('signer certificate matches the recorded release key', match,
      match ? `${expectedSigner.slice(0, 16)}…` :
        `expected ${expectedSigner.slice(0, 16)}…, got ${info.certificates.map((c) => c.sha256.slice(0, 16)).join(', ') || 'none'}`);
  } else {
    // Without a recorded signer there is no way to prove this is OUR key rather
    // than somebody else's — that is a failure, not a warning.
    check('a release signer certificate is recorded', false,
      'no signerSha256 in the manifest and no --expect-signer-sha256 given');
  }
}

/* ------------------------------------------------------------------ *
 * main
 * ------------------------------------------------------------------ */

async function main() {
  out(`SokoHai Android release verification`);
  out(`  site      : ${SITE}`);
  const m = await loadManifest();
  if (m.error) { out(`\nERROR: ${m.error}`); process.exit(1); }
  if (m.unpublished) {
    out(`\nNOT PUBLISHED: ${m.unpublished}`);
    out(`The website therefore shows "APK not published yet" instead of a download link.`);
    out(`Owner-side step required — see ANDROID-RELEASE.md.`);
    if (AS_JSON) console.log(JSON.stringify({ status: 'unpublished', reason: m.unpublished, results }, null, 2));
    process.exit(2);
  }
  const manifest = m.manifest;
  out(`  manifest  : ${m.source}`);
  out(`  version   : ${manifest.versionName} (versionCode ${manifest.versionCode}), ${manifest.buildType || '?'}`);
  out(`  size      : ${manifest.sizeBytes} bytes`);
  out(`  sha256    : ${manifest.sha256}`);

  const apk = await loadApk(manifest);
  if (apk.error) { out(`\nERROR: ${apk.error}`); process.exit(1); }
  if (apk.unpublished) {
    out(`\nNOT PUBLISHED: ${apk.unpublished}`);
    if (AS_JSON) console.log(JSON.stringify({ status: 'unpublished', reason: apk.unpublished, results }, null, 2));
    process.exit(2);
  }
  out(`  apk       : ${apk.url} (${apk.from}, ${apk.buf.length} bytes)`);

  verify(manifest, apk);

  const failed = results.filter((r) => !r.ok);
  out('');
  for (const r of results) out(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  — ' + r.detail : ''}`);
  out('');
  out(`APK: ${describeApk(inspectApk(apk.buf))}`);

  if (AS_JSON) {
    console.log(JSON.stringify({
      status: failed.length ? 'failed' : 'verified',
      manifestSource: m.source, apkUrl: apk.url, versionName: manifest.versionName,
      versionCode: manifest.versionCode, results
    }, null, 2));
  }
  if (failed.length) {
    out(`\nVERIFICATION FAILED: ${failed.length} of ${results.length} checks failed.`);
    process.exit(1);
  }
  out(`\nVERIFIED: ${manifest.versionName} (versionCode ${manifest.versionCode}) is a signed release build of ${PACKAGE_ID}.`);
  process.exit(0);
}

main().catch((e) => { console.error('verification crashed:', e); process.exit(1); });
