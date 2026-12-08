# SokoHai Scaling, Performance & UX Verification Report (2026-12-07)

**Scope:** A3 Indexed Scalable Matching + Phase B (B1–B8)  
**Environment:** Real Firebase Emulator (`demo-sokohai`) + `functions/local-server.js` (`:5055`) + Headless Chromium (Playwright)

---

## 1. Scalable Indexed Matching Beyond 250 Documents (A3)

### Before vs After
| Dimension | Before Hardening | After Hardening |
|---|---|---|
| Transport candidate query | Single `limit(250)` collection scan | Cursor-paginated `startAfter` (`pageSize=200`, `maxDocs=5000`) + `availabilityStatus == 'available'` & `activeRegions array-contains-any` + single-field legacy equality |
| Service candidate query | Single `limit(250)` collection scan | Cursor-paginated `startAfter` (`region + category` composite scoped when region given) + legacy equality |
| Fallback scan | Always scanned | Runs **only** when `seen.size === 0` (legacy unindexed records); can be disabled via `system/matching_config.strictIndexedOnly = true` |
| User hydration | Individual sequential/fanout `get()` | Batched `db.getAll(...refs)` in chunks of 100 |
| Sort determinism | Score only | `score desc`, `postId`/`serviceId asc`, `uid asc` |
| Composite Firestore indexes | `58` | **`72` (`+14` Transport/Services matching & inbox indexes)** |
| TTL `fieldOverrides` | `4` | **`7` (`+3`: `rate_limits`, `client_error_limits`, `client_errors`)** |

### Emulator High-Volume Proof (`test_hardening_regression_emulator.mjs`)
- **Transport (>260 providers):** Seeded **270** `drivers` (`265` Arusha/Dodoma filler records with lexicographically earlier IDs `a_filler_0000..0264` + `5` Mwanza `Truck` providers `z_mwanza_00..04` placed past the old `250` boundary). Calling `deliverySubmitRequest` end-to-end matched **`5/5` Mwanza providers** and created **`5/5` delivery offers & notifications**.
- **Services (>260 services):** Seeded **266** `services` (`262` Arusha catering fillers `a_sfill_0000..0261` + `4` Mbeya plumbing providers `z_mbeya_plumb_0..3`). Calling `serviceSubmitRequest` end-to-end matched **`4/4` Mbeya plumbers** and delivered **`4/4` notifications**.
- **Backfill Tool:** `node tools/backfill_matching_indexes.mjs --dry-run` verified against the populated emulator (`272` drivers scanned, `2` would update, `1` legacy PII flagged; `267` services scanned, `1` would update).

---

## 2. Frontend On-Demand Lazy Loading (B1)

