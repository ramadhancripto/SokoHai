# SokoHai — WebRTC TURN/NAT connectivity: implementation report

Date: 2026-12-03 · Scope: **local development only** · Gate 1 (Firestore) untouched.

**Headline:** TURN is now configurable from the environment, both existing calling engines share one
ICE layer, and a call can no longer *appear* connected when no media is flowing. Everything that can
be proven without a TURN server and a second network has been proven locally. **TURN/NAT traversal
itself is NOT verified** — see §7.

---

## 1. What existed before (inspection result)

Two independent WebRTC implementations, both pre-existing and both preserved:

| Engine | File | Signalling | ICE before this change |
|---|---|---|---|
| 1:1 audio/video calls | `js/app/105-calls.js` (742 lines, IIFE, `window.skhChatCall`) | `calls/{id}` (Firestore) **or** BroadcastChannel fallback | `window.SKH_CALL_ICE` or Google STUN. **No TURN.** `iceTransportPolicy` unset. |
| Live commerce mesh | `js/app/125-live-video.js` (457 lines, ES module, `MeshRtcProvider` + `SfuRtcProvider` stub) | `live_sessions/{sid}/rtc/{uid}` | its own `iceConfig()`: `SKH_ICE` → `<meta skh-ice>` → Google STUN (non-localhost) → none. **No TURN reached in practice.** |

Connection handling before this change, verbatim problem list:

1. `pc.onconnectionstatechange` only — no `iceConnectionState` fallback, no ICE restart.
2. `connectionState === 'connected'` immediately meant "connected" in the UI **and started the call
   timer** — even if `ontrack` never fired or zero RTP was received. That is the false-success path
   requirement 8 names.
3. `disconnected` set "Muunganisho unadhoofika…" and then **waited forever**; no escalation, no retry.
4. `failed` hung up after 1.6 s with a generic TURN hint — no attempt to recover.
5. Live: `ontrack` and `connected` both forced `status:'live'`, and the answer being applied also set
   `'live'` regardless of media.
6. ICE servers were read **once at module load** in the live engine, so a config injected later never
   applied.

## 2. Architecture decision — one shared layer, still two engines

`js/app/104-ice-connect.js` (new, 400 lines) is **infrastructure**, not an engine. It owns exactly
three things and nothing else:

```
configuration   skhRtc.config() / iceServers() / describe()
media truth     skhRtc.probeMedia(pc) / createMonitor(pc, opts)
negotiation     skhRtc.shouldApplyAnswer() / shouldApplyReoffer()
```

Both engines call into it; neither was forked, wrapped in a second provider, or replaced. The
provider abstraction in `125-live-video.js` (`MeshRtcProvider` / `SfuRtcProvider`) and the entire UI,
signalling schema and Firestore documents are untouched — **no new collection, no rule change.**

## 3. Files changed

| File | Status | Change |
|---|---|---|
| `js/app/104-ice-connect.js` | **new** | Shared ICE config + media-truth monitor + negotiation helpers (no engine) |
| `js/app/104-ice.env.example.js` | **new** | Committed template, **no credentials** |
| `tools/gen_ice_env.mjs` | **new** | Generates the git-ignored `js/app/104-ice.env.js` from env vars |
| `tools/test_ice_connect.mjs` | **new** | 72 regression assertions (config, media gate, retry, negotiation, wiring, generator) |
| `docs/rtc/TURN-AND-NAT-VERIFICATION.md` | **new** | Exact two-device procedure + sign-off block |
| `docs/SOKOHAI_WEBRTC_TURN_NAT_REPORT.md` | **new** | This report |
| `SokoHai-RTC-NAT-20261203.zip` (workspace root, outside the repo) | **new** | GitHub package: complete files + `CHANGES-RTC-NAT.patch` (verified to apply cleanly to `bf3787c`) + `README-INSTALL.md` |
| `js/app/105-calls.js` | modified | `rtcConfig()` from `skhRtc`; monitor replaces `onconnectionstatechange`; caller ICE restart with re-offer; callee answers re-offers; diagnostics API; ephemeral-credential refresh |
| `js/app/125-live-video.js` | modified | `rtcCfg()` per connection (no stale-at-load ICE); monitor for host (`send`) and viewer (`recv`); host restart re-offers; viewer accepts re-offers; no `'live'` on ontrack alone; monitors stopped on teardown |
| `index.html`, `html/21-scripts.html` | modified | Load `104-ice-connect.js` before 105/125 (byte-exact rebuild verified) |
| `.gitignore` | modified | `js/app/104-ice.env.js` |

Nothing else was touched: no Firestore rules, no functions, no payment/wallet/escrow code, no
existing test was modified or weakened.

## 4. Behaviour added

**Configuration (env-based, no hardcoded credentials).** Precedence:
`window.SKH_ICE_CONFIG` (generated or fetched) → `window.SKH_ICE` → `<meta name="skh-ice">` →
`window.SKH_CALL_ICE` → default. Default is *no* STUN on localhost (offline-safe) and Google STUN on a
public host, switchable with `SKH_RTC_DEFAULT_STUN=always|never|auto`. Validation drops malformed
URLs, strips unknown fields, and refuses `turn:`/`turns:` entries without credentials unless asked.
`relay` policy without a TURN server is downgraded to `all` (it would otherwise black-hole every call).
`describe()` prints counts/hosts/policies and **never** a username or credential.

