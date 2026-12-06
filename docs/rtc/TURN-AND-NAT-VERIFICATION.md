# SokoHai — TURN / NAT verification (two real devices, two networks)

**Status of this document: NOT PERFORMED.** Nothing in this file has been executed. It records
exactly what has to be done, by whom, and what result counts as a pass. Until it is signed off,
SokoHai's cross-network calling must be described as *implemented but unverified*.

Companion: `docs/SOKOHAI_WEBRTC_TURN_NAT_REPORT.md` (what changed) · `docs/live/TURN-SFU-SETUP.md`
(live-commerce specifics).

---

## 1. Implemented vs merely assumed

| Item | State | Evidence |
|---|---|---|
| Shared ICE config layer (`js/app/104-ice-connect.js`) | **Implemented + unit-tested** | `node tools/test_ice_connect.mjs` |
| Env-derived TURN config, no credentials in the repo | **Implemented + tested** | `tools/gen_ice_env.mjs`, `.gitignore` entry |
| Legacy config paths (`SKH_ICE`, `SKH_CALL_ICE`, `<meta name="skh-ice">`) | **Preserved** | same suite |
| Media-truth gate (no "connected" without RTP) | **Implemented + unit-tested** | suite §3 |
| ICE restart + re-offer/re-answer recovery | **Implemented + unit-tested** | suite §4/§5 |
| Both engines wired to the shared layer | **Implemented + asserted statically** | suite §6 |
| Browser end-to-end call (one machine, fake media) | **NOT RE-RUN after this change** — the sandbox had no Playwright/emulator at implementation time | run the command in §6 |
| A real TURN relay carrying media | **NOT VERIFIED** — no TURN server exists yet | §3–§5 |
| Two devices on two different networks | **NOT VERIFIED** | §4 |

---

## 2. What you must provide (owner)

1. **A TURN service** reachable from the public internet:
   - `turn:` on **UDP 3478** and **TCP 3478**
   - `turns:` on **TLS 5349**
   - one of: self-hosted coturn, Twilio Network Traversal, Cloudflare Calls, Metered, Xirsys, ExpressTURN.
2. **Credentials** (username + password), or a small endpoint that mints short-lived ones.
3. **An HTTPS origin** for the app. `getUserMedia` refuses to run on plain `http://` except on
   `localhost`, so `file://` and `http://192.168.x.x` are *not* valid test origins on phones.

### coturn minimum (self-hosted)

```
# /etc/turnserver.conf (excerpt)
listening-port=3478
tls-listening-port=5349
fingerprint
lt-cred-mech
realm=turn.example.com
user=skhuser:SECRET                      # static, for the first test only
# production: use-auth-secret + a /api/turn-credentials endpoint instead
external-ip=<public-ip>
min-port=49152
max-port=65535
```

Open **3478/udp**, **3478/tcp**, **5349/tcp** in the host firewall and the cloud security group.
Verify from an outside machine before blaming the app:

```
turnutils_uclient -u skhuser -w SECRET -p 3478 -v turn.example.com     # coturn tools
# or: https://icetest.info / https://webrtc.github.io/samples/src/content/peerconnection/trickle-ice/
```

If `icetest.info` shows no `relay` candidate, the TURN server — not SokoHai — is broken.

---

## 3. Inject the configuration (never commit secrets)

```bash
cd SokoHai
SKH_TURN_URLS="turn:turn.example.com:3478?transport=udp,turn:turn.example.com:3478?transport=tcp,turns:turn.example.com:5349" \
SKH_TURN_USERNAME="skhuser" \
SKH_TURN_CREDENTIAL="$TURN_SECRET" \
SKH_STUN_URLS="stun:stun.l.google.com:19302" \
node tools/gen_ice_env.mjs
# → WROTE js/app/104-ice.env.js (mode 600), git-ignored
```

Then load the generated file **before** the shared module. Add this single line to `index.html`
(and `html/21-scripts.html`) in the `<head>`, only in the TURN-enabled build:

```html
<script src="js/app/104-ice.env.js"></script>
```

Alternative (recommended for production, no secret on disk):

```js
window.SKH_ICE_CONFIG_URL = '/api/turn-credentials';   // returns {iceServers:[…]} with a short TTL
window.SKH_ICE_TTL_MS = 300000;
```

`skhRtc.ensureFresh()` is called at the start of every call and live session; when the endpoint is
down the last good configuration stays in use.

### Forcing relay (proof that TURN is really being used)

