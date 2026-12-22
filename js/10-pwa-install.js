/* ==== js/10-pwa-install.js ==== */
// ============================================================
// SOKOHAI PWA INSTALL PROMPT (Phase 3.10) — 100% ADDITIVE
// Inakamata beforeinstallprompt, inaonyesha banner nzuri
// (badala ya prompt ya browser), inakumbuka uamuzi wa user.
// Haionyeshi kama app imeshasakwa (standalone) au user
// amekataa awali (localStorage).
// ============================================================
(function () { 'use strict';
    var KEY = 'sokohai_install_dismissed';
    var DOWNLOAD_KEY = 'sokohai_android_download_dismissed_v2';
    var POSITION_KEY = 'sokohai_android_download_position_v2';
    var SESSION_KEY = 'sokohai_android_download_dismissed_session';
    var deferred = null;

    function standalone() {
        return window.matchMedia && window.matchMedia('(display-mode: standalone)').matches ||
               navigator.standalone === true;
    }

    function configuredDownload() {
        var meta = document.querySelector('meta[name="skh-android-apk-url"]');
        var url = meta && String(meta.content || '').trim();
        var version = meta && String(meta.getAttribute('data-version') || '').replace(/[^0-9A-Za-z._-]/g, '').slice(0, 32);
        var sizeBytes = meta ? Number(meta.getAttribute('data-size')) : NaN;
        if (!url || !version || !Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) return null;
        try {
            var parsed = new URL(url, location.href);
            if (parsed.protocol !== 'https:' || parsed.hostname !== 'sokohai.com' ||
                !/^\/downloads\/[A-Za-z0-9._-]+\.apk$/i.test(parsed.pathname) || parsed.search || parsed.hash) return null;
            return { url: parsed.href, version: version, sizeBytes: sizeBytes, meta: meta };
        } catch (e) { return null; }
    }

    function installNativeDownloadOffer() {
        if (!document.body) return;
        try {
            if (new URLSearchParams(location.search).get('source') === 'android-hybrid') return;
        } catch (e) {}
        if (document.getElementById('skhInstallBanner') || document.getElementById('skhApkDownloadWidget')) return;
        var release = configuredDownload();
        if (!release) return;

        var widget = document.createElement('aside');
        widget.id = 'skhApkDownloadWidget';
        widget.setAttribute('role', 'region');
        widget.setAttribute('aria-label', 'Pakua programu ya SokoHai');
        var card = document.createElement('div');
        card.className = 'skh-apk-card';
        var brand = document.createElement('img');
        brand.className = 'skh-apk-icon';
        brand.src = '/icon-192.png';
        brand.alt = '';
        brand.width = 40;
        brand.height = 40;
        brand.decoding = 'async';
        var copy = document.createElement('div');
        copy.className = 'skh-apk-copy';
        var heading = document.createElement('b');
        heading.textContent = 'SokoHai kwa Android';
        var facts = document.createElement('small');
        var isRelease = release.meta.getAttribute('data-build') === 'release';
        facts.textContent = (isRelease ? '' : 'APK ya majaribio/debug — si toleo la kutolewa. · ') +
            'Toleo ' + release.version + ' · ' + (release.sizeBytes / 1048576).toFixed(1) + ' MB';
        copy.appendChild(heading);
        copy.appendChild(facts);

        var download = document.createElement('a');
        download.className = 'skh-apk-download';
        download.href = release.url;
        download.textContent = 'Pakua SokoHai App';
        download.setAttribute('rel', 'noopener');
        download.setAttribute('aria-label', 'Pakua APK ya SokoHai, toleo ' + release.version);

        var move = document.createElement('button');
        move.className = 'skh-apk-move';
        move.type = 'button';
        move.textContent = '⠿';
        move.setAttribute('aria-label', 'Hamisha kitufe cha kupakua');
        move.title = 'Buruta ili kuhamisha';

        var dismiss = document.createElement('button');
        dismiss.className = 'skh-apk-dismiss';
        dismiss.type = 'button';
        dismiss.textContent = '×';
        dismiss.setAttribute('aria-label', 'Ficha kitufe cha kupakua');

        var restore = document.createElement('button');
        restore.className = 'skh-apk-restore';
        restore.type = 'button';
        restore.textContent = 'SokoHai App';
        restore.setAttribute('aria-label', 'Onyesha tena kitufe cha kupakua SokoHai');

        card.appendChild(brand);
        card.appendChild(copy);
        card.appendChild(move);
        card.appendChild(download);
        card.appendChild(dismiss);
        widget.appendChild(card);
        widget.appendChild(restore);
        document.body.appendChild(widget);

        var dismissed = false;
        var savedPosition = null;
        try {
            dismissed = localStorage.getItem(DOWNLOAD_KEY) === '1' || sessionStorage.getItem(SESSION_KEY) === '1';
            savedPosition = JSON.parse(localStorage.getItem(POSITION_KEY) || 'null');
        } catch (e) {}
        card.hidden = dismissed;
        restore.hidden = !dismissed;
        if (savedPosition && Number.isFinite(savedPosition.left) && Number.isFinite(savedPosition.top)) {
            setPosition(savedPosition.left, savedPosition.top, false);
        }

        function setPosition(left, top, save) {
            var rect = widget.getBoundingClientRect();
            var x = Math.max(8, Math.min(left, window.innerWidth - rect.width - 8));
            var y = Math.max(8, Math.min(top, window.innerHeight - rect.height - 8));
            widget.style.left = x + 'px';
            widget.style.top = y + 'px';
            widget.style.right = 'auto';
            widget.style.bottom = 'auto';
            widget.classList.add('skh-apk-positioned');
            if (save) {
                try { localStorage.setItem(POSITION_KEY, JSON.stringify({ left: x, top: y })); } catch (e) {}
            }
        }

        dismiss.addEventListener('click', function () {
            card.hidden = true;
            restore.hidden = false;
            try { localStorage.setItem(DOWNLOAD_KEY, '1'); } catch (e) {}
        });
        restore.addEventListener('click', function () {
            card.hidden = false;
            restore.hidden = true;
            try {
                localStorage.removeItem(DOWNLOAD_KEY);
                sessionStorage.removeItem(SESSION_KEY);
            } catch (e) {}
        });

        var drag = null;
        move.addEventListener('pointerdown', function (event) {
            if (event.button !== 0 && event.pointerType !== 'touch') return;
            var rect = widget.getBoundingClientRect();
            drag = { id: event.pointerId, x: event.clientX - rect.left, y: event.clientY - rect.top };
            widget.classList.add('skh-apk-dragging');
            try { move.setPointerCapture(event.pointerId); } catch (e) {}
            event.preventDefault();
        });
        move.addEventListener('pointermove', function (event) {
            if (!drag || event.pointerId !== drag.id) return;
            setPosition(event.clientX - drag.x, event.clientY - drag.y, false);
        });
        function endDrag(event) {
            if (!drag || (event && event.pointerId !== drag.id)) return;
            var rect = widget.getBoundingClientRect();
            setPosition(rect.left, rect.top, true);
            drag = null;
            widget.classList.remove('skh-apk-dragging');
        }
        move.addEventListener('pointerup', endDrag);
        move.addEventListener('pointercancel', endDrag);
        move.addEventListener('lostpointercapture', endDrag);
        move.addEventListener('keydown', function (event) {
            var delta = event.shiftKey ? 24 : 8;
            var offsets = { ArrowLeft: [-delta, 0], ArrowRight: [delta, 0], ArrowUp: [0, -delta], ArrowDown: [0, delta] };
            var offset = offsets[event.key];
            if (!offset) return;
            var rect = widget.getBoundingClientRect();
            setPosition(rect.left + offset[0], rect.top + offset[1], true);
            event.preventDefault();
        });
        window.addEventListener('resize', function () {
            if (!widget.classList.contains('skh-apk-positioned')) return;
            var rect = widget.getBoundingClientRect();
            setPosition(rect.left, rect.top, true);
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', installNativeDownloadOffer, { once: true });
    } else {
        installNativeDownloadOffer();
    }

    // Muda umemalizika? (decay ya siku 7 — ruhusu kuuliza tena baada ya muda)
    try {
        var t = parseInt(localStorage.getItem(KEY) || '0', 10);
        if (t && (Date.now() - t) < 7 * 24 * 3600 * 1000) return; // amekataa karibuni
    } catch (e) { /* localStorage haipatikani — endelea */ }

    window.addEventListener('beforeinstallprompt', function (e) {
        e.preventDefault();
        deferred = e;
        showBanner();
    });

    function showBanner() {
        if (standalone() || document.getElementById('skhInstallBanner')) return;

        var b = document.createElement('div');
        b.id = 'skhInstallBanner';

        var ico = document.createElement('span');
        ico.className = 'skh-inst-ico';
        ico.textContent = '';

        var txt = document.createElement('div');
        txt.className = 'skh-inst-txt';
        var t1 = document.createElement('b'); t1.textContent = 'Weka SOKOHAI kwenye simu yako';
        var t2 = document.createElement('small'); t2.textContent = 'Haraka, nje ya browser — bila kuilipia duka la apps';
        txt.appendChild(t1); txt.appendChild(t2);

        var go = document.createElement('button');
        go.className = 'skh-inst-go';
        go.type = 'button';
        go.textContent = 'WEKA';
        go.addEventListener('click', async function () {
            if (!deferred) { b.remove(); return; }
            deferred.prompt();
            try { await deferred.userChoice; } catch (e) {}
            deferred = null;
            b.remove();
        });

        var no = document.createElement('button');
        no.className = 'skh-inst-no';
        no.type = 'button';
        no.textContent = 'Sasa Hivi';
        no.addEventListener('click', function () {
            try { localStorage.setItem(KEY, String(Date.now())); } catch (e) {}
            b.remove();
        });

        b.appendChild(ico); b.appendChild(txt); b.appendChild(go); b.appendChild(no);

        // Usifunike content ya chini kabisa — ruhusu scroll
        b.addEventListener('click', function (e) {
            if (e.target === b) b.remove();
        });

        document.body.appendChild(b);
        // Ondoka yenyewe baada ya sekunde 30
        setTimeout(function () { if (document.body.contains(b)) b.remove(); }, 30000);
    }

    window.addEventListener('appinstalled', function () {
        var b = document.getElementById('skhInstallBanner');
        if (b) b.remove();
        if (window.sokohaiToast) window.sokohaiToast(' SOKOHAI imesakwa kwenye simu yako!', 'success', 4000);
    });
})();
