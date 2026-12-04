# SOKOHAI TEST RUNNER — SUITE INVENTORY
**Target:** `C:\Users\user\Desktop\real sokohai\real-sokohai-complete\run-tests-verified.ps1`
**Generated:** 2026-12-03
**Total Defined:** 25 suites

---

## SUITE INVENTORY TABLE

| # | Suite Name | Relative Path | Requires Emulator | Stage | File Exists | Readable | Size (bytes) | Last Verified |
|---|------------|---------------|-------------------|-------|-------------|----------|--------------|---------------|
| 1 | upload-signing | tools\test_upload_signing.mjs | Yes | Upload Security | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 2 | upload-fallback | tools\test_upload_fallback.mjs | No | Upload Security | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 3 | callables-g1 | tools\test_callables_g1_emulator.mjs | Yes | Callable Security | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 4 | callables-g1b | tools\test_callables_g1b_emulator.mjs | Yes | Callable Security | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 5 | verify-money-adversarial | tools\g1\verify_money_adversarial.mjs | Yes | Financial Security | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 6 | phase7-pesapal-stub | tools\g1\test_phase7_pesapal_stub.mjs | Yes | Payment Security | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 7 | firestore-rules-repair | tools\test_repair_rules.mjs | Yes | Firestore Rules | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 8 | firestore-rules-module1-money | tools\test_module1_money_rules_emulator.mjs | Yes | Firestore Rules | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 9 | firestore-rules-pickup | tools\test_pickup_rules_emulator.mjs | Yes | Firestore Rules | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 10 | firestore-rules-ride-privacy | tools\test_ride_privacy_rules.mjs | Yes | Firestore Rules | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 11 | firestore-rules-recycle-bin | tools\test_recycle_bin_rules_emulator.mjs | Yes | Firestore Rules | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 12 | firestore-rules-conversation | tools\test_conversation_rules.mjs | Yes | Firestore Rules | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 13 | firestore-rules-listing-trust | tools\test_listing_trust_rules.mjs | Yes | Firestore Rules | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 14 | firestore-rules-national | tools\test_national_rules_emulator.mjs | Yes | Firestore Rules | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 15 | firestore-rules-inventory | tools\test_inventory_rules.mjs | Yes | Firestore Rules | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 16 | firestore-rules-support-role | tools\test_support_role_rules_emulator.mjs | Yes | Firestore Rules | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 17 | firestore-rules-support-requests | tools\test_support_requests_rules_emulator.mjs | Yes | Firestore Rules | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 18 | firestore-rules-search-logs | tools\test_search_logs_rules_emulator.mjs | Yes | Firestore Rules | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 19 | firestore-rules-handover | tools\test_handover_rules_emulator.mjs | Yes | Firestore Rules | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 20 | firestore-rules-product-remove | tools\test_product_remove_rules_emulator.mjs | Yes | Firestore Rules | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 21 | firestore-rules-personal-recycle | tools\test_personal_recycle_rules_emulator.mjs | Yes | Firestore Rules | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 22 | firestore-rules-group-business | tools\test_group_business_rules.mjs | Yes | Firestore Rules | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 23 | firestore-rules-group-chat | tools\test_group_chat_rules.mjs | Yes | Firestore Rules | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 24 | firestore-rules-sokohuru-launch | tools\test_sokohuru_launch_rules_emulator.mjs | Yes | Firestore Rules | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |
| 25 | firestore-rules-transport-pricing | tools\test_transport_pricing_rules_emulator.mjs | Yes | Firestore Rules | ⏳ PENDING | ⏳ PENDING | — | ⏳ PENDING |

---

## SUMMARY BY STAGE

| Stage | Count | Requires Emulator | Files Verified |
|-------|-------|-------------------|----------------|
| Upload Security | 2 | 1 Yes, 1 No | 0 / 2 |
| Callable Security | 2 | 2 Yes | 0 / 2 |
| Financial Security | 1 | 1 Yes | 0 / 1 |
| Payment Security | 1 | 1 Yes | 0 / 1 |
| Firestore Rules | 19 | 19 Yes | 0 / 19 |
| **Total** | **25** | **24 Yes, 1 No** | **0 / 25** |

---

## VERIFICATION COMMANDS (Run on Windows)

