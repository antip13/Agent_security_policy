# Architecture & Technical Design — Security Template Deployment Agent (MVP)

Companion to `Security Template Deployment Agent - Revised.pdf` (v2). This document expands section 5–7
of that design into an implementable architecture for the repo scaffold in `src/` and `infra/`.

## 1. Topology

```
                         ┌───────────────────────────┐
                         │   Operator Console (web)  │   Entra-authenticated (MSAL.js)
                         │   src/console              │   No write permissions itself
                         └──────────────┬────────────┘
                                        │ HTTPS (user token, on-behalf-of)
              ┌─────────────────────────┼─────────────────────────┐
              ▼                                                   ▼
┌───────────────────────────────┐                 ┌───────────────────────────────────┐
│ Reader / Planner Function App │                 │ Isolated Deployment Worker         │
│ src/functions-reader          │                 │ src/functions-writer               │
│ Managed Identity: reader      │                 │ Managed Identity: writer           │
│ Scopes: Policy.Read.All,      │                 │ Scopes: Policy.Read.All,           │
│ LicenseAssignment.Read.All    │                 │ Policy.ReadWrite.ConditionalAccess │
│                                │                 │                                     │
│ GET  /catalog                 │                 │ POST /approvals                    │
│ GET  /discover                │                 │ POST /deploy                       │
│ POST /plan  (+ Foundry expl.) │                 │ GET  /verify                       │
└───────────────┬───────────────┘                 │ POST /report-only                  │
                │                                  │ POST /recover                      │
                │                                  └───────────────┬────────────────────┘
                │                                                  │
                ▼                                                  ▼
     ┌─────────────────────┐                          ┌─────────────────────────────┐
     │ Live GitHub repo     │                          │ Microsoft Graph v1.0         │
     │ (allowlisted, pinned │                          │ /identity/conditionalAccess/ │
     │ commit SHA)          │                          │ policies                     │
     └─────────────────────┘                          └─────────────────────────────┘
                │                                                  │
                └───────────────┬──────────────────────────────────┘
                                 ▼
                 ┌───────────────────────────────────────┐
                 │ Customer-owned Azure Storage           │
                 │ - Table: plans, approvals, evidence    │
                 │ - Blob: raw snapshots (30d), evidence   │
                 │   exports (90d)                        │
                 └───────────────────────────────────────┘
                                 │
                                 ▼
                 ┌───────────────────────────────────────┐
                 │ Application Insights (redacted         │
                 │ operations telemetry only)              │
                 └───────────────────────────────────────┘

Azure AI Foundry model deployment is called only from the reader/planner app, read-only, to produce
grounded explanations with citations. It cannot author or approve a plan and is never on the write path.
```

## 2. Component responsibilities

| Component | Responsibility | Explicitly excluded |
|---|---|---|
| Operator console (`src/console`) | Entra sign-in, surfaces plan/approval/verification/recovery UI, calls the two Function Apps. | No direct Graph calls, no stored secrets, no write-capable identity. |
| Reader/Planner Function App (`src/functions-reader`) | Reads live GitHub manifest + policies/licenses, computes deterministic eligibility/overlap/exclusion checks, builds canonical payload + hash, requests a Foundry explanation. | Cannot call `Policy.ReadWrite.ConditionalAccess`; has no Conditional Access write role. |
| Isolated deployment worker (`src/functions-writer`) | Validates approval (role, tenant claim, hash, expiry), serializes and performs the Graph POST (disabled only), the optional report-only PATCH, verification GET, and recovery. | Never creates `enabled` policies; never mutates pre-existing (non-worker-created) objects. |
| Shared models (`src/shared`) | Canonical TypeScript types + SHA-256 hashing so the reader and writer agree byte-for-byte on what was approved. | No business logic beyond canonicalization/validation helpers. |
| Catalog (`catalog/`) | Reviewed manifest pinning commit SHA/SHA-256 per allowlisted template. | Not a live sync target — upstream changes require a manual re-review and re-pin. |
| Evidence/recovery store (Azure Storage) | Plan versions, approvals, execution logs, rollback metadata, exceptions, validation evidence, drift findings (future). | No credentials or tokens are ever written here. |

