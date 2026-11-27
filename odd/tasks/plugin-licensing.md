# Feature: plugin-licensing (license activation inside the SubliFlow CEP panel)

Branch: feat/license-server (same branch as the server; user asked to push it to update the other machine).
TDD: enabled (Strict TDD). Runners: panel/core `node --test tests/*.test.cjs` inside Docker (node:20 image; never on host);
server `docker compose run --rm test` in license-server/.
Target: Illustrator CC 2017 / CEP 7 (ES5 in panel, ES3 in ExtendScript), Windows. Node is NOT enabled in the panel.

## Design (approved by user 2026-11-27)
- panel/license.js (UMD, ES5): device Ed25519 keypair (tweetnacl), request signing (canonical string identical to
  license-server/app/security.py), lease verification with pinned public keys, offline window, clock rollback, states:
  valid / valid_offline / expired / invalid / service_unavailable / not_activated.
- panel/license-config.js: API base URL (placeholder until tailnet name known) + pinned public keys (kid k4374a663).
- Vendored, pinned, integrity-checked: tweetnacl, js-sha256 (obtained via npm inside a container).
- UI "Licencia": activate, status/expiry, deactivate this device, clear messages.
- Gate in app.js call(): block NEW operations only; never block open/save/export/status/validate/return; in-flight
  operations finish; never delete files or close Illustrator.
- CSP: connect-src only for the API origin. Server: CORS for the panel origin if needed (tested).

## Tasks
- [ ] P1 Vendor crypto libs (pinned + checksums) and license-config.js
- [ ] P2 panel/license.js core (signing, lease verification, state machine) with node tests
- [ ] P3 Server CORS for panel origin (if needed) with tests
- [ ] P4 Panel UI + gate in app.js + CSP + manifest/index wiring
- [ ] P5 Docs: plugin test guide (Spanish) + integration notes; push branch

## Route declaration
P1-P5: delegated direct (one writer; trigger: 2+ non-trivial files).

## Progress / evidence
(none yet)
