#!/usr/bin/env node
/* [APK RELEASE 2026-12-24] Regression tests for the Android release pipeline.
 *
 * Covers, with REAL bytes (real ZIP, real binary AndroidManifest.xml, real APK
 * Signing Block, real X.509 certificates from OpenSSL):
 *   A. tools/apk_inspect.mjs      — identity + signature facts, both AXML pool encodings
 *   B. tools/verify_android_release.mjs — pass path and every fail-closed path
 *   C. the download path          — the verifier fetches the APK over HTTP, like CI does
 *   D. the unpublished state      — no manifest => exit 2, never "verified"
 *   E. static contracts           — the workflow gates on signing, the website never
 *                                   advertises an APK it cannot prove
 *
 *   node tools/test_android_release_verify.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { inspectApk, PACKAGE_ID } = await import('./apk_inspect.mjs');
const { buildFakeApk, makeCert } = await import('./fixtures/fake-apk.mjs');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log('PASS  ' + name); }
  else { fail++; console.log('FAIL  ' + name + (detail ? '  — ' + detail : '')); }
};

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'skh-release-test-'));
const writeApk = (name, apk) => { const p = path.join(work, name); fs.writeFileSync(p, apk); return p; };
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

const RELEASE_CN = 'SokoHai Release Key';
const DEBUG_CN = 'Android Debug';
const releaseCert = makeCert(RELEASE_CN);
const debugCert = makeCert(DEBUG_CN);
const certsAvailable = !!(releaseCert && debugCert);
if (!certsAvailable) console.log('SKIP  OpenSSL unavailable — certificate-dependent cases will be skipped');

/* ================================================================== *
 * A. apk_inspect — identity facts
 * ================================================================== */

const BASE = { packageName: PACKAGE_ID, versionCode: 2, versionName: '1.0.1', debuggable: false };

for (const poolEncoding of ['compact', 'prefixed']) {
  if (!releaseCert) break;
  const info = inspectApk(buildFakeApk({ ...BASE, certDer: releaseCert, poolEncoding }));
  check(`inspect: ${poolEncoding} string pool -> package`, info.packageName === PACKAGE_ID, String(info.packageName));
  check(`inspect: ${poolEncoding} string pool -> versionCode`, info.versionCode === 2, String(info.versionCode));
  check(`inspect: ${poolEncoding} string pool -> versionName`, info.versionName === '1.0.1', String(info.versionName));
  check(`inspect: ${poolEncoding} string pool -> not debuggable`, info.debuggable === false);
  check(`inspect: ${poolEncoding} string pool -> v2 signature found`, info.signed && info.certificates.length === 1);
}

if (releaseCert) {
  const v3 = inspectApk(buildFakeApk({ ...BASE, certDer: releaseCert, scheme: 'v3' }));
  check('inspect: v3 signing block is read', v3.signed && v3.certificates[0].scheme === 'v3');
  const v2 = inspectApk(buildFakeApk({ ...BASE, certDer: releaseCert, scheme: 'v2' }));
  check('inspect: v2 and v3 carry the same certificate hash',
    v3.certificates[0].sha256 === v2.certificates[0].sha256);
  check('inspect: certificate hash equals the SHA-256 of the DER bytes',
    v2.certificates[0].sha256 === sha256(releaseCert));
  check('inspect: release certificate is not flagged as the Android debug key',
    v2.certificates[0].isAndroidDebugKey === false);
}

if (debugCert) {
  const d = inspectApk(buildFakeApk({ ...BASE, certDer: debugCert }));
  check('inspect: CN=Android Debug certificate is flagged', d.certificates[0].isAndroidDebugKey === true);
}

