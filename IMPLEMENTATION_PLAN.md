# SokoHai Phase 3: System Completion Implementation Plan

**Date:** 2026-12-06  
**Branch:** feature/system-completion-2026-12-06  
**Baseline:** 112 modified tracked files, 520 untracked files  
**Verification Status:** Phase 2 completed - all critical findings verified

---

## CRITICAL BLOCKERS IDENTIFIED & VERIFIED

### Blocker 1: No Buyer Delivery Confirmation Pathway
- **Evidence:** `orderConfirmDelivery` at `functions/index.js:4696` is **admin-only** (`isAdmin()` guard at line 4697)
- **Impact:** Buyers cannot confirm delivery → escrow release depends on auto-release cron or admin intervention
- **Location:** `js/app/97-escrow-center.js:188-197` calls `escrowRelease` (buyer-facing) but this requires `isBuyer` at `functions/index.js:1181` - works but no `orderConfirmDelivery` buyer path
- **FIX NEEDED:** Create buyer-facing `confirmDelivery` callable OR modify `orderConfirmDelivery` to allow buyer with code

### Blocker 2: PesaPal Live Credentials Blocked
- **Evidence:** `pesapalLiveGuard` at `functions/index.js:70-77` throws `PAYMENTS_LIVE_BLOCKED` unless `PESAPAL_ALLOW_LIVE=true` on project `sokonet-3b847`
- **Impact:** No real payments can process in production
- **FIX NEEDED:** Deploy production PesaPal credentials with `PESAPAL_ALLOW_LIVE=true` (external to codebase)

### Blocker 3: Firestore Rules Block `delivery_tokens/order_*` Read for Buyer
- **Evidence:** `delivery_tokens` rules at `firestore.rules:1606-1627` only allow `pickup` and `handover` kinds, NOT `order_delivery` kind
- **Impact:** Buyer creates delivery code via `orderDeliveryCodeIssue` (writes to `delivery_tokens/order_<id>`) but cannot read it back; seller confirms via `orderConfirmDelivery` but rules may block verification
- **FIX NEEDED:** Add `order_delivery` kind handling to `delivery_tokens` rules

### Blocker 4: No Generic Refund Callable
- **Evidence:** Only `adminResolveDispute` (index.js:4786) and `adminPaymentReviewResolve` (index.js:4862) exist
- **Impact:** Admins must use dispute system or manual DB edits for refunds
- **FIX NEEDED:** Export generic `refundOrder` callable

### Blocker 5: LAUNCH Config Defaults Disable All Paid Features
- **Evidence:** `js/00-config.js:103-111` has `wallet: false, escrow: false, checkout: false, delivery: false, paidEntitlements: false`
- **Impact:** Even if server is ready, client disables paid features
- **FIX NEEDED:** Update `LAUNCH` config when production ready

---

## IMPLEMENTATION PHASES

### Phase 1: Critical Delivery Confirmation Fix (Week 1-2)
| Priority | Task | File(s) | Description |
|----------|------|---------|-------------|
| P1 | Add buyer `confirmDelivery` callable | `functions/index.js` | New callable: buyer provides delivery code → validates against `delivery_tokens/order_<id>` → sets `status: 'delivered'` + `deliveryProofAt` + `deliveryProofBy: 'buyer_code'` → triggers escrow release |
| P2 | Fix `delivery_tokens` rules for `order_delivery` | `firestore.rules` | Add rule: `allow read: if signedIn() && resource.data.kind == 'order_delivery' && resource.data.participants.hasAny([request.auth.uid])` |
| P3 | Update escrow center UI | `js/app/97-escrow-center.js` | Connect "Nimepokea — Toa Malipo" button to new buyer `confirmDelivery` callable |
| P4 | Update `orderConfirmDelivery` | `functions/index.js` | Add buyer branch that accepts code and confirms delivery (seller already has this; mirror for buyer) |

### Phase 2: PesaPal Production Deployment (Week 2-3) - External
| Priority | Task | Description |
|----------|------|-------------|
| P1 | Deploy PesaPal credentials | Set `PESAPAL_CONSUMER_KEY`, `PESAPAL_CONSUMER_SECRET`, `PESAPAL_ALLOW_LIVE=true` in Firebase Functions `.env` for project `sokonet-3b847` |
| P2 | Set `PESAPAL_BASE_URL=https://pay.pesapal.com/v3` | |
| P3 | Set `PESAPAL_IPN_URL` to deployed Cloud Function | |
| P4 | Verify IPN endpoint receives callbacks | |

### Phase 3: Generic Refund Callable (Week 2-3)
| Priority | Task | File(s) | Description |
|----------|------|---------|-------------|
| P1 | Export `refundOrder` callable | `functions/index.js` | Admin-only; takes `orderId`, `amount`, `reason`; validates escrow hold exists and not released; releases funds to buyer; writes audit log |
| P2 | Add refund UI to admin panel | `js/app/10-dashboard-tabs.js` or admin module | |

### Phase 4: Launch Config & Feature Flags (Week 3-4)
| Priority | Task | File(s) | Description |
|----------|------|---------|-------------|
| P1 | Update `LAUNCH` config for production | `js/00-config.js` | Set `wallet: true, escrow: true, checkout: true, delivery: true, paidEntitlements: true` when ready |
| P2 | Deploy `system/launch` Firestore doc | Firestore | Super-admin only; overrides client defaults |

### Phase 5: Auto-Release Cron Verification (Week 3-4)
| Priority | Task | File(s) | Description |
|----------|------|---------|-------------|
| P1 | Verify `sokopayAutoRelease` deployed | Firebase Console | Check Cloud Scheduler shows `sokopayAutoRelease` running every 5 min |
| P2 | Test auto-release in staging | Emulator | Run `runSokoPayAutoRelease` with test orders past 24h `deliveryProofAt` |

