# SOKOHAI — COMPLETE LOGISTICS REPAIR IMPLEMENTATION PLAN
**Date:** 2026-12-04  
**Mission:** LOGISTICS AUDIT AND FINAL EVIDENCE VERIFICATION — TASK 3  
**Scope:** Detailed implementation roadmap for 10 logistics repairs  
**Repository:** `C:\Users\user\Desktop\real sokohai\real-sokohai-complete`  
**Constraints:** No new transport engine; extend existing Firebase architecture; no hosted Firebase access, no deployment, no emulator startup, no test execution.

---

## IMPLEMENTATION PHILOSOPHY

**Core Principle:** Extend and connect the existing implementation. The current codebase has:
- ✅ Solid single-leg parcel delivery with full custody chain (PK→TR→DL tokens)
- ✅ Server-authoritative `deliveryConfirmCustody` and `deliveryComplete` callables
- ✅ Comprehensive Firestore rules isolating custody data
- ✅ Smart-split escrow with carrier eligibility gates
- ❌ Dual-path transportation engine (server + client fallback)
- ❌ No hub/warehouse infrastructure
- ❌ Client-only multi-leg routing

**Strategy:** 
1. **Unify** the transportation engine (eliminate client fallback for routing)
2. **Add** hub/warehouse collections as new Firestore entities
3. **Enforce** master shipment identity across all legs
4. **Implement** server-authoritative multi-leg routing
5. **Add** hub operations (arrival, inspection, storage, departure)
6. **Preserve** all existing functionality — backward compatibility mandatory

---

## REPAIR 1: SERVER-AUTHORITATIVE UNIFIED TRANSPORTATION ENGINE

### Current State
- **Server path:** `functions/routing.js` → `deliveryRouteBooking` callable → `routing-core.js` → `routeBookingFromOrder` → `delivery_offers`
- **Client fallback:** `assets/js/app/43-delivery-choice.js` → `skhHandleOrderDelivery` → direct `ride_requests` write + `skhDispatchRideToCarriers`
- **Gap:** Client fallback bypasses `accountProblem`/`dropInactiveAccounts` gates; no destination validation via `DEST.firstValid()`

### Required Modifications

| File | Changes |
|------|---------|
| `functions/routing.js` | Add `deliveryRouteOrder` callable that wraps `routeBookingFromOrder` with full validation; deprecate client fallback |
| `functions/routing-core.js` | Export `validateDeliveryRequest` function for client pre-check; ensure `requireDestination` called before any ride creation |
| `assets/js/app/43-delivery-choice.js` | Replace `skhHandleOrderDelivery` fallback with call to `deliveryRouteOrder` callable; remove direct `ride_requests` write |
| `assets/js/app/27-route-dispatch.js` | Keep for independent transport (marketplace) only; not for order-based delivery |

### Firestore Schema Implications
- No new collections
- `ride_requests` gains `routingValidated: true` field when created via server path

### Security Rules
- `ride_requests` create: require `routingValidated == true` OR `status == 'searching'` (for marketplace)
- `delivery_offers` create: server-only (already enforced)

### Cloud Function Responsibilities
- `deliveryRouteOrder`: Single entry point for all order-based transport routing
- Validates destination via `DEST.firstValid()`
- Runs `dropInactiveAccounts` before creating offers
- Returns `{ rideId, offers: n, matched: boolean }`

### Transaction/Idempotency
- `routeBookingFromOrder` already uses batch writes — extend to include `routingValidated`
- Idempotent on `orderId` (already implemented)

### Dependencies
- None (foundational repair)

### Backward Compatibility
- Marketplace `ride_requests` (independent transport) unchanged — still use `27-route-dispatch.js`
- Existing orders with `rideRequestId` unaffected

### Risks
- Client fallback removal requires Cloud Functions deployed and available
- Migration: orders in-flight during deployment may hit fallback → handle gracefully

---

## REPAIR 2: REAL FIRESTORE HUB AND WAREHOUSE COLLECTIONS

### Current State
- `chooseHubPath()` in `23-smart-cart.js` returns hardcoded `['Seller Warehouse', 'Dar Hub', 'Buyer Hub']`
- No `hubs` or `warehouses` collections exist
- Carrier objects have static `branches: 'Main branch'`, `warehouses: 'Available on request'`

### Required Modifications

#### New Firestore Collections

**Collection: `hubs`**
```javascript
{
  hubId: "HUB_DAR_001",
  name: "Dar es Salaam Hub",
  type: "sorting", // sorting | cross_dock | warehouse | terminal
  location: { lat: -6.7924, lon: 39.2083, address: "Ubungo, Dar es Salaam" },
  region: "Dar es Salaam",
  capacity: { maxConcurrentShipments: 500, storageM3: 2000, coldChainM3: 100 },
  operatingHours: { open: "06:00", close: "22:00", timezone: "Africa/Dar_es_Salaam" },
  services: ["sorting", "cross_dock", "storage", "cold_chain", "inspection"],
  connectedHubs: ["HUB_MORO_001", "HUB_DODOMA_001", "HUB_MWANZA_001"],
  staff: { managerUid: "uid_123", operators: ["uid_456", "uid_789"] },
  equipment: ["forklifts: 3", "pallet_jacks: 10", "scanners: 5"],
  status: "active", // active | maintenance | closed
  createdAt: "2026-12-04T10:00:00Z",
  updatedAt: "2026-12-04T10:00:00Z"
}
```

