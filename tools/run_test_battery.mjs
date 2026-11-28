#!/usr/bin/env node
/* [MASTER 2026-11-27, DEF-011] ISOLATED TEST BATTERY.
 * The audit ran every emulator suite against ONE shared emulator, so suites polluted each other (a suite that signs up
 * a fixed e-mail fails on the second run with EMAIL_EXISTS; one transport suite went 164/2 in batch and 166/0 alone).
 * This runner gives every suite a clean emulator: it wipes Firestore + Auth and reloads firestore.rules before each
 * suite, runs it alone with a timeout, and records the exact summary line and exit code.
 *
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 GCLOUD_PROJECT=demo-sokohai \
 *     node tools/run_test_battery.mjs --kind emulator [--kind static] [--kind browser] [--only a,b] [--out battery.json]
 *
 * kinds: static (tools/test_*.mjs without emulator/browser), emulator, browser (Playwright; needs an app server on
 * SKH_APP_URL — and on :5055 for tools/e2e-emulator/*.cjs — and, without internet access, SKH_FIREBASE_SDK_DIR). Exit 2 from a suite = BLOCKED (never a pass).
 * Nothing here touches production: wiping is refused unless the emulator host is 127.0.0.1/localhost. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const kinds = args.reduce((a, v, i) => (args[i - 1] === '--kind' ? a.concat(v) : a), []);
const only = (opt('--only') || '').split(',').filter(Boolean);
const OUT = opt('--out') || null;
const TIMEOUT = Number(opt('--timeout') || 600) * 1000;
const FS = process.env.FIRESTORE_EMULATOR_HOST || '', AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST || '';
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-sokohai';
const local = (h) => /^(127\.0\.0\.1|localhost):\d+$/.test(h);

function classify(file) {
  const s = fs.readFileSync(file, 'utf8');
  const br = /from 'playwright'|require\('playwright'\)|chromium|require\('\.\/lib\.cjs'\)/.test(s);   // e2e-emulator suites drive Chromium through lib.cjs
  const emu = /FIRESTORE_EMULATOR_HOST|emulators:exec/.test(s);
  return br ? 'browser' : emu ? 'emulator' : 'static';
}
function listSuites() {
  const out = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (!/node_modules|fixtures/.test(e.name)) walk(p); continue; }
    if (/^test_.*\.(mjs|cjs)$/.test(e.name)) out.push(p);
  } };
  walk(path.join(ROOT, 'tools'));
  return out.sort();
}
import { execSync } from 'node:child_process';
/* optional: a local command run before each emulator/browser suite, e.g. one that (re)starts the emulators */
const PRE = process.env.SKH_BATTERY_PRE || '';
async function wipe() {
  if (PRE) { try { execSync(PRE, { stdio: 'ignore', timeout: 180000 }); } catch (e) {} }
  if (!local(FS) || !local(AUTH)) throw new Error('refusing to wipe a non-local emulator: ' + FS + ' / ' + AUTH);
  await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  const rules = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
  const r = await fetch(`http://${FS}/emulator/v1/projects/${PROJECT}:securityRules`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: rules }] } }) });
  if (!r.ok) throw new Error('rules load failed ' + r.status);
}
/* [C-13 2026-11-28] suites that need their own environment inside the battery.
 *  test_delivery_e2e.cjs starts its own static server on 5056 (taken by the battery's local server: EADDRINUSE) —
 *  give it a free port and point it at the already running functions/local-server.js (its documented mode B). */
