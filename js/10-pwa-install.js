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
        var checksum = meta && String(meta.getAttribute('data-sha256') || '').trim().toLowerCase();
        if (!url || !version || !Number.isSafeInteger(sizeBytes) || sizeBytes <= 0 || (checksum && !/^[a-f0-9]{64}$/.test(checksum))) return null;
        try {
            var parsed = new URL(url, location.href);
            if (parsed.protocol !== 'https:' || parsed.hostname !== 'sokohai.com' ||
                !/^\/downloads\/[A-Za-z0-9._-]+\.apk$/i.test(parsed.pathname) || parsed.search || parsed.hash) return null;
            return { url: parsed.href, version: version, sizeBytes: sizeBytes, checksum: checksum, meta: meta };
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

        var downloadStatus = document.createElement('div');
        downloadStatus.className = 'skh-apk-status';
        downloadStatus.hidden = true;
        downloadStatus.setAttribute('role', 'status');
        downloadStatus.setAttribute('aria-live', 'polite');
        var progress = document.createElement('progress');
        progress.className = 'skh-apk-progress';
        progress.max = 100;
        progress.value = 0;
        progress.setAttribute('aria-label', 'Maendeleo ya upakuaji wa APK');
        var statusText = document.createElement('small');
        downloadStatus.appendChild(progress);
        downloadStatus.appendChild(statusText);

        download.addEventListener('click', async function (event) {
            event.preventDefault();
            if (download.getAttribute('aria-busy') === 'true') return;
            download.setAttribute('aria-busy', 'true');
            download.textContent = 'Inapakua…';
            downloadStatus.hidden = false;
            progress.hidden = false;
            progress.value = 0;
            statusText.textContent = 'Inajiandaa kupakua…';
            try {
                var response = await window.fetch(release.url, { cache: 'no-store', credentials: 'omit' });
                if (!response || !response.ok) throw new Error('download-http');
                var chunks = [];
                var loaded = 0;
                function updateProgress() {
                    progress.value = Math.min(100, Math.round(loaded / release.sizeBytes * 100));
                    statusText.textContent = 'Inapakua ' + (loaded / 1048576).toFixed(1) + ' / ' + (release.sizeBytes / 1048576).toFixed(1) + ' MB';
                }
                if (response.body && typeof response.body.getReader === 'function') {
                    var reader = response.body.getReader();
                    while (true) {
                        var result = await reader.read();
                        if (result.done) break;
                        if (!result.value || !result.value.length) continue;
                        loaded += result.value.length;
                        if (loaded > release.sizeBytes) {
                            try { await reader.cancel(); } catch (e) {}
                            throw new Error('download-size');
                        }
                        chunks.push(result.value);
                        updateProgress();
                    }
                } else {
                    var buffer = await response.arrayBuffer();
                    loaded = buffer.byteLength;
                    if (loaded > release.sizeBytes) throw new Error('download-size');
                    chunks.push(buffer);
                    updateProgress();
                }
                if (loaded !== release.sizeBytes) throw new Error('download-size');
                var blob = new Blob(chunks, { type: 'application/vnd.android.package-archive' });
                var apkHeader = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
                if (apkHeader.length !== 4 || apkHeader[0] !== 0x50 || apkHeader[1] !== 0x4b || apkHeader[2] !== 0x03 || apkHeader[3] !== 0x04) throw new Error('download-format');
                if (release.checksum) {
                    if (!window.crypto || !window.crypto.subtle || typeof window.crypto.subtle.digest !== 'function') throw new Error('download-checksum-unavailable');
                    var digest = await window.crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
                    var actualChecksum = Array.prototype.map.call(new Uint8Array(digest), function (byte) { return byte.toString(16).padStart(2, '0'); }).join('');
                    if (actualChecksum !== release.checksum) throw new Error('download-checksum');
                }
                var objectUrl = URL.createObjectURL(blob);
                var save = document.createElement('a');
                save.href = objectUrl;
                save.download = release.url.split('/').pop() || 'sokohai.apk';
                save.hidden = true;
                document.body.appendChild(save);
                save.click();
                save.remove();
                window.setTimeout(function () { URL.revokeObjectURL(objectUrl); }, 1000);
                progress.value = 100;
                statusText.textContent = 'Upakuaji umekamilika.';
            } catch (error) {
                progress.hidden = true;
                statusText.textContent = error && error.message === 'download-checksum'
                    ? 'Faili halijapita ukaguzi wa usalama. Jaribu tena baadaye.'
                    : 'Upakuaji umeshindikana. Kagua intaneti kisha ujaribu tena.';
            } finally {
                download.removeAttribute('aria-busy');
                download.textContent = 'Pakua SokoHai App';
            }
        });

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
        card.appendChild(downloadStatus);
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

/* ============================================================================
 * [APK DOWNLOAD UI 2026-12-24] "Download Android App" card.
 *
 * The card is filled from downloads/sokohai-android.json — the manifest written
 * ONLY by tools/release_android.mjs / .github/workflows/android-release.yml after
 * the APK passed every gate (package com.sokohai.app, non-debuggable, signed with
 * the release key, versionCode increasing, SHA-256 recorded from the exact bytes).
 *
 * FAIL-CLOSED, by design:
 *   - no manifest, unreachable manifest, or a manifest that fails any validation
 *     => the card shows an explicit "APK haipo bado" message and a DISABLED control.
 *     It never renders a link to a file that has not been proven to exist.
 *   - every value that reaches the DOM is plain text (textContent), never markup.
 *
 * The card is part of the page flow (see css/90-android-download.css) so it can
 * never cover site content, and it works on desktop as well as on Android.
 * ========================================================================== */
(function () { 'use strict';
    var MANIFEST_PATH = 'downloads/sokohai-android.json';
    var PACKAGE = 'com.sokohai.app';

    function inAppWebView() {
        try { return new URLSearchParams(location.search).get('source') === 'android-hybrid'; }
        catch (e) { return false; }
    }

    /** https everywhere; http only when the page itself is already http (local dev). */
    function safeUrl(value) {
        if (!value) return null;
        try {
            var u = new URL(String(value), location.href);
            if (u.protocol === 'https:') return u.href;
            if (u.protocol === 'http:' && location.protocol === 'http:') return u.href;
            return null;
        } catch (e) { return null; }
    }

    function manifestHref() {
        var meta = document.querySelector('meta[name="skh-android-release-manifest"]');
        var override = meta && String(meta.content || '').trim();
        return safeUrl(override) || safeUrl(MANIFEST_PATH);
    }

    /**
     * Where the APK may live. Same origin, or GitHub release assets (the
     * pipeline publishes there). Anything else is refused, as is any URL that
     * is not literally an .apk file or that carries credentials.
     */
    function apkHref(url, file) {
        // Fail closed: when the manifest declares a url it must be acceptable on
        // its own. Silently substituting `file` for a rejected url would hide a
        // misconfigured (or tampered) manifest behind a link that happens to work.
        var declared = url === undefined || url === null ? '' : String(url).trim();
        var raw = declared || (file === undefined || file === null ? '' : String(file).trim());
        var href = safeUrl(raw);
        if (!href) return null;
        var u;
        try { u = new URL(href); } catch (e) { return null; }
        if (u.username || u.password) return null;
        if (!/\.apk$/i.test(u.pathname)) return null;
        if (u.origin === location.origin) return u.href;
        if (u.hostname === 'github.com' || /(^|\.)githubusercontent\.com$/i.test(u.hostname)) return u.href;
        return null;
    }

    /** Strict validation. Anything doubtful => null => "not published". */
    function readManifest(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        if (raw.packageName !== PACKAGE) return null;
        if (raw.buildType !== 'release') return null;
        if (raw.debuggable === true) return null;
        var name = String(raw.versionName || '');
        if (!/^\d+\.\d+\.\d+[0-9A-Za-z._-]*$/.test(name)) return null;
        var code = Number(raw.versionCode);
        if (!isFinite(code) || Math.floor(code) !== code || code < 1) return null;
        var size = Number(raw.sizeBytes);
        if (!isFinite(size) || size <= 0) return null;
        var sha = String(raw.sha256 || '').toLowerCase();
        if (!/^[0-9a-f]{64}$/.test(sha)) return null;
        var href = apkHref(raw.url, raw.file);
        if (!href) return null;
        var date = String(raw.releaseDate || '');
        return {
            versionName: name, versionCode: code, sizeBytes: size, sha256: sha, href: href,
            releaseDate: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '',
            schemes: Array.isArray(raw.signingSchemes)
                ? raw.signingSchemes.slice(0, 3).map(function (s) { return String(s).replace(/[^a-z0-9.]/gi, ''); }).filter(Boolean)
                : []
        };
    }

    function mb(bytes) { return (bytes / 1048576).toFixed(1) + ' MB'; }

    function el(id) { return document.getElementById(id); }

    function chip(text, mono) {
        var s = document.createElement('span');
        if (mono) { var c = document.createElement('code'); c.textContent = text; s.appendChild(c); }
        else { s.textContent = text; }
        return s;
    }

    var DOWNLOAD_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" ' +
        'stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>' +
        '<polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';

    function setState(card, state) { card.setAttribute('data-skh-apk-state', state); }

    /** Unavailable: say so plainly, and leave the control disabled (no dead link). */
    function showUnavailable(card, reason) {
        setState(card, 'unavailable');
        var title = el('skhApkCardTitle');
        var text = el('skhApkCardText');
        var meta = el('skhApkCardMeta');
        if (title) title.textContent = 'Programu ya Android — toleo halijatolewa';
        if (text) {
            // [TOP CARD 2026-12-25] Ilijazindushwa: ujumbe mrefu ulifanya kadi
            // ifanye mistari 4 kwenye simu (231px kwa 320px). Ujumbe huu ni
            // mfupi zaidi lakini bado unaeleza ukweli kamili: hakuna APK,
            // litaonekana linaposasishwa, na sababu kama ipo.
            text.textContent = 'APK haipo bado kwenye tovuti. Litaonekana hapa mara tu linaposasishwa. ' + (reason || '');
        }
        if (meta) { meta.textContent = ''; meta.hidden = true; }
        var cta = el('skhApkCardCta');
        if (cta && cta.tagName === 'A') {
            // Downgrade a previously rendered link back to a disabled control.
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'skh-apk-card__cta';
            btn.id = 'skhApkCardCta';
            btn.disabled = true;
            btn.setAttribute('aria-disabled', 'true');
            btn.innerHTML = DOWNLOAD_SVG + '<span>Download Android App</span>';
            cta.parentNode && cta.parentNode.replaceChild(btn, cta);
        } else if (cta) {
            cta.disabled = true;
            cta.setAttribute('aria-disabled', 'true');
            cta.textContent = '';
            cta.innerHTML = DOWNLOAD_SVG + '<span>Download Android App</span>';
        }
    }

    function showAvailable(card, rel) {
        setState(card, 'available');
        var title = el('skhApkCardTitle');
        var text = el('skhApkCardText');
        if (title) title.textContent = 'Pakua Programu ya SokoHai kwa Android';
        if (text) {
            text.textContent = 'Programu kamili ya SokoHai kwa simu yako — soko, gumzo, ' +
                'SokoPay na malipo ya escrow, bila kuvinjari.';
        }
        var meta = el('skhApkCardMeta');
        if (meta) {
            meta.textContent = '';
            meta.appendChild(chip('Toleo ' + rel.versionName));
            meta.appendChild(chip(mb(rel.sizeBytes)));
            meta.appendChild(chip('versionCode ' + rel.versionCode));
            if (rel.releaseDate) meta.appendChild(chip(rel.releaseDate.split('-').reverse().join('/')));
            if (rel.schemes.length) meta.appendChild(chip('saini ' + rel.schemes.join(' + ')));
            meta.appendChild(chip('SHA-256 ' + rel.sha256.slice(0, 12) + '…', true));
            meta.hidden = false;
        }

        var slot = el('skhApkCardCtaSlot');
        if (!slot) return;
        slot.textContent = '';
        var a = document.createElement('a');
        a.className = 'skh-apk-card__cta';
        a.id = 'skhApkCardCta';
        a.href = rel.href;                       // the exact published APK, nothing else
        a.setAttribute('rel', 'noopener');
        a.setAttribute('aria-label',
            'Pakua SokoHai kwa Android, toleo ' + rel.versionName + ', ' + mb(rel.sizeBytes));
        a.innerHTML = DOWNLOAD_SVG + '<span>Download Android App</span>';
        // Honest failure feedback: if the published file cannot be reached the
        // user is told, instead of being left with a silent dead download.
        a.addEventListener('click', function () {
            try {
                var ac = new AbortController();
                var t = setTimeout(function () { ac.abort(); }, 8000);
                fetch(rel.href, { method: 'HEAD', signal: ac.signal, mode: 'no-cors' })
                    .then(function () { clearTimeout(t); })
                    .catch(function () {
                        clearTimeout(t);
                        if (window.sokohaiToast) {
                            window.sokohaiToast('Haiwezi kufikia faili ya APK kwa sasa. Jaribu tena baadaye.', 'error', 5000);
                        }
                    });
            } catch (e) { /* HEAD probe is best-effort; the link itself still works */ }
        });
        slot.appendChild(a);
    }

    function initCard() {
        var card = el('skhApkCard');
        if (!card) return;
        // No point offering a download of the app the user is already inside.
        if (inAppWebView()) { card.hidden = true; return; }

        var href = manifestHref();
        if (!href) { showUnavailable(card, ''); return; }
        if (typeof fetch !== 'function') { showUnavailable(card, ''); return; }

        var settled = false;
        var done = function (rel) {
            if (settled) return;
            settled = true;
            if (rel) showAvailable(card, rel);
            else showUnavailable(card, '');
        };
        // Never leave the card stuck on "loading".
        setTimeout(function () { done(null); }, 6000);

        fetch(href, { credentials: 'same-origin', cache: 'no-cache' })
            .then(function (r) {
                if (!r.ok) { done(null); return null; }
                return r.json();
            })
            .then(function (j) { if (j !== null && j !== undefined) done(readManifest(j)); })
            .catch(function () { done(null); });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initCard, { once: true });
    } else {
        initCard();
    }
})();
