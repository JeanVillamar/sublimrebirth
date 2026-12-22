# SublimRebirth license server - API contract (v1)

JSON over HTTP. Base path `/v1`. All timestamps are Unix epoch seconds (UTC). The server is **local-only for now**
(no domain, no HTTPS configured; see DEPLOY.md). Never send AI designs, player names or order lists: the API only
accepts the fields listed below.

Data collected: license key (only for activation), device public key, optional device label (hostname),
optional app version, timestamps. Customer name/email live only in the admin database.

## Error envelope

Every error is `{"error": {"code": "<stable_code>", "message": "<human text>", ...extra}}`.

| code | HTTP | meaning / extra fields |
|---|---|---|
| `invalid_license` | 404 | key unknown, malformed or wrong. Same response for all (no enumeration). |
| `license_expired` | 403 | `expires_at` passed. Renew by paying; admin registers payment. |
| `license_suspended` | 403 | temporarily blocked by admin; can be resumed. |
| `license_revoked` | 403 | terminal. |
| `device_limit_reached` | 409 | `max_devices`, `devices: [{label, device_id}]` (masked ids, no keys). |
| `activation_not_found` | 404 | unknown activation, deactivated, or owned by another device. |
| `invalid_signature` | 401 | missing/invalid proof headers, signature or device id mismatch. |
| `stale_timestamp` | 401 | `X-Timestamp` more than 300 s from server time; includes `server_time`. |
| `replayed_nonce` | 401 | nonce already used by this device within its TTL. |
| `clock_rollback_detected` | 409 | request time earlier than the last accepted one by > 60 s; includes `server_time`. |
| `rate_limited` | 429 | `Retry-After` header (seconds). |
| `daily_limit_reached` | 429 | free-plan daily quota used up; extra fields `limit`, `remaining` (0), `resets_at`, `resets_at_ts`. Not a license problem: keep the lease and everything else working. |
| `refund_window_expired` | 409 | the usage was consumed more than 10 minutes ago. |
| `request_refunded` | 409 | consume retried with a `request_id` that was already refunded; use a new one. |
| `usage_not_found` | 404 | refund for a `request_id` unknown to this license/activation. |
| `already_registered` | 409 | `POST /v1/free/signup`: that email already has a free license. Its key is never shown again; contact support. |
| `already_claimed` | 410 | `GET /v1/checkout/claim`: the key of this purchase was already shown once. Contact support (the owner can regenerate the key). |
| `claim_expired` | 410 | the one-time reveal window (24 h) passed; the encrypted copy was destroyed. Contact support. |
| `download_invalid` | 404 | download link tampered, not signed by this server, or pointing to a file not in the manifest. |
| `download_expired` | 410 | download link past its expiry (24 h). |
| `downloads_unavailable` | 503 | no manifest, installer missing, or its sha256 does not match the manifest. |
| `bad_request` | 422 | body failed validation. |
| `not_found` | 404 | unknown route. |
| `server_error` | 500 | unexpected failure. Clients treat any 5xx as "service unavailable". |

## Device identity and request proof

The client generates an Ed25519 keypair on first run. `device_pub` is the raw 32-byte public key, base64url (no padding).
`device_id = hex(sha256(raw public key))`.

Every `activate`, `renew`, `deactivate`, `status`, `usage/consume` and `usage/refund` request carries:

| header | value |
|---|---|
| `X-Device-Id` | device id (hex) |
| `X-Timestamp` | epoch seconds (client clock) |
| `X-Nonce` | 8-64 chars `[A-Za-z0-9_-]`, unique per request |
| `X-Signature` | base64url Ed25519 signature of the canonical string |

Canonical string (UTF-8, `\n` separators, no trailing newline):

```
METHOD\nPATH\nhex(sha256(request body bytes))\nTIMESTAMP\nNONCE
```

`PATH` excludes the query string; the body hash of an empty body (GET) is sha256 of zero bytes. Checks, in order:
required headers, timestamp skew <= 300 s, signature valid, nonce not seen (nonces are kept 15 min, then cleaned).
For `activate` the public key comes from the body; for the other endpoints it is looked up from the device registered
at activation. A device can only act on **its own** activation.

