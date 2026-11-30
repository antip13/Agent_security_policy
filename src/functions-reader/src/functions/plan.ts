import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import type { DiscoverySnapshot, PlanOperation } from "@stda/shared";
import { fetchAndVerifyTemplate, findCandidate, loadManifest } from "../lib/catalog";
import { explainPlan } from "../lib/foundryExplainer";
import { buildCanonicalPlan } from "../lib/planner";

interface PlanRequestBody {
  operation: PlanOperation;
  candidateIds: string[];
  discovery: DiscoverySnapshot;
}

/**
 * POST /plan — the only place a canonical, hashable change plan is produced. Fetches each
 * requested candidate's pinned-commit content (verifying its SHA-256 against the reviewed
 * manifest), runs the deterministic eligibility/overlap/exclusion checks, and attaches an
 * additive Foundry explanation. The returned plan.planHash is what an approver subsequently binds
 * an approval to.
 */
export async function planHandler(
  request: HttpRequest,
  context: InvocationContext,
): Promise<HttpResponseInit> {
  try {
    const body = (await request.json()) as PlanRequestBody;
    if (!body.operation || !Array.isArray(body.candidateIds) || !body.discovery) {
      return { status: 400, jsonBody: { error: "operation, candidateIds, and discovery are required." } };
    }

    const manifestPath = process.env.CATALOG_MANIFEST_PATH ?? "../../catalog/manifest.json";
    const manifest = await loadManifest(manifestPath);
    const repoOwner = process.env.CATALOG_REPO_OWNER ?? "coc-ms";
    const repoName = process.env.CATALOG_REPO_NAME ?? "ALSO-security-policy-templates-navigator";

    const candidates = body.candidateIds.map((id) => findCandidate(manifest, id));
    const templateContentById: Record<string, unknown> = {};
    for (const candidate of candidates) {
      templateContentById[candidate.id] = await fetchAndVerifyTemplate(repoOwner, repoName, candidate);
    }

    const plan = buildCanonicalPlan({
      tenantId: body.discovery.tenantId,
      operation: body.operation,
      candidates,
      templateContentById,
      discovery: body.discovery,
    });

    plan.explanation = await explainPlan(plan);

    return { status: 200, jsonBody: plan };
  } catch (error) {
    context.error("Plan generation failed", error);
    return { status: 400, jsonBody: { error: (error as Error).message } };
  }
}

app.http("plan", {
  methods: ["POST"],
  authLevel: "function",
  route: "plan",
  handler: planHandler,
});
