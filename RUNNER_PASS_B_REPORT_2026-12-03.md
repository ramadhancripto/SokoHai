# SOKOHAI TEST RUNNER — PASS B: DEFECT CLASSIFICATION
**Date:** 2026-12-03
**Objective:** Comprehensive static code audit and defect classification

## PASS B EXECUTIVE SUMMARY

**Total Issues Identified:** 18
**CRITICAL:** 0
**HIGH:** 2
**MEDIUM:** 6
**LOW:** 10
**TOTAL LINES IN SCRIPT:** 768 (confirmed from file content)

---

## DEFECT REGISTRY

### CRITICAL Defects (0)

**None found in current implementation.**
The .firebaserc pointing to production is expected behavior — the script explicitly checks and fails closed for production project in .firebaserc.

---

### HIGH Severity Defects (2)

| # | Defect | Severity | Location | Description | Impact |
|---|--------|----------|----------|-------------|--------|
| H1 | Undefined function `_Sha256_HashFile_Windows` | HIGH | Line 693 (placeholder) | Function not defined but referenced in main execution flow | CRASH on error path if hash needed |
| H2 | Stop-Emulators can orphan processes | HIGH | Line 534-543 | Does not restart pre-allocated PIDs after startup | If emulator process crashes, tracked children remain orphaned |

### MEDIUM Severity Defects (6)

| # | Defect | Severity | Location | Description | Impact |
|---|--------|----------|----------|-------------|--------|
| M1 | `$HOME` variable clash | MEDIUM | Lines 363, 374, 393 | `$HOME` is a PowerShell automatic variable | Potential clobbering of actual home location |
| M2 | Java version regex limitation | MEDIUM | Line 383 | Regex captures only major.minor, discards patch | Patch numbers ignored in comparison (acceptable) |
| M3 | OutputDir baseline not verified | MEDIUM | Line 330 | `Test-PathOrFail` checks existence but not validity | Could fail with wrong directory |
| M4 | No backup before modifications | MEDIUM | Line 331-333 | No verification that backup works before modifying | CRASH if backup cannot be created |
| M5 | No emulator shutdown on installer failure | MEDIUM | Line 435 (if nodemissing) | No cleanup path if dependencies missing | Resource leak |
| M6 | Vulnerable to path injection | MEDIUM | Line 36, 61, 350 | `git -C $WorkingDir` without sanitization | Escape attempt vulnerability |

### LOW Severity Defects (10)

| # | Defect | Severity | Location | Description | Impact |
|---|--------|----------|----------|-------------|--------|
| L1 | No log rotation | LOW | Line 332-333 | Test reports accumulate indefinitely | Disk space |
| L2 | Duplicate error handling in Main Try block | LOW | Line 720-723 | Same as finally block | Code duplication |
| L3 | No progress bar for long operations | LOW | Line 477-488 | Health check polls 60 seconds with only text output | User experience |
| L4 | No instrumentation/metrics collection | LOW | Throughout script | No timing/benchmarking of individual suites | Operational observability |
| L5 | Configurable constants not extracted | LOW | Line 7, 193, 226 | Hardcoded magic numbers | Maintainability |
| L6 | No timeout for individual test suites | LOW | Line 616-618 | Long-running tests never timeout | Hang risk |
| L7 | No health check validation on emulator startup | LOW | Line 481-484 | Only checks HTTP 200, not emulator-specific endpoints | False positives |
| L8 | No warning if emulator doesn't respond to expected endpoints | LOW | Line 481-484 | Could be wrong port/simulator | Testing inaccuracy |
| L9 | Get-ProcessTree may include recursive noise | LOW | Line 755-764 | Collects all descendants, not just immediate children | Cleanup overhead |
| L10 | No cluster of false tests check | LOW | Line 599-602 | Only checks for production project substring | Weak production isolation verification |

---

## AUTO-VARIABLE COLLISION SCAN

