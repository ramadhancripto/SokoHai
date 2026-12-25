# AUDIT — SokoHai Agent / Wakala dashboard UI (2026-12-25)

**Branch:** `feature/sokohai-agent-offline-seller-completion`
**Scope:** UI only — layout, positioning, spacing, container boundaries,
hierarchy. No change to Agent IDs, data, Firebase rules, permissions, or
business logic. No duplicate dashboard. No mock data.

---

## 1. HOW THE AUDIT WAS DONE (and why it is trustworthy)

Localhost preview is **blocked** by the environment gate
(`js/00-config.js:115` `FIREBASE_ENVIRONMENTS`), which throws
`SKH_ENV_NOT_CONFIGURED` before `window.switchMode` exists. A Playwright run
against localhost therefore produces a blank blocked page and is **invalid
evidence**.

Workaround used: `tools/_agent_layout.mjs` extracts the **real template
literal** out of `js/app/13-community.js` (and the real assist-home markup
from `js/app/31-agent-assist.js`), renders it inside the **real shell
nesting** (`.app-layout-wrapper > .app-content-main#skhMain > .scroll-content >
#dashboardViews.dashboard-view > #richDashboardContainer`), and links the
**real `css/*.css` files in the real order** taken from `html/00-head.html`.
Measurements below are therefore of shipping markup and shipping CSS.

A regression suite (`tools/test_agent_dashboard_layout.mjs`) repeats the same
measurement and asserts the contract, so the fix cannot silently regress.

---

## 2. MEASURED DEFECTS (before)

| # | Defect | Measured evidence |
|---|---|---|
| 1 | **Duplicate page title** | `SOKOHAI AGENT DASHBOARD` rendered **twice**: once in the back-button row (`<b>`) and once as the gradient hero `<h2>`. `dupTitles: ['SOKOHAI AGENT DASHBOARD','SOKOHAI AGENT DASHBOARD']` at 320 / 768 / 1280. |
| 2 | **Hero status card wraps and loses its code block** | Hero was `display:flex; flex-wrap:wrap; justify-content:space-between` with no `flex-basis`. At 320 px the "AGENT CODE" child wrapped below the title and kept `text-align:right` **inside a 111 px box sitting on the LEFT** — text visually stranded. Hero height: **209.3 px @320**, 163.2 px @390, 100 px @768. |
| 3 | **No status / verification block** | `agentData.status` was used only for branching; the approved agent saw no status, no region, no verification, no approval date. |
| 4 | **No separated "Offline Account" section** | The two member/business panels were simply the last grid in the page with no heading, no boundary, no grouping. They sat flush against the metrics grid. |
| 5 | **Mixed meaning inside one grid** | `REGISTER OFFLINE` (an action) sat inside a *metric* card; `LOGISTICS TOKENS` was a card with an action only — three different semantics in one grid. |
| 6 | **Header/title stacking conflict** | `.sticky-top-section` was `position:sticky; z-index:2050` (`css/01-core.css:204`) but overridden to `position:relative; padding-top:34px` with decorative overlays (`css/57-home-brand-header.css:31`). `ensureVisible(true)` (`js/app/61-full-system-repair.js:455`) can re-show the header ~80/300/800 ms after a mode switch, painting it over dashboard content — this is the "Offline Account section interferes with the title and top navigation" symptom. |
| 7 | **No safe-area inset** | Dashboard content started at `y = 15 px` with `body padding-top: 0`; no `env(safe-area-inset-top)`, so the back button sat at `y = 29 px` on a bare page. |
| 8 | **Clipped text on phones** | Two elements measured `scrollWidth 50 > clientWidth 46` at every width (client cards). |

Not defects (verified, so they were **not** "fixed"): no horizontal overflow
(`overflowX = 0` at 320–1440), no group overlap in the container.

---

## 3. WHAT WAS CHANGED

### 3.1 `js/app/13-community.js` — restructured approved-branch template

New **6-group hierarchy**, exactly as requested:

1. **Page title + description** — back button + eyebrow row, single `<h1>`, subtitle.
2. **Status + verification** — badge (`Approved & verified`), region, approval
   date, and the agent code as a right-aligned block on desktop, left-aligned
   on mobile. `agentData.status` is now *displayed*, not only branched on.
