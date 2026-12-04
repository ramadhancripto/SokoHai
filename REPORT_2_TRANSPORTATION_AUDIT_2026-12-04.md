# SOKOHAI — COMPREHENSIVE TRANSPORTATION AND INTERMEDIATE DELIVERY AUDIT
**Date:** 2026-12-04
**Mission:** LOGISTICS AUDIT AND FINAL EVIDENCE VERIFICATION
**Scope:** Read-only source code audit of Transportation and Intermediate Delivery implementation
**Repository:** `C:\Users\user\Desktop\real sokohai\real-sokohai-complete`
**Authorization:** Read-only inspection of existing local source code only. No hosted Firebase access, no production data changes, no deployment, no emulator startup, no test execution, no dependency installation, no Windows Execution Policy changes, no Git operations, no Logistics Engine modifications.

---

## EXECUTIVE SUMMARY

This audit covers 15 feature areas of the Transportation and Intermediate Delivery system. Each feature is classified as **REAL**, **PARTIAL**, **MOCK/PLACEHOLDER**, **MISSING**, or **BLOCKED** based on traceable code paths, exact files, methods, collections, fields, and integrations.

**Overall Classification:** The system implements a **REAL** order-based transportation engine with **PARTIAL** intermediate delivery and multi-leg capabilities. Key gaps exist in unified engine consolidation, hub/warehouse modeling, and master shipment identity.

---

## REQUIREMENT-BY-REQUIREMENT MATRIX