{
  const d = inspectApk(buildFakeApk({ ...BASE, debuggable: true, certDer: releaseCert }));
  check('inspect: debuggable application is reported', d.debuggable === true);
}
{
  const d = inspectApk(buildFakeApk({ ...BASE, packageName: 'com.evil.app', certDer: releaseCert }));
  check('inspect: a foreign package id is reported as-is', d.packageName === 'com.evil.app');
}
{
  const d = inspectApk(buildFakeApk({ ...BASE, withSignature: false, jarSigned: true }));
  check('inspect: v1-only (JAR) signed APK reports signed=false but jarSigned=true',
    d.signed === false && d.jarSigned === true);
}
{
  const d = inspectApk(buildFakeApk({ notZip: true }));
  check('inspect: a non-ZIP payload is reported, not thrown', d.zipMagic === false && d.signed === false);
}

/* ================================================================== *
 * B + C. verify_android_release — pass path, fail-closed paths, download path
 * ================================================================== */

function manifestFor(apk, info, patch = {}) {
  return {
    packageName: info.packageName, versionName: info.versionName, versionCode: info.versionCode,
    buildType: 'release', file: 'downloads/x.apk', url: null,
    sizeBytes: apk.length, sha256: sha256(apk),
    signerSha256: info.certificates[0] ? info.certificates[0].sha256 : '',
    signerDn: 'CN=' + RELEASE_CN, signingSchemes: ['v2'],
    preparedAt: new Date().toISOString(), releaseDate: '2026-12-24',
    ...patch
  };
}

/**
 * Run the verifier as a child process.
 *
 * Deliberately async: a blocking spawnSync would freeze this process's event
 * loop, and the local HTTP server that serves the fixture release lives in this
 * same process — it could never answer the child, and the download test would
 * hang until its timeout.
 */
function runVerify(argv) {
  return new Promise((resolve) => {
    execFile(process.execPath,
      [path.join(ROOT, 'tools/verify_android_release.mjs'), ...argv, '--json'],
      { encoding: 'utf8', timeout: 120000, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout, stderr) => {
        let json = null;
        try { json = JSON.parse(stdout); } catch (e) { /* non-JSON output */ }
        resolve({ code: err && typeof err.code === 'number' ? err.code : (err ? 1 : 0), json, stderr, stdout });
      });
  });
}
const failedNames = (r) => ((r.json && r.json.results) || []).filter((x) => !x.ok).map((x) => x.name);