```powershell
# Quick inventory check
$repo = "C:\Users\user\Desktop\real sokohai\real-sokohai-complete"
$suites = @(
    "tools\test_upload_signing.mjs",
    "tools\test_upload_fallback.mjs",
    "tools\test_callables_g1_emulator.mjs",
    "tools\test_callables_g1b_emulator.mjs",
    "tools\g1\verify_money_adversarial.mjs",
    "tools\g1\test_phase7_pesapal_stub.mjs",
    "tools\test_repair_rules.mjs",
    "tools\test_module1_money_rules_emulator.mjs",
    "tools\test_pickup_rules_emulator.mjs",
    "tools\test_ride_privacy_rules.mjs",
    "tools\test_recycle_bin_rules_emulator.mjs",
    "tools\test_conversation_rules.mjs",
    "tools\test_listing_trust_rules.mjs",
    "tools\test_national_rules_emulator.mjs",
    "tools\test_inventory_rules.mjs",
    "tools\test_support_role_rules_emulator.mjs",
    "tools\test_support_requests_rules_emulator.mjs",
    "tools\test_search_logs_rules_emulator.mjs",
    "tools\test_handover_rules_emulator.mjs",
    "tools\test_product_remove_rules_emulator.mjs",
    "tools\test_personal_recycle_rules_emulator.mjs",
    "tools\test_group_business_rules.mjs",
    "tools\test_group_chat_rules.mjs",
    "tools\test_sokohuru_launch_rules_emulator.mjs",
    "tools\test_transport_pricing_rules_emulator.mjs"
)

$results = foreach ($rel in $suites) {
    $full = Join-Path $repo $rel
    $exists = Test-Path -LiteralPath $full
    $readable = $false
    $size = 0
    if ($exists) {
        try {
            $content = Get-Content -LiteralPath $full -Raw -ErrorAction Stop
            $readable = $true
            $size = $content.Length
        } catch { }
    }
    [pscustomobject]@{
        Path = $rel
        Exists = $exists
        Readable = $readable
        Size = $size
    }
}
$results | Format-Table -AutoSize
$results | ConvertTo-Json | Out-File suite-inventory-verified.json
```

---

## EXPECTED FILES FROM REPOSITORY SCAN

Based on the repository glob pattern `tools/test_*.mjs` and `tools/g1/*.mjs`, the following files were detected in the repository:

```
tools/test_upload_signing.mjs
tools/test_upload_fallback.mjs
tools/test_callables_g1_emulator.mjs
tools/test_callables_g1b_emulator.mjs
tools/g1/verify_money_adversarial.mjs
tools/g1/test_phase7_pesapal_stub.mjs
tools/test_repair_rules.mjs
tools/test_module1_money_rules_emulator.mjs
tools/test_pickup_rules_emulator.mjs
tools/test_ride_privacy_rules.mjs
tools/test_recycle_bin_rules_emulator.mjs
tools/test_conversation_rules.mjs
tools/test_listing_trust_rules.mjs
tools/test_national_rules_emulator.mjs
tools/test_inventory_rules.mjs
tools/test_support_role_rules_emulator.mjs
tools/test_support_requests_rules_emulator.mjs
tools/test_search_logs_rules_emulator.mjs
tools/test_handover_rules_emulator.mjs
tools/test_product_remove_rules_emulator.mjs
tools/test_personal_recycle_rules_emulator.mjs
tools/test_group_business_rules.mjs
tools/test_group_chat_rules.mjs
tools/test_sokohuru_launch_rules_emulator.mjs
tools/test_transport_pricing_rules_emulator.mjs
```

**Note:** All 25 expected files appear to exist in the repository based on the glob results. Runtime verification on Windows will confirm readability and execution capability.

---

## SUITE EXECUTION REQUIREMENTS

| Suite | Dependencies | Env Vars Required | Expected Runtime |
|-------|--------------|-------------------|------------------|
| upload-signing | Cloudinary (test keys) | CLOUDINARY_* | ~30s |
| upload-fallback | None | None | ~10s |
| callables-g1 | PesaPal stub | PESAPAL_*, SUPER_ADMIN_EMAILS | ~30s |
| callables-g1b | None | None | ~20s |
| verify-money-adversarial | None | None | ~20s |
| phase7-pesapal-stub | PesaPal stub | PESAPAL_*, ADMIN_EMAILS | ~30s |
| All Firestore Rules (19) | Emulator running | None (uses emulator env) | ~15-60s each |

---

## STATUS LEGEND

- ✅ **VERIFIED** = File exists, readable, and executed successfully
- ⚠️ **PARTIAL** = File exists but readability or execution issue
- ❌ **MISSING** = File not found at expected path
- ⏳ **PENDING** = Not yet verified (requires Windows runtime)

---

**Next Step:** Run `RUN_WINDOWS_VERIFICATION.ps1` on Windows host to populate actual verification results.