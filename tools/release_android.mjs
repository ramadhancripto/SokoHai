#!/usr/bin/env node
/* [APK RELEASE 2026-12-24] tools/release_android.mjs - build, verify and manifest a SokoHai release APK.
 *
 *   node tools/release_android.mjs --version-name 1.0.1 --version-code 2 [--dry-run]
 *
 * This is the single place that turns a built APK into something the website is
 * allowed to advertise. It is deliberately strict: if any part of the identity
 * cannot be proven, it refuses and writes nothing.
 *
 * GATES (all must pass, otherwise exit 1 and NO manifest is written):
 *   1. the APK is a real ZIP/APK
 *   2. package id == com.sokohai.app
 *   3. versionCode / versionName == the ones requested (and versionCode is
 *      strictly greater than the previously published one)
 *   4. application is NOT debuggable
 *   5. signed with APK Signature Scheme v2/v3 (never the Android debug key)
 *   6. SHA-256 + size recorded from the exact bytes that will be published
 *
 * It never generates a signing key, never invents credentials and never
 * uploads anything. Signing happens in Gradle from the owner's keystore
 * (SKH_RELEASE_* in native-app/build.gradle); publishing happens in
 * .github/workflows/android-release.yml, and only when that key is present.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { inspectApk, describeApk, PACKAGE_ID } from './apk_inspect.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST_REL = 'downloads/sokohai-android.json';
const APP_DIR = path.join(ROOT, 'native-app');

const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const opt = (k, d = null) => { const i = args.indexOf(k); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const DRY = has('--dry-run');
// Override where the release manifest lives. Production always uses
// downloads/sokohai-android.json; the override exists so the versionCode and
// signer-continuity guards can be tested against a throwaway file instead of
// writing a bogus manifest into the real repository.
const MANIFEST_OVERRIDE = opt('--manifest');
const SKIP_GRADLE = has('--apk');           // verify an already-built APK
const APK_ARG = opt('--apk');
const VERSION_NAME = opt('--version-name');
const VERSION_CODE = opt('--version-code');
const SITE = opt('--site', 'https://sokohai.com').replace(/\/$/, '');
const RELEASE_URL = opt('--release-url');   // e.g. https://github.com/.../releases/download/v1.0.1/sokohai-1.0.1-2.apk

const fail = (msg) => { console.error('REFUSED: ' + msg); process.exit(1); };
const say = (m) => console.log(m);

/* ------------------------------------------------------------------ *
 * version
 * ------------------------------------------------------------------ */

function manifestPath() {
  return MANIFEST_OVERRIDE ? path.resolve(MANIFEST_OVERRIDE) : path.join(ROOT, MANIFEST_REL);
}

function previousRelease() {
  const p = manifestPath();
  if (!fs.existsSync(p)) return null;
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return null; }
}

function resolveVersion() {
  let name = VERSION_NAME;
  let code = VERSION_CODE ? Number(VERSION_CODE) : null;
  // Fall back to the git tag (v1.2.3) when nothing was passed.
  if (!name) {
    try {
      const tag = execFileSync('git', ['describe', '--tags', '--exact-match'], { cwd: ROOT, encoding: 'utf8' }).trim();
      const m = tag.match(/^v?(\d+\.\d+\.\d+.*)$/);
      if (m) name = m[1];
    } catch (e) { /* not on a tag */ }
  }
  if (!name) fail('no version: pass --version-name (or tag the commit vX.Y.Z)');
  if (!/^\d+\.\d+\.\d+([0-9A-Za-z._-]*)$/.test(name)) fail(`versionName "${name}" must look like X.Y.Z`);
  if (!code) {
    // CI gives a monotonically increasing run number; otherwise derive from the
    // previous release so a rebuild can never silently reuse a versionCode.
    const fromCi = Number(process.env.GITHUB_RUN_NUMBER || 0);
    const prev = previousRelease();
    code = fromCi || (prev ? Number(prev.versionCode) + 1 : 1);
  }
  if (!Number.isInteger(code) || code < 1) fail(`versionCode "${VERSION_CODE}" must be a positive integer`);
  const prev = previousRelease();
  if (prev && Number(prev.versionCode) >= code) {
    fail(`versionCode ${code} is not greater than the published ${prev.versionCode} ` +
         `(versionCode must increase on every release, or Android will refuse the update)`);
  }
  return { name, code, prev };
}