**Collection: `warehouses`**
```javascript
{
  warehouseId: "WH_SELLER_001",
  name: "SokoHai Seller Warehouse",
  type: "seller", // seller | hub | fulfillment | cold_storage
  hubId: "HUB_DAR_001", // parent hub
  ownerUid: "seller_uid_123", // for seller warehouses
  location: { lat: -6.8123, lon: 39.2541, address: "Kariakoo, Dar es Salaam" },
  capacity: { storageM3: 500, pallets: 100, coldChainM3: 50 },
  services: ["storage", "packing", "labeling", "quality_check"],
  operatingHours: { open: "08:00", close: "18:00", timezone: "Africa/Dar_es_Salaam" },
  status: "active",
  createdAt: "2026-12-04T10:00:00Z",
  updatedAt: "2026-12-04T10:00:00Z"
}
```

**Collection: `hub_routes`** (hub-to-hub connectivity)
```javascript
{
  routeId: "HUB_DAR_001_HUB_MORO_001",
  fromHubId: "HUB_DAR_001",
  toHubId: "HUB_MORO_001",
  distanceKm: 195,
  estimatedDurationHours: 4,
  supportedVehicleTypes: ["Truck", "Container", "Refrigerated Truck"],
  maxWeightKg: 24000,
  tollCost: 15000,
  roadCondition: "good", // good | fair | poor
  status: "active",
  createdAt: "2026-12-04T10:00:00Z"
}
```

#### Code Changes

| File | Changes |
|------|---------|
| `functions/routing-core.js` | Add `resolveHubPath(origin, destination, cargoProfile)` — computes optimal hub path using `hub_routes` graph |
| `functions/routing-logic.js` | Add hub-aware scoring in `rankCandidates` — prefer carriers serving required hubs |
| `assets/js/app/23-smart-cart.js` | Replace `chooseHubPath()` with call to `resolveHubPath` callable |
| `assets/js/app/00-bootstrap.js` | Remove hardcoded hub references from `lgxVehicleOptions` |
| `firestore.indexes.json` | Add composite indexes for `hub_routes` queries |

### Security Rules
```javascript
match /hubs/{hubId} {
  allow read: if true;
  allow write: if isAdmin();
}
match /warehouses/{warehouseId} {
  allow read: if true;
  allow write: if isAdmin() || (resource.data.ownerUid == request.auth.uid);
}
match /hub_routes/{routeId} {
  allow read: if true;
  allow write: if isAdmin();
}
```

### Cloud Function Responsibilities
- `resolveHubPath(origin, destination, cargoProfile)`: Dijkstra/A* on `hub_routes` graph considering cargo constraints (cold chain, weight, dimensions)
- `createHub` / `updateHub` / `createWarehouse` / `updateWarehouse` (admin only)
- `validateHubRoute` for carrier assignment

### Transaction/Idempotency
- Hub/warehouse creation: single-document writes (admin only)
- Route resolution: read-only, idempotent

### Dependencies
- Repair 1 (unified engine) — hub path resolution called from routing

### Backward Compatibility
- Existing shipments without hub references continue working
- `chooseHubPath` deprecated but kept for backward compat with fallback

### Risks
- Graph algorithm complexity — start with simple Dijkstra, optimize later
- Data quality: hub locations, capacities must be accurate
- Migration: existing multi-leg shipments need hub assignment

---

## REPAIR 3: ENFORCED MASTER SHIPMENT IDENTITY ACROSS ALL TRANSPORT LEGS

### Current State
- `masterShipmentToken` generated in `buildMultiStages` (client-only)
- Stored in `sokopay_core_transactions`, `shipments`, `sokopay_tokens` (delivery_permission)
- **Not referenced** in `ride_requests` custody chain
- No server validation

### Required Modifications

#### Schema Changes

**`ride_requests` — add fields:**
```javascript
masterShipmentToken: "SH_A1B2C3D4",        // Required for multi-leg
shipmentLegNumber: 1,                      // 1, 2, 3...
shipmentTotalLegs: 3,                      // Total legs in this shipment
legSequence: ["HUB_DAR_001", "HUB_MORO_001", "HUB_DODOMA_001"], // Hub path
previousLegRideId: null,                   // Ride ID of previous leg
nextLegRideId: null,                       // Ride ID of next leg (when assigned)
```

**`shipments` — add enforcement:**
```javascript
masterShipmentToken: "SH_A1B2C3D4",
enforced: true,                            // Server validates all legs reference this
legStatuses: {                             // Per-leg status tracking
  "1": { rideId: "ride_123", status: "completed", hubArrival: "...", hubDeparture: "..." },
  "2": { rideId: "ride_124", status: "in_transit", hubArrival: "...", hubDeparture: null },
  "3": { rideId: null, status: "pending", hubArrival: null, hubDeparture: null }
}
```

**`delivery_tokens` — add master token reference:**
```javascript
masterShipmentToken: "SH_A1B2C3D4",
legNumber: 2,
```

#### Code Changes

| File | Changes |
|------|---------|
| `functions/index.js` | `deliveryConfirmCustody`: validate `masterShipmentToken` on handover; update `shipments.legStatuses` |
| `functions/index.js` | `deliveryComplete`: require `masterShipmentToken` for multi-leg; only release escrow on FINAL leg |
| `functions/routing-core.js` | `ensureRideForOrder`: propagate `masterShipmentToken` to new `ride_requests` for each leg |
| `assets/js/app/33-custody.js` | `skhCustodyReadToken`: include `masterShipmentToken` in token data |
| `assets/js/app/52-transport-inbox.js` | Display master shipment token and leg progress |

### Security Rules
```javascript
match /ride_requests/{rideId} {
  allow update: if ...
    && (unchanged(['masterShipmentToken']) || request.auth.token.admin == true);
    // Only server can set masterShipmentToken
}
match /shipments/{shipmentId} {
  allow update: if ...
    && request.resource.data.masterShipmentToken == resource.data.masterShipmentToken;
    // Cannot change master token
}
```

