# Feature: admin-web (private license administration UI)

Branch: feat/license-server. Local implementation first; deploying to srv01 needs separate owner approval (sudo, Tailscale Serve).
TDD: enabled (user setting: Strict TDD). Runner: `docker compose --profile test run --rm test` in license-server/ (pytest in container; no host installs).
Delivery strategy: ask-on-risk. Forecast: ~1200 authored lines across 4 tasks (exceeds 400: chain strategy to be asked before PR; work-unit commits per task meanwhile).

## Objective
A friendly, Spanish, private web UI so the owner can run the business without SSH/CLI: customers, licenses, verified payments,
renew/suspend/revoke, release devices (PC change), audit log. Reuses the existing domain layer (app/licenses.py, app/audit.py).

## Problem / why
Today every operation is `docker compose run --rm admin ...` over SSH with sudo. Error-prone and not usable by a non-technical operator.

## Scope
In: separate ASGI app `app.admin_web` (own container), server-rendered HTML (Jinja2 autoescape), no external CDN/JS frameworks,
auth, CSRF, audit attribution, compose service, docs, password-hash CLI helper.
Out: public exposure (never routed through cloudflared), payment gateway, customer self-service, email sending, multi-admin roles.

## Security constraints (non-negotiable)
- Never reachable from the internet: container binds 127.0.0.1:8081 only; exposed solely via Tailscale Serve (tailnet). Not in the cloudflared ingress.
- Layered auth: (1) `Tailscale-User-Login` header must be in `ADMIN_ALLOWED_LOGINS` (Serve sets/strips it); (2) admin password
  (scrypt hash from `ADMIN_PASSWORD_HASH_FILE`) -> session cookie signed with secret from `ADMIN_SESSION_SECRET_FILE`
  (HttpOnly, Secure, SameSite=Strict, idle timeout); login rate limit + lockout.
- CSRF token on every POST; security headers (CSP default-src 'self', frame-ancestors 'none', Cache-Control no-store, Referrer-Policy no-referrer).
- APP_ENV=prod refuses to start without password hash, session secret (>=32 bytes) and non-empty allowed logins.
- Full license key shown ONCE at issuance, never stored/logged/re-displayed (only key hint). No secrets in Git, images or examples.
- Every mutation audited with actor = Tailscale login.
- The public API container must not import/serve admin routes.

## Tasks
- [x] A1 Auth foundation: config, identity allowlist, password hash helper CLI, sessions, CSRF, lockout, security headers, prod guard, login/logout pages.
- [x] A2 Read views: dashboard (counts, expiring in 14 days, recent audit), customers list/detail, licenses list (filter/search) and detail (devices/activations, payments), audit log, plans.
- [x] A3 Actions: add customer, issue license (key shown once), register verified payment, suspend/reactivate/revoke (confirm step), release activation (PC change).
- [x] A4 Deploy assets: compose service `admin-web` (127.0.0.1:8081, read-only fs, cap_drop, healthcheck, log rotation, shared volumes), srv01 override, docs (operator guide in Spanish + deploy steps incl. Tailscale Serve port proposal) — NOT executed on the server.
- [x] A5 Regenerate key: rotate the key of an existing license (same license, plan, expiry, payments, activations); new key shown once; old key stops working immediately; audited; available in admin web (confirm step) and admin CLI. Added 2026-12-04 at owner request (lost keys cannot be recovered by design).

## Route declaration
A1-A5: delegated direct (one writer; trigger: 2+ non-trivial files, preparation reading of 4+ files).

## Acceptance criteria
- All existing tests still pass; new tests cover auth layers, CSRF, lockout, key-shown-once, audit actor, prod guard, each action.
- Manual local run: login and every action work in a browser against a throwaway DB.

## Progress / evidence
- A1 RED: `docker compose --profile test run --rm test` -> ImportError loading conftest (app.admin_web.passwords missing). GREEN: 156 passed (existing 123 + 33 new auth tests). Commit 1a9008c.
- A2 RED: 12 failed, 1 passed (tests/test_admin_web_views.py before views existed). GREEN: 169 passed. Commit 29aba12.
- A3 RED: 34 failed (tests/test_admin_web_actions.py before actions existed). GREEN: 203 passed. Key-once covered by DB/caplog/page scans plus replay-token test. Commit 3fd28a3.
- A4 RED: 4 failed (compose/srv01/docs tests). GREEN: 208 passed. Local smoke (throwaway project admin-smoke, torn down with down -v): no header -> 403, foreign login -> 403, header without session -> 303 /login, security headers present, /health ok, container healthy. Nothing run on the server.

- Parent spot check: `docker compose --profile test run --rm test` -> 208 passed.
- Parent local walkthrough (throwaway project `admin-walk`, dev, real container, curl with cookies): wrong password 401; login 303 -> dashboard 200;
  add customer 303; issue license 200 with key shown once (SUBF-H01H-…RPBM); replayed POST 303 `duplicate_issue` with no key; POST without CSRF 403;
  licenses list shows no full key; container logs contain no key. Payment/suspend/revoke/release covered by TestClient tests only.

- Deployed to srv01 2026-12-04 (owner-authorized sudo): pre-deploy DB backup license-20261204T220804Z.db; image prod 124e22635744 (old prod kept as :prev 952c64e8b9c1);
  secrets admin-password-hash (owner typed via read -rs, hash validated) + admin-session-secret (10001, 0400); admin-web.env allowlist = owner's single tailnet login;
  `up -d --no-deps admin-web` (api/cloudflared not recreated); `tailscale serve --bg --https=8443 http://127.0.0.1:8081` (tailnet only).
  Checks: on-server /health ok, no Tailscale header 403; from owner Mac via tailnet /login 200, / 303 -> /login; public licencias.sublimrebirth.com/login and /customers 404.
  Pending: owner browser login + first real action.

- A5 RED: 7 failed, 210 passed (new regenerate-key tests in tests/test_admin.py and tests/test_admin_web_actions.py before implementation). GREEN: 217 passed (208 + 9 new incl. 1 parametrized CSRF case). Commit 58c62b2.
  Activations survive rotation: renew/status/deactivate authenticate by device proof + activation id (service._own_activation), never the license key; only activate uses the key. Not deployed to srv01.

- A5 deployed to srv01 2026-12-04 (owner-authorized): backup license-20261204T223825Z.db; image prod c8f248e6c990 (prev 124e22635744); only admin-web recreated (api/cloudflared untouched, API code unchanged). Checks: health ok, no header 403, tailnet /login 200, public /login 404, public /health 200, healthcheck healthy.

## Next step
Owner logs in at :8443 and confirms. Chain strategy for PR still to be asked.
