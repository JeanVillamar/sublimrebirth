# SublimRebirth license server

> Note: technical identifiers (`subliflow-license` compose project, image and paths, `SUBF-` key prefix, systemd units) keep the historical `subliflow` name on purpose for compatibility with existing deployments and activations. The visible product name is SublimRebirth.

Small licensing service for the SublimRebirth Illustrator panel: signed offline leases (Ed25519), device-bound activations,
SQLite (WAL), a private admin CLI. Everything runs in Docker; the host needs nothing but Docker.

```bash
cd license-server
docker compose run --rm test        # full test-suite (pytest inside the container)
docker compose up -d api            # 127.0.0.1:8080 only
```

Docs: [API](docs/API.md) - [Deploy/ops](docs/DEPLOY.md) - [Guía primeras licencias (ES)](docs/PRIMERAS-LICENCIAS.md) -
[CEP integration](docs/cep-integration.md). Reference client: `tests/sim_client.py`.

## Status

| Item | Implemented | Tested locally | Pending |
|---|---|---|---|
| Activate / renew / deactivate / status API | yes | yes (simulated client + HTTP tests) | external-machine test |
| Atomic device limits (individual 1, workshop 3), idempotent retries | yes | yes (threaded) | - |
| Ed25519 leases, kid rotation, `/v1/keys` | yes | yes | key rotation drill in production |
| Device proof of possession, nonce/timestamp checks | yes | yes | OS key protection (DPAPI/Keychain) and client-side hardening |
| Rate limiting and lockout (in-process) | yes | yes | shared limiter if more than one replica |
| Admin CLI (customers, licenses, payments, keys, audit, backup) | yes | yes | admin web UI deploy (see below) |
| Private admin web UI (Spanish; `app.admin_web`, [docs/ADMIN-WEB.md](docs/ADMIN-WEB.md)) | yes | yes (auth, CSRF, actions, audit) | NOT deployed; binds 127.0.0.1:8081, Tailscale Serve only |
| Online payments (Polar webhook, one-time key claim), signed installer downloads, free signup ([docs/PAGOS.md](docs/PAGOS.md)) | yes | yes (signature, idempotency, claim, downloads, signup) | NOT run against real Polar; NOT deployed |
| Backup / restore with integrity check, 14-day retention | yes | yes | off-site backups, scheduled job |
| Docker compose (dev) and prod override example | yes | config only | real production deployment |
| Remote smoke script (`scripts/smoke_remote.py`) | yes | yes (local uvicorn only) | NOT yet run against the server |
| Remote deploy, domain, HTTPS via named Cloudflare tunnel | no | no | pending |
| CEP panel integration (JS client) | notes only | simulated in Python | pending; Ed25519 availability in CC 2017 unverified |

Not done on purpose: no payments integration, no customer self-service, no admin endpoints on the public API (the admin web UI is a separate, private app), no MySQL (SQLite WAL on a
named volume is enough for one small instance).

## Layout

`app/` service code, `migrations/` forward-only SQL, `scripts/` backup/restore, `tests/` pytest suite and simulated client,
`docs/` documentation. Secrets (`.env`, `*.key`, `data/`) are git-ignored; nothing secret is committed or baked into the image.
