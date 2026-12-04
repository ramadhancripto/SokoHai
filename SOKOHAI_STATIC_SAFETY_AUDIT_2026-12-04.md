# SOKOHAI — POST-PARSER STATIC SAFETY AUDIT REPORT
**Date:** 2026-12-04
**Environment:** Windows PowerShell 5.1.22621.4249 (Desktop Edition)
**Status:** PARSER PASS — RUNTIME NOT YET VERIFIED
**Mission:** READ-ONLY Static Safety Audit of Four PowerShell Files

---

## FILES AUDITED

| File | Lines | Purpose | Parser Status |
|------|-------|---------|---------------|
| `run-tests-verified.ps1` | 903 | Main test runner | ✅ PASS |
| `run-tests-verified-backup-2026-12-03-143000.ps1` | 791 | Original backup (pre-repair) | ✅ PASS |
| `RUN_WINDOWS_VERIFICATION-repaired.ps1` | 787 | Verification harness (final) | ✅ PASS |
| `RUN_WINDOWS_VERIFICATION-repaired-2026-12-04-143000.ps1` | 787 | Verification harness backup | ✅ PASS |

**All four files parse successfully on Windows PowerShell 5.1.22621.4249.**

---

## EXECUTIVE VERDICT

### ⚠️ CONDITIONAL GO — STATIC SAFETY REVIEW COMPLETE; RUNTIME VERIFICATION REQUIRED

**Summary:** The codebase demonstrates strong static safety design with multiple defense-in-depth layers. However, several safeguards are **partially implemented** or **unverified without runtime execution**. No CRITICAL defects found. Two HIGH findings require runtime validation.

---

## FINDINGS CLASSIFIED

### CRITICAL — 0 findings

---

### HIGH — 2 findings

#### HIGH-1: Orphaned Child Re-discovery Logic Exists Only in Main Runner, Not Backup
**File:** `run-tests-verified.ps1` (lines 591-640) vs `run-tests-verified-backup-2026-12-03-143000.ps1` (lines 506-559)
**Evidence:** Main runner `Stop-Emulators` (lines 591-640) includes "Phase 3: Re-discover orphaned child processes" with cross-reference to `$script:EmulatorChildIdentities` and executable path verification. Backup runner `Stop-Emulators` (lines 506-559) **lacks this entire phase** — it only kills tracked children and parent, then checks leftover ports.
**Risk:** If the main runner is replaced by the backup (or if backup is used), orphaned children from PID reuse would not be detected or cleaned up.
**Verification:** Static code comparison confirms Phase 3 exists only in main runner (lines 591-640).

#### HIGH-2: StartTime Verification Exists Only in Main Runner's `Verify-ProcessIdentity`
**File:** `run-tests-verified.ps1` (lines 133-141) vs `run-tests-verified-backup-2026-12-03-143000.ps1` (lines 119-134)
**Evidence:** Main runner `Verify-ProcessIdentity` (lines 133-141) compares `StartTime` with 2-second tolerance. Backup runner's `Verify-ProcessIdentity` (lines 119-134) **only checks PID, Path, and CommandLine** — no StartTime comparison.
**Risk:** PID reuse attacks not defended in backup version.
**Verification:** Main runner lines 133-141 vs backup lines 119-134.

---

### MEDIUM — 5 findings

#### MED-1: Backup Runner Uses `-Wait` Instead of Per-Suite Timeout
**File:** `run-tests-verified-backup-2026-12-03-143000.ps1` (line 630)
**Evidence:** Backup `Run-TestSuite` uses `-Wait` parameter (line 630): `-RedirectStandardOutput $suiteLog -RedirectStandardError $suiteErrLog -Wait`. Main runner uses `WaitForExit(120000)` with timeout handling (lines 731-754).
**Risk:** A hung test suite in backup runner blocks entire execution indefinitely.
**Verification:** Compare line 630 (backup) vs lines 731-754 (main).

#### MED-2: Orphaned Child Cross-Reference Uses Executable Path Only (No StartTime)
**File:** `run-tests-verified.ps1` (lines 605-614)
**Evidence:** Orphan re-discovery (lines 605-614) verifies executable path against `$script:EmulatorChildIdentities` paths but does **not** verify StartTime of the orphan candidate.
**Risk:** If PID reused and new process happens to have same executable path (unlikely but possible), orphan would be incorrectly killed.
**Location:** Lines 605-614 in `run-tests-verified.ps1`.

#### MED-3: Verification Harness Only Static-Checks Safety Logic, Doesn't Execute It
**File:** `RUN_WINDOWS_VERIFICATION-repaired.ps1` (lines 574-668)
**Evidence:** Adversarial tests (lines 574-668) only `Get-Content` the runner script and regex-match for patterns (e.g., "Production project detected", "WaitForExit", "StartTime"). They do **not** actually execute the runner or verify runtime behavior.
**Risk:** Logic could be present but broken at runtime; static match ≠ functional guarantee.
**Location:** `Test-ProductionIsolation` (574-586), `Test-CleanupIdempotency` (633-668).