/* ------------------------------------------------------------------ *
 * build
 * ------------------------------------------------------------------ */

function gradleBuild(name, code) {
  if (SKIP_GRADLE && APK_ARG) return path.resolve(APK_ARG);
  const gradlew = path.join(APP_DIR, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew');
  if (!fs.existsSync(gradlew)) fail('native-app/gradlew not found - is this the SokoHai repository root?');
  if (process.platform !== 'win32') { try { fs.chmodSync(gradlew, 0o755); } catch (e) { /* best effort */ } }

  const signingPresent = !!(process.env.SKH_RELEASE_STORE_FILE && process.env.SKH_RELEASE_STORE_PASSWORD &&
    process.env.SKH_RELEASE_KEY_ALIAS && process.env.SKH_RELEASE_KEY_PASSWORD);
  if (!signingPresent) {
    say('');
    say('SIGNING CREDENTIALS ARE NOT AVAILABLE IN THIS ENVIRONMENT.');
    say('The release APK cannot be signed here, and an unsigned or debug-signed APK is');
    say('never published. Nothing will be written to downloads/.');
    say('');
    say('Owner-side step (run on a machine that has the protected keystore):');
    say('  1. export SKH_RELEASE_STORE_FILE=/path/to/sokohai-release.jks');
    say('     export SKH_RELEASE_STORE_PASSWORD=...   (from the password manager)');
    say('     export SKH_RELEASE_KEY_ALIAS=...');
    say('     export SKH_RELEASE_KEY_PASSWORD=...');
    say('  2. node tools/release_android.mjs --version-name ' + name + ' --version-code ' + code);
    say('  3. upload downloads/sokohai-*.apk as a GitHub Release asset and commit');
    say('     downloads/sokohai-android.json (or run .github/workflows/android-release.yml');
    say('     with the SKH_RELEASE_* repository secrets configured).');
    say('');
    say('Full instructions: ANDROID-RELEASE.md');
    process.exit(3);
  }

  say(`Building release APK (versionName ${name}, versionCode ${code})...`);
  const gradleArgs = [
    ':assembleRelease',
    `-PSKH_VERSION_NAME=${name}`, `-PSKH_VERSION_CODE=${code}`,
    '--no-daemon', '--console=plain'
  ];

  if (process.platform === 'win32') {
    execFileSync(process.env.ComSpec || 'cmd.exe',
      ['/d', '/c', 'call', gradlew, ...gradleArgs],
      { cwd: APP_DIR, stdio: 'inherit' });
  } else {
    execFileSync(gradlew, gradleArgs, { cwd: APP_DIR, stdio: 'inherit' });
  }

  const outDir = path.join(APP_DIR, 'build', 'outputs', 'apk', 'release');
  if (!fs.existsSync(outDir)) fail('no release output directory after assembleRelease');
  const apks = fs.readdirSync(outDir).filter((f) => f.endsWith('.apk') && !f.includes('unsigned'));
  const unsigned = fs.readdirSync(outDir).filter((f) => f.endsWith('.apk') && f.includes('unsigned'));
  const chosen = apks[0] || unsigned[0];
  if (!chosen) fail('assembleRelease produced no APK');
  if (apks.length === 0) fail(`only an UNSIGNED APK was produced (${unsigned[0]}) - the keystore was not applied`);
  return path.join(outDir, chosen);
}

/* ------------------------------------------------------------------ *
 * signer DN (best effort, for the manifest's human-readable field)
 * ------------------------------------------------------------------ */

function signerDn(der) {
  const tmp = path.join(ROOT, '.tmp-signer.der');
  try {
    fs.writeFileSync(tmp, der);
    const s = execFileSync('openssl', ['x509', '-inform', 'DER', '-in', tmp, '-noout', '-subject'],
      { encoding: 'utf8' }).trim();
    const m = s.match(/subject=(.*)/);
    return m ? m[1] : '';
  } catch (e) {
    return der.includes(Buffer.from('Android Debug', 'ascii')) ? 'CN=Android Debug' : 'unknown';
  } finally {
    try { fs.rmSync(tmp, { force: true }); } catch (e) { /* best effort */ }
  }
}

/* ------------------------------------------------------------------ *
 * main
 * ------------------------------------------------------------------ */

function main() {
  const { name, code, prev } = resolveVersion();
  const apkPath = gradleBuild(name, code);

  const buf = fs.readFileSync(apkPath);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  let info;
  try { info = inspectApk(buf); } catch (e) { fail(`cannot read ${apkPath}: ${e.message}`); }

  say('');
  say('APK under test : ' + apkPath);
  say('               ' + describeApk(info));

  // ---- gates -------------------------------------------------------
  if (!info.zipMagic) fail('the file is not a ZIP/APK');
  if (info.packageName !== PACKAGE_ID) fail(`package is ${info.packageName}, expected ${PACKAGE_ID}`);
  if (info.versionName !== name) fail(`APK versionName is ${info.versionName}, requested ${name}`);
  if (Number(info.versionCode) !== code) fail(`APK versionCode is ${info.versionCode}, requested ${code}`);
  if (info.debuggable !== false) fail('the APK is debuggable - a debug build is never published');
  if (!info.signed) fail(`the APK has no APK Signature Scheme v2/v3 block (v1 jarSigned=${!!info.jarSigned}) - it is not signed with the release key`);
  const debugKey = info.certificates.filter((c) => c.isAndroidDebugKey);
  if (debugKey.length) fail('the APK is signed with the Android debug key (CN=Android Debug) - never publish this');

  const signer = info.certificates[0];
  // The whole point of a release pipeline: every release must carry the SAME
  // certificate, otherwise installed apps cannot update.
  if (prev && prev.signerSha256 && prev.signerSha256 !== signer.sha256) {
    fail(`signer certificate changed: published ${prev.signerSha256.slice(0, 16)}..., this build ${signer.sha256.slice(0, 16)}...`);
  }

  const fileName = `sokohai-${name.replace(/[^0-9A-Za-z._-]/g, '')}-${code}.apk`;
  const fileRel = 'downloads/' + fileName;
  const manifest = {
    packageName: info.packageName,
    versionName: name,
    versionCode: code,
    buildType: 'release',
    debuggable: false,
    minSdk: null,
    targetSdk: null,
    file: fileRel,
    url: RELEASE_URL || `${SITE}/${fileRel}`,
    sizeBytes: buf.length,
    sha256,
    signerSha256: signer.sha256,
    signerDn: signerDn(signer.der),
    signingSchemes: [...new Set(info.certificates.map((c) => c.scheme))],
    preparedAt: new Date().toISOString(),
    releaseDate: new Date().toISOString().slice(0, 10)
  };

  say('');
  say('All gates passed.');
  say('  versionName : ' + manifest.versionName + '   versionCode: ' + manifest.versionCode);
  say('  size        : ' + manifest.sizeBytes + ' bytes (' + (manifest.sizeBytes / 1048576).toFixed(2) + ' MB)');
  say('  sha256      : ' + manifest.sha256);
  say('  signer      : ' + manifest.signerDn + '  [' + manifest.signerSha256.slice(0, 16) + '...]');
  say('  schemes     : ' + manifest.signingSchemes.join(', '));

  if (DRY) { say(''); say('--dry-run: nothing written.'); return; }

  // The APK is copied next to the manifest, so a test that redirects the
  // manifest into a temp directory never drops a fixture APK into the repo.
  const manPath = manifestPath();
  const destDir = MANIFEST_OVERRIDE ? path.dirname(manPath) : path.join(ROOT, 'downloads');
  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(apkPath, path.join(destDir, path.basename(fileRel)));
  fs.writeFileSync(manPath, JSON.stringify(manifest, null, 2) + '\n');

  say('');
  say('Wrote ' + fileRel + ' and ' + path.relative(ROOT, manPath));
  say('');
  say('The website reads downloads/sokohai-android.json at load time, so the Download');
  say('button lights up by itself once this manifest is deployed next to the APK.');
  say('If you host the APK on GitHub Releases instead, re-run with');
  say('  --release-url https://github.com/ramadhancripto/SokoHai/releases/download/v' + name + '/' + fileName);
  say('so the manifest points at the published asset.');
}

main();
