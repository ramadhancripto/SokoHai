/* ==== js/app/104-chat-shell.js ==== */
/* =====================================================================
   SokoHai — [CHAT SHELL 2026-11]
   Viongezeo vya UI ya mazungumzo: emoji/hisia, menyu ya biashara ndani ya
   upau wa kuandika, na kitufe cha kurekodi sauti kinachoonekana wazi.

   Hii ni SHELL pekee — haibadilishi mtiririko wa kutuma ujumbe
   (`sendMessage`), negotiation, wala oda. Kila kitufe kinaita function
   iliyopo tayari.
   ===================================================================== */
(function () {
    'use strict';

    /* ------------------------------------------------ 1. EMOJI & HISIA */
    /* [COMPOSER 2026-12-25] Emoji zinapangwa kwa MAKUNDI + "za hivi karibuni".
       Chanzo kimoja (CATS) kinajenga vitufe; kila emoji inaingizwa mahali pa
       cursor ndani ya #chatInput, kisha picker inajifunga. Za hivi karibuni
       zinahifadhiwa kwenye localStorage ya kifaa hiki pekee (hakuna backend,
       hakuna data ya mtumiaji inayotumwa). */
    var CATS = [
        { id: 'hisia', label: 'Hisia', list: [
            '😀', '😄', '😊', '🙂', '😉', '😍', '🤩', '😘', '😎', '😅', '😢', '😮',
            '🤔', '😴', '🫡', '🤗', '😇', '😂', '🥰', '😌', '😞', '😤'
        ] },
        { id: 'ishara', label: 'Ishara', list: [
            '🤝', '👍', '👏', '🙏', '💪', '👌', '✌️', '👋', '🫱', '☝️', '🤙', '👊'
        ] },
        { id: 'biashara', label: 'Biashara', list: [
            '🛒', '📦', '🚚', '💰', '💵', '📱', '🏷️', '🧾', '🤝', '📉', '📈', '🏪',
            '💳', '🧮', '📋', '🚀'
        ] },
        { id: 'alama', label: 'Alama', list: [
            '❤️', '🧡', '💚', '💙', '🔥', '✨', '🎉', '💯', '📍', '⏰', '✅', '❌',
            '⚠️', '📞', '📷', '🔒', '⭐', '🆗'
        ] }
    ];
    var RECENT_KEY = 'skh_emoji_recent_v1';
    var RECENT_MAX = 16;
    var activeCat = CATS[0].id;

    function readRecent() {
        try {
            var raw = window.localStorage.getItem(RECENT_KEY);
            var arr = raw ? JSON.parse(raw) : [];
            return Array.isArray(arr) ? arr.filter(function (e) { return typeof e === 'string' && e; }) : [];
        } catch (e) { return []; }
    }
    function pushRecent(emoji) {
        if (!emoji) return;
        try {
            var arr = readRecent().filter(function (e) { return e !== emoji; });
            arr.unshift(emoji);
            window.localStorage.setItem(RECENT_KEY, JSON.stringify(arr.slice(0, RECENT_MAX)));
        } catch (e) { /* storage imezuiwa — hakuna madhara */ }
    }

    function emojiButtons(list) {
        return list.map(function (em) {
            return '<button type="button" data-emoji="' + em + '" aria-label="' + em + '">' + em + '</button>';
        }).join('');
    }

    function renderRecent() {
        var host = document.getElementById('chEmojiRecent');
        if (!host) return;
        var rec = readRecent();
        if (!rec.length) { host.hidden = true; host.innerHTML = ''; return; }
        host.hidden = false;
        host.setAttribute('aria-label', 'Zilizotumika hivi karibuni');
        host.innerHTML = emojiButtons(rec);
    }

    function renderCats() {
        var host = document.getElementById('chEmojiCats');
        if (!host) return;
        host.innerHTML = CATS.map(function (c) {
            return '<button type="button" role="tab" data-cat="' + c.id + '" aria-selected="' + (c.id === activeCat ? 'true' : 'false') + '"'
                + ' class="' + (c.id === activeCat ? 'is-active' : '') + '">' + c.label + '</button>';
        }).join('');
    }

    function renderGrid() {
        var host = document.getElementById('chEmojiGrid');
        if (!host) return;
        var cat = null;
        for (var i = 0; i < CATS.length; i++) if (CATS[i].id === activeCat) cat = CATS[i];
        host.innerHTML = emojiButtons(cat ? cat.list : []);
        if (host.scrollTop) host.scrollTop = 0;
    }

    function buildEmojiPicker() {
        var pop = document.getElementById('chEmojiPop');
        if (!pop) return;
        renderCats();
        renderRecent();
        renderGrid();
        if (pop.__wired) return;
        pop.__wired = true;
        pop.addEventListener('click', function (e) {
            var t = e.target;
            if (!t || !t.closest) return;
            var catBtn = t.closest('[data-cat]');
            if (catBtn) {
                activeCat = catBtn.getAttribute('data-cat') || activeCat;
                renderCats();
                renderGrid();
                return;
            }
            var b = t.closest('button[data-emoji]');
            if (!b) return;
            var em = b.getAttribute('data-emoji') || '';
            if (!em) return;
            insertIntoInput(em);
            pushRecent(em);
            renderRecent();
            /* Injifunga baada ya kuchagua — keyboard ya simu na picker yetu
               zisigongane kwenye nafasi ile ile. */
            closeAll(null);
        });
    }

    // Weka emoji mahali palipo na cursor ndani ya `#chatInput`.
    function insertIntoInput(txt) {
        var input = document.getElementById('chatInput');
        if (!input || !txt) return;
        var start = (input.selectionStart == null) ? input.value.length : input.selectionStart;
        var end = (input.selectionEnd == null) ? input.value.length : input.selectionEnd;
        input.value = input.value.slice(0, start) + txt + input.value.slice(end);
        var pos = start + txt.length;
        try { input.setSelectionRange(pos, pos); } catch (e) {}
        input.focus();
        try { input.dispatchEvent(new Event('input', { bubbles: true })); } catch (e2) {}
        syncComposerState();
    }

    /* -------------------------------------------------- 2. POPOVERS */
    var POPS = ['chEmojiPop', 'chPlusMenu'];   // [COMPOSER 2026-12-25] cart popover imeingizwa kwenye plus
    var BTNS = { chEmojiPop: 'chatEmojiBtn', chPlusMenu: 'chatPlusBtn' };

    function closeAll(exceptId) {
        POPS.forEach(function (id) {
            if (id === exceptId) return;
            var el = document.getElementById(id);
            if (el) el.hidden = true;
            var b = document.getElementById(BTNS[id]);
            if (b) { b.classList.remove('is-open'); b.setAttribute('aria-expanded', 'false'); }
        });
    }

    function togglePop(id, ev) {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        var el = document.getElementById(id);
        if (!el) return;
        var willOpen = !!el.hidden;
        closeAll(id);
        el.hidden = !willOpen;
        if (willOpen) fitPopovers();
        var b = document.getElementById(BTNS[id]);
        if (b) {
            b.classList.toggle('is-open', willOpen);
            b.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        }
    }

    window.skhChatPopClose = function () { closeAll(null); };
    window.skhChatToggleEmoji = function (ev) { togglePop('chEmojiPop', ev); };
    /* Kitufe cha cart kimeondolewa; function inabaki kwa compatibility (hakuna popover). */
    window.skhChatToggleTrade = function () { var b = document.getElementById('chatPlusBtn'); if (b) b.click(); };
    window.skhChatTogglePlusMenu = function (ev) { togglePop('chPlusMenu', ev); };

    function openPopover() {
        for (var i = 0; i < POPS.length; i++) {
            var pop = document.getElementById(POPS[i]);
            if (pop && !pop.hidden) return pop;
        }
        return null;
    }

    // Bonyeza nje au Escape → funga popovers zote.
    document.addEventListener('click', function (e) {
        var t = e.target;
        if (!t || !openPopover() || (t.closest && t.closest('.ch-pop, #chatPlusBtn, #chatEmojiBtn'))) return;
        closeAll(null);
    }, true);
    document.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented || !modal || !modal.getClientRects().length) return;
        var pop = openPopover();
        if (!pop) return;
        e.preventDefault(); // The navigation Back handler runs in the bubble phase.
        var restoreFocus = pop.contains(document.activeElement);
        closeAll(null);
        if (restoreFocus) document.getElementById(BTNS[pop.id])?.focus();
    }, true);

    /* ------------------------------ 3. KICHWA: hali ya mwenzako */
    // Hali inaandikwa na sehemu nyingine za mfumo (typing/etc); hii ni default
    // isiyo ya uongo: inaonyesha aina ya mazungumzo, si madai ya "online".
    window.skhChatHeaderStatus = function (text) {
        var sub = document.getElementById('chatSub');
        if (!sub) return;
        sub.textContent = text == null ? '' : String(text);
    };

    /* ------------------------------------- 4. CHIP YA KUREKODI SAUTI */
    var recTimer = null, recStart = 0;
    window.skhChatRecChip = function (on) {
        var chip = document.getElementById('chRecChip');
        var btn = document.getElementById('voiceBtn');
        var lbl = document.getElementById('chRecTime');
        if (btn) btn.classList.toggle('is-recording', !!on);
        if (chip) { chip.hidden = !on; chip.style.display = on ? 'flex' : 'none'; }
        if (recTimer) { clearInterval(recTimer); recTimer = null; }
        if (!on) { if (lbl) lbl.textContent = '0:00'; return; }
        recStart = Date.now();
        var tick = function () {
            if (!lbl) return;
            var s = Math.floor((Date.now() - recStart) / 1000);
            lbl.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
        };
        tick();
        recTimer = setInterval(tick, 500);
    };

    /* [CONV SPACE 2026-12-26] Mpangilio: [ + ] [ uga ] [ emoji ] [ ➤ ].
       Kitufe cha kutuma (➤) kinaonekana KILA WAKATI — mmiliki alisema hakuona
       kitufe cha kutuma. Kipaza sauti kimehamia kwenye menyu ya [+] kama
       "Ujumbe wa sauti (rekodi)" (#chPlusVoice) na kinaita #voiceBtn. */
    var lastTyping = null;
    function syncComposerState() {
        var composer = document.getElementById('chatComposer');
        var input = document.getElementById('chatInput');
        if (!composer || !input) return;
        var typing = !!(input.value && input.value.trim());
        if (typing === lastTyping) return;
        lastTyping = typing;
        composer.classList.toggle('is-typing', typing);
        /* [COMPOSER 2026-12-26] Send haifichwi tena (mmiliki: "sijaona send
           button"): inaonekana kila wakati, na mic iko kwenye menyu ya plus.
           Class `is-typing` inabaki kwa styling nyingine yoyote. */
    }
    window.skhChatSyncComposer = syncComposerState;

    /* ----------------------------------------------- 5. COMPOSER */
    var modal, composer, input;

    /* [TYPING 2026-12-25] Autosize used to run SYNCHRONOUSLY on every keystroke and
       forced layout twice (write height:auto → read scrollHeight). On a mid-range
       Android WebView that is the "typing inakuwa nzito" complaint: the caret
       waits for two full layout passes per character.
       Now: (1) the work is coalesced into one animation frame, (2) it is skipped
       entirely when the text length did not change (caret moves, arrows, IME
       pre-edit) — the height cannot have changed either, (3) the measured height
       is cached so an unchanged height does not touch the DOM at all.
       The typed character itself is never delayed: this only ever adjusts the
       field's height AFTER the browser has already painted the character. */
    var resizeFrame = 0, lastFieldHeight = -1, lastFieldLen = -1;

    function applyInputHeight() {
        resizeFrame = 0;
        if (!input || !input.getClientRects().length) return;
        var len = input.value ? input.value.length : 0;
        if (len === lastFieldLen) return; // nothing that can change the height
        lastFieldLen = len;
        var scrollTop = input.scrollTop;
        if (!len) {
            // Empty field: let CSS (min-height) own the height.
            if (lastFieldHeight !== 0) { input.style.height = ''; lastFieldHeight = 0; }
            return;
        }
        input.style.height = 'auto'; // shrink as well as grow; CSS caps the result
        var h = input.scrollHeight;
        /* [TYPING 2026-12-25 FIX] The height MUST be written back on every pass.
           The earlier version skipped the write when `h === lastFieldHeight` and
           left the field sitting at `height:auto` — which for a textarea means
           "as tall as the rows attribute". Result: once the message had grown to
           3 lines, the very next keystroke collapsed the field back to one line
           while scrollHeight still reported the grown text (measured: rendered
           48px, scrollHeight 69px). Caught by the multiline spec on a phone
           viewport. Writing the same px value again costs one style recalc and
           never leaves the element in the auto state. */
        input.style.height = h + 'px';
        lastFieldHeight = h;
        input.scrollTop = scrollTop;
    }

    function resizeInput(force) {
        if (force) { lastFieldLen = -1; lastFieldHeight = -1; }
        if (resizeFrame) return;
        resizeFrame = requestAnimationFrame(applyInputHeight);
    }
    // Draft restore, edit and send must not emit a user input event.
    var _rawResizeInput = resizeInput;   // sync wrapper inawekwa ndani ya init()
    window.skhChatResizeInput = resizeInput;

    function fitPopovers() {
        if (!composer || !openPopover()) return;
        var room = composer.getBoundingClientRect().top - modal.getBoundingClientRect().top;
        composer.style.setProperty('--ch-pop-room', Math.max(0, room) + 'px');
        // [MOBILE COMPOSER 2026-12-12] Also cap the open popover directly: Chrome may lay out the first frame of the
        // open animation with the previous inherited --ch-pop-room, briefly drawing the menu above the screen.
        var openPop = openPopover();
        if (openPop) openPop.style.maxHeight = Math.max(0, room) + 'px';
    }

    function init() {
        buildEmojiPicker();
        modal = document.getElementById('chatModal');
        composer = document.getElementById('chatComposer');
        input = document.getElementById('chatInput');
        if (!modal || !composer || !input) return;

        var composing = false;
        input.addEventListener('compositionstart', function () { composing = true; });
        input.addEventListener('compositionend', function () { composing = false; });
        input.addEventListener('blur', function () { composing = false; });
        // NB: a bare `addEventListener('input', resizeInput)` would pass the Event
        // object as `force` — truthy on every keystroke, which disables the cache.
        input.addEventListener('input', function () { resizeInput(false); syncComposerState(); });
        /* Send/mic swap lazima ifuate pia mabadiliko yasiyo ya kuandika: kutuma,
           kuhariri, draft restore (#chatInput.value huwekwa moja kwa moja na
           34-chat-core.js). Kila mmoja huita skhChatResizeInput, kwa hiyo
           tunapachika sync hapo badala ya kuongeza listeners kote. */
        var _resize = window.skhChatResizeInput;
        window.skhChatResizeInput = function (force) { syncComposerState(); if (typeof _resize === 'function') _resize(force); };
        input.addEventListener('change', syncComposerState);
        input.addEventListener('focus', syncComposerState);
        syncComposerState();
        input.addEventListener('keydown', function (e) {
            if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
            if (composing || e.isComposing || e.keyCode === 229 || typeof window.sendMessage !== 'function') return;
            e.preventDefault();
            if (!e.repeat) window.sendMessage();
        });

        var frame = 0;
        var vp = window.visualViewport;
        function syncViewport() {
            frame = 0;
            var keyboardViewport = vp && vp.height > 0 && vp.scale === 1;
            if (keyboardViewport) {
                modal.style.setProperty('--ch-vh', Math.floor(vp.height) + 'px');
                modal.style.setProperty('--ch-vtop', Math.max(0, vp.offsetTop) + 'px');
            } else {
                modal.style.removeProperty('--ch-vh');
                modal.style.removeProperty('--ch-vtop');
            }
            resizeInput(true); // width changed: same text can wrap to a different height
            fitPopovers();
        }
        function scheduleLayout() {
            if (!frame) frame = requestAnimationFrame(syncViewport);
        }
        if (vp) {
            vp.addEventListener('resize', scheduleLayout);
            vp.addEventListener('scroll', scheduleLayout);
        }
        window.addEventListener('resize', scheduleLayout);
        if (window.ResizeObserver) {
            var width = 0;
            var observer = new ResizeObserver(function () {
                var nextWidth = input.offsetWidth;
                if (nextWidth !== width) {
                    width = nextWidth;
                    scheduleLayout();
                }
                fitPopovers();
            });
            observer.observe(input);
            observer.observe(modal);
        }
        syncViewport();
        wireLongPress();
    }
    /* --------------------- 6. LONG-PRESS / RIGHT-CLICK MENYU YA UJUMBE */
    /* [ACTIONS 2026-12-25] Owner: "Ondoa maandishi ya actions yanayoonekana
       chini ya kila ujumbe (Jibu/Nakili/Zaidi). Long press ifungue contextual
       menu." Markup ya `.ch-actions` haitengenezwi tena (renderActions katika
       34-chat-core.js), na hapa tunafungua SHEET ILIYOPO — function ile ile
       inayotumiwa na menyu ya "⋯": window.skhChatMsgMenu → skhChatActions
       (Jibu · React · Nakili · Sambaza · Hifadhi · Hariri · Futa · Ripoti).
       Hakuna action mpya, hakuna mock: kila kitu ni flow iliyopo. */
    var LP = { timer: 0, x: 0, y: 0, msg: null, fired: 0 };
    var LP_MS = 480;          // muda wa kushikilia
    var LP_MOVE = 10;         // px za kusogeza zinazoghairi long-press (scroll)

    function clearLP() {
        if (LP.timer) { clearTimeout(LP.timer); LP.timer = 0; }
        if (LP.msg) LP.msg.classList.remove('is-longpressing');
        LP.msg = null;
    }

    function openMsgMenu(msgEl, x, y) {
        var id = msgEl && msgEl.getAttribute('data-msgid');
        if (!id || typeof window.skhChatMsgMenu !== 'function') return;
        LP.fired = Date.now();
        try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) {}
        window.skhChatMsgMenu(id, { clientX: x, clientY: y, preventDefault: function () {} });
    }

    function wireLongPress() {
        var stream = document.getElementById('chatMessages');
        if (!stream || stream.__lpWired) return;
        stream.__lpWired = true;

        stream.addEventListener('touchstart', function (e) {
            var msg = e.target && e.target.closest ? e.target.closest('.ch-msg[data-msgid]') : null;
            if (!msg || (e.touches && e.touches.length > 1)) return;
            clearLP();
            var t = e.touches && e.touches[0];
            LP.x = t ? t.clientX : 0;
            LP.y = t ? t.clientY : 0;
            LP.msg = msg;
            msg.classList.add('is-longpressing');
            LP.timer = setTimeout(function () {
                LP.timer = 0;
                var m = msg;
                msg.classList.remove('is-longpressing');
                openMsgMenu(m, LP.x, LP.y);
            }, LP_MS);
        }, { passive: true });

        stream.addEventListener('touchmove', function (e) {
            if (!LP.timer) return;
            var t = e.touches && e.touches[0];
            if (!t) return;
            if (Math.abs(t.clientX - LP.x) > LP_MOVE || Math.abs(t.clientY - LP.y) > LP_MOVE) clearLP();
        }, { passive: true });

        ['touchend', 'touchcancel'].forEach(function (evt) {
            stream.addEventListener(evt, function () { clearLP(); }, { passive: true });
        });

        // Menu imefunguliwa kwa long-press: click inayofuata isifungue link/kadi.
        stream.addEventListener('click', function (e) {
            if (Date.now() - LP.fired > 700) return;
            LP.fired = 0;
            e.preventDefault();
            e.stopPropagation();
        }, true);

        // Desktop: right-click (au menyu ya keyboard) ni njia ile ile.
        stream.addEventListener('contextmenu', function (e) {
            var msg = e.target && e.target.closest ? e.target.closest('.ch-msg[data-msgid]') : null;
            if (!msg) return;
            e.preventDefault();
            openMsgMenu(msg, e.clientX, e.clientY);
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
