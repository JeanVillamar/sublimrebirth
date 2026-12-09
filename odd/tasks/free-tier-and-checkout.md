# Feature: free-tier-and-checkout (free plan with daily quota, downloads, payments)

Branch: feat/free-tier (from main efa3d0b). Owner delivery habit: work-unit commits, then fast-forward main on request.
TDD: enabled (user setting: Strict TDD). Runners: server `docker compose --profile test run --rm test` (license-server/);
panel `docker run --rm -v "$PWD":/w -w /w node:20-alpine node --test tests/*.test.cjs` (repo root).
Delivery strategy: ask-on-risk (forecast > 400 lines; owner fast-forwards main, no PR chain so far).

## Objective
Let anyone download SublimRebirth and use a permanent free tier, and let customers pay (Polar international cards,
PayPhone Ecuador cards, manual bank transfer) to unlock paid plans, with automatic license + installer delivery.

## Owner decisions (2026-12-08)
- Free tier = option 1 + 3: **2 generations per day**, **basic functions only** (material-saving mode and custom models are paid).
  A generation counts only when applied (refund if apply fails), like the competitor; counting is server-side (needs internet).
- Billing: both auto-renew subscriptions (Polar) and one-time payment per period (PayPhone, transfer, Polar).
- Payments: Polar (international cards, MoR), PayPhone (Ecuador cards), bank transfer verified by the owner. No PayPal.
- Prices: Individual 9.99/mo 99.90/yr; Taller (3 PCs) 17.99/mo 179.90/yr; Fábrica custom. 7-day trial also offered.
- Installer example: SublimRebirth-0.9.3-Illustrator-2023-Piloto.exe (+ .sha256), built by tools/build-installer.ps1; unsigned pilot.

## Constraints
- A customer-submitted receipt never activates a license by itself; only verified gateway webhooks or the owner.
- Licensing problems never delete files, close Illustrator or block saving; only new operations are blocked.
- No designs, player names or orders sent to the server; quota calls carry only license/device/action counters.
- No secrets in Git/images/examples; gateway keys and SMTP passwords go to /etc/subliflow-license on srv01.
- Public API stays on licencias.sublimrebirth.com; admin stays tailnet-only.

## Tasks
- [x] F1 Server: `free` plan (1 PC, features {panel, daily_generations: 2, material_saving: false, custom_models: false});
      paid plans get features {material_saving: true, custom_models: true, daily_generations: null}; features in the signed lease;
      quota endpoints (device-signed): consume (idempotent request_id, returns remaining) and refund (same request_id, short window);
      day boundary America/Guayaquil; audit; tests.
- [x] F2 Panel: gate actions by lease features (paid-only actions blocked with friendly upsell), free generation flow
      consume -> apply -> refund on failure, show "te quedan N generaciones hoy", free tier requires online to generate; tests.
- [x] F3 Server: signed expiring download links (GET /v1/downloads/<token>, manifest + sha256, read-only DOWNLOADS_DIR),
      free signup (POST /v1/free/signup, one free license per email, 409 already_registered, honeypot, per-IP/email limits),
      website-only CORS (ALLOWED_ORIGINS) on /v1/free/signup and /v1/checkout/claim.
- [ ] F4 Landing (sublimrebirth.com): "Descargar gratis" form -> POST /v1/free/signup; checkout buttons (Polar links);
      success page /gracias?checkout_id={CHECKOUT_ID} polling GET /v1/checkout/claim (202 pending -> 200 key + download_url;
      410 already_claimed -> "escribe a soporte"); free plan card; honeypot field `website`.
- [x] F5 Server: Polar webhook (Standard Webhooks + legacy HMAC, replay table, idempotent by order id, POLAR_PRODUCT_MAP),
      renewals extend, refund revokes, subscription.revoked suspends, one-time key claim (AES-GCM, 24h, destroyed on reveal).
      Not yet exercised against real Polar sandbox (owner: create sandbox org/products, see license-server/docs/PAGOS.md).
- [ ] F6 PayPhone: payment confirmation -> license. (Blocked: PayPhone account + docs.)
- [ ] F7 Email delivery (license key, download link, renewal reminders) via Hostinger SMTP. (Blocked: SMTP credentials on server.)

## Route declaration
F1, F2: delegated direct (one writer each, sequential; trigger: 2+ non-trivial files, 4+ files to understand).
F3, F5: delegated direct (one writer; same triggers).

## Progress / evidence
- F1 done (commit dde77e3). Route: delegated direct, one writer. RED: 32 failed / 215 passed after tests written first
  (new tests/test_usage.py + migration expectations). GREEN: `docker compose --profile test run --rm test` -> 250 passed
  (217 existing + 33 new). Limit reached = HTTP 429 `daily_limit_reached`; endpoints POST /v1/usage/consume and /refund;
  status response gained `usage`. No audit row per generation (by design). Free license expiry = 10 years.
- F2 done (commits 87a353b license client, 7f421ca panel UI/dispatcher). Route: delegated direct, one writer. RED: license client tests
  16 failed / 0 passed (tests/license-free-tier.test.cjs), panel tests 10 failed / 2 trivially passing (tests/panel-free-tier.test.cjs)
  before any implementation. GREEN: panel suite 185 pass / 0 fail (157 existing + 28 new); server suite 250 passed.
  Gating: material saving = mode 'material' on reviewOrder/generateOrder; custom models = newModel/editModel/captureModel/saveModel/
  removeModelSize/removeModelPiece/importModel. Generation = generateOrder (host.jsx batch.render). Consume/refund/status-usage use
  the shared device-signed send() (GET query not signed). Manual Illustrator/Windows test still pending (owner).

- F3+F5 done (commits c613f24 downloads+config+compose, 180a721 polar+claim+signup, efee590 docs). RED: collection errors
  (modules/fields missing) before implementation; GREEN: `docker compose --profile test run --rm test` -> 306 passed
  (250 existing + 56 new: downloads, config, webhook, claim, signup, compose/docs). Migration 004 (polar_webhook_events,
  polar_orders, checkout_claims). Full keys never stored; claim ciphertext AES-GCM keyed from the pepper.

## Next step
F4 (landing page: free signup form, checkout buttons, /gracias success page). Owner: Polar sandbox + secrets on srv01 (PAGOS.md).
