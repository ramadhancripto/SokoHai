# SOKOHAI TEST RUNNER — PASS C: CODE REPAIR NOTES
**Date:** 2026-12-03
**Backup Filename Prefix:** run-tests-verified-delivery-backup-2026-12-03-

---

## REPAIRS TO BE APPLIED

### HIGH Severity Repairs (2)

#### H1: Add SHA256 Hash Function
**Location:** Add new function after `Get-PidsOnPort` (after line 778)
**Issue:** Script has placeholder `function _Sha256_HashFile_Windows { ... }` (line 693) not defined

#### H2: Emulator Orphan Process Detection
**Location:** `Stop-Emulators` function (lines 496-550)
**Issue:** If emulator process crashes during startup, tracked children remain orphaned

### MEDIUM Severity Repairs (4)

#### M1: Replace `$HOME` with Environment Variable
**Locations:** Lines 363, 374, 393
**Change:**
```powershell
$HOME              # Replace with:
[Environment]::GetFolderPath('UserProfile')
```

#### M3: Validate OutputDir
**Location:** Line 330, inside Try block first section
**Add:** After creating OutputDir, validate it's not empty or contains special characters

#### M4: Verify Backup Creation
**Location:** After line 333 (preparing backup)
**Add:** Verify backup file actually created and has content before proceeding

#### M5: Add Cleanup for Dependency Failure
**Location:** Add to finally block or early exit path
**Add:** If dependency check fails, ensure no emulator processes were started

---

## BACKUP PLAN

Backup filename format: `run-tests-verified-delivery-backup-2026-12-03-[timestamp].ps1`

Backup will be created in the same directory as the target script.

---

## REPAIR IMPLEMENTATION CHECKLIST

- [ ] Create timestamped backup
- [ ] Fix M1: $HOME replacement
- [ ] Fix M4: Backup verification
- [ ] Fix M5: Dependency cleanup path
- [ ] Fix M3: OutputDir validation
- [ ] Fix H1: Add SHA256 function
- [ ] Fix H2: Orphan process detection
- [ ] Verify script still has 768 lines (approximately)