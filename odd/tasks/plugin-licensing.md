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
- [x] P1 Vendor crypto libs (pinned + checksums) and license-config.js
- [x] P2 panel/license.js core (signing, lease verification, state machine) with node tests
- [x] P3 Server CORS for panel origin (if needed) with tests
- [x] P4 Panel UI + gate in app.js + CSP + manifest/index wiring
- [x] P5 Docs: plugin test guide (Spanish) + integration notes (push done by parent)

## Route declaration
P1-P5: delegated direct (one writer; trigger: 2+ non-trivial files).

## Progress / evidence
- P1: tweetnacl 1.0.3 (nacl-fast.min.js) + js-sha256 0.11.0 vendored via `npm pack --ignore-scripts` in node:20-alpine; sha256 recorded in panel/vendor/README.md and re-verified after resume (shasum matches). No ES6 arrows/let/const/class found; both attach to global (nacl/sha256). Commit: c81da8e
- P2: RED observed (tests/license.test.cjs failed: module panel/license.js missing), then GREEN. Docker node:20-alpine `node --test tests/*.test.cjs`: 118 tests, 118 pass, 0 fail (30 in license.test.cjs). Canonical/Ed25519/device-id vectors computed with license-server/app/security.py in the test container. Commit: 78ad975
- P3: RED (7 failed in license-server/tests/test_cors.py), then GREEN: `docker compose run --rm test` 128 passed. CORS needed in principle (file:// -> Origin null + custom headers = preflight); whether CEP 7 enforces it is UNVERIFIED. app/cors.py, CORS_ALLOW_ORIGINS (default null, wildcard rejected). Commit: a313770
- P4: RED (10 of 12 new tests failing: license-ui.js missing, no gate), then GREEN: node --test tests/*.test.cjs in docker: 130 tests, 130 pass. Files: panel/license-ui.js (view + allow/blocked), index.html (nav Licencia, view, scripts, CSP connect-src), app.js (gate in call() after busy check; gate disabled if SFLicense* absent so legacy tests are unaffected). NOT verified in Illustrator. Commit: 2490298
- P5: docs/PRUEBA-LICENCIA-PLUGIN.md + README licensing section. Final: panel `node --test tests/*.test.cjs` 130/130 pass; server pytest 128 passed. Commit: a68ec8f