### Cloud Function Responsibilities
- `generateMasterShipmentToken()`: Called at shipment creation (server-only)
- `validateMasterShipmentToken(token, legNumber)`: Verify token exists and leg matches
- `getShipmentLegStatus(masterShipmentToken)`: Return all legs' status

### Transaction/Idempotency
- Master token generated once at shipment creation (atomic with first leg)
- Each leg creation references same token — validated in transaction

### Dependencies
- Repair 2 (hub collections) — legs reference hub IDs
- Repair 1 (unified engine) — leg creation via server routing

### Backward Compatibility
- Single-leg shipments: `masterShipmentToken` optional, `shipmentLegNumber: 1`, `shipmentTotalLegs: 1`
- Existing shipments without master token: treated as single-leg

### Risks
- Schema migration for existing `ride_requests` and `shipments`
- Token collision risk — use cryptographically secure generation (256-bit)

---

## REPAIR 4: SERVER-AUTHORITATIVE MULTI-LEG ROUTING

### Current State
- `buildMultiStages` in `23-smart-cart.js` (client-only)
- `chooseHubPath` returns hardcoded array
- No server validation of stage progression
- `deliveryComplete` only handles single-leg final delivery

### Required Modifications

#### New Cloud Functions

**`createMultiLegShipment(orderId, hubPath, cargoProfile)`**
```javascript
// 1. Validate order exists and is paid
// 2. Generate masterShipmentToken
// 3. For each leg in hubPath:
//    - Create ride_request with legNumber, totalLegs, masterShipmentToken
//    - Link legs: previousLegRideId, nextLegRideId
//    - Create delivery_offers for each leg (parallel or sequential)
// 4. Create shipment document with legStatuses
// 5. Return { masterShipmentToken, legs: [{ legNumber, rideId, fromHub, toHub }] }
```

**`advanceShipmentLeg(masterShipmentToken, completedLegNumber, nextTransporterId)`**
```javascript
// 1. Verify completed leg status = 'completed'
// 2. Verify next leg exists and is 'pending'
// 3. Assign next transporter to next leg's ride_request
// 4. Generate handover token (TR) for current → next
// 5. Update shipment.legStatuses
// 6. Return { nextLegRideId, handoverToken }
```

#### Code Changes

| File | Changes |
|------|---------|
| `functions/routing-core.js` | Add `createMultiLegShipment` and `advanceShipmentLeg` |
| `functions/index.js` | `deliveryConfirmCustody` (handover role): call `advanceShipmentLeg` on successful intermediate pickup |
| `functions/index.js` | `deliveryComplete`: only release escrow if `legNumber == totalLegs` AND all previous legs completed |
| `assets/js/app/23-smart-cart.js` | Remove `buildMultiStages`; call `createMultiLegShipment` callable |
| `assets/js/app/33-custody.js` | `skhCustodyInitiateHandover`: for multi-leg, token includes `masterShipmentToken` and `legNumber` |

### Security Rules
- `ride_requests` for multi-leg: `masterShipmentToken` required, `shipmentLegNumber` > 0
- `deliveryComplete` allow: only if `request.resource.data.shipmentLegNumber == request.resource.data.shipmentTotalLegs`

### Transaction/Idempotency
- `createMultiLegShipment`: Single transaction creating all leg `ride_requests` + `shipment` doc
- `advanceShipmentLeg`: Transaction updating completed leg + next leg assignment + handover token

### Dependencies
- Repair 1 (unified engine) — leg creation via `routeBookingFromOrder`
- Repair 2 (hub collections) — hub path validation
- Repair 3 (master token) — token enforcement

### Backward Compatibility
- Single-leg shipments bypass multi-leg logic entirely
- Existing `deliveryComplete` works for single-leg

### Risks
- Complex transaction spanning multiple documents
- Partial failure handling: if leg 2 assignment fails, leg 1 must be rollback-able
- Concurrency: two hubs trying to advance same shipment

---

## REPAIR 5: INTERMEDIATE HUB ARRIVAL, INSPECTION, STORAGE AND DEPARTURE

### Current State
- Intermediate handover: `awaiting_handover` → `in_transit` (no hub receipt state)
- `delivery_handovers` has `handoverLocation` but no hub entity
- No dwell time tracking, no inspection, no storage

### Required Modifications

#### New Status Values for `ride_requests`
```javascript
// Between 'awaiting_handover' and 'in_transit':
'hub_arrived',        // Shipment physically arrived at hub
'hub_inspected',      // Quality/condition inspection completed
'hub_stored',         // Placed in storage (if dwell > threshold)
'hub_dispatched',     // Left hub for next leg
```

#### New Collection: `hub_operations`
```javascript
{
  operationId: "HOP_HUB_DAR_001_LEG2_20261204_001",
  hubId: "HUB_DAR_001",
  shipmentId: "SHIP_A1B2C3D4",
  masterShipmentToken: "SH_A1B2C3D4",
  legNumber: 2,
  rideId: "ride_124",
  arrivedAt: "2026-12-04T10:30:00Z",
  inspectedAt: "2026-12-04T10:45:00Z",
  storedAt: "2026-12-04T11:00:00Z",
  dispatchedAt: "2026-12-04T14:00:00Z",
  dwellDurationMinutes: 210,
  inspectionResult: "pass", // pass | fail | conditional
  inspectionNotes: "Seal intact, packaging good",
  storageLocation: "Aisle B, Rack 3, Level 2",
  handledBy: ["uid_operator_1", "uid_operator_2"],
  temperatureLog: [ { at: "...", celsius: 4.2 }, ... ], // for cold chain
  createdAt: "2026-12-04T10:30:00Z",
  updatedAt: "2026-12-04T14:00:00Z"
}
```

