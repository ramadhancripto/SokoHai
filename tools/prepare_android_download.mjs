#!/usr/bin/env node
/* [APK DOWNLOAD 2026-12-12] Prepare the website's Android download from a REAL built APK.
 *
 *   node tools/prepare_android_download.mjs --apk <path-to.apk> [--allow-debug] [--dry-run]
 *
 * Validates with the Android SDK tools (aapt + apksigner) before anything is written:
 *   - ZIP/APK magic, package name com.sokohai.app, versionName/versionCode present;
 *   - signature verifies (apksigner verify);
 *   - a debuggable or "CN=Android Debug"-signed APK is REFUSED unless --allow-debug (it is then labelled debug);
 *   - unsigned APKs are always refused (Android cannot install them).
 * Output (local only — nothing is uploaded or deployed):
 *   downloads/sokohai-<versionName>-<versionCode>.apk   versioned (a new release = a new URL, never a stale cache)
 *   downloads/sokohai-android.json      { packageName, versionName, versionCode, buildType, sizeBytes, sha256, ... }
 * tools/build_dist.mjs publishes these two files into dist/ only if size + sha256 still match.
 * The website shows the banner only after the owner sets, in index.html:
 *   <meta name="skh-android-apk-url" content="https://sokohai.com/downloads/sokohai.apk" data-version=".." data-size=".." data-build="..">
 * (printed at the end; this tool never edits index.html and never deploys). */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const ALLOW_DEBUG = args.includes('--allow-debug');
const DRY = args.includes('--dry-run');
const PACKAGE = 'com.sokohai.app';
const fail = (m) => { console.error('REFUSED: ' + m); process.exit(1); };

const apkArg = opt('--apk');
if (!apkArg) fail('usage: --apk <path-to.apk> [--allow-debug] [--dry-run]');
const apk = path.resolve(apkArg);
if (!fs.existsSync(apk)) fail('APK not found: ' + apk);
if (/unsigned/i.test(path.basename(apk))) fail('unsigned APK — sign the release first (SKH_RELEASE_* signing config)');

function buildTools() {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT ||
    (process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : path.join(process.env.HOME || '', 'Android', 'Sdk'));
  const bt = path.join(sdk, 'build-tools');
  if (!fs.existsSync(bt)) fail('Android SDK build-tools not found (set ANDROID_HOME)');
  const v = fs.readdirSync(bt).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop();
  const win = process.platform === 'win32';
  return { aapt: path.join(bt, v, win ? 'aapt.exe' : 'aapt'), apksigner: path.join(bt, v, win ? 'apksigner.bat' : 'apksigner') };
}
// .bat wrappers (apksigner on Windows) need a shell; quote every argument so paths with spaces survive.
const run = (cmd, a) => cmd.endsWith('.bat')
  ? execFileSync(`"${cmd}" ${a.map(x => `"${String(x).replace(/"/g, '')}"`).join(' ')}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], shell: true })
  : execFileSync(cmd, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

const buf = fs.readFileSync(apk);
if (buf.length < 4 || buf.readUInt32LE(0) !== 0x04034b50) fail('not a ZIP/APK file');
const tools = buildTools();

const badging = run(tools.aapt, ['dump', 'badging', apk]);
const pm = badging.match(/^package: name='([^']+)' versionCode='([^']+)' versionName='([^']*)'/m);
if (!pm) fail('aapt could not read the package line');
const [, packageName, versionCode, versionName] = pm;
if (packageName !== PACKAGE) fail(`package is ${packageName}, expected ${PACKAGE}`);
if (!versionName) fail('versionName missing');
const debuggable = /^application-debuggable/m.test(badging);

let certs;
try { certs = run(tools.apksigner, ['verify', '--print-certs', apk]); }
catch (e) { fail('signature does not verify: ' + String(e.stderr || e.message).split('\n')[0]); }
const dn = (certs.match(/certificate DN: (.+)/) || [])[1] || '';
const signerSha256 = (certs.match(/certificate SHA-256 digest: ([0-9a-f]+)/) || [])[1] || '';
const debugSigned = /CN=Android Debug/.test(dn);
const buildType = debuggable || debugSigned ? 'debug' : 'release';
if (buildType === 'debug' && !ALLOW_DEBUG) fail('debug build (debuggable=' + debuggable + ', signer=' + dn + ') — pass --allow-debug only for an explicitly labelled test download');

const manifest = {
  packageName, versionName, versionCode: Number(versionCode), buildType,
  file: `downloads/sokohai-${String(versionName).replace(/[^0-9A-Za-z._-]/g, '')}-${Number(versionCode)}.apk`,
  sizeBytes: buf.length,
  sha256: crypto.createHash('sha256').update(buf).digest('hex'),
  signerSha256, signerDn: dn,
  minSdk: Number((badging.match(/^sdkVersion:'(\d+)'/m) || [])[1] || 0) || null,
  preparedAt: new Date().toISOString(),
  releaseDate: new Date().toISOString().slice(0, 10)
};
console.log(JSON.stringify(manifest, null, 2));
if (DRY) { console.log('\n--dry-run: nothing written.'); process.exit(0); }

fs.mkdirSync(path.join(ROOT, 'downloads'), { recursive: true });
// keep only the current APK locally (older versioned files would otherwise linger in downloads/)
for (const f of fs.readdirSync(path.join(ROOT, 'downloads'))) if (/^sokohai.*\.apk$/.test(f) && 'downloads/' + f !== manifest.file) fs.rmSync(path.join(ROOT, 'downloads', f));
fs.copyFileSync(apk, path.join(ROOT, manifest.file));
fs.writeFileSync(path.join(ROOT, 'downloads', 'sokohai-android.json'), JSON.stringify(manifest, null, 2) + '\n');
const mb = (manifest.sizeBytes / 1048576).toFixed(1);
console.log(`\nWrote ${manifest.file} and downloads/sokohai-android.json (local only; nothing deployed).`);
console.log('To advertise it (owner approval required — goes live with the next site deploy), set in index.html:');
console.log(`  <meta name="skh-android-apk-url" content="https://sokohai.com/${manifest.file}" data-version="${versionName}" data-size="${manifest.sizeBytes}" data-build="${buildType}" data-date="${manifest.releaseDate}">`);
console.log(`(${mb} MB, ${buildType}). tools/build_dist.mjs publishes ONLY a signed release and refuses a meta that points at an APK it did not publish.`);
