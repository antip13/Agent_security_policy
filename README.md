# Security Template Deployment Agent

> Status: **proposed design + implementation scaffold**. No live tenant deployment or measured
> results exist yet. See `Security Template Deployment Agent - Revised.pdf` (v2) for the original
> business/design document this repo implements.

Adapts GitHub-hosted Microsoft security policy templates (starting with Conditional Access) into
tenant-specific, reviewable change plans, and performs only explicitly approved, disabled-state
imports in a customer-owned non-production tenant.

## Repository layout

```
docs/
  architecture.md          Architecture & Technical Design (expands PDF §5–7)
  pilot-evidence-plan.md    Alternatives matrix, AI-vs-rules experiment, control tests, go/no-go
  delivery-plan.md          3-week task breakdown mapped to the build window
catalog/
  manifest.json             Reviewed, allowlisted template manifest (3 candidates, pinned commits)
  README.md                 Rules for maintaining the manifest
src/
  shared/                   Shared TypeScript types + canonical hashing (used by both Functions apps)
  functions-reader/         Read-only discovery + catalog intake + deterministic plan generator
  functions-writer/         Isolated deployment worker: approvals, deploy, verify, report-only, recover
  console/                  Lightweight Entra-authenticated operator console (Vite + MSAL.js)
infra/
  main.bicep + modules/     Storage, App Insights, 2 Function Apps, 2 managed identities, RBAC
  scripts/                  Post-deployment Microsoft Graph app-role grant script
tests/
  fixtures/                 Sanitized fixture tenants/policies for plan generation tests
  control-tests/            Negative-path control tests (see docs/pilot-evidence-plan.md §4)
.github/workflows/ci.yml    Build/lint/test matrix + Bicep/manifest validation
```

## Hard scope boundaries (see `docs/delivery-plan.md`)

- Conditional Access only, in a **customer-owned non-production tenant**.
- Exactly **three allowlisted candidates**: `BP-CA200`, `BP-CA002`, `BP-CA000`.
- All created policies are **imported disabled**; report-only requires a second, separate approval.
- No enforcement, no modification of pre-existing customer policies, no cross-tenant hosting.

## Getting started (once Node.js 20+ is available)

```powershell
npm install
npm run build
```

Then, per app:

1. Copy `src/functions-reader/local.settings.json.example` → `local.settings.json` and
   `src/functions-writer/local.settings.json.example` → `local.settings.json`; fill in the
   `REPLACE_WITH_*` values for your non-production tenant.
2. Copy `src/console/.env.example` → `.env`; fill in the console app registration and API scopes.
3. Populate `catalog/manifest.json` with real pinned commit SHAs / content hashes after security
   review (see `catalog/README.md`).
4. Deploy infrastructure: `az deployment group create -g <rg> -f infra/main.bicep -p infra/main.bicepparam`,
   then run `infra/scripts/grant-graph-permissions.ps1` against the target tenant.
5. Run each Functions app locally with `func start` (from `src/functions-reader` and
   `src/functions-writer` respectively, on different ports) and the console with `npm run dev`
   (from `src/console`).

## Why two Function Apps and two identities?

The reader/planner app can only ever read (`Policy.Read.All`, `LicenseAssignment.Read.All`). The
isolated deployment worker is the only component with
`Policy.ReadWrite.ConditionalAccess`, and its code paths are hard-restricted to creating disabled
policies, PATCHing only worker-created objects to report-only, and disabling/deleting
worker-created objects — see `docs/architecture.md` §4–5 for the full safety rationale.

## Supporting documents

- [docs/architecture.md](docs/architecture.md) — topology, component responsibilities, data flow, identity model, safety properties.
- [docs/pilot-evidence-plan.md](docs/pilot-evidence-plan.md) — alternatives matrix, AI-vs-rules experiment, control tests, go/no-go criteria.
- [docs/delivery-plan.md](docs/delivery-plan.md) — 3-week task breakdown with exit criteria per milestone.
