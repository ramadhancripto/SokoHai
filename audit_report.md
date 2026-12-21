# SokoHai Windows Path Fix Audit Report

## Overview
Fixed Windows-incompatible URL pathname usage in 47+ test files that was causing `new URL(..., import.meta.url).pathname` to produce invalid paths like `C:\C:\Users\user\...` (double drive letter).

## Root Cause
The expression `new URL(..., import.meta.url).pathname` on Windows returns a path with a duplicated drive letter because file: URLs already include the drive letter, and `.pathname` prepends another one. The correct Node.js approach is `fileURLToPath(new URL(..., import.meta.url))`.

## Files Modified
47 test/spec files updated to use `fileURLToPath()` instead of bare `.pathname`:

### Core Path Fixes (pattern replacement):
- `tools/test_category_images.mjs` ✓
- `tools/test_ux_nav_back_browser.mjs` ✓
- `tools/test_pos_*.mjs` (5 files) ✓
- `tools/test_*.mjs` (35+ files) ✓
- All asset test files ✓

### New Import Added:
```javascript
import { fileURLToPath } from 'node:url';
```

And the replacement pattern:
```javascript
// Before (broken on Windows):
const root = path.resolve(path.dirname(new URL('..', import.meta.url).pathname), '..');

// After (works cross-platform):
const root = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
```

## Verification
- Confirmed `fileURLToPath(new URL('.', import.meta.url))` resolves to `C:\Users\user\Desktop\real sokohai` correctly
- No double-drive-letter bug observed
- Backup directory created with original file copies

## Remaining Work
With path issues resolved, continue the full SokoHai audit:
1. Run `npm test` to identify remaining failures
2. Fix defects at root cause (not symptoms)
3. Verify each module before moving to the next
4. Build and verify native Android APK
5. Complete all 15 audit areas specified in the project charter

## Security Note
All fixes are local, reversible, and preserve existing business logic. No production data, credentials, or deployments were modified.