'use strict';
/* [OD-5 + OD-11 2026-11-28] Firestore triggers of the unified audit trail (see audit-trail.js). They cover money and
 * state that also change OUTSIDE callables (schedules, sweeps, PesaPal IPN) and the two client-written channels that
 * carry rate limits (chat messages 30/min, support requests 5/hour). Each handler is best-effort and never throws. */
const { onDocumentCreated, onDocumentWritten, onDocumentUpdated } = require('firebase-functions/v2/firestore');
const trail = require('./audit-trail');
const REGION = 'europe-west1';
const data = (s) => (s && s.exists ? s.data() : null);
const safe = (fn) => async (event) => { try { await fn(event); } catch (e) { /* audit never breaks the write it observes */ } };

exports.auditWalletLedger = onDocumentCreated({ document: 'wallet_ledger/{id}', region: REGION },
  safe(async (event) => trail.onLedgerCreated(event.params.id, data(event.data))));
exports.auditEscrowHolds = onDocumentWritten({ document: 'escrow_holds/{id}', region: REGION },
  safe(async (event) => trail.onEscrowWritten(event.params.id, data(event.data && event.data.before), data(event.data && event.data.after))));
exports.auditOrderState = onDocumentUpdated({ document: 'orders/{orderId}', region: REGION },
  safe(async (event) => trail.onOrderUpdated(event.params.orderId, data(event.data && event.data.before), data(event.data && event.data.after))));
exports.supportRequestGuard = onDocumentCreated({ document: 'support_requests/{rid}', region: REGION },
  safe(async (event) => trail.onSupportCreated(event.data.ref, data(event.data))));
exports.chatMessageRateGuard = onDocumentCreated({ document: 'conversations/{convId}/messages/{msgId}', region: REGION },
  safe(async (event) => trail.onChatMessageCreated(event.data.ref, event.params.convId, data(event.data))));
