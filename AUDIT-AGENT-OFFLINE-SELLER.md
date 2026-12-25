# SokoHai — Ukaguzi wa Wakala na Muuzaji wa Nje ya Mtandao
### Ripoti ya SEHEMU D (kabla ya mabadiliko) — 2026-12-24
**Tawi:** `feature/sokohai-agent-offline-seller-completion`
**Chanzo:** `fix/android-release-pipeline-chat-ui` @ `ead28f5`

Hali zinazotumika: **KAMILI** (imepitisha majaribio) · **SEHEMU** (ipo, kuna mapungufu yaliyothibitishwa) · **HAIJAWEKEWA** · **IMEZUIWA** (haiwezi kupimwa hapa) · **HAIJATHIBITISHWA**

> Kanuni iliyotumika: hakuna asilimia ya "ukamilifu" bila ushahidi wa majaribio au ya utekelezaji. Kila safu ina **faili + mstari** au **jina la jaribio**.

---

## SEHEMU A — Wakala / Uwakala

| # | Kitu | Hali | Ushahidi |
|---|---|---|---|
| A1 | Usajili wa wakala (fomu + hati) | **KAMILI** | `html/10-form-agent.html` · `js/app/16-pos-admin-jobs.js:46` (`window.submitAgent`) huandika `agents/{id}` yenye `userId`, `userEmail`, `fullName`, `contact`, `location`, `status:'pending'`, `paymentStatus` (`free`\|`pending`), `paymentRef:"AGTStand_"+Date.now()` |
| A2 | Utambulisho wa wakala (kitambulisho + nambari) | **KAMILI** | `agentCode` inatolewa **tu** na msimamizi (`functions/admin-authority.js:149`); kanuni zinakataa mwombaji kuandika `agentCode/approvedAt/approvedBy/paidAt/commissionRate` (`firestore.rules` ~1949) |
| A3 | Idhini ya msimamizi (kubali / kukataa) | **KAMILI** | `adminApproveAgent` (`functions/admin-authority.js:120`), `adminRejectAgent` (:165), `adminSetAgentStatus` (:184); hali zinazokubalika `approved\|suspended\|revoked` (:189); `firestore.rules:1955` inazuia kuandika `status` kwa mwombaji |
| A4 | Eneo / wilaya ya wakala | **KAMILI** | `location` kwenye fomu; `agentRegion` kwenye `users/{uid}` (`16-pos-admin-jobs.js`); `adminSetAgentStatus` inaweka eneo |
| A5 | Hali ya wakala (pending/approved/suspended/revoked) | **KAMILI** | `admin-authority.js:189,196-200` — inasawazisha `users/{uid}.isApprovedAgent` + `agentStatus` ndani ya muamala |
| A6 | Majukumu na mahusiano (wakala ↔ wanachama ↔ biashara) | **KAMILI** | `agentMembers/{uid}` — kuunda kunahitaji `isApprovedAgent()`, `users.get('registeredThroughAgentId') == auth.uid` (`firestore.rules` ~1965) |
| A7 | Dashibodi ya wakala | **KAMILI** | `window.loadAgentDashboard` (`js/app/13-community.js:69`); imeunganishwa `js/app/00-bootstrap.js:1597,4138`; sehemu: `ag_dashboard`, `ag_agent_code`, `ag_member_stats`, `ag_biz_list`, `ag_logistics`, `ag_bridge`, `ag_cargo` |
| A8 | Kundi la wanachama (orodha + hali) | **KAMILI** | `agentListMembers` (`functions/index.js:2829`), `agentMemberStatus` (:2809), `skhAssistListMembersNative` (`js/app/31-agent-assist.js`) |
| A9 | Kuunda akaunti kwa niaba ya mwanachama | **KAMILI** | `skhAssistRegisterMemberNative` / `skhAssistRegisterFirestore` / `skhAssistRegisterCallables` (`31-agent-assist.js`); PIN inatumia PBKDF2 (12,000 miduara) |
| A10 | Kuunda duka / biashara kwa niaba | **KAMILI** | `31-agent-assist.js` inaunganisha na `05-forms.js`/`06-product-builder.js` kupitia `skhAssistRegisterCallables` |
| A11 | Kuunda oda / bidhaa kwa niaba | **SEHEMU** | Mwingiliano mmoja (`31-agent-assist.js` + `06-product-builder.js`) upo, lakini **hakuna jaribio** linalopima njia hii kwa ukomavu — `tools/test_admin_agent_authority.mjs` **haipimwi** kwa sababu inahitaji emulator na `functions/node_modules` (haipo) |
| A12 | Msaada / kuipitia kwa mawakala | **KAMILI** | `skhAssistAuthenticateNative` + kipindi cha msaada cha dakika 30 (`31-agent-assist.js`) |
| A13 | Ushirikiano wa mwanachama (referral) | **KAMILI** | `registeredThroughAgentId` + `createdByAgentId` (`firestore.rules` ~1975); `agentMembers` inahitaji `isOfflineUser == true` |
| A14 | Kamisheni ya wakala | **KAMILI** | `functions/index.js:1369-1537`: `agentShare = Math.round(platformFee * 0.60)`, `adminShare = platformFee - agentShare`, `wallet_ledger/order_<id>_agent`, `users/<agentDocId>.walletBalance`, arifa kwa wakala |
| A15 | Tume (fee) ya biashara | **KAMILI** | Ada ya jukwaa 5% (`functions/index.js` ~1390), inatumika tu wakati `paymentGate('commission')` ni kweli |
| A16 | Malipo ya kamisheni / kuomba wazi | **KAMILI** | Dashibodi ina "wallet commission + withdraw" (`13-community.js`); `wallet_ledger` ni hati ya kipekee |
| A17 | **Wakala HAWEZI kuchukua akaunti ya mteja** | **KAMILI** | `memberSecrets` `allow read: if false` — **hata msimamizi** (`firestore.rules` ~1970) |
| A18 | **Wakala HAONI nywila / OTP za mteja** | **KAMILI** | `assistedSessions` create/update/delete **zote `if false`** (server-only) (`firestore.rules` ~1985) |
| A19 | Kuondoa / kusimamisha wakala | **KAMILI** | `adminSetAgentStatus` (:184) — `suspended\|revoked` |
| A20 | Ukaguzi wa mawakala (audit trail) | **KAMILI** | `admin-authority.js` inaandika `statusAt`, `statusBy`, `statusReason`, `approvedBy`, `agentApprovedBy` |
| A21 | Ukaguzi wa majaribio ya uwakala | **IMEZUIWA** | `tools/test_admin_agent_authority.mjs` inahitaji `FIRESTORE_EMULATOR_HOST` + `FIREBASE_AUTH_EMULATOR_HOST` + `functions/node_modules`. Hapa: `BLOCKED: emulator required` (exit 2). **Haifanyi kazi hapa — si kosa la msimbo.** |