## 3. Data flow (maps to PDF §5 reference flow)

1. **Onboard** — tenant ID, consent, role assignments, pilot group mapping, emergency exclusions, and
   license attestation are recorded before any discovery call is permitted (`functions-reader` rejects
   calls for a tenant without a completed onboarding record).
2. **Discover** — reader identity calls Graph v1.0 `GET /identity/conditionalAccess/policies` and
   `GET /subscribedSkus`. Tenant-wide SKU presence is flagged, not treated as proof of per-user entitlement.
3. **Catalog read** — reader Function reads the GitHub repo at the manifest-pinned commit, recomputes the
   SHA-256 of the fetched content, and rejects any mismatch (source tamper detection).
4. **Plan** — deterministic validator maps source object IDs to the tenant's approved object-ID mapping,
   applies exclusions, flags overlaps against discovered policies, and emits a canonical JSON payload.
   The payload is hashed (SHA-256) before anything is sent to the model. Foundry adds a cited explanation;
   if it introduces an unsupported claim the UI must surface it as unverified, never silently accept it.
5. **Approve** — a human with the `SecurityApprover` app role submits approval bound to: tenant ID,
   template commit, exact payload hash, exclusions, snapshot hash, operation (`import-disabled` or
   `report-only`), approver identity, and a 30-minute expiry.
6. **Deploy** — the writer Function independently re-reads current tenant state, recomputes the hash,
   compares it to the approval record, and only then serializes and executes the Graph POST. Any ambiguity
   about the result of a POST call (timeout, 5xx, no object ID returned) causes the worker to **freeze**
   that candidate rather than retry blindly.
7. **Verify** — GET the created object by ID and compare field-by-field against the approved canonical
   payload; write the comparison result (pass/fail) to evidence.
8. **Report-only / recovery** — a second, separately scoped approval may PATCH the worker-created object to
   `enabledForReportingButNotEnforced`. Recovery disables the object; deletion requires its own approval.

## 4. Identity & permission model

| Identity | Permissions | Used by |
|---|---|---|
| Reader managed identity | `Policy.Read.All`, `LicenseAssignment.Read.All` | `functions-reader` |
| Writer managed identity | `Policy.Read.All`, `Policy.ReadWrite.ConditionalAccess` | `functions-writer` |
| Operator (human) | Entra sign-in to console; `SecurityApprover` app role required to call `/approvals` | `src/console` |

Reader and writer identities are provisioned as **separate** user-assigned managed identities in
`infra/modules/identity.bicep` — the reader identity is never granted `ConditionalAccess` write scope, so a
compromised or misbehaving planner cannot write policy even if a bug bypassed the approval gate.

## 5. Safety properties enforced in code (not by the model)

- Approval validation (`functions-writer/src/lib/approval.ts`) is pure deterministic logic: role check,
  tenant claim check, hash equality, expiry check. The LLM never sees or produces an approval token.
- The deployment worker only ever issues `POST` with `state: "disabled"`; `enabled` is not a representable
  value anywhere in the writer's request builder.
- Idempotency keys are derived from the approval hash so a retried request cannot create a duplicate
  policy; unknown outcomes are persisted as `frozen`, surfaced to the operator, and require manual
  resolution.
- All outbound Foundry prompts pass through a redaction step (`functions-reader/src/lib/redact.ts`) that
  strips tokens, secrets, and raw user/device identifiers before anything leaves the tenant boundary.

## 6. Open items requiring approval before build proceeds (per PDF §6–7)

- Confirm `Policy.ReadWrite.ConditionalAccess` behavior against the known Graph permissions issue noted in
  the source design, in the actual target tenant.
- Legal/RAI sign-off on Foundry model region, data processing, and retention settings.
- Confirm 30-day raw snapshot / 90-day evidence retention against customer data-handling requirements.
