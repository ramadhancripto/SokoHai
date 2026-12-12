#!/usr/bin/env node
/**
 * [REPAIR 2026-10 C5] Build the PUBLIC site into dist/ from an allow-list.
 *
 * Netlify previously published the repository root, which exposed server
 * source, seed scripts with credentials, backup rules, reports and three old
 * copies of the app. Only the files the browser actually needs are copied
 * here; everything else stays private. No dependencies, Node >= 18.
 *
 *   node tools/build_dist.mjs            -> builds dist/ (faili kama zilivyo)
 *   node tools/build_dist.mjs --check    -> builds, then fails if a forbidden file slipped in
 *   node tools/build_dist.mjs --minify   -> builds, then minifies the JS+CSS that index.html loads
 *
 * [AWAMU D2 2026-11-08] --minify
 * [85%-PUSH 2026-11-08] CSS imeongezwa kwenye --minify (falsafa ile ile).
 *   Whitespace-only minification ya faili za JS na CSS zinazopakiwa na index.html,
 *   kwa tools/minify_js.mjs (token-preserving — tokeni zote zinabaki zile zile)
 *   na tools/minify_css.mjs (skeleton-preserving — calc(), @media, strings
 *   zinalindwa; `;` zote zinabaki).
 *   - Chanzo (js/, shared/) HAKIGUSWI. Kuandika kunafanyika ndani ya dist/ pekee.
 *   - Mpangilio wa scripts, <script> tags na loading strategy HAVIBADILIKI:
 *     majina ya faili yanabaki yale yale, index.html haibadiliki hata kidogo.
 *   - HAKUNA identifier mangling, HAKUNA syntax transformation, HAKUNA
 *     kupanga upya — kwa sababu token stream inahifadhiwa kwa ujenzi.
 *   - Bila --minify, build ni ile ile ya awali kwa byte.
 *   - acorn hupakiwa kwa lazy import: build ya kawaida haihitaji dependency.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'dist');

const ARGS = process.argv.slice(2);
const WANT_MINIFY = ARGS.includes('--minify');
const WANT_BUNDLE = ARGS.includes('--bundle') || process.env.SKH_BUNDLE === '1';

// Whole directories copied recursively (with per-file filters below).
// [R12] assets/img holds the category photos, the home banner and the logo used by index.html;
// before this they were missing from dist (every category tile fell back on a deploy).
const DIRS = ['css', 'js', 'img', 'vendor', 'shared', 'assets/img', 'assets/badges']; // [SEO 2026-11-21] badges: the seller "Tupo SokoHai" badge
// Single files.
const FILES = [
  'index.html', 'offline.html', 'robots.txt', 'sokohai-manifest.json', 'sokohai-sw.js', 'favicon.ico',
  'icon-192.png', 'icon-512.png', 'assets/sokohai-s-mark.png',
  'fonts/inter.css', 'fonts/sokohai-sw.js',
  '.well-known/security.txt', // [85%-PUSH 2026-11-08] RFC 9116 — ukurasa wa kuripoti dosari.
  '.well-known/assetlinks.json', // [TWA 2026-12-09] Digital Asset Links — inahitajika ili APK ifunguke kama TWA.
  // [LEGAL 2026-11-21] public information pages (static, load signed-out). Netlify serves an existing file before the
  // `/* -> /index.html` rewrite, so these URLs work without a redirect rule.
  'about.html', 'privacy.html', 'terms.html', 'cookies.html', 'refund-policy.html', 'seller-policy.html',
  'community-guidelines.html', 'support.html', 'contact.html',
  'admin/index.html'   // [ADMIN PORTAL 2026-11-21] separate admin application (admin.sokohai.com -> /admin/)
];
// fonts/*.ttf only (fonts/ also holds a retired copy of the whole app).
const FONT_EXT = new Set(['.ttf', '.woff', '.woff2']);

const DENY_NAME = [/\.backup/i, /\.bak$/i, /\.patch$/i, /\.log$/i, /\.md$/i, /\.env/i, /^package(-lock)?\.json$/i,
  /service-account/i, /adminsdk/i, /token\.txt$/i, /auth-.*\.json$/i, /admin-login\.json$/i, /\.mjs\.map$/i];
const ALLOWED_EXT = new Set(['.html', '.css', '.js', '.mjs', '.json', '.png', '.jpg', '.jpeg', '.svg', '.webp', '.gif',
  '.ico', '.ttf', '.woff', '.woff2', '.txt']);

function denied(rel) {
  const base = path.basename(rel);
  if (DENY_NAME.some(r => r.test(base))) return true;
  return !ALLOWED_EXT.has(path.extname(base).toLowerCase());
}
function copyFile(rel) {
  const src = path.join(ROOT, rel);
  if (!fs.existsSync(src)) { console.warn('[dist] missing (skipped):', rel); return 0; }
  if (denied(rel)) return 0;
  const dst = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  return 1;
}
function copyDir(relDir) {
  let n = 0;
  const abs = path.join(ROOT, relDir);
  if (!fs.existsSync(abs)) return 0;
  for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
    const rel = path.join(relDir, ent.name);
    if (ent.name.startsWith('.') || ent.name === 'node_modules') continue;
    if (ent.isDirectory()) n += copyDir(rel);
    else if (ent.isFile()) n += copyFile(rel);
  }
  return n;
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
let count = 0;
for (const d of DIRS) count += copyDir(d);
for (const f of FILES) count += copyFile(f);
for (const f of fs.readdirSync(path.join(ROOT, 'fonts'))) {
  if (FONT_EXT.has(path.extname(f).toLowerCase())) count += copyFile(path.join('fonts', f));
}

// [APK DOWNLOAD 2026-12-12] The Android APK is published ONLY through a manifest written by
// tools/prepare_android_download.mjs (which validates package, signature and build type). The file must match the
// manifest's size + SHA-256 exactly, otherwise nothing is published (never a half-valid download).
const APK_MANIFEST = 'downloads/sokohai-android.json';
function apkReleaseFromManifest() {
  const mPath = path.join(ROOT, APK_MANIFEST);
  if (!fs.existsSync(mPath)) return null;
  let m; try { m = JSON.parse(fs.readFileSync(mPath, 'utf8')); } catch (e) { throw new Error('[dist] invalid ' + APK_MANIFEST + ': ' + e.message); }
  if (m.packageName !== 'com.sokohai.app') throw new Error('[dist] APK manifest packageName must be com.sokohai.app');
  // [APK DOWNLOAD 2026-12-12] public downloads are signed RELEASE builds only (never debug / test-signed).
  if (m.buildType !== 'release' || /CN=Android Debug/.test(String(m.signerDn || ''))) throw new Error('[dist] refusing to publish a non-release APK (' + m.buildType + ')');
  if (!/^downloads\/[A-Za-z0-9._-]+\.apk$/.test(String(m.file || ''))) throw new Error('[dist] APK manifest file must be downloads/<name>.apk');
  const apk = path.join(ROOT, m.file);
  if (!fs.existsSync(apk)) throw new Error('[dist] APK listed in manifest is missing: ' + m.file);
  const buf = fs.readFileSync(apk);
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  if (buf.length !== m.sizeBytes || sha !== m.sha256) throw new Error('[dist] APK does not match its manifest (size/sha256) — rerun tools/prepare_android_download.mjs');
  if (buf.readUInt32LE(0) !== 0x04034b50) throw new Error('[dist] APK is not a ZIP/APK file');
  return m;
}
const APK_RELEASE = apkReleaseFromManifest();
if (APK_RELEASE) {
  for (const rel of [APK_RELEASE.file, APK_MANIFEST]) {
    fs.mkdirSync(path.dirname(path.join(OUT, rel)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, rel), path.join(OUT, rel));
    count++;
  }
  console.log('[dist] Android APK published:', APK_RELEASE.file, APK_RELEASE.versionName, APK_RELEASE.buildType, APK_RELEASE.sizeBytes + ' B');
}
console.log(`[dist] ${count} files -> ${path.relative(ROOT, OUT)}/`);

/* ------------------------------------------------------------------ *
 * [AWAMU D2] Minification — HATUA YA HIARI (--minify) PEKEE
 *
 * Inatumia tools/minify_js.mjs: whitespace-only, token-preserving.
 * Hakuna identifier mangling, hakuna syntax transformation, hakuna
 * mabadiliko ya mpangilio. index.html haibadiliki hata kidogo.
 * ------------------------------------------------------------------ */