3. **Overview / statistics** — three metric cards (wallet, members, businesses).
4. **Agent operations + customer management** — three action cards
   (Assisted Access, Commission Wallet, Logistics Tokens).
5. **Offline Account / Offline Seller — its own section**, with heading,
   description, `REGISTER OFFLINE` button, and the two member/business panels
   inside a bordered container.
6. **Referrals & information** — referral code, commission rule, region.

Also fixed in this file:
- client card restructured from `display:flex; justify-content:space-between`
  to a **grid** (`minmax(0,1fr) auto`), so the `MANAGE` button can no longer
  collide with long names; on ≤640 px the action moves to its own row.
- duplicate `LOGISTICS TOKENS` label removed (heading vs. button).
- the `rejected` and `unknown-status` branches were rebuilt on the **same
  component set** (`.skh-agent-dash`, `.skh-agent-head`, `.skh-agent-notice`)
  instead of their own ad-hoc inline styles.

All values, IDs, `onclick` handlers, `T()` keys and the data read from
Firestore are **unchanged**.

### 3.2 `js/app/31-agent-assist.js` — second render path aligned

`window.skhAssistHome()` is a second renderer into `#richDashboardContainer`
(max-width 640 px). It had its own inline styling, no back button, and a
`1fr 1fr` grid that squeezed on phones. It now uses the same
`.skh-agent-*` classes (`.skh-agent-dash--narrow`), the same 42 px touch
target, and a real back button. **IDs and handlers unchanged.**

### 3.3 `css/93-agent-dashboard.css` — new stylesheet (new file)

Tokens come from `css/00-tokens.css` (`--skh-radius`, `--skh-radius-lg`,
`--sokohai-green`, `--sokohai-gold`, `--sokohai-text*`, `--sokohai-border`).
Breakpoints: ≤640 px (single column), ≤380 px (tighter gutters, **still two
metric columns**), 641–1099 px (tablet), ≥1100 px (desktop).

Header guard (defence in depth, both markers used because they are set at
different times):
```css
body.skh-mode-dashboard .sticky-top-section,
body.skh-mode-dashboard .bottom-area-wrapper,
body.skh-mode-dashboard #locationFilterBar { display: none !important; }

body[data-skh-view="dashboard"] .sticky-top-section,
body[data-skh-view="dashboard"] .bottom-area-wrapper,
body[data-skh-view="dashboard"] #locationFilterBar { display: none !important; }
```
`!important` is used **only** here, because the legacy inline
`display:flex` written by `applyModeUI()`/`ensureVisible()` would otherwise
win. Verified in-browser: dashboard → header `display:none`, buyer →
header `display:flex`, 142 px.

A deliberately **rejected** alternative: a `body:not(.skh-mode-buyer)` guard
was written and then removed, because before `setBodyClass()` runs the body
has neither class — that rule would have hidden the header on the buyer
marketplace for a fraction of every page load. The reason is recorded in the
stylesheet so it is not reintroduced.

### 3.4 `html/00-head.html` — link order

`css/93-agent-dashboard.css` is linked **immediately before**
`css/92-bottom-nav.css`. Nav must stay the last linked stylesheet
(`tools/test_nav_card_balance.mjs` asserts it), and the agent sheet only
styles `#richDashboardContainer .skh-agent-*`, so it needs no last-link
priority. Linking it *after* nav made that test fail — that is how the order
was settled.

### 3.5 `tools/test_agent_dashboard_layout.mjs` — new regression suite

117 assertions across 7 viewports × 3 render paths (approved / rejected /
unknown). It measures: single title, zero horizontal overflow, zero clipped
text, zero group overlap, zero empty grid tracks, 42 px touch targets,
the status-card code-box guard, 6 groups with 4 section headings, the
second render path, and the header guard (dashboard hidden / buyer visible).

---

## 4. MEASURED RESULTS (after)

| viewport | doc height | overflowX | groups | title count | clipped | overflow els | overlaps | button heights |
|---|---|---|---|---|---|---|---|---|
| 320 | 2470 | 0 | 6 | **1** | 0 | 0 | none | 42 |
| 390 | 2362 | 0 | 6 | **1** | 0 | 0 | none | 42 |
| 480 | 2248 | 0 | 6 | **1** | 0 | 0 | none | 42 |
| 768 | 1520 | 0 | 6 | **1** | 0 | 0 | none | 36/42/44 |
| 1024 | 1472 | 0 | 6 | **1** | 0 | 0 | none | 36/42 |
| 1280 | 1347 | 0 | 6 | **1** | 0 | 0 | none | 36/42 |
| 1440 | 1347 | 0 | 6 | **1** | 0 | 0 | none | 36/42 |

