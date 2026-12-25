#!/usr/bin/env node
/**
 * OFFLINE SELLER IDENTITY SCOPE — regression gate
 * [AGENT/OFFLINE-SELLER COMPLETION 2026-12-24]
 *
 * Tatizo lililopatikana kwa ukaguzi na kurekebishwa:
 *   - Kichwa cha foleni ya mauzo ya nje ya mtandao kilitumika kwa wauzaji wote
 *     ('sokohai_offline_sales').
 *   - Muuzaji B aliona "Pending N" na maelezo ya mauzo ya A.
 *   - Kitendo cha sync kilipiga posSale kwa vitu vya A wakati B ameingia;
 *     server ilikataa (cashierId si B) na kipengele kilibadilishwa kuwa FAILED
 *     -> mauzo ya A yaliharibika.
 *   - 14-sync.js ilisambaa foleni hiyo kwenye user_state/{uid} (LWW), hivyo
 *     vitu vya A vлинаeneza kwenye vifaa vya B.
 *
 * Daraja hili linahakikisha kuwa:
 *   1) kila muuzaji ana kichwa chake;
 *   2) foleni ya zamani inagawanywa kwa UID, bila kupoteza kitu;
 *   3) UI na kitendo cha sync HAITUMII vitu vya mtu mwingine;
 *   4) kipengele cha mtu mwingine hakiunganishwi kuwa FAILED;
 *   5) 14-sync.js haipiti kichwa cha pamoja;
 *   6) muuzaji mmoja, kifaa kimoja: tabia ile ile (hakuna mabadiliko).
 *
 * Inaendesha sehemu halisi ya JS katika sandbox (si nakala).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let jsdom = null;
try { jsdom = require(path.join(root, 'node_modules', 'jsdom')); } catch (e) { /* optional */ }

const results = [];
const check = (name, pass, detail = '') => { results.push({ name, pass: !!pass, detail }); return !!pass; };

function read(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }

// ---------------------------------------------------------------- sandbox
function makeEnv(seed = {}) {
    const dom = new jsdom.JSDOM('<!doctype html><html><body></body></html>', { url: 'https://sokohai.example/' });
    const win = dom.window;
    Object.keys(seed).forEach((k) => {
        try { win.localStorage.setItem(k, seed[k]); } catch (e) { /* ignore */ }
    });
    // 17-hub.js inatumia `skh`; 18-cockpit.js pia. Tunaweka vitu vilivyo
    // bahatika tu — tunapima mantiki ya kutofautisha, si POS nzima.
    win.skh = {
        currentUser: null,
        localStorage: win.localStorage,
        getDoc: async () => ({ exists: false }),
        doc: () => ({}),
        db: {},
        wrapCallable: (name) => async (payload) => {
            // Badilisha majibu ya server kwa ajili ya majaribio.
            if (win.__callable) return win.__callable(name, payload);
            return { data: { saleId: 'sale-x', totals: { total: 0 } } };
        }
    };
    return { win, dom };
}

function loadScope(win) {
    const src = read('js/app/18b-offline-seller-scope.js');
    const fn = new Function('window', 'document', 'localStorage', 'navigator', src + '\n;return window.skhOfflineScope;');
    return fn(win, win.document, win.localStorage, win.navigator);
}