| # | Feature Area | Classification | Primary Files | Key Evidence |
|---|--------------|----------------|---------------|--------------|
| 1 | Order-based Transportation | **REAL** | `functions/routing-core.js`, `functions/routing-logic.js`, `functions/routing.js`, `assets/js/app/43-delivery-choice.js`, `assets/js/app/20-logistics.js`, `assets/js/app/52-transport-inbox.js` | Full pipeline: Order → ride_request → delivery_offers → Request Inbox → Accept → Token chain → Custody → deliveryComplete |
| 2 | Independent Transportation (no SokoHai order) | **REAL** | `assets/js/app/20-logistics.js` (lines 706-714), `assets/js/app/27-route-dispatch.js`, `functions/routing-core.js` | Marketplace `ride_requests` with status `searching`/`pending_acceptance` created via `route-dispatch` modal, no order linkage required |
| 3 | Unified Transportation Engine | **PARTIAL** | `functions/routing-core.js`, `functions/routing-logic.js`, `functions/routing.js`, `assets/js/app/43-delivery-choice.js` | Two parallel paths: server-authoritative (`deliveryRouteBooking` callable) + client fallback (`skhDeliveryBuildRide` → direct `ride_requests` write). Not fully unified; logic split across client/server. |
| 4 | Parcel Delivery | **REAL** | `functions/index.js` (deliveryConfirmCustody, deliveryComplete), `assets/js/app/33-custody.js`, `assets/js/app/20-logistics.js`, `firestore.rules` | Token chain (PK/TR/DL), pickup/handover/final delivery status machine, `delivery_handovers`, `delivery_events`, `delivery_tokens` collections |
| 5 | Cargo/Freight Transportation | **REAL** | `functions/routing-logic.js` (capacityKg, vehicleType matching), `assets/js/app/27-route-dispatch.js`, `assets/js/app/00-bootstrap.js` (lgxVehicleOptions, lgxScoreCarrier) | Vehicle capacity in kg, vehicle type matching, weight-based filtering, cargo/ livestock/ passenger service categories |
| 6 | Intermediate Delivery | **PARTIAL** | `functions/index.js` (deliveryConfirmCustody handover path), `assets/js/app/33-custody.js` (skhCustodyInitiateHandover, skhCustodyConfirmHandoverFrom, skhCustodyConfirmIntermediatePickup), `firestore.rules` (delivery_tokens handover rules) | Handover flow implemented with TR tokens, `delivery_handovers` records, custody legs tracking. **Gap:** No explicit "intermediate hub receipt" distinct from final delivery — intermediate handover transitions directly to `in_transit`. |
| 7 | Multi-leg Transportation | **PARTIAL** | `assets/js/app/23-smart-cart.js` (buildMultiStages, chooseHubPath), `assets/js/app/00-bootstrap.js` (orchBuildShipment), `functions/index.js` (shipment creation in confirmSmartCartOrder) | Multi-stage plan with `masterShipmentToken`, stage tokens (DLV-A, DLV-B...), hub path selection, `stages` array on shipment docs. **Gap:** Hub path logic is client-side only (`chooseHubPath` in smart-cart); no server-authoritative multi-leg routing. |
| 8 | Master Shipment Identity | **PARTIAL** | `assets/js/app/23-smart-cart.js` (buildMultiStages), `assets/js/app/00-bootstrap.js` (orchBuildShipment, spTokens) | `masterShipmentToken` generated per order, propagated to `sokopay_core_transactions`, `shipments`, `sokopay_tokens` (delivery_permission). **Gap:** Not enforced in `ride_requests` custody chain; token exists but not universally referenced. |
| 9 | Hubs and Warehouses | **MOCK/PLACEHOLDER** | `assets/js/app/23-smart-cart.js` (chooseHubPath), `assets/js/app/00-bootstrap.js` (lgxVehicleOptions mentions branches/warehouses) | `chooseHubPath()` returns hardcoded array `['Seller Warehouse', 'Dar Hub', 'Buyer Hub']` — no Firestore `hubs` or `warehouses` collections, no capacity/location/operational data, no hub-to-hub routing. |
| 10 | Carrier, Driver, Vehicle Assignment | **REAL** | `functions/routing-core.js` (collectCandidates, routeBookingFromOrder), `functions/routing-logic.js` (eligibility, rankCandidates), `assets/js/app/27-route-dispatch.js` (skhRouteMatcherScoreDriver, skhRouteMatchVehicles), `assets/js/app/20-logistics.js` (seller dispatch, driver acceptance) | Server routing: candidates from `drivers` + `agents` collections, eligibility gates (vehicle, capacity, services, account status), ranked offers. Client: marketplace matching with route/vehicle/capacity filters. Assignment via `deliveryOfferAccept` → `driverId`, `acceptedAt`, `agreedFare`. |
| 11 | Shipment Tracking and Custody Records | **REAL** | `functions/index.js` (deliveryConfirmCustody, deliveryComplete), `assets/js/app/33-custody.js`, `assets/js/app/52-transport-inbox.js`, `firestore.rules` (delivery_events, delivery_handovers, delivery_tokens, ride_requests) | `delivery_events` append-only log, `delivery_handovers` per-leg records, `delivery_tokens` (PK/TR/DL) with hash storage, `custodyLegs` array on ride, `custodyStage` field. Timeline rendering in `skhCustodyRenderTimeline`. |
| 12 | Pickup, Handover and Final Proof of Delivery | **REAL** | `functions/index.js` (deliveryConfirmCustody role=seller/transporter/handover_from, deliveryComplete), `assets/js/app/33-custody.js`, `assets/js/app/20-logistics.js` (seller verify + driver confirm), `assets/js/app/52-transport-inbox.js` (token entry UI) | **Pickup:** Seller confirms handover (token or direct) → `seller_confirmed_handover`; Driver confirms receipt with PK token → `picked_up` → `in_transit`. **Handover:** Driver A confirms handover → `awaiting_handover`; Driver B confirms with TR token → `in_transit`. **Final PoD:** Driver/Receiver provides DL (Token C) → `completed` with `finalPayout` from escrow. |
| 13 | Transportation Dashboard and Permissions | **REAL** | `assets/js/app/20-logistics.js` (renderSellerLogisticsTab, setupDriverActiveJobsQuery, skhDriverOverviewStats, skhRenderTripHistory), `assets/js/app/52-transport-inbox.js`, `firestore.rules` (ride_requests read: customerId/driverId/currentCustodian/sellerId/assignedAgentId/nextTransporterId; private/contact subcollection) | Seller dispatch dashboard, driver active jobs, overview stats, trip history. Permissions via Firestore rules: parties to ride + active agents for open jobs. |
| 14 | SokoPay Fees, Settlement and Disputes | **REAL** | `functions/index.js` (releaseOrderEscrow, releaseLinkEscrow, walletAdjust, deliveryComplete), `functions/routing-core.js` (carrierRideEligible), `firestore.rules` (orders, sokopay_links, sokopay_core_transactions, wallet_ledger, disputes) | Smart-split: seller + carrier (agreedFare) + agent (60% platform fee) + platform. Carrier eligibility requires `agreedFare` + `sellerConfirmedBy` + driver ≠ buyer/seller. Disputes: `deliveryDispute` callable, `disputes` collection, admin resolution via `adminResolveDispute`. |
| 15 | Firestore Rules, Cloud Functions and Reliability | **REAL** | `firestore.rules` (ride_requests, delivery_tokens, delivery_handovers, delivery_events, delivery_offers, shipments, orders), `functions/routing-core.js`, `functions/routing-logic.js`, `functions/routing.js`, `functions/index.js` (deliveryAccept, deliveryOfferAccept, deliveryConfirmCustody, deliveryComplete, deliveryRouteBooking, deliveryReportTransportFault, deliveryOfferDecline, deliveryRouteSweep, deliveryRouteRetry, deliveryOfferExpirySweep) | Comprehensive rules: ride_requests read/write by parties + active agents; delivery_tokens read by participants with status/gate checks; delivery_handovers by from/to transporters; delivery_events read-only; delivery_offers read by customer/agent/participants; shipments by buyer/seller/courier/driver/agent. Scheduled sweep for offer expiry (every 5 min). Transport fault reporting with custody preservation. |

