# SokoHai Live: TURN and SFU setup

## What ships in the checked-in web client

`js/app/125-live-video.js` defaults to `MeshRtcProvider`. Firestore carries offers, answers and ICE candidates under `live_sessions/{id}/rtc/{uid}`; it does not carry media. The host negotiates one connection per viewer. A mesh connection can use either a **direct ICE path** or a **TURN relay**. Relaying an individual peer connection does not turn the mesh into an SFU and does not reduce the number of uploads the host sends.

An **SFU** is a different topology: the publisher sends media to a forwarding service, and viewers receive media from that service. The internal `SfuRtcProvider` is a placeholder, not an integration. It reports `unavailable` and rejects with `sfu_haijaunganishwa`; the unavailable overlay has no retry action. There is no checked-in provider client or SFU token callable. The existing `liveJoin` callable handles presence and viewer count, not media admission.

The shared monitor in `js/app/104-ice-connect.js` checks outbound RTP for the host and inbound RTP for the viewer. Successful SDP negotiation, a connected ICE transport, and a track event do not mark a session LIVE. When stats or the monitor are unavailable, the connection is shown as `media-unverified`, not LIVE.

## TURN: configure and verify on authorized staging

1. Provision an approved relay and verify the UDP, TCP and TLS routes that staging is meant to support. Include relay bandwidth limits and usage monitoring.
2. Issue expiring TURN credentials server-side to authenticated, authorized staging participants. Keep provider API credentials and TURN signing secrets server-side. Do not embed long-lived TURN credentials in a JS file, HTML meta tag, test log, or repository; avoid persisting the returned short-lived credentials in browser storage.
3. Supply the short-lived ICE server entries to the shared RTC configuration before constructing peer connections, and refresh them as required for subsequent connections or restarts. Inspect `js/app/104-ice-connect.js` for configuration precedence and validation. The loopback default has no external STUN; the public-host default is STUN, not TURN. Configuration support does not establish that a staging relay or credential issuer exists.
4. In a normal staging run, record the selected candidate pair as non-relayed and observe media and teardown for the **direct** case. In a separate authorized relay-only run, verify TURN is actually configured and that the selected pair uses a `relay` candidate. Observe media and teardown again, then exercise applicable TCP/TLS fallback. The shared config can fall back from `relay` policy when no TURN servers are usable, so setting the policy alone is not evidence. Record Native WebView, verified Chrome-backed TWA, and fallback separately. Do not export raw SDP or credentials in evidence logs.

### Local ICE configuration file

`tools/gen_ice_env.mjs` can generate a git-ignored client configuration in a trusted local output directory. Before writing, it verifies POSIX `0600` or a protected owner-only Windows DACL on a staged file; it then renames that file into place rather than writing into an existing permissive file. Windows fresh output and permissive-file replacement were verified with disposable fixtures. The POSIX branch was not run in this checkpoint. Filesystem permissions do not protect values once a file is served to browsers: do not deploy this generated file with long-lived credentials or use it in place of a staging credential issuer.

## SFU: implementation required before staging acceptance

### Staging prerequisites

1. Select an authorized provider project isolated from production. Record its approved HTTPS/WSS endpoint, TLS certificate and hostname requirements, and the provider's signaling, media, firewall, and relay requirements for each test network. Do not reuse production accounts or credentials.
2. Implement the provider client adapter behind `skhLiveVideo`: join, publish, subscribe, reconnect, report media state, and release tracks, listeners, and room membership on leave, account change, or room end. The placeholder cannot be configured into a working provider.
3. Implement an authenticated server-side token issuer. Derive room and role from trusted server state, not a client's claimed role. Issue short-lived grants scoped to the provider audience, room, and participant: host gets publish-only media rights, viewers get subscribe-only rights, and neither gets administrative grants. Keep provider keys server-side. Define how expiry, refresh, reconnect, revocation, and room termination affect both new and already-connected sessions. Verify provider webhook authenticity if webhooks are used.
4. Provision one authorized test publisher, at least two authorized viewers, and a nonmember test identity on an isolated backend. For each Android path, verify the actual staging origin and backend before using test accounts. Verify bridge trust for Native WebView and TWA fallback; verify Digital Asset Links for the installed signer and actual Chrome-backed hosting for TWA. Use clean, authorized test devices and record each path independently.

### Acceptance evidence

- Observe one publisher and at least two simultaneous viewers. Record provider-side ingest and forwarding to both viewers, and correlate it with outbound publisher RTP and inbound RTP on each viewer. Record the topology and selected transport without saving raw SDP or tokens. A direct or TURN-relayed mesh call cannot pass SFU acceptance.
- Verify that nonmembers and wrong-room grants cannot join, viewers cannot publish, and expired or revoked grants cannot be used for fresh admission. Test authorized refresh/reconnect and verify active sessions follow the documented revocation policy.
- End the room and verify that forwarding stops, participants leave, and local tracks and listeners are released. Record endpoint stats, provider evidence, hosting path and outcome for Native WebView, verified Chrome-backed TWA, and TWA fallback separately.

## Current verification boundary

- **Live-video status fixture:** Runs the application facade and monitor with synthetic peers, RTP counters, and signaling. This checks state transitions, not media transport.
- **Standalone local Direct ICE: PASS.** `node tools/test_local_browser_ice_rtp.mjs` negotiated real Chromium peer connections in independent browser contexts, using synthetic audio/video sources, in-memory signaling, and no STUN or TURN. Both peers selected a nominated, successful UDP host/host pair. Over approximately two seconds each direction sent and received 101 audio packets and 31 video packets. This proves local browser Direct ICE and bidirectional RTP, not an in-app call, cross-network connectivity, or Android playback.
- **Physical Direct ICE and TURN: NOT TESTED.** No authorized relay was available for the local run. A relay test needs an isolated TURN endpoint, usable relay ports, and expiring credentials from the staging infrastructure owner, followed by selected-relay and endpoint-RTP evidence.
- **Provider-forwarded SFU: BLOCKED.** The adapter, grant issuer, and isolated provider project are not connected. No forwarding was tested. These local changes have not been deployed.
