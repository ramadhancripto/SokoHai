/**
 * [HARDENING D1 2026-12-07] Financial Reconciliation — Shared Read-Only Core & Daily Schedule.
 *
 * Single source of truth used by BOTH:
 *   1. `tools/finance_reconcile.mjs` (CLI read-only check)
 *   2. `financeReconcileDaily` (scheduled Cloud Function, 02:00 EAT daily, europe-west1)
 *
 * STRICT INVARIANT:
 *   - 100% READ-ONLY with respect to all financial collections (`users`, `wallet_ledger`,
 *     `escrow_holds`, `orders`). NEVER adjusts balances, NEVER moves money, NEVER repairs rows.
 *   - Writes ONLY operational/audit records:
 *       * `finance_reconcile_reports/{YYYY-MM-DD}` (idempotent deterministic doc per UTC/EAT day)
 *       * `system_jobs/financeReconcile` (heartbeat for `adminMoneyWatch`)
 *       * `audit_events/*` (append-only trail when discrepancies are found or clean run logged)
 *       * `notifications/finrec_{YYYY-MM-DD}_{adminUid}` (idempotent admin alert on discrepancy)
 */
'use strict';

const admin = require('firebase-admin');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const logger = require('firebase-functions/logger');

const REGION = 'europe-west1';
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Pure read-only reconciliation checks R1–R8 across `users`, `wallet_ledger`,
 * `escrow_holds`, and `orders`.
 */