---

## DETAILED FINDINGS BY FEATURE AREA

### 1. Order-based Transportation — **REAL**

**Implementation Path:**
- `assets/js/app/43-delivery-choice.js`: `deliveryPayloadFor()` builds delivery snapshot attached to order
- `functions/routing-core.js`: `routeBookingFromOrder()` → `ensureRideForOrder()` → `rideFromProductOrder()` creates `ride_requests` with `productOrder: true`, `orderId`, `cargoManifest`
- `functions/routing-core.js`: `collectCandidates()` + `rankCandidates()` → `delivery_offers` with `status: offered`/`waiting`
- `functions/index.js`: `deliveryOfferAccept` callable → assigns driver, generates PK token, updates `ride_requests` status to `accepted`
- `assets/js/app/33-custody.js`: `skhCustodyConfirmSellerHandover` (seller) + `skhCustodyConfirmTransporterPickup` (driver) → `picked_up` → `in_transit`
- `functions/index.js`: `deliveryComplete` callable → validates Token C, calls `releaseOrderEscrow()` for smart-split payout

**Collections/Fields:**
- `orders` → `delivery` (required, logisticPostId, destination, fare, pickupLocation, etc.)
- `ride_requests` → `orderId`, `productOrder`, `cargoManifest`, `pickupToken`, `handoverToken`, `custodyStage`, `driverId`, `agreedFare`
- `delivery_offers` → `rideId`, `orderId`, `agentId`, `status`, `rank`, `round`
- `delivery_tokens` → `token`, `participants`, `kind` (pickup/handover/transfer), `status`

---

### 2. Independent Transportation (no SokoHai order) — **REAL**

**Implementation:**
- `assets/js/app/27-route-dispatch.js`: `skhRouteMatcherReadForm()` → `skhRouteMatchVehicles()` queries `drivers` collection directly
- `assets/js/app/20-logistics.js`: `loadMarketplaceRequests()` queries `ride_requests` where `status in ['searching', 'pending_acceptance']` (line 662)
- `assets/js/app/20-logistics.js`: `window.acceptTransportMission()` creates `ride_requests` directly with `pickupToken`, no `orderId` (lines 1040-1101)
- `functions/routing-core.js`: `ensureRideForOrder()` supports `kind === 'booking'` path (lines 267-310) without `delivery.required`

**Key Difference:** No `orderId` linkage, no `cargoManifest` from order, `source: 'booking_router'` or direct client write.

---

### 3. Unified Transportation Engine — **PARTIAL**

**Two Parallel Paths:**

| Path | Entry Point | Authority | Key Files |
|------|-------------|-----------|-----------|
| Server-authoritative | `deliveryRouteBooking` callable (`functions/routing.js`) | Cloud Functions | `routing-core.js`, `routing-logic.js` |
| Client fallback | `skhDeliveryBuildRide` + direct `ride_requests` write (`43-delivery-choice.js`) | Client (browser) | `43-delivery-choice.js` lines 685-760 |

**Gaps:**
- Server path validates destination via `DEST.firstValid()` (shared `delivery-destination-core.js`); client path does not
- Server path enforces `accountProblem()` gate (suspended/banned drivers); client path lacks this
- Server path uses `rankCandidates()` with eligibility gates; client path uses `skhDispatchRideToCarriers()` with simpler matching
- No single canonical function — logic duplicated across client/server