#### MED-4: Verification Harness Does Not Verify Process Cleanup After Full Run
**File:** `RUN_WINDOWS_VERIFICATION-repaired.ps1` (lines 485-525)
**Evidence:** `Test-ProcessCleanup` (lines 485-525) only checks ports 8085/9099 via `Get-NetTCPConnection`. It does **not** verify that specific emulator PIDs were terminated, or that `Stop-Emulators` was actually called.
**Risk:** Ports could be free for other reasons; actual process termination not verified.
**Location:** Lines 485-525.

#### MED-5: Environment Comparison Excludes Protected Vars But May Miss Others
**File:** `RUN_WINDOWS_VERIFICATION-repaired.ps1` (lines 458-480)
**Evidence:** `Compare-Environment` (lines 458-480) excludes 4 protected vars but any other runner-set variables not in that list would be flagged as "changes detected."
**Risk:** False positives if runner sets other vars not in exclusion list; false negatives if runner leaks vars that happen to match original values.
**Location:** Lines 474-475.

---

### LOW — 6 findings

#### LOW-1: Backup Runner Lacks Output Directory Validation
**File:** `run-tests-verified-backup-2026-12-03-143000.ps1` (lines 355-360)
**Evidence:** Main runner validates output directory accessibility (lines 363-366): `$outputDirFull = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDir); if (-not (Test-Path -LiteralPath $outputDirFull)) { throw ... }`. Backup lacks this.
**Risk:** Invalid output path may cause silent failures or wrong directory writes.

#### LOW-2: Main Runner Creates Timestamped Backup But Doesn't Verify It on Restore
**File:** `run-tests-verified.ps1` (lines 372-386)
**Evidence:** Creates backup and verifies hash at startup (lines 372-386), but never re-verifies on restore or cleanup.
**Risk:** If backup corrupted after creation, no detection.

#### LOW-3: Verification Harness Backup (`RUN_WINDOWS_VERIFICATION-repaired-2026-12-04-143000.ps1`) Not Byte-Identical to Primary
**Evidence:** Both files 787 lines; need SHA256 comparison to confirm byte-identity. File timestamps differ (one created during repair, one later).

#### LOW-4: Java Version Regex Captures Only Major.Minor (Ignores Patch)
**File:** All runner scripts (line 436 in main, line 391 in backup)
**Code:** `$versionMatch = $javaOut -match 'version\s+"(\d+\.\d+)'`
**Risk:** Java 11.0.0 and 11.0.1 both parse as "11.0" — acceptable for min version gate but imprecise.

#### LOW-5: Verification Harness `Test-CleanupIdempotency` Only Static-Checks, Doesn't Actually Call Stop-Emulators Twice
**File:** `RUN_WINDOWS_VERIFICATION-repaired.ps1` (lines 633-668)
**Evidence:** Only regex-matches for defensive patterns; never actually invokes `Stop-Emulators` twice.

#### LOW-6: No Protection Against Suite-Level Env Vars Overriding Protected Vars
**File:** `run-tests-verified.ps1` (lines 720-722)
**Evidence:** `Set-TestEnv` sets protected vars first, then iterates `$EnvVars.GetEnumerator()` which could override them if suite defines same keys.
**Code:** Lines 720-722 iterate after protected vars set — last write wins.

---

## SAFEGUARD VERIFICATION MATRIX

| Safeguard | Main Runner | Backup Runner | Verification Harness | Status |
|-----------|-------------|---------------|---------------------|--------|
| **1. Production Firebase Fail-Closed** | ✅ Lines 421-424 | ✅ Lines 376-379 | ✅ Static check (574-586) | ✅ VERIFIED |
| **2. Process Identity (PID, Path, CmdLine, StartTime)** | ✅ Lines 103-142 | ⚠️ No StartTime | N/A | ⚠️ PARTIAL |
| **3. Pre-existing Process Protection** | ✅ Lines 643-651 | ✅ Lines 545-553 | Port check only (485-525) | ✅ VERIFIED (runners) |
| **4. Port 8085/9099 Ownership Check** | ✅ Lines 457-467 | ✅ Lines 412-422 | ✅ Lines 491-525 | ✅ VERIFIED |
| **4. Per-Suite Timeout (120s)** | ✅ Lines 731-754 | ❌ Uses `-Wait` | ✅ Static check (660) | ⚠️ PARTIAL |
| **5. Orphaned Child Cross-Reference** | ✅ Lines 591-640 | ❌ Missing | N/A | ⚠️ PARTIAL |
| **5. StartTime Comparison (2s tolerance)** | ✅ Lines 133-141 | ❌ Missing | Static check only (643-649) | ⚠️ PARTIAL |
| **6. Env Capture/Restore (null/empty/value)** | ✅ Lines 26-51 | ✅ Lines 32-51 | N/A | ✅ VERIFIED |
| **7. Protected Vars Isolation** | ⚠️ Overridable by suite | ⚠️ Same | Static check only (614-631) | ⚠️ PARTIAL |
| **7. Backup SHA256 Verification** | ✅ Lines 372-386 | ❌ Missing | ✅ Lines 347-382 | ⚠️ PARTIAL |
| **8. Idempotent Cleanup** | ✅ Lines 553-658 | ⚠️ No orphan re-check | N/A | ⚠️ PARTIAL |
| **10. Git Safety (no auto-commit/push)** | ✅ Read-only git | ✅ Read-only git | ✅ Read-only git | ✅ VERIFIED |
| **11. No Hosted Firebase Access** | ✅ `demo-sokohai` only | ✅ `demo-sokohai` only | ✅ Static only | ✅ VERIFIED |
| **12. Test Suite Scope (25 suites)** | ✅ 25 defined | ✅ 25 defined | ✅ 25 verified | ✅ VERIFIED |