async function reconcile(db, { stuckMinutes = 60, now = Date.now() } = {}) {
  const findings = [];
  const add = (code, ref, detail) => findings.push(Object.assign({ code, ref }, detail));
  const [users, ledger, holds, orders] = await Promise.all(
    ['users', 'wallet_ledger', 'escrow_holds', 'orders'].map((c) => db.collection(c).get())
  );
  const ledgerById = new Map(ledger.docs.map((d) => [d.id, d.data() || {}]));

  // R1 / R2: walletBalance == sum(wallet_ledger.amountTSh) and non-negative
  const sums = new Map();
  for (const [, r] of ledgerById) {
    if (r.userId && r.amountTSh != null) {
      sums.set(r.userId, round2((sums.get(r.userId) || 0) + num(r.amountTSh)));
    }
  }
  const userIds = new Set();
  for (const u of users.docs) {
    userIds.add(u.id);
    const bal = round2(num((u.data() || {}).walletBalance));
    const sum = round2(sums.get(u.id) || 0);
    if (bal < 0) add('NEGATIVE_BALANCE', 'users/' + u.id, { balance: bal });
    if (Math.abs(bal - sum) > 0.009) {
      add('BALANCE_MISMATCH', 'users/' + u.id, { balance: bal, ledgerSum: sum, difference: round2(bal - sum) });
    }
  }
  for (const [uid, sum] of sums) {
    if (!userIds.has(uid)) add('LEDGER_FOR_MISSING_USER', 'users/' + uid, { ledgerSum: sum });
  }

  // R3 / R4 / R6 / R7 / R8: escrow_holds consistency
  const orderById = new Map(orders.docs.map((d) => [d.id, d.data() || {}]));
  const holdIdSet = new Set(holds.docs.map((h) => h.id));
  for (const h of holds.docs) {
    const hd = h.data() || {};
    if (h.id.indexOf('order_') === 0) {
      const oid = h.id.slice(6);
      const marker = ledgerById.has('order_' + oid + '_released');
      const idRe = new RegExp('(^|_)' + oid.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(_|$)');
      const refunded = [...ledgerById.keys()].some((k) =>
        idRe.test(k)
        && /refund|dispute/i.test(k + ' ' + String(ledgerById.get(k).type || ''))
        && num(ledgerById.get(k).amountTSh) > 0
        && ledgerById.get(k).userId === hd.payerUid
      );
      if (hd.released === true && !marker && !refunded) add('RELEASE_WITHOUT_MARKER', 'escrow_holds/' + h.id, { orderId: oid });
      if (marker && hd.released !== true) add('MARKER_WITHOUT_RELEASE', 'escrow_holds/' + h.id, { orderId: oid });
      if (marker && refunded) add('RELEASE_AND_REFUND', 'orders/' + oid, {});
      const o = orderById.get(oid);
      if (o && o.status === 'completed' && hd.released !== true && !refunded) add('COMPLETED_NOT_RELEASED', 'orders/' + oid, {});
    }
    if (h.id.indexOf('wltpay_') === 0) {
      const at = Date.parse(hd.updatedAt || hd.createdAt || '') || 0;
      if (hd.state === 'debited' && at && now - at > stuckMinutes * 60000) {
        add('WALLET_PAYMENT_STUCK', 'escrow_holds/' + h.id, { minutes: Math.round((now - at) / 60000) });
      }
      const lr = ledgerById.get(h.id);
      if (lr && Math.abs(num(lr.amountTSh) + num(hd.amount)) > 0.009) {
        add('WALLET_PAYMENT_AMOUNT', 'escrow_holds/' + h.id, { hold: num(hd.amount), ledger: num(lr.amountTSh) });
      }
    }
  }

  // R5: paid orders without an escrow hold (skip explicitly unpaid offline/completed service agreements where paymentVerified === false)
  for (const [oid, o] of orderById) {
    const isUnpaidAgreement = o.paymentVerified === false && String(o.collectionName || '') === 'services' && String(o.paymentStatus || '') === 'unpaid';
    if (isUnpaidAgreement) continue;
    const paid = o.paymentVerified === true || ['held', 'shipped', 'delivered', 'completed'].indexOf(String(o.status || '')) !== -1;
    if (paid && !holdIdSet.has('order_' + oid)) {
      add('PAID_WITHOUT_HOLD', 'orders/' + oid, { status: o.status || null });
    }
  }

  // Compute aggregate totals for executive daily dashboard (read-only)
  let totalWalletTSh = 0;
  for (const u of users.docs) totalWalletTSh = round2(totalWalletTSh + num((u.data() || {}).walletBalance));
  let totalLedgerTSh = 0;
  for (const [, r] of ledgerById) if (r.userId && r.amountTSh != null) totalLedgerTSh = round2(totalLedgerTSh + num(r.amountTSh));
  let activeEscrowTSh = 0;
  let openEscrowCount = 0;
  for (const h of holds.docs) {
    const hd = h.data() || {};
    if (h.id.indexOf('order_') === 0 && hd.released !== true && hd.refunded !== true) {
      activeEscrowTSh = round2(activeEscrowTSh + num(hd.amount));
      openEscrowCount++;
    }
  }

  return {
    counts: { users: users.size, ledgerRows: ledger.size, holds: holds.size, orders: orders.size, openEscrowCount },
    totals: { totalWalletTSh, totalLedgerTSh, walletVsLedgerDiffTSh: round2(totalWalletTSh - totalLedgerTSh), activeEscrowTSh },
    findings,
    byCode: findings.reduce((a, f) => { a[f.code] = (a[f.code] || 0) + 1; return a; }, {})
  };
}

function eatDateKey(nowMs) {
  // Africa/Dar_es_Salaam is UTC+3 year-round (no DST)
  const d = new Date((nowMs || Date.now()) + 3 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

/**
 * Resolve admin UIDs from `users` collection (`role == 'admin'`) for discrepancy alerts.
 */
async function listAdminUids(db) {
  const snap = await db.collection('users').where('role', '==', 'admin').limit(25).get().catch(() => ({ docs: [] }));
  return snap.docs.map((d) => d.id);
}

/**
 * Run daily read-only reconciliation, store idempotent report doc, emit audit event,
 * and notify admins ONCE per day when discrepancies exist (zero duplicate alerts on retry).
 */
async function runDailyReconcile(opts) {
  opts = opts || {};
  const db = opts.db || admin.firestore();
  const nowMs = opts.now || Date.now();
  const dateKey = opts.dateKey || eatDateKey(nowMs);
  const nowIso = new Date(nowMs).toISOString();
  const stuckMinutes = Number(opts.stuckMinutes || 60);

  const res = await reconcile(db, { stuckMinutes, now: nowMs });
  const status = res.findings.length === 0 ? 'clean' : 'discrepancies_found';
  const reportRef = db.doc('finance_reconcile_reports/' + dateKey);
  const prevSnap = await reportRef.get().catch(() => null);
  const prevData = prevSnap && prevSnap.exists ? (prevSnap.data() || {}) : null;
  const runCount = Number((prevData && prevData.runCount) || 0) + 1;

  // Store capped findings sample (first 200) inside report doc so doc stays safely under 1 MB
  const reportDoc = {
    dateKey,
    status,
    readOnly: true,
    checkedAt: nowIso,
    firstCheckedAt: (prevData && prevData.firstCheckedAt) || nowIso,
    runCount,
    stuckMinutes,
    counts: res.counts,
    totals: res.totals,
    findingsCount: res.findings.length,
    byCode: res.byCode,
    findingsSample: res.findings.slice(0, 200),
    truncated: res.findings.length > 200
  };
  await reportRef.set(reportDoc, { merge: true });

  await db.doc('system_jobs/financeReconcile').set({
    lastRunAt: nowIso,
    lastDateKey: dateKey,
    lastStatus: status,
    findingsCount: res.findings.length,
    byCode: res.byCode,
    counts: res.counts,
    totals: res.totals
  }, { merge: true }).catch(() => {});

  // Audit event (deterministic ID prevents duplicate audit noise on same-day identical re-run)
  const auditId = `finrec_${dateKey}_${status}_${res.findings.length}`;
  await db.doc('audit_events/' + auditId).set({
    at: nowIso,
    schema: 1,
    event: status === 'clean' ? 'FINANCE_RECONCILE_CLEAN' : 'FINANCE_RECONCILE_DISCREPANCY',
    category: 'financial',
    fn: 'financeReconcileDaily',
    outcome: status === 'clean' ? 'ok' : 'alert',
    actorUid: 'system',
    actorIsAdmin: false,
    targets: { dateKey, findingsCount: res.findings.length, byCode: res.byCode }
  }, { merge: true }).catch(() => {});

  let alertsCreated = 0;
  if (res.findings.length > 0) {
    try {
      logger.error('[skh_metric] finance_reconcile_discrepancy', {
        metric: 'finance_reconcile_discrepancy',
        dateKey,
        findingsCount: res.findings.length,
        byCode: res.byCode,
        walletVsLedgerDiffTSh: res.totals.walletVsLedgerDiffTSh
      });
    } catch (_) {}

    const adminUids = await listAdminUids(db);
    const summaryCodes = Object.entries(res.byCode).map(([k, v]) => `${k}: ${v}`).join(', ');
    for (const aUid of adminUids) {
      const notifId = `finrec_${dateKey}_${aUid}`;
      try {
        // `.create()` guarantees strict idempotency — same-day re-run never spams duplicate alerts
        await db.doc('notifications/' + notifId).create({
          userId: aUid,
          type: 'payment_reconcile_alert',
          event: 'finance.reconcile_discrepancy',
          title: `Tahadhari ya Fedha (${dateKey}): Tofauti ${res.findings.length}`,
          message: `Ukaguzi wa kila siku (read-only) umegundua tofauti ${res.findings.length}: ${summaryCodes}. Hakuna salio lililobadilishwa. Kagua finance_reconcile_reports/${dateKey}.`,
          body: `Tofauti ${res.findings.length} za leja/wallet/escrow zimegunduliwa (${dateKey}).`,
          reportId: dateKey,
          read: false,
          fromUid: 'system',
          createdAt: nowIso
        });
        alertsCreated++;
      } catch (e) {
        if (!(e && (e.code === 6 || /ALREADY_EXISTS/i.test(String(e.message || ''))))) {
          try { logger.warn('[financeReconcile] alert write error', { error: String(e && e.message) }); } catch (_) {}
        }
      }
    }
  } else {
    try {
      logger.info('[skh_metric] finance_reconcile_clean', {
        metric: 'finance_reconcile_clean',
        dateKey,
        counts: res.counts
      });
    } catch (_) {}
  }

  return Object.assign({}, reportDoc, { alertsCreated });
}

exports.financeReconcileDaily = onSchedule(
  { region: REGION, schedule: '0 2 * * *', timeZone: 'Africa/Dar_es_Salaam', memory: '512MiB', timeoutSeconds: 300 },
  async () => { await runDailyReconcile(); }
);

exports._testing = { reconcile, runDailyReconcile, eatDateKey };
