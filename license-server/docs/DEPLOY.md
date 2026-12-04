# Deployment, operations and rollback

## Status: local only

Nothing is deployed. There is **no domain, no tunnel, no HTTPS** configured, and no remote server was touched.
The compose file binds the API to `127.0.0.1:8080`. Exposing it publicly (planned: a named Cloudflare tunnel with a
domain, TLS terminated there) is a separate, pending step. Until that exists, do not point customers at it.

The private admin web UI (separate `admin-web` service, Tailscale only) is documented in [ADMIN-WEB.md](ADMIN-WEB.md).

## Local development (Docker only; nothing is installed on the host)

```bash
cd license-server
docker compose run --rm test                    # run the whole test-suite
cp .env.example .env                            # fill in placeholders (git-ignored)
docker compose run --rm admin keys generate     # first signing key (private key goes to the license_keys volume)
docker compose up -d api                        # http://127.0.0.1:8080/health
docker compose run --rm admin customers add --name "Ana" --email ana@example.com
```

Volumes: `license_data` (SQLite DB), `license_keys` (signing private keys, 0600), `license_backups`.
The DB uses WAL, so the DB volume holds `license.db`, `-wal`, `-shm`: always back up with the provided script, never `cp`.

## Production checklist (when the time comes)

- [ ] Secrets created on the server, outside git: `/etc/subliflow-license/api.env` (0600), `/etc/subliflow-license/pepper`
      (0600, `python -c "import secrets;print(secrets.token_hex(32))"`).
- [ ] **Back up the pepper and the `license_keys` volume somewhere safe and separate from the DB backup.** Losing the pepper
      makes every issued license key unrecognizable; losing signing keys forces a key rotation (clients refetch `/v1/keys`).
- [ ] `docker compose -f docker-compose.yml -f docker-compose.prod.example.yml up -d api` (adapt the example first).
- [ ] Bind stays on `127.0.0.1`; put TLS termination (tunnel/reverse proxy) in front. Set `TRUST_PROXY=true` only when
      the proxy is the sole route to the app (otherwise `X-Forwarded-For` can be spoofed).
- [ ] HTTPS reachable only through the proxy; check `/health` from outside.
- [ ] Scheduled backups (see below) and an off-site copy.
- [ ] Test activation from a second, external machine (not done yet).
- [ ] Keep the admin CLI private: no admin HTTP endpoints exist. A future admin web UI must bind to `127.0.0.1` or a
      private network (Tailscale) only.

### Production pepper guard (`APP_ENV`)

`APP_ENV` is `dev` by default (base compose passes `${APP_ENV:-dev}`). With `APP_ENV=prod` both the API and the admin
CLI refuse to start when the pepper is missing, shorter than 32 characters, or equals the dev fallback / test pepper.
The error never prints the value. `LICENSE_KEY_PEPPER_FILE` keeps precedence over `LICENSE_KEY_PEPPER`.

## Backups

```bash
docker compose run --rm admin backup                       # -> /backups/license-<UTC timestamp>.db, integrity-checked, 14-day retention
docker compose run --rm --entrypoint sh admin scripts/backup.sh    # same, via the script
docker compose stop api
docker compose run --rm --entrypoint sh admin scripts/restore.sh /backups/license-20270115T080000Z.db
docker compose start api
```

`restore.sh` verifies the backup with `PRAGMA integrity_check`, keeps the replaced DB as `license.db.pre-restore`, and
removes stale `-wal/-shm` files. Off-site copy of `license_backups` is **not implemented**.

## Update and rollback procedure

1. `docker compose run --rm admin backup` (pre-update snapshot; check that it printed a path).
2. Build the new image (`docker compose build api`); run `docker compose run --rm test`.
3. `docker compose up -d api`. Migrations are applied on startup and on every admin run.
4. Verify `/health`, then a renew from a test device.

Migration policy: **forward-only**. Migrations are plain SQL (`migrations/NNN_name.sql`) tracked in `schema_migrations`;
they are never edited after release and never reversed. Rolling back code across a migration therefore means restoring
the pre-update DB snapshot:

1. `docker compose stop api`
2. Re-deploy the previous image tag.
3. `scripts/restore.sh <pre-update backup>` (loses writes since the snapshot: activations/renewals made after it must be
   repeated by the clients on their next renew; leases already issued stay valid).
4. `docker compose start api`.

If a release has no migrations, rollback is only step 2.

## Logging

JSON-file driver, 10 MB x 5 files. The app logs key references only (`SUBF…1234#hash8`), never full keys, signatures
or private material. Access logs are disabled.