#### Code Changes

| File | Changes |
|------|---------|
| `functions/index.js` | New callable `confirmHubArrival(masterShipmentToken, legNumber, rideId, inspectionData)` |
| `functions/index.js` | New callable `confirmHubDeparture(masterShipmentToken, legNumber, rideId)` |
| `functions/index.js` | `deliveryConfirmCustody` (handover role): on intermediate pickup, set status `hub_arrived` not `in_transit` |
| `assets/js/app/33-custody.js` | Add `skhCustodyConfirmHubArrival`, `skhCustodyConfirmHubDeparture` |
| `assets/js/app/20-logistics.js` | Hub operator dashboard: show pending arrivals, inspections, dispatches |

### Security Rules
- `hub_operations` read: hub staff + shipment parties + admin
- `hub_operations` create: hub staff + admin
- `ride_requests` status `hub_arrived`/`hub_inspected`/`hub_stored`/`hub_dispatched`: server-only

### Cloud Function Responsibilities
- `confirmHubArrival`: Validates hubId matches leg's destination hub; creates `hub_operations` record; updates ride status
- `confirmHubDeparture`: Validates inspection passed; updates ride status to `in_transit`; generates next-leg handover token

### Transaction/Idempotency
- Arrival confirmation: idempotent on `rideId` + `hubId`
- Departure confirmation: requires prior arrival + inspection pass

### Dependencies
- Repair 2 (hub collections) — `hubId` validation
- Repair 3 (master token) — shipment identification
- Repair 4 (multi-leg routing) — leg progression

### Backward Compatibility
- Single-leg and legacy multi-leg: hub operations optional
- Existing handovers without hub operations continue working

### Risks
- Dwell time tracking requires accurate timestamps
- Cold chain temperature logging adds complexity
- Hub capacity management (concurrent shipments) not yet addressed

---

## REPAIR 6: CARRIER AND VEHICLE HANDOVER WITH COMPLETE CUSTODY EVIDENCE

### Current State
- Handover uses TR token, `delivery_handovers` record
- `custodyLegs` array tracks from/to
- **Gap:** No vehicle identity transfer, no seal verification, no photographic evidence

### Required Modifications

#### Enhanced `delivery_handovers` Schema
```javascript
{
  // ... existing fields ...
  vehicleHandover: {
    fromVehicle: { reg: "T 123 ABC", type: "Truck", capacityKg: 8000 },
    toVehicle: { reg: "T 456 DEF", type: "Truck", capacityKg: 8000 },
    sealVerification: {
      sealNumber: "SL_789456",
      verified: true,
      verifiedBy: "uid_operator_1",
      verifiedAt: "2026-12-04T10:45:00Z",
      photos: ["gs://bucket/seal_1.jpg", "gs://bucket/seal_2.jpg"]
    },
    conditionPhotos: {
      exterior: ["gs://bucket/ext_1.jpg"],
      interior: ["gs://bucket/int_1.jpg"],
      cargo: ["gs://bucket/cargo_1.jpg"]
    },
    fuelLevelPercent: 65,
    odometerReading: 125430
  },
  driverHandover: {
    fromDriver: { uid: "uid_driver_1", name: "John", license: "DL_123", phone: "+255..." },
    toDriver: { uid: "uid_driver_2", name: "Jane", license: "DL_456", phone: "+255..." },
    handoverLocation: "HUB_DAR_001",
    handoverGPS: { lat: -6.7924, lon: 39.2083 },
    signedByFrom: true,
    signedByTo: true,
    signedAt: "2026-12-04T10:45:00Z"
  }
}
```

#### Code Changes

| File | Changes |
|------|---------|
| `functions/index.js` | `deliveryConfirmCustody` (handover role): accept optional `vehicleHandover`, `driverHandover`, `photos`; store in `delivery_handovers` |
| `functions/index.js` | New callable `uploadHandoverEvidence(handoverId, evidenceType, file)` — stores to Firebase Storage, returns signed URL |
| `assets/js/app/33-custody.js` | `skhCustodyConfirmIntermediatePickup`: add camera capture for seal/condition photos |
| `assets/js/app/20-logistics.js` | Driver handover UI: capture photos, scan seal QR, sign digitally |

### Security Rules
- Firebase Storage: handover evidence — read by handover parties + admin; write by handover participants
- `delivery_handovers` update: `vehicleHandover`, `driverHandover`, `photos` fields server-set or participant-set with validation

### Transaction/Idempotency
- Evidence upload: separate from handover confirmation (async)
- Handover confirmation: transactional with token verification

### Dependencies
- Repair 5 (hub operations) — handover occurs at hub
- Repair 3 (master token) — evidence linked to shipment

### Backward Compatibility
- All new fields optional; existing handovers without evidence still valid
- Photos stored in Firebase Storage (existing infrastructure)

### Risks
- Photo upload requires Storage bucket and bandwidth
- Seal verification process needs standardization
- Digital signatures need legal validity review

---

## REPAIR 7: HUB DWELL-TIME TRACKING AND DELAY ALERTS

### Current State
- No dwell time tracking
- `hub_operations` (Repair 5) will have `dwellDurationMinutes`
- No alerts or SLA monitoring

### Required Modifications