Limitation: the private key is a file on the user's disk. Someone with full local access can copy it together with the
lease. OS-level protection (for example Windows DPAPI) is pending client-side evaluation.

## Endpoints

### GET /health
No auth. `200 {"status":"ok","db":"ok"}`; `503` if the database cannot be opened.

### GET /v1/keys
No auth. `{"keys":[{"kid":"k1a2b3c4d","public_key":"<b64url>","status":"active|retired"}]}`.
Clients accept any listed kid. Retired keys stay listed until the leases they signed have expired.

### POST /v1/activate
Authorized by license key + device proof.
```json
{"license_key":"SUBF-XXXX-XXXX-XXXX-XXXX","device_pub":"<b64url>","device_label":"PC-TALLER","app_version":"0.9.1","request_id":"<uuid>"}
```
`200`:
```json
{"activation_id":"act_...","lease":"<token>","license":{"plan":"individual","plan_name":"Individual","max_devices":1,"expires_at":1800000000,"status":"active"},"server_time":1790000000}
```
Idempotency: the same device (same `device_pub`) activating again, including a retry with the same `request_id`,
returns the same `activation_id` and a fresh lease without consuming another seat. A device that was deactivated can
re-activate if a seat is free. Seat count is enforced atomically (`BEGIN IMMEDIATE` + `UNIQUE(license_id, device_id)`).
Rate limits: 10 requests/min/IP (token bucket); 5 failures per 10 min per key hash then 15 min lockout (all configurable).

### POST /v1/renew
Body `{"activation_id":"act_..."}`, device proof. `200` same shape as activate. Denied with `license_expired`,
`license_suspended` or `license_revoked` (no new lease). Renew once a day while online.

### POST /v1/deactivate
Body `{"activation_id":"act_..."}`, device proof. `200 {"activation_id":..., "status":"deactivated","server_time":...}`.
Frees the seat immediately; idempotent. Transfer to a new PC = deactivate old, activate new.

### GET /v1/status?activation_id=act_...
Device proof over an empty body. `200 {"activation":{id,status,created_at,last_renewed_at},"license":{...},"active_devices":n,"server_time":...}`.
`usage` = `{limit, remaining, resets_at, resets_at_ts}` for today (all `null` on unlimited plans).
Informational: does not issue a lease and does not refuse suspended/revoked licenses (it reports their state).

### POST /v1/usage/consume
Daily generation quota. Body (device proof as for `renew`):
```json
{"activation_id":"act_...","request_id":"<16-64 chars [A-Za-z0-9_-], client generated>","action":"generate"}
```
`action` is a whitelisted short code (`generate` for uniforms or `generate_dtf` for arranging one DTF sheet). Both use the same daily balance. DTF PNG export and reexport do not call the usage endpoint. Deploy support for `generate_dtf` before distributing the updated panel. On success for that action, `permit` is a signed authorization for the Illustrator challenge supplied as `request_id`. It expires after 90 seconds. Illustrator accepts its current challenge once, and replaying the same reservation at the API does not decrement the balance again. The license must be active, not expired/suspended/revoked and the
activation must belong to the signing device. Plans whose `features.daily_generations` is `null` (or absent) are
unlimited and nothing is counted: `200 {"allowed":true,"unlimited":true,"server_time":...}`.
For limited plans (`free`: 2/day) the server counts non-refunded usages of the **license** for the current day in
`America/Guayaquil` (midnight UTC-5, not UTC):
```json
{"allowed":true,"unlimited":false,"limit":2,"remaining":1,"resets_at":"2027-01-16T00:00:00-05:00","resets_at_ts":1800075600,"server_time":1800000000}
```
At the limit: `429` with error code `daily_limit_reached` (fields `limit`, `remaining: 0`, `resets_at`, `resets_at_ts`).
Idempotent: the same `request_id` returns the original result and never counts twice (a `request_id` that was
refunded answers `409 request_refunded`). The check-and-insert is atomic (`BEGIN IMMEDIATE`), so parallel requests
cannot exceed the limit. Consume/refund churn is capped at 10x the limit of attempts per day. Only counters are stored
(license, activation, request id, day, action, status, timestamps); no design or order data, and no audit row per call.

