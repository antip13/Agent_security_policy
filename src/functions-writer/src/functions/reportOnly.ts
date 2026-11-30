import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import { recomputePlanHashForApprovalCheck, validateApproval } from "../lib/approval";
import { createEvidenceStore } from "../lib/evidenceStore";
import { createGraphWriter } from "../lib/graphWriter";

interface ReportOnlyRequestBody {
  approvalId: string;
  candidateId: string;
  /** The plan the second approval was bound to (must reference only the worker-created object). */
  plan: Record<string, unknown>;
}

/**
 * POST /report-only — requires a SEPARATE, second approval scoped to `operation: "report-only"`
 * and `targetObjectId` equal to the worker-created object. PATCHes that object only, to
 * `enabledForReportingButNotEnforced`. Never touches pre-existing customer policies and never
 * sets `enabled`.
 */
export async function reportOnlyHandler(
  request: HttpRequest,
  context: InvocationContext,
): Promise<HttpResponseInit> {
  try {
    const body = (await request.json()) as ReportOnlyRequestBody;
    const store = createEvidenceStore();

    const approval = await store.getApproval(body.approvalId);
    if (!approval) {
      return { status: 404, jsonBody: { error: "Approval not found." } };
    }
    if (approval.operation !== "report-only") {
      return { status: 400, jsonBody: { error: "Approval is not scoped to report-only." } };
    }

    const deployment = await store.getDeployment(approval.tenantId, body.candidateId);
    if (!deployment?.createdObjectId) {
      return { status: 404, jsonBody: { error: "No worker-created object found for this candidate." } };
    }
    if (approval.targetObjectId !== deployment.createdObjectId) {
      return { status: 403, jsonBody: { error: "Approval targetObjectId does not match the worker-created object." } };
    }

    const currentPlanHash = recomputePlanHashForApprovalCheck(body.plan);
    const validation = validateApproval(approval, currentPlanHash);
    if (!validation.valid) {
      return { status: 403, jsonBody: { error: "Approval validation failed.", reasons: validation.reasons } };
    }

    const writer = createGraphWriter();
    await writer.patchToReportOnly(deployment.createdObjectId);
    deployment.status = "report-only";
    await store.saveDeployment(deployment);
    await store.markApprovalConsumed(approval.approvalId);

    return { status: 200, jsonBody: { tenantId: approval.tenantId, candidateId: body.candidateId, objectId: deployment.createdObjectId, status: "report-only" } };
  } catch (error) {
    context.error("Report-only PATCH failed", error);
    return { status: 500, jsonBody: { error: (error as Error).message } };
  }
}

app.http("reportOnly", {
  methods: ["POST"],
  authLevel: "function",
  route: "report-only",
  handler: reportOnlyHandler,
});
