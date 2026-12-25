# Isolate offline seller data per Firebase UID (Agent/Wakala + Offline Seller completion)

**Branch:** `feature/sokohai-agent-offline-seller-completion`
**Base:** `fix/android-release-pipeline-chat-ui` (`ead28f5`)
**Commit:** `6aec911`

## Kwanza, ukaguzi (kabla ya mabadiliko)

`AUDIT-AGENT-OFFLINE-SELLER.md` — ripoti kamili ya SEHEMU D. Hakuna asilimia ya "ukamilifu" bila ushahidi; kila safu ina faili na mstari au jina la jaribio.

**Matokeo ya jumla:**

| Mfumo | Hali | Ushahidi |
|---|---|---|
| Wakala / Uwakala | **KAMILI (IMEZUIWA kupimwa)** | Imejengwa + kanuni za fail-closed; `test_admin_agent_authority` inahitaji emulator |
| Muuzaji wa Nje ya Mtandao — mauzo | **KAMILI** | 12 majaribio ya POS yanapita |
| Muuzaji wa Nje ya Mtandao — kutofautisha akaunti | **ILIKUWA HAIJAWEKEWA → KAMILI** | 100/0 |
| Muuzaji wa Nje ya Mtandao — kuunda bidhaa | **KAMILI** | `102-publish-outbox.js` ulikuwa upo; kosa lake lulirekebishwa |

## Kosa kuu lililopatikana: kichwa kimoja cha hifadhi kwa wauzaji wote

Kila kitu kilitumia **kichwa kimoja cha `localStorage`** bila kujumuisha UID. Hii ilikuwa **hatari**, si ugumu:

| # | Kichwa | Athari halisi |
|---|---|---|
| 1 | `sokohai_offline_sales` | Muuzaji B anaona mauzo ya A; kitendo cha sync kinapiga `posSale` kwa vitu vya A, server inakataa (`cashierId` si B), na kipengele kinabadilishwa **FAILED** → **mauzo ya A yameharibika** |
| 2 | `skh_publish_outbox_v1` | **B anakuwa MMILIKI wa bidhaa za A.** `flush()` inapiga `saveData()` ambayo hurekebisha `userId = uid ya mtu anayesambaza`; `openingStock` inaongezwa kwa hesabu ya B |
| 3 | `sokohai_active_shift` | Mhudumu B anaona mtaji wa drooni wa A |
| 4 | `14-sync.js` | Kichwa tatu hizi zilisambaa kwenye `user_state/{uid}` (LWW), hivyo data ya A ilipatikana kwenye vifaa vya B |

## Urekebishaji

- **`js/app/18b-offline-seller-scope.js` (mpya)** — mfumo mmoja wa kutofautisha: kichwa `sokohai_offline_sales__v1__<uid>`, `adopt()`/`release()` kwenye login/logout, `ownerOf()`/`mine()`.
- **`js/app/17-hub.js`** — `posOfflineQueueKey()`/`posOfflineQueueMine()`; soma na andika kupitia kichwa kinachochaguliwa; njia ya zamani inahifadhi vitu vya wengine.
- **`js/app/18-cockpit.js`** — `posSyncItemIsMine()` + kinga katika mzunguko wa sync; shift ya kila-muuzaji (`posShiftKey`/`posReadShift`, `cashierId` kwenye rekodi).
- **`js/app/102-publish-outbox.js`** — kichwa `skh_publish_outbox_v1__<uid>`, `itemOwner()`/`isMine()`, kinga katika `flush()`, `userId` kwenye `enqueue`.
- **`js/14-sync.js`** — `adopt`/`release` kwenye auth; kichwa tatu vya pamoja havipitiwi tena.
- **`js/app/31-agent-assist.js`** — usafishaji wa wakala unajumuisha kichwa vipya vya kila-muuzaji.
- **`html/21-scripts.html`** — `18b` imewekwa **kabla** ya `17-hub` na `18-cockpit`.

## Majaribio

| Jaribio | Kabla | Baada |
|---|---|---|
| `test_offline_seller_scope` (mpya) | — | **100 / 0** |
| `test_pos_receipt_reconciliation` | FAIL (mazingira) | PASS |
| `test_pos_reports_accounting` | FAIL (mazingira) | PASS |
| `test_pos_return_authority` | FAIL (mazingira) | PASS |
| `test_pos_return_contract` | FAIL (mazingira) | PASS |
| `test_pos_money_reversal` | FAIL (mazingira) | PASS |
| Tano za awali (nav-card, chat, android) | PASS | **PASS (52/45/40/17/28/7/59/21/91)** |

Tano za POS zilishindwa kwa sababu moja: harness zao zilikosa stub ya `firebase-functions/logger`. **Imethibitishwa kuwa ni ya awali** kwa kuendesha kwenye mti safi (`git stash -u`).

## Makosa ya msimbo wangu mwenyewe yaligunduliwa na majaribio

Imeripotiwa kwa uaminifu — majaribio yalishinda msimbo wangu mara mbili:

1. `adopt()` ilisahau kuhifadhi kwenye `localStorage`.
2. `mergeInto()` ilitumia `m.queueId === item.queueId` **ndani ya array moja**, hivyo kila kitu kililingana na nafasi yake yeye — **kila kipengele kilaonda**.

## Hatari / ukandarasi

- **Hakuna** data ya uzalishaji, sheria za Firebase, malipo halisi, au ufungaji wa APK uliobadilishwa.
- **Hakuna** siri mpya, ufunguo, au kitambulisho.
- Mabadiliko ni **ya kuongeza** tu; njia ya zamani inahifadhiwa (data ya awali haiipotee).
- `index.html` imejengwa upya na `build_html.py` — **byte-exact** (481,864 herufi).

## Hatua inayotakiwa kwa PR

Hapa hakuna tokeni ya GitHub (API ni 403), hivyo **push haijafanyika**. Ili kufungua PR:

```bash
git push -u origin feature/sokohai-agent-offline-seller-completion
gh pr create --base main --head feature/sokohai-agent-offline-seller-completion \
  --title "fix(security): isolate offline seller data per Firebase UID" \
  --body-file PR-DESCRIPTION.md
```