#### SLA Configuration (new document: `config/hub_sla`)
```javascript
{
  maxDwellMinutes: {
    standard: 240,      // 4 hours
    cold_chain: 60,     // 1 hour
    express: 120,       // 2 hours
    livestock: 180      // 3 hours
  },
  alertThresholds: {
    warning: 0.75,      // 75% of max dwell
    critical: 0.95,     // 95% of max dwell
    breach: 1.0         // 100% = SLA breach
  },
  notificationChannels: ["push", "email", "sms"],
  escalationMatrix: [
    { afterMinutes: 60, notify: ["hub_manager"] },
    { afterMinutes: 120, notify: ["regional_manager"] },
    { afterMinutes: 240, notify: ["operations_director"] }
  ]
}
```

#### Enhanced `hub_operations` Fields
```javascript
slaCategory: "cold_chain",              // standard | cold_chain | express | livestock
maxAllowedDwellMinutes: 60,
warningThresholdMinutes: 45,
criticalThresholdMinutes: 57,
breachThresholdMinutes: 60,
alertsSent: {
  warning: false,
  critical: false,
  breach: false
},
lastAlertAt: null
```

#### Code Changes

| File | Changes |
|------|---------|
| `functions/index.js` | Scheduled Cloud Function `checkHubDwellSLA` (runs every 15 min) — queries active `hub_operations`, compares `dwellDurationMinutes` to thresholds, sends alerts |
| `functions/index.js` | `confirmHubArrival`: sets `slaCategory`, `maxAllowedDwellMinutes` based on cargo profile |
| `assets/js/app/20-logistics.js` | Hub dashboard: show dwell time, SLA status, color-coded (green/yellow/red) |
| `assets/js/app/18-cockpit.js` | Operations view: fleet-wide dwell SLA compliance |

### Security Rules
- `config/hub_sla` read: admin + hub staff; write: admin only
- Alert notifications: written to `notifications` collection (existing rules apply)

### Cloud Function Responsibilities
- `checkHubDwellSLA`: Queries `hub_operations` where `dispatchedAt == null` AND `status != 'completed'`, calculates dwell, triggers alerts
- Alert delivery: writes to `notifications` collection with `event: 'hub.dwell_warning'`, `'hub.dwell_critical'`, `'hub.dwell_breach'`

### Transaction/Idempotency
- Scheduled function: idempotent (reads state, writes alerts if not already sent)
- Alert deduplication: `alertsSent` flags in `hub_operations`

### Dependencies
- Repair 5 (hub operations) — requires `hub_operations` records
- Repair 2 (hub collections) — hub configuration

### Backward Compatibility
- SLA tracking additive — no breaking changes
- Existing hubs without SLA config use defaults

### Risks
- Alert fatigue if thresholds not tuned
- Timezone handling for hubs across regions
- Integration with existing notification system

---

## REPAIR 8: ACCOUNT-STATUS AND PERMISSION GATES ON ALL CARRIER-ROUTING FALLBACKS

### Current State
- Server routing: `dropInactiveAccounts` + `accountProblem` gates in `routing-core.js`
- Client fallback (`skhHandleOrderDelivery` in `43-delivery-choice.js`): **no gates** — directly writes `ride_requests` and calls `skhDispatchRideToCarriers`
- Marketplace (`27-route-dispatch.js`): `skhRouteMatcherScoreDriver` has gates but `skhDispatchRideToCarriers` doesn't re-verify

### Required Modifications

#### Unified Gate Function (Shared)
**`functions/shared/carrier-eligibility-core.js`** (new — mirrors `delivery-destination-core.js`)
```javascript
// Exports: checkCarrierEligibility(carrierData, requirements) → { ok, reason }
// Used by: server routing, client fallback, marketplace dispatch
// Checks: accountStatus, suspended, banned, agentStatus, vehicleType, capacityKg, supportedServices, online
```

#### Code Changes

| File | Changes |
|------|---------|
| `functions/shared/carrier-eligibility-core.js` | **NEW** — single source of truth for carrier eligibility (ported from `routing-logic.js` `eligibility` function) |
| `functions/routing-core.js` | Import and use `checkCarrierEligibility` in `collectCandidates` and `routeBookingFromOrder` |
| `functions/routing.js` | `deliveryRouteOrder` callable: validate carrier eligibility before creating offers |
| `assets/js/app/43-delivery-choice.js` | `skhHandleOrderDelivery`: before writing `ride_requests`, call `checkCarrierEligibility` via callable or client-side mirror |
| `assets/js/app/27-route-dispatch.js` | `skhDispatchRideToCarriers`: filter drivers via `checkCarrierEligibility` before sending notifications |
| `assets/js/app/20-logistics.js` | `verifySellerDispatchToken`: validate driver account status before allowing handover confirmation |

### Security Rules
- No direct rule changes — eligibility enforced at application layer
- `ride_requests` create: add validation that assigned driver passes eligibility (server-set `driverEligibilityVerified: true`)

### Cloud Function Responsibilities
- `verifyCarrierEligibility(driverId, requirements)`: Callable for client fallback to verify before assignment
- Returns `{ eligible: boolean, reason: string, carrierProfile: {...} }`

### Transaction/Idempotency
- Eligibility check: read-only, idempotent
- Assignment: transactional with eligibility verification

### Dependencies
- Repair 1 (unified engine) — client fallback eliminated or gated
- `functions/shared/delivery-destination-core.js` pattern for shared module

### Backward Compatibility
- Existing assigned drivers: eligibility verified at assignment time
- Marketplace drivers: re-verified on each dispatch

### Risks
- Client-side mirror of eligibility logic must stay in sync with server
- Network latency for client fallback eligibility callable
- False positives if account status changes between check and assignment

---

## REPAIR 9: FINAL RECIPIENT CONFIRMATION AND PROOF OF DELIVERY

