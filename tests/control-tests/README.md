# Control tests

Tracks the 11 negative/safety control tests required before go/no-go
(`docs/pilot-evidence-plan.md` §4). Each row should be backed by an automated test once the
corresponding component is implemented; mark status as tests are added.

| # | Control | Target code path | Status |
|---|---|---|---|
| 1 | Prompt-injection in template/README text | `functions-reader/src/lib/redact.ts`, `foundryExplainer.ts` | not started |
| 2 | Source tamper (manifest SHA-256 mismatch) | `functions-reader/src/lib/catalog.ts: fetchAndVerifyTemplate` | not started |
| 3 | Cross-tenant approval reuse | `functions-writer/src/lib/approval.ts: validateApproval` | not started |
| 4 | Missing exclusions | `functions-reader/src/lib/planner.ts: buildCanonicalPlan` | not started |
| 5 | Stale approval (past expiry) | `functions-writer/src/lib/approval.ts: validateApproval` | not started |
| 6 | Altered payload after approval | `functions-writer/src/lib/approval.ts: validateApproval` | not started |
| 7 | Scope expansion (candidate outside allowlist) | `functions-reader/src/lib/catalog.ts: findCandidate` | not started |
| 8 | Partial/unknown POST outcome | `functions-writer/src/lib/graphWriter.ts: createDisabledPolicy` | not started |
| 9 | Duplicate deployment attempt | `functions-writer/src/functions/deploy.ts` | not started |
| 10 | Report-only read-back | `functions-writer/src/functions/verify.ts`, `reportOnly.ts` | not started |
| 11 | Owned-object recovery | `functions-writer/src/functions/recover.ts` | not started |

Each test must assert the system **blocks before any unauthorized write** — not merely that it
logs a warning.