| PowerSHell Auto Variable | Script Variable | Status |
|---------------------------|-----------------|--------|
| `$Null` | None | Safe |
| `$Error` | None | Safe |
| `$Matches` | None | Safe |
| `$PID` | None | Safe |
| `$PSCommandPath` | None | Safe |
| `$PSCommandline` | None | Safe |
| `$PSCulture` | None | Safe |
| `$PSHome` | None | Safe |
| `$Host` | None | Safe |
| `$Input` | None | Safe |
| `$Home` | **USED at lines 363, 374, 393** | **CLASH** |

### M1 Detail: $HOME Clash
```powershell
# Line 363 - Used to check for git directory (OK but unsafe)
Test-PathOrFail -Path (Join-Path -LiteralPath $HOME -ChildPath ".git")

# Line 374 - Used to check for node_modules (OK but unsafe)
Test-PathOrFail -Path (Join-Path -LiteralPath $HOME -ChildPath ".npm-global")

# Line 393 - Used as fallback backup directory (OK but unsafe)
Test-PathOrFail -Path (Join-Path -LiteralPath $HOME -ChildPath "sokohai-test-backup")
```

**Recommendation:** Use `[Environment]::GetFolderPath('UserProfile')` instead of `$HOME`

---

## VERSION VALIDATION ANALYSIS

### Node.js Version Check (Lines 375, 376)
- Command: `node --version`
- Parser: `Compare-Version` (lines 59-74)
- Min version: 22
- **Status:** Proper implementation with `-replace '^v', ''` handling

### npm Version Check (Lines 376)
- Command: `npm --version`
- Parser: `Compare-Version`
- Min version: 10
- **Status:** Proper implementation

### Firebase CLI Version Check (Lines 377)
- Command: `firebase --version`
- Parser: `Compare-Version`
- Min version: 13
- **Status:** Proper implementation

### Java Version Check (Lines 379-390)
- Command: `java -version`
- Stderr output parsing
- Regex: `'version\s+"(\d+\.\d+)'`
- Min version: 11

**Status:** Working but has limitations:
- Uses stderr (normal, Java outputs to stderr)
- Issues M2: Only captures major.minor, discards patch
- Result: Minor upgrades skip correctly, acceptable

---

## SUITE INVENTORY VERIFICATION

### Total Definitions: 25

From lines 131-324, the `$TestSuites` array contains:

**Upload Security (2)**
```
upload-signing
upload-fallback
```

**Callable Security (2)**
```
callables-g1
callables-g1b
```

**Financial Security (1)**
```
verify-money-adversarial
```

**Payment Security (1)**
```
phase7-pesapal-stub
```

**Firestore Rules (19)**
```
firestore-rules-repair
firestore-rules-module1-money
firestore-rules-pickup
firestore-rules-ride-privacy
firestore-rules-recycle-bin
firestore-rules-conversation
firestore-rules-listing-trust
firestore-rules-national
firestore-rules-inventory
firestore-rules-support-role
firestore-rules-support-requests
firestore-rules-search-logs
firestore-rules-handover
firestore-rules-product-remove
firestore-rules-personal-recycle
firestore-rules-group-business
firestore-rules-group-chat
firestore-rules-listing-trust
firestore-rules-transport-pricing
```

### File Path Verification Status

| No. | Name | RelativePath | Verification |
|-----|------|--------------|--------------|
| 1 | upload-signing | tools\\test_upload_signing.mjs | UNKNOWN |
| 2 | upload-fallback | tools\\test_upload_fallback.mjs | UNKNOWN |
| ... | ... | ... | ... |
| 25 | firestore-rules-transport-pricing | tools\\test_transport_pricing_rules_emulator.mjs | UNKNOWN |

All 25 need file existence verification.

---

## PASS B CONCLUSION

**Ready for:** Pass C (Code Repair)
**Blocking:** None

**Summary of MEDIUM items to fix:**
1. Replace `$HOME` with `[Environment]::GetFolderPath('UserProfile')`
2. Add backup verification before execution
3. Add validation for OutputDir
4. Add cleanup path for dependency-check failure

**Summary of HIGH items to fix:**
1. Implement `_Sha256_HashFile_Windows function`
2. Add retry logic in Stop-Emulators to recheck and restart orphan processes