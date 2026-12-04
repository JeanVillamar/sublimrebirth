# Feature: license-server (SublimRebirth commercial licensing service)

Branch: feat/license-server. Local-only first delivery; no remote deploy, plugin untouched.
TDD: enabled (user setting: Strict TDD). Runner: `docker compose run --rm test` (pytest inside container; no host installs).
Stack: Python 3.12 + FastAPI + SQLite (WAL) + Ed25519 (cryptography). Delivery strategy: ask-on-risk.

## Scope
Local service + simulated client + docs. NOT: remote deploy, DNS, tunnels, plugin edits, payments integration.

## Tasks
- [x] T1 Scaffold: Dockerfile, compose (name: subliflow-license, test profile), config via env, .env.example, healthcheck, log rotation
- [x] T2 DB + migrations (customers, plans, licenses, activations, devices, audit_log, signing_keys)
- [x] T3 Signing: Ed25519 keys with kid, lease token format, multi-key verify
- [x] T4 Activate (idempotent, atomic device limit, rate limit, key hashing)
- [x] T5 Renew / validate / deactivate (offline 7d cap, clock rollback detection, device proof-of-possession)
- [x] T6 Admin CLI: issue license, register verified payment, suspend/revoke/transfer, audit
- [x] T7 Simulated client + scenario tests (concurrency, tampered lease, wrong device, outage)
- [x] T8 Backup/restore scripts + restore test
- [x] T9 Docs: API contract, deployment/rollback, first-licenses guide, CEP integration examples
- [x] T10 Production pepper guard (APP_ENV=prod refuses missing/short/dev/test pepper; app and admin CLI)
- [x] T11 Remote smoke script scripts/smoke_remote.py (tested locally only)

## Route declaration
All tasks: delegated direct (one writer; trigger: 2+ non-trivial files).

## Progress / evidence
- T1: RED (ImportError app) -> GREEN 5 passed. Commit: see git log (feat(license-server): scaffold).
- T2: RED (collection error, no app.db) -> GREEN 13 passed.
- T3: RED (collection error, no app.signing) -> GREEN 20 passed.
- T4: RED (ImportError app.licenses) -> GREEN 45 passed (activation, limits, threads, proof, rate limit, logs).
- T5: RED (14 failed) -> GREEN 60 passed (renew, deactivate, status, clock rollback, revocation on renew).
- T6: RED (collection error, no app.admin) -> GREEN 71 passed (one test constant was mis-typed by me, fixed to the host-computed epoch). `backup` admin command wired in T8.
- T7: sim_client and its tests were written together against an already-built server, so no classic RED phase; instead a mutation check (disabling lease signature verification in the client) made 2 tests fail, then reverted -> GREEN 86 passed.
- T8: RED (collection error, no app.backup) -> 3 failures (backup copy left -wal/-shm; my retention test date was wrong) fixed -> GREEN 93 passed.
- T9: RED (5 failed: missing docs/override/pepper-file) -> GREEN 100 passed.
- Smoke (local only): runtime image built; admin keys/customer/license/backup ran in containers (read-only fs, named volumes); api answered /health and /v1/keys on 127.0.0.1:8080; `down -v` afterwards.

## Commit evidence
T1 cae05d6, T2 6863458, T3 778e8dc, T4 2eac832, T5 3341e18, T6 750945e, T7 2129f99, T8 ecbf124, T9 (docs commit, see git log).
Final: `docker compose run --rm test` -> 100 passed.
Not verified / not done: remote deploy, HTTPS/tunnel, external-machine test, CEP Ed25519 availability, off-site backups, admin web UI.

## T10 / T11 evidence
- T10: RED (8 failed: guard absent, compose/plan lacked APP_ENV) -> GREEN 109 passed. Commit 2af6833.
- T11: script written before its tests (no classic RED); mutation check instead (skip finally-deactivate and print the unmasked key) -> 3 tests failed, reverted -> GREEN 119 passed. Also ran the script inside the runtime image against an unreachable URL: reports service_unavailable. Commit: see git log (feat(license-server): add remote smoke script).
- Not verified: the smoke script has NOT been run against the server or from an external machine.
