# SOKOHAI TEST RUNNER — RUNTIME EVIDENCE TEMPLATE
**Complete this after running `RUN_WINDOWS_VERIFICATION.ps1` on Windows host**

---

## EXECUTION RECORD

| Field | Value |
|-------|-------|
| Date/Time | |
| Windows Version | |
| PowerShell Version | |
| Node.js Version | |
| npm Version | |
| Firebase CLI Version | |
| Java Version | |
| Git Version | |
| Repository Path | `C:\Users\user\Desktop\real sokohai\real-sokohai-complete` |
| Output Directory | |

---

## GATE RESULTS

### Gate 1: PowerShell Parser
- **Command:** `[System.Management.Automation.Language.Parser]::ParseFile('run-tests-verified.ps1', [ref]$null, [ref]$null)`
- **Result:** PASS / FAIL
- **Evidence:** (paste output)

### Gate 2: Dependencies
| Tool | Required | Actual | Pass |
|------|----------|--------|------|
| Node.js | >= 22 | | |
| npm | >= 10 | | |
| Firebase CLI | >= 13 | | |
| Java | >= 11 | | |
| Git | Any | | |

### Gate 3: Suite Inventory (25 suites)
| Suite | Exists | Readable | Size |
|-------|--------|----------|------|
| upload-signing | | | |
| upload-fallback | | | |
| callables-g1 | | | |
| callables-g1b | | | |
| verify-money-adversarial | | | |
| phase7-pesapal-stub | | | |
| firestore-rules-repair | | | |
| firestore-rules-module1-money | | | |
| firestore-rules-pickup | | | |
| firestore-rules-ride-privacy | | | |
| firestore-rules-recycle-bin | | | |
| firestore-rules-conversation | | | |
| firestore-rules-listing-trust | | | |
| firestore-rules-national | | | |
| firestore-rules-inventory | | | |
| firestore-rules-support-role | | | |
| firestore-rules-support-requests | | | |
| firestore-rules-search-logs | | | |
| firestore-rules-handover | | | |
| firestore-rules-product-remove | | | |
| firestore-rules-personal-recycle | | | |
| firestore-rules-group-business | | | |
| firestore-rules-group-chat | | | |
| firestore-rules-sokohuru-launch | | | |
| firestore-rules-transport-pricing | | | |

**Total Found:** / 25

### Gate 4: Firebase Config
- `.firebaserc` default project:
- `firebase.json` emulator ports: Firestore= , Auth=

### Gate 5: Backup Integrity
- Original SHA256:
- Backup SHA256:
- Match: YES / NO

### Gate 6: Full Runner Execution
- **Command:** `.\run-tests-verified.ps1 -OutputDir "...\"`
- **Exit Code:**
- **Duration:**
- **Total Suites:**
- **Passed:**
- **Failed:**
- **Blocked:**
- **Test Project Used:** (should be `demo-sokohai`)
- **Production Project:** (should be `sokonet-3b847`)

### Gate 7: Process Cleanup
| Port | Status After Cleanup | PID (if occupied) | Process Name |
|------|---------------------|-------------------|--------------|
| 8085 | FREE / OCCUPIED | | |
| 9099 | FREE / OCCUPIED | | |

### Gate 8: Environment Restoration
- **Variables Changed:** (list any non-emulator vars that differ before/after)
- **Fully Restored:** YES / NO

### Gate 9: Adversarial Tests
| Test | Passed | Details |
|------|--------|---------|
| ProductionIsolation | | |
| InvalidOutputDir | | |
| MissingSuite | | |
| ProtectedEnvVars | | |
| CleanupIdempotency | | |
| **Total** | **/ 5** | |

### Gate 10: Repeated Runs
| Run | Exit Code | Duration | Notes |
|-----|-----------|----------|-------|
| 1 | | | |
| 2 | | | |
| 3 | | | |

---

## ISSUES ENCOUNTERED

| Phase | Issue | Resolution |
|-------|-------|------------|
| | | |

---

## FINAL VERDICT

- [ ] **GO** — All gates passed
- [ ] **CONDITIONAL GO** — Gates passed except: (list)
- [ ] **BLOCKED** — Failed gates: (list)

---

## SIGNED

**Executed by:**
**Date:**
**Environment:** Windows Host