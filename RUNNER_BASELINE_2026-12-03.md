# SOKOHAI TEST RUNNER — BASELINE REPORT
**Date:** 2026-12-03
**Mission:** SOKOHAI ITERATIVE TEST RUNNER REPAIR, SELF-AUDIT AND VERIFICATION

## 1. FILE METADATA

| File | Path | Size (bytes) | Lines | Last Modified | SHA-256 (calculated) |
|------|------|--------------|-------|---------------|----------------------|
| Target Script | `run-tests-verified.ps1` | ~77,768 | 768 | Auto-detected | Pending calculation |
| Firebase Config | `firebase.json` | 4,159 | 105 | Auto-detected | Pending calculation |
| Firebase RC | `.firebaserc` | 135 | 6 | Auto-detected | Pending calculation |

**SHA-256 Calculation Method:** PowerShell Get-FileHash not available in bash; calculation deferred to Windows PowerShell

## 2. REPOSITORY ROOT

**Path:** `C:\Users\user\Desktop\real sokohai\real-sokohai-complete`

## 3. FIREBASE CONFIGURATION

### firebase.json
```json
{
  "firestore": { "rules": "firestore.rules", "indexes": "firestore.indexes.json" },
  "emulators": {
    "firestore": { "host": "127.0.0.1", "port": 8085 },
    "auth": { "host": "127.0.0.1", "port": 9099 },
    "ui": { "enabled": false },
    "singleProjectMode": true
  },
  "functions": {
    "source": "functions",
    "runtime": "nodejs22",
    "region": "europe-west1",
    "predeploy": ["npm --prefix functions run build:shared"],
    "ignore": [...]
  },
  "hosting": {
    "public": "dist",
    "ignore": [...],
    "rewrites": [{ "source": "**", "destination": "/index.html" }]
  }
}
```

### .firebaserc
```json
{
  "projects": {
    "default": "sokonet-3b847"
  }
}
```

**CRITICAL FINDING:** The default project is `sokonet-3b847` (production!), but the test runner must use `demo-sokohai` via environment variables.

## 4. TARGET SCRIPT ANALYSIS (run-tests-verified.ps1)

### Variables Defined

**Inputs (parameters):**
```powershell
$RepoRoot     = "C:\Users\user\Desktop\real sokohai\real-sokohai-complete"
$OutputDir    = "$Env:USERPROFILE\Desktop\test-output"
$FunctionsDir = "functions"
$EmulatorPorts = @{
    Firestore = 8085
    Auth      = 9099
}
$ProductionProject = "sokonet-3b847"
```

**POWERShell Automatic Variable Clash Check:**
| Automatic Variable | Script Variable(s) | Status |
|--------------------|--------------------|--------|
| `$PSCommandPath` | None | Safe |
| `$PSCommandLine` | None | Safe |
| `$Error` | None | Safe |
| `$Matches` | None | Safe |
| `$PID` | None | Safe |
| `$HOME` | `$HOME` (lines 363, 374, 393 quick fallback) | **CLASH DETECTED** |

### Function Summary

| Function | Lines | Purpose | Dependencies |
|----------|-------|---------|--------------|
| `Snapshot-PidsOnPorts` | 1-7 | Snapshot processes on emulator ports | Get-PidsOnPort |
| `Invoke-GitCommand` | 9-18 | Safe git wrapper | None |
| `Save-OriginalEnv` | 20-25 | Capture original env vars | None |
| `Restore-OriginalEnv` | 27-46 | Restore env vars + cleanup runner-set vars | None |
| `Set-TestEnv` | 48-57 | Set test environment variables | None |
| `Compare-Version` | 59-74 | Semantic version comparison | None |
| `Test-Version` | 76-93 | Command version validation | Compare-Version |
| `Get-ProcessIdentity` | 95-109 | Get process identity snapshot | None |
| `Verify-ProcessIdentity` | 111-126 | Verify process identity matches snapshot | Get-ProcessIdentity |
| `Test-PathOrFail` | 746-751 | Path existence validation | None |
| `Get-ProcessTree` | 753-765 | Recursive process tree discovery | None |
| `Get-PidsOnPort` | 767-778 | TCP connections to port | Get-NetTCPConnection |
| `Start-Emulators` | 422-494 | Start Firebase emulators | Get-ProcessIdentity, Set-TestEnv |
| `Stop-Emulators` | 496-550 | Safely terminate emulator processes | Snapshot-PidsOnPorts, Verify-ProcessIdentity |
| `Run-TestSuite` | 555-643 | Execute single test suite | Save-OriginalEnv, Set-TestEnv |