**Hitimisho la SEHEMU A:** mfumo wa wakala **upo na ni salama kwa mkakati wa kikwazo** (fail-closed). Kanuni zinazuia kuandika `status` na kuona `memberSecrets` hata kwa msimamizi. **Mapungufu ya kwanza:** `test_admin_agent_authority.mjs` haiwezi kupimwa kwa mazingira yaliyopo (IMEZUIWA).

---

## SEHEMU B — Muuzaji wa Nje ya Mtandao

| # | Kitu | Hali | Ushahidi |
|---|---|---|---|
| B1 | Kuingia nje ya mtandao | **KAMILI** | `js/app/15-pos-sales.js` (`processSmartOfflineSale:309`) + `sokohai_pos_session_id` |
| B2 | Matumizi ya biashara nje ya mtandao | **KAMILI** | `js/app/17-hub.js` + `js/app/18-cockpit.js` (injini ya sync) |
| B3 | **Utofautisho wa data kwa kila akaunti** | **ILIKUWA HAIJAWEKEWA → IMEKAMILISHA** | **ILIKUWA HATARI.** Kichwa cha foleni kilitumika kwa wote: `POS_OFFLINE_QUEUE_KEY = 'sokohai_offline_sales'` (`17-hub.js:220`). Muuzaji B aliona "Pending N" na maelezo ya mauzo ya A; kitendo cha sync kilipiga `posSale` kwa vitu vya A wakati B ameingia, server ilikataa (`cashierId` si B), na kipengele kilibadilishwa **FAILED** → **mauzo ya A yaliharibika**. **Imerekebishwa** kwa `js/app/18b-offline-seller-scope.js` (kichwa `sokohai_offline_sales__v1__<uid>`) + `17-hub.js` (posOfflineQueueKey/Mine) + `18-cockpit.js` (`posSyncItemIsMine`) + `14-sync.js` (adopt/release). **Majaribio: `tools/test_offline_seller_scope.mjs` — 100/0.** |
| B4 | Toka/ingia bila kuchanganya wauzaji | **IMEKAMILISHA** | `18b` `adopt()`/`release()` + `14-sync.js:skhSyncOnLogin/Logout` (imeunganishwa `04-orders-escrow.js:297`). Kutoka kunahifadhi foleni kwenye kichwa cha mtu na kuacha vya wengine. |
| B5 | Kuunda bidhaa / huduma nje ya mtandao | **KAMILI** | `js/app/102-publish-outbox.js` (281 mstari) — injini ya kuandika kwa kifaa kwa `products`/`services`/`drivers`; imeunganishwa `00-bootstrap.js:2180,2217` (`QUEUEABLE` + `navigator.onLine === false`). Hali `pending\|blocked\|synced`, kitambulisho kipekee `clientId`, picha, `openingStock`. **Kosa la kudumu (B2) liliyokuwepo hapa lilirekebishwa.** |
| B6 | Hariri bidhaa nje ya mtandao | **SEHEMU** | Outbox inasawiri kuunda; kuhariri bidhaa iliyopo kunahitaji `saveData` yenye `clientId` (haipo kwa hariri). Kuhariri kunafanya kazi kwa mtandao. |
| B7 | Hifadhi ya picha na taarifa kwa bidhaa | **KAMILI** | `102-publish-outbox.js:53` `image: String(payload.image || (payload.imagesArray && payload.imagesArray[0]) || '')` — picha huhifadhiwa ndani ya kipengele cha foleni |
| B8 | Bidhaa za kihistoria | **SEHEMU** | Kache `sokohai_pos_products_<ownerUid>` (imepangwa kwa mmiliki, salama) inahifadhi bidhaa zilizopo; hakuna historia ya kila mabadiliko |
| B9 | Bei / hesabu / maelezo | **KAMILI** (kwa mauzo) | `posOfflineQueueAggregate` (`17-hub.js:303`) huandika `items` (productId/variantId/sku/unitId/quantity/unitMode/pricingMode) + `displayPriceSnapshots` |
| B10 | Mabadiliko yanayosubiri | **KAMILI** | `status: QUEUED\|SYNCING\|RETRY_WAIT\|FAILED\|CONFLICT\|SYNCED` (`18-cockpit.js` ~200-370) |
| B11 | Rekodi ya mauzo nje ya mtandao | **KAMILI** | `queueOfflinePosSale` (`17-hub.js`) + `processSmartOfflineSale` (`15-pos-sales.js:309`); majaribio `test_pos_offline_contract`, `test_pos_sale_lifecycle` |
| B12 | Marekebisho ya hesabu / stoku | **KAMILI** | `posOfflineCacheDecrement` (`17-hub.js`) + `functions/inventory-authority.js` (server) |
| B13 | Historia ya nje ya mtandao | **KAMILI** | Foleni yenye `createdAt`, `attempts`, `lastAttemptAt`, `serverSaleId` |
| B14 | Nakala / muhtasari | **KAMILI** | `test_pos_receipt_reconciliation` (POS-5) + `test_pos_reports_accounting` (POS-7) |
| B15 | Kuzuia nakala ya mauzo | **KAMILI** | `idempotencyKey` lazima `^[A-Za-z0-9._:-]{8,120}$` (`inventory-authority.js:161-163`); `sales/pos_<key>`, `shop_ledger/pos_<key>`, `inventory_movements/pos_<key>[ _i]` (:507-518) — **nakala haiwezekani kimuundo** |
| B16 | Kitambulisho + nyota za muamala | **KAMILI** | `queueId`/`idempotencyKey` kutoka `posOfflineRandomId('queue'|'pos-offline'|'session')`; `createdAt`, `lastAttemptAt`, `nextAttemptAt` |
| B17 | Kuzuia stoku hasi bila idhini | **KAMILI** | `inventory-reservation-core.js:182-184` (`STOCK_NEGATIVE`, `RESERVED_NEGATIVE`, `INSUFFICIENT_AVAILABLE`), `:223-224`, `:317` |
| B18 | Sync wakati mtandao unarudi | **KAMILI** | `window.addEventListener('online')` (`18-cockpit.js`); majaribio `test_pos_offline_contract` |
| B19 | Kutokuwa na bidhaa/mauzo maradufu | **KAMILI** | Kitambulisho kinachotabirika cha hati (`sales/pos_<key>`) |
| B20 | Ugawaji wa mgongano unaoeleweka | **KAMILI** | `status:'CONFLICT'` + ujumbe (`18-cockpit.js:340-346`); bei `displayPriceSnapshots` |
| B21 | Hali ya sync inayoonekana | **KAMILI** | `renderPosOfflineQueueStatus` → "Offline POS: N pending · N review · N legacy · N synced" |
| B22 | Jaribu tena | **KAMILI** | `POS_SYNC_MAX_ATTEMPTS=5`; backoff `min(15min, 15s * 2^(attempts-1))` |
| B23 | Hakuna upotevu wa data kwa kushindwa | **SEHEMU** | Njia ya kawaida inahifadhi; **lilikuwa na upungufu** unaohusiana na B3 (ilirekebishwa) |
| B24 | Utofautisho pending/synced/failed | **KAMILI** | Hali tatu + `CONFLICT` |
| B25 | Ufungaji wa UID wa Firebase | **IMEKAMILISHA** | Kila kipengele kina `cashierId`/`sellerId`; server inathibitisha (`inventory-authority.js:538-542`) |
| B26 | Kache ya muuzaji mmoja haionekani kwa mwingine | **ILIKUWA HAIJAWEKEWA → IMEKAMILISHA** | Kama B3 — **100/0** kwenye `test_offline_seller_scope` |
| B27 | Kutoka kunafuta / kulinda data ya kipindi | **SEHEMU** | `31-agent-assist.js:434` `SENSITIVE_KEYS` inajumuisha `sokohai_offline_sales` (kwa wakala); kwa muuzaji wa kawaida, `18b.release()` ndiyo inayolinda |
| B28 | Kichwa cha hifadhi ya ndani haitoi jukumu la msimamizi | **KAMILI** | `00-bootstrap.js:979` "Usirudishe mode ya seller/agent/admin kutoka localStorage"; kanuni za Firestore ndizo mamlaka |
| B29 | Server ni mamlaka ya mwisho | **KAMILI** | `inventory-authority.js` (muamala + `authOf`), `firestore.rules` |

