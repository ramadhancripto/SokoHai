/* ==== js/app/126-push.js ====  [R15 2026-11-13]
 * Arifa za simu/kompyuta (web push, FCM) juu ya kituo cha taarifa kilichopo (notifications/*).
 * - Kitufe kiko ndani ya "Taarifa Zako"; ruhusa ya kivinjari inaombwa TU mtumiaji akibonyeza.
 * - Kinahitaji: service worker hai (uzalishaji) + VAPID key ya Firebase (window.SKH_FCM_VAPID au
 *   <meta name="skh-fcm-vapid">). Visipokuwepo, kitufe kinasema wazi kwamba push haijawekwa.
 * - Token inahifadhiwa na server pekee (pushRegisterToken); mapendeleo kupitia pushSetPrefs.
 */
const skh = window.skh || {};
const MSG_URL = 'https://www.gstatic.com/firebasejs/10.8.1/firebase-messaging.js';
const LABELS = { orders: 'Oda', services: 'Huduma', payments: 'Malipo na SokoPay', delivery: 'Usafirishaji', chat: 'Ujumbe na maoni', auctions: 'Minada', promotions: 'Ofa na matangazo' };
const LS_TOKEN = 'skh_push_token';

/* [CALLS/PUSH 2026-12-12] Android app (hybrid WebView): the native layer owns FCM. `SokoHaiNative` is injected
 * by androidx.webkit addWebMessageListener ONLY for https://sokohai.com main frames (SokoHaiWebBridge.kt).
 * The token is registered by THIS signed-in web session (its own auth) as platform 'android', re-registered
 * when FCM rotates it, and unregistered on logout. Ordinary browsers never see SokoHaiNative. */
