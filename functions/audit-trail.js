'use strict';
/* [OD-5 + OD-11 2026-11-28] UNIFIED AUDIT TRAIL + SERVER-SIDE RATE LIMITS.
 *
 * Audit trail (collection `audit_events`, append-only: the rules deny every client write; only admins read):
 *  - every audited callable outcome (success or typed refusal) — recorded by errors.js withErrors() for ALL callables;
 *  - every security denial (permission-denied / unauthenticated) of ANY callable;
 *  - every rate-limit violation;
 *  - Firestore triggers below for money and state that also change outside callables (schedules, sweeps, IPN):
 *    wallet_ledger rows, escrow hold state, order status, support/privacy (account deletion) requests, chat abuse.
 * Recorded fields: event, category, fn, outcome, actorUid, actorIsAdmin, requestId, targets (WHITELISTED ids and amounts
 * only), at. Never: payloads, passwords/PINs, tokens, payment credentials, e-mails, phone numbers, free text.
 *
 * Rate limits (OD-11, fixed one-window counters in `rate_limits`, server-only):
 *   general authenticated callable 60/min/UID · financial 10/min/UID · auction bid 20/min/UID/auction ·
 *   chat messages 30/min/UID (trigger) · support requests 5/hour/UID (trigger).
 * A refused call is rejected BEFORE its handler runs (no side effect), so a client retry is safe; financial handlers
 * keep their own idempotency keys. Emulator test suites may set SKH_RATE_LIMITS=off (honoured ONLY when a Firestore
 * emulator host is configured); production always enforces. */
const crypto = require('crypto');

const LIMITS = {
  general: { max: 60, windowMs: 60e3 },
  financial: { max: 10, windowMs: 60e3 },
  auction_bid: { max: 20, windowMs: 60e3 },
  chat: { max: 30, windowMs: 60e3 },
  support: { max: 5, windowMs: 3600e3 },
  // [HARDENING A4 2026-12-07] Broadcast & quote abuse protection for Transport & Services callables.
  // Both per-target AND per-user hourly caps apply on reminders so rotating rideIds cannot bypass limits.
  delivery_request: { max: 10, windowMs: 3600e3 },
  delivery_remind_ride: { max: 3, windowMs: 3600e3 },
  delivery_remind_user: { max: 15, windowMs: 3600e3 },
  delivery_quote: { max: 30, windowMs: 3600e3 },
  delivery_select: { max: 20, windowMs: 3600e3 },
  service_request: { max: 10, windowMs: 3600e3 },
  service_offer: { max: 30, windowMs: 3600e3 },
  service_select: { max: 20, windowMs: 3600e3 }
};

const FINANCIAL = new Set(['walletAdjust', 'withdrawalRequest', 'withdrawalResolve', 'escrowRelease', 'sokopayReleaseLink', 'sokopayLinkWalletPay',
  'serviceOrderWalletPay', 'orderWalletPay', 'pesapalCheckout', 'posSale', 'posReturn', 'posRefund', 'posCreditAdjustment', 'posVoid',
  'groupBuyJoin', 'groupBuyCommitJoin', 'groupBuyLeave', 'groupBuyCancel', 'groupBuySettleNow', 'groupSokoCapitalRecord', 'groupSokoCapitalConfirm',
  'groupSokoExecute', 'priceDropSettle', 'disputeOpen', 'adminResolveDispute', 'adminPaymentReviewResolve', 'deliveryComplete',
  'orderConfirmDelivery', 'auctionConfirmPayment', 'entitlementGrant']);