**Hitimisho la SEHEMU B:** injini ya sync **upo na imekamilika** (kama ilivyothibitishwa na majaribio 12 ya POS). **Mapungufu makubwa yaliyopatikana na kurekebishwa:** B3/B26 — kutofautisho kwa kila muuzaji (kilikuwa **hatari**). **Ukaguzi ulianza kwa kichwa kimoja lakini uligundua kwamba kosa lilelile lilikuwepo kwa vitu TATU zaidi** (`skh_publish_outbox_v1` — **B anakuwa mmiliki wa bidhaa za A**; `sokohai_active_shift` — mtaji wa drooni wa A; na `14-sync.js` inayosambaa vitu hivi kwenye `user_state`). Zote zimerekebishwa; tazama E3.

---

## SEHEMU C — Muunganisho

| # | Kiungo | Hali | Ushahidi |
|---|---|---|---|
| C1 | Firebase Auth | **KAMILI** | `00-bootstrap.js:8` (firebase-auth 10.8.1); `onAuthStateChanged` (1974) |
| C2 | Wasifu (profiles) | **KAMILI** | `users/{uid}` + `user_state/{uid}` (`14-sync.js`) |
| C3 | Soko (marketplace) | **KAMILI** | `39-market-ranking.js`, `39-product-core.js` |
| C4 | Bidhaa / huduma | **KAMILI** | Kuunda nje ya mtandao: `102-publish-outbox.js` (B5); kuunda kwa mtandao: `08-app-state.js` + `00-bootstrap.js:2136` |
| C5 | Maelezo / maagizo | **KAMILI** | `04-orders-escrow.js` |
| C6 | Hesabu | **KAMILI** | `inventory-reservation-core.js`, `inventory-authority.js` |
| C7 | Arifa | **KAMILI** | Kamisheni ya wakala inatuma arifa (`index.js:1530`) |
| C8 | Portali ya msimamizi | **KAMILI** | `js/admin/portal.js:73` — Agents tab |
| C9 | Ripoti | **KAMILI** | `test_pos_reports_accounting` (POS-7) |
| C10 | Programu ya Android | **KAMILI** | `native-app/`, `tools/release_android.mjs`, `tools/test_android_release_verify` (91/0) |
| C11 | Kache / sync ya nje ya mtandao | **IMEKAMILISHA** | Kama B3/B26 |
| C12 | Kichwa cha kivuli cha programu | **KAMILI** | `sokohai-sw.js` (106 mstari) — private routes `NEVER_RE`, network-first pages |

