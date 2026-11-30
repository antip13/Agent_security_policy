import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import type { CanonicalPlan, DeploymentRecord } from "@stda/shared";
import { recomputePlanHashForApprovalCheck, validateApproval } from "../lib/approval";
import { createEvidenceStore } from "../lib/evidenceStore";
import { createGraphWriter } from "../lib/graphWriter";
import { deriveIdempotencyKey } from "../lib/idempotency";

interface DeployRequestBody {
  approvalId: string;
  plan: CanonicalPlan;
}

/**
 * POST /deploy — the isolated deployment worker. Re-reads the approval, independently recomputes
 * the plan hash, and only proceeds if they match exactly. Every candidate is created disabled;
 * any ambiguous Graph outcome freezes that candidate instead of retrying.
 */
export async function deployHandler(
  request: HttpRequest,
  context: InvocationContext,
): Promise<HttpResponseInit> {
  try {
    const body = (await request.json()) as DeployRequestBody;
    const store = createEvidenceStore();

    const approval = await store.getApproval(body.approvalId);
    if (!approval) {
      return { status: 404, jsonBody: { error: "Approval not found." } };
    }

    const currentPlanHash = recomputePlanHashForApprovalCheck(body.plan as unknown as Record<string, unknown>);
    const validation = validateApproval(approval, currentPlanHash);
    if (!validation.valid) {
      return { status: 403, jsonBody: { error: "Approval validation failed.", reasons: validation.reasons } };
    }
    if (approval.operation !== "import-disabled") {
      return { status: 400, jsonBody: { error: "Approval is not scoped to import-disabled." } };
    }

    const writer = createGraphWriter();
    const results: DeploymentRecord[] = [];

    for (const candidateId of approval.candidateIds) {
      const existing = await store.getDeployment(approval.tenantId, candidateId);
      if (existing) {
        results.push(existing); // Idempotent: already deployed/frozen, do not re-POST.
        continue;
      }

      const payload = body.plan.payloads[candidateId] as Record<string, unknown> | undefined;
      if (!payload) {
        continue;
      }
      const idempotencyKey = deriveIdempotencyKey(approval.approvalId, candidateId);
      const result = await writer.createDisabledPolicy(payload, idempotencyKey);

      const record: DeploymentRecord = {
        tenantId: approval.tenantId,
        candidateId,
        approvalId: approval.approvalId,
        graphRequestId: result.requestId,
        createdObjectId: result.createdObjectId,
        status: result.outcome === "created" ? "deployed" : "frozen-unknown-outcome",
        deployedAtUtc: new Date().toISOString(),
        idempotencyKey,
      };
      await store.saveDeployment(record);
      results.push(record);
    }

    await store.markApprovalConsumed(approval.approvalId);

    return { status: 200, jsonBody: { deployments: results } };
  } catch (error) {
    context.error("Deployment failed", error);
    return { status: 500, jsonBody: { error: (error as Error).message } };
  }
}

app.http("deploy", {
  methods: ["POST"],
  authLevel: "function",
  route: "deploy",
  handler: deployHandler,
});
