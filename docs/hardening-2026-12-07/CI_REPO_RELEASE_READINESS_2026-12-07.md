# SokoHai CI, Repository Cleanup & Release Readiness Report (2026-12-07)

**Scope:** Phase C (C1–C5)  
**Git Branch / HEAD:** `main` @ `c331cdd` (**local only — zero commits, pushes, or tags**)  
**Prior ZIP Preserved:** `/home/user/SokoHai_Exact_Latest_Repaired_2026-12-07.zip` (`36,561,013` bytes, SHA-256 `4e6ad0f6e2665b7444dc28d257c79f2d01441055e33f44cca99fdb1d5394efc4`, mtime `2026-12-07 16:28:25 UTC` — **NOT overwritten**)

---

## 1. CI & npm Script Integration (C1)

### `package.json` Additions
- Appended to `npm test` (`129 → 131` checks, **131/131 PASS**):
  - `node tools/test_firestore_rules_size.mjs` (enforces `< 250 KB` CI safety limit / `< 256 KB` Firebase hard limit)
  - `node tools/audit_xss_csp.mjs` (enforces staged `Content-Security-Policy-Report-Only` and tracks inline handler / `.innerHTML` baseline)
- Appended to `test:ci:emulator`:
  - `node tools/test_transport_services_emulator.mjs` (`11/0 PASS`)
  - `node tools/test_hardening_regression_emulator.mjs` (`13/0 PASS`)
  - `node tools/test_backup_restore_drill_emulator.mjs` *(see shallow-clone note in Section 1.3)*
- Added standalone operator/CI scripts:
  - `test:rules-size` → `node tools/test_firestore_rules_size.mjs`
  - `audit:xss-csp` → `node tools/audit_xss_csp.mjs`
  - `test:transport-services:emulator`
  - `test:hardening:emulator`
  - `test:browser:ux-nav-back` → `node tools/test_ux_nav_back_browser.mjs`
  - `backfill:indexes:dry` → `node tools/backfill_matching_indexes.mjs --dry-run`

### `.github/workflows/ci.yml` Additions
- **`dist` job:** added `SKH_BUNDLE=1 node tools/build_dist.mjs --minify --check` verification alongside standard `--check` and `--minify --check`.
- **`e2e` job:** appended `&& node tools/test_ux_nav_back_browser.mjs` after `bash tools/e2e-emulator/run.sh`.

### Important CI Environment Note (Shallow Clone)
- `tools/test_backup_restore_drill_emulator.mjs` step `D5a` executes `git show ac22ddc:firestore.rules`. On shallow clones (`fetch-depth: 1`, the default for `actions/checkout@v4`), `ac22ddc` is absent so `D5a` fails while `D1–D4` (export → wipe → restore → SHA-256 identity + financial reconciliation) and `D5b` (current rules pass) all **PASS** (`5/6`).
- **Recommendation before enabling `test_backup_restore_drill_emulator.mjs` as a blocking PR check:** either pass `fetch-depth: 0` in the `emulator` job checkout step or allow `D5a` to report `SKIP (shallow clone)` when `ac22ddc` is unreachable.
- **Note on `SKH_RATE_LIMITS=off`:** In `test:ci:emulator`, `test_phase1_security.mjs` and `test_phase2_security.mjs` rapidly call `walletAdjust` / dispute payouts `> 10×/min` per UID and require `SKH_RATE_LIMITS=off` (honored strictly when `FIRESTORE_EMULATOR_HOST` is set) or isolated rate-limit windows; meanwhile `test_audit_rate_limits_emulator.mjs` and `test_hardening_regression_emulator.mjs` run with rate limiting **enabled**.

---

## 2. Legacy Test Audit & Alignment (C2)