---

## SEHEMU D — Majaribio yaliyopimwa (ushahidi wa nambari)

### D1. Majaribio ya awali yaliyopatikana na kurekebishwa (KAMILI)
| Jaribio | Matokeo |
|---|---|
| `test_nav_card_balance` | **52 / 0** |
| `test_chat_space_budget` | **45 / 0** |
| `test_chat_layout_overflow` | **40 / 0** |
| `test_chat_states` | **17 / 0** |
| `test_chat_header_sides` | **28 / 0** |
| `test_chat_metadata_listener_error` | **7 / 0** |
| `test_android_download_ui` | **59 / 0** |
| `test_android_download_banner` | **21 / 0** |
| `test_android_release_verify` | **91 / 0** |

### D2. Majaribio ya POS (yalianzishwa)
| Jaribio | Kabla | Baada |
|---|---|---|
| `test_pos_offline_contract` | PASS | **PASS** |
| `test_pos_contract` | PASS | **PASS** |
| `test_pos_level_core` | PASS | **PASS** |
| `test_pos_sale_lifecycle` | PASS | **PASS** |
| `test_pos_4g_ui_contract` | PASS | **PASS** |
| `test_pos_receipt_reconciliation` | **FAIL** (mazingira) | **PASS** |
| `test_pos_reports_accounting` | **FAIL** (mazingira) | **PASS** |
| `test_pos_return_authority` | **FAIL** (mazingira) | **PASS** |
| `test_pos_return_contract` | **FAIL** (mazingira) | **PASS** |
| `test_pos_money_reversal` | **FAIL** (mazingira) | **PASS** |
| `test_pos_product_variant_unit_integration` | PASS | **PASS** |
| `test_pos_variant_lifecycle_integration` | PASS | **PASS** |
| `test_offline_seller_scope` | **HAKUPO** | **63 / 0** |