const NATIVE = (typeof window.SokoHaiNative === 'object' && window.SokoHaiNative && typeof window.SokoHaiNative.postMessage === 'function') ? window.SokoHaiNative : null;
const nativeWaiters = new Map();
let nativeRequestId = 0;
let nativeCorrelatesReplies = false;
function nativeAsk(type, expect, extra, timeoutMs) {
    return new Promise((resolve) => {
        if (!NATIVE) return resolve(null);
        const id = String(++nativeRequestId);
        const t = setTimeout(() => done(null), timeoutMs || 15000);
        function done(msg) {
            nativeWaiters.delete(id);
            clearTimeout(t);
            resolve(msg);
        }
        nativeWaiters.set(id, { expect, done });
        try { NATIVE.postMessage(JSON.stringify({ ...extra, type, id })); } catch (e) { done(null); }
    });
}
if (NATIVE && typeof NATIVE.addEventListener === 'function') {
    NATIVE.addEventListener('message', (ev) => {
        let msg = null; try { msg = JSON.parse(ev.data); } catch (e) { return; }
        if (!msg || typeof msg.type !== 'string') return;
        if (msg.type === 'push:token' && msg.rotated) {
            const uid = skh.currentUser?.uid;
            if (msg.token && uid && nativeTokenSaved(uid)) registerNativeToken(msg.token, uid).catch(() => {});
            return;
        }
        if (typeof msg.id === 'string') {
            const waiter = nativeWaiters.get(msg.id);
            if (waiter?.expect === msg.type) {
                nativeCorrelatesReplies = true;
                waiter.done(msg);
            }
        } else if (!nativeCorrelatesReplies) {
            // Older APKs do not echo IDs. Only resolve an unambiguous request.
            const matching = [...nativeWaiters.values()].filter(waiter => waiter.expect === msg.type);
            if (matching.length === 1 || msg.type === 'hello') matching.forEach(waiter => waiter.done(msg));
        }
        if (msg.type === 'call:hangup' && window.skhCall && typeof window.skhCall.hangup === 'function') { try { window.skhCall.hangup(); } catch (e) {} }
    });
}
window.skhNative = NATIVE ? {
    post(obj) { try { NATIVE.postMessage(JSON.stringify(obj)); } catch (e) {} },
    ask: nativeAsk
} : null;
const LS_NATIVE_UID = 'skh_push_native_uid';
const nativeDisabledKey = uid => `skh_push_native_disabled_${uid}`;
function nativeTokenSaved(uid) {
    try { return localStorage.getItem(LS_NATIVE_UID) === uid ? tokenSaved() : ''; } catch (e) { return ''; }
}
let nativeTokenOperation = Promise.resolve();
function queueNativeTokenOperation(work) {
    const result = nativeTokenOperation.then(work);
    nativeTokenOperation = result.catch(() => {});
    return result;
}
function registerNativeToken(token, uid, interactive = false) {
    return queueNativeTokenOperation(async () => {
        if (!uid || skh.currentUser?.uid !== uid || !token) return false;
        try { if (!interactive && localStorage.getItem(nativeDisabledKey(uid))) return false; } catch (e) {}
        await callable('pushRegisterToken', { token, platform: 'android', ua: 'SokoHai Android app' });
        if (skh.currentUser?.uid !== uid) return false;
        try {
            localStorage.setItem(LS_TOKEN, token);
            localStorage.setItem(LS_NATIVE_UID, uid);
            if (interactive) localStorage.removeItem(nativeDisabledKey(uid));
        } catch (e) {}
        return true;
    });
}
async function nativeEnable(interactive) {
    const uid = skh.currentUser?.uid;
    if (!uid) return false;
    try { if (!interactive && localStorage.getItem(nativeDisabledKey(uid))) return false; } catch (e) {}
    const hello = await nativeAsk('hello', 'hello', null, 5000);
    if (skh.currentUser?.uid !== uid) return false;
    let perm = hello && hello.permission;
    if (perm !== 'granted') {
        if (!interactive) return false;
        if (perm === 'blocked') throw new Error('Arifa za SokoHai zimezimwa kwenye simu hii. Bonyeza "Fungua Mipangilio" kuziwasha.');
        const r = await nativeAsk('push:request-permission', 'push:permission', null, 120000);
        if (skh.currentUser?.uid !== uid) return false;
        perm = r && r.permission;
        if (perm !== 'granted') throw new Error('Ruhusa ya arifa haikutolewa. Utaona taarifa ndani ya app pekee.');
    }
    const t = await nativeAsk('push:token', 'push:token', null, 20000);
    if (skh.currentUser?.uid !== uid) return false;
    if (!t || !t.token) throw new Error('Imeshindikana kupata kitambulisho cha kifaa. Angalia mtandao kisha ujaribu tena.');
    return registerNativeToken(t.token, uid, interactive);
}
/* Sign-in may reuse an existing grant. Only the notification panel may ask for one. */
let nativeAutoTimer;
function nativeAutoRegister() {
    const uid = skh.currentUser?.uid;
    clearTimeout(nativeAutoTimer);
    if (!uid) return;
    nativeAutoTimer = setTimeout(() => {
        if (skh.currentUser?.uid === uid) nativeEnable(false).catch(err => console.info('[push] android:', err && err.message));
    }, 2500);
}
document.addEventListener('skh:auth-ready', (e) => { if (NATIVE && e && e.detail && e.detail.user) nativeAutoRegister(); });
if (NATIVE && skh.currentUser) nativeAutoRegister(); // already signed in when this module loaded

function vapid() {
    if (window.SKH_FCM_VAPID) return String(window.SKH_FCM_VAPID);
    const m = document.querySelector('meta[name="skh-fcm-vapid"]');
    return m ? String(m.content || '').trim() : '';
}
async function support() {
    if (NATIVE) return { ok: true, native: true };
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) return { ok: false, why: 'Kivinjari hiki hakitumi arifa za push.' };
    if (!vapid()) return { ok: false, why: 'Arifa za simu bado hazijawekwa kwenye SokoHai. Taarifa zako zote zinaonekana hapa chini.' };
    const reg = window.__skhSwReg || await navigator.serviceWorker.getRegistration().catch(() => null);
    if (!reg) return { ok: false, why: 'Arifa za push zinapatikana kwenye toleo la mtandaoni la SokoHai.' };
    return { ok: true, reg };
}
let msgMod = null;
async function messaging() {
    if (!msgMod) msgMod = await import(MSG_URL);
    if (!(await msgMod.isSupported())) throw Object.assign(new Error('unsupported'), { code: 'unsupported' });
    return { m: msgMod, inst: msgMod.getMessaging(skh.fApp) };
}
const callable = (n, d) => skh.wrapCallable(n)(d).then(r => r && r.data);
function tokenSaved() { try { return localStorage.getItem(LS_TOKEN) || ''; } catch (e) { return ''; } }

