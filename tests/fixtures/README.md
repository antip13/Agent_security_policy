# Test fixtures

Synthetic, sanitized tenant and template fixtures used by both the automated test suite and the
manual-baseline timing study (`docs/pilot-evidence-plan.md` §3). No real customer data is stored
here.

- `tenant-non-production-sample.json` — a minimal `DiscoverySnapshot`-shaped fixture covering the
  pilot group, emergency-access exclusions, a license SKU, and the object-ID mapping needed to
  exercise `src/functions-reader/src/lib/planner.ts` without calling live Graph APIs.

Add further fixtures per candidate (`BP-CA200`, `BP-CA002`, `BP-CA000`) as the reviewed template
JSON becomes available in `catalog/manifest.json`.