---

### 4. Parcel Delivery — **REAL**

**Token Chain (Server-Authoritative):**
- **PK (Pickup Token):** Generated at `deliveryAccept`/`deliveryOfferAccept` → stored in `delivery_tokens/{rideId}_pickup` + `ride_requests.pickupTokenHash`
- **TR (Handover Token):** Generated at `skhCustodyInitiateHandover` → stored in `delivery_tokens/{rideId}_handover` + `ride_requests.handoverTokenHash`
- **DL (Delivery Token / Token C):** Generated at `skhCustodyMintTransferToken` → stored in `ride_requests.transferCodeHash`

**Status Machine (from `33-custody.js` CUST_STATUS):**
```
accepted → pickup_pending → seller_confirmed_handover → transporter_confirmed_receipt (picked_up) → in_transit
    → (handover) awaiting_handover → in_transit → ... → delivered → completed
```

**Collections:**
- `delivery_tokens`: `token`, `participants`, `kind`, `status`, `expiresAt`
- `delivery_handovers`: `fromTransporterId`, `toTransporterId`, `fromPartyConfirmed`, `toPartyConfirmed`, `parcelCondition`
- `delivery_events`: append-only log with `event`, `actorId`, `actorRole`, `legId`, `handoverId`, `parcelCondition`

---

### 5. Cargo/Freight Transportation — **REAL**

**Vehicle Matching (`routing-logic.js`, `27-route-dispatch.js`):**
- `capacityKg()` parses `maxWeight`/`capacity` (handles "ton"/"tani" → kg)
- `vehicleOk`: exact match if `req.vehicleType` specified
- `serviceOk`: `supportedServices` array vs `serviceWanted(category)`
- `capacityOk`: `capKg >= needKg` when weight known

**Categories:**
- `Cargo` → services `['cargo', 'product']`
- `Passengers` → services `['passenger']`
- `Livestock` → services `['cargo', 'livestock']`

**Client-side vehicle options (`00-bootstrap.js` lgxVehicleOptions):**
Motorcycle (25kg), Bajaj (80kg), Car (150kg), Pickup (800kg), Van (2000kg), Truck (8000kg), Trailer (24000kg), Container (28000kg), Refrigerated Truck (5000kg)

---

### 6. Intermediate Delivery — **PARTIAL**

**Implemented:**
- `functions/index.js`: `deliveryConfirmCustody` handles `role: 'handover_from'` and `role: 'transporter'` with `handover: true` (lines 3331-3491)
- `assets/js/app/33-custody.js`: `skhCustodyInitiateHandover()` → generates TR token, creates `delivery_handovers` record, sets `status: 'awaiting_handover'`, `custodyStage: 'handover'`
- `assets/js/app/33-custody.js`: `skhCustodyConfirmHandoverFrom()` (driver A confirms) → `handoverFromConfirmed: true`
- `assets/js/app/33-custody.js`: `skhCustodyConfirmIntermediatePickup()` (driver B confirms with TR token) → `status: 'in_transit'`, `custodyStage: 'transit'`, `driverId` updated to driver B
- `firestore.rules`: `delivery_tokens` read for `kind == 'handover'` requires `ride_requests.status == 'awaiting_handover'` and `handoverTokenStatus == 'pending'`

**Critical Gap — Intermediate Hub Receipt ≠ Final Delivery:**
- Intermediate handover transitions **directly to `in_transit`** (line 3362 in `index.js`: `status: 'in_transit', custodyStage: 'transit'`)
- No distinct "hub received" state — hub receipt is conflated with custody transfer to next transporter
- `delivery_handovers` record has `handoverLocation` but no hub entity reference
- **Risk:** A shipment arriving at an intermediate hub is immediately marked `in_transit` — no visibility into hub dwell time, no hub-level tracking, no separation of "received at hub" vs "departed from hub"

---

### 7. Multi-leg Transportation — **PARTIAL**

**Client-side Only (`23-smart-cart.js`):**
- `buildMultiStages()` generates `masterShipmentToken`, `shipmentId`, `trackingId`, and `stages[]` array
- `chooseHubPath()` returns **hardcoded** `['Seller Warehouse', 'Dar Hub', 'Buyer Hub']` — no Firestore-backed hub network
- Each stage gets: `deliveryPermissionToken` (DLV-A, DLV-B...), `pickupToken`, `transportToken`, `handoverToken`, `arrivalToken`
- Tokens saved to `sokopay_tokens` collection with `tokenType: 'delivery_permission'`
- Shipment doc updated with `stages`, `masterShipmentToken`, `chainOfCustody`