if (WANT_MINIFY) {
  let minifier;
  try {
    minifier = await import('./minify_js.mjs');
    await minifier.loadAcorn();
  } catch (e) {
    console.error('[dist] --minify: ' + e.message);
    console.error('[dist] Build ya kawaida (bila --minify) haihitaji dependency hii.');
    process.exit(1);
  }

  const indexBefore = fs.readFileSync(path.join(OUT, 'index.html'));
  const targets = minifier.loadedJs(ROOT).filter((rel) => fs.existsSync(path.join(OUT, rel)));

  let rawBefore = 0, rawAfter = 0, done = 0, tokens = 0;
  const failed = [];

  for (const rel of targets) {
    const abs = path.join(OUT, rel);
    const src = fs.readFileSync(abs, 'utf8');
    try {
      const r = minifier.minifyWhitespace(src, rel);
      fs.writeFileSync(abs, r.code);
      rawBefore += Buffer.byteLength(src);
      rawAfter += Buffer.byteLength(r.code);
      tokens += r.tokens;
      done++;
    } catch (e) {
      failed.push(`${rel}: ${e.message.split('\n')[0]}`);
    }
  }

  const indexAfter = fs.readFileSync(path.join(OUT, 'index.html'));
  if (!indexBefore.equals(indexAfter)) {
    console.error('[dist] HATARI: index.html imebadilika wakati wa minify. Hii haipaswi kutokea.');
    process.exit(1);
  }
  if (failed.length) {
    console.error('[dist] minify imeshindikana kwenye faili:');
    failed.forEach((f) => console.error('   ' + f));
    process.exit(1);
  }

  console.log(`[dist] minify: faili ${done} | token ${tokens.toLocaleString()} | raw ${(rawBefore / 1024).toFixed(0)} KB -> ${(rawAfter / 1024).toFixed(0)} KB ` +
    `(${((1 - rawAfter / rawBefore) * 100).toFixed(1)}% ndogo) | index.html haijabadilika`);

  // [85%-PUSH 2026-11-08] CSS: falsafa ile ile — whitespace/comments pekee.
  // Chanzo (css/, fonts/) HAKIGUSWI; index.html haibadiliki.
  const cssMin = await import('./minify_css.mjs');
  const cssTargets = cssMin.loadedCss(ROOT).filter((rel) => fs.existsSync(path.join(OUT, rel)));
  let cssBefore = 0, cssAfter = 0, cssDone = 0, cssRules = 0;
  const cssFailed = [];
  for (const rel of cssTargets) {
    const abs = path.join(OUT, rel);
    const src = fs.readFileSync(abs, 'utf8');
    try {
      const r = cssMin.minifyCss(src, rel);
      fs.writeFileSync(abs, r.code);
      cssBefore += Buffer.byteLength(src);
      cssAfter += Buffer.byteLength(r.code);
      cssRules += r.rules;
      cssDone++;
    } catch (e) {
      cssFailed.push(`${rel}: ${e.message.split('\n')[0]}`);
    }
  }
  const indexAfterCss = fs.readFileSync(path.join(OUT, 'index.html'));
  if (!indexBefore.equals(indexAfterCss)) {
    console.error('[dist] HATARI: index.html imebadilika wakati wa minify ya CSS. Hii haipaswi kutokea.');
    process.exit(1);
  }
  if (cssFailed.length) {
    console.error('[dist] minify ya CSS imeshindikana kwenye faili:');
    cssFailed.forEach((f) => console.error('   ' + f));
    process.exit(1);
  }
  console.log(`[dist] minify-css: faili ${cssDone} | rules ${cssRules.toLocaleString()} | raw ${(cssBefore / 1024).toFixed(0)} KB -> ${(cssAfter / 1024).toFixed(0)} KB ` +
    `(${((1 - cssAfter / cssBefore) * 100).toFixed(1)}% ndogo) | index.html haijabadilika`);
}

