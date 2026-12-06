# SokoHai — taarifa ya ukaguzi na kifurushi cha mabadiliko

**Tarehe:** 6 Desemba 2026
**Hali ya uamuzi:** Ukaguzi huu ni taarifa ya maendeleo, si cheti cha uzinduzi. Lengo la ≥95/100 **halijafikiwa**; scorecard ya sasa inabaki **73/100**.

## 1. Wigo wa ZIP

ZIP ina snapshot ya sasa ya kila faili ambayo Git inaonyesha kuwa imebadilishwa, imeongezwa au kufutwa kwenye worktree ya SokoHai wakati wa kufunga kifurushi hiki. Inajumuisha mabadiliko yaliyokuwepo kabla ya uchunguzi wa mwisho pia; si mabadiliko ya mazungumzo haya pekee. Repository HEAD ni `18fe4cc23374dcdb90e022e91ecf1646d0906ff6` (`main`).

Kifurushi ni **changes-only**, si clone kamili ya app. Kimekusanya toleo la sasa la faili zilizopo chini ya `worktree/`, kina `patches/tracked-worktree.patch` kwa mabadiliko/deletions za tracked files, `MANIFEST.json` yenye statuses na SHA-256, pamoja na taarifa hii. Faili 10 zilizofutwa hazipo kama snapshot ya sasa; kufutwa kwake kumehifadhiwa kwenye patch na orodha ya manifest.

Imeondoa `node_modules`, `.git`, caches/build outputs na mazingira/credentials za siri zisizofuatiliwa. Evidence ya audit iliyopo kwenye worktree imejumuishwa. Ukaguzi wa alama za kawaida za key/token uliofanywa wakati wa kupanga haukuonyesha match kwenye paths zitakazojumuishwa; huo si mbadala wa secret scanner kamili.

## 2. Matokeo makuu ya ukaguzi

### Scorecard

| Kipimo | Alama | Hali |
|---|---:|---|
| Implementation | 17/20 | Kazi nyingi zipo; baadhi ya vipengele vimeahirishwa au havijakamilika. |
| Integration | 10/15 | Integration kadhaa zimepita; browser chat ya hivi karibuni imeshindwa. |
| Security | 13/15 | Matrices za ndani zimepita; hakuna uthibitisho wa deployed production rules. |
| Automated tests | 14/15 | Full `npm test` imepita kwenye run zilizorekodiwa; si acceptance ya chat. |
| Runtime/emulator | 7/10 | Ushahidi wa emulator upo; browser/emulator startup na chat bado zina blocker. |
| Browser/device | 5/10 | PWA browser tests zimepita; startup, native install na WebRTC recovery havijakamilika. |
| Migration/rollback | 3/5 | Njia za emulator zimeandikwa; hakuna production migration iliyotekelezwa/kuidhinishwa. |
| Operations | 3/5 | Ushahidi wa ndani upo; ownership, monitoring na incident readiness havijakamilika. |
| Production configuration | 1/5 | Hosted domains, rules/indexes, secrets na config halisi hazijathibitishwa. |
| **Jumla** | **73/100** | **≥95/100 haijathibitishwa.** |

### Tests na ushahidi uliorekodiwa

- Full `npm test`: **2,629 passed, 0 failed**, vikundi 77 vilivyoripotiwa; commands 127 za test/build ziliendeshwa kwenye batch hiyo. Ushahidi: `audit-evidence/full-mandate/npm-test-2026-12-06.log` na `npm-test-node22.log`.
- PWA browser flow: **9/9 passed** kwenye run iliyorekodiwa; headless test haikuthibitisha native install event kwenye kifaa halisi.
- Local emulator checks zilizorekodiwa: calls Firestore Rules **38/38**, marketplace/report Rules **15/15**, POS business-scope **4/4**, client-custody denial **4/4**, transporter policy **25/25**, pamoja na focused Master Shipment authority/rules na routing regression. Hizi ni emulator-only.
- Security/authority review: mabadiliko ya calls rules yalipunguza updates kwa kila mshiriki kwenye sehemu zake za signaling na state; listing report rules zinazuia owner kujiripoti na kuhifadhi faragha ya reporter. Hii ni review ya diff na test matrices husika, si certification ya kila rule iliyopo au rules zilizodeployiwa.

## 3. Blockers na matokeo hasi

### App startup