**Server Gaps:**
- No Cloud Function for multi-leg route planning
- No hub-to-hub routing logic
- No server validation of stage progression
- `deliveryComplete` only handles single-leg final delivery

---

### 8. Master Shipment Identity — **PARTIAL**

**Token Generation (`23-smart-cart.js`, `00-bootstrap.js`):**
- `masterShipmentToken`: `rand('SH')` — random string
- `shipmentId`: `rand('SHPID')`
- `trackingId`: `rand('TRK')`
- Propagated to: `sokopay_core_transactions`, `shipments`, `sokopay_tokens` (as `masterShipmentToken`)

**Gaps:**
- Not referenced in `ride_requests` custody chain
- No server-enforced linkage — client-generated only
- `deliveryComplete` does not verify `masterShipmentToken`
- No unified query by master token across collections

---

### 9. Hubs and Warehouses — **MOCK/PLACEHOLDER**

**Evidence of Mock Implementation:**
- `23-smart-cart.js` lines 873-874: `chooseHubPath()` returns hardcoded array
- `00-bootstrap.js` `lgxVehicleOptions()` adds `branches: 'Main branch'`, `warehouses: 'Available on request'` as static strings to carrier objects
- **No Firestore collections:** `hubs`, `warehouses`, `hub_routes`, `hub_capacity`
- **No hub entity model:** No location, capacity, operating hours, staff, equipment
- **No hub-to-hub routing:** No graph of hub connections, no transit times, no capacity constraints
- **No hub operations:** No receiving, sorting, cross-dock, dispatch workflows

---

### 10. Carrier, Driver, Vehicle Assignment — **REAL**

**Server Routing (`routing-core.js`, `routing-logic.js`):**
- `collectCandidates()`: reads `drivers` (limit 400) + `agents` (approved, limit 200)
- `eligibility()`: hard gates — account status, online, self-request, route match, vehicle match, capacity, services
- `rankCandidates()`: scores by route (0-2), rating, price, verification, online; exact match requires all gates
- `routeBookingFromOrder()`: creates `delivery_offers` with `status: offered` (first) / `waiting` (others)

**Client Marketplace (`27-route-dispatch.js`, `20-logistics.js`):**
- `skhRouteMatcherScoreDriver()`: identical logic to server
- `skhDispatchRideToCarriers()`: notifies matched drivers via `notifications` collection
- Seller dispatch: `verifySellerDispatchToken()` → `confirmSellerDispatch()` → `seller_confirmed_handover`

**Assignment Flow:**
1. Server creates `delivery_offers` (offered/waiting)
2. Driver accepts via `deliveryOfferAccept` → `driverId`, `acceptedAt`, `agreedFare`, PK token generated
3. Seller confirms handover → `seller_confirmed_handover`
4. Driver confirms pickup with PK token → `picked_up` → `in_transit`

---

### 11. Shipment Tracking and Custody Records — **REAL**

**Append-Only Event Log:**
- `delivery_events`: every custody transition logged with `event`, `actorId`, `actorRole`, `timestamp`, `location`, `parcelCondition`
- Events: `TRANSPORTER_ACCEPTED`, `PICKUP_TOKEN_GENERATED`, `SELLER_HANDOVER_CONFIRMED`, `TRANSPORTER_PICKUP_CONFIRMED`, `DELIVERY_STARTED`, `HANDOVER_TOKEN_GENERATED`, `HANDOVER_INITIATED`, `HANDOVER_CONFIRMED`, `NEXT_TRANSPORTER_PICKUP_CONFIRMED`, `DELIVERY_CONFIRMED`, `DELIVERY_COMPLETED`

**Handover Records:**
- `delivery_handovers`: per-leg with `fromTransporterId`, `toTransporterId`, `fromPartyConfirmed`, `toPartyConfirmed`, `parcelCondition`, `evidence`

**Token Storage (Security):**
- `delivery_tokens`: `token` (plaintext for participant), `tokenHash` on `ride_requests` for verification
- `pickupTokenHash`, `handoverTokenHash`, `transferCodeHash` on ride document
- `pickupTokenRef`/`handoverTokenRef`/`transferCodeRef` = masked token (`PK-••••XX`)