### POST /v1/usage/refund

When the original consume response was lost, send `cancel_pending: true` with the original request ID. A successful response cancels that ID even if the consume has yet to arrive. A delayed consume of a cancelled ID cannot debit the balance.
Body `{"activation_id":"act_...","request_id":"..."}`, device proof. Marks a consumed usage of this activation as
refunded if it was consumed within the last 10 minutes (use when applying the generation failed).
`200 {"refunded":true,"unlimited":false,"limit":2,"remaining":2,"resets_at":...,"resets_at_ts":...,"server_time":...}`.
Idempotent (a second refund returns the same success, window not re-checked). Errors: `usage_not_found` (404),
`refund_window_expired` (409). On unlimited plans: `200 {"refunded":false,"unlimited":true,...}`.

## Lease (signed permit)

Token = `base64url(payload_json) + "." + base64url(ed25519_signature)`; the signature covers the exact payload bytes.
Payload (keys sorted, compact JSON):

| field | meaning |
|---|---|
| `v` | format version (1) |
| `kid` | signing key id; look it up in `/v1/keys` |
| `license_id` | opaque license id (not the key) |
| `plan`, `features` | plan code and feature flags: `panel`, `daily_generations` (int or `null` = unlimited), `material_saving`, `custom_models`. Free: `{panel:true, daily_generations:2, material_saving:false, custom_models:false}` |
| `device_id`, `activation_id` | binding; the client must check `device_id` equals its own |
| `issued_at`, `not_before` | server time at issue |
| `lease_expires_at` | `min(issued_at + LEASE_TTL_SECONDS, license_expires_at)`; default TTL 7 days |
| `license_expires_at` | subscription end |
| `grace` | `"none"` (no grace period) |
| `status` | `"active"` |
| `server_time` | server clock at issue |

## Offline, revocation and expiry semantics

- A device works offline until `lease_expires_at` (max 7 days, never beyond the license expiry).
- Suspension/revocation takes effect at the device's **next renew**; offline devices keep working until their current
  lease expires (at most 7 days). This is a deliberate trade-off.
- When the lease expires and the service cannot be reached, the app blocks (state `service_unavailable`), and recovers
  as soon as a renew succeeds.
- Monthly/annual periods only decide how far the admin moves `expires_at` when registering a verified payment.
  A payment proof sent by a customer never activates anything.

## Outage vs invalid (client rule)

Only a well-formed JSON `error` object with a stable `code` and a 4xx status means "the server said no".
Network errors, timeouts, 5xx, non-JSON bodies (captive portals, proxies) are **service unavailable**: keep the local
lease, never mark the license invalid, never block before `lease_expires_at`.
Codes that invalidate the local state: `license_revoked`, `license_suspended`, `license_expired`, `activation_not_found`,
`invalid_license`. Codes that do not (retry/ask the user): `stale_timestamp`, `clock_rollback_detected`, `replayed_nonce`,
`rate_limited`, `invalid_signature`, `device_limit_reached`, `bad_request`.

## Clock rules

- The server returns `server_time` in every response; the client stores `last_seen_server_time` and `last_local_time`.
- Client: if local time < `last_local_time` (60 s tolerance) or < `max(lease.issued_at, last_seen_server_time)` (300 s
  tolerance), treat it as a clock rollback: do not trust the lease, require an online renew.
- Server: rejects with `stale_timestamp` if the request time is more than 300 s off (response carries `server_time` so the
  UI can say "your clock is wrong"), and with `clock_rollback_detected` if the request time is more than 60 s earlier than
  the last accepted renew from the same activation.

## Key rotation

`admin keys generate` creates a new active key (new `kid`); new leases are signed with it. `admin keys retire <kid>` marks
the old one `retired` but keeps publishing it so outstanding leases verify. Clients refresh `/v1/keys` when they see an
unknown `kid`, and may cache the set for offline use.

## CORS (browser clients such as the CEP panel)