const CATEGORY = Object.assign(Object.create(null),
  Object.fromEntries([...FINANCIAL].map((n) => [n, 'financial'])),
  { pesapalTransactionStatus: 'financial', pesapalRegisterIpn: 'security_config' },
  Object.fromEntries(['auctionPlaceBid', 'auctionFinalize', 'auctionCancel', 'adminAuctionAction'].map((n) => [n, 'auction'])),
  Object.fromEntries(['adminSetRole', 'adminSetAccountStatus', 'adminApproveAgent', 'adminRejectAgent', 'adminSetAgentStatus', 'adminSetVerification',
    'adminSetTrustBadge', 'staffInviteCreate', 'staffInviteAccept', 'staffInviteRevoke', 'staffRemove', 'memberSetPin'].map((n) => [n, 'admin_role'])),
  Object.fromEntries(['verificationSubmit', 'adminVerificationDecide', 'adminVerificationDocUrls'].map((n) => [n, 'kyc'])),
  Object.fromEntries(['orderDeliveryCodeIssue', 'adminApproveOrderPrice', 'deliveryAccept', 'deliveryCancel', 'deliveryDispute', 'negotiationOrderAction',
    'sellerLifecycleChange'].map((n) => [n, 'order'])),
  // [HARDENING A4 2026-12-07] Audit categories for the 9 Transport & Two-Way Services callables
  Object.fromEntries(['deliverySubmitRequest', 'deliverySubmitQuote', 'deliverySelectQuote', 'deliveryRemindProviders', 'deliverySetProviderAvailability'].map((n) => [n, 'transport'])),
  Object.fromEntries(['serviceSubmitRequest', 'serviceSubmitOffer', 'serviceSelectOffer', 'serviceUpdateJobStatus'].map((n) => [n, 'services'])),
  Object.fromEntries(['adminModerateListing', 'commentsModerate', 'creativeModerate', 'liveModerate', 'adminLiveRemove', 'storyRemove'].map((n) => [n, 'admin_decision'])),
  Object.fromEntries(['adminSetEscrowPolicy', 'adminSetGroupBuyPolicy', 'locationAdminUpsert'].map((n) => [n, 'security_config'])));
CATEGORY.disputeOpen = 'dispute'; CATEGORY.adminResolveDispute = 'dispute'; CATEGORY.deliveryDispute = 'dispute';

const TARGET_KEYS = ['orderId', 'orderIds', 'productId', 'rideId', 'offerId', 'serviceId', 'uid', 'targetUid', 'userId', 'requestId', 'disputeId', 'negotiationId',
  'withdrawalRequestId', 'inviteId', 'staffUid', 'role', 'decision', 'status', 'availabilityStatus', 'action', 'requestMode', 'amount', 'linkId', 'groupId', 'proposalId', 'receiptNo'];

let _db = null;
function db() { if (!_db) _db = require('firebase-admin').firestore(); return _db; }
const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 16);
/* bounded wait: the trail and the limiter must never hold a call hostage when the store is slow or unreachable */
function withTimeout(p, ms) { let t; return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error('timeout ' + ms + 'ms')), ms); })]).finally(() => clearTimeout(t)); }
function enforcementOff() { return process.env.SKH_RATE_LIMITS === 'off' && !!process.env.FIRESTORE_EMULATOR_HOST; }

function targetsOf(data) {
  const out = {};
  if (!data || typeof data !== 'object') return out;
  for (const k of TARGET_KEYS) {
    const v = data[k];
    if (v == null) continue;
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'string') out[k] = v.slice(0, 120);
    else if (Array.isArray(v)) out[k] = v.filter((x) => typeof x === 'string').slice(0, 20).map((x) => x.slice(0, 120));
  }
  return out;
}

async function record(event) {
  try {
    await withTimeout(db().collection('audit_events').add(Object.assign({ at: new Date().toISOString(), schema: 1 }, event)), 4000);
  } catch (e) { /* the audit trail never blocks or changes the business response */ }
}

/* Called by errors.js for every callable. outcome = 'ok' or the HttpsError code. */
async function auditCallable(fn, req, outcome, requestId, reason) {
  const category = CATEGORY[fn] || null;
  const denial = outcome === 'permission-denied' || outcome === 'unauthenticated';
  const limited = outcome === 'resource-exhausted' && /^RATE_LIMITED/.test(String(reason || ''));
  if (!category && !denial && !limited) return;
  const auth = (req && req.auth) || null;
  await record({
    event: limited ? 'RATE_LIMITED' : denial ? 'SECURITY_DENIAL' : 'CALLABLE',
    category: limited ? 'rate_limit' : denial && !category ? 'security_denial' : category,
    fn: fn || null, outcome, actorUid: auth ? String(auth.uid) : null,
    actorIsAdmin: !!(auth && auth.token && (auth.token.admin === true || auth.token.role === 'admin' || auth.token.superAdmin === true)),
    requestId: requestId || null, targets: targetsOf(req && req.data), reason: reason ? String(reason).slice(0, 60) : null
  });
}