```js
window.SKH_ICE_CONFIG = {
  iceServers: [{ urls: 'turn:turn.example.com:3478', username: 'skhuser', credential: '…' }],
  iceTransportPolicy: 'relay'
};
```
Relay-only means: **if the call connects at all, the TURN server carried it.** If it fails while
plain STUN works, the TURN credentials/ports are wrong. A `relay` policy without any TURN server is
refused by the module (it downgrades to `all` instead of black-holing every call).

---

## 4. Two-device, two-network procedure

**Devices:** A = phone on **mobile data** (carrier CGNAT is the interesting case), B = laptop on a
different network (home Wi-Fi or a phone hotspot from another carrier). Different browsers are fine;
same LAN is *not* a valid test.

**Setup**

1. Serve the build over HTTPS (any static host, or `ngrok`/`cloudflared` tunnel to the local server).
2. Both devices: sign in with two different accounts that can open a 1:1 chat with each other.
3. Both devices: open DevTools/remote debugging so `skhRtcDiagnostics()` can be read.

**Checks**

| # | Step | Expected |
|---|---|---|
| 1 | On both devices, console: `skhRtcDiagnostics().rtc` | `turnUrls ≥ 1`, `withCredentials: 1`, `crossNetworkCapable: true` |
| 2 | A calls B (audio) | B rings; A shows "Inaita…" |
| 3 | B accepts | Both show **"Inaangalia sauti/kamera…"** for a moment, then the timer starts |
| 4 | During the call: `skhCall.diagnostics()` on both | `monitor: "connected"`, `mediaVerified: true`, `stats.inbound > 0` |
| 5 | `chrome://webrtc-internals` → selected candidate pair | type contains **`relay`** on at least one side (this is the actual proof) |
| 6 | Talk for 60 s | Audio both ways, no drop |
| 7 | Repeat 2–5 with video | Remote video paints (`videoWidth > 0`) |
| 8 | Negative test: stop the TURN service, start a new call | Call must **not** show as connected; within ~12 s it ends with "Muunganisho umeshindikana (NAT kali/firewall)" |
| 9 | Recovery test: start a call, then briefly break the network (airplane mode 3 s) | State shows "Muunganisho unadhoofika…", then either recovers to connected (ICE restart) or fails loudly — never a frozen timer |
| 10 | Console on both: `skhCall.state()` | after hang-up: `idle` |

Record for each run: device/browser/OS, networks (carrier + Wi-Fi SSID type), TURN host, policy
(`all`/`relay`), candidate-pair types, `skhCall.diagnostics()` output, pass/fail per row.

**Do not** count as evidence: two tabs in one browser, two browsers on one machine, the "local"
BroadcastChannel transport, or the emulator.

---

## 5. Live commerce (host → viewer)

Same rules, reached through `skhLiveVideo`:

- Host opens a live session on device A (mobile data), viewer joins from device B.
- Viewer must reach `status: 'live'` **only after** media flows (the monitor gates it).
- `chrome://webrtc-internals` on the viewer: selected pair should be `relay` when TURN-only.
- Killing the TURN server must move the viewer to `failed`, not leave it "live" with a black frame.

---

## 6. Browser end-to-end regression (single machine, fake media)

The existing Playwright leg test still covers the 1:1 call path (create → accept → connected → media
paints → hang-up). It was **not re-run after this change** in the implementation sandbox (no
Playwright/Chromium and no emulator were available); run it before any deploy:

```bash
env -u NODE_OPTIONS SKH_URL=http://127.0.0.1:5055/ SKH_FIREBASE_SDK_DIR=/home/user/fb-sdk \
    FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 \
    GCLOUD_PROJECT=demo-sokohai node tools/test_calls_video_leg.mjs
```

Expected: `RESULT: N PASS / 0 FAIL`, exit 0. This proves the refactor did not break the call leg —
it does **not** prove NAT traversal.

---

## 7. Sign-off block (fill in only with real results)

```
TURN host:                 ______________________   ports verified from outside: [ ] 3478/udp [ ] 3478/tcp [ ] 5349/tcp
Run date:                  ______________________
Device A (network):        ______________________   Device B (network): ______________________
Row 1  (config)            [ ] pass  [ ] fail        notes:
Row 2-7 (call + relay)     [ ] pass  [ ] fail        candidate pair types:
Row 8  (TURN down)         [ ] pass  [ ] fail        state observed:
Row 9  (network blip)      [ ] pass  [ ] fail        recovery observed:
Row 10 (cleanup)           [ ] pass  [ ] fail
Verdict:                   [ ] TURN/NAT VERIFIED   [ ] NOT VERIFIED
```

Only a completed block above authorises the sentence "TURN/NAT connectivity is production-verified".
