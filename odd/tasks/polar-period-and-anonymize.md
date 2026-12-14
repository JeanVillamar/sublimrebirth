# Polar period from subscription + admin "anonymize customer"

Locator: `odd/tasks/polar-period-and-anonymize.md` · Engram mirror: `odd/polar-period-and-anonymize/tasks`
Branch: `feat/free-tier` (unpushed; continues the free-tier/checkout work).

## Objective
1. A Polar purchase must record the billing period Polar actually charged, not only what the product map says.
2. The owner can honour a data-deletion request from the admin web by anonymizing a customer.

## Problem / why
- 2026-12-14: the srv01 product map had the four sandbox product IDs swapped. A "Taller mensual" purchase (17.99/mo)
  was stored with period `annual`. Expiry was still right (it uses Polar `current_period_end`), but the period label,
  payment row and one-time durations rely on the map alone. A map mistake should be caught, not silently trusted.
- The privacy policy (landing /privacidad §4 and §7) promises deletion/anonymization on request after legal retention.
  Neither the admin CLI nor the admin web can do that today.

## Scope (authorized by owner 2026-12-14)
- license-server only. No landing changes. No deploy in this feature (deploy is a separate owner-run step).

## Constraints
- Docker-first: run tests with `docker compose run --rm test` inside `license-server/`.
- Strict TDD: observed RED before implementation, then GREEN, then REFACTOR. Runner: pytest via the `test` service.
- Migrations are forward-only plain SQL; never edit released migrations (001–004 are released).
- Payments must be kept (accounting/tax); anonymization removes personal data, not financial records.
- Admin web is Spanish UI; code/comments/tests in English.
- ~400 changed lines per task is a planning heuristic only.

## Tasks
- [x] T1 Period from Polar. In the `order.paid` fulfillment, when the payload carries a subscription with
      `recurring_interval` (`month`/`year`), use it as the authoritative period. If it disagrees with the product map,
      still fulfil with Polar's interval and write an audit row (e.g. `polar.period_mismatch` with product id,
      map period, polar period) plus a WARNING log without personal data. One-time products keep using the map.
      Tests: mismatch → license/payment period follows Polar + audit row; match → no audit row; one-time → map.
- [x] T2 Anonymize customer (service + CLI). Function that, in one transaction: replaces customer name/email with
      non-identifying placeholders (unique, e.g. `anon-<public id>@invalid`), revokes every non-revoked license of
      that customer, releases its activations, clears any stored encrypted claim keys and free-signup usage that
      hold the email or its hash where applicable, keeps payments (amount/date/reference/period) and writes an audit
      row `customer.anonymized` (actor). Idempotent: second call is a no-op with a clear result. CLI subcommand
      `customers anonymize <customer>`. Tests cover all of the above, including that the same email can sign up again
      afterwards only if that is the existing rule for new customers (document the chosen behaviour).
- [x] T3 Admin web action. "Anonimizar cliente" on the customer detail page behind a confirmation page that explains
      it is irreversible (same pattern as the existing regenerate/revoke confirmations, CSRF protected, logged-in admin
      only). Tests for GET confirm page, POST success, CSRF failure, already-anonymized.
- [x] T4 Docs: `docs/ADMIN-WEB.md` (anonymize), `docs/PAGOS.md` (period source + mismatch audit + refund protocol:
      refund on the Polar order → license revoked; then cancel subscription immediately).

## Acceptance
- Full suite green in Docker; new tests prove each behaviour above.
- One Conventional Commit per task on `feat/free-tier`, ending with the Co-Authored-By trailer.

## Progress / evidence
- T1: RED 3 failed/309 passed (new tests: polar_interval_overrides..., mismatch_without_period_end..., renewal_with_polar_interval...); GREEN 312 passed (baseline 306 + 6 new). Commit: see T1 commit (feat(polar)). Route: delegated direct (single writer).
- T2: RED 9 failed/312 passed (all of tests/test_anonymize.py; AttributeError + argparse invalid choice); GREEN 321 passed. Commit: feat(customers) anonymize.
- T3: RED 6 failed/321 passed (2 CSRF/session parametrized + 4 anonymize web tests); GREEN 327 passed. Commit: feat(admin-web) anonymize.
- T4: RED 1 failed/327 passed (docs content test); GREEN 328 passed. Commit: docs(license-server) period source, refund protocol, anonymize.

## Design decisions (T2)
- Placeholder: name `Cliente anonimizado`, email `anon-<customers.id>@invalid`. The domain has no dot, so it can never pass
  `normalize_email` (signup/webhook): no real person can collide, and the pattern is the "already anonymized" marker (no migration).
- Also scrubbed: `polar_orders.customer_email` (same placeholder), activation `label` (free text such as "PC de Juan"),
  pending `checkout_claims.key_enc`, and the name in the customer's `customer.add` audit detail. Kept: payments, license/activation
  rows (revoked/deactivated), audit rows (no personal data in them), `generation_usage` (counters only, no personal data).
- Re-signup: allowed as a brand-new customer. Free signup and Polar fulfilment look customers up by email, and the old email
  no longer exists in the DB, so the existing "one free license per email" rule simply starts over. Tested for signup and purchase.
- Not covered: data already held by Polar (their dashboard) and the DB backups (age out under the backup retention).

## Next step
- Owner-run deploy to srv01 (separate step); fix the swapped product IDs in the srv01 product map.
