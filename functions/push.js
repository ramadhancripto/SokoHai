/**
 * SokoHai — Web push (Firebase Cloud Messaging).                [R15 2026-11-13]
 *
 * The in-app notification centre (`notifications/{id}`, badge, list, mark-read) is the source
 * of truth. This module only adds a phone/desktop push for a notification that was already written.
 *
 *   pushRegisterToken   — store this device's FCM token for the signed-in user (server-only collection)
 *   pushUnregisterToken — remove it (logout / user turns push off)
 *   pushSetPrefs        — per-category on/off (orders, payments, delivery, chat, auctions, promotions)
 *   pushOnNotification  — Firestore trigger: notifications/{id} created -> push to that user's devices,
 *                         respecting prefs; dead tokens are deleted.
 *
 * Safety: tokens live in push_tokens/{uid}_{hash} (no client access in firestore.rules); a user can only
 * register/remove tokens for themself; the push text is the notification's own title/body (cut short),
 * never wallet balances or codes; nothing is sent when FCM is not configured (the trigger logs and stops).
 * Real delivery needs: a Firebase Web Push certificate (VAPID key) in the web config and FCM enabled on
 * the project — see docs/R15-PUSH-SETUP.md. Promotions default OFF (owner decision pending).
 */
'use strict';

const { HttpsError } = require('firebase-functions/v2/https');
const { onCall } = require('./errors'); // [SRV-10] same onCall, wrapped in the shared error contract
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const admin = require('firebase-admin');
const crypto = require('crypto');

const REGION = 'europe-west1';
const db = () => admin.firestore();
const MAX_TOKENS = 10;
const CATEGORIES = ['orders', 'services', 'payments', 'delivery', 'chat', 'auctions', 'promotions'];
const DEFAULT_PREFS = { orders: true, services: true, payments: true, delivery: true, chat: true, auctions: true, promotions: false };

function needUser(req) {
    if (!req || !req.auth || !req.auth.uid) throw new HttpsError('unauthenticated', 'Login inahitajika.');
    return req.auth.uid;
}
function cleanToken(v) {
    const t = String(v || '').trim();
    if (t.length < 20 || t.length > 4096 || !/^[A-Za-z0-9_:\-]+$/.test(t)) throw new HttpsError('invalid-argument', 'token_si_sahihi');
    return t;
}
const tokenId = (uid, token) => uid + '_' + crypto.createHash('sha256').update(token).digest('hex').slice(0, 32);

/* Which preference a notification belongs to (from the fields the app already writes). */
function categoryOf(n) {
    const t = String(n.type || n.event || '').toLowerCase();
    const m = String(n.commerceMode || '').toUpperCase();
    if (/promo|ad_|ads|marketing|campaign/.test(t)) return 'promotions';
    if (m === 'AUCTION' || /auction|mnada|bid/.test(t)) return 'auctions';
    if (/chat|message|comment|mention/.test(t)) return 'chat';
    if (/deliver|ride|transport|courier|agent/.test(t)) return 'delivery';
    if (/wallet|payment|escrow|payout|refund|dispute|payprot|deposit|withdraw/.test(t)) return 'payments';
    if (/service[._]|^service\b|huduma/.test(t)) return 'services';
    return 'orders';
}
function prefsOf(doc) {
    const p = Object.assign({}, DEFAULT_PREFS);
    const d = (doc && doc.categories) || {};
    CATEGORIES.forEach(k => { if (typeof d[k] === 'boolean') p[k] = d[k]; });
    return { enabled: !(doc && doc.enabled === false), categories: p };
}
const cut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
/* Lock-screen safety: never leak single-use custody tokens (PK/TR/DL-*) in push previews. */
const scrubPushText = (s) => String(s || '').replace(/\b(?:PK|TR|DL)-[A-Z0-9]{4,}\b/gi, '[TOKEN]');

exports.pushRegisterToken = onCall({ region: REGION }, async (req) => {
    const uid = needUser(req);
    const d = req.data || {};
    const token = cleanToken(d.token);
    const platform = ['web', 'android', 'ios'].indexOf(String(d.platform || 'web')) === -1 ? 'web' : String(d.platform || 'web');
    const id = tokenId(uid, token);
    const now = new Date().toISOString();
    // the same device token can only belong to one account at a time (shared phone, account switch)
    const other = await db().collection('push_tokens').where('token', '==', token).limit(20).get();
    const batch = db().batch();
    other.docs.forEach(x => { if (x.id !== id) batch.delete(x.ref); });
    batch.set(db().doc('push_tokens/' + id), { uid, token, platform, ua: cut(d.ua, 160), createdAt: now, lastSeenAt: now }, { merge: true });
    await batch.commit();
    // keep the newest MAX_TOKENS devices per user
    const mine = await db().collection('push_tokens').where('uid', '==', uid).limit(50).get();
    if (mine.size > MAX_TOKENS) {
        const old = mine.docs.sort((a, b) => String(a.data().lastSeenAt || '').localeCompare(String(b.data().lastSeenAt || ''))).slice(0, mine.size - MAX_TOKENS);
        await Promise.all(old.map(x => x.ref.delete()));
    }
    return { ok: true, devices: Math.min(mine.size, MAX_TOKENS) };
});

exports.pushUnregisterToken = onCall({ region: REGION }, async (req) => {
    const uid = needUser(req);
    const token = cleanToken((req.data || {}).token);
    const ref = db().doc('push_tokens/' + tokenId(uid, token));
    const s = await ref.get();
    if (s.exists && s.data().uid === uid) await ref.delete();
    return { ok: true };
});