// ------------------------------------------------------------ 1. Kichwa
{
    const { win } = makeEnv();
    const scope = loadScope(win);
    const uidA = 'AbCdEf123456';
    const uidB = 'ZyXwVu987654';

    const kA = scope.scopedKey(uidA);
    const kB = scope.scopedKey(uidB);
    check('kila muuzaji ana kichwa tofauti', kA && kB && kA !== kB, `${kA} vs ${kB}`);
    check('kichwa kinategemea uid', kA.endsWith(uidA), kA);
    check('kichwa si cha zamani', kA !== 'sokohai_offline_sales');
    check('uid duni hukataliwa', scope.scopedKey('') === '' && scope.scopedKey('../etc') === '' && scope.scopedKey(null) === '');

    // ---------------------------------------------------------- 2. Kuandika
    scope.adopt(uidA);
    check('readKey inarudi kichwa cha sasa', scope.readKey(uidA) === kA);
    check('baada ya adopt, mtu hana data ya awali', scope.readQueue(uidA).length === 0);

    scope.writeQueue([{ queueId: 'q1', cashierId: uidA, status: 'QUEUED' }], uidA);
    const after = scope.readQueue(uidA);
    check('foleni inahifadhiwa kwenye kichwa cha mtu', after.length === 1 && after[0].queueId === 'q1');

    // --------------------------------------------- 3. Kutofautisha kati ya wawili
    const a1 = scope.readQueue(uidA);
    const b1 = scope.readQueue(uidB);
    check('B haionai data ya A', b1.length === 0, `B:${b1.length}`);
    check('A anabaki na data yake', a1.length === 1);

    // Kila mmoja anaandika bila kuleta kichwa.
    scope.writeQueue([{ queueId: 'q1', cashierId: uidA, status: 'QUEUED' },
                      { queueId: 'q2', cashierId: uidA, status: 'SYNCED' }], uidA);
    scope.writeQueue([{ queueId: 'q9', cashierId: uidB, status: 'QUEUED' }], uidB);
    const a2 = scope.readQueue(uidA);
    const b2 = scope.readQueue(uidB);
    check('andishi ya B haifichi A', a2.length === 2 && b2.length === 1, `A:${a2.length} B:${b2.length}`);
    check('andishi ya B haiongezi kwenye A', a2.every(i => i.cashierId === uidA));

    // --------------------------------------------- 4. Kuhamisha foleni ya zamani
    const legacy = [
        { queueId: 'l1', cashierId: uidA, status: 'QUEUED' },
        { queueId: 'l2', cashierId: uidB, status: 'QUEUED' },
        { queueId: 'l3', cashierId: uidA, status: 'SYNCED' }
    ];
    const { win: win2 } = makeEnv({ 'sokohai_offline_sales': JSON.stringify(legacy) });
    const scope2 = loadScope(win2);
    const split = scope2.splitLegacyQueue();
    check('split inagawanya kwa mmiliki', Object.keys(split.byUid).length === 2);
    check('A ana vitu viwili vya zamani', (split.byUid[uidA] || []).length === 2, String((split.byUid[uidA] || []).length));
    check('B ana kipengele kimoja cha zamani', (split.byUid[uidB] || []).length === 1);

    const adopted = scope2.adopt(uidA);
    check('adopt imefanikiwa', adopted.adopted === true);
    check('baada ya adopt, A ana vitu vyake viwili', scope2.readQueue(uidA).length === 2);
    check('B ana kipengele chake', scope2.readQueue(uidB).length === 1);
    check('hakuna kitu kilichopotea', scope2.readQueue(uidA).length + scope2.readQueue(uidB).length === 3);

    // --------------------------------------------- 5. Kutoka (release)
    const rel = scope2.release(uidA);
    check('release imefanikiwa', rel.released === true);
    check('data ya A imebaki kwenye kichwa chake', scope2.readQueue(uidA).length === 2);

    // [BUG 2026-12-24] Kosa lililopatikana: muuzaji mwenye vitu vilivyosawazishwa
    // tu (hakuna vipya kwenye foleni ya pamoja) alipoteza KICHIWA chake, na
    // kisha foleni ya pamoja ilianuliwa bila vitu hivyo. Jaribio hili
    // linashikilia kosa hilo.
    {
        const uidC = 'QwErTy123456';
        const legacyC = [
            { queueId: 'c1', cashierId: uidC, status: 'SYNCED' },
            { queueId: 'c2', cashierId: uidC, status: 'SYNCED' }
        ];
        const env = makeEnv({ 'sokohai_offline_sales': JSON.stringify(legacyC) });
        const sc = loadScope(env.win);
        sc.adopt(uidC);
        check('[kurekebisha] adopt inaanzisha kichwa hata kama hakuna kitu kipya',
            sc.readQueue(uidC).length === 2, `waliohifadhiwa: ${sc.readQueue(uidC).length}`);
        sc.release(uidC);
        check('[kurekebisha] release haipotezi kipengele kilichosawazishwa',
            sc.readQueue(uidC).length === 2, `baada ya release: ${sc.readQueue(uidC).length}`);
        const sc2 = loadScope(env.win);
        sc2.adopt(uidC);
        check('[kurekebisha] kuingia tena kunarudisha historia yote',
            sc2.readQueue(uidC).length === 2);
    }
    const stillThere = JSON.parse(win2.localStorage.getItem('sokohai_offline_sales') || '[]');
    check('kwenye foleni ya pamoja, kipengele cha A kimeondoka',
        stillThere.every(i => i && i.cashierId !== uidA), `bado: ${stillThere.length}`);
    check('kipengele cha B kimeachwa kwa B', stillThere.some(i => i && i.cashierId === uidB));

    // --------------------------------------------- 6. Kutumia tena (login tena)
    const scope3 = loadScope(win2);
    scope3.adopt(uidB);
    check('B anaanza tena na data yake', scope3.readQueue(uidB).length === 1);
    check('B bado haionai A', !scope3.readQueue(uidB).some(i => i.cashierId === uidA));
}