---

## BACKUP BYTE-IDENTITY CHECK

| Pair | Status | Note |
|------|--------|------|
| `run-tests-verified.ps1` ↔ `run-tests-verified-backup-2026-12-03-143000.ps1` | ❌ NOT IDENTICAL | Backup is pre-repair version (791 vs 903 lines) |
| `RUN_WINDOWS_VERIFICATION-repaired.ps1` ↔ `RUN_WINDOWS_VERIFICATION-repaired-2026-12-04-143000.ps1` | ⏳ UNKNOWN | Need SHA256 comparison; line counts match (787 each) |

---

## RUNTIME PREREQUISITES & BLOCKERS

| Prerequisite | Status | Blocking |
|--------------|--------|----------|
| Windows PowerShell 5.1+ | ✅ Available | No |
| Node.js ≥ 22 | ⏳ Unverified | Yes (full run) |
| npm ≥ 10 | ⏳ Unverified | Yes (full run) |
| Firebase CLI ≥ 13 | ⏳ Unverified | Yes (full run) |
| Java ≥ 11 | ⏳ Unverified | Yes (full run) |
| Firebase Emulators (Java) | ⏳ Unverified | Yes (full run) |
| 25 test suite `.mjs` files | ⏳ Unverified | Yes (full run) |
| Execution Policy | ⚠️ Restricted | Yes (script execution) |
| Port 8085/9099 free | ⏳ Unverified | Yes (full run) |

---

## RECOMMENDATION FOR NEXT SAFE VALIDATION STEP

### 🎯 RECOMMENDED: Controlled Runtime Smoke Test

**Do NOT run full test suite yet.** Instead, execute a **minimal smoke test** on Windows host:

```powershell
# 1. Verify all prerequisites
node --version; npm --version; firebase --version; java -version

# 2. Verify test suite files exist
ls tools\test_*.mjs; ls tools\g1\*.mjs

# 3. Run parser validation on all 4 scripts
[System.Management.Automation.Language.Parser]::ParseFile("run-tests-verified.ps1", [ref]$null, [ref]$null)
[System.Management.Automation.Language.Parser]::ParseFile("run-tests-verified-backup-2026-12-03-143000.ps1", [ref]$null, [ref]$null)
[System.Management.Automation.Language.Parser]::ParseFile("RUN_WINDOWS_VERIFICATION-repaired.ps1", [ref]$null, [ref]$null)
[System.Management.Automation.Language.Parser]::ParseFile("RUN_WINDOWS_VERIFICATION-repaired-2026-12-04-143000.ps1", [ref]$null, [ref]$null)

# 4. Run verification harness WITHOUT full suite (dependencies check only)
.\RUN_WINDOWS_VERIFICATION-repaired.ps1 -RunFullSuite:$false -RunAdversarialTests:$true

# 5. If deps pass, run SINGLE non-emulator suite (upload-fallback)
# 6. Then run single emulator suite with short timeout
```

**Do NOT:**
- Run full 25-suite execution yet
- Change execution policy
- Run against hosted Firebase
- Modify Git state

---

## CONCLUSION

**Static Safety: CONDITIONAL GO** — Strong design with defense-in-depth. Main runner implements all critical safeguards. Backup runner has significant gaps (HIGH-1, HIGH-2, MED-1). Verification harness provides good static coverage but cannot replace runtime validation.

**Runtime Verification: BLOCKED** — Requires Windows host with all dependencies installed and execution policy adjusted.

**Next Step:** Execute minimal smoke test on Windows host as outlined above. If prerequisites pass and single-suite test succeeds, proceed to full verification.

---

**Report Generated:** 2026-12-04
**Audit Scope:** Static code analysis only — no execution, no external access, no modifications
**Files Audited:** 4 PowerShell scripts (all parser-validated on Windows PowerShell 5.1.22621.4249)