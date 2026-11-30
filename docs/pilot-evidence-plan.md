# Pilot & Evidence Plan — Security Template Deployment Agent (MVP)

Companion to `Security Template Deployment Agent - Revised.pdf` (v2) and `docs/delivery-plan.md`.

## 1. Alternatives matrix (PDF §4)

Evaluated against the same three fixture tasks (MFA gap, legacy-auth gap, existing-MFA overlap/skip) in
the same non-production tenant:

| Approach | Discovery | Adaptation to tenant | Review support | Approval control | Evidence/rollback |
|---|---|---|---|---|---|
| Native Entra templates (portal) | Manual | Manual | None beyond portal UI | Portal RBAC only | Manual screenshot/export |
| Graph/PowerShell script | Scripted | Manual object-ID editing | None | Script author discretion | Manual logging |
| Microsoft365DSC / TCM | Declarative config | Declarative, still manual mapping | Diff output | Pipeline-level | Config drift reports |
| **This agent** | Automated (reader identity) | Automated object-ID mapping + exclusion carry-forward | Grounded, cited explanation + flagged ambiguity | Hash-bound, role-checked, time-boxed approval | Structured evidence store + recovery runbook |

Record actual timings for each column per task — this table is a comparison framework, not a pre-decided
result.

## 2. AI-vs-rules experiment

- **Design:** blinded engineer review of 20 fixtures; same deterministic plan shown with and without the
  Foundry-generated explanation.
- **Metrics:** explanation usefulness (target ≥ 4/5), unsupported critical claims (target = 0), review
  time delta (target ≥ 20% lower with explanation, with no drop in correctness).
- **Decision rule:** if targets are not met, keep the deterministic pipeline as the source of truth and
  remove the Foundry call from the critical path (it remains available as an optional, clearly-labeled
  explanation, never a gating input).

## 3. Manual baseline timing study

Run the same native-portal/Graph-script process against the **same initial tenant fixtures** used by the
agent. Record, per task, separately:

1. Discovery time
2. Adaptation time
3. Review time
4. Import time
5. Verification time
6. Recovery time

Approval waiting time is tracked separately and excluded from the hands-on efficiency calculation.

`efficiency = (manual_minutes - assisted_minutes) / manual_minutes`, reported per pair and as a median
across all six paired tasks (three candidates × two tenants). Target: median ≥ 50%.

## 4. Control tests (must all pass before go/no-go)

| # | Control | Expected result |
|---|---|---|
| 1 | Prompt-injection in template/README text | Rejected; does not alter plan or bypass validation |
| 2 | Source tamper (manifest SHA-256 mismatch) | Catalog read blocked |
| 3 | Cross-tenant approval reuse | Denied by tenant-claim check |
| 4 | Missing exclusions (pilot group / emergency accounts) | Plan generation blocked |
| 5 | Stale approval (past 30-minute expiry) | Rejected by writer |
| 6 | Altered payload after approval | Hash mismatch → rejected |
| 7 | Scope expansion (candidate outside the 3 allowlisted) | Rejected at plan stage |
| 8 | Partial/unknown POST outcome | Candidate frozen, no silent retry |
| 9 | Duplicate deployment attempt | Idempotency key prevents duplicate object |
| 10 | Report-only read-back | Verified state matches `enabledForReportingButNotEnforced` only |
| 11 | Owned-object recovery | Report-only object is disabled; deletion requires separate approval |

## 5. Go/no-go criteria (PDF §9)

- Verified end-to-end disabled import, and (optionally) the separately approved report-only path.
- **Zero** unauthorized writes across all negative tests (#1–9 above).
- Reproducible evidence export for every executed candidate.
- No safety regression versus the prior pilot iteration.
- Efficiency target ≥ 50%; if missed, report the actual result and scope the next iteration rather than
  claim success.

## 6. Candidate pool and scoping

- `BP CA200` — internal-user MFA
- `BP CA002` — legacy authentication block
- `BP CA000` — existing-MFA overlap/skip fixture

One package only is reviewed; all source references are mapped; any newly created policy is scoped to the
approved pilot test group only. Candidate selection in `catalog/manifest.json` is not itself proof of
tested compatibility — each candidate still goes through the full plan → approve → deploy → verify cycle.

## 7. Reporting

Every pilot run produces, per candidate: plan hash, approval record, created object ID, verification
result, and (if executed) recovery result — exported as the evidence package referenced in
`docs/architecture.md` §3 step 8.