if (process.argv.includes('--check')) {
  const bad = [];
  const forbiddenTop = ['functions', 'tools', 'docs', '_originals', '_old_fonts_project', 'reviews', 'scripts', '_recovery', 'node_modules'];
  (function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, ent.name);
      const rel = path.relative(OUT, abs);
      if (ent.isDirectory()) {
        if (forbiddenTop.includes(rel.split(path.sep)[0])) bad.push(rel);
        if (rel === path.join('fonts', 'js') || rel === path.join('fonts', 'functions') || rel === path.join('assets', 'functions')) bad.push(rel);
        walk(abs);
      } else if (APK_RELEASE && rel.split(path.sep).join('/') === APK_RELEASE.file) {
        /* manifest-validated APK (see apkReleaseFromManifest) */
      } else if (denied(rel) || /seed-|firestore\.rules|firebase\.json|\.firebaserc/.test(rel)) bad.push(rel);
    }
  })(OUT);
  if (!fs.existsSync(path.join(OUT, 'index.html'))) bad.push('index.html missing');
  // [APK DOWNLOAD 2026-12-12] Never advertise an APK that is not actually published in this build.
  {
    const idx = fs.existsSync(path.join(OUT, 'index.html')) ? fs.readFileSync(path.join(OUT, 'index.html'), 'utf8') : '';
    const mm = idx.match(/<meta\s+name="skh-android-apk-url"\s+content="([^"]*)"/);
    const advertised = mm ? mm[1].trim() : '';
    if (advertised) {
      let u = null; try { u = new URL(advertised); } catch (e) { /* invalid */ }
      const rel = u && u.protocol === 'https:' && u.hostname === 'sokohai.com' ? u.pathname.replace(/^\//, '') : null;
      if (!APK_RELEASE || rel !== APK_RELEASE.file || !fs.existsSync(path.join(OUT, rel))) bad.push('skh-android-apk-url advertises an APK that is not published: ' + advertised);
    }
  }
  if (bad.length) { console.error('[dist] FORBIDDEN or missing:', bad); process.exit(1); }
  console.log('[dist] check OK: only public files are present.');

  // [AWAMU D2] Kama --minify ilitumika, --check pia huthibitisha usawa wa token.
  // Hii inafanya `node tools/build_dist.mjs --minify --check` kuwa lango moja
  // linalozuia build yoyote iliyoharibika kusambazwa.
  if (WANT_MINIFY) {
    const { spawnSync } = await import('node:child_process');
    console.log('[dist] uthibitisho wa usawa wa token...');
    const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'verify_minify.mjs')], { stdio: 'inherit' });
    if (r.status !== 0) { console.error('[dist] USAWA UMESHINDWA — usisambaze dist/ hii.'); process.exit(1); }
    // [85%-PUSH 2026-11-08] Uthibitisho wa usawa wa CSS (skeleton kwa skeleton).
    console.log('[dist] uthibitisho wa usawa wa CSS...');
    const rc = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'verify_minify_css.mjs')], { stdio: 'inherit' });
    if (rc.status !== 0) { console.error('[dist] USAWA WA CSS UMESHINDWA — usisambaze dist/ hii.'); process.exit(1); }
  }
}

