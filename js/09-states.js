/* ==== js/09-states.js ==== */
// ============================================================
// SOKOHAI STATES (Phase 3.9) — 100% ADDITIVE
// 1) Online/Offline pill: inaonyesha hali ya mtandao
//    (muhimu kwa watumiaji wa TZ — intaneti inakatika sana)
// 2) Helper za baadaye: empty-state component (haitoi kosa
//    kwa sasa; inatumika na code mpya tu)
// ============================================================
(function () { 'use strict';

    var pill = null;
    var hideTimer = null;

    function ensurePill() {
        if (pill) return pill;
        pill = document.createElement('div');
        pill.id = 'skhNetPill';
        pill.setAttribute('role', 'status');
        pill.setAttribute('aria-live', 'polite');
        pill.setAttribute('aria-atomic', 'true');
        pill.style.display = 'none';
        var header = document.querySelector('.sticky-top-section');
        var topRow = header && header.querySelector('.top-nav-row');
        if (header) header.insertBefore(pill, topRow || header.firstChild);
        else document.body.appendChild(pill);
        return pill;
    }

    function showNet(state) {
        var p = ensurePill();
        var nextClass = state === 'online' ? 'skh-online' : 'skh-offline';
        if (p.classList.contains(nextClass)) return;
        clearTimeout(hideTimer);
        p.className = nextClass;
        p.innerHTML = '';
        var dot = document.createElement('span'); dot.className = 'skh-dot';
        var txt = document.createElement('span');
        txt.textContent = state === 'online' ? ' Muunganisho umerudi' : ' Bila mtandao';
        p.appendChild(dot); p.appendChild(txt);
        p.style.display = 'flex';
        if (state === 'online') {
            hideTimer = setTimeout(function () { p.style.display = 'none'; }, 2500);
        }
    }

    window.addEventListener('offline', function () { showNet('offline'); });
    window.addEventListener('online', function () {
        if (pill && pill.classList.contains('skh-offline')) showNet('online');
    });

    // Android WebView may not emit navigator's online event after connectivity returns.
    // The native Compose shell reports validated network transitions through this event.
    window.addEventListener('skh:native-network', function (event) {
        var online = !!(event && event.detail && event.detail.online);
        if (!online) {
            showNet('offline');
        } else if (pill && pill.classList.contains('skh-offline')) {
            showNet('online');
        }
    });

    // Ikiwa inafunguliwa bila intaneti, ionyeshe hata script imefika baada ya load.
    if (!navigator.onLine) {
        if (document.readyState === 'complete') showNet('offline');
        else window.addEventListener('load', function () { showNet('offline'); }, { once: true });
    }

    // ---------- Empty-state helper (ya matumizi mapya) ----------
    window.skhEmptyState = function (icon, title, subtitle, actionLabel, actionFn) {
        var wrap = document.createElement('div');
        wrap.style.cssText = 'text-align:center;padding:44px 18px;color:#64748b;';
        var ic = document.createElement('div');
        ic.style.cssText = 'font-size:46px;margin-bottom:12px;opacity:.9;';
        ic.textContent = icon || '';
        var t = document.createElement('b');
        t.style.cssText = 'display:block;font-size:15px;color:#0f172a;margin-bottom:6px;';
        t.textContent = title || 'Hakuna kitu bado';
        var s = document.createElement('p');
        s.style.cssText = 'font-size:12.5px;margin:0 0 14px;line-height:1.5;';
        s.textContent = subtitle || '';
        wrap.appendChild(ic); wrap.appendChild(t); wrap.appendChild(s);
        if (actionLabel) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = actionLabel;
            btn.style.cssText = 'padding:11px 20px;background:#18A982;color:#fff;border:none;border-radius:11px;font-weight:800;font-size:12.5px;cursor:pointer;';
            btn.addEventListener('click', function () { if (actionFn) actionFn(); });
            wrap.appendChild(btn);
        }
        return wrap;
    };
})();
