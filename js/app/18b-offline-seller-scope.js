/* ============================================================================
   OFFLINE SELLER IDENTITY SCOPE — SokoHai
   [AGENT/OFFLINE-SELLER COMPLETION 2026-12-24]

   TATIZO LILILOZIBIKA (HALISI, limepatikana kwa ukaguzi):
     Kichwa cha foleni ya mauzo ya nje ya mtandao kilitumika kwa wauzaji wote:
       const POS_OFFLINE_QUEUE_KEY = 'sokohai_offline_sales';
     Hivyo:
       - Muuzaji A anaandika mauzo bila mtandao -> yanabaki kwenye foleni.
       - Muuzaji B anaingia kwenye KIFAA KILEKILE -> B anaona "Pending N" na
         maelezo ya mauzo ya A (soko, bei, mteja).
       - Kitendo cha sync (18-cockpit.js) hupiga `posSale` kwa kila kipengele
         cha foleni; kwa kipengele cha A, server inakataa (cashierId si B) na
         kipengele kinaunganishwa kuwa FAILED -> MAUZO YA A YAMEHARIBIKA.
       - `14-sync.js` inasambaa `sokohai_offline_sales` kwenye `user_state/{uid}`,
         hivyo kipengele cha A kinaenezwa hadi kifaa cha B (LWW).

   SULUHISHO:
     1) Kila muuzaji ana kichwa chake: `sokohai_offline_sales__v1__<uid>`.
     2) Kichwa cha zamani cha pamoja kinaendelea kusomwa kwa MUZAJI WA SASA TU,
        na kwa kila kitu kilichopo humo: ni sawa tu kama `cashierId === uid`.
        Kitu cha mtu mwingine hakionekani, hakipitiwi, na HAKIONDOSHESHIVI
        kwenye hali ya FAILED.
     3) Ufunguo HAUWEKWI kwenye vitu — `user_state` inabadilishwa kuwa
        "mkuu" (source of truth): vitu vya muuzaji mwingine huvutwa kutoka
        kwenye rekodi yake mwenyewe, si kutoka kwenye foleni ya pamoja.

   USIOBADILIKIKA:
     - Muuzaji mmoja, kifaa kimoja, bila mgongano: tabia ile ile kabisa.
     - Server bado ni mamlaka ya mwisho (`cashierId`, business scope, stock).
============================================================================ */
(function () {
    'use strict';

    var LEGACY_KEY = 'sokohai_offline_sales';
    var PREFIX = 'sokohai_offline_sales__v1__';
    var NS = 'sokohai_offline_scope';

    // UID ni tokeni salama ya kichwa (Firebase uid: herufi, nambari, - na _).
    function safeUid(uid) {
        if (!uid || typeof uid !== 'string') return '';
        var v = uid.trim();
        if (!/^[A-Za-z0-9_-]{6,128}$/.test(v)) return '';
        return v;
    }

    function scopedKey(uid) {
        var u = safeUid(uid);
        return u ? PREFIX + u : '';
    }

    function isScopedKey(k) {
        return typeof k === 'string' && k.indexOf(PREFIX) === 0;
    }

    function uidOfScopedKey(k) {
        return isScopedKey(k) ? k.slice(PREFIX.length) : '';
    }

    // ---------- mfumo wa kumbukumbu ----------
    var store = null;
    try { store = window.localStorage; } catch (e) { store = null; }

    // ---------- hali ya sasa ----------
    var currentUid = '';
    var listeners = [];

    function notify(event) {
        listeners.forEach(function (fn) {
            try { fn(event); } catch (e) { /* listener mbaya haizuii wengine */ }
        });
    }

    function readJSON(key, fallback) {
        if (!store) return fallback;
        try {
            var raw = store.getItem(key);
            if (!raw) return fallback;
            var parsed = JSON.parse(raw);
            return parsed === null || parsed === undefined ? fallback : parsed;
        } catch (e) { return fallback; }
    }

    function writeJSON(key, value) {
        if (!store) return false;
        try { store.setItem(key, JSON.stringify(value)); return true; }
        catch (e) { return false; }
    }

    // ---------- mgawanyiko wa foleni ----------
    // Vitu vilivyopo kwenye foleni ya pamoja, vilivyowekwa kwa UID zao.
    function splitLegacyQueue() {
        var raw = readJSON(LEGACY_KEY, []);
        var list = Array.isArray(raw) ? raw : [];
        var byUid = Object.create(null);
        var unknown = [];
        list.forEach(function (item) {
            if (!item || typeof item !== 'object') { unknown.push(item); return; }
            var owner = safeUid(item.cashierId || item.sellerId || item.ownerUid || '');
            if (!owner) { unknown.push(item); return; }
            if (!byUid[owner]) byUid[owner] = [];
            byUid[owner].push(item);
        });
        return { byUid: byUid, unknown: unknown, raw: raw, total: list.length };
    }

    // ---------- API ----------
    var api = {
        LEGACY_KEY: LEGACY_KEY,
        PREFIX: PREFIX,
        NAMESPACE: NS,
        scopedKey: scopedKey,
        isScopedKey: isScopedKey,
        uidOfScopedKey: uidOfScopedKey,
        safeUid: safeUid,

        currentUid: function () { return currentUid; },

        key: function (uid) {
            return scopedKey(uid || currentUid) || '';
        },

        // Kichwa cha kusoma: cha sasa kama kipo, vinginevyo cha zamani (kwa
        // kipengele cha mtu huyu tu — 17-hub ndio anayechuja).
        readKey: function (uid) {
            var u = uid || currentUid;
            var k = scopedKey(u);
            if (k && store && store.getItem(k) !== null) return k;
            return LEGACY_KEY;
        },

        readQueue: function (uid) {
            var u = uid || currentUid;
            var k = this.key(u);
            if (!k) return [];
            var v = readJSON(k, []);
            return Array.isArray(v) ? v : [];
        },

        writeQueue: function (queue, uid) {
            var u = uid || currentUid;
            var k = this.key(u);
            if (!k) return false;
            return writeJSON(k, Array.isArray(queue) ? queue : []);
        },

        // Kipengele kinamilikiwa na nani? '' = hakijulikani (hakiwekwi kwa mtu).
        // `userId` ni ufunguo wa kawaida katika tangazo/bidhaa (00-bootstrap.js
        // hurekebisha `userId: skh.currentUser.uid`), hivyo ni sehemu ya orodha.
        ownerOf: function (item) {
            if (!item || typeof item !== 'object') return '';
            return safeUid(item.cashierId || item.sellerId || item.ownerUid || item.userId || '');
        },

        // Mwongozo wa kuchuja: ni kipengele gani cha foleni ya pamoja
        // kinahusiana na `uid`?
        mine: function (item, uid) {
            var u = safeUid(uid || currentUid);
            if (!u) return false;
            var owner = this.ownerOf(item);
            return owner === u;
        },

        splitLegacyQueue: splitLegacyQueue,

        // Mwitu wa mabadiliko ya utambulisho.
        onChange: function (fn) {
            if (typeof fn !== 'function') return function () {};
            listeners.push(fn);
            return function () {
                var i = listeners.indexOf(fn);
                if (i >= 0) listeners.splice(i, 1);
            };
        },

        // ---------- shughuli ----------
        // Tumia wakati mtumiaji anaingia: gawanya foleni ya pamoja kwa UID,
        // kisha andika kila sehemu kwenye kichwa chake.
        adopt: function (uid) {
            var u = safeUid(uid);
            if (!u) return { adopted: false, reason: 'no-uid' };
            var split = splitLegacyQueue();
            var wrote = 0;

            // [BUG 2026-12-24] Mlinganyo wa awali ulikuwa `m.queueId === item.queueId`
            // ndani ya array MOJA — hivyo kila kitu kililingana na nafasi yake yeye
            // mwenyewe. Sasa tunatumia funguo halisi ya kipekee.
            function identityOf(item) {
                if (!item || typeof item !== 'object') return '';
                return String(item.queueId || item.idempotencyKey || '');
            }
            function mergeInto(key, items) {
                var existing = readJSON(key, []);
                var merged = Array.isArray(existing) ? existing.slice() : [];
                var seen = Object.create(null);
                merged.forEach(function (m) {
                    var id = identityOf(m);
                    if (id) seen[id] = true;
                });
                items.forEach(function (item) {
                    var id = identityOf(item);
                    if (id && seen[id]) return;
                    if (id) seen[id] = true;
                    merged.push(item);
                });
                return writeJSON(key, merged) ? merged.length : 0;
            }

            Object.keys(split.byUid).forEach(function (owner) {
                var key = scopedKey(owner);
                if (!key) return;
                wrote += mergeInto(key, split.byUid[owner]);
            });

            // [BUG] Kichwa cha mtu anayeingia lazima kijengwe HATA kama hakuna
            // kitu cha kuhamisha — vinginevyo `readKey` inarudi kichwa kichwa cha
            // pamoja na kila muuzaji hurudi kwenye foleni ya wote.
            // Kumbuka: `mergeInto` inaunganisha, SI kuandika tena — hivyo
            // kuita mara mbili kwa kipengele kimoja hakuna madhara.
            var ownKey = scopedKey(u);
            if (ownKey && readJSON(ownKey, null) === null) {
                // Kichwa hakipo: anzisha (hata kama ni tupu).
                writeJSON(ownKey, []);
            }

            currentUid = u;
            notify({ type: 'adopt', uid: u, legacyItems: split.total, written: wrote });
            return { adopted: true, legacyItems: split.total, written: wrote, unknown: split.unknown.length };
        },

        // Tumia wakati mtumiaji anatoka: sambaa foleni yake kwenye kichwa
        // chake (ili isiingiliane na mwingine), kisha fanya foleni ya pamoja
        // ibaki tu na vitu vya wengine / visivyojulikana.
        release: function (uid) {
            var u = safeUid(uid || currentUid);
            if (!u) return { released: false };
            var split = splitLegacyQueue();
            var mine = split.byUid[u] || [];
            var key = scopedKey(u);
            if (key) {
                // [BUG 2026-12-24] Hapa hapo awali PALIKUWA `if (key && mine.length)` —
                // muuzaji asiye na kitu kipya kwenye foleni ya pamoja (kwa sababu
                // zote zimesawazishwa tayari) HAALITUMI kichwa chake, na kisha
                // foleni ya pamoja ilianuliwa bila zile kipengele => KUPOTEZA DATA.
                // Sasa kichwa hujengwa daima.
                var existing = readJSON(key, []);
                var merged = Array.isArray(existing) ? existing.slice() : [];
                mine.forEach(function (item) {
                    var dup = merged.some(function (m) {
                        return m && item && (m.queueId === item.queueId || m.idempotencyKey === item.idempotencyKey);
                    });
                    if (!dup) merged.push(item);
                });
                writeJSON(key, merged);
            }
            // Vitu vya wengine na visivyojulikana havieleketwi kwa mtu yeyote.
            var remaining = split.unknown.slice();
            Object.keys(split.byUid).forEach(function (owner) {
                if (owner !== u) remaining = remaining.concat(split.byUid[owner]);
            });
            writeJSON(LEGACY_KEY, remaining);
            currentUid = '';
            notify({ type: 'release', uid: u, keptForOthers: remaining.length });
            return { released: true, keptForOthers: remaining.length };
        },

        // Kosa dogo: hakiki kilichoandikwa, hakuna kitu kinachoondolewa.
        audit: function () {
            var split = splitLegacyQueue();
            var keys = [];
            if (store) {
                for (var i = 0; i < store.length; i += 1) {
                    var k = store.key(i);
                    if (isScopedKey(k)) keys.push(k);
                }
            }
            return {
                legacyKey: LEGACY_KEY,
                legacyItems: split.total,
                legacyOwners: Object.keys(split.byUid),
                unknown: split.unknown.length,
                scopedKeys: keys,
                currentUid: currentUid
            };
        }
    };

    window.skhOfflineScope = api;
})();