/* ------------------------------------------------------------------ *
 * [PART 16 PERF] HTTP Request Coalescing (--bundle or SKH_BUNDLE=1)
 *
 * Concatenates contiguous CSS <link> runs (91 -> 1) and contiguous
 * pure ES module / classic <script> runs into content-hashed immutable
 * bundles inside dist/ ONLY (source files untouched; individual files
 * kept in dist/ for /admin/ and dynamic lookups). Every JS bundle is
 * AST-validated with acorn; exact execution order is preserved.
 * ------------------------------------------------------------------ */
if (WANT_BUNDLE) {
  const { parse: acornParse } = await import('acorn');
  const hash10 = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);
  const idxPath = path.join(OUT, 'index.html');
  let html = fs.readFileSync(idxPath, 'utf8');

  const rewriteCssUrls = (css, srcRel) => {
    const srcDir = path.posix.dirname(srcRel.replace(/\\/g, '/'));
    if (srcDir === 'css') return css;
    return css.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (full, q, raw) => {
      const t = raw.trim();
      if (!t || /^(?:data:|https?:|\/\/|\/|#)/i.test(t)) return full;
      const resolved = path.posix.normalize(path.posix.join(srcDir, t));
      const relFromCss = path.posix.relative('css', resolved);
      return `url(${q}${relFromCss}${q})`;
    });
  };

  const isDeferredPrint = (tag) => /\bmedia=["']print["']/i.test(tag) && /\bonload=["']this\.media=['"]all['"]\s*;?["']/i.test(tag);
  const stripNoscript = (s) => s.replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, '');
  const cssBeforeCount = (stripNoscript(html).match(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi) || []).length;
  const jsBeforeCount = (stripNoscript(html).match(/<script\b[^>]*\bsrc=["'][^"']+["'][^>]*><\/script>/gi) || []).length;
  let cssBundleIdx = 0, cssSavedReqs = 0, cssBundleBytes = 0, cssGzipBytes = 0, cssBrotliBytes = 0;

  // Deterministic line-by-line scanner (zero regex backtracking, never touches non-tag HTML or <noscript>).
  const lines = html.split('\n');
  const cssLineRe = /^[ \t]*(<link\b[^>]*rel=["']stylesheet["'][^>]*>)[ \t]*(?:<!--[^>]*-->[ \t]*)*\r?$/;
  const commentOnlyRe = /^[ \t]*(?:<!--(?:(?!-->).)*-->[ \t]*)+\r?$/;
  const blankRe = /^[ \t]*\r?$/;

  const outCssLines = [];
  let inNoscript = false;
  let cssRun = [];
  let cssPendingTrivia = [];

  const flushCssRun = () => {
    if (cssRun.length >= 2) {
      const allDeferred = cssRun.every(x => x.deferred);
      const merged = cssRun.map(({ rel, abs }) => {
        const raw = fs.readFileSync(abs, 'utf8').replace(/^\s*@charset\s+[^;]+;\s*/i, '');
        return `/* ${rel} */\n` + rewriteCssUrls(raw, rel);
      }).join('\n');
      const h = hash10(merged);
      const outRel = `css/sokohai-bundle-${++cssBundleIdx}.${h}.css`;
      fs.writeFileSync(path.join(OUT, outRel), merged);
      cssSavedReqs += cssRun.length - 1;
      cssBundleBytes += Buffer.byteLength(merged);
      cssGzipBytes += zlib.gzipSync(merged, { level: 6 }).length;
      cssBrotliBytes += zlib.brotliCompressSync(merged, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }).length;
      outCssLines.push(allDeferred
        ? `<link rel="stylesheet" href="${outRel}" media="print" onload="this.media='all'">`
        : `<link rel="stylesheet" href="${outRel}">`);
    } else if (cssRun.length === 1) {
      outCssLines.push(cssRun[0].line);
    }
    cssRun = [];
    if (cssPendingTrivia.length) {
      outCssLines.push(...cssPendingTrivia);
      cssPendingTrivia = [];
    }
  };

  for (const line of lines) {
    if (/<noscript\b/i.test(line)) { flushCssRun(); inNoscript = true; }
    if (inNoscript) {
      outCssLines.push(line);
      if (/<\/noscript>/i.test(line)) inNoscript = false;
      continue;
    }
    const m = line.match(cssLineRe);
    if (m) {
      const tag = m[1];
      const hm = tag.match(/\bhref=["']([^"']+)["']/i);
      const deferred = isDeferredPrint(tag);
      const ok = hm && !/^(?:https?:|\/\/)/i.test(hm[1]) && (deferred || !/\b(?:media|id|onload|disabled)\b/i.test(tag));
      const rel = ok ? hm[1].split('?')[0].replace(/^\.?\//, '') : '';
      const abs = rel ? path.join(OUT, rel) : '';
      if (ok && fs.existsSync(abs)) {
        cssPendingTrivia = [];
        cssRun.push({ line, tag, rel, abs, deferred });
        continue;
      }
    }
    if (cssRun.length > 0 && (commentOnlyRe.test(line) || blankRe.test(line))) {
      cssPendingTrivia.push(line);
      continue;
    }
    flushCssRun();
    outCssLines.push(line);
  }
  flushCssRun();

  // 2) Coalesce contiguous local <script src="..."> lines preserving exact execution order
  let modBundleIdx = 0, clsBundleIdx = 0, jsBundleBytes = 0, jsGzipBytes = 0, jsBrotliBytes = 0;

  const inspectModule = (rel, code) => {
    if (!rel.startsWith('js/app/')) return null;
    if (rel === 'js/app/00-bootstrap.js') return null;
    let ast;
    try { ast = acornParse(code, { ecmaVersion: 'latest', sourceType: 'module' }); }
    catch { return null; }
    if (/\bimport\.meta\b/.test(code)) return null;
    const cuts = [];
    const bindings = [];
    let needsBoot = false;
    for (const node of ast.body) {
      if (node.type === 'ExportNamedDeclaration' || node.type === 'ExportDefaultDeclaration' || node.type === 'ExportAllDeclaration') return null;
      if (node.type === 'ImportDeclaration') {
        if (!node.source || node.source.value !== './00-bootstrap.js') return null;
        needsBoot = true;
        cuts.push([node.start, node.end]);
        for (const sp of node.specifiers) {
          if (sp.type === 'ImportSpecifier') bindings.push(`${sp.imported.name}:${sp.local.name}`);
          else if (sp.type === 'ImportDefaultSpecifier') bindings.push(`default:${sp.local.name}`);
          else if (sp.type === 'ImportNamespaceSpecifier') return null;
        }
      }
    }
    // Verify no top-level await or dynamic import()
    let hasTopAwait = false;
    const walk = (n, inFn) => {
      if (!n || typeof n !== 'object') return;
      if (n.type === 'AwaitExpression' && !inFn) { hasTopAwait = true; return; }
      if (n.type === 'ImportExpression') { hasTopAwait = true; return; }
      const nextFn = inFn || /Function|ArrowFunction/.test(n.type || '');
      for (const k of Object.keys(n)) {
        if (k === 'start' || k === 'end' || k === 'loc') continue;
        const v = n[k];
        if (Array.isArray(v)) v.forEach(c => walk(c, nextFn));
        else if (v && typeof v.type === 'string') walk(v, nextFn);
      }
    };
    walk(ast, false);
    if (hasTopAwait) return null;
    // Strip matched import declarations in reverse offset order
    let stripped = code;
    cuts.sort((a, b) => b[0] - a[0]).forEach(([s, e]) => {
      stripped = stripped.slice(0, s) + stripped.slice(e);
    });
    const decl = bindings.length ? `const {${bindings.join(',')}}=__skhBoot;\n` : '';
    return { needsBoot, wrapped: `/* ${rel} */\n(()=>{\n${decl}${stripped}\n})();\n` };
  };

  // Linear line-by-line scanner for <script src="..."></script> (zero HTML ever skipped)
  const scriptLineRe = /^[ \t]*(<script\b[^>]*\bsrc=["'][^"']+["'][^>]*><\/script>)[ \t]*(?:<!--[^>]*-->[ \t]*)*\r?$/;
  const parseScriptTag = (tag, line) => {
    const sm = tag.match(/\bsrc=["']([^"']+)["']/i);
    if (!sm || /^(?:https?:|\/\/)/i.test(sm[1])) return { kind: 'keep', tag, line };
    if (/\b(?:id|onload|onerror|nomodule|async|integrity|crossorigin|data-[a-z0-9-]+)\b/i.test(tag)) return { kind: 'keep', tag, line };
    const rel = sm[1].split('?')[0].replace(/^\.?\//, '');
    if (rel === 'js/00-config.js' || rel === 'js/app/104-ice.env.js') return { kind: 'keep', tag, line };
    const abs = path.join(OUT, rel);
    if (!fs.existsSync(abs)) return { kind: 'keep', tag, line };
    const isMod = /\btype=["']module["']/i.test(tag);
    const isDefer = /\bdefer\b/i.test(tag);
    const code = fs.readFileSync(abs, 'utf8');
    if (isMod) {
      const info = inspectModule(rel, code);
      if (!info) return { kind: 'keep', tag, line };
      return { kind: 'mod', rel, tag, line, info };
    }
    return { kind: isDefer ? 'cls-defer' : 'cls', rel, tag, line, code };
  };

  const outJsLines = [];
  let jsRun = [];
  let jsPendingTrivia = [];
  const flushJsRun = () => {
    if (jsRun.length >= 2) {
      const kind = jsRun[0].kind;
      if (kind === 'mod') {
        const anyBoot = jsRun.some(r => r.info.needsBoot);
        const body = (anyBoot ? `import * as __skhBoot from './00-bootstrap.js';\n` : '') + jsRun.map(r => r.info.wrapped).join('\n');
        acornParse(body, { ecmaVersion: 'latest', sourceType: 'module' });
        const outRel = `js/app/sokohai-mod-${++modBundleIdx}.${hash10(body)}.js`;
        fs.writeFileSync(path.join(OUT, outRel), body);
        jsBundleBytes += Buffer.byteLength(body);
        jsGzipBytes += zlib.gzipSync(body, { level: 6 }).length;
        jsBrotliBytes += zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }).length;
        outJsLines.push(`<script type="module" src="${outRel}"></script>`);
      } else {
        const body = jsRun.map(r => `/* ${r.rel} */\n${r.code}`).join('\n;\n');
        acornParse(body, { ecmaVersion: 'latest', sourceType: 'script' });
        const outRel = `js/sokohai-cls-${++clsBundleIdx}.${hash10(body)}.js`;
        fs.writeFileSync(path.join(OUT, outRel), body);
        jsBundleBytes += Buffer.byteLength(body);
        jsGzipBytes += zlib.gzipSync(body, { level: 6 }).length;
        jsBrotliBytes += zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }).length;
        const deferAttr = kind === 'cls-defer' ? ' defer' : '';
        outJsLines.push(`<script${deferAttr} src="${outRel}"></script>`);
      }
    } else if (jsRun.length === 1) {
      outJsLines.push(jsRun[0].line);
    }
    jsRun = [];
    if (jsPendingTrivia.length) {
      outJsLines.push(...jsPendingTrivia);
      jsPendingTrivia = [];
    }
  };

  let inHtmlComment = false;
  for (const line of outCssLines) {
    if (inHtmlComment) {
      if (jsRun.length > 0) jsPendingTrivia.push(line);
      else outJsLines.push(line);
      if (/-->/.test(line)) inHtmlComment = false;
      continue;
    }
    const sm = line.match(scriptLineRe);
    if (sm) {
      const item = parseScriptTag(sm[1], line);
      if (item.kind === 'keep') {
        flushJsRun();
        outJsLines.push(line);
      } else {
        if (jsRun.length && jsRun[0].kind !== item.kind) flushJsRun();
        jsPendingTrivia = [];
        jsRun.push(item);
      }
      continue;
    }
    if (jsRun.length > 0 && (commentOnlyRe.test(line) || blankRe.test(line))) {
      jsPendingTrivia.push(line);
      continue;
    }
    if (jsRun.length > 0 && /^[ \t]*<!--/.test(line) && !/-->/.test(line)) {
      inHtmlComment = true;
      jsPendingTrivia.push(line);
      continue;
    }
    flushJsRun();
    outJsLines.push(line);
  }
  flushJsRun();
  html = outJsLines.join('\n');

  fs.writeFileSync(idxPath, html);
  const cssAfterCount = (stripNoscript(html).match(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi) || []).length;
  const jsAfterCount = (stripNoscript(html).match(/<script\b[^>]*\bsrc=["'][^"']+["'][^>]*><\/script>/gi) || []).length;
  console.log(`[dist] bundle-css: ${cssBeforeCount} -> ${cssAfterCount} tags (${cssBundleIdx} bundle, -${cssSavedReqs} reqs) | raw ${(cssBundleBytes/1024).toFixed(0)} KB | gzip ${(cssGzipBytes/1024).toFixed(0)} KB | br ${(cssBrotliBytes/1024).toFixed(0)} KB`);
  console.log(`[dist] bundle-js:  ${jsBeforeCount} -> ${jsAfterCount} tags (${modBundleIdx} mod + ${clsBundleIdx} cls bundles, -${jsBeforeCount - jsAfterCount} reqs) | raw ${(jsBundleBytes/1024).toFixed(0)} KB | gzip ${(jsGzipBytes/1024).toFixed(0)} KB | br ${(jsBrotliBytes/1024).toFixed(0)} KB`);
}

