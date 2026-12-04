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
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const round2 = (n) => Math.round(n * 100) / 100;

export async function reconcile(db, { stuckMinutes = 60, now = Date.now() } = {}) {
  const findings = [];
  const add = (code, ref, detail) => findings.push({ code, ref, ...detail });
  const [users, ledger, holds, orders] = await Promise.all(['users', 'wallet_ledger', 'escrow_holds', 'orders'].map((c) => db.collection(c).get()));
  const ledgerById = new Map(ledger.docs.map((d) => [d.id, d.data() || {}]));

  // R1 / R2
  const sums = new Map();
  for (const [, r] of ledgerById) { if (r.userId && r.amountTSh != null) sums.set(r.userId, round2((sums.get(r.userId) || 0) + num(r.amountTSh))); }
  for (const u of users.docs) {
    const bal = round2(num((u.data() || {}).walletBalance));
    const sum = round2(sums.get(u.id) || 0);
    if (bal < 0) add('NEGATIVE_BALANCE', 'users/' + u.id, { balance: bal });
    if (Math.abs(bal - sum) > 0.009) add('BALANCE_MISMATCH', 'users/' + u.id, { balance: bal, ledgerSum: sum, difference: round2(bal - sum) });
  }
  for (const [uid, sum] of sums) if (!users.docs.some((u) => u.id === uid)) add('LEDGER_FOR_MISSING_USER', 'users/' + uid, { ledgerSum: sum });

  // R3 / R4 / R6
  const orderById = new Map(orders.docs.map((d) => [d.id, d.data() || {}]));
  for (const h of holds.docs) {
    const hd = h.data() || {};
    if (h.id.indexOf('order_') === 0) {
      const oid = h.id.slice(6);
      const marker = ledgerById.has('order_' + oid + '_released');
      // a refund to the buyer (dispute or cancellation) also consumes the hold: deterministic ids contain the order id
      const idRe = new RegExp('(^|_)' + oid.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(_|$)');
      const refunded = [...ledgerById.keys()].some((k) => idRe.test(k) && /refund|dispute/i.test(k + ' ' + String(ledgerById.get(k).type || '')) && num(ledgerById.get(k).amountTSh) > 0 && ledgerById.get(k).userId === hd.payerUid);
      if (hd.released === true && !marker && !refunded) add('RELEASE_WITHOUT_MARKER', 'escrow_holds/' + h.id, { orderId: oid });
      if (marker && hd.released !== true) add('MARKER_WITHOUT_RELEASE', 'escrow_holds/' + h.id, { orderId: oid });
      if (marker && refunded) add('RELEASE_AND_REFUND', 'orders/' + oid, {});
      const o = orderById.get(oid);
      if (o && o.status === 'completed' && hd.released !== true && !refunded) add('COMPLETED_NOT_RELEASED', 'orders/' + oid, {});
    }
    // R7 / R8
    if (h.id.indexOf('wltpay_') === 0) {
      const at = Date.parse(hd.updatedAt || hd.createdAt || '') || 0;
      if (hd.state === 'debited' && at && now - at > stuckMinutes * 60000) add('WALLET_PAYMENT_STUCK', 'escrow_holds/' + h.id, { minutes: Math.round((now - at) / 60000) });
      const lr = ledgerById.get(h.id);
      if (lr && Math.abs(num(lr.amountTSh) + num(hd.amount)) > 0.009) add('WALLET_PAYMENT_AMOUNT', 'escrow_holds/' + h.id, { hold: num(hd.amount), ledger: num(lr.amountTSh) });
    }
  }
  // R5
  for (const [oid, o] of orderById) {
    const paid = o.paymentVerified === true || ['held', 'shipped', 'delivered', 'completed'].indexOf(String(o.status || '')) !== -1;
    if (paid && !holds.docs.some((h) => h.id === 'order_' + oid)) add('PAID_WITHOUT_HOLD', 'orders/' + oid, { status: o.status || null });
  }
  return {
    counts: { users: users.size, ledgerRows: ledger.size, holds: holds.size, orders: orders.size },
    findings,
    byCode: findings.reduce((a, f) => { a[f.code] = (a[f.code] || 0) + 1; return a; }, {})
  };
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