- Full SokoHai first page pamoja na full second app page bado **haijafikia auth-resolved readiness**. Snapshot ya full page ilikuwa na takriban 4,335–4,355 DOM elements, 114 stylesheet objects, 250 resources na ~18.2 MB JS heap.
- Minimal static first-page control iliruhusu second app page kufikia readiness kwa **1.765 s**. Hii ni differential control tu, si app/chat acceptance.
- Desktop run kwenye app server ya awali ilionyesha first page ready kwa ~1.6 s, lakini second page ilituma maombi 157 na kupokea majibu machache tu (1–4 kulingana na run); readiness haikufikiwa.
- Ufuatiliaji wa server tofauti ya loopback `127.0.0.1:5057` uliona static-response bursts zikiisha haraka (211/211, max 41 ms; kisha 31/31, max 7 ms). Hata hivyo browser ilisimama bila kufikia app readiness. Jaribio la ukurasa mmoja kwenye port hiyo liliripoti 301/301 responses, 0 failures na 0 page errors lakini **readiness timeout**; snapshot haikupatikana. Ushahidi: `audit-evidence/full-mandate/single-page-instrumented-server-5057-2026-12-06.json` na `server-versus-browser-port-5057-incomplete-2026-12-06.json`.
- Wakati wa run hizo, host `MemAvailable` ilishuka hadi takriban 54 KiB, Chromium renderer ikaonekana `D` (blocked/uninterruptible wait), na timer ya server iliyotarajiwa kila sekunde 2 ikachelewa hadi gaps zaidi ya sekunde 20. Hizi zinaunga mkono hitimisho la **shared-runner scheduling/resource instability** katika sampuli hizo; hazithibitishi kama mzigo wa app ulisababisha hali hiyo. Hakuna root cause ya bidhaa iliyothibitishwa, na **hakuna product-code startup fix iliyofanywa**.

### Chat na WebRTC

- Latest enabled two-user browser chat run **imeshindwa/incomplete**: mteja mmoja alipata `FIREBASE_UNAVAILABLE`, Firestore browser client ikaenda offline, na ujumbe uliotarajiwa haukuwasili kabla ya timeout. Hivyo delivery, receipts, persistence/reload, retries/reconnect/order, participant authorization na outsider denial havijakubaliwa kama E2E acceptance.
- WebRTC recovery browser rerun ilisimama kwenye hatua ya automatic ICE restart; matokeo ya zamani ya 34/34 ni ya kihistoria tu. ICE config/retry checks 78/78 hazifuti blocker ya recovery E2E.

### Mambo mengine yaliyo wazi

- Microphone policy ya Hosting katika config iliyokaguliwa ilizuia microphone; haikuthibitishwa kwenye hosted origin.
- Native install kwenye vifaa halisi, taxonomy overlay ownership, hosted configuration, POS real-data coverage, na operational monitoring/incident ownership bado viko wazi.
- Hakuna deployed Rules/config certification; local emulator evidence haiwakilishi production.

## 4. Ukaguzi wa delivery

- `node --check functions/local-server.js` na `node --check tools/test_two_page_startup_uninstrumented.mjs` zimepita.
- `git diff --check` imepita.
- Diagnostic instrumentation kwenye `functions/local-server.js` ni opt-in tu kupitia `SKH_HTTP_DIAG=1`; server ya diagnostic kwenye 5057 imesimamishwa. Existing local app/emulator processes kwenye ports nyingine hazikuzimwa na uchunguzi huu.
- Worktree ina mabadiliko mengi ya awali; hakuna staging/reset/commit/push iliyofanywa. ZIP inabeba hali ya sasa badala ya kudhani kuwa mabadiliko yote yalitokea kwenye uchunguzi wa mwisho.
- Hakuna deployment, hosted Firebase write, Production Rules/data change, migration, au malipo halisi yaliyofanyika.

## 5. Hitimisho na vigezo vya kufunga

SokoHai **bado haijathibitishwa kufikia 95/100**. Kufunga blocker kunahitaji runner thabiti iliyotengwa, app startup inayopita kwa full app pages, kisha browser chat ya watumiaji wawili na authorization/recovery assertions kupita. Baada ya hapo, vigezo vingine vya scorecard (ikiwemo WebRTC recovery na device/production-config verification) vinahitaji ushahidi wake. Score itaongezwa tu kwa vipimo vilivyopita; test volume au instrumentation peke yake haiiongezi.

**Namba za worktree, orodha ya paths, hashes, deletions na exclusions zimo kwenye `MANIFEST.json` ndani ya ZIP.** SHA-256 ya ZIP imetolewa pia tofauti pamoja na delivery.
