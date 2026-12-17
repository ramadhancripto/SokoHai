/* SokoHai 138 — accessibility prefs + own-device auth sessions.
   High-contrast / large-text persist locally.
   Auth sessions live under users/{uid}/auth_sessions/{sid} (owner-only rules).
   Logout-other-devices deletes other session docs; it does not mark any payment paid. */
import { skh } from './00-bootstrap.js';

const A11Y_KEY = 'skh_a11y_v1';
const SID_KEY = 'skh_auth_session_id';

function loadA11y() {
  try { return JSON.parse(localStorage.getItem(A11Y_KEY) || '{}') || {}; } catch (e) { return {}; }
}
function applyA11y(p) {
  p = p || {};
  const r = document.documentElement;
  r.classList.toggle('skh-a11y-contrast', !!p.highContrast);
  r.classList.toggle('skh-a11y-large', !!p.largeText);
}
applyA11y(loadA11y());

window.skhA11yGet = loadA11y;
window.skhA11ySet = function (partial) {
  const next = Object.assign(loadA11y(), partial || {});
  try { localStorage.setItem(A11Y_KEY, JSON.stringify(next)); } catch (e) {}
  applyA11y(next);
  return next;
};

function sessionId() {
  let id = '';
  try { id = localStorage.getItem(SID_KEY) || ''; } catch (e) {}
  if (!id) {
    id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : ('s' + Date.now() + '-' + Math.random().toString(36).slice(2));
    try { localStorage.setItem(SID_KEY, id); } catch (e) {}
  }
  return id;
}

function platformOf() {
  const ua = String((typeof navigator !== 'undefined' && navigator.userAgent) || '');
  if (/Mobi|Android|iPhone|iPad/i.test(ua)) return 'phone';
  if (/Windows|Macintosh|Linux|CrOS/i.test(ua)) return 'computer';
  return 'other';
}

function sessionCol(uid) {
  return skh.collection(skh.db, 'users', uid, 'auth_sessions');
}
function sessionRef(uid, sid) {
  return skh.doc(skh.db, 'users', uid, 'auth_sessions', sid);
}

async function registerSession(user) {
  if (!user || !user.uid || !skh.db || typeof skh.setDoc !== 'function') return;
  const sid = sessionId();
  const now = new Date().toISOString();
  await skh.setDoc(sessionRef(user.uid, sid), {
    ua: String((typeof navigator !== 'undefined' && navigator.userAgent) || '').slice(0, 180),
    createdAt: now,
    lastSeen: now,
    platform: platformOf()
  });
  if (window.__skhSessionUnsub) {
    try { window.__skhSessionUnsub(); } catch (e) {}
    window.__skhSessionUnsub = null;
  }
  window.__skhSessionUnsub = skh.onSnapshot(sessionRef(user.uid, sid), function (snap) {
    if (snap && typeof snap.exists === 'function' && !snap.exists()) {
      try {
        if (typeof window.doLogout === 'function') window.doLogout();
        else if (skh.auth && typeof skh.signOut === 'function') skh.signOut(skh.auth);
      } catch (e) {}
    }
  });
}

window.skhListAuthSessions = async function () {
  const me = skh.currentUser;
  if (!me || !me.uid) return [];
  const snap = await skh.getDocs(sessionCol(me.uid));
  const mine = sessionId();
  const rows = [];
  snap.forEach(function (d) {
    const x = d.data() || {};
    rows.push({
      id: d.id,
      ua: x.ua || '',
      platform: x.platform || 'other',
      createdAt: x.createdAt || '',
      lastSeen: x.lastSeen || '',
      current: d.id === mine
    });
  });
  rows.sort(function (a, b) { return String(b.lastSeen).localeCompare(String(a.lastSeen)); });
  return rows;
};

window.skhLogoutOtherDevices = async function () {
  const me = skh.currentUser;
  if (!me || !me.uid) {
    if (typeof window.skhToast === 'function') window.skhToast('Ingia kwanza.', 'warning');
    else if (typeof window.alert === 'function') window.alert('Ingia kwanza.');
    return { ok: false, removed: 0 };
  }
  const mine = sessionId();
  const rows = await window.skhListAuthSessions();
  let removed = 0;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].id === mine) continue;
    await skh.deleteDoc(sessionRef(me.uid, rows[i].id));
    removed++;
  }
  const msg = removed
    ? ('Vifaa vingine vimeondolewa: ' + removed + '. Kifaa hiki kimebaki.')
    : 'Hakuna kipindi kingine kilicho hai.';
  if (typeof window.skhToast === 'function') window.skhToast(msg, 'success');
  else if (typeof window.alert === 'function') window.alert(msg);
  return { ok: true, removed: removed };
};

window.skhRequestPasswordReset = async function () {
  const user = skh.currentUser;
  const email = (user && user.email) || '';
  if (!email) {
    if (typeof window.skhToast === 'function') window.skhToast('Ingia kwanza.', 'warning');
    else if (typeof window.alert === 'function') window.alert('Ingia kwanza.');
    return { ok: false };
  }
  try {
    await skh.sendPasswordResetEmail(skh.auth, email);
    const msg = 'Tumetuma link ya kubadili nenosiri kwenye ' + email + '. Kagua Inbox/Spam.';
    if (typeof window.skhToast === 'function') window.skhToast(msg, 'success');
    else if (typeof window.alert === 'function') window.alert(msg);
    return { ok: true };
  } catch (e) {
    const msg = 'Imeshindikana kutuma link. Jaribu tena baadaye.';
    if (typeof window.skhToast === 'function') window.skhToast(msg, 'error');
    else if (typeof window.alert === 'function') window.alert(msg);
    return { ok: false, error: e && e.code };
  }
};