async function enable() {
    if (!skh.currentUser) throw new Error('Ingia kwanza.');
    if (NATIVE) return nativeEnable(true);
    const s = await support(); if (!s.ok) throw new Error(s.why);
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Umezuia arifa kwenye kivinjari. Ziruhusu kwenye mipangilio ya kivinjari kisha ujaribu tena.' : 'Ruhusa haikutolewa.');
    const { m, inst } = await messaging();
    const token = await m.getToken(inst, { vapidKey: vapid(), serviceWorkerRegistration: s.reg });
    if (!token) throw new Error('Imeshindikana kupata kitambulisho cha kifaa.');
    await callable('pushRegisterToken', { token, platform: 'web', ua: navigator.userAgent.slice(0, 160) });
    try { localStorage.setItem(LS_TOKEN, token); } catch (e) {}
    try { m.onMessage(inst, () => {}); } catch (e) {} // app iko wazi: kituo cha taarifa tayari kinaonyesha (listener ya notifications)
    return true;
}
async function disable({ logout = false } = {}) {
    if (NATIVE) {
        const uid = skh.currentUser?.uid;
        if (!uid) return;
        return queueNativeTokenOperation(async () => {
            if (skh.currentUser?.uid !== uid) return;
            const token = nativeTokenSaved(uid);
            if (token) await callable('pushUnregisterToken', { token });
            try {
                if (!logout) localStorage.setItem(nativeDisabledKey(uid), '1');
                if (nativeTokenSaved(uid)) {
                    localStorage.removeItem(LS_TOKEN);
                    localStorage.removeItem(LS_NATIVE_UID);
                }
            } catch (e) {}
        });
    }
    const token = tokenSaved();
    if (!token) return; // kifaa hiki hakijawahi kuwasha push
    try { await callable('pushUnregisterToken', { token }); } catch (e) {}
    try { const { m, inst } = await messaging(); await m.deleteToken(inst); } catch (e) {}
    try { localStorage.removeItem(LS_TOKEN); } catch (e) {}
}
async function prefs() {
    try { const s = await skh.getDoc(skh.doc(skh.db, 'push_prefs', skh.currentUser.uid)); return s.exists() ? s.data() : {}; } catch (e) { return {}; }
}