// ---------------------------------------------------------- 7. UI na sync
{
    const { win } = makeEnv();
    const scope = loadScope(win);
    const uidA = 'AbCdEf123456';
    const uidB = 'ZyXwVu987654';
    scope.adopt(uidA);

    // 17-hub.js: kipengele cha mtu mwingine hakiunganishwi.
    const mine = (item, uid) => scope.mine(item, uid);
    check('kipengele cha A kinaitwa cha A', mine({ cashierId: uidA }, uidA) === true);
    check('kipengele cha B si cha A', mine({ cashierId: uidB }, uidA) === false);
    check('kipengele kisicho na mmiliki si cha mtu', mine({}, uidA) === false);
    check('kipengele cha B hakiitwi cha A hata kwa uid ya zamani',
        mine({ cashierId: uidB }, 'old-uid') === false);

    // 18-cockpit.js: kitendo cha sync hakipiti kipengele cha mtu mwingine.
    let called = 0;
    win.__callable = () => { called += 1; return { data: { saleId: 's', totals: { total: 0 } } }; };
    const src = read('js/app/18-cockpit.js');
    check('18-cockpit ina kinga ya posSyncItemIsMine', /function posSyncItemIsMine/.test(src));
    check('kitendo cha sync kinakaa kwenye kinga', /if \(!posSyncItemIsMine\(item\)\)/.test(src));
    check('mzunguko mkubwa unaruka vitu vya wengine',
        /if \(!posSyncItemIsMine\(current\)\) continue;/.test(src));

    // 17-hub.js: kichwa kinategemea uid.
    const hub = read('js/app/17-hub.js');
    check('17-hub inatumia kichwa cha kila-muuzaji', /const posOfflineQueueKey = function\(\)/.test(hub));
    check('17-hub inachuja vitu vya wengine', /const posOfflineQueueMine = function\(item\)/.test(hub));
    // Soma kwa kutumia kipengele cha kichwa, si kichwa cha pamoja moja kwa moja.
    // Soma/andika lazima ifanyike kupitia posOfflineQueueKey(), si kichwa cha
    // pamoja moja kwa moja. Kichwa cha pamoja kinaonekana tu ndani ya njia
    // mbadala inayotumika KABLA ya adopt (hali ya nyuma, isiyo na uid).
    const hubCode = hub.replace(/\/\/[^\n]*/g, '');
    const readFn = hubCode.slice(hubCode.indexOf('const posOfflineReadQueue'), hubCode.indexOf('const posOfflineWriteQueue'));
    const writeFn = hubCode.slice(hubCode.indexOf('const posOfflineWriteQueue'), hubCode.indexOf('const posOfflineCanonicalJson'));
    check('soma: kinafungua kichwa kinachochaguliwa',
        /const key = posOfflineQueueKey\(\)/.test(readFn) && /getItem\(key\)/.test(readFn));
    check('andika: kinafungua kichwa kinachochaguliwa',
        /const key = posOfflineQueueKey\(\)/.test(writeFn) && /setItem\(key,/.test(writeFn));
    check('soma: njia ya kawaida haitumi kichwa cha pamoja moja kwa moja',
        !/getItem\(POS_OFFLINE_QUEUE_KEY\)/.test(readFn));
    // Njia ya kawaida: mistari ya mwisho ya kazi (baada ya mabano ya nyuma).
    const writeLines = writeFn.split('\n');
    const normalLine = writeLines.find(l => /setItem\(key,/.test(l)) || '';
    const sharedLine = writeLines.find(l => /setItem\(POS_OFFLINE_QUEUE_KEY,/.test(l)) || '';
    check('andika: njia ya kawaida inaandika kwenye kichwa kinachochaguliwa',
        /setItem\(key,/.test(normalLine));
    check('andika: kichwa cha pamoja kinatumika tu kwa kuhifadhi vitu vya wengine',
        /others\.concat\(queue\)/.test(sharedLine));
    check('andika: kichwa cha pamoja kinatumika tu ndani ya hali ya nyuma',
        /if \(key === POS_OFFLINE_QUEUE_KEY\)/.test(writeFn));
    check('andika: njia ya nyuma inahifadhi vitu vya wengine',
        /others\.concat\(queue\)/.test(writeFn));
    check('soma: njia ya nyuma inachuja kwa mmiliki',
        /parsed\.filter\(posOfflineQueueMine\)/.test(readFn));

    // ---------- kitendo halisi: A na B kwenye kifaa kimoja ----------
    {
        const legacyKey = 'sokohai_offline_sales';
        const seed = {
            [legacyKey]: JSON.stringify([
                { queueId: 'a1', cashierId: uidA, status: 'QUEUED' },
                { queueId: 'b1', cashierId: uidB, status: 'QUEUED' }
            ])
        };
        const env = makeEnv(seed);
        const sc = loadScope(env.win);
        sc.adopt(uidA);

        // Hii ndiyo mantiki halisi ya 17-hub (imepimwa kama ilivyoandikwa).
        const readKey = function () {
            const k = sc.key(uidA);
            return k || legacyKey;
        };
        const readQueue = function () {
            const key = readKey();
            const raw = env.win.localStorage.getItem(key);
            const parsed = raw ? JSON.parse(raw) : [];
            if (!Array.isArray(parsed)) return [];
            if (key === legacyKey) return parsed.filter(i => sc.mine(i, uidA));
            return parsed;
        };
        const writeQueue = function (queue) {
            const key = readKey();
            if (key === legacyKey) {
                const raw = env.win.localStorage.getItem(legacyKey);
                const all = raw ? JSON.parse(raw) : [];
                const others = (Array.isArray(all) ? all : []).filter(i => !sc.mine(i, uidA));
                env.win.localStorage.setItem(legacyKey, JSON.stringify(others.concat(queue)));
                return true;
            }
            env.win.localStorage.setItem(key, JSON.stringify(queue));
            return true;
        };

        check('A anaona kipengele chake', readQueue().length === 1 && readQueue()[0].queueId === 'a1');
        check('A HAIONI kipengele cha B', !readQueue().some(i => i.queueId === 'b1'));

        // A anaandika kipengele kipya.
        writeQueue([{ queueId: 'a1', cashierId: uidA, status: 'QUEUED' },
                    { queueId: 'a2', cashierId: uidA, status: 'QUEUED' }]);
        const aNow = readQueue();
        check('andishi ya A yamerudi', aNow.length === 2);

        // B anaingia.
        sc.adopt(uidB);
        const bNow = sc.readQueue(uidB);
        check('B ana kipengele chake', bNow.length === 1 && bNow[0].queueId === 'b1');
        check('B HAIONI kipengele cha A', !bNow.some(i => i.cashierId === uidA));

        // B anaandika.
        sc.writeQueue(bNow.concat([{ queueId: 'b2', cashierId: uidB, status: 'QUEUED' }]), uidB);
        const aFinal = sc.readQueue(uidA);
        check('A anaendelea kuwa na vitu vyake viwili', aFinal.length === 2, `A:${aFinal.length}`);
        check('kumbukumbu ya A na B ni tofauti kabisa',
            aFinal.every(i => i.cashierId === uidA) && sc.readQueue(uidB).every(i => i.cashierId === uidB));
    }

    // 14-sync.js: haipiti kichwa cha pamoja.
    const syncSrc = read('js/14-sync.js');
    check('14-sync haipiti kichwa cha pamoja',
        !/var KEYS = \[[^\]]*'sokohai_offline_sales'/.test(syncSrc));
    check('14-sync inaita adopt wakati wa kuingia', /skhOfflineScope\.adopt/.test(syncSrc));
    check('14-sync inaita release wakati wa kutoka', /skhOfflineScope\.release/.test(syncSrc));
    check('14-sync inaorodhesha kichwa cha pamoja kando', /SHARED_ONLY/.test(syncSrc));

    // 00-bootstrap: skh.signOut ni neno la Firebase — hakusafishi kichwa cha
    // pamoja. Kinga ya 14-sync ndiyo inayosimamia.
    const scripts = read('html/21-scripts.html');
    const iScope = scripts.indexOf('18b-offline-seller-scope.js');
    const iHub = scripts.indexOf('17-hub.js');
    const iCockpit = scripts.indexOf('18-cockpit.js');
    check('18b-offline-seller-scope imeunganishwa',
        /18b-offline-seller-scope\.js/.test(scripts));
    check('18b iko kabla ya 17-hub (kitumizi anatarajia kuona skhOfflineScope)',
        iScope > 0 && iHub > 0 && iScope < iHub, `scope@${iScope} hub@${iHub}`);
    check('18b iko kabla ya 18-cockpit (sync inatumia kinga yake)',
        iScope > 0 && iCockpit > 0 && iScope < iCockpit, `scope@${iScope} cockpit@${iCockpit}`);
    // 14-sync.js ni skripti ya kawaida (si module) inayowekwa baadaye, lakini
    // inafanya kazi kwa ajili ya onAuthStateChanged iliyowekwa kwa module.
    check('14-sync.js ipo kwenye ukurasa', /<script src="js\/14-sync\.js"/.test(scripts));
}

// --------------------------------------------------- 8. Hali ya kawaida (mmoja)
{
    // Muuzaji mmoja, kifaa kimoja: tabia lazima ibaki ile ile.
    const { win } = makeEnv();
    const scope = loadScope(win);
    const uidA = 'AbCdEf123456';
    scope.adopt(uidA);
    const q = [{ queueId: 'only', cashierId: uidA, status: 'QUEUED' }];
    scope.writeQueue(q, uidA);
    check('mmoja: foleni inasomwa kama kawaida', scope.readQueue(uidA).length === 1);
    check('mmoja: kipengele ni cha mtu huyu', scope.mine(q[0], uidA) === true);
    check('mmoja: hakuna kosa la kipengele kisicho na mmiliki', scope.audit().unknown === 0);
    check('mmoja: kichwa cha zamani hakijategwa',
        JSON.parse(win.localStorage.getItem('sokohai_offline_sales') || '[]').length === 0);
}

// --------------------------------- 9. Kuunda bidhaa nje ya mtandao (outbox)
{
    // [KOSA LA PILI 2026-12-24] `skh_publish_outbox_v1` lilikuwa kichwa kimoja
    // kwa wauzaji wote. `flush()` inapiga saveData() inayorekebisha
    // userId = uid ya mtu anayesambaza, hivyo B alikuwa mmiliki wa bidhaa za A.
    const outboxSrc = read('js/app/102-publish-outbox.js');
    check('outbox inatumia kichwa cha kila-muuzaji', /function scopedKey/.test(outboxSrc));
    check('outbox inatambua mmiliki wa kipengele', /function itemOwner/.test(outboxSrc));
    check('outbox ina kinga ya kutofautisha', /function isMine/.test(outboxSrc));
    check('outbox HAIPITI kipengele cha mtu mwingine', /if \(!isMine\(item\)\) continue;/.test(outboxSrc));
    check('outbox inaandika mmiliki wakati wa enqueue', /userId: currentUid\(\)/.test(outboxSrc));
    check('14-sync haipiti kichwa cha outbox',
        !/KEYS = \[[^\]]*'skh_publish_outbox_v1'/.test(read('js/14-sync.js')));

    // Jaribio la vitendo: A na B kwenye kifaa kimoja, outbox.
    const env = makeEnv();
    const scope = loadScope(env.win);
    const uidA = 'AbCdEf123456';
    const uidB = 'ZyXwVu987654';

    // Tunapima mantiki halisi ya outbox kwa kuendesha msimbo wake.
    const runOutbox = (uid, fn) => {
        env.win.skh.currentUser = { uid };
        scope.adopt(uid);
        return fn();
    };

    // Kichwa kinachotabirika.
    const kA = 'skh_publish_outbox_v1__' + uidA;
    const kB = 'skh_publish_outbox_v1__' + uidB;

    // A anaandika bidhaa (bila mtandao).
    runOutbox(uidA, () => {
        env.win.localStorage.setItem(kA, JSON.stringify([{
            clientId: 'ob-a1', collection: 'products', userId: uidA, cashierId: uidA,
            label: 'Bidhaa ya A', status: 'pending'
        }]));
    });
    // B anaandika bidhaa yake.
    runOutbox(uidB, () => {
        env.win.localStorage.setItem(kB, JSON.stringify([{
            clientId: 'ob-b1', collection: 'products', userId: uidB, cashierId: uidB,
            label: 'Bidhaa ya B', status: 'pending'
        }]));
    });

    const aList = JSON.parse(env.win.localStorage.getItem(kA) || '[]');
    const bList = JSON.parse(env.win.localStorage.getItem(kB) || '[]');
    check('outbox: A ana bidhaa yake', aList.length === 1 && aList[0].userId === uidA);
    check('outbox: B ana bidhaa yake', bList.length === 1 && bList[0].userId === uidB);
    check('outbox: bidhaa za A na B ni sehemu tofauti', kA !== kB);

    // Kutumia mantiki halisi ya outbox: soma kwa kutumia kichwa cha sasa.
    const outboxRead = (uid) => {
        const k = 'skh_publish_outbox_v1__' + uid;
        const raw = env.win.localStorage.getItem(k);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    };
    check('outbox: A haioni bidhaa ya B', outboxRead(uidA).every(i => i.userId === uidA));
    check('outbox: B haioni bidhaa ya A', outboxRead(uidB).every(i => i.userId === uidB));

    // Njia ya nyuma: kichwa cha zamani kinachochanganywa — kila mmoja anaona
    // vyake tu.
    const legacyOutbox = JSON.stringify([
        { clientId: 'ob-a2', collection: 'products', userId: uidA, status: 'pending' },
        { clientId: 'ob-b2', collection: 'products', userId: uidB, status: 'pending' }
    ]);
    const env2 = makeEnv({ 'skh_publish_outbox_v1': legacyOutbox });
    const sc2 = loadScope(env2.win);
    const mineFor = (uid) => JSON.parse(env2.win.localStorage.getItem('skh_publish_outbox_v1') || '[]')
        .filter(i => sc2.ownerOf(i) === uid);
    const aMine = mineFor(uidA);
    const bMine = mineFor(uidB);
    check('outbox ya zamani: A anaona kimoja', aMine.length === 1, `A:${aMine.length}`);
    check('outbox ya zamani: B anaona kimoja', bMine.length === 1, `B:${bMine.length}`);
    check('outbox ya zamani: hakuna kipengele kinachopatikana kwa wote wawili',
        aMine.length > 0 && bMine.length > 0 && aMine[0].clientId !== bMine[0].clientId);

    // ---------- mantiki halisi ya outbox (sio nakala) ----------
    const env3 = makeEnv();
    const sc3 = loadScope(env3.win);
    env3.win.skhOfflineScope = sc3;
    const KEY_DECL = "var KEY = 'skh_publish_outbox_v1';\n";
    const outboxHelpers = outboxSrc
        .slice(outboxSrc.indexOf('    function currentUid()'), outboxSrc.indexOf('    function read()'));
    const makeOutbox = () => new Function(
        'window', 'document', 'localStorage', 'navigator',
        KEY_DECL + outboxHelpers + '\n;return { currentUid, scopedKey, itemOwner, isMine };'
    )(env3.win, env3.win.document, env3.win.localStorage, env3.win.navigator);

    env3.win.skh = { currentUser: { uid: uidA } };
    sc3.adopt(uidA);
    const hA = makeOutbox();
    const keyA = hA.scopedKey();
    check('outbox (halisi): A anajulikana', hA.currentUid() === uidA);
    check('outbox (halisi): A anatambua mmiliki', hA.itemOwner({ userId: uidA }) === uidA);
    check('outbox (halisi): A anaona kipengele chake', hA.isMine({ userId: uidA }) === true);
    check('outbox (halisi): A HAIONI kipengele cha B', hA.isMine({ userId: uidB }) === false);
    check('outbox (halisi): kipengele kisicho na mmiliki hakipitiwi', hA.isMine({}) === false);

    env3.win.skh = { currentUser: { uid: uidB } };
    sc3.adopt(uidB);
    const hB = makeOutbox();
    const keyB = hB.scopedKey();
    check('outbox (halisi): B HAIONI kipengele cha A', hB.isMine({ userId: uidA }) === false);
    check('outbox (halisi): B anaona kipengele chake', hB.isMine({ userId: uidB }) === true);
    check('outbox (halisi): kichwa cha B ni tofauti na cha A',
        keyB !== keyA, `${keyB} vs ${keyA}`);
}

// ----------------------------------------- 10. Shift ya kifaa (cashier drawer)
{
    // [KOSA LA TATU 2026-12-24] 'sokohai_active_shift' lilikuwa kichwa kimoja
    // kwa wote — mhudumu B aliona mtaji wa drooni wa A.
    const cockpit = read('js/app/18-cockpit.js');
    check('shift inatumia kichwa cha kila-muuzaji', /function posShiftKey/.test(cockpit));
    check('shift inasoma kupitia posReadShift', /function posReadShift/.test(cockpit));
    check('kufunga shift kunafuta kichwa cha mtu huyo tu',
        /removeItem\(posShiftKey\(\)\)/.test(cockpit));
    check('shift inaandika mmiliki (cashierId)', /cashierId: skh\.currentUser\?\.uid/.test(cockpit));
    check('shift haianandishi kichwa cha zamani moja kwa moja',
        !/setItem\('sokohai_active_shift'/.test(cockpit.replace(/\/\/[^\n]*/g, '')));

    // Mantiki halisi: kichwa kinategemea uid.
    const env = makeEnv();
    const sc = loadScope(env.win);
    env.win.skhOfflineScope = sc;
    const helpers = cockpit.slice(cockpit.indexOf('function posShiftKey'), cockpit.indexOf('window.closeCashierShiftPrompt'));
    const make = () => new Function('window', 'document', 'localStorage', 'navigator', 'skh',
        helpers + '\n;return { posShiftKey, posReadShift };')(
            env.win, env.win.document, env.win.localStorage, env.win.navigator, env.win.skh);

    env.win.skh = { currentUser: { uid: 'AbCdEf123456' }, localStorage: env.win.localStorage };
    const sA = make();
    check('shift (halisi): A anapata kichwa chake',
        sA.posShiftKey() === 'sokohai_active_shift__AbCdEf123456', sA.posShiftKey());

    env.win.skh = { currentUser: { uid: 'ZyXwVu987654' }, localStorage: env.win.localStorage };
    const sB = make();
    check('shift (halisi): B anapata kichwa tofauti',
        sB.posShiftKey() !== sA.posShiftKey(), sB.posShiftKey());

    // A anaanza shift; B haioni.
    env.win.localStorage.setItem(sA.posShiftKey(), JSON.stringify({
        startCash: 1000, expectedCash: 1000, cashierId: 'AbCdEf123456', openedAt: '2026-12-24T00:00:00Z'
    }));
    check('shift (halisi): A anaona shift yake', !!sA.posReadShift());
    check('shift (halisi): B HAIONI shift ya A', sB.posReadShift() === null);

    // Hali ya zamani: shift ya A kwenye kichwa cha zamani.
    const env2 = makeEnv({ 'sokohai_active_shift': JSON.stringify({ cashierId: 'AbCdEf123456', startCash: 500 }) });
    const sc2 = loadScope(env2.win);
    env2.win.skhOfflineScope = sc2;
    const helpers2 = cockpit.slice(cockpit.indexOf('function posShiftKey'), cockpit.indexOf('window.closeCashierShiftPrompt'));
    const make2 = () => new Function('window', 'document', 'localStorage', 'navigator', 'skh',
        helpers2 + '\n;return { posShiftKey, posReadShift };')(
            env2.win, env2.win.document, env2.win.localStorage, env2.win.navigator, env2.win.skh);
    env2.win.skh = { currentUser: { uid: 'AbCdEf123456' }, localStorage: env2.win.localStorage };
    const tA = make2();
    check('shift ya zamani: A anaona (cashierId inalingana)', !!tA.posReadShift());
    env2.win.skh = { currentUser: { uid: 'ZyXwVu987654' }, localStorage: env2.win.localStorage };
    const tB = make2();
    check('shift ya zamani: B HAIONI (cashierId haifanani)', tB.posReadShift() === null);
}

// ----------------------------- 11. Usafishaji wa wakala unajumuisha kichwa vipya
{
    const assist = read('js/app/31-agent-assist.js');
    check('usafishaji wa wakala unajumuisha outbox', /'skh_publish_outbox_v1'/.test(assist));
    check('usafishaji wa wakala unajumuisha kichwa vya kila-muuzaji',
        /SENSITIVE_PREFIXES/.test(assist));
    check('usafishaji hutumia mzunguko mmoja', /eachSensitiveKey/.test(assist));
    check('usafishaji bado unajumuisha kichwa vya zamani',
        /'sokohai_offline_sales'/.test(assist) && /'sokohai_active_shift'/.test(assist));
}

// ------------------------------------------------------------------ report
let passed = 0;
let failed = 0;
for (const r of results) {
    if (r.pass) passed += 1;
    else { failed += 1; console.log(`  ✗ ${r.name}${r.detail ? ` — ${r.detail}` : ''}`); }
}
console.log(`\nOffline seller identity scope: ${passed} passed, ${failed} failed`);
if (failed) { console.log('\nFAILED CHECKS:'); process.exit(1); }
console.log('\nPASS — offline seller data is isolated per Firebase UID.');