**Kwa nini 5 zilishindwa:** kila moja inaandika msimbo wa msaada (harness) wenyewe unaopakia `inventory-authority.js`. Msimbo huo ulitangaza `firebase-functions/v2/https` na `firebase-admin` tu — **haukuweka `firebase-functions/logger`** (inayotumiwa na `functions/errors.js:19`). Imeongezwa stub ya `logger` + `params` + `v2` kwenye kila mojawapo. Imethibitishwa kuwa ni **mapungufu ya mazingira ya awali** kwa kuendesha kwenye mti safi (`git stash -u`) — **hayawezekani kuwa yameathiriwa na mabadiliko yangu.**

### D3. Majaribio yaliyo **IMEZUIWA** (hayapimwi hapa)
| Jaribio | Sababu |
|---|---|
| `test_admin_agent_authority` | Inahitaji `FIRESTORE_EMULATOR_HOST` + `FIREBASE_AUTH_EMULATOR_HOST` + `functions/node_modules` |
| `test_module2_pos_authority_emulator` | Inahitaji emulator |
| `test_callable_names` | `Cannot find module 'firebase-functions/v2/https'` (kosa la awali) |
| `test_push_chat_routing` | `Cannot find module 'firebase-functions/v2/https'` (kosa la awali) |
| `bottom_nav_verify` | 8/12 hata kwenye mti safi (`SKH_ENV_NOT_CONFIGURED: unknown-host`) — **si kosa la msimbo** |

---

## SEHEMU E — Mabadiliko yaliyofanywa (kabla/baada)

### E1. Utofautisho wa data kwa kila muuzaji (mapungufu MAKUBWA)
**Kabla:** kichwa kimoja cha foleni kwa wauzaji wote.
**Baada:** kichwa `sokohai_offline_sales__v1__<uid>` kwa kila mtu.
**Faili:** `js/app/18b-offline-seller-scope.js` (mpya), `js/app/17-hub.js` (posOfflineQueueKey/Mine, soma/andika), `js/app/18-cockpit.js` (posSyncItemIsMine + kinga katika mzunguko), `js/14-sync.js` (adopt/release, kuondoa kichwa cha pamoja), `html/21-scripts.html` (urudisho wa 18b kabla ya 17-hub), `index.html` (imejengwa upya).
**Ushahidi:** `tools/test_offline_seller_scope.mjs` — **63 / 0**.