if (releaseCert) {
  const goodApk = buildFakeApk({ ...BASE, certDer: releaseCert });
  const goodInfo = inspectApk(goodApk);
  const goodApkPath = writeApk('good.apk', goodApk);
  const goodManPath = path.join(work, 'good.json');
  fs.writeFileSync(goodManPath, JSON.stringify(manifestFor(goodApk, goodInfo), null, 2));

  const ok = await runVerify(['--apk', goodApkPath, '--manifest', goodManPath]);
  check('verify: a correct signed release APK verifies (exit 0)', ok.code === 0,
    `exit ${ok.code}; failed: ${failedNames(ok).join(', ')}`);
  check('verify: every gate reports PASS on the good APK',
    ok.json && ok.json.results.length >= 10 && failedNames(ok).length === 0);

  // Each case: [label, APK options, MANIFEST overrides, gate that must fail].
  // The manifest overrides exist because a mismatch only means something when the
  // manifest and the APK disagree — a manifest derived from the APK itself always
  // agrees, which would make the test vacuous.
  const cases = [
    ['wrong package id', { ...BASE, packageName: 'com.evil.app', certDer: releaseCert }, {},
      'package id is ' + PACKAGE_ID],
    ['debuggable build', { ...BASE, debuggable: true, certDer: releaseCert }, {},
      'application is not debuggable'],
    ['Android debug key', { ...BASE, certDer: debugCert || releaseCert }, {},
      debugCert ? 'not signed with the Android debug key' : null],
    ['unsigned (v1 only)', { ...BASE, withSignature: false, jarSigned: true }, {},
      'signed with APK Signature Scheme v2/v3'],
    // APK says 9.9.9 / versionCode 7, manifest still advertises 1.0.1 / 2.
    ['version mismatch', { ...BASE, versionCode: 7, versionName: '9.9.9', certDer: releaseCert },
      { versionCode: 2, versionName: '1.0.1' }, 'versionCode matches the published manifest'],
    // APK built from a different versionName than the one advertised.
    ['versionName mismatch', { ...BASE, versionName: '1.0.2', certDer: releaseCert },
      { versionName: '1.0.1' }, 'versionName matches the published manifest']
  ];
  for (const [label, opts, patch, expectFailure] of cases) {
    if (label === 'Android debug key' && !debugCert) continue;
    const apk = buildFakeApk(opts);
    const info = inspectApk(apk);
    const ap = writeApk(label.replace(/\W+/g, '-') + '.apk', apk);
    const mp = path.join(work, label.replace(/\W+/g, '-') + '.json');
    fs.writeFileSync(mp, JSON.stringify(manifestFor(apk, info, { ...patch,
      signerSha256: info.certificates[0] ? info.certificates[0].sha256 : '' }), null, 2));
    const r = await runVerify(['--apk', ap, '--manifest', mp]);
    check(`verify: ${label} is REFUSED (exit 1)`, r.code === 1, `exit ${r.code}`);
    if (expectFailure) {
      check(`verify: ${label} names the failed gate`, failedNames(r).includes(expectFailure),
        `failed: ${failedNames(r).join(', ')}`);
    }
  }

  // signer certificate changed (a different key than the published one)
  {
    const other = makeCert('Some Other Key');
    if (other) {
      const apk = buildFakeApk({ ...BASE, certDer: other });
      const info = inspectApk(apk);
      const ap = writeApk('othersigner.apk', apk);
      const mp = path.join(work, 'othersigner.json');
      fs.writeFileSync(mp, JSON.stringify(manifestFor(apk, info,
        { signerSha256: sha256(releaseCert) }), null, 2));
      const r = await runVerify(['--apk', ap, '--manifest', mp]);
      check('verify: a different signer certificate is REFUSED', r.code === 1);
      check('verify: the refused gate is the signer certificate',
        failedNames(r).includes('signer certificate matches the recorded release key'),
        failedNames(r).join(', '));
    }
  }

  // tampered bytes: manifest unchanged, APK modified
  {
    const tampered = Buffer.from(goodApk);
    tampered[tampered.length - 40] ^= 0xff;
    const ap = writeApk('tampered.apk', tampered);
    const r = await runVerify(['--apk', ap, '--manifest', goodManPath]);
    check('verify: a tampered APK is REFUSED', r.code === 1);
    check('verify: tampering is caught by the checksum or identity gates',
      failedNames(r).some((n) => /SHA-256|package id/.test(n)), failedNames(r).join(', '));
  }

  // manifest with no checksum at all must not pass
  {
    const mp = path.join(work, 'nosha.json');
    fs.writeFileSync(mp, JSON.stringify(manifestFor(goodApk, goodInfo, { sha256: '', sizeBytes: 0 }), null, 2));
    const r = await runVerify(['--apk', goodApkPath, '--manifest', mp]);
    check('verify: a manifest without a checksum is REFUSED', r.code === 1);
  }

  // ---- C. the download path: serve the release over HTTP and verify it ----
  const server = http.createServer((req, res) => {
    if (req.url === '/downloads/sokohai-android.json') {
      const m = manifestFor(goodApk, goodInfo, { file: 'downloads/sokohai-1.0.1-2.apk' });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(m));
    } else if (req.url === '/downloads/sokohai-1.0.1-2.apk') {
      res.writeHead(200, { 'content-type': 'application/vnd.android.package-archive', 'content-length': goodApk.length });
      res.end(goodApk);
    } else {
      res.writeHead(404); res.end('not found');
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;

  const dl = await runVerify(['--site', base]);
  check('verify: downloads the published APK over HTTP and verifies it', dl.code === 0,
    `exit ${dl.code}; ${dl.stderr ? dl.stderr.slice(0, 200) : failedNames(dl).join(', ')}`);
  check('verify: the HTTP path checked the SHA-256 of the downloaded bytes',
    !!dl.json && dl.json.results.some((r) => r.name.startsWith('SHA-256') && r.ok));

  // ---- D. unpublished state ----
  const bare = http.createServer((req, res) => { res.writeHead(404); res.end(''); });
  await new Promise((r) => bare.listen(0, '127.0.0.1', r));
  const barePort = bare.address().port;
  const unp = await runVerify(['--site', `http://127.0.0.1:${barePort}`]);
  check('verify: no release manifest => exit 2 (NOT PUBLISHED), never "verified"',
    unp.code === 2 && unp.json && unp.json.status === 'unpublished', `exit ${unp.code}`);
  check('verify: the unpublished state lists zero passed checks as a success',
    unp.json && unp.json.status !== 'verified');

  // A published release must be served over https. (Loopback http is the one
  // documented exception, used by the download test above; a real host is not.)
  const httpUrl = await runVerify(['--apk-url', 'http://sokohai.com/downloads/sokohai-1.0.1-2.apk',
    '--manifest', goodManPath]);
  check('verify: a plain-http APK URL on a real host is REFUSED', httpUrl.code === 1);
  const loopbackOk = await runVerify(['--apk-url', `http://127.0.0.1:${port}/downloads/sokohai-1.0.1-2.apk`,
    '--manifest', goodManPath]);
  check('verify: loopback http is accepted (local/CI pipeline testing)',
    loopbackOk.code === 0, `exit ${loopbackOk.code}`);

  server.close(); bare.close();
}

/* ================================================================== *
 * E. static contracts — nothing may advertise an APK it cannot prove
 * ================================================================== */

{
  const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/android-release.yml'), 'utf8');
  check('workflow: refuses to publish a tag release without signing credentials',
    /Tag release lazima ibe na signing key/.test(wf) && /steps\.signing\.outputs\.available != 'true'/.test(wf));
  check('workflow: never generates a key (no keytool -genkeypair / -genkey)',
    !/keytool[^\n]*-genkey(pair)?/.test(wf));
  check('workflow: runs the verifier against the PUBLISHED asset after upload',
    /verify_android_release\.mjs/.test(wf) && /releases\/download/.test(wf));
  check('workflow: uploads both the APK and the manifest to the same release',
    /downloads\/\*\.apk/.test(wf) && /downloads\/sokohai-android\.json/.test(wf));
  check('workflow: deletes the temporary keystore afterwards',
    /rm -f "\$RUNNER_TEMP\/sokohai-release\.jks"/.test(wf));
}

{
  const rel = fs.readFileSync(path.join(ROOT, 'tools/release_android.mjs'), 'utf8');
  check('release tool: refuses a debug/debuggable APK', /debuggable !== false/.test(rel) && /REFUSED/.test(rel));
  check('release tool: refuses the Android debug key', /isAndroidDebugKey/.test(rel));
  check('release tool: refuses an unsigned APK', /no APK Signature Scheme v2\/v3 block/.test(rel));
  check('release tool: enforces a strictly increasing versionCode', /not greater than the published/.test(rel));
  check('release tool: enforces the same signer certificate as the last release',
    /signer certificate changed/.test(rel));
  check('release tool: never invents signing credentials',
    !/genkeypair|generateKey|createKeystore/.test(rel));
  check('release tool: records sha256 + sizeBytes from the exact bytes published',
    /sha256/.test(rel) && /sizeBytes: buf\.length/.test(rel));
}

{
  const gradle = fs.readFileSync(path.join(ROOT, 'native-app/build.gradle'), 'utf8');
  check('gradle: applicationId is com.sokohai.app', /applicationId\s+"com\.sokohai\.app"/.test(gradle));
  check('gradle: versionCode/versionName are CI-overridable',
    /SKH_VERSION_CODE/.test(gradle) && /SKH_VERSION_NAME/.test(gradle));
  check('gradle: release signing comes from SKH_RELEASE_* only',
    /SKH_RELEASE_STORE_FILE/.test(gradle) && /SKH_RELEASE_KEY_ALIAS/.test(gradle));
}

{
  const pwa = fs.readFileSync(path.join(ROOT, 'js/10-pwa-install.js'), 'utf8');
  check('website: the download UI reads downloads/sokohai-android.json',
    /sokohai-android\.json/.test(pwa));
  check('website: an unpublished release shows an explicit message, not a dead link',
    /haipo bado|not published|hajatolewa/i.test(pwa));
  check('website: no hard-coded APK URL is baked into the source',
    !/https?:\/\/[^"'\s]+\.apk/.test(pwa));
}

/* ================================================================== *
 * F. tools/release_android.mjs — the gates that decide what may be advertised
 * ================================================================== */

function runRelease(argv, env = {}) {
  return new Promise((resolve) => {
    execFile(process.execPath, [path.join(ROOT, 'tools/release_android.mjs'), ...argv],
      { encoding: 'utf8', timeout: 180000, maxBuffer: 8 * 1024 * 1024, env: { ...process.env, ...env } },
      (err, stdout, stderr) => resolve({
        code: err && typeof err.code === 'number' ? err.code : (err ? 1 : 0),
        out: (stdout || '') + (stderr || '')
      }));
  });
}

if (releaseCert) {
  // 1. No signing credentials: must refuse loudly and write nothing.
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skh-rel-'));
    const man = path.join(dir, 'sokohai-android.json');
    const clean = {};
    for (const k of Object.keys(process.env)) if (!k.startsWith('SKH_RELEASE_')) clean[k] = process.env[k];
    const r = await new Promise((resolve) => {
      execFile(process.execPath, [path.join(ROOT, 'tools/release_android.mjs'),
        '--version-name', '1.0.1', '--version-code', '2', '--manifest', man],
        { encoding: 'utf8', timeout: 120000, env: clean },
        (err, stdout, stderr) => resolve({
          code: err && typeof err.code === 'number' ? err.code : (err ? 1 : 0),
          out: (stdout || '') + (stderr || '')
        }));
    });
    check('release tool: refuses without signing credentials (exit 3)', r.code === 3, `exit ${r.code}`);
    check('release tool: prints the owner-side signing step',
      /SIGNING CREDENTIALS ARE NOT AVAILABLE/.test(r.out) && /SKH_RELEASE_STORE_FILE/.test(r.out));
    check('release tool: writes no manifest when it cannot sign', !fs.existsSync(man));
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // 2. A correctly signed release fixture is accepted and manifested.
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skh-rel-'));
    const apkPath = path.join(dir, 'in.apk');
    fs.writeFileSync(apkPath, buildFakeApk({ ...BASE, certDer: releaseCert }));
    const man = path.join(dir, 'sokohai-android.json');
    const r = await runRelease(['--apk', apkPath, '--version-name', '1.0.1', '--version-code', '2', '--manifest', man]);
    check('release tool: accepts a correctly signed release APK (exit 0)', r.code === 0, r.out.slice(-400));
    const m = fs.existsSync(man) ? JSON.parse(fs.readFileSync(man, 'utf8')) : null;
    check('release tool: manifest records packageName', m && m.packageName === PACKAGE_ID);
    check('release tool: manifest records versionName/versionCode', m && m.versionName === '1.0.1' && m.versionCode === 2);
    check('release tool: manifest records the real SHA-256',
      m && m.sha256 === sha256(fs.readFileSync(apkPath)));
    check('release tool: manifest records the real size',
      m && m.sizeBytes === fs.statSync(apkPath).size);
    check('release tool: manifest records the signer certificate',
      m && m.signerSha256 === inspectApk(fs.readFileSync(apkPath)).certificates[0].sha256);
    check('release tool: manifest marks the build as a non-debuggable release',
      m && m.buildType === 'release' && m.debuggable === false);
    check('release tool: the APK is copied next to the manifest',
      fs.existsSync(path.join(dir, 'sokohai-1.0.1-2.apk')));
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // 3. versionCode must strictly increase over the published one.
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skh-rel-'));
    const apkPath = path.join(dir, 'in.apk');
    fs.writeFileSync(apkPath, buildFakeApk({ ...BASE, certDer: releaseCert }));
    const man = path.join(dir, 'sokohai-android.json');
    fs.writeFileSync(man, JSON.stringify({ packageName: PACKAGE_ID, versionName: '1.0.0', versionCode: 5,
      buildType: 'release', signerSha256: inspectApk(fs.readFileSync(apkPath)).certificates[0].sha256 }));
    const r = await runRelease(['--apk', apkPath, '--version-name', '1.0.1', '--version-code', '2', '--manifest', man]);
    check('release tool: refuses a versionCode that is not greater (exit 1)', r.code === 1, `exit ${r.code}`);
    check('release tool: explains why versionCode must increase',
      /not greater than the published/.test(r.out));
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // 4. The signer certificate must stay the same as the published release.
  {
    const other = makeCert('A Different Key');
    if (other) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skh-rel-'));
      const apkPath = path.join(dir, 'in.apk');
      fs.writeFileSync(apkPath, buildFakeApk({ ...BASE, certDer: other }));
      const man = path.join(dir, 'sokohai-android.json');
      fs.writeFileSync(man, JSON.stringify({ packageName: PACKAGE_ID, versionName: '1.0.0', versionCode: 1,
        buildType: 'release', signerSha256: sha256(releaseCert) }));
      const r = await runRelease(['--apk', apkPath, '--version-name', '1.0.1', '--version-code', '2', '--manifest', man]);
      check('release tool: refuses a changed signer certificate (exit 1)', r.code === 1, `exit ${r.code}`);
      check('release tool: names the signer change',
        /signer certificate changed/.test(r.out));
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  // 5. Each identity gate, driven through the real tool.
  {
    const gates = [
      ['wrong package', { ...BASE, packageName: 'com.other.app', certDer: releaseCert }, /expected com\.sokohai\.app/],
      ['debuggable', { ...BASE, debuggable: true, certDer: releaseCert }, /debuggable/],
      ['Android debug key', { ...BASE, certDer: debugCert }, /Android debug key/],
      ['unsigned', { ...BASE, withSignature: false, jarSigned: true }, /no APK Signature Scheme/]
    ];
    for (const [label, opts, re] of gates) {
      if (label === 'Android debug key' && !debugCert) continue;
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skh-rel-'));
      const apkPath = path.join(dir, 'in.apk');
      fs.writeFileSync(apkPath, buildFakeApk(opts));
      const man = path.join(dir, 'sokohai-android.json');
      const r = await runRelease(['--apk', apkPath, '--version-name', '1.0.1', '--version-code', '2', '--manifest', man]);
      check(`release tool: ${label} is REFUSED (exit 1)`, r.code === 1, `exit ${r.code}`);
      check(`release tool: ${label} explains the refusal`, re.test(r.out), r.out.slice(-300));
      check(`release tool: ${label} writes no manifest`, !fs.existsSync(man));
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  // 6. --dry-run verifies everything but writes nothing.
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skh-rel-'));
    const apkPath = path.join(dir, 'in.apk');
    fs.writeFileSync(apkPath, buildFakeApk({ ...BASE, certDer: releaseCert }));
    const man = path.join(dir, 'sokohai-android.json');
    const r = await runRelease(['--apk', apkPath, '--version-name', '1.0.1', '--version-code', '2',
      '--manifest', man, '--dry-run']);
    check('release tool: --dry-run passes the gates (exit 0)', r.code === 0, r.out.slice(-300));
    check('release tool: --dry-run writes nothing', !fs.existsSync(man) && !fs.existsSync(path.join(dir, 'sokohai-1.0.1-2.apk')));
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

fs.rmSync(work, { recursive: true, force: true });
console.log(`\nANDROID RELEASE PIPELINE: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