window.skhClearLocalCache = async function () {
  const keep = {};
  ['skh_a11y_v1', 'skh_auth_session_id', 'skh_theme_v1', 'skh_welcomed_v1', 'sokohai_last_email'].forEach(function (k) {
    try { keep[k] = localStorage.getItem(k); } catch (e) {}
  });
  try { localStorage.clear(); } catch (e) {}
  Object.keys(keep).forEach(function (k) {
    if (keep[k] != null) try { localStorage.setItem(k, keep[k]); } catch (e) {}
  });
  try {
    if (window.caches && caches.keys) {
      const names = await caches.keys();
      await Promise.all(names.map(function (n) { return caches.delete(n); }));
    }
  } catch (e) {}
  const msg = 'Akiba ya muda imefutwa. Vipindi na mapendeleo vimebaki.';
  if (typeof window.skhToast === 'function') window.skhToast(msg, 'success');
  else if (typeof window.alert === 'function') window.alert(msg);
  return { ok: true };
};

window.skhSetDarkMode = function (on) {
  try { localStorage.setItem('skh_theme_v1', on ? 'dark' : 'light'); } catch (e) {}
  document.documentElement.classList.toggle('skh-theme-dark', !!on);
  return !!on;
};
(function applyTheme() {
  let t = '';
  try { t = localStorage.getItem('skh_theme_v1') || ''; } catch (e) {}
  if (t === 'dark') document.documentElement.classList.add('skh-theme-dark');
})();

window.skhExplainBackup = function () {
  const msg = 'Nakala za Firestore ni kazi ya mmiliki (GCS export). Haiwezi kufanyika kutoka kivinjari hiki.';
  if (typeof window.skhToast === 'function') window.skhToast(msg, 'warning');
  else if (typeof window.alert === 'function') window.alert(msg);
  return { ok: false, ownerOnly: true };
};

window.skhHydrateAccountSetting = function (key, root) {
  const el = root || document;
  if (key === 'accessibility') {
    const p = loadA11y();
    const c = el.querySelector('#skhA11yContrast');
    const l = el.querySelector('#skhA11yLarge');
    if (c) c.checked = !!p.highContrast;
    if (l) l.checked = !!p.largeText;
  }
  if (key === 'appearance') {
    const d = el.querySelector('#skhDarkMode');
    let t = '';
    try { t = localStorage.getItem('skh_theme_v1') || ''; } catch (e) {}
    if (d) d.checked = t === 'dark';
  }
  if (key === 'login_sessions' || key === 'connected_devices') {
    const box = el.querySelector('#skhAuthSessionList');
    if (!box) return;
    box.textContent = 'Inapakia vipindi...';
    window.skhListAuthSessions().then(function (rows) {
      if (!rows.length) {
        box.textContent = 'Kifaa hiki pekee kimeingia (au seva haikubali kuandika vipindi).';
        return;
      }
      box.innerHTML = rows.map(function (r) {
        const label = r.current ? 'Kifaa hiki' : (r.platform === 'phone' ? 'Simu' : 'Kompyuta');
        const when = r.lastSeen ? String(r.lastSeen).slice(0, 16).replace('T', ' ') : '';
        return '<div class="skh-setting-row"><span>' + label + (r.current ? ' • hai' : '') + '</span><b>' + when + '</b></div>';
      }).join('');
    }).catch(function () {
      box.textContent = 'Vipindi havikupatikana.';
    });
  }
};

document.addEventListener('change', function (e) {
  const t = e.target;
  if (!t || !t.id) return;
  if (t.id === 'skhA11yContrast') window.skhA11ySet({ highContrast: !!t.checked });
  if (t.id === 'skhA11yLarge') window.skhA11ySet({ largeText: !!t.checked });
  if (t.id === 'skhDarkMode') window.skhSetDarkMode(!!t.checked);
});
document.addEventListener('click', function (e) {
  const t = e.target && e.target.closest && e.target.closest('button, a');
  if (!t || !t.id) return;
  if (t.id === 'skhLogoutOtherDevices') { e.preventDefault(); window.skhLogoutOtherDevices(); }
  if (t.id === 'skhStartVerification') {
    e.preventDefault();
    if (typeof window.skhOpenIdentityVerification === 'function') window.skhOpenIdentityVerification();
  }
  if (t.id === 'skhChangePassword' || t.id === 'skhChangePasswordAlt') {
    e.preventDefault();
    window.skhRequestPasswordReset();
  }
  if (t.id === 'skhClearCache') { e.preventDefault(); window.skhClearLocalCache(); }
  if (t.id === 'skhBackupNow') { e.preventDefault(); window.skhExplainBackup(); }
});
document.addEventListener('skh:auth-ready', function (e) {
  const user = e && e.detail && e.detail.user;
  if (user) registerSession(user).catch(function (err) { console.info('[sessions]', err && err.message); });
  else if (window.__skhSessionUnsub) {
    try { window.__skhSessionUnsub(); } catch (err) {}
    window.__skhSessionUnsub = null;
  }
});
if (skh.currentUser) registerSession(skh.currentUser).catch(function () {});
