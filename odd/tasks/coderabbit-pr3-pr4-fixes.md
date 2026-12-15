# CodeRabbit fixes for PR #4 (feat/free-tier) and PR #3 (feat/landing-import)

## Objective
Address CodeRabbit's review comments on PR #4 (license server, panel free tier) and PR #3 (landing import) before merging,
while payments are still in Polar sandbox.

## Problem / why
CodeRabbit left 17 comments on #4 and 9 on #3. Several touch money and entitlement correctness: out-of-order Polar
events, lost free generations, and installer read errors at startup. They are cheaper to fix before live payments and
before merge.

## Scope
- PR #4: `license-server/` (app, docs, tests) and `panel/license.js` (+ tests). Branch `feat/free-tier`, checkout `Plugin_ai/`.
- PR #3: `landing/` only. Branch `feat/landing-import`, worktree `Plugin_ai-worktrees/landing-import/`.
- Out of scope: new features, refactors beyond what a finding needs, and delivery. Merge stays with the owner
  (#4 first, then #3).

## Constraints
- Verify every claim against the code first. Comments that are wrong or already fixed get a reply in GitHub, not a
  code change.
- Strict TDD for the license server and panel (RED → GREEN → REFACTOR). Landing: ordinary checks (`npm run build`
  includes `astro check`).
- Docker-first. Runners:
  - license-server: `docker compose run --rm test` (from `license-server/`).
  - panel: `docker run --rm -v "$PWD":/w -w /w node:20-alpine npm test` (from the repo root).
  - landing: `docker compose run --rm app npm run build` (from `landing/`).
- Conventional Commits with the `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` trailer. One work unit per task.

## Tasks
- [x] T1 Polar out-of-order events (`app/polar.py`): an older paid order must not replace a newer plan (comment 4924258355). A refund or revocation that arrives before fulfillment must still apply (4924258360).
- [x] T2 Downloads (`app/downloads.py`, docs):
  - An installer read error must not block startup (4924258348).
  - Keep outstanding signed links valid when `latest` changes (4924258343). Recommended approach: keep the previous entry in the manifest, as already done on srv01.
- [x] T3 Free quota and plans (`service.py`, `ratelimit.py`, `signup.py`, `plans.html`):
  - Remaining count includes the attempt cap (4924258379).
  - Replay view uses the current day (4924258384).
  - Non-object plan features (4924258373).
  - Zero signup limits (4924258368).
  - Normalized email across customers (4924258388).
  - Missing feature keys in `plans.html` (4924258327).
- [x] T4 Panel quota client (`panel/license.js`):
  - Keep the request id when the consume result is uncertain (4924258428).
  - Refund even after the lease expires (4924258435).
  - Reject stale status snapshots (4924258440).
- [x] T5 PAGOS.md commands (4924258400, 4924258411, 4924258418). Reply on 4924258335: already fixed by bcfa88c, the admin service pins `POLAR_ENABLED=false`.
- [x] T7 Follow-ups from the native review of T1–T5 (lineage review-dd1305aa5011aa93, approved, advisory only):
  - (a) An early refund of a renewal that maps to an existing license must end in the same state as normal order, i.e. license revoked, with an audit entry. Today it only skips the extension (R1-002/R4-001).
  - (b) The panel must not share a pending consume id between overlapping calls. Reuse it only after an uncertain or unavailable outcome, and keep an in-flight guard (R1-001/R3-001/R4-002).
  - (c) `plans.html` must render plans whose features_json is valid JSON but not an object, normalized like the service (R2-001/R3-002/R4-004).
  - (d) The PAGOS.md log check must only count lines since the restart and match the specific error messages (R2-002/R4-003).
- [x] T6 Landing (PR #3): footer links, build-script path, README contact, `/gracias` pending-checkout recovery, `device_pub` wording, privacy IP logging, focus after success, fetch timeout (4924218689…4924218754). Reply on 4924218721: the routes ship in PR #4, so merge #4 first.

- [x] T8 CodeRabbit second round on bd490c9 / b42f4fc:
  - 4929123810 (Major): a late paid order of a refunded or revoked subscription must not create a second active license. Look up the subscription lineage including revoked licenses, or record a subscription-level terminal marker.
  - 4929123791: compare `source_ts` without truncation, and handle a missing `created_at` or a NULL `source_ts` on pre-005 rows.
  - 4929123827: `panel/license.js` must not treat another status response as a quota mutation.
  - 4929089047: landing `privacidad.astro` must disclose the device label.

## Acceptance criteria
- Each valid finding is fixed with a test where it is behavior (server and panel), or with a build check (landing).
- Each invalid or already-fixed finding has a reply.
- All suites are green. PRs #3 and #4 are mergeable.

## Route / delegation
- T1–T5: delegated direct, one writer. Trigger: 2+ non-trivial files.
- T6: delegated direct, one writer, after T1–T5. Trigger: 2+ non-trivial files in a different worktree.

## TDD
Strict TDD enabled (global session config). Runners are listed above.

## Progress / evidence
- T1 (route: delegated direct): RED = 4 new tests failed in test_polar_webhook.py; GREEN = full suite 334 passed. 4924258355 fixed (new `polar_orders.source_ts`, stale paid order extends expiry but keeps newer plan/period); 4924258360 fixed (new `polar_reversals` table, migration 005, applied at fulfillment for order refunds and subscription revocations). Commit: see git log (feat(license-server): handle out-of-order Polar events).
- T2 (delegated direct): RED = unreadable-installer startup test failed (PermissionError escaped); GREEN = full suite passes. 4924258348 fixed (OSError on open/read -> downloads_unavailable). 4924258343 fixed by behavior+docs: server already resolves every manifest entry via `_entries` (characterization test added for a `previous` entry); PAGOS.md now documents keeping the previous entry and file for at least the 24 h link TTL.
- T3 (delegated direct): RED = 7 new tests failed (usage x3, signup x2, plans page, admin CLI); GREEN = full suite 343 passed. Fixed: 4924258379 (remaining bounded by attempt cap in consume/refund/status), 4924258384 (replay uses current day), 4924258373 (non-object features = no quota, CLI rejects non-object), 4924258368 (zero signup limit -> 429), 4924258388 (free-license check across all customers with the email), 4924258327 (plans.html uses .get()).
- T4 (delegated direct): RED = 3 new panel tests failed (lost consume answer, refund after lease expiry, stale status snapshot); GREEN = panel suite 267 pass / 0 fail. Fixed: 4924258428 (pending_consume id persisted and replayed for 600 s until a definitive answer), 4924258435 (refund no longer requires a currently valid lease), 4924258440 (usageVersion drops older status snapshots).
- T5 (docs only, no RED): PAGOS.md fixed: download steps in a subshell with Compose commands run from the compose directory (4924258400), grep widened to installer|downloads|manifest with expected-empty explanation (4924258411), anonymize/refund steps use `docker compose run --rm admin` (4924258418). Docs test added in tests/test_docs_and_compose.py (18 pass). Reply-only: 4924258335 (already fixed by bcfa88c).
- T7 (delegated direct): (a) RED = new test `test_refund_before_paid_renewal_revokes_the_license_like_a_normal_refund` failed; GREEN = polar.py revokes an existing license on an early-refunded renewal with a `license.revoke` audit entry. (b) RED = overlap test failed; GREEN = in-memory `consumeInFlight` guard rejects the second call with `consume_in_progress` (no request sent), released on every answer; the stored id is reused only after an unavailable outcome (lost-answer replay test stays green, plus a new guard-release test); panel suite 269 pass / 0 fail. (c) No RED: the `fromjson` filter (T3) already normalizes non-object features, so the new `[]` plan test passed at once; kept as a regression test, no code change. (d) PAGOS.md log check uses `logs --since "$RESTARTED_AT"` and the three specific messages; docs test updated. Server suite 346 passed. Commits: bfd9cb5 (server + docs), 671a5d5 (panel).
- T6 (delegated direct, worktree landing-import, commit b42f4fc, build with `astro check` passes): fixed 4924218689 (README), 4924218700 (script docstring), 4924218710 (footer `/#` links), 4924218729 (sessionStorage pending checkout, cleared on 200/410/403), 4924218739 and 4924218743 (device_pub and IP logging wording, verified against panel/license.js and service.py:121; logs rotate by size, 5 x 10 MB), 4924218750 (focus on result heading with tabindex -1), 4924218754 (15 s AbortController covering the body read). Reply-only: 4924218721 (routes exist in PR #4, routes_public.py lines 46 and 59; merge #4 first; CORS_ALLOW_ORIGINS is not set in the compose files and must be set on deploy).
- T8 (delegated direct): 4929123810 RED = 2 new server tests failed (late paid order after early refund / after refund of a known order created a second license); GREEN: refunds and subscription.revoked now always record a `polar_reversals` kind 'subscription' marker (no migration), and a late order of a terminal subscription links to the lineage license in any state, never extends it, reveals no key; a new subscription id still gets a fresh license. 4929123791 RED = 4 new tests failed; GREEN: `source_ts` stores microseconds (no prod rows yet, 005 unapplied), ties break by order id, NULL `source_ts` falls back to the row's receipt time (`created_at`), an incoming order without `created_at` counts as created now. Server suite 354 passed. 4929123827 RED = overlapping-refresh panel test failed; GREEN: `usageVersion` bumps only on consume/refund; panel suite 270 pass / 0 fail. 4929089047 (worktree landing-import): privacidad.astro discloses the device label; build with `astro check` passes.

## Next step
T1–T5 reviewed: native review approved and acknowledged (lineage review-dd1305aa5011aa93, risk high, 4 lenses, no blockers). T7 and T6 done. Next: owner pushes, posts the replies, and merges #4 then #3.
