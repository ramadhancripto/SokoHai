# SokoHai mission progress — 2026-12-16

**Not 100%.** Local + emulator work only. No production deploy, no live money, no GitHub push, no Galaxy A16 install.

## Done this round

- Account settings: Verification, password-reset email, dark mode, clear cache, backup (owner-only explanation). No fake success.
- Payment fail-closed:
  - Static contract 13/0 (`tools/test_payment_failclosed_contract.mjs`)
  - Emulator 5/0 (`tools/test_payment_failclosed_emulator.mjs`): cannot create/update paid orders; `pesapalCheckout` without keys → `PAYMENTS_NOT_CONFIGURED`; order stays `payment_pending`
  - Earlier emulator: orderWalletPay 8/0, escrow concurrency 7/0, money rules 16/0, dispute refund 7/0
  - PesaPal host guards 10/0 (sandbox `cybqa.pesapal.com` only)
- `npm test` EXIT 0 (includes new fail-closed contract)
- Firebase prod-readiness **review only**: `docs/FIREBASE-PROD-READINESS-2026-12-16.md` — no prod writes
- Native `google-services` plugin is optional so debug compile does not require the gitignored JSON

## Blocked (owner)

1. `git push origin main` — no GitHub credentials in this sandbox (do not send a PAT in chat)
2. Live/sandbox PesaPal keys on Functions — not present; checkout correctly refuses
3. `firebase deploy` / production rules / `system/launch` — owner only
4. `native-app/google-services.json` — owner only, gitignored
5. Release signing keystore
6. **APK:** Android SDK + Temurin JDK 21 installed locally; TWA `com.sokohai.app` compiled Java, then D8/`mergeExtDexDebug` stalled on this filesystem. Native module hung on first dependency merge. **No APK artifact.** Not installed on Galaxy A16 (no ADB device).
7. No production Firebase config verification against the live project (read-only repo review only)

## Do not treat as production-ready

Unpaid orders stay unpaid. Client cannot set `paymentVerified`. Group-order wallet is `server_required`. Push and APK remain owner machines.