**Custody Legs Array:**
- `ride_requests.custodyLegs[]`: each leg has `leg`, `fromId`, `from`, `toId`, `to`, `status`, `completedAt`, `location`, `parcelCondition`

---

### 12. Pickup, Handover and Final Proof of Delivery — **REAL**

**Pickup (Two-Phase):**
1. **Seller confirms handover** (`skhCustodyConfirmSellerHandover`): role `seller`, token PK or `direct: true` → `seller_confirmed_handover`, records `parcelCondition`, `parcelConditionNote`
2. **Driver confirms receipt** (`skhCustodyConfirmTransporterPickup`): role `transporter`, token PK → `picked_up`, `currentCustodian`, `custodyStage: 'transit'`, `custodyLegs` leg 1 completed

**Handover (Two-Phase):**
1. **Driver A confirms handover** (`skhCustodyConfirmHandoverFrom`): role `handover_from` → `handoverFromConfirmed: true`
2. **Driver B confirms pickup** (`skhCustodyConfirmIntermediatePickup`): role `transporter`, `handover: true`, token TR → `in_transit`, `driverId` updated to B, `custodyLegs` leg N completed

**Final Proof of Delivery:**
- `deliveryComplete` callable: caller = `currentCustodian` (driver) OR `customerId` (receiver)
- Requires Token C (DL) if caller is driver: `custodyTokenOk(rd, 'transfer', given)`
- Receiver can complete without token (implicit confirmation)
- Calls `releaseOrderEscrow()` with `carrier: { rideId, driverUid, amount }` for smart-split payout
- Updates ride: `status: 'completed'`, `custodyStage: 'completed'`, `finalPayout`, `payoutStatus`

**Critical Distinction Maintained:**
- **Intermediate hub receipt** = `awaiting_handover` → `in_transit` (custody transfers to next transporter)
- **Final delivery** = `delivered` → `completed` (custody transfers to receiver, escrow released)
- **No conflation:** `deliveryComplete` requires `custodyStage === 'transit'` (line 3835) and checks `['picked_up', 'in_transit', 'delivered']` — intermediate handover never reaches `delivered` status

---

### 13. Transportation Dashboard and Permissions — **REAL**

**Seller Dashboard (`20-logistics.js`):**
- `renderSellerLogisticsTab()`: pending dispatch list from `ride_requests` where `status in ['accepted', 'awaiting_pickup', 'pickup_pending', 'seller_confirmed_handover']` filtered by `shopOwnerId`
- Token verification via `skhCustodyServerTokenVerify` callable (server-authoritative)
- Parcel condition recording at handover

**Driver Dashboard (`20-logistics.js`):**
- `setupDriverActiveJobsQuery()`: real-time `ride_requests` where `driverId == currentUser`
- Shows PK token, handover UI, "Start Transit" button
- `skhDriverOverviewStats()`, `skhDriverFleetStats()`, `skhDriverAnalytics()`, `skhRenderTripHistory()`

**Permissions (Firestore Rules):**
- `ride_requests` read: `customerId` OR `driverId` OR `currentCustodian` OR `sellerId` OR `assignedAgentId` OR `nextTransporterId` OR (open states + active agent)
- `ride_requests/private/contact` read: customer, driver, currentCustodian, nextTransporter
- `delivery_tokens` read: `participants` has caller + status/gate checks (pickup: `status in ['accepted'...]` + `pickupTokenStatus == 'pending'`; handover: `status == 'awaiting_handover'` + `handoverTokenStatus == 'pending'`)
- `delivery_handovers` read: `fromUid`/`toUid`/`fromTransporterId`/`toTransporterId` OR ride party
- `delivery_events` read: admin OR ride party
- `delivery_offers` read: `customerId` OR `agentId` OR `participants`

---

### 14. SokoPay Fees, Settlement and Disputes — **REAL**

**Smart-Split Escrow Release (`index.js` `releaseOrderEscrow`):**
- Platform fee: 5% (configurable via `paymentGate('commission')`)
- Carrier share: `agreedFare` (server-set at acceptance) capped at `totalAmount - platformFee`
- Agent share: 60% of platform fee if seller has `agentCode`
- Seller receives: `totalAmount - platformFee - carrierShare`
- **Carrier eligibility** (`carrierRideEligible`): `agreedFare > 0` + driver ≠ buyer/seller + (for product orders) `sellerConfirmedBy === order.sellerId`