Reused the existing `js/app/lazy-load.js` utility (fixed `skhLazyLoading.delete(cacheKey)` after settlement so resolved modules don't stay reported as in-flight) and added `js/app/lazy-features-manifest.js`.

| Deferred Module | Raw Size | Trigger Entry Points | Eager Load on `/`? | On-Demand Dedup |
|---|---:|---|:---:|:---:|
| `js/app/95-creative-studio.js` | `139,806 B` | `openSokoHaiCreativeStudio`, `SokoHaiCreativeStudio`, `CreativeEditor`, `skhOpenAdvancedFromLegacy`, `saveBrandKit`, `skhStudioApplyLibraryMedia`, `skhPersistCreativeDraft` | **No** | Single fetch |
| `js/app/101-marketplace-ads-studio.js` | `122,450 B` | `skhOpenMarketplaceAdsStudio`, `skhOpenCompanyAdsSoon`, `skhAdvertiseOpenEntity`, `skhMarketplaceAdsStudio` | **No** | Single fetch |
| `js/app/98-admin-control-center.js` | `61,342 B` | `skhOpenAdminControlCenter`, `skhAdminCCTab`, `skhAdminCCClose` *(tiny `#skhAdminCCBtn` hook kept in manifest)* | **No** | Single fetch |
| `js/app/71-visual-dictionary.js` | `47,477 B` | `skhOpenKamusi`, `skhKamusiOpenEntry`, `skhDictSearch`, `skhCloseKamusi` | **No** | Single fetch |
| `js/app/130-support-center.js` | `15,698 B` | `skhOpenSupport`, `skhOpenMySupport`, `skhCloseMySupport`, `skhSupportClose` | **No** | Single fetch |
| **Total Deferred from Initial Parse** | **`386,773 B` (`377.7 KiB`)** | — | **`0` leaked** | **`5/5` verified** |

- **Live Playwright proof (`http://127.0.0.1:5055/`):**
  - Initial `/js/app/` requests: `123` (`failed: 0`, `deferred_leaked: []`).
  - Overhead added: `lazy-load.js` (`4.7 KB`) + `lazy-features-manifest.js` (`6.0 KB`) = `10.7 KB` → **net initial reduction: `~376 KB` raw JS**.
  - Concurrent `Promise.all([skhLoadFeature('dictionary'), skhLoadFeature('dictionary')])` triggered **exactly `1` network request** for `71-visual-dictionary.js` and replaced the proxy with the real `window.skhOpenKamusi`.
  - Loading all 5 deferred modules sequentially produced `{"cached":5,"loading":0}` and **`0` uncaught `pageerror`s**.
- **Phase B1.2 Future Candidate (Kept Eager Intentionally):** `js/app/73-group-soga.js` (`268.9 KB`) was kept eager to preserve 9 contract tests and chat boot hooks without risk; it is the top candidate for a future modular split.

---

## 3. Production Bundling, Minification & Service Worker Caching (B2 & C4)

| Build Mode | Command | Result | CSS Tags | JS Tags | Requests Saved | `dist/sokohai-sw.js` `VERSION` |
|---|---|---|---:|---:|---:|---|
| Standard | `node tools/build_dist.mjs --check` | `638` public files OK | 92 | 142 | 0 | `sokohai-r24-20261207-hardening-1db590ba3187` |
| Minified | `node tools/build_dist.mjs --minify --check` | JS token-exact + CSS 92/92 (`11,350` rules, `0` diffs) | 92 | 142 | 0 | `sokohai-r24-20261207-hardening-8d7ee5a99628` |
| **Bundled + Minified** | `SKH_BUNDLE=1 node tools/build_dist.mjs --minify --check` | JS token-exact + CSS skeleton-exact | **3** (`207 KB` gz / `196 KB` br) | **48** (`855 KB` gz / `786 KB` br) | **`−183` reqs** (`−89` CSS, `−94` JS) | `sokohai-r24-20261207-hardening-29d49f645c8e` |

- `sokohai-sw.js` (`r24`) applies **cache-first** exclusively to content-hashed immutable bundles (`sokohai-bundle-*.css`, `sokohai-cls-*.js`, `sokohai-mod-*.js`) and font binaries (`fonts/*.woff2|ttf`), inside the single build-hash-versioned `CACHE = VERSION + '-static'`.
- Preserves network-first for navigation and mutable unhashed assets, network-only bypass for `/admin`, `/__fn`, `/__auth`, `/__fs`, `/api/`, `pesapal`, `token`, `auth`, `checkout`, `wallet`, and full old-cache purging on `activate` (`test_chat_authority_contract.mjs`: `32/32 PASS`).

---

## 4. Cloud Functions Modularization (B3)

- Extracted `resolveCommentEvidence`, `commentsEvidence`, `commentsPublish`, `commentsLike`, `reviewsPublish`, and `commentsModerate` (**`344` lines**) from `functions/index.js` into **`functions/comments-reviews.js`** via dependency injection.
- `functions/index.js` reduced from **`5,434` → `5,096` lines** while maintaining:
  - Exact **`167` callable exports** (`test_sokohuru_launch_gates_emulator`: `19/0 PASS`, `test_callable_names`: `76` client calls matched across `198` exports)
  - Exact region `europe-west1` and error/label wrappers (`test_server_error_contract_emulator`: `15/0 PASS`, `test_callables_g1_emulator`: `28/0 PASS`).
- Recommended next B3 extractions (low-risk, future phase): assisted member/agent auth (`memberRegister`..`agentListMembers`, ~410 lines) and `sitemapXml` HTTP endpoint. Also recommend configuring conservative `maxInstances` / `concurrency` per callable class prior to full national launch after measuring staging load.

---

## 5. Tanzania Ward Coverage & Manual Fallback (B4)

- Official curated hierarchy preserved in `shared/admin-hierarchy.js` (`2026-12-07.2`): **`31` regions, `196` districts, `381` wards** — **zero invented administrative locations**.
- Safe fallback: selecting `ward === '__other__'` displays an inline custom ward input (`wardCustom`), validated by `validateManualWard()` (2–60 chars; rejects URLs, emails, phone numbers, and control characters) and tagged with `wardSource: 'manual'` (`'official'` for curated, `'none'` when omitted).
- Extensibility: `registerRegionWards(region, map)` + client `window.skhLoadRegionWards(region, jsonUrl)` allows dropping verified per-region ward JSON packs without bloating the core bundle.
- Verified in **both** emulator (`serviceSubmitRequest` persists `ward: 'Kibamba Juu', wardSource: 'manual'`; rejects `https://spam.tz`, `me@evil.com`, `+255712345678`, `'X'`, 65-char strings) and Playwright (`Ilala` rendered `23` ward options + `__other__` + visible `#ridePickupWardCustom`).

---

## 6. Managed Real-Time `onSnapshot` Subscriptions (B5)

- Implemented `window.__skhTsSubs` in `js/app/135-transport-services-flow.js`:
  - Deduplicates by logical key (`ride:my_offers`, `drv:incoming:*`, `svc:my_offers:*`, `hub:notifs`)
  - Bounded queries (`limit(60)`–`limit(200)`)
  - `180ms` burst debounce to prevent redundant re-renders
  - Immediate auto-detach on `permission-denied` / `unauthenticated`
  - Auto-detach on `switchMode`, `beforeunload`, `skh:auth-logout`, and when the host container unmounts (`!el.isConnected` / `!el.offsetParent`)
- Verified in Playwright: attaching two listeners on the same key yields `size() === 1` and immediately unsubscribes the superseded listener (`unsubCount: 1`); `detachAll('test:')` yields `size() === 0` and `unsubCount: 2`.

---

## 7. Post-Acceptance Payment Choice Bar (B6)

- Added post-acceptance payment bar inside `js/app/135-transport-services-flow.js` for accepted **unpaid** requests:
  - **Services:** `Lipia kwa SokoPay Wallet` (invokes existing server-authoritative `serviceOrderWalletPay` callable inside atomic Firestore transaction), `PesaPal / Escrow Center`, and `Lipa Baadaye (Makubaliano)`.
  - **Transport:** `Lipia kwa SokoPay / Escrow` and `Lipa Baadaye (Makubaliano)` with explicit user notice that escrow funds release **only** upon final recipient delivery confirmation (never on intermediate driver handovers).
- **Financial safety guarantee:** Clicking *Lipa Baadaye* never writes `paid`/`paymentVerified`; verified in Playwright (`toasted` confirms `"Hali itabaki \"Haijalipwa\" hadi malipo yathibitishwe na server."`).

---

## 8. Expired Service Requests Sweep & Services Push Category (B7 & B8)

- **B7:** `_sweepExpiredOpenServiceRequests(nowMs)` hooked directly inside existing `functions/routing.js:runOfferExpirySweep` (zero duplicate scheduler). Verified end-to-end via `fns.deliveryOfferExpirySweep.run({})`: expired stale open `quoted` request → `status: 'expired'`, `canRepost: true`, stale offer → `'expired'`, emitted `service_request_expired` notification, and left an `accepted` job completely untouched. UI adds *"Tuma Ombi Upya"* pre-fill button on expired cards.
- **B8:** `'services'` (`Huduma`, default `true`) added to `functions/push.js` (`categoryOf` routes `service_offer_received` & `service_request_expired` → `'services'`) and `js/app/126-push.js`. Verified in `test_push_emulator.mjs` (`9/0 PASS`) and `test_hardening_regression_emulator.mjs` (`pushSetPrefs({ categories: { services: false } })` persisted cleanly).

---

## 9. Cross-Viewport Browser UX Regression

| Suite / Viewport | Result | Overflow | Page Errors |
|---|---|---:|---:|
| `test_ux_nav_back_browser.mjs` (1440×900, 768×1024, 390×844) | **12 pass / 0 fail** | `0px` | `0` |
| `test_ride_request_view_browser.mjs` (320, 390, 768, 1280px) | **4/4 viewports PASS** | `0px` | `0` |
| Live Playwright Hardening Suite (B1/B4/B5/B6 + 5 lazy modules) | **ALL PASSED** | `0px` (1440, 768, 390) | `0` |