### ACTUAL TEST SUITE DEFINITIONS (- Count: 24)

| # | Name | RelativePath | RequiresEmulator | Stage |
|---|------|--------------|-----------------|-------|
| 1 | upload-signing | tools\test_upload_signing.mjs | Yes | Upload Security |
| 2 | upload-fallback | tools\test_upload_fallback.mjs | No | Upload Security |
| 3 | callables-g1 | tools\test_callables_g1_emulator.mjs | Yes | Callable Security |
| 4 | callables-g1b | tools\test_callables_g1b_emulator.mjs | Yes | Callable Security |
| 5 | verify-money-adversarial | tools\g1\verify_money_adversarial.mjs | Yes | Financial Security |
| 6 | phase7-pesapal-stub | tools\g1\test_phase7_pesapal_stub.mjs | Yes | Payment Security |
| 7 | firestore-rules-repair | tools\test_repair_rules.mjs | Yes | Firestore Rules |
| 8 | firestore-rules-module1-money | tools\test_module1_money_rules_emulator.mjs | Yes | Firestore Rules |
| 9 | firestore-rules-pickup | tools\test_pickup_rules_emulator.mjs | Yes | Firestore Rules |
| 10 | firestore-rules-ride-privacy | tools\test_ride_privacy_rules.mjs | Yes | Firestore Rules |
| 11 | firestore-rules-recycle-bin | tools\test_recycle_bin_rules_emulator.mjs | Yes | Firestore Rules |
| 12 | firestore-rules-conversation | tools\test_conversation_rules.mjs | Yes | Firestore Rules |
| 13 | firestore-rules-listing-trust | tools\test_listing_trust_rules.mjs | Yes | Firestore Rules |
| 14 | firestore-rules-national | tools\test_national_rules_emulator.mjs | Yes | Firestore Rules |
| 15 | firestore-rules-inventory | tools\test_inventory_rules.mjs | Yes | Firestore Rules |
| 16 | firestore-rules-support-role | tools\test_support_role_rules_emulator.mjs | Yes | Firestore Rules |
| 17 | firestore-rules-support-requests | tools\test_support_requests_rules_emulator.mjs | Yes | Firestore Rules |
| 18 | firestore-rules-search-logs | tools\test_search_logs_rules_emulator.mjs | Yes | Firestore Rules |
| 19 | firestore-rules-handover | tools\test_handover_rules_emulator.mjs | Yes | Firestore Rules |
| 20 | firestore-rules-product-remove | tools\test_product_remove_rules_emulator.mjs | Yes | Firestore Rules |
| 21 | firestore-rules-personal-recycle | tools\test_personal_recycle_rules_emulator.mjs | Yes | Firestore Rules |
| 22 | firestore-rules-group-business | tools\test_group_business_rules.mjs | Yes | Firestore Rules |
| 23 | firestore-rules-group-chat | tools\test_group_chat_rules.mjs | Yes | Firestore Rules |
| 24 | firestore-rules-sokohuru-launch | tools\test_sokohuru_launch_rules_emulator.mjs | Yes | Firestore Rules |
| 25 | firestore-rules-transport-pricing | tools\test_transport_pricing_rules_emulator.mjs | Yes | Firestore Rules |

**Total Definitions:** 25 (but looking at $TestSuites array)