Only `/v1/*` answers CORS. Allowed origins come from `CORS_ALLOW_ORIGINS` (comma separated, default `null`, which is the
`Origin` a CEP panel loaded from `file://` sends; `*` is rejected; empty disables CORS). Allowed methods `GET, POST, OPTIONS`;
allowed request headers `X-Device-Id, X-Timestamp, X-Nonce, X-Signature, Content-Type`; no credentials; `Retry-After` is
exposed. A preflight from another origin, method or header gets `403` without CORS headers. `/health` has no CORS.
Whether CEP 7 enforces CORS for panel XHR at all is **unverified**; the policy is harmless if it does not.

## Website, downloads and payments (no device proof)

These endpoints are used by the marketing site and by Polar, not by the panel. Customer-facing `message` texts are Spanish.

### POST /v1/free/signup
Body `{"email": "...", "website": ""}` (`website` is a honeypot: when non-empty the request is answered `200 {"status":"ok"}`
and nothing is issued). Issues one `free` license per email (case-insensitive) and returns it once:
`200 {"status":"ok","license_key":"SUBF-...","plan":"free","expires_at":ts,"download_url":"https://.../v1/downloads/<token>"|null}`.
A second signup for the same email is `409 already_registered` (the key is never revealed again). Invalid email: `422 bad_request`.
Rate limits: `FREE_SIGNUP_IP_PER_HOUR` (default 5) and `FREE_SIGNUP_EMAIL_PER_HOUR` (default 3), plus the global per-IP
bucket; `429 rate_limited`. CORS: only the origins in `ALLOWED_ORIGINS`.

### GET /v1/checkout/claim?checkout_id=...
Used by the success page (`https://sublimrebirth.com/gracias?checkout_id={CHECKOUT_ID}`). The checkout id is a bearer secret
(only a keyed hash is stored; never logged). Responses:
- `202 {"status":"pending"}`: the Polar webhook has not arrived yet (or the id is unknown); poll every few seconds.
- `200 {"status":"ok","license_key":"SUBF-...","plan","expires_at","download_url"}`: first call after a **new** license; the
  encrypted copy of the key is destroyed in the same transaction.
- `200 {"status":"extended","license_key":null,"plan","expires_at","download_url"}`: the purchase extended an existing license
  (renewal or repeat one-time purchase); repeatable, carries no secret.
- `410 already_claimed` / `410 claim_expired`: key already shown or the 24 h window passed.
- `403 license_revoked`: the order was refunded.
`download_url` is `null` when no installer is published yet. CORS: `ALLOWED_ORIGINS`. Per-IP rate limit.

### GET /v1/downloads/{token}
Streams the installer (`Content-Disposition: attachment`). The token is `base64url(json{f,exp,p}).base64url(HMAC-SHA256)`
signed with `DOWNLOAD_LINK_SECRET_FILE` (falls back to a key derived from the pepper); `f` must match a file listed in
`downloads.json`; the file sha256 is verified against the manifest before serving (cached per mtime/size) and at startup.
`404 download_invalid`, `410 download_expired`, `503 downloads_unavailable`. No CORS (plain navigation / link).

### POST /v1/webhooks/polar
Polar webhook (disabled and `404` unless `POLAR_ENABLED=true`). Raw body; headers `webhook-id`, `webhook-timestamp`,
`webhook-signature` (Standard Webhooks, `v1,<base64 hmac-sha256>` of `id.timestamp.body`, several space-separated allowed).
Secret from `POLAR_WEBHOOK_SECRET_FILE` (`whsec_...`); both the Standard Webhooks key (base64-decoded secret) and Polar's
legacy key (UTF-8 bytes of the whole `whsec_...` string) are accepted. Timestamp tolerance 300 s (`401 stale_timestamp`), bad
signature `401 invalid_signature`; a repeated `webhook-id` answers `200 {"status":"duplicate"}` without reprocessing. No CORS.
Handled events: `order.paid` (issue or extend), `order.refunded` (revoke), `subscription.revoked` (suspend),
`subscription.canceled` (audit only: the license expires naturally); everything else `200 {"status":"ignored"}`.
An `order.paid` whose product is not in `POLAR_PRODUCT_MAP` answers `422` on purpose, so Polar shows the failed delivery
and retries; fix the map and re-deliver from the Polar dashboard. Orders are idempotent by Polar order id
(`200 {"status":"duplicate_order"}`).