/* Fixed-window counter; returns {ok, count, max}. An atomic increment followed by a read (no transaction): concurrent
   calls can only make the limit bite EARLIER, never later, and the limiter never shares a transaction with the handler.
   Stores BOTH `expiresAt` (ISO string, backwards compatible) AND `ttlAt` (native Firestore Timestamp required by GCP TTL). */
async function hit(bucket, key, max, windowMs, nowMs) {
  const firestoreMod = require('firebase-admin').firestore;
  const FieldValue = firestoreMod.FieldValue;
  const Timestamp = firestoreMod.Timestamp;
  const win = Math.floor((nowMs || Date.now()) / windowMs) * windowMs;
  const expMs = win + windowMs * 2;
  const ref = db().doc('rate_limits/' + bucket + '__' + hash(key) + '__' + win);
  await ref.set({
    bucket,
    count: FieldValue.increment(1),
    windowStart: new Date(win).toISOString(),
    expiresAt: new Date(expMs).toISOString(),
    ttlAt: Timestamp.fromMillis(expMs)
  }, { merge: true });
  const n = Number(((await ref.get()).data() || {}).count || 0);
  return { ok: n <= max, count: n, max };
}

/* Called by errors.js BEFORE the handler. Throws a typed HttpsError when a limit is exceeded. */
async function guardCallable(fn, req, HttpsError) {
  if (enforcementOff()) return;
  const uid = req && req.auth && req.auth.uid;
  if (!uid) return;
  const d = (req && req.data && typeof req.data === 'object') ? req.data : {};
  const checks = [['general', uid, LIMITS.general]];
  if (FINANCIAL.has(fn)) checks.push(['financial', uid, LIMITS.financial]);
  if (fn === 'auctionPlaceBid') checks.push(['auction_bid', uid + '|' + String(d.productId || ''), LIMITS.auction_bid]);
  // [HARDENING A4 2026-12-07] Transport & Services anti-abuse quotas
  if (fn === 'deliverySubmitRequest') checks.push(['delivery_request', uid, LIMITS.delivery_request]);
  if (fn === 'deliveryRemindProviders') {
    checks.push(['delivery_remind_user', uid, LIMITS.delivery_remind_user]);
    const rideKey = String(d.rideId || '').trim().slice(0, 120) || 'none';
    checks.push(['delivery_remind_ride', uid + '|' + rideKey, LIMITS.delivery_remind_ride]);
  }
  if (fn === 'deliverySubmitQuote') checks.push(['delivery_quote', uid, LIMITS.delivery_quote]);
  if (fn === 'deliverySelectQuote') checks.push(['delivery_select', uid, LIMITS.delivery_select]);
  if (fn === 'serviceSubmitRequest') checks.push(['service_request', uid, LIMITS.service_request]);
  if (fn === 'serviceSubmitOffer') checks.push(['service_offer', uid, LIMITS.service_offer]);
  if (fn === 'serviceSelectOffer') checks.push(['service_select', uid, LIMITS.service_select]);

  for (const [bucket, key, lim] of checks.reverse()) {     // most specific first: a refused call does not spend broader quota
    let r;
    /* fail OPEN on a limiter fault (e.g. counter store unavailable): availability of money paths beats throttling, and
       the handler's own authorization / idempotency still apply. The fault is visible in the logs. */
    try { r = await withTimeout(hit(bucket, key, lim.max, lim.windowMs), 3000); } catch (e) { try { require('firebase-functions/logger').warn('[rate-limit] limiter unavailable', { bucket, error: String(e && e.message || e).slice(0, 120) }); } catch (_) {} return; }
    if (!r.ok) {
      try { require('firebase-functions/logger').warn('[skh_metric] rate_limited', { metric: 'rate_limit_hit', bucket, fn, count: r.count, max: lim.max }); } catch (_) {}
      throw new HttpsError('resource-exhausted', 'RATE_LIMITED: maombi mengi mno kwa muda mfupi (' + bucket + ' ' + lim.max + '/' + (lim.windowMs >= 3600e3 ? 'saa' : 'dakika') + '). Subiri kidogo kisha jaribu tena.', { bucket, retryAfterMs: lim.windowMs });
    }
  }
}