Status card (the defect #2 fix):
- ≤640 px: children stacked, code box **left-aligned**, full width, separated
  by a rule (`55.2 h` + `51.1 h`, `text-align:left`).
- ≥768 px: code box right-aligned in its own `auto` track (`text-align:right`).

Grid tracks after fix (defect #2, empty-track issue):
- metrics: `145px 145px` @320, `178px 178px` @390, `238.656px ×3` @768,
  `324px ×3` @1024, `372px ×3` @1280/1440 — **no `0px` track**.
- actions: `300px` @320, `366px` @390, `364px ×2` @768, `492px ×2` @1024,
  `372px ×3` @1280/1440.
- offline grid: `274px` @320, `340px` @390, `347px ×2` @768, `475px ×2` @1024.
- info: `145px ×2` @320, `178px ×2` @390, `238.656px ×3` @768.

Header guard, measured in-browser: dashboard → `display:none`, height 0;
buyer → `display:flex`, height 142 px.

---

## 5. TEST RESULTS (real runs)

| Suite | Result |
|---|---|
| `tools/test_agent_dashboard_layout.mjs` (new) | **119 PASS / 0 FAIL** |
| `tools/test_offline_seller_scope.mjs` | **100 passed, 0 failed** |
| `tools/test_pos_contract.mjs` … `tools/test_pos_offline_contract.mjs` (12 POS suites) | **all PASS** |
| `tools/test_nav_card_balance.mjs` | **52 passed, 0 failed** |
| `tools/test_chat_space_budget.mjs` | PASS |
| `tools/test_chat_layout_overflow.mjs` | PASS |
| `tools/test_chat_states.mjs` | PASS |
| `tools/test_chat_header_sides.mjs` | PASS |
| `tools/test_chat_metadata_listener_error.mjs` | PASS |
| `tools/test_android_download_ui.mjs` | PASS |
| `tools/test_android_download_banner.mjs` | PASS |
| `tools/test_android_release_verify.mjs` | PASS |
| `python3 tools/build_html.py check` | **CHECK OK — byte-exact** |

Pre-existing failures that are **not** caused by this change and were not
touched: `test_product_publish_outbox` (needs `window.showForm`),
`test_ads_outbox` (6/12), `test_admin_agent_authority` (no `functions/node_modules`),
`bottom_nav_verify` (8/12, env-gated on localhost).

---

## 6. FILES CHANGED

| File | Change |
|---|---|
| `js/app/13-community.js` | approved / rejected / unknown templates rebuilt into the 6-group hierarchy; client card → grid |
| `js/app/31-agent-assist.js` | `skhAssistHome()` rebuilt on the shared component classes + back button |
| `css/93-agent-dashboard.css` | **new** — authoritative Agent dashboard stylesheet + header guard |
| `html/00-head.html` | link `css/93-agent-dashboard.css` before `css/92-bottom-nav.css` |
| `tools/test_agent_dashboard_layout.mjs` | **new** — 119-assertion layout regression suite |
| `tools/_agent_layout.mjs` | **new** — dev harness that renders the real template with real CSS |
| `.gitignore` | ignore generated `_agent_layout*.html` |
| `index.html` | rebuilt from `html/` (byte-exact) |

Screenshots: `audit-shots/before/agent-{mobile,tablet,desktop}.png` and
`audit-shots/after/agent-{mobile,tablet,desktop}.png` (plus per-viewport
captures `audit-shots/agent-harness-*.png` and
`agent-harness-{rejected,unknown}-*.png`). `audit-shots/` is git-ignored, so
these are local artefacts, not committed binaries.

---

## 7. DELIVERY STATUS

- UI fix is a **separate commit** on
  `feature/sokohai-agent-offline-seller-completion`.
- **No push, no merge, no production deployment** — none performed.
- Push and PR remain blocked by the absent GitHub token (unchanged).
