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
const { onDocumentCreated, onDocumentWritten } = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const admin = require('firebase-admin');
const crypto = require('crypto');

const REGION = 'europe-west1';
const db = () => admin.firestore();
const MAX_TOKENS = 10;
const CALL_MAX_AGE_MS = 60_000;
const CALL_SWEEP_MS = 30_000;
const CATEGORIES = ['orders', 'services', 'payments', 'delivery', 'chat', 'auctions', 'promotions'];
// [PUSH 2026-12-12] user-visible and time-sensitive: a buyer/seller is waiting on these.
const HIGH_PRIORITY_CATEGORIES = new Set(['chat', 'payments', 'delivery']);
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
// Direct and group Android chat messages have dedicated message-create FCM handling.
// Suppress the notification-centre copy on Android for every conversation to avoid duplicates.
function shouldSkipAndroidChatPush(notification) {
    return categoryOf(notification || {}) === 'chat' && !!String((notification && notification.conversationId) || '');
}
function senderUidOf(message) {
    return String((message && (message.senderId || message.senderUid)) || '').trim();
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
    const allToks = await db().collection('push_tokens').where('uid', '==', uid).limit(MAX_TOKENS).get();
    // De-dup: a 1:1 chat message already reaches Android devices through pushOnChatMessage,
    // so the notification-centre copy goes to web/other devices only (one push per device).
    const skipAndroid = shouldSkipAndroidChatPush(n);
    const toks = { docs: allToks.docs.filter(x => !(skipAndroid && x.data().platform === 'android')) };
    toks.empty = toks.docs.length === 0;
    if (toks.empty) return { sent: 0, reason: 'no_devices', category: cat };
    const tokens = toks.docs.map(x => x.data().token);
    const msg = {
        tokens,
        notification: { title: cut(scrubPushText(n.title || 'SokoHai'), 80), body: cut(scrubPushText(n.body || n.message || ''), 160) },
        data: { notifId: String(notifId), category: cat, url: '/?notif=' + encodeURIComponent(String(notifId)) },
        // [BRAND 2026-11-28] the old blue-green "S" (sokohai-app-192-v2) was still the push icon: same app icon as sokohai-sw.js now
        // [PUSH 2026-12-12] Android: own channel + per-notification tag (a re-send replaces instead of duplicating);
        // high priority only for genuinely time-sensitive categories.
        android: {
            priority: HIGH_PRIORITY_CATEGORIES.has(cat) ? 'high' : 'normal',
            notification: { channelId: 'sokohai_default', tag: 'skh-notif-' + String(notifId), visibility: 'private' }
        },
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

async function sendNativeGroupChatPush(conversationId, senderUid, message) {
    const groupId = conversationId.slice('conv_group_'.length);
    if (!groupId) return;
    const [conversationSnapshot, groupSnapshot, memberSnapshot] = await Promise.all([
        db().doc('conversations/' + conversationId).get(),
        db().doc('chatGroups/' + groupId).get(),
        db().collection('chatGroups/' + groupId + '/members').where('status', '==', 'active').get()
    ]);
    if (!conversationSnapshot.exists || !groupSnapshot.exists || groupSnapshot.data().status !== 'ACTIVE') return;
    const conversation = conversationSnapshot.data() || {};
    if (conversation.type !== 'group' || String(conversation.groupId || '') !== groupId) return;
    const participantSet = new Set(Array.isArray(conversation.participants) ? conversation.participants.map(String) : []);
    const validMemberDocs = memberSnapshot.docs.filter(doc => String((doc.data() || {}).userId || doc.id) === doc.id);
    if (!participantSet.has(senderUid) || !validMemberDocs.some(doc => doc.id === senderUid)) return;
    const activeMembers = validMemberDocs
        .filter(doc => participantSet.has(doc.id) && doc.id !== senderUid && String((doc.data() || {}).userId || doc.id) === doc.id)
        .map(doc => doc.id);
    if (!activeMembers.length) return;

    const recipientData = await Promise.all(activeMembers.map(async uid => {
        const [prefsSnapshot, tokenSnapshot] = await Promise.all([
            db().doc('push_prefs/' + uid).get(),
            db().collection('push_tokens').where('uid', '==', uid).limit(MAX_TOKENS).get()
        ]);
        const prefs = prefsOf(prefsSnapshot.data());
        if (!prefs.enabled || !prefs.categories.chat || (conversation.muted && conversation.muted[uid])) return [];
        return tokenSnapshot.docs.filter(doc => doc.data().platform === 'android').map(doc => ({ uid, ref: doc.ref, token: doc.data().token }));
    }));
    const recipients = recipientData.flat();
    const unique = Array.from(new Map(recipients.map(item => [item.token, item])).values());
    if (!unique.length) return;
    const dead = [];
    let sent = 0;
    for (let offset = 0; offset < unique.length; offset += 500) {
        const batch = unique.slice(offset, offset + 500);
        const response = await admin.messaging().sendEachForMulticast({
            tokens: batch.map(item => item.token),
            data: { type: 'chat_message', category: 'chat', conversationId, otherUserId: senderUid },
            android: { priority: 'high', ttl: 60_000, notification: {
                channelId: 'sokohai_default', tag: 'skh-chat-' + conversationId,
                title: 'SokoHai', body: 'Una ujumbe mpya kwenye kikundi. Fungua SokoHai kuusoma.', visibility: 'private'
            } }
        });
        sent += response.successCount || 0;
        response.responses.forEach((result, index) => {
            const code = String(result.error && result.error.code || '');
            if (!result.success && /registration-token-not-registered|invalid-registration-token/.test(code)) dead.push(batch[index].ref);
        });
    }
    if (dead.length) await Promise.all(dead.map(ref => ref.delete()));
    console.log('[native-group-chat-push]', JSON.stringify({ conversationId, recipients: activeMembers.length, tokens: unique.length, sent, pruned: dead.length }));
}

async function sendNativeChatPush(event) {
    const message = event.data && event.data.data();
    if (!message || process.env.SKH_PUSH_ENABLED !== '1') return;
    // Direct conversations historically use senderId; the hosted group schema uses senderUid.
    const senderUid = senderUidOf(message);
    const conversationId = String(event.params.convId || '');
    if (!senderUid || !conversationId || !conversationId.startsWith('conv_')) return;
    if (conversationId.startsWith('conv_group_')) return sendNativeGroupChatPush(conversationId, senderUid, message);
    const conversationSnapshot = await db().doc('conversations/' + conversationId).get();
    if (!conversationSnapshot.exists) return;
    const conversation = conversationSnapshot.data() || {};
    const participants = Array.isArray(conversation.participants) ? conversation.participants.map(String) : [];
    if (!participants.includes(senderUid) || participants.length !== 2) return;
    const recipientUid = participants.find(uid => uid !== senderUid);
    if (!recipientUid) return;

    const [prefsSnapshot, allTokens] = await Promise.all([
        db().doc('push_prefs/' + recipientUid).get(),
        db().collection('push_tokens').where('uid', '==', recipientUid).limit(MAX_TOKENS).get()
    ]);
    const prefs = prefsOf(prefsSnapshot.data());
    if (conversation.muted && conversation.muted[recipientUid]) return; // muted conversation: no push
    // Android devices only; web devices get the notification-centre push (see deliver()).
    const tokenSnapshot = { docs: allTokens.docs.filter(doc => doc.data().platform === 'android') };
    if (!prefs.enabled || !prefs.categories.chat || !tokenSnapshot.docs.length) return;
    const data = {
        type: 'chat_message',
        category: 'chat',
        conversationId,
        otherUserId: senderUid
    };
    const response = await admin.messaging().sendEachForMulticast({
        tokens: tokenSnapshot.docs.map(doc => doc.data().token),
        data,
        android: {
            priority: 'high',
            notification: { channelId: 'sokohai_default', tag: 'skh-chat-' + conversationId, title: 'SokoHai', body: 'Una ujumbe mpya. Fungua SokoHai kuusoma.', visibility: 'private' }
        }
    });
    const dead = [];
    response.responses.forEach((result, index) => {
        const code = String(result.error && result.error.code || '');
        if (!result.success && /registration-token-not-registered|invalid-registration-token/.test(code)) dead.push(tokenSnapshot.docs[index].ref);
    });
    if (dead.length) await Promise.all(dead.map(ref => ref.delete()));
    console.log('[native-chat-push]', JSON.stringify({ conversationId, recipientUid, sent: response.successCount, pruned: dead.length }));
}

async function sendIncomingCallPush(event) {
    const after = event.data && event.data.after && event.data.after.data();
    if (!after || process.env.SKH_PUSH_ENABLED !== '1' || after.state !== 'ringing') return;
    const callId = String(event.params.id || '');
    const recipientUid = String(after.to || '');
    const senderUid = String(after.from || '');
    // [CALLS 2026-12-12] video calls ring too (was audio-only).
    const kind = after.kind === 'video' ? 'video' : (after.kind === 'audio' ? 'audio' : '');
    if (!callId || !recipientUid || !senderUid || recipientUid === senderUid || !kind) return;
    const createdAt = after.createdAt;
    const createdMs = typeof createdAt === 'string' ? Date.parse(createdAt) : (createdAt && typeof createdAt.toMillis === 'function' ? createdAt.toMillis() : 0);
    if (!createdMs || Date.now() - createdMs > CALL_MAX_AGE_MS) return;

    const [prefsSnapshot, allTokens] = await Promise.all([
        db().doc('push_prefs/' + recipientUid).get(),
        db().collection('push_tokens').where('uid', '==', recipientUid).limit(MAX_TOKENS).get()
    ]);
    const prefs = prefsOf(prefsSnapshot.data());
    const tokenSnapshot = { docs: allTokens.docs.filter(doc => doc.data().platform === 'android') };
    if (!prefs.enabled || !prefs.categories.chat || !tokenSnapshot.docs.length) return;
    const response = await admin.messaging().sendEachForMulticast({
        tokens: tokenSnapshot.docs.map(doc => doc.data().token),
        // [CALLS 2026-12-12] DATA-ONLY + high priority: the app's FirebaseMessagingService always runs (foreground,
        // background, closed) and shows the ringing notification with Accept/Decline + full-screen UI. A
        // `notification` block would make Android draw a plain notification itself in the background instead.
        data: { type: 'incoming_call', category: 'chat', callId, kind, otherUserId: senderUid },
        android: { priority: 'high', ttl: CALL_MAX_AGE_MS }
    });
    const dead = [];
    response.responses.forEach((result, index) => {
        const code = String(result.error && result.error.code || '');
        if (!result.success && /registration-token-not-registered|invalid-registration-token/.test(code)) dead.push(tokenSnapshot.docs[index].ref);
    });
    if (dead.length) await Promise.all(dead.map(ref => ref.delete()));
    console.log('[native-call-push]', JSON.stringify({ callId, recipientUid, sent: response.successCount, pruned: dead.length }));
}

/* [CALLS 2026-12-12] The call left "ringing" (answered, declined, cancelled by the caller, missed): tell the
 * callee's Android devices to stop ringing; "missed" also produces a missed-call notification there. */
async function sendCallStatePush(callId, call, state) {
    if (process.env.SKH_PUSH_ENABLED !== '1') return { sent: 0, reason: 'disabled' };
    const recipientUid = String(call.to || '');
    if (!callId || !recipientUid) return { sent: 0, reason: 'no_recipient' };
    const allTokens = await db().collection('push_tokens').where('uid', '==', recipientUid).limit(MAX_TOKENS).get();
    const docs = allTokens.docs.filter(doc => doc.data().platform === 'android');
    if (!docs.length) return { sent: 0, reason: 'no_devices' };
    const response = await admin.messaging().sendEachForMulticast({
        tokens: docs.map(doc => doc.data().token),
        data: { type: 'call_state', callId, state: String(state), kind: call.kind === 'video' ? 'video' : 'audio' },
        android: { priority: state === 'missed' ? 'normal' : 'high', ttl: 5 * 60_000 }
    });
    const dead = [];
    response.responses.forEach((result, index) => {
        const code = String(result.error && result.error.code || '');
        if (!result.success && /registration-token-not-registered|invalid-registration-token/.test(code)) dead.push(docs[index].ref);
    });
    if (dead.length) await Promise.all(dead.map(ref => ref.delete()));
    return { sent: response.successCount, pruned: dead.length };
}

exports.pushOnChatMessage = onDocumentCreated({ document: 'conversations/{convId}/messages/{msgId}', region: REGION }, async event => {
    try { await sendNativeChatPush(event); }
    catch (error) { console.warn('[native-chat-push] delivery failed', error && error.message); }
});

exports.pushOnIncomingCall = onDocumentWritten({ document: 'calls/{id}', region: REGION }, async event => {
    const before = event.data && event.data.before && event.data.before.data();
    const after = event.data && event.data.after && event.data.after.data();
    if (before && before.state === 'ringing' && after && after.state !== 'ringing') {
        try {
            const r = await sendCallStatePush(String(event.params.id || ''), after, after.state);
            console.log('[native-call-state]', JSON.stringify({ callId: event.params.id, state: after.state, sent: r.sent || 0 }));
        } catch (error) { console.warn('[native-call-state] delivery failed', error && error.message); }
        return;
    }
    if (!after || after.state !== 'ringing' || (before && before.state === 'ringing')) return;
    try { await sendIncomingCallPush(event); }
    catch (error) { console.warn('[native-call-push] delivery failed', error && error.message); }
});

exports.pushExpireRingingCalls = onSchedule({ schedule: 'every 1 minutes', region: REGION, timeZone: 'Africa/Dar_es_Salaam' }, async () => {
    // 105-calls.js writes createdAt with serverTimestamp(), so compare against a Timestamp.
    const cutoff = admin.firestore.Timestamp.fromMillis(Date.now() - CALL_MAX_AGE_MS);
    const snapshot = await db().collection('calls').where('state', '==', 'ringing').where('createdAt', '<', cutoff).limit(100).get();
    if (snapshot.empty) return;
    const batch = db().batch();
    snapshot.docs.forEach(doc => batch.update(doc.ref, { state: 'missed', missedAt: new Date().toISOString() }));
    await batch.commit();
});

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

exports._testing = { sendCallStatePush, HIGH_PRIORITY_CATEGORIES, deliver, categoryOf, prefsOf, tokenId, scrubPushText, DEFAULT_PREFS, shouldSkipAndroidChatPush, senderUidOf };
