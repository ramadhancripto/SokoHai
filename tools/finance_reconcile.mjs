#!/usr/bin/env node
/* [MASTER M1 2026-11-27] FINANCIAL RECONCILIATION — READ-ONLY.
 * Cross-checks the three money sources the server keeps consistent inside its transactions:
 *   users/{id}.walletBalance  ·  wallet_ledger/*  (server rows: userId + amountTSh, deterministic ids)  ·  escrow_holds/*
 * and the orders those holds belong to. It never writes, never moves money and never "fixes" anything: every
 * finding is for a human (owner / admin) to review.
 *
 * Checks
 *   R1 wallet balance  = sum of the user's ledger rows (userId, amountTSh)            -> BALANCE_MISMATCH
 *   R2 negative wallet balance                                                       -> NEGATIVE_BALANCE
 *   R3 order hold released  <=> release marker wallet_ledger/order_<id>_released        -> RELEASE_WITHOUT_MARKER / MARKER_WITHOUT_RELEASE
 *   R4 the same order both released to the seller and refunded to the buyer          -> RELEASE_AND_REFUND
 *   R5 paid order (paymentVerified / held / completed) without an escrow hold         -> PAID_WITHOUT_HOLD
 *   R6 completed order whose hold is not released                                    -> COMPLETED_NOT_RELEASED
 *   R7 wallet payment hold stuck in state 'debited' (older than --stuck-minutes)       -> WALLET_PAYMENT_STUCK
 *   R8 wallet payment hold amount != its ledger debit                                 -> WALLET_PAYMENT_AMOUNT
 *
 * Usage (emulator):  FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 GCLOUD_PROJECT=demo-sokohai node tools/finance_reconcile.mjs [--json out.json]
 * Production needs the owner's own read credentials AND --production-readonly; it is still read-only.
 * Exit: 0 clean, 1 findings, 2 refused. */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const _req = createRequire(path.join(ROOT, 'functions', 'index.js'));
const { _testing: _finCore } = _req(path.join(ROOT, 'functions', 'finance-reconcile.js'));

// Delegates directly to functions/finance-reconcile.js (single source of truth, zero duplicate engine).
export async function reconcile(db, opts = {}) {
  return _finCore.reconcile(db, opts);
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  const args = process.argv.slice(2);
  const emu = process.env.FIRESTORE_EMULATOR_HOST;
  if (!emu && !args.includes('--production-readonly')) {
    console.error('REFUSED: no FIRESTORE_EMULATOR_HOST. For production add --production-readonly (read-only) with the owner\'s credentials.');
    process.exit(2);
  }
  const require = createRequire(path.join(ROOT, 'functions', 'index.js'));
  const admin = require('firebase-admin');
  if (!admin.apps.length) admin.initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-sokohai' });
  const i = args.indexOf('--stuck-minutes');
  const res = await reconcile(admin.firestore(), { stuckMinutes: i >= 0 ? Number(args[i + 1]) : 60 });
  const j = args.indexOf('--json'); if (j >= 0) fs.writeFileSync(args[j + 1], JSON.stringify(res, null, 1));
  console.log('FINANCE RECONCILIATION (read-only): ' + JSON.stringify(res.counts));
  for (const f of res.findings) console.log('  ' + f.code.padEnd(24) + ' ' + f.ref + ' ' + JSON.stringify(Object.fromEntries(Object.entries(f).filter(([k]) => k !== 'code' && k !== 'ref'))));
  console.log(res.findings.length ? `FINDINGS: ${res.findings.length} ${JSON.stringify(res.byCode)}` : 'CLEAN: no findings');
  process.exit(res.findings.length ? 1 : 0);
}