### Phase 6: Complete Frontend-Backend Integration (Week 4-6)
| Priority | Module | Key Files | Description |
|----------|--------|-----------|-------------|
| P1 | Orders & Checkout | `js/app/23-smart-cart.js`, `js/17-pesapal-return.js`, `js/app/97-escrow-center.js` | End-to-end flow: cart → order → PesaPal → return → payment verification → escrow → delivery confirmation → release |
| P2 | Delivery & Logistics | `js/app/43-delivery-choice.js`, `functions/index.js` (delivery*), `js/12-payments.js` | Buyer delivery choice → routing → transporter acceptance → pickup/handover tokens → delivery confirmation |
| P3 | Seller Dashboard | `js/app/10-dashboard-tabs.js`, `js/app/15-pos-sales.js` | Order management, shipped marking, earnings |
| P4 | Chat & Notifications | `js/app/34-chat-core.js`, `js/app/35-comments.js`, `functions/push.js` | Real-time chat, push notifications |
| P5 | Mobile/PWA | `js/00-pwa.js`, `sokohai-sw.js`, `sokohai-manifest.json` | Service worker, offline cache, install prompt |

### Phase 7: Security Hardening (Week 5-7)
| Priority | Task | File(s) |
|----------|------|---------|
| P1 | Enable App Check in production | `functions/.env` `APP_CHECK_ENFORCE=true`; `js/00-config.js` `APP_CHECK_SITE_KEY` |
| P2 | Verify all callable inputs validated | All `functions/*.js` |
| P3 | Test security rules against unauthorized access | `tools/test_repair_rules.mjs` |

### Phase 8: Testing & Verification (Week 6-8)
| Priority | Task | Tool |
|----------|------|------|
| P1 | Run full test battery | `tools/run_test_battery.mjs` |
| P2 | Run emulator E2E tests | `tools/e2e-emulator/test_delivery_e2e.cjs` |
| P3 | Security rules unit tests | `tools/test_repair_rules.mjs` |
| P4 | Payment flow with real PesaPal sandbox | Manual + automated |

---

## FILES TO MODIFY (Initial Estimate)

### Core Backend
- `functions/index.js` - Add `confirmDelivery` buyer callable, `refundOrder` admin callable, update `orderConfirmDelivery` to support buyer
- `firestore.rules` - Add `order_delivery` kind to `delivery_tokens` read rules
- `functions/authz.js` - Verify admin policies

### Frontend
- `js/app/97-escrow-center.js` - Connect "Nimepokea — Toa Malipo" to new buyer callable
- `js/00-config.js` - Update `LAUNCH` flags for production readiness
- `js/app/43-delivery-choice.js` - Verify delivery flow integration
- `js/17-pesapal-return.js` - Verify payment verification flow

### Configuration
- `netlify.toml` - Build/deploy config
- `package.json` / `package-lock.json` - Dependencies

---

## TEST STRATEGY

### Unit Tests (Existing)
- `tools/test_repair_rules.mjs` - Security rules
- `tools/test_inventory_reservation_core.mjs` - Inventory logic
- `tools/test_callable_names.mjs` - Callable exports

### Integration Tests (Existing)
- `tools/e2e-emulator/test_delivery_e2e.cjs` - Delivery flow
- `tools/test_sokohuru_launch_gates_emulator.mjs` - Launch gates
- `tools/test_sokohuru_launch_rules_emulator.mjs` - Launch rules

### New Tests Needed
- Buyer delivery confirmation flow (buyer creates code → seller confirms → escrow releases)
- Payment verification flow (PesaPal IPN → settlePesaPalPayment → order `held` → auto-release)
- Refund flow (admin calls `refundOrder` → buyer wallet credited → audit log)

---

## SUCCESS CRITERIA (95% Verified Readiness)

| Category | Target | Evidence Required |
|----------|--------|-------------------|
| Payment Flow | 100% | Real PesaPal sandbox transaction → IPN → escrow hold → release |
| Delivery Confirmation | 100% | Buyer creates code → seller confirms → status `delivered` → escrow releases |
| Auto-Release Cron | 100% | Order past 24h → cron runs → escrow released without buyer/seller action |
| Refund Flow | 100% | Admin calls `refundOrder` → buyer wallet credited → audit log written |
| Security Rules | 100% | All unauthorized reads/writes denied; authorized passes |
| Frontend Integration | 95% | All buttons connect to working callables; error states handled |
| Mobile/PWA | 90% | Service worker caches app; install prompt works; offline cart persists |

---

## RISK ASSESSMENT

| Risk | Probability | Impact | Mitigation |
|------|-------------|--------|------------|
| PesaPal credentials not deployable | Medium | CRITICAL | External blocker - document and proceed with sandbox |
| Firestore rules changes break existing flows | Low | HIGH | Test with `test_repair_rules.mjs` after each change |
| Auto-release cron not deployed in staging | Medium | HIGH | Verify in Firebase Console before testing |
| Untracked files conflict with new changes | Low | MEDIUM | Work on feature branch; review diffs before commit |
| Mobile build environment unavailable | Medium | MEDIUM | Document as blocker; focus on web PWA |

---

## NEXT IMMEDIATE ACTIONS

1. **Implement buyer `confirmDelivery` callable** in `functions/index.js` (mirror of seller `orderConfirmDelivery` but for buyer)
2. **Add `order_delivery` kind to `delivery_tokens` rules** in `firestore.rules`
3. **Update escrow center UI** to call new buyer callable
4. **Test end-to-end** in emulator: create order → pay → buyer gets code → seller confirms → escrow releases

---

*This plan will be updated as implementation progresses. Each completed task will be marked and verified against the success criteria.*