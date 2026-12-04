# Deployment plan: kuskatech-srv01 (private, Tailscale-only, no domain)

Status: PROPOSAL. Nothing in this document has been executed on the server. Every step that changes the server
needs explicit owner approval first. Facts about the server come from a read-only inspection on 2026-11-27.

Optional add-on (not part of the steps below): the private admin web UI `admin-web` on `127.0.0.1:8081` via a second
Tailscale Serve port. Proposed steps and rollback: [ADMIN-WEB.md](ADMIN-WEB.md). Not executed.

## Scope

- Run the license API as its own Compose project (`name: subliflow-license`) on the server.
- API bound to `127.0.0.1:8080` only. HTTPS for testing via Tailscale Serve (reachable inside the tailnet only).
- No public exposure, no DNS, no Cloudflare tunnel, no UFW change, no SSH/Tailscale daemon change.
- Existing containers (`kuskatech-landing`, `kuskatech-quick-tunnel`) and their config are not touched.

## Verified facts that shape the plan

- Ports in use: 22, 8000 (landing, loopback), 20241 (cloudflared metrics), 40601 (loopback). 8080 is free.
- Docker has no user-defined networks or volumes; our project creates its own (`subliflow-license_*`).
- `jean` runs Docker with `sudo` (not in the docker group, by policy).
- No backups exist yet; only the internal NVMe is present (no external disk seen). A backup on the same disk
  protects against mistakes, not against disk failure or theft.

## Layout on the server

| Path | Owner / mode | Content |
|---|---|---|
| `/opt/kuskatech/clients/subliflow-license/` | `jean` | copy of `license-server/` (no `.env`, no tests data) |
| `/etc/subliflow-license/pepper` | `10001:10001`, 0400 | generated on the server, never printed |
| `/etc/subliflow-license/api.env` | `root`, 0600 | non-secret settings only |
| `/opt/kuskatech/backups/subliflow-license/` | `10001:10001`, 0750 | DB backups (bind mount) |
| Docker volumes `license_data`, `license_keys` | managed by Docker | DB and signing private keys |

Note: the container runs as uid 10001. A root-owned 0600 pepper would be unreadable by the app, so the pepper
file is owned by 10001 with mode 0400.

## Compose override for this server (`docker-compose.srv01.yml`)

```yaml
services:
  api:
    image: subliflow-license:prod
    env_file: [/etc/subliflow-license/api.env]
    environment:
      LICENSE_KEY_PEPPER_FILE: /run/secrets/license_key_pepper
    secrets: [license_key_pepper]
    volumes:
      - license_data:/data
      - license_keys:/keys
      - /opt/kuskatech/backups/subliflow-license:/backups
  admin:
    image: subliflow-license:prod
    env_file: [/etc/subliflow-license/api.env]
    environment:
      LICENSE_KEY_PEPPER_FILE: /run/secrets/license_key_pepper
    secrets: [license_key_pepper]
    volumes:
      - license_data:/data
      - license_keys:/keys
      - /opt/kuskatech/backups/subliflow-license:/backups
secrets:
  license_key_pepper:
    file: /etc/subliflow-license/pepper
```

`api.env` (no secrets): `APP_ENV=prod` (the app and admin CLI refuse to run with a missing, <32 char or dev/test pepper), `TRUST_PROXY=false`, `LOG_LEVEL=INFO`, `LEASE_TTL_SECONDS=604800`.
Keep `TRUST_PROXY=false` until a real reverse proxy/tunnel is the only route to the app.

## Steps (each needs approval; S = needs sudo)

1. Copy sources: `rsync` over SSH of `license-server/` (excluding `.env*`, `data/`, `*.key`) to
   `/opt/kuskatech/clients/subliflow-license/`. Writes only inside `/opt/kuskatech/clients/`.
2. (S) Create `/etc/subliflow-license/`; generate the pepper with `openssl rand -hex 32` directly into the file
   (never echoed); write `api.env`; set owners and modes as in the table.
3. (S) `mkdir` the backup directory with owner 10001.
4. (S) Build: `docker build --target runtime -t subliflow-license:prod .` (pulls `python:3.12-slim` and pip packages
   from the internet, outbound only).
5. (S) Run the test suite on the server image: `docker compose --profile test run --rm test` (optional, confirms build).
6. (S) `docker compose -f docker-compose.yml -f docker-compose.srv01.yml run --rm admin keys generate`.
7. (S) `docker compose -f docker-compose.yml -f docker-compose.srv01.yml up -d api`; check
   `docker inspect --format '{{.State.Health.Status}}'` and `curl -s http://127.0.0.1:8080/health`.
8. Tailscale Serve (changes Tailscale config, additive and reversible): requires HTTPS certificates enabled in the
   tailnet admin console (owner action). Then `sudo tailscale serve --bg --https=443 http://127.0.0.1:8080`.
   Privacy note: the `*.ts.net` hostname of the server appears in public Certificate Transparency logs.
9. Backup timer (S): a systemd service+timer running `docker compose ... run --rm admin backup` daily, logging to
   the journal. Separate step to copy `pepper` and the `license_keys` volume (encrypted) - see open decisions.
10. External test: from the MacBook run the remote smoke script inside the runtime image (nothing installed on the
    host). Put the key in an env var to keep it out of shell history:
    `read -s SMOKE_LICENSE_KEY; export SMOKE_LICENSE_KEY`, then
    `docker compose run --rm -e SMOKE_LICENSE_KEY --entrypoint python admin scripts/smoke_remote.py --base-url https://kuskatech-srv01.<tailnet>.ts.net`.
    It checks health, published keys, activate (lease signature, device binding, expiry), idempotent re-activate, renew,
    status and deactivate (always attempted, so a failed run does not hold a seat), prints a PASS/FAIL table and exits
    non-zero on failure. Network errors and 5xx are reported as `service_unavailable`, distinct from API error codes.
    Status: implemented and tested locally only; NOT yet run against the server. Use a dedicated test license.
    Then a restore drill on the server.

## Rollback

- Stop the app: `docker compose -f ... down` (volumes are kept; never `-v`).
- Remove the Serve mapping: `sudo tailscale serve --https=443 off` (only this mapping; no `reset`).
- Remove files: `/opt/kuskatech/clients/subliflow-license/` and `/etc/subliflow-license/` only after a final backup.
- Nothing of the existing landing or tunnel is changed at any step, so nothing needs reverting there.

## Risks and limits

- Tailscale Serve is reachable only by devices in the tailnet; this does not prove public reachability.
- Single host, single disk: no high availability. A power or disk failure means downtime and, without an off-site
  copy, possible loss of the pepper/keys.
- Losing the pepper makes every issued key unrecognizable; losing signing keys forces a rotation.
- Recommended pre-deploy hardening (not implemented): refuse to start in production with the dev fallback pepper.

## Open decisions

1. Permission to use `sudo` with write operations for the steps above (so far only read-only was authorized).
2. HTTPS certificates enabled in the tailnet admin console?
3. Where to keep an off-site encrypted copy of pepper + signing keys (and DB backups).
4. Approve the pre-deploy hardening (dev-pepper guard) and the remote smoke script as extra tasks.