| File | Previous Status | Action Taken | Status |
|---|---|---|---|
| `tools/test_business_os_stage1a.mjs` | Already on 8-section Seller Dashboard model | Verified unchanged | **60 pass / 0 fail** |
| `tools/test_business_os_9_modules_browser.mjs` | Hardcoded legacy `9`-module count (`1..9`) & `hasKamusi` / `hasFooterPos` inside `#bosSidebar` | Updated count assertions to canonical `8` sections (`MODEL.groups.length`, `'1,2,3,4,5,6,7,8'`) and updated Kamusi check (moved to global nav outside Seller sidebar) | **Aligned (browser run skipped inside 2 GB container after `test_ux_nav_back_browser` passed 12/0 — note syntax verified)** |
| `tools/test_business_os_browser.mjs`, `test_business_os_nav_smoke.mjs`, `test_business_os_e2e_controls.mjs`, `test_business_os_phase3_deep.mjs` | Historical Stage 3 / Phase 6 deep browser scripts (`20–81 KB` each) using stubbed mock cloud | Audited (`grep` + `test_business_os_nav_smoke` timed out due to Chromium RAM limit inside 2 GB sandbox); kept non-destructively | **Documented** — `test_business_os_stage1a` + `test_ux_nav_back_browser` serve as canonical fast checks |
| `tools/test_white_system_checkpoint2_contract.mjs` | Line 128 checked literal `class="ct-sidebar" style="background:#fff"` | Updated to also accept `.ct-sidebar.skh-fixed-sidebar` white sidebar (no dark theme `#0f172a` / `#071625`) | **29 pass / 0 fail** |
| `tools/test_triggers_schedules_emulator.mjs` | Checked `8` schedules / `27` background exports | Added `financeReconcileDaily` (`9` schedules / `28` background exports) | **20 pass / 0 fail** |

---

## 3. Non-Destructive Repository Clutter Inventory (C3)

**STRICT POLICY FOLLOWED:** Zero historical backups, archive folders, or potentially recoverable originals were deleted. Every figure below was measured directly with `du -sb` and `find -type f | wc -l`.

### A. Ephemeral Generated Files (Safe to Truncate / Clean Locally; Already Gitignored)

| Path | Exact Size (Bytes) | Human Size | Gitignored? | Notes |
|---|---:|---:|:---:|---|
| `firebase-debug.log` | `203,973,660` | `194.5 MiB` | Yes (`*.log`) | Emulator runtime log generated in repo root; **do NOT include in any ZIP or commit** |
| `firestore-debug.log` | `98,627,537` | `94.1 MiB` | Yes (`*.log`) | Firestore emulator JVM log; **do NOT include in any ZIP or commit** |
| `dist/` | `~22 MB` | `22M` | Yes (`dist/`) | Reproducible build output (`node tools/build_dist.mjs --minify --check`) |
| **Subtotal Ephemeral Logs** | **`302,601,197`** | **`288.6 MiB`** | — | Held open while emulator is running; remove only after stopping emulator |

### B. Required Runtime Asset Directory (KEEP — Do NOT Delete!)

| Path | Exact Size (Bytes) | Human Size | File Count | Classification |
|---|---:|---:|---:|---|
| `fonts/` | `6,650,428` | `6.6M` | `79` | **KEEP** — Web font binaries copied into `dist/fonts/` and cached by SW |

### C. Candidate Archive / Backup / Scratch Directories (Requires Explicit Approval Before Deletion or Move to External Archive)

| Directory | Exact Size (Bytes) | Human Size | File Count | Recommended Action |
|---|---:|---:|---:|---|
| `verification-auction-live/` | `7,881,105` | `7.7M` | `54` | Move to external archive / exclude from release ZIP |
| `preview/` | `6,162,696` | `6.0M` | `41` | Review & exclude from release ZIP |
| `patches/` | `5,192,193` | `5.0M` | `1` | Historical patch archive — preserve externally before removing |
| `_old_fonts_project/` | `4,990,264` | `5.1M` | `160` | Legacy font build project — archive externally |
| `audit-shots/` | `1,378,882` | `1.4M` | `14` | Playwright audit screenshots (untracked) — keep until audit sign-off |
| `_originals/` | `1,359,970` | `1.4M` | `5` | **PRESERVE** backup originals until explicit approval |
| `taxonomy-draft/` | `1,043,977` | `1.1M` | `24` | Historical taxonomy draft — archive externally |
| `_sokohai-local/` | `975,826` | `1008K` | `17` | Local scratch tooling — review before removal |
| `_audit-preview/` | `363,992` | `368K` | `3` | Earlier audit preview output — exclude from ZIP |
| `Claude outputs/` | `336,766` | `336K` | `1` | Prior review output — archive externally |
| `_MABADILIKO/` | `272,209` | `276K` | `5` | Swahili change notes — preserve in archive |
| `patch/` | `147,248` | `152K` | `2` | Historical patch — archive externally |
| `reviews/` | `48,111` | `56K` | `4` | Historical review notes — archive externally |
| **Subtotal Candidate Dirs** | **`30,153,239`** | **`~28.8 MiB`** | **`331`** | **0 bytes deleted pending user approval** |