/* ------------------------------------------------------------------ *
 * [HARDENING B2 2026-12-07] Deterministic build-derived SW cache version
 * Stamped into dist/sokohai-sw.js ONLY (root sokohai-sw.js untouched).
 * Ensures every content change automatically invalidates old SW caches.
 * ------------------------------------------------------------------ */
{
  const swOut = path.join(OUT, 'sokohai-sw.js');
  if (fs.existsSync(swOut)) {
    const h = crypto.createHash('sha256');
    const manifestFiles = [];
    (function walkSw(dir) {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const abs = path.join(dir, ent.name);
        const rel = path.relative(OUT, abs).replace(/\\/g, '/');
        if (ent.isDirectory()) walkSw(abs);
        else if (rel !== 'sokohai-sw.js' && /\.(?:html|css|js|mjs|json)$/i.test(rel)) manifestFiles.push({ rel, abs });
      }
    })(OUT);
    manifestFiles.sort((a, b) => (a.rel < b.rel ? -1 : 1));
    for (const f of manifestFiles) {
      h.update(f.rel + '\0');
      h.update(fs.readFileSync(f.abs));
    }
    const buildHash = h.digest('hex').slice(0, 12);
    const swSrc = fs.readFileSync(swOut, 'utf8');
    const stamped = swSrc.replace(
      /const VERSION = '([^']+)';/,
      `const VERSION = '$1-${buildHash}';`
    );
    if (stamped !== swSrc) {
      fs.writeFileSync(swOut, stamped);
      console.log(`[dist] sw-version: stamped dist/sokohai-sw.js with build hash ${buildHash}`);
    }
  }
}
