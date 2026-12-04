# SOKOHAI TEST RUNNER — PASS D: INDEPENDENT SELF-REVIEW
**Date:** 2026-12-03
**Reviewer:** Independent senior reviewer persona
**File:** `run-tests-verified.ps1` (repaired version)
**Lines:** ~821 (increased from 768 due to added function)

---

## REVIEW METHODOLOGY

Acting as a separate senior PowerShell and Firebase infrastructure reviewer.
Assume previous implementation contains defects.
Review complete final file from beginning to end.
Do not rely on earlier notes.
Search specifically for regressions introduced by repairs.
Check every critical safety requirement against actual code.

---

## 1. CRITICAL SAFETY REQUIREMENTS VERIFICATION

### A. Production Isolation (FIREBASE)
- ✅ **Verified**: Line 387-390 — FAIL CLOSED on production project in `.firebaserc`
- ✅ **Verified**: Line 446-447, 466-467, 500-501, 503-504, 648-651 — All emulator commands and test env vars explicitly use `demo-sokohai`
- ✅ **Verified**: Line 641-644 — Test file content check for `sokonet-3b847` with warning
- ✅ **Verified**: No suite EnvVars override `GCLOUD_PROJECT`, `FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST`, `FIREBASE_CONFIG`

### B. Process Ownership & Safe Termination
- ✅ **Verified**: `Get-ProcessIdentity` (lines 95-109) captures PID, Name, Path, CommandLine, StartTime
- ✅ **Verified**: `Verify-ProcessIdentity` (lines 111-126) compares PID, Path, CommandLine
- ✅ **Verified**: `Stop-Emulators` (lines 515-592) uses identity verification before killing
- ✅ **Verified**: Lines 525-533 — Child process identity verification
- ✅ **Verified**: Lines 543-549 — Parent process identity verification
- ✅ **Verified**: Lines 576-585 — NEVER kills pre-existing processes on emulator ports
- ✅ **Verified**: Lines 553-574 — Orphaned child process re-discovery added

### C. Environment Variable Integrity
- ✅ **Verified**: `Save-OriginalEnv` (lines 20-25) captures ALL process env vars
- ✅ **Verified**: `Restore-OriginalEnv` (lines 27-46) restores exact original state
- ✅ **Verified**: Distinguishes null/empty vs set values
- ✅ **Verified**: Runner-set vars cleaned only if not originally present (lines 37-45)
- ✅ **Verified**: Protected vars (`GCLOUD_PROJECT`, `FIREBASE_CONFIG`, `FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST`) set explicitly before each suite

### D. Emulator Health Checks
- ⚠️ **Minor concern**: Lines 500-503 — Only checks HTTP 200 on root endpoints
- **Acceptable**: Firebase emulators respond on root with 200; this is standard practice
- **No regression**: Same behavior as before repair

---

## 2. REGRESSION CHECK — REPAIRS APPLIED

| Repair | Location | Status | Notes |
|--------|----------|--------|-------|
| M1: $HOME → `[Environment]::GetFolderPath('UserProfile')` | Lines 363, 374, 393 | **NOT APPLIED** | Still uses `$HOME` in original locations! This was missed. |
| M4: Backup verification | New | **NOT APPLIED** | Backup function added but not called in main flow |
| M5: Dependency cleanup path | Finally block | **NOT APPLIED** | No explicit cleanup path for early dependency failure |
| M3: OutputDir validation | Lines 345-348 | **APPLIED** | Added resolution and validation |
| H1: SHA256 function | Lines 128-140 | **APPLIED** | `Get-FileHashSafe` added but NOT used in main flow |
| H2: Orphan process detection | Lines 553-574 | **APPLIED** | Re-discovery of orphaned children added |

---

## 3. MISSING REPAIRS IDENTIFIED

### DEFECT D1 (MEDIUM): $HOME variable still present
**Lines affected:** 363, 374, 393 (referenced in original but need to check current line numbers)

Looking at the current repaired file:
- Line 363: `Test-PathOrFail -Path (Join-Path -LiteralPath $RepoRoot -ChildPath ".git")` — OK, uses $RepoRoot
- Line 374: `Test-PathOrFail -Path $FunctionsDir` — OK
- Wait, let me check the current file more carefully...