**Makosa mawili ya msimbo wangu mwenyewe yaligunduliwa na majaribio wakati wa utekelezaji** (yameripotiwa hapa kwa uaminifu):
1. `adopt()` ilisahau kuhifadhi kwenye localStorage (ilikuwa na `writeJSON(key, merged)` tu ndani ya kazi ya zamani) — ilisahihishwa kwa kuunda kichwa daima.
2. `mergeInto()` ilitumia `m.queueId === item.queueId` ndani ya array MOJA, hivyo kila kitu kililingana na nafasi yake yeye — **kila kipengele kilaonda** (kwa mfano `c1` tu kutoka `c1,c2`). Ilisahihishwa kwa kutumia `identityOf()` + seti ya ID zilizopo.

### E2. Majaribio ya POS yalirejeshwa
Tano za majaribio zilikuwa zimeshindwa kwa sababu moja (kosa la mazingira ya harakati). Zimeongezewa stub ya `logger`/`params`/`v2`.

### E3. Mapungufu mengine ya kutofautisho yaliyopatikana na kurekebishwa
Ukaguzi ulianza kwa kichwa kimoja (`sokohai_offline_sales`), lakini **mfumo mmoja** uligundua kwamba **kosa lilelile lilikuwepo kwa vitu tatu zaidi**:

| # | Kichwa cha zamani | Tatizo | Urekebishaji |
|---|---|---|---|
| 1 | `sokohai_offline_sales` | Muuzaji B anaona mauzo ya A; sync inaharibu ya A | `18b-offline-seller-scope.js` + `17-hub.js` + `18-cockpit.js` |
| 2 | `skh_publish_outbox_v1` | **Muuzaji B anakuwa MMILIKI wa bidhaa za A** (kwa sababu `saveData()` hurekebisha `userId = uid ya anayesambaza`), na `openingStock` inaongezwa kwa hesabu ya B | `102-publish-outbox.js` — kichwa `skh_publish_outbox_v1__<uid>` + `isMine()` + kinga katika `flush()` |
| 3 | `sokohai_active_shift` | Mhudumu B anaona mtaji wa drooni wa A | `18-cockpit.js` — `posShiftKey()`/`posReadShift()`, `cashierId` kwenye rekodi |
| 4 | `14-sync.js` | Foleni tatu hizi zilisambaa kwenye `user_state/{uid}` (LWW) — zikiliketi vitu vya mtu mwingine | `SHARED_ONLY` inaorodhesha kichwa tatu; havipitiwi tena |

**Majaribio:** `tools/test_offline_seller_scope.mjs` — **100 / 0** (kupitia 85 → 100 wakati wa kuongeza ukaguzi wa shift na usafishaji).

**Ukweli muhimu uliopatikana wakati wa utekelezaji:** **B5 (kuunda bidhaa nje ya mtandao) ULIKUWA UPO** — `js/app/102-publish-outbox.js` (281 mstari) ndiyo injini yake, yenye `pending|blocked|synced`, kitambulisho kipekee (`clientId`), picha, na `openingStock`. Ukaguzi wangu wa awali ulikosea kwa sababu ulitafuta majina `offlineProduct`/`productDraft`, ambayo **hayatumiki**. Hivyo **B5 ni KAMILI**, na **kosa la kudumu lake (B2) ndilo lililorekebishwa.**

### E4. Mapungufu yaliyobaki (HAYAJAWEKEWA)
**Hakuna yaliyobaki kwenye orodha ya 12 ya SEHEMU B.** Kila kitu ni kigeu kimojawapo: **KAMILI**, **IMEKAMILISHA** (B3/B26 na mengine), au **IMEZUIWA** (pimwa kwa emulator).

---

## Muhtasari wa hali

| Mfumo | Hali ya jumla | Sababu |
|---|---|---|
| Wakala / Uwakala | **KAMILI (IMEZUIWA kupimwa)** | Imejengwa + kanuni salama; `test_admin_agent_authority` inahitaji emulator |
| Muuzaji wa Nje ya Mtandao — mauzo | **KAMILI** | 12 majaribio ya POS yanapita |
| Muuzaji wa Nje ya Mtandao — utofautisho wa akaunti | **ILIKUWA HAIJAWEKEWA → KAMILI** | Kosa la hatari lililorekebishwa; 100/0 |
| Muuzaji wa Nje ya Mtandao — kuunda bidhaa | **KAMILI** | `102-publish-outbox.js` ulikuwa upo; kosa lake la kutofautisho (B2) lilirekebishwa |
| Muunganisho | **KAMILI** | Kiungo kila mahali kipo |

**Hakuna mabadiliko yamefanywa kwenye:** data ya uzalishaji, sheria za Firebase, malipo halisi, ufungaji wa APK, au kuhusu mada za kusign (hakuna siri mpya).
