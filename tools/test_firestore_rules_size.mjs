#!/usr/bin/env node
/**
 * [HARDENING A2 2026-12-07] Firestore Security Rules size & complexity guard.
 *
 * Firebase hard limit on rules source file size is 256 KB (262,144 bytes).
 *   - Early warning threshold: 220 KB (225,280 bytes)
 *   - CI failure threshold:    250 KB (256,000 bytes) — leaves 6 KB safety buffer
 * Also checks that critical privacy & deny-all guards remain present.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RULES_PATH = path.join(ROOT, 'firestore.rules');

const WARN_BYTES = 220 * 1024;   // 225,280 B
const FAIL_BYTES = 250 * 1024;   // 256,000 B
const HARD_LIMIT = 256 * 1024;   // 262,144 B (Firebase limit)

const buf = fs.readFileSync(RULES_PATH);
const src = buf.toString('utf8');
const bytes = buf.length;
const lines = src.split('\n').length;
const pct = ((bytes / HARD_LIMIT) * 100).toFixed(1);

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) { pass++; console.log(`  PASS ${name}${detail ? ' — ' + detail : ''}`); }
  else { fail++; console.error(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

console.log(`[firestore.rules size] ${bytes.toLocaleString()} B (${(bytes / 1024).toFixed(1)} KB) / 256.0 KB (${pct}%) · ${lines} lines`);
if (bytes >= WARN_BYTES && bytes < FAIL_BYTES) {
  console.warn(`  WARN firestore.rules exceeds early-warning threshold (${(WARN_BYTES / 1024).toFixed(0)} KB). Refactor repeated helpers before adding new collections.`);
}

check('rules file under Firebase 256 KB hard limit', bytes < HARD_LIMIT, `${(bytes / 1024).toFixed(1)} KB < 256 KB`);
check('rules file under CI 250 KB safety limit', bytes < FAIL_BYTES, `${(bytes / 1024).toFixed(1)} KB < 250 KB`);
check('catch-all deny rule present', /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/.test(src));
check('listingContactKeys helper guards public PII', /function listingContactKeys\(\)/.test(src) && /!request\.resource\.data\.keys\(\)\.hasAny\(listingContactKeys\(\)\)/.test(src));
check('shared transport provider helpers extracted (A2)', /function canCreateProvider\(\)/.test(src) && /function canUpdateProvider\(\)/.test(src));
check('finance_reconcile_reports locked to admin read-only', /match \/finance_reconcile_reports\/\{id\}\s*\{\s*allow read: if isAdmin\(\);\s*allow write: if false;\s*\}/.test(src));

console.log(`FIRESTORE RULES SIZE GUARD: ${pass} passed, ${fail} failed (${(bytes / 1024).toFixed(1)} KB / 256 KB, warn @ 220 KB)`);
process.exit(fail ? 1 : 0);