/* ---------------- Firestore triggers (money / state changes outside callables + client-written abuse) ---------------- */
async function onLedgerCreated(id, d) {
  d = d || {};
  await record({ event: 'WALLET_LEDGER', category: 'financial', fn: null, outcome: 'ok', actorUid: d.callerUid || d.byAdmin ? String(d.callerUid || 'admin') : null,
    actorIsAdmin: !!d.byAdmin, requestId: null, targets: { ledgerId: String(id).slice(0, 120), userId: d.userId || null, amount: Number(d.amountTSh || 0), type: String(d.type || '').slice(0, 40) } });
}
async function onEscrowWritten(id, before, after) {
  const st = (x) => x ? (x.released === true ? 'released' : x.refunded === true ? 'refunded' : String(x.state || 'held')) : 'none';
  const a = st(before), b = st(after);
  if (a === b) return;
  await record({ event: 'ESCROW_STATE', category: 'financial', fn: null, outcome: 'ok', actorUid: null, actorIsAdmin: false, requestId: null,
    targets: { holdId: String(id).slice(0, 120), from: a, to: b, amount: Number((after || before || {}).amount || 0) } });
}
async function onOrderUpdated(id, before, after) {
  const a = String((before || {}).status || ''), b = String((after || {}).status || '');
  const pa = (before || {}).paymentVerified === true, pb = (after || {}).paymentVerified === true;
  if (a === b && pa === pb) return;
  await record({ event: 'ORDER_STATE', category: 'order', fn: null, outcome: 'ok', actorUid: null, actorIsAdmin: false, requestId: null,
    targets: { orderId: String(id).slice(0, 120), from: a, to: b, paymentVerified: pb } });
}
/* support_requests: 5/hour/UID (beyond: request closed as rate-limited, audited); privacy requests audited as account-deletion requests */
async function onSupportCreated(ref, d) {
  d = d || {};
  const uid = String(d.uid || '');
  if (!uid) return;
  if (!enforcementOff()) {
    const r = await hit('support', uid, LIMITS.support.max, LIMITS.support.windowMs, Date.parse(d.createdAt || '') || Date.now());
    if (!r.ok) {
      await ref.update({ status: 'closed', closedAt: new Date().toISOString(), adminReply: 'Imefungwa: maombi zaidi ya 5 kwa saa moja.', handledBy: 'rate_limit', updatedAt: new Date().toISOString() });
      await record({ event: 'RATE_LIMITED', category: 'rate_limit', fn: 'support_requests', outcome: 'resource-exhausted', actorUid: uid, actorIsAdmin: false, requestId: null, targets: { requestId: ref.id }, reason: 'RATE_LIMITED support 5/hour' });
      return;
    }
  }
  if (d.category === 'privacy') await record({ event: 'ACCOUNT_DELETION_REQUEST', category: 'account_deletion', fn: 'support_requests', outcome: 'ok', actorUid: uid, actorIsAdmin: false, requestId: null, targets: { requestId: ref.id } });
}
/* chat: 30 messages/min/UID; beyond that the message is removed server-side and the violation audited */
async function onChatMessageCreated(ref, convId, d) {
  d = d || {};
  const uid = String(d.senderId || d.senderUid || '');
  if (!uid || enforcementOff()) return;
  const r = await hit('chat', uid, LIMITS.chat.max, LIMITS.chat.windowMs);
  if (r.ok) return;
  await ref.delete();
  await record({ event: 'RATE_LIMITED', category: 'rate_limit', fn: 'chat_message', outcome: 'resource-exhausted', actorUid: uid, actorIsAdmin: false, requestId: null, targets: { convId: String(convId).slice(0, 120) }, reason: 'RATE_LIMITED chat 30/min' });
}

module.exports = { LIMITS, FINANCIAL, CATEGORY, targetsOf, auditCallable, guardCallable, hit, record,
  onLedgerCreated, onEscrowWritten, onOrderUpdated, onSupportCreated, onChatMessageCreated };