**Media truth.** `createMonitor()` polls `getStats()`; `'connected'` is emitted only after
`inbound-rtp.packetsReceived > 0` (receive role) or `outbound-rtp.packetsSent > 0` (send role).
A peer that reports `connectionState:'connected'` while no RTP moves is reported as
`failed:no-media` after `mediaReadyTimeoutMs` (12 s default) and the UI says
"Simu imeunganishwa lakini sauti/kamera haipiti — mtandao huu unahitaji TURN relay."
The call timer starts only on a verified `connected`.

**Retry / recovery.** `disconnected` is tolerated for 5 s, then one ICE restart; `failed` triggers a
restart immediately; at most 2 restarts with backoff; then an explicit `failed` and a clean hang-up.
In the calls engine a restart is a **re-offer through the existing `calls/{id}` document** (the callee
answers in place) — no new document and no rule change. Only the caller initiates; the callee's
refused restart does not kill a call that is being renegotiated by the peer. Duplicate
`connectionstatechange`/`iceconnectionstatechange` events for the same transition are de-duplicated
(this was a real defect caught by the new suite: one `disconnected` was spending two restarts).

**Live engine specifics.** Host uses `mode:'send'` and re-offers to `live_sessions/{sid}/rtc/{vid}` on
restart; the viewer uses `mode:'recv'`, accepts a re-offer (host restart) and ignores replays. Viewers
no longer become `'live'` merely because a track object arrived. Monitors are stopped on
`dropViewer`, viewer detach and full teardown, so no timers leak.

**Diagnostics.** `skhCall.diagnostics()` / `skhRtcDiagnostics()` return state, monitor state, restart
count, last stats and the sanitised RTC summary — paste-ready for a bug report.

## 5. Tests

`node tools/test_ice_connect.mjs` → **72 passed, 0 failed**, exit 0. Sections:

1. Config precedence (5 sources), validation, TURN-without-credentials, relay-policy safety,
   credential redaction, explicit-but-unusable config not silently becoming Google STUN.
2. `probeMedia` for receive/send, Map/plain-object stats, missing `getStats`.
3. **False-success prevention**: connected + zero RTP → never `connected`, ends `failed:no-media`;
   media → `connected` after `verifying-media`.
4. Disconnected → exactly one restart → recovered; restart budget exhausted → `failed`; restart
   refused → explicit `failed` (no stuck `connecting`); `stop()` closes cleanly.
5. Re-offer / re-answer helpers (replay and wrong-state cases).
6. Wiring: both engines use `skhRtc`, keep their public APIs and provider abstraction, no third
   engine, no hardcoded credential, both HTML entry points load the shared module first.
7. `gen_ice_env.mjs` refuses TURN URLs without credentials (exit 1, no file written), writes mode
   `0600`, never prints the secret; `.gitignore` covers the generated file.

Also run, unchanged and still green: `python3 tools/build_html.py check` → **CHECK OK** (the two HTML
files rebuild byte-exactly).

**Not run in this session:** the Playwright call leg (`tools/test_calls_video_leg.mjs`) — this sandbox
had no `node_modules`/Chromium and no emulator available at implementation time. It is *not* reported
as passing. Command in `docs/rtc/TURN-AND-NAT-VERIFICATION.md` §6.

## 6. Verification classification (strict)

| Claim | Status |
|---|---|
| ICE configuration is env-driven and credential-free in git | **Locally verified** (unit + generator tests) |
| No call can display "connected" without RTP | **Locally verified** (simulated stats, deterministic) |
| ICE restart / re-offer recovery logic | **Locally verified** (simulated peer) |
| Both engines wired, load order correct, no duplicate engine | **Locally verified** (static assertions + HTML check) |
| Real browser call still works end-to-end | **NOT verified after this change** — needs Playwright/emulator run |
| Media traverses a real TURN relay | **NOT verified** — requires a TURN server |
| Two physical devices on different networks | **NOT verified** — requires the §4 procedure |
| Production deployment / hosting | **Not performed** (out of scope by instruction) |

## 7. Remaining external dependencies

1. A TURN server with 3478/udp, 3478/tcp, 5349/tcp reachable publicly (owner).
2. Credentials, preferably short-lived via an endpoint (`SKH_ICE_CONFIG_URL`).
3. An HTTPS origin for the two-device test (phones refuse `getUserMedia` on plain HTTP non-localhost).
4. Two devices on genuinely different networks.
5. The Playwright + emulator environment to re-run the call leg.

## 8. Safety / boundaries honoured

No deploy of Functions/Hosting/Netlify; no production credentials or config touched; `firestore.rules`
not modified (md5 `0b1364a10a5c46d524f76c2878a05f12`, unchanged); no payment/wallet/escrow code; no
existing test weakened or deleted; **no Git write of any kind** (`status`, `show`, `diff`, `rev-parse`
only). This change is additive (6 new files) plus five targeted edits, and `git status` shows them
alongside the pre-existing dirty tree rather than replacing it.

Tree state at hand-off: `bf3787c`, 136 porcelain entries (50 modified / 76 untracked / 10 deleted) —
the 10 pre-existing `taxonomy-draft/out/*` deletions are intact. Recorded earlier in the engagement
was 138 entries (55 modified / 73 untracked); the sandbox was re-provisioned between sessions (its
`node_modules` and the local emulators were gone at implementation time), so the owner should run
`git status` once and confirm nothing of their own was lost. No file was deleted by this work.

SokoHai is **not** TURN/NAT-verified and not launch-ready.