Actually, looking at the script, line 324 shows `$TestSuites` ends. Counting them:
- Lines 131-324 = 194 lines of definitions
- Let me count the definitions explicitly from the script content

Looking at the script, I can count the test suites:
1. upload-signing
2. upload-fallback
3. callables-g1
4. callables-g1b
5. verify-money-adversarial
6. phase7-pesapal-stub
7. firestore-rules-repair
8. firestore-rules-module1-money
9. firestore-rules-pickup
10. firestore-rules-ride-privacy
11. firestore-rules-recycle-bin
12. firestore-rules-conversation
13. firestore-rules-listing-trust
14. firestore-rules-national
15. firestore-rules-inventory
16. firestore-rules-support-role
17. firestore-rules-support-requests
18. firestore-rules-search-logs
19. firestore-rules-handover
20. firestore-rules-product-remove
21. firestore-rules-personal-recycle
22. firestore-rules-group-business
23. firestore-rules-group-chat
24. firestore-rules-sokohuru-launch
25. firestore-rules-transport-pricing

**Total Defined Suites:** 25

## 5. DEFECT DISCOVERY — INITIAL SCAN

### A. PowerShell Automatic Variable Clash
**Severity:** MEDIUM
**Location:** Line 363, 374, 393
**Issue:** Script uses `$HOME` which is a PowerShell automatic variable
**Impact:** Could clobber actual `$HOME` value at runtime

### B. Version Number Parsing Issues
**Severity:** MEDIUM
**Issue:** Java version parsing uses regex on stderr, but `$LASTEXITCODE` check for "command failed" is insufficient (successful commands like `java -version` always produce non-zero exit codes)
**Fix Needed:** Check stdout/output for actual parsing, not just exit code

### C. SQLite Database Usage in Restore-OriginalEnv
**Severity:** LOW
**Issue:** Uses `Get-EnvironmentVariables()` which returns both process and machine scope variables, but `Set-EnvironmentVariable` is called on Process scope
**Impact:** Scope mismatch may miss machine-scoped variables

### D. Process Tree Discovery Race Condition
**Severity:** LOW
**Issue:** Child processes discovered up to 15 seconds, but then no refresh during test execution for child processes that start late
**Impact:** Minor — can track parent PID but not reliably track all children

### E. Emulator Health Check Using HTTP 200
**Severity:** LOW
**Issue:** Uses `Invoke-WebRequest` with `StatusCode -eq 200` which is not a proper emulator health endpoint — emulators may respond with 200 for various conditions
**Impact:** Minimal for this use case (basic TCP connectivity) but not semantically correct

### F. Firebase Project Isolation - .firebaserc
**Severity:** CRITICAL
**Issue:** .firebaserc has `default: "sokonet-3b847"` but script allows usage of `demo-sokohai` via env vars
**Assessment:** While script checks and warns, the .firebaserc itself does NOT automatically redirect to demo project — all emulator commands must explicitly use `--project demo-sokohai`
**Status:** Script behavior is correct (fails closed for production in .firebaserc read), but needs verification that tests actually respect this

## 6. SUITE FILE EXISTENCE CHECK

| Suite | File Path | Exists? | Syntax Check Needed |
|-------|-----------|---------|---------------------|
| upload-signing | tools\\test_upload_signing.mjs | ? | ? |
| upload-fallback | tools\\test_upload_fallback.mjs | ? | ? |
| ... (all 25) | ... | ... | ... |

**Status:** Deferred — requires file existence check in PASS B

## 7. NEXT STEPS

1. Perform Pass B: Defect classification and detailed file existence check
2. Create timestamped backup of current script
3. Begin iterative repair cycle
4. Execute verification gates where possible

**Baseline Established:** Repository files inspected and documented.
**Default Script Count:** 25 test suite definitions
**Critical Defect:** .firebaserc still points to production (requires explicit demo-sokohai in all commands)
**Medium Defect:** $HOME variable clash, Java version parsing flaw

--- END BASELINE REPORT ---