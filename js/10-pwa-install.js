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
    var DOWNLOAD_KEY = 'sokohai_android_download_dismissed';
    var SESSION_KEY = 'sokohai_android_download_dismissed_session';
    var deferred = null;

    function standalone() {
        return window.matchMedia && window.matchMedia('(display-mode: standalone)').matches ||
               navigator.standalone === true;
    }

    // Compact Android APK offer only if the owner configures the production HTTPS URL.
    // Dismissal is saved for the current browser session, surviving SPA route changes.
    function configuredDownload() {
        var meta = document.querySelector('meta[name="skh-android-apk-url"]');
        var url = meta && String(meta.content || '').trim();
        if (!url) return null;
        try {
            var parsed = new URL(url, location.href);
            return parsed.protocol === 'https:' && parsed.hostname === 'sokohai.com' ? parsed.href : null;
        } catch (e) { return null; }
    }

    function installNativeDownloadOffer() {
        if (!/android/i.test(navigator.userAgent) || standalone() || !document.body) return;
        try {
            if (new URLSearchParams(location.search).get('source') === 'android-hybrid') return;
        } catch (e) {}
        if (document.getElementById('skhInstallBanner') || document.getElementById('skhPwaInstallBanner')) return;
        var apkUrl = configuredDownload();
        if (!apkUrl) return;
        try {
            if (sessionStorage.getItem(SESSION_KEY) === '1' || localStorage.getItem(DOWNLOAD_KEY) === '1') return;
        } catch (e) {}

        var banner = document.createElement('aside');
        banner.id = 'skhPwaInstallBanner';
        banner.setAttribute('role', 'region');
        banner.setAttribute('aria-label', 'Pakua programu ya SokoHai');
        var copy = document.createElement('div');
        copy.className = 'skh-inst-txt';
        var heading = document.createElement('b'); heading.textContent = 'SokoHai kwa Android';
        // [APK DOWNLOAD 2026-12-12] Version/size/build come from the meta tag written from
        // downloads/sokohai-android.json (tools/prepare_android_download.mjs). Without data-build="release"
        // the APK is always labelled as a test/debug build.
        var meta = document.querySelector('meta[name="skh-android-apk-url"]');
        var ver = meta && String(meta.getAttribute('data-version') || '').replace(/[^0-9A-Za-z._-]/g, '').slice(0, 32);
        var bytes = meta ? Number(meta.getAttribute('data-size')) : NaN;
        var isRelease = !!meta && meta.getAttribute('data-build') === 'release';
        var facts = [];
        if (ver) facts.push('Toleo ' + ver);
        if (isFinite(bytes) && bytes > 0) facts.push((bytes / 1048576).toFixed(1) + ' MB');
        var date = meta && String(meta.getAttribute('data-date') || '');
        if (/^\d{4}-\d{2}-\d{2}$/.test(date)) facts.push(date.split('-').reverse().join('/'));
        var note = document.createElement('small');
        note.textContent = (isRelease ? '' : 'APK ya majaribio/debug — si toleo la kutolewa.') + (facts.length ? (isRelease ? '' : ' · ') + facts.join(' · ') : '');
        if (!note.textContent) note.textContent = 'Programu ya Android';
        copy.appendChild(heading);
        copy.appendChild(note);

        var download = document.createElement('a');
        download.className = 'skh-inst-go';
        download.href = apkUrl;
        download.textContent = 'Download SokoHai App';
        download.setAttribute('rel', 'noopener');
        download.setAttribute('aria-label', 'Pakua APK ya Android ya SokoHai');

        var dismiss = document.createElement('button');
        dismiss.className = 'skh-inst-no';
        dismiss.type = 'button';
        dismiss.textContent = '×';
        dismiss.setAttribute('aria-label', 'Ondoa banner ya kupakua');
        dismiss.addEventListener('click', function () {
            try { sessionStorage.setItem(SESSION_KEY, '1'); } catch (e) {}
            banner.remove();
        });
        banner.appendChild(copy);
        banner.appendChild(download);
        banner.appendChild(dismiss);
        document.querySelector('.sticky-top-section')?.appendChild(banner);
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