### Current State
- `deliveryComplete` callable: driver provides Token C (DL) OR receiver confirms without token
- `delivery_events` logs `DELIVERY_COMPLETED`
- **Gap:** No structured PoD evidence (photos, signature, GPS), no recipient identity verification

### Required Modifications

#### Enhanced `deliveryComplete` Parameters
```javascript
{
  rideId: "ride_123",
  transferCode: "DL_A1B2C3D4",           // Required if caller = driver
  recipientConfirmation: {               // Required if caller = receiver
    recipientName: "Jane Doe",
    recipientPhone: "+255712345678",
    recipientIdType: "national_id",      // national_id | passport | driving_license | voter_card
    recipientIdNumber: "1990123456789",
    signature: "gs://bucket/sig_123.png", // Base64 or Storage URL
    photo: "gs://bucket/pod_123.jpg",     // Recipient with cargo
    gps: { lat: -6.1234, lon: 35.5678 },
    verifiedBy: "biometric" | "otp" | "manual"
  },
  deliveryEvidence: {
    photos: ["gs://bucket/del_1.jpg", "gs://bucket/del_2.jpg"],
    sealIntact: true,
    condition: "good",                   // good | packaging_damaged | parcel_damaged | seal_broken
    notes: "Delivered to reception desk"
  }
}
```

#### Enhanced `delivery_events` for PoD
```javascript
{
  event: "DELIVERY_COMPLETED",
  actorId: "uid_driver_123",
  actorRole: "transporter",
  legId: "leg_3",
  handoverId: null,
  timestamp: "2026-12-04T15:30:00Z",
  location: "Buyer Warehouse, Dodoma",
  parcelCondition: "good",
  parcelConditionNote: "Delivered to reception desk",
  proofOfDelivery: {
    method: "token_c",                    // token_c | recipient_confirmation
    recipientName: "Jane Doe",
    recipientIdType: "national_id",
    signatureUrl: "gs://bucket/sig_123.png",
    photoUrl: "gs://bucket/pod_123.jpg",
    gps: { lat: -6.1234, lon: 35.5678 },
    verifiedBy: "otp"
  }
}
```

#### Code Changes

| File | Changes |
|------|---------|
| `functions/index.js` | `deliveryComplete`: accept `recipientConfirmation` + `deliveryEvidence`; validate based on caller role; store in `delivery_events.proofOfDelivery` |
| `functions/index.js` | New callable `verifyRecipientIdentity(rideId, recipientData)` — OTP to recipient phone, biometric fallback |
| `assets/js/app/33-custody.js` | `skhCustodyCompleteDelivery`: add recipient confirmation flow with camera, signature capture, OTP |
| `assets/js/app/52-transport-inbox.js` | Recipient PoD UI: sign, photo, OTP verification |
| `firestore.rules` | `delivery_events` create: allow `proofOfDelivery` fields; validate structure |

### Security Rules
- Firebase Storage: PoD evidence — read by shipment parties + admin; write by delivery participants
- `delivery_events` `proofOfDelivery` fields: server-validated structure

### Transaction/Idempotency
- `deliveryComplete`: idempotent on `rideId` (already implemented)
- Recipient verification: separate OTP flow, idempotent on `rideId` + `recipientPhone`

### Dependencies
- Repair 3 (master token) — PoD linked to shipment
- Firebase Storage for evidence (existing)

### Backward Compatibility
- Driver-only completion with Token C still works (legacy)
- New fields optional for backward compat

### Risks
- Recipient identity verification adds friction
- OTP delivery depends on SMS/email infrastructure
- Legal validity of digital signatures varies by jurisdiction

---

## REPAIR 10: SOKOPAY SETTLEMENT ONLY AFTER VALID FINAL DELIVERY AND DISPUTE CHECKS

### Current State
- `deliveryComplete` → `releaseOrderEscrow(trigger: 'delivery_complete', carrier: {...})`
- Smart-split: seller + carrier (`agreedFare`) + agent (60% platform fee) + platform
- **Gap:** No check for open disputes before release; no verification that ALL legs completed for multi-leg; carrier eligibility validated but not re-checked at settlement

### Required Modifications

#### Enhanced `releaseOrderEscrow` Pre-conditions
```javascript
// Before releasing escrow for orderId:
1. Verify order.status in ['held', 'shipped', 'delivered'] (not 'disputed')
2. Verify NO open disputes: !await hasOpenDispute('order', orderId)
3. IF multi-leg shipment (order.masterShipmentToken):
   - Verify ALL legs completed: shipment.legStatuses[leg].status == 'completed' for all legs
   - Verify NO leg has open dispute
4. Re-validate carrier eligibility at settlement time:
   - carrierRideEligible(finalLegRide, order) // not just at assignment
5. Verify final PoD exists with valid proofOfDelivery
```

#### Dispute Integration
```javascript
// New: dispute blocks escrow release
async function hasOpenDispute(kind, targetId) {
  const disputes = await db.collection('disputes')
    .where('targetKind', '==', kind)
    .where('targetId', '==', targetId)
    .where('status', 'in', ['open', 'under_review', 'evidence_submitted'])
    .limit(1).get();
  return !disputes.empty;
}

// deliveryDispute callable: sets order.status = 'disputed' (already blocks auto-release)
```

#### Code Changes

| File | Changes |
|------|---------|
| `functions/index.js` | `releaseOrderEscrow`: add multi-leg completion check, dispute check, carrier re-validation, PoD verification |
| `functions/index.js` | `deliveryComplete`: for multi-leg, only call `releaseOrderEscrow` if `legNumber == totalLegs` AND all previous legs completed |
| `functions/index.js` | Add `verifySettlementPreconditions(orderId)` — returns `{ ok: boolean, blockers: string[] }` |
| `assets/js/app/21-sokopay.js` | Show settlement status: "Pending final delivery", "Blocked: dispute open", "Blocked: leg 2 incomplete" |