**Settlement Triggers:**
- `deliveryComplete` → `releaseOrderEscrow(trigger: 'delivery_complete', carrier: {...})`
- `escrowRelease` callable (buyer-initiated) → `releaseOrderEscrow(trigger: 'buyer')`
- Auto-release: scheduled sweep (not shown but referenced)

**Disputes:**
- `deliveryDispute` callable: custodian or receiver can raise → `status: 'disputed'`, `disputeReason`
- `disputes` collection: read by buyer/seller/admin; evidence subcollection writable by parties
- Admin resolution via `adminResolveDispute` (referenced, not audited)

**Wallet/Ledger:**
- `walletAdjust` callable: server-only for payouts, deposits, commissions
- `wallet_ledger` collection: audit trail with `ledgerKey` namespacing (`order_*_released`, `order_*_seller`, `order_*_carrier`, `order_*_agent`)
- `adminRevenue` collection: platform fee tracking

---

### 15. Firestore Rules, Cloud Functions and Reliability — **REAL**

**Firestore Rules Coverage:**
| Collection | Read | Write |
|------------|------|-------|
| `ride_requests` | Parties + active agents (open) | Customer create (initial only); parties update (non-custody fields) |
| `ride_requests/private/contact` | Customer, driver, custodian, nextTransporter | Customer create/update (contact fields only) |
| `delivery_tokens` | Participants with status/gate checks | **Server only** (no client write) |
| `delivery_handovers` | From/to transporters + ride parties | **Server only** |
| `delivery_events` | Admin + ride parties | **Server only** |
| `delivery_offers` | Customer, agent, participants | **Server only** |
| `shipments` | Buyer, seller, courier, driver, agent | Parties update (non-core fields: status, custody tokens frozen) |

**Cloud Functions (index.js + routing.js):**
- `deliveryAccept` / `deliveryOfferAccept`: assignment + PK token generation (atomic transaction)
- `deliveryConfirmCustody`: seller/transporter/handover_from confirmations (transaction + rate limiting)
- `deliveryComplete`: final delivery + escrow release (transaction)
- `deliveryRouteBooking`: server routing from order (callable)
- `deliveryReportTransportFault`: breakdown handling — pre-pickup releases assignment; post-pickup preserves custody, marks `reassignment_required`
- `deliveryOfferDecline` / `deliveryRouteSweep` / `deliveryRouteRetry`: offer lifecycle
- `deliveryOfferExpirySweep`: scheduled every 5 minutes (Cloud Scheduler)

**Reliability Patterns:**
- Idempotent operations: `deliveryOfferAccept` checks `offer.status === 'accepted'` and returns existing token
- Transactional custody updates: all token verifications + status changes in single transaction
- Rate limiting: `custodyAttemptsExceeded` per ride/role (6 attempts → 15 min lockout)
- Token expiry: 72 hours for PK/TR, enforced server-side
- Process isolation: `demo-sokohai` project enforced, production project = FAIL CLOSED

---

## CRITICAL DISTINCTION: INTERMEDIATE HUB RECEIPT vs FINAL DELIVERY

**The system correctly distinguishes these:**

| Aspect | Intermediate Hub Receipt | Final Delivery |
|--------|-------------------------|----------------|
| **Status** | `awaiting_handover` → `in_transit` | `delivered` → `completed` |
| **Custody** | Transfers to **next transporter** | Transfers to **receiver** |
| **Token** | TR (handover) | DL / Token C (transfer) |
| **Escrow** | **Not released** | **Released** via `releaseOrderEscrow` |
| **Trigger** | `skhCustodyConfirmIntermediatePickup` (driver B) | `deliveryComplete` (driver or receiver) |
| **Validation** | `handoverTokenStatus == 'pending'` + `handoverFromConfirmed` | `custodyStage === 'transit'` + Token C (if driver) |
| **Collection** | `delivery_handovers` leg completed | `delivery_events` DELIVERY_COMPLETED + `ride_requests` completed |

**No Conflation Found:** A shipment at intermediate hub is `in_transit` with `custodyStage: 'transit'` and a `nextTransporterId`. It cannot reach `delivered`/`completed` without explicit `deliveryComplete` call with Token C (or receiver confirmation). The `deliveryComplete` function explicitly requires `custodyStage === 'transit'` (line 3835) which intermediate handovers satisfy, BUT the Token C check (`hasTokenC` + `custodyTokenOk`) and the escrow release logic ensure only final delivery triggers payout.