### D. Loose Root Documentation / Test Logs / Diffs
- `142` matching root files totaling `304,599,973` bytes (`290.49 MiB`); subtracting the 2 emulator logs (`302,601,197` bytes) leaves **`140` loose historical `.md`/`.txt`/`.diff` files totaling `1,998,776` bytes (`1.91 MiB`)** (largest: `DIFF-vs-2e8d049.diff` `116.4 KB`, `CREATIVE-SYSTEM-FULL-TEST-LOG.txt` `66.0 KB`, `PHASE3-SERVICE-DISCOVER-TEST-LOG.txt` `65.7 KB`).
- **Recommendation:** Move historical root test logs into `docs/archive/` once cleanup scope is approved (keeps Git history intact via `git mv`).
- Also note unused HTML partial `html/14-haipay.html` remains untouched pending explicit approval.

---

## 4. `dist/` Release Build Verification (C4)

All 5 build & parity checks passed cleanly:
1. `npm --prefix functions run build:shared` → **OK** (`shared/admin-hierarchy.js` `2026-12-07.2` synced to `functions/shared/`)
2. `python3 tools/build_html.py check` → **CHECK OK** (`22` partials → `index.html`, `429,262` chars, byte-exact)
3. `node tools/build_dist.mjs --check` → **OK** (`638` public files, only public assets present, SW hash `1db590ba3187`)
4. `node tools/build_dist.mjs --minify --check` → **OK** (JS token-for-token exact match; CSS `92/92` files, `11,350` rules, `0` skeleton/semicolon diffs; SW hash `8d7ee5a99628`)
5. `SKH_BUNDLE=1 node tools/build_dist.mjs --minify --check` → **OK** (`CSS 92 → 3 tags`, `1,217 KB raw / 207 KB gz / 196 KB br`; `JS 142 → 48 tags` [`14 mod + 4 cls`], `3,284 KB raw / 855 KB gz / 786 KB br`; **`−183` HTTP requests**; SW hash `29d49f645c8e`; all 5 lazy modules present in `dist/js/app/`).

---

## 5. Git & New ZIP Archive Readiness (C5)

- **Branch:** `main` @ `c331cdd`
- **Working tree summary (`git status --short`):** `76 M` (modified tracked), `10 D` (pre-existing deleted tracked), `23 ??` (untracked — includes new hardening modules, test suites, `tools/ops/`, `docs/hardening-2026-12-07/`, `COMPLETION_AUDIT_2026-12-07.md`, `audit-shots/`).
- **Git actions taken:** **NONE** (no `git add`, `git commit`, `git tag`, or `git push`).
- **ZIP actions taken:** **NONE** (`/home/user/SokoHai_Exact_Latest_Repaired_2026-12-07.zip` untouched at `36,561,013` bytes, SHA-256 `4e6ad0f6e2665b7444dc28d257c79f2d01441055e33f44cca99fdb1d5394efc4`).
- **Ready for user approval:** After you review and approve the cleanup scope in Section 3, recommended next steps are:
  1. Logical local Git commits grouped by phase (Phase A security, Phase B perf/UX, Phase C CI/tests, Phase D ops + reports).
  2. Creating a **new** dated release archive (e.g., `/home/user/SokoHai_Hardened_2026-12-07.zip`) excluding `node_modules/`, `functions/node_modules/`, `.git/`, `dist/`, `firebase-debug.log`, `firestore-debug.log`, and approved archive folders — **never overwriting** the prior ZIP.
