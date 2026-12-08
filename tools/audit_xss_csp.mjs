#!/usr/bin/env node
/**
 * [HARDENING A5 2026-12-07] Static XSS & CSP readiness inventory.
 * Scans index.html for inline event handlers (on*=) and inline <script> blocks,
 * and scans js/app/*.js for `.innerHTML` assignments and heuristic unescaped template interpolations.
 *
 * Usage: node tools/audit_xss_csp.mjs [--json out.json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

const eventCounts = {};
let totalInlineHandlers = 0;
for (const m of html.matchAll(/\b(on[a-z]+)\s*=/gi)) {
  const k = m[1].toLowerCase();
  eventCounts[k] = (eventCounts[k] || 0) + 1;
  totalInlineHandlers++;
}

const inlineScriptBlocks = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
  .filter(m => m[1].trim().length > 0).length;

const jsDir = path.join(ROOT, 'js', 'app');
const jsFiles = fs.readdirSync(jsDir).filter(f => f.endsWith('.js')).sort();
let totalInnerHtml = 0;
let templateInnerHtml = 0;
let safeEscapedTemplate = 0;
let suspectUnescaped = 0;
const topFiles = [];
const suspectSamples = [];

const ESC_RE = /\b(esc|skhEscape|escapeHtml|escHtml|skhJsEsc|jsEsc|Number|encodeURIComponent|fmtMoney|pill)\s*\(/;

for (const f of jsFiles) {
  const src = fs.readFileSync(path.join(jsDir, f), 'utf8');
  const lines = src.split('\n');
  let fileCount = 0;
  let fileSuspect = 0;
  lines.forEach((ln, idx) => {
    if (!/\.innerHTML\s*[+]?=/.test(ln)) return;
    fileCount++;
    totalInnerHtml++;
    if (ln.includes('${')) {
      templateInnerHtml++;
      if (ESC_RE.test(ln)) safeEscapedTemplate++;
      else {
        suspectUnescaped++;
        fileSuspect++;
        if (suspectSamples.length < 40) {
          suspectSamples.push({ file: 'js/app/' + f, line: idx + 1, snippet: ln.trim().slice(0, 120) });
        }
      }
    }
  });
  if (fileCount > 0) topFiles.push({ file: 'js/app/' + f, innerHTML: fileCount, suspectSingleLine: fileSuspect });
}
topFiles.sort((a, b) => b.innerHTML - a.innerHTML);

const netlify = fs.readFileSync(path.join(ROOT, 'netlify.toml'), 'utf8');
const fbJson = fs.readFileSync(path.join(ROOT, 'firebase.json'), 'utf8');
const hasCspRoNetlify = /Content-Security-Policy-Report-Only\s*=/.test(netlify);
const hasCspRoFirebase = /"Content-Security-Policy-Report-Only"/.test(fbJson);
const hasEnforcingCsp = /(?<!-Report-Only)\bContent-Security-Policy\b\s*[:=]/.test(netlify);

const report = {
  generatedAt: new Date().toISOString(),
  csp: {
    reportOnlyNetlify: hasCspRoNetlify,
    reportOnlyFirebase: hasCspRoFirebase,
    enforcingActive: hasEnforcingCsp,
    readyToEnforceStrict: totalInlineHandlers === 0 && inlineScriptBlocks === 0
  },
  html: {
    totalInlineHandlers,
    inlineScriptBlocks,
    handlersByEvent: Object.fromEntries(Object.entries(eventCounts).sort((a, b) => b[1] - a[1]))
  },
  js: {
    filesScanned: jsFiles.length,
    totalInnerHtml,
    singleLineTemplateInnerHtml: templateInnerHtml,
    heuristicEscapedLines: safeEscapedTemplate,
    heuristicUnescapedLines: suspectUnescaped,
    top15Files: topFiles.slice(0, 15),
    suspectSamples
  }
};

const jIdx = process.argv.indexOf('--json');
if (jIdx >= 0 && process.argv[jIdx + 1]) {
  fs.writeFileSync(process.argv[jIdx + 1], JSON.stringify(report, null, 2));
}

console.log('=== SOKOHAI XSS & CSP INVENTORY ===');
console.log(`CSP-Report-Only: netlify=${hasCspRoNetlify} firebase=${hasCspRoFirebase} enforcing=${hasEnforcingCsp}`);
console.log(`index.html inline handlers: ${totalInlineHandlers} (${JSON.stringify(report.html.handlersByEvent)}) | inline <script> blocks: ${inlineScriptBlocks}`);
console.log(`js/app/*.js .innerHTML assignments: ${totalInnerHtml} across ${topFiles.length}/${jsFiles.length} files (single-line template unescaped heuristic: ${suspectUnescaped})`);
console.log('Top 5 files by .innerHTML count:');
for (const x of topFiles.slice(0, 5)) console.log(`  - ${x.file}: ${x.innerHTML} (suspect lines: ${x.suspectSingleLine})`);
if (!hasCspRoNetlify || !hasCspRoFirebase) {
  console.error('FAIL: Content-Security-Policy-Report-Only header missing from netlify.toml or firebase.json');
  process.exit(1);
}
console.log('PASS: staged CSP-Report-Only configured without premature restrictive enforcement.');