exports.pushSetPrefs = onCall({ region: REGION }, async (req) => {
    const uid = needUser(req);
    const d = req.data || {};
    const upd = { updatedAt: new Date().toISOString() };
    if (d.enabled !== undefined) {
        if (typeof d.enabled !== 'boolean') throw new HttpsError('invalid-argument', 'thamani_si_boolean');
        upd.enabled = d.enabled;
    }
    if (d.categories !== undefined && (!d.categories || typeof d.categories !== 'object' || Array.isArray(d.categories))) {
        throw new HttpsError('invalid-argument', 'categories_si_sahihi');
    }
    const cats = {};
    Object.keys(d.categories || {}).forEach(k => {
        if (CATEGORIES.indexOf(k) === -1) throw new HttpsError('invalid-argument', 'aina_haijulikani');
        if (typeof d.categories[k] !== 'boolean') throw new HttpsError('invalid-argument', 'thamani_si_boolean');
        cats[k] = d.categories[k];
    });
    if (Object.keys(cats).length) upd.categories = cats;
    await db().doc('push_prefs/' + uid).set(upd, { merge: true });
    return { ok: true, prefs: prefsOf((await db().doc('push_prefs/' + uid).get()).data()) };
});

/* Core, separated from the trigger so the emulator test can pass a fake sender. */
async function deliver(notifId, n, sender) {
    const uid = String((n && n.userId) || '');
    if (!uid || n.push === false) return { sent: 0, reason: 'no_user_or_opt_out' };
    const prefs = prefsOf((await db().doc('push_prefs/' + uid).get()).data());
    const cat = categoryOf(n);
    if (!prefs.enabled || !prefs.categories[cat]) return { sent: 0, reason: 'prefs_off', category: cat };
    const toks = await db().collection('push_tokens').where('uid', '==', uid).limit(MAX_TOKENS).get();
    if (toks.empty) return { sent: 0, reason: 'no_devices', category: cat };
    const tokens = toks.docs.map(x => x.data().token);
    const msg = {
        tokens,
        notification: { title: cut(scrubPushText(n.title || 'SokoHai'), 80), body: cut(scrubPushText(n.body || n.message || ''), 160) },
        data: { notifId: String(notifId), category: cat, url: '/?notif=' + encodeURIComponent(String(notifId)) },
        // [BRAND 2026-11-28] the old blue-green "S" (sokohai-app-192-v2) was still the push icon: same app icon as sokohai-sw.js now
        webpush: { fcmOptions: { link: '/?notif=' + encodeURIComponent(String(notifId)) }, notification: { icon: '/assets/img/brand/sokohai-icon-192.png', badge: '/assets/img/brand/sokohai-icon-96.png', tag: 'skh-' + cat, renotify: true } }
    };
    const res = await sender(msg);
    const dead = [];
    const retryIdx = [];
    let sent = res.successCount || 0;
    let failed = res.failureCount || 0;
    (res.responses || []).forEach((r, i) => {
        const code = String((r && r.error && (r.error.code || (r.error.errorInfo && r.error.errorInfo.code))) || '');
        if (!r.success && /registration-token-not-registered|invalid-registration-token/.test(code)) dead.push(toks.docs[i].ref);
        else if (!r.success && /internal-error|server-unavailable|unavailable/.test(code)) retryIdx.push(i);
    });
    // Single best-effort retry for transient FCM 5xx responses
    let retried = 0;
    if (retryIdx.length > 0) {
        try {
            const retryTokens = retryIdx.map(i => tokens[i]);
            const rr = await sender(Object.assign({}, msg, { tokens: retryTokens }));
            retried = retryTokens.length;
            const ok2 = rr.successCount || 0;
            sent += ok2;
            failed = Math.max(0, failed - ok2);
        } catch (e) { /* keep original failure count */ }
    }
    await Promise.all(dead.map(r => r.delete()));
    return { sent, failed, pruned: dead.length, retried, category: cat };
}

exports.pushOnNotification = onDocumentCreated({ document: 'notifications/{id}', region: REGION }, async (event) => {
    const n = event.data && event.data.data();
    if (!n) return;
    if (process.env.SKH_PUSH_ENABLED !== '1') return; // switched on only after FCM is configured (see docs)
    const notifId = String(event.params.id || '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 128);
    // At-least-once trigger deduplication marker (server-only collection)
    if (notifId) {
        try {
            await db().doc('push_dispatch_markers/' + notifId).create({
                notifId, userId: String(n.userId || ''), createdAt: new Date().toISOString()
            });
        } catch (e) {
            if (e && (e.code === 6 || /ALREADY_EXISTS/i.test(String(e.message || '')))) return;
        }
    }
    try {
        const r = await deliver(event.params.id, n, (m) => admin.messaging().sendEachForMulticast(m));
        if (r.sent || r.failed) console.log('[push]', event.params.id, JSON.stringify(r));
        await db().doc('system_jobs/pushDelivery').set({
            lastRunAt: new Date().toISOString(),
            lastCategory: r.category || null,
            totalSent: admin.firestore.FieldValue.increment(r.sent || 0),
            totalFailed: admin.firestore.FieldValue.increment(r.failed || 0),
            totalPruned: admin.firestore.FieldValue.increment(r.pruned || 0)
        }, { merge: true }).catch(() => {});
    } catch (e) { console.warn('[push] imeshindikana', e && e.message); }
});

exports._testing = { deliver, categoryOf, prefsOf, tokenId, scrubPushText, DEFAULT_PREFS };