const SUITE_ENV = {
  'test_delivery_e2e.cjs': { SKH_E2E_PORT: process.env.SKH_E2E_PORT || '5099', SKH_FUNCTIONS_URL: process.env.SKH_DELIVERY_FN_URL || 'http://127.0.0.1:5055/__fn', SKH_APP_ORIGIN: process.env.SKH_DELIVERY_APP_ORIGIN || 'http://127.0.0.1:5055' }
};
function run(file) {
  return new Promise((resolve) => {
    const t0 = Date.now(); let buf = '';
    /* [OD-11 2026-11-28] Business-logic suites drive one test user far faster than any person (e.g. 30 financial calls a
       minute), so with the production limits they fail on RATE_LIMITED instead of on their own assertions (battery
       evidence 28 Nov: 7 suites). They run with the emulator-only switch SKH_RATE_LIMITS=off; the suites below run with
       the limits ENFORCED. SKH_BATTERY_RATE_LIMITS=on enforces everywhere. */
    const ENFORCED = /test_audit_rate_limits|test_auction_winner_payment|test_pricedrop_journey|test_security_oct30/;
    const env = Object.assign({}, process.env, SUITE_ENV[path.basename(file)] || {});
    if (process.env.SKH_BATTERY_RATE_LIMITS !== 'on' && !ENFORCED.test(file)) env.SKH_RATE_LIMITS = 'off'; else delete env.SKH_RATE_LIMITS;
    const ch = spawn(process.execPath, [file], { cwd: ROOT, env });
    const kill = setTimeout(() => { ch.kill('SIGKILL'); }, TIMEOUT);
    ch.stdout.on('data', (d) => { buf += d; }); ch.stderr.on('data', (d) => { buf += d; });
    ch.on('close', (code, sig) => { clearTimeout(kill); resolve({ code: sig === 'SIGKILL' ? 'TIMEOUT' : code, ms: Date.now() - t0, out: buf }); });
  });
}
function summarize(out) {
  const lines = out.split('\n').map((l) => l.trim()).filter(Boolean);
  const re = /(\d+)\s*(passed|pass)\b[^0-9]*(\d+)\s*(failed|fail)\b|PASS:\s*(\d+)\s+FAIL:\s*(\d+)|(\d+)\s*\/\s*(\d+)\s*(scenarios\s*)?PASS/i;
  for (let i = lines.length - 1; i >= 0; i--) { const m = lines[i].match(re); if (m) {
    if (m[1]) return { pass: +m[1], fail: +m[3], line: lines[i].slice(0, 160) };
    if (m[5]) return { pass: +m[5], fail: +m[6], line: lines[i].slice(0, 160) };
    if (m[7]) return { pass: +m[7], fail: +m[8] - +m[7], line: lines[i].slice(0, 160) };
  } }
  return { pass: null, fail: null, line: (lines.reverse().find((l) => /PASS|FAIL|BLOCKED|passed|failed/i.test(l)) || lines[0] || '').slice(0, 160) };
}

const npmTest = fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8');
const suites = listSuites().map((f) => ({ file: path.relative(ROOT, f), kind: classify(f) }))
  .filter((s) => !kinds.length || kinds.includes(s.kind))
  .filter((s) => !only.length || only.some((o) => s.file.includes(o)))
  .filter((s) => !(s.kind === 'static' && npmTest.includes(path.basename(s.file))));   // already covered by `npm test`
const results = [];
for (const s of suites) {
  if (s.kind !== 'static') { try { await wipe(); } catch (e) { results.push({ ...s, status: 'BLOCKED', note: e.message }); console.log('BLOCKED ' + s.file + ' ' + e.message); continue; } }
  const r = await run(path.join(ROOT, s.file));
  const sum = summarize(r.out);
  let status = r.code === 'TIMEOUT' ? 'TIMEOUT' : r.code === 2 ? 'BLOCKED' : r.code === 0 ? 'PASS' : 'FAIL';
  /* [C-13] some suites exit 0 but print a summary with failures (e.g. SUMMARY {"PASS":41,"FAIL":2,"BLOCKED":2}) */
  if (status === 'PASS') { const m = /SUMMARY\s*(\{[^\n]*\})/.exec(r.out); if (m) { try { const j = JSON.parse(m[1]); if (j.FAIL > 0) status = 'FAIL'; else if (j.BLOCKED > 0) status = 'BLOCKED'; } catch (e) {} } }
  results.push({ ...s, status, exit: r.code, ms: r.ms, pass: sum.pass, fail: sum.fail, line: sum.line, tail: status === 'PASS' ? undefined : r.out.split('\n').slice(-12).join('\n').slice(-1500) });
  console.log(`${status.padEnd(7)} ${s.file}  ${sum.pass != null ? sum.pass + '/' + sum.fail : ''}  ${(r.ms / 1000).toFixed(0)}s  ${sum.line}`);
}
const by = (st) => results.filter((r) => r.status === st).length;
console.log(`\nBATTERY: ${results.length} suites — PASS ${by('PASS')}, FAIL ${by('FAIL')}, BLOCKED ${by('BLOCKED')}, TIMEOUT ${by('TIMEOUT')}`);
if (OUT) fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), kinds, results }, null, 1));
process.exit(by('FAIL') || by('TIMEOUT') ? 1 : 0);