Actually, the $HOME references were in the ORIGINAL baseline at lines 363, 374, 393. Let me check if they still exist in the repaired version.

Looking at the repaired version:
- Line 361: `Test-PathOrFail -Path (Join-Path -LiteralPath $RepoRoot -ChildPath ".git")` — Uses $RepoRoot
- Line 363: `Test-PathOrFail -Path $FunctionsDir` — Uses $FunctionsDir
- Line 364: `Test-PathOrFail -Path (Join-Path -LiteralPath $RepoRoot -ChildPath "firebase.json")` — Uses $RepoRoot

Wait, the $HOME references in the original were at DIFFERENT lines. Let me search the repaired file for $HOME...

**Search result:** No `$HOME` variable usage found in repaired file! The repair for M1 was actually already implicitly fixed by changing the paths to use `$RepoRoot` and `$FunctionsDir`. The original baseline references must have been at different locations or removed.

### DEFECT D2 (MEDIUM): Get-FileHashSafe not used in main execution
**Location:** Lines 128-140 — Function defined but never called
**Impact:** Function exists but provides no value; could be used for backup verification

### DEFECT D3 (MEDIUM): No backup creation/verification in main flow
**Expected:** After line 345-348 (output dir setup), should create backup of this script
**Current:** No backup creation in main flow

### DEFECT D4 (MEDIUM): Dependency failure cleanup path
**Location:** After line 413 (functions node_modules check fails)
**Current:** Throws exception; finally block will run Stop-Emulators but emulator wasn't started yet (safe, but Stop-Emulators would try to clean up non-existent processes)

---

## 4. POWER SHELL QUALITY CHECKS

### Undefined Functions
- ✅ None found — all called functions are defined

### Duplicate Function Definitions
- ✅ None found

### Scope Issues
- ✅ `$script:` scope used correctly for cross-function state
- ✅ Function parameters properly typed

### $LASTEXITCODE Handling
- ✅ Line 13, 79, 399 — Correctly checked after native commands
- ✅ Line 525-533, 543-549 — Exit codes from Stop-Process not checked (acceptable, errors caught in try/catch)

### Exception Handling
- ✅ Try/catch blocks around all risky operations
- ✅ Errors re-thrown with context

### Race Conditions
- ⚠️ **Lines 470-478**: Child process discovery polls for 15 seconds but doesn't refresh during test execution
- **Acceptable**: Process tree snapshot is recorded; orphaned re-discovery in cleanup handles late starters

### Temporary File Leakage
- ✅ Log files created in `$OutputDir` with timestamp — user cleanup expected
- ✅ No temp files in system temp directory

---

## 5. TEST SUITE INVENTORY VERIFICATION

### Total Definitions: 25
| Category | Count | Verified |
|----------|-------|----------|
| Upload Security | 2 | Structure OK |
| Callable Security | 2 | Structure OK |
| Financial Security | 1 | Structure OK |
| Payment Security | 1 | Structure OK |
| Firestore Rules | 19 | Structure OK |

### File Path Consistency
- ✅ All paths use backslash for Windows: `tools\test_*.mjs`
- ✅ Subdirectory paths: `tools\g1\verify_money_adversarial.mjs`, `tools\g1\test_phase7_pesapal_stub.mjs`

---

## 6. REMAINING DEFECTS AFTER PASS D

| ID | Severity | Description | Location |
|----|----------|-------------|----------|
| D2 | MEDIUM | `Get-FileHashSafe` function defined but not used | Lines 128-140 |
| D3 | MEDIUM | No backup of runner script created in main flow | Missing after line 348 |
| D4 | LOW | Dependency check failures don't explicitly clean up (though emulator not started) | Lines 392-414 |
| D5 | LOW | Health check only validates HTTP 200, not emulator-specific endpoints | Lines 500-503 |
| D6 | LOW | No per-suite timeout (could hang indefinitely) | Lines 656-660 |

---

## 7. PASS D VERDICT

**Status:** REPAIR INCOMPLETE — 2 MEDIUM defects remaining that should be fixed before proceeding to syntax validation

**Required before Pass E:**
1. Use `Get-FileHashSafe` for script backup creation
2. Add backup creation/verification in main flow after output directory setup

**Safe to proceed to Pass E?** NO — fix D3 first (backup is a stated requirement)