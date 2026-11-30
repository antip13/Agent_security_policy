# Template Catalog

`manifest.json` is the **reviewed manifest** referenced throughout the architecture and delivery plan. It
is the single source of truth for which upstream templates are allowlisted, which commit is pinned, and
what each template requires.

## Rules

1. Only templates listed here, by `id`, may be surfaced by the reader/planner Function App
   (`GET /catalog`). Anything else is rejected at the plan stage (control test #7 in
   `../docs/pilot-evidence-plan.md`).
2. `pinnedCommitSha` and `contentSha256` must be filled in from a **human-reviewed** commit of the upstream
   repository before first use. The reader Function recomputes the SHA-256 of the fetched file at runtime
   and refuses to proceed on a mismatch (source tamper detection, control test #2).
3. Upstream changes are **not** auto-synced. Re-pinning a candidate to a newer commit requires a new
   review and an update to this file (tracked in version control, so the review history is auditable).
4. `requiredLicenses` are tenant-wide SKU identifiers only — presence does not prove per-user entitlement.
   The reader Function cross-checks against discovered user/group assignment before marking a candidate
   eligible.
5. `deploymentState` must remain `"disabled"` for the MVP. `reportOnlyEligible` only indicates whether a
   *separate*, second approval may later PATCH the worker-created object to
   `enabledForReportingButNotEnforced` — it never implies `enabled`.

## Before the pilot

- [ ] Security owner reviews and signs off each candidate's upstream content.
- [ ] `pinnedCommitSha` / `contentSha256` populated for all three candidates.
- [ ] License/attribution terms of the upstream repository reviewed and recorded.