### Security Rules
- `orders` update `status: 'disputed'`: buyer/seller only (already enforced)
- `disputes` collection: read by parties + admin; create by parties (already enforced)
- Escrow release markers (`wallet_ledger/order_*_released`): server-only (already enforced)

### Transaction/Idempotency
- `releaseOrderEscrow`: already uses transaction with `order_*_released` marker
- Multi-leg check: read `shipments` document in same transaction

### Dependencies
- Repair 3 (master token) — identifies multi-leg shipments
- Repair 9 (PoD) — requires valid proof of delivery
- Repair 8 (carrier gates) — carrier re-validation at settlement

### Backward Compatibility
- Single-leg shipments: existing logic unchanged (dispute check already present)
- Orders without `masterShipmentToken`: treated as single-leg

### Risks
- Settlement delay if dispute opened after delivery but before release
- Multi-leg: partial settlement not supported (all-or-nothing)
- Carrier re-validation may fail if account status changed since assignment

---

## DEPENDENCY ORDER AND RECOMMENDED IMPLEMENTATION PHASES

### Phase 1: Foundation (Weeks 1-2)
| Repair | Dependencies | Parallelizable |
|--------|--------------|----------------|
| **1. Unified Transportation Engine** | None | No (blocks 4, 8) |
| **2. Hub/Warehouse Collections** | None | Yes (with 1) |
| **8. Carrier Account-Status Gates** | Shared module pattern | Yes (with 1) |

**Deliverables:** Single routing entry point; hub/warehouse CRUD; shared eligibility module; all carrier assignments gated.

### Phase 2: Core Multi-Leg Infrastructure (Weeks 3-4)
| Repair | Dependencies | Parallelizable |
|--------|--------------|----------------|
| **3. Master Shipment Identity** | 1, 2 | No (blocks 4, 5, 9, 10) |
| **4. Server Multi-Leg Routing** | 1, 2, 3 | No (blocks 5, 6, 7) |

**Deliverables:** Master token enforced; multi-leg shipment creation; leg progression via server.

### Phase 3: Hub Operations (Weeks 5-6)
| Repair | Dependencies | Parallelizable |
|--------|--------------|----------------|
| **5. Hub Arrival/Inspection/Storage/Departure** | 2, 3, 4 | No (blocks 6, 7) |
| **6. Carrier/Vehicle Handover Evidence** | 3, 4, 5 | Yes (with 5) |
| **7. Hub Dwell-Time Tracking/Alerts** | 2, 5 | Yes (with 5) |

**Deliverables:** Full hub operation lifecycle; handover with photographic evidence; SLA monitoring.

### Phase 4: Final Delivery & Settlement (Weeks 7-8)
| Repair | Dependencies | Parallelizable |
|--------|--------------|----------------|
| **9. Final Recipient Confirmation & PoD** | 3, 4, 5 | No (blocks 10) |
| **10. Settlement After Valid Delivery & Dispute Checks** | 3, 4, 5, 9 | No |

**Deliverables:** Structured PoD with recipient verification; settlement blocked by disputes/incomplete legs.

---

## EXACT FILES AND BACKEND COMPONENTS THAT WOULD CHANGE

### New Files
| Path | Purpose |
|------|---------|
| `functions/shared/carrier-eligibility-core.js` | Shared carrier eligibility (Repair 8) |
| `functions/shared/hub-routing-core.js` | Hub path resolution (Repair 2) |
| `config/hub_sla.json` | Hub SLA configuration (Repair 7) |

### Modified Files — Cloud Functions
| File | Repairs |
|------|---------|
| `functions/routing.js` | 1, 4, 8 |
| `functions/routing-core.js` | 1, 2, 3, 4, 8 |
| `functions/routing-logic.js` | 1, 2, 8 |
| `functions/index.js` | 3, 4, 5, 6, 7, 9, 10 |
| `functions/shared/delivery-destination-core.js` | 1 (reuse pattern) |

### Modified Files — Client (assets/js/app/)
| File | Repairs |
|------|---------|
| `assets/js/app/43-delivery-choice.js` | 1, 8 |
| `assets/js/app/27-route-dispatch.js` | 1, 8 |
| `assets/js/app/23-smart-cart.js` | 2, 3, 4 |
| `assets/js/app/33-custody.js` | 3, 4, 5, 6, 9 |
| `assets/js/app/20-logistics.js` | 1, 5, 6, 7, 8, 9 |
| `assets/js/app/52-transport-inbox.js` | 3, 5, 6, 9 |
| `assets/js/app/00-bootstrap.js` | 2, 4 |
| `assets/js/app/18-cockpit.js` | 7 |
| `assets/js/app/21-sokopay.js` | 10 |

### Firestore Collections (New)
| Collection | Repairs |
|------------|---------|
| `hubs` | 2, 4, 5, 7 |
| `warehouses` | 2, 5 |
| `hub_routes` | 2, 4 |
| `hub_operations` | 5, 6, 7 |
| `config/hub_sla` | 7 |

### Firestore Collections (Modified)
| Collection | Modified Fields | Repairs |
|------------|-----------------|---------|
| `ride_requests` | `masterShipmentToken`, `shipmentLegNumber`, `shipmentTotalLegs`, `legSequence`, `previousLegRideId`, `nextLegRideId`, `routingValidated`, `status` (new hub_* values) | 1, 3, 4, 5 |
| `shipments` | `enforced`, `legStatuses`, `masterShipmentToken` | 3, 4, 5, 10 |
| `delivery_tokens` | `masterShipmentToken`, `legNumber` | 3, 4 |
| `delivery_handovers` | `vehicleHandover`, `driverHandover`, `photos` | 6 |
| `delivery_events` | `proofOfDelivery` | 9 |
| `orders` | `masterShipmentToken` | 3, 10 |
| `disputes` | `targetKind`, `targetId` (for multi-leg) | 10 |

