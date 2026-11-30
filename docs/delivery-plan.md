# Delivery Plan — Security Template Deployment Agent (MVP)

Status: proposed plan derived from `Security Template Deployment Agent - Revised.pdf` (v2). No build has
started; dates below follow the supplied build window and require organizer confirmation.

## Scope guardrails (do not expand without a change note)

- Workload: Microsoft Entra **Conditional Access only**.
- Tenant: **customer-owned, non-production** tenant only.
- Templates: exactly **three allowlisted candidates** — `BP CA200` (internal-user MFA), `BP CA002`
  (legacy authentication block), `BP CA000` (existing-MFA overlap/skip fixture).
- Writes: created policies are **imported disabled**; a *separate* approval may PATCH only to
  `enabledForReportingButNotEnforced`. Enforcement and edits to pre-existing customer policies are out of
  scope for the MVP.
- Budget: ≤ EUR 100 incremental Azure consumption across the 3 build weeks (excluding licenses/engineering
  time).

## Milestones

| Window | Milestone | Exit criteria |
|---|---|---|
| 2–6 Nov 2026 | Dependency proof + read-only plan | Reader identity authenticates; `Policy.Read.All` / `LicenseAssignment.Read.All` proven against target tenant; catalog manifest validated and commit pinned; deterministic plan generator produces a canonical payload + hash for all 3 candidates against at least one fixture tenant snapshot. |
| 9–13 Nov 2026 | Approvals + disabled import | Approval API enforces `SecurityApprover` role, tenant claim, payload hash match, and 30-minute expiry; isolated writer identity (`Policy.ReadWrite.ConditionalAccess`) proven separately from reader; end-to-end disabled-state POST succeeds; GET read-back verifies created object matches approved payload. |
| 16–20 Nov 2026 | Report-only, recovery, evaluation, demo | Separately approved report-only PATCH path works and is logged; recovery runbook disables owned report-only objects; all control tests (below) pass; AI-vs-rules blinded review completed; demo run against sanitized fixtures + live test tenant. |

## Workstreams and tasks

### W1 — Foundation & read-only plane (2–6 Nov)

1. Provision non-production tenant access: admin consent, reader/writer managed identities, pilot group
   mapping, emergency-access exclusions, license attestation. **Block** on any unresolved prerequisite.
2. Stand up `infra/` (Storage, Application Insights, two Function Apps, two user-assigned managed
   identities) via Bicep; no shared identity between reader and writer.
3. Implement `src/shared`: `Manifest`, `DiscoverySnapshot`, `Plan`, `Approval`, `Evidence` types + SHA-256
   canonicalization/hash utilities.
4. Implement `src/functions-reader`:
   - `GET /catalog` — reads live GitHub repo metadata, validates against the reviewed manifest, confirms
     pinned commit SHA + SHA-256, rejects unlisted paths.
   - `GET /discover` — Graph v1.0 read of CA policies + `subscribedSkus` using the reader identity only.
   - `POST /plan` — deterministic eligibility/overlap/exclusion checks, canonical payload + snapshot hash;
     Foundry explanation call is additive and never gates eligibility.
5. Author `catalog/manifest.json` with the three allowlisted candidates, licenses, prerequisites, pinned
   commit SHA, SHA-256, and template category metadata.

**Exit:** reader Function app authenticates with least privilege, produces a reproducible plan + hash for
all 3 fixtures; no write-capable call exists in this app.

### W2 — Approval & isolated deployment (9–13 Nov)

6. Implement `src/functions-writer`:
   - `POST /approvals` — validates `SecurityApprover` app role + tenant claim, binds approval to tenant ID,
     template commit, exact payload, exclusions, snapshot hash, operation, approver, and 30-minute expiry;
     rejects stale/altered/replayed approvals.
   - `POST /deploy` — re-reads state, re-checks the approval hash/scope, serializes writes per tenant,
     POSTs **disabled** policies only via Graph (`Policy.ReadWrite.ConditionalAccess`); records request ID
     and created object ID to the evidence store.
   - `GET /verify` — read-back by object ID, compares against approved canonical payload, writes
     verification evidence.
7. Implement negative-path tests: cross-tenant denial, missing exclusions, stale approval, scope
   expansion, partial failure, duplicate prevention (idempotent retry on unknown POST outcome → freeze,
   not retry).
8. Wire evidence/recovery store (Azure Storage: Table for structured records, Blob for snapshots) with
   30-day raw-snapshot retention / 90-day evidence retention.

**Exit:** a human approver can approve a plan; the writer independently re-validates and creates exactly
one disabled policy per approved candidate; GET read-back confirms created state; all negative cases
block before any write.

### W3 — Report-only, recovery, evaluation, demo (16–20 Nov)

9. Implement `POST /report-only` — separately approved PATCH limited to the worker-created object only,
   setting `enabledForReportingButNotEnforced`; never allows `enabled`.
10. Implement `POST /recover` — disables owned report-only objects; deletion requires a distinct approval
    and is logged separately.
11. Build `src/console`: Entra-authenticated static web app (MSAL.js) wrapping `/catalog`, `/discover`,
    `/plan`, `/approvals`, `/deploy`, `/verify`, `/report-only`, `/recover`. The console itself holds no
    write permissions — all authorization decisions happen server-side.
12. Run the AI-vs-rules blinded experiment (20 fixtures, with/without Foundry explanations); record
    usefulness score, unsupported-claim count, and review-time delta.
13. Execute the full control-test matrix (see `docs/pilot-evidence-plan.md`) and the manual-baseline
    timing study (six paired tasks) for the efficiency metric.
14. Produce the demo package: sanitized fixtures + live test tenant walkthrough, evidence export, go/no-go
    readout against the criteria in `docs/pilot-evidence-plan.md`.

**Exit:** go/no-go decision made using measured results, not assumptions; all claims in the demo are
traceable to recorded evidence.

## Explicit non-goals for this MVP

- No Intune, Defender XDR, Purview, Azure Resource Graph, or policy-as-code PR workflows (roadmap only).
- No Copilot Studio channel (console only).
- No enforcement of policies; no modification of pre-existing customer policies.
- No cross-tenant/partner-hosted runtime.