function panelHtml(state, p) {
    const cats = Object.assign({ orders: true, services: true, payments: true, delivery: true, chat: true, auctions: true, promotions: false }, (p && p.categories) || {});
    const on = state === 'on';
    let h = '<div id="skhPushPanel" style="border:1px solid #e2e8f0;border-radius:14px;padding:12px;margin:0 0 12px;font-size:13px;color:#334155;">'
        + '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;"><b style="color:#13231e;">Arifa za simu</b>'
        + '<button type="button" id="skhPushBtn" style="border:0;border-radius:999px;padding:8px 14px;font-weight:800;cursor:pointer;' + (on ? 'background:#e2e8f0;color:#334155;' : 'background:#12946f;color:#fff;') + '">' + (on ? 'Zima' : 'Washa') + '</button></div>'
        + '<p id="skhPushMsg" role="status" style="margin:6px 0 0;color:#64748b;">' + (on ? 'Utapata arifa hata SokoHai ikiwa imefungwa.' : 'Pata taarifa za oda, malipo na usafirishaji hata app ikiwa imefungwa.') + '</p>';
    if (on) {
        h += '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px;">';
        Object.keys(LABELS).forEach(k => { h += '<label style="display:flex;gap:6px;align-items:center;"><input type="checkbox" data-push-cat="' + k + '"' + (cats[k] ? ' checked' : '') + '> ' + LABELS[k] + '</label>'; });
        h += '</div>';
    }
    return h + '</div>';
}
async function renderPanel() {
    const list = document.getElementById('notifList'); if (!list || !skh.currentUser) return;
    const uid = skh.currentUser.uid;
    const s = await support();
    let nativePerm = null;
    if (NATIVE) { const h = await nativeAsk('hello', 'hello', null, 5000); nativePerm = h && h.permission; }
    if (skh.currentUser?.uid !== uid) return;
    const on = NATIVE ? (nativePerm === 'granted' && !!nativeTokenSaved(uid)) : (s.ok && Notification.permission === 'granted' && !!tokenSaved());
    const old = document.getElementById('skhPushPanel'); if (old) old.remove();
    const wrap = document.createElement('div'); wrap.innerHTML = panelHtml(on ? 'on' : 'off', on ? await prefs() : null);
    const panel = wrap.firstChild; list.parentNode.insertBefore(panel, list);
    const btn = panel.querySelector('#skhPushBtn'), msg = panel.querySelector('#skhPushMsg');
    if (!s.ok && !on) { btn.disabled = true; btn.style.opacity = '.5'; btn.style.cursor = 'not-allowed'; msg.textContent = s.why; }
    if (NATIVE && nativePerm === 'blocked' && !on) {
        msg.textContent = 'Arifa za SokoHai zimezimwa kwenye simu hii. Ziwashe kwenye Mipangilio ili upate ujumbe, oda na simu zinazoingia.';
        btn.textContent = 'Fungua Mipangilio';
        btn.onclick = () => { NATIVE.postMessage(JSON.stringify({ type: 'push:open-settings' })); };
        return;
    }
    btn.onclick = async () => {
        btn.disabled = true;
        try { if (on) await disable(); else await enable(); await renderPanel(); }
        catch (e) { btn.disabled = false; msg.style.color = '#b91c1c'; msg.textContent = (e && e.message && !/^[a-z-]+\//.test(e.message)) ? e.message : 'Imeshindikana. Jaribu tena.'; }
    };
    panel.querySelectorAll('[data-push-cat]').forEach(cb => {
        cb.onchange = async () => {
            const c = {}; c[cb.getAttribute('data-push-cat')] = cb.checked;
            try { await callable('pushSetPrefs', { categories: c }); } catch (e) { cb.checked = !cb.checked; msg.style.color = '#b91c1c'; msg.textContent = 'Imeshindikana kuhifadhi. Jaribu tena.'; }
        };
    });
}

/* panel inaonekana kila "Taarifa Zako" ikifunguliwa */
const origOpen = window.openNotifications;
if (typeof origOpen === 'function' && !origOpen.__skhPush) {
    const wrapped = async function () { const r = await origOpen.apply(this, arguments); try { await renderPanel(); } catch (e) {} return r; };
    wrapped.__skhPush = true; window.openNotifications = wrapped;
}
/* logout: kifaa hiki kisiendelee kupokea arifa za akaunti iliyotoka */
window.skhPushOnLogout = () => disable({ logout: true });
window.skhPush = { enable, disable, support, renderPanel, _vapid: vapid };

/* Notification routes: wait for Firebase auth and chat modules before opening the requested content. */
(function () {
    let params;
    try { params = new URLSearchParams(location.search); } catch (e) { return; }
    const notificationId = params.get('notif');
    const conversationId = params.get('conversationId');
    const otherUserId = params.get('otherUserId');
    if (!notificationId && !conversationId) return;
    let tries = 0;
    const timer = setInterval(() => {
        tries++;
        if (!skh.currentUser) { if (tries > 80) clearInterval(timer); return; }
        if (conversationId) {
            if (conversationId.startsWith('conv_group_')) {
                const gid = conversationId.slice('conv_group_'.length);
                const openGroup = window.skhChatOpenGroupRow || window.skhOpenGroupSoga;
                if (gid && typeof openGroup === 'function') {
                    clearInterval(timer);
                    try { openGroup(gid); } catch (e) { console.warn('[push] group deep link could not open', e); }
                    try { const url = new URL(location.href); url.searchParams.delete('conversationId'); url.searchParams.delete('otherUserId'); history.replaceState(null, '', url.pathname + url.search + url.hash); } catch (e) {}
                    return;
                }
            } else if (otherUserId && typeof window.openChatWithUser === 'function') {
                clearInterval(timer);
                try { window.openChatWithUser(otherUserId, ''); } catch (e) { console.warn('[push] direct chat deep link could not open', e); }
                try { const url = new URL(location.href); url.searchParams.delete('conversationId'); url.searchParams.delete('otherUserId'); history.replaceState(null, '', url.pathname + url.search + url.hash); } catch (e) {}
                return;
            }
        }
        if (notificationId && typeof window.openNotifications === 'function') {
            clearInterval(timer);
            try { window.openNotifications(); } catch (e) {}
            try { const url = new URL(location.href); url.searchParams.delete('notif'); history.replaceState(null, '', url.pathname + url.search + url.hash); } catch (e) {}
            return;
        }
        if (tries > 80) clearInterval(timer);
    }, 500);
})();