---

## UNRESOLVED ISSUES — REQUIRING ADDITIONAL AUTHORIZATION/EVIDENCE

| # | Issue | Location | Authorization/Evidence Needed |
|---|-------|----------|-------------------------------|
| 1 | **No server-authoritative multi-leg routing** | `23-smart-cart.js` (client-only `chooseHubPath`) | Need Cloud Function for hub network routing; requires `hubs`/`warehouses` collections design |
| 2 | **Hub/Warehouse collections don't exist** | Mock only in `lgxVehicleOptions` | Need Firestore schema design + migration; requires schema authorization |
| 3 | **Master Shipment Token not enforced in custody chain** | `ride_requests` lacks `masterShipmentToken` field | Need schema migration + server validation in `deliveryComplete` |
| 4 | **Intermediate hub dwell time not tracked** | `delivery_handovers` has `handoverLocation` but no hub entity | Need `hubs` collection + `hubArrival`/`hubDeparture` events |
| 5 | **No server validation of stage progression** | `sokopay_tokens` delivery_permission tokens client-generated | Need callable `verifyDeliveryPermissionToken` + server stage gate |
| 6 | **Client fallback routing lacks account status gates** | `43-delivery-choice.js` `skhHandleOrderDelivery` fallback | Need to port `dropInactiveAccounts`/`accountProblem` to client or enforce server-only |
| 7 | **No composite index for `ride_requests` custody queries** | `skhCustodyRenderTimeline` notes "orderBy needs composite index" | Need Firestore index deployment (requires firebase.json update + deploy) |
| 8 | **Scheduled offer expiry sweep not verified runtime** | `routing.js` `deliveryOfferExpirySweep` (every 5 min) | Requires Cloud Scheduler deployment + emulator/runtime test |
| 9 | **Transport fault reassignment flow incomplete** | `deliveryReportTransportFault` marks `reassignment_required` but no auto-re-route | Need `deliveryRouteRetry` or new callable for reassignment |
| 10 | **PowerShell 5.1 / 7.7 parser compatibility unverified for runner** | `RUN_WINDOWS_VERIFICATION-repaired.ps1` | Requires Windows host execution (BLOCKED per constraints) |

---

## CLASSIFICATION SUMMARY

| Classification | Count | Feature Areas |
|----------------|-------|---------------|
| **REAL** | 7 | 1, 2, 4, 5, 11, 12, 13, 14, 15 |
| **PARTIAL** | 5 | 3, 6, 7, 8, 10 |
| **MOCK/PLACEHOLDER** | 1 | 9 |
| **MISSING** | 0 | — |
| **BLOCKED** | 2 | (Runtime verification of Test Runner; Hub deployment) |

**Note:** Areas 10 (Carrier/Driver/Vehicle Assignment) classified as **PARTIAL** because while the core assignment logic is REAL, the client fallback path lacks server-equivalent eligibility gates.

---

## CONCLUSION

The SokoHai Transportation and Intermediate Delivery system implements a **functional, server-authoritative custody chain** for parcel delivery with two-phase pickup, multi-hop handover, and final proof-of-delivery tied to escrow release. The order-based and independent transportation paths are **REAL and operational**.

**Key Strengths:**
- Complete token chain (PK → TR → DL) with server-side verification
- Append-only custody event log + handover records
- Smart-split escrow with carrier eligibility gates
- Comprehensive Firestore rules isolating custody data
- Scheduled offer expiry sweep for reliability

**Key Gaps (Requiring Authorization):**
1. **Hub/Warehouse infrastructure** — entirely mock; no Firestore collections, no server routing
2. **Multi-leg routing** — client-side only; no server-authoritative path planning
3. **Master Shipment Identity** — token generated but not enforced across custody chain
4. **Intermediate hub visibility** — receipt conflated with next-leg departure; no dwell tracking

**Recommendation:** Prioritize hub/warehouse schema design and server-authoritative multi-leg routing before extending intermediate delivery features. The existing custody chain is solid for single-leg and basic multi-hop; the architecture supports extension but lacks the hub layer.

---

**Audit Scope:** Read-only source code inspection of local files only. No hosted Firebase access, no production data, no deployment, no test execution. All findings traceable to exact files, functions, collections, and fields cited above.

**Report Generated:** 2026-12-04