### Security Rules (Modified)
| File | Changes |
|------|---------|
| `firestore.rules` | New rules for `hubs`, `warehouses`, `hub_routes`, `hub_operations`, `config/hub_sla`; updated rules for `ride_requests`, `shipments`, `delivery_tokens`, `delivery_handovers`, `delivery_events`, `orders`, `disputes` |

### Firestore Indexes (New)
```json
// firestore.indexes.json additions
{
  "collectionGroup": "hub_routes",
  "queryScope": "COLLECTION",
  "fields": [
    { "fieldPath": "fromHubId", "order": "ASCENDING" },
    { "fieldPath": "toHubId", "order": "ASCENDING" },
    { "fieldPath": "status", "order": "ASCENDING" }
  ]
},
{
  "collectionGroup": "hub_operations",
  "queryScope": "COLLECTION",
  "fields": [
    { "fieldPath": "hubId", "order": "ASCENDING" },
    { "fieldPath": "dispatchedAt", "order": "ASCENDING" },
    { "fieldPath": "masterShipmentToken", "order": "ASCENDING" }
  ]
},
{
  "collectionGroup": "ride_requests",
  "queryScope": "COLLECTION",
  "fields": [
    { "fieldPath": "masterShipmentToken", "order": "ASCENDING" },
    { "fieldPath": "shipmentLegNumber", "order": "ASCENDING" },
    { "fieldPath": "status", "order": "ASCENDING" }
  ]
}
```

---

## RISKS, UNRESOLVED QUESTIONS AND REQUIRED APPROVALS

### High Risks
| Risk | Impact | Mitigation |
|------|--------|------------|
| **Transaction complexity** — multi-leg creation spans 3-10 documents | Partial failures, rollback complexity | Use BatchedWrites with careful ordering; compensating transactions for failures |
| **Client/server eligibility sync** — `carrier-eligibility-core.js` must stay identical | Security bypass if drifted | Automated test comparing client/server outputs; versioned shared module |
| **Hub data quality** — incorrect capacities/routes cause routing failures | Operational disruption | Admin UI with validation; dry-run mode for route resolution |
| **PoD friction** — recipient verification adds steps | Reduced completion rates | Progressive enhancement: Token C first, recipient confirmation optional |
| **Settlement delays** — disputes after delivery but before release | Cash flow impact | Clear dispute timeline; auto-release after dispute resolution |

### Unresolved Questions
| Question | Required Decision |
|----------|-------------------|
| **Partial multi-leg settlement?** — Release escrow per completed leg vs all-or-nothing | Business decision: recommend all-or-nothing for simplicity |
| **Hub ownership model?** — SokoHai-owned vs partner-operated | Affects `hubs` schema (ownerUid, operatorUids) |
| **Recipient identity standard?** — National ID vs passport vs biometric | Legal/compliance decision per jurisdiction |
| **Seal verification process?** — QR code vs barcode vs manual | Hardware/process decision |
| **Cold chain temperature responsibility?** — Carrier vs hub vs both | Contractual decision |

### Required Approvals
| Approval | From | For |
|----------|------|-----|
| **Firestore schema migration** | Platform/DevOps | New collections, modified fields, indexes |
| **Cloud Function deployment** | Platform/DevOps | 10+ new/modified callables, scheduled functions |
| **Firebase Storage bucket for PoD/handover evidence** | Platform/Security | Bucket rules, retention, access control |
| **SLA configuration** | Operations | `config/hub_sla` thresholds, escalation matrix |
| **Legal/compliance for digital signatures** | Legal | PoD signature validity |
| **Carrier contract updates** | Business | Handover evidence requirements, SLA penalties |
| **Data migration plan** | Platform | Existing `ride_requests`, `shipments` → new fields |

---

## BACKWARD COMPATIBILITY GUARANTEES

| Existing Feature | Compatibility Approach |
|------------------|------------------------|
| Single-leg order-based delivery | Unchanged — uses Repair 1 unified engine |
| Independent marketplace transport | Unchanged — uses `27-route-dispatch.js` |
| Existing `ride_requests` without master token | Treated as single-leg; `masterShipmentToken` optional |
| Existing `shipments` without `legStatuses` | Treated as single-leg; `enforced: false` |
| Driver handover with TR token only | Still works; evidence fields optional |
| Recipient confirmation without PoD evidence | Still works; `proofOfDelivery` optional |
| Orders with open disputes | Settlement blocked (existing behavior) |

---

## SUMMARY

This implementation plan provides a **complete, dependency-ordered roadmap** for evolving the SokoHai transportation system from single-leg parcel delivery to full multi-leg logistics with hub operations, enforced master shipment identity, and settlement guarantees.

**Total Estimated Effort:** 8 weeks (4 phases)  
**Core Principle:** Extend, don't replace — every repair builds on existing Firebase architecture  
**Safety:** All changes backward compatible; no breaking changes to existing flows  
**Authorization Required:** Schema migration, Function deployment, Storage bucket, Legal review

**Next Step:** Await explicit approval to begin Phase 1 implementation (Repairs 1, 2, 8).

---

**Plan Generated:** 2026-12-04  
**Scope:** Implementation planning only — no code modifications, no deployment, no hosted Firebase access